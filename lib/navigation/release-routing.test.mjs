import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { createRequire } from "node:module";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({ resolve(specifier, context, nextResolve) {
  return nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context);
} });

// Next initializes this runtime global itself; reproduce it in the isolated test.
globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const { NextRequest } = await import("next/server");
const { proxy, config } = await import("../../proxy.ts");
const { getWorkspaceRouteConfig, isFocusedVideoWorkflowRoute } = await import("./workspace-route.ts");
// The installed 16.3.7 helper still exposes its legacy Middleware name.
const { unstable_doesMiddlewareMatch: doesProxyMatch } = createRequire(import.meta.url)(
  "next/dist/experimental/testing/server/middleware-testing-utils.js",
);

function route(pathname, { hostname = "www.vidmake.io", environment = "production", mcpOnly = false } = {}) {
  const original = { node: process.env.NODE_ENV, mcp: process.env.MCP_ONLY_DEPLOYMENT };
  try {
    process.env.NODE_ENV = environment;
    process.env.MCP_ONLY_DEPLOYMENT = String(mcpOnly);
    return proxy(new NextRequest(`https://${hostname}${pathname}`));
  } finally {
    for (const [key, value] of [["NODE_ENV", original.node], ["MCP_ONLY_DEPLOYMENT", original.mcp]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("Explore and Audio reach their authenticated pages in production, without being indexed", () => {
  for (const path of ["/explore", "/explore/create-hook", "/explore/creator-phone", "/audio-generation"]) {
    assert.equal(doesProxyMatch({ config, nextConfig: {}, url: path }), true, path);
    const response = route(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("x-middleware-next"), "1", path);
    assert.equal(response.headers.get("x-robots-tag"), "noindex", path);
  }
  // The exact Explore home mounts the shell with open access; deeper routes
  // stay behind the profile gate. "/audio-generation" keeps its own gate.
  for (const path of ["/explore/create-hook", "/explore/creator-phone"]) {
    assert.equal(getWorkspaceRouteConfig(path).access, "profile", path);
  }
  assert.equal(getWorkspaceRouteConfig("/audio-generation").access, "authentication", "/audio-generation");
  assert.deepEqual(getWorkspaceRouteConfig("/"), getWorkspaceRouteConfig("/explore"));
});

test("/dashboard immediately redirects to /explore at the proxy layer while keeping /dashboard/billing intact", () => {
  for (const path of ["/dashboard", "/dashboard/"]) {
    const response = route(path);
    assert.equal(response.status, 307, path);
    assert.equal(response.headers.get("location"), "https://www.vidmake.io/explore", path);
    assert.equal(response.headers.get("x-robots-tag"), "noindex", path);
  }
  const billing = route("/dashboard/billing");
  assert.equal(billing.status, 200);
  assert.equal(billing.headers.get("x-middleware-next"), "1");
});

test("every Explore creation workflow shares focused navigation without changing route access", () => {
  for (const path of ["/explore/hook-video", "/explore/wall-of-text", "/explore/create-hook", "/explore/slideshows"]) {
    assert.equal(isFocusedVideoWorkflowRoute(path), true);
    assert.equal(isFocusedVideoWorkflowRoute(`${path}/`), true);
    assert.equal(getWorkspaceRouteConfig(path).access, "profile");
  }
  for (const path of ["/explore", "/explore/slideshows-other", "/library", "/scheduling"]) assert.equal(isFocusedVideoWorkflowRoute(path), false);
});

test("main's MCP-only deployment boundary remains enforced at the actual proxy", () => {
  for (const path of ["/explore", "/audio-generation", "/api/jobs", "/", "/pricing"]) {
    assert.equal(route(path, { hostname: "mcp.getugcpilot.com" }).status, 404, path);
    assert.equal(route(path, { hostname: "preview.vercel.app", mcpOnly: true }).status, 404, path);
  }
  for (const path of ["/mcp/health", "/oauth/token", "/.well-known/oauth-authorization-server"]) {
    assert.equal(route(path).status, 404, path);
    assert.equal(route(path, { hostname: "mcp.getugcpilot.com" }).status, 200, path);
    assert.equal(route(path, { hostname: "localhost", environment: "development" }).status, 200, path);
  }
  const websiteMcp = route("/mcp");
  assert.equal(websiteMcp.status, 200);
  assert.match(websiteMcp.headers.get("x-middleware-rewrite") ?? "", /\/mcp-server$/);
  assert.equal(route("/mcp", { hostname: "mcp.getugcpilot.com" }).status, 200);
  assert.equal(route("/mcp", { hostname: "mcp.getugcpilot.com" }).headers.get("x-middleware-rewrite"), null);
  assert.equal(route("/mcp", { hostname: "localhost", environment: "development" }).status, 200);
  for (const path of ["/mcp/claude", "/mcp/codex"]) {
    assert.equal(route(path).status, 200, path);
    assert.equal(route(path, { hostname: "mcp.getugcpilot.com" }).status, 404, path);
  }
});

test("browser GET /mcp rewrites to the website marketing page during production or html requests", () => {
  const original = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  const browser = new NextRequest("https://www.vidmake.io/mcp", {
    headers: { accept: "text/html,application/xhtml+xml" },
  });
  delete process.env.MCP_ONLY_DEPLOYMENT;
  try {
    const response = proxy(browser);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("x-middleware-rewrite") ?? "", /\/mcp-server$/);
  } finally {
    process.env.NODE_ENV = original;
  }
});

test("marketing stays indexable and authentication actions retain their privacy headers", () => {
  // The agents'/crawler "/": the workflow app rewrites "/" to "/explore" and
  // X-Robots-Tag noindex on the browser document; pricing/guides stay listed.
  assert.equal(route("/").headers.get("x-robots-tag"), "noindex", "/");
  for (const path of ["/pricing", "/guides"]) {
    assert.equal(route(path).headers.get("x-robots-tag"), null, path);
  }
  for (const path of ["/auth/action", "/auth/action/reset-password"]) {
    const headers = route(path).headers;
    assert.equal(headers.get("referrer-policy"), "no-referrer");
    assert.equal(headers.get("cache-control"), "no-store");
    assert.equal(headers.get("x-robots-tag"), "noindex");
  }
});

test("workspace matching retains existing guards and cannot match a similar public pathname", () => {
  assert.equal(getWorkspaceRouteConfig("/dashboard/billing").access, "authentication");
  for (const path of ["/dashboard", "/analytics", "/library", "/scheduling", "/settings", "/ai-studio"]) {
    assert.equal(getWorkspaceRouteConfig(path).access, "profile", path);
  }
  for (const path of ["/exploreish", "/audio-generationish", "/create-content"]) {
    assert.equal(getWorkspaceRouteConfig(path), null, path);
  }
});

test("the public root mounts the Explore app shell with the same sidebar route and rewrites stay intact", () => {
  // The proxy rewrites GET "/" to "/explore" without changing the address.
  const response = route("/");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-robots-tag"), "noindex");
  for (const path of ["/", "/explore", "/explore/"]) {
    const access = getWorkspaceRouteConfig(path);
    assert.ok(access, path);
    assert.equal(access.access, "none", path);
    assert.equal(access.activeKey, "explore", path);
    assert.equal(access.defaultSidebarCollapsed, false, path);
  }
  assert.deepEqual(getWorkspaceRouteConfig("/"), getWorkspaceRouteConfig("/explore"));
});

test("legacy domain redirects public pages to vidmake.io while keeping integration routes active", () => {
  for (const path of ["/", "/pricing", "/dashboard", "/explore", "/auth/action"]) {
    const response = route(path, { hostname: "getugcpilot.com" });
    assert.equal(response.status, 308, path);
    assert.equal(
      response.headers.get("location"),
      path === "/" ? "https://vidmake.io/?moved=1" : `https://vidmake.io${path}?moved=1`,
      path,
    );
  }
  for (const path of [
    "/api/social/tiktok/callback",
    "/api/social/youtube/callback",
    "/api/social/instagram/callback",
    "/api/social/meta/callback",
    "/api/meta/data-deletion",
    "/api/webhooks/dodo",
    "/api/internal/jobs/launch-render",
  ]) {
    const response = route(path, { hostname: "getugcpilot.com" });
    assert.equal(response.status, 200, path);
  }
});
