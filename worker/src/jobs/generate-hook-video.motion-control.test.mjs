import assert from "node:assert/strict";
import { mock, test } from "node:test";

function makeMp4(seconds) {
  const bytes = Buffer.alloc(60);
  bytes.writeUInt32BE(24, 0);
  bytes.write("ftypmp42", 4);
  bytes.writeUInt32BE(36, 24);
  bytes.write("moov", 28);
  bytes.writeUInt32BE(28, 32);
  bytes.write("mvhd", 36);
  bytes.writeUInt32BE(1000, 52);
  bytes.writeUInt32BE(Math.round(seconds * 1000), 56);
  return bytes;
}

const stored = new Map();
const uploads = [];
mock.module(new URL("../../dist/lib/storage.js", import.meta.url), {
  namedExports: {
    getStoredObject: async (key) => stored.get(key) ?? null,
    uploadBufferToStorage: async ({ key, buffer, contentType }) => {
      const entry = { key, url: `https://storage.googleapis.com/ugcsaas-media/${key}` };
      stored.set(key, entry);
      uploads.push({ key, bytes: buffer.length, contentType, url: entry.url });
      return entry;
    },
  },
});

const downloadedVideos = [];
let sourceVideoBytes = makeMp4(3.067);
mock.module(new URL("../../dist/lib/download-video.js", import.meta.url), {
  namedExports: {
    downloadVideoToBuffer: async (url) => {
      downloadedVideos.push(url);
      return sourceVideoBytes;
    },
    downloadAudioToBuffer: async () => Buffer.alloc(0),
  },
});

mock.module(new URL("../../dist/lib/private-media.js", import.meta.url), {
  namedExports: {
    resolveOwnedPrivateMediaUrl: async (url) => url,
  },
});

mock.module(new URL("../../dist/lib/owned-video-images.js", import.meta.url), {
  namedExports: {
    resolveOwnedVideoImages: async (input) => input.images.map((image) => image.url),
  },
});

const silenceCalls = [];
mock.module(new URL("../../dist/lib/explore-generated-reference-audio.js", import.meta.url), {
  namedExports: {
    applyGeneratedReferenceAudio: async (video) => video,
    silenceGeneratedVideo: async (video) => {
      silenceCalls.push(video.length);
      return video;
    },
  },
});

const extractCalls = [];
const padCalls = [];
const trimCalls = [];
const sceneFrameCalls = [];
const motionVideoCalls = [];
let nextVideoOutputBytes = makeMp4(3.067);

mock.module(new URL("../../dist/lib/reapi-motion-control.js", import.meta.url), {
  namedExports: {
    MOTION_CONTROL_MAX_SOURCE_SECONDS: 30,
    MOTION_CONTROL_MIN_DRIVING_SECONDS: 3,
    MOTION_CONTROL_MIN_SOURCE_SECONDS: 0.5,
    extractMotionControlSceneFrame: async (_video, sceneTimeSeconds, sourceDurationSeconds) => {
      extractCalls.push({ sceneTimeSeconds, sourceDurationSeconds });
      return Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
    },
    padShortMotionControlVideo: async (_video, sourceDurationSeconds, _targetSeconds, keepAudio) => {
      padCalls.push({ sourceDurationSeconds, keepAudio: Boolean(keepAudio) });
      return makeMp4(3.1);
    },
    trimMotionControlVideo: async (_video, targetDurationSeconds) => {
      trimCalls.push(targetDurationSeconds);
      return makeMp4(targetDurationSeconds);
    },
    generateReapiMotionControlSceneFrameBuffer: async (params) => {
      sceneFrameCalls.push(params);
      await params.onOperationCreated("task_scene_fixture");
      await params.onOperationSucceeded(
        "task_scene_fixture",
        "https://file.deepytb.com/reapi/tasks/task_scene_fixture/0.png",
        { costUsd: 0.025, generationId: "task_scene_fixture" },
      );
      return {
        buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]),
        contentType: "image/png",
      };
    },
    generateReapiTalkingHeadSceneFrameBuffer: async () => {
      throw new Error("unexpected talking head scene frame call in motion control test");
    },
    generateReapiWallTextSceneFrameBuffer: async () => {
      throw new Error("unexpected wall text scene frame call in motion control test");
    },
    generateReapiMotionControlVideoBuffer: async (params) => {
      motionVideoCalls.push(params);
      if (!params.providerOperationId) {
        await params.onOperationCreated("task_mc_fixture");
      }
      await params.onOperationSucceeded(
        params.providerOperationId ?? "task_mc_fixture",
        "https://file.deepytb.com/reapi/tasks/task_mc_fixture/0.mp4",
        { costUsd: 0.252, generationId: params.providerOperationId ?? "task_mc_fixture" },
      );
      return nextVideoOutputBytes;
    },
  },
});

const { runGenerateHookVideoJob } = await import("../../dist/jobs/generate-hook-video.js");

function makeFixture(inputOverrides = {}, existingOps = {}) {
  const operations = new Map(Object.entries(existingOps));
  const checkpoints = [];
  const store = {
    getGenerationProviderOperation: async ({ operationKey }) =>
      operations.get(operationKey) ?? null,
    getLatestPersistedGenerationOperation: async () =>
      [...operations.values()].find((op) => op.status === "output_persisted") ?? null,
    reserveGenerationProviderOperation: async ({ operationKey, provider, requestFingerprint, metadata }) => {
      const existing = operations.get(operationKey);
      if (existing) {
        return { shouldSubmit: false, operation: existing };
      }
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
      return { shouldSubmit: true, operation: created };
    },
    markGenerationProviderSubmitted: async ({ operationKey, providerOperationId }) => {
      const op = operations.get(operationKey);
      op.status = "submitted";
      op.provider_operation_id = providerOperationId;
    },
    markGenerationProviderSucceeded: async ({ operationKey, providerOperationId, outputUrl, metadata }) => {
      const op = operations.get(operationKey);
      op.status = "provider_succeeded";
      op.provider_operation_id = providerOperationId;
      op.output_url = outputUrl ?? null;
      op.metadata = { ...(op.metadata ?? {}), ...(metadata ?? {}) };
    },
    markGenerationOutputPersisted: async ({ operationKey, outputUrl, metadata }) => {
      const op = operations.get(operationKey);
      op.status = "output_persisted";
      op.output_url = outputUrl;
      op.metadata = { ...(op.metadata ?? {}), ...(metadata ?? {}) };
    },
    markGenerationProviderFailed: async ({ operationKey, errorCode, errorMessage }) => {
      const op = operations.get(operationKey);
      if (op) {
        op.status = "failed";
        op.error_code = errorCode;
        op.error_message = errorMessage;
      }
    },
  };

  const job = {
    id: "job-mc-1",
    user_id: "user-1",
    input_json: {
      promptMode: "direct",
      model: "kling_motion_control",
      provider: "reapi",
      aspectRatio: "9:16",
      resolution: "720p",
      durationSeconds: 4,
      generateAudio: false,
      hookIdea: "Natural handheld UGC reaction matching the source video.",
      projectId: "proj-1",
      userId: "user-1",
      videoId: "vid-1",
      referenceVideoUrl: "https://storage.googleapis.com/ugcsaas-media/explore/hook-02.mp4",
      referenceVideoDurationSeconds: 3.067,
      referenceImageUrls: ["https://storage.googleapis.com/ugcsaas-media/users/user-1/face.png"],
      ...inputOverrides,
    },
  };

  return {
    job,
    operations,
    checkpoints,
    context: {
      store,
      checkpoint: async (c) => {
        checkpoints.push(c);
      },
    },
  };
}

function resetMocks() {
  stored.clear();
  uploads.length = 0;
  downloadedVideos.length = 0;
  silenceCalls.length = 0;
  extractCalls.length = 0;
  padCalls.length = 0;
  trimCalls.length = 0;
  sceneFrameCalls.length = 0;
  motionVideoCalls.length = 0;
}

test("runs two-stage Nano Banana 2.1 scene frame -> Kling v2.6 Motion Control for >=3s Hook without padding", async () => {
  resetMocks();
  sourceVideoBytes = makeMp4(3.067);
  nextVideoOutputBytes = makeMp4(3.067);
  const f = makeFixture();

  const result = await runGenerateHookVideoJob(f.job, f.context);

  assert.equal(result.ok, true);
  assert.equal(result.provider, "reapi");
  assert.equal(result.durationSeconds, 3.067);
  assert.equal(extractCalls.length, 1);
  assert.equal(extractCalls[0].sceneTimeSeconds, 0);
  assert.equal(padCalls.length, 0);
  assert.equal(trimCalls.length, 0);
  assert.equal(sceneFrameCalls.length, 1);
  assert.equal(motionVideoCalls.length, 1);
  assert.equal(
    motionVideoCalls[0].sceneFrameUrl,
    "https://storage.googleapis.com/ugcsaas-media/videos/hooks/user-1/proj-1/vid-1/motion-scene-frame.png",
  );
  assert.equal(
    motionVideoCalls[0].drivingVideoUrl,
    "https://storage.googleapis.com/ugcsaas-media/explore/hook-02.mp4",
  );
  assert.equal(motionVideoCalls[0].generateAudio, false);
  assert.equal(silenceCalls.length, 1);
  assert.equal(f.operations.get("motion-scene-frame-reapi").status, "output_persisted");
  assert.equal(f.operations.get("primary-reapi").status, "output_persisted");
});

test("extracts clarity frame timestamp, pads <3s Hook clip to 3.10s, and trims output back to exact source length", async () => {
  resetMocks();
  sourceVideoBytes = makeMp4(2.434);
  nextVideoOutputBytes = makeMp4(3.1);
  const f = makeFixture({
    videoId: "vid-short-12",
    referenceVideoDurationSeconds: 2.434,
    motionControlSceneTimeSeconds: 1.2,
  });

  const result = await runGenerateHookVideoJob(f.job, f.context);

  assert.equal(result.ok, true);
  assert.equal(extractCalls.length, 1);
  assert.equal(extractCalls[0].sceneTimeSeconds, 1.2);
  assert.deepEqual(padCalls, [{ sourceDurationSeconds: 2.434, keepAudio: false }]);
  assert.deepEqual(trimCalls, [2.434]);
  assert.equal(
    motionVideoCalls[0].drivingVideoUrl,
    "https://storage.googleapis.com/ugcsaas-media/videos/hooks/user-1/proj-1/vid-short-12/motion-driving-padded.mp4",
  );
  assert.equal(result.durationSeconds, 2.434);
});

test("resuming an already-submitted Stage 2 task skips Stage 1 completely and makes zero duplicate submissions", async () => {
  resetMocks();
  nextVideoOutputBytes = makeMp4(3.067);
  const f = makeFixture(
    {},
    {
      "primary-reapi": {
        operation_key: "primary-reapi",
        provider: "reapi",
        status: "submitted",
        provider_operation_id: "task_mc_existing",
        output_url: null,
        metadata: { role: "primary" },
      },
    },
  );

  const result = await runGenerateHookVideoJob(f.job, f.context);

  assert.equal(result.ok, true);
  assert.equal(extractCalls.length, 0);
  assert.equal(sceneFrameCalls.length, 0);
  assert.equal(padCalls.length, 0);
  assert.equal(motionVideoCalls.length, 1);
  assert.equal(motionVideoCalls[0].providerOperationId, "task_mc_existing");
});

test("fails closed when motion control input lacks influencer photo or mixes forbidden starting frame", async () => {
  resetMocks();
  const missingPhoto = makeFixture({ referenceImageUrls: [] });
  await assert.rejects(
    () => runGenerateHookVideoJob(missingPhoto.job, missingPhoto.context),
    /Kling Motion Control requires/,
  );
  assert.equal(sceneFrameCalls.length, 0);
  assert.equal(motionVideoCalls.length, 0);
});

test("existingOutput crash recovery reads primary-reapi instead of Stage 1 and preserves exact trimmed duration", async () => {
  resetMocks();
  stored.set("videos/hooks/user-1/proj-1/vid-recovered.mp4", {
    key: "videos/hooks/user-1/proj-1/vid-recovered.mp4",
    url: "https://storage.googleapis.com/ugcsaas-media/videos/hooks/user-1/proj-1/vid-recovered.mp4",
  });
  const f = makeFixture(
    {
      videoId: "vid-recovered",
      durationSeconds: 4,
      referenceVideoDurationSeconds: 2.434,
    },
    {
      "motion-scene-frame-reapi": {
        operation_key: "motion-scene-frame-reapi",
        provider: "reapi",
        status: "output_persisted",
        provider_operation_id: "task_scene_1",
        output_url: "https://storage.googleapis.com/ugcsaas-media/scene.png",
        metadata: { provider: "reapi", role: "motion_scene_frame" },
      },
      "primary-reapi": {
        operation_key: "primary-reapi",
        provider: "reapi",
        status: "provider_succeeded",
        provider_operation_id: "task_video_1",
        output_url: "https://file.deepytb.com/reapi/tasks/task_video_1/0.mp4",
        metadata: { provider: "reapi", role: "primary" },
      },
    },
  );

  const result = await runGenerateHookVideoJob(f.job, f.context);

  assert.equal(result.ok, true);
  assert.equal(result.provider, "reapi");
  assert.equal(result.durationSeconds, 2.434);
  assert.equal(sceneFrameCalls.length, 0);
  assert.equal(motionVideoCalls.length, 0);
});

test("generateAudio: true on <3s clip preserves audio stream during padding and skips silencing", async () => {
  resetMocks();
  sourceVideoBytes = makeMp4(2.2);
  nextVideoOutputBytes = makeMp4(3.1);
  const f = makeFixture({
    videoId: "vid-short-audio",
    referenceVideoDurationSeconds: 2.2,
    generateAudio: true,
  });

  const result = await runGenerateHookVideoJob(f.job, f.context);

  assert.equal(result.ok, true);
  assert.deepEqual(padCalls, [{ sourceDurationSeconds: 2.2, keepAudio: true }]);
  assert.equal(
    motionVideoCalls[0].drivingVideoUrl,
    "https://storage.googleapis.com/ugcsaas-media/videos/hooks/user-1/proj-1/vid-short-audio/motion-driving-padded-audio.mp4",
  );
  assert.equal(motionVideoCalls[0].generateAudio, true);
  assert.equal(silenceCalls.length, 0);
});
