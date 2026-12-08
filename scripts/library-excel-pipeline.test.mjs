import assert from "node:assert/strict";
import ffmpegPath from "ffmpeg-static";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  buildExploreReferenceDbRow,
  classifyAspectRatio,
  detectSourcePlatformFromUrl,
  inferTagsFromRelativePath,
  parseIngestLinksFile,
  parseViewCount,
  validateLibraryExcelRows,
} from "../lib/explore/library-excel-contract.ts";
import { buildLibraryReviewHtml } from "../lib/explore/library-review-html.ts";
import { runExcelIo } from "./lib/library-excel-runner.mjs";

const REPO_ROOT = process.cwd();
const INGEST_SCRIPT = path.resolve(REPO_ROOT, "scripts/ingest-viral-library.mjs");
const SYNC_SCRIPT = path.resolve(REPO_ROOT, "scripts/sync-viral-library.mjs");

function makeSyntheticMp4(outputPath, { width, height, color, durationSec = 1.6 }) {
  mkdirSync(path.dirname(outputPath), { recursive: true });
  execFileSync(
    ffmpegPath,
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `color=c=${color}:s=${width}x${height}:d=${durationSec}:r=24`,
      "-f",
      "lavfi",
      "-i",
      `anullsrc=r=44100:cl=mono:d=${durationSec}`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      outputPath,
    ],
    { stdio: "pipe", windowsHide: true },
  );
}

test("parseViewCount handles raw integers, commas, shorthand K/M/B, and rejects invalid text", () => {
  assert.equal(parseViewCount("2.4M"), 2_400_000);
  assert.equal(parseViewCount("850k"), 850_000);
  assert.equal(parseViewCount("1.1B"), 1_100_000_000);
  assert.equal(parseViewCount("1,250,400"), 1_250_400);
  assert.equal(parseViewCount(42000), 42_000);
  assert.equal(parseViewCount(""), null);
  assert.equal(parseViewCount("abc"), "invalid");
  assert.equal(parseViewCount(-5), "invalid");
});

test("detectSourcePlatformFromUrl and classifyAspectRatio classify real-world inputs", () => {
  assert.equal(detectSourcePlatformFromUrl("https://www.tiktok.com/@creator/video/123"), "tiktok");
  assert.equal(detectSourcePlatformFromUrl("https://www.instagram.com/reel/XYZ/"), "instagram");
  assert.equal(detectSourcePlatformFromUrl("https://youtu.be/abc123"), "youtube");
  assert.equal(detectSourcePlatformFromUrl("https://example.com/clip.mp4"), "manual");

  assert.equal(classifyAspectRatio(1080, 1920), "9:16");
  assert.equal(classifyAspectRatio(1920, 1080), "16:9");
  assert.equal(classifyAspectRatio(1080, 1350), "4:5");
  assert.equal(classifyAspectRatio(1080, 1080), "1:1");
});

test("inferTagsFromRelativePath maps folder hierarchy into format, recipe, fit, and niche", () => {
  assert.deepEqual(inferTagsFromRelativePath("cutout/mobile/fitness/clip01.mp4"), {
    format: "talking_head",
    workflowRecipe: "cutout_avatar",
    productFit: "mobile_app",
    subLibrary: "fitness",
  });
  assert.deepEqual(inferTagsFromRelativePath("sandwich/web/saas_demo.mp4"), {
    format: "talking_head",
    workflowRecipe: "talking_head_sandwich",
    productFit: "web_saas",
    subLibrary: undefined,
  });
  assert.deepEqual(inferTagsFromRelativePath("wall_text/universal/quote.mp4"), {
    format: "wall_text",
    workflowRecipe: "wall_text",
    productFit: "universal",
    subLibrary: undefined,
  });
});

test("parseIngestLinksFile supports CSV, JSON, and plain TXT link lists", () => {
  const csv = [
    'filename,source_url,views,title,recipe,fit',
    'clip1.mp4,https://www.tiktok.com/@a/video/1,2.4M,"Calorie Tracker, Viral",cutout_avatar,mobile_app',
    'clip2.mp4,https://www.instagram.com/reel/abc/,850K,SaaS Demo,talking_head_demo,web_saas',
  ].join("\n");
  const csvEntries = parseIngestLinksFile(csv, ".csv");
  assert.equal(csvEntries.length, 2);
  assert.equal(csvEntries[0].filename, "clip1.mp4");
  assert.equal(csvEntries[0].viewCount, 2_400_000);
  assert.equal(csvEntries[0].title, "Calorie Tracker, Viral");
  assert.equal(csvEntries[0].workflowRecipe, "cutout_avatar");
  assert.equal(csvEntries[1].productFit, "web_saas");

  const txt = [
    "# Comments ignored",
    "https://www.tiktok.com/@x/video/99",
    "https://www.instagram.com/reel/zz/",
  ].join("\n");
  const txtEntries = parseIngestLinksFile(txt, ".txt");
  assert.equal(txtEntries.length, 2);
  assert.equal(txtEntries[0].sourceUrl, "https://www.tiktok.com/@x/video/99");

  const jsonEntries = parseIngestLinksFile(
    JSON.stringify([{ file: "a.mp4", url: "https://youtu.be/123", views: "120K" }]),
    ".json",
  );
  assert.equal(jsonEntries[0].filename, "a.mp4");
  assert.equal(jsonEntries[0].viewCount, 120_000);
});

test("validateLibraryExcelRows enforces recipe-format match, cut markers, media presence, and 70/30 math", () => {
  const result = validateLibraryExcelRows([
    {
      __rowNumber: 2,
      id: "th-mobile-1",
      status: "published",
      format: "talking_head",
      workflow_recipe: "cutout_avatar",
      product_fit: "mobile_app",
      title: "Mobile Cutout Winner",
      source_url: "https://www.tiktok.com/@demo/video/1",
      view_count: "2.4M",
      duration_seconds: 18.5,
      aspect_ratio: "9:16",
      verified: "TRUE",
      upload_batch_sequence: 10,
      cut_1_start_s: 3.5,
      cut_1_end_s: 11.2,
      hook_script: "Stop tracking calories manually.",
      local_video_path: "outputs/viral-library/videos/th-mobile-1.mp4",
      local_poster_path: "outputs/viral-library/previews/th-mobile-1/poster.jpg",
    },
    {
      __rowNumber: 3,
      id: "th-web-1",
      status: "published",
      format: "talking_head",
      workflow_recipe: "talking_head_demo",
      product_fit: "web_saas",
      title: "SaaS Dashboard Demo",
      duration_seconds: 22,
      aspect_ratio: "16:9",
      verified: "TRUE",
      gcs_video_url: "https://storage.googleapis.com/bucket/video.mp4",
      gcs_poster_url: "https://storage.googleapis.com/bucket/poster.jpg",
    },
    {
      __rowNumber: 4,
      id: "bad-mismatch",
      status: "published",
      format: "hook",
      workflow_recipe: "cutout_avatar",
      product_fit: "mobile_app",
      title: "Mismatched Recipe",
      local_video_path: "a.mp4",
      local_poster_path: "a.jpg",
    },
    {
      __rowNumber: 5,
      id: "bad-cuts",
      status: "pending_review",
      format: "talking_head",
      workflow_recipe: "talking_head_sandwich",
      product_fit: "universal",
      title: "Bad Cut Timestamps",
      duration_seconds: 10,
      cut_1_start_s: 8,
      cut_1_end_s: 5,
    },
  ]);

  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0].message, /requires format 'talking_head'/);
  assert.match(result.errors[1].message, /must be greater than cut_1_start_s/);

  assert.equal(result.publishedRows.length, 2);
  assert.equal(result.coverage.mobileSharePercent, 50);
  assert.equal(result.coverage.webSharePercent, 50);
  assert.equal(result.coverage.recommendedMobileAdditionsFor7030, 2);

  const dbRow = buildExploreReferenceDbRow(result.publishedRows[0], {
    videoUrl: "https://storage.googleapis.com/bucket/th-mobile-1.mp4",
    posterUrl: "https://storage.googleapis.com/bucket/th-mobile-1.jpg",
  });
  assert.equal(dbRow.id, "th-mobile-1");
  assert.equal(dbRow.workflow_recipe, "cutout_avatar");
  assert.equal(dbRow.product_fit, "mobile_app");
  assert.equal(dbRow.view_count, 2_400_000);
  assert.equal(dbRow.source_platform, "tiktok");
  assert.deepEqual(dbRow.cut_markers_json, [
    { label: "cut_1", startSeconds: 3.5, endSeconds: 11.2 },
  ]);
  assert.deepEqual(dbRow.script_json, { hook: "Stop tracking calories manually." });
});

test("buildLibraryReviewHtml escapes unsafe strings and renders playable cards with 70/30 summary", () => {
  const html = buildLibraryReviewHtml({
    rawRows: [
      {
        __rowNumber: 2,
        id: "clip-xss",
        status: "published",
        format: "talking_head",
        workflow_recipe: "cutout_avatar",
        product_fit: "mobile_app",
        title: '<script>alert("xss")</script> Mobile App Hook',
        view_count: "1.2M",
        duration_seconds: 14.2,
        aspect_ratio: "9:16",
        local_video_path: "outputs/viral-library/videos/clip-xss.mp4",
        local_poster_path: "outputs/viral-library/previews/clip-xss/poster.jpg",
        local_contact_strip_path: "outputs/viral-library/previews/clip-xss/strip.jpg",
        cut_1_start_s: 3.5,
        cut_1_end_s: 11.2,
        hook_script: "Stop wasting hours <b>studying</b>.",
        demo_script: "Open the app and upload your syllabus.",
        outro_script: "Follow for more study tips.",
      },
    ],
    workbookDisplayPath: "outputs/viral-library/library-master.xlsx",
    reviewDirAbsolute: path.resolve(REPO_ROOT, "outputs/viral-library"),
    repoRootAbsolute: REPO_ROOT,
  });

  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;alert/);
  assert.match(html, /\.\/videos\/clip-xss\.mp4/);
  assert.match(html, /\.\/previews\/clip-xss\/strip\.jpg/);
  assert.match(html, /1\.2M views/);
  assert.match(html, /100% \/ target 70%/);
  assert.match(html, /Cut 1: <code>3\.5s → 11\.2s<\/code>/);
  assert.match(html, /Hook:<\/span> Stop wasting hours &lt;b&gt;studying&lt;\/b&gt;\./);
  assert.match(html, /Demo:<\/span> Open the app and upload your syllabus\./);
  assert.match(html, /Outro:<\/span> Follow for more study tips\./);
});

test("end-to-end local pipeline: ingest folder + links -> Excel dropdowns + strips + review.html -> founder edit -> dedupe re-ingest -> single clip -> dry-run sync", () => {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), "ugc-library-e2e-"));
  try {
    const inboxDir = path.join(tempRoot, "inbox");
    const libDir = path.join(tempRoot, "library");
    const workbookPath = path.join(libDir, "library-master.xlsx");
    const reviewHtmlPath = path.join(libDir, "review.html");

    const mobileClip = path.join(inboxDir, "cutout", "mobile", "fitness_tracker.mp4");
    const webClip = path.join(inboxDir, "talk_demo", "web", "crm_dashboard.mp4");
    const singleHookClip = path.join(tempRoot, "solo_action_hook.mp4");

    makeSyntheticMp4(mobileClip, { width: 360, height: 640, color: "0x2563eb" });
    makeSyntheticMp4(webClip, { width: 640, height: 360, color: "0x10b981" });
    makeSyntheticMp4(singleHookClip, { width: 360, height: 640, color: "0xf59e0b" });

    const linksCsv = path.join(tempRoot, "links.csv");
    writeFileSync(
      linksCsv,
      [
        "filename,source_url,views,title",
        "fitness_tracker.mp4,https://www.tiktok.com/@fitapp/video/111,2.4M,Fitness Cutout Hook",
        "crm_dashboard.mp4,https://www.youtube.com/watch?v=abc12345,420K,CRM Web Walkthrough",
      ].join("\n"),
      "utf8",
    );

    // 1. Ingest folder + links CSV
    const ingest1 = spawnSync(
      process.execPath,
      [
        "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
        "--experimental-strip-types",
        INGEST_SCRIPT,
        "--dir",
        inboxDir,
        "--links",
        linksCsv,
        "--workbook",
        workbookPath,
      ],
      { encoding: "utf8", cwd: REPO_ROOT, windowsHide: true },
    );
    assert.equal(ingest1.status, 0, `ingest1 failed:\n${ingest1.stdout}\n${ingest1.stderr}`);
    assert.ok(existsSync(workbookPath), "library-master.xlsx should exist");
    assert.ok(existsSync(reviewHtmlPath), "review.html should exist");

    // 2. Verify Excel rows, dropdown DataValidations, posters, and 4-frame contact strips
    const read1 = runExcelIo("read", workbookPath);
    assert.equal(read1.rows.length, 2);

    const fitnessRow = read1.rows.find((r) => r.title === "Fitness Cutout Hook");
    const crmRow = read1.rows.find((r) => r.title === "CRM Web Walkthrough");
    assert.ok(fitnessRow, "fitness row should exist");
    assert.ok(crmRow, "crm row should exist");

    assert.equal(fitnessRow.status, "pending_review");
    assert.equal(fitnessRow.format, "talking_head");
    assert.equal(fitnessRow.workflow_recipe, "cutout_avatar");
    assert.equal(fitnessRow.product_fit, "mobile_app");
    assert.equal(fitnessRow.aspect_ratio, "9:16");
    assert.equal(fitnessRow.source_platform, "tiktok");
    assert.equal(Number(fitnessRow.view_count), 2_400_000);
    assert.ok(existsSync(fitnessRow.local_poster_path), "poster.jpg should exist");
    assert.ok(statSync(fitnessRow.local_poster_path).size > 500);
    assert.ok(existsSync(fitnessRow.local_contact_strip_path), "strip.jpg should exist");
    assert.ok(statSync(fitnessRow.local_contact_strip_path).size > 1000);

    assert.equal(crmRow.workflow_recipe, "talking_head_demo");
    assert.equal(crmRow.product_fit, "web_saas");
    assert.equal(crmRow.aspect_ratio, "16:9");
    assert.equal(crmRow.source_platform, "youtube");

    // Verify openpyxl workbook actually contains Excel DataValidation dropdowns and Instructions sheet
    const inspectPy = spawnSync(
      "python",
      [
        "-c",
        `
import json, sys
from openpyxl import load_workbook
wb = load_workbook(sys.argv[1])
ws = wb["References"]
dvs = [dv.formula1 for dv in ws.data_validations.dataValidation]
print(json.dumps({"sheets": wb.sheetnames, "dvCount": len(dvs), "dvs": dvs}))
        `.trim(),
        workbookPath,
      ],
      { encoding: "utf8", windowsHide: true },
    );
    assert.equal(inspectPy.status, 0, inspectPy.stderr);
    const meta = JSON.parse(inspectPy.stdout);
    assert.deepEqual(meta.sheets, ["References", "Instructions"]);
    assert.equal(meta.dvCount, 8, "All 8 enum columns should have Excel DataValidation dropdowns");

    // 3. Simulate founder editing row in Excel (flip fitnessRow to published + add cut markers + custom note)
    const editPy = spawnSync(
      "python",
      [
        "-c",
        `
import sys
from openpyxl import load_workbook
wb = load_workbook(sys.argv[1])
ws = wb["References"]
headers = {ws.cell(1, c).value: c for c in range(1, ws.max_column + 1)}
for r in range(2, ws.max_row + 1):
    if ws.cell(r, headers["id"]).value == sys.argv[2]:
        ws.cell(r, headers["status"]).value = "published"
        ws.cell(r, headers["verified"]).value = "TRUE"
        ws.cell(r, headers["cut_1_start_s"]).value = 0.3
        ws.cell(r, headers["cut_1_end_s"]).value = 1.1
        ws.cell(r, headers["notes"]).value = "Founder approved winner"
wb.save(sys.argv[1])
        `.trim(),
        workbookPath,
        fitnessRow.id,
      ],
      { encoding: "utf8", windowsHide: true },
    );
    assert.equal(editPy.status, 0, editPy.stderr);

    // 4. Re-ingest same folder -> must skip both duplicates AND preserve founder edits!
    const ingest2 = spawnSync(
      process.execPath,
      [
        "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
        "--experimental-strip-types",
        INGEST_SCRIPT,
        "--dir",
        inboxDir,
        "--links",
        linksCsv,
        "--workbook",
        workbookPath,
      ],
      { encoding: "utf8", cwd: REPO_ROOT, windowsHide: true },
    );
    assert.equal(ingest2.status, 0, ingest2.stderr);
    assert.match(ingest2.stdout, /Added rows:\s+0/);
    assert.match(ingest2.stdout, /Skipped duplicates:\s+2/);

    const read2 = runExcelIo("read", workbookPath);
    const fitnessAfterReingest = read2.rows.find((r) => r.id === fitnessRow.id);
    assert.equal(fitnessAfterReingest.status, "published");
    assert.equal(fitnessAfterReingest.notes, "Founder approved winner");
    assert.equal(Number(fitnessAfterReingest.cut_1_start_s), 0.3);

    // 5. Ingest single video with CLI flags
    const ingestSingle = spawnSync(
      process.execPath,
      [
        "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
        "--experimental-strip-types",
        INGEST_SCRIPT,
        "--video",
        singleHookClip,
        "--url",
        "https://www.instagram.com/reel/solo99/",
        "--views",
        "1.5M",
        "--format",
        "hook",
        "--recipe",
        "hook_action",
        "--fit",
        "mobile_app",
        "--title",
        "Solo Action Hook",
        "--workbook",
        workbookPath,
      ],
      { encoding: "utf8", cwd: REPO_ROOT, windowsHide: true },
    );
    assert.equal(ingestSingle.status, 0, ingestSingle.stderr);
    const read3 = runExcelIo("read", workbookPath);
    assert.equal(read3.rows.length, 3);
    const soloRow = read3.rows.find((r) => r.title === "Solo Action Hook");
    assert.equal(soloRow.format, "hook");
    assert.equal(soloRow.workflow_recipe, "hook_action");
    assert.equal(soloRow.source_platform, "instagram");
    assert.equal(Number(soloRow.view_count), 1_500_000);

    // 6. Dry-run sync -> passes with 0 errors and reports exact plan without remote writes
    const syncDry = spawnSync(
      process.execPath,
      [
        "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
        "--experimental-strip-types",
        SYNC_SCRIPT,
        "--workbook",
        workbookPath,
      ],
      { encoding: "utf8", cwd: REPO_ROOT, windowsHide: true },
    );
    assert.equal(syncDry.status, 0, `sync dry-run failed:\n${syncDry.stdout}\n${syncDry.stderr}`);
    assert.match(syncDry.stdout, /Dry run passed with 0 errors/);
    assert.match(syncDry.stdout, /Rows ready to upsert into public\.explore_references: 1/);
    assert.match(syncDry.stdout, /Media files to upload to GCS: 2/);

    // 7. Safety guardrail: --execute without --yes must fail cleanly
    const syncUnsafe = spawnSync(
      process.execPath,
      [
        "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
        "--experimental-strip-types",
        SYNC_SCRIPT,
        "--workbook",
        workbookPath,
        "--execute",
      ],
      { encoding: "utf8", cwd: REPO_ROOT, windowsHide: true },
    );
    assert.notEqual(syncUnsafe.status, 0);
    assert.match(syncUnsafe.stderr, /Refusing to write to GCS\/Supabase without --yes/);

    // 8. Test update-urls write-back preserves founder edits & writes GCS URLs cleanly
    const patchRes = runExcelIo("update-urls", workbookPath, {
      [fitnessRow.id]: {
        gcs_video_url: "https://storage.googleapis.com/example/video.mp4",
        gcs_poster_url: "https://storage.googleapis.com/example/poster.jpg",
      },
    });
    assert.equal(patchRes.updatedCount, 1);
    const read4 = runExcelIo("read", workbookPath);
    const patchedFitness = read4.rows.find((r) => r.id === fitnessRow.id);
    assert.equal(
      patchedFitness.gcs_video_url,
      "https://storage.googleapis.com/example/video.mp4",
    );
    assert.equal(patchedFitness.notes, "Founder approved winner");

    // 8b. Test update-scripts write-back updates scripts/cuts while preserving URLs & founder notes
    const scriptPatchRes = runExcelIo("update-scripts", workbookPath, {
      [fitnessRow.id]: {
        cut_1_start_s: 3.4,
        cut_1_end_s: 12.1,
        hook_script: "Stop tracking calories manually.",
        demo_script: "Snap a photo of your plate and let the app log macros.",
        outro_script: "Comment LINK for early access.",
      },
    });
    assert.equal(scriptPatchRes.updatedCount, 1);
    const read5 = runExcelIo("read", workbookPath);
    const scriptedFitness = read5.rows.find((r) => r.id === fitnessRow.id);
    assert.equal(scriptedFitness.hook_script, "Stop tracking calories manually.");
    assert.equal(scriptedFitness.demo_script, "Snap a photo of your plate and let the app log macros.");
    assert.equal(scriptedFitness.outro_script, "Comment LINK for early access.");
    assert.equal(Number(scriptedFitness.cut_1_start_s), 3.4);
    assert.equal(scriptedFitness.gcs_video_url, "https://storage.googleapis.com/example/video.mp4");
    assert.equal(scriptedFitness.notes, "Founder approved winner");

    // 9. Verify review.html contains all 3 cards
    const htmlContent = readFileSync(reviewHtmlPath, "utf8");
    assert.match(htmlContent, /Fitness Cutout Hook/);
    assert.match(htmlContent, /CRM Web Walkthrough/);
    assert.match(htmlContent, /Solo Action Hook/);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("validateLibraryExcelRows parses optional blueprint_json and cut_markers_json columns cleanly and rejects malformed JSON", () => {
  const result = validateLibraryExcelRows([
    {
      __rowNumber: 2,
      id: "th-silent-cutout-test",
      status: "published",
      format: "talking_head",
      workflow_recipe: "cutout_avatar",
      product_fit: "web_saas",
      title: "Silent Cutout Test",
      duration_seconds: 9.73,
      aspect_ratio: "9:16",
      verified: "TRUE",
      cutout_layout: "bottom_right_fixed",
      gcs_video_url: "https://storage.googleapis.com/bucket/video.mp4",
      gcs_poster_url: "https://storage.googleapis.com/bucket/poster.jpg",
      blueprint_json: JSON.stringify({
        cutoutStyle: "silent_reaction",
        cutoutOutlineDefault: false,
        reactionDurationSeconds: 2.5,
        cutoutEndsAtSplit: true,
        reactionMotionPrompt: "Shocked hand over mouth then point at lens.",
        overlayHook: "Found this for way less",
        textOverlayBeats: [
          { startSec: 0, endSec: 2.5, text: "Found this for way less", position: "middle" },
          { startSec: 2.5, endSec: 9.73, text: "click this button", position: "bottom" },
        ],
      }),
      cut_markers_json: JSON.stringify([
        { label: "Reaction", startSeconds: 0, endSeconds: 2.43 },
        { label: "Demo", startSeconds: 2.43, endSeconds: 9.73 },
      ]),
    },
    {
      __rowNumber: 3,
      id: "bad-json-row",
      status: "pending_review",
      format: "hook",
      workflow_recipe: "hook_action",
      product_fit: "mobile_app",
      title: "Malformed JSON",
      blueprint_json: "{not valid json",
      cut_markers_json: "not-an-array",
    },
  ]);

  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0].message, /cut_markers_json/);
  assert.match(result.errors[1].message, /blueprint_json/);
  assert.equal(result.publishedRows.length, 1);

  const dbRow = buildExploreReferenceDbRow(result.publishedRows[0], {
    videoUrl: "https://storage.googleapis.com/bucket/video.mp4",
    posterUrl: "https://storage.googleapis.com/bucket/poster.jpg",
  });
  assert.equal(dbRow.script_json?.blueprint?.cutoutStyle, "silent_reaction");
  assert.equal(dbRow.script_json?.blueprint?.cutoutEndsAtSplit, true);
  assert.equal(dbRow.script_json?.blueprint?.cutoutOutlineDefault, false);
  assert.equal(dbRow.script_json?.blueprint?.textOverlayBeats?.length, 2);
  assert.equal(dbRow.script_json?.blueprint?.recommendedCutoutLayout, "bottom_right_fixed");
  assert.deepEqual(dbRow.cut_markers_json, [
    { label: "Reaction", startSeconds: 0, endSeconds: 2.43 },
    { label: "Demo", startSeconds: 2.43, endSeconds: 9.73 },
  ]);
});
