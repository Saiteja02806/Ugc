import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

import {
  createWorkflowSession,
  parseWorkflowSession,
  serializeWorkflowSession,
} from "../lib/explore/workflow-session.ts";
import { TalkingHeadSectionsScriptRequestSchema } from "../lib/explore/talking-head-script-draft.ts";
import {
  talkingHeadBlueprintVersionsPayload,
  talkingHeadSectionsRemixPayload,
  validateTalkingHeadBlueprintVersionsOutput,
  validateTalkingHeadSectionsOutput,
} from "../lib/explore/talking-head-script-remix.ts";
import { createWorkflowGenerationClient } from "../lib/explore/workflow-generation-client.ts";
import { getGeneratedVideoHistoryMetadata } from "../lib/ai-studio/generated-video-history-metadata.ts";

test("Stage 1A.5 Track 2A: ReferenceScriptContext, 2.5s tolerance, 3000-char tighten cap, and per-variant deliveryStyle", () => {
  const longScript = "This is a real 45-second viral transcript line. ".repeat(45).trim();
  assert.ok(longScript.length > 1800 && longScript.length < 3000);
  const parsedReq = TalkingHeadSectionsScriptRequestSchema.parse({
    requestKey: "44444444-4444-4444-8444-444444444444",
    mode: "sections",
    avatarMode: "cutout",
    hookScript: longScript,
    targetDurationSeconds: 30,
    tighten: true,
    reviewed: true,
  });
  assert.equal(parsedReq.hookScript.length, longScript.length);

  const refCtx = {
    title: "Phia Web SaaS Cutout",
    scenePrompt: "Fast punchy web SaaS walkthrough with corner cutout presenter",
    durationSeconds: 26,
    cutMarkers: [{ label: "demo", startSeconds: 3.5, endSeconds: 24 }],
    subLibrary: "saas",
    productFit: "web_saas",
  };
  const sectionsJson = JSON.parse(
    talkingHeadSectionsRemixPayload({
      avatarMode: "cutout",
      hookScript: "Original hook",
      outroScript: "Stale outro from sandwich",
      businessContext: { businessName: "Acme" },
      referenceContext: refCtx,
      targetDurationSeconds: 20,
    }),
  );
  assert.equal(sectionsJson.needOutro, false);
  assert.equal(sectionsJson.referenceContext.title, "Phia Web SaaS Cutout");
  assert.equal(sectionsJson.referenceContext.cutMarkers[0].startSeconds, 3.5);

  const bpJson = JSON.parse(
    talkingHeadBlueprintVersionsPayload({
      avatarMode: "cutout",
      count: 3,
      concept: "auto",
      businessContext: { businessName: "Acme" },
      referenceContext: refCtx,
      targetDurationSeconds: 20,
    }),
  );
  assert.equal(bpJson.referenceContext.scenePrompt, refCtx.scenePrompt);

  // 58 words ~= 20.8s: within 20s + 2.5s tolerance, should pass cleanly
  const fiftyEightWords = Array.from({ length: 58 }, (_, i) => `word${i}`).join(" ");
  const ok20 = validateTalkingHeadSectionsOutput(
    { hookScript: fiftyEightWords, demoScript: "", outroScript: "" },
    { needDemo: false, needOutro: false, targetDurationSeconds: 20 },
  );
  assert.ok(ok20.hookScript.length > 0);

  // Blueprint versions preserve distinct per-variant deliveryStyle
  const versionsOut = validateTalkingHeadBlueprintVersionsOutput(
    {
      versions: [
        {
          label: "Pain Hook",
          angle: "Urgent stop-scrolling opener",
          hookScript: "Stop wasting hours doing this manually every single week.",
          demoScript: "Open the workspace and run the one-click audit.",
          outroScript: "",
          deliveryStyle: "urgent, fast-paced, expressive",
        },
        {
          label: "Secret Hack",
          angle: "Calm insider reveal",
          hookScript: "Nobody talks about this hidden shortcut hiding in plain sight.",
          demoScript: "Drop your screen recording in and let it auto-pace.",
          outroScript: "",
          deliveryStyle: "calm, intrigued insider whisper",
        },
        {
          label: "Before / After",
          angle: "Warm relatable transformation",
          hookScript: "Last month this took our team three full days to ship.",
          demoScript: "Now we record once and publish three angles in minutes.",
          outroScript: "",
          deliveryStyle: "warm, confident storyteller",
        },
      ],
    },
    { count: 3, needDemo: true, needOutro: false, targetDurationSeconds: 30 },
  );
  assert.equal(versionsOut.versions[0].deliveryStyle, "urgent, fast-paced, expressive");
  assert.equal(versionsOut.versions[1].deliveryStyle, "calm, intrigued insider whisper");
  assert.equal(versionsOut.versions[2].deliveryStyle, "warm, confident storyteller");
});

test("Stage 1A.5 Track 2A: History metadata preserves variantLabel, variantAngle, deliveryStyle, spokenScript", () => {
  const meta = getGeneratedVideoHistoryMetadata(
    {
      model: "heygen_avatar_6",
      aspectRatio: "9:16",
      resolution: "1080p",
      workflow: "talking_head",
      hookIdea: "Talking Head Avatar 6 (cutout, V2 · Secret Hack). Delivery: calm whisper. Nobody talks about this.",
      talkingHeadAvatar: {
        mode: "cutout",
        variantLabel: "Secret Hack",
        variantAngle: "Calm insider reveal",
        deliveryStyle: "calm whisper",
        hookScript: "Nobody talks about this.",
        demoScript: "Watch how fast it works.",
      },
    },
    {
      prompt: "Generic Avatar 6 prompt boilerplate",
      spokenScript: "Nobody talks about this. Watch how fast it works.",
    },
  );
  assert.equal(meta.variantLabel, "Secret Hack");
  assert.equal(meta.variantAngle, "Calm insider reveal");
  assert.equal(meta.deliveryStyle, "calm whisper");
  assert.equal(meta.spokenScript, "Nobody talks about this. Watch how fast it works.");
  assert.match(meta.prompt ?? "", /V2 · Secret Hack/);
});

test("Stage 1A.5 Track 3: Workflow session persists multi-variant scripts, deliveryStyle, beatLines, and long scripts", () => {
  const base = createWorkflowSession("user-42");
  const longDemo = "Detailed demo walkthrough narration. ".repeat(60).trim();
  assert.ok(longDemo.length > 1500 && longDemo.length < 3000);
  const parsed = parseWorkflowSession(
    {
      ...base,
      talkingHeadAvatarMode: "cutout",
      talkingHeadDemoScript: longDemo,
      talkingHeadActiveVariantIndex: 1,
      talkingHeadGenerateAllVariants: true,
      talkingHeadScriptVariants: [
        {
          label: "Pain Hook",
          angle: "Fast opener",
          hookScript: "Stop wasting time.",
          deliveryStyle: "urgent, energetic",
          beatLines: ["Stop wasting time.", "Watch this beat two."],
        },
        {
          label: "Secret Hack",
          angle: "Calm insider",
          hookScript: "Here is the shortcut.",
          deliveryStyle: "calm whisper",
          beatLines: ["Here is the shortcut.", "Look at beat two."],
        },
      ],
    },
    "user-42",
  );
  const roundTrip = parseWorkflowSession(JSON.parse(serializeWorkflowSession(parsed)), "user-42");
  assert.equal(roundTrip.talkingHeadDemoScript, longDemo);
  assert.equal(roundTrip.talkingHeadActiveVariantIndex, 1);
  assert.equal(roundTrip.talkingHeadGenerateAllVariants, true);
  assert.equal(roundTrip.talkingHeadScriptVariants?.length, 2);
  assert.equal(roundTrip.talkingHeadScriptVariants?.[1]?.deliveryStyle, "calm whisper");
  assert.deepEqual(roundTrip.talkingHeadScriptVariants?.[1]?.beatLines, [
    "Here is the shortcut.",
    "Look at beat two.",
  ]);
});

test("Stage 1A.5 Track 3: Client deduplicates parallel uploads of a 3-way split demo video and forwards variant metadata", async () => {
  let videoUploadCalls = 0;
  let capturedBody = null;
  const fakeFile = new File([new Uint8Array([1, 2, 3, 4])], "demo.mp4", { type: "video/mp4" });
  const sharedBlobUrl = "blob:http://localhost:3000/split-demo-123";
  const client = createWorkflowGenerationClient({
    getOwnerToken: async () => "token-123",
    assertActive: () => {},
    createIdempotencyKey: () => "55555555-5555-4555-8555-555555555555",
    uploadImage: async () => ({
      url: "https://storage.googleapis.com/bucket/influencer.png",
      assetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    }),
    uploadReference: async () => {
      videoUploadCalls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return {
        url: "https://storage.googleapis.com/bucket/demo.mp4",
        assetId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        duration: 18,
      };
    },
    fetch: async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body ?? "{}"));
      return new Response(
        JSON.stringify({
          ok: true,
          jobId: "job-1",
          jobs: [
            { jobId: "job-1", videoId: "11111111-1111-4111-8111-111111111111" },
            { jobId: "job-2", videoId: "22222222-2222-4222-8222-222222222222" },
          ],
        }),
        { status: 202, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  await client.generate({
    kind: "hook",
    workflow: "talking_head",
    instructions: "Beat 1 hook. Beat 2 middle. Beat 3 finish.",
    settings: { model: "heygen_avatar_6", duration: 10, quantity: 2, resolution: "1080p", aspectRatio: "9:16" },
    creator: {
      name: "creator.png",
      url: "https://storage.googleapis.com/bucket/creator.png",
      assetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    },
    videoReference: null,
    audioReference: null,
    talkingHeadAvatar: {
      mode: "cutout",
      voiceId: "voice_123",
      hookScript: "Beat 1 hook. Beat 2 middle. Beat 3 finish.",
      cutoutLayout: "bottom_right_fixed",
      cutoutOutline: true,
      maxTotalSeconds: 30,
      burnCaptions: true,
      aspectRatio: "9:16",
      variants: [
        {
          id: "v1",
          label: "Pain Hook",
          angle: "Urgent pain opener",
          hookScript: "Stop wasting hours. Watch beat two. Ship today.",
          deliveryStyle: "urgent, fast-paced",
          beatLines: ["Stop wasting hours.", "Watch beat two.", "Ship today."],
        },
        {
          id: "v2",
          label: "Secret Hack",
          angle: "Calm insider reveal",
          hookScript: "Hidden shortcut here. Look at step two. Try it now.",
          deliveryStyle: "calm whisper",
          beatLines: ["Hidden shortcut here.", "Look at step two.", "Try it now."],
        },
      ],
      backgroundMedia: [
        { id: "s1", name: "demo.mp4", url: sharedBlobUrl, kind: "video", file: fakeFile, durationSeconds: 18, trimStartSec: 0, trimEndSec: 6, scriptLine: "Stop wasting hours." },
        { id: "s2", name: "demo.mp4", url: sharedBlobUrl, kind: "video", file: fakeFile, durationSeconds: 18, trimStartSec: 6, trimEndSec: 12, scriptLine: "Watch beat two." },
        { id: "s3", name: "demo.mp4", url: sharedBlobUrl, kind: "video", file: fakeFile, durationSeconds: 18, trimStartSec: 12, trimEndSec: 18, scriptLine: "Ship today." },
      ],
    },
  });

  assert.equal(videoUploadCalls, 1, "3-way split of same local demo video must upload exactly ONCE");
  assert.equal(capturedBody.talkingHeadAvatar.backgroundMedia.length, 3);
  assert.equal(capturedBody.talkingHeadAvatar.variants[0].angle, "Urgent pain opener");
  assert.equal(capturedBody.talkingHeadAvatar.variants[0].deliveryStyle, "urgent, fast-paced");
  assert.deepEqual(capturedBody.talkingHeadAvatar.variants[1].beatLines, [
    "Hidden shortcut here.",
    "Look at step two.",
    "Try it now.",
  ]);
});

test("Stage 1A.5 Track 3: TalkingHeadResultReview shows V1/V2 variant labels and delivery cue when present", () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const element = (type, props = {}) => (typeof type === "function" ? type(props) : { type, props });
  const nodes = (node) =>
    Array.isArray(node)
      ? node.flatMap(nodes)
      : node && typeof node === "object"
        ? [node, ...nodes(node.props?.children)]
        : [];
  const text = (node) =>
    Array.isArray(node)
      ? node.map(text).join(" ")
      : node && typeof node === "object"
        ? text(node.props?.children)
        : typeof node === "string" || typeof node === "number"
          ? String(node)
          : "";
  const load = (p, imports) => {
    const exports = {};
    vm.runInNewContext(
      ts.transpileModule(read(p), {
        fileName: p,
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
      }).outputText,
      { exports, require: (name) => imports[name] },
    );
    return exports;
  };
  const metadata = load("lib/ai-studio/media-results.ts", {
    "../explore/remix-source.ts": { readRemixSource: () => null },
    "../../worker/src/lib/slideshow-generation-batch.ts": { readSlideshowGenerationSlot: () => null },
  });
  const { TalkingHeadResultReview } = load("components/explore/talking-head-result-review.tsx", {
    "react/jsx-runtime": { jsx: element, jsxs: element, Fragment: "fragment" },
    "lucide-react": { ArrowRight: "arrow" },
    "@/components/ui/button": { Button: "button" },
    "@/components/generation/ai-studio-copy-button": { AiStudioCopyButton: "copy" },
    "@/lib/ai-studio/media-results": metadata,
    "./hook-workflow-media-controls": { WorkflowMediaPlayer: "player", formatMediaSeconds: (v) => `${v}s` },
    "./workflow-preview-canvas": { WorkflowPreviewCanvas: "legacy-canvas" },
    "./talking-head-result-review.module.css": { default: new Proxy({}, { get: (_, k) => k }) },
  });

  const v1 = {
    id: "a1",
    collection: "video",
    status: "ready",
    sourceType: "generated_video",
    title: "V1",
    url: "https://owned.invalid/a1.mp4",
    durationSeconds: 18,
    width: 1080,
    height: 1920,
    ratio: "9:16",
    metadata: {
      model: "heygen_avatar_6",
      talkingHeadAvatarMode: "cutout",
      variantLabel: "Pain Hook",
      variantAngle: "Urgent opener",
      deliveryStyle: "urgent, fast-paced",
    },
  };
  const v2 = { ...v1, id: "a2", url: "https://owned.invalid/a2.mp4", metadata: { ...v1.metadata, variantLabel: "Secret Hack" } };
  const tree = TalkingHeadResultReview({
    generation: { results: [v1, v2], selected: v1, busy: false, error: null, message: "", refreshStatus: () => {}, selectResult: () => {}, onGenerate: () => {} },
    onContinue: () => {},
    onSchedule: () => {},
  });
  const labels = nodes(tree)
    .filter((n) => n.type === "button")
    .map((n) => text(n).replace(/\s+/g, " ").trim());
  assert.ok(labels.includes("V1 · Pain Hook"), `Expected V1 · Pain Hook in ${JSON.stringify(labels)}`);
  assert.ok(labels.includes("V2 · Secret Hack"), `Expected V2 · Secret Hack in ${JSON.stringify(labels)}`);
  assert.match(text(tree), /Pain Hook · Urgent opener · Delivery: urgent, fast-paced/);
});

test("Stage 1A.5 Wiring Contracts: UI safeguards, server Cutout 30s cap, and Hook DB fallbacks are wired", () => {
  const composer = readFileSync(new URL("../components/explore/talking-head-auto-composer.tsx", import.meta.url), "utf8");
  assert.match(composer, /data-duplicate-batch-warning/);
  assert.match(composer, /Write 3 distinct scripts/);
  assert.match(composer, /data-talking-head-variant-warning/);
  assert.match(composer, /data-model-demo-warning/);
  assert.match(composer, /trimDrafts/);

  const videoApi = readFileSync(new URL("../lib/ai-studio/video-generation-api.ts", import.meta.url), "utf8");
  assert.match(videoApi, /TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS/);
  assert.match(videoApi, /referenceScenePrompt/);
  assert.match(videoApi, /variantLabel: variant\.label/);
  assert.match(videoApi, /variant\.beatLines/);

  const scriptApi = readFileSync(new URL("../lib/explore/talking-head-script-api.ts", import.meta.url), "utf8");
  assert.match(scriptApi, /resolveReferenceScriptContext/);
  assert.match(scriptApi, /parseReferenceCutMarkers/);
  assert.match(scriptApi, /deliveryStyle:\s*\{\s*type:\s*"string"\s*\}/);

  const refStore = readFileSync(new URL("../lib/explore/reference-text-store.ts", import.meta.url), "utf8");
  assert.match(refStore, /export async function getUnifiedReferenceText/);
  const hookFrame = readFileSync(new URL("../lib/explore/hook-source-frame.ts", import.meta.url), "utf8");
  assert.match(hookFrame, /unifiedDb\?: boolean/);
  assert.match(hookFrame, /getUnifiedExploreReferenceById/);
});
