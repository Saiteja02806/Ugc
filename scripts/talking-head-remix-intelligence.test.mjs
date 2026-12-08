import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { visibleTalkingHeadReferences } from "../lib/explore/talking-head-reference.ts";
import { getTalkingHeadReferences } from "../lib/explore/talking-head-reference-catalog.ts";
import {
  getStaticTalkingHeadFormat,
  STATIC_TALKING_HEAD_FORMATS,
} from "../lib/explore/talking-head-static-formats.ts";
import {
  estimateTalkingHeadAvatarDurations,
  getTalkingHeadAvatarValidationError,
} from "../lib/explore/talking-head-auto-scene.ts";
import {
  TALKING_HEAD_BLUEPRINT_VERSIONS_SYSTEM,
  TALKING_HEAD_SECTIONS_SYSTEM,
  talkingHeadBlueprintVersionsPayload,
  talkingHeadSectionsRemixPayload,
  validateTalkingHeadBlueprintVersionsOutput,
  validateTalkingHeadSectionsOutput,
} from "../lib/explore/talking-head-script-remix.ts";
import { buildTalkingHeadScriptBusinessContext } from "../lib/explore/talking-head-script-api.ts";
import {
  buildTalkingHeadAutoStage2Prompt,
  buildTalkingHeadPersonalizerUserPrompt,
} from "../worker/dist/lib/talking-head-auto-prompt.js";
import { inferElevenLabsStabilityFromDeliveryStyle } from "../worker/dist/lib/talking-head-avatar-job.js";

test("all 11 visible static Talking Head cards carry complete Viral Blueprints, cutMarkers, and clean visual-only scenePrompt", () => {
  const allStatic = getTalkingHeadReferences();
  const visible = visibleTalkingHeadReferences(allStatic);
  assert.equal(visible.length, 11);

  for (const item of visible) {
    const profile = STATIC_TALKING_HEAD_FORMATS[item.id];
    assert.ok(profile, `Missing static format profile for ${item.id}`);
    assert.ok(profile.scenePrompt?.trim(), `${item.id} needs clean visual-only scenePrompt`);
    assert.doesNotMatch(
      profile.scenePrompt,
      /speak this line|word for word|spoken script/i,
      `${item.id} scenePrompt must not embed competitor spoken dialogue`,
    );
    assert.ok(profile.cutMarkers && profile.cutMarkers.length >= 1, `${item.id} needs verified cutMarkers`);
    assert.ok(profile.blueprint?.hookFormula?.trim(), `${item.id} needs blueprint.hookFormula`);
    assert.ok(profile.blueprint?.demoCoachingTip?.trim(), `${item.id} needs blueprint.demoCoachingTip`);
    assert.ok(profile.blueprint?.deliveryStyle?.trim(), `${item.id} needs blueprint.deliveryStyle`);
    assert.ok(profile.blueprint?.avoidCopying?.trim(), `${item.id} needs blueprint.avoidCopying`);
    assert.equal(typeof profile.blueprint?.voiceSpeed, "number", `${item.id} needs blueprint.voiceSpeed`);
    assert.ok(
      profile.blueprint.voiceSpeed >= 0.8 && profile.blueprint.voiceSpeed <= 1.2,
      `${item.id} voiceSpeed must stay in [0.8, 1.2]`,
    );

    // Verify hydration onto getTalkingHeadReferences()
    assert.equal(item.script?.blueprint?.hookFormula, profile.blueprint.hookFormula);
    assert.equal(item.script?.blueprint?.demoCoachingTip, profile.blueprint.demoCoachingTip);
    assert.deepEqual(item.cutMarkers, profile.cutMarkers);
  }
});

test("short 2s-4s Talk + Silent Demo hooks stay tight in both sections and blueprint_versions payloads", () => {
  const sectionsPayload = JSON.parse(
    talkingHeadSectionsRemixPayload({
      avatarMode: "full",
      hookScript: "Um, this is crazy.",
      businessContext: { businessName: "SnapStudy", productSummary: "AI flashcards" },
      referenceContext: {
        title: "Expressive discovery",
        durationSeconds: 2.23,
      },
    }),
  );
  assert.ok(
    sectionsPayload.wordCeilings.hookScript <= 10,
    `2.23s hook ceiling should be <= 10 words, got ${sectionsPayload.wordCeilings.hookScript}`,
  );

  const bpPayload = JSON.parse(
    talkingHeadBlueprintVersionsPayload({
      avatarMode: "full",
      count: 3,
      concept: "auto",
      businessContext: { businessName: "SnapStudy", productSummary: "AI flashcards" },
      referenceContext: {
        title: "Expressive discovery",
        durationSeconds: 2.23,
      },
    }),
  );
  assert.notEqual(bpPayload.wordTargets.hookScript, "35-70 words");
  assert.match(bpPayload.wordTargets.hookScript, /^[2-4]-[5-8] words$/);
});

test("buildTalkingHeadScriptBusinessContext strips carousel/pexels noise and adds mobile_app vs web_saas product-fit metadata", () => {
  const mobileCtx = buildTalkingHeadScriptBusinessContext({
    id: "bp-1",
    profileVersion: 3,
    intakeType: "mobile_app_ai_prompt",
    primaryGoal: "increase_installs",
    primaryGoals: ["increase_installs"],
    sourceUrl: "https://apps.apple.com/us/app/snapstudy/id123456789",
    context: {
      businessName: "SnapStudy",
      productSummary: "iOS flashcard app for college students",
      brandTone: "Playful and supportive",
      carouselAngles: ["noisy carousel angle"],
      pexelsImageQueries: ["student desk"],
      missingInfo: ["none"],
    },
  });

  assert.ok(mobileCtx);
  assert.equal(mobileCtx.businessName, "SnapStudy");
  assert.equal(mobileCtx.detectedProductFit, "mobile_app");
  assert.equal(mobileCtx.intakeType, "mobile_app_ai_prompt");
  assert.equal(mobileCtx.sourceUrl, "https://apps.apple.com/us/app/snapstudy/id123456789");
  assert.equal("carouselAngles" in mobileCtx, false);
  assert.equal("pexelsImageQueries" in mobileCtx, false);
  assert.equal("missingInfo" in mobileCtx, false);

  const webCtx = buildTalkingHeadScriptBusinessContext({
    id: "bp-2",
    profileVersion: 1,
    intakeType: "website",
    primaryGoal: "signups",
    primaryGoals: ["signups"],
    sourceUrl: "https://flowdesk.io",
    context: {
      businessName: "FlowDesk",
      productSummary: "Cloud SaaS web dashboard for B2B support teams",
      businessModel: "b2b",
    },
  });
  assert.ok(webCtx);
  assert.equal(webCtx.detectedProductFit, "web_saas");
  assert.equal(webCtx.sourceUrl, "https://flowdesk.io");
});

test("on-camera >60s guardrail rejects oversized on-camera scripts while permitting 1-minute Talk+Demo videos, and Remix char caps align with Generate", () => {
  // 180 words on-camera at 2.8 wps = ~64.3s (>60s on-camera limit) while staying <= 1,000 chars
  const longOnCameraHook = "fast ".repeat(180).trim();
  assert.ok(longOnCameraHook.length <= 1000);
  const est = estimateTalkingHeadAvatarDurations({
    mode: "full",
    hookScript: longOnCameraHook,
  });
  assert.ok((est.onCameraSeconds ?? 0) > 60);
  const err = getTalkingHeadAvatarValidationError({
    mode: "full",
    voiceId: "JBFqnCBsd6RMkjVDRZzb",
    hookScript: longOnCameraHook,
    backgroundMediaCount: 0,
    hasSceneReference: true,
  });
  assert.match(err ?? "", /within 60 seconds/i);

  // Valid ~65s Talk + Demo (15s on-camera hook + 50s demo voiceover = 65s total <= 90s, on-camera 15s <= 60s)
  const validOneMinErr = getTalkingHeadAvatarValidationError({
    mode: "talk_demo",
    voiceId: "JBFqnCBsd6RMkjVDRZzb",
    hookScript: "word ".repeat(38).trim(),
    demoScript: "demo ".repeat(130).trim(),
    backgroundMediaCount: 1,
    hasSceneReference: true,
  });
  assert.equal(validOneMinErr, null);

  // Remix section & blueprint validators enforce <= 1,000/section and <= 1,500 combined
  assert.throws(
    () =>
      validateTalkingHeadSectionsOutput(
        {
          hookScript: "a".repeat(800),
          demoScript: "b".repeat(800),
          outroScript: "",
        },
        { needDemo: true, needOutro: false },
      ),
    /1,500-character combined/i,
  );
  assert.throws(
    () =>
      validateTalkingHeadBlueprintVersionsOutput(
        {
          versions: [
            {
              label: "V1",
              angle: "Angle",
              hookScript: "a".repeat(700),
              demoScript: "b".repeat(900),
              outroScript: "",
              deliveryStyle: "Calm",
            },
          ],
        },
        { count: 1, needDemo: true, needOutro: false, demoDurationSeconds: 30 },
      ),
    /1,500-character combined/i,
  );
});

test("composer, preview, API, and worker wiring prevent competitor-script poisoning, render standalone pill Remix button, align voiceSpeed, and forward worker intelligence", () => {
  const composerSrc = readFileSync("components/explore/talking-head-auto-composer.tsx", "utf8");
  assert.match(composerSrc, /matchesReferenceSourceScript/);
  assert.match(composerSrc, /hasUserCustomDraft = !reference && hasWrittenDraft/);
  assert.match(composerSrc, /useReferenceSectionsRemix/);
  assert.match(composerSrc, /shortBusinessLabel\s*\?\s*`Remix · \$\{shortBusinessLabel\}`/);
  assert.match(composerSrc, /AI Remix/);
  assert.match(composerSrc, /Add your business context in Settings first/);
  assert.match(composerSrc, /effectiveVoiceSpeed/);
  assert.match(composerSrc, /speed: effectiveVoiceSpeed/);
  assert.match(composerSrc, /absolute bottom-2 right-2[\s\S]*?data-talking-head-ai-write|data-talking-head-ai-write[\s\S]*?absolute bottom-2 right-2/);
  assert.doesNotMatch(composerSrc, /data-talking-head-script-footer/);
  assert.match(composerSrc, /data-cutout-target-auto/);
  assert.match(composerSrc, /resolveCutoutTargetDuration/);
  assert.match(composerSrc, /data-cutout-style-toggle/);
  assert.match(composerSrc, /data-cutout-silent-reaction-composer/);
  assert.match(composerSrc, /data-cutout-reaction-motion/);
  assert.match(composerSrc, /data-cutout-ends-at-split-toggle/);
  assert.match(composerSrc, /activeAvatarMode === "full" && \(reference\?\.silentDemo \|\| reference\?\.script\?\.blueprint\?\.demoCoachingTip\)/);
  assert.match(composerSrc, /data-talking-head-presenter-card/);
  assert.match(composerSrc, /CutoutLayoutMiniIcon/);
  assert.match(composerSrc, /data-talking-head-timeline-bar/);
  assert.match(composerSrc, /data-unremixed-script-nudge/);
  assert.match(composerSrc, /data-talking-head-tone-presets/);
  assert.match(composerSrc, /data-talking-head-voice-pace/);
  assert.match(composerSrc, /\{reference \? \(\s*<div\s+data-talking-head-selected-reference=\{reference\.id\}/);
  assert.doesNotMatch(composerSrc, /data-talking-head-selected-reference=\{reference\?\.id \?\? `from-scratch-/);
  assert.match(composerSrc, />Influencer position</);
  assert.doesNotMatch(composerSrc, />Cutout position</);
  assert.doesNotMatch(composerSrc, />Cutout placement</);
  assert.match(composerSrc, />Versions</);
  assert.match(composerSrc, /"1 version" : "3 versions"/);
  assert.match(composerSrc, /isMergedSingleScriptCutout/);
  assert.match(composerSrc, /Write a short opening hook first before remixing/);

  const thRefsSrc = readFileSync("components/explore/talking-head-references.tsx", "utf8");
  assert.match(thRefsSrc, /useState<ExploreFeedFocus>\("all"\)/);
  const formatWsSrc = readFileSync("components/explore/format-workspace.tsx", "utf8");
  assert.match(formatWsSrc, /useState<ExploreFeedFocus>\("all"\)/);

  const voicePickerSrc = readFileSync("components/explore/talking-head-voice-picker.tsx", "utf8");
  assert.match(voicePickerSrc, /PopoverContent/);
  assert.match(voicePickerSrc, /VoiceOrb/);
  assert.match(voicePickerSrc, /Search name, tone, accent/);
  assert.doesNotMatch(voicePickerSrc, /<select\b/);

  const layoutCss = readFileSync("components/explore/workflow-section-layout.module.css", "utf8");
  assert.match(layoutCss, /max-height:\s*100dvh;\s*min-height:\s*0;\s*overflow:\s*hidden;/);
  assert.match(layoutCss, /position:\s*relative;.*overscroll-behavior:\s*contain;/);

  const charDockSrc = readFileSync("components/characters/character-creator-dock.tsx", "utf8");
  assert.match(charDockSrc, /UGCPILOT_CHARACTER_PRESETS/);
  assert.match(charDockSrc, /data-ugcpilot-creator-strip/);
  assert.match(charDockSrc, /Vidmake creators/);
  assert.match(charDockSrc, /Vidmake creator photo/);
  assert.doesNotMatch(charDockSrc, /UGCPilot creator/);
  const charWorkspaceSrc = readFileSync("components/characters/character-workspace.tsx", "utf8");
  assert.match(charWorkspaceSrc, /label:\s*"Vidmake creator"/);
  assert.doesNotMatch(charWorkspaceSrc, /UGCPilot creator/);

  const previewSrc = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");
  assert.match(previewSrc, /const chosenDelivery = chosen\.deliveryStyle\?\.trim\(\) \?\? ""/);
  assert.match(previewSrc, /setAutoDeliveryStyle\(chosenDelivery\)/);
  assert.match(previewSrc, /const targetDelivery = target\.deliveryStyle\?\.trim\(\) \?\? ""/);
  assert.match(previewSrc, /setAutoDeliveryStyle\(targetDelivery\)/);
  assert.match(previewSrc, /clampedBlueprintVoiceSpeed/);

  const overlaysPanelSrc = readFileSync("components/explore/workflow-image-overlays-panel.tsx", "utf8");
  assert.match(overlaysPanelSrc, /Media pop-ups/);
  assert.match(overlaysPanelSrc, /video\/mp4,video\/quicktime,video\/webm/);
  assert.match(overlaysPanelSrc, /allowVideos/);
  assert.match(overlaysPanelSrc, /Saved media/);

  const genApiSrc = readFileSync("lib/ai-studio/video-generation-api.ts", "utf8");
  assert.match(genApiSrc, /const jobDeliveryStyle = variant\?\.deliveryStyle \|\| parsedAvatarConfig\.deliveryStyle/);
  assert.match(genApiSrc, /getStaticTalkingHeadFormat\(targetTalkingHeadRefId\)/);

  // Worker prompt builder uses DB referenceScenePrompt and brandTone for non-static IDs
  const userPrompt = buildTalkingHeadPersonalizerUserPrompt({
    referenceId: "th-unified-db-card",
    referenceScenePrompt: "Bright minimalist kitchen island with warm morning window light.",
    script: "This saved me five hours a week.",
    durationSeconds: 10,
    generateAudio: true,
    identityPhotoCount: 1,
    businessContext: {
      businessName: "FlowDesk",
      brandTone: "Calm, direct, founder-led",
    },
  });
  assert.match(userPrompt, /Bright minimalist kitchen island/);
  assert.match(userPrompt, /BRAND TONE: Calm, direct, founder-led/);

  const fallbackPrompt = buildTalkingHeadAutoStage2Prompt({
    referenceId: "th-unified-db-card",
    referenceScenePrompt: "Bright minimalist kitchen island with warm morning window light.",
    script: "This saved me five hours a week.",
    durationSeconds: 10,
    generateAudio: true,
    identityPhotoCount: 1,
  });
  assert.match(fallbackPrompt, /CAMERA & SCENE: Bright minimalist kitchen island/);

  // Worker ElevenLabs stability adapts cleanly with word boundaries & mixed-cue neutrality
  assert.equal(inferElevenLabsStabilityFromDeliveryStyle("Excited, urgent hot-take hook"), 0.38);
  assert.equal(inferElevenLabsStabilityFromDeliveryStyle("Calm, warm intimate storyteller"), 0.58);
  assert.equal(inferElevenLabsStabilityFromDeliveryStyle("Warm, expressive storytelling"), 0.48);
  assert.equal(inferElevenLabsStabilityFromDeliveryStyle("Not excited, keep it calm and steady"), 0.58);
  assert.equal(inferElevenLabsStabilityFromDeliveryStyle(""), 0.48);
});

test("short-hook cutMarkers, re-tagged Talk+Demo+CTA cards, and long-reference wordCeilings stay aligned with char caps", () => {
  // Short-hook full-mode card respects first Hook cutMarker span
  const shortFull = JSON.parse(
    talkingHeadBlueprintVersionsPayload({
      avatarMode: "full",
      count: 3,
      concept: "auto",
      referenceContext: {
        durationSeconds: 15.834,
        cutMarkers: [
          { label: "Hook", startSeconds: 0, endSeconds: 4.9 },
          { label: "Silent Demo", startSeconds: 4.9, endSeconds: 15.8 },
        ],
      },
      businessContext: { businessName: "StudyFlow", productSummary: "AI study app" },
    }),
  );
  assert.match(shortFull.wordTargets.hookScript, /^8-14 words$/);

  // Kept multi-part Talking Head cards now run cleanly as 2-part Talk + Voice Demo (Hook + Demo with CTA merged, 2 cutMarkers)
  for (const id of [
    "talking-tessam-bible",
    "talking-mug-story",
    "talking-room-explainer-full",
    "talking-emmgr4c3",
    "talking-studywithsawyer",
  ]) {
    const profile = getStaticTalkingHeadFormat(id);
    assert.ok(profile, `Missing profile for ${id}`);
    assert.equal(profile.workflowRecipe, "talking_head_demo", `${id} must run as 2-part talking_head_demo`);
    assert.equal(profile.silentDemo, undefined, `${id} must not be marked silentDemo`);
    assert.ok(profile.script?.hook?.trim() && profile.script?.demo?.trim(), `${id} needs hook+demo`);
    assert.equal(profile.script?.outro, undefined, `${id} should merge CTA into demo instead of a 3rd CTA clip`);
    assert.equal(profile.cutMarkers?.length, 2, `${id} needs 2-part Hook/Demo cutMarkers`);
    const combinedLen = `${profile.script.hook} ${profile.script.demo}`.length;
    assert.ok(combinedLen <= 1500, `${id} combined script (${combinedLen}) must stay <= 1,500 chars`);
  }

  // Spot-check verbatim audio & merged CTA fixes on kept cards
  const sawyer = getStaticTalkingHeadFormat("talking-studywithsawyer");
  assert.equal(sawyer?.cutMarkers?.[0]?.endSeconds, 14.3);
  assert.match(sawyer?.script?.hook ?? "", /there's a new button\./i);
  const mug = getStaticTalkingHeadFormat("talking-mug-story");
  assert.match(mug?.script?.demo ?? "", /take a ton of practice tests, 15 minutes a day/i);
  const emm = getStaticTalkingHeadFormat("talking-emmgr4c3");
  assert.equal(emm?.cutMarkers?.[1]?.endSeconds, 33.9);
  assert.match(emm?.script?.demo ?? "", /continue to get money back/i);
  const tessa = getStaticTalkingHeadFormat("talking-tessam-bible");
  assert.equal(tessa?.cutMarkers?.[1]?.endSeconds, 15.8);
  assert.match(tessa?.script?.demo ?? "", /Holy trust fall/i);
  assert.match(tessa?.script?.demo ?? "", /you have to try this/i);

  // Archived/hidden legacy long-form reference still respects word ceiling caps if invoked in historical recovery
  const katie = getStaticTalkingHeadFormat("talking-katiemeidt8");
  assert.ok(katie?.script);
  const katiePayload = JSON.parse(
    talkingHeadSectionsRemixPayload({
      avatarMode: "sandwich",
      hookScript: katie.script.hook,
      demoScript: katie.script.demo,
      outroScript: katie.script.outro,
      referenceContext: {
        durationSeconds: 65.5,
        cutMarkers: katie.cutMarkers,
        blueprint: katie.blueprint,
      },
      businessContext: { businessName: "StudyFlow", productSummary: "AI study app" },
    }),
  );
  const totalCeiling =
    katiePayload.wordCeilings.hookScript +
    katiePayload.wordCeilings.demoScript +
    katiePayload.wordCeilings.outroScript;
  assert.ok(totalCeiling <= 220, `Expected combined word ceiling <= 220, got ${totalCeiling}`);
  assert.ok(katiePayload.wordCeilings.hookScript <= 145);
  assert.ok(katiePayload.wordCeilings.demoScript <= 145);
});

test("media pop-up overlay contract preserves legacy image fingerprints and accepts video overlays", async () => {
  const { parseExploreImageOverlays } = await import("../worker/src/lib/explore-finishing-contract.ts");
  const imgId = "11111111-1111-4111-8111-111111111111";
  const vidId = "22222222-2222-4222-8222-222222222222";
  const parsed = parseExploreImageOverlays([
    {
      assetId: imgId,
      startMs: 500,
      endMs: 3500,
      placement: "top_center",
      widthFraction: 0.72,
    },
    {
      assetId: vidId,
      mediaKind: "video",
      startMs: 4000,
      endMs: 8000,
      placement: "fullscreen_cutaway",
      widthFraction: 1,
    },
  ]);
  assert.equal("mediaKind" in parsed[0], false, "Legacy image overlays omit mediaKind to keep fingerprints byte-identical");
  assert.equal(parsed[1].mediaKind, "video");
  assert.equal(parsed[1].placement, "fullscreen_cutaway");
  assert.throws(
    () =>
      parseExploreImageOverlays([
        {
          assetId: vidId,
          mediaKind: "audio",
          startMs: 0,
          endMs: 1000,
          placement: "center",
          widthFraction: 0.5,
        },
      ]),
    /image or video/i,
  );
});

test("Track 2 regressions: Cutout strict <=30s cap with voiceSpeed, demoDurationSeconds voiceSpeed validation, and StudlyAI dynamic 3-version hook sizing", () => {
  // 1. Strict <= 30.0s Cutout cap at voiceSpeed (no +2.5s overshoot past 30s!)
  const words84 = Array.from({ length: 84 }, (_, i) => `word${i}`).join(" ");
  // At 0.98x voiceSpeed, 84 words is ~30.6s (> 30.0s hard Cutout cap) -> MUST throw!
  assert.throws(
    () =>
      validateTalkingHeadSectionsOutput(
        { hookScript: words84, demoScript: "", outroScript: "" },
        {
          avatarMode: "cutout",
          needDemo: false,
          needOutro: false,
          targetDurationSeconds: 30,
          voiceSpeed: 0.98,
        },
      ),
    /exceeded the 30s (?:target length|cutout limit)/i,
  );
  // 88 words at 1.0x (~31.5s) previously passed with +2.5s grace -> MUST now throw!
  const words88 = Array.from({ length: 88 }, (_, i) => `term${i}`).join(" ");
  assert.throws(
    () =>
      validateTalkingHeadSectionsOutput(
        { hookScript: words88, demoScript: "", outroScript: "" },
        {
          avatarMode: "cutout",
          needDemo: false,
          needOutro: false,
          targetDurationSeconds: 30,
          voiceSpeed: 1.0,
        },
      ),
    /exceeded the 30s (?:target length|cutout limit)/i,
  );
  // 78 words at 0.98x (~28.5s <= 30.0s) passes cleanly
  const words78 = Array.from({ length: 78 }, (_, i) => `clip${i}`).join(" ");
  const okCutout = validateTalkingHeadSectionsOutput(
    { hookScript: words78, demoScript: "", outroScript: "" },
    {
      avatarMode: "cutout",
      needDemo: false,
      needOutro: false,
      targetDurationSeconds: 30,
      voiceSpeed: 0.98,
    },
  );
  assert.equal(okCutout.hookScript, words78);

  // Blueprint versions also enforce strict <= 30.0s Cutout cap at voiceSpeed
  assert.throws(
    () =>
      validateTalkingHeadBlueprintVersionsOutput(
        {
          versions: [
            {
              label: "Direct hook",
              angle: "Speed",
              hookScript: words84,
              demoScript: "",
              outroScript: "",
              deliveryStyle: "Crisp",
            },
          ],
        },
        {
          avatarMode: "cutout",
          count: 1,
          needDemo: false,
          needOutro: false,
          targetDurationSeconds: 30,
          voiceSpeed: 0.98,
        },
      ),
    /exceeded the 30s (?:target length|cutout limit)/i,
  );

  // 2. demoDurationSeconds validation respects voiceSpeed (e.g. 1.06x sandwich rows)
  // 33 words at 1.0x = ~11.8s; at 1.06x = ~11.1s (well inside 10s + 2.5s = 12.5s)
  const demo33Words = Array.from({ length: 33 }, (_, i) => `step${i}`).join(" ");
  const okDemo106 = validateTalkingHeadSectionsOutput(
    { hookScript: "Quick tip for finals.", demoScript: demo33Words, outroScript: "Try it today." },
    {
      avatarMode: "sandwich",
      needDemo: true,
      needOutro: true,
      demoDurationSeconds: 10,
      voiceSpeed: 1.06,
    },
  );
  assert.equal(okDemo106.demoScript, demo33Words);

  // 44 words at 1.06x = ~14.9s (> 10s + 2.5s) -> rejected
  const demo44Words = Array.from({ length: 44 }, (_, i) => `step${i}`).join(" ");
  assert.throws(
    () =>
      validateTalkingHeadSectionsOutput(
        { hookScript: "Quick tip for finals.", demoScript: demo44Words, outroScript: "Try it today." },
        {
          avatarMode: "sandwich",
          needDemo: true,
          needOutro: true,
          demoDurationSeconds: 10,
          voiceSpeed: 1.06,
        },
      ),
    /exceeded the 10s demo target/i,
  );

  // 3. StudlyAI 83-word setup hook scales dynamically in 3-version blueprint payload (not hardcoded 12-26 words)
  const studly83Hook = Array.from({ length: 83 }, (_, i) => `study${i}`).join(" ");
  const studlyPayload = JSON.parse(
    talkingHeadBlueprintVersionsPayload({
      avatarMode: "talk_demo",
      count: 3,
      concept: "auto",
      sourceSections: {
        hookScript: studly83Hook,
        demoScript: "Open the app, scan your notes, and generate practice quizzes instantly.",
      },
      businessContext: { businessName: "StudyFlow", productSummary: "AI study app" },
    }),
  );
  assert.notEqual(studlyPayload.wordTargets.hookScript, "12-26 words");
  const matchRange = studlyPayload.wordTargets.hookScript.match(/^(\d+)-(\d+) words$/);
  assert.ok(matchRange, `Expected numeric word range, got ${studlyPayload.wordTargets.hookScript}`);
  assert.ok(
    Number(matchRange[1]) >= 50 && Number(matchRange[2]) >= 85,
    `Expected scaled hook range around 83 words, got ${studlyPayload.wordTargets.hookScript}`,
  );

  // Short talk_demo hook still stays 12-26 words
  const shortTalkDemoPayload = JSON.parse(
    talkingHeadBlueprintVersionsPayload({
      avatarMode: "talk_demo",
      count: 3,
      concept: "auto",
      sourceSections: {
        hookScript: "Stop wasting hours making flashcards from your lecture slides every single night.",
        demoScript: "Upload the slides and practice immediately.",
      },
      businessContext: { businessName: "StudyFlow", productSummary: "AI study app" },
    }),
  );
  assert.equal(shortTalkDemoPayload.wordTargets.hookScript, "12-26 words");
});

test("Track 2 regressions: composer merged Cutout restore, 3-version Tighten, non-business Tighten/fitDemoOnly, and preview ref-switch/remove-clip/model coercion", () => {
  const composerSrc = readFileSync("components/explore/talking-head-auto-composer.tsx", "utf8");
  // Merged Cutout reference display hook & restore (Cutout always stays 1 continuous script box)
  assert.match(composerSrc, /const isCutoutMerged = activeAvatarMode === "cutout";/);
  assert.match(composerSrc, /const referenceDisplayHook = source/);
  assert.match(composerSrc, /normalizeScriptCompare\(script\) !== normalizeScriptCompare\(referenceDisplayHook\)/);
  assert.match(composerSrc, /onScriptChange\(referenceDisplayHook, \{ recommendDuration: true \}\)/);
  assert.match(composerSrc, /Restore original script/);

  // Non-business Tighten & fitDemoDuration (does not blindly require business profile just because a reference is attached)
  assert.doesNotMatch(composerSrc, /Boolean\(reference\) \|\| \(!tightenRequested && !fitDemoRequested\)/);
  assert.match(composerSrc, /const requiresBusinessContext =\s*\(!tightenRequested && !fitDemoRequested\)/);

  // 3-version Tighten fans out across all over-limit variants
  assert.match(composerSrc, /cutoutOverLimitVariantIndices/);
  assert.match(composerSrc, /Tighten all to \$\{targetDurationSeconds\}s/);
  assert.match(composerSrc, /Promise\.allSettled\(\s*indicesToTighten\.map/);

  // fitDemoOnly is stripped from wire payload (.strict() schema safe) and preserves Hook & CTA
  assert.match(composerSrc, /const \{ fitDemoOnly: _omit, \.\.\.rest \} = request/);
  assert.match(composerSrc, /if \(isFitDemoOnly\) \{[\s\S]*?onDemoScriptChange\?\.\(rawDemo\)/);
  assert.match(composerSrc, /Your hook and CTA were kept\./);

  const previewSrc = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");
  // Reference switch strips stale scriptLine from existing background media
  assert.match(previewSrc, /strippedBackgroundMedia =[\s\S]*?!sameRef && avatarBackgroundMedia\.some\(\(item\) => item\.scriptLine !== undefined\)/);
  assert.match(previewSrc, /const \{ scriptLine: _staleLine, \.\.\.rest \} = item/);

  // removeAvatarBackgroundItem cleans beatLines across ALL variants (preventing HTTP 400 in 3-version mode)
  assert.match(previewSrc, /const removedIdx = avatarBackgroundMedia\.findIndex\(\(item\) => item\.id === id\)/);
  assert.match(previewSrc, /item\.beatLines\s*\.filter\(\(_, lineIdx\) => lineIdx !== removedIdx\)\s*\.slice\(0, remaining\.length\)/);

  // effectiveGenerationSettings coerces stale model to heygen_avatar_6 for talk_demo / sandwich / cutout
  assert.match(previewSrc, /const formatRequiresHeyGen =\s*activeAvatarMode === "talk_demo" \|\|\s*activeAvatarMode === "sandwich" \|\|\s*activeAvatarMode === "cutout"/);
  assert.match(previewSrc, /useAvatar6Composer &&[\s\S]*?formatRequiresHeyGen[\s\S]*?model: "heygen_avatar_6"/);

  // Cutout demoBeatLines system prompts explicitly require covering BOTH hookScript and demoScript
  assert.match(TALKING_HEAD_SECTIONS_SYSTEM, /For avatarMode "cutout", demoBeatLines concatenated MUST cover the ENTIRE spoken script \(both hookScript and demoScript together in order/i);
  assert.match(TALKING_HEAD_BLUEPRINT_VERSIONS_SYSTEM, /For avatarMode "cutout", demoBeatLines concatenated MUST cover the ENTIRE spoken script \(both hookScript and demoScript together in order/i);

  // Duration-specific 502 error hint on Cutout/script over-limit rejections
  const apiSrc = readFileSync("lib/explore/talking-head-script-api.ts", "utf8");
  assert.match(apiSrc, /function formatRemixCatchErrorMessage\(/);
  assert.match(apiSrc, /The AI draft ran too long for your target duration\./);
});

test("Track 2 hardening: ReAPI card switch resets sticky heygen_avatar_6 and beat-line edits update script + variants atomically", () => {
  const previewSrc = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");
  // Switching to a ReAPI-capable reference card resets sticky heygen_avatar_6 from HeyGen-locked/From Scratch/silentDemo state
  assert.match(previewSrc, /const reapiAutoModels = \(\["seedance_2_5", "wan_3_0", "kling_4_0"\] as const\)\.filter/);
  assert.match(previewSrc, /const defaultReapiAutoModel = reapiAutoModels\[0\] \?\? \("heygen_avatar_6" as const\)/);
  assert.match(
    previewSrc,
    /const resetStickyAvatar6 =\s*generation\.settings\.model === "heygen_avatar_6" &&[\s\S]*?previousAvatarMode !== "full"[\s\S]*?!autoReference[\s\S]*?fromScratchMode[\s\S]*?Boolean\(reference\.silentDemo\)/,
  );
  assert.match(
    previewSrc,
    /isTalkingHeadAutoModel\(generation\.settings\.model\) && !resetStickyAvatar6\s*\?\s*generation\.settings\.model\s*:\s*defaultReapiAutoModel/,
  );

  // Atomic beat-line updater + functional setScriptVariants + patchSessionActiveVariant prevent stale-closure clobbering
  assert.match(previewSrc, /function updateAvatarBackgroundBeatLine\(id: string, value: string\)/);
  assert.match(previewSrc, /onBeatLineChange=\{updateAvatarBackgroundBeatLine\}/);
  assert.match(previewSrc, /const patchSessionActiveVariant = useCallback/);
  assert.match(previewSrc, /setScriptVariants\(\(previous\) => \{/);

  const composerSrc = readFileSync("components/explore/talking-head-auto-composer.tsx", "utf8");
  assert.match(composerSrc, /onBeatLineChange\?: \(id: string, value: string\) => void/);
  assert.match(composerSrc, /const handleBeatLineChange = \(id: string, value: string\) => \{\s*if \(onBeatLineChange\) \{\s*onBeatLineChange\(id, value\);\s*return;\s*\}/);
});
