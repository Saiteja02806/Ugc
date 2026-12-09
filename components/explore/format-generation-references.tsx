"use client";

import {
  AudioLines,
  Check,
  Plus,
  RefreshCw,
  UserRound,
  Video,
  X,
} from "lucide-react";
import { BlocksSpinner } from "@/components/ui/blocks-spinner";

import { Tabs } from "@base-ui/react/tabs";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import { useLocalWorkflowMedia, type LocalWorkflowMedia } from "@/components/explore/use-local-workflow-media";
import { readAIStudioReferenceMetadata, uploadAIStudioReferenceMedia, type AIStudioReferenceMedia } from "@/lib/ai-studio/reference-media-upload";
import { cn } from "@/lib/utils";
import { CREATOR_REFERENCES } from "@/lib/ai-studio/creator-references";
import { CATALOG_REFERENCE_IMAGE_PROJECT, USER_REFERENCE_IMAGE_PROJECT, fetchFormatReferenceImage, fetchFormatReferenceImages } from "@/lib/explore/format-reference-images";
import type { MediaAsset } from "@/lib/media/types";
import { imagePickerThumbnailUrl, REFERENCE_IMAGE_PAGE_SIZE, REFERENCE_IMAGE_STALE_MS } from "@/lib/media/image-picker";
import { prepareReferenceImageBatch, validateReferenceImageFiles } from "@/lib/explore/reference-image-batch";
import type { ExploreImagePurpose } from "@/lib/explore/person-reference";
import { PersonPhotoGuide } from "@/components/explore/person-photo-guide";
import { InlinePhotoPicker, InlinePhotoPickerContent, InlinePhotoPickerTrigger } from "@/components/explore/inline-photo-picker";
import type { HookStartingFrameSelection } from "@/lib/explore/hook-keyframe-client";
import type { StartingFrameSelection } from "@/lib/explore/uploaded-starting-frame";
import { useStartingFrameUploads } from "./use-starting-frame-uploads";
import { fetchInfluencerPhotoLibrary, resolveInfluencerPhoto } from "@/lib/characters/photo-library-client";
import { mergeCharacterHistoryPages } from "@/lib/characters/history";
import type { CharacterHistoryImage } from "@/lib/characters/types";
import { fetchRecentStartingFrame, fetchRecentStartingFrames } from "@/lib/explore/hook-starting-frame-history-client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { WorkflowMediaPlayer } from "@/components/explore/hook-workflow-media-controls";
import { ReferenceVideoThumbnail } from "@/components/explore/workflow-creation-form";
import { WorkflowReferencePreview } from "@/components/explore/workflow-reference-preview";
import imagePreview from "@/components/explore/workflow-reference-preview.module.css";
import creation from "@/components/explore/workflow-creation.module.css";
import presentation from "@/components/explore/workflow-video-layout.module.css";
import studio from "@/components/explore/workflow-studio.module.css";
import picker from "@/components/explore/format-person-image-picker.module.css";

type Kind = "image" | "video" | "audio";
type InfluencerImageLibrary = {
  images: CharacterHistoryImage[]; loading: boolean; error: Error | null; selectionError: string | null;
  hasMore: boolean; loadingMore: boolean; refreshing?: boolean; onRetry: () => void; onLoadMore: () => void;
  onSelect: (image: CharacterHistoryImage) => Promise<boolean>;
};

/** Optional generation guidance; imported editor footage uses the separate source picker. */
export function FormatGenerationReferences({ startingFrame, startingFramePreview, onPrepareStartingFrame, startingFramesOnly = false, imagePickerDisabled = false, onSelectStartingFrame, onClearStartingFrame, previewStartingFrames, influencerLibrary: suppliedInfluencerLibrary, inlineImagePicker = false, selection, imageSelection, imageSelections, imagePurpose = "general", imagePresentation = "tile", onImagePurposeChange, videoSelection, audioSelection, onImagesChange, maxImages = 6, onChange, onPendingChange, onErrorChange, disabled, preview, ownerId, styleVideo, onStyleVideoDurationChange, onClearStyle, active = true, videoInputEnabled = true, audioInputEnabled = false, maxImageBytes = 20 * 1024 ** 2, maxVideoDuration = 10, maxAudioDuration = 30, maxVideoBytes = 32 * 1024 ** 2, maxAudioBytes = 25 * 1024 ** 2, preserveVideoTiming = true, heading = "Optional references" }: {
  startingFrame?: StartingFrameSelection;
  /** Display an approved animation frame without treating identity selections as frame replacements. */
  startingFramePreview?: StartingFrameSelection;
  onPrepareStartingFrame?: () => void;
  startingFramesOnly?: boolean;
  imagePickerDisabled?: boolean;
  onSelectStartingFrame?: (frame: StartingFrameSelection) => boolean | void;
  onClearStartingFrame?: () => void;
  previewStartingFrames?: HookStartingFrameSelection[];
  influencerLibrary?: InfluencerImageLibrary;
  inlineImagePicker?: boolean;
  heading?: string;
  selection: AIStudioReferenceMedia | null;
  imageSelection?: AIStudioReferenceMedia | null;
  imageSelections?: AIStudioReferenceMedia[];
  imagePurpose?: ExploreImagePurpose;
  imagePresentation?: "tile" | "person-strip";
  onImagePurposeChange?: (purpose: ExploreImagePurpose) => void;
  onImagesChange?: (selections: AIStudioReferenceMedia[]) => void;
  maxImages?: number;
  videoSelection?: AIStudioReferenceMedia | null;
  audioSelection?: AIStudioReferenceMedia | null;
  onChange: (selection: AIStudioReferenceMedia | null, kind?: Kind) => void;
  onPendingChange: (pending: boolean) => void;
  onErrorChange?: (error: string | null) => void;
  disabled: boolean;
  preview: boolean;
  ownerId?: string;
  styleVideo?: LocalWorkflowMedia & { id?: string; selectionRevision?: number };
  onStyleVideoDurationChange?: (url: string, duration: number) => void;
  onClearStyle?: () => void;
  active?: boolean;
  videoInputEnabled?: boolean;
  audioInputEnabled?: boolean;
  maxImageBytes?: number;
  maxVideoDuration?: number;
  maxAudioDuration?: number;
  maxVideoBytes?: number;
  maxAudioBytes?: number;
  preserveVideoTiming?: boolean;
}) {
  const displayedFrame = startingFrame ?? startingFramePreview;
  const selectedImage = imageSelection === undefined ? selection?.kind === "image" ? selection : null : imageSelection;
  const selectedImages = imageSelections ?? (selectedImage ? [selectedImage] : []);
  const personPhotos = imagePurpose === "person";
  const imageLimitReached = selectedImages.length >= maxImages;
  const selectedVideo = videoSelection === undefined ? selection?.kind === "video" ? selection : null : videoSelection;
  const selectedAudio = audioSelection === undefined ? selection?.kind === "audio" ? selection : null : audioSelection;
  const imageInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const revision = useRef(0);
  const working = useRef(false);
  const batchLocalUrls = useRef(new Set<string>());
  const localImage = useLocalWorkflowMedia("image");
  const localVideo = useLocalWorkflowMedia("video");
  const localAudio = useLocalWorkflowMedia("audio");
  const [pending, setPending] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const selectedImagesRef = useRef(selectedImages);
  // Optimistically added photos being revalidated in the background. Kept separate
  // from `pending` so Done and the other tiles stay usable.
  const revalidatingImages = useRef(new Set<string>());
  useEffect(() => { selectedImagesRef.current = selectedImages; });
  const [imagePages, setImagePages] = useState(1);
  const galleryKey = styleVideo ? `${styleVideo.id ?? styleVideo.url}:${styleVideo.selectionRevision ?? 0}` : null;
  const [previousGalleryKey, setPreviousGalleryKey] = useState(galleryKey);
  if (previousGalleryKey !== galleryKey) {
    setPreviousGalleryKey(galleryKey);
    if (galleryKey) setError(null);
  }
  const [openKind, setOpenKind] = useState<Kind | null>(null);
  const [imageTab, setImageTab] = useState<"user" | "catalog" | "starting" | "influencers" | null>(null);
  const queryClient = useQueryClient();
  const imagesKey = ["explore-reference-images", ownerId ?? "signed-out", "explore-only-v2"] as const;
  const imagesQuery = useQuery({
    queryKey: imagesKey,
    queryFn: ({ signal }) => fetchFormatReferenceImages(ownerId!, signal),
    enabled: active && openKind === "image" && !startingFramesOnly && imageTab !== "starting" && imageTab !== "influencers" && !preview && Boolean(ownerId),
    staleTime: REFERENCE_IMAGE_STALE_MS,
    refetchOnWindowFocus: true,
  });
  const activeImageTab = startingFramesOnly ? "starting" : imageTab ?? (suppliedInfluencerLibrary && !onImagePurposeChange
    ? selectedImages[0] && selectedImages[0].asset.sourceType !== "generated_image" ? "user" : "influencers"
    : "user");
  const ownedInfluencers = useInfiniteQuery({
    queryKey: ["hook-influencer-history", ownerId ?? "signed-out"],
    enabled: active && openKind === "image" && activeImageTab === "influencers" && !startingFramesOnly && !suppliedInfluencerLibrary && Boolean(ownerId) && !preview,
    retry: false, staleTime: 60_000, initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => fetchInfluencerPhotoLibrary(ownerId!, pageParam, signal),
    getNextPageParam: page => page.nextCursor ?? undefined,
  });
  const influencerLibrary: Omit<InfluencerImageLibrary, "onSelect"> = suppliedInfluencerLibrary ?? {
    images: mergeCharacterHistoryPages(ownedInfluencers.data?.pages ?? []),
    loading: Boolean(ownerId) && !preview && ownedInfluencers.isPending, error: ownedInfluencers.error, selectionError: null,
    hasMore: Boolean(ownedInfluencers.hasNextPage), loadingMore: ownedInfluencers.isFetchingNextPage, refreshing: ownedInfluencers.isFetching,
    onRetry: () => void ownedInfluencers.refetch(), onLoadMore: () => void ownedInfluencers.fetchNextPage(),

  };
  const headerPhotoSections = !inlineImagePicker && !startingFramesOnly && !startingFrame;
  const previousOwnedTab = useRef<"user" | "influencers">("user");
  function changeImageTab(value: "user" | "catalog" | "starting" | "influencers") {
    if (value === "catalog" && (activeImageTab === "user" || activeImageTab === "influencers")) previousOwnedTab.current = activeImageTab;
    setImageTab(value);
  }
  async function chooseInfluencer(image: CharacterHistoryImage) {
    if (!influencerLibrary || disabled || imagePickerDisabled || pending || working.current) return;
    const selected = selectedImages.find(photo => photo.asset.id === image.mediaAssetId);
    if (selected && onImagesChange) { removeImage(selected); return; }
    if (onImagesChange && imageLimitReached) return;
    const request = ++revision.current;
    working.current = true; setPending("image"); setError(null);
    if (!suppliedInfluencerLibrary) onPendingChange(true);
    try {
      if (suppliedInfluencerLibrary) await suppliedInfluencerLibrary.onSelect(image);
      else {
        if (!ownerId || preview) throw new Error("Sign in to use your saved influencer.");
        const asset = await resolveInfluencerPhoto(ownerId, image.mediaAssetId);
        if (request !== revision.current) return;
        if (asset.fileSizeBytes != null && asset.fileSizeBytes > maxImageBytes) throw new Error(`Use a reference image up to ${maxImageBytes / 1024 ** 2} MB.`);
        onImagePurposeChange?.("person");
        const selected = { kind: "image" as const, asset };
        if (onImagesChange) onImagesChange([...selectedImages, selected]); else onChange(selected, "image");
      }
    } catch (cause) {
      if (request === revision.current) setError(cause instanceof Error ? cause.message : "Could not use this influencer image.");
    } finally {
      if (request === revision.current) { working.current = false; setPending(null); if (!suppliedInfluencerLibrary) onPendingChange(false); }
    }
  }
  const startingFramesQuery = useQuery({
    queryKey: ["hook-starting-frames", ownerId ?? "signed-out"],
    queryFn: ({ signal }) => fetchRecentStartingFrames(ownerId!, signal),
    enabled: active && openKind === "image" && activeImageTab === "starting" && Boolean(onSelectStartingFrame && ownerId) && !preview,
    staleTime: 0,
  });
  const recentFrames = preview && process.env.NODE_ENV === "development" ? previewStartingFrames ?? [] : startingFramesQuery.data ?? [];
  const frameUploads = useStartingFrameUploads({
    active: active && openKind === "image" && activeImageTab === "starting" && Boolean(onSelectStartingFrame),
    ownerId: preview ? null : ownerId, disabled: disabled || Boolean(pending), maxBytes: maxImageBytes, selectedId: displayedFrame?.assetId,
    onPendingChange, onErrorChange,
    onSelect(frame) {
      if (!onSelectStartingFrame || onSelectStartingFrame(frame) === false) return false;
      setError(null); onErrorChange?.(null); setOpenKind(null);
      return true;
    },
  });
  async function chooseStartingFrame(frame: HookStartingFrameSelection) {
    if (disabled || pending || working.current || !onSelectStartingFrame) return;
    const request = ++revision.current;
    working.current = true; setPending("image"); onPendingChange(true); setError(null); onErrorChange?.(null);
    try {
      const verified = preview && process.env.NODE_ENV === "development" ? frame
        : ownerId ? await fetchRecentStartingFrame(frame, ownerId) : null;
      if (request !== revision.current) return;
      if (!verified) throw new Error("Sign in to choose your starting frames.");
      if (onSelectStartingFrame(verified) !== false) setOpenKind(null);
    } catch (cause) {
      if (request === revision.current) { const message = cause instanceof Error ? cause.message : "Could not use this starting frame."; setError(message); onErrorChange?.(message); }
    } finally {
      if (request === revision.current) { working.current = false; setPending(null); onPendingChange(false); }
    }
  }
  const [wasActive, setWasActive] = useState(active);
  const pendingCallback = useRef(onPendingChange);
  useEffect(() => { pendingCallback.current = onPendingChange; }, [onPendingChange]);
  useEffect(() => {
    const urls = batchLocalUrls.current;
    return () => { revision.current += 1; working.current = false; pendingCallback.current(false); for (const url of urls) URL.revokeObjectURL(url); urls.clear(); };
  }, [ownerId]);
  if (wasActive !== active) { setWasActive(active); setOpenKind(null); }

  async function choose(kind: Kind, input: File | (() => Promise<File>), onAccepted?: () => void, source: "upload" | "catalog" = "upload") {
    if (disabled || pending || working.current || kind === "image" && (imagePickerDisabled || startingFramesOnly) || kind === "video" && !videoInputEnabled || kind === "audio" && !audioInputEnabled) return;
    if (kind === "image" && imageLimitReached) { setError(`Use up to ${maxImages} image references with these inputs.`); return; }
    const request = ++revision.current;
    setError(null); onErrorChange?.(null); setPending(kind); onPendingChange(true);
    try {
      const file = typeof input === "function" ? await input() : input;
      if (request !== revision.current) return;
      const maxBytes = kind === "video" ? maxVideoBytes : kind === "audio" ? maxAudioBytes : maxImageBytes;
      if (file.size > maxBytes) throw new Error(`Use a reference ${kind} up to ${maxBytes / 1024 ** 2} MB.`);
      if (preview) {
        const metadata = await readAIStudioReferenceMetadata(file, kind, maxVideoDuration, { maxAudioDurationSeconds: maxAudioDuration, requireVideoReferenceRatio: preserveVideoTiming });
        if (request !== revision.current) return;
        const local = kind === "image" ? localImage : kind === "video" ? localVideo : localAudio;
        if (await local.choose(file, { maxDuration: kind === "video" ? maxVideoDuration : kind === "audio" ? maxAudioDuration : undefined, onRead: asset => {
          if (request !== revision.current) return;
          // The generator is always locked in preview. This local attachment
          // mirrors the controls without creating an owned upload record.
          if (kind === "image" && startingFrame) onClearStartingFrame?.();
          onChange({ kind, asset: {
            collection: kind, createdAt: "", updatedAt: "", durationSeconds: asset.duration,
            fileName: file.name, fileSizeBytes: file.size, height: metadata.height, width: metadata.width,
            id: `local:${asset.url}`, metadata: { preview: true }, mimeType: file.type,
            parentAssetId: null, projectId: kind === "image" ? source === "catalog" ? CATALOG_REFERENCE_IMAGE_PROJECT : USER_REFERENCE_IMAGE_PROJECT : null, ratio: metadata.ratio, sourceRecordId: null,
            sourceType: "upload", status: "ready", thumbnailUrl: null, title: file.name, url: asset.url,
          } }, kind);
          onAccepted?.();
        } })) {
          if (request !== revision.current) return;
        } else if (request === revision.current) {
          const message = "This reference could not be previewed. Choose another file or remove it before generating.";
          setError(message); onErrorChange?.(message);
        }
      } else {
        if (!ownerId) throw new Error("Sign in before adding a reference.");
        const uploaded = kind === "image"
          ? await uploadAIStudioReferenceMedia(file, kind, 10, ownerId, { purpose: source === "catalog" ? CATALOG_REFERENCE_IMAGE_PROJECT : USER_REFERENCE_IMAGE_PROJECT })
          : await uploadAIStudioReferenceMedia(file, kind, maxVideoDuration, ownerId,
            { maxAudioDurationSeconds: maxAudioDuration, requireVideoReferenceRatio: preserveVideoTiming });
        if (request !== revision.current) return;
        if (kind === "image" && source === "upload") {
          await queryClient.cancelQueries({ queryKey: imagesKey });
          if (request !== revision.current) return;
          queryClient.setQueryData<MediaAsset[]>(imagesKey, previous => [uploaded.asset, ...(previous ?? []).filter(item => item.id !== uploaded.asset.id)]);
          setImageTab("user");
        }
        if (request === revision.current) { if (kind === "image" && startingFrame) onClearStartingFrame?.(); onChange(uploaded, kind); onAccepted?.(); }
      }
    } catch (cause) {
      if (request === revision.current) {
        const message = cause instanceof Error ? cause.message : "Could not add this reference.";
        setError(message); onErrorChange?.(message);
      }
    } finally {
      if (request === revision.current) { setPending(null); onPendingChange(false); }
    }
  }
  async function chooseImageFiles(files: File[]) {
    if (imagePickerDisabled || startingFramesOnly) return;
    if (!files.length || disabled || pending || working.current) return;
    try { validateReferenceImageFiles(files, onImagesChange ? maxImages - selectedImages.length : 1, maxImageBytes); }
    catch (cause) { const message = (cause as Error).message; setError(message); onErrorChange?.(message); return; }
    const request = ++revision.current;
    working.current = true; setPending("image"); onPendingChange(true); setError(null); onErrorChange?.(null);
    setUploadProgress(`Adding 0 of ${files.length} images…`);
    const stages = new Map<File, string>();
    let completed = 0;
    function reportStage(file: File, label: string) {
      if (request !== revision.current) return;
      stages.set(file, label);
      setUploadProgress(`${completed} of ${files.length} processed · ${[...stages.values()].join(" · ")}`);
    }
    try {
      const results = await prepareReferenceImageBatch(files, async file => {
        if (!preview) {
          if (!ownerId) throw new Error("Sign in before adding images.");
          try {
            return await uploadAIStudioReferenceMedia(file, "image", 10, ownerId, {
              purpose: USER_REFERENCE_IMAGE_PROJECT,
              onProgress: stage => reportStage(file, stage === "uploading" ? "Uploading" : stage === "verifying" ? "Saving" : stage === "ready" ? "Saved" : "Preparing"),
              onUploadProgress: (loaded, total) => reportStage(file, `Uploading ${Math.round(loaded / Math.max(1, total) * 100)}%`),
            });
          } finally { stages.delete(file); }
        }
        const metadata = await readAIStudioReferenceMetadata(file, "image");
        if (request !== revision.current) throw new Error("Image selection was cancelled.");
        const url = URL.createObjectURL(file); batchLocalUrls.current.add(url);
        return { kind: "image", asset: { collection: "image", createdAt: "", updatedAt: "", durationSeconds: null,
          fileName: file.name, fileSizeBytes: file.size, height: metadata.height, width: metadata.width,
          id: `local:${url}`, metadata: { preview: true }, mimeType: file.type, parentAssetId: null,
          projectId: USER_REFERENCE_IMAGE_PROJECT, ratio: metadata.ratio, sourceRecordId: null,
          sourceType: "upload", status: "ready", thumbnailUrl: null, title: file.name, url } } satisfies AIStudioReferenceMedia;
      }, () => request === revision.current, (done, total) => {
        completed = done;
        setUploadProgress(`${done} of ${total} processed${stages.size ? ` · ${[...stages.values()].join(" · ")}` : ""}`);
      });
      if (request !== revision.current) return;
      const accepted = results.flatMap(result => result?.value ? [result.value] : []);
      if (!preview && accepted.length) {
        await queryClient.cancelQueries({ queryKey: imagesKey });
        if (request !== revision.current) return;
        queryClient.setQueryData<MediaAsset[]>(imagesKey, previous => [...accepted.map(image => image.asset), ...(previous ?? []).filter(asset => !accepted.some(image => image.asset.id === asset.id))]);
        setImageTab("user");
      }
      if (accepted.length) { if (startingFrame) onClearStartingFrame?.(); if (onImagesChange) onImagesChange([...selectedImages, ...accepted]); else onChange(accepted[0], "image"); }
      const failures = results.flatMap(result => result?.error ? [result.error] : []);
      if (failures.length) { const message = `${accepted.length} added. ${failures.join(" ")}`; setError(message); onErrorChange?.(message); }
    } catch (cause) {
      if (request === revision.current) { const message = cause instanceof Error ? cause.message : "Could not add these images."; setError(message); onErrorChange?.(message); }
    } finally {
      if (request === revision.current) { working.current = false; setPending(null); setUploadProgress(null); onPendingChange(false); }
    }
  }
  async function chooseSavedImage(saved: MediaAsset) {
    if (disabled || imagePickerDisabled || startingFramesOnly || pending || working.current || preview || !ownerId) return;
    const existing = selectedImages.find(image => image.asset.id === saved.id);
    if (existing) { revalidatingImages.current.delete(saved.id); if (onImagesChange) removeImage(existing); return; }
    if (imageLimitReached) { setError(`Use up to ${maxImages} image references with these inputs.`); return; }
    if (saved.fileSizeBytes != null && saved.fileSizeBytes > maxImageBytes) {
      const message = `Use a reference image up to ${maxImageBytes / 1024 ** 2} MB.`;
      setError(message); onErrorChange?.(message); return;
    }
    setError(null); onErrorChange?.(null);
    if (startingFrame) onClearStartingFrame?.();
    localImage.remove();
    if (!onImagesChange) {
      // Single-image mode still closes on the verified asset; there is no Done
      // button waiting on this round trip.
      const request = ++revision.current;
      setPending("image"); onPendingChange(true);
      try {
        const asset = await fetchFormatReferenceImage(saved.id, ownerId);
        if (request !== revision.current) return;
        if (asset.fileSizeBytes != null && asset.fileSizeBytes > maxImageBytes) throw new Error(`Use a reference image up to ${maxImageBytes / 1024 ** 2} MB.`);
        onChange({ kind: "image", asset }, "image");
        setOpenKind(null);
      } catch (cause) {
        if (request === revision.current) {
          const message = cause instanceof Error ? cause.message : "Could not use this image.";
          setError(message); onErrorChange?.(message);
        }
      } finally {
        if (request === revision.current) { setPending(null); onPendingChange(false); }
      }
      return;
    }
    // Multi-select: show the photo immediately from the owner-scoped list, then
    // revalidate the owned asset in the background. A stale or invalid asset is
    // removed again with the server's message; Done never waits for this.
    const optimistic = selectedImages.slice();
    optimistic.push({ kind: "image" as const, asset: saved });
    onChange({ kind: "image", asset: saved }, "image");
    onImagesChange(optimistic);
    revalidatingImages.current.add(saved.id);
    void (async () => {
      try {
        const asset = await fetchFormatReferenceImage(saved.id, ownerId);
        if (!revalidatingImages.current.has(saved.id)) return;
        if (asset.fileSizeBytes != null && asset.fileSizeBytes > maxImageBytes) throw new Error(`Use a reference image up to ${maxImageBytes / 1024 ** 2} MB.`);
        // The list asset was already owner-scoped and ready; revalidation only
        // confirms it. Keep the selection as-is so newer picks are never dropped.
      } catch (cause) {
        if (!revalidatingImages.current.has(saved.id)) return;
        const message = cause instanceof Error ? cause.message : "Could not use this image.";
        setError(message); onErrorChange?.(message);
        const latest = selectedImagesRef.current.some(image => image.asset.id === saved.id) ? selectedImagesRef.current : optimistic;
        onImagesChange(latest.filter(image => image.asset.id !== saved.id));
      } finally {
        revalidatingImages.current.delete(saved.id);
      }
    })();
  }
  function remove(kind: Kind) {
    if (disabled || pending) return;
    if (kind === "image") { for (const url of batchLocalUrls.current) URL.revokeObjectURL(url); batchLocalUrls.current.clear(); }
    (kind === "image" ? localImage : kind === "video" ? localVideo : localAudio).remove(); setError(null); onErrorChange?.(null); onChange(null, kind); setOpenKind(null);
  }
  function removeImage(image: AIStudioReferenceMedia) {
    if (disabled || pending) return;
    revalidatingImages.current.delete(image.asset.id);
    if (!onImagesChange) { remove("image"); return; }
    onImagesChange(selectedImages.filter(item => item.asset.id !== image.asset.id));
    if (batchLocalUrls.current.delete(image.asset.url)) URL.revokeObjectURL(image.asset.url);
    setError(null); onErrorChange?.(null);
  }
  function removeStyleVideo() {
    if (disabled || pending) return;
    onClearStyle?.(); setError(null); onErrorChange?.(null); setOpenKind(null);
  }
  const catalogImages = selectedImages.filter(image => image.asset.projectId === CATALOG_REFERENCE_IMAGE_PROJECT || image.asset.projectId === "ai-studio");
  const catalogSelections = catalogImages.map(image => image.asset.fileName);
  const referenceKinds = (["image", "video", "audio"] as const).filter(kind => kind === "image" || kind === "video" && (videoInputEnabled || Boolean(styleVideo) || Boolean(selectedVideo)) || kind === "audio" && (audioInputEnabled || Boolean(selectedAudio)));

  return <section aria-label={heading === "Optional references" ? "Optional generation references" : heading} className={cn(presentation.referenceGroup, presentation.classicReferences)}>
    <div className={personPhotos ? "sr-only" : presentation.referenceHeading}><h3>{personPhotos ? "Face identity photos" : heading}</h3></div>
    <div className={creation.referenceGrid} data-workflow-reference-grid data-reference-columns={referenceKinds.length}>
      {referenceKinds.map(kind => {
        const selected = kind === "image" ? selectedImages[0] ?? null : kind === "video" ? selectedVideo : selectedAudio;
        const isStyle = kind === "video" && !selectedVideo && Boolean(styleVideo);
        const asset = kind === "image" && displayedFrame ? { name: "Starting frame", url: displayedFrame.url, duration: null } : selected ? { name: selected.asset.fileName ?? selected.asset.title, url: selected.asset.url, duration: selected.asset.durationSeconds } : isStyle ? styleVideo : null;
        const input = kind === "image" ? imageInput : kind === "video" ? videoInput : audioInput;
        const inputEnabled = kind === "image" ? !startingFramesOnly && !imagePickerDisabled : kind === "video" && videoInputEnabled || kind === "audio" && audioInputEnabled;
        const uploadActions = <div className="flex flex-wrap items-center gap-2">{inputEnabled ? <Button type="button" variant="outline" size="sm" disabled={disabled || Boolean(pending) || kind === "image" && imageLimitReached} onClick={() => input.current?.click()} className={kind === "image" ? "h-8 gap-1.5 rounded-xl px-3 text-xs" : "h-9 rounded-lg text-sm"}>{kind === "image" ? <><Plus className="size-3.5" aria-hidden="true" />{personPhotos ? "Upload photos" : onImagesChange ? "Add images" : "Add image"}</> : isStyle ? "Upload video reference" : asset ? `Replace ${kind}` : `Attach ${kind}`}</Button> : null}
          {asset && kind !== "image" ? <Button type="button" variant="ghost" aria-label={isStyle ? "Remove gallery video reference" : `Remove ${kind} reference`} disabled={disabled || Boolean(pending)} onClick={isStyle ? removeStyleVideo : () => remove(kind)} className="h-9 rounded-lg text-sm">{`Remove ${kind}`}</Button> : null}

          {kind === "image" && activeImageTab === "influencers" ? <Button type="button" variant="ghost" size="icon-sm" aria-label="Refresh my influencers" title="Refresh my influencers" disabled={Boolean(pending) || influencerLibrary.loading || influencerLibrary.refreshing || !suppliedInfluencerLibrary && (!ownerId || preview)} onClick={influencerLibrary.onRetry}>{influencerLibrary.refreshing ? <BlocksSpinner className="size-3.5" /> : <RefreshCw className="size-3.5" aria-hidden="true" />}</Button> : null}
          {kind === "image" && activeImageTab === "user" && !preview && ownerId ? <Button type="button" variant="ghost" size="icon-sm" aria-label="Refresh your images" title="Refresh your images" disabled={Boolean(pending) || imagesQuery.isFetching} onClick={() => void imagesQuery.refetch()}>{imagesQuery.isFetching ? <BlocksSpinner className="size-3.5" /> : <RefreshCw className="size-3.5" aria-hidden="true" />}</Button> : null}
        </div>;
        const inline = kind === "image" && inlineImagePicker;
        const Picker = inline ? InlinePhotoPicker : kind === "image" ? Dialog : Popover;
        const PickerTrigger = inline ? InlinePhotoPickerTrigger : kind === "image" ? DialogTrigger : PopoverTrigger;
        const PickerContent = inline ? InlinePhotoPickerContent : kind === "image" ? DialogContent : PopoverContent;
        const PickerTitle = inline ? "h4" : DialogTitle;
        const PickerDescription = inline ? "p" : DialogDescription;
        const personStrip = kind === "image" && personPhotos && imagePresentation === "person-strip";
        const approvedFrame = kind === "image" ? displayedFrame : undefined;
        return <div key={kind} data-reference-state={asset ? "selected" : "empty"} style={approvedFrame ? { "--starting-frame-ratio": approvedFrame.width / approvedFrame.height } as CSSProperties : personStrip ? { minHeight: 0 } : undefined} className={cn("relative min-w-0", presentation.referenceCard, approvedFrame && imagePreview.startingFrameCard, approvedFrame && startingFramePreview && imagePreview.startingFrameCardShort)}>
          <input ref={input} type="file" multiple={kind === "image" && Boolean(onImagesChange)} className="hidden" aria-label={`Choose optional ${kind} reference`} accept={kind === "image" ? "image/png,image/jpeg,image/webp" : kind === "video" ? "video/mp4,video/quicktime,video/webm" : "audio/mpeg,audio/wav,audio/x-wav"} disabled={disabled || Boolean(pending) || !inputEnabled} onChange={event => {
            const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = "";
            if (kind === "image") void chooseImageFiles(files); else if (files[0]) void choose(kind, files[0]);
          }} />
          <div className={cn(imagePreview.picker, personStrip && imagePreview.personStrip)} data-starting-frame={Boolean(approvedFrame) || undefined} data-person-reference-strip={personStrip || undefined}>
          {kind === "image" && displayedFrame ? <WorkflowReferencePreview url={displayedFrame.url} name="Starting frame" disabled={disabled || Boolean(pending)} onRemove={onClearStartingFrame} /> : personStrip ? <div className={imagePreview.personPhotos} aria-label="Selected photos">{selectedImages.map((image, index) => <div key={image.asset.id} className={imagePreview.personPhoto}>
            <div className={imagePreview.personVisual}><WorkflowReferencePreview url={image.asset.url} name={`Photo ${index + 1}: ${image.asset.fileName ?? image.asset.title}`} disabled={disabled || Boolean(pending)} onRemove={() => removeImage(image)} /></div>
          </div>)}</div> : kind === "image" && selectedImages.length ? <><div className={imagePreview.images} data-count={personPhotos ? 1 : selectedImages.length}>{(personPhotos ? selectedImages.slice(0, 1) : selectedImages).map(image => <WorkflowReferencePreview key={image.asset.id} url={image.asset.url} name={image.asset.fileName ?? image.asset.title} disabled={disabled || Boolean(pending)} onRemove={() => removeImage(image)} />)}</div>{personPhotos || selectedImages.length > 1 ? <span className={imagePreview.count}>{personPhotos ? `${selectedImages.length} ${selectedImages.length === 1 ? "photo" : "photos"}` : `${selectedImages.length} images`}</span> : null}</> : asset ? <WorkflowReferencePreview key={asset.url} kind={kind === "audio" ? "voice" : kind} url={asset.url} name={asset.name ?? "Selected reference"} disabled={disabled || Boolean(pending)} onRemove={isStyle ? onClearStyle ? removeStyleVideo : undefined : () => remove(kind)} media={kind === "video" ? <ReferenceVideoThumbnail url={asset.url} onDurationChange={isStyle ? duration => onStyleVideoDurationChange?.(asset.url, duration) : undefined} /> : undefined} /> : null}
          {personStrip && selectedImages.length ? <p className="text-xs leading-5 text-muted">The first selected photo is the main face identity; later photos are additional face identity images.</p> : null}
          <Picker open={active && openKind === kind} onOpenChange={open => { if (frameUploads.pending) return; if (open && kind === "image") setImageTab(startingFrame ? "starting" : null); setImagePages(1); setOpenKind(open ? kind : null); }}>
            <PickerTrigger render={<Button type="button" variant="outline" data-workflow-tile="reference" aria-label={kind === "image" && startingFramePreview && personPhotos ? onSelectStartingFrame || onPrepareStartingFrame ? "Change starting frame or face identity photos" : "Change face identity photos" : kind === "image" && displayedFrame ? "Change starting frame" : inline ? asset ? "Change photos" : "Choose face identity photos" : kind === "image" && suppliedInfluencerLibrary ? asset ? "Change image" : "Choose image" : personStrip ? selectedImages.length ? "Change identity photos" : "Choose face identity photos" : isStyle ? "Choose gallery video reference" : `${asset ? "Replace" : "Add"} ${kind} reference`} aria-busy={pending === kind} title={kind === "image" && startingFramePreview && personPhotos ? onSelectStartingFrame || onPrepareStartingFrame ? "Manage your starting frame and face identity photos" : "Manage your face identity photos" : personStrip ? "Choose photos of the same person" : asset?.name ?? `Choose an optional ${kind} reference`} disabled={disabled || Boolean(pending) || kind === "image" && imagePickerDisabled && !onSelectStartingFrame && !startingFramePreview} data-state={pending === kind ? "loading" : asset ? "selected" : "empty"} className={personStrip ? imagePreview.personChange : cn(creation.referenceButton, imagePreview.action, kind === "image" && displayedFrame && imagePreview.startingFrameChange)} />}>
              {kind === "image" && displayedFrame ? personPhotos && selectedImages.length ? imagePresentation === "tile" ? "Change" : "Change frame & photos" : "Change" : inline || personStrip ? pending === kind ? "Preparing…" : selectedImages.length ? "Change identity photos" : "Choose identity photos" : <>
                {pending === kind ? <BlocksSpinner className="size-5" aria-hidden="true" /> : !asset ? kind === "image" ? <UserRound aria-hidden="true" /> : kind === "video" ? <Video aria-hidden="true" /> : <AudioLines aria-hidden="true" /> : null}
                {pending === kind || !asset ? <span className={creation.referenceLabel}>{pending === kind ? "Preparing…" : `Choose ${kind}`}</span> : null}<Plus className={imagePreview.add} aria-hidden="true" />
              </>}
            </PickerTrigger>
            <PickerContent ref={popup} initialFocus={popup} tabIndex={-1} {...(kind === "image" ? { className: picker.dialog } : { side: "bottom" as const, align: "center" as const, className: cn(studio.floating, creation.floating), style: { maxHeight: "min(calc(100dvh - 2rem), var(--available-height))", maxWidth: "min(calc(100vw - 2rem), var(--available-width))" } })}>
              {kind === "image" ? <>
              {!inline ? <header className={picker.header}>
                <PickerTitle className={picker.title}>{startingFrame || activeImageTab === "starting" ? "Choose starting frame" : personPhotos ? "Choose face identity photos" : "Choose images"}</PickerTitle>
                <PickerDescription className={picker.description}>{startingFrame || activeImageTab === "starting" ? "Upload or choose an image to use as the first frame of your video." : startingFramePreview && personPhotos ? "Add or remove face identity photos of the same person. Your starting frame stays selected." : personPhotos ? "Choose clear face identity photos of the same person." : "Add appearance, product or scene references for your video."}</PickerDescription>
              <div className={picker.headerActions}>
              {headerPhotoSections ? <div role="group" aria-label="Photo library sections" className={picker.purpose}>
                {(["user", "influencers"] as const).map(section => <Button key={section} type="button" size="sm" variant="outline"
                  aria-pressed={section === "influencers" ? activeImageTab === "influencers" : activeImageTab !== "influencers" && activeImageTab !== "catalog"} disabled={disabled || Boolean(pending)}
                  onClick={() => { onImagePurposeChange?.("person"); changeImageTab(section); }} className={cn("text-xs", (section === "influencers" ? activeImageTab === "influencers" : activeImageTab !== "influencers" && activeImageTab !== "catalog") && "border-foreground-strong bg-foreground-strong font-semibold text-background hover:bg-foreground-strong/90 hover:text-background")}>
                  {section === "user" ? "Person photos" : "My Influencers"}
                </Button>)}
              </div> : null}
              {headerPhotoSections ? <Button type="button" size="sm" variant="outline"
                aria-pressed={activeImageTab === "catalog"} disabled={disabled || Boolean(pending) || frameUploads.pending}
                onClick={() => { onImagePurposeChange?.("person"); changeImageTab(activeImageTab === "catalog" ? previousOwnedTab.current : "catalog"); }}
                className={cn("ml-auto text-xs", activeImageTab === "catalog" && "border-foreground-strong bg-foreground-strong font-semibold text-background hover:bg-foreground-strong/90 hover:text-background")}>
                Vidmake Influencers
              </Button> : null}
              {personPhotos && !startingFrame && activeImageTab !== "starting" ? <PersonPhotoGuide /> : null}
              </div>
              </header> : null}
              <div className={picker.body}>
                {!inline ? <aside hidden aria-label={personPhotos ? "Selected person photos" : "Selected images"} className={picker.selection}>
                  <div className={picker.selectionHeading}>
                    <h3>{personPhotos ? "Face identity photos" : "Your selection"}</h3>
                    <p>{personPhotos ? "Choose clear photos of the same person." : "Describe how to use these images in your instructions."}</p>
                  </div>
                  {!selectedImages.length ? <div className={picker.emptySelection}>
                    <UserRound aria-hidden="true" />
                    <strong>{personPhotos ? "Start with a clear face" : "No images selected"}</strong>
                    <span>{personPhotos ? "Upload a photo or choose one from the library." : "Upload images or choose from the library."}</span>
                  </div> : <div className={picker.selectedGrid}>
                {selectedImages.map((image, index) => <div key={image.asset.id} className={picker.selectedPhoto}>
                  <div className={picker.selectedVisual}>
                    <ReferenceCreatorImage url={image.asset.thumbnailUrl ?? image.asset.url} />
                    {!personPhotos ? <span className={picker.roleBadge}>{`Image ${index + 1}`}</span> : null}
                    <Button type="button" variant="ghost" size="icon-sm" className={picker.removePhoto} disabled={disabled || Boolean(pending)}
                      aria-label={personPhotos ? `Remove photo ${index + 1}` : `Remove image ${index + 1}`} onClick={() => removeImage(image)}><X className="size-3.5" aria-hidden="true" /></Button>
                  </div>

                </div>)}
              </div>}
                </aside> : null}
                <div className={picker.library}>
                  <div className={picker.libraryHeading}><h3>{startingFramesOnly ? "Starting frames" : activeImageTab === "catalog" ? "Vidmake Influencers" : "Image library"}</h3>{!startingFramesOnly && !headerPhotoSections ? <Button type="button" size="sm" variant="ghost" className={picker.catalogControl} aria-pressed={activeImageTab === "catalog"} disabled={frameUploads.pending} onClick={() => changeImageTab(activeImageTab === "catalog" ? previousOwnedTab.current : "catalog")}>{activeImageTab === "catalog" ? "Back to your library" : "Vidmake images"}</Button> : null}{activeImageTab === "starting" ? <div className="flex flex-wrap items-center gap-2">{frameUploads.upload}<Button type="button" variant="ghost" size="icon-sm" aria-label="Refresh starting frames" disabled={!ownerId || Boolean(pending) || frameUploads.pending || frameUploads.refreshing || startingFramesQuery.isFetching || preview} onClick={() => { frameUploads.refresh(); void startingFramesQuery.refetch(); }}><RefreshCw className="size-3.5" aria-hidden="true" /></Button></div> : activeImageTab === "catalog" ? null : uploadActions}</div>
              <Tabs.Root value={activeImageTab} onValueChange={value => { if (value === "user" || value === "catalog" || value === "starting" && onSelectStartingFrame || value === "influencers" && influencerLibrary) changeImageTab(value); }} className={picker.tabs}>
                <Tabs.List aria-label="Image sources" className={picker.sourceTabs} style={headerPhotoSections && (activeImageTab === "influencers" || activeImageTab === "catalog") ? { display: "none" } : undefined}>
                  {influencerLibrary && !startingFramesOnly ? <Tabs.Tab value="influencers" type="button" style={headerPhotoSections ? { display: "none" } : undefined} className="min-w-0 flex-1 rounded-xl border border-border px-2 py-2 text-xs font-medium text-muted transition-colors hover:bg-card-muted hover:text-foreground-strong focus-visible:outline-2 focus-visible:outline-focus data-[active]:border-foreground-strong data-[active]:bg-foreground-strong data-[active]:font-semibold data-[active]:text-background">My Influencers</Tabs.Tab> : null}
                  {!startingFramesOnly ? <Tabs.Tab value="user" type="button" className="min-w-0 flex-1 rounded-xl border border-border px-2 py-2 text-xs font-medium text-muted transition-colors hover:bg-card-muted hover:text-foreground-strong focus-visible:outline-2 focus-visible:outline-focus data-[active]:border-foreground-strong data-[active]:bg-foreground-strong data-[active]:font-semibold data-[active]:text-background">Uploaded photos</Tabs.Tab> : null}

                {onSelectStartingFrame ? <Tabs.Tab value="starting" type="button" className="min-w-0 flex-1 rounded-xl border border-border px-2 py-2 text-xs font-medium text-muted transition-colors hover:bg-card-muted hover:text-foreground-strong focus-visible:outline-2 focus-visible:outline-focus data-[active]:border-foreground-strong data-[active]:bg-foreground-strong data-[active]:font-semibold data-[active]:text-background">Starting frames</Tabs.Tab> : null}
                </Tabs.List>
                {influencerLibrary ? <Tabs.Panel value="influencers" aria-label="My Influencers" className={picker.libraryPanel}>
                  <p className={picker.libraryHint}>Created in Build AI influencer. Choose photos of the same person.</p>
                  {influencerLibrary.images.length ? <div className={picker.libraryGrid}>{influencerLibrary.images.map((image, index) => <Button key={`${image.jobId}:${image.mediaAssetId}`} type="button" variant="ghost" className={picker.libraryPhoto}
                    aria-label={`Use saved influencer ${index + 1}`} aria-pressed={selectedImages.some(photo => photo.asset.id === image.mediaAssetId)}
                    disabled={disabled || Boolean(pending) || Boolean(onImagesChange) && imageLimitReached && !selectedImages.some(photo => photo.asset.id === image.mediaAssetId)} onClick={() => void chooseInfluencer(image)}>
                    <ReferenceCreatorImage url={activeImageTab === "influencers" ? image.url : undefined} eager={index < 8} />
                    {selectedImages.some(photo => photo.asset.id === image.mediaAssetId) ? <Check className="absolute right-1 top-1 size-5 rounded border-2 border-white bg-black/70 p-0.5 text-white" aria-hidden="true" /> : null}
                  </Button>)}</div> : null}
                  {influencerLibrary.loading && !influencerLibrary.images.length ? <p role="status">Loading your influencers…</p> : null}
                  {influencerLibrary.error ? <div role="alert"><p>{influencerLibrary.error.message}</p><Button type="button" size="sm" variant="ghost" disabled={influencerLibrary.loading} onClick={influencerLibrary.onRetry}>Retry</Button></div> : null}
                  {!influencerLibrary.loading && !influencerLibrary.error && !influencerLibrary.images.length ? <p>{!ownerId && !suppliedInfluencerLibrary ? "Sign in to see your influencers." : "No AI influencers yet."} <a href="/explore/build-character" target="_blank" rel="noopener noreferrer" className={picker.builderLink}>Create a new influencer<span className="sr-only"> in a new tab</span></a></p> : null}
                  {influencerLibrary.selectionError ? <p role="alert" className="text-destructive">{influencerLibrary.selectionError}</p> : null}
                  {influencerLibrary.hasMore ? <Button type="button" variant="outline" size="sm" disabled={disabled || Boolean(pending) || influencerLibrary.loadingMore} onClick={influencerLibrary.onLoadMore}>{influencerLibrary.loadingMore ? "Loading…" : "Load more influencers"}</Button> : null}
                </Tabs.Panel> : null}
                {onSelectStartingFrame ? <Tabs.Panel value="starting" aria-label="Starting frames" className={picker.libraryPanel}>
                  <p className={picker.libraryHint}>Upload an image or select a saved starting frame.</p>
                  {frameUploads.library}
                  {!preview && !ownerId ? <p>Sign in to see your starting frames.</p>
                    : !preview && startingFramesQuery.isPending ? <p role="status">Loading starting frames…</p>
                    : !preview && startingFramesQuery.isError ? <p role="alert">Could not load starting frames. Use Refresh to try again.</p>
                    : recentFrames.length ? <div className={picker.libraryGrid}>{recentFrames.map((frame, index) => <Button key={`${frame.jobId}:${frame.assetId}`} type="button" variant="ghost" className={picker.libraryPhoto}
                      aria-label={`Use saved starting frame ${index + 1}`} aria-pressed={displayedFrame?.assetId === frame.assetId}
                      disabled={disabled || Boolean(pending) || frameUploads.pending} onClick={() => void chooseStartingFrame(frame)}>
                      <ReferenceCreatorImage url={frame.url} eager={index < 8} />
                      {displayedFrame?.assetId === frame.assetId ? <Check className="absolute right-1 top-1 size-5 rounded border-2 border-white bg-black/70 p-0.5 text-white" aria-hidden="true" /> : null}
                    </Button>)}</div> : !frameUploads.hasUploads ? <p className="text-sm text-muted">No starting frames yet. Upload an image to get started.</p> : null}
                </Tabs.Panel> : null}
                <Tabs.Panel value="user" keepMounted aria-label="Uploaded photos" className={picker.libraryPanel}>
                  <p className="text-[11px] leading-4 text-muted">Photos uploaded in Explore. Your other uploads remain in Creative Assets.</p>
                  {preview ? <p className="text-xs leading-5 text-muted">Sign in to save and reuse your uploaded images. Preview uploads are temporary.</p>
                    : !ownerId ? <p className="text-xs leading-5 text-muted">Sign in to see your saved images.</p>
                    : imagesQuery.isPending ? <p role="status" className="text-xs text-muted">Loading your images…</p>
                    : imagesQuery.isError ? <p role="alert" className="text-xs text-destructive">Could not load your images. Use Refresh to try again.</p>
                    : imagesQuery.data?.length ? <div className={picker.libraryGrid}>{imagesQuery.data.slice(0, imagePages * REFERENCE_IMAGE_PAGE_SIZE).map((saved, index) => <Button key={saved.id} type="button" variant="ghost" aria-label={`Use your image ${saved.fileName ?? saved.title}`} title={saved.fileName ?? saved.title} aria-pressed={selectedImages.some(image => image.asset.id === saved.id)} disabled={disabled || Boolean(pending) || imageLimitReached && !selectedImages.some(image => image.asset.id === saved.id)} className={picker.libraryPhoto} onClick={() => void chooseSavedImage(saved)}>

                      <ReferenceCreatorImage url={activeImageTab === "user" ? saved.thumbnailUrl ?? saved.url : undefined} eager={index < 8} /><span aria-hidden="true" className={cn("pointer-events-none absolute right-1 top-1 flex size-5 items-center justify-center rounded-md border-2 shadow-sm", selectedImages.some(image => image.asset.id === saved.id) ? "border-white bg-black/70 text-white" : "border-white bg-black/60")}>{selectedImages.some(image => image.asset.id === saved.id) ? <Check className="size-3.5" /> : null}</span>
                    </Button>)}</div> : <p className="text-xs leading-5 text-muted">No uploaded photos yet. Use Upload photos to add one.</p>}
                  {imagesQuery.data && imagesQuery.data.length > imagePages * REFERENCE_IMAGE_PAGE_SIZE ? <Button type="button" variant="outline" size="sm" onClick={() => setImagePages(value => value + 1)}>Load more images</Button> : null}
                </Tabs.Panel>
                <Tabs.Panel value="catalog" keepMounted aria-label="Vidmake images" className={picker.libraryPanel}>
                  {personPhotos ? <p className={picker.libraryHint}>Choose photos of the same person.</p> : null}
                  <div className={picker.libraryGrid}>{CREATOR_REFERENCES.map((reference, index) => <Button key={reference.id} type="button" variant="ghost" aria-label={`Use creator ${index + 1}`} aria-pressed={catalogSelections.includes(reference.fileName)} disabled={disabled || Boolean(pending) || imageLimitReached && !catalogSelections.includes(reference.fileName)} className={picker.libraryPhoto} onClick={() => { const existing = catalogImages.find(image => image.asset.fileName === reference.fileName); if (existing) { if (onImagesChange) removeImage(existing); return; } void choose("image", async () => {

                const response = await fetch(reference.src); if (!response.ok) throw new Error("Could not load this creator image.");
                const blob = await response.blob(); return new File([blob], reference.fileName, { type: blob.type || "image/png" });
              }, () => { if (!onImagesChange) setOpenKind(null); }, "catalog"); }}><ReferenceCreatorImage url={activeImageTab === "catalog" ? reference.src : undefined} eager={index < 8} /><span aria-hidden="true" className={cn("pointer-events-none absolute right-1 top-1 flex size-5 items-center justify-center rounded-md border-2 shadow-sm", catalogSelections.includes(reference.fileName) ? "border-white bg-black/70 text-white" : "border-white bg-black/60")}>{catalogSelections.includes(reference.fileName) ? <Check className="size-3.5" /> : null}</span></Button>)}</div>
                </Tabs.Panel>
              </Tabs.Root>
                </div>
              </div>
              <footer className={picker.footer}>
                <div className={picker.footerStatus}>
                  <p role="status">{pending === "image" ? uploadProgress ?? "Preparing your image…" : activeImageTab === "starting" ? "Select a starting frame to use it" : `${selectedImages.length} of ${maxImages} images selected`}</p>
                  {error ? <p role="alert" className="text-destructive">{error}</p> : null}
                </div>
                {(Boolean(asset) || selectedImages.length > 0) && !startingFrame && activeImageTab !== "starting" ? <Button type="button" variant="ghost" size="sm" aria-label="Clear selected photos" disabled={disabled || Boolean(pending)} onClick={() => { if (onImagesChange) onImagesChange([]); else remove("image"); setOpenKind("image"); }}>Clear selection</Button> : null}
                {onPrepareStartingFrame ? <Button type="button" variant="outline" size="sm" disabled={disabled || Boolean(pending)} onClick={() => { setOpenKind(null); onPrepareStartingFrame(); }}>Create starting frame</Button> : null}
                <Button type="button" variant="ghost" className={picker.done} disabled={Boolean(pending)} onClick={() => setOpenKind(null)}>Done</Button>
              </footer>
              </> : <>
                <PopoverTitle>{kind === "video" ? "Video reference" : "Audio reference"}</PopoverTitle>
                <p className="text-sm leading-6 text-muted">{isStyle ? `This gallery clip is sent to generation. Add images for appearance and describe the changes. Clips over ${maxVideoDuration} seconds must be trimmed and uploaded first.` : kind === "audio" ? `Audio reference up to ${maxAudioDuration} seconds and ${maxAudioBytes / 1024 ** 2} MB. Describe how it should guide the generated sound.` : `Video reference up to ${maxVideoDuration} seconds and ${maxVideoBytes / 1024 ** 2} MB. ${preserveVideoTiming ? "The edit follows the source clip's actions and timing." : "It guides the new video; choose its output duration below."}`}</p>
                {asset ? <><WorkflowMediaPlayer asset={asset} kind={kind} label={`${kind === "audio" ? "Audio" : "Video"} reference preview`} className="mx-auto aspect-auto h-auto max-h-[40dvh] w-auto max-w-full bg-transparent" /><p className="break-all text-xs text-muted">{asset.name}</p></> : null}
                {uploadActions}
                {error ? <p role="alert" className="text-xs leading-5 text-destructive">{error}</p> : null}
              </>}
            </PickerContent>
          </Picker>
          </div>
        </div>;
      })}
    </div>
    {pending ? <p role="status" className={creation.sectionHelp}>{uploadProgress ?? "Reading your reference…"}</p> : null}
    {error ? <div className="space-y-2"><p role="alert" className="text-xs leading-5 text-destructive">{error}</p><Button type="button" variant="ghost" size="sm" disabled={disabled || Boolean(pending)} onClick={() => { setError(null); onErrorChange?.(null); }}>Cancel reference change</Button></div> : null}
  </section>;
}

function ReferenceCreatorImage({ url, eager = false }: { url?: string; eager?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={imagePickerThumbnailUrl(url)} alt="" width={128} height={170} loading={eager ? "eager" : "lazy"} decoding="async" className="aspect-[3/4] w-full object-cover" />;
}
