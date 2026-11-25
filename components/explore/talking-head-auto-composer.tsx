"use client";

/* eslint-disable @next/next/no-img-element -- Reference thumbnails come from local public posters or public storage URLs. */
import { ChevronDown, Film, Image as ImageIcon, Plus, Sparkles, Subtitles, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { BlocksSpinner } from "@/components/ui/blocks-spinner";
import { Button } from "@/components/ui/button";
import { AiStudioSettingSelect } from "@/components/generation/ai-studio-composer";
import { TalkingHeadCreatorPicker } from "@/components/explore/workflow-creation-form";
import { TalkingHeadVoicePicker } from "@/components/explore/talking-head-voice-picker";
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
import { getVideoModelCreditsPerSecond } from "@/lib/billing/generation-credit-policy";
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
import type { TalkingHeadAvatarBackgroundSource } from "@/lib/explore/workflow-generation-client";
import { getWorkflowVideoModels, type WorkflowGenerationSettings } from "@/lib/explore/workflow-generation-settings";
import {
  AVATAR_CAPTION_STYLES,
  computeDemoVideoSpeedFit,
  CUTOUT_AVATAR_LAYOUTS,
  DEFAULT_AVATAR_CAPTION_STYLE,
  estimateTalkingHeadAvatarDurations,
  getCutoutAvatarLayoutLabel,
  getCutoutDemoPacingGuidance,
  getTalkingHeadAvatarMaxBackgroundItems,
  getTalkingHeadAvatarModeLabel,
  getTalkingHeadReferenceFormatBadge,
  getTalkingHeadSceneSettingLabel,
  planAvatarBackgroundSlotDurations,
  TALKING_HEAD_AVATAR_MODES,
  TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS,
  TALKING_HEAD_CUTOUT_TARGET_DURATIONS,
  TALKING_HEAD_DEMO_TARGET_DURATIONS,
  TALKING_HEAD_SCENE_SETTINGS,
  talkingHeadAvatarModeRequiresBackgroundMedia,
  type AvatarCaptionStyle,
  type CutoutAvatarLayout,
  type CutoutTargetDuration,
  type TalkingHeadAvatarMode,
  type TalkingHeadBlueprintConcept,
  type TalkingHeadDemoDuration,
  type TalkingHeadSceneSetting,
  type TalkingHeadScriptVariant,
} from "@/lib/explore/workflow-recipes";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { cn } from "@/lib/utils";

type ScriptSource = {
  referenceId: string;
  sourceSha256: string;
  transcriptSha256: string;
  selectionSha256: string;
  hookText: string;
  demoText?: string;
  outroText?: string;
  hookEndMs: number;
  unified?: boolean;
};

type BusinessSummary = {
  name: string | null;
  version: number | null;
  ready: boolean;
};

type PendingRemix =
  | {
      mode?: "legacy";
      requestKey: string;
      referenceId: string;
      sourceSha256: string;
      transcriptSha256: string;
      selectionSha256: string;
      businessProfileVersion: number;
      script: string;
      reviewed: true;
      targetDurationSeconds?: number;
    }
  | {
      mode: "sections";
      requestKey: string;
      avatarMode: TalkingHeadAvatarMode;
      referenceId?: string;
      sourceSha256?: string;
      businessProfileVersion?: number | null;
      hookScript: string;
      demoScript?: string;
      outroScript?: string;
      targetDurationSeconds?: CutoutTargetDuration;
      demoDurationSeconds?: TalkingHeadDemoDuration;
      demoNotes?: string;
      demoBeats?: Array<{
        kind?: "image" | "video";
        startSec?: number;
        endSec?: number;
        durationSec?: number;
        cue?: string;
      }>;
      tighten?: boolean;
      fitDemoOnly?: boolean;
      reviewed: true;
    }
  | {
      mode: "blueprint_versions";
      requestKey: string;
      avatarMode: TalkingHeadAvatarMode;
      count: 1 | 3;
      concept: TalkingHeadBlueprintConcept;
      customInstructions?: string;
      referenceId?: string;
      sourceSections?: {
        hookScript?: string;
        demoScript?: string;
        outroScript?: string;
      };
      businessProfileVersion?: number | null;
      targetDurationSeconds?: CutoutTargetDuration;
      demoDurationSeconds?: TalkingHeadDemoDuration;
      demoNotes?: string;
      demoBeats?: Array<{
        kind?: "image" | "video";
        startSec?: number;
        endSec?: number;
        durationSec?: number;
        cue?: string;
      }>;
      tighten?: boolean;
    };

const OUTPUTS = AI_STUDIO_GENERATION_QUANTITIES.map((count) => ({
  value: String(count),
  label: `${count} version${count > 1 ? "s" : ""}`,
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
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (!value || typeof value !== "object" || typeof value.requestKey !== "string") {
      return null;
    }
    if (value.mode === "blueprint_versions") {
      if (
        (value.count !== 1 && value.count !== 3) ||
        typeof value.avatarMode !== "string" ||
        typeof value.concept !== "string"
      ) {
        return null;
      }
      return value as PendingRemix;
    }
    if (value.reviewed !== true) {
      return null;
    }
    if (value.mode === "sections") {
      const hasFitDemoDraft =
        typeof value.demoDurationSeconds === "number" &&
        typeof value.demoScript === "string" &&
        value.demoScript.trim().length > 0;
      if (
        (value.tighten !== true &&
          !hasFitDemoDraft &&
          typeof value.businessProfileVersion !== "number") ||
        (value.businessProfileVersion !== undefined &&
          value.businessProfileVersion !== null &&
          typeof value.businessProfileVersion !== "number") ||
        typeof value.hookScript !== "string" ||
        typeof value.avatarMode !== "string"
      ) {
        return null;
      }
      return value as PendingRemix;
    }
    if (
      value.referenceId !== referenceId ||
      value.sourceSha256 !== sourceSha256 ||
      typeof value.transcriptSha256 !== "string" ||
      typeof value.selectionSha256 !== "string" ||
      typeof value.businessProfileVersion !== "number" ||
      typeof value.script !== "string"
    ) {
      return null;
    }
    return value as PendingRemix;
  } catch {
    return null;
  }
}

export type TalkingHeadAutoComposerProps = {
  workflowVariant?: "talking_head" | "cutout";
  reference: TalkingHeadReference | null;
  ownerId: string | null;
  draftId?: string;
  script: string;
  onScriptChange: (
    value: string,
    options?: { autoFill?: boolean; recommendDuration?: boolean },
  ) => void;
  avatarMode?: TalkingHeadAvatarMode;
  onAvatarModeChange?: (mode: TalkingHeadAvatarMode) => void;
  sceneSetting?: TalkingHeadSceneSetting;
  onSceneSettingChange?: (setting: TalkingHeadSceneSetting) => void;
  scriptVariants?: TalkingHeadScriptVariant[];
  activeVariantIndex?: number;
  generateAllVariants?: boolean;
  onApplyScriptVariants?: (variants: TalkingHeadScriptVariant[], activeIndex?: number) => void;
  onSelectScriptVariant?: (index: number) => void;
  onGenerateAllVariantsChange?: (all: boolean) => void;
  onClearScriptVariants?: () => void;
  voiceId?: string;
  onVoiceIdChange?: (voiceId: string) => void;
  demoScript?: string;
  onDemoScriptChange?: (value: string) => void;
  outroScript?: string;
  onOutroScriptChange?: (value: string) => void;
  cutoutLayout?: CutoutAvatarLayout;
  onCutoutLayoutChange?: (layout: CutoutAvatarLayout) => void;
  cutoutOutline?: boolean;
  onCutoutOutlineChange?: (enabled: boolean) => void;
  targetDurationSeconds?: CutoutTargetDuration;
  onTargetDurationChange?: (seconds: CutoutTargetDuration) => void;
  demoDurationSeconds?: TalkingHeadDemoDuration | null;
  onDemoDurationChange?: (seconds: TalkingHeadDemoDuration | null) => void;
  demoNotes?: string;
  onDemoNotesChange?: (value: string) => void;
  burnCaptions?: boolean;
  onBurnCaptionsChange?: (enabled: boolean) => void;
  captionStyle?: AvatarCaptionStyle;
  onCaptionStyleChange?: (style: AvatarCaptionStyle) => void;
  backgroundMedia?: TalkingHeadAvatarBackgroundSource[];
  onAddBackgroundFiles?: (files: File[]) => void;
  onChooseSavedBackground?: () => void;
  onRemoveBackgroundItem?: (id: string) => void;
  onUpdateBackgroundItem?: (
    id: string,
    patch: Partial<Pick<TalkingHeadAvatarBackgroundSource, "trimStartSec" | "trimEndSec" | "scriptLine">>,
  ) => void;
  onDuplicateBackgroundSlice?: (id: string) => void;
  onReplaceBackgroundMedia?: (next: TalkingHeadAvatarBackgroundSource[]) => void;
  backgroundError?: string | null;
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
  workflowVariant = "talking_head",
  reference,
  ownerId,
  draftId,
  script,
  onScriptChange,
  avatarMode = "full",
  onAvatarModeChange,
  sceneSetting = "influencer_photo",
  onSceneSettingChange,
  scriptVariants = [],
  activeVariantIndex = 0,
  generateAllVariants = true,
  onApplyScriptVariants,
  onSelectScriptVariant,
  onGenerateAllVariantsChange,
  onClearScriptVariants,
  voiceId = "",
  onVoiceIdChange,
  demoScript = "",
  onDemoScriptChange,
  outroScript = "",
  onOutroScriptChange,
  cutoutLayout = "center_to_bottom_left",
  onCutoutLayoutChange,
  cutoutOutline = true,
  onCutoutOutlineChange,
  targetDurationSeconds = 30,
  onTargetDurationChange,
  demoDurationSeconds = null,
  onDemoDurationChange,
  demoNotes = "",
  onDemoNotesChange,
  burnCaptions = false,
  onBurnCaptionsChange,
  captionStyle = DEFAULT_AVATAR_CAPTION_STYLE,
  onCaptionStyleChange,
  backgroundMedia = [],
  onAddBackgroundFiles,
  onChooseSavedBackground,
  onRemoveBackgroundItem,
  onUpdateBackgroundItem,
  onDuplicateBackgroundSlice,
  onReplaceBackgroundMedia,
  backgroundError = null,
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
  const demoScriptId = useId();
  const outroScriptId = useId();
  const deliveryStyleId = useId();
  const bgFileInputRef = useRef<HTMLInputElement>(null);
  const isCutoutWorkflow = workflowVariant === "cutout";
  const [syncLinesToDemo, setSyncLinesToDemo] = useState<boolean>(() =>
    backgroundMedia.some((item) => Boolean(item.scriptLine?.trim())),
  );
  const [expandedTrimIds, setExpandedTrimIds] = useState<Record<string, boolean>>({});
  const [trimDrafts, setTrimDrafts] = useState<Record<string, string>>({});
  const availableWorkflowModels = [
    "heygen_avatar_6" as const,
    ...getWorkflowVideoModels().map((item) => item.value),
  ];
  const activeAvatarMode: TalkingHeadAvatarMode = avatarMode;
  const formatRequiresHeyGen =
    activeAvatarMode === "talk_demo" ||
    activeAvatarMode === "sandwich" ||
    activeAvatarMode === "cutout";
  const modelOptions = getTalkingHeadAutoModelOptions(
    isCutoutWorkflow || !reference || formatRequiresHeyGen
      ? ["heygen_avatar_6"]
      : availableWorkflowModels,
  );
  const model: TalkingHeadAutoModel =
    isCutoutWorkflow || !reference || formatRequiresHeyGen
      ? "heygen_avatar_6"
      : isTalkingHeadAutoModel(generationSettings.model)
        ? generationSettings.model
        : getDefaultTalkingHeadAutoModel(availableWorkflowModels);
  const isAvatar6 = model === "heygen_avatar_6";
  const cutoutNeedsSplitTabs =
    activeAvatarMode === "cutout" && cutoutLayout === "center_to_bottom_left" && !syncLinesToDemo;
  const maxBackgroundItems = getTalkingHeadAvatarMaxBackgroundItems(activeAvatarMode) || 6;
  const durations = getTalkingHeadAutoDurations(model);
  const qualities = getAIStudioVideoResolutions(model).map((value) => ({
    value,
    label: value,
  }));
  const voiceSupported = supportsTalkingHeadVoiceReference(model);
  const shortAudioForSeedance = Boolean(
    !isAvatar6 &&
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
  const [loadingScript, setLoadingScript] = useState(Boolean(ownerId && reference));
  const [remixBusy, setRemixBusy] = useState(false);
  const [remixError, setRemixError] = useState<string | null>(null);
  const [remixNotice, setRemixNotice] = useState<string | null>(null);
  const [pendingRemix, setPendingRemix] = useState<PendingRemix | null>(null);
  const [scriptReloadTick, setScriptReloadTick] = useState(0);
  const [activeScriptPart, setActiveScriptPart] = useState<"hook" | "demo" | "outro">("hook");

  const activeRef = useRef(true);
  const remixInFlightRef = useRef(false);
  const scriptRef = useRef(script);
  const demoScriptRef = useRef(demoScript);
  const outroScriptRef = useRef(outroScript);
  const cutoutLayoutRef = useRef(cutoutLayout);
  const onScriptChangeRef = useRef(onScriptChange);
  const onDemoScriptChangeRef = useRef(onDemoScriptChange);
  const onOutroScriptChangeRef = useRef(onOutroScriptChange);
  useEffect(() => {
    scriptRef.current = script;
  }, [script]);
  useEffect(() => {
    demoScriptRef.current = demoScript;
  }, [demoScript]);
  useEffect(() => {
    outroScriptRef.current = outroScript;
  }, [outroScript]);
  useEffect(() => {
    cutoutLayoutRef.current = cutoutLayout;
  }, [cutoutLayout]);
  useEffect(() => {
    onScriptChangeRef.current = onScriptChange;
  }, [onScriptChange]);
  useEffect(() => {
    onDemoScriptChangeRef.current = onDemoScriptChange;
  }, [onDemoScriptChange]);
  useEffect(() => {
    onOutroScriptChangeRef.current = onOutroScriptChange;
  }, [onOutroScriptChange]);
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
      const key = pendingStorageKey(
        ownerId,
        draftId,
        reference?.id ?? `from-scratch-${activeAvatarMode}`,
        sourceSha256,
      );
      try {
        if (next) localStorage.setItem(key, JSON.stringify(next));
        else localStorage.removeItem(key);
      } catch {
        // Storage unavailable; in-memory pending state still prevents double clicks.
      }
    },
    [ownerId, draftId, reference, activeAvatarMode],
  );

  useEffect(() => {
    if (!ownerId) return;
    if (!reference && !isAvatar6) return;

    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getCurrentUserIdToken(ownerId);
        if (!token || controller.signal.aborted) return;
        const query = reference
          ? `referenceId=${encodeURIComponent(reference.id)}&mode=sections`
          : "mode=sections";
        const response = await fetch(`/api/explore/talking-head-script?${query}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!response.ok || !data?.ok) {
          setSource(null);
          return;
        }
        setBusiness(data.business ?? null);
        setRemixEnabled(data.enabled === true);
        const scopeId = reference?.id ?? `from-scratch-${activeAvatarMode}`;
        const blueprintStorageTag = `blueprint-versions-${activeAvatarMode}`;
        const restoredBlueprint = readPendingRemix(
          pendingStorageKey(ownerId, draftId, scopeId, blueprintStorageTag),
          scopeId,
          blueprintStorageTag,
        );
        if (!data.source || !reference) {
          setSource(null);
          const restoredSections = readPendingRemix(
            pendingStorageKey(ownerId, draftId, scopeId, "sections"),
            scopeId,
            "sections",
          );
          setPendingRemix(
            restoredBlueprint && restoredBlueprint.mode === "blueprint_versions" && restoredBlueprint.avatarMode === activeAvatarMode
              ? restoredBlueprint
              : restoredSections,
          );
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
        const restoredPending = readPendingRemix(
          pendingStorageKey(ownerId, draftId, reference.id, loadedSource.sourceSha256),
          reference.id,
          loadedSource.sourceSha256,
        );
        setPendingRemix(
          restoredPending ??
            (restoredBlueprint &&
            restoredBlueprint.mode === "blueprint_versions" &&
            restoredBlueprint.avatarMode === activeAvatarMode
              ? restoredBlueprint
              : null),
        );
        const isMergedSingleScriptCutout =
          activeAvatarMode === "cutout" && cutoutLayoutRef.current !== "center_to_bottom_left";
        const loadedDemoTrimmed =
          typeof loadedSource.demoText === "string" ? loadedSource.demoText.trim() : "";
        const loadedDisplayHook =
          isMergedSingleScriptCutout && loadedDemoTrimmed
            ? [loadedSource.hookText.trim(), loadedDemoTrimmed].filter(Boolean).join(" ")
            : loadedSource.hookText;
        if (!scriptRef.current.trim() && loadedDisplayHook.trim()) {
          onScriptChangeRef.current(loadedDisplayHook, {
            autoFill: true,
            recommendDuration: true,
          });
        }
        if (
          !isMergedSingleScriptCutout &&
          !demoScriptRef.current.trim() &&
          loadedDemoTrimmed
        ) {
          onDemoScriptChangeRef.current?.(loadedDemoTrimmed);
        }
        if (
          !outroScriptRef.current.trim() &&
          typeof loadedSource.outroText === "string" &&
          loadedSource.outroText.trim()
        ) {
          onOutroScriptChangeRef.current?.(loadedSource.outroText.trim());
        }
      } catch {
        // Keep the spoken script textarea usable even if transcript lookup fails.
      } finally {
        if (!controller.signal.aborted) setLoadingScript(false);
      }
    })();

    return () => controller.abort();
  }, [ownerId, draftId, reference, isAvatar6, activeAvatarMode, scriptReloadTick]);

  const useMultiSectionRemix = Boolean(
    source?.unified ||
      (isAvatar6 &&
        (activeAvatarMode === "talk_demo" ||
          activeAvatarMode === "sandwich" ||
          activeAvatarMode === "cutout" ||
          !source)),
  );

  const demoNotesId = useId();
  const demoOnlyBeatSync =
    isAvatar6 && (activeAvatarMode === "talk_demo" || activeAvatarMode === "sandwich");
  const canToggleSyncLines =
    Boolean(onReplaceBackgroundMedia) &&
    backgroundMedia.length > 0 &&
    (isCutoutWorkflow || demoOnlyBeatSync);

  const buildDemoBeatsForAi = () => {
    if (!syncLinesToDemo || backgroundMedia.length === 0) return undefined;
    return backgroundMedia.slice(0, 18).map((item) => {
      const effDur = item.kind === "video" ? effectiveVideoItemDuration(item) : 0;
      return {
        kind: item.kind,
        ...(typeof item.trimStartSec === "number" ? { startSec: item.trimStartSec } : {}),
        ...(typeof item.trimEndSec === "number" ? { endSec: item.trimEndSec } : {}),
        ...(effDur > 0 ? { durationSec: Math.round(effDur * 10) / 10 } : {}),
        ...(item.scriptLine?.trim() ? { cue: item.scriptLine.trim().slice(0, 300) } : {}),
      };
    });
  };

  const normalizeScriptCompare = (value?: string | null) =>
    (value ?? "").replace(/\s+/gu, " ").trim();
  const isCutoutMerged =
    activeAvatarMode === "cutout" && cutoutLayout !== "center_to_bottom_left";
  const referenceDisplayHook = source
    ? isCutoutMerged && typeof source.demoText === "string" && source.demoText.trim()
      ? [source.hookText.trim(), source.demoText.trim()].filter(Boolean).join(" ")
      : source.hookText.trim()
    : "";
  const matchesReferenceSourceScript = (() => {
    if (!reference) return false;
    const rawRefHook = normalizeScriptCompare(source?.hookText ?? reference.script?.hook);
    const rawRefDemo = normalizeScriptCompare(source?.demoText ?? reference.script?.demo);
    const refHook =
      isCutoutMerged && rawRefDemo
        ? [rawRefHook, rawRefDemo].filter(Boolean).join(" ")
        : rawRefHook;
    const refDemo = isCutoutMerged ? "" : rawRefDemo;
    const refOutro = normalizeScriptCompare(source?.outroText ?? reference.script?.outro);
    const curHook = normalizeScriptCompare(script);
    const curDemo = activeAvatarMode !== "full" ? normalizeScriptCompare(demoScript) : "";
    const curOutro = activeAvatarMode === "sandwich" ? normalizeScriptCompare(outroScript) : "";
    if (!refHook && !refDemo && !refOutro) return false;
    const hookMatches = !refHook || curHook === refHook;
    const demoMatches = activeAvatarMode === "full" || !refDemo || curDemo === refDemo;
    const outroMatches = activeAvatarMode !== "sandwich" || !refOutro || curOutro === refOutro;
    return hookMatches && demoMatches && outroMatches && Boolean(curHook || curDemo || curOutro);
  })();

  async function handleRemixForBusiness(options?: { tighten?: boolean; fitDemoDuration?: boolean }) {
    const tightenRequested = options?.tighten === true;
    const fitDemoRequested = options?.fitDemoDuration === true;
    if (remixInFlightRef.current || remixBusy || disabled || !ownerId) return;
    if (!useMultiSectionRemix && (!source || !reference)) return;
    const recovering = Boolean(pendingRemix) && !tightenRequested && !fitDemoRequested;
    if (!recovering && !remixEnabled) {
      return;
    }
    const hasMultipleVariants = scriptVariants.length > 1;
    if (!recovering && !script.trim() && !(tightenRequested && hasMultipleVariants)) {
      setRemixError("Write a short opening hook first before remixing.");
      return;
    }
    if (!recovering && fitDemoRequested && !demoScript.trim()) {
      setRemixError("Write your demo voiceover first before adjusting its length.");
      return;
    }
    const missingBusinessForRemix = !business?.ready || business.version === null;
    const requiresBusinessContext =
      (!tightenRequested && !fitDemoRequested) ||
      (!hasMultipleVariants && matchesReferenceSourceScript);
    if (!recovering && missingBusinessForRemix && requiresBusinessContext) {
      setRemixError("Add your business context in Settings first so AI can remix this script for your business.");
      return;
    }
    const effectiveTighten = tightenRequested;
    const storageSha = source?.sourceSha256 ?? "sections";
    remixInFlightRef.current = true;
    setRemixBusy(true);
    setRemixError(null);
    setRemixNotice(null);

    try {
      const token = await getCurrentUserIdToken(ownerId);
      if (!activeRef.current) return;
      if (!token) throw new Error("Sign in before remixing your script.");

      if (
        !recovering &&
        tightenRequested &&
        hasMultipleVariants &&
        onApplyScriptVariants &&
        useMultiSectionRemix
      ) {
        const sectionMode: TalkingHeadAvatarMode = isAvatar6 ? activeAvatarMode : "full";
        const includeExtraSections = isAvatar6 && sectionMode !== "full";
        const cleanedDemoNotes = includeExtraSections ? demoNotes.trim() : "";
        const snapshotVariants = scriptVariants.map((variant, idx) =>
          idx === activeVariantIndex
            ? {
                ...variant,
                hookScript: script,
                ...(demoScript.trim() ? { demoScript } : { demoScript: undefined }),
                ...(outroScript.trim() ? { outroScript } : { outroScript: undefined }),
              }
            : variant,
        );
        const overLimitIndices = snapshotVariants
          .map((variant, idx) => {
            if (!variant.hookScript.trim()) return -1;
            const est = estimateTalkingHeadAvatarDurations({
              mode: activeAvatarMode,
              hookScript: variant.hookScript,
              demoScript: variant.demoScript,
              outroScript: variant.outroScript,
              ...(effectiveVoiceSpeed !== undefined ? { speed: effectiveVoiceSpeed } : {}),
            });
            return est.totalEstimatedSeconds > targetDurationSeconds ||
              est.totalEstimatedSeconds > effectiveMaxCapSec
              ? idx
              : -1;
          })
          .filter((idx) => idx >= 0);
        const indicesToTighten =
          overLimitIndices.length > 0
            ? overLimitIndices
            : snapshotVariants[activeVariantIndex]?.hookScript.trim()
              ? [activeVariantIndex]
              : [];
        if (indicesToTighten.length === 0) {
          throw new Error("Write a short opening hook first before tightening.");
        }
        const settled = await Promise.allSettled(
          indicesToTighten.map(async (variantIdx) => {
            const variant = snapshotVariants[variantIdx]!;
            const variantBeats =
              includeExtraSections && syncLinesToDemo && backgroundMedia.length > 0
                ? backgroundMedia.slice(0, 18).map((item, segIdx) => {
                    const effDur = item.kind === "video" ? effectiveVideoItemDuration(item) : 0;
                    const cueText =
                      (variantIdx === activeVariantIndex
                        ? item.scriptLine
                        : variant.beatLines?.[segIdx] ?? item.scriptLine)?.trim() ?? "";
                    return {
                      kind: item.kind,
                      ...(typeof item.trimStartSec === "number" ? { startSec: item.trimStartSec } : {}),
                      ...(typeof item.trimEndSec === "number" ? { endSec: item.trimEndSec } : {}),
                      ...(effDur > 0 ? { durationSec: Math.round(effDur * 10) / 10 } : {}),
                      ...(cueText ? { cue: cueText.slice(0, 300) } : {}),
                    };
                  })
                : undefined;
            const variantReqKey = crypto.randomUUID();
            const variantBody = {
              mode: "sections" as const,
              requestKey: variantReqKey,
              avatarMode: sectionMode,
              ...(reference ? { referenceId: reference.id } : {}),
              ...(source?.sourceSha256 ? { sourceSha256: source.sourceSha256 } : {}),
              ...(business?.ready && typeof business.version === "number"
                ? { businessProfileVersion: business.version }
                : {}),
              hookScript: variant.hookScript.trim(),
              ...(includeExtraSections && variant.demoScript?.trim()
                ? { demoScript: variant.demoScript.trim() }
                : {}),
              ...(includeExtraSections && variant.outroScript?.trim()
                ? { outroScript: variant.outroScript.trim() }
                : {}),
              ...(isCutoutWorkflow ? { targetDurationSeconds } : {}),
              ...(cleanedDemoNotes ? { demoNotes: cleanedDemoNotes } : {}),
              ...(variantBeats?.length ? { demoBeats: variantBeats } : {}),
              tighten: true as const,
              reviewed: true as const,
            };
            const variantRes = await fetch("/api/explore/talking-head-script", {
              method: "POST",
              cache: "no-store",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                "Idempotency-Key": variantReqKey,
              },
              body: JSON.stringify(variantBody),
              signal: AbortSignal.timeout(75_000),
            });
            const variantData = await variantRes.json().catch(() => null);
            if (!variantRes.ok || !variantData?.ok || variantData.mode !== "sections" || typeof variantData.hookScript !== "string" || !variantData.hookScript.trim()) {
              throw new Error(
                variantData?.message || `Could not tighten V${variantIdx + 1}.`,
              );
            }
            return { variantIdx, data: variantData };
          }),
        );
        if (!activeRef.current) return;
        const appliedExtraSections =
          isAvatar6 && (activeAvatarMode === "cutout" ? cutoutNeedsSplitTabs : activeAvatarMode !== "full");
        const updatedVariants = [...snapshotVariants];
        let succeededCount = 0;
        const failedMessages: string[] = [];
        for (let i = 0; i < settled.length; i += 1) {
          const outcome = settled[i]!;
          const targetIdx = indicesToTighten[i]!;
          if (outcome.status === "rejected") {
            failedMessages.push(
              `V${targetIdx + 1}: ${outcome.reason instanceof Error ? outcome.reason.message : "could not tighten"}`,
            );
            continue;
          }
          const { data } = outcome.value;
          const prev = updatedVariants[targetIdx]!;
          const rawDemo = typeof data.demoScript === "string" ? data.demoScript.trim() : "";
          const rawOutro = typeof data.outroScript === "string" ? data.outroScript.trim() : "";
          const mergedForSingleCutout =
            activeAvatarMode === "cutout" && !cutoutNeedsSplitTabs && Boolean(rawDemo);
          const nextHook = mergedForSingleCutout
            ? [data.hookScript.trim(), rawDemo].filter(Boolean).join(" ")
            : data.hookScript.trim();
          const nextDemo = mergedForSingleCutout
            ? undefined
            : appliedExtraSections && rawDemo
              ? rawDemo
              : prev.demoScript;
          const nextOutro =
            appliedExtraSections && rawOutro ? rawOutro : prev.outroScript;
          let nextBeatLines = prev.beatLines;
          if (syncLinesToDemo && backgroundMedia.length > 0) {
            const returnedBeatLines =
              Array.isArray(data.demoBeatLines) &&
              data.demoBeatLines.length === backgroundMedia.length
                ? (data.demoBeatLines as string[])
                : null;
            if (returnedBeatLines) {
              nextBeatLines = returnedBeatLines.map((line) => (typeof line === "string" ? line.trim() : ""));
            } else {
              const syncedCombined = demoOnlyBeatSync
                ? nextDemo ?? ""
                : mergedForSingleCutout
                  ? nextHook
                  : [nextHook, nextDemo].filter(Boolean).join(" ");
              nextBeatLines = distributeScriptToBeats(backgroundMedia, syncedCombined).map(
                (seg) => seg.scriptLine ?? "",
              );
            }
          }
          updatedVariants[targetIdx] = {
            ...prev,
            hookScript: nextHook,
            ...(nextDemo !== undefined ? { demoScript: nextDemo } : { demoScript: undefined }),
            ...(nextOutro !== undefined ? { outroScript: nextOutro } : { outroScript: undefined }),
            ...(nextBeatLines ? { beatLines: nextBeatLines } : {}),
          };
          succeededCount += 1;
        }
        if (succeededCount === 0) {
          throw new Error(failedMessages[0] ?? "Could not tighten your script versions right now.");
        }
        onApplyScriptVariants(updatedVariants, activeVariantIndex);
        if (
          syncLinesToDemo &&
          backgroundMedia.length > 0 &&
          onReplaceBackgroundMedia &&
          updatedVariants[activeVariantIndex]?.beatLines
        ) {
          onReplaceBackgroundMedia(
            backgroundMedia.map((item, segIdx) => ({
              ...item,
              scriptLine: updatedVariants[activeVariantIndex]!.beatLines?.[segIdx] ?? "",
            })),
          );
        }
        if (failedMessages.length > 0) {
          setRemixError(
            `Tightened ${succeededCount} of ${indicesToTighten.length} versions. ${failedMessages.join(" · ")}`,
          );
        } else {
          setRemixNotice(
            `Tightened ${succeededCount} version${succeededCount === 1 ? "" : "s"} to fit ${targetDurationSeconds}s.`,
          );
        }
        return;
      }

      let request = recovering ? pendingRemix : null;
      if (!request) {
        if (useMultiSectionRemix) {
          const sectionMode: TalkingHeadAvatarMode = isAvatar6 ? activeAvatarMode : "full";
          const includeExtraSections = isAvatar6 && sectionMode !== "full";
          const demoBeats = includeExtraSections ? buildDemoBeatsForAi() : undefined;
          const cleanedDemoNotes = includeExtraSections ? demoNotes.trim() : "";
          const activeDemoDuration =
            (sectionMode === "talk_demo" || sectionMode === "sandwich") &&
            typeof demoDurationSeconds === "number"
              ? demoDurationSeconds
              : undefined;
          request = {
            mode: "sections",
            requestKey: crypto.randomUUID(),
            avatarMode: sectionMode,
            ...(reference ? { referenceId: reference.id } : {}),
            ...(source?.sourceSha256 ? { sourceSha256: source.sourceSha256 } : {}),
            ...(business?.ready && typeof business.version === "number"
              ? { businessProfileVersion: business.version }
              : {}),
            hookScript: script.trim(),
            ...(includeExtraSections && demoScript.trim() ? { demoScript: demoScript.trim() } : {}),
            ...(includeExtraSections && outroScript.trim() ? { outroScript: outroScript.trim() } : {}),
            ...(isCutoutWorkflow ? { targetDurationSeconds } : {}),
            ...(activeDemoDuration !== undefined ? { demoDurationSeconds: activeDemoDuration } : {}),
            ...(cleanedDemoNotes ? { demoNotes: cleanedDemoNotes } : {}),
            ...(demoBeats?.length ? { demoBeats } : {}),
            ...(effectiveTighten ? { tighten: true } : {}),
            ...(fitDemoRequested ? { fitDemoOnly: true } : {}),
            reviewed: true,
          };
        } else {
          const targetDurationSeconds = hasTalkingHeadRemixDurationLimit(reference!.id)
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
            referenceId: reference!.id,
            sourceSha256: source!.sourceSha256,
            transcriptSha256: source!.transcriptSha256,
            selectionSha256: source!.selectionSha256,
            businessProfileVersion: business!.version!,
            script: script.trim(),
            reviewed: true,
            ...(targetDurationSeconds !== undefined ? { targetDurationSeconds } : {}),
          };
        }
        savePending(request, storageSha);
      }

      const wireRequest =
        request.mode === "sections" && "fitDemoOnly" in request
          ? (() => {
              const { fitDemoOnly: _omit, ...rest } = request;
              void _omit;
              return rest;
            })()
          : request;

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
          ...(!recovering ? { body: JSON.stringify(wireRequest) } : {}),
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
          savePending(null, storageSha);
        }
        throw new Error(
          result?.message || "Could not remix this script right now. Your words are kept.",
        );
      }

      if (result.mode === "sections") {
        const isFitDemoOnly =
          fitDemoRequested || (request.mode === "sections" && request.fitDemoOnly === true);
        const rawDemo = typeof result.demoScript === "string" ? result.demoScript.trim() : "";
        if (isFitDemoOnly) {
          if (!rawDemo) {
            throw new Error("Could not adjust the demo script length. Your current words are kept.");
          }
          savePending(null, storageSha);
          onDemoScriptChange?.(rawDemo);
          if (syncLinesToDemo && backgroundMedia.length > 0 && onReplaceBackgroundMedia) {
            const returnedBeatLines =
              Array.isArray(result.demoBeatLines) &&
              result.demoBeatLines.length === backgroundMedia.length
                ? (result.demoBeatLines as string[])
                : null;
            if (returnedBeatLines) {
              onReplaceBackgroundMedia(
                backgroundMedia.map((item, segIdx) => ({
                  ...item,
                  scriptLine: returnedBeatLines[segIdx] ?? "",
                })),
              );
            } else {
              onReplaceBackgroundMedia(distributeScriptToBeats(backgroundMedia, rawDemo));
            }
          }
          setRemixNotice(
            typeof demoDurationSeconds === "number"
              ? `Adjusted demo voiceover to ~${demoDurationSeconds}s. Your hook and CTA were kept.`
              : "Adjusted demo voiceover length. Your hook and CTA were kept.",
          );
          return;
        }
        if (typeof result.hookScript !== "string" || !result.hookScript.trim()) {
          throw new Error("The remixed script sections could not be verified.");
        }
        savePending(null, storageSha);
        const appliedExtraSections = isAvatar6 && (activeAvatarMode === "cutout" ? cutoutNeedsSplitTabs : activeAvatarMode !== "full");
        const mergedForSingleCutout = activeAvatarMode === "cutout" && !cutoutNeedsSplitTabs && rawDemo;
        const finalHookText = mergedForSingleCutout
          ? [result.hookScript.trim(), rawDemo].filter(Boolean).join(" ")
          : result.hookScript.trim();
        if (mergedForSingleCutout) {
          onScriptChange(finalHookText, { recommendDuration: true });
          onDemoScriptChange?.("");
        } else {
          onScriptChange(result.hookScript, { recommendDuration: true });
          if (appliedExtraSections && rawDemo && onDemoScriptChange) {
            onDemoScriptChange(rawDemo);
          }
        }
        if (
          appliedExtraSections &&
          typeof result.outroScript === "string" &&
          result.outroScript.trim() &&
          onOutroScriptChange
        ) {
          onOutroScriptChange(result.outroScript);
        }
        if (syncLinesToDemo && backgroundMedia.length > 0 && onReplaceBackgroundMedia) {
          const returnedBeatLines =
            Array.isArray(result.demoBeatLines) &&
            result.demoBeatLines.length === backgroundMedia.length
              ? (result.demoBeatLines as string[])
              : null;
          if (returnedBeatLines) {
            onReplaceBackgroundMedia(
              backgroundMedia.map((item, segIdx) => ({
                ...item,
                scriptLine: returnedBeatLines[segIdx] ?? "",
              })),
            );
          } else {
            const syncedCombined = demoOnlyBeatSync
              ? rawDemo
              : mergedForSingleCutout
                ? finalHookText
                : [finalHookText, rawDemo].filter(Boolean).join(" ");
            onReplaceBackgroundMedia(distributeScriptToBeats(backgroundMedia, syncedCombined));
          }
        }
        setRemixNotice(
          effectiveTighten
            ? `Tightened script to fit ${targetDurationSeconds}s.`
            : appliedExtraSections
              ? business?.name
                ? `Remixed all sections for ${business.name}.`
                : "Remixed all sections for your business."
              : business?.name
                ? `Remixed for ${business.name}.`
                : "Remixed for your business.",
        );
        return;
      }

      if (
        !reference ||
        !source ||
        result.referenceId !== reference.id ||
        result.sourceSha256 !== source.sourceSha256 ||
        typeof result.script !== "string" ||
        !result.script.trim()
      ) {
        throw new Error("The remixed script could not be verified.");
      }
      savePending(null, storageSha);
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

  async function handleGenerateBlueprintVersions(requestedCount: 1 | 3) {
    if (remixInFlightRef.current || remixBusy || disabled || !ownerId || !onApplyScriptVariants) return;
    const effectiveMode: TalkingHeadAvatarMode = isAvatar6 ? activeAvatarMode : "full";
    const matchingPending =
      pendingRemix &&
      pendingRemix.mode === "blueprint_versions" &&
      pendingRemix.avatarMode === effectiveMode
        ? pendingRemix
        : null;
    const recovering = Boolean(matchingPending);
    const trimmedHook = script.trim();
    const trimmedDemo = effectiveMode !== "full" ? demoScript.trim() : "";
    const trimmedOutro = effectiveMode === "sandwich" ? outroScript.trim() : "";
    const hasWrittenDraft = Boolean(trimmedHook || trimmedDemo || trimmedOutro);
    // Only treat the script boxes as factual user notes when starting from scratch (no reference selected);
    // with a reference selected, competitor copy stays isolated in sourceSections and never enters customInstructions.
    const hasUserCustomDraft = !reference && hasWrittenDraft;
    if (!recovering && !remixEnabled) return;
    if (!recovering && !business?.ready && !hasUserCustomDraft) {
      setRemixError(
        reference
          ? "Add your business context in Settings first so AI can remix this reference for your business."
          : "Write a quick idea in the script box or save your business context in Settings.",
      );
      return;
    }
    const storageSha = `blueprint-versions-${effectiveMode}`;
    remixInFlightRef.current = true;
    setRemixBusy(true);
    setRemixError(null);
    setRemixNotice(null);

    try {
      const token = await getCurrentUserIdToken(ownerId);
      if (!activeRef.current) return;
      if (!token) throw new Error("Sign in before writing scripts with AI.");

      let request = matchingPending;
      if (!request) {
        const combinedDraft = [trimmedHook, trimmedDemo, trimmedOutro].filter(Boolean).join(" ").trim();
        const rewriteNote = hasUserCustomDraft
          ? `Rewrite and polish the user's draft/notes into natural spoken UGC: ${combinedDraft}`.slice(0, 490)
          : "";
        const demoBeats = effectiveMode !== "full" ? buildDemoBeatsForAi() : undefined;
        const cleanedDemoNotes = effectiveMode !== "full" ? demoNotes.trim() : "";
        const activeDemoDuration =
          (effectiveMode === "talk_demo" || effectiveMode === "sandwich") &&
          typeof demoDurationSeconds === "number"
            ? demoDurationSeconds
            : undefined;
        request = {
          mode: "blueprint_versions",
          requestKey: crypto.randomUUID(),
          avatarMode: effectiveMode,
          count: requestedCount,
          concept: "auto",
          ...(rewriteNote ? { customInstructions: rewriteNote } : {}),
          ...(reference ? { referenceId: reference.id } : {}),
          ...(hasWrittenDraft
            ? {
                sourceSections: {
                  ...(trimmedHook ? { hookScript: trimmedHook } : {}),
                  ...(trimmedDemo ? { demoScript: trimmedDemo } : {}),
                  ...(trimmedOutro ? { outroScript: trimmedOutro } : {}),
                },
              }
            : {}),
          ...(business?.ready && typeof business.version === "number"
            ? { businessProfileVersion: business.version }
            : {}),
          ...(isCutoutWorkflow ? { targetDurationSeconds } : {}),
          ...(activeDemoDuration !== undefined ? { demoDurationSeconds: activeDemoDuration } : {}),
          ...(cleanedDemoNotes ? { demoNotes: cleanedDemoNotes } : {}),
          ...(demoBeats?.length ? { demoBeats } : {}),
        };
        savePending(request, storageSha);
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
          savePending(null, storageSha);
        }
        throw new Error(
          result?.message || "Could not generate script versions right now. Your current text is kept.",
        );
      }

      if (result.mode !== "blueprint_versions" || !Array.isArray(result.versions) || result.versions.length < 1) {
        throw new Error("The generated script versions could not be verified.");
      }

      const mergeCutoutSingleScript = activeAvatarMode === "cutout" && !cutoutNeedsSplitTabs;
      const variants: TalkingHeadScriptVariant[] = result.versions.map(
        (
          item: {
            label?: string;
            angle?: string;
            hookScript?: string;
            demoScript?: string;
            outroScript?: string;
            deliveryStyle?: string;
            demoBeatLines?: string[];
          },
          index: number,
        ) => {
          const hookText = typeof item.hookScript === "string" ? item.hookScript.trim() : "";
          const demoText = typeof item.demoScript === "string" ? item.demoScript.trim() : "";
          const outroText = typeof item.outroScript === "string" ? item.outroScript.trim() : "";
          const variantDelivery =
            typeof item.deliveryStyle === "string" && item.deliveryStyle.trim()
              ? item.deliveryStyle.replace(/\s+/gu, " ").trim().slice(0, 120)
              : undefined;
          const finalHook = mergeCutoutSingleScript
            ? [hookText, demoText].filter(Boolean).join(" ")
            : hookText;
          const finalDemo = !mergeCutoutSingleScript && demoText ? demoText : undefined;
          const returnedBeats =
            syncLinesToDemo &&
            backgroundMedia.length > 0 &&
            Array.isArray(item.demoBeatLines) &&
            item.demoBeatLines.length === backgroundMedia.length
              ? item.demoBeatLines.map((line) => (typeof line === "string" ? line.trim() : ""))
              : null;
          const beatLines =
            returnedBeats ??
            (syncLinesToDemo && backgroundMedia.length > 0
              ? distributeScriptToBeats(
                  backgroundMedia,
                  demoOnlyBeatSync
                    ? finalDemo ?? ""
                    : [finalHook, finalDemo].filter(Boolean).join(" "),
                ).map((seg) => seg.scriptLine ?? "")
              : undefined);
          return {
            id: `v${index + 1}-${crypto.randomUUID().slice(0, 6)}`,
            label: typeof item.label === "string" && item.label.trim() ? item.label.trim() : `Version ${index + 1}`,
            angle: typeof item.angle === "string" ? item.angle.trim() : "",
            hookScript: finalHook,
            ...(finalDemo ? { demoScript: finalDemo } : {}),
            ...(outroText ? { outroScript: outroText } : {}),
            ...(variantDelivery ? { deliveryStyle: variantDelivery } : {}),
            ...(beatLines ? { beatLines } : {}),
          };
        },
      );
      savePending(null, storageSha);
      onApplyScriptVariants(variants, 0);
      if (syncLinesToDemo && backgroundMedia.length > 0 && onReplaceBackgroundMedia && variants[0]?.beatLines) {
        onReplaceBackgroundMedia(
          backgroundMedia.map((item, segIdx) => ({
            ...item,
            scriptLine: variants[0]!.beatLines?.[segIdx] ?? "",
          })),
        );
      }
      setRemixNotice(
        variants.length > 1
          ? `Generated ${variants.length} distinct script versions — edit any version tab or generate all ${variants.length} videos in one batch.`
          : business?.name
            ? `Generated a fresh script for ${business.name}.`
            : "Generated a fresh script for this format.",
      );
    } catch (error) {
      if (activeRef.current) {
        setRemixError(
          error instanceof Error
            ? error.message
            : "Could not generate script versions. Your current text is kept.",
        );
      }
    } finally {
      remixInFlightRef.current = false;
      if (activeRef.current) setRemixBusy(false);
    }
  }

  const effectiveVoiceSpeed =
    typeof reference?.script?.blueprint?.voiceSpeed === "number" &&
    Number.isFinite(reference.script.blueprint.voiceSpeed)
      ? Math.min(1.2, Math.max(0.8, reference.script.blueprint.voiceSpeed))
      : undefined;
  const speechEstimate = script.trim() ? estimateTalkingHeadSpeechSeconds(script) : 0;
  const avatarEstimate = isAvatar6
    ? estimateTalkingHeadAvatarDurations({
        mode: activeAvatarMode,
        hookScript: script,
        demoScript,
        outroScript,
        ...(effectiveVoiceSpeed !== undefined ? { speed: effectiveVoiceSpeed } : {}),
      })
    : null;
  const allVariantsBilledSeconds =
    isAvatar6 && scriptVariants.length > 1
      ? Math.max(
          ...scriptVariants.map(
            (variant) =>
              estimateTalkingHeadAvatarDurations({
                mode: activeAvatarMode,
                hookScript: variant.hookScript,
                demoScript: variant.demoScript,
                outroScript: variant.outroScript,
                ...(effectiveVoiceSpeed !== undefined ? { speed: effectiveVoiceSpeed } : {}),
              }).billedAvatarSeconds,
          ),
        )
      : avatarEstimate?.billedAvatarSeconds ?? 0;
  const isMultiVariantBatch =
    isAvatar6 &&
    generateAllVariants &&
    scriptVariants.length > 1 &&
    generationSettings.quantity === scriptVariants.length;
  const billedSecondsForBatch = isMultiVariantBatch
    ? allVariantsBilledSeconds
    : avatarEstimate?.billedAvatarSeconds ?? 0;
  const allVariantsCreditsEstimate =
    allVariantsBilledSeconds *
    getVideoModelCreditsPerSecond("heygen_avatar_6") *
    Math.max(1, scriptVariants.length);
  const avatarCreditsEstimate = avatarEstimate
    ? billedSecondsForBatch *
      getVideoModelCreditsPerSecond("heygen_avatar_6") *
      generationSettings.quantity
    : 0;
  const singleVersionCreditsEstimate = avatarEstimate
    ? avatarEstimate.billedAvatarSeconds * getVideoModelCreditsPerSecond("heygen_avatar_6")
    : 0;
  const activeVariant = scriptVariants[activeVariantIndex] ?? null;
  const effectiveVideoItemDuration = (item: TalkingHeadAvatarBackgroundSource): number => {
    if (item.kind !== "video") return 0;
    const rawDur = typeof item.durationSeconds === "number" && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0 ? item.durationSeconds : 0;
    const hasStart = typeof item.trimStartSec === "number" && Number.isFinite(item.trimStartSec);
    const hasEnd = typeof item.trimEndSec === "number" && Number.isFinite(item.trimEndSec);
    if (hasStart || hasEnd) {
      const s = hasStart ? Math.max(0, item.trimStartSec!) : 0;
      const e = hasEnd ? item.trimEndSec! : rawDur;
      if (e > s + 0.25) return Math.round((e - s) * 100) / 100;
    }
    return rawDur;
  };
  const videoBackgroundItems = backgroundMedia.filter((item) => item.kind === "video");
  const allVideoBackgroundDurationsKnown =
    videoBackgroundItems.length > 0 &&
    videoBackgroundItems.every((item) => effectiveVideoItemDuration(item) > 0);
  const totalVideoBackgroundSeconds = allVideoBackgroundDurationsKnown
    ? videoBackgroundItems.reduce((sum, item) => sum + effectiveVideoItemDuration(item), 0)
    : 0;
  const targetDemoSlotSeconds = avatarEstimate
    ? activeAvatarMode === "cutout"
      ? avatarEstimate.totalEstimatedSeconds
      : avatarEstimate.demoSeconds
    : 0;
  const plannedSlots =
    isAvatar6 &&
    talkingHeadAvatarModeRequiresBackgroundMedia(activeAvatarMode) &&
    targetDemoSlotSeconds >= 1
      ? planAvatarBackgroundSlotDurations(
          backgroundMedia.map((item) =>
            item.kind === "video" ? { ...item, durationSeconds: effectiveVideoItemDuration(item) || item.durationSeconds } : item,
          ),
          targetDemoSlotSeconds,
        )
      : [];
  const plannedVideoSlotSeconds = backgroundMedia.reduce(
    (sum, item, idx) => (item.kind === "video" ? sum + (plannedSlots[idx] ?? 0) : sum),
    0,
  );
  const demoPacingPlan =
    isAvatar6 &&
    talkingHeadAvatarModeRequiresBackgroundMedia(activeAvatarMode) &&
    totalVideoBackgroundSeconds > 0 &&
    plannedVideoSlotSeconds >= 0.5
      ? computeDemoVideoSpeedFit(totalVideoBackgroundSeconds, plannedVideoSlotSeconds)
      : null;
  const cutoutTargetVoiceSec = Math.max(
    5,
    avatarEstimate && avatarEstimate.totalEstimatedSeconds > 0
      ? avatarEstimate.totalEstimatedSeconds
      : targetDurationSeconds,
  );
  const cutoutDemoPacingGuidance =
    isCutoutWorkflow && totalVideoBackgroundSeconds > 0
      ? getCutoutDemoPacingGuidance(totalVideoBackgroundSeconds, cutoutTargetVoiceSec)
      : null;
  const onlyStaticImages = backgroundMedia.length > 0 && videoBackgroundItems.length === 0;
  const staticSlideSeconds = onlyStaticImages ? cutoutTargetVoiceSec / backgroundMedia.length : null;
  const cutoutExceedsTarget =
    isCutoutWorkflow && Boolean(avatarEstimate && avatarEstimate.totalEstimatedSeconds > targetDurationSeconds);
  const cutoutExceedsMaxCap =
    isCutoutWorkflow && Boolean(avatarEstimate && avatarEstimate.totalEstimatedSeconds > TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS);
  const effectiveMaxCapSec =
    isCutoutWorkflow || activeAvatarMode === "cutout" ? TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS : 90;
  const cutoutOverLimitVariantIndices =
    isCutoutWorkflow && scriptVariants.length > 1
      ? scriptVariants
          .map((variant, idx) => {
            const est = estimateTalkingHeadAvatarDurations({
              mode: activeAvatarMode,
              hookScript: variant.hookScript,
              demoScript: variant.demoScript,
              outroScript: variant.outroScript,
              ...(effectiveVoiceSpeed !== undefined ? { speed: effectiveVoiceSpeed } : {}),
            });
            return est.totalEstimatedSeconds > targetDurationSeconds ||
              est.totalEstimatedSeconds > TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS
              ? idx
              : -1;
          })
          .filter((idx) => idx >= 0)
      : [];
  const otherInvalidVariant = isMultiVariantBatch
    ? scriptVariants
        .map((variant, idx) => {
          if (idx === activeVariantIndex) return null;
          const est = estimateTalkingHeadAvatarDurations({
            mode: activeAvatarMode,
            hookScript: variant.hookScript,
            demoScript: variant.demoScript,
            outroScript: variant.outroScript,
            ...(effectiveVoiceSpeed !== undefined ? { speed: effectiveVoiceSpeed } : {}),
          });
          const onCamSeconds = est.onCameraSeconds ?? 0;
          if (Math.ceil(onCamSeconds) > 60) {
            return {
              index: idx,
              label: variant.label,
              reason: `on-camera talking is ~${onCamSeconds.toFixed(0)}s (max 60s)`,
            };
          }
          if (est.totalEstimatedSeconds > effectiveMaxCapSec) {
            return {
              index: idx,
              label: variant.label,
              reason: `~${est.totalEstimatedSeconds.toFixed(0)}s (max ${effectiveMaxCapSec}s)`,
            };
          }
          if (
            variant.hookScript.trim().length > 1000 ||
            (variant.demoScript?.trim().length ?? 0) > 1000 ||
            (variant.outroScript?.trim().length ?? 0) > 1000
          ) {
            return {
              index: idx,
              label: variant.label,
              reason: "exceeds 1,000-character section limit",
            };
          }
          const combinedLen = [
            variant.hookScript.trim(),
            variant.demoScript?.trim() ?? "",
            variant.outroScript?.trim() ?? "",
          ]
            .filter(Boolean)
            .join(" ").length;
          if (combinedLen > 1500) {
            return {
              index: idx,
              label: variant.label,
              reason: "exceeds 1,500-character combined script limit",
            };
          }
          return null;
        })
        .find((entry) => entry !== null) ?? null
    : null;

  const distributeScriptToBeats = (
    items: TalkingHeadAvatarBackgroundSource[],
    combinedText: string,
  ): TalkingHeadAvatarBackgroundSource[] => {
    const clean = combinedText.replace(/\s+/gu, " ").trim();
    if (!items.length) return items;
    if (!clean) return items.map((item) => ({ ...item, scriptLine: item.scriptLine ?? "" }));
    const sentences = clean.match(/[^.!?]+[.!?]*/gu)?.map((s) => s.trim()).filter(Boolean) ?? [clean];
    const buckets: string[] = Array.from({ length: items.length }, () => "");
    if (sentences.length >= items.length) {
      sentences.forEach((sentence, idx) => {
        const targetIdx = Math.min(items.length - 1, Math.floor((idx * items.length) / sentences.length));
        buckets[targetIdx] = buckets[targetIdx] ? `${buckets[targetIdx]} ${sentence}` : sentence;
      });
    } else {
      const words = clean.split(/\s+/u).filter(Boolean);
      const chunk = Math.max(1, Math.ceil(words.length / items.length));
      for (let i = 0; i < items.length; i += 1) {
        buckets[i] = words.slice(i * chunk, (i + 1) * chunk).join(" ");
      }
    }
    return items.map((item, idx) => ({ ...item, scriptLine: buckets[idx] ?? "" }));
  };

  const handleToggleSyncLines = (nextEnabled: boolean) => {
    setSyncLinesToDemo(nextEnabled);
    if (!onReplaceBackgroundMedia) return;
    const combined = demoOnlyBeatSync
      ? demoScript.trim()
      : [script.trim(), demoScript.trim()].filter(Boolean).join(" ").trim();
    if (!nextEnabled) {
      const joinedFromLines = backgroundMedia.map((item) => item.scriptLine?.trim() ?? "").filter(Boolean).join(" ");
      if (joinedFromLines) {
        if (demoOnlyBeatSync) {
          onDemoScriptChange?.(joinedFromLines);
        } else {
          onScriptChange(joinedFromLines);
          onDemoScriptChange?.("");
        }
      }
      onReplaceBackgroundMedia(backgroundMedia.map((item) => ({ ...item, scriptLine: undefined })));
      if (scriptVariants.length > 1 && onApplyScriptVariants) {
        onApplyScriptVariants(
          scriptVariants.map((variant, idx) => {
            const copy = { ...variant };
            delete copy.beatLines;
            if (idx === activeVariantIndex && joinedFromLines) {
              if (demoOnlyBeatSync) {
                copy.demoScript = joinedFromLines;
              } else {
                copy.hookScript = joinedFromLines;
                copy.demoScript = "";
              }
            }
            return copy;
          }),
          activeVariantIndex,
        );
      }
      return;
    }
    let working = backgroundMedia;
    if (
      working.length === 1 &&
      working[0]!.kind === "video" &&
      typeof working[0]!.durationSeconds === "number" &&
      working[0]!.durationSeconds >= 3
    ) {
      const single = working[0]!;
      const dur = single.durationSeconds!;
      const t1 = Math.round((dur / 3) * 10) / 10;
      const t2 = Math.round(((dur * 2) / 3) * 10) / 10;
      const end = Math.round(dur * 10) / 10;
      working = [
        { ...single, trimStartSec: 0, trimEndSec: t1 },
        { ...single, id: crypto.randomUUID(), trimStartSec: t1, trimEndSec: t2 },
        { ...single, id: crypto.randomUUID(), trimStartSec: t2, trimEndSec: end },
      ];
    }
    const seeded = distributeScriptToBeats(working, combined);
    onReplaceBackgroundMedia(seeded);
    const syncedText = seeded.map((item) => item.scriptLine?.trim() ?? "").filter(Boolean).join(" ");
    if (scriptVariants.length > 1 && onApplyScriptVariants) {
      const updatedVariants = scriptVariants.map((variant, idx) => {
        if (idx === activeVariantIndex) {
          return {
            ...variant,
            ...(syncedText
              ? demoOnlyBeatSync
                ? { demoScript: syncedText }
                : { hookScript: syncedText, demoScript: "" }
              : {}),
            beatLines: seeded.map((item) => item.scriptLine ?? ""),
          };
        }
        const vCombined = demoOnlyBeatSync
          ? (variant.demoScript ?? "").trim()
          : [variant.hookScript.trim(), variant.demoScript?.trim() ?? ""]
              .filter(Boolean)
              .join(" ");
        const vSeeded = distributeScriptToBeats(working, vCombined);
        return {
          ...variant,
          beatLines: vSeeded.map((item) => item.scriptLine ?? ""),
        };
      });
      onApplyScriptVariants(updatedVariants, activeVariantIndex);
    } else if (syncedText) {
      if (demoOnlyBeatSync) {
        onDemoScriptChange?.(syncedText);
      } else {
        onScriptChange(syncedText);
        onDemoScriptChange?.("");
      }
    }
  };

  const handleBeatLineChange = (id: string, value: string) => {
    if (!onUpdateBackgroundItem) return;
    onUpdateBackgroundItem(id, { scriptLine: value });
    const joined = backgroundMedia
      .map((item) => (item.id === id ? value : item.scriptLine ?? "").trim())
      .filter(Boolean)
      .join(" ");
    if (demoOnlyBeatSync) {
      onDemoScriptChange?.(joined);
    } else {
      onScriptChange(joined);
      if (demoScript.trim()) onDemoScriptChange?.("");
    }
  };
  const maxModelDuration = durations.at(-1) ?? 30;
  const speechTooLong = !isAvatar6 && soundOn && speechEstimate > generationSettings.duration;
  const speechExceedsModelMax = !isAvatar6 && soundOn && speechEstimate > maxModelDuration;
  const recommendedDuration = recommendTalkingHeadAutoDuration(
    model,
    script,
    reference?.durationSeconds,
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
      : recommendTalkingHeadAutoDuration(nextModel, script, reference?.durationSeconds);
    onGenerationSettingsChange({
      model: nextModel,
      duration: nextDuration as AIStudioVideoDuration,
      ...(nextModel === "heygen_avatar_6" ? { resolution: "1080p" } : {}),
    });
  };

  const handleCutoutLayoutSelect = (nextLayout: CutoutAvatarLayout) => {
    if (
      activeAvatarMode === "cutout" &&
      nextLayout !== "center_to_bottom_left" &&
      !syncLinesToDemo &&
      demoScript.trim()
    ) {
      const merged = [script.trim(), demoScript.trim()].filter(Boolean).join("\n\n");
      onScriptChange(merged);
      onDemoScriptChange?.("");
      setActiveScriptPart("hook");
    }
    onCutoutLayoutChange?.(nextLayout);
  };

  const hasMultiPartScript =
    isAvatar6 && (activeAvatarMode === "cutout" ? cutoutNeedsSplitTabs : activeAvatarMode !== "full");
  const visibleScriptPart: "hook" | "demo" | "outro" = !hasMultiPartScript
    ? "hook"
    : activeAvatarMode !== "sandwich" && activeScriptPart === "outro"
      ? "hook"
      : activeScriptPart;
  const activeTextareaId =
    visibleScriptPart === "demo"
      ? demoScriptId
      : visibleScriptPart === "outro"
        ? outroScriptId
        : scriptId;
  const activeModelLabel =
    model === "heygen_avatar_6"
      ? "HeyGen"
      : (modelOptions.find((option) => option.value === model)?.label ?? "HeyGen");
  const shortCutoutLabel =
    cutoutLayout === "bottom_right_fixed"
      ? "Bottom-right"
      : cutoutLayout === "corner_hop"
        ? "Corner hop"
        : cutoutLayout === "bottom_left_fixed"
          ? "Bottom-left"
          : cutoutLayout === "bottom_center_fixed"
            ? "Bottom-center"
            : "Center → corner";
  const scriptSectionTabs: ReadonlyArray<{
    id: "hook" | "demo" | "outro";
    label: string;
    filled: boolean;
  }> =
    activeAvatarMode === "sandwich"
      ? [
          { id: "hook", label: "Hook", filled: script.trim().length > 0 },
          { id: "demo", label: "Demo", filled: demoScript.trim().length > 0 },
          { id: "outro", label: "CTA", filled: outroScript.trim().length > 0 },
        ]
      : activeAvatarMode === "cutout"
        ? [
            { id: "hook", label: "Hook", filled: script.trim().length > 0 },
            { id: "demo", label: "Walkthrough", filled: demoScript.trim().length > 0 },
          ]
        : [
            { id: "hook", label: "Hook", filled: script.trim().length > 0 },
            { id: "demo", label: "Demo", filled: demoScript.trim().length > 0 },
          ];
  const effectiveAiMode: TalkingHeadAvatarMode = isAvatar6 ? activeAvatarMode : "full";
  const targetAiCount: 1 | 3 = isAvatar6 && generationSettings.quantity >= 3 ? 3 : 1;
  const hasUserScript = Boolean(
    script.trim() ||
      (hasMultiPartScript && demoScript.trim()) ||
      (activeAvatarMode === "sandwich" && outroScript.trim()),
  );
  const hasPendingBlueprint = Boolean(
    pendingRemix?.mode === "blueprint_versions" && pendingRemix.avatarMode === effectiveAiMode,
  );
  const hasPendingLegacyRemix = Boolean(pendingRemix && pendingRemix.mode !== "blueprint_versions");
  const useLegacySourceRemix = Boolean(
    !isAvatar6 && !source?.unified && source && script.trim().length > 0 && script.trim() === source.hookText.trim(),
  );
  const useReferenceSectionsRemix = Boolean(
    targetAiCount === 1 &&
      reference &&
      hasUserScript &&
      (useMultiSectionRemix || source),
  );
  const aiButtonAvailable = Boolean(onApplyScriptVariants || source);
  const aiButtonDisabled =
    disabled ||
    remixBusy ||
    !ownerId ||
    (!hasPendingBlueprint && !hasPendingLegacyRemix && !remixEnabled);
  const shortBusinessLabel = business?.name?.trim()
    ? business.name.trim().length > 14
      ? `${business.name.trim().slice(0, 13)}…`
      : business.name.trim()
    : null;
  const aiButtonLabel = remixBusy
    ? "Remixing…"
    : hasPendingBlueprint || hasPendingLegacyRemix
      ? "Check script"
      : shortBusinessLabel
        ? shortBusinessLabel
        : "AI Remix";
  const handleInlineAiWrite = () => {
    if (hasPendingLegacyRemix) {
      void handleRemixForBusiness();
      return;
    }
    if (hasPendingBlueprint) {
      void handleGenerateBlueprintVersions(targetAiCount);
      return;
    }
    if (useReferenceSectionsRemix || useLegacySourceRemix || !onApplyScriptVariants) {
      void handleRemixForBusiness();
      return;
    }
    void handleGenerateBlueprintVersions(targetAiCount);
  };

  return (
    <section
      aria-label="Talking head automatic composer"
      data-talking-head-auto-composer
      className={cn(creation.composer, "space-y-3.5")}
    >
      <h2 className="sr-only">Create Talking Head</h2>

      {/* 1. Compact Selected Video Header (only shown after clicking Recreate on a reference) */}
      {reference ? (
        <div
          data-talking-head-selected-reference={reference.id}
          className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-card-muted/40 px-2.5 py-2"
        >
          <div className="relative h-12 w-9 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-background">
            {reference.posterUrl ? (
              <img
                src={reference.posterUrl}
                alt={reference.title}
                className="h-full w-full object-cover"
              />
            ) : null}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground-strong">
              {reference.title}
            </p>
            <div className="mt-1 flex items-center gap-1.5 min-w-0">
              <span className="inline-flex shrink-0 items-center rounded-full border border-border/70 bg-card px-2 py-0.5 text-[10px] font-medium text-foreground">
                {getTalkingHeadReferenceFormatBadge(reference.workflowRecipe, reference.silentDemo)}
              </span>
              <span className="truncate text-[11px] tabular-nums text-muted">
                {reference.durationSeconds.toFixed(1)}s
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={onChangeReference}
              className="h-7 px-2 text-xs text-muted hover:text-foreground"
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
              className="size-7 text-muted hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      {/* 2. Influencer + Voice Horizontal Rows (equal-width, zero dead space) */}
      <section aria-label="Influencer and voice references" className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground-strong">Influencer</span>
            <span className="text-[11px] text-muted">
              {creator.assets.length ? `${creator.assets.length}/5` : "Required"}
            </span>
          </div>
          <TalkingHeadCreatorPicker
            creator={creator}
            imageReferences={creator}
            ownerId={ownerId}
            layout="row"
            startingFrameMaxBytes={getVideoReferencePolicy(model).maxImageBytes}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground-strong">Voice</span>
            <span className="text-[11px] text-muted">
              {isAvatar6
                ? voiceId
                  ? "Selected"
                  : "Required"
                : audio.asset
                  ? "Attached"
                  : "Optional"}
            </span>
          </div>
          {isAvatar6 && onVoiceIdChange ? (
            <TalkingHeadVoicePicker
              ownerId={ownerId}
              value={voiceId}
              onChange={onVoiceIdChange}
              disabled={disabled}
            />
          ) : (
            <WorkflowAudioReference
              audio={audio}
              audioLabel="Talking head audio"
              audioMode={audioMode}
              onAudioModeChange={onAudioModeChange}
              ownerId={ownerId}
              layout="row"
              model={model}
            />
          )}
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

        {!isAvatar6 && audio.asset && !voiceSupported ? (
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

      {/* 3. Flat Script Section (Tabbed Hook / Demo / CTA + Standalone Pill Remix Button) */}
      <div className={cn(creation.instructionsField, "space-y-2")} data-talking-head-blueprint-generator>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={activeTextareaId} className="text-xs font-semibold text-foreground-strong">
            Script
          </label>
          <div className="flex items-center gap-2">
            {isCutoutWorkflow && onTargetDurationChange ? (
              <div
                role="group"
                aria-label="Target cutout length"
                data-cutout-target-duration
                className="inline-flex items-center rounded-md border border-border/70 bg-card-muted/60 p-0.5 text-[11px]"
              >
                {TALKING_HEAD_CUTOUT_TARGET_DURATIONS.map((sec) => {
                  const selected = targetDurationSeconds === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      disabled={disabled || remixBusy}
                      aria-pressed={selected}
                      onClick={() => onTargetDurationChange(sec)}
                      className={cn(
                        "rounded px-1.5 py-0.5 font-medium tabular-nums transition-colors",
                        selected
                          ? "bg-card text-foreground-strong shadow-xs"
                          : "text-muted hover:text-foreground",
                      )}
                    >
                      {sec}s
                    </button>
                  );
                })}
              </div>
            ) : null}
            <span
              className={cn(
                "shrink-0 whitespace-nowrap text-[11px] tabular-nums",
                speechTooLong || cutoutExceedsMaxCap
                  ? "font-medium text-destructive"
                  : cutoutExceedsTarget
                    ? "font-medium text-amber-500"
                    : "text-muted",
              )}
            >
              {loadingScript
                ? "Loading…"
                : isCutoutWorkflow && avatarEstimate
                  ? `~${avatarEstimate.totalEstimatedSeconds.toFixed(0)}s / ${targetDurationSeconds}s · ${avatarCreditsEstimate} cr`
                  : isAvatar6 && avatarEstimate
                    ? `~${avatarEstimate.totalEstimatedSeconds.toFixed(0)}s · ${avatarCreditsEstimate} cr`
                    : script.trim()
                      ? `~${speechEstimate.toFixed(1)}s / ${generationSettings.duration}s`
                      : `${generationSettings.duration}s video`}
            </span>
          </div>
        </div>

        {isAvatar6 && scriptVariants.length > 1 && onSelectScriptVariant ? (
          <div
            data-talking-head-version-tabs
            className="space-y-1.5 rounded-lg border border-primary/30 bg-primary/5 p-2"
          >
            <div className="flex items-center justify-between gap-1.5">
              <div
                role="tablist"
                aria-label="Generated script versions"
                className="flex min-w-0 flex-wrap items-center gap-1"
              >
                {scriptVariants.map((variant, idx) => {
                  const selected = idx === activeVariantIndex;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      disabled={disabled}
                      onClick={() => onSelectScriptVariant(idx)}
                      className={cn(
                        "rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors",
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border/70 bg-card text-foreground hover:bg-card-muted",
                      )}
                    >
                      V{idx + 1} · {variant.label}
                    </button>
                  );
                })}
              </div>
              {onClearScriptVariants ? (
                <button
                  type="button"
                  disabled={disabled}
                  aria-label="Dismiss script version tabs"
                  onClick={onClearScriptVariants}
                  className="shrink-0 rounded p-0.5 text-muted hover:text-foreground disabled:opacity-50"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
            {activeVariant?.angle || activeVariant?.deliveryStyle ? (
              <p
                className="truncate text-[11px] text-muted"
                title={[activeVariant.angle, activeVariant.deliveryStyle ? `Delivery: ${activeVariant.deliveryStyle}` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              >
                {[activeVariant.angle, activeVariant.deliveryStyle ? `Delivery: ${activeVariant.deliveryStyle}` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            {onGenerateAllVariantsChange ? (
              <div
                data-talking-head-batch-mode
                className="grid grid-cols-2 gap-1"
                role="radiogroup"
                aria-label="Video batch generation mode"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={generateAllVariants}
                  disabled={disabled}
                  onClick={() => onGenerateAllVariantsChange(true)}
                  className={cn(
                    "rounded-md border px-2 py-1 text-center text-[11px] font-medium transition-colors",
                    generateAllVariants
                      ? "border-primary bg-card text-primary"
                      : "border-border/60 bg-card/60 text-muted hover:text-foreground",
                  )}
                >
                  All {scriptVariants.length} versions ({allVariantsCreditsEstimate} cr)
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!generateAllVariants}
                  disabled={disabled}
                  onClick={() => onGenerateAllVariantsChange(false)}
                  className={cn(
                    "rounded-md border px-2 py-1 text-center text-[11px] font-medium transition-colors",
                    !generateAllVariants
                      ? "border-primary bg-card text-primary"
                      : "border-border/60 bg-card/60 text-muted hover:text-foreground",
                  )}
                >
                  This one ({singleVersionCreditsEstimate} cr)
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {hasMultiPartScript ? (
          <div className="space-y-1.5">
            <div
              data-talking-head-script-sections
              role="tablist"
              aria-label="Script sections"
              className="grid rounded-lg border border-border/60 bg-card-muted/60 p-0.5"
              style={{ gridTemplateColumns: `repeat(${scriptSectionTabs.length}, minmax(0, 1fr))` }}
            >
              {scriptSectionTabs.map((tab) => {
                const selected = visibleScriptPart === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    disabled={disabled}
                    data-script-section-tab={tab.id}
                    onClick={() => setActiveScriptPart(tab.id)}
                    className={cn(
                      "inline-flex h-7 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors",
                      selected
                        ? "bg-card text-foreground-strong shadow-xs"
                        : "text-muted hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                    {tab.filled ? (
                      <span
                        aria-hidden="true"
                        className="size-1.5 rounded-full bg-primary"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
            {activeAvatarMode === "cutout" ? (
              <p className="text-[11px] leading-4 text-muted">
                Starts centered during Hook, then moves to the corner for Walkthrough.
              </p>
            ) : demoOnlyBeatSync && visibleScriptPart === "demo" && onDemoDurationChange ? (
              <div
                className="flex flex-wrap items-center justify-between gap-1.5"
                data-talking-head-demo-duration
              >
                <span className="text-[11px] text-muted tabular-nums">
                  Demo length{avatarEstimate && demoScript.trim() ? ` · ~${avatarEstimate.demoSeconds.toFixed(0)}s` : ""}
                </span>
                <div
                  role="group"
                  aria-label="Target demo script length"
                  className="inline-flex items-center rounded-md border border-border/70 bg-card-muted/60 p-0.5 text-[11px]"
                >
                  <button
                    type="button"
                    disabled={disabled || remixBusy}
                    aria-pressed={demoDurationSeconds === null}
                    onClick={() => onDemoDurationChange(null)}
                    className={cn(
                      "rounded px-1.5 py-0.5 font-medium transition-colors",
                      demoDurationSeconds === null
                        ? "bg-card text-foreground-strong shadow-xs"
                        : "text-muted hover:text-foreground",
                    )}
                  >
                    Auto
                  </button>
                  {TALKING_HEAD_DEMO_TARGET_DURATIONS.map((sec) => {
                    const selected = demoDurationSeconds === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        disabled={disabled || remixBusy}
                        aria-pressed={selected}
                        onClick={() => onDemoDurationChange(sec)}
                        className={cn(
                          "rounded px-1.5 py-0.5 font-medium tabular-nums transition-colors",
                          selected
                            ? "bg-card text-foreground-strong shadow-xs"
                            : "text-muted hover:text-foreground",
                        )}
                      >
                        {sec}s
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="relative">
          {visibleScriptPart === "hook" ? (
            <textarea
              id={scriptId}
              name="talkingHeadSpokenScript"
              aria-label={hasMultiPartScript ? "Opening hook script" : "Spoken script"}
              autoComplete="off"
              rows={4}
              maxLength={isAvatar6 ? 1000 : useMultiSectionRemix ? 1000 : 6000}
              disabled={disabled}
              value={script}
              onChange={(event) => {
                setRemixNotice(null);
                setRemixError(null);
                onScriptChange(event.target.value);
              }}
              placeholder={
                hasMultiPartScript
                  ? "Write your opening hook or a rough idea…"
                  : "Write your script or a rough idea…"
              }
              className={cn(
                creation.prompt,
                "min-h-[108px] h-auto resize-y rounded-[10px] leading-5 placeholder:!text-xs placeholder:!opacity-70",
                aiButtonAvailable && "pb-9",
              )}
            />
          ) : visibleScriptPart === "demo" && onDemoScriptChange ? (
            <textarea
              id={demoScriptId}
              name="talkingHeadDemoScript"
              aria-label="Demo voiceover script"
              autoComplete="off"
              rows={4}
              maxLength={1000}
              disabled={disabled}
              value={demoScript}
              onChange={(event) => {
                setRemixNotice(null);
                setRemixError(null);
                onDemoScriptChange(event.target.value);
              }}
              placeholder={
                activeAvatarMode === "cutout"
                  ? "Walkthrough narration over your demo slides (optional)…"
                  : "Voiceover narrated over your app demo…"
              }
              className={cn(
                creation.prompt,
                "min-h-[108px] h-auto resize-y rounded-[10px] leading-5 placeholder:!text-xs placeholder:!opacity-70",
                aiButtonAvailable && "pb-9",
              )}
            />
          ) : visibleScriptPart === "outro" && onOutroScriptChange ? (
            <textarea
              id={outroScriptId}
              name="talkingHeadOutroScript"
              aria-label="Closing CTA script"
              autoComplete="off"
              rows={4}
              maxLength={1000}
              disabled={disabled}
              value={outroScript}
              onChange={(event) => {
                setRemixNotice(null);
                setRemixError(null);
                onOutroScriptChange(event.target.value);
              }}
              placeholder="Closing CTA back on camera…"
              className={cn(
                creation.prompt,
                "min-h-[108px] h-auto resize-y rounded-[10px] leading-5 placeholder:!text-xs placeholder:!opacity-70",
                aiButtonAvailable && "pb-9",
              )}
            />
          ) : null}

          {aiButtonAvailable ? (
            <button
              type="button"
              data-talking-head-ai-write
              disabled={aiButtonDisabled}
              aria-label={
                remixBusy
                  ? hasUserScript
                    ? "Rewriting script with AI"
                    : "Writing script with AI"
                  : hasPendingBlueprint || hasPendingLegacyRemix
                    ? "Check saved AI script"
                    : targetAiCount === 3
                      ? business?.name
                        ? `Generate 3 script versions for ${business.name}`
                        : "Write 3 script versions with AI"
                      : reference && hasUserScript
                        ? business?.name
                          ? `Remix script for ${business.name}`
                          : "Remix script for your business"
                        : business?.name
                          ? `Write script for ${business.name}`
                          : "Write script with AI"
              }
              title={
                !ownerId
                  ? "Sign in to remix this script for your business"
                  : !hasPendingBlueprint && !hasPendingLegacyRemix && !remixEnabled
                    ? "Upgrade to Pro to remix scripts for your business"
                    : hasPendingBlueprint || hasPendingLegacyRemix
                      ? "Check saved AI script"
                      : targetAiCount === 3
                        ? business?.name
                          ? `Generate 3 script versions for ${business.name}`
                          : "Write 3 versions with AI"
                        : reference && hasUserScript
                          ? business?.name
                            ? `Remix all sections for ${business.name}`
                            : "Remix all sections for your business"
                          : business?.name
                            ? `Write script for ${business.name}`
                            : "Write script with AI"
              }
              onClick={handleInlineAiWrite}
              className="absolute bottom-2 right-2 inline-flex h-6 max-w-[164px] items-center gap-1 rounded-full border border-border/80 bg-card/95 px-2.5 text-[11px] font-medium text-primary shadow-xs backdrop-blur-xs transition-colors hover:border-primary/50 hover:bg-card-muted focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-65"
            >
              {remixBusy ? (
                <BlocksSpinner size={11} />
              ) : (
                <Sparkles className="size-3 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{aiButtonLabel}</span>
            </button>
          ) : null}
        </div>

        {otherInvalidVariant ? (
          <div
            data-talking-head-variant-warning
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive"
          >
            <span className="leading-4">
              V{otherInvalidVariant.index + 1} ({otherInvalidVariant.label}) is {otherInvalidVariant.reason}.
            </span>
            {onSelectScriptVariant ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => onSelectScriptVariant(otherInvalidVariant.index)}
                className="h-7 shrink-0 px-2 text-xs"
              >
                Jump to V{otherInvalidVariant.index + 1}
              </Button>
            ) : null}
          </div>
        ) : null}

        {demoOnlyBeatSync &&
        visibleScriptPart === "demo" &&
        typeof demoDurationSeconds === "number" &&
        demoScript.trim() &&
        avatarEstimate &&
        Math.abs(avatarEstimate.demoSeconds - demoDurationSeconds) > 2.5 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-card-muted/50 px-2.5 py-1.5 text-xs">
            <span className="leading-4 text-muted">
              Demo script is ~{avatarEstimate.demoSeconds.toFixed(0)}s (target {demoDurationSeconds}s).
            </span>
            {ownerId && remixEnabled ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-talking-head-fit-demo-duration
                disabled={disabled || remixBusy}
                onClick={() => {
                  void handleRemixForBusiness({ fitDemoDuration: true });
                }}
                className="h-7 shrink-0 gap-1 px-2 text-xs"
              >
                <Sparkles className="size-3" aria-hidden="true" />
                {avatarEstimate.demoSeconds < demoDurationSeconds
                  ? `Expand demo to ${demoDurationSeconds}s`
                  : `Shorten demo to ${demoDurationSeconds}s`}
              </Button>
            ) : null}
          </div>
        ) : null}

        {isCutoutWorkflow && avatarEstimate && (cutoutExceedsTarget || cutoutOverLimitVariantIndices.length > 0) ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs">
            <span className={cn("leading-4", cutoutExceedsMaxCap ? "text-destructive" : "text-foreground")}>
              {cutoutExceedsMaxCap
                ? `Script is ~${avatarEstimate.totalEstimatedSeconds.toFixed(0)}s (Cutout max is ${TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS}s).`
                : cutoutExceedsTarget
                  ? `~${avatarEstimate.totalEstimatedSeconds.toFixed(0)}s (+${Math.ceil(avatarEstimate.totalEstimatedSeconds - targetDurationSeconds)}s over ${targetDurationSeconds}s target).`
                  : `${cutoutOverLimitVariantIndices.length} other version${cutoutOverLimitVariantIndices.length === 1 ? " is" : "s are"} over the ${targetDurationSeconds}s Cutout target.`}
            </span>
            {ownerId && remixEnabled ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-cutout-tighten-script
                disabled={disabled || remixBusy}
                onClick={() => {
                  void handleRemixForBusiness({ tighten: true });
                }}
                className="h-7 shrink-0 gap-1 px-2 text-xs"
              >
                <Sparkles className="size-3" aria-hidden="true" />
                {cutoutOverLimitVariantIndices.length > 1
                  ? `Tighten all to ${targetDurationSeconds}s`
                  : `Tighten to ${targetDurationSeconds}s`}
              </Button>
            ) : null}
          </div>
        ) : null}

        {speechTooLong ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-destructive">
            <span>
              {speechExceedsModelMax
                ? `Script is ~${speechEstimate.toFixed(1)}s (max ${maxModelDuration}s). Shorten or remix to fit.`
                : `Needs ~${speechEstimate.toFixed(1)}s (video is ${generationSettings.duration}s).`}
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

        {remixNotice ? (
          <p role="status" className="text-[11px] text-muted">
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

        {source &&
        referenceDisplayHook.length > 0 &&
        normalizeScriptCompare(script) !== normalizeScriptCompare(referenceDisplayHook) ? (
          <details className="rounded-lg border border-border/50 bg-card-muted/40 px-2.5 py-1.5 text-xs">
            <summary className="cursor-pointer select-none text-muted hover:text-foreground">
              {isCutoutMerged && source.demoText?.trim()
                ? "Original reference script"
                : `Original reference hook (${(source.hookEndMs / 1000).toFixed(1)}s)`}
            </summary>
            <p className="mt-1.5 whitespace-pre-wrap leading-5 text-foreground">
              {referenceDisplayHook}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() =>
                onScriptChange(referenceDisplayHook, { recommendDuration: true })
              }
              className="mt-1 h-7 px-2 text-xs"
            >
              {isCutoutMerged && source.demoText?.trim()
                ? "Restore original script"
                : "Restore original hook"}
            </Button>
          </details>
        ) : null}
      </div>

      {/* 4. Flat App Demo Attachment Section (only for demo-backed formats) */}
      {isAvatar6 && talkingHeadAvatarModeRequiresBackgroundMedia(activeAvatarMode) && onAddBackgroundFiles ? (
        <div
          data-talking-head-background-media
          className="space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="whitespace-nowrap text-xs font-semibold text-foreground-strong">
              {activeAvatarMode === "cutout" ? "Background demo" : "App demo"}
            </span>
            <div className="flex items-center gap-2">
              {canToggleSyncLines ? (
                <button
                  type="button"
                  role="switch"
                  data-cutout-sync-lines-toggle
                  aria-checked={syncLinesToDemo}
                  disabled={disabled}
                  onClick={() => handleToggleSyncLines(!syncLinesToDemo)}
                  className={cn(
                    "whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors",
                    syncLinesToDemo
                      ? "border-primary/60 bg-primary/10 text-primary"
                      : "border-border/70 bg-card text-muted hover:text-foreground",
                  )}
                >
                  Match lines to demo
                </button>
              ) : null}
              <span className="shrink-0 whitespace-nowrap text-[11px] tabular-nums text-muted">
                {backgroundMedia.length}/{maxBackgroundItems} · Required
              </span>
            </div>
          </div>

          <p
            data-demo-coaching-tip
            className="text-[11px] leading-4 text-muted"
          >
            {reference?.script?.blueprint?.demoCoachingTip ? (
              <>
                <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                {reference.script.blueprint.demoCoachingTip}
              </>
            ) : reference ? (
              <>
                <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                Show your main result in the first 5s — watch the reference video to match its pacing so the virality stays the same.
              </>
            ) : isCutoutWorkflow ? (
              <>
                <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                Show your main result in 5s — 15–45s recording (under 60s) or up to 18 screenshots.
              </>
            ) : activeAvatarMode === "cutout" ? (
              <>
                <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                Show your main result in 5s — add up to {maxBackgroundItems} app clips or screenshots.
              </>
            ) : (
              <>
                <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                Show your main result in the first 5s — longer clips auto-pace up to 2×.
              </>
            )}
          </p>

          <input
            ref={bgFileInputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm"
            className="sr-only"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              if (files.length > 0) onAddBackgroundFiles(files);
              event.target.value = "";
            }}
          />

          {backgroundMedia.length === 0 ? (
            <span data-talking-head-demo-required className="sr-only">
              App demo media is required.
            </span>
          ) : (
            <ul className="space-y-1.5">
              {backgroundMedia.map((item, idx) => {
                const effDur = effectiveVideoItemDuration(item);
                const fullDur = typeof item.durationSeconds === "number" && item.durationSeconds > 0 ? item.durationSeconds : null;
                const showTrim =
                  item.kind === "video" &&
                  Boolean(onUpdateBackgroundItem) &&
                  (syncLinesToDemo || Boolean(expandedTrimIds[item.id]) || typeof item.trimStartSec === "number" || typeof item.trimEndSec === "number");
                const lineSec = item.scriptLine?.trim() ? estimateTalkingHeadSpeechSeconds(item.scriptLine) : 0;
                return (
                  <li
                    key={item.id}
                    className="space-y-1.5 rounded-lg border border-border/60 bg-card-muted/50 px-2 py-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        {syncLinesToDemo ? (
                          <span className="shrink-0 rounded bg-card px-1 text-[10px] font-semibold text-muted">
                            {idx + 1}
                          </span>
                        ) : null}
                        {item.kind === "video" ? (
                          <Film className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                        ) : (
                          <ImageIcon className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                        )}
                        <span className="truncate text-foreground">{item.name}</span>
                        {item.kind === "video" && effDur > 0 ? (
                          <span className="shrink-0 tabular-nums text-[11px] text-muted">
                            {effDur.toFixed(1)}s
                          </span>
                        ) : null}
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        {item.kind === "video" && onUpdateBackgroundItem && !syncLinesToDemo ? (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              setExpandedTrimIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                            }
                            className="rounded px-1.5 py-0.5 text-[10px] font-medium text-muted hover:bg-card hover:text-foreground"
                          >
                            Trim
                          </button>
                        ) : null}
                        {item.kind === "video" && syncLinesToDemo && onDuplicateBackgroundSlice && backgroundMedia.length < maxBackgroundItems ? (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onDuplicateBackgroundSlice(item.id)}
                            className="rounded px-1.5 py-0.5 text-[10px] font-medium text-primary hover:bg-card"
                          >
                            + Section
                          </button>
                        ) : null}
                        {onRemoveBackgroundItem ? (
                          <button
                            type="button"
                            disabled={disabled}
                            aria-label={`Remove ${item.name}`}
                            onClick={() => onRemoveBackgroundItem(item.id)}
                            className="rounded p-0.5 text-muted hover:text-foreground disabled:opacity-50"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </span>
                    </div>

                    {showTrim && onUpdateBackgroundItem ? (
                      <div className="flex items-center gap-2 text-[11px] text-muted" data-cutout-clip-trim>
                        <label className="flex items-center gap-1">
                          <span>Start</span>
                          <input
                            type="number"
                            min={0}
                            max={Math.max(0, (fullDur ?? 60) - 0.5)}
                            step={0.5}
                            disabled={disabled}
                            value={trimDrafts[`${item.id}:start`] ?? String(item.trimStartSec ?? 0)}
                            onChange={(event) => {
                              const rawStr = event.target.value;
                              setTrimDrafts((prev) => ({ ...prev, [`${item.id}:start`]: rawStr }));
                              const raw = Number(rawStr);
                              const maxEnd = item.trimEndSec ?? fullDur ?? 60;
                              if (rawStr !== "" && Number.isFinite(raw) && raw >= 0 && raw <= maxEnd - 0.3) {
                                onUpdateBackgroundItem(item.id, {
                                  trimStartSec: Math.round(raw * 10) / 10,
                                  trimEndSec: item.trimEndSec ?? (fullDur ? Math.round(fullDur * 10) / 10 : undefined),
                                });
                              }
                            }}
                            onBlur={() => {
                              const rawStr = trimDrafts[`${item.id}:start`];
                              setTrimDrafts((prev) => {
                                const copy = { ...prev };
                                delete copy[`${item.id}:start`];
                                return copy;
                              });
                              if (rawStr === undefined) return;
                              const raw = Number(rawStr);
                              const maxEnd = item.trimEndSec ?? fullDur ?? 60;
                              const nextStart = Number.isFinite(raw)
                                ? Math.max(0, Math.min(raw, Math.max(0, maxEnd - 0.3)))
                                : item.trimStartSec ?? 0;
                              onUpdateBackgroundItem(item.id, {
                                trimStartSec: Math.round(nextStart * 10) / 10,
                                trimEndSec: item.trimEndSec ?? (fullDur ? Math.round(fullDur * 10) / 10 : undefined),
                              });
                            }}
                            className="h-6 w-14 rounded border border-border bg-card px-1.5 text-[11px] tabular-nums text-foreground"
                          />
                          <span>s</span>
                        </label>
                        <label className="flex items-center gap-1">
                          <span>End</span>
                          <input
                            type="number"
                            min={0.5}
                            max={fullDur ?? 60}
                            step={0.5}
                            disabled={disabled}
                            value={
                              trimDrafts[`${item.id}:end`] ??
                              String(item.trimEndSec ?? (fullDur ? Math.round(fullDur * 10) / 10 : 10))
                            }
                            onChange={(event) => {
                              const rawStr = event.target.value;
                              setTrimDrafts((prev) => ({ ...prev, [`${item.id}:end`]: rawStr }));
                              const raw = Number(rawStr);
                              const startVal = item.trimStartSec ?? 0;
                              const upper = fullDur ?? 60;
                              if (rawStr !== "" && Number.isFinite(raw) && raw >= startVal + 0.3 && raw <= upper) {
                                onUpdateBackgroundItem(item.id, {
                                  trimStartSec: startVal,
                                  trimEndSec: Math.round(raw * 10) / 10,
                                });
                              }
                            }}
                            onBlur={() => {
                              const rawStr = trimDrafts[`${item.id}:end`];
                              setTrimDrafts((prev) => {
                                const copy = { ...prev };
                                delete copy[`${item.id}:end`];
                                return copy;
                              });
                              if (rawStr === undefined) return;
                              const raw = Number(rawStr);
                              const startVal = item.trimStartSec ?? 0;
                              const upper = fullDur ?? 60;
                              const nextEnd = Number.isFinite(raw)
                                ? Math.min(upper, Math.max(startVal + 0.3, raw))
                                : item.trimEndSec ?? (fullDur ? Math.round(fullDur * 10) / 10 : 10);
                              onUpdateBackgroundItem(item.id, {
                                trimStartSec: startVal,
                                trimEndSec: Math.round(nextEnd * 10) / 10,
                              });
                            }}
                            className="h-6 w-14 rounded border border-border bg-card px-1.5 text-[11px] tabular-nums text-foreground"
                          />
                          <span>s</span>
                        </label>
                      </div>
                    ) : null}

                    {syncLinesToDemo && onUpdateBackgroundItem ? (
                      <div className="space-y-1" data-cutout-beat-line>
                        <div className="flex items-center justify-between text-[10px] text-muted">
                          <span>Spoken line during section {idx + 1}</span>
                          {lineSec > 0 ? <span className="tabular-nums">~{lineSec.toFixed(1)}s</span> : null}
                        </div>
                        <input
                          type="text"
                          maxLength={300}
                          disabled={disabled}
                          value={item.scriptLine ?? ""}
                          onChange={(event) => handleBeatLineChange(item.id, event.target.value)}
                          placeholder="What the presenter says while this section plays…"
                          className="h-7 w-full rounded-md border border-border bg-card px-2 text-xs text-foreground placeholder:text-muted/70 focus-visible:outline-2 focus-visible:outline-focus"
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          {backgroundMedia.length > 0 && !syncLinesToDemo && onDemoNotesChange ? (
            <div className="space-y-1" data-demo-notes-input>
              <div className="flex items-center justify-between text-[11px] text-muted">
                <label htmlFor={demoNotesId}>What happens in your demo?</label>
                <span>Optional</span>
              </div>
              <input
                id={demoNotesId}
                type="text"
                maxLength={600}
                disabled={disabled}
                value={demoNotes}
                onChange={(event) => onDemoNotesChange(event.target.value)}
                placeholder="e.g. 0–4s: paste link, 4–10s: instant result, 10–15s: export"
                className="h-8 w-full rounded-lg border border-border/80 bg-card px-2.5 text-xs text-foreground placeholder:text-muted/70 focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
              />
            </div>
          ) : null}

          {cutoutDemoPacingGuidance ? (
            <p
              data-talking-head-demo-pacing={cutoutDemoPacingGuidance.status}
              role={cutoutDemoPacingGuidance.status === "too_long" ? "note" : "status"}
              className={cn(
                "text-[11px] leading-4",
                cutoutDemoPacingGuidance.status === "too_long"
                  ? "rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-foreground"
                  : cutoutDemoPacingGuidance.status === "fast"
                    ? "text-amber-500"
                    : "text-muted",
              )}
            >
              {cutoutDemoPacingGuidance.message}
            </p>
          ) : demoPacingPlan ? (
            demoPacingPlan.trimmedAtCap ? (
              <p
                data-talking-head-demo-pacing="trimmed"
                role="note"
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-4 text-foreground"
              >
                Your {totalVideoBackgroundSeconds.toFixed(1)}s demo exceeds 2× for its ~{plannedVideoSlotSeconds.toFixed(1)}s slot — auto-speed caps at 2× (~{demoPacingPlan.maxCleanSourceSeconds.toFixed(0)}s). Trim or expand your demo script to show the end.
              </p>
            ) : demoPacingPlan.speedFactor > 1.04 ? (
              <p
                data-talking-head-demo-pacing="sped-up"
                role="status"
                className="text-[11px] leading-4 text-muted"
              >
                Auto-paced at {demoPacingPlan.speedFactor.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1")}× to fit the ~{plannedVideoSlotSeconds.toFixed(1)}s slot cleanly.
              </p>
            ) : demoPacingPlan.loops ? (
              <p
                data-talking-head-demo-pacing="loops"
                role="status"
                className="text-[11px] leading-4 text-muted"
              >
                Loops smoothly to fill the ~{plannedVideoSlotSeconds.toFixed(1)}s slot.
              </p>
            ) : null
          ) : null}

          {isCutoutWorkflow && onlyStaticImages && staticSlideSeconds !== null ? (
            staticSlideSeconds > 10 ? (
              <p role="status" className="text-[11px] leading-4 text-muted">
                ~{staticSlideSeconds.toFixed(0)}s on 1 screen (subtle zoom applies). Add 2–3 more screens or a demo clip to boost retention.
              </p>
            ) : staticSlideSeconds < 1.0 ? (
              <p role="note" className="text-[11px] leading-4 text-amber-500">
                ~{staticSlideSeconds.toFixed(1)}s per screen is very fast — fewer visuals give viewers time to read.
              </p>
            ) : (
              <p role="status" className="text-[11px] leading-4 text-muted">
                ~{staticSlideSeconds.toFixed(1)}s per visual with subtle motion zoom.
              </p>
            )
          ) : null}

          {backgroundError ? (
            <p role="alert" className="text-xs leading-5 text-destructive">
              {backgroundError}
            </p>
          ) : null}

          {backgroundMedia.length < maxBackgroundItems ? (
            <div className={cn("grid gap-1.5", onChooseSavedBackground ? "grid-cols-2" : "grid-cols-1")}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => bgFileInputRef.current?.click()}
                className="h-8 w-full gap-1.5 text-xs"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                {backgroundMedia.length > 0 ? "Add file" : "Upload demo"}
              </Button>
              {onChooseSavedBackground ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={onChooseSavedBackground}
                  className="h-8 w-full gap-1.5 text-xs"
                >
                  <Film className="size-3.5" aria-hidden="true" />
                  Saved demos
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 5. Compact Influencer Position Dropdown + 1 vs 3 Versions Switch + Collapsed Advanced Disclosure */}
      <section aria-label="Video settings" className="space-y-2.5">
        {isCutoutWorkflow && onCutoutLayoutChange ? (
          <div className={creation.settingField} data-cutout-layout-picker>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground-strong">Influencer position</span>
              <span className="text-[11px] text-muted">Optional</span>
            </div>
            <AiStudioSettingSelect
              fieldLayout="classic"
              ariaLabel="Influencer position on screen"
              disabled={disabled}
              value={cutoutLayout}
              onChange={(val) => handleCutoutLayoutSelect(val as CutoutAvatarLayout)}
              options={CUTOUT_AVATAR_LAYOUTS.map((layoutOpt) => ({
                value: layoutOpt,
                label:
                  layoutOpt === "bottom_right_fixed"
                    ? "Bottom-right (default)"
                    : getCutoutAvatarLayoutLabel(layoutOpt),
              }))}
            />
          </div>
        ) : null}

        {isAvatar6 && onApplyScriptVariants ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground-strong">Versions</span>
              <div
                role="group"
                aria-label="Number of versions to generate"
                className="inline-flex rounded-lg border border-border/70 bg-card-muted/60 p-0.5"
              >
                {([1, 3] as const).map((countOption) => {
                  const selected = countOption === 3 ? generationSettings.quantity >= 3 : generationSettings.quantity < 3;
                  return (
                    <button
                      key={countOption}
                      type="button"
                      disabled={disabled || remixBusy}
                      aria-pressed={selected}
                      data-script-version-count={countOption}
                      onClick={() => {
                        onGenerationSettingsChange({ quantity: countOption });
                        if (scriptVariants.length > 1 && onGenerateAllVariantsChange) {
                          onGenerateAllVariantsChange(countOption === 3);
                        }
                      }}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                        selected
                          ? "bg-card text-foreground-strong shadow-xs"
                          : "text-muted hover:text-foreground",
                      )}
                    >
                      {countOption === 1 ? "1 version" : "3 versions"}
                    </button>
                  );
                })}
              </div>
            </div>
            {generationSettings.quantity >= 3 && scriptVariants.length < 2 ? (
              <div
                data-duplicate-batch-warning
                role="note"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-4 text-foreground"
              >
                <span>3 takes of the same script.</span>
                {ownerId && remixEnabled ? (
                  <button
                    type="button"
                    disabled={disabled || remixBusy}
                    onClick={() => {
                      void handleGenerateBlueprintVersions(3);
                    }}
                    className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50"
                  >
                    <Sparkles className="size-3" aria-hidden="true" />
                    Write 3 distinct scripts
                  </button>
                ) : (
                  <span className="text-muted">Click ✨ above to write 3 distinct scripts.</span>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        <details
          data-talking-head-advanced-settings
          className="group rounded-xl border border-border/60 bg-card-muted/40"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-foreground">
            <span>Advanced</span>
            <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted">
              <span className="truncate">
                {isCutoutWorkflow
                  ? `${cutoutOutline ? "Outline on" : "Outline off"} · ${burnCaptions ? "Captions on" : "Captions off"}${
                      generationSettings.quantity > 1
                        ? ` · ${generationSettings.quantity} versions`
                        : ""
                    }`
                  : isAvatar6
                    ? `${activeModelLabel} · ${activeAvatarMode === "cutout" ? `${shortCutoutLabel} · ` : ""}${burnCaptions ? "Captions on" : "Captions off"}${
                        generationSettings.quantity > 1
                          ? ` · ${generationSettings.quantity} versions`
                          : ""
                      }`
                    : `${activeModelLabel} · ${generationSettings.duration}s · ${soundOn ? "Sound on" : "Muted"}${
                        generationSettings.quantity > 1
                          ? ` · ${generationSettings.quantity} versions`
                          : ""
                      }`}
              </span>
              <ChevronDown
                className="size-3.5 shrink-0 transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </span>
          </summary>

          <div className="space-y-3 border-t border-border/50 px-3 pb-3 pt-2.5">
            {!isCutoutWorkflow && modelOptions.length > 1 ? (
              <div className={creation.settingField}>
                <span className="text-xs font-medium text-muted">Model</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel="Talking head model"
                  value={model}
                  onChange={handleModelChange}
                  options={modelOptions.map((option) => ({
                    value: option.value,
                    label:
                      option.value === "heygen_avatar_6"
                        ? "HeyGen"
                        : option.supportsVoice
                          ? `${option.label} · Voice`
                          : option.label,
                  }))}
                />
                {!isAvatar6 && (demoScript.trim() || outroScript.trim() || backgroundMedia.length > 0) ? (
                  <p
                    data-model-demo-warning
                    role="note"
                    className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[11px] leading-4 text-foreground"
                  >
                    Demo stitching and multi-part scripts require HeyGen. Switch back to HeyGen to include your demo.
                  </p>
                ) : null}
              </div>
            ) : null}

            {isAvatar6 && !isCutoutWorkflow && !reference && onAvatarModeChange ? (
              <div className={creation.settingField} data-talking-head-avatar-modes>
                <span className="text-xs font-medium text-muted">Format</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel="Talking head format"
                  value={activeAvatarMode}
                  onChange={(value) => onAvatarModeChange(value as TalkingHeadAvatarMode)}
                  options={TALKING_HEAD_AVATAR_MODES.filter(
                    (modeOption) => modeOption !== "cutout" || activeAvatarMode === "cutout",
                  ).map((modeOption) => ({
                    value: modeOption,
                    label: getTalkingHeadAvatarModeLabel(modeOption),
                  }))}
                />
              </div>
            ) : null}

            {isAvatar6 && !reference && activeAvatarMode !== "cutout" && onSceneSettingChange ? (
              <div className={creation.settingField} data-talking-head-scene-setting>
                <span className="text-xs font-medium text-muted">Camera setting</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel="Talking head scene setting"
                  value={sceneSetting}
                  onChange={(val) => onSceneSettingChange(val as TalkingHeadSceneSetting)}
                  options={TALKING_HEAD_SCENE_SETTINGS.map((opt) => ({
                    value: opt,
                    label: getTalkingHeadSceneSettingLabel(opt),
                  }))}
                />
              </div>
            ) : null}

            {isAvatar6 && !isCutoutWorkflow && activeAvatarMode === "cutout" && onCutoutLayoutChange ? (
              <div className={creation.settingField}>
                <span className="text-xs font-medium text-muted">Influencer position</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel="Influencer position on screen"
                  value={cutoutLayout}
                  onChange={(val) => onCutoutLayoutChange(val as CutoutAvatarLayout)}
                  options={CUTOUT_AVATAR_LAYOUTS.map((layoutOpt) => ({
                    value: layoutOpt,
                    label: getCutoutAvatarLayoutLabel(layoutOpt),
                  }))}
                />
              </div>
            ) : null}

            <div className={creation.settingsGrid}>
              {!isAvatar6 ? (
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
              ) : null}

              {!isAvatar6 ? (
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
              ) : null}

              {!(isAvatar6 && onApplyScriptVariants) ? (
                <div className={creation.settingField}>
                  <span className="text-xs font-medium text-muted">Versions</span>
                  <AiStudioSettingSelect
                    fieldLayout="classic"
                    ariaLabel="Number of talking head versions"
                    value={String(generationSettings.quantity)}
                    onChange={(value) =>
                      onGenerationSettingsChange({
                        quantity: parseAIStudioGenerationQuantity(Number(value)),
                      })
                    }
                    options={OUTPUTS}
                  />
                </div>
              ) : null}

              {isCutoutWorkflow && onCutoutOutlineChange ? (
                <div className={creation.settingField}>
                  <span className="text-xs font-medium text-muted">Sticker outline</span>
                  <button
                    type="button"
                    role="switch"
                    data-cutout-outline-toggle
                    aria-label="White influencer sticker outline"
                    aria-checked={cutoutOutline}
                    disabled={disabled}
                    onClick={() => onCutoutOutlineChange(!cutoutOutline)}
                    className={cn(
                      "inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50",
                      cutoutOutline ? "text-primary" : "text-muted",
                    )}
                  >
                    White outline {cutoutOutline ? "on" : "off"}
                  </button>
                </div>
              ) : null}

              {isAvatar6 && onBurnCaptionsChange ? (
                <div className={creation.settingField}>
                  <span className="text-xs font-medium text-muted">Captions</span>
                  <button
                    type="button"
                    role="switch"
                    data-cutout-captions-toggle
                    aria-label="Burn synced captions"
                    aria-checked={burnCaptions}
                    disabled={disabled}
                    onClick={() => onBurnCaptionsChange(!burnCaptions)}
                    className={cn(
                      "inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50",
                      burnCaptions ? "text-primary" : "text-muted",
                    )}
                  >
                    <Subtitles className="size-4" aria-hidden="true" />
                    Captions {burnCaptions ? "on" : "off"}
                  </button>
                </div>
              ) : (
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
              )}
            </div>

            {isAvatar6 && burnCaptions && onCaptionStyleChange ? (
              <div className="space-y-1 border-t border-border/50 pt-2.5">
                <span className="block text-xs font-medium text-muted">Caption style</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel="Caption style"
                  value={captionStyle}
                  onChange={(value) => onCaptionStyleChange(value as AvatarCaptionStyle)}
                  options={AVATAR_CAPTION_STYLES.map((styleOpt) => ({
                    value: styleOpt,
                    label:
                      styleOpt === "clean"
                        ? "Clean"
                        : styleOpt === "bold-box"
                          ? "Bold box"
                          : "Active word highlight",
                  }))}
                />
              </div>
            ) : null}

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
                  Edit the scene image before generating video?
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
