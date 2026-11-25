"use client";

import { ArrowLeft, ArrowRight, Film, Image as ImageIcon, Plus, Trash2, Upload, Volume2, VolumeX } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { WorkflowVideoAssetPicker } from "@/components/explore/workflow-video-asset-picker";
import { WorkflowImageAssetPicker } from "@/components/explore/workflow-image-overlays-panel";
import { uploadAIStudioReferenceMedia } from "@/lib/ai-studio/reference-media-upload";
import type { MediaAsset } from "@/lib/media/types";
import {
  MAX_EXPLORE_TIMELINE_BLOCKS,
  type ExploreImageBlockMotion,
  type ExploreTimelineBlock,
} from "@/worker/src/lib/explore-finishing-contract";

const IMAGE_DURATION_PRESETS_MS = [2000, 3000, 5000] as const;

export function normalizeTimelineBlocks(
  blocks: readonly ExploreTimelineBlock[] | undefined,
  hasDemo: boolean,
): ExploreTimelineBlock[] {
  if (!blocks?.length) {
    return hasDemo ? [{ kind: "opening" }, { kind: "demo" }] : [{ kind: "opening" }];
  }
  const filtered = blocks.filter(block => (block.kind === "demo" ? hasDemo : true));
  if (!filtered.some(block => block.kind === "opening")) {
    filtered.unshift({ kind: "opening" });
  }
  if (hasDemo && !filtered.some(block => block.kind === "demo")) {
    filtered.push({ kind: "demo" });
  }
  return filtered.slice(0, MAX_EXPLORE_TIMELINE_BLOCKS);
}

/** Canonicalizes custom blocks back to `undefined` when matching the plain
 * legacy `[opening]` or `[opening, demo]` sequence so legacy fingerprints stay untouched. */
export function compactTimelineBlocksForDraft(
  blocks: readonly ExploreTimelineBlock[],
  hasDemo: boolean,
): ExploreTimelineBlock[] | undefined {
  const normalized = normalizeTimelineBlocks(blocks, hasDemo);
  if (!hasDemo && normalized.length === 1 && normalized[0].kind === "opening") return undefined;
  if (hasDemo && normalized.length === 2 && normalized[0].kind === "opening" && normalized[1].kind === "demo") {
    return undefined;
  }
  return normalized;
}

/** Visual ordered sequence bar letting creators insert extra videos or
 * full-screen smart-fit screenshots BEFORE, BETWEEN, or AFTER clips. */
export function WorkflowBlockStrip({
  ownerId,
  connected,
  disabled = false,
  hasOpening,
  hasDemo,
  openingTitle,
  openingDurationSeconds,
  demoTitle,
  demoDurationSeconds,
  blocks,
  assetsById,
  onChange,
  onRegisterAsset,
}: {
  ownerId: string | null;
  connected: boolean;
  disabled?: boolean;
  hasOpening: boolean;
  hasDemo: boolean;
  openingTitle?: string;
  openingDurationSeconds?: number | null;
  demoTitle?: string;
  demoDurationSeconds?: number | null;
  blocks: readonly ExploreTimelineBlock[] | undefined;
  assetsById: Readonly<Record<string, MediaAsset>>;
  onChange: (next: ExploreTimelineBlock[] | undefined) => void;
  onRegisterAsset: (asset: MediaAsset) => void;
}) {
  const imageInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const [insertAt, setInsertAt] = useState<number | null>(null);
  const [imagePickerAt, setImagePickerAt] = useState<number | null>(null);
  const [videoPickerAt, setVideoPickerAt] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!hasOpening) return null;

  const list = normalizeTimelineBlocks(blocks, hasDemo);
  const isCustom = Boolean(compactTimelineBlocksForDraft(list, hasDemo));
  const atLimit = list.length >= MAX_EXPLORE_TIMELINE_BLOCKS;
  const busy = disabled || uploading;

  function commit(next: ExploreTimelineBlock[]) {
    onChange(compactTimelineBlocksForDraft(next, hasDemo));
  }

  function insertBlockAt(index: number, block: ExploreTimelineBlock) {
    if (list.length >= MAX_EXPLORE_TIMELINE_BLOCKS) return;
    const clamped = Math.max(0, Math.min(list.length, index));
    const next = [...list.slice(0, clamped), block, ...list.slice(clamped)];
    commit(next);
    setInsertAt(null);
  }

  function moveBlock(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    commit(next);
  }

  function updateBlock(index: number, nextBlock: ExploreTimelineBlock) {
    commit(list.map((item, i) => (i === index ? nextBlock : item)));
  }

  function removeBlock(index: number) {
    const item = list[index];
    if (!item || item.kind === "opening" || item.kind === "demo") return;
    commit(list.filter((_, i) => i !== index));
  }

  async function handleFileUpload(kind: "image" | "video", file: File, targetIndex: number) {
    if (!connected || !ownerId || busy || atLimit) return;
    setUploading(true);
    setError(null);
    try {
      const result = await uploadAIStudioReferenceMedia(file, kind, 120, ownerId, {
        requireVideoReferenceRatio: false,
        purpose: "explore-demo",
      });
      onRegisterAsset(result.asset);
      if (kind === "image") {
        insertBlockAt(targetIndex, { kind: "image", assetId: result.asset.id, durationMs: 3000, motion: "zoom_in" });
      } else {
        insertBlockAt(targetIndex, { kind: "video", assetId: result.asset.id });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not upload this ${kind}. Try another file.`);
    } finally {
      setUploading(false);
    }
  }

  const pendingSlot = insertAt ?? list.length;

  return (
    <section
      aria-label="Visual block sequence"
      className="space-y-3 rounded-xl border border-border/80 bg-card/60 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground-strong">
            Sequence order {isCustom ? `· ${list.length} blocks` : ""}
          </h3>
          <p className="text-[11px] text-muted">
            Insert screenshots or extra video clips anywhere between segments, or reorder blocks.
          </p>
        </div>
        {!atLimit ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!connected || !ownerId || busy}
            className="h-8 gap-1.5 text-xs"
            onClick={() => setInsertAt(insertAt === list.length ? null : list.length)}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>{uploading ? "Uploading…" : "Insert clip or image"}</span>
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-stretch gap-2">
        {list.map((block, index) => {
          const asset = block.kind === "video" || block.kind === "image" ? assetsById[block.assetId] : null;
          const label =
            block.kind === "opening"
              ? openingTitle || "Hook video"
              : block.kind === "demo"
              ? demoTitle || "Demo video"
              : asset?.title || (block.kind === "image" ? "Screenshot card" : "Extra video");
          const durationLabel =
            block.kind === "image"
              ? `${(block.durationMs / 1000).toFixed(1)}s`
              : block.kind === "opening" && openingDurationSeconds
              ? `${openingDurationSeconds.toFixed(1)}s`
              : block.kind === "demo" && demoDurationSeconds
              ? `${demoDurationSeconds.toFixed(1)}s`
              : asset?.durationSeconds
              ? `${asset.durationSeconds.toFixed(1)}s`
              : null;

          return (
            <div key={`${block.kind}:${"assetId" in block ? block.assetId : "primary"}:${index}`} className="flex items-center gap-1.5">
              {index === 0 && !atLimit ? (
                <button
                  type="button"
                  disabled={!connected || !ownerId || busy}
                  title="Insert block before first clip"
                  aria-label="Insert block at beginning"
                  onClick={() => setInsertAt(insertAt === 0 ? null : 0)}
                  className={`grid size-7 shrink-0 place-items-center rounded-full border border-dashed transition-colors ${
                    insertAt === 0
                      ? "border-foreground bg-card-muted text-foreground"
                      : "border-border text-muted hover:border-foreground/50 hover:text-foreground"
                  }`}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}

              <div className="flex min-w-[165px] max-w-[230px] flex-col gap-2 rounded-xl border border-border bg-card p-2.5">
                <div className="flex items-center gap-2">
                  <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-card-muted">
                    {block.kind === "image" && asset?.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={asset.thumbnailUrl || asset.url} alt="" className="size-full object-cover" />
                    ) : block.kind === "image" ? (
                      <ImageIcon className="size-4 text-muted" aria-hidden="true" />
                    ) : (
                      <Film className="size-4 text-muted" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="rounded bg-card-muted px-1 py-0.5 text-[10px] font-semibold tabular-nums text-muted">
                        {index + 1}
                      </span>
                      <span className="truncate text-xs font-medium text-foreground" title={label}>
                        {label}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted">
                      {block.kind === "opening"
                        ? "Opening"
                        : block.kind === "demo"
                        ? "Demo"
                        : block.kind === "image"
                        ? "Screenshot"
                        : "Video clip"}
                      {durationLabel ? ` · ${durationLabel}` : ""}
                    </p>
                  </div>
                </div>

                {block.kind === "image" ? (
                  <div className="space-y-1.5 border-t border-border/60 pt-2">
                    <div className="flex items-center gap-1" role="group" aria-label={`Block ${index + 1} duration`}>
                      {IMAGE_DURATION_PRESETS_MS.map(ms => (
                        <button
                          key={ms}
                          type="button"
                          disabled={busy}
                          aria-pressed={block.durationMs === ms}
                          onClick={() => updateBlock(index, { ...block, durationMs: ms })}
                          className={`h-6 flex-1 rounded border text-[11px] font-medium transition-colors ${
                            block.durationMs === ms
                              ? "border-foreground bg-card-muted text-foreground"
                              : "border-border text-muted hover:text-foreground"
                          }`}
                        >
                          {ms / 1000}s
                        </button>
                      ))}
                    </div>
                    <select
                      aria-label={`Block ${index + 1} image motion`}
                      disabled={busy}
                      value={block.motion ?? "none"}
                      onChange={event => {
                        const motion = event.currentTarget.value as ExploreImageBlockMotion;
                        updateBlock(index, {
                          kind: "image",
                          assetId: block.assetId,
                          durationMs: block.durationMs,
                          ...(motion !== "none" ? { motion } : {}),
                        });
                      }}
                      className="h-7 w-full rounded-md border border-border bg-card-muted px-2 text-[11px] text-foreground"
                    >
                      <option value="none">Still frame</option>
                      <option value="zoom_in">Slow zoom in</option>
                      <option value="zoom_out">Slow zoom out</option>
                    </select>
                  </div>
                ) : null}

                {block.kind === "video" ? (
                  <div className="flex items-center justify-between border-t border-border/60 pt-2">
                    <button
                      type="button"
                      disabled={busy}
                      aria-pressed={Boolean(block.muteOriginalAudio)}
                      onClick={() =>
                        updateBlock(index, {
                          kind: "video",
                          assetId: block.assetId,
                          ...(block.muteOriginalAudio ? {} : { muteOriginalAudio: true }),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted hover:text-foreground"
                    >
                      {block.muteOriginalAudio ? (
                        <>
                          <VolumeX className="size-3" aria-hidden="true" />
                          <span>Muted</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="size-3" aria-hidden="true" />
                          <span>Sound on</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : null}

                <div className="flex items-center justify-between gap-1 border-t border-border/60 pt-1.5">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      disabled={busy || index === 0}
                      aria-label={`Move block ${index + 1} earlier`}
                      className="size-6"
                      onClick={() => moveBlock(index, -1)}
                    >
                      <ArrowLeft className="size-3" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      disabled={busy || index === list.length - 1}
                      aria-label={`Move block ${index + 1} later`}
                      className="size-6"
                      onClick={() => moveBlock(index, 1)}
                    >
                      <ArrowRight className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                  {block.kind === "video" || block.kind === "image" ? (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      disabled={busy}
                      aria-label={`Remove block ${index + 1}`}
                      className="size-6 text-muted hover:text-destructive"
                      onClick={() => removeBlock(index)}
                    >
                      <Trash2 className="size-3" aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              </div>

              {!atLimit ? (
                <button
                  type="button"
                  disabled={!connected || !ownerId || busy}
                  title={`Insert clip or screenshot after block ${index + 1}`}
                  aria-label={`Insert block after position ${index + 1}`}
                  onClick={() => setInsertAt(insertAt === index + 1 ? null : index + 1)}
                  className={`grid size-7 shrink-0 place-items-center rounded-full border border-dashed transition-colors ${
                    insertAt === index + 1
                      ? "border-foreground bg-card-muted text-foreground"
                      : "border-border text-muted hover:border-foreground/50 hover:text-foreground"
                  }`}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>

      {insertAt !== null && !atLimit ? (
        <div
          role="region"
          aria-label="Insert block options"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card-muted/70 p-2.5"
        >
          <span className="text-xs font-medium text-foreground">
            Insert at position {insertAt + 1}:
          </span>
          <Button type="button" size="sm" variant="outline" disabled={busy} className="h-8 gap-1.5 text-xs" onClick={() => imageInput.current?.click()}>
            <Upload className="size-3.5" aria-hidden="true" />
            <span>Upload screenshot</span>
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} className="h-8 gap-1.5 text-xs" onClick={() => setImagePickerAt(insertAt)}>
            <ImageIcon className="size-3.5" aria-hidden="true" />
            <span>Saved image</span>
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} className="h-8 gap-1.5 text-xs" onClick={() => videoInput.current?.click()}>
            <Upload className="size-3.5" aria-hidden="true" />
            <span>Upload video</span>
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} className="h-8 gap-1.5 text-xs" onClick={() => setVideoPickerAt(insertAt)}>
            <Film className="size-3.5" aria-hidden="true" />
            <span>Saved video</span>
          </Button>
          <Button type="button" size="sm" variant="ghost" className="ml-auto h-8 text-xs" onClick={() => setInsertAt(null)}>
            Cancel
          </Button>
        </div>
      ) : null}

      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}

      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        aria-label="Upload screenshot block"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void handleFileUpload("image", file, pendingSlot);
        }}
      />
      <input
        ref={videoInput}
        type="file"
        accept="video/mp4,video/quicktime,video/webm"
        className="sr-only"
        aria-label="Upload extra video block"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void handleFileUpload("video", file, pendingSlot);
        }}
      />

      <WorkflowImageAssetPicker
        open={imagePickerAt !== null}
        onOpenChange={open => { if (!open) setImagePickerAt(null); }}
        ownerId={ownerId}
        title="Insert screenshot card"
        description="Landscape screenshots stay uncropped over a soft blurred backdrop on vertical videos."
        onSelect={asset => {
          onRegisterAsset(asset);
          insertBlockAt(imagePickerAt ?? list.length, { kind: "image", assetId: asset.id, durationMs: 3000, motion: "zoom_in" });
          setImagePickerAt(null);
        }}
      />
      <WorkflowVideoAssetPicker
        open={videoPickerAt !== null}
        onOpenChange={open => { if (!open) setVideoPickerAt(null); }}
        ownerId={ownerId}
        library="creative_assets"
        description="Insert an additional video clip into your sequence."
        onSelect={asset => {
          onRegisterAsset(asset);
          insertBlockAt(videoPickerAt ?? list.length, { kind: "video", assetId: asset.id });
          setVideoPickerAt(null);
          return true;
        }}
      />
    </section>
  );
}
