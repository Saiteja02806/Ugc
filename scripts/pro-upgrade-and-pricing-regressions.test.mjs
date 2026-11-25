import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import {
  canOpenReferenceSource,
  isReferenceSourceAccessChecking,
} from "../lib/explore/reference-source-access.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const element = (type, props) => ({ type, props });
const nodes = (node) =>
  node == null
    ? []
    : Array.isArray(node)
      ? node.flatMap(nodes)
      : typeof node === "object"
        ? [node, ...nodes(node.props?.children)]
        : [];
const text = (node) =>
  node == null
    ? ""
    : typeof node === "string"
      ? node
      : Array.isArray(node)
        ? node.map(text).join("")
        : text(node.props?.children);

function loadModule(file, imports = {}) {
  const compiled = ts.transpileModule(read(file), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const exported = {};
  vm.runInNewContext(compiled, {
    exports: exported,
    require: (name) => {
      if (name === "react/jsx-runtime") return { jsx: element, jsxs: element, Fragment: "fragment" };
      if (name === "@/lib/utils") return { cn: (...parts) => parts.filter(Boolean).join(" ") };
      if (name.endsWith(".module.css")) return { default: new Proxy({}, { get: (_t, k) => String(k) }), __esModule: true };
      assert.ok(Object.hasOwn(imports, name), `Unexpected dependency ${name}`);
      return imports[name];
    },
  });
  return exported;
}

test("ReferenceSourceAction opens direct links for verified Pro users even during background refetches and never pops Upgrade to Pro while checking or refreshing stripped URLs", () => {
  let subscription = {
    data: { isActive: true, planKey: "growth" },
    isSuccess: true,
    isPending: false,
    isFetching: true,
    isFetchedAfterMount: false,
    isError: false,
  };
  let upgradeOpen = false;
  const { ReferenceSourceAction } = loadModule("components/explore/recreate-workspace.tsx", {
    react: {
      useEffect: () => {},
      useMemo: (fn) => fn(),
      useState: (initial) => [typeof initial === "boolean" ? upgradeOpen : initial, (next) => { upgradeOpen = typeof next === "function" ? next(upgradeOpen) : next; }],
    },
    "@tanstack/react-query": { useQuery: () => ({}) },
    "lucide-react": new Proxy({}, { get: (_t, k) => String(k) }),
    "next/link": { default: "link", __esModule: true },
    "./use-starting-frame-preload": { useStartingFramePreload: () => () => {} },
    "@/components/explore/use-cover-playback": { useCoverPlayback: () => ({ current: null }) },
    "@/components/explore/use-creator-video-preview": { useCreatorVideoPreview: () => ({}) },
    "@/components/explore/recreate-generation-panel": { RecreateGenerationPanel: "panel" },
    "@/components/explore/recreate-split-pane": { RecreateSplitPane: "split" },
    "@/components/explore/reference-video-player": { ReferenceVideoPlayer: "player" },
    "@/components/generation/use-ai-studio-access": { useAIStudioAccess: () => "pro" },
    "@/components/billing/use-billing-subscription": { useBillingSubscription: () => subscription },
    "@/lib/explore/reference-source-access": { canOpenReferenceSource, isReferenceSourceAccessChecking },
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/checkbox": { Checkbox: "checkbox" },
    "@/components/ui/dialog": {
      Dialog: "dialog",
      DialogContent: "dialog-content",
      DialogDescription: "dialog-description",
      DialogHeader: "dialog-header",
      DialogTitle: "dialog-title",
    },
    "@/components/ui/popover": {
      Popover: "popover",
      PopoverContent: "popover-content",
      PopoverTitle: "popover-title",
      PopoverTrigger: "popover-trigger",
    },
    "@/components/ui/skeleton": { Skeleton: "skeleton" },
    "@/components/social/platform-icon": { SocialPlatformIcon: "platform-icon" },
    "@/contexts/auth-context": { useAuth: () => ({ loading: false, user: { uid: "u1" } }) },
    "@/lib/explore/recreate-types": {},
    "@/lib/explore/reference-catalog-client": { fetchRecreateReferences: async () => [] },
    "@/lib/media/image-picker": { imagePickerThumbnailUrl: (u) => u },
    "@/lib/explore/reference-source-link": {
      getReferenceSource: () => null,
      referenceSourceLabel: () => "View original on TikTok",
    },
    "@/lib/explore/video-reference-feed": {},
    "./reference-feed-upgrade": { ReferenceFeedUpgrade: "upgrade", useFullVideoReferenceFeed: () => ({ unlimited: true }) },
  });

  const liveSource = { url: "https://www.tiktok.com/@creator/video/123", platform: "tiktok", kind: "post" };
  const strippedSource = { url: "", platform: "tiktok", kind: "post" };

  // 1. Pro user on a newly scrolled-in card during a background focus refetch (workspace already verified paidSourceVerified=true):
  //    MUST render a direct external <a> link, NEVER an Upgrade to Pro button.
  const paidDuringRefetch = nodes(
    ReferenceSourceAction({
      source: liveSource,
      label: "View original on TikTok: Hook 1",
      canOpen: true,
      paidSourceVerified: true,
      overlay: true,
    }),
  );
  const anchor = paidDuringRefetch.find((n) => n.type === "a");
  assert.equal(anchor?.props.href, liveSource.url);
  assert.equal(paidDuringRefetch.some((n) => n.type === "dialog"), false);

  // 2. Pro user whose cached reference item still has stripped url="" for a moment right after checkout:
  //    MUST render a disabled checking button, NEVER Upgrade to Pro.
  const paidStaleUrl = nodes(
    ReferenceSourceAction({
      source: strippedSource,
      label: "View original on TikTok: Hook 1",
      canOpen: true,
      paidSourceVerified: true,
      overlay: true,
    }),
  );
  const checkingBtn = paidStaleUrl.find((n) => n.type === "button");
  assert.equal(checkingBtn?.props.disabled, true);
  assert.equal(checkingBtn?.props["aria-busy"], "true");
  assert.equal(checkingBtn?.props.onClick, undefined);
  assert.doesNotMatch(String(checkingBtn?.props.title ?? ""), /Upgrade to Pro/i);

  // 3. Initial pending billing check before subscription loads:
  //    MUST render checking state, NEVER Upgrade to Pro.
  subscription = { data: undefined, isSuccess: false, isPending: true, isFetching: true, isFetchedAfterMount: false, isError: false };
  const pendingTree = nodes(
    ReferenceSourceAction({
      source: liveSource,
      label: "View original on TikTok: Hook 1",
      canOpen: true,
      paidSourceVerified: false,
      overlay: true,
    }),
  );
  const pendingBtn = pendingTree.find((n) => n.type === "button");
  assert.equal(pendingBtn?.props.disabled, true);
  assert.doesNotMatch(String(pendingBtn?.props.title ?? ""), /Upgrade to Pro/i);

  // 4. Confirmed Free user clicking the locked icon:
  //    MUST show Upgrade to Pro button and open the Upgrade dialog.
  subscription = { data: { isActive: false, planKey: "free" }, isSuccess: true, isPending: false, isFetching: false, isFetchedAfterMount: true, isError: false };
  upgradeOpen = false;
  const freeTree = nodes(
    ReferenceSourceAction({
      source: strippedSource,
      label: "View original on TikTok: Hook 1",
      canOpen: true,
      paidSourceVerified: false,
      overlay: true,
    }),
  );
  const freeBtn = freeTree.find((n) => n.type === "button");
  assert.match(String(freeBtn?.props.title ?? ""), /Upgrade to Pro/);
  freeBtn.props.onClick();
  const freeOpenTree = nodes(
    ReferenceSourceAction({
      source: strippedSource,
      label: "View original on TikTok: Hook 1",
      canOpen: true,
      paidSourceVerified: false,
      overlay: true,
    }),
  );
  assert.equal(freeOpenTree.some((n) => n.type === "dialog"), true);
  assert.match(text(freeOpenTree.find((n) => n.type === "dialog-title")), /Upgrade to Pro/);
});

test("checkout activation and Explore reference caches invalidate/refetch stripped Free catalogs when user becomes Pro", () => {
  const activation = read("components/billing/use-checkout-subscription-activation.ts");
  assert.match(activation, /queryKey: \["recreate-references", 4, currentUser\.uid\]/);
  assert.match(activation, /queryKey: \["talking-head-references", currentUser\.uid\]/);

  const formatWs = read("components/explore/format-workspace.tsx");
  assert.match(formatWs, /hasStaleFreeReferenceCache/);
  assert.match(formatWs, /item\.sourceLocked/);
  assert.match(formatWs, /paidSourceVerified=\{canBrowseAllReferences\}/);

  const talkingHeadHook = read("components/explore/use-talking-head-reference.ts");
  assert.match(talkingHeadHook, /hasStaleFreeTalkingHeadCache/);
  assert.match(talkingHeadHook, /item\.sourceLocked/);
  assert.match(talkingHeadHook, /isReferenceFeedLocked\(ownerId, "talking_head"\)/);
  assert.match(talkingHeadHook, /isReferenceFeedLocked\(ownerId, "cutout"\)/);
});

test("SidebarPlanCreditsWidget hides while billing is loading and for all active paid plans", () => {
  const sidebar = read("components/layout/app-sidebar.tsx");
  assert.match(
    sidebar,
    /if \(\s*!subscription \|\|\s*\(subscription\.isActive && isPaidBillingPlan\(subscription\.planKey\)\)\s*\) \{\s*return null;/,
  );
});
