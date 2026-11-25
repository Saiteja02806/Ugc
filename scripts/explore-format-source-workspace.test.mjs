import * as videoFeed from "../lib/explore/video-reference-feed.ts";
import { isPaidBillingPlan } from "../lib/billing/policy.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as remixSource from "../lib/explore/remix-source.ts";
import * as referenceTypes from "../lib/explore/recreate-types.ts";
import { createWallScheduleComposition } from "../lib/explore/wall-pending-composition.ts";

function load(path, imports) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, process: { env: { NODE_ENV: "development" } }, IntersectionObserver: class { constructor(callback) { this.callback = callback; } observe(node) { node.intersect = () => this.callback([{ isIntersecting: true }]); } disconnect() {} }, URLSearchParams, queueMicrotask, crypto: globalThis.crypto, window: imports.window, ResizeObserver: imports.ResizeObserver, requestAnimationFrame: fn => fn(), require(name) {
    if (name in imports) return imports[name];
    if (name.startsWith("@/components/") || name === "lucide-react") return new Proxy({}, { get: (_, key) => String(key) });
    throw new Error(`Unexpected import: ${name}`);
  } });
  return exports;
}
const policy = load("lib/explore/workflow-source-video.ts", {});
const mapper = load("lib/explore/format-video-source.ts", { "./workflow-source-video.ts": policy, "./remix-source.ts": remixSource });
const pagination = load("lib/explore/reference-pagination.ts", {});
const video = { id: "00000000-0000-4000-8000-000000000001", collection: "influencer", status: "ready", mimeType: "video/mp4", durationSeconds: 8,
  fileSizeBytes: 2000, title: "My saved clip", url: "/owned.mp4", ratio: "16:9", width: 1280, height: 720, metadata: {}, createdAt: "2026-10-08T00:00:00Z" };
function nodes(tree) { return Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === "object" ? [tree, ...nodes(tree.props?.children)] : []; }
function text(tree) { return Array.isArray(tree) ? tree.map(text).join(" ") : tree && typeof tree === "object" ? text(tree.props?.children) : typeof tree === "string" ? tree : ""; }
function harness(format, query = "", { local = true, selected = video, catalogue = [], subscription = { isActive: true, planKey: "growth" }, billingQuery = {}, backgroundCapability = { data: false, isFetching: false }, finalSlideshow, keyframeEnabled = false, creatorCatalogue = [] } = {}) {
  let cursor = 0, params = new URLSearchParams(query), columns = 5, resizeCallback, sourceInput;
  const slots = [], effects = [], queries = [], tokens = [], reads = [];
  const window = { location: { pathname: `/explore/${format}`, get search() { return `?${params}`; } }, history: { replaceState(_, __, url) { params = new URLSearchParams(url.split("?")[1]); } }, matchMedia: () => ({ matches: false }), getComputedStyle: () => ({ gridTemplateColumns: Array(columns).fill("200px").join(" ") }) };
  const source = { mode: "assets", source: selected, preview: selected ? { name: selected.title, url: selected.url, duration: selected.durationSeconds } : null,
    ready: Boolean(selected), dirty: Boolean(selected), busy: false, setMode(value) { source.mode = value; }, selectAsset(value) { accept(value, "assets"); return true; }, removeUpload() {}, chooseUpload: async () => false };
  function accept(value, mode, preview = { name: value?.title ?? "Local upload", url: value?.url ?? "blob:local-opening", duration: value?.durationSeconds ?? 8 }) {
    source.source = value; source.preview = preview; source.ready = true; source.mode = mode;
    sourceInput.onSelected(value, preview, mode);
  }
  const element = (type, props, key) => typeof type === "function" ? type(props) : { type, props, key };
  const jsx = { jsx: element, jsxs: element, Fragment: "fragment" };
  // JSX functions are called as module properties by the transpiled component.
  const imports = { window, "react-dom": { createPortal: value => value }, ResizeObserver: class { constructor(callback) { resizeCallback = callback; } observe() {} disconnect() {} }, "react/jsx-runtime": jsx, react: {
    useState(value) { const i = cursor++; if (!(i in slots)) slots[i] = typeof value === "function" ? value() : value; return [slots[i], next => { slots[i] = typeof next === "function" ? next(slots[i]) : next; }]; },
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; }, useCallback: fn => fn, useMemo: fn => fn(),
    useId: () => "workflow-controls-test",
    useEffect(callback, deps) {
      const i = cursor++, previous = slots[i];
      if (previous && deps !== undefined && previous.deps !== undefined && deps.length === previous.deps.length && deps.every((value, n) => Object.is(value, previous.deps[n]))) return;
      const next = { deps: deps?.slice(), cleanup: previous?.cleanup };
      slots[i] = next;
      effects.push(() => { previous?.cleanup?.(); next.cleanup = callback(); });
    },
  }, "next/dynamic": { default: loader => loader.toString().match(/module\.(FormatVideoEditor|FormatSlideshowEditor|WallSchedulePreview|FormatDemoSection|HookStartingFrameWorkspace)/)?.[1] ?? "generation-panel" }, "next/link": { default: "link" }, "next/navigation": { useSearchParams: () => params },
  "@base-ui/react/tabs": { Tabs: { Root: "tabs-root", List: "tablist", Tab: "tab", Panel: "tabpanel" } },
  "@tanstack/react-query": { useQuery(options) { queries.push(options); return options.queryKey[0] === "recreate-references" ? { data: catalogue } : {}; } },
  "@/contexts/auth-context": { useAuth: () => ({ user: { uid: "owner" }, loading: false }) },
  "@/components/explore/lazy-hook-starting-frame-workspace": { LazyHookStartingFrameWorkspace: "HookStartingFrameWorkspace" },
  "@/components/billing/use-billing-subscription": { useBillingSubscription: () => ({ data: subscription, isSuccess: true, isError: false, ...billingQuery }) },
  "@/lib/billing/free-video-pass-badge": { freeVideoPassShowsRemainingGeneration: () => false },
  "@/components/generation/use-ai-studio-access": { useAIStudioAccess: () => "pro" },
  "@/components/explore/use-workflow-source-video": { useWorkflowSourceVideo(input) { sourceInput = input; return source; } },
  "@/components/explore/lazy-hook-starting-frame-workspace": { LazyHookStartingFrameWorkspace: "HookStartingFrameWorkspace" },
  "@/components/explore/use-hook-composer-selection": { useHookComposerSelection() {
    const [frame, setFrame] = imports.react.useState(null);
    return { frame, setFrame, ready: true, error: null };
  } },
  "@/components/explore/use-creator-accounts": { useCreatorAccounts(_user, enabled) {
    const [selectedId, select] = imports.react.useState(null);
    const accounts = enabled ? creatorCatalogue : [];
    return { accounts, selectedId, select, account: accounts.find(account => account.id === selectedId),
      references: accounts.flatMap(account => account.items), loading: false, error: null, retry() {} };
  } },
  "@/components/explore/pending-schedule-panel": { useBackgroundScheduleAvailability: () => backgroundCapability },
  "@/components/explore/format-workspace.module.css": new Proxy({}, { get: (_, key) => key }),
  "@/lib/ai-studio/access-policy": { getAIStudioAccessMessage: () => "" }, "@/lib/explore/format-video-source": mapper,
  "@/lib/explore/remix-source": remixSource,
  "@/lib/explore/wall-pending-composition": { createWallScheduleComposition },
  "@/lib/ai-studio/media-client": { fetchAIStudioMediaAsset: async (...args) => { reads.push(args); return video; } },
  "@/lib/firebase/auth": { getCurrentUserIdToken: async owner => { tokens.push(owner); return "owner-token"; } },
  "@/worker/src/lib/explore-finishing-contract": { isExploreUuid: value => typeof value === "string" && /^[\da-f-]{36}$/i.test(value) },
  "@/lib/explore/video-reference-feed": videoFeed, "@/lib/billing/policy": { isPaidBillingPlan }, "./reference-feed-upgrade": { ReferenceFeedUpgrade: "ReferenceFeedUpgrade" },
  "@/lib/explore/hook-vocal-reaction-references": { isHookVocalReactionId: () => false },
    "@/lib/explore/recreate-types": referenceTypes,
  "@/lib/explore/reference-pagination": pagination,
  "@/lib/explore/local-hook-starting-frame-preview": { LOCAL_HOOK_PREVIEW_OWNER_ID: "local-preview-owner", createLocalHookStartingFramePreviewRuntime: () => ({ generationDisabledReason: "Local source preview only" }) },
  "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
  };
  imports.react.useLayoutEffect = imports.react.useEffect;
  const mod = load("components/explore/format-workspace.tsx", imports);
  return { source, accept, queries, tokens, reads, params: () => params, resize(count) { columns = count; resizeCallback?.(); }, render() {
    cursor = 0;
    const tree = mod.FormatWorkspace({ format, previewReferences: local ? catalogue : undefined, previewFinalSlideshow: finalSlideshow, hookStartingFramePreparationEnabled: keyframeEnabled });
    for (const commit of effects.splice(0)) commit();
    return tree;
  } };
}

const catalogue = Array.from({ length: 90 }, (_, index) => ({ id: `wall-${index}`, format: "wall_text", title: `Productivity ${index + 1}`, category: index < 45 ? "productivity" : "other", slides: [], posterUrl: "/poster.jpg", videoUrl: "/reference.mp4" }));

test("Free preview stays at six across Hook, Text on screen, and Slideshow through view controls and resize while paid browses all", () => {
  const subscription = { isActive: false, planKey: "free", freeVideoPass: { available: true } };
  const billingQuery = { isFetching: false, isFetchedAfterMount: false };
  const hooks = catalogue.slice(0, 30).map((value, index) => ({ ...value, id: `hook-${index}`, format: "hook", sourceUrl: `https://www.tiktok.com/@creator/video/${10000 + index}`, viewCount: index * 100 }));
  const h = harness("hook", "refId=hook-0&hookFrameDraft=00000000-0000-4000-8000-000000000002&hookRecreation=starting_image", { local: false, selected: null, catalogue: hooks, subscription, billingQuery, keyframeEnabled: true });
  const cards = () => nodes(h.render()).filter(node => node.type === "ReferenceCard");
  const filter = () => nodes(h.render()).find(node => node.type === "FilterMenu");
  assert.equal(cards().length, 6);
  assert.deepEqual(cards().map(node => node.props.reference.id), hooks.slice(-6).reverse().map(value => value.id));
  const originalSet = new Set(cards().map(node => node.props.reference.id));
  filter().props.views.onSort("lowest");
  assert.deepEqual(new Set(cards().map(node => node.props.reference.id)), originalSet);
  h.resize(6); assert.equal(cards().length, 6);
  assert.equal(nodes(h.render()).some(node => node.props?.["data-reference-scroll-end"] !== undefined), false);
  assert.ok(nodes(h.render()).some(node => node.type === "ReferenceFeedUpgrade"));
  filter().props.views.onFilter("unavailable"); assert.equal(cards().length, 0);
  filter().props.onClear(); assert.equal(cards().length, 6);
  assert.equal(nodes(h.render()).find(node => node.type === "HookStartingFrameWorkspace").props.reference.id, "hook-0", "saved reference outside discovery remains recoverable");
  subscription.isActive = true; subscription.planKey = "growth";
  assert.ok(cards().length > 6);
  billingQuery.isFetching = true;
  assert.equal(cards().length, 6, "cached paid plan is bounded while revalidating");
  assert.equal(nodes(h.render()).find(node => node.type === "ReferenceFeedUpgrade").props.loading, true);
  subscription.isActive = false; subscription.planKey = "free";
  billingQuery.isFetching = false;
  assert.equal(cards().length, 6, "downgrade cannot reveal more on completion");
  subscription.isActive = true; subscription.planKey = "growth";
  assert.ok(cards().length > 6, "confirmed paid access restores the full feed");
  billingQuery.isFetchedAfterMount = true; billingQuery.isFetching = true;
  assert.ok(cards().length > 6, "child source refetch does not collapse/remount the verified paid feed");
  subscription.isActive = false; subscription.planKey = "free";
  billingQuery.isFetching = false;
  assert.equal(cards().length, 6, "later authoritative downgrade still caps discovery");
  for (const format of ["wall_text", "slideshow"]) {
    const sibling = harness(format, "", { selected: null, catalogue: hooks.map(value => ({ ...value, format })), subscription: { isActive: false, planKey: "free" } });
    assert.equal(nodes(sibling.render()).filter(node => node.type === "ReferenceCard").length, 6);
    assert.equal(nodes(sibling.render()).some(node => node.type === "ReferenceFeedUpgrade"), true);
    const paidSibling = harness(format, "", { selected: null, catalogue: hooks.map(value => ({ ...value, format })), subscription: { isActive: true, planKey: "starter" } });
    assert.ok(nodes(paidSibling.render()).filter(node => node.type === "ReferenceCard").length > 6);
    assert.equal(nodes(paidSibling.render()).some(node => node.type === "ReferenceFeedUpgrade"), false);
  }
});

test("Hook Video hides Recreate the account menu while preserving restored creator drafts and Slideshow creator accounts", () => {
  const sharedHook = { id: "normal-hook", format: "hook", title: "Hook", slides: [], posterUrl: "/normal.png", videoUrl: "/normal.mp4" };
  const hookAccounts = [1, 2].map(number => ({ id: `creator-account-${number}`, label: `Creator Account ${number}`,
    items: Array.from({ length: 6 }, (_, index) => ({ ...sharedHook, id: `creator-account-${number}-0${index + 1}`, creatorAccountId: `creator-account-${number}`, videoUrl: `blob:creator-${number}-${index}` })) }));
  const hookHarness = harness("hook", "", { local: false, selected: null, catalogue: [sharedHook], keyframeEnabled: true, creatorCatalogue: hookAccounts });
  assert.equal(nodes(hookHarness.render()).find(node => node.type === "CreatorAccountMenu"), undefined);
  assert.deepEqual(nodes(hookHarness.render()).filter(node => node.type === "ReferenceCard").map(node => node.props.reference.id), [sharedHook.id]);

  // Restoring a historical creator-account Hook reference still resolves cleanly even while the menu is hidden.
  const restoredHook = harness("hook", "refId=creator-account-1-03&hookFrameDraft=00000000-0000-4000-8000-000000000002&hookRecreation=starting_image", { local: false, selected: null, catalogue: [sharedHook], keyframeEnabled: true, creatorCatalogue: hookAccounts });
  assert.equal(nodes(restoredHook.render()).find(node => node.type === "CreatorAccountMenu"), undefined);
  assert.equal(nodes(restoredHook.render()).find(node => node.type === "HookStartingFrameWorkspace").props.reference.id, "creator-account-1-03");

  // Slideshow retains its CreatorAccountMenu switching cleanly.
  const sharedSlide = { id: "normal-slide", format: "slideshow", title: "Slide", slides: [{ id: "s1", url: "/s1.png" }], posterUrl: "/s1.png", videoUrl: "" };
  const slideAccounts = [1, 2].map(number => ({ id: `creator-slideshow-${number}`, label: `Slideshow Account ${number}`,
    items: Array.from({ length: 3 }, (_, index) => ({ ...sharedSlide, id: `creator-slideshow-${number}-0${index + 1}`, creatorAccountId: `creator-slideshow-${number}` })) }));
  const slideHarness = harness("slideshow", "", { local: false, selected: null, catalogue: [sharedSlide], creatorCatalogue: slideAccounts });
  const slideCards = () => nodes(slideHarness.render()).filter(node => node.type === "ReferenceCard");
  const slideMenu = () => nodes(slideHarness.render()).find(node => node.type === "CreatorAccountMenu");
  assert.ok(slideMenu(), "Slideshow keeps CreatorAccountMenu");
  assert.deepEqual(slideCards().map(node => node.props.reference.id), [sharedSlide.id]);
  slideMenu().props.onSelect(slideAccounts[0].id);
  assert.deepEqual(slideCards().map(node => node.props.reference.id), slideAccounts[0].items.map(item => item.id));
  slideMenu().props.onSelect(null);
  assert.deepEqual(slideCards().map(node => node.props.reference.id), [sharedSlide.id]);
});

test("Wall frontend rejects retired cards from stale responses and direct reference URLs", () => {
  const stale = ["explore-wall-text-08", "explore-wall-text-09"].map(id => ({ ...catalogue[0], id }));
  for (const local of [false, true]) {
    const h = harness("wall_text", "refId=explore-wall-text-08", { local, selected: null, catalogue: [...stale, catalogue[0]] });
    const tree = h.render();
    assert.deepEqual(nodes(tree).filter(node => node.type === "ReferenceCard").map(node => node.props.reference.id), ["wall-0"]);
    assert.equal(nodes(tree).some(node => node.props?.styleVideo?.id === "explore-wall-text-08"), false);
  }
});
test("Slideshow Create Your Slides reuses the current editor sequence and keeps generation results separately reachable", () => {
  const h = harness("slideshow", "", { selected: null });
  nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach((n, index) => n.props.ref({ clientWidth: 0, index }));
  const editor = () => nodes(h.render()).find(n => n.type === "FormatSlideshowEditor");
  const workflow = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView.workflow;
  const select = label => nodes(h.render()).find(n => n.type === "button" && text(n) === label).props.onClick();
  select("Your Slides");
  const overview = editor();
  assert.equal(overview.props.active, false, "Create keeps generation instructions in its sidebar");
  assert.equal(overview.props.previewActive, true);
  assert.equal(nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function")[overview.props.resultsTarget.index].props.hidden, false);
  assert.equal(overview.props.previewActions, undefined, "Your slideshow header does not show a redundant Generated slides button");
  workflow().onGenerationStart(); workflow().onBusyChange(true);
  assert.equal(editor().props.previewActive, false, "Starting or recovering generation reveals progress and results");
  assert.equal(nodes(h.render()).find(n => n.type === "generation-panel").props.active, true);
  select("Your Slides"); assert.equal(editor().props.previewActive, false);
  workflow().onBusyChange(false);
  workflow().onIdleEmpty();
  editor().props.onEdit();
  assert.equal(editor().props.active, true);
  assert.equal(editor().props.previewActive, true);
  assert.equal(editor().key, overview.key);
  assert.equal(editor().props.resultsTarget, overview.props.resultsTarget, "Both views use one portal and one draft owner");
  editor().props.onBackToPreview();
  assert.equal(editor().props.active, false); assert.equal(editor().props.previewActive, true);
  editor().props.onRegenerate(0, { id: "owned-image" });
  assert.equal(editor().props.previewActive, true, "Recreation keeps the slide workspace visible");
  assert.equal(editor().props.active, true);
  nodes(h.render()).find(n => n.type === "Dialog" && n.props.open).props.onOpenChange(false);
  editor().props.onBackToPreview();
  select("References"); assert.equal(editor().props.previewActive, false);
});

test("A recovered slideshow job opens generated results before the current sequence overview", () => {
  const h = harness("slideshow", "explore-slideshowJob=recover-job", { selected: null });
  assert.equal(nodes(h.render()).find(n => n.type === "FormatSlideshowEditor").props.previewActive, false);
  nodes(h.render()).find(n => n.type === "button" && text(n) === "Your Slides").props.onClick();
  assert.equal(nodes(h.render()).find(n => n.type === "FormatSlideshowEditor").props.previewActive, false);
});

test("Slideshow restores saved work once without replacing the sequence or leaving Edit/Schedule", () => {
  const h = harness("slideshow", "", { selected: null });
  nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach((n, index) => n.props.ref({ clientWidth: 0, index }));
  const workflow = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView.workflow;
  const editor = () => nodes(h.render()).find(n => n.type === "FormatSlideshowEditor");
  workflow().onGenerationRestore();
  assert.equal(editor().props.previewActive, false);
  nodes(h.render()).find(n => n.type === "button" && text(n) === "Your Slides").props.onClick();
  assert.equal(editor().props.previewActive, false, "The recovered results remain visible on tab return");
  editor().props.onEdit(); workflow().onGenerationRestore();
  assert.equal(editor().props.active, true, "Restoration cannot leave an active editor");
  const saved = harness("slideshow", "step=edit&slideshowId=00000000-0000-4000-8000-000000000001", { selected: null });
  nodes(saved.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach((n, index) => n.props.ref({ clientWidth: 0, index }));
  nodes(saved.render()).find(n => n.type === "generation-panel").props.recreateView.workflow.onGenerationRestore();
  assert.equal(nodes(saved.render()).find(n => n.type === "FormatSlideshowEditor").props.active, true);
});

test("Hook Create Your videos shows the same two-clip overview as Demo even before an opening is selected", () => {
  const h = harness("hook", "", { selected: null }); h.source.mode = "generate";
  let tree = h.render();
  const stage = view => nodes(view).find(n => n.props?.["aria-label"] === "Clip previews and editor");
  nodes(tree).find(n => n.type === "button" && text(n) === "Your videos").props.onClick(); tree = h.render();
  assert.equal(stage(tree).props.hidden, false);
  assert.match(text(stage(tree)), /Your videos.*Hook video/s);
  const demo = nodes(tree).find(n => n.type === "FormatDemoSection");
  assert.equal(demo.props.editPreviewActive, true, "Demo's actual empty/selected card renders in Create too");
  assert.equal(demo.props.active, false, "Its setup/sidebar still belongs to the Demo tab");
  assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "create");
  const demoTarget = demo.props.editResultsTarget;
  nodes(tree).find(n => n.type === "FormatDemoSection").props.onSelectionChange(true);
  nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("demo"); tree = h.render();
  assert.equal(stage(tree).props.hidden, false);
  assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").key, demo.key);
  assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.editResultsTarget, demoTarget);
  nodes(tree).find(n => n.type === "tabs-root").props.onValueChange("create"); tree = h.render();
  assert.equal(stage(tree).props.hidden, false);
  assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.editPreviewActive, true);
  nodes(tree).find(n => n.type === "button" && text(n) === "References").props.onClick();
  assert.equal(stage(h.render()).props.hidden, true);
});
test("Hook's empty overview omits the generated-video shortcut and allows returning during generation", () => {
  const h = harness("hook", "", { selected: null }); h.source.mode = "generate";
  nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach(n => n.props.ref({ clientWidth: 0 }));
  const stage = () => nodes(h.render()).find(n => n.props?.["aria-label"] === "Clip previews and editor");
  const workflow = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView.workflow;
  nodes(h.render()).find(n => n.type === "button" && text(n) === "Your videos").props.onClick();
  assert.equal(nodes(h.render()).some(n => n.type === "Button" && text(n) === "Generated videos"), false);
  workflow().onGenerationStart(); workflow().onBusyChange(true);
  assert.equal(stage().props.hidden, true, "Starting generation reveals its progress");
  nodes(h.render()).find(n => n.type === "button" && text(n) === "Your videos").props.onClick();
  assert.equal(stage().props.hidden, false, "Explicit Your videos selection returns to the clip overview while polling continues");
  assert.equal(nodes(h.render()).some(n => n.type === "Button" && text(n) === "Generated videos"), false);
});
test("Hook's top Videos action closes either clip editor without navigating or remounting drafts", () => {
  const h = harness("hook", "step=demo"); h.render(); h.accept(video, "assets");
  for (const target of ["opening", "demo"]) {
    let tree = h.render();
    const opening = nodes(tree).find(n => n.type === "FormatVideoEditor");
    const demo = nodes(tree).find(n => n.type === "FormatDemoSection");
    (target === "opening" ? opening : demo).props.onEdit(); tree = h.render();
    const header = nodes(tree).find(n => n.type === "header");
    assert.equal(nodes(header).some(n => n.type === "link" && text(n) === "Explore"), true);
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props["data-editing"], true);
    nodes(header).find(n => n.props?.["aria-label"] === "Back to videos overview").props.onClick(); tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props["data-editing"], false);
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").key, opening.key);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").key, demo.key);
    assert.equal(h.params().get("editVideoId"), video.id);
    assert.equal(nodes(tree).some(n => n.props?.["aria-label"] === "Back to videos overview"), false);
  }
});
test("Hook opening and demo editors put actions in their compact header, without a bottom action row", () => {
  const h = harness("hook", "step=demo"); h.render(); h.accept(video, "assets");
  for (const target of ["opening", "demo"]) {
    let tree = h.render();
    nodes(tree).find(n => n.type === (target === "opening" ? "FormatVideoEditor" : "FormatDemoSection")).props.onEdit();
    tree = h.render();
    const stage = nodes(tree).find(n => n.props?.["aria-label"] === "Clip previews and editor");
    const header = nodes(stage).find(n => n.type === "header");
    const actions = nodes(stage).filter(n => n.props?.["aria-label"] === "Clip edit action");
    assert.equal(actions.length, 1); assert.ok(nodes(header).includes(actions[0])); assert.equal(actions[0].props.hidden, false);
    assert.equal(nodes(stage).filter(n => n.type === "h2").length, 1);
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onBackToPreview();
  }
});

test("Wall's actual workflow keeps edit actions above its tools and hides the legacy bottom footer", () => {
  const h = harness("wall_text", "step=edit");
  h.render(); h.accept(video, "assets");
  nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("edit");
  const tree = h.render(), aside = nodes(tree).find(n => n.type === "aside");
  const toolbar = nodes(aside).find(n => n.props?.["aria-label"] === "Text on screen edit actions");
  const footer = nodes(aside).find(n => n.type === "footer");
  assert.equal(toolbar.props.hidden, false); assert.equal(footer.props.hidden, true);
  assert.equal(nodes(footer).some(n => n.props?.ref === toolbar.props.ref), false);
  const editor = nodes(tree).find(n => n.type === "FormatVideoEditor");
  assert.ok(editor); assert.equal(editor.props.active, true);
});

test("full-duration single text is enabled only on the Hook workflow opening, never its demo or Wall", () => {
  for (const format of ["hook", "wall_text"]) {
    const h = harness(format); h.render(); h.accept(video, "assets");
    const tree = h.render(), opening = nodes(tree).find(n => n.type === "FormatVideoEditor");
    assert.equal(opening.props.fullDurationHookText, format === "hook");
    const demo = nodes(tree).find(n => n.type === "FormatDemoSection");
    if (demo) assert.equal(demo.props.fullDurationHookText, undefined);
  }
});

test("Hook Change chooses replacement assets in place, with cancellation and failed upload preserving the current clips", async () => {
  const h = harness("hook", "step=demo"); h.render(); h.accept(video, "assets");
  const current = () => nodes(h.render()).find(n => n.type === "FormatVideoEditor");
  const change = () => nodes(current().props.previewActions).find(n => n.type === "WorkflowClipSourceActions");
  const key = current().key;
  const demoKey = nodes(h.render()).find(n => n.type === "FormatDemoSection").key;
  change().props.onChooseAssets();
  let picker = nodes(h.render()).find(n => n.type === "WorkflowVideoAssetPicker");
  assert.equal(picker.props.open, true); picker.props.onOpenChange(false);
  assert.equal(current().key, key); assert.equal(h.source.mode, "assets");
  h.source.chooseUpload = async () => false;
  assert.equal(await change().props.onUpload({ name: "bad.mp4" }), false);
  assert.equal(current().key, key); assert.match(text(current().props.previewActions), /could not be added/);
  change().props.onChooseAssets(); picker = nodes(h.render()).find(n => n.type === "WorkflowVideoAssetPicker");
  const replacement = { ...video, id: "00000000-0000-4000-8000-000000000055", url: "/replacement.mp4" };
  assert.equal(picker.props.onSelect(replacement), true); picker.props.onOpenChange(false);
  assert.equal(current().props.video.url, replacement.url);
  const tree = h.render();
  assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
  assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").key, demoKey);
});
test("Wall without a clip keeps its source controls and reference gallery available", () => {
  for (const query of ["", "step=edit", "section=edit", "step=demo"]) {
    const h = harness("wall_text", query, { selected: null, catalogue });
    let tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "create");
    nodes(tree).find(n => n.type === "tabs-root").props.onValueChange("edit");
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "create");
    assert.ok(nodes(tree).some(n => n.type === "WorkflowVideoSourceSection"));
    assert.ok(nodes(tree).some(n => n.type === "ReferenceCard"));
    assert.equal(nodes(tree).some(n => n.props?.["aria-label"] === "Text on screen edit setup"), false);
  }
});

test("a saved Demo entry opens its own editor and returns to the Demo screen", () => {
  const h = harness("hook", `demoId=${video.id}&step=demo`, { local: false });
  const tree = h.render(), editor = nodes(tree).find(n => n.type === "FormatDemoSection");
  assert.equal(editor.props.contentDemoId, video.id); assert.equal(editor.props.editActive, true);
  assert.ok(nodes(tree).some(n => n.props?.["aria-label"] === "Back to videos overview"));
  const back = nodes(tree).find(n => n.type === "link" && text(n) === "Demo");
  assert.equal(back.props.href, "/library?tab=posts");
  assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
});


for (const format of ["hook", "wall_text"]) {
  if (format === "hook") test(`${format}: background scheduling enters Schedule with exact raw composition and no export requests`, () => {
    const h = harness(format, "", { local: false, backgroundCapability: { data: true, isFetching: false } });
    h.render(); h.accept(video, "assets");
    const composition = { signature: "exact-snapshot", sourceId: video.id, draft: { sourceAssetId: video.id }, error: null };
    nodes(h.render()).find(n => n.type === "FormatDemoSection").props.onPendingCompositionChange(composition);
    nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("schedule");
    const tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.pendingComposition, composition);
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.prepareRequest, 0);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.prepareRequest, 0);
  });
  test(`${format}: entering Schedule while capability loads starts no render and falls back only after the reply`, async () => {
    const backgroundCapability = { data: undefined, isFetching: true };
    const h = harness(format, "", { local: false, backgroundCapability });
    h.render(); h.accept(video, "assets");
    nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("schedule");
    assert.equal(nodes(h.render()).find(n => n.type === "FormatVideoEditor").props.prepareRequest, 0);
    backgroundCapability.data = false; backgroundCapability.isFetching = false;
    h.render(); await Promise.resolve();
    assert.equal(nodes(h.render()).find(n => n.type === "FormatVideoEditor").props.prepareRequest, 1);
  });
}
test("slideshow context supports all, subsets and zero without sending unchecked slides, then resets for a new reference", () => {
  const refs = ["first", "second"].map(id => ({ id, format: "slideshow", title: id, slides: Array.from({ length: 6 }, (_, index) => ({ id: `${id}-${index}`, url: `https://storage.test/${id}-${index}.png` })) }));
  const h = harness("slideshow", "refId=first", { catalogue: refs });
  nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach(n => n.props.ref({ clientWidth: 0 }));
  const view = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView;
  assert.deepEqual(Array.from(view().referenceImageUrls), [refs[0].slides[0].url]);
  view().contextBanner.props.onSelectionChange(["first-1", "first-4"], 4);
  assert.deepEqual(Array.from(view().referenceImageUrls), [refs[0].slides[1].url, refs[0].slides[4].url]);
  assert.equal(view().referenceImageUrl, refs[0].slides[1].url);
  assert.equal(view().slideshowSlideCount, 2);
  nodes(h.render()).find(n => n.type === "FormatSlideshowEditor").props.onRegenerate(2, { id: video.id, url: "https://owned.test/generated.png" });
  assert.equal(view().referenceImageUrls, undefined, "Single-slide recreation uses only its owned target");
  assert.equal(view().referenceImageAssetId, video.id);
  assert.equal(view().slideshowSlideCount, undefined);
  nodes(h.render()).find(n => n.type === "Dialog" && n.props.open).props.onOpenChange(false);
  view().contextBanner.props.onSelectionChange(refs[0].slides.map(slide => slide.id));
  assert.equal(view().referenceImageUrls.length, 6);
  view().contextBanner.props.onSelectionChange([]);
  assert.equal(view().referenceImageUrl, undefined);
  assert.equal(view().referenceImageUrls.length, 0);
  nodes(h.render()).find(n => n.type === "ReferenceCard" && n.props.reference.id === "second").props.onRecreate();
  assert.deepEqual(Array.from(view().referenceImageUrls), [refs[1].slides[0].url]);
  view().contextBanner.props.onRemove();
  assert.equal(view().referenceImageUrl, undefined);
  assert.equal(view().referenceImageUrls.length, 0);
});

test("changing the slideshow reference keeps the chosen face but flags obsolete slide marks", () => {
  const refs = ["first", "second"].map(id => ({ id, format: "slideshow", title: id, slides: Array.from({ length: 6 }, (_, index) => ({ id: `${id}-${index}`, url: `https://storage.test/${id}-${index}.png` })) }));
  const h = harness("slideshow", "refId=first", { catalogue: refs });
  nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach(n => n.props.ref({ clientWidth: 0 }));
  const view = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView;
  view().contextBanner.props.onSelectionChange(["first-1"]);
  view().slideshowFaceSwap.onInfluencerChange({ id: "face-1", url: "https://owned.test/face.png", title: "Person" });
  view().slideshowFaceSwap.onSlideIdsChange(["first-1"]);
  assert.deepEqual(Array.from(view().slideshowFaceSwap.slideIds), ["first-1"]);
  assert.equal(view().slideshowFaceSwap.stale, false);

  nodes(h.render()).find(n => n.type === "ReferenceCard" && n.props.reference.id === "second").props.onRecreate();
  assert.equal(view().slideshowFaceSwap.influencer.id, "face-1", "the chosen face is kept");
  assert.deepEqual(Array.from(view().slideshowFaceSwap.slideIds), [], "old deck marks do not carry over");
  assert.equal(view().slideshowFaceSwap.stale, true, "the composer must explain why nothing will be swapped");

  view().contextBanner.props.onSelectionChange(["second-1"]);
  view().slideshowFaceSwap.onSlideIdsChange(["second-1"]);
  assert.deepEqual(Array.from(view().slideshowFaceSwap.slideIds), ["second-1"]);
  assert.equal(view().slideshowFaceSwap.stale, false, "re-marking the new deck clears the flag");
});

test("video references mix both platforms before scroll expansion and retain single-platform filtering", () => {
  for (const format of ["hook", "wall_text"]) {
    const items = ["instagram", "tiktok"].flatMap(sourcePlatform => Array.from({ length: 16 }, (_, i) => ({
      id: `${sourcePlatform}-${i}`, format, sourcePlatform, title: `${sourcePlatform} ${i}`, slides: [],
      videoUrl: `https://media.test/${sourcePlatform}-${i}.mp4`, posterUrl: "/poster.jpg",
    })));
    const h = harness(format, "", { local: true, selected: null, catalogue: items });
    const cards = () => nodes(h.render()).filter(n => n.type === "ReferenceCard").map(n => n.props.reference);
    const first = cards();
    assert.ok(first.length > 2 && first.length < items.length);
    first.forEach((item, i) => assert.equal(item.sourcePlatform, i % 2 ? "tiktok" : "instagram"));
    const end = {}; nodes(h.render()).find(n => n.props?.["data-reference-scroll-end"] !== undefined).props.ref(end); end.intersect();
    const expanded = cards(); assert.ok(expanded.length > first.length);
    assert.deepEqual(expanded.slice(0, first.length).map(item => item.id), first.map(item => item.id));
    nodes(h.render()).find(n => n.type === "FilterMenu").props.onToggle("tiktok", true);
    assert.ok(cards().every(item => item.sourcePlatform === "tiktok"));
    nodes(h.render()).find(n => n.type === "FilterMenu").props.onClear();
    assert.deepEqual(cards().slice(0, first.length).map(item => item.id), first.map(item => item.id));
  }
});

test("reference batches fill complete rows at different column counts until the catalogue ends", () => {
  for (const columns of [1, 2, 3, 4, 5, 6, 7]) {
    const h = harness("wall_text", "", { selected: null, catalogue });
    let tree = h.render();
    nodes(tree).find(n => n.type === "div" && typeof n.props?.ref === "function" && nodes(n.props.children).some(child => child.type === "ReferenceCard")).props.ref({ clientWidth: 1000 });
    h.resize(columns);
    for (let page = 0; page < 12; page++) {
      tree = h.render();
      const cards = nodes(tree).filter(n => n.type === "ReferenceCard");
      assert.equal(new Set(cards.map(n => n.props.reference.id)).size, cards.length);
      assert.ok(cards.every(n => n.props.hideCaption === true));
      if (cards.length < catalogue.length) assert.equal(cards.length % columns, 0, `Incomplete row at ${columns} columns`);
      assert.equal(nodes(tree).some(n => n.type === "Button" && text(n) === "Show more references"), false);
      if (cards.length === catalogue.length) break;
      const end = {}; nodes(tree).find(n => n.props?.["data-reference-scroll-end"] !== undefined).props.ref(end); end.intersect();
    }
    assert.equal(nodes(h.render()).filter(n => n.type === "ReferenceCard").length, 90);
  }
});

test("a saved slideshow link opens Edit slides with its exact Library identity", () => {
  const itemId = "11111111-1111-4111-8111-111111111111";
  const h = harness("slideshow", `step=edit&slideshowId=${itemId}`);
  const editor = nodes(h.render()).find(node => node.type === "FormatSlideshowEditor");
  assert.equal(editor.props.libraryItemId, itemId); assert.equal(editor.props.active, true);
});

test("reference resizing preserves revealed items and filter changes restart with complete rows", () => {
  const h = harness("wall_text", "", { selected: null, catalogue });
  let tree = h.render(); nodes(tree).find(n => n.type === "div" && typeof n.props?.ref === "function" && nodes(n.props.children).some(child => child.type === "ReferenceCard")).props.ref({ clientWidth: 1000 });
  tree = h.render(); assert.equal(nodes(tree).filter(n => n.type === "ReferenceCard").length, 15);
  const end = {}; nodes(tree).find(n => n.props?.["data-reference-scroll-end"] !== undefined).props.ref(end); end.intersect();
  h.resize(4); tree = h.render(); assert.equal(nodes(tree).filter(n => n.type === "ReferenceCard").length, 32);
  h.resize(5); tree = h.render(); assert.equal(nodes(tree).filter(n => n.type === "ReferenceCard").length, 35);
  nodes(tree).find(n => n.type === "FilterMenu").props.onToggle("other", true);
  tree = h.render(); nodes(tree).find(n => n.type === "div" && typeof n.props?.ref === "function" && nodes(n.props.children).some(child => child.type === "ReferenceCard")).props.ref({ clientWidth: 1000 });
  tree = h.render(); const cards = nodes(tree).filter(n => n.type === "ReferenceCard");
  assert.equal(cards.length, 15); assert.ok(cards.every(n => n.props.reference.category === "other"));
});

test("Hook references use overlay actions while slideshow keeps its caption", () => {
  for (const format of ["hook", "slideshow"]) {
    const tree = harness(format, "", { selected: null, catalogue: [{ ...catalogue[0], format }] }).render();
    const card = nodes(tree).find(n => n.type === "ReferenceCard");
    assert.equal(card.props.hideCaption, false);
    assert.equal(card.props.overlayActions, format === "hook");
  }
});

test("all three workflow return links prefetch the complete Explore menu", () => {
  for (const format of ["hook", "wall_text", "slideshow"]) {
    const tree = harness(format, "", { selected: null }).render();
    const back = nodes(tree).find(n => n.type === "link" && n.props["aria-label"] === "Back to Explore");
    assert.equal(back.props.href, "/explore?preview=1");
    assert.equal(back.props.prefetch, true);
  }
});

// Demo and the two-clip overview belong to Hook; Wall has a single Edit stage.
for (const format of ["hook"]) {
  test(`${format}: compact workflow controls can be revealed without replacing either clip editor`, () => {
    const h = harness(format); h.render(); h.accept(video, "assets");
    let tree = h.render();
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onSelectionChange(true);
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onEdit();
    tree = h.render();
    const openingKey = nodes(tree).find(n => n.type === "FormatVideoEditor").key;
    const demoKey = nodes(tree).find(n => n.type === "FormatDemoSection").key;
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props["data-editing"], true);
    assert.equal(nodes(tree).find(n => n.props?.["aria-label"] === "Creation views").props.hidden, true);
    const reveal = nodes(nodes(tree).find(n => n.props?.["aria-label"] === "Workspace panels")).find(n => n.type === "Button" && text(n) === "Controls");
    assert.equal(reveal.props["aria-pressed"], false);
    assert.equal(reveal.props["aria-controls"], nodes(tree).find(n => n.type === "aside").props.id);
    reveal.props.onClick();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props["data-controls-expanded"], true);
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").key, openingKey);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").key, demoKey);
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.editingActive, true);
    nodes(tree).find(n => n.type === "Button" && text(n).trim() === "Back to editor").props.onClick();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props["data-controls-expanded"], false);
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onBackToPreview();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props["data-editing"], false);
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").key, openingKey);
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onEdit();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props["data-controls-expanded"], false);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").key, demoKey);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.editActive, true);
  });
  test(`${format}: generation progress and generated choices stay reachable after a clip is selected`, () => {
    const h = harness(format); h.render(); h.accept(video, "generate");
    nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach(n => n.props.ref({ clientWidth: 0 }));
    const stage = () => nodes(h.render()).find(n => n.props?.["aria-label"] === "Clip previews and editor");
    const generation = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView.workflow;
    assert.equal(stage().props.hidden, false);
    const editorKey = nodes(h.render()).find(n => n.type === "FormatVideoEditor").key;
    assert.equal(nodes(h.render()).some(n => n.type === "Button" && text(n) === "Generated videos"), false);
    generation().onGenerationStart();
    assert.equal(stage().props.hidden, true);
    nodes(h.render()).find(n => n.type === "button" && text(n) === "Your videos").props.onClick();
    assert.equal(stage().props.hidden, false);
    generation().onGenerationStart();
    assert.equal(stage().props.hidden, true, "Existing clips must not hide generation results/progress");
    assert.equal(nodes(h.render()).find(n => n.type === "FormatVideoEditor").key, editorKey);
    generation().onSelectVideo({ id: "new-result", mediaAssetId: video.id, url: "/new.mp4", title: "New result", durationSeconds: 8 });
    assert.equal(stage().props.hidden, false);
    assert.equal(nodes(h.render()).find(n => n.type === "tabs-root").props.value, "create");
    assert.equal(nodes(h.render()).find(n => n.type === "FormatVideoEditor").props.video.url, "/new.mp4");
  });
  test(`${format}: saving the combined video retains editable clip cards and exact final output`, () => {
    const h = harness(format); h.render(); h.accept(video, "assets");
    let tree = h.render();
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onSelectionChange(true);
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onSaved({ id: "opening", kind: "media_asset", url: "/opening.mp4", title: "Opening" });
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onContinue();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.props?.["aria-label"] === "Clip previews and editor").props.hidden, false);
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onSaved({ id: "joined", kind: "media_asset", url: "/joined.mp4", title: "Joined" });
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.props?.["aria-label"] === "Clip previews and editor").props.hidden, false, "Saving a combined video cannot remove the clip edit entry points");
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.active, true);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.editPreviewActive, true);
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output.id, "joined");
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onEdit();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.props?.["aria-label"] === "Clip previews and editor").props.hidden, false);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.editActive, true);
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onDirty();
    assert.equal(nodes(h.render()).find(n => n.type === "FormatSchedulePanel").props.output, null);
  });
  test(`${format}: Schedule recovery returns to previews and cannot activate a removed Edit tab`, () => {
    const h = harness(format, "", { selected: null });
    nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("schedule");
    nodes(h.render()).find(n => n.type === "FormatDemoSection").props.onContinue();
    nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("create");
    const tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "create");
    assert.ok(nodes(tree).find(n => n.type === "WorkflowVideoSourceSection"));
    nodes(tree).find(n => n.type === "tabs-root").props.onValueChange("edit");
    assert.equal(nodes(h.render()).find(n => n.type === "tabs-root").props.value, "create");
    assert.equal(nodes(h.render()).some(n => n.type === "tabpanel" && n.props.value === "edit"), false);
  });
  test(`${format}: an opening finished with background audio is shown and scheduled without a Demo`, () => {
    const h = harness(format); h.render(); h.accept(video, "assets");
    let tree = h.render();
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onSaved({ id: "opening", kind: "media_asset", url: "/opening.mp4", title: "Opening" });
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onContinue();
    tree = h.render();
    const final = { id: "with-music", kind: "media_asset", url: "/with-music.mp4", title: "Final with music" };
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onSaved(final);
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.props?.["aria-label"] === "Clip previews and editor").props.hidden, false, "A saved audio mix must not replace the opening's edit entry point");
    assert.deepEqual(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, final);
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onDirty();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.props?.["aria-label"] === "Clip previews and editor").props.hidden, false);
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, null);
  });
  test(`${format}: Back to Edit after preparation retains both clip editors and the final schedule result`, () => {
    const h = harness(format); h.render(); h.accept(video, "assets");
    let tree = h.render();
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onSelectionChange(true);
    const openingKey = nodes(tree).find(n => n.type === "FormatVideoEditor").key;
    const demoKey = nodes(tree).find(n => n.type === "FormatDemoSection").key;
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onSaved({ id: "opening", kind: "media_asset", url: "/opening.mp4", title: "Opening" });
    const final = { id: "combined", kind: "media_asset", url: "/combined.mp4", title: "Combined video" };
    nodes(h.render()).find(n => n.type === "FormatDemoSection").props.onSaved(final);
    nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("schedule");
    tree = h.render();
    nodes(tree).find(n => n.type === "FormatSchedulePanel").props.onBackToEdit();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(nodes(tree).find(n => n.props?.["aria-label"] === "Clip previews and editor").props.hidden, false);
    const opening = nodes(tree).find(n => n.type === "FormatVideoEditor");
    const demo = nodes(tree).find(n => n.type === "FormatDemoSection");
    assert.equal(opening.key, openingKey); assert.equal(demo.key, demoKey);
    assert.equal(opening.props.active, true); assert.equal(opening.props.editingActive, false); assert.equal(demo.props.editPreviewActive, true);
    assert.deepEqual(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, final);
    opening.props.onEdit(); tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.editingActive, true);
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onBackToPreview();
    nodes(h.render()).find(n => n.type === "FormatDemoSection").props.onEdit();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.editActive, true);
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onDirty();
    assert.equal(nodes(h.render()).find(n => n.type === "FormatSchedulePanel").props.output, null, "New demo edits invalidate the previous combined output");
  });
  for (const mode of ["upload", "assets"]) {
    test(`${format}: accepting ${mode} automatically shows its editable preview in Create`, () => {
      const h = harness(format, "", { selected: null }); h.render();
      h.accept(video, mode);
      const tree = h.render(), editor = nodes(tree).find(n => n.type === "FormatVideoEditor");
      assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "create");
      const navigation = nodes(tree).find(n => n.type === "WorkflowSectionNavigation");
      assert.equal(navigation.props.editValue, "demo");
      assert.equal(navigation.props.presentation, "panel");
      assert.ok(nodes(nodes(tree).find(n => n.type === "aside")).includes(navigation), "Workflow stages belong to the controls panel");
      assert.equal(editor.props.active, true); assert.equal(editor.props.video.mediaAssetId, video.id);
      assert.equal(editor.props.editingActive, false, "Accepted clips show their preview before exposing tools");
      assert.equal(h.params().get("videoSource"), mode);
    });
  }
  test(`${format}: local upload opens its blob preview in the common editor without an owned asset`, () => {
    const h = harness(format, "", { selected: null }); h.render(); h.accept(null, "upload");
    const editor = nodes(h.render()).find(n => n.type === "FormatVideoEditor");
    assert.equal(editor.props.active, true); assert.equal(editor.props.video.url, "blob:local-opening");
    assert.equal(editor.props.video.mediaAssetId, null);
  });
  test(`${format}: editing both previews uses the Edit stage while preserving both editor identities`, () => {
    const h = harness(format, "", { selected: null }); h.render(); h.accept(video, "assets");
    let tree = h.render(); const openingKey = nodes(tree).find(n => n.type === "FormatVideoEditor").key;
    let demo = nodes(tree).find(n => n.type === "FormatDemoSection"); const demoKey = demo.key;
    demo.props.onSelectionChange(true); demo.props.onEdit(); tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.active, false);
    demo = nodes(tree).find(n => n.type === "FormatDemoSection");
    assert.equal(demo.props.editActive, true); assert.equal(demo.key, demoKey);
    assert.equal(nodes(tree).some(n => n.props?.["aria-label"] === "Video to edit"), false);
    demo.props.onEditDone();
    tree = h.render(); assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.active, true);
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.editingActive, false);
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").key, openingKey);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.editPreviewActive, true);
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onEdit();
    tree = h.render(); assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.editingActive, true);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.editActive, false);
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onEditDone();
    tree = h.render(); assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.editPreviewActive, true);
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.editingActive, false);
  });
  test(`${format}: Demo can be edited before an opening without showing the opening empty state`, () => {
    const h = harness(format, "", { selected: null }); h.render();
    let demo = nodes(h.render()).find(n => n.type === "FormatDemoSection");
    demo.props.onSelectionChange(true); demo.props.onEdit(); const tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.editActive, true);
    assert.equal(nodes(tree).some(n => n.type === "Button" && text(n) === "Choose a video"), false);
    assert.equal(text(tree).includes("Choose a video in Create"), false);
  });
  test(`${format}: failed opening replacement retains editor, saved output and URL; success invalidates them`, async () => {
    const h = harness(format); h.render(); h.accept(video, "assets");
    nodes(h.render()).find(n => n.type === "FormatVideoEditor").props.onSaved({ id: "saved-final", kind: "media_asset", url: "/final.mp4", title: "Final" });
    h.source.mode = "upload";
    let complete; h.source.chooseUpload = () => { h.source.busy = true; return new Promise(resolve => { complete = resolve; }); };
    const failed = nodes(h.render()).find(n => n.type === "WorkflowVideoSourceSection").props.selection.chooseUpload({ name: "bad.mp4" });
    const pendingTree = h.render();
    assert.equal(nodes(pendingTree).find(n => n.type === "FormatSchedulePanel").props.pendingSource, true);
    assert.equal(nodes(pendingTree).find(n => n.type === "FormatDemoSection").props.pendingSource, true);
    h.source.busy = false; complete(false); assert.equal(await failed, false);
    assert.equal(nodes(h.render()).find(n => n.type === "FormatSchedulePanel").props.output.id, "saved-final");
    assert.ok(nodes(h.render()).find(n => n.type === "FormatVideoEditor")); assert.equal(h.params().get("editVideoId"), video.id);
    const accepted = nodes(h.render()).find(n => n.type === "WorkflowVideoSourceSection").props.selection.chooseUpload({ name: "good.mp4" });
    h.source.busy = false; const replacement = { ...video, id: "00000000-0000-4000-8000-000000000002" }; h.accept(replacement, "upload"); complete(true); assert.equal(await accepted, true);
    assert.equal(nodes(h.render()).find(n => n.type === "FormatSchedulePanel").props.output, null);
    const editor = nodes(h.render()).find(n => n.type === "FormatVideoEditor");
    assert.equal(editor.props.active, true); assert.equal(editor.props.video.id, replacement.id); assert.equal(h.params().get("editVideoId"), replacement.id);
  });
  test(`${format}: an empty video preview offers direct source actions without an Edit tab`, () => {
    const h = harness(format, "", { selected: null }); nodes(h.render()).find(n => n.type === "button" && text(n) === "Your videos").props.onClick();
    const choose = nodes(h.render()).find(n => n.type === "WorkflowClipSourceActions");
    assert.ok(choose); assert.equal(Boolean(choose.props.disabled), false);
    if (format === "hook") assert.equal(choose.props.tone, "neutral");
    choose.props.onChooseAssets();
    assert.equal(nodes(h.render()).find(n => n.type === "WorkflowVideoAssetPicker").props.open, true);
    assert.equal(nodes(h.render()).find(n => n.type === "tabs-root").props.value, "create");
  });
  test(`${format}: the empty opening card selects Creative Assets directly and preserves Demo and its tab`, () => {
    const h = harness(format, "", { selected: null });
    nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("demo");
    let tree = h.render(); const demoKey = nodes(tree).find(n => n.type === "FormatDemoSection").key;
    const preview = nodes(tree).find(n => n.props?.["aria-label"] === "Clip previews and editor");
    nodes(preview).find(n => n.type === "WorkflowClipSourceActions").props.onChooseAssets();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").key, demoKey);
    const picker = nodes(tree).find(n => n.type === "WorkflowVideoAssetPicker");
    assert.equal(picker.props.open, true); assert.equal(picker.props.onSelect(video), true); picker.props.onOpenChange(false);
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(nodes(tree).find(n => n.type === "WorkflowVideoAssetPicker").props.open, false);
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.video.url, video.url);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").key, demoKey);
  });
  test(`${format}: inline upload uses the existing flow without navigation and preserves the demo on failure`, async () => {
    const h = harness(format, "step=demo", { selected: null });
    let tree = h.render(); const demoKey = nodes(tree).find(n => n.type === "FormatDemoSection").key;
    h.source.chooseUpload = async () => false;
    assert.equal(await nodes(tree).find(n => n.type === "WorkflowClipSourceActions").props.onUpload({ name: "bad.mp4" }), false);
    tree = h.render(); assert.match(text(tree), /This video could not be added/);
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").key, demoKey);
    h.source.chooseUpload = async () => { h.accept(video, "upload"); return true; };
    assert.equal(await nodes(tree).find(n => n.type === "WorkflowClipSourceActions").props.onUpload({ name: "good.mp4" }), true);
    tree = h.render(); assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.video.id, video.id);
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").key, demoKey);
  });
  test(`${format}: choosing Generate from Change opens Create without clearing the opening, its edits or Demo`, () => {
    const h = harness(format, "", { selected: null }); h.render(); h.accept(video, "assets");
    let tree = h.render();
    const openingKey = nodes(tree).find(n => n.type === "FormatVideoEditor").key;
    const demoKey = nodes(tree).find(n => n.type === "FormatDemoSection").key;
    const output = { id: "saved-opening", kind: "media_asset", url: "/edited.mp4", title: "Edited hook" };
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onSaved(output);
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onSelectionChange(true);
    nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("demo");
    tree = h.render();
    const change = nodes(nodes(tree).find(n => n.type === "FormatVideoEditor").props.previewActions).find(n => n.type === "WorkflowClipSourceActions");
    assert.equal(change.props.triggerLabel, "Change"); change.props.onGenerate();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "create");
    assert.equal(h.source.mode, "generate");
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").key, openingKey);
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.video.id, video.id);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").key, demoKey);
    assert.deepEqual(nodes(tree).find(n => n.type === "FormatDemoSection").props.opening, output);
    assert.equal(h.params().get("editVideoId"), video.id);
  });
  test(`${format}: current generation selects its first ready opening in Demo and preserves a later manual choice`, () => {
    const h = harness(format, "", { selected: null });
    nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach(n => n.props.ref({ clientWidth: 0 }));
    const workflow = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView.workflow;
    const result = { ...video, mediaAssetId: video.id, modelLabel: null, prompt: "My hook", resolution: null, thumbnailUrl: null, status: "Ready" };
    workflow().onGenerationStart();
    nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("demo");
    workflow().onGeneratedVideo(result);
    let tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.video.id, result.id);
    assert.equal(h.params().get("editVideoId"), result.id);
    workflow().onGeneratedVideo({ ...result, id: "later-in-batch" });
    assert.equal(nodes(h.render()).find(n => n.type === "FormatVideoEditor").props.video.id, result.id);
    workflow().onGenerationStart();
    nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("demo");
    const manual = { ...video, id: "00000000-0000-4000-8000-000000000003" };
    h.accept(manual, "assets"); workflow().onGeneratedVideo(result);
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.video.id, manual.id);
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "demo");
    assert.equal(h.params().has(`explore-${format}Job`), false);
  });
  test(`${format}: Demo is available before an opening and keeps the same identity across opening changes`, () => {
    const h = harness(format, "", { selected: null });
    let tree = h.render();
    nodes(tree).find(n => n.type === "tabs-root").props.onValueChange("demo");
    tree = h.render();
    let demo = nodes(tree).find(n => n.type === "FormatDemoSection");
    assert.ok(demo); assert.equal(demo.props.active, true);
    const demoKey = demo.key;
    assert.equal(demo.props.opening, null); assert.equal(demo.props.videoId, null);
    const demoCopy = text(nodes(tree).find(n => n.type === "tabpanel" && n.props.value === "demo"));
    assert.equal(demoCopy.trim(), "", "The overview must not duplicate the clip editor's Remix form");
    assert.equal(nodes(tree).some(n => n.props?.["aria-label"] === "Remix text"), false);
    assert.equal(nodes(nodes(tree).find(n => n.type === "tabpanel" && n.props.value === "demo")).some(n => n.type === "Button" && text(n) === "Go to Create"), false, "Demo uploads must remain available without an opening");
    demo.props.onSelectionChange(true);
    nodes(h.render()).find(n => n.type === "WorkflowVideoSourceSection").props.selection.selectAsset(video);
    tree = h.render(); demo = nodes(tree).find(n => n.type === "FormatDemoSection");
    assert.equal(demo.key, demoKey, "Opening selection must not remount Demo");
    const revision = demo.props.openingRevision;
    const editor = nodes(tree).find(n => n.type === "FormatVideoEditor");
    editor.props.onSaved({ id: "opening", kind: "media_asset", url: "/opening.mp4", title: "Opening" });
    tree = h.render(); demo = nodes(tree).find(n => n.type === "FormatDemoSection");
    assert.equal(demo.key, demoKey, "Saving an opening must not remount Demo");
    assert.equal(demo.props.opening.id, "opening"); assert.equal(demo.props.openingRevision, revision);
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, null, "Opening alone cannot bypass a selected demo");
    editor.props.onDirty(); tree = h.render();
    demo = nodes(tree).find(n => n.type === "FormatDemoSection");
    assert.equal(demo.key, demoKey, "Editing an opening must not remount Demo");
    assert.equal(demo.props.opening, null); assert.ok(demo.props.openingRevision > revision);
    editor.props.onSaved({ id: "opening", kind: "media_asset", url: "/opening.mp4", title: "Opening" });
    tree = h.render(); assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, null);
    nodes(h.render()).find(n => n.type === "FormatDemoSection").props.onSkip();
    assert.equal(nodes(h.render()).find(n => n.type === "FormatSchedulePanel").props.output.id, "opening");
  });
  test(`${format}: Demo follows the saved opening and schedules only the confirmed merged output`, () => {
    const h = harness(format);
    h.render(); h.accept(video, "assets");
    let tree = h.render();
    const edited = { id: "edited-opening", kind: "media_asset", url: "/edited.mp4", title: "Edited opening" };
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onSaved(edited);
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onContinue();
    tree = h.render(); const demo = nodes(tree).find(n => n.type === "FormatDemoSection");
    assert.equal(demo.props.active, true); assert.equal(demo.props.opening.id, edited.id);
    demo.props.onDirty(); assert.equal(nodes(h.render()).find(n => n.type === "FormatSchedulePanel").props.output, null);
    demo.props.onSaved({ id: "merged-final", kind: "media_asset", url: "/joined.mp4", title: "Joined" });
    demo.props.onContinue(); tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output.id, "merged-final");
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onDirty(); tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, null);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.opening, null);
  });
  test(`${format}: skipping demo schedules the saved opening`, () => {
    const h = harness(format);
    h.render(); h.accept(video, "assets");
    nodes(h.render()).find(n => n.type === "FormatVideoEditor").props.onSaved({ id: "opening", kind: "media_asset", url: "/opening.mp4", title: "Opening" });
    nodes(h.render()).find(n => n.type === "FormatDemoSection").props.onSkip();
    assert.equal(nodes(h.render()).find(n => n.type === "FormatSchedulePanel").props.output.id, "opening");
  });
  test(`${format}: background audio keeps the opening out of both final preview and scheduling until the mix is saved`, () => {
    const h = harness(format); h.render(); h.accept(video, "assets");
    let tree = h.render();
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onFinalRequiredChange(true);
    const opening = { id: "opening", kind: "media_asset", url: "/opening.mp4", title: "Opening" };
    nodes(tree).find(n => n.type === "FormatVideoEditor").props.onSaved(opening);
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, null);
    assert.equal(nodes(tree).find(n => n.type === "FormatDemoSection").props.finalVideo, null);
    const mixed = { id: "mixed-final", kind: "media_asset", url: "/mixed.mp4", title: "Final video" };
    nodes(tree).find(n => n.type === "FormatDemoSection").props.onSaved(mixed);
    tree = h.render();
    assert.deepEqual(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, mixed);
    assert.deepEqual(JSON.parse(JSON.stringify(nodes(tree).find(n => n.type === "FormatDemoSection").props.finalVideo)), mixed);
  });
  for (const mode of ["upload", "assets"]) {
    test(`${format}: its preview Edit action opens the ready ${mode} clip without a separate tab`, () => {
      const h = harness(format); h.source.mode = mode;
      h.render(); h.accept(video, mode);
      nodes(h.render()).find(n => n.type === "FormatVideoEditor").props.onEdit();
      const editor = nodes(h.render()).find(n => n.type === "FormatVideoEditor");
      assert.equal(editor.props.active, true);
      assert.equal(editor.props.editingActive, true);
      assert.equal(editor.props.video.mediaAssetId, video.id);
      assert.equal(editor.props.video.url, video.url);
      assert.equal(h.params().get("videoSource"), mode);
      assert.equal(h.params().get("editVideoId"), video.id);
    });
  }
  test(`${format}: a pending upload cannot become an editable or schedulable video`, () => {
    const h = harness(format, "", { selected: null });
    h.source.mode = "upload"; h.source.busy = true;
    nodes(h.render()).find(n => n.type === "button" && text(n) === "Your videos").props.onClick();
    assert.equal(nodes(h.render()).some(n => n.type === "FormatVideoEditor"), false);
    assert.equal(nodes(h.render()).find(n => n.type === "FormatSchedulePanel").props.output, null);
  });
  test(`${format}: existing footage opens the same editor and replacement invalidates the saved schedule output`, () => {
    const h = harness(format); h.render(); h.accept(video, "assets"); let tree;
    tree = h.render(); let editor = nodes(tree).find(n => n.type === "FormatVideoEditor");
    assert.equal(editor.props.video.mediaAssetId, video.id); assert.equal(editor.props.video.url, video.url);
    assert.equal(h.params().get("videoSource"), "assets"); assert.equal(h.params().get("editVideoId"), video.id);
    editor.props.onSaved({ id: "saved-final", kind: "media_asset", url: "/final.mp4", title: "Final" }); tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output.id, "saved-final");
    nodes(tree).find(n => n.type === "WorkflowVideoSourceSection").props.selection.selectAsset({ ...video, id: "00000000-0000-4000-8000-000000000002" });
    tree = h.render(); assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, null);
    assert.equal(h.params().get("editVideoId"), "00000000-0000-4000-8000-000000000002");
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.active, true);
  });
  test(`${format}: restoring an imported edit rechecks owned media without requiring generation tags`, async () => {
    const h = harness(format, `editVideoId=${video.id}&videoSource=assets`, { local: false, selected: null }); h.render();
    const query = h.queries.find(q => q.queryKey[0] === "explore-edit-restore"); assert.equal(query.enabled, true);
    assert.equal((await query.queryFn()).id, video.id); assert.deepEqual(h.tokens, ["owner"]); assert.deepEqual(JSON.parse(JSON.stringify(h.reads)), [[video.id, "owner-token", { remixSource: true }]]);
  });
  test(`${format}: generated-result restoration still enforces the original workflow boundary`, async () => {
    const h = harness(format, `editVideoId=${video.id}&videoSource=generate`, { local: false, selected: null }); h.render();
    await assert.rejects(h.queries.find(q => q.queryKey[0] === "explore-edit-restore").queryFn(), /this workflow/);
  });
}

// Wall uses the shared single-video editor, with no optional Demo composition.
for (const mode of ["upload", "assets"]) {
  test(`wall_text: ${mode} enters Edit through its panel tab and retains the exact source`, () => {
    const h = harness("wall_text", "", { selected: null }); h.render(); h.accept(video, mode);
    let tree = h.render();
    const navigation = nodes(tree).find(n => n.type === "WorkflowSectionNavigation");
    assert.equal(navigation.props.presentation, "panel"); assert.equal(navigation.props.editValue, "edit");
    assert.ok(nodes(nodes(tree).find(n => n.type === "aside")).includes(navigation));
    assert.equal(nodes(tree).some(n => n.type === "FormatDemoSection"), false);
    const before = nodes(tree).find(n => n.type === "FormatVideoEditor");
    assert.equal(before.props.active, false);
    nodes(tree).find(n => n.type === "tabs-root").props.onValueChange("edit");
    tree = h.render(); const editor = nodes(tree).find(n => n.type === "FormatVideoEditor");
    assert.equal(editor.key, before.key); assert.equal(editor.props.active, true); assert.equal(editor.props.editingActive, true);
    assert.equal(editor.props.video.mediaAssetId, video.id); assert.equal(editor.props.video.url, video.url);
    assert.equal(h.params().get("videoSource"), mode); assert.equal(h.params().get("editVideoId"), video.id);
    const output = { id: "wall-final", kind: "media_asset", url: "/wall-final.mp4", title: "Wall final" };
    editor.props.onSaved(output); editor.props.onContinue(); tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "schedule");
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, output);
    nodes(tree).find(n => n.type === "FormatSchedulePanel").props.onBackToEdit(); tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "edit");
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").key, before.key);
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, output);
  });
}
test("wall_text: changing its source preserves the draft until a replacement is accepted", async () => {
  const h = harness("wall_text", "", { selected: null }); h.render(); h.accept(video, "assets");
  let tree = h.render(); const editor = nodes(tree).find(n => n.type === "FormatVideoEditor");
  const saved = { id: "saved-wall", kind: "media_asset", url: "/saved-wall.mp4", title: "Saved wall" };
  editor.props.onSaved(saved); nodes(tree).find(n => n.type === "tabs-root").props.onValueChange("edit");
  nodes(h.render()).find(n => n.props?.["aria-label"] === "Back to Create").props.onClick(); tree = h.render();
  assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "create");
  assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").key, editor.key);
  assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, saved);
  h.source.chooseUpload = async () => false;
  assert.equal(await nodes(tree).find(n => n.type === "WorkflowVideoSourceSection").props.selection.chooseUpload({ name: "bad.mp4" }), false);
  assert.equal(nodes(h.render()).find(n => n.type === "FormatSchedulePanel").props.output, saved);
  const replacement = { ...video, id: "00000000-0000-4000-8000-000000000002" };
  h.accept(replacement, "assets"); tree = h.render();
  assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, null);
  assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.video.mediaAssetId, replacement.id);
  assert.equal(h.params().get("editVideoId"), replacement.id);
});

test("Wall Change opens its asset chooser within Edit and cancellation keeps the single-video draft", () => {
  const h = harness("wall_text"); h.render(); h.accept(video, "assets");
  nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("edit");
  const editor = () => nodes(h.render()).find(n => n.type === "FormatVideoEditor");
  const key = editor().key;
  nodes(editor().props.previewActions).find(n => n.type === "WorkflowClipSourceActions").props.onChooseAssets();
  let tree = h.render(); const picker = nodes(tree).find(n => n.type === "WorkflowVideoAssetPicker");
  assert.equal(picker.props.open, true); assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "edit");
  picker.props.onOpenChange(false); tree = h.render();
  assert.equal(editor().key, key); assert.equal(nodes(tree).some(n => n.type === "FormatDemoSection"), false);
  assert.equal(nodes(tree).some(n => n.type === "link" && text(n) === "Explore"), true);
});
test("wall_text: enabled background scheduling captures its clip and does not export on Schedule navigation", async () => {
  const h = harness("wall_text", "", { local: false, backgroundCapability: { data: true, isFetching: false } });
  h.render(); h.accept(video, "assets");
  const clip = { sourceId: video.id, editing: { version: 1, format: "wall_text", trimStartMs: 0, trimEndMs: 8000,
    originalVolume: .5, musicVolume: .2, text: null }, busy: false, error: null };
  nodes(h.render()).find(n => n.type === "FormatVideoEditor").props.onClipStateChange(clip);
  nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("schedule");
  const tree = h.render();
  assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.prepareRequest, 0);
  const composition = nodes(tree).find(n => n.type === "FormatSchedulePanel").props.pendingComposition;
  assert.equal(composition.error, null);
  assert.equal((await composition.resolve()).editing.originalVolume, .5);
  const pendingPreview = nodes(tree).find(n => n.type === "WallSchedulePreview");
  assert.ok(pendingPreview, "Pending Wall schedules use the live-preview path, not export-first guidance");
  assert.equal(pendingPreview.props.error, null);
  assert.equal(pendingPreview.props.preview, null, "A preview from another source must not be reused");
  nodes(tree).find(n => n.type === "FormatVideoEditor").props.onClipStateChange({ ...clip, editing: { ...clip.editing, originalVolume: .8 } });
  h.render();
  await assert.rejects(composition.resolve(), /changed/);
});
test("wall_text: unavailable background capability retains the established export-first path", () => {
  const h = harness("wall_text", "", { local: false });
  h.render(); h.accept(video, "assets");
  nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("schedule");
  const tree = h.render();
  assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.prepareRequest, 1);
  assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.pendingComposition, null);
});
test("wall_text: generated choices stay reachable and do not replace a later manual selection", () => {
  const h = harness("wall_text", "", { selected: null });
  nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach(n => n.props.ref({ clientWidth: 0 }));
  const generation = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView.workflow;
  generation().onGenerationStart();
  const result = { ...video, mediaAssetId: video.id, modelLabel: null, prompt: "Wall background", resolution: null, thumbnailUrl: null, status: "Ready" };
  generation().onGeneratedVideo(result); let tree = h.render();
  assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.video.id, result.id);
  nodes(tree).find(n => n.type === "tabs-root").props.onValueChange("edit");
  generation().onGenerationStart(); nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("edit");
  const manual = { ...video, id: "00000000-0000-4000-8000-000000000003" };
  h.accept(manual, "assets"); generation().onGeneratedVideo(result); tree = h.render();
  assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "edit");
  assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.video.id, manual.id);
  assert.equal(h.params().has("explore-wall_textJob"), false);
});
test("wall_text: a local upload uses the common editor without inventing an owned media ID", () => {
  const h = harness("wall_text", "", { selected: null }); h.render(); h.accept(null, "upload");
  nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("edit");
  const editor = nodes(h.render()).find(n => n.type === "FormatVideoEditor");
  assert.equal(editor.props.active, true); assert.equal(editor.props.video.mediaAssetId, null);
  assert.equal(editor.props.video.url, "blob:local-opening"); assert.equal(h.params().has("editVideoId"), false);
});
test("wall_text: empty Edit recovers to Create without permitting a pending upload to be scheduled", () => {
  const h = harness("wall_text", "", { selected: null }); h.source.busy = true;
  nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("edit"); let tree = h.render();
  assert.equal(nodes(tree).some(n => n.type === "FormatVideoEditor"), false);
  assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, null);
  h.source.busy = false; tree = h.render();
  assert.equal(nodes(h.render()).find(n => n.type === "tabs-root").props.value, "create");
});

test("Wall Schedule recovery sends a missing source to Upload and an existing clip back to its edits", () => {
  for (const selected of [null, video]) {
    const h = harness("wall_text", "", { selected });
    h.render(); if (selected) h.accept(selected, "assets");
    nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange("schedule");
    const button = nodes(h.render()).find(n => n.type === "Button" && text(n) === (selected ? "Back to Edit" : "Add video"));
    assert.ok(button); button.props.onClick();
    const tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, selected ? "edit" : "create");
    if (!selected) assert.equal(h.source.mode, "upload");
    else assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").props.video.id, video.id);
  }
});
test("wall_text: restoration checks owned media and retains the workflow boundary for generated results", async () => {
  const imported = harness("wall_text", `editVideoId=${video.id}&videoSource=assets`, { local: false, selected: null }); imported.render();
  const query = imported.queries.find(q => q.queryKey[0] === "explore-edit-restore"); assert.equal(query.enabled, true);
  assert.equal((await query.queryFn()).id, video.id); assert.deepEqual(imported.tokens, ["owner"]);
  assert.deepEqual(JSON.parse(JSON.stringify(imported.reads)), [[video.id, "owner-token", { remixSource: true }]]);
  const generated = harness("wall_text", `editVideoId=${video.id}&videoSource=generate`, { local: false, selected: null }); generated.render();
  await assert.rejects(generated.queries.find(q => q.queryKey[0] === "explore-edit-restore").queryFn(), /this workflow/);
});

for (const format of ["slideshow", "hook", "wall_text"]) {
  test(`${format}: stage changes reset both scroll areas after commit without clearing selected media or saved drafts`, () => {
    const reference = { id: "retained-reference", format, title: "Reference", slides: [{ id: "reference-slide", url: "/reference-slide.png" }], posterUrl: "/poster.png", videoUrl: "/reference.mp4" };
    const h = harness(format, "refId=retained-reference", { catalogue: [reference] });
    h.render();
    if (format !== "slideshow") h.accept(video, "assets");
    let tree = h.render();
    const editorType = format === "slideshow" ? "FormatSlideshowEditor" : "FormatVideoEditor";
    const saved = { id: "retained-output", kind: format === "slideshow" ? "library_item" : "media_asset", url: "/saved-output", title: "Retained saved draft", ...(format === "slideshow" ? { slides: ["/first.png", "/second.png"] } : {}) };
    const initialEditor = nodes(tree).find(n => n.type === editorType);
    initialEditor.props.onSaved(saved);
    tree = h.render();
    const controls = nodes(tree).find(n => n.type === "aside");
    const controlsScrollRef = nodes(controls).find(n => n.type === "div" && n.props.ref && typeof n.props.ref === "object").props.ref;
    const previewScrollRef = nodes(tree).find(n => n.props?.["aria-label"] === "Workflow preview").props.ref;
    const controlsScroll = { scrollTop: 420 }, previewScroll = { scrollTop: 180 };
    controlsScrollRef.current = controlsScroll; previewScrollRef.current = previewScroll;
    const beforeParams = h.params().toString();

    for (const stage of [format === "hook" ? "demo" : "edit", "create", "schedule"]) {
      controlsScroll.scrollTop = 420; previewScroll.scrollTop = 180;
      nodes(tree).find(n => n.type === "tabs-root").props.onValueChange(stage);
      assert.equal(controlsScroll.scrollTop, 420, "Scroll work belongs to the committed effect, not the event handler");
      assert.equal(previewScroll.scrollTop, 180);
      tree = h.render();
      assert.equal(controlsScroll.scrollTop, 0); assert.equal(previewScroll.scrollTop, 0);
      assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, saved);
      assert.equal(nodes(tree).find(n => n.type === editorType).key, initialEditor.key);
      assert.equal(h.params().toString(), beforeParams);
      if (format !== "slideshow") assert.equal(nodes(tree).find(n => n.type === editorType).props.video.mediaAssetId, video.id);
      else assert.equal(nodes(tree).find(n => n.type === editorType).props.reference, reference);

      controlsScroll.scrollTop = 140; previewScroll.scrollTop = 60;
      nodes(tree).find(n => n.type === "tabs-root").props.onValueChange(stage);
      tree = h.render();
      assert.equal(controlsScroll.scrollTop, 140, "Refocusing the current stage must not disrupt its scroll position");
      assert.equal(previewScroll.scrollTop, 60);
    }
    assert.equal(h.tokens.length, 0); assert.equal(h.reads.length, 0);
  });
}

test("slideshow keeps all workflow stages in its controls panel and preserves image-selection transitions", () => {
  const h = harness("slideshow", "", { selected: null });
  let tree = h.render();
  const navigation = nodes(tree).filter(n => n.type === "WorkflowSectionNavigation");
  assert.equal(navigation.length, 1);
  assert.equal(navigation[0].props.editValue, "edit");
  assert.equal(navigation[0].props.presentation, "panel");
  assert.equal(navigation[0].props.hideSchedule, undefined, "The restored panel includes Schedule without altering its action handler");
  assert.ok(nodes(nodes(tree).find(n => n.type === "aside")).includes(navigation[0]));
  assert.equal(nodes(nodes(tree).find(n => n.type === "header")).includes(navigation[0]), false);
  nodes(tree).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach(n => n.props.ref({ clientWidth: 0 }));
  tree = h.render();
  nodes(tree).find(n => n.type === "FormatSlideshowEditor").props.controllerRef.current = { useImage: () => true };
  nodes(tree).find(n => n.type === "generation-panel").props.recreateView.workflow.onSelectImage({ id: "image", url: "/image.png" });
  tree = h.render();
  assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "edit");
  assert.equal(nodes(tree).find(n => n.type === "FormatSlideshowEditor").props.active, true);
  assert.equal(nodes(tree).find(n => n.type === "tabs-root").props["data-pane"], "preview");
  nodes(tree).find(n => n.type === "tabs-root").props.onValueChange("edit");
  assert.equal(nodes(h.render()).find(n => n.type === "tabs-root").props["data-pane"], "preview", "Refocusing the active stage must not hide its Preview panel");
});

test("a complete regenerated slideshow opens Your Slides as one ordered sequence", () => {
  const h = harness("slideshow", "", { selected: null });
  let tree = h.render();
  nodes(tree).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach(n => n.props.ref({ clientWidth: 0 }));
  tree = h.render();
  const received = [];
  const editor = nodes(tree).find(n => n.type === "FormatSlideshowEditor");
  editor.props.controllerRef.current = { useSlideshow: images => { received.push(...images.map(image => image.id)); return true; } };
  const workflow = nodes(tree).find(n => n.type === "generation-panel").props.recreateView.workflow;
  assert.equal(workflow.onGeneratedSlideshow([{ id: "slide-1", url: "/one.png" }, { id: "slide-2", url: "/two.png" }, { id: "slide-3", url: "/three.png" }, { id: "slide-4", url: "/four.png" }]), true);
  tree = h.render();
  assert.deepEqual(received, ["slide-1", "slide-2", "slide-3", "slide-4"]);
  assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "create");
  assert.equal(nodes(tree).find(n => n.type === "FormatSlideshowEditor").props.previewActive, true);
  assert.equal(nodes(tree).find(n => n.type === "FormatSlideshowEditor").props.active, false);
});

test("idle empty slideshow returns to its mounted editor and Generated slides remains an explicit choice", () => {
  const h = harness("slideshow", "", { selected: null });
  let tree = h.render();
  nodes(tree).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach(n => n.props.ref({ clientWidth: 0 }));
  tree = h.render();
  const workflow = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView.workflow;
  workflow().onGenerationStart();
  assert.equal(nodes(h.render()).find(n => n.type === "FormatSlideshowEditor").props.previewActive, false);
  workflow().onIdleEmpty();
  let editor = nodes(h.render()).find(n => n.type === "FormatSlideshowEditor");
  assert.equal(editor.props.previewActive, true);
  assert.equal(editor.props.active, false, "Create instructions stay available");
  assert.equal(editor.props.previewActions, undefined, "Your slideshow header does not show a redundant Generated slides button");
  workflow().onGenerationStart();
  assert.equal(nodes(h.render()).find(n => n.type === "FormatSlideshowEditor").props.previewActive, false, "Generation activity returns to results");
  workflow().onIdleEmpty();
  editor = nodes(h.render()).find(n => n.type === "FormatSlideshowEditor");
  assert.equal(editor.props.previewActive, true);
  assert.equal(h.tokens.length, 0, "Presentation switching submits nothing");
});

test("slideshow tab round trips preserve generation results until the idle callback", () => {
  const h = harness("slideshow", "", { selected: null });
  nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach((n, index) => n.props.ref({ clientWidth: 0, index }));
  const workflow = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView.workflow;
  const editor = () => nodes(h.render()).find(n => n.type === "FormatSlideshowEditor");
  const click = label => nodes(h.render()).find(n => n.type === "button" && text(n) === label).props.onClick();
  workflow().onGenerationStart();
  for (const busy of [true, false]) {
    workflow().onBusyChange(busy);
    click("References"); click("Your Slides");
    assert.equal(editor().props.previewActive, false, "Running work and failed work with retry both keep the results view");
    const tab = value => nodes(h.render()).find(n => n.type === "tabs-root").props.onValueChange(value);
    tab("edit"); tab("create");
    assert.equal(editor().props.previewActive, false);
  }
  workflow().onIdleEmpty();
  click("References"); click("Your Slides");
  assert.equal(editor().props.previewActive, true);
});

test("slideshow shares Schedule actions and returns to Edit without changing its saved post", () => {
  const h = harness("slideshow", "", { selected: null });
  let tree = h.render();
  const saved = { id: "saved-slides", kind: "library_item", url: "/slide-1.png", title: "Saved slideshow", slides: ["/slide-1.png", "/slide-2.png"] };
  nodes(tree).find(n => n.type === "FormatSlideshowEditor").props.onSaved(saved);
  nodes(tree).find(n => n.type === "tabs-root").props.onValueChange("schedule");
  tree = h.render();
  const actions = nodes(tree).filter(n => n.props?.["aria-label"] === "Schedule actions");
  assert.equal(actions.length, 0, "There is no separate full-width scheduling footer");
  let scheduling = nodes(tree).find(n => n.type === "FormatSchedulePanel");
  assert.equal(scheduling.props.actionsTarget, null, "The action target is unset before its footer slot mounts");
  const actionTarget = { id: "schedule-footer-target" };
  nodes(tree).find(n => n.props?.["data-schedule-action-slot"]).props.ref(actionTarget);
  tree = h.render();
  scheduling = nodes(tree).find(n => n.type === "FormatSchedulePanel");
  assert.equal(scheduling.props.actionsTarget, actionTarget, "Schedule actions receive the mounted existing workflow footer");
  assert.equal(scheduling.props.imageOnly, true); assert.equal(scheduling.props.output, saved);
  const postPreview = nodes(tree).find(n => n.props?.["aria-label"] === "Saved slideshow preview");
  assert.equal(postPreview.props.tabIndex, 0, "Long saved sequences remain keyboard scrollable");
  assert.deepEqual(nodes(postPreview).filter(n => n.type === "img").map(n => n.props.src), saved.slides);
  scheduling.props.onBackToEdit(); tree = h.render();
  assert.equal(nodes(tree).find(n => n.type === "tabs-root").props.value, "edit");
  assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, saved);
});

test("Schedule from the slideshow Create preview opens scheduling controls with the confirmed sequence", () => {
  const h = harness("slideshow", "", { selected: null });
  nodes(h.render()).find(n => n.type === "button" && text(n) === "Your Slides").props.onClick();
  nodes(nodes(h.render()).find(n => n.props?.["aria-label"] === "Workspace panels")).find(n => n.type === "Button" && text(n) === "Preview").props.onClick();
  let tree = h.render();
  const editor = nodes(tree).find(n => n.type === "FormatSlideshowEditor");
  assert.equal(editor.props.active, false); assert.equal(editor.props.previewActive, true);
  assert.equal(nodes(tree).find(n => n.type === "tabs-root").props["data-pane"], "preview");
  const saved = { id: "saved-from-preview", kind: "library_item", url: "/slide-2.png", title: "Current order", slides: ["/slide-2.png", "/slide-1.png"] };
  editor.props.onSaved(saved);
  nodes(h.render()).find(n => n.type === "FormatSlideshowEditor").props.onContinue();
  tree = h.render();
  const root = nodes(tree).find(n => n.type === "tabs-root");
  assert.equal(root.props.value, "schedule"); assert.equal(root.props["data-pane"], "controls");
  assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output, saved);
  assert.equal(nodes(tree).find(n => n.type === "FormatSlideshowEditor").key, editor.key);
});

test("compact panel navigation retains accepted clips and saved output", () => {
  const h = harness("hook"); h.render(); h.accept(video, "assets");
  let tree = h.render();
  const before = nodes(tree).find(n => n.type === "FormatVideoEditor");
  before.props.onSaved({ id: "saved", kind: "media_asset", url: "/saved.mp4", title: "Saved" });
  for (const label of ["Preview", "Controls", "Preview"]) {
    tree = h.render();
    nodes(nodes(tree).find(n => n.props?.["aria-label"] === "Workspace panels")).find(n => n.type === "Button" && text(n) === label).props.onClick();
    tree = h.render();
    assert.equal(nodes(tree).find(n => n.type === "tabs-root").props["data-pane"], label.toLowerCase());
    assert.equal(nodes(tree).find(n => n.type === "FormatVideoEditor").key, before.key);
    assert.equal(nodes(tree).find(n => n.type === "FormatSchedulePanel").props.output.id, "saved");
  }
});


test("sample slideshow Schedule preview stays non-publishing and preserves ordered images", () => {
  const finalSlideshow = { id: "local-slideshow-sample", title: "Sample only", slides: ["/one.jpg", "/two.jpg"] };
  const h = harness("slideshow", "", { finalSlideshow });
  const panel = nodes(h.render()).find(n => n.type === "FormatSchedulePanel");
  assert.equal(panel.props.localPreview, true);
  assert.equal(panel.props.output.kind, "library_item");
  assert.deepEqual(panel.props.output.slides, finalSlideshow.slides);
  assert.equal(panel.props.output.url, "/one.jpg");
});

test("sample slideshow props cannot become outputs in the live workflow or another format", () => {
  const finalSlideshow = { id: "local-slideshow-sample", title: "Sample only", slides: ["/one.jpg", "/two.jpg"] };
  for (const [format, local] of [["slideshow", false], ["hook", true], ["wall_text", true]]) {
    const h = harness(format, "", { local, finalSlideshow });
    assert.equal(nodes(h.render()).find(n => n.type === "FormatSchedulePanel").props.output, null);
  }
});

test("Hook Recreate opens free starting-frame preparation only behind its release gate and reopens the same draft", () => {
  const reference = { id: "hook-first", format: "hook", title: "Hook sample", slides: [], videoUrl: "https://media.example.test/source.mp4", posterUrl: "/poster.jpg" };
  for (const keyframeEnabled of [false, true]) {
    const h = harness("hook", "", { local: false, selected: null, catalogue: [reference], keyframeEnabled });
    h.source.mode = "generate";
    nodes(h.render()).find(n => n.type === "ReferenceCard").props.onRecreate();
    let prep = nodes(h.render()).find(n => n.type === "HookStartingFrameWorkspace");
    if (!keyframeEnabled) { assert.equal(prep, undefined); assert.equal(h.params().has("hookFrameDraft"), false); continue; }
    assert.equal(prep.props.reference.id, reference.id); assert.equal(prep.props.ownerId, "owner");
    const id = prep.props.draftId;
    assert.match(id, /^[\da-f-]{36}$/i); assert.equal(h.params().get("hookRecreation"), "starting_image");
    prep.props.onClose(); assert.equal(h.params().has("hookRecreation"), false);
    assert.equal(nodes(h.render()).some(n => n.type === "HookStartingFrameWorkspace"), false);
    nodes(h.render()).find(n => n.type === "ReferenceCard").props.onRecreate();
    prep = nodes(h.render()).find(n => n.type === "HookStartingFrameWorkspace");
    assert.equal(prep.props.draftId, id, "Closing and reopening preserves the image preparation");
    assert.equal(h.reads.length, 0, "Preparing does not submit or collect a generated video");
  }
});

test("returning from Recreate exposes the exact selected prompt and clears source provenance for instructions alone", () => {
  for (const format of ["hook", "wall_text"]) {
    const first = { id: "first", format, title: "First", slides: [], videoUrl: "/first.mp4", generationPrompt: "OPENING: PHASE [0–2s]: Look left, then smile." };
    const second = { ...first, id: "second", generationPrompt: "OPENING: PHASE [0–3s]: Turn toward camera and wave." };
    const h = harness(format, "", { local: false, selected: null, catalogue: [first, second], keyframeEnabled: true });
    h.source.mode = "generate";
    nodes(h.render()).filter(n => n.type === "div" && typeof n.props?.ref === "function").forEach(n => n.props.ref({ clientWidth: 0 }));
    const view = () => nodes(h.render()).find(n => n.type === "generation-panel").props.recreateView;
    for (const selected of [first, second]) {
      nodes(h.render()).find(n => n.type === "ReferenceCard" && n.props.reference.id === selected.id).props.onRecreate();
      nodes(h.render()).find(n => n.type === "HookStartingFrameWorkspace").props.onClose();
      assert.equal(view().startingFramePreparation.instructions, selected.generationPrompt);
    }
    assert.equal(view().startingFramePreparation.onUseInstructionsAlone(), true);
    assert.equal(view().startingFramePreparation, undefined);
    assert.equal(view().referenceVideoUrl ?? null, null);
    assert.equal(view().workflow.reference ?? null, null);
    for (const name of ["refId", "refType", "sourceUrl", "exploreRecreate", "hookFrameDraft", "hookRecreation"]) assert.equal(h.params().has(name), false);
  }
});

test("Wall enters its own starting-frame preparation while Slideshows retain their image workflow", () => {
  for (const [format, local] of [["wall_text", false], ["slideshow", false]]) {
    const reference = { id: "example", format, title: "Example", slides: [], videoUrl: "https://media.example.test/source.mp4", posterUrl: "/poster.jpg" };
    const h = harness(format, "", { local, selected: null, catalogue: [reference], keyframeEnabled: true });
    nodes(h.render()).find(n => n.type === "ReferenceCard").props.onRecreate();
    const preparation = nodes(h.render()).find(n => n.type === "HookStartingFrameWorkspace");
    assert.equal(Boolean(preparation), format === "wall_text");
    if (preparation) assert.equal(preparation.props.preparationFormat, "wall_text");
    assert.equal(h.params().has("hookFrameDraft"), format === "wall_text");
  }
});

test("local Hook Recreate opens the actual preparation component with isolated source-only access", () => {
  const reference = { id: "hook-first", format: "hook", title: "Hook sample", slides: [], videoUrl: "https://media.example.test/source.mp4", posterUrl: "/poster.jpg" };
  const h = harness("hook", "", { local: true, selected: null, catalogue: [reference], keyframeEnabled: true });
  nodes(h.render()).find(n => n.type === "ReferenceCard").props.onRecreate();
  const prep = nodes(h.render()).find(n => n.type === "HookStartingFrameWorkspace");
  assert.ok(prep); assert.equal(prep.props.ownerId, "local-preview-owner");
  assert.equal(prep.props.previewRuntime.generationDisabledReason, "Local source preview only");
  assert.equal(h.params().get("hookRecreation"), "starting_image");
  for (const name of ["sourceUrl", "refType", "exploreRecreate"]) assert.equal(h.params().has(name), false);
});

test("an explicit Hook preparation reload restores only a valid draft ID with the release gate enabled", () => {
  const reference = { id: "hook-first", format: "hook", title: "Hook sample", slides: [], videoUrl: "https://media.example.test/source.mp4", posterUrl: "/poster.jpg" };
  const id = "00000000-0000-4000-8000-000000000001";
  for (const [keyframeEnabled, draftId, expected] of [[true, id, true], [false, id, false], [true, "broken", false]]) {
    const h = harness("hook", `refId=hook-first&hookFrameDraft=${draftId}&hookRecreation=starting_image`, { local: false, selected: null, catalogue: [reference], keyframeEnabled });
    assert.equal(nodes(h.render()).some(n => n.type === "HookStartingFrameWorkspace"), expected);
  }
});

test("cancelling a different Hook replacement preserves the approved composer frame and replacement receipt", () => {
  const first = { id: "hook-first", format: "hook", title: "First Hook", slides: [], videoUrl: "https://media.example.test/source.mp4" };
  const second = { ...first, id: "hook-second", title: "Second Hook" };
  const h = harness("hook", "", { local: false, selected: null, catalogue: [first, second], keyframeEnabled: true });
  const cards = () => nodes(h.render()).filter(node => node.type === "ReferenceCard");
  cards().find(node => node.props.reference.id === first.id).props.onRecreate();
  let preparation = nodes(h.render()).find(node => node.type === "HookStartingFrameWorkspace");
  const selected = { ownerId: "owner", draftId: preparation.props.draftId, referenceId: first.id, assetId: "owned-approved-frame" };
  preparation.props.onUseStartingFrame(selected);
  cards().find(node => node.props.reference.id === second.id).props.onRecreate();
  preparation = nodes(h.render()).find(node => node.type === "HookStartingFrameWorkspace");
  const replacementId = preparation.props.draftId; assert.equal(preparation.props.reference.id, second.id);
  preparation.props.onClose();
  const active = cards().find(node => node.props.isSelected); assert.equal(active.props.reference.id, first.id);
  assert.equal(h.params().get("hookFrameDraft"), replacementId);
  cards().find(node => node.props.reference.id === second.id).props.onRecreate();
  preparation = nodes(h.render()).find(node => node.type === "HookStartingFrameWorkspace");
  assert.equal(preparation.props.draftId, replacementId, "an accepted/uncertain replacement remains recoverable");
});
