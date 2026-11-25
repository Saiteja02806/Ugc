import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mock, test } from "node:test";

// Configure test env BEFORE importing API or compiled worker modules (ZERO paid calls).
process.env.GCP_STORAGE_BUCKET = "th-auto-e2e-public";
process.env.GCP_STORAGE_PUBLIC_BASE_URL = "https://th-auto-e2e.example.test";
process.env.GCP_PRIVATE_MEDIA_BUCKET = "th-auto-e2e-private";
process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN = "true";
process.env.REAPI_API_KEY = "test-reapi-key-zero-spend";
process.env.SUPABASE_URL = "https://supabase.example.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
process.env.CLOUD_TASKS_PROJECT_ID = "test-proj";
process.env.CLOUD_TASKS_LOCATION = "us-central1";
process.env.CLOUD_TASKS_QUEUE = "test-queue";
process.env.CLOUD_TASKS_WORKER_URL = "https://worker.example.test";
process.env.CLOUD_TASKS_SERVICE_ACCOUNT_EMAIL = "worker@test-proj.iam.gserviceaccount.com";

const OWNER = "firebase-owner-th-e2e";
const PUBLIC_BASE = "https://th-auto-e2e.example.test";
const PRIVATE_BASE = "https://storage.googleapis.com/th-auto-e2e-private";

const PHOTO_1_ID = randomUUID();
const PHOTO_2_ID = randomUUID();
const PHOTO_3_ID = randomUUID();
const VOICE_SEEDANCE_ID = randomUUID();
const VOICE_WAN_ID = randomUUID();

const PHOTO_1_URL = `${PRIVATE_BASE}/users/${OWNER}/photo-1.png`;
const PHOTO_2_URL = `${PRIVATE_BASE}/users/${OWNER}/photo-2.png`;
const PHOTO_3_URL = `${PRIVATE_BASE}/users/${OWNER}/photo-3.png`;
const VOICE_SEEDANCE_URL = `${PRIVATE_BASE}/users/${OWNER}/voice-6s.mp3`;
const VOICE_WAN_URL = `${PRIVATE_BASE}/users/${OWNER}/voice-3s.mp3`;

const FAKE_SCENE_PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
const FAKE_MP4 = Buffer.from("00000018667479706d703432000000006d70343269736f6d", "hex");
const FAKE_AUDIO_BYTES = Buffer.alloc(1024, 7);

// In-memory storage & provider captures
const gcsObjects = new Map();
const reapiImagePosts = [];
const reapiVideoPosts = [];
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
  [
    PHOTO_3_URL,
    {
      id: PHOTO_3_ID,
      user_id: OWNER,
      collection: "image",
      source_type: "upload",
      status: "ready",
      deleted_at: null,
      mime_type: "image/webp",
      file_size_bytes: 80_000,
      url: PHOTO_3_URL,
      storage_key: `users/${OWNER}/photo-3.png`,
      duration_seconds: null,
      metadata: { storageLocation: "private_user_media" },
    },
  ],
]);

const OWNED_AUDIO_BY_ID = new Map([
  [
    VOICE_SEEDANCE_ID,
    {
      id: VOICE_SEEDANCE_ID,
      user_id: OWNER,
      collection: "audio",
      source_type: "upload",
      status: "ready",
      deleted_at: null,
      mime_type: "audio/mpeg",
      file_size_bytes: 96_000,
      duration_seconds: 6.4,
      url: VOICE_SEEDANCE_URL,
      storage_key: `users/${OWNER}/voice-6s.mp3`,
      metadata: { storageLocation: "private_user_media" },
    },
  ],
  [
    VOICE_WAN_ID,
    {
      id: VOICE_WAN_ID,
      user_id: OWNER,
      collection: "audio",
      source_type: "upload",
      status: "ready",
      deleted_at: null,
      mime_type: "audio/mpeg",
      file_size_bytes: 48_000,
      duration_seconds: 3.2,
      url: VOICE_WAN_URL,
      storage_key: `users/${OWNER}/voice-3s.mp3`,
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
      const clean = key.replace(/^\//, "");
      const hit = gcsObjects.get(clean);
      return hit ? { ContentLength: hit.buffer.byteLength, ContentType: hit.contentType } : null;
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
    requirePaidExploreRemixUser: async () => ({ uid: OWNER, email: "owner@example.test" }),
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
    getMediaAssetForOwner: async ({ assetId, userId }) => {
      if (userId !== OWNER) return null;
      return OWNED_AUDIO_BY_ID.get(assetId) ?? null;
    },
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

// --- Mock compiled worker storage, signing, and audio probe (ZERO network/ffprobe) ---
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
      if (url === VOICE_SEEDANCE_URL) return "https://signed-voice.example.test/voice-6s.mp3";
      if (url === VOICE_WAN_URL) return "https://signed-voice.example.test/voice-3s.mp3";
      return url;
    },
    privateMediaBucket: () => "th-auto-e2e-private",
    isPrivateMedia: () => false,
    validatePrivateMediaKey: (k) => k,
    privateKeyFromUrl: () => null,
    workerMediaReadUrl: async () => {
      throw new Error("Unexpected workerMediaReadUrl");
    },
  },
});

mock.module(new URL("../../worker/dist/lib/audio-media.js", import.meta.url), {
  namedExports: {
    probeAudio: async (bytes) => {
      // Distinguish 6.4s vs 3.2s audio buffers by marker byte
      return bytes[0] === 6 ? 6.4 : 3.2;
    },
  },
});

// --- Mock global fetch for ReAPI Stage 1, ReAPI Stage 2, and signed voice download ---
mock.method(globalThis, "fetch", async (rawUrl, init) => {
  const url = String(rawUrl);

  if (url === "https://signed-voice.example.test/voice-6s.mp3") {
    const buf = Buffer.from(FAKE_AUDIO_BYTES);
    buf[0] = 6;
    return new Response(buf, { status: 200, headers: { "content-type": "audio/mpeg" } });
  }
  if (url === "https://signed-voice.example.test/voice-3s.mp3") {
    const buf = Buffer.from(FAKE_AUDIO_BYTES);
    buf[0] = 3;
    return new Response(buf, { status: 200, headers: { "content-type": "audio/mpeg" } });
  }

  // Stage 1: ReAPI Nano Banana 2.1 image generation
  if (url === "https://api.reapi.ai/v1/images/generations" && init?.method === "POST") {
    const body = JSON.parse(String(init.body));
    const taskId = `scene_task_${++nextTaskCounter}`;
    reapiImagePosts.push({ taskId, body });
    return Response.json({ id: taskId });
  }
  if (url.startsWith("https://api.reapi.ai/v1/tasks/scene_task_")) {
    const taskId = url.split("/").at(-1);
    return Response.json({
      id: taskId,
      status: "completed",
      usage: { credits: 25 },
      output: { image_urls: [`https://cdn.reapi.ai/${taskId}.png`] },
    });
  }
  if (url.startsWith("https://cdn.reapi.ai/scene_task_") && url.endsWith(".png")) {
    return new Response(FAKE_SCENE_PNG, { status: 200, headers: { "content-type": "image/png" } });
  }

  // Stage 2: ReAPI video generation (Seedance 2.5 / WAN 3.0 / Kling 4.0)
  if (url === "https://reapi.ai/api/v1/videos/generations" && init?.method === "POST") {
    const body = JSON.parse(String(init.body));
    const taskId = `video_task_${++nextTaskCounter}`;
    reapiVideoPosts.push({ taskId, body });
    return Response.json({ id: taskId });
  }
  if (url.startsWith("https://reapi.ai/api/v1/tasks/video_task_")) {
    const taskId = url.split("/").at(-1);
    return Response.json({
      id: taskId,
      status: "completed",
      usage: { credits: 180 },
      output: { video_urls: [`https://cdn.reapi.ai/${taskId}.mp4`] },
    });
  }
  if (url.startsWith("https://cdn.reapi.ai/video_task_") && url.endsWith(".mp4")) {
    return new Response(FAKE_MP4, { status: 200, headers: { "content-type": "video/mp4" } });
  }

  throw new Error(`Unexpected unmocked fetch URL in E2E wiring test: ${url}`);
});

const { handleAIStudioVideoGeneration } = await import("../ai-studio/video-generation-api.ts");
const {
  createWorkflowGenerationClient,
  getWorkflowGenerationDraftError,
} = await import("./workflow-generation-client.ts");
const { createWorkflowSession, parseWorkflowSession } = await import("./workflow-session.ts");
const { isOwnedInfluencerReferenceImage, isUserReferenceImage } = await import("./format-reference-images.ts");
const { runGenerateHookVideoJob } = await import("../../worker/dist/jobs/generate-hook-video.js");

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

async function runClientThroughApi(draft, { uploadedImages, uploadedAudio }) {
  let capturedBatch = null;
  let capturedRequestBody = null;
  const client = createWorkflowGenerationClient({
    getOwnerToken: async () => "valid-owner-token",
    uploadImage: async (image) => {
      const url = uploadedImages[image.url];
      assert.ok(url, `Missing test upload mapping for ${image.url}`);
      return { url };
    },
    uploadReference: async () => {
      assert.ok(uploadedAudio, "Unexpected audio upload");
      return uploadedAudio;
    },
    createIdempotencyKey: () => randomUUID(),
    assertActive: () => {},
    fetch: async (_url, init) => {
      capturedRequestBody = JSON.parse(String(init.body));
      const req = new Request("https://app.example.test/api/ai-studio/videos/workflow-start", {
        method: "POST",
        headers: init.headers,
        body: init.body,
      });
      return handleAIStudioVideoGeneration(req, {
        startBatch: async (batch) => {
          capturedBatch = batch;
          const jobs = batch.inputs.map((input) => ({
            jobId: randomUUID(),
            videoId: input.videoId,
          }));
          return Response.json(
            {
              ok: true,
              jobId: jobs[0].jobId,
              jobs,
              partial: false,
              message: "1 video generation started.",
            },
            { status: 202 },
          );
        },
      });
    },
  });

  const batchResult = await client.generate(draft);
  return { batchResult, capturedBatch, capturedRequestBody };
}

test("E2E Plan A (Seedance 2.5 + Voice): Client -> API -> GCS source frame -> Worker Stage 1 (NB2.1) -> Stage 2 (Seedance + audio_urls)", async () => {
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;

  const draft = {
    kind: "hook",
    workflow: "talking_head",
    instructions: "Stop wasting three hours editing clips when one tool does it in seconds.",
    talkingHeadScript: "Stop wasting three hours editing clips when one tool does it in seconds.",
    talkingHeadScriptReviewed: true,
    talkingHeadAutoReference: {
      referenceId: "talking-mug-story",
      sourceSha256: "1d143078e4496d1d4045f1f2ca8798be8c94bb4d4b07328a442f6633a63dc6a5",
      aspectRatio: "9:16",
      generateAudio: true,
    },
    settings: {
      model: "seedance_2_5",
      duration: 6,
      quantity: 1,
      resolution: "720p",
      aspectRatio: "9:16",
    },
    creator: { name: "influencer-1.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID },
    referenceImages: [
      { name: "influencer-1.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID },
      { name: "influencer-2.jpg", url: PHOTO_2_URL, assetId: PHOTO_2_ID },
    ],
    videoReference: null,
    audioReference: {
      name: "voice-6s.mp3",
      url: "blob:local-voice-6s",
      duration: 6.4,
      file: new File([FAKE_AUDIO_BYTES], "voice-6s.mp3", { type: "audio/mpeg" }),
    },
  };

  assert.equal(getWorkflowGenerationDraftError(draft), null);

  const { batchResult, capturedBatch, capturedRequestBody } = await runClientThroughApi(draft, {
    uploadedImages: { [PHOTO_1_URL]: PHOTO_1_URL, [PHOTO_2_URL]: PHOTO_2_URL },
    uploadedAudio: { url: VOICE_SEEDANCE_URL, assetId: VOICE_SEEDANCE_ID, duration: 6.4 },
  });

  assert.equal(batchResult.jobs.length, 1);
  assert.equal(capturedRequestBody.autoTalkingHeadScene, true);
  assert.equal(capturedRequestBody.referenceId, "talking-mug-story");
  assert.deepEqual(capturedRequestBody.referenceAudioUrls, [VOICE_SEEDANCE_URL]);

  const jobInput = capturedBatch.inputs[0];
  assert.equal(jobInput.workflow, "talking_head");
  assert.equal(jobInput.provider, "reapi");
  assert.equal(jobInput.generationIntent, "talking_head_auto_voice");
  assert.equal(jobInput.talkingHeadAutoScene.referenceId, "talking-mug-story");
  assert.equal(
    jobInput.talkingHeadAutoScene.sourceFrameUrl,
    `${PUBLIC_BASE}/explore/talking-head-auto-source/talking-mug-story/5635670dab16f26f6cc43296cdf9805ab9099a967b705d1690f88b1d03c8d702.png`,
  );
  assert.ok(gcsObjects.has("explore/talking-head-auto-source/talking-mug-story/5635670dab16f26f6cc43296cdf9805ab9099a967b705d1690f88b1d03c8d702.png"));

  // Now run the REAL compiled worker job on that exact API-generated job input!
  const workerHarness = createInMemoryWorkerContext();
  const output = await runGenerateHookVideoJob(
    {
      id: batchResult.jobs[0].jobId,
      user_id: OWNER,
      job_type: "generate_hook_video",
      input_json: jobInput,
    },
    workerHarness.context,
  );

  assert.equal(output.ok, true);
  assert.equal(output.provider, "reapi");
  assert.equal(output.durationSeconds, 6);
  assert.match(output.url, new RegExp(`^${PUBLIC_BASE}/videos/hooks/${OWNER}/ai-studio/${jobInput.videoId}\\.mp4$`));

  // Verify Stage 1 Nano Banana 2.1 2k payload
  assert.equal(reapiImagePosts.length, 1);
  assert.equal(reapiImagePosts[0].body.model, "nano-banana-2.1");
  assert.equal(reapiImagePosts[0].body.resolution, "2k");
  assert.equal(reapiImagePosts[0].body.aspect_ratio, "9:16");
  assert.equal(reapiImagePosts[0].body.image_urls[0], jobInput.talkingHeadAutoScene.sourceFrameUrl);
  assert.equal(reapiImagePosts[0].body.image_urls.length, 3); // source frame + 2 signed photos
  assert.match(reapiImagePosts[0].body.prompt, /TOTAL TEXT, STICKER & LOGO CLEANUP/);

  // Verify Stage 2 Seedance 2.5 + voice audio_urls payload
  assert.equal(reapiVideoPosts.length, 1);
  const stage2 = reapiVideoPosts[0].body;
  assert.equal(stage2.model, "doubao-seedance-2.5-face");
  assert.equal(stage2.omni_reference_task_type, "reference");
  assert.equal(stage2.generate_audio, true);
  assert.equal(stage2.content_filter, false);
  assert.deepEqual(stage2.audio_urls, ["https://signed-voice.example.test/voice-6s.mp3"]);
  assert.equal(
    stage2.image_urls[0],
    `${PUBLIC_BASE}/videos/hooks/${OWNER}/ai-studio/${jobInput.videoId}/talking-head-scene-frame.png`,
  );
  assert.equal(stage2.image_urls.length, 3); // Stage 1 scene frame + 2 signed photos
  assert.match(stage2.prompt, /Audio 1 guides vocal timbre/);
  assert.match(stage2.prompt, /Stop wasting three hours editing clips/);
});

test("E2E Plan A (WAN 3.0 + Voice + Sophia 0.40s Clear Frame): uses verified clear frame override and WAN reference route", async () => {
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;

  const draft = {
    kind: "hook",
    workflow: "talking_head",
    instructions: "Here is the shortcut nobody talks about.",
    talkingHeadScript: "Here is the shortcut nobody talks about.",
    talkingHeadScriptReviewed: true,
    talkingHeadAutoReference: {
      referenceId: "talking-sophia-designsthings",
      sourceSha256: "cb8b08f63bd15c4ef512e83741893dd5ab856e017b27b8b7adb2dbc7aa68bdba",
      aspectRatio: "9:16",
      generateAudio: true,
    },
    settings: {
      model: "wan_3_0",
      duration: 5,
      quantity: 1,
      resolution: "720p",
      aspectRatio: "9:16",
    },
    creator: { name: "influencer-1.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID },
    referenceImages: [{ name: "influencer-1.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID }],
    videoReference: null,
    audioReference: {
      name: "voice-3s.mp3",
      url: "blob:local-voice-3s",
      duration: 3.2,
      file: new File([FAKE_AUDIO_BYTES], "voice-3s.mp3", { type: "audio/mpeg" }),
    },
  };

  assert.equal(getWorkflowGenerationDraftError(draft), null);

  const { batchResult, capturedBatch } = await runClientThroughApi(draft, {
    uploadedImages: { [PHOTO_1_URL]: PHOTO_1_URL },
    uploadedAudio: { url: VOICE_WAN_URL, assetId: VOICE_WAN_ID, duration: 3.2 },
  });

  const jobInput = capturedBatch.inputs[0];
  // Must pin Sophia's verified 0.40s clear frame hash (NOT the occluded frame-0 hash!)
  assert.equal(
    jobInput.talkingHeadAutoScene.frameSha256,
    "3160d2f8f856155b56824b838b27e9e834fac3f603237a399df7093c9685d832",
  );

  const workerHarness = createInMemoryWorkerContext();
  const output = await runGenerateHookVideoJob(
    {
      id: batchResult.jobs[0].jobId,
      user_id: OWNER,
      job_type: "generate_hook_video",
      input_json: jobInput,
    },
    workerHarness.context,
  );

  assert.equal(output.ok, true);
  assert.equal(reapiImagePosts.length, 1);
  assert.equal(reapiVideoPosts.length, 1);
  assert.equal(reapiVideoPosts[0].body.model, "wan3.0-video");
  assert.equal(reapiVideoPosts[0].body.generation_type, "reference");
  assert.equal(reapiVideoPosts[0].body.audio, true);
  assert.deepEqual(reapiVideoPosts[0].body.audio_urls, ["https://signed-voice.example.test/voice-3s.mp3"]);
  assert.equal(reapiVideoPosts[0].body.image_urls.length, 2); // scene frame + 1 photo
});

test("E2E Plan A (Kling 4.0 + 3 Influencer Photos, no voice) AND crash-safe retry skipping Stage 1", async () => {
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;

  const draft = {
    kind: "hook",
    workflow: "talking_head",
    instructions: "Three apps I actually open every single morning.",
    talkingHeadScript: "Three apps I actually open every single morning.",
    talkingHeadScriptReviewed: true,
    talkingHeadAutoReference: {
      referenceId: "talking-websites-explainer",
      sourceSha256: "35cae40f926025ec664d9d0a30efa846f5e48bfdb8ec6970cd9cc95fb9bda2c5",
      aspectRatio: "9:16",
      generateAudio: true,
    },
    settings: {
      model: "kling_4_0",
      duration: 5,
      quantity: 1,
      resolution: "1080p",
      aspectRatio: "9:16",
    },
    creator: { name: "influencer-1.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID },
    referenceImages: [
      { name: "influencer-1.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID },
      { name: "influencer-2.jpg", url: PHOTO_2_URL, assetId: PHOTO_2_ID },
      { name: "influencer-3.webp", url: PHOTO_3_URL, assetId: PHOTO_3_ID },
    ],
    videoReference: null,
    audioReference: null,
  };

  assert.equal(getWorkflowGenerationDraftError(draft), null);

  const { batchResult, capturedBatch } = await runClientThroughApi(draft, {
    uploadedImages: {
      [PHOTO_1_URL]: PHOTO_1_URL,
      [PHOTO_2_URL]: PHOTO_2_URL,
      [PHOTO_3_URL]: PHOTO_3_URL,
    },
    uploadedAudio: null,
  });

  const jobInput = capturedBatch.inputs[0];
  assert.equal(jobInput.model, "kling_4_0");
  assert.equal(jobInput.generationIntent, "talking_head_auto_scene");
  assert.equal(jobInput.referenceImageUrls.length, 3);

  const workerHarness = createInMemoryWorkerContext();
  const output = await runGenerateHookVideoJob(
    {
      id: batchResult.jobs[0].jobId,
      user_id: OWNER,
      job_type: "generate_hook_video",
      input_json: jobInput,
    },
    workerHarness.context,
  );

  assert.equal(output.ok, true);
  assert.equal(reapiImagePosts.length, 1);
  assert.equal(reapiVideoPosts.length, 1);
  assert.equal(reapiVideoPosts[0].body.model, "kling-4-0");
  assert.equal(reapiVideoPosts[0].body.omni_reference_task_type, "reference");
  assert.equal(reapiVideoPosts[0].body.image_urls.length, 4); // scene frame + 3 photos
  assert.equal(reapiVideoPosts[0].body.audio_urls, undefined);

  // Crash-safe retry check: remove final MP4 from GCS (simulating Stage 2 retry
  // after Stage 1 scene frame was already saved), reset primary-reapi op, and re-run.
  gcsObjects.delete(`videos/hooks/${OWNER}/ai-studio/${jobInput.videoId}.mp4`);
  workerHarness.operations.delete(`${batchResult.jobs[0].jobId}:primary-reapi`);
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;

  const retried = await runGenerateHookVideoJob(
    {
      id: batchResult.jobs[0].jobId,
      user_id: OWNER,
      job_type: "generate_hook_video",
      input_json: jobInput,
    },
    workerHarness.context,
  );
  assert.equal(retried.ok, true);
  assert.equal(reapiImagePosts.length, 0, "Stage 1 must NEVER re-run once scene frame is saved in GCS");
  assert.equal(reapiVideoPosts.length, 1, "Stage 2 runs cleanly from the persisted GCS scene frame");
});

test("E2E Plan A (Seedance 2.5 at 20s without voice for long hook): routes cleanly to ReAPI reference mode up to 30s", async () => {
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;

  const longScript = Array.from({ length: 50 }, (_, i) => `word${i}`).join(" ");
  const draft = {
    kind: "hook",
    workflow: "talking_head",
    instructions: longScript,
    talkingHeadScript: longScript,
    talkingHeadScriptReviewed: true,
    talkingHeadAutoReference: {
      referenceId: "talking-emmgr4c3",
      sourceSha256: "ed5d74058f3cb9539b8812a42be3c37b69dd6e28201d4e5ba4016ba89372f0fe",
      aspectRatio: "9:16",
      generateAudio: true,
    },
    settings: {
      model: "seedance_2_5",
      duration: 20,
      quantity: 1,
      resolution: "720p",
      aspectRatio: "9:16",
    },
    creator: { name: "influencer-1.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID },
    referenceImages: [{ name: "influencer-1.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID }],
    videoReference: null,
    audioReference: null,
  };

  assert.equal(getWorkflowGenerationDraftError(draft), null);

  const { batchResult, capturedBatch } = await runClientThroughApi(draft, {
    uploadedImages: { [PHOTO_1_URL]: PHOTO_1_URL },
    uploadedAudio: null,
  });

  const jobInput = capturedBatch.inputs[0];
  assert.equal(jobInput.durationSeconds, 20);

  const workerHarness = createInMemoryWorkerContext();
  const output = await runGenerateHookVideoJob(
    {
      id: batchResult.jobs[0].jobId,
      user_id: OWNER,
      job_type: "generate_hook_video",
      input_json: jobInput,
    },
    workerHarness.context,
  );

  assert.equal(output.ok, true);
  assert.equal(output.durationSeconds, 20);
  assert.equal(reapiImagePosts.length, 1);
  assert.equal(reapiVideoPosts.length, 1);
  assert.equal(reapiVideoPosts[0].body.model, "doubao-seedance-2.5-face");
  assert.equal(reapiVideoPosts[0].body.duration, 20);
  assert.equal(reapiVideoPosts[0].body.omni_reference_task_type, "reference");
  assert.equal(reapiVideoPosts[0].body.size, "9:16");
  assert.equal(reapiVideoPosts[0].body.image_urls.length, 2);
  assert.equal(reapiVideoPosts[0].body.audio_urls, undefined);
});

test("Plan A negative guards and WorkflowSession persistence", () => {
  const baseDraft = {
    kind: "hook",
    workflow: "talking_head",
    instructions: "Short spoken hook.",
    talkingHeadScript: "Short spoken hook.",
    talkingHeadScriptReviewed: true,
    talkingHeadAutoReference: {
      referenceId: "talking-mug-story",
      aspectRatio: "9:16",
      generateAudio: true,
    },
    settings: {
      model: "kling_4_0",
      duration: 5,
      quantity: 1,
      resolution: "720p",
      aspectRatio: "9:16",
    },
    creator: { name: "influencer-1.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID },
    referenceImages: [{ name: "influencer-1.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID }],
    videoReference: null,
    audioReference: null,
  };

  // Missing influencer photo blocked
  assert.match(
    getWorkflowGenerationDraftError({ ...baseDraft, creator: null, referenceImages: [] }) ?? "",
    /influencer photo/i,
  );
  // Kling 4.0 + voice audio blocked cleanly
  assert.match(
    getWorkflowGenerationDraftError({
      ...baseDraft,
      audioReference: {
        name: "voice.mp3",
        url: "blob:voice",
        duration: 6,
        file: new File([FAKE_AUDIO_BYTES], "voice.mp3", { type: "audio/mpeg" }),
      },
    }) ?? "",
    /Seedance 2\.5 or WAN 3\.0/i,
  );
  // Non-MP3/WAV voice file (.m4a) blocked BEFORE uploading to cloud storage
  assert.match(
    getWorkflowGenerationDraftError({
      ...baseDraft,
      settings: { ...baseDraft.settings, model: "seedance_2_5" },
      audioReference: {
        name: "memo.m4a",
        url: "blob:memo",
        duration: 8,
        file: new File([FAKE_AUDIO_BYTES], "memo.m4a", { type: "audio/mp4" }),
      },
    }) ?? "",
    /MP3 or WAV/i,
  );
  // Sound OFF does not trap the user
  assert.equal(
    getWorkflowGenerationDraftError({
      ...baseDraft,
      talkingHeadAutoReference: { ...baseDraft.talkingHeadAutoReference, generateAudio: false },
    }),
    null,
  );

  // WorkflowSession round-trip for talkingHeadAutoReferenceId, talkingHeadAutoSound & talkingHeadDeliveryStyle
  const baseSession = createWorkflowSession(OWNER);
  const parsedAuto = parseWorkflowSession(
    {
      ...baseSession,
      talkingHeadAutoReferenceId: "talking-mug-story",
      talkingHeadAutoSound: false,
      talkingHeadDeliveryStyle: "Warm, intimate confession",
    },
    OWNER,
  );
  assert.equal(parsedAuto.talkingHeadAutoReferenceId, "talking-mug-story");
  assert.equal(parsedAuto.talkingHeadAutoSound, false);
  assert.equal(parsedAuto.talkingHeadDeliveryStyle, "Warm, intimate confession");
  assert.throws(() =>
    parseWorkflowSession({ ...baseSession, talkingHeadAutoReferenceId: "../bad id" }, OWNER),
  );
  assert.throws(() =>
    parseWorkflowSession({ ...baseSession, talkingHeadAutoSound: "yes" }, OWNER),
  );
  assert.throws(() =>
    parseWorkflowSession({ ...baseSession, talkingHeadDeliveryStyle: "a".repeat(241) }, OWNER),
  );

  // Owned My Influencers portraits + Person photos pass reference revalidation; unrelated uploads stay rejected
  assert.equal(
    isOwnedInfluencerReferenceImage({
      collection: "influencer",
      status: "ready",
      sourceType: "generated_image",
      mimeType: "image/png",
      projectId: "ai-characters",
    }),
    true,
  );
  assert.equal(
    isUserReferenceImage({
      collection: "image",
      status: "ready",
      sourceType: "upload",
      mimeType: "image/jpeg",
      projectId: "explore-reference",
    }),
    true,
  );
  assert.equal(
    isOwnedInfluencerReferenceImage({
      collection: "image",
      status: "ready",
      sourceType: "upload",
      mimeType: "image/png",
      projectId: "unrelated-project",
    }),
    false,
  );
});

test("E2E Option A deliveryStyle + card-specific Stage 2 prompt persists on Stage 1 metadata and forwards through worker", async () => {
  reapiImagePosts.length = 0;
  reapiVideoPosts.length = 0;
  const prevOpenAiKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    const draft = {
      kind: "hook",
      workflow: "talking_head",
      instructions: "I stopped cramming once I tried ten-minute daily reviews.",
      talkingHeadScript: "I stopped cramming once I tried ten-minute daily reviews.",
      talkingHeadScriptReviewed: true,
      talkingHeadAutoReference: {
        referenceId: "talking-car-story-full",
        aspectRatio: "9:16",
        generateAudio: true,
        deliveryStyle: "Playful insider tip with upbeat pacing",
      },
      settings: {
        model: "seedance_2_5",
        duration: 6,
        quantity: 1,
        resolution: "720p",
        aspectRatio: "9:16",
      },
      creator: { name: "maya.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID },
      referenceImages: [{ name: "maya.png", url: PHOTO_1_URL, assetId: PHOTO_1_ID }],
      videoReference: null,
      audioReference: null,
    };
    assert.equal(getWorkflowGenerationDraftError(draft), null);

    const { batchResult, capturedBatch } = await runClientThroughApi(draft, {
      uploadedImages: { [PHOTO_1_URL]: PHOTO_1_URL },
      uploadedAudio: null,
    });
    assert.equal(batchResult.jobs.length, 1);

    const jobInput = capturedBatch.inputs[0];
    assert.equal(jobInput.talkingHeadAutoScene.deliveryStyle, "Playful insider tip with upbeat pacing");
    assert.equal(jobInput.talkingHeadAutoScene.script, "I stopped cramming once I tried ten-minute daily reviews.");

    const workerHarness = createInMemoryWorkerContext();
    await runGenerateHookVideoJob(
      {
        id: batchResult.jobs[0].jobId,
        user_id: OWNER,
        job_type: "generate_hook_video",
        input_json: jobInput,
      },
      workerHarness.context,
    );

    assert.equal(reapiVideoPosts.length, 1);
    const stage2Prompt = reapiVideoPosts[0].body.prompt;
    assert.match(stage2Prompt, /Playful insider tip with upbeat pacing/);
    assert.match(stage2Prompt, /Plain iced cup with a straw/i);
    assert.match(stage2Prompt, /hold relaxed eye contact and expression softly if any time remains/i);

    const stage1Op = workerHarness.operations.get(`${batchResult.jobs[0].jobId}:talking-head-scene-frame-reapi`);
    assert.equal(stage1Op.metadata.stage2Prompt, stage2Prompt);
    assert.equal(stage1Op.metadata.stage2PromptSource, "fallback");
  } finally {
    if (prevOpenAiKey !== undefined) process.env.OPENAI_API_KEY = prevOpenAiKey;
  }
});

test("6 <=2-word vocal reaction clips move to Hook Video with defaultSoundOn and leave Talking Head cleanly", async () => {
  const { HOOK_VOCAL_REACTION_ITEMS, MOVED_TALKING_HEAD_TO_HOOK_IDS, getHookVocalReactionVideos, isHookVocalReactionId } =
    await import("./hook-vocal-reaction-references.ts");
  const { REMOVED_TALKING_HEAD_DISCOVERY_IDS, visibleTalkingHeadReferences } = await import("./talking-head-reference.ts");
  const catalog = (await import("./talking-head-reference-catalog.json", { with: { type: "json" } })).default;

  assert.equal(HOOK_VOCAL_REACTION_ITEMS.length, 6);
  const videos = getHookVocalReactionVideos((key) => `https://storage.googleapis.com/ugcsaas-media/${key}`);
  for (const item of videos) {
    assert.equal(isHookVocalReactionId(item.id), true);
    assert.equal(item.defaultSoundOn, true);
    assert.match(item.videoUrl, /^https:\/\/storage\.googleapis\.com\/ugcsaas-media\/explore\/.+\.mp4$/);
    assert.match(item.posterUrl, /^https:\/\/storage\.googleapis\.com\/ugcsaas-media\/explore\/.+\.jpg$/);
  }
  const visible = visibleTalkingHeadReferences(catalog.items);
  assert.equal(visible.length, 13);
  for (const legacyId of MOVED_TALKING_HEAD_TO_HOOK_IDS) {
    assert.equal(visible.some((item) => item.id === legacyId), false, `${legacyId} must not appear in Talking Head`);
    assert.equal(catalog.items.some((item) => item.id === legacyId), true, `${legacyId} must stay recoverable in catalog`);
  }
  for (const removedId of REMOVED_TALKING_HEAD_DISCOVERY_IDS) {
    assert.equal(visible.some((item) => item.id === removedId), false, `${removedId} must stay hidden from Talking Head discovery`);
    assert.equal(catalog.items.some((item) => item.id === removedId), true, `${removedId} must stay recoverable in catalog`);
  }
});
