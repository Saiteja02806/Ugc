"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { ReferenceCard, ReferencePreviewDialog, ReferenceGridSkeleton, LoadError, FilterMenu } from "./recreate-workspace";
import { filterReferences, referenceCategories, type RecreateReference } from "@/lib/explore/recreate-types";
import { filterReferenceViews, sortReferenceViews, type ReferenceViewSort, type ReferenceViewFilter } from "@/lib/explore/video-reference-feed";
import { PUBLIC_GUEST_REFERENCE_LIMIT, PUBLIC_REFERENCE_LIMIT, type PublicReferenceWorkflow } from "@/lib/explore/public-reference-preview";
import { getTalkingHeadReferenceFormatBadge } from "@/lib/explore/workflow-recipes";
import { withReadDeadline } from "@/lib/http/read-deadline";
import { cn } from "@/lib/utils";
import creation from "./workflow-creation.module.css";
import gate from "./reference-feed-upgrade.module.css";
import styles from "./talking-head-references.module.css";
import studio from "./workflow-studio.module.css";
import { PublicCreateSection, PublicEditSection, PublicScheduleSection } from "./public-workflow-sections";
import { ExploreStudioShell, WorkflowStepCard } from "./explore-studio-shell";
import { ExploreLibraryRail } from "./explore-library-rail";

const titles: Record<PublicReferenceWorkflow, string> = { hook: "Hook video", talking_head: "Talking Head + Demo", wall_text: "Text on screen", slideshow: "Slideshows" };
export async function fetchPublicReferencePreview(workflow: PublicReferenceWorkflow, signal: AbortSignal): Promise<RecreateReference[]> {
  return withReadDeadline(async readSignal => {
    const response = await fetch(`/api/explore/public-reference-preview?workflow=${workflow}`, { signal: readSignal, cache: "no-store" });
    const body = await response.json();
    if (!response.ok || !body.ok || !Array.isArray(body.items)) throw new Error("Could not load public references.");
    return body.items.slice(0, PUBLIC_REFERENCE_LIMIT);
  }, signal);
}

/** Guests never mount private draft, generation, creator-account or billing workspaces. */
export function PublicReferenceGallery({ workflow }: { workflow: PublicReferenceWorkflow }) {
  const references = useQuery({ queryKey: ["public-reference-preview", workflow], queryFn: ({ signal }) => fetchPublicReferencePreview(workflow, signal), staleTime: 60_000 });
  const [preview, setPreview] = useState<RecreateReference | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [sort, setSort] = useState<ReferenceViewSort>("highest");
  const [filter, setFilter] = useState<ReferenceViewFilter>("all");
  const [gridNode, setGridNode] = useState<HTMLDivElement | null>(null);
  const [activeStep, setActiveStep] = useState<string>("step-create");
  // The taste is one line of the gallery: however many cards the current viewport fits.
  const [perLine, setPerLine] = useState(PUBLIC_GUEST_REFERENCE_LIMIT);
  useEffect(() => {
    const node = gridNode;
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const tracks = getComputedStyle(node).gridTemplateColumns.split(" ").filter(Boolean).length;
      if (tracks) setPerLine(tracks);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [gridNode]);
  const format = workflow === "talking_head" ? "hook" : workflow;
  const items = references.data ?? [];
  const selected = filterReferences(items, format, categories);
  // Guests see a small taste of the library; the fetch keeps ten so category filters still have depth.
  const visible = (format === "hook" ? sortReferenceViews(filterReferenceViews(selected, filter), sort) : selected).slice(0, Math.max(1, perLine));
  const clear = () => { setCategories([]); setSort("highest"); setFilter("all"); };
  const gallery = <section className={styles.gallery} aria-label={`${titles[workflow]} references`}>
    <div className="flex items-center justify-end gap-4"><p className="mr-auto text-sm text-muted">Browse references and preview the content.</p>
      <FilterMenu activeCategories={categories} categories={referenceCategories(items, format)} count={visible.length} disabled={references.isPending || references.isError} onToggle={(category, checked) => setCategories(current => checked ? [...current, category] : current.filter(value => value !== category))} onClear={clear} views={format === "hook" ? { sort, filter, onSort: setSort, onFilter: setFilter } : undefined} />
    </div>
    {references.isPending ? <ReferenceGridSkeleton /> : references.isError ? <LoadError onRetry={() => { void references.refetch(); }} /> : visible.length ? <div ref={setGridNode} className={styles.grid}>{visible.map(item => <div key={item.id} className={styles.card}>
      <ReferenceCard reference={item} compact hideCaption overlayActions formatBadge={workflow === "talking_head" ? getTalkingHeadReferenceFormatBadge(item.workflowRecipe, item.silentDemo) : undefined} hideRecreate guestSignInHref="/sign-in" isSelected={false} onPreview={() => setPreview(item)} onRecreate={() => undefined} />
      <Link href="/sign-in" className={studio.referenceRecreateButton} data-reference-recreate data-reference-recreate-overlay aria-label={`Sign in to recreate ${item.title}`}><RotateCcw aria-hidden="true" /><span>Recreate</span></Link>
    </div>)}</div> : <div role="status"><p>No references match these filters.</p><button type="button" className="mt-2 underline" onClick={clear}>Clear filters</button></div>}
    {!references.isPending && !references.isError && items.length > perLine ? <section data-reference-feed-sign-in className={styles.guestGate} aria-label="More references">
      {items.slice(perLine, perLine * 2).map(item => <div key={item.id} className={styles.guestGateCard} aria-hidden="true">
        {/* Posters come from the public preview API; next/image would add no optimization for one-off lazy thumbnails. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.posterUrl} alt="" loading="lazy" />
      </div>)}
      <div className={styles.guestGateOverlay}>
        <p>Want more references?</p>
        <Link href="/sign-in" className={gate.action}>Sign in</Link>
      </div>
    </section> : null}
    <ReferencePreviewDialog key={preview?.id ?? "empty"} open={Boolean(preview)} reference={preview} onOpenChange={open => { if (!open) setPreview(null); }} guestSignInHref="/sign-in" />
  </section>;
  // Step 2 uses the same label as the signed-in studio for each workflow.
  const editLabel = workflow === "hook" ? "Demo & Edit" : workflow === "talking_head" ? "Demo" : "Edit";
  const steps = [
    { id: "step-create", number: 1, label: "Compose" },
    { id: "step-edit", number: 2, label: editLabel },
  ] as const;
  const footers = {
    create: <Link href="/sign-in" className={cn(creation.primaryAction, creation.blueGenerate, styles.guestFooterAction)}>{workflow === "slideshow" ? "Sign in to generate images" : "Sign in to generate video"}</Link>,
    edit: workflow === "talking_head"
      ? <button type="button" disabled className={cn(creation.primaryAction, styles.guestPrimary)}>Sign in to save your video</button>
      : <Link href="/sign-in" className={cn(creation.primaryAction, styles.guestPrimary)}>{workflow === "slideshow" ? "Sign in to add slides" : workflow === "wall_text" ? "Sign in to choose a video" : "Sign in to save your video"}</Link>,
    schedule: <Link href="/sign-in" className={cn(creation.primaryAction, styles.guestPrimary)}>Sign in to schedule</Link>,
  };
  const sections = [
    { id: "step-create", key: "create", number: 1, title: "Compose", body: <PublicCreateSection workflow={workflow} />, footer: footers.create },
    { id: "step-edit", key: "edit", number: 2, title: editLabel, body: <PublicEditSection workflow={workflow} />, footer: footers.edit },
    { id: "step-schedule", key: "schedule", number: 3, title: "Schedule", body: <PublicScheduleSection workflow={workflow} />, footer: footers.schedule },
  ] as const;

  // Same studio frame as signed-in users (UGC-UI-20261209-EXPLORE-WIDE-UI-AUDIT). The shell is
  // presentational only; every section below is still a guest-safe public section.
  return <ExploreStudioShell
    activeFormat={workflow}
    pageTitle={titles[workflow]}
    steps={steps}
    activeStepId={activeStep}
    onJumpToStep={setActiveStep}
    library={<ExploreLibraryRail ownerId={null} viralContent={gallery} viralLabel="Viral library" hidePhotosTab hideVideosTab hideAudioTab />}
    libraryLabel="Viral library"
    activeDrawerSection="viral"
    hasLibraryDrawer={false}
    scheduleSidebarOpen={activeStep === "step-schedule"}
    onToggleScheduleSidebar={() => setActiveStep(current => current === "step-schedule" ? "step-create" : "step-schedule")}
    data-workspace-root="guest"
  >
    <div role="region" aria-label={`${titles[workflow]} workflow`} data-guest-workflow data-workflow-steps-stack className="flex min-w-0 flex-col gap-3.5">
      {sections.map(section => section.key === "create"
        // Compose keeps the shell's pinned footer, like the signed-in Generate button.
        ? <WorkflowStepCard key={section.key} id={section.id} stepNumber={section.number} title={section.title} open={activeStep === section.id} active={activeStep === section.id} onOpenChange={() => undefined} footer={section.footer}>
          <div data-guest-section={section.key} className={styles.guestPanel}>{section.body}</div>
        </WorkflowStepCard>
        // Edit/Demo and Schedule are sidebar-sized guest forms: keep them in one readable card.
        : <WorkflowStepCard key={section.key} id={section.id} stepNumber={section.number} title={section.title} open={activeStep === section.id} active={activeStep === section.id} onOpenChange={() => undefined}>
          <div data-guest-section={section.key} className={cn(styles.guestPanel, styles.guestStepCard)}>
            {section.body}
            <footer className={styles.guestStepFooter}>{section.footer}</footer>
          </div>
        </WorkflowStepCard>)}
    </div>
  </ExploreStudioShell>;
}
