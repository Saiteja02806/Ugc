"use client";

/* eslint-disable @next/next/no-img-element -- Reference thumbnails come from local public posters or public storage URLs. */
import { ArrowDown, ArrowUp, ChevronDown, Film, Image as ImageIcon, Pause, Play, Plus, RotateCcw, Sparkles, Subtitles, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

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
  computeTalkingHeadBackgroundDemoSeconds,
  computeTalkingHeadBatchBilledSecondsPerVideo,
  getDefaultTalkingHeadAutoModel,
  getTalkingHeadAutoDurations,
  getTalkingHeadAutoModelOptions,
  isTalkingHeadAutoModel,
  isTalkingHeadDemoPlaybackSpeed,
  isTalkingHeadDemoVideoModel,
  recommendTalkingHeadAutoDuration,
  supportsTalkingHeadVoiceReference,
  TALKING_HEAD_AUTO_DELIVERY_STYLE_MAX_LENGTH,
  TALKING_HEAD_DEMO_PLAYBACK_SPEEDS,
  talkingHeadModeSupportsDemoVideoModel,
  type TalkingHeadAutoModel,
  type TalkingHeadDemoAudioMode,
  type TalkingHeadSourceAudioMode,
  type TalkingHeadSourceAudioMotionSpec,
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
  getTalkingHeadSceneSettingLabel,
  planAvatarBackgroundSlotDurations,
  resolveCutoutTargetDuration,
  TALKING_HEAD_AVATAR_MODES,
  TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS,
  TALKING_HEAD_CUTOUT_TARGET_DURATIONS,
  TALKING_HEAD_DEMO_TARGET_DURATIONS,
  TALKING_HEAD_SCENE_SETTINGS,
  talkingHeadAvatarModeRequiresBackgroundMedia,
  type AvatarCaptionStyle,
  type CutoutAvatarLayout,
  type CutoutStyle,
  type CutoutTargetDuration,
  type CutoutTextOverlayBeat,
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
      targetDurationSeconds?: number;
      demoDurationSeconds?: TalkingHeadDemoDuration;
      voiceSpeed?: number;
      demoAudioMode?: TalkingHeadDemoAudioMode;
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
      targetDurationSeconds?: number;
      demoDurationSeconds?: TalkingHeadDemoDuration;
      voiceSpeed?: number;
      demoAudioMode?: TalkingHeadDemoAudioMode;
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

const SPEAKING_TONE_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: "Energetic hook", value: "Energetic, excited fast-paced hook" },
  { label: "Warm & natural", value: "Warm, natural conversational creator" },
  { label: "Urgent hot-take", value: "Urgent, punchy hot-take delivery" },
  { label: "Curious discovery", value: "Curious, amazed discovery tone" },
  { label: "Calm insider", value: "Calm, steady trustworthy founder" },
];

const VOICE_PACE_OPTIONS = [0.9, 1.0, 1.1, 1.15] as const;
const SILENT_REACTION_DURATION_OPTIONS = [2.5, 3, 4] as const;

function getCutoutLayoutOptionDescription(layout: CutoutAvatarLayout): string {
  switch (layout) {
    case "bottom_right_fixed":
      return "Stays in bottom-right while your demo fills the screen";
    case "bottom_left_fixed":
      return "Stays in bottom-left to keep right-side UI unobstructed";
    case "center_to_bottom_left":
      return "Opens large in center for the hook, then moves to corner";
    case "corner_hop":
      return "Switches left & right corners across demo moments";
    case "bottom_center_fixed":
      return "Centered at bottom for wide dashboard walkthroughs";
  }
}

function CutoutLayoutMiniIcon({ layout }: { layout: CutoutAvatarLayout }) {
  return (
    <svg
      width="12"
      height="16"
      viewBox="0 0 12 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="0.75"
        y="0.75"
        width="10.5"
        height="14.5"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeOpacity="0.6"
      />
      {layout === "bottom_right_fixed" ? (
        <circle cx="8.2" cy="11.8" r="2.2" fill="currentColor" />
      ) : layout === "bottom_left_fixed" ? (
        <circle cx="3.8" cy="11.8" r="2.2" fill="currentColor" />
      ) : layout === "bottom_center_fixed" ? (
        <circle cx="6" cy="12" r="2.2" fill="currentColor" />
      ) : layout === "corner_hop" ? (
        <>
          <circle cx="3.7" cy="11.8" r="1.6" fill="currentColor" />
          <circle cx="8.3" cy="11.8" r="1.6" fill="currentColor" fillOpacity="0.45" />
        </>
      ) : (
        <>
          <circle cx="6" cy="6.2" r="2.4" fill="currentColor" fillOpacity="0.45" />
          <circle cx="3.8" cy="12" r="1.8" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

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
  voiceSpeed?: number;
  onVoiceSpeedChange?: (speed: number) => void;
  demoScript?: string;
  onDemoScriptChange?: (value: string) => void;
  outroScript?: string;
  onOutroScriptChange?: (value: string) => void;
  cutoutLayout?: CutoutAvatarLayout;
  onCutoutLayoutChange?: (layout: CutoutAvatarLayout) => void;
  cutoutOutline?: boolean;
  onCutoutOutlineChange?: (enabled: boolean) => void;
  cutoutStyle?: CutoutStyle;
  onCutoutStyleChange?: (style: CutoutStyle) => void;
  reactionMotionPrompt?: string;
  onReactionMotionPromptChange?: (value: string) => void;
  reactionDurationSeconds?: number;
  onReactionDurationSecondsChange?: (seconds: number) => void;
  cutoutEndsAtSplit?: boolean;
  onCutoutEndsAtSplitChange?: (enabled: boolean) => void;
  usePairedAudio?: boolean;
  onUsePairedAudioChange?: (enabled: boolean) => void;
  textOverlayBeats?: CutoutTextOverlayBeat[];
  onTextOverlayBeatsChange?: (beats: CutoutTextOverlayBeat[]) => void;
  targetDurationSeconds?: CutoutTargetDuration | null;
  onTargetDurationChange?: (seconds: CutoutTargetDuration | null) => void;
  demoDurationSeconds?: TalkingHeadDemoDuration | null;
  onDemoDurationChange?: (seconds: TalkingHeadDemoDuration | null) => void;
  demoAudioMode?: TalkingHeadDemoAudioMode;
  onDemoAudioModeChange?: (mode: TalkingHeadDemoAudioMode) => void;
  sourceAudioMotionSpec?: TalkingHeadSourceAudioMotionSpec | null;
  sourceAudioMode?: TalkingHeadSourceAudioMode;
  onSourceAudioModeChange?: (mode: TalkingHeadSourceAudioMode) => void;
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
    patch: Partial<
      Pick<TalkingHeadAvatarBackgroundSource, "trimStartSec" | "trimEndSec" | "playbackSpeed" | "scriptLine">
    >,
  ) => void;
  onBeatLineChange?: (id: string, value: string) => void;
  onDuplicateBackgroundSlice?: (id: string) => void;
  onMoveBackgroundItem?: (id: string, direction: -1 | 1) => void;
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
  /** When true, Cutout position is controlled by the 1-tap chips under the Living 9:16 Stage (full dropdown remains in Advanced). */
  hideInlineCutoutPosition?: boolean;
  /** Optional callback so switching Hook/Demo script part syncs the Living 9:16 Stage preview. */
  onActiveScriptPartChange?: (part: "hook" | "demo" | "outro") => void;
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
  voiceSpeed,
  onVoiceSpeedChange,
  demoScript = "",
  onDemoScriptChange,
  outroScript = "",
  onOutroScriptChange,
  cutoutLayout = "center_to_bottom_left",
  onCutoutLayoutChange,
  cutoutOutline = false,
  onCutoutOutlineChange,
  cutoutStyle = "talking",
  onCutoutStyleChange,
  reactionMotionPrompt = "",
  onReactionMotionPromptChange,
  reactionDurationSeconds = 2.5,
  onReactionDurationSecondsChange,
  cutoutEndsAtSplit = true,
  onCutoutEndsAtSplitChange,
  usePairedAudio = true,
  onUsePairedAudioChange,
  textOverlayBeats = [],
  onTextOverlayBeatsChange,
  targetDurationSeconds: targetDurationPreference = null,
  onTargetDurationChange,
  demoDurationSeconds = null,
  onDemoDurationChange,
  demoAudioMode = "voiceover",
  onDemoAudioModeChange,
  sourceAudioMotionSpec = null,
  sourceAudioMode = "custom_script",
  onSourceAudioModeChange,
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
  onBeatLineChange,
  onDuplicateBackgroundSlice,
  onMoveBackgroundItem,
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
  hideInlineCutoutPosition = false,
  onActiveScriptPartChange,
  disabled = false,
}: TalkingHeadAutoComposerProps) {
  const scriptId = useId();
  const demoScriptId = useId();
  const outroScriptId = useId();
  const deliveryStyleId = useId();
  const bgFileInputRef = useRef<HTMLInputElement>(null);
  const sourceAudioPreviewRef = useRef<HTMLVideoElement>(null);
  const [sourceAudioPreviewPlaying, setSourceAudioPreviewPlaying] = useState(false);
  const isCutoutWorkflow = workflowVariant === "cutout";
  const isSilentReactionCutout = isCutoutWorkflow && cutoutStyle === "silent_reaction";
  const showSourceAudioToggle = Boolean(
    !isCutoutWorkflow && reference && sourceAudioMotionSpec && onSourceAudioModeChange,
  );
  const isSourceAudioMotion = Boolean(
    !isCutoutWorkflow && reference && sourceAudioMotionSpec && sourceAudioMode === "original_sound",
  );
  useEffect(() => {
    const player = sourceAudioPreviewRef.current;
    if (player && !player.paused) {
      player.pause();
    }
  }, [isSourceAudioMotion, reference?.id]);
  const isSourceAudioPreviewPlaying = isSourceAudioMotion && sourceAudioPreviewPlaying;
  const toggleSourceAudioPreview = () => {
    const player = sourceAudioPreviewRef.current;
    if (!player || !sourceAudioMotionSpec) return;
    if (!player.paused) {
      player.pause();
      setSourceAudioPreviewPlaying(false);
      return;
    }
    try {
      player.currentTime = sourceAudioMotionSpec.hookStartSec;
      player.muted = false;
      const playPromise = player.play();
      if (playPromise && typeof playPromise.then === "function") {
        void playPromise
          .then(() => setSourceAudioPreviewPlaying(true))
          .catch(() => setSourceAudioPreviewPlaying(false));
      } else {
        setSourceAudioPreviewPlaying(true);
      }
    } catch {
      setSourceAudioPreviewPlaying(false);
    }
  };
  const handleSourceAudioTimeUpdate = () => {
    const player = sourceAudioPreviewRef.current;
    if (!player || !sourceAudioMotionSpec) return;
    if (player.currentTime >= sourceAudioMotionSpec.hookEndSec - 0.04) {
      player.pause();
      player.currentTime = sourceAudioMotionSpec.hookStartSec;
      setSourceAudioPreviewPlaying(false);
    }
  };
  const reactionMotionId = useId();
  const silentReactionBilledSeconds = Math.max(2, Math.min(6, Math.ceil(reactionDurationSeconds)));
  const silentReactionCreditsEstimate =
    silentReactionBilledSeconds * getVideoModelCreditsPerSecond("wan_3_0");
  const effectiveVideoItemDuration = (item: TalkingHeadAvatarBackgroundSource): number => {
    if (item.kind !== "video") return 0;
    const rawDur = typeof item.durationSeconds === "number" && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0 ? item.durationSeconds : 0;
    const hasStart = typeof item.trimStartSec === "number" && Number.isFinite(item.trimStartSec);
    const hasEnd = typeof item.trimEndSec === "number" && Number.isFinite(item.trimEndSec);
    const speed = isTalkingHeadDemoPlaybackSpeed(item.playbackSpeed) ? item.playbackSpeed : 1;
    if (hasStart || hasEnd) {
      const s = hasStart ? Math.max(0, item.trimStartSec!) : 0;
      const e = hasEnd ? item.trimEndSec! : rawDur;
      if (e > s + 0.25) return Math.max(0.3, Math.round(((e - s) / speed) * 100) / 100);
    }
    return rawDur > 0 ? Math.max(0.3, Math.round((rawDur / speed) * 100) / 100) : 0;
  };
  const videoBackgroundItems = backgroundMedia.filter((item) => item.kind === "video");
  const demoImageCount = backgroundMedia.length - videoBackgroundItems.length;
  const allVideoBackgroundDurationsKnown =
    videoBackgroundItems.length > 0 &&
    videoBackgroundItems.every((item) => effectiveVideoItemDuration(item) > 0);
  const totalVideoBackgroundSeconds = allVideoBackgroundDurationsKnown
    ? videoBackgroundItems.reduce((sum, item) => sum + effectiveVideoItemDuration(item), 0)
    : 0;
  const resolvedCutoutTarget = resolveCutoutTargetDuration({
    selectedDuration: targetDurationPreference,
    demoVideoSeconds: totalVideoBackgroundSeconds > 0 ? totalVideoBackgroundSeconds : null,
    demoImageCount,
    referenceDurationSeconds: reference?.durationSeconds ?? null,
  });
  const targetDurationSeconds = resolvedCutoutTarget.seconds;
  const [syncLinesToDemoState, setSyncLinesToDemo] = useState<boolean>(false);
  const canToggleSyncLines = false;
  const syncLinesToDemo = canToggleSyncLines && syncLinesToDemoState;
  const [expandedTrimIds, setExpandedTrimIds] = useState<Record<string, boolean>>({});
  const [trimDrafts, setTrimDrafts] = useState<Record<string, string>>({});
  const [showDemoNotesInput, setShowDemoNotesInput] = useState<boolean>(() => Boolean(demoNotes.trim()));
  const [showOriginalScript, setShowOriginalScript] = useState(false);
  const availableWorkflowModels = [
    "heygen_avatar_6" as const,
    ...getWorkflowVideoModels().map((item) => item.value),
  ];
  const activeAvatarMode: TalkingHeadAvatarMode = avatarMode;
  const formatSupportsDemoVideoModels = talkingHeadModeSupportsDemoVideoModel(
    activeAvatarMode,
    demoAudioMode,
  );
  const formatRequiresHeyGen =
    activeAvatarMode === "talk_demo" ||
    activeAvatarMode === "sandwich";
  const isTalkingCutoutScope =
    (isCutoutWorkflow || activeAvatarMode === "cutout") && !isSilentReactionCutout;
  const modelOptions = getTalkingHeadAutoModelOptions(
    isTalkingCutoutScope
      ? ["magi_2", "heygen_avatar_6"]
      : isCutoutWorkflow || (!reference && !formatSupportsDemoVideoModels) || formatRequiresHeyGen
        ? ["heygen_avatar_6"]
        : availableWorkflowModels,
  );
  const model: TalkingHeadAutoModel =
    isTalkingCutoutScope
      ? generationSettings.model === "heygen_avatar_6"
        ? "heygen_avatar_6"
        : "magi_2"
      : isCutoutWorkflow || (!reference && !formatSupportsDemoVideoModels) || formatRequiresHeyGen
        ? "heygen_avatar_6"
        : isTalkingHeadAutoModel(generationSettings.model)
          ? generationSettings.model
          : getDefaultTalkingHeadAutoModel(availableWorkflowModels);
  const isAvatar6 = model === "heygen_avatar_6";
  const isMagi2Cutout = !isSourceAudioMotion && isTalkingCutoutScope && model === "magi_2";
  const isReapiDemoVideo =
    !isSourceAudioMotion && !isAvatar6 && !isMagi2Cutout && formatSupportsDemoVideoModels && isTalkingHeadDemoVideoModel(model);
  const usesStructuredDemoComposer = isAvatar6 || isMagi2Cutout || isReapiDemoVideo || isSourceAudioMotion;
  const cutoutNeedsSplitTabs = false;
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

  const queryClient = useQueryClient();
  const [source, setSource] = useState<ScriptSource | null>(null);
  const [business, setBusiness] = useState<BusinessSummary | null>(null);
  const [remixEnabled, setRemixEnabled] = useState(false);
  const [remixRequiresUpgrade, setRemixRequiresUpgrade] = useState(false);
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
    if (!reference && !usesStructuredDemoComposer) return;

    let cancelled = false;
    const controller = new AbortController();
    const referenceKey = reference?.id ?? "__scratch__";
    const query = reference
      ? `referenceId=${encodeURIComponent(reference.id)}&mode=sections`
      : "mode=sections";

    void (async () => {
      try {
        const data = await queryClient.fetchQuery({
          queryKey: ["talking-head-script-source", ownerId, referenceKey],
          staleTime: scriptReloadTick > 0 ? 0 : 2 * 60_000,
          gcTime: 30 * 60_000,
          retry: false,
          queryFn: async () => {
            const token = await getCurrentUserIdToken(ownerId);
            if (!token) return null;
            const response = await fetch(`/api/explore/talking-head-script?${query}`, {
              headers: { Authorization: `Bearer ${token}` },
              cache: "no-store",
              signal: controller.signal,
            });
            const payload = await response.json().catch(() => null);
            if (!response.ok || !payload?.ok) {
              throw new Error(payload?.message || "Could not load script source.");
            }
            return payload as {
              ok: true;
              source?: ScriptSource | null;
              business?: BusinessSummary | null;
              enabled?: boolean;
              requiresUpgrade?: boolean;
            };
          },
        });
        if (cancelled || controller.signal.aborted || !data) return;
        setBusiness(data.business ?? null);
        setRemixEnabled(data.enabled === true);
        setRemixRequiresUpgrade(data.requiresUpgrade === true);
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
        const isMergedSingleScriptCutout = activeAvatarMode === "cutout";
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
        if (!cancelled && !controller.signal.aborted) {
          setSource(null);
        }
        // Keep the spoken script textarea usable even if transcript lookup fails.
      } finally {
        if (!cancelled && !controller.signal.aborted) setLoadingScript(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [ownerId, draftId, reference, usesStructuredDemoComposer, activeAvatarMode, scriptReloadTick, queryClient]);

  const useMultiSectionRemix = Boolean(
    source?.unified ||
      (usesStructuredDemoComposer &&
        (activeAvatarMode === "talk_demo" ||
          activeAvatarMode === "sandwich" ||
          activeAvatarMode === "cutout" ||
          !source)),
  );

  const demoNotesId = useId();
  const demoOnlyBeatSync =
    usesStructuredDemoComposer && (activeAvatarMode === "talk_demo" || activeAvatarMode === "sandwich");
  const keepOriginalDemoAudio = demoOnlyBeatSync && (isSourceAudioMotion || demoAudioMode === "original");
  const keepCutoutDemoAudio = isSilentReactionCutout && demoAudioMode === "original";
  const demoMediaSeconds = computeTalkingHeadBackgroundDemoSeconds(backgroundMedia);
  const referenceDemoMarkerSeconds = (() => {
    const marker = reference?.cutMarkers?.find(
      (item) =>
        typeof item.endSeconds === "number" &&
        Number.isFinite(item.endSeconds) &&
        item.endSeconds > item.startSeconds &&
        /demo|walkthrough|cut/i.test(item.label),
    );
    if (!marker || typeof marker.endSeconds !== "number") return null;
    const span = Math.round((marker.endSeconds - marker.startSeconds) * 10) / 10;
    return span > 0 ? span : null;
  })();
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
  const isCutoutMerged = activeAvatarMode === "cutout";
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
        const sectionMode: TalkingHeadAvatarMode = usesStructuredDemoComposer ? activeAvatarMode : "full";
        const includeExtraSections = usesStructuredDemoComposer && sectionMode !== "full";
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
              ...(effectiveVoiceSpeed !== undefined ? { voiceSpeed: effectiveVoiceSpeed } : {}),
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
          usesStructuredDemoComposer && (activeAvatarMode === "cutout" ? cutoutNeedsSplitTabs : activeAvatarMode !== "full");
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
          const sectionMode: TalkingHeadAvatarMode = usesStructuredDemoComposer ? activeAvatarMode : "full";
          const includeExtraSections = usesStructuredDemoComposer && sectionMode !== "full";
          const demoBeats = includeExtraSections && !keepOriginalDemoAudio ? buildDemoBeatsForAi() : undefined;
          const cleanedDemoNotes = includeExtraSections && !keepOriginalDemoAudio ? demoNotes.trim() : "";
          const activeDemoDuration =
            !keepOriginalDemoAudio &&
            (sectionMode === "talk_demo" || sectionMode === "sandwich") &&
            typeof demoDurationSeconds === "number"
              ? demoDurationSeconds
              : undefined;
          request = {
            mode: "sections",
            requestKey: crypto.randomUUID(),
            avatarMode: sectionMode,
            ...(keepOriginalDemoAudio ? { demoAudioMode: "original" as const } : {}),
            ...(reference ? { referenceId: reference.id } : {}),
            ...(source?.sourceSha256 ? { sourceSha256: source.sourceSha256 } : {}),
            ...(business?.ready && typeof business.version === "number"
              ? { businessProfileVersion: business.version }
              : {}),
            hookScript: script.trim(),
            ...(includeExtraSections && !keepOriginalDemoAudio && demoScript.trim() ? { demoScript: demoScript.trim() } : {}),
            ...(includeExtraSections && outroScript.trim() ? { outroScript: outroScript.trim() } : {}),
            ...(isCutoutWorkflow ? { targetDurationSeconds } : {}),
            ...(activeDemoDuration !== undefined ? { demoDurationSeconds: activeDemoDuration } : {}),
            ...(effectiveVoiceSpeed !== undefined ? { voiceSpeed: effectiveVoiceSpeed } : {}),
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
        const appliedExtraSections = usesStructuredDemoComposer && (activeAvatarMode === "cutout" ? cutoutNeedsSplitTabs : activeAvatarMode !== "full");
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
    const effectiveMode: TalkingHeadAvatarMode = usesStructuredDemoComposer ? activeAvatarMode : "full";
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
        const demoBeats = effectiveMode !== "full" && !keepOriginalDemoAudio ? buildDemoBeatsForAi() : undefined;
        const cleanedDemoNotes = effectiveMode !== "full" && !keepOriginalDemoAudio ? demoNotes.trim() : "";
        const activeDemoDuration =
          !keepOriginalDemoAudio &&
          (effectiveMode === "talk_demo" || effectiveMode === "sandwich") &&
          typeof demoDurationSeconds === "number"
            ? demoDurationSeconds
            : undefined;
        request = {
          mode: "blueprint_versions",
          requestKey: crypto.randomUUID(),
          avatarMode: effectiveMode,
          ...(keepOriginalDemoAudio ? { demoAudioMode: "original" as const } : {}),
          count: requestedCount,
          concept: "auto",
          ...(rewriteNote ? { customInstructions: rewriteNote } : {}),
          ...(reference ? { referenceId: reference.id } : {}),
          ...(hasWrittenDraft
            ? {
                sourceSections: {
                  ...(trimmedHook ? { hookScript: trimmedHook } : {}),
                  ...(!keepOriginalDemoAudio && trimmedDemo ? { demoScript: trimmedDemo } : {}),
                  ...(trimmedOutro ? { outroScript: trimmedOutro } : {}),
                },
              }
            : {}),
          ...(business?.ready && typeof business.version === "number"
            ? { businessProfileVersion: business.version }
            : {}),
          ...(isCutoutWorkflow ? { targetDurationSeconds } : {}),
          ...(activeDemoDuration !== undefined ? { demoDurationSeconds: activeDemoDuration } : {}),
          ...(effectiveVoiceSpeed !== undefined ? { voiceSpeed: effectiveVoiceSpeed } : {}),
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

  async function handleSilentReactionRemix() {
    if (!ownerId || remixInFlightRef.current || disabled) return;
    if (!remixEnabled) {
      setRemixError("AI Remix is not available right now. You can edit the lines directly.");
      return;
    }
    if (!business?.ready || typeof business.version !== "number") {
      setRemixError("Add your business context in Settings first so AI can rewrite this for your app.");
      return;
    }
    remixInFlightRef.current = true;
    setRemixBusy(true);
    setRemixError(null);
    setRemixNotice(null);
    try {
      const token = await getCurrentUserIdToken(ownerId);
      if (!token) throw new Error("Sign in again to use AI Remix.");
      const existingDemoBeats = textOverlayBeats.slice(1).map((b) => b.text.trim()).filter(Boolean);
      const beatCount = Math.max(1, Math.min(6, existingDemoBeats.length > 0 ? existingDemoBeats.length : 3));
      const reqKey = crypto.randomUUID();
      const response = await fetch("/api/explore/talking-head-script", {
        method: "POST",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "Idempotency-Key": reqKey,
        },
        body: JSON.stringify({
          mode: "silent_reaction_beats",
          requestKey: reqKey,
          ...(reference ? { referenceId: reference.id } : {}),
          businessProfileVersion: business.version,
          ...(script.trim() ? { hookText: script.trim().slice(0, 120) } : {}),
          ...(existingDemoBeats.length > 0 ? { demoBeats: existingDemoBeats.slice(0, 6) } : {}),
          beatCount,
          ...(demoNotes.trim() ? { demoNotes: demoNotes.trim().slice(0, 600) } : {}),
        }),
        signal: AbortSignal.timeout(75_000),
      });
      const result = await response.json().catch(() => null);
      if (!activeRef.current) return;
      if (
        !response.ok ||
        !result?.ok ||
        result.mode !== "silent_reaction_beats" ||
        typeof result.hookText !== "string" ||
        !Array.isArray(result.demoBeats)
      ) {
        throw new Error(
          result?.message || "Could not remix overlay lines right now. Your text is kept.",
        );
      }
      const nextHook = result.hookText.trim().slice(0, 120);
      const nextDemoLines = (result.demoBeats as unknown[])
        .map((entry) => (typeof entry === "string" ? entry.trim().slice(0, 120) : ""))
        .filter(Boolean);
      onScriptChange(nextHook);
      if (onTextOverlayBeatsChange) {
        const hookEnd = Math.round(Math.max(0.5, reactionDurationSeconds) * 1000) / 1000;
        const demoSpan =
          backgroundMedia.length > 0
            ? computeTalkingHeadBackgroundDemoSeconds(backgroundMedia)
            : 0;
        const targetEnd = Math.min(
          30,
          Math.max(hookEnd + nextDemoLines.length * 1.5, demoSpan > 0 ? demoSpan : hookEnd + nextDemoLines.length * 2.4),
        );
        const slot = Math.max(0.8, (targetEnd - hookEnd) / Math.max(1, nextDemoLines.length));
        const nextBeats: CutoutTextOverlayBeat[] = [
          {
            startSec: 0,
            endSec: hookEnd,
            text: nextHook,
            position: textOverlayBeats[0]?.position ?? "middle",
          },
          ...nextDemoLines.map((line, idx) => ({
            startSec: Math.round((hookEnd + idx * slot) * 100) / 100,
            endSec:
              idx === nextDemoLines.length - 1
                ? Math.round(targetEnd * 100) / 100
                : Math.round((hookEnd + (idx + 1) * slot) * 100) / 100,
            text: line,
            position: (idx % 2 === 0 ? "bottom" : "middle") as "bottom" | "middle",
          })),
        ];
        onTextOverlayBeatsChange(nextBeats);
      }
      setRemixNotice(
        business?.name
          ? `Remixed hook & demo overlays for ${business.name}.`
          : "Remixed hook & demo overlays for your business.",
      );
    } catch (error) {
      if (activeRef.current) {
        setRemixError(
          error instanceof Error
            ? error.message
            : "Could not remix overlay lines right now. Your text is kept.",
        );
      }
    } finally {
      remixInFlightRef.current = false;
      if (activeRef.current) setRemixBusy(false);
    }
  }

  const effectiveVoiceSpeed = isMagi2Cutout
    ? undefined
    : typeof voiceSpeed === "number" && Number.isFinite(voiceSpeed)
      ? Math.min(1.2, Math.max(0.8, voiceSpeed))
      : typeof reference?.script?.blueprint?.voiceSpeed === "number" &&
          Number.isFinite(reference.script.blueprint.voiceSpeed)
        ? Math.min(1.2, Math.max(0.8, reference.script.blueprint.voiceSpeed))
        : undefined;
  const speechEstimate = script.trim()
    ? Math.round((estimateTalkingHeadSpeechSeconds(script) / (effectiveVoiceSpeed ?? 1)) * 10) / 10
    : 0;
  const structuredCreditsPerSecond = getVideoModelCreditsPerSecond(
    isReapiDemoVideo || isMagi2Cutout ? model : "heygen_avatar_6",
  );
  const avatarEstimate = usesStructuredDemoComposer
    ? estimateTalkingHeadAvatarDurations({
        mode: activeAvatarMode,
        hookScript: script,
        demoScript: keepOriginalDemoAudio ? "" : demoScript,
        outroScript,
        ...(keepOriginalDemoAudio ? { demoAudioMode: "original" as const, demoMediaSeconds } : {}),
        ...(effectiveVoiceSpeed !== undefined ? { speed: effectiveVoiceSpeed } : {}),
        ...(isReapiDemoVideo || isMagi2Cutout ? { model } : {}),
      })
    : null;
  const allVariantsBilledSeconds =
    usesStructuredDemoComposer && scriptVariants.length > 1
      ? computeTalkingHeadBatchBilledSecondsPerVideo(
          scriptVariants.map(
            (variant) =>
              estimateTalkingHeadAvatarDurations({
                mode: activeAvatarMode,
                hookScript: variant.hookScript,
                demoScript: keepOriginalDemoAudio ? "" : variant.demoScript,
                outroScript: variant.outroScript,
                ...(keepOriginalDemoAudio ? { demoAudioMode: "original" as const, demoMediaSeconds } : {}),
                ...(effectiveVoiceSpeed !== undefined ? { speed: effectiveVoiceSpeed } : {}),
                ...(isReapiDemoVideo || isMagi2Cutout ? { model } : {}),
              }).billedAvatarSeconds,
          ),
        )
      : avatarEstimate?.billedAvatarSeconds ?? 0;
  const isMultiVariantBatch =
    usesStructuredDemoComposer &&
    generateAllVariants &&
    scriptVariants.length > 1 &&
    generationSettings.quantity === scriptVariants.length;
  const billedSecondsForBatch = isMultiVariantBatch
    ? allVariantsBilledSeconds
    : avatarEstimate?.billedAvatarSeconds ?? 0;
  const allVariantsCreditsEstimate =
    allVariantsBilledSeconds *
    structuredCreditsPerSecond *
    Math.max(1, scriptVariants.length);
  const avatarCreditsEstimate = avatarEstimate
    ? billedSecondsForBatch *
      structuredCreditsPerSecond *
      generationSettings.quantity
    : 0;
  const singleVersionCreditsEstimate = avatarEstimate
    ? avatarEstimate.billedAvatarSeconds * structuredCreditsPerSecond
    : 0;
  const activeVariant = scriptVariants[activeVariantIndex] ?? null;
  const targetDemoSlotSeconds = avatarEstimate
    ? activeAvatarMode === "cutout"
      ? avatarEstimate.totalEstimatedSeconds
      : avatarEstimate.demoSeconds
    : 0;
  const plannedSlots =
    usesStructuredDemoComposer &&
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
    usesStructuredDemoComposer &&
    !keepOriginalDemoAudio &&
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
            demoScript: keepOriginalDemoAudio ? "" : variant.demoScript,
            outroScript: variant.outroScript,
            ...(keepOriginalDemoAudio ? { demoAudioMode: "original" as const, demoMediaSeconds } : {}),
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
            (!keepOriginalDemoAudio && (variant.demoScript?.trim().length ?? 0) > 1000) ||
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
            keepOriginalDemoAudio ? "" : (variant.demoScript?.trim() ?? ""),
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
    if (!canToggleSyncLines) return;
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
    if (onBeatLineChange) {
      onBeatLineChange(id, value);
      return;
    }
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
  const speechTooLong = !usesStructuredDemoComposer && soundOn && speechEstimate > generationSettings.duration;
  const speechExceedsModelMax = !usesStructuredDemoComposer && soundOn && speechEstimate > maxModelDuration;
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
    const nextQualities = getAIStudioVideoResolutions(nextModel);
    const nextResolution =
      nextModel === "heygen_avatar_6" || nextModel === "magi_2"
        ? "1080p"
        : nextQualities.includes(generationSettings.resolution)
          ? generationSettings.resolution
          : (nextQualities.at(-1) ?? "720p");
    onGenerationSettingsChange({
      model: nextModel,
      duration: nextDuration as AIStudioVideoDuration,
      resolution: nextResolution,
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
    usesStructuredDemoComposer && (activeAvatarMode === "cutout" ? cutoutNeedsSplitTabs : activeAvatarMode !== "full");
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
          { id: "demo", label: "Demo", filled: keepOriginalDemoAudio ? true : demoScript.trim().length > 0 },
          { id: "outro", label: "CTA", filled: outroScript.trim().length > 0 },
        ]
      : activeAvatarMode === "cutout"
        ? [
            { id: "hook", label: "Hook", filled: script.trim().length > 0 },
            { id: "demo", label: "Walkthrough", filled: demoScript.trim().length > 0 },
          ]
        : [
            { id: "hook", label: "Hook", filled: script.trim().length > 0 },
            { id: "demo", label: "Demo", filled: keepOriginalDemoAudio ? true : demoScript.trim().length > 0 },
          ];
  const effectiveAiMode: TalkingHeadAvatarMode = usesStructuredDemoComposer ? activeAvatarMode : "full";
  const targetAiCount: 1 | 3 = usesStructuredDemoComposer && generationSettings.quantity >= 3 ? 3 : 1;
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
    !usesStructuredDemoComposer && !source?.unified && source && script.trim().length > 0 && script.trim() === source.hookText.trim(),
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
      : targetAiCount === 3
        ? shortBusinessLabel
          ? `3 scripts · ${shortBusinessLabel}`
          : "3 AI scripts"
        : shortBusinessLabel
          ? `Remix · ${shortBusinessLabel}`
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

  const hasOriginalReferenceScript = Boolean(
    source &&
      referenceDisplayHook.length > 0 &&
      normalizeScriptCompare(script) !== normalizeScriptCompare(referenceDisplayHook),
  );
  const inlineDemoBadge = (() => {
    if (keepOriginalDemoAudio && backgroundMedia.length > 0) {
      return {
        status: "original-audio",
        text: "Original sound",
        title: "Plays with your uploaded demo's own audio.",
      };
    }
    if (keepCutoutDemoAudio && backgroundMedia.length > 0) {
      return isSilentReactionCutout
        ? {
            status: "original-audio",
            text: "Original sound",
            title: "Plays with your uploaded demo's own audio.",
          }
        : {
            status: "mixed-audio",
            text: "Demo sound mixed",
            title: "Mixes your demo clip's own audio softly underneath the presenter's voice.",
          };
    }
    if (!cutoutDemoPacingGuidance && demoPacingPlan && !demoPacingPlan.trimmedAtCap && demoPacingPlan.loops) {
      return {
        status: "loops",
        text: "Loops",
        title: `Loops smoothly to fill the ~${plannedVideoSlotSeconds.toFixed(1)}s slot.`,
      };
    }
    if (isCutoutWorkflow && onlyStaticImages && staticSlideSeconds !== null && staticSlideSeconds >= 1.0 && staticSlideSeconds <= 10) {
      return {
        status: "slides",
        text: `~${staticSlideSeconds.toFixed(1)}s/slide`,
        title: `~${staticSlideSeconds.toFixed(1)}s per visual with subtle motion zoom.`,
      };
    }
    return null;
  })();
  const recommendedFitDemoTarget = (() => {
    if (!demoPacingPlan?.trimmedAtCap || !totalVideoBackgroundSeconds) return null;
    const ideal = Math.ceil(totalVideoBackgroundSeconds);
    const options = TALKING_HEAD_DEMO_TARGET_DURATIONS;
    return options.find((sec) => sec >= ideal) ?? options[options.length - 1] ?? 30;
  })();
  const activeVoicePace = effectiveVoiceSpeed ?? 1;
  const scriptStatusText = loadingScript
    ? "Loading…"
    : isCutoutWorkflow && avatarEstimate
      ? !hasUserScript
        ? resolvedCutoutTarget.isAuto
          ? resolvedCutoutTarget.source === "demo_video"
            ? `Auto · ${targetDurationSeconds}s from demo · 2 cr/s`
            : resolvedCutoutTarget.source === "demo_slides"
              ? `Auto · ${targetDurationSeconds}s (${demoImageCount} ${demoImageCount === 1 ? "slide" : "slides"}) · 2 cr/s`
              : `Auto (${targetDurationSeconds}s) · 2 cr/s`
          : `Target ${targetDurationSeconds}s · 2 cr/s`
        : `~${avatarEstimate.totalEstimatedSeconds.toFixed(0)}s / ${targetDurationSeconds}s${resolvedCutoutTarget.isAuto ? " Auto" : ""} · ${avatarCreditsEstimate} cr${generationSettings.quantity > 1 ? ` (×${generationSettings.quantity})` : ""}`
      : usesStructuredDemoComposer && avatarEstimate
        ? !hasUserScript
          ? `${structuredCreditsPerSecond} cr/s on-camera`
          : `~${avatarEstimate.totalEstimatedSeconds.toFixed(0)}s · ${avatarCreditsEstimate} cr${generationSettings.quantity > 1 ? ` (×${generationSettings.quantity})` : ""}`
        : script.trim()
          ? `~${speechEstimate.toFixed(1)}s / ${generationSettings.duration}s`
          : `${generationSettings.duration}s video`;
  const multiPartTimelineSegments = (() => {
    if (!hasMultiPartScript || activeAvatarMode === "cutout" || !avatarEstimate) return null;
    const hookSec = Math.max(0, avatarEstimate.hookSeconds ?? 0);
    const demoSec = Math.max(0, avatarEstimate.demoSeconds ?? 0);
    const outroSec = activeAvatarMode === "sandwich" ? Math.max(0, avatarEstimate.outroSeconds ?? 0) : 0;
    const segments: Array<{
      id: "hook" | "demo" | "outro";
      label: string;
      seconds: number;
      filled: boolean;
      freeVoiceover?: boolean;
      originalAudio?: boolean;
    }> = [
      { id: "hook", label: "Hook", seconds: hookSec, filled: script.trim().length > 0 },
      {
        id: "demo",
        label: keepOriginalDemoAudio ? "Demo sound" : "Demo",
        seconds: keepOriginalDemoAudio ? demoMediaSeconds : demoSec,
        filled: keepOriginalDemoAudio ? backgroundMedia.length > 0 : demoScript.trim().length > 0,
        freeVoiceover: true,
        originalAudio: keepOriginalDemoAudio,
      },
      ...(activeAvatarMode === "sandwich"
        ? [{ id: "outro" as const, label: "CTA", seconds: outroSec, filled: outroScript.trim().length > 0 }]
        : []),
    ];
    return segments;
  })();

  return (
    <section
      aria-label={isCutoutWorkflow ? "Cutout explainer composer" : "Talking head automatic composer"}
      data-talking-head-auto-composer
      className={cn(creation.composer, "gap-3")}
    >
      <h2 className="sr-only">{isCutoutWorkflow ? "Create Cutout explainer" : "Create Talking Head"}</h2>

      {/* 1. Compact Selected Video Pill + Sound Mode Toggle on ONE tidy row */}
      {(reference || (showSourceAudioToggle && sourceAudioMotionSpec)) ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {reference ? (
              <div
                data-talking-head-selected-reference={reference.id}
                className="inline-flex max-w-full items-center gap-2 rounded-full border border-border/70 bg-card px-2 py-1 pr-1.5"
              >
                <div className="relative size-6 shrink-0 overflow-hidden rounded-full bg-background ring-1 ring-inset ring-foreground/10">
                  {reference.posterUrl ? (
                    <img
                      src={reference.posterUrl}
                      alt={reference.title}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="flex min-w-0 items-center gap-1.5 text-xs">
                  <span className="max-w-[165px] truncate font-semibold text-foreground-strong">
                    {reference.title}
                  </span>
                  <span className="hidden truncate text-[11px] tabular-nums text-muted sm:inline">
                    · {reference.durationSeconds.toFixed(1)}s
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-0.5 pl-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={disabled}
                    onClick={onChangeReference}
                    className="h-6 rounded-full px-2 text-[11px] text-muted hover:text-foreground"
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
                    className="size-6 rounded-full text-muted hover:text-foreground"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ) : null}

            {showSourceAudioToggle && sourceAudioMotionSpec ? (
              <div
                data-talking-head-source-audio-toggle
                role="group"
                aria-label="Talking head sound mode"
                className="inline-flex shrink-0 items-center rounded-lg border border-border/70 bg-card-muted/60 p-0.5 text-xs"
              >
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={isSourceAudioMotion}
                  data-source-audio-mode="original_sound"
                  onClick={() => onSourceAudioModeChange!("original_sound")}
                  className={cn(
                    "inline-flex h-7 items-center justify-center gap-1 rounded-md px-2.5 transition-colors",
                    isSourceAudioMotion
                      ? "bg-foreground-strong font-semibold text-background shadow-xs"
                      : "font-medium text-muted hover:text-foreground",
                  )}
                >
                  <span>Original sound</span>
                  <span className="text-[10.5px] tabular-nums opacity-75">· 1 cr/s</span>
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  aria-pressed={!isSourceAudioMotion}
                  data-source-audio-mode="custom_script"
                  onClick={() => {
                    sourceAudioPreviewRef.current?.pause();
                    setSourceAudioPreviewPlaying(false);
                    onSourceAudioModeChange!("custom_script");
                  }}
                  className={cn(
                    "inline-flex h-7 items-center justify-center rounded-md px-2.5 transition-colors",
                    !isSourceAudioMotion
                      ? "bg-foreground-strong font-semibold text-background shadow-xs"
                      : "font-medium text-muted hover:text-foreground",
                  )}
                >
                  Custom script
                </button>
              </div>
            ) : null}
          </div>

          {showSourceAudioToggle && sourceAudioMotionSpec && isSourceAudioMotion ? (
            <div
              data-talking-head-source-audio-preview
              className="space-y-1.5 rounded-[10px] border border-border/65 bg-card-muted/35 px-2.5 py-2"
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={disabled || !reference?.videoUrl}
                  aria-label={
                    isSourceAudioPreviewPlaying
                      ? "Pause original hook audio"
                      : "Preview original hook audio"
                  }
                  data-source-audio-preview-play
                  onClick={toggleSourceAudioPreview}
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border/80 bg-card text-foreground transition-colors hover:border-primary/50 hover:text-primary focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
                >
                  {isSourceAudioPreviewPlaying ? (
                    <Pause className="size-3.5 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="size-3.5 translate-x-[0.5px] fill-current" aria-hidden="true" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground-strong">
                    {sourceAudioMotionSpec.audioPreviewLabel}
                  </p>
                  <p className="truncate text-[11px] tabular-nums text-muted">
                    {sourceAudioMotionSpec.segments.length === 2
                      ? `Hook ${(sourceAudioMotionSpec.segments[0]!.endSec - sourceAudioMotionSpec.segments[0]!.startSec).toFixed(1)}s + Outro ${(sourceAudioMotionSpec.segments[1]!.endSec - sourceAudioMotionSpec.segments[1]!.startSec).toFixed(1)}s · ${sourceAudioMotionSpec.billedSeconds} cr`
                      : `${(sourceAudioMotionSpec.hookEndSec - sourceAudioMotionSpec.hookStartSec).toFixed(1)}s original hook · ${sourceAudioMotionSpec.billedSeconds} cr`}
                  </p>
                </div>
              </div>
              <p className="text-[11px] leading-4 text-muted">
                Competitor captions are removed automatically — add your own hook text in Edit.
              </p>
              {reference?.videoUrl ? (
                <video
                  ref={sourceAudioPreviewRef}
                  src={reference.videoUrl}
                  preload="metadata"
                  playsInline
                  aria-hidden="true"
                  className="sr-only"
                  onTimeUpdate={handleSourceAudioTimeUpdate}
                  onPause={() => setSourceAudioPreviewPlaying(false)}
                  onEnded={() => setSourceAudioPreviewPlaying(false)}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 1c. Cutout Format Toggle (Talking vs Silent Emotion Reaction) */}
      {isCutoutWorkflow && onCutoutStyleChange ? (
        <div
          data-cutout-style-toggle
          role="group"
          aria-label="Cutout style"
          className="inline-grid w-full max-w-[280px] grid-cols-2 rounded-[10px] border border-border/65 bg-card-muted/60 p-0.5 text-xs"
        >
          {(
            [
              { id: "talking", label: "Talking" },
              { id: "silent_reaction", label: "Silent reaction" },
            ] as const
          ).map((opt) => {
            const selected = cutoutStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                aria-pressed={selected}
                onClick={() => onCutoutStyleChange(opt.id)}
                className={cn(
                  "rounded-[8px] px-2 py-1.5 transition-colors",
                  selected
                    ? "bg-foreground-strong font-semibold text-background shadow-xs"
                    : "font-medium text-muted hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* 2. Tactile Presenter Strip (Real face portrait tiles + compact inline Voice pill) */}
      <section aria-label="Influencer and voice references" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-foreground">Presenter</span>
          {isSourceAudioMotion ? null : isSilentReactionCutout ? (
            <div
              data-cutout-silent-reaction-row
              className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-card px-2.5 py-1 text-xs"
            >
              <span className="flex items-center gap-1.5 text-muted">
                <VolumeX className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="font-medium text-foreground">Silent reaction</span>
                <span className="text-[11px] text-muted">· No voice</span>
              </span>
              {reference?.pairedAudio && onUsePairedAudioChange ? (
                (() => {
                  const musicOverriddenByDemo = demoAudioMode === "original";
                  const effectiveMusicOn = usePairedAudio && !musicOverriddenByDemo;
                  return (
                    <button
                      type="button"
                      role="switch"
                      data-cutout-paired-audio-toggle
                      aria-label="Include reference music"
                      aria-checked={effectiveMusicOn}
                      disabled={disabled || musicOverriddenByDemo}
                      title={
                        musicOverriddenByDemo
                          ? "Reference music is off while Use demo’s sound is active"
                          : "Toggle reference background music"
                      }
                      onClick={() => onUsePairedAudioChange(!usePairedAudio)}
                      className={cn(
                        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50",
                        effectiveMusicOn
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border/70 bg-card text-muted",
                      )}
                    >
                      {effectiveMusicOn ? (
                        <Volume2 className="size-3" aria-hidden="true" />
                      ) : (
                        <VolumeX className="size-3" aria-hidden="true" />
                      )}
                      <span>
                        {musicOverriddenByDemo
                          ? "Demo sound"
                          : `Music ${effectiveMusicOn ? "on" : "off"}`}
                      </span>
                    </button>
                  );
                })()
              ) : null}
            </div>
          ) : isAvatar6 && onVoiceIdChange ? (
            <div className="min-w-[180px] max-w-[260px] rounded-full border border-border/75 bg-card">
              <TalkingHeadVoicePicker
                ownerId={ownerId}
                value={voiceId}
                onChange={onVoiceIdChange}
                disabled={disabled}
                embedded
              />
            </div>
          ) : (
            <div className="min-w-[180px] max-w-[260px] rounded-full border border-border/75 bg-card">
              <WorkflowAudioReference
                audio={audio}
                audioLabel="Talking head audio"
                audioMode={audioMode}
                onAudioModeChange={onAudioModeChange}
                ownerId={ownerId}
                layout="row"
                embedded
                model={model}
              />
            </div>
          )}
        </div>
        <div data-talking-head-presenter-card className="min-w-0">
          <TalkingHeadCreatorPicker
            creator={creator}
            imageReferences={creator}
            ownerId={ownerId}
            layout="strip"
            embedded
            startingFrameMaxBytes={getVideoReferencePolicy(isSourceAudioMotion ? "kling_motion_control" : model).maxImageBytes}
          />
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

        {!isSourceAudioMotion && !isAvatar6 && audio.asset && !voiceSupported ? (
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

        {!isSourceAudioMotion && shortAudioForSeedance ? (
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

      {/* 3 & 4. On Cutout, Background demo appears before Script so Auto target duration resolves first. */}
      <div
        data-cutout-step-order={isCutoutWorkflow ? "demo-first" : "script-first"}
        className={cn("flex gap-3", isCutoutWorkflow ? "flex-col-reverse" : "flex-col")}
      >
      <div className="min-w-0">
      {/* 3. Flat Script Section (hidden in Original sound mode) */}
      {isSourceAudioMotion ? (
        activeAvatarMode === "full" && (reference?.silentDemo || reference?.script?.blueprint?.demoCoachingTip) ? (
          <p data-demo-coaching-tip className="text-[11px] leading-4 text-muted">
            <span className="font-medium text-foreground-strong">Tip:</span>{" "}
            {reference.script?.blueprint?.demoCoachingTip ||
              "Generate this short hook first, then attach your app demo in Edit."}
          </p>
        ) : null
      ) : isSilentReactionCutout ? (
        <div className={cn(creation.instructionsField, "gap-1.5")} data-cutout-silent-reaction-composer>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={scriptId} className="text-xs font-semibold text-foreground-strong">
              On-screen hook text
            </label>
            {onReactionDurationSecondsChange ? (
              <div
                role="group"
                aria-label="Silent reaction hook length"
                data-cutout-reaction-duration
                className="inline-flex items-center rounded-md border border-border/70 bg-card-muted/60 p-0.5 text-[11px]"
              >
                {SILENT_REACTION_DURATION_OPTIONS.map((sec) => {
                  const selected = Math.abs(reactionDurationSeconds - sec) < 0.15;
                  return (
                    <button
                      key={sec}
                      type="button"
                      disabled={disabled}
                      aria-pressed={selected}
                      onClick={() => onReactionDurationSecondsChange(sec)}
                      className={cn(
                        "rounded px-1.5 py-0.5 tabular-nums transition-colors",
                        selected
                          ? "bg-foreground-strong font-semibold text-background shadow-xs"
                          : "font-medium text-muted hover:text-foreground",
                      )}
                    >
                      {sec}s
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
          <div className="relative">
            <textarea
              id={scriptId}
              name="talkingHeadSpokenScript"
              aria-label="On-screen hook text"
              autoComplete="off"
              rows={2}
              maxLength={120}
              disabled={disabled}
              value={script}
              onChange={(event) => onScriptChange(event.target.value)}
              placeholder="Short hook text shown over the reaction (optional)…"
              className={cn(
                creation.prompt,
                "min-h-[82px] h-auto resize-y rounded-[10px] pb-9 leading-5 placeholder:!text-xs placeholder:!opacity-70",
              )}
            />
            {ownerId ? (
              remixRequiresUpgrade ? (
                <a
                  href="/pricing"
                  data-cutout-silent-ai-write
                  title="Upgrade to a paid plan to remix hook and overlay text with AI"
                  className="absolute bottom-2 right-2 inline-flex h-6 items-center gap-1 rounded-full border border-primary/40 bg-card/95 px-2 text-[11px] font-medium text-primary shadow-xs backdrop-blur-xs transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <Sparkles className="size-3" aria-hidden="true" />
                  <span>Upgrade to remix</span>
                </a>
              ) : (
              <button
                type="button"
                data-cutout-silent-ai-write
                disabled={disabled || remixBusy || !remixEnabled}
                onClick={() => void handleSilentReactionRemix()}
                title={
                  business?.ready
                    ? `Rewrite hook & demo text overlays for ${business.name}`
                    : "Add your business context in Settings to use AI Remix"
                }
                className="absolute bottom-2 right-2 inline-flex h-6 items-center gap-1 rounded-full border border-primary/40 bg-card/95 px-2 text-[11px] font-medium text-primary shadow-xs backdrop-blur-xs transition-colors hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50"
              >
                {remixBusy ? (
                  <BlocksSpinner className="size-3" />
                ) : (
                  <Sparkles className="size-3" aria-hidden="true" />
                )}
                <span>
                  {remixBusy
                    ? "Remixing…"
                    : shortBusinessLabel
                      ? `Remix · ${shortBusinessLabel}`
                      : "AI Remix"}
                </span>
              </button>
              )
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span data-talking-head-script-status className="truncate text-[11px] tabular-nums text-muted">
              {reactionDurationSeconds}s silent reaction · {silentReactionCreditsEstimate} cr
              {cutoutEndsAtSplit ? " · exits before demo" : ""}
            </span>
          </div>
          {remixError ? (
            <div className="flex flex-wrap items-center gap-2 text-[11px] leading-4 text-destructive">
              <p role="alert">{remixError}</p>
              {/settings/i.test(remixError) ? (
                <a href="/settings#business-context" className="font-medium text-primary underline underline-offset-2">
                  Open Settings
                </a>
              ) : /upgrade|paid plan/i.test(remixError) ? (
                <a href="/pricing" className="font-medium text-primary underline underline-offset-2">
                  Upgrade plan
                </a>
              ) : null}
            </div>
          ) : remixNotice ? (
            <p role="status" className="text-[11px] leading-4 text-muted">
              {remixNotice}
            </p>
          ) : null}
          {onReactionMotionPromptChange ? (
            <div className="space-y-1 pt-0.5">
              <label htmlFor={reactionMotionId} className="block text-[11px] font-medium text-muted">
                Reaction motion
              </label>
              <input
                id={reactionMotionId}
                type="text"
                data-cutout-reaction-motion
                maxLength={500}
                disabled={disabled}
                value={reactionMotionPrompt}
                onChange={(event) => onReactionMotionPromptChange(event.target.value)}
                placeholder="e.g. Shocked hand over mouth → wide eyes → point at camera"
                className="h-8 w-full rounded-lg border border-border/80 bg-card px-2.5 text-xs text-foreground placeholder:text-muted/70 focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
              />
            </div>
          ) : null}
          {onTextOverlayBeatsChange ? (() => {
            const hookEndPreview = Math.round(Math.max(0.5, reactionDurationSeconds) * 100) / 100;
            const demoBeatsList = textOverlayBeats.slice(1);
            const uploadedSpan =
              backgroundMedia.length > 0
                ? computeTalkingHeadBackgroundDemoSeconds(backgroundMedia)
                : 0;
            const previewTargetEnd =
              uploadedSpan > 0
                ? Math.min(30, Math.max(hookEndPreview + demoBeatsList.length * 0.8, uploadedSpan))
                : 0;
            const perBeatPreview =
              previewTargetEnd > 0 && demoBeatsList.length > 0
                ? (previewTargetEnd - hookEndPreview) / demoBeatsList.length
                : 0;
            return (
              <div className="space-y-1.5 pt-0.5" data-cutout-overlay-beats>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-muted">
                    Demo text overlays{uploadedSpan > 0 ? ` · auto-fit to ${Math.min(30, Math.round(uploadedSpan))}s` : ""}
                  </span>
                  {demoBeatsList.length < 6 ? (
                    <button
                      type="button"
                      data-cutout-add-overlay-beat
                      disabled={disabled}
                      onClick={() => {
                        const hookBeat: CutoutTextOverlayBeat = textOverlayBeats[0] ?? {
                          startSec: 0,
                          endSec: hookEndPreview,
                          text: script.trim().slice(0, 120),
                          position: "middle",
                        };
                        const prevEnd =
                          demoBeatsList.length > 0
                            ? demoBeatsList[demoBeatsList.length - 1]!.endSec
                            : hookEndPreview;
                        const nextStart = Math.round(Math.min(28, Math.max(hookEndPreview, prevEnd)) * 100) / 100;
                        const nextEnd = Math.round(Math.min(30, nextStart + 2.0) * 100) / 100;
                        onTextOverlayBeatsChange([
                          hookBeat,
                          ...demoBeatsList,
                          {
                            startSec: nextStart,
                            endSec: nextEnd,
                            text: "",
                            position: demoBeatsList.length % 2 === 0 ? "bottom" : "middle",
                          },
                        ]);
                      }}
                      className="inline-flex items-center gap-0.5 text-[11px] font-medium text-muted transition-colors hover:text-foreground disabled:opacity-50"
                    >
                      <Plus className="size-3" aria-hidden="true" />
                      <span>Add line</span>
                    </button>
                  ) : null}
                </div>
                {demoBeatsList.map((beat, offsetIdx) => {
                  const realIdx = offsetIdx + 1;
                  const displayStart =
                    perBeatPreview > 0
                      ? hookEndPreview + offsetIdx * perBeatPreview
                      : beat.startSec;
                  const displayEnd =
                    perBeatPreview > 0
                      ? offsetIdx === demoBeatsList.length - 1
                        ? previewTargetEnd
                        : hookEndPreview + (offsetIdx + 1) * perBeatPreview
                      : beat.endSec;
                  return (
                    <div key={`${realIdx}-${beat.startSec}`} className="flex items-center gap-1.5">
                      <span className="w-14 shrink-0 text-[10px] tabular-nums text-muted">
                        {displayStart.toFixed(1)}–{displayEnd.toFixed(1)}s
                      </span>
                      <input
                        type="text"
                        maxLength={120}
                        disabled={disabled}
                        value={beat.text}
                        placeholder="Short on-screen caption…"
                        aria-label={`Demo overlay text ${realIdx}`}
                        onChange={(event) => {
                          const next = textOverlayBeats.map((entry, idx) =>
                            idx === realIdx ? { ...entry, text: event.target.value } : entry,
                          );
                          onTextOverlayBeatsChange(next);
                        }}
                        className="h-7 min-w-0 flex-1 rounded-md border border-border/75 bg-card px-2 text-[11px] text-foreground placeholder:text-muted/70 focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
                      />
                      <button
                        type="button"
                        disabled={disabled}
                        aria-label={`Remove demo overlay text ${realIdx}`}
                        onClick={() => {
                          onTextOverlayBeatsChange(
                            textOverlayBeats.filter((_, idx) => idx !== realIdx),
                          );
                        }}
                        className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted transition-colors hover:bg-card-muted hover:text-foreground disabled:opacity-50"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            );
          })() : null}
        </div>
      ) : (
      <div className={cn(creation.instructionsField, "gap-1.5")} data-talking-head-blueprint-generator>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={activeTextareaId} className="text-sm font-medium text-foreground">
            Script
          </label>
          {isCutoutWorkflow && onTargetDurationChange ? (
            <div
              role="group"
              aria-label="Target cutout length"
              data-cutout-target-duration
              className="inline-flex items-center rounded-md border border-border/70 bg-card-muted/60 p-0.5 text-[11px]"
            >
              <button
                type="button"
                data-cutout-target-auto
                disabled={disabled || remixBusy}
                aria-pressed={targetDurationPreference === null}
                title="Automatically matches your uploaded demo duration (10–30s)"
                onClick={() => onTargetDurationChange(null)}
                className={cn(
                  "rounded px-1.5 py-0.5 transition-colors",
                  targetDurationPreference === null
                    ? "bg-foreground-strong font-semibold text-background shadow-xs"
                    : "font-medium text-muted hover:text-foreground",
                )}
              >
                Auto
              </button>
              {TALKING_HEAD_CUTOUT_TARGET_DURATIONS.map((sec) => {
                const selected = targetDurationPreference === sec;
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
          ) : (
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                data-talking-head-script-status
                className={cn(
                  "truncate text-[11px] tabular-nums",
                  speechTooLong || cutoutExceedsMaxCap
                    ? "font-medium text-destructive"
                    : cutoutExceedsTarget
                      ? "font-medium text-amber-500"
                      : "text-muted",
                )}
              >
                {scriptStatusText}
              </span>
              {hasOriginalReferenceScript ? (
                <button
                  type="button"
                  disabled={disabled}
                  aria-expanded={showOriginalScript}
                  onClick={() => setShowOriginalScript((open) => !open)}
                  title="Compare or restore the original reference script"
                  className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium text-muted transition-colors hover:bg-card hover:text-foreground"
                >
                  <RotateCcw className="size-2.5" aria-hidden="true" />
                  <span>Orig</span>
                </button>
              ) : null}
            </div>
          )}
        </div>

        {usesStructuredDemoComposer && scriptVariants.length > 1 && onSelectScriptVariant ? (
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
                title={[activeVariant.angle, activeVariant.deliveryStyle ? `Tone: ${activeVariant.deliveryStyle}` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              >
                {[activeVariant.angle, activeVariant.deliveryStyle ? `Tone: ${activeVariant.deliveryStyle}` : ""]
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
            {/* Unified compact proportional video timeline & section switcher (replaces redundant stacked Hook/Demo + 7s/13s bars) */}
            <div
              data-talking-head-script-sections
              data-talking-head-timeline-bar
              role="tablist"
              aria-label="Script sections"
              className="flex h-8 w-full max-w-[380px] items-stretch overflow-hidden rounded-lg border border-border/75 bg-card-muted/60 p-0.5"
            >
              {scriptSectionTabs.map((tab, idx) => {
                const selected = visibleScriptPart === tab.id;
                const seg = multiPartTimelineSegments?.find((s) => s.id === tab.id);
                const weight = seg ? Math.max(3, Math.min(18, seg.seconds || 5)) : 1;
                const secLabel = seg && seg.seconds > 0 ? `${seg.seconds.toFixed(0)}s` : "";
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    disabled={disabled}
                    data-script-section-tab={tab.id}
                    style={{ flexGrow: weight, flexBasis: 0 }}
                    title={
                      seg?.originalAudio
                        ? `${tab.label}: ${seg.seconds > 0 ? `${seg.seconds.toFixed(1)}s` : "upload clip"} with demo's own sound (0 credits)`
                        : seg?.freeVoiceover
                          ? `${tab.label}: ~${seg.seconds.toFixed(0)}s voiceover (0 credits)`
                          : secLabel
                            ? `${tab.label}: ~${secLabel} on-camera`
                            : tab.label
                    }
                    onClick={() => {
                      setActiveScriptPart(tab.id);
                      onActiveScriptPartChange?.(tab.id);
                    }}
                    className={cn(
                      "inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium tabular-nums transition-colors",
                      idx > 0 && !selected && "border-l border-border/40",
                      selected
                        ? "bg-foreground-strong font-semibold text-background shadow-xs"
                        : !tab.filled
                          ? "text-amber-500 hover:text-amber-400"
                          : "text-muted hover:text-foreground",
                    )}
                  >
                    <span className="truncate">{tab.label}</span>
                    {secLabel ? (
                      <span className={cn("text-[11px]", selected ? "opacity-80" : "opacity-65")}>
                        {secLabel}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {activeAvatarMode === "cutout" ? (
              <p className="text-[11px] leading-4 text-muted">
                Starts centered during Hook, then moves to the corner for Walkthrough.
              </p>
            ) : demoOnlyBeatSync && visibleScriptPart === "demo" && !keepOriginalDemoAudio && onDemoDurationChange ? (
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
                      "rounded px-1.5 py-0.5 transition-colors",
                      demoDurationSeconds === null
                        ? "bg-foreground-strong font-semibold text-background shadow-xs"
                        : "font-medium text-muted hover:text-foreground",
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
              maxLength={usesStructuredDemoComposer ? 1000 : useMultiSectionRemix ? 1000 : 6000}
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
                "min-h-[104px] h-auto resize-y rounded-[10px] leading-5 placeholder:!text-xs placeholder:!opacity-70",
                aiButtonAvailable && "pb-9",
              )}
            />
          ) : visibleScriptPart === "demo" && keepOriginalDemoAudio ? (
            <div
              data-talking-head-original-demo-audio-card
              className="flex min-h-[104px] flex-col justify-center gap-1.5 rounded-[10px] border border-border/70 bg-card-muted/45 px-3 py-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-foreground-strong">
                  Using your demo clip’s own sound
                </p>
                {onDemoAudioModeChange ? (
                  <button
                    type="button"
                    disabled={disabled || remixBusy}
                    onClick={() => onDemoAudioModeChange("voiceover")}
                    className="text-[11px] font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50"
                  >
                    Switch to AI voice
                  </button>
                ) : null}
              </div>
              <p className="leading-4 text-muted">
                No AI voiceover plays over the middle demo. Your influencer speaks the opening hook
                {activeAvatarMode === "sandwich" ? " and closing CTA" : ""}, and your uploaded demo plays with its own sound.
              </p>
              <p className="text-[11px] tabular-nums text-muted">
                {demoMediaSeconds > 0
                  ? `Uploaded demo: ${demoMediaSeconds.toFixed(1)}s · click Edit below to trim or adjust speed.`
                  : referenceDemoMarkerSeconds !== null
                    ? `Reference demo: ~${referenceDemoMarkerSeconds.toFixed(1)}s · upload your demo video below.`
                    : "Upload your demo video below and click Edit to trim or adjust speed."}
              </p>
            </div>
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
                  : "Optional AI voiceover over your app demo (or pick Use demo’s sound below)…"
              }
              className={cn(
                creation.prompt,
                "min-h-[104px] h-auto resize-y rounded-[10px] leading-5 placeholder:!text-xs placeholder:!opacity-70",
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
                "min-h-[104px] h-auto resize-y rounded-[10px] leading-5 placeholder:!text-xs placeholder:!opacity-70",
                aiButtonAvailable && "pb-9",
              )}
            />
          ) : null}

          {aiButtonAvailable && !(visibleScriptPart === "demo" && keepOriginalDemoAudio) ? (
            remixRequiresUpgrade && !hasPendingBlueprint && !hasPendingLegacyRemix ? (
              <a
                href="/pricing"
                data-talking-head-ai-write
                title="Upgrade to a paid plan to remix scripts for your business"
                className="absolute bottom-2 right-2 inline-flex h-6 max-w-[164px] items-center gap-1 rounded-full border border-border/80 bg-card/95 px-2.5 text-[11px] font-medium text-primary shadow-xs backdrop-blur-xs transition-colors hover:border-primary/50 hover:bg-card-muted focus-visible:outline-2 focus-visible:outline-focus"
              >
                <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">Upgrade to remix</span>
              </a>
            ) : (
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
            )
          ) : null}
        </div>

        {isCutoutWorkflow && onTargetDurationChange ? (
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span
              data-talking-head-script-status
              className={cn(
                "truncate text-[11px] tabular-nums",
                speechTooLong || cutoutExceedsMaxCap
                  ? "font-medium text-destructive"
                  : cutoutExceedsTarget
                    ? "font-medium text-amber-500"
                    : "text-muted",
              )}
            >
              {scriptStatusText}
            </span>
            {hasOriginalReferenceScript ? (
              <button
                type="button"
                disabled={disabled}
                aria-expanded={showOriginalScript}
                onClick={() => setShowOriginalScript((open) => !open)}
                title="Compare or restore the original reference script"
                className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium text-muted transition-colors hover:bg-card hover:text-foreground"
              >
                <RotateCcw className="size-2.5" aria-hidden="true" />
                <span>Orig</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {!isCutoutWorkflow && reference && matchesReferenceSourceScript && !remixBusy && ownerId && remixEnabled && !remixRequiresUpgrade ? (
          <div
            data-unremixed-script-nudge
            role="note"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/65 bg-card-muted/45 px-2.5 py-1.5 text-[11px] text-muted"
          >
            <span>Still using the reference script.</span>
            <button
              type="button"
              disabled={aiButtonDisabled}
              onClick={handleInlineAiWrite}
              className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50"
            >
              <Sparkles className="size-3" aria-hidden="true" />
              {shortBusinessLabel ? `Remix for ${shortBusinessLabel}` : "Remix for your product"}
            </button>
          </div>
        ) : null}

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
        !keepOriginalDemoAudio &&
        visibleScriptPart === "demo" &&
        typeof demoDurationSeconds === "number" &&
        demoScript.trim() &&
        avatarEstimate &&
        Math.abs(avatarEstimate.demoSeconds - demoDurationSeconds) > 2.5 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-card-muted/50 px-2.5 py-1.5 text-xs">
            <span className="leading-4 text-muted">
              Demo script is ~{avatarEstimate.demoSeconds.toFixed(0)}s (target {demoDurationSeconds}s).
            </span>
            {ownerId && remixEnabled && !remixRequiresUpgrade ? (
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
            {ownerId && remixEnabled && !remixRequiresUpgrade ? (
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
            {/settings/i.test(remixError) ? (
              <a href="/settings#business-context" className="font-medium text-primary underline underline-offset-2">
                Open Settings
              </a>
            ) : /upgrade|paid plan/i.test(remixError) ? (
              <a href="/pricing" className="font-medium text-primary underline underline-offset-2">
                Upgrade plan
              </a>
            ) : (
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
            )}
          </div>
        ) : null}

        {hasOriginalReferenceScript && showOriginalScript ? (
          <div className="rounded-lg border border-border/55 bg-card-muted/45 px-2.5 py-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted">
                {isCutoutMerged && source?.demoText?.trim()
                  ? "Original reference script"
                  : `Original reference hook (${((source?.hookEndMs ?? 0) / 1000).toFixed(1)}s)`}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => {
                  onScriptChange(referenceDisplayHook, { recommendDuration: true });
                  setShowOriginalScript(false);
                }}
                className="h-6 px-2 text-[11px]"
              >
                {isCutoutMerged && source?.demoText?.trim()
                  ? "Restore original script"
                  : "Restore original hook"}
              </Button>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-[11px] leading-4 text-foreground">
              {referenceDisplayHook}
            </p>
          </div>
        ) : null}
        {activeAvatarMode === "full" && (reference?.silentDemo || reference?.script?.blueprint?.demoCoachingTip) ? (
          <p
            data-demo-coaching-tip
            className="text-[11px] leading-4 text-muted"
          >
            <span className="font-medium text-foreground-strong">Tip:</span>{" "}
            {reference.script?.blueprint?.demoCoachingTip ||
              "Generate this short spoken hook first, then attach your silent app demo in Edit."}
          </p>
        ) : null}
      </div>
      )}
      </div>

      {/* 4. De-Bloated App Demo / Background Demo Section */}
      {usesStructuredDemoComposer && talkingHeadAvatarModeRequiresBackgroundMedia(activeAvatarMode) && onAddBackgroundFiles ? (
        <div
          data-talking-head-background-media
          className="space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="whitespace-nowrap text-sm font-medium text-foreground">
              {activeAvatarMode === "cutout" ? "Background demo" : "App demo"}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {!isSourceAudioMotion && (demoOnlyBeatSync || isSilentReactionCutout) && onDemoAudioModeChange ? (
                <div
                  className="inline-flex items-center gap-1.5"
                  data-talking-head-demo-audio-toggle
                >
                  <span className="text-[11px] text-muted">
                    {isSilentReactionCutout ? "Sound (optional):" : "Demo voice (optional):"}
                  </span>
                  <div
                    role="group"
                    aria-label={isSilentReactionCutout ? "Demo sound" : "Demo audio"}
                    className="inline-flex items-center rounded-md border border-border/70 bg-card-muted/70 p-0.5 text-[11px]"
                  >
                    <button
                      type="button"
                      disabled={disabled || remixBusy}
                      aria-pressed={demoAudioMode !== "original"}
                      onClick={() => onDemoAudioModeChange("voiceover")}
                      className={cn(
                        "rounded px-2 py-0.5 transition-colors",
                        demoAudioMode !== "original"
                          ? "bg-foreground-strong font-semibold text-background shadow-xs"
                          : "font-medium text-muted hover:text-foreground",
                      )}
                    >
                      {isSilentReactionCutout ? "Off" : "AI voice"}
                    </button>
                    <button
                      type="button"
                      disabled={disabled || remixBusy}
                      aria-pressed={demoAudioMode === "original"}
                      onClick={() => {
                        if (demoOnlyBeatSync && syncLinesToDemo) setSyncLinesToDemo(false);
                        onDemoAudioModeChange("original");
                      }}
                      className={cn(
                        "rounded px-2 py-0.5 transition-colors",
                        demoAudioMode === "original"
                          ? "bg-foreground-strong font-semibold text-background shadow-xs"
                          : "font-medium text-muted hover:text-foreground",
                      )}
                    >
                      Use demo’s sound
                    </button>
                  </div>
                </div>
              ) : null}
              {backgroundMedia.length > 0 ? (
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[11px] tabular-nums text-muted">
                    {backgroundMedia.length} {backgroundMedia.length === 1 ? "item" : "items"}
                  </span>
                  {backgroundMedia.length < maxBackgroundItems ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => bgFileInputRef.current?.click()}
                      aria-label="Add demo file"
                      title="Add demo video or screenshot"
                      className="inline-flex h-6 items-center gap-0.5 rounded-md border border-border/70 bg-card px-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-card-muted disabled:opacity-50"
                    >
                      <Plus className="size-3" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  ) : null}
                  {onChooseSavedBackground && backgroundMedia.length < maxBackgroundItems ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={onChooseSavedBackground}
                      className="inline-flex h-6 items-center rounded-md border border-border/70 bg-card px-1.5 text-[11px] font-medium text-muted transition-colors hover:bg-card-muted hover:text-foreground disabled:opacity-50"
                    >
                      Saved demos
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {!isSourceAudioMotion && isSilentReactionCutout && !reference?.pairedAudio && demoAudioMode !== "original" ? (
            <p data-silent-reaction-audio-hint className="px-0.5 text-[11px] leading-4 text-muted">
              No reference music — turn on Use demo’s sound or add music in Edit.
            </p>
          ) : null}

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
            <>
              <span data-talking-head-demo-required className="block text-xs leading-4 text-muted">
                Required · add at least one app demo video or screenshot.
              </span>
              <div className="inline-flex h-10 w-fit max-w-full items-center gap-2.5 rounded-[10px] border border-dashed border-border/80 bg-card-muted/35 px-3">
                <button
                  type="button"
                  data-cutout-demo-upload
                  disabled={disabled}
                  onClick={() => bgFileInputRef.current?.click()}
                  className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-medium text-foreground transition-colors hover:text-primary disabled:opacity-50"
                >
                  <Plus className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                  <span className="truncate text-xs font-medium text-foreground">Upload demo video or slides</span>
                </button>
                {onChooseSavedBackground ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={onChooseSavedBackground}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border/70 bg-card px-2 text-[11px] font-medium text-muted transition-colors hover:text-foreground disabled:opacity-50"
                  >
                    <Film className="size-3" aria-hidden="true" />
                    <span>Saved demos</span>
                  </button>
                ) : null}
              </div>
              <p
                data-demo-coaching-tip
                className="text-[11px] leading-4 text-muted"
              >
                {isSilentReactionCutout ? (
                  <>
                    <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                    {keepCutoutDemoAudio
                      ? `Cutout reacts silently for ${reactionDurationSeconds}s while your demo plays with its own sound — click Edit after uploading to trim or adjust speed.`
                      : cutoutEndsAtSplit
                        ? `Cutout reacts silently for ${reactionDurationSeconds}s then exits — your demo plays full-screen.`
                        : `Cutout reacts silently for ${reactionDurationSeconds}s over your background demo.`}
                  </>
                ) : keepCutoutDemoAudio ? (
                  <>
                    <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                    Your demo’s sound mixes softly underneath the presenter’s voice — click Edit after uploading to trim or adjust speed.
                  </>
                ) : keepOriginalDemoAudio ? (
                  <>
                    <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                    Plays with your demo’s own sound
                    {referenceDemoMarkerSeconds !== null ? ` (reference demo is ~${referenceDemoMarkerSeconds.toFixed(1)}s)` : ""}{" "}
                    — click Edit after uploading to trim or adjust speed.
                  </>
                ) : reference?.script?.blueprint?.demoCoachingTip ? (
                  <>
                    <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                    {reference.script.blueprint.demoCoachingTip}
                  </>
                ) : (
                  <>
                    <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                    Show your main result in the first 5s — click Edit on a clip to trim or adjust speed.
                  </>
                )}
              </p>
            </>
          ) : (
            <>
              <ul className="space-y-1.5">
                {backgroundMedia.map((item, idx) => {
                  const effDur = effectiveVideoItemDuration(item);
                  const fullDur = typeof item.durationSeconds === "number" && item.durationSeconds > 0 ? item.durationSeconds : null;
                  const currentSpeed =
                    item.kind === "video" && isTalkingHeadDemoPlaybackSpeed(item.playbackSpeed)
                      ? item.playbackSpeed
                      : 1;
                  const showEdit =
                    item.kind === "video" &&
                    Boolean(onUpdateBackgroundItem) &&
                    (syncLinesToDemo || Boolean(expandedTrimIds[item.id]));
                  const lineSec = item.scriptLine?.trim() ? estimateTalkingHeadSpeechSeconds(item.scriptLine) : 0;
                  const showInlinePacing = Boolean(inlineDemoBadge && idx === 0);
                  const hasCustomTrim =
                    item.kind === "video" &&
                    ((typeof item.trimStartSec === "number" && item.trimStartSec > 0) ||
                      (typeof item.trimEndSec === "number" &&
                        fullDur !== null &&
                        item.trimEndSec < fullDur - 0.05));
                  return (
                    <li
                      key={item.id}
                      className="space-y-1.5 rounded-[10px] border border-border/60 bg-card-muted/45 px-2 py-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="relative h-[38px] w-7 shrink-0 overflow-hidden rounded-md border border-border/60 bg-background">
                            {item.kind === "image" ? (
                              <img
                                src={item.url}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <video
                                src={`${item.url}#t=${item.trimStartSec ?? 0.1}`}
                                muted
                                playsInline
                                preload="metadata"
                                aria-hidden="true"
                                className="h-full w-full object-cover"
                              />
                            )}
                            {syncLinesToDemo ? (
                              <span className="absolute left-0.5 top-0.5 rounded bg-background/85 px-1 text-[9px] font-semibold leading-tight text-foreground">
                                {idx + 1}
                              </span>
                            ) : null}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-medium text-foreground">
                              {item.name}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] tabular-nums text-muted">
                              {item.kind === "video" ? (
                                <Film className="size-2.5 shrink-0" aria-hidden="true" />
                              ) : (
                                <ImageIcon className="size-2.5 shrink-0" aria-hidden="true" />
                              )}
                              <span>
                                {item.kind === "video" ? (effDur > 0 ? `${effDur.toFixed(1)}s` : "Video") : "Image"}
                              </span>
                              {hasCustomTrim && !showEdit ? (
                                <span className="text-[10px] text-muted/85">
                                  ({(item.trimStartSec ?? 0).toFixed(1).replace(/\.0$/, "")}–{(item.trimEndSec ?? fullDur ?? 0).toFixed(1).replace(/\.0$/, "")}s)
                                </span>
                              ) : null}
                              {currentSpeed > 1 ? (
                                <span
                                  data-demo-clip-speed-badge
                                  className="rounded-full bg-card px-1.5 py-px text-[10px] font-medium text-foreground-strong"
                                >
                                  {currentSpeed}×
                                </span>
                              ) : null}
                              {showInlinePacing && inlineDemoBadge ? (
                                <span
                                  data-talking-head-demo-pacing={inlineDemoBadge.status}
                                  title={inlineDemoBadge.title}
                                  className="rounded-full bg-card px-1.5 py-px text-[10px] font-medium text-foreground-strong"
                                >
                                  {inlineDemoBadge.text}
                                </span>
                              ) : null}
                            </span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-0.5">
                          {backgroundMedia.length > 1 && onMoveBackgroundItem ? (
                            <>
                              <button
                                type="button"
                                disabled={disabled || idx === 0}
                                aria-label={`Move ${item.name} up`}
                                title="Move earlier"
                                onClick={() => onMoveBackgroundItem(item.id, -1)}
                                className="rounded p-0.5 text-muted hover:bg-card hover:text-foreground disabled:opacity-30"
                              >
                                <ArrowUp className="size-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={disabled || idx === backgroundMedia.length - 1}
                                aria-label={`Move ${item.name} down`}
                                title="Move later"
                                onClick={() => onMoveBackgroundItem(item.id, 1)}
                                className="rounded p-0.5 text-muted hover:bg-card hover:text-foreground disabled:opacity-30"
                              >
                                <ArrowDown className="size-3" aria-hidden="true" />
                              </button>
                            </>
                          ) : null}
                          {item.kind === "video" && onUpdateBackgroundItem && !syncLinesToDemo ? (
                            <button
                              type="button"
                              disabled={disabled}
                              aria-expanded={showEdit}
                              data-demo-clip-edit-toggle
                              onClick={() =>
                                setExpandedTrimIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                              }
                              className={cn(
                                "rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors",
                                showEdit
                                  ? "bg-card text-foreground-strong shadow-xs"
                                  : "text-muted hover:bg-card hover:text-foreground",
                              )}
                            >
                              Edit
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

                      {showEdit && onUpdateBackgroundItem ? (
                        <div
                          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pt-0.5 text-[11px] text-muted"
                          data-cutout-clip-trim
                        >
                          <div className="flex items-center gap-2">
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
                                className="h-6 w-12 rounded border border-border bg-card px-1.5 text-[11px] tabular-nums text-foreground"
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
                                className="h-6 w-12 rounded border border-border bg-card px-1.5 text-[11px] tabular-nums text-foreground"
                              />
                              <span>s</span>
                            </label>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span>Speed</span>
                            <div
                              role="group"
                              aria-label={`Playback speed for ${item.name}`}
                              data-demo-clip-speed
                              className="inline-flex items-center rounded-md border border-border/70 bg-card-muted/70 p-0.5 text-[10px]"
                            >
                              {TALKING_HEAD_DEMO_PLAYBACK_SPEEDS.map((speed) => {
                                const selected = currentSpeed === speed;
                                return (
                                  <button
                                    key={speed}
                                    type="button"
                                    disabled={disabled}
                                    aria-pressed={selected}
                                    onClick={() =>
                                      onUpdateBackgroundItem(item.id, {
                                        playbackSpeed: speed === 1 ? undefined : speed,
                                      })
                                    }
                                    className={cn(
                                      "rounded px-1.5 py-0.5 font-medium tabular-nums transition-colors",
                                      selected
                                        ? "bg-card text-foreground-strong shadow-xs"
                                        : "text-muted hover:text-foreground",
                                    )}
                                  >
                                    {speed}×
                                  </button>
                                );
                              })}
                            </div>
                          </div>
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

              {!keepOriginalDemoAudio && (canToggleSyncLines || (!syncLinesToDemo && onDemoNotesChange)) ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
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
                  ) : (
                    <span />
                  )}
                  {!syncLinesToDemo && onDemoNotesChange ? (
                    <button
                      type="button"
                      disabled={disabled}
                      aria-expanded={showDemoNotesInput || Boolean(demoNotes.trim())}
                      onClick={() => setShowDemoNotesInput((open) => !open)}
                      className="text-[11px] font-medium text-muted transition-colors hover:text-foreground disabled:opacity-50"
                    >
                      {showDemoNotesInput || demoNotes.trim() ? "Hide demo notes" : "+ Demo notes (AI script)"}
                    </button>
                  ) : null}
                </div>
              ) : null}

              {!syncLinesToDemo && !keepOriginalDemoAudio && onDemoNotesChange && (showDemoNotesInput || demoNotes.trim().length > 0) ? (
                <div className="space-y-1" data-demo-notes-input>
                  <label htmlFor={demoNotesId} className="block text-[11px] text-muted">
                    Demo notes (for AI script)
                  </label>
                  <input
                    id={demoNotesId}
                    type="text"
                    maxLength={600}
                    disabled={disabled}
                    value={demoNotes}
                    onChange={(event) => onDemoNotesChange(event.target.value)}
                    placeholder="e.g. 0–4s: paste link, 4–10s: instant result"
                    className="h-8 w-full rounded-lg border border-border/80 bg-card px-2.5 text-xs text-foreground placeholder:text-muted/70 focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
                  />
                </div>
              ) : null}

              {!isCutoutWorkflow ? (
              <p
                data-demo-coaching-tip
                className="line-clamp-2 text-[11px] leading-4 text-muted"
                title={
                  isSilentReactionCutout
                    ? keepCutoutDemoAudio
                      ? `Cutout reacts silently for ${reactionDurationSeconds}s while your demo plays with its own sound — click Edit on a clip to trim or adjust speed.`
                      : cutoutEndsAtSplit
                        ? `Cutout reacts silently for ${reactionDurationSeconds}s then exits — your demo plays full-screen.`
                        : `Cutout reacts silently for ${reactionDurationSeconds}s over your background demo.`
                    : keepCutoutDemoAudio
                      ? "Your demo’s sound mixes softly underneath the presenter’s voice — click Edit on a clip to trim or adjust speed."
                      : keepOriginalDemoAudio
                        ? "Plays with your demo’s own sound — click Edit on a clip to trim or adjust speed."
                        : reference?.script?.blueprint?.demoCoachingTip ||
                          "Show your main result in the first 5s — click Edit on a clip to trim or adjust speed."
                }
              >
                <span className="font-medium text-foreground-strong">Tip:</span>{" "}
                {isSilentReactionCutout
                  ? keepCutoutDemoAudio
                    ? `Cutout reacts silently for ${reactionDurationSeconds}s while your demo plays with its own sound — click Edit on a clip to trim or adjust speed.`
                    : cutoutEndsAtSplit
                      ? `Cutout reacts silently for ${reactionDurationSeconds}s then exits — your demo plays full-screen.`
                      : `Cutout reacts silently for ${reactionDurationSeconds}s over your background demo.`
                  : keepCutoutDemoAudio
                    ? "Your demo’s sound mixes softly underneath the presenter’s voice — click Edit on a clip to trim or adjust speed."
                    : keepOriginalDemoAudio
                      ? "Plays with your demo’s own sound — click Edit on a clip to trim or adjust speed."
                      : reference?.script?.blueprint?.demoCoachingTip ||
                        "Show your main result in the first 5s — click Edit on a clip to trim or adjust speed."}
              </p>
              ) : null}
            </>
          )}

          {!isSilentReactionCutout && cutoutDemoPacingGuidance && cutoutDemoPacingGuidance.status !== "smooth" ? (
            <p
              data-talking-head-demo-pacing={cutoutDemoPacingGuidance.status}
              role={cutoutDemoPacingGuidance.status === "too_long" ? "note" : "status"}
              className={cn(
                "text-[11px] leading-4",
                cutoutDemoPacingGuidance.status === "too_long"
                  ? "rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-foreground"
                  : "text-amber-500",
              )}
            >
              {cutoutDemoPacingGuidance.message}
            </p>
          ) : !cutoutDemoPacingGuidance && demoPacingPlan?.trimmedAtCap ? (
            <div
              data-talking-head-demo-pacing="trimmed"
              role="note"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-4 text-foreground"
            >
              <span>
                Your {totalVideoBackgroundSeconds.toFixed(1)}s demo is longer than your ~{plannedVideoSlotSeconds.toFixed(1)}s demo script — click Edit on the clip to trim or speed up (1.25×–2×), or expand your demo script.
              </span>
              {demoOnlyBeatSync && onDemoDurationChange && recommendedFitDemoTarget && ownerId && remixEnabled && !remixRequiresUpgrade ? (
                <button
                  type="button"
                  disabled={disabled || remixBusy}
                  onClick={() => {
                    onDemoDurationChange(recommendedFitDemoTarget);
                    setActiveScriptPart("demo");
                    void handleRemixForBusiness({ fitDemoDuration: true });
                  }}
                  className="inline-flex shrink-0 items-center gap-1 font-medium text-primary underline-offset-2 hover:underline disabled:opacity-50"
                >
                  <Sparkles className="size-3" aria-hidden="true" />
                  Fit demo script to ~{recommendedFitDemoTarget}s
                </button>
              ) : null}
            </div>
          ) : null}

          {isCutoutWorkflow && onlyStaticImages && staticSlideSeconds !== null && (staticSlideSeconds > 10 || staticSlideSeconds < 1.0) ? (
            staticSlideSeconds > 10 ? (
              <p role="status" className="text-[11px] leading-4 text-muted">
                ~{staticSlideSeconds.toFixed(0)}s on 1 screen (subtle zoom applies). Add 2–3 more screens or a demo clip to boost retention.
              </p>
            ) : (
              <p role="note" className="text-[11px] leading-4 text-amber-500">
                ~{staticSlideSeconds.toFixed(1)}s per screen is very fast — fewer visuals give viewers time to read.
              </p>
            )
          ) : null}

          {backgroundError ? (
            <p role="alert" className="text-xs leading-5 text-destructive">
              {backgroundError}
            </p>
          ) : null}
        </div>
      ) : null}
      </div>

      {/* 5. Compact Versions + Advanced Disclosure Row (no 750px stretched bars) */}
      {!isSourceAudioMotion ? (
      <section aria-label="Video settings" className="space-y-2">
        {isCutoutWorkflow && !hideInlineCutoutPosition && onCutoutLayoutChange ? (
          <div className={cn(creation.settingField, "max-w-[360px]")} data-cutout-layout-picker>
            <span className="text-sm font-medium text-foreground">Influencer position</span>
            <AiStudioSettingSelect
              fieldLayout="classic"
              ariaLabel="Influencer position on screen"
              disabled={disabled}
              value={cutoutLayout}
              onChange={(val) => handleCutoutLayoutSelect(val as CutoutAvatarLayout)}
              options={CUTOUT_AVATAR_LAYOUTS.map((layoutOpt) => ({
                value: layoutOpt,
                icon: <CutoutLayoutMiniIcon layout={layoutOpt} />,
                description: getCutoutLayoutOptionDescription(layoutOpt),
                label:
                  layoutOpt === "bottom_right_fixed"
                    ? "Bottom-right (default)"
                    : getCutoutAvatarLayoutLabel(layoutOpt),
              }))}
            />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {usesStructuredDemoComposer && !isSilentReactionCutout && onApplyScriptVariants ? (
            <div
              role="group"
              aria-label="Number of versions to generate"
              className="inline-flex h-8 shrink-0 items-center rounded-lg border border-border/70 bg-card-muted/60 p-0.5"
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
                      "rounded-md px-2.5 py-1 text-xs transition-colors",
                      selected
                        ? "bg-foreground-strong font-semibold text-background shadow-xs"
                        : "font-medium text-muted hover:text-foreground",
                    )}
                  >
                    {countOption === 1 ? "1 version" : "3 versions"}
                  </button>
                );
              })}
            </div>
          ) : null}

          <details
            data-talking-head-advanced-settings
            className="group w-fit max-w-full rounded-lg border border-border/65 bg-card-muted/40 open:w-full"
          >
            <summary className="flex h-8 cursor-pointer list-none items-center justify-between gap-2 px-3 text-xs font-medium text-foreground">
              <span>Advanced</span>
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted">
                <span className="truncate">
                  {isSilentReactionCutout
                    ? `Silent · ${cutoutEndsAtSplit ? "Exits after hook" : "Stays on screen"} · ${cutoutOutline ? "Outline on" : "Outline off"}`
                    : isCutoutWorkflow
                      ? `${activeModelLabel} · ${cutoutOutline ? "Outline on" : "Outline off"} · ${burnCaptions ? "Captions on" : "Captions off"}${
                          isAvatar6 && activeVoicePace !== 1 ? ` · ${activeVoicePace}×` : ""
                        }`
                    : isReapiDemoVideo
                      ? `${activeModelLabel} · ${generationSettings.resolution} · Demo sound`
                    : isAvatar6 || isMagi2Cutout
                      ? `${activeModelLabel} · ${activeAvatarMode === "cutout" ? `${shortCutoutLabel} · ` : ""}${burnCaptions ? "Captions on" : "Captions off"}${
                          isAvatar6 && activeVoicePace !== 1 ? ` · ${activeVoicePace}×` : ""
                        }`
                      : `${activeModelLabel} · ${generationSettings.duration}s · ${soundOn ? "Sound on" : "Muted"}`}
                </span>
                <ChevronDown
                  className="size-3.5 shrink-0 transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </span>
            </summary>

          <div className="space-y-3 border-t border-border/50 px-3 pb-3 pt-2.5">
            {isCutoutWorkflow && hideInlineCutoutPosition && onCutoutLayoutChange ? (
              <div className={creation.settingField} data-cutout-layout-picker>
                <span className="text-xs font-medium text-muted">Influencer position</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel="Influencer position on screen"
                  disabled={disabled}
                  value={cutoutLayout}
                  onChange={(val) => handleCutoutLayoutSelect(val as CutoutAvatarLayout)}
                  options={CUTOUT_AVATAR_LAYOUTS.map((layoutOpt) => ({
                    value: layoutOpt,
                    icon: <CutoutLayoutMiniIcon layout={layoutOpt} />,
                    description: getCutoutLayoutOptionDescription(layoutOpt),
                    label:
                      layoutOpt === "bottom_right_fixed"
                        ? "Bottom-right (default)"
                        : getCutoutAvatarLayoutLabel(layoutOpt),
                  }))}
                />
              </div>
            ) : null}
            {!isSilentReactionCutout && modelOptions.length > 1 ? (
              <div className={creation.settingField}>
                <span className="text-xs font-medium text-muted">Model</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel={isCutoutWorkflow ? "Cutout model" : "Talking head model"}
                  value={model}
                  onChange={handleModelChange}
                  options={modelOptions.map((option) => ({
                    value: option.value,
                    label:
                      option.value === "heygen_avatar_6"
                        ? "HeyGen"
                        : option.value === "magi_2"
                          ? "MAGI-2"
                          : option.supportsVoice
                            ? `${option.label} · Voice`
                            : option.label,
                  }))}
                />
                {!usesStructuredDemoComposer && (demoScript.trim() || outroScript.trim() || backgroundMedia.length > 0) ? (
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
                    (modeOption) =>
                      (modeOption !== "cutout" && modeOption !== "sandwich") ||
                      activeAvatarMode === modeOption,
                  ).map((modeOption) => ({
                    value: modeOption,
                    label: getTalkingHeadAvatarModeLabel(modeOption),
                  }))}
                />
              </div>
            ) : null}

            {usesStructuredDemoComposer && !reference && activeAvatarMode !== "cutout" && onSceneSettingChange ? (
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

            {(isAvatar6 || isMagi2Cutout) && !isCutoutWorkflow && activeAvatarMode === "cutout" && onCutoutLayoutChange ? (
              <div className={creation.settingField}>
                <span className="text-xs font-medium text-muted">Influencer position</span>
                <AiStudioSettingSelect
                  fieldLayout="classic"
                  ariaLabel="Influencer position on screen"
                  value={cutoutLayout}
                  onChange={(val) => onCutoutLayoutChange(val as CutoutAvatarLayout)}
                  options={CUTOUT_AVATAR_LAYOUTS.map((layoutOpt) => ({
                    value: layoutOpt,
                    icon: <CutoutLayoutMiniIcon layout={layoutOpt} />,
                    description: getCutoutLayoutOptionDescription(layoutOpt),
                    label: getCutoutAvatarLayoutLabel(layoutOpt),
                  }))}
                />
              </div>
            ) : null}

            {isReapiDemoVideo ? (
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
            ) : !isAvatar6 && !isMagi2Cutout ? (
              <div className="grid grid-cols-2 gap-2">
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
                      "inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-[10px] border border-border/70 bg-card px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50",
                      soundOn ? "text-primary" : "text-muted",
                    )}
                  >
                    {soundOn ? (
                      <Volume2 className="size-3.5" aria-hidden="true" />
                    ) : (
                      <VolumeX className="size-3.5" aria-hidden="true" />
                    )}
                    {soundOn ? "On" : "Muted"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {!onApplyScriptVariants ? (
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

                {isSilentReactionCutout && onCutoutEndsAtSplitChange ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card/60 px-2.5 py-1.5">
                    <span className="text-xs font-medium text-foreground">Cutout exits after hook</span>
                    <button
                      type="button"
                      role="switch"
                      data-cutout-ends-at-split-toggle
                      aria-label="Cutout exits after hook"
                      aria-checked={cutoutEndsAtSplit}
                      disabled={disabled}
                      onClick={() => onCutoutEndsAtSplitChange(!cutoutEndsAtSplit)}
                      className={cn(
                        "inline-flex h-6 min-w-[44px] items-center justify-center rounded-full border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50",
                        cutoutEndsAtSplit
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border/70 bg-card-muted text-muted",
                      )}
                    >
                      {cutoutEndsAtSplit ? "On" : "Off"}
                    </button>
                  </div>
                ) : null}

                {isCutoutWorkflow && onCutoutOutlineChange ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card/60 px-2.5 py-1.5">
                    <span className="text-xs font-medium text-foreground">White outline</span>
                    <button
                      type="button"
                      role="switch"
                      data-cutout-outline-toggle
                      aria-label="White outline"
                      aria-checked={cutoutOutline}
                      disabled={disabled}
                      onClick={() => onCutoutOutlineChange(!cutoutOutline)}
                      className={cn(
                        "inline-flex h-6 min-w-[44px] items-center justify-center rounded-full border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50",
                        cutoutOutline
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border/70 bg-card-muted text-muted",
                      )}
                    >
                      {cutoutOutline ? "On" : "Off"}
                    </button>
                  </div>
                ) : null}

                {!isSilentReactionCutout && onBurnCaptionsChange ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card/60 px-2.5 py-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <Subtitles className="size-3.5 text-muted" aria-hidden="true" />
                      <span>Captions</span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      data-cutout-captions-toggle
                      aria-label="Burn synced captions"
                      aria-checked={burnCaptions}
                      disabled={disabled}
                      onClick={() => onBurnCaptionsChange(!burnCaptions)}
                      className={cn(
                        "inline-flex h-6 min-w-[44px] items-center justify-center rounded-full border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50",
                        burnCaptions
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border/70 bg-card-muted text-muted",
                      )}
                    >
                      {burnCaptions ? "On" : "Off"}
                    </button>
                  </div>
                ) : null}
              </div>
            )}

            {(isAvatar6 || isMagi2Cutout) && !isSilentReactionCutout && burnCaptions && onCaptionStyleChange ? (
              <div className={cn(creation.settingField, "border-t border-border/50 pt-2.5")}>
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

            {isAvatar6 && !isSilentReactionCutout && onVoiceSpeedChange ? (
              <div
                data-talking-head-voice-pace
                className="flex items-center justify-between gap-2 border-t border-border/50 pt-2.5"
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
                  <span>Voice pace</span>
                  {!VOICE_PACE_OPTIONS.some((pace) => Math.abs(activeVoicePace - pace) < 0.025) ? (
                    <span className="rounded bg-card px-1.5 py-0.5 text-[10px] tabular-nums text-foreground-strong">
                      {activeVoicePace.toFixed(2).replace(/0$/, "")}× ref
                    </span>
                  ) : null}
                </span>
                <div
                  role="group"
                  aria-label="Voice speaking pace"
                  className="inline-flex items-center rounded-md border border-border/70 bg-card-muted/60 p-0.5 text-[11px]"
                >
                  {VOICE_PACE_OPTIONS.map((pace) => {
                    const selected = Math.abs(activeVoicePace - pace) < 0.025;
                    return (
                      <button
                        key={pace}
                        type="button"
                        disabled={disabled}
                        aria-pressed={selected}
                        onClick={() => onVoiceSpeedChange(pace)}
                        className={cn(
                          "rounded px-1.5 py-0.5 font-medium tabular-nums transition-colors",
                          selected
                            ? "bg-card text-foreground-strong shadow-xs"
                            : "text-muted hover:text-foreground",
                        )}
                      >
                        {pace}×
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {!isSilentReactionCutout && onDeliveryStyleChange ? (
              <div className="space-y-1.5 border-t border-border/50 pt-2.5">
                <label
                  htmlFor={deliveryStyleId}
                  className="block text-xs font-medium text-muted"
                >
                  Speaking tone
                </label>
                <div
                  role="group"
                  aria-label="Speaking tone presets"
                  data-talking-head-tone-presets
                  className="flex flex-wrap gap-1"
                >
                  {SPEAKING_TONE_PRESETS.map((preset) => {
                    const selected = deliveryStyle.trim().toLowerCase() === preset.value.toLowerCase();
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        disabled={disabled}
                        aria-pressed={selected}
                        onClick={() => onDeliveryStyleChange(selected ? "" : preset.value)}
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                          selected
                            ? "border-primary/60 bg-primary/10 text-primary"
                            : "border-border/70 bg-card text-muted hover:border-foreground/35 hover:text-foreground",
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <input
                  id={deliveryStyleId}
                  type="text"
                  value={deliveryStyle}
                  onChange={(event) => onDeliveryStyleChange(event.target.value)}
                  maxLength={TALKING_HEAD_AUTO_DELIVERY_STYLE_MAX_LENGTH}
                  disabled={disabled}
                  placeholder="Or custom tone (e.g., excited, warm whisper)"
                  className="h-8 w-full rounded-lg border border-border/80 bg-card px-2.5 text-xs text-foreground placeholder:text-muted/70 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            ) : null}

            {onCustomizeStartingFrame ? (
              <div className="border-t border-border/50 pt-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={onCustomizeStartingFrame}
                  className="h-8 w-full justify-between px-2.5 text-xs"
                >
                  <span>Customize starting frame</span>
                  <span aria-hidden="true" className="text-muted">→</span>
                </Button>
              </div>
            ) : null}
          </div>
        </details>
        </div>
        {usesStructuredDemoComposer && !isSilentReactionCutout && onApplyScriptVariants && generationSettings.quantity >= 3 && scriptVariants.length < 2 ? (
          <div
            data-duplicate-batch-warning
            role="note"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-4 text-foreground"
          >
            <span>3 takes of the same script.</span>
            {ownerId && remixEnabled && !remixRequiresUpgrade ? (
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
            ) : remixRequiresUpgrade ? (
              <a
                href="/pricing"
                className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
              >
                <Sparkles className="size-3" aria-hidden="true" />
                Upgrade to write 3 scripts
              </a>
            ) : (
              <span className="text-muted">Click ✨ above to write 3 distinct scripts.</span>
            )}
          </div>
        ) : null}
      </section>
      ) : null}
    </section>
  );
}
