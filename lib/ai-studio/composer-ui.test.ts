import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

test("Hook and Text on screen image/video Generate actions choose blue without changing other tool defaults", () => {
  for (const file of ["components/video/video-generation-workspace.tsx", "components/workspace/ugc-chat-workspace.tsx"]) {
    const source = readProjectFile(file);
    const expression = source.match(/generateTone=\{([^}]+)\}/)?.[1];
    assert.ok(expression, `${file} must explicitly select its Generate tone`);
    for (const workflowFormat of ["hook", "wall_text"]) {
      assert.equal(runInNewContext(expression, { workflowFormat }), "blue");
    }
    assert.equal(runInNewContext(expression, { workflowFormat: undefined }), undefined);
    if (file.includes("ugc-chat")) assert.equal(runInNewContext(expression, { workflowFormat: "slideshow" }), "blue");
  }
});

const composer = readProjectFile(
  "components/generation/ai-studio-composer.tsx",
);
const imageWorkspace = readProjectFile(
  "components/workspace/ugc-chat-workspace.tsx",
);
const studioWorkspace = readProjectFile(
  "components/generation/ai-studio-workspace.tsx",
);
const referenceUploader = readProjectFile(
  "components/generation/reference-media-upload.tsx",
);
const resultSurface = readProjectFile(
  "components/generation/ai-studio-results.tsx",
);
const resultActions = readProjectFile(
  "components/generation/ai-studio-result-actions.tsx",
);
const videoWorkspace = readProjectFile(
  "components/video/video-generation-workspace.tsx",
);
const creatorReferencePicker = readProjectFile(
  "components/video/creator-reference-picker.tsx",
);
const videoGenerationApi = readProjectFile(
  "lib/ai-studio/video-generation-api.ts",
);
const billingSubscription = readProjectFile(
  "lib/billing/subscription-db.ts",
);
const generationSettings = readProjectFile("lib/ai-studio/generation-settings.ts");
const promptHelper = composer.slice(
  composer.indexOf("<FieldDescription"),
  composer.indexOf("</FieldDescription>") + "</FieldDescription>".length,
);

test("the image prompt uses one unified composer surface", () => {
  assert.match(imageWorkspace, /layout=\{workflow \? "workflow" : "unified"\}/);
  assert.match(composer, /data-layout=\{layout\}/);
  assert.match(
    composer,
    /"mx-auto w-full border bg-card/,
  );
  assert.match(
    composer,
    /layout === "unified"[\s\S]*?unifiedMaxWidthClassName \?\? "max-w-\[944px\]"[\s\S]*?"rounded-\[20px\] border-border/,
  );
  assert.match(
    composer,
    /"max-h-16 min-h-10 rounded-none px-0 py-0 text-base font-normal leading-6 sm:text-sm"/,
  );
  assert.match(composer, /layout === "unified"\s*\?\s*"flex flex-nowrap overflow-x-auto/);
});

test("the unified composer is narrower without squeezing standard layouts", () => {
  assert.match(
    composer,
    /unifiedMaxWidthClassName \?\? "max-w-\[944px\]/,
  );
  assert.match(
    composer,
    /: "max-w-\[1024px\] rounded-\[20px\]/,
  );
});

test("the unified composer stays compact while supporting multiline prompts", () => {
  assert.match(
    composer,
    /const minimumHeight = compact \? 40 : layout === "unified" \? 40 : 64;/,
  );
  assert.match(
    composer,
    /const maximumHeight = compact \? 72 : layout === "unified" \? 64 : 128;/,
  );
  assert.match(
    composer,
    /layout === "unified"\s*\? "gap-y-1 px-4 pb-1.5 pt-3"/,
  );
  assert.doesNotMatch(composer, /max-h-60 min-h-28/);
});

test("the unified toolbar keeps settings and Generate inside the same form", () => {
  assert.match(composer, /<form[\s\S]*?\{settings\}[\s\S]*?type="submit"/);
  assert.match(composer, /layout === "unified" && "px-3 pb-2 sm:px-4 sm:pb-3"/);
  assert.match(imageWorkspace, /AiStudioRatioPicker/);
  assert.match(imageWorkspace, /ariaLabel="Number of images"/);
  assert.match(imageWorkspace, /generateLabel=\{pendingSubmission \? "Recover saved request" : slideshowSlideCount \? `Generate \$\{outputCount\} slide\$\{outputCount === 1 \? "" : "s"\}` : "Generate image"\}/);
  assert.match(videoWorkspace, /layout=\{workflow \? "workflow" : "unified"\}/);
});

test("image and video controls send selected settings to generation APIs", () => {
  assert.match(imageWorkspace, /submitPendingGeneration\(\{[\s\S]*?input: \{[\s\S]*?aspectRatio,[\s\S]*?quantity,/);
  assert.match(videoWorkspace, /submitPendingGeneration\(\{[\s\S]*?input: \{[\s\S]*?aspectRatio,[\s\S]*?quantity,/);
  assert.match(imageWorkspace, /ariaLabel="Image model"/);
  assert.match(imageWorkspace, /getAIStudioImageModelLabel/);
  assert.match(generationSettings, /Nano Banana 2\.1/);
  assert.match(generationSettings, /GPT Image/);
  assert.match(imageWorkspace, /model,[\s\S]*?quantity,/);
  assert.match(videoWorkspace, /ariaLabel="Video model"/);
  assert.match(videoWorkspace, /Google Omni/);
  assert.match(videoWorkspace, /ariaLabel="Video duration"/);
  assert.match(videoWorkspace, /durationSeconds,[\s\S]*?model,/);
  assert.match(
    videoGenerationApi,
    /getGenerationCreditCost\("video", durationSeconds, model\)/,
  );
  assert.match(videoWorkspace, /AiStudioRatioPicker/);
  assert.match(videoWorkspace, /allowedRatios=\{startingFrame \? \[startingFrame\.width > startingFrame\.height \? "16:9" : "9:16"\] : \["9:16", "16:9"\]\}/);
  assert.match(videoWorkspace, /ariaLabel="Number of videos"/);
});

test("model selectors are text-only", () => {
  const imageModelSelect = imageWorkspace.slice(
    imageWorkspace.indexOf('ariaLabel="Image model"'),
    imageWorkspace.indexOf('ariaLabel="Number of images"'),
  );
  const videoModelSelect = videoWorkspace.slice(
    videoWorkspace.indexOf('ariaLabel="Video model"'),
    videoWorkspace.indexOf('ariaLabel="Video duration"'),
  );

  assert.doesNotMatch(imageModelSelect, /icon=\{<Sparkles/);
  assert.doesNotMatch(videoModelSelect, /icon=\{<Sparkles/);
});

test("video duration displays and enforces four credits per second", () => {
  assert.match(
    videoWorkspace,
    /label: `\$\{duration\} sec · \$\{duration \* creditsPerSecond\} credits`/,
  );
  assert.match(
    videoWorkspace,
    /creditsPerSecond = getVideoModelCreditsPerSecond\(model\)/,
  );
  assert.match(videoWorkspace, /hasInsufficientCredits/);
  assert.match(imageWorkspace, /hasInsufficientCredits/);
  assert.match(
    billingSubscription,
    /videoGenerationCreditsPerSecond: getVideoGenerationCreditsPerSecond\(\)/,
  );
});

test("slideshow images default to 4:5 while Studio defaults to 9:16 and canonical job names stay public", () => {
  assert.match(
    imageWorkspace,
    /useState<AIStudioImageAspectRatio>\(workflowFormat === "slideshow" \? "4:5" : "9:16"\)/,
  );
  assert.match(imageWorkspace, /job\.jobType === "image_generation"/);
  assert.match(videoWorkspace, /job\.jobType === "video_generation"/);
});

test("quantity controls lock with the rest of each generation composer", () => {
  for (const [source, label] of [[imageWorkspace, "Number of images"], [videoWorkspace, "Number of videos"]]) {
    const quantityControl = source.match(new RegExp(`<AiStudioSettingSelect\\b(?:(?!<AiStudioSettingSelect)[\\s\\S])*?ariaLabel="${label}"[\\s\\S]*?/>`))?.[0] ?? "";
    assert.match(quantityControl, /disabled=\{generationLocked && !recreateView\?\.preview \|\| isGenerating\}/);
  }
  assert.match(composer, /disabled=\{disabled\}[\s\S]*?aria-expanded=\{open\}/);
});

test("setting pills use themed popovers instead of native select menus", () => {
  const settingSelect = composer.slice(
    composer.indexOf("export function AiStudioSettingSelect"),
    composer.indexOf("export type AIStudioAspectRatio"),
  );

  assert.doesNotMatch(settingSelect, /<select|<option/);
  assert.match(settingSelect, /<Popover open=\{open\} onOpenChange=\{setOpen\}>/);
  assert.match(settingSelect, /role="listbox"/);
  assert.match(settingSelect, /role="option"/);
  assert.match(settingSelect, /aria-selected=\{isSelected\}/);
  assert.match(settingSelect, /bg-brand-soft font-semibold text-primary/);
  // Long lists (for example Kling 4.0's 28 durations) must scroll inside the
  // popup instead of growing past the viewport and scrolling the page behind it.
  assert.match(settingSelect, /max-h-\[min\(var\(--available-height\),24rem\)\]/);
  assert.match(settingSelect, /flex min-h-0 flex-col gap-0\.5 overflow-y-auto overscroll-contain/);
});

test("every image and video settings dropdown uses the shared themed pill", () => {
  assert.equal(
    imageWorkspace.match(/<AiStudioSettingSelect\b/g)?.length,
    2,
  );
  assert.equal(
    videoWorkspace.match(/<AiStudioSettingSelect\b/g)?.length,
    5,
  );

  for (const ariaLabel of ["Image model", "Number of images"]) {
    assert.match(imageWorkspace, new RegExp(`ariaLabel="${ariaLabel}"`));
  }

  for (const ariaLabel of [
    "Video model",
    "Video quality",
    "Video duration",
    "Number of videos",
  ]) {
    assert.match(videoWorkspace, new RegExp(`ariaLabel="${ariaLabel}"`));
  }

  assert.doesNotMatch(imageWorkspace, /<select|<option/);
  const settingsStart = videoWorkspace.indexOf("settings={");
  assert.doesNotMatch(videoWorkspace.slice(settingsStart, videoWorkspace.indexOf("<Dialog", settingsStart)), /<select|<option/);
});

test("video references start empty and offer optional creator references", () => {
  assert.match(videoWorkspace, /useState<AIStudioReferenceMedia \| null>\(null\)/);
  assert.match(videoWorkspace, /useState<string \| null>\(null\)/);
  assert.match(videoWorkspace, /<CreatorReferencePicker/);
  assert.match(videoWorkspace, /settings=\{[\s\S]*?<CreatorReferencePicker/);
  assert.match(videoWorkspace, /referenceControls=\{awaitingStartingFrame && !referenceInstructionsDismissed \?[\s\S]*?workflow && startingFrame \? <StartingFrameAnimationReferences/);
  assert.match(creatorReferencePicker, /<Popover open=\{open\}/);
  assert.match(creatorReferencePicker, /Creator reference/);
  assert.match(creatorReferencePicker, /Optional\. Choose a look or upload your own image/);
  assert.match(creatorReferencePicker, /grid-cols-5/);
  assert.match(creatorReferencePicker, /side="top"/);
  assert.match(creatorReferencePicker, /onChange\(nextSelection\)/);
  assert.match(creatorReferencePicker, /uploadAIStudioReferenceMedia\(file, "image"\)/);
  assert.match(creatorReferencePicker, /<ImagePlus className="size-3.5"/);
  assert.match(creatorReferencePicker, /setOpen\(false\)/);
  assert.doesNotMatch(videoWorkspace, /groupAvatarsByCreator/);
  assert.doesNotMatch(videoWorkspace, /function AvatarFolderGroup/);
  assert.doesNotMatch(videoWorkspace, /Open a creator folder/);
  assert.doesNotMatch(videoWorkspace, /Choose optional source video/);
  assert.doesNotMatch(
    videoWorkspace,
    /Choose optional reference image/,
  );
  assert.doesNotMatch(videoWorkspace, /No reference video/);
  assert.match(
    videoWorkspace,
    /avatarImageUrl: activeReferenceImageUrl/,
  );
  assert.match(
    videoWorkspace,
    /generateDisabled=\{[\s\S]*?generationLocked \|\|[\s\S]*?hasInsufficientCredits \|\|[\s\S]*?!combinedPrompt\.trim\(\) \|\|[\s\S]*?isGenerating[\s\S]*?\}/,
  );
  assert.doesNotMatch(
    videoWorkspace,
    /Choose a source video before generating/,
  );
  assert.doesNotMatch(
    videoGenerationApi,
    /Choose a presenter with a preview image/,
  );
  assert.match(
    videoGenerationApi,
    /input: \{[\s\S]*?avatarImageUrl,[\s\S]*?batchIndex/,
  );
});

test("AI Studio keeps direct image and video references optional outside Explore Recreate", () => {
  assert.match(imageWorkspace, /allowedKinds=\{\["image"\]\}/);
  assert.match(imageWorkspace, /referenceImageUrl: workflowFormat === "slideshow" \? recreateView\?\.referenceImageUrl \?\? null : referenceImage\?\.asset\.url \?\? recreateView\?\.referenceImageUrl \?\? null/);
  assert.match(
    videoWorkspace,
    /<ReferenceFilesUpload[\s\S]*?allowedKinds=\{referencePolicy\.allowedKinds\}/,
  );
  assert.match(videoWorkspace, /maxFiles=\{referencePolicy\.maxFiles\}/);
  assert.match(videoWorkspace, /avatarImageUrl: activeReferenceImageUrl/);
  assert.match(videoWorkspace, /referenceImageUrls: referenceImages\.length \? referenceImages\.map\(\(image\) => image\.asset\.url\) : activeReferenceImageUrl \? \[activeReferenceImageUrl\] : \[\]/);
  assert.match(videoWorkspace, /referenceVideoUrl: uploadedReferenceVideo\?\.asset\.url \?\? null/);
  assert.match(videoWorkspace, /referenceVideoDurationSeconds:/);
  assert.match(
    videoWorkspace,
    /generateDisabled=\{[\s\S]*?generationLocked \|\|[\s\S]*?hasInsufficientCredits \|\|[\s\S]*?!combinedPrompt\.trim\(\) \|\|[\s\S]*?isGenerating[\s\S]*?\}/,
  );
});

test("Explore Recreate asks for an image before video generation", () => {
  assert.match(videoWorkspace, /searchParams\.get\("exploreRecreate"\) === "1"/);
  assert.match(
    videoWorkspace,
    /isExploreRecreate && !activeReferenceImageUrl[\s\S]*?setReferenceImageRequiredDialogOpen\(true\)/,
  );
  assert.match(videoWorkspace, /<Dialog[\s\S]*?Add a reference image to recreate this video/);
  assert.match(videoWorkspace, /required=\{isExploreRecreate\}/);
  assert.match(
    creatorReferencePicker,
    /Required for this Explore recreation\. Choose a look or upload your own image\./,
  );
  assert.match(videoGenerationApi, /isExploreHookVideoId\(body\?\.referenceId\)/);
  assert.match(videoGenerationApi, /isExploreRecreate && !body\?\.exploreFormat && referenceImageUrls\.length === 0/);
});

test("video composer keeps compact controls in the requested order", () => {
  const videoSettings = videoWorkspace.slice(
    videoWorkspace.indexOf("settings={"),
    videoWorkspace.indexOf("        }\n      />", videoWorkspace.indexOf("settings={")),
  );

  assert.match(composer, /triggerLabel\?: string/);
  assert.match(composer, /triggerLabel: "9:16"/);
  assert.match(videoSettings, /ariaLabel="Video model"[\s\S]*?workflow \? durationSetting : qualitySetting[\s\S]*?workflow \? qualitySetting : durationSetting[\s\S]*?<CreatorReferencePicker[\s\S]*?ariaLabel="Number of videos"[\s\S]*?<AiStudioRatioPicker/);
  assert.match(videoSettings, /label: workflow \? `\$\{count\} version\$\{count === 1 \? "" : "s"\}` : `\$\{count\} video\$\{count === 1 \? "" : "s"\}`,[\s\S]*?triggerLabel: workflow \? `\$\{count\} version\$\{count === 1 \? "" : "s"\}` : String\(count\)/);
});

test("image and video use one compact leading attachment control", () => {
  assert.match(imageWorkspace, /leadingControl=\{[\s\S]*?<ReferenceMediaUpload/);
  assert.match(videoWorkspace, /leadingControl=\{[\s\S]*?<ReferenceFilesUpload/);
  assert.match(referenceUploader, /<ImagePlus className="size-4"/);
  assert.match(referenceUploader, /type="file"[\s\S]*?accept=\{allowedKinds\.flatMap/);
  assert.doesNotMatch(referenceUploader, />\s*Upload image\s*</);
  assert.doesNotMatch(referenceUploader, />\s*Upload video\s*</);
  assert.doesNotMatch(referenceUploader, /generate without a reference/);
});

test("the unified composer does not add an accent glow when the prompt is focused", () => {
  assert.doesNotMatch(composer, /focus-within:ring-3/);
  assert.doesNotMatch(composer, /focus-within:ring-ring/);
});

test("video results keep the prompt visible with custom playback controls", () => {
  const videoResultCard = videoWorkspace.slice(
    videoWorkspace.indexOf("function VideoResultCard"),
    videoWorkspace.indexOf("function formatVideoDuration"),
  );

  assert.match(
    videoWorkspace,
    /gridClassName="grid-cols-1 sm:grid-cols-1 lg:grid-cols-1 xl:grid-cols-1 2xl:grid-cols-1"/,
  );
  assert.doesNotMatch(videoWorkspace, /getCreativeAssetEditorHref|handleEditVideo/);
  assert.doesNotMatch(videoWorkspace, /setPrompt\(""\);/);
  assert.match(videoResultCard, /video\.prompt/);
  assert.match(
    videoResultCard,
    /max-w-\[64rem\][\s\S]*?resultLayout\.row/,
  );
  assert.doesNotMatch(videoResultCard, /sm:ml-\[10%\]/);
  assert.doesNotMatch(videoResultCard, /\bcontrols\b/);
  assert.match(
    videoResultCard,
    /aria-label=\{isPlaying \? "Pause video" : "Play video"\}/,
  );
  assert.match(
    videoResultCard,
    /aria-label=\{isMuted \? "Unmute video" : "Mute video"\}/,
  );
});

test("completed image results expose download and open actions while video cards keep only download", () => {
  assert.match(imageWorkspace, /<AiStudioResultActions[\s\S]*?kind="image"/);
  assert.match(videoWorkspace, /<AiStudioResultActions[\s\S]*?kind="video"/);
  assert.match(resultActions, /download=\{fileName\}/);
  assert.match(resultActions, /aria-label=\{`Open \$\{title\} in a new tab`\}/);
  assert.match(videoWorkspace, /kind="video"[\s\S]*?showOpenAction=\{false\}/);
  assert.doesNotMatch(
    videoWorkspace.slice(
      videoWorkspace.indexOf("function VideoResultCard"),
      videoWorkspace.indexOf("function VideoPromptBubble"),
    ),
    />\s*Creative Assets\s*</,
  );
});

test("the active reference control accepts a pasted image into the composer", () => {
  assert.match(
    referenceUploader,
    /form\.addEventListener\("paste", handlePaste\)/,
  );
  assert.match(referenceUploader, /clipboardData\?\.items/);
  assert.match(referenceUploader, /event\.preventDefault\(\)/);
  assert.match(referenceUploader, /active = true/);
  assert.match(referenceUploader, /url=\{selection\.asset\.url\}/);
  assert.match(referenceUploader, /<ReferenceUploadPreview/);
  assert.match(referenceUploader, /onPendingChange\?\.\(true\)/);
  assert.match(imageWorkspace, /<ReferenceMediaUpload[\s\S]*?active=\{active\}/);
  assert.match(videoWorkspace, /<ReferenceFilesUpload[\s\S]*?active=\{active\}/);
});

test("generation progress has a visible in-place loading state", () => {
  assert.match(resultSurface, /status\?\.tone === "progress"/);
  assert.match(resultSurface, /<EmptyMedia variant="icon"[^>]*>[\s\S]*?<Spinner\b[\s\S]*?<\/EmptyMedia>/);
});

test("image previews remain compact and video results use the dedicated history layout", () => {
  assert.match(
    imageWorkspace,
    /"9:16": "max-w-\[min\(200px,24dvh\)\]"/,
  );
  assert.match(
    imageWorkspace,
    /getImagePreviewWidthClassName\(aspectRatio\)/,
  );
  assert.match(
    imageWorkspace,
    /aspectRatio=\{row\.aspectRatio\}/,
  );
  assert.match(
    videoWorkspace,
    /"9:16": "w-\[min\(100%,calc\(\(100dvh-260px\)\*9\/16\),22rem\)\]"/,
  );
  assert.match(
    videoWorkspace,
    /getVideoResultWidthClassName\(aspectRatio\)/,
  );
  assert.match(
    videoWorkspace,
    /getVideoResultWidthClassName\(video\.ratio\)/,
  );
  assert.match(videoWorkspace, /<VideoPromptBubble createdAt=\{video\.createdAt\} prompt=\{formatMotionTimes \? formatMotionPromptTimes\(video\.prompt\) : video\.prompt\}/);
  assert.match(videoWorkspace, /<VideoHistoryDrawer/);
});

test("the video composer keeps attachments together and stays quiet until guidance is needed", () => {
  assert.match(
    videoWorkspace,
    /showPromptHint=\{generationLocked \|\| hasInsufficientCredits\}/,
  );
  assert.match(
    videoWorkspace,
    /leadingControl=\{[\s\S]*?<ReferenceFilesUpload/,
  );
  assert.match(composer, /promptTooLong \|\| showPromptHint/);
});

test("access guidance appears once inside the composer", () => {
  assert.match(promptHelper, /accessMessage \?\?/);
  assert.doesNotMatch(composer, /generationLocked \? \(\s*<p/);
  assert.match(studioWorkspace, /if \(state !== "pro"\) \{\s*return null;/);
  assert.doesNotMatch(studioWorkspace, /Pro access required/);
});

test("the redesign preserves prompt and submission behavior", () => {
  assert.match(composer, /onSubmit=\{onSubmit\}/);
  assert.match(composer, /onKeyDown=\{onTextareaKeyDown\}/);
  assert.match(composer, /prompt\.length > maxLength/);
  assert.match(composer, /maxLength !== undefined/);
  assert.doesNotMatch(composer, /toLocaleString\("en-US"\)/);
  assert.doesNotMatch(imageWorkspace, /maxLength=|getAIStudioPromptLengthError/);
  assert.match(composer, /disabled=\{generateDisabled \|\| promptTooLong\}/);
});

function readProjectFile(relativePath: string) {
  return readFileSync(
    new URL(`../../${relativePath}`, import.meta.url),
    "utf8",
  );
}
