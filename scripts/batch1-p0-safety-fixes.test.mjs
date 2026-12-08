import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("Hook & Wall composer blocks Avatar 6 leak, guards model-switch dead-ends, avoids 1MB JSON bundle, aligns Wall Kling 3.0 cap, and avoids automaticHookText hard-block", () => {
  const src = read("components/video/video-generation-workspace.tsx");

  // 1) Client bundle fix: imports tiny prompt util, NOT 1MB reference-video-prompts.ts
  assert.match(src, /from ["']\.\.\/\.\.\/lib\/explore\/reference-video-prompt-utils\.ts["']/);
  assert.doesNotMatch(src, /from ["']\.\.\/\.\.\/lib\/explore\/reference-video-prompts\.ts["']/);

  // 2) Filters out Talking-Head-only models (heygen_avatar_6 / "Avatar 6") from Hook & Wall Model dropdown
  assert.match(src, /isTalkingHeadOnlyVideoModel/);
  assert.match(src, /!isTalkingHeadOnlyVideoModel\(value\)/);

  // 3) Disables models incompatible with active Hook gallery video & auto-switches <4s Seedance to "reference"
  assert.match(src, /incompatibleWithHookGalleryVideo/);
  assert.match(src, /nextModel === "seedance_2_5" && workflow && galleryVideoReference && !startingFrame && sourceDuration != null && sourceDuration < 4/);

  // 4) Aligns Wall Auto-Scene Kling 3.0 prompt length limit to 2,500 chars & fixes Free Video Pass copy
  assert.match(src, /isWallTextAutoScene \? \(model === "kling_3_0" \? 2_500 : 6_000\)/);
  assert.match(src, /Only Kling 3\.0 and Kling Motion Control are included on the free video pass/);

  // 5) automaticHookText auto-turns off on missing business context / no_text references instead of disabling Generate
  assert.match(src, /autoOff:\s*true as const/);
  assert.match(src, /\/settings#business-context/);

  // 6) Wall Money cards prefer clean wallMeta.defaultPrompt instead of double-wrapping getReferenceVideoPrompt
  const catalogSrc = read("lib/explore/recreate-catalog.ts");
  assert.match(catalogSrc, /item\.format === "wall_text" \? \(wallMeta\?\.defaultPrompt \?\? generationPrompt\) : generationPrompt/);
});

test("Talking Head & Cutout app fixes: .mov video label, fair 3-version batch billing, no preview-only voice auto-select, and typo fixed", () => {
  const composerSrc = read("components/explore/talking-head-auto-composer.tsx");
  assert.match(composerSrc, /computeTalkingHeadBatchBilledSecondsPerVideo/);
  assert.match(composerSrc, /item\.kind === "video" \? \(effDur > 0 \? `\$\{effDur\.toFixed\(1\)\}s` : "Video"\) : "Image"/);

  const previewSrc = read("components/explore/hook-workflow-preview.tsx");
  assert.match(previewSrc, /parseIsoBmffVideoMetadata/);
  assert.match(previewSrc, /resolveMediaFileContentType/);
  assert.match(previewSrc, /publishNow=\{scheduleDraft\.publishMode === "now"/);

  const uploadSrc = read("lib/ai-studio/reference-media-upload.ts");
  assert.match(uploadSrc, /parseIsoBmffVideoMetadata/);
  assert.match(uploadSrc, /resolveMediaFileContentType/);

  const voicePickerSrc = read("components/explore/talking-head-voice-picker.tsx");
  assert.doesNotMatch(voicePickerSrc, /usable\.find\(\(item\) => item\.id === remembered\) \?\?\s*usable\[0\]!/);
  assert.match(voicePickerSrc, /if \(preferred\)\s*\{\s*onChangeRef\.current\(preferred\.id\);/);

  const catalogJson = read("lib/explore/talking-head-reference-catalog.json");
  assert.doesNotMatch(catalogJson, /Are you choking\?/i);
  assert.match(catalogJson, /Are you joking\?/);

  const apiSrc = read("lib/ai-studio/video-generation-api.ts");
  const clientSrc = read("lib/explore/workflow-generation-client.ts");
  assert.match(apiSrc, /computeTalkingHeadBatchBilledSecondsPerVideo/);
  assert.match(clientSrc, /computeTalkingHeadBatchBilledSecondsPerVideo/);
});

test("Schedule fixes: platform-aware connected-accounts anchor, clickable Settings link on TikTok defaults error, and Post now CTA label", () => {
  const accountsSrc = read("components/explore/workflow-connected-accounts.tsx");
  assert.match(accountsSrc, /\/settings#tiktok-publishing/);
  assert.match(accountsSrc, /\/settings#youtube-publishing/);
  assert.match(accountsSrc, /\/settings#instagram-publishing/);

  for (const rel of [
    "components/explore/talking-head-schedule-review.tsx",
    "components/explore/pending-schedule-panel.tsx",
    "components/explore/format-schedule-panel.tsx",
  ]) {
    const src = read(rel);
    assert.match(src, /\/settings#preferences/, `${rel} must link to /settings#preferences on Settings errors`);
  }

  const thReviewSrc = read("components/explore/talking-head-schedule-review.tsx");
  assert.match(thReviewSrc, /publishNow \? "Post now" : "Schedule post"/);
});
