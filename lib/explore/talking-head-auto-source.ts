import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  buildPublicStorageUrl,
  headStorageObject,
  isTrustedStorageUrl,
  uploadBufferToStorage,
} from "../storage/storage.ts";
import {
  getHookSourceFrame,
  HookSourceFrameError,
  resolveStartingFrameSource,
  type HookSourceFrame,
} from "./hook-source-frame.ts";
import { TALKING_HEAD_CLEAR_FRAME_OVERRIDES } from "./talking-head-auto-scene.ts";
import { getUnifiedExploreReferenceById } from "./unified-references-db.ts";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const TALKING_HEAD_REF_ID = /^talking-[a-z0-9-]{1,80}$/;
const UNIFIED_LIBRARY_REF_ID = /^[a-z0-9][a-z0-9_-]{1,79}$/;

export function talkingHeadAutoSourceFrameRatio(
  width: number,
  height: number,
): "9:16" | "16:9" | null {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  if (width * 16 === height * 9) return "9:16";
  if (width * 9 === height * 16) return "16:9";
  return width > height ? "16:9" : "9:16";
}

async function resolveDbTalkingHeadAutoSourceFrame(
  referenceId: string,
): Promise<HookSourceFrame | null> {
  const dbRef = await getUnifiedExploreReferenceById(referenceId);
  if (
    !dbRef ||
    dbRef.status !== "published" ||
    dbRef.format !== "talking_head" ||
    !dbRef.poster_url ||
    !isTrustedStorageUrl(dbRef.poster_url)
  ) {
    return null;
  }
  const MAX_POSTER_BYTES = 25 * 1024 * 1024;
  const response = await fetch(dbRef.poster_url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new HookSourceFrameError(
      "Could not load the Talking Head reference poster.",
      503,
    );
  }
  const declared = response.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_POSTER_BYTES)) {
    await response.body?.cancel().catch(() => undefined);
    throw new HookSourceFrameError(
      "The Talking Head reference poster exceeds the allowed size.",
      409,
    );
  }
  const rawBuffer = Buffer.from(await response.arrayBuffer());
  if (!rawBuffer.byteLength || rawBuffer.byteLength > MAX_POSTER_BYTES) {
    throw new HookSourceFrameError(
      "The Talking Head reference poster is empty or too large.",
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
      "The Talking Head reference poster has invalid dimensions.",
      409,
    );
  }
  const frameSha256 = createHash("sha256").update(png).digest("hex");
  return {
    workflow: "talking_head",
    referenceId,
    sourceSha256: dbRef.source_sha256 ?? frameSha256,
    frameSha256,
    frameIndex: 0,
    frameTimeSeconds: 0,
    width: info.width,
    height: info.height,
    png,
  };
}

export async function resolveTalkingHeadAutoSourceFrame(
  referenceId: string,
): Promise<HookSourceFrame> {
  if (!UNIFIED_LIBRARY_REF_ID.test(referenceId)) {
    throw new HookSourceFrameError(
      "Choose a Talking Head video from the reference library.",
      400,
    );
  }
  const isLegacyStaticId = TALKING_HEAD_REF_ID.test(referenceId);
  if (!isLegacyStaticId) {
    const dbFrame = await resolveDbTalkingHeadAutoSourceFrame(referenceId);
    if (!dbFrame) {
      throw new HookSourceFrameError(
        "Choose a Talking Head video from the reference library.",
        400,
      );
    }
    return dbFrame;
  }
  const override = TALKING_HEAD_CLEAR_FRAME_OVERRIDES[referenceId];
  if (override) {
    const source = await resolveStartingFrameSource(referenceId);
    if (
      source.workflow !== "talking_head" ||
      source.videoSha256 !== override.sourceSha256
    ) {
      throw new HookSourceFrameError(
        "This Talking Head reference changed and needs source-frame review.",
        409,
      );
    }
    const png = await readFile(
      join(
        process.cwd(),
        "public/explore/talking-head-frames/v1",
        override.fileName,
      ),
    );
    if (
      png.length < 33 ||
      !png.subarray(0, 8).equals(PNG_SIGNATURE) ||
      png.toString("ascii", 12, 16) !== "IHDR"
    ) {
      throw new HookSourceFrameError(
        "The prepared Talking Head clear frame could not be verified.",
        409,
      );
    }
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    const frameSha256 = createHash("sha256").update(png).digest("hex");
    if (
      width !== override.width ||
      height !== override.height ||
      frameSha256 !== override.frameSha256
    ) {
      throw new HookSourceFrameError(
        "The prepared Talking Head clear frame changed and needs review.",
        409,
      );
    }
    return {
      workflow: "talking_head",
      referenceId,
      sourceSha256: override.sourceSha256,
      frameSha256,
      frameIndex: override.frameIndex,
      frameTimeSeconds: override.frameTimeSeconds,
      width,
      height,
      png,
    };
  }

  try {
    const frame = await getHookSourceFrame(referenceId);
    if (frame.workflow !== "talking_head") {
      throw new HookSourceFrameError(
        "Choose a Talking Head video from the reference library.",
        400,
      );
    }
    return frame;
  } catch (error) {
    const dbFrame = await resolveDbTalkingHeadAutoSourceFrame(referenceId);
    if (dbFrame) return dbFrame;
    throw error;
  }
}

export async function ensureTalkingHeadAutoSourceFrameUrl(
  frame: Pick<HookSourceFrame, "referenceId" | "frameSha256" | "png">,
  storage: {
    headObject?: typeof headStorageObject;
    uploadBuffer?: typeof uploadBufferToStorage;
    buildPublicUrl?: typeof buildPublicStorageUrl;
  } = {},
): Promise<string> {
  const key = `explore/talking-head-auto-source/${frame.referenceId}/${frame.frameSha256}.png`;
  const head = storage.headObject ?? headStorageObject;
  const upload = storage.uploadBuffer ?? uploadBufferToStorage;
  const publicUrl = storage.buildPublicUrl ?? buildPublicStorageUrl;

  const existing = await head({ key }).catch(() => null);
  if (existing && typeof existing.ContentLength === "number" && existing.ContentLength > 0) {
    return publicUrl(key);
  }
  const uploaded = await upload({
    key,
    buffer: frame.png,
    contentType: "image/png",
    cacheControl: "public, max-age=31536000, immutable",
  });
  return uploaded.url;
}
