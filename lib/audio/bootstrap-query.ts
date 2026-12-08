"use client";

import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import type { AudioVoice } from "@/worker/src/lib/audio-contract";
import { mergeTalkingHeadVoiceCatalogue } from "@/worker/src/lib/curated-ugc-voices";

export const AUDIO_BOOTSTRAP_STALE_TIME_MS = 5 * 60_000;
export const AUDIO_BOOTSTRAP_GC_TIME_MS = 30 * 60_000;

export type TalkingHeadVoiceBootstrapData = {
  voices: AudioVoice[];
  canGenerate: boolean;
  availabilityMessage: string | null;
  catalogueSource: "account" | "public-preview" | null;
};

export const DEFAULT_CURATED_VOICE_BOOTSTRAP: TalkingHeadVoiceBootstrapData = {
  voices: mergeTalkingHeadVoiceCatalogue([], {
    canGenerate: true,
    catalogueSource: "account",
  }),
  canGenerate: true,
  availabilityMessage: null,
  catalogueSource: "account",
};

export function getTalkingHeadVoiceBootstrapQueryKey(
  ownerId: string | null,
  reloadTick = 0,
) {
  return ["talking-head-voice-bootstrap", ownerId ?? "signed-out", reloadTick] as const;
}

export async function fetchTalkingHeadVoiceBootstrap(
  ownerId: string,
  options?: { refresh?: boolean; signal?: AbortSignal },
): Promise<TalkingHeadVoiceBootstrapData> {
  const token = await getCurrentUserIdToken(ownerId);
  if (!token) {
    throw new Error("Sign in to load your voices.");
  }
  const response = await fetch(
    options?.refresh ? "/api/audio/bootstrap?refresh=1" : "/api/audio/bootstrap",
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: options?.signal,
    },
  );
  const data = (await response.json().catch(() => null)) as {
    voices?: AudioVoice[];
    canGenerate?: boolean;
    message?: string | null;
    catalogueSource?: "account" | "public-preview";
    error?: string;
  } | null;

  if (!response.ok || !Array.isArray(data?.voices)) {
    throw new Error(data?.error || "Could not load voices from the voice service.");
  }

  const rawUsable = data.voices.filter(
    (item) => item && typeof item.id === "string" && item.id.trim().length > 0,
  );
  const canGenerate = data.canGenerate !== false;
  const catalogueSource = data.catalogueSource ?? null;
  const voices = mergeTalkingHeadVoiceCatalogue(rawUsable, {
    canGenerate,
    catalogueSource,
  });

  return {
    voices,
    canGenerate,
    catalogueSource,
    availabilityMessage:
      typeof data.message === "string" && data.message.trim().length > 0
        ? data.message.trim()
        : null,
  };
}
