"use client";

import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { getVideoModelCreditsPerSecond } from "@/lib/billing/generation-credit-policy";
import { useBillingSubscription } from "@/components/billing/use-billing-subscription";
import { useAIStudioAccess } from "@/components/generation/use-ai-studio-access";
import { useAuth } from "@/contexts/auth-context";
import { getAIStudioAccessMessage } from "@/lib/ai-studio/access-policy";
import { CREATOR_REFERENCES } from "@/lib/ai-studio/creator-references";
import { fetchAIStudioMediaAsset } from "@/lib/ai-studio/media-client";
import { uploadAIStudioReferenceMedia } from "@/lib/ai-studio/reference-media-upload";
import { createWorkflowGenerationClient, getWorkflowGenerationBilledDuration, getWorkflowGenerationDraftError, persistWorkflowGenerationJobs, readWorkflowGenerationJobs, readWorkflowGenerationRequest, recoverWorkflowGenerationRequest, workflowGenerationRequestStorageKey, workflowGenerationStorageKey, type WorkflowGenerationBatch, type WorkflowGenerationDraft, type WorkflowImageSource, type WorkflowKind } from "@/lib/explore/workflow-generation-client";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { persistJobIdInUrl, useBackgroundJobs, usePersistedJobIdFromUrl, useRetryBackgroundJob } from "@/lib/jobs/background-job-client";
import type { MediaAsset } from "@/lib/media/types";
import type { AIStudioVideoAspectRatio } from "@/lib/ai-studio/generation-settings";
import { workflowVisitStorage } from "@/lib/explore/workflow-visit-storage";
import { workflowDraftStorage, workflowDraftRequestStorage, workflowRequestDraft } from "@/lib/explore/workflow-draft-lifecycle";
import { fetchFormatReferenceImage } from "@/lib/explore/format-reference-images";
import { workflowGenerationPrompt } from "@/lib/explore/workflow-generation-client";

export type WorkflowGenerationView = {
  busy: boolean;
  disabled: boolean;
  error: string | null;
  notice: string | null;
  message: string;
  results: MediaAsset[];
  selected: MediaAsset | null;
  pendingCount?: number;
  pendingPreview?: { aspectRatio: AIStudioVideoAspectRatio; referenceImageUrl: string | null; label: string; prompt?: string; createdAt?: string };
  failedJobId?: string | null;
  canRetryFailedJob?: boolean;
  retryingFailedJob?: boolean;
  onRetryFailedJob?: () => void;
  /** 1-based original batch slot index by completed MediaAsset ID (preserves V1/V2/V3 when a slot fails). */
  resultSlotNumbers?: Record<string, number>;
  /** 1-based original batch slot indices that failed or were cancelled. */
  failedSlotIndices?: number[];
  /** Live estimated credit cost for the active draft (shown on the ready Generate CTA). */
  requiredCredits?: number;
  /** True when the signed-in account has fewer credits than requiredCredits. */
  insufficientCredits?: boolean;
  /** Draft readiness error shown even when credits are insufficient so founders know what else is needed. */
  draftError?: string | null;
  onGenerate: () => void;
  selectResult: (id: string) => void;
  refreshStatus: () => void;
};

const useSafeRetryBackgroundJob =
  typeof useRetryBackgroundJob === "function"
    ? useRetryBackgroundJob
    : () => ({ isPending: false, mutateAsync: async () => undefined });

const STORAGE_CHANGED = "ugc-explore:generation-jobs-changed";
const JOB_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const terminal = new Set(["completed", "failed", "cancelled"]);

function describeActiveJobStage(stage: string | null | undefined): { label: string; message: string } | null {
  switch (stage) {
    case "preparing_talking_head_scene_frame":
    case "waiting_for_scene_frame_provider":
      return {
        label: "Building opening scene",
        message: "Placing your influencer into the reference scene. You can leave and return anytime.",
      };
    case "preparing_cutout_portrait":
      return {
        label: "Preparing cutout portrait",
        message: "Preparing your studio cutout influencer portrait. This is cached for future videos.",
      };
    case "generating_talking_head_voice":
      return {
        label: "Generating voiceover",
        message: "Recording one continuous ElevenLabs voiceover for your script…",
      };
    case "waiting_for_video_provider":
      return {
        label: "Animating influencer",
        message: "Animating your influencer's lip-sync and facial delivery. This usually takes 1–2 minutes.",
      };
    case "compositing_talking_head_video":
      return {
        label: "Stitching video & demo",
        message: "Stitching your hook, demo clips, and master voiceover into one final MP4…",
      };
    case "validating_video_output":
      return {
        label: "Finalizing video",
        message: "Checking audio/video sync before saving your finished video…",
      };
    case "uploading_video":
    case "uploading_output":
      return {
        label: "Saving final video",
        message: "Almost done — saving your finished video to your library…",
      };
    default:
      return null;
  }
}

const emptyView = (message: string): WorkflowGenerationView => ({
  busy: false, disabled: true, error: null, notice: null, message, results: [], selected: null,
  onGenerate() {}, selectResult() {}, refreshStatus() {},
});

/** Preview never mounts auth/access/job queries. Connected drafts reset on account change. */
export function WorkflowAccountBoundary({ enabled, children }: { enabled: boolean; children: (ownerId: string | null) => ReactNode }) {
  return enabled ? <AccountBoundary>{children}</AccountBoundary> : children(null);
}

function AccountBoundary({ children }: { children: (ownerId: string | null) => ReactNode }) {
  const { loading, user } = useAuth();
  return children(!loading && user ? user.uid : null);
}

export type RestoredWorkflowGenerationSelection = { assetId: string | null; asset: MediaAsset | null; ready: boolean; allowAutomaticSelection?: boolean };
export function WorkflowGenerationBoundary({ enabled, ownerId, draft, children, restoredSelection, onSelectionChange, draftId }: {
  enabled: boolean;
  ownerId: string | null;
  draft: WorkflowGenerationDraft;
  children: (generation: WorkflowGenerationView | null) => ReactNode;
  restoredSelection?: RestoredWorkflowGenerationSelection;
  onSelectionChange?: (asset: MediaAsset | null) => void;
  draftId?: string;
}) {
  if (!enabled) return children(null);
  if (!ownerId) return children(emptyView("Sign in before generating a video."));
  return <ConnectedGeneration key={`${ownerId}:${draft.kind}:${draftId ?? "legacy"}`} ownerId={ownerId} draft={draft} restoredSelection={restoredSelection} onSelectionChange={onSelectionChange} draftId={draftId}>{children}</ConnectedGeneration>;
}

function subscribeToStoredJobs(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(STORAGE_CHANGED, notify);
  return () => { window.removeEventListener("storage", notify); window.removeEventListener(STORAGE_CHANGED, notify); };
}

function getStoredJobsSnapshot(ownerId: string, kind: WorkflowKind, draftId?: string) {
  try { return (draftId ? workflowDraftStorage(window.localStorage, draftId) : kind === "hook" ? workflowVisitStorage(window.sessionStorage) : window.localStorage).getItem(workflowGenerationStorageKey(ownerId, kind)) ?? ""; }
  catch { return ""; }
}

function getStoredRequestSnapshot(ownerId: string, kind: WorkflowKind) {
  try { return window.localStorage.getItem(workflowGenerationRequestStorageKey(ownerId, kind)) ?? ""; }
  catch { return "storage-unavailable"; }
}

function ConnectedGeneration({ ownerId, draft, children, restoredSelection, onSelectionChange, draftId }: {
  ownerId: string;
  draft: WorkflowGenerationDraft;
  children: (generation: WorkflowGenerationView) => ReactNode;
  restoredSelection?: RestoredWorkflowGenerationSelection;
  onSelectionChange?: (asset: MediaAsset | null) => void;
  draftId?: string;
}) {
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const queryClient = useQueryClient();
  const access = useAIStudioAccess();
  const billing = useBillingSubscription({ freshOnMount: true, refreshOnFocus: true });
  const [submittedIds, setSubmittedIds] = useState<string[] | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const recoveringRef = useRef(false);
  const submittingRef = useRef(false);
  const [submittedPreview, setSubmittedPreview] = useState<{ aspectRatio: AIStudioVideoAspectRatio; referenceImageUrl: string | null; quantity: number; prompt: string; createdAt: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const getSnapshot = useCallback(() => getStoredJobsSnapshot(ownerId, draft.kind, draftId), [ownerId, draft.kind, draftId]);
  const stored = useSyncExternalStore(subscribeToStoredJobs, getSnapshot, () => "");
  const storedIds = readWorkflowGenerationJobs({ getItem: () => stored }, ownerId, draft.kind);
  const getRequestSnapshot = useCallback(() => getStoredRequestSnapshot(ownerId, draft.kind), [ownerId, draft.kind]);
  const storedRequest = useSyncExternalStore(subscribeToStoredJobs, getRequestSnapshot, () => "");
  let requestError: string | null = null;
  try { readWorkflowGenerationRequest({ getItem: () => storedRequest }, ownerId, draft.kind); }
  catch (error) { requestError = error instanceof Error ? error.message : "Could not verify request recovery."; }
  const recoveryPending = Boolean(storedRequest);
  const urlParameter = draft.kind === "hook" ? "hookJob" : "phoneJob";
  const urlJob = usePersistedJobIdFromUrl(urlParameter);
  // hookJob remains a durable receipt in the URL. It must not silently select
  // yesterday's result after the automatic editing visit has expired.
  const jobIds = submittedIds ?? (storedIds.length ? storedIds : draft.kind !== "hook" && urlJob && JOB_ID.test(urlJob) ? [urlJob] : []);
  const jobQueries = useBackgroundJobs(jobIds);
  const retryJob = useSafeRetryBackgroundJob();
  const jobs = jobQueries.flatMap((query) => query.data ? [query.data] : []);
  const invalidJob = jobs.some((job) => job.jobType !== "video_generation" || job.projectId !== "ai-studio");
  const assetIds = invalidJob ? [] : jobs.flatMap((job) => {
    const output = job.output;
    if (job.status !== "completed" || !output || typeof output !== "object" || Array.isArray(output)) return [];
    return typeof output.mediaAssetId === "string" && JOB_ID.test(output.mediaAssetId) ? [output.mediaAssetId] : [];
  });
  const distinctAssetIds = [...new Set([...assetIds, ...(restoredSelection?.ready && restoredSelection.assetId ? [restoredSelection.assetId] : [])])];
  const mediaQueries = useQueries({ queries: distinctAssetIds.map((assetId) => ({
    queryKey: ["explore-generation-media", ownerId, assetId],
    queryFn: async () => {
      const token = await getCurrentUserIdToken(ownerId);
      if (!token) throw new Error("Sign in to view your generated video.");
      const asset = await fetchAIStudioMediaAsset(assetId, token, { generationDetails: true });
      if (!active.current) throw new Error("This workflow is no longer active.");
      if (asset.id !== assetId || asset.collection !== "video" || asset.status !== "ready" || asset.sourceType !== "generated_video" || !asset.url.startsWith("https://")) {
        throw new Error("The generated video is not ready to preview.");
      }
      return asset;
    },
    retry: 1,
  })) });
  const currentResults = mediaQueries.flatMap((query) => query.data ? [query.data] : []);
  // A verified chosen result may belong to an earlier batch. Keep its exact ID,
  // even if the newest saved batch no longer includes it.
  const restoredAsset = restoredSelection?.ready && restoredSelection.assetId === restoredSelection.asset?.id ? restoredSelection.asset : null;
  const results = restoredAsset && !currentResults.some(asset => asset.id === restoredAsset.id) ? [...currentResults, restoredAsset] : currentResults;
  const requestedId = restoredSelection ? restoredSelection.assetId : selectedId;
  const selected = restoredSelection && !restoredSelection.ready ? null : requestedId ? results.find(asset => asset.id === requestedId) ?? null : restoredSelection?.allowAutomaticSelection === false ? null : results[0] ?? null;
  const queryError = jobQueries.some((query) => query.isError) || mediaQueries.some((query) => query.isError);
  const pending = jobQueries.some((query) => query.isPending) || mediaQueries.some((query) => query.isPending);
  const busy = submitting || recovering || pending || jobs.some((job) => !terminal.has(job.status));
  const nonStalledBusy = submitting || recovering || pending || jobs.some((job) => !terminal.has(job.status) && job.status !== "stalled");
  const uncertainProvider = jobs.some((job) => job.error?.code === "provider_submission_uncertain");
  const failedJobs = jobs.filter((job) => job.status === "failed" || job.status === "cancelled");
  const retryableFailedJob = jobs.find((job) => (job.status === "failed" || job.status === "stalled") && Boolean(job.error?.retryable));
  const failedJob = retryableFailedJob ?? failedJobs[0];
  const missingOutputJob = jobs.find((job) => {
    if (job.status !== "completed") return false;
    const output = job.output;
    return !output || typeof output !== "object" || Array.isArray(output) || typeof output.mediaAssetId !== "string" || !JOB_ID.test(output.mediaAssetId);
  });
  const missingOutput = Boolean(missingOutputJob);
  const failedJobId = failedJob?.id ?? missingOutputJob?.id ?? null;
  const canRetryFailedJob = Boolean(retryableFailedJob && !nonStalledBusy);
  const resultSlotNumbers: Record<string, number> = {};
  const failedSlotIndices: number[] = [];
  if (jobIds.length > 1) {
    for (let index = 0; index < jobIds.length; index += 1) {
      const job = jobs.find((value) => value.id === jobIds[index]);
      if (!job) continue;
      if (job.status === "failed" || job.status === "cancelled") {
        failedSlotIndices.push(index + 1);
      } else if (
        job.status === "completed" &&
        job.output &&
        typeof job.output === "object" &&
        !Array.isArray(job.output) &&
        typeof job.output.mediaAssetId === "string" &&
        JOB_ID.test(job.output.mediaAssetId)
      ) {
        resultSlotNumbers[job.output.mediaAssetId] = index + 1;
      }
    }
  }
  const draftError = getWorkflowGenerationDraftError(draft);
  const rate = getVideoModelCreditsPerSecond(draft.settings.model);
  const requiredCredits = getWorkflowGenerationBilledDuration(draft) * draft.settings.quantity * (rate ?? 0);
  const validBilling = Boolean(billing.data && billing.data.userId === ownerId && Number.isFinite(rate) && rate! > 0 && Number.isFinite(billing.data.creditsRemaining) && billing.data.creditsRemaining >= 0);
  const billingReady = !billing.isError && validBilling && !billing.isPending;
  const insufficientCredits = billingReady && billing.data!.creditsRemaining < requiredCredits;
  const selectionUnavailable = Boolean(restoredSelection?.ready && requestedId && !selected && !pending);
  const disabled = access !== "pro" || !billingReady || insufficientCredits || busy || recoveryPending || queryError || invalidJob || missingOutput || uncertainProvider || Boolean(draftError) || restoredSelection?.ready === false || selectionUnavailable;
  const statusError = requestError ?? (recoveryPending ? "The previous request is not confirmed. Refresh status to recover it; no new generation will be submitted."
    : billing.isError || (billing.data && !validBilling) ? "Could not confirm generation credits for this account. Refresh status before generating."
    : selectionUnavailable ? "Your saved selected video is unavailable. Retry recovery or choose another video; it will not be replaced automatically."
    : invalidJob ? "This saved job does not belong to video generation. Open the correct workflow."
    : queryError ? "Could not load the saved generation status. Refresh status before starting another request."
    : missingOutput ? "The saved job completed without a video reference. Contact support with the job ID."
    : failedJob?.error?.message ?? (failedJob?.status === "cancelled" ? "This generation was cancelled." : null));
  const terminalKey = jobs.filter((job) => terminal.has(job.status)).map((job) => `${job.id}:${job.status}`).join("|");
  useEffect(() => {
    if (terminalKey) void queryClient.invalidateQueries({ queryKey: ["billing-subscription", ownerId] });
  }, [terminalKey, queryClient, ownerId]);
  useEffect(() => {
    if (restoredSelection?.ready && restoredSelection.allowAutomaticSelection !== false && !restoredSelection.assetId && selected) onSelectionChange?.(selected);
  }, [restoredSelection?.ready, restoredSelection?.allowAutomaticSelection, restoredSelection?.assetId, selected, onSelectionChange]);

  const [client] = useState(() => createWorkflowGenerationClient({
    getOwnerToken: () => getCurrentUserIdToken(ownerId),
    fetch: (...args) => fetch(...args),
    createIdempotencyKey: () => crypto.randomUUID(),
    assertActive() { if (!active.current) throw new Error("This workflow is no longer active."); },
    recovery: {
      ownerId, kind: draft.kind, storage: () => draftId ? workflowDraftRequestStorage(window.localStorage, workflowGenerationRequestStorageKey(ownerId, draft.kind), draftId) : window.localStorage,
      onChange: () => window.dispatchEvent(new Event(STORAGE_CHANGED)),
      withLock: async (work) => {
        if (!navigator.locks) throw new Error("This browser cannot safely coordinate generation across tabs. Use a browser with Web Locks support.");
        return navigator.locks.request(workflowGenerationRequestStorageKey(ownerId, draft.kind), { ifAvailable: true }, (lock) => {
          if (!lock) throw new Error("Another tab is starting this workflow. Refresh status first.");
          return work();
        });
      },
    },
    async uploadImage(image: WorkflowImageSource) {
      if (image.assetId) {
        const asset = await fetchFormatReferenceImage(image.assetId, ownerId);
        if (!active.current) throw new Error("This workflow is no longer active.");
        return { url: asset.url, assetId: asset.id };
      }
      let file = image.file;
      if (!file) {
        const reference = CREATOR_REFERENCES.find((item) => item.src === image.url);
        if (!reference) throw new Error("Choose or upload the reference image again.");
        if (!await getCurrentUserIdToken(ownerId)) throw new Error("Sign in before uploading a reference image.");
        const response = await fetch(reference.src);
        if (!response.ok) throw new Error("Could not load this creator image.");
        const blob = await response.blob();
        file = new File([blob], reference.fileName, { type: blob.type || "image/png" });
      }
      if (!active.current) throw new Error("This workflow is no longer active.");
      const uploaded = await uploadAIStudioReferenceMedia(file, "image", undefined, ownerId);
      return { url: uploaded.asset.url, assetId: uploaded.asset.id };
    },
    async uploadReference(source, kind, options) {
      if (!source.file) throw new Error(`Choose the reference ${kind} file again.`);
      const maxDur = options?.maxDurationSeconds ?? 30;
      const result = await uploadAIStudioReferenceMedia(source.file, kind, maxDur, ownerId, { maxAudioDurationSeconds: 30, requireVideoReferenceRatio: false });
      if (!active.current) throw new Error("This workflow is no longer active.");
      const duration = result.asset.durationSeconds;
      if (!duration || !Number.isFinite(duration)) throw new Error("The uploaded reference has no valid duration.");
      return { url: result.asset.url, assetId: result.asset.id, duration };
    },
  }));

  const acceptBatch = useCallback((batch: WorkflowGenerationBatch, originDraft: string | null | undefined = draftId) => {
    if (draftId && originDraft !== draftId) {
      // Read-only recovery can resolve an older account-wide uncertain request.
      // Store its receipt with its original task, never with the newly open one.
      if (originDraft) persistWorkflowGenerationJobs(workflowDraftStorage(window.localStorage, originDraft), ownerId, draft.kind, batch);
      setNotice("An earlier generation was recovered. Open its saved draft or find its video in Creative Assets.");
      window.dispatchEvent(new Event(STORAGE_CHANGED));
      return;
    }
    setSubmittedIds(batch.jobs.map((job) => job.jobId));
    setSelectedId(null);
    onSelectionChange?.(null);
    setNotice(batch.partial ? batch.message : null);
    try { persistWorkflowGenerationJobs(window.localStorage, ownerId, draft.kind, batch); } catch { /* Server jobs remain authoritative. */ }
    if (draft.kind === "hook") {
      try { persistWorkflowGenerationJobs(draftId ? workflowDraftStorage(window.localStorage, draftId) : workflowVisitStorage(window.sessionStorage), ownerId, draft.kind, batch); } catch { /* Durable receipts remain separate. */ }
    }
    try { persistJobIdInUrl(batch.jobs[0].jobId, urlParameter); } catch { /* Server jobs remain authoritative. */ }
    window.dispatchEvent(new Event(STORAGE_CHANGED));
    void queryClient.invalidateQueries({ queryKey: ["billing-subscription", ownerId] });
  }, [ownerId, draft.kind, urlParameter, queryClient, onSelectionChange, draftId]);

  const recover = useCallback(async (resolveUnreceived = false) => {
    if (!active.current || submittingRef.current || recoveringRef.current) return;
    recoveringRef.current = true;
    setRecovering(true);
    try {
      const pendingRequest = readWorkflowGenerationRequest(window.localStorage, ownerId, draft.kind);
      const originDraft = draftId && pendingRequest ? workflowRequestDraft(window.localStorage, workflowGenerationRequestStorageKey(ownerId, draft.kind), pendingRequest.requestKey) : undefined;
      const recovered = await recoverWorkflowGenerationRequest({ storage: window.localStorage, ownerId, kind: draft.kind,
        getOwnerToken: () => getCurrentUserIdToken(ownerId), fetch: (...args) => fetch(...args),
        assertActive() { if (!active.current) throw new Error("This workflow is no longer active."); },
        resolveUnreceived,
      });
      if (!active.current) return;
      if (recovered.batch) acceptBatch(recovered.batch, originDraft);
      if (recovered.message && (!draftId || originDraft === draftId)) setNotice(recovered.message);
      setActionError(recovered.resolved ? null : "The previous request is not fully confirmed. Refresh status later; starting another request is blocked to avoid duplicate charges.");
      window.dispatchEvent(new Event(STORAGE_CHANGED));
    } catch (error) {
      if (active.current) setActionError(error instanceof Error ? error.message : "Could not recover your request.");
    } finally { recoveringRef.current = false; if (active.current) setRecovering(false); }
  }, [ownerId, draft.kind, acceptBatch, draftId]);

  useEffect(() => { if (storedRequest) void recover(); }, [storedRequest, recover]);

  async function generate() {
    if (disabled || !active.current || submittingRef.current) return;
    submittingRef.current = true;
    setSubmittedPreview({ aspectRatio: draft.settings.aspectRatio, referenceImageUrl: draft.startingFrame?.url ?? draft.talkingHeadAutoReference?.posterUrl ?? (draft.referenceImages ? draft.referenceImages[0]?.url ?? null : draft.creator?.url ?? null), quantity: draft.settings.quantity, prompt: workflowGenerationPrompt(draft), createdAt: new Date().toISOString() });
    setSubmitting(true);
    setActionError(null);
    setNotice(null);
    try {
      const batch = await client.generate(draft);
      if (!active.current) return;
      acceptBatch(batch);
    } catch (error) {
      if (active.current) setActionError(error instanceof Error ? error.message : "Video generation could not start.");
    } finally {
      submittingRef.current = false;
      if (active.current) setSubmitting(false);
    }
  }

  const activeJob = jobs.find((job) => !terminal.has(job.status));
  const stageInfo = activeJob ? describeActiveJobStage(activeJob.stage) : null;

  const message = recovering ? "Recovering your saved request without starting another generation…"
    : recoveryPending ? "The previous request must be confirmed before another generation."
    : busy ? (submitting ? "Preparing your generation request…" : stageInfo?.message ?? "Your video is generating. You can leave and return to its saved status.")
    : access !== "pro" ? getAIStudioAccessMessage(access, billing.data?.status) ?? "Sign in to generate."
    : !billingReady ? "Checking generation credits…"
    : insufficientCredits ? `This generation needs ${requiredCredits} AI credits. You have ${billing.data!.creditsRemaining}.`
    : draftError ?? `This generation uses ${requiredCredits} AI credits.`;

  const unfinishedCount = jobIds.filter(id => {
    const job = jobs.find(value => value.id === id);
    if (!job) return true;
    if (job.status !== "completed") return !terminal.has(job.status);
    const output = job.output;
    return Boolean(output && typeof output === "object" && !Array.isArray(output) && typeof output.mediaAssetId === "string" && !currentResults.some(asset => asset.id === output.mediaAssetId));
  }).length;
  const pendingCount = busy ? submitting ? submittedPreview?.quantity ?? draft.settings.quantity : Math.max(1, unfinishedCount) : 0;
  const pendingPreview = {
    ...(submittedPreview ?? { aspectRatio: draft.settings.aspectRatio, referenceImageUrl: draft.startingFrame?.url ?? draft.talkingHeadAutoReference?.posterUrl ?? (draft.referenceImages ? draft.referenceImages[0]?.url ?? null : draft.creator?.url ?? null) }),
    label: submitting ? "Preparing your video" : recovering ? "Checking your saved video" : activeJob ? (stageInfo?.label ?? "Creating your video") : "Loading your video",
  };
  const onRetryFailedJob = useCallback(() => {
    if (!retryableFailedJob || retryJob.isPending || !active.current) return;
    setActionError(null);
    void retryJob.mutateAsync(retryableFailedJob.id).catch((error) => {
      if (active.current) {
        setActionError(
          error instanceof Error && error.message
            ? error.message
            : "Could not retry this generation.",
        );
      }
    });
  }, [retryableFailedJob, retryJob]);

  return children({
    busy,
    disabled,
    message,
    error: actionError ?? statusError,
    notice,
    results,
    selected,
    pendingCount,
    pendingPreview,
    failedJobId,
    canRetryFailedJob,
    retryingFailedJob: retryJob.isPending,
    onRetryFailedJob,
    ...(Object.keys(resultSlotNumbers).length ? { resultSlotNumbers } : {}),
    ...(failedSlotIndices.length ? { failedSlotIndices } : {}),
    ...(Number.isFinite(requiredCredits) && requiredCredits > 0 ? { requiredCredits } : {}),
    ...(insufficientCredits ? { insufficientCredits: true } : {}),
    ...(draftError ? { draftError } : {}),
    onGenerate: () => { void generate(); },
    selectResult: (id) => { const asset = results.find(value => value.id === id); if (asset) { setSelectedId(id); onSelectionChange?.(asset); } },
    refreshStatus: () => {
      void recover(true);
      for (const query of [...jobQueries, ...mediaQueries]) void query.refetch();
      void queryClient.invalidateQueries({ queryKey: ["billing-subscription", ownerId] });
      void queryClient.invalidateQueries({ queryKey: ["ai-studio-access", ownerId] });
    },
  });
}
