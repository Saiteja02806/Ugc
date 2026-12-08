import type { AppSidebarActiveKey } from "@/components/layout/app-sidebar";

export type WorkspaceAccessRequirement =
  | "authentication"
  | "none"
  | "profile";

export type WorkspaceRouteConfig = {
  access: WorkspaceAccessRequirement;
  activeKey: AppSidebarActiveKey;
  defaultSidebarCollapsed: boolean;
};

type WorkspaceRouteDefinition = Omit<
  WorkspaceRouteConfig,
  "defaultSidebarCollapsed"
> & {
  prefix: string;
};

const workspaceRoutes: ReadonlyArray<WorkspaceRouteDefinition> = [
  { prefix: "/dashboard/billing", activeKey: "trending", access: "authentication" },
  { prefix: "/dashboard", activeKey: "trending", access: "profile" },
  { prefix: "/explore", activeKey: "explore", access: "profile" },
  { prefix: "/audio-generation", activeKey: "audio-generation", access: "authentication" },
  { prefix: "/ai-studio", activeKey: "ai-studio", access: "profile" },
  { prefix: "/analytics", activeKey: "analytics", access: "profile" },
  { prefix: "/viral", activeKey: "explore", access: "profile" },
  { prefix: "/library", activeKey: "library", access: "profile" },
  { prefix: "/scheduling", activeKey: "scheduling", access: "profile" },
  { prefix: "/settings", activeKey: "settings", access: "profile" },
  { prefix: "/updates", activeKey: "updates", access: "profile" },
  { prefix: "/avatars", activeKey: "avatars", access: "none" },
];

export function getWorkspaceRouteConfig(
  pathname: string,
): WorkspaceRouteConfig | null {
  // The root address "/e.g. "/", with the trailing slash stripped, is the
  // empty string and never collides with a named marketing page.
  const normalized = pathname === "/" ? "/" : pathname.replace(/\/$/, "");
  // The production proxy serves Explore at the public root while the address
  // stays "/", so the app shell must mount exactly like "/explore".
  if (normalized === "/" || normalized === "/explore") {
    return {
      access: "none",
      activeKey: "explore",
      defaultSidebarCollapsed: false,
    };
  }

  const route = workspaceRoutes.find(({ prefix }) =>
    matchesRoutePrefix(pathname, prefix),
  );

  if (!route) {
    return null;
  }

  return {
    access: route.access,
    activeKey: route.activeKey,
    defaultSidebarCollapsed: shouldDefaultSidebarToCollapsed(pathname),
  };
}

function matchesRoutePrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isFocusedVideoWorkflowRoute(pathname: string) {
  return ["/explore/hook-video", "/explore/wall-of-text", "/explore/create-hook", "/explore/cutout", "/explore/slideshows", "/explore/build-character"].includes(pathname.replace(/\/$/, ""));
}

function shouldDefaultSidebarToCollapsed(pathname: string) {
  return (
    pathname === "/settings" ||
    pathname.startsWith("/settings/") ||
    /^\/avatars\/media\/[^/]+\/edit$/.test(pathname) ||
    /^\/library\/demos\/[^/]+\/edit$/.test(pathname)
  );
}
