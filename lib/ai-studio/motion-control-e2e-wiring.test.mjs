import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { mock } from "node:test";
import { promisify } from "node:util";

import {
  calculateVideoGenerationCreditCost,
  getVideoModelCreditsPerSecond,
} from "../billing/generation-credit-policy.ts";

registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === "next/server" ? "next/server.js" : specifier, context);
  },
});

const execFileAsync = promisify(execFile);
const local = (file) => new URL(file, import.meta.url);

const HOOK_12_ID = "explore-paired-hook-03d314d5268b8c31ec390bf1";
const HOOK_12_SHA256 = "0e261c745ea8a9957168683b5d7e5271a8f5e83884a58d53011149ea4ca03f57";
const HOOK_12_URL = "https://storage.googleapis.com/ugcsaas-media/explore/paired-references/v1/hook-12.mp4";
const INFLUENCER_URL = "https://storage.googleapis.com/ugcsaas-media/users/user-e2e/influencer-1.png";
const INFLUENCER_ASSET_ID = "11111111-1111-4111-8111-111111111111";

async function createRealTestMp4(durationSeconds) {
  const dir = await mkdtemp(join(tmpdir(), "ugc-e2e-mp4-"));
  const out = join(dir, "clip.mp4");
  try {
    await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        `testsrc2=size=360x640:rate=30:duration=${durationSeconds.toFixed(3)}`,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        out,
      ],
      { timeout: 60_000, windowsHide: true },
    );
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function createRealTestPng() {
  const dir = await mkdtemp(join(tmpdir(), "ugc-e2e-png-"));
  const out = join(dir, "frame.png");
  try {
    await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x224466:size=360x640:d=0.1",
        "-frames:v",
        "1",
        "-f",
        "image2",
        "-c:v",
        "png",
        out,
      ],
      { timeout: 30_000, windowsHide: true },
    );
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Stage 1: API admission mocks (auth, DB, gallery download, billing ONLY)
const reservedCredits = [];
const dispatchedJobs = [];

class FirebaseAuthRequestError extends Error {
  status = 401;
}
class BillingAccessError extends Error {
  status = 402;
}

mock.module(local("../queues/job-queue.ts"), {
  namedExports: { getMissingJobQueueEnvVars: () => [] },
});
mock.module(local("./server-access.ts"), {
  namedExports: {
    requireAIStudioProUser: async () => ({
      uid: "user-e2e",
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
  namedExports: { isExploreWallTextVideoId: () => false },
});
mock.module(local("../explore/generation-video-reference.ts"), {
  namedExports: {
    resolveGalleryGenerationVideo: async (_refId, _format, _max, onSha) => {
      onSha?.(HOOK_12_SHA256);
      return { url: HOOK_12_URL, durationSeconds: 2.433 };
    },
  },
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
    createAndDispatchBackgroundJob: async (params) => {
      const id = "22222222-2222-4222-8222-222222222222";
      dispatchedJobs.push({ id, ...params });
      return { id, input: params.input, jobType: params.jobType, userId: params.userId };
    },
  },
});
mock.module(local("../storage/storage.ts"), {
  namedExports: {
    isTrustedStorageUrl: (url) => new URL(url).hostname === "storage.googleapis.com",
  },
});
mock.module(local("../media/media-reference.ts"), {
  namedExports: {
    canonicalMediaReference: async (value) => value,
    isTrustedMediaReferenceUrl: (url) => new URL(url).hostname === "storage.googleapis.com",
  },
});
mock.module(local("./video-image-validation.ts"), {
  namedExports: { validateVideoImage: async () => true },
});
mock.module(local("../media/media-storage.ts"), {
  namedExports: {
    getMediaAssetForOwner: async () => null,
    getMediaAssetsForOwnerByUrls: async () => [
      {
        id: INFLUENCER_ASSET_ID,
        user_id: "user-e2e",
        collection: "influencer",
        status: "ready",
        deleted_at: null,
        mime_type: "image/png",
        file_size_bytes: 512_000,
        url: INFLUENCER_URL,
      },
    ],
  },
});
mock.module(local("../billing/subscription-db.ts"), {
  namedExports: {
    BillingAccessError,
    deliverBillingUsageForJob: async () => {},
    getGenerationCreditCost: (_kind, duration, model) =>
      calculateVideoGenerationCreditCost(duration, getVideoModelCreditsPerSecond(model)),
    reserveBillingCredits: async (params) => {
      reservedCredits.push(params);
    },
    releaseBillingCredits: async () => {},
  },
});

// Stage 2: Worker mocks (GCS storage & private URL resolution ONLY — FFmpeg + ReAPI request builders are 100% REAL!)
let realShortSourceMp4;
const gcsBucket = new Map();
const realVideoRefInput = await import("../../worker/dist/lib/video-reference-input.js");

mock.module(local("../../worker/dist/lib/storage.js"), {
  namedExports: {
    getStoredObject: async (key) => gcsBucket.get(key)?.meta ?? null,
    uploadBufferToStorage: async ({ key, buffer, contentType }) => {
      const meta = {
        key,
        url: `https://storage.googleapis.com/ugcsaas-media/${key}`,
        contentType,
      };
      gcsBucket.set(key, { meta, buffer });
      return meta;
    },
  },
});
mock.module(local("../../worker/dist/lib/private-media.js"), {
  namedExports: {
    privateMediaBucket: () => null,
    resolveOwnedPrivateMediaUrl: async (url) => url,
  },
});
mock.module(local("../../worker/dist/lib/owned-video-images.js"), {
  namedExports: {
    resolveOwnedVideoImages: async (input) => input.images.map((image) => image.url),
  },
});

process.env.REAPI_API_KEY = "reapi-test-key";

const { handleAIStudioVideoGeneration } = await import("./video-generation-api.ts");
const { runGenerateHookVideoJob } = await import("../../worker/dist/jobs/generate-hook-video.js");
const { getGeneratedVideoHistoryMetadata } = await import("./generated-video-history-metadata.ts");
const { getAIStudioVideoResults } = await import("./media-results.ts");

test("END-TO-END WIRING: 1-click Hook 12 (<3s + occluded t=0) flows cleanly from API -> background_jobs -> Worker + real FFmpeg -> ReAPI payloads -> History & Your videos", async () => {
  realShortSourceMp4 = await createRealTestMp4(2.433);
  const realSwappedPng = await createRealTestPng();
  const realGeneratedPaddedMp4 = await createRealTestMp4(3.1);

  // 1. Real API admission with exact client payload produced by VideoGenerationStudioPanel
  const apiRequest = new Request("https://www.getugcpilot.com/api/ai-studio/videos/generate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": "33333333-3333-4333-8333-333333333333",
    },
    body: JSON.stringify({
      aspectRatio: "9:16",
      exploreFormat: "hook",
      generateAudio: false,
      avatarImageUrl: INFLUENCER_URL,
      referenceImageUrls: [INFLUENCER_URL],
      imageReferencePurpose: "person",
      referenceAudioUrls: [],
      referenceAudioAssetIds: [],
      referenceVideoDurationSeconds: null,
      referenceVideoUrl: null,
      referenceVideoAssetId: null,
      useGalleryVideoReference: true,
      referenceId: HOOK_12_ID,
      referenceType: null,
      referenceUrl: null,
      durationSeconds: 4,
      model: "kling_motion_control",
      prompt: "",
      quantity: 1,
      resolution: "720p",
    }),
  });

  const apiResponse = await handleAIStudioVideoGeneration(apiRequest);
  const apiBody = await apiResponse.json();
  assert.equal(apiResponse.status, 202, JSON.stringify(apiBody));
  assert.equal(apiBody.ok, true);
  assert.equal(reservedCredits.length, 1);
  assert.equal(reservedCredits[0].amount, 4, "2.433s clip padded to 3.1s bills 4 credits at 1 cr/s");
  assert.equal(dispatchedJobs.length, 1);

  const persistedInput = dispatchedJobs[0].input;
  assert.equal(persistedInput.model, "kling_motion_control");
  assert.equal(persistedInput.provider, "reapi");
  assert.equal(persistedInput.motionControlSceneTimeSeconds, 1.2, "API resolved Hook 12 clarity frame at 1.2s");
  assert.equal(persistedInput.generateAudio, false);
  assert.equal(persistedInput.exploreFormat, "hook");
  assert.equal(persistedInput.workflow, "hook");
  assert.equal(persistedInput.referenceType, "hook");
  assert.equal(persistedInput.referenceUrl, HOOK_12_URL);
  assert.ok(persistedInput.hookIdea.length > 10, "Default non-empty hookIdea satisfies SQL RPC checks");

  // 2. Intercept ONLY external ReAPI HTTP calls; let REAL worker + REAL FFmpeg run end-to-end!
  const reapiPosts = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    if (href === HOOK_12_URL) {
      return new Response(realShortSourceMp4, {
        status: 200,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": String(realShortSourceMp4.length),
        },
      });
    }
    if (href === "https://api.reapi.ai/v1/images/generations" && init?.method === "POST") {
      const payload = JSON.parse(String(init.body));
      reapiPosts.push({ endpoint: "/images/generations", payload });
      return new Response(JSON.stringify({ id: "task_e2e_scene_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (href === "https://api.reapi.ai/v1/tasks/task_e2e_scene_1") {
      return new Response(
        JSON.stringify({
          id: "task_e2e_scene_1",
          status: "completed",
          output: { image_urls: ["https://file.deepytb.com/reapi/tasks/task_e2e_scene_1/0.png"] },
          usage: { credits: 25 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (href === "https://file.deepytb.com/reapi/tasks/task_e2e_scene_1/0.png") {
      return new Response(realSwappedPng, {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    }
    if (href === "https://api.reapi.ai/v1/videos/generations" && init?.method === "POST") {
      const payload = JSON.parse(String(init.body));
      reapiPosts.push({ endpoint: "/videos/generations", payload });
      return new Response(JSON.stringify({ id: "task_e2e_video_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (href === "https://api.reapi.ai/v1/tasks/task_e2e_video_1") {
      return new Response(
        JSON.stringify({
          id: "task_e2e_video_1",
          status: "completed",
          output: { video_urls: ["https://file.deepytb.com/reapi/tasks/task_e2e_video_1/0.mp4"] },
          usage: { credits: 252 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (href === "https://file.deepytb.com/reapi/tasks/task_e2e_video_1/0.mp4") {
      return new Response(realGeneratedPaddedMp4, {
        status: 200,
        headers: { "Content-Type": "video/mp4" },
      });
    }
    throw new Error(`Unexpected external fetch in E2E wiring test: ${href}`);
  };

  try {
    const operations = new Map();
    const store = {
      getLatestPersistedGenerationOperation: async () => null,
      getGenerationProviderOperation: async ({ operationKey }) => operations.get(operationKey) ?? null,
      reserveGenerationProviderOperation: async ({ operationKey, provider, requestFingerprint, metadata }) => {
        const existing = operations.get(operationKey);
        if (existing) return { operation: existing, shouldSubmit: false };
        const created = {
          operation_key: operationKey,
          provider,
          request_fingerprint: requestFingerprint,
          status: "reserved",
          provider_operation_id: null,
          output_url: null,
          metadata: metadata ?? {},
        };
        operations.set(operationKey, created);
        return { operation: created, shouldSubmit: true };
      },
      markGenerationProviderSubmitted: async ({ operationKey, providerOperationId }) => {
        const op = operations.get(operationKey);
        op.status = "submitted";
        op.provider_operation_id = providerOperationId;
      },
      markGenerationProviderSucceeded: async ({ operationKey, outputUrl, metadata }) => {
        const op = operations.get(operationKey);
        op.status = "provider_succeeded";
        op.output_url = outputUrl ?? null;
        op.metadata = { ...op.metadata, ...(metadata ?? {}) };
      },
      markGenerationOutputPersisted: async ({ operationKey, outputReference, outputUrl, metadata }) => {
        const op = operations.get(operationKey);
        op.status = "output_persisted";
        op.output_reference = outputReference;
        op.output_url = outputUrl;
        op.metadata = { ...op.metadata, ...(metadata ?? {}) };
      },
      markGenerationProviderFailed: async ({ operationKey }) => {
        const op = operations.get(operationKey);
        if (op) op.status = "failed";
      },
      markGenerationProviderSubmissionUncertain: async ({ operationKey }) => {
        const op = operations.get(operationKey);
        if (op) op.status = "submission_uncertain";
      },
    };

    const jobRow = {
      id: dispatchedJobs[0].id,
      user_id: "user-e2e",
      job_type: "generate_hook_video",
      input_json: persistedInput,
    };

    const workerOutput = await runGenerateHookVideoJob(jobRow, {
      store,
      checkpoint: async () => {},
    });

    // 3. Assert EXACT ReAPI Stage 1 & Stage 2 payloads
    assert.equal(reapiPosts.length, 2);
    const [stage1, stage2] = reapiPosts;
    assert.equal(stage1.endpoint, "/images/generations");
    assert.equal(stage1.payload.model, "nano-banana-2.1");
    assert.equal(stage1.payload.resolution, "2k");
    assert.equal(stage1.payload.aspect_ratio, "9:16");
    assert.equal(stage1.payload.image_urls.length, 2);
    assert.match(stage1.payload.image_urls[0], /motion-source-frame\.png$/);
    assert.equal(stage1.payload.image_urls[1], INFLUENCER_URL);
    assert.equal(stage1.payload.prompt.includes("USER ADJUSTMENT:"), false);

    assert.equal(stage2.endpoint, "/videos/generations");
    assert.equal(stage2.payload.model, "kling-v2-6-motion-control");
    assert.equal(stage2.payload.mode, "std");
    assert.equal(stage2.payload.character_orientation, "video");
    assert.equal(stage2.payload.keep_original_sound, "no");
    assert.equal("watermark" in stage2.payload, false);
    assert.match(stage2.payload.image_url, /motion-scene-frame\.png$/);
    assert.match(stage2.payload.video_url, /motion-driving-padded\.mp4$/);

    // 4. Assert REAL FFmpeg outputs uploaded to GCS
    const extractedPng = gcsBucket.get(`videos/hooks/user-e2e/ai-studio/${persistedInput.videoId}/motion-source-frame.png`);
    assert.ok(extractedPng && extractedPng.buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));

    const paddedMp4 = gcsBucket.get(`videos/hooks/user-e2e/ai-studio/${persistedInput.videoId}/motion-driving-padded.mp4`);
    assert.ok(paddedMp4);
    assert.ok(realVideoRefInput.readMp4DurationSeconds(paddedMp4.buffer) >= 3.0, "Padded driving video meets ReAPI 3s minimum");

    const finalMp4 = gcsBucket.get(`videos/hooks/user-e2e/ai-studio/${persistedInput.videoId}.mp4`);
    assert.ok(finalMp4);
    const finalSeconds = realVideoRefInput.readMp4DurationSeconds(finalMp4.buffer);
    assert.ok(finalSeconds >= 2.2 && finalSeconds <= 2.65, `Final trimmed MP4 duration ${finalSeconds}s matches ~2.433s source`);

    assert.equal(workerOutput.ok, true);
    assert.equal(workerOutput.provider, "reapi");
    assert.equal(workerOutput.ratio, "9:16");
    assert.equal(workerOutput.resolution, "720p");
    assert.equal(workerOutput.generateAudio, false);
    assert.ok(Math.abs(workerOutput.durationSeconds - finalSeconds) < 0.05);

    // 5. Assert replay after crash recovers exact output with ZERO new ReAPI calls
    const recoveredOutput = await runGenerateHookVideoJob(jobRow, {
      store,
      checkpoint: async () => {},
    });
    assert.equal(reapiPosts.length, 2, "Replay makes zero additional ReAPI POSTs");
    assert.equal(recoveredOutput.durationSeconds, workerOutput.durationSeconds);

    // 6. Assert GET /api/media history enrichment + Your videos card mapping
    const historyMeta = getGeneratedVideoHistoryMetadata(persistedInput);
    assert.equal(historyMeta.model, "kling_motion_control");
    assert.equal(historyMeta.workflow, "hook");
    assert.equal(historyMeta.resolution, "720p");

    const [videoCard] = getAIStudioVideoResults([
      {
        id: "44444444-4444-4444-8444-444444444444",
        collection: "video",
        sourceType: "generated_video",
        sourceRecordId: jobRow.id,
        status: "ready",
        title: "Generated influencer video",
        url: workerOutput.url,
        thumbnailUrl: null,
        durationSeconds: workerOutput.durationSeconds,
        ratio: workerOutput.ratio,
        createdAt: "2026-11-22T12:00:00.000Z",
        metadata: {
          exploreFormat: "hook",
          provider: workerOutput.provider,
          ...historyMeta,
        },
      },
    ]);
    assert.equal(videoCard.modelLabel, "Kling Motion Control");
    assert.equal(videoCard.ratio, "9:16");
    assert.equal(videoCard.resolution, "720p");
    assert.equal(videoCard.durationSeconds, workerOutput.durationSeconds);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("pre-provider source download failure never reserves or poisons motion-scene-frame-reapi as submission_uncertain", async () => {
  const operations = new Map();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("upstream blip", { status: 503 });
  try {
    await assert.rejects(
      () =>
        runGenerateHookVideoJob(
          {
            id: "55555555-5555-4555-8555-555555555555",
            user_id: "user-e2e",
            job_type: "generate_hook_video",
            input_json: {
              userId: "user-e2e",
              projectId: "ai-studio",
              videoId: "66666666-6666-4666-8666-666666666666",
              promptMode: "direct",
              model: "kling_motion_control",
              provider: "reapi",
              aspectRatio: "9:16",
              resolution: "720p",
              durationSeconds: 4,
              generateAudio: false,
              hookIdea: "Natural handheld UGC reaction matching the source video's motion, expressions, gaze, and pacing.",
              referenceImageUrls: [INFLUENCER_URL],
              referenceVideoUrl: HOOK_12_URL,
              referenceVideoDurationSeconds: 2.433,
            },
          },
          {
            store: {
              getLatestPersistedGenerationOperation: async () => null,
              getGenerationProviderOperation: async ({ operationKey }) => operations.get(operationKey) ?? null,
              reserveGenerationProviderOperation: async ({ operationKey }) => {
                operations.set(operationKey, { status: "reserved" });
                throw new Error("Should not reserve before source frame is prepared");
              },
              markGenerationProviderSubmissionUncertain: async () => {
                throw new Error("Should not mark submission_uncertain on pre-provider failure");
              },
            },
            checkpoint: async () => {},
          },
        ),
    );
    assert.equal(operations.size, 0, "Zero provider reservations created on pre-provider download failure");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
