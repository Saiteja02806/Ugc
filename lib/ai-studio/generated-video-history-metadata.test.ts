import assert from "node:assert/strict";
import test from "node:test";

import { getGeneratedVideoHistoryMetadata } from "./generated-video-history-metadata.ts";

test("retains WAN's exact model identity when restoring generated video history", () => {
  assert.deepEqual(getGeneratedVideoHistoryMetadata({ model: "wan_3_0", hookIdea: "My curiosity hook", resolution: "1080p" }), {
    model: "wan_3_0", prompt: "My curiosity hook", resolution: "1080p",
  });
});

test("extracts safe display metadata from an AI Studio video job input", () => {
  assert.deepEqual(
    getGeneratedVideoHistoryMetadata({
      hookIdea: "  A cinematic product launch at sunset  ",
      model: "seedance_2_5",
      resolution: "720p",
    }),
    {
      model: "seedance_2_5",
      prompt: "A cinematic product launch at sunset",
      resolution: "720p",
    },
  );
});

test("omits unsupported values from video history metadata", () => {
  assert.deepEqual(
    getGeneratedVideoHistoryMetadata({
      hookIdea: "",
      model: "other",
      resolution: "4k",
    }),
    {},
  );
});

test("identifies workflow correctly from job input tags, starting frame, or references", () => {
  assert.equal(getGeneratedVideoHistoryMetadata({ workflow: "talking_head", hookIdea: "Talking head video" }).workflow, "talking_head");
  assert.equal(getGeneratedVideoHistoryMetadata({ startingFrameReceipt: { workflow: "talking_head" }, hookIdea: "Script" }).workflow, "talking_head");
  assert.equal(getGeneratedVideoHistoryMetadata({ referenceId: "talking-car-story", hookIdea: "Car story" }).workflow, "talking_head");
  assert.equal(getGeneratedVideoHistoryMetadata({ workflowKind: "phone", hookIdea: "App demo" }).workflow, "phone");
  assert.equal(getGeneratedVideoHistoryMetadata({ exploreFormat: "wall_text", hookIdea: "Background" }).workflow, "wall_text");
  assert.equal(getGeneratedVideoHistoryMetadata({ exploreFormat: "hook", referenceId: "HV_001", hookIdea: "Hook idea" }).workflow, "hook");
});

test("retains Kling Motion Control model identity when restoring Hook video history", () => {
  assert.deepEqual(
    getGeneratedVideoHistoryMetadata({
      exploreFormat: "hook",
      workflow: "hook",
      model: "kling_motion_control",
      resolution: "720p",
      hookIdea: "Natural handheld UGC reaction matching the source video's motion, expressions, gaze, and pacing.",
    }),
    {
      model: "kling_motion_control",
      prompt: "Natural handheld UGC reaction matching the source video's motion, expressions, gaze, and pacing.",
      resolution: "720p",
      workflow: "hook",
    },
  );
});

test("retains Avatar 6 model and talkingHeadAvatarMode for Talking Head review and History", () => {
  assert.deepEqual(
    getGeneratedVideoHistoryMetadata({
      exploreFormat: "hook",
      workflow: "talking_head",
      model: "heygen_avatar_6",
      resolution: "1080p",
      hookIdea: "Taking AP exams this year?",
      talkingHeadAvatar: { mode: "sandwich" },
    }),
    {
      model: "heygen_avatar_6",
      prompt: "Taking AP exams this year?",
      resolution: "1080p",
      workflow: "talking_head",
      talkingHeadAvatarMode: "sandwich",
    },
  );
});

test("retains MAGI-2 model and burnCaptions metadata for Cutout review and Edit", () => {
  assert.deepEqual(
    getGeneratedVideoHistoryMetadata(
      {
        exploreFormat: "hook",
        workflow: "talking_head",
        model: "magi_2",
        resolution: "1080p",
        hookIdea: "Talking Head MAGI-2 (cutout). Watch this demo.",
        talkingHeadAvatar: { mode: "cutout", burnCaptions: true },
      },
      { burnCaptions: false },
    ),
    {
      model: "magi_2",
      prompt: "Talking Head MAGI-2 (cutout). Watch this demo.",
      resolution: "1080p",
      workflow: "talking_head",
      talkingHeadAvatarMode: "cutout",
      burnCaptions: false,
    },
  );
});
