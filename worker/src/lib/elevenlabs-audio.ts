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

const SAME_LENGTH_TTS_PRONUNCIATION_RULES: ReadonlyArray<{ pattern: RegExp; spoken: string }> = [
  // ElevenLabs spells mixed-case "SaaS" / "PaaS" / "FaaS" letter-by-letter ("S-A-A-S")
  // unless normalized to lowercase phonetic form. Exact same character length preserves
  // 1-to-1 character alignment offsets so captions keep "SaaS" cleanly spelled.
  { pattern: /\bsaas\b/giu, spoken: "sass" },
  { pattern: /\bPaaS\b/gu, spoken: "pass" },
  { pattern: /\bFaaS\b/gu, spoken: "fass" },
];

/**
 * Normalizes known mispronounced tech acronyms (e.g. `SaaS` -> `sass`) for ElevenLabs
 * speech synthesis while preserving exact string length and character indices so captions
 * and split-alignment timestamps still display the original spelling (`SaaS`).
 */
export function prepareTtsPronunciationScript(script: string): {
  ttsText: string;
  displayText: string;
  replacements: Array<{ start: number; end: number; display: string }>;
} {
  let ttsText = script;
  const replacements: Array<{ start: number; end: number; display: string }> = [];
  for (const rule of SAME_LENGTH_TTS_PRONUNCIATION_RULES) {
    ttsText = ttsText.replace(rule.pattern, (match, offset: number) => {
      if (match.length === rule.spoken.length) {
        replacements.push({ start: offset, end: offset + match.length, display: match });
        return rule.spoken;
      }
      return match;
    });
  }
  return { ttsText, displayText: script, replacements };
}

/** Restores exact original display spelling (e.g. `SaaS`) onto TTS character alignment without shifting timings. */
export function restoreDisplayAlignmentFromTts(
  alignment: ElevenLabsCharacterAlignment,
  replacements: ReadonlyArray<{ start: number; end: number; display: string }>,
): ElevenLabsCharacterAlignment {
  if (!replacements.length || !Array.isArray(alignment.characters) || !alignment.characters.length) {
    return alignment;
  }
  const characters = [...alignment.characters];
  for (const rep of replacements) {
    if (rep.end > characters.length) continue;
    const expectedLen = rep.end - rep.start;
    if (expectedLen !== rep.display.length) continue;
    for (let i = 0; i < expectedLen; i += 1) {
      characters[rep.start + i] = rep.display[i]!;
    }
  }
  return {
    ...alignment,
    characters,
  };
}

const INLINE_AUDIO_CUE_RE = /\[[a-z][a-z\s-]{0,39}\]/iu;
const CALM_DELIVERY_RE = /\b(?:calm|steady|intimate|relaxed|gentle|soothing|earnest|warm)\b/u;
const DEADPAN_DELIVERY_RE = /\b(?:deadpan|monotone|flat|matter-of-fact|dry|no emotion|neutral)\b/u;
const WHISPER_DELIVERY_RE = /\b(?:whisper|whispered|hushed|quiet secret)\b/u;
const CURIOUS_DELIVERY_RE = /\b(?:curious|discovery|wait|question|secret|wonder)\b/u;
const FRUSTRATED_DELIVERY_RE = /\b(?:frustrat\w*|annoy\w*|sobbing|crying|exhausted|skeptic\w*)\b/iu;
const HIGH_ENERGY_DELIVERY_RE = /\b(?:excited|energetic|urgent|hot-take|fast-paced|animated|punchy|enthusiastic|hyped|stunned|amazed)\b/u;
const NEGATED_HIGH_ENERGY_RE = /\b(?:not|never|no|avoid|don't be)\s+(?:excited|energetic|urgent|animated|loud|fast-paced|hyper|hyped)\b/u;
const DELIVERY_TRANSITION_SPLIT_RE = /\b(?:shifting into|flips into|turning into|transitions? into)\b/iu;

/**
 * Injects 1-3 restrained, audio-only ElevenLabs v3/v4 UGC emotion cues (e.g. `[excited]`,
 * `[amazed]`, `[curious]`, `[warmly]`) strictly into the TTS payload while recording an exact
 * `ttsToDisplayIndex` map back to `displayText` so returned timestamps project onto the clean
 * script with `0.000s` drift and zero `[tag]` leakage in captions or script fields.
 */
export function prepareExpressiveV4TtsScript(
  script: string,
  options?: { deliveryStyle?: string },
): {
  ttsText: string;
  displayText: string;
  ttsToDisplayIndex: Array<number | null>;
  injectedCues: string[];
} {
  const prepared = prepareTtsPronunciationScript(script);
  const displayText = prepared.displayText;
  const baseTts = prepared.ttsText;
  const identityMap = (): Array<number | null> =>
    Array.from({ length: baseTts.length }, (_, idx) => idx);

  if (!baseTts.trim() || INLINE_AUDIO_CUE_RE.test(displayText)) {
    return {
      ttsText: baseTts,
      displayText,
      ttsToDisplayIndex: identityMap(),
      injectedCues: [],
    };
  }

  const style = (options?.deliveryStyle ?? "").toLowerCase();
  const transitionMatch = DELIVERY_TRANSITION_SPLIT_RE.exec(style);
  const openingClause = transitionMatch ? style.slice(0, transitionMatch.index).trim() : style;
  const laterClause = transitionMatch
    ? style.slice(transitionMatch.index + transitionMatch[0].length).trim()
    : "";

  const openingDeadpan = DEADPAN_DELIVERY_RE.test(openingClause);
  const laterDeadpan = laterClause ? DEADPAN_DELIVERY_RE.test(laterClause) : openingDeadpan;
  if (openingDeadpan && laterDeadpan) {
    return {
      ttsText: baseTts,
      displayText,
      ttsToDisplayIndex: identityMap(),
      injectedCues: [],
    };
  }

  const openingNegatedHigh = NEGATED_HIGH_ENERGY_RE.test(openingClause);
  const openingWhisper = WHISPER_DELIVERY_RE.test(openingClause);
  const openingCalm = CALM_DELIVERY_RE.test(openingClause) || openingNegatedHigh;
  const openingCurious = CURIOUS_DELIVERY_RE.test(openingClause);
  const openingFrustrated = FRUSTRATED_DELIVERY_RE.test(openingClause);
  const openingHigh = !openingNegatedHigh && !openingFrustrated && HIGH_ENERGY_DELIVERY_RE.test(openingClause);

  const laterScope = laterClause || openingClause;
  const laterNegatedHigh = NEGATED_HIGH_ENERGY_RE.test(laterScope);
  const laterWhisper = WHISPER_DELIVERY_RE.test(laterScope);
  const laterCalm = CALM_DELIVERY_RE.test(laterScope) || laterNegatedHigh;
  const laterFrustrated = FRUSTRATED_DELIVERY_RE.test(laterScope);
  const laterHigh = !laterNegatedHigh && !laterFrustrated && HIGH_ENERGY_DELIVERY_RE.test(laterScope);
  const laterRestrained = (laterCalm && !laterHigh) || (openingDeadpan && !laterHigh);

  // Locate sentence starts in `displayText` (using clean leading non-whitespace offsets).
  const sentenceStarts: number[] = [];
  const firstNonSpace = displayText.search(/\S/u);
  if (firstNonSpace >= 0) {
    sentenceStarts.push(firstNonSpace);
  }
  const boundaryRe = /[.!?]+(?:\s+|$)/gu;
  let match: RegExpExecArray | null;
  while ((match = boundaryRe.exec(displayText)) !== null) {
    const nextIdx = match.index + match[0].length;
    if (nextIdx < displayText.length && /\S/u.test(displayText[nextIdx]!)) {
      sentenceStarts.push(nextIdx);
    }
  }

  const insertions = new Map<number, string>();
  if (sentenceStarts.length > 0) {
    const firstStart = sentenceStarts[0]!;
    const firstEnd = sentenceStarts[1] ?? displayText.length;
    const firstSentence = displayText.slice(firstStart, firstEnd).trim();
    const openingCue = openingDeadpan
      ? null
      : openingWhisper
        ? "[whispers]"
        : openingFrustrated
          ? null
          : openingCalm && !openingHigh
            ? "[warmly]"
            : openingCurious || /\?$/u.test(firstSentence) || /^(?:wait|did you|have you|ever wonder|why do)/iu.test(firstSentence)
              ? "[curious]"
              : "[excited]";
    if (openingCue) {
      insertions.set(firstStart, openingCue);
    }

    if (sentenceStarts.length >= 2 && displayText.length >= 75 && !laterDeadpan) {
      const midIdx = Math.floor(sentenceStarts.length / 2);
      const midStart = sentenceStarts[midIdx]!;
      const midEnd = sentenceStarts[midIdx + 1] ?? displayText.length;
      const midSentence = displayText.slice(midStart, midEnd);
      const isReveal = /\b(?:cents|seconds|minute|instant|free|million|viral|just|literally|zero|automatic)\b|!/iu.test(midSentence);
      const midCue = laterWhisper
        ? "[softly]"
        : laterRestrained || laterFrustrated
          ? "[conversational]"
          : isReveal
            ? "[amazed]"
            : "[conversational]";
      if (midStart !== firstStart) {
        insertions.set(midStart, midCue);
      }
    }

    if (sentenceStarts.length >= 4 && displayText.length >= 180 && !laterDeadpan && !laterFrustrated) {
      const lastStart = sentenceStarts[sentenceStarts.length - 1]!;
      const closeCue = laterWhisper
        ? "[whispers]"
        : laterRestrained
          ? "[warmly]"
          : "[enthusiastic]";
      if (!insertions.has(lastStart)) {
        insertions.set(lastStart, closeCue);
      }
    }
  }

  let ttsText = "";
  const ttsToDisplayIndex: Array<number | null> = [];
  const injectedCues: string[] = [];
  for (let i = 0; i < baseTts.length; i += 1) {
    const cue = insertions.get(i);
    if (cue) {
      const prefix = `${cue} `;
      ttsText += prefix;
      injectedCues.push(cue);
      for (let k = 0; k < prefix.length; k += 1) {
        ttsToDisplayIndex.push(null);
      }
    }
    ttsText += baseTts[i]!;
    ttsToDisplayIndex.push(i);
  }

  return { ttsText, displayText, ttsToDisplayIndex, injectedCues };
}

/**
 * Projects ElevenLabs TTS character alignment back onto the exact clean `displayText`
 * character grid (exact length `displayText.length`, original spelling like `SaaS`, and
 * zero injected `[tag]` characters) so split/beat-sync boundaries stay `0.000s` drift-free.
 */
export function projectTtsAlignmentToDisplayScript(
  rawAlignment: ElevenLabsCharacterAlignment | null | undefined,
  displayText: string,
  ttsToDisplayIndex: ReadonlyArray<number | null>,
): ElevenLabsCharacterAlignment {
  const displayChars = Array.from(displayText);
  const displayLen = displayChars.length;
  if (!displayLen || !rawAlignment || !Array.isArray(rawAlignment.characters) || !rawAlignment.characters.length) {
    return {
      characters: [],
      character_start_times_seconds: [],
      character_end_times_seconds: [],
    };
  }

  const rawChars = rawAlignment.characters;
  const rawStarts = rawAlignment.character_start_times_seconds ?? [];
  const rawEnds = rawAlignment.character_end_times_seconds ?? [];
  const rawCount = Math.min(rawChars.length, rawStarts.length, rawEnds.length);

  const starts = new Array<number>(displayLen).fill(Number.NaN);
  const ends = new Array<number>(displayLen).fill(Number.NaN);

  if (rawCount === ttsToDisplayIndex.length) {
    for (let i = 0; i < rawCount; i += 1) {
      const dispIdx = ttsToDisplayIndex[i];
      if (dispIdx === null || dispIdx === undefined || dispIdx < 0 || dispIdx >= displayLen) {
        continue;
      }
      const s = Number(rawStarts[i]);
      const e = Number(rawEnds[i]);
      if (Number.isFinite(s) && Number.isFinite(e)) {
        starts[dispIdx] = s;
        ends[dispIdx] = Math.max(s, e);
      }
    }
  } else {
    // Fallback when ElevenLabs normalized alignment differs in length from ttsText:
    // strip bracketed audio tags from rawAlignment and forward-align spoken chars onto displayText.
    const cleanRaw: Array<{ ch: string; start: number; end: number }> = [];
    for (let i = 0; i < rawCount; i += 1) {
      const ch = String(rawChars[i] ?? "");
      if (ch === "[") {
        let closing = -1;
        const maxLookahead = Math.min(rawCount - 1, i + 48);
        for (let j = i + 1; j <= maxLookahead; j += 1) {
          const nextCh = String(rawChars[j] ?? "");
          if (nextCh === "[") break;
          if (nextCh === "]") {
            closing = j;
            break;
          }
        }
        if (closing > i + 1) {
          const inner = rawChars.slice(i + 1, closing).join("").trim();
          if (/^[a-z][a-z\s-]{0,39}$/iu.test(inner)) {
            i = closing;
            // Skip single trailing space injected after the cue tag
            if (i + 1 < rawCount && /\s/u.test(String(rawChars[i + 1] ?? ""))) {
              i += 1;
            }
            continue;
          }
        }
      }
      const s = Number(rawStarts[i]);
      const e = Number(rawEnds[i]);
      if (Number.isFinite(s) && Number.isFinite(e)) {
        cleanRaw.push({ ch, start: s, end: Math.max(s, e) });
      }
    }

    if (cleanRaw.length === displayLen) {
      for (let i = 0; i < displayLen; i += 1) {
        starts[i] = cleanRaw[i]!.start;
        ends[i] = cleanRaw[i]!.end;
      }
    } else if (cleanRaw.length > 0) {
      let rawCursor = 0;
      for (let d = 0; d < displayLen && rawCursor < cleanRaw.length; d += 1) {
        const dCh = displayChars[d]!.toLowerCase();
        const rCh = cleanRaw[rawCursor]!.ch.toLowerCase();
        if (dCh === rCh || (/\s/u.test(dCh) && /\s/u.test(rCh))) {
          starts[d] = cleanRaw[rawCursor]!.start;
          ends[d] = cleanRaw[rawCursor]!.end;
          rawCursor += 1;
        } else {
          // Bounded lookahead in cleanRaw for minor normalization shifts
          let matchedAt = -1;
          const maxAhead = Math.min(cleanRaw.length - 1, rawCursor + 8);
          for (let probe = rawCursor + 1; probe <= maxAhead; probe += 1) {
            if (cleanRaw[probe]!.ch.toLowerCase() === dCh) {
              matchedAt = probe;
              break;
            }
          }
          if (matchedAt >= 0) {
            starts[d] = cleanRaw[matchedAt]!.start;
            ends[d] = cleanRaw[matchedAt]!.end;
            rawCursor = matchedAt + 1;
          } else {
            const proportionalIdx = Math.min(
              cleanRaw.length - 1,
              Math.floor((d / Math.max(1, displayLen - 1)) * (cleanRaw.length - 1)),
            );
            starts[d] = cleanRaw[proportionalIdx]!.start;
            ends[d] = cleanRaw[proportionalIdx]!.end;
          }
        }
      }
    }
  }

  // Fill any missing slots monotonically from neighbor spoken timestamps so length === displayLen.
  let firstFinite = -1;
  for (let i = 0; i < displayLen; i += 1) {
    if (Number.isFinite(starts[i]) && Number.isFinite(ends[i])) {
      firstFinite = i;
      break;
    }
  }
  if (firstFinite < 0) {
    return {
      characters: [],
      character_start_times_seconds: [],
      character_end_times_seconds: [],
    };
  }
  for (let i = 0; i < firstFinite; i += 1) {
    starts[i] = starts[firstFinite]!;
    ends[i] = starts[firstFinite]!;
  }
  for (let i = firstFinite + 1; i < displayLen; i += 1) {
    if (!Number.isFinite(starts[i]) || !Number.isFinite(ends[i])) {
      const prevEnd = ends[i - 1]!;
      starts[i] = prevEnd;
      ends[i] = prevEnd;
    }
  }

  return {
    characters: displayChars,
    character_start_times_seconds: starts,
    character_end_times_seconds: ends,
  };
}

/**
 * Converts ElevenLabs character-level alignment into clean word-level timestamps,
 * stripping inline v3/v4 audio performance tags (e.g. `[excited]`, `[amazed]`, `[laughs]`)
 * so burned captions display spoken words only.
 */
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

  const flushCurrent = () => {
    if (!current) return;
    words.push({
      word: current,
      start: Math.max(0, wordStart),
      end: Math.max(wordStart, wordEnd),
    });
    current = "";
    wordStart = -1;
  };

  for (let index = 0; index < count; index += 1) {
    const ch = String(chars[index] ?? "");
    // Skip inline ElevenLabs v3/v4 audio tags like `[excited]` or `[short pause]`
    // when a matching `]` closes a short non-nested bracketed cue.
    if (ch === "[") {
      let closing = -1;
      const maxLookahead = Math.min(count - 1, index + 48);
      for (let j = index + 1; j <= maxLookahead; j += 1) {
        const nextCh = String(chars[j] ?? "");
        if (nextCh === "[") break;
        if (nextCh === "]") {
          closing = j;
          break;
        }
      }
      if (closing > index + 1) {
        const inner = chars.slice(index + 1, closing).join("").trim();
        if (/^[a-z][a-z\s-]{0,39}$/iu.test(inner)) {
          flushCurrent();
          index = closing;
          continue;
        }
      }
    }

    const s = Number(starts[index]);
    const e = Number(ends[index]);
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
    if (/\s/u.test(ch)) {
      flushCurrent();
      continue;
    }
    if (!current) wordStart = s;
    current += ch;
    wordEnd = Math.max(wordEnd, e);
  }
  flushCurrent();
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
  async speech(input: { script: string; voiceId: string; modelId: string; speed: number; style?: number }) {
    const { ttsText } = prepareTtsPronunciationScript(input.script);
    const isExpressiveV3V4 = input.modelId === "eleven_v4" || input.modelId === "eleven_v4_turbo" || input.modelId === "eleven_v3";
    const supportsStyle = input.modelId === "eleven_multilingual_v2";
    const style = typeof input.style === "number" && Number.isFinite(input.style)
      ? Math.round(Math.min(0.75, Math.max(0, input.style)) * 100) / 100
      : 0.35;
    return this.request(`/v1/text-to-speech/${encodeURIComponent(input.voiceId)}/stream?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: ttsText,
        model_id: input.modelId,
        voice_settings: {
          stability: isExpressiveV3V4 ? 0.15 : 0.42,
          similarity_boost: 0.78,
          speed: input.speed,
          ...(supportsStyle ? { style, use_speaker_boost: true } : {}),
        },
      }),
    }, 120000);
  }
  async speechWithTimestamps(input: {
    script: string;
    voiceId: string;
    modelId?: string;
    speed?: number;
    stability?: number;
    style?: number;
    expressiveCues?: boolean;
    deliveryStyle?: string;
  }): Promise<ElevenLabsSpeechWithTimestampsResult> {
    const modelId = input.modelId && (AUDIO_MODEL_IDS as readonly string[]).includes(input.modelId)
      ? input.modelId
      : "eleven_v4";
    const isExpressiveV3V4 = modelId === "eleven_v4" || modelId === "eleven_v4_turbo" || modelId === "eleven_v3";
    const speed = typeof input.speed === "number" && Number.isFinite(input.speed)
      ? Math.min(1.2, Math.max(0.8, input.speed))
      : 1;
    const minStability = isExpressiveV3V4 ? 0 : 0.25;
    const maxStability = isExpressiveV3V4 ? 1 : 0.75;
    const defaultStability = isExpressiveV3V4 ? 0.15 : 0.38;
    const stability = typeof input.stability === "number" && Number.isFinite(input.stability)
      ? Math.round(Math.min(maxStability, Math.max(minStability, input.stability)) * 100) / 100
      : defaultStability;
    const supportsStyle = modelId === "eleven_multilingual_v2";
    const style = typeof input.style === "number" && Number.isFinite(input.style)
      ? Math.round(Math.min(0.75, Math.max(0, input.style)) * 100) / 100
      : 0.38;
    const useExpressiveCues = input.expressiveCues === true && isExpressiveV3V4;
    const expressivePrepared = useExpressiveCues
      ? prepareExpressiveV4TtsScript(input.script, { deliveryStyle: input.deliveryStyle })
      : null;
    const prepared = expressivePrepared ? null : prepareTtsPronunciationScript(input.script);
    const ttsTextToSend = expressivePrepared ? expressivePrepared.ttsText : prepared!.ttsText;
    const response = await this.request(
      `/v1/text-to-speech/${encodeURIComponent(input.voiceId)}/with-timestamps?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: ttsTextToSend,
          model_id: modelId,
          voice_settings: {
            stability,
            similarity_boost: 0.78,
            speed,
            ...(supportsStyle ? { style, use_speaker_boost: true } : {}),
          },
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
    const rawAlignment: ElevenLabsCharacterAlignment =
      payload.alignment && Array.isArray(payload.alignment.characters)
        ? payload.alignment
        : payload.normalized_alignment && Array.isArray(payload.normalized_alignment.characters)
          ? payload.normalized_alignment
          : { characters: [], character_start_times_seconds: [], character_end_times_seconds: [] };
    const alignment = expressivePrepared
      ? projectTtsAlignmentToDisplayScript(
          rawAlignment,
          expressivePrepared.displayText,
          expressivePrepared.ttsToDisplayIndex,
        )
      : restoreDisplayAlignmentFromTts(rawAlignment, prepared!.replacements);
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
