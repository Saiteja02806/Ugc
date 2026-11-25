import { AUDIO_MAX_OUTPUT_BYTES, AUDIO_MODEL_IDS, AudioError, isVoiceEligible, resolveAudioAccount, type AudioAccount, type AudioModel, type AudioVoice } from "./audio-contract.ts";

const BASE = "https://api.elevenlabs.io";
type VoiceRecord = Record<string, unknown> & { voice_id: string; name: string };
export type ElevenLabsCharacterAlignment = {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
};
export type ElevenLabsWordTimestamp = {
  word: string;
  start: number;
  end: number;
};
export type ElevenLabsSpeechWithTimestampsResult = {
  audioBuffer: Buffer;
  durationSeconds: number;
  words: ElevenLabsWordTimestamp[];
  alignment: ElevenLabsCharacterAlignment;
};

/** Converts ElevenLabs character-level alignment into clean word-level timestamps. */
export function extractWordsFromCharacterAlignment(
  alignment: ElevenLabsCharacterAlignment | null | undefined,
): ElevenLabsWordTimestamp[] {
  if (!alignment || !Array.isArray(alignment.characters)) return [];
  const chars = alignment.characters;
  const starts = alignment.character_start_times_seconds ?? [];
  const ends = alignment.character_end_times_seconds ?? [];
  const count = Math.min(chars.length, starts.length, ends.length);
  const words: ElevenLabsWordTimestamp[] = [];
  let current = "";
  let wordStart = -1;
  let wordEnd = 0;

  for (let index = 0; index < count; index += 1) {
    const ch = String(chars[index] ?? "");
    const s = Number(starts[index]);
    const e = Number(ends[index]);
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
    if (/\s/u.test(ch)) {
      if (current) {
        words.push({
          word: current,
          start: Math.max(0, wordStart),
          end: Math.max(wordStart, wordEnd),
        });
        current = "";
        wordStart = -1;
      }
      continue;
    }
    if (!current) wordStart = s;
    current += ch;
    wordEnd = Math.max(wordEnd, e);
  }
  if (current) {
    words.push({
      word: current,
      start: Math.max(0, wordStart),
      end: Math.max(wordStart, wordEnd),
    });
  }
  return words;
}

/**
 * Resolves the exact split timestamp (in seconds) immediately after `charOffset`
 * in the original script sent to ElevenLabs `/with-timestamps`.
 * Places the cut at the midpoint of any inter-sentence pause right after `charOffset`
 * so the clip transition lands on natural breath silence instead of mid-phoneme.
 */
export function findSplitTimestampForCharOffset(
  alignment: ElevenLabsCharacterAlignment | null | undefined,
  charOffset: number,
  totalScriptLength: number,
  totalDurationSeconds: number,
): number {
  const safeDuration = Number.isFinite(totalDurationSeconds) && totalDurationSeconds > 0 ? totalDurationSeconds : 0;
  if (!safeDuration) return 0;
  const clampedOffset = Math.max(0, Math.min(totalScriptLength, Math.floor(charOffset)));
  if (clampedOffset <= 0) return 0;
  if (clampedOffset >= totalScriptLength) return safeDuration;

  const chars = alignment?.characters;
  const starts = alignment?.character_start_times_seconds;
  const ends = alignment?.character_end_times_seconds;
  if (Array.isArray(chars) && Array.isArray(starts) && Array.isArray(ends) && chars.length > 0) {
    const count = Math.min(chars.length, starts.length, ends.length);
    let lastNonSpaceEnd: number | null = null;
    for (let i = Math.min(clampedOffset - 1, count - 1); i >= 0; i -= 1) {
      if (!/\s/u.test(String(chars[i] ?? "")) && Number.isFinite(ends[i])) {
        lastNonSpaceEnd = Number(ends[i]);
        break;
      }
    }
    let nextNonSpaceStart: number | null = null;
    for (let i = Math.max(0, clampedOffset); i < count; i += 1) {
      if (!/\s/u.test(String(chars[i] ?? "")) && Number.isFinite(starts[i])) {
        nextNonSpaceStart = Number(starts[i]);
        break;
      }
    }
    if (lastNonSpaceEnd !== null && nextNonSpaceStart !== null) {
      const mid = nextNonSpaceStart >= lastNonSpaceEnd
        ? (lastNonSpaceEnd + nextNonSpaceStart) / 2
        : lastNonSpaceEnd;
      return Math.min(safeDuration, Math.max(0.1, Math.round(mid * 1000) / 1000));
    }
    if (lastNonSpaceEnd !== null) {
      return Math.min(safeDuration, Math.max(0.1, Math.round(lastNonSpaceEnd * 1000) / 1000));
    }
    if (nextNonSpaceStart !== null) {
      return Math.min(safeDuration, Math.max(0.1, Math.round(nextNonSpaceStart * 1000) / 1000));
    }
  }
  const proportional = (clampedOffset / Math.max(1, totalScriptLength)) * safeDuration;
  return Math.min(safeDuration, Math.max(0.1, Math.round(proportional * 1000) / 1000));
}
/** Server runtimes only. Never import credential access into client components. */
export function getElevenLabsApiKey(environment: Readonly<Record<string, string | undefined>> = process.env): string {
  return environment.ELEVENLABS_VOICE_API_KEY?.trim() || environment.ELEVENLABS_API_KEY?.trim() || environment.elevenlabs_api_key?.trim() || "";
}
export class ElevenLabsError extends AudioError {
  constructor(message: string, status: number, public readonly uncertain = false) { super(message, status, "elevenlabs_error"); }
}
export class ElevenLabsAudio {
  constructor(private readonly key = getElevenLabsApiKey(), private readonly fetcher: typeof fetch = fetch) {}
  async request(path: string, init: RequestInit = {}, timeout = 20000) {
    if (!this.key) throw new AudioError("Audio generation has not been connected yet.", 503, "audio_not_configured");
    let response: Response;
    try { response = await this.fetcher(`${BASE}${path}`, { ...init, redirect: "error", signal: AbortSignal.timeout(timeout), headers: { ...init.headers, "xi-api-key": this.key } }); }
    catch { throw new ElevenLabsError("ElevenLabs could not be reached. Check the generation history before trying again.", 503, init.method === "POST"); }
    if (!response.ok) {
      // Never surface provider payloads, scripts, request headers or credentials.
      const message = response.status === 401 ? "The ElevenLabs API key is invalid." : response.status === 403 ? "This voice or feature is unavailable on the ElevenLabs account." : response.status === 429 ? "ElevenLabs is busy or its allowance has been reached. Try again later." : response.status === 402 ? "The ElevenLabs allowance has been reached." : "ElevenLabs could not complete this request.";
      throw new ElevenLabsError(message, response.status >= 500 ? 503 : response.status, init.method === "POST" && response.status >= 500);
    }
    return response;
  }
  async account(): Promise<AudioAccount> { return resolveAudioAccount(await (await this.request("/v1/user/subscription")).json() as Record<string, unknown>); }
  async models(): Promise<AudioModel[]> {
    const models = await (await this.request("/v1/models")).json() as Array<Record<string, unknown>>;
    return models.filter(m => m.can_do_text_to_speech === true && (AUDIO_MODEL_IDS as readonly unknown[]).includes(m.model_id)).map(m => ({ id: String(m.model_id), name: String(m.name), languages: Array.isArray(m.languages) ? m.languages.map(l => String((l as Record<string, unknown>).language_id)) : [] }));
  }
  async voices(voiceType?: string): Promise<VoiceRecord[]> {
    const voices: VoiceRecord[] = []; let token = ""; const seen = new Set<string>();
    for (let page = 0; page < 20; page++) {
      const params = new URLSearchParams({ page_size: "100", include_custom_rates: "false", include_live_moderated: "false" });
      if (voiceType) params.set("voice_type", voiceType);
      if (token) params.set("next_page_token", token);
      const data = await (await this.request(`/v2/voices?${params}`)).json() as { voices: VoiceRecord[]; has_more?: boolean; next_page_token?: string };
      voices.push(...data.voices);
      if (!data.has_more) return voices;
      if (!data.next_page_token || seen.has(data.next_page_token)) throw new AudioError("The voice catalogue could not be loaded completely.", 503);
      token = data.next_page_token; seen.add(token);
    }
    throw new AudioError("The voice catalogue is too large. Configure a smaller approved selection.", 503);
  }
  async voice(id: string) { return await (await this.request(`/v1/voices/${encodeURIComponent(id)}`)).json() as VoiceRecord; }
  async speech(input: { script: string; voiceId: string; modelId: string; speed: number }) {
    return this.request(`/v1/text-to-speech/${encodeURIComponent(input.voiceId)}/stream?output_format=mp3_44100_128`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: input.script, model_id: input.modelId, voice_settings: { stability: 0.5, similarity_boost: 0.75, speed: input.speed } }) }, 120000);
  }
  async speechWithTimestamps(input: {
    script: string;
    voiceId: string;
    modelId?: string;
    speed?: number;
    stability?: number;
  }): Promise<ElevenLabsSpeechWithTimestampsResult> {
    const modelId = input.modelId && (AUDIO_MODEL_IDS as readonly string[]).includes(input.modelId)
      ? input.modelId
      : "eleven_multilingual_v2";
    const speed = typeof input.speed === "number" && Number.isFinite(input.speed)
      ? Math.min(1.2, Math.max(0.8, input.speed))
      : 1;
    const stability = typeof input.stability === "number" && Number.isFinite(input.stability)
      ? Math.round(Math.min(0.75, Math.max(0.3, input.stability)) * 100) / 100
      : 0.48;
    const response = await this.request(
      `/v1/text-to-speech/${encodeURIComponent(input.voiceId)}/with-timestamps?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: input.script,
          model_id: modelId,
          voice_settings: { stability, similarity_boost: 0.78, speed },
        }),
      },
      120000,
    );
    const payload = (await response.json().catch(() => null)) as {
      audio_base64?: unknown;
      alignment?: ElevenLabsCharacterAlignment | null;
      normalized_alignment?: ElevenLabsCharacterAlignment | null;
    } | null;
    if (!payload || typeof payload.audio_base64 !== "string" || !payload.audio_base64.trim()) {
      throw new ElevenLabsError("ElevenLabs returned an empty audio response.", 502, true);
    }
    const audioBuffer = Buffer.from(payload.audio_base64, "base64");
    if (audioBuffer.byteLength < 64 || audioBuffer.byteLength > AUDIO_MAX_OUTPUT_BYTES) {
      throw new ElevenLabsError("ElevenLabs returned an invalid audio file size.", 502, true);
    }
    const alignment: ElevenLabsCharacterAlignment =
      payload.alignment && Array.isArray(payload.alignment.characters)
        ? payload.alignment
        : payload.normalized_alignment && Array.isArray(payload.normalized_alignment.characters)
          ? payload.normalized_alignment
          : { characters: [], character_start_times_seconds: [], character_end_times_seconds: [] };
    const words = extractWordsFromCharacterAlignment(alignment);
    const lastEnd = alignment.character_end_times_seconds.length
      ? Number(alignment.character_end_times_seconds[alignment.character_end_times_seconds.length - 1])
      : words.length
        ? words[words.length - 1]!.end
        : 0;
    const durationSeconds = Number.isFinite(lastEnd) && lastEnd > 0
      ? Math.round(lastEnd * 1000) / 1000
      : Math.max(1, Math.round((audioBuffer.byteLength / 16000) * 10) / 10);
    return { audioBuffer, durationSeconds, words, alignment };
  }
  async clone(name: string, audio: Blob) {
    const form = new FormData(); form.append("name", name); form.append("files", audio, "reference.mp3");
    return await (await this.request("/v1/voices/add", { method: "POST", body: form }, 120000)).json() as { voice_id: string; requires_verification?: boolean };
  }
  async deleteVoice(id: string) { await this.request(`/v1/voices/${encodeURIComponent(id)}`, { method: "DELETE" }); }
}
export function toAudioVoice(record: VoiceRecord, account: AudioAccount, privateVoice = false): AudioVoice {
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(record.labels as Record<string, unknown> ?? {})) if (typeof value === "string") labels[key] = value;
  let previewUrl: string | null = null;
  try { const url = new URL(String(record.preview_url)); if (url.protocol === "https:") previewUrl = url.toString(); } catch {}
  return { id: record.voice_id, name: record.name, description: typeof record.description === "string" ? record.description : "", previewUrl: privateVoice ? null : previewUrl, labels, category: String(record.category), private: privateVoice, available: isVoiceEligible(record, account) };
}
