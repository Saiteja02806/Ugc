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
process.env.HEYGEN_API_KEY = "hg-test-key-zero-spend";
process.env.ELEVENLABS_API_KEY = "el-test-key-zero-spend";
process.env.REAPI_API_KEY = "reapi-test-key-zero-spend";
process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE = "true";
process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN = "true";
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
const VOICE_REF_ID = randomUUID();

const PHOTO_1_URL = `${PRIVATE_BASE}/users/${OWNER}/influencer.png`;
const DEMO_IMG_URL = `${PRIVATE_BASE}/users/${OWNER}/app-screenshot.png`;
const DEMO_VID_URL = `${PRIVATE_BASE}/users/${OWNER}/app-demo.mp4`;
const VOICE_REF_URL = `${PRIVATE_BASE}/users/${OWNER}/voice-ref.mp3`;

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
async function makeMp4WithAudio(name, color, size, durSec, freqHz = 440) {
  const out = join(fixtureDir, name);
  await execFileAsync(
    process.env.FFMPEG_PATH || "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      `color=c=${color}:s=${size}:r=25:d=${durSec.toFixed(2)}`,
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=${freqHz}:duration=${durSec.toFixed(2)}`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "ultrafast",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      out,
    ],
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
const REAL_DEMO_VID_MP4 = await makeMp4WithAudio("demo.mp4", "0x243448", "360x640", 1.8, 660);
const REAL_AVATAR_SCENE_MP4 = await makeMp4("avatar-scene.mp4", "0x334466", "360x640", 1.6);
const REAL_REAPI_TALKING_MP4 = await makeMp4WithAudio("reapi-talking.mp4", "0x553366", "360x640", 1.5, 440);
const REAL_AIRLEARN_SOURCE_MP4 = await makeMp4WithAudio("airlearn-source.mp4", "0x443322", "360x640", 8.77, 520);
const REAL_MC_OUTPUT_MP4 = await makeMp4WithAudio("mc-output.mp4", "0x335544", "360x640", 3.1, 520);
const REAL_AVATAR_GREEN_MP4 = await makeMp4("avatar-green.mp4", "0x1ef60c", "270x360", 3.2, "drawbox=x=85:y=80:w=100:h=260:color=0xd8a080:t=fill");
const REAL_MASTER_MP3 = await makeMp3("master.mp3", 3.6);
const REAL_VOICE_REF_MP3 = await makeMp3("voice-ref.mp3", 6.0);

const gcsObjects = new Map();
const providerCalls = {
  elevenlabs: [],
  heygenVideo: [],
  openrouterImage: [],
  openrouterVideo: [],
  reapiImage: [],
  reapiVideo: [],
  reapiMotionControl: [],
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
  [VOICE_REF_ID, { id: VOICE_REF_ID, user_id: OWNER, collection: "audio", source_type: "upload", status: "ready", deleted_at: null, mime_type: "audio/mpeg", file_size_bytes: REAL_VOICE_REF_MP3.byteLength, url: VOICE_REF_URL, storage_key: `users/${OWNER}/voice-ref.mp3`, duration_seconds: 6.0, metadata: { storageLocation: "private_user_media" } }],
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
    getGenerationCreditCost: (_kind, duration, model) =>
      duration * (model === "kling_motion_control" ? 1 : model === "heygen_avatar_6" ? 2 : 3),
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
  if (url === VOICE_REF_URL) return new Response(REAL_VOICE_REF_MP3, { status: 200, headers: { "Content-Type": "audio/mpeg" } });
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

  // Direct HeyGen v3 Avatar 6 Turbo submit / poll / CDN download (no x-api-key on CDN!)
  if (url === "https://api.heygen.com/v3/models/avatars" && method === "POST") {
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("x-api-key"), process.env.HEYGEN_API_KEY);
    const body = JSON.parse(String(init?.body ?? "{}"));
    const opId = `hg-avatar-op-${++nextVideoOp}`;
    providerCalls.heygenVideo.push({ opId, body });
    return new Response(JSON.stringify({ data: { video_id: opId, status: "pending" } }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (url.startsWith("https://api.heygen.com/v3/models/videos/")) {
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("x-api-key"), process.env.HEYGEN_API_KEY);
    const opId = decodeURIComponent(url.slice("https://api.heygen.com/v3/models/videos/".length));
    avatar6PollCount += 1;
    if (failFirstAvatar6Poll && avatar6PollCount === 1) {
      return new Response("Temporary provider timeout", { status: 503 });
    }
    return new Response(
      JSON.stringify({
        data: {
          video_id: opId,
          status: "completed",
          video_url: `https://files.heygen.ai/v3/videos/${opId}.mp4`,
          duration: 3.6,
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (url.startsWith("https://files.heygen.ai/v3/videos/")) {
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("x-api-key"), null, "CDN video download must never send x-api-key");
    const opId = url.slice("https://files.heygen.ai/v3/videos/".length).replace(/\.mp4$/, "");
    const call = providerCalls.heygenVideo.find((item) => item.opId === opId) ?? providerCalls.heygenVideo.at(-1);
    const isGreen = call?.body?.motion_prompt?.includes("#00FF00");
    return new Response(isGreen ? REAL_AVATAR_GREEN_MP4 : REAL_AVATAR_SCENE_MP4, {
      status: 200,
      headers: { "Content-Type": "video/mp4" },
    });
  }

  // OpenRouter HeyGen Avatar 6 Turbo submit / poll / download (legacy recovery path)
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

  // ReAPI Kling v2.6 Motion Control (`api.reapi.ai/v1/videos/generations`) for Original sound mode
  if (url === "https://api.reapi.ai/v1/videos/generations" && method === "POST") {
    const body = JSON.parse(String(init?.body ?? "{}"));
    const opId = `reapi-mc-op-${++nextVideoOp}`;
    providerCalls.reapiMotionControl.push({ opId, body });
    return new Response(JSON.stringify({ id: opId }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url.startsWith("https://api.reapi.ai/v1/tasks/reapi-mc-op-")) {
    const opId = decodeURIComponent(url.slice("https://api.reapi.ai/v1/tasks/".length));
    return new Response(
      JSON.stringify({
        id: opId,
        status: "completed",
        output: { video_urls: [`https://cdn.reapi.ai/${opId}.mp4`] },
        usage: { credits: 40 },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (url.startsWith("https://cdn.reapi.ai/reapi-mc-op-")) {
    return new Response(REAL_MC_OUTPUT_MP4, { status: 200, headers: { "Content-Type": "video/mp4" } });
  }

  // ReAPI video (Seedance 2.5 / WAN 3.0 / Kling 4.0) for original-audio Talk+Demo / Sandwich
  if (url === "https://reapi.ai/api/v1/videos/generations" && method === "POST") {
    const body = JSON.parse(String(init?.body ?? "{}"));
    const opId = `reapi-vid-op-${++nextVideoOp}`;
    providerCalls.reapiVideo.push({ opId, body });
    return new Response(JSON.stringify({ id: opId }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url.startsWith("https://reapi.ai/api/v1/tasks/reapi-vid-op-")) {
    const opId = decodeURIComponent(url.slice("https://reapi.ai/api/v1/tasks/".length));
    return new Response(
      JSON.stringify({
        id: opId,
        status: "completed",
        output: { video_urls: [`https://cdn.reapi.ai/${opId}.mp4`] },
        usage: { credits: 120 },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }
  if (url.startsWith("https://cdn.reapi.ai/reapi-vid-op-")) {
    return new Response(REAL_REAPI_TALKING_MP4, { status: 200, headers: { "Content-Type": "video/mp4" } });
  }

  // Mock Supabase PostgREST for unified DB Talking Head references
  if (url.startsWith("https://supabase.example.test/rest/v1/explore_references")) {
    const allDbRows = [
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
      {
        id: "th-airlearn-spanish-sandwich",
        format: "talking_head",
        workflow_recipe: "talking_head_sandwich",
        status: "published",
        product_fit: "mobile_app",
        sub_library: "language",
        title: "Airlearn Talk + Demo — Language Learning App",
        video_url: `${PUBLIC_BASE}/explore/library/v1/th-airlearn/video.mp4`,
        preview_video_url: `${PUBLIC_BASE}/explore/library/v1/th-airlearn/video.mp4`,
        hook_preview_video_url: null,
        poster_url: `${PUBLIC_BASE}/explore/library/v1/th-airlearn/poster.jpg`,
        source_sha256: "a".repeat(64),
        source_url: "https://www.instagram.com/reel/airlearn/",
        source_platform: "instagram",
        view_count: 3500000,
        duration_seconds: 8.77,
        aspect_ratio: "9:16",
        cut_markers_json: [
          { label: "Hook", startSeconds: 0, endSeconds: 2.0 },
          { label: "Demo", startSeconds: 2.0, endSeconds: 7.47 },
          { label: "CTA", startSeconds: 7.47, endSeconds: 8.77 },
        ],
        script_json: {
          hook: "Why is this so hard?",
          demo: "One tap breaks down every phrase.",
          outro: "Seriously, try this app right now.",
          blueprint: { defaultDemoAudioMode: "original" },
        },
        scene_prompt: null,
        slides_json: null,
        verified: true,
        upload_batch_sequence: 2,
      },
      {
        id: "th-universal-hook-orig",
        format: "talking_head",
        workflow_recipe: "talking_head_full",
        status: "published",
        product_fit: "mobile_app",
        sub_library: "reaction",
        title: "Universal Short Hook",
        video_url: `${PUBLIC_BASE}/explore/library/v1/th-universal-hook/video.mp4`,
        preview_video_url: `${PUBLIC_BASE}/explore/library/v1/th-universal-hook/video.mp4`,
        hook_preview_video_url: null,
        poster_url: `${PUBLIC_BASE}/explore/library/v1/th-universal-hook/poster.jpg`,
        source_sha256: "b".repeat(64),
        source_url: "https://www.tiktok.com/@demo/video/123",
        source_platform: "tiktok",
        view_count: 2000000,
        duration_seconds: 2.23,
        aspect_ratio: "9:16",
        cut_markers_json: [{ label: "Hook", startSeconds: 0, endSeconds: 2.23 }],
        script_json: { hook: "Um, this is crazy." },
        scene_prompt: null,
        slides_json: null,
        verified: true,
        upload_batch_sequence: 3,
      },
    ];
    const parsedUrl = new URL(url);
    const idFilter = parsedUrl.searchParams.get("id");
    const matched = idFilter?.startsWith("eq.")
      ? allDbRows.filter((row) => row.id === idFilter.slice(3))
      : allDbRows;
    return new Response(JSON.stringify(matched), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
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
  providerCalls.heygenVideo.length = 0;
  providerCalls.openrouterImage.length = 0;
  providerCalls.openrouterVideo.length = 0;
  providerCalls.reapiImage.length = 0;
  providerCalls.reapiVideo.length = 0;
  providerCalls.reapiMotionControl.length = 0;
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
  assert.equal(job.input.provider, "heygen");
  assert.equal(job.input.model, "heygen_avatar_6");

  const ctx = makeMemoryContext();
  const output = await runGenerateHookVideoJob(job, ctx);
  assert.equal(output.ok, true);
  assert.equal(output.provider, "heygen");
  assert.equal(providerCalls.elevenlabs.length, 1, "ONE continuous ElevenLabs /with-timestamps call");
  assert.equal(providerCalls.reapiImage.length, 1, "Stage 1 clean scene frame generated");
  assert.equal(providerCalls.heygenVideo.length, 1, "ONLY hook slice sent to direct HeyGen v3 Avatar 6");
  assert.equal(providerCalls.openrouterVideo.length, 0, "New Avatar 6 jobs must not submit to OpenRouter video API");
  assert.equal(providerCalls.heygenVideo[0].body.model, "heygen-avatar-6-turbo");
  assert.equal(providerCalls.heygenVideo[0].body.resolution, "1080p");
  assert.equal(providerCalls.heygenVideo[0].body.motion_expressiveness, "default");
  assert.match(providerCalls.heygenVideo[0].body.audio.url, /th-avatar-hook\.mp3$/);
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
  assert.equal(providerCalls.heygenVideo.length, 2, "Sandwich runs Hook + Outro clips on direct HeyGen v3");
  assert.equal(providerCalls.openrouterVideo.length, 0);
  assert.ok(ctx.ops.has("th-avatar-clip-1"));
  assert.ok(ctx.ops.has("th-avatar-clip-2"));
  assert.equal(ctx.ops.get("th-avatar-clip-1").provider, "heygen");
  assert.equal(ctx.ops.get("th-avatar-clip-2").provider, "heygen");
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
  assert.equal(out1.provider, "heygen");
  assert.equal(providerCalls.openrouterImage.length, 1, "First Cutout calls NB2.1 green-screen portrait once on OpenRouter");
  assert.equal(providerCalls.reapiImage.length, 0, "Cutout never needs a room reference");
  assert.equal(providerCalls.heygenVideo.length, 1);
  assert.equal(providerCalls.openrouterVideo.length, 0);
  assert.match(providerCalls.heygenVideo[0].body.motion_prompt, /#00FF00/);

  // Second Cutout video for the same influencer photo reuses cached green-screen portrait ($0!)
  const res2 = await handleAIStudioVideoGeneration(makeCutoutReq());
  assert.equal(res2.status, 202);
  const out2 = await runGenerateHookVideoJob(queuedJobs[1], makeMemoryContext());
  assert.equal(out2.ok, true);
  assert.equal(providerCalls.openrouterImage.length, 1, "Second Cutout reused cached green-screen portrait ($0 Stage 1!)");
  assert.equal(providerCalls.heygenVideo.length, 2);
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
  assert.equal(providerCalls.heygenVideo.length, 2, "Sandwich generated Hook + Outro Avatar 6 clips in parallel on direct HeyGen v3");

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
  assert.equal(providerCalls.heygenVideo.length, 1, "Attempt 1 submitted direct HeyGen Avatar 6 once");
  assert.match(providerCalls.heygenVideo[0].body.reference_images[0].url, /X-Goog-Signature=attempt-1/);
  const directOut = await runGenerateHookVideoJob(queuedJobs[0], directCtx);
  assert.equal(directOut.ok, true);
  assert.equal(providerCalls.openrouterImage.length, 0, "influencer_photo skips Stage 1 image generation");
  assert.equal(providerCalls.reapiImage.length, 0);
  assert.equal(providerCalls.heygenVideo.length, 1, "Attempt 2 resumed existing op with ZERO duplicate submission or fingerprint conflict");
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
  // Fair batch billing: (V1=3s + V2=6s + V3=4s = 13s) -> ceil(13/3)=5s * 2 cr/s = 10 credits per video (30 cr total vs 36 cr under old max*3)
  assert.equal(capturedBatch.amountPerVideo, 10);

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
  assert.equal(cutoutOut.provider, "heygen");
});

test("E2E legacy recovery: previously queued provider='openrouter' Avatar 6 jobs still execute cleanly on OpenRouter", async () => {
  resetCounters();
  const legacyJob = {
    id: randomUUID(),
    job_type: "generate_hook_video",
    project_id: "ai-studio",
    user_id: OWNER,
    input_json: {
      aspectRatio: "9:16",
      resolution: "1080p",
      durationSeconds: 5,
      hookIdea: "Legacy OpenRouter recovery test",
      promptMode: "direct",
      model: "heygen_avatar_6",
      provider: "openrouter",
      exploreFormat: "hook",
      workflow: "talking_head",
      userId: OWNER,
      projectId: "ai-studio",
      videoId: `legacy-or-${randomUUID()}`,
      referenceImageUrls: [PHOTO_1_URL],
      talkingHeadAvatar: {
        version: 1,
        mode: "full",
        sceneSetting: "influencer_photo",
        voiceId: VOICE_ID,
        voiceModelId: "eleven_multilingual_v2",
        voiceSpeed: 1,
        hookScript: "Legacy OpenRouter recovery works without migration.",
        cutoutLayout: "bottom_right_fixed",
        burnCaptions: false,
        backgroundMedia: [],
      },
    },
  };

  const legacyCtx = makeMemoryContext();
  const legacyOut = await runGenerateHookVideoJob(legacyJob, legacyCtx);
  assert.equal(legacyOut.ok, true);
  assert.equal(legacyOut.provider, "openrouter");
  assert.equal(providerCalls.openrouterVideo.length, 1, "Legacy openrouter job stayed on OpenRouter");
  assert.equal(providerCalls.heygenVideo.length, 0, "Legacy openrouter job must never switch mid-flight to direct HeyGen");
  assert.equal(legacyCtx.ops.get("th-avatar-clip-1").provider, "openrouter");
});

test("E2E Sandwich mode with demoAudioMode='original' skips demo voiceover, calls ElevenLabs for Hook & Outro only, and stitches demo audio", async () => {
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
        demoAudioMode: "original",
        voiceId: VOICE_ID,
        hookScript: "Why is Spanish so hard to remember?",
        outroScript: "Try the app right now.",
        burnCaptions: true,
        backgroundMedia: [
          {
            assetId: DEMO_VID_ID,
            url: DEMO_VID_URL,
            kind: "video",
            durationSeconds: 3,
            trimStartSec: 0.2,
            trimEndSec: 1.4,
            playbackSpeed: 1.5,
          },
        ],
      },
    }),
  });

  const res = await handleAIStudioVideoGeneration(req);
  const body = await res.json();
  assert.equal(res.status, 202, JSON.stringify(body));

  const job = queuedJobs[0];
  assert.equal(job.input.talkingHeadAvatar.demoAudioMode, "original");
  assert.equal(job.input.talkingHeadAvatar.demoScript, undefined);
  assert.equal(job.input.talkingHeadAvatar.backgroundMedia[0].playbackSpeed, 1.5);

  const badSpeedRes = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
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
          demoAudioMode: "original",
          voiceId: VOICE_ID,
          hookScript: "Why is Spanish so hard to remember?",
          burnCaptions: false,
          backgroundMedia: [
            {
              assetId: DEMO_VID_ID,
              url: DEMO_VID_URL,
              kind: "video",
              durationSeconds: 3,
              playbackSpeed: 3,
            },
          ],
        },
      }),
    }),
  );
  assert.equal(badSpeedRes.status, 400);

  const ctx = makeMemoryContext();
  const output = await runGenerateHookVideoJob(job, ctx);
  assert.equal(output.ok, true);
  assert.equal(output.provider, "heygen");
  assert.equal(output.demoAudioMode, "original");
  assert.equal(output.demoScript, undefined);
  assert.equal(providerCalls.elevenlabs.length, 2, "Separate Hook + Outro ElevenLabs calls only (zero demo voiceover)");
  const spokenTexts = providerCalls.elevenlabs.map((call) => call.body.text);
  assert.ok(spokenTexts.some((t) => /Spanish so hard/i.test(t)));
  assert.ok(spokenTexts.some((t) => /Try the app/i.test(t)));
  assert.equal(providerCalls.heygenVideo.length, 2, "Hook + Outro HeyGen Avatar 6 clips in parallel");

  // Cutout Explainer with optional demoAudioMode='original' preserves demoScript and executes cleanly
  resetCounters();
  const cutoutDemoSoundRes = await handleAIStudioVideoGeneration(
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
          demoAudioMode: "original",
          voiceId: VOICE_ID,
          hookScript: "Look at this live app sound.",
          demoScript: "Hear it right alongside my voice.",
          cutoutLayout: "bottom_right_fixed",
          burnCaptions: false,
          backgroundMedia: [
            {
              assetId: DEMO_VID_ID,
              url: DEMO_VID_URL,
              kind: "video",
              durationSeconds: 3,
              playbackSpeed: 1.5,
            },
          ],
        },
      }),
    }),
  );
  assert.equal(cutoutDemoSoundRes.status, 202);
  const cutoutDemoJob = queuedJobs.at(-1);
  assert.equal(cutoutDemoJob.input.talkingHeadAvatar.demoAudioMode, "original");
  assert.equal(cutoutDemoJob.input.talkingHeadAvatar.demoScript, "Hear it right alongside my voice.");
  const cutoutDemoOut = await runGenerateHookVideoJob(cutoutDemoJob, makeMemoryContext());
  assert.equal(cutoutDemoOut.ok, true);
  assert.equal(cutoutDemoOut.demoAudioMode, "original");
  assert.equal(cutoutDemoOut.demoScript, "Hear it right alongside my voice.");
});

test("E2E Talk + Demo locks new submissions to HeyGen (rejects ReAPI demo video models with 400) while worker still recovers historical ReAPI demo jobs", async () => {
  resetCounters();
  gcsObjects.clear();

  // 1) New API submissions with Seedance 2.5 / WAN 3.0 / Kling 4.0 on talk_demo or sandwich are rejected (400, 0 billing)
  for (const model of ["seedance_2_5", "wan_3_0", "kling_4_0"]) {
    const rejectRes = await handleAIStudioVideoGeneration(
      new Request("https://app.test/api/ai-studio/videos/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
        body: JSON.stringify({
          exploreFormat: "hook",
          workflow: "talking_head",
          model,
          referenceId: "talking-car-story-full",
          aspectRatio: "9:16",
          resolution: model === "kling_4_0" ? "1080p" : "720p",
          quantity: 1,
          referenceImageUrls: [PHOTO_1_URL],
          imageReferencePurpose: "person",
          talkingHeadAvatar: {
            mode: "talk_demo",
            demoAudioMode: "original",
            voiceId: "",
            hookScript: "Stop scrolling right now.",
            burnCaptions: false,
            backgroundMedia: [{ assetId: DEMO_VID_ID, url: DEMO_VID_URL, kind: "video", durationSeconds: 1.8 }],
          },
        }),
      }),
    );
    assert.equal(rejectRes.status, 400);
    const body = await rejectRes.json();
    assert.match(body.error ?? "", /Talk \+ Demo uses HeyGen/i);
  }
  assert.equal(providerCalls.billingReservations.length, 0);

  // 2) Historical worker recovery: an already-queued ReAPI Seedance 2.5 demo job still completes cleanly
  const historicalJob = {
    id: randomUUID(),
    job_type: "generate_hook_video",
    project_id: "ai-studio",
    user_id: OWNER,
    input_json: {
      aspectRatio: "9:16",
      resolution: "720p",
      durationSeconds: 4,
      hookIdea: "Historical ReAPI demo job recovery",
      promptMode: "direct",
      model: "seedance_2_5",
      provider: "reapi",
      exploreFormat: "hook",
      workflow: "talking_head",
      userId: OWNER,
      projectId: "ai-studio",
      videoId: `hist-reapi-${randomUUID()}`,
      referenceImageUrls: [PHOTO_1_URL],
      referenceAudioUrls: [VOICE_REF_URL],
      talkingHeadAvatar: {
        version: 1,
        mode: "talk_demo",
        sceneSetting: "influencer_photo",
        demoAudioMode: "original",
        voiceId: "",
        voiceModelId: "eleven_multilingual_v2",
        voiceSpeed: 1,
        hookScript: "Wait until you hear this.",
        cutoutLayout: "bottom_right_fixed",
        burnCaptions: false,
        backgroundMedia: [
          {
            assetId: DEMO_VID_ID,
            url: DEMO_VID_URL,
            kind: "video",
            durationSeconds: 1.8,
          },
        ],
      },
    },
  };
  const historicalOut = await runGenerateHookVideoJob(historicalJob, makeMemoryContext());
  assert.equal(historicalOut.ok, true);
  assert.equal(historicalOut.provider, "reapi");
  assert.equal(providerCalls.elevenlabs.length, 0);
  assert.equal(providerCalls.heygenVideo.length, 0);
  assert.equal(providerCalls.reapiVideo.length, 1);
  assert.deepEqual(providerCalls.reapiVideo[0].body.image_urls, [PHOTO_1_URL]);
  assert.deepEqual(providerCalls.reapiVideo[0].body.audio_urls, [VOICE_REF_URL]);
});

test("E2E Original sound (Kling Motion Control + pristine source audio) runs AirLearn 3-part sandwich (8 cr) & single-clip hook (4 cr) with 0 ElevenLabs, 0 HeyGen, 1 shared Stage 1 portrait", async () => {
  resetCounters();
  gcsObjects.clear();
  gcsObjects.set("explore/library/v1/th-airlearn/poster.jpg", {
    key: "explore/library/v1/th-airlearn/poster.jpg",
    url: `${PUBLIC_BASE}/explore/library/v1/th-airlearn/poster.jpg`,
    buffer: REAL_GREEN_PORTRAIT_JPG,
    contentType: "image/jpeg",
  });
  gcsObjects.set("explore/library/v1/th-airlearn/video.mp4", {
    key: "explore/library/v1/th-airlearn/video.mp4",
    url: `${PUBLIC_BASE}/explore/library/v1/th-airlearn/video.mp4`,
    buffer: REAL_AIRLEARN_SOURCE_MP4,
    contentType: "video/mp4",
  });
  gcsObjects.set("explore/library/v1/th-universal-hook/poster.jpg", {
    key: "explore/library/v1/th-universal-hook/poster.jpg",
    url: `${PUBLIC_BASE}/explore/library/v1/th-universal-hook/poster.jpg`,
    buffer: REAL_GREEN_PORTRAIT_JPG,
    contentType: "image/jpeg",
  });
  gcsObjects.set("explore/library/v1/th-universal-hook/video.mp4", {
    key: "explore/library/v1/th-universal-hook/video.mp4",
    url: `${PUBLIC_BASE}/explore/library/v1/th-universal-hook/video.mp4`,
    buffer: REAL_AIRLEARN_SOURCE_MP4,
    contentType: "video/mp4",
  });

  // 1) AirLearn 3-part sandwich Original sound -> server resolves 0..2.07 + 7.47..8.77, bills 8 cr (1 cr/s), paid-only
  const airlearnRes = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "kling_motion_control",
        referenceId: "th-airlearn-spanish-sandwich",
        aspectRatio: "9:16",
        resolution: "720p",
        durationSeconds: 99, // client value MUST be ignored; server computes 8s from verified segments
        quantity: 1,
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: {
          mode: "sandwich",
          useSourceAudioMotion: true,
          demoAudioMode: "original",
          voiceId: "",
          hookScript: "",
          burnCaptions: true,
          backgroundMedia: [
            {
              assetId: DEMO_VID_ID,
              url: DEMO_VID_URL,
              kind: "video",
              durationSeconds: 1.8,
              trimStartSec: 0.2,
              trimEndSec: 1.4,
              playbackSpeed: 1.5,
            },
          ],
        },
      }),
    }),
  );
  const airlearnBody = await airlearnRes.json();
  assert.equal(airlearnRes.status, 202, JSON.stringify(airlearnBody));
  assert.equal(providerCalls.billingReservations.length, 1);
  assert.equal(providerCalls.billingReservations[0].amount, 8);
  assert.equal(providerCalls.billingReservations[0].freeVideoPassContext, undefined, "Talking Head Original sound stays paid-only");

  const airlearnJob = queuedJobs[0];
  assert.equal(airlearnJob.input.provider, "reapi");
  assert.equal(airlearnJob.input.model, "kling_motion_control");
  assert.equal(airlearnJob.input.resolution, "720p");
  assert.equal(airlearnJob.input.durationSeconds, 8);
  assert.equal(airlearnJob.input.talkingHeadAvatar.useSourceAudioMotion, true);
  assert.equal(airlearnJob.input.talkingHeadAvatar.sourceVideoUrl, `${PUBLIC_BASE}/explore/library/v1/th-airlearn/video.mp4`);
  assert.deepEqual(airlearnJob.input.talkingHeadAvatar.sourceMotionSegments, [
    { role: "hook", startSec: 0, endSec: 2 },
    { role: "outro", startSec: 7.47, endSec: 8.77 },
  ]);
  assert.equal(airlearnJob.input.talkingHeadAvatar.burnCaptions, false);

  const airlearnCtx = makeMemoryContext();
  const airlearnOut = await runGenerateHookVideoJob(airlearnJob, airlearnCtx);
  assert.equal(airlearnOut.ok, true);
  assert.equal(airlearnOut.provider, "reapi");
  assert.equal(providerCalls.elevenlabs.length, 0, "Original sound must NEVER call ElevenLabs");
  assert.equal(providerCalls.heygenVideo.length, 0, "Original sound must NEVER call HeyGen");
  assert.equal(providerCalls.reapiVideo.length, 0, "Original sound must route to Kling Motion Control, not Seedance/WAN");
  assert.equal(providerCalls.reapiImage.length, 1, "Single Stage 1 NB2.1 portrait reused for BOTH Hook and Outro");
  assert.equal(providerCalls.reapiMotionControl.length, 2, "Sandwich runs Hook + Outro Kling Motion Control clips in parallel");
  assert.equal(providerCalls.reapiMotionControl[0].body.model, "kling-v2-6-motion-control");
  assert.equal(providerCalls.reapiMotionControl[1].body.model, "kling-v2-6-motion-control");
  assert.equal(
    providerCalls.reapiMotionControl[0].body.image_url,
    providerCalls.reapiMotionControl[1].body.image_url,
    "Hook and Outro must share the exact same Stage 1 face-swapped portrait",
  );
  const drivingUrls = providerCalls.reapiMotionControl.map((c) => c.body.video_url).sort();
  assert.ok(drivingUrls.some((u) => u.endsWith("/th-mc-driving-hook.mp4")));
  assert.ok(drivingUrls.some((u) => u.endsWith("/th-mc-driving-outro.mp4")));
  assert.ok(airlearnOut.durationSeconds >= 3.8 && airlearnOut.durationSeconds <= 4.6, `Expected ~4.17s stitched sandwich, got ${airlearnOut.durationSeconds}`);

  // 2) Single-clip Full universal hook Original sound -> 4 cr, 1 Motion Control call + pristine audio mux
  resetCounters();
  const fullRes = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "kling_motion_control",
        referenceId: "th-universal-hook-orig",
        aspectRatio: "9:16",
        resolution: "720p",
        quantity: 1,
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: {
          mode: "full",
          useSourceAudioMotion: true,
          voiceId: "",
          hookScript: "",
          burnCaptions: false,
          backgroundMedia: [],
        },
      }),
    }),
  );
  assert.equal(fullRes.status, 202);
  assert.equal(providerCalls.billingReservations[0].amount, 4);
  const fullOut = await runGenerateHookVideoJob(queuedJobs[0], makeMemoryContext());
  assert.equal(fullOut.ok, true);
  assert.equal(providerCalls.reapiMotionControl.length, 1);
  assert.equal(providerCalls.elevenlabs.length, 0);
  assert.ok(fullOut.durationSeconds >= 2.0 && fullOut.durationSeconds <= 2.5, `Expected ~2.23s trimmed hook, got ${fullOut.durationSeconds}`);

  // 3) Negative guards: raw kling_motion_control on talking_head without useSourceAudioMotion => 400; quantity>1 => 400; cutout => 400; >30s car explainer => 400
  resetCounters();
  const rawMcReject = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "kling_motion_control",
        referenceId: "th-airlearn-spanish-sandwich",
        useGalleryVideoReference: true,
        aspectRatio: "9:16",
        resolution: "720p",
        quantity: 1,
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
      }),
    }),
  );
  assert.equal(rawMcReject.status, 400);

  const qtyReject = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "kling_motion_control",
        referenceId: "th-universal-hook-orig",
        aspectRatio: "9:16",
        resolution: "720p",
        quantity: 3,
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: { mode: "full", useSourceAudioMotion: true, voiceId: "", hookScript: "", backgroundMedia: [] },
      }),
    }),
  );
  assert.equal(qtyReject.status, 400);

  const longCarReject = await handleAIStudioVideoGeneration(
    new Request("https://app.test/api/ai-studio/videos/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify({
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "kling_motion_control",
        referenceId: "talking-car-explainer",
        aspectRatio: "9:16",
        resolution: "720p",
        quantity: 1,
        referenceImageUrls: [PHOTO_1_URL],
        imageReferencePurpose: "person",
        talkingHeadAvatar: { mode: "full", useSourceAudioMotion: true, voiceId: "", hookScript: "", backgroundMedia: [] },
      }),
    }),
  );
  assert.equal(longCarReject.status, 400);
  assert.equal(providerCalls.billingReservations.length, 0);
});

test.after(async () => {
  globalThis.fetch = originalFetch;
  await rm(fixtureDir, { recursive: true, force: true });
});
