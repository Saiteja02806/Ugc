import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  buildPublicStorageUrl,
  headStorageObject,
  uploadBufferToStorage,
} from "../storage/storage.ts";
import {
  getHookSourceFrame,
  HookSourceFrameError,
  resolveStartingFrameSource,
  type HookSourceFrame,
} from "./hook-source-frame.ts";
import { TALKING_HEAD_CLEAR_FRAME_OVERRIDES } from "./talking-head-auto-scene.ts";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const TALKING_HEAD_REF_ID = /^talking-[a-z0-9-]{1,80}$/;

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

export async function resolveTalkingHeadAutoSourceFrame(
  referenceId: string,
): Promise<HookSourceFrame> {
  if (!TALKING_HEAD_REF_ID.test(referenceId)) {
    throw new HookSourceFrameError(
      "Choose a Talking Head video from the reference library.",
      400,
    );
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

  const frame = await getHookSourceFrame(referenceId);
  if (frame.workflow !== "talking_head") {
    throw new HookSourceFrameError(
      "Choose a Talking Head video from the reference library.",
      400,
    );
  }
  return frame;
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
