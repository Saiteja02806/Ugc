import assert from "node:assert/strict";
import test from "node:test";
import { resolveHookVideoProvider } from "../lib/hook-video-provider.js";
import { ProviderRequestNotSubmittedError, ProviderSubmissionUncertainError } from "../lib/generation-provider.js";
import { estimateTalkingHeadAvatarSpeechSeconds } from "../lib/talking-head-avatar-job.js";
import { toDbExplorePairedReference } from "../lib/explore-reference-soundtrack.js";
import {
  isMagi2CutoutDispatch,
  isReapiDemoVideoDispatch,
  isSilentReactionCutoutDispatch,
  isTalkingHeadSourceAudioMotionDispatch,
  parseGenerateHookVideoInput,
  runGenerateHookVideoJob,
  shouldSilenceGeneratedHookVideo,
} from "./generate-hook-video.js";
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

test("Avatar 6 routes new jobs to direct HeyGen while preserving legacy OpenRouter recovery and rejecting invalid combos", () => {
  assert.equal(resolveHookVideoProvider({ model: "heygen_avatar_6" }, null), "heygen");
  assert.equal(resolveHookVideoProvider({ model: "heygen_avatar_6", provider: "heygen" }, null), "heygen");
  assert.equal(resolveHookVideoProvider({ model: "heygen_avatar_6", provider: "openrouter" }, null), "openrouter");
  assert.throws(
    () => resolveHookVideoProvider({ model: "heygen_avatar_6", provider: "reapi" }, null),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () => resolveHookVideoProvider({ model: "seedance_2_5", provider: "heygen" }, null),
    ProviderRequestNotSubmittedError,
  );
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

  // Custom maxTotalSeconds (e.g. 15s) is honored with 2s tolerance instead of hardcoded 35s
  const makeShortCapCutoutJob = (hookScript: string): BackgroundJobRow => {
    const base = makeCutoutJob(hookScript);
    const input = base.input_json as Record<string, unknown>;
    return {
      ...base,
      input_json: {
        ...input,
        talkingHeadAvatar: {
          ...(input.talkingHeadAvatar as Record<string, unknown>),
          maxTotalSeconds: 15,
        },
      },
    };
  };
  await assert.rejects(
    () => runGenerateHookVideoJob(makeShortCapCutoutJob(makeWords(62)), unusedContext),
    (err: unknown) => {
      assert.ok(err instanceof ProviderRequestNotSubmittedError);
      assert.match(err.message, /15 seconds/i);
      return true;
    },
  );

  // Non-Cutout Avatar 6 enforces the 60s on-camera cap (with 2s tolerance)
  const makeFullAvatarJob = (hookScript: string): BackgroundJobRow => {
    const base = makeCutoutJob(hookScript);
    const input = base.input_json as Record<string, unknown>;
    return {
      ...base,
      input_json: {
        ...input,
        talkingHeadAvatar: {
          ...(input.talkingHeadAvatar as Record<string, unknown>),
          mode: "full",
          sceneSetting: "influencer_photo",
          maxTotalSeconds: 90,
          backgroundMedia: [],
        },
      },
    };
  };
  const shortWords = (count: number) => Array.from({ length: count }, () => "go").join(" ");
  await assert.rejects(
    () => runGenerateHookVideoJob(makeFullAvatarJob(shortWords(185)), unusedContext),
    (err: unknown) => {
      assert.ok(err instanceof ProviderRequestNotSubmittedError);
      assert.match(err.message, /60 seconds/i);
      return true;
    },
  );
});

test("silent_reaction Cutout parsing, dispatch, paired-audio non-silencing guard, and DB soundtrack recipe/format rules", () => {
  const makeSilentReactionJob = (overrides: {
    model?: string;
    provider?: string;
    generateAudio?: boolean;
    avatarOverrides?: Record<string, unknown>;
  } = {}): BackgroundJobRow => ({
    id: "job-silent-parse-1",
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
    idempotency_key: "idem-silent-parse-1",
    input_json: {
      aspectRatio: "9:16",
      resolution: "720p",
      durationSeconds: 3,
      hookIdea: "Silent reaction cutout",
      promptMode: "direct",
      model: overrides.model ?? "wan_3_0",
      provider: overrides.provider ?? "reapi",
      ...(overrides.generateAudio !== undefined ? { generateAudio: overrides.generateAudio } : {}),
      exploreFormat: "hook",
      workflow: "talking_head",
      userId: "user-1",
      projectId: "proj-1",
      videoId: "vid-silent-parse-1",
      referenceImageUrls: ["https://storage.example.test/person.png"],
      talkingHeadAvatar: {
        version: 1,
        mode: "cutout",
        cutoutStyle: "silent_reaction",
        cutoutGestureCue: "Wide-eyed surprise",
        reactionMotionPrompt: "Eyes widen and jaw drops gently",
        reactionDurationSeconds: 2.5,
        cutoutEndsAtSplit: true,
        usePairedAudio: true,
        textOverlayBeats: [
          { startSec: 0, endSec: 2.5, text: "Wait until you see this", position: "top" },
          { startSec: 2.5, endSec: 8.0, text: "Done in 1 click", position: "middle" },
        ],
        voiceId: "",
        hookScript: "",
        cutoutLayout: "bottom_right_fixed",
        cutoutOutline: true,
        burnCaptions: true,
        backgroundMedia: [
          {
            assetId: "11111111-1111-4111-8111-111111111111",
            url: "https://storage.example.test/demo.mp4",
            kind: "video",
          },
        ],
        ...(overrides.avatarOverrides ?? {}),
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

  // 1) Valid silent_reaction Cutout across wan_3_0, kling_3_0, seedance_2_5 with empty voiceId & hookScript
  for (const [model, dur] of [["wan_3_0", 3], ["kling_3_0", 3], ["seedance_2_5", 4]] as const) {
    const job = makeSilentReactionJob({ model, generateAudio: false });
    (job.input_json as Record<string, unknown>).durationSeconds = dur;
    const parsed = parseGenerateHookVideoInput(job);
    assert.equal(parsed.talkingHeadAvatar?.cutoutStyle, "silent_reaction");
    assert.equal(parsed.talkingHeadAvatar?.reactionModel, model);
    assert.equal(parsed.talkingHeadAvatar?.voiceId, "");
    assert.equal(parsed.talkingHeadAvatar?.hookScript, "");
    assert.equal(parsed.talkingHeadAvatar?.reactionDurationSeconds, 2.5);
    assert.equal(parsed.talkingHeadAvatar?.cutoutEndsAtSplit, true);
    assert.equal(parsed.talkingHeadAvatar?.usePairedAudio, true);
    assert.equal(parsed.talkingHeadAvatar?.textOverlayBeats?.length, 2);
    assert.equal(isSilentReactionCutoutDispatch("reapi", parsed), true);
    assert.equal(isSilentReactionCutoutDispatch("heygen", parsed), false);
    // Paired audio must NOT be silenced by generateAudio === false post-step
    assert.equal(shouldSilenceGeneratedHookVideo(parsed), false);
  }

  // When usePairedAudio is false and demoAudioMode is not original, generateAudio: false still silences cleanly
  const noMusicParsed = parseGenerateHookVideoInput(
    makeSilentReactionJob({ generateAudio: false, avatarOverrides: { usePairedAudio: false } }),
  );
  assert.equal(shouldSilenceGeneratedHookVideo(noMusicParsed), true);

  // When usePairedAudio is false BUT demoAudioMode is "original" ("Use demo's sound"),
  // must NOT silence the muxed demo audio!
  const originalDemoSoundParsed = parseGenerateHookVideoInput(
    makeSilentReactionJob({
      generateAudio: false,
      avatarOverrides: { usePairedAudio: false, demoAudioMode: "original" },
    }),
  );
  assert.equal(shouldSilenceGeneratedHookVideo(originalDemoSoundParsed), false);

  // 2) Rejects invalid silent_reaction inputs (out-of-range duration, invalid beats, wrong provider/model, missing bg, talking cutout missing voice/script)
  assert.throws(
    () => parseGenerateHookVideoInput(makeSilentReactionJob({ avatarOverrides: { reactionDurationSeconds: 1.0 } })),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () => parseGenerateHookVideoInput(makeSilentReactionJob({ avatarOverrides: { reactionDurationSeconds: 7.0 } })),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeSilentReactionJob({
          avatarOverrides: { textOverlayBeats: [{ startSec: 3, endSec: 2, text: "Backwards" }] },
        }),
      ),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeSilentReactionJob({
          avatarOverrides: {
            textOverlayBeats: Array.from({ length: 11 }, (_, i) => ({
              startSec: i,
              endSec: i + 0.5,
              text: `Beat ${i}`,
            })),
          },
        }),
      ),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeSilentReactionJob({
          avatarOverrides: { textOverlayBeats: [{ startSec: 0, endSec: 2, text: "x".repeat(121) }] },
        }),
      ),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () => parseGenerateHookVideoInput(makeSilentReactionJob({ provider: "openrouter" })),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () => parseGenerateHookVideoInput(makeSilentReactionJob({ model: "flux_3" })),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () => parseGenerateHookVideoInput(makeSilentReactionJob({ avatarOverrides: { backgroundMedia: [] } })),
    ProviderRequestNotSubmittedError,
  );
  // Talking cutout stays strictly validated (cannot omit voiceId or hookScript)
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeSilentReactionJob({
          model: "heygen_avatar_6",
          provider: "heygen",
          avatarOverrides: { cutoutStyle: "talking", voiceId: "", hookScript: "" },
        }),
      ),
    ProviderRequestNotSubmittedError,
  );

  // 3) explore-reference-soundtrack rejects hook_vocal and accepts talking_head
  const env = { GCP_STORAGE_PUBLIC_BASE_URL: "https://cdn.example.test", GCP_STORAGE_BUCKET: "ugc-bucket" };
  const sha = "b".repeat(64);
  assert.equal(
    toDbExplorePairedReference(
      {
        id: "hook-vocal-1",
        format: "hook",
        workflow_recipe: "hook_vocal",
        status: "published",
        audio_url: "https://cdn.example.test/explore/library/v1/hook-vocal-1/audio.mp3",
        audio_sha256: sha,
      },
      env,
    ),
    null,
  );
  const talkingHeadRef = toDbExplorePairedReference(
    {
      id: "th-silent-cutout-1",
      format: "talking_head",
      workflow_recipe: "cutout_avatar",
      status: "published",
      audio_url: "https://cdn.example.test/explore/library/v1/th-silent-cutout-1/audio.mp3",
      audio_sha256: sha,
      audio_duration_seconds: 14.2,
    },
    env,
  );
  assert.ok(talkingHeadRef);
  assert.equal(talkingHeadRef.format, "talking_head");
  assert.equal(talkingHeadRef.audioStorageKey, "explore/library/v1/th-silent-cutout-1/audio.mp3");
});

test("ReAPI demo-video parsing & dispatch accepts Seedance 2.5 / WAN 3.0 / Kling 4.0 on original-audio talk_demo/sandwich and rejects invalid combos", () => {
  const makeReapiDemoJob = (overrides: {
    model?: string;
    provider?: string;
    resolution?: string;
    durationSeconds?: number;
    referenceAudioUrls?: string[];
    avatarOverrides?: Record<string, unknown>;
  } = {}): BackgroundJobRow => ({
    id: "job-reapi-demo-parse-1",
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
    idempotency_key: "idem-reapi-demo-parse-1",
    input_json: {
      aspectRatio: "9:16",
      resolution: overrides.resolution ?? "720p",
      durationSeconds: overrides.durationSeconds ?? 8,
      hookIdea: "AirLearn crying sandwich hook",
      promptMode: "direct",
      model: overrides.model ?? "seedance_2_5",
      provider: overrides.provider ?? "reapi",
      exploreFormat: "hook",
      workflow: "talking_head",
      userId: "user-1",
      projectId: "proj-1",
      videoId: "vid-reapi-demo-parse-1",
      referenceImageUrls: ["https://storage.example.test/person.png"],
      ...(overrides.referenceAudioUrls ? { referenceAudioUrls: overrides.referenceAudioUrls } : {}),
      talkingHeadAvatar: {
        version: 1,
        mode: "sandwich",
        demoAudioMode: "original",
        voiceId: "",
        voiceModelId: "eleven_multilingual_v2",
        voiceSpeed: 1,
        hookScript: "Why is Spanish so hard to remember?",
        outroScript: "Try the app right now.",
        cutoutLayout: "bottom_right_fixed",
        burnCaptions: false,
        sceneSetting: "influencer_photo",
        backgroundMedia: [
          {
            assetId: "11111111-1111-4111-8111-111111111111",
            url: "https://storage.example.test/demo.mp4",
            kind: "video",
            durationSeconds: 5.4,
            trimStartSec: 2.0,
            trimEndSec: 7.4,
          },
        ],
        ...(overrides.avatarOverrides ?? {}),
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

  // 1) Seedance 2.5, WAN 3.0, and Kling 4.0 parse cleanly with empty voiceId and dispatch to ReAPI demo video path
  for (const model of ["seedance_2_5", "wan_3_0", "kling_4_0"] as const) {
    const parsed = parseGenerateHookVideoInput(makeReapiDemoJob({ model }));
    assert.equal(parsed.model, model);
    assert.equal(parsed.talkingHeadAvatar?.mode, "sandwich");
    assert.equal(parsed.talkingHeadAvatar?.demoAudioMode, "original");
    assert.equal(parsed.talkingHeadAvatar?.voiceId, "");
    assert.equal(parsed.talkingHeadAvatar?.burnCaptions, false);
    assert.equal(isReapiDemoVideoDispatch("reapi", parsed), true);
    assert.equal(isReapiDemoVideoDispatch("heygen", parsed), false);
    assert.equal(isSilentReactionCutoutDispatch("reapi", parsed), false);
  }

  // 2) Optional voice reference audio allowed on Seedance 2.5 & WAN 3.0, rejected on Kling 4.0
  const seedanceWithVoice = parseGenerateHookVideoInput(
    makeReapiDemoJob({
      model: "seedance_2_5",
      referenceAudioUrls: ["https://storage.example.test/voice.mp3"],
    }),
  );
  assert.deepEqual(seedanceWithVoice.referenceAudioUrls, ["https://storage.example.test/voice.mp3"]);
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeReapiDemoJob({
          model: "kling_4_0",
          referenceAudioUrls: ["https://storage.example.test/voice.mp3"],
        }),
      ),
    ProviderRequestNotSubmittedError,
  );

  // 3) Rejects voiceover demoAudioMode, non-talk_demo/sandwich modes, and >17s speech clips on ReAPI demo video
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeReapiDemoJob({
          avatarOverrides: { demoAudioMode: "voiceover", demoScript: "Watch this app." },
        }),
      ),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeReapiDemoJob({
          avatarOverrides: { mode: "full", backgroundMedia: [] },
        }),
      ),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeReapiDemoJob({
          avatarOverrides: {
            hookScript: Array.from({ length: 65 }, (_, i) => `word${i}`).join(" "),
          },
        }),
      ),
    ProviderRequestNotSubmittedError,
  );
});

test("Original sound (Kling Motion Control + source audio) parses cleanly for Full & Sandwich and rejects malformed jobs", () => {
  const makeSourceMotionJob = (overrides: {
    model?: string;
    provider?: string;
    durationSeconds?: number;
    referenceAudioUrls?: string[];
    avatarOverrides?: Record<string, unknown>;
  } = {}): BackgroundJobRow => ({
    id: "job-th-source-motion-1",
    job_type: "generate_hook_video",
    project_id: "proj-1",
    user_id: "user-1",
    status: "queued",
    stage: "queued",
    progress: 0,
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
    idempotency_key: "idem-th-source-motion-1",
    input_json: {
      aspectRatio: "9:16",
      resolution: "720p",
      durationSeconds: overrides.durationSeconds ?? 8,
      hookIdea: "Talking Head Original Sound (sandwich)",
      promptMode: "direct",
      model: overrides.model ?? "kling_motion_control",
      provider: overrides.provider ?? "reapi",
      exploreFormat: "hook",
      workflow: "talking_head",
      userId: "user-1",
      projectId: "proj-1",
      videoId: "vid-th-source-motion-1",
      referenceImageUrls: ["https://storage.example.test/person.png"],
      ...(overrides.referenceAudioUrls ? { referenceAudioUrls: overrides.referenceAudioUrls } : {}),
      talkingHeadAvatar: {
        version: 1,
        mode: "sandwich",
        useSourceAudioMotion: true,
        demoAudioMode: "original",
        sourceFrameUrl: "https://storage.example.test/source-frame.png",
        sourceVideoUrl: "https://storage.example.test/airlearn.mp4",
        sourceMotionSegments: [
          { role: "hook", startSec: 0, endSec: 2.07 },
          { role: "outro", startSec: 7.47, endSec: 8.77 },
        ],
        voiceId: "",
        voiceModelId: "eleven_v4",
        voiceSpeed: 1,
        hookScript: "",
        cutoutLayout: "bottom_right_fixed",
        burnCaptions: false,
        backgroundMedia: [
          {
            assetId: "11111111-1111-4111-8111-111111111111",
            url: "https://storage.example.test/demo.mp4",
            kind: "video",
            durationSeconds: 5.4,
          },
        ],
        ...(overrides.avatarOverrides ?? {}),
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

  // 1) Valid AirLearn sandwich source-audio motion job parses & dispatches cleanly
  const parsedSandwich = parseGenerateHookVideoInput(makeSourceMotionJob());
  assert.equal(parsedSandwich.model, "kling_motion_control");
  assert.equal(parsedSandwich.talkingHeadAvatar?.useSourceAudioMotion, true);
  assert.equal(parsedSandwich.talkingHeadAvatar?.sourceMotionSegments?.length, 2);
  assert.equal(parsedSandwich.talkingHeadAvatar?.voiceId, "");
  assert.equal(parsedSandwich.talkingHeadAvatar?.hookScript, "");
  assert.equal(parsedSandwich.talkingHeadAvatar?.burnCaptions, false);
  assert.equal(isTalkingHeadSourceAudioMotionDispatch("reapi", parsedSandwich), true);
  assert.equal(isTalkingHeadSourceAudioMotionDispatch("heygen", parsedSandwich), false);
  assert.equal(shouldSilenceGeneratedHookVideo({ generateAudio: false, talkingHeadAvatar: parsedSandwich.talkingHeadAvatar }), false);

  // 2) Valid single-clip Full hook source-audio motion job parses cleanly with empty backgroundMedia
  const parsedFull = parseGenerateHookVideoInput(
    makeSourceMotionJob({
      durationSeconds: 4,
      avatarOverrides: {
        mode: "full",
        demoAudioMode: undefined,
        sourceMotionSegments: [{ role: "hook", startSec: 0, endSec: 2.23 }],
        backgroundMedia: [],
      },
    }),
  );
  assert.equal(parsedFull.talkingHeadAvatar?.mode, "full");
  assert.equal(parsedFull.talkingHeadAvatar?.sourceMotionSegments?.length, 1);
  assert.equal(isTalkingHeadSourceAudioMotionDispatch("reapi", parsedFull), true);

  // 3) Rejects non-kling_motion_control model, cutout mode, missing sourceVideoUrl, invalid segments, or attached audio ref
  assert.throws(
    () => parseGenerateHookVideoInput(makeSourceMotionJob({ model: "seedance_2_5" })),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeSourceMotionJob({ avatarOverrides: { mode: "cutout" } }),
      ),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeSourceMotionJob({ avatarOverrides: { sourceVideoUrl: undefined } }),
      ),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeSourceMotionJob({
          avatarOverrides: {
            sourceMotionSegments: [{ role: "hook", startSec: 0, endSec: 2.07 }], // missing outro for sandwich
          },
        }),
      ),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      parseGenerateHookVideoInput(
        makeSourceMotionJob({
          referenceAudioUrls: ["https://storage.example.test/voice.mp3"],
        }),
      ),
    ProviderRequestNotSubmittedError,
  );
});

test("MAGI-2 Talking Cutout parses cleanly without ElevenLabs voiceId and dispatches on ReAPI", () => {
  assert.equal(resolveHookVideoProvider({ model: "magi_2", provider: "reapi" }, null), "reapi");
  const magiJob: BackgroundJobRow = {
    id: "job-magi2-parse-1",
    user_id: "user-1",
    project_id: "ai-studio",
    job_type: "generate_hook_video",
    input_json: {
      aspectRatio: "9:16",
      resolution: "1080p",
      durationSeconds: 8,
      hookIdea: "This workflow replaces three tools in ten seconds.",
      promptMode: "direct",
      model: "magi_2",
      provider: "reapi",
      exploreFormat: "hook",
      workflow: "talking_head",
      userId: "user-1",
      projectId: "ai-studio",
      videoId: "vid-magi2-parse",
      referenceImageUrls: ["https://storage.example.test/face.png"],
      talkingHeadAvatar: {
        version: 1,
        mode: "cutout",
        cutoutStyle: "talking",
        voiceId: "",
        voiceModelId: "eleven_v3",
        voiceSpeed: 1,
        hookScript: "This workflow replaces three tools in ten seconds.",
        cutoutLayout: "bottom_right_fixed",
        burnCaptions: true,
        backgroundMedia: [
          {
            assetId: "11111111-1111-4111-8111-111111111111",
            url: "https://storage.example.test/demo.mp4",
            kind: "video",
            durationSeconds: 8,
          },
        ],
      },
    },
  } as never;

  const parsed = parseGenerateHookVideoInput(magiJob);
  assert.equal(parsed.model, "magi_2");
  assert.equal(parsed.provider, "reapi");
  assert.equal(isMagi2CutoutDispatch("reapi", parsed), true);
  assert.equal(shouldSilenceGeneratedHookVideo(parsed), false);
});
