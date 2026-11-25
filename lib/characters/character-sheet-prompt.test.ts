import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCharacterSheetPrompt,
  CHARACTER_CREATOR_MODELS,
  CHARACTER_STARTER_PROMPTS,
  DEFAULT_CHARACTER_CREATOR_MODEL,
  getCharacterCreatorValidationError,
  getCharacterSheetAspectRatio,
  getCharacterSheetImageCount,
} from "./character-sheet-prompt.ts";
import { CharacterGenerateRequestSchema } from "./schema.ts";

test("default creator model is OpenRouter-backed Seedream 5.5 and all offered models pass schema", () => {
  assert.equal(DEFAULT_CHARACTER_CREATOR_MODEL, "seedream_5_5");
  assert.deepEqual(CHARACTER_CREATOR_MODELS, ["seedream_5_5", "gemini_3_pro", "gpt_image_2_6", "nano_banana_2", "seedream_5_pro"]);
  for (const model of CHARACTER_CREATOR_MODELS) {
    const parsed = CharacterGenerateRequestSchema.safeParse({
      mode: "custom",
      model,
      aspectRatio: "16:9",
      imageCount: 1,
      prompt: CHARACTER_STARTER_PROMPTS[0].prompt,
      skillIds: ["realistic-skin", "natural-face"],
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    });
    assert.equal(parsed.success, true, `Model ${model} must pass CharacterGenerateRequestSchema`);
  }
});

test("character mode requires a description while optional character_sheet mode requires an anchor face and allows blank notes", () => {
  assert.match(
    getCharacterCreatorValidationError({
      mode: "character",
      prompt: "   ",
      hasAnchorFace: false,
      retryingPreviousRequest: false,
    }) ?? "",
    /Describe your AI influencer/,
  );
  assert.equal(
    getCharacterCreatorValidationError({
      mode: "character",
      prompt: "25-year-old woman in sunlit cafe",
      hasAnchorFace: false,
      retryingPreviousRequest: false,
    }),
    null,
  );
  assert.match(
    getCharacterCreatorValidationError({
      mode: "character_sheet",
      prompt: "",
      hasAnchorFace: false,
      retryingPreviousRequest: false,
    }) ?? "",
    /Upload a face photo or pick a saved influencer/,
  );
  assert.equal(
    getCharacterCreatorValidationError({
      mode: "character_sheet",
      prompt: "",
      hasAnchorFace: true,
      retryingPreviousRequest: false,
    }),
    null,
  );
  assert.equal(
    getCharacterCreatorValidationError({
      mode: "character",
      prompt: "",
      hasAnchorFace: false,
      retryingPreviousRequest: true,
    }),
    null,
  );
});

test("character sheet prompts use seamless 16:9 white-studio layout without text overlays and respect sheet counts", () => {
  const sheet = buildCharacterSheetPrompt({ style: "turnaround_sheet", notes: "" });
  assert.match(sheet, /EXACT same person/);
  assert.match(sheet, /16:9 widescreen/);
  assert.match(sheet, /pure clean studio white background/i);
  assert.match(sheet, /no text, no labels/i);
  assert.equal(sheet.includes("Additional styling direction:"), false);
  assert.equal(getCharacterSheetImageCount("turnaround_sheet", 3), 1);
  assert.equal(getCharacterSheetAspectRatio("turnaround_sheet"), "16:9");

  const pack = buildCharacterSheetPrompt({ style: "angle_pack", notes: "wearing a black hoodie" });
  assert.match(pack, /EXACT same person/);
  assert.match(pack, /pure clean studio white background/i);
  assert.match(pack, /Additional styling direction: wearing a black hoodie/);
  assert.equal(getCharacterSheetImageCount("angle_pack", 3), 3);
  assert.equal(getCharacterSheetImageCount("angle_pack", 2), 2);
  assert.equal(getCharacterSheetAspectRatio("angle_pack"), "9:16");
});
