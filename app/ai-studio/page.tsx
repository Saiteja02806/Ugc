import type { Metadata } from "next";
import { Suspense } from "react";

import { AIStudioWorkspace } from "@/components/generation/ai-studio-workspace";
import { WorkspaceContentLoading } from "@/components/layout/workspace-content-loading";

export const metadata: Metadata = {
  title: "AI Studio",
  description:
    "Configure images and short-form videos in one focused workspace.",
};

export default function AIStudioPage() {
  return (
    <Suspense fallback={<WorkspaceContentLoading label="Opening AI Studio" />}>
      <AIStudioWorkspace />
    </Suspense>
  );
}
