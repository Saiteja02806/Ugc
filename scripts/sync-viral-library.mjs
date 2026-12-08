import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  buildExploreReferenceDbRow,
  validateLibraryExcelRows,
} from "../lib/explore/library-excel-contract.ts";
import { buildLibraryReviewHtml } from "../lib/explore/library-review-html.ts";
import {
  buildPublicStorageUrl,
  getMissingStorageEnvVars,
  getStorageProviderName,
  headStorageObject,
  uploadBufferToStorage,
} from "../lib/storage/storage.ts";
import {
  DEFAULT_WORKBOOK_PATH,
  loadEnvFile,
  parseCliArgs,
  runExcelIo,
  toRepoRelativeOrAbsolute,
} from "./lib/library-excel-runner.mjs";

const STORAGE_PREFIX = "explore/library/v1";
const CACHE_CONTROL = "public, max-age=31536000, immutable";

function printHelp() {
  console.log(`
UGCPilot Viral Library Sync CLI (Excel -> GCS + public.explore_references)

Usage:
  Dry run (default — validates Excel, checks local files, reports 70/30 Mobile/Web coverage):
    npm run library:sync

  Execute live publish (uploads missing immutable media to GCS, writes URLs back to Excel, upserts Supabase):
    npm run library:sync -- --execute --yes

Options:
  --workbook <path>   Custom Excel workbook path (default: ${DEFAULT_WORKBOOK_PATH})
  --execute           Enable remote writes to GCS and Supabase (must be paired with --yes)
  --yes               Confirm remote writes when --execute is set
  --help              Show this help
`.trim());
}

function getRequiredEnv(...names) {
  for (const name of names) {
    const val = process.env[name]?.trim();
    if (val) return val;
  }
  throw new Error(`Missing required environment variable: ${names.join(" or ")}`);
}

function resolveLocalPath(rawPath, repoRoot = process.cwd()) {
  if (!rawPath) return null;
  return path.isAbsolute(rawPath) ? rawPath : path.resolve(repoRoot, rawPath);
}

function detectVideoContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".webm") return "video/webm";
  return "video/mp4";
}

function detectImageContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

function detectAudioContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".wav") return "audio/wav";
  if (ext === ".m4a") return "audio/mp4";
  if (ext === ".ogg") return "audio/ogg";
  return "audio/mpeg";
}

function computeBufferSha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function buildStorageKeyForRow(row, kind, filePath, fallbackBuffer) {
  const sha =
    kind === "audio"
      ? (row.audioSha256 || (fallbackBuffer ? computeBufferSha256(fallbackBuffer) : "unhashed"))
      : kind === "preview" || kind === "poster"
        ? (fallbackBuffer ? computeBufferSha256(fallbackBuffer) : row.sourceSha256 || "unhashed")
        : (row.sourceSha256 || (fallbackBuffer ? computeBufferSha256(fallbackBuffer) : "unhashed"));
  const shortHash = sha.slice(0, 16);
  const ext =
    path.extname(filePath).toLowerCase() ||
    (kind === "audio" ? ".mp3" : kind === "poster" ? ".jpg" : ".mp4");
  return `${STORAGE_PREFIX}/${row.id}-${shortHash}/${kind}${ext}`;
}

function printCoverageReport(validation) {
  const { coverage } = validation;
  console.log("\n=== Viral Library Status & 70/30 Coverage Report ===");
  console.log(
    `Total rows: ${coverage.totalRows}  (published: ${coverage.byStatus.published}, pending_review: ${coverage.byStatus.pending_review}, rejected: ${coverage.byStatus.rejected}, archived: ${coverage.byStatus.archived})`,
  );

  if (coverage.publishedTotal === 0) {
    console.log("Published rows: 0 (flip status to 'published' in Excel when ready).");
    return;
  }

  const mob = coverage.publishedByProductFit.mobile_app;
  const web = coverage.publishedByProductFit.web_saas;
  const uni = coverage.publishedByProductFit.universal;
  console.log(
    `Published Product Fit: mobile_app=${mob}, web_saas=${web}, universal=${uni}`,
  );
  if (coverage.mobileSharePercent !== null && coverage.webSharePercent !== null) {
    console.log(
      `Targeted Mobile/Web Split: ${coverage.mobileSharePercent}% Mobile / ${coverage.webSharePercent}% Web  (Target: 70% / 30%)`,
    );
    if (coverage.recommendedMobileAdditionsFor7030 > 0) {
      console.log(
        `  -> Add ~${coverage.recommendedMobileAdditionsFor7030} mobile_app published clip(s) to reach 70/30.`,
      );
    } else if (coverage.recommendedWebAdditionsFor7030 > 0) {
      console.log(
        `  -> Add ~${coverage.recommendedWebAdditionsFor7030} web_saas published clip(s) to balance 70/30.`,
      );
    } else {
      console.log("  -> On target for 70/30 Mobile/Web ratio.");
    }
  }

  const formatParts = Object.entries(coverage.publishedByFormat)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => `${key}=${count}`);
  const recipeParts = Object.entries(coverage.publishedByRecipe)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => `${key}=${count}`);
  console.log(`Published Formats:  ${formatParts.join(", ") || "none"}`);
  console.log(`Published Recipes:  ${recipeParts.join(", ") || "none"}`);
}

function isStorageNotFoundError(err) {
  if (!err || typeof err !== "object") return false;
  return (
    err.name === "NoSuchKey" ||
    err.code === "NoSuchKey" ||
    err.Code === "NoSuchKey" ||
    Number(err.code) === 404 ||
    Number(err.$metadata?.httpStatusCode) === 404
  );
}

async function ensureObjectUploaded({ key, buffer, contentType }) {
  let existing = null;
  try {
    existing = await headStorageObject({ key });
  } catch (err) {
    if (!isStorageNotFoundError(err)) throw err;
  }
  if (!existing) {
    await uploadBufferToStorage({
      key,
      buffer,
      contentType,
      cacheControl: CACHE_CONTROL,
    });
  }
  return buildPublicStorageUrl(key);
}

async function main() {
  loadEnvFile(path.resolve(".env.local"));

  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const execute = Boolean(args.execute);
  const confirmed = Boolean(args.yes);
  if (execute && !confirmed) {
    throw new Error(
      "Refusing to write to GCS/Supabase without --yes. Run dry-run first, then use --execute --yes.",
    );
  }
  if (!execute && confirmed) {
    throw new Error("--yes is only valid together with --execute.");
  }

  const workbookPath = path.resolve(
    typeof args.workbook === "string" ? args.workbook : DEFAULT_WORKBOOK_PATH,
  );
  if (!existsSync(workbookPath)) {
    throw new Error(
      `Workbook not found at ${workbookPath}. Run 'npm run library:init' first.`,
    );
  }

  const excelData = runExcelIo("read", workbookPath);
  const validation = validateLibraryExcelRows(excelData.rows ?? []);

  // Check local file existence for any syncable row missing a hosted GCS URL
  const fileErrors = [];
  const plannedUploads = [];

  for (const row of validation.syncableRows) {
    const needsVideoUpload =
      row.status === "published" && row.format !== "slideshow" && !row.gcsVideoUrl;
    const needsPosterUpload = !row.gcsPosterUrl;
    const needsPreviewUpload =
      row.status === "published" &&
      row.format !== "slideshow" &&
      Boolean(row.localPreviewVideoPath) &&
      !row.gcsPreviewVideoUrl;
    const needsAudioUpload =
      row.status === "published" &&
      row.format !== "slideshow" &&
      Boolean(row.localAudioPath) &&
      !row.gcsAudioUrl;

    if (needsVideoUpload) {
      const absVideo = resolveLocalPath(row.localVideoPath);
      if (!absVideo || !existsSync(absVideo)) {
        fileErrors.push({
          rowNumber: row.rowNumber,
          id: row.id,
          column: "local_video_path",
          message: `Local video file not found: ${row.localVideoPath ?? "(empty)"}`,
        });
      } else {
        plannedUploads.push({ row, kind: "video", filePath: absVideo });
      }
    }

    if (needsPreviewUpload) {
      const absPreview = resolveLocalPath(row.localPreviewVideoPath);
      if (!absPreview || !existsSync(absPreview)) {
        fileErrors.push({
          rowNumber: row.rowNumber,
          id: row.id,
          column: "local_preview_video_path",
          message: `Local preview video file not found: ${row.localPreviewVideoPath ?? "(empty)"}`,
        });
      } else {
        plannedUploads.push({ row, kind: "preview", filePath: absPreview });
      }
    }

    if (needsAudioUpload) {
      const absAudio = resolveLocalPath(row.localAudioPath);
      if (!absAudio || !existsSync(absAudio)) {
        fileErrors.push({
          rowNumber: row.rowNumber,
          id: row.id,
          column: "local_audio_path",
          message: `Local audio file not found: ${row.localAudioPath ?? "(empty)"}`,
        });
      } else {
        plannedUploads.push({ row, kind: "audio", filePath: absAudio });
      }
    }

    if (needsPosterUpload) {
      const absPoster = resolveLocalPath(row.localPosterPath);
      if (!absPoster || !existsSync(absPoster)) {
        fileErrors.push({
          rowNumber: row.rowNumber,
          id: row.id,
          column: "local_poster_path",
          message: `Local poster image not found: ${row.localPosterPath ?? "(empty)"}`,
        });
      } else {
        plannedUploads.push({ row, kind: "poster", filePath: absPoster });
      }
    }
  }

  const allErrors = [...validation.errors, ...fileErrors];
  console.log(`Workbook: ${toRepoRelativeOrAbsolute(workbookPath)}`);
  printCoverageReport(validation);

  if (validation.warnings.length > 0) {
    console.log(`\nWarnings (${validation.warnings.length}):`);
    for (const warning of validation.warnings) {
      console.log(
        `  - Row ${warning.rowNumber} [${warning.id}] (${warning.column}): ${warning.message}`,
      );
    }
  }

  if (allErrors.length > 0) {
    console.error(`\nValidation FAILED with ${allErrors.length} error(s):`);
    for (const err of allErrors) {
      console.error(
        `  - Row ${err.rowNumber} [${err.id}] (${err.column}): ${err.message}`,
      );
    }
    process.exitCode = 1;
    return;
  }

  console.log("\n=== Sync Plan ===");
  console.log(
    `Rows ready to upsert into public.explore_references: ${validation.syncableRows.length} (published: ${validation.publishedRows.length}, archived: ${validation.archivedRows.length})`,
  );
  console.log(`Media files to upload to GCS: ${plannedUploads.length}`);

  if (!execute) {
    console.log(
      "\nDry run passed with 0 errors. No GCS object or Supabase row was changed.",
    );
    if (validation.syncableRows.length > 0) {
      console.log(
        "To publish live, run: npm run library:sync -- --execute --yes",
      );
    }
    return;
  }

  if (validation.syncableRows.length === 0) {
    console.log("No published or archived rows to sync. Nothing changed.");
    return;
  }

  // Verify GCS + Supabase readiness before any writes
  const missingStorageEnv = getMissingStorageEnvVars();
  if (missingStorageEnv.length > 0) {
    throw new Error(
      `Missing ${getStorageProviderName()} storage env vars: ${missingStorageEnv.join(", ")}`,
    );
  }

  const supabase = createClient(
    getRequiredEnv("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"),
    getRequiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const schemaCheck = await supabase
    .from("explore_references")
    .select("id")
    .limit(1);
  if (schemaCheck.error) {
    throw new Error(
      `public.explore_references is not ready (${schemaCheck.error.message}). Apply supabase/migrations/20261123180000_explore_references_unified_library.sql first.`,
    );
  }

  const resolvedUrlsById = new Map();
  const workbookUrlPatches = {};

  for (const row of validation.syncableRows) {
    let videoUrl = row.gcsVideoUrl;
    let previewVideoUrl = row.gcsPreviewVideoUrl;
    let audioUrl = row.gcsAudioUrl;
    let audioSha256 = row.audioSha256;
    let posterUrl = row.gcsPosterUrl;

    if (row.status === "published" && row.format !== "slideshow" && !videoUrl) {
      const absVideo = resolveLocalPath(row.localVideoPath);
      const buffer = readFileSync(absVideo);
      const key = buildStorageKeyForRow(row, "video", absVideo, buffer);
      console.log(`  [GCS video]  ${row.id} -> ${key}`);
      videoUrl = await ensureObjectUploaded({
        key,
        buffer,
        contentType: detectVideoContentType(absVideo),
      });
      workbookUrlPatches[row.id] = {
        ...(workbookUrlPatches[row.id] ?? {}),
        gcs_video_url: videoUrl,
      };
    }

    if (
      row.status === "published" &&
      row.format !== "slideshow" &&
      row.localPreviewVideoPath &&
      !previewVideoUrl
    ) {
      const absPreview = resolveLocalPath(row.localPreviewVideoPath);
      const buffer = readFileSync(absPreview);
      const key = buildStorageKeyForRow(row, "preview", absPreview, buffer);
      console.log(`  [GCS prev]   ${row.id} -> ${key}`);
      previewVideoUrl = await ensureObjectUploaded({
        key,
        buffer,
        contentType: detectVideoContentType(absPreview),
      });
      workbookUrlPatches[row.id] = {
        ...(workbookUrlPatches[row.id] ?? {}),
        gcs_preview_video_url: previewVideoUrl,
      };
    }

    if (
      row.status === "published" &&
      row.format !== "slideshow" &&
      row.localAudioPath &&
      !audioUrl
    ) {
      const absAudio = resolveLocalPath(row.localAudioPath);
      const buffer = readFileSync(absAudio);
      audioSha256 = audioSha256 || computeBufferSha256(buffer);
      const key = buildStorageKeyForRow(
        { ...row, audioSha256 },
        "audio",
        absAudio,
        buffer,
      );
      console.log(`  [GCS audio]  ${row.id} -> ${key}`);
      audioUrl = await ensureObjectUploaded({
        key,
        buffer,
        contentType: detectAudioContentType(absAudio),
      });
      workbookUrlPatches[row.id] = {
        ...(workbookUrlPatches[row.id] ?? {}),
        gcs_audio_url: audioUrl,
        audio_sha256: audioSha256,
      };
    }

    if (!posterUrl) {
      const absPoster = resolveLocalPath(row.localPosterPath);
      const buffer = readFileSync(absPoster);
      const key = buildStorageKeyForRow(row, "poster", absPoster, buffer);
      console.log(`  [GCS poster] ${row.id} -> ${key}`);
      posterUrl = await ensureObjectUploaded({
        key,
        buffer,
        contentType: detectImageContentType(absPoster),
      });
      workbookUrlPatches[row.id] = {
        ...(workbookUrlPatches[row.id] ?? {}),
        gcs_poster_url: posterUrl,
      };
    }

    if (!posterUrl) {
      throw new Error(`Resolved empty posterUrl for row ${row.id}`);
    }

    resolvedUrlsById.set(row.id, {
      videoUrl,
      posterUrl,
      ...(previewVideoUrl ? { previewVideoUrl } : {}),
      ...(audioUrl ? { audioUrl, audioSha256 } : {}),
    });
  }

  if (Object.keys(workbookUrlPatches).length > 0) {
    runExcelIo("update-urls", workbookPath, workbookUrlPatches);
    console.log(
      `Updated gcs_video_url / gcs_poster_url in ${toRepoRelativeOrAbsolute(workbookPath)} for ${Object.keys(workbookUrlPatches).length} row(s).`,
    );
  }

  const dbPayload = validation.syncableRows.map((row) =>
    buildExploreReferenceDbRow(row, resolvedUrlsById.get(row.id)),
  );

  const { error: upsertError } = await supabase
    .from("explore_references")
    .upsert(dbPayload, { onConflict: "id" });

  if (upsertError) {
    throw new Error(`Supabase upsert failed: ${upsertError.message}`);
  }

  // Refresh review.html so GCS synced badges reflect newly uploaded rows
  const refreshedData = runExcelIo("read", workbookPath);
  const reviewDir = path.dirname(workbookPath);
  writeFileSync(
    path.join(reviewDir, "review.html"),
    buildLibraryReviewHtml({
      rawRows: refreshedData.rows ?? [],
      workbookDisplayPath: toRepoRelativeOrAbsolute(workbookPath),
      reviewDirAbsolute: reviewDir,
      repoRootAbsolute: process.cwd(),
    }),
    "utf8",
  );

  console.log(
    `\nSync complete: upserted ${dbPayload.length} row(s) into public.explore_references.`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
