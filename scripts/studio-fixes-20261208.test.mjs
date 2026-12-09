import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  mergeUnifiedRecreateReferences,
  mergeUnifiedTalkingHeadReferences,
} from "../lib/explore/unified-references-db.ts";
import {
  buildFreeReferencePreviewPayload,
  prioritizeNewReferences,
} from "../lib/explore/video-reference-feed.ts";

test("mergeUnifiedTalkingHeadReferences tracks latest batch per sub-workflow (cutout vs talking_head) so both stay New", () => {
  const baseRow = {
    status: "published",
    format: "talking_head",
    product_fit: "mobile_app",
    sub_library: "lifestyle",
    source_url: null,
    source_platform: "manual",
    view_count: null,
    duration_seconds: 15,
    aspect_ratio: "9:16",
    poster_url: "https://storage.googleapis.com/test/poster.jpg",
    video_url: "https://storage.googleapis.com/test/video.mp4",
    preview_video_url: null,
    audio_url: null,
    audio_title: null,
    audio_duration_seconds: null,
    scene_prompt: null,
    script_json: null,
    cut_markers_json: null,
    source_sha256: null,
    verified: true,
    slides_json: null,
    notes: null,
  };

  const merged = mergeUnifiedTalkingHeadReferences([], [
    { ...baseRow, id: "cutout-old", title: "Cutout Old", workflow_recipe: "cutout_avatar", upload_batch_sequence: 10 },
    { ...baseRow, id: "cutout-new-1", title: "Cutout New 1", workflow_recipe: "cutout_avatar", upload_batch_sequence: 35 },
    { ...baseRow, id: "cutout-new-2", title: "Cutout New 2", workflow_recipe: "cutout_avatar", upload_batch_sequence: 35 },
    { ...baseRow, id: "th-new", title: "TH New", workflow_recipe: "talking_head_full", upload_batch_sequence: 36 },
  ]);

  const byId = new Map(merged.map((item) => [item.id, item]));
  assert.equal(byId.get("cutout-old")?.isNew, undefined);
  assert.equal(byId.get("cutout-new-1")?.isNew, true, "newest cutout batch keeps isNew even when talking_head has a higher batch");
  assert.equal(byId.get("cutout-new-2")?.isNew, true);
  assert.equal(byId.get("th-new")?.isNew, true);
});

test("mergeUnifiedRecreateReferences tracks latest batch per format and prioritizeNewReferences pins isNew items to top even when view_count is null", () => {
  const baseRow = {
    status: "published",
    format: "hook",
    workflow_recipe: "hook_action",
    product_fit: "mobile_app",
    sub_library: "wellness",
    source_url: null,
    source_platform: "manual",
    view_count: null,
    duration_seconds: 8,
    aspect_ratio: "9:16",
    poster_url: "https://storage.googleapis.com/test/poster.jpg",
    video_url: "https://storage.googleapis.com/test/video.mp4",
    preview_video_url: null,
    audio_url: null,
    audio_title: null,
    audio_duration_seconds: null,
    scene_prompt: null,
    script_json: null,
    cut_markers_json: null,
    source_sha256: null,
    verified: true,
    slides_json: null,
    notes: null,
  };

  const merged = mergeUnifiedRecreateReferences(
    Array.from({ length: 10 }, (_, idx) => ({
      id: `older-viral-${idx}`,
      format: "hook",
      title: `Older Viral ${idx}`,
      category: "wellness",
      categoryLabel: "Wellness",
      posterUrl: "/poster.jpg",
      videoUrl: "/video.mp4",
      sourceUrl: `https://www.tiktok.com/@creator/video/${200000 + idx}`,
      viewCount: (idx + 1) * 100_000,
      slides: [],
    })),
    [
      { ...baseRow, id: "notbeen4-new-1", title: "New Hook 1", upload_batch_sequence: 35 },
      { ...baseRow, id: "notbeen4-new-2", title: "New Hook 2", upload_batch_sequence: 35 },
    ],
  );

  const payload = buildFreeReferencePreviewPayload(merged, { format: "hook", unlimited: false });
  assert.deepEqual(
    payload.items.slice(0, 2).map((item) => item.id),
    ["notbeen4-new-1", "notbeen4-new-2"],
    "new null-view items must appear first instead of being buried below high-view older items",
  );

  const reordered = prioritizeNewReferences([
    { id: "old", isNew: undefined },
    { id: "fresh", isNew: true },
  ]);
  assert.deepEqual(reordered.map((x) => x.id), ["fresh", "old"]);
});

test("presenter strip uses Vidmake creators folder button instead of 5 inline stock PNGs", () => {
  const source = readFileSync("components/explore/workflow-creation-form.tsx", "utf8");
  assert.match(source, /data-vidmake-creators-folder/);
  assert.match(source, /\/brand\/vidmake-mark\.png/);
  assert.match(source, /openStripSection\("catalog"\)/);
  assert.doesNotMatch(source, /const quickCreators = CREATOR_REFERENCES\.slice/);
});

test("auth hardening and header Saved drafts non-clipping contracts are in place", () => {
  const profileGate = readFileSync("lib/business-profiles/profile-gate-query.ts", "utf8");
  const billingSub = readFileSync("components/billing/use-billing-subscription.ts", "utf8");
  const authContext = readFileSync("contexts/auth-context.tsx", "utf8");
  const firebaseAuth = readFileSync("lib/firebase/auth.ts", "utf8");
  const exploreWs = readFileSync("components/explore/explore-workspace.tsx", "utf8");
  const shellCss = readFileSync("components/explore/explore-studio-shell.module.css", "utf8");
  const shellTsx = readFileSync("components/explore/explore-studio-shell.tsx", "utf8");

  assert.match(profileGate, /if \(response\.status === 401\)/);
  assert.match(billingSub, /if \(response\.status === 401\)/);
  assert.match(authContext, /if \(!hasActiveFirebaseSession\(\)\)/);
  assert.match(firebaseAuth, /max-age=0; SameSite=Lax\$\{secure\}/);
  assert.match(exploreWs, /authLoading \|\| user \? null/);
  assert.match(shellCss, /minmax\(180px, 1fr\) auto minmax\(max-content, 1fr\)/);
  assert.match(shellTsx, /styles\.topBarActions/);
  assert.match(shellTsx, /data-desktop-docked/);
  assert.match(shellTsx, /data-studio-docked-preview/);
  assert.match(shellTsx, /data-studio-expand-preview/);
  assert.match(shellCss, /\.shell\[data-desktop-docked="true"\] \.body/);
  assert.match(shellCss, /\.shell\[data-desktop-docked="false"\] \.composerCard/);
  assert.match(shellCss, /\.shell\[data-desktop-docked="true"\] \.phaseFooter/);
});

test("default All filter pills use high-contrast active highlight and Cutout combines Edit & Schedule with chunk prefetching", () => {
  const thRefs = readFileSync("components/explore/talking-head-references.tsx", "utf8");
  const recreateWs = readFileSync("components/explore/recreate-workspace.tsx", "utf8");
  const hookPreview = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");

  assert.match(thRefs, /activeFormatFilter === "all"[\s\S]*?bg-foreground-strong text-background/);
  assert.match(recreateWs, /focus === "all"[\s\S]*?bg-foreground-strong text-background/);
  assert.match(hookPreview, /label: "Edit & Schedule"/);
  assert.match(hookPreview, /data-cutout-combined-edit-schedule/);
  assert.match(hookPreview, /prefetchEditStepChunks/);
  assert.match(hookPreview, /prefetchScheduleStepChunks/);
});

test("Schedule preview never collapses to 0px, connected accounts use compact 2-col grid, and Date/Time & actions align cleanly", () => {
  const finalVideoCss = readFileSync("components/explore/workflow-final-video.module.css", "utf8");
  const wallPreview = readFileSync("components/explore/wall-schedule-preview.tsx", "utf8");
  const creationCss = readFileSync("components/explore/workflow-creation.module.css", "utf8");
  const reviewCss = readFileSync("components/explore/workflow-schedule-review.module.css", "utf8");
  const thPreviewCss = readFileSync("components/explore/talking-head-schedule-preview.module.css", "utf8");
  const formatWs = readFileSync("components/explore/format-workspace.tsx", "utf8");
  const hookPreview = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");
  const connectedAcc = readFileSync("components/explore/workflow-connected-accounts.tsx", "utf8");

  assert.match(finalVideoCss, /\.sequence\s*\{[^}]*height:\s*min\(56dvh,\s*480px\)/);
  assert.match(finalVideoCss, /\.sequence\s*\{[^}]*min-height:\s*280px/);
  assert.match(wallPreview, /h-\[min\(56dvh,480px\)\]/);
  assert.match(creationCss, /\.connectedAccounts\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(100%,\s*230px\),\s*1fr\)\)/);
  assert.match(creationCss, /\.connectedAccounts\s*\{[^}]*max-height:\s*196px/);
  assert.match(connectedAcc, /<SocialAccountAvatar connection=\{account\} \/>/);
  assert.match(creationCss, /\.sourceModes > button\[aria-pressed="true"\]\s*\{[^}]*background:\s*var\(--foreground-strong\)/);
  assert.match(reviewCss, /\.form \[data-schedule-date-time\] button\s*\{[^}]*height:\s*38px[^}]*justify-content:\s*flex-start/);
  assert.match(reviewCss, /\.form \[data-platform\]\s*\{[^}]*height:\s*40px[^}]*flex-direction:\s*row/);
  assert.match(reviewCss, /\.actionRow\s*\{[^}]*grid-template-columns:\s*auto minmax\(0,\s*1fr\)/);
  assert.match(thPreviewCss, /align-items:\s*stretch/);
  assert.match(thPreviewCss, /minmax\(420px,\s*490px\)\s*minmax\(0,\s*1fr\)/);
  const scheduleSidebar = readFileSync("components/explore/explore-schedule-sidebar.tsx", "utf8");
  const studioShell = readFileSync("components/explore/explore-studio-shell.tsx", "utf8");

  assert.match(scheduleSidebar, /data-schedule-sidebar/);
  assert.match(studioShell, /data-open-schedule-sidebar/);
  assert.match(formatWs, /<ExploreScheduleSidebar/);
  assert.match(formatWs, /<div className=\{styles\.scheduleSidebarForm\}>[\s\S]*?data-schedule-action-slot/);
  assert.match(hookPreview, /<ExploreScheduleSidebar/);
  assert.match(hookPreview, /data-cutout-combined-edit-schedule[\s\S]*?items-stretch/);
  assert.match(hookPreview, /backLabel=\{isCutoutWorkflow \? "Back to Compose" : undefined\}/);
});

test("Focused clip editors preserve aspect ratio, Caption dialog avoids overflow, and active pills use high contrast across all workflows", () => {
  const videoEditor = readFileSync("components/explore/format-video-editor.tsx", "utf8");
  const demoSection = readFileSync("components/explore/format-demo-section.tsx", "utf8");
  const editWs = readFileSync("components/explore/workflow-edit-workspace.tsx", "utf8");
  const rail = readFileSync("components/explore/explore-library-rail.tsx", "utf8");
  const overlays = readFileSync("components/explore/workflow-image-overlays-panel.tsx", "utf8");
  const autoComposer = readFileSync("components/explore/talking-head-auto-composer.tsx", "utf8");

  assert.match(videoEditor, /max-w-\[min\(100%,420px,calc\(58dvh\*var\(--clip-aspect\)\)\)\]/);
  assert.match(videoEditor, /data-wall-enter-manually/);
  assert.match(videoEditor, /Enter manually/);
  assert.match(demoSection, /max-w-\[min\(100%,420px,calc\(58dvh\*var\(--clip-aspect\)\)\)\]/);
  assert.match(editWs, /className=\{captionReview \? "min-h-0 flex-1" : schedulePreview\.sequence\}/);
  assert.match(rail, /border-foreground-strong bg-foreground-strong font-semibold text-background/);
  assert.match(overlays, /bg-foreground-strong font-semibold text-background/);
  assert.doesNotMatch(autoComposer, /min-w-\[82px\]/);
});

test("Cutout does not block already server-unlocked items behind billing skeleton, reference caches use 2m staleTime, and GCS library videos are accepted", () => {
  const thRefs = readFileSync("components/explore/talking-head-references.tsx", "utf8");
  const thHook = readFileSync("components/explore/use-talking-head-reference.ts", "utf8");
  const formatWs = readFileSync("components/explore/format-workspace.tsx", "utf8");
  const recreateWs = readFileSync("components/explore/recreate-workspace.tsx", "utf8");
  const clipEditing = readFileSync("components/explore/talking-head-clip-editing.tsx", "utf8");
  const preload = readFileSync("lib/explore/workflow-preload.ts", "utf8");
  const client = readFileSync("lib/explore/talking-head-reference-client.ts", "utf8");
  const db = readFileSync("lib/explore/unified-references-db.ts", "utf8");

  assert.match(thRefs, /const serverUnlockedCutouts =/);
  assert.match(thRefs, /!serverUnlockedCutouts/);
  assert.doesNotMatch(thHook, /staleTime:\s*30 \* 60_000/);
  assert.doesNotMatch(formatWs, /queryKey:\s*\["recreate-references"[\s\S]{0,160}30 \* 60_000/);
  assert.doesNotMatch(recreateWs, /queryKey:\s*\["recreate-references"[\s\S]{0,160}30 \* 60_000/);
  assert.doesNotMatch(clipEditing, /queryKey:\s*\["recreate-references"[\s\S]{0,160}30 \* 60_000/);
  assert.doesNotMatch(preload, /recreate-references[\s\S]{0,160}30 \* 60_000/);
  assert.doesNotMatch(preload, /talking-head-references[\s\S]{0,160}30 \* 60_000/);
  assert.match(recreateWs, /prioritizeNewReferences\(fitOrdered\)/);
  assert.match(client, /TRUSTED_GCS_EXPLORE_VIDEO_RE/);
  assert.match(db, /console\.error\("\[unified-references-db\] Failed to load explore_references:"/);
});

test("Step 2 Option A Calm Dark Canvas + Single Inspector and visible Instagram/TikTok/YouTube icons across Cutout & Step 2 workflows", () => {
  const platformIcon = readFileSync("components/social/platform-icon.tsx", "utf8");
  const studioCss = readFileSync("components/explore/explore-studio-shell.module.css", "utf8");
  const hookPreview = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");
  const formatWs = readFileSync("components/explore/format-workspace.tsx", "utf8");
  const formatCss = readFileSync("components/explore/format-workspace.module.css", "utf8");
  const slideCss = readFileSync("components/explore/slideshow-editor.module.css", "utf8");
  const videoEdCss = readFileSync("components/explore/format-video-editor.module.css", "utf8");
  const reviewCss = readFileSync("components/explore/workflow-schedule-review.module.css", "utf8");

  assert.match(platformIcon, /dark:fill-\[#ededed\]/);
  assert.match(studioCss, /:global\(\.dark\)\s*\.shell\[data-desktop-docked="false"\]/);
  assert.match(hookPreview, /data-inspector-sheet="true"/);
  assert.match(hookPreview, /data-cutout-schedule-sheet=/);
  assert.match(formatWs, /hookEditWorkspace/);
  assert.match(formatWs, /hookInspectorCol/);
  assert.match(formatCss, /\.hookInspectorCol/);
  assert.match(slideCss, /\.inspectorHeading\s*\{/);
  assert.match(videoEdCss, /\.editorRoot\[data-wall-mode\]/);
  assert.match(reviewCss, /\.form\s+\[data-platform\]\[aria-pressed="true"\]/);
});

test("UGC-UI-20261209-STEP2-POLISH-TOP5: Step 2 control text, primary CTA, Talking Head schedule placement, Text on screen footer and Compose labels", () => {
  const studioCss = readFileSync("components/explore/explore-studio-shell.module.css", "utf8");
  const remixCss = readFileSync("components/explore/remix-text-section.module.css", "utf8");
  const slideshowEditor = readFileSync("components/explore/format-slideshow-editor.tsx", "utf8");
  const hookPreview = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");
  const videoEditor = readFileSync("components/explore/format-video-editor.tsx", "utf8");
  const formatWs = readFileSync("components/explore/format-workspace.tsx", "utf8");

  // 1. Edit/Schedule buttons follow their own text-size utilities; the rule stays at (0,0,2)
  //    specificity so component module rules keep winning.
  // Widened to the whole studio shell by UGC-UI-20261209-EXPLORE-WIDE-UI-AUDIT; still (0,0,2).
  assert.match(studioCss, /:where\(\.shell\) button:not\(input\) \{\s*font: revert-layer;/);

  // 2. One schedule-entry style: Slideshows "Save & review post" uses the same white neutral
  //    variant as Hook / Talking Head / Text on screen; Review is a quiet link, not a white pill.
  assert.match(slideshowEditor, /size="sm" variant="neutral" className="h-9 px-3\.5 text-xs font-semibold"/);
  assert.doesNotMatch(remixCss, /\.context a \{[^}]*background: #f5f3f0/);

  // 3. Talking Head Schedule video: one guarded render helper. Superseded placement
  //    (UGC-UI-20261209-STEP2-EDITOR-LAYOUT): one button at the bottom of the clip panel on every size.
  assert.match(hookPreview, /const renderTalkingHeadScheduleButton = \(sizing: string\)/);
  assert.match(hookPreview, /data-inspector-schedule-footer className="border-t border-border\/60 px-5 py-4">\{renderTalkingHeadScheduleButton\("h-11 w-full"\)\}/);

  // 4. Text on screen: empty-text message waits for a save attempt; one forward action at a time.
  assert.match(videoEditor, /const WALL_EMPTY_TEXT_VALIDATION = "Add your text on screen before saving\.";/);
  assert.match(videoEditor, /value === WALL_EMPTY_TEXT_VALIDATION && !saveAttempted \? null : value \?\? null/);
  assert.match(videoEditor, /shown\(validation\) \?\? shown\(remixError\) \?\? shown\(finishing\.action\.error\)/);
  assert.match(videoEditor, /const showSaveAndContinue = !\(format === "wall_text" && nextActionVisible\);/);

  // 5. Returns to step 1 use the step's own name.
  for (const source of [slideshowEditor, videoEditor, formatWs]) {
    assert.doesNotMatch(source, /Back to Create/);
  }
  assert.match(formatWs, /Back to Compose/);
});

test("UGC-UI-20261209-EXPLORE-WIDE-UI-AUDIT: Compose button text, short-laptop composer and Your videos clip card", () => {
  const studioCss = readFileSync("components/explore/explore-studio-shell.module.css", "utf8");
  const formatWs = readFileSync("components/explore/format-workspace.tsx", "utf8");

  // 1. Button text fix covers the whole studio (Compose, library card, top bar), not only Edit/Schedule,
  //    and keeps zero specificity on the scope so component module rules still win.
  assert.match(studioCss, /:where\(\.shell\) button:not\(input\) \{\s*font: revert-layer;/);
  assert.doesNotMatch(studioCss, /\.shell button:not\(input\)/);

  // 2. Short desktop viewports tighten chrome only; the docked layout and textarea caps stay.
  const short = studioCss.slice(studioCss.indexOf("@media (min-width: 1024px) and (max-height: 800px)"));
  assert.ok(short.length > 0, "short-viewport block exists");
  assert.match(short, /\.dockedStageBar \[data-stage-variant="compact"\] > div:first-child \{\s*height: 40px;/);
  assert.match(short, /\[data-presenter-strip\] > \* \{\s*height: 72px;/);
  assert.match(short, /\[data-workflow-reference-grid\] \{\s*max-width: 336px;/);
  assert.match(short, /:not\(\[data-reference-columns="3"\], :has\(\[data-starting-frame\]\)\) \{\s*grid-template-columns: repeat\(2, minmax\(0, 104px\)\);/);
  assert.match(short, /min-height: 128px;/);
  assert.match(studioCss, /textarea\[name="hookInstructions"\][\s\S]*?min-height: 152px;\s*max-height: 300px;/);

  // 3. Your videos clip card: larger preview beside its actions, same labels and handlers.
  const card = formatWs.slice(formatWs.indexOf("data-active-clip-card"), formatWs.indexOf("const libraryRail"));
  assert.match(card, /sm:flex-row/);
  assert.match(card, /max-h-\[440px\]/);
  assert.match(card, /Active clip loaded in Step 2/);
  assert.match(card, /setStep\(format === "hook" \? "demo" : "edit"\);/);
  assert.match(card, /Edit in Step 2/);
  assert.match(card, /Switch to Generate/);
  assert.doesNotMatch(card.slice(0, card.indexOf("Edit in Step 2")), /className="flex-1"/);
});

test("UGC-UI-20261209-EXPLORE-WIDE-UI-AUDIT: Cutout empty library explains the workflow and links to demo upload", () => {
  const refs = readFileSync("components/explore/talking-head-references.tsx", "utf8");
  const preview = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");
  const composer = readFileSync("components/explore/talking-head-auto-composer.tsx", "utf8");
  const emptyState = readFileSync("components/explore/cutout-empty-state.tsx", "utf8");
  // The one-line empty sentence is replaced by the how-it-works panel; Talking Head keeps its own message.
  assert.doesNotMatch(refs, /Cutout references are being added/);
  assert.match(refs, /isCutoutGallery \? <CutoutEmptyState onStart=\{onStartCutout\} \/>/);
  assert.match(refs, /Talking-head references are being prepared/);
  assert.match(refs, /import \{ CutoutEmptyState \} from "\.\/cutout-empty-state";/);
  const panel = emptyState.slice(emptyState.indexOf("export function CutoutEmptyState"));
  assert.match(panel, /role="status" data-cutout-empty-state/);
  assert.match(panel, /How Cutout works/);
  assert.match(emptyState, /Pick a presenter[\s\S]*Add your app demo[\s\S]*Write the script/);
  assert.match(panel, /CUTOUT_STEPS\.map/);
  assert.match(panel, /prefers-reduced-motion: reduce/);
  assert.match(panel, /muted[\s\S]*loop[\s\S]*playsInline/);
  assert.match(panel, /\{onStart \? <button type="button" data-cutout-empty-start onClick=\{onStart\}[\s\S]*h-11/);
  assert.match(emptyState, /id === "cutout-explainer"/, "reuses the Explore home Cutout cover");
  // The action only exists for Cutout, closes the drawer, returns to Compose and focuses the upload without opening a picker.
  const action = preview.slice(preview.indexOf("onStartCutout={isCutoutWorkflow ?"), preview.indexOf("} : undefined}", preview.indexOf("onStartCutout={isCutoutWorkflow ?")));
  assert.match(action, /setDrawerOpen\(false\);\s*openAndJumpToStep\("create"\);/);
  assert.match(action, /\[data-cutout-demo-upload\][\s\S]*talkingHeadSpokenScript/);
  assert.match(action, /focus\(\{ preventScroll: true \}\)/);
  assert.doesNotMatch(action, /\.click\(\)/);
  assert.match(composer, /data-cutout-demo-upload\s*disabled=\{disabled\}\s*onClick=\{\(\) => bgFileInputRef\.current\?\.click\(\)\}/);
});

test("UGC-UI-20261209-EXPLORE-USABILITY-SIX: step bar, Generate reasons, touch targets, phone order, pinned Generate and labels", () => {
  const shellCss = readFileSync("components/explore/explore-studio-shell.module.css", "utf8");
  const composer = readFileSync("components/generation/ai-studio-composer.tsx", "utf8");
  const video = readFileSync("components/video/video-generation-workspace.tsx", "utf8");
  const slideshow = readFileSync("components/workspace/ugc-chat-workspace.tsx", "utf8");
  const slideCss = readFileSync("components/explore/slideshow-editor.module.css", "utf8");
  const thComposer = readFileSync("components/explore/talking-head-auto-composer.tsx", "utf8");
  const preview = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");
  const form = readFileSync("components/explore/workflow-creation-form.tsx", "utf8");
  const audio = readFileSync("components/explore/workflow-audio-reference.tsx", "utf8");
  const block = (start) => shellCss.slice(shellCss.indexOf(start), shellCss.indexOf("\n}\n", shellCss.indexOf(start)));

  // (1) Phone: the step bar pins below the 64px app header and step jumps land below it.
  const phone = block("@media (max-width: 767px) {");
  assert.match(phone, /\.mobilePhaseBar \{\s*position: sticky;\s*top: 64px;/);
  assert.match(phone, /\.phasePane \{\s*scroll-margin-top: 128px;/);
  assert.match(block("@media (min-width: 768px) and (max-width: 859px) {"), /\.mobilePhaseBar \{\s*position: sticky;\s*top: 56px;/);

  // (2) A visible reason appears only while Generate is disabled and idle.
  assert.match(composer, /const visibleGenerateHint = \(generateDisabled \|\| promptTooLong\) && !isGenerating \? generateHint : null;/);
  assert.match(composer, /data-workflow-generate-hint aria-hidden="true"/);
  assert.match(video, /generateHint=\{workflow && !pendingSubmission \?/);
  assert.match(video, /"Describe the video you want to create\."/);
  assert.match(slideshow, /generateHint=\{workflow && !pendingSubmission \?/);
  assert.match(slideshow, /"Choose a slideshow reference or add an image\."/);
  assert.match(thComposer, /data-talking-head-demo-required className="block text-xs leading-4 text-muted"/);
  assert.doesNotMatch(thComposer, /data-talking-head-demo-required className="sr-only"/);

  // (3) Touch-only tap sizes; mouse layouts keep their sizes.
  const coarse = block("@media (pointer: coarse) {");
  assert.match(coarse, /\[data-talking-head-auto-composer\] button:not\(\[role="switch"\], \[class~="absolute"\], \[data-studio-cta\]\)/);
  assert.match(coarse, /min-height: 40px;/);
  assert.match(coarse, /\[data-compact-video-source\] button/);
  assert.match(slideCss, /@media \(pointer: coarse\) \{\s*\.filmstrip \{ gap: 8px; \}\s*\.thumbnail \{ width: 72px; height: 90px; \}/);
  assert.doesNotMatch(thComposer, /text-\[10\.5px\] font-medium transition-colors/);

  // (4) Talking Head Step 2: videos before the optional Audio & pop-ups panel on every size
  //     (editor layout: preview, then clip rows, then the panel; Cutout keeps "order-2").
  assert.match(preview, /data-inspector-sheet="true" className=\{cn\("order-2 flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border\/80 bg-card"/);

  // (5) Compose footer pinned on smaller screens only.
  const small = block("@media (max-width: 1023px) {");
  assert.match(small, /\.workflowScroll \{\s*overflow: visible;/);
  assert.match(small, /\.phasePane\[id="step-create"\]\[data-open="true"\] \.phaseFooter \{\s*position: sticky;\s*bottom: 0;/);

  // (6) Same tile wording signed in and signed out; sentence-case Cutout labels; icon header buttons on phones.
  assert.match(form, /<span className=\{creation\.referenceLabel\}>Choose video<\/span>/);
  assert.match(audio, /<span className=\{creation\.referenceLabel\}>Choose audio<\/span>/);
  assert.doesNotMatch(thComposer, /uppercase tracking-wider/);
  const narrow = block("@media (max-width: 559px) {");
  assert.match(narrow, /\.drawerTrigger > span,\s*\.scheduleTrigger > span \{[\s\S]*clip-path: inset\(50%\);/);
});

test("UGC-UI-20261209-STEP2-EDITOR-LAYOUT: Hook and Talking Head Step 2 show one final preview beside the clip list, audio and Schedule", () => {
  const shellCss = readFileSync("components/explore/explore-studio-shell.module.css", "utf8");
  const formatWs = readFileSync("components/explore/format-workspace.tsx", "utf8");
  const formatCss = readFileSync("components/explore/format-workspace.module.css", "utf8");
  const demoSection = readFileSync("components/explore/format-demo-section.tsx", "utf8");
  const editWs = readFileSync("components/explore/workflow-edit-workspace.tsx", "utf8");
  const creationCss = readFileSync("components/explore/workflow-creation.module.css", "utf8");
  const preview = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");

  // Desktop Step 2 fills the workflow height (the original bottom-gap fix stays).
  assert.match(shellCss, /UGC-UI-20261209-STEP2-BOTTOM-GAP/);
  assert.match(shellCss, /\.shell\[data-desktop-docked="false"\] \.ingredientsColumn \{\s*align-self: stretch;/);
  assert.match(shellCss, /\[data-workflow-steps-stack\]:not\(\[data-cutout-combined-edit-schedule\]\)/);

  // Hook: the rejected bottom audio bar is gone; the overview has a preview slot that hides while editing a clip.
  assert.doesNotMatch(formatCss, /STEP2-AUDIO-BAR/);
  assert.match(formatWs, /<div ref=\{setEditSequenceTarget\} data-step2-preview-slot hidden=\{!clipStageVisible \|\| editExpanded\}/);
  assert.match(formatWs, /editSequenceTarget=\{editSequenceTarget\} editResultsTarget=\{demoEditResultsTarget\}/);
  // The one preview reuses the same Hook -> Demo sequence data and guards as the Schedule preview.
  assert.match(demoSection, /<WorkflowSequencePreview showDescription=\{false\} segments=\{sequenceSegments\} backgroundAudio=\{sequenceMusic\} active=\{Boolean\(editPreviewActive && !editActive\)\}[^>]*playbackDisabledReason=\{sequenceDisabledReason\} playbackWarning=\{sequenceWarning\}/);
  assert.match(demoSection, /\{editPreviewActive && !editActive && editSequenceTarget \? createPortal\(editSequencePreview, editSequenceTarget\) : null\}/);
  assert.ok(demoSection.indexOf("const sequenceDuration") < demoSection.indexOf("const stepPreviewDuration"), "preview reads the sequence after it is built");
  // Clip cards stay mounted (they record size/duration/trim defaults) and are restyled as rows, overview only.
  assert.match(formatCss, /\.clipEditorBody\[data-editing="false"\] \.clipPreviewCard > section \{\s*display: grid;\s*grid-template-columns: 40px minmax\(0, 1fr\) auto;/);
  assert.match(formatCss, /\.clipEditorBody\[data-editing="false"\] \.clipPreviewCard > section > \[role="group"\]\[aria-label="Clip preview playback"\] \{\s*display: none;/);
  assert.match(formatCss, /@container studio-workflow \(min-width: 960px\) \{\s*\.hookEditWorkspace\[data-editing="false"\] \{\s*grid-template-columns: auto minmax\(360px, 500px\);/);

  // Talking Head opts into the editor layout; Cutout keeps the segment cards beside Schedule.
  assert.match(editWs, /if \(editorPanel !== undefined\) \{/);
  assert.match(editWs, /data-step2-layout="editor"/);
  for (const label of ["aria-label={`${videoLabel} segment`}", 'aria-label="Demo segment"', 'label="Replace demo video" buttonLabel="Change"', "Add {videoLabel.toLowerCase()}", "Saved demo voiceover", "{sequenceStrip}", "<RemoveMediaButton label=\"demo\""]) {
    assert.ok(editWs.split(label).length >= 3, `${label} exists in both the editor rows and the segment cards`);
  }
  assert.match(preview, /if \(!isCutoutWorkflow\) return editWorkspace\(\{\s*finalPreview: clips\.source \|\| sourcePreview \? editingComposition : null,/);
  assert.match(preview, /compositionPreview: hasCompositionExtras \? editingComposition : null/);
  assert.equal((preview.match(/<WorkflowCompositionPanel /g) ?? []).length, 1, "one audio / pop-ups panel shared by both layouts");
  assert.equal((preview.match(/<WorkflowScheduleWorkspace editingPreview /g) ?? []).length, 1);

  // Content-sized: no stretched inspector; compact row buttons keep 40px touch targets; empty previews shrink on one column.
  assert.match(creationCss, /\.editorGrid \{[^}]*align-content: start;/);
  assert.match(creationCss, /@media \(pointer: coarse\) \{\s*\.clipRowActions :global\(button\) \{\s*height: 40px;\s*min-height: 40px;/);
  assert.match(formatCss, /@media \(pointer: coarse\) \{\s*\.clipEditorBody\[data-editing="false"\] \.clipPreviewCard \.clipCardActions button,/);
  assert.match(creationCss, /\.editorPreviewEmpty \{\s*display: flex;\s*width: 100%;\s*height: 180px;/);
});

test("UGC-UI-20261209-TH-EDIT-TAB-AND-MORE: desktop Talking Head Step 2 is a right-panel tab and personal library tabs sit under More", () => {
  const rail = readFileSync(new URL("../components/explore/explore-library-rail.tsx", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../components/explore/explore-studio-shell.tsx", import.meta.url), "utf8");
  const shellCss = readFileSync(new URL("../components/explore/explore-studio-shell.module.css", import.meta.url), "utf8");
  const preview = readFileSync(new URL("../components/explore/hook-workflow-preview.tsx", import.meta.url), "utf8");
  const creationCss = readFileSync(new URL("../components/explore/workflow-creation.module.css", import.meta.url), "utf8");

  // Rail: Viral stays visible, the rest collapse into a More menu that names the chosen section.
  assert.match(rail, /collapseSecondaryTabs \? tabs\.filter\(\(item\) => item\.id === "viral"\)/);
  assert.match(rail, /data-library-more/);
  assert.match(rail, /activeMoreTab \? activeMoreTab\.label : "More"/);
  // Edit pane is always mounted (portal target) and only shown while the tab is active.
  assert.match(rail, /ref=\{attachEditPane\}/);
  assert.match(rail, /data-library-edit-pane/);
  assert.match(shellCss, /\.libraryEditPane\[data-active="true"\]/);

  // Shell stays docked on every step only when asked.
  assert.match(shell, /dockAllSteps \|\| !activeStepId/);

  // Desktop only (Talking Head and, since UGC-UI-20261210-OLD-LAYOUT-STILL-ON-CUTOUT, Cutout); phones keep the step layout.
  assert.match(preview, /const deskEditTab = isDesktopViewport;/);
  assert.match(preview, /DESKTOP_VIEWPORT_QUERY = "\(min-width: 1024px\)"/);
  assert.match(preview, /steps=\{deskEditTab \? undefined : studioSteps\}/);
  assert.match(preview, /open=\{stepOpen\.create \|\| deskEditTab\}/);
  // Same Step 2 card is portaled (state kept), never duplicated.
  assert.match(preview, /deskEditTab && editPaneSlot \? createPortal\(editCard, editPaneSlot\) : editCard/);
  // Cutout moves its Edit + Schedule pair together (same cards), side by side only when the pane is wide.
  assert.match(preview, /if \(isCutoutWorkflow && deskEditTab && editPaneSlot\) \{\s*return createPortal\(\s*<div data-cutout-edit-tab-pane className="@container min-w-0">\s*<div data-combined-edit-schedule="true" className="[^"]*@min-\[44rem\]:grid-cols-\[minmax\(0,1fr\)_minmax\(320px,400px\)\]">\s*\{editCard\}\s*\{scheduleCard\}/);
  assert.equal((preview.match(/id="step-schedule"/g) || []).length, 1);
  // The left stack no longer turns into the 2-column Cutout grid on desktop (the pair lives in the pane).
  assert.match(preview, /data-cutout-combined-edit-schedule=\{cutoutCombinedOpen && !deskEditTab \? "true" : undefined\}/);
  assert.equal((preview.match(/id="step-edit"/g) || []).length, 1);
  // Picking a library section from the Edit tab returns to Compose.
  assert.match(preview, /if \(deskEditTab && section !== "create"\) changeSection\("create"\);/);

  // In the pane the preview sits beside the clips from 600px and Schedule stays in view.
  assert.match(creationCss, /@container edit-workspace \(min-width: 600px\) \{[\s\S]*?\[data-library-edit-pane\] \.editorGrid/);
  assert.match(shellCss, /\.libraryEditPane \[data-inspector-schedule-footer\] \{\s*position: sticky;/);
  // Workflow styles stay in normal flow (workflow-composition-panel contract); pinning belongs to the pane.
  assert.doesNotMatch(creationCss, /position: sticky/);

  // Review fixes: full-height preview, quiet Compose footer, Schedule reason, compact music, Clips heading, no History.
  assert.match(creationCss, /\[data-library-edit-pane\] \.editorPreview \[data-sequence-preview\]\[data-sequence-preview\] \{\s*max-height: none;/);
  assert.match(creationCss, /\[data-library-edit-pane\] \.editorPreview \[data-sequence-player\] \{\s*width: min\(100cqw, calc\(100cqh \* var\(--sequence-aspect\)\)\);/);
  assert.match(preview, /const editTabOpen = deskEditTab && activeStepId === "step-edit";/);
  assert.match(preview, /Editing on the right\. Change your video here anytime\./);
  assert.match(preview, /variant=\{editTabOpen \? "outline" : undefined\}/);
  assert.match(preview, /"Sign in to schedule this video\."/);
  assert.match(preview, /"Add your hook video to schedule\."/);
  assert.match(preview, /data-schedule-blocked-reason/);
  assert.match(preview, /<WorkflowCompositionPanel compactMusicWhenOff=\{deskEditTab\}/);
  assert.match(rail, /\{editActive \? null : headerExtra\}/);
  const editWorkspace = readFileSync(new URL("../components/explore/workflow-edit-workspace.tsx", import.meta.url), "utf8");
  assert.match(editWorkspace, /: "Clips"\}<\/h2>/);
});

test("UGC-UI-20261209-TH-CLIP-EDITOR-STEP1-LEAK: desktop full-focus clip editor hides the (still mounted) Step 1 Compose card", () => {
  const shellCss = readFileSync(new URL("../components/explore/explore-studio-shell.module.css", import.meta.url), "utf8");
  const preview = readFileSync(new URL("../components/explore/hook-workflow-preview.tsx", import.meta.url), "utf8");

  // The steps stack stays mounted (Compose state, uploads, polling) but is hidden by attribute while a clip editor is open.
  const stack = preview.match(/data-workflow-steps-stack\s+data-cutout-combined-edit-schedule=[^\n]*\n\s*hidden=\{clips\.editing \|\| undefined\}\s*\n\s*className=\{\s*clips\.editing\s*\?\s*"hidden"/);
  assert.ok(stack, "steps stack carries hidden={clips.editing || undefined} and the hidden class while editing");
  // The editor itself is the only thing revealed in full focus.
  assert.match(preview, /fullFocus=\{clips\.editing\}/);
  assert.match(preview, /data-focused-clip-editor\s+className=\{\s*clips\.editing\s*\?/);
  // Step 1 is forced open on the desktop Edit tab, so nothing but the stack's hidden state may hide it in full focus.
  assert.match(preview, /open=\{stepOpen\.create \|\| deskEditTab\}/);

  // The undocked desktop display:flex rule (unlayered, beats Tailwind's layered `hidden`) must skip a hidden stack.
  const undockedDisplay = shellCss.match(/\.shell\[data-desktop-docked="false"\] \.ingredientsColumn > \[data-workflow-steps-stack\]:not\(\[data-cutout-combined-edit-schedule\]\)([^,{]*)[,{][\s\S]*?\{\s*display: flex;/);
  assert.ok(undockedDisplay, "undocked steps-stack display rule present");
  assert.match(undockedDisplay[1], /:not\(\[hidden\]\)/);
  // No other module rule forces the steps stack to display while hidden.
  for (const rule of shellCss.matchAll(/([^{}]*\[data-workflow-steps-stack\][^{}]*)\{([^}]*)\}/g)) {
    if (!/display\s*:/.test(rule[2])) continue;
    for (const selector of rule[1].split(",").filter((part) => part.includes("[data-workflow-steps-stack]"))) {
      const docked = /data-desktop-docked="true"/.test(selector);
      assert.ok(docked || /:not\(\[hidden\]\)/.test(selector), `steps-stack display rule must not override hidden: ${selector.trim()}`);
    }
  }
});

test("UGC-UI-20261210-OLD-LAYOUT-STILL-ON-CUTOUT: Hook, Text on screen and Slideshows use the desktop Edit tab", () => {
  const workspace = readFileSync("components/explore/format-workspace.tsx", "utf8");
  // Desktop only; phones keep the 1. Compose / 2. Edit switcher.
  assert.match(workspace, /const deskEditTab = useFormatDesktopViewport\(\);/);
  assert.match(workspace, /typeof window\.matchMedia !== "function"\) return;/);
  assert.match(workspace, /const FORMAT_DESKTOP_VIEWPORT_QUERY = "\(min-width: 1024px\)";/);
  assert.match(workspace, /steps=\{deskEditTab \? undefined : studioSteps\}\s*dockAllSteps=\{deskEditTab\}/);
  assert.match(workspace, /collapseSecondaryTabs=\{deskEditTab\}\s*editTab=\{deskEditTab \? \{\s*label: "Edit and schedule",\s*active: activeStepId === "step-edit",\s*onSelect: \(\) => handleJumpToStep\("step-edit"\),\s*attachPane: setEditPaneSlot,/);
  // Step 2 moves into the right pane, except the Hook clip editor, whose full focus hides that pane.
  assert.match(workspace, /const editInPane = deskEditTab && !\(format === "hook" && editExpanded\);/);
  assert.match(workspace, /return editInPane && editPaneSlot \? createPortal\(editCard, editPaneSlot\) : editCard;/);
  assert.match(workspace, /open=\{stepOpen\.create \|\| editInPane\}/);
  assert.match(workspace, /open=\{editExpanded \|\| stepOpen\.edit \|\| editInPane\}/);
  // Choosing a library tab leaves the Edit tab.
  assert.match(workspace, /if \(deskEditTab && activeStepId === "step-edit"\) \{\s*setEditExpanded\(false\);\s*setStep\("create"\);/);
  // scrollIntoView on a card inside the pane scrolled the overflow-hidden shell and hid the tab bar.
  assert.match(workspace, /if \(deskEditTab\) \{\s*if \(targetId === "step-edit"\) editPaneSlot\?\.scrollTo\?\.\(\{ top: 0, behavior: "smooth" \}\);\s*return;\s*\}/);
  // Schedule stays in its sidebar.
  assert.equal((workspace.match(/id="step-schedule"/g) || []).length, 1);
  assert.match(workspace, /<ExploreScheduleSidebar\s*open=\{scheduleSidebarOpen\}/);
});

test("UGC-UI-20261210-OLD-LAYOUT-STILL-ON-CUTOUT: Edit pane fits 14-inch laptops (1280x590, 1366x635)", () => {
  const formatCss = readFileSync("components/explore/format-workspace.module.css", "utf8");
  const slideCss = readFileSync("components/explore/slideshow-editor.module.css", "utf8");
  const shellCss = readFileSync("components/explore/explore-studio-shell.module.css", "utf8");
  const workspace = readFileSync("components/explore/format-workspace.tsx", "utf8");
  // The pane is the studio-library container, so Step 2 needs its own side-by-side rules there.
  assert.match(formatCss, /@container studio-library \(min-width: 640px\) \{\s*\.hookEditWorkspace\[data-editing="false"\] \{\s*grid-template-columns: auto minmax\(320px, 520px\);/);
  assert.match(formatCss, /--step2-preview-height: clamp\(240px, 100dvh - 230px, 640px\);/);
  assert.match(formatCss, /\.wallEditBody \{\s*grid-template-columns: minmax\(0, 0\.8fr\) minmax\(340px, 1fr\);/);
  assert.match(formatCss, /@container studio-library \(min-width: 720px\) \{\s*\.slideshowEditLayout \{/);
  // Narrow pane: the stacked Hook preview must not pin itself over the controls.
  assert.match(formatCss, /@container studio-library \(max-width: 639px\) \{[\s\S]*?\[data-step2-final-preview\] \{\s*position: static;/);
  // Main actions stay in view: `overflow: clip` (not hidden) lets the footers stick.
  assert.match(formatCss, /\.wallInspectorSheet,\s*\.hookInspectorCol \{\s*overflow: clip;/);
  assert.match(formatCss, /\.wallInspectorFooter \{\s*position: sticky;\s*bottom: -18px;/);
  assert.match(workspace, /data-inspector-schedule-footer className=\{styles\.hookInspectorFooter\}/);
  assert.match(slideCss, /@container studio-library \(min-width: 1px\) \{\s*\.emptyStage \{ max-width: min\(300px, calc\(\(100dvh - 340px\) \* 4 \/ 5\)\); min-height: 0; \}\s*\.previewActions \{ position: sticky; bottom: -18px;/);
  // Cutout only (Talking Head keeps its approved sizing).
  assert.match(shellCss, /\.libraryEditPane \[data-cutout-edit-tab-pane\] \[data-workflow-sequence\]\[data-kind="hook"\] \{\s*--segment-preview-height: clamp\(190px, 100dvh - 400px, 540px\);/);
  assert.match(shellCss, /\.libraryEditPane \[data-cutout-edit-tab-pane\] \[data-schedule-action-slot\] \{\s*position: sticky;/);
});
