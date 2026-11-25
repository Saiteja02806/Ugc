import assert from "node:assert/strict";
import test from "node:test";
import { resolveHookVideoProvider } from "../lib/hook-video-provider.js";
import { ProviderRequestNotSubmittedError, ProviderSubmissionUncertainError } from "../lib/generation-provider.js";
import { estimateTalkingHeadAvatarSpeechSeconds } from "../lib/talking-head-avatar-job.js";
import { runGenerateHookVideoJob } from "./generate-hook-video.js";
import type { BackgroundJobRow } from "../types.js";
import type { WorkerJobContext } from "./index.js";

test("untagged legacy Seedance requests retain Runway, while Omni remains Gemini", () => {
  assert.equal(resolveHookVideoProvider({ model: "seedance_2_5" }, null), "runway");
  assert.equal(resolveHookVideoProvider({ model: "google_omni" }, null), "gemini");
});

test("WAN freezes the reference-capable route while preserving earlier image generation routing", () => {
  assert.equal(resolveHookVideoProvider({ model: "wan_3_0" }, null), "openrouter");
  assert.equal(resolveHookVideoProvider({ model: "wan_3_0", provider: "openrouter" }, null), "openrouter");
  assert.equal(resolveHookVideoProvider({ model: "wan_3_0", provider: "runway" }, null), "runway");
  assert.throws(() => resolveHookVideoProvider({ model: "wan_3_0", provider: "gemini" }, null), ProviderRequestNotSubmittedError);
});

test("explicit OpenRouter Seedance routing preserves accepted legacy tasks", () => {
  assert.equal(resolveHookVideoProvider({ model: "seedance_2_5", provider: "openrouter" }, null), "openrouter");
  assert.equal(resolveHookVideoProvider({ model: "seedance_2_5", provider: "openrouter" }, { status: "submitted", provider_operation_id: "legacy" }), "higgsfield");
  assert.equal(resolveHookVideoProvider({ model: "google_omni", provider: "openrouter" }, null), "openrouter");
});
test("new explicitly frozen Seedance and WAN requests use ReAPI while older routes remain recoverable", () => {
  for (const model of ["seedance_2_5", "wan_3_0"] as const) {
    assert.equal(resolveHookVideoProvider({ model, provider: "reapi" }, null), "reapi");
    assert.equal(resolveHookVideoProvider({ model, provider: "runway" }, null), "runway");
    assert.equal(resolveHookVideoProvider({ model, provider: "openrouter" }, null), "openrouter");
  }
  assert.equal(resolveHookVideoProvider({ model: "google_omni", provider: "reapi" }, null), "reapi");
  for (const model of ["kling_3_0", "kling_4_0"] as const) {
    assert.equal(resolveHookVideoProvider({ model, provider: "reapi" }, null), "reapi");
  }
  assert.throws(() => resolveHookVideoProvider({ model: "seedance_2_5", provider: "reapi" }, { status: "submission_uncertain", provider_operation_id: null }), ProviderSubmissionUncertainError);
});
test("does not replace a paid legacy Higgsfield request with a new Runway task", () => {
  for (const status of ["submitted", "provider_succeeded", "output_persisted"]) {
    assert.equal(resolveHookVideoProvider({ model: "seedance_2_5" }, { status, provider_operation_id: "old-task" }), "higgsfield");
  }
});
test("uncertain and failed legacy requests cannot trigger a new paid generation", () => {
  for (const status of ["reserved", "submission_uncertain", "failed"]) {
    assert.throws(() => resolveHookVideoProvider({ model: "seedance_2_5" }, { status, provider_operation_id: null }), ProviderSubmissionUncertainError);
  }
});
test("rejects direct new Higgsfield selection but leaves other legacy providers unchanged", () => {
  assert.throws(() => resolveHookVideoProvider({ provider: "higgsfield" }, null), ProviderRequestNotSubmittedError);
  for (const provider of ["veo", "runway", "gemini"] as const) assert.equal(resolveHookVideoProvider({ provider }, null), provider);
});

test("worker validation enforces Cutout 35s safety cap while allowing 30s boundary scripts and additive metadata fields", async () => {
  // ~84 words -> ~30.0s (allowed under 35s worker tolerance); ~120 words -> ~42.9s (rejected cleanly!)
  const makeWords = (count: number) => Array.from({ length: count }, (_, i) => `word${i + 1}`).join(" ");
  assert.ok(
    estimateTalkingHeadAvatarSpeechSeconds({ mode: "cutout", hookScript: makeWords(84) }) <= 31,
  );
  assert.ok(
    estimateTalkingHeadAvatarSpeechSeconds({ mode: "cutout", hookScript: makeWords(120) }) > 35,
  );

  const makeCutoutJob = (hookScript: string): BackgroundJobRow => ({
    id: "job-cutout-cap-test",
    job_type: "generate_hook_video",
    project_id: "proj-1",
    user_id: "user-1",
    status: "queued",
    progress: 0,
    stage: "queued",
    attempt_count: 1,
    max_attempts: 3,
    cancel_requested_at: null,
    queue_message_id: null,
    queue_name: "default",
    queue_provider: "gcp",
    queued_at: null,
    completed_at: null,
    failed_at: null,
    started_at: null,
    last_delivery_at: null,
    last_heartbeat_at: null,
    locked_at: null,
    input_reference: null,
    output_reference: null,
    worker_execution_id: null,
    worker_id: null,
    idempotency_key: "idem-cutout-cap-test",
    input_json: {
      aspectRatio: "9:16",
      resolution: "1080p",
      durationSeconds: 30,
      hookIdea: "Cutout cap test",
      promptMode: "direct",
      model: "heygen_avatar_6",
      provider: "openrouter",
      exploreFormat: "hook",
      workflow: "talking_head",
      userId: "user-1",
      projectId: "proj-1",
      videoId: "vid-1",
      referenceImageUrls: ["https://storage.example.test/person.png"],
      talkingHeadAvatar: {
        version: 1,
        mode: "cutout",
        voiceId: "JBFqnCBsd6RMkjVDRZzb",
        voiceModelId: "eleven_multilingual_v2",
        voiceSpeed: 1,
        hookScript,
        cutoutLayout: "bottom_right_fixed",
        cutoutOutline: true,
        burnCaptions: true,
        referenceScenePrompt: "Bright casual smartphone framing.",
        variantLabel: "Pain Hook",
        variantAngle: "Save 10 hours a week",
        maxTotalSeconds: 30,
        backgroundMedia: [
          {
            assetId: "11111111-1111-4111-8111-111111111111",
            url: "https://storage.example.test/demo.png",
            kind: "image",
          },
        ],
      },
    },
    output_json: null,
    error_code: null,
    error_message: null,
    claim_token: "claim-1",
    next_attempt_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  const unusedContext = {
    checkpoint: async () => {},
    store: {},
  } as unknown as WorkerJobContext;

  await assert.rejects(
    () => runGenerateHookVideoJob(makeCutoutJob(makeWords(120)), unusedContext),
    (err: unknown) => {
      assert.ok(err instanceof ProviderRequestNotSubmittedError);
      assert.match(err.message, /30 seconds/i);
      return true;
    },
  );
});
