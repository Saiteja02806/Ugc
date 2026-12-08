export const AI_STUDIO_IMAGE_ASPECT_RATIOS = [
  "4:5",
  "1:1",
  "9:16",
  "16:9",
] as const;

export const AI_STUDIO_VIDEO_ASPECT_RATIOS = ["9:16", "16:9"] as const;
export const AI_STUDIO_GENERATION_QUANTITIES = [1, 2, 3, 4] as const;

export function isAIStudioGenerationQuantity(value: unknown): value is AIStudioGenerationQuantity {
  return AI_STUDIO_GENERATION_QUANTITIES.includes(value as AIStudioGenerationQuantity);
}
export const AI_STUDIO_IMAGE_MODELS = ["seedream_5_5", "nano_banana_2", "gpt_image_2_6", "seedream_5_pro"] as const;
export const SLIDESHOW_IMAGE_MODELS = ["gpt_image_2_6_flare", "gpt_image_2_6", "gpt_image_2_5_flare", "gpt_image_2_5", "nano_banana_2"] as const;
export const AI_STUDIO_VIDEO_MODELS = ["kling_motion_control", "heygen_avatar_6", "magi_2", "kling_3_0", "kling_4_0", "google_omni", "seedance_2_5", "wan_3_0", "flux_3"] as const;
export const AI_STUDIO_VIDEO_DURATIONS = [3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30] as const;
// Kling 3.0's configured route accepts every whole second from 3 through 15.
const KLING_VIDEO_DURATIONS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] as const;
// Seedance's configured route currently starts at 4 seconds; do not infer its
// duration support from WAN's broader range or change an entered value silently.
const SEEDANCE_VIDEO_DURATIONS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30] as const;
const WAN_VIDEO_DURATIONS = [2, 3, ...SEEDANCE_VIDEO_DURATIONS] as const;
const AVATAR_6_VIDEO_DURATIONS = Array.from({ length: 58 }, (_, i) => i + 3) as readonly number[];
const OMNI_VIDEO_DURATIONS = [4, 6, 8, 10] as const;
const FLUX_VIDEO_DURATIONS = SEEDANCE_VIDEO_DURATIONS.filter(value => value >= 5 && value <= 20);
export const AI_STUDIO_VIDEO_RESOLUTIONS = ["480p", "720p", "1080p"] as const;


export type AIStudioImageAspectRatio =
  (typeof AI_STUDIO_IMAGE_ASPECT_RATIOS)[number];
export type AIStudioVideoAspectRatio =
  (typeof AI_STUDIO_VIDEO_ASPECT_RATIOS)[number];
export type AIStudioGenerationQuantity =
  (typeof AI_STUDIO_GENERATION_QUANTITIES)[number];
export type AIStudioImageModel =
  | (typeof AI_STUDIO_IMAGE_MODELS)[number]
  | (typeof SLIDESHOW_IMAGE_MODELS)[number];
export const DEFAULT_AI_STUDIO_IMAGE_MODEL: AIStudioImageModel = "seedream_5_5";
export const DEFAULT_SLIDESHOW_IMAGE_MODEL: AIStudioImageModel = "gpt_image_2_5_flare";
export type AIStudioVideoModel = (typeof AI_STUDIO_VIDEO_MODELS)[number];
export type AIStudioVideoDuration =
  (typeof AI_STUDIO_VIDEO_DURATIONS)[number] | (typeof WAN_VIDEO_DURATIONS)[number] | number;
export type AIStudioVideoResolution =
  (typeof AI_STUDIO_VIDEO_RESOLUTIONS)[number];

const AI_STUDIO_VIDEO_RESOLUTIONS_BY_MODEL: Record<
  AIStudioVideoModel,
  readonly AIStudioVideoResolution[]
> = {
  kling_motion_control: ["720p"],
  heygen_avatar_6: ["1080p"],
  magi_2: ["1080p"],
  google_omni: ["720p", "1080p"],
  kling_3_0: ["720p"],
  kling_4_0: ["720p", "1080p"],
  seedance_2_5: ["480p", "720p"],
  wan_3_0: ["480p", "720p", "1080p"],
  flux_3: ["720p", "1080p"],
};

export const FREE_VIDEO_PASS_RESTRICTED_VIDEO_MODELS: readonly AIStudioVideoModel[] = [
  "heygen_avatar_6",
  "magi_2",
  "kling_4_0",
  "google_omni",
  "seedance_2_5",
  "wan_3_0",
  "flux_3",
] as const;

export function isFreeVideoPassVideoModelAllowed(
  model: AIStudioVideoModel,
): boolean {
  return !FREE_VIDEO_PASS_RESTRICTED_VIDEO_MODELS.includes(model);
}

export function getAIStudioVideoModelLabel(model: AIStudioVideoModel) {
  return { kling_motion_control: "Kling Motion Control", heygen_avatar_6: "Avatar 6", magi_2: "MAGI-2", kling_4_0: "Kling 4.0", kling_3_0: "Kling 3.0", google_omni: "Omni Flash 1.1", seedance_2_5: "Seedance 2.5", wan_3_0: "WAN 3.0", flux_3: "FLUX 3" }[model];
}

export function isHookOnlyVideoModel(model: AIStudioVideoModel): boolean {
  return model === "kling_motion_control";
}

export function isTalkingHeadOnlyVideoModel(model: AIStudioVideoModel): boolean {
  return model === "heygen_avatar_6" || model === "magi_2";
}

export function getMotionControlBilledDuration(sourceDurationSeconds: number): number {
  if (!Number.isFinite(sourceDurationSeconds) || sourceDurationSeconds <= 0) {
    return 4;
  }
  const drivingSeconds = sourceDurationSeconds < 3 ? 3.1 : sourceDurationSeconds;
  return Math.min(30, Math.max(3, Math.ceil(drivingSeconds)));
}

export function getDefaultAIStudioVideoModel(
  seedanceEnabled = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE === "true",
): AIStudioVideoModel {
  return seedanceEnabled ? "seedance_2_5" : "kling_3_0";
}

export function isAIStudioVideoModelAvailable(
  model: AIStudioVideoModel,
  seedanceEnabled = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_SEEDANCE === "true",
  wanEnabled = process.env.NEXT_PUBLIC_ENABLE_OPENROUTER_WAN === "true",
) {
  if (model === "wan_3_0") return wanEnabled;
  return model !== "seedance_2_5" || seedanceEnabled;
}

export function getAIStudioVideoDurations(model: AIStudioVideoModel): readonly AIStudioVideoDuration[] {
  if (model === "heygen_avatar_6") return AVATAR_6_VIDEO_DURATIONS;
  if (model === "magi_2") return SEEDANCE_VIDEO_DURATIONS;
  if (model === "kling_motion_control" || model === "kling_4_0") return WAN_VIDEO_DURATIONS.filter(value => value >= 3);
  if (model === "wan_3_0") return WAN_VIDEO_DURATIONS;
  if (model === "seedance_2_5") return SEEDANCE_VIDEO_DURATIONS;
  if (model === "kling_3_0") return KLING_VIDEO_DURATIONS;
  if (model === "google_omni") return OMNI_VIDEO_DURATIONS;
  if (model === "flux_3") return FLUX_VIDEO_DURATIONS;
  return AI_STUDIO_VIDEO_DURATIONS.filter((duration) => duration <= 10);
}

export function parseAIStudioImageAspectRatio(
  value: unknown,
): AIStudioImageAspectRatio {
  return AI_STUDIO_IMAGE_ASPECT_RATIOS.includes(
    value as AIStudioImageAspectRatio,
  )
    ? (value as AIStudioImageAspectRatio)
    : "9:16";
}

export function parseAIStudioImageModel(value: unknown): AIStudioImageModel {
  return [...AI_STUDIO_IMAGE_MODELS, ...SLIDESHOW_IMAGE_MODELS].includes(value as AIStudioImageModel)
    ? (value as AIStudioImageModel)
    : DEFAULT_AI_STUDIO_IMAGE_MODEL;
}

export function getAIStudioImageModelLabel(model: AIStudioImageModel) {
  return {
    nano_banana_2: "Nano Banana 2.1",
    seedream_5_pro: "Seedream 5.0 Pro",
    gpt_image_2_5: "GPT Image 2.5 Sunburst",
    gpt_image_2_5_flare: "GPT Image 2.5 Flare",
    seedream_5_5: "Seedream 5.5",
    gpt_image_2_6: "GPT Image 2.6 Sunburst",
    gpt_image_2_6_flare: "GPT Image 2.6 Flare",
  }[model];
}

export function parseAIStudioVideoModel(value: unknown): AIStudioVideoModel {
  return AI_STUDIO_VIDEO_MODELS.includes(value as AIStudioVideoModel)
    ? (value as AIStudioVideoModel)
    : "kling_3_0";
}

export function parseAIStudioVideoDuration(
  value: unknown,
): AIStudioVideoDuration {
  return ([...AI_STUDIO_VIDEO_DURATIONS, ...WAN_VIDEO_DURATIONS] as readonly number[]).includes(value as number)
    ? (value as AIStudioVideoDuration)
    : 5;
}

export function parseAIStudioVideoResolution(
  value: unknown,
): AIStudioVideoResolution {
  return AI_STUDIO_VIDEO_RESOLUTIONS.includes(value as AIStudioVideoResolution)
    ? (value as AIStudioVideoResolution)
    : "720p";
}

export function getAIStudioVideoResolutions(model: AIStudioVideoModel) {
  return AI_STUDIO_VIDEO_RESOLUTIONS_BY_MODEL[model];
}

export function isAIStudioVideoResolutionSupported(
  model: AIStudioVideoModel,
  resolution: AIStudioVideoResolution,
) {
  return getAIStudioVideoResolutions(model).includes(resolution);
}

export function parseAIStudioVideoAspectRatio(
  value: unknown,
): AIStudioVideoAspectRatio {
  return AI_STUDIO_VIDEO_ASPECT_RATIOS.includes(
    value as AIStudioVideoAspectRatio,
  )
    ? (value as AIStudioVideoAspectRatio)
    : "9:16";
}

export function parseAIStudioGenerationQuantity(
  value: unknown,
): AIStudioGenerationQuantity {
  return AI_STUDIO_GENERATION_QUANTITIES.includes(
    value as AIStudioGenerationQuantity,
  )
    ? (value as AIStudioGenerationQuantity)
    : 1;
}

export function getAIStudioRatioLabel(
  ratio: AIStudioImageAspectRatio | AIStudioVideoAspectRatio,
) {
  switch (ratio) {
    case "4:5":
      return "4:5 portrait";
    case "1:1":
      return "1:1 square";
    case "9:16":
      return "9:16 vertical";
    case "16:9":
      return "16:9 landscape";
  }
}
