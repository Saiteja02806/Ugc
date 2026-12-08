import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

import { GET } from "../../app/freecontent/route.ts";
import {
  FREE_CONTENT_QUERY_PARAM,
  FREE_CONTENT_QUERY_VALUE,
  FREE_CONTENT_UNLOCK_COOKIE_NAME,
} from "./free-content-unlock.ts";

function renderBadge(search: string) {
  const source = readFileSync(
    new URL("../../components/explore/explore-free-bundles-badge.tsx", import.meta.url),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const element = (type: unknown, props: unknown) =>
    typeof type === "function" ? (type as (p: unknown) => unknown)(props) : { type, props };
  const exports: Record<string, unknown> = {};
  const params = new URLSearchParams(search);
  vm.runInNewContext(compiled, {
    exports,
    require(name: string) {
      if (name === "react/jsx-runtime") return { jsx: element, jsxs: element };
      if (name === "react") {
        return {
          Suspense: ({ children }: { children: unknown }) => children,
        };
      }
      if (name === "next/navigation") {
        return { useSearchParams: () => params };
      }
      if (name === "@/components/layout/workspace-navigation-feedback") return { WorkspaceLink: "workspace-link" };
      if (name === "@/components/explore/explore-workspace.module.css") {
        return { __esModule: true, default: { freeBundlesButton: "freeBundlesButton" } };
      }
      if (name === "@/lib/marketing/free-content-unlock") {
        return {
          FREE_CONTENT_QUERY_PARAM,
          FREE_CONTENT_QUERY_VALUE,
        };
      }
      if (name === "@/lib/utils") {
        return { cn: (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ") };
      }
      throw new Error(`Unexpected import in ExploreFreeBundlesBadge: ${name}`);
    },
  });
  const mod = exports as { ExploreFreeBundlesBadge: (props?: { className?: string }) => unknown };
  return mod.ExploreFreeBundlesBadge();
}

test("GET /freecontent 307-redirects to /explore?freecontent=1 and expires any legacy sticky cookie", async () => {
  const response = await GET(new Request("https://vidmake.io/freecontent"));
  assert.equal(response.status, 307);
  assert.equal(
    response.headers.get("location"),
    `https://vidmake.io/explore?${FREE_CONTENT_QUERY_PARAM}=${FREE_CONTENT_QUERY_VALUE}`,
  );
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex");
  const cookieHeader = response.headers.get("set-cookie") ?? "";
  assert.match(cookieHeader, new RegExp(`^${FREE_CONTENT_UNLOCK_COOKIE_NAME}=;`));
  assert.match(cookieHeader, /Max-Age=0/i);
});

test("ExploreFreeBundlesBadge stays hidden on normal / and /explore visits and renders ONLY for ?freecontent=1", () => {
  assert.equal(renderBadge(""), null);
  assert.equal(renderBadge("preview=1"), null);
  assert.equal(renderBadge(`${FREE_CONTENT_QUERY_PARAM}=0`), null);

  const node = renderBadge(`${FREE_CONTENT_QUERY_PARAM}=${FREE_CONTENT_QUERY_VALUE}`) as {
    type: string;
    props: { href: string; className: string; "data-free-bundles-badge": string; children: unknown[] };
  };
  assert.equal(node.type, "workspace-link");
  assert.equal(node.props.href, "/free-tools");
  assert.equal(node.props["data-free-bundles-badge"], "available");
  assert.match(node.props.className, /freeBundlesButton/);
  assert.match(JSON.stringify(node.props.children), /Free bundles/);
  assert.match(JSON.stringify(node.props.children), /"data-free-bundles-icon":"star"/);
  assert.doesNotMatch(JSON.stringify(node.props.children), /sparkles-icon/i);
});

test("ExploreWorkspace renders ExploreFreeBundlesBadge after Sign up without making /explore dynamic", () => {
  const workspaceSource = readFileSync(
    new URL("../../components/explore/explore-workspace.tsx", import.meta.url),
    "utf8",
  );
  const signInIdx = workspaceSource.indexOf('href="/sign-in"');
  const badgeIdx = workspaceSource.indexOf("<ExploreFreeBundlesBadge />");
  assert.ok(signInIdx > 0 && badgeIdx > signInIdx, "Free bundles button must appear after Sign up");
});

test("Slideshow Skill ZIP is offline from public/resources and /free-tools opens directly into HookVideoBundle without Hook Lines links", () => {
  assert.equal(existsSync("public/resources/business-ugc-slideshow-skill.zip"), false);
  const freeToolsSource = readFileSync(new URL("../../app/free-tools/page.tsx", import.meta.url), "utf8");
  const bundleSource = readFileSync(
    new URL("../../components/marketing/hook-video-bundle.tsx", import.meta.url),
    "utf8",
  );
  assert.match(freeToolsSource, /<HookVideoBundle \/>/);
  assert.doesNotMatch(freeToolsSource, /business-ugc-slideshow-skill\.zip|ugc-pilot-110-hooks\.pdf|free-hook-lines/);
  assert.doesNotMatch(bundleSource, /business-ugc-slideshow-skill\.zip|free-hook-lines/);
});
