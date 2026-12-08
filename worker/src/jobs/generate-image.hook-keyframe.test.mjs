import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { beforeEach, mock, test } from "node:test";
import sharp from "sharp";
import { hookKeyframeGenerationInputKey, hookKeyframePromptSha256, hookKeyframeSnapshotKey } from "../../dist/lib/hook-keyframe-generation-contract.js";
import { creatorSceneCanonicalUrl, verifyCreatorSceneDelivery } from "../../dist/lib/creator-scene-delivery.js";
import creatorFrames from "../../dist/lib/creator-source-frames.json" with { type: "json" };
import { assertImageOutputAspectRatio } from "../../dist/lib/image-output.js";
const local = file => new URL(file, import.meta.url);
const calls = [], storedImage = Buffer.from("generated fixture pixels"); let existingOutput;
const googleOutput = await sharp({ create: { width: 90, height: 160, channels: 3, background: "#7c6654" } }).png().toBuffer();
let stageObjects, allowOpenRouterFixture;
const sceneFixtureBytes = Buffer.alloc(40);
Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(sceneFixtureBytes, 0);
sceneFixtureBytes.write("IHDR", 12, "ascii");
sceneFixtureBytes.writeUInt32BE(720, 16);
sceneFixtureBytes.writeUInt32BE(1280, 20);
const sceneFixtureSha = createHash("sha256").update(sceneFixtureBytes).digest("hex");
mock.method(globalThis, "fetch", async (url, init) => {
  assert.ok(allowOpenRouterFixture, "No paid providers, database or storage network calls");
  assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(init.method, "POST");
  const request = JSON.parse(init.body);
  calls.push({ openRouter: request });
  return Response.json({ id: "openrouter-fixture", model: request.model, choices: [{ message: {
    images: [{ image_url: { url: `data:image/png;base64,${googleOutput.toString("base64")}` } }],
  } }] });
});
mock.module(local("../../dist/lib/private-media.js"), { namedExports: { resolveOwnedPrivateMediaUrl: async (url, owner) => { calls.push({ resolved: url, owner }); return url; }, workerMediaReadUrl: async () => assert.fail("Unexpected slideshow face swap media read") } });
mock.module(local("../../dist/lib/reference-image-download.js"), { namedExports: {
  downloadReferenceImageBytes: async () => assert.fail("Staged images must use the verified reference context"),
  downloadReferenceImageContext: async urls => urls.map((url, index) => ({ url, buffer: index === 0 ? sceneFixtureBytes : Buffer.from(`person-photo-${index}`), contentType: "image/png" })),
} });
const routerImages = await import("../../dist/lib/openrouter-gemini-image.js");
mock.module(local("../../dist/lib/openrouter-gemini-image.js"), { namedExports: {
  ...routerImages,
  generateOpenRouterGeminiHookKeyframe: async params => {
    if (params.model) return routerImages.generateOpenRouterGeminiHookKeyframe(params);
    calls.push({ openrouterHookKeyframe: params });
    return { buffer: storedImage, model: "google/gemini-3-pro-image", requestId: "or-hook-1" };
  },
  performOpenRouterFaceSwap: async () => assert.fail("Wrong provider"),
} });
mock.module(local("../../dist/lib/openai-image.js"), { namedExports: {
  SLIDESHOW_IMAGE_MODEL: "gpt-fixture",
  SLIDESHOW_FLARE_IMAGE_MODEL: "flare-fixture",
  GPT_IMAGE_2_6_FLARE_MODEL: "gpt-image-2.6-flare",
  GPT_IMAGE_2_6_SUNBURST_MODEL: "gpt-image-2.6-sunburst",
  generateOpenAiImageBuffer: async () => assert.fail("Wrong provider"),
} });
mock.module("@google/genai", { namedExports: { GoogleGenAI: class {
  interactions = { create: async request => {
    calls.push({ google: request });
    return { id: "google-test-image", status: "completed", output_image: { data: googleOutput.toString("base64") } };
  } };
} } });
const { generateNanoBananaStartingFrameStage, HOOK_NANO_BANANA_2_1_IMAGE_MODEL } = await import("../../dist/lib/gemini-image.js");
mock.module(local("../../dist/lib/gemini-image.js"), { namedExports: {
  generateNanoBananaStartingFrameStage, HOOK_NANO_BANANA_2_1_IMAGE_MODEL,
  GEMINI_3_PRO_IMAGE_MODEL: "gemini-3-pro-image", generateGemini3ProImageBuffer: async input => {
    calls.push({ proPaid: input }); await input.onOperationCreated("pro-operation"); await input.onOperationSucceeded("pro-operation"); return storedImage;
  },
  generateGeminiImageBuffer: async (prompt, ratio, references, hookKeyframe) => { calls.push({ paid: { prompt, ratio, references, hookKeyframe } }); return { buffer: storedImage, model: "nano-fixture", requestId: "image-operation" }; },
} });
mock.module(local("../../dist/lib/seedream-image.js"), { namedExports: { SEEDREAM_5_PRO_IMAGE_MODEL: "seedream-fixture", generateSeedreamImageBuffer: async () => assert.fail("Wrong provider") } });
mock.module(local("../../dist/lib/openrouter-seedream-image.js"), { namedExports: {
  OPENROUTER_SEEDREAM_5_5_IMAGE_MODEL: "bytedance-seed/seedream-5-5",
  generateOpenRouterSeedreamImage: async () => assert.fail("Wrong provider"),
} });
mock.module(local("../../dist/lib/image-output.js"), { namedExports: {
  assertImageOutputAspectRatio,
  AI_STUDIO_IMAGE_RATIO: "9:16", AI_STUDIO_IMAGE_RATIOS: ["9:16", "16:9", "4:5", "1:1"], getAIStudioImageDimensions: () => ({ width: 720, height: 1280 }),
  prepareAIStudioImageOutput: async (buffer, ratio, options) => { calls.push({ prepare: { ratio, options } }); return buffer; },
} });
mock.module(local("../../dist/lib/storage.js"), { namedExports: {
  getStoredObject: async key => existingOutput || stageObjects?.has(key) ? { key, url: `https://media.test/${key}` } : null,
  downloadStoredObjectBuffer: async key => stageObjects?.get(key) ?? storedImage,
  uploadBufferToStorage: async input => {
    calls.push({ upload: input.key });
    // Exercise recovery after the paid and CPU stages have been saved.
    if (stageObjects && /\/(gemini|openrouter)-image-source\.png$/.test(input.key) && !stageObjects.has(input.key)) {
      stageObjects.set(input.key, input.buffer);
      throw new Error("Fixture save acknowledgement lost");
    }
    stageObjects?.set(input.key, input.buffer);
    return { key: input.key, url: `https://media.test/${input.key}` };
  },
} });
const { runGenerateImageJob } = await import("../../dist/jobs/generate-image.js");
const context = { checkpoint: async () => {}, store: {
  reserveGenerationProviderOperation: async input => { calls.push({ reserve: input }); return { shouldSubmit: true, operation: { status: "reserved", metadata: {} } }; },
  markGenerationProviderSubmitted: async () => {}, markGenerationProviderSucceeded: async () => {}, markGenerationOutputPersisted: async () => {},
} };
function job() {
  const prompt = "Image 1 supplies the scene. Image 2 supplies the main face; Image 3 supplies supporting facial detail. Preserve the scene and edit facial appearance only.";
  const partial = { ownerId: "owner", draftId: "11111111-1111-4111-8111-111111111111", referenceId: "hook-15", sourceSha256: "a".repeat(64),
    sourceFrame: { index: 0, timeSeconds: 0, width: 720, height: 1280, sha256: "b".repeat(64) },
    personImageAssetIds: ["22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"], instructions: "Keep the scene." };
  const receipt = { ...partial, version: 1, purpose: "hook_starting_frame", promptVersion: 1, inputKey: hookKeyframeGenerationInputKey(partial), promptSha256: hookKeyframePromptSha256(prompt) };
  const scene = `https://media.test/${hookKeyframeSnapshotKey(receipt)}`;
  return { id: "hook-image-job", user_id: "owner", project_id: "hook-starting-frame", input_json: {
    generationId: "44444444-4444-4444-8444-444444444444", exploreFormat: "hook", model: "nano_banana_2", aspectRatio: "9:16", prompt,
    referenceImageUrl: scene, referenceImageUrls: [scene, "https://media.test/main.png", "https://media.test/support.png"], hookKeyframe: receipt,
  } };
}
const count = key => calls.filter(call => key in call).length;
beforeEach(() => { calls.length = 0; existingOutput = false; stageObjects = undefined; allowOpenRouterFixture = false; });
test("Hook image stage sends scene/main/support in exact order with only its compiled image instructions", async () => {
  const input = job(), output = await runGenerateImageJob(input, context), received = calls.find(call => call.paid).paid;
  assert.equal(received.prompt, input.input_json.prompt); assert.equal(received.ratio, "9:16"); assert.deepEqual(received.references, input.input_json.referenceImageUrls);
  assert.deepEqual(calls.filter(call => call.resolved).map(call => ({ url: call.resolved, owner: call.owner })), input.input_json.referenceImageUrls.map(url => ({ url, owner: "owner" })));
  assert.deepEqual(calls.find(call => call.prepare).prepare.options, { preserveComposition: true });
  assert.deepEqual(output.hookKeyframe, input.input_json.hookKeyframe); assert.equal(output.model, "nano_banana_2"); assert.equal(output.effectivePrompt, received.prompt);
  assert.equal(count("paid"), 1); assert.equal(count("reserve"), 1);
});

test("private creator scene links are freshly signed for both Gemini paths while durable jobs retain canonical provenance", async () => {
  process.env.CREATOR_REFERENCE_SIGNING_SECRET = "a-private-test-secret-with-at-least-32-characters";
  for (const version of [2, 3, 5]) for (const model of ["nano_banana_2", "gemini_3_pro"]) {
    calls.length = 0;
    const input = job(), body = input.input_json;
    body.model = model; body.hookKeyframe.version = version; body.hookKeyframe.imageModel = model;
    body.hookKeyframe.promptVersion = version === 5 ? 7 : 4; body.hookKeyframe.referenceId = "creator-account-1-01";
    if (version === 3) {
      const frame = creatorFrames.frames.find(row => row.referenceId === body.hookKeyframe.referenceId);
      body.hookKeyframe.sourceSha256 = frame.sourceSha256;
      body.hookKeyframe.sourceFrame = { index: frame.index, timeSeconds: frame.timeSeconds, width: frame.width, height: frame.height, sha256: frame.sha256 };
    }
    if (version === 5) {
      const receipt = body.hookKeyframe;
      receipt.preparationInputKey = JSON.stringify({ version: 4, ownerId: receipt.ownerId, draftId: receipt.draftId, referenceId: receipt.referenceId, sourceSha256: receipt.sourceSha256, sourceFrame: receipt.sourceFrame, imageAssetIds: receipt.personImageAssetIds, instructions: receipt.instructions, imageModel: model });
    }
    body.hookKeyframe.inputKey = hookKeyframeGenerationInputKey(body.hookKeyframe);
    body.referenceImageUrl = body.referenceImageUrls[0] = creatorSceneCanonicalUrl(body.hookKeyframe);
    const canonical = body.referenceImageUrl;
    await runGenerateImageJob(input, context);
    const received = model === "nano_banana_2" ? calls.find(call => call.paid).paid.references : calls.find(call => call.proPaid).proPaid.referenceImageUrls;
    assert.ok(verifyCreatorSceneDelivery(new URL(received[0])));
    assert.deepEqual(received.slice(1), body.referenceImageUrls.slice(1));
    assert.equal(body.referenceImageUrl, canonical); assert.equal(new URL(body.referenceImageUrl).search, "");
  }
  delete process.env.CREATOR_REFERENCE_SIGNING_SECRET;
});
test("Wall starting-image jobs accept the same verified scene/person contract from their own workflow", async () => {
  const input = job(); input.input_json.exploreFormat = "wall_text";
  const output = await runGenerateImageJob(input, context);
  assert.deepEqual(output.hookKeyframe, input.input_json.hookKeyframe);
  assert.equal(count("paid"), 1); assert.equal(count("reserve"), 1);
});
test("altered, incompatible or collided input roles fail before any provider reservation", async () => {
  for (const change of [{ model: "gpt_image" }, { exploreFormat: "slideshow" }, { prompt: "Unbound prompt" }, { aspectRatio: "4:5" },
    { hookKeyframe: null }, { slideshowReferenceContract: {} }, { characterSource: "ugc-pilot-characters" }, { additionalReferenceStartIndex: 2 },
    { subjectReferenceIndex: 2 }, { slideshowBusinessContext: {} }, { regenerationReferenceIndex: 2 }]) {
    const input = job(); Object.assign(input.input_json, change); await assert.rejects(runGenerateImageJob(input, context));
  }
  const foreign = job(); foreign.user_id = "other"; await assert.rejects(runGenerateImageJob(foreign, context));
  const swapped = job(); swapped.input_json.referenceImageUrls.reverse(); await assert.rejects(runGenerateImageJob(swapped, context));
  const stale = job(); stale.input_json.referenceImageUrls[0] = stale.input_json.referenceImageUrl = "https://media.test/unbound-scene.png";
  await assert.rejects(runGenerateImageJob(stale, context));
  assert.equal(count("reserve"), 0); assert.equal(count("paid"), 0);
});
test("complete Hook image provenance and ordered identity references are included in the durable provider fingerprint", async () => {
  const input = job(); await runGenerateImageJob(input, context);
  const original = calls.find(call => call.reserve).reserve.requestFingerprint;
  const receipt = input.input_json.hookKeyframe; receipt.personImageAssetIds.reverse(); receipt.inputKey = hookKeyframeGenerationInputKey(receipt);
  const urls = input.input_json.referenceImageUrls; [urls[1], urls[2]] = [urls[2], urls[1]];
  await runGenerateImageJob(input, context);
  assert.notEqual(calls.filter(call => call.reserve).at(-1).reserve.requestFingerprint, original);
});
test("recovering an already stored starting image preserves its receipt without a second provider submission", async () => {
  existingOutput = true; const input = job(), output = await runGenerateImageJob(input, context);
  assert.deepEqual(output.hookKeyframe, input.input_json.hookKeyframe); assert.equal(output.generationId, input.input_json.generationId);
  assert.equal(count("reserve"), 0); assert.equal(count("paid"), 0); assert.equal(count("upload"), 0);
});

test("only new Hook V2 jobs opt into bound labels and verified scene bytes; legacy wire requests and recovery remain unchanged", async () => {
  const legacy = job();
  await runGenerateImageJob(legacy, context);
  const legacyRequest = calls.find(call => call.paid).paid;
  assert.equal(legacyRequest.hookKeyframe, undefined);
  const legacyFingerprint = calls.find(call => call.reserve).reserve.requestFingerprint;
  calls.length = 0;
  const upgraded = job(); upgraded.input_json.hookKeyframe.promptVersion = 2;
  await runGenerateImageJob(upgraded, context);
  assert.deepEqual(calls.find(call => call.paid).paid.hookKeyframe, upgraded.input_json.hookKeyframe);
  assert.notEqual(calls.find(call => call.reserve).reserve.requestFingerprint, legacyFingerprint);
  calls.length = 0; existingOutput = true;
  await runGenerateImageJob(legacy, context);
  assert.equal(count("paid"), 0); assert.equal(count("reserve"), 0);
});

test("new model-aware Pro and Flash jobs route separately and bind model, role contract and edge policy", async () => {
  for (const promptVersion of [2, 3, 4]) {
  for (const model of ["gemini_3_pro", "nano_banana_2"]) {
    calls.length = 0;
    const input = job(); input.input_json.model = model;
    const receipt = input.input_json.hookKeyframe;
    receipt.version = 2; receipt.promptVersion = promptVersion; receipt.imageModel = model;
    receipt.inputKey = hookKeyframeGenerationInputKey(receipt);
    const output = await runGenerateImageJob(input, context);
    if (model === "gemini_3_pro") {
      assert.equal(count("paid"), 0); assert.equal(count("proPaid"), 1);
      assert.deepEqual(calls.find(call => call.proPaid).proPaid.hookKeyframe, receipt);
      assert.deepEqual(calls.find(call => call.proPaid).proPaid.referenceImageUrls, input.input_json.referenceImageUrls);
    } else { assert.equal(count("paid"), 1); assert.equal(count("proPaid"), 0); assert.deepEqual(calls.find(call => call.paid).paid.hookKeyframe, receipt); }
    assert.deepEqual(calls.find(call => call.prepare).prepare.options, { preserveComposition: true, cropNearRatioPadding: true });
    assert.equal(output.model, model);
  }
  }
});


test("v4 private full recreation signs both opening and clarity before provider submission", async () => {
  process.env.CREATOR_REFERENCE_SIGNING_SECRET = "a-private-test-secret-with-at-least-32-characters";
  try {
    for (const model of ["nano_banana_2", "gemini_3_pro"]) {
      calls.length = 0;
      const input = job(), body = input.input_json, frame = creatorFrames.frames.find(f => f.index > 0);
      body.model = model;
      const receipt = body.hookKeyframe;
      Object.assign(receipt, { version: 4, imageModel: model, promptVersion: 5, referenceId: frame.referenceId, sourceSha256: frame.sourceSha256,
        sourceFrame: { index: frame.index, timeSeconds: frame.timeSeconds, width: frame.width, height: frame.height, sha256: frame.sha256 },
        animationOpeningFrame: { index: 0, timeSeconds: 0, sha256: "c".repeat(64), width: frame.width, height: frame.height } });
      receipt.preparationInputKey = JSON.stringify({version:3,ownerId:receipt.ownerId,draftId:receipt.draftId,referenceId:receipt.referenceId,sourceSha256:receipt.sourceSha256,sourceFrame:receipt.sourceFrame,imageAssetIds:receipt.personImageAssetIds,instructions:receipt.instructions,imageModel:model});
      receipt.inputKey = hookKeyframeGenerationInputKey(receipt);
      body.referenceImageUrl = creatorSceneCanonicalUrl(receipt, "opening");
      body.referenceImageUrls = [body.referenceImageUrl, creatorSceneCanonicalUrl(receipt), "https://media.test/main.png", "https://media.test/support.png"];
      const canonical = [...body.referenceImageUrls];
      await runGenerateImageJob(input, context);
      const received = model === "nano_banana_2" ? calls.find(call => call.paid).paid.references : calls.find(call => call.proPaid).proPaid.referenceImageUrls;
      assert.equal(verifyCreatorSceneDelivery(new URL(received[0])).frameSha256, receipt.animationOpeningFrame.sha256);
      assert.equal(verifyCreatorSceneDelivery(new URL(received[1])).frameSha256, frame.sha256);
      assert.deepEqual(received.slice(2), canonical.slice(2));
      assert.deepEqual(body.referenceImageUrls, canonical, "Frozen job retains unsigned canonical inputs");
    }
  } finally { delete process.env.CREATOR_REFERENCE_SIGNING_SECRET; }
});


test("historical Nano Banana 2.1 jobs keep their original direct route and receipt",async()=>{
 calls.length=0;const input=job(),body=input.input_json,r=body.hookKeyframe;
 body.model=r.imageModel="nano_banana_2_1";r.version=5;r.promptVersion=7;
 r.preparationInputKey=JSON.stringify({version:4,ownerId:r.ownerId,draftId:r.draftId,referenceId:r.referenceId,sourceSha256:r.sourceSha256,sourceFrame:r.sourceFrame,imageAssetIds:r.personImageAssetIds,instructions:r.instructions,imageModel:r.imageModel});r.inputKey=hookKeyframeGenerationInputKey(r);
 const output=await runGenerateImageJob(input,context);assert.equal(output.model,"nano_banana_2_1");assert.equal(output.hookKeyframe.imageModel,"nano_banana_2_1");
 assert.ok(calls.some(c=>c.paid));assert.deepEqual(calls.find(c=>c.paid).paid.references,body.referenceImageUrls);
});

function nanoBananaStage2Job(referenceOptions) {
  const input = job();
  const body = input.input_json;
  const receipt = body.hookKeyframe;
  Object.assign(body, { model: "nano_banana_2_1", startingFramePipelineVersion: 2, startingFrameTextCleanup: true,
    startingFrameIdentityPhotos: "full", startingFrameIdentityHairColor: true });
  Object.assign(receipt, {
    version: 5, promptVersion: 9, imageModel: body.model, referenceOptions,
    sourceFrame: { ...receipt.sourceFrame, sha256: sceneFixtureSha },
    personImageAssetIds: [1, 2, 3, 4, 5].map(index => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`),
  });
  receipt.preparationInputKey = JSON.stringify({ version: 4, ownerId: receipt.ownerId, draftId: receipt.draftId,
    referenceId: receipt.referenceId, sourceSha256: receipt.sourceSha256, sourceFrame: receipt.sourceFrame,
    imageAssetIds: receipt.personImageAssetIds, instructions: receipt.instructions, referenceOptions, imageModel: body.model });
  receipt.inputKey = hookKeyframeGenerationInputKey(receipt);
  body.referenceImageUrl = `https://media.test/${hookKeyframeSnapshotKey(receipt)}`;
  body.referenceImageUrls = [body.referenceImageUrl, ...receipt.personImageAssetIds.map(id => `https://media.test/${id}.png`)];
  return input;
}

test("Nano Banana Stage 2 sends the exact opening plus five whole portraits at 2K and recovers without resubmission", async (t) => {
  const oldKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "no-network-fixture";
  t.after(() => { if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey; });
  stageObjects = new Map();
  const input = nanoBananaStage2Job({ background: "source", outfit: "source", hairstyle: "source" });
  const reservations = new Map();
  const recoveryContext = { ...context, store: { ...context.store, reserveGenerationProviderOperation: async params => {
    calls.push({ reserve: params });
    const previous = reservations.get(params.operationKey);
    if (previous) assert.equal(params.requestFingerprint, previous.requestFingerprint);
    else reservations.set(params.operationKey, params);
    return { shouldSubmit: !previous, operation: { status: "reserved", metadata: params.metadata } };
  } } };
  await assert.rejects(runGenerateImageJob(input, recoveryContext), /completed image stages are saved/);
  const output = await runGenerateImageJob(input, recoveryContext);
  assert.equal(count("google"), 1);
  assert.equal(count("paid") + count("openrouterHookKeyframe"), 0);
  const request = calls.find(call => call.google).google;
  assert.equal(request.model, "gemini-nano-banana-2.1");
  assert.deepEqual(request.response_format, { aspect_ratio: "9:16", image_size: "2K", type: "image" });
  assert.deepEqual(request.input.filter(part => part.type === "image").map(part => part.data),
    [sceneFixtureBytes, ...[1, 2, 3, 4, 5].map(index => Buffer.from(`person-photo-${index}`))]
      .map(bytes => bytes.toString("base64")));
  const prompt = request.input.at(-1).text;
  assert.match(prompt, /Image 2 is the influencer's photo, supplied whole and unmodified\. It decides the face/);
  assert.match(prompt, /Images 3 through 6/);
  assert.match(prompt, /visible hair color of the main influencer in Image 2/);
  assert.match(prompt, /Keep Image 1's hairstyle, length, parting, texture, volume/);
  assert.match(prompt, /Supporting photos do not choose the color/);
  assert.deepEqual([...reservations.keys()], ["gemini-image", "gemini-image-identity-v1", "gemini-image-harmonize-v1"]);
  assert.ok([...reservations.values()].every(params => params.provider === "gemini"));
  assert.deepEqual(output.hookKeyframe, input.input_json.hookKeyframe);
  assert.equal(output.model, "nano_banana_2_1");
});

test("new Nano Banana Stage 2 uses OpenRouter, including after recovery", async (t) => {
  const previousKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "openrouter-test-only";
  t.after(() => { if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = previousKey; });
  allowOpenRouterFixture = true;
  stageObjects = new Map();
  const input = nanoBananaStage2Job({ background: "source", outfit: "source", hairstyle: "source" });
  input.input_json.provider = "openrouter";
  const operations = new Map();
  const recoveryContext = { ...context, store: { ...context.store, reserveGenerationProviderOperation: async params => {
    const previous = operations.get(params.operationKey);
    if (previous) assert.equal(params.requestFingerprint, previous.requestFingerprint);
    else operations.set(params.operationKey, params);
    return { shouldSubmit: !previous, operation: { status: "reserved", metadata: params.metadata } };
  } } };
  await assert.rejects(runGenerateImageJob(input, recoveryContext), /completed image stages are saved/);
  const output = await runGenerateImageJob(input, recoveryContext);
  assert.equal(count("openRouter"), 1);
  assert.equal(count("google") + count("paid"), 0);
  const request = calls.find(call => call.openRouter).openRouter;
  assert.equal(request.model, "google/gemini-nano-banana-2.1");
  assert.deepEqual(request.image_config, { aspect_ratio: "9:16", image_size: "2K" });
  const [prompt, ...images] = request.messages[0].content;
  assert.deepEqual(images.map(part => Buffer.from(part.image_url.url.split(",")[1], "base64")),
    [sceneFixtureBytes, ...[1, 2, 3, 4, 5].map(index => Buffer.from(`person-photo-${index}`))]);
  assert.match(prompt.text, /It decides the face/);
  assert.match(prompt.text, /visible hair color of the main influencer in Image 2/);
  assert.match(prompt.text, /Keep Image 1's hairstyle, length, parting, texture, volume/);
  assert.match(prompt.text, /Images 3 through 6/);
  assert.deepEqual([...operations.keys()], ["openrouter-image", "openrouter-image-identity-v1", "openrouter-image-harmonize-v1"]);
  assert.ok([...operations.values()].every(params => params.provider === "openrouter"));
  assert.deepEqual(output.hookKeyframe, input.input_json.hookKeyframe);
});

test("new Gemini Flash starting frames use OpenRouter with the verified scene and original 1K setting", async (t) => {
  const previousKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "openrouter-test-only";
  t.after(() => { if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = previousKey; });
  allowOpenRouterFixture = true;
  const input = nanoBananaStage2Job({ background: "source", outfit: "source", hairstyle: "source" });
  const body = input.input_json, receipt = body.hookKeyframe;
  body.model = receipt.imageModel = "nano_banana_2";
  body.provider = "openrouter";
  delete body.startingFramePipelineVersion;
  delete body.startingFrameTextCleanup;
  delete body.startingFrameIdentityPhotos;
  delete body.startingFrameIdentityHairColor;
  body.startingFrameHarmonizer = true;
  receipt.personImageAssetIds.pop();
  body.referenceImageUrls.pop();
  receipt.preparationInputKey = JSON.stringify({ ...JSON.parse(receipt.preparationInputKey), imageAssetIds: receipt.personImageAssetIds, imageModel: body.model });
  receipt.inputKey = hookKeyframeGenerationInputKey(receipt);
  await runGenerateImageJob(input, context);
  const request = calls.find(call => call.openRouter).openRouter;
  assert.equal(count("openRouter"), 1);
  assert.equal(count("google") + count("paid"), 0);
  assert.equal(request.model, "google/gemini-3.1-flash-image");
  assert.deepEqual(request.image_config, { aspect_ratio: "9:16", image_size: "1K" });
  const [prompt, ...images] = request.messages[0].content;
  assert.match(prompt.text, /IMAGE INPUT ORDER/);
  assert.deepEqual(images.map(part => Buffer.from(part.image_url.url.split(",")[1], "base64")),
    [sceneFixtureBytes, ...[1, 2, 3, 4].map(index => Buffer.from(`person-photo-${index}`))]);
});

test("ordinary Nano Banana image jobs use OpenRouter at 1K with an optional source image", async (t) => {
  const previousKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "openrouter-test-only";
  t.after(() => { if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = previousKey; });
  allowOpenRouterFixture = true;
  for (const withReference of [false, true]) {
    const input = job();
    input.input_json.provider = "openrouter";
    delete input.input_json.hookKeyframe;
    delete input.input_json.exploreFormat;
    delete input.input_json.referenceImageUrls;
    if (!withReference) delete input.input_json.referenceImageUrl;
    await runGenerateImageJob(input, context);
    const request = calls.findLast(call => call.openRouter).openRouter;
    assert.equal(request.model, "google/gemini-nano-banana-2.1");
    assert.deepEqual(request.image_config, { aspect_ratio: "9:16", image_size: "1K" });
    const [prompt, ...images] = request.messages[0].content;
    assert.equal(prompt.text, input.input_json.prompt);
    assert.equal(images.length, withReference ? 1 : 0);
  }
  assert.equal(count("openRouter"), 2);
  assert.equal(count("google") + count("paid"), 0);
});

test("historical direct Nano Banana still honors the explicit full-hairstyle override with two stages", async () => {
  const input = nanoBananaStage2Job({ background: "source", outfit: "source", hairstyle: "photo" });
  await runGenerateImageJob(input, context);
  const [scene, identity] = calls.filter(call => call.google).map(call => call.google);
  assert.equal(count("google"), 2);
  assert.match(scene.input.at(-1).text, /HAIRSTYLE: Use Image2's hairstyle, hair color/);
  assert.doesNotMatch(identity.input.at(-1).text, /Recolor only the existing visible hair/);
  assert.equal(identity.input[0].data, (await sharp(googleOutput).png().toBuffer()).toString("base64"));
  assert.ok(calls.some(call => call.reserve?.operationKey === "gemini-image-scene-v1"));
});

test("the whole-photo identity mode is rejected unless the saved request is a version 2 Gemini starting frame", async () => {
  const input = job(), body = input.input_json;
  body.hookKeyframe.version = 5; body.hookKeyframe.imageModel = "gemini_3_pro"; body.hookKeyframe.promptVersion = 9;
  body.hookKeyframe.preparationInputKey = JSON.stringify({ version: 4, ownerId: body.hookKeyframe.ownerId, draftId: body.hookKeyframe.draftId,
    referenceId: body.hookKeyframe.referenceId, sourceSha256: body.hookKeyframe.sourceSha256, sourceFrame: body.hookKeyframe.sourceFrame,
    imageAssetIds: body.hookKeyframe.personImageAssetIds, instructions: body.hookKeyframe.instructions, imageModel: "gemini_3_pro" });
  body.hookKeyframe.inputKey = hookKeyframeGenerationInputKey(body.hookKeyframe);
  body.model = "gemini_3_pro"; body.provider = "openrouter"; body.startingFrameIdentityPhotos = "full";
  await assert.rejects(() => runGenerateImageJob(input, context), error => error.constructor.name === "ProviderRequestNotSubmittedError" && /identity photo mode/.test(error.message));
  assert.equal(count("paid") + count("proPaid") + count("reserve"), 0);
  body.startingFramePipelineVersion = 2; body.startingFrameIdentityPhotos = "crops";
  await assert.rejects(() => runGenerateImageJob(input, context), error => /identity photo mode/.test(error.message));
  assert.equal(count("paid") + count("proPaid") + count("reserve"), 0);
});

test("v2 Gemini starting-frame jobs freeze and forward whole-photo and hair-color modes independently", async () => {
  const makeV2OpenRouterJob = (withFullPhotos, withIdentityHairColor = false) => {
    const input = job(), body = input.input_json, r = body.hookKeyframe;
    r.version = 5; r.imageModel = "gemini_3_pro"; r.promptVersion = 9;
    r.sourceFrame = { index: 0, timeSeconds: 0, width: 720, height: 1280, sha256: sceneFixtureSha };
    r.preparationInputKey = JSON.stringify({
      version: 4, ownerId: r.ownerId, draftId: r.draftId, referenceId: r.referenceId,
      sourceSha256: r.sourceSha256, sourceFrame: r.sourceFrame,
      imageAssetIds: r.personImageAssetIds, instructions: r.instructions, imageModel: "gemini_3_pro",
    });
    r.inputKey = hookKeyframeGenerationInputKey(r);
    const sceneUrl = `https://media.test/${hookKeyframeSnapshotKey(r)}`;
    body.referenceImageUrl = sceneUrl;
    body.referenceImageUrls = [sceneUrl, "https://media.test/main.png", "https://media.test/support.png"];
    body.model = "gemini_3_pro"; body.provider = "openrouter";
    body.startingFrameTextCleanup = true; body.startingFramePipelineVersion = 2;
    if (withFullPhotos) body.startingFrameIdentityPhotos = "full";
    if (withIdentityHairColor) body.startingFrameIdentityHairColor = true;
    return input;
  };

  calls.length = 0;
  await runGenerateImageJob(makeV2OpenRouterJob(false), context);
  const legacyCall = calls.find(c => c.openrouterHookKeyframe)?.openrouterHookKeyframe;
  const legacyFingerprint = calls.find(c => c.reserve)?.reserve.requestFingerprint;
  assert.ok(legacyCall, "legacy v2 job should call generateOpenRouterGeminiHookKeyframe");
  assert.equal(legacyCall.identityPhotoMode, undefined);
  assert.equal(legacyCall.stage2Version, 2);

  calls.length = 0;
  await runGenerateImageJob(makeV2OpenRouterJob(true), context);
  const fullCall = calls.find(c => c.openrouterHookKeyframe)?.openrouterHookKeyframe;
  const fullFingerprint = calls.find(c => c.reserve)?.reserve.requestFingerprint;
  assert.ok(fullCall, "new v2 whole-photo job should call generateOpenRouterGeminiHookKeyframe");
  assert.equal(fullCall.identityPhotoMode, "full");
  assert.equal(fullCall.stage2Version, 2);
  assert.notEqual(fullFingerprint, legacyFingerprint, "whole-photo mode must produce a distinct durable requestFingerprint");
  assert.equal(fullCall.identityHairColor, undefined, "Previously admitted whole-photo jobs retain their old prompt");

  calls.length = 0;
  await runGenerateImageJob(makeV2OpenRouterJob(true, true), context);
  const hairCall = calls.find(c => c.openrouterHookKeyframe)?.openrouterHookKeyframe;
  assert.equal(hairCall?.identityPhotoMode, "full");
  assert.equal(hairCall?.identityHairColor, true);
  assert.notEqual(calls.find(c => c.reserve)?.reserve.requestFingerprint, fullFingerprint);

  calls.length = 0;
  await assert.rejects(runGenerateImageJob(makeV2OpenRouterJob(false, true), context), /hair color mode does not match/);
  assert.equal(calls.some(c => c.reserve || c.openrouterHookKeyframe), false);
});
