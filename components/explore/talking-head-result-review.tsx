"use client";

import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AiStudioCopyButton } from "@/components/generation/ai-studio-copy-button";
import { getAIStudioVideoResults } from "@/lib/ai-studio/media-results";
import type { WorkflowGenerationView } from "./workflow-generation-boundary";
import { WorkflowMediaPlayer, formatMediaSeconds } from "./hook-workflow-media-controls";
import { WorkflowPreviewCanvas } from "./workflow-preview-canvas";
import styles from "./talking-head-result-review.module.css";

function resolveResultVersionNumber(
  assetId: string,
  index: number,
  generation: WorkflowGenerationView,
): number {
  const explicit = generation.resultSlotNumbers?.[assetId];
  if (typeof explicit === "number" && Number.isInteger(explicit) && explicit >= 1) {
    return explicit;
  }
  const failedSlots = generation.failedSlotIndices;
  if (failedSlots && failedSlots.length > 0) {
    const failedSet = new Set(failedSlots);
    let slot = 1;
    let seen = 0;
    while (slot < 100) {
      if (!failedSet.has(slot)) {
        if (seen === index) return slot;
        seen += 1;
      }
      slot += 1;
    }
  }
  return index + 1;
}

/** Presentation only: selection and the Demo transition remain owned by the workflow. */
export function TalkingHeadResultReview({ generation, onContinue, includesDemo = false, onSchedule }: {
  generation?: WorkflowGenerationView;
  onContinue: () => void;
  includesDemo?: boolean;
  onSchedule?: () => void;
}) {
  const results = generation?.results.filter(asset => asset.collection === "video" && asset.status === "ready" && Boolean(asset.url?.trim())) ?? [];
  if (!generation || !results.length) {
    const unavailable = generation && generation.results.length > 0;
    return <>
      <WorkflowPreviewCanvas kind="hook" generation={unavailable ? { ...generation, results: [], selected: null, error: generation.error || "Your generated video is unavailable. Refresh status or choose another video from History." } : generation} />
      {unavailable ? <Button type="button" variant="outline" className={styles.refresh} disabled={generation.busy} onClick={generation.refreshStatus}>Refresh status</Button> : null}
    </>;
  }

  // Previewing a candidate never silently restores an explicitly cleared/missing selection.
  const selected = results.find(asset => asset.id === generation.selected?.id && generation.selected.status === "ready");
  const asset = selected ?? results[0];
  const details = getAIStudioVideoResults([asset], 1)[0];
  const prompt = typeof asset.metadata?.prompt === "string" ? asset.metadata.prompt : "";
  const activeVariantLabel =
    typeof asset.metadata?.variantLabel === "string" && asset.metadata.variantLabel.trim()
      ? asset.metadata.variantLabel.trim()
      : null;
  const activeVariantAngle =
    typeof asset.metadata?.variantAngle === "string" && asset.metadata.variantAngle.trim()
      ? asset.metadata.variantAngle.trim()
      : null;
  const activeDeliveryStyle =
    typeof asset.metadata?.deliveryStyle === "string" && asset.metadata.deliveryStyle.trim()
      ? asset.metadata.deliveryStyle.trim()
      : null;
  const facts = [
    details?.modelLabel,
    typeof asset.durationSeconds === "number" && Number.isFinite(asset.durationSeconds) && asset.durationSeconds > 0 ? formatMediaSeconds(asset.durationSeconds) : null,
    details?.resolution,
    asset.ratio !== "other" ? asset.ratio : null,
  ].filter(Boolean);

  const assetAvatarMode =
    typeof asset.metadata?.talkingHeadAvatarMode === "string"
      ? asset.metadata.talkingHeadAvatarMode
      : null;
  const assetIncludesDemo =
    assetAvatarMode !== null
      ? assetAvatarMode !== "full"
      : Boolean(
          includesDemo &&
            (!asset.metadata?.model ||
              asset.metadata.model === "heygen_avatar_6" ||
              asset.metadata.model === "magi_2"),
        );
  const readyToSchedule = Boolean(assetIncludesDemo && onSchedule);

  return <section className={styles.workspace} aria-label="Generated talking-head preview" aria-busy={generation.busy}>
    <header className={styles.heading}>
      <div>
        <h2>{readyToSchedule ? "Your video with demo is ready" : "Your video is ready"}</h2>
        <p>{readyToSchedule ? "Your hook, demo, and voiceover are stitched into one ready-to-post video." : "Review your clip, then continue to Demo."}</p>
      </div>
      <span className={styles.count}>{results.length} {results.length === 1 ? "video" : "videos"}</span>
    </header>
    {results.length > 1 ? <div className={styles.versions} role="group" aria-label="Choose generated video">
      {results.map((result, index) => {
        const versionNumber = resolveResultVersionNumber(result.id, index, generation);
        const variantLabel =
          typeof result.metadata?.variantLabel === "string" && result.metadata.variantLabel.trim()
            ? result.metadata.variantLabel.trim()
            : null;
        return (
          <Button
            key={result.id}
            type="button"
            variant="outline"
            aria-pressed={selected?.id === result.id}
            onClick={() => generation.selectResult(result.id)}
          >
            {variantLabel ? `V${versionNumber} · ${variantLabel}` : `Video ${versionNumber}`}
          </Button>
        );
      })}
    </div> : null}
    <div className={styles.review} data-ratio={asset.ratio}>
      <WorkflowMediaPlayer key={asset.id} asset={{ name: asset.title, url: asset.url, duration: asset.durationSeconds, width: asset.width ?? undefined, height: asset.height ?? undefined }} kind="video" label="Talking-head video preview" className={styles.player} />
      <div className={styles.info}>
        {activeVariantLabel || activeVariantAngle || activeDeliveryStyle ? (
          <p className={styles.help}>
            {[activeVariantLabel, activeVariantAngle, activeDeliveryStyle ? `Delivery: ${activeDeliveryStyle}` : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null}
        {facts.length ? <ul className={styles.facts} aria-label="Generated video details">{facts.map(fact => <li key={fact}>{fact}</li>)}</ul> : null}
        {!selected && results.length === 1 ? <Button type="button" variant="outline" onClick={() => generation.selectResult(asset.id)}>Use this video</Button> : null}
        {readyToSchedule ? <>
          <Button type="button" className={styles.continue} disabled={!selected} onClick={() => { if (selected) onSchedule?.(); }}>Schedule video<ArrowRight size={16} aria-hidden="true" /></Button>
          <Button type="button" variant="outline" className={styles.continue} disabled={!selected} onClick={() => { if (selected) onContinue(); }}>Edit / add captions or music</Button>
          <p className={styles.help}>Ready to schedule right away, or open the editor to add music, captions, or extra clips.</p>
        </> : <>
          <Button type="button" className={styles.continue} disabled={!selected} onClick={() => { if (selected) onContinue(); }}>Continue to Demo<ArrowRight size={16} aria-hidden="true" /></Button>
          <p className={styles.help}>Add an optional demo or refine this clip next.</p>
        </>}
        {prompt ? <details key={asset.id} className={styles.prompt}>
          <summary>Generation prompt</summary>
          <div className={styles.promptCopy}><AiStudioCopyButton kind="prompt" value={prompt} /></div>
          <p className={styles.promptText}>{prompt}</p>
        </details> : null}
      </div>
    </div>
    {generation.busy ? <p role="status" className={styles.help}>{generation.message}</p> : null}
    {generation.error ? (
      <div role="alert" className={styles.error}>
        <p style={{ margin: 0 }}>{generation.error}</p>
        {generation.failedJobId || (generation.canRetryFailedJob && generation.onRetryFailedJob) ? (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {generation.failedJobId ? (
              <span className="font-mono text-xs text-muted select-all">Job ID: {generation.failedJobId}</span>
            ) : null}
            {generation.canRetryFailedJob && generation.onRetryFailedJob ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={Boolean(generation.retryingFailedJob)}
                onClick={generation.onRetryFailedJob}
              >
                {generation.retryingFailedJob ? "Retrying…" : "Retry"}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    ) : null}
  </section>;
}
