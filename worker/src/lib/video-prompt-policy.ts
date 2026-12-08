// Google Omni has a token limit, checked against live model metadata before
// submission. A character limit cannot accurately represent its context window.
// Keep the existing character safeguards for the other generation paths until
// their provider-specific limits are verified. Legacy video guidance routes to Runway.
export const LEGACY_VIDEO_PROMPT_MAX_LENGTH = 1_000;
// Explicit application safeguard, not a documented ReAPI character ceiling.
// Kling 4's native guide describes 8,000 tokens; ReAPI publishes no character
// maximum. Keep the existing 10,000-character app budget instead of inheriting
// the legacy Runway fallback. Never truncate text to satisfy this guard.
export const KLING_4_VIDEO_PROMPT_MAX_LENGTH = 10_000;

export function getVideoPromptCharacterLimit({
  model,
  hasReferenceVideo = false,
  referenceVideoMode,
  provider,
}: {
  model?: "google_omni" | "seedance_2_5" | "wan_3_0" | "kling_3_0" | "kling_4_0" | "kling_motion_control" | "heygen_avatar_6" | "magi_2" | "flux_3";
  hasReferenceVideo?: boolean;
  referenceVideoMode?: "edit";
  provider?: string;
}) {
  if (model === "google_omni" && provider === "reapi") return 2_000;
  if (
    (!hasReferenceVideo || referenceVideoMode === "edit") &&
    (model === "google_omni" || (!model && provider === "gemini"))
  ) {
    return undefined;
  }

  if (model === "kling_4_0") return KLING_4_VIDEO_PROMPT_MAX_LENGTH;
  if (model === "kling_3_0" || model === "kling_motion_control") return 2_500;
  if (model === "heygen_avatar_6") return 2_000;
  if (model === "seedance_2_5" || model === "wan_3_0" || model === "flux_3" || model === "magi_2") return 10_000;
  return LEGACY_VIDEO_PROMPT_MAX_LENGTH;
}
