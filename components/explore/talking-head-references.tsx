"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { CutoutEmptyState } from "./cutout-empty-state";
import { useAIStudioAccess } from "@/components/generation/use-ai-studio-access";
import { ReferenceCard, ReferencePreviewDialog, ReferenceGridSkeleton, LoadError, FilterMenu, ProductFitFocusToggle } from "./recreate-workspace";
import { ReferenceFeedUpgrade, useFullVideoReferenceFeed } from "./reference-feed-upgrade";
import { filterReferences, referenceCategories } from "@/lib/explore/recreate-types";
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
import { visibleTalkingHeadReferences, type TalkingHeadReference } from "@/lib/explore/talking-head-reference";
import {
  getTalkingHeadReferenceFormatBadge,
  getTalkingHeadReferenceFormatTag,
  getTalkingHeadReferenceFormatTagLabel,
  recipeToTalkingHeadAvatarMode,
  TALKING_HEAD_AVATAR_MAX_TOTAL_SECONDS,
  TALKING_HEAD_REFERENCE_FORMAT_TAGS,
  type TalkingHeadReferenceFormatTag,
} from "@/lib/explore/workflow-recipes";
import type { AIStudioVideoModel } from "@/lib/ai-studio/generation-settings";
import { cn } from "@/lib/utils";
import styles from "./talking-head-references.module.css";
import studio from "./workflow-studio.module.css";
import { preloadHookStartingFrameWorkspace } from "./lazy-hook-starting-frame-workspace";
import { useStartingFramePreload } from "./use-starting-frame-preload";

export function TalkingHeadReferences({ items, loading, failed, disabled, selectedId, onChoose, onRetry, startingFrameEnabled = false, ownerId = null, workflowVariant = "talking_head", previewUnlimited = false, layout = "gallery", onStartCutout }: {
  items: TalkingHeadReference[]; loading: boolean; failed: boolean; disabled: boolean;
  model: AIStudioVideoModel;
  startingFrameEnabled?: boolean;
  ownerId?: string | null;
  workflowVariant?: "talking_head" | "cutout";
  previewUnlimited?: boolean;
  layout?: "gallery" | "rail";
  /** Cutout empty state: take the user to the composer's demo upload. */
  onStartCutout?: () => void;
  selectedId: string | null; onChoose: (id: string) => void; onRetry: () => void;
}) {
  const access = useAIStudioAccess();
  const feedAccess = useFullVideoReferenceFeed();
  const [, bumpProductFitTick] = useState(0);
  useEffect(() => subscribeDetectedProductFit(() => bumpProductFitTick((tick) => tick + 1)), []);
  const detectedProductFit = getCachedDetectedProductFit(ownerId);
  const [feedFocus, setFeedFocus] = useState<ExploreFeedFocus>("all");
  const [formatFilter, setFormatFilter] = useState<"all" | TalkingHeadReferenceFormatTag>("all");
  const [viewSort, setViewSort] = useState<ReferenceViewSort>("highest");
  const [viewFilter, setViewFilter] = useState<ReferenceViewFilter>("all");
  const [categories, setCategories] = useState<string[]>([]);
  const preloadFrame = useStartingFramePreload();
  const [preview, setPreview] = useState<TalkingHeadReference | null>(null);
  const activeItems = visibleTalkingHeadReferences(items);
  const availableFormatTags = TALKING_HEAD_REFERENCE_FORMAT_TAGS.filter(
    (tag) =>
      tag !== "demo_cta" &&
      activeItems.some((item) => getTalkingHeadReferenceFormatTag(item) === tag),
  );
  const activeFormatFilter = formatFilter !== "all" && availableFormatTags.includes(formatFilter) ? formatFilter : "all";
  const isUnlimited = previewUnlimited || feedAccess.unlimited;
  const hasTargetedItems = hasTargetedProductFitItems(activeItems, detectedProductFit);
  const formatFilteredItems = activeFormatFilter === "all"
    ? activeItems
    : activeItems.filter((item) => getTalkingHeadReferenceFormatTag(item) === activeFormatFilter);
  const categoryFilteredItems = filterReferences(formatFilteredItems, "hook", categories);
  const viewSortedItems = sortReferenceViews(filterReferenceViews(categoryFilteredItems, viewFilter), viewSort) as TalkingHeadReference[];
  const fitOrderedItems = applyProductFitFeedOrder(viewSortedItems, { detectedProductFit, focus: feedFocus });
  const orderedItems = viewSort === "highest" && viewFilter === "all" ? prioritizeNewReferences(fitOrderedItems) : fitOrderedItems;
  const visibleItems = videoReferencePreview(orderedItems, isUnlimited, "hook", { preserveOrder: true });
  const clearFilters = () => { setCategories([]); setFormatFilter("all"); setViewSort("highest"); setViewFilter("all"); setFeedFocus("all"); };
  const clearFiltersToAll = () => { setCategories([]); setFormatFilter("all"); setViewSort("highest"); setViewFilter("all"); setFeedFocus("all"); };
  const isCutoutGallery = workflowVariant === "cutout";
  const cutoutFeedLocked = isReferenceFeedLocked(ownerId, "cutout");
  const serverUnlockedCutouts =
    !cutoutFeedLocked &&
    activeItems.length > 0 &&
    !activeItems.some((item) => item.mediaLocked);
  const checkingCutoutAccess =
    isCutoutGallery &&
    !previewUnlimited &&
    !serverUnlockedCutouts &&
    (Boolean(feedAccess.loading) ||
      (isUnlimited && (cutoutFeedLocked || visibleItems.some((item) => item.mediaLocked))));
  const isLockedCutoutGallery =
    isCutoutGallery &&
    !isUnlimited &&
    !checkingCutoutAccess &&
    !serverUnlockedCutouts &&
    (cutoutFeedLocked ||
      visibleItems.some((item) => item.mediaLocked) ||
      activeItems.length > 0);
  const warmPreparation = () => { if (startingFrameEnabled && !disabled) void preloadHookStartingFrameWorkspace().catch(() => undefined); };
  return <section className={styles.gallery} data-layout={layout === "rail" ? "rail" : undefined} aria-label={isCutoutGallery ? "Cutout references" : "Talking-head references"}>
    {!loading && !checkingCutoutAccess && !failed && !isLockedCutoutGallery ? <div className="flex flex-wrap items-center justify-between gap-2">
      {availableFormatTags.length > 1 ? (
        <div
          role="group"
          aria-label="Filter by video format"
          data-talking-head-format-filter
          className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-border/70 bg-card-muted/70 p-0.5 text-xs"
        >
          <button
            type="button"
            disabled={disabled}
            aria-pressed={activeFormatFilter === "all"}
            onClick={() => setFormatFilter("all")}
            className={cn(
              "h-7 shrink-0 rounded-full px-2.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50",
              activeFormatFilter === "all"
                ? "bg-foreground-strong text-background font-semibold shadow-sm"
                : "text-muted hover:text-foreground",
            )}
          >
            All
          </button>
          {availableFormatTags.map((tag) => (
            <button
              key={tag}
              type="button"
              disabled={disabled}
              aria-pressed={activeFormatFilter === tag}
              data-talking-head-format-pill={tag}
              onClick={() => setFormatFilter(tag)}
              className={cn(
                "h-7 shrink-0 whitespace-nowrap rounded-full px-2.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50",
                activeFormatFilter === tag
                  ? "bg-foreground-strong text-background font-semibold shadow-sm"
                  : "text-muted hover:text-foreground",
              )}
            >
              {getTalkingHeadReferenceFormatTagLabel(tag)}
            </button>
          ))}
        </div>
      ) : null}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        <ProductFitFocusToggle detected={detectedProductFit} focus={feedFocus} hasTargetedItems={hasTargetedItems} disabled={disabled} onFocusChange={setFeedFocus} />
        <FilterMenu activeCategories={categories} categories={referenceCategories(activeItems, "hook")} count={visibleItems.length} disabled={disabled} onToggle={(category, checked) => setCategories(current => checked ? [...current, category] : current.filter(value => value !== category))} onClear={clearFilters} views={{ sort: viewSort, filter: viewFilter, onSort: setViewSort, onFilter: setViewFilter }} productFit={hasTargetedItems ? { detected: detectedProductFit, focus: feedFocus, onFocusChange: setFeedFocus, hasTargetedItems } : undefined} />
      </div>
    </div> : null}
    {loading || checkingCutoutAccess ? <ReferenceGridSkeleton /> : failed ? <LoadError onRetry={onRetry} /> : isLockedCutoutGallery ? <ReferenceFeedUpgrade {...feedAccess} variant="panel" message="Upgrade to Pro to see the videos" description="Unlock Cutout Explainer reference videos and one-click recreation with a Pro plan." actionLabel="Upgrade to Pro" /> : visibleItems.length ? <div className={styles.grid}>{visibleItems.map((item, index) => {
      const supportsAvatar6Recipe = Boolean(item.fromUnifiedLibrary || (item.workflowRecipe && recipeToTalkingHeadAvatarMode(item.workflowRecipe) !== null));
      let unavailable: string | null = null;
      if (startingFrameEnabled && !item.sourceSha256 && !item.fromUnifiedLibrary) unavailable = "This reference is awaiting source-frame verification.";
      if (!startingFrameEnabled && !supportsAvatar6Recipe && item.durationSeconds > 30) unavailable = "Video references support up to 30 seconds. This original is available for preview.";
      if (supportsAvatar6Recipe && item.durationSeconds > TALKING_HEAD_AVATAR_MAX_TOTAL_SECONDS) unavailable = `Talking Head recipes support up to ${TALKING_HEAD_AVATAR_MAX_TOTAL_SECONDS} seconds. This original is available for preview.`;
      return <article key={item.id} className={styles.card}>
      <ReferenceCard reference={item} compact hideCaption overlayActions priority={index < 8} formatBadge={getTalkingHeadReferenceFormatBadge(item.workflowRecipe, item.silentDemo, item.script?.blueprint?.cutoutStyle)} canOpenSource={access !== "locked"} paidSourceVerified={feedAccess.unlimited} isSelected={selectedId === item.id} onPreview={() => { if (!item.mediaLocked) setPreview(item); }} onRecreate={() => { if (!disabled && !unavailable && !item.mediaLocked) onChoose(item.id); }} hideRecreate />
      <button type="button" className={studio.referenceRecreateButton} data-reference-recreate data-reference-recreate-overlay data-selected={selectedId === item.id || undefined} disabled={disabled || Boolean(item.mediaLocked)} onPointerEnter={() => { warmPreparation(); if (startingFrameEnabled && !disabled && !unavailable && !item.fromUnifiedLibrary && !item.mediaLocked) preloadFrame(item); }} onFocus={() => { warmPreparation(); if (startingFrameEnabled && !disabled && !unavailable && !item.fromUnifiedLibrary && !item.mediaLocked) preloadFrame(item); }} onPointerDown={() => { if (startingFrameEnabled && !disabled && !unavailable && !item.fromUnifiedLibrary && !item.mediaLocked) preloadFrame(item); }} title={unavailable ?? "Recreate this reference"} aria-describedby={unavailable ? `${item.id}-limit` : undefined} aria-label={unavailable ? `Preview ${item.title}` : `Recreate ${item.title}`} onClick={() => { if (item.mediaLocked) return; if (startingFrameEnabled && !disabled && !unavailable && !item.fromUnifiedLibrary) preloadFrame(item); if (unavailable) setPreview(item); else onChoose(item.id); }}><RotateCcw aria-hidden="true" /><span>{unavailable ? "Preview only" : "Recreate"}</span></button>
      {unavailable ? <span id={`${item.id}-limit`} className="sr-only">{unavailable}</span> : null}
    </article>; })}</div> : activeItems.length ? <div role="status"><p>No references match these filters.</p><button type="button" className="mt-2 underline" onClick={clearFiltersToAll}>Clear filters</button></div> : isCutoutGallery ? <CutoutEmptyState onStart={onStartCutout} /> : <p role="status">Talking-head references are being prepared. You can generate from your instructions or upload your own video.</p>}
    {!loading && !checkingCutoutAccess && !failed && !isUnlimited && !isLockedCutoutGallery && (isReferenceFeedLocked(ownerId, workflowVariant) || activeItems.length > FREE_VIDEO_REFERENCE_LIMIT) ? <ReferenceFeedUpgrade {...feedAccess} /> : null}
    <ReferencePreviewDialog key={preview?.id} open={Boolean(preview)} reference={preview} onOpenChange={open => { if (!open) setPreview(null); }} />
  </section>;
}
