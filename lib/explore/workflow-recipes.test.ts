import assert from "node:assert/strict";
import test from "node:test";

import {
  CUTOUT_AVATAR_LAYOUTS,
  composeTalkingHeadAvatarMasterScript,
  computeDemoVideoSpeedFit,
  estimateTalkingHeadAvatarDurations,
  getCutoutAvatarLayoutLabel,
  getTalkingHeadAvatarMaxBackgroundItems,
  getTalkingHeadAvatarValidationError,
  isCutoutAvatarLayout,
  planAvatarBackgroundSlotDurations,
  recipeToTalkingHeadAvatarMode,
  talkingHeadAvatarModeToRecipe,
} from "./workflow-recipes.ts";

test("workflow recipe mapping round-trips all 4 talking-head avatar modes", () => {
  for (const [recipe, mode] of [
    ["talking_head_full", "full"],
    ["talking_head_demo", "talk_demo"],
    ["talking_head_sandwich", "sandwich"],
    ["cutout_avatar", "cutout"],
  ] as const) {
    assert.equal(recipeToTalkingHeadAvatarMode(recipe), mode);
    assert.equal(talkingHeadAvatarModeToRecipe(mode), recipe);
  }
  assert.equal(recipeToTalkingHeadAvatarMode("hook_action"), null);
  assert.equal(recipeToTalkingHeadAvatarMode("wall_text"), null);
});

test("talk_demo and sandwich bill ONLY on-camera seconds, while cutout bills full spoken length", () => {
  const hook = "Wait until you see what this app just built in ten seconds flat."; // 13 words -> ~4.7s
  const demo =
    "You literally drop your screenshot right here, pick your creator face, select one natural voice, and the app builds your entire viral marketing ad automatically with captions and synced pacing ready to publish."; // 33 words -> ~11.8s
  const outro = "Comment link below and I will send you access."; // 9 words -> ~3.3s

  const talkDemo = estimateTalkingHeadAvatarDurations({
    mode: "talk_demo",
    hookScript: hook,
    demoScript: demo,
  });
  assert.ok(talkDemo.totalEstimatedSeconds > 15);
  assert.equal(talkDemo.billedAvatarSeconds, Math.ceil(talkDemo.hookSeconds));
  assert.ok(talkDemo.billedAvatarSeconds < talkDemo.totalEstimatedSeconds);

  const sandwich = estimateTalkingHeadAvatarDurations({
    mode: "sandwich",
    hookScript: hook,
    demoScript: demo,
    outroScript: outro,
  });
  assert.equal(
    sandwich.billedAvatarSeconds,
    Math.ceil(sandwich.hookSeconds + sandwich.outroSeconds),
  );
  assert.ok(sandwich.billedAvatarSeconds < sandwich.totalEstimatedSeconds);

  const cutout = estimateTalkingHeadAvatarDurations({
    mode: "cutout",
    hookScript: hook,
    demoScript: demo,
  });
  assert.equal(
    cutout.billedAvatarSeconds,
    Math.ceil(cutout.hookSeconds + cutout.demoSeconds),
  );
});

test("master script composition preserves exact split character indices", () => {
  const single = composeTalkingHeadAvatarMasterScript({
    mode: "full",
    hookScript: "Hello world.",
    demoScript: "ignored in full mode",
  });
  assert.equal(single.fullScript, "Hello world.");
  assert.equal(single.hookEndCharIndex, 12);
  assert.equal(single.demoEndCharIndex, null);

  const sandwich = composeTalkingHeadAvatarMasterScript({
    mode: "sandwich",
    hookScript: "Part one.",
    demoScript: "Part two demo.",
    outroScript: "Part three CTA.",
  });
  assert.equal(sandwich.fullScript, "Part one. Part two demo. Part three CTA.");
  assert.equal(sandwich.fullScript.slice(0, sandwich.hookEndCharIndex), "Part one.");
  assert.equal(
    sandwich.fullScript.slice(0, sandwich.demoEndCharIndex!),
    "Part one. Part two demo.",
  );
});

test("validation enforces mode-specific scripts, voice, scene reference, and background media", () => {
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      voiceId: "",
      hookScript: "Hello",
      backgroundMediaCount: 1,
      hasSceneReference: false,
    }) ?? "",
    /voice/i,
  );
  // Cutout does NOT require a scene reference, only background media
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      hookScript: "Wait until you see this tool.",
      demoScript: "Watch it work live.",
      backgroundMediaCount: 1,
      hasSceneReference: false,
    }),
    null,
  );
  // Talk + Demo requires both demoScript and background media and scene reference
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "talk_demo",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      hookScript: "Wait until you see this.",
      demoScript: "",
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }) ?? "",
    /demo voiceover/i,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "sandwich",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      hookScript: "Hook here.",
      demoScript: "Demo here.",
      outroScript: "",
      backgroundMediaCount: 1,
      hasSceneReference: true,
    }) ?? "",
    /closing CTA/i,
  );
  // Missing demo produces plain-English format-specific message
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "sandwich",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      hookScript: "Hook here.",
      demoScript: "Demo here.",
      outroScript: "Outro here.",
      backgroundMediaCount: 0,
      hasSceneReference: true,
    }) ?? "",
    /To recreate this Talk → Demo → Talk format, add at least one app demo video or screenshot/i,
  );
});

test("computeDemoVideoSpeedFit never silently auto-speeds and flags longer demos cleanly", () => {
  const longer = computeDemoVideoSpeedFit(28, 15);
  assert.equal(longer.speedFactor, 1);
  assert.equal(longer.trimmedAtCap, true);
  assert.equal(longer.loops, false);
  assert.equal(longer.maxCleanSourceSeconds, 15);

  const exact = computeDemoVideoSpeedFit(15, 15);
  assert.equal(exact.speedFactor, 1);
  assert.equal(exact.trimmedAtCap, false);
  assert.equal(exact.loops, false);

  const shortLoop = computeDemoVideoSpeedFit(7, 15);
  assert.equal(shortLoop.speedFactor, 1);
  assert.equal(shortLoop.trimmedAtCap, false);
  assert.equal(shortLoop.loops, true);
});

test("planAvatarBackgroundSlotDurations keeps mixed screenshots readable alongside long demo videos", () => {
  const mixed = planAvatarBackgroundSlotDurations(
    [
      { kind: "image" },
      { kind: "video", durationSeconds: 30 },
    ],
    15,
  );
  assert.equal(mixed.length, 2);
  assert.ok(mixed[0] >= 2.0 && mixed[0] <= 3.5, `Expected readable screenshot slot, got ${mixed[0]}s`);
  assert.ok(Math.abs(mixed[0] + mixed[1] - 15) < 0.01);

  const twoVideos = planAvatarBackgroundSlotDurations(
    [
      { kind: "video", durationSeconds: 10 },
      { kind: "video", durationSeconds: 20 },
    ],
    15,
  );
  assert.equal(Math.round(twoVideos[0] * 10) / 10, 5);
  assert.equal(Math.round(twoVideos[1] * 10) / 10, 10);
});

test("Cutout v2 supports up to 18 slides and corner_hop layout, while from-scratch sceneSetting unlocks non-cutout formats", () => {
  assert.equal(getTalkingHeadAvatarMaxBackgroundItems("cutout"), 18);
  assert.equal(getTalkingHeadAvatarMaxBackgroundItems("talk_demo"), 6);
  assert.equal(getTalkingHeadAvatarMaxBackgroundItems("sandwich"), 6);
  assert.equal(getTalkingHeadAvatarMaxBackgroundItems("full"), 0);
  assert.ok(CUTOUT_AVATAR_LAYOUTS.includes("corner_hop"));
  assert.equal(isCutoutAvatarLayout("corner_hop"), true);
  assert.match(getCutoutAvatarLayoutLabel("corner_hop"), /corner-hop/i);

  // 18 slides allowed for cutout; 19 rejected
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      hookScript: "Watch how fast this works.",
      demoScript: "Slide through eighteen app screens cleanly.",
      backgroundMediaCount: 18,
      hasSceneReference: false,
    }),
    null,
  );
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "cutout",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      hookScript: "Watch how fast this works.",
      backgroundMediaCount: 19,
      hasSceneReference: false,
    }) ?? "",
    /18/,
  );
  // Talk + Demo stays capped at 6
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "talk_demo",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      hookScript: "Hook here.",
      demoScript: "Demo here.",
      backgroundMediaCount: 7,
      hasSceneReference: false,
      sceneSetting: "car",
    }) ?? "",
    /6/,
  );
  // From-scratch sceneSetting satisfies scene requirement without viral referenceId
  assert.equal(
    getTalkingHeadAvatarValidationError({
      mode: "sandwich",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      hookScript: "Hook here.",
      demoScript: "Demo here.",
      outroScript: "Try it today.",
      backgroundMediaCount: 1,
      hasSceneReference: false,
      sceneSetting: "influencer_photo",
    }),
    null,
  );
  // Rejects non-cutout when BOTH referenceId and sceneSetting are absent
  assert.match(
    getTalkingHeadAvatarValidationError({
      mode: "full",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      hookScript: "Direct talking head script.",
      backgroundMediaCount: 0,
      hasSceneReference: false,
    }) ?? "",
    /reference scene|setting/i,
  );
});
