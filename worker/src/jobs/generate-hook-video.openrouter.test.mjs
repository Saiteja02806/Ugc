import assert from "node:assert/strict";
import { after, afterEach, mock, test } from "node:test";

const initialKey = process.env.OPENROUTER_API_KEY;
process.env.OPENROUTER_API_KEY = "worker-test-key";
const video = Buffer.from([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109]);
let uploaded;
mock.module("../../dist/lib/storage.js", { namedExports: {
  getStoredObject: async () => null,
  uploadBufferToStorage: async (input) => { uploaded = input; return { key: input.key, url: `https://storage.example.com/${input.key}` }; },
} });
const { runGenerateHookVideoJob } = await import("../../dist/jobs/generate-hook-video.js");
afterEach(() => mock.restoreAll());
after(() => { if (initialKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = initialKey; });
const job = { id: "job-1", input_json: {
  model: "seedance_2_5", provider: "openrouter", promptMode: "direct",
  hookIdea: "A cup beside a sunny window", aspectRatio: "9:16", durationSeconds: 5,
  resolution: "720p", projectId: "ai-studio", userId: "user-1", videoId: "video-1",
} };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function context(existing = null, expectedProvider = "openrouter") {
  let operation = existing;
  const events = [];
  const store = {
    getGenerationProviderOperation: async ({ operationKey }) => operationKey === "primary-higgsfield" ? null : operation,
    reserveGenerationProviderOperation: async (input) => {
      assert.equal(input.provider, expectedProvider); assert.equal(input.operationKey, `primary-${expectedProvider}`);
      const shouldSubmit = !operation;
      operation ??= { provider: expectedProvider, status: "reserved", provider_operation_id: null, output_url: null, metadata: input.metadata };
      return { operation, shouldSubmit };
    },
    markGenerationProviderSubmitted: async (input) => { events.push("save-id"); Object.assign(operation, { status: "submitted", provider_operation_id: input.providerOperationId }); },
    markGenerationProviderSucceeded: async (input) => { events.push("save-provider-output"); Object.assign(operation, { status: "provider_succeeded", output_url: input.outputUrl, metadata: input.metadata }); },
    markGenerationOutputPersisted: async (input) => { events.push("save-stored-output"); Object.assign(operation, { status: "output_persisted", output_url: input.outputUrl, metadata: input.metadata }); },
    markGenerationProviderFailed: async (input) => { events.push("failed"); Object.assign(operation, { status: "failed", last_error_code: input.errorCode, retry_allowed: input.retryAllowed }); },
  };
  return { store, checkpoint: async () => {}, operation: () => operation, events };
}

test("the real worker submits OpenRouter, validates MP4, stores output and retains provider usage", async () => {
  const ctx = context();
  const requests = [];
  mock.method(globalThis, "fetch", async (url, init) => {
    requests.push({ url: String(url), method: init?.method ?? "GET" });
    assert.ok(String(url).startsWith("https://openrouter.ai/api/v1/"));
    if (String(url).endsWith("/key")) return json({ data: { limit_remaining: 100 } });
    if (init?.method === "POST") return json({ id: "accepted-id" }, 202);
    if (String(url).includes("/content")) {
      assert.equal(ctx.operation().status, "provider_succeeded");
      return new Response(video, { headers: { "content-type": "video/mp4" } });
    }
    assert.equal(ctx.operation().provider_operation_id, "accepted-id");
    return json({ status: "completed", generation_id: "provider-generation", usage: { cost: 1.1556 } });
  });
  const result = await runGenerateHookVideoJob(job, ctx);
  assert.equal(result.provider, "openrouter"); assert.equal(result.durationSeconds, 5);
  assert.equal(result.url, "https://storage.example.com/videos/hooks/user-1/ai-studio/video-1.mp4");
  assert.deepEqual(uploaded.buffer, video);
  assert.deepEqual(ctx.events, ["save-id", "save-provider-output", "save-stored-output"]);
  assert.equal(ctx.operation().metadata.providerCostUsd, 1.1556);
  assert.equal(ctx.operation().metadata.generationId, "provider-generation");
  assert.equal(requests.filter((request) => request.method === "POST").length, 1);
});

test("new MCP Omni jobs keep 3–10-second limits, their optional portrait, and OpenRouter recovery", async () => {
  for (const [duration, image] of [[3, undefined], [10, "https://storage.example.com/creator.png"]]) {
    const ctx = context();
    let posts = 0;
    const input = { ...job, input_json: { ...job.input_json, model: "google_omni", durationSeconds: duration,
      ...(image ? { avatarImageUrl: image } : {}) } };
    mock.method(globalThis, "fetch", async (url, init) => {
      const endpoint = String(url);
      assert.ok(endpoint.startsWith("https://openrouter.ai/api/v1/"));
      if (endpoint.endsWith("/key")) return json({ data: { limit_remaining: 100 } });
      if (init?.method === "POST") {
        posts++;
        const payload = JSON.parse(init.body);
        assert.equal(payload.model, "google/gemini-omni-1.1-flash");
        assert.equal(payload.duration, duration);
        assert.equal(payload.resolution, "720p");
        assert.equal(payload.aspect_ratio, "9:16");
        assert.equal(payload.generate_audio, true);
        assert.deepEqual(payload.input_references, image ? [{ type: "image_url", image_url: { url: image } }] : undefined);
        return json({ id: "accepted-omni" }, 202);
      }
      return endpoint.includes("/content")
        ? new Response(video, { headers: { "content-type": "video/mp4" } })
        : json({ status: "completed" });
    });
    const output = await runGenerateHookVideoJob(input, ctx);
    assert.equal(output.provider, "openrouter");
    assert.equal(output.durationSeconds, duration);
    await runGenerateHookVideoJob(input, ctx);
    assert.equal(posts, 1);
    mock.restoreAll();
  }
});

test("the real worker forwards Create voice/video guidance only to OpenRouter and keeps it in the recovery fingerprint", async () => {
  const ctx = context(), references = {
    referenceImageUrls: ["https://storage.example.com/creator.png"],
    referenceAudioUrls: ["https://storage.example.com/voice.mp3"],
    referenceVideoUrl: "https://storage.example.com/recording.mp4", referenceVideoDurationSeconds: 30,
  };
  let posts = 0;
  mock.method(globalThis, "fetch", async (url, init) => {
    assert.ok(String(url).startsWith("https://openrouter.ai/api/v1/"));
    if (String(url).endsWith("/key")) return json({ data: { limit_remaining: 100 } });
    if (init?.method === "POST") {
      posts++;
      const body = JSON.parse(init.body);
      assert.deepEqual(body.input_references, [
        { type: "image_url", image_url: { url: references.referenceImageUrls[0] } },
        { type: "audio_url", audio_url: { url: references.referenceAudioUrls[0] } },
        { type: "video_url", video_url: { url: references.referenceVideoUrl } },
      ]);
      assert.equal(body.generate_audio, true);
      assert.equal(body.demoAssetId, undefined); assert.equal(body.backgroundAssetId, undefined);
      return json({ id: "reference-id" }, 202);
    }
    return String(url).includes("/content") ? new Response(video, { headers: { "content-type": "video/mp4" } }) : json({ status: "completed" });
  });
  const withReferences = { ...job, input_json: { ...job.input_json, ...references } };
  const result = await runGenerateHookVideoJob(withReferences, ctx);
  assert.equal(result.provider, "openrouter");
  assert.equal(posts, 1);
  // The accepted operation is recoverable without uploading or paying again.
  await runGenerateHookVideoJob(withReferences, ctx);
  assert.equal(posts, 1);
});

test("a transient poll failure resumes the same accepted OpenRouter operation on worker retry", async () => {
  const ctx = context();
  let posts = 0;
  mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url).endsWith("/key")) return json({ data: {} });
    if (init?.method === "POST") { posts++; return json({ id: "accepted-id" }, 202); }
    return json({ error: { message: "Temporarily unavailable" } }, 500);
  });
  for (let i = 0; i < 2; i++) {
    await assert.rejects(runGenerateHookVideoJob(job, ctx), (error) => error.code === "provider_operation_pending");
  }
  assert.equal(posts, 1); assert.equal(ctx.operation().provider_operation_id, "accepted-id");
});

test("worker moderation failures become non-retryable without falling back to a paid provider", async () => {
  const ctx = context({ provider: "openrouter", status: "submitted", provider_operation_id: "accepted-id", output_url: null, metadata: {} });
  let requests = 0;
  mock.method(globalThis, "fetch", async (_url, init) => { assert.notEqual(init?.method, "POST"); requests++; return json({ status: "failed", error: "Content policy violation" }); });
  await assert.rejects(runGenerateHookVideoJob(job, ctx), (error) => error.code === "PROVIDER_CONTENT_MODERATION");
  assert.equal(requests, 1); assert.equal(ctx.operation().last_error_code, "PROVIDER_CONTENT_MODERATION");
  assert.equal(ctx.operation().retry_allowed, false);
});

test("WAN's historical OpenRouter path preserves a three-second image hook and persists its result", async () => {
  const ctx = context(); let posts = 0;
  mock.method(globalThis, "fetch", async (url, init) => {
    assert.ok(String(url).startsWith("https://openrouter.ai/api/v1/"));
    if (String(url).endsWith("/key")) return json({ data: { limit_remaining: 10 } });
    if (init?.method === "POST") {
      posts++; const request = JSON.parse(init.body);
      assert.equal(request.model, "alibaba/wan-3.0"); assert.equal(request.duration, 3); assert.equal(request.resolution, "1080p");
      assert.deepEqual(request.input_references, [{ type: "image_url", image_url: { url: "https://storage.example.com/creator.png" } }]);
      return json({ id: "wan-accepted" }, 202);
    }
    return String(url).includes("/content") ? new Response(video, { headers: { "content-type": "video/mp4" } }) : json({ status: "completed", usage: { cost: 0.51 } });
  });
  const wanJob = { ...job, input_json: { ...job.input_json, model: "wan_3_0", durationSeconds: 3, resolution: "1080p", referenceImageUrls: ["https://storage.example.com/creator.png"] } };
  const result = await runGenerateHookVideoJob(wanJob, ctx);
  assert.equal(result.provider, "openrouter"); assert.equal(result.durationSeconds, 3); assert.equal(result.resolution, "1080p");
  assert.equal(result.url, "https://storage.example.com/videos/hooks/user-1/ai-studio/video-1.mp4");
  assert.equal(ctx.operation().metadata.providerCostUsd, 0.51);
  assert.deepEqual(ctx.events, ["save-id", "save-provider-output", "save-stored-output"]);
  await runGenerateHookVideoJob(wanJob, ctx);
  assert.equal(posts, 1);
});

test("WAN recovers polling failures using the accepted ID and never submits again", async () => {
  const ctx = context(); let posts = 0;
  mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url).endsWith("/key")) return json({ data: {} });
    if (init?.method === "POST") { posts++; return json({ id: "pending-wan" }, 202); }
    return json({ error: "Provider temporarily unavailable" }, 500);
  });
  const wanJob = { ...job, input_json: { ...job.input_json, model: "wan_3_0", durationSeconds: 2 } };
  for (let i = 0; i < 2; i++) await assert.rejects(runGenerateHookVideoJob(wanJob, ctx), error => error.code === "provider_operation_pending");
  assert.equal(posts, 1); assert.equal(ctx.operation().provider_operation_id, "pending-wan");
});

test("historical OpenRouter WAN invalid duration and unsupported timed references reject before provider access", async () => {
  mock.method(globalThis, "fetch", async () => assert.fail("must reject before provider access"));
  for (const patch of [{ durationSeconds: 1 }, { referenceAudioUrls: ["https://storage.example.com/voice.mp3"] }, { referenceVideoUrl: "https://storage.example.com/demo.mp4", referenceVideoDurationSeconds: 2 }]) {
    await assert.rejects(runGenerateHookVideoJob({ ...job, input_json: { ...job.input_json, model: "wan_3_0", ...patch } }, context()));
  }
});

test("WAN's real Runway worker path sends images, audio and video together and resumes the accepted task", async () => {
  const initialSecret = process.env.RUNWAYML_API_SECRET;
  process.env.RUNWAYML_API_SECRET = "dummy-wan-worker-test-key";
  const ctx = context(null, "runway"); let posts = 0;
  const references = { referenceImageUrls: ["https://storage.example.com/image.png"],
    referenceAudioUrls: ["https://storage.example.com/audio.mp3"], referenceAudioDurationSeconds: [15],
    referenceVideoUrl: "https://storage.example.com/video.mp4", referenceVideoDurationSeconds: 15 };
  mock.method(globalThis, "fetch", async (url, init) => {
    const raw = String(url);
    assert.ok(raw.startsWith("https://api.dev.runwayml.com/") || raw.startsWith("https://storage.example.com/"));
    if (raw.includes("/organization/usage")) return json({ results: [{ usedCredits: [] }] });
    if (raw.endsWith("/organization")) return json({ usage: { models: {} } });
    if (init?.method === "POST") {
      posts++; assert.ok(raw.endsWith("/text_to_video"));
      const body = JSON.parse(init.body);
      assert.equal(body.model, "wan3"); assert.equal(body.duration, 3); assert.equal(body.ratio, "720:1280");
      assert.deepEqual(body.references, [{ uri: references.referenceImageUrls[0] }]);
      assert.deepEqual(body.referenceAudio, [{ type: "audio", uri: references.referenceAudioUrls[0] }]);
      assert.deepEqual(body.referenceVideos, [{ type: "video", uri: references.referenceVideoUrl }]);
      return json({ id: "wan-reference-task" });
    }
    if (raw.endsWith("/tasks/wan-reference-task")) {
      assert.equal(ctx.operation().provider_operation_id, "wan-reference-task");
      return json({ id: "wan-reference-task", status: "SUCCEEDED", output: ["https://storage.example.com/wan-result.mp4"] });
    }
    assert.ok(["provider_succeeded", "output_persisted"].includes(ctx.operation().status));
    return new Response(video, { headers: { "content-type": "video/mp4" } });
  });
  try {
    const wanJob = { ...job, input_json: { ...job.input_json, ...references, model: "wan_3_0", provider: "runway", durationSeconds: 3 } };
    const output = await runGenerateHookVideoJob(wanJob, ctx);
    assert.equal(output.provider, "runway"); assert.equal(output.durationSeconds, 3);
    assert.equal(ctx.operation().metadata.durationSeconds, 3);
    assert.deepEqual(ctx.events, ["save-id", "save-provider-output", "save-stored-output"]);
    await runGenerateHookVideoJob(wanJob, ctx);
    assert.equal(posts, 1, "Retry must reuse the accepted task rather than issue another paid generation");
  } finally {
    if (initialSecret === undefined) delete process.env.RUNWAYML_API_SECRET;
    else process.env.RUNWAYML_API_SECRET = initialSecret;
  }
});
