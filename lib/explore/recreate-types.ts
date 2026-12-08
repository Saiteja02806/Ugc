import { sortReferenceViews } from "./video-reference-feed.ts";
import type {
  CutoutStyle,
  CutoutTextOverlayBeat,
  ExploreProductFit,
  ExploreWorkflowRecipe,
} from "./workflow-recipes.ts";

export const RECREATE_FORMATS = ["slideshow", "wall_text", "hook"] as const;
export type RecreateFormat = (typeof RECREATE_FORMATS)[number];

export const RECREATE_FORMAT_LABELS: Record<RecreateFormat, string> = {
  wall_text: "Text on screen",
  hook: "Hook videos",
  slideshow: "Slideshows",
};

export type ReferenceSlide = {
  id: string;
  url: string;
  /** Private catalogue identity used for generation; playback may be browser-local. */
  generationUrl?: string;
  width: number;
  height: number;
};

export type RecreateReference = {
  id: string;
  format: RecreateFormat;
  title: string;
  category: string | null;
  categoryLabel: string | null;
  posterUrl: string;
  videoUrl?: string;
  viewCount?: number;
  formattedViews?: string;
  viewsRetrievedAt?: string;
  viewsSource?: "user-reported";
  viewsApproximate?: boolean;
  /** Canonical server-provided digest for packaged references without hashed URLs. */
  sourceSha256?: string;
  /** Private pilot membership, issued only by the authenticated creator catalogue. */
  creatorAccountId?: string;
  startingFrame?: { index: number; timeSeconds: number; sha256: string; reviewNote: string };
  /** Visible, editable suggestion; never appended secretly by the server. */
  generationPrompt?: string;
  legacyGenerationPrompt?: string;
  legacySelectedGenerationPrompt?: string;
  startingImagePrompt?: string;
  durationSeconds?: number;
  instagramUrl?: string;
  sourceUrl?: string;
  sourcePlatform?: "instagram" | "tiktok";
  sourceKind?: "post" | "profile";
  /** True when the server stripped sourceUrl/instagramUrl for a free viewer while preserving platform/view metadata. */
  sourceLocked?: true;
  /** True when the server redacted playable media, audio, prompts and scripts for a free viewer. */
  mediaLocked?: true;
  previewVideoUrl?: string;
  /** Reviewed hook cut for reference playback. Keep the canonical video for source operations. */
  hookPreviewVideoUrl?: string;
  /** Addressable for saved work, excluded from new-reference browsing. */
  archived?: true;
  /** Published upload batch metadata. New is scoped to the latest batch per workflow. */
  uploadBatchId?: string;
  uploadBatchSequence?: number;
  isNew?: true;
  pairedAudio?: { title: string; url: string; durationSeconds: number };
  /** Short vocal reaction hooks keep original sound ON by default in Motion Control. */
  defaultSoundOn?: boolean;
  /** Unified library metadata (optional; legacy static items default to universal). */
  productFit?: ExploreProductFit;
  workflowRecipe?: ExploreWorkflowRecipe;
  /** True when a talking-head reference pairs a short spoken hook with a silent/music/app-audio demo (no demo voiceover script). */
  silentDemo?: true;
  script?: {
    hook?: string;
    demo?: string;
    outro?: string;
    blueprint?: {
      hookFormula?: string;
      demoCoachingTip?: string;
      voiceSpeed?: number;
      deliveryStyle?: string;
      recommendedCutoutLayout?:
        | "bottom_right_fixed"
        | "bottom_left_fixed"
        | "center_to_bottom_left"
        | "corner_hop"
        | "bottom_center_fixed";
      avoidCopying?: string;
      cutoutStyle?: CutoutStyle;
      cutoutOutlineDefault?: boolean;
      cutoutGestureCue?: string;
      reactionMotionPrompt?: string;
      reactionDurationSeconds?: number;
      cutoutEndsAtSplit?: boolean;
      overlayHook?: string;
      textOverlayBeats?: CutoutTextOverlayBeat[];
      clarityFrameSeconds?: number;
      hookCaptionStyle?: string;
      defaultDemoAudioMode?: "voiceover" | "original";
    };
  };
  cutMarkers?: Array<{ label: string; startSeconds: number; endSeconds?: number }>;
  fromUnifiedLibrary?: true;
  slides: ReferenceSlide[];
};

/** A failed hook cut must never reveal the longer source, including its demo. */
export function referencePlayback(reference: Pick<RecreateReference, "hookPreviewVideoUrl" | "previewVideoUrl" | "videoUrl">) {
  return reference.hookPreviewVideoUrl
    ? { url: reference.hookPreviewVideoUrl, fallbackUrl: undefined }
    : { url: reference.previewVideoUrl ?? reference.videoUrl, fallbackUrl: reference.videoUrl };
}

/** Run after filtering/category mixing so the newest uploads stay at the top. */
export function prioritizeRecentReferences(items: readonly RecreateReference[]): RecreateReference[] {
  return [...items].sort((a, b) => (b.uploadBatchSequence ?? 0) - (a.uploadBatchSequence ?? 0));
}

/** Stable ordering: video platforms alternate; each platform keeps newer uploads first. */
export function orderReferenceGallery(items: readonly RecreateReference[], format: RecreateFormat): RecreateReference[] {
  if (format === "slideshow") return prioritizeRecentReferences(interleaveReferenceCategories(items));
  const platforms = new Map<ReturnType<typeof referencePlatform>, RecreateReference[]>();
  for (const item of prioritizeRecentReferences(items)) {
    const platform = referencePlatform(item);
    const bucket = platforms.get(platform);
    if (bucket) bucket.push(item);
    else platforms.set(platform, [item]);
  }
  const mixed: RecreateReference[] = [];
  for (let index = 0; mixed.length < items.length; index++) {
    for (const bucket of platforms.values()) {
      if (index < bucket.length) mixed.push(bucket[index]);
    }
  }
  return format === "hook" ? sortReferenceViews(mixed) : mixed;
}

export type ImportedReference = Omit<RecreateReference, "posterUrl" | "videoUrl" | "slides"> & {
  posterFile: string;
  videoFile?: string;
  slides: Array<Omit<ReferenceSlide, "url"> & { file: string }>;
};

export function isRecreateFormat(value: unknown): value is RecreateFormat {
  return RECREATE_FORMATS.includes(value as RecreateFormat);
}

/** Also suppress retired cards supplied by an older response or preview cache. */
export function isRemovedWallTextReference(id: string) {
  return id === "explore-wall-text-01" || id === "explore-wall-text-08" || id === "explore-wall-text-09";
}

export function filterReferences(
  items: readonly RecreateReference[],
  format: RecreateFormat,
  categories: readonly string[],
) {
  return items.filter((item) => !isRemovedWallTextReference(item.id) && !item.archived && item.format === format &&
    (categories.length === 0 || categories.includes(referencePlatform(item) ?? "") || (item.category !== null && categories.includes(item.category))));
}

export function referencePlatform(item: RecreateReference): "instagram" | "tiktok" | null {
  if (item.sourcePlatform) return item.sourcePlatform;
  try {
    const host = new URL(item.sourceUrl ?? item.instagramUrl ?? "").hostname.toLowerCase();
    if (host === "instagram.com" || host.endsWith(".instagram.com")) return "instagram";
    if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "tiktok";
  } catch { /* A reference without provenance is not assigned a platform. */ }
  return null;
}

/** Mix gallery cards by category, without changing any reference or its slides. */
export function interleaveReferenceCategories(items: readonly RecreateReference[]): RecreateReference[] {
  const categories = new Map<string | null, RecreateReference[]>();
  for (const item of items) {
    const bucket = categories.get(item.category);
    if (bucket) bucket.push(item);
    else categories.set(item.category, [item]);
  }

  const mixed: RecreateReference[] = [];
  for (let index = 0; mixed.length < items.length; index++) {
    for (const bucket of categories.values()) {
      if (index < bucket.length) mixed.push(bucket[index]);
    }
  }
  return mixed;
}

export function referenceCategories(items: readonly RecreateReference[], format: RecreateFormat) {
  if (format === "hook") return (["instagram", "tiktok"] as const).map(id => ({ id, label: id === "instagram" ? "Instagram" : "TikTok", count: items.filter(item => !item.archived && item.format === format && referencePlatform(item) === id).length }));
  const categories = new Map<string, { id: string; label: string; count: number }>();
  for (const item of items) {
    if (isRemovedWallTextReference(item.id) || item.archived || item.format !== format || !item.category || !item.categoryLabel) continue;
    const previous = categories.get(item.category);
    categories.set(item.category, {
      id: item.category, label: item.categoryLabel, count: (previous?.count ?? 0) + 1,
    });
  }
  return [...categories.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** Replace only explicitly edited positions; original slides remain immutable. */
export function assembleSlideshow(
  slides: readonly ReferenceSlide[],
  replacements: Readonly<Record<string, string>>,
): ReferenceSlide[] {
  return slides.map((slide) => replacements[slide.id] ? { ...slide, url: replacements[slide.id] } : { ...slide });
}
