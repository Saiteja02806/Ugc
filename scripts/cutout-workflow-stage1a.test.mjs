import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  CUTOUT_AVATAR_LAYOUTS,
  getCutoutAvatarLayoutLabel,
  getCutoutDemoPacingGuidance,
  getTalkingHeadAvatarValidationError,
  isCutoutAvatarLayout,
  isCutoutTargetDuration,
  TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS,
} from "../lib/explore/workflow-recipes.ts";
import {
  createWorkflowSession,
  parseWorkflowSession,
  serializeWorkflowSession,
  workflowSessionStorageKey,
} from "../lib/explore/workflow-session.ts";
import {
  createWorkflowDraft,
  listWorkflowDrafts,
  markWorkflowDraftScheduled,
  workflowDraftState,
} from "../lib/explore/workflow-draft-lifecycle.ts";
import {
  TalkingHeadBlueprintVersionsRequestSchema,
  TalkingHeadSectionsScriptRequestSchema,
} from "../lib/explore/talking-head-script-draft.ts";
import {
  getTalkingHeadSectionDurationWordTargets,
  talkingHeadBlueprintVersionsPayload,
  talkingHeadSectionsRemixPayload,
  validateTalkingHeadBlueprintVersionsOutput,
  validateTalkingHeadSectionsOutput,
} from "../lib/explore/talking-head-script-remix.ts";
import { getWorkflowGenerationDraftError } from "../lib/explore/workflow-generation-client.ts";
import { isFocusedVideoWorkflowRoute } from "../lib/navigation/workspace-route.ts";

function memoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

test("Cutout layouts include bottom_right_fixed first and pacing guidance classifies smooth / fast / too_long accurately", () => {
  assert.equal(CUTOUT_AVATAR_LAYOUTS[0], "bottom_right_fixed");
  assert.equal(isCutoutAvatarLayout("bottom_right_fixed"), true);
  assert.equal(getCutoutAvatarLayoutLabel("bottom_right_fixed"), "Bottom-right");
  assert.equal(isCutoutTargetDuration(15), true);
  assert.equal(isCutoutTargetDuration(20), true);
  assert.equal(isCutoutTargetDuration(30), true);
  assert.equal(isCutoutTargetDuration(45), false);
  assert.equal(TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS, 30);

  const smooth = getCutoutDemoPacingGuidance(18, 20);
  assert.equal(smooth.status, "smooth");
  assert.equal(smooth.speedFactor, 1);
  assert.match(smooth.message, /matches your ~20s voice cleanly/i);

  const longer = getCutoutDemoPacingGuidance(28, 20);
  assert.equal(longer.status, "too_long");
  assert.equal(longer.speedFactor, 1);
  assert.equal(longer.maxCleanDemoSeconds, 20);
  assert.match(longer.message, /Click Edit on the clip/i);
  assert.match(longer.message, /Start–End/i);
  assert.match(longer.message, /1\.25×–2×/i);

  const overCap = getCutoutDemoPacingGuidance(68, 20);
  assert.equal(overCap.status, "too_long");
  assert.equal(overCap.speedFactor, 1);
  assert.equal(overCap.maxCleanDemoSeconds, 20);
  assert.match(overCap.message, /Start–End/i);
});

test("Cutout workflow session and drafts stay isolated from Talking Head + Demo drafts", () => {
  const hookKey = workflowSessionStorageKey("user-1", "hook");
  const defaultKey = workflowSessionStorageKey("user-1");
  const cutoutKey = workflowSessionStorageKey("user-1", "cutout");
  assert.equal(hookKey, defaultKey);
  assert.notEqual(hookKey, cutoutKey);
  assert.ok(cutoutKey.endsWith(":cutout"));

  const base = createWorkflowSession("user-1");
  const parsed = parseWorkflowSession(
    {
      ...base,
      talkingHeadAvatarMode: "cutout",
      talkingHeadCutoutLayout: "bottom_right_fixed",
      talkingHeadCutoutOutline: false,
      talkingHeadTargetDuration: 20,
      talkingHeadBurnCaptions: true,
    },
    "user-1",
  );
  assert.equal(parsed.talkingHeadCutoutLayout, "bottom_right_fixed");
  assert.equal(parsed.talkingHeadCutoutOutline, false);
  assert.equal(parsed.talkingHeadTargetDuration, 20);
  assert.equal(parsed.talkingHeadBurnCaptions, true);
  assert.equal(parseWorkflowSession(JSON.parse(serializeWorkflowSession(parsed)), "user-1").talkingHeadTargetDuration, 20);
  // 10s explicit preset and omitted (Auto) both persist cleanly
  const parsed10 = parseWorkflowSession({ ...base, talkingHeadTargetDuration: 10 }, "user-1");
  assert.equal(parsed10.talkingHeadTargetDuration, 10);
  const parsedAuto = parseWorkflowSession({ ...base }, "user-1");
  assert.equal(parsedAuto.talkingHeadTargetDuration, undefined);

  assert.throws(
    () => parseWorkflowSession({ ...base, talkingHeadTargetDuration: 45 }, "user-1"),
    /could not be verified/i,
  );

  const store = memoryStorage();
  const hookDraftId = "11111111-1111-4111-8111-111111111111";
  const cutoutDraftId = "22222222-2222-4222-8222-222222222222";
  createWorkflowDraft(store, "user-1", hookDraftId, { ...base, instructions: "Talking head draft" }, "hook");
  createWorkflowDraft(store, "user-1", cutoutDraftId, { ...base, instructions: "Cutout explainer draft", talkingHeadAvatarMode: "cutout" }, "cutout");

  const hookDrafts = listWorkflowDrafts(store, "user-1", "hook");
  const cutoutDrafts = listWorkflowDrafts(store, "user-1", "cutout");
  assert.deepEqual(hookDrafts.map((d) => d.id), [hookDraftId]);
  assert.deepEqual(cutoutDrafts.map((d) => d.id), [cutoutDraftId]);

  markWorkflowDraftScheduled(store, "user-1", cutoutDraftId, "cutout");
  assert.equal(workflowDraftState(store, "user-1", cutoutDraftId, "cutout"), "scheduled");
  assert.equal(workflowDraftState(store, "user-1", hookDraftId, "hook"), "editing");
});

test("Script remix schemas and validators support 15s / 20s / 30s compression and tighten mode cleanly", () => {
  const reqKey = "33333333-3333-4333-8333-333333333333";
  const sectionsParsed = TalkingHeadSectionsScriptRequestSchema.parse({
    requestKey: reqKey,
    mode: "sections",
    avatarMode: "cutout",
    hookScript: "This is a long 40-second viral cutout script that needs tightening.",
    targetDurationSeconds: 20,
    tighten: true,
    reviewed: true,
  });
  assert.equal(sectionsParsed.targetDurationSeconds, 20);
  assert.equal(sectionsParsed.tighten, true);

  const blueprintParsed = TalkingHeadBlueprintVersionsRequestSchema.parse({
    requestKey: reqKey,
    mode: "blueprint_versions",
    avatarMode: "cutout",
    count: 1,
    concept: "auto",
    targetDurationSeconds: 15,
  });
  assert.equal(blueprintParsed.targetDurationSeconds, 15);

  // 10s preset and Auto-resolved exact integer durations (e.g. 14s from uploaded demo) are accepted; out-of-range rejected
  assert.equal(
    TalkingHeadSectionsScriptRequestSchema.parse({
      requestKey: reqKey,
      mode: "sections",
      avatarMode: "cutout",
      hookScript: "Short punchy hook for a 10s cutout.",
      targetDurationSeconds: 10,
      reviewed: true,
    }).targetDurationSeconds,
    10,
  );
  assert.equal(
    TalkingHeadBlueprintVersionsRequestSchema.parse({
      requestKey: reqKey,
      mode: "blueprint_versions",
      avatarMode: "cutout",
      count: 1,
      concept: "auto",
      targetDurationSeconds: 14,
    }).targetDurationSeconds,
    14,
  );
  assert.throws(() =>
    TalkingHeadSectionsScriptRequestSchema.parse({
      requestKey: reqKey,
      mode: "sections",
      avatarMode: "cutout",
      hookScript: "Too short target.",
      targetDurationSeconds: 5,
      reviewed: true,
    }),
  );

  const budget10 = getTalkingHeadSectionDurationWordTargets({
    targetDurationSeconds: 10,
    avatarMode: "cutout",
    needDemo: false,
    needOutro: false,
  });
  assert.equal(budget10.maxTotalWords, 28);

  const budget20 = getTalkingHeadSectionDurationWordTargets({
    targetDurationSeconds: 20,
    avatarMode: "cutout",
    needDemo: true,
    needOutro: false,
  });
  assert.equal(budget20.maxTotalWords, 56);

  const payload20 = JSON.parse(
    talkingHeadSectionsRemixPayload({
      avatarMode: "cutout",
      hookScript: "Forty second source script...",
      businessContext: { businessName: "Sprout" },
      targetDurationSeconds: 20,
      tighten: true,
    }),
  );
  assert.equal(payload20.targetDurationSeconds, 20);
  assert.equal(payload20.tighten, true);
  assert.equal(payload20.wordCeilings.maxTotalWords, 56);

  const blueprintPayload15 = JSON.parse(
    talkingHeadBlueprintVersionsPayload({
      avatarMode: "cutout",
      count: 1,
      concept: "auto",
      businessContext: { businessName: "Sprout" },
      targetDurationSeconds: 15,
    }),
  );
  assert.equal(blueprintPayload15.targetDurationSeconds, 15);
  assert.equal(blueprintPayload15.wordTargets.maxTotalWords, 42);

  // Under-20s script passes
  const shortOut = validateTalkingHeadSectionsOutput(
    {
      hookScript: "Stop rewriting resumes for every single application.",
      demoScript: "Open Sprout, upload your resume once, toggle AI cover letters, and swipe right to apply automatically.",
      outroScript: "",
    },
    { needDemo: true, needOutro: false, targetDurationSeconds: 20 },
  );
  assert.ok(shortOut.hookScript.length > 0);

  // Over-20s output rejected when targetDurationSeconds = 20
  const sixtyWords = Array.from({ length: 65 }, (_, i) => `word${i}`).join(" ");
  assert.throws(
    () =>
      validateTalkingHeadSectionsOutput(
        { hookScript: sixtyWords, demoScript: "", outroScript: "" },
        { needDemo: false, needOutro: false, targetDurationSeconds: 20 },
      ),
    /exceeded the 20s target/i,
  );
  assert.throws(
    () =>
      validateTalkingHeadBlueprintVersionsOutput(
        {
          versions: [
            {
              label: "Hook",
              angle: "Fast angle",
              hookScript: sixtyWords,
              demoScript: "Extra words here.",
              outroScript: "",
            },
          ],
        },
        { count: 1, needDemo: true, needOutro: false, targetDurationSeconds: 20 },
      ),
    /exceeded the 20s target/i,
  );
});

test("Cutout draft validation enforces 30s cap, valid video trims, and beat script lines", () => {
  const long95Words = Array.from({ length: 95 }, (_, i) => `word${i}`).join(" ");
  const over30Err = getTalkingHeadAvatarValidationError({
    mode: "cutout",
    voiceId: "voice_123",
    hookScript: long95Words,
    backgroundMediaCount: 1,
    hasSceneReference: false,
    maxTotalSeconds: 30,
  });
  assert.match(over30Err ?? "", /within 30 seconds/i);

  const baseDraft = {
    kind: "hook",
    workflow: "talking_head",
    instructions: "Quick intro hook here.",
    settings: { model: "heygen_avatar_6", duration: 10, quantity: 1, resolution: "1080p", aspectRatio: "9:16" },
    creator: { name: "creator.png", url: "https://storage.googleapis.com/bucket/creator.png", assetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
    videoReference: null,
    audioReference: null,
    talkingHeadAvatar: {
      mode: "cutout",
      voiceId: "voice_123",
      hookScript: "Quick intro hook here.",
      cutoutLayout: "bottom_right_fixed",
      cutoutOutline: true,
      maxTotalSeconds: 30,
      burnCaptions: true,
      aspectRatio: "9:16",
      backgroundMedia: [
        {
          id: "bg-1",
          name: "demo.mp4",
          assetId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          url: "https://storage.googleapis.com/bucket/demo.mp4",
          kind: "video",
          durationSeconds: 15,
          trimStartSec: 0,
          trimEndSec: 5,
          scriptLine: "Quick intro hook here.",
        },
      ],
    },
  };
  assert.equal(getWorkflowGenerationDraftError(baseDraft), null);

  // Reject trim on image
  assert.match(
    getWorkflowGenerationDraftError({
      ...baseDraft,
      talkingHeadAvatar: {
        ...baseDraft.talkingHeadAvatar,
        backgroundMedia: [
          {
            id: "bg-img",
            name: "screen.png",
            assetId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            url: "https://storage.googleapis.com/bucket/screen.png",
            kind: "image",
            trimStartSec: 0,
            trimEndSec: 3,
          },
        ],
      },
    }) ?? "",
    /video clips only/i,
  );

  // Reject end > duration
  assert.match(
    getWorkflowGenerationDraftError({
      ...baseDraft,
      talkingHeadAvatar: {
        ...baseDraft.talkingHeadAvatar,
        backgroundMedia: [
          {
            ...baseDraft.talkingHeadAvatar.backgroundMedia[0],
            trimStartSec: 5,
            trimEndSec: 22,
          },
        ],
      },
    }) ?? "",
    /cannot exceed the uploaded demo duration/i,
  );
});

test("Route registration, preload, and UI contracts separate /explore/cutout from Talking Head + Demo", () => {
  assert.equal(isFocusedVideoWorkflowRoute("/explore/cutout"), true);
  const preloadSrc = readFileSync(new URL("../lib/explore/workflow-preload.ts", import.meta.url), "utf8");
  assert.match(preloadSrc, /case "\/explore\/cutout":/);

  const cutoutPage = readFileSync(new URL("../app/explore/cutout/page.tsx", import.meta.url), "utf8");
  assert.match(cutoutPage, /workflowVariant="cutout"/);

  const previewSrc = readFileSync(new URL("../components/explore/hook-workflow-preview.tsx", import.meta.url), "utf8");
  assert.match(previewSrc, /item\.workflowRecipe === "cutout_avatar"/);
  assert.match(previewSrc, /item\.workflowRecipe !== "cutout_avatar"/);
  assert.match(previewSrc, /talkingHeadCutoutLayout \?\? "bottom_right_fixed"/);
  assert.match(previewSrc, /talkingHeadBurnCaptions \?\? true/);
  assert.match(previewSrc, /talkingHeadBurnCaptions \?\? false/);
  assert.match(previewSrc, /scope: isCutoutWorkflow \? "cutout" : "hook"/);

  const composerSrc = readFileSync(new URL("../components/explore/talking-head-auto-composer.tsx", import.meta.url), "utf8");
  assert.match(composerSrc, /data-cutout-target-duration/);
  assert.match(composerSrc, /data-cutout-tighten-script/);
  assert.match(composerSrc, /data-cutout-layout-picker/);
  assert.match(composerSrc, /Bottom-right \(default\)/);
  assert.match(composerSrc, /cutoutNeedsSplitTabs/);
  assert.match(composerSrc, /data-cutout-outline-toggle/);
  assert.match(composerSrc, /data-cutout-captions-toggle/);
  assert.match(composerSrc, /data-cutout-sync-lines-toggle/);
  assert.match(composerSrc, /data-demo-clip-edit-toggle/);
  assert.match(composerSrc, /data-cutout-clip-trim/);
  assert.match(composerSrc, /data-demo-clip-speed/);
  assert.match(composerSrc, /data-talking-head-demo-audio-toggle/);
  assert.doesNotMatch(composerSrc, /auto-speed up to 2×/i);
  assert.doesNotMatch(composerSrc, /× sync/);
  assert.match(composerSrc, /data-cutout-beat-line/);
  assert.match(composerSrc, /const canToggleSyncLines = false;/);
  assert.match(composerSrc, /const syncLinesToDemo = canToggleSyncLines && syncLinesToDemoState;/);
  assert.match(composerSrc, /const cutoutNeedsSplitTabs = false;/);
  assert.match(composerSrc, /data-cutout-silent-ai-write/);
  assert.match(composerSrc, /data-cutout-add-overlay-beat/);
  assert.match(composerSrc, /data-silent-reaction-audio-hint/);
  assert.match(composerSrc, /\(demoOnlyBeatSync \|\| isSilentReactionCutout\)/);
  assert.match(composerSrc, /\(modeOption !== "cutout" && modeOption !== "sandwich"\) \|\|/);

  const workerJobSrc = readFileSync(new URL("../worker/src/lib/talking-head-avatar-job.ts", import.meta.url), "utf8");
  assert.match(
    workerJobSrc,
    /(?:resolveCutoutSplitSec\(|avatar\.cutoutLayout === "center_to_bottom_left"[\s\S]*?cutoutSplitSec = Math\.min)/,
  );
});

test("WorkflowSession persists durable talkingHeadBackgroundMedia (https + /api/media, trims, scriptLine) and rejects blob/invalid entries", () => {
  const ownerId = "user-cutout-bg-1";
  const assetUuidA = "11111111-1111-4111-8111-111111111111";
  const assetUuidB = "22222222-2222-4222-8222-222222222222";
  const base = createWorkflowSession(ownerId);
  const saved = {
    ...base,
    talkingHeadAvatarMode: "cutout",
    talkingHeadBackgroundMedia: [
      {
        id: "slice-1",
        assetId: assetUuidA,
        url: "https://storage.googleapis.com/bucket/demo.mp4",
        kind: "video",
        name: "App walkthrough.mp4",
        durationSeconds: 18.5,
        trimStartSec: 0,
        trimEndSec: 6.5,
        scriptLine: "First open the scanner.",
      },
      {
        id: "slice-2",
        assetId: assetUuidA,
        url: `/api/media/${assetUuidA}/content?v=1`,
        kind: "video",
        name: "App walkthrough.mp4",
        durationSeconds: 18.5,
        trimStartSec: 6.5,
        trimEndSec: 14,
        scriptLine: "Then tap instant export.",
      },
      {
        id: "img-1",
        assetId: assetUuidB,
        url: "https://storage.googleapis.com/bucket/screen.png",
        kind: "image",
        name: "Results screen.png",
        scriptLine: "And here is the final output.",
      },
    ],
  };

  const serialized = serializeWorkflowSession(saved);
  const parsed = parseWorkflowSession(JSON.parse(serialized), ownerId);
  assert.equal(parsed.talkingHeadBackgroundMedia?.length, 3);
  assert.deepEqual(parsed.talkingHeadBackgroundMedia?.[0], saved.talkingHeadBackgroundMedia[0]);
  assert.deepEqual(parsed.talkingHeadBackgroundMedia?.[1], saved.talkingHeadBackgroundMedia[1]);
  assert.deepEqual(parsed.talkingHeadBackgroundMedia?.[2], saved.talkingHeadBackgroundMedia[2]);

  // Ephemeral blob: URLs must be rejected by parseWorkflowSession
  assert.throws(() =>
    parseWorkflowSession(
      {
        ...base,
        talkingHeadBackgroundMedia: [
          {
            assetId: assetUuidA,
            url: "blob:https://getugcpilot.com/local-temp-clip",
            kind: "video",
            name: "local.mp4",
          },
        ],
      },
      ownerId,
    ),
  );

  // Trim fields on images must be rejected
  assert.throws(() =>
    parseWorkflowSession(
      {
        ...base,
        talkingHeadBackgroundMedia: [
          {
            assetId: assetUuidB,
            url: "https://storage.googleapis.com/bucket/screen.png",
            kind: "image",
            name: "screen.png",
            trimStartSec: 0,
            trimEndSec: 3,
          },
        ],
      },
      ownerId,
    ),
  );

  // trimEndSec <= trimStartSec must be rejected
  assert.throws(() =>
    parseWorkflowSession(
      {
        ...base,
        talkingHeadBackgroundMedia: [
          {
            assetId: assetUuidA,
            url: "https://storage.googleapis.com/bucket/demo.mp4",
            kind: "video",
            name: "demo.mp4",
            trimStartSec: 8,
            trimEndSec: 5,
          },
        ],
      },
      ownerId,
    ),
  );

  // HookWorkflowPreview hydrates from recovery.session.talkingHeadBackgroundMedia and keeps local-file dirty guard
  const previewSrc = readFileSync(new URL("../components/explore/hook-workflow-preview.tsx", import.meta.url), "utf8");
  assert.match(previewSrc, /recovery\.session\.talkingHeadBackgroundMedia \?\? \[\]/);
  assert.match(previewSrc, /applySessionBackgroundMedia/);
  assert.match(previewSrc, /avatarBackgroundMedia\.some\(\(item\) => !item\.assetId\)/);
});

test("Single-clip Edit tab on Cutout & stitched Talking Head hides redundant Demo upload, warns on double captions, and uses Edit schedule copy", () => {
  const previewSrc = readFileSync(new URL("../components/explore/hook-workflow-preview.tsx", import.meta.url), "utf8");
  assert.match(previewSrc, /const singleClipMode = isCutoutWorkflow \|\| activeAssetIncludesDemo/);
  assert.match(previewSrc, /const editTabLabel = singleClipMode \? "Edit" : "Demo"/);
  assert.match(previewSrc, /const singleClipLabel = isCutoutWorkflow \? "Cutout video" : "Your video"/);
  assert.match(previewSrc, /singleClipMode=\{singleClipMode\} alreadyHasBurnedCaptions=\{alreadyHasBurnedCaptions\}/);
  assert.match(previewSrc, /singleClipMode=\{singleClipMode\} singleClipLabel=\{singleClipLabel\}/);
  assert.match(previewSrc, /editTabLabel=\{editTabLabel\}/);
  assert.match(previewSrc, /clipTitle=\{isCutoutWorkflow \? "Cutout video" : activeAssetIncludesDemo \? "Your video" : "Hook video"\}/);

  const compPanelSrc = readFileSync(new URL("../components/explore/workflow-composition-panel.tsx", import.meta.url), "utf8");
  assert.match(compPanelSrc, /singleClipMode = false/);
  assert.match(compPanelSrc, /alreadyHasBurnedCaptions = false/);
  assert.match(compPanelSrc, /const hideDemoUpload = singleClipMode && !demo\.asset/);
  assert.match(compPanelSrc, /data-burned-captions-warning/);
  assert.match(compPanelSrc, /This video already has captions burned in from Create — turning Subtitles on will add a second caption layer\./);

  const editWsSrc = readFileSync(new URL("../components/explore/workflow-edit-workspace.tsx", import.meta.url), "utf8");
  assert.match(editWsSrc, /singleClipMode = false/);
  assert.match(editWsSrc, /const singleClip = Boolean\(singleClipMode && !hasDemo\)/);
  assert.match(editWsSrc, /data-single-clip=\{singleClip \|\| undefined\}/);
  assert.match(editWsSrc, /editTabLabel\?: string/);
  assert.match(editWsSrc, /Choose Schedule video in \$\{resolvedEditTabLabel\} to prepare your/);

  const clipEditingSrc = readFileSync(new URL("../components/explore/talking-head-clip-editing.tsx", import.meta.url), "utf8");
  assert.match(clipEditingSrc, /clipTitle = "Hook video"/);
  assert.match(clipEditingSrc, /videoLabel=\{clipTitle\}/);
});

test("Track 2 hardening: model switch prefers 720p over 480p and Cutout preview uses activeAvatarMode + effectiveGenerationSettings.aspectRatio", async () => {
  const { normalizeWorkflowGenerationSettings } = await import("../lib/explore/workflow-generation-settings.ts");
  // Switching from HeyGen Avatar 6 (1080p) to Seedance 2.5 (supports 480p, 720p) prefers 720p instead of dropping to 480p
  const switched = normalizeWorkflowGenerationSettings(
    { model: "seedance_2_5", resolution: "1080p", duration: 5, aspectRatio: "9:16" },
    true,
    true,
  );
  assert.equal(switched.model, "seedance_2_5");
  assert.equal(switched.resolution, "720p");

  // Explicit 480p on Seedance 2.5 stays 480p, and HeyGen Avatar 6 stays 1080p
  assert.equal(
    normalizeWorkflowGenerationSettings({ model: "seedance_2_5", resolution: "480p" }, true, true).resolution,
    "480p",
  );
  assert.equal(
    normalizeWorkflowGenerationSettings({ model: "heygen_avatar_6", resolution: "720p" }, true, true).resolution,
    "1080p",
  );

  // HookWorkflowPreview uses activeAvatarMode consistently and derives outputAspect from effectiveGenerationSettings
  const previewSrc = readFileSync(new URL("../components/explore/hook-workflow-preview.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(previewSrc, /getTalkingHeadAvatarMaxBackgroundItems\(avatarMode\)/);
  assert.match(previewSrc, /getTalkingHeadAvatarMaxBackgroundItems\(activeAvatarMode\)/);
  assert.match(
    previewSrc,
    /backgroundMedia:\s*activeAvatarMode === "full"\s*\?\s*\[\]\s*:\s*submittedAvatarBackgroundMedia/,
  );
  assert.match(previewSrc, /effectiveGenerationSettings\.aspectRatio === "16:9" \? 16 \/ 9 : 9 \/ 16/);
});

test("Track B: silent_reaction session persistence, extended blueprint parsing, pairedAudio hydration, and client billing", async () => {
  const { parseLibraryViralBlueprint } = await import("../lib/explore/library-excel-contract.ts");
  const { mergeUnifiedTalkingHeadReferences } = await import("../lib/explore/unified-references-db.ts");
  const { getWorkflowGenerationBilledDuration } = await import("../lib/explore/workflow-generation-client.ts");

  // 1. WorkflowSession persists all 6 optional silent-reaction fields while preserving legacy sessions
  const base = createWorkflowSession("user-silent-1");
  const legacyParsed = parseWorkflowSession(base, "user-silent-1");
  assert.equal(legacyParsed.talkingHeadCutoutStyle, undefined);
  assert.equal(legacyParsed.talkingHeadTextOverlayBeats, undefined);

  const silentSession = {
    ...base,
    talkingHeadAvatarMode: "cutout",
    talkingHeadCutoutStyle: "silent_reaction",
    talkingHeadReactionMotionPrompt: "Wide-eyed surprise looking up at the app demo.",
    talkingHeadReactionDurationSeconds: 2.5,
    talkingHeadCutoutEndsAtSplit: true,
    talkingHeadUsePairedAudio: true,
    talkingHeadTextOverlayBeats: [
      { startSec: 0, endSec: 2.5, text: "Wait until you see this", position: "top" },
      { startSec: 2.5, endSec: 6.0, text: "Ships in 10 seconds", position: "bottom" },
    ],
  };
  const roundTripped = parseWorkflowSession(JSON.parse(serializeWorkflowSession(silentSession)), "user-silent-1");
  assert.equal(roundTripped.talkingHeadCutoutStyle, "silent_reaction");
  assert.equal(roundTripped.talkingHeadReactionMotionPrompt, silentSession.talkingHeadReactionMotionPrompt);
  assert.equal(roundTripped.talkingHeadReactionDurationSeconds, 2.5);
  assert.equal(roundTripped.talkingHeadCutoutEndsAtSplit, true);
  assert.equal(roundTripped.talkingHeadUsePairedAudio, true);
  assert.deepEqual(roundTripped.talkingHeadTextOverlayBeats, silentSession.talkingHeadTextOverlayBeats);

  // Reject out-of-range duration, invalid style, oversized beats
  assert.throws(() => parseWorkflowSession({ ...base, talkingHeadCutoutStyle: "invalid" }, "user-silent-1"));
  assert.throws(() => parseWorkflowSession({ ...base, talkingHeadReactionDurationSeconds: 0.5 }, "user-silent-1"));
  assert.throws(() => parseWorkflowSession({ ...base, talkingHeadReactionDurationSeconds: 7 }, "user-silent-1"));
  assert.throws(() =>
    parseWorkflowSession(
      { ...base, talkingHeadTextOverlayBeats: [{ startSec: 4, endSec: 2, text: "Bad" }] },
      "user-silent-1",
    ),
  );

  // 2. parseLibraryViralBlueprint + mergeUnifiedTalkingHeadReferences parse all 10 new blueprint fields + pairedAudio
  const parsedBp = parseLibraryViralBlueprint({
    cutoutStyle: "silent_reaction",
    cutoutOutlineDefault: false,
    cutoutGestureCue: "Point upward\u0007 at screen",
    reactionMotionPrompt: "Slow amazed reaction",
    reactionDurationSeconds: 2.456,
    cutoutEndsAtSplit: true,
    overlayHook: "POV: you found the cheat code",
    textOverlayBeats: [
      { startSec: 0, endSec: 2.5, text: "Step 1", position: "top" },
      { startSec: 5, endSec: 2, text: "Invalid skipped" },
    ],
    clarityFrameSeconds: 1.7523,
    hookCaptionStyle: "snapchat-classic",
  });
  assert.deepEqual(parsedBp, {
    cutoutStyle: "silent_reaction",
    cutoutOutlineDefault: false,
    cutoutGestureCue: "Point upward at screen",
    reactionMotionPrompt: "Slow amazed reaction",
    reactionDurationSeconds: 2.46,
    cutoutEndsAtSplit: true,
    overlayHook: "POV: you found the cheat code",
    textOverlayBeats: [{ startSec: 0, endSec: 2.5, text: "Step 1", position: "top" }],
    clarityFrameSeconds: 1.752,
    hookCaptionStyle: "snapchat-classic",
  });

  const hydrated = mergeUnifiedTalkingHeadReferences([], [
    {
      id: "th-silent-db-card",
      format: "talking_head",
      workflow_recipe: "cutout_avatar",
      status: "published",
      product_fit: "mobile_app",
      sub_library: "productivity",
      title: "Silent Reaction Cutout",
      video_url: "https://storage.googleapis.com/bucket/silent.mp4",
      preview_video_url: "https://storage.googleapis.com/bucket/silent.mp4",
      hook_preview_video_url: null,
      poster_url: "https://storage.googleapis.com/bucket/silent.jpg",
      audio_url: "https://storage.googleapis.com/bucket/silent-audio.mp3",
      audio_sha256: "a".repeat(64),
      audio_duration_seconds: 11.2,
      audio_title: "Trending Beat",
      source_sha256: "b".repeat(64),
      source_url: null,
      source_platform: "tiktok",
      view_count: 500000,
      duration_seconds: 11.2,
      aspect_ratio: "9:16",
      cut_markers_json: [{ label: "cut_1", startSeconds: 2.4, endSeconds: 11.2 }],
      script_json: { blueprint: parsedBp },
      scene_prompt: "Close reaction bust",
      slides_json: null,
      verified: true,
      upload_batch_sequence: 5,
    },
  ]);
  assert.equal(hydrated.length, 1);
  assert.deepEqual(hydrated[0].pairedAudio, {
    title: "Trending Beat",
    url: "https://storage.googleapis.com/bucket/silent-audio.mp3",
    durationSeconds: 11.2,
  });
  assert.equal(hydrated[0].script?.blueprint?.cutoutStyle, "silent_reaction");
  assert.equal(hydrated[0].script?.blueprint?.cutoutEndsAtSplit, true);
  assert.equal(hydrated[0].script?.blueprint?.overlayHook, "POV: you found the cheat code");

  // 3. workflow-generation-client billing & validation for silent_reaction Cutout
  const silentDraft = {
    kind: "hook",
    workflow: "talking_head",
    instructions: "",
    settings: { model: "heygen_avatar_6", duration: 10, quantity: 1, resolution: "1080p", aspectRatio: "9:16" },
    creator: { name: "creator.png", url: "https://storage.googleapis.com/bucket/creator.png", assetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
    videoReference: null,
    audioReference: null,
    talkingHeadAvatar: {
      mode: "cutout",
      cutoutStyle: "silent_reaction",
      reactionModel: "seedance_2_5",
      reactionDurationSeconds: 2.4,
      reactionMotionPrompt: "Subtle surprised nod and glance upward.",
      voiceId: "",
      hookScript: "",
      cutoutLayout: "center_to_bottom_left",
      cutoutEndsAtSplit: true,
      burnCaptions: false,
      aspectRatio: "9:16",
      backgroundMedia: [
        {
          id: "bg-1",
          name: "demo.mp4",
          assetId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          url: "https://storage.googleapis.com/bucket/demo.mp4",
          kind: "video",
          durationSeconds: 12,
        },
      ],
    },
  };
  assert.equal(getWorkflowGenerationDraftError(silentDraft), null);
  // Seedance min duration is 4s so 2.4s reaction bills 4s; WAN bills 3s
  assert.equal(getWorkflowGenerationBilledDuration(silentDraft), 4);
  assert.equal(
    getWorkflowGenerationBilledDuration({
      ...silentDraft,
      talkingHeadAvatar: { ...silentDraft.talkingHeadAvatar, reactionModel: "wan_3_0" },
    }),
    3,
  );

  // 4. firstHookMarkerDuration fallback handles DB cut_1 / Demo markers (startSeconds <= 6)
  const cut1Payload = JSON.parse(
    talkingHeadSectionsRemixPayload({
      avatarMode: "full",
      hookScript: "Short opening hook.",
      businessContext: { businessName: "Vidmake" },
      referenceContext: {
        durationSeconds: 24.4,
        cutMarkers: [{ label: "cut_1", startSeconds: 3.7, endSeconds: 21.4 }],
      },
    }),
  );
  assert.equal(cut1Payload.wordCeilings.hookScript, 10);
});

test("Cutout simplification: Silent Reaction badge, AI Remix beats schema/emoji strip, and voiceSpeed-aware Tighten budget", async () => {
  const { getTalkingHeadReferenceFormatBadge } = await import("../lib/explore/workflow-recipes.ts");
  const {
    stripUnsupportedAssEmojis,
    silentReactionBeatsRemixPayload,
    validateSilentReactionBeatsOutput,
  } = await import("../lib/explore/talking-head-script-remix.ts");
  const { SilentReactionBeatsRequestSchema } = await import("../lib/explore/talking-head-script-draft.ts");

  assert.equal(getTalkingHeadReferenceFormatBadge("cutout_avatar", undefined, "silent_reaction"), "Silent Reaction");
  assert.equal(getTalkingHeadReferenceFormatBadge("cutout_avatar", undefined, "talking"), "Cutout");
  assert.equal(getTalkingHeadReferenceFormatBadge("cutout_avatar"), "Cutout");

  assert.equal(
    stripUnsupportedAssEmojis("I just found this for $12 😭 😳 😌"),
    "I just found this for $12",
  );

  const reqKey = "33333333-3333-4333-8333-333333333333";
  const parsedSilentReq = SilentReactionBeatsRequestSchema.parse({
    requestKey: reqKey,
    mode: "silent_reaction_beats",
    referenceId: "th-phia-web-saas-cutout",
    businessProfileVersion: 2,
    hookText: "Wait how did nobody tell me about this app",
    demoBeats: ["step one", "step two", "step three"],
    beatCount: 3,
  });
  assert.equal(parsedSilentReq.beatCount, 3);

  const payload = JSON.parse(
    silentReactionBeatsRemixPayload({
      hookText: "Old hook",
      demoBeats: ["Old 1", "Old 2", "Old 3"],
      beatCount: 3,
      demoNotes: "Shows instant AI scan",
      businessContext: { businessName: "SnapCal" },
    }),
  );
  assert.equal(payload.beatCount, 3);
  assert.equal(payload.demoNotes, "Shows instant AI scan");

  const validOut = validateSilentReactionBeatsOutput(
    {
      hookText: "Wait until you see this 😱",
      demoBeats: ["Scan your meal 🍕", "Instant macros ⚡", "Zero typing"],
    },
    3,
  );
  assert.equal(validOut.hookText, "Wait until you see this");
  assert.deepEqual(validOut.demoBeats, ["Scan your meal", "Instant macros", "Zero typing"]);

  assert.throws(
    () => validateSilentReactionBeatsOutput({ hookText: "Hook", demoBeats: ["Only one"] }, 3),
    /Expected 3 demo overlay/i,
  );

  // voiceSpeed override is accepted by TalkingHeadSectionsScriptRequestSchema and scales Tighten word budget cleanly
  const slowSectionsReq = TalkingHeadSectionsScriptRequestSchema.parse({
    requestKey: reqKey,
    mode: "sections",
    avatarMode: "cutout",
    hookScript: "Test script for slow pace.",
    targetDurationSeconds: 30,
    voiceSpeed: 0.9,
    tighten: true,
    reviewed: true,
  });
  assert.equal(slowSectionsReq.voiceSpeed, 0.9);
  const normalBudget = JSON.parse(
    talkingHeadSectionsRemixPayload({
      avatarMode: "cutout",
      hookScript: "Test script.",
      businessContext: { businessName: "SnapCal" },
      targetDurationSeconds: 30,
      voiceSpeed: 1.0,
      tighten: true,
    }),
  ).wordCeilings.maxTotalWords;
  const slowBudget = JSON.parse(
    talkingHeadSectionsRemixPayload({
      avatarMode: "cutout",
      hookScript: "Test script.",
      businessContext: { businessName: "SnapCal" },
      targetDurationSeconds: 30,
      voiceSpeed: 0.9,
      tighten: true,
    }),
  ).wordCeilings.maxTotalWords;
  assert.ok(slowBudget < normalBudget, `Expected 0.9x maxTotalWords (${slowBudget}) < 1.0x (${normalBudget})`);

  // Cutout sessions default initial model to magi_2 and allow 1-version & 3-version MAGI-2 Cutout with empty voiceId + cutoutOutline=false + Windows .mov empty MIME
  const hookWorkflowSource = readFileSync(new URL("../components/explore/hook-workflow-preview.tsx", import.meta.url), "utf8");
  assert.match(hookWorkflowSource, /isCutoutWorkflow\s*\?\s*"magi_2"\s*:\s*initialModel/);
  const fakeWindowsMov = new File([new Uint8Array(1024)], "screen-recording.mov", { type: "" });
  assert.equal(
    getWorkflowGenerationDraftError({
      kind: "hook",
      workflow: "talking_head",
      instructions: "Stop wasting hours on manual edits.",
      settings: { model: "magi_2", duration: 6, quantity: 3, resolution: "1080p", aspectRatio: "9:16" },
      creator: { name: "creator.png", url: "https://storage.googleapis.com/bucket/creator.png", assetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
      videoReference: null,
      audioReference: null,
      talkingHeadAvatar: {
        mode: "cutout",
        voiceId: "",
        hookScript: "Stop wasting hours on manual edits.",
        cutoutLayout: "bottom_right_fixed",
        cutoutOutline: false,
        maxTotalSeconds: 30,
        burnCaptions: true,
        aspectRatio: "9:16",
        backgroundMedia: [
          {
            id: "bg-1",
            name: "screen-recording.mov",
            file: fakeWindowsMov,
            url: "blob:https://app.test/mov-1",
            kind: "video",
            durationSeconds: 10,
          },
        ],
        variants: [
          { id: "v1", label: "V1", angle: "Speed", hookScript: "Version one script here." },
          { id: "v2", label: "V2", angle: "Proof", hookScript: "Version two script here." },
          { id: "v3", label: "V3", angle: "Story", hookScript: "Version three script here." },
        ],
      },
    }),
    null,
  );
  // Silent reaction draft with default magi_2 session model passes client validation
  assert.equal(
    getWorkflowGenerationDraftError({
      kind: "hook",
      workflow: "talking_head",
      instructions: "Wait for this",
      settings: { model: "magi_2", duration: 3, quantity: 1, resolution: "720p", aspectRatio: "9:16" },
      creator: { name: "creator.png", url: "https://storage.googleapis.com/bucket/creator.png", assetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
      videoReference: null,
      audioReference: null,
      talkingHeadAvatar: {
        mode: "cutout",
        cutoutStyle: "silent_reaction",
        reactionModel: "wan_3_0",
        reactionDurationSeconds: 3,
        voiceId: "",
        hookScript: "",
        cutoutLayout: "center_to_bottom_left",
        cutoutOutline: false,
        burnCaptions: false,
        aspectRatio: "9:16",
        backgroundMedia: [
          {
            id: "bg-1",
            name: "demo.mp4",
            assetId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            url: "https://storage.googleapis.com/bucket/demo.mp4",
            kind: "video",
            durationSeconds: 8,
          },
        ],
      },
    }),
    null,
  );
});
