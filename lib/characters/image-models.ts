export const CHARACTER_IMAGE_MODELS = [
  "gpt_image", "gpt_image_2_5", "gpt_image_2_6", "gemini_3_pro", "nano_banana_2", "seedream_5_pro", "seedream_5_5",
] as const;

const labels: Record<(typeof CHARACTER_IMAGE_MODELS)[number], string> = {
  gpt_image: "ChatGPT Image",
  gpt_image_2_5: "ChatGPT Image 2.5 Sunburst",
  gpt_image_2_6: "GPT Image 2.6 Sunburst",
  gemini_3_pro: "Gemini 3 Pro",
  nano_banana_2: "Nano Banana 2.1",
  seedream_5_pro: "Seedream 5.0 Pro",
  seedream_5_5: "Seedream 5.5",
};

export const CHARACTER_IMAGE_MODEL_OPTIONS = CHARACTER_IMAGE_MODELS.map(value => ({ value, label: labels[value] }));
export function getCharacterImageModelLabel(model: (typeof CHARACTER_IMAGE_MODELS)[number]) {
  return labels[model];
}
export const MAX_CHARACTER_PROMPT_LENGTH = 32_000;
export const MAX_CHARACTER_REFERENCES = 10;
/** The visual influencer studio defaults to Seedream 5.5 (OpenRouter 2K). All other image models remain selectable. */
export const CHARACTER_STUDIO_IMAGE_MODEL = "seedream_5_5" as const satisfies (typeof CHARACTER_IMAGE_MODELS)[number];

export function getCharacterPromptLimit(model: (typeof CHARACTER_IMAGE_MODELS)[number]) {
  return model === "seedream_5_pro" || model === "seedream_5_5" ? 4_000 : MAX_CHARACTER_PROMPT_LENGTH;
}
