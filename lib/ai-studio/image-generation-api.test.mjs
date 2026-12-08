import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { mock, test } from "node:test";
import { slideshowBusinessContextPrompt } from "../../worker/src/lib/slideshow-business-context.ts";
import { slideshowGenerationPrompt } from "../../worker/src/lib/slideshow-generation-contract.ts";
import { slideshowSlotPrompt } from "../../worker/src/lib/slideshow-generation-batch.ts";
import { getCreatorSlideshowAccounts, getCreatorSlideshowReference } from "../explore/creator-slideshows.ts";
import { resolveCreatorSlideDelivery, verifyCreatorSlideDelivery } from "../../worker/src/lib/creator-slide-delivery.ts";

registerHooks({ resolve(specifier, context, next) {
  return next(specifier === "next/server" ? "next/server.js" : specifier, context);
} });
const local = file => new URL(file, import.meta.url);
const jobs = [], reservations = [], releases = [];
const referenceReads = [];
const savedJobs = new Map();
const originalJobs = new Map();
const planningCalls = [];
let planClarifications = [];
mock.module(local("../explore/recreate-catalog.ts"), { namedExports: {
  getRecreateReference: id => id === "named-source" ? { id, format: "slideshow", slides: Array.from({ length: 4 }, (_, index) => ({ id: `slide-${index + 1}`, url: `https://owned-media.example.test/slide-${index + 1}.png` })) } : null,
} });
class SlideshowPlanError extends Error { constructor(message, status = 422) { super(message); this.status = status; } }
mock.module(local("../explore/slideshow-plan-service.ts"), { namedExports: {
  SlideshowPlanError,
  planSlideshowRequest: async (owner, key, input, businessContext) => {
    planningCalls.push({ owner, key, input, businessContext });
    return { version: 1, clarifications: planClarifications, unusedUploadIds: [], slides: input.targetIds.map((id, index) => ({ targetId: id, baseUploadId: null,
      instructions: index === 0 ? 'Set the headline to "Keep it simple" and use Upload A as the product.' : "Put Upload B in the laptop screen.", preserve: ["Keep the surrounding scene"],
      attachments: input.images.filter(image => image.kind === "upload").slice(index, index + 1).map(image => ({ imageId: image.id, role: index === 0 ? "product" : "screenshot" })),
    })) };
  },
} });
let contextFails = false;
class SlideshowBusinessContextUnavailableError extends Error { status = 409; }
mock.module(local("../explore/slideshow-business-context.ts"), { namedExports: {
  SlideshowBusinessContextUnavailableError,
  loadSlideshowBusinessContext: async owner => { assert.equal(owner, "image-owner"); if (contextFails) throw new SlideshowBusinessContextUnavailableError("Save business context first"); return { businessProfileId: "business-profile", businessProfileVersion: 3, businessContext: { businessName: "UGC Pilot", productSummary: "Content creation for businesses" } }; },
  slideshowBusinessContextPrompt,
} });
let queueFails = false;
let authFails = false;
let actorEmail = null;
let attachmentAsset = {
  id: "11111111-1111-4111-8111-111111111111", user_id: "image-owner", collection: "image", status: "ready",
  mime_type: "image/png", file_size_bytes: 1024, url: "https://owned-media.example.test/subject.png",
};
const extraAssets = new Map(Array.from({ length: 14 }, (_, index) => {
  const id = `22222222-2222-4222-8222-${String(index + 1).padStart(12, "0")}`;
  return [id, { ...attachmentAsset, id, url: `https://owned-media.example.test/extra-${index + 1}.png` }];
}));
class FirebaseAuthRequestError extends Error { status = 401; }
class BillingAccessError extends Error { status = 402; }

// Mock all side effects while exercising the real API parser and queue payload.
mock.method(globalThis, "fetch", async () => assert.fail("No network calls are allowed"));
mock.module(local("../queues/job-queue.ts"), { namedExports: { getMissingJobQueueEnvVars: () => [] } });
mock.module(local("./server-access.ts"), { namedExports: {
  requireAIStudioProUser: async () => { if (authFails) throw new FirebaseAuthRequestError("Sign in required"); return { uid: "image-owner", email: actorEmail, emailVerified: true }; },
} });
mock.module(local("../firebase/server-auth.ts"), { namedExports: { FirebaseAuthRequestError } });
mock.module(local("../jobs/background-jobs.ts"), { namedExports: { getBackgroundJobById: async id => originalJobs.get(id) ?? null, getMissingBackgroundJobStorageEnvVars: () => [] } });
mock.module(local("../jobs/background-job-service.ts"), { namedExports: {
  createAndDispatchBackgroundJob: async input => {
    if (queueFails) throw new BillingAccessError("Queue fixture unavailable");
    if (!savedJobs.has(input.idempotencyKey)) {
      savedJobs.set(input.idempotencyKey, { ...input, id: crypto.randomUUID() });
      jobs.push(input);
    }
    return savedJobs.get(input.idempotencyKey);
  },
} });
mock.module(local("../storage/storage.ts"), { namedExports: {
  isTrustedStorageUrl: url => new URL(url).hostname === "owned-media.example.test",
} });
mock.module(local("../media/media-reference.ts"), { namedExports: {
  canonicalMediaReference: async (value, owner) => { assert.equal(owner, "image-owner"); referenceReads.push({ value, owner }); if (typeof value === "string" && value.includes("foreign")) throw new Error("Reference unavailable"); return value; },
  isTrustedMediaReferenceUrl: url => new URL(url).hostname === "owned-media.example.test",
} });
mock.module(local("../media/media-storage.ts"), { namedExports: {
  getMediaAssetForOwner: async ({ assetId, userId }) => {
    assert.equal(userId, "image-owner");
    return assetId === "11111111-1111-4111-8111-111111111111" ? attachmentAsset : extraAssets.get(assetId) ?? null;
  },
} });
mock.module(local("../billing/subscription-db.ts"), { namedExports: {
  BillingAccessError,
  deliverBillingUsageForJob: async () => {},
  getGenerationCreditCost: kind => { assert.equal(kind, "image"); return 5; },
  reserveBillingCredits: async input => { reservations.push(input); },
  releaseBillingCredits: async input => { releases.push(input); },
} });
const { handleAIStudioImageGeneration, handleAIStudioImageStatus } = await import("./image-generation-api.ts");
const referenceImageUrl = "https://owned-media.example.test/owned-reference.png";

test("all ten private TikTok slide sets reach exact ordered source plans and frozen generation jobs only for the pilot email", {skip:getCreatorSlideshowAccounts({email:"vtu19403@veltech.edu.in",emailVerified:true}).length===0&&"Private slideshow fixtures or package key are unavailable in this public clone."},async () => {
  const actor = { email:"vtu19403@veltech.edu.in",emailVerified:true };
  process.env.CREATOR_REFERENCE_SIGNING_SECRET = "private-slideshow-test-secret-at-least-32-characters";
  actorEmail = actor.email;
  let total = 0;
  try {
    for (const entry of getCreatorSlideshowAccounts(actor)[0].items) {
      const reference = getCreatorSlideshowReference(entry.id,actor);
      const urls = reference.slides.map(slide=>slide.url), before = jobs.length;
      const body = { exploreFormat:"slideshow",model:"gpt_image_2_5",quantity:1,slideshowSlideCount:urls.length,prompt:'Adapt these marketing slides to my saved business. Preserve the source order.',
        referenceImageUrl:urls[0],referenceImageUrls:urls,slideshowContext:{version:1,sources:reference.slides.map((slide,index)=>({referenceId:reference.id,slideId:slide.id,slideNumber:index+1})),uploads:[]} };
      const key=crypto.randomUUID(), response = await handleAIStudioImageGeneration(post(body,key));
      assert.equal(response.status,202,await response.clone().text());
      const created = jobs.slice(before); assert.equal(created.length,urls.length);
      for(const [index,job] of created.entries()) {
        assert.equal(job.input.referenceImageUrls[0],urls[index]);
        assert.equal(new URL(job.input.referenceImageUrls[0]).search,"");
        assert.equal(job.input.slideshowReferenceContract.plan.sourceSlideNumber,index+1);
        assert.equal(job.input.slideshowRemixSource.sourceUrl,urls[index]);
        assert.ok(verifyCreatorSlideDelivery(resolveCreatorSlideDelivery(urls[index])));
      }
      actorEmail="other@example.com";
      const beforeCalls=planningCalls.length, beforeCredits=reservations.length;
      assert.equal((await handleAIStudioImageGeneration(post(body,crypto.randomUUID()))).status,400);
      assert.equal(planningCalls.length,beforeCalls);assert.equal(reservations.length,beforeCredits);
      actorEmail=actor.email;total+=urls.length;
    }
    assert.equal(total,39);
  } finally { actorEmail=null;delete process.env.CREATOR_REFERENCE_SIGNING_SECRET; }
});
function post(body, key) {
  return new Request("https://www.getugcpilot.com/api/ai-studio/images/generate", {
    method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify(body),
  });
}

function namedRequest() {
  const ids = [attachmentAsset.id, [...extraAssets.keys()][0]];
  return { exploreFormat: "slideshow", model: "gpt_image_2_5", quantity: 2, slideshowSlideCount: 2,
    prompt: 'On Source slide 1 set the headline to "Keep it simple" using Upload A as the product. On Source slide 4 put Upload B inside the laptop.',
    referenceImageUrls: [1, 4].map(number => `https://owned-media.example.test/slide-${number}.png`), referenceImageAssetIds: ids,
    slideshowContext: { version: 1, sources: [1, 4].map(number => ({ referenceId: "named-source", slideId: `slide-${number}`, slideNumber: number })), uploads: ids.map((assetId, index) => ({ assetId, name: `Upload ${index ? "B" : "A"}` })) } };
}

test("named original slides 1 and 4 isolate their own upload, prompt and base-first inputs in both versions", async () => {
  const request = namedRequest(), key = crypto.randomUUID(), before = jobs.length;
  const response = await handleAIStudioImageGeneration(post(request, key));
  assert.equal(response.status, 202, await response.clone().text());
  const queued = jobs.slice(before); assert.equal(queued.length, 4);
  assert.deepEqual(planningCalls.at(-1).input.images.map(image => image.label), ["Source slide 1", "Source slide 4", "Upload A", "Upload B"]);
  assert.equal(planningCalls.at(-1).businessContext.businessContext.businessName, "UGC Pilot");
  assert.equal(planningCalls.at(-1).businessContext.businessProfileVersion, 3);
  for (const [index, job] of queued.entries()) {
    const second = index % 2 === 1;
    const roles = job.input.slideshowReferenceContract;
    assert.equal(roles.version, 4); assert.deepEqual(roles.styleReferenceIndices, [1]); assert.deepEqual(roles.attachmentReferenceIndices, [2]);
    assert.equal(roles.plan.sourceSlideNumber, second ? 4 : 1); assert.equal(roles.plan.outputSlideIndex, second ? 2 : 1);
    assert.deepEqual(job.input.referenceImageUrls, [request.referenceImageUrls[second ? 1 : 0], second ? extraAssets.get(request.referenceImageAssetIds[1]).url : attachmentAsset.url]);
    assert.equal(job.input.referenceImageUrl, job.input.referenceImageUrls[0]);
    const effective = slideshowGenerationPrompt(job.input.prompt, "4:5", roles);
    assert.match(effective, second ? /Upload B; role: screenshot/ : /Upload A; role: product/);
    assert.doesNotMatch(effective, second ? /Keep it simple|Upload A/ : /Upload B|laptop screen/);
    assert.equal(job.input.prompt, request.prompt, "Keep the original request for history, independently of execution");
    assert.deepEqual(job.input.slideshowBusinessContext, planningCalls.at(-1).businessContext);
    assert.deepEqual(job.input.slideshowRemixSource, { format: "slideshow", referenceId: null, sourceUrl: request.referenceImageUrls[second ? 1 : 0] });
  }
  assert.deepEqual(queued[0].input.slideshowReferenceContract, queued[2].input.slideshowReferenceContract);
  assert.deepEqual(queued[1].input.slideshowReferenceContract, queued[3].input.slideshowReferenceContract);
});

test("named planning uses the owner's saved profile rather than browser-injected business facts", async () => {
  const request = { ...namedRequest(), businessContext: { businessName: "Injected product" }, slideshowBusinessContext: { businessProfileVersion: 999 } };
  const response = await handleAIStudioImageGeneration(post(request, crypto.randomUUID()));
  assert.equal(response.status, 202, await response.clone().text());
  const snapshot = planningCalls.at(-1).businessContext;
  assert.equal(snapshot.businessProfileId, "business-profile"); assert.equal(snapshot.businessProfileVersion, 3);
  assert.equal(snapshot.businessContext.businessName, "UGC Pilot");
});

test("dedicated face photos and exact target reach the actual API/planner boundary without generic uploads", async () => {
  const request = namedRequest();
  delete request.referenceImageAssetIds;
  request.slideshowContext.uploads = [];
  request.prompt = 'Swap the selected face on Slide 1 and adapt content for my business. Use Vidmake as the name.';
  request.slideshowFaceSelection = { influencer: { id: attachmentAsset.id, url: "https://untrusted.invalid/ignored.png", referencePhotos: [{ id: [...extraAssets.keys()][0] }] }, slideIds: ["slide-1"], sources: [] };
  const response = await handleAIStudioImageGeneration(post(request, crypto.randomUUID()));
  assert.equal(response.status, 202, await response.clone().text());
  const named = planningCalls.at(-1).input;
  assert.deepEqual(named.faceSwap, { targetIds: ["source:named-source:slide-1"], identityAssetIds: [attachmentAsset.id, [...extraAssets.keys()][0]], identityImageUrls: [attachmentAsset.url, extraAssets.values().next().value.url] });
  assert.equal(named.images.filter(image => image.kind === "upload").length, 0, "post-generation identity photos are not generic layout attachments");
  assert.equal(named.prompt, request.prompt, "explicit name correction and authored words remain intact");
  request.slideshowFaceSelection.slideIds = ["slide-4", "slide-1"];
  assert.equal((await handleAIStudioImageGeneration(post(request, crypto.randomUUID()))).status, 202);
  assert.deepEqual(planningCalls.at(-1).input.faceSwap.targetIds, ["source:named-source:slide-1", "source:named-source:slide-4"], "face targets retain original selected source order");
});

test("missing, foreign, deleted or invalid face selections fail before planning or image credit reservation", async () => {
  const request = namedRequest();
  delete request.referenceImageAssetIds;
  request.slideshowContext.uploads = [];
  const valid = { influencer: { id: attachmentAsset.id }, slideIds: ["slide-1"] };
  const beforeCalls = planningCalls.length, beforeCredits = reservations.length;
  for (const selection of [{ ...valid, slideIds: [] }, { ...valid, slideIds: ["slide-2"] }, { ...valid, slideIds: ["slide-1", "slide-1"] },
    { ...valid, influencer: { id: crypto.randomUUID() } }, { ...valid, influencer: { id: attachmentAsset.id, referencePhotos: [{ id: attachmentAsset.id }] } }]) {
    assert.equal((await handleAIStudioImageGeneration(post({ ...request, slideshowFaceSelection: selection }, crypto.randomUUID()))).status, 400);
  }
  const original = attachmentAsset;
  try {
    for (const changes of [{ user_id: "other" }, { deleted_at: new Date().toISOString() }, { status: "pending" }, { mime_type: "video/mp4" }, { file_size_bytes: 26 * 1024 * 1024 }]) {
      attachmentAsset = { ...original, ...changes };
      const result = await handleAIStudioImageGeneration(post({ ...request, slideshowFaceSelection: valid }, crypto.randomUUID()));
      assert.equal(result.status, 400, await result.clone().text());
    }
  } finally { attachmentAsset = original; }
  assert.equal(planningCalls.length, beforeCalls);
  assert.equal(reservations.length, beforeCredits);
});

test("clarifications and stale original identities cannot reserve image credits or dispatch", async () => {
  const before = reservations.length, queued = jobs.length;
  planClarifications = ["Should Upload B go on Source slide 1 or Source slide 4?"];
  try {
    const response = await handleAIStudioImageGeneration(post(namedRequest(), crypto.randomUUID()));
    assert.equal(response.status, 422); assert.match((await response.json()).message, /Upload B/);
  } finally { planClarifications = []; }
  const stale = namedRequest(); stale.slideshowContext.sources[1].slideNumber = 3;
  assert.equal((await handleAIStudioImageGeneration(post(stale, crypto.randomUUID()))).status, 400);
  assert.equal(reservations.length, before); assert.equal(jobs.length, queued);
});

test("named recreation edits the accepted result and inherits its original Remix source rather than the newly selected cover", async () => {
  const request = namedRequest(), before = jobs.length;
  delete request.slideshowSlideCount; request.quantity = 1;
  request.referenceImageAssetIds = request.referenceImageAssetIds.slice(0, 1);
  request.slideshowContext.uploads = request.slideshowContext.uploads.slice(0, 1);
  const target = [...extraAssets.values()][1], previous = { ...target };
  Object.assign(target, { source_type: "generated_image", source_record_id: "original-job" });
  request.regenerationImageAssetId = target.id;
  const provenance = { format: "slideshow", referenceId: null, sourceUrl: request.referenceImageUrls[1] };
  originalJobs.set("original-job", { userId: "image-owner", jobType: "generate_image", input: { exploreFormat: "slideshow", slideshowReferenceContract: { version: 4 }, slideshowRemixSource: provenance } });
  try {
    const response = await handleAIStudioImageGeneration(post(request, crypto.randomUUID()));
    assert.equal(response.status, 202, await response.clone().text());
    const queued = jobs[before];
    assert.deepEqual(queued.input.referenceImageUrls, [target.url, attachmentAsset.url]);
    assert.deepEqual(queued.input.slideshowReferenceContract.styleReferenceIndices, []);
    assert.equal(queued.input.slideshowReferenceContract.regenerationReferenceIndex, 1);
    assert.equal(queued.input.slideshowReferenceContract.plan.images[0].label, "Current slide");
    assert.deepEqual(queued.input.slideshowRemixSource, provenance);
  } finally { extraAssets.set(target.id, previous); originalJobs.clear(); }
});

test("five selected slides and two versions create ten ordered, independently billed outputs with business context", async () => {
  const layouts = Array.from({ length: 5 }, (_, index) => `https://owned-media.example.test/slide-${index + 1}.png`);
  for (const model of ["gpt_image_2_5_flare", "gpt_image_2_5"]) {
    const key = crypto.randomUUID(), before = jobs.length, credits = reservations.length;
    const input = { exploreFormat: "slideshow", model, prompt: "Adapt the reference to my business", referenceImageUrls: layouts, quantity: 2, slideshowSlideCount: 5 };
    const response = await handleAIStudioImageGeneration(post(input, key));
    assert.equal(response.status, 202);
    const result = await response.json();
    assert.equal(result.jobs.length, 10); assert.equal(result.partial, false);
    assert.equal(reservations.length - credits, 10);
    for (const [index, queued] of jobs.slice(before).entries()) {
      assert.deepEqual(queued.input.slideshowGeneration, { version: 1, batchKey: key, slideIndex: index % 5 + 1, slideCount: 5, versionIndex: Math.floor(index / 5) + 1, versionCount: 2 });
      assert.equal(queued.input.slideshowReferenceContract.styleReferenceIndices[0], index % 5 + 1);
      assert.equal(queued.input.slideshowReferenceContract.version, 3);
      assert.equal(queued.input.prompt, input.prompt);
      assert.equal(queued.input.slideshowBusinessContext.businessContext.businessName, "UGC Pilot");
      assert.equal(queued.input.businessProfileVersion, 3);
    }
    const replay = await (await handleAIStudioImageGeneration(post(input, key))).json();
    assert.deepEqual(replay.jobs, result.jobs); assert.equal(jobs.length - before, 10);
  }
});

test("invalid deck sizes and missing business context cannot reserve credits", async () => {
  const before = reservations.length;
  for (const count of [0, 11, 2.5, "5"]) {
    assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Create slides", referenceImageUrl, slideshowSlideCount: count }, crypto.randomUUID()))).status, 400);
  }
  assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Create slides", referenceImageUrl, slideshowSlideCount: 5 }, crypto.randomUUID()))).status, 400);
  contextFails = true;
  try { assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Create slides", referenceImageUrl }, crypto.randomUUID()))).status, 409); }
  finally { contextFails = false; }
  assert.equal(reservations.length, before);
});

test("AI Studio and slideshow submit each selected image with distinct IDs and preserve the count on replay", async () => {
  for (const exploreFormat of [undefined, "slideshow"]) for (const quantity of [2, 3]) {
    const key = crypto.randomUUID(), before = jobs.length;
    const body = { prompt: "Create an adult presenter portrait", quantity,
      model: exploreFormat ? "gpt_image_2_5" : "seedream_5_pro",
      ...(exploreFormat ? { exploreFormat, referenceImageUrl } : {}) };
    const response = await handleAIStudioImageGeneration(post(body, key));
    assert.equal(response.status, 202);
    const batch = await response.json();
    assert.equal(batch.jobs.length, quantity);
    assert.equal(batch.partial, false);
    assert.equal(jobs.length - before, quantity);
    assert.equal(new Set(batch.jobs.map(j => j.generationId)).size, quantity);
    assert.ok(jobs.slice(before).every((j, i) => j.input.batchSize === quantity && j.input.batchIndex === i + 1));
    const replay = await (await handleAIStudioImageGeneration(post(body, key))).json();
    assert.deepEqual(replay.jobs, batch.jobs);
    assert.equal(jobs.length - before, quantity);
  }
});
test("invalid image counts are rejected before reserving credits rather than silently becoming one image", async () => {
  const before = jobs.length, creditCount = reservations.length;
  for (const quantity of [0, 5, 1.5, "3", null]) {
    assert.equal((await handleAIStudioImageGeneration(post({ prompt: "An adult presenter", quantity }, crypto.randomUUID()))).status, 400);
  }
  assert.equal(jobs.length, before); assert.equal(reservations.length, creditCount);
});

test("Instructions attachments follow the complete layout context with explicit new-job roles", async () => {
  const layouts = [referenceImageUrl, "https://owned-media.example.test/layout-2.png"];
  for (const model of ["gpt_image_2_5", "nano_banana_2"]) {
    const before = jobs.length;
    const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", model, prompt: "Keep the design and use my product", referenceImageUrls: layouts, referenceImageAssetId: attachmentAsset.id }, crypto.randomUUID()));
    assert.equal(response.status, 202);
    assert.deepEqual(jobs[before].input.referenceImageUrls, [...layouts, attachmentAsset.url]);
    assert.equal(jobs[before].input.subjectReferenceIndex, 3);
    assert.equal(jobs[before].input.prompt, "Keep the design and use my product");
  }
});

test("six slideshow layouts and both attached images reach every requested output in selection order", async () => {
  const layouts = Array.from({ length: 6 }, (_, index) => `https://owned-media.example.test/layout-${index + 1}.png`);
  const ids = [attachmentAsset.id, [...extraAssets.keys()][0]];
  const urls = [...layouts, attachmentAsset.url, extraAssets.get(ids[1]).url];
  for (const model of ["gpt_image_2_5", "nano_banana_2"]) {
    const before = jobs.length;
    const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", model, prompt: "Use both of my images as references", quantity: 2, referenceImageUrls: layouts, referenceImageAssetIds: ids }, crypto.randomUUID()));
    assert.equal(response.status, 202);
    assert.equal(jobs.length - before, 2);
    for (const queued of jobs.slice(before)) {
      assert.deepEqual(queued.input.referenceImageUrls, urls);
      assert.equal(queued.input.additionalReferenceStartIndex, 7);
      assert.equal(queued.input.subjectReferenceIndex, undefined);
      assert.equal(queued.input.prompt, "Use both of my images as references");
    }
  }
});

test("attachments work without a catalogue and the fourteen-image bound includes slideshow layouts", async () => {
  const ids = [...extraAssets.keys()];
  const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use my images", referenceImageAssetIds: ids }, crypto.randomUUID()));
  assert.equal(response.status, 202);
  assert.deepEqual(jobs.at(-1).input.referenceImageUrls, ids.map(id => extraAssets.get(id).url));
  assert.equal(jobs.at(-1).input.additionalReferenceStartIndex, 1);
  const credits = reservations.length, before = jobs.length;
  assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use my images", referenceImageUrl, referenceImageAssetIds: ids }, crypto.randomUUID()))).status, 400);
  assert.equal(reservations.length, credits);
  assert.equal(jobs.length, before);
});

test("regeneration keeps the visible attachment order and gives the existing slide its own role", async () => {
  const ids = [...extraAssets.keys()].slice(0, 2);
  const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use my first image for the product", referenceImageUrl, referenceImageAssetIds: ids, regenerationImageAssetId: attachmentAsset.id }, crypto.randomUUID()));
  assert.equal(response.status, 202);
  assert.deepEqual(jobs.at(-1).input.referenceImageUrls, [referenceImageUrl, ...ids.map(id => extraAssets.get(id).url), attachmentAsset.url]);
  assert.equal(jobs.at(-1).input.additionalReferenceStartIndex, 2);
  assert.equal(jobs.at(-1).input.regenerationReferenceIndex, 4);
  const credits = reservations.length;
  for (const input of [{ regenerationImageAssetId: "bad-id" }, { regenerationImageAssetId: crypto.randomUUID() }]) {
    assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use my image", referenceImageAssetIds: ids, ...input }, crypto.randomUUID()))).status, 400);
  }
  assert.equal(reservations.length, credits);
});

test("new slideshow jobs default to 4:5 and freeze style and attachment roles for every version", async () => {
  const layouts = [referenceImageUrl, "https://owned-media.example.test/layout-2.png"];
  const before = jobs.length;
  const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use my product in this style", referenceImageUrls: layouts, referenceImageAssetIds: [attachmentAsset.id], quantity: 2 }, crypto.randomUUID()));
  assert.equal(response.status, 202);
  for (const queued of jobs.slice(before)) {
    assert.equal(queued.input.aspectRatio, "4:5");
    assert.deepEqual(queued.input.slideshowReferenceContract, { version: 3, styleReferenceIndices: [1, 2], attachmentReferenceIndices: [3] });
  }
});

test("recreation without attachments always has an edit target, with or without selected style references", async () => {
  for (const styles of [[], [referenceImageUrl, "https://owned-media.example.test/layout-2.png"]]) {
    const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Change only the background", ...(styles.length ? { referenceImageUrls: styles } : {}), regenerationImageAssetId: attachmentAsset.id }, crypto.randomUUID()));
    assert.equal(response.status, 202);
    assert.deepEqual(jobs.at(-1).input.referenceImageUrls, [...styles, attachmentAsset.url]);
    assert.deepEqual(jobs.at(-1).input.slideshowReferenceContract, { version: 3, styleReferenceIndices: styles.map((_, i) => i + 1), attachmentReferenceIndices: [], regenerationReferenceIndex: styles.length + 1 });
  }
});

test("reused images keep their distinct roles and attachment numbering without duplicating provider inputs", async () => {
  const otherId = [...extraAssets.keys()][0];
  const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use my second attached image for the background", referenceImageUrls: [referenceImageUrl, attachmentAsset.url], referenceImageAssetIds: [attachmentAsset.id, otherId], regenerationImageAssetId: attachmentAsset.id }, crypto.randomUUID()));
  assert.equal(response.status, 202);
  assert.deepEqual(jobs.at(-1).input.referenceImageUrls, [referenceImageUrl, attachmentAsset.url, extraAssets.get(otherId).url]);
  assert.deepEqual(jobs.at(-1).input.slideshowReferenceContract, { version: 3, styleReferenceIndices: [1, 2], attachmentReferenceIndices: [2, 3], regenerationReferenceIndex: 2 });
});

test("slideshow prompts account for role guidance before billing and never truncate explicit text instructions", async () => {
  const prompt = 'Include the words "New collection" in the middle. ' + "Keep my requested details. ".repeat(500);
  const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt, referenceImageUrl }, crypto.randomUUID()));
  assert.equal(response.status, 202);
  assert.ok(jobs.at(-1).input.prompt.startsWith(prompt.trim()));
  const credits = reservations.length;
  assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "x".repeat(32_000), referenceImageUrl }, crypto.randomUUID()))).status, 400);
  assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use a reference" }, crypto.randomUUID()))).status, 400);
  assert.equal(reservations.length, credits);
});

test("admission measures the actual preservation/business/slide prompt before reserving credits", async () => {
  for (const count of [1, 10]) {
  const body = { exploreFormat: "slideshow", prompt: "x", referenceImageUrls: Array.from({ length: count }, (_, i) => `https://owned-media.example.test/slide-${i}.png`), quantity: 1, slideshowSlideCount: count };
  assert.equal((await handleAIStudioImageGeneration(post(body, crypto.randomUUID()))).status, 202);
  const frozen = jobs.at(-1).input;
  const finalPrompt = prompt => slideshowGenerationPrompt(slideshowSlotPrompt(slideshowBusinessContextPrompt(prompt, frozen.slideshowBusinessContext, true), frozen.slideshowGeneration, true), frozen.aspectRatio, frozen.slideshowReferenceContract);
  const overhead = finalPrompt("").length;
  const accepted = "x".repeat(32_000 - overhead);
  assert.equal(finalPrompt(accepted).length, 32_000);
  assert.equal((await handleAIStudioImageGeneration(post({ ...body, prompt: accepted }, crypto.randomUUID()))).status, 202);
  const credits = reservations.length;
  assert.equal((await handleAIStudioImageGeneration(post({ ...body, prompt: accepted + "x" }, crypto.randomUUID()))).status, 400);
  assert.equal(reservations.length, credits);
  }
});

test("invalid or foreign multiple attachments fail before billing and preserve existing scalar clients", async () => {
  const credits = reservations.length, before = jobs.length;
  for (const referenceImageAssetIds of [null, [], "image", [attachmentAsset.id, attachmentAsset.id], ["not-an-id"], [crypto.randomUUID()], [attachmentAsset.id, crypto.randomUUID()], [...extraAssets.keys(), attachmentAsset.id]]) {
    assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use my images", referenceImageAssetIds }, crypto.randomUUID()))).status, 400);
  }
  for (const input of [{ referenceImageAssetId: attachmentAsset.id }, { exploreFormat: undefined }]) {
    assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use my images", referenceImageAssetIds: [attachmentAsset.id], ...input }, crypto.randomUUID()))).status, 400);
  }
  const saved = attachmentAsset;
  try {
    for (const asset of [{ ...saved, status: "processing" }, { ...saved, collection: "video" }, { ...saved, mime_type: "image/gif" }, { ...saved, file_size_bytes: 25 * 1024 * 1024 + 1 }, { ...saved, url: "https://owned-media.example.test/foreign.png" }]) {
      attachmentAsset = asset;
      const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use my images", referenceImageAssetIds: [saved.id] }, crypto.randomUUID()));
      assert.ok([400, 503].includes(response.status));
    }
  } finally { attachmentAsset = saved; }
  assert.equal(reservations.length, credits);
  assert.equal(jobs.length, before);
});

test("oversized combined attachments cannot reserve credits", async () => {
  const entries = [...extraAssets.entries()].slice(0, 3), credits = reservations.length;
  try {
    entries.forEach(([id, asset]) => extraAssets.set(id, { ...asset, file_size_bytes: 20 * 1024 * 1024 }));
    assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Use my images", referenceImageAssetIds: entries.map(([id]) => id) }, crypto.randomUUID()))).status, 400);
  } finally { entries.forEach(([id, asset]) => extraAssets.set(id, asset)); }
  assert.equal(reservations.length, credits);
});

test("missing or unready Instructions attachments cannot reserve credits or dispatch", async () => {
  const before = jobs.length, credits = reservations.length;
  const saved = attachmentAsset;
  try {
    for (const asset of [null, { ...saved, status: "processing" }, { ...saved, collection: "video" }, { ...saved, file_size_bytes: 25 * 1024 * 1024 + 1 }]) {
      attachmentAsset = asset;
      const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", model: "nano_banana_2", prompt: "Use my product", referenceImageUrl, referenceImageAssetId: saved.id }, crypto.randomUUID()));
      assert.equal(response.status, 400);
    }
  } finally { attachmentAsset = saved; }
  assert.equal(jobs.length, before);
  assert.equal(reservations.length, credits);
});

test("all selected slideshow references are checked for this owner and frozen into each requested output", async () => {
  const urls = Array.from({ length: 12 }, (_, index) => `https://owned-media.example.test/slide-${index}.png`);
  for (const model of ["gpt_image_2_5", "nano_banana_2"]) {
    const before = jobs.length, reads = referenceReads.length;
    const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", model, prompt: "Use my brand style", quantity: 2, referenceImageUrls: urls }, crypto.randomUUID()));
    assert.equal(response.status, 202);
    assert.equal(jobs.length - before, 2);
    for (const job of jobs.slice(before)) {
      assert.deepEqual(job.input.referenceImageUrls, urls);
      assert.equal(job.input.referenceImageUrl, urls[0]);
      assert.equal(job.input.batchSize, 2);
    }
    assert.deepEqual(referenceReads.slice(reads).filter(read => read.value).map(read => read.value), urls);
  }
});

test("invalid, foreign, duplicated or mismatched contexts cannot reserve credits or enqueue jobs", async () => {
  const before = jobs.length, credits = reservations.length;
  const invalid = [[], null, "url", [referenceImageUrl, referenceImageUrl], ["https://evil.test/image.png"], [referenceImageUrl, "https://owned-media.example.test/foreign.png"], [referenceImageUrl, 2], Array.from({length: 15}, (_, i) => `https://owned-media.example.test/${i}.png`)];
  for (const referenceImageUrls of invalid) {
    assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Instructions", referenceImageUrls }, crypto.randomUUID()))).status, 400);
  }
  assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Instructions", referenceImageUrl, referenceImageUrls: ["https://owned-media.example.test/another.png"] }, crypto.randomUUID()))).status, 400);
  assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", prompt: "Instructions", referenceImageUrl: "https://evil.test/ignored.png", referenceImageUrls: [referenceImageUrl] }, crypto.randomUUID()))).status, 400);
  assert.equal((await handleAIStudioImageGeneration(post({ prompt: "Instructions", referenceImageUrls: [referenceImageUrl] }, crypto.randomUUID()))).status, 400);
  assert.equal(jobs.length, before);
  assert.equal(reservations.length, credits);
});

test("both selected models queue the exact model, ratio, reference and chosen batch size", async () => {
  for (const model of ["nano_banana_2", "seedream_5_pro"]) {
    const before = jobs.length;
    const response = await handleAIStudioImageGeneration(post({ model, prompt: "Natural adult portrait", aspectRatio: "4:5", quantity: 2, referenceImageUrl }, `${model}-batch`));
    assert.equal(response.status, 202);
    const body = await response.json();
    assert.equal(body.jobs.length, 2);
    for (const [index, job] of jobs.slice(before).entries()) {
      assert.equal(job.input.model, model);
      assert.equal(job.input.provider, "openrouter");
      assert.equal(job.input.referenceImageUrl, referenceImageUrl);
      assert.equal(job.input.aspectRatio, "4:5");
      assert.equal(job.input.batchSize, 2);
      assert.equal(job.input.batchIndex, index + 1);
      assert.equal(job.jobType, "generate_image");
      assert.equal(job.projectId, "ai-studio");
      assert.equal(job.userId, "image-owner");
      assert.equal(reservations.find(reservation => reservation.idempotencyKey === job.idempotencyKey).amount, 5);
    }
  }
});

test("long instructions reach supported providers without truncation and Seedream rejects >4,000 chars before billing", async () => {
 const longPrompt = "Preserve the detailed natural-light composition. ".repeat(500) + "Final detail: no text.";
 for (const model of ["nano_banana_2", "gpt_image_2_6"]) {
  const response = await handleAIStudioImageGeneration(post({model,prompt:longPrompt}, crypto.randomUUID()));
  assert.equal(response.status,202); assert.equal(jobs.at(-1).input.prompt,longPrompt);
 }
 const seedreamMaxPrompt = "Preserve the detailed natural-light composition. ".repeat(75) + "Final detail: no text.";
 for (const model of ["seedream_5_pro", "seedream_5_5"]) {
  const okRes = await handleAIStudioImageGeneration(post({model,prompt:seedreamMaxPrompt}, crypto.randomUUID()));
  assert.equal(okRes.status,202); assert.equal(jobs.at(-1).input.prompt,seedreamMaxPrompt);
  const before = reservations.length;
  const tooLongRes = await handleAIStudioImageGeneration(post({model,prompt:longPrompt}, crypto.randomUUID()));
  assert.equal(tooLongRes.status,400);
  assert.equal(reservations.length, before);
 }
});
test("Studio replay preserves a legacy Seedream job rather than moving it to OpenRouter", async () => {
  const key = "legacy-seedream-route";
  const request = { model: "seedream_5_pro", prompt: "An adult creator", aspectRatio: "9:16" };
  const first = await handleAIStudioImageGeneration(post(request, key));
  const admitted = savedJobs.get(key);
  delete admitted.input.provider;
  const before = jobs.length;
  const replay = await handleAIStudioImageGeneration(post(request, key));
  assert.deepEqual((await replay.json()).jobs, (await first.json()).jobs);
  assert.equal(jobs.length, before);
  assert.equal(savedJobs.get(key).input.provider, undefined);
});
test("blank prompts stay invalid before billing or job creation", async () => {
 const before=reservations.length;
 assert.equal((await handleAIStudioImageGeneration(post({prompt:" ",model:"nano_banana_2"},crypto.randomUUID()))).status,400);
 assert.equal(reservations.length,before);
});

test("an explicit uploaded-screen request with no attachment fails before billing", async () => {
  const before = reservations.length, queued = jobs.length;
  const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", referenceImageUrl, prompt: "Place my uploaded screenshot inside the laptop. Keep the rest." }, crypto.randomUUID()));
  assert.equal(response.status, 400); assert.match((await response.json()).message, /none is attached/);
  assert.equal(reservations.length, before); assert.equal(jobs.length, queued);
  assert.equal((await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", referenceImageUrl, referenceImageAssetIds: [attachmentAsset.id], prompt: "Place my uploaded screenshot inside the laptop." }, crypto.randomUUID()))).status, 202);
  assert.deepEqual(jobs.at(-1).input.slideshowReferenceContract.attachmentReferenceIndices, [2]);
});

test("a screenshot placement followed by preserve-only instructions cannot bypass attachment preflight", async () => {
  const prompt = "Use my uploaded screenshot inside the laptop, do not change anything else.";
  const credits = reservations.length, count = jobs.length;
  const response = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", referenceImageUrl, prompt }, crypto.randomUUID()));
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /none is attached/);
  assert.equal(reservations.length, credits);
  assert.equal(jobs.length, count);
  const attached = await handleAIStudioImageGeneration(post({ exploreFormat: "slideshow", referenceImageUrl, referenceImageAssetIds: [attachmentAsset.id], prompt }, crypto.randomUUID()));
  assert.equal(attached.status, 202);
  assert.equal(jobs.at(-1).input.prompt, prompt);
  assert.deepEqual(jobs.at(-1).input.slideshowReferenceContract.attachmentReferenceIndices, [2]);
});

test("a four-image batch creates four durable jobs and reserves each output", async () => {
 const before=jobs.length, credits=reservations.length;
 assert.equal((await handleAIStudioImageGeneration(post({prompt:"Adult creator portrait",quantity:4,model:"seedream_5_pro"},crypto.randomUUID()))).status,202);
 assert.equal(jobs.length-before,4); assert.equal(reservations.length-credits,4);
 assert.deepEqual(jobs.slice(before).map(job=>job.input.batchIndex),[1,2,3,4]);
 assert.ok(jobs.slice(before).every(job=>job.input.model==="seedream_5_pro"));
});
test("omitted model defaults to Seedream 5.5 on OpenRouter and explicit unavailable models stay rejected", async () => {
 assert.equal((await handleAIStudioImageGeneration(post({prompt:"Adult portrait"},crypto.randomUUID()))).status,202);
 assert.equal(jobs.at(-1).input.model,"seedream_5_5");
 assert.equal(jobs.at(-1).input.provider,"openrouter");
 const before=reservations.length;
 for(const model of ["gpt_image","flux_3"]) assert.equal((await handleAIStudioImageGeneration(post({model,prompt:"Adult portrait"},crypto.randomUUID()))).status,400);
 assert.equal(reservations.length,before);
});

test("slideshow requests default to GPT Image 2.5 and preserve the selected reference in every queued image", async () => {
  for (const model of [undefined, "gpt_image_2_5", "nano_banana_2"]) {
    const before = jobs.length;
    const response = await handleAIStudioImageGeneration(post({
      exploreFormat: "slideshow", model, prompt: "Recreate this slide with my product",
      aspectRatio: "9:16", quantity: 2, referenceImageUrl,
    }, crypto.randomUUID()));
    assert.equal(response.status, 202);
    assert.equal(jobs.length - before, 2);
    for (const job of jobs.slice(before)) {
      assert.equal(job.input.model, model ?? "gpt_image_2_5_flare");
      assert.equal(job.input.exploreFormat, "slideshow");
      assert.equal(job.input.referenceImageUrl, referenceImageUrl);
    }
  }
});

test("slideshow Seedream requests are rejected before billing while Studio retains its existing models", async () => {
  const before = reservations.length;
  assert.equal((await handleAIStudioImageGeneration(post({
    exploreFormat: "slideshow", model: "seedream_5_pro", prompt: "My slide",
  }, crypto.randomUUID()))).status, 400);
  assert.equal(reservations.length, before);
});

test("authentication and trusted-reference checks still reject requests before reserving credits", async () => {
  const before = reservations.length;
  authFails = true;
  try {
    assert.equal((await handleAIStudioImageGeneration(post({ model: "seedream_5_pro", prompt: "Adult portrait" }, "unauthorized"))).status, 401);
  } finally { authFails = false; }
  assert.equal((await handleAIStudioImageGeneration(post({ model: "seedream_5_pro", prompt: "Adult portrait", referenceImageUrl: "https://untrusted.example.test/image.png" }, "untrusted"))).status, 400);
  assert.equal(reservations.length, before);
});

test("Seedream dispatch failure releases the existing credit reservation", async () => {
  queueFails = true;
  try {
    assert.equal((await handleAIStudioImageGeneration(post({ model: "seedream_5_pro", prompt: "Adult portrait" }, "failed-seedream"))).status, 402);
    assert.deepEqual(releases.at(-1), { idempotencyKey: "failed-seedream", userId: "image-owner" });
  } finally { queueFails = false; }
});

test("handleAIStudioImageStatus sanitizes failed provider errors via getPublicBackgroundJob", async () => {
  const jobId = "99999999-9999-4999-8999-999999999991";
  originalJobs.set(jobId, {
    id: jobId,
    userId: "image-owner",
    jobType: "generate_image",
    projectId: "ai-studio",
    status: "failed",
    stage: "failed",
    progress: 100,
    input: { model: "nano_banana_2", prompt: "Portrait" },
    output: null,
    errorCode: "provider_insufficient_credits",
    errorMessage: "OpenRouter upstream 402 insufficient balance sk-or-v1-secret-leak",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  try {
    const req = new Request(`https://www.getugcpilot.com/api/ai-studio/images/status?jobId=${jobId}`);
    const res = await handleAIStudioImageStatus(req);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.job.status, "failed");
    assert.doesNotMatch(String(body.job.error ?? ""), /sk-or-v1|OpenRouter|402/i);
    assert.ok(typeof body.job.error === "string" && body.job.error.length > 0);
  } finally {
    originalJobs.delete(jobId);
  }
});
