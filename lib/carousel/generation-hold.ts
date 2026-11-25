// Global Trending/Carousel automatic background generation hold.
// App and worker copies must stay in sync.
// 24 November 2026, explicit user request: pause ALL accounts including the
// former pilot owner (`vtu19403@veltech.edu.in` / `oPQhLloYHKQFCysJ4cznV2dv8v02`)
// so zero Trending background workers run.
export const CAROUSEL_GENERATION_PILOT_USER_ID = "oPQhLloYHKQFCysJ4cznV2dv8v02";
export function isAutomaticCarouselGenerationPaused(
  value = process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED,
  _userId?: string | null,
) {
  void _userId;
  return value?.trim().toLowerCase() !== "false";
}

export function assertAutomaticCarouselGenerationEnabled(userId?: string | null) {
  if (isAutomaticCarouselGenerationPaused(undefined, userId)) {
    throw new Error("Automatic Carousel generation is temporarily on hold.");
  }
}

export function isAutomaticTrendingGenerationPaused(
  value = process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED,
  userId?: string | null,
) {
  return isAutomaticCarouselGenerationPaused(value, userId);
}

export function assertAutomaticTrendingGenerationEnabled(userId?: string | null) {
  if (isAutomaticTrendingGenerationPaused(undefined, userId)) {
    throw new Error("Automatic Trending generation is temporarily on hold.");
  }
}
