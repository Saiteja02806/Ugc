import "server-only";

import { createHash } from "node:crypto";

import {
  buildPublicStorageUrl,
  headStorageObject,
  isTrustedStorageUrl,
  uploadBufferToStorage,
} from "../storage/storage.ts";
import {
  getHookSourceFrame,
  HookSourceFrameError,
  type HookSourceFrame,
} from "./hook-source-frame.ts";
import { getUnifiedExploreReferenceById } from "./unified-references-db.ts";

const WALL_TEXT_REF_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_POSTER_BYTES = 25 * 1024 * 1024;

async function resolveDbWallTextAutoSourceFrame(
  referenceId: string,
  expectedSourceSha256?: string | null,
): Promise<HookSourceFrame | null> {
  const dbRef = await getUnifiedExploreReferenceById(referenceId);
  if (
    !dbRef ||
    dbRef.status !== "published" ||
    dbRef.format !== "wall_text" ||
    !dbRef.poster_url ||
    !isTrustedStorageUrl(dbRef.poster_url)
  ) {
    return null;
  }
  if (expectedSourceSha256 && dbRef.source_sha256 && dbRef.source_sha256 !== expectedSourceSha256) {
    throw new HookSourceFrameError(
      "This Text on screen reference changed. Refresh the library and select it again.",
      409,
    );
  }
  const response = await fetch(dbRef.poster_url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new HookSourceFrameError(
      "Could not load the Text on screen reference poster.",
      503,
    );
  }
  const declared = response.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_POSTER_BYTES)) {
    await response.body?.cancel().catch(() => undefined);
    throw new HookSourceFrameError(
      "The Text on screen reference poster exceeds the allowed size.",
      409,
    );
  }
  const rawBuffer = Buffer.from(await response.arrayBuffer());
  if (!rawBuffer.byteLength || rawBuffer.byteLength > MAX_POSTER_BYTES) {
    throw new HookSourceFrameError(
      "The Text on screen reference poster is empty or too large.",
      409,
    );
  }
  const sharpMod = await import("sharp");
  const sharp = sharpMod.default;
  const { data: png, info } = await sharp(rawBuffer)
    .rotate()
    .png()
    .toBuffer({ resolveWithObject: true });
  if (!info.width || !info.height) {
    throw new HookSourceFrameError(
      "The Text on screen reference poster has invalid dimensions.",
      409,
    );
  }
  const frameSha256 = createHash("sha256").update(png).digest("hex");
  const sourceSha256 = dbRef.source_sha256 ?? frameSha256;
  if (expectedSourceSha256 && sourceSha256 !== expectedSourceSha256) {
    throw new HookSourceFrameError(
      "This Text on screen reference changed. Refresh the library and select it again.",
      409,
    );
  }
  return {
    workflow: "wall_text",
    referenceId,
    sourceSha256,
    frameSha256,
    frameIndex: 0,
    frameTimeSeconds: 0,
    width: info.width,
    height: info.height,
    png,
  };
}

export async function resolveWallTextAutoSourceFrame(
  referenceId: string,
  expectedSourceSha256?: string | null,
): Promise<HookSourceFrame> {
  if (!WALL_TEXT_REF_ID.test(referenceId)) {
    throw new HookSourceFrameError(
      "Choose a Text on screen video from the reference library.",
      400,
    );
  }
  try {
    const frame = await getHookSourceFrame(referenceId);
    if (frame.workflow !== "wall_text") {
      throw new HookSourceFrameError(
        "Choose a Text on screen video from the reference library.",
        400,
      );
    }
    if (expectedSourceSha256 && frame.sourceSha256 !== expectedSourceSha256) {
      throw new HookSourceFrameError(
        "This Text on screen reference changed. Refresh the library and select it again.",
        409,
      );
    }
    return frame;
  } catch (error) {
    if (error instanceof HookSourceFrameError && error.status === 409) {
      throw error;
    }
    const dbFrame = await resolveDbWallTextAutoSourceFrame(referenceId, expectedSourceSha256);
    if (dbFrame) return dbFrame;
    throw error;
  }
}

export async function ensureWallTextAutoSourceFrameUrl(
  frame: Pick<HookSourceFrame, "referenceId" | "frameSha256" | "png">,
  storage: {
    headObject?: typeof headStorageObject;
    uploadBuffer?: typeof uploadBufferToStorage;
    buildPublicUrl?: typeof buildPublicStorageUrl;
  } = {},
): Promise<string> {
  const key = `explore/wall-text-auto-frames/v1/${frame.referenceId}-${frame.frameSha256.slice(0, 16)}.png`;
  const head = storage.headObject ?? headStorageObject;
  const upload = storage.uploadBuffer ?? uploadBufferToStorage;
  const publicUrl = storage.buildPublicUrl ?? buildPublicStorageUrl;

  const existing = await head({ key }).catch(() => null);
  if (existing && typeof existing.ContentLength === "number" && existing.ContentLength > 0) {
    return publicUrl(key);
  }

  const uploaded = await upload({
    buffer: frame.png,
    cacheControl: "public, max-age=31536000, immutable",
    contentType: "image/png",
    key,
  });
  return uploaded.url;
}
