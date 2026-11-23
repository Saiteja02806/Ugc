import type { CharacterImageModel } from "./types.ts";
import { CHARACTER_STUDIO_IMAGE_MODEL } from "./image-models.ts";

export const CHARACTER_CREATOR_MODES = ["character", "character_sheet"] as const;
export type CharacterCreatorMode = (typeof CHARACTER_CREATOR_MODES)[number];

export const CHARACTER_SHEET_STYLES = ["turnaround_sheet", "angle_pack"] as const;
export type CharacterSheetStyle = (typeof CHARACTER_SHEET_STYLES)[number];

export const CHARACTER_CREATOR_MODELS: readonly CharacterImageModel[] = [
  "gemini_3_pro",
  "seedream_5_5",
  "gpt_image_2_6",
  "nano_banana_2",
  "seedream_5_pro",
] as const;

export const DEFAULT_CHARACTER_CREATOR_MODEL: CharacterImageModel = CHARACTER_STUDIO_IMAGE_MODEL;

export const DEFAULT_CHARACTER_SKILL_IDS = [
  "realistic-skin",
  "natural-face",
] as const;

export type CharacterStarterPrompt = {
  id: string;
  label: string;
  prompt: string;
};

export const CHARACTER_STARTER_PROMPTS: readonly CharacterStarterPrompt[] = [
  {
    id: "bedroom-creator",
    label: "Bedroom UGC selfie",
    prompt:
      "22-year-old woman with long dark hair and natural unretouched skin with light freckles, wearing a fitted white ribbed t-shirt and dainty gold necklace, arm's-length front-camera iPhone selfie in a minimalist sunlit bedroom, relaxed authentic expression, deep natural smartphone focus.",
  },
  {
    id: "car-rant-creator",
    label: "Car-rant UGC",
    prompt:
      "23-year-old woman with blonde hair in a messy high bun and loose face-framing strands, wearing an oversized washed black crewneck sweatshirt, candid front-camera iPhone selfie sitting in the driver seat of a parked car resting her chin lightly on her hand, soft daylight through the window.",
  },
  {
    id: "travel-hook-creator",
    label: "Travel / flight hook",
    prompt:
      "23-year-old woman with brunette hair in a casual high bun, wearing vintage gold-rimmed oval sunglasses and a cream zip fleece, candid low-angle front-camera iPhone selfie seated in an airplane cabin with overhead bins behind her, effortless cool expression.",
  },
  {
    id: "desk-creator",
    label: "Cozy desk creator",
    prompt:
      "22-year-old creator with double space buns and natural glowing skin, wearing an oversized black crewneck sweatshirt, candid front-camera iPhone portrait in a cozy bedroom with chin resting on hand and warm genuine smile, soft natural daylight.",
  },
];

export const CHARACTER_SHEET_STYLE_OPTIONS: readonly {
  id: CharacterSheetStyle;
  label: string;
  description: string;
  imageCount: 1 | 3;
  aspectRatio: "16:9" | "9:16";
}[] = [
  {
    id: "turnaround_sheet",
    label: "Studio character sheet",
    description: "One seamless 16:9 white-studio sheet (3 full-body views + 4 close-up face angles: smile, neutral, 3/4, profile).",
    imageCount: 1,
    aspectRatio: "16:9",
  },
  {
    id: "angle_pack",
    label: "3 consistent portraits",
    description: "Three separate clean 9:16 white-studio reference portraits ready to save into My Influencers.",
    imageCount: 3,
    aspectRatio: "9:16",
  },
];

export function getCharacterSheetAspectRatio(style: CharacterSheetStyle): "16:9" | "9:16" {
  return style === "turnaround_sheet" ? "16:9" : "9:16";
}

export function getCharacterSheetImageCount(
  style: CharacterSheetStyle,
  maxAffordableCount = 3,
): 1 | 2 | 3 {
  if (style === "turnaround_sheet") return 1;
  const clamped = Math.max(1, Math.min(3, Math.trunc(maxAffordableCount || 3)));
  return clamped as 1 | 2 | 3;
}

export function buildCharacterSheetPrompt(params: {
  style: CharacterSheetStyle;
  notes?: string | null;
}): string {
  const customNote = (params.notes ?? "").trim();
  const identityLock =
    "Keep the EXACT same person from the reference image: identical facial bone structure, eyes, eyebrows, nose, lips, ears, skin tone, authentic unretouched skin texture with visible pores, freckles/moles, natural hair flyaways, and exact hair color, length, and wave texture. Never blend, smooth, or alter their identity.";
  const layoutBlock =
    params.style === "turnaround_sheet"
      ? "Create a seamless 16:9 widescreen editorial studio character reference sheet on a pure clean studio white background with soft, even commercial daylight. Left half: three full-height, head-to-toe standing full-body views arranged evenly side by side — direct front view, 3/4 turn view, and clean left side-profile view — showing exact body proportions, posture, and full outfit. Right half: a clean 2x2 grid of four crisp head-and-shoulders close-up face portraits — top-left direct front portrait with warm natural smile, top-right direct front portrait with relaxed neutral expression, bottom-left 3/4 angle portrait, bottom-right clean left side-profile portrait. Identical outfit, grooming, accessories, and soft shadowless white studio lighting across all views. Seamless white studio backdrop with zero grid lines, no borders, no text, no labels, no numbers, no watermarks."
      : "Create a clean, unretouched vertical 9:16 editorial head-and-shoulders reference portrait of this exact person on a pure clean studio white background with soft even commercial daylight, natural realistic skin texture with visible pores and fine hair strands, relaxed authentic expression, consistent clothing and grooming, ideal as a face identity reference. No text, no captions, no borders, no watermarks.";
  const heading =
    params.style === "turnaround_sheet"
      ? "Editorial white-studio character reference sheet —"
      : "Consistent white-studio character reference portrait —";
  if (!customNote) {
    return `${heading} ${identityLock} ${layoutBlock}`;
  }
  return `${heading} ${identityLock} ${layoutBlock} Additional styling direction: ${customNote}`;
}

export function getCharacterCreatorValidationError(params: {
  mode: CharacterCreatorMode;
  prompt: string;
  hasAnchorFace: boolean;
  retryingPreviousRequest: boolean;
}): string | null {
  if (params.retryingPreviousRequest) return null;
  if (params.mode === "character") {
    return params.prompt.trim()
      ? null
      : "Describe your AI influencer before generating.";
  }
  return params.hasAnchorFace
    ? null
    : "Upload a face photo or pick a saved influencer to generate a character sheet.";
}
