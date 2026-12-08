import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";

import { RetryableJobError } from "../retryable-job-error.ts";
import {
  ElevenLabsAudio,
  ElevenLabsError,
  prepareTtsPronunciationScript,
  restoreDisplayAlignmentFromTts,
} from "./elevenlabs-audio.ts";
import {
  persistProviderSubmissionFailure,
  ProviderImageResponseError,
  ProviderInsufficientCreditsError,
  ProviderOperationTerminalError,
  ProviderSubmissionUncertainError,
} from "./generation-provider.ts";
import {
  buildCutoutGreenScreenCacheKey,
  buildCutoutGreenScreenPortraitPrompt,
  buildOpenRouterAvatar6Request,
  buildReferenceScenePortraitCacheKey,
  CUTOUT_AVATAR_6_CALM_PROMPT,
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
  buildSilentReactionCutoutPrompt,
  classifyElevenLabsAvatarFailure,
  generateTalkingHeadAvatarVideo,
  inferElevenLabsStabilityFromDeliveryStyle,
  isRetryableSyncPortraitError,
  persistSyncPortraitStageFailure,
  resolveAvatarElevenLabsStability,
  sanitizeAvatarOnCameraSceneCue,
} from "./talking-head-avatar-job.ts";
import type { BackgroundJobRow } from "../types.ts";
import type { WorkerJobContext } from "../jobs/index.ts";
import {
  CURATED_UGC_VOICES,
  DEFAULT_CURATED_UGC_VOICE_ID,
  mergeTalkingHeadVoiceCatalogue,
} from "./curated-ugc-voices.ts";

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

test("cutout green-screen prompt enforces wider waist-up hand-ready framing, green-shirt guard, and deterministic v4 PNG cache key", () => {
  const prompt = buildCutoutGreenScreenPortraitPrompt(2);
  assert.match(prompt, /#00FF00/);
  assert.match(prompt, /10% wider/i);
  assert.match(prompt, /Never crop off either shoulder/i);
  assert.match(prompt, /hands naturally raised|both hands sit comfortably inside the frame/i);
  assert.match(prompt, /Images 2 through 2/);
  assert.match(
    prompt,
    /If Image 1's clothing is bright, lime, or chroma-key green, shift the garment to a matte neutral charcoal, cream, or navy so clothing never matches the green backdrop\./,
  );
  assert.match(CUTOUT_AVATAR_6_PROMPT, /active conversational hand gestures/i);
  assert.match(CUTOUT_AVATAR_6_PROMPT, /expressive eyebrows/i);

  const key1 = buildCutoutGreenScreenCacheKey("user_123", [Buffer.from("photoA")]);
  const key2 = buildCutoutGreenScreenCacheKey("user_123", [Buffer.from("photoA")]);
  const key3 = buildCutoutGreenScreenCacheKey("user_123", [Buffer.from("photoB")]);
  assert.equal(key1, key2);
  assert.notEqual(key1, key3);
  assert.match(key1, /^videos\/hooks\/user_123\/cutout-portraits\/v4\/[a-f0-9]{64}\.png$/);

  assert.equal(detectImageMimeFromMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "image/png");
  assert.equal(detectImageMimeFromMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])), "image/jpeg");
});

test("ElevenLabs TTS speaks SaaS as sass while keeping SaaS spelled properly in captions and sends expressive style settings", async () => {
  const original = "Wait — SaaS marketing just got solved.";
  const prepared = prepareTtsPronunciationScript(original);
  assert.equal(prepared.ttsText, "Wait — sass marketing just got solved.");
  assert.equal(prepared.ttsText.length, original.length);

  const rawAlignment = {
    characters: [...prepared.ttsText],
    character_start_times_seconds: [...prepared.ttsText].map((_, i) => i * 0.05),
    character_end_times_seconds: [...prepared.ttsText].map((_, i) => (i + 1) * 0.05),
  };
  const restored = restoreDisplayAlignmentFromTts(rawAlignment, prepared.replacements);
  assert.equal(restored.characters.join(""), original);

  const capturedBodies: Array<Record<string, unknown>> = [];
  const fakeMp3 = Buffer.alloc(256, 0x41);
  const eleven = new ElevenLabsAudio("test-key", async (_url, init) => {
    capturedBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
    return new Response(
      JSON.stringify({
        audio_base64: fakeMp3.toString("base64"),
        alignment: rawAlignment,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  });

  const result = await eleven.speechWithTimestamps({
    script: original,
    voiceId: "cgSgspJ2msm6clMCkdW9",
    modelId: "eleven_multilingual_v2",
    speed: 1,
    stability: 0.38,
    style: 0.45,
  });

  assert.equal(capturedBodies.length, 1);
  assert.equal(capturedBodies[0]?.text, "Wait — sass marketing just got solved.");
  const voiceSettings = capturedBodies[0]?.voice_settings as Record<string, unknown>;
  assert.equal(voiceSettings.style, 0.45);
  assert.equal(voiceSettings.use_speaker_boost, true);
  assert.equal(result.words[2]?.word, "SaaS");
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

test("OpenRouter HTTP 402 max-cost error, 1200-char Avatar 6 prompt cap, HTTPS portrait fallback, and ElevenLabs transient retry classification", async () => {
  // 1) Avatar 6 prompt clamps to HeyGen Turbo's 1,200-char limit across both builders.
  const longPrompt = "A".repeat(2_000);
  const req = buildOpenRouterAvatar6Request({
    imageUrl: "https://storage.example.test/portrait.jpg",
    audioUrl: "https://storage.example.test/audio.mp3",
    durationSeconds: 15,
    prompt: longPrompt,
  });
  assert.equal(req.prompt.length, 1_200);
  assert.ok(buildAvatarPrompt("sandwich", "E".repeat(1_500), { segmentRole: "outro" }).length <= 1_200);

  // 2) Live OpenRouter HTTP 402 max-cost error maps to PROVIDER_INSUFFICIENT_CREDITS (terminal, non-retryable).
  const apiKey = "sk-or-secret-402-test";
  let caught402: unknown = null;
  try {
    await generateOpenRouterAvatar6VideoBuffer(
      {
        imageUrl: "https://storage.example.test/portrait.jpg",
        audioUrl: "https://storage.example.test/audio.mp3",
        durationSeconds: 15,
        onOperationCreated: async () => assert.fail("must not save op on 402"),
        onOperationSucceeded: async () => assert.fail("must not succeed on 402"),
      },
      {
        apiKey,
        fetchImpl: async (url, init) => {
          if (String(url).endsWith("/api/v1/key")) {
            return new Response(JSON.stringify({ data: { is_management_key: false, limit_remaining: null } }), { status: 200 });
          }
          assert.equal(init?.method, "POST");
          return new Response(
            JSON.stringify({
              error: {
                message: "This request's maximum cost exceeds your available credits. Add credits, or request a shorter or lower-resolution video.",
              },
            }),
            { status: 402, headers: { "Content-Type": "application/json" } },
          );
        },
      },
    );
    assert.fail("Expected HTTP 402 rejection");
  } catch (error) {
    caught402 = error;
  }
  assert.equal((caught402 as { status?: number }).status, 402);
  assert.equal((caught402 as { code?: string }).code, "insufficient_credits");
  const recorded: Array<{ errorCode: string; retryAllowed: boolean }> = [];
  await assert.rejects(
    persistProviderSubmissionFailure({
      error: caught402,
      jobId: "job-cutout-402",
      operationKey: "th-avatar-clip-1",
      store: {
        async markGenerationProviderFailed(p: { errorCode: string; retryAllowed: boolean }) {
          recorded.push({ errorCode: p.errorCode, retryAllowed: p.retryAllowed });
        },
        async markGenerationProviderSubmissionUncertain() {
          assert.fail("402 must not be recorded as submission_uncertain");
        },
      } as unknown as SupabaseJobStore,
    }),
    ProviderInsufficientCreditsError,
  );
  assert.deepEqual(recorded, [{ errorCode: "PROVIDER_INSUFFICIENT_CREDITS", retryAllowed: false }]);

  // 3) Stage 1 Cutout portrait HTTP 402 carries insufficient_credits, and HTTPS portrait URLs download safely without auth header.
  await assert.rejects(
    generateCutoutGreenScreenPortraitBuffer(
      { influencerImages: [{ data: Buffer.from("abc").toString("base64"), mimeType: "image/jpeg" }] },
      {
        apiKey,
        fetchImpl: async () => new Response('{"error":{"message":"Insufficient credits"}}', { status: 402 }),
      },
    ),
    (err: unknown) =>
      err instanceof Error &&
      (err as { status?: number }).status === 402 &&
      (err as { code?: string }).code === "insufficient_credits",
  );

  const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(128, 0x22)]);
  let cdnAuth: string | null = "unexpected";
  const httpsPortrait = await generateCutoutGreenScreenPortraitBuffer(
    { influencerImages: [{ data: Buffer.from("abc").toString("base64"), mimeType: "image/jpeg" }] },
    {
      apiKey,
      fetchImpl: async (url, init) => {
        if (String(url).endsWith("/chat/completions")) {
          return new Response(
            JSON.stringify({
              id: "img-https-1",
              choices: [{ finish_reason: "stop", message: { images: [{ image_url: { url: "https://cdn.example.test/portrait.png" } }] } }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        cdnAuth = new Headers(init?.headers).get("Authorization");
        return new Response(fakePng, { status: 200, headers: { "Content-Type": "image/png" } });
      },
    },
  );
  assert.equal(cdnAuth, null, "Must never forward OpenRouter API key to remote image URL");
  assert.equal(httpsPortrait.contentType, "image/png");
  assert.deepEqual(httpsPortrait.buffer, fakePng);

  // 4) ElevenLabs TTS failure classifier: transient 429/503/timeout retry; 402 becomes balance error; 401/403 stay terminal.
  for (const err of [
    new ElevenLabsError("busy", 429),
    new ElevenLabsError("outage", 503, true),
    new ElevenLabsError("timeout", 408),
    Object.assign(new Error("aborted"), { name: "TimeoutError" }),
  ]) {
    const classified = classifyElevenLabsAvatarFailure(err);
    assert.ok(classified instanceof RetryableJobError, `Expected retryable for ${err.message}`);
    assert.equal(classified.code, "ELEVENLABS_TRANSIENT_ERROR");
  }
  const el402 = classifyElevenLabsAvatarFailure(new ElevenLabsError("The ElevenLabs allowance has been reached.", 402));
  assert.ok(el402 instanceof ProviderInsufficientCreditsError);
  const el401 = new ElevenLabsError("The ElevenLabs API key is invalid.", 401);
  assert.equal(classifyElevenLabsAvatarFailure(el401), el401);
});

test("curated UGC voice catalog and eleven_v4 stability mapping preserve private clones, availability honesty, and Siren default", () => {
  assert.equal(CURATED_UGC_VOICES.length, 24);
  assert.equal(DEFAULT_CURATED_UGC_VOICE_ID, "eXpIbVcVbLo8ZJQDlDnl");
  const ids = new Set<string>();
  for (const voice of CURATED_UGC_VOICES) {
    assert.ok(/^[\w-]{1,100}$/.test(voice.id), `Invalid voice ID ${voice.id}`);
    assert.equal(ids.has(voice.id), false, `Duplicate curated voice ID ${voice.id}`);
    ids.add(voice.id);
    assert.match(
      voice.previewUrl ?? "",
      /^https:\/\/storage\.googleapis\.com\/eleven-public-prod\/.+\.mp3$/,
      `Voice ${voice.name} must use a permanent ElevenLabs storage preview URL`,
    );
    assert.ok(voice.labels.gender === "female" || voice.labels.gender === "male");
    assert.ok(Boolean(voice.labels.descriptive?.trim()), `Voice ${voice.name} needs a descriptive vibe tag`);
  }
  assert.equal(CURATED_UGC_VOICES.filter((v) => v.labels.gender === "female").length, 12);
  assert.equal(CURATED_UGC_VOICES.filter((v) => v.labels.gender === "male").length, 12);

  // Merge places user's private clones first, then curated UGC creators (Siren first), then remaining account voices.
  const merged = mergeTalkingHeadVoiceCatalogue(
    [
      { id: "bella-1", name: "Bella", description: "", previewUrl: null, labels: { gender: "female" }, category: "premade", private: false, available: true },
      { id: "my-clone", name: "Founder Clone", description: "", previewUrl: null, labels: { gender: "male" }, category: "cloned", private: true, available: true },
    ],
    { canGenerate: true, catalogueSource: "account" },
  );
  assert.equal(merged[0]?.id, "my-clone");
  assert.equal(merged[1]?.id, "eXpIbVcVbLo8ZJQDlDnl");
  assert.equal(merged[1]?.available, true);
  assert.equal(merged.at(-1)?.id, "bella-1");

  // Public-preview / unavailable account keeps curated voices honestly preview-only (available: false).
  const previewOnly = mergeTalkingHeadVoiceCatalogue(
    [{ id: "roger-1", name: "Roger", description: "", previewUrl: null, labels: { gender: "male" }, category: "premade", private: false, available: false }],
    { canGenerate: false, catalogueSource: "public-preview" },
  );
  assert.equal(previewOnly.every((v) => v.available === false), true);

  // Stability resolver gives eleven_v4 low expressive stability while preserving v2 values.
  assert.equal(resolveAvatarElevenLabsStability("eleven_v4", "Excited viral hook"), 0);
  assert.equal(resolveAvatarElevenLabsStability("eleven_v4", ""), 0.15);
  assert.equal(resolveAvatarElevenLabsStability("eleven_v4", "Calm warm storyteller"), 0.35);
  assert.equal(resolveAvatarElevenLabsStability("eleven_multilingual_v2", "Excited viral hook"), 0.38);
  assert.equal(resolveAvatarElevenLabsStability("eleven_multilingual_v2", ""), 0.48);
  assert.equal(resolveAvatarElevenLabsStability("eleven_multilingual_v2", "Calm warm storyteller"), 0.58);
});

test("CUTOUT_AVATAR_6_CALM_PROMPT, deadpan stability, cutoutGestureCue, and buildSilentReactionCutoutPrompt behave accurately", () => {
  // 1) Calm/deadpan Cutout selects CUTOUT_AVATAR_6_CALM_PROMPT; energetic/default selects CUTOUT_AVATAR_6_PROMPT
  assert.match(CUTOUT_AVATAR_6_CALM_PROMPT, /#00FF00/);
  assert.match(CUTOUT_AVATAR_6_CALM_PROMPT, /zero forced smiles/i);
  const calmCutout = buildAvatarPrompt("cutout", "Deadpan dry humor", {
    cutoutGestureCue: "Slow eyebrow lift with relaxed shoulders",
    referenceScenePrompt: "Indoor kitchen room cutting to laptop screen",
  });
  assert.ok(calmCutout.startsWith(CUTOUT_AVATAR_6_CALM_PROMPT));
  assert.match(calmCutout, /Gesture & expression cues: Slow eyebrow lift with relaxed shoulders\./);
  assert.doesNotMatch(calmCutout, /Indoor kitchen|Scene & camera guidance:/i);

  const energeticCutout = buildAvatarPrompt("cutout", "Excited viral opener", {
    cutoutGestureCue: "Point toward upper screen with wide eyes",
  });
  assert.ok(energeticCutout.startsWith(CUTOUT_AVATAR_6_PROMPT));
  assert.match(energeticCutout, /Gesture & expression cues: Point toward upper screen with wide eyes\./);

  // 2) Deadpan + opening-clause stability detection (th-composio-sankey-email gets 0.35 on v4, NOT 0.0!)
  const composioStyle =
    "Deadpan incredulous storytelling with expressive eyebrow lifts and unhurried pacing";
  assert.equal(inferElevenLabsStabilityFromDeliveryStyle(composioStyle), 0.58);
  assert.equal(resolveAvatarElevenLabsStability("eleven_v4", composioStyle), 0.35);
  assert.equal(
    resolveAvatarElevenLabsStability(
      "eleven_v4",
      "Calm relaxed opener shifting into upbeat fast demo walkthrough",
    ),
    0.35,
  );
  assert.equal(resolveAvatarElevenLabsStability("eleven_v4", "Upbeat fast hook"), 0);
  // Preserves mixed warm + expressive neutrality
  assert.equal(inferElevenLabsStabilityFromDeliveryStyle("Warm, expressive storytelling"), 0.48);

  // 3) buildSilentReactionCutoutPrompt enforces #00FF00, strictly silent non-verbal emotion, and 1,200-char clamp
  const defaultReaction = buildSilentReactionCutoutPrompt();
  assert.match(defaultReaction, /#00FF00/);
  assert.match(defaultReaction, /zero speaking|no lip-sync|zero lip-sync/i);
  assert.match(defaultReaction, /waist-up/i);
  assert.ok(defaultReaction.length <= 1_200);

  const customReaction = buildSilentReactionCutoutPrompt(
    "Slow jaw drop and wide-eyed shock looking at the top screen " + "x".repeat(1_200),
  );
  assert.match(customReaction, /Slow jaw drop and wide-eyed shock/);
  assert.equal(customReaction.length, 1_200);
});

test("generateTalkingHeadAvatarVideo silent_reaction Cutout branch reuses Stage 1 portrait, calls ReAPI with idempotency, verifies paired music SHA-256, and skips ElevenLabs/HeyGen", async () => {
  const fakePortraitUrl = "https://storage.example.test/cutout-portrait.jpg";
  const fakeReactionMp4 = Buffer.from("00000018667479706d703432000000006d70343269736f6d", "hex");
  const fakeMusicMp3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(128, 0x55)]);
  const musicSha = createHash("sha256").update(fakeMusicMp3).digest("hex");

  const reservedOps: Array<{ operationKey: string; provider: string; metadata?: unknown }> = [];
  const submittedOps: string[] = [];
  const succeededOps: string[] = [];
  const reapiCalls: Array<Record<string, unknown>> = [];
  const composeCalls: Array<Record<string, unknown>> = [];

  const job = {
    id: "job-silent-cutout-1",
    user_id: "user-1",
  } as unknown as BackgroundJobRow;
  const context = {
    checkpoint: async () => {},
    store: {
      reserveGenerationProviderOperation: async (p: {
        operationKey: string;
        provider: string;
        metadata?: unknown;
      }) => {
        reservedOps.push(p);
        return {
          shouldSubmit: true,
          operation: { status: "reserved", provider_operation_id: null, output_url: null },
        };
      },
      markGenerationProviderSubmitted: async (p: { providerOperationId: string }) => {
        submittedOps.push(p.providerOperationId);
      },
      markGenerationProviderSucceeded: async (p: { providerOperationId: string }) => {
        succeededOps.push(p.providerOperationId);
      },
      markGenerationOutputPersisted: async () => {},
      markGenerationProviderFailed: async () => {},
    } as unknown as SupabaseJobStore,
  } as unknown as WorkerJobContext;

  const result = await generateTalkingHeadAvatarVideo(
    {
      job,
      context,
      userId: "user-1",
      projectId: "proj-1",
      videoId: "vid-silent-1",
      aspectRatio: "9:16",
      referenceImageUrls: ["https://storage.example.test/influencer.jpg"],
      videoProvider: "reapi",
      ensureResolvedPhotos: async () => ["https://storage.example.test/influencer.jpg"],
      avatar: {
        version: 1,
        mode: "cutout",
        cutoutStyle: "silent_reaction",
        reactionMotionPrompt: "Shocked jaw drop glancing up at the demo",
        reactionDurationSeconds: 2.5,
        cutoutEndsAtSplit: true,
        reactionModel: "kling_3_0",
        textOverlayBeats: [
          { startSec: 0, endSec: 2.5, text: "POV: you just discovered this", position: "top" },
          { startSec: 2.5, endSec: 9.0, text: "Full workflow in 1 click", position: "top" },
        ],
        usePairedAudio: true,
        referenceId: "th-silent-demo-1",
        voiceId: "",
        voiceModelId: "eleven_v4",
        voiceSpeed: 1,
        hookScript: "",
        cutoutLayout: "bottom_right_fixed",
        cutoutOutline: true,
        burnCaptions: true,
        backgroundMedia: [
          { assetId: "11111111-1111-4111-8111-111111111111", url: "https://storage.example.test/s1.png", kind: "image" },
          { assetId: "22222222-2222-4222-8222-222222222222", url: "https://storage.example.test/d1.mp4", kind: "video" },
        ],
      },
    },
    {
      downloadImageBytesFn: async () => ({ buffer: Buffer.from("fake-influencer-jpg"), mimeType: "image/jpeg" }),
      getStoredObjectFn: async (key) =>
        key.includes("/cutout-portraits/") ? { key, url: fakePortraitUrl } : null,
      uploadBufferToStorageFn: async ({ key }) => ({ key, url: `https://storage.example.test/${key}` }),
      generateReapiVideo: async (input) => {
        reapiCalls.push(input as unknown as Record<string, unknown>);
        await input.onOperationCreated("reapi-task-silent-1");
        await input.onOperationSucceeded("reapi-task-silent-1", "https://cdn.reapi.ai/out.mp4", {
          costUsd: 0.12,
          generationId: "reapi-task-silent-1",
        });
        return fakeReactionMp4;
      },
      downloadBackgroundSegmentsFn: async () => [
        { buffer: Buffer.from("slide-1"), kind: "image", extension: "png" },
        { buffer: Buffer.from("demo-video-1"), kind: "video", extension: "mp4" },
      ],
      probeMediaDurationFn: async () => 7.5,
      lookupSoundtrackFromDb: async (refId) => ({
        id: String(refId),
        format: "talking_head",
        audioUrl: "https://storage.example.test/audio.mp3",
        audioStorageKey: "explore/library/v1/th-silent-demo-1/audio.mp3",
        audioSha256: musicSha,
      }),
      downloadStoredObject: async () => fakeMusicMp3,
      composeCutout: async (args) => {
        composeCalls.push(args as unknown as Record<string, unknown>);
        return fakeReactionMp4;
      },
    },
  );

  assert.equal(result.provider, "reapi");
  assert.equal(result.operationKey, "th-avatar-clip-1");
  assert.match(result.finalPrompt, /Shocked jaw drop glancing up at the demo/);
  assert.equal(reservedOps.length, 1);
  assert.equal(reservedOps[0]?.operationKey, "th-avatar-clip-1");
  assert.equal(reservedOps[0]?.provider, "reapi");
  assert.deepEqual(submittedOps, ["reapi-task-silent-1"]);
  assert.deepEqual(succeededOps, ["reapi-task-silent-1"]);

  assert.equal(reapiCalls.length, 1);
  assert.equal(reapiCalls[0]?.model, "kling_3_0");
  assert.equal(reapiCalls[0]?.durationSeconds, 3);
  assert.equal(reapiCalls[0]?.resolution, "720p");
  assert.equal(reapiCalls[0]?.aspectRatio, "9:16");
  assert.equal(reapiCalls[0]?.generateAudio, false);
  assert.equal(reapiCalls[0]?.startingFrameImageUrl, fakePortraitUrl);

  assert.equal(composeCalls.length, 1);
  assert.equal(composeCalls[0]?.masterAudioBuffer, null);
  assert.deepEqual(composeCalls[0]?.musicAudioBuffer, fakeMusicMp3);
  assert.equal(composeCalls[0]?.cutoutEndsAtSplit, true);
  assert.equal(composeCalls[0]?.cutoutWidthRatio, 0.48);
  assert.equal(composeCalls[0]?.splitSec, 2.5);
  assert.equal(composeCalls[0]?.totalDurationSec, 10);
  assert.deepEqual(composeCalls[0]?.words, []);
  const bgSegs = composeCalls[0]?.backgroundSegments as Array<{ targetSlotDurationSec?: number }>;
  assert.equal(bgSegs[0]?.targetSlotDurationSec, 2.5);
  assert.equal(bgSegs[1]?.targetSlotDurationSec, 7.5);
});

test("resolveCutoutGreenScreenPortrait retries once on non-green portrait, refuses to poison cache on double failure, and uploads lossless PNG on valid retry", async () => {
  const sharp = (await import("sharp")).default;
  const nonGreenJpg = await sharp({
    create: { width: 120, height: 160, channels: 3, background: { r: 22, g: 24, b: 30 } },
  })
    .jpeg()
    .toBuffer();
  const validGreenJpg = await sharp({
    create: { width: 120, height: 160, channels: 3, background: { r: 0, g: 255, b: 0 } },
  })
    .jpeg()
    .toBuffer();
  const fakeReactionMp4 = Buffer.from("00000018667479706d703432000000006d70343269736f6d", "hex");

  const makeContext = () =>
    ({
      checkpoint: async () => {},
      store: {
        reserveGenerationProviderOperation: async () => ({
          shouldSubmit: true,
          operation: { status: "reserved", provider_operation_id: null, output_url: null },
        }),
        markGenerationProviderSubmitted: async () => {},
        markGenerationProviderSucceeded: async () => {},
        markGenerationOutputPersisted: async () => {},
        markGenerationProviderFailed: async () => {},
      } as unknown as SupabaseJobStore,
    }) as unknown as WorkerJobContext;

  const baseParams = {
    job: { id: "job-gs-retry-1", user_id: "user-1" } as unknown as BackgroundJobRow,
    userId: "user-1",
    projectId: "proj-1",
    videoId: "vid-gs-1",
    aspectRatio: "9:16" as const,
    referenceImageUrls: ["https://storage.example.test/influencer.jpg"],
    videoProvider: "reapi" as const,
    ensureResolvedPhotos: async () => ["https://storage.example.test/influencer.jpg"],
    avatar: {
      version: 1 as const,
      mode: "cutout" as const,
      cutoutStyle: "silent_reaction" as const,
      reactionDurationSeconds: 2.5,
      cutoutEndsAtSplit: true,
      reactionModel: "wan_3_0" as const,
      voiceId: "",
      voiceModelId: "eleven_v4" as const,
      voiceSpeed: 1,
      hookScript: "",
      cutoutLayout: "bottom_right_fixed" as const,
      cutoutOutline: true,
      burnCaptions: false,
      backgroundMedia: [
        { assetId: "11111111-1111-4111-8111-111111111111", url: "https://storage.example.test/s1.png", kind: "image" as const },
      ],
    },
  };

  // Case 1: Both attempts non-green -> throws ProviderOperationTerminalError and NEVER uploads to GCS cache
  let uploadCallsCase1 = 0;
  let portraitAttemptsCase1 = 0;
  await assert.rejects(
    () =>
      generateTalkingHeadAvatarVideo(
        { ...baseParams, context: makeContext() },
        {
          downloadImageBytesFn: async () => ({ buffer: Buffer.from("photo-bytes"), mimeType: "image/jpeg" }),
          getStoredObjectFn: async () => null,
          generateCutoutPortrait: async () => {
            portraitAttemptsCase1 += 1;
            return { buffer: nonGreenJpg, contentType: "image/jpeg", model: "nano-banana-2.1" };
          },
          uploadBufferToStorageFn: async () => {
            uploadCallsCase1 += 1;
            return { key: "should-not-upload", url: "https://storage.example.test/bad" };
          },
        },
      ),
    (error: unknown) => error instanceof ProviderOperationTerminalError && /clean green-screen/i.test(error.message),
  );
  assert.equal(portraitAttemptsCase1, 2);
  assert.equal(uploadCallsCase1, 0);

  // Case 2: Attempt 1 non-green, attempt 2 valid green -> uploads lossless PNG to v4 cache key!
  const uploadedCacheEntries: Array<{ key: string; contentType: string; isPng: boolean }> = [];
  let portraitAttemptsCase2 = 0;
  await generateTalkingHeadAvatarVideo(
    { ...baseParams, context: makeContext() },
    {
      downloadImageBytesFn: async () => ({ buffer: Buffer.from("photo-bytes"), mimeType: "image/jpeg" }),
      getStoredObjectFn: async () => null,
      generateCutoutPortrait: async () => {
        portraitAttemptsCase2 += 1;
        return {
          buffer: portraitAttemptsCase2 === 1 ? nonGreenJpg : validGreenJpg,
          contentType: "image/jpeg",
          model: "nano-banana-2.1",
        };
      },
      uploadBufferToStorageFn: async ({ key, contentType, buffer }) => {
        if (key.includes("/cutout-portraits/")) {
          uploadedCacheEntries.push({
            key,
            contentType,
            isPng: buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47,
          });
        }
        return { key, url: `https://storage.example.test/${key}` };
      },
      generateReapiVideo: async () => fakeReactionMp4,
      downloadBackgroundSegmentsFn: async () => [{ buffer: Buffer.from("slide-1"), kind: "image", extension: "png" }],
      composeCutout: async () => fakeReactionMp4,
    },
  );
  assert.equal(portraitAttemptsCase2, 2);
  assert.equal(uploadedCacheEntries.length, 1);
  assert.match(uploadedCacheEntries[0]!.key, /\/cutout-portraits\/v4\/[a-f0-9]{64}\.png$/);
  assert.equal(uploadedCacheEntries[0]!.contentType, "image/png");
  assert.equal(uploadedCacheEntries[0]!.isPng, true);
});
