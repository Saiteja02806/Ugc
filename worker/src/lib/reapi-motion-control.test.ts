import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

import {
  ProviderOperationTerminalError,
  ProviderOutputCollectionError,
  ProviderRequestNotSubmittedError,
} from "./generation-provider.js";
import {
  REAPI_MOTION_CONTROL_MODEL,
  REAPI_MOTION_CONTROL_SCENE_FRAME_MODEL,
  buildReapiMotionControlSceneFrameRequest,
  buildReapiMotionControlVideoRequest,
  buildReapiTalkingHeadSceneFrameRequest,
  buildReapiWallTextSceneFrameRequest,
  generateReapiMotionControlSceneFrameBuffer,
  generateReapiMotionControlVideoBuffer,
  generateReapiTalkingHeadSceneFrameBuffer,
  generateReapiWallTextSceneFrameBuffer,
  padShortMotionControlVideo,
} from "./reapi-motion-control.js";

const execFileAsync = promisify(execFile);

const sourceFrameUrl = "https://storage.googleapis.com/ugcsaas-media/source-frame.png";
const photo1 = "https://storage.googleapis.com/ugcsaas-media/influencer-1.png";
const photo2 = "https://storage.googleapis.com/ugcsaas-media/influencer-2.png";
const sceneFrameUrl = "https://storage.googleapis.com/ugcsaas-media/scene-swapped.png";
const drivingVideoUrl = "https://storage.googleapis.com/ugcsaas-media/hook-source.mp4";

test("buildReapiMotionControlSceneFrameRequest builds exact Nano Banana 2.1 2k payload", () => {
  const req = buildReapiMotionControlSceneFrameRequest({
    sourceFrameUrl,
    referenceImageUrls: [photo1, photo2],
    aspectRatio: "9:16",
    userInstructions: "keep warm lighting",
  });
  assert.equal(req.model, REAPI_MOTION_CONTROL_SCENE_FRAME_MODEL);
  assert.equal(req.model, "nano-banana-2.1");
  assert.equal(req.aspect_ratio, "9:16");
  assert.equal(req.resolution, "2k");
  assert.deepEqual(req.image_urls, [sourceFrameUrl, photo1, photo2]);
  assert.match(req.prompt, /Image 1/);
  assert.match(req.prompt, /Image 2/);
  assert.match(req.prompt, /Image 3/);
  assert.match(req.prompt, /keep warm lighting/);

  assert.throws(
    () =>
      buildReapiMotionControlSceneFrameRequest({
        sourceFrameUrl: "http://insecure.test/frame.png",
        referenceImageUrls: [photo1],
        aspectRatio: "9:16",
      }),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      buildReapiMotionControlSceneFrameRequest({
        sourceFrameUrl,
        referenceImageUrls: [],
        aspectRatio: "9:16",
      }),
    ProviderRequestNotSubmittedError,
  );
});

test("buildReapiTalkingHeadSceneFrameRequest builds verified Stage 1 Nano Banana 2.1 2k cleanup payload", async () => {
  const req = buildReapiTalkingHeadSceneFrameRequest({
    sourceFrameUrl,
    referenceImageUrls: [photo1, photo2],
    aspectRatio: "9:16",
  });
  assert.equal(req.model, "nano-banana-2.1");
  assert.equal(req.resolution, "2k");
  assert.equal(req.aspect_ratio, "9:16");
  assert.deepEqual(req.image_urls, [sourceFrameUrl, photo1, photo2]);
  assert.match(req.prompt, /IDENTITY & NATURAL FIT/);
  assert.match(req.prompt, /TOTAL TEXT, STICKER & LOGO CLEANUP/);
  assert.match(req.prompt, /Image 3/);

  const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
  const posts: string[] = [];
  const res = await generateReapiTalkingHeadSceneFrameBuffer(
    {
      sourceFrameUrl,
      referenceImageUrls: [photo1],
      aspectRatio: "9:16",
      onOperationCreated: async () => {},
      onOperationSucceeded: async () => {},
    },
    {
      apiKey: "test-key",
      pollIntervalMs: 1,
      fetchImpl: (async (input, init) => {
        const url = String(input);
        if (init?.method === "POST") {
          posts.push(url);
          return Response.json({ id: "task_th_scene_1" });
        }
        if (url.endsWith("/tasks/task_th_scene_1")) {
          return Response.json({
            id: "task_th_scene_1",
            status: "completed",
            usage: { credits: 25 },
            output: { image_urls: ["https://cdn.reapi.ai/th-scene.png"] },
          });
        }
        if (url === "https://cdn.reapi.ai/th-scene.png") {
          return new Response(pngBytes, { headers: { "Content-Type": "image/png" } });
        }
        throw new Error(`Unexpected URL ${url}`);
      }) as typeof fetch,
    },
  );
  assert.deepEqual(posts, ["https://api.reapi.ai/v1/images/generations"]);
  assert.deepEqual(res.buffer, pngBytes);
});

test("buildReapiWallTextSceneFrameRequest builds verified Stage 1 Nano Banana 2.1 2k wall-text cleanup payload", async () => {
  const req = buildReapiWallTextSceneFrameRequest({
    sourceFrameUrl,
    referenceImageUrls: [photo1, photo2],
    aspectRatio: "9:16",
  });
  assert.equal(req.model, "nano-banana-2.1");
  assert.equal(req.resolution, "2k");
  assert.equal(req.aspect_ratio, "9:16");
  assert.deepEqual(req.image_urls, [sourceFrameUrl, photo1, photo2]);
  assert.match(req.prompt, /EXACT OPENING SCENE, POSE & CAMERA LOCK/);
  assert.match(req.prompt, /TOTAL TEXT, STICKER & LOGO CLEANUP/);
  assert.match(req.prompt, /Image 3/);

  assert.throws(
    () =>
      buildReapiWallTextSceneFrameRequest({
        sourceFrameUrl,
        referenceImageUrls: [sourceFrameUrl],
        aspectRatio: "9:16",
      }),
    ProviderRequestNotSubmittedError,
  );

  const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
  const posts: string[] = [];
  const res = await generateReapiWallTextSceneFrameBuffer(
    {
      sourceFrameUrl,
      referenceImageUrls: [photo1],
      aspectRatio: "9:16",
      onOperationCreated: async () => {},
      onOperationSucceeded: async () => {},
    },
    {
      apiKey: "test-key",
      pollIntervalMs: 1,
      fetchImpl: (async (input, init) => {
        const url = String(input);
        if (init?.method === "POST") {
          posts.push(url);
          return Response.json({ id: "task_wt_scene_1" });
        }
        if (url.endsWith("/tasks/task_wt_scene_1")) {
          return Response.json({
            id: "task_wt_scene_1",
            status: "completed",
            usage: { credits: 25 },
            output: { image_urls: ["https://cdn.reapi.ai/wt-scene.png"] },
          });
        }
        if (url === "https://cdn.reapi.ai/wt-scene.png") {
          return new Response(pngBytes, { headers: { "Content-Type": "image/png" } });
        }
        throw new Error(`Unexpected URL ${url}`);
      }) as typeof fetch,
    },
  );
  assert.deepEqual(posts, ["https://api.reapi.ai/v1/images/generations"]);
  assert.deepEqual(res.buffer, pngBytes);
});

test("buildReapiMotionControlVideoRequest targets kling-v2-6-motion-control std without forbidden watermark key", () => {
  const silent = buildReapiMotionControlVideoRequest({
    sceneFrameUrl,
    drivingVideoUrl,
    generateAudio: false,
  });
  assert.equal(silent.model, REAPI_MOTION_CONTROL_MODEL);
  assert.equal(silent.model, "kling-v2-6-motion-control");
  assert.equal(silent.image_url, sceneFrameUrl);
  assert.equal(silent.video_url, drivingVideoUrl);
  assert.equal(silent.character_orientation, "video");
  assert.equal(silent.mode, "std");
  assert.equal(silent.keep_original_sound, "no");
  assert.equal("watermark" in silent, false);

  const audible = buildReapiMotionControlVideoRequest({
    sceneFrameUrl,
    drivingVideoUrl,
    generateAudio: true,
    userInstructions: "soft laugh",
  });
  assert.equal(audible.keep_original_sound, "yes");
  assert.match(audible.prompt, /soft laugh/);
});

test("scene frame and motion control helpers submit once, persist task ID before polling, and recover without duplicate POST", async () => {
  const posts: string[] = [];
  const created: string[] = [];
  const succeeded: Array<{ id: string; url?: string; costUsd?: number }> = [];
  const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
  const mp4Bytes = Buffer.from("00000018667479706d703432", "hex");

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    if (init?.method === "POST") {
      posts.push(url);
      if (url.endsWith("/images/generations")) {
        return Response.json({ id: "task_scene_1" });
      }
      if (url.endsWith("/videos/generations")) {
        return Response.json({ id: "task_mc_1" });
      }
    }
    if (url.endsWith("/tasks/task_scene_1")) {
      return Response.json({
        id: "task_scene_1",
        status: "completed",
        usage: { credits: 25 },
        output: { image_urls: ["https://file.deepytb.com/reapi/tasks/task_scene_1/0.png"] },
      });
    }
    if (url === "https://file.deepytb.com/reapi/tasks/task_scene_1/0.png") {
      return new Response(pngBytes, { headers: { "Content-Type": "image/png" } });
    }
    if (url.endsWith("/tasks/task_mc_1")) {
      return Response.json({
        id: "task_mc_1",
        status: "completed",
        usage: { credits: 252 },
        output: { video_urls: ["https://file.deepytb.com/reapi/tasks/task_mc_1/0.mp4"] },
      });
    }
    if (url === "https://file.deepytb.com/reapi/tasks/task_mc_1/0.mp4") {
      return new Response(mp4Bytes, { headers: { "Content-Type": "video/mp4" } });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const scene = await generateReapiMotionControlSceneFrameBuffer(
    {
      sourceFrameUrl,
      referenceImageUrls: [photo1],
      aspectRatio: "9:16",
      onOperationCreated: async (id) => {
        created.push(id);
      },
      onOperationSucceeded: async (id, url, usage) => {
        succeeded.push({ id, url, costUsd: usage?.costUsd });
      },
    },
    { apiKey: "test-key", fetchImpl, pollIntervalMs: 1 },
  );
  assert.deepEqual(scene.buffer, pngBytes);
  assert.deepEqual(posts, ["https://api.reapi.ai/v1/images/generations"]);
  assert.deepEqual(created, ["task_scene_1"]);
  assert.equal(succeeded[0]?.costUsd, 0.025);

  // Resume an already-submitted video task: ZERO new POSTs!
  const video = await generateReapiMotionControlVideoBuffer(
    {
      sceneFrameUrl,
      drivingVideoUrl,
      generateAudio: false,
      providerOperationId: "task_mc_1",
      onOperationCreated: async () => {
        throw new Error("must not submit a second time when recovering");
      },
      onOperationSucceeded: async (id, url, usage) => {
        succeeded.push({ id, url, costUsd: usage?.costUsd });
      },
    },
    { apiKey: "test-key", fetchImpl, pollIntervalMs: 1 },
  );
  assert.deepEqual(video, mp4Bytes);
  assert.equal(posts.length, 1);
  assert.equal(succeeded[1]?.costUsd, 0.252);
});

test("untrusted output host and moderation rejections fail closed", async () => {
  await assert.rejects(
    () =>
      generateReapiMotionControlVideoBuffer(
        {
          sceneFrameUrl,
          drivingVideoUrl,
          providerOperationId: "task_untrusted",
          onOperationCreated: async () => {},
          onOperationSucceeded: async () => {},
        },
        {
          apiKey: "test-key",
          pollIntervalMs: 1,
          fetchImpl: async () =>
            Response.json({
              id: "task_untrusted",
              status: "completed",
              output: { video_urls: ["https://evil.example/0.mp4"] },
            }),
        },
      ),
    ProviderOutputCollectionError,
  );

  await assert.rejects(
    () =>
      generateReapiMotionControlSceneFrameBuffer(
        {
          sourceFrameUrl,
          referenceImageUrls: [photo1],
          aspectRatio: "9:16",
          onOperationCreated: async () => {},
          onOperationSucceeded: async () => {},
        },
        {
          apiKey: "test-key",
          pollIntervalMs: 1,
          fetchImpl: async () =>
            Response.json({ error: { code: 80006, message: "blocked" } }, { status: 400 }),
        },
      ),
    (err: unknown) =>
      err instanceof ProviderOperationTerminalError &&
      err.code === "PROVIDER_CONTENT_MODERATION",
  );
});

test("padShortMotionControlVideo pads shorter video stream (2.17s video / 2.73s audio) to >= 3.0s video track", async (t) => {
  const kamilePath = resolve(process.cwd(), "public/explore/talking-head-references/v1/talking-kamile-car-what.mp4");
  if (!existsSync(kamilePath)) {
    t.skip("local kamile-car-what fixture absent");
    return;
  }
  const padded = await padShortMotionControlVideo(readFileSync(kamilePath), 2.73, 3.1, true);
  const dir = await mkdtemp(join(tmpdir(), "ugc-mc-pad-test-"));
  try {
    const out = join(dir, "padded.mp4");
    await writeFile(out, padded);
    const { stdout } = await execFileAsync(
      process.env.FFPROBE_PATH || "ffprobe",
      [
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        out,
      ],
      { timeout: 15_000, windowsHide: true },
    );
    const videoStreamDuration = Number.parseFloat(stdout.trim());
    assert.ok(
      Number.isFinite(videoStreamDuration) && videoStreamDuration >= 3.0,
      `Expected padded video stream >= 3.0s, got ${videoStreamDuration}`,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("motion control preserves sanitized error details, detects non-402 balance failures, and clamps 429 Retry-After", async () => {
  const apiKey = "reapi-mc-secret-key";

  // HTTP 400 preserves redacted/truncated provider message.
  await assert.rejects(
    generateReapiMotionControlSceneFrameBuffer(
      {
        sourceFrameUrl,
        referenceImageUrls: [photo1],
        aspectRatio: "9:16",
        onOperationCreated: async () => {},
        onOperationSucceeded: async () => {},
      },
      {
        apiKey,
        pollIntervalMs: 1,
        fetchImpl: async () =>
          Response.json(
            { error: { message: `Image ratio unsupported with ${apiKey} ${"q".repeat(500)}` } },
            { status: 400 },
          ),
      },
    ),
    (err: unknown) =>
      err instanceof Error &&
      (err as { code?: string }).code === "reapi_http_400" &&
      err.message.includes("Image ratio unsupported with [redacted]") &&
      !err.message.includes(apiKey) &&
      err.message.length <= 440,
  );

  // Terminal failed tasks in Stage 1 and Stage 2 preserve sanitized detail.
  await assert.rejects(
    generateReapiMotionControlVideoBuffer(
      {
        sceneFrameUrl,
        drivingVideoUrl,
        providerOperationId: "task_failed_detail",
        onOperationCreated: async () => {},
        onOperationSucceeded: async () => {},
      },
      {
        apiKey,
        pollIntervalMs: 1,
        fetchImpl: async () =>
          Response.json({
            id: "task_failed_detail",
            status: "failed",
            error: { message: `Driving clip unreadable for ${apiKey}` },
          }),
      },
    ),
    (err: unknown) =>
      err instanceof ProviderOperationTerminalError &&
      err.message.includes("Driving clip unreadable for [redacted]") &&
      !err.message.includes(apiKey),
  );

  // Non-402 HTTP error with balance exhaustion body sets code = insufficient_credits.
  await assert.rejects(
    generateReapiMotionControlVideoBuffer(
      {
        sceneFrameUrl,
        drivingVideoUrl,
        onOperationCreated: async () => {},
        onOperationSucceeded: async () => {},
      },
      {
        apiKey,
        pollIntervalMs: 1,
        fetchImpl: async () =>
          Response.json({ error: { message: "Your credit balance is too low." } }, { status: 403 }),
      },
    ),
    (err: unknown) =>
      err instanceof Error && (err as { code?: string }).code === "insufficient_credits",
  );

  // HTTP 429 parses numeric Retry-After clamped to [5, 300].
  for (const [retryHeader, expected] of [["1", 5], ["60", 60], ["600", 300]] as const) {
    await assert.rejects(
      generateReapiMotionControlSceneFrameBuffer(
        {
          sourceFrameUrl,
          referenceImageUrls: [photo1],
          aspectRatio: "9:16",
          onOperationCreated: async () => {},
          onOperationSucceeded: async () => {},
        },
        {
          apiKey,
          pollIntervalMs: 1,
          fetchImpl: async () =>
            new Response(JSON.stringify({ message: "Too many requests" }), {
              status: 429,
              headers: { "content-type": "application/json", "retry-after": retryHeader },
            }),
        },
      ),
      (err: unknown) =>
        err instanceof Error &&
        (err as { code?: string }).code === "reapi_http_429" &&
        (err as { retryAfterSeconds?: number }).retryAfterSeconds === expected,
    );
  }
});
