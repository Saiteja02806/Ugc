import assert from "node:assert/strict";
import { getVideoModelCreditsPerSecond, calculateVideoGenerationCreditCost } from "../billing/generation-credit-policy.ts";
import { registerHooks } from "node:module";
import { mock, test } from "node:test";
import pairedCatalog from "../../worker/src/lib/explore-paired-reference-catalog.json" with { type: "json" };
import { hookKeyframeGenerationInputKey } from "../../worker/src/lib/hook-keyframe-generation-contract.ts";

registerHooks({ resolve(specifier, context, next) { return next(specifier === "next/server" ? "next/server.js" : specifier, context); } });
const local = file => new URL(file, import.meta.url);
const jobs = [], reservations = [], releases = [], saved = new Map();
const automaticTextPlans = [];
let automaticTextPlanError;
mock.module(local("../explore/automatic-hook-text-plan.ts"), { namedExports: { prepareAutomaticHookText: async input => {
  automaticTextPlans.push(input); if (automaticTextPlanError) throw automaticTextPlanError;
  return { version: 1, requestKey: "11111111-1111-4111-8111-111111111111", source: { referenceId: input.referenceId }, model: "test-model" };
} } });
let authFails = false, queueFails = false, fixtureAudioDuration = 5;
let galleryError;
let galleryDuration = 6.25;
const galleryReads = [];
const startingFrameReads = [];
let startingFrameError;
let startingFrameWorkflow = "hook";
let startingFrameSourceDuration = 73 / 30;
let startingFrameReferenceId = "hook-fixture", videoActorEmail = null;
let startingFrameOutput = { width: 720, height: 1280, ratio: "9:16" };
mock.module(local("../explore/hook-keyframe-result.ts"), { namedExports: {
  resolveApprovedHookStartingFrame: async value => {
    startingFrameReads.push(value);
    if (startingFrameError) throw startingFrameError;
    return { imageUrl: "https://owned-media.example.test/approved-start.png", assetId: value.assetId, imageJobId: value.imageJobId,
      referenceId: startingFrameReferenceId, workflow: startingFrameWorkflow, exploreFormat: startingFrameWorkflow === "wall_text" ? "wall_text" : "hook", sourceSha256: "a".repeat(64), startingFrameIndex: 0, sourceDurationSeconds: startingFrameSourceDuration, receipt: startingFrameReceipt, output: startingFrameOutput };
  },
} });
const mockUnifiedDbRefs = new Map();
mock.module(local("../explore/unified-references-db.ts"), {
  namedExports: {
    getUnifiedExploreReferenceById: async (id) => mockUnifiedDbRefs.get(id) ?? null,
    listUnifiedExploreReferenceRows: async () => [...mockUnifiedDbRefs.values()],
  },
});
mock.module(local("../explore/generation-video-reference.ts"), { namedExports: { resolveGalleryGenerationVideo: async (id, format, _max, onSha) => {
  galleryReads.push({ id, format });
  if (galleryError) throw galleryError;
  if (typeof onSha === "function") onSha("f".repeat(64));
  return { url: "https://owned-media.example.test/gallery.mp4", durationSeconds: galleryDuration };
} } });
class FirebaseAuthRequestError extends Error { status = 401; }
class BillingAccessError extends Error { status = 402; }
mock.method(globalThis, "fetch", async () => assert.fail("No network calls are allowed"));
mock.module(local("../queues/job-queue.ts"), { namedExports: { getMissingJobQueueEnvVars: () => [] } });
mock.module(local("./server-access.ts"), { namedExports: { requireAIStudioProUser: async () => { if (authFails) throw new FirebaseAuthRequestError("Sign in required"); return { uid: "video-owner", email: videoActorEmail, emailVerified: true }; } } });
mock.module(local("../firebase/server-auth.ts"), { namedExports: { FirebaseAuthRequestError } });
mock.module(local("../explore/hook-video-library.ts"), { namedExports: { isExploreHookVideoId: id => id === "hook-fixture" || pairedCatalog.items.some(item => item.format === "hook" && item.id === id) } });
mock.module(local("../explore/wall-text-video-library.ts"), { namedExports: { isExploreWallTextVideoId: id => id === "wall-fixture" || pairedCatalog.items.some(item => item.format === "wall_text" && item.id === id) } });
let statusJob = null;
let wallTextAutoFrame = {
  workflow: "wall_text",
  referenceId: "wall-fixture",
  sourceSha256: "d".repeat(64),
  index: 0,
  timeSeconds: 0,
  width: 720,
  height: 1280,
  sha256: "e".repeat(64),
  imageUrl: "https://owned-media.example.test/wall-frame.png",
  storageKey: "explore/wall-text/wall-frame.png",
};
mock.module(local("../explore/wall-text-auto-source.ts"), { namedExports: {
  resolveWallTextAutoSourceFrame: async () => wallTextAutoFrame,
} });
mock.module(local("../jobs/background-jobs.ts"), { namedExports: { getBackgroundJobById: async id => (statusJob && statusJob.id === id ? statusJob : null), getMissingBackgroundJobStorageEnvVars: () => [] } });
mock.module(local("../jobs/background-job-service.ts"), { namedExports: { createAndDispatchBackgroundJob: async input => {
  if (queueFails) throw new BillingAccessError("Queue unavailable");
  if (!saved.has(input.idempotencyKey)) { saved.set(input.idempotencyKey, { ...input, id: crypto.randomUUID() }); jobs.push(input); }
  return saved.get(input.idempotencyKey);
} } });
mock.module(local("../storage/storage.ts"), { namedExports: { isTrustedStorageUrl: url => new URL(url).hostname === "owned-media.example.test" } });
mock.module(local("../media/media-reference.ts"), { namedExports: {
  canonicalMediaReference: async (value, owner) => { assert.equal(owner, "video-owner"); return value; },
  isTrustedMediaReferenceUrl: url => new URL(url).hostname === "owned-media.example.test",
} });
const videoAssetId = "00000000-0000-4000-8000-000000000001";
const audioAssetId = "00000000-0000-4000-8000-000000000002";
const startingFrameAssetId = "00000000-0000-4000-8000-000000000003";
const startingFrameJobId = "00000000-0000-4000-8000-000000000004";
const startingFrameReceipt = {
  version: 1, purpose: "hook_starting_frame", ownerId: "video-owner", draftId: "00000000-0000-4000-8000-000000000005",
  referenceId: "hook-fixture", sourceSha256: "a".repeat(64),
  sourceFrame: { index: 0, timeSeconds: 0, width: 720, height: 1280, sha256: "b".repeat(64) },
  personImageAssetIds: ["00000000-0000-4000-8000-000000000006"], instructions: "Keep the scene.", promptVersion: 1,
  promptSha256: "c".repeat(64),
};
startingFrameReceipt.inputKey = hookKeyframeGenerationInputKey(startingFrameReceipt);

let referenceOwner = "video-owner";
let uploadedFrameAsset;
let imageReferenceOwner = "video-owner", imageReferenceReady = true, imageReferenceCollection = "image";
const imageReferenceIds = new Map();
let uploadedDuration = 2.8;
mock.module(local("../media/media-storage.ts"), { namedExports: { getMediaAssetsForOwnerByUrls: async ({ urls, userId }) => { assert.equal(userId, "video-owner"); return urls.map(url => {
  if (!imageReferenceIds.has(url)) imageReferenceIds.set(url, crypto.randomUUID());
  return { id: imageReferenceIds.get(url), url, user_id: imageReferenceOwner, collection: imageReferenceCollection, mime_type: "image/png", status: imageReferenceReady ? "ready" : "processing", deleted_at: null, file_size_bytes: 1000 };
}); }, getMediaAssetForOwner: async ({ assetId, userId }) => {
  assert.equal(userId, "video-owner");
  if (assetId === startingFrameAssetId && uploadedFrameAsset) return uploadedFrameAsset;
  if (assetId === audioAssetId) return { id: assetId, user_id: referenceOwner, deleted_at: null, status: "ready", collection: "audio", mime_type: "audio/mpeg", file_size_bytes: 1000, duration_seconds: fixtureAudioDuration, url: "https://owned-media.example.test/reference.mp3" };
  return { id: assetId, user_id: referenceOwner, deleted_at: null, status: "ready", collection: "video", mime_type: "video/mp4", file_size_bytes: 1000, duration_seconds: uploadedDuration, url: "https://owned-media.example.test/reference.mp4" };
} } });
mock.module(local("../billing/subscription-db.ts"), { namedExports: { BillingAccessError, deliverBillingUsageForJob: async () => {},
  getGenerationCreditCost: (kind, duration, model) => { assert.equal(kind, "video"); assert.ok(model, "Admission must supply the selected model to billing"); return calculateVideoGenerationCreditCost(duration, getVideoModelCreditsPerSecond(model)); },
  reserveBillingCredits: async input => { reservations.push(input); }, releaseBillingCredits: async input => { releases.push(input); },
} });
const { handleAIStudioVideoGeneration, handleAIStudioVideoStatus } = await import("./video-generation-api.ts");
const image = "https://owned-media.example.test/reference.png", video = "https://owned-media.example.test/reference.mp4";
const prompt = 'A creator says: “Try this today.” Warm lighting and natural delivery.';
function post(body, key) { return new Request("https://www.getugcpilot.com/api/ai-studio/videos/generate", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify({ model: "google_omni", prompt, ...body }) }); }

const frameBody = { model: "seedance_2_5", exploreFormat: "hook", referenceId: "hook-fixture",
  startingFrameAssetId, startingFrameJobId, prompt: "Look toward the lens, raise the eyebrows and hold a small smile.", durationSeconds: 8, resolution: "720p" };

test("Hook 53 complete reviewed prompt reaches both API admission paths on Omni and Kling 3", async () => {
  const { hookKeyframeMotionCatalog, getHookKeyframeMotionReviewDraft, hookMotionPlanDirections } = await import("../explore/hook-keyframe-motion.ts");
  const id = "explore-paired-hook-f216fd8e9397a7747a445ab7";
  const source = hookKeyframeMotionCatalog[id];
  const directions = hookMotionPlanDirections(getHookKeyframeMotionReviewDraft(id, source.sourceSha256, 0).candidatePlan);
  const previous = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  const priorReceipt = { version: startingFrameReceipt.version, promptVersion: startingFrameReceipt.promptVersion };
  startingFrameReceipt.version = 5;
  startingFrameReceipt.promptVersion = 7;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  try {
    for (const {model, withPhotos} of [{model: "google_omni", withPhotos: false}, {model: "kling_3_0", withPhotos: false}, {model: "kling_4_0", withPhotos: true}]) for (const atomic of [false, true]) {
      let frozen;
      const response = await handleAIStudioVideoGeneration(post({ ...frameBody, prompt: directions, model, durationSeconds: 4,
        ...(withPhotos ? { referenceImageUrls: [1, 2].map(n => `https://owned-media.example.test/face-${n}.png`), imageReferencePurpose: "person" } : {}),
      }, crypto.randomUUID()), atomic ? {
        startBatch: async batch => { frozen = batch.inputs[0]; return Response.json({ok:true}, {status:202}); },
      } : undefined);
      assert.equal(response.status, 202, await response.clone().text());
      frozen ??= jobs.at(-1).input;
      assert.match(frozen.hookIdea, /brief tooth-showing smile soften/u);
      assert.match(frozen.hookIdea, /mouth corners relax and the lips remain slightly parted/u);
      assert.match(frozen.hookIdea, /screen-left index finger stays beside the lower lip/u);
      assert.match(frozen.hookIdea, /FINAL HOLD/u);
      if (withPhotos) {
        assert.match(frozen.hookIdea, /Image 2=main face proportions; Image 3=same-person support/u);
        assert.equal(frozen.referenceImageUrls.length, 2);
      }
      assert.ok(frozen.hookIdea.length <= 2000);
    }
  } finally {
    Object.assign(startingFrameReceipt, priorReceipt);
    if (previous === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
    else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = previous;
  }
});

test("ordinary video routes reject foreign image references before either credit admission path", async () => {
  const before = reservations.length, prior = imageReferenceOwner;
  const flags = ["NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE", "NEXT_PUBLIC_ENABLE_OPENROUTER_WAN"], savedFlags = flags.map(flag => process.env[flag]);
  flags.forEach(flag => { process.env[flag] = "true"; });
  imageReferenceOwner = "another-owner";
  try {
    for (const model of ["google_omni", "seedance_2_5", "wan_3_0", "kling_3_0", "kling_4_0"]) for (const atomic of [false, true]) {
      const response = await handleAIStudioVideoGeneration(post({ model, referenceImageUrls: [image], durationSeconds: 4, generateAudio: false }, crypto.randomUUID()), atomic ? {
        startBatch: async () => assert.fail("Foreign photo reached atomic credit admission"),
      } : undefined);
      assert.equal(response.status, 400, `${model}: ${await response.clone().text()}`);
    }
    assert.equal(reservations.length, before);
  } finally { imageReferenceOwner = prior; flags.forEach((flag, index) => { if (savedFlags[index] === undefined) delete process.env[flag]; else process.env[flag] = savedFlags[index]; }); }
});

test("longest reviewed Hook source prompts retain actions through complete photo/video API admission", async () => {
  const { getReferenceVideoPrompt } = await import("../explore/reference-video-prompts.ts");
  const { getHookReferenceGalleryItems } = await import("../../worker/src/lib/explore-hook-reference-release.ts");
  for (const title of ["Hook 05", "Hook 90"]) {
    const source = getHookReferenceGalleryItems().find(row => row.title === title);
    const referencePrompt = getReferenceVideoPrompt(source.id, `https://owned-media.example.test/${source.videoSha256}.mp4`);
    for (const generateAudio of [false, true]) {
      let frozen;
      const response = await handleAIStudioVideoGeneration(post({ model: "google_omni", exploreFormat: "hook", referenceId: "hook-fixture", useGalleryVideoReference: true,
        referenceImageUrls: [1,2,3].map(n => `https://owned-media.example.test/budget-face-${n}.png`), imageReferencePurpose: "person", generateAudio, durationSeconds: 4,
        prompt: `Reference instructions:\n${referencePrompt}\n\nYour instructions:\n`,
      }, crypto.randomUUID()), { startBatch: async batch => { frozen = batch.inputs[0]; return Response.json({ok:true}, {status:202}); } });
      assert.equal(response.status, 202, await response.clone().text());
      assert.ok(frozen.hookIdea.includes(referencePrompt.slice(referencePrompt.indexOf("\n\n") + 2)));
      assert.ok(frozen.hookIdea.length <= 2000);
      assert.equal(frozen.referenceImageUrls.length, 3);
      assert.equal(frozen.generateAudio, generateAudio);
    }
  }
});

test("Kling 4 preserves the complete 10000-character prompt in both admission paths and rejects excess before billing", async () => {
  const suffix = "Preserve the final camera movement.";
  const prompt = "x".repeat(10_000 - suffix.length) + suffix;
  const body = { model: "kling_4_0", prompt, durationSeconds: 3, resolution: "720p", referenceImageUrls: [image] };
  for (const atomic of [false, true]) {
    let frozen;
    const accepted = await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), atomic ? { startBatch: async batch => {
      frozen = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 });
    } } : undefined);
    assert.equal(accepted.status, 202, await accepted.clone().text());
    const input = frozen ?? jobs.at(-1).input;
    assert.equal(input.hookIdea.length, 10_000);
    assert.equal(input.hookIdea, prompt);
    assert.equal(input.provider, "reapi");
    const before = reservations.length;
    const rejected = await handleAIStudioVideoGeneration(post({ ...body, prompt: `${prompt}x` }, crypto.randomUUID()), atomic ? {
      startBatch: async () => assert.fail("Over-budget prompt reached admission"),
    } : undefined);
    assert.equal(rejected.status, 400); assert.equal(reservations.length, before);
  }
});

test("private creator animation requires the pilot email and an owned approved frame in both billing paths", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  startingFrameReferenceId = "creator-account-1-01";
  try {
    const body = { ...frameBody, model: "google_omni", referenceId: startingFrameReferenceId };
    const before = reservations.length;
    for (const atomic of [false, true]) {
      videoActorEmail = "other@example.com";
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), atomic ? { startBatch: async () => assert.fail("Wrong account reached billing") } : undefined)).status, 404);
    }
    assert.equal(reservations.length, before);
    videoActorEmail = "vtu19403@veltech.edu.in";
    assert.equal((await handleAIStudioVideoGeneration(post({ ...body, referenceUrl: "blob:browser-local-private-video" }, crypto.randomUUID()))).status, 400);
    assert.equal((await handleAIStudioVideoGeneration(post({ ...body, startingFrameAssetId: undefined, startingFrameJobId: undefined }, crypto.randomUUID()))).status, 400);
    for (const atomic of [false, true]) {
      let frozen;
      const response = await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), atomic ? { startBatch: async batch => { frozen = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 }); } } : undefined);
      assert.equal(response.status, 202, await response.clone().text());
      frozen ??= jobs.at(-1).input;
      assert.equal(frozen.referenceId, startingFrameReferenceId); assert.equal(frozen.referenceType, "hook");
      assert.equal(frozen.referenceUrl, null); assert.equal(frozen.startingFrameAssetId, startingFrameAssetId);
    }
  } finally {
    startingFrameReferenceId = "hook-fixture"; videoActorEmail = null;
    if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior;
  }
});

test("Kling 4.0 admits the five starting-frame identity photos its picker offers", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  const photos = Array.from({ length: 5 }, (_, index) => `https://owned-media.example.test/kling-face-${index}.png`);
  try {
    let frozen;
    const response = await handleAIStudioVideoGeneration(post({ ...frameBody, model: "kling_4_0",
      referenceImageUrls: photos, imageReferencePurpose: "person" }, crypto.randomUUID()), {
      startBatch: async batch => { frozen = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 }); },
    });
    assert.equal(response.status, 202, await response.text());
    assert.equal(frozen.referenceImageUrls.length, 5);
  } finally { if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior; }
});

test("Kling 3.0 rejects the composed prompt over 2,500 characters before credits", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  try {
    const before = reservations.length;
    const response = await handleAIStudioVideoGeneration(post({ ...frameBody, model: "kling_3_0",
      prompt: "x".repeat(2_400), durationSeconds: 8 }, crypto.randomUUID()), {
      startBatch: async () => assert.fail("Over-limit Kling 3.0 prompt reached billing"),
    });
    assert.equal(response.status, 400, await response.text());
    assert.equal(reservations.length, before);
  } finally { if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior; }
});

test("Kling 4.0 admits a 20-second starting-frame timeline above the old 15-second cap", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  const priorVersion = startingFrameReceipt.version, priorPromptVersion = startingFrameReceipt.promptVersion, priorDuration = startingFrameSourceDuration;
  startingFrameReceipt.version = 5; startingFrameReceipt.promptVersion = 7; startingFrameSourceDuration = 8;
  try {
    let frozen;
    const response = await handleAIStudioVideoGeneration(post({ ...frameBody, model: "kling_4_0", durationSeconds: 20,
      prompt: "OPENING: PHASE [0–1]: Hold the pose and keep the same expression." }, crypto.randomUUID()), {
      startBatch: async batch => { frozen = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 }); },
    });
    assert.equal(response.status, 202, await response.text());
    assert.equal(frozen.durationSeconds, 20);
    assert.equal(frozen.hookSourceTimeline.generatedDurationSeconds, 20);
    assert.equal(frozen.hookSourceTimeline.actionDurationSeconds, 8);
    assert.equal(frozen.hookSourceTimeline.trimEndMs, 8000);
    assert.match(frozen.hookIdea, /frame 0 for 20s/);
    assert.match(frozen.hookIdea, /FINAL HOLD 8–20s/);
  } finally {
    startingFrameReceipt.version = priorVersion; startingFrameReceipt.promptVersion = priorPromptVersion; startingFrameSourceDuration = priorDuration;
    if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior;
  }
});

test("Omni admits one starting image on ReAPI and rejects extra face photos before credits", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  const photos = [image, "https://owned-media.example.test/support.png"];
  try {
    const before = reservations.length;
    for (const atomic of [false, true]) {
      const rejected = await handleAIStudioVideoGeneration(post({ ...frameBody, model: "google_omni", durationSeconds: 4,
        referenceImageUrls: photos, imageReferencePurpose: "person" }, crypto.randomUUID()), atomic ? {
        startBatch: async () => assert.fail("Face photos reached ReAPI billing"),
      } : undefined);
      assert.equal(rejected.status, 400);
      let frozen;
      const response = await handleAIStudioVideoGeneration(post({ ...frameBody, model: "google_omni", durationSeconds: 4 }, crypto.randomUUID()), atomic ? {
        startBatch: async batch => { frozen = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 }); },
      } : undefined);
      assert.equal(response.status, 202, await response.text());
      const input = atomic ? frozen : jobs.at(-1).input;
      assert.equal(input.startingFrameAssetId, startingFrameAssetId); assert.equal(input.startingFrameJobId, startingFrameJobId);
      assert.equal(input.startingFrameImageUrl, "https://owned-media.example.test/approved-start.png");
      assert.deepEqual(input.referenceImageUrls, []);
      assert.equal(input.personReference, undefined);
      assert.equal(input.avatarImageUrl, null); assert.equal(input.provider, "reapi"); assert.equal(input.durationSeconds, 4);
      assert.match(input.hookIdea, /frame 0 for 4s/); assert.equal(input.referenceVideoUrl, null);
    }
    assert.ok(reservations.length >= before);
  } finally { if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior; }
});

test("saved influencer photos cannot be added to an Omni starting frame, even when ready and owned", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  const body = { ...frameBody, model: "google_omni", referenceImageUrls: [image], imageReferencePurpose: "person" };
  try {
    imageReferenceCollection = "influencer";
    const beforeOwned = reservations.length;
    for (const atomic of [false, true]) {
      const response = await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), atomic ? {
        startBatch: async () => assert.fail("Owned face photo reached billing"),
      } : undefined);
      assert.equal(response.status, 400, await response.text());
    }
    assert.equal(reservations.length, beforeOwned);
    const before = reservations.length;
    for (const atomic of [false, true]) {
      imageReferenceOwner = "another-owner";
      const response = await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), atomic ? {
        startBatch: async () => assert.fail("Foreign influencer reached credit admission"),
      } : undefined);
      assert.equal(response.status, 400);
    }
    imageReferenceOwner = "video-owner"; imageReferenceReady = false;
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 400);
    assert.equal(reservations.length, before);
  } finally {
    imageReferenceCollection = "image"; imageReferenceOwner = "video-owner"; imageReferenceReady = true;
    if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior;
  }
});

test("starting-frame faces cannot be silently dropped, exceed the cap or bypass ownership before credits", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  const before = reservations.length;
  const body = { ...frameBody, model: "google_omni", referenceImageUrls: [image], imageReferencePurpose: "person" };
  try {
    for (const patch of [
      { imageReferencePurpose: undefined }, { imageReferencePurpose: "general" },
      { referenceImageUrls: [image, image] }, { referenceImageUrls: ["https://owned-media.example.test/approved-start.png"] },
      { referenceImageUrls: Array.from({ length: 6 }, (_, index) => `https://owned-media.example.test/face-${index}.png`) },
    ]) {
      const response = await handleAIStudioVideoGeneration(post({ ...body, ...patch }, crypto.randomUUID()), {
        startBatch: async () => assert.fail("Invalid face inputs reached billing"),
      });
      assert.equal(response.status, 400, JSON.stringify(patch));
    }
    imageReferenceOwner = "someone-else";
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 400);
    imageReferenceOwner = "video-owner"; imageReferenceReady = false;
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 400);
    assert.equal(reservations.length, before);
  } finally {
    imageReferenceOwner = "video-owner"; imageReferenceReady = true;
    if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior;
  }
});

test("WAN accepts three-second starting animation while Omni uses four and Seedance still requires four", async () => {
  const keys = ["ENABLE_HOOK_STARTING_FRAME_PREPARATION", "NEXT_PUBLIC_ENABLE_OPENROUTER_WAN"];
  const prior = keys.map(key => process.env[key]); keys.forEach(key => { process.env[key] = "true"; });
  try {
    for (const workflow of ["hook", "wall_text"]) {
      startingFrameWorkflow = workflow;
      let input;
      const response = await handleAIStudioVideoGeneration(post({ ...frameBody, model: "wan_3_0", exploreFormat: workflow, durationSeconds: 3 }, crypto.randomUUID()), {
        startBatch: async batch => { assert.equal(batch.amountPerVideo, 6); input = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 }); },
      });
      assert.equal(response.status, 202, await response.text()); assert.equal(input.durationSeconds, 3); assert.match(input.hookIdea, workflow === "hook" ? /frame 0 for 3s/ : /3-second video/);
      const omni = await handleAIStudioVideoGeneration(post({ ...frameBody, model: "google_omni", exploreFormat: workflow, durationSeconds: 4 }, crypto.randomUUID()), {
        startBatch: async batch => { input = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 }); },
      });
      assert.equal(omni.status, 202, await omni.text()); assert.equal(input.durationSeconds, 4); assert.equal(input.provider, "reapi");
    }
    assert.equal((await handleAIStudioVideoGeneration(post({ ...frameBody, model: "google_omni", durationSeconds: 3 }, crypto.randomUUID()))).status, 400);
    startingFrameWorkflow = "hook";
    assert.equal((await handleAIStudioVideoGeneration(post({ ...frameBody, durationSeconds: 3 }, crypto.randomUUID()))).status, 400);
  } finally { startingFrameWorkflow = "hook"; keys.forEach((key, index) => { if (prior[index] === undefined) delete process.env[key]; else process.env[key] = prior[index]; }); }
});

test("Talking Head scripts and Wall background instructions reach owned-frame animation through both admission paths", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  try {
    for (const workflow of ["talking_head", "wall_text"]) {
      startingFrameWorkflow = workflow;
      const exploreFormat = workflow === "wall_text" ? "wall_text" : "hook";
      const body = { ...frameBody, model: "google_omni", exploreFormat, quantity: 2, generateAudio: workflow === "talking_head", prompt: workflow === "talking_head" ? 'Reference instructions: Natural delivery. Your instructions: Say "My own message."' : "A gentle camera movement. Keep overlay text editable." };
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 202);
      let atomic;
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async batch => { atomic = batch.inputs; return Response.json({ ok: true }, { status: 202 }); } })).status, 202);
      for (const input of [...jobs.slice(-2).map(job => job.input), ...atomic]) {
        assert.equal(input.referenceType, exploreFormat);
        assert.equal(input.startingFrameAssetId, startingFrameAssetId);
        assert.equal(input.referenceVideoUrl, null);
        assert.ok(input.hookIdea.includes(body.prompt));
        assert.match(input.hookIdea, workflow === "talking_head" ? /Lip-sync the requested dialogue/ : /Overlay text is added separately/);
      }
    }
  } finally {
    startingFrameWorkflow = "hook";
    if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior;
  }
});

test("longer Talking Head generation accepts the offered Kling 4 and FLUX 3 durations and refuses scripts that exceed them", async () => {
  const { getTalkingHeadSceneDirections } = await import("../explore/talking-head-scene-directions.ts");
  const sourceId = "talking-room-explainer-full";
  const { default: manifest } = await import("../explore/talking-head-source-manifest.json", { with: { type: "json" } });
  const source = manifest.items.find(item => item.id === sourceId);
  const prompt = getTalkingHeadSceneDirections(sourceId, source.sourceSha256);
  assert.ok(prompt);
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true"; startingFrameWorkflow = "talking_head";
  try {
    for (const [model, maximum] of [["kling_4_0", 30], ["flux_3", 20]]) {
      const script = Array.from({ length: 40 }, (_, index) => `word${index + 1}`).join(" ");
      const body = { ...frameBody, model, workflow: "talking_head", prompt, generateAudio: true, talkingHeadScript: script, talkingHeadScriptReviewed: true };
      for (const durationSeconds of [16, maximum]) {
        let frozen;
        const response = await handleAIStudioVideoGeneration(post({ ...body, durationSeconds }, crypto.randomUUID()), {
          startBatch: async batch => { [frozen] = batch.inputs; return Response.json({ ok: true }, { status: 202 }); },
        });
        assert.equal(response.status, 202, await response.text());
        assert.equal(frozen.durationSeconds, durationSeconds);
        assert.equal(frozen.hookIdea.split(script).length - 1, 1);
        assert.match(frozen.hookIdea, /Raise the screen-right index beside the face/u);
        assert.match(frozen.hookIdea, /broad smile soften to slightly parted lips/u);
        assert.doesNotMatch(frozen.hookIdea, /Speak this line out loud:|you're going to nursing/u);
        assert.equal(frozen.startingFrameAssetId, startingFrameAssetId);
      }
      assert.equal((await handleAIStudioVideoGeneration(post({ ...body, durationSeconds: maximum + 1 }, crypto.randomUUID()))).status, 400);
      const tooLong = await handleAIStudioVideoGeneration(post({ ...body, durationSeconds: maximum, talkingHeadScript: "too long ".repeat(75) }, crypto.randomUUID()));
      assert.equal(tooLong.status, 400); assert.match((await tooLong.json()).error, /longer supported duration or shorten/u);
    }
  } finally {
    startingFrameWorkflow = "hook";
    if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior;
  }
});

test("Create freezes the capped story's reviewed business script, duration and approved frame together", async () => {
  const { getTalkingHeadSceneDirections } = await import("../explore/talking-head-scene-directions.ts");
  const { default: manifest } = await import("../explore/talking-head-source-manifest.json", { with: { type: "json" } });
  const source = manifest.items.find(item => item.id === "talking-mug-story");
  const prompt = getTalkingHeadSceneDirections(source.id, source.sourceSha256);
  const script = "I put off speaking practice because I did not know where to begin. Then I tried a short conversation instead of planning a whole lesson. Start with one question you could ask someone today, and practice answering it aloud. ".repeat(2).trim();
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  const previousWorkflow = startingFrameWorkflow, previousReference = startingFrameReferenceId;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  startingFrameWorkflow = "talking_head";
  startingFrameReferenceId = source.id;
  try {
    let frozen;
    const response = await handleAIStudioVideoGeneration(post({ ...frameBody, referenceId: source.id, model: "kling_4_0", workflow: "talking_head", durationSeconds: 30, generateAudio: true, prompt, talkingHeadScript: script, talkingHeadScriptReviewed: true }, crypto.randomUUID()), {
      startBatch: async batch => { [frozen] = batch.inputs; return Response.json({ ok: true }, { status: 202 }); },
    });
    assert.equal(response.status, 202, await response.clone().text());
    assert.equal(frozen.durationSeconds, 30);
    assert.equal(frozen.startingFrameAssetId, startingFrameAssetId);
    assert.equal(frozen.hookIdea.split(script).length - 1, 1);
    assert.match(frozen.hookIdea, /both hands still on the cup/u);
    assert.doesNotMatch(frozen.hookIdea, /I didn't procrastinate for exams/u);
  } finally {
    startingFrameWorkflow = previousWorkflow;
    startingFrameReferenceId = previousReference;
    if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior;
  }
});

test("approved starting-frame requests freeze owned provenance and self-contained prompts in both billing admission paths", async () => {
  const prior = [process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION, process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE];
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
  try {
    for (const generateAudio of [undefined, false, true]) {
      const body = { ...frameBody, ...(generateAudio === undefined ? {} : { generateAudio }), quantity: 2 };
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 202);
      assert.equal(reservations.at(-1).amount, 24);
      let atomic;
      await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async batch => {
        assert.equal(batch.amountPerVideo, 24); atomic = batch.inputs; return Response.json({ ok: true }, { status: 202 });
      } });
      assert.equal(atomic.length, 2);
      for (const input of [...jobs.slice(-2).map(job => job.input), ...atomic]) {
        assert.equal(input.startingFrameImageUrl, "https://owned-media.example.test/approved-start.png");
        assert.equal(input.startingFrameAssetId, startingFrameAssetId);
        assert.equal(input.startingFrameJobId, startingFrameJobId);
        assert.deepEqual(input.startingFrameReceipt, startingFrameReceipt);
        assert.equal(input.provider, "reapi"); assert.equal(input.durationSeconds, 8);
        assert.equal(input.generateAudio, generateAudio === true); assert.equal(input.generationIntent, "animate_starting_frame");
        assert.deepEqual(input.referenceImageUrls, []); assert.deepEqual(input.referenceAudioUrls, []);
        assert.equal(input.referenceVideoUrl, null); assert.equal(input.referenceVideoMode, undefined); assert.equal(input.personReference, undefined);
        assert.equal(input.hookIdea.match(/Animate the approved image/g).length, 1);
        assert.match(input.hookIdea, /frame 0 for 8s/); assert.ok(input.hookIdea.includes(frameBody.prompt));
        assert.doesNotMatch(input.hookIdea, /@Video|@Image|EDIT THE EXISTING VIDEO|NEW PERFORMANCE|replace the performer's facial identity/);
      }
    }
    assert.ok(startingFrameReads.every(value => value.ownerId === "video-owner"));
  } finally {
    for (const [index, key] of ["ENABLE_HOOK_STARTING_FRAME_PREPARATION", "NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE"].entries()) {
      if (prior[index] === undefined) delete process.env[key]; else process.env[key] = prior[index];
    }
  }
});

test("each supported animation model freezes the same verified starting frame and its explicit provider before billing", async () => {
  const keys = ["ENABLE_HOOK_STARTING_FRAME_PREPARATION", "NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE", "NEXT_PUBLIC_ENABLE_OPENROUTER_WAN"];
  const prior = keys.map(key => process.env[key]); keys.forEach(key => { process.env[key] = "true"; });
  try {
    for (const model of ["google_omni", "seedance_2_5", "wan_3_0"]) for (const atomic of [false, true]) {
      let inputs;
      const response = await handleAIStudioVideoGeneration(post({ ...frameBody, model }, crypto.randomUUID()), atomic ? {
        startBatch: async batch => { inputs = batch.inputs; return Response.json({ ok: true }, { status: 202 }); },
      } : undefined);
      assert.equal(response.status, 202);
      const input = atomic ? inputs[0] : jobs.at(-1).input;
      assert.equal(input.model, model); assert.equal(input.provider, "reapi");
      assert.equal(input.startingFrameAssetId, startingFrameAssetId); assert.deepEqual(input.startingFrameReceipt, startingFrameReceipt);
      assert.deepEqual(input.referenceImageUrls, []); assert.equal(input.referenceVideoUrl, null);
      assert.equal(input.generateAudio, false); assert.equal(input.generationIntent, "animate_starting_frame");
    }
  } finally { keys.forEach((key, index) => { if (prior[index] === undefined) delete process.env[key]; else process.env[key] = prior[index]; }); }
});

test("owned uploads become literal first frames across all three Explore workflows and both admission paths", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  const asset = { id: startingFrameAssetId, user_id: "video-owner", collection: "image", source_type: "upload",
    project_id: "explore-starting-frame", mime_type: "image/png", status: "ready", deleted_at: null,
    width: 640, height: 640, file_size_bytes: 1000, url: "https://owned-media.example.test/uploaded-opening.png" };
  uploadedFrameAsset = asset;
  const body = { exploreFormat: "hook", startingFrameAssetId, durationSeconds: 4, aspectRatio: "9:16", generateAudio: false };
  const previousReads = startingFrameReads.length;
  try {
    for (const workflow of ["hook", "talking_head", "wall_text"]) for (const atomic of [false, true]) {
      let inputs;
      const response = await handleAIStudioVideoGeneration(post({ ...body, workflow, exploreFormat: workflow === "wall_text" ? "wall_text" : "hook" }, crypto.randomUUID()), atomic ? {
        startBatch: async batch => { inputs = batch.inputs; return Response.json({ ok: true }, { status: 202 }); },
      } : undefined);
      assert.equal(response.status, 202, await response.clone().text());
      const input = atomic ? inputs[0] : jobs.at(-1).input;
      assert.equal(input.workflow, workflow);
      assert.equal(input.provider, "reapi");
      assert.equal(input.startingFrameSource, "upload");
      assert.equal(input.startingFrameImageUrl, asset.url);
      assert.equal(input.startingFrameJobId, undefined);
      assert.deepEqual(input.ownedImageReferences.images, [{ assetId: asset.id, url: asset.url }]);
      assert.deepEqual(input.referenceImageUrls, []);
    }
    assert.equal(startingFrameReads.length, previousReads);
    for (const invalid of [{ user_id: "other" }, { project_id: "explore-reference" }, { status: "processing" }, { width: 1000 }, { file_size_bytes: 0 }]) {
      uploadedFrameAsset = { ...asset, ...invalid };
      const response = await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), {
        startBatch: async () => assert.fail("Invalid uploaded frame reached admission"),
      });
      assert.equal(response.status, 400);
    }
  } finally {
    uploadedFrameAsset = undefined;
    if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
    else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior;
  }
});

test("starting-frame admission verifies the generated asset shape rather than trusting source-frame dimensions", async () => {
  const prior = [process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION, process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE];
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
  const before = reservations.length;
  try {
    for (const output of [
      { width: 1280, height: 720, ratio: "9:16" },
      { width: 720, height: 1280, ratio: "16:9" },
      { width: null, height: 1280, ratio: "9:16" },
      { width: 720, height: 0, ratio: "9:16" },
      { width: 1024, height: 1280, ratio: "4:5" },
    ]) {
      startingFrameOutput = output;
      const response = await handleAIStudioVideoGeneration(post(frameBody, crypto.randomUUID()), {
        startBatch: async () => assert.fail("Unverified generated image shape reached billing admission"),
      });
      assert.equal(response.status, 400, JSON.stringify(output));
    }
    assert.equal(reservations.length, before);
  } finally {
    startingFrameOutput = { width: 720, height: 1280, ratio: "9:16" };
    for (const [index, key] of ["ENABLE_HOOK_STARTING_FRAME_PREPARATION", "NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE"].entries()) {
      if (prior[index] === undefined) delete process.env[key]; else process.env[key] = prior[index];
    }
  }
});

test("starting-frame conflicts, wrong model, malformed duration and unavailable provenance cannot charge", async () => {
  const prior = [process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION, process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE];
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
  const before = reservations.length;
  try {
    for (const patch of [
      { model: "google_omni", durationSeconds: 11 }, { exploreFormat: "wall_text" }, { startingFrameJobId: undefined },
      { avatarImageUrl: image }, { referenceVideoUrl: video },
      { referenceAudioUrls: ["https://owned-media.example.test/reference.mp3"] }, { useGalleryVideoReference: true },
      { referenceVideoMode: "edit" }, { durationSeconds: -1 }, { durationSeconds: 16 }, { durationSeconds: 3.5 },
      { generateAudio: "false" }, { referenceId: "another-hook" }, { aspectRatio: "16:9" },
      { prompt: "Use @Video 1 and @Image 1 to swap the face." },
      { prompt: "Animate the approved starting image into an 8-second video." },
    ]) {
      const response = await handleAIStudioVideoGeneration(post({ ...frameBody, ...patch }, crypto.randomUUID()), {
        startBatch: async () => assert.fail("Invalid starting-frame request reached credit admission"),
      });
      assert.equal(response.status, 400, JSON.stringify(patch));
    }
    startingFrameError = Object.assign(new Error("The Hook source changed. Prepare a new starting image."), { status: 409 });
    assert.equal((await handleAIStudioVideoGeneration(post(frameBody, crypto.randomUUID()))).status, 409);
    startingFrameError = undefined;
    process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "false";
    assert.equal((await handleAIStudioVideoGeneration(post(frameBody, crypto.randomUUID()))).status, 404);
    assert.equal(reservations.length, before);
  } finally {
    startingFrameError = undefined;
    for (const [index, key] of ["ENABLE_HOOK_STARTING_FRAME_PREPARATION", "NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE"].entries()) {
      if (prior[index] === undefined) delete process.env[key]; else process.env[key] = prior[index];
    }
  }
});

test("Seedance editing is admitted with source-based credits, ordered roles and sound off in both admission paths", async () => {
  const enabled = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
  const priorDuration = galleryDuration;
  try {
    galleryDuration = 4.04;
    const images = Array.from({ length: 6 }, (_, i) => `https://owned-media.example.test/photo-${i + 1}.png`);
    for (const exploreFormat of ["hook", "wall_text"]) {
      const body = { model: "seedance_2_5", exploreFormat, referenceId: `${exploreFormat}-fixture`, useGalleryVideoReference: true,
        referenceVideoMode: "edit", durationSeconds: 30, referenceImageUrls: images, avatarImageUrl: images[0], imageReferencePurpose: "person" };
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 202);
      assert.equal(reservations.at(-1).amount, 15, "app credits round the verified source up, not the supplied output setting");
      let atomic;
      await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async batch => {
        assert.equal(batch.amountPerVideo, 15); atomic = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 });
      } });
      for (const input of [jobs.at(-1).input, atomic]) {
        assert.equal(input.provider, "reapi"); assert.equal(input.referenceVideoMode, "edit");
        assert.equal(input.durationSeconds, 5); assert.equal(input.referenceVideoDurationSeconds, 4.04);
        assert.equal(input.generationIntent, "replace_face"); assert.equal(input.generateAudio, false);
        assert.deepEqual(input.referenceImageUrls, images);
        assert.equal(input.personReference.mainImageUrl, images[0]);
        assert.match(input.hookIdea, /EDIT THE EXISTING VIDEO: In @Video 1/);
        assert.match(input.hookIdea, exploreFormat === "hook" ? /other images=same-person views/u : /@Image 6/u);
        assert.ok(input.hookIdea.includes(prompt));
      }
    }
  } finally {
    galleryDuration = priorDuration;
    if (enabled === undefined) delete process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE; else process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = enabled;
  }
});

test("short sources and incompatible edit models fail before either credit admission path", async () => {
  const flags = [process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE, process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN];
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true"; process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN = "true";
  const priorDuration = galleryDuration, before = reservations.length, beforeJobs = jobs.length;
  try {
    for (const model of ["seedance_2_5", "wan_3_0"]) for (const duration of [3.467, 30.001]) {
      galleryDuration = duration;
      const body = { model, exploreFormat: "hook", referenceId: "hook-fixture", useGalleryVideoReference: true, referenceVideoMode: "edit", durationSeconds: 30 };
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 400);
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async () => assert.fail("invalid edit must not reach billing admission") })).status, 400);
    }
    assert.equal(reservations.length, before); assert.equal(jobs.length, beforeJobs);
  } finally {
    galleryDuration = priorDuration;
    for (const [i, flag] of ["NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE", "NEXT_PUBLIC_ENABLE_OPENROUTER_WAN"].entries()) {
      if (flags[i] === undefined) delete process.env[flag]; else process.env[flag] = flags[i];
    }
  }
});

test("AI Studio, Hook and Wall of Text create every selected two/three-video job and recover all IDs", async () => {
  for (const exploreFormat of [undefined, "hook", "wall_text"]) for (const quantity of [2, 3]) {
    const key = crypto.randomUUID(), before = jobs.length;
    const body = { quantity, durationSeconds: 6, ...(exploreFormat ? { exploreFormat } : {}) };
    const response = await handleAIStudioVideoGeneration(post(body, key));
    assert.equal(response.status, 202);
    const batch = await response.json();
    assert.equal(batch.jobs.length, quantity); assert.equal(batch.partial, false);
    assert.equal(new Set(batch.jobs.map(job => job.videoId)).size, quantity);
    assert.equal(jobs.length - before, quantity);
    assert.ok(jobs.slice(before).every((job, i) => job.input.batchSize === quantity && job.input.batchIndex === i + 1));
    const replay = await (await handleAIStudioVideoGeneration(post(body, key))).json();
    assert.deepEqual(replay.jobs, batch.jobs); assert.equal(jobs.length - before, quantity);
    let atomic;
    await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async b => { atomic=b; return Response.json({ ok: true }, { status: 202 }); } });
    assert.equal(atomic.inputs.length, quantity);
  }
});
test("model image limits reach both queue paths intact beside video/audio and excess fails before billing", async () => {
  const enabled = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
  const wanEnabled = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN;
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN = "true";
  try {
    for (const [model, limit, durationSeconds] of [["seedance_2_5", 30, 5], ["wan_3_0", 10, 5], ["google_omni", 3, 6]]) {
      const images = Array.from({ length: limit }, (_, i) => `https://owned-media.example.test/reference-${i}.png`);
      const body = { model, exploreFormat: "hook", durationSeconds, referenceImageUrls: images,
        useGalleryVideoReference: true, referenceId: "hook-fixture",
        ...(model !== "google_omni" ? { referenceAudioUrls: ["https://owned-media.example.test/reference.mp3"], referenceAudioAssetIds: [audioAssetId] } : {}) };
      const response = await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()));
      assert.equal(response.status, 202, JSON.stringify(await response.clone().json()));
      assert.deepEqual(jobs.at(-1).input.referenceImageUrls, images);
      let atomic;
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async batch => {
        atomic = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 });
      } })).status, 202);
      assert.deepEqual(atomic.referenceImageUrls, images);
      const before = reservations.length;
      const rejected = await handleAIStudioVideoGeneration(post({ ...body, referenceImageUrls: [...images, "https://owned-media.example.test/excess.png"] }, crypto.randomUUID()));
      assert.equal(rejected.status, 400);
      assert.match((await rejected.json()).error, new RegExp(`up to ${limit} reference images`));
      assert.equal(reservations.length, before);
    }
  } finally {
    if (enabled === undefined) delete process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
    else process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = enabled;
    if (wanEnabled === undefined) delete process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN;
    else process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN = wanEnabled;
  }
});

test("invalid video counts fail before creating jobs or reserving credits", async () => {
  const before = jobs.length, creditCount = reservations.length;
  for (const quantity of [0, 5, 1.5, "3", null]) assert.equal((await handleAIStudioVideoGeneration(post({ quantity }, crypto.randomUUID()))).status, 400);
  assert.equal(jobs.length, before); assert.equal(reservations.length, creditCount);
});

test("person roles reach both job paths with main first, source intact and instructions intact", async () => {
  const urls = [image, "https://owned-media.example.test/left.png", "https://owned-media.example.test/right.png"];
  for (const exploreFormat of ["hook", "wall_text"]) for (const withVideo of [false, true]) {
    const body = { exploreFormat, imageReferencePurpose: "person", avatarImageUrl: urls[0], referenceImageUrls: urls,
      ...(withVideo ? { useGalleryVideoReference: true, referenceId: `${exploreFormat}-fixture`, referenceVideoMode: "edit" } : {}) };
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 202);
    let atomic;
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async batch => {
      atomic = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 });
    } })).status, 202);
    for (const input of [jobs.at(-1).input, atomic]) {
      assert.deepEqual(input.referenceImageUrls, urls);
      assert.deepEqual(input.personReference, { version: 1, mainImageUrl: urls[0], supportingImageUrls: urls.slice(1) });
      assert.match(input.hookIdea, exploreFormat === "hook" && withVideo ? /Image 1=main face and proportions/u : /Image 1 is the main face photo/u);
      assert.match(input.hookIdea, exploreFormat === "hook" && withVideo ? /other images=same-person views/u : /supporting views of the SAME person/u);
      assert.ok(input.hookIdea.includes(prompt));
      assert.equal(input.referenceVideoUrl, withVideo ? "https://owned-media.example.test/gallery.mp4" : null);
    }
  }
  await handleAIStudioVideoGeneration(post({ exploreFormat: "hook", imageReferencePurpose: "general", referenceImageUrls: urls }, crypto.randomUUID()));
  assert.equal(jobs.at(-1).input.personReference, undefined);
  assert.ok(jobs.at(-1).input.hookIdea.endsWith(prompt));
  assert.doesNotMatch(jobs.at(-1).input.hookIdea, /IMAGE ROLES/);
});

test("invalid person role requests and overflowing role prompts fail before charging", async () => {
  const before = reservations.length;
  for (const body of [
    { imageReferencePurpose: "person", referenceImageUrls: [image] },
    { exploreFormat: "hook", imageReferencePurpose: "person" },
    { exploreFormat: "hook", imageReferencePurpose: "unknown", referenceImageUrls: [image] },
  ]) {
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 400);
  }
  const enabled = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
  try {
    assert.equal((await handleAIStudioVideoGeneration(post({ model: "seedance_2_5", durationSeconds: 5, exploreFormat: "hook",
      imageReferencePurpose: "person", referenceImageUrls: [image], prompt: "x".repeat(10_000) }, crypto.randomUUID()))).status, 400);
  } finally {
    if (enabled === undefined) delete process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
    else process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = enabled;
  }
  assert.equal(reservations.length, before);
});

test("both workflows freeze Sound off by default and retain explicit Sound on in ordinary and atomic jobs", async () => {
  for (const exploreFormat of ["hook", "wall_text"]) for (const generateAudio of [undefined, false, true]) {
    const body = { exploreFormat, ...(generateAudio === undefined ? {} : { generateAudio }) };
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 202);
    let batch;
    await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async value => { batch = value; return Response.json({ ok: true }, { status: 202 }); } });
    for (const input of [jobs.at(-1).input, batch.inputs[0]]) {
      assert.equal(input.generateAudio, generateAudio === true);
      assert.match(input.hookIdea, generateAudio ? /SOUND SETTING: ON/ : /SOUND SETTING: OFF/);
      assert.ok(input.hookIdea.includes(prompt));
      assert.equal(input.referenceSoundtrack, undefined);
    }
  }
  const before = reservations.length, queued = jobs.length;
  for (const generateAudio of [null, "false", 0, {}]) {
    assert.equal((await handleAIStudioVideoGeneration(post({ exploreFormat: "hook", generateAudio }, crypto.randomUUID()))).status, 400);
  }
  assert.equal(jobs.length, queued); assert.equal(reservations.length, before);
});

test("Seedance binds all five ordered face photos to a source performance, or creates from photos alone", async () => {
  const enabled = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
  try {
    const urls = Array.from({ length: 5 }, (_, i) => `https://owned-media.example.test/person-${i}.png`);
    for (const withVideo of [false, true]) {
      const body = { model: "seedance_2_5", exploreFormat: "hook", imageReferencePurpose: "person", avatarImageUrl: urls[0], referenceImageUrls: urls,
        generateAudio: false, ...(withVideo ? { useGalleryVideoReference: true, referenceId: "hook-fixture" } : {}) };
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 202);
      let atomic;
      await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async value => { atomic = value.inputs[0]; return Response.json({ ok: true }, { status: 202 }); } });
      for (const input of [jobs.at(-1).input, atomic]) {
        assert.deepEqual(input.referenceImageUrls, urls);
        assert.equal(input.personReference.mainImageUrl, urls[0]);
        if (!withVideo) for (let i = 1; i <= 5; i++) assert.ok(input.hookIdea.includes(`@Image ${i}`));
        assert.equal(input.generateAudio, false);
        assert.equal(input.generationIntent, withVideo ? "recreate_performance" : "create_performance");
        if (withVideo) { assert.match(input.hookIdea, /@Image 1=main face and proportions; other images=same-person views/u); assert.match(input.hookIdea, /@Video 1 supplies/u); }
        else assert.doesNotMatch(input.hookIdea, /@Video/);
        assert.ok(input.hookIdea.includes(prompt));
      }
    }
  } finally {
    if (enabled === undefined) delete process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
    else process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = enabled;
  }
});

test("new sound controls prevent automatic gallery music while legacy Recreate retains trusted audio provenance", async () => {
  for (const format of ["hook", "wall_text"]) {
    const reference = pairedCatalog.items.find(item => item.format === format);
    const expected = { version: 1, referenceId: reference.id, audioSha256: reference.audioSha256, volume: .2 };
    const body = { exploreFormat: format, referenceType: format, referenceId: reference.id, quantity: 2,
      referenceSoundtrack: { version: 1, referenceId: "untrusted", audioSha256: "0".repeat(64), volume: 1 } };
    const before = jobs.length;
    assert.equal((await handleAIStudioVideoGeneration(post(body, `paired-${format}`))).status, 202);
    assert.equal(jobs.length - before, 2);
    for (const job of jobs.slice(before)) { assert.equal(job.input.referenceSoundtrack, undefined); assert.equal(job.input.generateAudio, false); }
    let batch;
    assert.equal((await handleAIStudioVideoGeneration(post(body, `paired-batch-${format}`), { startBatch: async value => { batch = value; return new Response("{}", { status: 202 }); } })).status, 202);
    assert.equal(batch.inputs.length, 2);
    for (const input of batch.inputs) { assert.equal(input.referenceSoundtrack, undefined); assert.equal(input.generateAudio, false); }
    assert.equal((await handleAIStudioVideoGeneration(post({ referenceType: format, referenceId: reference.id, avatarImageUrl: image }, `paired-legacy-${format}`))).status, 202);
    assert.deepEqual(jobs.at(-1).input.referenceSoundtrack, expected);
  }
});

for (const exploreFormat of ["hook", "wall_text"]) {
  test(`${exploreFormat} queues prompt-only, image or video guidance with exact narration and workflow metadata`, async () => {
    for (const [name, reference] of [["prompt", {}], ["image", { avatarImageUrl: image }], ["video", { referenceVideoUrl: video, referenceVideoAssetId: videoAssetId, referenceVideoDurationSeconds: 2.8 }]]) {
      const before = jobs.length;
      const response = await handleAIStudioVideoGeneration(post({ exploreFormat, durationSeconds: 8, quantity: 2, aspectRatio: "16:9", ...reference,
        referenceType: exploreFormat, referenceId: exploreFormat === "hook" ? "hook-fixture" : "wall-fixture" }, `${exploreFormat}-${name}`));
      assert.equal(response.status, 202);
      assert.equal((await response.json()).jobs.length, 2);
      for (const [index, job] of jobs.slice(before).entries()) {
        assert.equal(job.input.exploreFormat, exploreFormat);
        assert.equal(job.input.model, "google_omni");
        assert.equal(job.input.aspectRatio, "16:9");
        assert.equal(job.input.promptMode, "direct");
        assert.equal(job.input.avatarImageUrl, reference.avatarImageUrl ?? null);
        assert.equal(job.input.referenceVideoUrl, reference.referenceVideoUrl ?? null);
        assert.equal(job.input.referenceVideoDurationSeconds, reference.referenceVideoDurationSeconds ?? null);
        assert.equal(job.input.durationSeconds, name === "video" ? 3 : 8);
        assert.ok(job.input.hookIdea.includes(prompt), "The user's complete instructions must not be rewritten");
        assert.equal(job.input.generateAudio, false);
        if (exploreFormat === "hook") assert.ok(job.input.hookIdea.endsWith(prompt));
        else assert.match(job.input.hookIdea, /without creator-added text, captions, subtitles/);
        assert.equal(job.input.batchIndex, index + 1); assert.equal(job.input.batchSize, 2);
        assert.equal(job.jobType, "generate_hook_video"); assert.equal(job.userId, "video-owner");
        assert.equal(reservations.find(item => item.idempotencyKey === job.idempotencyKey).amount, name === "video" ? 6 : 16);
      }
    }
  });
}
test("video formats reject invalid uploads and unsupported modes before reserving credits", async () => {
  const before = reservations.length;
  for (const body of [{ exploreFormat: "slideshow" }, { exploreFormat: "hook", avatarImageUrl: image, referenceVideoUrl: video, referenceVideoDurationSeconds: 2 },
    { exploreFormat: "wall_text", avatarImageUrl: "https://untrusted.test/a.png" }, { exploreFormat: "hook", referenceVideoUrl: video, referenceVideoDurationSeconds: 3.1 },
    { exploreFormat: "hook", referenceVideoUrl: video }]) {
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 400);
  }
  assert.equal(reservations.length, before);
});

test("Explore Seedance reaches ordinary and atomic admission with prompt, images, uploaded video, audio and gallery references", async () => {
  const enabled = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
  try {
    for (const exploreFormat of ["hook", "wall_text"]) for (const reference of [
      {}, { avatarImageUrl: image, referenceImageUrls: [image] },
      { referenceVideoUrl: video, referenceVideoAssetId: videoAssetId, referenceVideoDurationSeconds: uploadedDuration },
      { referenceAudioUrls: ["https://owned-media.example.test/reference.mp3"], referenceAudioAssetIds: [audioAssetId] },
      { useGalleryVideoReference: true, referenceId: `${exploreFormat}-fixture`, referenceImageUrls: [image] },
    ]) {
      const body = { model: "seedance_2_5", exploreFormat, durationSeconds: 17, resolution: "480p", quantity: 2, ...reference };
      const before = jobs.length;
      const response = await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()));
      assert.equal(response.status, 202, JSON.stringify(await response.clone().json()));
      assert.equal(jobs.length - before, 2);
      let batch;
      const atomic = await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async value => { batch = value; return Response.json({ ok: true }, { status: 202 }); } });
      assert.equal(atomic.status, 202, JSON.stringify(await atomic.clone().json()));
      assert.equal(batch.amountPerVideo, 51);
      for (const input of [...jobs.slice(before).map(job => job.input), ...batch.inputs]) {
        assert.equal(input.model, "seedance_2_5"); assert.equal(input.provider, "reapi"); assert.equal(input.exploreFormat, exploreFormat);
        assert.equal(input.durationSeconds, 17); assert.equal(input.resolution, "480p");
        assert.equal(input.referenceVideoMode, undefined, "Seedance references must not become Omni edit operations");
        assert.deepEqual(input.referenceImageUrls, reference.referenceImageUrls ?? (reference.avatarImageUrl ? [image] : []));
        assert.deepEqual(input.referenceAudioUrls, reference.referenceAudioUrls ?? []);
        if (reference.referenceAudioUrls) assert.deepEqual(input.referenceAudioDurationSeconds, [5]);
        if (reference.referenceVideoUrl || reference.useGalleryVideoReference) {
          assert.equal(input.referenceVideoUrl, reference.useGalleryVideoReference ? "https://owned-media.example.test/gallery.mp4" : video);
          assert.equal(input.referenceVideoDurationSeconds, reference.useGalleryVideoReference ? galleryDuration : uploadedDuration);
        }
      }
    }
    for (const seconds of [2, 30]) {
      galleryDuration = seconds;
      assert.equal((await handleAIStudioVideoGeneration(post({ model: "seedance_2_5", exploreFormat: "hook", useGalleryVideoReference: true, referenceId: "hook-fixture" }, crypto.randomUUID()))).status, 202);
      assert.equal(jobs.at(-1).input.referenceVideoDurationSeconds, seconds);
    }
    const before = reservations.length;
    for (const seconds of [1.99, 30.01]) {
      galleryDuration = seconds;
      assert.equal((await handleAIStudioVideoGeneration(post({ model: "seedance_2_5", exploreFormat: "hook", useGalleryVideoReference: true, referenceId: "hook-fixture" }, crypto.randomUUID()))).status, 400);
    }
    assert.equal(reservations.length, before);
    process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "false";
    assert.equal((await handleAIStudioVideoGeneration(post({ model: "seedance_2_5", exploreFormat: "hook" }, crypto.randomUUID()))).status, 503);
    assert.equal(reservations.length, before);
  } finally {
    galleryDuration = 6.25;
    if (enabled === undefined) delete process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE; else process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = enabled;
  }
});

for (const exploreFormat of ["hook", "wall_text"]) {
  test(`${exploreFormat} preserves all selected images alongside an actual gallery source video`, async () => {
    const images = Array.from({ length: 3 }, (_, index) => `https://owned-media.example.test/reference-${index}.png`);
    const body = { exploreFormat, avatarImageUrl: images[0], referenceImageUrls: images, useGalleryVideoReference: true, referenceId: `${exploreFormat}-fixture`, referenceVideoMode: "edit" };
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 202);
    assert.deepEqual(jobs.at(-1).input.referenceImageUrls, images);
    assert.equal(jobs.at(-1).input.referenceVideoUrl, "https://owned-media.example.test/gallery.mp4");
    let batch;
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async value => { batch = value; return new Response("{}", { status: 202 }); } })).status, 202);
    assert.deepEqual(batch.inputs[0].referenceImageUrls, images);
  });
  test(`${exploreFormat} preserves an uploaded video and image in ordinary and atomic edit requests`, async () => {
    const body = { exploreFormat, avatarImageUrl: image, referenceImageUrls: [image], referenceVideoUrl: video,
      referenceVideoAssetId: videoAssetId, referenceVideoDurationSeconds: 2.8, referenceVideoMode: "edit", prompt: "x".repeat(1500) };
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 202);
    const input = jobs.at(-1).input;
    assert.equal(input.referenceVideoMode, "edit"); assert.equal(input.referenceVideoUrl, video);
    assert.deepEqual(input.referenceImageUrls, [image]); assert.equal(input.avatarImageUrl, image);
    assert.equal(input.durationSeconds, 3);
    let batch;
    assert.equal((await handleAIStudioVideoGeneration(post({ ...body, quantity: 2 }, crypto.randomUUID()), {
      startBatch: async value => { batch = value; return new Response("{}", { status: 202 }); },
    })).status, 202);
    assert.equal(batch.amountPerVideo, 6);
    assert.ok(batch.inputs.every(item => item.referenceVideoMode === "edit" && item.referenceVideoUrl === video && item.referenceImageUrls[0] === image));
  });
  test(`${exploreFormat} resolves the selected gallery video on the server and charges for its verified length`, async () => {
    assert.equal((await handleAIStudioVideoGeneration(post({ exploreFormat, useGalleryVideoReference: true, referenceId: `${exploreFormat}-fixture`,
      referenceUrl: "https://attacker.test/fake.mp4", avatarImageUrl: image }, crypto.randomUUID()))).status, 202);
    const input = jobs.at(-1).input;
    assert.deepEqual(galleryReads.at(-1), { id: `${exploreFormat}-fixture`, format: exploreFormat });
    assert.equal(input.referenceVideoUrl, "https://owned-media.example.test/gallery.mp4");
    assert.equal(input.referenceUrl, input.referenceVideoUrl); assert.equal(input.referenceType, exploreFormat);
    assert.equal(input.referenceVideoDurationSeconds, 6.25); assert.equal(input.durationSeconds, 6);
    assert.equal(input.referenceVideoMode, "edit"); assert.equal(input.avatarImageUrl, image);
    assert.equal(reservations.at(-1).amount, 12);
  });
}
test("decimal Hook and Wall source timelines and combined prompts survive admission in ordinary and atomic batches", async () => {
  try {
    for (const [exploreFormat, seconds] of [["hook", 3.3], ["hook", 3.49], ["hook", 3.5], ["hook", 3.7], ["wall_text", 6.3], ["wall_text", 6.7]]) {
      galleryDuration = seconds;
      const combined = "Keep the reference gestures. Remove captions.\n\nUser instruction: use warm lighting.";
      const body = { exploreFormat, prompt: combined, useGalleryVideoReference: true, referenceId: `${exploreFormat}-fixture`, referenceImageUrls: [image] };
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 202);
      const queued = jobs.at(-1).input;
      assert.equal(queued.referenceVideoDurationSeconds, seconds); assert.equal(queued.durationSeconds, Math.round(seconds));
      assert.equal(queued.referenceVideoMode, "edit"); assert.ok(queued.hookIdea.includes(combined));
      assert.equal(reservations.at(-1).amount, Math.round(seconds) * 2);
      let batch;
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), { startBatch: async value => { batch = value; return Response.json({ ok: true }, { status: 202 }); } })).status, 202);
      assert.equal(batch.amountPerVideo, Math.round(seconds) * 2);
      assert.ok(batch.inputs.every(input => input.referenceVideoDurationSeconds === seconds && input.referenceVideoMode === "edit" && input.hookIdea.includes(combined)));
    }
  } finally { galleryDuration = 6.25; }
});

test("invalid, unavailable and incompatible edit sources cannot reserve credits", async () => {
  const before = reservations.length;
  for (const body of [
    { exploreFormat: "hook", referenceVideoMode: "edit" },
    { exploreFormat: "hook", model: "wan_3_0", useGalleryVideoReference: true, referenceVideoMode: "edit" },
    { exploreFormat: "hook", useGalleryVideoReference: true, referenceVideoUrl: video },
    { exploreFormat: "hook", referenceVideoMode: "edit", referenceVideoUrl: video, referenceVideoDurationSeconds: 10.1, referenceVideoAssetId: videoAssetId },
    { exploreFormat: "hook", referenceVideoMode: "edit", referenceVideoUrl: video, referenceVideoDurationSeconds: 2.8, referenceVideoAssetId: videoAssetId, referenceImageUrls: Array.from({ length: 11 }, (_, index) => `https://owned-media.example.test/image-${index}.png`) },
  ]) assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 400);
  galleryError = new Error("This gallery video is longer than 10 seconds.");
  try {
    const response = await handleAIStudioVideoGeneration(post({ exploreFormat: "hook", useGalleryVideoReference: true }, crypto.randomUUID()));
    assert.equal(response.status, 400); assert.match((await response.json()).error, /longer than 10 seconds/);
  } finally { galleryError = undefined; }
  assert.equal(reservations.length, before);
});

test("WAN uses the registered gallery video as a reference while keeping the requested output length", async () => {
  const initialWan = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN;
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN = "true";
  galleryDuration = 15;
  try {
    for (const exploreFormat of ["hook", "wall_text"]) {
      const body = { model: "wan_3_0", exploreFormat, useGalleryVideoReference: true,
        referenceId: `${exploreFormat}-fixture`, referenceImageUrls: [image], durationSeconds: 3 };
      assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 202);
      const input = jobs.at(-1).input;
      assert.equal(input.provider, "reapi"); assert.equal(input.referenceVideoDurationSeconds, 15);
      assert.equal(input.referenceVideoMode, undefined); assert.equal(input.durationSeconds, 3);
      assert.equal(input.referenceVideoUrl, "https://owned-media.example.test/gallery.mp4");
      assert.equal(reservations.at(-1).amount, 6);
    }
    galleryDuration = 15.01;
    const before = reservations.length;
    assert.equal((await handleAIStudioVideoGeneration(post({ model: "wan_3_0", exploreFormat: "hook",
      useGalleryVideoReference: true, referenceId: "hook-fixture", durationSeconds: 3 }, crypto.randomUUID()))).status, 400);
    assert.equal(reservations.length, before);
  } finally {
    galleryDuration = 6.25;
    if (initialWan === undefined) delete process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN;
    else process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN = initialWan;
  }
});
test("Wall of Text charges and queues ten seconds from either a gallery source or an owned upload, preserving the image", async () => {
  galleryDuration = 10; uploadedDuration = 10;
  try {
    for (const source of [
      { useGalleryVideoReference: true, referenceId: "wall-fixture" },
      { referenceVideoMode: "edit", referenceVideoUrl: video, referenceVideoAssetId: videoAssetId, referenceVideoDurationSeconds: 10 },
    ]) {
      const response = await handleAIStudioVideoGeneration(post({ exploreFormat: "wall_text", avatarImageUrl: image,
        referenceImageUrls: [image], durationSeconds: 5, ...source }, crypto.randomUUID()));
      assert.equal(response.status, 202);
      assert.equal(jobs.at(-1).input.durationSeconds, 10);
      assert.equal(jobs.at(-1).input.referenceVideoDurationSeconds, 10);
      assert.equal(jobs.at(-1).input.referenceVideoMode, "edit");
      assert.deepEqual(jobs.at(-1).input.referenceImageUrls, [image]);
      assert.equal(reservations.at(-1).amount, 20);
    }
  } finally { galleryDuration = 6.25; uploadedDuration = 2.8; }
});
test("format video references still enforce the production owner check before credit reservation", async () => {
  const before = reservations.length;
  referenceOwner = "different-owner";
  try {
    assert.equal((await handleAIStudioVideoGeneration(post({ exploreFormat: "hook", referenceVideoUrl: video, referenceVideoAssetId: videoAssetId, referenceVideoDurationSeconds: 2.8 }, "wrong-reference-owner"))).status, 400);
    assert.equal(reservations.length, before);
  } finally { referenceOwner = "video-owner"; }
});
test("new Omni prompts stay within ReAPI's 2000 characters and longer text is rejected before credits", async () => {
  const accepted = "A creator looks into the lens. ";
  assert.equal((await handleAIStudioVideoGeneration(post({ exploreFormat: "hook", prompt: accepted, durationSeconds: 4 }, crypto.randomUUID()))).status, 202);
  assert.ok(jobs.at(-1).input.hookIdea.includes(accepted.trim()));
  const before = reservations.length;
  assert.equal((await handleAIStudioVideoGeneration(post({ exploreFormat: "hook", prompt: "A".repeat(2001), durationSeconds: 4 }, crypto.randomUUID()))).status, 400);
  assert.equal(reservations.length, before);
});
test("video guidance reserves wall-instruction space and rejects excess length before charging", async () => {
  const { getExploreVideoPromptMaxLength } = await import("../explore/format-generation-prompt.ts");
  const maxLength = getExploreVideoPromptMaxLength({ model: "google_omni", hasReferenceVideo: true, format: "wall_text", generateAudio: false });
  const reference = { referenceVideoUrl: video, referenceVideoAssetId: videoAssetId, referenceVideoDurationSeconds: 2.8 };
  assert.equal((await handleAIStudioVideoGeneration(post({ exploreFormat: "wall_text", prompt: "A".repeat(maxLength), ...reference }, "long-wall-video"))).status, 202);
  assert.equal(jobs.at(-1).input.hookIdea.length, 1000);
  const before = jobs.length;
  const creditsBefore = reservations.length;
  assert.equal((await handleAIStudioVideoGeneration(post({ exploreFormat: "wall_text", prompt: "A".repeat(maxLength + 1), ...reference }, "too-long-wall-video"))).status, 400);
  assert.equal(jobs.length, before); assert.equal(reservations.length, creditsBefore);
});
test("legacy Recreate still requires an image; access checks, idempotency and failed-dispatch credit release are retained", async () => {
  assert.equal((await handleAIStudioVideoGeneration(post({ referenceType: "hook", referenceId: "hook-fixture", referenceVideoUrl: video, referenceVideoDurationSeconds: 2 }, "legacy"))).status, 400);
  authFails = true;
  try { assert.equal((await handleAIStudioVideoGeneration(post({ exploreFormat: "hook" }, "unauth"))).status, 401); } finally { authFails = false; }
  const body = { exploreFormat: "hook", avatarImageUrl: image, quantity: 2 };
  const first = await (await handleAIStudioVideoGeneration(post(body, "repeat"))).json(), before = jobs.length;
  assert.deepEqual((await (await handleAIStudioVideoGeneration(post(body, "repeat"))).json()).jobs, first.jobs);
  assert.equal(jobs.length, before);
  queueFails = true;
  try {
    assert.equal((await handleAIStudioVideoGeneration(post({ exploreFormat: "hook" }, "dispatch-fail"))).status, 402);
    assert.deepEqual(releases.at(-1), { idempotencyKey: "dispatch-fail", userId: "video-owner" });
  } finally { queueFails = false; }
});

test("automatic Hook text is frozen once per batch in both admission paths; preflight errors charge nothing", async () => {
  for (const atomic of [false, true]) {
    const before = jobs.length, planCount = automaticTextPlans.length;
    let inputs;
    const response = await handleAIStudioVideoGeneration(post({ exploreFormat: "hook", referenceId: "hook-fixture", automaticHookText: true, quantity: 3 }, `auto-text-${atomic}`),
      atomic ? { startBatch: async batch => { inputs = batch.inputs; return Response.json({ ok: true }, { status: 202 }); } } : undefined);
    assert.equal(response.status, 202, await response.clone().text());
    if (!atomic) inputs = jobs.slice(before).map(job => job.input);
    assert.equal(inputs.length, 3); assert.equal(automaticTextPlans.length, planCount + 1);
    assert.ok(inputs.every(input => input.automaticHookText.requestKey === inputs[0].automaticHookText.requestKey));
    assert.equal(automaticTextPlans.at(-1).owner.uid, "video-owner");
  }
  const before = reservations.length; automaticTextPlanError = new Error("Business context is required.");
  try { const response = await handleAIStudioVideoGeneration(post({ exploreFormat: "hook", referenceId: "hook-fixture", automaticHookText: true }, "auto-preflight"));
    assert.equal(response.status, 409); assert.match((await response.json()).error, /Business context/); assert.equal(reservations.length, before);
  } finally { automaticTextPlanError = undefined; }
});


test("full-source assigned phases require an original-opening receipt and freeze duration-mapped words", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  const version = startingFrameReceipt.version;
  try {
    const body = { ...frameBody, model: "google_omni", durationSeconds: 4, prompt: "OPENING: PHASE [0–0.25]: Keep mug at lips.\nENDING: PHASE [0.25–1]: Lower the mug and hold the surprised look." };
    startingFrameReceipt.version = 3;
    const before = reservations.length;
    assert.equal((await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()))).status, 409);
    assert.equal(reservations.length, before);
    startingFrameReceipt.version = 4;
    for (const atomic of [false, true]) {
      let frozen;
      const response = await handleAIStudioVideoGeneration(post(body, crypto.randomUUID()), atomic ? { startBatch: async batch => { frozen = batch.inputs[0]; return Response.json({ok:true},{status:202}); } } : undefined);
      assert.equal(response.status, 202, await response.clone().text());
      frozen ??= jobs.at(-1).input;
      assert.match(frozen.hookIdea, /0–1s: Keep mug at lips/);
      assert.match(frozen.hookIdea, /1–4s: Lower the mug/);
      assert.doesNotMatch(frozen.hookIdea, /PHASE \[/);
    }
  } finally {
    startingFrameReceipt.version = version;
    if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior;
  }
});

test("new opening jobs freeze source-speed action and a final hold in both admission paths", async () => {
  const prior = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  const old = structuredClone(startingFrameReceipt);
  try {
    Object.assign(startingFrameReceipt, { version: 5, promptVersion: 7, imageModel: "nano_banana_2" });
    startingFrameReceipt.preparationInputKey = JSON.stringify({ version: 4, ownerId: startingFrameReceipt.ownerId,
      draftId: startingFrameReceipt.draftId, referenceId: startingFrameReceipt.referenceId, sourceSha256: startingFrameReceipt.sourceSha256,
      sourceFrame: startingFrameReceipt.sourceFrame, imageAssetIds: startingFrameReceipt.personImageAssetIds,
      instructions: startingFrameReceipt.instructions, imageModel: startingFrameReceipt.imageModel });
    startingFrameReceipt.inputKey = hookKeyframeGenerationInputKey(startingFrameReceipt);
    for (const atomic of [false, true]) {
      let frozen;
      const response = await handleAIStudioVideoGeneration(post({ ...frameBody, model: "google_omni", durationSeconds: 4,
        prompt: "OPENING: PHASE [0\u20130.25]: Keep mug at lips.\nENDING: PHASE [0.25\u20131]: Lower the mug and hold the surprised look." }, crypto.randomUUID()),
      atomic ? { startBatch: async batch => { frozen = batch.inputs[0]; return Response.json({ ok: true }, { status: 202 }); } } : undefined);
      assert.equal(response.status, 202, await response.clone().text()); frozen ??= jobs.at(-1).input;
      assert.equal(frozen.durationSeconds, 4); assert.equal(frozen.hookSourceTimeline.trimEndMs, 2433);
      assert.equal(frozen.hookSourceTimeline.sourceDurationSeconds, 73 / 30);
      assert.match(frozen.hookIdea, /0.61s/); assert.match(frozen.hookIdea, /FINAL HOLD/);
      assert.match(frozen.hookIdea, /2.43/); assert.match(frozen.hookIdea, /logos/i);
    }
  } finally {
    for (const key of Object.keys(startingFrameReceipt)) delete startingFrameReceipt[key]; Object.assign(startingFrameReceipt, old);
    if (prior === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION; else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = prior;
  }
});

test("new Hook duration is the user's choice: shorter model-supported requests are accepted and retime the source action",async()=>{
 const prior=process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION,old=structuredClone(startingFrameReceipt);
 process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION="true";
 try{
  Object.assign(startingFrameReceipt,{version:5,promptVersion:7,imageModel:"nano_banana_2"});
  startingFrameReceipt.preparationInputKey=JSON.stringify({version:4,ownerId:startingFrameReceipt.ownerId,draftId:startingFrameReceipt.draftId,referenceId:startingFrameReceipt.referenceId,sourceSha256:startingFrameReceipt.sourceSha256,sourceFrame:startingFrameReceipt.sourceFrame,imageAssetIds:startingFrameReceipt.personImageAssetIds,instructions:startingFrameReceipt.instructions,imageModel:startingFrameReceipt.imageModel});
  startingFrameReceipt.inputKey=hookKeyframeGenerationInputKey(startingFrameReceipt);
  for(const [source,duration,end] of [[4,4,4000],[5,6,5000],[4.3,6,4300],[4.3,4,4000],[8,4,4000]]){
   startingFrameSourceDuration=source;
   let input;const accepted=await handleAIStudioVideoGeneration(post({...frameBody,model:"google_omni",durationSeconds:duration,prompt:"OPENING: PHASE [0–1]: Preserve all actions."},crypto.randomUUID()),{startBatch:async batch=>{input=batch.inputs[0];return Response.json({ok:true},{status:202})}});
   assert.equal(accepted.status,202,await accepted.clone().text());
   assert.equal(input.durationSeconds,duration);assert.equal(input.hookSourceTimeline.trimEndMs,end);
   assert.equal(input.hookSourceTimeline.actionDurationSeconds,Math.min(source,duration));
  }
 }finally{startingFrameSourceDuration=73/30;for(const key of Object.keys(startingFrameReceipt))delete startingFrameReceipt[key];Object.assign(startingFrameReceipt,old);if(prior===undefined)delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION=prior;}
});


test("Seedance rejects a three-second audio reference before any credit reservation", async () => {
  const prior = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
  fixtureAudioDuration = 3;
  const before = reservations.length;
  try {
    const response = await handleAIStudioVideoGeneration(post({model:"seedance_2_5", exploreFormat:"hook", durationSeconds:5,
      referenceAudioUrls:["https://owned-media.example.test/reference.mp3"], referenceAudioAssetIds:[audioAssetId]},crypto.randomUUID()));
    assert.equal(response.status,400); assert.match((await response.json()).error,/at least 5 seconds/);
    assert.equal(reservations.length,before);
  } finally {fixtureAudioDuration=5;if(prior===undefined)delete process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;else process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE=prior;}
});

test("free-pass context is sent for Hook and Text on screen only, never for Talking Head", async () => {
  const priorWorkflow = startingFrameWorkflow;
  const priorPreparation = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  try {
    for (const format of ["hook", "wall_text"]) {
      startingFrameWorkflow = format;
      const response = await handleAIStudioVideoGeneration(post({ exploreFormat: format, durationSeconds: 4, quantity: 1 }, crypto.randomUUID()));
      assert.equal(response.status, 202, await response.clone().text());
      const context = reservations.at(-1).freeVideoPassContext;
      assert.equal(context?.format, format);
      assert.equal(context?.kind, "generation");
      assert.equal(context?.model, "google_omni");
      assert.equal(context?.totalUnits, 1);
      assert.equal(context?.durationSeconds, 4, "The pass reservation must receive the requested duration so the 10-second cap is enforced");
      assert.equal(reservations.at(-1).insufficientPlanMessage, undefined);
    }
    startingFrameWorkflow = "talking_head";
    const response = await handleAIStudioVideoGeneration(post({ ...frameBody, model: "google_omni", exploreFormat: "hook", workflow: "talking_head",
      talkingHeadScript: "Say these exact words.", talkingHeadScriptReviewed: true, durationSeconds: 4, quantity: 1, generateAudio: true }, crypto.randomUUID()));
    assert.equal(response.status, 202, await response.clone().text());
    assert.equal(reservations.at(-1).freeVideoPassContext, undefined, "Talking Head cannot consume the free video pass");
    assert.equal(
      reservations.at(-1).insufficientPlanMessage,
      "You are not allowed for talking head. Use another workflow.",
      "A pass holder attempting Talking Head must see the workflow-specific message",
    );
  } finally {
    startingFrameWorkflow = priorWorkflow;
    if (priorPreparation === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
    else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = priorPreparation;
  }
});

test("Hook admits FLUX 3 through ReAPI and rejects the hidden Omni direct route", async () => {
  const response = await handleAIStudioVideoGeneration(post({ exploreFormat: "hook", model: "flux_3", prompt: "A calm product demo with natural motion.", durationSeconds: 8, quantity: 1 }, crypto.randomUUID()));
  assert.equal(response.status, 202, await response.clone().text());
  const job = jobs.at(-1);
  assert.equal(job.input.model, "flux_3");
  assert.equal(job.input.provider, "reapi");
  const priorPreparation = process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
  process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
  try {
    const direct = await handleAIStudioVideoGeneration(post({ ...frameBody, model: "google_omni", exploreFormat: "hook", startingFrameMode: "first_frame_with_identity", durationSeconds: 4, quantity: 1 }, crypto.randomUUID()));
    assert.equal(direct.status, 400);
    assert.match((await direct.json()).error, /Direct Gemini Omni identity mode has been retired/);
  } finally {
    if (priorPreparation === undefined) delete process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION;
    else process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = priorPreparation;
  }
});

test("Track 2 hardening: Avatar 6 coerces incoming 720p to 1080p, Wall Text enforces Kling 3.0 2500-char ceiling & frame aspect ratio, and status sanitizes errors", async () => {
  const beforeJobs = jobs.length;
  const beforeRes = reservations.length;

  // 1. Talking Head Avatar 6 accepts incoming resolution "720p" and coerces to "1080p" without 400
  const avatarRes = await handleAIStudioVideoGeneration(
    post(
      {
        model: "heygen_avatar_6",
        exploreFormat: "hook",
        workflow: "talking_head",
        resolution: "720p",
        aspectRatio: "9:16",
        imageReferencePurpose: "person",
        referenceImageUrls: [image],
        talkingHeadAvatar: {
          mode: "full",
          voiceId: "voice-test-1",
          hookScript: "Here is the fastest way to keep your team shipping every single week.",
          sceneSetting: "influencer_photo",
        },
      },
      crypto.randomUUID(),
    ),
  );
  assert.equal(avatarRes.status, 202, await avatarRes.clone().text());
  assert.equal(jobs.at(-1).input.resolution, "1080p");
  assert.equal(jobs.at(-1).input.provider, "heygen");

  // 2. isAutoWallText + kling_3_0 enforces 2,500-char prompt ceiling pre-billing
  const resBeforeKling = reservations.length;
  const longWallPrompt = "Keep the camera steady while subtle sunlit movement continues. ".repeat(45);
  assert.ok(longWallPrompt.length > 2_500 && longWallPrompt.length < 6_000);
  const klingOverRes = await handleAIStudioVideoGeneration(
    post(
      {
        model: "kling_3_0",
        exploreFormat: "wall_text",
        aspectRatio: "9:16",
        durationSeconds: 5,
        prompt: longWallPrompt,
        imageReferencePurpose: "person",
        referenceImageUrls: [image],
        wallTextAutoReference: { referenceId: "wall-fixture", sourceSha256: "d".repeat(64) },
      },
      crypto.randomUUID(),
    ),
  );
  assert.equal(klingOverRes.status, 400);
  assert.match((await klingOverRes.json()).error, /prompt is too long|2,500/i);
  assert.equal(reservations.length, resBeforeKling, "No credits reserved when Kling 3.0 wall_text prompt exceeds 2,500 chars");

  // 3. isAutoWallText validates aspectRatio parity against autoWallTextFrame (720x1280 portrait -> rejects 16:9)
  const ratioMismatchRes = await handleAIStudioVideoGeneration(
    post(
      {
        model: "kling_3_0",
        exploreFormat: "wall_text",
        aspectRatio: "16:9",
        durationSeconds: 5,
        prompt: "Hold steady at the desk while soft sunlight drifts across the table.",
        imageReferencePurpose: "person",
        referenceImageUrls: [image],
        wallTextAutoReference: { referenceId: "wall-fixture", sourceSha256: "d".repeat(64) },
      },
      crypto.randomUUID(),
    ),
  );
  assert.equal(ratioMismatchRes.status, 400);
  assert.match((await ratioMismatchRes.json()).error, /aspect ratio/i);
  assert.equal(reservations.length, resBeforeKling, "No credits reserved on Wall Text aspect ratio mismatch");

  // 4. handleAIStudioVideoStatus sanitizes failed job error via getPublicBackgroundJob
  const failedJobId = "88888888-8888-4888-8888-888888888881";
  statusJob = {
    id: failedJobId,
    userId: "video-owner",
    jobType: "generate_hook_video",
    projectId: "ai-studio",
    status: "failed",
    stage: "failed",
    progress: 100,
    input: { model: "kling_3_0", prompt: "Scene" },
    output: null,
    errorCode: "provider_insufficient_credits",
    errorMessage: "ReAPI upstream HTTP 402 insufficient balance token=secret-raw-leak",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  try {
    const statusRes = await handleAIStudioVideoStatus(
      new Request(`https://www.getugcpilot.com/api/ai-studio/videos/status?jobId=${failedJobId}`),
    );
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.ok, true);
    assert.equal(statusBody.job.status, "failed");
    assert.doesNotMatch(String(statusBody.job.error ?? ""), /secret-raw-leak|ReAPI|402/i);
    assert.ok(typeof statusBody.job.error === "string" && statusBody.job.error.length > 0);
  } finally {
    statusJob = null;
  }
  assert.ok(jobs.length > beforeJobs && reservations.length > beforeRes);
});

test("Track B: silent_reaction Cutout admits ReAPI models without voice/script, talking Cutout forwards DB cutoutGestureCue, and Motion Control uses DB clarityFrameSeconds", async () => {
  const prevWan = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN;
  const prevSeedance = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN = "true";
  process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
  const bgVideoUrl = "https://owned-media.example.test/reference.mp4";
  const photos3 = [1, 2, 3].map((n) => `https://owned-media.example.test/cutout-face-${n}.png`);
  mockUnifiedDbRefs.set("th-silent-cutout-01", {
    id: "th-silent-cutout-01",
    format: "talking_head",
    workflow_recipe: "cutout_avatar",
    status: "published",
    audio_url: "https://owned-media.example.test/paired-track.mp3",
    audio_duration_seconds: 12.4,
    scene_prompt: "Close studio bust shot with wide-eyed shock",
    script_json: {
      blueprint: {
        cutoutStyle: "silent_reaction",
        reactionMotionPrompt: "Slow jaw drop then point up toward screen.",
        reactionDurationSeconds: 2.5,
      },
    },
  });
  mockUnifiedDbRefs.set("th-talking-cutout-gesture", {
    id: "th-talking-cutout-gesture",
    format: "talking_head",
    workflow_recipe: "cutout_avatar",
    status: "published",
    scene_prompt: "Bright studio creator bust",
    script_json: {
      blueprint: {
        cutoutGestureCue: "Animated index finger pointing upward at top-left UI while smiling.",
      },
    },
  });
  mockUnifiedDbRefs.set("hook-db-clarity-01", {
    id: "hook-db-clarity-01",
    format: "hook",
    workflow_recipe: "hook_action",
    status: "published",
    script_json: {
      blueprint: {
        clarityFrameSeconds: 1.85,
      },
    },
  });
  try {
    // 1. silent_reaction Cutout on wan_3_0, kling_3_0, seedance_2_5 (ordinary + atomic, no voiceId / hookScript / top-level prompt)
    for (const [model, reactionDur, expectedBilled] of [
      ["wan_3_0", 2.4, 3],
      ["kling_3_0", 2.2, 3],
      ["seedance_2_5", 3.1, 4],
    ]) {
      for (const atomic of [false, true]) {
        let frozen;
        const response = await handleAIStudioVideoGeneration(
          new Request("https://www.getugcpilot.com/api/ai-studio/videos/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
            body: JSON.stringify({
              model,
              exploreFormat: "hook",
              workflow: "talking_head",
              referenceId: "th-silent-cutout-01",
              aspectRatio: "9:16",
              resolution: "720p",
              imageReferencePurpose: "person",
              referenceImageUrls: photos3,
              talkingHeadAvatar: {
                mode: "cutout",
                cutoutStyle: "silent_reaction",
                cutoutLayout: "center_to_bottom_left",
                cutoutOutline: false,
                cutoutEndsAtSplit: true,
                reactionDurationSeconds: reactionDur,
                reactionMotionPrompt: "Slow shocked expression pointing up at the phone.",
                usePairedAudio: true,
                textOverlayBeats: [
                  { startSec: 0, endSec: 2.5, text: "Wait for the reveal", position: "top" },
                ],
                burnCaptions: false,
                backgroundMedia: [{ assetId: videoAssetId, url: bgVideoUrl, kind: "video", durationSeconds: 2.8 }],
              },
            }),
          }),
          atomic
            ? {
                startBatch: async (batch) => {
                  frozen = batch.inputs[0];
                  return Response.json({ ok: true }, { status: 202 });
                },
              }
            : undefined,
        );
        assert.equal(response.status, 202, `${model} atomic=${atomic}: ${await response.clone().text()}`);
        frozen ??= jobs.at(-1).input;
        assert.equal(frozen.model, model);
        assert.equal(frozen.provider, "reapi");
        assert.equal(frozen.resolution, "720p");
        assert.equal(frozen.generateAudio, false);
        assert.equal(frozen.durationSeconds, expectedBilled);
        assert.equal(frozen.referenceImageUrls.length, 3);
        assert.equal(frozen.talkingHeadAvatar.cutoutStyle, "silent_reaction");
        assert.equal(frozen.talkingHeadAvatar.reactionDurationSeconds, reactionDur);
        assert.equal(frozen.talkingHeadAvatar.cutoutEndsAtSplit, true);
        assert.equal(frozen.talkingHeadAvatar.referenceId, "th-silent-cutout-01");
        assert.equal(frozen.talkingHeadAvatar.usePairedAudio, true);
        assert.equal(frozen.talkingHeadAvatar.pairedAudioUrl, "https://owned-media.example.test/paired-track.mp3");
        assert.equal(frozen.talkingHeadAvatar.textOverlayBeats.length, 1);
      }
    }

    // 2. Negative guards reject unsupported silent_reaction model / mode / bad beats before credits
    const beforeRes = reservations.length;
    for (const badBody of [
      {
        model: "heygen_avatar_6",
        exploreFormat: "hook",
        workflow: "talking_head",
        imageReferencePurpose: "person",
        referenceImageUrls: [image],
        talkingHeadAvatar: {
          mode: "cutout",
          cutoutStyle: "silent_reaction",
          backgroundMedia: [{ assetId: videoAssetId, url: bgVideoUrl, kind: "video" }],
        },
      },
      {
        model: "wan_3_0",
        exploreFormat: "hook",
        workflow: "talking_head",
        imageReferencePurpose: "person",
        referenceImageUrls: [image],
        talkingHeadAvatar: {
          mode: "full",
          cutoutStyle: "silent_reaction",
          backgroundMedia: [{ assetId: videoAssetId, url: bgVideoUrl, kind: "video" }],
        },
      },
      {
        model: "wan_3_0",
        exploreFormat: "hook",
        workflow: "talking_head",
        imageReferencePurpose: "person",
        referenceImageUrls: [image],
        talkingHeadAvatar: {
          mode: "cutout",
          cutoutStyle: "silent_reaction",
          backgroundMedia: [],
        },
      },
      {
        model: "wan_3_0",
        exploreFormat: "hook",
        workflow: "talking_head",
        imageReferencePurpose: "person",
        referenceImageUrls: [image],
        talkingHeadAvatar: {
          mode: "cutout",
          cutoutStyle: "silent_reaction",
          reactionDurationSeconds: 9,
          backgroundMedia: [{ assetId: videoAssetId, url: bgVideoUrl, kind: "video" }],
        },
      },
    ]) {
      const rejected = await handleAIStudioVideoGeneration(
        new Request("https://www.getugcpilot.com/api/ai-studio/videos/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify(badBody),
        }),
      );
      assert.equal(rejected.status, 400);
    }
    assert.equal(reservations.length, beforeRes, "Rejected silent_reaction requests must not reserve credits");

    // 3. Talking Cutout (heygen_avatar_6) extracts cutoutGestureCue from DB blueprint into job input
    const talkingCutoutRes = await handleAIStudioVideoGeneration(
      post(
        {
          model: "heygen_avatar_6",
          exploreFormat: "hook",
          workflow: "talking_head",
          referenceId: "th-talking-cutout-gesture",
          aspectRatio: "9:16",
          resolution: "1080p",
          imageReferencePurpose: "person",
          referenceImageUrls: [image],
          talkingHeadAvatar: {
            mode: "cutout",
            voiceId: "voice-test-1",
            hookScript: "Watch what happens when you click generate.",
            cutoutLayout: "bottom_right_fixed",
            burnCaptions: true,
            backgroundMedia: [{ assetId: videoAssetId, url: bgVideoUrl, kind: "video" }],
          },
        },
        crypto.randomUUID(),
      ),
    );
    assert.equal(talkingCutoutRes.status, 202, await talkingCutoutRes.clone().text());
    const talkingCutoutJob = jobs.at(-1).input;
    assert.equal(talkingCutoutJob.provider, "heygen");
    assert.equal(talkingCutoutJob.generateAudio, true);
    assert.equal(
      talkingCutoutJob.talkingHeadAvatar.cutoutGestureCue,
      "Animated index finger pointing upward at top-left UI while smiling.",
    );

    // 3b. MAGI-2 Talking Cutout skips voiceId, sets provider="reapi", bills 2 cr/s (4..30s), and keeps gesture cues
    const magiCutoutRes = await handleAIStudioVideoGeneration(
      post(
        {
          model: "magi_2",
          exploreFormat: "hook",
          workflow: "talking_head",
          referenceId: "th-talking-cutout-gesture",
          aspectRatio: "9:16",
          resolution: "1080p",
          imageReferencePurpose: "person",
          referenceImageUrls: [image],
          talkingHeadAvatar: {
            mode: "cutout",
            cutoutStyle: "talking",
            voiceId: "",
            hookScript: "Watch what happens when you click generate.",
            cutoutLayout: "bottom_right_fixed",
            burnCaptions: true,
            backgroundMedia: [{ assetId: videoAssetId, url: bgVideoUrl, kind: "video" }],
          },
        },
        crypto.randomUUID(),
      ),
    );
    assert.equal(magiCutoutRes.status, 202, await magiCutoutRes.clone().text());
    const magiCutoutJob = jobs.at(-1).input;
    assert.equal(magiCutoutJob.model, "magi_2");
    assert.equal(magiCutoutJob.provider, "reapi");
    assert.equal(magiCutoutJob.generateAudio, true);
    assert.equal(magiCutoutJob.durationSeconds, 4);
    assert.equal(magiCutoutJob.talkingHeadAvatar.cutoutOutline, false);
    assert.equal(magiCutoutJob.talkingHeadAvatar.voiceSpeed, 1);
    assert.match(magiCutoutJob.hookIdea, /^Talking Head MAGI-2 \(cutout\)/);
    assert.equal(
      magiCutoutJob.talkingHeadAvatar.cutoutGestureCue,
      "Animated index finger pointing upward at top-left UI while smiling.",
    );

    // 3b-voice. MAGI-2 Talking Cutout accepts an optional 20s MP3 voice reference (2..30s) and ignores stale voiceSpeed
    const prevAudioDur = fixtureAudioDuration;
    fixtureAudioDuration = 20;
    try {
      const magiVoiceRes = await handleAIStudioVideoGeneration(
        post(
          {
            model: "magi_2",
            exploreFormat: "hook",
            workflow: "talking_head",
            referenceId: "th-talking-cutout-gesture",
            aspectRatio: "9:16",
            resolution: "1080p",
            imageReferencePurpose: "person",
            referenceImageUrls: [image],
            referenceAudioUrls: ["https://owned-media.example.test/reference.mp3"],
            referenceAudioAssetIds: [audioAssetId],
            talkingHeadAvatar: {
              mode: "cutout",
              cutoutStyle: "talking",
              voiceId: "",
              voiceSpeed: 1.2,
              hookScript: "Watch what happens when you click generate.",
              cutoutLayout: "bottom_right_fixed",
              burnCaptions: true,
              backgroundMedia: [{ assetId: videoAssetId, url: bgVideoUrl, kind: "video" }],
            },
          },
          crypto.randomUUID(),
        ),
      );
      assert.equal(magiVoiceRes.status, 202, await magiVoiceRes.clone().text());
      const magiVoiceJob = jobs.at(-1).input;
      assert.equal(magiVoiceJob.model, "magi_2");
      assert.equal(magiVoiceJob.provider, "reapi");
      assert.deepEqual(magiVoiceJob.referenceAudioUrls, ["https://owned-media.example.test/reference.mp3"]);
      assert.deepEqual(magiVoiceJob.referenceAudioDurationSeconds, [20]);
      assert.equal(magiVoiceJob.talkingHeadAvatar.voiceSpeed, 1);
    } finally {
      fixtureAudioDuration = prevAudioDur;
    }

    // 3b. 3-version MAGI-2 Talking Cutout submits 3 parallel jobs cleanly without requiring ElevenLabs voiceId
    const jobsBefore3v = jobs.length;
    const magiCutout3vRes = await handleAIStudioVideoGeneration(
      post(
        {
          model: "magi_2",
          exploreFormat: "hook",
          workflow: "talking_head",
          referenceId: "th-aya-cutout-01",
          aspectRatio: "9:16",
          resolution: "1080p",
          quantity: 3,
          imageReferencePurpose: "person",
          referenceImageUrls: [image],
          talkingHeadAvatar: {
            mode: "cutout",
            cutoutStyle: "talking",
            cutoutLayout: "bottom_right_fixed",
            burnCaptions: true,
            voiceId: "",
            hookScript: "Fallback hook.",
            variants: [
              { label: "V1", angle: "Pain", hookScript: "Stop wasting hours on manual edits today." },
              { label: "V2", angle: "Speed", hookScript: "Ship finished UGC demos in minutes now." },
              { label: "V3", angle: "Proof", hookScript: "Watch how clean this cutout workflow is." },
            ],
            backgroundMedia: [{ assetId: videoAssetId, url: bgVideoUrl, kind: "video", durationSeconds: 8 }],
          },
        },
        crypto.randomUUID(),
      ),
    );
    assert.equal(magiCutout3vRes.status, 202, await magiCutout3vRes.clone().text());
    assert.equal(jobs.length - jobsBefore3v, 3);
    for (const entry of jobs.slice(-3)) {
      assert.equal(entry.input.model, "magi_2");
      assert.equal(entry.input.provider, "reapi");
      assert.equal(entry.input.talkingHeadAvatar.voiceId, "");
      assert.equal(entry.input.talkingHeadAvatar.cutoutOutline, false);
    }

    // 4. Motion Control Hook passes DB blueprint clarityFrameSeconds into resolveMotionControlSceneTimeSeconds
    const mcRes = await handleAIStudioVideoGeneration(
      post(
        {
          model: "kling_motion_control",
          exploreFormat: "hook",
          referenceId: "hook-db-clarity-01",
          useGalleryVideoReference: true,
          aspectRatio: "9:16",
          resolution: "720p",
          imageReferencePurpose: "person",
          referenceImageUrls: [image],
          generateAudio: false,
        },
        crypto.randomUUID(),
      ),
    );
    assert.equal(mcRes.status, 202, await mcRes.clone().text());
    const mcJob = jobs.at(-1).input;
    assert.equal(mcJob.model, "kling_motion_control");
    assert.equal(mcJob.provider, "reapi");
    assert.equal(mcJob.motionControlSceneTimeSeconds, 1.85);
  } finally {
    mockUnifiedDbRefs.clear();
    if (prevWan === undefined) delete process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN;
    else process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN = prevWan;
    if (prevSeedance === undefined) delete process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE;
    else process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = prevSeedance;
  }
});
