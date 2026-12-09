import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as feed from "../lib/explore/video-reference-feed.ts";
import * as types from "../lib/explore/recreate-types.ts";
import * as recipes from "../lib/explore/workflow-recipes.ts";
import { visibleTalkingHeadReferences } from "../lib/explore/talking-head-reference.ts";
import { getWorkspaceRouteConfig } from "../lib/navigation/workspace-route.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const jsx = (type, props) => ({ type, props });
const nodes = (tree) =>
  tree == null
    ? []
    : Array.isArray(tree)
      ? tree.flatMap(nodes)
      : typeof tree === "object"
        ? [tree, ...nodes(tree.props?.children)]
        : [];
const text = (node) =>
  node == null
    ? ""
    : typeof node === "string" || typeof node === "number"
      ? String(node)
      : Array.isArray(node)
        ? node.map(text).join("")
        : typeof node === "object"
          ? text(node.props?.children)
          : "";

function load(file, imports) {
  const exports = {};
  const compiled = ts.transpileModule(read(file), {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports,
    require: (key) => {
      if (key === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
      assert.ok(key in imports, `Unexpected import ${key} in ${file}`);
      return imports[key];
    },
  });
  return exports;
}

const sampleCutoutItems = [
  {
    id: "th-raya-cutout",
    format: "hook",
    title: "Raya Cutout",
    category: "mobile",
    categoryLabel: "Mobile",
    posterUrl: "https://storage.googleapis.com/ugcsaas-media/explore/library/v1/th-raya-cutout/poster.jpg",
    videoUrl: "https://storage.googleapis.com/ugcsaas-media/explore/library/v1/th-raya-cutout/video.mp4",
    sourceUrl: "https://www.tiktok.com/@creator/video/1001",
    generationPrompt: "Secret prompt",
    script: { hook: "Secret hook", demo: "Secret demo", blueprint: { cutoutStyle: "talking" } },
    cutMarkers: [{ label: "Hook", startSeconds: 0, endSeconds: 4 }],
    durationSeconds: 16.9,
    workflowRecipe: "cutout_avatar",
    productFit: "mobile_app",
    fromUnifiedLibrary: true,
    slides: [],
  },
  {
    id: "th-poke-nyc-cutout",
    format: "hook",
    title: "Poke Cutout",
    category: "mobile",
    categoryLabel: "Mobile",
    posterUrl: "https://storage.googleapis.com/ugcsaas-media/explore/library/v1/th-poke-nyc-cutout/poster.jpg",
    videoUrl: "https://storage.googleapis.com/ugcsaas-media/explore/library/v1/th-poke-nyc-cutout/video.mp4",
    sourceUrl: "https://www.instagram.com/reel/abc123/",
    generationPrompt: "Secret prompt 2",
    script: { hook: "Secret hook 2" },
    durationSeconds: 26.2,
    workflowRecipe: "cutout_avatar",
    productFit: "mobile_app",
    fromUnifiedLibrary: true,
    slides: [],
  },
  {
    id: "th-phia-web-saas-cutout",
    format: "hook",
    title: "Phia Cutout",
    category: "web",
    categoryLabel: "Web",
    posterUrl: "https://storage.googleapis.com/ugcsaas-media/explore/library/v1/th-phia/poster.jpg",
    videoUrl: "https://storage.googleapis.com/ugcsaas-media/explore/library/v1/th-phia/video.mp4",
    pairedAudio: { title: "Track", url: "https://storage.googleapis.com/ugcsaas-media/explore/library/v1/th-phia/audio.mp3", durationSeconds: 9.7 },
    sourceUrl: "https://www.tiktok.com/@creator/video/1003",
    generationPrompt: "Secret prompt 3",
    script: { hook: "Secret hook 3", blueprint: { cutoutStyle: "silent_reaction" } },
    durationSeconds: 9.73,
    workflowRecipe: "cutout_avatar",
    productFit: "web_saas",
    fromUnifiedLibrary: true,
    slides: [],
  },
];

test("Track 1: buildFreeReferencePreviewPayload with lockAllMedia withholds all Cutout items/count for free users and preserves paid users", () => {
  const freePayload = feed.buildFreeReferencePreviewPayload(sampleCutoutItems, {
    format: "hook",
    unlimited: false,
    lockAllMedia: true,
  });
  assert.equal(freePayload.items.length, 0, "Free Cutout response must not leak video URLs, posters, or the 3-video count");
  assert.equal(freePayload.hasLockedReferences, true);

  const paidPayload = feed.buildFreeReferencePreviewPayload(sampleCutoutItems, {
    format: "hook",
    unlimited: true,
    lockAllMedia: true,
  });
  assert.equal(paidPayload.items.length, 3);
  assert.equal(paidPayload.hasLockedReferences, false);
  for (const item of paidPayload.items) {
    assert.equal(item.mediaLocked, undefined);
    assert.ok(item.videoUrl?.endsWith("/video.mp4"));
    assert.ok(item.sourceUrl);
  }

  const routeSource = read("app/api/explore/talking-head-references/route.ts");
  assert.match(routeSource, /cutoutPayload\s*=\s*buildFreeReferencePreviewPayload\(cutoutItems,\s*\{[\s\S]*lockAllMedia:\s*true/);
});

test("Track 1: TalkingHeadReferences shows a clean Pro lock panel (zero blurred cards/count) for free Cutout users, skeletons while checking, and unlocks for paid users", () => {
  let feedAccess = { unlimited: false, loading: false, failed: false, retry: () => {} };
  const ownerId = "free-cutout-user";
  feed.recordLockedReferenceFeeds(ownerId, { talking_head: true, cutout: true });
  const { TalkingHeadReferences } = load("components/explore/talking-head-references.tsx", {
    react: { useState: (v) => [v, () => {}], useEffect: () => {} },
    "lucide-react": { RotateCcw: "rotate" }, "./cutout-empty-state": { CutoutEmptyState: "CutoutEmptyState" },
    "@/components/generation/use-ai-studio-access": { useAIStudioAccess: () => "pro" },
    "./reference-feed-upgrade": {
      useFullVideoReferenceFeed: () => feedAccess,
      ReferenceFeedUpgrade: "upgrade",
    },
    "./recreate-workspace": {
      FilterMenu: "filter",
      ProductFitFocusToggle: "fit-toggle",
      ReferenceCard: "card",
      ReferencePreviewDialog: "preview",
      ReferenceGridSkeleton: "skeleton",
      LoadError: "error",
    },
    "@/lib/explore/recreate-types": types,
    "@/lib/explore/video-reference-feed": feed,
    "@/lib/explore/talking-head-reference": { visibleTalkingHeadReferences },
    "@/lib/explore/workflow-recipes": recipes,
    "@/lib/utils": { cn: (...parts) => parts.filter(Boolean).join(" ") },
    "./talking-head-references.module.css": { default: {} },
    "./workflow-studio.module.css": { default: {} },
    "./lazy-hook-starting-frame-workspace": { preloadHookStartingFrameWorkspace: async () => {} },
    "./use-starting-frame-preload": { useStartingFramePreload: () => () => {} },
  });

  // 1. Free user on Cutout (API returns 0 Cutout items + lockedByVariant.cutout=true):
  //    clean Pro lock panel, ZERO cards, ZERO posters, ZERO filter bar
  const freeTree = nodes(
    TalkingHeadReferences({
      items: [],
      ownerId,
      loading: false,
      failed: false,
      disabled: false,
      selectedId: null,
      workflowVariant: "cutout",
      onChoose: () => {},
      onRetry: () => {},
    }),
  );
  assert.equal(freeTree.filter((n) => n.type === "card").length, 0);
  assert.equal(freeTree.filter((n) => n.type === "filter").length, 0);
  const upgrade = freeTree.find((n) => n.type === "upgrade");
  assert.ok(upgrade, "Clean Pro lock ReferenceFeedUpgrade must render for free Cutout users");
  assert.equal(upgrade.props.variant, "panel");
  assert.equal(upgrade.props.message, "Upgrade to Pro to see the videos");
  assert.equal(upgrade.props.actionLabel, "Upgrade to Pro");

  // 2. While checking billing on Cutout: skeleton renders (no premature lock or unlock flash)
  feedAccess = { unlimited: false, loading: true, failed: false, retry: () => {} };
  const checkingTree = nodes(
    TalkingHeadReferences({
      items: [],
      ownerId,
      loading: false,
      failed: false,
      disabled: false,
      selectedId: null,
      workflowVariant: "cutout",
      onChoose: () => {},
      onRetry: () => {},
    }),
  );
  assert.equal(checkingTree.filter((n) => n.type === "skeleton").length, 1);
  assert.equal(checkingTree.filter((n) => n.type === "card").length, 0);

  // 3. Paid user on Cutout after locked flag clears: all 3 playable ReferenceCards render, zero upgrade gate
  feed.recordLockedReferenceFeeds(ownerId, { talking_head: false, cutout: false });
  feedAccess = { unlimited: true, loading: false, failed: false, retry: () => {} };
  const paidTree = nodes(
    TalkingHeadReferences({
      items: sampleCutoutItems,
      ownerId,
      loading: false,
      failed: false,
      disabled: false,
      selectedId: null,
      workflowVariant: "cutout",
      onChoose: () => {},
      onRetry: () => {},
    }),
  );
  assert.equal(paidTree.filter((n) => n.type === "card").length, 3);
  assert.equal(paidTree.filter((n) => n.type === "upgrade").length, 0);

  // 4. ReferenceFeedUpgrade panel variant renders clean Pro lock card (zero imgs, zero videos) + Upgrade to Pro link
  const { ReferenceFeedUpgrade } = load("components/explore/reference-feed-upgrade.tsx", {
    "next/link": { default: "link", __esModule: true },
    "@/components/billing/use-billing-subscription": { useBillingSubscription: () => ({}) },
    "@/lib/billing/policy": { isPaidBillingPlan: () => false },
    "./reference-feed-upgrade.module.css": {
      default: {
        panelGate: "panelGate",
        panelCard: "panelCard",
        panelLockIcon: "panelLockIcon",
        panelTitle: "panelTitle",
        panelSubtitle: "panelSubtitle",
        action: "action",
      },
    },
  });
  const panelNodes = nodes(
    ReferenceFeedUpgrade({
      variant: "panel",
      message: "Upgrade to Pro to see the videos",
      description: "Unlock Cutout Explainer reference videos and one-click recreation with a Pro plan.",
      actionLabel: "Upgrade to Pro",
    }),
  );
  assert.equal(panelNodes.filter((n) => n.type === "img").length, 0, "No blurred poster images should leak the 3-video count");
  assert.equal(panelNodes.filter((n) => n.type === "video").length, 0);
  const pricingLink = panelNodes.find((n) => n.type === "link" && n.props.href === "/pricing");
  assert.ok(pricingLink);
  assert.equal(text(pricingLink), "Upgrade to Pro");
});

test("Track 2: Cutout compact source bar hides 3-way switcher during Generate and WorkflowCreationPanel renders Upgrade CTA when out of credits", () => {
  let mode = "generate";
  const { WorkflowVideoSourceSection } = load("components/explore/workflow-video-source-section.tsx", {
    react: { useId: () => "src-id", useRef: () => ({ current: null }), useState: (v) => [v, () => {}] },
    "lucide-react": { FolderOpen: "folder", Upload: "upload", Video: "video", X: "x" },
    "@/components/ui/button": { Button: "button" },
    "@/components/explore/workflow-video-asset-picker": { WorkflowVideoAssetPicker: "picker" },
    "@/components/explore/workflow-creation.module.css": { default: { sourceSection: "sourceSection", sourceModes: "sourceModes" } },
  });
  const compactTree = nodes(
    WorkflowVideoSourceSection({
      kind: "hook",
      label: "Cutout video",
      presentation: "compact",
      selection: { mode, setMode: (next) => { mode = next; }, busy: false, preview: null, ready: false, ownerId: "u1" },
    }),
  );
  assert.ok(compactTree.some((n) => n.props?.["data-compact-video-source"] !== undefined));
  assert.equal(compactTree.some((n) => n.props?.className === "sourceModes"), false);
  const uploadLink = compactTree.find((n) => n.type === "button" && text(n) === "Upload");
  assert.ok(uploadLink);
  uploadLink.props.onClick();
  assert.equal(mode, "upload");

  const { WorkflowCreationPanel } = load("components/explore/workflow-creation-panel.tsx", {
    "@/components/ui/button": { Button: "button" },
    "@/components/explore/workflow-creation.module.css": { default: { primaryAction: "primaryAction", controls: "controls", controlContent: "controlContent", actionFooter: "actionFooter" } },
    "@/components/explore/workflow-section-layout.module.css": { default: { controls: "controls" } },
    "@/lib/utils": { cn: (...p) => p.filter(Boolean).join(" ") },
    "./workflow-feedback": { WorkflowFeedback: "feedback" },
  });
  const panelTree = nodes(
    WorkflowCreationPanel({
      kind: "hook",
      section: "create",
      generateActionLabel: "Generate cutout video",
      generation: {
        busy: false,
        disabled: true,
        error: null,
        notice: null,
        message: "This generation needs 8 AI credits. You have 0.",
        insufficientCredits: true,
        draftError: "Add a background demo clip first.",
        results: [],
        selected: null,
        onGenerate: () => {},
        selectResult: () => {},
        refreshStatus: () => {},
      },
      children: null,
    }),
  );
  const upgradeLink = panelTree.find((n) => n.type === "a" && n.props["data-workflow-upgrade-cta"] !== undefined);
  assert.ok(upgradeLink, "Upgrade CTA must render when credits are insufficient");
  assert.equal(upgradeLink.props.href, "/pricing");
  const hint = panelTree.find((n) => n.props?.["data-workflow-generate-hint"] !== undefined);
  assert.match(text(hint), /Add a background demo clip first\./);
  assert.match(text(hint), /needs 8 AI credits/);
});

test("Track 2 & Track 3: Cutout step order, AI Studio Pro badge fix, Build Character nav button, Sidebar Demo Clips, Scheduling notice, and Settings collapse", () => {
  const composer = read("components/explore/talking-head-auto-composer.tsx");
  assert.match(composer, /data-cutout-step-order=\{isCutoutWorkflow \? "demo-first" : "script-first"\}/);
  assert.match(composer, /href="\/settings#business-context"/);
  assert.match(composer, /Upgrade to remix/);
  assert.match(composer, /const musicOverriddenByDemo = demoAudioMode === "original"/);

  const preview = read("components/explore/hook-workflow-preview.tsx");
  assert.match(preview, /cutoutDraftScriptByStyleRef/);
  assert.match(preview, /avatarBackgroundMedia\.some\(\(item\) => !item\.assetId\)/);
  assert.match(preview, /presentation=\{isCutoutWorkflow \? "compact" : "classic"\}/);

  const resultReview = read("components/explore/talking-head-result-review.tsx");
  assert.match(resultReview, /asset\.metadata\.model === "magi_2"/);

  const aiStudio = read("components/generation/ai-studio-workspace.tsx");
  assert.match(aiStudio, /isPaidPlan=\{Boolean\(subscription\?\.isActive && isPaidBillingPlan\(subscription\.planKey\)\)\}/);
  assert.match(aiStudio, /if \(state !== "pro" \|\| \(!isPaidPlan && !hasFreeCredits\)\)/);

  const characterWs = read("components/characters/character-workspace.tsx");
  assert.match(characterWs, /import \{ WorkflowNavigationButton \} from "@\/components\/layout\/workflow-navigation"/);
  assert.match(characterWs, /<WorkflowNavigationButton \/>/);

  const sidebar = read("components/layout/app-sidebar.tsx");
  assert.match(sidebar, /key: "library",\s+label: "Demo Clips",\s+href: "\/library\?tab=posts"/);
  assert.match(sidebar, /creditsLimit > 0 \?/);
  assert.match(sidebar, /AI credits · Paid plans/);

  const scheduling = read("components/scheduling/scheduling-workspace.tsx");
  assert.match(scheduling, /data-scheduling-free-plan-notice/);
  const freeTrial = read("lib/billing/free-trial.ts");
  assert.match(freeTrial, /trial\.startedAt === null\s*\?\s*"Instagram scheduling requires a paid plan\. Upgrade to schedule posts\."/);

  assert.equal(getWorkspaceRouteConfig("/settings")?.defaultSidebarCollapsed, true);
  assert.equal(getWorkspaceRouteConfig("/explore")?.defaultSidebarCollapsed, false);
});

test("Adversarial QA hardening: locked Cutout script API redaction, saved locked-ref guard, draft-ref reset, secondary remix gates, post-upgrade skeleton, and grid col-span-full", () => {
  const scriptApi = read("lib/explore/talking-head-script-api.ts");
  assert.match(scriptApi, /if \(dbRef\.workflow_recipe === "cutout_avatar" && requiresUpgrade\)/);
  assert.match(scriptApi, /const requiresUpgrade =\s*!subscription \|\| !\(subscription\.isActive && isPaidBillingPlan\(subscription\.planKey\)\)/);

  const preview = read("components/explore/hook-workflow-preview.tsx");
  assert.match(preview, /const autoReferenceLocked = Boolean\(/);
  assert.match(preview, /references\.cutoutLocked/);
  assert.match(preview, /if \(!reference \|\| reference\.mediaLocked\) return;/);
  assert.match(preview, /cutoutDraftScriptByStyleRef\.current = \{ talking: "", silent_reaction: "" \}/);

  const composer = read("components/explore/talking-head-auto-composer.tsx");
  assert.match(composer, /Upgrade to write 3 scripts/);
  assert.doesNotMatch(composer, /ownerId && remixEnabled \?\s*\(\s*<Button[\s\S]{0,200}data-cutout-tighten-script/);

  const hook = read("components/explore/use-talking-head-reference.ts");
  assert.match(hook, /staleRefetchAttemptedFor/);

  const refs = read("components/explore/talking-head-references.tsx");
  assert.match(refs, /isUnlimited && \(cutoutFeedLocked \|\| visibleItems\.some\(\(item\) => item\.mediaLocked\)\)/);

  const panel = read("components/explore/workflow-creation-panel.tsx");
  assert.match(panel, /data-workflow-upgrade-cta[\s\S]{0,160}col-span-full/);

  const scheduling = read("components/scheduling/scheduling-workspace.tsx");
  assert.match(scheduling, /trial\?\.status !== "active"/);
});
