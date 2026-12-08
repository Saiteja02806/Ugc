import { canonicalHookSource } from "../../worker/src/lib/explore-instagram-source.ts";
import {
  applyProductFitFeedOrder,
  type DetectedProductFit,
  type ExploreFeedFocus,
} from "./product-fit-targeting.ts";
import { orderReferenceGallery, type RecreateFormat, type RecreateReference } from "./recreate-types.ts";
import { getReferenceSource } from "./reference-source-link.ts";
import { getTalkingHeadReferenceFormatTag } from "./workflow-recipes.ts";

export const FREE_VIDEO_REFERENCE_LIMIT = 6;
export type ReferenceViewSort = "highest" | "lowest";
export type ReferenceViewFilter = "all" | "available" | "unavailable";

/** Missing metrics are never zero; only a source post (or server-stripped locked source) can have source-post views. */
export function referenceViewCount(
  item: Pick<RecreateReference, "sourceUrl" | "instagramUrl" | "sourceLocked" | "viewCount">,
): number | undefined {
  if (!item.sourceLocked && !canonicalHookSource(item.sourceUrl ?? item.instagramUrl)) return undefined;
  return Number.isSafeInteger(item.viewCount) && item.viewCount! >= 0 ? item.viewCount : undefined;
}

export function sortReferenceViews<T extends RecreateReference>(items: readonly T[], sort: ReferenceViewSort = "highest"): T[] {
  return [...items].sort((a, b) => {
    const left = referenceViewCount(a), right = referenceViewCount(b);
    if (left === undefined) return right === undefined ? 0 : 1;
    if (right === undefined) return -1;
    return sort === "lowest" ? left - right : right - left;
  });
}

/** Keep newest batch (`isNew: true`) references visible at the top of default library views without disturbing explicit view-count sorting. */
export function prioritizeNewReferences<T extends Pick<RecreateReference, "isNew">>(items: readonly T[]): T[] {
  let hasNew = false;
  for (const item of items) {
    if (item.isNew) {
      hasNew = true;
      break;
    }
  }
  if (!hasNew) return [...items];
  const fresh: T[] = [];
  const existing: T[] = [];
  for (const item of items) {
    if (item.isNew) fresh.push(item);
    else existing.push(item);
  }
  return [...fresh, ...existing];
}

/**
 * Cap unpaid/logged-out previews to `FREE_VIDEO_REFERENCE_LIMIT`.
 * - When `preserveOrder` is true, assumes the caller already applied format/category filters,
 *   view sorting, and `applyProductFitFeedOrder`, and caps directly without dropping prioritized items.
 * - Otherwise sorts by views/gallery and applies Mobile-App-First `applyProductFitFeedOrder` before capping.
 */
export function videoReferencePreview<T extends RecreateReference>(
  items: readonly T[],
  unlimited: boolean,
  format: RecreateFormat = "hook",
  options?: {
    preserveOrder?: boolean;
    detectedProductFit?: DetectedProductFit | null;
    focus?: ExploreFeedFocus;
  },
): T[] {
  const active = items.filter(item => !item.archived);
  if (unlimited) return active;
  if (options?.preserveOrder) {
    return active.slice(0, FREE_VIDEO_REFERENCE_LIMIT);
  }
  const ordered = format === "hook"
    ? sortReferenceViews(active)
    : (orderReferenceGallery(active, format) as T[]);
  const prioritized = prioritizeNewReferences(applyProductFitFeedOrder(ordered, {
    detectedProductFit: options?.detectedProductFit ?? null,
    focus: options?.focus ?? "all",
  }));
  return prioritized.slice(0, FREE_VIDEO_REFERENCE_LIMIT);
}

function selectFreePreviewWithFormatCoverage<T extends RecreateReference>(
  ordered: readonly T[],
  limit: number,
  getBucket?: (item: T) => string,
): T[] {
  if (!getBucket || ordered.length <= limit) {
    return ordered.slice(0, limit);
  }
  const selectedIndexes = new Set<number>();
  const coveredBuckets = new Set<string>();
  for (let i = 0; i < ordered.length && selectedIndexes.size < limit; i += 1) {
    const bucket = getBucket(ordered[i]);
    if (!coveredBuckets.has(bucket)) {
      coveredBuckets.add(bucket);
      selectedIndexes.add(i);
    }
  }
  for (let i = 0; i < ordered.length && selectedIndexes.size < limit; i += 1) {
    selectedIndexes.add(i);
  }
  return ordered.filter((_, index) => selectedIndexes.has(index));
}

/** Remove raw TikTok/Instagram links before sending discovery items to free accounts while keeping locked icon & view metadata. */
export function stripReferenceSourceUrlsForFree<T extends RecreateReference>(item: T): T {
  const source = getReferenceSource(item);
  const copy = { ...item };
  delete copy.sourceUrl;
  delete copy.instagramUrl;
  if (source) {
    copy.sourcePlatform = source.platform;
    copy.sourceKind = source.kind;
    copy.sourceLocked = true;
  }
  return copy;
}

/** Redact playable video, audio, prompts, and scripts for locked blurred galleries (e.g., Cutout for free accounts). */
export function stripReferenceMediaForFree<T extends RecreateReference>(item: T): T {
  const copy = stripReferenceSourceUrlsForFree(item) as T & {
    cutMarkers?: unknown;
  };
  delete copy.videoUrl;
  delete copy.previewVideoUrl;
  delete copy.hookPreviewVideoUrl;
  delete copy.pairedAudio;
  delete copy.generationPrompt;
  delete copy.legacyGenerationPrompt;
  delete copy.legacySelectedGenerationPrompt;
  delete copy.startingImagePrompt;
  delete copy.script;
  delete copy.cutMarkers;
  copy.mediaLocked = true;
  return copy;
}

/** Server-side enforcement for authenticated reference feeds: prioritizes product fit, caps free viewers, and strips raw source links. */
export function buildFreeReferencePreviewPayload<T extends RecreateReference>(
  items: readonly T[],
  options: {
    format?: RecreateFormat;
    unlimited: boolean;
    detectedProductFit?: DetectedProductFit | null;
    focus?: ExploreFeedFocus;
    ensureFormatCoverage?: (item: T) => string;
    lockAllMedia?: boolean;
  },
): { items: T[]; hasLockedReferences: boolean; totalCount: number } {
  const active = items.filter(item => !item.archived);
  if (options.unlimited) {
    return {
      items: active,
      hasLockedReferences: false,
      totalCount: active.length,
    };
  }
  if (options.lockAllMedia) {
    return {
      items: [],
      hasLockedReferences: active.length > 0,
      totalCount: active.length,
    };
  }
  const format = options.format ?? "hook";
  const ordered = format === "hook"
    ? sortReferenceViews(active)
    : (orderReferenceGallery(active, format) as T[]);
  const prioritized = prioritizeNewReferences(applyProductFitFeedOrder(ordered, {
    detectedProductFit: options.detectedProductFit ?? null,
    focus: options.focus ?? "all",
  }));
  const preview = selectFreePreviewWithFormatCoverage(
    prioritized,
    FREE_VIDEO_REFERENCE_LIMIT,
    options.ensureFormatCoverage,
  ).map(stripReferenceSourceUrlsForFree);
  return {
    items: preview,
    hasLockedReferences: active.length > FREE_VIDEO_REFERENCE_LIMIT,
    totalCount: active.length,
  };
}

export function filterReferenceViews<T extends RecreateReference>(items: readonly T[], filter: ReferenceViewFilter): T[] {
  return items.filter(item => filter === "all" || (referenceViewCount(item) !== undefined) === (filter === "available"));
}

export function formatReferenceViews(count: number): string {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(count);
}

export {
  applyProductFitFeedOrder,
  getForYourAppLabel,
  hasTargetedProductFitItems,
  type DetectedProductFit,
  type ExploreFeedFocus,
} from "./product-fit-targeting.ts";

export { getTalkingHeadReferenceFormatTag };

export {
  getCachedDetectedProductFit,
  isReferenceFeedLocked,
  recordLockedReferenceFeeds,
  subscribeDetectedProductFit,
  type LockedReferenceFeedScope,
} from "./product-fit-client-store.ts";
