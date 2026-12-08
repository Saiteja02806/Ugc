#!/usr/bin/env node
/**
 * Builds, SHA-256-verifies, tests (Python zipfile.testzip), and uploads the
 * prebuilt Vidmake-Hook-Video-Bundle.zip archive to GCS so /hook-video-bundle
 * downloads stream directly from GCS via V4 signed URLs instead of proxying
 * 254 MB through a serverless function.
 *
 * Usage:
 *   node scripts/build-hook-video-bundle-zip.mjs            # dry-run (build + verify locally, no upload)
 *   node scripts/build-hook-video-bundle-zip.mjs --upload   # build + verify + upload to GCS
 */

import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { Storage } from "@google-cloud/storage";

import { getGoogleServiceAccountCredentials } from "../lib/gcp/credentials.ts";
import {
  HOOK_BUNDLE_FILENAME,
  hookBundleArchiveKey,
  validateBundleItems,
} from "../lib/resources/hook-video-bundle.ts";
import {
  bundleZipSize,
  streamBundleZip,
} from "../lib/resources/hook-video-bundle-zip.ts";

function loadDotEnvIfPresent(filePath) {
  return readFile(filePath, "utf8")
    .then((text) => {
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const eq = line.indexOf("=");
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        if (process.env[key]) continue;
        let value = line.slice(eq + 1).trim();
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }
        process.env[key] = value;
      }
    })
    .catch(() => {});
}

async function main() {
  const shouldUpload = process.argv.includes("--upload");
  const forceOverwrite = process.argv.includes("--force");

  await loadDotEnvIfPresent(".env.local");

  const bucketName =
    process.env.GCP_STORAGE_BUCKET?.trim() ||
    process.env.GOOGLE_CLOUD_STORAGE_BUCKET?.trim() ||
    "ugcsaas-media";
  const projectId =
    process.env.GCP_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    "ugcsaas";
  const credentials = getGoogleServiceAccountCredentials();
  const storage = new Storage({
    ...(credentials ? { credentials } : {}),
    projectId,
    retryOptions: { autoRetry: true },
  });
  const bucket = storage.bucket(bucketName);

  const manifestRaw = await readFile(
    new URL("../lib/resources/hook-video-bundle-manifest.json", import.meta.url),
    "utf8",
  );
  const manifest = JSON.parse(manifestRaw);
  const bundleHash = validateBundleItems(manifest.items);
  const archiveKey = hookBundleArchiveKey(bundleHash);

  console.log(`Bundle videos: ${manifest.items.length}`);
  console.log(`Bundle hash:   ${bundleHash}`);
  console.log(`Target GCS:    gs://${bucketName}/${archiveKey}`);

  const targetFile = bucket.file(archiveKey);
  if (shouldUpload && !forceOverwrite) {
    try {
      const [existingMeta] = await targetFile.getMetadata();
      const custom = existingMeta.metadata ?? {};
      if (
        custom.bundleHash === bundleHash &&
        Number(custom.videoCount) === manifest.items.length &&
        Number(existingMeta.size) > 0
      ) {
        console.log(
          `Already uploaded and verified (${Number(existingMeta.size)} bytes, generation ${existingMeta.generation}). Use --force to overwrite.`,
        );
        return;
      }
    } catch (error) {
      if (Number(error?.code) !== 404) throw error;
    }
  }

  const workDir = await mkdtemp(join(tmpdir(), "hook-bundle-build-"));
  try {
    console.log(`Downloading ${manifest.items.length} source MP4s in parallel to verify SHA-256...`);
    const localEntries = new Array(manifest.items.length);
    let cursor = 0;
    let completed = 0;
    const tDownload = Date.now();
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        while (cursor < manifest.items.length) {
          const idx = cursor++;
          const item = manifest.items[idx];
          const localPath = join(workDir, `${idx}.mp4`);
          const sourceFile = bucket.file(item.key);
          const [meta] = await sourceFile.getMetadata();
          const expectedSize = Number(meta.size);
          if (!Number.isSafeInteger(expectedSize) || expectedSize <= 0) {
            throw new Error(`Invalid size for ${item.name} (${item.key})`);
          }
          for (let attempt = 1; ; attempt++) {
            try {
              await new Promise((resolve, reject) => {
                const hash = createHash("sha256");
                let bytes = 0;
                const rs = sourceFile.createReadStream({ generation: meta.generation });
                const ws = createWriteStream(localPath);
                let idle = setTimeout(() => {
                  rs.destroy(new Error(`Timed out reading ${item.name}`));
                }, 30_000);
                const bump = () => {
                  clearTimeout(idle);
                  idle = setTimeout(() => {
                    rs.destroy(new Error(`Timed out reading ${item.name}`));
                  }, 30_000);
                };
                rs.on("data", (chunk) => {
                  bump();
                  bytes += chunk.length;
                  hash.update(chunk);
                });
                rs.on("error", (err) => {
                  clearTimeout(idle);
                  ws.destroy();
                  reject(err);
                });
                ws.on("error", (err) => {
                  clearTimeout(idle);
                  rs.destroy();
                  reject(err);
                });
                ws.on("finish", () => {
                  clearTimeout(idle);
                  const digest = hash.digest("hex");
                  if (bytes !== expectedSize || digest !== item.sha256) {
                    reject(
                      new Error(
                        `Integrity mismatch on ${item.name}: bytes=${bytes}/${expectedSize}, sha256=${digest}/${item.sha256}`,
                      ),
                    );
                    return;
                  }
                  resolve();
                });
                rs.pipe(ws);
              });
              break;
            } catch (err) {
              if (attempt >= 3) throw err;
            }
          }
          localEntries[idx] = {
            name: item.name,
            size: expectedSize,
            sha256: item.sha256,
            async *open() {
              try {
                for await (const chunk of createReadStream(localPath)) {
                  yield chunk;
                }
              } finally {
                await rm(localPath, { force: true }).catch(() => {});
              }
            },
          };
          completed++;
          if (completed % 25 === 0 || completed === manifest.items.length) {
            console.log(`  Verified ${completed}/${manifest.items.length}`);
          }
        }
      }),
    );
    console.log(
      `All ${manifest.items.length} videos downloaded and SHA-256 verified in ${((Date.now() - tDownload) / 1000).toFixed(1)}s.`,
    );

    const expectedZipBytes = bundleZipSize(localEntries);
    const zipPath = join(workDir, HOOK_BUNDLE_FILENAME);
    console.log(
      `Building ZIP archive (${(expectedZipBytes / (1024 * 1024)).toFixed(2)} MB / ${expectedZipBytes} bytes)...`,
    );

    const zipSha = createHash("sha256");
    let writtenBytes = 0;
    const outStream = createWriteStream(zipPath);
    for await (const chunk of streamBundleZip(localEntries)) {
      zipSha.update(chunk);
      writtenBytes += chunk.length;
      if (!outStream.write(chunk)) {
        await new Promise((resolve, reject) => {
          outStream.once("drain", resolve);
          outStream.once("error", reject);
        });
      }
    }
    await new Promise((resolve, reject) => {
      outStream.once("error", reject);
      outStream.end(resolve);
    });

    const zipSha256 = zipSha.digest("hex");
    const zipStat = await stat(zipPath);
    if (writtenBytes !== expectedZipBytes || zipStat.size !== expectedZipBytes) {
      throw new Error(
        `ZIP size mismatch: written=${writtenBytes}, stat=${zipStat.size}, expected=${expectedZipBytes}`,
      );
    }

    console.log(`Verifying ZIP structure and CRCs with Python zipfile.testzip()...`);
    const pyCheck = spawnSync(
      "python",
      [
        "-c",
        "import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); bad = z.testzip(); assert bad is None, f'Bad CRC: {bad}'; names = z.namelist(); assert len(names) == int(sys.argv[2]), f'Count {len(names)}'; print(f'ZIP_OK entries={len(names)} first={names[0]} last={names[-1]}')",
        zipPath,
        String(manifest.items.length),
      ],
      { encoding: "utf8", timeout: 120_000 },
    );
    if (pyCheck.status !== 0) {
      throw new Error(`Python ZIP verification failed: ${pyCheck.stderr || pyCheck.stdout}`);
    }
    console.log(pyCheck.stdout.trim());
    console.log(`ZIP SHA-256: ${zipSha256}`);

    if (!shouldUpload) {
      console.log("Dry-run complete (no upload). Pass --upload to publish to GCS.");
      return;
    }

    console.log(`Uploading verified archive to gs://${bucketName}/${archiveKey}...`);
    const tUpload = Date.now();
    await bucket.upload(zipPath, {
      destination: archiveKey,
      resumable: true,
      validation: "crc32c",
      metadata: {
        contentType: "application/zip",
        contentDisposition: `attachment; filename="${HOOK_BUNDLE_FILENAME}"`,
        cacheControl: "private, no-store",
        metadata: {
          bundleHash,
          videoCount: String(manifest.items.length),
          zipSha256,
        },
      },
    });
    const [uploadedMeta] = await targetFile.getMetadata();
    if (
      Number(uploadedMeta.size) !== expectedZipBytes ||
      uploadedMeta.metadata?.bundleHash !== bundleHash ||
      Number(uploadedMeta.metadata?.videoCount) !== manifest.items.length
    ) {
      throw new Error("Uploaded GCS archive metadata check failed.");
    }
    console.log(
      `Uploaded successfully in ${((Date.now() - tUpload) / 1000).toFixed(1)}s: ${uploadedMeta.size} bytes, generation=${uploadedMeta.generation}`,
    );
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error("Hook bundle ZIP build failed:", error);
  process.exit(1);
});
