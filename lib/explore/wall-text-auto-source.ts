import "server-only";

import {
  buildPublicStorageUrl,
  headStorageObject,
  uploadBufferToStorage,
} from "../storage/storage.ts";
import {
  getHookSourceFrame,
  HookSourceFrameError,
  type HookSourceFrame,
} from "./hook-source-frame.ts";

const WALL_TEXT_REF_ID = /^[A-Za-z0-9_-]{1,128}$/;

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
