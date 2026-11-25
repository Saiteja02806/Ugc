import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

import { imagePickerThumbnailUrl } from "../lib/media/image-picker.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function loadTs(path, imports, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(read(path), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    URL,
    URLSearchParams,
    Response,
    Request,
    ...globals,
    require(name) {
      if (name in imports) return imports[name];
      throw new Error(`Unexpected import ${name} in ${path}`);
    },
  });
  return exports;
}

test("Explore and AI Studio client entry files lazy-load heavy editors, studios, and prompt catalogs", () => {
  const hookSelection = read("components/explore/use-hook-composer-selection.ts");
  assert.doesNotMatch(
    hookSelection,
    /^import\s+(?!type\b)[^;]*hook-keyframe-prompt-preview/m,
    "hook-keyframe-prompt-preview must be dynamically imported only when restoring a saved hook frame",
  );
  assert.match(hookSelection, /await import\("@\/lib\/explore\/hook-keyframe-prompt-preview"\)/);

  const formatWorkspace = read("components/explore/format-workspace.tsx");
  assert.doesNotMatch(
    formatWorkspace,
    /^import\s+(?!type\b)[^;]*format-demo-section/m,
    "FormatDemoSection must load lazily via next/dynamic",
  );
  assert.match(formatWorkspace, /const FormatDemoSection = dynamic\(/);

  const clipEditing = read("components/explore/talking-head-clip-editing.tsx");
  assert.doesNotMatch(clipEditing, /^import\s+(?!type\b)[^;]*format-video-editor/m);
  assert.doesNotMatch(clipEditing, /from "\.\/recreate-workspace"/);
  assert.match(clipEditing, /const FormatVideoEditor = dynamic\(/);

  const sequencePreview = read("components/explore/workflow-sequence-preview.tsx");
  assert.doesNotMatch(sequencePreview, /^import\s+(?!type\b)[^;]*format-video-text-overlay/m);
  assert.match(sequencePreview, /const FormatVideoTextOverlay = dynamic\(/);

  const aiStudio = read("components/generation/ai-studio-workspace.tsx");
  assert.doesNotMatch(aiStudio, /^import\s+(?!type\b)[^;]*ugc-chat-workspace/m);
  assert.doesNotMatch(aiStudio, /^import\s+(?!type\b)[^;]*video-generation-workspace/m);
  assert.match(aiStudio, /const ImageGenerationStudioPanel = dynamic\(/);
  assert.match(aiStudio, /const VideoGenerationStudioPanel = dynamic\(/);
  assert.match(aiStudio, /mountImages \?/);
  assert.match(aiStudio, /mountVideos \?/);
});

test("imagePickerThumbnailUrl supports public widths 256/384/640 and never rewrites private or signed URLs", () => {
  const publicGcs = "https://storage.googleapis.com/ugcsaas-media/explore/slideshows/demo.png";
  assert.equal(
    imagePickerThumbnailUrl(publicGcs),
    `/_next/image?url=${encodeURIComponent(publicGcs)}&w=256&q=75`,
  );
  assert.equal(
    imagePickerThumbnailUrl(publicGcs, 640),
    `/_next/image?url=${encodeURIComponent(publicGcs)}&w=640&q=75`,
  );
  assert.equal(
    imagePickerThumbnailUrl("/ai-studio/creator-references/creator-03.png", 384),
    "/_next/image?url=%2Fai-studio%2Fcreator-references%2Fcreator-03.png&w=384&q=75",
  );

  for (const untrusted of [
    `${publicGcs}?X-Goog-Signature=abc`,
    "https://storage.googleapis.com/other-bucket/private.png",
    "/api/media/asset-123/file",
    "blob:https://vidmake.io/1234",
    "https://example.com/image.png",
  ]) {
    assert.equal(imagePickerThumbnailUrl(untrusted, 640), untrusted);
  }
  assert.equal(imagePickerThumbnailUrl(null, 640), undefined);
});

test("ReferenceSourceAction avoids per-card freshOnMount billing refetches and idle Dialog trees", () => {
  const source = read("components/explore/recreate-workspace.tsx");
  const snippet = source.slice(
    source.indexOf("export function ReferenceSourceAction("),
    source.indexOf("function EyeIcon"),
  );
  const billingCalls = [];
  let dialogRendered = 0;
  let openState = false;
  const jsx = (type, props) => {
    if (type === "Dialog") dialogRendered += 1;
    return { type, props };
  };
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(snippet, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    {
      exports,
      require: () => ({ jsx, jsxs: jsx, Fragment: "Fragment" }),
      useBillingSubscription: (options) => {
        billingCalls.push(options);
        return { isSuccess: true, data: { isActive: false, planKey: "free" } };
      },
      canOpenReferenceSource: () => false,
      isReferenceSourceAccessChecking: () => false,
      useState: () => [openState, (value) => { openState = value; }],
      cn: (...values) => values.filter(Boolean).join(" "),
      studio: {},
      SocialPlatformIcon: "SocialPlatformIcon",
      Link: "Link",
      Dialog: "Dialog",
      DialogContent: "DialogContent",
      DialogHeader: "DialogHeader",
      DialogTitle: "DialogTitle",
      DialogDescription: "DialogDescription",
      Button: "Button",
    },
  );

  const closedTree = exports.ReferenceSourceAction({
    source: { url: "https://www.tiktok.com/@creator/video/123", platform: "tiktok" },
    label: "Original post",
    canOpen: true,
  });
  assert.deepEqual(billingCalls, [undefined], "per-card source action must reuse workspace billing query without freshOnMount");
  assert.equal(dialogRendered, 0, "idle ReferenceSourceAction must not mount Dialog");

  const button = closedTree.props.children.find((node) => node?.type === "button");
  button.props.onClick();
  exports.ReferenceSourceAction({
    source: { url: "https://www.tiktok.com/@creator/video/123", platform: "tiktok" },
    label: "Original post",
    canOpen: true,
  });
  assert.equal(dialogRendered, 1, "clicking locked source action opens Upgrade Dialog");
});

test("ExploreFreeVideoPassBadge avoids duplicate mount-time raw billing fetch", () => {
  const badge = read("components/explore/explore-free-video-pass-badge.tsx");
  assert.doesNotMatch(badge, /fetch\(["']\/api\/billing\/subscription["']/);
  assert.match(badge, /useBillingSubscription\(\)/);
  assert.match(badge, /invalidateQueries/);
});

test("GET /api/explore/recreate-references supports optional ?format= filtering while remaining backward compatible", async () => {
  const all = [
    { id: "h1", format: "hook" },
    { id: "w1", format: "wall_text" },
    { id: "s1", format: "slideshow" },
  ];
  const archived = [{ id: "h-arch", format: "hook" }];
  const route = loadTs("app/api/explore/recreate-references/route.ts", {
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
    "@/lib/billing/policy": { isPaidBillingPlan: (planKey) => ["starter", "growth", "startup"].includes(planKey) },
    "@/lib/billing/subscription-db": { getUserSubscription: async () => ({ isActive: true, planKey: "growth" }) },
    "@/lib/explore/recreate-types": { RECREATE_FORMATS: ["hook", "wall_text", "slideshow"] },
    "@/lib/explore/video-reference-feed": {
      buildFreeReferencePreviewPayload: (items) => ({ items, hasLockedReferences: false, totalCount: items.length }),
    },
    "@/lib/firebase/server-auth": {
      FirebaseAuthRequestError: class extends Error { status = 401; },
      requireFirebaseUser: async () => ({ uid: "u1" }),
    },
    "@/lib/explore/recreate-catalog": {
      getRecreateReferences: () => all,
      getArchivedHookReferences: () => archived,
    },
  });

  const unfiltered = await (await route.GET(new Request("https://app.test/api/explore/recreate-references"))).json();
  assert.deepEqual(unfiltered.items.map((i) => i.id), ["h1", "w1", "s1"]);
  assert.deepEqual(unfiltered.archivedHookItems.map((i) => i.id), ["h-arch"]);

  const slides = await (await route.GET(new Request("https://app.test/api/explore/recreate-references?format=slideshow"))).json();
  assert.deepEqual(slides.items.map((i) => i.id), ["s1"]);
  assert.deepEqual(slides.archivedHookItems, []);

  const wall = await (await route.GET(new Request("https://app.test/api/explore/recreate-references?format=wall_text"))).json();
  assert.deepEqual(wall.items.map((i) => i.id), ["w1"]);
  assert.deepEqual(wall.archivedHookItems, []);

  const hook = await (await route.GET(new Request("https://app.test/api/explore/recreate-references?format=hook"))).json();
  assert.deepEqual(hook.items.map((i) => i.id), ["h1"]);
  assert.deepEqual(hook.archivedHookItems.map((i) => i.id), ["h-arch"]);
});

test("WorkspaceNavigationFeedback clears pending toast immediately when pathname commits", () => {
  const slots = [];
  let cursor = 0;
  let path = "/explore";
  let intervals = 0;
  const location = {
    origin: "https://example.test",
    pathname: "/explore",
    search: "",
    href: "https://example.test/explore",
    assign() {},
  };
  const mod = loadTs(
    "components/layout/workspace-navigation-feedback.tsx",
    {
      "next/link": { default: "next-link", __esModule: true },
      "next/navigation": { usePathname: () => path },
      "react/jsx-runtime": { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
      react: {
        createContext: () => ({}),
        useContext: () => null,
        useState: (initial) => {
          const i = cursor++;
          if (!(i in slots)) slots[i] = initial;
          return [slots[i], (value) => { slots[i] = value; }];
        },
        useRef: (initial) => {
          const i = cursor++;
          return (slots[i] ??= { current: initial });
        },
        useEffect: (fn) => { fn(); },
        useCallback: (fn) => fn,
      },
      "@/components/ui/loading-indicator": { LoadingIndicator: "spinner" },
    },
    {
      Date: { now: () => 1_000 },
      window: {
        location,
        addEventListener() {},
        removeEventListener() {},
        setInterval: () => { intervals += 1; return intervals; },
        clearInterval() {},
      },
    },
  );

  const render = () => { cursor = 0; return mod.WorkspaceNavigationFeedback({ children: null }); };
  const start = render().props.value;
  start("/explore/hook-video");
  const pendingRender = render();
  assert.ok(JSON.stringify(pendingRender).includes("Opening page…"));
  const beforeCommitIntervals = intervals;

  // Commit pathname change without ticking the 250ms interval.
  path = "/explore/hook-video";
  location.pathname = "/explore/hook-video";
  render();
  const clearedRender = render();
  assert.equal(JSON.stringify(clearedRender).includes("Opening page…"), false);
  assert.equal(intervals, beforeCommitIntervals, "committed route must clear immediately without starting a new poll");
});

test("/ai-studio, /avatars, and /pricing pages render synchronously for static caching", () => {
  for (const file of ["app/ai-studio/page.tsx", "app/avatars/page.tsx", "app/pricing/page.tsx"]) {
    const content = read(file);
    assert.doesNotMatch(content, /export default async function/, `${file} must stay synchronous for static CDN caching`);
    assert.doesNotMatch(content, /\bsearchParams\b/, `${file} must read query params client-side inside Suspense`);
  }
  assert.match(read("app/ai-studio/page.tsx"), /<Suspense\b/);
  assert.match(read("app/avatars/page.tsx"), /<Suspense\b/);
  assert.match(read("app/pricing/page.tsx"), /<JsonLd\b/);
  assert.match(read("components/pricing/pricing-page.tsx"), /<Suspense\b[\s\S]*?<PricingCatalog/);
});

test("UserMediaCollection uses account-scoped caching, incremental pagination, and public thumbnails", () => {
  const media = read("components/media/user-media-collection.tsx");
  assert.match(media, /userMediaCollectionCache = new Map/);
  assert.match(media, /\$\{user\.uid\}:\$\{collectionsPart\}:\$\{sourcesPart\}/);
  assert.match(media, /const MEDIA_PAGE_SIZE = 24/);
  assert.match(media, /visibleAssets\.map/);
  assert.match(media, /imagePickerThumbnailUrl\(asset\.thumbnailUrl \|\| asset\.url, 640\)/);
  assert.match(media, /imagePickerThumbnailUrl\(asset\.thumbnailUrl \|\| asset\.url, 256\)/);
});
