"use client";

import { useSearchParams } from "next/navigation";
import { HookWorkflowPreview } from "@/components/explore/hook-workflow-preview";
import { WorkflowDraftEntryBoundary } from "@/components/explore/workflow-draft-entry";

/** Keep the preview guard while allowing the route shell to be prerendered. */
export function HookWorkflowEntry({ generationEnabled, demoFramingEnabled, startingFrameEnabled = false, workflowVariant = "talking_head" }: {
  generationEnabled: boolean; demoFramingEnabled: boolean; startingFrameEnabled?: boolean; workflowVariant?: "talking_head" | "cutout";
}) {
  const searchParams = useSearchParams();
  const connected = generationEnabled && searchParams.get("preview") !== "1";
  const scope = workflowVariant === "cutout" ? "cutout" : "hook";
  return connected ? <WorkflowDraftEntryBoundary scope={scope}>{entry => <HookWorkflowPreview key={entry.id} workflowVariant={workflowVariant} generationEnabled demoFramingEnabled={demoFramingEnabled} startingFrameEnabled={startingFrameEnabled} draftEntry={entry} />}</WorkflowDraftEntryBoundary>
    : <HookWorkflowPreview workflowVariant={workflowVariant} generationEnabled={false} demoFramingEnabled={demoFramingEnabled} />;
}
