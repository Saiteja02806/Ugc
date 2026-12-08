import type { ReactNode } from "react";
import { WorkflowNavigationProvider } from "@/components/layout/workflow-navigation";
import { WorkspaceNavigationFeedback } from "@/components/layout/workspace-navigation-feedback";

import {
  AppSidebar,
  type AppSidebarActiveKey,
} from "@/components/layout/app-sidebar";
import { ProductUpdatesCorner } from "@/components/updates/product-updates-corner";

export function AppShell({
  activeKey,
  children,
  defaultSidebarCollapsed = false,
  focusNavigation = false,
  guestWorkflow = false,
}: {
  activeKey: AppSidebarActiveKey;
  children: ReactNode;
  defaultSidebarCollapsed?: boolean;
  focusNavigation?: boolean;
  guestWorkflow?: boolean;
}) {
  return (
    <WorkspaceNavigationFeedback><WorkflowNavigationProvider enabled={focusNavigation}><main className="app-canvas instagram-theme flex min-h-dvh flex-col overflow-x-clip bg-background text-foreground md:flex-row">
      <AppSidebar
        activeKey={activeKey}
        guestWorkflow={guestWorkflow}
        defaultCollapsed={defaultSidebarCollapsed}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      <ProductUpdatesCorner />
    </main></WorkflowNavigationProvider></WorkspaceNavigationFeedback>
  );
}
