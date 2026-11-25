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

  const smooth = getCutoutDemoPacingGuidance(24, 20);
  assert.equal(smooth.status, "smooth");
  assert.equal(smooth.speedFactor, 1.2);
  assert.match(smooth.message, /plays smoothly at 1\.2×/i);

  const fast = getCutoutDemoPacingGuidance(36, 20);
  assert.equal(fast.status, "fast");
  assert.equal(fast.speedFactor, 1.8);
  assert.match(fast.message, /plays fast at 1\.8×/i);

  const tooLong = getCutoutDemoPacingGuidance(68, 20);
  assert.equal(tooLong.status, "too_long");
  assert.equal(tooLong.maxCleanDemoSeconds, 40);
  assert.match(tooLong.message, /under 40s/i);
  assert.match(tooLong.message, /Start–End/i);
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
  assert.match(composerSrc, /data-cutout-clip-trim/);
  assert.match(composerSrc, /data-cutout-beat-line/);
  assert.match(composerSrc, /modeOption !== "cutout" \|\| activeAvatarMode === "cutout"/);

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
