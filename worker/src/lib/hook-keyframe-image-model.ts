/** Browser-safe model contract for the still-image preparation step. */
export const HOOK_KEYFRAME_IMAGE_MODELS = ["gemini_3_pro", "nano_banana_2", "nano_banana_2_1", "gpt_image", "gpt_image_2_5", "gpt_image_2_6", "seedream_5_pro", "seedream_5_5"] as const;
export const HOOK_KEYFRAME_IMAGE_MODEL_OPTIONS = [
  { value: "gemini_3_pro", label: "Gemini 3 Pro" }, { value: "nano_banana_2", label: "Gemini 3.1 Flash" }, { value: "nano_banana_2_1", label: "Nano Banana 2.1" },
  { value: "gpt_image", label: "GPT Image" }, { value: "gpt_image_2_5", label: "GPT Image 2.5 Sunburst" },
  { value: "gpt_image_2_6", label: "GPT Image 2.6 Sunburst" },
  { value: "seedream_5_pro", label: "Seedream 5.0 Pro" }, { value: "seedream_5_5", label: "Seedream 5.5" },
] as const;
export type HookKeyframeImageModel = (typeof HOOK_KEYFRAME_IMAGE_MODELS)[number];
export const DEFAULT_HOOK_KEYFRAME_IMAGE_MODEL: HookKeyframeImageModel = "nano_banana_2_1";
export function isHookKeyframeImageModel(value: unknown): value is HookKeyframeImageModel {
  return typeof value === "string" && (HOOK_KEYFRAME_IMAGE_MODELS as readonly string[]).includes(value);
}
/** Nano Banana 2.1 accepts multiple views of one character. The opening scene
 * is separate from the five-portrait limit. Older Flash keeps its existing cap. */
export function hookKeyframeMaxPersonImages(model: HookKeyframeImageModel): number {
  return model === "nano_banana_2" ? 4 : 5;
}
export function hookKeyframePromptLimit(model: HookKeyframeImageModel) { return model === "seedream_5_pro" || model === "seedream_5_5" ? 4_000 : 8_000; }
export function hookKeyframeReceiptImageModel(receipt: { version: 1 | 2 | 3 | 4 | 5; imageModel?: HookKeyframeImageModel }): HookKeyframeImageModel {
  return receipt.version !== 1 ? receipt.imageModel! : "nano_banana_2";
}
