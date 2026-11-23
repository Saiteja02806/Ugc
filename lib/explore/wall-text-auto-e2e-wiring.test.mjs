import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mock, test } from "node:test";

// Configure test env BEFORE importing API or compiled worker modules (ZERO paid calls).
process.env.GCP_STORAGE_BUCKET = "wt-auto-e2e-public";
process.env.GCP_STORAGE_PUBLIC_BASE_URL = "https://wt-auto-e2e.example.test";
process.env.GCP_PRIVATE_MEDIA_BUCKET = "wt-auto-e2e-private";
process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN = "true";
process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION = "true";
process.env.REAPI_API_KEY = "test-reapi-key-zero-spend";
process.env.SUPABASE_URL = "https://supabase.example.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
process.env.CLOUD_TASKS_PROJECT_ID = "test-proj";
process.env.CLOUD_TASKS_LOCATION = "us-central1";
process.env.CLOUD_TASKS_QUEUE = "test-queue";
process.env.CLOUD_TASKS_WORKER_URL = "https://worker.example.test";
process.env.CLOUD_TASKS_SERVICE_ACCOUNT_EMAIL = "worker@test-proj.iam.gserviceaccount.com";

const OWNER = "firebase-owner-wt-e2e";
const PUBLIC_BASE = "https://wt-auto-e2e.example.test";
const PRIVATE_BASE = "https://storage.googleapis.com/wt-auto-e2e-private";

const PHOTO_1_ID = randomUUID();
const PHOTO_2_ID = randomUUID();
const PHOTO_1_URL = `${PRIVATE_BASE}/users/${OWNER}/photo-1.png`;
const PHOTO_2_URL = `${PRIVATE_BASE}/users/${OWNER}/photo-2.png`;

const FAKE_SCENE_PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
const FAKE_MP4 = Buffer.from("00000018667479706d703432000000006d70343269736f6d", "hex");

const gcsObjects = new Map();
const reapiImagePosts = [];
const reapiVideoPosts = [];
const silenceCalls = [];
let nextTaskCounter = 0;

const OWNED_MEDIA_ROWS = new Map([
  [
    PHOTO_1_URL,
    {
      id: PHOTO_1_ID,
      user_id: OWNER,
      collection: "influencer",
      source_type: "generated_image",
      status: "ready",
      deleted_at: null,
      mime_type: "image/png",
      file_size_bytes: 120_000,
      url: PHOTO_1_URL,
      storage_key: `users/${OWNER}/photo-1.png`,
      duration_seconds: null,
      metadata: { storageLocation: "private_user_media" },
    },
  ],
  [
    PHOTO_2_URL,
    {
      id: PHOTO_2_ID,
      user_id: OWNER,
      collection: "image",
      source_type: "upload",
      status: "ready",
      deleted_at: null,
      mime_type: "image/jpeg",
      file_size_bytes: 95_000,
      url: PHOTO_2_URL,
      storage_key: `users/${OWNER}/photo-2.png`,
      duration_seconds: null,
      metadata: { storageLocation: "private_user_media" },
    },
  ],
]);

// --- Mock Next.js server-side storage/auth/media dependencies ---
mock.module(new URL("../storage/storage.ts", import.meta.url), {
  namedExports: {
    getMissingStorageEnvVars: () => [],
    isTrustedStorageUrl: (url) =>
      typeof url === "string" &&
      (url.startsWith(`${PUBLIC_BASE}/`) || url.startsWith(`${PRIVATE_BASE}/`)),
    buildDirectStorageUrl: (key) => `${PUBLIC_BASE}/${key.replace(/^\//, "")}`,
    buildPublicStorageUrl: (key) => `${PUBLIC_BASE}/${key.replace(/^\//, "")}`,
    headStorageObject: async ({ key }) => {
      const clean = String(key ?? "").replace(/^\//, "");
      const hit = gcsObjects.get(clean);
      return hit ? { ContentLength: hit.buffer.byteLength, ContentType: hit.contentType } : null;
    },
    getStorageObject: async ({ key }) => {
      const clean = String(key ?? "").replace(/^\//, "");
      const hit = gcsObjects.get(clean);
      if (!hit) {
        const err = new Error("Not found");
        err.code = 404;
        throw err;
      }
      return {
        ContentLength: hit.buffer.byteLength,
        ContentType: hit.contentType,
        Body: {
          transformToWebStream: () =>
            new ReadableStream({
              start(controller) {
                controller.enqueue(new Uint8Array(hit.buffer));
                controller.close();
              },
            }),
        },
      };
    },
    uploadBufferToStorage: async ({ key, buffer, contentType }) => {
      const clean = key.replace(/^\//, "");
      const url = `${PUBLIC_BASE}/${clean}`;
      gcsObjects.set(clean, { key: clean, url, buffer, contentType });
      return { key: clean, url };
    },
    getStorageProviderName: () => "gcp",
  },
});

mock.module(new URL("../firebase/auth.ts", import.meta.url), {
  namedExports: {
    getCurrentUserIdToken: async () => "valid-owner-token",
  },
});

mock.module(new URL("../ai-studio/server-access.ts", import.meta.url), {
  namedExports: {
    requireAIStudioProUser: async () => ({ uid: OWNER, email: "owner@example.test" }),
  },
});

mock.module(new URL("../jobs/local-starting-frame.ts", import.meta.url), {
  namedExports: {
    checkLocalAppWorker: async () => undefined,
  },
});

mock.module(new URL("../media/media-reference.ts", import.meta.url), {
  namedExports: {
    canonicalMediaReference: async (value) => value,
    isTrustedMediaReferenceUrl: (url) =>
      typeof url === "string" &&
      (url.startsWith(`${PUBLIC_BASE}/`) || url.startsWith(`${PRIVATE_BASE}/`)),
  },
});

mock.module(new URL("../media/media-storage.ts", import.meta.url), {
  namedExports: {
    getMediaAssetForOwner: async () => null,
    getMediaAssetsForOwnerByUrls: async ({ urls, userId }) => {
      if (userId !== OWNER) return [];
      return urls.map((url) => OWNED_MEDIA_ROWS.get(url)).filter(Boolean);
    },
  },
});

mock.module(new URL("../queues/job-queue.ts", import.meta.url), {
  namedExports: {
    getMissingJobQueueEnvVars: () => [],
  },
});

mock.module(new URL("../jobs/background-jobs.ts", import.meta.url), {
  namedExports: {
    getBackgroundJobById: async () => null,
    getBackgroundJobForUser: async () => null,
    getMissingBackgroundJobStorageEnvVars: () => [],
  },
});

mock.module(new URL("../jobs/background-job-service.ts", import.meta.url), {
  namedExports: {
    createAndDispatchBackgroundJob: async () => {
      throw new Error("Expected Explore options.startBatch path");
    },
  },
});

// --- Mock compiled worker storage, signing, and silence pass (ZERO network/ffmpeg) ---
mock.module(new URL("../../worker/dist/lib/storage.js", import.meta.url), {
  namedExports: {
    getStoredObject: async (key) => {
      const clean = key.replace(/^\//, "");
      const hit = gcsObjects.get(clean);
      return hit ? { key: clean, url: hit.url } : null;
    },
    uploadBufferToStorage: async ({ key, buffer, contentType }) => {
      const clean = key.replace(/^\//, "");
      const url = `${PUBLIC_BASE}/${clean}`;
      gcsObjects.set(clean, { key: clean, url, buffer, contentType });
      return { key: clean, url };
    },
  },
});

mock.module(new URL("../../worker/dist/lib/owned-video-images.js", import.meta.url), {
  namedExports: {
    resolveOwnedVideoImages: async (owned, ownerId) => {
      assert.equal(ownerId, OWNER);
      return owned.images.map((img, i) => `https://signed-photo.example.test/${img.assetId}-${i}.png`);
    },
  },
});

mock.module(new URL("../../worker/dist/lib/private-media.js", import.meta.url), {
  namedExports: {
    resolveOwnedPrivateMediaUrl: async (url, ownerId) => {
      assert.equal(ownerId, OWNER);
      return url;
    },
    privateMediaBucket: () => "wt-auto-e2e-private",
    isPrivateMedia: () => false,
    validatePrivateMediaKey: (k) => k,
    privateKeyFromUrl: () => null,
    workerMediaReadUrl: async () => {
      throw new Error("Unexpected workerMediaReadUrl");
    },
  },
});

mock.module(new URL("../../worker/dist/lib/explore-generated-reference-audio.js", import.meta.url), {
  namedExports: {
    applyGeneratedReferenceAudio: async (video) => video,
    silenceGeneratedVideo: async (video) => {
      silenceCalls.push(video.length);
      return video;
    },
  },
});

mock.module(new URL("../../worker/dist/lib/silent-video.js", import.meta.url), {
  namedExports: {
    silenceGeneratedVideo: async (video) => {
      silenceCalls.push(video.length);
      return video;
    },
  },
});

// --- Mock global fetch for ReAPI Stage 1 (NB2.1) & Stage 2 (Kling 3.0 / 4.0 / Seedance / Omni) ---
mock.method(globalThis, "fetch", async (rawUrl, init) => {
  const url = String(rawUrl);

  if (url === "https://api.reapi.ai/v1/images/generations" && init?.method === "POST") {
    const body = JSON.parse(String(init.body));
    const taskId = `wt_scene_task_${++nextTaskCounter}`;
    reapiImagePosts.push({ taskId, body });
    return Response.json({ id: taskId });
  }
  if (url.startsWith("https://api.reapi.ai/v1/tasks/wt_scene_task_")) {
    const taskId = url.split("/").at(-1);
    return Response.json({
      id: taskId,
      status: "completed",
      usage: { credits: 25 },
      output: { image_urls: [`https://cdn.reapi.ai/${taskId}.png`] },
    });
  }
  if (url.startsWith("https://cdn.reapi.ai/wt_scene_task_") && url.endsWith(".png")) {
    return new Response(FAKE_SCENE_PNG, { status: 200, headers: { "content-type": "image/png" } });
  }

  if (url === "https://reapi.ai/api/v1/videos/generations" && init?.method === "POST") {
    const body = JSON.parse(String(init.body));
    const taskId = `wt_video_task_${++nextTaskCounter}`;
    reapiVideoPosts.push({ taskId, body });
    return Response.json({ id: taskId });
  }
  if (url.startsWith("https://reapi.ai/api/v1/tasks/wt_video_task_")) {
    const taskId = url.split("/").at(-1);
    return Response.json({
      id: taskId,
      status: "completed",
      usage: { credits: 70 },
      output: { video_urls: [`https://cdn.reapi.ai/${taskId}.mp4`] },
    });
  }
  if (url.startsWith("https://cdn.reapi.ai/wt_video_task_") && url.endsWith(".mp4")) {
    return new Response(FAKE_MP4, { status: 200, headers: { "content-type": "video/mp4" } });
  }

  throw new Error(`Unexpected unmocked fetch URL in Wall of Text E2E test: ${url}`);
});

const { handleAIStudioVideoGeneration } = await import("../ai-studio/video-generation-api.ts");
const { getRecreateReferences } = await import("./recreate-catalog.ts");
const { resolveStartingFrameSource } = await import("./hook-source-frame.ts");
const { hookSourceFrameIndexKey } = await import("./hook-source-frame-store.ts");
const { hookKeyframeSnapshotKey } = await import("../../worker/src/lib/hook-keyframe-generation-contract.ts");
const {
  buildWallTextAutoAnimationPrompt,
  getWallTextAutoDefaultDuration,
  getWallTextAutoMetadata,
} = await import("./wall-text-auto-scene.ts");
const { runGenerateHookVideoJob } = await import("../../worker/dist/jobs/generate-hook-video.js");

const SAMPLE_WALL_REF_ID = "explore-paired-wall_text-a2095596d4455693771d474d";

// Seed the exact stored frame-0 PNG + index in our in-memory GCS mock so the
// test exercises the REAL hook-source-frame -> hook-source-frame-store -> wall-text-auto-source path!
function makeValidPngHeader(width, height) {
  const buf = Buffer.alloc(64);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

const sampleSource = await resolveStartingFrameSource(SAMPLE_WALL_REF_ID);
const samplePng = makeValidPngHeader(sampleSource.width, sampleSource.height);
const sampleFrameSha256 = createHash("sha256").update(samplePng).digest("hex");
const sampleSnapshotKey = hookKeyframeSnapshotKey({
  sourceSha256: sampleSource.videoSha256,
  sourceFrame: {
    index: 0,
    timeSeconds: 0,
    sha256: sampleFrameSha256,
    width: sampleSource.width,
    height: sampleSource.height,
  },
});
const sampleIndexKey = hookSourceFrameIndexKey(sampleSource.videoSha256);
const sampleIndexBytes = Buffer.from(
  JSON.stringify({
    version: 1,
    extractor: "frame0-png-v1",
    sourceSha256: sampleSource.videoSha256,
    frameSha256: sampleFrameSha256,
    width: sampleSource.width,
    height: sampleSource.height,
  }),
);
gcsObjects.set(sampleSnapshotKey, {
  key: sampleSnapshotKey,
  url: `${PUBLIC_BASE}/${sampleSnapshotKey}`,
  buffer: samplePng,
  contentType: "image/png",
});
gcsObjects.set(sampleIndexKey, {
  key: sampleIndexKey,
  url: `${PUBLIC_BASE}/${sampleIndexKey}`,
  buffer: sampleIndexBytes,
  contentType: "application/json",
});

function createInMemoryWorkerContext() {
  const operations = new Map();
  const checkpoints = [];
  return {
    operations,
    checkpoints,
    context: {
      checkpoint: async (update) => {
        checkpoints.push(update);
      },
      store: {
        getGenerationProviderOperation: async ({ jobId, operationKey }) =>
          operations.get(`${jobId}:${operationKey}`) ?? null,
        getLatestPersistedGenerationOperation: async (jobId) => {
          for (const op of [...operations.values()].reverse()) {
            if (op.job_id === jobId && op.status === "output_persisted") return op;
          }
          return null;
        },
        reserveGenerationProviderOperation: async ({
          jobId,
          operationKey,
          provider,
          requestFingerprint,
          metadata,
        }) => {
          const k = `${jobId}:${operationKey}`;
          const existing = operations.get(k);
          if (existing) {
            return {
              operation: existing,
              shouldSubmit: existing.status === "failed_before_submit",
            };
          }
          const created = {
            job_id: jobId,
            operation_key: operationKey,
            provider,
            request_fingerprint: requestFingerprint,
            metadata: metadata ?? {},
            status: "reserved",
            provider_operation_id: null,
            output_url: null,
            output_reference: null,
          };
          operations.set(k, created);
          return { operation: created, shouldSubmit: true };
        },
        markGenerationProviderSubmitted: async ({ jobId, operationKey, providerOperationId }) => {
          const op = operations.get(`${jobId}:${operationKey}`);
          op.status = "submitted";
          op.provider_operation_id = providerOperationId;
        },
        markGenerationProviderSucceeded: async ({
          jobId,
          operationKey,
          providerOperationId,
          outputUrl,
          metadata,
        }) => {
          const op = operations.get(`${jobId}:${operationKey}`);
          op.status = "provider_succeeded";
          op.provider_operation_id = providerOperationId;
          op.output_url = outputUrl ?? null;
          op.metadata = { ...(op.metadata ?? {}), ...(metadata ?? {}) };
        },
        markGenerationOutputPersisted: async ({
          jobId,
          operationKey,
          outputReference,
          outputUrl,
          metadata,
        }) => {
          const op = operations.get(`${jobId}:${operationKey}`);
          op.status = "output_persisted";
          op.output_reference = outputReference;
          op.output_url = outputUrl;
          op.metadata = { ...(op.metadata ?? {}), ...(metadata ?? {}) };
        },
        markGenerationProviderFailed: async ({ jobId, operationKey, errorCode, errorMessage }) => {
          const op = operations.get(`${jobId}:${operationKey}`);
          if (op) {
            op.status = "failed";
            op.error_code = errorCode;
            op.error_message = errorMessage;
          }
        },
      },
    },
  };
}

async function submitWallTextApi(payload) {
  let capturedBatch = null;
  const response = await handleAIStudioVideoGeneration(
    new Request("https://app.example.test/api/explore/videos/generate", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer valid-owner-token",
        "idempotency-key": `wt-${randomUUID()}`,
      },
      body: JSON.stringify(payload),
    }),
    {
      startBatch: async (batch) => {
        capturedBatch = batch;
        return Response.json({
          ok: true,
          jobId: "job-wt-1",
          jobs: [{ jobId: "job-wt-1", videoId: String(batch.inputs[0].videoId) }],
        });
      },
    },
  );
  return { response, body: await response.json(), capturedBatch };
}

test("All 97 Wall of Text catalog references hydrate sourceSha256, duration, curated prompt, and stay within Kling 3.0 & Omni prompt budgets", () => {
  const wallRefs = getRecreateReferences().filter((item) => item.format === "wall_text");
  assert.equal(wallRefs.length, 97, "Expected all 97 Wall of Text references");
  for (const ref of wallRefs) {
    assert.ok(ref.sourceSha256 && /^[a-f0-9]{64}$/.test(ref.sourceSha256), `Missing sourceSha256 on ${ref.id}`);
    assert.ok(typeof ref.durationSeconds === "number" && ref.durationSeconds > 0, `Missing duration on ${ref.id}`);
    assert.ok(typeof ref.generationPrompt === "string" && ref.generationPrompt.trim().length > 20, `Missing curated prompt on ${ref.id}`);
    const defaultDuration = getWallTextAutoDefaultDuration(ref.durationSeconds, "kling_3_0");
    assert.ok(defaultDuration >= 3 && defaultDuration <= 15, `Invalid default duration on ${ref.id}: ${defaultDuration}`);

    const klingPrompt = buildWallTextAutoAnimationPrompt({
      directions: ref.generationPrompt,
      durationSeconds: defaultDuration,
      generateAudio: false,
      model: "kling_3_0",
      identityPhotoCount: 2,
    });
    assert.ok(klingPrompt.length >= 2 && klingPrompt.length <= 2_500, `${ref.id} Kling 3.0 prompt exceeded 2,500 chars (${klingPrompt.length})`);
    assert.match(klingPrompt, /silent|audio/i);

    const omniPrompt = buildWallTextAutoAnimationPrompt({
      directions: ref.generationPrompt,
      durationSeconds: getWallTextAutoDefaultDuration(ref.durationSeconds, "google_omni"),
      generateAudio: false,
      model: "google_omni",
      identityPhotoCount: 2,
    });
    assert.ok(omniPrompt.length >= 2 && omniPrompt.length <= 2_000, `${ref.id} Google Omni prompt exceeded 2,000 chars (${omniPrompt.length})`);
  }
  const longRef = wallRefs.find((ref) => (ref.durationSeconds ?? 0) > 15);
  assert.ok(longRef, "Expected at least one >15s Wall of Text reference");
  assert.equal(getWallTextAutoDefaultDuration(longRef.durationSeconds, "kling_3_0"), 10);
});

test("1-click Wall of Text E2E with Kling 3.0 default: API -> Stage 1 NB2.1 clean frame -> Stage 2 Kling 3.0 frame-only silent MP4", async () => {
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;
  silenceCalls.length = 0;

  const meta = getWallTextAutoMetadata(SAMPLE_WALL_REF_ID);
  assert.ok(meta);
  const durationSeconds = getWallTextAutoDefaultDuration(meta.durationSeconds, "kling_3_0");

  const { response, capturedBatch } = await submitWallTextApi({
    exploreFormat: "wall_text",
    aspectRatio: "9:16",
    model: "kling_3_0",
    durationSeconds,
    resolution: "720p",
    quantity: 1,
    generateAudio: false,
    prompt: meta.defaultPrompt,
    referenceImageUrls: [PHOTO_1_URL, PHOTO_2_URL],
    imageReferencePurpose: "person",
    referenceId: meta.referenceId,
    referenceType: "wall_text",
    wallTextAutoReference: {
      referenceId: meta.referenceId,
      sourceSha256: meta.sourceSha256,
    },
  });

  assert.equal(response.status, 200);
  assert.ok(capturedBatch);
  assert.equal(capturedBatch.amountPerVideo, durationSeconds * 1, "Kling 3.0 bills 1 cr/sec");
  const jobInput = capturedBatch.inputs[0];
  assert.equal(jobInput.provider, "reapi");
  assert.equal(jobInput.model, "kling_3_0");
  assert.equal(jobInput.generationIntent, "wall_text_auto_scene");
  assert.equal(jobInput.referenceId, SAMPLE_WALL_REF_ID);
  assert.equal(jobInput.referenceType, "wall_text");
  assert.ok(String(jobInput.hookIdea).length <= 2_500);
  assert.ok(jobInput.wallTextAutoScene && jobInput.wallTextAutoScene.version === 1);
  assert.match(jobInput.wallTextAutoScene.sourceFrameUrl, new RegExp(`explore/wall-text-auto-frames/v1/${SAMPLE_WALL_REF_ID}-`));

  const { context, operations } = createInMemoryWorkerContext();
  const jobId = `job-wt-kling3-${randomUUID()}`;
  const output = await runGenerateHookVideoJob(
    { id: jobId, user_id: OWNER, input_json: jobInput },
    context,
  );

  assert.equal(output.ok, true);
  assert.equal(output.provider, "reapi");
  assert.equal(output.durationSeconds, durationSeconds);
  assert.equal(output.generateAudio, false);

  // Stage 1: Nano Banana 2.1 2k received [sourceFrameUrl, signedPhoto1, signedPhoto2] with total text cleanup.
  assert.equal(reapiImagePosts.length, 1);
  assert.equal(reapiImagePosts[0].body.model, "nano-banana-2.1");
  assert.equal(reapiImagePosts[0].body.resolution, "2k");
  assert.equal(reapiImagePosts[0].body.image_urls.length, 3);
  assert.equal(reapiImagePosts[0].body.image_urls[0], jobInput.wallTextAutoScene.sourceFrameUrl);
  assert.match(reapiImagePosts[0].body.image_urls[1], /^https:\/\/signed-photo\.example\.test\//);
  assert.match(reapiImagePosts[0].body.prompt, /TOTAL TEXT, STICKER & LOGO CLEANUP/);

  // Stage 2: Kling 3.0 received ONLY the auto-generated clean starting frame (NO extra reference photos or driving video).
  assert.equal(reapiVideoPosts.length, 1);
  assert.equal(reapiVideoPosts[0].body.model, "kling-3-0");
  assert.equal(reapiVideoPosts[0].body.mode, "std");
  assert.equal(reapiVideoPosts[0].body.sound, false);
  assert.equal(reapiVideoPosts[0].body.duration, durationSeconds);
  assert.equal(reapiVideoPosts[0].body.image_urls.length, 1);
  assert.match(reapiVideoPosts[0].body.image_urls[0], /wall-text-scene-frame\.png$/);
  assert.equal(reapiVideoPosts[0].body.video_urls, undefined);
  assert.ok(reapiVideoPosts[0].body.prompt.length <= 2_500);

  // Silence pass executed for generateAudio === false and both operation keys persisted cleanly.
  assert.equal(silenceCalls.length, 1);
  assert.equal(operations.get(`${jobId}:wall-text-scene-frame-reapi`)?.status, "output_persisted");
  assert.equal(operations.get(`${jobId}:primary-reapi`)?.status, "output_persisted");
});

test("Crash-safe retry reuses already-persisted Stage 1 scene frame with ZERO duplicate Nano Banana 2.1 calls", async () => {
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;

  const meta = getWallTextAutoMetadata(SAMPLE_WALL_REF_ID);
  const { capturedBatch } = await submitWallTextApi({
    exploreFormat: "wall_text",
    aspectRatio: "9:16",
    model: "kling_3_0",
    durationSeconds: 6,
    resolution: "720p",
    quantity: 1,
    generateAudio: false,
    prompt: meta.defaultPrompt,
    referenceImageUrls: [PHOTO_1_URL],
    imageReferencePurpose: "person",
    referenceId: meta.referenceId,
    referenceType: "wall_text",
    wallTextAutoReference: {
      referenceId: meta.referenceId,
      sourceSha256: meta.sourceSha256,
    },
  });

  const jobInput = capturedBatch.inputs[0];
  const sceneKey = `videos/hooks/${OWNER}/ai-studio/${jobInput.videoId}/wall-text-scene-frame.png`;
  gcsObjects.set(sceneKey, {
    key: sceneKey,
    url: `${PUBLIC_BASE}/${sceneKey}`,
    buffer: FAKE_SCENE_PNG,
    contentType: "image/png",
  });

  const { context } = createInMemoryWorkerContext();
  const output = await runGenerateHookVideoJob(
    { id: `job-wt-retry-${randomUUID()}`, user_id: OWNER, input_json: jobInput },
    context,
  );
  assert.equal(output.ok, true);
  assert.equal(reapiImagePosts.length, 0, "Stage 1 must NOT call NB2.1 again when scene PNG is already stored");
  assert.equal(reapiVideoPosts.length, 1);
  assert.deepEqual(reapiVideoPosts[0].body.image_urls, [`${PUBLIC_BASE}/${sceneKey}`]);
});

test("Model override to Kling 4.0 and Seedance 2.5 forwards [sceneFrameUrl, ...photos]; Google Omni accepts 2 influencer photos in Stage 1 and sends frame-only in Stage 2", async () => {
  const meta = getWallTextAutoMetadata(SAMPLE_WALL_REF_ID);

  // 1. Kling 4.0
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;
  const k4 = await submitWallTextApi({
    exploreFormat: "wall_text",
    aspectRatio: "9:16",
    model: "kling_4_0",
    durationSeconds: 7,
    resolution: "720p",
    quantity: 1,
    generateAudio: false,
    prompt: meta.defaultPrompt,
    referenceImageUrls: [PHOTO_1_URL, PHOTO_2_URL],
    imageReferencePurpose: "person",
    referenceId: meta.referenceId,
    wallTextAutoReference: { referenceId: meta.referenceId, sourceSha256: meta.sourceSha256 },
  });
  assert.equal(k4.response.status, 200);
  await runGenerateHookVideoJob(
    { id: `job-wt-k4-${randomUUID()}`, user_id: OWNER, input_json: k4.capturedBatch.inputs[0] },
    createInMemoryWorkerContext().context,
  );
  assert.equal(reapiImagePosts.length, 1);
  assert.equal(reapiVideoPosts.length, 1);
  assert.equal(reapiVideoPosts[0].body.model, "kling-4-0");
  assert.equal(reapiVideoPosts[0].body.omni_reference_task_type, "reference");
  assert.equal(reapiVideoPosts[0].body.image_urls.length, 3, "Kling 4.0 gets [sceneFrame, photo1, photo2]");

  // 2. Seedance 2.5
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;
  const sd = await submitWallTextApi({
    exploreFormat: "wall_text",
    aspectRatio: "9:16",
    model: "seedance_2_5",
    durationSeconds: 7,
    resolution: "720p",
    quantity: 1,
    generateAudio: false,
    prompt: meta.defaultPrompt,
    referenceImageUrls: [PHOTO_1_URL, PHOTO_2_URL],
    imageReferencePurpose: "person",
    referenceId: meta.referenceId,
    wallTextAutoReference: { referenceId: meta.referenceId, sourceSha256: meta.sourceSha256 },
  });
  assert.equal(sd.response.status, 200);
  await runGenerateHookVideoJob(
    { id: `job-wt-sd-${randomUUID()}`, user_id: OWNER, input_json: sd.capturedBatch.inputs[0] },
    createInMemoryWorkerContext().context,
  );
  assert.equal(reapiVideoPosts[0].body.model, "doubao-seedance-2.5-face");
  assert.equal(reapiVideoPosts[0].body.omni_reference_task_type, "reference");
  assert.equal(reapiVideoPosts[0].body.generate_audio, false);
  assert.equal(reapiVideoPosts[0].body.image_urls.length, 3);

  // 3. Google Omni with 2 photos (valid in Stage 1, frame-only in Stage 2, prompt <= 2000)
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;
  const omni = await submitWallTextApi({
    exploreFormat: "wall_text",
    aspectRatio: "9:16",
    model: "google_omni",
    durationSeconds: 6,
    resolution: "720p",
    quantity: 1,
    generateAudio: false,
    prompt: meta.defaultPrompt,
    referenceImageUrls: [PHOTO_1_URL, PHOTO_2_URL],
    imageReferencePurpose: "person",
    referenceId: meta.referenceId,
    wallTextAutoReference: { referenceId: meta.referenceId, sourceSha256: meta.sourceSha256 },
  });
  assert.equal(omni.response.status, 200);
  await runGenerateHookVideoJob(
    { id: `job-wt-omni-${randomUUID()}`, user_id: OWNER, input_json: omni.capturedBatch.inputs[0] },
    createInMemoryWorkerContext().context,
  );
  assert.equal(reapiImagePosts[0].body.image_urls.length, 3, "Stage 1 uses source + 2 photos");
  assert.equal(reapiVideoPosts[0].body.model, "gemini-omni-1-1");
  assert.equal(reapiVideoPosts[0].body.generation_type, "frame");
  assert.equal(reapiVideoPosts[0].body.image_urls.length, 1, "Omni Stage 2 animates clean starting frame alone");
  assert.ok(reapiVideoPosts[0].body.prompt.length <= 2_000);
});

test("Negative guards reject missing influencer photo, non-wall_text reference, wrong sourceSha256, conflicting starting frame, and invalid duration", async () => {
  const meta = getWallTextAutoMetadata(SAMPLE_WALL_REF_ID);
  const base = {
    exploreFormat: "wall_text",
    aspectRatio: "9:16",
    model: "kling_3_0",
    durationSeconds: 7,
    resolution: "720p",
    quantity: 1,
    generateAudio: false,
    prompt: meta.defaultPrompt,
    referenceImageUrls: [PHOTO_1_URL],
    imageReferencePurpose: "person",
    referenceId: meta.referenceId,
    wallTextAutoReference: { referenceId: meta.referenceId, sourceSha256: meta.sourceSha256 },
  };

  // Missing influencer photo
  const noPhoto = await submitWallTextApi({ ...base, referenceImageUrls: [] });
  assert.equal(noPhoto.response.status, 400);
  assert.equal(noPhoto.capturedBatch, null);

  // Non-wall_text reference (Talking Head reference -> exists, workflow === "talking_head" -> 400)
  const hookRef = await submitWallTextApi({
    ...base,
    referenceId: "talking-nicki-kitchen-reaction",
    wallTextAutoReference: { referenceId: "talking-nicki-kitchen-reaction" },
  });
  assert.equal(hookRef.response.status, 400);
  assert.equal(hookRef.capturedBatch, null);

  // Stale / mismatched sourceSha256
  const badSha = await submitWallTextApi({
    ...base,
    wallTextAutoReference: { referenceId: meta.referenceId, sourceSha256: "0".repeat(64) },
  });
  assert.equal(badSha.response.status, 409);
  assert.equal(badSha.capturedBatch, null);

  // Invalid duration for Kling 3.0 (20s > 15s max)
  const badDur = await submitWallTextApi({ ...base, durationSeconds: 20 });
  assert.equal(badDur.response.status, 400);
  assert.equal(badDur.capturedBatch, null);

  // Conflicting manual startingFrameAssetId
  const conflict = await submitWallTextApi({
    ...base,
    startingFrameAssetId: randomUUID(),
  });
  assert.equal(conflict.response.status, 400);
  assert.equal(conflict.capturedBatch, null);

  // Unsupported model (kling_motion_control)
  const badModel = await submitWallTextApi({ ...base, model: "kling_motion_control" });
  assert.equal(badModel.response.status, 400);
  assert.equal(badModel.capturedBatch, null);
});
