import type { Metadata } from "next";
import { Suspense } from "react";
import { HookWorkflowEntry } from "@/components/explore/hook-workflow-entry";
import { WorkspaceContentLoading } from "@/components/layout/workspace-content-loading";

export const metadata: Metadata = {
  title: "Cutout explainer",
  description: "Put a talking cutout presenter over your mobile app screen recording.",
  robots: { index: false, follow: false },
};

export default function CutoutExplainerPage() {
  return (
    <Suspense fallback={<WorkspaceContentLoading label="Opening Cutout explainer" />}>
      <HookWorkflowEntry
        workflowVariant="cutout"
        generationEnabled={process.env.EXPLORE_GENERATION_ENABLED === "true"}
        startingFrameEnabled={false}
        demoFramingEnabled={process.env.EXPLORE_DEMO_FRAMING_ENABLED === "true"}
      />
    </Suspense>
  );
}
