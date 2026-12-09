"use client";
import { useStartingFramePreload } from "./use-starting-frame-preload";

/* Gallery covers fill their cards; opened previews preserve the full source dimensions. */
/* eslint-disable @next/next/no-img-element */

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Filter, Layers3, RefreshCw, RotateCcw, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCoverPlayback } from "@/components/explore/use-cover-playback";
import { useCreatorVideoPreview } from "@/components/explore/use-creator-video-preview";

import { RecreateGenerationPanel } from "@/components/explore/recreate-generation-panel";
import { RecreateSplitPane } from "@/components/explore/recreate-split-pane";
import { ReferenceVideoPlayer } from "@/components/explore/reference-video-player";
import { useAIStudioAccess } from "@/components/generation/use-ai-studio-access";
import { useBillingSubscription } from "@/components/billing/use-billing-subscription";
import { canOpenReferenceSource, isReferenceSourceAccessChecking } from "@/lib/explore/reference-source-access";
import studio from "@/components/explore/workflow-studio.module.css";
import layout from "@/components/explore/recreate-layout.module.css";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { SocialPlatformIcon } from "@/components/social/platform-icon";
import { useAuth } from "@/contexts/auth-context";
import { filterReferences, orderReferenceGallery, isRemovedWallTextReference, RECREATE_FORMAT_LABELS, RECREATE_FORMATS, referenceCategories, referencePlayback, type RecreateFormat, type RecreateReference } from "@/lib/explore/recreate-types";
import { fetchRecreateReferences } from "@/lib/explore/reference-catalog-client";
export { fetchRecreateReferences } from "@/lib/explore/reference-catalog-client";
import { imagePickerThumbnailUrl } from "@/lib/media/image-picker";
import { cn } from "@/lib/utils";
import { getReferenceSource, referenceSourceLabel } from "@/lib/explore/reference-source-link";
import { applyProductFitFeedOrder, filterReferenceViews, formatReferenceViews, FREE_VIDEO_REFERENCE_LIMIT, getCachedDetectedProductFit, getForYourAppLabel, isReferenceFeedLocked, prioritizeNewReferences, referenceViewCount, sortReferenceViews, subscribeDetectedProductFit, videoReferencePreview, type DetectedProductFit, type ExploreFeedFocus, type ReferenceViewSort, type ReferenceViewFilter } from "@/lib/explore/video-reference-feed";
import { ReferenceFeedUpgrade, useFullVideoReferenceFeed } from "./reference-feed-upgrade";

const GALLERY_GRID = layout.galleryGrid;
const EMPTY_REFERENCES: RecreateReference[] = [];

export function RecreateWorkspace({ previewReferences, initialGenerationMode = "images" }: { previewReferences?: RecreateReference[]; initialGenerationMode?: "images" | "videos" }) {
  const { loading: authLoading, user } = useAuth();
  const localPreview = previewReferences !== undefined;
  const sourceAccess = useAIStudioAccess();
  const feedAccess = useFullVideoReferenceFeed();
  const [viewSort, setViewSort] = useState<ReferenceViewSort>("highest");
  const [viewFilter, setViewFilter] = useState<ReferenceViewFilter>("all");
  const [, bumpProductFitTick] = useState(0);
  useEffect(() => subscribeDetectedProductFit(() => bumpProductFitTick((tick) => tick + 1)), []);
  const detectedProductFit = getCachedDetectedProductFit(user?.uid);
  const referencesQuery = useQuery({
    enabled: !localPreview && !authLoading && Boolean(user),
    gcTime: 60 * 60 * 1_000,
    queryFn: ({ signal }) => fetchRecreateReferences(signal, user?.uid),
    queryKey: ["recreate-references", 4, user?.uid ?? "signed-out"],
    refetchOnWindowFocus: false,
    retry: 1,
    staleTime: 2 * 60 * 1_000,
  });
  const [format, setFormat] = useState<RecreateFormat>("slideshow");
  const hasStaleFreeReferenceCache = Boolean(
    feedAccess.unlimited &&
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
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedReference, setSelectedReference] = useState<RecreateReference | null>(null);
  const [previewReference, setPreviewReference] = useState<RecreateReference | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [generationMode, setGenerationMode] = useState<"images" | "videos">(initialGenerationMode);
  const referenceData = previewReferences ?? referencesQuery.data ?? EMPTY_REFERENCES;
  const references = useMemo(() => referenceData.filter(item => !isRemovedWallTextReference(item.id)), [referenceData]);
  const categories = useMemo(() => referenceCategories(references, format), [format, references]);
  const filtered = useMemo(() => {
    const gallery = filterReferences(references, format, []);
    const matching = filterReferences(gallery, format, selectedCategories);
    const ordered = orderReferenceGallery(matching, format);
    const viewOrdered = format === "hook" ? sortReferenceViews(filterReferenceViews(ordered, viewFilter), viewSort) : ordered;
    const fitOrdered = applyProductFitFeedOrder(viewOrdered, { detectedProductFit, focus: "all" });
    const prioritized =
      format === "hook" && viewSort === "highest" && viewFilter === "all"
        ? prioritizeNewReferences(fitOrdered)
        : fitOrdered;
    return videoReferencePreview(prioritized, feedAccess.unlimited, format, { preserveOrder: true });
  }, [format, references, selectedCategories, feedAccess.unlimited, viewFilter, viewSort, detectedProductFit]);
  const loading = !localPreview && (authLoading || referencesQuery.isFetching && !referencesQuery.data);
  const ready = localPreview || referencesQuery.isSuccess;

  function changeFormat(nextFormat: RecreateFormat) {
    setFormat(nextFormat);
    setSelectedCategories([]);
  }

  function openPreview(reference: RecreateReference) {
    setPreviewReference(reference);
    setPreviewOpen(true);
  }

  function toggleCategory(category: string, checked: boolean) {
    setSelectedCategories((current) => checked
      ? current.includes(category) ? current : [...current, category]
      : current.filter((value) => value !== category));
  }

  function selectReference(reference: RecreateReference | null) {
    setSelectedReference(reference);
    if (reference) setGenerationMode(reference.format === "slideshow" ? "images" : "videos");
    const params = new URLSearchParams(window.location.search);
    for (const key of ["refType", "refId", "sourceUrl", "exploreRecreate"]) params.delete(key);
    if (reference && reference.format !== "slideshow") {
      params.set("refType", reference.format);
      params.set("refId", reference.id);
      params.set("sourceUrl", reference.videoUrl ?? "");
      params.set("exploreRecreate", "1");
    }
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }

  return (
    <section className={cn(studio.studio, "flex min-h-[calc(100dvh-4rem)] flex-col bg-background text-foreground lg:h-dvh lg:min-h-0 lg:overflow-hidden")}>
      <header className={cn(studio.header, "flex shrink-0 items-center gap-3 px-4 py-4 sm:px-6 lg:px-8")}>
        <Link href={localPreview ? "/explore?preview=1" : "/explore"} aria-label="Back to Explore" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-card-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Link>
        <div className="min-w-0"><h1 className="text-base font-semibold tracking-tight text-foreground-strong sm:text-lg">Recreate</h1><p className="hidden text-[11px] text-muted sm:block">Find a format. Make it your own.</p></div>
      </header>

      <RecreateSplitPane>
        <RecreateGenerationPanel
          localPreview={localPreview}
          mode={generationMode}
          onModeChange={setGenerationMode}
          onPreview={() => selectedReference && openPreview(selectedReference)}
          onRemove={() => selectReference(null)}
          reference={selectedReference}
        />

        <section aria-label="Reference gallery" className={cn(studio.gallery, "order-first flex min-h-0 min-w-0 flex-1 flex-col lg:order-last")}>
          <div className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2 lg:px-6">
            <div className="flex min-w-0 items-center gap-0.5 rounded-full bg-card-muted/70 p-1" role="tablist" aria-label="Reference formats">
              {RECREATE_FORMATS.map((candidate, index) => (
                <button
                  key={candidate}
                  id={`reference-tab-${candidate}`}
                  type="button"
                  role="tab"
                  aria-selected={candidate === format}
                  aria-controls="reference-gallery"
                  tabIndex={candidate === format ? 0 : -1}
                  onClick={() => changeFormat(candidate)}
                  onKeyDown={(event) => {
                    const next = event.key === "ArrowRight" ? (index + 1) % 3 : event.key === "ArrowLeft" ? (index + 2) % 3 : event.key === "Home" ? 0 : event.key === "End" ? 2 : null;
                    if (next === null) return;
                    event.preventDefault();
                    changeFormat(RECREATE_FORMATS[next]);
                    document.getElementById(`reference-tab-${RECREATE_FORMATS[next]}`)?.focus();
                  }}
                  className={cn(studio.tab, "relative h-9 whitespace-nowrap px-3 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:px-4 sm:text-sm", candidate === format ? "bg-card text-foreground-strong shadow-sm" : "text-muted hover:bg-card/40 hover:text-foreground")}
                >{RECREATE_FORMAT_LABELS[candidate]}</button>
              ))}
            </div>
            <FilterMenu activeCategories={selectedCategories} categories={categories} count={selectedCategories.length} disabled={categories.length === 0} views={format === "hook" ? { sort: viewSort, filter: viewFilter, onSort: setViewSort, onFilter: setViewFilter } : undefined} onClear={() => { setSelectedCategories([]); setViewSort("highest"); setViewFilter("all"); }} onToggle={toggleCategory} />
          </div>

          <div id="reference-gallery" role="tabpanel" aria-labelledby={`reference-tab-${format}`} tabIndex={0} className="max-h-[60dvh] min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus lg:max-h-none lg:p-6">
            {loading ? <ReferenceGridSkeleton /> : null}
            {!localPreview && referencesQuery.isError ? <LoadError onRetry={() => void referencesQuery.refetch()} /> : null}
            {!localPreview && !authLoading && !user ? <p className="py-8 text-sm text-muted">Sign in to browse references.</p> : null}
            {ready && filtered.length === 0 ? <EmptyReferences format={format} hasFilters={selectedCategories.length > 0 || format === "hook" && viewFilter !== "all"} onClear={() => { setSelectedCategories([]); setViewFilter("all"); setViewSort("highest"); }} /> : null}
            {ready && filtered.length > 0 ? <>
              {selectedCategories.length > 0 ? <div className="mb-4 flex justify-end text-[11px]">
                <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedCategories([])}>Clear filters</Button>
              </div> : null}
              <div className={GALLERY_GRID}>
                {filtered.map((reference) => <ReferenceCard key={reference.id} canOpenSource={!localPreview && sourceAccess !== "locked"} paidSourceVerified={feedAccess.unlimited} isSelected={selectedReference?.id === reference.id} onPreview={() => openPreview(reference)} onRecreate={() => selectReference(reference)} reference={reference} />)}
              </div>
            </> : null}
            {ready && !feedAccess.unlimited && (isReferenceFeedLocked(user?.uid, format) || filterReferences(references, format, []).length > FREE_VIDEO_REFERENCE_LIMIT) ? <ReferenceFeedUpgrade {...feedAccess} /> : null}
          </div>
        </section>
      </RecreateSplitPane>

      <ReferencePreviewDialog key={previewReference?.id ?? "empty"} open={previewOpen} reference={previewReference} onOpenChange={setPreviewOpen} canOpenSource={!localPreview && sourceAccess !== "locked"} paidSourceVerified={feedAccess.unlimited} />
    </section>
  );
}

export function ProductFitFocusToggle({
  detected,
  focus,
  hasTargetedItems,
  disabled = false,
  onFocusChange,
}: {
  detected: DetectedProductFit | null;
  focus: ExploreFeedFocus;
  hasTargetedItems: boolean;
  disabled?: boolean;
  onFocusChange: (focus: ExploreFeedFocus) => void;
}) {
  if (!detected || !hasTargetedItems) return null;
  const targetLabel = getForYourAppLabel(detected);
  return (
    <div
      role="group"
      aria-label="Feed relevance"
      data-product-fit-toggle
      className="inline-flex items-center rounded-full border border-border/70 bg-card-muted/70 p-0.5 text-xs"
    >
      <button
        type="button"
        disabled={disabled}
        aria-pressed={focus === "all"}
        onClick={() => onFocusChange("all")}
        className={cn(
          "h-7 rounded-full px-2.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50",
          focus === "all"
            ? "bg-foreground-strong text-background font-semibold shadow-sm"
            : "text-muted hover:text-foreground",
        )}
      >
        All
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={focus === "for_your_app"}
        onClick={() => onFocusChange("for_your_app")}
        className={cn(
          "h-7 rounded-full px-2.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50",
          focus === "for_your_app"
            ? "bg-foreground-strong text-background font-semibold shadow-sm"
            : "text-muted hover:text-foreground",
        )}
      >
        {targetLabel}
      </button>
    </div>
  );
}

export function FilterMenu({ activeCategories, categories, disabled, onClear, onToggle, views, productFit }: {
  activeCategories: readonly string[];
  categories: Array<{ id: string; label: string; count: number }>;
  count: number;
  disabled: boolean;
  onClear: () => void;
  onToggle: (category: string, checked: boolean) => void;
  views?: { sort: ReferenceViewSort; filter: ReferenceViewFilter; onSort: (sort: ReferenceViewSort) => void; onFilter: (filter: ReferenceViewFilter) => void };
  productFit?: { detected: DetectedProductFit | null; focus: ExploreFeedFocus; onFocusChange: (focus: ExploreFeedFocus) => void; hasTargetedItems: boolean };
}) {
  const hasProductFitOption = Boolean(productFit?.detected && productFit.hasTargetedItems);
  return <Popover>
    <PopoverTrigger render={<Button type="button" variant="outline" size="sm" className={cn("px-3", activeCategories.length > 0 && "border-white/80 text-foreground-strong")} disabled={disabled} />}>
      <SlidersHorizontal data-icon="inline-start" aria-hidden="true" /> Filter
    </PopoverTrigger>
    <PopoverContent align="end" className={cn(studio.floating, "max-h-[min(var(--available-height),32rem)] w-64 gap-3 overflow-y-auto overscroll-contain rounded-[24px] border-border/60 p-4")}>
      <PopoverTitle>Filter references</PopoverTitle>
      {hasProductFitOption && productFit ? <div className="space-y-2 border-b border-border pb-3">
        <fieldset>
          <legend className="mb-1 text-xs text-muted">Feed focus</legend>
          {([
            ["all", "All references (best match first)"],
            ["for_your_app", getForYourAppLabel(productFit.detected)],
          ] as const).map(([value, label]) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input type="radio" name="reference-product-fit" value={value} checked={productFit.focus === value} onChange={() => productFit.onFocusChange(value)} />
              {label}
            </label>
          ))}
        </fieldset>
      </div> : null}
      {views ? <div className="space-y-3 border-b border-border pb-3">
        <fieldset><legend className="mb-1 text-xs text-muted">Sort by views</legend>{([["highest", "Highest first"], ["lowest", "Lowest first"]] as const).map(([value, label]) => <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input type="radio" name="reference-view-sort" value={value} checked={views.sort === value} onChange={() => views.onSort(value)} />{label}</label>)}</fieldset>
        <fieldset><legend className="mb-1 text-xs text-muted">View counts</legend>{([["all", "All references"], ["available", "Views available"], ["unavailable", "Views unavailable"]] as const).map(([value, label]) => <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input type="radio" name="reference-view-filter" value={value} checked={views.filter === value} onChange={() => views.onFilter(value)} />{label}</label>)}</fieldset>
      </div> : null}
      <div className="max-h-64 space-y-1 overflow-y-auto overscroll-contain">
        {categories.map((category) => <label key={category.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-control px-2 py-2 text-sm text-foreground hover:bg-card-muted">
          <span className="flex min-w-0 items-center gap-2"><Checkbox checked={activeCategories.includes(category.id)} onCheckedChange={(checked) => onToggle(category.id, checked === true)} /><span className="truncate">{category.label}</span></span>
        </label>)}
      </div>
      {activeCategories.length || views && (views.sort !== "highest" || views.filter !== "all") || hasProductFitOption && productFit?.focus !== "all" ? <Button type="button" variant="link" size="sm" onClick={onClear} className="w-fit">Clear filters</Button> : null}
    </PopoverContent>
  </Popover>;
}

export function ReferenceCard({ isSelected, onPreview, onRecreate, reference, compact = false, hideCaption = false, overlayActions = false, canOpenSource = false, paidSourceVerified = false, hideRecreate = false, guestSignInHref, preloadStartingFrame = true, formatBadge, priority = false }: { isSelected: boolean; onPreview: () => void; onRecreate: () => void; reference: RecreateReference; compact?: boolean; hideCaption?: boolean; showActionLabel?: boolean; overlayActions?: boolean; canOpenSource?: boolean; paidSourceVerified?: boolean; hideRecreate?: boolean; guestSignInHref?: string; preloadStartingFrame?: boolean; formatBadge?: string; priority?: boolean }) {
  const preloadFrame = useStartingFramePreload();
  const warmFrame = () => { if (preloadStartingFrame) preloadFrame(reference); };
  const source = getReferenceSource(reference);
  const overlay = overlayActions && reference.format === "hook";
  const sourceLabel = source ? referenceSourceLabel(source) : "";
  const viewCount = reference.format === "hook" ? referenceViewCount(reference) : undefined;
  const viewLabel = reference.format === "hook" ? viewCount === undefined ? undefined : formatReferenceViews(viewCount) : reference.formattedViews;
  const viewDescription = viewCount === undefined ? `${viewLabel} views` : `${reference.viewsApproximate ? "Approximately " : ""}${viewCount.toLocaleString("en")} source-post views${reference.viewsSource === "user-reported" ? " · User-reported" : ""}${reference.viewsRetrievedAt ? ` · Retrieved ${new Date(reference.viewsRetrievedAt).toLocaleDateString("en", { timeZone: "UTC" })}` : ""}`;
  return <article data-reference-id={reference.id} className="group min-w-0">
    <div className={cn(studio.mediaFrame, "relative overflow-hidden bg-card-muted ring-offset-background hover:shadow-card", isSelected && "ring-2 ring-primary ring-offset-2")}>
      <ReferenceMedia reference={reference} onPreview={onPreview} priority={priority} />
      {formatBadge ? <span data-reference-format-badge data-reference-new={reference.isNew || undefined} className={studio.referenceFormatBadge} title={reference.isNew ? `New · ${formatBadge}` : formatBadge}>{reference.isNew ? <span aria-hidden="true" className={studio.referenceNewDot} /> : null}<span className={studio.referenceFormatBadgeText}>{formatBadge}</span></span> : reference.isNew ? <span data-reference-new className={studio.referenceNewBadge}><span aria-hidden="true" className={studio.referenceNewDot} />New</span> : null}
      {viewLabel ? <span data-reference-views className={studio.referenceViewsBadge} title={viewDescription} aria-label={viewDescription}><EyeIcon className={studio.referenceViewsIcon} /><span>{viewLabel}</span></span> : null}
      {overlay && source ? <ReferenceSourceAction source={source} label={`${sourceLabel}: ${reference.title}`} canOpen={canOpenSource} paidSourceVerified={paidSourceVerified} guestSignInHref={guestSignInHref} overlay /> : null}
      {!hideRecreate ? <button type="button" onPointerEnter={warmFrame} onFocus={warmFrame} onPointerDown={warmFrame} onClick={() => { warmFrame(); onRecreate(); }} aria-label={`Recreate ${reference.title}`} title="Recreate this reference" data-reference-recreate data-reference-recreate-overlay data-selected={isSelected || undefined} className={studio.referenceRecreateButton}>
        <RotateCcw className="size-4" aria-hidden="true" />
        <span>Recreate</span>
      </button> : null}
    </div>
    {compact && !hideCaption && !overlay && (reference.format !== "slideshow" || source || isSelected) ? <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2"><div className="flex min-w-0 flex-wrap items-center gap-1.5">{reference.format !== "slideshow" ? <p className="truncate text-xs font-medium" title={reference.title}>{reference.title}</p> : null}{source ? <ReferenceSourceAction source={source} label={`${sourceLabel}: ${reference.title}`} canOpen={canOpenSource} paidSourceVerified={paidSourceVerified} guestSignInHref={guestSignInHref} showLabel={reference.format === "slideshow"} /> : null}</div>{isSelected ? <span className="shrink-0 text-[10px] font-medium text-foreground-strong">Selected</span> : null}</div> : null}
    {!compact && reference.format === "slideshow" && source ? <div className="mt-2"><ReferenceSourceAction source={source} label={`${sourceLabel}: ${reference.title}`} canOpen={canOpenSource} paidSourceVerified={paidSourceVerified} guestSignInHref={guestSignInHref} showLabel /></div> : null}
  </article>;
}

export function ReferenceSourceAction({ source, label, canOpen, paidSourceVerified = false, overlay = false, showLabel = false, guestSignInHref }: { source: { url: string; platform: "instagram" | "tiktok"; kind?: "post" | "profile" }; label: string; canOpen: boolean; paidSourceVerified?: boolean; overlay?: boolean; showLabel?: boolean; guestSignInHref?: string }) {
  const subscription = useBillingSubscription();
  const effectiveSubscription = {
    data: subscription.data,
    isSuccess: subscription.isSuccess,
    isPending: subscription.isPending,
    isFetching: subscription.isFetching,
    isFetchedAfterMount: subscription.isFetchedAfterMount || paidSourceVerified,
    isError: subscription.isError,
  };
  const isPaidPlan = canOpenReferenceSource(effectiveSubscription);
  const isCheckingAccess =
    !guestSignInHref &&
    canOpen &&
    (isReferenceSourceAccessChecking(effectiveSubscription) || (isPaidPlan && !source.url));
  const sourceAllowed = canOpen && isPaidPlan && Boolean(source.url);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const className = overlay ? cn(studio.referenceSourceOverlay, "absolute bottom-3 left-3 inline-flex size-8 items-center justify-center rounded-lg text-white transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white") : cn("inline-flex shrink-0 items-center justify-center rounded text-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus", showLabel ? "min-h-6 gap-1.5 px-1 text-xs" : "size-6");
  const icon = <SocialPlatformIcon platform={source.platform} className={cn(overlay ? "size-[18px] text-current drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]" : "size-3.5 text-current", source.platform === "tiktok" && "fill-current")} />;
  const content = <>{icon}{showLabel ? <span>{source.kind === "profile" ? "Creator profile" : "Original post"}</span> : null}</>;
  return <>{guestSignInHref ? <Link href={guestSignInHref} title="Sign in to view reference sources" aria-label={`${label} — Sign in`} data-reference-source-overlay={overlay || undefined} className={className}>{content}</Link> : sourceAllowed ? <a href={source.url} target="_blank" rel="noopener noreferrer" title={referenceSourceLabel(source)} aria-label={label} data-reference-source-overlay={overlay || undefined} className={className}>{content}</a>
    : isCheckingAccess ? <button type="button" disabled aria-busy="true" title="Checking source link…" aria-label={`${label} — Checking access`} data-reference-source-overlay={overlay || undefined} className={cn(className, "cursor-wait opacity-70")}>{content}</button>
    : <button type="button" title={source.kind === "profile" ? "Upgrade to Pro to view the creator profile" : "Upgrade to Pro to view the original post"} aria-label={`${label} — Upgrade to Pro`} data-reference-source-overlay={overlay || undefined} className={className} onClick={() => setUpgradeOpen(true)}>{content}</button>}
    {upgradeOpen && !sourceAllowed && !isCheckingAccess ? <Dialog open onOpenChange={setUpgradeOpen}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>Upgrade to Pro</DialogTitle><DialogDescription>View reference sources on Instagram and TikTok with Pro.</DialogDescription></DialogHeader><Button nativeButton={false} render={<Link href="/pricing" />}>Upgrade to Pro</Button></DialogContent></Dialog> : null}
  </>;
}

function EyeIcon({ className }: { className?: string }) {
  return <svg className={className} width="13" height="11" viewBox="0 0 24 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M 2 7 C 5.5 1.5 18.5 1.5 22 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /><circle cx="12" cy="13.5" r="3.6" fill="currentColor" /></svg>;
}

function ReferenceMedia({ reference, onPreview, priority = false }: { reference: RecreateReference; onPreview: () => void; priority?: boolean }) {
  const [useOriginal, setUseOriginal] = useState(false);
  const [interested, setInterested] = useState(false);
  const { url: previewUrl, fallbackUrl } = referencePlayback(reference);
  const preview = useCreatorVideoPreview(useOriginal ? fallbackUrl : previewUrl, interested, 250);
  const videoRef = useCoverPlayback(preview.url ?? null, "button");
  const [failed, setFailed] = useState(false);
  const playable = Boolean(reference.videoUrl);
  const imageThumbSrc = imagePickerThumbnailUrl(reference.posterUrl, 640) ?? reference.posterUrl;

  // A native video poster avoids a separate image that browser visual-search
  // overlays can turn into an external action. The button owns all card clicks.
  return <button type="button" aria-label={`Preview ${reference.title}`} title={`Preview ${reference.title}`} onClick={onPreview} onPointerEnter={event => { if (event.pointerType !== "touch" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) setInterested(true); }} onPointerLeave={() => setInterested(false)} onFocus={() => { if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setInterested(true); }} onBlur={() => setInterested(false)} className={cn("relative block w-full overflow-hidden bg-card-muted text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus", reference.format === "slideshow" ? "aspect-[4/5]" : "aspect-[9/16]")}>
    {playable ? <video ref={videoRef} data-reference-preview-video aria-hidden="true" className="pointer-events-none absolute inset-0 size-full object-cover" muted loop playsInline preload="none" poster={reference.posterUrl} onPlaying={() => setFailed(false)} onError={() => { if (!useOriginal && fallbackUrl && fallbackUrl !== previewUrl) setUseOriginal(true); else setFailed(true); }} /> : <img alt="" draggable={false} src={imageThumbSrc} width={reference.slides[0]?.width ?? 720} height={reference.slides[0]?.height ?? 1280} className="pointer-events-none absolute inset-0 size-full object-cover" loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" onError={() => setFailed(true)} />}
    <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/35 via-transparent to-transparent" />
    {failed || preview.failed ? <span className="absolute inset-0 flex items-center justify-center bg-card-muted/90 px-3 text-center text-xs text-muted">Preview unavailable</span> : preview.loading ? <span role="status" className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-black/60 px-2 py-1 text-xs text-white">Loading preview…</span> : null}
    {reference.format === "slideshow" ? <span className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-1 text-[10px] font-medium text-white backdrop-blur-sm"><Layers3 className="size-3" aria-hidden="true" />{reference.slides.length}</span> : null}
  </button>;
}

export function ReferencePreviewDialog({ initialSlide = 0, onOpenChange, open, reference, canOpenSource = false, paidSourceVerified = false, guestSignInHref }: { initialSlide?: number; onOpenChange: (open: boolean) => void; open: boolean; reference: RecreateReference | null; canOpenSource?: boolean; paidSourceVerified?: boolean; guestSignInHref?: string }) {
  const [activeSlide, setActiveSlide] = useState(() => Math.max(0, Math.min(initialSlide, (reference?.slides.length ?? 1) - 1)));
  const slideshowReference = reference?.format === "slideshow" ? reference : null;
  const activeSlideData = slideshowReference?.slides[activeSlide] ?? null;
  const source = slideshowReference ? getReferenceSource(slideshowReference) : null;

  return <Dialog open={open} onOpenChange={onOpenChange} onOpenChangeComplete={(isOpen) => { if (!isOpen) setActiveSlide(0); }}>
    <DialogContent className={cn(studio.dialog, "max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-[28px] border-border/60 p-0 sm:max-w-[850px]")} overlayClassName={cn(studio.overlay, "bg-overlay/88")}>
      {reference ? <>
        <DialogHeader className="p-4 pr-12 sm:px-5"><div className="flex flex-wrap items-center justify-between gap-2"><DialogTitle>{slideshowReference ? "Slideshow preview" : "Video preview"}</DialogTitle>{source ? <ReferenceSourceAction source={source} label={`${referenceSourceLabel(source)}: ${reference.title}`} canOpen={canOpenSource} paidSourceVerified={paidSourceVerified} guestSignInHref={guestSignInHref} showLabel /> : null}</div><DialogDescription className="sr-only">{slideshowReference ? "Browse the complete slideshow using Previous, Next or the thumbnails." : "Watch the reference using the video controls."}</DialogDescription></DialogHeader>
        <div className="min-h-0 overflow-y-auto bg-card-muted/45 p-4 sm:p-5">
          {slideshowReference && activeSlideData ? <div className="mx-auto max-w-[520px]"><img src={activeSlideData.url} width={activeSlideData.width} height={activeSlideData.height} alt={`${slideshowReference.title}, slide ${activeSlide + 1}`} className="mx-auto h-auto max-h-[62dvh] w-auto max-w-full rounded-2xl object-contain shadow-card" />
            <div className="mt-3 flex items-center justify-between gap-2"><Button type="button" variant="outline" size="sm" className="rounded-full" disabled={activeSlide === 0} onClick={() => setActiveSlide((current) => current - 1)}><ArrowLeft data-icon="inline-start" aria-hidden="true" /> Previous</Button><span aria-live="polite" className="text-[11px] font-medium tabular-nums text-muted">{activeSlide + 1} / {slideshowReference.slides.length}</span><Button type="button" variant="outline" size="sm" className="rounded-full" disabled={activeSlide === slideshowReference.slides.length - 1} onClick={() => setActiveSlide((current) => current + 1)}>Next <ArrowRight data-icon="inline-end" aria-hidden="true" /></Button></div>
            <div className="mt-4 flex gap-2 overflow-x-auto pb-1">{slideshowReference.slides.map((slide, index) => <button key={slide.id} type="button" onClick={() => setActiveSlide(index)} aria-label={`View slide ${index + 1}`} aria-current={activeSlide === index ? "step" : undefined} className={cn("w-11 shrink-0 overflow-hidden rounded-xl border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus", activeSlide === index ? "border-white ring-1 ring-white/40" : "border-border")}><img alt="" src={imagePickerThumbnailUrl(slide.url, 256) ?? slide.url} width={slide.width} height={slide.height} className="aspect-[4/5] w-full object-contain" loading="lazy" /></button>)}</div>
          </div> : <ReferenceVideoPlayer key={reference.id} title={reference.title} poster={reference.posterUrl} {...referencePlayback(reference)} />}
        </div>
      </> : null}
    </DialogContent>
  </Dialog>;
}

export function ReferenceGridSkeleton() {
  return <div className={GALLERY_GRID} aria-busy="true" aria-label="Loading references">{Array.from({ length: 10 }, (_, index) => <div key={index} className="overflow-hidden rounded-[20px] bg-card"><Skeleton className="aspect-[9/16] w-full rounded-none motion-reduce:animate-none" /></div>)}</div>;
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  return <div className="flex min-h-75 flex-col items-center justify-center rounded-[24px] bg-card-muted/45 px-6 text-center"><p className="text-sm font-semibold text-foreground-strong">References could not load</p><p className="mt-2 max-w-sm text-sm leading-6 text-muted">Your saved projects remain unchanged. Try loading the catalogue again.</p><Button type="button" variant="outline" className="mt-5" onClick={onRetry}><RefreshCw data-icon="inline-start" aria-hidden="true" /> Try again</Button></div>;
}

export function EmptyReferences({ format, hasFilters, onClear }: { format: RecreateFormat; hasFilters: boolean; onClear: () => void }) {
  return <div className="flex min-h-75 flex-col items-center justify-center rounded-[24px] bg-card-muted/45 px-6 text-center"><Filter className="size-5 text-muted-subtle" aria-hidden="true" /><p className="mt-3 text-sm font-semibold text-foreground-strong">{hasFilters ? <>No {RECREATE_FORMAT_LABELS[format].toLowerCase()} match this filter</> : <>No {RECREATE_FORMAT_LABELS[format].toLowerCase()} yet</>}</p>{hasFilters ? <Button type="button" variant="outline" className="mt-5" onClick={onClear}>Clear filters</Button> : <p className="mt-2 text-sm leading-6 text-muted">This format will appear here when its references are ready.</p>}</div>;
}
