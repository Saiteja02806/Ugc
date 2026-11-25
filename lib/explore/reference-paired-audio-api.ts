import "server-only";

import { requireAIStudioProUser } from "@/lib/ai-studio/server-access";
import { FirebaseAuthRequestError } from "@/lib/firebase/server-auth";
import { buildPublicStorageUrl, isTrustedStorageUrl } from "@/lib/storage/storage";
import {
  getExplorePairedReference,
  isSilentExploreReference,
} from "@/worker/src/lib/explore-reference-soundtrack";
import { getUnifiedExploreReferenceById } from "./unified-references-db";

const MAX_BYTES = 25 * 1024 ** 2;
const REFERENCE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,79}$/i;
const AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
};

const json = (error: string, status: number) =>
  Response.json(
    { ok: false, error },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        Vary: "Authorization",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );

export type ResolvedPairedReferenceAudio = {
  referenceId: string;
  audioUrl: string;
  title: string;
  durationSeconds: number;
  loopable: boolean;
};

/**
 * Resolves a published Hook/Wall reference's verified paired background audio URL
 * strictly from server catalogs (`public.explore_references` or static paired releases).
 * Never accepts or proxies client-supplied URLs.
 */
export async function resolvePairedReferenceAudioById(
  referenceId: string,
): Promise<ResolvedPairedReferenceAudio | null> {
  const trimmed = referenceId.trim();
  if (!REFERENCE_ID_PATTERN.test(trimmed)) return null;

  const dbRow = await getUnifiedExploreReferenceById(trimmed);
  if (
    dbRow &&
    dbRow.status === "published" &&
    dbRow.format !== "talking_head" &&
    dbRow.workflow_recipe !== "hook_vocal" &&
    dbRow.audio_url &&
    typeof dbRow.audio_duration_seconds === "number" &&
    Number.isFinite(dbRow.audio_duration_seconds) &&
    dbRow.audio_duration_seconds > 0 &&
    dbRow.audio_duration_seconds <= 600
  ) {
    return {
      referenceId: dbRow.id,
      audioUrl: dbRow.audio_url,
      title: dbRow.audio_title ?? `${dbRow.title} · Original audio`,
      durationSeconds: dbRow.audio_duration_seconds,
      loopable: true,
    };
  }

  const staticRef = getExplorePairedReference(trimmed);
  if (
    staticRef &&
    !isSilentExploreReference(staticRef) &&
    typeof staticRef.audioStorageKey === "string" &&
    staticRef.audioStorageKey.trim() &&
    typeof staticRef.audioDurationSeconds === "number" &&
    Number.isFinite(staticRef.audioDurationSeconds) &&
    staticRef.audioDurationSeconds > 0 &&
    staticRef.audioDurationSeconds <= 600
  ) {
    return {
      referenceId: staticRef.id,
      audioUrl: buildPublicStorageUrl(staticRef.audioStorageKey),
      title: staticRef.audioTitle || "Reference audio",
      durationSeconds: staticRef.audioDurationSeconds,
      loopable: true,
    };
  }

  return null;
}

function sanitizeHeaderTitle(title: string): string {
  return title
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120) || "Reference audio";
}

/**
 * Authenticated, bounded GCP read for a Hook/Wall reference's extracted background audio.
 * The browser previews it seamlessly across Hook + Demo and saves an owned snapshot on export.
 */
export async function handleExploreReferenceAudio(request: Request) {
  try {
    await requireAIStudioProUser(request);
    const params = new URL(request.url).searchParams;
    const keys = [...params.keys()];
    const referenceId = params.get("referenceId")?.trim() ?? "";
    if (keys.length !== 1 || keys[0] !== "referenceId" || !REFERENCE_ID_PATTERN.test(referenceId)) {
      return json("Provide a valid referenceId.", 400);
    }

    const track = await resolvePairedReferenceAudioById(referenceId);
    if (!track) {
      return json("This reference does not have paired background audio.", 404);
    }

    let url: URL;
    try {
      url = new URL(track.audioUrl);
    } catch {
      return json("Paired reference audio URL is invalid.", 503);
    }

    if (
      url.protocol !== "https:" ||
      (url.hostname !== "storage.googleapis.com" &&
        !url.hostname.endsWith(".storage.googleapis.com")) ||
      !isTrustedStorageUrl(url.href)
    ) {
      return json("Reference audio must be served from approved GCP storage.", 503);
    }

    const response = await fetch(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
    const contentType =
      response.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase() ?? "";
    if (!response.ok || !response.body || !AUDIO_EXTENSIONS[contentType]) {
      await response.body?.cancel();
      return json("Could not load this reference's background audio.", 503);
    }

    const length = response.headers.get("Content-Length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_BYTES)) {
      await response.body?.cancel();
      return json("Reference audio exceeds the upload limit.", 503);
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.byteLength;
        if (size > MAX_BYTES) {
          return json("Reference audio exceeds the upload limit.", 503);
        }
        chunks.push(next.value);
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }

    if (!size) {
      return json("The reference audio file is empty.", 503);
    }

    const ext = AUDIO_EXTENSIONS[contentType];
    return new Response(Buffer.concat(chunks), {
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(size),
        "Content-Disposition": `attachment; filename="reference-${track.referenceId}.${ext}"`,
        "Cache-Control": "no-store",
        Vary: "Authorization",
        "X-Content-Type-Options": "nosniff",
        "X-Explore-Music-Loopable": String(track.loopable),
        "X-Explore-Music-Title": sanitizeHeaderTitle(track.title),
      },
    });
  } catch (error) {
    if (error instanceof FirebaseAuthRequestError) {
      return json(error.message, error.status);
    }
    return json("Reference background audio could not be loaded.", 503);
  }
}
