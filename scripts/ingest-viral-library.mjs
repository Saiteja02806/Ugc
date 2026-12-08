import ffmpegPath from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  DEFAULT_RECIPE_FOR_FORMAT,
  EXPLORE_LIBRARY_FORMATS,
  RECIPE_TO_FORMAT,
  classifyAspectRatio,
  detectSourcePlatformFromUrl,
  humanizeFilenameTitle,
  inferTagsFromRelativePath,
  isExploreLibraryFormat,
  isExploreProductFit,
  isExploreWorkflowRecipe,
  isValidHttpUrl,
  parseIngestLinksFile,
  parseViewCount,
  slugifyLibraryId,
  splitTranscriptByCuts,
} from "../lib/explore/library-excel-contract.ts";
import { buildLibraryReviewHtml } from "../lib/explore/library-review-html.ts";
import { EXPLORE_PRODUCT_FITS, EXPLORE_WORKFLOW_RECIPES } from "../lib/explore/workflow-recipes.ts";
import {
  DEFAULT_WORKBOOK_PATH,
  loadEnvFile,
  parseCliArgs,
  runExcelIo,
  toRepoRelativeOrAbsolute,
} from "./lib/library-excel-runner.mjs";

const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".webm", ".m4v"]);
const MAX_VIDEO_BYTES = 150 * 1024 * 1024;

function printHelp() {
  console.log(`
UGCPilot Viral Library Ingest CLI (Excel-Driven Pipeline)

Usage:
  1) Initialize starter workbook + visual gallery:
     npm run library:init

  2) Ingest a folder of downloaded videos (subfolders like talking_head/, cutout/, mobile/, web/ auto-tag):
     npm run library:ingest -- --dir "C:/path/to/videos" [--format talking_head] [--recipe cutout_avatar] [--fit mobile_app] [--links links.csv]

  3) Ingest a single downloaded video with its link:
     npm run library:ingest -- --video "C:/path/to/clip.mp4" --url "https://www.tiktok.com/..." [--views 2.4M] [--format talking_head] [--recipe talking_head_demo] [--fit mobile_app] [--title "My clip"]

  4) Refresh visual review gallery after editing Excel tags:
     npm run library:ingest -- --refresh-gallery

  5) Transcribe existing talking_head rows in Excel (after tagging recipes or optional cut_1_start_s/cut_1_end_s):
     npm run library:ingest -- --transcribe-pending

Options:
  --init                  Create workbook + review.html if missing (safe if already exists)
  --refresh-gallery       Rebuild review.html from current Excel rows without ingesting new files
  --transcribe-pending    Transcribe existing talking_head Excel rows that have empty hook_script (respects manual cut timestamps)
  --dir <folder>          Recursively ingest .mp4/.mov/.webm/.m4v files from folder
  --video <file>          Ingest a single video file
  --links <file>          Optional .csv/.tsv/.json/.txt file mapping videos to source_url/view_count/tags
  --url <http(s)://...>   Source URL (single-video mode)
  --views <2.4M|850K|num> View count (single-video mode)
  --title <text>          Title override (single-video mode)
  --format <value>        One of: ${EXPLORE_LIBRARY_FORMATS.join(", ")}
  --recipe <value>        One of: ${EXPLORE_WORKFLOW_RECIPES.join(", ")}
  --fit <value>           One of: ${EXPLORE_PRODUCT_FITS.join(", ")}
  --sub-library <slug>    Optional niche tag (e.g. fitness, saas, study)
  --notes <text>          Optional curation notes
  --transcribe            Auto-transcribe talking_head clips with OpenAI Whisper + split hook/demo/outro by scene cuts
  --workbook <path>       Custom Excel workbook path (default: ${DEFAULT_WORKBOOK_PATH})
  --no-copy               Reference original video paths in place instead of copying into outputs/viral-library/videos/
  --help                  Show this help
`.trim());
}

function detectVisualSceneCuts(videoPath) {
  const proc = spawnSync(
    getFfmpegBinary(),
    ["-i", videoPath, "-vf", "select='gt(scene,0.22)',showinfo", "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 20 * 1024 * 1024, windowsHide: true },
  );
  const stderr = proc.stderr || "";
  const cuts = [];
  const regex = /pts_time:([0-9]+(?:\.[0-9]+)?)/g;
  let match = regex.exec(stderr);
  while (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val)) cuts.push(val);
    match = regex.exec(stderr);
  }
  return cuts;
}

async function transcribeVideoWithWhisper(videoPath, openAiApiKey) {
  const tempMp3 = path.join(
    os.tmpdir(),
    `ugc-lib-whisper-${Date.now()}-${Math.random().toString(16).slice(2)}.mp3`,
  );
  try {
    execFileSync(
      getFfmpegBinary(),
      [
        "-y",
        "-i",
        videoPath,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "64k",
        tempMp3,
      ],
      { stdio: "pipe", windowsHide: true },
    );
    const audioBytes = readFileSync(tempMp3);
    const form = new FormData();
    form.append(
      "file",
      new Blob([audioBytes], { type: "audio/mpeg" }),
      "clip.mp3",
    );
    form.append("model", "whisper-1");
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "segment");

    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${openAiApiKey}` },
      body: form,
      signal: AbortSignal.timeout(90_000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Whisper transcription failed (${response.status}): ${detail.slice(0, 200)}`);
    }
    const payload = await response.json();
    const segments = Array.isArray(payload.segments)
      ? payload.segments.map((seg) => ({
          startSeconds: Number(seg.start) || 0,
          endSeconds: Number(seg.end) || 0,
          text: String(seg.text ?? ""),
        }))
      : typeof payload.text === "string" && payload.text.trim()
        ? [{ startSeconds: 0, endSeconds: 0, text: payload.text }]
        : [];
    return segments;
  } finally {
    rmSync(tempMp3, { force: true });
  }
}

async function pickSmartTranscriptCutsWithLlm({
  segments,
  cutsSeconds,
  durationSeconds,
  workflowRecipe,
  openAiApiKey,
}) {
  const needsSplit =
    workflowRecipe === "talking_head_demo" || workflowRecipe === "talking_head_sandwich";
  const interiorCuts = [...cutsSeconds]
    .filter((v) => Number.isFinite(v) && v >= 1.5 && v <= durationSeconds - 1.2)
    .sort((a, b) => a - b);
  if (!needsSplit || interiorCuts.length < 2 || segments.length < 2) {
    return { demoStartSeconds: null, outroStartSeconds: null };
  }

  try {
    const transcriptLines = segments
      .map(
        (seg) =>
          `[${Number(seg.startSeconds).toFixed(1)}s - ${Number(seg.endSeconds).toFixed(1)}s] ${seg.text.trim()}`,
      )
      .join("\n");
    const cutsList = interiorCuts.map((c) => `${c.toFixed(2)}s`).join(", ");
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openAiApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You identify the exact visual cut timestamps where a UGC video switches from Talking Head Hook to App/Product Demo, and (for sandwich videos) from Demo back to Talking Head Outro. Ignore jump-cuts inside the talking hook itself. Reply ONLY with JSON: {\"demoStartSeconds\": number|null, \"outroStartSeconds\": number|null}. Pick from the provided visual cut candidates when possible.",
          },
          {
            role: "user",
            content: [
              `Recipe: ${workflowRecipe}`,
              `Total duration: ${durationSeconds.toFixed(2)}s`,
              `Candidate visual cut timestamps: ${cutsList}`,
              "Timestamped transcript:",
              transcriptLines,
            ].join("\n"),
          },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) return { demoStartSeconds: null, outroStartSeconds: null };
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      return { demoStartSeconds: null, outroStartSeconds: null };
    }
    const parsed = JSON.parse(content);
    const demoStart =
      typeof parsed?.demoStartSeconds === "number" &&
      Number.isFinite(parsed.demoStartSeconds) &&
      parsed.demoStartSeconds > 0.5 &&
      parsed.demoStartSeconds < durationSeconds - 0.5
        ? Math.round(parsed.demoStartSeconds * 100) / 100
        : null;
    const outroStart =
      workflowRecipe === "talking_head_sandwich" &&
      demoStart !== null &&
      typeof parsed?.outroStartSeconds === "number" &&
      Number.isFinite(parsed.outroStartSeconds) &&
      parsed.outroStartSeconds > demoStart + 1.0 &&
      parsed.outroStartSeconds < durationSeconds - 0.4
        ? Math.round(parsed.outroStartSeconds * 100) / 100
        : null;
    return { demoStartSeconds: demoStart, outroStartSeconds: outroStart };
  } catch {
    return { demoStartSeconds: null, outroStartSeconds: null };
  }
}

async function buildTranscribedFieldsForClip({
  videoPath,
  durationSeconds,
  workflowRecipe,
  openAiApiKey,
  manualCut1StartSeconds = null,
  manualCut1EndSeconds = null,
}) {
  const [segments, cuts] = await Promise.all([
    transcribeVideoWithWhisper(videoPath, openAiApiKey),
    Promise.resolve(detectVisualSceneCuts(videoPath)),
  ]);
  let chosenCutStart = manualCut1StartSeconds;
  let chosenCutEnd = manualCut1EndSeconds;
  if (chosenCutStart === null) {
    const llmCuts = await pickSmartTranscriptCutsWithLlm({
      segments,
      cutsSeconds: cuts,
      durationSeconds,
      workflowRecipe,
      openAiApiKey,
    });
    if (llmCuts.demoStartSeconds !== null) {
      chosenCutStart = llmCuts.demoStartSeconds;
      chosenCutEnd = llmCuts.outroStartSeconds;
    }
  }
  const split = splitTranscriptByCuts({
    segments,
    cutsSeconds: cuts,
    durationSeconds,
    workflowRecipe,
    manualCut1StartSeconds: chosenCutStart,
    manualCut1EndSeconds: chosenCutEnd,
  });
  return {
    ...(split.cut1StartSeconds !== null ? { cut_1_start_s: split.cut1StartSeconds } : {}),
    ...(split.cut1EndSeconds !== null ? { cut_1_end_s: split.cut1EndSeconds } : {}),
    ...(split.hookScript ? { hook_script: split.hookScript } : {}),
    ...(split.demoScript ? { demo_script: split.demoScript } : {}),
    ...(split.outroScript ? { outro_script: split.outroScript } : {}),
  };
}

function getFfprobeBinary() {
  const candidate = ffprobeStatic?.path ?? ffprobeStatic;
  if (typeof candidate !== "string" || !existsSync(candidate)) {
    throw new Error("ffprobe-static binary is not available.");
  }
  return candidate;
}

function getFfmpegBinary() {
  if (typeof ffmpegPath !== "string" || !existsSync(ffmpegPath)) {
    throw new Error("ffmpeg-static binary is not available.");
  }
  return ffmpegPath;
}

function sha256File(filePath) {
  const hash = createHash("sha256");
  hash.update(readFileSync(filePath));
  return hash.digest("hex");
}

function probeVideo(filePath) {
  const raw = execFileSync(
    getFfprobeBinary(),
    [
      "-v",
      "error",
      "-show_streams",
      "-show_format",
      "-of",
      "json",
      filePath,
    ],
    { encoding: "utf8", windowsHide: true },
  );

  const parsed = JSON.parse(raw);
  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const videoStream = streams.find((stream) => stream.codec_type === "video");
  if (!videoStream) {
    throw new Error(`No video stream found in ${filePath}`);
  }

  const audioStreamCount = streams.filter(
    (stream) => stream.codec_type === "audio",
  ).length;

  let width = Number(videoStream.width) || 0;
  let height = Number(videoStream.height) || 0;

  // Respect 90 / 270 mobile rotation metadata if present
  const sideRotation = Array.isArray(videoStream.side_data_list)
    ? videoStream.side_data_list.find((d) => typeof d.rotation === "number")?.rotation
    : undefined;
  const tagRotation = videoStream.tags?.rotate;
  const rotation = Number(videoStream.rotation ?? sideRotation ?? tagRotation ?? 0);
  if (Math.abs(rotation) === 90 || Math.abs(rotation) === 270) {
    [width, height] = [height, width];
  }

  const durationRaw = Number(parsed.format?.duration);
  const durationSeconds =
    Number.isFinite(durationRaw) && durationRaw > 0
      ? Math.round(durationRaw * 100) / 100
      : null;

  return {
    codec: String(videoStream.codec_name ?? "unknown"),
    width,
    height,
    aspectRatio: classifyAspectRatio(width, height),
    durationSeconds,
    audioStreamCount,
  };
}

function extractPosterAndStrip({
  videoPath,
  durationSeconds,
  previewDir,
}) {
  mkdirSync(previewDir, { recursive: true });
  const ffmpeg = getFfmpegBinary();
  const posterPath = path.join(previewDir, "poster.jpg");
  const stripPath = path.join(previewDir, "strip.jpg");

  const posterSeek =
    durationSeconds && durationSeconds > 0.3
      ? Math.min(0.15, durationSeconds * 0.1)
      : 0;

  execFileSync(
    ffmpeg,
    [
      "-y",
      "-ss",
      posterSeek.toFixed(3),
      "-i",
      videoPath,
      "-frames:v",
      "1",
      "-vf",
      "scale='min(720,iw)':-2",
      "-q:v",
      "3",
      posterPath,
    ],
    { stdio: "pipe", windowsHide: true },
  );

  // Build 4-frame contact strip showing opening, early-mid, late-mid, and closing beats
  const safeDuration = durationSeconds && durationSeconds > 0.4 ? durationSeconds : 1;
  const sampleFractions = [0.05, 0.35, 0.65, 0.92];
  const frameFiles = [];

  for (let i = 0; i < sampleFractions.length; i += 1) {
    const seekSec = Math.max(0, Math.min(safeDuration - 0.05, safeDuration * sampleFractions[i]));
    const frameFile = path.join(previewDir, `frame_${i}.jpg`);
    execFileSync(
      ffmpeg,
      [
        "-y",
        "-ss",
        seekSec.toFixed(3),
        "-i",
        videoPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=220:-2",
        "-q:v",
        "4",
        frameFile,
      ],
      { stdio: "pipe", windowsHide: true },
    );
    frameFiles.push(frameFile);
  }

  execFileSync(
    ffmpeg,
    [
      "-y",
      "-i",
      frameFiles[0],
      "-i",
      frameFiles[1],
      "-i",
      frameFiles[2],
      "-i",
      frameFiles[3],
      "-filter_complex",
      "[0:v][1:v][2:v][3:v]hstack=inputs=4",
      "-frames:v",
      "1",
      "-q:v",
      "3",
      stripPath,
    ],
    { stdio: "pipe", windowsHide: true },
  );

  for (const frameFile of frameFiles) {
    rmSync(frameFile, { force: true });
  }

  return { posterPath, stripPath };
}

function walkVideoFiles(rootDir) {
  const results = [];
  function visit(currentDir) {
    const entries = readdirSync(currentDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        visit(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (VIDEO_EXTENSIONS.has(ext)) {
          results.push(fullPath);
        }
      }
    }
  }
  visit(rootDir);
  return results;
}

function matchLinkEntry(videoPath, index, linkEntries) {
  if (!linkEntries || linkEntries.length === 0) return null;
  const baseName = path.basename(videoPath).toLowerCase();
  const stem = path.basename(videoPath, path.extname(videoPath)).toLowerCase();

  for (const entry of linkEntries) {
    if (!entry.filename) continue;
    const candidateBase = path.basename(entry.filename).toLowerCase();
    const candidateStem = path
      .basename(entry.filename, path.extname(entry.filename))
      .toLowerCase();
    if (candidateBase === baseName || candidateStem === stem) {
      return entry;
    }
  }

  // Fallback: positional match only for unnamed link entries (e.g. plain links.txt)
  const positional = linkEntries[index];
  if (positional && !positional.filename) {
    return positional;
  }
  return null;
}

function normalizeUrlForDedupe(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    parsed.hash = "";
    return `${parsed.origin.toLowerCase()}${parsed.pathname.replace(/\/+$/, "")}${parsed.search}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

function resolveUniqueId(baseSlug, existingIds) {
  if (!existingIds.has(baseSlug)) {
    existingIds.add(baseSlug);
    return baseSlug;
  }
  let suffix = 2;
  while (existingIds.has(`${baseSlug}-${suffix}`)) {
    suffix += 1;
  }
  const unique = `${baseSlug}-${suffix}`;
  existingIds.add(unique);
  return unique;
}

function resolveFormatAndRecipe({ cliFormat, cliRecipe, linkEntry, pathTags }) {
  const recipeCandidate = cliRecipe ?? linkEntry?.workflowRecipe ?? pathTags.workflowRecipe;
  const formatCandidate = cliFormat ?? linkEntry?.format ?? pathTags.format;

  if (recipeCandidate) {
    const expectedFormat = RECIPE_TO_FORMAT[recipeCandidate];
    if (formatCandidate && formatCandidate !== expectedFormat) {
      throw new Error(
        `Conflicting flags: --recipe '${recipeCandidate}' belongs to format '${expectedFormat}', not '${formatCandidate}'.`,
      );
    }
    return { format: expectedFormat, workflowRecipe: recipeCandidate };
  }

  const format = formatCandidate ?? "talking_head";
  return { format, workflowRecipe: DEFAULT_RECIPE_FOR_FORMAT[format] };
}

function regenerateReviewGallery(workbookPath) {
  const reviewDir = path.dirname(workbookPath);
  const reviewHtmlPath = path.join(reviewDir, "review.html");
  const readResult = runExcelIo("read", workbookPath);
  const html = buildLibraryReviewHtml({
    rawRows: readResult.rows ?? [],
    workbookDisplayPath: toRepoRelativeOrAbsolute(workbookPath),
    reviewDirAbsolute: reviewDir,
    repoRootAbsolute: process.cwd(),
  });
  writeFileSync(reviewHtmlPath, html, "utf8");
  return { reviewHtmlPath, rowCount: (readResult.rows ?? []).length };
}

async function main() {
  loadEnvFile(path.resolve(".env.local"));
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }
  const shouldTranscribe = Boolean(args.transcribe);
  const shouldTranscribePending = Boolean(args["transcribe-pending"]);
  const openAiApiKey = process.env.OPENAI_API_KEY?.trim() || "";
  if ((shouldTranscribe || shouldTranscribePending) && !openAiApiKey) {
    throw new Error(
      `${shouldTranscribePending ? "--transcribe-pending" : "--transcribe"} requires OPENAI_API_KEY in .env.local or your environment.`,
    );
  }

  const workbookPath = path.resolve(
    typeof args.workbook === "string" ? args.workbook : DEFAULT_WORKBOOK_PATH,
  );
  const libraryRootDir = path.dirname(workbookPath);

  if (args.init) {
    const initRes = runExcelIo("init", workbookPath);
    const gallery = regenerateReviewGallery(workbookPath);
    console.log(
      `${initRes.created ? "Created" : "Verified"} Excel workbook: ${toRepoRelativeOrAbsolute(workbookPath)} (${initRes.rowCount} existing row(s))`,
    );
    console.log(
      `Generated visual review gallery: ${toRepoRelativeOrAbsolute(gallery.reviewHtmlPath)}`,
    );
    console.log("\nNext steps:");
    console.log(
      '  1. Ingest a downloaded folder: npm run library:ingest -- --dir "C:/path/to/videos" --format talking_head --fit mobile_app',
    );
    console.log(
      '  2. Or ingest one clip + link:  npm run library:ingest -- --video "C:/path/to/clip.mp4" --url "https://..." --views 2.4M --format talking_head --recipe cutout_avatar --fit mobile_app',
    );
    console.log(
      `  3. Open ${toRepoRelativeOrAbsolute(gallery.reviewHtmlPath)} alongside ${toRepoRelativeOrAbsolute(workbookPath)}, tag rows, and flip status to 'published'.`,
    );
    console.log("  4. Validate & check 70/30 split: npm run library:sync");
    return;
  }

  if (args["refresh-gallery"]) {
    runExcelIo("init", workbookPath);
    const gallery = regenerateReviewGallery(workbookPath);
    console.log(
      `Refreshed ${toRepoRelativeOrAbsolute(gallery.reviewHtmlPath)} with ${gallery.rowCount} row(s) from ${toRepoRelativeOrAbsolute(workbookPath)}.`,
    );
    return;
  }

  if (shouldTranscribePending) {
    runExcelIo("init", workbookPath);
    const readRes = runExcelIo("read", workbookPath);
    const rows = readRes.rows ?? [];
    let transcribedCount = 0;
    let skippedNoAudioOrMissing = 0;

    try {
      for (const row of rows) {
        const id = String(row.id ?? "").trim();
        const status = String(row.status ?? "pending_review").trim().toLowerCase();
        const format = String(row.format ?? "").trim().toLowerCase();
        const workflowRecipe = String(row.workflow_recipe ?? "talking_head_full").trim().toLowerCase();
        const existingHook = String(row.hook_script ?? "").trim();
        const rawLocalVideo = String(row.local_video_path ?? "").trim();
        if (!id || format !== "talking_head" || status === "rejected" || status === "archived") {
          continue;
        }
        if (existingHook) continue;
        if (!rawLocalVideo) {
          skippedNoAudioOrMissing += 1;
          continue;
        }
        const resolvedVideoPath = path.isAbsolute(rawLocalVideo)
          ? rawLocalVideo
          : path.resolve(process.cwd(), rawLocalVideo);
        if (!existsSync(resolvedVideoPath)) {
          console.warn(`  [skip missing file] ${id} (${rawLocalVideo})`);
          skippedNoAudioOrMissing += 1;
          continue;
        }
        const probed = probeVideo(resolvedVideoPath);
        if (probed.audioStreamCount <= 0) {
          console.log(`  [skip silent] ${id}`);
          skippedNoAudioOrMissing += 1;
          continue;
        }
        const manualCut1Start =
          row.cut_1_start_s !== null && row.cut_1_start_s !== undefined && String(row.cut_1_start_s).trim() !== ""
            ? Number(row.cut_1_start_s)
            : null;
        const manualCut1End =
          row.cut_1_end_s !== null && row.cut_1_end_s !== undefined && String(row.cut_1_end_s).trim() !== ""
            ? Number(row.cut_1_end_s)
            : null;
        console.log(`  [transcribing pending] ${id} (${workflowRecipe})...`);
        const fields = await buildTranscribedFieldsForClip({
          videoPath: resolvedVideoPath,
          durationSeconds: probed.durationSeconds ?? Number(row.duration_seconds) ?? 15,
          workflowRecipe: isExploreWorkflowRecipe(workflowRecipe) ? workflowRecipe : "talking_head_full",
          openAiApiKey,
          manualCut1StartSeconds: Number.isFinite(manualCut1Start) ? manualCut1Start : null,
          manualCut1EndSeconds: Number.isFinite(manualCut1End) ? manualCut1End : null,
        });
        if (Object.keys(fields).length > 0) {
          // Persist immediately per clip so a later network timeout never loses paid transcripts.
          runExcelIo("update-scripts", workbookPath, { [id]: fields });
          transcribedCount += 1;
        }
      }
    } finally {
      const gallery = regenerateReviewGallery(workbookPath);
      console.log("\nTranscribe-pending summary:");
      console.log(`  Transcribed rows:   ${transcribedCount}`);
      console.log(`  Skipped (silent/missing): ${skippedNoAudioOrMissing}`);
      console.log(`  Workbook:           ${toRepoRelativeOrAbsolute(workbookPath)}`);
      console.log(`  Review gallery:     ${toRepoRelativeOrAbsolute(gallery.reviewHtmlPath)}`);
    }
    return;
  }

  const cliFormat =
    typeof args.format === "string" ? args.format.trim().toLowerCase() : undefined;
  const cliRecipe =
    typeof args.recipe === "string" ? args.recipe.trim().toLowerCase() : undefined;
  const cliFit =
    typeof args.fit === "string" ? args.fit.trim().toLowerCase() : undefined;
  const cliSubLibrary =
    typeof args["sub-library"] === "string" ? args["sub-library"].trim() : undefined;
  const cliNotes = typeof args.notes === "string" ? args.notes.trim() : undefined;
  const copyVideos = !Boolean(args["no-copy"]);

  if (cliFormat && !isExploreLibraryFormat(cliFormat)) {
    throw new Error(
      `Invalid --format '${cliFormat}'. Allowed: ${EXPLORE_LIBRARY_FORMATS.join(", ")}`,
    );
  }
  if (cliRecipe && !isExploreWorkflowRecipe(cliRecipe)) {
    throw new Error(
      `Invalid --recipe '${cliRecipe}'. Allowed: ${EXPLORE_WORKFLOW_RECIPES.join(", ")}`,
    );
  }
  if (cliFit && !isExploreProductFit(cliFit)) {
    throw new Error(
      `Invalid --fit '${cliFit}'. Allowed: ${EXPLORE_PRODUCT_FITS.join(", ")}`,
    );
  }

  const dirArg = typeof args.dir === "string" ? path.resolve(args.dir) : null;
  const videoArg = typeof args.video === "string" ? path.resolve(args.video) : null;

  if (!dirArg && !videoArg) {
    printHelp();
    throw new Error("Provide --init, --refresh-gallery, --dir <folder>, or --video <file>.");
  }
  if (dirArg && videoArg) {
    throw new Error("Provide either --dir or --video, not both in the same command.");
  }

  let linkEntries = [];
  if (typeof args.links === "string") {
    const linksPath = path.resolve(args.links);
    if (!existsSync(linksPath)) {
      throw new Error(`Links file not found: ${linksPath}`);
    }
    linkEntries = parseIngestLinksFile(
      readFileSync(linksPath, "utf8"),
      path.extname(linksPath),
    );
    console.log(
      `Loaded ${linkEntries.length} link/metadata entry(ies) from ${linksPath}.`,
    );
  }

  let candidateFiles = [];
  let scanBaseDir = process.cwd();

  if (dirArg) {
    if (!existsSync(dirArg) || !statSync(dirArg).isDirectory()) {
      throw new Error(`Source directory does not exist: ${dirArg}`);
    }
    scanBaseDir = dirArg;
    candidateFiles = walkVideoFiles(dirArg);
    if (candidateFiles.length === 0) {
      throw new Error(
        `No supported video files (${[...VIDEO_EXTENSIONS].join(", ")}) found in ${dirArg}.`,
      );
    }
  } else if (videoArg) {
    if (!existsSync(videoArg) || !statSync(videoArg).isFile()) {
      throw new Error(`Source video file does not exist: ${videoArg}`);
    }
    const ext = path.extname(videoArg).toLowerCase();
    if (!VIDEO_EXTENSIONS.has(ext)) {
      throw new Error(
        `Unsupported video extension '${ext}'. Supported: ${[...VIDEO_EXTENSIONS].join(", ")}`,
      );
    }
    scanBaseDir = path.dirname(videoArg);
    candidateFiles = [videoArg];
  }

  // Ensure workbook exists and load existing rows for deduplication
  runExcelIo("init", workbookPath);
  const existingData = runExcelIo("read", workbookPath);
  const existingRows = existingData.rows ?? [];

  const existingIds = new Set();
  const existingShas = new Set();
  const existingUrls = new Set();
  let maxBatchSequence = 0;

  for (const row of existingRows) {
    if (row.id) existingIds.add(String(row.id).trim());
    if (row.source_sha256) existingShas.add(String(row.source_sha256).trim().toLowerCase());
    if (row.source_url) {
      const norm = normalizeUrlForDedupe(String(row.source_url));
      if (norm) existingUrls.add(norm);
    }
    const seq = Number(row.upload_batch_sequence);
    if (Number.isFinite(seq) && seq > maxBatchSequence) {
      maxBatchSequence = Math.trunc(seq);
    }
  }

  const videosDir = path.join(libraryRootDir, "videos");
  const previewsRootDir = path.join(libraryRootDir, "previews");
  const newRows = [];
  let skippedDuplicates = 0;
  const runBatchSequence = maxBatchSequence + 1;

  for (let i = 0; i < candidateFiles.length; i += 1) {
    const sourceFilePath = candidateFiles[i];
    const stats = statSync(sourceFilePath);
    if (stats.size < 1 || stats.size > MAX_VIDEO_BYTES) {
      throw new Error(
        `Video size out of bounds (max ${Math.round(MAX_VIDEO_BYTES / (1024 * 1024))}MB): ${sourceFilePath}`,
      );
    }

    const sha256 = sha256File(sourceFilePath);
    if (existingShas.has(sha256)) {
      skippedDuplicates += 1;
      console.log(`  [skip duplicate sha] ${path.basename(sourceFilePath)}`);
      continue;
    }

    const linkEntry = matchLinkEntry(sourceFilePath, i, linkEntries);
    const cliUrl = typeof args.url === "string" ? args.url.trim() : undefined;
    const sourceUrl = cliUrl || linkEntry?.sourceUrl || null;
    if (sourceUrl && !isValidHttpUrl(sourceUrl)) {
      throw new Error(`Invalid source URL '${sourceUrl}' for ${sourceFilePath}`);
    }

    const normalizedUrl = normalizeUrlForDedupe(sourceUrl);
    if (normalizedUrl && existingUrls.has(normalizedUrl)) {
      skippedDuplicates += 1;
      console.log(`  [skip duplicate url] ${path.basename(sourceFilePath)} (${sourceUrl})`);
      continue;
    }

    const relFromScan = path.relative(scanBaseDir, sourceFilePath);
    const pathTags = dirArg ? inferTagsFromRelativePath(relFromScan) : {};
    const { format, workflowRecipe } = resolveFormatAndRecipe({
      cliFormat,
      cliRecipe,
      linkEntry,
      pathTags,
    });
    const productFit = cliFit ?? linkEntry?.productFit ?? pathTags.productFit ?? "universal";
    const subLibrary = cliSubLibrary ?? linkEntry?.subLibrary ?? pathTags.subLibrary ?? null;

    const probed = probeVideo(sourceFilePath);
    const baseSlug = slugifyLibraryId(
      `${format === "talking_head" ? "th" : format}-${path.basename(sourceFilePath)}`,
    );
    const id = resolveUniqueId(baseSlug, existingIds);

    let storedVideoPath = sourceFilePath;
    if (copyVideos) {
      mkdirSync(videosDir, { recursive: true });
      const ext = path.extname(sourceFilePath).toLowerCase() || ".mp4";
      const destVideoPath = path.join(videosDir, `${id}${ext}`);
      if (path.resolve(sourceFilePath) !== path.resolve(destVideoPath)) {
        copyFileSync(sourceFilePath, destVideoPath);
      }
      storedVideoPath = destVideoPath;
    }

    const previewDir = path.join(previewsRootDir, id);
    const { posterPath, stripPath } = extractPosterAndStrip({
      videoPath: storedVideoPath,
      durationSeconds: probed.durationSeconds,
      previewDir,
    });

    const cliViewsParsed =
      args.views !== undefined ? parseViewCount(args.views) : null;
    if (cliViewsParsed === "invalid") {
      throw new Error(`Invalid --views value '${String(args.views)}'. Use e.g. 2.4M or 850K.`);
    }
    const viewCount = cliViewsParsed ?? linkEntry?.viewCount ?? null;

    const title =
      (typeof args.title === "string" && args.title.trim()) ||
      linkEntry?.title ||
      humanizeFilenameTitle(path.basename(sourceFilePath));

    const audioHint =
      probed.audioStreamCount === 0
        ? "silent clip"
        : `${probed.audioStreamCount} audio track`;
    const isNonH264 = probed.codec.toLowerCase() !== "h264";
    if (isNonH264) {
      console.warn(
        `  [warn codec] ${id} uses '${probed.codec}' (not h264) — consider transcoding to H.264 MP4 before web preview or Motion Control.`,
      );
    }
    const notesParts = [
      cliNotes ?? linkEntry?.notes ?? null,
      `${probed.codec} ${probed.width}x${probed.height} (${audioHint})${isNonH264 ? " [NON-H264: transcode before web/Motion Control]" : ""}`,
    ].filter(Boolean);

    let transcriptFields = {};
    if (shouldTranscribe && format === "talking_head" && probed.audioStreamCount > 0) {
      console.log(`  [transcribing] ${id} via Whisper + cut detection...`);
      transcriptFields = await buildTranscribedFieldsForClip({
        videoPath: storedVideoPath,
        durationSeconds: probed.durationSeconds ?? 15,
        workflowRecipe,
        openAiApiKey,
      });
    }

    existingShas.add(sha256);
    if (normalizedUrl) existingUrls.add(normalizedUrl);

    newRows.push({
      id,
      status: "pending_review",
      format,
      workflow_recipe: workflowRecipe,
      product_fit: productFit,
      sub_library: subLibrary,
      title,
      source_url: sourceUrl,
      source_platform: detectSourcePlatformFromUrl(sourceUrl) ?? "manual",
      view_count: viewCount,
      duration_seconds: probed.durationSeconds,
      aspect_ratio: probed.aspectRatio,
      verified: false,
      upload_batch_sequence: runBatchSequence,
      ...transcriptFields,
      notes: notesParts.join(" | "),
      local_video_path: toRepoRelativeOrAbsolute(storedVideoPath),
      local_poster_path: toRepoRelativeOrAbsolute(posterPath),
      local_contact_strip_path: toRepoRelativeOrAbsolute(stripPath),
      source_sha256: sha256,
    });

    console.log(
      `  [ingested] ${id} -> ${format} / ${workflowRecipe} / ${productFit} (${probed.durationSeconds ?? "?"}s, ${probed.aspectRatio})`,
    );
  }

  if (newRows.length > 0) {
    runExcelIo("append", workbookPath, newRows);
  }

  const gallery = regenerateReviewGallery(workbookPath);

  console.log("\nIngest summary:");
  console.log(`  Added rows:         ${newRows.length}`);
  console.log(`  Skipped duplicates: ${skippedDuplicates}`);
  console.log(`  Total in Excel:     ${gallery.rowCount}`);
  console.log(`  Workbook:           ${toRepoRelativeOrAbsolute(workbookPath)}`);
  console.log(`  Review gallery:     ${toRepoRelativeOrAbsolute(gallery.reviewHtmlPath)}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
