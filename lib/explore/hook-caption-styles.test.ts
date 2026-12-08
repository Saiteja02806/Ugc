import assert from "node:assert/strict";
import test from "node:test";
import { hookCaptionStyle, SNAPCHAT_CLASSIC_HOOK_TEXT_STYLE } from "../../worker/src/lib/hook-caption-styles.ts";
import { automaticHookEdit, type AutomaticHookTextPlan } from "../../worker/src/lib/automatic-hook-text.ts";
import { parseExploreFormatEdit, type ExploreFormatText } from "../../worker/src/lib/explore-format-edit.ts";
import { applyVideoTextRemix } from "./remix-text-edit.ts";
import referenceCatalog from "./reference-text-catalog.json" with { type: "json" };
import notbeen2 from "./hook-notbeen2-text.json" with { type: "json" };

const catalogByRef = new Map(referenceCatalog.items.map((item: { referenceId: string; sourceSha256: string }) => [item.referenceId, item.sourceSha256]));
for (const item of notbeen2.items as Array<{ referenceId: string; sourceSha256: string }>) catalogByRef.set(item.referenceId, item.sourceSha256);

// Reviewed full-width dark-banner references (Snapchat Classic) from the local review sheets.
const classicSha = catalogByRef.get("explore-paired-hook-ac9df55efb6be6e2fefbcf0e");
test("the reviewed caption style resolves only with the reference's own source hash", () => {
  assert.ok(classicSha, "the reviewed banner reference must exist in a text catalog");
  assert.equal(hookCaptionStyle("explore-paired-hook-ac9df55efb6be6e2fefbcf0e", classicSha!), "snapchat-classic");
  assert.equal(hookCaptionStyle("explore-paired-hook-ac9df55efb6be6e2fefbcf0e", "f".repeat(64)), null);
  assert.equal(hookCaptionStyle("explore-paired-hook-not-a-reference", classicSha!), null);
  // A reviewed small-caption reference keeps the social preset.
  const socialSha = catalogByRef.get("explore-paired-hook-4585ee949081c4e5cd835cd3");
  assert.ok(socialSha);
  assert.equal(hookCaptionStyle("explore-paired-hook-4585ee949081c4e5cd835cd3", socialSha!), "reference-social");
});

function hookPlan(textPreset?: "snapchat-classic" | "reference-social"): AutomaticHookTextPlan {
  return { version: 1, requestKey: "fixture", model: "fixture", systemPrompt: "", userPrompt: "", promptVersion: 8, layoutVersion: 1, textStyleVersion: 1,
    ...(textPreset ? { textPreset } : {}), source: { referenceId: "hook-fixture", sourceSha256: "a".repeat(64), format: "hook", status: "ready",
    blocks: [{ text: "The first hook", startMs: 0, endMs: 2000 }] }, businessProfileId: "fixture", businessProfileVersion: 1, businessContext: {} };
}

test("automatic Hook text opens on the frozen reviewed preset", () => {
  const classic = automaticHookEdit({ blocks: ["New words"], heading: "", body: "" }, hookPlan("snapchat-classic"), 3, "9:16");
  const overlay = classic.textOverlays![0];
  assert.equal(overlay.preset, "snapchat-classic");
  assert.equal(overlay.backgroundOpacity, SNAPCHAT_CLASSIC_HOOK_TEXT_STYLE.backgroundOpacity);
  assert.equal(overlay.width, SNAPCHAT_CLASSIC_HOOK_TEXT_STYLE.width);
  assert.equal(overlay.y, SNAPCHAT_CLASSIC_HOOK_TEXT_STYLE.y);
  assert.equal(overlay.color, "#ffffff");
  assert.ok(formatOverlayFits(overlay), "the banner overlay must satisfy the shared fit bound");
  // Absent or reference-social presets keep the established social styling.
  const social = automaticHookEdit({ blocks: ["New words"], heading: "", body: "" }, hookPlan(), 3, "9:16");
  assert.equal(social.textOverlays![0].preset, "reference-social");
  const explicit = automaticHookEdit({ blocks: ["New words"], heading: "", body: "" }, hookPlan("reference-social"), 3, "9:16");
  assert.deepEqual(explicit, social);
  // Unsupported or misapplied presets never enter the plan output.
  assert.throws(() => automaticHookEdit({ blocks: ["New words"], heading: "", body: "" }, hookPlan("bold" as "snapchat-classic"), 3, "9:16"));
  assert.throws(() => automaticHookEdit({ blocks: ["New words"], heading: "", body: "" }, { ...hookPlan("snapchat-classic"), source: { ...hookPlan().source, format: "wall_text" }, wallLayout: { version: 1, referenceId: "hook-fixture", sourceSha256: "a".repeat(64), width: .8, y: .4, fontSize: 40, lineHeight: 1.2, outlineWidth: 8, sourceLines: 2 } }, 3, "9:16"));
});

function formatOverlayFits(text: ExploreFormatText) {
  return parseExploreFormatEdit({ version: 1, format: "hook", trimStartMs: 0, trimEndMs: 3000, originalVolume: 1, musicVolume: .2, text: null,
    textOverlays: [text] }).textOverlays![0].endMs > 0;
}

test("a fresh Hook remix of a banner reference starts on Snapchat Classic; saved styles are untouched", () => {
  const classicSource = { referenceId: "explore-paired-hook-ac9df55efb6be6e2fefbcf0e", slideId: null, sourceSha256: classicSha!, format: "hook" as const,
    status: "ready" as const, blocks: [{ text: "I'm sorry but Walmart WHATTTTTT?!", startMs: 0, endMs: 3000 }], extractedAt: "2026-11-09T00:00:00.000Z", model: "manual-visual-review", notes: "" };
  const empty = parseExploreFormatEdit({ version: 1, format: "hook", trimStartMs: 0, trimEndMs: 3000, originalVolume: 1, musicVolume: .2, text: null });
  const result = applyVideoTextRemix(empty, { blocks: ["Our own words"], heading: "", body: "" }, classicSource);
  assert.equal(result.textOverlays![0].preset, "snapchat-classic");
  assert.equal(result.textOverlays![0].backgroundOpacity, .58);
  // A source-hash mismatch falls back to the established social default.
  const mismatch = { ...classicSource, sourceSha256: "f".repeat(64) };
  const fallback = applyVideoTextRemix(empty, { blocks: ["Our own words"], heading: "", body: "" }, mismatch);
  assert.equal(fallback.textOverlays![0].preset, "reference-social");
  // Existing styled overlays keep their preset and typography.
  const styled = { ...empty, textOverlays: [{ value: "Saved style", width: .6, y: .5, fontSize: 30, color: "#ff00ff", startMs: 0, endMs: 2000 }] };
  const kept = applyVideoTextRemix(styled, { blocks: ["Exact new words"], heading: "", body: "" }, classicSource);
  assert.deepEqual(kept.textOverlays![0], { ...styled.textOverlays[0], value: "Exact new words" });
  // Wall remixes ignore the Hook caption style.
  const wall = applyVideoTextRemix({ ...empty, format: "wall_text" }, { blocks: ["Wall words"], heading: "", body: "" }, { ...classicSource, format: "wall_text" });
  assert.equal(wall.textOverlays![0].preset, "reference-social");
  // Unified DB Hook references carrying blueprint.hookCaptionStyle ("snapchat-classic") honor it too.
  const dbClassicSource = {
    referenceId: "hook-nomadtable-australia",
    slideId: null,
    sourceSha256: "b".repeat(64),
    format: "hook" as const,
    status: "ready" as const,
    blocks: [{ text: "an Australian girl showed me this", startMs: 0, endMs: 4770 }],
    extractedAt: "2026-11-26T00:00:00.000Z",
    model: "unified-explore-library",
    notes: "",
    captionStyle: "snapchat-classic" as const,
  };
  const dbClassic = applyVideoTextRemix(empty, { blocks: ["Our travel discovery"], heading: "", body: "" }, dbClassicSource);
  assert.equal(dbClassic.textOverlays![0].preset, "snapchat-classic");
  assert.equal(dbClassic.textOverlays![0].backgroundOpacity, .58);
});
