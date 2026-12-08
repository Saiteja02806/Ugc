import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { ProviderOperationTerminalError, ProviderSubmissionUncertainError } from "../../dist/lib/generation-provider.js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import curatedFrames from "../lib/hook-curated-frames.json" with { type: "json" };
import sharp from "sharp";
import { harmonizeStartingFrameImage } from "../../dist/lib/image-harmonizer.js";
import { hookKeyframeGenerationInputKey } from "../lib/hook-keyframe-generation-contract.ts";

// Exercise the actual worker with provider/storage stubs; no paid requests occur.
const received = [];
const labelCalls = [];
let sceneBytes = Buffer.alloc(33);
sceneBytes.set([137,80,78,71,13,10,26,10]); sceneBytes.write("IHDR",12); sceneBytes.writeUInt32BE(720,16); sceneBytes.writeUInt32BE(1280,20);
mock.module(new URL("../../dist/lib/reference-image-download.js", import.meta.url), { namedExports: { downloadReferenceImageContext: async urls => urls.map(() => ({ buffer: sceneBytes, contentType: "image/png" })) } });
const resolvedReferences = [], fingerprints = [], outputOptions = [];
mock.method(globalThis, "fetch", async () => assert.fail("No network calls are allowed"));
mock.module(new URL("../../dist/lib/private-media.js", import.meta.url), { namedExports: {
  resolveOwnedPrivateMediaUrl: async (url, owner) => { resolvedReferences.push({ url, owner }); return url; },
  workerMediaReadUrl: async () => assert.fail("These historical worker tests must not start a new slideshow face stage"),
} });
const seedreamCalls = [];
const openrouterCalls = [];
let seedreamError;
let openrouterError;
const image = Buffer.from("fixture-image");
let providerBuffer = image;
const uploaded = [];
const provider = async (model, prompt, ratio, reference, nativeAspectRatio = false) => {
  received.push({ model, prompt, ratio, reference, nativeAspectRatio });
  return { buffer: providerBuffer, model, requestId: "fixture-request" };
};
mock.module(new URL("../../dist/lib/openai-image.js", import.meta.url), { namedExports: {
  SLIDESHOW_IMAGE_MODEL: "gpt-image-2.5-sunburst",
  SLIDESHOW_FLARE_IMAGE_MODEL: "gpt-image-2.5-flare",
  GPT_IMAGE_2_6_SUNBURST_MODEL: "gpt-image-2.6-sunburst",
  GPT_IMAGE_2_6_FLARE_MODEL: "gpt-image-2.6-flare",
  generateOpenAiImageBuffer: (prompt, ratio, reference, model, nativeAspectRatio, labels) => { labelCalls.push(labels); return provider(model ?? "gpt_image", prompt, ratio, reference, nativeAspectRatio); },
} });
mock.module(new URL("../../dist/lib/gemini-image.js", import.meta.url), { namedExports: {
  GEMINI_3_PRO_IMAGE_MODEL: "gemini-3-pro-image",
  HOOK_NANO_BANANA_2_1_IMAGE_MODEL: "gemini-nano-banana-2.1",
  generateNanoBananaStartingFrameStage: async () => assert.fail("Unexpected staged Nano Banana starting frame"),
  generateGeminiImageBuffer: (prompt, ratio, reference, _hook, labels) => { labelCalls.push(labels); return provider("nano_banana_2", prompt, ratio, reference); },
  generateGemini3ProImageBuffer: async params => {
    await provider("gemini_3_pro", params.prompt, params.aspectRatio, params.referenceImageUrls ?? params.referenceImageUrl);
    await params.onOperationCreated("fixture-request");
    await params.onOperationSucceeded("fixture-request");
    return providerBuffer;
  },
} });
mock.module(new URL("../../dist/lib/seedream-image.js", import.meta.url), { namedExports: {
  SEEDREAM_5_PRO_IMAGE_MODEL: "seedream5_pro",
  generateSeedreamImageBuffer: async params => {
    seedreamCalls.push(params);
    if (!params.providerOperationId) await params.onOperationCreated("saved-seedream-task");
    if (seedreamError) throw seedreamError;
    await params.onOperationSucceeded(params.providerOperationId ?? "saved-seedream-task");
    return providerBuffer;
  },
} });
mock.module(new URL("../../dist/lib/openrouter-seedream-image.js", import.meta.url), { namedExports: {
  OPENROUTER_SEEDREAM_IMAGE_MODEL: "bytedance-seed/seedream-5-0-pro",
  OPENROUTER_SEEDREAM_5_5_IMAGE_MODEL: "bytedance-seed/seedream-5-5",
  generateOpenRouterSeedreamImage: async params => {
    openrouterCalls.push(params);
    if (openrouterError) throw openrouterError;
    return { buffer: providerBuffer, model: params.model ?? "bytedance-seed/seedream-5-0-pro", requestId: undefined, costUsd: 0.054 };
  },
} });
mock.module(new URL("../../dist/lib/openrouter-gemini-image.js", import.meta.url), { namedExports: {
  OPENROUTER_GEMINI_FLASH_IMAGE_MODEL: "google/gemini-3.1-flash-image",
  OPENROUTER_NANO_BANANA_2_1_IMAGE_MODEL: "google/gemini-nano-banana-2.1",
  generateHookKeyframeImage: async () => assert.fail("Unexpected staged Nano Banana starting frame"),
  generateOpenRouterGeminiImage: async params => {
    openrouterCalls.push(params);
    if (openrouterError) throw openrouterError;
    return { buffer: providerBuffer, model: "google/gemini-3-pro-image", requestId: undefined };
  },
  generateOpenRouterGeminiHookKeyframe: async params => {
    openrouterCalls.push(params);
    if (openrouterError) throw openrouterError;
    return { buffer: providerBuffer, model: "google/gemini-3-pro-image", requestId: undefined };
  },
  performOpenRouterFaceSwap: async params => {
    openrouterCalls.push(params);
    if (openrouterError) throw openrouterError;
    return { buffer: providerBuffer, model: "google/gemini-3-pro-image", requestId: "swap-test-id" };
  },
} });
mock.module(new URL("../../dist/lib/image-output.js", import.meta.url), { namedExports: {
  AI_STUDIO_IMAGE_RATIO: "9:16", AI_STUDIO_IMAGE_RATIOS: ["4:5", "1:1", "9:16", "16:9"],
  getAIStudioImageDimensions: () => ({ width: 720, height: 1280 }),
  assertImageOutputAspectRatio: async () => {},
  prepareAIStudioImageOutput: async (buffer, ratio, options) => { outputOptions.push(options); return buffer; },
} });
mock.module(new URL("../../dist/lib/storage.js", import.meta.url), { namedExports: {
  getStoredObject: async () => null,
  downloadStoredObjectBuffer: async key => { assert.equal(key, "saved-seedream-source.png"); return image; },
  uploadBufferToStorage: async ({ key, buffer }) => { uploaded.push({ key, buffer: Buffer.from(buffer) }); return { key, url: `https://media.example.test/${key}` }; },
} });
const { runGenerateImageJob } = await import("../../dist/jobs/generate-image.js");
const context = {
  checkpoint: async () => {},
  store: {
    reserveGenerationProviderOperation: async input => { fingerprints.push(input.requestFingerprint); return { shouldSubmit: true, operation: { status: "reserved", metadata: {} } }; },
    markGenerationProviderSucceeded: async () => {},
    markGenerationProviderSubmitted: async () => {},
    markGenerationOutputPersisted: async () => {},
  },
};
const job = (model, prompt) => ({
  id: "fixture-job", user_id: "fixture-user", project_id: "ai-studio",
  input_json: {
    model, prompt, generationId: "fixture-generation", aspectRatio: "9:16",
    characterSource: "ugc-pilot-characters", characterVersion: 2, mode: "custom", promptSource: "user",
    referenceImageUrl: "https://media.example.test/owned-reference.png",
  },
});

test("starting-frame GPT, Sunburst and Seedream routes preserve scene/person order, roles and model receipts", async () => {
  for (const model of ["gpt_image", "gpt_image_2_5", "seedream_5_pro"]) {
    const f = seedreamFixture(); const prompt = "Generate the selected person using the first image as the scene reference.";
    const partial = { version: 2, imageModel: model, ownerId: "fixture-user", draftId: "00000000-0000-4000-8000-000000000001", referenceId: "hook", sourceSha256: "a".repeat(64), sourceFrame: { index:0,timeSeconds:0,width:720,height:1280,sha256:createHash("sha256").update(sceneBytes).digest("hex") }, personImageAssetIds:["00000000-0000-4000-8000-000000000002"],instructions:"" };
    const receipt = {...partial,purpose:"hook_starting_frame",promptVersion:4,inputKey:hookKeyframeGenerationInputKey(partial),promptSha256:createHash("sha256").update(prompt).digest("hex")};
    const refs = [`https://media.example.test/explore/hook-starting-frames/v1/${partial.sourceSha256}/${partial.sourceFrame.sha256}.png`, "https://media.example.test/person.png"];
    f.imageJob.input_json = { generationId:"fixture-generation", model, ...(model==="seedream_5_pro"?{provider:"openrouter"}:{}), prompt, aspectRatio:"9:16",exploreFormat:"hook",referenceImageUrl:refs[0],referenceImageUrls:refs,hookKeyframe:receipt };
    const output = await runGenerateImageJob(f.imageJob,f.context); assert.equal(output.model,model);assert.deepEqual(output.hookKeyframe,receipt);
    if(model==="seedream_5_pro"){assert.deepEqual(openrouterCalls.at(-1).referenceImageUrls,refs);assert.match(openrouterCalls.at(-1).prompt,/IMAGE 2.*MY_INFLUENCER/)}else{assert.deepEqual(received.at(-1).reference,refs);assert.equal(received.at(-1).nativeAspectRatio,true);assert.match(labelCalls.at(-1)[0],/VISUAL_REFERENCE/)}
    const before=received.length+openrouterCalls.length;const good=sceneBytes;try{sceneBytes=Buffer.from("wrong-source");await assert.rejects(runGenerateImageJob(f.imageJob,f.context));assert.equal(received.length+openrouterCalls.length,before)}finally{sceneBytes=good}
  }
});

test("new opening-only image receipts deliver t=0 plus identity with cleanup roles and no later anchor", async () => {
  for (const model of ["gpt_image", "gpt_image_2_5", "seedream_5_pro"]) {
    const f = seedreamFixture(), prompt = "Keep source lighting and clothing. Remove captions, logos and readable text.";
    const partial = { version: 5, imageModel: model, ownerId: "fixture-user", draftId: "00000000-0000-4000-8000-000000000001",
      referenceId: "hook", sourceSha256: "a".repeat(64), sourceFrame: { index: 0, timeSeconds: 0, width: 720, height: 1280,
        sha256: createHash("sha256").update(sceneBytes).digest("hex") }, personImageAssetIds: ["00000000-0000-4000-8000-000000000002"], instructions: "" };
    partial.preparationInputKey = JSON.stringify({ version: 4, ownerId: partial.ownerId, draftId: partial.draftId, referenceId: partial.referenceId,
      sourceSha256: partial.sourceSha256, sourceFrame: partial.sourceFrame, imageAssetIds: partial.personImageAssetIds, instructions: "", imageModel: model });
    const receipt = { ...partial, purpose: "hook_starting_frame", promptVersion: 7, inputKey: hookKeyframeGenerationInputKey(partial), promptSha256: createHash("sha256").update(prompt).digest("hex") };
    const refs = [`https://media.example.test/explore/hook-starting-frames/v1/${partial.sourceSha256}/${partial.sourceFrame.sha256}.png`, "https://media.example.test/person.png"];
    f.imageJob.input_json = { generationId: "fixture-generation", model, ...(model === "seedream_5_pro" ? { provider: "openrouter" } : {}),
      prompt, aspectRatio: "9:16", exploreFormat: "hook", referenceImageUrl: refs[0], referenceImageUrls: refs, hookKeyframe: receipt };
    const output = await runGenerateImageJob(f.imageJob, f.context);
    assert.deepEqual(output.hookKeyframe, receipt); assert.equal(receipt.animationOpeningFrame, undefined);
    const request = model === "seedream_5_pro" ? openrouterCalls.at(-1) : received.at(-1);
    assert.deepEqual(model === "seedream_5_pro" ? request.referenceImageUrls : request.reference, refs);
    assert.match(request.prompt, /lighting/); assert.match(request.prompt, /logos/i);
  }
});

test("curated v3 receipt reaches every still-model worker route with the approved later-frame bytes", async () => {
  const selected = curatedFrames.frames[0], originalBytes = sceneBytes;
  try {
    sceneBytes = readFileSync(new URL(`../../../public${selected.publicPath}`, import.meta.url));
    for (const model of ["nano_banana_2", "gemini_3_pro", "gpt_image", "gpt_image_2_5", "seedream_5_pro"]) {
      const f = seedreamFixture(), prompt = "Photograph my influencer in the selected scene.";
      const partial = { version: 3, imageModel: model, ownerId: "fixture-user", draftId: "00000000-0000-4000-8000-000000000001",
        referenceId: selected.referenceId, sourceSha256: selected.sourceSha256,
        sourceFrame: { index: selected.index, timeSeconds: selected.timeSeconds, width: selected.width, height: selected.height, sha256: selected.sha256 },
        personImageAssetIds: ["00000000-0000-4000-8000-000000000002"], instructions: "" };
      const receipt = { ...partial, purpose: "hook_starting_frame", promptVersion: 4, inputKey: hookKeyframeGenerationInputKey(partial), promptSha256: createHash("sha256").update(prompt).digest("hex") };
      const refs = [`https://media.example.test/explore/hook-starting-frames/v1/${selected.sourceSha256}/${selected.sha256}.png`, "https://media.example.test/person.png"];
      f.imageJob.input_json = { generationId: "fixture-generation", model, ...(model === "seedream_5_pro" ? { provider: "openrouter" } : {}),
        prompt, aspectRatio: "9:16", exploreFormat: "hook", referenceImageUrl: refs[0], referenceImageUrls: refs, hookKeyframe: receipt };
      const result = await runGenerateImageJob(f.imageJob, f.context); assert.deepEqual(result.hookKeyframe, receipt);
      assert.deepEqual(model === "seedream_5_pro" ? openrouterCalls.at(-1).referenceImageUrls : received.at(-1).reference, refs);
    }
  } finally { sceneBytes = originalBytes; }
});

test("v4 plans deliver only the correct base, upload, role and scoped instructions to both image providers", async () => {
  for (const model of ["gpt_image_2_5", "gpt_image_2_5_flare", "nano_banana_2"]) {
    for (const [index, original] of [1, 4].entries()) {
      const source = `https://media.example.test/source-${original}.png`, upload = `https://media.example.test/upload-${index ? "B" : "A"}.png`;
      const imageJob = job(model, 'Full request: set the cover title to "Keep it simple" using Upload A; put Upload B inside Source slide 4.');
      delete imageJob.input_json.characterSource;
      Object.assign(imageJob.input_json, { exploreFormat: "slideshow", referenceImageUrl: source, referenceImageUrls: [source, upload],
        slideshowGeneration: { version: 1, batchKey: "scoped", slideIndex: index + 1, slideCount: 2, versionIndex: 2, versionCount: 2 },
        slideshowBusinessContext: { businessProfileId: "profile", businessProfileVersion: 1, businessContext: { businessName: "UGC Pilot", productSummary: "Content for small businesses", category: null, mainProblem: null, mainPromise: null, brandTone: null, targetAudience: [], valueProps: [], painPoints: [], differentiators: [], visualKeywords: [], ctaIdeas: [], claimsToAvoid: [] } },
        slideshowReferenceContract: { version: 4, styleReferenceIndices: [1], attachmentReferenceIndices: [2], plan: {
          version: 1, targetId: `source:${original}`, outputSlideIndex: index + 1, sourceSlideNumber: original,
          instructions: index ? "Insert Upload B into the laptop screen." : 'Use Upload A as the product; set the title to "Keep it simple".', preserve: ["Keep the surrounding scene"],
          images: [{ id: `source:${original}`, label: `Source slide ${original}`, role: "source", imageIndex: 1 },
            { id: `upload:${index}`, label: `Upload ${index ? "B" : "A"}`, role: index ? "screenshot" : "product", imageIndex: 2 }],
        } },
      });
      const result = await runGenerateImageJob(imageJob, context);
      assert.deepEqual(received.at(-1).reference, [source, upload]);
      assert.deepEqual(labelCalls.at(-1), [`Source slide ${original} (source)`, index ? "Upload B (screenshot)" : "Upload A (product)"]);
      assert.doesNotMatch(received.at(-1).prompt, index ? /Keep it simple|Upload A|Source slide 1/ : /Upload B|Source slide 4|laptop screen/);
      assert.match(received.at(-1).prompt, /UGC Pilot/);
      assert.equal(result.prompt, imageJob.input_json.prompt); assert.equal(result.effectivePrompt, received.at(-1).prompt);
      const fingerprint = fingerprints.at(-1);
      imageJob.input_json.slideshowReferenceContract.plan.preserve.push("Keep the exact lighting");
      await runGenerateImageJob(imageJob, context);
      assert.notEqual(fingerprints.at(-1), fingerprint, "The complete saved plan participates in the provider fence");
      const count = fingerprints.length;
      imageJob.input_json.slideshowReferenceContract.plan.outputSlideIndex = index ? 1 : 2;
      await assert.rejects(runGenerateImageJob(imageJob, context), /does not match/);
      assert.equal(fingerprints.length, count);
    }
  }
});

test("Flare slide jobs carry business instructions and their exact version position through worker output", async () => {
  const imageJob = job("gpt_image_2_5_flare", "Make this slide for UGC Pilot. Business context: content creation for small businesses.");
  const slot = { version: 1, batchKey: "fixture-batch", slideIndex: 3, slideCount: 5, versionIndex: 2, versionCount: 2 };
  Object.assign(imageJob.input_json, { exploreFormat: "slideshow", slideshowReferenceContract: { version: 2, styleReferenceIndices: [1], attachmentReferenceIndices: [] }, slideshowGeneration: slot,
    slideshowBusinessContext: { businessProfileId: "profile", businessProfileVersion: 1, businessContext: { businessName: "UGC Pilot", productSummary: "Content for small businesses", category: null, mainProblem: null, mainPromise: null, brandTone: null, targetAudience: ["small businesses"], valueProps: [], painPoints: [], differentiators: [], visualKeywords: [], ctaIdeas: [], claimsToAvoid: [] } } });
  const output = await runGenerateImageJob(imageJob, context);
  assert.equal(received.at(-1).model, "gpt-image-2.5-flare"); assert.match(received.at(-1).prompt, /Business context \(saved in Settings\)/); assert.match(received.at(-1).prompt, /version 2 of 2, slide 3 of 5/);
  assert.equal(output.prompt, imageJob.input_json.prompt); assert.equal(output.effectivePrompt, received.at(-1).prompt); assert.deepEqual(output.slideshowGeneration, slot); assert.equal(received.at(-1).nativeAspectRatio, true);
});


test("slideshow context and version position survive all legacy reference-role paths", async () => {
  for (const role of [{}, { additionalReferenceStartIndex: 2 }, { subjectReferenceIndex: 2 }]) {
    const imageJob = job("gpt_image_2_5_flare", "Keep the layout and explain our product");
    Object.assign(imageJob.input_json, {
      exploreFormat: "slideshow", referenceImageUrls: [imageJob.input_json.referenceImageUrl, "https://media.example.test/product.png"], ...role,
      slideshowGeneration: { version: 1, batchKey: "context-fixture", slideIndex: 2, slideCount: 5, versionIndex: 1, versionCount: 2 },
      slideshowBusinessContext: { businessProfileId: "profile", businessProfileVersion: 1, businessContext: { businessName: "UGC Pilot", productSummary: "Content for small businesses", category: null, mainProblem: null, mainPromise: null, brandTone: null, targetAudience: ["small businesses"], valueProps: [], painPoints: [], differentiators: [], visualKeywords: [], ctaIdeas: [], claimsToAvoid: [] } },
    });
    await runGenerateImageJob(imageJob, context);
    assert.match(received.at(-1).prompt, /Business context \(saved in Settings\)/);
    assert.match(received.at(-1).prompt, /Content for small businesses/);
    assert.match(received.at(-1).prompt, /version 1 of 2, slide 2 of 5/);
  }
});

test("slideshow workers resolve every chosen image for its owner and include the complete list in the paid-operation fingerprint", async () => {
  for (const model of ["gpt_image_2_5", "nano_banana_2"]) {
    const imageJob = job(model, "Use these slides as context");
    const urls = [imageJob.input_json.referenceImageUrl, "https://media.example.test/fourth.png", "https://media.example.test/sixth.png"];
    Object.assign(imageJob.input_json, { exploreFormat: "slideshow", referenceImageUrls: urls });
    const before = resolvedReferences.length;
    await runGenerateImageJob(imageJob, context);
    assert.deepEqual(received.at(-1).reference, urls);
    assert.deepEqual(resolvedReferences.slice(before), urls.map(url => ({ url, owner: "fixture-user" })));
    const completeFingerprint = fingerprints.at(-1);
    imageJob.input_json.referenceImageUrls = urls.slice(0, 1);
    await runGenerateImageJob(imageJob, context);
    assert.notEqual(fingerprints.at(-1), completeFingerprint);
  }
});

test("influencer jobs send all ordered references to every supported model without changing the user prompt", async () => {
  const prompt = "Use image 1 for the person and images 2 and 3 for the setting.";
  for (const model of ["gpt_image", "gpt_image_2_5", "nano_banana_2", "gemini_3_pro", "seedream_5_pro"]) {
    const imageJob = job(model, prompt);
    const urls = [imageJob.input_json.referenceImageUrl, "https://media.example.test/room.png", "https://media.example.test/lighting.png"];
    imageJob.input_json.referenceImageUrls = urls;
    const before = resolvedReferences.length;
    await runGenerateImageJob(imageJob, context);
    if (model === "seedream_5_pro") {
      assert.deepEqual(seedreamCalls.at(-1).referenceImageUrls, urls);
      assert.equal(seedreamCalls.at(-1).prompt, prompt);
    } else {
      assert.deepEqual(received.at(-1).reference, urls);
      assert.equal(received.at(-1).prompt, prompt);
    }
    assert.deepEqual(resolvedReferences.slice(before), urls.map(url => ({ url, owner: "fixture-user" })));
  }
});

test("influencer skill instructions reach each provider once while presentation metadata stays out of the prompt", async () => {
  const { CHARACTER_PROMPT_SKILLS, composeCharacterPrompt } = await import("../../../lib/characters/prompt-skills.ts");
  const prompt = composeCharacterPrompt("My portrait by the window.", [CHARACTER_PROMPT_SKILLS[0]]);
  for (const model of ["gpt_image", "gpt_image_2_5", "nano_banana_2", "gemini_3_pro", "seedream_5_pro"]) {
    const imageJob = job(model, prompt);
    imageJob.input_json.characterPromptPresentation = { userPrompt: "My portrait by the window.", skills: [{ id: "realistic-skin", name: "Realistic Skin", instruction: CHARACTER_PROMPT_SKILLS[0].instruction }] };
    await runGenerateImageJob(imageJob, context);
    assert.equal(model === "seedream_5_pro" ? seedreamCalls.at(-1).prompt : received.at(-1).prompt, prompt);
  }
});

test("influencer context rejects over-limit and non-character arrays before reserving a provider operation", async () => {
  const before = fingerprints.length;
  const tooMany = job("seedream_5_pro", "Use these");
  tooMany.input_json.referenceImageUrls = [tooMany.input_json.referenceImageUrl, ...Array.from({ length: 10 }, (_, i) => `https://media.example.test/${i}.png`)];
  await assert.rejects(runGenerateImageJob(tooMany, context), /up to 10/);
  const ordinary = job("gpt_image", "Use these");
  delete ordinary.input_json.characterSource;
  ordinary.input_json.referenceImageUrls = [ordinary.input_json.referenceImageUrl];
  await assert.rejects(runGenerateImageJob(ordinary, context));
  assert.equal(fingerprints.length, before);
});

test("unsupported, empty or mismatched context fails without reaching a provider", async () => {
  const before = received.length, reserved = fingerprints.length;
  for (const input of [{ referenceImageUrls: [] }, { referenceImageUrls: ["https://media.example.test/excluded.png"] }, { model: "seedream_5_pro", referenceImageUrls: ["https://media.example.test/owned-reference.png"] }]) {
    const imageJob = job("gpt_image_2_5", "Instructions");
    Object.assign(imageJob.input_json, { exploreFormat: "slideshow", ...input });
    await assert.rejects(runGenerateImageJob(imageJob, context));
  }
  assert.equal(received.length, before);
  assert.equal(fingerprints.length, reserved);
});

test("versioned jobs send both providers explicit style, attachment and recreation roles with the intact user prompt", async () => {
  for (const model of ["gpt_image_2_5", "nano_banana_2"]) {
    const prompt = 'Use my second attached image for the product. Include "My headline" in the middle.';
    const imageJob = job(model, prompt);
    const urls = [imageJob.input_json.referenceImageUrl, "https://media.example.test/style-2.png", "https://media.example.test/person.png", "https://media.example.test/product.png", "https://media.example.test/current-slide.png"];
    Object.assign(imageJob.input_json, { exploreFormat: "slideshow", aspectRatio: "4:5", referenceImageUrls: urls, slideshowReferenceContract: { version: 2, styleReferenceIndices: [1, 2], attachmentReferenceIndices: [3, 4], regenerationReferenceIndex: 5 } });
    await runGenerateImageJob(imageJob, context);
    const result = received.at(-1);
    assert.deepEqual(result.reference, urls);
    assert.match(result.prompt, /4:5 aspect ratio/);
    assert.match(result.prompt, /style references: image 1, image 2/);
    assert.match(result.prompt, /attachment 1 = image 3; attachment 2 = image 4/);
    assert.match(result.prompt, /Image 5 is the existing slide being edited and is the main edit target/);
    assert.match(result.prompt, /without reproducing reference captions/);
    assert.match(result.prompt, /explicitly request visible text.*near the middle/s);
    assert.ok(result.prompt.endsWith(prompt));
    assert.equal(result.nativeAspectRatio, model === "gpt_image_2_5");
    assert.equal(outputOptions.at(-1).preserveComposition, true);
    const fingerprint = fingerprints.at(-1);
    imageJob.input_json.slideshowReferenceContract.attachmentReferenceIndices.reverse();
    await runGenerateImageJob(imageJob, context);
    assert.notEqual(fingerprints.at(-1), fingerprint);
  }
});

test("layout-only and attachment-free recreation requests have explicit roles while legacy jobs stay unchanged", async () => {
  const imageJob = job("gpt_image_2_5", "Change the background");
  Object.assign(imageJob.input_json, { exploreFormat: "slideshow", slideshowReferenceContract: { version: 2, styleReferenceIndices: [1], attachmentReferenceIndices: [] } });
  await runGenerateImageJob(imageJob, context);
  assert.match(received.at(-1).prompt, /Image 1 is the selected slide/);
  imageJob.input_json.slideshowReferenceContract = { version: 2, styleReferenceIndices: [], attachmentReferenceIndices: [], regenerationReferenceIndex: 1 };
  await runGenerateImageJob(imageJob, context);
  assert.match(received.at(-1).prompt, /Image 1 is the existing slide being edited/);
  delete imageJob.input_json.slideshowReferenceContract;
  await runGenerateImageJob(imageJob, context);
  assert.equal(received.at(-1).prompt, imageJob.input_json.prompt);
  assert.equal(received.at(-1).nativeAspectRatio, false);
  assert.equal(outputOptions.at(-1).preserveComposition, false);
});

test("reference-preserving slideshow requests reach every slideshow provider with scoped instructions and unchanged image ordering", async () => {
  const prompt = 'Keep the casual tone. On slide 1 change only the heading to "Start a SaaS". On slide 2 put my first attached screenshot inside the laptop.';
  for (const model of ["gpt_image_2_5", "gpt_image_2_5_flare", "nano_banana_2"]) {
    for (const slideIndex of [1, 2]) {
      const imageJob = job(model, prompt);
      const urls = [imageJob.input_json.referenceImageUrl, "https://media.example.test/laptop.png", "https://media.example.test/actual-screen.png"];
      Object.assign(imageJob.input_json, { exploreFormat: "slideshow", referenceImageUrls: urls,
        slideshowReferenceContract: { version: 3, styleReferenceIndices: slideIndex === 1 ? [1, 2] : [2, 1], attachmentReferenceIndices: [3] },
        slideshowGeneration: { version: 1, batchKey: "preservation", slideIndex, slideCount: 2, versionIndex: 1, versionCount: 1 },
        slideshowBusinessContext: { businessProfileId: "profile", businessProfileVersion: 1, businessContext: { businessName: "UGC Pilot", productSummary: "Content for founders", category: null, mainProblem: null, mainPromise: null, brandTone: "Formal and professional", targetAudience: ["founders"], valueProps: [], painPoints: [], differentiators: [], visualKeywords: ["Corporate studio"], ctaIdeas: ["Buy now"], claimsToAvoid: [] } },
      });
      await runGenerateImageJob(imageJob, context);
      const result = received.at(-1);
      assert.deepEqual(result.reference, urls);
      assert.match(result.prompt, new RegExp(`Image ${slideIndex} is the selected slide and the base for this output`));
      assert.ok(result.prompt.includes(prompt), "exact user instructions must survive");
      assert.match(result.prompt, /explicit user-requested changes take priority/);
      assert.match(result.prompt, /unless the user explicitly asks to change them/);
      assert.match(result.prompt, /brandTone, visualKeywords and ctaIdeas are supporting context/);
      assert.match(result.prompt, /Do not turn casual or educational content into a polished advertisement/);
      assert.match(result.prompt, /attachment 1 = image 3/);
      assert.match(result.prompt, /do not invent a different dashboard/);
      assert.match(result.prompt, /Do not apply another slide's background, screenshot replacement, heading or layout changes here/);
      assert.match(result.prompt, /typography, placement, scale, line breaks and text-box shapes/);
      assert.match(result.prompt, /This is a close edit of the designated base slide/);
      assert.match(result.prompt, /Reproduce that slide as closely as possible/);
      assert.match(result.prompt, /Keep every unrequested visual detail unchanged/);
      assert.match(result.prompt, /replace only that background/);
      assert.match(result.prompt, /Retain the base device, screen boundaries, perspective and surrounding scene/);
      assert.match(result.prompt, /Do not extend a screen replacement to another output slide/);
      assert.doesNotMatch(result.prompt, /inspiration|Selected slideshow style references/i);
      assert.doesNotMatch(result.prompt, /Take inspiration|preferably near the middle|Use its product, audience, tone and visual direction/);
      assert.match(result.prompt, new RegExp(`slide ${slideIndex} of 2`));
      const newFingerprint = fingerprints.at(-1);
      imageJob.input_json.slideshowReferenceContract.version = 2;
      await runGenerateImageJob(imageJob, context);
      assert.notEqual(fingerprints.at(-1), newFingerprint, "new prompt policy must not share a paid-operation identity with legacy prompts");
      assert.match(received.at(-1).prompt, /Take inspiration/);
    }
  }
});

test("an explicit redesign request remains intact and regeneration keeps the edited image as the base", async () => {
  const prompt = "Change the style to an illustration, the tone to playful and the background to blue. Replace the headline with Hello.";
  const imageJob = job("gpt_image_2_5_flare", prompt);
  Object.assign(imageJob.input_json, { exploreFormat: "slideshow", referenceImageUrls: [imageJob.input_json.referenceImageUrl, "https://media.example.test/edited-slide.png"],
    slideshowReferenceContract: { version: 3, styleReferenceIndices: [1], attachmentReferenceIndices: [], regenerationReferenceIndex: 2 } });
  await runGenerateImageJob(imageJob, context);
  assert.ok(received.at(-1).prompt.endsWith(prompt));
  assert.match(received.at(-1).prompt, /If the user explicitly requests a new style, tone, background or layout, make that change/);
  assert.match(received.at(-1).prompt, /Image 2 is the existing slide being edited and is the main edit target/);
  assert.match(received.at(-1).prompt, /existing slide identified below remains the base/);
});

test("invalid or oversized versioned contracts fail before reserving or contacting a provider", async () => {
  const before = received.length, reserved = fingerprints.length;
  for (const roles of [{ version: 5, styleReferenceIndices: [1], attachmentReferenceIndices: [] }, { version: 2, styleReferenceIndices: [], attachmentReferenceIndices: [] }, { version: 2, styleReferenceIndices: [2], attachmentReferenceIndices: [] }, { version: 2, styleReferenceIndices: [1], attachmentReferenceIndices: [], regenerationReferenceIndex: "1" }]) {
    const imageJob = job("gpt_image_2_5", "Use the reference");
    Object.assign(imageJob.input_json, { exploreFormat: "slideshow", slideshowReferenceContract: roles });
    await assert.rejects(runGenerateImageJob(imageJob, context), /references/);
  }
  const imageJob = job("gpt_image_2_5", "x".repeat(32_000));
  Object.assign(imageJob.input_json, { exploreFormat: "slideshow", slideshowReferenceContract: { version: 2, styleReferenceIndices: [1], attachmentReferenceIndices: [] } });
  await assert.rejects(runGenerateImageJob(imageJob, context), /32,000/);
  assert.equal(received.length, before);
  assert.equal(fingerprints.length, reserved);
});

test("new Instructions attachment jobs distinguish layout images from subject/style without changing legacy contexts", async () => {
  for (const model of ["gpt_image_2_5", "nano_banana_2"]) {
    const imageJob = job(model, "Keep the layout and use my product");
    const urls = [imageJob.input_json.referenceImageUrl, "https://media.example.test/layout-2.png", "https://media.example.test/product.png"];
    Object.assign(imageJob.input_json, { exploreFormat: "slideshow", referenceImageUrls: urls });
    await runGenerateImageJob(imageJob, context);
    const legacyFingerprint = fingerprints.at(-1);
    assert.equal(received.at(-1).prompt, imageJob.input_json.prompt);
    imageJob.input_json.subjectReferenceIndex = 3;
    await runGenerateImageJob(imageJob, context);
    assert.match(received.at(-1).prompt, /Use images 1 through 2.*Use image 3/s);
    assert.ok(received.at(-1).prompt.endsWith(imageJob.input_json.prompt));
    assert.deepEqual(received.at(-1).reference, urls);
    assert.notEqual(fingerprints.at(-1), legacyFingerprint);
    imageJob.input_json.subjectReferenceIndex = 2;
    await assert.rejects(runGenerateImageJob(imageJob, context), /reference roles/);
  }
});

test("new multi-image jobs pass all six layouts and both user references to either provider", async () => {
  for (const model of ["gpt_image_2_5", "nano_banana_2"]) {
    const imageJob = job(model, "Use my first image for the product and my second for the style.");
    const urls = [imageJob.input_json.referenceImageUrl, ...Array.from({ length: 7 }, (_, index) => `https://media.example.test/reference-${index + 2}.png`)];
    Object.assign(imageJob.input_json, { exploreFormat: "slideshow", referenceImageUrls: urls, additionalReferenceStartIndex: 7 });
    const before = resolvedReferences.length;
    await runGenerateImageJob(imageJob, context);
    assert.deepEqual(received.at(-1).reference, urls);
    assert.deepEqual(resolvedReferences.slice(before), urls.map(url => ({ url, owner: "fixture-user" })));
    assert.match(received.at(-1).prompt, /image 1 as the primary slideshow layout.*images 2 through 6 as additional slideshow layout context.*images 7 through 8 as the user's additional image references/s);
    assert.ok(received.at(-1).prompt.endsWith(imageJob.input_json.prompt));
    const completeFingerprint = fingerprints.at(-1);
    imageJob.input_json.additionalReferenceStartIndex = 1;
    await runGenerateImageJob(imageJob, context);
    assert.match(received.at(-1).prompt, /^Use images 1 through 8 as the user's image references/);
    assert.doesNotMatch(received.at(-1).prompt, /slideshow layout/);
    assert.notEqual(fingerprints.at(-1), completeFingerprint);
  }
});

test("invalid multi-reference roles fail before reserving or invoking a provider", async () => {
  const before = received.length, reserved = fingerprints.length;
  for (const input of [{ additionalReferenceStartIndex: 0 }, { additionalReferenceStartIndex: 3 }, { additionalReferenceStartIndex: 1.5 }, { additionalReferenceStartIndex: "1" }, { additionalReferenceStartIndex: 1, subjectReferenceIndex: 2 }, { additionalReferenceStartIndex: 1, referenceImageUrls: undefined }]) {
    const imageJob = job("gpt_image_2_5", "Use references");
    Object.assign(imageJob.input_json, { exploreFormat: "slideshow", referenceImageUrls: [imageJob.input_json.referenceImageUrl, "https://media.example.test/extra.png"], ...input });
    await assert.rejects(runGenerateImageJob(imageJob, context), /reference roles/);
  }
  assert.equal(received.length, before);
  assert.equal(fingerprints.length, reserved);
});

test("regeneration target stays after the user's ordered references and receives a separate prompt role", async () => {
  const imageJob = job("gpt_image_2_5", "Use my first attached image for the product.");
  const urls = [imageJob.input_json.referenceImageUrl, "https://media.example.test/product.png", "https://media.example.test/style.png", "https://media.example.test/slide-being-edited.png"];
  Object.assign(imageJob.input_json, { exploreFormat: "slideshow", referenceImageUrls: urls, additionalReferenceStartIndex: 2, regenerationReferenceIndex: 4 });
  await runGenerateImageJob(imageJob, context);
  assert.deepEqual(received.at(-1).reference, urls);
  assert.match(received.at(-1).prompt, /images 2 through 3 as the user's additional image references.*selected order.*image 4 as the existing slide being edited/s);
  const fingerprint = fingerprints.at(-1);
  delete imageJob.input_json.regenerationReferenceIndex;
  await runGenerateImageJob(imageJob, context);
  assert.notEqual(fingerprints.at(-1), fingerprint);
  for (const input of [{ regenerationReferenceIndex: 0 }, { regenerationReferenceIndex: 2 }, { regenerationReferenceIndex: "4" }, { regenerationReferenceIndex: 4, additionalReferenceStartIndex: undefined }]) {
    Object.assign(imageJob.input_json, { additionalReferenceStartIndex: 2, ...input });
    await assert.rejects(runGenerateImageJob(imageJob, context), /regeneration reference roles/);
  }
});

test("all three image providers receive the exact character prompt and chosen reference", async () => {
  const prompt = "An adult fashion creator with glossy makeup in a clean studio.\nHands outside frame. Pink satin dress.";
  for (const model of ["gpt_image", "gemini_3_pro", "nano_banana_2"]) {
    await runGenerateImageJob(job(model, prompt), context);
    assert.deepEqual(received.at(-1), { model, prompt, ratio: "9:16", reference: "https://media.example.test/owned-reference.png", nativeAspectRatio: false });
  }
});

test("slideshow GPT Image 2.5 jobs select Sunburst explicitly and retain the image input", async () => {
  const prompt = "Preserve this composition and replace the product";
  const output = await runGenerateImageJob(job("gpt_image_2_5", prompt), context);
  assert.deepEqual(received.at(-1), {
    model: "gpt-image-2.5-sunburst", prompt, ratio: "9:16",
    reference: "https://media.example.test/owned-reference.png",
    nativeAspectRatio: false,
  });
  assert.equal(output.model, "gpt_image_2_5");
  assert.equal(output.provider, "openai");
});

test("long character descriptions reach every provider without summaries or truncation", async () => {
  const prompt = "Precise requested styling and studio composition. ".repeat(300) + "Final detail: no desk, no props.";
  for (const model of ["gpt_image", "gemini_3_pro", "nano_banana_2"]) {
    await runGenerateImageJob(job(model, prompt), context);
    assert.equal(received.at(-1).prompt, prompt);
  }
});

test("character prompt limits are enforced while other image generators preserve long instructions", async () => {
  const before = received.length;
  await assert.rejects(runGenerateImageJob(job("gpt_image", "x".repeat(32001)), context), /32000 characters/);
  const generic = job("gpt_image", "x".repeat(2001));
  delete generic.input_json.characterSource;
  assert.equal(received.length, before);
  await runGenerateImageJob(generic, context);
  assert.equal(received.at(-1).prompt, generic.input_json.prompt);
});

function seedreamFixture({ shouldSubmit = true, status = "reserved", operationId = null, metadata = {} } = {}) {
  const events = [];
  const record = name => async input => { events.push({ name, ...input }); };
  const imageJob = job("seedream_5_pro", "A candid adult portrait with natural skin texture.");
  delete imageJob.input_json.characterSource;
  return { imageJob, events, context: { checkpoint: async () => {}, store: {
    reserveGenerationProviderOperation: async input => {
      events.push({ name: "reserve", ...input });
      return { shouldSubmit, operation: { status, provider_operation_id: operationId, metadata } };
    },
    markGenerationProviderSubmitted: record("submitted"),
    markGenerationProviderSucceeded: record("succeeded"),
    markGenerationOutputPersisted: record("persisted"),
    markGenerationProviderFailed: record("failed"),
    markGenerationProviderSubmissionUncertain: record("uncertain"),
  } } };
}

test("Seedream selection routes through Runway, preserves the reference and persists the provider task", async () => {
  const f = seedreamFixture();
  const output = await runGenerateImageJob(f.imageJob, f.context);
  assert.equal(output.model, "seedream_5_pro");
  assert.equal(output.provider, "runway");
  assert.equal(seedreamCalls.at(-1).referenceImageUrl, f.imageJob.input_json.referenceImageUrl);
  assert.equal(seedreamCalls.at(-1).prompt, f.imageJob.input_json.prompt);
  assert.equal(f.events[0].provider, "runway");
  assert.equal(f.events[0].operationKey, "runway-image");
  assert.equal(f.events.find(event => event.name === "submitted").providerOperationId, "saved-seedream-task");
  assert.deepEqual(f.events.findLast(event => event.name === "succeeded").metadata, {
    model: "seedream5_pro", stagingKey: "generation-staging/fixture-job/runway-image-source.png",
  });
  assert.equal(f.events.at(-1).name, "persisted");
});

test("Seedream retries resume the saved task and reuse staged images", async () => {
  const f = seedreamFixture({ shouldSubmit: false, status: "submitted", operationId: "existing-seedream-task" });
  await runGenerateImageJob(f.imageJob, f.context);
  assert.equal(seedreamCalls.at(-1).providerOperationId, "existing-seedream-task");
  assert.equal(f.events.some(event => event.name === "submitted"), false);
  const staged = seedreamFixture({ shouldSubmit: false, status: "provider_succeeded", operationId: "existing-seedream-task", metadata: { stagingKey: "saved-seedream-source.png" } });
  const before = seedreamCalls.length;
  await runGenerateImageJob(staged.imageJob, staged.context);
  assert.equal(seedreamCalls.length, before);
});

test("an uncertain Seedream reservation cannot submit a duplicate generation", async () => {
  const f = seedreamFixture({ shouldSubmit: false });
  const before = seedreamCalls.length;
  await assert.rejects(runGenerateImageJob(f.imageJob, f.context), ProviderSubmissionUncertainError);
  assert.equal(seedreamCalls.length, before);
});

test("Seedream polling failures retain the task and terminal failures disable resubmission", async () => {
  try {
    seedreamError = new Error("Temporary polling outage");
    const pending = seedreamFixture();
    await assert.rejects(runGenerateImageJob(pending.imageJob, pending.context), error => error.code === "provider_operation_pending");
    assert.equal(pending.events.find(event => event.name === "submitted").providerOperationId, "saved-seedream-task");
    assert.equal(pending.events.some(event => event.name === "uncertain" || event.name === "failed"), false);
    seedreamError = new ProviderOperationTerminalError("Provider rejected the image");
    const failed = seedreamFixture({ shouldSubmit: false, status: "submitted", operationId: "failed-task" });
    await assert.rejects(runGenerateImageJob(failed.imageJob, failed.context), ProviderOperationTerminalError);
    assert.equal(failed.events.find(event => event.name === "failed").retryAllowed, false);
  } finally {
    seedreamError = undefined;
  }
});

test("new Seedream jobs use OpenRouter with every owned reference, prompt and app output dimensions", async () => {
  const f = seedreamFixture();
  const refs = [f.imageJob.input_json.referenceImageUrl, "https://media.example.test/room.png", "https://media.example.test/light.png"];
  Object.assign(f.imageJob.input_json, { provider: "openrouter", characterSource: "ugc-pilot-characters", referenceImageUrls: refs });
  const legacyCalls = seedreamCalls.length, resolved = resolvedReferences.length;
  const output = await runGenerateImageJob(f.imageJob, f.context);
  assert.equal(output.model, "seedream_5_pro");
  assert.equal(output.provider, "openrouter");
  assert.equal(output.ratio, "9:16");
  assert.equal(output.width, 720);
  assert.equal(output.height, 1280);
  assert.equal(f.events[0].provider, "openrouter");
  assert.equal(f.events[0].operationKey, "openrouter-image");
  assert.equal(seedreamCalls.length, legacyCalls);
  assert.deepEqual(openrouterCalls.at(-1), {
    prompt: f.imageJob.input_json.prompt, aspectRatio: "9:16", referenceImageUrl: refs[0], referenceImageUrls: refs,
  });
  assert.deepEqual(resolvedReferences.slice(resolved), refs.map(url => ({ url, owner: "fixture-user" })));
  assert.deepEqual(f.events.findLast(event => event.name === "succeeded").metadata, {
    model: "bytedance-seed/seedream-5-0-pro", costUsd: 0.054,
    stagingKey: "generation-staging/fixture-job/openrouter-image-source.png",
  });
  assert.equal(f.events.at(-1).name, "persisted");
});

test("OpenRouter staged image recovery does not require a task ID or issue another paid request", async () => {
  const f = seedreamFixture({ shouldSubmit: false, status: "provider_succeeded", metadata: { stagingKey: "saved-seedream-source.png" } });
  f.imageJob.input_json.provider = "openrouter";
  const before = openrouterCalls.length;
  const output = await runGenerateImageJob(f.imageJob, f.context);
  assert.equal(output.provider, "openrouter");
  assert.equal(openrouterCalls.length, before);
  const uncertain = seedreamFixture({ shouldSubmit: false });
  uncertain.imageJob.input_json.provider = "openrouter";
  await assert.rejects(runGenerateImageJob(uncertain.imageJob, uncertain.context), ProviderSubmissionUncertainError);
  assert.equal(openrouterCalls.length, before);
});

test("an ambiguous OpenRouter image failure is recorded without switching to Runway or repeating a paid operation", async () => {
  const f = seedreamFixture();
  f.imageJob.input_json.provider = "openrouter";
  const before = seedreamCalls.length;
  try {
    openrouterError = new Error("Lost image submission response");
    await assert.rejects(runGenerateImageJob(f.imageJob, f.context), ProviderSubmissionUncertainError);
    assert.equal(seedreamCalls.length, before);
    assert.equal(f.events.find(event => event.name === "uncertain").operationKey, "openrouter-image");
    assert.equal(f.events.some(event => event.name === "persisted"), false);
  } finally { openrouterError = undefined; }
});

test("legacy Seedream reservations keep their original fingerprint and cannot use the new provider key", async () => {
  const legacy = seedreamFixture();
  await runGenerateImageJob(legacy.imageJob, legacy.context);
  const explicit = seedreamFixture();
  explicit.imageJob.input_json.provider = "openrouter";
  await runGenerateImageJob(explicit.imageJob, explicit.context);
  assert.equal(legacy.events[0].operationKey, "runway-image");
  assert.notEqual(legacy.events[0].requestFingerprint, explicit.events[0].requestFingerprint);
  for (const [model, route] of [["seedream_5_pro", "unknown"], ["gemini_3_pro", "unknown"], ["gemini_3_pro", "runway"]]) {
    const invalid = job(model, "An adult portrait");
    invalid.input_json.provider = route;
    await assert.rejects(runGenerateImageJob(invalid, context), /unsupported provider route/);
  }
});

test("Gemini 3 Pro hook starting frame with openrouter provider routes to openrouter-gemini-image", async () => {
  const selected = curatedFrames.frames[0], originalBytes = sceneBytes;
  try {
    sceneBytes = readFileSync(new URL(`../../../public${selected.publicPath}`, import.meta.url));
    const f = seedreamFixture(), prompt = "Photograph my influencer in the selected scene.";
    const partial = { version: 3, imageModel: "gemini_3_pro", ownerId: "fixture-user", draftId: "00000000-0000-4000-8000-000000000001",
      referenceId: selected.referenceId, sourceSha256: selected.sourceSha256,
      sourceFrame: { index: selected.index, timeSeconds: selected.timeSeconds, width: selected.width, height: selected.height, sha256: selected.sha256 },
      personImageAssetIds: ["00000000-0000-4000-8000-000000000002"], instructions: "" };
    const receipt = { ...partial, purpose: "hook_starting_frame", promptVersion: 4, inputKey: hookKeyframeGenerationInputKey(partial), promptSha256: createHash("sha256").update(prompt).digest("hex") };
    const refs = [`https://media.example.test/explore/hook-starting-frames/v1/${selected.sourceSha256}/${selected.sha256}.png`, "https://media.example.test/person.png"];
    f.imageJob.input_json = { generationId: "fixture-generation", model: "gemini_3_pro", provider: "openrouter",
      startingFrameTextCleanup: true, prompt, aspectRatio: "9:16", exploreFormat: "hook", referenceImageUrl: refs[0], referenceImageUrls: refs, hookKeyframe: receipt };
    const before = openrouterCalls.length;
    const result = await runGenerateImageJob(f.imageJob, f.context);
    assert.deepEqual(result.hookKeyframe, receipt);
    assert.equal(result.provider, "openrouter");
    assert.equal(openrouterCalls.length, before + 1);
    assert.equal(typeof openrouterCalls.at(-1).runStage, "function");
    assert.equal(openrouterCalls.at(-1).identityReferenceStartIndex, 1);
    assert.equal(openrouterCalls.at(-1).startingFrameTextCleanup, true);
    const custom = "Use Image 2's gray shirt, keeping the source room.";
    const customPartial = { ...partial, version: 5, sourceFrame: { ...partial.sourceFrame, index: 0, timeSeconds: 0 },
      customImagePrompt: custom, referenceOptions: { background: "photo", outfit: "source" }, preparationInputKey: "fixture-custom-outfit" };
    customPartial.preparationInputKey = JSON.stringify({ version: 4, ownerId: partial.ownerId, draftId: partial.draftId,
      referenceId: partial.referenceId, sourceSha256: partial.sourceSha256, sourceFrame: customPartial.sourceFrame,
      imageAssetIds: partial.personImageAssetIds, instructions: partial.instructions, customImagePrompt: custom, referenceOptions: customPartial.referenceOptions, imageModel: partial.imageModel });
    const customReceipt = { ...customPartial, purpose: "hook_starting_frame", promptVersion: 7,
      inputKey: hookKeyframeGenerationInputKey(customPartial), promptSha256: createHash("sha256").update(custom).digest("hex") };
    const next = seedreamFixture();
    next.imageJob.input_json = { ...f.imageJob.input_json, prompt: custom, hookKeyframe: customReceipt, startingFrameOutfitPrompt: custom, startingFramePipelineVersion: 2 };
    await runGenerateImageJob(next.imageJob, next.context);
    assert.equal(openrouterCalls.at(-1).startingFrameOutfitPrompt, custom);
    assert.equal(openrouterCalls.at(-1).imageSize, "2K");
    assert.equal(outputOptions.at(-1).requireMatchingAspectRatio, true);
    assert.equal(openrouterCalls.at(-1).stage2Version, undefined);
    const v8Job = seedreamFixture();
    const v8Receipt = { ...customReceipt, promptVersion: 8 };
    v8Job.imageJob.input_json = { ...next.imageJob.input_json, hookKeyframe: v8Receipt };
    await runGenerateImageJob(v8Job.imageJob, v8Job.context);
    assert.equal(openrouterCalls.at(-1).stage2Version, undefined);
    const v9Job = seedreamFixture();
    v9Job.imageJob.input_json = { ...next.imageJob.input_json, hookKeyframe: { ...customReceipt, promptVersion: 9 } };
    await runGenerateImageJob(v9Job.imageJob, v9Job.context);
    assert.equal(openrouterCalls.at(-1).stage2Version, 2);
    assert.equal(openrouterCalls.at(-1).referenceId, v8Receipt.referenceId);
    assert.equal(openrouterCalls.at(-1).sourceSha256, v8Receipt.sourceSha256);
    const lostAggregate = seedreamFixture();
    lostAggregate.imageJob.input_json = { ...next.imageJob.input_json };
    lostAggregate.context.store.markGenerationProviderSucceeded = async () => { throw Error("Database unavailable"); };
    await assert.rejects(runGenerateImageJob(lostAggregate.imageJob, lostAggregate.context),
      error => error.code === "image_stage_persistence_pending");
    assert.deepEqual(openrouterCalls.at(-1).referenceOptions, customPartial.referenceOptions);
    const mismatch = seedreamFixture();
    mismatch.imageJob.input_json = { ...next.imageJob.input_json, startingFrameOutfitPrompt: "Different outfit request" };
    const beforeMismatch = openrouterCalls.length;
    await assert.rejects(runGenerateImageJob(mismatch.imageJob, mismatch.context), /do not match the saved custom prompt/);
    assert.equal(openrouterCalls.length, beforeMismatch);
    const invalidVersion = seedreamFixture();
    invalidVersion.imageJob.input_json = { ...next.imageJob.input_json, startingFramePipelineVersion: 3 };
    await assert.rejects(runGenerateImageJob(invalidVersion.imageJob, invalidVersion.context), /Invalid starting-frame pipeline version/);
    assert.equal(openrouterCalls.length, beforeMismatch);
  } finally { sceneBytes = originalBytes; }
});


test("face_swap mode routes base and influencer images to performOpenRouterFaceSwap", async () => {
  const f = seedreamFixture();
  const refs = ["https://media.example.test/slide-1.png", "https://media.example.test/influencer.png"];
  f.imageJob.input_json = {
    generationId: "fixture-face-swap-gen",
    model: "gemini_3_pro",
    provider: "openrouter",
    mode: "face_swap",
    prompt: "Lock identity carefully.",
    aspectRatio: "4:5",
    referenceImageUrl: refs[0],
    referenceImageUrls: refs,
  };
  const before = openrouterCalls.length;
  const result = await runGenerateImageJob(f.imageJob, f.context);
  assert.equal(result.provider, "openrouter");
  assert.equal(openrouterCalls.length, before + 1);
  assert(openrouterCalls.at(-1).baseImage);
  assert(openrouterCalls.at(-1).influencerImage);
  assert.equal(openrouterCalls.at(-1).aspectRatio, "4:5");
  assert.equal(typeof openrouterCalls.at(-1).runStage, "function");
  assert.equal(openrouterCalls.at(-1).startingFrameTextCleanup, undefined);
});

test("historical slideshow face-swap child jobs keep their slot without requiring a new business-copy snapshot", async () => {
  const f = seedreamFixture();
  const slot = { version: 1, batchKey: "legacy-swap", slideIndex: 1, slideCount: 2, versionIndex: 1, versionCount: 1 };
  const refs = ["https://media.example.test/finished-slide.png", "https://media.example.test/face.png"];
  f.imageJob.input_json = { generationId: "legacy-slide-face", model: "gemini_3_pro", provider: "openrouter", mode: "face_swap",
    prompt: "Replace facial identity only.", aspectRatio: "4:5", referenceImageUrl: refs[0], referenceImageUrls: refs,
    exploreFormat: "slideshow", slideshowGeneration: slot };
  const before = openrouterCalls.length;
  const result = await runGenerateImageJob(f.imageJob, f.context);
  assert.deepEqual(result.slideshowGeneration, slot);
  assert.equal(openrouterCalls.length, before + 1);
  assert.equal(openrouterCalls.at(-1).identityPromptVersion, undefined, "Historical prompt fingerprints stay unchanged");
  const invalidBase = structuredClone(f.imageJob);
  Object.assign(invalidBase.input_json, { model: "gpt_image_2_5_flare" });
  delete invalidBase.input_json.mode; delete invalidBase.input_json.provider;
  await assert.rejects(runGenerateImageJob(invalidBase, f.context), /saved business context/);
});

test("new character OpenRouter jobs preserve full prompts and all references without using direct Google", async () => {
  const f = seedreamFixture();
  const prompt = "Selected navy suit and black bob. ".repeat(100).trim();
  const refs = ["https://media.example.test/character.png", "https://media.example.test/room.png", "https://media.example.test/outfit.png"];
  f.imageJob.input_json = { generationId: "character-router-test", model: "gemini_3_pro", provider: "openrouter",
    characterSource: "ugc-pilot-characters", characterVersion: 2, promptSource: "user", mode: "custom",
    prompt, aspectRatio: "9:16", referenceImageUrl: refs[0], referenceImageUrls: refs };
  const before = openrouterCalls.length, googleBefore = received.length;
  const output = await runGenerateImageJob(f.imageJob, f.context);
  assert.equal(output.provider, "openrouter");
  assert.equal(openrouterCalls.length, before + 1);
  assert.equal(received.length, googleBefore);
  assert.equal(openrouterCalls.at(-1).prompt, prompt);
  assert.equal(openrouterCalls.at(-1).referenceImages.length, 3);
  assert.equal(openrouterCalls.at(-1).imageSize, "2K");
});

test("starting-frame cleanup policy cannot silently change standalone face swap", async () => {
  const f = seedreamFixture();
  Object.assign(f.imageJob.input_json, { model: "gemini_3_pro", provider: "openrouter", mode: "face_swap",
    startingFrameTextCleanup: true });
  const before = openrouterCalls.length;
  await assert.rejects(runGenerateImageJob(f.imageJob, f.context), /Invalid starting-frame text cleanup policy/);
  assert.equal(openrouterCalls.length, before);
});

test("stage-marked retries resume the pipeline, while unmarked uncertain jobs never submit again", async () => {
  for (const metadata of [{ pipelineVersion: 1 }, {}]) {
    const f = seedreamFixture({ shouldSubmit: false, metadata });
    Object.assign(f.imageJob.input_json, { model: "gemini_3_pro", provider: "openrouter", mode: "face_swap",
      referenceImageUrl: "https://media.example.test/base.png",
      referenceImageUrls: ["https://media.example.test/base.png", "https://media.example.test/face.png"] });
    const before = openrouterCalls.length;
    if (metadata.pipelineVersion) {
      await runGenerateImageJob(f.imageJob, f.context);
      assert.equal(openrouterCalls.length, before + 1);
      assert.equal(typeof openrouterCalls.at(-1).runStage, "function");
      assert.equal(f.events.find(event => event.name === "succeeded").metadata.stagesComplete, true);
    } else {
      await assert.rejects(runGenerateImageJob(f.imageJob, f.context), ProviderSubmissionUncertainError);
      assert.equal(openrouterCalls.length, before);
    }
  }
});

test("a pipeline failure cannot write a successful aggregate operation or final output", async () => {
  const f = seedreamFixture();
  Object.assign(f.imageJob.input_json, { model: "gemini_3_pro", provider: "openrouter", mode: "face_swap",
    referenceImageUrl: "https://media.example.test/base.png",
    referenceImageUrls: ["https://media.example.test/base.png", "https://media.example.test/face.png"] });
  try {
    openrouterError = new Error("Image harmonization failed");
    await assert.rejects(runGenerateImageJob(f.imageJob, f.context), /harmonization failed/);
    assert.equal(f.events.some(event => event.name === "succeeded" || event.name === "persisted"), false);
  } finally { openrouterError = undefined; }
});

test("face swap worker forwards every supporting identity photo and rejects excess before provider submission", async () => {
  for (const count of [5, 6]) {
    const f = seedreamFixture();
    const refs = Array.from({ length: count }, (_, i) => `https://media.example.test/ref-${i}.png`);
    Object.assign(f.imageJob.input_json, { model: "gemini_3_pro", provider: "openrouter", mode: "face_swap", referenceImageUrl: refs[0], referenceImageUrls: refs });
    const before = openrouterCalls.length;
    if (count === 6) {
      await assert.rejects(runGenerateImageJob(f.imageJob, f.context), /one to four photos/);
      assert.equal(openrouterCalls.length, before);
    } else {
      await runGenerateImageJob(f.imageJob, f.context);
      assert.equal(openrouterCalls.length, before + 1);
      assert.equal(openrouterCalls.at(-1).supportingIdentityImages.length, 3);
      assert.equal(typeof openrouterCalls.at(-1).runStage, "function");
    }
  }
});

function openingReceipt(model, prompt) {
  const partial = { version: 5, imageModel: model, ownerId: "fixture-user", draftId: "00000000-0000-4000-8000-000000000001",
    referenceId: "hook", sourceSha256: "a".repeat(64), sourceFrame: { index: 0, timeSeconds: 0, width: 720, height: 1280,
      sha256: createHash("sha256").update(sceneBytes).digest("hex") }, personImageAssetIds: ["00000000-0000-4000-8000-000000000002"], instructions: "" };
  partial.preparationInputKey = JSON.stringify({ version: 4, ownerId: partial.ownerId, draftId: partial.draftId, referenceId: partial.referenceId,
    sourceSha256: partial.sourceSha256, sourceFrame: partial.sourceFrame, imageAssetIds: partial.personImageAssetIds, instructions: "", imageModel: model });
  return { ...partial, purpose: "hook_starting_frame", promptVersion: 7, inputKey: hookKeyframeGenerationInputKey(partial), promptSha256: createHash("sha256").update(prompt).digest("hex") };
}

function startingFrameJob(model, prompt, harmonizer) {
  const f = seedreamFixture();
  const receipt = openingReceipt(model, prompt);
  const refs = [`https://media.example.test/explore/hook-starting-frames/v1/${receipt.sourceSha256}/${receipt.sourceFrame.sha256}.png`, "https://media.example.test/person.png"];
  f.imageJob.input_json = { generationId: "fixture-generation", model, ...(model === "seedream_5_pro" ? { provider: "openrouter" } : {}),
    prompt, aspectRatio: "9:16", exploreFormat: "hook", referenceImageUrl: refs[0], referenceImageUrls: refs, hookKeyframe: receipt,
    ...(harmonizer ? { startingFrameHarmonizer: true } : {}) };
  return f;
}

test("new Seedream, Nano Banana and GPT starting frames use the same harmonizer; older jobs and Gemini do not run it twice", async () => {
  const prompt = "Keep source lighting and clothing.";
  const previousProvider = providerBuffer;
  try {
    const plain = startingFrameJob("seedream_5_pro", prompt, false);
    await runGenerateImageJob(plain.imageJob, plain.context);
    assert.equal(plain.events.some(event => event.operationKey === "openrouter-image-harmonize-v1"), false);
    const plainFingerprint = plain.events.find(event => event.name === "reserve").requestFingerprint;

    providerBuffer = await sharp({ create: { width: 64, height: 96, channels: 3, background: { r: 180, g: 140, b: 120 } } }).png().toBuffer();
    const expected = await harmonizeStartingFrameImage(providerBuffer);
    for (const model of ["seedream_5_pro", "nano_banana_2", "nano_banana_2_1", "gpt_image", "gpt_image_2_5"]) {
      const f = startingFrameJob(model, prompt, true);
      const providerCalls = received.length + openrouterCalls.length;
      const start = uploaded.length;
      await runGenerateImageJob(f.imageJob, f.context);
      assert.equal(received.length + openrouterCalls.length, providerCalls + 1);
      assert.equal(f.events.filter(event => event.operationKey === "openrouter-image-harmonize-v1" && event.name === "reserve").length, 1);
      const finalImage = uploaded.slice(start).find(item => item.key.startsWith("images/generated/"));
      const actual = await sharp(finalImage.buffer).ensureAlpha().raw().toBuffer();
      const harmonized = await sharp(expected.buffer).ensureAlpha().raw().toBuffer();
      assert.deepEqual(actual, harmonized);
      assert.notEqual(f.events.find(event => event.name === "reserve").requestFingerprint, plainFingerprint);
    }

    providerBuffer = Buffer.from("not-an-image");
    const failed = startingFrameJob("seedream_5_pro", prompt, true);
    const start = uploaded.length;
    await assert.rejects(runGenerateImageJob(failed.imageJob, failed.context), /harmonization failed/);
    assert.equal(failed.events.some(event => event.name === "failed" && event.operationKey === "openrouter-image-harmonize-v1"), true);
    assert.equal(uploaded.slice(start).some(item => item.key.startsWith("images/generated/")), false);

    const gemini = startingFrameJob("gemini_3_pro", prompt, true);
    gemini.imageJob.input_json.provider = "openrouter";
    const before = openrouterCalls.length;
    await assert.rejects(runGenerateImageJob(gemini.imageJob, gemini.context), /Seedream, Nano Banana, or GPT Image/);
    assert.equal(openrouterCalls.length, before);
    const slide = job("gpt_image", prompt);
    delete slide.input_json.characterSource;
    slide.input_json.exploreFormat = "slideshow";
    slide.input_json.startingFrameHarmonizer = true;
    await assert.rejects(runGenerateImageJob(slide, context), /Seedream, Nano Banana, or GPT Image/);
  } finally {
    providerBuffer = previousProvider;
  }
});

test("GPT Image 2.6 Sunburst/Flare and Seedream 5.5 route to their exact 2026 provider models", async () => {
  const recStart = received.length;
  const orStart = openrouterCalls.length;

  const gpt26 = job("gpt_image_2_6", "Editorial studio character portrait.");
  await runGenerateImageJob(gpt26, context);
  assert.equal(received[recStart].model, "gpt-image-2.6-sunburst");

  const gpt26Flare = job("gpt_image_2_6_flare", "Slideshow crisp visual.");
  delete gpt26Flare.input_json.characterSource;
  await runGenerateImageJob(gpt26Flare, context);
  assert.equal(received[recStart + 1].model, "gpt-image-2.6-flare");

  const seedream55 = job("seedream_5_5", "Editorial white-studio character sheet.");
  seedream55.input_json.provider = "openrouter";
  seedream55.input_json.aspectRatio = "16:9";
  await runGenerateImageJob(seedream55, context);
  assert.deepEqual(openrouterCalls[orStart], {
    prompt: "Editorial white-studio character sheet.",
    aspectRatio: "16:9",
    model: "bytedance-seed/seedream-5-5",
    resolution: "2K",
    referenceImageUrl: "https://media.example.test/owned-reference.png",
  });
});

test("nano_banana_2_1 with provider openrouter routes to OpenRouter Nano Banana 2.1 and character nano_banana_2 requests 2K", async () => {
  const orStart = openrouterCalls.length;
  const recStart = received.length;

  const nb21 = job("nano_banana_2_1", "Crisp studio creator portrait.");
  nb21.input_json.provider = "openrouter";
  await runGenerateImageJob(nb21, context);
  assert.equal(received.length, recStart, "nano_banana_2_1 with provider openrouter must not fall through to direct Gemini");
  assert.equal(openrouterCalls[orStart].model, "google/gemini-nano-banana-2.1");
  assert.equal(openrouterCalls[orStart].imageSize, "2K");

  const nb2NonChar = job("nano_banana_2", "Clean product shot.");
  delete nb2NonChar.input_json.characterSource;
  nb2NonChar.input_json.provider = "openrouter";
  await runGenerateImageJob(nb2NonChar, context);
  assert.equal(openrouterCalls[orStart + 1].model, "google/gemini-nano-banana-2.1");
  assert.equal(openrouterCalls[orStart + 1].imageSize, "1K");
});
