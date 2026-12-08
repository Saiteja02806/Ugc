import { createClient } from "@supabase/supabase-js";
import catalog from "./explore-paired-reference-catalog.json" with { type: "json" };
import wallMoney from "./explore-wall-money-reference-release.json" with { type: "json" };
import { getHookReferenceReleaseItems } from "./explore-hook-reference-release.ts";

export type ExploreReferenceSoundtrack = {
  version: 1;
  referenceId: string;
  audioSha256: string;
  volume: number;
  /** Worker-owned audio base retains speech, edits and timing without the added music. */
  cleanStorageKey?: string;
};

export function getExplorePairedReferences(format?: "hook" | "wall_text") {
  const items = [...(catalog.mediaStatus === "published" ? catalog.items : []), ...getHookReferenceReleaseItems(), ...(wallMoney.mediaStatus === "published" ? wallMoney.items : [])];
  // A new release may reuse a previously published video/audio identity.
  return [...new Map(items.map(item => [item.id, item])).values()].filter(item => !format || item.format === format);
}

export function getExplorePairedReference(id: unknown) {
  return typeof id === "string" ? getExplorePairedReferences().find(item => item.id === id) ?? null : null;
}

export function isSilentExploreReference(reference: unknown): boolean {
  return !!reference && typeof reference === "object" && "audioPolicy" in reference && reference.audioPolicy === "silent";
}

export function getGenerationReferenceSoundtrack(input: Record<string, unknown>) {
  const reference = getExplorePairedReference(input.referenceId);
  if (!reference || input.referenceType !== reference.format || input.exploreFormat !== undefined && input.exploreFormat !== null && input.exploreFormat !== reference.format) return null;
  return reference;
}

const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Stored server provenance only. Audio URLs and storage paths supplied by a client are never used. */
export function getAssetReferenceSoundtrack(metadata: unknown): ExploreReferenceSoundtrack | null {
  const raw = object(metadata), saved = object(object(raw.render).referenceSoundtrack);
  // Explicit sound controls supersede automatic catalogue music, including
  // during later editing of a silent generation or user-requested speech.
  if (typeof raw.generateAudio === "boolean" || typeof object(raw.render).generateAudio === "boolean") return null;
  const reference = getExplorePairedReference(saved.referenceId ?? raw.exploreReferenceId);
  if (!reference) return null;
  // New silent outputs have no soundtrack. Retain explicit historical receipts
  // so already rendered media can still be edited using its original mapping.
  if (!saved.referenceId && isSilentExploreReference(reference)) return null;
  if (saved.referenceId && (saved.version !== 1 || saved.audioSha256 !== reference.audioSha256)) throw new Error("The saved reference audio mapping could not be verified.");
  const volume = saved.volume === undefined ? .2 : saved.volume;
  if (typeof volume !== "number" || !Number.isFinite(volume) || volume < 0 || volume > 1) throw new Error("The saved reference audio volume is invalid.");
  return { version: 1, referenceId: reference.id, audioSha256: reference.audioSha256, volume,
    ...(typeof saved.cleanStorageKey === "string" ? { cleanStorageKey: saved.cleanStorageKey } : {}) };
}

export function referenceAudioBaseStorageKey(assetId: string) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(assetId)) throw new Error("Invalid reference audio base identity.");
  return `explore/finishes/${assetId.toLowerCase()}/audio-base.mp4`;
}

export type DbExploreReferenceAudioRow = {
  id: string;
  format?: string | null;
  workflow_recipe?: string | null;
  status?: string | null;
  audio_url?: string | null;
  audio_sha256?: string | null;
  audio_duration_seconds?: number | null;
};

export type DbExplorePairedReference = {
  id: string;
  format: "hook" | "wall_text" | "talking_head";
  audioUrl: string;
  audioStorageKey: string;
  audioSha256: string;
  audioDurationSeconds?: number;
};

function normalizeBaseUrl(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    return url.toString().replace(/\/$/u, "");
  } catch {
    return null;
  }
}

export function extractPrimaryStorageKeyFromAudioUrl(
  audioUrl: unknown,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  if (typeof audioUrl !== "string" || !audioUrl.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(audioUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    return null;
  }
  const normalizedUrl = parsed.toString();
  const candidates: string[] = [];
  const publicBase = normalizeBaseUrl(env.GCP_STORAGE_PUBLIC_BASE_URL || env.GCS_PUBLIC_BASE_URL);
  if (publicBase) candidates.push(`${publicBase}/`);
  const bucket = (env.GCP_STORAGE_BUCKET || env.GOOGLE_CLOUD_STORAGE_BUCKET)?.trim();
  if (bucket && /^[a-z0-9._-]+$/i.test(bucket)) {
    candidates.push(`https://storage.googleapis.com/${bucket}/`);
  }
  for (const prefix of candidates) {
    if (!normalizedUrl.startsWith(prefix)) continue;
    let key: string;
    try {
      key = decodeURIComponent(normalizedUrl.slice(prefix.length));
    } catch {
      return null;
    }
    if (!key || key.startsWith("/") || key.includes("..") || /[:\\\u0000-\u001f]/u.test(key)) {
      return null;
    }
    return key;
  }
  return null;
}

export function toDbExplorePairedReference(
  row: DbExploreReferenceAudioRow | null | undefined,
  env: Readonly<Record<string, string | undefined>> = process.env,
): DbExplorePairedReference | null {
  if (!row || typeof row.id !== "string" || !row.id.trim()) return null;
  if (row.status !== undefined && row.status !== null && row.status !== "published") return null;
  if (row.workflow_recipe === "hook_vocal") return null;
  if (row.format !== "hook" && row.format !== "wall_text" && row.format !== "talking_head") return null;
  if (typeof row.audio_sha256 !== "string" || !/^[a-f0-9]{64}$/.test(row.audio_sha256)) return null;
  const audioStorageKey = extractPrimaryStorageKeyFromAudioUrl(row.audio_url, env);
  if (!audioStorageKey || typeof row.audio_url !== "string") return null;
  const duration =
    typeof row.audio_duration_seconds === "number" &&
    Number.isFinite(row.audio_duration_seconds) &&
    row.audio_duration_seconds > 0
      ? row.audio_duration_seconds
      : undefined;
  return {
    id: row.id.trim(),
    format: row.format,
    audioUrl: row.audio_url.trim(),
    audioStorageKey,
    audioSha256: row.audio_sha256,
    ...(duration !== undefined ? { audioDurationSeconds: duration } : {}),
  };
}

export function resolveDbAssetReferenceSoundtrack(
  metadata: unknown,
  dbReference: DbExplorePairedReference | null,
): ExploreReferenceSoundtrack | null {
  if (!dbReference) return null;
  const raw = object(metadata), saved = object(object(raw.render).referenceSoundtrack);
  if (typeof raw.generateAudio === "boolean" || typeof object(raw.render).generateAudio === "boolean") return null;
  const candidateId = saved.referenceId ?? raw.exploreReferenceId;
  if (typeof candidateId !== "string" || candidateId !== dbReference.id) return null;
  if (saved.referenceId && (saved.version !== 1 || saved.audioSha256 !== dbReference.audioSha256)) {
    throw new Error("The saved reference audio mapping could not be verified.");
  }
  const volume = saved.volume === undefined ? .2 : saved.volume;
  if (typeof volume !== "number" || !Number.isFinite(volume) || volume < 0 || volume > 1) {
    throw new Error("The saved reference audio volume is invalid.");
  }
  return {
    version: 1,
    referenceId: dbReference.id,
    audioSha256: dbReference.audioSha256,
    volume,
    ...(typeof saved.cleanStorageKey === "string" ? { cleanStorageKey: saved.cleanStorageKey } : {}),
  };
}

/**
 * Optional async fallback to `public.explore_references` for DB-backed references
 * absent from the static JSON catalog. Gracefully returns `null` if Supabase is
 * unconfigured (e.g. unit tests) or the table/row is unavailable.
 */
export async function lookupExploreReferenceSoundtrackFromDb(
  referenceId: unknown,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<DbExplorePairedReference | null> {
  if (typeof referenceId !== "string" || !referenceId.trim()) return null;
  const url = env.SUPABASE_URL?.trim() || env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db
      .from("explore_references")
      .select("id,format,workflow_recipe,status,audio_url,audio_sha256,audio_duration_seconds")
      .eq("id", referenceId.trim())
      .eq("status", "published")
      .maybeSingle();
    if (error || !data) return null;
    return toDbExplorePairedReference(data as DbExploreReferenceAudioRow, env);
  } catch {
    return null;
  }
}
