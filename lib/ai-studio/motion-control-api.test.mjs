import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { mock, test } from "node:test";

import publicMiddleFrame from "../explore/hook-middle-frame-public.json" with { type: "json" };
import {
  calculateVideoGenerationCreditCost,
  getVideoModelCreditsPerSecond,
} from "../billing/generation-credit-policy.ts";

registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === "next/server" ? "next/server.js" : specifier, context);
  },
});

const local = (file) => new URL(file, import.meta.url);
const jobs = [];
const reservations = [];
let galleryDuration = 3.067;
let gallerySha256 = "0".repeat(64);
const claritySample = publicMiddleFrame.entries[0];

mock.module(local("../explore/automatic-hook-text-plan.ts"), {
  namedExports: {
    prepareAutomaticHookText: async (input) => ({
      version: 1,
      requestKey: "11111111-1111-4111-8111-111111111111",
      source: { referenceId: input.referenceId, format: "hook", status: "ready" },
      model: "test-model",
    }),
  },
});
mock.module(local("../explore/generation-video-reference.ts"), {
  namedExports: {
    resolveGalleryGenerationVideo: async (_id, _format, _max, onSha) => {
      onSha?.(gallerySha256);
      return {
        url: "https://owned-media.example.test/hook-source.mp4",
        durationSeconds: galleryDuration,
      };
    },
  },
});
class FirebaseAuthRequestError extends Error {
  status = 401;
}
class BillingAccessError extends Error {
  status = 402;
}
mock.method(globalThis, "fetch", async () => assert.fail("No network calls allowed"));
mock.module(local("../queues/job-queue.ts"), {
  namedExports: { getMissingJobQueueEnvVars: () => [] },
});
mock.module(local("./server-access.ts"), {
  namedExports: {
    requireAIStudioProUser: async () => ({
      uid: "mc-owner",
      email: "user@example.test",
      emailVerified: true,
    }),
  },
});
mock.module(local("../firebase/server-auth.ts"), {
  namedExports: { FirebaseAuthRequestError },
});
mock.module(local("../explore/hook-video-library.ts"), {
  namedExports: { isExploreHookVideoId: () => true },
});
mock.module(local("../explore/wall-text-video-library.ts"), {
  namedExports: { isExploreWallTextVideoId: () => true },
});
mock.module(local("../jobs/background-jobs.ts"), {
  namedExports: {
    getBackgroundJobById: async () => null,
    getBackgroundJobForUser: async () => null,
    getMissingBackgroundJobStorageEnvVars: () => [],
  },
});
mock.module(local("../jobs/background-job-service.ts"), {
  namedExports: {
    createAndDispatchBackgroundJob: async (input) => {
      jobs.push(input);
      return { ...input, id: crypto.randomUUID() };
    },
  },
});
mock.module(local("../storage/storage.ts"), {
  namedExports: {
    isTrustedStorageUrl: (url) => new URL(url).hostname === "owned-media.example.test",
  },
});
mock.module(local("../media/media-reference.ts"), {
  namedExports: {
    canonicalMediaReference: async (value) => value,
    isTrustedMediaReferenceUrl: (url) => new URL(url).hostname === "owned-media.example.test",
  },
});
mock.module(local("./video-image-validation.ts"), {
  namedExports: { validateVideoImage: async () => true },
});
mock.module(local("../media/media-storage.ts"), {
  namedExports: {
    getMediaAssetsForOwnerByUrls: async ({ urls }) =>
      urls.map((url) => ({
        id: crypto.randomUUID(),
        url,
        user_id: "mc-owner",
        collection: "image",
        mime_type: "image/png",
        status: "ready",
        deleted_at: null,
        file_size_bytes: 1000,
      })),
    getMediaAssetForOwner: async ({ assetId }) => ({
      id: assetId,
      user_id: "mc-owner",
      deleted_at: null,
      status: "ready",
      collection: "video",
      mime_type: "video/mp4",
      file_size_bytes: 1000,
      duration_seconds: 2.5,
      url: "https://owned-media.example.test/uploaded-hook.mp4",
    }),
  },
});
mock.module(local("../billing/subscription-db.ts"), {
  namedExports: {
    BillingAccessError,
    deliverBillingUsageForJob: async () => {},
    getGenerationCreditCost: (_kind, duration, model) =>
      calculateVideoGenerationCreditCost(duration, getVideoModelCreditsPerSecond(model)),
    reserveBillingCredits: async (input) => {
      reservations.push(input);
    },
    releaseBillingCredits: async () => {},
  },
});

const { handleAIStudioVideoGeneration } = await import("./video-generation-api.ts");
const photo = "https://owned-media.example.test/influencer-face.png";

function makeRequest(body, key) {
  return new Request("https://www.getugcpilot.com/api/explore/videos/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify(body),
  });
}

test("1-click Hook Motion Control admits with empty prompt, <3s duration billing, and verified clarity-frame timestamp", async () => {
  jobs.length = 0;
  reservations.length = 0;
  galleryDuration = claritySample.sourceDurationSeconds;
  gallerySha256 = claritySample.sourceSha256;

  let atomicBatch = null;
  const response = await handleAIStudioVideoGeneration(
    makeRequest(
      {
        model: "kling_motion_control",
        exploreFormat: "hook",
        referenceId: claritySample.referenceId,
        useGalleryVideoReference: true,
        referenceImageUrls: [photo],
        imageReferencePurpose: "person",
        aspectRatio: "9:16",
        resolution: "720p",
        generateAudio: false,
        prompt: "",
        automaticHookText: true,
      },
      "mc-atomic-1",
    ),
    {
      startBatch: async (batch) => {
        atomicBatch = batch;
        return Response.json({ ok: true });
      },
    },
  );

  assert.equal(response.status, 200);
  assert.ok(atomicBatch);
  assert.equal(atomicBatch.amountPerVideo, 4);
  assert.equal(atomicBatch.inputs.length, 1);
  const input = atomicBatch.inputs[0];
  assert.equal(input.model, "kling_motion_control");
  assert.equal(input.provider, "reapi");
  assert.equal(input.generationIntent, "motion_control");
  assert.equal(input.durationSeconds, 4);
  assert.equal(input.motionControlSceneTimeSeconds, claritySample.clarityFrame.timeSeconds);
  assert.equal(input.generateAudio, false);
  assert.ok(input.hookIdea.length > 10);
  assert.ok(input.automaticHookText);
});

test("standard Hook without clarity entry omits motionControlSceneTimeSeconds and passes Free Video Pass context", async () => {
  jobs.length = 0;
  reservations.length = 0;
  galleryDuration = 3.067;
  gallerySha256 = "f".repeat(64);

  const response = await handleAIStudioVideoGeneration(
    makeRequest(
      {
        model: "kling_motion_control",
        exploreFormat: "hook",
        referenceId: "hook-standard",
        useGalleryVideoReference: true,
        referenceImageUrls: [photo],
        imageReferencePurpose: "person",
        aspectRatio: "9:16",
        resolution: "720p",
        generateAudio: false,
        prompt: "Keep natural warm room light",
      },
      "mc-standard-1",
    ),
  );

  assert.equal(response.status, 202);
  assert.equal(reservations.length, 1);
  assert.equal(reservations[0].amount, 4);
  assert.equal(reservations[0].freeVideoPassContext?.model, "kling_motion_control");
  assert.equal(reservations[0].freeVideoPassContext?.format, "hook");
  assert.equal(jobs.length, 1);
  assert.equal("motionControlSceneTimeSeconds" in jobs[0].input, false);
  assert.equal(jobs[0].input.hookIdea, "Keep natural warm room light");
});

test("rejects missing influencer photo, non-Hook workflows, and audio references before reserving credits", async () => {
  reservations.length = 0;
  jobs.length = 0;

  const badCases = [
    // Missing influencer photo
    {
      model: "kling_motion_control",
      exploreFormat: "hook",
      referenceId: "hook-standard",
      useGalleryVideoReference: true,
      referenceImageUrls: [],
    },
    // Wall of text is excluded
    {
      model: "kling_motion_control",
      exploreFormat: "wall_text",
      referenceId: "wall-1",
      useGalleryVideoReference: true,
      referenceImageUrls: [photo],
      imageReferencePurpose: "person",
    },
    // Talking head is excluded
    {
      model: "kling_motion_control",
      exploreFormat: "hook",
      workflow: "talking_head",
      referenceId: "hook-standard",
      useGalleryVideoReference: true,
      referenceImageUrls: [photo],
      imageReferencePurpose: "person",
    },
    // AI Studio standalone (no exploreFormat) is excluded
    {
      model: "kling_motion_control",
      referenceImageUrls: [photo],
      referenceVideoUrl: "https://owned-media.example.test/uploaded-hook.mp4",
      referenceVideoAssetId: "00000000-0000-4000-8000-000000000001",
      referenceVideoDurationSeconds: 2.5,
    },
    // General image purpose is rejected
    {
      model: "kling_motion_control",
      exploreFormat: "hook",
      referenceId: "hook-standard",
      useGalleryVideoReference: true,
      referenceImageUrls: [photo],
      imageReferencePurpose: "general",
    },
  ];

  for (const [idx, payload] of badCases.entries()) {
    const res = await handleAIStudioVideoGeneration(makeRequest(payload, `mc-bad-${idx}`));
    assert.equal(res.status, 400, `Expected 400 for case ${idx}`);
  }
  assert.equal(reservations.length, 0);
  assert.equal(jobs.length, 0);
});
