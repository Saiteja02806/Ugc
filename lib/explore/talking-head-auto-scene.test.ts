import assert from "node:assert/strict";
import test from "node:test";

import {
  buildTalkingHeadAutoPrompt,
  getDefaultTalkingHeadAutoModel,
  getTalkingHeadAutoDurations,
  getTalkingHeadAutoModelOptions,
  getTalkingHeadAutoScriptError,
  isTalkingHeadAutoModel,
  normalizeTalkingHeadDeliveryStyle,
  recommendTalkingHeadAutoDuration,
  supportsTalkingHeadVoiceReference,
  TALKING_HEAD_AUTO_SCENE_PROFILES,
  TALKING_HEAD_CLEAR_FRAME_OVERRIDES,
} from "./talking-head-auto-scene.ts";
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

test("all 13 visible Talking Head cards have scene profiles matching the worker and deliveryStyle validation", () => {
  const visible = visibleTalkingHeadReferences(catalog.items);
  assert.equal(visible.length, 13);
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
