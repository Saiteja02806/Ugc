import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { talkingHeadReferenceSettings, visibleTalkingHeadReferences } from "../lib/explore/talking-head-reference.ts";
import { getVideoReferencePolicy } from "../lib/ai-studio/video-reference-policy.ts";
import * as sessions from "../lib/explore/workflow-session.ts";

import * as recreateTypes from "../lib/explore/recreate-types.ts";
import * as videoFeed from "../lib/explore/video-reference-feed.ts";
import * as workflowRecipes from "../lib/explore/workflow-recipes.ts";

const catalogue = JSON.parse(readFileSync("lib/explore/talking-head-reference-catalog.json", "utf8"));
function load(file, imports, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(file, "utf8"), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: key => { assert.ok(key in imports, key); return imports[key]; }, AbortController, Error, ...globals });
  return exports;
}
function harness({ saved = {}, loadFile = async reference => ({ name: reference.id, type: "video/mp4" }), items = catalogue.items } = {}) {
  let cursor = 0, session = { ...sessions.createWorkflowSession("owner"), ...saved }, mediaRevision = 0;
  const slots = [], effects = [], settings = [], writes = [], downloads = [], limits = [];
  const react = {
    useState(value) { const i = cursor++; if (!(i in slots)) slots[i] = typeof value === "function" ? value() : value; return [slots[i], next => { slots[i] = typeof next === "function" ? next(slots[i]) : next; }]; },
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; }, useCallback: fn => fn,
    useEffect(fn, deps) { const i = cursor++, previous = slots[i]; if (!previous || !deps || deps.some((value, n) => !Object.is(value, previous.deps?.[n]))) effects.push(() => { previous?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; }); },
  };
  const media = { asset: null, loading: false, error: null,
    async chooseRemote(loader, options) { limits.push(options); const revision = ++mediaRevision; media.loading = true; try { const file = await loader(); if (revision !== mediaRevision) return false; media.asset = { name: file.name, file, url: "blob:"+file.name, duration: 3.3 }; return true; } catch { media.error = "Download failed"; return false; } finally { if (revision === mediaRevision) media.loading = false; } },
    async choose(file) { mediaRevision++; media.asset = { name: file.name, url: "blob:"+file.name, file }; return true; },
    remove() { mediaRevision++; media.asset = null; media.error = null; },
  };
  const query = { data: items, isPending: false, isError: false, refetch() {} };
  const mod = load("components/explore/use-talking-head-reference.ts", { react,
    "@tanstack/react-query": { useQuery: () => query }, "./use-local-workflow-media": { useLocalWorkflowMedia: () => media },
    "@/components/billing/use-billing-subscription": { useBillingSubscription: () => ({ isSuccess: true, isError: false, data: { isActive: true, planKey: "starter" } }) },
    "@/lib/billing/policy": { isPaidBillingPlan: (plan) => plan === "starter" || plan === "growth" || plan === "startup" },
    "@/lib/explore/video-reference-feed": { isReferenceFeedLocked: () => false },
    "@/lib/explore/talking-head-reference": { talkingHeadReferenceSettings },
    "@/lib/ai-studio/video-reference-policy": { getVideoReferencePolicy },
    "@/lib/explore/talking-head-reference-client": { fetchTalkingHeadReferences() {}, loadTalkingHeadReferenceFile: async reference => { downloads.push(reference.id); return loadFile(reference); } },
  });
  const render = () => { cursor = 0; const result = mod.useTalkingHeadReference({ ownerId: "owner", enabled: true, session, settings: { ...session.generationSettings, model: "seedance_2_5" }, onSettingsChange: next => settings.push(next), updateSession: next => { session = next(session); writes.push(session); } }); while (effects.length) effects.shift()(); return result; };
  return { render, media, query, settings, writes, downloads, limits, session: () => session };
}
const tick = () => new Promise(setImmediate);

test("retired Talking Head cards are hidden in both modes while archived saved references restore", async () => {
  const retired = ["talking-outdoor-discovery", "talking-outdoor-reaction", "talking-surprised-story"];
  const expected = ["talking-warm-story", "talking-room-explainer-full", "talking-car-explainer", "talking-discovery-full", "talking-mug-story", "talking-emmgr4c3", "talking-tessam-bible", "talking-studywithsab", "talking-bittenbyaturtle", "talking-studywithsawyer", "talking-carla-eatsss", "talking-taliameals"];
  const replaced = new Set(["talking-discovery-full", "talking-bittenbyaturtle", "talking-carla-eatsss", "talking-taliameals", "talking-studywithsab"]);
  // 2026-12-09 (UGC-LIB-20261209 owner restore): sophia, websites, katie, lauren and studywithsab are visible again in catalogue order.
  const currentExpected = ["talking-warm-story", "talking-room-explainer-full", "talking-car-explainer", "talking-mug-story", "talking-sophia-designsthings", "talking-emmgr4c3", "talking-tessam-bible", "talking-websites-explainer", "talking-katiemeidt8", "talking-studyfetchlauren", "talking-studywithsab", "talking-studywithsawyer", "talking-discovery-hook-v2", "talking-bittenbyaturtle-hook-v2", "talking-kamile-kitchen-discovery", "talking-nicki-kitchen-reaction"];
  void expected; void replaced;
  const jsx = (type, props) => ({ type, props });
  let warmed = 0, chosen = 0;
  const { TalkingHeadReferences } = load("components/explore/talking-head-references.tsx", {
    react: { useState: value => [value, () => {}], useEffect: () => {} },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "lucide-react": { RotateCcw: "rotate" }, "./cutout-empty-state": { CutoutEmptyState: "CutoutEmptyState" },
    "@/components/generation/use-ai-studio-access": { useAIStudioAccess: () => "pro" },
    "./reference-feed-upgrade": { useFullVideoReferenceFeed: () => ({ unlimited: true }), ReferenceFeedUpgrade: "upgrade" },
    "@/lib/explore/recreate-types": recreateTypes,
    "@/lib/explore/video-reference-feed": videoFeed,
    "@/lib/explore/workflow-recipes": workflowRecipes,
    "@/lib/utils": { cn: (...parts) => parts.filter(Boolean).join(" ") },
    "./recreate-workspace": { FilterMenu: "filter", ProductFitFocusToggle: "productFit", ReferenceCard: "reference", ReferencePreviewDialog: "preview", ReferenceGridSkeleton: "loading", LoadError: "error" },
    "@/lib/explore/talking-head-reference": { visibleTalkingHeadReferences },
    "./talking-head-references.module.css": { default: {} },
    "./workflow-studio.module.css": { default: { referenceRecreateButton: "referenceRecreateButton" } },
    "./lazy-hook-starting-frame-workspace": { preloadHookStartingFrameWorkspace: async () => { warmed++; } },
    "./use-starting-frame-preload": { useStartingFramePreload: () => () => {} },
  });
  function nodes(value) {
    if (!value || typeof value !== "object") return [];
    if (Array.isArray(value)) return value.flatMap(nodes);
    return [value, ...nodes(value.props?.children)];
  }
  for (const startingFrameEnabled of [false, true]) {
    const tree = TalkingHeadReferences({ items: catalogue.items.map(item => ({ ...item, format: "hook", category: null, categoryLabel: null, slides: [] })), startingFrameEnabled, loading: false, failed: false, disabled: false, selectedId: retired[0], onChoose() { chosen++; }, onRetry() {} });
    const refs = nodes(tree).filter(node => node.type === "reference");
    assert.deepEqual(refs.map(node => node.props.reference.id), currentExpected);
    assert.ok(refs.every(node => node.props.formatBadge === "Talking Head"), "Every static Talking Head card displays its format badge");
    assert.equal(nodes(tree).some(node => node.props?.["data-talking-head-format-filter"] !== undefined), false, "Format filter pills stay hidden when only 1 format is present");
    const action = nodes(tree).find(node => node.type === "button" && node.props.onPointerEnter);
    assert.match(action.props["aria-label"], /^(Recreate|Preview) /);
    assert.equal(action.props.children[0]?.type, "rotate");
    assert.match(action.props.children[1]?.props.children, /^(Recreate|Preview only)$/);
    assert.equal(action.props.className, "referenceRecreateButton");
    const before = warmed;
    action.props.onPointerEnter(); action.props.onFocus();
    assert.equal(warmed - before, startingFrameEnabled ? 2 : 0);
    assert.equal(chosen, 0, "Pointer/focus preparation must never choose a reference or generate");
  }
  for (const id of retired) {
    const h = harness({ saved: { talkingReferenceId: id, referenceInstructions: "Keep saved direction" } });
    h.render(); await tick();
    assert.equal(h.render().selectedId, id);
    assert.equal(h.render().videoReference.asset.name, id);
    assert.equal(h.render().instructions, "Keep saved direction");
    assert.equal(h.render().videoReference.loading, false);
  }
});

test("catalogue preserves archival clips and supplied additions, including full-length previews", () => {
  assert.equal(catalogue.items.length, 35);
  assert.equal(catalogue.items.filter(item => item.durationSeconds > 30).length, 15);
  assert.equal(new Set(catalogue.items.map(item => item.id)).size, catalogue.items.length);
  for (const item of catalogue.items) {
    assert.match(item.id, /^talking-[a-z0-9-]+$/);
    assert.ok(item.durationSeconds > 0 && item.durationSeconds < 120);
    assert.match(item.sourceUrl, /^https:\/\/www\.(?:tiktok\.com\/@[^/]+\/video\/\d+|instagram\.com\/reel\/[A-Za-z0-9_-]+\/)$/);
    const localBase = "public/explore/talking-head-references/v1/" + item.id;
    const sourcePath = item.videoUrl.startsWith("/") ? "public"+item.videoUrl : localBase+".mp4";
    assert.ok(existsSync(sourcePath));
    assert.ok(existsSync(item.posterUrl.startsWith("/") ? "public"+item.posterUrl : localBase+".jpg"));
    if (item.id === "talking-mug-story") {
      assert.equal(item.previewVideoUrl, "/explore/talking-head-references/v1/previews/talking-mug-story-full.mp4");
      assert.ok(existsSync("public" + item.previewVideoUrl));
    } else if (item.id === "talking-studywithsab") {
      // 2026-12-09 owner decision: card shows only the 0–44.5s talking hook; the app demo is trimmed off.
      assert.equal(item.previewVideoUrl, "/explore/talking-head-references/v1/previews/talking-studywithsab-hook.mp4");
      assert.ok(statSync("public" + item.previewVideoUrl).size < statSync(sourcePath).size);
    } else if (existsSync(sourcePath) && statSync(sourcePath).size > 10 * 1024 ** 2) {
      assert.match(item.previewVideoUrl ?? "", /^\/explore\/talking-head-references\/v1\/previews\/talking-[a-z0-9-]+\.mp4$/);
      const previewPath = "public"+item.previewVideoUrl;
      assert.ok(existsSync(previewPath));
      assert.ok(statSync(previewPath).size < statSync(sourcePath).size, item.id);
    } else assert.equal(item.previewVideoUrl, undefined);
    assert.match(item.generationPrompt, /user's own spoken message/);
    assert.doesNotMatch(JSON.stringify(item), /fullvideo_ignore|[A-Z]:\\/);
  }
});

test("all visible Talking Head discovery cards play without hook-only preview trims", () => {
  const long = visibleTalkingHeadReferences(catalogue.items).filter(item => item.durationSeconds > 4);
  assert.equal(long.length, 13);
  for (const item of long) {
    const playback = recreateTypes.referencePlayback(item);
    assert.equal(item.hookPreviewVideoUrl, undefined, `${item.id} must play without hook-only trim`);
    assert.equal(playback.url, item.previewVideoUrl ?? item.videoUrl);
    assert.ok(statSync("public" + playback.url).size > 0);
  }
  for (const item of catalogue.items.filter(item => item.durationSeconds <= 4)) {
    assert.equal(item.hookPreviewVideoUrl, undefined);
  }
  assert.deepEqual(recreateTypes.referencePlayback({ videoUrl: "/source.mp4", previewVideoUrl: "/compressed.mp4" }), {
    url: "/compressed.mp4", fallbackUrl: "/source.mp4",
  });
});

test("Kamile talking-head defaults say the heard words and leave the on-screen caption out", () => {
  const expected = {
    "talking-kamile-mirror-discovery": /She speaks once, out loud: “No way\.”/u,
    "talking-kamile-car-what": /She speaks once, out loud: “What\?”/u,
    "talking-kamile-lowlight-what": /She speaks once, out loud: “What\?”/u,
    "talking-kamile-kitchen-discovery": /She speaks once, out loud: “Are you joking\?”/u,
  };
  for (const [id, spoken] of Object.entries(expected)) {
    const item = catalogue.items.find(reference => reference.id === id);
    assert.ok(item, id);
    assert.match(item.generationPrompt, spoken);
    assert.match(item.generationPrompt, /user's own spoken message/u);
    assert.doesNotMatch(item.generationPrompt, /silently mouths|no audible voice/u);
    assert.doesNotMatch(item.generationPrompt, /Lidl|Aldi/iu);
  }
});

test("short Talking Head defaults preserve the observed gesture and final expression", () => {
  const prompt = id => catalogue.items.find(item => item.id === id).generationPrompt;
  assert.match(prompt("talking-bittenbyaturtle-hook-v2"), /0\.70–1\.30s: the screen-right hand[\s\S]+small closed-lip smile/u);
  assert.match(prompt("talking-kamile-mirror-discovery"), /1\.23–1\.33s: lift the screen-left fingertips[\s\S]+lips still parted and upper teeth visible/u);
  assert.match(prompt("talking-kamile-lowlight-what"), /eyes open[\s\S]+1\.45–1\.90s:[\s\S]+fingertips release[\s\S]+knitted brows and a narrowed, questioning look/u);
});

test("reference model selection respects actual whole-clip limits without trimming", () => {
  assert.deepEqual(talkingHeadReferenceSettings("wan_3_0", 27.867, ["wan_3_0", "seedance_2_5"]), { model: "seedance_2_5", duration: 28 });
  assert.equal(talkingHeadReferenceSettings("wan_3_0", 14.14).model, "wan_3_0");
  for (const duration of [35.267, 46.416]) assert.throws(() => talkingHeadReferenceSettings("seedance_2_5", duration), /Preview only.*30 seconds/);
  assert.throws(() => talkingHeadReferenceSettings("wan_3_0", 27.867, ["wan_3_0"]), /unavailable/);
});

test("long previews cannot replace a usable attachment or be submitted as a shortened reference", async () => {
  const h = harness(); await h.render().choose(catalogue.items[0].id);
  assert.equal(await h.render().choose("talking-warm-story"), false);
  assert.equal(h.render().selectedId, catalogue.items[0].id);
  assert.match(h.render().videoReference.error, /Preview only/);
  assert.deepEqual(h.downloads, [catalogue.items[0].id]);
  assert.equal(await h.render().choose("talking-tessam-bible"), true);
  assert.equal(h.limits.at(-1).maxDuration, 30);
});

test("reference duration rounds to nearest supported second, retaining model bounds", () => {
  assert.equal(talkingHeadReferenceSettings("wan_3_0", 3.3).duration, 3);
  assert.equal(talkingHeadReferenceSettings("wan_3_0", 3.7).duration, 4);
  assert.equal(talkingHeadReferenceSettings("seedance_2_5", 3.3).duration, 4, "Seedance's minimum is four seconds; never send an unsupported duration");
  assert.ok(talkingHeadReferenceSettings("seedance_2_5", 1.567).duration >= 2);
});

test("choosing an example attaches one video and editable reference directions without changing user instructions or demo", async () => {
  const h = harness({ saved: { instructions: "Keep my product message", demoAssetId: "00000000-0000-4000-8000-000000000001" } });
  assert.equal(await h.render().choose(catalogue.items[0].id), true);
  assert.equal(h.render().selectedId, catalogue.items[0].id);
  assert.equal(h.render().instructions, catalogue.items[0].generationPrompt);
  assert.ok(h.render().videoReference.asset.file);
  assert.equal(h.session().instructions, "Keep my product message");
  assert.equal(h.session().demoAssetId, "00000000-0000-4000-8000-000000000001");
  h.render().changeInstructions("My reference direction");
  assert.equal(h.session().referenceInstructions, "My reference direction");
  h.render().videoReference.remove();
  assert.equal(h.render().selectedId, null); assert.equal(h.render().instructions, "");
  assert.equal(h.session().instructions, "Keep my product message");
});

test("reload reacquires the exact saved reference and retains edited directions without resetting model settings", async () => {
  const h = harness({ saved: { talkingReferenceId: catalogue.items[0].id, referenceInstructions: "Keep edited directions" } });
  h.render(); await tick();
  assert.equal(h.render().videoReference.loading, false);
  assert.deepEqual(h.downloads, [catalogue.items[0].id]);
  assert.equal(h.render().instructions, "Keep edited directions"); assert.equal(h.settings.length, 0);
});

test("editing reference directions while recovery downloads cannot be overwritten by its stale state", async () => {
  let finish;
  const h = harness({ saved: { talkingReferenceId: catalogue.items[0].id, referenceInstructions: "Earlier directions" }, loadFile: () => new Promise(resolve => { finish = resolve; }) });
  h.render(); h.render().changeInstructions("New directions while loading");
  finish({ name: catalogue.items[0].id }); await tick();
  assert.equal(h.render().instructions, "New directions while loading");
  assert.equal(h.session().referenceInstructions, "New directions while loading");
});

test("failed reference replacement preserves the previous attachment/directions and blocks stale generation", async () => {
  let fail = false;
  const h = harness({ loadFile: async reference => { if (fail) throw Error("Offline"); return { name: reference.id }; } });
  await h.render().choose(catalogue.items[0].id);
  const previous = h.render().videoReference.asset;
  fail = true; assert.equal(await h.render().choose("talking-outdoor-discovery"), false);
  assert.equal(h.render().videoReference.asset, previous);
  assert.equal(h.render().selectedId, catalogue.items[0].id);
  assert.ok(h.render().videoReference.error);
});

test("late downloads cannot replace a newer choice and cancelled choices cannot restore a reference", async () => {
  let finish;
  const h = harness({ loadFile: reference => reference.id === catalogue.items[0].id ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({ name: reference.id }) });
  const first = h.render().choose(catalogue.items[0].id);
  await h.render().choose("talking-outdoor-discovery");
  finish({ name: catalogue.items[0].id }); await first;
  assert.equal(h.render().selectedId, "talking-outdoor-discovery");
  assert.equal(h.render().videoReference.asset.name, "talking-outdoor-discovery");
  const pending = h.render().choose(catalogue.items[0].id);
  h.render().videoReference.remove(); finish({ name: catalogue.items[0].id }); await pending;
  assert.equal(h.render().selectedId, null); assert.equal(h.render().videoReference.asset, null);
});

test("catalogue ID and edited directions persist in verified sessions; malformed values fail recovery", () => {
  const session = { ...sessions.createWorkflowSession("owner"), talkingReferenceId: catalogue.items[0].id, referenceInstructions: "My directions" };
  assert.equal(sessions.readWorkflowSession(sessions.serializeWorkflowSession(session), "owner").referenceInstructions, "My directions");
  for (const patch of [{ talkingReferenceId: "https://untrusted.test/video" }, { referenceInstructions: "x".repeat(8001) }]) assert.throws(() => sessions.serializeWorkflowSession({ ...session, ...patch }));
});

test("catalogue access requires authentication and enforces free 6-card cap + sourceUrl stripping while paid sees all", async () => {
  let allowed = false, reads = 0, paid = false;
  class AuthError extends Error { status = 401; }
  const videoFeed = await import("../lib/explore/video-reference-feed.ts");
  const { isPaidBillingPlan } = await import("../lib/billing/policy.ts");
  const route = load("app/api/explore/talking-head-references/route.ts", {
    "@/lib/billing/policy": { isPaidBillingPlan },
    "@/lib/billing/subscription-db": { getUserSubscription: async () => (paid ? { isActive: true, planKey: "starter" } : { isActive: false, planKey: "free" }) },
    "@/lib/explore/talking-head-reference-catalog": { getTalkingHeadReferences() { reads++; return catalogue.items; } },
    "@/lib/explore/talking-head-reference": { visibleTalkingHeadReferences: (items) => items.filter((item) => !item.archived) },
    "@/lib/explore/video-reference-feed": videoFeed,
    "@/lib/firebase/server-auth": { FirebaseAuthRequestError: AuthError, requireFirebaseUser: async () => { if (!allowed) throw new AuthError(); return { uid: "owner" }; } },
  }, { Response });
  assert.equal((await route.GET(new Request("https://app.test/api"))).status, 401); assert.equal(reads, 0);
  allowed = true;
  const freeResponse = await route.GET(new Request("https://app.test/api"));
  assert.equal(freeResponse.status, 200);
  const freeBody = await freeResponse.json();
  assert.equal(freeBody.items.length, videoFeed.FREE_VIDEO_REFERENCE_LIMIT);
  assert.equal(freeBody.hasLockedReferences, true);
  assert.equal(freeBody.items.every((item) => item.sourceUrl === undefined && item.instagramUrl === undefined), true);
  paid = true;
  const paidResponse = await route.GET(new Request("https://app.test/api"));
  assert.equal(paidResponse.status, 200);
  const paidBody = await paidResponse.json();
  assert.equal(paidBody.items.length, catalogue.items.length);
  assert.equal(paidBody.hasLockedReferences, false);
});
