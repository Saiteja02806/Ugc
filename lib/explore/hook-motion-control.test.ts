import assert from "node:assert/strict";
import test from "node:test";

import publicData from "./hook-middle-frame-public.json" with { type: "json" };
import {
  DEFAULT_MOTION_CONTROL_PROMPT,
  KLING_MOTION_CONTROL_MAX_SOURCE_SECONDS,
  KLING_MOTION_CONTROL_MIN_DRIVING_SECONDS,
  KLING_MOTION_CONTROL_MODEL,
  KLING_MOTION_CONTROL_PAD_TARGET_SECONDS,
  getMotionControlBilledDuration,
  resolveMotionControlSceneTimeSeconds,
} from "./hook-motion-control.ts";

test("getMotionControlBilledDuration accounts for <3s padding and ReAPI ceil billing", () => {
  assert.equal(KLING_MOTION_CONTROL_MODEL, "kling_motion_control");
  assert.equal(KLING_MOTION_CONTROL_MIN_DRIVING_SECONDS, 3);
  assert.equal(KLING_MOTION_CONTROL_PAD_TARGET_SECONDS, 3.1);
  assert.equal(KLING_MOTION_CONTROL_MAX_SOURCE_SECONDS, 30);
  assert.ok(DEFAULT_MOTION_CONTROL_PROMPT.length > 10);

  // Clips under 3s pad to 3.1s -> billed at 4s.
  assert.equal(getMotionControlBilledDuration(1.2), 4);
  assert.equal(getMotionControlBilledDuration(2.434), 4);
  assert.equal(getMotionControlBilledDuration(2.99), 4);

  // Clips >= 3s bill at ceil(sourceSeconds), capped at 30.
  assert.equal(getMotionControlBilledDuration(3.0), 3);
  assert.equal(getMotionControlBilledDuration(3.067), 4);
  assert.equal(getMotionControlBilledDuration(8.6), 9);
  assert.equal(getMotionControlBilledDuration(30), 30);
  assert.equal(getMotionControlBilledDuration(45), 30);

  // Invalid inputs fall back safely to 4s.
  assert.equal(getMotionControlBilledDuration(0), 4);
  assert.equal(getMotionControlBilledDuration(Number.NaN), 4);
});

test("resolveMotionControlSceneTimeSeconds resolves only verified SHA-256 matched clarity frames", () => {
  const sample = publicData.entries[0];
  assert.ok(sample, "expected at least one curated middle-frame entry");

  assert.equal(
    resolveMotionControlSceneTimeSeconds(sample.referenceId, sample.sourceSha256),
    sample.clarityFrame.timeSeconds,
  );

  // Mismatched hash, wrong referenceId, or missing inputs always fall back to t=0.
  assert.equal(
    resolveMotionControlSceneTimeSeconds(sample.referenceId, "0".repeat(64)),
    0,
  );
  assert.equal(
    resolveMotionControlSceneTimeSeconds("unknown-hook", sample.sourceSha256),
    0,
  );
  assert.equal(resolveMotionControlSceneTimeSeconds(null, sample.sourceSha256), 0);
  assert.equal(resolveMotionControlSceneTimeSeconds(sample.referenceId, null), 0);
  assert.equal(resolveMotionControlSceneTimeSeconds(sample.referenceId, "not-a-hash"), 0);

  // DB blueprint clarityFrameSeconds fallback applies when no static curated match exists
  assert.equal(
    resolveMotionControlSceneTimeSeconds("hook-db-occluded-01", "1".repeat(64), {
      clarityFrameSeconds: 1.8567,
      sourceDurationSeconds: 5.2,
    }),
    1.857,
  );
  // Out-of-bounds DB clarityFrameSeconds falls back to 0
  assert.equal(
    resolveMotionControlSceneTimeSeconds("hook-db-occluded-01", "1".repeat(64), {
      clarityFrameSeconds: 5.2,
      sourceDurationSeconds: 5.2,
    }),
    0,
  );
  assert.equal(
    resolveMotionControlSceneTimeSeconds("hook-db-occluded-01", "1".repeat(64), {
      clarityFrameSeconds: 0,
      sourceDurationSeconds: 5.2,
    }),
    0,
  );
  // Curated static clarity entry takes precedence over options.clarityFrameSeconds
  assert.equal(
    resolveMotionControlSceneTimeSeconds(sample.referenceId, sample.sourceSha256, {
      clarityFrameSeconds: 2.5,
      sourceDurationSeconds: 10,
    }),
    sample.clarityFrame.timeSeconds,
  );
});
