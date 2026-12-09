"use client";

import { Upload } from "lucide-react";
import { EXPLORE_WORKFLOWS } from "@/lib/explore/workflows";

const CUTOUT_COVER = EXPLORE_WORKFLOWS.find(workflow => workflow.id === "cutout-explainer");
const CUTOUT_STEPS = [
  { title: "Pick a presenter", body: "Choose one of the Vidmake creators or upload your own photo." },
  { title: "Add your app demo", body: "Upload a screen recording or slides of your app." },
  { title: "Write the script", body: "Type what the presenter says, or let AI write it for you." },
] as const;

/** UGC-UI-20261209-EXPLORE-WIDE-UI-AUDIT: shown when the Cutout reference list is empty. */
export function CutoutEmptyState({ onStart }: { onStart?: () => void }) {
  return <div role="status" data-cutout-empty-state className="mx-auto flex w-full max-w-[440px] flex-col gap-5 py-6">
    {CUTOUT_COVER?.coverVideo ? <video
      src={CUTOUT_COVER.coverVideo}
      poster={CUTOUT_COVER.coverPoster ?? undefined}
      muted
      loop
      playsInline
      preload="metadata"
      aria-label="Example Cutout explainer: a presenter talking over an app demo"
      ref={video => {
        if (!video) return;
        if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
        void video.play().catch(() => undefined);
      }}
      className="aspect-video w-full rounded-xl border border-border/70 bg-black/40 object-cover"
    /> : null}
    <div className="space-y-1.5">
      <h3 className="text-base font-semibold text-foreground-strong">How Cutout works</h3>
      <p className="text-sm leading-5 text-muted">A talking presenter appears over your app demo, so viewers see the person and the product at the same time.</p>
    </div>
    <ol className="space-y-3">
      {CUTOUT_STEPS.map((step, index) => <li key={step.title} className="flex gap-3">
        <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border/80 bg-card-muted text-xs font-semibold text-foreground-strong">{index + 1}</span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground-strong">{step.title}</p>
          <p className="text-xs leading-5 text-muted">{step.body}</p>
        </div>
      </li>)}
    </ol>
    {onStart ? <button type="button" data-cutout-empty-start onClick={onStart} className="inline-flex h-11 w-fit items-center gap-2 rounded-[10px] border border-border/80 bg-card px-4 text-sm font-medium text-foreground-strong transition-colors hover:bg-card-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
      <Upload className="size-4" aria-hidden="true" />
      Upload your app demo
    </button> : null}
    <p className="text-xs text-muted">Example Cutout videos to recreate are coming soon.</p>
  </div>;
}
