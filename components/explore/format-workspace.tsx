"use client";

/* eslint-disable @next/next/no-img-element */
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Film, Images } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useBillingSubscription } from "@/components/billing/use-billing-subscription";
import { freeVideoPassShowsRemainingGeneration } from "@/lib/billing/free-video-pass-badge";
import { useAIStudioAccess } from "@/components/generation/use-ai-studio-access";
import { EmptyReferences, fetchRecreateReferences, FilterMenu, LoadError, ProductFitFocusToggle, ReferenceCard, ReferenceGridSkeleton, ReferencePreviewDialog } from "@/components/explore/recreate-workspace";
import { ExploreStudioShell, WorkflowStepCard, type ExploreStudioStepMeta } from "@/components/explore/explore-studio-shell";
import { ExploreScheduleSidebar } from "@/components/explore/explore-schedule-sidebar";
import { ExploreLibraryRail, type ExploreLibraryTabId } from "@/components/explore/explore-library-rail";
import { ExploreStagePreview } from "@/components/explore/explore-stage-preview";
import styles from "@/components/explore/format-workspace.module.css";
import creation from "@/components/explore/workflow-creation.module.css";
import presentation from "@/components/explore/workflow-video-layout.module.css";
import slideshowLayout from "@/components/explore/workflow-slideshow-layout.module.css";
import type { FormatOpeningPreview, FormatPreparationStatus, WorkflowClipEditState } from "@/components/explore/format-video-editor";
import type { SlideshowEditorController } from "@/components/explore/format-slideshow-editor";
import { SlideshowReferencePicker } from "@/components/explore/slideshow-reference-picker";
import { FormatSchedulePanel } from "@/components/explore/format-schedule-panel";
import { useBackgroundScheduleAvailability } from "@/components/explore/pending-schedule-panel";
import type { ExploreScheduleComposition } from "@/lib/explore/pending-schedule-client";
import { createWallScheduleComposition } from "@/lib/explore/wall-pending-composition";
import { WorkflowVideoSourceSection } from "@/components/explore/workflow-video-source-section";
import { WorkflowClipSourceActions } from "@/components/explore/workflow-clip-source-actions";
import { WorkflowVideoAssetPicker } from "@/components/explore/workflow-video-asset-picker";
import { useWorkflowSourceVideo } from "@/components/explore/use-workflow-source-video";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { getAIStudioAccessMessage } from "@/lib/ai-studio/access-policy";
import { isHookVocalReactionId } from "@/lib/explore/hook-vocal-reaction-references";
import { type AIStudioImageResult, type AIStudioVideoResult } from "@/lib/ai-studio/media-results";
import { formatVideoFromAsset, type FormatVideoSource } from "@/lib/explore/format-video-source";
import { resolveRemixSource } from "@/lib/explore/remix-source";
import type { ReferenceText } from "@/lib/explore/reference-text";
import type { WorkflowVideoMode } from "@/lib/explore/workflow-source-video";
import type { MediaAsset } from "@/lib/media/types";
import { fetchAIStudioMediaAsset } from "@/lib/ai-studio/media-client";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { isExploreUuid } from "@/worker/src/lib/explore-finishing-contract";
import { filterReferences, orderReferenceGallery, isRemovedWallTextReference, referenceCategories, type RecreateFormat, type RecreateReference } from "@/lib/explore/recreate-types";
import { alignReferenceLimit, referenceBatchSize } from "@/lib/explore/reference-pagination";
import {
  applyProductFitFeedOrder,
  filterReferenceViews,
  FREE_VIDEO_REFERENCE_LIMIT,
  getCachedDetectedProductFit,
  hasTargetedProductFitItems,
  isReferenceFeedLocked,
  prioritizeNewReferences,
  sortReferenceViews,
  subscribeDetectedProductFit,
  videoReferencePreview,
  type ExploreFeedFocus,
  type ReferenceViewSort,
  type ReferenceViewFilter,
} from "@/lib/explore/video-reference-feed";
import { ReferenceFeedUpgrade } from "./reference-feed-upgrade";
import { isPaidBillingPlan } from "@/lib/billing/policy";
import { cn } from "@/lib/utils";
import { imagePickerThumbnailUrl } from "@/lib/media/image-picker";
import type { HookStartingFrameSelection } from "@/lib/explore/hook-keyframe-client";
import type { StartingFrameSelection } from "@/lib/explore/uploaded-starting-frame";
import { createLocalHookStartingFramePreviewRuntime, LOCAL_HOOK_PREVIEW_OWNER_ID } from "@/lib/explore/local-hook-starting-frame-preview";
import { useHookComposerSelection } from "@/components/explore/use-hook-composer-selection";
import { useCreatorAccounts } from "@/components/explore/use-creator-accounts";
import { CreatorAccountMenu } from "@/components/explore/creator-account-menu";
import { LazyHookStartingFrameWorkspace as HookStartingFrameWorkspace, preloadHookStartingFrameWorkspace } from "@/components/explore/lazy-hook-starting-frame-workspace";

const ImagePanel = dynamic(() => import("@/components/workspace/ugc-chat-workspace").then(module => module.ImageGenerationStudioPanel));
const VideoPanel = dynamic(() => import("@/components/video/video-generation-workspace").then(module => module.VideoGenerationStudioPanel));
const FormatVideoEditor = dynamic(() => import("@/components/explore/format-video-editor").then(module => module.FormatVideoEditor));
const FormatSlideshowEditor = dynamic(() => import("@/components/explore/format-slideshow-editor").then(module => module.FormatSlideshowEditor));
const FormatDemoSection = dynamic(() => import("@/components/explore/format-demo-section").then(module => module.FormatDemoSection));
const EMPTY: RecreateReference[] = [];
/** Temporarily hide the "Recreate the account" menu inside Hook Video while preserving Slideshow and saved draft recovery. */
export const SHOW_HOOK_CREATOR_ACCOUNTS = false;
const TITLES = { hook: "Hook video", wall_text: "Text on screen", slideshow: "Slideshows" };
type SavedOutput = { id: string; kind: "media_asset" | "library_item"; url: string; title: string; slides?: string[] };

type FormatWorkspaceProps = {
  /** Free preparation preview only. Paid image/video admission is not enabled. */
  hookStartingFramePreparationEnabled?: boolean;
  format: RecreateFormat; previewReferences?: RecreateReference[]; finishingEnabled?: boolean; slideshowSavingEnabled?: boolean; previewVideo?: AIStudioVideoResult; previewAssets?: MediaAsset[];
  previewText?: ReferenceText | null;
  /** Development fixture only; never replaces a production workflow control. */
  previewContextBanner?: ReactNode;
  previewFinalVideo?: { id: string; url: string; title: string };
  previewFinalSlideshow?: { id: string; title: string; slides: string[] };
  previewSlideshow?: { referenceId: string; images: AIStudioImageResult[] };
  videoEditorLayout?: "controls" | "preview";
};

// UGC-UI-20261210-OLD-LAYOUT-STILL-ON-CUTOUT: desktop (>=1024px) Hook, Text on screen and Slideshows
// show Step 2 as the right-panel "Edit and schedule" tab, the same as Talking Head and Cutout.
const FORMAT_DESKTOP_VIEWPORT_QUERY = "(min-width: 1024px)";
function useFormatDesktopViewport() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(FORMAT_DESKTOP_VIEWPORT_QUERY);
    const sync = () => setDesktop(media.matches);
    sync();
    media.addEventListener?.("change", sync);
    return () => media.removeEventListener?.("change", sync);
  }, []);
  return desktop;
}

export function FormatWorkspace(props: FormatWorkspaceProps) {
  const { user } = useAuth();
  return <OwnedFormatWorkspace key={user?.uid ?? "signed-out"} {...props} />;
}
function OwnedFormatWorkspace({ format, previewReferences, finishingEnabled = false, slideshowSavingEnabled = false, hookStartingFramePreparationEnabled = false, previewVideo, previewAssets, previewSlideshow, previewText, previewFinalVideo, previewFinalSlideshow, previewContextBanner }: FormatWorkspaceProps) {
  const { user, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const localPreview = previewReferences !== undefined;
  const startingFrameEnabled = hookStartingFramePreparationEnabled && format !== "slideshow";
  const localHookStartingFramePreview = process.env.NODE_ENV === "development" && localPreview && startingFrameEnabled;
  const keyframeOwnerId = localHookStartingFramePreview ? LOCAL_HOOK_PREVIEW_OWNER_ID : user?.uid ?? null;
  const keyframePreviewRuntime = useMemo(() => localHookStartingFramePreview ? createLocalHookStartingFramePreviewRuntime() : undefined, [localHookStartingFramePreview]);
  const subscription = useBillingSubscription({ refreshOnFocus: true, freshOnMount: true });
  const [viewSort, setViewSort] = useState<ReferenceViewSort>("highest");
  const [viewFilter, setViewFilter] = useState<ReferenceViewFilter>("all");
  const [, bumpProductFitTick] = useState(0);
  useEffect(() => subscribeDetectedProductFit(() => bumpProductFitTick((tick) => tick + 1)), []);
  const detectedProductFit = getCachedDetectedProductFit(user?.uid);
  const [feedFocus, setFeedFocus] = useState<ExploreFeedFocus>("all");
  const checkingFeedAccess = subscription.isPending || (subscription.isFetching && subscription.isFetchedAfterMount !== true);
  const canBrowseAllReferences = Boolean(subscription.isSuccess && !checkingFeedAccess && !subscription.isError && subscription.data?.isActive && isPaidBillingPlan(subscription.data.planKey));
  const accountAccess = useAIStudioAccess();
  const accessState = localPreview ? "locked" : accountAccess;
  const editVideoId = searchParams.get("editVideoId");
  const contentDemoId = format === "hook" && isExploreUuid(searchParams.get("demoId")) ? searchParams.get("demoId") : null;
  const workflowHomeHref = contentDemoId ? "/library?tab=posts" : localPreview ? "/explore?preview=1" : "/explore";
  const workflowHomeName = contentDemoId ? "Demo" : "Explore";
  const workflowTitle = contentDemoId ? "Edit demo" : TITLES[format];
  const initialMode = searchParams.get("videoSource");
  const generatedOpeningClaimed = useRef(false);
  const source = useWorkflowSourceVideo({ enabled: !localPreview, ownerId: user?.uid ?? null, minDuration: 1,
    initialMode: initialMode === "upload" || initialMode === "assets" ? initialMode : "generate",
    onSelected: (asset, preview, mode) => editVideo(asset ? formatVideoFromAsset(asset) : {
      id: `local:${preview.url}`, modelLabel: null, resolution: null, thumbnailUrl: null, mediaAssetId: null, createdAt: "", durationSeconds: preview.duration,
      ratio: "9:16", status: "Ready", title: preview.name, prompt: "", url: preview.url,
    }, mode) });
  const initialStepParam = searchParams.get("step") ?? searchParams.get("section");
  const initialStep: "create" | "edit" | "demo" | "schedule" =
    initialStepParam === "schedule" ? "schedule"
    : initialStepParam === "edit" ? (format === "hook" ? "demo" : format === "wall_text" && !isExploreUuid(editVideoId) && !previewVideo ? "create" : "edit")
    : initialStepParam === "demo" ? (format === "hook" ? "demo" : format === "wall_text" && !isExploreUuid(editVideoId) && !previewVideo ? "create" : "edit")
    : "create";
  const [step, setStep] = useState<"create" | "edit" | "demo" | "schedule">(initialStep);
  const [stepOpen, setStepOpen] = useState<{ create: boolean; edit: boolean; schedule: boolean }>(() => ({
    create: initialStep === "create",
    edit: initialStep === "demo" || initialStep === "edit" || initialStep === "schedule",
    schedule: initialStep === "schedule",
  }));
  const [syncedStep, setSyncedStep] = useState(step);
  if (syncedStep !== step) {
    setSyncedStep(step);
    setStepOpen(prev => (
      step === "schedule"
        ? { create: prev.create && !prev.edit, edit: prev.edit || !prev.create, schedule: true }
        : {
            create: step === "create",
            edit: step === "demo" || step === "edit",
            schedule: false,
          }
    ));
  }
  const [editTarget, setEditTarget] = useState<"opening" | "demo">(contentDemoId ? "demo" : "opening");
  const [editExpanded, setEditExpanded] = useState(Boolean(contentDemoId));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [view, setView] = useState<"references" | "results">(() => searchParams.get(`explore-${format}Job`) || format !== "slideshow" && (localPreview && previewVideo || isExploreUuid(editVideoId)) ? "results" : "references");
  const [libraryTab, setLibraryTab] = useState<ExploreLibraryTabId>(() => (view === "results" ? "results" : "viral"));
  const deskEditTab = useFormatDesktopViewport();
  const [editPaneSlot, setEditPaneSlot] = useState<HTMLDivElement | null>(null);
  // The Hook clip editor uses full focus, which hides the right panel, so it stays in the steps stack.
  const editInPane = deskEditTab && !(format === "hook" && editExpanded);
  const [syncedView, setSyncedView] = useState(view);
  if (syncedView !== view) {
    setSyncedView(view);
    setLibraryTab(view === "results" ? "results" : "viral");
  }
  const [showGenerationResults, setShowGenerationResults] = useState(() => format === "slideshow" && Boolean(searchParams.get(`explore-${format}Job`)));
  const [openingAssetsOpen, setOpeningAssetsOpen] = useState(false);
  const [inlineOpeningError, setInlineOpeningError] = useState<string | null>(null);
  const [controlsTarget, setControlsTarget] = useState<HTMLDivElement | null>(null);
  const [resultsTarget, setResultsTarget] = useState<HTMLDivElement | null>(null);
  const [editControlsTarget, setEditControlsTarget] = useState<HTMLDivElement | null>(null);
  const [editResultsTarget, setEditResultsTarget] = useState<HTMLDivElement | null>(null);
  const [demoEditResultsTarget, setDemoEditResultsTarget] = useState<HTMLDivElement | null>(null);
  const [scheduleActionsTarget, setScheduleActionsTarget] = useState<HTMLDivElement | null>(null);
  const [createActionsTarget, setCreateActionsTarget] = useState<HTMLDivElement | null>(null);
  const [editActionsTarget, setEditActionsTarget] = useState<HTMLDivElement | null>(null);
  const [clipActionsTarget, setClipActionsTarget] = useState<HTMLDivElement | null>(null);
  const [overviewScheduleTarget, setOverviewScheduleTarget] = useState<HTMLDivElement | null>(null);
  const [demoControlsTarget, setDemoControlsTarget] = useState<HTMLDivElement | null>(null);
  const [editSequenceTarget, setEditSequenceTarget] = useState<HTMLDivElement | null>(null);
  const [demoActionsTarget, setDemoActionsTarget] = useState<HTMLDivElement | null>(null);
  const [demoResultsTarget, setDemoResultsTarget] = useState<HTMLDivElement | null>(null);
  const [scheduleResultsTarget, setScheduleResultsTarget] = useState<HTMLDivElement | null>(null);
  const [scheduleRequest, setScheduleRequest] = useState(0);
  const [openingPreparation, setOpeningPreparation] = useState<FormatPreparationStatus>({ busy: false, error: null, message: "Preparing your hook video…" });
  const reportOpeningPreparation = useCallback((status: FormatPreparationStatus) => setOpeningPreparation(status), []);
  const [openingPreview, setOpeningPreview] = useState<FormatOpeningPreview | null>(null);
  const reportOpeningPreview = useCallback((preview: FormatOpeningPreview) => setOpeningPreview(current => JSON.stringify(current) === JSON.stringify(preview) ? current : preview), []);
  const [categories, setCategories] = useState<string[]>([]);
  const [referencePage, setReferencePage] = useState({ key: "", limit: 12 });
  const [referenceColumns, setReferenceColumns] = useState(1);
  const uploadedReferenceKey = `ugc-explore:uploaded-slideshow:${user?.uid}`;
  // Undefined reads the initial URL selection; null records an explicit removal.
  const [selectedReference, setReference] = useState<RecreateReference | null | undefined>(() => {
    if (format === "slideshow" && localPreview && previewSlideshow) return previewReferences?.find(item => item.id === previewSlideshow.referenceId);
    if (format !== "slideshow" || localPreview || typeof window === "undefined" || !user) return undefined;
    try {
      const raw = localStorage.getItem(uploadedReferenceKey);
      if (!raw || raw.length > 32_768) return undefined;
      const value = JSON.parse(raw) as RecreateReference;
      if (value.id !== searchParams.get("refId") || !value.id.startsWith("uploaded:") || !isExploreUuid(value.id.slice(9)) || value.format !== "slideshow" || !Array.isArray(value.slides) || value.slides.length < 2 || value.slides.length > 10 || new Set(value.slides.map(slide => slide.id)).size !== value.slides.length || value.slides.some(slide => !isExploreUuid(slide.id) || typeof slide.url !== "string" || !slide.url.startsWith("https://") || !Number.isFinite(slide.width) || !Number.isFinite(slide.height) || slide.width <= 0 || slide.height <= 0)) return undefined;
      return { ...value, title: "Your uploaded slideshow" };
    } catch { return undefined; }
  });
  const [generating, setGenerating] = useState(false);
  const [slideshowUploadBusy, setSlideshowUploadBusy] = useState(false);
  const [slideshowSaving, setSlideshowSaving] = useState(false);
  const reportSlideshowBusy = useCallback((busy: boolean) => setSlideshowSaving(busy), []);
  const [regenerationControls, setRegenerationControls] = useState<HTMLDivElement | null>(null);
  const [regenerationResults, setRegenerationResults] = useState<HTMLElement | null>(null);
  const [regenerationActions, setRegenerationActions] = useState<HTMLDivElement | null>(null);
  const [regenerationSlideNumber, setRegenerationSlideNumber] = useState(1);
  const [slideshowRegenerationImage, setSlideshowRegenerationImage] = useState<AIStudioImageResult | null>(null);

  const [referenceSelectionRevision, setReferenceSelectionRevision] = useState(0);
  const frameSelection = useHookComposerSelection(keyframeOwnerId, startingFrameEnabled && !localPreview, format === "wall_text" ? "wall_text" : "hook", { tabScoped: format === "hook", resumeDraftId: searchParams.get("hookFrameDraft") });
  const startingFrame = frameSelection.frame, setStartingFrame = frameSelection.setFrame;
  const [hookPreparation, setHookPreparation] = useState<{ referenceId: string; draftId: string } | null>(() => {
    const id = searchParams.get("hookFrameDraft"), referenceId = searchParams.get("refId");
    return startingFrameEnabled && searchParams.get("hookRecreation") === "starting_image" &&
      isExploreUuid(id) && referenceId ? { referenceId, draftId: id! } : null;
  });
  const reportBusy = useCallback((busy: boolean) => setGenerating(busy), []);
  const showIdleSlideshowEditor = useCallback(() => setShowGenerationResults(false), [setShowGenerationResults]);
  const restoreSlideshowResults = useCallback(() => {
    if (format !== "slideshow" || step !== "create" || slideshowRegenerationImage || searchParams.get("slideshowId")) return;
    setShowGenerationResults(true); setView("results"); setLibraryTab("results");
  }, [format, step, slideshowRegenerationImage, searchParams, setShowGenerationResults, setView, setLibraryTab]);
  const [previewReference, setPreviewReference] = useState<RecreateReference | null>(null);
  const [previewSlide, setPreviewSlide] = useState(0);
  const mainArea = useRef<HTMLDivElement | null>(null);
  const controlsArea = useRef<HTMLDivElement | null>(null);
  const previousStepRef = useRef(step);
  useEffect(() => {
    if (previousStepRef.current === step) return;
    previousStepRef.current = step;
    if (typeof document === "undefined") return;
    const targetId = step === "create" ? "step-create" : step === "schedule" ? "step-schedule" : "step-edit";
    requestAnimationFrame(() => {
      // Desktop Edit tab: Step 1 stays on screen and Step 2 lives in the right pane. scrollIntoView
      // would also scroll the overflow-hidden shell and push the tab bar off screen.
      if (deskEditTab) {
        if (targetId === "step-edit") editPaneSlot?.scrollTo?.({ top: 0, behavior: "smooth" });
        return;
      }
      document.getElementById(targetId)?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    });
  }, [step, deskEditTab, editPaneSlot]);
  const [slideIndex, setSlideIndex] = useState(() => { const value = Number(searchParams.get("slide")); return Number.isInteger(value) && value >= 1 && value <= 14 ? value - 1 : 0; });
  const [slideSelection, setSlideSelection] = useState<{ referenceId: string; ids: string[] } | null>(null);
  const [faceSwapOpen, setFaceSwapOpen] = useState(false);
  const [rawFaceSwapSlideIds, setFaceSwapSlideIds] = useState<string[]>([]);
  const [faceSwapInfluencer, setFaceSwapInfluencer] = useState<import("./slideshow-face-choice").SlideshowFaceChoiceValue | null>(null);
  const [faceSwapStale, setFaceSwapStale] = useState(false);
  const [pickedVideo, setSelectedVideo] = useState<FormatVideoSource | null>(localPreview ? previewVideo ?? null : null);
  const restoredVideo = useQuery({ queryKey: ["explore-edit-restore", user?.uid, format, initialMode, editVideoId], enabled: !localPreview && !pickedVideo && Boolean(user) && format !== "slideshow" && isExploreUuid(editVideoId), queryFn: async () => {
    const token = await getCurrentUserIdToken(user?.uid); if (!token || !editVideoId) throw new Error("Sign in to restore your video edit.");
    const asset = await fetchAIStudioMediaAsset(editVideoId, token, { remixSource: true });
    if (initialMode !== "upload" && initialMode !== "assets" && asset.metadata.exploreFormat !== format) throw new Error("Choose a video from this workflow.");
    formatVideoFromAsset(asset); return asset;
  } });
  const pickedSource = useQuery({ queryKey: ["explore-edit-source", user?.uid ?? null, pickedVideo?.mediaAssetId, "remix-source"], staleTime: 30_000,
    enabled: !localPreview && Boolean(user && pickedVideo?.mediaAssetId), queryFn: async () => {
      const token = await getCurrentUserIdToken(user?.uid);
      if (!token || !pickedVideo?.mediaAssetId) throw new Error("Sign in to load this video's reference.");
      const asset = await fetchAIStudioMediaAsset(pickedVideo.mediaAssetId, token, { remixSource: true });
      formatVideoFromAsset(asset); return asset;
    } });
  const selectedVideo = pickedVideo ? pickedSource.data ? { ...pickedVideo, remixTextSource: formatVideoFromAsset(pickedSource.data).remixTextSource } : pickedVideo : restoredVideo.data ? formatVideoFromAsset(restoredVideo.data) : null;
  const [syncedRestoredVideoId, setSyncedRestoredVideoId] = useState<string | null>(null);
  if (restoredVideo.data?.id && syncedRestoredVideoId !== restoredVideo.data.id) {
    setSyncedRestoredVideoId(restoredVideo.data.id);
    setStepOpen(current => (current.edit ? current : { ...current, edit: true }));
  }
  const restoredSource = !source.dirty && source.mode === initialMode ? restoredVideo.data : undefined;
  const importedSource = source.source ?? restoredSource;
  const selectedSourceAsset = pickedVideo
    ? pickedSource.data ?? (importedSource?.id === pickedVideo.mediaAssetId ? importedSource : null)
    : restoredVideo.data ?? null;
  const selectedSourceMeta = selectedSourceAsset?.metadata && typeof selectedSourceAsset.metadata === "object" && !Array.isArray(selectedSourceAsset.metadata)
    ? (selectedSourceAsset.metadata as Record<string, unknown>)
    : null;
  const selectedExploreGeneration = selectedSourceMeta?.exploreGeneration && typeof selectedSourceMeta.exploreGeneration === "object" && !Array.isArray(selectedSourceMeta.exploreGeneration)
    ? (selectedSourceMeta.exploreGeneration as Record<string, unknown>)
    : null;
  const selectedVideoSoundOn = Boolean(
    selectedExploreGeneration?.sound === "on" ||
    selectedSourceMeta?.generateAudio === true ||
    selectedSourceMeta?.soundOn === true,
  );
  const selectedSourceExploreRefId =
    typeof selectedSourceMeta?.exploreReferenceId === "string" && selectedSourceMeta.exploreReferenceId.trim()
      ? selectedSourceMeta.exploreReferenceId.trim()
      : null;
  const [hookPairedAudioPreviewUrl, setHookPairedAudioPreviewUrl] = useState<string | null>(null);
  const importedPreview = source.preview ?? (restoredSource ? { name: restoredSource.title, url: restoredSource.url, duration: restoredSource.durationSeconds } : null);
  const importedReady = (source.ready || Boolean(restoredSource)) && !source.busy && !source.error;
  const slideshowEditor = useRef<SlideshowEditorController | null>(null);
  const [savedOutput, setSavedOutput] = useState<SavedOutput | null>(() => (localPreview && format === "slideshow" && previewFinalSlideshow?.slides.length ?
    { ...previewFinalSlideshow, url: previewFinalSlideshow.slides[0], kind: "library_item" } : localPreview && previewFinalVideo ? { ...previewFinalVideo, kind: "media_asset" } : null));
  const [openingOutput, setOpeningOutput] = useState<{ id: string; kind: "media_asset"; url: string; title: string } | null>(null);
  const [openingRevision, setOpeningRevision] = useState(0);
  const [openingClipState, setOpeningClipState] = useState<WorkflowClipEditState | null>(null);
  const [pendingComposition, setPendingComposition] = useState<ExploreScheduleComposition | null>(null);
  const wallCompositionIdentity = useRef<string | null>(null);
  const wallComposition = createWallScheduleComposition({ ownerId: user?.uid ?? null, sourceAssetId: selectedVideo?.mediaAssetId ?? null,
    title: selectedVideo?.title ?? "Text on screen video", clip: openingClipState, pendingSource: source.busy, selectionError: source.error });
  const resolveWallComposition = useCallback(async () => {
    if (wallCompositionIdentity.current !== wallComposition.signature) throw new Error("Your video or audio changed. Review the updated video before scheduling.");
    return wallComposition.resolve();
  }, [wallComposition]);
  useLayoutEffect(() => {
    wallCompositionIdentity.current = wallComposition.signature;
    return () => { wallCompositionIdentity.current = null; };
  }, [wallComposition.signature]);
  const backgroundCapability = useBackgroundScheduleAvailability(user?.uid ?? null, !localPreview && finishingEnabled && format !== "slideshow");
  const backgroundScheduling = format !== "slideshow" && !localPreview && backgroundCapability.data === true;
  const [scheduleCapabilityPending, setScheduleCapabilityPending] = useState(false);
  useEffect(() => {
    if (!scheduleCapabilityPending || backgroundCapability.isFetching) return;
    let subscribed = true;
    queueMicrotask(() => {
      if (!subscribed) return;
      setScheduleCapabilityPending(false);
      if (step === "schedule" && !backgroundScheduling) setScheduleRequest(value => value + 1);
    });
    return () => { subscribed = false; };
  }, [scheduleCapabilityPending, backgroundCapability.isFetching, backgroundScheduling, step]);
  const reportOpeningClip = useCallback((value: WorkflowClipEditState) => setOpeningClipState(previous => JSON.stringify(previous) === JSON.stringify(value) && previous?.retryLoad === value.retryLoad ? previous : value), []);
  const reportPendingComposition = useCallback((value: ExploreScheduleComposition) => setPendingComposition(previous => previous?.signature === value.signature && previous.retryLoad === value.retryLoad ? previous : value), []);
  const [demoSelected, setDemoSelected] = useState(false);
  const [finalPassRequired, setFinalPassRequired] = useState(false);
  const reportDemoSelection = useCallback((present: boolean) => { setDemoSelected(present); if (!present) { setEditTarget("opening"); setEditExpanded(false); } }, [setDemoSelected, setEditTarget, setEditExpanded]);
  const markDirty = useCallback(() => { setSavedOutput(null); setOpeningOutput(null); setOpeningRevision(value => value + 1); }, [setSavedOutput, setOpeningOutput, setOpeningRevision]);
  const markDemoDirty = useCallback(() => setSavedOutput(null), [setSavedOutput]);
  const acceptOpening = useCallback((output: { id: string; kind: "media_asset"; url: string; title: string }) => { setOpeningOutput(output); setSavedOutput(output); }, [setOpeningOutput, setSavedOutput]);
  const acceptOutput = useCallback((output: SavedOutput) => setSavedOutput(output), [setSavedOutput]);
  // A selected demo or background-audio pass must finish before the opening
  // can become the scheduled result. Skip only bypasses the optional demo.
  const scheduleOutput = format !== "slideshow" && (demoSelected || finalPassRequired) && savedOutput?.id === openingOutput?.id ? null : savedOutput;
  const referencesQuery = useQuery({
    enabled: !localPreview && !authLoading && Boolean(user),
    queryKey: ["recreate-references", 4, user?.uid ?? "signed-out", format],
    queryFn: ({ signal }) => fetchRecreateReferences(signal, user?.uid, format), staleTime: 2 * 60_000, retry: 1,
  });
  const hasStaleFreeReferenceCache = Boolean(
    canBrowseAllReferences &&
    referencesQuery.isSuccess &&
    !referencesQuery.isFetching &&
    (isReferenceFeedLocked(user?.uid, format) ||
      referencesQuery.data.some((item) => item.sourceLocked)),
  );
  useEffect(() => {
    if (hasStaleFreeReferenceCache) {
      void referencesQuery.refetch();
    }
  }, [hasStaleFreeReferenceCache, referencesQuery]);
  const referenceData = previewReferences ?? referencesQuery.data ?? EMPTY;
  const restoredReferenceId = hookPreparation?.referenceId ?? startingFrame?.referenceId ?? selectedReference?.id ?? selectedVideo?.remixTextSource?.referenceId ?? searchParams.get("refId");
  const showCreatorAccountMenu = format === "slideshow" || (format === "hook" && SHOW_HOOK_CREATOR_ACCOUNTS);
  const creatorAccounts = useCreatorAccounts(
    user,
    (showCreatorAccountMenu || (format === "hook" && Boolean(restoredReferenceId?.startsWith("creator-account-")))) && !localPreview,
    restoredReferenceId,
    format,
  );
  const references = useMemo(() => [...referenceData, ...creatorAccounts.references].filter(item => !isRemovedWallTextReference(item.id)), [referenceData, creatorAccounts.references]);
  const reference = hookPreparation ? references.find(item => item.id === hookPreparation.referenceId && item.format === format) ?? null
    : startingFrame ? references.find(item => item.id === startingFrame.referenceId && item.format === format) ?? null
    : selectedReference === undefined ? references.find(item => item.id === (searchParams.get("refId") ?? (localPreview ? previewText?.referenceId : null)) && item.format === format) ?? null
    : selectedReference?.creatorAccountId ? references.find(item => item.id === selectedReference.id) ?? null : selectedReference;
  const clipReference = selectedVideo ? selectedVideo.remixTextSource !== undefined ? resolveRemixSource(selectedVideo.remixTextSource, references, format).reference : localPreview ? reference : null : reference;
  const hookPairedAudioReferences = useMemo(
    () => format === "hook"
      ? references.flatMap(item => item.format === "hook" && item.pairedAudio ? [{ id: item.id, title: item.pairedAudio.title, url: item.pairedAudio.url }] : [])
      : undefined,
    [format, references],
  );
  const selectedPairedReferenceId = format === "hook"
    ? clipReference?.pairedAudio
      ? clipReference.id
      : selectedSourceExploreRefId && hookPairedAudioReferences?.some(item => item.id === selectedSourceExploreRefId)
        ? selectedSourceExploreRefId
        : null
    : null;
  const pairedAudioResolving = format === "hook" && !localPreview && Boolean(
    ((authLoading || Boolean(user && (referencesQuery.isPending || referencesQuery.isFetching))) && !referencesQuery.data && !referencesQuery.isError) ||
    (Boolean(user && pickedVideo?.mediaAssetId) && (pickedSource.isPending || pickedSource.isFetching) && !pickedSource.data && !pickedSource.isError) ||
    (!pickedVideo && Boolean(user && isExploreUuid(editVideoId)) && (restoredVideo.isPending || restoredVideo.isFetching) && !restoredVideo.data && !restoredVideo.isError),
  );
  const options = useMemo(() => referenceCategories(referenceData, format), [referenceData, format]);
  const hasTargetedItems = useMemo(
    () => !creatorAccounts.selectedId && hasTargetedProductFitItems(referenceData, detectedProductFit),
    [creatorAccounts.selectedId, referenceData, detectedProductFit],
  );
  const filtered = useMemo(() => {
    const gallery = creatorAccounts.selectedId ? creatorAccounts.account?.items ?? EMPTY : referenceData;
    const active = filterReferences(gallery, format, []);
    const result = filterReferences(active, format, creatorAccounts.selectedId ? [] : categories);
    const ordered = orderReferenceGallery(result, format);
    if (!canBrowseAllReferences && !creatorAccounts.selectedId) {
      const freePool = videoReferencePreview(ordered, false, format, {
        detectedProductFit,
        focus: feedFocus,
      });
      return format === "hook" ? sortReferenceViews(filterReferenceViews(freePool, viewFilter), viewSort) : freePool;
    }
    const viewOrdered = format === "hook" ? sortReferenceViews(filterReferenceViews(ordered, viewFilter), viewSort) : ordered;
    if (creatorAccounts.selectedId) return viewOrdered;
    const fitOrdered = applyProductFitFeedOrder(viewOrdered, { detectedProductFit, focus: feedFocus });
    return format === "hook" && viewSort === "highest" && viewFilter === "all"
      ? prioritizeNewReferences(fitOrdered)
      : fitOrdered;
  }, [referenceData, creatorAccounts.selectedId, creatorAccounts.account, format, categories, canBrowseAllReferences, viewFilter, viewSort, detectedProductFit, feedFocus]);
  const hasLockedReferences = !canBrowseAllReferences && !creatorAccounts.selectedId && (isReferenceFeedLocked(user?.uid, format) || filterReferences(references, format, []).length > FREE_VIDEO_REFERENCE_LIMIT);
  const filterKey = `${format}:${creatorAccounts.selectedId ?? "all"}:${categories.join(":")}:${viewSort}:${viewFilter}:${feedFocus}:${detectedProductFit ?? "none"}:${canBrowseAllReferences}`;
  const observeReferenceGrid = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    function measure() {
      if (!node || node.clientWidth === 0) return;
      const tracks = window.getComputedStyle(node).gridTemplateColumns.trim();
      if (!tracks || tracks === "none") return;
      const columns = tracks.split(/\s+/).length;
      setReferenceColumns(columns);
      setReferencePage(current => {
        const limit = alignReferenceLimit(current.key === filterKey ? current.limit : 12, columns);
        return current.key === filterKey && current.limit === limit ? current : { key: filterKey, limit };
      });
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [filterKey, setReferencePage]);
  const visible = filtered.slice(0, alignReferenceLimit(referencePage.key === filterKey ? referencePage.limit : 12, referenceColumns));
  const observeReferenceEnd = useCallback((node: HTMLDivElement | null) => {
    if (!node || visible.length >= filtered.length) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      setReferencePage({ key: filterKey, limit: visible.length + referenceBatchSize(referenceColumns) });
    }, { rootMargin: "300px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible.length, filtered.length, filterKey, referenceColumns]);
  const loading = !localPreview && (authLoading || (creatorAccounts.selectedId ? creatorAccounts.loading : referencesQuery.isFetching && !referencesQuery.data));
  const activeSlideIndex = reference ? Math.min(slideIndex, Math.max(0, reference.slides.length - 1)) : 0;
  const selectedSlideIds = reference
    ? slideSelection?.referenceId === reference.id
      ? slideSelection.ids.filter(id => reference.slides.some(slide => slide.id === id))
      : [reference.slides[activeSlideIndex]?.id].filter((id): id is string => Boolean(id))
    : [];
  // Selected slides generate in reference order, once per requested version.
  const faceSwapSlideIds = rawFaceSwapSlideIds.filter(id => selectedSlideIds.includes(id));
  const contextSlides = reference?.slides.filter(slide => selectedSlideIds.includes(slide.id)) ?? [];
  const primarySlide = contextSlides.find(slide => slide.id === reference?.slides[activeSlideIndex]?.id) ?? contextSlides[0];
  const sourceSlides = slideshowRegenerationImage && primarySlide ? [primarySlide, ...contextSlides.filter(slide => slide.id !== primarySlide.id)] : contextSlides;
  const sourceImages = sourceSlides.map(slide => slide.generationUrl ?? slide.url);
  const sourceImage = format === "slideshow" ? sourceImages[0] : reference?.posterUrl;
  const resultLabel = format === "slideshow" ? "Your slides" : "Your videos";
  // Returning from a finished video must keep each source clip editable.
  // The combined publishing file belongs to Schedule's final preview.
  const slideshowOverviewVisible = format === "slideshow" && step === "create" && view === "results" && !showGenerationResults;
  const clipStageVisible = format === "hook" && (editExpanded || step === "demo" || stepOpen.edit);

  function revealOnMobile(target: "controls" | "preview") {
    setDrawerOpen(target === "preview");
  }
  function browseReferences() { setEditExpanded(false); setStep("create"); setStepOpen(prev => (prev.create ? prev : { ...prev, create: true })); setView("references"); setLibraryTab("viral"); setDrawerOpen(true); }
  function openClipEditor(target: "opening" | "demo") {
    setEditTarget(target); setEditExpanded(true); setStep("demo"); setStepOpen(prev => ({ ...prev, edit: true })); setView("results"); setShowGenerationResults(false); revealOnMobile("controls");
    requestAnimationFrame(() => editControlsTarget?.focus({ preventScroll: true }));
  }
  function showClipPreviews() {
    setEditExpanded(false); setStep("demo"); setStepOpen(prev => ({ ...prev, edit: true })); setView("results"); setShowGenerationResults(false); revealOnMobile("controls");
    requestAnimationFrame(() => mainArea.current?.querySelector<HTMLButtonElement>(`[data-edit-clip="${editTarget}"]`)?.focus({ preventScroll: true }));
  }
  function prepareFinalVideo() { setScheduleRequest(value => value + 1); }
  function requestSchedule() {
    if (!backgroundScheduling) {
      if (backgroundCapability.isFetching) setScheduleCapabilityPending(true);
      else prepareFinalVideo();
    }
    setEditExpanded(false);
    setDrawerOpen(false);
    setStep("schedule");
    setStepOpen(prev => ({
      create: prev.create && !prev.edit,
      edit: prev.edit || !prev.create,
      schedule: true,
    }));
    revealOnMobile("controls");
  }
  function applyDemoEdits() { showClipPreviews(); }

  function clearVideoEdit() {
    setSelectedVideo(null); markDirty();
    const params = new URLSearchParams(window.location.search); params.delete("editVideoId");
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
  }
  function setVideoMode(mode: WorkflowVideoMode) {
    if (generating || source.busy) return;
    source.setMode(mode);
    setEditExpanded(false); setShowGenerationResults(false);
    const params = new URLSearchParams(window.location.search); params.set("videoSource", mode);
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
    setView(mode === "generate" ? "references" : "results");
  }
  function editVideo(video: FormatVideoSource, mode: WorkflowVideoMode, automatic = false) {
    generatedOpeningClaimed.current = true;
    if (selectedVideo?.id !== video.id) markDirty();
    source.setMode(mode);
    setSelectedVideo(video); setEditTarget("opening"); setEditExpanded(false); setView("results"); setShowGenerationResults(false);
    setStepOpen(prev => (prev.edit ? prev : { ...prev, edit: true }));
    if (!automatic) {
      setStep(format === "hook" ? "demo" : "edit");
      setDrawerOpen(false);
    }
    const params = new URLSearchParams(window.location.search); params.set("videoSource", mode);
    if (video.mediaAssetId) params.set("editVideoId", video.mediaAssetId); else params.delete("editVideoId");
    if (!automatic) params.delete(`explore-${format}Job`);
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
  }
  const videoSelection = { ...source, source: importedSource ?? null, preview: importedPreview, ready: importedReady, setMode: setVideoMode,
    chooseUpload: async (file: File, onReject?: (reason: string | null) => void) => {
      if (generating) return false;
      const accepted = await source.chooseUpload(file, onReject);
      if (accepted) setView("results");
      return accepted;
    },
    selectAsset: (asset: MediaAsset) => {
      if (generating || !source.selectAsset(asset)) return false;
      setView("results"); return true;
    },
    removeUpload: () => { if (generating) return; clearVideoEdit(); source.removeUpload(); },
  };
  function chooseOpeningInCreate() {
    if (generating || source.busy) return;
    setEditExpanded(false); setShowGenerationResults(false); setStep("create"); setStepOpen(prev => ({ ...prev, create: true }));
    revealOnMobile("controls");
    requestAnimationFrame(() => controlsArea.current?.querySelector<HTMLButtonElement>("[role='group'] button[aria-pressed='true']")?.focus({ preventScroll: true }));
  }
  async function uploadOpeningHere(file: File) {
    if (generating || source.busy || restoredVideo.isFetching) return false;
    const previousMode = source.mode;
    setInlineOpeningError(null);
    source.setMode("upload");
    let rejectedReason: string | null = null;
    const accepted = await videoSelection.chooseUpload(file, reason => { rejectedReason = reason; });
    if (!accepted) {
      source.setMode(previousMode);
      // Name the actual rejection reason (for example the size limit) instead of a generic failure.
      setInlineOpeningError(rejectedReason ?? "This video could not be added. Try another MP4, MOV or WebM clip.");
    }
    return accepted;
  }
  const changeOpeningAction = <><WorkflowClipSourceActions label={format === "wall_text" ? "text on screen video" : "hook video"} triggerLabel="Change" disabled={generating || source.busy || restoredVideo.isFetching} onUpload={uploadOpeningHere} onChooseAssets={() => { setInlineOpeningError(null); setOpeningAssetsOpen(true); }} onGenerate={() => { setVideoMode("generate"); chooseOpeningInCreate(); }} />{inlineOpeningError ? <p role="alert" className="w-full text-xs text-destructive">{inlineOpeningError}</p> : null}</>;

  function selectReference(next: RecreateReference, fromUpload = false) {
    if (generating || source.busy || slideshowSaving || slideshowUploadBusy && !fromUpload) return;
    const hookMotionControlDefault = format === "hook" && !next.id.startsWith("creator-account-");
    const wallTextAutoDefault = format === "wall_text" && !next.id.startsWith("creator-account-");
    const openPreparationOnSelect = startingFrameEnabled && !hookMotionControlDefault && !wallTextAutoDefault;
    if (!openPreparationOnSelect) {
      setStartingFrame(null);
      setHookPreparation(null);
    }
    setSlideshowRegenerationImage(null); slideshowEditor.current?.startNewSlide();
    setReference(next); setSlideIndex(0); setSlideSelection(null);
    if (format === "slideshow" && reference?.id !== next.id) {
      // Slide marks belong to the previous deck. Keep the chosen face but flag it
      // so the composer explains why nothing will be swapped until slides are re-marked.
      setFaceSwapSlideIds([]);
      setFaceSwapStale(Boolean(faceSwapInfluencer));
    }
    setReferenceSelectionRevision(value => value + 1);
    setStep("create"); setStepOpen(prev => (prev.create ? prev : { ...prev, create: true })); setView("references"); setEditExpanded(false); setShowGenerationResults(false);
    if (format !== "slideshow") {
      if (selectedVideo) setSelectedVideo(selectedVideo);
      source.setMode("generate");
    }
    if (!localPreview && format === "slideshow" && next.id.startsWith("uploaded:")) {
      try { localStorage.setItem(uploadedReferenceKey, JSON.stringify(next)); } catch { /* This session remains usable. */ }
    }
    setDrawerOpen(false);
    const params = new URLSearchParams(window.location.search);
    if (openPreparationOnSelect) {
      const previousId = params.get("hookFrameDraft");
      const draftId = params.get("refId") === next.id && isExploreUuid(previousId) ? previousId! : crypto.randomUUID();
      setHookPreparation({ referenceId: next.id, draftId });
      params.set("hookFrameDraft", draftId); params.set("hookRecreation", "starting_image");
    } else if (hookMotionControlDefault || wallTextAutoDefault) {
      params.delete("hookFrameDraft"); params.delete("hookRecreation");
    }
    for (const key of ["refType", "refId", "sourceUrl", "exploreRecreate", "slide"]) params.delete(key);
    params.set("refId", next.id);
    if (format !== "slideshow") {
      params.set("videoSource", "generate"); params.delete("editVideoId");
      if (!(startingFrameEnabled)) {
        params.set("refType", format); params.set("refId", next.id); params.set("sourceUrl", next.videoUrl ?? ""); params.set("exploreRecreate", "1");
      }
    }
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }
  function chooseSlide(index: number) {
    if (generating) return;
    setSlideIndex(index);
    const params = new URLSearchParams(window.location.search); params.set("slide", String(index + 1));
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
  }

  function selectSlideContext(ids: string[], previewIndex?: number) {
    if (!reference || generating || slideshowUploadBusy) return;
    setSlideSelection({ referenceId: reference.id, ids });
    if (previewIndex !== undefined) chooseSlide(previewIndex);
    else if (!ids.includes(reference.slides[activeSlideIndex]?.id)) {
      const first = reference.slides.findIndex(slide => ids.includes(slide.id));
      if (first >= 0) chooseSlide(first);
    }
  }

  function clearStyleReference() {
    if (generating) return false;
    if (setStartingFrame(null) === false) return false;
    setReference(null); setSlideSelection(null); setHookPreparation(null);
    const params = new URLSearchParams(window.location.search);
    for (const key of ["refType", "refId", "sourceUrl", "exploreRecreate", "slide", "hookFrameDraft", "hookRecreation"]) params.delete(key);
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
    return true;
  }
  function closeHookPreparation(focusReference = true) {
    setHookPreparation(null);
    setView("references"); revealOnMobile("preview");
    const params = new URLSearchParams(window.location.search);
    for (const name of ["hookRecreation", "sourceUrl", "refType", "exploreRecreate"]) params.delete(name);
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
    if (focusReference) requestAnimationFrame(() => {
      const card = Array.from(mainArea.current?.querySelectorAll<HTMLElement>("[data-reference-id]") ?? []).find(item => item.dataset.referenceId === reference?.id);
      card?.querySelector<HTMLButtonElement>("[data-reference-recreate-overlay]")?.focus({ preventScroll: true });
    });
  }
  function openHookPreparation() {
    if (!reference || generating || source.busy) return;
    const params = new URLSearchParams(window.location.search);
    const previousId = params.get("hookFrameDraft");
    const draftId = params.get("refId") === reference.id && isExploreUuid(previousId) ? previousId! : crypto.randomUUID();
    setHookPreparation({ referenceId: reference.id, draftId });
    setStep("create"); setStepOpen(prev => (prev.create ? prev : { ...prev, create: true })); setView("references"); setEditExpanded(false); setShowGenerationResults(false); setDrawerOpen(false);
    for (const name of ["sourceUrl", "refType", "exploreRecreate"]) params.delete(name);
    params.set("refId", reference.id); params.set("hookFrameDraft", draftId); params.set("hookRecreation", "starting_image");
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
  }
  function useHookStartingFrame(selection: HookStartingFrameSelection) {
    if (generating || !startingFrameEnabled || selection.ownerId !== keyframeOwnerId ||
      hookPreparation?.draftId !== selection.draftId || reference?.id !== selection.referenceId) return;
    if (setStartingFrame(selection) === false) return;
    setHookPreparation(null); source.setMode("generate");
    setStep("create"); setStepOpen(prev => (prev.create ? prev : { ...prev, create: true })); setView("references"); setDrawerOpen(false);
    const params = new URLSearchParams(window.location.search);
    for (const name of ["sourceUrl", "refType", "exploreRecreate", "hookRecreation"]) params.delete(name);
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
  }
  function reuseHookStartingFrame(selection: StartingFrameSelection) {
    if (generating || !startingFrameEnabled || selection.ownerId !== keyframeOwnerId) return false;
    const matchingReference = selection.jobId ? references.find(item => item.format === format && item.id === selection.referenceId) : null;
    if (selection.jobId && !matchingReference) throw new Error("This source is no longer available. Choose another starting frame.");
    if (setStartingFrame(selection) === false) return false;
    setReference(matchingReference); setHookPreparation(null); source.setMode("generate");
    setStep("create"); setStepOpen(prev => (prev.create ? prev : { ...prev, create: true })); setView("references"); setShowGenerationResults(false); setDrawerOpen(false);
    const params = new URLSearchParams(window.location.search);
    for (const name of ["sourceUrl", "refType", "exploreRecreate", "hookRecreation"]) params.delete(name);
    if (selection.jobId) {
      params.set("refId", selection.referenceId); params.set("hookFrameDraft", selection.draftId);
    } else {
      params.delete("refId"); params.delete("hookFrameDraft");
    }
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
    return true;
  }
  function regenerateSlide(index: number, image?: AIStudioImageResult) {
    if (generating || slideshowSaving) return;
    setRegenerationSlideNumber(index + 1); setSlideshowRegenerationImage(image ?? null);
    setStep("edit");
  }
  const slideshowFaceSwap = format === "slideshow" && !slideshowRegenerationImage ? { open: faceSwapOpen, onOpenChange: setFaceSwapOpen, slideIds: faceSwapSlideIds, onSlideIdsChange: (ids: string[]) => { setFaceSwapSlideIds(ids); if (ids.length) setFaceSwapStale(false); }, influencer: faceSwapInfluencer, onInfluencerChange: (face: import("./slideshow-face-choice").SlideshowFaceChoiceValue | null) => { setFaceSwapInfluencer(face); if (!face) setFaceSwapStale(false); }, eligibleCount: selectedSlideIds.length, stale: faceSwapStale, slides: reference?.slides.map((slide, index) => ({ id: slide.id, url: slide.url, number: index + 1, eligible: selectedSlideIds.includes(slide.id) })) ?? [] } : undefined;
  const contextBanner = format !== "slideshow" ? undefined : <SlideshowReferencePicker reference={reference} slideIndex={activeSlideIndex} selectedSlideIds={selectedSlideIds} disabled={generating || slideshowSaving} localPreview={localPreview} onPreview={() => { setPreviewSlide(activeSlideIndex); setPreviewReference(reference); }} onRemove={clearStyleReference} onSelectionChange={selectSlideContext} onBusy={setSlideshowUploadBusy} onUpload={next => { selectReference(next, true); setStep("create"); }} />;
  const isPublicHookMotionControl = format === "hook" && Boolean(reference?.videoUrl) && !reference?.id.startsWith("creator-account-");
  const isPublicWallTextAutoScene = format === "wall_text" && Boolean(reference?.videoUrl) && !reference?.id.startsWith("creator-account-");
  const startingImageReference = startingFrameEnabled && Boolean(reference) && !isPublicHookMotionControl && !isPublicWallTextAutoScene;
  const recreateView = {
    contextBanner: slideshowRegenerationImage ? <p className="text-sm text-muted">Describe the change for slide {regenerationSlideNumber}. Your current image and editable text stay in place until you choose a replacement.</p> : localPreview && previewContextBanner && reference?.pairedAudio ? <div data-music-layout-review>{previewContextBanner}</div> : contextBanner,
    referenceImageUrl: format === "slideshow" && !slideshowRegenerationImage && !slideshowUploadBusy ? sourceImage : undefined,
    referenceImageUrls: format === "slideshow" && !slideshowRegenerationImage && !slideshowUploadBusy ? sourceImages : undefined,
    slideshowSources: format === "slideshow" && !slideshowRegenerationImage && reference && !slideshowUploadBusy ? sourceSlides.map(slide => ({ referenceId: reference.id, slideId: slide.id, slideNumber: reference.slides.findIndex(original => original.id === slide.id) + 1 })) : undefined,
    slideshowSlideCount: format === "slideshow" && !slideshowRegenerationImage && sourceImages.length ? sourceImages.length : undefined,
    slideshowFaceSwap,
    referenceImageAssetId: format === "slideshow" ? slideshowRegenerationImage?.mediaAssetId ?? slideshowRegenerationImage?.id : undefined,
    styleVideo: !startingImageReference && !startingFrame && format !== "slideshow" && reference?.videoUrl ? { id: reference.id, selectionRevision: referenceSelectionRevision, url: reference.videoUrl, name: reference.title, duration: reference.durationSeconds ?? null, generationPrompt: reference.generationPrompt, ...(isPublicHookMotionControl ? { motionControlDefault: true } : {}), ...(isPublicWallTextAutoScene ? { wallTextAutoDefault: true, ...(reference.sourceSha256 ? { sourceSha256: reference.sourceSha256 } : {}) } : {}), ...(reference.defaultSoundOn ? { defaultSoundOn: true } : {}), ...(reference.workflowRecipe ? { workflowRecipe: reference.workflowRecipe } : {}) } : undefined,
    startingFramePreparation: startingImageReference && !startingFrame && reference ? {
      referenceId: reference.id, instructions: reference.generationPrompt, onOpen: openHookPreparation, onUseInstructionsAlone: clearStyleReference,
    } : undefined,
    onOpenCustomStartingFrame: (((isPublicHookMotionControl && !isHookVocalReactionId(reference?.id) && reference?.workflowRecipe !== "hook_vocal") || isPublicWallTextAutoScene) && !reference?.fromUnifiedLibrary) && startingFrameEnabled && !startingFrame ? openHookPreparation : undefined,
    startingFrame: startingFrameEnabled ? startingFrame ?? undefined : undefined,
    previewStartingFrames: localPreview && startingFrame?.jobId ? [startingFrame] : undefined,
    onClearStartingFrame: clearStyleReference,
    onSelectStartingFrame: startingFrameEnabled ? reuseHookStartingFrame : undefined,
    referenceTitle: reference?.title, onClearReference: clearStyleReference, preview: localPreview,
    emptyContent: <div className={styles.emptyResult}><span className={styles.emptyIcon}>{format === "slideshow" ? <Images aria-hidden="true" /> : <Film aria-hidden="true" />}</span><h2 className="text-lg font-semibold">{format === "slideshow" ? "Your images will appear here" : "Your video will appear here"}</h2><p className="max-w-sm text-sm leading-6 text-muted">{format === "slideshow" ? "Choose a reference and describe your changes in Create." : "Add your instructions in Create. You can use a style example or attach your own image or video."} Your generation will appear here, ready to edit.</p><Button type="button" variant="outline" onClick={browseReferences}>Browse references</Button></div>,
    workflow: { format, controlsTarget: slideshowRegenerationImage ? regenerationControls : controlsTarget, controlsActive: Boolean(slideshowRegenerationImage) || (step === "create" || stepOpen.create) && (format === "slideshow" || source.mode === "generate"), resultsTarget: slideshowRegenerationImage ? regenerationResults : resultsTarget, actionsTarget: slideshowRegenerationImage ? regenerationActions : createActionsTarget, onBusyChange: reportBusy,
      onGenerationStart: () => { if (slideshowRegenerationImage) return; generatedOpeningClaimed.current = false; setEditExpanded(false); setShowGenerationResults(true); setStep("create"); setStepOpen(prev => (prev.create ? prev : { ...prev, create: true })); setView("results"); setLibraryTab("results"); setDrawerOpen(true); },
      onGenerationRestore: restoreSlideshowResults,
      onIdleEmpty: format === "slideshow" ? showIdleSlideshowEditor : undefined,
      onGeneratedVideo: (video: AIStudioVideoResult) => { if (!generatedOpeningClaimed.current) editVideo(video, "generate", true); },
      onSelectVideo: (video: AIStudioVideoResult) => {
        editVideo(video, "generate");
      },
      imageSelectionLabel: slideshowRegenerationImage ? "Replace selected slide" as const : "Add to slideshow" as const,
      onSelectImage: (image: AIStudioImageResult) => { if (slideshowEditor.current?.useImage(image, undefined, slideshowRegenerationImage?.id)) { setSlideshowRegenerationImage(null); setDrawerOpen(false); setStep("edit"); setStepOpen(prev => ({ ...prev, edit: true })); revealOnMobile("controls"); } },
      onSelectSlideshow: (images: AIStudioImageResult[]) => { if (slideshowRegenerationImage) return false; if (!slideshowEditor.current?.useSlideshow(images)) return false; setSlideshowRegenerationImage(null); setDrawerOpen(false); setStep("edit"); setStepOpen(prev => ({ ...prev, edit: true })); revealOnMobile("controls"); return true; },
      onGeneratedSlideshow: (images: AIStudioImageResult[]) => { if (slideshowRegenerationImage) return false; if (!slideshowEditor.current?.useSlideshow(images)) return false; setSlideshowRegenerationImage(null); setShowGenerationResults(false); setDrawerOpen(false); setStep("edit"); setStepOpen(prev => ({ ...prev, edit: true })); setView("results"); setLibraryTab("results"); revealOnMobile("controls"); return true; },
    },
  };

  const scheduleSidebarOpen = step === "schedule" || stepOpen.schedule;
  function closeScheduleSidebar() {
    const fallback = stepOpen.edit || !stepOpen.create ? (format === "hook" ? "demo" : "edit") : "create";
    setEditExpanded(false);
    setStep(fallback);
    setStepOpen({ create: fallback === "create", edit: fallback !== "create", schedule: false });
    revealOnMobile("controls");
  }
  const backToEditFromSchedule = () => {
    setEditExpanded(false);
    setStep(format === "hook" ? "demo" : "edit");
    setStepOpen({ create: false, edit: true, schedule: false });
    revealOnMobile("controls");
  };
  const savedPostPreview = scheduleOutput ? <div role="region" aria-label={format === "slideshow" ? "Saved slideshow preview" : "Saved video preview"} tabIndex={0} className={cn(styles.savedPreview, styles.savedPreviewFit)}>
    <header className={styles.savedPreviewHeader}>
      <span aria-hidden="true" />
      <h2 className={styles.savedPreviewTitle}>Post preview</h2>
      <span aria-hidden="true" />
    </header>
    {scheduleOutput.kind === "media_asset" ? <div className={styles.savedPreviewMedia}><video src={scheduleOutput.url} controls playsInline className={styles.savedPreviewVideo} /></div> : <div className={styles.savedSlides}>{(scheduleOutput.slides ?? [scheduleOutput.url]).map((url, index) => <figure key={`${index}:${url}`}><img src={url} alt={`Saved slide ${index + 1}`} width={1080} height={1350} /><figcaption>{index + 1}</figcaption></figure>)}</div>}
    <p className={styles.savedPreviewName}>{scheduleOutput.title}</p>
  </div> : null;

  const hasSelectedVideo = Boolean(selectedVideo);
  const hasScheduleOutput = Boolean(scheduleOutput);
  const studioSteps: ExploreStudioStepMeta[] = useMemo(() => (
    [
      { id: "step-create", number: 1, label: "Compose", done: Boolean(hasSelectedVideo || (format === "slideshow" && hasScheduleOutput)) },
      { id: "step-edit", number: 2, label: format === "hook" ? "Demo & Edit" : "Edit", done: Boolean(hasScheduleOutput || demoSelected) },
    ]
  ), [hasSelectedVideo, format, hasScheduleOutput, demoSelected]);

  const activeStepId = step === "create" || (step === "schedule" && stepOpen.create && !stepOpen.edit) ? "step-create" : "step-edit";

  function handleJumpToStep(stepId: string) {
    if (stepId === "step-create") {
      setEditExpanded(false);
      setStep("create");
      setStepOpen({ create: true, edit: false, schedule: false });
      revealOnMobile("controls");
      return;
    }
    if (stepId === "step-edit") {
      setEditExpanded(false);
      setStep(format === "hook" ? "demo" : "edit");
      setStepOpen({ create: false, edit: true, schedule: false });
      revealOnMobile("controls");
      return;
    }
    if (stepId === "step-schedule") {
      if (format === "slideshow" && (slideshowSaving || slideshowUploadBusy)) return;
      if (format !== "slideshow") {
        requestSchedule();
        return;
      }
      setEditExpanded(false);
      setStep("schedule");
      setStepOpen(prev => ({
        create: prev.create && !prev.edit,
        edit: prev.edit || !prev.create,
        schedule: true,
      }));
      revealOnMobile("controls");
    }
  }

  function toggleScheduleSidebar() {
    if (scheduleSidebarOpen) {
      closeScheduleSidebar();
      return;
    }
    handleJumpToStep("step-schedule");
  }

  function handleCreateStepOpenChange(open: boolean) {
    setStepOpen(prev => ({ ...prev, create: open }));
    if (open && (step !== "schedule" || !stepOpen.schedule)) {
      setEditExpanded(false);
      setStep("create");
    }
  }

  function handleEditStepOpenChange(open: boolean) {
    if (!open) {
      setStepOpen(prev => ({ ...prev, edit: false }));
      return;
    }
    setStepOpen(prev => ({ ...prev, edit: true }));
    if (format === "wall_text" && !selectedVideo && !isExploreUuid(editVideoId)) return;
    if (step !== "schedule" || !stepOpen.schedule) {
      setEditExpanded(false);
      setStep(format === "hook" ? "demo" : "edit");
    }
  }

  function handleScheduleStepOpenChange(open: boolean) {
    if (!open) {
      setStepOpen(prev => ({ ...prev, schedule: false }));
      if (step === "schedule") {
        const fallback = stepOpen.edit ? (format === "hook" ? "demo" : "edit") : "create";
        setSyncedStep(fallback);
        setStep(fallback);
      }
      return;
    }
    if (format === "slideshow" && (slideshowSaving || slideshowUploadBusy)) return;
    setEditExpanded(false);
    setStep("schedule");
    setStepOpen(prev => ({ ...prev, schedule: true }));
  }

  function handleLibraryTabChange(nextTab: ExploreLibraryTabId) {
    if (deskEditTab && activeStepId === "step-edit") {
      setEditExpanded(false);
      setStep("create");
      setStepOpen({ create: true, edit: false, schedule: false });
    }
    setLibraryTab(nextTab);
    if (nextTab === "viral") {
      setEditExpanded(false);
      if (format !== "slideshow") setShowGenerationResults(false);
      setView("references");
    } else if (nextTab === "results") {
      setEditExpanded(false);
      if (format !== "slideshow") setShowGenerationResults(false);
      setView("results");
    }
  }

  function handleRailSelectVideo(asset: MediaAsset) {
    if (generating || source.busy) return;
    // Switch to assets mode first so any rejection error surfaces visibly in Step 1.
    setVideoMode("assets");
    const accepted = videoSelection.selectAsset(asset);
    setDrawerOpen(false);
    if (accepted) {
      setInlineOpeningError(null);
    } else {
      setStep("create");
      setStepOpen(prev => (prev.create ? prev : { ...prev, create: true }));
    }
  }

  const showFreeGenerationBadge = !localPreview && freeVideoPassShowsRemainingGeneration(subscription.data?.freeVideoPass, subscription.data?.isActive);
  const topBarActions = (
    <>
      {format === "hook" && editExpanded && workflowHomeName !== "Explore" ? (
        <Link href={workflowHomeHref} className="shrink-0 rounded-md px-2 py-1.5 text-xs text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus">
          {workflowHomeName}
        </Link>
      ) : null}
      {showFreeGenerationBadge ? (
        <span role="status" data-free-video-pass-badge="available" className="relative mr-1.5 inline-flex h-8 shrink-0 items-center justify-center rounded-[10px] border border-border bg-card px-3 pb-1 text-[11px] font-semibold leading-none text-foreground-strong">
          <span className="whitespace-nowrap">1 generation left</span>
          <span data-free-video-pass-tag="free" className="absolute -bottom-2 -right-2 inline-flex items-center justify-center rounded-full border border-dashed border-emerald-400/80 bg-[#0b1713] px-2 py-[2px] text-[8px] font-bold uppercase leading-none tracking-wider text-emerald-400 shadow-xs">Free</span>
        </span>
      ) : null}
      {format === "slideshow" ? (
        <Link href="/avatars?tab=saved" className="hidden shrink-0 rounded-md border border-border px-3 py-1.5 text-xs font-semibold hover:bg-card-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:inline-flex">
          Saved slideshows
        </Link>
      ) : null}
    </>
  );

  const viralSection = (
    <section aria-label="References" className={styles.referenceArea}>
      {showCreatorAccountMenu && creatorAccounts.catalogueError ? <p role="alert" className="mb-3 text-sm text-muted">{creatorAccounts.catalogueError} <Button type="button" size="sm" variant="outline" onClick={creatorAccounts.retryCatalogue}>Retry creator accounts</Button></p> : null}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">{creatorAccounts.selectedId ? `${creatorAccounts.accounts.find(account => account.id === creatorAccounts.selectedId)?.label ?? "Creator account"} · Choose a reference to recreate.` : "Watch an example, then choose Recreate."}</p>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {showCreatorAccountMenu ? <CreatorAccountMenu accounts={creatorAccounts.accounts} selectedId={creatorAccounts.selectedId} onSelect={id => { setPreviewReference(null); setCategories([]); creatorAccounts.select(id); }} /> : null}
          {!creatorAccounts.selectedId ? <>
            <ProductFitFocusToggle detected={detectedProductFit} focus={feedFocus} hasTargetedItems={hasTargetedItems} disabled={loading} onFocusChange={setFeedFocus} />
            <FilterMenu activeCategories={categories} categories={options} count={filtered.length} disabled={loading} views={format === "hook" ? { sort: viewSort, filter: viewFilter, onSort: setViewSort, onFilter: setViewFilter } : undefined} productFit={hasTargetedItems ? { detected: detectedProductFit, focus: feedFocus, onFocusChange: setFeedFocus, hasTargetedItems } : undefined} onClear={() => { setCategories([]); setViewSort("highest"); setViewFilter("all"); setFeedFocus("all"); }} onToggle={(category, checked) => setCategories(current => checked ? [...current, category] : current.filter(value => value !== category))} />
          </> : null}
        </div>
      </div>
      {loading ? <ReferenceGridSkeleton /> : creatorAccounts.error ? <div role="alert" className="p-4"><p>{creatorAccounts.error}</p><Button type="button" variant="outline" onClick={creatorAccounts.retry}>Retry creator videos</Button></div> : referencesQuery.isError && !localPreview && !creatorAccounts.selectedId ? <LoadError onRetry={() => void referencesQuery.refetch()} /> : visible.length ? <div ref={observeReferenceGrid} onPointerEnter={() => { if (startingFrameEnabled && (format !== "hook" || Boolean(creatorAccounts.selectedId))) void preloadHookStartingFrameWorkspace().catch(() => undefined); }} onFocusCapture={() => { if (startingFrameEnabled && (format !== "hook" || Boolean(creatorAccounts.selectedId))) void preloadHookStartingFrameWorkspace().catch(() => undefined); }} className={cn(styles.referenceGrid, presentation.exampleGrid)}>{visible.map((item, index) => <ReferenceCard key={item.id} reference={item} priority={index < 8} canOpenSource={localPreview ? false : accessState !== "locked"} paidSourceVerified={canBrowseAllReferences} compact showActionLabel overlayActions={format === "hook"} hideCaption={format === "wall_text"} formatBadge={format === "hook" && (isHookVocalReactionId(item.id) || item.workflowRecipe === "hook_vocal") ? "With sound" : undefined} preloadStartingFrame={!item.fromUnifiedLibrary && (format !== "hook" || Boolean(creatorAccounts.selectedId))} isSelected={reference?.id === item.id} onPreview={() => { setPreviewSlide(0); setPreviewReference(item); }} onRecreate={() => selectReference(item)} />)}</div> : <EmptyReferences format={format} hasFilters={categories.length > 0 || (format === "hook" && viewFilter !== "all") || (hasTargetedItems && Boolean(detectedProductFit) && feedFocus === "for_your_app")} onClear={() => { setCategories([]); setViewFilter("all"); setViewSort("highest"); setFeedFocus("all"); }} />}
      {hasLockedReferences && !loading ? <ReferenceFeedUpgrade loading={checkingFeedAccess} failed={subscription.isError} retry={() => { void subscription.refetch(); }} /> : null}
      {canBrowseAllReferences && filtered.length > 0 ? <div ref={observeReferenceEnd} data-reference-scroll-end className="mt-6 border-t border-border pt-4"><p className="text-xs text-muted" role="status">{visible.length} of {filtered.length} references</p></div> : null}
    </section>
  );

  const resultsSection = (
    <>
      {format !== "slideshow" && selectedVideo && (localPreview || source.mode !== "generate") ? (
        <div data-active-clip-card className="mb-3 flex flex-col gap-4 rounded-xl border border-border/75 bg-card p-4 sm:flex-row sm:items-center sm:gap-6">
          <video
            src={selectedVideo.url}
            controls
            playsInline
            preload="metadata"
            className="mx-auto max-h-[440px] w-auto max-w-full shrink-0 rounded-lg bg-black/40 object-contain sm:mx-0 sm:max-w-[60%]"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground-strong">{selectedVideo.title}</p>
            <p className="text-xs text-muted">Active clip loaded in Step 2</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setStep(format === "hook" ? "demo" : "edit");
                setStepOpen(prev => ({ ...prev, edit: true }));
                setDrawerOpen(false);
              }}
            >
              Edit in Step 2
            </Button>
            {source.mode !== "generate" ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setVideoMode("generate");
                  chooseOpeningInCreate();
                }}
              >
                Switch to Generate
              </Button>
            ) : null}
          </div>
          </div>
        </div>
      ) : null}
      <div ref={setResultsTarget} hidden={format !== "slideshow" && (source.mode !== "generate" || (localPreview && Boolean(selectedVideo)))} className={styles.results} />
      {format !== "slideshow" && source.mode !== "generate" && !selectedVideo ? (
        <div className={styles.emptyResult}>
          <span className={styles.emptyIcon}><Film aria-hidden="true" /></span>
          <h3 className="text-base font-semibold">Using your uploaded or library clip</h3>
          <p className="max-w-sm text-xs leading-5 text-muted">Switch to Generate in Step 1 to view AI generations here, or edit your selected clip in Step 2.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => { setVideoMode("generate"); chooseOpeningInCreate(); }}>Switch to Generate</Button>
        </div>
      ) : null}
    </>
  );

  const libraryRail = (
    <ExploreLibraryRail
      ownerId={user?.uid ?? null}
      localPreview={localPreview}
      activeTab={libraryTab}
      drawerMode="all"
      onTabChange={handleLibraryTabChange}
      viralContent={viralSection}
      viralLabel="Viral library"
      resultsContent={resultsSection}
      resultsLabel={resultLabel}
      resultsCount={selectedVideo ? 1 : undefined}
      onSelectVideo={format !== "slideshow" ? handleRailSelectVideo : undefined}
      hidePhotosTab
      hideVideosTab={format === "slideshow"}
      hideAudioTab
      collapseSecondaryTabs={deskEditTab}
      editTab={deskEditTab ? {
        label: "Edit and schedule",
        active: activeStepId === "step-edit",
        onSelect: () => handleJumpToStep("step-edit"),
        attachPane: setEditPaneSlot,
      } : undefined}
    />
  );

  const stageSlides = format === "slideshow"
    ? (scheduleOutput?.slides?.length
      ? scheduleOutput.slides
      : previewSlideshow?.images?.length
        ? previewSlideshow.images.map(image => image.url)
        : reference?.slides?.map(slide => slide.url) ?? [])
    : [];
  const clampedStageSlideIndex = stageSlides.length ? Math.min(activeSlideIndex, stageSlides.length - 1) : 0;
  const preferReferenceStage =
    format !== "slideshow" &&
    step === "create" &&
    source.mode === "generate" &&
    Boolean(reference || startingFrame) &&
    !savedOutput;
  const stageReadyVideoUrl =
    format !== "slideshow" && !preferReferenceStage
      ? (savedOutput?.url ?? selectedVideo?.url ?? null)
      : null;
  const stageReadyVideoLabel =
    format !== "slideshow" && !preferReferenceStage
      ? (savedOutput?.title ?? selectedVideo?.title ?? null)
      : null;

  const stagePreviewProps = {
    mode: format,
    readyVideoUrl: stageReadyVideoUrl,
    readyVideoLabel: stageReadyVideoLabel,
    presenterImageUrl: format !== "slideshow" ? (startingFrame?.url ?? null) : null,
    presenterLabel: startingFrame ? "Starting frame" : null,
    referencePosterUrl: reference?.posterUrl ?? null,
    referenceVideoUrl: reference?.videoUrl ?? null,
    referenceTitle: reference?.title ?? null,
    captionText: format === "wall_text" && !reference ? "Your on-screen hook text appears live here" : null,
    slideImageUrl: format === "slideshow" ? (stageSlides[clampedStageSlideIndex] ?? null) : null,
    slideIndex: clampedStageSlideIndex,
    slideTotal: stageSlides.length,
    onClickEmptyViral: browseReferences,
  };
  const hasStagePreviewContent = Boolean(
    stageReadyVideoUrl ||
      (format !== "slideshow" && startingFrame?.url) ||
      reference?.posterUrl ||
      stageSlides.length > 0,
  );
  const livingStage = <ExploreStagePreview {...stagePreviewProps} />;
  const compactLivingStage = <ExploreStagePreview {...stagePreviewProps} variant="compact" />;

  const livingStageControls = format === "wall_text" && !stageReadyVideoUrl ? (
    <div className="flex flex-wrap items-center justify-center gap-1.5">
      <button
        type="button"
        onClick={browseReferences}
        className="inline-flex h-7 items-center rounded-full border border-border/75 bg-card px-3 text-xs font-medium text-muted transition-colors hover:border-foreground/30 hover:text-foreground"
      >
        {reference ? "Swap viral example" : "Browse viral library"}
      </button>
    </div>
  ) : format === "slideshow" && stageSlides.length > 0 ? (
    <div
      role="group"
      aria-label="Slide filmstrip"
      data-stage-slide-filmstrip
      className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5"
    >
      {stageSlides.map((url, idx) => (
        <button
          key={`${url}:${idx}`}
          type="button"
          aria-label={`Preview slide ${idx + 1}`}
          aria-pressed={clampedStageSlideIndex === idx}
          onClick={() => chooseSlide(idx)}
          className={cn(
            "relative h-12 w-10 shrink-0 overflow-hidden rounded-lg bg-card text-xs font-semibold transition-all",
            clampedStageSlideIndex === idx
              ? "border-2 border-foreground-strong shadow-xs"
              : "border border-border/75 opacity-75 hover:opacity-100",
          )}
        >
          <img src={imagePickerThumbnailUrl(url, 256) ?? url} alt="" width={40} height={48} decoding="async" className="h-full w-full object-cover" />
          <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[10px] font-semibold text-white">
            {idx + 1}
          </span>
        </button>
      ))}
    </div>
  ) : format === "hook" && !stageReadyVideoUrl ? (
    <div className="flex flex-wrap items-center justify-center gap-1.5">
      <button
        type="button"
        onClick={browseReferences}
        className="inline-flex h-7 items-center rounded-full border border-border/75 bg-card px-3 text-xs font-medium text-muted transition-colors hover:border-foreground/30 hover:text-foreground"
      >
        {reference ? "Swap viral hook" : "Browse viral hooks"}
      </button>
      {startingFrameEnabled && reference && !reference.fromUnifiedLibrary && !isHookVocalReactionId(reference.id) && reference.workflowRecipe !== "hook_vocal" ? (
        <button
          type="button"
          disabled={generating || source.busy}
          onClick={openHookPreparation}
          className="inline-flex h-7 items-center rounded-full border border-border/75 bg-card px-3 text-xs font-medium text-muted transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
        >
          {startingFrame ? "Change frame" : "Custom frame"}
        </button>
      ) : null}
    </div>
  ) : null;

  return <>
    <div
      ref={mainArea}
      data-format={format}
      data-stage={step}
      data-has-video={Boolean(selectedVideo)}
      data-editing={editExpanded}
      className={cn(styles.workspace, styles.studioWorkspace, creation.shell, presentation.videoWorkspace, format === "slideshow" && slideshowLayout.workspace)}
    >
      <ExploreStudioShell
        activeFormat={format}
        pageTitle={workflowTitle}
        backHref={(format === "hook" && editExpanded) ? undefined : workflowHomeHref}
        onBackClick={(format === "hook" && editExpanded) ? showClipPreviews : undefined}
        backLabel={(format === "hook" && editExpanded) ? "Back to videos overview" : `Back to ${workflowHomeName}`}
        fullFocus={format === "hook" && editExpanded}
        topBarActions={topBarActions}
        steps={deskEditTab ? undefined : studioSteps}
        dockAllSteps={deskEditTab}
        activeStepId={activeStepId}
        onJumpToStep={handleJumpToStep}
        stage={step === "create" && hasStagePreviewContent ? livingStage : undefined}
        compactStage={step === "create" && hasStagePreviewContent ? compactLivingStage : undefined}
        stageControls={step === "create" && hasStagePreviewContent ? livingStageControls : undefined}
        railOpen={drawerOpen}
        onRailOpenChange={setDrawerOpen}
        activeDrawerSection={libraryTab === "viral" ? "viral" : "library"}
        hasViralDrawer
        onOpenViralDrawer={() => {
          if (scheduleSidebarOpen) closeScheduleSidebar();
          setEditExpanded(false);
          setView("references");
          setLibraryTab("viral");
        }}
        onOpenLibraryDrawer={() => {
          if (scheduleSidebarOpen) closeScheduleSidebar();
          if (libraryTab === "viral") {
            setView("results");
            setLibraryTab("results");
          }
        }}
        scheduleSidebarOpen={scheduleSidebarOpen}
        onToggleScheduleSidebar={toggleScheduleSidebar}
        library={libraryRail}
        libraryLabel={libraryTab === "viral" ? "Viral library" : "Your library"}
      >
        <div
          data-workflow-steps-stack
          className="flex min-w-0 flex-col gap-3.5"
        >
        <WorkflowStepCard
          id="step-create"
          stepNumber={1}
          title={format === "slideshow" ? "Create slideshow" : format === "wall_text" ? "Create background video" : "Create hook video"}
          subtitle={format === "slideshow" ? "Pick a viral style or describe your slides" : format === "wall_text" ? "Generate an AI background, upload a clip, or reuse from Library" : "Recreate a viral hook, or upload your own clip"}
          summary={selectedVideo ? selectedVideo.title : reference ? reference.title : undefined}
          done={Boolean(selectedVideo || (format === "slideshow" && scheduleOutput))}
          open={stepOpen.create || editInPane}
          active={step === "create"}
          onOpenChange={handleCreateStepOpenChange}
          footer={<div ref={setCreateActionsTarget} data-step-action-slot className={styles.stepActionSlot} hidden={format !== "slideshow" && source.mode !== "generate"} />}
        >
          <div ref={controlsArea} className={cn(styles.stepCreateBody, presentation.controls)}>
            {format !== "slideshow" ? (
              <div className={presentation.createIntro}>
                <WorkflowVideoSourceSection kind="hook" label={TITLES[format]} hideHeading selection={videoSelection} disabled={generating} uploadHint="MP4, MOV or WebM · 1–120 seconds · Up to 250 MB" description="Choose a video to trim, add text and save in this workflow." previewAssets={localPreview ? previewAssets : undefined} />
                {source.mode !== "generate" ? (
                  <p role="status" className="text-xs leading-5 text-muted">
                    {source.busy ? "Preparing your video…" : importedReady ? "Your clip is ready. Continue in Step 2 to trim it or add text." : format === "wall_text" ? "Choose a clip to trim and add your text on screen." : "Choose a clip to trim, add text and attach an optional demo."}
                    {localPreview ? " Preview · uploads stay on your device." : ""}
                  </p>
                ) : null}
              </div>
            ) : null}
            <div ref={setControlsTarget} className={cn(creation.generationFields, styles.createControls)} hidden={format !== "slideshow" && source.mode !== "generate"} />
          </div>
        </WorkflowStepCard>

        {(() => { const editCard = (
        <WorkflowStepCard
          id="step-edit"
          stepNumber={2}
          title={format === "slideshow" ? "Edit slides" : format === "hook" ? "Demo, clips & audio" : "Edit video & text"}
          subtitle={format === "slideshow" ? "Arrange slides, edit on-slide text, and style captions" : format === "hook" ? "Attach an app demo, edit either clip, and set background audio" : "Remix or customize on-screen text, trim, and adjust audio"}
          summary={format === "hook" ? (demoSelected ? "Hook + demo" : selectedVideo ? "Hook ready" : undefined) : format === "wall_text" ? (selectedVideo ? "Clip loaded" : undefined) : scheduleOutput ? "Slideshow saved" : undefined}
          done={Boolean(scheduleOutput || demoSelected)}
          open={editExpanded || stepOpen.edit || editInPane}
          active={step === "demo" || step === "edit"}
          onOpenChange={handleEditStepOpenChange}
          footer={
            format === "hook" ? (
              <div ref={setDemoActionsTarget} data-hook-demo-footer data-step-action-slot className={styles.stepActionSlot} hidden={clipStageVisible} />
            ) : undefined
          }
        >
          {format === "hook" ? (
            <div className={styles.hookEditWorkspace} data-editing={editExpanded ? "true" : "false"} data-step2-layout="editor">
              {/* UGC-UI-20261209-STEP2-EDITOR-LAYOUT: one combined preview beside the clip list, audio and Schedule. */}
              <div ref={setEditSequenceTarget} data-step2-preview-slot hidden={!clipStageVisible || editExpanded} className={styles.step2PreviewSlot} />
              <section hidden={!clipStageVisible} className={cn(styles.results, styles.clipStage)} data-editing={editExpanded} aria-label="Clip previews and editor">
                <header className={styles.clipStageHeader}>
                  <div>
                    <h2 className="text-base font-semibold">{editExpanded ? `Edit ${editTarget === "demo" ? "demo video" : "hook video"}` : "Your videos"}</h2>
                    <p className={editExpanded ? "sr-only" : "mt-1 text-xs leading-5 text-muted"}>{editExpanded ? "Changes apply to this clip only." : "Preview and edit each clip before combining them."}</p>
                  </div>
                  <div ref={setClipActionsTarget} hidden={!editExpanded} className={styles.clipActions} aria-label="Clip edit action" />
                </header>
                <div className={styles.clipScrollArea} tabIndex={0} role="region" aria-label="Clip preview and editing controls">
                  <div className={styles.clipEditorBody} data-editing={editExpanded}>
                    <div className={styles.clipPreviews} data-has-demo={demoSelected} data-has-clips={Boolean(selectedVideo || demoSelected)}>
                      <div ref={setEditResultsTarget} className={styles.clipPreviewCard} data-clip-empty={!selectedVideo} hidden={editExpanded && editTarget !== "opening"}>
                        {!selectedVideo ? (
                          <div className={styles.emptyClip}>
                            <span className={styles.emptyClipIcon}><Film aria-hidden="true" /></span>
                            <div className={styles.emptyClipCopy}>
                              <div className={styles.emptyClipTitle}><h3>Hook video</h3></div>
                              <p aria-live="polite">{restoredVideo.isFetching ? "Restoring your video…" : source.busy ? "Preparing your opening video…" : restoredVideo.isError ? "This saved clip is unavailable. Upload or choose another video here." : demoSelected ? "You can schedule your demo on its own, or add an opening here." : "Upload or choose an opening video, a demo, or both."}</p>
                            </div>
                            <div className={styles.emptyClipActions} data-overview-upload="neutral">
                              <WorkflowClipSourceActions tone="neutral" label="hook video" disabled={generating || source.busy || restoredVideo.isFetching} onUpload={uploadOpeningHere} onGenerate={() => { setVideoMode("generate"); chooseOpeningInCreate(); }} onChooseAssets={() => { setInlineOpeningError(null); setOpeningAssetsOpen(true); }} />
                            </div>
                            {inlineOpeningError ? <p role="alert" className="col-span-full text-xs text-destructive">{inlineOpeningError}</p> : null}
                          </div>
                        ) : null}
                      </div>
                      <div ref={setDemoEditResultsTarget} className={styles.clipPreviewCard} data-clip-empty={!demoSelected} hidden={editExpanded && editTarget !== "demo"} />
                    </div>
                    <div ref={setEditControlsTarget} tabIndex={-1} className={cn(styles.editControls, styles.clipTools)} hidden={!editExpanded} aria-label="Selected clip editing tools" />
                  </div>
                </div>
              </section>
              <aside data-hook-demo-setup data-inspector-sheet="true" hidden={editExpanded} className={cn(presentation.controls, styles.hookDemoSetup, styles.hookInspectorCol)}>
                <div className={styles.hookInspectorHeader}>
                  <h3 className="text-sm font-semibold text-foreground-strong">Audio</h3>
                  <p className="mt-0.5 text-xs text-muted">Background audio and demo sound balance</p>
                </div>
                <div ref={setDemoControlsTarget} className={styles.hookInspectorBody} />
                <div hidden={!clipStageVisible} data-inspector-schedule-footer className={styles.hookInspectorFooter}>
                  <div ref={setOverviewScheduleTarget} className="flex w-full flex-wrap items-center justify-end gap-2 [&>button]:flex-1" />
                </div>
              </aside>
              <div ref={setDemoResultsTarget} hidden={clipStageVisible} className={styles.results} />
            </div>
          ) : format === "wall_text" ? (
            <div className="flex min-w-0 flex-1 flex-col">
              {!selectedVideo ? (
                <section aria-label="Text on screen edit setup" className={styles.emptyResult}>
                  <span className={styles.emptyIcon}><Film aria-hidden="true" /></span>
                  <h2 className="text-lg font-semibold">Choose a video to start editing</h2>
                  <p role="status" className="max-w-lg text-sm leading-6 text-muted">{source.busy || restoredVideo.isFetching ? "Preparing your video…" : restoredVideo.isError ? "This saved video is unavailable. Upload or choose another video." : "Upload, choose a saved video, or generate a background. Then add your text and trim the clip."}</p>
                  <WorkflowClipSourceActions presentation="inline" label="text on screen video" disabled={generating || source.busy || restoredVideo.isFetching} onUpload={uploadOpeningHere} onChooseAssets={() => { setInlineOpeningError(null); setOpeningAssetsOpen(true); }} onGenerate={() => { setVideoMode("generate"); chooseOpeningInCreate(); }} />
                  {inlineOpeningError ? <p role="alert" className="text-sm text-destructive">{inlineOpeningError}</p> : null}
                  <Button type="button" variant="ghost" size="sm" disabled={generating || source.busy} onClick={chooseOpeningInCreate}><ArrowLeft aria-hidden="true" />Back to Compose</Button>
                </section>
              ) : null}
              <div hidden={!selectedVideo} className={styles.wallEditLayout}>
                <div className={styles.wallEditBody}>
                  <div ref={setEditResultsTarget} className={styles.wallEditPreview} />
                  <div data-wall-inspector-sheet="true" className={styles.wallInspectorSheet}>
                    <div ref={setEditControlsTarget} className={cn(styles.editControls, styles.wallInspectorControls)} />
                    <div ref={setEditActionsTarget} className={cn(presentation.wallEditToolbar, styles.wallInspectorFooter)} aria-label="Text on screen edit actions" />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className={styles.slideshowEditLayout}>
              <div ref={setEditResultsTarget} className={cn(styles.results, styles.slideshowEditPreview)} />
              <div ref={setEditControlsTarget} className={cn(styles.editControls, styles.slideshowEditInspector)} />
            </div>
          )}
        </WorkflowStepCard>
        );
        return editInPane && editPaneSlot ? createPortal(editCard, editPaneSlot) : editCard; })()}

        <ExploreScheduleSidebar
          open={scheduleSidebarOpen}
          onOpenChange={open => { if (!open) closeScheduleSidebar(); }}
          title={format === "slideshow" ? "Schedule slideshow" : "Schedule video"}
        >
          <WorkflowStepCard
            id="step-schedule"
            stepNumber={3}
            title="Schedule & publish"
            subtitle="Accounts, caption, and 24-hour schedule"
            open={scheduleSidebarOpen}
            active={scheduleSidebarOpen}
            onOpenChange={handleScheduleStepOpenChange}
          >
            <div className={styles.scheduleSidebarBody}>
              <div className={styles.scheduleSidebarForm}>
                <FormatSchedulePanel actionsTarget={scheduleActionsTarget} key={`${format}:${selectedVideo?.id ?? "owned-slides"}`} format={format} draftScopeId={selectedVideo?.id ?? "owned-slides"} preparing={format !== "slideshow" && Boolean(selectedVideo || demoSelected || source.busy) && !scheduleOutput} pendingSource={source.busy || format === "slideshow" && (slideshowSaving || slideshowUploadBusy)} active={scheduleSidebarOpen} output={scheduleOutput} pendingComposition={backgroundScheduling && !scheduleOutput ? format === "wall_text" ? { ...wallComposition, resolve: resolveWallComposition } : pendingComposition : null} localPreview={localPreview} imageOnly={format === "slideshow"} backLabel="Back to Edit" onBackToEdit={backToEditFromSchedule} />
                <div ref={setScheduleActionsTarget} hidden={!scheduleSidebarOpen} data-schedule-action-slot data-step-action-slot className={cn(styles.stepActionSlot, "pt-3")} />
              </div>
              {format === "hook" ? (
                <div ref={setScheduleResultsTarget} hidden={!scheduleSidebarOpen} className={styles.scheduleSidebarPreview} />
              ) : savedPostPreview ? (
                <div className={styles.scheduleSidebarPreview}>
                  {savedPostPreview}
                </div>
              ) : null}
            </div>
          </WorkflowStepCard>
        </ExploreScheduleSidebar>
        </div>
      </ExploreStudioShell>
    </div>
    {hookPreparation && reference?.id === hookPreparation.referenceId ? <HookStartingFrameWorkspace key={[keyframeOwnerId, hookPreparation.draftId, reference.id].join(":")} presentation="recreation" preparationFormat={format === "wall_text" ? "wall_text" : "hook"} reference={reference} ownerId={keyframeOwnerId} draftId={hookPreparation.draftId} previewRuntime={keyframePreviewRuntime} onClose={closeHookPreparation} onUseStartingFrame={useHookStartingFrame} /> : null}
    <Suspense fallback={null}><div className="contents">
    {controlsTarget && resultsTarget ? !frameSelection.ready ? createPortal(<div role={frameSelection.error ? "alert" : "status"}>{frameSelection.error ?? "Restoring your starting frame…"}{frameSelection.error ? <><Button onClick={frameSelection.retry}>Retry</Button><Button variant="outline" onClick={clearStyleReference}>Clear saved selection</Button></> : null}</div>, controlsTarget) : format === "slideshow" ? <ImagePanel active accessState={accessState} accessMessage={localPreview ? "Preview · generation disabled" : getAIStudioAccessMessage(accessState)} creditCost={subscription.data?.imageGenerationCreditCost ?? 1} creditsRemaining={subscription.data?.creditsRemaining ?? null} freeVideoPassAvailable={Boolean(subscription.data?.freeVideoPass?.available)} recreateView={recreateView} /> : <VideoPanel active accessState={accessState} accessMessage={localPreview ? "Preview · generation disabled" : getAIStudioAccessMessage(accessState)} creditsPerSecond={subscription.data?.videoGenerationCreditsPerSecond} creditsRemaining={subscription.data?.creditsRemaining ?? null} freeVideoPassAvailable={Boolean(subscription.data?.freeVideoPass?.available)} recreateView={recreateView} /> : null}
    {controlsTarget && frameSelection.ready && frameSelection.error ? createPortal(<p role="alert">{frameSelection.error}</p>, controlsTarget) : null}
    </div></Suspense>

    {format !== "slideshow" && selectedVideo ? <FormatVideoEditor key={`${user?.uid}:${selectedVideo.id}`} format={format} fullDurationHookText={format === "hook"} showSoundControls={format !== "hook"} prepareInSequence={format === "hook"} pairedAudioPreviewUrl={format === "hook" ? hookPairedAudioPreviewUrl : null} video={selectedVideo} remixReference={clipReference} remixReferences={references} previewText={previewText} localPreview={localPreview} active={format === "wall_text" ? (step === "edit" || stepOpen.edit) : (clipStageVisible && (!editExpanded || editTarget === "opening"))} editingActive={format === "wall_text" ? (step === "edit" || stepOpen.edit) : (editExpanded && editTarget === "opening")} onEdit={() => openClipEditor("opening")} previewActions={changeOpeningAction} controlsTarget={editControlsTarget} actionsTarget={format === "wall_text" ? editActionsTarget : clipActionsTarget} resultsTarget={editResultsTarget} enabled={finishingEnabled && !localPreview} pendingSource={source.busy} prepareRequest={backgroundScheduling ? 0 : scheduleRequest} onClipStateChange={reportOpeningClip} onPreparationChange={reportOpeningPreparation} onPreviewChange={reportOpeningPreview} backLabel={format === "wall_text" ? "Back to Compose" : "Back to videos"} onBackToPreview={format === "wall_text" ? chooseOpeningInCreate : showClipPreviews} onDirty={markDirty} onSaved={acceptOpening} onContinue={format === "wall_text" ? requestSchedule : () => { setEditExpanded(false); setStep("demo"); }} continueLabel={format === "wall_text" ? "Schedule video" : "Back to videos"} textStyleLayout="wide" /> : null}
    {format === "hook" ? <FormatDemoSection hideDemoUpload key={`demo:${user?.uid}:${format}:${contentDemoId ?? "workflow"}`} contentDemoId={contentDemoId} format={format} videoId={selectedVideo?.mediaAssetId ?? selectedVideo?.id ?? (isExploreUuid(editVideoId) ? editVideoId : null)} opening={openingOutput} openingRevision={openingRevision} finalVideo={localPreview && previewFinalVideo ? { ...previewFinalVideo, kind: "media_asset" } : scheduleOutput?.kind === "media_asset" ? { ...scheduleOutput, kind: "media_asset" } : null} active={step === "demo" || stepOpen.edit} scheduleActive={step === "schedule"} scheduleResultsTarget={scheduleResultsTarget} prepareRequest={backgroundScheduling ? 0 : scheduleRequest} backgroundScheduling={backgroundScheduling} openingClipState={openingClipState} onPendingCompositionChange={reportPendingComposition} openingPreparation={openingPreparation} openingPreview={openingPreview?.segment.id === (selectedVideo?.mediaAssetId ?? selectedVideo?.id) ? openingPreview : null} sourcePreview={selectedVideo ? { name: selectedVideo.title, url: selectedVideo.url, duration: selectedVideo.durationSeconds } : importedPreview} editActive={clipStageVisible && editExpanded && editTarget === "demo"} editPreviewActive={clipStageVisible && (!editExpanded || editTarget === "demo")} editControlsTarget={editControlsTarget} editActionsTarget={clipActionsTarget} editSequenceTarget={editSequenceTarget} editResultsTarget={demoEditResultsTarget} onEdit={() => openClipEditor("demo")} onEditDone={applyDemoEdits} enabled={finishingEnabled && !localPreview} pendingSource={source.busy} controlsTarget={demoControlsTarget} actionsTarget={demoActionsTarget} resultsTarget={demoResultsTarget} onDirty={markDemoDirty} localPreview={localPreview} onSelectionChange={reportDemoSelection} onFinalRequiredChange={setFinalPassRequired} onSaved={acceptOutput} onSkip={() => { setDemoSelected(false); setSavedOutput(openingOutput); setEditExpanded(false); setStep("schedule"); setStepOpen(prev => ({ create: prev.create && !prev.edit, edit: prev.edit || !prev.create, schedule: true })); setDrawerOpen(false); }} onContinue={requestSchedule} overviewScheduleTarget={overviewScheduleTarget} previewAssets={localPreview ? previewAssets : undefined} pairedAudioReferences={hookPairedAudioReferences} selectedPairedReferenceId={selectedPairedReferenceId} selectedVideoSoundOn={selectedVideoSoundOn} pairedAudioResolving={pairedAudioResolving} onPairedAudioPreviewUrlChange={setHookPairedAudioPreviewUrl} /> : null}
    {format === "slideshow" ? <FormatSlideshowEditor libraryItemId={searchParams.get("slideshowId")} key={`${user?.uid}:slideshow`} reference={reference} legacyReferences={references} previewText={previewText} previewImages={localPreview && reference?.id === previewSlideshow?.referenceId ? previewSlideshow?.images : undefined} controllerRef={slideshowEditor} slideIndex={activeSlideIndex} active={step === "edit" || stepOpen.edit} previewActive={step === "edit" || stepOpen.edit || slideshowOverviewVisible} onEdit={() => { setStep("edit"); setStepOpen(prev => ({ ...prev, edit: true })); revealOnMobile("controls"); }} generationBusy={generating} controlsTarget={editControlsTarget} actionsTarget={editActionsTarget} resultsTarget={editResultsTarget} localPreview={localPreview} savingEnabled={slideshowSavingEnabled} onDirty={markDirty} onSaved={acceptOutput} onContinue={() => { setDrawerOpen(false); setStep("schedule"); setStepOpen(prev => ({ create: prev.create && !prev.edit, edit: prev.edit || !prev.create, schedule: true })); revealOnMobile("controls"); }} onRegenerate={regenerateSlide} onBusyChange={reportSlideshowBusy} onBackToPreview={() => { setStep("create"); setStepOpen(prev => ({ ...prev, create: true, edit: false })); setView("results"); revealOnMobile("controls"); }} onGoToCreate={() => { setSlideshowRegenerationImage(null); setStep("create"); setStepOpen(prev => ({ ...prev, create: true, edit: false })); revealOnMobile("controls"); }} /> : null}
    {slideshowRegenerationImage ? <Dialog open onOpenChange={open => { if (!open) { setSlideshowRegenerationImage(null); slideshowEditor.current?.startNewSlide(); } }}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[min(1100px,calc(100vw-2rem))] flex-col overflow-hidden sm:max-w-none">
        <header className="pr-8"><DialogTitle>Recreate slide {regenerationSlideNumber}</DialogTitle><DialogDescription>Generate a new image, then choose Replace selected slide. The rest of your slideshow stays intact.</DialogDescription></header>
        <div className="grid min-h-0 gap-4 overflow-y-auto md:grid-cols-2"><section aria-label="Slide generation controls"><div ref={setRegenerationControls} /><div ref={setRegenerationActions} /></section><section ref={setRegenerationResults} aria-label="Slide replacement options" /></div>
      </DialogContent>
    </Dialog> : null}
    <WorkflowVideoAssetPicker open={openingAssetsOpen} onOpenChange={setOpeningAssetsOpen} ownerId={user?.uid ?? null} selectedId={selectedVideo?.mediaAssetId ?? undefined} previewAssets={localPreview ? previewAssets : undefined} description="Choose an opening video to add to this workflow." onSelect={asset => { if (source.busy || generating || !videoSelection.selectAsset(asset)) return false; setInlineOpeningError(null); return true; }} />
    <ReferencePreviewDialog key={`${previewReference?.id}:${previewSlide}`} initialSlide={previewSlide} open={Boolean(previewReference)} onOpenChange={open => { if (!open) setPreviewReference(null); }} reference={previewReference} canOpenSource={localPreview ? false : accessState !== "locked"} paidSourceVerified={canBrowseAllReferences} />
  </>;
}
