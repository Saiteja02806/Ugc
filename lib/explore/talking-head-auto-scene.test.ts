import assert from "node:assert/strict";
import test from "node:test";

import {
  buildTalkingHeadAutoPrompt,
  composeTalkingHeadAvatarMasterScript,
  computeTalkingHeadBackgroundDemoSeconds,
  computeTalkingHeadBatchBilledSecondsPerVideo,
  CUTOUT_STYLES,
  estimateTalkingHeadAvatarDurations,
  getDefaultTalkingHeadAutoModel,
  getTalkingHeadAutoDurations,
  getTalkingHeadAutoModelOptions,
  getTalkingHeadAutoScriptError,
  getTalkingHeadAvatarValidationError,
  isCutoutStyle,
  isSilentReactionCutoutModel,
  isTalkingHeadAutoModel,
  isTalkingHeadDemoAudioMode,
  isTalkingHeadDemoPlaybackSpeed,
  isTalkingHeadDemoVideoModel,
  isTalkingHeadSourceAudioMode,
  normalizeTalkingHeadDeliveryStyle,
  recommendTalkingHeadAutoDuration,
  resolveCutoutTargetDuration,
  resolveTalkingHeadDemoClipDurationSeconds,
  resolveTalkingHeadSourceAudioMotionSpec,
  SILENT_REACTION_CUTOUT_MODELS,
  supportsTalkingHeadVoiceReference,
  TALKING_HEAD_AUTO_SCENE_PROFILES,
  TALKING_HEAD_CLEAR_FRAME_OVERRIDES,
  TALKING_HEAD_CUTOUT_TARGET_DURATIONS,
  TALKING_HEAD_DEFAULT_ORIGINAL_SOUND_IDS,
  TALKING_HEAD_DEMO_AUDIO_MODES,
  TALKING_HEAD_DEMO_PLAYBACK_SPEEDS,
  TALKING_HEAD_DEMO_VIDEO_MODELS,
  TALKING_HEAD_SOURCE_AUDIO_MODES,
  talkingHeadModeSupportsDemoAudioToggle,
  talkingHeadModeSupportsDemoVideoModel,
  talkingHeadModeSupportsOriginalDemoAudio,
} from "./talking-head-auto-scene.ts";
import {
  resolveReferenceSectionTimings,
  talkingHeadBlueprintVersionsPayload,
  talkingHeadSectionsRemixPayload,
} from "./talking-head-script-remix.ts";
import { createWorkflowSession, parseWorkflowSession } from "./workflow-session.ts";
import { TALKING_HEAD_AUTO_SCENE_PROFILES as WORKER_SCENE_PROFILES } from "../../worker/dist/lib/talking-head-auto-prompt.js";
import { visibleTalkingHeadReferences } from "./talking-head-reference.ts";
import catalog from "./talking-head-reference-catalog.json" with { type: "json" };

test("talking-head auto-scene model allowlist and voice capabilities", () => {
  assert.equal(isTalkingHeadAutoModel("seedance_2_5"), true);
  assert.equal(isTalkingHeadAutoModel("wan_3_0"), true);
  assert.equal(isTalkingHeadAutoModel("kling_4_0"), true);
  assert.equal(isTalkingHeadAutoModel("kling_3_0"), false);
  assert.equal(isTalkingHeadAutoModel("google_omni"), false);
  assert.equal(isTalkingHeadAutoModel("kling_motion_control"), false);

  assert.equal(supportsTalkingHeadVoiceReference("seedance_2_5"), true);
  assert.equal(supportsTalkingHeadVoiceReference("wan_3_0"), true);
  assert.equal(supportsTalkingHeadVoiceReference("kling_4_0"), false);

  assert.equal(getDefaultTalkingHeadAutoModel(["kling_4_0", "wan_3_0", "seedance_2_5"]), "seedance_2_5");
  assert.equal(getDefaultTalkingHeadAutoModel(["kling_4_0", "wan_3_0"]), "wan_3_0");
  assert.equal(getDefaultTalkingHeadAutoModel(["kling_4_0"]), "kling_4_0");

  const options = getTalkingHeadAutoModelOptions(["seedance_2_5", "wan_3_0", "kling_4_0", "kling_3_0"]);
  assert.deepEqual(
    options.map((option) => ({ value: option.value, supportsVoice: option.supportsVoice })),
    [
      { value: "seedance_2_5", supportsVoice: true },
      { value: "wan_3_0", supportsVoice: true },
      { value: "kling_4_0", supportsVoice: false },
    ],
  );
});

test("talking-head auto-scene durations and script speech estimation", () => {
  assert.equal(getTalkingHeadAutoDurations("seedance_2_5")[0], 4);
  assert.equal(getTalkingHeadAutoDurations("seedance_2_5").at(-1), 30);
  assert.equal(getTalkingHeadAutoDurations("wan_3_0")[0], 3);
  assert.equal(getTalkingHeadAutoDurations("wan_3_0").at(-1), 30);
  assert.equal(getTalkingHeadAutoDurations("kling_4_0")[0], 3);
  assert.equal(getTalkingHeadAutoDurations("kling_4_0").at(-1), 30);

  const twentyWords = Array.from({ length: 20 }, (_, i) => `word${i}`).join(" ");
  // 20 words / 2.8 wps ≈ 7.2s -> recommends 8s
  assert.equal(recommendTalkingHeadAutoDuration("seedance_2_5", twentyWords), 8);
  assert.equal(recommendTalkingHeadAutoDuration("wan_3_0", "Quick three words"), 3);
  assert.equal(recommendTalkingHeadAutoDuration("seedance_2_5", "", 9.2), 9);
  assert.equal(recommendTalkingHeadAutoDuration("seedance_2_5", "", 9.6), 10);
  // Overflowing full story (~43s) caps to preferred 15s target when requested
  const hundredWords = Array.from({ length: 100 }, (_, i) => `word${i}`).join(" ");
  assert.equal(
    recommendTalkingHeadAutoDuration("seedance_2_5", hundredWords, undefined, {
      preferTargetOnOverflow: 15,
    }),
    15,
  );

  assert.equal(getTalkingHeadAutoScriptError("", 8, true) !== null, true);
  assert.equal(getTalkingHeadAutoScriptError(twentyWords, 8, true), null);
  assert.match(getTalkingHeadAutoScriptError(twentyWords, 5, true) ?? "", /needs about/i);
  // Sound off allows silent talking-head delivery without trapping the user
  assert.equal(getTalkingHeadAutoScriptError(twentyWords, 5, false), null);
});

test("talking-head auto-scene prompt stays concise and encodes voice + identity roles", () => {
  const withoutVoice = buildTalkingHeadAutoPrompt({
    script: "Wait until you see what this app just built in thirty seconds.",
    durationSeconds: 6,
    generateAudio: true,
    voiceReference: false,
    identityPhotoCount: 2,
  });
  assert.match(withoutVoice, /Animate Image 1 into a 6s handheld selfie/);
  assert.match(withoutVoice, /Image 2 is the main face identity reference and Image 3 supports/);
  assert.match(withoutVoice, /SPOKEN SCRIPT/);
  assert.match(withoutVoice, /"Wait until you see what this app just built in thirty seconds\."/);
  assert.match(withoutVoice, /SOUND SETTING: ON/);
  assert.ok(withoutVoice.length < 1_500, "Stage 2 prompt must remain concise");

  const withVoice = buildTalkingHeadAutoPrompt({
    script: "Stop wasting three hours editing every clip.",
    durationSeconds: 5,
    generateAudio: true,
    voiceReference: true,
    identityPhotoCount: 1,
  });
  assert.match(withVoice, /Audio 1 guides vocal timbre and delivery only/);
  assert.match(withVoice, /VOICE DELIVERY: Match Audio 1/);
  assert.match(withVoice, /Image 2 is the main face identity reference;/);

  const silent = buildTalkingHeadAutoPrompt({
    script: "Quick silent test.",
    durationSeconds: 4,
    generateAudio: false,
    voiceReference: false,
    identityPhotoCount: 1,
  });
  assert.match(silent, /SOUND SETTING: OFF/);
});

test("sophia clear frame override pins verified 0.40s frame hash", () => {
  const sophia = TALKING_HEAD_CLEAR_FRAME_OVERRIDES["talking-sophia-designsthings"];
  assert.ok(sophia);
  assert.equal(sophia.fileName, "talking-sophia-designsthings-clear.png");
  assert.equal(sophia.frameTimeSeconds, 0.4);
  assert.equal(sophia.width, 720);
  assert.equal(sophia.height, 1280);
  assert.match(sophia.frameSha256, /^[a-f0-9]{64}$/);
});

test("all 11 visible Talking Head cards have scene profiles matching the worker and deliveryStyle validation", () => {
  const visible = visibleTalkingHeadReferences(catalog.items);
  assert.equal(visible.length, 11);
  assert.equal(visible.some((item) => item.id === "talking-katiemeidt8"), false);
  assert.equal(visible.some((item) => item.id === "talking-studyfetchlauren"), false);
  const appKeys = Object.keys(TALKING_HEAD_AUTO_SCENE_PROFILES).sort();
  const workerKeys = Object.keys(WORKER_SCENE_PROFILES).sort();
  assert.deepEqual(appKeys, workerKeys);
  for (const item of visible) {
    assert.ok(item.id in TALKING_HEAD_AUTO_SCENE_PROFILES, `Missing scene profile for ${item.id}`);
  }
  assert.equal(normalizeTalkingHeadDeliveryStyle("  Excited   and fast "), "Excited and fast");
  assert.equal(normalizeTalkingHeadDeliveryStyle("   "), undefined);
  assert.throws(() => normalizeTalkingHeadDeliveryStyle("x".repeat(241)), /240 characters/);
  assert.throws(() => normalizeTalkingHeadDeliveryStyle("bad\u0007text"), /control characters/);

  const cardPrompt = buildTalkingHeadAutoPrompt({
    referenceId: "talking-car-story-full",
    script: "Here is the shortcut nobody talks about.",
    durationSeconds: 5,
    generateAudio: true,
    identityPhotoCount: 1,
    deliveryStyle: "Dry sarcastic delivery",
  });
  assert.match(cardPrompt, /parked-car handheld selfie framing/i);
  assert.match(cardPrompt, /Plain iced cup with a straw/i);
  assert.match(cardPrompt, /Dry sarcastic delivery/);
  assert.match(cardPrompt, /hold relaxed eye contact and expression softly if any time remains/i);
});

test("resolveCutoutTargetDuration handles manual presets (10/15/20/30) and Auto demo-duration edge cases", () => {
  assert.deepEqual([...TALKING_HEAD_CUTOUT_TARGET_DURATIONS], [10, 15, 20, 30]);

  // Manual explicit overrides take precedence over uploaded demo seconds
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: 10, demoVideoSeconds: 22 }),
    { seconds: 10, isAuto: false, source: "manual" },
  );
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: 30, demoVideoSeconds: 12 }),
    { seconds: 30, isAuto: false, source: "manual" },
  );

  // Auto with uploaded video demo in [10, 30] matches exact rounded demo seconds
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: null, demoVideoSeconds: 14.2 }),
    { seconds: 14, isAuto: true, source: "demo_video" },
  );
  // Auto with mixed video + screenshots adds 3.5s per slide
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: null, demoVideoSeconds: 10, demoImageCount: 2 }),
    { seconds: 17, isAuto: true, source: "demo_video" },
  );
  // Auto clamps short (<10s) video up to 10s floor and long (>30s) video down to 30s Cutout cap
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: null, demoVideoSeconds: 4.5 }),
    { seconds: 10, isAuto: true, source: "demo_video" },
  );
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: null, demoVideoSeconds: 45 }),
    { seconds: 30, isAuto: true, source: "demo_video" },
  );
  // Auto with static screenshots only (~4s/slide, clamped 10..30)
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: null, demoImageCount: 3 }),
    { seconds: 12, isAuto: true, source: "demo_slides" },
  );
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: null, demoImageCount: 1 }),
    { seconds: 10, isAuto: true, source: "demo_slides" },
  );
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: null, demoImageCount: 9 }),
    { seconds: 30, isAuto: true, source: "demo_slides" },
  );
  // Auto with reference video (no demo uploaded yet) uses reference duration clamped 10..30
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: null, referenceDurationSeconds: 19.4 }),
    { seconds: 19, isAuto: true, source: "reference" },
  );
  // Auto with nothing uploaded yet falls back to punchy 15s default
  assert.deepEqual(
    resolveCutoutTargetDuration({ selectedDuration: null }),
    { seconds: 15, isAuto: true, source: "default" },
  );
});

test("silent_reaction Cutout validation skips voice/script, enforces bounds, preserves talking Cutout, and updates talking-katiemeidt8 props", () => {
  assert.deepEqual([...CUTOUT_STYLES], ["talking", "silent_reaction"]);
  assert.equal(isCutoutStyle("talking"), true);
  assert.equal(isCutoutStyle("silent_reaction"), true);
  assert.equal(isCutoutStyle("other"), false);
  assert.deepEqual([...SILENT_REACTION_CUTOUT_MODELS], ["wan_3_0", "kling_3_0", "seedance_2_5"]);
  assert.equal(isSilentReactionCutoutModel("wan_3_0"), true);
  assert.equal(isSilentReactionCutoutModel("kling_3_0"), true);
  assert.equal(isSilentReactionCutoutModel("seedance_2_5"), true);
  assert.equal(isSilentReactionCutoutModel("heygen_avatar_6"), false);

  // Valid silent_reaction Cutout without voiceId or hookScript
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      reactionDurationSeconds: 2.5,
      reactionMotionPrompt: "Slow surprised double-take pointing up at the app screen.",
      textOverlayBeats: [
        { startSec: 0, endSec: 2.5, text: "Wait until you see this", position: "top" },
        { startSec: 2.5, endSec: 6, text: "Auto-syncs in 3 seconds", position: "middle" },
      ],
    }),
    null,
  );

  // Requires background media
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      backgroundMediaCount: 0,
      hasSceneReference: false,
    }) ?? "",
    /demo video or screenshot background/i,
  );

  // Enforces reactionDurationSeconds [1.5, 6]
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      reactionDurationSeconds: 1.0,
    }) ?? "",
    /1\.5 and 6/,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      reactionDurationSeconds: 6.5,
    }) ?? "",
    /1\.5 and 6/,
  );

  // Enforces reactionMotionPrompt <= 500 chars and no control chars
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      reactionMotionPrompt: "a".repeat(501),
    }) ?? "",
    /500 characters/i,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      reactionMotionPrompt: "bad\u0007prompt",
    }) ?? "",
    /control characters/i,
  );

  // Enforces textOverlayBeats count, text length, and timing bounds
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      textOverlayBeats: Array.from({ length: 11 }, (_, i) => ({
        startSec: i,
        endSec: i + 1,
        text: `Beat ${i + 1}`,
      })),
    }) ?? "",
    /up to 10/i,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      textOverlayBeats: [{ startSec: 2, endSec: 2, text: "Invalid range" }],
    }) ?? "",
    /0 to 30 seconds/i,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      textOverlayBeats: [{ startSec: 0, endSec: 3, text: "x".repeat(121) }],
    }) ?? "",
    /120/,
  );

  // Talking Cutout STILL requires voiceId and hookScript
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "talking",
      backgroundMediaCount: 1,
      hasSceneReference: false,
    }) ?? "",
    /voice/i,
  );

  // talking-katiemeidt8 updated prop description
  assert.match(
    TALKING_HEAD_AUTO_SCENE_PROFILES["talking-katiemeidt8"].propsLocked,
    /clear water cup and blue flavor squeeze bottle/i,
  );
});

test("demoAudioMode='original' allows blank demoScript, preserves billing, validates total length, persists in session, and informs AI remix", () => {
  assert.deepEqual([...TALKING_HEAD_DEMO_AUDIO_MODES], ["voiceover", "original"]);
  assert.equal(isTalkingHeadDemoAudioMode("voiceover"), true);
  assert.equal(isTalkingHeadDemoAudioMode("original"), true);
  assert.equal(isTalkingHeadDemoAudioMode("mute"), false);
  assert.equal(talkingHeadModeSupportsOriginalDemoAudio("talk_demo"), true);
  assert.equal(talkingHeadModeSupportsOriginalDemoAudio("sandwich"), true);
  assert.equal(talkingHeadModeSupportsOriginalDemoAudio("full"), false);
  assert.equal(talkingHeadModeSupportsOriginalDemoAudio("cutout"), false);
  assert.equal(talkingHeadModeSupportsDemoAudioToggle("talk_demo"), true);
  assert.equal(talkingHeadModeSupportsDemoAudioToggle("sandwich"), true);
  assert.equal(talkingHeadModeSupportsDemoAudioToggle("cutout"), true);
  assert.equal(talkingHeadModeSupportsDemoAudioToggle("full"), false);

  // Cutout accepts optional demoAudioMode='original' (still requiring voice+script on Talking Cutout) while Full rejects it
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      voiceId: "voice-123",
      hookScript: "Watch this app work.",
      demoScript: "Tap once and see the result.",
      demoAudioMode: "original",
      backgroundMediaCount: 1,
      hasSceneReference: false,
    }),
    null,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      voiceId: "voice-123",
      hookScript: "",
      demoAudioMode: "original",
      backgroundMediaCount: 1,
      hasSceneReference: false,
    }) ?? "",
    /opening hook script/i,
  );
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      demoAudioMode: "original",
      backgroundMediaCount: 1,
      hasSceneReference: false,
    }),
    null,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "full",
      voiceId: "voice-123",
      hookScript: "Just me talking.",
      demoAudioMode: "original",
      backgroundMediaCount: 0,
      hasSceneReference: true,
    }) ?? "",
    /Talk \+ Demo, Talk → Demo → Talk, and Cutout Explainer/i,
  );

  // Trimmed demo duration helper
  assert.equal(
    computeTalkingHeadBackgroundDemoSeconds([
      { kind: "video", durationSeconds: 12, trimStartSec: 2, trimEndSec: 7.4 },
      { kind: "image" },
    ]),
    8.9,
  );

  // Talk + Demo with demoAudioMode='original' and NO demoScript passes validation
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "talk_demo",
      voiceId: "voice-123",
      hookScript: "Why is Spanish so hard to remember?",
      demoScript: "",
      demoAudioMode: "original",
      demoMediaSeconds: 5.4,
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }),
    null,
  );

  // Sandwich with demoAudioMode='original' requires Hook + Outro, skips Demo
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "sandwich",
      voiceId: "voice-123",
      hookScript: "Why is Spanish so hard?",
      demoScript: "",
      outroScript: "Try the app right now.",
      demoAudioMode: "original",
      demoMediaSeconds: 5.4,
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }),
    null,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "sandwich",
      voiceId: "voice-123",
      hookScript: "Why is Spanish so hard?",
      demoScript: "",
      outroScript: "",
      demoAudioMode: "original",
      demoMediaSeconds: 5.4,
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }) ?? "",
    /closing CTA/i,
  );

  // Default voiceover mode STILL requires demoScript
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "talk_demo",
      voiceId: "voice-123",
      hookScript: "Why is Spanish so hard?",
      demoScript: "",
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }) ?? "",
    /demo voiceover/i,
  );

  // Rejects original demo audio on pure Talking Head (full) mode (no demo media)
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "full",
      voiceId: "voice-123",
      hookScript: "Quick talking head",
      demoAudioMode: "original",
      backgroundMediaCount: 0,
      hasSceneReference: true,
    }) ?? "",
    /Talk \+ Demo, Talk → Demo → Talk, and Cutout Explainer/i,
  );

  // Rejects if Hook + trimmed Demo + Outro exceeds 90s cap
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "talk_demo",
      voiceId: "voice-123",
      hookScript: Array.from({ length: 120 }, (_, i) => `word${i}`).join(" "),
      demoAudioMode: "original",
      demoMediaSeconds: 55,
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }) ?? "",
    /90 seconds/i,
  );

  // Master script & billing exclude demoScript while totalEstimatedSeconds includes demoMediaSeconds
  const composed = composeTalkingHeadAvatarMasterScript({
    mode: "sandwich",
    hookScript: "Hook line here.",
    demoScript: "Stale demo voiceover that must be ignored.",
    outroScript: "Closing line here.",
    demoAudioMode: "original",
  });
  assert.equal(composed.fullScript, "Hook line here. Closing line here.");

  const est = estimateTalkingHeadAvatarDurations({
    mode: "sandwich",
    hookScript: "Hook line here.",
    demoScript: "Long stale demo voiceover text that should not count toward speech.",
    outroScript: "Closing line here.",
    demoAudioMode: "original",
    demoMediaSeconds: 6.5,
  });
  assert.equal(est.demoSeconds, 6.5);
  assert.ok(est.totalEstimatedSeconds >= est.hookSeconds + 6.5 + est.outroSeconds - 0.1);
  assert.equal(est.billedAvatarSeconds, 3);

  // Session persistence round-trips talkingHeadDemoAudioMode
  const session = createWorkflowSession("user-1");
  session.talkingHeadDemoAudioMode = "original";
  const parsed = parseWorkflowSession(session, "user-1");
  assert.equal(parsed.talkingHeadDemoAudioMode, "original");
  assert.throws(
    () => parseWorkflowSession({ ...session, talkingHeadDemoAudioMode: "invalid" }, "user-1"),
  );

  // Script Remix payloads skip demoScript when demoAudioMode='original' and surface referenceCutTimings
  const cutMarkers = [
    { label: "Hook", startSeconds: 0, endSeconds: 2.07 },
    { label: "Demo", startSeconds: 2.07, endSeconds: 7.47 },
    { label: "CTA", startSeconds: 7.47, endSeconds: 8.77 },
  ];
  assert.deepEqual(resolveReferenceSectionTimings(cutMarkers), {
    hookSeconds: 2.1,
    demoSeconds: 5.4,
    outroSeconds: 1.3,
  });

  const sectionsPayload = JSON.parse(
    talkingHeadSectionsRemixPayload({
      avatarMode: "sandwich",
      hookScript: "Why is this so hard?",
      demoScript: "Old demo line",
      outroScript: "Download now.",
      demoAudioMode: "original",
      referenceContext: { cutMarkers },
      businessContext: { businessName: "LingoApp" },
    }),
  );
  assert.equal(sectionsPayload.needDemo, false);
  assert.equal(sectionsPayload.needOutro, true);
  assert.equal(sectionsPayload.demoAudioMode, "original");
  assert.equal(sectionsPayload.sourceSections.demoScript, "");
  assert.equal(sectionsPayload.wordCeilings.demoScript, 0);
  assert.deepEqual(sectionsPayload.referenceCutTimings, {
    hookSeconds: 2.1,
    demoSeconds: 5.4,
    outroSeconds: 1.3,
  });

  const versionsPayload = JSON.parse(
    talkingHeadBlueprintVersionsPayload({
      avatarMode: "talk_demo",
      count: 3,
      concept: "auto",
      demoAudioMode: "original",
      referenceContext: { cutMarkers },
      businessContext: { businessName: "LingoApp" },
    }),
  );
  assert.equal(versionsPayload.needDemo, false);
  assert.equal(versionsPayload.demoAudioMode, "original");
  assert.match(versionsPayload.wordTargets.demoScript, /0 words/i);
});

test("manual demo playbackSpeed scales duration accurately and persists cleanly in WorkflowSession", () => {
  assert.deepEqual([...TALKING_HEAD_DEMO_PLAYBACK_SPEEDS], [1, 1.25, 1.5, 2]);
  assert.equal(isTalkingHeadDemoPlaybackSpeed(1), true);
  assert.equal(isTalkingHeadDemoPlaybackSpeed(1.25), true);
  assert.equal(isTalkingHeadDemoPlaybackSpeed(1.5), true);
  assert.equal(isTalkingHeadDemoPlaybackSpeed(2), true);
  assert.equal(isTalkingHeadDemoPlaybackSpeed(3), false);
  assert.equal(isTalkingHeadDemoPlaybackSpeed(0.5), false);

  assert.equal(
    computeTalkingHeadBackgroundDemoSeconds([
      { kind: "video", durationSeconds: 12, trimStartSec: 2, trimEndSec: 10, playbackSpeed: 2 },
      { kind: "image" },
    ]),
    7.5,
  );
  assert.equal(
    computeTalkingHeadBackgroundDemoSeconds([
      { kind: "video", durationSeconds: 11, playbackSpeed: 1 },
    ]),
    11,
  );

  const assetUuid = "11111111-1111-4111-8111-111111111111";
  const base = createWorkflowSession("user-speed-1");
  const parsed = parseWorkflowSession(
    {
      ...base,
      talkingHeadBackgroundMedia: [
        {
          id: "clip-1",
          assetId: assetUuid,
          url: "https://storage.googleapis.com/bucket/demo.mp4",
          kind: "video",
          name: "Demo.mp4",
          durationSeconds: 11,
          playbackSpeed: 1.5,
        },
        {
          id: "clip-2",
          assetId: assetUuid,
          url: "https://storage.googleapis.com/bucket/demo2.mp4",
          kind: "video",
          name: "Demo2.mp4",
          durationSeconds: 8,
          playbackSpeed: 1,
        },
      ],
    },
    "user-speed-1",
  );
  assert.equal(parsed.talkingHeadBackgroundMedia?.[0]?.playbackSpeed, 1.5);
  assert.equal(parsed.talkingHeadBackgroundMedia?.[1]?.playbackSpeed, undefined);

  assert.throws(() =>
    parseWorkflowSession(
      {
        ...base,
        talkingHeadBackgroundMedia: [
          {
            assetId: assetUuid,
            url: "https://storage.googleapis.com/bucket/demo.mp4",
            kind: "video",
            name: "Demo.mp4",
            playbackSpeed: 3,
          },
        ],
      },
      "user-speed-1",
    ),
  );
  assert.throws(() =>
    parseWorkflowSession(
      {
        ...base,
        talkingHeadBackgroundMedia: [
          {
            assetId: assetUuid,
            url: "https://storage.googleapis.com/bucket/screen.png",
            kind: "image",
            name: "Screen.png",
            playbackSpeed: 2,
          },
        ],
      },
      "user-speed-1",
    ),
  );
});

test("Talk + Demo and Sandwich stay locked to HeyGen across AI voice and Use demo's sound (no ReAPI demo video unlock)", () => {
  assert.deepEqual([...TALKING_HEAD_DEMO_VIDEO_MODELS], ["seedance_2_5", "wan_3_0", "kling_4_0"]);
  assert.equal(isTalkingHeadDemoVideoModel("seedance_2_5"), true);
  assert.equal(isTalkingHeadDemoVideoModel("wan_3_0"), true);
  assert.equal(isTalkingHeadDemoVideoModel("kling_4_0"), true);
  assert.equal(isTalkingHeadDemoVideoModel("heygen_avatar_6"), false);
  assert.equal(isTalkingHeadDemoVideoModel("kling_3_0"), false);

  // Talk + Demo and Sandwich stay on one predictable HeyGen + ElevenLabs engine in all demo audio modes
  assert.equal(talkingHeadModeSupportsDemoVideoModel("talk_demo", "original"), false);
  assert.equal(talkingHeadModeSupportsDemoVideoModel("sandwich", "original"), false);
  assert.equal(talkingHeadModeSupportsDemoVideoModel("talk_demo", "voiceover"), false);
  assert.equal(talkingHeadModeSupportsDemoVideoModel("sandwich", undefined), false);
  assert.equal(talkingHeadModeSupportsDemoVideoModel("full", "original"), false);
  assert.equal(talkingHeadModeSupportsDemoVideoModel("cutout", "original"), false);

  // Legacy per-clip duration floors & 15s cap helpers remain intact for historical worker recovery
  assert.equal(resolveTalkingHeadDemoClipDurationSeconds("seedance_2_5", "Wait what?"), 4);
  assert.equal(resolveTalkingHeadDemoClipDurationSeconds("wan_3_0", "Wait what?"), 3);
  assert.equal(resolveTalkingHeadDemoClipDurationSeconds("kling_4_0", "Wait what?"), 3);
  const longWords = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
  assert.equal(resolveTalkingHeadDemoClipDurationSeconds("seedance_2_5", longWords), 15);

  // HeyGen duration estimate uses speech duration for billedAvatarSeconds on talk_demo + original demo audio
  const talkDemoHeyGen = estimateTalkingHeadAvatarDurations({
    mode: "talk_demo",
    model: "heygen_avatar_6",
    hookScript: "Stop scrolling now.",
    demoAudioMode: "original",
    demoMediaSeconds: 6,
  });
  assert.equal(talkDemoHeyGen.hookSeconds, 1.1);
  assert.equal(talkDemoHeyGen.outroSeconds, 0);
  assert.equal(talkDemoHeyGen.demoSeconds, 6);
  assert.equal(talkDemoHeyGen.billedAvatarSeconds, 3);
  assert.equal(talkDemoHeyGen.totalEstimatedSeconds, 7.1);

  // Validation: rejects Seedance / WAN / Kling on talk_demo & sandwich even when demoAudioMode === 'original'
  for (const model of ["seedance_2_5", "wan_3_0", "kling_4_0"] as const) {
    for (const mode of ["talk_demo", "sandwich"] as const) {
      assert.match(
        getTalkingHeadAvatarValidationError({
          mode,
          model,
          voiceId: "",
          hookScript: "Stop wasting hours every week.",
          outroScript: mode === "sandwich" ? "Try it right now." : undefined,
          demoAudioMode: "original",
          demoMediaSeconds: 5.4,
          backgroundMediaCount: 1,
          hasSceneReference: true,
        }) ?? "",
        /Talk \+ Demo uses HeyGen/i,
      );
    }
  }

  // Validation: rejects ReAPI model when demoAudioMode !== "original"
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "talk_demo",
      model: "seedance_2_5",
      voiceId: "",
      hookScript: "Why is this so hard?",
      demoScript: "Look at this screen.",
      demoAudioMode: "voiceover",
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }) ?? "",
    /Talk \+ Demo uses HeyGen/i,
  );

  // Validation: HeyGen still requires voiceId even with demoAudioMode='original'
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "talk_demo",
      model: "heygen_avatar_6",
      voiceId: "",
      hookScript: "Why is this so hard?",
      demoAudioMode: "original",
      demoMediaSeconds: 5,
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }) ?? "",
    /voice/i,
  );
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "talk_demo",
      model: "heygen_avatar_6",
      voiceId: "voice-123",
      hookScript: "Why is this so hard?",
      demoAudioMode: "original",
      demoMediaSeconds: 5,
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }),
    null,
  );
});

test("Original sound (Kling Motion Control + source audio) defaults ONLY on the 3 universal hooks, drops AirLearn overrides, fixes Kamile label, and enforces <=30s segments", () => {
  assert.deepEqual([...TALKING_HEAD_SOURCE_AUDIO_MODES], ["custom_script", "original_sound"]);
  assert.equal(isTalkingHeadSourceAudioMode("original_sound"), true);
  assert.equal(isTalkingHeadSourceAudioMode("custom_script"), true);
  assert.equal(isTalkingHeadSourceAudioMode("other"), false);

  // AirLearn custom overrides were removed; generic cutMarker segment logic still works without special-casing
  assert.equal(TALKING_HEAD_DEFAULT_ORIGINAL_SOUND_IDS.has("th-airlearn-spanish-sandwich"), false);
  const genericSandwichSpec = resolveTalkingHeadSourceAudioMotionSpec({
    id: "th-airlearn-spanish-sandwich",
    mode: "sandwich",
    durationSeconds: 8.77,
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 2.0 },
      { label: "Demo", startSeconds: 2.0, endSeconds: 7.47 },
      { label: "CTA", startSeconds: 7.47, endSeconds: 8.77 },
    ],
  });
  assert.ok(genericSandwichSpec);
  assert.equal(genericSandwichSpec.defaultOriginalSound, false);
  assert.equal(genericSandwichSpec.audioPreviewLabel, "Original reference sound");
  assert.deepEqual(genericSandwichSpec.segments, [
    { role: "hook", startSec: 0, endSec: 2 },
    { role: "outro", startSec: 7.47, endSec: 8.77 },
  ]);
  assert.equal(genericSandwichSpec.billedSeconds, 8);

  // Only the 3 universal Talk + Silent Demo hooks default to Original sound
  const discoverySpec = resolveTalkingHeadSourceAudioMotionSpec({
    id: "talking-discovery-hook-v2",
    mode: "full",
    durationSeconds: 2.23,
  });
  assert.ok(discoverySpec);
  assert.equal(discoverySpec.defaultOriginalSound, true);
  assert.equal(discoverySpec.billedSeconds, 4);
  assert.equal(discoverySpec.hookEndSec, 2.23);

  const turtleSpec = resolveTalkingHeadSourceAudioMotionSpec({
    id: "talking-bittenbyaturtle-hook-v2",
    mode: "full",
    durationSeconds: 2.93,
  });
  assert.ok(turtleSpec);
  assert.equal(turtleSpec.defaultOriginalSound, true);
  assert.equal(turtleSpec.hookEndSec, 2.83); // trims trailing 0.05s edge beep
  assert.equal(turtleSpec.billedSeconds, 4);

  const kamileSpec = resolveTalkingHeadSourceAudioMotionSpec({
    id: "talking-kamile-kitchen-discovery",
    mode: "full",
    durationSeconds: 3.69,
  });
  assert.ok(kamileSpec);
  assert.equal(kamileSpec.defaultOriginalSound, true);
  assert.equal(kamileSpec.audioPreviewLabel, '"Are you joking?"');
  assert.equal(kamileSpec.billedSeconds, 4);

  // Other eligible references (TV-noise kitchen hook, StudlyAI, MathGPT) stay on Custom script by default
  const nickiSpec = resolveTalkingHeadSourceAudioMotionSpec({
    id: "talking-nicki-kitchen-reaction",
    mode: "full",
    durationSeconds: 3.58,
  });
  assert.ok(nickiSpec);
  assert.equal(nickiSpec.defaultOriginalSound, false);

  const studlySpec = resolveTalkingHeadSourceAudioMotionSpec({
    id: "th-studlyai-study-demo",
    mode: "talk_demo",
    durationSeconds: 29.7,
    cutMarkers: [
      { label: "Hook", startSeconds: 0, endSeconds: 17.87 },
      { label: "Demo", startSeconds: 17.87, endSeconds: 29.7 },
    ],
  });
  assert.ok(studlySpec);
  assert.equal(studlySpec.defaultOriginalSound, false);
  assert.equal(studlySpec.billedSeconds, 18);

  // Single-take >30s and Cutout return null (toggle hidden)
  assert.equal(
    resolveTalkingHeadSourceAudioMotionSpec({
      id: "talking-car-explainer",
      mode: "full",
      durationSeconds: 46.4,
    }),
    null,
  );
  assert.equal(
    resolveTalkingHeadSourceAudioMotionSpec({
      id: "th-cutout-1",
      mode: "cutout",
      durationSeconds: 12,
    }),
    null,
  );

  // Validation skips voiceId & scripts when useSourceAudioMotion=true, still requires reference & demo media
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "full",
      model: "kling_motion_control",
      useSourceAudioMotion: true,
      sourceMotionSeconds: 4,
      voiceId: "",
      hookScript: "",
      backgroundMediaCount: 0,
      hasSceneReference: true,
    }),
    null,
  );
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "sandwich",
      model: "kling_motion_control",
      useSourceAudioMotion: true,
      sourceMotionSeconds: 8,
      demoMediaSeconds: 6,
      voiceId: "",
      hookScript: "",
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }),
    null,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "sandwich",
      model: "kling_motion_control",
      useSourceAudioMotion: true,
      sourceMotionSeconds: 8,
      backgroundMediaCount: 0,
      hasSceneReference: true,
    }) ?? "",
    /app demo/i,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      model: "kling_motion_control",
      useSourceAudioMotion: true,
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }) ?? "",
    /Talking Head/i,
  );

  // Session persistence round-trips talkingHeadSourceAudioMode and rejects invalid values
  const baseSession = createWorkflowSession("user-src-audio");
  const parsedOrig = parseWorkflowSession(
    { ...baseSession, talkingHeadSourceAudioMode: "original_sound" },
    "user-src-audio",
  );
  assert.equal(parsedOrig.talkingHeadSourceAudioMode, "original_sound");
  assert.throws(() =>
    parseWorkflowSession(
      { ...baseSession, talkingHeadSourceAudioMode: "invalid_mode" as never },
      "user-src-audio",
    ),
  );
});

test("computeTalkingHeadBatchBilledSecondsPerVideo prevents max*3 overbilling while covering total duration", () => {
  // 10s + 12s + 28s = 50s -> ceil(50/3) = 17s per video (51s total = 102 cr vs 168 cr under max*3)
  assert.equal(computeTalkingHeadBatchBilledSecondsPerVideo([10, 12, 28]), 17);
  // Equal-length variants stay exact
  assert.equal(computeTalkingHeadBatchBilledSecondsPerVideo([15, 15, 15]), 15);
  // Single variant stays exact
  assert.equal(computeTalkingHeadBatchBilledSecondsPerVideo([8]), 8);
  // Empty/invalid input falls back to minimum billed seconds (3s)
  assert.equal(computeTalkingHeadBatchBilledSecondsPerVideo([]), 3);
});

test("MAGI-2 Talking Cutout skips ElevenLabs voiceId, clamps billed duration to 4..30s, and preserves HeyGen as selectable", () => {
  // MAGI-2 Talking Cutout validates cleanly without ElevenLabs voiceId
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      model: "magi_2",
      cutoutStyle: "talking",
      voiceId: "",
      hookScript: "Stop wasting hours every single week editing your clips.",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      maxTotalSeconds: 30,
    }),
    null,
  );

  // HeyGen Talking Cutout still requires an ElevenLabs voiceId
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      model: "heygen_avatar_6",
      cutoutStyle: "talking",
      voiceId: "",
      hookScript: "Stop wasting hours every single week editing your clips.",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      maxTotalSeconds: 30,
    }) ?? "",
    /voice/i,
  );

  // MAGI-2 Cutout minimum billed seconds is 4s (matching ReAPI MAGI-2 4..30s range)
  const shortMagi = estimateTalkingHeadAvatarDurations({
    mode: "cutout",
    model: "magi_2",
    hookScript: "Check this out.",
  });
  assert.equal(shortMagi.billedAvatarSeconds, 4);
});
