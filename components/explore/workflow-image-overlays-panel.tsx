"use client";

import { useQuery } from "@tanstack/react-query";
import { Film, FolderOpen, Image as ImageIcon, Layers, Maximize2, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import creation from "@/components/explore/workflow-creation.module.css";
import { OverlayTimingBar } from "@/components/explore/format-text-overlays-editor";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { uploadAIStudioReferenceMedia } from "@/lib/ai-studio/reference-media-upload";
import { withReadDeadline } from "@/lib/http/read-deadline";
import type { MediaAsset } from "@/lib/media/types";
import {
  MAX_EXPLORE_IMAGE_OVERLAYS,
  type ExploreImageOverlay,
  type ExploreImageOverlayPlacement,
} from "@/worker/src/lib/explore-finishing-contract";

export type ResolvedOverlayAssetMap = Readonly<Record<string, MediaAsset>>;

const PLACEMENT_CHOICES: readonly { id: ExploreImageOverlayPlacement; label: string }[] = [
  { id: "top_center", label: "Top card" },
  { id: "center", label: "Center" },
  { id: "top_right", label: "Top right" },
  { id: "top_left", label: "Top left" },
  { id: "bottom_center", label: "Bottom" },
  { id: "fullscreen_cutaway", label: "Full-screen cutaway" },
];

const WIDTH_PRESETS = [
  { label: "Compact", value: 0.48 },
  { label: "Medium", value: 0.72 },
  { label: "Wide", value: 0.88 },
] as const;

const roundStepMs = (ms: number) => Math.round(ms / 100) * 100;
const formatSec = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
const isVideoAsset = (asset: MediaAsset) =>
  asset.collection === "video" || Boolean(asset.mimeType?.startsWith("video/"));

export function WorkflowImageAssetPicker({
  open,
  onOpenChange,
  ownerId,
  selectedId,
  allowVideos = false,
  title = "Choose a saved image",
  description = "Select a screenshot or image from Creative Assets.",
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerId: string | null;
  selectedId?: string;
  allowVideos?: boolean;
  title?: string;
  description?: string;
  onSelect: (asset: MediaAsset) => void;
}) {
  const [mediaTab, setMediaTab] = useState<"image" | "video">("image");
  const activeTab = allowVideos ? mediaTab : "image";

  const imageLibrary = useQuery<MediaAsset[]>({
    queryKey: ["explore-image-assets", ownerId],
    enabled: open && Boolean(ownerId) && activeTab === "image",
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      withReadDeadline(async bounded => {
        const token = await getCurrentUserIdToken(ownerId ?? undefined);
        if (!token) throw new Error("Sign in to browse your saved images.");
        bounded.throwIfAborted();
        const response = await fetch("/api/media?collection=image", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
          signal: bounded,
        });
        const value = (await response.json()) as { ok?: boolean; assets?: MediaAsset[] };
        if (!response.ok || value?.ok !== true || !Array.isArray(value.assets)) {
          throw new Error("Could not load saved images.");
        }
        return value.assets.filter(
          asset => asset && asset.status === "ready" && asset.mimeType?.startsWith("image/") && asset.url?.startsWith("https://"),
        );
      }, signal),
  });

  const videoLibrary = useQuery<MediaAsset[]>({
    queryKey: ["explore-overlay-video-assets", ownerId],
    enabled: open && Boolean(ownerId) && allowVideos && activeTab === "video",
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      withReadDeadline(async bounded => {
        const token = await getCurrentUserIdToken(ownerId ?? undefined);
        if (!token) throw new Error("Sign in to browse your saved videos.");
        bounded.throwIfAborted();
        const headers = { Authorization: `Bearer ${token}` };
        const [demoRes, mediaRes] = await Promise.all([
          fetch("/api/demo/sources", { cache: "no-store", headers, signal: bounded }).catch(() => null),
          fetch("/api/media?collection=video", { cache: "no-store", headers, signal: bounded }).catch(() => null),
        ]);
        const demoPayload = demoRes?.ok ? ((await demoRes.json().catch(() => null)) as { ok?: boolean; assets?: MediaAsset[] } | null) : null;
        const mediaPayload = mediaRes?.ok ? ((await mediaRes.json().catch(() => null)) as { ok?: boolean; assets?: MediaAsset[] } | null) : null;
        const demoOk = demoPayload?.ok === true && Array.isArray(demoPayload.assets);
        const mediaOk = mediaPayload?.ok === true && Array.isArray(mediaPayload.assets);
        if (!demoOk && !mediaOk) {
          throw new Error("Could not load saved videos.");
        }
        const combined = [
          ...(demoOk ? demoPayload.assets! : []),
          ...(mediaOk ? mediaPayload.assets! : []),
        ].filter(
          asset =>
            asset &&
            asset.status === "ready" &&
            asset.collection === "video" &&
            asset.url?.startsWith("https://") &&
            (asset.durationSeconds === null || asset.durationSeconds <= 120),
        );
        const deduped = new Map<string, MediaAsset>();
        for (const item of combined) {
          if (!deduped.has(item.id)) deduped.set(item.id, item);
        }
        return [...deduped.values()].sort((a, b) => {
          const ta = Date.parse(a.updatedAt || a.createdAt || "") || 0;
          const tb = Date.parse(b.updatedAt || b.createdAt || "") || 0;
          return tb - ta;
        });
      }, signal),
  });

  const activeQuery = activeTab === "video" ? videoLibrary : imageLibrary;
  const assets = activeQuery.data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(620px,88dvh)] overflow-y-auto overscroll-contain sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold tracking-tight text-foreground-strong">{title}</DialogTitle>
          <DialogDescription className="text-xs text-muted">{description}</DialogDescription>
        </DialogHeader>
        {allowVideos ? (
          <div role="tablist" aria-label="Saved media type" className="grid grid-cols-2 rounded-lg border border-border/70 bg-card-muted/60 p-0.5">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "image"}
              onClick={() => setMediaTab("image")}
              className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-xs transition-colors ${
                activeTab === "image" ? "bg-foreground-strong font-semibold text-background shadow-xs" : "font-medium text-muted hover:text-foreground"
              }`}
            >
              <ImageIcon className="size-3.5" aria-hidden="true" />
              <span>Images</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "video"}
              onClick={() => setMediaTab("video")}
              className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-xs transition-colors ${
                activeTab === "video" ? "bg-foreground-strong font-semibold text-background shadow-xs" : "font-medium text-muted hover:text-foreground"
              }`}
            >
              <Film className="size-3.5" aria-hidden="true" />
              <span>Videos</span>
            </button>
          </div>
        ) : null}
        {!ownerId ? (
          <p className="text-sm text-muted">Sign in to choose from your saved {activeTab === "video" ? "videos" : "images"}.</p>
        ) : activeQuery.isPending && !activeQuery.data ? (
          <p role="status" className="text-sm text-muted">Loading your {activeTab === "video" ? "videos" : "images"}…</p>
        ) : activeQuery.isError && !activeQuery.data ? (
          <div role="alert" className="space-y-2">
            <p className="text-sm text-destructive">{activeQuery.error.message}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void activeQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : !assets.length ? (
          <p className="text-sm text-muted">
            {activeTab === "video"
              ? "No saved videos yet. Upload a screen recording or video clip directly to use it as a pop-up."
              : "No saved images yet. Upload a screenshot or image directly to use it here."}
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2.5">
            {assets.map(asset => {
              const selected = asset.id === selectedId;
              const video = isVideoAsset(asset);
              return (
                <button
                  key={asset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    onSelect(asset);
                    onOpenChange(false);
                  }}
                  className={`group flex flex-col overflow-hidden rounded-xl border bg-card/70 text-left transition-colors hover:border-foreground/50 ${
                    selected ? "border-foreground ring-1 ring-foreground/40" : "border-border"
                  }`}
                >
                  <span className="relative aspect-[4/3] w-full overflow-hidden bg-black/40">
                    {video && !asset.thumbnailUrl ? (
                      <video
                        src={asset.url}
                        muted
                        playsInline
                        preload="metadata"
                        className="size-full object-cover"
                      />
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={asset.thumbnailUrl || asset.url}
                        alt={asset.title || (video ? "Saved video" : "Saved image")}
                        loading="lazy"
                        className="size-full object-cover transition-transform group-hover:scale-[1.03]"
                      />
                    )}
                    {video ? (
                      <span className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
                        <Film className="size-2.5" aria-hidden="true" />
                        {asset.durationSeconds ? `${Math.round(asset.durationSeconds * 10) / 10}s` : "Video"}
                      </span>
                    ) : null}
                  </span>
                  <span className="truncate px-2 py-1.5 text-[11px] font-medium text-foreground">
                    {asset.title || (video ? "Video clip" : "Image")}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Floating image & video pop-ups and full-screen cutaways timed with the same
 * zero-math draggable bar used for text overlays. */
export function WorkflowImageOverlaysPanel({
  ownerId,
  connected,
  disabled = false,
  durationMs,
  playheadMs,
  overlays,
  assetsById,
  selectedIndex,
  onSelectIndex,
  onSeek,
  onChange,
  onRegisterAsset,
}: {
  ownerId: string | null;
  connected: boolean;
  disabled?: boolean;
  durationMs: number;
  playheadMs: number;
  overlays: readonly ExploreImageOverlay[];
  assetsById: ResolvedOverlayAssetMap;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onSeek: (timeMs: number) => void;
  onChange: (next: ExploreImageOverlay[]) => void;
  onRegisterAsset: (asset: MediaAsset) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const safeDuration = Math.max(1000, Math.round(durationMs));
  const activeIdx = overlays.length ? Math.min(selectedIndex, overlays.length - 1) : -1;
  const activeOverlay = activeIdx >= 0 ? overlays[activeIdx] : null;
  const atLimit = overlays.length >= MAX_EXPLORE_IMAGE_OVERLAYS;
  const busy = disabled || uploading;

  function appendOverlay(asset: MediaAsset) {
    onRegisterAsset(asset);
    const video = isVideoAsset(asset);
    const defaultSpanMs = video && typeof asset.durationSeconds === "number" && asset.durationSeconds > 0
      ? Math.min(5000, Math.max(1500, roundStepMs(asset.durationSeconds * 1000)))
      : 3000;
    const startMs = Math.min(Math.max(0, roundStepMs(playheadMs)), Math.max(0, safeDuration - 1000));
    const endMs = Math.min(safeDuration, startMs + defaultSpanMs);
    const nextOverlay: ExploreImageOverlay = {
      assetId: asset.id,
      ...(video ? { mediaKind: "video" as const } : {}),
      startMs,
      endMs: Math.max(startMs + 300, endMs),
      placement: "top_center",
      widthFraction: 0.72,
    };
    const next = [...overlays, nextOverlay];
    onChange(next);
    onSelectIndex(next.length - 1);
    onSeek(startMs);
  }

  async function handleUpload(file: File) {
    if (!connected || !ownerId || busy || atLimit) return;
    setUploading(true);
    setUploadError(null);
    const kind = file.type.startsWith("video/") ? "video" : "image";
    try {
      const result = await uploadAIStudioReferenceMedia(file, kind, 120, ownerId, {
        requireVideoReferenceRatio: false,
        purpose: "explore-demo",
      });
      appendOverlay(result.asset);
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : kind === "video"
            ? "Could not upload this video. Try an MP4, MOV or WebM file."
            : "Could not upload this image. Try a PNG, JPG or WebP file.",
      );
    } finally {
      setUploading(false);
    }
  }

  function updateActive(patch: Partial<ExploreImageOverlay>) {
    if (activeIdx < 0 || !activeOverlay) return;
    const merged: ExploreImageOverlay = { ...activeOverlay, ...patch };
    if (patch.placement && patch.x === undefined && patch.y === undefined) {
      delete merged.x;
      delete merged.y;
      if (patch.placement === "fullscreen_cutaway") merged.widthFraction = 1;
      else if (merged.widthFraction > 0.95) merged.widthFraction = 0.72;
    }
    onChange(overlays.map((item, idx) => (idx === activeIdx ? merged : item)));
  }

  function removeOverlay(idx: number) {
    const next = overlays.filter((_, i) => i !== idx);
    onChange(next);
    onSelectIndex(Math.max(0, Math.min(idx, next.length - 1)));
  }

  return (
    <section aria-label="Media pop-ups" className={creation.editGroup}>
      <details open={overlays.length > 0} className={creation.demoSoundDetails}>
        <summary>
          <span className="inline-flex items-center gap-1.5">
            <Layers className="size-3.5 text-muted" aria-hidden="true" />
            <span>Media pop-ups</span>
          </span>
          <span>
            {overlays.length ? `${overlays.length} / ${MAX_EXPLORE_IMAGE_OVERLAYS}` : "Optional"}
          </span>
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-xs leading-5 text-muted">
            Drop an image or video clip pop-up at <strong className="text-foreground">{formatSec(playheadMs)}</strong> — your voice keeps playing underneath.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!connected || !ownerId || busy || atLimit}
              onClick={() => fileInput.current?.click()}
            >
              <Upload className="size-3.5" aria-hidden="true" />
              <span>{uploading ? "Uploading…" : `Upload image or video`}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!connected || !ownerId || busy || atLimit}
              onClick={() => setPickerOpen(true)}
            >
              <FolderOpen className="size-3.5" aria-hidden="true" />
              <span>Saved media</span>
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm"
              className="sr-only"
              aria-label="Upload image or video pop-up"
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void handleUpload(file);
              }}
            />
          </div>
          {uploadError ? <p role="alert" className="text-xs text-destructive">{uploadError}</p> : null}

          {overlays.length > 0 ? (
            <div className="space-y-1.5" role="group" aria-label="Added media pop-ups">
              {overlays.map((overlay, idx) => {
                const asset = assetsById[overlay.assetId];
                const isVideo = overlay.mediaKind === "video" || (asset ? isVideoAsset(asset) : false);
                const isSelected = idx === activeIdx;
                return (
                  <div key={`${overlay.assetId}:${idx}`} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        onSelectIndex(idx);
                        onSeek(overlay.startMs);
                      }}
                      className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors ${
                        isSelected
                          ? "border-foreground bg-card-muted text-foreground"
                          : "border-border bg-card/50 text-muted hover:border-foreground/40 hover:text-foreground"
                      }`}
                    >
                      {asset?.thumbnailUrl || (asset?.url && !isVideo) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={asset.thumbnailUrl || asset.url}
                          alt=""
                          className="size-7 shrink-0 rounded object-cover"
                        />
                      ) : (
                        <span className="grid size-7 shrink-0 place-items-center rounded bg-card-muted">
                          {isVideo ? (
                            <Film className="size-3.5 text-muted" aria-hidden="true" />
                          ) : (
                            <ImageIcon className="size-3.5 text-muted" aria-hidden="true" />
                          )}
                        </span>
                      )}
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {asset?.title || (isVideo ? `Video ${idx + 1}` : `Image ${idx + 1}`)}
                      </span>
                      {isVideo ? (
                        <span className="shrink-0 rounded bg-card-muted px-1 py-0.5 text-[10px] font-medium text-muted">
                          Video
                        </span>
                      ) : null}
                      <span className="shrink-0 tabular-nums text-[11px] text-muted">
                        {formatSec(overlay.startMs)}–{formatSec(overlay.endMs)}
                      </span>
                    </button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      disabled={busy}
                      aria-label={`Remove media pop-up ${idx + 1}`}
                      onClick={() => removeOverlay(idx)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {activeOverlay ? (
            <div className="space-y-3 pt-1">
              <OverlayTimingBar
                durationMs={safeDuration}
                startMs={activeOverlay.startMs}
                endMs={activeOverlay.endMs}
                timeMs={playheadMs}
                items={overlays.map((overlay, idx) => ({
                  id: `${overlay.assetId}:${idx}`,
                  label:
                    assetsById[overlay.assetId]?.title ||
                    (overlay.mediaKind === "video" ? `Video ${idx + 1}` : `Image ${idx + 1}`),
                  startMs: overlay.startMs,
                  endMs: overlay.endMs,
                }))}
                selectedIndex={activeIdx}
                onSelect={idx => onSelectIndex(idx)}
                onChange={(startMs, endMs) => updateActive({ startMs, endMs })}
                onSeek={onSeek}
                startInputLabel="Pop-up start time"
                endInputLabel="Pop-up end time"
                disabled={busy}
              />

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted">Placement</span>
                <div role="group" aria-label="Pop-up overlay placement" className="flex flex-wrap gap-1.5">
                  {PLACEMENT_CHOICES.map(choice => {
                    const active = activeOverlay.placement === choice.id && activeOverlay.x === undefined;
                    return (
                      <Button
                        key={choice.id}
                        type="button"
                        size="sm"
                        variant={active ? "muted" : "outline"}
                        disabled={busy}
                        aria-pressed={active}
                        className="h-7 px-2 text-[11px]"
                        onClick={() => updateActive({ placement: choice.id })}
                      >
                        {choice.id === "fullscreen_cutaway" ? <Maximize2 className="size-3" aria-hidden="true" /> : null}
                        <span>{choice.label}</span>
                      </Button>
                    );
                  })}
                </div>
                {activeOverlay.placement === "fullscreen_cutaway" ? (
                  <p className="text-[11px] leading-4 text-muted">
                    Covers the full screen with uncropped smart-fit while your voice keeps speaking seamlessly.
                  </p>
                ) : (
                  <p className="text-[11px] leading-4 text-muted">
                    Drag the pop-up directly in the combined preview to place it anywhere.
                  </p>
                )}
              </div>

              {activeOverlay.placement !== "fullscreen_cutaway" ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div role="group" aria-label="Pop-up overlay size" className="flex items-center gap-1">
                    {WIDTH_PRESETS.map(preset => {
                      const pressed = Math.abs(activeOverlay.widthFraction - preset.value) < 0.06;
                      return (
                        <Button
                          key={preset.label}
                          type="button"
                          size="sm"
                          variant={pressed ? "muted" : "outline"}
                          disabled={busy}
                          aria-pressed={pressed}
                          className="h-7 px-2 text-[11px]"
                          onClick={() => updateActive({ widthFraction: preset.value })}
                        >
                          {preset.label}
                        </Button>
                      );
                    })}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted">
                    <input
                      type="checkbox"
                      checked={activeOverlay.roundedCorners !== false}
                      disabled={busy}
                      onChange={event => updateActive({ roundedCorners: event.currentTarget.checked ? undefined : false })}
                      className="accent-primary"
                    />
                    <span>Rounded</span>
                  </label>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </details>

      <WorkflowImageAssetPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        ownerId={ownerId}
        selectedId={activeOverlay?.assetId}
        allowVideos
        title="Add image or video pop-up"
        description="Choose a saved screenshot, image, or video clip to pop up over your video."
        onSelect={appendOverlay}
      />
    </section>
  );
}
