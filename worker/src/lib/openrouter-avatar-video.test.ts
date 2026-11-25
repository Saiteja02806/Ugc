import assert from "node:assert/strict";
import test from "node:test";

import { RetryableJobError } from "../retryable-job-error.ts";
import {
  ProviderImageResponseError,
  ProviderInsufficientCreditsError,
  ProviderSubmissionUncertainError,
} from "./generation-provider.ts";
import {
  buildCutoutGreenScreenCacheKey,
  buildCutoutGreenScreenPortraitPrompt,
  buildOpenRouterAvatar6Request,
  buildReferenceScenePortraitCacheKey,
  CUTOUT_AVATAR_6_PROMPT,
  DEFAULT_AVATAR_6_PROMPT,
  detectImageMimeFromMagicBytes,
  estimateOpenRouterAvatar6CostUsd,
  generateCutoutGreenScreenPortraitBuffer,
  generateOpenRouterAvatar6VideoBuffer,
  inferAvatarMotionExpressiveness,
  OPENROUTER_HEYGEN_AVATAR_6_TURBO_MODEL,
} from "./openrouter-avatar-video.ts";
import {
  assertSafeOpenRouterRedirectUrl,
  downloadOpenRouterVideoContent,
} from "./openrouter-video.ts";
import type { SupabaseJobStore } from "./supabase.ts";
import {
  buildAvatarPrompt,
  isRetryableSyncPortraitError,
  persistSyncPortraitStageFailure,
  sanitizeAvatarOnCameraSceneCue,
} from "./talking-head-avatar-job.ts";

test("buildOpenRouterAvatar6Request produces exact OpenRouter heygen/heygen-avatar-6-turbo payload", () => {
  const req = buildOpenRouterAvatar6Request({
    imageUrl: "https://storage.example.test/portrait.jpg",
    audioUrl: "https://storage.example.test/hook.mp3",
    durationSeconds: 5.4,
    resolution: "1080p",
    motionExpressiveness: "high",
  });
  assert.equal(req.model, OPENROUTER_HEYGEN_AVATAR_6_TURBO_MODEL);
  assert.equal(req.resolution, "1080p");
  assert.equal(req.generate_audio, false);
  assert.deepEqual(req.input_references, [
    { type: "image_url", image_url: { url: "https://storage.example.test/portrait.jpg" } },
    { type: "audio_url", audio_url: { url: "https://storage.example.test/hook.mp3" } },
  ]);
  assert.deepEqual(req.provider_options, { motion_expressiveness: "high" });
  assert.equal(estimateOpenRouterAvatar6CostUsd(5.4, "1080p"), 0.27);
  assert.equal(estimateOpenRouterAvatar6CostUsd(8, "2K"), 0.7);
});

test("cutout green-screen prompt enforces wider shoulder green margin, green-shirt guard, and deterministic v2 cache key", () => {
  const prompt = buildCutoutGreenScreenPortraitPrompt(2);
  assert.match(prompt, /#00FF00/);
  assert.match(prompt, /10% wider/i);
  assert.match(prompt, /Never crop off either shoulder/i);
  assert.match(prompt, /Images 2 through 2/);
  assert.match(
    prompt,
    /If Image 1's clothing is bright, lime, or chroma-key green, shift the garment to a matte neutral charcoal, cream, or navy so clothing never matches the green backdrop\./,
  );

  const key1 = buildCutoutGreenScreenCacheKey("user_123", [Buffer.from("photoA")]);
  const key2 = buildCutoutGreenScreenCacheKey("user_123", [Buffer.from("photoA")]);
  const key3 = buildCutoutGreenScreenCacheKey("user_123", [Buffer.from("photoB")]);
  assert.equal(key1, key2);
  assert.notEqual(key1, key3);
  assert.match(key1, /^videos\/hooks\/user_123\/cutout-portraits\/v2\/[a-f0-9]{64}\.jpg$/);

  assert.equal(detectImageMimeFromMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "image/png");
  assert.equal(detectImageMimeFromMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])), "image/jpeg");
});

test("generateOpenRouterAvatar6VideoBuffer submits once, polls, and downloads via resumable OpenRouter flow", async () => {
  const fakeMp4 = Buffer.from("00000018667479706d703432000000006d70343269736f6d", "hex");
  const events: string[] = [];
  let createdId = "";
  let succeededCost = 0;

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    events.push(`${method} ${url}`);
    if (url.endsWith("/api/v1/key")) {
      return new Response(JSON.stringify({ data: { is_management_key: false, limit_remaining: 10 } }), { status: 200 });
    }
    if (method === "POST" && url.endsWith("/api/v1/videos")) {
      const body = JSON.parse(String(init?.body ?? "{}"));
      assert.equal(body.model, OPENROUTER_HEYGEN_AVATAR_6_TURBO_MODEL);
      return new Response(JSON.stringify({ id: "vid-avatar-6-test-1" }), { status: 200 });
    }
    if (url.endsWith("/api/v1/videos/vid-avatar-6-test-1")) {
      return new Response(
        JSON.stringify({ status: "completed", usage: { cost: 0.25 }, generation_id: "gen-1" }),
        { status: 200 },
      );
    }
    if (url.endsWith("/api/v1/videos/vid-avatar-6-test-1/content?index=0")) {
      return new Response(fakeMp4, { status: 200, headers: { "Content-Type": "video/mp4" } });
    }
    throw new Error(`Unexpected fetch: ${method} ${url}`);
  };

  const buffer = await generateOpenRouterAvatar6VideoBuffer(
    {
      imageUrl: "https://storage.example.test/portrait.jpg",
      audioUrl: "https://storage.example.test/hook.mp3",
      durationSeconds: 5,
      onOperationCreated: async (id) => {
        createdId = id;
      },
      onOperationSucceeded: async (_id, _url, usage) => {
        succeededCost = usage?.costUsd ?? 0;
      },
    },
    { apiKey: "sk-or-test-key", fetchImpl, pollIntervalMs: 1 },
  );

  assert.equal(createdId, "vid-avatar-6-test-1");
  assert.equal(succeededCost, 0.25);
  assert.deepEqual(buffer, fakeMp4);
  assert.equal(events.filter((e) => e.startsWith("POST ")).length, 1);
});

test("generateCutoutGreenScreenPortraitBuffer calls NB2.1 3:4 1K and detects JPEG magic bytes", async () => {
  const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(128, 0x11)]);
  const postedBodies: Record<string, unknown>[] = [];
  const fetchImpl: typeof fetch = async (_url, init) => {
    postedBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
    return new Response(
      JSON.stringify({
        id: "img-cutout-1",
        model: "google/gemini-nano-banana-2.1",
        choices: [
          {
            finish_reason: "stop",
            message: {
              images: [{ image_url: { url: `data:image/png;base64,${fakeJpeg.toString("base64")}` } }],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  const result = await generateCutoutGreenScreenPortraitBuffer(
    {
      influencerImages: [{ data: Buffer.from("abc").toString("base64"), mimeType: "image/jpeg" }],
    },
    { apiKey: "sk-or-test", fetchImpl },
  );

  assert.equal(result.contentType, "image/jpeg");
  assert.deepEqual(result.buffer, fakeJpeg);
  assert.deepEqual(postedBodies[0]?.image_config, {
    aspect_ratio: "3:4",
    image_size: "1K",
  });
});

test("inferAvatarMotionExpressiveness maps low, high, and default medium delivery styles accurately", () => {
  for (const style of [
    "calm and steady",
    "soft whisper to camera",
    "deadpan dry humor",
    "relaxed slow pacing",
    "subtle understated tone",
  ]) {
    assert.equal(inferAvatarMotionExpressiveness(style), "low", `Expected low for "${style}"`);
  }
  for (const style of [
    "excited creator reveal",
    "energetic and fast-paced",
    "urgent hype hook",
    "shocked bold punchy reaction",
    "expressive passionate animated delivery",
  ]) {
    assert.equal(inferAvatarMotionExpressiveness(style), "high", `Expected high for "${style}"`);
  }
  for (const style of [undefined, null, "", "   ", "natural conversational tone", "calm opening then excited reveal"]) {
    assert.equal(inferAvatarMotionExpressiveness(style), "medium", `Expected medium for "${String(style)}"`);
  }
});

test("buildReferenceScenePortraitCacheKey shares Stage 1 across 3-video batches and isolates aspect/ref/photo changes", () => {
  const photoA = Buffer.from("influencer-photo-a");
  const photoB = Buffer.from("influencer-photo-b");
  const k1 = buildReferenceScenePortraitCacheKey({
    userId: "user_42",
    referenceKey: "th-mathgpt-video-4",
    frameKey: "a".repeat(64),
    aspectRatio: "9:16",
    photoBuffers: [photoA],
  });
  const k2 = buildReferenceScenePortraitCacheKey({
    userId: "user_42",
    referenceKey: "th-mathgpt-video-4",
    frameKey: "a".repeat(64),
    aspectRatio: "9:16",
    photoBuffers: [photoA],
  });
  const kDiffAspect = buildReferenceScenePortraitCacheKey({
    userId: "user_42",
    referenceKey: "th-mathgpt-video-4",
    frameKey: "a".repeat(64),
    aspectRatio: "16:9",
    photoBuffers: [photoA],
  });
  const kDiffRef = buildReferenceScenePortraitCacheKey({
    userId: "user_42",
    referenceKey: "talking-car-story-full",
    frameKey: "a".repeat(64),
    aspectRatio: "9:16",
    photoBuffers: [photoA],
  });
  const kDiffPhoto = buildReferenceScenePortraitCacheKey({
    userId: "user_42",
    referenceKey: "th-mathgpt-video-4",
    frameKey: "a".repeat(64),
    aspectRatio: "9:16",
    photoBuffers: [photoB],
  });

  assert.equal(k1, k2);
  assert.match(k1, /^videos\/hooks\/user_42\/scene-portraits\/v1\/ref-9x16-[a-f0-9]{64}\.png$/);
  assert.notEqual(k1, kDiffAspect);
  assert.notEqual(k1, kDiffRef);
  assert.notEqual(k1, kDiffPhoto);
});

test("buildAvatarPrompt sanitizes cutaway wording, adds on-camera guard on non-cutout modes, and preserves cutout defaults", () => {
  const noCutawayGuard =
    "Stay continuously on the speaking presenter on camera; do not cut away to any phone, laptop, or app screen.";
  assert.equal(buildAvatarPrompt("full"), `${DEFAULT_AVATAR_6_PROMPT} ${noCutawayGuard}`);
  assert.equal(buildAvatarPrompt("cutout"), CUTOUT_AVATAR_6_PROMPT);

  const sceneGuidance = "Handheld front-seat car selfie in bright morning light, subtle nod while speaking.";
  assert.equal(sanitizeAvatarOnCameraSceneCue(sceneGuidance), sceneGuidance);

  const studlyDbPrompt =
    "Eye-level indoor kitchen counter shot in soft natural overhead light, casual loose t-shirt, hands casually busy with a simple everyday object at lower chest height while delivering deadpan advice straight to the lens. Unhurried, dry-humor expression with raised brows and natural conversational pauses before cutting cleanly into the laptop app walkthrough.";
  const sanitizedStudly = sanitizeAvatarOnCameraSceneCue(studlyDbPrompt);
  assert.match(sanitizedStudly, /Eye-level indoor kitchen counter shot in soft natural overhead light/);
  assert.match(sanitizedStudly, /natural conversational pauses\.$/);
  assert.doesNotMatch(sanitizedStudly, /cutting cleanly|laptop app walkthrough/i);

  const airlearnDbPrompt =
    "Tight close-up vertical handheld selfie in a brightly lit beige indoor room with a closed white door and air vent behind. Expressive dramatic frustration opening on camera looking straight into the lens, cutting cleanly to a quick overhead mobile app screen reveal, then snapping back to the same tight selfie angle for a punchy 1-second emotional reaction payoff.";
  const sanitizedAirlearn = sanitizeAvatarOnCameraSceneCue(airlearnDbPrompt);
  assert.match(sanitizedAirlearn, /brightly lit beige indoor room with a closed white door and air vent behind/);
  assert.match(sanitizedAirlearn, /looking straight into the lens\.$/);
  assert.doesNotMatch(sanitizedAirlearn, /cutting cleanly|screen reveal|snapping back/i);

  const mathGptDbPrompt =
    "Medium close-up indoor bedroom desk shot lit by warm desk light and subtle purple ambient LEDs behind. Casual oversized graphic tee, holding an attention-grabbing everyday prop in front of the chest at eye level. Direct confident eye contact and quick energetic hand pacing; return to the exact same room, angle, and lighting for the 3-second closing sign-off.";
  const sanitizedMathGpt = sanitizeAvatarOnCameraSceneCue(mathGptDbPrompt);
  assert.match(sanitizedMathGpt, /Direct confident eye contact and quick energetic hand pacing\.$/);
  assert.doesNotMatch(sanitizedMathGpt, /return to the exact same room|closing sign-off/i);

  // Pure cutaway-only cue becomes empty so buildAvatarPrompt omits an empty Scene & camera guidance label.
  assert.equal(sanitizeAvatarOnCameraSceneCue("Quick overhead mobile app screen reveal and app walkthrough."), "");
  const emptyScenePrompt = buildAvatarPrompt("talk_demo", undefined, {
    referenceScenePrompt: "Quick overhead mobile app screen reveal.",
  });
  assert.doesNotMatch(emptyScenePrompt, /Scene & camera guidance:/);
  assert.ok(emptyScenePrompt.includes(noCutawayGuard));

  const hookPrompt = buildAvatarPrompt("sandwich", "energetic and punchy", {
    referenceScenePrompt: airlearnDbPrompt,
    segmentRole: "hook",
  });
  assert.match(hookPrompt, /Delivery tone: energetic and punchy\./);
  assert.match(hookPrompt, /Scene & camera guidance: Tight close-up vertical handheld selfie/);
  assert.doesNotMatch(hookPrompt, /screen reveal|snapping back/i);
  assert.ok(hookPrompt.includes(noCutawayGuard));
  assert.doesNotMatch(hookPrompt, /Natural continuation back on camera/);

  const outroPrompt = buildAvatarPrompt("sandwich", "energetic and punchy", {
    referenceScenePrompt: sceneGuidance,
    segmentRole: "outro",
  });
  assert.match(outroPrompt, /Scene & camera guidance: Handheld front-seat car selfie/);
  assert.ok(outroPrompt.includes(noCutawayGuard));
  assert.match(outroPrompt, /Natural continuation back on camera after the app demo/);

  // Cutout mode must NEVER inject room/car scene guidance or non-cutout camera guard onto the green-screen prompt.
  const cutoutPrompt = buildAvatarPrompt("cutout", "calm", {
    referenceScenePrompt: sceneGuidance,
  });
  assert.match(cutoutPrompt, /#00FF00/);
  assert.match(cutoutPrompt, /Delivery tone: calm\./);
  assert.doesNotMatch(cutoutPrompt, /Scene & camera guidance:/);
  assert.ok(!cutoutPrompt.includes(noCutawayGuard));
});

test("Stage 1 sync Cutout portrait treats transient 5xx/429/408/timeout/socket failures as retryable while rejecting permanent 4xx and balance failures", async () => {
  const transientErrors: unknown[] = [
    Object.assign(new Error("OpenRouter cutout portrait generation failed with HTTP 500: Internal error"), { status: 500 }),
    Object.assign(new Error("OpenRouter cutout portrait generation failed with HTTP 502: Bad Gateway"), { status: 502 }),
    Object.assign(new Error("OpenRouter cutout portrait generation failed with HTTP 503: Service Unavailable"), { status: 503 }),
    Object.assign(new Error("OpenRouter cutout portrait generation failed with HTTP 504: Gateway Timeout"), { status: 504 }),
    Object.assign(new Error("OpenRouter cutout portrait generation failed with HTTP 429: Rate limit"), { status: 429 }),
    Object.assign(new Error("OpenRouter cutout portrait generation failed with HTTP 408: Timeout"), { status: 408 }),
    Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }),
    new TypeError("fetch failed", { cause: Object.assign(new Error("socket closed"), { code: "ECONNRESET" }) }),
  ];

  for (const error of transientErrors) {
    assert.equal(isRetryableSyncPortraitError(error), true, `Expected retryable for ${String(error)}`);
    const failedCalls: Array<{ retryAllowed: boolean; errorCode: string }> = [];
    let uncertainCalls = 0;
    const store = {
      async markGenerationProviderFailed(p: { retryAllowed: boolean; errorCode: string }) {
        failedCalls.push({ retryAllowed: p.retryAllowed, errorCode: p.errorCode });
      },
      async markGenerationProviderSubmissionUncertain() {
        uncertainCalls += 1;
      },
    } as unknown as SupabaseJobStore;

    await assert.rejects(
      persistSyncPortraitStageFailure({
        error,
        jobId: "job-cutout-1",
        operationKey: "th-avatar-cutout-portrait",
        store,
      }),
      (caught: unknown) =>
        caught instanceof RetryableJobError && !(caught instanceof ProviderSubmissionUncertainError),
    );
    assert.equal(uncertainCalls, 0);
    assert.equal(failedCalls.length, 1);
    assert.equal(failedCalls[0]?.retryAllowed, true);
  }

  // Permanent 4xx rejections must NOT retry.
  for (const status of [400, 401, 403, 404, 422]) {
    const err = Object.assign(new Error(`OpenRouter failed with HTTP ${status}`), { status });
    assert.equal(isRetryableSyncPortraitError(err), false);
    const failedCalls: Array<{ retryAllowed: boolean }> = [];
    let uncertainCalls = 0;
    const store = {
      async markGenerationProviderFailed(p: { retryAllowed: boolean }) {
        failedCalls.push({ retryAllowed: p.retryAllowed });
      },
      async markGenerationProviderSubmissionUncertain() {
        uncertainCalls += 1;
      },
    } as unknown as SupabaseJobStore;

    await assert.rejects(
      persistSyncPortraitStageFailure({
        error: err,
        jobId: "job-cutout-4xx",
        operationKey: "th-avatar-cutout-portrait",
        store,
      }),
      (caught: unknown) =>
        caught === err && !(caught instanceof RetryableJobError) && !(caught instanceof ProviderSubmissionUncertainError),
    );
    assert.equal(uncertainCalls, 0);
    assert.deepEqual(failedCalls, [{ retryAllowed: false }]);
  }

  // Billing exhaustion (even on HTTP 429) and completed content-filter image errors stay terminal.
  const balanceErr = Object.assign(new Error("429 You have no credits remaining."), {
    status: 429,
    code: "credit_balance_exhausted",
  });
  assert.equal(isRetryableSyncPortraitError(balanceErr), false);
  const balanceFailed: boolean[] = [];
  await assert.rejects(
    persistSyncPortraitStageFailure({
      error: balanceErr,
      jobId: "job-cutout-bal",
      operationKey: "th-avatar-cutout-portrait",
      store: {
        async markGenerationProviderFailed(p: { retryAllowed: boolean }) {
          balanceFailed.push(p.retryAllowed);
        },
        async markGenerationProviderSubmissionUncertain() {
          assert.fail("balance failure must not become submission_uncertain");
        },
      } as unknown as SupabaseJobStore,
    }),
    ProviderInsufficientCreditsError,
  );
  assert.deepEqual(balanceFailed, [false]);

  const filterErr = new ProviderImageResponseError(true, "content_filter", "req-cf-1");
  assert.equal(isRetryableSyncPortraitError(filterErr), false);
});

test("OpenRouter content download follows safe HTTPS redirects, strips Authorization cross-origin, and blocks SSRF/unsafe targets", async () => {
  const fakeMp4 = Buffer.from("00000018667479706d703432000000006d70343269736f6d", "hex");
  const apiKey = "sk-or-secret-redirect-key";

  // 1) Simulate real undici redirect:"error" throw on hop 0 -> manual retry -> 307 same-origin -> 302 cross-origin CDN -> 302 back to openrouter.ai
  const seenRequests: Array<{ url: string; auth: string | null; redirect: string | undefined }> = [];
  const redirectFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get("Authorization");
    seenRequests.push({ url, auth, redirect: init?.redirect });

    if (url.endsWith("/api/v1/key")) {
      return new Response(JSON.stringify({ data: { is_management_key: false, limit_remaining: 10 } }), { status: 200 });
    }
    if (init?.method === "POST" && url.endsWith("/api/v1/videos")) {
      return new Response(JSON.stringify({ id: "vid-redirect-1" }), { status: 200 });
    }
    if (url.endsWith("/api/v1/videos/vid-redirect-1")) {
      return new Response(JSON.stringify({ status: "completed" }), { status: 200 });
    }
    if (url === "https://openrouter.ai/api/v1/videos/vid-redirect-1/content?index=0") {
      if (init?.redirect === "error") {
        throw new TypeError("fetch failed", { cause: new Error("unexpected redirect") });
      }
      return new Response(null, {
        status: 307,
        headers: { Location: "/api/v1/videos/vid-redirect-1/signed-redirect" },
      });
    }
    if (url === "https://openrouter.ai/api/v1/videos/vid-redirect-1/signed-redirect") {
      return new Response(null, {
        status: 302,
        headers: { Location: "https://signed-media.r2.cloudflarestorage.com/heygen/output.mp4?sig=abc" },
      });
    }
    if (url === "https://signed-media.r2.cloudflarestorage.com/heygen/output.mp4?sig=abc") {
      // Even if CDN redirects back to openrouter.ai, Authorization must NEVER be re-attached!
      return new Response(null, {
        status: 302,
        headers: { Location: "https://openrouter.ai/public/final.mp4" },
      });
    }
    if (url === "https://openrouter.ai/public/final.mp4") {
      return new Response(fakeMp4, { status: 200, headers: { "Content-Type": "video/mp4" } });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const downloaded = await generateOpenRouterAvatar6VideoBuffer(
    {
      imageUrl: "https://storage.example.test/portrait.jpg",
      audioUrl: "https://storage.example.test/hook.mp3",
      durationSeconds: 4,
      onOperationCreated: async () => {},
      onOperationSucceeded: async () => {},
    },
    { apiKey, fetchImpl: redirectFetch, pollIntervalMs: 1 },
  );
  assert.deepEqual(downloaded, fakeMp4);

  const sameOriginHop = seenRequests.find((r) => r.url.endsWith("/signed-redirect"));
  const cdnHop = seenRequests.find((r) => r.url.includes("cloudflarestorage.com"));
  const bounceBackHop = seenRequests.find((r) => r.url.endsWith("/public/final.mp4"));
  assert.equal(sameOriginHop?.auth, `Bearer ${apiKey}`);
  assert.equal(sameOriginHop?.redirect, "manual");
  assert.equal(cdnHop?.auth, null, "Authorization header MUST be stripped on cross-origin redirect");
  assert.equal(cdnHop?.redirect, "manual");
  assert.equal(bounceBackHop?.auth, null, "Authorization header MUST stay stripped after leaving initial origin");

  // 2) SSRF, protocol downgrade, credentials, and private/metadata IP redirects must be blocked before fetching.
  const blockedTargets = [
    "http://cdn.example.com/video.mp4",
    "file:///etc/passwd",
    "https://user:pass@cdn.example.com/video.mp4",
    "https://localhost/video.mp4",
    "https://sub.localhost/video.mp4",
    "https://127.0.0.1/video.mp4",
    "https://127.0.0.1./video.mp4",
    "https://2130706433/video.mp4",
    "https://10.0.0.5/video.mp4",
    "https://169.254.169.254/latest/meta-data/",
    "https://172.16.0.1/video.mp4",
    "https://172.31.255.254/video.mp4",
    "https://192.168.1.1/video.mp4",
    "https://[::1]/video.mp4",
    "https://[::ffff:127.0.0.1]/video.mp4",
    "https://[::ffff:169.254.169.254]/video.mp4",
    "https://[fe80::1]/video.mp4",
    "https://[fc00::1]/video.mp4",
    "https://metadata.google.internal/computeMetadata/v1/",
    "https://db.internal/video.mp4",
    "https://printer.local/video.mp4",
  ];
  for (const target of blockedTargets) {
    assert.throws(
      () => assertSafeOpenRouterRedirectUrl(target, "https://openrouter.ai/api/v1/videos/id/content"),
      /HTTPS|credentials|blocked|invalid/i,
      `Expected redirect target to be blocked: ${target}`,
    );
    let calledBlocked = false;
    await assert.rejects(
      downloadOpenRouterVideoContent("https://openrouter.ai/api/v1/videos/id/content?index=0", {
        headers: { Authorization: `Bearer ${apiKey}` },
        fetchImpl: async (url) => {
          if (String(url).startsWith("https://openrouter.ai/")) {
            return new Response(null, { status: 302, headers: { Location: target } });
          }
          calledBlocked = true;
          return new Response(fakeMp4, { status: 200, headers: { "Content-Type": "video/mp4" } });
        },
      }),
    );
    assert.equal(calledBlocked, false, `Must never fetch blocked redirect target ${target}`);
  }

  // 3) Max redirect limit (>5 hops), oversized body, and invalid content-type rejections.
  await assert.rejects(
    downloadOpenRouterVideoContent("https://openrouter.ai/api/v1/videos/id/content?index=0", {
      fetchImpl: async (url) => {
        const hop = Number(new URL(String(url)).searchParams.get("hop") ?? 0);
        return new Response(null, {
          status: 302,
          headers: { Location: `https://cdn.example.com/v.mp4?hop=${hop + 1}` },
        });
      },
    }),
    /maximum redirects/i,
  );

  await assert.rejects(
    downloadOpenRouterVideoContent("https://openrouter.ai/api/v1/videos/id/content?index=0", {
      maxBytes: 16,
      fetchImpl: async () => new Response(Buffer.alloc(32, 1), { status: 200, headers: { "Content-Type": "video/mp4" } }),
    }),
    /too large/i,
  );

  await assert.rejects(
    downloadOpenRouterVideoContent("https://openrouter.ai/api/v1/videos/id/content?index=0", {
      fetchImpl: async () => new Response("<html>err</html>", { status: 200, headers: { "Content-Type": "text/html" } }),
    }),
    /did not return video/i,
  );
});
