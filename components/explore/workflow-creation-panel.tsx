"use client";

import { type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { WorkflowGenerationView } from "@/components/explore/workflow-generation-boundary";
import creation from "@/components/explore/workflow-creation.module.css";
import type { WorkflowAction } from "@/components/explore/use-workflow-finishing";
import sections from "@/components/explore/workflow-section-layout.module.css";
import { cn } from "@/lib/utils";
import { WorkflowFeedback } from "./workflow-feedback";

export type WorkflowCreateAction = { disabled: boolean; busy: boolean; message: string; onAction: () => void };

export type WorkflowSection = "create" | "edit" | "schedule";

/** Panels stay mounted across sections so references, settings and drafts survive. */
export function WorkflowCreationPanel({ kind, section, children, generation, create, edit, schedule, heading, navigation, actionContent, editFooter, generateActionLabel }: { kind: "hook" | "phone"; section: WorkflowSection; children: ReactNode; generation?: WorkflowGenerationView; create?: WorkflowCreateAction; edit?: WorkflowAction; schedule?: WorkflowAction; heading?: ReactNode; navigation?: ReactNode; actionContent?: ReactNode; editFooter?: ReactNode; generateActionLabel?: string }) {
  const createAction = section === "create" ? create : undefined;
  const action = section === "edit" ? edit : section === "schedule" ? schedule : undefined;
  const preparing = Boolean(action?.busy || action?.processing);
  const editToolbar = section === "edit" && Boolean(actionContent);
  const resolvedGenerateLabel = generateActionLabel ?? (kind === "hook" ? "Generate talking-head video" : "Generate phone video");
  const hasVisibleFeedback = Boolean(
    action?.error ||
      (action?.recoveryAvailable && !action.error) ||
      (!createAction && generation?.error && section === "create"),
  );
  const showUpgradeCta = Boolean(
    section === "create" &&
      !createAction &&
      generation &&
      !generation.busy &&
      !generation.error &&
      generation.insufficientCredits,
  );
  const generateHint =
    section === "create" && !createAction && generation && !generation.busy && generation.disabled && !generation.error
      ? generation.insufficientCredits && generation.draftError
        ? `${generation.draftError} ${generation.message}`
        : generation.message
      : null;
  const readyCreditsLabel =
    section === "create" &&
    !createAction &&
    generation &&
    !generation.busy &&
    !generation.disabled &&
    typeof generation.requiredCredits === "number" &&
    generation.requiredCredits > 0
      ? `Generate video · ${generation.requiredCredits} cr`
      : null;
  return <section aria-label="Creation controls" data-section={section} className={cn(creation.controls, sections.controls)}>
    {navigation}
    {heading}
    {editToolbar ? <div data-workflow-edit-actions className={sections.editToolbar}>{actionContent}</div> : null}
    <div data-workflow-section-content className={creation.controlContent} role="region" aria-label="Workflow section settings">
      {!editToolbar && !actionContent ? <WorkflowFeedback id={`${kind}-preview-limits`} className={!hasVisibleFeedback ? "sr-only" : undefined}>
        <p role="status" className="sr-only">{createAction ? createAction.message : action ? action.message : generation ? generation.message : <>Local preview · not saved or connected.<span className="sr-only"> Generation, music, subtitles and scheduling are not connected. Video rendering is also not connected.</span></>}</p>
        {action?.error ? <div className="space-y-1"><p role="alert" className="sr-only">{action.error}</p><Button type="button" variant="ghost" disabled={action.busy} onClick={action.refresh}>Refresh status</Button></div> : null}
        {action?.recoveryAvailable && !action.error ? <><p role="alert" className="sr-only">An earlier request needs confirmation. Check its saved result before trying again.</p><Button type="button" variant="ghost" disabled={action.busy} onClick={action.refresh}>Check saved requests</Button></> : null}
        {!createAction && generation?.error && section === "create" ? <div className="space-y-1"><p role="alert" className="text-xs leading-4 text-destructive">{generation.error}</p><Button type="button" variant="ghost" className="h-7 px-2 text-xs" onClick={generation.refreshStatus}>Refresh status</Button></div> : null}
      </WorkflowFeedback> : null}
      {children}
    </div>
    {!editToolbar ? <footer data-workflow-action className={creation.actionFooter}>
      {section === "edit" && editFooter ? editFooter : actionContent ?? <>
      {generateHint ? (
        <p data-workflow-generate-hint className="col-span-full !mb-1.5 text-[11px] leading-4 text-muted">
          {generateHint}
        </p>
      ) : null}
      {createAction ? <Button type="button" disabled={createAction.disabled} aria-busy={createAction.busy} onClick={createAction.onAction} aria-describedby={`${kind}-preview-limits`} className={creation.primaryAction}>{createAction.busy ? "Uploading video…" : kind === "hook" ? "Continue" : "Continue to edit"}</Button>
      : showUpgradeCta ? <a href="/pricing" data-workflow-upgrade-cta aria-describedby={`${kind}-preview-limits`} className={cn(creation.primaryAction, "col-span-full inline-flex items-center justify-center rounded-xl bg-foreground text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-focus")}>Upgrade to generate</a>
      : section === "create" && generation ? <Button type="button" disabled={generation.disabled} aria-busy={generation.busy} aria-label={resolvedGenerateLabel} aria-describedby={`${kind}-preview-limits`} className={creation.primaryAction} onClick={generation.onGenerate}>{generation.busy ? "Generating video…" : readyCreditsLabel ?? "Generate video"}</Button>
      : section === "create" ? <Button type="button" disabled aria-label={kind === "hook" ? "Generate talking-head video" : "Generate phone video"} aria-describedby={`${kind}-preview-limits`} title="No generation, upload or credits are used in this layout preview" className={creation.primaryAction}>
        Generate video
      </Button> : <Button type="button" disabled={!action || action.disabled} aria-busy={preparing} onClick={action?.onAction} title={!action ? section === "schedule" ? "Scheduling is not connected in this layout preview" : "Editing is not connected in this layout preview" : undefined} aria-describedby={`${kind}-preview-limits`} className={creation.primaryAction}>{preparing ? section === "edit" ? "Preparing video…" : "Preparing schedule…" : section === "edit" ? "Prepare final video" : "Schedule post"}</Button>}
      </>}
    </footer> : null}
  </section>;
}
