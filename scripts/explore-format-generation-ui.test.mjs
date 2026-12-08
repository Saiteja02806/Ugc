import assert from "node:assert/strict";
import * as startingFrameAnimation from "../lib/explore/starting-frame-animation-input.ts";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import path from "node:path";
import ts from "typescript";
import * as remixSource from "../lib/explore/remix-source.ts";
import * as pendingGeneration from "../lib/ai-studio/pending-generation.ts";
import * as readDeadline from "../lib/http/read-deadline.ts";
import * as slideshowBatch from "../worker/src/lib/slideshow-generation-batch.ts";
import * as slideshowGroups from "../lib/explore/slideshow-generation-groups.ts";
import * as referencePrompts from "../lib/explore/reference-video-prompts.ts";
import * as startingFrameVideo from "../worker/src/lib/hook-starting-frame-video.ts";
import * as wallInitialTextLayout from "../worker/src/lib/wall-initial-text-layout.ts";

function load(file, imports = {}, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), { fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, process: { env: {} }, require: name => {
    if (name === "../../lib/explore/motion-phase-display.ts") return load("lib/explore/motion-phase-display.ts");
    if(name === "../../worker/src/lib/video-prompt-policy") return load("worker/src/lib/video-prompt-policy.ts");
    if (name === "@/worker/src/lib/hook-starting-frame-video") return startingFrameVideo;
    if (name === "@/lib/explore/starting-frame-photo-selection") return load("lib/explore/starting-frame-photo-selection.ts");
    if (name === "../../worker/src/lib/wall-initial-text-layout.ts") return wallInitialTextLayout;
    // Authenticated asynchronous photo restoration is exercised with the actual
    // hook in starting-frame-photo-carryover.test.mjs. These fixtures isolate
    // composer controls and manual submission after restoration has settled.
    if (name === "@/components/explore/use-starting-frame-photos") return { useStartingFramePhotos: () => ({ pending: false, error: null, remember() {} }) };
    if (name === "@/components/explore/use-recent-influencer-photos") return { useRecentInfluencerPhotos: () => ({ pending: false, remember() {} }) };
    if (name === "@/lib/explore/starting-frame-animation-input") return startingFrameAnimation;
    if (name === "@/lib/explore/slideshow-generation-recovery") return load("lib/explore/slideshow-generation-recovery.ts");
    if (name in imports) return imports[name];
    if (name === "@/components/explore/slideshow-clarification-notice") return load("components/explore/slideshow-clarification-notice.tsx", imports, globals);
    if (name === "@/lib/explore/slideshow-face-swap") return load("lib/explore/slideshow-face-swap.ts", imports, globals);
    if (name === "../../worker/src/lib/slideshow-generation-batch.ts" || name === "@/worker/src/lib/slideshow-generation-batch") return slideshowBatch;
    if (name === "@/lib/explore/slideshow-generation-groups") return slideshowGroups;
    if (name === "@/lib/explore/slideshow-composer-draft") return load("lib/explore/slideshow-composer-draft.ts");
    if (name === "../../lib/explore/reference-video-prompts.ts" || name === "../../lib/explore/reference-video-prompt-utils.ts") return referencePrompts;
    if (name === "../explore/remix-source.ts") return remixSource;
    if (name === "@/lib/explore/slideshow-image") return { resolveSlideshowImage: async image => image };
    if (name === "@/worker/src/lib/image-reference-context") return load("worker/src/lib/image-reference-context.ts");
    if (name.startsWith("./")) return load(path.posix.join(path.posix.dirname(file), name), imports, globals);
    if (name.startsWith("@/components/") || name === "lucide-react") return new Proxy({}, { get: (_, component) => String(component) });
    throw new Error(`Unexpected import ${name}`);
  }, ...globals });
  return exports;
}
function harness(format, { reference = true, referenceUrls, slideshowSources, slideshowSlideCount, slideshowFaceSwap, generationResponse, regenerationTarget, access = "pro", preview = false, captureRequests = false, completedJob = null, completedJobs = null, persistedJobId = completedJob?.id ?? null, wanEnabled = false, seedanceEnabled = false, initialStorage = [], recoveredBatch = null, startingFrameRequired = false, sourceInstructions = "The source creator looks toward the camera and smiles.", allowInstructionsAlone = true, freeVideoPassAvailable = false, creditsRemaining = 1000, automaticHookTextEnabled = false } = {}) {
  const events = [], controls = {}, results = {};
  const requests = [], states = [], errors = [];
  let responseQuestions = null;
  const effects = [], readyVideos = [], selectedVersions = [], autoVersions = [];
  const jobs = completedJobs ?? (completedJob ? [completedJob] : []);
  const fixtureUser = { uid: "test-owner" };
  let cursor = 0, refCursor = 0, effectCursor = 0;
  const refs = [], effectDependencies = [];
  let promptSet = false, rendering = false, stateChanged = false;
  const imports = {
    react: {
      useState(initial) { let value = typeof initial === "function" ? initial() : initial;
        const index = cursor++;
        if (!promptSet && value === "") { promptSet = true; value = "My requested changes"; }
        if (!(index in states)) states[index] = value;
        return [states[index], next => { const value = typeof next === "function" ? next(states[index]) : next; if (rendering && !Object.is(states[index], value)) stateChanged = true; states[index] = value; }]; },
      useRef(value) { return refs[refCursor++] ??= { current: value }; },
      useEffect(callback, deps) {
        const index = effectCursor++, prior = effectDependencies[index];
        if (!prior || !deps || deps.some((value, i) => !Object.is(value, prior[i]))) {
          effectDependencies[index] = deps ?? [];
          // Submission-only fixtures still execute the actual account lifecycle.
          if (callback.toString().includes("activeUserIdRef.current =") || callback.toString().includes("activeGalleryVideoUrl.current =")) callback();
          else if (jobs.length) effects.push(callback);
        }
      }, useMemo: fn => fn(), useCallback: fn => fn,
      // Read-through stub for the concurrent free-pass cookie subscription.
      useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    },
    "react/jsx-runtime": { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: "Fragment" },
    "@tanstack/react-query": { useQuery: () => ({ data: undefined, isPending: false, isFetching: false, isError: false }), useQueryClient: () => ({ invalidateQueries: async () => {} }) },
    "next/navigation": { usePathname: () => `/explore/${format}`, useRouter: () => ({}), useSearchParams: () => new URLSearchParams(captureRequests ? `refType=${format}&refId=${format}-fixture&exploreRecreate=1` : "") },
    "next/link": "Link",
    "@/contexts/auth-context": { useAuth: () => ({ loading: false, user: fixtureUser }) },
    "@/components/explore/explore-free-video-pass-badge": { subscribeToFreeVideoPassCookie: () => () => {}, hasFreeVideoPassActiveCookie: () => false, getServerFreeVideoPassSnapshot: () => false },
    "@/lib/billing/generation-credit-policy": { DEFAULT_VIDEO_GENERATION_CREDITS_PER_SECOND: 4, getVideoModelCreditsPerSecond: () => 4 },
    "@/lib/ai-studio/generation-settings": load("lib/ai-studio/generation-settings.ts", {}, { process: { env: { NEXT_PUBLIC_ENABLE_OPENROUTER_WAN: String(wanEnabled), NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE: String(seedanceEnabled) } } }),
    "@/lib/ai-studio/video-reference-policy": load("lib/ai-studio/video-reference-policy.ts", { "./generation-settings": load("lib/ai-studio/generation-settings.ts") }),
    "@/lib/ai-studio/media-client": jobs.length ? { fetchAIStudioMediaAssets: async () => [], fetchAIStudioMediaAsset: async id => ({
      id, collection: format === "slideshow" ? "image" : "video", sourceType: format === "slideshow" ? "generated_image" : "generated_video", status: "ready", title: "Generated hook", url: "/generated-hook.mp4", durationSeconds: 3, ratio: "9:16", createdAt: "2026-10-09T00:00:00Z", metadata: {},
    }) } : {},
    "@/lib/ai-studio/media-results": load("lib/ai-studio/media-results.ts"),
    "@/lib/ai-studio/image-history": load("lib/ai-studio/image-history.ts"),
    "@/lib/ai-studio/video-history": load("lib/ai-studio/video-history.ts"),
    "@/lib/ai-studio/video-generation-state": load("lib/ai-studio/video-generation-state.ts"),
    "@/lib/ai-studio/generation-session": load("lib/ai-studio/generation-session.ts"),
    "@/lib/ai-studio/pending-generation": pendingGeneration,
    "@/components/explore/slideshow-prompt-improver": { useSlideshowPromptImprover: options => ({ busy: false, action: { type: "button", props: { onClick: () => options.onChange("One improved prompt for the entire slideshow") } }, feedback: null }) },
    // The real recovery hook is covered by slideshow-reliable-edits.browser.cjs.
    "@/components/explore/use-slideshow-composer-draft": { useSlideshowComposerDraft: () => { const [prompt, setPrompt] = imports.react.useState("My requested changes"); const [images, setImages] = imports.react.useState([]); return { prompt, setPrompt, images, setImages, busy: false, error: null }; } },
    "@/components/generation/use-generation-discovery": { useGenerationDiscovery: args => ({ available: Boolean(recoveredBatch), checking: false, error: null, check: async () => { if (recoveredBatch) args.onRecovered(recoveredBatch.result, recoveredBatch.input); } }) },
    "@/lib/http/read-deadline": readDeadline,
    "@/lib/ai-studio/prompt-policy": load("lib/ai-studio/prompt-policy.ts", { "../../worker/src/lib/video-prompt-policy": load("worker/src/lib/video-prompt-policy.ts") }),
    "@/lib/explore/format-generation-prompt": load("lib/explore/format-generation-prompt.ts", { "@/lib/ai-studio/prompt-policy": load("lib/ai-studio/prompt-policy.ts") }),
    "@/lib/firebase/auth": { getCurrentUserIdToken: () => { events.push("waiting-for-auth"); return captureRequests || jobs.length ? Promise.resolve("fixture-token") : new Promise(() => {}); } },
    "@/lib/jobs/background-job-client": { useStoredBackgroundJobIds: () => completedJobs ? jobs.map(job => job.id) : [], useRecoverableWorkflowJobs: () => ({ queries: jobs.map(data => ({ data })), recovering: false, recoveryError: null }), useBackgroundJobs: () => jobs.map(data => ({ data })), usePersistedJobIdFromUrl: () => persistedJobId,
      persistJobIdInUrl: () => events.push("persist-job-url"),
      useCancelBackgroundJob: () => ({}), useRetryBackgroundJob: () => ({}) },
    "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
  };
  const file = format === "slideshow" ? "components/workspace/ugc-chat-workspace.tsx" : "components/video/video-generation-workspace.tsx";
  const stored = new Map(initialStorage);
  const storage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) };
  const panelModule = load(file, imports, { ...(automaticHookTextEnabled ? { process: { env: { NEXT_PUBLIC_EXPLORE_AUTOMATIC_HOOK_TEXT_ENABLED: "true" } } } : {}), URLSearchParams, AbortSignal, localStorage: storage, navigator: { locks: { request: async (_key, _options, callback) => callback({}) } }, setTimeout: () => 1, clearTimeout() {}, window: { addEventListener() {}, removeEventListener() {}, setTimeout: () => 1, clearTimeout() {}, localStorage: storage }, console: { error: (...values) => errors.push(values.map(String).join(" ")) }, crypto: { randomUUID: () => "00000000-0000-4000-8000-000000000001" }, fetch: async (url, options) => {
    assert.equal(captureRequests, true, "No network requests are allowed");
    if (url.startsWith("/api/ai-studio/generation-requests?")) {
      events.push("recover-request-check");
      return { ok: true, json: async () => ({ ok: true, requestKey: new URLSearchParams(url.split("?")[1]).get("requestKey"), jobs: [], outcome: "unconfirmed" }) };
    }
    requests.push({ url, ...options, body: JSON.parse(options.body) });
    if (generationResponse) return { ok: true, status: 202, json: async () => generationResponse };
    return responseQuestions ? { ok: false, status: 422, json: async () => ({ ok: false, message: responseQuestions.join(" "), clarifications: responseQuestions }) }
      : { ok: false, json: async () => ({ ok: false, error: "Fixture stops after capturing the request" }) };
  } });
  const Panel = format === "slideshow" ? panelModule.ImageGenerationStudioPanel : panelModule.VideoGenerationStudioPanel;
  const props = { active: true, accessState: access, creditsRemaining, freeVideoPassAvailable, creditCost: 1, recreateView: {
    referenceImageUrls: referenceUrls,
    slideshowSources,
    slideshowSlideCount,
    slideshowFaceSwap,
    referenceImageAssetId: regenerationTarget,
    startingFramePreparation: startingFrameRequired ? { referenceId: "hook-fixture", instructions: sourceInstructions, onOpen: () => events.push("open-starting-frame"),
      onUseInstructionsAlone: () => { if (!allowInstructionsAlone) return false; props.recreateView.onClearReference(); return true; } } : undefined,
    preview, referenceImageUrl: format === "slideshow" && reference ? "https://example.test/reference.png" : undefined, styleVideo: format !== "slideshow" && format !== "studio" && reference ? {url:"https://example.test/style.mp4",name:"Style video",duration:null} : undefined, emptyContent: "Empty",
    workflow: format === "studio" ? undefined : { format, controlsTarget: controls, resultsTarget: results, onGenerationStart: () => events.push("show-results"), onGeneratedVideo: video => readyVideos.push(video), onSelectSlideshow: images => { selectedVersions.push(images); return true; }, onGeneratedSlideshow: images => { autoVersions.push(images); return true; } },
  } };
  props.recreateView.onClearReference = () => { props.recreateView.styleVideo = undefined; props.recreateView.startingFramePreparation = undefined; };
  function find(node, type) {
    if (!node || typeof node !== "object") return null;
    if (node.type === type) return node;
    for (const child of [node.props?.children].flat(Infinity)) { const match = find(child, type); if (match) return match; }
    return null;
  }
  const render = () => { let tree; do { stateChanged = false; rendering = true; cursor = 0; refCursor = 0; effectCursor = 0; tree = Panel(props); rendering = false; } while (stateChanged); return { composer: find(tree, "AiStudioComposer"), output: find(tree, "AiStudioResults") }; };
  return { setQuestions(items) { responseQuestions = items; }, changePreparationInstructions(text) { props.recreateView.startingFramePreparation.instructions = text; }, events, controls, results, requests, errors, readyVideos, selectedVersions, autoVersions, stored, selectStartingFrame(selection) { props.recreateView.startingFrame = selection; return render(); }, selectGallery(video, extraView = {}) { props.recreateView.styleVideo = video; Object.assign(props.recreateView, extraView); return render(); }, clearGallery() { props.recreateView.onClearReference(); return render(); }, flushEffects: async () => { for (const effect of effects.splice(0)) effect(); await new Promise(resolve => setImmediate(resolve)); }, render, ...render() };
}

function resultNodes(tree) {
  return Array.isArray(tree) ? tree.flatMap(resultNodes) : tree && typeof tree === "object" ? [tree, ...resultNodes(tree.props?.children)] : [];
}

function chooseSourceTask(h, value) {
  const selector = resultNodes(h.render().composer.props.promptSupplement).find(node => node.type === "select" && node.props["aria-label"] === "Source video task");
  assert.ok(selector);
  selector.props.onChange({ target: { value } });
}

test("Hook and Wall submit source edits with six ordered photos and return to image-only creation when the source is removed", async () => {
  for (const format of ["hook", "wall_text"]) {
    const h = harness(format, { seedanceEnabled: true, reference: false, captureRequests: true });
    const setting = label => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === label);
    setting("Video model").props.onChange("seedance_2_5");
    const photos = Array.from({ length: 6 }, (_, i) => ({ kind: "image", asset: { id: `face-${i}`, url: `https://owned.test/face-${i}.png`, title: "Face" } }));
    h.render().composer.props.referenceControls.props.onImagesChange(photos);
    h.render().composer.props.referenceControls.props.onChange({ kind: "video", asset: { id: "source", url: "https://owned.test/source.mp4", durationSeconds: 4, fileSizeBytes: 1000 } }, "video");
    let composer = h.render().composer;
    assert.equal(composer.props.generateDisabled, false); assert.equal(composer.props.estimatedCredits, 16);
    assert.equal(composer.props.referenceControls.props.preserveVideoTiming, true);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.referenceVideoMode, "edit");
    assert.equal(h.requests[0].body.model, "seedance_2_5"); assert.equal(h.requests[0].body.generateAudio, false);
    assert.deepEqual(h.requests[0].body.referenceImageUrls, photos.map(photo => photo.asset.url));
    const create = harness(format, { seedanceEnabled: true, reference: false, captureRequests: true });
    create.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model").props.onChange("seedance_2_5");
    create.render().composer.props.referenceControls.props.onImagesChange(photos);
    composer = create.render().composer;
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(create.requests[0].body.referenceVideoMode, undefined);
    assert.equal(create.requests[0].body.referenceVideoUrl, null);
  }
});

test("short Seedance editing and unsupported WAN editing cannot submit until the user explicitly chooses reference creation", async () => {
  for (const format of ["hook", "wall_text"]) for (const model of ["seedance_2_5", "wan_3_0"]) {
    const h = harness(format, { seedanceEnabled: true, wanEnabled: true, reference: false, captureRequests: true });
    h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model").props.onChange(model);
    h.selectGallery({ id: "short", url: "https://owned.test/short.mp4", duration: 3.467 });
    let composer = h.render().composer;
    assert.equal(composer.props.generateDisabled, true);
    assert.match(composer.props.accessMessage, model === "seedance_2_5" ? /4–30 second source/ : /Choose Seedance 2.5 or Google Omni/);
    await composer.props.onSubmit({ preventDefault() {} }); assert.equal(h.requests.length, 0);
    chooseSourceTask(h, "reference"); composer = h.render().composer;
    assert.equal(composer.props.generateDisabled, false);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.referenceVideoMode, "reference"); assert.equal(h.requests[0].body.model, model);
  }
});

test("Hook and Wall default to Sound off and submit the explicitly toggled choice with or without a source", async () => {
  for (const format of ["hook", "wall_text"]) for (const reference of [false, true]) for (const enabled of [false, true]) {
    const h = harness(format, { reference, captureRequests: true, seedanceEnabled: true });
    if (reference) h.render().composer.props.referenceControls.props.onStyleVideoDurationChange("https://example.test/style.mp4", 7);
    let composer = h.render().composer;
    assert.equal(composer.props.promptAction.props.role, "switch");
    assert.equal(composer.props.promptAction.props["aria-checked"], false);
    if (enabled) { composer.props.promptAction.props.onClick(); composer = h.render().composer; }
    assert.equal(composer.props.promptAction.props["aria-checked"], enabled);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests.length, 1);
    assert.equal(h.requests[0].body.generateAudio, enabled);
    assert.equal(h.requests[0].body.exploreFormat, format);
  }
  assert.equal(harness("studio").composer.props.promptAction, undefined);
});

test("Hook and Text on screen keep identity photos alongside the approved frame and submit both", async () => {
  for (const [format, sound] of [["hook", false], ["hook", true], ["wall_text", false]]) {
    const h = harness(format, { seedanceEnabled: true, reference: false, captureRequests: true });
    const controls = h.render().composer.props.referenceControls.props;
    controls.onImagesChange([{ kind: "image", asset: { id: "old-photo", url: "https://owned.test/old.png" } }]);
    controls.onChange({ kind: "video", asset: { id: "old-clip", url: "https://owned.test/old.mp4", durationSeconds: 4, fileSizeBytes: 1000 } }, "video");
    const selection = { ownerId: "test-owner", draftId: "draft", referenceId: "hook-15", sourceSha256: "a".repeat(64),
      assetId: "approved-scene", jobId: "owned-image-job", url: "https://owned.test/approved.png", width: 720, height: 1280,
      durationSeconds: 8, motionInstructions: "Open both palms, glance sideways, then end with a faint smile.", generateAudio: sound };
    let composer = h.selectStartingFrame(selection).composer;
    composer.props.referenceControls.props.onPhotosChange([{kind:"image",asset:{id:"old-photo",url:"https://owned.test/old.png"}}]); composer=h.render().composer;
    assert.equal(h.requests.length, 0, "Using a frame never generates a video automatically");
    assert.equal(composer.props.referenceControls.type, "StartingFrameAnimationReferences");
    assert.equal(composer.props.referenceControls.props.compact, true);
    assert.equal(composer.props.referenceControls.props.frame.assetId, "approved-scene");
    assert.equal(composer.props.prompt, selection.motionInstructions);
    assert.equal(composer.props.promptAction.props["aria-checked"], sound);
    assert.match(composer.props.settingsSummary, /Seedance 2\.5.*4s/);
    const settings = composer.props.settings.props.children;
    const duration = settings.find(node => node?.props?.ariaLabel === "Video duration");
    assert.deepEqual(Array.from(duration.props.options, option => Number(option.value)), Array.from({ length: 12 }, (_, i) => i + 4));
    duration.props.onChange("30");
    assert.equal(h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video duration").props.value, "4");
    assert.deepEqual(Array.from(settings.find(node => node?.type === "AiStudioRatioPicker").props.allowedRatios), ["9:16"]);
    assert.deepEqual(Array.from(composer.props.referenceControls.props.photos, photo => photo.asset.id), ["old-photo"], "User selections cannot be silently removed to make a request valid");
    assert.equal(composer.props.generateDisabled, false, "Photos no longer block the approved frame");
    assert.equal(composer.props.feedbackError, null, "reference compatibility belongs beside the inputs");
    assert.equal(resultNodes(composer.props.promptSupplement).some(node => node.props?.children === "Use starting frame only"), false);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests.length, 1, "The approved frame and its identity photos submit together");
    composer = h.render().composer;
    const body = h.requests[0].body;
    assert.equal(body.startingFrameAssetId, selection.assetId); assert.equal(body.startingFrameJobId, selection.jobId);
    assert.equal(body.referenceId, "hook-15"); assert.equal(body.model, "seedance_2_5");
    assert.equal(body.durationSeconds, 4); assert.equal(body.generateAudio, sound); assert.equal(body.prompt, selection.motionInstructions);
    assert.deepEqual(body.referenceImageUrls, ["https://owned.test/old.png"]);
    assert.equal(body.imageReferencePurpose, "person");
    for (const key of ["avatarImageUrl", "referenceVideoUrl", "referenceAudioUrls", "referenceVideoMode", "useGalleryVideoReference"]) {
      assert.equal(key in body, false, `${key} must not accompany first-frame animation`);
    }
  }
});

test("a replacement clears stale face URLs and unsupported model submission keeps the approved first frame", async () => {
  const h = harness("hook", { reference: false, captureRequests: true, seedanceEnabled: true, wanEnabled: true });
  const frame = { ownerId: "test-owner", draftId: "draft", referenceId: "hook-fixture", assetId: "approved-scene", jobId: "image-job",
    url: "https://owned.test/approved.png", width: 720, height: 1280, durationSeconds: 8, motionInstructions: "Look up and smile.", generateAudio: false };
  const photos = [{ kind: "image", asset: { id: "face", url: "https://owned.test/face.png" } }];
  h.selectStartingFrame(frame).composer.props.referenceControls.props.onPhotosChange(photos);
  const replacement = { ...frame, assetId: "new-scene", jobId: "another-job", url: "https://owned.test/new.png" };
  let composer = h.selectStartingFrame(replacement).composer;
  assert.equal(composer.props.referenceControls.props.frame.assetId, replacement.assetId);
  assert.deepEqual(Array.from(composer.props.referenceControls.props.photos, photo => photo.asset.id), []);
  const settings = () => h.render().composer.props.settings.props.children;
  settings().find(node => node?.props?.ariaLabel === "Video model").props.onChange("wan_3_0");
  composer = h.render().composer;
  assert.equal(composer.props.generateDisabled, false);
  assert.deepEqual(Array.from(composer.props.referenceControls.props.photos, photo => photo.asset.id), []);
  composer.props.referenceControls.props.onPhotosChange([]);
  composer = h.render().composer;
  assert.equal(composer.props.referenceControls.props.frame.assetId, replacement.assetId);
  assert.equal(composer.props.generateDisabled, false);
  settings().find(node => node?.props?.ariaLabel === "Video duration").props.onChange("3");
  await h.render().composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests.length, 1); assert.equal(h.requests[0].body.durationSeconds, 3);
  assert.equal(h.requests[0].body.startingFrameAssetId, replacement.assetId);
});

test("Hook starting-frame duration shows a compact auto-cut hint with duration details", () => {
  const h = harness("hook", { reference: false, captureRequests: true, seedanceEnabled: true });
  const frame = { ownerId: "test-owner", draftId: "draft", referenceId: "hook-fixture", assetId: "approved-scene", jobId: "image-job",
    url: "https://owned.test/approved.png", width: 720, height: 1280, durationSeconds: 8, sourceDurationSeconds: 2.5,
    motionInstructions: "Hold the reaction and lower the hand.", generateAudio: false };
  let composer = h.selectStartingFrame(frame).composer;
  const duration = () => composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video duration");
  duration().props.onChange("4");
  composer = h.render().composer;
  const hint = duration().props.fieldHint;
  assert.match(hint.props.className, /w-full/);
  assert.match(hint.props.className, /justify-end/);
  assert.ok(!JSON.stringify(hint).includes("Auto cut at"));
  const composerSource = readFileSync(new URL("../components/generation/ai-studio-composer.tsx", import.meta.url), "utf8");
  const creationCss = readFileSync(new URL("../components/explore/workflow-creation.module.css", import.meta.url), "utf8");
  assert.match(composerSource, /creation\.fieldHint/);
  assert.match(creationCss, /\.settingField > \.fieldHint\s*\{[^}]*width:\s*100%/);
  const popover = Array.isArray(hint.props.children) ? hint.props.children[0] : hint.props.children;
  const trigger = popover.props.children[0];
  const content = popover.props.children[1];
  assert.equal(trigger.type, "PopoverTrigger");
  assert.equal(trigger.props.children, "i");
  const triggerButton = trigger.props.render;
  assert.equal(triggerButton.type, "button");
  assert.equal(triggerButton.props["data-duration-info"], true);
  assert.match(triggerButton.props.title, /source cuts at 2\.5s.*cut the generated clip at the same point.*hold is trimmed by default/);
  assert.match(triggerButton.props["aria-label"], /Duration details: The source cuts at 2\.5s/);
  assert.equal(content.type, "PopoverContent");
  assert.equal(content.props.align, "end");
  assert.equal(content.props.children[1].props.children, triggerButton.props.title);
  assert.match(composer.props.settingsSummary, /4s generated · 2\.5s delivery/);
});

test("WAN with a 4.1-second source keeps Generate enabled with extra identity photos and submits them after the approved frame", async () => {
  const h = harness("hook", { reference: false, captureRequests: true, wanEnabled: true });
  const frame = { ownerId: "test-owner", draftId: "draft", referenceId: "hook-fixture", assetId: "approved-scene", jobId: "image-job",
    url: "https://owned.test/approved.png", width: 720, height: 1280, durationSeconds: 5, sourceDurationSeconds: 4.1,
    motionInstructions: "Hold the surprised reaction, then lower the raised hand.", generateAudio: false };
  let composer = h.selectStartingFrame(frame).composer;
  composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model").props.onChange("wan_3_0");
  composer = h.render().composer;
  composer.props.referenceControls.props.onPhotosChange([{ kind: "image", asset: { id: "face", url: "https://owned.test/face.png" } }]);
  composer = h.render().composer;
  assert.equal(composer.props.generateDisabled, false);
  assert.equal(h.requests.length, 0);
  await composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests.length, 1);
  const body = h.requests[0].body;
  assert.equal(body.model, "wan_3_0");
  assert.equal(body.durationSeconds, 4);
  assert.equal(body.startingFrameAssetId, frame.assetId);
  assert.deepEqual(body.referenceImageUrls, ["https://owned.test/face.png"]);
  assert.equal(body.imageReferencePurpose, "person");
});

test("approved starting frames retain model choices and submit each model with the same owned image", async () => {
  const frame = { ownerId: "test-owner", draftId: "draft", referenceId: "hook-fixture", assetId: "approved-scene", jobId: "image-job",
    url: "https://owned.test/approved.png", width: 720, height: 1280, durationSeconds: 8, motionInstructions: "Look up and smile.", generateAudio: false };
  for (const model of ["seedance_2_5", "wan_3_0", "flux_3"]) {
    const h = harness("hook", { reference: false, captureRequests: true, seedanceEnabled: true, wanEnabled: true });
    h.selectStartingFrame(frame);
    const setting = label => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === label);
    assert.equal(setting("Video model").props.options.find(option => option.value === model).disabled, false);
    setting("Video model").props.onChange(model);
    assert.equal(setting("Video model").props.value, model);
    const duration = setting("Video duration");
    assert.equal(duration.props.value, model === "wan_3_0" ? "3" : model === "flux_3" ? "5" : "4", "Model switch uses a supported initial duration");
    const seconds = model === "flux_3" ? 10 : 15;
    const switched = h.selectStartingFrame({ ...frame, jobId: "another-job" }).composer;
    assert.equal(setting("Video model").props.value, model, "Changing frames retains the selected model");
    assert.equal(switched.props.referenceControls.props.frame.assetId, frame.assetId);
    duration.props.onChange(String(seconds));
    const composer = h.render().composer;
    assert.equal(setting("Video duration").props.value, String(seconds), "Rerender preserves a custom duration");
    assert.equal(composer.props.referenceControls.props.frame.assetId, frame.assetId);
    assert.equal(composer.props.generateDisabled, false);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests.at(-1).body.model, model);
    assert.equal(h.requests.at(-1).body.startingFrameAssetId, frame.assetId);
    assert.equal(h.requests.at(-1).body.durationSeconds, seconds);
  }
});

for (const format of ["hook", "wall_text"]) test(`${format}: unapproved Recreate stays blocked without an idle error popup`, async () => {
  const h = harness(format, { startingFrameRequired: true, captureRequests: true });
  let composer = h.render().composer;
  assert.equal(composer.props.referenceControls.props["aria-label"], "Reference instructions");
  assert.equal(resultNodes(composer.props.contextBanner).filter(node => node.type !== "Fragment").length, 0, "legacy URL reference metadata must not be presented as attached context");
  assert.equal(composer.props.estimatedCredits, undefined);
  assert.equal(composer.props.generateDisabled, true);
  assert.match(composer.props.accessMessage, /approve a starting frame/);
  assert.equal(composer.props.feedbackError, null, "waiting for approval is not an error alert");
  assert.equal(resultNodes(composer.props.promptSupplement).some(node => node.props?.["aria-label"] === "Source video task"), false);
  assert.equal(resultNodes(composer.props.referenceControls).some(node => node.type === "Button" && node.props.children === "Use instructions alone"), true);
  composer = h.render().composer;
  assert.equal(composer.props.generateDisabled, true, "closing/reopening does not approve an image");
  assert.equal(composer.props.feedbackError, null);
  await composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests.length, 0);
  assert.equal(h.events.includes("show-results"), false);
});

for (const format of ["hook", "wall_text"]) test(`${format}: the reference instructions card has a working close mark`, () => {
  const h = harness(format, { startingFrameRequired: true, captureRequests: true });
  const composer = h.render().composer;
  assert.equal(composer.props.referenceControls.props["aria-label"], "Reference instructions");
  const close = resultNodes(composer.props.referenceControls).find(node => (node.type === "button" || node.type === "Button") && node.props["aria-label"] === "Close");
  assert.ok(close, "The reference instructions card exposes a close mark");
  close.props.onClick();
  assert.equal(h.render().composer.props.referenceControls, undefined, "The close mark hides the card");
});

for (const format of ["hook", "wall_text"]) test(`${format}: Use instructions alone copies the current source prompt and submits no source media`, async () => {
  const h = harness(format, { startingFrameRequired: true, captureRequests: true });
  const updated = "Source B: raise the cup, turn left, then smile.";
  h.changePreparationInstructions(updated);
  const action = resultNodes(h.render().composer.props.referenceControls).find(node => node.type === "Button" && node.props.children === "Use instructions alone");
  assert.equal(action.props.disabled, false);
  action.props.onClick();
  let composer = h.render().composer;
  assert.equal(composer.props.prompt, updated);
  assert.equal(composer.props.generateDisabled, false);
  assert.equal(composer.props.referenceControls.type, "FormatGenerationReferences");
  assert.equal(composer.props.referenceControls.props.styleVideo, undefined);
  composer.props.onPromptChange(updated + " Keep the framing steady.");
  composer = h.render().composer;
  await composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests.length, 1);
  const body = h.requests[0].body;
  assert.equal(body.prompt, updated + " Keep the framing steady.");
  assert.deepEqual(Array.from(body.referenceImageUrls), []);
  assert.deepEqual(Array.from(body.referenceAudioUrls), []);
  assert.equal(body.avatarImageUrl, null);
  assert.equal(body.referenceVideoUrl, null);
  assert.equal(body.referenceId, null);
  assert.equal(body.referenceType, null);
  assert.equal(body.referenceUrl, null);
  assert.equal("startingFrameAssetId" in body, false);
  assert.equal("useGalleryVideoReference" in body, false);
});

test("missing source instructions and a rejected source clear cannot overwrite current prompt or admit generation", () => {
  const missing = harness("hook", { startingFrameRequired: true, sourceInstructions: "" });
  const unavailable = resultNodes(missing.render().composer.props.referenceControls).find(node => node.type === "Button" && node.props.children === "Use instructions alone");
  assert.equal(unavailable.props.disabled, true);
  unavailable.props.onClick();
  assert.equal(missing.render().composer.props.prompt, "My requested changes");
  const blocked = harness("hook", { startingFrameRequired: true, allowInstructionsAlone: false });
  const action = resultNodes(blocked.render().composer.props.referenceControls).find(node => node.type === "Button" && node.props.children === "Use instructions alone");
  action.props.onClick();
  assert.equal(blocked.render().composer.props.prompt, "My requested changes");
  assert.equal(blocked.render().composer.props.generateDisabled, true);
});

test("clearing the selected Hook reference restores prompt-only and image-prompt generation", async () => {
  const h = harness("hook", { startingFrameRequired: true, captureRequests: true });
  const clear = resultNodes(h.render().composer.props.referenceControls).find(node => node.type === "Button" && node.props.children === "Clear reference");
  clear.props.onClick();
  let composer = h.render().composer;
  assert.equal(composer.props.referenceControls.type, "FormatGenerationReferences");
  assert.equal(composer.props.generateDisabled, false);
  composer.props.referenceControls.props.onImagesChange([{ kind: "image", asset: { id: "own-image", url: "https://owned.test/photo.png" } }]);
  composer = h.render().composer;
  await composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests.length, 1);
  assert.deepEqual(Array.from(h.requests[0].body.referenceImageUrls), ["https://owned.test/photo.png"]);
  assert.equal("startingFrameAssetId" in h.requests[0].body, false);
});

test("approval replaces the prerequisite with the exact starting-frame-only animation request", async () => {
  const h = harness("hook", { startingFrameRequired: true, captureRequests: true, seedanceEnabled: true });
  const composer = h.selectStartingFrame({ ownerId: "test-owner", draftId: "approved-draft", referenceId: "hook-fixture",
    assetId: "approved-image", jobId: "approved-image-job", url: "https://owned.test/approved.png", width: 720, height: 1280,
    durationSeconds: 8, motionInstructions: "Look up, widen both eyes and smile.", generateAudio: false }).composer;
  assert.equal(composer.props.generateDisabled, false);
  await composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests.length, 1);
  const body = h.requests[0].body;
  assert.equal(body.startingFrameAssetId, "approved-image"); assert.equal(body.startingFrameJobId, "approved-image-job");
  for (const field of ["referenceVideoUrl", "referenceUrl", "referenceType", "useGalleryVideoReference", "referenceImageUrls"]) assert.equal(field in body, false);
});

test("preparation preserves recovery of an already saved request with its frozen instructions", async () => {
  const requestKey = "00000000-0000-4000-8000-000000000042";
  const saved = { version: 1, ownerId: "test-owner", kind: "video", scope: "hook", requestKey,
    input: { prompt: "Earlier exact instructions", model: "google_omni", durationSeconds: 4, quantity: 1, resolution: "720p", aspectRatio: "9:16", generateAudio: false,
      idempotencyKey: requestKey, exploreFormat: "hook" } };
  const h = harness("hook", { startingFrameRequired: true, captureRequests: true,
    initialStorage: [[pendingGeneration.pendingGenerationKey("test-owner", "video", "hook"), JSON.stringify(saved)]],
    completedJob: { id: "queued-previous-request", jobType: "generate_hook_video", status: "queued", isTerminal: false } });
  await h.flushEffects();
  const composer = h.render().composer;
  assert.equal(composer.props.generateLabel, "Recover saved request");
  assert.equal(composer.props.generateDisabled, false);
  const instructionsAction = resultNodes(composer.props.referenceControls).find(node => node.type === "Button" && node.props.children === "Use instructions alone");
  assert.equal(instructionsAction.props.disabled, true);
  instructionsAction.props.onClick();
  await composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests.length, 1); assert.equal(h.requests[0].body.prompt, saved.input.prompt);
  assert.ok(h.events.includes("recover-request-check"));
  assert.equal(h.requests[0].body.idempotencyKey, requestKey);
  assert.equal("startingFrameAssetId" in h.requests[0].body, false);
});

test("a different account's starting frame cannot replace the current person's video inputs", () => {
  const h = harness("hook", { reference: false, seedanceEnabled: true });
  const composer = h.selectStartingFrame({ ownerId: "other-owner", draftId: "draft", referenceId: "other", assetId: "other-image", jobId: "other-job",
    url: "https://owned.test/other.png", width: 720, height: 1280, durationSeconds: 8, motionInstructions: "Other owner's instructions", generateAudio: true }).composer;
  assert.equal(composer.props.referenceControls.type, "FormatGenerationReferences");
  assert.notEqual(composer.props.prompt, "Other owner's instructions");
  assert.equal(h.requests.length, 0);
});

test("slideshow keeps one input and sends stable source identities for server-side planning", async () => {
  for (const editAfterRewrite of [false, true]) {
    const slideshowSources = [1, 4].map(number => ({ referenceId: "source-set", slideId: `original-${number}`, slideNumber: number }));
    const h = harness("slideshow", { referenceUrls: ["https://example.test/reference.png", "https://example.test/slide4.png"], slideshowSources, slideshowSlideCount: 2, captureRequests: true });
    let composer = h.render().composer;
    composer.props.promptAction.props.onClick();
    composer = h.render().composer;
    assert.equal(composer.props.prompt, "One improved prompt for the entire slideshow");
    if (editAfterRewrite) { composer.props.onPromptChange("My edited rewrite"); composer = h.render().composer; }
    await composer.props.onSubmit({ preventDefault() {} });
    await new Promise(resolve => setImmediate(resolve));
    const sent = h.requests.find(request => request.url === "/api/ai-studio/images/generate");
    assert.ok(sent);
    assert.equal(sent.body.prompt, editAfterRewrite ? "My edited rewrite" : "One improved prompt for the entire slideshow");
    assert.equal("slideshowPromptPlan" in sent.body, false);
    assert.equal(sent.body.slideshowSlideCount, 2);
    assert.deepEqual(Array.from(sent.body.referenceImageUrls), ["https://example.test/reference.png", "https://example.test/slide4.png"]);
    assert.equal(sent.body.slideshowContext.version, 1);
    assert.deepEqual(Array.from(sent.body.slideshowContext.uploads), []);
    assert.deepEqual(sent.body.slideshowContext.sources, slideshowSources);
  }
});

test("slideshow assignment questions appear beside the same input without adding per-slide forms", async () => {
  const question = "Should Upload C go on Source slide 1 or Source slide 4?";
  const h = harness("slideshow", { captureRequests: true }); h.setQuestions([question]);
  await h.composer.props.onSubmit({ preventDefault() {} }); await new Promise(setImmediate);
  const composer = h.render().composer;
  assert.equal(composer.props.prompt, "My requested changes");
  const notice = resultNodes(composer.props.promptFeedback).find(node => node.type?.name === "SlideshowClarificationNotice");
  assert.equal(notice.type.name, "SlideshowClarificationNotice");
  const feedback = notice.type(notice.props);
  assert.ok(resultNodes(feedback).some(node => node.type === "li" && node.props.children === question));
  assert.ok(resultNodes(feedback).some(node => node.type === "p" && /Update your instructions above, then select Generate again/.test(node.props.children)));
  assert.equal(resultNodes(feedback).some(node => ["input", "textarea", "select"].includes(node.type)), false);
  assert.equal(composer.props.generateLabel, "Generate image", "Questions clear rejected submission recovery");
});

for (const state of ["completed", "queued", "failed"]) test(`slideshow groups a ${state} neighboring slide without duplicate cards and exposes its ordered manual handoff`, async () => {
  const job = (index, status) => ({ id: `slide-${index}`, jobType: "image_generation", exploreFormat: "slideshow", status, createdAt: `2026-10-16T10:00:0${2 - index}Z`, updatedAt: "2026-10-16T10:01:00Z", slideshowGeneration: slideshowBatch.slideshowGenerationSlot("batch", 2, 1, index), output: status === "completed" ? { mediaAssetId: `asset-${index}`, url: `https://owned.test/${index}.png`, ratio: "4:5" } : null });
  const jobs = [job(1, "processing"), job(0, "processing")];
  const h = harness("slideshow", { completedJobs: jobs });
  await h.flushEffects(); h.render();
  Object.assign(jobs[0], job(1, state)); Object.assign(jobs[1], job(0, "completed"));
  for (let i = 0; i < 3; i++) { await h.flushEffects(); h.render(); }
  const nodes = resultNodes(h.render().output);
  const versions = nodes.filter(node => node.type === "section" && node.props["aria-label"] === "Generated slideshow version 1");
  assert.equal(versions.length, 1);
  const cards = nodes.filter(node => node.type?.name === "ImageGenerationCard");
  assert.equal(cards.length, state === "failed" ? 1 : 2);
  assert.equal(cards[0].props.asset.id, "asset-0", "reference order wins over request/completion order");
  assert.equal(cards[0].props.compact, true);
  const edit = nodes.find(node => node.type === "Button" && /^Edit (these|this)/.test([node.props.children].flat().join("")));
  assert.equal(edit.props.disabled, state === "queued");
  // These are recovered jobs, not submissions from this mounted visit. They
  // must remain visible and selectable, but cannot replace an existing editor
  // draft automatically.
  assert.equal(h.autoVersions.length, 0);
  if (state === "completed") {
    assert.ok(cards.every(card => card.props.onSelect === undefined), "A completed version has one ordered handoff, not one Add to slideshow button per slide");
  }
  if (state !== "queued") {
    await edit.props.onClick(); await new Promise(setImmediate);
    assert.deepEqual(Array.from(h.selectedVersions[0], image => image.id), state === "completed" ? ["asset-0", "asset-1"] : ["asset-0"]);
  }
});

test("a marked face-swap slide reports the identity stage instead of generic generation", async () => {
  const slot = slideshowBatch.slideshowGenerationSlot("batch", 1, 1, 0);
  const jobs = [{ id: "slide-face", jobType: "image_generation", exploreFormat: "slideshow", status: "processing", stage: "image_identity", createdAt: "2026-10-16T10:00:00Z", updatedAt: "2026-10-16T10:01:00Z", slideshowGeneration: slot, output: null }];
  const h = harness("slideshow", { completedJobs: jobs });
  await h.flushEffects(); h.render();
  const strings = [];
  const walk = value => { if (typeof value === "string") { strings.push(value); return; } if (!value || typeof value !== "object") return; for (const child of [value.props?.children].flat(Infinity)) walk(child); };
  walk(h.render().output);
  assert.ok(strings.some(value => /Applying face swap/.test(value)), JSON.stringify(strings.filter(value => /Generat|face swap/.test(value))));
  assert.equal(strings.some(value => value === "Generating"), false, "the identity stage replaces the generic label");
});

test("slideshow pending cards restore prompt and ratio from the same owner/scope key used by admission", async () => {
  const jobId = "00000000-0000-4000-8000-000000000002";
  const metadataKey = `ugc-ai-studio.image-job.v2.test-owner.slideshow.${jobId}`;
  const h = harness("slideshow", { initialStorage: [[metadataKey, JSON.stringify({ prompt: "Original slide instructions", aspectRatio: "4:5" })]], completedJob: { id: jobId, jobType: "image_generation", exploreFormat: "slideshow", status: "queued", createdAt: "2026-10-13T00:00:00Z", updatedAt: "2026-10-13T00:00:00Z" } });
  await h.flushEffects();
  const pending = [h.render().output]; let card;
  while (pending.length) {
    const node = pending.shift();
    if (Array.isArray(node)) pending.push(...node);
    else if (node && typeof node === "object") {
      if (node.type?.name === "ImageGenerationCard") { card = node; break; }
      pending.push(node.props?.children);
    }
  }
  assert.ok(card, "Recovered output remains visible through result grouping");
  assert.equal(card.props.prompt, "Original slide instructions"); assert.equal(card.props.aspectRatio, "4:5");
});

test("slideshow failure notices stay visible instead of auto-dismissing across polling", () => {
  const failed = { id: "failed-slide-one", jobType: "image_generation", exploreFormat: "slideshow", status: "failed", error: { message: "The image provider's credit balance is too low.", retryable: false } };
  const h = harness("slideshow", { completedJob: failed });
  const before = h.render().output.props;
  assert.equal(before.status.tone, "error");
  assert.equal(before.dismissibleStatusKey, undefined, "slideshow error banners must stay visible rather than auto-dismissing after 3s");
  failed.updatedAt = "2026-10-16T08:00:00Z";
  assert.equal(h.render().output.props.dismissibleStatusKey, undefined);
  assert.equal(failed.status, "failed", "status rendering never changes durable job status");
  assert.equal(harness("studio").output.props.dismissibleStatusKey, undefined);
});

test("read-only earlier image recovery merges scoped job hints and retains newer metadata", async () => {
  const oldJob = "00000000-0000-4000-8000-000000000002", newJob = "00000000-0000-4000-8000-000000000003";
  const storageKey = "ugc-ai-studio.latest-image-job.v2.test-owner.slideshow", newMetadataKey = `ugc-ai-studio.image-job.v2.test-owner.slideshow.${newJob}`;
  const h = harness("slideshow", { initialStorage: [[storageKey, JSON.stringify([newJob])], [newMetadataKey, JSON.stringify({ prompt: "Newer instructions", aspectRatio: "9:16" })]], recoveredBatch: { result: { jobs: [{ jobId: oldJob }] }, input: { prompt: "Earlier slide instructions", aspectRatio: "4:5" } } });
  const button = resultNodes(h.render().output.props.toolbar).find(node => node?.props?.children === "Check earlier requests");
  await button.props.onClick();
  assert.deepEqual(new Set(JSON.parse(h.stored.get(storageKey))), new Set([newJob, oldJob]));
  assert.equal(JSON.parse(h.stored.get(`ugc-ai-studio.image-job.v2.test-owner.slideshow.${oldJob}`)).prompt, "Earlier slide instructions");
  assert.equal(JSON.parse(h.stored.get(newMetadataKey)).prompt, "Newer instructions"); assert.equal(h.requests.length, 0);
});

test("earlier video discovery preserves newer hints and cannot select an old completed opening", async () => {
  const oldJob = "00000000-0000-4000-8000-000000000002", newJob = "00000000-0000-4000-8000-000000000003";
  const storageKey = "ugc-ai-studio.latest-video-job.v2.test-owner.hook";
  const h = harness("hook", { initialStorage: [[storageKey, JSON.stringify([newJob])]], completedJob: { id: oldJob, jobType: "video_generation", exploreFormat: "hook", status: "completed", output: { mediaAssetId: "old-video", url: "/old.mp4", ratio: "9:16" }, updatedAt: "2026-10-13T00:00:00Z" }, recoveredBatch: { result: { jobs: [{ jobId: oldJob }] }, input: { prompt: "Earlier instructions", aspectRatio: "9:16", model: "google_omni", resolution: "720p" } } });
  const button = resultNodes(h.render().output.props.toolbar).find(node => node?.props?.children === "Check earlier requests");
  await button.props.onClick(); await h.flushEffects();
  assert.deepEqual(new Set(JSON.parse(h.stored.get(storageKey))), new Set([newJob, oldJob]));
  assert.equal(JSON.parse(h.stored.get(`ugc-ai-studio.video-job.v2.test-owner.hook.${oldJob}`)).prompt, "Earlier instructions");
  assert.equal(h.readyVideos.length, 0); assert.equal(h.requests.length, 0);
});

for (const format of ["hook", "wall_text"]) {
  test(`${format}: Seedance keeps gallery guidance, output duration and audio without Omni edit mode`, async () => {
    const h = harness(format, { seedanceEnabled: true, captureRequests: true });
    const setting = label => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === label);
    h.render().composer.props.referenceControls.props.onStyleVideoDurationChange("https://example.test/style.mp4", 12);
    setting("Video model").props.onChange("seedance_2_5");
    chooseSourceTask(h, "reference");
    setting("Video duration").props.onChange(17);
    const audio = { kind: "audio", asset: { id: "seedance-audio", url: "https://owned.test/voice.mp3", title: "Voice", durationSeconds: 5, fileSizeBytes: 1000 } };
    h.render().composer.props.referenceControls.props.onChange(audio, "audio");
    const composer = h.render().composer;
    assert.equal(composer.props.generateDisabled, false);
    assert.equal(composer.props.estimatedCredits, 68);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests.length, 1);
    const input = h.requests[0].body;
    assert.equal(input.exploreFormat, format); assert.equal(input.model, "seedance_2_5");
    assert.equal(input.useGalleryVideoReference, true); assert.equal(input.referenceVideoMode, "reference");
    assert.equal(input.durationSeconds, 17); assert.deepEqual(input.referenceAudioUrls, [audio.asset.url]);
    assert.deepEqual(input.referenceAudioAssetIds, [audio.asset.id]);
  });
  test(`${format}: Seedance 2.5 is selectable and submits its exact output settings`, async () => {
    const h = harness(format, { seedanceEnabled: true, reference: false, captureRequests: true });
    const setting = label => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === label);
    const option = setting("Video model").props.options.find(option => option.value === "seedance_2_5");
    assert.ok(option, "Explore must offer Seedance alongside Omni and WAN");
    assert.equal(option.label, "Seedance 2.5");
    assert.equal(option.disabled, false);
    setting("Video model").props.onChange(option.value);
    setting("Video duration").props.onChange(17);
    setting("Video quality").props.onChange("480p");
    const composer = h.render().composer;
    assert.match(composer.props.settingsSummary, /Seedance 2\.5.*17s/);
    assert.equal(composer.props.referenceControls.props.audioInputEnabled, true);
    assert.equal(composer.props.referenceControls.props.videoInputEnabled, true);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests.length, 1);
    assert.equal(h.requests[0].body.model, "seedance_2_5");
    assert.equal(h.requests[0].body.durationSeconds, 17);
    assert.equal(h.requests[0].body.resolution, "480p");
    const offered = harness(format).composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model").props.options.some(option => option.value === "seedance_2_5");
    assert.equal(offered, false, "the provider kill switch removes the unavailable model instead of listing it");
  });
  test(`${format}: local preview allows supported quality changes while generation remains locked`, () => {
    const h = harness(format, { preview: true, access: "signed_out", reference: false });
    const setting = (label) => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === label);
    const quality = setting("Video quality");
    assert.equal(quality.props.disabled, false);
    setting("Video model").props.onChange("google_omni");
    const omniQuality = setting("Video quality");
    assert.equal(omniQuality.props.options.find(option => option.value === "1080p").disabled, false);
    assert.equal(omniQuality.props.options.find(option => option.value === "480p").disabled, true);
    omniQuality.props.onChange("1080p");
    assert.equal(setting("Video quality").props.value, "1080p");
    assert.equal(h.render().composer.props.generateDisabled, true);
    assert.equal(h.requests.length, 0);
  });
  for (const duration of [2, 3, 17, 30]) test(`${format}: WAN exposes its settings and sends the exact ${duration}-second request`, async () => {
    const h = harness(format, { captureRequests: true, wanEnabled: true, reference: false });
    const setting = (composer, label) => composer.props.settings.props.children.find(node => node?.props?.ariaLabel === label);
    const model = setting(h.composer, "Video model");
    assert.equal(model.props.options.find(option => option.value === "wan_3_0").disabled, false);
    model.props.onChange("wan_3_0");
    let composer = h.render().composer;
    assert.equal(composer.props.referenceControls.props.videoInputEnabled, true);
    assert.equal(composer.props.referenceControls.props.audioInputEnabled, true);
    setting(composer, "Video duration").props.onChange(duration);
    setting(composer, "Video quality").props.onChange("1080p");
    composer = h.render().composer;
    assert.match(composer.props.settingsSummary, new RegExp(`WAN 3\\.0.*${duration}s`));
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.model, "wan_3_0");
    assert.equal(h.requests[0].body.durationSeconds, duration); assert.equal(h.requests[0].body.resolution, "1080p");
    assert.equal(h.requests[0].body.exploreFormat, format);
  });
  test(`${format}: restoring the current completed generation notifies the opening card without a result click`, async () => {
    const h = harness(format, { completedJob: { id: "current-job", jobType: "video_generation", exploreFormat: format, status: "completed", output: { mediaAssetId: "ready-video", url: "/generated-hook.mp4", ratio: "9:16" }, updatedAt: "2026-10-09T00:00:00Z" } });
    await h.flushEffects();
    assert.equal(h.readyVideos.length, 1); assert.equal(h.readyVideos[0].mediaAssetId, "ready-video");
    assert.equal(h.readyVideos[0].durationSeconds, 3); assert.equal(h.requests.length, 0);
  });
  test(`${format}: unrelated and other-workflow completions cannot replace the opening`, async () => {
    for (const other of [false, true]) {
      const h = harness(format, { persistedJobId: "current-job", completedJob: { id: other ? "current-job" : "historical-job", jobType: "video_generation", exploreFormat: other ? "slideshow" : format, status: "completed", output: { mediaAssetId: "wrong-video", url: "/wrong.mp4" }, updatedAt: "2026-10-09T00:00:00Z" } });
      await h.flushEffects(); assert.equal(h.readyVideos.length, 0); assert.equal(h.requests.length, 0);
    }
  });
  test(`${format}: a gallery video becomes an explicit source input and never becomes an image attachment`, async () => {
    const h = harness(format, { captureRequests: true, seedanceEnabled: true });
    assert.equal(h.composer.props.referenceControls.props.styleVideo.url, "https://example.test/style.mp4");
    h.render().composer.props.referenceControls.props.onStyleVideoDurationChange("https://example.test/style.mp4", 7);
    await h.render().composer.props.onSubmit({preventDefault() {}});
    assert.equal(h.requests[0].body.avatarImageUrl,null);
    assert.equal(h.requests[0].body.referenceVideoUrl,null);
    assert.equal(h.requests[0].body.referenceVideoAssetId,null);
    assert.equal(h.requests[0].body.useGalleryVideoReference, true);
    assert.equal(h.requests[0].body.referenceVideoMode, "edit");
    assert.equal(h.requests[0].body.referenceId,`${format}-fixture`);
  });
  test(`${format}: gallery metadata displays seconds before generation and preserves the video request`, async () => {
    const h = harness(format, { captureRequests: true, seedanceEnabled: true });
    const durationText = () => h.render().composer.props.settings.props.children
      .find(node => node?.type === "div" && node.props.children[1]?.type === "output").props.children[1].props.children[1].props.children;
    assert.equal(durationText(), "Reading…");
    h.render().composer.props.referenceControls.props.onStyleVideoDurationChange("https://example.test/style.mp4", 7.54);
    assert.equal(durationText(), "7.54 sec");
    assert.equal(h.render().composer.props.estimatedCredits, 32);
    await h.render().composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.durationSeconds, 8);
    assert.equal(h.requests[0].body.useGalleryVideoReference, true);
    assert.equal(h.requests[0].body.referenceVideoUrl, null, "The server still resolves the registered video independently");
    assert.deepEqual(h.requests[0].body.referenceImageUrls, []);
  });
  test(`${format}: switching video references cannot inherit a stale duration`, () => {
    const h = harness(format);
    const first = h.composer.props.referenceControls.props;
    first.onStyleVideoDurationChange(first.styleVideo.url, 4);
    const next = { id: "next", url: "https://example.test/next.mp4", name: "Next", duration: null };
    h.selectGallery(next);
    const controls = h.render().composer.props.referenceControls.props;
    controls.onStyleVideoDurationChange(next.url, 9.25);
    first.onStyleVideoDurationChange(first.styleVideo.url, 4);
    for (const duration of [0, -1, Infinity, NaN]) controls.onStyleVideoDurationChange(next.url, duration);
    assert.match(h.render().composer.props.settingsSummary, /9.3s clip/);
    assert.equal(h.render().composer.props.estimatedCredits, 36);
    h.clearGallery();
    controls.onStyleVideoDurationChange(next.url, 8);
    assert.ok(h.render().composer.props.settings.props.children.some(node => node?.type === "WorkflowDurationControl"));
  });
  test(`${format}: Recreate replaces an earlier upload, preserves the appearance image and sends the clicked gallery ID`, async () => {
    const h = harness(format, { captureRequests: true, reference: false, seedanceEnabled: true });
    const image = { kind: "image", asset: { id: "appearance", url: "https://owned-media.test/person.png", title: "Appearance" } };
    const upload = { kind: "video", asset: { id: "earlier-upload", url: "https://owned-media.test/old.mp4", durationSeconds: 4, title: "Earlier upload" } };
    h.render().composer.props.referenceControls.props.onChange(image, "image");
    h.render().composer.props.referenceControls.props.onChange(upload, "video");
    const gallery = { id: `${format}-clicked`, url: "https://example.test/clicked.mp4", name: "Clicked reference", duration: 7, selectionRevision: 1 };
    h.selectGallery(gallery);
    const composer = h.render().composer;
    assert.equal(composer.props.referenceControls.props.videoSelection, null);
    assert.equal(composer.props.referenceControls.props.styleVideo.url, gallery.url);
    assert.equal(composer.props.referenceControls.props.imageSelection.asset.id, image.asset.id);
    await composer.props.onSubmit({ preventDefault() {} });
    const input = h.requests[0].body;
    assert.equal(input.useGalleryVideoReference, true); assert.equal(input.referenceId, gallery.id);
    assert.equal(input.referenceVideoUrl, null); assert.equal(input.referenceVideoAssetId, null);
    assert.equal(input.referenceImageUrls.length, 1); assert.equal(input.referenceImageUrls[0], image.asset.url);
    h.clearGallery();
    assert.equal(h.render().composer.props.referenceControls.props.videoSelection, null, "Removing gallery guidance must not restore the earlier upload");
  });
  test(`${format}: clicking the same gallery card again replaces a later upload and preserves the chosen model`, async () => {
    const h = harness(format, { reference: false, wanEnabled: true, captureRequests: true });
    const setting = label => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === label);
    setting("Video model").props.onChange("wan_3_0");
    setting("Video quality").props.onChange("480p");
    setting("Video duration").props.onChange(30);
    const gallery = { id: `${format}-repeat`, url: "https://example.test/repeat.mp4", name: "Repeated reference", duration: 6, selectionRevision: 1 };
    h.selectGallery(gallery);
    assert.equal(setting("Video model").props.value, "wan_3_0");
    assert.equal(setting("Video quality").props.value, "480p");
    chooseSourceTask(h, "reference");
    setting("Video duration").props.onChange(5);
    h.render().composer.props.referenceControls.props.onChange({ kind: "video", asset: { id: "new-upload", url: "https://owned-media.test/new.mp4", durationSeconds: 4, title: "New upload" } }, "video");
    h.render();
    h.selectGallery({ ...gallery, selectionRevision: 2 });
    await h.render().composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.referenceId, gallery.id);
    assert.equal(h.requests[0].body.referenceVideoUrl, null);
    assert.equal(h.requests[0].body.resolution, "480p");
    h.clearGallery();
    assert.equal(setting("Video duration").props.value, 5);
  });
  test(`${format}: failed replacement blocks generation using the previous reference until an explicit new selection`, async () => {
    const h = harness(format, { captureRequests: true, seedanceEnabled: true });
    h.composer.props.referenceControls.props.onErrorChange("Upload failed");
    let composer = h.render().composer;
    assert.equal(composer.props.generateDisabled, true);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests.length, 0);
    h.selectGallery({ id: `${format}-replacement`, url: "https://example.test/replacement.mp4", name: "Replacement", duration: 5, selectionRevision: 1 });
    composer = h.render().composer;
    assert.equal(composer.props.generateDisabled, false);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.referenceId, `${format}-replacement`);
  });
  test(`${format}: pending reference uploads cannot change models and Recreate keeps compatible quality`, () => {
    const h = harness(format, { reference: false, wanEnabled: true, seedanceEnabled: true });
    const setting = label => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === label);
    setting("Video model").props.onChange("wan_3_0");
    setting("Video quality").props.onChange("1080p");
    h.render().composer.props.referenceControls.props.onPendingChange(true);
    assert.equal(setting("Video model").props.disabled, true);
    setting("Video model").props.onChange("kling_3_0");
    assert.equal(setting("Video model").props.value, "wan_3_0");
    h.render().composer.props.referenceControls.props.onPendingChange(false);
    h.selectGallery({ id: `${format}-quality`, url: "https://example.test/quality.mp4", name: "Quality", duration: 6 });
    assert.equal(setting("Video quality").props.value, "1080p");
  });
  test(`${format}: plus appends multiple images in the same reference container and submits every selected image`, async () => {
    const h = harness(format, { captureRequests: true, seedanceEnabled: true });
    const images = Array.from({ length: 3 }, (_, index) => ({ kind: "image", asset: { id: `image-${index}`, url: `https://owned-media.test/image-${index}.png`, title: `Image ${index}` } }));
    for (const image of images) h.render().composer.props.referenceControls.props.onChange(image, "image");
    let controls = h.render().composer.props.referenceControls.props;
    assert.equal(controls.imageSelections.length, 3); assert.equal(controls.maxImages, 30);
    controls.onImagesChange(images.filter(image => image.asset.id !== "image-1"));
    controls = h.render().composer.props.referenceControls.props;
    assert.equal(controls.imageSelections.length, 2); assert.ok(controls.styleVideo);
    h.render().composer.props.referenceControls.props.onStyleVideoDurationChange("https://example.test/style.mp4", 7);
    await h.render().composer.props.onSubmit({ preventDefault() {} });
    assert.deepEqual(h.requests[0].body.referenceImageUrls, [images[0].asset.url, images[2].asset.url]);
    assert.equal(h.requests[0].body.useGalleryVideoReference, true);
    assert.equal(h.requests[0].body.imageReferencePurpose, "person");
  });
  for (const purpose of ["person", "general"]) test(`${format}: ${purpose} image roles and main selection survive request submission`, async () => {
    const h = harness(format, { captureRequests: true, reference: false, seedanceEnabled: true });
    const images = ["main", "left", "right"].map(id => ({ kind: "image", asset: { id, url: `https://owned-media.test/${id}.png`, title: id } }));
    const controls = () => h.render().composer.props.referenceControls.props;
    controls().onImagesChange([images[2], images[0], images[1]]);
    controls().onImagePurposeChange(purpose);
    assert.equal(controls().imagePurpose, purpose);
    await h.render().composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.avatarImageUrl, images[2].asset.url);
    assert.deepEqual(h.requests[0].body.referenceImageUrls, [images[2].asset.url, images[0].asset.url, images[1].asset.url]);
    assert.equal(h.requests[0].body.imageReferencePurpose, purpose);
    assert.equal(h.requests[0].body.referenceVideoUrl, null, "Image-only generation must remain supported");
  });
  test(`${format}: custom video is sent as owned generation input in the real generation request`, async () => {
    const h = harness(format, { captureRequests: true, seedanceEnabled: true });
    h.composer.props.referenceControls.props.onChange({ kind: "video", asset: { url: "https://owned-media.test/clip.mp4", id: "reference-video-id", durationSeconds: 4.2, ratio: "16:9", title: "My clip" } });
    const { composer } = h.render();
    assert.match(composer.props.settingsSummary, /Seedance 2\.5.*4.2s clip.*Source shape/);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests.length, 1);
    assert.equal(h.requests[0].url, "/api/ai-studio/videos/generate");
    assert.equal(h.requests[0].body.avatarImageUrl, null);
    assert.equal(h.requests[0].body.referenceVideoUrl, "https://owned-media.test/clip.mp4");
    assert.equal(h.requests[0].body.referenceVideoDurationSeconds, 4.2);
    assert.equal(h.requests[0].body.referenceVideoAssetId, "reference-video-id");
    assert.equal(h.requests[0].body.durationSeconds, 5);
    assert.equal(h.requests[0].body.referenceVideoMode, "edit");
    assert.equal(h.requests[0].body.useGalleryVideoReference, false);
    assert.equal(h.requests[0].body.exploreFormat, format);
    assert.equal(h.requests[0].body.prompt, "My requested changes");
    assert.deepEqual(h.events, ["show-results", "waiting-for-auth"]);
  });
  test(`${format}: custom image replaces the default and generation waits for upload completion`, async () => {
    const h = harness(format, { captureRequests: true, seedanceEnabled: true, reference: false });
    h.composer.props.referenceControls.props.onPendingChange(true);
    let composer = h.render().composer;
    assert.equal(composer.props.generateDisabled, true);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.deepEqual(h.requests, []); assert.deepEqual(h.events, []);
    composer.props.referenceControls.props.onChange({ kind: "image", asset: { url: "https://owned-media.test/image.png", title: "My image" } });
    composer.props.referenceControls.props.onPendingChange(false);
    composer = h.render().composer;
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.avatarImageUrl, "https://owned-media.test/image.png");
    assert.equal(h.requests[0].body.referenceVideoUrl, null);
    assert.equal(h.requests[0].body.useGalleryVideoReference, undefined);
  });

  for (const order of [["image", "video"], ["video", "image"]]) test(`${format}: both reference selection orders retain and submit the image and video`, async () => {
    const h = harness(format, { captureRequests: true, reference: false, seedanceEnabled: true });
    const references = {
      image: { kind: "image", asset: { id: "identity", url: "https://owned-media.test/identity.png", title: "Identity" } },
      video: { kind: "video", asset: { id: "source", url: "https://owned-media.test/source.mp4", durationSeconds: 6.25, ratio: "9:16", title: "Source" } },
    };
    for (const kind of order) h.render().composer.props.referenceControls.props.onChange(references[kind], kind);
    const composer = h.render().composer;
    assert.equal(composer.props.referenceControls.props.imageSelection.asset.id, "identity");
    assert.equal(composer.props.referenceControls.props.videoSelection.asset.id, "source");
    assert.equal(composer.props.estimatedCredits, 28);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.referenceImageUrls[0], references.image.asset.url);
    assert.equal(h.requests[0].body.referenceVideoUrl, references.video.asset.url);
    assert.equal(h.requests[0].body.referenceVideoMode, "edit");
    composer.props.referenceControls.props.onChange(null, "image");
    assert.equal(h.render().composer.props.referenceControls.props.videoSelection.asset.id, "source");
    h.render().composer.props.referenceControls.props.onChange(references.image, "image");
    h.render().composer.props.referenceControls.props.onChange(null, "video");
    assert.equal(h.render().composer.props.referenceControls.props.imageSelection.asset.id, "identity");
    assert.equal(h.render().composer.props.referenceControls.props.videoSelection, null);
  });

  test(`${format}: WAN retains a gallery video and uses the chosen output duration instead of edit mode`, async () => {
    const h = harness(format, { wanEnabled: true, captureRequests: true });
    h.render().composer.props.referenceControls.props.onStyleVideoDurationChange("https://example.test/style.mp4", 12);
    const model = h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model");
    assert.equal(model.props.options.find(option => option.value === "wan_3_0").disabled, false);
    model.props.onChange("wan_3_0");
    chooseSourceTask(h, "reference");
    let composer = h.render().composer;
    composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video duration").props.onChange(3);
    composer = h.render().composer;
    assert.equal(composer.props.referenceControls.props.styleVideo.url, "https://example.test/style.mp4");
    assert.equal(composer.props.estimatedCredits, 12);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.model, "wan_3_0");
    assert.equal(h.requests[0].body.durationSeconds, 3);
    assert.equal(h.requests[0].body.useGalleryVideoReference, true);
    assert.equal(h.requests[0].body.referenceVideoMode, "reference");
  });
  test(`${format}: WAN submits image, video and audio together and preserves them when changing models`, async () => {
    const h = harness(format, { wanEnabled: true, captureRequests: true, reference: false });
    const setting = label => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === label);
    setting("Video model").props.onChange("wan_3_0");
    const image = { kind: "image", asset: { id: "image", url: "https://owned.test/person.png", title: "Person" } };
    const video = { kind: "video", asset: { id: "video", url: "https://owned.test/motion.mp4", title: "Motion", durationSeconds: 14, fileSizeBytes: 32 * 1024 ** 2 } };
    const audio = { kind: "audio", asset: { id: "audio", url: "https://owned.test/voice.mp3", title: "Voice", durationSeconds: 15, fileSizeBytes: 15 * 1024 ** 2 } };
    for (const ref of [image, video, audio]) h.render().composer.props.referenceControls.props.onChange(ref, ref.kind);
    chooseSourceTask(h, "reference");
    setting("Video duration").props.onChange(3);
    setting("Video model").props.onChange("google_omni");
    let composer = h.render().composer;
    assert.equal(composer.props.referenceControls.props.audioSelection.asset.id, "audio");
    assert.equal(composer.props.referenceControls.props.videoSelection.asset.id, "video");
    assert.equal(composer.props.generateDisabled, true);
    assert.match(composer.props.accessMessage, /remove the unsupported reference/);
    await composer.props.onSubmit({ preventDefault() {} }); assert.equal(h.requests.length, 0);
    setting("Video model").props.onChange("wan_3_0");
    composer = h.render().composer;
    assert.equal(Number(setting("Video duration").props.value), 4, "Omni clamps to its supported duration, retained when returning to WAN");
    setting("Video duration").props.onChange(3);
    composer = h.render().composer;
    assert.equal(composer.props.generateDisabled, false);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.deepEqual(h.requests[0].body.referenceImageUrls, [image.asset.url]);
    assert.equal(h.requests[0].body.referenceVideoUrl, video.asset.url);
    assert.deepEqual(h.requests[0].body.referenceAudioUrls, [audio.asset.url]);
    assert.equal(h.requests[0].body.durationSeconds, 3);
    assert.equal(h.requests[0].body.referenceVideoMode, "reference");
  });
  test(`${format}: WAN blocks retained timed references that exceed its duration or upload limit`, async () => {
    for (const patch of [{ durationSeconds: 15.1 }, { fileSizeBytes: 32 * 1024 ** 2 + 1 }]) {
      const h = harness(format, { wanEnabled: true, captureRequests: true, reference: false });
      h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model").props.onChange("wan_3_0");
      h.render().composer.props.referenceControls.props.onChange({ kind: "video", asset: { id: "long", url: "https://owned.test/long.mp4", durationSeconds: 15, fileSizeBytes: 32 * 1024 ** 2, ...patch } }, "video");
      chooseSourceTask(h, "reference");
      const composer = h.render().composer;
      assert.equal(composer.props.generateDisabled, true); assert.match(composer.props.accessMessage, /up to (?:15 seconds|32 MB)/);
      await composer.props.onSubmit({ preventDefault() {} }); assert.equal(h.requests.length, 0);
    }
  });
  test(`${format}: adding WAN audio revalidates a retained larger image without removing it`, () => {
    const h = harness(format, { wanEnabled: true, reference: false });
    h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model").props.onChange("wan_3_0");
    const image = { kind: "image", asset: { id: "larger-image", url: "https://owned.test/large.png", fileSizeBytes: 17 * 1024 ** 2 } };
    h.render().composer.props.referenceControls.props.onChange(image, "image");
    assert.equal(h.render().composer.props.generateDisabled, false);
    h.render().composer.props.referenceControls.props.onChange({ kind: "audio", asset: { id: "audio", url: "https://owned.test/audio.mp3", durationSeconds: 5, fileSizeBytes: 100 } }, "audio");
    let composer = h.render().composer;
    assert.equal(composer.props.referenceControls.props.imageSelection.asset.id, image.asset.id);
    assert.equal(composer.props.generateDisabled, true); assert.match(composer.props.accessMessage, /16 MB/);
    composer.props.referenceControls.props.onChange(null, "audio");
    composer = h.render().composer;
    assert.equal(composer.props.referenceControls.props.imageSelection.asset.id, image.asset.id);
    assert.equal(composer.props.generateDisabled, false);
  });
}

test("Studio Kling 4 keeps heavy authored prompts while the old Kling 3 limit remains enforced", async () => {
  const h = harness("studio", { seedanceEnabled: true, wanEnabled: true, reference: false, captureRequests: true });
  const model = () => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model");
  model().props.onChange("kling_4_0");
  const prompt = "A detailed scene. ".repeat(300) + "Keep this final action.";
  h.render().composer.props.onPromptChange(prompt);
  let composer = h.render().composer;
  assert.ok(prompt.length > 4000);
  assert.equal(composer.props.prompt, prompt);
  assert.equal(composer.props.maxLength, 10_000);
  assert.equal(composer.props.generateDisabled, false);
  model().props.onChange("kling_3_0");
  composer = h.render().composer;
  assert.equal(composer.props.prompt, prompt);
  assert.equal(composer.props.generateDisabled, true);
  model().props.onChange("kling_4_0");
  composer = h.render().composer;
  assert.equal(composer.props.generateDisabled, false);
  await composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].body.prompt, prompt);
  assert.equal(h.requests[0].body.model, "kling_4_0");
});

test("Studio retains the complete mixed reference set across model changes and gates failed uploads", async () => {
  const h = harness("studio", { seedanceEnabled: true, wanEnabled: true, captureRequests: true });
  const setting = label => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === label);
  setting("Video model").props.onChange("seedance_2_5");
  const refs = [0, 1, 2].map(index => ({ kind: "image", asset: { id: `image-${index}`, url: `https://owned.test/${index}.png` } }));
  refs.push({ kind: "video", asset: { id: "video", url: "https://owned.test/source.mp4", durationSeconds: 10, fileSizeBytes: 100 } }, { kind: "audio", asset: { id: "audio", url: "https://owned.test/audio.mp3", durationSeconds: 10, fileSizeBytes: 100 } });
  h.render().composer.props.leadingControl.props.onChange(refs);
  setting("Video model").props.onChange("kling_3_0");
  let composer = h.render().composer;
  assert.equal(composer.props.leadingControl.props.selections.length, 5);
  assert.equal(composer.props.generateDisabled, true);
  await composer.props.onSubmit({ preventDefault() {} }); assert.equal(h.requests.length, 0);
  setting("Video model").props.onChange("wan_3_0");
  composer = h.render().composer;
  assert.deepEqual(Array.from(composer.props.leadingControl.props.allowedKinds), ["image", "video", "audio"]);
  assert.equal(composer.props.leadingControl.props.maxVideoDurationSeconds, 15);
  composer.props.leadingControl.props.onErrorChange("Replacement upload failed");
  composer = h.render().composer;
  assert.equal(composer.props.generateDisabled, true);
  await composer.props.onSubmit({ preventDefault() {} }); assert.equal(h.requests.length, 0);
  composer.props.leadingControl.props.onErrorChange(null);
  composer = h.render().composer;
  await composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests[0].body.referenceImageUrls.length, 3);
  assert.equal(h.requests[0].body.referenceVideoUrl, refs[3].asset.url);
  assert.deepEqual(h.requests[0].body.referenceAudioUrls, [refs[4].asset.url]);
});

for (const format of ["hook", "wall_text", "slideshow"]) {
  test(`${format} switches to results synchronously before authentication or a generation request`, () => {
    const h = harness(format, { seedanceEnabled: true, reference: format === "slideshow" });
    assert.ok(h.composer); assert.ok(h.output);
    assert.equal(h.composer.props.layout, "workflow");
    assert.equal(h.composer.props.portalTarget, h.controls);
    assert.equal(h.output.props.portalTarget, h.results);
    h.composer.props.onSubmit({ preventDefault() {} });
    assert.deepEqual(h.events, ["show-results", "waiting-for-auth"]);
  });
  test(`${format} respects generation access and the image-only slideshow reference requirement`, () => {
    for (const options of [...(format === "slideshow" ? [{ reference: false }] : []), { access: "locked" }]) {
      const h = harness(format, options);
      h.composer.props.onSubmit({ preventDefault() {} });
      assert.deepEqual(h.events, []);
    }
  });
  if (format !== "slideshow") test(`${format} can start with instructions alone`, () => {
    const h = harness(format, { reference: false });
    assert.equal(h.composer.props.generateDisabled, false);
    h.composer.props.onSubmit({ preventDefault() {} });
    assert.deepEqual(h.events, ["show-results", "waiting-for-auth"]);
    assert.equal(h.composer.props.referenceControls.type, "FormatGenerationReferences");
    assert.equal(h.composer.props.leadingControl, undefined);
    assert.equal(h.composer.props.promptLabel, "Your instructions");
  });
}

test("slideshow sends the exact selected context independently of output quantity", async () => {
  const urls = ["https://example.test/reference.png", "https://example.test/slide-4.png", "https://example.test/slide-6.png"];
  const h = harness("slideshow", { captureRequests: true, referenceUrls: urls, slideshowSlideCount: 3 });
  const count = h.composer.props.settings.props.children.find(node => node.props?.ariaLabel === "Number of images");
  assert.equal(count.props.fieldLabel, "Versions");
  count.props.onChange("2");
  await h.render().composer.props.onSubmit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.equal(h.requests.length, 1, JSON.stringify(h.errors));
  assert.deepEqual(h.requests[0].body.referenceImageUrls, urls);
  assert.equal(h.requests[0].body.quantity, 2);
  assert.equal(h.requests[0].body.slideshowSlideCount, 3);
  assert.equal(h.requests[0].body.prompt, "My requested changes");
});

test("the rendered Hook, Wall of Text and slideshow selectors submit two or three outputs without normalization to one", async () => {
  for (const format of ["hook", "wall_text", "slideshow"]) for (const quantity of [2, 3]) {
    const h = harness(format, { captureRequests: true, reference: format === "slideshow" });
    const label = format === "slideshow" ? "Number of images" : "Number of videos";
    const select = h.composer.props.settings.props.children.flat(Infinity).find(node => node?.props?.ariaLabel === label);
    assert.ok(select, `${format} quantity selector must be rendered`);
    assert.ok(select.props.options.some(option => option.value === String(quantity)));
    select.props.onChange(String(quantity));
    await h.render().composer.props.onSubmit({ preventDefault() {} });
    await new Promise(setImmediate);
    assert.equal(h.requests.length, 1, JSON.stringify(h.errors));
    assert.equal(h.requests[0].body.quantity, quantity);
  }
});

test("slideshow defaults to Flare and offers Sunburst and Nano Banana", async () => {
  const h = harness("slideshow", { captureRequests: true });
  const settings = [h.composer.props.settings.props.children].flat(Infinity);
  const selector = settings.find(node => node.props?.ariaLabel === "Image model");
  assert.equal(selector.props.value, "gpt_image_2_5_flare");
  assert.deepEqual(Array.from(selector.props.options, option => option.value), ["gpt_image_2_6_flare", "gpt_image_2_6", "gpt_image_2_5_flare", "gpt_image_2_5", "nano_banana_2"]);
  await h.composer.props.onSubmit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.equal(h.requests.length, 1, JSON.stringify(h.errors));
  assert.equal(h.requests[0].body.model, "gpt_image_2_5_flare");
  assert.equal(h.requests[0].body.referenceImageUrl, "https://example.test/reference.png");
  assert.equal(h.requests[0].body.exploreFormat, "slideshow");
  assert.equal(h.requests[0].body.aspectRatio, "4:5");
});

test("slideshow recreates an existing slide without attachments or a catalogue and sends its own edit-target field", async () => {
  for (const reference of [false, true]) {
    const h = harness("slideshow", { captureRequests: true, reference, regenerationTarget: "existing-slide-id" });
    assert.equal(h.composer.props.generateDisabled, false);
    await h.composer.props.onSubmit({ preventDefault() {} });
    await new Promise(setImmediate);
    assert.equal(h.requests[0].body.regenerationImageAssetId, "existing-slide-id");
    assert.equal(h.requests[0].body.referenceImageAssetId, undefined);
    assert.equal(h.requests[0].body.referenceImageAssetIds, undefined);
  }
});

test("slideshow attachment order stays separate from style references and an overlapping edit target", async () => {
  const urls = ["https://example.test/reference.png", "https://example.test/style-2.png"];
  const h = harness("slideshow", { captureRequests: true, referenceUrls: urls, regenerationTarget: "existing-slide-id" });
  h.composer.props.promptAttachmentControl.props.onChange([
    { kind: "image", slideshowName: "Upload A", asset: { id: "existing-slide-id", url: "https://owned.test/slide.png" } },
    { kind: "image", slideshowName: "Upload C", asset: { id: "product-id", url: "https://owned.test/product.png" } },
  ]);
  await h.render().composer.props.onSubmit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.deepEqual(h.requests[0].body.referenceImageUrls, urls);
  assert.deepEqual(h.requests[0].body.referenceImageAssetIds, ["existing-slide-id", "product-id"]);
  assert.deepEqual(h.requests[0].body.slideshowContext.uploads, [{ assetId: "existing-slide-id", name: "Upload A" }, { assetId: "product-id", name: "Upload C" }]);
  assert.equal(h.requests[0].body.regenerationImageAssetId, "existing-slide-id");
});


test("reviewed source-speed Hook handoff initializes and submits six seconds",async()=>{
 const h=harness("hook",{reference:false,captureRequests:true});
 const frame={ownerId:"test-owner",draftId:"draft",referenceId:"hook-fixture",assetId:"approved-scene",jobId:"image-job",url:"https://owned.test/approved.png",width:720,height:1280,durationSeconds:6,motionInstructions:"OPENING: PHASE [0–1]: Hold the reviewed final expression.",generateAudio:false};
 const composer=h.selectStartingFrame(frame).composer;
 assert.match(composer.props.settingsSummary,/6s/);assert.equal(composer.props.prompt,frame.motionInstructions);
 await composer.props.onSubmit({preventDefault(){}});
 assert.equal(h.requests.at(-1).body.durationSeconds,6);assert.equal(h.requests.at(-1).body.prompt,frame.motionInstructions);
});


test("another tab's running Hook job does not lock a fresh composer or take its foreground", async () => {
  const job={id:"other-tab-job",jobType:"video_generation",exploreFormat:"hook",status:"processing",output:null,updatedAt:new Date().toISOString()};
  const first=harness("hook",{completedJobs:[job],persistedJobId:job.id,reference:false});
  assert.equal(first.render().composer.props.isGenerating,true,"The tab explicitly viewing its job retains progress");
  const second=harness("hook",{completedJobs:[job],persistedJobId:null,reference:false,captureRequests:true});
  assert.equal(second.render().composer.props.isGenerating,false,"Shared storage/history does not own this composer");
  const frame={ownerId:"test-owner",draftId:"second-draft",referenceId:"second-reference",assetId:"second-frame",jobId:"second-image-job",url:"https://owned.test/second.png",width:720,height:1280,durationSeconds:3,motionInstructions:"OPENING: PHASE [0–1]: Hold the opening pose.",generateAudio:false};
  const composer=second.selectStartingFrame(frame).composer;
  assert.equal(composer.props.isGenerating,false);
  await composer.props.onSubmit({preventDefault(){}});
  assert.equal(second.requests.length,1);
  assert.equal(second.requests[0].body.startingFrameAssetId,"second-frame");
  assert.equal(first.render().composer.props.isGenerating,true,"The first tab is unaffected");
});


test("Hook sources round to the nearest supported duration",()=>{
 const supported = model => model === "google_omni" ? [4,6,8,10] : model === "seedance_2_5" ? Array.from({length:27},(_,index)=>index+4) : Array.from({length:28},(_,index)=>index+3);
 for(const model of ["google_omni", "kling_4_0", "seedance_2_5", "wan_3_0"]) for(const seconds of [4,4.1,4.3,4.6,5]){
 const h=harness("hook",{reference:false, seedanceEnabled:true, wanEnabled:true});
 h.render().composer.props.settings.props.children.find(node=>node?.props?.ariaLabel==="Video model").props.onChange(model);
 const composer=h.selectStartingFrame({ownerId:"test-owner",draftId:"source-length",referenceId:"hook-fixture",assetId:"frame",jobId:"job",url:"https://owned.test/frame.png",width:720,height:1280,durationSeconds:4,sourceDurationSeconds:seconds,motionInstructions:"OPENING: PHASE [0–1]: Preserve source motion.",generateAudio:false}).composer;
 const duration=composer.props.settings.props.children.find(node=>node?.props?.ariaLabel==="Video duration");
 const expected=supported(model).find(value=>value>=Math.round(seconds));
 assert.equal(Number(duration.props.value),expected,`${model}: source ${seconds}s`);
 assert.ok(duration.props.options.some(option=>Number(option.value)===expected),`${model}: ${expected}s is selectable`);
 }
});

test("a shorter Hook or Text on screen duration than the source is the user's choice and never blocks Generate", async () => {
  for (const format of ["hook", "wall_text"]) for (const model of ["google_omni", "kling_3_0", "kling_4_0", "seedance_2_5", "wan_3_0"]) {
    const h = harness(format, { reference: false, captureRequests: true, seedanceEnabled: true, wanEnabled: true });
    h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model").props.onChange(model);
    let composer = h.selectStartingFrame({ ownerId: "test-owner", draftId: "shorter-duration", referenceId: "hook-fixture", assetId: "frame", jobId: "job", url: "https://owned.test/frame.png", width: 720, height: 1280, durationSeconds: 4, sourceDurationSeconds: 4.1, motionInstructions: "OPENING: PHASE [0–1]: Preserve source motion.", generateAudio: false }).composer;
    const duration = composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video duration");
    duration.props.onChange("4");
    composer = h.render().composer;
    assert.equal(composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video duration").props.value, "4", `${format}/${model}: 4 seconds stays selected`);
    assert.equal(composer.props.generateDisabled, false, `${format}/${model}: a shorter supported duration must not block Generate`);
    assert.doesNotMatch(String(composer.props.accessMessage ?? ""), /at least .* seconds/i, `${format}/${model}: no minimum-duration block`);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests.length, 1, `${format}/${model}: submits the user's duration`);
    assert.equal(h.requests[0].body.durationSeconds, 4);
  }
});

test("workflow progress keeps Cancel beside results rather than inside a floating notification", () => {
  for (const format of ["hook", "wall_text", "slideshow"]) {
    const job = { id: "running-job", jobType: format === "slideshow" ? "image_generation" : "video_generation", exploreFormat: format, status: "processing", output: null, updatedAt: new Date().toISOString() };
    const h = harness(format, { completedJobs: [job], persistedJobId: job.id, reference: false });
    const { composer, output } = h.render();
    assert.equal(composer.props.isGenerating, true);
    assert.equal(composer.props.secondaryActions, undefined);
    assert.equal(composer.props.feedbackError, null);
    assert.ok(resultNodes(output.props.toolbar).some(node => node.type === "Button" && node.props.children === "Cancel"));
  }
});

test("dedicated face selection remains frozen in the submitted slideshow request when no generic uploads exist", async () => {
  const face = { open: false, influencer: { id: "11111111-1111-4111-8111-111111111111", url: "https://owned.test/primary.png", referencePhotos: [{ id: "22222222-2222-4222-8222-222222222222", url: "https://owned.test/second.png" }] }, slideIds: ["slide-1"], onOpenChange() {} };
  const sources = [1, 4].map(number => ({ referenceId: "named-source", slideId: `slide-${number}`, slideNumber: number }));
  const h = harness("slideshow", { captureRequests: true, referenceUrls: ["https://example.test/one.png", "https://example.test/four.png"], slideshowSources: sources, slideshowSlideCount: 2, slideshowFaceSwap: face });
  await h.render().composer.props.onSubmit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.equal(h.requests.length, 1, JSON.stringify({ events: h.events, error: h.render().composer.props.feedbackError, errors: h.errors }));
  const request = h.requests[0].body;
  assert.deepEqual(Array.from(request.slideshowFaceSelection.slideIds), ["slide-1"]);
  assert.equal(request.slideshowFaceSelection.influencer.referencePhotos[0].id, face.influencer.referencePhotos[0].id);
  assert.equal(request.slideshowContext.uploads.length, 0);
  assert.equal(request.referenceImageAssetIds, undefined);
});

test("face swap credits stay visible after the chooser closes", () => {
  const face = { open: false, influencer: { id: "11111111-1111-4111-8111-111111111111", url: "https://owned.test/face.png" }, slideIds: ["slide-1"], onOpenChange() {} };
  const h = harness("slideshow", { slideshowFaceSwap: face, slideshowSlideCount: 1 });
  assert.match(String(h.render().composer.props.accessMessage), /This generation uses 2 AI credits · 1 for face swap/, "the kept swap is part of the quote after Done");
});

test("a kept face swap with obsolete slide marks explains what to do", () => {
  const face = { open: false, influencer: { id: "11111111-1111-4111-8111-111111111111", url: "https://owned.test/face.png" }, slideIds: [], stale: true, onOpenChange() {} };
  const h = harness("slideshow", { slideshowFaceSwap: face, slideshowSlideCount: 2 });
  assert.match(String(h.render().composer.props.accessMessage), /slides belong to the previous reference/, "the user is told why the kept face will not be applied");
});

test("the actual client acknowledgement cannot schedule a duplicate browser swap for a worker-managed face job", async () => {
  const face = { open: false, influencer: { id: "11111111-1111-4111-8111-111111111111", url: "https://owned.test/face.png" }, slideIds: ["slide-1"], onOpenChange() {} };
  const generationId = "00000000-0000-4000-8000-000000000002", jobId = "00000000-0000-4000-8000-000000000003";
  const slot = { version: 1, batchKey: "00000000-0000-4000-8000-000000000001", slideIndex: 1, slideCount: 1, versionIndex: 1, versionCount: 1 };
  const h = harness("slideshow", { captureRequests: true, referenceUrls: ["https://example.test/reference.png"], slideshowSources: [{ referenceId: "source", slideId: "slide-1", slideNumber: 1 }], slideshowSlideCount: 1, slideshowFaceSwap: face,
    generationResponse: { ok: true, jobId, generationId, jobs: [{ jobId, generationId, slideshowGeneration: slot, slideshowFaceSwapManaged: true }], partial: false, message: "Started" } });
  await h.render().composer.props.onSubmit({ preventDefault() {} });
  await new Promise(setImmediate);
  assert.equal(h.requests.length, 1, JSON.stringify({ errors: h.errors, feedback: h.render().composer.props.feedbackError, events: h.events }));
  assert.deepEqual(JSON.parse(h.stored.get("slideshow-face-jobs:test-owner.slideshow") ?? "[]"), [], "Only historical unmanaged jobs may need browser follow-up");
  assert.ok([...h.stored.values()].some(value => value.includes(jobId)), "The real job recovery record still persists");
  assert.deepEqual(h.errors, [], "Acknowledgement must finish without falling into error recovery");
  assert.ok(h.events.includes("persist-job-url"));
});

test("old missing-face clarification disappears when the dedicated selection or prompt changes", async () => {
  const face = { open: false, influencer: null, slideIds: [], onOpenChange() {} };
  const h = harness("slideshow", { captureRequests: true, slideshowFaceSwap: face });
  h.setQuestions(["No uploaded face-reference image is listed."]);
  await h.render().composer.props.onSubmit({ preventDefault() {} });
  await new Promise(setImmediate);
  const notice = () => resultNodes(h.render().composer.props.promptFeedback).find(node => typeof node.type === "function" && node.type.name === "SlideshowClarificationNotice");
  let node = notice(); assert.ok(node);
  assert.notEqual(node.type(node.props), null);
  face.influencer = { id: "11111111-1111-4111-8111-111111111111", url: "https://owned.test/face.png" }; face.slideIds = ["slide-1"];
  node = notice(); assert.equal(node.type(node.props), null, "a separately selected face makes the old missing-upload question obsolete");
  face.influencer = null; face.slideIds = [];
  h.render().composer.props.onPromptChange("Use the source face unchanged and adapt the copy.");
  node = notice(); assert.equal(node.type(node.props), null, "changed instructions do not retain an old question");
  assert.equal(h.requests.length, 1, "editing never automatically retries planning");
});


test("Text on screen hides retired direct Gemini Omni, blocks attached face photos on ReAPI Omni, and submits frame-only ReAPI Omni when cleared", async () => {
  for (const format of ["wall_text"]) {
    const h = harness(format, { seedanceEnabled: true, reference: false, captureRequests: true });
    const frame = { ownerId: "test-owner", draftId: "draft", referenceId: "hook-15", sourceSha256: "a".repeat(64), assetId: "scene", jobId: "scene-job", url: "https://owned.test/scene.png", width: 720, height: 1280, durationSeconds: 4, motionInstructions: "Raise the same hand.", generateAudio: false };
    let composer = h.selectStartingFrame(frame).composer;
    const picker = () => h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model");
    assert.equal(picker().props.options.some(option => option.value === "google_omni_direct"), false);
    picker().props.onChange("google_omni");
    composer = h.render().composer;
    const photos = ["main", "support"].map(id => ({ kind: "image", asset: { id, url: `https://owned.test/${id}.png` } }));
    composer.props.referenceControls.props.onPhotosChange(photos);
    composer = h.render().composer;
    assert.equal(picker().props.value, "google_omni");
    assert.equal(composer.props.generateDisabled, true);
    assert.equal(h.requests.length, 0);
    picker().props.onChange("seedance_2_5");
    assert.equal(h.render().composer.props.generateDisabled, false);
    assert.deepEqual(Array.from(h.render().composer.props.referenceControls.props.photos, p => p.asset.id), ["main", "support"]);
    picker().props.onChange("google_omni");
    h.render().composer.props.referenceControls.props.onPhotosChange([]);
    await h.render().composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests.length, 1);
    assert.equal(h.requests[0].body.startingFrameMode, undefined);
    assert.equal(h.requests[0].body.model, "google_omni");
    assert.equal(h.requests[0].body.startingFrameAssetId, frame.assetId);
    assert.equal(h.requests[0].body.referenceImageUrls, undefined);
  }
});

test("Hook hides the direct Gemini Omni starting-frame route", () => {
  const h = harness("hook", { seedanceEnabled: true, reference: false, captureRequests: true });
  const frame = { ownerId: "test-owner", draftId: "draft", referenceId: "hook-15", sourceSha256: "a".repeat(64), assetId: "scene", jobId: "scene-job", url: "https://owned.test/scene.png", width: 720, height: 1280, durationSeconds: 4, motionInstructions: "Raise the same hand.", generateAudio: false };
  h.selectStartingFrame(frame);
  const picker = h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model");
  assert.equal(picker.props.options.some(option => option.value === "google_omni_direct"), false);
  assert.equal(picker.props.options.some(option => option.value === "google_omni"), false);
  assert.equal(picker.props.options.some(option => option.value === "flux_3"), true);
});

test("Hook and Wall of Text submit the approved starting frame with either Kling model", async () => {
  for (const format of ["hook", "wall_text"]) for (const model of ["kling_3_0", "kling_4_0"]) {
    const h = harness(format, { reference: false, captureRequests: true });
    const frame = { ownerId: "test-owner", assetId: "scene", url: "https://owned.test/scene.png", width: 720, height: 1280, durationSeconds: 4, motionInstructions: "Raise the same hand.", generateAudio: false };
    h.selectStartingFrame(frame);
    const picker = h.render().composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model");
    assert.equal(picker.props.options.find(option => option.value === model)?.disabled, false);
    picker.props.onChange(model);
    const composer = h.render().composer;
    assert.equal(composer.props.generateDisabled, false);
    await composer.props.onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].body.model, model);
    assert.equal(h.requests[0].body.startingFrameAssetId, frame.assetId);
  }
});

test("the clip editor header inherits the card surface instead of painting a dark band", () => {
  const css = readFileSync(new URL("../components/explore/format-workspace.module.css", import.meta.url), "utf8");
  const baseRule = css.match(/(?:^|\n)\.clipStageHeader\s*\{([^}]*)\}/u)?.[1] ?? "";
  assert.ok(baseRule, "clipStageHeader base rule exists");
  assert.doesNotMatch(baseRule, /(?:^|;)\s*background(?:-color)?\s*:/u, "the header must not paint its own background over the editor card");
});

test("Free Video Pass allows only Kling 3.0 in the Hook workflow", () => {
  const h = harness("hook", { seedanceEnabled: true, wanEnabled: true, reference: false, freeVideoPassAvailable: true, creditsRemaining: 0 });
  const selector = h.composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model");
  assert.ok(selector, "Video model selector renders for the free pass");
  const option = value => selector.props.options.find(item => item.value === value);
  assert.equal(option("google_omni"), undefined, "Omni Flash is hidden in the Hook workflow");
  assert.equal(option("kling_3_0").disabled, false, "Kling 3.0 is the free-pass model");
  assert.equal(selector.props.value, "kling_3_0", "The free pass defaults to Kling 3.0");
  for (const [value, label] of [["flux_3", "FLUX 3 (Paid plan)"], ["seedance_2_5", "Seedance 2.5 (Paid plan)"], ["kling_4_0", "Kling 4.0 (Paid plan)"], ["wan_3_0", "WAN 3.0 (Paid plan)"]]) {
    assert.equal(option(value).label, label);
    assert.equal(option(value).disabled, true, `${value} is blocked on the free pass`);
  }
  h.composer.props.onPromptChange("My requested changes");
  assert.equal(h.render().composer.props.generateDisabled, false, "Kling 3.0 is not blocked by the paid balance");
});

test("Hook offers FLUX 3 and hides Omni Flash", () => {
  const h = harness("hook", { seedanceEnabled: true, wanEnabled: true });
  const selector = h.composer.props.settings.props.children.find(node => node?.props?.ariaLabel === "Video model");
  assert.ok(selector);
  assert.equal(selector.props.value, "seedance_2_5", "Paid Hook keeps the existing Seedance default when enabled");
  assert.equal(selector.props.options.some(option => option.value === "google_omni"), false, "Omni Flash is hidden in Hook");
  assert.equal(selector.props.options.some(option => option.value === "heygen_avatar_6"), false, "Avatar 6 is never leaked in Hook");
  assert.equal(selector.props.options.find(option => option.value === "flux_3").disabled, false);
  assert.equal(selector.props.options.find(option => option.value === "kling_3_0").disabled, false);
});

test("Free Video Pass keeps one complete slideshow generation enabled", () => {
  const h = harness("slideshow", { reference: true, slideshowSlideCount: 2, freeVideoPassAvailable: true, creditsRemaining: 0 });
  assert.equal(h.composer.props.generateDisabled, false, "One complete slideshow can start on the pass");
  assert.equal(h.composer.props.generateLabel, "Generate 2 slides");
  assert.match(h.composer.props.accessMessage ?? "", /Covered by your 1 free generation pass/);
});

test("Public Hook with motionControlDefault activates 1-click Motion Control, allows empty prompt with influencer photo, and hides prose Reference prompt", async () => {
  const h = harness("hook", { reference: false, captureRequests: true, seedanceEnabled: true });
  h.selectGallery({
    id: "hook-02",
    url: "https://owned.test/hook-02.mp4",
    name: "Hook 02",
    duration: 2.434,
    generationPrompt: "Giant old prose prompt that must stay hidden in 1-click Motion Control.",
    motionControlDefault: true,
  });
  let composer = h.render().composer;
  // Clear the harness auto-seeded prompt to verify 1-click empty-prompt submission.
  composer.props.onPromptChange("");
  composer = h.render().composer;
  assert.equal(composer.props.promptLabel, "Optional note");
  // Giant Reference prompt and Use source video dropdown stay hidden.
  const supplementNodes = resultNodes(composer.props.promptSupplement);
  assert.equal(supplementNodes.some(node => node.props?.["aria-label"] === "Reference prompt"), false);
  assert.equal(supplementNodes.some(node => node.props?.["aria-label"] === "Source video task"), false);
  // Before choosing an influencer photo, Generate is disabled with clear guidance.
  assert.equal(composer.props.generateDisabled, true);
  assert.match(composer.props.accessMessage ?? "", /Choose an influencer photo/);
  assert.equal(composer.props.referenceControls.props.heading, "Hook video & influencer");
  assert.equal(composer.props.referenceControls.props.imagePurpose, "person");
  // Adding an influencer photo immediately enables 1-click generation with empty prompt!
  composer.props.referenceControls.props.onImagesChange([
    { kind: "image", asset: { id: "inf-1", url: "https://owned.test/influencer.png", title: "Influencer" } },
  ]);
  composer = h.render().composer;
  assert.equal(composer.props.generateDisabled, false);
  await composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].body.model, "kling_motion_control");
  assert.equal(h.requests[0].body.exploreFormat, "hook");
  assert.equal(h.requests[0].body.useGalleryVideoReference, true);
  assert.equal(h.requests[0].body.imageReferencePurpose, "person");
  assert.equal(h.requests[0].body.prompt, "");
  assert.equal(h.requests[0].body.durationSeconds, 4);
  assert.equal(h.requests[0].body.referenceVideoMode, undefined);
  assert.deepEqual(h.requests[0].body.referenceImageUrls, ["https://owned.test/influencer.png"]);
});

test("1-click Motion Control keeps Model selector, Sound, and Prepare custom starting frame inside collapsed Advanced disclosure", () => {
  const h = harness("hook", { reference: false, captureRequests: true, seedanceEnabled: true });
  let openedStartingFrame = 0;
  h.selectGallery(
    {
      id: "hook-03",
      url: "https://owned.test/hook-03.mp4",
      name: "Hook 03",
      duration: 3.467,
      motionControlDefault: true,
    },
    { onOpenCustomStartingFrame: () => { openedStartingFrame += 1; } },
  );
  // Verify collapsed Advanced <details> node wraps Model selector, Sound toggle, and Prepare custom starting frame.
  const composerBefore = h.render().composer;
  assert.equal(typeof composerBefore.props.referenceControls.props.onPrepareStartingFrame, "function");
  const detailsNode = composerBefore.props.settings;
  assert.equal(detailsNode.type, "details");
  assert.equal(detailsNode.props["data-hook-advanced-settings"], true);
  const advancedNodes = resultNodes(detailsNode);
  const modelSelect = advancedNodes.find(node => node.props?.ariaLabel === "Video model");
  assert.ok(modelSelect, "Video model selector is available inside Advanced");
  assert.equal(modelSelect.props.value, "kling_motion_control");
  assert.ok(modelSelect.props.options.some(option => option.value === "kling_4_0"));
  assert.ok(advancedNodes.some(node => node.props?.["aria-label"] === "Generate sound"));
  const customFrameInAdvanced = advancedNodes.find(node => node.props?.["data-open-custom-starting-frame"] === true);
  assert.ok(customFrameInAdvanced, "Prepare custom starting frame is inside Advanced");
  customFrameInAdvanced.props.onClick();
  assert.equal(openedStartingFrame, 1);
  // Switching to Kling 4.0 exits Motion Control, restores flat controls, and keeps Prepare custom starting frame reachable!
  modelSelect.props.onChange("kling_4_0");
  const composerAfter = h.render().composer;
  const nextSettings = composerAfter.props.settings;
  assert.equal(nextSettings.type, "Fragment");
  const customFrameAfterSwitch = resultNodes(nextSettings).find(node => node.props?.["data-open-custom-starting-frame"] === true);
  assert.ok(customFrameAfterSwitch, "Prepare custom starting frame stays reachable after switching models");
  customFrameAfterSwitch.props.onClick();
  assert.equal(openedStartingFrame, 2);
});

test("Wall of Text and standalone AI Studio never offer Hook-only Kling Motion Control", () => {
  for (const format of ["wall_text", "studio"]) {
    const h = harness(format, { reference: false, seedanceEnabled: true });
    const selector = resultNodes(h.composer.props.settings).find(node => node.props?.ariaLabel === "Video model");
    assert.ok(selector);
    assert.equal(selector.props.options.some(option => option.value === "kling_motion_control"), false);
  }
});

test("Public Wall of Text with wallTextAutoDefault defaults to Kling 3.0, requires influencer photos, caps >15s clips to 10s, and submits wallTextAutoReference", async () => {
  const h = harness("wall_text", { reference: false, captureRequests: true, seedanceEnabled: true });
  let openedCustomFrame = 0;
  const sha = "a".repeat(64);
  h.selectGallery(
    {
      id: "explore-wall-text-01",
      url: "https://owned.test/wall-01.mp4",
      name: "Wall 01",
      duration: 7.4,
      sourceSha256: sha,
      generationPrompt: "0.0s–7.4s: Creator adjusts hoodie and glances thoughtfully toward the window.",
      wallTextAutoDefault: true,
    },
    { onOpenCustomStartingFrame: () => { openedCustomFrame += 1; } },
  );
  let composer = h.render().composer;
  const setting = (label) => resultNodes(composer.props.settings).find(node => node.props?.ariaLabel === label);
  assert.equal(setting("Video model").props.value, "kling_3_0");
  assert.equal(setting("Video duration").props.value, "7");
  assert.equal(composer.props.referenceControls.props.heading, "Reference video & influencer");
  assert.equal(composer.props.referenceControls.props.imagePurpose, "person");
  assert.equal(composer.props.referenceControls.props.maxImages, 5);
  assert.equal(composer.props.referenceControls.props.videoInputEnabled, false);
  assert.equal(composer.props.referenceControls.props.audioInputEnabled, false);
  // Edit source video selector stays hidden in 1-click auto mode.
  assert.equal(resultNodes(composer.props.promptSupplement).some(node => node.props?.["aria-label"] === "Source video task"), false);
  // Escape hatch to manual starting frame stays reachable.
  const customBtn = resultNodes(composer.props.settings).find(node => node.props?.["data-open-custom-starting-frame"] === true);
  assert.ok(customBtn, "Prepare custom starting frame button should stay available");
  customBtn.props.onClick();
  assert.equal(openedCustomFrame, 1);
  // Blocked until an influencer photo is attached.
  assert.equal(composer.props.generateDisabled, true);
  assert.match(composer.props.accessMessage ?? "", /Choose an influencer photo/);
  // Attach 2 influencer photos -> 1-click Generate enabled.
  composer.props.referenceControls.props.onImagesChange([
    { kind: "image", asset: { id: "inf-1", url: "https://owned.test/inf-1.png", title: "Inf 1" } },
    { kind: "image", asset: { id: "inf-2", url: "https://owned.test/inf-2.png", title: "Inf 2" } },
  ]);
  composer = h.render().composer;
  assert.equal(composer.props.generateDisabled, false);
  await composer.props.onSubmit({ preventDefault() {} });
  assert.equal(h.requests.length, 1);
  const body = h.requests[0].body;
  assert.equal(body.model, "kling_3_0");
  assert.equal(body.exploreFormat, "wall_text");
  assert.equal(body.durationSeconds, 7);
  assert.equal(body.generateAudio, false);
  assert.deepEqual(body.wallTextAutoReference, { referenceId: "explore-wall-text-01", sourceSha256: sha });
  assert.deepEqual(body.referenceImageUrls, ["https://owned.test/inf-1.png", "https://owned.test/inf-2.png"]);
  assert.equal(body.imageReferencePurpose, "person");
  assert.equal(body.useGalleryVideoReference, undefined);
  assert.equal(body.referenceVideoUrl, undefined);

  // Switching to Google Omni snaps duration 7 -> 6 or 8 (valid Omni duration).
  setting("Video model").props.onChange("google_omni");
  composer = h.render().composer;
  assert.equal(setting("Video model").props.value, "google_omni");
  assert.ok(["4", "6", "8", "10"].includes(setting("Video duration").props.value));

  // Selecting an unusually long (>15s) Wall reference caps default duration to 10s.
  h.selectGallery({
    id: "explore-wall-text-42",
    url: "https://owned.test/wall-42.mp4",
    name: "Wall 42",
    duration: 63.56,
    sourceSha256: "b".repeat(64),
    wallTextAutoDefault: true,
  });
  composer = h.render().composer;
  assert.equal(setting("Video duration").props.value, "10");
});

test("Hook Recreate resets sticky explicitModelChoice to re-engage 1-click Motion Control while preserving model switches on the same card", () => {
  const h = harness("hook", { reference: false, captureRequests: true, seedanceEnabled: true });
  h.selectGallery({
    id: "hook-card-a",
    selectionRevision: 1,
    url: "https://owned.test/hook-a.mp4",
    name: "Hook A",
    duration: 7.17,
    motionControlDefault: true,
  });
  let composer = h.render().composer;
  assert.equal(composer.props.settings.type, "details");
  const advancedModel = resultNodes(composer.props.settings).find(node => node.props?.ariaLabel === "Video model");
  assert.equal(advancedModel.props.value, "kling_motion_control");

  // Explicitly switching to Kling 4.0 while staying on Hook A is preserved across edits/rerenders.
  advancedModel.props.onChange("kling_4_0");
  composer = h.render().composer;
  assert.equal(composer.props.settings.type, "Fragment");
  const flatModel = resultNodes(composer.props.settings).find(node => node.props?.ariaLabel === "Video model");
  assert.equal(flatModel.props.value, "kling_4_0");
  composer.props.onPromptChange("Tweak lighting slightly");
  composer = h.render().composer;
  assert.equal(resultNodes(composer.props.settings).find(node => node.props?.ariaLabel === "Video model").props.value, "kling_4_0");

  // Clicking Recreate on Hook B with motionControlDefault resets explicitModelChoice and re-engages Motion Control.
  h.selectGallery({
    id: "hook-card-b",
    selectionRevision: 2,
    url: "https://owned.test/hook-b.mp4",
    name: "Hook B",
    duration: 6.4,
    motionControlDefault: true,
  });
  composer = h.render().composer;
  assert.equal(composer.props.settings.type, "details", "1-click Motion Control re-engages cleanly on next Hook Recreate");
  assert.equal(resultNodes(composer.props.settings).find(node => node.props?.ariaLabel === "Video model").props.value, "kling_motion_control");
});

test("Motion Control pending OptimisticVideoCard shows sourceDuration instead of stale 5s default", () => {
  const runningJob = { id: "mc-job-1", jobType: "video_generation", exploreFormat: "hook", status: "processing", output: null, updatedAt: new Date().toISOString() };
  const h = harness("hook", { reference: false, completedJobs: [runningJob], persistedJobId: runningJob.id });
  h.selectGallery({
    id: "hook-closure-7s",
    selectionRevision: 1,
    url: "https://owned.test/hook-7s.mp4",
    name: "Hook 7s",
    duration: 7.17,
    motionControlDefault: true,
  });
  const { output } = h.render();
  const pendingCard = resultNodes(output).find(node => typeof node.type === "function" && node.type.name === "OptimisticVideoCard");
  assert.ok(pendingCard, "Pending Motion Control generation renders OptimisticVideoCard");
  assert.equal(pendingCard.props.durationSeconds, 7.17, "OptimisticVideoCard shows real sourceDuration rather than stale 5s");
});

test("DB vocal hooks with workflowRecipe === 'hook_vocal' gate Automatic Hook Text cleanly", () => {
  const silent = harness("hook", { reference: false, automaticHookTextEnabled: true });
  silent.selectGallery({
    id: "hook-db-silent",
    selectionRevision: 1,
    url: "https://owned.test/hook-silent.mp4",
    name: "Silent Hook",
    duration: 5.5,
    motionControlDefault: true,
    workflowRecipe: "hook_action",
  });
  const silentCheckbox = resultNodes(silent.render().composer.props.contextBanner).find(node => node.type === "input" && node.props.type === "checkbox");
  assert.ok(silentCheckbox, "Silent DB hook_action keeps Automatic Hook Text available");

  const vocal = harness("hook", { reference: false, automaticHookTextEnabled: true });
  vocal.selectGallery({
    id: "hook-db-vocal",
    selectionRevision: 1,
    url: "https://owned.test/hook-vocal.mp4",
    name: "Vocal Hook",
    duration: 2.2,
    motionControlDefault: true,
    workflowRecipe: "hook_vocal",
  });
  const vocalCheckbox = resultNodes(vocal.render().composer.props.contextBanner).find(node => node.type === "input" && node.props.type === "checkbox");
  assert.equal(vocalCheckbox, undefined, "DB hook_vocal gates Automatic Hook Text even without explore-hook-vocal- prefix");
});
