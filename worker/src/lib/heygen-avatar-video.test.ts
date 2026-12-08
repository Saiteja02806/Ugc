import assert from "node:assert/strict";
import test from "node:test";

import {
  ProviderInsufficientCreditsError,
  ProviderOperationPollingError,
  ProviderOperationTerminalError,
  ProviderOutputCollectionError,
  ProviderRequestNotSubmittedError,
} from "./generation-provider.js";
import {
  buildHeyGenAvatar6Request,
  estimateHeyGenAvatar6CostUsd,
  generateHeyGenAvatar6VideoBuffer,
  HEYGEN_AVATAR_6_TURBO_MODEL,
  HeyGenApiError,
  mapExpressivenessToHeyGenV3,
} from "./heygen-avatar-video.js";

const SAMPLE_MP4 = Buffer.from([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 1]);

test("mapExpressivenessToHeyGenV3 and estimateHeyGenAvatar6CostUsd follow HeyGen v3 schema & pricing", () => {
  assert.equal(mapExpressivenessToHeyGenV3("low"), "less");
  assert.equal(mapExpressivenessToHeyGenV3("medium"), "default");
  assert.equal(mapExpressivenessToHeyGenV3("high"), "default");
  assert.equal(mapExpressivenessToHeyGenV3(undefined), "default");

  assert.equal(estimateHeyGenAvatar6CostUsd(15, "1080p"), 0.75);
  assert.equal(estimateHeyGenAvatar6CostUsd(20, "1080p"), 1);
  assert.equal(estimateHeyGenAvatar6CostUsd(10, "2K"), 0.875);
});

test("buildHeyGenAvatar6Request emits exact HeyGen v3 payload and validates media URLs & duration", () => {
  const payload = buildHeyGenAvatar6Request({
    imageUrl: "https://storage.googleapis.com/bucket/portrait.jpg",
    audioUrl: "https://storage.googleapis.com/bucket/speech.mp3",
    durationSeconds: 15,
    prompt: "x".repeat(1_500),
    resolution: "2K",
    motionExpressiveness: "low",
  });

  assert.equal(payload.model, HEYGEN_AVATAR_6_TURBO_MODEL);
  assert.equal(payload.model, "heygen-avatar-6-turbo");
  assert.deepEqual(payload.reference_images, [
    { type: "url", url: "https://storage.googleapis.com/bucket/portrait.jpg" },
  ]);
  assert.deepEqual(payload.audio, {
    type: "url",
    url: "https://storage.googleapis.com/bucket/speech.mp3",
  });
  assert.equal(payload.resolution, "2k");
  assert.equal(payload.motion_prompt.length, 1_200);
  assert.equal(payload.motion_expressiveness, "less");

  const defaultPayload = buildHeyGenAvatar6Request({
    imageUrl: "https://storage.googleapis.com/bucket/portrait.jpg",
    audioUrl: "https://storage.googleapis.com/bucket/speech.mp3",
    durationSeconds: 8,
    motionExpressiveness: "high",
  });
  assert.equal(defaultPayload.resolution, "1080p");
  assert.equal(defaultPayload.motion_expressiveness, "default");

  for (const bad of [
    { imageUrl: "http://insecure.example/a.jpg", audioUrl: "https://ok.example/a.mp3", durationSeconds: 5 },
    { imageUrl: "https://user:pass@ok.example/a.jpg", audioUrl: "https://ok.example/a.mp3", durationSeconds: 5 },
    { imageUrl: "data:image/png;base64,AAAA", audioUrl: "https://ok.example/a.mp3", durationSeconds: 5 },
    { imageUrl: "https://ok.example/a.jpg", audioUrl: "ftp://ok.example/a.mp3", durationSeconds: 5 },
    { imageUrl: "https://ok.example/a.jpg", audioUrl: "https://ok.example/a.mp3", durationSeconds: 0 },
    { imageUrl: "https://ok.example/a.jpg", audioUrl: "https://ok.example/a.mp3", durationSeconds: 121 },
  ]) {
    assert.throws(() => buildHeyGenAvatar6Request(bad), ProviderRequestNotSubmittedError);
  }
});

test("generateHeyGenAvatar6VideoBuffer submits once, polls until completed, and downloads CDN without leaking x-api-key", async () => {
  const apiKey = "hg-secret-test-key-1234";
  const calls: Array<{ url: string; method: string; headers: Headers; body?: unknown }> = [];
  const createdIds: string[] = [];
  const succeeded: Array<{ id: string; url?: string; usage?: { costUsd?: number; generationId?: string } }> = [];
  let pollCount = 0;

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method,
      headers,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });

    if (url === "https://api.heygen.com/v3/models/avatars" && method === "POST") {
      assert.equal(headers.get("x-api-key"), apiKey);
      return new Response(JSON.stringify({ data: { video_id: "hg-vid-99", status: "pending" } }), {
        status: 202,
        headers: { "content-type": "application/json" },
      });
    }
    if (url === "https://api.heygen.com/v3/models/videos/hg-vid-99" && method === "GET") {
      assert.equal(headers.get("x-api-key"), apiKey);
      pollCount += 1;
      if (pollCount === 1) {
        return new Response(JSON.stringify({ data: { video_id: "hg-vid-99", status: "processing" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          data: {
            video_id: "hg-vid-99",
            status: "completed",
            video_url: "https://files.heygen.ai/v3/output/hg-vid-99.mp4?sig=fresh",
            duration: 15,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url === "https://files.heygen.ai/v3/output/hg-vid-99.mp4?sig=fresh" && method === "GET") {
      assert.equal(headers.get("x-api-key"), null, "x-api-key must NEVER be sent to CDN downloads");
      assert.equal(headers.get("authorization"), null);
      return new Response(SAMPLE_MP4, {
        status: 200,
        // Live HeyGen CDN serves MP4 outputs with binary/octet-stream.
        headers: { "content-type": "binary/octet-stream" },
      });
    }
    throw new Error(`Unexpected fetch: ${method} ${url}`);
  };

  const buffer = await generateHeyGenAvatar6VideoBuffer(
    {
      imageUrl: "https://storage.googleapis.com/bucket/portrait.jpg",
      audioUrl: "https://storage.googleapis.com/bucket/voice.mp3",
      durationSeconds: 14,
      prompt: "Natural authentic UGC creator speaking directly to camera.",
      resolution: "1080p",
      motionExpressiveness: "medium",
      onOperationCreated: async (id) => {
        createdIds.push(id);
      },
      onOperationSucceeded: async (id, outputUrl, usage) => {
        succeeded.push({ id, url: outputUrl, usage });
      },
    },
    { apiKey, fetchImpl, pollIntervalMs: 1 },
  );

  assert.deepEqual(buffer, SAMPLE_MP4);
  assert.deepEqual(createdIds, ["hg-vid-99"]);
  assert.equal(succeeded.length, 1);
  assert.equal(succeeded[0]!.id, "hg-vid-99");
  assert.equal(succeeded[0]!.url, "https://files.heygen.ai/v3/output/hg-vid-99.mp4?sig=fresh");
  assert.equal(succeeded[0]!.usage?.costUsd, 0.75);
  assert.equal(calls.filter((c) => c.method === "POST").length, 1);
  assert.equal(pollCount, 2);
});

test("generateHeyGenAvatar6VideoBuffer refreshes expired signed CDN URL on recovery without resubmitting POST", async () => {
  const apiKey = "hg-secret-refresh-key";
  let posts = 0;
  let polls = 0;
  let freshSucceededUrl = "";

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (method === "POST") {
      posts += 1;
      throw new Error("Must never resubmit POST during recovery");
    }
    if (url === "https://files.heygen.ai/v3/output/expired.mp4") {
      return new Response("Expired", { status: 403, statusText: "Forbidden" });
    }
    if (url === "https://api.heygen.com/v3/models/videos/hg-vid-resume") {
      polls += 1;
      return new Response(
        JSON.stringify({
          data: {
            video_id: "hg-vid-resume",
            status: "completed",
            video_url: "https://files.heygen.ai/v3/output/refreshed.mp4",
            duration: 10,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url === "https://files.heygen.ai/v3/output/refreshed.mp4") {
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("x-api-key"), null);
      return new Response(SAMPLE_MP4, {
        status: 200,
        headers: { "content-type": "video/mp4" },
      });
    }
    throw new Error(`Unexpected fetch: ${method} ${url}`);
  };

  const buffer = await generateHeyGenAvatar6VideoBuffer(
    {
      imageUrl: "https://storage.googleapis.com/bucket/portrait.jpg",
      audioUrl: "https://storage.googleapis.com/bucket/voice.mp3",
      durationSeconds: 10,
      providerOperationId: "hg-vid-resume",
      providerOutputUrl: "https://files.heygen.ai/v3/output/expired.mp4",
      onOperationCreated: async () => {
        assert.fail("must not re-create operation");
      },
      onOperationSucceeded: async (_id, url) => {
        freshSucceededUrl = url ?? "";
      },
    },
    { apiKey, fetchImpl, pollIntervalMs: 1 },
  );

  assert.deepEqual(buffer, SAMPLE_MP4);
  assert.equal(posts, 0);
  assert.equal(polls, 1);
  assert.equal(freshSucceededUrl, "https://files.heygen.ai/v3/output/refreshed.mp4");
});

test("generateHeyGenAvatar6VideoBuffer blocks SSRF CDN URLs and classifies credits, 429 Retry-After, 4xx, and moderation", async () => {
  const apiKey = "hg-secret-leak-guard-9999";

  // 1. SSRF / untrusted video_url rejected before download
  const blockedFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/models/videos/")) {
      return new Response(
        JSON.stringify({
          data: { status: "completed", video_url: "http://169.254.169.254/latest/meta-data/" },
        }),
        { status: 200 },
      );
    }
    assert.fail(`SSRF host must never be fetched: ${url}`);
  };
  await assert.rejects(
    () =>
      generateHeyGenAvatar6VideoBuffer(
        {
          imageUrl: "https://storage.googleapis.com/bucket/p.jpg",
          audioUrl: "https://storage.googleapis.com/bucket/a.mp3",
          durationSeconds: 5,
          providerOperationId: "hg-ssrf",
          onOperationCreated: async () => {},
          onOperationSucceeded: async () => {
            assert.fail("must not mark untrusted URL succeeded");
          },
        },
        { apiKey, fetchImpl: blockedFetch, pollIntervalMs: 1 },
      ),
    (error: unknown) => error instanceof ProviderOutputCollectionError,
  );

  // 2. HTTP 402 / insufficient_credit on submit -> HeyGenApiError with code "insufficient_credits" & key redacted
  const creditFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        error: {
          code: "insufficient_credit",
          message: `Your account has 5 credits but this video requires 10 credits. key=${apiKey}`,
        },
      }),
      { status: 402, headers: { "content-type": "application/json" } },
    );
  await assert.rejects(
    () =>
      generateHeyGenAvatar6VideoBuffer(
        {
          imageUrl: "https://storage.googleapis.com/bucket/p.jpg",
          audioUrl: "https://storage.googleapis.com/bucket/a.mp3",
          durationSeconds: 10,
          onOperationCreated: async () => {},
          onOperationSucceeded: async () => {},
        },
        { apiKey, fetchImpl: creditFetch },
      ),
    (error: unknown) =>
      error instanceof HeyGenApiError &&
      error.status === 402 &&
      error.code === "insufficient_credits" &&
      !error.message.includes(apiKey),
  );

  // 3. HTTP 429 parses clamped Retry-After
  const rateLimitFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ error: { code: "rate_limit_exceeded", message: "Slow down" } }), {
      status: 429,
      headers: { "retry-after": "45" },
    });
  await assert.rejects(
    () =>
      generateHeyGenAvatar6VideoBuffer(
        {
          imageUrl: "https://storage.googleapis.com/bucket/p.jpg",
          audioUrl: "https://storage.googleapis.com/bucket/a.mp3",
          durationSeconds: 10,
          onOperationCreated: async () => {},
          onOperationSucceeded: async () => {},
        },
        { apiKey, fetchImpl: rateLimitFetch },
      ),
    (error: unknown) =>
      error instanceof HeyGenApiError && error.status === 429 && error.retryAfterSeconds === 45,
  );

  // 4. Permanent HTTP 401 records heygen_http_401 and redacts apiKey
  const authFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ message: `Unauthorized api key ${apiKey}` }), { status: 401 });
  await assert.rejects(
    () =>
      generateHeyGenAvatar6VideoBuffer(
        {
          imageUrl: "https://storage.googleapis.com/bucket/p.jpg",
          audioUrl: "https://storage.googleapis.com/bucket/a.mp3",
          durationSeconds: 10,
          onOperationCreated: async () => {},
          onOperationSucceeded: async () => {},
        },
        { apiKey, fetchImpl: authFetch },
      ),
    (error: unknown) =>
      error instanceof HeyGenApiError &&
      error.status === 401 &&
      error.code === "heygen_http_401" &&
      !error.message.includes(apiKey),
  );

  // 5. Terminal poll moderation -> PROVIDER_CONTENT_MODERATION; balance -> ProviderInsufficientCreditsError
  const moderationFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        data: {
          status: "failed",
          failure_code: "content_policy_violation",
          failure_message: "Blocked by safety review",
        },
      }),
      { status: 200 },
    );
  await assert.rejects(
    () =>
      generateHeyGenAvatar6VideoBuffer(
        {
          imageUrl: "https://storage.googleapis.com/bucket/p.jpg",
          audioUrl: "https://storage.googleapis.com/bucket/a.mp3",
          durationSeconds: 5,
          providerOperationId: "hg-mod",
          onOperationCreated: async () => {},
          onOperationSucceeded: async () => {},
        },
        { apiKey, fetchImpl: moderationFetch, pollIntervalMs: 1 },
      ),
    (error: unknown) =>
      error instanceof ProviderOperationTerminalError && error.code === "PROVIDER_CONTENT_MODERATION",
  );

  const pollCreditsFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        data: {
          status: "failed",
          failure_code: "insufficient_credit",
          failure_message: "Your account has 2 credits but this video requires 10 credits.",
        },
      }),
      { status: 200 },
    );
  await assert.rejects(
    () =>
      generateHeyGenAvatar6VideoBuffer(
        {
          imageUrl: "https://storage.googleapis.com/bucket/p.jpg",
          audioUrl: "https://storage.googleapis.com/bucket/a.mp3",
          durationSeconds: 5,
          providerOperationId: "hg-low-cred",
          onOperationCreated: async () => {},
          onOperationSucceeded: async () => {},
        },
        { apiKey, fetchImpl: pollCreditsFetch, pollIntervalMs: 1 },
      ),
    (error: unknown) => error instanceof ProviderInsufficientCreditsError,
  );

  // 6. Unrecognized status -> ProviderOperationPollingError
  const unknownStatusFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ data: { status: "mystery_state" } }), { status: 200 });
  await assert.rejects(
    () =>
      generateHeyGenAvatar6VideoBuffer(
        {
          imageUrl: "https://storage.googleapis.com/bucket/p.jpg",
          audioUrl: "https://storage.googleapis.com/bucket/a.mp3",
          durationSeconds: 5,
          providerOperationId: "hg-unknown",
          onOperationCreated: async () => {},
          onOperationSucceeded: async () => {},
        },
        { apiKey, fetchImpl: unknownStatusFetch, pollIntervalMs: 1 },
      ),
    ProviderOperationPollingError,
  );
});
