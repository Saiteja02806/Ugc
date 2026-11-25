import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildExploreReferenceDbRow,
  validateLibraryExcelRows,
} from "../lib/explore/library-excel-contract.ts";
import { mergeUnifiedTalkingHeadReferences } from "../lib/explore/unified-references-db.ts";
import {
  TalkingHeadBlueprintVersionsRequestSchema,
  TalkingHeadSectionsScriptRequestSchema,
} from "../lib/explore/talking-head-script-draft.ts";
import {
  getTalkingHeadDemoDurationWordTarget,
  talkingHeadBlueprintVersionsPayload,
  talkingHeadSectionsRemixPayload,
  validateTalkingHeadBlueprintVersionsOutput,
  validateTalkingHeadSectionsOutput,
} from "../lib/explore/talking-head-script-remix.ts";
import {
  createWorkflowSession,
  parseWorkflowSession,
  serializeWorkflowSession,
} from "../lib/explore/workflow-session.ts";
import { resolveBackgroundBeatSlotDurations } from "../worker/dist/lib/talking-head-avatar-job.js";

test("Excel contract validates 6-part Viral Blueprint fields and hydrates them via unified-references-db", () => {
  const valid = validateLibraryExcelRows([
    {
      id: "th-blueprint-test",
      status: "published",
      format: "talking_head",
      workflow_recipe: "talking_head_sandwich",
      product_fit: "mobile_app",
      sub_library: "edtech",
      title: "Sandwich Blueprint Test",
      duration_seconds: 18.5,
      aspect_ratio: "9:16",
      verified: "TRUE",
      upload_batch_sequence: 3,
      cut_1_start_s: 3.1,
      cut_1_end_s: 14.4,
      hook_script: "Stop wasting hours studying the hard way.",
      demo_script: "Snap a photo of any problem and watch the exact step-by-step fix appear.",
      outro_script: "Grab it free before finals.",
      scene_prompt: "Close handheld bedroom desk shot in soft warm lamp light, casual hoodie, direct eye contact.",
      hook_formula: "Direct pain interrupt under 3s -> instant visual proof demo -> casual urgency close.",
      demo_coaching_tip: "Show your camera capture -> instant solved screen within the first 5s.",
      voice_speed: 1.06,
      delivery_style: "Urgent helpful peer tip with crisp nods",
      avoid_copying: "Do not copy competitor app name or fake grade guarantee.",
      local_video_path: "outputs/viral-library/videos/th-blueprint-test.mp4",
      local_poster_path: "outputs/viral-library/previews/th-blueprint-test/poster.jpg",
    },
  ]);

  assert.equal(valid.errors.length, 0, JSON.stringify(valid.errors));
  assert.equal(valid.rows.length, 1);
  const row = valid.rows[0];
  assert.equal(row.script?.blueprint?.hookFormula, "Direct pain interrupt under 3s -> instant visual proof demo -> casual urgency close.");
  assert.equal(row.script?.blueprint?.demoCoachingTip, "Show your camera capture -> instant solved screen within the first 5s.");
  assert.equal(row.script?.blueprint?.voiceSpeed, 1.06);
  assert.equal(row.script?.blueprint?.deliveryStyle, "Urgent helpful peer tip with crisp nods");
  assert.equal(row.script?.blueprint?.avoidCopying, "Do not copy competitor app name or fake grade guarantee.");

  const dbRow = buildExploreReferenceDbRow(row, {
    videoUrl: "https://storage.googleapis.com/bucket/v.mp4",
    posterUrl: "https://storage.googleapis.com/bucket/p.jpg",
  });
  const hydrated = mergeUnifiedTalkingHeadReferences([], [
    {
      ...dbRow,
      slides_json: null,
    },
  ]);
  assert.equal(hydrated.length, 1);
  assert.equal(hydrated[0].script?.blueprint?.voiceSpeed, 1.06);
  assert.equal(hydrated[0].script?.blueprint?.demoCoachingTip, "Show your camera capture -> instant solved screen within the first 5s.");
  assert.equal(hydrated[0].generationPrompt, row.scenePrompt);

  const invalid = validateLibraryExcelRows([
    {
      id: "th-bad-bp",
      status: "pending_review",
      format: "talking_head",
      workflow_recipe: "cutout_avatar",
      product_fit: "web_saas",
      title: "Bad BP",
      voice_speed: 2.4,
      cutout_layout: "floating_mars",
    },
  ]);
  assert.ok(invalid.errors.some((e) => e.column === "voice_speed"));
  assert.ok(invalid.errors.some((e) => e.column === "cutout_layout"));
});

test("Script schemas, payloads, and validators support 5-30s demo duration, demoNotes, demoBeats, demoBeatLines, and viral blueprint context", () => {
  const reqId = "11111111-1111-4111-8111-111111111111";

  assert.equal(
    TalkingHeadSectionsScriptRequestSchema.safeParse({
      requestKey: reqId,
      mode: "sections",
      avatarMode: "sandwich",
      hookScript: "Quick hook.",
      demoScript: "Short demo.",
      outroScript: "Try it now.",
      demoDurationSeconds: 30,
      demoNotes: "0-8s: import CSV, 8-20s: AI finds anomalies, 20-30s: one-click report",
      demoBeats: [
        { kind: "video", startSec: 0, endSec: 8, durationSec: 8, cue: "import CSV" },
        { kind: "video", startSec: 8, endSec: 20, durationSec: 12, cue: "AI finds anomalies" },
        { kind: "video", startSec: 20, endSec: 30, durationSec: 10, cue: "one-click report" },
      ],
      reviewed: true,
    }).success,
    true,
  );

  // Rejects demoDurationSeconds outside 5..30
  assert.equal(
    TalkingHeadSectionsScriptRequestSchema.safeParse({
      requestKey: reqId,
      mode: "sections",
      avatarMode: "talk_demo",
      hookScript: "Hook",
      demoDurationSeconds: 45,
      reviewed: true,
    }).success,
    false,
  );
  assert.equal(
    TalkingHeadBlueprintVersionsRequestSchema.safeParse({
      requestKey: reqId,
      mode: "blueprint_versions",
      avatarMode: "talk_demo",
      count: 1,
      concept: "auto",
      demoDurationSeconds: 4,
    }).success,
    false,
  );

  const shortTarget = getTalkingHeadDemoDurationWordTarget(5);
  const longTarget = getTalkingHeadDemoDurationWordTarget(30);
  assert.ok(shortTarget.maxWords <= 15);
  assert.ok(longTarget.maxWords >= 80);

  const payloadRaw = talkingHeadSectionsRemixPayload({
    avatarMode: "sandwich",
    hookScript: "Stop scrolling.",
    demoScript: "Old short demo.",
    outroScript: "Try it today.",
    demoDurationSeconds: 25,
    demoNotes: "0-10s upload receipt, 10-25s automatic tax categorization",
    demoBeats: [
      { kind: "video", startSec: 0, endSec: 10, durationSec: 10, cue: "upload receipt" },
      { kind: "video", startSec: 10, endSec: 25, durationSec: 15, cue: "automatic tax categorization" },
    ],
    referenceContext: {
      title: "Sandwich Ref",
      blueprint: {
        hookFormula: "Stop-scroll pain -> visual receipt demo -> casual close",
        avoidCopying: "Never copy fake refund numbers",
      },
    },
    businessContext: { businessName: "TaxSnap", productSummary: "Instant receipt sorting" },
  });
  const payload = JSON.parse(payloadRaw);
  assert.equal(payload.demoDurationSeconds, 25);
  assert.equal(payload.wordCeilings.demoScript, 70);
  assert.match(payload.demoNotes, /upload receipt/);
  assert.equal(payload.demoBeats.length, 2);
  assert.equal(payload.referenceContext.blueprint.avoidCopying, "Never copy fake refund numbers");

  const validatedSections = validateTalkingHeadSectionsOutput(
    {
      hookScript: "Still sorting receipts by hand?",
      demoScript: "First drop any receipt photo right into TaxSnap. Next watch every expense sort itself into clean tax categories automatically.",
      outroScript: "Link is in bio.",
      demoBeatLines: [
        "First drop any receipt photo right into TaxSnap.",
        "Next watch every expense sort itself into clean tax categories automatically.",
      ],
    },
    { needDemo: true, needOutro: true, demoDurationSeconds: 20, expectedBeatCount: 2 },
  );
  assert.equal(validatedSections.demoBeatLines?.length, 2);

  const bpPayload = JSON.parse(
    talkingHeadBlueprintVersionsPayload({
      avatarMode: "talk_demo",
      count: 1,
      concept: "auto",
      demoDurationSeconds: 30,
      demoNotes: "Full 30s walkthrough of dashboard filters and exports",
      businessContext: { businessName: "FlowDesk", productSummary: "Workflow CRM" },
    }),
  );
  assert.equal(bpPayload.demoDurationSeconds, 30);
  assert.equal(bpPayload.wordTargets.demoScript, longTarget.range);

  // Validates prolonged 30s demo without falsely tripping the old 1,500-char combined cap
  const longDemo = "Open FlowDesk and filter every open client ticket in one click so nothing slips through the cracks during your busiest launch week. ".repeat(11).trim().slice(0, 1400);
  const validatedBp = validateTalkingHeadBlueprintVersionsOutput(
    {
      versions: [
        {
          label: "Full Walkthrough",
          angle: "Deep workflow reveal",
          hookScript: "Here is how we cut client support time in half without hiring anyone.",
          demoScript: longDemo.slice(0, 420),
          outroScript: "",
          deliveryStyle: "Calm insider walkthrough",
          demoBeatLines: ["Open FlowDesk and filter every open client ticket."],
        },
      ],
    },
    { count: 1, needDemo: true, needOutro: false, demoDurationSeconds: 30, expectedBeatCount: 1 },
  );
  assert.equal(validatedBp.versions[0].demoBeatLines?.length, 1);
});

test("Worker resolveBackgroundBeatSlotDurations locks Talk+Demo / Sandwich demo slices inside masterWindow with 0.000s drift", () => {
  const hook = "Stop wasting time.";
  const beat1 = "First upload your screenshot.";
  const beat2 = "Then watch the AI build the full ad.";
  const beat3 = "Finally hit schedule in one click.";
  const demo = `${beat1} ${beat2} ${beat3}`;
  const outro = "Try it now.";
  const fullScript = `${hook} ${demo} ${outro}`;

  // Build synthetic character-level alignment: 0.10s per char across the full master track
  const characters = [...fullScript];
  const starts = characters.map((_, i) => Math.round(i * 100) / 1000);
  const ends = characters.map((_, i) => Math.round((i + 1) * 100) / 1000);
  const totalDurationSec = ends[ends.length - 1];
  const demoStartCharOffset = hook.length + 1;
  const hookEndSec = ends[hook.length - 1];
  const demoEndSec = ends[demoStartCharOffset + demo.length - 1];
  const demoDurationSec = Math.round((demoEndSec - hookEndSec) * 1000) / 1000;

  const slots = resolveBackgroundBeatSlotDurations({
    segments: [{ scriptLine: beat1 }, { scriptLine: beat2 }, { scriptLine: beat3 }],
    fullScript: demo,
    alignment: {
      characters,
      character_start_times_seconds: starts,
      character_end_times_seconds: ends,
    },
    totalDurationSec: demoDurationSec,
    masterWindow: {
      masterCharOffset: demoStartCharOffset,
      masterScriptLength: fullScript.length,
      masterDurationSec: totalDurationSec,
      windowStartSec: hookEndSec,
    },
  });

  assert.ok(slots && slots.length === 3);
  const sum = Math.round(slots.reduce((a, b) => a + b, 0) * 1000) / 1000;
  assert.equal(sum, demoDurationSec, "Demo beat slots must sum exactly to demoDurationSec with 0.000s drift");
  // Beat 2 (36 chars) must be strictly longer than Beat 1 (29 chars)
  assert.ok(slots[1] > slots[0], `Expected beat 2 (${slots[1]}s) > beat 1 (${slots[0]}s)`);
});

test("WorkflowSession persists talkingHeadDemoDuration (5-30s) and talkingHeadDemoNotes safely", () => {
  const base = createWorkflowSession("user-1");
  const serialized = serializeWorkflowSession({
    ...base,
    talkingHeadDemoDuration: 30,
    talkingHeadDemoNotes: "0-5s show dashboard, 5-15s run automation, 15-30s show revenue chart",
  });
  const restored = parseWorkflowSession(JSON.parse(serialized), "user-1");
  assert.equal(restored.talkingHeadDemoDuration, 30);
  assert.equal(
    restored.talkingHeadDemoNotes,
    "0-5s show dashboard, 5-15s run automation, 15-30s show revenue chart",
  );

  assert.throws(() =>
    parseWorkflowSession(
      { ...JSON.parse(serialized), talkingHeadDemoDuration: 45 },
      "user-1",
    ),
  );
});

test("UI wiring exposes demo duration pills (up to 30s), compact demo tip, optional demo notes, Talk+Demo sync toggle, and blueprint defaults", () => {
  const composer = readFileSync("components/explore/talking-head-auto-composer.tsx", "utf8");
  const preview = readFileSync("components/explore/hook-workflow-preview.tsx", "utf8");

  assert.match(composer, /data-talking-head-demo-duration/);
  assert.match(composer, /data-talking-head-fit-demo-duration/);
  assert.match(composer, /data-demo-coaching-tip/);
  assert.match(composer, /data-demo-notes-input/);
  assert.match(composer, /canToggleSyncLines/);
  assert.match(composer, /demoOnlyBeatSync/);
  assert.match(composer, /buildDemoBeatsForAi/);
  assert.match(composer, /Expand demo to/);
  assert.match(composer, /Shorten demo to/);

  assert.match(preview, /refBlueprint\?\.deliveryStyle/);
  assert.match(preview, /refBlueprint\?\.recommendedCutoutLayout/);
  assert.match(preview, /autoReference\?\.script\?\.blueprint\?\.voiceSpeed/);
});
