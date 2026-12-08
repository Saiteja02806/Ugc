import "server-only";
import { Storage } from "@google-cloud/storage";
import { getGoogleServiceAccountCredentials } from "../gcp/credentials.ts";
import { withReadDeadline } from "../http/read-deadline.ts";
import manifest from "./hook-video-bundle-manifest.json" with { type: "json" };
import {
  HOOK_BUNDLE_FILENAME,
  HOOK_BUNDLE_STATE_KEY,
  hookBundleArchiveKey,
  validateBundleItems,
  type BundleStateStore,
} from "./hook-video-bundle.ts";
import { createHookBundleHandlers, type PrebuiltArchiveDownload } from "./hook-video-bundle-api.ts";

const bundleHash = validateBundleItems(manifest.items);
const PREBUILT_ARCHIVE_KEY = hookBundleArchiveKey(bundleHash);
const SIGNED_URL_TTL_MS = 60 * 60 * 1000; // 1 hour so slow connections can pause & resume
const MAX_ARCHIVE_BYTES = 2 * 1024 ** 3;
const STREAM_IDLE_TIMEOUT_MS = 30_000;

function bucket(options: { autoRetry?: boolean } = {}) {
  const name = process.env.GCP_STORAGE_BUCKET?.trim() || process.env.GOOGLE_CLOUD_STORAGE_BUCKET?.trim();
  if (!name) throw new Error("Bundle storage is not configured.");
  const credentials = getGoogleServiceAccountCredentials();
  return new Storage({ ...(credentials ? { credentials } : {}), retryOptions: { autoRetry: options.autoRetry === true },
    projectId: process.env.GCP_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT }).bucket(name);
}

// Server-owned object preconditions are the authority across parallel instances.
// No account details, emails or IP addresses are stored in the counter.
export function createHookBundleStore(stateKey = HOOK_BUNDLE_STATE_KEY): BundleStateStore {
  if (stateKey !== HOOK_BUNDLE_STATE_KEY && !/^resources\/hook-video-bundle\/tests\/[a-f0-9-]{36}\/downloads\.json$/.test(stateKey)) throw new Error("Invalid bundle counter key.");
  return {
    read: () => withReadDeadline(async signal => {
      const file = bucket().file(stateKey);
      const stream = file.createReadStream();
      let generation = "", length = 0;
      const chunks: Buffer[] = [];
      stream.once("response", (response: { headers: Record<string, unknown> }) => { generation = String(response.headers["x-goog-generation"] ?? ""); });
      const abort = () => stream.destroy(new Error("Counter read timed out."));
      signal.addEventListener("abort", abort, { once: true });
      try {
        for await (const chunk of stream) {
          const bytes = Buffer.from(chunk); length += bytes.length;
          if (length > 20_000) throw new Error("Invalid bundle counter size.");
          chunks.push(bytes);
        }
        // Read data and generation from one GET: a competing writer cannot make
        // a metadata-then-download pair observe different object versions.
        if (!/^[1-9][0-9]*$/.test(generation)) throw new Error("Invalid bundle counter generation.");
        return { generation, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown };
      } catch (error) { if (Number((error as { code?: unknown }).code) === 404) return null; throw error; }
      finally { signal.removeEventListener("abort", abort); stream.destroy(); }
    }, undefined, 20_000),
    replace: (generation, value) => withReadDeadline(async () => {
      try {
        await bucket().file(stateKey).save(Buffer.from(JSON.stringify(value)), {
          resumable: false, preconditionOpts: { ifGenerationMatch: generation },
          contentType: "application/json", metadata: { cacheControl: "no-store" },
        });
        return true;
      } catch (error) { if (Number((error as { code?: unknown }).code) === 412) return false; throw error; }
    }, undefined, 20_000),
  };
}
export const hookBundleStore = createHookBundleStore();

/**
 * Verifies the prebuilt, SHA-256-verified ZIP archive in GCS and signs a short-lived
 * V4 download URL so browsers download directly from GCS (with Range/resume and zero
 * serverless streaming timeout risk). Returns `null` only when the prebuilt object has
 * not been uploaded yet (allowing safe fallback to streaming).
 */
export async function prepareHookBundleDownloadUrl(
  signal: AbortSignal,
  options: {
    archiveKey?: string;
    expectedBundleHash?: string;
    expectedVideoCount?: number;
  } = {},
): Promise<PrebuiltArchiveDownload | null> {
  const archiveKey = options.archiveKey ?? PREBUILT_ARCHIVE_KEY;
  const expectedHash = options.expectedBundleHash ?? bundleHash;
  const expectedCount = options.expectedVideoCount ?? manifest.items.length;

  return withReadDeadline(async (bounded) => {
    bounded.throwIfAborted();
    const storage = bucket({ autoRetry: true });
    const file = storage.file(archiveKey);
    let metadata: Record<string, unknown>;
    try {
      const [meta] = await file.getMetadata();
      metadata = (meta ?? {}) as Record<string, unknown>;
    } catch (error) {
      if (Number((error as { code?: unknown }).code) === 404) {
        return null;
      }
      throw error;
    }

    const size = Number(metadata.size);
    const generation = typeof metadata.generation === "string" || typeof metadata.generation === "number"
      ? String(metadata.generation)
      : "";
    const customMeta =
      metadata.metadata && typeof metadata.metadata === "object" && !Array.isArray(metadata.metadata)
        ? (metadata.metadata as Record<string, unknown>)
        : {};
    if (
      !/^[1-9][0-9]*$/.test(generation) ||
      !Number.isSafeInteger(size) ||
      size <= 0 ||
      size > MAX_ARCHIVE_BYTES ||
      customMeta.bundleHash !== expectedHash ||
      Number(customMeta.videoCount) !== expectedCount
    ) {
      throw new Error("Prebuilt Hook bundle archive failed integrity metadata check.");
    }

    bounded.throwIfAborted();
    try {
      const [signedUrl] = await file.getSignedUrl({
        action: "read",
        version: "v4",
        expires: Date.now() + SIGNED_URL_TTL_MS,
        promptSaveAs: HOOK_BUNDLE_FILENAME,
        responseType: "application/zip",
      });
      return signedUrl;
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "SigningError" || /Cannot sign data without/i.test(error.message))
      ) {
        return {
          sizeBytes: size,
          async *open(streamSignal: AbortSignal) {
            const readStream = storage
              .file(archiveKey, { generation })
              .createReadStream();
            const abort = () =>
              readStream.destroy(new Error("Bundle archive download canceled."));
            let idleTimeout = setTimeout(abort, STREAM_IDLE_TIMEOUT_MS);
            const resetIdle = () => {
              clearTimeout(idleTimeout);
              idleTimeout = setTimeout(abort, STREAM_IDLE_TIMEOUT_MS);
            };
            readStream.on("data", resetIdle);
            streamSignal.addEventListener("abort", abort, { once: true });
            if (streamSignal.aborted) abort();
            try {
              for await (const chunk of readStream) {
                yield Buffer.from(chunk);
              }
            } finally {
              clearTimeout(idleTimeout);
              readStream.off("data", resetIdle);
              streamSignal.removeEventListener("abort", abort);
              readStream.destroy();
            }
          },
        };
      }
      throw error;
    }
  }, signal, 15_000);
}

async function prepare(signal: AbortSignal) {
  const storage = bucket({ autoRetry: true });
  const entries = new Array<import("./hook-video-bundle-zip.ts").BundleZipEntry>(manifest.items.length);
  let cursor = 0;
  await withReadDeadline(async () => {
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (cursor < manifest.items.length) {
        signal.throwIfAborted();
        const index = cursor++, item = manifest.items[index];
        const [metadata] = await storage.file(item.key).getMetadata();
        if (!metadata.generation || !Number.isSafeInteger(Number(metadata.size)) || Number(metadata.size) <= 0 || Number(metadata.size) > 64 * 1024 ** 2) throw new Error("A bundle video is unavailable.");
        entries[index] = { ...item, size: Number(metadata.size), open() {
          const stream = storage.file(item.key, { generation: metadata.generation }).createReadStream();
          const abort = () => stream.destroy(new Error("Bundle download canceled."));
          // Reset on every chunk so slow-but-active downloads are not killed mid-file.
          let idleTimeout = setTimeout(abort, STREAM_IDLE_TIMEOUT_MS);
          const resetIdle = () => {
            clearTimeout(idleTimeout);
            idleTimeout = setTimeout(abort, STREAM_IDLE_TIMEOUT_MS);
          };
          stream.on("data", resetIdle);
          signal.addEventListener("abort", abort, { once: true });
          stream.once("close", () => {
            clearTimeout(idleTimeout);
            stream.off("data", resetIdle);
            signal.removeEventListener("abort", abort);
          });
          if (signal.aborted) abort();
          return stream;
        } };
      }
    }));
  }, signal, 30_000);
  return entries;
}

export async function prepareHookBundleClipDownloadUrl(
  clipId: string,
  signal: AbortSignal,
): Promise<{ signedUrl: string; filename: string; videoUrl?: string } | null> {
  const item = manifest.items.find((entry) => entry.id === clipId);
  if (!item) return null;
  const filename = item.name.includes("/") ? item.name.slice(item.name.lastIndexOf("/") + 1) : item.name;
  return withReadDeadline(async (bounded) => {
    bounded.throwIfAborted();
    const storage = bucket({ autoRetry: true });
    const file = storage.file(item.key);
    try {
      const [signedUrl] = await file.getSignedUrl({
        action: "read",
        version: "v4",
        expires: Date.now() + 15 * 60 * 1000,
        promptSaveAs: filename,
        responseType: "video/mp4",
      });
      return { signedUrl, filename };
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "SigningError" || /Cannot sign data without/i.test(error.message)) &&
        typeof item.videoUrl === "string" &&
        item.videoUrl.startsWith("https://storage.googleapis.com/")
      ) {
        return { signedUrl: "", filename, videoUrl: item.videoUrl };
      }
      throw error;
    }
  }, signal, 10_000);
}

export const hookBundleHandlers = createHookBundleHandlers({
  store: hookBundleStore,
  bundleHash,
  videoCount: manifest.items.length,
  prepare,
  prepareDownloadUrl: prepareHookBundleDownloadUrl,
});
