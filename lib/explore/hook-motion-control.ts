import publicMiddleFrameData from "./hook-middle-frame-public.json" with { type: "json" };
import { getMotionControlBilledDuration } from "../ai-studio/generation-settings.ts";

export { getMotionControlBilledDuration };
export const KLING_MOTION_CONTROL_MODEL = "kling_motion_control" as const;
export const KLING_MOTION_CONTROL_MIN_DRIVING_SECONDS = 3;
export const KLING_MOTION_CONTROL_PAD_TARGET_SECONDS = 3.1;
export const KLING_MOTION_CONTROL_MIN_SOURCE_SECONDS = 0.5;
export const KLING_MOTION_CONTROL_MAX_SOURCE_SECONDS = 30;
export const DEFAULT_MOTION_CONTROL_PROMPT =
  "Natural handheld UGC reaction matching the source video's motion, expressions, gaze, and pacing.";

type ClarityCatalogEntry = {
  referenceId: string;
  sourceSha256: string;
  sourceDurationSeconds: number;
  clarityFrame: {
    index: number;
    timeSeconds: number;
  };
};

const clarityEntries = publicMiddleFrameData.entries as readonly ClarityCatalogEntry[];

/**
 * Returns the verified unobstructed clarity-frame timestamp for curated Hooks
 * whose t=0 frame has an occluded face (e.g. cup/hand covering the mouth),
 * bound strictly to referenceId + sourceSha256, with optional DB blueprint
 * `clarityFrameSeconds` fallback. Defaults to 0 (opening frame).
 */
export function resolveMotionControlSceneTimeSeconds(
  referenceId?: string | null,
  sourceSha256?: string | null,
  options?: {
    clarityFrameSeconds?: number | null;
    sourceDurationSeconds?: number | null;
  },
): number {
  if (referenceId && sourceSha256 && /^[a-f0-9]{64}$/.test(sourceSha256)) {
    const match = clarityEntries.find(
      (entry) =>
        entry.referenceId === referenceId && entry.sourceSha256 === sourceSha256,
    );
    if (
      match &&
      Number.isFinite(match.clarityFrame?.timeSeconds) &&
      match.clarityFrame.timeSeconds > 0 &&
      match.clarityFrame.timeSeconds < match.sourceDurationSeconds
    ) {
      return match.clarityFrame.timeSeconds;
    }
  }
  const dbClarity = options?.clarityFrameSeconds;
  const maxDuration =
    typeof options?.sourceDurationSeconds === "number" &&
    Number.isFinite(options.sourceDurationSeconds) &&
    options.sourceDurationSeconds > 0
      ? options.sourceDurationSeconds
      : KLING_MOTION_CONTROL_MAX_SOURCE_SECONDS;
  if (
    typeof dbClarity === "number" &&
    Number.isFinite(dbClarity) &&
    dbClarity > 0 &&
    dbClarity < maxDuration
  ) {
    return Math.round(dbClarity * 1000) / 1000;
  }
  return 0;
}
