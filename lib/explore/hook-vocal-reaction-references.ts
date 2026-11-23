import type { ExploreHookVideo } from "./hook-video-types.ts";

export type HookVocalReactionItem = {
  id: string;
  legacyTalkingHeadId: string;
  title: string;
  spokenLine: string;
  videoStorageKey: string;
  posterStorageKey: string;
  sourceSha256: string;
  durationSeconds: number;
  width: number;
  height: number;
  sourceUrl: string;
  sourcePlatform: "instagram" | "tiktok";
  defaultSoundOn: true;
};

/**
 * Six 1-2 word ("What?" / "No way!") reaction clips moved from Talking Head
 * discovery into Hook Video discovery (explicit user decision, 22 Nov 2026).
 * Legacy Talking Head records remain addressable for historical sessions/jobs;
 * these Hook entries keep distinct Hook IDs, canonical source URLs for Views,
 * public HTTPS GCS media, and defaultSoundOn: true for Kling Motion Control.
 */
export const HOOK_VOCAL_REACTION_ITEMS: readonly HookVocalReactionItem[] = [
  {
    id: "explore-hook-vocal-carla-no-way",
    legacyTalkingHeadId: "talking-carla-eatsss-hook-v2",
    title: "Hook",
    spokenLine: "No way",
    videoStorageKey:
      "explore/talking-head-hook-trims/v1/e5f0a6eca640e5dcd09f4ee458f9761f02a9b00dead48cede7c9eb019b32b05e.mp4",
    posterStorageKey:
      "explore/talking-head-hook-trims/v1/e5f0a6eca640e5dcd09f4ee458f9761f02a9b00dead48cede7c9eb019b32b05e.jpg",
    sourceSha256:
      "e5f0a6eca640e5dcd09f4ee458f9761f02a9b00dead48cede7c9eb019b32b05e",
    durationSeconds: 3,
    width: 720,
    height: 1280,
    sourceUrl: "https://www.tiktok.com/@carla.eatsss/video/7662440104488684813",
    sourcePlatform: "tiktok",
    defaultSoundOn: true,
  },
  {
    id: "explore-hook-vocal-talia-no-way",
    legacyTalkingHeadId: "talking-taliameals-hook-v2",
    title: "Hook",
    spokenLine: "No way!",
    videoStorageKey:
      "explore/talking-head-hook-trims/v1/573ce74ab0b1421f00e93addd83ad59011e4283971eabb99f3236c9e388f3da1.mp4",
    posterStorageKey:
      "explore/talking-head-hook-trims/v1/573ce74ab0b1421f00e93addd83ad59011e4283971eabb99f3236c9e388f3da1.jpg",
    sourceSha256:
      "573ce74ab0b1421f00e93addd83ad59011e4283971eabb99f3236c9e388f3da1",
    durationSeconds: 1.566016,
    width: 720,
    height: 1280,
    sourceUrl: "https://www.tiktok.com/@taliameals/video/7680426189508431118",
    sourcePlatform: "tiktok",
    defaultSoundOn: true,
  },
  {
    id: "explore-hook-vocal-kamile-car-what",
    legacyTalkingHeadId: "talking-kamile-car-what",
    title: "Hook",
    spokenLine: "What?",
    videoStorageKey:
      "explore/hook-vocal-reactions/v1/1845b89a8b940dcffb7243548a344b33f2307452fa5b8ac8fb08f02c6db3d8c8.mp4",
    posterStorageKey:
      "explore/hook-vocal-reactions/v1/1845b89a8b940dcffb7243548a344b33f2307452fa5b8ac8fb08f02c6db3d8c8.jpg",
    sourceSha256:
      "1845b89a8b940dcffb7243548a344b33f2307452fa5b8ac8fb08f02c6db3d8c8",
    durationSeconds: 2.73,
    width: 576,
    height: 1024,
    sourceUrl: "https://www.tiktok.com/@kamile.eats/video/7699540151675915553",
    sourcePlatform: "tiktok",
    defaultSoundOn: true,
  },
  {
    id: "explore-hook-vocal-lowlight-what",
    legacyTalkingHeadId: "talking-lowlight-instagram-what",
    title: "Hook",
    spokenLine: "What?",
    videoStorageKey:
      "explore/hook-vocal-reactions/v1/0507e79442a29a2dc498e925ec38985ec537f9a4fc422f08a4ecc93bb7f35f6b.mp4",
    posterStorageKey:
      "explore/hook-vocal-reactions/v1/0507e79442a29a2dc498e925ec38985ec537f9a4fc422f08a4ecc93bb7f35f6b.jpg",
    sourceSha256:
      "0507e79442a29a2dc498e925ec38985ec537f9a4fc422f08a4ecc93bb7f35f6b",
    durationSeconds: 1.79,
    width: 720,
    height: 1280,
    sourceUrl: "https://www.instagram.com/reel/DZ3lQ20Psl8/",
    sourcePlatform: "instagram",
    defaultSoundOn: true,
  },
  {
    id: "explore-hook-vocal-kamile-mirror-no-way",
    legacyTalkingHeadId: "talking-kamile-mirror-discovery",
    title: "Hook",
    spokenLine: "No way.",
    videoStorageKey:
      "explore/hook-vocal-reactions/v1/d34547d2eb28cf8ed25ad89eae3393ea0265dcf2ddc60da1ebdd3a8342d2923d.mp4",
    posterStorageKey:
      "explore/hook-vocal-reactions/v1/d34547d2eb28cf8ed25ad89eae3393ea0265dcf2ddc60da1ebdd3a8342d2923d.jpg",
    sourceSha256:
      "d34547d2eb28cf8ed25ad89eae3393ea0265dcf2ddc60da1ebdd3a8342d2923d",
    durationSeconds: 2.433,
    width: 576,
    height: 1024,
    sourceUrl: "https://www.tiktok.com/@kamile.eats/video/7661748122833407254",
    sourcePlatform: "tiktok",
    defaultSoundOn: true,
  },
  {
    id: "explore-hook-vocal-kamile-lowlight-what",
    legacyTalkingHeadId: "talking-kamile-lowlight-what",
    title: "Hook",
    spokenLine: "What?",
    videoStorageKey:
      "explore/hook-vocal-reactions/v1/02438cb46d6db746f4a0ce4602d360ec8a2dd8eed6101fd500026c9fedb64b0d.mp4",
    posterStorageKey:
      "explore/hook-vocal-reactions/v1/02438cb46d6db746f4a0ce4602d360ec8a2dd8eed6101fd500026c9fedb64b0d.jpg",
    sourceSha256:
      "02438cb46d6db746f4a0ce4602d360ec8a2dd8eed6101fd500026c9fedb64b0d",
    durationSeconds: 2.3,
    width: 576,
    height: 1024,
    sourceUrl: "https://www.tiktok.com/@kamile.eats/video/7698810635085384983",
    sourcePlatform: "tiktok",
    defaultSoundOn: true,
  },
] as const;

export const MOVED_TALKING_HEAD_TO_HOOK_IDS = new Set<string>(
  HOOK_VOCAL_REACTION_ITEMS.map((item) => item.legacyTalkingHeadId),
);

const HOOK_VOCAL_REACTION_ID_SET = new Set<string>(
  HOOK_VOCAL_REACTION_ITEMS.map((item) => item.id),
);

export function isHookVocalReactionId(value: unknown): value is string {
  return typeof value === "string" && HOOK_VOCAL_REACTION_ID_SET.has(value);
}

export function getHookVocalReactionVideos(
  buildUrl: (storageKey: string) => string,
): ExploreHookVideo[] {
  return HOOK_VOCAL_REACTION_ITEMS.map((item) => ({
    id: item.id,
    title: item.title,
    videoUrl: buildUrl(item.videoStorageKey),
    posterUrl: buildUrl(item.posterStorageKey),
    previewVideoUrl: buildUrl(item.videoStorageKey),
    durationSeconds: item.durationSeconds,
    sourceUrl: item.sourceUrl,
    sourcePlatform: item.sourcePlatform,
    ...(item.sourcePlatform === "instagram" ? { instagramUrl: item.sourceUrl } : {}),
    defaultSoundOn: item.defaultSoundOn,
  }));
}
