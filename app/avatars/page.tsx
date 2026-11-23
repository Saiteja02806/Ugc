import type { Metadata } from "next";
import { Suspense } from "react";

import { AvatarsWorkspace } from "@/components/avatars/avatars-workspace";
import { WorkspaceContentLoading } from "@/components/layout/workspace-content-loading";

export const metadata: Metadata = {
  title: "Creative Assets",
  description: "Manage reusable videos and images for Instagram content.",
};

export default function AvatarsPage() {
  return (
    <Suspense fallback={<WorkspaceContentLoading label="Opening Creative Assets" />}>
      <AvatarsWorkspace />
    </Suspense>
  );
}
