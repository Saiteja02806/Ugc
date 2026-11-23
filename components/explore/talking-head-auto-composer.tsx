"use client";

/* eslint-disable @next/next/no-img-element -- Reference thumbnails come from local public posters or public storage URLs. */
import { ChevronDown, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { BlocksSpinner } from "@/components/ui/blocks-spinner";
import { Button } from "@/components/ui/button";
import { AiStudioSettingSelect } from "@/components/generation/ai-studio-composer";
import { TalkingHeadCreatorPicker } from "@/components/explore/workflow-creation-form";
import { WorkflowAudioReference } from "@/components/explore/workflow-audio-reference";
import type { WorkflowAttachment } from "@/components/explore/hook-workflow-media-controls";
import type { WorkflowImageAttachment } from "@/components/explore/use-local-workflow-images";
import creation from "@/components/explore/workflow-creation.module.css";
import {
  AI_STUDIO_GENERATION_QUANTITIES,
  getAIStudioVideoResolutions,
  parseAIStudioGenerationQuantity,
  parseAIStudioVideoModel,
  parseAIStudioVideoResolution,
  type AIStudioVideoDuration,
} from "@/lib/ai-studio/generation-settings";
import { getVideoReferencePolicy } from "@/lib/ai-studio/video-reference-policy";
import {
  getDefaultTalkingHeadAutoModel,
  getTalkingHeadAutoDurations,
  getTalkingHeadAutoModelOptions,
  isTalkingHeadAutoModel,
  recommendTalkingHeadAutoDuration,
  supportsTalkingHeadVoiceReference,
  TALKING_HEAD_AUTO_DELIVERY_STYLE_MAX_LENGTH,
  type TalkingHeadAutoModel,
} from "@/lib/explore/talking-head-auto-scene";
import type { TalkingHeadReference } from "@/lib/explore/talking-head-reference";
import {
  estimateTalkingHeadSpeechSeconds,
  hasTalkingHeadRemixDurationLimit,
  TALKING_HEAD_REMIX_MAX_SECONDS,
} from "@/lib/explore/talking-head-script-remix";
import { getWorkflowVideoModels, type WorkflowGenerationSettings } from "@/lib/explore/workflow-generation-settings";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { cn } from "@/lib/utils";

type ScriptSource = {
  referenceId: string;
  sourceSha256: string;
  transcriptSha256: string;
  selectionSha256: string;
  hookText: string;
  hookEndMs: number;
};

type BusinessSummary = {
  name: string | null;
  version: number | null;
  ready: boolean;
};

type PendingRemix = {
  requestKey: string;
  referenceId: string;
  sourceSha256: string;
  transcriptSha256: string;
  selectionSha256: string;
  businessProfileVersion: number;
  script: string;
  reviewed: true;
  targetDurationSeconds?: number;
};

const OUTPUTS = AI_STUDIO_GENERATION_QUANTITIES.map((count) => ({
  value: String(count),
  label: `${count} video${count > 1 ? "s" : ""}`,
}));

function pendingStorageKey(
  ownerId: string,
  draftId: string | undefined,
  referenceId: string,
  sourceSha256: string,
) {
  return `ugc-talking-head-auto-remix:v1:${encodeURIComponent(ownerId)}:${encodeURIComponent(draftId ?? "legacy")}:${referenceId}:${sourceSha256}`;
}

function readPendingRemix(
  key: string,
  referenceId: string,
  sourceSha256: string,
): PendingRemix | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > 32_768) return null;
    const value = JSON.parse(raw) as Partial<PendingRemix>;
    if (
      !value ||
      typeof value !== "object" ||
      typeof value.requestKey !== "string" ||
      value.referenceId !== referenceId ||
      value.sourceSha256 !== sourceSha256 ||
      typeof value.transcriptSha256 !== "string" ||
      typeof value.selectionSha256 !== "string" ||
      typeof value.businessProfileVersion !== "number" ||
      typeof value.script !== "string" ||
      value.reviewed !== true
    ) {
      return null;
    }
    return value as PendingRemix;
  } catch {
    return null;
  }
}

export type TalkingHeadAutoComposerProps = {
  reference: TalkingHeadReference;
  ownerId: string | null;
  draftId?: string;
  script: string;
  onScriptChange: (
    value: string,
    options?: { autoFill?: boolean; recommendDuration?: boolean },
  ) => void;
  soundOn: boolean;
  onSoundChange: (enabled: boolean) => void;
  deliveryStyle?: string;
  onDeliveryStyleChange?: (value: string) => void;
  creator: WorkflowImageAttachment;
  audio: WorkflowAttachment;
  audioMode: "voice" | "recording";
  onAudioModeChange: (mode: "voice" | "recording") => void;
  generationSettings: WorkflowGenerationSettings;
  onGenerationSettingsChange: (patch: Partial<WorkflowGenerationSettings>) => void;
  onChangeReference: () => void;
  onClearReference: () => void;
  onCustomizeStartingFrame?: () => void;
  disabled?: boolean;
};

export function TalkingHeadAutoComposer({
  reference,
  ownerId,
  draftId,
  script,
  onScriptChange,
  soundOn,
  onSoundChange,
  deliveryStyle = "",
  onDeliveryStyleChange,
  creator,
  audio,
  audioMode,
  onAudioModeChange,
  generationSettings,
  onGenerationSettingsChange,
  onChangeReference,
  onClearReference,
  onCustomizeStartingFrame,
  disabled = false,
}: TalkingHeadAutoComposerProps) {
  const scriptId = useId();
  const deliveryStyleId = useId();
  const availableWorkflowModels = getWorkflowVideoModels().map((item) => item.value);
  const modelOptions = getTalkingHeadAutoModelOptions(availableWorkflowModels);
  const model: TalkingHeadAutoModel = isTalkingHeadAutoModel(generationSettings.model)
    ? generationSettings.model
    : getDefaultTalkingHeadAutoModel(availableWorkflowModels);
  const durations = getTalkingHeadAutoDurations(model);
  const qualities = getAIStudioVideoResolutions(model).map((value) => ({
    value,
    label: value,
  }));
  const voiceSupported = supportsTalkingHeadVoiceReference(model);
  const shortAudioForSeedance = Boolean(
    audio.asset &&
      model === "seedance_2_5" &&
      typeof audio.asset.duration === "number" &&
      audio.asset.duration >= 1 &&
      audio.asset.duration < 5 &&
      modelOptions.some((option) => option.value === "wan_3_0"),
  );

  const [source, setSource] = useState<ScriptSource | null>(null);
  const [business, setBusiness] = useState<BusinessSummary | null>(null);
  const [remixEnabled, setRemixEnabled] = useState(false);
  const [loadingScript, setLoadingScript] = useState(Boolean(ownerId));
  const [remixBusy, setRemixBusy] = useState(false);
  const [remixError, setRemixError] = useState<string | null>(null);
  const [remixNotice, setRemixNotice] = useState<string | null>(null);
  const [pendingRemix, setPendingRemix] = useState<PendingRemix | null>(null);
  const [scriptReloadTick, setScriptReloadTick] = useState(0);

  const activeRef = useRef(true);
  const remixInFlightRef = useRef(false);
  const scriptRef = useRef(script);
  const onScriptChangeRef = useRef(onScriptChange);
  useEffect(() => {
    scriptRef.current = script;
  }, [script]);
  useEffect(() => {
    onScriptChangeRef.current = onScriptChange;
  }, [onScriptChange]);
  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  const savePending = useCallback(
    (next: PendingRemix | null, sourceSha256: string) => {
      setPendingRemix(next);
      if (!ownerId) return;
      const key = pendingStorageKey(ownerId, draftId, reference.id, sourceSha256);
      try {
        if (next) localStorage.setItem(key, JSON.stringify(next));
        else localStorage.removeItem(key);
      } catch {
        // Storage unavailable; in-memory pending state still prevents double clicks.
      }
    },
    [ownerId, draftId, reference.id],
  );

  useEffect(() => {
    if (!ownerId) return;

    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getCurrentUserIdToken(ownerId);
        if (!token || controller.signal.aborted) return;
        const response = await fetch(
          `/api/explore/talking-head-script?referenceId=${encodeURIComponent(reference.id)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: controller.signal,
          },
        );
        const data = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!response.ok || !data?.ok || !data.source) {
          // References without a packaged source transcript stay editable without blocking Create.
          setSource(null);
          return;
        }
        const loadedSource = data.source as ScriptSource;
        if (
          loadedSource.referenceId !== reference.id ||
          (reference.sourceSha256 &&
            loadedSource.sourceSha256 !== reference.sourceSha256) ||
          typeof loadedSource.hookText !== "string"
        ) {
          return;
        }
        setSource(loadedSource);
        setBusiness(data.business ?? null);
        setRemixEnabled(data.enabled === true);
        const restoredPending = readPendingRemix(
          pendingStorageKey(ownerId, draftId, reference.id, loadedSource.sourceSha256),
          reference.id,
          loadedSource.sourceSha256,
        );
        setPendingRemix(restoredPending);
        if (!scriptRef.current.trim() && loadedSource.hookText.trim()) {
          onScriptChangeRef.current(loadedSource.hookText, {
            autoFill: true,
            recommendDuration: true,
          });
        }
      } catch {
        // Keep the spoken script textarea usable even if transcript lookup fails.
      } finally {
        if (!controller.signal.aborted) setLoadingScript(false);
      }
    })();

    return () => controller.abort();
  }, [ownerId, draftId, reference.id, reference.sourceSha256, scriptReloadTick]);

  async function handleRemixForBusiness() {
    if (remixInFlightRef.current || remixBusy || disabled || !ownerId || !source) return;
    const recovering = Boolean(pendingRemix);
    if (!recovering && (!remixEnabled || !business?.ready || business.version === null || !script.trim())) {
      return;
    }
    remixInFlightRef.current = true;
    setRemixBusy(true);
    setRemixError(null);
    setRemixNotice(null);

    try {
      const token = await getCurrentUserIdToken(ownerId);
      if (!activeRef.current) return;
      if (!token) throw new Error("Sign in before remixing your script.");

      let request = pendingRemix;
      if (!request) {
        const targetDurationSeconds = hasTalkingHeadRemixDurationLimit(reference.id)
          ? durations
              .filter(
                (seconds) =>
                  seconds <= generationSettings.duration &&
                  seconds <= TALKING_HEAD_REMIX_MAX_SECONDS,
              )
              .at(-1) ?? durations[0]
          : undefined;
        request = {
          requestKey: crypto.randomUUID(),
          referenceId: reference.id,
          sourceSha256: source.sourceSha256,
          transcriptSha256: source.transcriptSha256,
          selectionSha256: source.selectionSha256,
          businessProfileVersion: business!.version!,
          script: script.trim(),
          reviewed: true,
          ...(targetDurationSeconds !== undefined ? { targetDurationSeconds } : {}),
        };
        savePending(request, source.sourceSha256);
      }

      const response = await fetch(
        recovering
          ? `/api/explore/talking-head-script?requestKey=${encodeURIComponent(request.requestKey)}`
          : "/api/explore/talking-head-script",
        {
          method: recovering ? "GET" : "POST",
          cache: "no-store",
          headers: {
            Authorization: `Bearer ${token}`,
            ...(!recovering
              ? {
                  "Content-Type": "application/json",
                  "Idempotency-Key": request.requestKey,
                }
              : {}),
          },
          ...(!recovering ? { body: JSON.stringify(request) } : {}),
          signal: AbortSignal.timeout(75_000),
        },
      );
      const result = await response.json().catch(() => null);
      if (!activeRef.current) return;

      if (!response.ok || !result?.ok) {
        if (
          result?.outcome === "failed" ||
          (!recovering && !result?.outcome && response.status >= 400 && response.status < 500)
        ) {
          savePending(null, source.sourceSha256);
        }
        throw new Error(
          result?.message || "Could not remix this script right now. Your words are kept.",
        );
      }
      if (
        result.referenceId !== reference.id ||
        result.sourceSha256 !== source.sourceSha256 ||
        typeof result.script !== "string" ||
        !result.script.trim()
      ) {
        throw new Error("The remixed script could not be verified.");
      }
      savePending(null, source.sourceSha256);
      onScriptChange(result.script, { recommendDuration: true });
      setRemixNotice(
        business?.name
          ? `Remixed for ${business.name}.`
          : "Remixed for your business.",
      );
    } catch (error) {
      if (activeRef.current) {
        setRemixError(
          error instanceof Error
            ? error.message
            : "Could not remix your script. Your current words are kept.",
        );
      }
    } finally {
      remixInFlightRef.current = false;
      if (activeRef.current) setRemixBusy(false);
    }
  }

  const speechEstimate = script.trim() ? estimateTalkingHeadSpeechSeconds(script) : 0;
  const maxModelDuration = durations.at(-1) ?? 30;
  const speechTooLong = soundOn && speechEstimate > generationSettings.duration;
  const speechExceedsModelMax = soundOn && speechEstimate > maxModelDuration;
  const recommendedDuration = recommendTalkingHeadAutoDuration(
    model,
    script,
    reference.durationSeconds,
  );
  const canMatchDuration =
    speechTooLong &&
    !speechExceedsModelMax &&
    recommendedDuration > generationSettings.duration &&
    recommendedDuration >= Math.ceil(speechEstimate);

  const handleModelChange = (nextModelValue: string) => {
    const nextModel = parseAIStudioVideoModel(nextModelValue);
    if (!isTalkingHeadAutoModel(nextModel)) return;
    const nextDurations = getTalkingHeadAutoDurations(nextModel);
    const nextDuration = nextDurations.includes(generationSettings.duration)
      ? generationSettings.duration
      : recommendTalkingHeadAutoDuration(nextModel, script, reference.durationSeconds);
    onGenerationSettingsChange({
      model: nextModel,
      duration: nextDuration as AIStudioVideoDuration,
    });
  };

  return (
    <section
      aria-label="Talking head automatic composer"
      data-talking-head-auto-composer
      className={cn(creation.composer, "space-y-3")}
    >
      <h2 className="sr-only">Create Talking Head</h2>

      {/* 1. Selected Reference */}
      <div
        data-talking-head-selected-reference={reference.id}
        className="flex items-center gap-3 rounded-xl border border-border/70 bg-card-muted/60 p-2.5"
      >
        <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-background">
          {reference.posterUrl ? (
            <img
              src={reference.posterUrl}
              alt={reference.title}
              className="h-full w-full object-cover"
            />
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground-strong">
            {reference.title}
          </p>
          <p className="text-xs text-muted">
            Scene frame builds automatically on Generate · {reference.durationSeconds.toFixed(1)}s ref
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={onChangeReference}
            className="h-8 px-2.5 text-xs"
          >
            Change
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label="Clear selected Talking Head reference"
            onClick={onClearReference}
            className="size-8 text-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* 2. Influencer (Required) + Voice (Optional) */}
      <section aria-label="Influencer and voice references" className="space-y-2">
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1.5 rounded-xl border border-border/60 bg-card p-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-foreground-strong">Your influencer</span>
              <span className="text-[11px] text-muted">
                {creator.assets.length ? `${creator.assets.length}/5` : "Required"}
              </span>
            </div>
            <TalkingHeadCreatorPicker
              creator={creator}
              imageReferences={creator}
              ownerId={ownerId}
              tile
              startingFrameMaxBytes={getVideoReferencePolicy(model).maxImageBytes}
            />
          </div>

          <div className="space-y-1.5 rounded-xl border border-border/60 bg-card p-2.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-foreground-strong">Voice</span>
              <span className="text-[11px] text-muted">
                {audio.asset ? "Attached" : "Optional"}
              </span>
            </div>
            <WorkflowAudioReference
              audio={audio}
              audioLabel="Talking head audio"
              audioMode={audioMode}
              onAudioModeChange={onAudioModeChange}
              ownerId={ownerId}
              tile
              model={model}
            />
          </div>
        </div>

        {creator.loading || audio.loading ? (
          <p role="status" className="text-xs text-muted">
            Loading selected reference…
          </p>
        ) : null}
        {creator.error || audio.error ? (
          <p role="alert" className="text-xs leading-5 text-destructive">
            {creator.error || audio.error}
          </p>
        ) : null}

        {audio.asset && !voiceSupported ? (
          <div
            role="status"
            className="space-y-2 rounded-lg border border-border bg-card-muted/70 p-2.5 text-xs"
          >
            <p className="text-foreground">
              Kling 4.0 uses its native voice instead of a voice file. Switch model to keep your voice reference:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {modelOptions
                .filter((option) => option.supportsVoice)
                .map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled}
                    onClick={() => handleModelChange(option.value)}
                    className="h-7 px-2.5 text-xs"
                  >
                    Switch to {option.label}
                  </Button>
                ))}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={audio.remove}
                className="h-7 px-2 text-xs text-muted"
              >
                Remove voice
              </Button>
            </div>
          </div>
        ) : null}

        {shortAudioForSeedance ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card-muted/70 p-2.5 text-xs"
          >
            <span className="text-foreground">
              Seedance 2.5 needs 5s+ voice audio; WAN 3.0 accepts 1–15s samples.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => handleModelChange("wan_3_0")}
              className="h-7 px-2.5 text-xs"
            >
              Switch to WAN 3.0
            </Button>
          </div>
        ) : null}
      </section>

      {/* 3. Spoken Script (Only Text Box) */}
      <div className={creation.instructionsField}>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={scriptId} className="text-sm font-medium text-foreground-strong">
            Spoken script
          </label>
          <span
            className={cn(
              "text-xs tabular-nums",
              speechTooLong ? "font-medium text-destructive" : "text-muted",
            )}
          >
            {loadingScript
              ? "Loading hook…"
              : script.trim()
                ? `~${speechEstimate.toFixed(1)}s spoken · ${generationSettings.duration}s video`
                : `${generationSettings.duration}s video`}
          </span>
        </div>

        <textarea
          id={scriptId}
          name="talkingHeadSpokenScript"
          aria-label="Spoken script"
          autoComplete="off"
          rows={4}
          maxLength={6000}
          disabled={disabled}
          value={script}
          onChange={(event) => {
            setRemixNotice(null);
            setRemixError(null);
            onScriptChange(event.target.value);
          }}
          placeholder="Write exactly what your influencer should say to camera…"
          className={cn(
            creation.prompt,
            "min-h-[112px] h-auto resize-y leading-6 placeholder:!text-xs placeholder:!opacity-70",
          )}
        />

        {speechTooLong ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-destructive">
            <span>
              {speechExceedsModelMax
                ? `This script is ~${speechEstimate.toFixed(1)}s (max ${maxModelDuration}s). Click Remix for my business to fit ${generationSettings.duration}s, or shorten it.`
                : `Script needs ~${speechEstimate.toFixed(1)}s of speech (currently ${generationSettings.duration}s).`}
            </span>
            {canMatchDuration ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() =>
                  onGenerationSettingsChange({
                    duration: recommendedDuration as AIStudioVideoDuration,
                  })
                }
                className="h-7 px-2.5 text-xs"
              >
                Set to {recommendedDuration}s
              </Button>
            ) : null}
          </div>
        ) : null}

        {source ? (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                disabled ||
                remixBusy ||
                (!pendingRemix && (!remixEnabled || !business?.ready || !script.trim()))
              }
              onClick={() => void handleRemixForBusiness()}
              className="h-8 gap-1.5 px-3 text-xs"
            >
              {remixBusy ? (
                <BlocksSpinner size={13} />
              ) : (
                <Sparkles className="size-3.5" aria-hidden="true" />
              )}
              {remixBusy
                ? "Remixing for your business…"
                : pendingRemix
                  ? "Check saved remix"
                  : "Remix for my business"}
            </Button>

            {business?.ready === false ? (
              <a
                href="/settings#business-context"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-muted underline hover:text-foreground"
              >
                Add business context in Settings
              </a>
            ) : business?.name && remixEnabled ? (
              <span className="text-xs text-muted">
                Adapts hook for {business.name}
              </span>
            ) : null}
          </div>
        ) : null}

        {remixNotice ? (
          <p role="status" className="text-xs text-muted">
            {remixNotice}
          </p>
        ) : null}
        {remixError ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-destructive">
            <p role="alert">{remixError}</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setLoadingScript(true);
                setRemixError(null);
                setScriptReloadTick((tick) => tick + 1);
              }}
              className="h-7 px-2 text-xs"
            >
              Reload details
            </Button>
          </div>
        ) : null}

        {source && script.trim() !== source.hookText.trim() ? (
          <details className="rounded-lg border border-border/50 bg-card-muted/40 px-2.5 py-1.5 text-xs">
            <summary className="cursor-pointer select-none text-muted hover:text-foreground">
              Original reference hook ({(source.hookEndMs / 1000).toFixed(1)}s)
            </summary>
            <p className="mt-1.5 whitespace-pre-wrap leading-5 text-foreground">
              {source.hookText}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() =>
                onScriptChange(source.hookText, { recommendDuration: true })
              }
              className="mt-1 h-7 px-2 text-xs"
            >
              Restore original hook
            </Button>
          </details>
        ) : null}
      </div>

      {/* 4. Model Picker + Collapsed Advanced Disclosure */}
      <section aria-label="Video settings" className="space-y-2.5 pt-1">
        <div className={creation.settingField}>
          <span className="text-sm font-medium">Model</span>
          <AiStudioSettingSelect
            fieldLayout="classic"
            ariaLabel="Talking head model"
            value={model}
            onChange={handleModelChange}
            options={modelOptions.map((option) => ({
              value: option.value,
              label: option.supportsVoice
                ? `${option.label} · Voice`
                : option.label,
            }))}
          />
        </div>

        <details
          data-talking-head-advanced-settings
          className="group rounded-xl border border-border/60 bg-card-muted/40"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-foreground">
            <span>Advanced</span>
            <span className="flex items-center gap-1.5 text-muted">
              <span>
                {generationSettings.duration}s · {soundOn ? "Sound on" : "Muted"} · {generationSettings.resolution}
                {generationSettings.quantity > 1
                  ? ` · ${generationSettings.quantity} videos`
                  : ""}
              </span>
              <ChevronDown
                className="size-3.5 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </span>
          </summary>

          <div className="space-y-3 border-t border-border/50 px-3 pb-3 pt-2.5">
            <div className={creation.settingsGrid}>
              <div className={creation.settingField}>
                <span className="text-xs font-medium text-muted">Duration</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel="Talking head duration"
                  value={String(generationSettings.duration)}
                  onChange={(value) =>
                    onGenerationSettingsChange({
                      duration: Number(value) as AIStudioVideoDuration,
                    })
                  }
                  options={durations.map((seconds) => ({
                    value: String(seconds),
                    label: `${seconds} seconds`,
                  }))}
                />
              </div>

              <div className={creation.settingField}>
                <span className="text-xs font-medium text-muted">Quality</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel="Talking head quality"
                  value={generationSettings.resolution}
                  onChange={(value) =>
                    onGenerationSettingsChange({
                      resolution: parseAIStudioVideoResolution(value),
                    })
                  }
                  options={qualities}
                />
              </div>

              <div className={creation.settingField}>
                <span className="text-xs font-medium text-muted">Videos</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel="Number of talking head videos"
                  value={String(generationSettings.quantity)}
                  onChange={(value) =>
                    onGenerationSettingsChange({
                      quantity: parseAIStudioGenerationQuantity(Number(value)),
                    })
                  }
                  options={OUTPUTS}
                />
              </div>

              <div className={creation.settingField}>
                <span className="text-xs font-medium text-muted">Sound</span>
                <button
                  type="button"
                  role="switch"
                  aria-label="Generate sound"
                  aria-checked={soundOn}
                  disabled={disabled}
                  onClick={() => onSoundChange(!soundOn)}
                  className={cn(
                    "inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50",
                    soundOn ? "text-primary" : "text-muted",
                  )}
                >
                  {soundOn ? (
                    <Volume2 className="size-4" aria-hidden="true" />
                  ) : (
                    <VolumeX className="size-4" aria-hidden="true" />
                  )}
                  Sound {soundOn ? "on" : "off"}
                </button>
              </div>
            </div>

            {onDeliveryStyleChange ? (
              <div className="space-y-1 border-t border-border/50 pt-2.5">
                <label
                  htmlFor={deliveryStyleId}
                  className="block text-xs font-medium text-muted"
                >
                  Delivery style (optional)
                </label>
                <input
                  id={deliveryStyleId}
                  type="text"
                  value={deliveryStyle}
                  onChange={(event) => onDeliveryStyleChange(event.target.value)}
                  maxLength={TALKING_HEAD_AUTO_DELIVERY_STYLE_MAX_LENGTH}
                  disabled={disabled}
                  placeholder="e.g., excited and fast, warm whisper, dry humor"
                  className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-foreground placeholder:text-muted/70 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50"
                />
                <p className="text-[11px] text-muted">
                  Auto-matched to your script and scene when left blank.
                </p>
              </div>
            ) : null}

            {onCustomizeStartingFrame ? (
              <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-2.5">
                <span className="text-xs text-muted">
                  Want to preview or edit the scene image before generating video?
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={onCustomizeStartingFrame}
                  className="h-8 shrink-0 px-2.5 text-xs"
                >
                  Customize starting frame
                </Button>
              </div>
            ) : null}
          </div>
        </details>
      </section>
    </section>
  );
}
