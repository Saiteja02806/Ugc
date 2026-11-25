import { canonicalHookSource } from "../../worker/src/lib/explore-instagram-source.ts";
import { orderReferenceGallery, type RecreateFormat, type RecreateReference } from "./recreate-types.ts";
import { getReferenceSource } from "./reference-source-link.ts";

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

/** Choose the free preview before filters/sort, so controls cannot rotate through the entire feed. */
export function videoReferencePreview<T extends RecreateReference>(
  items: readonly T[],
  unlimited: boolean,
  format: RecreateFormat = "hook",
): T[] {
  const active = items.filter(item => !item.archived);
  if (unlimited) return active;
  const ordered = format === "hook"
    ? sortReferenceViews(active)
    : (orderReferenceGallery(active, format) as T[]);
  return ordered.slice(0, FREE_VIDEO_REFERENCE_LIMIT);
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

/** Server-side enforcement for authenticated reference feeds: caps free viewers and strips raw source links. */
export function buildFreeReferencePreviewPayload<T extends RecreateReference>(
  items: readonly T[],
  options: { format?: RecreateFormat; unlimited: boolean },
): { items: T[]; hasLockedReferences: boolean; totalCount: number } {
  const active = items.filter(item => !item.archived);
  if (options.unlimited) {
    return {
      items: active,
      hasLockedReferences: false,
      totalCount: active.length,
    };
  }
  const preview = videoReferencePreview(active, false, options.format ?? "hook").map(
    stripReferenceSourceUrlsForFree,
  );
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

export {
  getCachedDetectedProductFit,
  isReferenceFeedLocked,
  recordLockedReferenceFeeds,
  subscribeDetectedProductFit,
  type LockedReferenceFeedScope,
} from "./product-fit-client-store.ts";
