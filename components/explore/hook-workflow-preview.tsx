"use client";

import dynamic from "next/dynamic";
import { useTalkingHeadReference } from "./use-talking-head-reference";
import { TalkingHeadReferences } from "./talking-head-references";
const TalkingHeadScriptSection = dynamic(
  () => import("./talking-head-script-section").then((mod) => mod.TalkingHeadScriptSection),
);
import { TalkingHeadAutoComposer } from "./talking-head-auto-composer";
import { useRecentInfluencerPhotos } from "./use-recent-influencer-photos";
import {
  computeTalkingHeadBackgroundDemoSeconds,
  getDefaultTalkingHeadAutoModel,
  isTalkingHeadAutoModel,
  isTalkingHeadDemoVideoModel,
  recommendTalkingHeadAutoDuration,
  resolveTalkingHeadSourceAudioMotionSpec,
  TALKING_HEAD_AUTO_MAX_PHOTOS,
  talkingHeadModeSupportsDemoAudioToggle,
  talkingHeadModeSupportsDemoVideoModel,
  talkingHeadModeSupportsOriginalDemoAudio,
  type TalkingHeadDemoAudioMode,
  type TalkingHeadSourceAudioMode,
} from "@/lib/explore/talking-head-auto-scene";
import type { TalkingHeadAvatarBackgroundSource } from "@/lib/explore/workflow-generation-client";
import {
  DEFAULT_AVATAR_CAPTION_STYLE,
  getTalkingHeadAvatarMaxBackgroundItems,
  recipeToTalkingHeadAvatarMode,
  type AvatarCaptionStyle,
  type CutoutAvatarLayout,
  type CutoutStyle,
  type CutoutTargetDuration,
  type CutoutTextOverlayBeat,
  type TalkingHeadAvatarMode,
  type TalkingHeadDemoDuration,
  type TalkingHeadSceneSetting,
  type TalkingHeadScriptVariant,
} from "@/lib/explore/workflow-recipes";
import { getWorkflowVideoModels } from "@/lib/explore/workflow-generation-settings";
import { estimateTalkingHeadSpeechSeconds, hasTalkingHeadRemixDurationLimit, stripUnsupportedAssEmojis, TALKING_HEAD_REMIX_MAX_SECONDS } from "@/lib/explore/talking-head-script-remix";
const StartingFrameAnimationReferences = dynamic(
  () => import("./starting-frame-animation-references").then((mod) => mod.StartingFrameAnimationReferences),
);
import type { AIStudioReferenceMedia } from "@/lib/ai-studio/reference-media-upload";
import { parseIsoBmffVideoMetadata, resolveMediaFileContentType } from "@/lib/media/iso-bmff-video-metadata";
import { LazyHookStartingFrameWorkspace as HookStartingFrameWorkspace } from "./lazy-hook-starting-frame-workspace";
import { useStartingFramePhotos } from "./use-starting-frame-photos";
import { startingFramePhotoKey } from "@/lib/explore/starting-frame-photo-selection";
import { useHookComposerSelection } from "./use-hook-composer-selection";
import type { TalkingHeadReference } from "@/lib/explore/talking-head-reference";
import type { HookStartingFrameSelection } from "@/lib/explore/hook-keyframe-client";
import type { StartingFrameSelection } from "@/lib/explore/uploaded-starting-frame";
import { hookStartingFrameSourceDuration, hookStartingFrameDefaultDuration, hookStartingFrameVideoDurations, isHookStartingFrameVideoModel } from "@/worker/src/lib/hook-starting-frame-video";
import { ExploreStudioShell, WorkflowStepCard } from "@/components/explore/explore-studio-shell";
import { ExploreScheduleSidebar } from "@/components/explore/explore-schedule-sidebar";
import { ExploreLibraryRail, type ExploreLibraryTabId } from "@/components/explore/explore-library-rail";
import { ExploreStagePreview } from "@/components/explore/explore-stage-preview";
import { WorkflowFeedback } from "@/components/explore/workflow-feedback";
import { WorkflowMediaPlayer } from "@/components/explore/hook-workflow-media-controls";
import { Button } from "@/components/ui/button";
import { History, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useAccountTimeZone } from "@/components/providers/account-timezone-provider";
import { useWorkflowSession } from "@/components/explore/use-workflow-session";
import { createWorkflowGenerationSettings, normalizeWorkflowGenerationSettings, type WorkflowGenerationSettings } from "@/lib/explore/workflow-generation-settings";
import { uploadHookVideoDemo } from "@/lib/trending/hook-video-client-upload";
import type { MediaAsset } from "@/lib/media/types";
import type { WorkflowSession, WorkflowSessionBackgroundMediaItem, WorkflowSessionOptions } from "@/lib/explore/workflow-session";
import type { WorkflowDraftEntry } from "@/lib/explore/workflow-draft-lifecycle";

import { useBackgroundScheduleAvailability } from "./use-background-schedule-availability";
const PendingExploreSchedulePanel = dynamic(
  () => import("./pending-schedule-panel").then((mod) => mod.PendingExploreSchedulePanel),
);
const HookWorkflowComposer = dynamic(
  () => import("@/components/explore/hook-workflow-composer").then((mod) => mod.HookWorkflowComposer),
);
const WorkflowCompositionPanel = dynamic(
  () => import("@/components/explore/workflow-composition-panel").then((mod) => mod.WorkflowCompositionPanel),
);
import { compactTimelineBlocksForDraft } from "./workflow-block-strip";
const WorkflowBlockStrip = dynamic(
  () => import("./workflow-block-strip").then((mod) => mod.WorkflowBlockStrip),
);
const WorkflowImageOverlaysPanel = dynamic(
  () => import("./workflow-image-overlays-panel").then((mod) => mod.WorkflowImageOverlaysPanel),
);
import { useWorkflowExtraAssets } from "./use-workflow-extra-assets";
import { HOOK_BACKGROUND_AUDIO_SOURCES } from "@/components/explore/workflow-background-audio-picker";
import type { WorkflowSection } from "@/components/explore/workflow-creation-panel";
const WorkflowEditWorkspace = dynamic(
  () => import("@/components/explore/workflow-edit-workspace").then((mod) => mod.WorkflowEditWorkspace),
);
const WorkflowScheduleWorkspace = dynamic(
  () => import("@/components/explore/workflow-edit-workspace").then((mod) => mod.WorkflowScheduleWorkspace),
);
const WorkflowSchedulingPanel = dynamic(
  () => import("@/components/explore/workflow-scheduling-panel").then((mod) => mod.WorkflowSchedulingPanel),
);
const WorkflowConnectedAccounts = dynamic(
  () => import("@/components/explore/workflow-connected-accounts").then((mod) => mod.WorkflowConnectedAccounts),
);

let editChunksPrefetched = false;
let scheduleChunksPrefetched = false;

// UGC-UI-20261209-TH-EDIT-TAB-AND-MORE: desktop (≥1024px) Talking Head shows Step 2 as a right-panel tab.
const DESKTOP_VIEWPORT_QUERY = "(min-width: 1024px)";
function subscribeDesktopViewport(onChange: () => void) {
  const media = window.matchMedia(DESKTOP_VIEWPORT_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
const readDesktopViewport = () => window.matchMedia(DESKTOP_VIEWPORT_QUERY).matches;
const readServerDesktopViewport = () => false;

function prefetchEditStepChunks() {
  if (editChunksPrefetched) return;
  editChunksPrefetched = true;
  void import("@/components/explore/workflow-edit-workspace").catch(() => { editChunksPrefetched = false; });
  void import("@/components/explore/workflow-composition-panel").catch(() => undefined);
  void import("@/components/explore/workflow-image-overlays-panel").catch(() => undefined);
  void import("./workflow-block-strip").catch(() => undefined);
}

function prefetchScheduleStepChunks() {
  if (scheduleChunksPrefetched) return;
  scheduleChunksPrefetched = true;
  void import("@/components/explore/workflow-scheduling-panel").catch(() => { scheduleChunksPrefetched = false; });
  void import("@/components/explore/workflow-connected-accounts").catch(() => undefined);
  void import("./pending-schedule-panel").catch(() => undefined);
  void import("@/components/explore/workflow-edit-workspace").catch(() => undefined);
}
import { resolveWorkflowScheduleDraft, selectWorkflowAccount, workflowAccountSelectionError, workflowSelectedAccountIds, workflowSelectedPlatforms } from "@/lib/explore/workflow-scheduling-draft";
const TalkingHeadResultReview = dynamic(
  () => import("@/components/explore/talking-head-result-review").then((mod) => mod.TalkingHeadResultReview),
);
import { useWorkflowSourceVideo } from "@/components/explore/use-workflow-source-video";
import { WorkflowVideoSourceSection } from "@/components/explore/workflow-video-source-section";
import { WorkflowClipSourceActions } from "@/components/explore/workflow-clip-source-actions";
const WorkflowVideoAssetPicker = dynamic(
  () => import("@/components/explore/workflow-video-asset-picker").then((mod) => mod.WorkflowVideoAssetPicker),
);
import { useLocalWorkflowMedia } from "@/components/explore/use-local-workflow-media";
import { useLocalWorkflowImages } from "@/components/explore/use-local-workflow-images";
import { getVideoReferencePolicy } from "@/lib/ai-studio/video-reference-policy";
import { WorkflowAccountBoundary, WorkflowGenerationBoundary } from "@/components/explore/workflow-generation-boundary";
import { WorkflowFinishingBoundary } from "@/components/explore/workflow-finishing-boundary";
import { TalkingHeadClipEditing } from "@/components/explore/talking-head-clip-editing";
import { TalkingHeadScheduleActions, TalkingHeadScheduleSummary } from "@/components/explore/talking-head-schedule-review";
import scheduleReview from "@/components/explore/workflow-schedule-review.module.css";
import studio from "@/components/explore/workflow-studio.module.css";
import creation from "@/components/explore/workflow-creation.module.css";
import { cn } from "@/lib/utils";
import type { AIStudioVideoModel } from "@/lib/ai-studio/generation-settings";
import type { ExploreBackgroundPlayback } from "@/worker/src/lib/explore-background-audio";
import type { DemoFraming, ExploreImageOverlay, ExploreTimelineBlock } from "@/worker/src/lib/explore-finishing-contract";

function SourceAndResultSync({
  sourceId,
  resultsCount,
  onNewSource,
  onResultsReady,
}: {
  sourceId: string | null;
  resultsCount: number;
  onNewSource: () => void;
  onResultsReady: () => void;
}) {
  const prevSourceIdRef = useRef<string | null>(sourceId);
  const prevResultsCountRef = useRef<number>(resultsCount);
  const callbacksRef = useRef({ onNewSource, onResultsReady });
  useEffect(() => {
    callbacksRef.current = { onNewSource, onResultsReady };
  });
  useEffect(() => {
    if (sourceId && sourceId !== prevSourceIdRef.current) {
      callbacksRef.current.onNewSource();
    }
    prevSourceIdRef.current = sourceId;
  }, [sourceId]);
  useEffect(() => {
    if (resultsCount > prevResultsCountRef.current) {
      callbacksRef.current.onResultsReady();
    }
    prevResultsCountRef.current = resultsCount;
  }, [resultsCount]);
  return null;
}

export function HookWorkflowPreview({ initialDuration = 5, initialModel, generationEnabled = false, demoFramingEnabled = false, startingFrameEnabled = false, draftEntry, previewReferences, workflowVariant = "talking_head" }: { initialDuration?: number; initialModel?: AIStudioVideoModel; generationEnabled?: boolean; demoFramingEnabled?: boolean; startingFrameEnabled?: boolean; draftEntry?: WorkflowDraftEntry; previewReferences?: TalkingHeadReference[]; workflowVariant?: "talking_head" | "cutout" }) {
  return <WorkflowAccountBoundary enabled={generationEnabled}>{(ownerId) => <HookWorkflowLayout key={`${workflowVariant}:${ownerId ?? "preview"}:${draftEntry?.id ?? "legacy"}`} workflowVariant={workflowVariant} ownerId={ownerId} initialDuration={initialDuration} initialModel={initialModel} generationEnabled={generationEnabled} demoFramingEnabled={demoFramingEnabled} startingFrameEnabled={startingFrameEnabled} draftEntry={draftEntry} previewReferences={previewReferences} />}</WorkflowAccountBoundary>;
}

function HookWorkflowLayout({ initialDuration, initialModel, generationEnabled, ownerId, demoFramingEnabled, startingFrameEnabled, draftEntry, previewReferences, workflowVariant }: { initialDuration: number; initialModel?: AIStudioVideoModel; generationEnabled: boolean; ownerId: string | null; demoFramingEnabled: boolean; startingFrameEnabled: boolean; draftEntry?: WorkflowDraftEntry; previewReferences?: TalkingHeadReference[]; workflowVariant: "talking_head" | "cutout" }) {
  const isCutoutWorkflow = workflowVariant === "cutout";
  const workflowTitle = isCutoutWorkflow ? "Cutout explainer" : "Talking Head + Demo";
  const recovery = useWorkflowSession({ ownerId, enabled: generationEnabled, defaults: createWorkflowGenerationSettings(initialDuration, isCutoutWorkflow ? "magi_2" : initialModel), draftEntry, scope: isCutoutWorkflow ? "cutout" : "hook" });
  if (generationEnabled && !ownerId) return <section className="p-6" role="status">Sign in to open your saved {workflowTitle} workflow.</section>;
  if (!recovery.loaded) return <section className="p-6" role="status">Restoring your saved {workflowTitle} workflow…</section>;
  if (recovery.error) return <section className="space-y-3 p-6"><p role="alert">{recovery.error}</p><Button type="button" variant="outline" onClick={recovery.retry}>Retry recovery</Button><Button type="button" variant="ghost" onClick={recovery.reset}>Reset saved workflow</Button><p className="text-xs text-muted">Accepted generation, video preparation and scheduling requests are kept.</p></section>;
  return <RestoredHookWorkflowLayout key={recovery.recoveryRevision} workflowVariant={workflowVariant} generationEnabled={generationEnabled} ownerId={ownerId} demoFramingEnabled={demoFramingEnabled} startingFrameEnabled={startingFrameEnabled} recovery={recovery} draftId={draftEntry?.id} previewReferences={previewReferences} />;
}

function RestoredHookWorkflowLayout({ workflowVariant, generationEnabled, ownerId, demoFramingEnabled, startingFrameEnabled, recovery, draftId, previewReferences }: { workflowVariant: "talking_head" | "cutout"; generationEnabled: boolean; ownerId: string | null; demoFramingEnabled: boolean; startingFrameEnabled: boolean; recovery: ReturnType<typeof useWorkflowSession>; draftId?: string; previewReferences?: TalkingHeadReference[] }) {
  const isCutoutWorkflow = workflowVariant === "cutout";
  const workflowTitle = isCutoutWorkflow ? "Cutout explainer" : "Talking Head + Demo";
  const { acceptAsset, update: updateSession, clearMedia, clearProblem, markPending } = recovery;
  const searchParams = useSearchParams();
  const requestedSection = searchParams.get("section");
  const initialSection: WorkflowSection = requestedSection === "create" || requestedSection === "edit" || requestedSection === "schedule" ? requestedSection : recovery.session.section;
  const [section, setSection] = useState<WorkflowSection>(initialSection);
  const initialHasSource = Boolean(
    recovery.assets.source ||
      recovery.session.sourceAssetId ||
      recovery.session.generatedAssetId,
  );
  const [stepState, setStepState] = useState<{
    create: boolean;
    edit: boolean;
    schedule: boolean;
    editMounted: boolean;
    scheduleMounted: boolean;
  }>(() => {
    const initEdit = initialSection === "edit";
    const initSchedule = initialSection === "schedule";
    return {
      create: initialSection === "create",
      edit: initEdit,
      schedule: initSchedule,
      editMounted: initEdit || initialHasSource || Boolean(recovery.assets.demo || recovery.session.demoAssetId),
      scheduleMounted:
        initSchedule ||
        Boolean(recovery.session.scheduleDraft.connectionId || recovery.session.scheduleDraft.date),
    };
  });
  const [talkingHeadStageScene, setTalkingHeadStageScene] = useState<"hook" | "demo">("hook");
  const stepOpen = { create: stepState.create, edit: stepState.edit, schedule: stepState.schedule };
  const editStepMounted = stepState.editMounted;
  const scheduleStepMounted = stepState.scheduleMounted;
  const setStepOpen = useCallback(
    (updater: React.SetStateAction<{ create: boolean; edit: boolean; schedule: boolean }>) => {
      setStepState((prev) => {
        const current = { create: prev.create, edit: prev.edit, schedule: prev.schedule };
        const next = typeof updater === "function" ? updater(current) : updater;
        return {
          ...prev,
          ...next,
          editMounted: prev.editMounted || next.edit,
          scheduleMounted: prev.scheduleMounted || next.schedule,
        };
      });
    },
    [],
  );
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      prefetchEditStepChunks();
      prefetchScheduleStepChunks();
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 1500 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(warm, 900);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const initialHasVideoView = Boolean(
    recovery.session.sourceAssetId ||
      recovery.session.generatedAssetId ||
      recovery.session.demoAssetId ||
      searchParams.get("hookJob"),
  );
  const [railTab, setRailTab] = useState<ExploreLibraryTabId>(initialHasVideoView ? "results" : "viral");
  const isDesktopViewport = useSyncExternalStore(subscribeDesktopViewport, readDesktopViewport, readServerDesktopViewport);
  // UGC-UI-20261210-OLD-LAYOUT-STILL-ON-CUTOUT: Cutout uses the same desktop "Edit and schedule" tab as Talking Head.
  const deskEditTab = isDesktopViewport;
  const [editPaneSlot, setEditPaneSlot] = useState<HTMLDivElement | null>(null);
  const [scheduleDraft, setLocalScheduleDraft] = useState(recovery.session.scheduleDraft);
  const scheduleAccountError = workflowAccountSelectionError(scheduleDraft);
  const scheduleDraftRef = useRef(scheduleDraft);
  const timezone = useAccountTimeZone();
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [assetTargetState, setAssetTargetState] = useState<{
    target: "opening" | "demo" | "avatar_bg" | null;
    mounted: boolean;
  }>({ target: null, mounted: false });
  const assetTarget = assetTargetState.target;
  const assetPickerMounted = assetTargetState.mounted;
  const setAssetTarget = useCallback((next: "opening" | "demo" | "avatar_bg" | null) => {
    setAssetTargetState((prev) => ({ target: next, mounted: prev.mounted || next !== null }));
  }, []);
  const [historyPickerMounted, setHistoryPickerMounted] = useState(false);
  const [replacementError, setReplacementError] = useState<string | null>(null);
  const [openingReplacementPending, setOpeningReplacementPending] = useState(false);
  const capability = useBackgroundScheduleAvailability(
    ownerId,
    generationEnabled && (editStepMounted || scheduleStepMounted || stepOpen.edit || stepOpen.schedule || section === "edit" || section === "schedule"),
  );
  const backgroundScheduling = capability.data === true;
  const rememberSource = useCallback((asset: MediaAsset | null, _preview: unknown, mode: "upload" | "assets") => {
    if (asset) {
      acceptAsset("source", asset, mode);
    }
  }, [acceptAsset]);
  const selection = useWorkflowSourceVideo({ enabled: generationEnabled, ownerId, initialMode: recovery.session.sourceMode, onSelected: rememberSource });
  const initialSource = useRef(recovery.assets.source);
  const restoreSelection = useRef(() => selection.restoreOwned(initialSource.current, recovery.session.sourceMode));
  useEffect(() => { restoreSelection.current(); }, []); // Owner/recovery changes remount this verified session.
  const [audioMode, setAudioMode] = useState<"voice" | "recording">("voice");
  const [instructions, setLocalInstructions] = useState(recovery.session.instructions);
  const [autoReferenceId, setAutoReferenceId] = useState<string | null>(recovery.session.talkingHeadAutoReferenceId ?? null);
  const [autoSound, setAutoSound] = useState<boolean>(recovery.session.talkingHeadAutoSound ?? true);
  const [autoDeliveryStyle, setAutoDeliveryStyle] = useState<string>(recovery.session.talkingHeadDeliveryStyle ?? "");
  const [avatarMode, setAvatarMode] = useState<TalkingHeadAvatarMode>(
    isCutoutWorkflow ? "cutout" : recovery.session.talkingHeadAvatarMode ?? "full",
  );
  const activeAvatarMode: TalkingHeadAvatarMode = isCutoutWorkflow ? "cutout" : avatarMode;
  const [voiceId, setVoiceId] = useState<string>(recovery.session.talkingHeadVoiceId ?? "");
  const [cutoutLayout, setCutoutLayout] = useState<CutoutAvatarLayout>(
    isCutoutWorkflow
      ? recovery.session.talkingHeadCutoutLayout ?? "bottom_right_fixed"
      : recovery.session.talkingHeadCutoutLayout ?? "center_to_bottom_left",
  );
  const [cutoutOutline, setCutoutOutline] = useState<boolean>(
    recovery.session.talkingHeadCutoutOutline ?? false,
  );
  const [cutoutStyle, setCutoutStyle] = useState<CutoutStyle>(
    recovery.session.talkingHeadCutoutStyle ?? "talking",
  );
  const [reactionMotionPrompt, setReactionMotionPrompt] = useState<string>(
    recovery.session.talkingHeadReactionMotionPrompt ?? "",
  );
  const [reactionDurationSeconds, setReactionDurationSeconds] = useState<number>(
    recovery.session.talkingHeadReactionDurationSeconds ?? 2.5,
  );
  const [cutoutEndsAtSplit, setCutoutEndsAtSplit] = useState<boolean>(
    recovery.session.talkingHeadCutoutEndsAtSplit ?? true,
  );
  const [usePairedAudio, setUsePairedAudio] = useState<boolean>(
    recovery.session.talkingHeadUsePairedAudio ?? true,
  );
  const [textOverlayBeats, setTextOverlayBeats] = useState<CutoutTextOverlayBeat[]>(
    recovery.session.talkingHeadTextOverlayBeats ?? [],
  );
  const [targetDuration, setTargetDuration] = useState<CutoutTargetDuration | null>(
    recovery.session.talkingHeadTargetDuration ?? null,
  );
  const [demoDuration, setDemoDuration] = useState<TalkingHeadDemoDuration | null>(
    recovery.session.talkingHeadDemoDuration ?? null,
  );
  const [demoAudioMode, setDemoAudioMode] = useState<TalkingHeadDemoAudioMode>(
    recovery.session.talkingHeadDemoAudioMode ?? "voiceover",
  );
  const [sourceAudioMode, setSourceAudioMode] = useState<TalkingHeadSourceAudioMode>(
    isCutoutWorkflow ? "custom_script" : recovery.session.talkingHeadSourceAudioMode ?? "custom_script",
  );
  const [demoNotes, setDemoNotes] = useState<string>(
    recovery.session.talkingHeadDemoNotes ?? "",
  );
  const [voiceSpeedOverride, setVoiceSpeedOverride] = useState<number | undefined>(
    recovery.session.talkingHeadVoiceSpeed,
  );
  const [sceneSetting, setSceneSetting] = useState<TalkingHeadSceneSetting>(
    recovery.session.talkingHeadSceneSetting ?? "influencer_photo",
  );
  const [burnCaptions, setBurnCaptions] = useState<boolean>(
    isCutoutWorkflow
      ? recovery.session.talkingHeadBurnCaptions ?? true
      : recovery.session.talkingHeadBurnCaptions ?? false,
  );
  const [captionStyle, setCaptionStyle] = useState<AvatarCaptionStyle>(
    recovery.session.talkingHeadCaptionStyle ?? DEFAULT_AVATAR_CAPTION_STYLE,
  );
  const [avatarBackgroundError, setAvatarBackgroundError] = useState<string | null>(null);
  const [demoScript, setDemoScript] = useState<string>(recovery.session.talkingHeadDemoScript ?? "");
  const [outroScript, setOutroScript] = useState<string>(recovery.session.talkingHeadOutroScript ?? "");
  const [scriptVariants, setScriptVariants] = useState<TalkingHeadScriptVariant[]>(() =>
    (recovery.session.talkingHeadScriptVariants ?? []).map((item, idx) => ({
      id: `v${idx + 1}-restored`,
      ...item,
    })),
  );
  const [activeVariantIndex, setActiveVariantIndex] = useState<number>(() => {
    const count = recovery.session.talkingHeadScriptVariants?.length ?? 0;
    const saved = recovery.session.talkingHeadActiveVariantIndex ?? 0;
    return count > 0 ? Math.max(0, Math.min(count - 1, saved)) : 0;
  });
  const [generateAllVariants, setGenerateAllVariants] = useState<boolean>(
    recovery.session.talkingHeadGenerateAllVariants ?? true,
  );
  const toSessionVariants = useCallback(
    (variants: TalkingHeadScriptVariant[]): WorkflowSession["talkingHeadScriptVariants"] =>
      variants.length > 0
        ? variants.slice(0, 4).map((item) => ({
            label: item.label.slice(0, 80),
            angle: item.angle.slice(0, 160),
            hookScript: item.hookScript.slice(0, 3000),
            ...(item.demoScript !== undefined ? { demoScript: item.demoScript.slice(0, 3000) } : {}),
            ...(item.outroScript !== undefined ? { outroScript: item.outroScript.slice(0, 3000) } : {}),
            ...(item.deliveryStyle !== undefined ? { deliveryStyle: item.deliveryStyle.slice(0, 240) } : {}),
            ...(item.beatLines?.length
              ? { beatLines: item.beatLines.slice(0, 18).map((line) => line.slice(0, 300)) }
              : {}),
          }))
        : undefined,
    [],
  );
  const patchSessionActiveVariant = useCallback(
    (
      previous: WorkflowSession,
      patcher: (
        variant: NonNullable<WorkflowSession["talkingHeadScriptVariants"]>[number],
      ) => NonNullable<WorkflowSession["talkingHeadScriptVariants"]>[number],
    ): WorkflowSession => {
      const baseVariants =
        previous.talkingHeadScriptVariants && previous.talkingHeadScriptVariants.length > 1
          ? previous.talkingHeadScriptVariants
          : toSessionVariants(scriptVariants);
      if (!baseVariants || baseVariants.length <= 1) return previous;
      return {
        ...previous,
        talkingHeadScriptVariants: baseVariants.map((item, idx) =>
          idx === activeVariantIndex ? patcher(item) : item,
        ),
      };
    },
    [activeVariantIndex, scriptVariants, toSessionVariants],
  );
  const toSessionBackgroundMedia = useCallback(
    (items: TalkingHeadAvatarBackgroundSource[]): WorkflowSessionBackgroundMediaItem[] | undefined => {
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
      const cleanText = (value: string, maxLen: number) =>
        value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu, "").slice(0, maxLen);
      const durable: WorkflowSessionBackgroundMediaItem[] = [];
      for (const item of items) {
        if (durable.length >= 18) break;
        if (!item.assetId || item.file || !uuidPattern.test(item.assetId)) continue;
        const url = cleanText(item.url.trim(), 2048);
        if (!(url.startsWith("https://") || (url.startsWith("/") && !url.startsWith("//")))) continue;
        const isVideo = item.kind === "video";
        const validDuration =
          typeof item.durationSeconds === "number" &&
          Number.isFinite(item.durationSeconds) &&
          item.durationSeconds > 0 &&
          item.durationSeconds <= 60
            ? item.durationSeconds
            : undefined;
        const validStart =
          isVideo &&
          typeof item.trimStartSec === "number" &&
          Number.isFinite(item.trimStartSec) &&
          item.trimStartSec >= 0 &&
          item.trimStartSec <= 60
            ? item.trimStartSec
            : undefined;
        const validEnd =
          isVideo &&
          typeof item.trimEndSec === "number" &&
          Number.isFinite(item.trimEndSec) &&
          item.trimEndSec > 0 &&
          item.trimEndSec <= 60.1
            ? item.trimEndSec
            : undefined;
        const keepTrim =
          validStart !== undefined && validEnd !== undefined
            ? validEnd > validStart
            : true;
        const validPlaybackSpeed =
          isVideo && (item.playbackSpeed === 1.25 || item.playbackSpeed === 1.5 || item.playbackSpeed === 2)
            ? item.playbackSpeed
            : undefined;
        const cleanedId = item.id ? cleanText(item.id, 128) : "";
        durable.push({
          ...(cleanedId ? { id: cleanedId } : {}),
          assetId: item.assetId.toLowerCase(),
          url,
          kind: item.kind,
          name: cleanText(item.name, 260),
          ...(validDuration !== undefined ? { durationSeconds: validDuration } : {}),
          ...(keepTrim && validStart !== undefined ? { trimStartSec: validStart } : {}),
          ...(keepTrim && validEnd !== undefined ? { trimEndSec: validEnd } : {}),
          ...(validPlaybackSpeed !== undefined ? { playbackSpeed: validPlaybackSpeed } : {}),
          ...(typeof item.scriptLine === "string"
            ? { scriptLine: cleanText(item.scriptLine, 300) }
            : {}),
        });
      }
      return durable.length > 0 ? durable : undefined;
    },
    [],
  );
  const applySessionBackgroundMedia = useCallback(
    (previous: WorkflowSession, items: TalkingHeadAvatarBackgroundSource[]): WorkflowSession => {
      const serialized = toSessionBackgroundMedia(items);
      if (serialized) {
        return { ...previous, talkingHeadBackgroundMedia: serialized };
      }
      if (!("talkingHeadBackgroundMedia" in previous)) return previous;
      const copy = { ...previous };
      delete copy.talkingHeadBackgroundMedia;
      return copy;
    },
    [toSessionBackgroundMedia],
  );
  const [timelineBlocks, setLocalTimelineBlocks] = useState<ExploreTimelineBlock[] | undefined>(recovery.session.timelineBlocks);
  const [imageOverlays, setLocalImageOverlays] = useState<ExploreImageOverlay[]>(recovery.session.imageOverlays ?? []);
  const imageOverlaysRef = useRef(imageOverlays);
  useEffect(() => { imageOverlaysRef.current = imageOverlays; }, [imageOverlays]);
  const [selectedOverlayIndex, setSelectedOverlayIndex] = useState(0);
  const [previewTimeMs, setPreviewTimeMs] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ timeMs: number; token: number } | null>(null);
  const seekTokenRef = useRef(0);
  const requestPreviewSeek = useCallback((timeMs: number) => {
    setPreviewTimeMs(timeMs);
    setSeekRequest({ timeMs, token: ++seekTokenRef.current });
  }, []);
  const changeTimelineBlocks = useCallback((next: ExploreTimelineBlock[] | undefined) => {
    const normalized = next?.length ? next : undefined;
    setLocalTimelineBlocks(normalized);
    updateSession(previous => {
      const copy = { ...previous };
      if (normalized) copy.timelineBlocks = normalized;
      else delete copy.timelineBlocks;
      return copy;
    });
  }, [updateSession]);
  const changeImageOverlays = useCallback((next: ExploreImageOverlay[]) => {
    setLocalImageOverlays(next);
    updateSession(previous => {
      const copy = { ...previous };
      if (next.length) copy.imageOverlays = next;
      else delete copy.imageOverlays;
      return copy;
    });
  }, [updateSession]);
  const handleImageOverlayMove = useCallback((index: number, x: number, y: number) => {
    const next = imageOverlaysRef.current.map((item, idx) => (idx === index ? { ...item, x, y } : item));
    changeImageOverlays(next);
  }, [changeImageOverlays]);
  const extraAssets = useWorkflowExtraAssets({ ownerId, enabled: generationEnabled, blocks: timelineBlocks, imageOverlays });
  const [fromScratchMode, setFromScratchMode] = useState<boolean>(
    isCutoutWorkflow
      ? !recovery.session.talkingHeadAutoReferenceId
      : recovery.session.talkingHeadFromScratch === true ||
          (!recovery.session.talkingHeadAutoReferenceId && recovery.session.talkingHeadAvatarMode === "cutout"),
  );
  const [avatarBackgroundMedia, setAvatarBackgroundMedia] = useState<TalkingHeadAvatarBackgroundSource[]>(() =>
    (recovery.session.talkingHeadBackgroundMedia ?? []).map((item, idx) => ({
      id: item.id || `${item.assetId}-${idx}`,
      assetId: item.assetId,
      url: item.url,
      kind: item.kind,
      name: item.name,
      ...(typeof item.durationSeconds === "number" ? { durationSeconds: item.durationSeconds } : {}),
      ...(typeof item.trimStartSec === "number" ? { trimStartSec: item.trimStartSec } : {}),
      ...(typeof item.trimEndSec === "number" ? { trimEndSec: item.trimEndSec } : {}),
      ...(item.playbackSpeed === 1.25 || item.playbackSpeed === 1.5 || item.playbackSpeed === 2
        ? { playbackSpeed: item.playbackSpeed }
        : {}),
      ...(typeof item.scriptLine === "string" ? { scriptLine: item.scriptLine } : {}),
    })),
  );
  const avatarBgUrlsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const urls = avatarBgUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);
  const [scriptMode, setScriptMode] = useState(recovery.session.talkingHeadScriptMode === true);
  const [scriptReviewed, setScriptReviewed] = useState(recovery.session.talkingHeadScriptReviewed === true);
  const [generationSettings, setGenerationSettings] = useState(recovery.session.generationSettings);
  const changeGenerationSettings = useCallback((patch: Partial<WorkflowGenerationSettings>) => {
    const clearsVariants =
      patch.model !== undefined &&
      patch.model !== "heygen_avatar_6" &&
      patch.model !== "magi_2" &&
      scriptVariants.length > 0;
    const nextGenerateAll =
      clearsVariants
        ? false
        : patch.quantity !== undefined && scriptVariants.length > 1
          ? patch.quantity === scriptVariants.length
          : undefined;
    setGenerationSettings(previous => normalizeWorkflowGenerationSettings({ ...previous, ...patch }));
    updateSession(previous => {
      const next: WorkflowSession = {
        ...previous,
        generationSettings: normalizeWorkflowGenerationSettings({ ...previous.generationSettings, ...patch }),
      };
      if (clearsVariants) {
        delete next.talkingHeadScriptVariants;
        delete next.talkingHeadActiveVariantIndex;
        next.talkingHeadGenerateAllVariants = false;
      } else if (nextGenerateAll !== undefined) {
        next.talkingHeadGenerateAllVariants = nextGenerateAll;
      }
      return next;
    });
    if (clearsVariants) {
      setScriptVariants([]);
      setActiveVariantIndex(0);
      setGenerateAllVariants(false);
      return;
    }
    if (patch.quantity !== undefined) {
      setGenerateAllVariants((current) =>
        scriptVariants.length > 1 && patch.quantity === scriptVariants.length ? true : patch.quantity !== scriptVariants.length ? false : current,
      );
    }
  }, [updateSession, scriptVariants.length]);
  const generation = { settings: generationSettings, dirty: false, changeSettings: changeGenerationSettings };
  const references = useTalkingHeadReference({ ownerId, enabled: generationEnabled, session: recovery.session, updateSession, settings: generation.settings, onSettingsChange: generation.changeSettings });
  const videoReference = references.videoReference;
  const frameSelection = useHookComposerSelection(ownerId, generationEnabled && startingFrameEnabled, `talking_head:${draftId ?? "legacy"}`);
  const startingFrame = startingFrameEnabled ? frameSelection.frame : null;
  const scriptSource = startingFrame ? startingFrame.jobId ? `${startingFrame.referenceId}:${startingFrame.sourceSha256}` : `upload:${startingFrame.assetId}` : undefined;
  const scriptMatchesSource = scriptSource !== undefined && recovery.session.talkingHeadScriptSource === scriptSource;
  const remixedDirections = recovery.session.talkingHeadRemixDirections;
  const frameDirections = startingFrame && remixedDirections && remixedDirections.frameAssetId === startingFrame.assetId ? remixedDirections.text : startingFrame?.motionInstructions;
  const [preparation, setPreparation] = useState<{ reference: TalkingHeadReference; draftId: string; script?: string; reviewed?: boolean; directions?: string; duration?: number; initialSection?: "frame" | "script" } | null>(null);
  const preparationModel = isHookStartingFrameVideoModel(generation.settings.model) ? generation.settings.model : "google_omni";
  const preparationDurations = hookStartingFrameVideoDurations(preparationModel);
  const preparationDuration = preparation && hasTalkingHeadRemixDurationLimit(preparation.reference.id)
    ? preparationDurations.filter(seconds => seconds <= generation.settings.duration && seconds <= TALKING_HEAD_REMIX_MAX_SECONDS).at(-1) ?? preparationDurations[0]
    : undefined;
  const preparationReferenceId = preparation?.reference.id, preparationDraftId = preparation?.draftId;
  const onPreparationScriptChange = useCallback((text: string | undefined, reviewed: boolean, directions?: string, duration?: number) => {
    setPreparation(current => current && current.reference.id === preparationReferenceId && current.draftId === preparationDraftId && (current.script !== text || current.reviewed !== reviewed || current.directions !== directions || current.duration !== duration) ? { ...current, script: text, reviewed, directions, duration } : current);
  }, [preparationReferenceId, preparationDraftId, setPreparation]);
  const activeTalkingReference = references.query.data?.find(item => item.id === (startingFrame?.referenceId ?? references.selectedId) && !item.mediaLocked);
  const promptInvitation = activeTalkingReference && activeTalkingReference.durationSeconds > 4 && startingFrameEnabled ? {
    referenceId: activeTalkingReference.id,
    onOpen: () => {
      const id = activeTalkingReference.id;
      const preparationDraftId = startingFrame?.referenceId === id ? startingFrame.draftId : draftId ?? preparationDrafts.current.get(id) ?? crypto.randomUUID();
      preparationDrafts.current.set(id, preparationDraftId);
      setPreparation({ reference: activeTalkingReference, draftId: preparationDraftId, initialSection: "script" });
    },
  } : undefined;
  const [facePhotoSelection, setFacePhotoSelection] = useState<{ key: string | null; photos: AIStudioReferenceMedia[] }>({ key: null, photos: [] });
  const photoKey = startingFrame ? startingFramePhotoKey(startingFrame) : null;
  const facePhotos = photoKey && facePhotoSelection.key === photoKey ? facePhotoSelection.photos : [];
  const framePhotos = useStartingFramePhotos(startingFrame ?? undefined, generation.settings.model, Boolean(generationEnabled && ownerId), photos => {
    setFacePhotoSelection({ key: photoKey, photos });
  });
  const activeFacePhotos = facePhotos;
  const [facePending, setFacePending] = useState(false);
  const [faceError, setFaceError] = useState<string | null>(null);
  const [scheduleActionsTarget, setScheduleActionsTarget] = useState<HTMLDivElement | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const preparationDrafts = useRef(new Map<string, string>());
  const [createView, setCreateView] = useState<"references" | "videos">(() => recovery.session.sourceAssetId || recovery.session.generatedAssetId || recovery.session.demoAssetId || searchParams.get("hookJob") ? "videos" : "references");
  const [showGenerationResults, setShowGenerationResults] = useState(Boolean(searchParams.get("hookJob") && !recovery.session.generatedAssetId));
  const overviewActive = section === "edit" || stepOpen.edit || (section === "create" && createView === "videos" && !showGenerationResults);
  const hookAudio = useLocalWorkflowMedia("audio");
  const talkingHeadReferenceItems = previewReferences ?? references.query.data ?? [];
  const galleryReferenceItems = isCutoutWorkflow
    ? talkingHeadReferenceItems.filter((item) => item.workflowRecipe === "cutout_avatar")
    : talkingHeadReferenceItems.filter((item) => item.workflowRecipe !== "cutout_avatar");
  const matchedAutoReference = !startingFrame && autoReferenceId ? talkingHeadReferenceItems.find(item => item.id === autoReferenceId) ?? null : null;
  const autoReferenceLocked = Boolean(
    matchedAutoReference?.mediaLocked ||
      (isCutoutWorkflow &&
        Boolean(autoReferenceId) &&
        !matchedAutoReference &&
        !previewReferences &&
        !references.query.isPending &&
        references.cutoutLocked),
  );
  const autoReference = autoReferenceLocked ? null : matchedAutoReference;
  const autoReferencePending = Boolean(!startingFrame && autoReferenceId && !autoReference && !autoReferenceLocked && !previewReferences && references.query.isPending);
  const referenceKindLabel = isCutoutWorkflow ? "Cutout" : "Talking Head";
  const autoReferenceError = !startingFrame && autoReferenceId && !autoReference && (autoReferenceLocked || previewReferences || !references.query.isPending)
    ? autoReferenceLocked
      ? "Upgrade to a paid plan to use Cutout reference templates."
      : !previewReferences && references.query.isError
        ? `Could not restore your selected ${referenceKindLabel} reference. Retry or clear it before generating.`
        : `Your saved ${referenceKindLabel} reference is no longer available. Choose another reference.`
    : null;
  const autoReferenceAspectRatio: "9:16" | "16:9" =
    autoReference?.slides[0] && autoReference.slides[0].width > autoReference.slides[0].height
      ? "16:9"
      : "9:16";
  const creator = useLocalWorkflowImages(
    (autoReferenceId || fromScratchMode) && !startingFrame
      ? TALKING_HEAD_AUTO_MAX_PHOTOS
      : getVideoReferencePolicy(generation.settings.model).maxImages,
  );
  const userEditedCreatorRef = useRef(false);
  const recentInfluencer = useRecentInfluencerPhotos(
    ownerId,
    Boolean(generationEnabled && (autoReference || fromScratchMode) && !startingFrame),
    creator.assets.length > 0,
    (photos) => {
      creator.restoreOwnedAssets?.(photos.map((photo) => photo.asset));
    },
  );
  const rememberRecentInfluencer = recentInfluencer.remember;
  useEffect(() => {
    if (!userEditedCreatorRef.current) return;
    const owned = creator.assets
      .filter((asset) => Boolean(asset.assetId))
      .map((asset) => ({ kind: "image" as const, asset: { id: asset.assetId! } as MediaAsset }));
    rememberRecentInfluencer(owned);
  }, [creator.assets, rememberRecentInfluencer]);
  const trackedCreator = {
    ...creator,
    chooseFiles: (files: File[]) => { userEditedCreatorRef.current = true; return creator.chooseFiles(files); },
    chooseSavedImage: creator.chooseSavedImage
      ? (asset: MediaAsset, owner: string) => { userEditedCreatorRef.current = true; return creator.chooseSavedImage!(asset, owner); }
      : undefined,
    chooseInfluencerImage: creator.chooseInfluencerImage
      ? (assetId: string, owner: string) => { userEditedCreatorRef.current = true; return creator.chooseInfluencerImage!(assetId, owner); }
      : undefined,
    chooseLibraryImage: (image: { name: string; url: string }) => { userEditedCreatorRef.current = true; creator.chooseLibraryImage(image); },
    removeImage: (url: string) => { userEditedCreatorRef.current = true; creator.removeImage(url); },
    remove: () => { userEditedCreatorRef.current = true; creator.remove(); },
  };
  function selectAutoTalkingHeadReference(reference: TalkingHeadReference) {
    const sameRef = autoReferenceId === reference.id;
    const previousAvatarMode = activeAvatarMode;
    const recipeMode = recipeToTalkingHeadAvatarMode(reference.workflowRecipe);
    const requiresAvatar6 = Boolean(
      recipeMode && (recipeMode === "cutout" || recipeMode === "talk_demo" || recipeMode === "sandwich"),
    );
    frameSelection.setFrame(null);
    setFacePhotoSelection({ key: null, photos: [] });
    setFaceError(null);
    videoReference.remove();
    setReferenceReview(false);
    videoSelection.setMode("generate");
    setShowGenerationResults(false);
    setFromScratchMode(false);
    setAutoReferenceId(reference.id);
    setAutoSound(true);
    setScriptMode(false);
    setScriptReviewed(false);
    const clearedVariantsOnSwitch = !sameRef && scriptVariants.length > 0;
    const strippedBackgroundMedia =
      !sameRef && avatarBackgroundMedia.some((item) => item.scriptLine !== undefined)
        ? avatarBackgroundMedia.map((item) => {
            const { scriptLine: _staleLine, ...rest } = item;
            void _staleLine;
            return rest;
          })
        : null;
    if (!sameRef) {
      setScriptVariants([]);
      setActiveVariantIndex(0);
      setGenerateAllVariants(true);
      if (strippedBackgroundMedia) {
        setAvatarBackgroundMedia(strippedBackgroundMedia);
      }
    }
    const nextAvatarMode: TalkingHeadAvatarMode = isCutoutWorkflow
      ? "cutout"
      : recipeMode === "sandwich"
        ? "talk_demo"
        : recipeMode ?? (sameRef ? avatarMode : "full");
    setAvatarMode(nextAvatarMode);
    const refBlueprint = reference.script?.blueprint;
    const nextCutoutStyle: CutoutStyle =
      !sameRef && nextAvatarMode === "cutout"
        ? (refBlueprint?.cutoutStyle ?? "talking")
        : cutoutStyle;
    const nextCutoutOutline: boolean =
      !sameRef && nextAvatarMode === "cutout"
        ? false
        : cutoutOutline;
    const nextReactionMotionPrompt =
      !sameRef && nextAvatarMode === "cutout" && nextCutoutStyle === "silent_reaction"
        ? (refBlueprint?.reactionMotionPrompt ?? "")
        : !sameRef && nextAvatarMode === "cutout"
          ? ""
          : reactionMotionPrompt;
    const nextReactionDurationSeconds =
      !sameRef && nextAvatarMode === "cutout" && nextCutoutStyle === "silent_reaction"
        ? (refBlueprint?.reactionDurationSeconds ?? 2.5)
        : !sameRef && nextAvatarMode === "cutout"
          ? 2.5
          : reactionDurationSeconds;
    const nextCutoutEndsAtSplit =
      !sameRef && nextAvatarMode === "cutout" && nextCutoutStyle === "silent_reaction"
        ? (refBlueprint?.cutoutEndsAtSplit ?? true)
        : !sameRef && nextAvatarMode === "cutout"
          ? true
          : cutoutEndsAtSplit;
    const nextUsePairedAudio =
      !sameRef && nextAvatarMode === "cutout" && nextCutoutStyle === "silent_reaction"
        ? Boolean(reference.pairedAudio)
        : !sameRef && nextAvatarMode === "cutout"
          ? false
          : usePairedAudio;
    const nextTextOverlayBeats: CutoutTextOverlayBeat[] =
      !sameRef && nextAvatarMode === "cutout" && nextCutoutStyle === "silent_reaction"
        ? (refBlueprint?.textOverlayBeats ?? [])
        : !sameRef && nextAvatarMode === "cutout"
          ? []
          : textOverlayBeats;
    if (!sameRef && nextAvatarMode === "cutout") {
      setCutoutStyle(nextCutoutStyle);
      if (refBlueprint?.recommendedCutoutLayout) {
        setCutoutLayout(refBlueprint.recommendedCutoutLayout);
      }
      setCutoutOutline(nextCutoutOutline);
      setReactionMotionPrompt(nextReactionMotionPrompt);
      setReactionDurationSeconds(nextReactionDurationSeconds);
      setCutoutEndsAtSplit(nextCutoutEndsAtSplit);
      setUsePairedAudio(nextUsePairedAudio);
      setTextOverlayBeats(nextTextOverlayBeats);
    }
    const rawRefHook = reference.script?.hook?.trim() ?? "";
    const rawRefDemo = reference.script?.demo?.trim() ?? "";
    const mergeCutoutSingleScript =
      !sameRef &&
      nextAvatarMode === "cutout" &&
      nextCutoutStyle !== "silent_reaction" &&
      Boolean(rawRefDemo);
    const nextHookScript = sameRef
      ? instructions
      : nextAvatarMode === "cutout" && nextCutoutStyle === "silent_reaction"
        ? (refBlueprint?.overlayHook ?? refBlueprint?.textOverlayBeats?.[0]?.text ?? "")
        : mergeCutoutSingleScript
          ? [rawRefHook, rawRefDemo].filter(Boolean).join(" ")
          : reference.script?.hook ?? "";
    const nextDemoScript = sameRef
      ? demoScript
      : (nextAvatarMode === "cutout" && nextCutoutStyle === "silent_reaction") || mergeCutoutSingleScript
        ? ""
        : reference.script?.demo ?? "";
    const nextOutroScript = sameRef
      ? outroScript
      : nextAvatarMode === "sandwich"
        ? reference.script?.outro ?? ""
        : "";
    if (!sameRef) {
      setLocalInstructions(nextHookScript);
      setDemoScript(nextDemoScript);
      setOutroScript(nextOutroScript);
    }
    const workflowVideoModels = getWorkflowVideoModels().map((item) => item.value);
    const reapiAutoModels = (["seedance_2_5", "wan_3_0", "kling_4_0"] as const).filter((candidate) =>
      workflowVideoModels.includes(candidate),
    );
    const defaultReapiAutoModel = reapiAutoModels[0] ?? ("heygen_avatar_6" as const);
    const resetStickyAvatar6 =
      generation.settings.model === "heygen_avatar_6" &&
      (previousAvatarMode !== "full" ||
        !autoReference ||
        fromScratchMode ||
        Boolean(reference.silentDemo));
    const longFormTalkingHead =
      nextAvatarMode === "full" && !reference.silentDemo && reference.durationSeconds > 15;
    const nextModel = isCutoutWorkflow
      ? generation.settings.model === "heygen_avatar_6"
        ? ("heygen_avatar_6" as const)
        : ("magi_2" as const)
      : requiresAvatar6 || longFormTalkingHead
        ? ("heygen_avatar_6" as const)
        : isTalkingHeadAutoModel(generation.settings.model) && !resetStickyAvatar6
          ? generation.settings.model
          : defaultReapiAutoModel;
    const nextRatio: "9:16" | "16:9" =
      reference.slides[0] && reference.slides[0].width > reference.slides[0].height
        ? "16:9"
        : "9:16";
    const nextDuration = recommendTalkingHeadAutoDuration(
      nextModel,
      nextHookScript,
      reference.durationSeconds,
      { preferTargetOnOverflow: 15 },
    );
    const nextSettings = normalizeWorkflowGenerationSettings({
      ...generation.settings,
      model: nextModel,
      duration: nextDuration as WorkflowGenerationSettings["duration"],
      ...(clearedVariantsOnSwitch ? { quantity: 1 } : {}),
      resolution: nextModel === "heygen_avatar_6" || nextModel === "magi_2" ? "1080p" : generation.settings.resolution,
      aspectRatio: nextRatio,
    });
    const nextDeliveryStyle = sameRef
      ? autoDeliveryStyle
      : refBlueprint?.deliveryStyle ?? "";
    const nextDemoAudioMode: TalkingHeadDemoAudioMode = sameRef
      ? demoAudioMode
      : talkingHeadModeSupportsOriginalDemoAudio(nextAvatarMode) &&
          refBlueprint?.defaultDemoAudioMode === "original"
        ? "original"
        : "voiceover";
    const nextSourceAudioSpec = !isCutoutWorkflow
      ? resolveTalkingHeadSourceAudioMotionSpec({
          id: reference.id,
          mode: nextAvatarMode,
          durationSeconds: reference.durationSeconds,
          cutMarkers: reference.cutMarkers,
          hasVideoUrl: Boolean(reference.videoUrl),
        })
      : null;
    const nextSourceAudioMode: TalkingHeadSourceAudioMode = sameRef
      ? sourceAudioMode
      : nextSourceAudioSpec?.defaultOriginalSound
        ? "original_sound"
        : "custom_script";
    if (!sameRef) {
      setAutoDeliveryStyle(nextDeliveryStyle);
      setDemoDuration(null);
      setDemoAudioMode(nextDemoAudioMode);
      setSourceAudioMode(nextSourceAudioMode);
      setVoiceSpeedOverride(undefined);
    }
    setGenerationSettings(nextSettings);
    updateSession((previous) => {
      const next: WorkflowSession = {
        ...previous,
        talkingHeadAutoReferenceId: reference.id,
        talkingHeadFromScratch: false,
        talkingHeadAutoSound: true,
        talkingHeadAvatarMode: nextAvatarMode,
        ...(nextAvatarMode === "cutout" && !sameRef && refBlueprint?.recommendedCutoutLayout
          ? { talkingHeadCutoutLayout: refBlueprint.recommendedCutoutLayout }
          : {}),
        ...(nextAvatarMode === "cutout" && !sameRef
          ? {
              talkingHeadCutoutStyle: nextCutoutStyle,
              talkingHeadCutoutOutline: nextCutoutOutline,
              talkingHeadReactionDurationSeconds: nextReactionDurationSeconds,
              talkingHeadCutoutEndsAtSplit: nextCutoutEndsAtSplit,
              talkingHeadUsePairedAudio: nextUsePairedAudio,
              ...(nextReactionMotionPrompt.trim()
                ? { talkingHeadReactionMotionPrompt: nextReactionMotionPrompt.trim() }
                : {}),
              ...(nextTextOverlayBeats.length > 0
                ? { talkingHeadTextOverlayBeats: nextTextOverlayBeats }
                : {}),
            }
          : {}),
        talkingHeadDemoScript: nextDemoScript,
        talkingHeadOutroScript: nextOutroScript,
        ...(nextDemoAudioMode === "original"
          ? { talkingHeadDemoAudioMode: "original" as const }
          : {}),
        ...(nextSourceAudioMode === "original_sound"
          ? { talkingHeadSourceAudioMode: "original_sound" as const }
          : {}),
        talkingHeadDeliveryStyle: nextDeliveryStyle,
        talkingHeadScriptMode: false,
        talkingHeadScriptReviewed: false,
        instructions: nextHookScript,
        generationSettings: nextSettings,
      };
      if (!sameRef) {
        cutoutDraftScriptByStyleRef.current = { talking: "", silent_reaction: "" };
        delete next.talkingHeadScriptVariants;
        delete next.talkingHeadActiveVariantIndex;
        delete next.talkingHeadDemoDuration;
        if (nextDemoAudioMode !== "original") {
          delete next.talkingHeadDemoAudioMode;
        }
        if (nextSourceAudioMode !== "original_sound") {
          delete next.talkingHeadSourceAudioMode;
        }
        delete next.talkingHeadVoiceSpeed;
        if (nextAvatarMode === "cutout" && nextCutoutStyle !== "silent_reaction") {
          delete next.talkingHeadReactionMotionPrompt;
          delete next.talkingHeadTextOverlayBeats;
        }
        next.talkingHeadGenerateAllVariants = true;
      }
      return strippedBackgroundMedia ? applySessionBackgroundMedia(next, strippedBackgroundMedia) : next;
    });
  }
  function clearAutoTalkingHeadReference() {
    cutoutDraftScriptByStyleRef.current = { talking: "", silent_reaction: "" };
    const hadVariants = scriptVariants.length > 0;
    const clearedRef = autoReference;
    const normalizeText = (value?: string | null) => (value ?? "").replace(/\s+/gu, " ").trim();
    const refHook = normalizeText(clearedRef?.script?.hook);
    const refOverlayHook = normalizeText(
      clearedRef?.script?.blueprint?.overlayHook ??
        clearedRef?.script?.blueprint?.textOverlayBeats?.[0]?.text,
    );
    const refDemo = normalizeText(clearedRef?.script?.demo);
    const refOutro = normalizeText(clearedRef?.script?.outro);
    const refMerged = normalizeText(
      [clearedRef?.script?.hook, clearedRef?.script?.demo].filter(Boolean).join(" "),
    );
    const matchesClearedReferenceScript =
      Boolean(clearedRef) &&
      (normalizeText(instructions) === refHook ||
        (Boolean(refOverlayHook) && normalizeText(instructions) === refOverlayHook) ||
        (Boolean(refMerged) && normalizeText(instructions) === refMerged)) &&
      (!normalizeText(demoScript) || normalizeText(demoScript) === refDemo) &&
      (!normalizeText(outroScript) || normalizeText(outroScript) === refOutro);
    setAutoReferenceId(null);
    setFromScratchMode(isCutoutWorkflow);
    setScriptVariants([]);
    setActiveVariantIndex(0);
    setAutoDeliveryStyle("");
    setDemoAudioMode("voiceover");
    setSourceAudioMode("custom_script");
    if (isCutoutWorkflow) {
      setCutoutStyle("talking");
      setCutoutOutline(false);
      setReactionMotionPrompt("");
      setReactionDurationSeconds(2.5);
      setCutoutEndsAtSplit(true);
      setUsePairedAudio(false);
      setTextOverlayBeats([]);
    }
    if (matchesClearedReferenceScript) {
      setLocalInstructions("");
      setDemoScript("");
      setOutroScript("");
    }
    const nextSettings = hadVariants
      ? normalizeWorkflowGenerationSettings({ ...generation.settings, quantity: 1 })
      : null;
    if (nextSettings) setGenerationSettings(nextSettings);
    updateSession((previous) => {
      const next: WorkflowSession = {
        ...previous,
        talkingHeadAutoReferenceId: null,
        talkingHeadFromScratch: isCutoutWorkflow,
        talkingHeadDeliveryStyle: "",
        ...(matchesClearedReferenceScript
          ? {
              instructions: "",
              talkingHeadDemoScript: "",
              talkingHeadOutroScript: "",
            }
          : {}),
        ...(nextSettings ? { generationSettings: nextSettings } : {}),
        ...(isCutoutWorkflow
          ? {
              talkingHeadAvatarMode: "cutout" as const,
              talkingHeadCutoutStyle: "talking" as const,
              talkingHeadCutoutOutline: false,
              talkingHeadReactionDurationSeconds: 2.5,
              talkingHeadCutoutEndsAtSplit: true,
              talkingHeadUsePairedAudio: false,
            }
          : previous.talkingHeadAvatarMode === "cutout"
            ? { talkingHeadAvatarMode: "full" as const }
            : {}),
      };
      delete next.talkingHeadScriptVariants;
      delete next.talkingHeadActiveVariantIndex;
      delete next.talkingHeadGenerateAllVariants;
      delete next.talkingHeadDemoAudioMode;
      delete next.talkingHeadSourceAudioMode;
      if (isCutoutWorkflow) {
        delete next.talkingHeadReactionMotionPrompt;
        delete next.talkingHeadTextOverlayBeats;
      }
      return next;
    });
  }
  function changeAvatarMode(nextMode: TalkingHeadAvatarMode) {
    const hadVariants = scriptVariants.length > 0;
    const clearStaleOutro = nextMode !== "sandwich" && Boolean(outroScript.trim());
    const resetDemoAudioMode = !talkingHeadModeSupportsDemoAudioToggle(nextMode) && demoAudioMode !== "voiceover";
    setAvatarMode(nextMode);
    setScriptVariants([]);
    setActiveVariantIndex(0);
    if (clearStaleOutro) setOutroScript("");
    if (resetDemoAudioMode) setDemoAudioMode("voiceover");
    setSourceAudioMode("custom_script");
    const nextSettings = hadVariants
      ? normalizeWorkflowGenerationSettings({ ...generation.settings, quantity: 1 })
      : null;
    if (nextSettings) setGenerationSettings(nextSettings);
    const nextMax = getTalkingHeadAvatarMaxBackgroundItems(nextMode);
    if (nextMax > 0 && avatarBackgroundMedia.length > nextMax) {
      setAvatarBackgroundError(
        `This format supports up to ${nextMax} demo clips or screenshots. Remove extra items before generating.`,
      );
    } else {
      setAvatarBackgroundError(null);
    }
    updateSession((previous) => {
      const next: WorkflowSession = {
        ...previous,
        talkingHeadAvatarMode: nextMode,
        ...(clearStaleOutro ? { talkingHeadOutroScript: "" } : {}),
        ...(nextSettings ? { generationSettings: nextSettings } : {}),
      };
      if (resetDemoAudioMode) {
        delete next.talkingHeadDemoAudioMode;
      }
      delete next.talkingHeadSourceAudioMode;
      delete next.talkingHeadScriptVariants;
      delete next.talkingHeadActiveVariantIndex;
      delete next.talkingHeadGenerateAllVariants;
      return next;
    });
  }
  function changeSceneSetting(nextSetting: TalkingHeadSceneSetting) {
    setSceneSetting(nextSetting);
    updateSession((previous) => ({ ...previous, talkingHeadSceneSetting: nextSetting }));
  }
  function changeSourceAudioMode(nextMode: TalkingHeadSourceAudioMode) {
    setSourceAudioMode(nextMode);
    updateSession((previous) => {
      const next: WorkflowSession = { ...previous };
      if (nextMode === "original_sound") {
        next.talkingHeadSourceAudioMode = "original_sound";
      } else {
        delete next.talkingHeadSourceAudioMode;
      }
      return next;
    });
  }
  function splitTextAcrossSlots(text: string, slotCount: number): string[] {
    const clean = text.replace(/\s+/gu, " ").trim();
    if (slotCount <= 0) return [];
    if (!clean) return Array.from({ length: slotCount }, () => "");
    const sentences = clean.match(/[^.!?]+[.!?]*/gu)?.map((s) => s.trim()).filter(Boolean) ?? [clean];
    const buckets: string[] = Array.from({ length: slotCount }, () => "");
    if (sentences.length >= slotCount) {
      sentences.forEach((sentence, idx) => {
        const targetIdx = Math.min(slotCount - 1, Math.floor((idx * slotCount) / sentences.length));
        buckets[targetIdx] = buckets[targetIdx] ? `${buckets[targetIdx]} ${sentence}` : sentence;
      });
    } else {
      const words = clean.split(/\s+/u).filter(Boolean);
      const chunk = Math.max(1, Math.ceil(words.length / slotCount));
      for (let i = 0; i < slotCount; i += 1) {
        buckets[i] = words.slice(i * chunk, (i + 1) * chunk).join(" ");
      }
    }
    return buckets;
  }
  function applyScriptVariants(variants: TalkingHeadScriptVariant[], initialIndex = 0) {
    if (!variants.length) return;
    const idx = Math.max(0, Math.min(variants.length - 1, initialIndex));
    const chosen = variants[idx]!;
    const chosenDelivery = chosen.deliveryStyle?.trim() ?? "";
    setLocalInstructions(chosen.hookScript);
    setDemoScript(chosen.demoScript ?? "");
    setOutroScript(chosen.outroScript ?? "");
    setAutoDeliveryStyle(chosenDelivery);
    if (variants.length > 1) {
      setScriptVariants(variants);
      setActiveVariantIndex(idx);
      setGenerateAllVariants(true);
      const sessionVariants = toSessionVariants(variants);
      const nextSettings = normalizeWorkflowGenerationSettings({
        ...generation.settings,
        quantity: Math.min(4, variants.length) as WorkflowGenerationSettings["quantity"],
      });
      setGenerationSettings(nextSettings);
      updateSession((previous) => ({
        ...previous,
        instructions: chosen.hookScript,
        talkingHeadDemoScript: chosen.demoScript ?? "",
        talkingHeadOutroScript: chosen.outroScript ?? "",
        talkingHeadDeliveryStyle: chosenDelivery,
        ...(sessionVariants ? { talkingHeadScriptVariants: sessionVariants } : {}),
        talkingHeadActiveVariantIndex: idx,
        talkingHeadGenerateAllVariants: true,
        generationSettings: nextSettings,
      }));
      return;
    }
    setScriptVariants([]);
    setActiveVariantIndex(0);
    setGenerateAllVariants(false);
    const nextSettings = normalizeWorkflowGenerationSettings({
      ...generation.settings,
      quantity: 1,
    });
    setGenerationSettings(nextSettings);
    updateSession((previous) => {
      const next: WorkflowSession = {
        ...previous,
        instructions: chosen.hookScript,
        talkingHeadDemoScript: chosen.demoScript ?? "",
        talkingHeadOutroScript: chosen.outroScript ?? "",
        talkingHeadDeliveryStyle: chosenDelivery,
        talkingHeadGenerateAllVariants: false,
        generationSettings: nextSettings,
      };
      delete next.talkingHeadScriptVariants;
      delete next.talkingHeadActiveVariantIndex;
      return next;
    });
  }
  function selectScriptVariant(index: number) {
    const target = scriptVariants[index];
    if (!target) return;
    const targetDelivery = target.deliveryStyle?.trim() ?? "";
    setActiveVariantIndex(index);
    setLocalInstructions(target.hookScript);
    setDemoScript(target.demoScript ?? "");
    setOutroScript(target.outroScript ?? "");
    setAutoDeliveryStyle(targetDelivery);
    let updatedVariants = scriptVariants;
    let updatedBackgroundMedia: TalkingHeadAvatarBackgroundSource[] | null = null;
    if (avatarBackgroundMedia.some((item) => item.scriptLine !== undefined)) {
      const demoOnlyMode = activeAvatarMode === "talk_demo" || activeAvatarMode === "sandwich";
      const nextLines =
        target.beatLines && target.beatLines.length > 0
          ? avatarBackgroundMedia.map((_, segIdx) => target.beatLines?.[segIdx] ?? "")
          : splitTextAcrossSlots(
              demoOnlyMode
                ? target.demoScript ?? ""
                : [target.hookScript, target.demoScript].filter(Boolean).join(" "),
              avatarBackgroundMedia.length,
            );
      updatedBackgroundMedia = avatarBackgroundMedia.map((item, segIdx) => ({
        ...item,
        scriptLine: nextLines[segIdx] ?? "",
      }));
      setAvatarBackgroundMedia(updatedBackgroundMedia);
      if (!target.beatLines?.length) {
        updatedVariants = scriptVariants.map((item, idx) =>
          idx === index ? { ...item, beatLines: nextLines } : item,
        );
        setScriptVariants(updatedVariants);
      }
    }
    const sessionVariants = toSessionVariants(updatedVariants);
    updateSession((previous) => {
      const next: WorkflowSession = {
        ...previous,
        instructions: target.hookScript,
        talkingHeadDemoScript: target.demoScript ?? "",
        talkingHeadOutroScript: target.outroScript ?? "",
        talkingHeadDeliveryStyle: targetDelivery,
        ...(sessionVariants ? { talkingHeadScriptVariants: sessionVariants } : {}),
        talkingHeadActiveVariantIndex: index,
      };
      return updatedBackgroundMedia ? applySessionBackgroundMedia(next, updatedBackgroundMedia) : next;
    });
  }
  function handleGenerateAllVariantsChange(all: boolean) {
    setGenerateAllVariants(all);
    const nextQty = all && scriptVariants.length > 1 ? Math.min(4, scriptVariants.length) : 1;
    const nextSettings = normalizeWorkflowGenerationSettings({
      ...generation.settings,
      quantity: nextQty as WorkflowGenerationSettings["quantity"],
    });
    setGenerationSettings(nextSettings);
    updateSession((previous) => ({
      ...previous,
      talkingHeadGenerateAllVariants: all,
      generationSettings: nextSettings,
    }));
  }
  function clearScriptVariants() {
    setScriptVariants([]);
    setActiveVariantIndex(0);
    setGenerateAllVariants(false);
    const nextSettings = normalizeWorkflowGenerationSettings({
      ...generation.settings,
      quantity: 1,
    });
    setGenerationSettings(nextSettings);
    updateSession((previous) => {
      const next: WorkflowSession = {
        ...previous,
        talkingHeadGenerateAllVariants: false,
        generationSettings: nextSettings,
      };
      delete next.talkingHeadScriptVariants;
      delete next.talkingHeadActiveVariantIndex;
      return next;
    });
  }
  function changeVoiceId(nextVoiceId: string) {
    setVoiceId(nextVoiceId);
    updateSession((previous) => ({ ...previous, talkingHeadVoiceId: nextVoiceId }));
  }
  function changeVoiceSpeed(nextSpeed: number) {
    const clamped = Math.round(Math.min(1.2, Math.max(0.8, nextSpeed)) * 100) / 100;
    setVoiceSpeedOverride(clamped);
    updateSession((previous) => ({ ...previous, talkingHeadVoiceSpeed: clamped }));
  }
  function changeDemoScript(nextScript: string) {
    setDemoScript(nextScript);
    setScriptVariants((previous) => {
      if (previous.length <= 1) return previous;
      return previous.map((item, idx) =>
        idx === activeVariantIndex ? { ...item, demoScript: nextScript } : item,
      );
    });
    updateSession((previous) =>
      patchSessionActiveVariant(
        { ...previous, talkingHeadDemoScript: nextScript },
        (item) => ({ ...item, demoScript: nextScript.slice(0, 3000) }),
      ),
    );
  }
  function changeOutroScript(nextScript: string) {
    setOutroScript(nextScript);
    setScriptVariants((previous) => {
      if (previous.length <= 1) return previous;
      return previous.map((item, idx) =>
        idx === activeVariantIndex ? { ...item, outroScript: nextScript } : item,
      );
    });
    updateSession((previous) =>
      patchSessionActiveVariant(
        { ...previous, talkingHeadOutroScript: nextScript },
        (item) => ({ ...item, outroScript: nextScript.slice(0, 3000) }),
      ),
    );
  }
  function changeCutoutLayout(nextLayout: CutoutAvatarLayout) {
    setCutoutLayout(nextLayout);
    updateSession((previous) => ({ ...previous, talkingHeadCutoutLayout: nextLayout }));
  }
  function changeCutoutOutline(enabled: boolean) {
    setCutoutOutline(enabled);
    updateSession((previous) => ({ ...previous, talkingHeadCutoutOutline: enabled }));
  }
  const cutoutDraftScriptByStyleRef = useRef<{ talking: string; silent_reaction: string }>({
    talking: "",
    silent_reaction: "",
  });
  function changeCutoutStyle(nextStyle: CutoutStyle) {
    if (nextStyle === cutoutStyle) return;
    cutoutDraftScriptByStyleRef.current[cutoutStyle] = instructions;
    const restoredScript =
      nextStyle === "silent_reaction"
        ? cutoutDraftScriptByStyleRef.current.silent_reaction.slice(0, 120)
        : cutoutDraftScriptByStyleRef.current.talking;
    setCutoutStyle(nextStyle);
    setLocalInstructions(restoredScript);
    const resetQty = nextStyle === "silent_reaction" && generation.settings.quantity > 1;
    const nextSettings = resetQty
      ? normalizeWorkflowGenerationSettings({ ...generation.settings, quantity: 1 })
      : null;
    if (nextStyle === "silent_reaction") {
      setScriptVariants([]);
      setActiveVariantIndex(0);
      setGenerateAllVariants(false);
      if (nextSettings) setGenerationSettings(nextSettings);
    } else if (demoAudioMode !== "voiceover") {
      setDemoAudioMode("voiceover");
    }
    updateSession((previous) => {
      const next: WorkflowSession = {
        ...previous,
        instructions: restoredScript,
        talkingHeadCutoutStyle: nextStyle,
        ...(nextSettings ? { generationSettings: nextSettings } : {}),
      };
      if (nextStyle === "silent_reaction") {
        delete next.talkingHeadScriptVariants;
        delete next.talkingHeadActiveVariantIndex;
        next.talkingHeadGenerateAllVariants = false;
      } else {
        delete next.talkingHeadDemoAudioMode;
      }
      return next;
    });
  }
  function changeReactionMotionPrompt(value: string) {
    const clamped = value.slice(0, 500);
    setReactionMotionPrompt(clamped);
    updateSession((previous) => {
      const next = { ...previous };
      if (clamped.trim()) next.talkingHeadReactionMotionPrompt = clamped;
      else delete next.talkingHeadReactionMotionPrompt;
      return next;
    });
  }
  function changeReactionDurationSeconds(seconds: number) {
    const clamped = Math.round(Math.min(6, Math.max(1.5, seconds)) * 10) / 10;
    setReactionDurationSeconds(clamped);
    updateSession((previous) => ({ ...previous, talkingHeadReactionDurationSeconds: clamped }));
  }
  function changeCutoutEndsAtSplit(enabled: boolean) {
    setCutoutEndsAtSplit(enabled);
    updateSession((previous) => ({ ...previous, talkingHeadCutoutEndsAtSplit: enabled }));
  }
  function changeUsePairedAudio(enabled: boolean) {
    setUsePairedAudio(enabled);
    updateSession((previous) => ({ ...previous, talkingHeadUsePairedAudio: enabled }));
  }
  function changeTextOverlayBeats(nextBeats: CutoutTextOverlayBeat[]) {
    const cleaned = nextBeats.slice(0, 10);
    setTextOverlayBeats(cleaned);
    updateSession((previous) => {
      const next = { ...previous };
      if (cleaned.length > 0) next.talkingHeadTextOverlayBeats = cleaned;
      else delete next.talkingHeadTextOverlayBeats;
      return next;
    });
  }
  function changeTargetDuration(seconds: CutoutTargetDuration | null) {
    setTargetDuration(seconds);
    updateSession((previous) => {
      const next = { ...previous };
      if (seconds !== null) next.talkingHeadTargetDuration = seconds;
      else delete next.talkingHeadTargetDuration;
      return next;
    });
  }
  function changeDemoDuration(seconds: TalkingHeadDemoDuration | null) {
    setDemoDuration(seconds);
    updateSession((previous) => {
      const next = { ...previous };
      if (seconds !== null) next.talkingHeadDemoDuration = seconds;
      else delete next.talkingHeadDemoDuration;
      return next;
    });
  }
  function changeDemoAudioMode(nextMode: TalkingHeadDemoAudioMode) {
    setDemoAudioMode(nextMode);
    updateSession((previous) => {
      const next = { ...previous };
      if (nextMode === "original") next.talkingHeadDemoAudioMode = "original";
      else delete next.talkingHeadDemoAudioMode;
      return next;
    });
  }
  function changeDemoNotes(value: string) {
    const clamped = value.slice(0, 600);
    setDemoNotes(clamped);
    updateSession((previous) => {
      const next = { ...previous };
      if (clamped.trim()) next.talkingHeadDemoNotes = clamped;
      else delete next.talkingHeadDemoNotes;
      return next;
    });
  }
  function changeBurnCaptions(enabled: boolean) {
    setBurnCaptions(enabled);
    updateSession((previous) => ({ ...previous, talkingHeadBurnCaptions: enabled }));
  }
  function changeCaptionStyle(nextStyle: AvatarCaptionStyle) {
    setCaptionStyle(nextStyle);
    updateSession((previous) => ({ ...previous, talkingHeadCaptionStyle: nextStyle }));
  }
  async function probeLocalVideoDuration(objectUrl: string, file?: File): Promise<number | null> {
    const browserDuration = await new Promise<number | null>((resolve) => {
      if (typeof document === "undefined") {
        resolve(null);
        return;
      }
      const video = document.createElement("video");
      video.preload = "metadata";
      video.muted = true;
      let settled = false;
      const done = (value: number | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        video.removeAttribute("src");
        video.load();
        resolve(value);
      };
      const timer = window.setTimeout(() => done(null), 8_000);
      video.onloadedmetadata = () => {
        done(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null);
      };
      video.onerror = () => done(null);
      video.src = objectUrl;
    });
    if (browserDuration !== null) return browserDuration;
    if (file) {
      const parsed = await parseIsoBmffVideoMetadata(file).catch(() => null);
      if (parsed && Number.isFinite(parsed.durationSeconds) && parsed.durationSeconds > 0) {
        return parsed.durationSeconds;
      }
    }
    return null;
  }
  function addAvatarBackgroundFiles(files: File[]) {
    setAvatarBackgroundError(null);
    const allowedImages = new Set(["image/png", "image/jpeg", "image/webp"]);
    const allowedVideos = new Set(["video/mp4", "video/quicktime", "video/webm"]);
    const validFiles: Array<{ file: File; kind: "image" | "video" }> = [];
    let rejectedReason: string | null = null;
    for (const file of files) {
      const resolvedType = resolveMediaFileContentType(file);
      const isImage = allowedImages.has(resolvedType);
      const isVideo = allowedVideos.has(resolvedType);
      if (!isImage && !isVideo) {
        rejectedReason =
          "Unsupported file type. Upload MP4, MOV, or WebM demo videos, or PNG/JPG/WebP screenshots.";
        continue;
      }
      if (isImage && (file.size <= 0 || file.size > 20 * 1024 ** 2)) {
        rejectedReason = `"${file.name}" exceeds the 20 MB screenshot limit.`;
        continue;
      }
      if (isVideo && (file.size <= 0 || file.size > 100 * 1024 ** 2)) {
        rejectedReason = `"${file.name}" exceeds the 100 MB demo video limit.`;
        continue;
      }
      validFiles.push({ file, kind: isVideo ? "video" : "image" });
    }
    if (rejectedReason) {
      setAvatarBackgroundError(rejectedReason);
    }
    if (!validFiles.length) return;
    const maxBgItems = getTalkingHeadAvatarMaxBackgroundItems(activeAvatarMode) || 6;
    const remaining = maxBgItems - avatarBackgroundMedia.length;
    if (remaining <= 0) {
      setAvatarBackgroundError(
        `You can attach up to ${maxBgItems} demo clips or screenshots.`,
      );
      return;
    }
    if (validFiles.length > remaining) {
      setAvatarBackgroundError(
        `Only the first ${remaining} file${remaining === 1 ? "" : "s"} were added (max ${maxBgItems}).`,
      );
    }
    const accepted: TalkingHeadAvatarBackgroundSource[] = validFiles.slice(0, remaining).map(({ file, kind }) => {
      const id = crypto.randomUUID();
      const url = URL.createObjectURL(file);
      avatarBgUrlsRef.current.add(url);
      return { id, name: file.name, url, kind, file };
    });
    setAvatarBackgroundMedia((previous) => [
      ...previous,
      ...accepted.slice(0, Math.max(0, maxBgItems - previous.length)),
    ]);
    for (const item of accepted) {
      if (item.kind !== "video") continue;
      void probeLocalVideoDuration(item.url, item.file).then((durationSeconds) => {
        if (!active.current || !durationSeconds) return;
        if (durationSeconds > 60) {
          setAvatarBackgroundError(
            `"${item.name}" is ${durationSeconds.toFixed(1)}s long. Demo videos must be 60 seconds or shorter — trim it first and upload again.`,
          );
          setAvatarBackgroundMedia((current) => {
            const exists = current.some((entry) => entry.id === item.id);
            if (exists && avatarBgUrlsRef.current.has(item.url)) {
              URL.revokeObjectURL(item.url);
              avatarBgUrlsRef.current.delete(item.url);
            }
            return current.filter((entry) => entry.id !== item.id);
          });
          return;
        }
        setAvatarBackgroundMedia((current) =>
          current.map((entry) =>
            entry.id === item.id ? { ...entry, durationSeconds } : entry,
          ),
        );
      });
    }
  }
  function chooseSavedAvatarBackground(asset: MediaAsset) {
    if (asset.collection !== "video" || asset.status !== "ready" || !asset.url?.trim()) {
      setAvatarBackgroundError("This saved video is not ready to use as a demo.");
      return false;
    }
    if (typeof asset.durationSeconds === "number" && asset.durationSeconds > 60) {
      setAvatarBackgroundError(
        `"${asset.title}" is ${asset.durationSeconds.toFixed(1)}s long. Demo videos must be 60 seconds or shorter.`,
      );
      return false;
    }
    if (avatarBackgroundMedia.some((entry) => entry.assetId === asset.id)) {
      setAvatarBackgroundError(null);
      return true;
    }
    const maxBgItems = getTalkingHeadAvatarMaxBackgroundItems(activeAvatarMode) || 6;
    if (avatarBackgroundMedia.length >= maxBgItems) {
      setAvatarBackgroundError(
        `You can attach up to ${maxBgItems} demo clips or screenshots.`,
      );
      return false;
    }
    setAvatarBackgroundError(null);
    const nextMedia: TalkingHeadAvatarBackgroundSource[] = [
      ...avatarBackgroundMedia,
      {
        id: asset.id,
        assetId: asset.id,
        name: asset.title,
        url: asset.url,
        kind: "video" as const,
        ...(typeof asset.durationSeconds === "number" && asset.durationSeconds > 0
          ? { durationSeconds: asset.durationSeconds }
          : {}),
      },
    ];
    setAvatarBackgroundMedia(nextMedia);
    updateSession((previous) => applySessionBackgroundMedia(previous, nextMedia));
    return true;
  }
  function syncActiveVariantBeatLines(nextMedia: TalkingHeadAvatarBackgroundSource[]) {
    const hasBeatLines = nextMedia.some((item) => item.scriptLine !== undefined);
    const nextBeatLines = hasBeatLines ? nextMedia.map((seg) => seg.scriptLine ?? "") : null;
    setScriptVariants((previous) => {
      if (previous.length <= 1) return previous;
      return previous.map((item, idx) => {
        if (idx !== activeVariantIndex) return item;
        if (!nextBeatLines) {
          const copy = { ...item };
          delete copy.beatLines;
          return copy;
        }
        return { ...item, beatLines: nextBeatLines };
      });
    });
    updateSession((previous) =>
      applySessionBackgroundMedia(
        patchSessionActiveVariant(previous, (item) => {
          if (!nextBeatLines) {
            const copy = { ...item };
            delete copy.beatLines;
            return copy;
          }
          return {
            ...item,
            beatLines: nextBeatLines.slice(0, 18).map((line) => line.slice(0, 300)),
          };
        }),
        nextMedia,
      ),
    );
  }
  function removeAvatarBackgroundItem(id: string) {
    setAvatarBackgroundError(null);
    const removedIdx = avatarBackgroundMedia.findIndex((item) => item.id === id);
    if (removedIdx < 0) return;
    const target = avatarBackgroundMedia[removedIdx]!;
    const remaining = avatarBackgroundMedia.filter((item) => item.id !== id);
    if (target && avatarBgUrlsRef.current.has(target.url) && !remaining.some((item) => item.url === target.url)) {
      URL.revokeObjectURL(target.url);
      avatarBgUrlsRef.current.delete(target.url);
    }
    setAvatarBackgroundMedia(remaining);
    const demoOnlyMode = activeAvatarMode === "talk_demo" || activeAvatarMode === "sandwich";
    const beatSyncActive =
      remaining.length > 0 &&
      (target.scriptLine !== undefined || remaining.some((item) => item.scriptLine !== undefined));
    if (beatSyncActive) {
      const joined = remaining.map((item) => item.scriptLine?.trim() ?? "").filter(Boolean).join(" ");
      if (demoOnlyMode) {
        setDemoScript(joined);
      } else {
        setLocalInstructions(joined);
        if (demoScript.trim()) setDemoScript("");
      }
      let nextVariants: TalkingHeadScriptVariant[] | null = null;
      if (scriptVariants.length > 1) {
        nextVariants = scriptVariants.map((item, idx) => {
          if (idx === activeVariantIndex) {
            return {
              ...item,
              ...(demoOnlyMode ? { demoScript: joined } : { hookScript: joined, demoScript: "" }),
              beatLines: remaining.map((seg) => seg.scriptLine ?? ""),
            };
          }
          if (!item.beatLines?.length) return item;
          const updatedLines = item.beatLines
            .filter((_, lineIdx) => lineIdx !== removedIdx)
            .slice(0, remaining.length);
          const variantJoined = updatedLines.map((line) => line.trim()).filter(Boolean).join(" ");
          return {
            ...item,
            ...(variantJoined
              ? demoOnlyMode
                ? { demoScript: variantJoined }
                : { hookScript: variantJoined, demoScript: "" }
              : {}),
            beatLines: updatedLines,
          };
        });
        setScriptVariants(nextVariants);
      }
      const sessionVariants = nextVariants ? toSessionVariants(nextVariants) : undefined;
      updateSession((previous) =>
        applySessionBackgroundMedia(
          {
            ...previous,
            ...(demoOnlyMode
              ? { talkingHeadDemoScript: joined }
              : { instructions: joined, talkingHeadDemoScript: "" }),
            ...(sessionVariants ? { talkingHeadScriptVariants: sessionVariants } : {}),
          },
          remaining,
        ),
      );
    } else if (scriptVariants.length > 1) {
      const nextVariants = scriptVariants.map((item) => {
        if (!item.beatLines?.length) return item;
        if (remaining.length === 0) {
          const copy = { ...item };
          delete copy.beatLines;
          return copy;
        }
        const updatedLines = item.beatLines
          .filter((_, lineIdx) => lineIdx !== removedIdx)
          .slice(0, remaining.length);
        const copy = { ...item };
        if (updatedLines.length > 0) copy.beatLines = updatedLines;
        else delete copy.beatLines;
        return copy;
      });
      setScriptVariants(nextVariants);
      const sessionVariants = toSessionVariants(nextVariants);
      updateSession((previous) =>
        applySessionBackgroundMedia(
          {
            ...previous,
            ...(sessionVariants ? { talkingHeadScriptVariants: sessionVariants } : {}),
          },
          remaining,
        ),
      );
    } else {
      updateSession((previous) => applySessionBackgroundMedia(previous, remaining));
    }
  }
  function updateAvatarBackgroundItem(
    id: string,
    patch: Partial<
      Pick<TalkingHeadAvatarBackgroundSource, "trimStartSec" | "trimEndSec" | "playbackSpeed" | "scriptLine">
    >,
  ) {
    setAvatarBackgroundError(null);
    const nextMedia = avatarBackgroundMedia.map((item) => (item.id === id ? { ...item, ...patch } : item));
    setAvatarBackgroundMedia(nextMedia);
    if (patch.scriptLine !== undefined) {
      syncActiveVariantBeatLines(nextMedia);
    } else {
      updateSession((previous) => applySessionBackgroundMedia(previous, nextMedia));
    }
  }
  function updateAvatarBackgroundBeatLine(id: string, value: string) {
    setAvatarBackgroundError(null);
    const nextMedia = avatarBackgroundMedia.map((item) =>
      item.id === id ? { ...item, scriptLine: value } : item,
    );
    setAvatarBackgroundMedia(nextMedia);
    const demoOnlyMode = activeAvatarMode === "talk_demo" || activeAvatarMode === "sandwich";
    const joined = nextMedia
      .map((item) => (item.scriptLine ?? "").trim())
      .filter(Boolean)
      .join(" ");
    const beatLines = nextMedia.map((seg) => seg.scriptLine ?? "");
    if (demoOnlyMode) {
      setDemoScript(joined);
    } else {
      setLocalInstructions(joined);
      if (demoScript.trim()) setDemoScript("");
    }
    setScriptVariants((previous) => {
      if (previous.length <= 1) return previous;
      return previous.map((item, idx) =>
        idx === activeVariantIndex
          ? {
              ...item,
              ...(demoOnlyMode ? { demoScript: joined } : { hookScript: joined, demoScript: "" }),
              beatLines,
            }
          : item,
      );
    });
    updateSession((previous) =>
      applySessionBackgroundMedia(
        patchSessionActiveVariant(
          {
            ...previous,
            ...(demoOnlyMode
              ? { talkingHeadDemoScript: joined }
              : { instructions: joined, talkingHeadDemoScript: "" }),
          },
          (item) => ({
            ...item,
            ...(demoOnlyMode
              ? { demoScript: joined.slice(0, 3000) }
              : { hookScript: joined.slice(0, 3000), demoScript: "" }),
            beatLines: beatLines.slice(0, 18).map((line) => line.slice(0, 300)),
          }),
        ),
        nextMedia,
      ),
    );
  }
  function duplicateAvatarBackgroundSlice(id: string) {
    setAvatarBackgroundError(null);
    const maxBgItems = getTalkingHeadAvatarMaxBackgroundItems(activeAvatarMode) || 6;
    if (avatarBackgroundMedia.length >= maxBgItems) {
      setAvatarBackgroundError(`You can attach up to ${maxBgItems} demo clips or screenshots.`);
      return;
    }
    const idx = avatarBackgroundMedia.findIndex((item) => item.id === id);
    if (idx < 0) return;
    const base = avatarBackgroundMedia[idx]!;
    const totalDur = typeof base.durationSeconds === "number" && base.durationSeconds > 0 ? base.durationSeconds : 15;
    const prevEnd = typeof base.trimEndSec === "number" ? base.trimEndSec : Math.min(totalDur, Math.round((totalDur / 2) * 10) / 10);
    const nextStart = Math.min(Math.max(0, totalDur - 1), Math.round(prevEnd * 10) / 10);
    const nextEnd = Math.round(Math.min(totalDur, Math.max(nextStart + 1, totalDur)) * 10) / 10;
    const clone: TalkingHeadAvatarBackgroundSource = {
      ...base,
      id: crypto.randomUUID(),
      trimStartSec: nextStart,
      trimEndSec: nextEnd,
      scriptLine: "",
    };
    const updated = [...avatarBackgroundMedia];
    if (base.kind === "video" && base.trimEndSec === undefined && totalDur >= 2) {
      updated[idx] = { ...base, trimStartSec: base.trimStartSec ?? 0, trimEndSec: prevEnd };
    }
    updated.splice(idx + 1, 0, clone);
    setAvatarBackgroundMedia(updated);
    syncActiveVariantBeatLines(updated);
  }
  function replaceAvatarBackgroundMedia(next: TalkingHeadAvatarBackgroundSource[]) {
    setAvatarBackgroundError(null);
    setAvatarBackgroundMedia(next);
    syncActiveVariantBeatLines(next);
  }
  function moveAvatarBackgroundItem(id: string, direction: -1 | 1) {
    const idx = avatarBackgroundMedia.findIndex((item) => item.id === id);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= avatarBackgroundMedia.length) return;
    setAvatarBackgroundError(null);
    const nextMedia = [...avatarBackgroundMedia];
    const [moved] = nextMedia.splice(idx, 1);
    nextMedia.splice(targetIdx, 0, moved!);
    setAvatarBackgroundMedia(nextMedia);
    const demoOnlyMode = activeAvatarMode === "talk_demo" || activeAvatarMode === "sandwich";
    const beatSyncActive = nextMedia.some((item) => item.scriptLine !== undefined);
    const swapList = (lines: string[]) => {
      if (idx >= lines.length || targetIdx >= lines.length) return lines;
      const copy = [...lines];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item!);
      return copy;
    };
    if (beatSyncActive) {
      const joined = nextMedia.map((item) => item.scriptLine?.trim() ?? "").filter(Boolean).join(" ");
      if (demoOnlyMode) {
        setDemoScript(joined);
      } else {
        setLocalInstructions(joined);
        if (demoScript.trim()) setDemoScript("");
      }
      let nextVariants: TalkingHeadScriptVariant[] | null = null;
      if (scriptVariants.length > 1) {
        nextVariants = scriptVariants.map((variant, vIdx) => {
          if (vIdx === activeVariantIndex) {
            return {
              ...variant,
              ...(demoOnlyMode ? { demoScript: joined } : { hookScript: joined, demoScript: "" }),
              beatLines: nextMedia.map((seg) => seg.scriptLine ?? ""),
            };
          }
          if (!variant.beatLines?.length) return variant;
          const swapped = swapList(variant.beatLines);
          const vJoined = swapped.map((line) => line.trim()).filter(Boolean).join(" ");
          return {
            ...variant,
            ...(vJoined
              ? demoOnlyMode
                ? { demoScript: vJoined }
                : { hookScript: vJoined, demoScript: "" }
              : {}),
            beatLines: swapped,
          };
        });
        setScriptVariants(nextVariants);
      }
      const sessionVariants = nextVariants ? toSessionVariants(nextVariants) : undefined;
      updateSession((previous) =>
        applySessionBackgroundMedia(
          {
            ...previous,
            ...(demoOnlyMode
              ? { talkingHeadDemoScript: joined }
              : { instructions: joined, talkingHeadDemoScript: "" }),
            ...(sessionVariants ? { talkingHeadScriptVariants: sessionVariants } : {}),
          },
          nextMedia,
        ),
      );
      return;
    }
    updateSession((previous) => applySessionBackgroundMedia(previous, nextMedia));
  }
  function changeAutoSound(enabled: boolean) {
    setAutoSound(enabled);
    updateSession((previous) => ({
      ...previous,
      talkingHeadAutoSound: enabled,
    }));
  }
  function changeAutoDeliveryStyle(value: string) {
    setAutoDeliveryStyle(value);
    setScriptVariants((previous) => {
      if (previous.length <= 1) return previous;
      return previous.map((item, idx) =>
        idx === activeVariantIndex ? { ...item, deliveryStyle: value } : item,
      );
    });
    updateSession((previous) =>
      patchSessionActiveVariant(
        { ...previous, talkingHeadDeliveryStyle: value },
        (item) => ({ ...item, deliveryStyle: value.slice(0, 240) }),
      ),
    );
  }
  function handleAutoScriptChange(
    value: string,
    options?: { autoFill?: boolean; recommendDuration?: boolean },
  ) {
    setLocalInstructions(value);
    setScriptVariants((previous) => {
      if (previous.length <= 1) return previous;
      return previous.map((item, idx) =>
        idx === activeVariantIndex ? { ...item, hookScript: value } : item,
      );
    });
    if (options?.recommendDuration && autoReference) {
      const availableModels = getWorkflowVideoModels().map((item) => item.value);
      const activeModel = isTalkingHeadAutoModel(generation.settings.model)
        ? generation.settings.model
        : getDefaultTalkingHeadAutoModel(availableModels);
      const recommended = recommendTalkingHeadAutoDuration(
        activeModel,
        value,
        autoReference.durationSeconds,
        options.autoFill ? { preferTargetOnOverflow: 15 } : undefined,
      );
      const nextSettings = normalizeWorkflowGenerationSettings({
        ...generation.settings,
        model: activeModel,
        duration: recommended as WorkflowGenerationSettings["duration"],
        aspectRatio: autoReferenceAspectRatio,
      });
      setGenerationSettings(nextSettings);
      updateSession((previous) =>
        patchSessionActiveVariant(
          {
            ...previous,
            instructions: value,
            generationSettings: nextSettings,
          },
          (item) => ({ ...item, hookScript: value.slice(0, 3000) }),
        ),
      );
      return;
    }
    updateSession((previous) =>
      patchSessionActiveVariant(
        { ...previous, instructions: value },
        (item) => ({ ...item, hookScript: value.slice(0, 3000) }),
      ),
    );
  }
  function selectStartingFrame(frame: StartingFrameSelection) {
    if (frame.ownerId !== ownerId || !frameSelection.setFrame({ ...frame, generateAudio: true })) return false;
    setAutoReferenceId(null);
    setFromScratchMode(false);
    updateSession(previous => ({ ...previous, talkingHeadAutoReferenceId: null, talkingHeadFromScratch: false }));
    setFaceError(null); videoReference.remove(); creator.remove(); setReferenceReview(false); videoSelection.setMode("generate");
    const model = isHookStartingFrameVideoModel(generation.settings.model) ? generation.settings.model : "google_omni";
    generation.changeSettings({ model, duration: hookStartingFrameSourceDuration(model, frame.sourceDurationSeconds, frame.durationSeconds) as WorkflowGenerationSettings["duration"],
      aspectRatio: frame.width > frame.height ? "16:9" : "9:16" });
    setStepOpen({ create: true, edit: false, schedule: false });
    setDrawerOpen(false);
    return true;
  }
  function approveStartingFrame(frame: HookStartingFrameSelection) {
    if (!preparation || frame.ownerId !== ownerId || frame.referenceId !== preparation.reference.id || frame.draftId !== preparation.draftId) return;
    if (preparation.duration !== undefined && !preparationDurations.includes(preparation.duration)) return;
    if (!frameSelection.setFrame({ ...frame, generateAudio: true })) return;
    setAutoReferenceId(null);
    setFromScratchMode(false);
    setFaceError(null);
    videoReference.remove(); creator.remove();
    setReferenceReview(false);
    videoSelection.setMode("generate");
    const script = preparation.script ?? (preparation.reference.durationSeconds > 4 ? "" : undefined);
    if (script !== undefined) {
      setLocalInstructions(script); setScriptMode(true); setScriptReviewed(preparation.reviewed === true);
      updateSession(previous => ({ ...previous, talkingHeadAutoReferenceId: null, talkingHeadFromScratch: false, instructions: script, talkingHeadScriptMode: true, talkingHeadScriptReviewed: preparation.reviewed === true,
        talkingHeadScriptSource: `${frame.referenceId}:${frame.sourceSha256}`,
        talkingHeadRemixDirections: preparation.directions ? { frameAssetId: frame.assetId, text: preparation.directions } : undefined }));
    } else if (scriptMode) {
      setLocalInstructions(""); setScriptMode(false); setScriptReviewed(false);
      updateSession(previous => ({ ...previous, talkingHeadAutoReferenceId: null, talkingHeadFromScratch: false, instructions: "", talkingHeadScriptMode: false, talkingHeadScriptReviewed: false, talkingHeadScriptSource: undefined }));
    } else {
      updateSession(previous => ({ ...previous, talkingHeadAutoReferenceId: null, talkingHeadFromScratch: false }));
    }
    const duration = preparation.duration ?? (script !== undefined ? preparationDurations.find(value => value >= estimateTalkingHeadSpeechSeconds(script)) ?? preparationDurations.at(-1)! : hookStartingFrameDefaultDuration(preparationModel));
    generation.changeSettings({ model: preparationModel, duration: duration as WorkflowGenerationSettings["duration"], aspectRatio: frame.width > frame.height ? "16:9" : "9:16" });
    setPreparation(null);
    setStepOpen({ create: true, edit: false, schedule: false });
    setDrawerOpen(false);
  }
  const canApplyPreparation = Boolean(preparation && startingFrame?.jobId && startingFrame.ownerId === ownerId && startingFrame.referenceId === preparation.reference.id && startingFrame.sourceSha256 === preparation.reference.sourceSha256 && startingFrame.draftId === preparation.draftId);
  function applyPreparation(text: string, directions?: string, duration?: number) {
    if (!canApplyPreparation || !startingFrame) return false;
    if (duration !== undefined && !preparationDurations.includes(duration)) return false;
    const settings = duration === undefined ? undefined : normalizeWorkflowGenerationSettings({ ...generation.settings, model: preparationModel, duration: duration as WorkflowGenerationSettings["duration"] });
    if (!updateSession(previous => ({ ...previous, instructions: text, talkingHeadScriptMode: true, talkingHeadScriptReviewed: true, talkingHeadScriptSource: scriptSource,
      ...(settings ? { generationSettings: settings } : {}),
      ...(directions ? { talkingHeadRemixDirections: { frameAssetId: startingFrame.assetId, text: directions } } : {}) }))) return false;
    setLocalInstructions(text); setScriptMode(true); setScriptReviewed(true);
    if (settings) setGenerationSettings(settings);
    setPreparation(null);
    return true;
  }
  function changeFrameDirections(text: string) {
    if (!startingFrame) return;
    if (remixedDirections?.frameAssetId === startingFrame.assetId) updateSession(previous => ({ ...previous, talkingHeadRemixDirections: { frameAssetId: startingFrame.assetId, text } }));
    else frameSelection.setFrame({ ...startingFrame, motionInstructions: text });
  }
  const [referenceReview, setReferenceReview] = useState(recovery.session.localReferences);
  const hasLocalReferences = Boolean(creator.assets.some(image => !image.assetId) || avatarBackgroundMedia.some((item) => !item.assetId) || videoReference.asset && !references.selectedId || hookAudio.asset || facePhotos.length);
  useEffect(() => {
    if (!referenceReview) updateSession(previous => ({ ...previous, localReferences: hasLocalReferences }));
  }, [referenceReview, hasLocalReferences, updateSession]);
  const localDemo = useLocalWorkflowMedia("video");
  const localDemoAudio = useLocalWorkflowMedia("audio");
  const [demoAudioPlayback, setLocalDemoAudioPlayback] = useState<ExploreBackgroundPlayback>(recovery.session.demoAudioPlayback);
  const [demoFraming, setLocalDemoFraming] = useState<{ frame: DemoFraming; aspect: number } | null>(recovery.session.demoFraming);
  const [demoUpload, setDemoUpload] = useState({ busy: false, error: null as string | null });
  const active = useRef(true), demoRevision = useRef(0);
  useEffect(() => {
    active.current = true;
    const demoRequests = demoRevision;
    return () => { active.current = false; demoRequests.current++; };
  }, []);
  const previewAsset = (asset: MediaAsset | null) => asset ? { name: asset.title, url: asset.url, duration: asset.durationSeconds, width: asset.width, height: asset.height } : null;
  const demo = { ...localDemo, asset: previewAsset(recovery.assets.demo) ?? localDemo.asset, loading: demoUpload.busy || localDemo.loading,
    error: demoUpload.error ?? localDemo.error ?? recovery.problems.demo ?? null };
  const demoAudio = { ...localDemoAudio, asset: previewAsset(recovery.assets.demoAudio), error: recovery.problems.demoAudio ?? null };
  const [clipsDirty, setClipsDirty] = useState(false);
  const markClipsDirty = useCallback(() => setClipsDirty(true), []);
  // Owned selections and unsent form/settings are saved synchronously. Browser
  // reference files still need a warning because a File cannot survive reload.
  const dirty = Boolean(hasLocalReferences || avatarBackgroundMedia.some((item) => !item.assetId) || localDemo.asset || demoUpload.busy ||
    !generationEnabled && (clipsDirty || selection.dirty || instructions.length || demo.asset || demoAudio.asset || Object.values(scheduleDraft).some(Boolean)));

  const setScheduleDraft: typeof setLocalScheduleDraft = value => {
    const next = resolveWorkflowScheduleDraft(scheduleDraftRef.current, value);
    scheduleDraftRef.current = next;
    setLocalScheduleDraft(next);
    recovery.update(previous => ({ ...previous, scheduleDraft: next }));
  };
  function setInstructions(value: string) { setLocalInstructions(value); setScriptReviewed(false); recovery.update(previous => ({ ...previous, instructions: value, ...(scriptMode ? { talkingHeadScriptReviewed: false, talkingHeadScriptSource: scriptSource } : {}) })); }
  function reviewScript(reviewed: boolean) {
    if (updateSession(previous => ({ ...previous, talkingHeadScriptReviewed: reviewed, talkingHeadScriptSource: scriptSource }))) setScriptReviewed(reviewed);
  }
  function setDemoAudioPlayback(value: ExploreBackgroundPlayback) { setLocalDemoAudioPlayback(value); recovery.update(previous => ({ ...previous, demoAudioPlayback: value })); }
  function setDemoFraming(value: typeof demoFraming) { setLocalDemoFraming(value); recovery.update(previous => ({ ...previous, demoFraming: value })); }
  const rememberOptions = useCallback((options: WorkflowSessionOptions) => updateSession(previous => ({ ...previous, options })), [updateSession]);
  const currentDemoAssetId = recovery.session.demoAssetId;
  const rememberDemo = useCallback((asset: MediaAsset) => { if (currentDemoAssetId !== asset.id) acceptAsset("demo", asset); }, [acceptAsset, currentDemoAssetId]);
  const rememberGenerated = useCallback((asset: MediaAsset | null) => {
    if (selection.mode !== "generate") return;
    if (asset) {
      acceptAsset("source", asset, "generate");
      setRailTab("results");
    } else {
      updateSession(previous => ({ ...previous, generatedAssetId: null, generatedSelectionCleared: false, pendingSource: false }));
    }
  }, [selection.mode, acceptAsset, updateSession]);
  const restoredImportedSource = recovery.session.sourceAssetId === recovery.assets.source?.id ? recovery.assets.source : null;
  const videoSelection = { ...selection,
    source: selection.source ?? (selection.mode !== "generate" && !recovery.session.pendingSource ? restoredImportedSource : null),
    preview: selection.preview ?? (selection.mode !== "generate" ? previewAsset(restoredImportedSource) : null),
    error: selection.error ?? recovery.problems.source ?? null,
    ready: selection.ready && !recovery.session.pendingSource && !recovery.problems.source,
    setMode: (mode: typeof selection.mode) => {
      const asset = selection.ownedForMode(mode);
      selection.setMode(mode);
      if (asset) acceptAsset("source", asset, mode);
      else updateSession(previous => ({ ...previous, sourceMode: mode, ...(mode !== "generate" ? { sourceAssetId: null } : {}), pendingSource: false }));
      clearProblem("source");
    },
    chooseUpload: async (file: File, onReject?: (reason: string | null) => void) => { markPending("source"); const accepted = await selection.chooseUpload(file, onReject); if (accepted) { setCreateView("videos"); setRailTab("results"); setShowGenerationResults(false); } return accepted; },
    selectAsset: (asset: MediaAsset) => { const accepted = selection.selectAsset(asset); if (accepted) { setCreateView("videos"); setRailTab("results"); setShowGenerationResults(false); } return accepted; },
    removeUpload: () => { selection.removeUpload(); clearMedia("source"); },
    clearUploadError: () => { selection.clearUploadError(); updateSession(previous => ({ ...previous, pendingSource: false })); clearProblem("source"); },
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function changeSection(value: string) {
    if (value !== "create" && value !== "edit" && value !== "schedule") return;
    setStepOpen({
      create: value === "create",
      edit: value === "edit",
      schedule: value === "schedule",
    });
    if (value === section) return;
    if (value === "create") setShowGenerationResults(false);
    workspaceRef.current?.querySelectorAll<HTMLMediaElement>("audio, video").forEach(player => player.pause());
    setSection(value);
    updateSession(previous => ({ ...previous, section: value }));
    const params = new URLSearchParams(window.location.search);
    params.set("section", value);
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
  }

  function openAndJumpToStep(target: WorkflowSection) {
    changeSection(target);
    if (target === "schedule" && !isCutoutWorkflow) {
      setStepOpen(prev => ({
        create: prev.create && !prev.edit,
        edit: prev.edit || !prev.create,
        schedule: true,
      }));
    } else {
      setStepOpen({
        create: target === "create",
        edit: target === "edit",
        schedule: target === "schedule",
      });
    }
    setDrawerOpen(false);
  }

  function closeScheduleSidebar() {
    const fallback: WorkflowSection = stepOpen.edit || !stepOpen.create ? "edit" : "create";
    changeSection(fallback);
    setStepOpen({
      create: fallback === "create",
      edit: fallback === "edit",
      schedule: false,
    });
  }

  function handleJumpToStep(stepId: string) {
    const target: WorkflowSection =
      stepId === "step-schedule" ? "schedule" : stepId === "step-edit" ? "edit" : "create";
    openAndJumpToStep(target);
  }

  function openHistoryPicker() {
    workspaceRef.current?.querySelectorAll<HTMLMediaElement>("audio, video").forEach(player => player.pause());
    setDrawerOpen(false);
    setHistoryPickerMounted(true);
    setHistoryOpen(true);
  }

  function handleNewSourceSync() {
    // Keep the user on their active single phase instead of stacking Step 1 + Step 2.
  }

  function handleResultsReadySync() {
    setRailTab("results");
    setCreateView("videos");
  }

  function removeDemo() {
    demoRevision.current++;
    setDemoFraming(null);
    localDemo.remove();
    recovery.clearMedia("demo"); setDemoUpload({ busy: false, error: null });
    setDemoAudioPlayback("once");
    if (timelineBlocks?.length) {
      changeTimelineBlocks(compactTimelineBlocksForDraft(timelineBlocks.filter(block => block.kind !== "demo"), false));
    }
  }

  async function chooseDemo(file: File) {
    const request = ++demoRevision.current;
    if (generationEnabled) recovery.markPending("demo");
    setDemoUpload({ busy: true, error: null });
    let accepted = false;
    try {
      if (!await localDemo.choose(file, { minDuration: 1, maxDuration: 60, maxBytes: 100 * 1024 ** 2 })) return false;
      if (generationEnabled) {
        if (!ownerId) throw new Error("Sign in to save your demo.");
        const result = { asset: await uploadHookVideoDemo(file, ownerId) };
        if (!active.current || request !== demoRevision.current) return false;
        if (!recovery.acceptAsset("demo", result.asset)) return false;
        localDemo.remove();
      }
      setDemoAudioPlayback("once"); setDemoFraming(null); accepted = true; return true;
    } catch (cause) { if (active.current && request === demoRevision.current) { const message = cause instanceof Error ? cause.message : ""; setDemoUpload({ busy: false, error: message === "Could not prepare this media upload." ? "Demo upload failed. Try again, or choose a saved demo." : message || "Could not upload the demo. Choose it again or remove it." }); } return false; }
    finally { if (active.current && request === demoRevision.current) { setDemoUpload(previous => ({ ...previous, busy: false })); if (!accepted) updateSession(previous => ({ ...previous, pendingDemo: false })); } }
  }

  async function replaceOpening(file: File) {
    if (selection.busy || openingReplacementPending) return false;
    setReplacementError(null); setOpeningReplacementPending(true);
    // Retain the mounted generated/imported clip until its replacement is accepted.
    let rejectedReason: string | null = null;
    const accepted = await selection.chooseUpload(file, reason => { rejectedReason = reason; });
    if (!active.current) return false;
    setOpeningReplacementPending(false);
    if (accepted) selection.setMode("upload");
    // Name the actual rejection reason (for example the size limit) instead of a generic failure.
    else setReplacementError(rejectedReason ?? "The replacement could not be added. Your previous hook is kept. Try another video.");
    return accepted;
  }

  function chooseDemoAsset(asset: MediaAsset) {
    if (asset.sourceType !== "demo_upload") return false;
    if (!recovery.acceptAsset("demo", asset)) return false;
    demoRevision.current++;
    localDemo.cancelPending(); localDemo.remove(); recovery.clearMedia("demoAudio");
    setDemoAudioPlayback("once"); setDemoFraming(null);
    setDemoUpload({ busy: false, error: null });
    return true;
  }

  function removeDemoAudio() {
    recovery.clearMedia("demoAudio");
    setDemoAudioPlayback("once");
  }

  const useAvatar6Composer = Boolean((autoReference || fromScratchMode || isCutoutWorkflow) && !startingFrame);
  const sourceAudioMotionSpec =
    !isCutoutWorkflow && autoReference && !startingFrame
      ? resolveTalkingHeadSourceAudioMotionSpec({
          id: autoReference.id,
          mode: activeAvatarMode,
          durationSeconds: autoReference.durationSeconds,
          cutMarkers: autoReference.cutMarkers,
          hasVideoUrl: Boolean(autoReference.videoUrl),
        })
      : null;
  const isSourceAudioMotionActive = Boolean(
    sourceAudioMotionSpec && sourceAudioMode === "original_sound",
  );
  const formatSupportsDemoVideoModels = talkingHeadModeSupportsDemoVideoModel(
    activeAvatarMode,
    demoAudioMode,
  );
  const formatRequiresHeyGen =
    activeAvatarMode === "talk_demo" ||
    activeAvatarMode === "sandwich";
  const isSilentReactionCutout =
    isCutoutWorkflow && activeAvatarMode === "cutout" && cutoutStyle === "silent_reaction";
  const effectiveGenerationSettings =
    isSourceAudioMotionActive && sourceAudioMotionSpec
      ? normalizeWorkflowGenerationSettings({
          ...generation.settings,
          model: "kling_motion_control",
          resolution: "720p",
          duration: sourceAudioMotionSpec.billedSeconds as WorkflowGenerationSettings["duration"],
          aspectRatio: autoReferenceAspectRatio,
          quantity: 1,
        })
      : isSilentReactionCutout
    ? normalizeWorkflowGenerationSettings({
        ...generation.settings,
        model: "wan_3_0",
        resolution: "720p",
        duration: Math.max(2, Math.min(6, Math.ceil(reactionDurationSeconds))) as WorkflowGenerationSettings["duration"],
        quantity: 1,
      })
    : useAvatar6Composer &&
        (isCutoutWorkflow || activeAvatarMode === "cutout") &&
        generation.settings.model !== "magi_2" &&
        generation.settings.model !== "heygen_avatar_6"
      ? normalizeWorkflowGenerationSettings({
          ...generation.settings,
          model: "magi_2",
          resolution: "1080p",
        })
    : useAvatar6Composer &&
        !isCutoutWorkflow &&
        activeAvatarMode !== "cutout" &&
        ((fromScratchMode && !autoReference && !formatSupportsDemoVideoModels) ||
          formatRequiresHeyGen) &&
        generation.settings.model !== "heygen_avatar_6"
      ? normalizeWorkflowGenerationSettings({
          ...generation.settings,
          model: "heygen_avatar_6",
          resolution: "1080p",
        })
      : generation.settings;
  const isMagi2CutoutModelActive = Boolean(
    useAvatar6Composer &&
      !isSourceAudioMotionActive &&
      !isSilentReactionCutout &&
      activeAvatarMode === "cutout" &&
      effectiveGenerationSettings.model === "magi_2",
  );
  const isReapiDemoVideoModel = Boolean(
    useAvatar6Composer &&
      !isSourceAudioMotionActive &&
      !isCutoutWorkflow &&
      formatSupportsDemoVideoModels &&
      isTalkingHeadDemoVideoModel(effectiveGenerationSettings.model),
  );
  const activeVariantsForDraft =
    generateAllVariants &&
    scriptVariants.length > 1 &&
    effectiveGenerationSettings.quantity === scriptVariants.length
      ? scriptVariants.map((variant) => {
          if (!variant.beatLines) return variant;
          const { beatLines: _omittedBeats, ...rest } = variant;
          void _omittedBeats;
          return rest;
        })
      : undefined;
  const clampedBlueprintVoiceSpeed =
    typeof autoReference?.script?.blueprint?.voiceSpeed === "number" &&
    Number.isFinite(autoReference.script.blueprint.voiceSpeed)
      ? Math.min(1.2, Math.max(0.8, autoReference.script.blueprint.voiceSpeed))
      : undefined;
  const effectiveAvatarVoiceSpeed = isMagi2CutoutModelActive
    ? undefined
    : (voiceSpeedOverride ?? clampedBlueprintVoiceSpeed);
  const submittedAvatarBackgroundMedia = avatarBackgroundMedia.map((item) => {
    if (item.scriptLine === undefined) return item;
    const { scriptLine: _omittedLine, ...rest } = item;
    void _omittedLine;
    return rest;
  });
  const resolvedSilentReactionBeats: CutoutTextOverlayBeat[] = (() => {
    if (!isSilentReactionCutout) return [];
    const hookText = stripUnsupportedAssEmojis(instructions).slice(0, 120);
    const hookEnd = Math.round(Math.max(0.5, reactionDurationSeconds) * 1000) / 1000;
    const rawDemoBeats = textOverlayBeats
      .slice(1)
      .map((beat) => ({
        ...beat,
        text: stripUnsupportedAssEmojis(beat.text).slice(0, 120),
      }))
      .filter((beat) => Boolean(beat.text));
    const resolved: CutoutTextOverlayBeat[] = [];
    if (hookText) {
      resolved.push({
        startSec: 0,
        endSec: hookEnd,
        text: hookText,
        position: textOverlayBeats[0]?.position ?? "middle",
      });
    }
    if (rawDemoBeats.length > 0) {
      const uploadedSpan =
        avatarBackgroundMedia.length > 0
          ? computeTalkingHeadBackgroundDemoSeconds(avatarBackgroundMedia)
          : 0;
      if (uploadedSpan > 0) {
        const targetEnd = Math.min(30, Math.max(hookEnd + rawDemoBeats.length * 0.8, uploadedSpan));
        const demoWindow = Math.max(0.5, targetEnd - hookEnd);
        const perBeat = demoWindow / rawDemoBeats.length;
        rawDemoBeats.forEach((beat, idx) => {
          const startSec = Math.round((hookEnd + idx * perBeat) * 1000) / 1000;
          const endSec =
            idx === rawDemoBeats.length - 1
              ? Math.round(targetEnd * 1000) / 1000
              : Math.round((hookEnd + (idx + 1) * perBeat) * 1000) / 1000;
          if (endSec > startSec + 0.1) {
            resolved.push({ ...beat, startSec, endSec });
          }
        });
      } else {
        const originalBeat0End = textOverlayBeats[0]?.endSec ?? hookEnd;
        const shiftSec = Math.max(0, Math.round((hookEnd - originalBeat0End) * 1000) / 1000);
        let cursor = hookEnd;
        rawDemoBeats.forEach((beat) => {
          const duration = Math.max(0.8, beat.endSec - beat.startSec);
          const startSec = Math.round(Math.max(cursor, beat.startSec + shiftSec) * 1000) / 1000;
          const endSec = Math.round(Math.min(30, startSec + duration) * 1000) / 1000;
          if (endSec > startSec + 0.1) {
            resolved.push({ ...beat, startSec, endSec });
            cursor = endSec;
          }
        });
      }
    }
    return resolved;
  })();
  const talkingHeadAvatarDraft =
    useAvatar6Composer &&
    (isSourceAudioMotionActive ||
      isSilentReactionCutout ||
      isMagi2CutoutModelActive ||
      effectiveGenerationSettings.model === "heygen_avatar_6" ||
      isReapiDemoVideoModel)
      ? isSourceAudioMotionActive && sourceAudioMotionSpec && autoReference
        ? {
            mode: activeAvatarMode,
            useSourceAudioMotion: true as const,
            sourceMotionBilledSeconds: sourceAudioMotionSpec.billedSeconds,
            ...(activeAvatarMode !== "full" ? { demoAudioMode: "original" as const } : {}),
            voiceId: "",
            hookScript: "",
            cutoutLayout,
            burnCaptions: false,
            referenceId: autoReference.id,
            sourceSha256: autoReference.sourceSha256,
            aspectRatio: autoReferenceAspectRatio,
            backgroundMedia: activeAvatarMode === "full" ? [] : submittedAvatarBackgroundMedia,
          }
        : isSilentReactionCutout
        ? {
            mode: "cutout" as const,
            cutoutStyle: "silent_reaction" as const,
            ...(demoAudioMode === "original" ? { demoAudioMode: "original" as const } : {}),
            reactionModel: "wan_3_0" as const,
            voiceId: "",
            hookScript: "",
            cutoutLayout,
            cutoutOutline,
            cutoutEndsAtSplit,
            reactionDurationSeconds,
            ...(reactionMotionPrompt.trim() ? { reactionMotionPrompt: reactionMotionPrompt.trim() } : {}),
            ...(resolvedSilentReactionBeats.length > 0 ? { textOverlayBeats: resolvedSilentReactionBeats } : {}),
            usePairedAudio: Boolean(demoAudioMode !== "original" && usePairedAudio && autoReference?.pairedAudio),
            maxTotalSeconds: 30,
            burnCaptions: resolvedSilentReactionBeats.length > 0,
            ...(resolvedSilentReactionBeats.length > 0 ? { captionStyle } : {}),
            ...(autoReference ? { referenceId: autoReference.id, sourceSha256: autoReference.sourceSha256 } : {}),
            aspectRatio: autoReference ? autoReferenceAspectRatio : effectiveGenerationSettings.aspectRatio,
            backgroundMedia: submittedAvatarBackgroundMedia,
          }
        : {
            mode: activeAvatarMode,
            ...(talkingHeadModeSupportsOriginalDemoAudio(activeAvatarMode) && demoAudioMode === "original"
              ? { demoAudioMode: "original" as const }
              : {}),
            voiceId: isReapiDemoVideoModel || isMagi2CutoutModelActive ? "" : voiceId,
            ...(effectiveAvatarVoiceSpeed !== undefined
              ? { voiceSpeed: effectiveAvatarVoiceSpeed }
              : {}),
            hookScript: instructions,
            ...(!(talkingHeadModeSupportsOriginalDemoAudio(activeAvatarMode) && demoAudioMode === "original") &&
            demoScript.trim()
              ? { demoScript }
              : {}),
            ...(outroScript.trim() ? { outroScript } : {}),
            ...(activeVariantsForDraft ? { variants: activeVariantsForDraft } : {}),
            ...(!autoReference && activeAvatarMode !== "cutout" ? { sceneSetting } : {}),
            cutoutLayout,
            ...(activeAvatarMode === "cutout" ? { cutoutOutline } : {}),
            ...(activeAvatarMode === "cutout" && autoReference?.script?.blueprint?.cutoutGestureCue
              ? { cutoutGestureCue: autoReference.script.blueprint.cutoutGestureCue }
              : {}),
            ...(activeAvatarMode === "cutout" ? { maxTotalSeconds: 30 } : {}),
            burnCaptions: isReapiDemoVideoModel ? false : burnCaptions,
            ...(!isReapiDemoVideoModel && burnCaptions ? { captionStyle } : {}),
            ...(autoDeliveryStyle.trim() ? { deliveryStyle: autoDeliveryStyle.trim() } : {}),
            ...(autoReference ? { referenceId: autoReference.id, sourceSha256: autoReference.sourceSha256 } : {}),
            aspectRatio: autoReference ? autoReferenceAspectRatio : effectiveGenerationSettings.aspectRatio,
            backgroundMedia: activeAvatarMode === "full" ? [] : submittedAvatarBackgroundMedia,
          }
      : null;
  const talkingHeadAutoDraft =
    autoReference && !talkingHeadAvatarDraft
      ? {
          referenceId: autoReference.id,
          sourceSha256: autoReference.sourceSha256,
          aspectRatio: autoReferenceAspectRatio,
          generateAudio: autoSound,
          posterUrl: autoReference.posterUrl,
          ...(autoDeliveryStyle.trim() ? { deliveryStyle: autoDeliveryStyle.trim() } : {}),
        }
      : null;
  return <WorkflowGenerationBoundary enabled={generationEnabled} ownerId={ownerId} draftId={draftId} restoredSelection={selection.mode === "generate" ? { assetId: recovery.session.generatedAssetId, asset: recovery.assets.source, ready: recovery.loaded && !recovery.session.pendingSource, allowAutomaticSelection: !recovery.session.generatedSelectionCleared } : undefined} onSelectionChange={rememberGenerated} draft={{ kind: "hook", workflow: "talking_head", instructions, ...(talkingHeadAvatarDraft ? { talkingHeadAvatar: talkingHeadAvatarDraft } : talkingHeadAutoDraft ? { talkingHeadAutoReference: talkingHeadAutoDraft, talkingHeadScript: instructions, talkingHeadScriptReviewed: true } : startingFrame && scriptMode ? { talkingHeadScript: instructions, talkingHeadScriptReviewed: scriptReviewed && scriptMatchesSource } : {}), referenceInstructions: talkingHeadAvatarDraft || talkingHeadAutoDraft ? undefined : frameDirections ?? references.instructions, settings: effectiveGenerationSettings, startingFrame, startingFramePhotos: activeFacePhotos.map(photo => ({ name: photo.asset.title, url: photo.asset.url, assetId: photo.asset.id })), creator: creator.asset, referenceImages: creator.assets, videoReference: talkingHeadAvatarDraft || talkingHeadAutoDraft ? null : videoReference.asset, audioReference: hookAudio.asset, referencesPending: recentInfluencer.pending || autoReferencePending || framePhotos.pending || facePending || Boolean(preparation) || !frameSelection.ready || creator.loading || videoReference.loading || (effectiveGenerationSettings.model !== "heygen_avatar_6" && !isSilentReactionCutout && hookAudio.loading), referencesError: autoReferenceError || framePhotos.error || faceError || frameSelection.error || creator.error || videoReference.error || (effectiveGenerationSettings.model !== "heygen_avatar_6" && !isSilentReactionCutout ? hookAudio.error : null) || (referenceReview ? "Review your generation references. Browser files must be chosen again after returning to this workflow." : null) }}>{(run) => {
    const source = selection.mode === "generate" ? run?.selected ?? null : videoSelection.source;
    const sourcePreview = selection.mode === "generate" ? previewAsset(source) : videoSelection.preview;
    const generationView = run ? { ...run, onGenerate: () => { setCreateView("videos"); setRailTab("results"); setShowGenerationResults(true); run.onGenerate(); } } : null;
    const showTalkingHeadReview = selection.mode === "generate" && Boolean(run && (showGenerationResults || run.results.length));
    const outputAspect = source?.width && source.height ? source.width / source.height : effectiveGenerationSettings.aspectRatio === "16:9" ? 16 / 9 : 9 / 16;
    const framingError = demoFramingEnabled && demoFraming && Math.abs(demoFraming.aspect / outputAspect - 1) > .015 ? "Video shape changed. Record framing again for this shape, or reset it." : null;
    const demoSelectionError = openingReplacementPending ? "Wait for your replacement hook to finish uploading." : videoSelection.error ?? (demo.loading || demoAudio.loading ? "Wait for your selected demo media to finish loading." : demo.error || demoAudio.error || null);
    const currentFraming = demoFramingEnabled && !framingError ? demoFraming?.frame ?? null : null;
    const sourceAvatarMode =
      typeof source?.metadata?.talkingHeadAvatarMode === "string"
        ? source.metadata.talkingHeadAvatarMode
        : null;
    const activeAssetIncludesDemo =
      sourceAvatarMode !== null
        ? sourceAvatarMode !== "full"
        : Boolean(
            selection.mode === "generate" &&
              talkingHeadAvatarDraft &&
              talkingHeadAvatarDraft.mode !== "full" &&
              (!source?.metadata?.model ||
                source.metadata.model === "heygen_avatar_6" ||
                source.metadata.model === "magi_2"),
          );
    const singleClipMode = isCutoutWorkflow || activeAssetIncludesDemo;
    const editTabLabel = singleClipMode ? "Edit" : "Demo";
    const singleClipLabel = isCutoutWorkflow ? "Cutout video" : "Your video";
    const alreadyHasBurnedCaptions = Boolean(
      (source || sourcePreview) &&
      (source?.metadata?.burnCaptions === true ||
        (source?.metadata?.burnCaptions !== false &&
          burnCaptions &&
          selection.mode === "generate" &&
          (isCutoutWorkflow ||
            sourceAvatarMode !== null ||
            (Boolean(talkingHeadAvatarDraft) &&
              (!source?.metadata?.model ||
                source.metadata.model === "heygen_avatar_6" ||
                source.metadata.model === "magi_2"))))),
    );
    return <TalkingHeadClipEditing enabled={generationEnabled} ownerId={ownerId} draftId={draftId} source={source} sourcePreview={sourcePreview} demo={demo} demoSource={recovery.assets.demo} onDemoSourceReady={rememberDemo} demoFraming={currentFraming} active={overviewActive} backgroundScheduling={backgroundScheduling} onDirty={markClipsDirty} remixReferences={references.query.data} clipTitle={isCutoutWorkflow ? "Cutout video" : activeAssetIncludesDemo ? "Your video" : "Hook video"}>{(clips) => {
    const hasDemoClip = Boolean(clips.demoSource || demo.asset);
    const effectiveTimelineBlocks = compactTimelineBlocksForDraft(timelineBlocks ?? [], hasDemoClip);
    const activeImageOverlays = imageOverlays.length ? imageOverlays : undefined;
    const openingDurationMs = clips.openingState?.editing
      ? Math.max(1000, clips.openingState.editing.trimEndMs - clips.openingState.editing.trimStartMs)
      : Math.round((clips.source?.durationSeconds ?? sourcePreview?.duration ?? 5) * 1000);
    const demoDurationMs = hasDemoClip
      ? clips.demoState?.editing
        ? Math.max(1000, clips.demoState.editing.trimEndMs - clips.demoState.editing.trimStartMs)
        : Math.round((clips.demoSource?.durationSeconds ?? demo.asset?.duration ?? 0) * 1000)
      : 0;
    const extraBlocksDurationMs = (effectiveTimelineBlocks ?? []).reduce((sum, block) => {
      if (block.kind === "image") return sum + block.durationMs;
      if (block.kind === "video") return sum + Math.round((extraAssets.assetsById[block.assetId]?.durationSeconds ?? 0) * 1000);
      return sum;
    }, 0);
    const totalSequenceDurationMs = Math.max(1000, openingDurationMs + demoDurationMs + extraBlocksDurationMs);
    return <WorkflowFinishingBoundary enabled={generationEnabled} ownerId={ownerId} kind="hook" source={clips.source} demo={clips.demo} demoSource={clips.demoSource} demoAudio={null} demoAudioSource={recovery.assets.demoAudio} playback={recovery.assets.demoAudio ? demoAudioPlayback : clips.demoState?.backgroundAssetId ? clips.demoState.backgroundPlayback ?? "once" : demoAudioPlayback} demoAudioAssetId={recovery.assets.demoAudio ? null : clips.demoState?.backgroundAssetId ?? null} initialOptions={recovery.session.options} onOptionsChange={rememberOptions} scheduleDraft={scheduleDraft} scheduleTimezone={scheduleDraft.timezone ?? timezone} demoFraming={clips.demoFraming} demoFramingError={framingError ?? demoSelectionError ?? (recovery.assets.demoAudio && clips.demoState?.backgroundAssetId && recovery.assets.demoAudio.id !== clips.demoState.backgroundAssetId ? "Choose one demo audio track. Remove the separate Demo audio or remove the audio inside Edit demo video before preparing." : clips.error)} fastStatus backgroundScheduling={backgroundScheduling}
      draftId={draftId} onScheduled={recovery.complete}
      blocks={effectiveTimelineBlocks} imageOverlays={activeImageOverlays} extraAssets={extraAssets.assetsById}
      composition={{ version: 1, sourceEditing: clips.openingState?.editing ?? null, demoEditing: clips.demoState?.editing ?? null,
        sourceAudioAssetId: clips.openingState?.backgroundAssetId ?? null, sourceAudioPlayback: clips.openingState?.backgroundPlayback ?? "once" }}>{(finish) => {
      const activeGeneration = selection.mode === "generate" ? generationView ?? undefined : undefined;
      const createAction =
        selection.mode === "generate"
          ? undefined
          : {
              disabled: !videoSelection.ready,
              busy: selection.busy,
              message: videoSelection.ready
                ? "Your selected video is ready. Continue to add optional edits."
                : "Upload or choose a video to continue. Up to 120 seconds.",
              onAction: () => openAndJumpToStep("edit"),
            };
      const resolvedGenerateLabel = isCutoutWorkflow ? "Generate cutout video" : "Generate talking-head video";
      const showUpgradeCta = Boolean(
        !createAction &&
          activeGeneration &&
          !activeGeneration.busy &&
          !activeGeneration.error &&
          activeGeneration.insufficientCredits,
      );
      const generateHint =
        !createAction && activeGeneration && !activeGeneration.busy && activeGeneration.disabled && !activeGeneration.error
          ? activeGeneration.insufficientCredits && activeGeneration.draftError
            ? `${activeGeneration.draftError} ${activeGeneration.message}`
            : activeGeneration.message
          : null;
      const readyCreditsLabel =
        !createAction &&
        activeGeneration &&
        !activeGeneration.busy &&
        !activeGeneration.disabled &&
        typeof activeGeneration.requiredCredits === "number" &&
        activeGeneration.requiredCredits > 0
          ? `Generate video · ${activeGeneration.requiredCredits} cr`
          : null;

      const step1Summary = clips.source
        ? (clips.source.title?.trim() || "Ready")
        : autoReference?.title
          ? autoReference.title
          : selection.mode !== "generate" && videoSelection.preview?.name
            ? videoSelection.preview.name
            : undefined;
      const step2Summary = finish.output
        ? "Prepared"
        : hasDemoClip
          ? (clips.demoSource?.title ?? demo.asset?.name ?? "Demo added")
          : finish.options.subtitles || finish.options.backgroundMusic || imageOverlays.length > 0
            ? [
                finish.options.subtitles ? "Captions" : null,
                finish.options.backgroundMusic ? "Music" : null,
                imageOverlays.length > 0 ? `${imageOverlays.length} overlay${imageOverlays.length === 1 ? "" : "s"}` : null,
              ].filter(Boolean).join(" · ")
            : undefined;
      const selectedPlatformLabels = workflowSelectedPlatforms(scheduleDraft)
        .map((p) => (p === "instagram" ? "IG" : p === "tiktok" ? "TikTok" : "YouTube"))
        .join(" + ");
      const step3Summary = finish.schedule.completed
        ? "Scheduled"
        : selectedPlatformLabels || undefined;

      const activeStepId = isCutoutWorkflow
        ? (section === "create" ? "step-create" : "step-edit")
        : (section === "create" || (section === "schedule" && stepOpen.create && !stepOpen.edit) ? "step-create" : "step-edit");
      const studioSteps = isCutoutWorkflow
        ? ([
            { id: "step-create", number: 1, label: "Compose", done: Boolean(clips.source) },
            { id: "step-edit", number: 2, label: "Edit & Schedule", done: Boolean(finish.schedule.completed) },
          ] as const)
        : ([
            { id: "step-create", number: 1, label: "Compose", done: Boolean(clips.source) },
            { id: "step-edit", number: 2, label: editTabLabel, done: Boolean(finish.output || hasDemoClip) },
          ] as const);

      const triggerPrepareAndSchedule = () => {
        if (!backgroundScheduling && !finish.output && !finish.edit.disabled && !finish.edit.busy && !finish.edit.processing) {
          finish.edit.onAction();
        }
        openAndJumpToStep("schedule");
      };

      // One guard/handler for the Talking Head Schedule video entry. Desktop shows it in the
      // inspector footer (matching Hook video); below lg it stays beside the Your videos title.
      // UGC-UI-20261209-TH-EDIT-TAB-AND-MORE fix 3: a disabled Schedule button says why.
      const talkingHeadScheduleBlockedReason = !generationEnabled
        ? "Sign in to schedule this video."
        : !clips.source && !finish.output
          ? "Add your hook video to schedule."
          : null;
      const renderTalkingHeadScheduleButton = (sizing: string) => (
        <Button type="button" variant="neutral" className={cn(sizing, "font-semibold shadow-sm hover:shadow transition-shadow")} disabled={!generationEnabled || (!clips.source && !finish.output) || finish.edit.busy || finish.edit.processing} onClick={triggerPrepareAndSchedule}>{finish.edit.busy || finish.edit.processing ? "Preparing video…" : "Schedule video"}</Button>
      );

      // UGC-UI-20261209-TH-EDIT-TAB-AND-MORE fix 2: on the desktop Edit tab the left panel has no competing primary button.
      const editTabOpen = deskEditTab && activeStepId === "step-edit";
      const step1Footer = (
        <div data-workflow-action className="flex w-full flex-col gap-2">
          {generateHint ? (
            <p data-workflow-generate-hint className="m-0 text-xs leading-4 text-muted">
              {generateHint}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {createAction && editTabOpen ? (
              <p data-edit-tab-compose-note className="m-0 w-full text-center text-xs leading-5 text-muted">
                Editing on the right. Change your video here anytime.
              </p>
            ) : createAction ? (
              <Button
                type="button"
                disabled={createAction.disabled}
                aria-busy={createAction.busy}
                onClick={createAction.onAction}
                aria-describedby="hook-preview-limits"
                data-studio-cta="true"
                className={creation.primaryAction}
              >
                {createAction.busy ? "Uploading video…" : "Continue"}
              </Button>
            ) : showUpgradeCta ? (
              <a
                href="/pricing"
                data-workflow-upgrade-cta
                data-studio-cta="true"
                aria-describedby="hook-preview-limits"
                className={cn(
                  creation.primaryAction,
                  "inline-flex items-center justify-center rounded-xl bg-foreground text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-focus",
                )}
              >
                Upgrade to generate
              </a>
            ) : activeGeneration ? (
              <Button
                type="button"
                disabled={activeGeneration.disabled}
                aria-busy={activeGeneration.busy}
                aria-label={resolvedGenerateLabel}
                aria-describedby="hook-preview-limits"
                data-studio-cta="true"
                variant={editTabOpen ? "outline" : undefined}
                className={creation.primaryAction}
                onClick={activeGeneration.onGenerate}
              >
                {activeGeneration.busy ? "Generating video…" : readyCreditsLabel ?? "Generate video"}
              </Button>
            ) : (
              <Button
                type="button"
                disabled
                aria-label={resolvedGenerateLabel}
                aria-describedby="hook-preview-limits"
                title="No generation, upload or credits are used in this layout preview"
                data-studio-cta="true"
                className={creation.primaryAction}
              >
                Generate video
              </Button>
            )}
            {selection.mode === "generate" && source && !showTalkingHeadReview && !editTabOpen ? (
              <Button
                type="button"
                variant="outline"
                className="h-11 shrink-0 rounded-xl px-4 font-medium"
                onClick={() => openAndJumpToStep("edit")}
              >
                Continue to {editTabLabel}
              </Button>
            ) : null}
          </div>
        </div>
      );

      const hasStep2Status = Boolean(
        finish.edit.error ||
          (finish.edit.message && (clips.source || finish.output || finish.edit.busy || finish.edit.processing)) ||
          (finish.edit.error && finish.edit.refresh) ||
          (finish.edit.recoveryAvailable && !finish.edit.error && finish.edit.refresh),
      );
      const step2Footer = hasStep2Status ? (
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            {finish.edit.error ? (
              <p role="alert" className="m-0 text-xs leading-5 text-destructive">{finish.edit.error}</p>
            ) : finish.edit.message ? (
              <p role="status" className="m-0 text-xs leading-5 text-muted">{finish.edit.message}</p>
            ) : null}
            {finish.edit.error && finish.edit.refresh ? (
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={finish.edit.busy} onClick={finish.edit.refresh}>
                Refresh status
              </Button>
            ) : null}
            {finish.edit.recoveryAvailable && !finish.edit.error && finish.edit.refresh ? (
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={finish.edit.busy} onClick={finish.edit.refresh}>
                Check saved requests
              </Button>
            ) : null}
          </div>
        </div>
      ) : undefined;

      const topBarActions = (
        <>
          {clips.editing ? (
            <Link
              href={generationEnabled ? "/explore" : "/explore?preview=1"}
              className="shrink-0 rounded-md px-2 py-1.5 text-xs text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
              onClick={event => {
                if (!event.metaKey && !event.ctrlKey && dirty && !window.confirm("Leave this workflow? Your local changes are not saved.")) {
                  event.preventDefault();
                }
              }}
            >
              Explore
            </Link>
          ) : null}
          {draftId ? (
            isCutoutWorkflow ? (
              <Link href="/explore/cutout?drafts=1" className="ml-auto text-sm text-muted transition-colors hover:text-foreground">
                Saved drafts
              </Link>
            ) : (
              <Link href="/explore/create-hook?drafts=1" className="ml-auto text-sm text-muted transition-colors hover:text-foreground">
                Saved drafts
              </Link>
            )
          ) : null}
        </>
      );

      const railResultsContent =
        clips.source || sourcePreview ? (
          <div className="space-y-3 rounded-xl border border-border/75 bg-card p-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground-strong">
                {clips.source?.title ?? sourcePreview?.name ?? "Selected video"}
              </p>
              <p className="text-xs text-muted">
                {run?.results.length && run.results.length > 1
                  ? `${run.results.length} generated versions — compare in Step 1`
                  : "Active video in this workflow"}
              </p>
            </div>
            <WorkflowMediaPlayer
              asset={
                clips.source
                  ? {
                      name: clips.source.title,
                      url: clips.source.url,
                      duration: clips.source.durationSeconds,
                      width: clips.source.width ?? undefined,
                      height: clips.source.height ?? undefined,
                    }
                  : sourcePreview!
              }
              kind="video"
              label="Active workflow video preview"
              className="mx-auto max-h-[380px] w-auto max-w-full rounded-lg object-contain"
            />
            <div className="flex flex-wrap gap-2">
              {showTalkingHeadReview ? (
                <Button type="button" size="sm" variant="outline" className="flex-1" onClick={() => openAndJumpToStep("create")}>
                  Review in Step 1
                </Button>
              ) : null}
              <Button type="button" size="sm" variant="outline" className="flex-1" onClick={() => openAndJumpToStep("edit")}>
                Edit in Step 2
              </Button>
              <Button type="button" size="sm" className="flex-1" onClick={() => openAndJumpToStep("schedule")}>
                Schedule
              </Button>
            </div>
          </div>
        ) : run?.busy ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border/75 bg-card/60 px-4 py-10 text-center">
            <p className="m-0 text-sm font-medium text-foreground">Generating your video…</p>
            <p className="m-0 max-w-xs text-xs leading-5 text-muted">
              Live progress and results appear directly in Step 1.
            </p>
            <Button type="button" size="sm" variant="outline" onClick={() => openAndJumpToStep("create")}>
              View in Step 1
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border/80 bg-card/50 px-4 py-10 text-center">
            <p className="m-0 text-sm font-medium text-foreground">No generated videos yet</p>
            <p className="m-0 max-w-xs text-xs leading-5 text-muted">
              {isCutoutWorkflow
                ? "Generate a cutout explainer in Step 1, or pick an earlier clip from History."
                : "Pick a viral reference or write your script in Step 1, then generate your video."}
            </p>
            {generationEnabled ? (
              <Button type="button" size="sm" variant="outline" disabled={Boolean(run?.busy)} onClick={openHistoryPicker}>
                Open History
              </Button>
            ) : null}
          </div>
        );

      const cutoutCombinedOpen = isCutoutWorkflow && (stepOpen.edit || stepOpen.schedule || section === "edit" || section === "schedule");
      const schedulePanelActive = isCutoutWorkflow ? cutoutCombinedOpen : (stepOpen.schedule || section === "schedule");

      const isAvatarBackgroundMode =
        isCutoutWorkflow || activeAvatarMode === "talk_demo" || activeAvatarMode === "sandwich";

      const libraryRail = (
        <ExploreLibraryRail
          ownerId={ownerId}
          localPreview={!generationEnabled}
          activeTab={railTab}
          drawerMode="all"
          viralLabel="Viral library"
          hideAudioTab
          collapseSecondaryTabs={deskEditTab}
          editTab={
            deskEditTab
              ? {
                  label: "Edit and schedule",
                  active: activeStepId === "step-edit",
                  onSelect: () => handleJumpToStep("step-edit"),
                  attachPane: setEditPaneSlot,
                }
              : undefined
          }
          onTabChange={(next) => {
            if (deskEditTab && section !== "create") changeSection("create");
            setRailTab(next);
            if (next === "viral") {
              setCreateView("references");
              setShowGenerationResults(false);
            } else if (next === "results") {
              setCreateView("videos");
            }
          }}
          viralContent={
            <TalkingHeadReferences
              layout="rail"
              workflowVariant={workflowVariant}
              previewUnlimited={Boolean(previewReferences && !generationEnabled)}
              startingFrameEnabled={startingFrameEnabled}
              ownerId={ownerId}
              items={galleryReferenceItems}
              loading={!previewReferences && references.query.isPending && generationEnabled}
              failed={!previewReferences && references.query.isError}
              selectedId={autoReferenceId ?? startingFrame?.referenceId ?? references.selectedId}
              model={generationSettings.model}
              disabled={Boolean(run?.busy || videoReference.loading || !frameSelection.ready)}
              onChoose={id => {
                const reference = galleryReferenceItems.find(item => item.id === id);
                if (!reference || reference.mediaLocked) return;
                if (reference.sourceSha256 || reference.fromUnifiedLibrary) {
                  selectAutoTalkingHeadReference(reference);
                  setDrawerOpen(false);
                  openAndJumpToStep("create");
                  return;
                }
                if (!startingFrameEnabled) {
                  void references.choose(id);
                  setDrawerOpen(false);
                  openAndJumpToStep("create");
                  return;
                }
                if (reference) {
                  const preparationDraftId = startingFrame?.referenceId === id ? startingFrame.draftId : draftId ?? preparationDrafts.current.get(id) ?? crypto.randomUUID();
                  preparationDrafts.current.set(id, preparationDraftId);
                  setDrawerOpen(false);
                  setPreparation({ reference, draftId: preparationDraftId });
                }
              }}
              onRetry={() => { void references.query.refetch(); }}
              onStartCutout={isCutoutWorkflow ? () => {
                setDrawerOpen(false);
                openAndJumpToStep("create");
                // Bring the demo upload (or, once a demo is added, the script) into view and focus it;
                // the file picker itself still opens only on the user's own click.
                window.requestAnimationFrame(() => {
                  const target = document.querySelector<HTMLElement>("[data-cutout-demo-upload]") ?? document.querySelector<HTMLElement>('textarea[name="talkingHeadSpokenScript"]');
                  target?.scrollIntoView({ block: "center", behavior: "smooth" });
                  target?.focus({ preventScroll: true });
                });
              } : undefined}
            />
          }
          resultsContent={railResultsContent}
          resultsCount={run?.results.length ? run.results.length : clips.source ? 1 : undefined}
          headerExtra={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 rounded-lg px-2 text-xs"
              disabled={!generationEnabled || Boolean(run?.busy)}
              onClick={openHistoryPicker}
            >
              <History className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
              <span>History</span>
            </Button>
          }
          onSelectPhoto={
            ownerId && !startingFrame && (trackedCreator.chooseInfluencerImage || trackedCreator.chooseSavedImage)
              ? (photo) => {
                  if (run?.busy || creator.loading) return;
                  videoSelection.setMode("generate");
                  if (photo.kind === "influencer") {
                    void trackedCreator.chooseInfluencerImage?.(photo.id, ownerId);
                  } else if (photo.asset) {
                    void trackedCreator.chooseSavedImage?.(photo.asset, ownerId);
                  }
                  openAndJumpToStep("create");
                  setDrawerOpen(false);
                }
              : undefined
          }
          canSelectDemoVideo={(asset) =>
            isAvatarBackgroundMode ? true : asset.sourceType === "demo_upload"
          }
          onSelectDemoVideo={
            generationEnabled
              ? (asset) => {
                  if (openingReplacementPending || selection.busy || demo.loading || finish.edit.busy || clips.busy) return;
                  if (isAvatarBackgroundMode) {
                    chooseSavedAvatarBackground(asset);
                    // Open Step 1 and close drawer whether accepted or rejected so inline feedback/error is visible.
                    openAndJumpToStep("create");
                    setDrawerOpen(false);
                    return;
                  }
                  const accepted = chooseDemoAsset(asset);
                  if (accepted) {
                    openAndJumpToStep("edit");
                    setDrawerOpen(false);
                  }
                }
              : undefined
          }
          onSelectVideo={
            generationEnabled
              ? (asset) => {
                  if (openingReplacementPending || selection.busy || Boolean(run?.busy)) return;
                  // Switch to assets mode first so any validation error surfaces in WorkflowVideoSourceSection.
                  videoSelection.setMode("assets");
                  const accepted = videoSelection.selectAsset(asset);
                  setDrawerOpen(false);
                  if (accepted) {
                    setCreateView("videos");
                    setShowGenerationResults(false);
                    openAndJumpToStep("edit");
                  } else {
                    openAndJumpToStep("create");
                  }
                }
              : undefined
          }
        />
      );

      const firstDemoItem = avatarBackgroundMedia[0] ?? null;
      const stagePresenterUrl = creator.assets[0]?.url ?? creator.asset?.url ?? null;
      const stagePresenterLabel = creator.assets[0]?.name ?? creator.asset?.name ?? null;
      const stageDemoUrl = firstDemoItem?.url ?? clips.demoSource?.url ?? demo.asset?.url ?? null;
      const stageDemoKind: "video" | "image" = firstDemoItem?.kind === "image" ? "image" : "video";
      const stageDemoLabel = firstDemoItem?.name ?? clips.demoSource?.title ?? demo.asset?.name ?? null;
      const stageReadyVideoUrl = finish.output?.url ?? clips.source?.url ?? sourcePreview?.url ?? null;
      const stageReadyVideoLabel = finish.output
        ? "Final video ready"
        : clips.source?.title ?? sourcePreview?.name ?? null;
      const showTalkingHeadSceneToggle = !isCutoutWorkflow && activeAvatarMode !== "full" && !stageReadyVideoUrl;

      const stagePreviewProps = {
        mode: (isCutoutWorkflow ? "cutout" : "talking_head") as "cutout" | "talking_head",
        readyVideoUrl: stageReadyVideoUrl,
        readyVideoLabel: stageReadyVideoLabel,
        presenterImageUrl: stagePresenterUrl,
        presenterLabel: stagePresenterLabel,
        demoMediaUrl: stageDemoUrl,
        demoMediaKind: stageDemoKind,
        demoMediaLabel: stageDemoLabel,
        referencePosterUrl: autoReference?.posterUrl ?? null,
        referenceTitle: autoReference?.title ?? null,
        captionText:
          !isCutoutWorkflow && talkingHeadStageScene === "demo"
            ? demoScript
            : instructions,
        showCaption: isCutoutWorkflow ? (cutoutStyle === "silent_reaction" || burnCaptions) : burnCaptions,
        cutoutLayout,
        cutoutSilent: isCutoutWorkflow && cutoutStyle === "silent_reaction",
        talkingHeadScene: (showTalkingHeadSceneToggle ? talkingHeadStageScene : "hook") as "hook" | "demo",
        demoAudioLabel: demoAudioMode === "original" ? "Demo sound" : "AI voice",
        onClickEmptyViral: () => {
          setRailTab("viral");
          setCreateView("references");
          setShowGenerationResults(false);
          setDrawerOpen(true);
        },
      };
      const hasStagePreviewContent = Boolean(
        isCutoutWorkflow ||
          stageReadyVideoUrl ||
          stagePresenterUrl ||
          stageDemoUrl ||
          autoReference?.posterUrl,
      );
      const livingStage = <ExploreStagePreview {...stagePreviewProps} />;
      const compactLivingStage = <ExploreStagePreview {...stagePreviewProps} variant="compact" />;

      const livingStageControls = isCutoutWorkflow && !stageReadyVideoUrl ? (
        <div
          role="group"
          aria-label="Cutout presenter position"
          data-stage-cutout-position
          className="inline-flex items-center rounded-full border border-border/75 bg-card p-0.5 text-xs"
        >
          {(
            [
              { id: "bottom_right_fixed", label: "Right" },
              { id: "bottom_left_fixed", label: "Left" },
              { id: "bottom_center_fixed", label: "Center" },
            ] as const
          ).map((opt) => {
            const active = cutoutLayout === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={Boolean(run?.busy)}
                aria-pressed={active}
                onClick={() => changeCutoutLayout(opt.id)}
                className={cn(
                  "rounded-full px-3 py-1 font-medium transition-colors",
                  active
                    ? "bg-foreground-strong text-background"
                    : "text-muted hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      ) : showTalkingHeadSceneToggle ? (
        <div
          role="group"
          aria-label="Preview part"
          data-stage-scene-toggle
          className="inline-flex items-center rounded-full border border-border/75 bg-card p-0.5 text-xs"
        >
          <button
            type="button"
            aria-pressed={talkingHeadStageScene === "hook"}
            onClick={() => setTalkingHeadStageScene("hook")}
            className={cn(
              "rounded-full px-3 py-1 font-medium transition-colors",
              talkingHeadStageScene === "hook"
                ? "bg-foreground-strong text-background"
                : "text-muted hover:text-foreground",
            )}
          >
            1. Hook
          </button>
          <button
            type="button"
            aria-pressed={talkingHeadStageScene === "demo"}
            onClick={() => setTalkingHeadStageScene("demo")}
            className={cn(
              "rounded-full px-3 py-1 font-medium transition-colors",
              talkingHeadStageScene === "demo"
                ? "bg-foreground-strong text-background"
                : "text-muted hover:text-foreground",
            )}
          >
            2. Demo
          </button>
        </div>
      ) : null;

      return (
        <div ref={workspaceRef} data-hook-first-screen className={cn(studio.studio, creation.shell, "min-w-0")}>
          <SourceAndResultSync
            sourceId={clips.source?.id ?? null}
            resultsCount={run?.results.length ?? 0}
            onNewSource={handleNewSourceSync}
            onResultsReady={handleResultsReadySync}
          />
          <ExploreStudioShell
            activeFormat={isCutoutWorkflow ? "cutout" : "talking_head"}
            pageTitle={workflowTitle}
            backHref={clips.editing ? undefined : (generationEnabled ? "/explore" : "/explore?preview=1")}
            onBackClick={
              clips.editing
                ? clips.closeEditor
                : dirty
                  ? () => {
                      if (window.confirm("Leave this workflow? Your local changes are not saved.")) {
                        window.location.assign(generationEnabled ? "/explore" : "/explore?preview=1");
                      }
                    }
                  : undefined
            }
            backLabel={clips.editing ? "Back to videos overview" : "Back to Explore"}
            fullFocus={clips.editing}
            topBarActions={topBarActions}
            steps={deskEditTab ? undefined : studioSteps}
            dockAllSteps={deskEditTab}
            activeStepId={activeStepId}
            onJumpToStep={handleJumpToStep}
            onPrefetchStep={(stepId) => {
              if (stepId === "step-edit") {
                prefetchEditStepChunks();
                if (isCutoutWorkflow) prefetchScheduleStepChunks();
              } else if (stepId === "step-schedule") {
                prefetchScheduleStepChunks();
              }
            }}
            stage={section === "create" && hasStagePreviewContent ? livingStage : undefined}
            compactStage={section === "create" && hasStagePreviewContent ? compactLivingStage : undefined}
            stageControls={section === "create" && hasStagePreviewContent ? livingStageControls : undefined}
            railOpen={drawerOpen}
            onRailOpenChange={setDrawerOpen}
            activeDrawerSection={railTab === "viral" ? "viral" : "library"}
            hasViralDrawer
            onOpenViralDrawer={() => {
              if (!isCutoutWorkflow && schedulePanelActive) closeScheduleSidebar();
              setRailTab("viral");
              setCreateView("references");
              setShowGenerationResults(false);
            }}
            onOpenLibraryDrawer={() => {
              if (!isCutoutWorkflow && schedulePanelActive) closeScheduleSidebar();
              if (railTab === "viral") {
                setRailTab(run?.results.length || clips.source ? "results" : ownerId && !startingFrame ? "photos" : "videos");
              }
            }}
            scheduleSidebarOpen={!isCutoutWorkflow && schedulePanelActive}
            onToggleScheduleSidebar={
              isCutoutWorkflow
                ? undefined
                : () => {
                    if (schedulePanelActive) closeScheduleSidebar();
                    else openAndJumpToStep("schedule");
                  }
            }
            onPrefetchScheduleSidebar={isCutoutWorkflow ? undefined : prefetchScheduleStepChunks}
            library={libraryRail}
            libraryLabel={railTab === "viral" ? "Viral library" : "Your library"}
          >
            {Object.keys(recovery.problems).length ? (
              <div className="space-y-2 rounded-xl border border-destructive/40 bg-card p-4 text-sm" role="alert">
                <p className="m-0">{Object.values(recovery.problems).join(" ")}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={recovery.retry}>Retry recovery</Button>
                  {recovery.problems.source ? (
                    <Button type="button" size="sm" variant="ghost" onClick={() => { selection.clearSelection(); recovery.clearMedia("source"); }}>
                      Remove unavailable video
                    </Button>
                  ) : null}
                  {recovery.problems.demo ? (
                    <Button type="button" size="sm" variant="ghost" onClick={removeDemo}>
                      Remove unavailable demo
                    </Button>
                  ) : null}
                  {recovery.problems.demoAudio ? (
                    <Button type="button" size="sm" variant="ghost" onClick={removeDemoAudio}>
                      Remove unavailable audio
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Focused clip editor: stays mounted for FormatVideoEditor portals, revealed in fullFocus mode. */}
            <div
              data-focused-clip-editor
              className={
                clips.editing
                  ? "grid min-w-0 grid-cols-1 items-stretch gap-6 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]"
                  : "hidden"
              }
            >
              <div className="min-w-0">
                {clips.preview}
              </div>
              <div data-inspector-sheet="true" className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border/80 bg-card p-5">
                <div data-workflow-edit-actions className="flex flex-wrap items-center justify-end gap-2 pb-1">
                  {clips.actions}
                </div>
                <div data-workflow-section-content className="min-w-0">
                  {clips.controls}
                </div>
              </div>
            </div>

            {/* 3 permanently mounted numbered step cards so scripts, uploads, polling, and drafts never reset. */}
            <div
              data-workflow-steps-stack
              data-cutout-combined-edit-schedule={cutoutCombinedOpen && !deskEditTab ? "true" : undefined}
              hidden={clips.editing || undefined}
              className={
                clips.editing
                  ? "hidden"
                  : cutoutCombinedOpen && !deskEditTab
                    ? "grid min-w-0 grid-cols-1 items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(430px,500px)]"
                    : "flex min-w-0 flex-col gap-3.5"
              }
            >
              <WorkflowStepCard
                id="step-create"
                stepNumber={1}
                title={isCutoutWorkflow ? "Create cutout video" : "Create talking head"}
                subtitle={isCutoutWorkflow ? "Pick a cutout style, presenter, demo, and script" : "Choose a viral reference or build from scratch"}
                summary={step1Summary}
                done={Boolean(clips.source)}
                open={stepOpen.create || deskEditTab}
                active={section === "create"}
                onOpenChange={(open) => {
                  setStepOpen((prev) => ({ ...prev, create: open }));
                  if (open) changeSection("create");
                }}
                footer={step1Footer}
              >
                <WorkflowVideoSourceSection kind="hook" label={isCutoutWorkflow ? "Cutout video" : "Talking head video"} presentation={isCutoutWorkflow ? "compact" : "classic"} hideHeading selection={videoSelection} />
                <div className={creation.generationFields} hidden={selection.mode !== "generate"}>
                  {autoReferencePending ? (
                    <p role="status" className="py-4 text-xs text-muted">Restoring your selected {referenceKindLabel} reference…</p>
                  ) : autoReferenceError ? (
                    <div role="alert" className="space-y-2 rounded-xl border border-border p-3 text-xs">
                      <p className="text-destructive">{autoReferenceError}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        {autoReferenceLocked ? (
                          <Link href="/pricing" className="inline-flex h-8 items-center justify-center rounded-lg bg-foreground px-3 text-xs font-semibold text-background transition-opacity hover:opacity-90">
                            Upgrade
                          </Link>
                        ) : (
                          <Button type="button" variant="outline" size="sm" onClick={() => { void references.query.refetch(); }}>Retry</Button>
                        )}
                        <Button type="button" variant="ghost" size="sm" onClick={clearAutoTalkingHeadReference}>Clear reference</Button>
                      </div>
                    </div>
                  ) : useAvatar6Composer ? (
                    <TalkingHeadAutoComposer
                      key={`${workflowVariant}:${ownerId ?? "guest"}:${autoReference?.id ?? "from-scratch"}`}
                      workflowVariant={workflowVariant}
                      reference={autoReference}
                      ownerId={ownerId}
                      draftId={draftId}
                      script={instructions}
                      onScriptChange={handleAutoScriptChange}
                      avatarMode={activeAvatarMode}
                      onAvatarModeChange={isCutoutWorkflow ? undefined : changeAvatarMode}
                      sceneSetting={sceneSetting}
                      onSceneSettingChange={changeSceneSetting}
                      scriptVariants={scriptVariants}
                      activeVariantIndex={activeVariantIndex}
                      generateAllVariants={generateAllVariants}
                      onApplyScriptVariants={applyScriptVariants}
                      onSelectScriptVariant={selectScriptVariant}
                      onGenerateAllVariantsChange={handleGenerateAllVariantsChange}
                      onClearScriptVariants={clearScriptVariants}
                      voiceId={voiceId}
                      onVoiceIdChange={changeVoiceId}
                      voiceSpeed={effectiveAvatarVoiceSpeed}
                      onVoiceSpeedChange={changeVoiceSpeed}
                      demoScript={demoScript}
                      onDemoScriptChange={changeDemoScript}
                      outroScript={outroScript}
                      onOutroScriptChange={changeOutroScript}
                      cutoutLayout={cutoutLayout}
                      onCutoutLayoutChange={changeCutoutLayout}
                      cutoutOutline={cutoutOutline}
                      onCutoutOutlineChange={changeCutoutOutline}
                      cutoutStyle={cutoutStyle}
                      onCutoutStyleChange={isCutoutWorkflow ? changeCutoutStyle : undefined}
                      reactionMotionPrompt={reactionMotionPrompt}
                      onReactionMotionPromptChange={isCutoutWorkflow ? changeReactionMotionPrompt : undefined}
                      reactionDurationSeconds={reactionDurationSeconds}
                      onReactionDurationSecondsChange={isCutoutWorkflow ? changeReactionDurationSeconds : undefined}
                      cutoutEndsAtSplit={cutoutEndsAtSplit}
                      onCutoutEndsAtSplitChange={isCutoutWorkflow ? changeCutoutEndsAtSplit : undefined}
                      usePairedAudio={usePairedAudio}
                      onUsePairedAudioChange={isCutoutWorkflow ? changeUsePairedAudio : undefined}
                      textOverlayBeats={textOverlayBeats}
                      onTextOverlayBeatsChange={isCutoutWorkflow ? changeTextOverlayBeats : undefined}
                      targetDurationSeconds={targetDuration}
                      onTargetDurationChange={changeTargetDuration}
                      demoDurationSeconds={demoDuration}
                      onDemoDurationChange={changeDemoDuration}
                      demoAudioMode={demoAudioMode}
                      onDemoAudioModeChange={changeDemoAudioMode}
                      sourceAudioMotionSpec={sourceAudioMotionSpec}
                      sourceAudioMode={sourceAudioMode}
                      onSourceAudioModeChange={isCutoutWorkflow ? undefined : changeSourceAudioMode}
                      demoNotes={demoNotes}
                      onDemoNotesChange={changeDemoNotes}
                      burnCaptions={burnCaptions}
                      onBurnCaptionsChange={changeBurnCaptions}
                      captionStyle={captionStyle}
                      onCaptionStyleChange={changeCaptionStyle}
                      backgroundMedia={avatarBackgroundMedia}
                      onAddBackgroundFiles={addAvatarBackgroundFiles}
                      onChooseSavedBackground={generationEnabled ? () => setAssetTarget("avatar_bg") : undefined}
                      onRemoveBackgroundItem={removeAvatarBackgroundItem}
                      onUpdateBackgroundItem={updateAvatarBackgroundItem}
                      onBeatLineChange={updateAvatarBackgroundBeatLine}
                      onDuplicateBackgroundSlice={duplicateAvatarBackgroundSlice}
                      onMoveBackgroundItem={moveAvatarBackgroundItem}
                      onReplaceBackgroundMedia={replaceAvatarBackgroundMedia}
                      backgroundError={avatarBackgroundError}
                      soundOn={autoSound}
                      onSoundChange={changeAutoSound}
                      deliveryStyle={autoDeliveryStyle}
                      onDeliveryStyleChange={changeAutoDeliveryStyle}
                      creator={trackedCreator}
                      audio={hookAudio}
                      audioMode={audioMode}
                      onAudioModeChange={setAudioMode}
                      generationSettings={generation.settings}
                      onGenerationSettingsChange={generation.changeSettings}
                      onChangeReference={() => {
                        setCreateView("references");
                        setShowGenerationResults(false);
                        setRailTab("viral");
                        setDrawerOpen(true);
                      }}
                      onClearReference={clearAutoTalkingHeadReference}
                      onCustomizeStartingFrame={startingFrameEnabled && autoReference && !autoReference.fromUnifiedLibrary ? () => {
                        const preparationDraftId = draftId ?? preparationDrafts.current.get(autoReference.id) ?? crypto.randomUUID();
                        preparationDrafts.current.set(autoReference.id, preparationDraftId);
                        setPreparation({ reference: autoReference, draftId: preparationDraftId });
                      } : undefined}
                      hideInlineCutoutPosition={isCutoutWorkflow}
                      onActiveScriptPartChange={(part) => setTalkingHeadStageScene(part === "demo" ? "demo" : "hook")}
                      disabled={Boolean(run?.busy)}
                    />
                  ) : (
                    <HookWorkflowComposer onStartingFrameSelect={startingFrameEnabled ? selectStartingFrame : undefined} onStartingFramePendingChange={setFacePending} onStartingFrameErrorChange={setFaceError} ownerId={ownerId} startingFrameMode={Boolean(startingFrame)} startingFrameControl={startingFrame || !frameSelection.ready || frameSelection.error ? <>
                      {!frameSelection.ready || frameSelection.error ? <div className="space-y-2" role={frameSelection.error ? "alert" : "status"}><p>{frameSelection.error ?? "Restoring your starting frame…"}</p>{frameSelection.error ? <><Button type="button" variant="outline" onClick={frameSelection.retry}>Retry</Button><Button type="button" variant="ghost" onClick={() => frameSelection.setFrame(null)}>Clear saved starting frame</Button></> : null}</div> : null}
                      {startingFrame ? <StartingFrameAnimationReferences compact frame={startingFrame} model={generation.settings.model} photos={facePhotos} onPhotosChange={photos => { framePhotos.remember(photos); setFacePhotoSelection({ key: photoKey, photos }); setFaceError(null); }} ownerId={ownerId ?? undefined} preview={!generationEnabled} active={stepOpen.create || section === "create"} disabled={Boolean(run?.busy || !frameSelection.ready)} onPendingChange={setFacePending} onErrorChange={setFaceError}
                        onSelectFrame={selectStartingFrame} onClearFrame={() => { frameSelection.setFrame(null); setFacePhotoSelection({ key: null, photos: [] }); setFaceError(null); }}
                        onPrepareFrame={startingFrame.jobId ? () => { const reference = references.query.data?.find(item => item.id === startingFrame.referenceId); if (reference) setPreparation({ reference, draftId: startingFrame.draftId }); } : undefined} /> : null}
                    </> : undefined} startingFrameSoundControl={startingFrame ? <button type="button" role="switch" aria-label="Generate sound" aria-checked={startingFrame.generateAudio} disabled={run?.busy} onClick={() => frameSelection.setFrame({ ...startingFrame, generateAudio: !startingFrame.generateAudio })} className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2 text-xs focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50", startingFrame.generateAudio ? "text-primary" : "text-muted")}>
                      {startingFrame.generateAudio ? <Volume2 className="size-4" aria-hidden="true" /> : <VolumeX className="size-4" aria-hidden="true" />}Sound {startingFrame.generateAudio ? "on" : "off"}
                    </button> : undefined} promptInvitation={promptInvitation ? { ...promptInvitation, disabled: Boolean(run?.busy || !frameSelection.ready) } : undefined} referenceInstructions={startingFrame ? { value: frameDirections ?? "", defaultValue: references.query.data?.find(item => item.id === startingFrame.referenceId)?.generationPrompt, onChange: changeFrameDirections } : references.selectedId ? { value: references.instructions, defaultValue: references.query.data?.find(item => item.id === references.selectedId)?.generationPrompt, onChange: references.changeInstructions } : undefined} instructions={instructions} spokenScriptMode={Boolean(startingFrame && scriptMode)} spokenScriptReview={startingFrame && scriptMode ? { reviewed: scriptReviewed && scriptMatchesSource, onChange: reviewScript } : undefined} onInstructionsChange={setInstructions} creator={creator} imageReferences={creator} videoReference={videoReference} generationSettings={generation.settings} onGenerationSettingsChange={patch => {
                      if (startingFrame && patch.model) { generation.changeSettings({ ...patch, duration: hookStartingFrameDefaultDuration(patch.model) }); }
                      else generation.changeSettings(patch);
                    }} audioLabel="Talking head audio" audio={hookAudio} audioMode={audioMode} onAudioModeChange={setAudioMode} />
                  )}
                  {!autoReference && references.selectedId ? <p role="status" className="mt-2 text-xs leading-5 text-muted">Reference: {references.query.data?.find(item => item.id === references.selectedId)?.durationSeconds.toFixed(1) ?? "…"}s · Generation: {generation.settings.duration}s. The selected model’s supported durations apply.</p> : null}
                  {!autoReference && references.selectedId && videoReference.error ? <div className="space-y-2"><p role="alert" className="text-xs text-destructive">{videoReference.error}</p><Button type="button" variant="outline" size="sm" onClick={references.retry}>Retry reference</Button><Button type="button" variant="ghost" size="sm" onClick={videoReference.remove}>Remove reference</Button></div> : null}
                  {referenceReview ? <div className="mt-3 space-y-2"><p role="alert" className="text-xs leading-5 text-muted">Your generation references were local files. Choose them again, then confirm the current references. Your saved video remains available.</p><Button type="button" size="sm" variant="outline" disabled={creator.loading || videoReference.loading || hookAudio.loading} onClick={() => { setReferenceReview(false); updateSession(previous => ({ ...previous, localReferences: hasLocalReferences })); }}>{hasLocalReferences ? "Use current references" : "Continue without references"}</Button></div> : null}
                </div>

                <WorkflowFeedback
                  id="hook-preview-limits"
                  className={!createAction && activeGeneration?.error ? "space-y-1.5 rounded-xl border border-destructive/40 bg-destructive/5 p-3" : "sr-only"}
                >
                  <p role="status" className="sr-only">
                    {createAction
                      ? createAction.message
                      : activeGeneration
                        ? activeGeneration.message
                        : <>Local preview · not saved or connected.<span className="sr-only"> Generation, music, subtitles and scheduling are not connected. Video rendering is also not connected.</span></>}
                  </p>
                  {!createAction && activeGeneration?.error ? (
                    <div className="space-y-1.5">
                      <p role="alert" className="m-0 text-xs leading-5 text-destructive">{activeGeneration.error}</p>
                      <Button type="button" variant="ghost" className="h-7 px-2 text-xs" onClick={activeGeneration.refreshStatus}>Refresh status</Button>
                    </div>
                  ) : null}
                </WorkflowFeedback>

                {showTalkingHeadReview ? (
                  <div className="mt-1 min-w-0 rounded-xl border border-border/75 bg-background/40" data-inline-generation-review>
                    <TalkingHeadResultReview
                      generation={generationView ?? undefined}
                      onContinue={() => openAndJumpToStep("edit")}
                      includesDemo={singleClipMode}
                      onSchedule={() => openAndJumpToStep("schedule")}
                    />
                  </div>
                ) : null}
              </WorkflowStepCard>

              {(() => {
                const editCard = (
              <WorkflowStepCard
                id="step-edit"
                stepNumber={2}
                title={isCutoutWorkflow ? "Edit & Schedule" : singleClipMode ? "Edit, captions & music" : "Demo, captions & edit"}
                subtitle={isCutoutWorkflow ? "Review your cutout video, adjust optional music or pop-ups, and schedule right away" : singleClipMode ? "Fine-tune trim, captions, background music, and pop-ups" : "Attach a demo clip, add captions, music, or pop-ups"}
                summary={step2Summary}
                done={isCutoutWorkflow ? Boolean(finish.schedule.completed) : Boolean(finish.output || hasDemoClip)}
                open={isCutoutWorkflow ? cutoutCombinedOpen : stepOpen.edit}
                active={isCutoutWorkflow ? cutoutCombinedOpen : section === "edit"}
                onOpenChange={(open) => {
                  setStepOpen((prev) => ({ ...prev, edit: open }));
                  if (open) changeSection("edit");
                }}
                footer={step2Footer}
              >
                {editStepMounted || stepOpen.edit || section === "edit" || cutoutCombinedOpen || Boolean(clips.source || finish.output || hasDemoClip) ? (() => {
                  // UGC-UI-20261209-STEP2-EDITOR-LAYOUT (option A): Talking Head shows one final preview beside the
                  // clip list, audio / pop-ups and Schedule. Cutout keeps its segment cards beside Schedule.
                  const compositionPanel = <WorkflowCompositionPanel compactMusicWhenOff={deskEditTab} videoLabel="Talking head" singleClipMode={singleClipMode} alreadyHasBurnedCaptions={alreadyHasBurnedCaptions} hideDemoUploadCard hideSubtitles demoSourceActions={<WorkflowClipSourceActions tone="neutral" library="content" label="demo video" triggerLabel={demo.asset ? "Change" : undefined} disabled={finish.edit.busy || clips.busy} onUpload={chooseDemo} onChooseAssets={() => setAssetTarget("demo")} />} connected={generationEnabled} ownerId={ownerId} options={finish.options} onOptionsChange={finish.setOptions} backgroundMusic={finish.music} backgroundAudioSources={HOOK_BACKGROUND_AUDIO_SOURCES} captions={{ ...finish.captions,
                    onOpen: () => workspaceRef.current?.querySelectorAll<HTMLMediaElement>("audio, video").forEach(player => player.pause()),
                    preview: <WorkflowScheduleWorkspace captionReview rawComposition editTabLabel={editTabLabel} openingLabelOverride={isCutoutWorkflow ? "Cutout video" : undefined} draft={scheduleDraft} source={clips.source} sourcePreview={sourcePreview} demoSource={clips.demoSource} demo={demo.asset} demoAudio={demoAudio.asset} demoAudioPlayback={demoAudioPlayback} openingPreview={clips.openingPreview} demoPreview={clips.demoPreview} demoFraming={clips.demoFraming} rawDemoFraming={currentFraming} options={finish.options} backgroundSource={finish.options.backgroundMusic ? finish.music.source : null} backgroundPlayback={finish.music.playback} captions={finish.captions.transcript} ownerId={ownerId} enabled={generationEnabled} previewDisabledReason={framingError ?? demoSelectionError ?? finish.music.selectionError} previewWarning={clips.error} blocks={effectiveTimelineBlocks} imageOverlays={activeImageOverlays} extraAssets={extraAssets.assetsById} /> }}
                    demoFramingEnabled={false} demoFraming={currentFraming} demoFramingError={framingError} onDemoFramingChange={frame => setDemoFraming(frame ? { frame, aspect: outputAspect } : null)} editingBusy={finish.edit?.busy}
                    outputAspect={outputAspect} demoSourceTiles demoSoundDetails onChooseSavedDemo={() => setAssetTarget("demo")}
                    demo={{ ...demo, choose: chooseDemo, remove: removeDemo }} demoAudio={{ ...demoAudio, remove: removeDemoAudio }} demoAudioPlayback={demoAudioPlayback} onDemoAudioPlaybackChange={setDemoAudioPlayback}
                    imageOverlaysSection={<WorkflowImageOverlaysPanel ownerId={ownerId} connected={generationEnabled} disabled={finish.edit.busy || clips.busy || !clips.source} durationMs={totalSequenceDurationMs} playheadMs={previewTimeMs} overlays={imageOverlays} assetsById={extraAssets.assetsById} selectedIndex={selectedOverlayIndex} onSelectIndex={setSelectedOverlayIndex} onSeek={requestPreviewSeek} onChange={changeImageOverlays} onRegisterAsset={extraAssets.registerAsset} />} />;
                  const editingComposition = <WorkflowScheduleWorkspace editingPreview rawComposition editTabLabel={editTabLabel} openingLabelOverride={isCutoutWorkflow ? "Cutout video" : undefined} draft={scheduleDraft} source={clips.source} sourcePreview={sourcePreview} demoSource={clips.demoSource} demo={demo.asset} demoAudio={demoAudio.asset} demoAudioPlayback={demoAudioPlayback} openingPreview={clips.openingPreview} demoPreview={clips.demoPreview} demoFraming={clips.demoFraming} rawDemoFraming={currentFraming} options={finish.options} backgroundSource={finish.options.backgroundMusic ? finish.music.source : null} backgroundPlayback={finish.music.playback} captions={finish.captions.transcript} ownerId={ownerId} enabled={generationEnabled} previewDisabledReason={framingError ?? demoSelectionError ?? finish.music.selectionError} previewWarning={clips.error} blocks={effectiveTimelineBlocks} imageOverlays={activeImageOverlays} extraAssets={extraAssets.assetsById} selectedImageOverlayIndex={selectedOverlayIndex} onSelectImageOverlay={setSelectedOverlayIndex} onImageOverlayMove={handleImageOverlayMove} onTimeChange={setPreviewTimeMs} seekRequest={seekRequest} />;
                  const hasCompositionExtras = finish.options.backgroundMusic || finish.options.subtitles || demoAudio.asset || Boolean(effectiveTimelineBlocks?.length) || imageOverlays.length > 0;
                  const editWorkspace = (layout: { scheduleAction?: ReactNode; compositionPreview?: ReactNode; finalPreview?: ReactNode; editorPanel?: ReactNode }) => (
                    <WorkflowEditWorkspace
                      kind="hook"
                      rawComposition
                      singleClipMode={singleClipMode} singleClipLabel={singleClipLabel}
                      hideScheduleAction={isCutoutWorkflow}
                      {...layout}
                      openingPreview={clips.openingPreview}
                      demoSegmentPreview={clips.demoPreview}
                      demo={{ ...demo, choose: chooseDemo, remove: removeDemo }}
                      demoAudio={demoAudio}
                      generatedVideo={clips.source}
                      sourcePreview={clips.source ? { name: clips.source.title, url: clips.source.url, duration: clips.source.durationSeconds } : sourcePreview}
                      onChangeSource={() => openAndJumpToStep("create")}
                      sourceActions={<><WorkflowClipSourceActions tone="neutral" label="hook video" triggerLabel={sourcePreview ? "Change" : undefined} disabled={openingReplacementPending || selection.busy || finish.edit.busy || clips.busy || Boolean(run?.busy)} onUpload={replaceOpening} onChooseAssets={() => { setReplacementError(null); setAssetTarget("opening"); }} onGenerate={() => { videoSelection.setMode("generate"); setCreateView("references"); setRailTab("viral"); openAndJumpToStep("create"); }} />{replacementError ? <p role="alert" className="w-full text-xs text-destructive">{replacementError}</p> : null}</>}
                      demoSourceActions={<WorkflowClipSourceActions tone="neutral" library="content" label="demo video" triggerLabel={demo.asset || clips.demoSource ? "Change" : undefined} disabled={finish.edit.busy || clips.busy} onUpload={chooseDemo} onChooseAssets={() => setAssetTarget("demo")} />}
                      finishedVideo={finish.output}
                      demoFraming={clips.demoFraming}
                      demoPreview={clips.demoSource ? { name: clips.demoSource.title, url: clips.demoSource.url, duration: clips.demoSource.durationSeconds } : undefined}
                      onEditSource={clips.openOpening ? () => { changeSection("edit"); clips.openOpening?.(); } : undefined}
                      onEditDemo={clips.openDemo ? () => { changeSection("edit"); void clips.openDemo?.(); } : undefined}
                      editingBusy={finish.edit.busy || clips.busy}
                      sequenceStrip={Boolean(clips.source) ? <WorkflowBlockStrip ownerId={ownerId} connected={generationEnabled} disabled={finish.edit.busy || clips.busy} hasOpening={Boolean(clips.source)} hasDemo={hasDemoClip} openingTitle={clips.source?.title} openingDurationSeconds={openingDurationMs / 1000} demoTitle={clips.demoSource?.title ?? demo.asset?.name} demoDurationSeconds={hasDemoClip ? demoDurationMs / 1000 : null} blocks={effectiveTimelineBlocks} assetsById={extraAssets.assetsById} onChange={changeTimelineBlocks} onRegisterAsset={extraAssets.registerAsset} /> : undefined}
                    />
                  );
                  if (!isCutoutWorkflow) return editWorkspace({
                    finalPreview: clips.source || sourcePreview ? editingComposition : null,
                    editorPanel: <div data-inspector-sheet="true" className="flex min-w-0 flex-col" style={{ containerName: "workflow-form", containerType: "inline-size" }}>
                      <div className="px-5 pt-4"><h3 className="text-sm font-semibold text-foreground-strong">Audio &amp; pop-ups</h3></div>
                      {compositionPanel}
                      <div data-inspector-schedule-footer className="border-t border-border/60 px-5 py-4">{renderTalkingHeadScheduleButton("h-11 w-full")}{talkingHeadScheduleBlockedReason ? <p data-schedule-blocked-reason className="m-0 mt-2 text-center text-xs leading-4 text-muted">{talkingHeadScheduleBlockedReason}</p> : null}</div>
                    </div>,
                  });
                  return (
                    <div className="grid min-w-0 flex-1 grid-cols-1 items-stretch gap-5">
                      <div data-inspector-sheet="true" className={cn("order-2 flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border/80 bg-card", !clips.source && !finish.output && !sourcePreview && "hidden")} style={{ containerName: "workflow-form", containerType: "inline-size" }}>
                        <div className="border-b border-border/65 px-5 py-4">
                          <h3 className="text-sm font-semibold text-foreground-strong">Audio &amp; pop-ups</h3>
                          <p className="mt-0.5 text-xs text-muted">Optional background music and media overlays</p>
                        </div>
                        {compositionPanel}
                      </div>
                      <div className="flex min-w-0 flex-col">
                        {editWorkspace({ scheduleAction: <div className="lg:hidden">{renderTalkingHeadScheduleButton("h-11 px-5")}</div>, compositionPreview: hasCompositionExtras ? editingComposition : null })}
                      </div>
                    </div>
                  );
                })() : null}
              </WorkflowStepCard>
                );
                // UGC-UI-20261209-TH-EDIT-TAB-AND-MORE: the edit card (same React owner, state kept) is portaled
                // below into the right panel's "Edit and schedule" tab on desktop; phones keep it inline.
                const scheduleCard = (
              <WorkflowStepCard
                id="step-schedule"
                stepNumber={3}
                title="Schedule & publish"
                subtitle="Pick accounts, caption, and publish time"
                summary={step3Summary}
                done={Boolean(finish.schedule.completed)}
                open={isCutoutWorkflow ? cutoutCombinedOpen : schedulePanelActive}
                active={isCutoutWorkflow ? cutoutCombinedOpen : schedulePanelActive}
                className={isCutoutWorkflow ? "flex flex-col" : undefined}
                onOpenChange={(open) => {
                  if (!isCutoutWorkflow) {
                    if (open) openAndJumpToStep("schedule");
                    else closeScheduleSidebar();
                    return;
                  }
                  setStepOpen((prev) => ({ ...prev, schedule: open }));
                  if (open) {
                    changeSection("schedule");
                  } else if (section === "schedule") {
                    const fallback: WorkflowSection = stepOpen.edit ? "edit" : "create";
                    workspaceRef.current?.querySelectorAll<HTMLMediaElement>("audio, video").forEach(player => player.pause());
                    setSection(fallback);
                    updateSession(previous => ({ ...previous, section: fallback }));
                    const params = new URLSearchParams(window.location.search);
                    params.set("section", fallback);
                    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
                  }
                }}
              >
                {scheduleStepMounted || stepOpen.schedule || section === "schedule" || schedulePanelActive || Boolean(finish.pendingComposition || finish.schedule.completed) ? (
                <div data-section="schedule" className={isCutoutWorkflow ? cn(scheduleReview.panel, "flex min-w-0 flex-1 flex-col") : cn(scheduleReview.panel, "flex min-w-0 flex-1 flex-col gap-4")}>
                  <div data-cutout-schedule-sheet={isCutoutWorkflow ? "true" : undefined} className={isCutoutWorkflow ? "flex min-w-0 flex-1 flex-col space-y-2.5 rounded-2xl border border-border/80 bg-card px-5 py-4" : "flex min-w-0 flex-1 flex-col space-y-2.5"}>
                  {finish.pendingComposition && !finish.output && ownerId ? (
                    <PendingExploreSchedulePanel
                      owner={ownerId}
                      actionsTarget={scheduleActionsTarget}
                      scope={isCutoutWorkflow ? (draftId ? `cutout-explainer:${draftId}` : "cutout-explainer") : (draftId ? `talking-head-demo:${draftId}` : "talking-head-demo")}
                      onScheduled={recovery.complete}
                      composition={finish.pendingComposition}
                      draft={scheduleDraft}
                      onChange={setScheduleDraft}
                      timezone={scheduleDraft.timezone ?? timezone ?? "UTC"}
                      active={schedulePanelActive}
                      backLabel={isCutoutWorkflow ? "Back to Compose" : undefined}
                      onBackToEdit={() => openAndJumpToStep(isCutoutWorkflow ? "create" : "edit")}
                    />
                  ) : (
                    <div>
                      <WorkflowSchedulingPanel
                        ownerId={ownerId}
                        captionEnabled={generationEnabled && schedulePanelActive}
                        captionDefaultEnabled={generationEnabled && schedulePanelActive && !finish.schedule.busy && !finish.schedule.completed}
                        captionScope={isCutoutWorkflow ? (draftId ? `cutout:${draftId}` : "cutout") : (draftId ?? "talking-head")}
                        draft={scheduleDraft}
                        onChange={setScheduleDraft}
                        timezone={scheduleDraft.timezone ?? timezone}
                        presentation="review"
                        footerTarget={schedulePanelActive && !(finish.pendingComposition && !finish.output) ? scheduleActionsTarget : null}
                        footer={
                          <TalkingHeadScheduleActions
                            action={finish.schedule}
                            preparation={finish.output ? undefined : finish.edit}
                            outputReady={Boolean(finish.output)}
                            prepareDisabled={Boolean(scheduleAccountError) || !clips.source}
                            enabled={generationEnabled}
                            publishNow={scheduleDraft.publishMode === "now" || (!scheduleDraft.publishMode && !scheduleDraft.date && !scheduleDraft.time)}
                            backLabel={isCutoutWorkflow ? "Back to Compose" : undefined}
                            help={finish.output ? undefined : scheduleAccountError ?? (!clips.source ? (isCutoutWorkflow ? "Choose or generate a cutout video first." : "Choose or generate a talking-head video first.") : finish.edit.busy || finish.edit.processing ? "Preparing your final video. It will be scheduled when ready." : finish.edit.disabled ? finish.edit.message : "Choose your accounts and time, then click Post now.")}
                            onBackToEdit={() => openAndJumpToStep(isCutoutWorkflow ? "create" : "edit")}
                          />
                        }
                        accountsControl={
                          <WorkflowConnectedAccounts
                            enabled={generationEnabled}
                            active={schedulePanelActive}
                            ownerId={ownerId}
                            platforms={workflowSelectedPlatforms(scheduleDraft)}
                            selectedIds={workflowSelectedAccountIds(scheduleDraft)}
                            onSelect={(platform, id) => setScheduleDraft(current => selectWorkflowAccount(current, platform, id))}
                          />
                        }
                      />
                    </div>
                  )}
                  {!(finish.pendingComposition && !finish.output) ? <TalkingHeadScheduleSummary draft={scheduleDraft} timezone={scheduleDraft.timezone ?? timezone} /> : null}
                  <div ref={setScheduleActionsTarget} data-schedule-action-slot className="w-full pt-2" />
                  </div>
                  {schedulePanelActive && !isCutoutWorkflow && Boolean(finish.output) ? (
                    <div className="flex min-w-0 flex-col rounded-2xl border border-border/75 bg-card">
                      <WorkflowScheduleWorkspace
                        rawComposition
                        editTabLabel={editTabLabel}
                        openingLabelOverride={undefined}
                        draft={scheduleDraft}
                        finishedVideo={finish.output}
                        source={clips.source}
                        sourcePreview={sourcePreview}
                        demoSource={clips.demoSource}
                        demo={demo.asset}
                        demoAudio={demoAudio.asset}
                        demoAudioPlayback={demoAudioPlayback}
                        openingPreview={clips.openingPreview}
                        demoPreview={clips.demoPreview}
                        demoFraming={clips.demoFraming}
                        rawDemoFraming={currentFraming}
                        options={finish.options}
                        backgroundSource={finish.options.backgroundMusic ? finish.music.source : null}
                        backgroundPlayback={finish.music.playback}
                        captions={finish.captions.transcript}
                        ownerId={ownerId}
                        enabled={generationEnabled}
                        previewDisabledReason={framingError ?? demoSelectionError ?? finish.music.selectionError}
                        previewWarning={clips.error}
                        active={schedulePanelActive}
                        blocks={effectiveTimelineBlocks}
                        imageOverlays={activeImageOverlays}
                        extraAssets={extraAssets.assetsById}
                      />
                    </div>
                  ) : null}
                </div>
                ) : null}
              </WorkflowStepCard>
                );
                // UGC-UI-20261210-OLD-LAYOUT-STILL-ON-CUTOUT: desktop Cutout moves its Edit + Schedule pair
                // (same cards, same state) into the right panel's Edit tab: side by side when the pane is
                // at least 44rem wide (1280px+ laptops), stacked below that. Phones keep the inline layout.
                if (isCutoutWorkflow && deskEditTab && editPaneSlot) {
                  return createPortal(
                    <div data-cutout-edit-tab-pane className="@container min-w-0">
                      <div data-combined-edit-schedule="true" className="grid min-w-0 grid-cols-1 items-stretch gap-5 @min-[44rem]:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
                        {editCard}
                        {scheduleCard}
                      </div>
                    </div>,
                    editPaneSlot,
                  );
                }
                return (
                  <>
                    {deskEditTab && editPaneSlot ? createPortal(editCard, editPaneSlot) : editCard}
                    {isCutoutWorkflow ? scheduleCard : (
                      <ExploreScheduleSidebar
                        open={schedulePanelActive}
                        onOpenChange={(open) => { if (!open) closeScheduleSidebar(); }}
                        title="Schedule video"
                      >
                        {scheduleCard}
                      </ExploreScheduleSidebar>
                    )}
                  </>
                );
              })()}
            </div>
          </ExploreStudioShell>

          {preparation ? <HookStartingFrameWorkspace reference={preparation.reference} ownerId={generationEnabled ? ownerId : null} draftId={preparation.draftId} preparationFormat="talking_head" presentation="recreation" initialSection={preparation.initialSection} onClose={() => setPreparation(null)} onUseStartingFrame={approveStartingFrame}
            scriptSection={generationEnabled && ownerId && preparation.reference.sourceSha256 ? <TalkingHeadScriptSection key={`${ownerId}:${preparation.draftId}:${preparation.reference.id}`} ownerId={ownerId} referenceId={preparation.reference.id} sourceSha256={preparation.reference.sourceSha256} draftId={preparation.draftId} initialScript={instructions} preferInitialScript={scriptMode && canApplyPreparation && scriptMatchesSource} useSourceDraft={preparation.reference.durationSeconds > 4} targetDurationSeconds={preparationDuration} sceneDirections={canApplyPreparation ? frameDirections ?? preparation.reference.generationPrompt : preparation.reference.generationPrompt} onChange={onPreparationScriptChange} onApply={canApplyPreparation ? applyPreparation : undefined} /> : undefined} /> : null}
          {historyOpen || historyPickerMounted ? (
            <WorkflowVideoAssetPicker library="generation_history" workflow="talking_head" open={historyOpen} onOpenChange={setHistoryOpen} ownerId={ownerId} selectedId={source?.id} description={isCutoutWorkflow ? "Choose an earlier generated video. Your edits and script stay unchanged." : "Choose an earlier generated talking-head video. Your Demo and script stay unchanged."} onSelect={asset => { if (run?.busy || openingReplacementPending || selection.busy) return false; videoSelection.setMode("generate"); acceptAsset("source", asset, "generate"); setCreateView("videos"); setRailTab("results"); setShowGenerationResults(false); openAndJumpToStep("edit"); return true; }} />
          ) : null}
          {assetTarget || assetPickerMounted ? (
            <WorkflowVideoAssetPicker library={assetTarget === "demo" ? "content" : assetTarget === "avatar_bg" ? "saved_demos" : "creative_assets"} maxDurationSeconds={assetTarget === "avatar_bg" ? 60 : undefined} open={Boolean(assetTarget)} onOpenChange={open => { if (!open) setAssetTarget(null); }} ownerId={ownerId} selectedId={assetTarget === "demo" ? recovery.assets.demo?.id : assetTarget === "avatar_bg" ? undefined : recovery.assets.source?.id} description={assetTarget === "avatar_bg" ? (isCutoutWorkflow ? "Choose a previously uploaded or edited demo video for your Cutout explainer." : "Choose a previously uploaded or edited demo video to weave into your Talking Head video.") : assetTarget === "demo" ? "Choose a previously uploaded video from the Demo screen." : "Choose your talking head video from Creative Assets."} onSelect={asset => { if (openingReplacementPending || selection.busy || demo.loading) return false; if (assetTarget === "avatar_bg") return chooseSavedAvatarBackground(asset); const accepted = assetTarget === "demo" ? chooseDemoAsset(asset) : selection.selectAsset(asset); if (accepted && assetTarget === "opening") { selection.setMode("assets"); openAndJumpToStep("edit"); } return accepted; }} />
          ) : null}
        </div>
      );
    }}</WorkflowFinishingBoundary>; }}</TalkingHeadClipEditing>;
  }}</WorkflowGenerationBoundary>;
}
