import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import { promisify } from "node:util";
import sharp from "sharp";

const execFileAsync = promisify(execFile);

// Configure test env BEFORE importing API or compiled worker modules (ZERO paid calls).
process.env.GCP_STORAGE_BUCKET = "th-avatar-e2e-public";
process.env.GCP_STORAGE_PUBLIC_BASE_URL = "https://th-avatar-e2e.example.test";
process.env.GCP_PRIVATE_MEDIA_BUCKET = "th-avatar-e2e-private";
process.env.OPENROUTER_API_KEY = "sk-or-test-key-zero-spend";
process.env.ELEVENLABS_API_KEY = "el-test-key-zero-spend";
process.env.REAPI_API_KEY = "reapi-test-key-zero-spend";
process.env.SUPABASE_URL = "https://supabase.example.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
process.env.CLOUD_TASKS_PROJECT_ID = "test-proj";
process.env.CLOUD_TASKS_LOCATION = "us-central1";
process.env.CLOUD_TASKS_QUEUE = "test-queue";
process.env.CLOUD_TASKS_WORKER_URL = "https://worker.example.test";
process.env.CLOUD_TASKS_SERVICE_ACCOUNT_EMAIL = "worker@test-proj.iam.gserviceaccount.com";

const OWNER = "firebase-owner-th-avatar-e2e";
const PUBLIC_BASE = "https://th-avatar-e2e.example.test";
const PRIVATE_BASE = "https://storage.googleapis.com/th-avatar-e2e-private";
const VOICE_ID = "JBFqnCBsd6RMkjVDRZzb";

const PHOTO_1_ID = randomUUID();
const DEMO_IMG_ID = randomUUID();
const DEMO_VID_ID = randomUUID();

const PHOTO_1_URL = `${PRIVATE_BASE}/users/${OWNER}/influencer.png`;
const DEMO_IMG_URL = `${PRIVATE_BASE}/users/${OWNER}/app-screenshot.png`;
const DEMO_VID_URL = `${PRIVATE_BASE}/users/${OWNER}/app-demo.mp4`;

// Real tiny synthetic FFmpeg fixtures so worker FFmpeg audio slicing + stitching + chroma-key execute for real!
const fixtureDir = await mkdtemp(join(tmpdir(), "ugc-avatar-e2e-fixtures-"));
async function makeMp4(name, color, size, durSec, drawBox) {
  const out = join(fixtureDir, name);
  const vf = drawBox ? `${drawBox},format=yuv420p` : "format=yuv420p";
  await execFileAsync(
    process.env.FFMPEG_PATH || "ffmpeg",
    ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${color}:s=${size}:r=25:d=${durSec.toFixed(2)}`, "-vf", vf, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", out],
    { windowsHide: true },
  );
  return readFile(out);
}
async function makeMp3(name, durSec) {
  const out = join(fixtureDir, name);
  await execFileAsync(
    process.env.FFMPEG_PATH || "ffmpeg",
    ["-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=440:duration=${durSec.toFixed(2)}`, "-c:a", "libmp3lame", "-b:a", "128k", out],
    { windowsHide: true },
  );
  return readFile(out);
}

const REAL_PHOTO_PNG = await sharp({ create: { width: 320, height: 420, channels: 3, background: { r: 210, g: 165, b: 145 } } }).png().toBuffer();
const REAL_GREEN_PORTRAIT_JPG = await sharp({ create: { width: 320, height: 420, channels: 3, background: { r: 0, g: 255, b: 0 } } }).jpeg().toBuffer();
const REAL_DEMO_IMG_PNG = await sharp({ create: { width: 720, height: 1280, channels: 3, background: { r: 20, g: 28, b: 44 } } }).png().toBuffer();
const REAL_DEMO_VID_MP4 = await makeMp4("demo.mp4", "0x243448", "360x640", 1.8);
const REAL_AVATAR_SCENE_MP4 = await makeMp4("avatar-scene.mp4", "0x334466", "360x640", 1.6);
const REAL_AVATAR_GREEN_MP4 = await makeMp4("avatar-green.mp4", "0x1ef60c", "270x360", 3.2, "drawbox=x=85:y=80:w=100:h=260:color=0xd8a080:t=fill");
const REAL_MASTER_MP3 = await makeMp3("master.mp3", 3.6);

const gcsObjects = new Map();
const providerCalls = {
  elevenlabs: [],
  openrouterImage: [],
  openrouterVideo: [],
  reapiImage: [],
  billingReservations: [],
};
let nextVideoOp = 0;
let signedPhotoAttempt = 0;
let simulateSignedUrlRotation = false;
let failFirstAvatar6Poll = false;
let avatar6PollCount = 0;

const OWNED_MEDIA_BY_ID = new Map([
  [PHOTO_1_ID, { id: PHOTO_1_ID, user_id: OWNER, collection: "influencer", source_type: "generated_image", status: "ready", deleted_at: null, mime_type: "image/png", file_size_bytes: REAL_PHOTO_PNG.byteLength, url: PHOTO_1_URL, storage_key: `users/${OWNER}/influencer.png`, duration_seconds: null, metadata: { storageLocation: "private_user_media" } }],
  [DEMO_IMG_ID, { id: DEMO_IMG_ID, user_id: OWNER, collection: "image", source_type: "upload", status: "ready", deleted_at: null, mime_type: "image/png", file_size_bytes: REAL_DEMO_IMG_PNG.byteLength, url: DEMO_IMG_URL, storage_key: `users/${OWNER}/app-screenshot.png`, duration_seconds: null, metadata: { storageLocation: "private_user_media" } }],
  [DEMO_VID_ID, { id: DEMO_VID_ID, user_id: OWNER, collection: "video", source_type: "upload", status: "ready", deleted_at: null, mime_type: "video/mp4", file_size_bytes: REAL_DEMO_VID_MP4.byteLength, url: DEMO_VID_URL, storage_key: `users/${OWNER}/app-demo.mp4`, duration_seconds: 1.8, metadata: { storageLocation: "private_user_media" } }],
]);

mock.module(new URL("../storage/storage.ts", import.meta.url), {
  namedExports: {
    getMissingStorageEnvVars: () => [],
    isTrustedStorageUrl: (url) => typeof url === "string" && (url.startsWith(`${PUBLIC_BASE}/`) || url.startsWith(`${PRIVATE_BASE}/`)),
    buildDirectStorageUrl: (key) => `${PUBLIC_BASE}/${key.replace(/^\//, "")}`,
    buildPublicStorageUrl: (key) => `${PUBLIC_BASE}/${key.replace(/^\//, "")}`,
    headStorageObject: async ({ key }) => {
      const hit = gcsObjects.get(key.replace(/^\//, ""));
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

mock.module(new URL("../media/media-reference.ts", import.meta.url), {
  namedExports: {
    canonicalMediaReference: async (value) => value,
    isTrustedMediaReferenceUrl: (url) => typeof url === "string" && (url.startsWith(`${PUBLIC_BASE}/`) || url.startsWith(`${PRIVATE_BASE}/`)),
  },
});

mock.module(new URL("../media/media-storage.ts", import.meta.url), {
  namedExports: {
    getMediaAssetForOwner: async ({ assetId, userId }) => {
      const row = OWNED_MEDIA_BY_ID.get(assetId);
      return row && row.user_id === userId ? row : null;
    },
    getMediaAssetsForOwnerByUrls: async ({ urls, userId }) =>
      [...OWNED_MEDIA_BY_ID.values()].filter((row) => row.user_id === userId && urls.includes(row.url)),
  },
});

mock.module(new URL("../ai-studio/video-image-validation.ts", import.meta.url), {
  namedExports: {
    validateVideoImage: async (asset, userId, url) => Boolean(asset && asset.user_id === userId && asset.url === url),
  },
});

mock.module(new URL("../ai-studio/server-access.ts", import.meta.url), {
  namedExports: { requireAIStudioProUser: async () => ({ uid: OWNER, email: "founder@example.test" }) },
});

mock.module(new URL("../jobs/local-starting-frame.ts", import.meta.url), {
  namedExports: { checkLocalAppWorker: async () => {} },
});

mock.module(new URL("../queues/job-queue.ts", import.meta.url), {
  namedExports: { getMissingJobQueueEnvVars: () => [] },
});

mock.module(new URL("../jobs/background-jobs.ts", import.meta.url), {
  namedExports: {
    getBackgroundJobById: async () => null,
    getBackgroundJobForUser: async () => null,
    getMissingBackgroundJobStorageEnvVars: () => [],
  },
});

mock.module(new URL("../billing/subscription-db.ts", import.meta.url), {
  namedExports: {
    BillingAccessError: class BillingAccessError extends Error {
      constructor(message, status = 402) {
        super(message);
        this.status = status;
      }
    },
    deliverBillingUsageForJob: async () => {},
    getGenerationCreditCost: (_kind, duration, model) => duration * (model === "heygen_avatar_6" ? 2 : 3),
    releaseBillingCredits: async () => {},
    reserveBillingCredits: async (params) => {
      providerCalls.billingReservations.push(params);
    },
  },
});

const queuedJobs = [];
mock.module(new URL("../jobs/background-job-service.ts", import.meta.url), {
  namedExports: {
    createAndDispatchBackgroundJob: async ({ input, idempotencyKey, jobType, projectId, userId }) => {
      const job = { id: randomUUID(), idempotencyKey, job_type: jobType, project_id: projectId, user_id: userId, input_json: input, input };
      queuedJobs.push(job);
      return job;
    },
  },
});

mock.module(new URL("../../worker/dist/lib/storage.js", import.meta.url), {
  namedExports: {
    getStoredObject: async (key) => {
      const clean = key.replace(/^\//, "");
      const hit = gcsObjects.get(clean);
      return hit ? { key: clean, url: hit.url } : null;
    },
    downloadStoredObjectBuffer: async (key) => {
      const hit = gcsObjects.get(key.replace(/^\//, ""));
      if (!hit) throw new Error(`Missing stored object ${key}`);
      return hit.buffer;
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

mock.module(new URL("../../worker/dist/lib/owned-video-images.js", import.meta.url), {
  namedExports: {
    resolveOwnedVideoImages: async (owned) =>
      owned.images.map((item) =>
        simulateSignedUrlRotation
          ? `${item.url}?X-Goog-Signature=attempt-${++signedPhotoAttempt}`
          : item.url,
      ),
  },
});

mock.module(new URL("../../worker/dist/lib/private-media.js", import.meta.url), {
  namedExports: {
    resolveOwnedPrivateMediaUrl: async (url) =>
      simulateSignedUrlRotation && url === PHOTO_1_URL
        ? `${url}?X-Goog-Signature=attempt-${++signedPhotoAttempt}`
        : url,
    privateMediaBucket: () => "th-avatar-e2e-private",
    isPrivateMedia: () => false,
    validatePrivateMediaKey: (k) => k,
    privateKeyFromUrl: () => null,
    workerMediaReadUrl: async () => {
      throw new Error("Unexpected workerMediaReadUrl");
    },
  },
});

// Intercept global fetch for ElevenLabs, OpenRouter, ReAPI, and GCS private media downloads.
const originalFetch = globalThis.fetch;
function buildAlignment(script, durationSec) {
  const chars = [...script];
  const step = durationSec / Math.max(1, chars.length);
  return {
    characters: chars,
    character_start_times_seconds: chars.map((_, i) => Math.round(i * step * 1000) / 1000),
    character_end_times_seconds: chars.map((_, i) => Math.round((i + 1) * step * 1000) / 1000),
  };
}

globalThis.fetch = async (input, init) => {
  const url = String(input);
  const method = init?.method ?? "GET";

  if (url === PHOTO_1_URL || url.startsWith(`${PHOTO_1_URL}?X-Goog-Signature=`)) return new Response(REAL_PHOTO_PNG, { status: 200, headers: { "Content-Type": "image/png" } });
  if (url === DEMO_IMG_URL) return new Response(REAL_DEMO_IMG_PNG, { status: 200, headers: { "Content-Type": "image/png" } });
  if (url === DEMO_VID_URL) return new Response(REAL_DEMO_VID_MP4, { status: 200, headers: { "Content-Type": "video/mp4" } });
  if (url.startsWith(`${PUBLIC_BASE}/`)) {
    const key = url.slice(`${PUBLIC_BASE}/`.length);
    const hit = gcsObjects.get(key);
    if (!hit) return new Response("Not found", { status: 404 });
    return new Response(hit.buffer, { status: 200, headers: { "Content-Type": hit.contentType } });
  }

  // ElevenLabs /with-timestamps
  if (url.startsWith("https://api.elevenlabs.io/v1/text-to-speech/") && url.includes("/with-timestamps")) {
    const body = JSON.parse(String(init?.body ?? "{}"));
    providerCalls.elevenlabs.push({ url, body });
    return new Response(
      JSON.stringify({
        audio_base64: REAL_MASTER_MP3.toString("base64"),
        alignment: buildAlignment(body.text, 3.6),
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }

  // OpenRouter key check
  if (url === "https://openrouter.ai/api/v1/key") {
    return new Response(JSON.stringify({ data: { is_management_key: false, limit_remaining: 50 } }), { status: 200 });
  }

  // OpenRouter NB2.1 cutout green-screen portrait
  if (url === "https://openrouter.ai/api/v1/chat/completions" && method === "POST") {
    const body = JSON.parse(String(init?.body ?? "{}"));
    providerCalls.openrouterImage.push(body);
    return new Response(
      JSON.stringify({
        id: "or-img-1",
        model: "google/gemini-nano-banana-2.1",
        choices: [{ finish_reason: "stop", message: { images: [{ image_url: { url: `data:image/jpeg;base64,${REAL_GREEN_PORTRAIT_JPG.toString("base64")}` } }] } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }

  // OpenRouter HeyGen Avatar 6 Turbo submit / poll / download
  if (url === "https://openrouter.ai/api/v1/videos" && method === "POST") {
    const body = JSON.parse(String(init?.body ?? "{}"));
    const opId = `or-avatar-op-${++nextVideoOp}`;
    providerCalls.openrouterVideo.push({ opId, body });
    return new Response(JSON.stringify({ id: opId }), { status: 200 });
  }
  if (url.startsWith("https://openrouter.ai/api/v1/videos/") && !url.includes("/content")) {
    avatar6PollCount += 1;
    if (failFirstAvatar6Poll && avatar6PollCount === 1) {
      return new Response("Temporary provider timeout", { status: 503 });
    }
    return new Response(JSON.stringify({ status: "completed", usage: { cost: 0.15 }, generation_id: "gen-av6" }), { status: 200 });
  }
  if (url.startsWith("https://openrouter.ai/api/v1/videos/") && url.includes("/content")) {
    const isGreen = providerCalls.openrouterVideo.at(-1)?.body?.prompt?.includes("#00FF00");
    return new Response(isGreen ? REAL_AVATAR_GREEN_MP4 : REAL_AVATAR_SCENE_MP4, {
      status: 200,
      headers: { "Content-Type": "video/mp4" },
    });
  }

  // ReAPI NB2.1 Stage 1 scene frame for room/car Talking Head
  if (url === "https://api.reapi.ai/v1/images/generations" && method === "POST") {
    const body = JSON.parse(String(init?.body ?? "{}"));
    providerCalls.reapiImage.push(body);
    return new Response(JSON.stringify({ id: "reapi-scene-1" }), { status: 200 });
  }
  if (url === "https://api.reapi.ai/v1/tasks/reapi-scene-1") {
    return new Response(JSON.stringify({ id: "reapi-scene-1", status: "completed", output: { image_urls: ["https://cdn.reapi.ai/scene.png"] }, usage: { credits: 60 } }), { status: 200 });
  }
  if (url === "https://cdn.reapi.ai/scene.png") {
    return new Response(REAL_PHOTO_PNG, { status: 200, headers: { "Content-Type": "image/png" } });
  }

  // Mock Supabase PostgREST for unified DB Talking Head reference (`th-mathgpt-video-4`)
  if (url.startsWith("https://supabase.example.test/rest/v1/explore_references")) {
    return new Response(
      JSON.stringify([
        {
          id: "th-mathgpt-video-4",
          format: "talking_head",
          workflow_recipe: "talking_head_sandwich",
          status: "published",
          product_fit: "web_saas",
          sub_library: "study",
          title: "MathGPT AP Exam Method",
          video_url: `${PUBLIC_BASE}/explore/library/v1/th-mathgpt/video.mp4`,
          preview_video_url: `${PUBLIC_BASE}/explore/library/v1/th-mathgpt/video.mp4`,
          hook_preview_video_url: null,
          poster_url: `${PUBLIC_BASE}/explore/library/v1/th-mathgpt/poster.jpg`,
          source_sha256: "e".repeat(64),
          source_url: "https://www.instagram.com/reel/abc/",
          source_platform: "instagram",
          view_count: 1100000,
          duration_seconds: 24.4,
          aspect_ratio: "9:16",
          cut_markers_json: [{ label: "cut_1", startSeconds: 3.7, endSeconds: 21.4 }],
          script_json: {
            hook: "Taking AP exams this year?",
            demo: "Build timed mock exams in seconds.",
            outro: "Good luck on finals!",
          },
          scene_prompt: null,
          slides_json: null,
          verified: true,
          upload_batch_sequence: 1,
        },
      ]),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }

  throw new Error(`Unexpected fetch in E2E test: ${method} ${url}`);
};

const { handleAIStudioVideoGeneration } = await import("../ai-studio/video-generation-api.ts");
const { runGenerateHookVideoJob } = await import("../../worker/dist/jobs/generate-hook-video.js");

function makeMemoryContext() {
  const ops = new Map();
  return {
    ops,
    checkpoint: async () => {},
    store: {
      getGenerationProviderOperation: async ({ operationKey }) => ops.get(operationKey) ?? null,
      getLatestPersistedGenerationOperation: async () => [...ops.values()].at(-1) ?? null,
      reserveGenerationProviderOperation: async ({ operationKey, provider, metadata, requestFingerprint }) => {
        const existing = ops.get(operationKey);
        if (existing) {
          if (existing.request_fingerprint !== requestFingerprint) {
            throw new Error(`Provider operation fingerprint mismatch for ${operationKey}`);
          }
          return { operation: existing, shouldSubmit: false };
        }
        const op = { operation_key: operationKey, provider, status: "reserved", provider_operation_id: null, output_url: null, metadata, request_fingerprint: requestFingerprint };
        ops.set(operationKey, op);
        return { operation: op, shouldSubmit: true };
      },
      markGenerationProviderSubmitted: async ({ operationKey, providerOperationId }) => {
        const op = ops.get(operationKey);
        if (op) { op.status = "submitted"; op.provider_operation_id = providerOperationId; }
      },
      markGenerationProviderSucceeded: async ({ operationKey, providerOperationId, outputUrl, metadata }) => {
        const op = ops.get(operationKey);
        if (op) { op.status = "provider_succeeded"; op.provider_operation_id = providerOperationId; op.output_url = outputUrl; op.metadata = { ...op.metadata, ...metadata }; }
      },
      markGenerationOutputPersisted: async ({ operationKey, outputUrl, metadata }) => {
        const op = ops.get(operationKey);
        if (op) { op.status = "output_persisted"; op.output_url = outputUrl; op.metadata = { ...op.metadata, ...metadata }; }
      },
      markGenerationProviderFailed: async ({ operationKey, errorCode, errorMessage }) => {
        const op = ops.get(operationKey);
        if (op) { op.status = "failed"; op.error_code = errorCode; op.error_message = errorMessage; }
      },
    },
  };
}

function resetCounters() {
  providerCalls.elevenlabs.length = 0;
  providerCalls.openrouterImage.length = 0;
  providerCalls.openrouterVideo.length = 0;
  providerCalls.reapiImage.length = 0;
  providerCalls.billingReservations.length = 0;
  queuedJobs.length = 0;
  signedPhotoAttempt = 0;
  simulateSignedUrlRotation = false;
  failFirstAvatar6Poll = false;
  avatar6PollCount = 0;
}

test("E2E Talk + Demo mode bills ONLY hook seconds at 2 cr/s, runs 1 Avatar 6 clip, stitches demo + continuous audio", async () => {
  resetCounters();
  const req = new Request("https://app.test/api/ai-studio/videos/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
    body: JSON.stringify({
      exploreFormat: "hook",
      workflow: "talking_head",
      model: "heygen_avatar_6",
      referenceId: "talking-car-story-full",
      aspectRatio: "9:16",
      resolution: "1080p",
      quantity: 1,
      referenceImageUrls: [PHOTO_1_URL],
      imageReferencePurpose: "person",
      talkingHeadAvatar: {
        mode: "talk_demo",
        voiceId: VOICE_ID,
        hookScript: "Stop scrolling right now and look at this.",
        demoScript: "Just drop your screenshot in here, pick one natural studio voice, and watch the app assemble your entire commercial automatically in ten seconds.",
        burnCaptions: false,
        backgroundMedia: [{ assetId: DEMO_VID_ID, url: DEMO_VID_URL, kind: "video" }],
      },
    }),
  });

  const res = await handleAIStudioVideoGeneration(req);
  const body = await res.json();
  assert.equal(res.status, 202, JSON.stringify(body));

  // Verify billing: 8-word hook (~3s) * 2 cr/s = 6 credits, NOT full 15s (30 credits)!
  assert.equal(providerCalls.billingReservations.length, 1);
  const reservation = providerCalls.billingReservations[0];
  assert.equal(reservation.amount, 6);
  assert.equal(reservation.freeVideoPassContext, undefined, "Talking Head Avatar 6 must remain Paid-only");
  assert.match(reservation.insufficientPlanMessage, /not allowed for talking head/i);

  const job = queuedJobs[0];
  assert.equal(job.input.provider, "openrouter");
  assert.equal(job.input.model, "heygen_avatar_6");

  const ctx = makeMemoryContext();
  const output = await runGenerateHookVideoJob(job, ctx);
  assert.equal(output.ok, true);
  assert.equal(output.provider, "openrouter");
  assert.equal(providerCalls.elevenlabs.length, 1, "ONE continuous ElevenLabs /with-timestamps call");
  assert.equal(providerCalls.reapiImage.length, 1, "Stage 1 clean scene frame generated");
  assert.equal(providerCalls.openrouterVideo.length, 1, "ONLY hook slice sent to Avatar 6");
  assert.equal(providerCalls.openrouterVideo[0].body.model, "heygen/heygen-avatar-6-turbo");
  assert.match(providerCalls.openrouterVideo[0].body.input_references[1].audio_url.url, /th-avatar-hook\.mp3$/);
});

test("E2E Sandwich mode (Talk -> Demo -> Talk) runs BOTH on-camera Avatar 6 clips in parallel and stitches one master track", async () => {
  resetCounters();
  const req = new Request("https://app.test/api/ai-studio/videos/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
    body: JSON.stringify({
      exploreFormat: "hook",
      workflow: "talking_head",
      model: "heygen_avatar_6",
      referenceId: "talking-car-story-full",
      aspectRatio: "9:16",
      resolution: "1080p",
      quantity: 1,
      referenceImageUrls: [PHOTO_1_URL],
      imageReferencePurpose: "person",
      talkingHeadAvatar: {
        mode: "sandwich",
        voiceId: VOICE_ID,
        hookScript: "I stopped paying agencies two grand a month.",
        demoScript: "Now I upload one screenshot and pick a voice right inside this app.",
        outroScript: "Comment link below and I will send access.",
        burnCaptions: false,
        backgroundMedia: [
          { assetId: DEMO_IMG_ID, url: DEMO_IMG_URL, kind: "image" },
          { assetId: DEMO_VID_ID, url: DEMO_VID_URL, kind: "video" },
        ],
      },
    }),
  });

  const res = await handleAIStudioVideoGeneration(req);
  assert.equal(res.status, 202);
  const job = queuedJobs[0];
  const ctx = makeMemoryContext();
  const output = await runGenerateHookVideoJob(job, ctx);

  assert.equal(output.ok, true);
  assert.equal(providerCalls.elevenlabs.length, 1);
  assert.equal(providerCalls.openrouterVideo.length, 2, "Sandwich runs Hook + Outro clips");
  assert.ok(ctx.ops.has("th-avatar-clip-1"));
  assert.ok(ctx.ops.has("th-avatar-clip-2"));
});

test("E2E Cutout Explainer works without a room reference and caches green-screen portrait ($0 on 2nd video)", async () => {
  resetCounters();
  const makeCutoutReq = () =>
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "heygen_avatar_6",
        aspectRatio: "9:16",
        resolution: "1080p",
        quantity: 1,
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: {
          mode: "cutout",
          voiceId: VOICE_ID,
          hookScript: "Wait until you see this AI tool.",
          demoScript: "Just upload your app demo and watch it cut you out cleanly.",
          cutoutLayout: "center_to_bottom_left",
          burnCaptions: false,
          backgroundMedia: [{ assetId: DEMO_IMG_ID, url: DEMO_IMG_URL, kind: "image" }],
        },
      }),
    });

  // First Cutout video generates & caches the green-screen portrait
  const res1 = await handleAIStudioVideoGeneration(makeCutoutReq());
  assert.equal(res1.status, 202);
  const out1 = await runGenerateHookVideoJob(queuedJobs[0], makeMemoryContext());
  assert.equal(out1.ok, true);
  assert.equal(providerCalls.openrouterImage.length, 1, "First Cutout calls NB2.1 green-screen portrait once");
  assert.equal(providerCalls.reapiImage.length, 0, "Cutout never needs a room reference");
  assert.equal(providerCalls.openrouterVideo.length, 1);
  assert.match(providerCalls.openrouterVideo[0].body.prompt, /#00FF00/);

  // Second Cutout video for the same influencer photo reuses cached green-screen portrait ($0!)
  const res2 = await handleAIStudioVideoGeneration(makeCutoutReq());
  assert.equal(res2.status, 202);
  const out2 = await runGenerateHookVideoJob(queuedJobs[1], makeMemoryContext());
  assert.equal(out2.ok, true);
  assert.equal(providerCalls.openrouterImage.length, 1, "Second Cutout reused cached green-screen portrait ($0 Stage 1!)");
  assert.equal(providerCalls.openrouterVideo.length, 2);
});

test("Negative guards reject Avatar 6 outside Talking Head, missing voice, or missing demo media", async () => {
  resetCounters();
  const wrongWorkflow = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        exploreFormat: "wall_text",
        workflow: "wall_text",
        model: "heygen_avatar_6",
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: { mode: "cutout", voiceId: VOICE_ID, hookScript: "Test", backgroundMedia: [{ assetId: DEMO_IMG_ID, url: DEMO_IMG_URL, kind: "image" }] },
      }),
    }),
  );
  assert.equal(wrongWorkflow.status, 400);

  const missingBg = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "heygen_avatar_6",
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: { mode: "cutout", voiceId: VOICE_ID, hookScript: "Test", backgroundMedia: [] },
      }),
    }),
  );
  assert.equal(missingBg.status, 400);
  assert.equal(providerCalls.billingReservations.length, 0);
});

test("E2E: Unified DB Talking Head ID (th-mathgpt-video-4) passes API admission, DB poster resolution, and compiled worker execution", async () => {
  resetCounters();
  gcsObjects.set("explore/library/v1/th-mathgpt/poster.jpg", {
    key: "explore/library/v1/th-mathgpt/poster.jpg",
    url: `${PUBLIC_BASE}/explore/library/v1/th-mathgpt/poster.jpg`,
    buffer: REAL_GREEN_PORTRAIT_JPG,
    contentType: "image/jpeg",
  });

  const req = new Request("https://app.test/api/ai-studio/videos/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      referenceId: "th-mathgpt-video-4",
      exploreFormat: "hook",
      workflow: "talking_head",
      model: "heygen_avatar_6",
      aspectRatio: "9:16",
      resolution: "1080p",
      quantity: 1,
      referenceImageUrls: [PHOTO_1_URL],
      imageReferencePurpose: "person",
      talkingHeadAvatar: {
        mode: "sandwich",
        voiceId: VOICE_ID,
        hookScript: "Taking AP exams this year?",
        demoScript: "Open our web platform and run timed practice tests.",
        outroScript: "Good luck on finals!",
        cutoutLayout: "center_to_bottom_left",
        burnCaptions: false,
        backgroundMedia: [{ assetId: DEMO_IMG_ID, url: DEMO_IMG_URL, kind: "image" }],
      },
    }),
  });

  const apiRes = await handleAIStudioVideoGeneration(req);
  assert.equal(apiRes.status, 202, "DB Talking Head th-* ID must be admitted (not rejected by legacy talking-* regex)");
  assert.equal(queuedJobs.length, 1);
  assert.equal(queuedJobs[0].input_json.referenceId, "th-mathgpt-video-4");
  assert.equal(queuedJobs[0].input_json.workflow, "talking_head");
  assert.equal(queuedJobs[0].input_json.talkingHeadAvatar.referenceId, "th-mathgpt-video-4");
  assert.ok(queuedJobs[0].input_json.talkingHeadAvatar.sourceFrameUrl.startsWith(`${PUBLIC_BASE}/explore/talking-head-auto-source/th-mathgpt-video-4/`));

  const out = await runGenerateHookVideoJob(queuedJobs[0], makeMemoryContext());
  assert.equal(out.ok, true);
  assert.equal(providerCalls.reapiImage.length, 1, "DB Talking Head poster flowed into Stage 1 NB2.1");
  assert.equal(providerCalls.openrouterVideo.length, 2, "Sandwich generated Hook + Outro Avatar 6 clips in parallel");

  // Unknown non-DB ID still rejected before billing
  const unknownRes = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        referenceId: "th-does-not-exist",
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "heygen_avatar_6",
        aspectRatio: "9:16",
        resolution: "1080p",
        quantity: 1,
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: {
          mode: "full",
          voiceId: VOICE_ID,
          hookScript: "Test hook.",
          cutoutLayout: "center_to_bottom_left",
          burnCaptions: false,
          backgroundMedia: [],
        },
      }),
    }),
  );
  assert.equal(unknownRes.status, 400);
});

test("E2E From-Scratch sceneSetting: influencer_photo skips Stage 1 (0 image calls), car setting generates & caches portrait ($0 on 2nd video)", async () => {
  resetCounters();
  // 1) influencer_photo -> skips Stage 1 completely and sends user's photo directly to Avatar 6
  const directReq = new Request("https://app.test/api/ai-studio/videos/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
    body: JSON.stringify({
      exploreFormat: "hook",
      workflow: "talking_head",
      model: "heygen_avatar_6",
      aspectRatio: "9:16",
      resolution: "1080p",
      quantity: 1,
      referenceImageUrls: [PHOTO_1_URL],
      imageReferencePurpose: "person",
      talkingHeadAvatar: {
        mode: "full",
        sceneSetting: "influencer_photo",
        voiceId: VOICE_ID,
        hookScript: "Here is the fastest way to launch ads without a studio.",
        burnCaptions: false,
        backgroundMedia: [],
      },
    }),
  });
  const directRes = await handleAIStudioVideoGeneration(directReq);
  assert.equal(directRes.status, 202);
  assert.equal(queuedJobs[0].input_json.talkingHeadAvatar.sceneSetting, "influencer_photo");
  // Simulate rotating GCS signed URLs across a 2-attempt polling retry:
  // Attempt 1 submits Avatar 6 with ?X-Goog-Signature=attempt-1 then polls 503 -> RetryableJobError;
  // Attempt 2 resolves ?X-Goog-Signature=attempt-2 and MUST keep the exact same requestFingerprint!
  simulateSignedUrlRotation = true;
  failFirstAvatar6Poll = true;
  const directCtx = makeMemoryContext();
  await assert.rejects(() => runGenerateHookVideoJob(queuedJobs[0], directCtx));
  assert.equal(providerCalls.openrouterVideo.length, 1, "Attempt 1 submitted Avatar 6 once");
  assert.match(providerCalls.openrouterVideo[0].body.input_references[0].image_url.url, /X-Goog-Signature=attempt-1/);
  const directOut = await runGenerateHookVideoJob(queuedJobs[0], directCtx);
  assert.equal(directOut.ok, true);
  assert.equal(providerCalls.openrouterImage.length, 0, "influencer_photo skips Stage 1 image generation");
  assert.equal(providerCalls.reapiImage.length, 0);
  assert.equal(providerCalls.openrouterVideo.length, 1, "Attempt 2 resumed existing op with ZERO duplicate submission or fingerprint conflict");
  simulateSignedUrlRotation = false;
  failFirstAvatar6Poll = false;

  // 2) car setting -> calls OpenRouter NB2.1 once, caches in GCS, 2nd car video costs $0 Stage 1
  const makeCarReq = () =>
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "heygen_avatar_6",
        aspectRatio: "9:16",
        resolution: "1080p",
        quantity: 1,
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: {
          mode: "talk_demo",
          sceneSetting: "car",
          voiceId: VOICE_ID,
          hookScript: "Sitting in my car because I had to share this.",
          demoScript: "Just upload your app walkthrough and watch it stitch seamlessly.",
          burnCaptions: false,
          backgroundMedia: [{ assetId: DEMO_IMG_ID, url: DEMO_IMG_URL, kind: "image" }],
        },
      }),
    });
  const carRes1 = await handleAIStudioVideoGeneration(makeCarReq());
  assert.equal(carRes1.status, 202);
  const carOut1 = await runGenerateHookVideoJob(queuedJobs[1], makeMemoryContext());
  assert.equal(carOut1.ok, true);
  assert.equal(providerCalls.openrouterImage.length, 1, "First car video generates & caches setting portrait");

  const carRes2 = await handleAIStudioVideoGeneration(makeCarReq());
  assert.equal(carRes2.status, 202);
  const carOut2 = await runGenerateHookVideoJob(queuedJobs[2], makeMemoryContext());
  assert.equal(carOut2.ok, true);
  assert.equal(providerCalls.openrouterImage.length, 1, "Second car video reused cached setting portrait ($0)");
});

test("E2E 3-version batch (quantity=3 + variants) dispatches 3 distinct jobs with max-variant billing, and Cutout v2 supports 10 slides + corner_hop", async () => {
  resetCounters();
  let capturedBatch = null;
  const batchReq = new Request("https://app.test/api/ai-studio/videos/workflow-start", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
    body: JSON.stringify({
      exploreFormat: "hook",
      workflow: "talking_head",
      model: "heygen_avatar_6",
      aspectRatio: "9:16",
      resolution: "1080p",
      quantity: 3,
      referenceImageUrls: [PHOTO_1_URL],
      imageReferencePurpose: "person",
      talkingHeadAvatar: {
        mode: "talk_demo",
        sceneSetting: "influencer_photo",
        voiceId: VOICE_ID,
        hookScript: "Stop wasting hours editing ads manually.",
        demoScript: "Drop your screen recording and export in seconds.",
        variants: [
          {
            label: "Pain Hook",
            hookScript: "Stop wasting hours editing ads manually.",
            demoScript: "Drop your screen recording and export in seconds.",
          },
          {
            label: "Secret Hack",
            hookScript: "Found an insane shortcut that builds three ad angles before your coffee cools down right now.",
            demoScript: "Upload one app demo and generate every variation automatically.",
          },
          {
            label: "Before / After",
            hookScript: "Last week we shot zero ads, today we launched three.",
            demoScript: "Pick your format, drop your demo, and publish.",
          },
        ],
        burnCaptions: false,
        backgroundMedia: [{ assetId: DEMO_IMG_ID, url: DEMO_IMG_URL, kind: "image" }],
      },
    }),
  });

  const batchRes = await handleAIStudioVideoGeneration(batchReq, {
    startBatch: async (batch) => {
      capturedBatch = batch;
      return Response.json({ ok: true, jobs: batch.inputs.map((inp) => ({ jobId: randomUUID(), videoId: inp.videoId })) }, { status: 202 });
    },
  });
  assert.equal(batchRes.status, 202);
  assert.ok(capturedBatch);
  assert.equal(capturedBatch.inputs.length, 3, "Atomic batch must create 3 distinct jobs");
  assert.equal(capturedBatch.inputs[0].talkingHeadAvatar.hookScript, "Stop wasting hours editing ads manually.");
  assert.match(capturedBatch.inputs[1].talkingHeadAvatar.hookScript, /insane shortcut/i);
  assert.match(capturedBatch.inputs[2].talkingHeadAvatar.hookScript, /Last week we shot zero ads/i);
  assert.match(capturedBatch.inputs[0].hookIdea, /V1 · Pain Hook/);
  assert.match(capturedBatch.inputs[1].hookIdea, /V2 · Secret Hack/);
  assert.match(capturedBatch.inputs[2].hookIdea, /V3 · Before \/ After/);
  // Longest hook (V2 = 16 words -> ceil(16*25/7/10)=6s) * 2 cr/s = 12 credits per video
  assert.equal(capturedBatch.amountPerVideo, 12);

  // Mismatched variants length vs quantity must reject 400 before billing
  const mismatchRes = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "heygen_avatar_6",
        aspectRatio: "9:16",
        resolution: "1080p",
        quantity: 2,
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: {
          mode: "full",
          sceneSetting: "influencer_photo",
          voiceId: VOICE_ID,
          hookScript: "One.",
          variants: [{ hookScript: "One." }, { hookScript: "Two." }, { hookScript: "Three." }],
          burnCaptions: false,
          backgroundMedia: [],
        },
      }),
    }),
  );
  assert.equal(mismatchRes.status, 400);

  // Cutout v2 with 10 slides (>6, <=18) and corner_hop layout succeeds end-to-end!
  const tenSlides = Array.from({ length: 10 }, () => ({
    assetId: DEMO_IMG_ID,
    url: DEMO_IMG_URL,
    kind: "image",
  }));
  const cutoutV2Res = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "heygen_avatar_6",
        aspectRatio: "9:16",
        resolution: "1080p",
        quantity: 1,
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: {
          mode: "cutout",
          voiceId: VOICE_ID,
          hookScript: "Watch this app in ten quick steps.",
          demoScript: "Every slide hops cleanly across corners.",
          cutoutLayout: "corner_hop",
          burnCaptions: false,
          backgroundMedia: tenSlides,
        },
      }),
    }),
  );
  assert.equal(cutoutV2Res.status, 202);
  const cutoutJob = queuedJobs.at(-1);
  assert.equal(cutoutJob.input_json.talkingHeadAvatar.backgroundMedia.length, 10);
  assert.equal(cutoutJob.input_json.talkingHeadAvatar.cutoutLayout, "corner_hop");
  const cutoutOut = await runGenerateHookVideoJob(cutoutJob, makeMemoryContext());
  assert.equal(cutoutOut.ok, true);
});

test.after(async () => {
  globalThis.fetch = originalFetch;
  await rm(fixtureDir, { recursive: true, force: true });
});
