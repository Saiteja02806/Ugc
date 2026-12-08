import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  ElevenLabsAudio,
  ElevenLabsError,
  findSplitTimestampForCharOffset,
  type ElevenLabsCharacterAlignment,
  type ElevenLabsSpeechWithTimestampsResult,
  type ElevenLabsWordTimestamp,
} from "./elevenlabs-audio.js";
import { AudioError } from "./audio-contract.js";
import { probeAudio } from "./audio-media.js";
import { downloadAudioToBuffer, downloadVideoToBuffer } from "./download-video.js";
import { buildTalkingHeadAutoStage2Prompt } from "./talking-head-auto-prompt.js";
import { getVideoPromptCharacterLimit } from "./video-prompt-policy.js";
import { lookupExploreReferenceSoundtrackFromDb } from "./explore-reference-soundtrack.js";
import {
  assertProviderOperationCanContinue,
  createGenerationRequestFingerprint,
  persistProviderSubmissionFailure,
  ProviderImageResponseError,
  ProviderInsufficientCreditsError,
  ProviderOperationTerminalError,
  ProviderRequestNotSubmittedError,
  toProviderPollingRetry,
} from "./generation-provider.js";
import { isProviderBalanceFailure } from "./provider-balance.js";
import type { SupabaseJobStore } from "./supabase.js";
import { RetryableJobError } from "../retryable-job-error.js";
import { generateHeyGenAvatar6VideoBuffer } from "./heygen-avatar-video.js";
import {
  buildCutoutGreenScreenCacheKey,
  buildCutoutNeutralBackdropCacheKey,
  buildReferenceScenePortraitCacheKey,
  buildSettingScenePortraitCacheKey,
  CUTOUT_AVATAR_6_CALM_PROMPT,
  CUTOUT_AVATAR_6_PROMPT,
  DEFAULT_AVATAR_6_PROMPT,
  detectImageMimeFromMagicBytes,
  generateCutoutGreenScreenPortraitBuffer,
  generateCutoutNeutralBackdropPortraitBuffer,
  generateOpenRouterAvatar6VideoBuffer,
  generateTalkingHeadSettingPortraitBuffer,
  inferAvatarMotionExpressiveness,
  type TalkingHeadSceneSetting,
} from "./openrouter-avatar-video.js";
export { inferAvatarMotionExpressiveness } from "./openrouter-avatar-video.js";
import {
  createScribeTranscriptionProvider,
  resolveScribeElevenLabsApiKey,
} from "../subtitles/elevenlabs-provider.js";
import { resolveOwnedPrivateMediaUrl } from "./private-media.js";
import {
  generateReapiMotionControlVideoBuffer,
  generateReapiTalkingHeadSceneFrameBuffer,
  MOTION_CONTROL_MIN_DRIVING_SECONDS,
  padShortMotionControlVideo,
  trimMotionControlVideo,
} from "./reapi-motion-control.js";
import { generateReapiVideoBuffer } from "./reapi-video.js";
import {
  getStoredObject,
  uploadBufferToStorage,
  type downloadStoredObjectBuffer,
} from "./storage.js";
import {
  composeCutoutAvatarExplainer,
  composeSeamlessTalkAndDemo,
  extractSourceMotionSegment,
  extractVideoSpeechAudioForCutout,
  inspectGreenScreenImageBuffer,
  inspectNeutralBackdropImageBuffer,
  normalizeAvatarBackgroundSlotDurations,
  normalizeCutoutPortraitToPng,
  probeMediaDurationSeconds,
  sliceAudioSegment,
  type AvatarCaptionStyle,
  type AvatarCompositorBackgroundSegment,
  type CutoutCompositorLayout,
  type CutoutTextOverlayBeat,
} from "./talking-head-avatar-compositor.js";
import { readMp4DurationSeconds } from "./video-reference-input.js";
import type { BackgroundJobRow } from "../types.js";
import type { WorkerJobContext } from "../jobs/index.js";

export type TalkingHeadAvatarMode = "full" | "talk_demo" | "sandwich" | "cutout";
export type TalkingHeadDemoAudioMode = "voiceover" | "original";
export type CutoutStyle = "talking" | "silent_reaction";
export type SilentReactionCutoutModel = "wan_3_0" | "kling_3_0" | "seedance_2_5";
export type TalkingHeadDemoVideoModel = "seedance_2_5" | "wan_3_0" | "kling_4_0" | "magi_2";

export type TalkingHeadAvatarBackgroundInput = {
  assetId: string;
  url: string;
  kind: "image" | "video";
  durationSeconds?: number;
  trimStartSec?: number;
  trimEndSec?: number;
  playbackSpeed?: number;
  scriptLine?: string;
};

export type TalkingHeadSourceMotionSegment = {
  role: "hook" | "outro";
  startSec: number;
  endSec: number;
};

export type TalkingHeadAvatarJobInput = {
  version: 1;
  mode: TalkingHeadAvatarMode;
  useSourceAudioMotion?: true;
  sourceVideoUrl?: string;
  sourceMotionSegments?: TalkingHeadSourceMotionSegment[];
  demoAudioMode?: TalkingHeadDemoAudioMode;
  cutoutStyle?: CutoutStyle;
  cutoutGestureCue?: string;
  reactionMotionPrompt?: string;
  reactionDurationSeconds?: number;
  cutoutEndsAtSplit?: boolean;
  reactionModel?: SilentReactionCutoutModel;
  textOverlayBeats?: CutoutTextOverlayBeat[];
  usePairedAudio?: boolean;
  voiceId: string;
  voiceModelId: string;
  voiceSpeed: number;
  hookScript: string;
  demoScript?: string;
  outroScript?: string;
  cutoutLayout: CutoutCompositorLayout;
  cutoutOutline?: boolean;
  burnCaptions: boolean;
  captionStyle?: AvatarCaptionStyle;
  deliveryStyle?: string;
  referenceScenePrompt?: string;
  variantLabel?: string;
  variantAngle?: string;
  maxTotalSeconds?: number;
  referenceId?: string;
  sourceSha256?: string;
  frameSha256?: string;
  sourceFrameUrl?: string;
  sceneSetting?: TalkingHeadSceneSetting;
  backgroundMedia: TalkingHeadAvatarBackgroundInput[];
};

export type TalkingHeadAvatarJobOptions = {
  generateReapiVideo?: typeof generateReapiVideoBuffer;
  generateReapiMotionControl?: typeof generateReapiMotionControlVideoBuffer;
  generateReapiTalkingHeadSceneFrame?: typeof generateReapiTalkingHeadSceneFrameBuffer;
  lookupSoundtrackFromDb?: typeof lookupExploreReferenceSoundtrackFromDb;
  downloadStoredObject?: typeof downloadStoredObjectBuffer;
  getStoredObjectFn?: typeof getStoredObject;
  uploadBufferToStorageFn?: typeof uploadBufferToStorage;
  composeCutout?: typeof composeCutoutAvatarExplainer;
  composeTalkDemoFn?: typeof composeSeamlessTalkAndDemo;
  generateCutoutPortrait?: typeof generateCutoutGreenScreenPortraitBuffer;
  generateCutoutNeutralPortrait?: typeof generateCutoutNeutralBackdropPortraitBuffer;
  extractVideoSpeechFn?: typeof extractVideoSpeechAudioForCutout;
  transcribeCutoutSpeechFn?: (
    wavBuffer: Buffer,
    durationMs: number,
  ) => Promise<ElevenLabsWordTimestamp[]>;
  downloadImageBytesFn?: (url: string) => Promise<{ buffer: Buffer; mimeType: string }>;
  downloadSourceVideoFn?: (url: string) => Promise<Buffer>;
  downloadBackgroundSegmentsFn?: () => Promise<AvatarCompositorBackgroundSegment[]>;
  probeMediaDurationFn?: typeof probeMediaDurationSeconds;
};

const MAX_IMAGE_DOWNLOAD_BYTES = 25 * 1024 * 1024;
const MAX_VIDEO_DOWNLOAD_BYTES = 200 * 1024 * 1024;

function cleanSection(text?: string): string {
  return typeof text === "string" ? text.replace(/\s+/gu, " ").trim() : "";
}

/** Matches web estimator (~2.8 words/sec adjusted by voiceSpeed) for worker-side duration safety caps. */
export function estimateTalkingHeadAvatarSpeechSeconds(params: {
  mode: TalkingHeadAvatarMode;
  hookScript: string;
  demoScript?: string;
  outroScript?: string;
  demoAudioMode?: TalkingHeadDemoAudioMode;
  voiceSpeed?: number;
}): number {
  const safeSpeed =
    typeof params.voiceSpeed === "number" &&
    Number.isFinite(params.voiceSpeed) &&
    params.voiceSpeed >= 0.8 &&
    params.voiceSpeed <= 1.2
      ? params.voiceSpeed
      : 1;
  const estimatePart = (text?: string) => {
    const cleaned = cleanSection(text);
    if (!cleaned) return 0;
    const words = cleaned.split(/\s+/u).filter(Boolean).length;
    return Math.round(((Math.ceil((words * 25) / 7) / 10) / safeSpeed) * 10) / 10;
  };
  const skipDemoSpeech =
    (params.mode === "talk_demo" || params.mode === "sandwich") &&
    params.demoAudioMode === "original";
  const hookSec = estimatePart(params.hookScript);
  const demoSec = params.mode === "full" || skipDemoSpeech ? 0 : estimatePart(params.demoScript);
  const outroSec = params.mode === "sandwich" ? estimatePart(params.outroScript) : 0;
  return Math.round((hookSec + demoSec + outroSec) * 10) / 10;
}

export function resolveTalkingHeadDemoClipDurationSeconds(
  model: TalkingHeadDemoVideoModel,
  script: string,
  voiceSpeed?: number,
): number {
  const minSeconds = model === "seedance_2_5" ? 4 : 3;
  const cleaned = cleanSection(script);
  if (!cleaned) return minSeconds;
  const est = estimateTalkingHeadAvatarSpeechSeconds({
    mode: "full",
    hookScript: cleaned,
    voiceSpeed,
  });
  return Math.max(minSeconds, Math.min(15, Math.ceil(est)));
}

export function composeTalkingHeadAvatarSpokenScript(avatar: {
  mode: TalkingHeadAvatarMode;
  hookScript: string;
  demoScript?: string;
  outroScript?: string;
  demoAudioMode?: TalkingHeadDemoAudioMode;
}): string {
  const skipDemoSpeech =
    (avatar.mode === "talk_demo" || avatar.mode === "sandwich") &&
    avatar.demoAudioMode === "original";
  const hook = cleanSection(avatar.hookScript);
  const demo = avatar.mode === "full" || skipDemoSpeech ? "" : cleanSection(avatar.demoScript);
  const outro = avatar.mode === "sandwich" ? cleanSection(avatar.outroScript) : "";
  return [hook, demo, outro].filter(Boolean).join(" ").trim();
}

function normalizeScriptWithOffsets(text: string): {
  norm: string;
  origStartOf: number[];
  origEndOf: number[];
} {
  let norm = "";
  const origStartOf: number[] = [];
  const origEndOf: number[] = [];
  let i = 0;
  const len = text.length;
  while (i < len && /\s/u.test(text[i]!)) i += 1;
  while (i < len) {
    if (/\s/u.test(text[i]!)) {
      const wsStart = i;
      while (i < len && /\s/u.test(text[i]!)) i += 1;
      if (i < len) {
        norm += " ";
        origStartOf.push(wsStart);
        origEndOf.push(i);
      }
    } else {
      const lower = text[i]!.toLowerCase();
      for (const ch of lower) {
        norm += ch;
        origStartOf.push(i);
        origEndOf.push(i + 1);
      }
      i += 1;
    }
  }
  return { norm, origStartOf, origEndOf };
}

function absorbTrailingPunctuation(text: string, endIndex: number): number {
  let idx = endIndex;
  while (idx < text.length && /[.,!?;:)"'”’\]»]/u.test(text[idx]!)) {
    idx += 1;
  }
  return idx;
}

type ScriptWordToken = {
  token: string;
  origStart: number;
  origEnd: number;
};

function tokenizeWordsWithOffsets(text: string): ScriptWordToken[] {
  const tokens: ScriptWordToken[] = [];
  const regex = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const token = match[0].toLowerCase().replace(/’/gu, "'");
    const origEnd = absorbTrailingPunctuation(text, match.index + match[0].length);
    tokens.push({ token, origStart: match.index, origEnd });
  }
  return tokens;
}

const WORD_CHAR_RE = /[\p{L}\p{N}]/u;

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && WORD_CHAR_RE.test(ch));
}

function isApostrophe(ch: string | undefined): boolean {
  return ch === "'" || ch === "’";
}

function findWordBoundedSubstring(haystack: string, needle: string, searchStart: number): number {
  if (!needle.length || searchStart >= haystack.length) return -1;
  const startsWithWord = isWordChar(needle[0]);
  const endsWithWord = isWordChar(needle[needle.length - 1]);
  let cursor = searchStart;
  while (cursor <= haystack.length - needle.length) {
    const pos = haystack.indexOf(needle, cursor);
    if (pos < 0) return -1;
    const prevCh = pos > 0 ? haystack[pos - 1] : undefined;
    const prevPrevCh = pos > 1 ? haystack[pos - 2] : undefined;
    const nextCh = pos + needle.length < haystack.length ? haystack[pos + needle.length] : undefined;
    const nextNextCh =
      pos + needle.length + 1 < haystack.length ? haystack[pos + needle.length + 1] : undefined;
    const leftBlocked =
      startsWithWord && (isWordChar(prevCh) || (isApostrophe(prevCh) && isWordChar(prevPrevCh)));
    const rightBlocked =
      endsWithWord && (isWordChar(nextCh) || (isApostrophe(nextCh) && isWordChar(nextNextCh)));
    if (!leftBlocked && !rightBlocked) {
      return pos;
    }
    cursor = pos + 1;
  }
  return -1;
}

function countLineWords(line?: string): number {
  const cleaned = cleanSection(line);
  if (!cleaned) return 1;
  const tokens = tokenizeWordsWithOffsets(cleaned);
  return Math.max(1, tokens.length || cleaned.split(/\s+/u).length);
}

/**
 * Resolves exact per-beat slot durations (in seconds) for background segments that carry
 * `scriptLine` annotations against the ElevenLabs master script character alignment:
 * - Walks sequentially through `fullScript` matching each normalized `scriptLine`
 *   (case-insensitive whitespace-collapsed exact word-bounded match, with word-token match
 *   fallback for punctuation edits and proportional word-count fallback for unmatched lines).
 * - Gives blank `scriptLine` beats a fair proportional share instead of collapsing them to
 *   a 400ms flash when neighboring filled beats consume adjacent script text.
 * - Maps each beat boundary through `findSplitTimestampForCharOffset` so transitions
 *   land on natural inter-sentence pauses.
 * - Guarantees strictly positive (`>= 0.4s` when `totalDurationSec >= 0.4 * N`),
 *   contiguous slots that sum cleanly to `totalDurationSec` with `0.000s` drift.
 */
export function resolveBackgroundBeatSlotDurations(params: {
  segments: ReadonlyArray<{ scriptLine?: string }>;
  fullScript: string;
  alignment: ElevenLabsCharacterAlignment | null | undefined;
  totalDurationSec: number;
  /** Optional master-alignment window when matching a sub-section (e.g. demoScript inside hook+demo+outro). */
  masterWindow?: {
    masterCharOffset: number;
    masterScriptLength: number;
    masterDurationSec: number;
    windowStartSec: number;
  };
}): number[] | null {
  const { segments, fullScript, alignment, totalDurationSec, masterWindow } = params;
  if (!segments.length || !Number.isFinite(totalDurationSec) || totalDurationSec <= 0) {
    return null;
  }
  const cleanedLines = segments.map((seg) => cleanSection(seg.scriptLine));
  const hasAnyScriptLine = cleanedLines.some((line) => line.length > 0);
  if (!hasAnyScriptLine) {
    return null;
  }

  const totalMs = Math.max(1, Math.round(totalDurationSec * 1000));
  if (segments.length === 1) {
    return [totalMs / 1000];
  }

  const normalized = normalizeScriptWithOffsets(fullScript);
  const scriptTokens = tokenizeWordsWithOffsets(fullScript);
  const anchors: Array<{ start: number; end: number } | null> = segments.map(() => null);

  let origCursor = 0;
  for (let idx = 0; idx < segments.length; idx += 1) {
    const cleanedLine = cleanedLines[idx]!;
    if (!cleanedLine) continue;

    // Tier 1: exact case-insensitive collapsed-whitespace word-bounded match from cursor.
    const normLine = cleanedLine.toLowerCase();
    let normSearchStart = normalized.norm.length;
    for (let k = 0; k < normalized.origStartOf.length; k += 1) {
      if (normalized.origStartOf[k]! >= origCursor) {
        normSearchStart = k;
        break;
      }
    }
    const exactNormPos = findWordBoundedSubstring(normalized.norm, normLine, normSearchStart);
    if (exactNormPos >= 0) {
      const start = normalized.origStartOf[exactNormPos]!;
      const rawEnd = normalized.origEndOf[exactNormPos + normLine.length - 1]!;
      const end = absorbTrailingPunctuation(fullScript, rawEnd);
      anchors[idx] = { start, end };
      origCursor = end;
      continue;
    }

    // Tier 2: punctuation-tolerant word-token sequence match starting at/after origCursor.
    const lineTokens = tokenizeWordsWithOffsets(cleanedLine);
    if (lineTokens.length > 0) {
      let tokenSearchStart = scriptTokens.length;
      for (let t = 0; t < scriptTokens.length; t += 1) {
        if (scriptTokens[t]!.origStart >= origCursor) {
          tokenSearchStart = t;
          break;
        }
      }
      for (let t = tokenSearchStart; t + lineTokens.length <= scriptTokens.length; t += 1) {
        let allMatch = true;
        for (let j = 0; j < lineTokens.length; j += 1) {
          if (scriptTokens[t + j]!.token !== lineTokens[j]!.token) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          const start = scriptTokens[t]!.origStart;
          const end = scriptTokens[t + lineTokens.length - 1]!.origEnd;
          anchors[idx] = { start, end };
          origCursor = end;
          break;
        }
      }
    }
  }

  const n = segments.length;
  const scriptLen = Math.max(1, fullScript.length);
  const isBlank = cleanedLines.map((line) => line.length === 0);
  const filledWordCounts = cleanedLines
    .filter((line) => line.length > 0)
    .map((line) => countLineWords(line));
  const avgFilledWords = Math.max(
    1,
    Math.round(
      filledWordCounts.reduce((sum, count) => sum + count, 0) / Math.max(1, filledWordCounts.length),
    ),
  );
  const weights = cleanedLines.map((line) => (line.length > 0 ? countLineWords(line) : avgFilledWords));
  const boundaryChars: number[] = new Array<number>(n - 1).fill(0);

  const distributeRange = (startSeg: number, endSegInclusive: number, charStart: number, charEnd: number) => {
    const safeStart = Math.max(0, Math.min(scriptLen, charStart));
    const safeEnd = Math.max(safeStart, Math.min(scriptLen, charEnd));
    let totalWeight = 0;
    for (let i = startSeg; i <= endSegInclusive; i += 1) {
      totalWeight += weights[i]!;
    }
    let accWeight = 0;
    for (let i = startSeg; i < endSegInclusive; i += 1) {
      accWeight += weights[i]!;
      boundaryChars[i] = Math.round(safeStart + ((safeEnd - safeStart) * accWeight) / Math.max(1, totalWeight));
    }
  };

  const matchedIndices: number[] = [];
  for (let i = 0; i < n; i += 1) {
    if (anchors[i] !== null) matchedIndices.push(i);
  }

  if (matchedIndices.length === 0) {
    distributeRange(0, n - 1, 0, scriptLen);
  } else {
    const firstMatch = matchedIndices[0]!;
    if (firstMatch > 0) {
      const firstStart = anchors[firstMatch]!.start;
      boundaryChars[firstMatch - 1] = firstStart;
      if (firstMatch > 1) {
        distributeRange(0, firstMatch - 1, 0, firstStart);
      }
    }

    for (let m = 0; m < matchedIndices.length - 1; m += 1) {
      const a = matchedIndices[m]!;
      const b = matchedIndices[m + 1]!;
      if (b === a + 1) {
        boundaryChars[a] = anchors[b]!.start;
      } else {
        const gapStart = anchors[a]!.end;
        const gapEnd = Math.max(gapStart, anchors[b]!.start);
        boundaryChars[a] = gapStart;
        boundaryChars[b - 1] = gapEnd;
        if (b - a > 2) {
          distributeRange(a + 1, b - 1, gapStart, gapEnd);
        }
      }
    }

    const lastMatch = matchedIndices[matchedIndices.length - 1]!;
    if (lastMatch < n - 1) {
      const lastEnd = anchors[lastMatch]!.end;
      boundaryChars[lastMatch] = lastEnd;
      if (lastMatch < n - 2) {
        distributeRange(lastMatch + 1, n - 1, lastEnd, scriptLen);
      }
    }
  }

  // Enforce non-decreasing character boundaries before mapping to timestamps.
  for (let k = 1; k < boundaryChars.length; k += 1) {
    if (boundaryChars[k]! < boundaryChars[k - 1]!) {
      boundaryChars[k] = boundaryChars[k - 1]!;
    }
  }

  const safeTotal = totalMs / 1000;
  const minSlotMs = Math.min(400, Math.max(1, Math.floor(totalMs / n)));
  const boundMs: number[] = new Array<number>(n + 1).fill(0);
  boundMs[0] = 0;
  boundMs[n] = totalMs;
  for (let k = 1; k < n; k += 1) {
    const splitSec = masterWindow
      ? Math.max(
          0,
          Math.min(
            safeTotal,
            findSplitTimestampForCharOffset(
              alignment,
              masterWindow.masterCharOffset + boundaryChars[k - 1]!,
              masterWindow.masterScriptLength,
              masterWindow.masterDurationSec,
            ) - masterWindow.windowStartSec,
          ),
        )
      : findSplitTimestampForCharOffset(
          alignment,
          boundaryChars[k - 1]!,
          fullScript.length,
          safeTotal,
        );
    boundMs[k] = Math.round(splitSec * 1000);
  }

  // Protect blank scriptLine beats from collapsing to a 400ms flash when adjacent filled
  // beats match back-to-back with no unmatched text between them: allocate each starved
  // blank beat a proportional share (totalMs / n) and scale remaining beats cleanly.
  const rawDurationsMs = Array.from({ length: n }, (_, i) => Math.max(0, boundMs[i + 1]! - boundMs[i]!));
  const fairShareMs = totalMs / n;
  const starvedBlankFlags = rawDurationsMs.map(
    (durMs, i) => Boolean(isBlank[i]) && durMs < fairShareMs * 0.5,
  );
  const starvedBlankCount = starvedBlankFlags.filter(Boolean).length;
  if (starvedBlankCount > 0 && starvedBlankCount < n) {
    const blankTargetMs = fairShareMs;
    const remainingBudgetMs = Math.max(0, totalMs - blankTargetMs * starvedBlankCount);
    const nonStarvedRawSum = rawDurationsMs.reduce(
      (sum, durMs, i) => (starvedBlankFlags[i] ? sum : sum + durMs),
      0,
    );
    const nonStarvedCount = n - starvedBlankCount;
    const adjustedMs = rawDurationsMs.map((durMs, i) => {
      if (starvedBlankFlags[i]) return blankTargetMs;
      if (nonStarvedRawSum > 0) return (durMs / nonStarvedRawSum) * remainingBudgetMs;
      return remainingBudgetMs / Math.max(1, nonStarvedCount);
    });
    let cumulative = 0;
    for (let k = 1; k < n; k += 1) {
      cumulative += adjustedMs[k - 1]!;
      boundMs[k] = Math.round(cumulative);
    }
    boundMs[n] = totalMs;
  }

  // Two-pass monotonic clamp in integer milliseconds:
  // guarantees every slot >= minSlotMs and exact telescoping sum === totalMs (0.000s drift).
  for (let k = 1; k < n; k += 1) {
    boundMs[k] = Math.max(boundMs[k]!, boundMs[k - 1]! + minSlotMs);
  }
  for (let k = n - 1; k >= 1; k -= 1) {
    boundMs[k] = Math.min(boundMs[k]!, boundMs[k + 1]! - minSlotMs);
  }

  const slotDurations: number[] = [];
  for (let i = 0; i < n; i += 1) {
    slotDurations.push((boundMs[i + 1]! - boundMs[i]!) / 1000);
  }
  return slotDurations;
}

/**
 * Attaches beat-synced slot durations to Cutout background segments.
 * Multi-beat sequences hold their final frame instead of looping awkwardly mid-beat,
 * whereas a single-beat background clip (`segments.length === 1`) loops naturally so
 * a 5s demo video behind a 20s script doesn't freeze for 15s.
 */
export function applyBeatSyncToBackgroundSegments<T extends object>(
  segments: T[],
  beatSlotDurations: number[] | null,
): Array<T & { targetSlotDurationSec?: number; holdInsteadOfLoop?: boolean }> {
  if (!beatSlotDurations || beatSlotDurations.length !== segments.length) {
    return segments;
  }
  const holdShortBeat = segments.length > 1;
  return segments.map((seg, idx) => ({
    ...seg,
    targetSlotDurationSec: beatSlotDurations[idx]!,
    holdInsteadOfLoop: holdShortBeat,
  }));
}

function composeMasterScript(avatar: TalkingHeadAvatarJobInput): {
  fullScript: string;
  demoText: string;
  hookEndCharIndex: number;
  demoStartCharIndex: number | null;
  demoEndCharIndex: number | null;
} {
  const hook = cleanSection(avatar.hookScript);
  const demo = avatar.mode === "full" ? "" : cleanSection(avatar.demoScript);
  const outro = avatar.mode === "sandwich" ? cleanSection(avatar.outroScript) : "";
  if (!demo && !outro) {
    return {
      fullScript: hook,
      demoText: "",
      hookEndCharIndex: hook.length,
      demoStartCharIndex: null,
      demoEndCharIndex: null,
    };
  }
  const demoStartCharIndex = demo ? (hook ? hook.length + 1 : 0) : null;
  if (!outro) {
    const fullScript = [hook, demo].filter(Boolean).join(" ").trim();
    return {
      fullScript,
      demoText: demo,
      hookEndCharIndex: hook.length,
      demoStartCharIndex,
      demoEndCharIndex: fullScript.length,
    };
  }
  const hookAndDemo = [hook, demo].filter(Boolean).join(" ").trim();
  const fullScript = `${hookAndDemo} ${outro}`.trim();
  return {
    fullScript,
    demoText: demo,
    hookEndCharIndex: hook.length,
    demoStartCharIndex,
    demoEndCharIndex: hookAndDemo.length,
  };
}

async function downloadImageBytes(url: string): Promise<{ buffer: Buffer; mimeType: string }> {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) {
    throw new Error(`Could not download image reference (HTTP ${response.status}).`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.byteLength || buffer.byteLength > MAX_IMAGE_DOWNLOAD_BYTES) {
    throw new Error("Image reference size is unsupported.");
  }
  return { buffer, mimeType: detectImageMimeFromMagicBytes(buffer) };
}

async function downloadCachedUrlBuffer(url: string, maxBytes: number): Promise<Buffer> {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    throw new Error(`Could not read cached artifact (HTTP ${response.status}).`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.byteLength || buffer.byteLength > maxBytes) {
    throw new Error("Cached artifact size is invalid.");
  }
  return buffer;
}

function extensionForMime(mimeType: string, kind: "image" | "video"): string {
  if (kind === "video") {
    if (mimeType === "video/quicktime") return "mov";
    if (mimeType === "video/webm") return "webm";
    return "mp4";
  }
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

export function detectVideoContainerExtension(buffer: Buffer): "mp4" | "mov" | "webm" {
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return "webm";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString("ascii") === "ftyp" &&
    buffer.subarray(8, 10).toString("ascii") === "qt"
  ) {
    return "mov";
  }
  return "mp4";
}

const STABILITY_TRANSITION_SPLIT_RE =
  /\b(?:shifting into|flips into|turning into|transitions? into)\b/u;

export function inferElevenLabsStabilityFromDeliveryStyle(deliveryStyle?: string): number {
  const full = (deliveryStyle ?? "").toLowerCase().trim();
  if (!full) return 0.48;
  const transitionMatch = STABILITY_TRANSITION_SPLIT_RE.exec(full);
  const s = transitionMatch ? full.slice(0, transitionMatch.index).trim() || full : full;
  if (/\bdeadpan\b/u.test(s)) return 0.58;
  const negatedHigh = /\b(?:not|never|no|avoid|don't be)\s+(?:excited|energetic|urgent|animated|loud|fast-paced|hyper)\b/u.test(s);
  const hasHigh =
    !negatedHigh &&
    /\b(?:excited|energetic|urgent|stunned|shocked|amazed|animated|punchy|enthusiastic|expressive|hot-take|fast-paced|upbeat|fast)\b/u.test(s);
  const hasCalm =
    /\b(?:calm|whisper|steady|intimate|warm|earnest|relaxed|dry|deadpan|matter-of-fact|gentle)\b/u.test(s);
  if (hasHigh && hasCalm) return 0.48;
  if (hasHigh) return 0.38;
  if (hasCalm) return 0.58;
  return 0.48;
}

/** Maps delivery tone into ElevenLabs v2 `style` expressiveness so UGC voices sound lively and natural. */
export function inferElevenLabsStyleFromDeliveryStyle(deliveryStyle?: string): number {
  const s = (deliveryStyle ?? "").toLowerCase();
  if (!s) return 0.38;
  const negatedHigh = /\b(?:not|never|no|avoid|don't be)\s+(?:excited|energetic|urgent|animated|loud|fast-paced|hyper)\b/u.test(s);
  const hasHigh =
    !negatedHigh &&
    /\b(?:excited|energetic|urgent|stunned|shocked|amazed|animated|punchy|enthusiastic|expressive|hot-take|fast-paced)\b/u.test(s);
  const hasCalm =
    /\b(?:calm|whisper|steady|intimate|deadpan|dry|matter-of-fact|gentle)\b/u.test(s);
  if (hasHigh && !hasCalm) return 0.45;
  if (hasCalm && !hasHigh) return 0.18;
  return 0.38;
}

/**
 * Resolves model-appropriate stability for ElevenLabs TTS:
 * - `eleven_v4` / `eleven_v4_turbo` / `eleven_v3` use lower stability (`0.0` energetic, `0.15` default UGC, `0.35` calm)
 *   for natural human emotion and cadence.
 * - `eleven_multilingual_v2` / `eleven_flash_v2_5` preserve legacy `inferElevenLabsStabilityFromDeliveryStyle` (`0.38 / 0.48 / 0.58`).
 */
export function resolveAvatarElevenLabsStability(modelId?: string, deliveryStyle?: string): number {
  const base = inferElevenLabsStabilityFromDeliveryStyle(deliveryStyle);
  const isV3V4 = modelId === "eleven_v4" || modelId === "eleven_v4_turbo" || modelId === "eleven_v3";
  if (!isV3V4) return base;
  if (base <= 0.4) return 0;
  if (base >= 0.55) return 0.35;
  return 0.15;
}

const CUTAWAY_SENTENCE_RE =
  /\b(?:app\s+screen\s+reveal|screen\s+reveal|app\s+walkthrough|screen\s+walkthrough|demo\s+cutaway|app\s+demo\s+cutaway|screen\s+cutaway|screen\s+recording|split-?screen\s+demo|b-?roll\s+cutaway)\b/iu;

const CUTAWAY_LEADING_SENTENCE_RE =
  /^(?:then\s+|next\s+|finally\s+)?(?:cut(?:s|ting)?|switch(?:es|ing)?|transition(?:s|ing)?|snap(?:s|ping)?\s+back|return(?:s|ing)?|jump(?:s|ing)?)\s+(?:cleanly\s+|directly\s+|straight\s+|quickly\s+|back\s+)?(?:to|into|away\s+to|over\s+to)\b/iu;

const CUTAWAY_CLAUSE_PATTERNS: readonly RegExp[] = [
  /(?:^|\s*[,;—–-]\s*|\s+)(?:(?:and\s+)?then\s+|before\s+|followed\s+by\s+)?(?:cutting|cut|cuts|switching|switch|switches|transitioning|transition|transitions|snapping|snap|snaps|jumping|jump|jumps|wiping|wipe|dissolving|dissolve)\s+(?:cleanly\s+|directly\s+|straight\s+|quickly\s+|smoothly\s+|abruptly\s+|back\s+)?(?:to|into|away\s+to|over\s+to)\b[\s\S]*$/iu,
  /(?:^|\s*[,;—–-]\s*|\s+)(?:(?:and\s+)?then\s+|before\s+)?(?:return(?:s|ing)?\s+(?:back\s+)?to\s+(?:the\s+(?:exact\s+)?same|camera|the\s+camera|selfie|the\s+selfie)|back\s+on\s+camera)\b[\s\S]*$/iu,
  /(?:^|\s*[,;—–-]\s*|\s+)(?:with\s+|for\s+|before\s+|followed\s+by\s+|into\s+|showing\s+)?(?:(?:a|an|the)\s+)?(?:(?:quick|brief|fast|overhead|close-up|stealth|full-?screen|mobile|phone|laptop|desktop|browser|tablet)\s+)*(?:app\s+screen\s+reveal|screen\s+reveal|app\s+walkthrough|screen\s+walkthrough|demo\s+cutaway|app\s+demo\s+cutaway|screen\s+cutaway|screen\s+recording|split-?screen\s+demo|b-?roll\s+cutaway)\b[\s\S]*$/iu,
];

const ON_CAMERA_NO_CUTAWAY_GUARD =
  "Stay continuously on the speaking presenter on camera; do not cut away to any phone, laptop, or app screen.";

/**
 * Strips demo/screen-cutaway and return-from-cutaway editing directions from a reference
 * `scene_prompt` before passing it into HeyGen Avatar 6 on-camera clips, preserving pure
 * camera framing, room, lighting, clothing, prop, and delivery guidance.
 */
export function sanitizeAvatarOnCameraSceneCue(raw: string): string {
  const collapsed = typeof raw === "string" ? raw.replace(/\s+/gu, " ").trim() : "";
  if (!collapsed) return "";
  const sentences = collapsed.split(/(?<=[.!?])\s+/u);
  const kept: string[] = [];

  for (const rawSentence of sentences) {
    const trimmed = rawSentence.trim();
    if (!trimmed) continue;
    if (CUTAWAY_LEADING_SENTENCE_RE.test(trimmed)) continue;

    const terminalMatch = trimmed.match(/([.!?])$/u);
    const terminal = terminalMatch ? terminalMatch[1]! : "";
    let body = terminal ? trimmed.slice(0, -1).trim() : trimmed;

    for (const pattern of CUTAWAY_CLAUSE_PATTERNS) {
      body = body.replace(pattern, "").trim();
    }

    body = body
      .replace(/[,;:\-–—]+$/u, "")
      .replace(/\s+(?:before|then|and\s+then|followed\s+by|while|into|to)$/iu, "")
      .replace(/[,;:\-–—]+$/u, "")
      .trim();

    if (!body) continue;
    if (CUTAWAY_SENTENCE_RE.test(body)) continue;

    kept.push(terminal ? `${body}${terminal}` : body);
  }

  return kept.join(" ").trim();
}

export function buildAvatarPrompt(
  mode: TalkingHeadAvatarMode,
  deliveryStyle?: string,
  options?: {
    referenceScenePrompt?: string;
    segmentRole?: "hook" | "outro";
    cutoutGestureCue?: string;
  },
): string {
  const base =
    mode === "cutout"
      ? inferAvatarMotionExpressiveness(deliveryStyle) === "low"
        ? CUTOUT_AVATAR_6_CALM_PROMPT
        : CUTOUT_AVATAR_6_PROMPT
      : DEFAULT_AVATAR_6_PROMPT;
  const parts: string[] = [base];
  const style = deliveryStyle?.trim();
  if (style) {
    parts.push(`Delivery tone: ${style.replace(/[.]+$/u, "")}.`);
  }
  if (mode === "cutout") {
    const cue = options?.cutoutGestureCue?.replace(/\s+/gu, " ").trim();
    if (cue) {
      parts.push(`Gesture & expression cues: ${cue.replace(/[.]+$/u, "")}.`);
    }
  } else {
    const sceneCue = options?.referenceScenePrompt
      ? sanitizeAvatarOnCameraSceneCue(options.referenceScenePrompt)
      : "";
    if (sceneCue) {
      parts.push(`Scene & camera guidance: ${sceneCue.slice(0, 420)}`);
    }
    parts.push(ON_CAMERA_NO_CUTAWAY_GUARD);
  }
  if (options?.segmentRole === "outro") {
    parts.push(
      "Natural continuation back on camera after the app demo; slightly warmer, confident closing CTA energy and fresh posture.",
    );
  }
  return parts.join(" ").slice(0, 1_200);
}

const DEFAULT_SILENT_REACTION_MOTION =
  "Eyes widen in genuine stunned discovery, brows lift sharply, head gives a subtle disbelieving tilt, and one hand rises briefly toward the chest or chin before settling into an amazed silent hold.";

/**
 * Builds a strict chroma-key green-screen prompt for silent non-verbal Cutout reactions
 * (WAN 3.0 / Kling 3.0 / Seedance 2.5 via ReAPI): waist-up framing, motionless #00FF00
 * backdrop, zero camera cuts or room objects, zero speaking or lip-sync.
 */
export function buildSilentReactionCutoutPrompt(reactionMotionPrompt?: string): string {
  const cleanedMotion =
    typeof reactionMotionPrompt === "string"
      ? reactionMotionPrompt.replace(/\s+/gu, " ").trim()
      : "";
  const motion = cleanedMotion || DEFAULT_SILENT_REACTION_MOTION;
  return [
    "Animate the EXACT person from the starting image waist-up in front of a completely solid, flat, bright chroma-key green screen background (#00FF00).",
    "STRICTLY SILENT NON-VERBAL EMOTION REACTION: Zero speaking, zero talking, zero lip-sync — keep the mouth closed or silently reacting (such as a silent gasp, jaw drop, or amazed expression) without forming spoken words.",
    `Reaction performance: ${motion.replace(/[.]+$/u, "")}.`,
    "LOCKED GREEN-SCREEN STUDIO FRAMING: Keep waist-up framing steady with both shoulders and gesturing hands cleanly inside frame margins. Zero camera cuts, zero zoom-ins, zero scene transitions, zero background objects, zero room elements, zero text overlays, and zero props. Keep the #00FF00 chroma-key green background completely uniform, flat, evenly lit, motionless, and artifact-free throughout.",
  ]
    .join(" ")
    .slice(0, 1_200);
}

/**
 * Maps ElevenLabs TTS failures during Avatar 6 / Cutout jobs so transient rate limits,
 * 5xx outages, and network timeouts retry automatically (while billing/auth rejections stay terminal).
 */
export function classifyElevenLabsAvatarFailure(error: unknown): Error {
  if (error instanceof ElevenLabsError) {
    if (error.status === 402) {
      return new ProviderInsufficientCreditsError(error);
    }
    if (error.status === 408 || error.status === 429 || error.status >= 500 || error.uncertain) {
      return new RetryableJobError(error.message, {
        code: "ELEVENLABS_TRANSIENT_ERROR",
        retryAfterSeconds: error.status === 429 ? 30 : 15,
      });
    }
    return error;
  }
  if (isRetryableSyncPortraitError(error)) {
    return new RetryableJobError("Voice generation is temporarily unavailable. Retrying automatically.", {
      code: "ELEVENLABS_TRANSIENT_ERROR",
      retryAfterSeconds: 15,
    });
  }
  return error instanceof Error ? error : new Error(readErrorMessage(error));
}

const TRANSIENT_SYNC_PORTRAIT_ERROR_CODES = new Set([
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "EPIPE",
  "EAI_AGAIN",
  "ENOTFOUND",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
  "ABORT_ERR",
  "ERR_SOCKET_CONNECTION_TIMEOUT",
]);

function readNumericErrorField(error: unknown, ...fields: string[]): number | null {
  if (!error || typeof error !== "object") return null;
  const record = error as Record<string, unknown>;
  for (const field of fields) {
    const value = record[field];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

function readStringErrorField(error: unknown, field: string): string | null {
  if (!error || typeof error !== "object") return null;
  const value = (error as Record<string, unknown>)[field];
  return typeof value === "string" ? value : null;
}

function readErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : readStringErrorField(error, "message") ?? String(error);
}

/**
 * Synchronous Stage 1 OpenRouter portrait generation (`/chat/completions`) has no async
 * provider task ID and always checks the deterministic GCS cache first on retry.
 * Transient 5xx, 429, 408, and network/timeout errors are safe to mark retryable
 * instead of stranding the entire job permanently as `submission_uncertain`.
 */
export function isRetryableSyncPortraitError(error: unknown): boolean {
  const message = readErrorMessage(error);
  const code = readStringErrorField(error, "code");
  if (isProviderBalanceFailure(code, message)) {
    return false;
  }
  if (error instanceof ProviderRequestNotSubmittedError) {
    return error.retryable;
  }
  if (error instanceof ProviderImageResponseError) {
    return false;
  }

  const status = readNumericErrorField(error, "status", "statusCode");
  if (status !== null) {
    return status === 408 || status === 429 || (status >= 500 && status < 600);
  }

  const name = error instanceof Error ? error.name : readStringErrorField(error, "name") ?? "";
  if (name === "TimeoutError" || name === "AbortError") {
    return true;
  }

  const cause =
    error && typeof error === "object" && "cause" in error
      ? (error as { cause?: unknown }).cause
      : undefined;
  const causeCode = readStringErrorField(cause, "code");
  if (
    (code && TRANSIENT_SYNC_PORTRAIT_ERROR_CODES.has(code.toUpperCase())) ||
    (causeCode && TRANSIENT_SYNC_PORTRAIT_ERROR_CODES.has(causeCode.toUpperCase()))
  ) {
    return true;
  }

  if (
    error instanceof TypeError &&
    /\b(?:fetch failed|network|socket|timeout|terminated|closed)\b/iu.test(message)
  ) {
    return true;
  }

  return /\b(?:timed?\s*out|timeout|socket hang up|econnreset|etimedout|fetch failed|other side closed|network error)\b/iu.test(
    message,
  );
}

export async function persistSyncPortraitStageFailure(params: {
  error: unknown;
  jobId: string;
  operationKey: string;
  store: SupabaseJobStore;
}): Promise<never> {
  if (params.error instanceof ProviderOperationTerminalError) {
    await params.store.markGenerationProviderFailed({
      errorCode: params.error.code,
      errorMessage: params.error.message,
      jobId: params.jobId,
      operationKey: params.operationKey,
      retryAllowed: false,
    });
    throw params.error;
  }
  if (!isRetryableSyncPortraitError(params.error)) {
    return persistProviderSubmissionFailure(params);
  }

  const status = readNumericErrorField(params.error, "status", "statusCode");
  const rawCode = readStringErrorField(params.error, "code");
  const errorCode = (
    rawCode || (status !== null ? `http_${status}` : "transient_portrait_error")
  )
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .slice(0, 120);
  const message = readErrorMessage(params.error);
  const retryAfterRaw = readNumericErrorField(params.error, "retryAfterSeconds");
  const retryAfterSeconds =
    retryAfterRaw !== null && retryAfterRaw > 0 ? Math.min(retryAfterRaw, 43_200) : 30;

  await params.store.markGenerationProviderFailed({
    errorCode,
    errorMessage: message,
    jobId: params.jobId,
    operationKey: params.operationKey,
    retryAllowed: true,
  });

  throw new RetryableJobError(
    "The portrait image provider encountered a temporary error and will be retried.",
    {
      code: "portrait_stage_transient_error",
      retryAfterSeconds,
    },
  );
}

/**
 * Resolves the opening centered-hook split timestamp for Cutout compositing.
 * Only `center_to_bottom_left` opens centered at `bigW` before moving to a corner;
 * `corner_hop` and fixed-corner layouts always return `0` so they stay at corner size from Slide 1.
 */
export function resolveCutoutSplitSec(params: {
  cutoutLayout: CutoutCompositorLayout;
  isBeatSynced: boolean;
  beatSlotDurations: number[] | null;
  demoScript?: string;
  hookEndSec: number;
  totalDurationSec: number;
}): number {
  if (params.cutoutLayout !== "center_to_bottom_left") {
    return 0;
  }
  let cutoutSplitSec =
    params.isBeatSynced &&
    params.beatSlotDurations &&
    params.beatSlotDurations.length >= 2
      ? params.beatSlotDurations[0]!
      : params.demoScript?.trim()
        ? params.hookEndSec
        : 0;
  if (
    (cutoutSplitSec <= 0.2 || cutoutSplitSec >= params.totalDurationSec - 0.2) &&
    params.totalDurationSec > 1.2
  ) {
    // Auto-transition from centered opening hook to bottom-left corner when only a single script was written.
    cutoutSplitSec = Math.min(
      params.totalDurationSec - 0.5,
      Math.max(0.5, Math.min(3.5, params.totalDurationSec * 0.25)),
    );
  }
  return cutoutSplitSec;
}

/**
 * Resolves exact contiguous section split boundaries (`hookEndSec`, `demoEndSec`) and
 * durations (`hookDurationSec`, `demoDurationSec`, `outroDurationSec`) in integer ms
 * so `hook + demo + outro === totalDurationSec` (0.000s drift) and Sandwich `demoEndSec`
 * never advances past the actual outro speech start when `demoScript` is short.
 */
export function resolveTalkingHeadSplitTimings(params: {
  mode: TalkingHeadAvatarMode;
  totalDurationSec: number;
  alignment: ElevenLabsCharacterAlignment | null | undefined;
  fullScriptLength: number;
  hookEndCharIndex: number;
  demoEndCharIndex: number | null;
}): {
  hookEndSec: number;
  demoEndSec: number;
  hookDurationSec: number;
  demoDurationSec: number;
  outroDurationSec: number;
} {
  const safeTotalMs = Math.max(1, Math.round(Math.max(0.1, params.totalDurationSec) * 1000));
  const safeTotalSec = safeTotalMs / 1000;

  if (params.mode === "full") {
    return {
      hookEndSec: safeTotalSec,
      demoEndSec: safeTotalSec,
      hookDurationSec: safeTotalSec,
      demoDurationSec: 0,
      outroDurationSec: 0,
    };
  }

  const rawHookMs = Math.round(
    findSplitTimestampForCharOffset(
      params.alignment,
      params.hookEndCharIndex,
      params.fullScriptLength,
      safeTotalSec,
    ) * 1000,
  );

  if (params.mode === "cutout") {
    const minHookMs = Math.min(500, safeTotalMs);
    const hookEndMs = Math.min(safeTotalMs, Math.max(minHookMs, rawHookMs));
    return {
      hookEndSec: hookEndMs / 1000,
      demoEndSec: safeTotalSec,
      hookDurationSec: hookEndMs / 1000,
      demoDurationSec: (safeTotalMs - hookEndMs) / 1000,
      outroDurationSec: 0,
    };
  }

  if (params.mode === "talk_demo") {
    const minDemoMs = Math.min(400, Math.floor(safeTotalMs / 3));
    const minHookMs = Math.min(500, Math.max(1, safeTotalMs - minDemoMs));
    const hookEndMs = Math.min(safeTotalMs - minDemoMs, Math.max(minHookMs, rawHookMs));
    return {
      hookEndSec: hookEndMs / 1000,
      demoEndSec: safeTotalSec,
      hookDurationSec: hookEndMs / 1000,
      demoDurationSec: (safeTotalMs - hookEndMs) / 1000,
      outroDurationSec: 0,
    };
  }

  // Sandwich mode: anchor demoEndMs at or before the actual outro speech start (`rawDemoEndMs`)
  // so a short demoScript never pushes `demoEndSec` forward into the outro speech.
  const rawDemoEndMs =
    params.demoEndCharIndex !== null
      ? Math.round(
          findSplitTimestampForCharOffset(
            params.alignment,
            params.demoEndCharIndex,
            params.fullScriptLength,
            safeTotalSec,
          ) * 1000,
        )
      : safeTotalMs;
  const minOutroMs = Math.min(400, Math.floor(safeTotalMs / 3));
  const maxDemoEndMs = Math.max(2, safeTotalMs - minOutroMs);
  const demoEndMs = Math.max(2, Math.min(maxDemoEndMs, rawDemoEndMs));
  const minDemoGapMs = Math.min(250, Math.floor(demoEndMs / 2));
  const maxHookEndMs = Math.max(1, demoEndMs - minDemoGapMs);
  const minHookMs = Math.min(400, maxHookEndMs);
  const hookEndMs = Math.max(minHookMs, Math.min(maxHookEndMs, rawHookMs));

  return {
    hookEndSec: hookEndMs / 1000,
    demoEndSec: demoEndMs / 1000,
    hookDurationSec: hookEndMs / 1000,
    demoDurationSec: (demoEndMs - hookEndMs) / 1000,
    outroDurationSec: (safeTotalMs - demoEndMs) / 1000,
  };
}

/** Builds a clean, studio-locked MAGI-2 Talking Cutout prompt with verbatim spoken script. */
export function buildMagi2CutoutPrompt(params: {
  script: string;
  deliveryStyle?: string;
  cutoutGestureCue?: string;
  hasVoiceReference?: boolean;
}): string {
  const cleanedScript = cleanSection(params.script);
  const delivery = cleanSection(params.deliveryStyle);
  const gesture = cleanSection(params.cutoutGestureCue);
  const lines = [
    "Natural authentic UGC creator speaking directly into the camera in front of the exact plain, smooth, evenly lit matte light-grey studio backdrop from the portrait image.",
    "IDENTITY & FRAMING LOCK: Keep the exact same person, face, hairstyle, skin tone, clothing, waist-up framing, and static tripod camera throughout with generous clean backdrop margin around the head, shoulders, and arms.",
    "BACKDROP LOCK: Keep the matte light-grey studio wall completely plain, uniform, motionless, and uncluttered — zero room objects, zero furniture, zero shadows cast behind the head, zero camera zoom or pan.",
    gesture
      ? `GESTURES & EXPRESSION: ${gesture} Keep all hand gestures natural and comfortably inside the frame margins.`
      : "GESTURES & EXPRESSION: Lively genuine facial expressions, warm eye contact, subtle head tilts, and natural conversational hand gestures kept comfortably inside the frame margins.",
    delivery ? `DELIVERY STYLE: ${delivery}.` : "",
    params.hasVoiceReference
      ? "VOICE: Match the natural vocal timbre and tone of the supplied reference audio."
      : "VOICE: Clear, crisp, natural conversational smartphone voice.",
    `AUDIO & DIALOGUE: Clean dry spoken voice only — ZERO background music, ZERO ambient noise, ZERO sound effects. Speak these exact words clearly and naturally from start to finish: "${cleanedScript}"`,
  ].filter(Boolean);
  return lines.join(" ").slice(0, 14_500);
}

/** Synthesizes a character-level alignment from word timestamps (e.g. ElevenLabs Scribe STT). */
export function buildCharacterAlignmentFromWords(
  words: readonly ElevenLabsWordTimestamp[],
): { text: string; alignment: ElevenLabsCharacterAlignment } {
  const characters: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let text = "";
  for (let wIdx = 0; wIdx < words.length; wIdx += 1) {
    const item = words[wIdx]!;
    const word = item.word.trim();
    if (!word) continue;
    if (text.length > 0) {
      const prevEnd = ends[ends.length - 1] ?? item.start;
      characters.push(" ");
      starts.push(prevEnd);
      ends.push(Math.max(prevEnd, item.start));
      text += " ";
    }
    const wordLen = Math.max(1, word.length);
    const span = Math.max(0.01, item.end - item.start);
    for (let c = 0; c < word.length; c += 1) {
      characters.push(word[c]!);
      starts.push(Math.round((item.start + (span * c) / wordLen) * 1000) / 1000);
      ends.push(Math.round((item.start + (span * (c + 1)) / wordLen) * 1000) / 1000);
    }
    text += word;
  }
  return {
    text,
    alignment: {
      characters,
      character_start_times_seconds: starts,
      character_end_times_seconds: ends,
    },
  };
}

export async function generateTalkingHeadAvatarVideo(
  params: {
    job: BackgroundJobRow;
    context: WorkerJobContext;
    userId: string;
    projectId: string;
    videoId: string;
    aspectRatio: "9:16" | "16:9";
    referenceImageUrls: string[];
    avatar: TalkingHeadAvatarJobInput;
    videoProvider?: "heygen" | "openrouter" | "reapi";
    videoModel?: TalkingHeadDemoVideoModel;
    resolution?: "480p" | "720p" | "1080p";
    referenceAudioUrls?: string[];
    referenceAudioDurationSeconds?: number[];
    ensureResolvedPhotos: () => Promise<string[]>;
  },
  options: TalkingHeadAvatarJobOptions = {},
): Promise<{
  buffer: Buffer;
  operationKey: string;
  provider: "heygen" | "openrouter" | "reapi";
  actualDurationSeconds: number;
  finalPrompt: string;
}> {
  const { job, context, userId, projectId, videoId, aspectRatio, avatar, ensureResolvedPhotos } = params;
  const getStoredObjectFn = options.getStoredObjectFn ?? getStoredObject;
  const uploadBufferToStorageFn = options.uploadBufferToStorageFn ?? uploadBufferToStorage;
  const generateCutoutPortraitFn =
    options.generateCutoutPortrait ?? generateCutoutGreenScreenPortraitBuffer;
  const generateCutoutNeutralPortraitFn =
    options.generateCutoutNeutralPortrait ?? generateCutoutNeutralBackdropPortraitBuffer;
  const extractVideoSpeechFn =
    options.extractVideoSpeechFn ?? extractVideoSpeechAudioForCutout;
  const downloadImageBytesFn = options.downloadImageBytesFn ?? downloadImageBytes;
  const generateReapiVideoFn = options.generateReapiVideo ?? generateReapiVideoBuffer;
  const generateReapiMotionControlFn =
    options.generateReapiMotionControl ?? generateReapiMotionControlVideoBuffer;
  const generateReapiTalkingHeadSceneFrameFn =
    options.generateReapiTalkingHeadSceneFrame ?? generateReapiTalkingHeadSceneFrameBuffer;
  const composeTalkDemoFn = options.composeTalkDemoFn ?? composeSeamlessTalkAndDemo;
  const downloadSourceVideoFn =
    options.downloadSourceVideoFn ??
    ((url: string) =>
      downloadVideoToBuffer(url, {
        maxBytes: MAX_VIDEO_DOWNLOAD_BYTES,
        redirect: "error",
      }));
  const lookupSoundtrackFn =
    options.lookupSoundtrackFromDb ?? lookupExploreReferenceSoundtrackFromDb;
  const downloadStoredObjectFn =
    options.downloadStoredObject ??
    (async (key: string) => {
      const storageMod = await import("./storage.js");
      return storageMod.downloadStoredObjectBuffer(key);
    });
  const composeCutoutFn = options.composeCutout ?? composeCutoutAvatarExplainer;
  const probeMediaDurationFn = options.probeMediaDurationFn ?? probeMediaDurationSeconds;

  const activeVideoProvider: "heygen" | "openrouter" =
    params.videoProvider === "openrouter" ? "openrouter" : "heygen";
  const basePrefix = `videos/hooks/${userId}/${projectId}/${videoId}`;
  const clip1OpKey = "th-avatar-clip-1";
  const clip2OpKey = "th-avatar-clip-2";
  const finalPrompt = buildAvatarPrompt(avatar.mode, avatar.deliveryStyle, {
    referenceScenePrompt: avatar.referenceScenePrompt,
    segmentRole: "hook",
    cutoutGestureCue: avatar.cutoutGestureCue,
  });
  const outroPrompt = buildAvatarPrompt(avatar.mode, avatar.deliveryStyle, {
    referenceScenePrompt: avatar.referenceScenePrompt,
    segmentRole: "outro",
    cutoutGestureCue: avatar.cutoutGestureCue,
  });
  const motionExpressiveness = inferAvatarMotionExpressiveness(avatar.deliveryStyle);

  async function resolveCutoutNeutralBackdropPortrait(): Promise<{
    portraitUrl: string;
    extraIdentityUrls: string[];
  }> {
    await context.checkpoint({
      progress: 12,
      stage: "preparing_cutout_portrait",
      status: "processing",
    });
    const signedPhotos = await ensureResolvedPhotos();
    const downloadedPhotos = await Promise.all(signedPhotos.map((url) => downloadImageBytesFn(url)));
    const cacheKey = buildCutoutNeutralBackdropCacheKey(
      userId,
      downloadedPhotos.map((item) => item.buffer),
    );
    const cachedPortrait = await getStoredObjectFn(cacheKey);
    if (cachedPortrait) {
      return {
        portraitUrl: cachedPortrait.url,
        extraIdentityUrls: signedPhotos.slice(1),
      };
    }
    const cutoutOpKey = "th-avatar-cutout-neutral-portrait";
    const portraitFingerprint = createGenerationRequestFingerprint({
      stage: "th_avatar_cutout_neutral_portrait",
      cacheKey,
      referenceImageUrls: params.referenceImageUrls,
      userId,
    });
    const reservation = await context.store.reserveGenerationProviderOperation({
      jobId: job.id,
      metadata: { role: "th_avatar_cutout_neutral_portrait", cacheKey },
      operationKey: cutoutOpKey,
      provider: "openrouter",
      requestFingerprint: portraitFingerprint,
    });
    assertProviderOperationCanContinue(reservation);
    try {
      const influencerImages = downloadedPhotos.map((item) => ({
        data: item.buffer.toString("base64"),
        mimeType: item.mimeType,
      }));
      let generatedPortrait = await generateCutoutNeutralPortraitFn({ influencerImages });
      let neutralCheck = await inspectNeutralBackdropImageBuffer(generatedPortrait.buffer);
      if (!neutralCheck.valid) {
        generatedPortrait = await generateCutoutNeutralPortraitFn({ influencerImages });
        neutralCheck = await inspectNeutralBackdropImageBuffer(generatedPortrait.buffer);
      }
      if (!neutralCheck.valid) {
        throw new ProviderOperationTerminalError(
          "cutout_neutral_backdrop_invalid",
          `Cutout neutral backdrop portrait did not preserve a clean light-grey studio wall (neutral coverage ${Math.round(neutralCheck.neutralRatio * 100)}%, ${neutralCheck.neutralCorners}/2 upper corners).`,
        );
      }
      const pngBuffer = await normalizeCutoutPortraitToPng(generatedPortrait.buffer);
      const uploaded = await uploadBufferToStorageFn({
        buffer: pngBuffer,
        cacheControl: "public, max-age=31536000, immutable",
        contentType: "image/png",
        key: cacheKey,
      });
      await context.store.markGenerationOutputPersisted({
        jobId: job.id,
        metadata: {
          provider: "openrouter",
          role: "th_avatar_cutout_neutral_portrait",
          model: generatedPortrait.model,
          ...(generatedPortrait.requestId ? { generationId: generatedPortrait.requestId } : {}),
        },
        operationKey: cutoutOpKey,
        outputReference: uploaded.key,
        outputUrl: uploaded.url,
      });
      return {
        portraitUrl: uploaded.url,
        extraIdentityUrls: signedPhotos.slice(1),
      };
    } catch (error) {
      return persistSyncPortraitStageFailure({
        error,
        jobId: job.id,
        operationKey: cutoutOpKey,
        store: context.store,
      });
    }
  }

  async function resolveCutoutGreenScreenPortrait(): Promise<string> {
    await context.checkpoint({
      progress: 12,
      stage: "preparing_cutout_portrait",
      status: "processing",
    });
    const signedPhotos = await ensureResolvedPhotos();
    const downloadedPhotos = await Promise.all(signedPhotos.map((url) => downloadImageBytesFn(url)));
    const cacheKey = buildCutoutGreenScreenCacheKey(
      userId,
      downloadedPhotos.map((item) => item.buffer),
    );
    const cachedPortrait = await getStoredObjectFn(cacheKey);
    if (cachedPortrait) {
      return cachedPortrait.url;
    }
    const cutoutOpKey = "th-avatar-cutout-portrait";
    const portraitFingerprint = createGenerationRequestFingerprint({
      stage: "th_avatar_cutout_portrait",
      cacheKey,
      referenceImageUrls: params.referenceImageUrls,
      userId,
    });
    const reservation = await context.store.reserveGenerationProviderOperation({
      jobId: job.id,
      metadata: { role: "th_avatar_cutout_portrait", cacheKey },
      operationKey: cutoutOpKey,
      provider: "openrouter",
      requestFingerprint: portraitFingerprint,
    });
    assertProviderOperationCanContinue(reservation);
    try {
      const influencerImages = downloadedPhotos.map((item) => ({
        data: item.buffer.toString("base64"),
        mimeType: item.mimeType,
      }));
      let generatedPortrait = await generateCutoutPortraitFn({ influencerImages });
      let greenCheck = await inspectGreenScreenImageBuffer(generatedPortrait.buffer);
      if (!greenCheck.valid) {
        // Retry once before failing so a one-off non-green portrait never poisons the immutable cache.
        generatedPortrait = await generateCutoutPortraitFn({ influencerImages });
        greenCheck = await inspectGreenScreenImageBuffer(generatedPortrait.buffer);
      }
      if (!greenCheck.valid) {
        throw new ProviderOperationTerminalError(
          `Cutout portrait generation did not produce a clean green-screen background (green corner coverage ${Math.round(greenCheck.greenRatio * 100)}%, ${greenCheck.greenCorners}/4 corners). Please try again.`,
        );
      }
      const pngBuffer = await normalizeCutoutPortraitToPng(generatedPortrait.buffer);
      const uploaded = await uploadBufferToStorageFn({
        buffer: pngBuffer,
        cacheControl: "public, max-age=31536000, immutable",
        contentType: "image/png",
        key: cacheKey,
      });
      await context.store.markGenerationOutputPersisted({
        jobId: job.id,
        metadata: {
          provider: "openrouter",
          role: "th_avatar_cutout_portrait",
          model: generatedPortrait.model,
          ...(generatedPortrait.requestId ? { generationId: generatedPortrait.requestId } : {}),
        },
        operationKey: cutoutOpKey,
        outputReference: uploaded.key,
        outputUrl: uploaded.url,
      });
      return uploaded.url;
    } catch (error) {
      return persistSyncPortraitStageFailure({
        error,
        jobId: job.id,
        operationKey: cutoutOpKey,
        store: context.store,
      });
    }
  }

  async function downloadBackgroundMediaSegments(): Promise<AvatarCompositorBackgroundSegment[]> {
    if (options.downloadBackgroundSegmentsFn) {
      return await options.downloadBackgroundSegmentsFn();
    }
    const owner = job.user_id ?? userId;
    const downloadCache = new Map<string, Promise<{ buffer: Buffer; extension: string }>>();
    return await Promise.all(
      avatar.backgroundMedia.map(async (item) => {
        const cacheKey = `${item.kind}:${item.url}`;
        let downloadedPromise = downloadCache.get(cacheKey);
        if (!downloadedPromise) {
          downloadedPromise = (async () => {
            const signedUrl = await resolveOwnedPrivateMediaUrl(item.url, owner);
            if (item.kind === "video") {
              const buffer = await downloadVideoToBuffer(signedUrl, {
                maxBytes: MAX_VIDEO_DOWNLOAD_BYTES,
                redirect: "error",
              });
              return { buffer, extension: detectVideoContainerExtension(buffer) };
            }
            const { buffer, mimeType } = await downloadImageBytesFn(signedUrl);
            return { buffer, extension: extensionForMime(mimeType, "image") };
          })();
          downloadCache.set(cacheKey, downloadedPromise);
        }
        const { buffer, extension } = await downloadedPromise;
        return {
          buffer,
          kind: item.kind,
          extension,
          ...(item.durationSeconds ? { durationSeconds: item.durationSeconds } : {}),
          ...(item.trimStartSec !== undefined ? { trimStartSec: item.trimStartSec } : {}),
          ...(item.trimEndSec !== undefined ? { trimEndSec: item.trimEndSec } : {}),
          ...(item.playbackSpeed !== undefined ? { playbackSpeed: item.playbackSpeed } : {}),
          ...(item.scriptLine ? { scriptLine: item.scriptLine } : {}),
        };
      }),
    );
  }

  // =========================================================================
  // SILENT REACTION CUTOUT BRANCH (Stage 1 cached green-screen portrait ->
  // ReAPI silent reaction clip -> $0 FFmpeg cutout vanish + timed text + music)
  // =========================================================================
  if (avatar.mode === "cutout" && avatar.cutoutStyle === "silent_reaction") {
    const portraitImageUrl = await resolveCutoutGreenScreenPortrait();
    const reactionPrompt = buildSilentReactionCutoutPrompt(avatar.reactionMotionPrompt);
    const reactionModel: SilentReactionCutoutModel = avatar.reactionModel ?? "wan_3_0";
    const minDurForModel =
      reactionModel === "seedance_2_5" ? 4 : reactionModel === "kling_3_0" ? 3 : 2;
    const requestedReactionSec =
      typeof avatar.reactionDurationSeconds === "number" &&
      Number.isFinite(avatar.reactionDurationSeconds)
        ? Math.min(6, Math.max(1.5, avatar.reactionDurationSeconds))
        : 3;
    const providerDurationSeconds = Math.max(
      minDurForModel,
      Math.min(6, Math.ceil(requestedReactionSec)),
    );

    await context.checkpoint({
      progress: 45,
      stage: "waiting_for_video_provider",
      status: "waiting_external_service",
    });

    const reactionClipCacheKey = `${basePrefix}/th-avatar-clip-1.mp4`;
    let reactionClipBuffer: Buffer;
    const cachedReactionClip = await getStoredObjectFn(reactionClipCacheKey);
    if (cachedReactionClip) {
      reactionClipBuffer = await downloadCachedUrlBuffer(
        cachedReactionClip.url,
        MAX_VIDEO_DOWNLOAD_BYTES,
      );
    } else {
      const requestFingerprint = createGenerationRequestFingerprint({
        stage: "th_cutout_silent_reaction",
        model: reactionModel,
        provider: "reapi",
        imageUrl: portraitImageUrl,
        durationSeconds: providerDurationSeconds,
        prompt: reactionPrompt,
        videoId,
      });
      const reservation = await context.store.reserveGenerationProviderOperation({
        jobId: job.id,
        metadata: {
          role: "th_cutout_silent_reaction",
          mode: "cutout",
          cutoutStyle: "silent_reaction",
        },
        operationKey: clip1OpKey,
        provider: "reapi",
        requestFingerprint,
      });
      const action = assertProviderOperationCanContinue(reservation);
      let submitted = action === "resume";
      const providerOperationId =
        action === "resume" ? reservation.operation.provider_operation_id ?? undefined : undefined;
      const providerOutputUrl =
        action === "resume" ? reservation.operation.output_url ?? undefined : undefined;

      try {
        reactionClipBuffer = await generateReapiVideoFn({
          model: reactionModel,
          prompt: reactionPrompt,
          aspectRatio: "9:16",
          durationSeconds: providerDurationSeconds,
          resolution: "720p",
          generateAudio: false,
          startingFrameImageUrl: portraitImageUrl,
          providerOperationId,
          providerOutputUrl,
          onOperationCreated: async (operationId: string) => {
            await context.store.markGenerationProviderSubmitted({
              jobId: job.id,
              operationKey: clip1OpKey,
              providerOperationId: operationId,
            });
            submitted = true;
          },
          onOperationSucceeded: async (
            operationId: string,
            outputUrl?: string,
            usage?: { costUsd?: number; generationId?: string },
          ) => {
            await context.store.markGenerationProviderSucceeded({
              jobId: job.id,
              metadata: {
                provider: "reapi",
                role: "th_cutout_silent_reaction",
                mode: "cutout",
                cutoutStyle: "silent_reaction",
                model: reactionModel,
                stage2Prompt: reactionPrompt,
                ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
                ...(usage?.generationId ? { generationId: usage.generationId } : {}),
              },
              operationKey: clip1OpKey,
              outputUrl,
              providerOperationId: operationId,
            });
          },
        });
        await uploadBufferToStorageFn({
          buffer: reactionClipBuffer,
          cacheControl: "public, max-age=31536000, immutable",
          contentType: "video/mp4",
          key: reactionClipCacheKey,
        });
      } catch (error) {
        if (error instanceof ProviderOperationTerminalError) {
          await context.store.markGenerationProviderFailed({
            errorCode: error.code,
            errorMessage: error.message,
            jobId: job.id,
            operationKey: clip1OpKey,
            retryAllowed: false,
          });
          throw error;
        }
        if (submitted || providerOperationId) {
          throw toProviderPollingRetry(error);
        }
        return persistProviderSubmissionFailure({
          error,
          jobId: job.id,
          operationKey: clip1OpKey,
          store: context.store,
        });
      }
    }

    await context.checkpoint({
      progress: 72,
      stage: "compositing_talking_head_video",
      status: "processing",
    });

    const downloadedSegments = await downloadBackgroundMediaSegments();
    const effectiveDurations = await Promise.all(
      downloadedSegments.map(async (seg) => {
        if (seg.kind === "video") {
          const probed = await probeMediaDurationFn(seg.buffer, seg.extension);
          const rawDur =
            probed && probed > 0
              ? probed
              : seg.durationSeconds && seg.durationSeconds > 0
                ? seg.durationSeconds
                : 5;
          const speed =
            seg.playbackSpeed === 1.25 || seg.playbackSpeed === 1.5 || seg.playbackSpeed === 2
              ? seg.playbackSpeed
              : 1;
          if (seg.trimStartSec !== undefined || seg.trimEndSec !== undefined) {
            const start = Math.max(0, seg.trimStartSec ?? 0);
            const end = Math.min(rawDur, Math.max(start + 0.5, seg.trimEndSec ?? rawDur));
            return Math.max(0.5, Math.round(((end - start) / speed) * 1000) / 1000);
          }
          return Math.max(0.5, Math.round((rawDur / speed) * 1000) / 1000);
        }
        return seg.durationSeconds && seg.durationSeconds > 0 ? seg.durationSeconds : 3.5;
      }),
    );

    const cutoutEndsAtSplit = avatar.cutoutEndsAtSplit !== false;
    const minTotalForSplit = cutoutEndsAtSplit ? Math.max(5, requestedReactionSec + 2) : 5;
    let silentTotalDurationSec: number;
    let silentBackgroundSegments: AvatarCompositorBackgroundSegment[] = downloadedSegments;

    if (downloadedSegments.length === 1) {
      const seg0 = downloadedSegments[0]!;
      const eff0 = effectiveDurations[0] ?? 8;
      if (seg0.kind === "video") {
        silentTotalDurationSec = Math.min(30, Math.max(minTotalForSplit, eff0));
      } else {
        const beatMax = (avatar.textOverlayBeats ?? []).reduce(
          (max, beat) => (Number.isFinite(beat.endSec) ? Math.max(max, beat.endSec) : max),
          0,
        );
        silentTotalDurationSec = Math.min(
          30,
          Math.max(minTotalForSplit, beatMax, seg0.durationSeconds ?? 8),
        );
      }
    } else if (downloadedSegments.length >= 2 && cutoutEndsAtSplit) {
      const restEffective = effectiveDurations.slice(1);
      const restRawSum = restEffective.reduce((sum, dur) => sum + dur, 0);
      silentTotalDurationSec = Math.min(
        30,
        Math.max(minTotalForSplit, requestedReactionSec + restRawSum),
      );
      const restBudget = Math.max(
        1.5,
        Math.round((silentTotalDurationSec - requestedReactionSec) * 1000) / 1000,
      );
      const restSlots = normalizeAvatarBackgroundSlotDurations(restEffective, restBudget, 0.5);
      silentBackgroundSegments = downloadedSegments.map((seg, idx) => ({
        ...seg,
        targetSlotDurationSec: idx === 0 ? requestedReactionSec : restSlots[idx - 1]!,
      }));
    } else {
      const rawSum = effectiveDurations.reduce((sum, dur) => sum + dur, 0);
      silentTotalDurationSec = Math.min(30, Math.max(5, rawSum));
    }
    silentTotalDurationSec = Math.round(silentTotalDurationSec * 1000) / 1000;

    const keepSilentCutoutDemoAudio = avatar.demoAudioMode === "original";
    let musicAudioBuffer: Buffer | null = null;
    if (!keepSilentCutoutDemoAudio && avatar.usePairedAudio && avatar.referenceId) {
      try {
        const pairedRef = await lookupSoundtrackFn(avatar.referenceId);
        if (pairedRef) {
          const downloadedMusic = await downloadStoredObjectFn(pairedRef.audioStorageKey);
          const actualSha = createHash("sha256").update(downloadedMusic).digest("hex");
          if (actualSha === pairedRef.audioSha256 && downloadedMusic.byteLength >= 64) {
            musicAudioBuffer = downloadedMusic;
          }
        }
      } catch {
        musicAudioBuffer = null;
      }
    }

    const silentFinalBuffer = await composeCutoutFn({
      avatarGreenVideoBuffer: reactionClipBuffer,
      backgroundSegments: silentBackgroundSegments,
      splitSec: requestedReactionSec,
      layout: avatar.cutoutLayout,
      cutoutOutline: avatar.cutoutOutline === true,
      cutoutEndsAtSplit,
      cutoutWidthRatio: 0.48,
      masterAudioBuffer: null,
      musicAudioBuffer,
      keepBackgroundAudio: keepSilentCutoutDemoAudio,
      totalDurationSec: silentTotalDurationSec,
      aspectRatio,
      words: [],
      textOverlayBeats: avatar.textOverlayBeats,
      burnCaptions: Boolean(avatar.textOverlayBeats?.length),
      captionStyle: avatar.captionStyle,
    });

    let actualDurationSeconds = silentTotalDurationSec;
    try {
      actualDurationSeconds = readMp4DurationSeconds(silentFinalBuffer);
    } catch {
      // Keep calculated duration if container duration metadata is minimal.
    }

    return {
      buffer: silentFinalBuffer,
      operationKey: clip1OpKey,
      provider: "reapi",
      actualDurationSeconds,
      finalPrompt: reactionPrompt,
    };
  }

  // =========================================================================
  // MAGI-2 TALKING CUTOUT BRANCH (Stage 1 cached neutral studio portrait ->
  // ReAPI MAGI-2 1080p native-audio clip -> Scribe STT word timestamps ->
  // $0 self-hosted RVM ONNX matting + FFmpeg cutout composition)
  // =========================================================================
  const isMagi2TalkingCutout = Boolean(
    avatar.mode === "cutout" &&
      avatar.cutoutStyle !== "silent_reaction" &&
      params.videoProvider === "reapi" &&
      params.videoModel === "magi_2",
  );

  if (isMagi2TalkingCutout) {
    const { portraitUrl } = await resolveCutoutNeutralBackdropPortrait();

    const rawAudioUrls = params.referenceAudioUrls ?? [];
    let resolvedAudioUrls: string[] = [];
    let resolvedAudioDurations: number[] = [];
    if (rawAudioUrls.length === 1) {
      const signedVoiceUrl = await resolveOwnedPrivateMediaUrl(
        rawAudioUrls[0]!,
        job.user_id ?? userId,
      );
      const maxBytes = 15 * 1024 ** 2;
      let duration: number;
      try {
        const bytes = await downloadAudioToBuffer(signedVoiceUrl, {
          maxBytes,
          timeoutMs: 30_000,
          redirect: "error",
        });
        duration = await probeAudio(bytes, {}, { maxBytes, formats: "mp3,wav" });
      } catch (cause) {
        throw new ProviderRequestNotSubmittedError(
          "Could not verify the voice reference. Choose a complete, playable MP3 or WAV file.",
          {
            cause,
            retryable: !(cause instanceof AudioError) || cause.status === 503,
          },
        );
      }
      if (duration < 2 || duration > 30) {
        throw new ProviderRequestNotSubmittedError(
          "Choose a voice reference that measures 2 to 30 seconds for MAGI-2.",
        );
      }
      resolvedAudioUrls = [signedVoiceUrl];
      resolvedAudioDurations = [duration];
    }

    const magiMasterScript = composeMasterScript(avatar);
    const estimatedSpeechSec = estimateTalkingHeadAvatarSpeechSeconds({
      mode: "cutout",
      hookScript: avatar.hookScript,
      demoScript: avatar.demoScript,
      voiceSpeed: 1,
    });
    const maxCapSec = Math.min(30, Math.max(4, avatar.maxTotalSeconds ?? 30));
    // Matches the conservative 2.8 words/sec estimator 1:1 so billed seconds equal MAGI-2 duration.
    const magiDurationSeconds = Math.max(
      4,
      Math.min(maxCapSec, Math.ceil(estimatedSpeechSec)),
    );
    const magiPrompt = buildMagi2CutoutPrompt({
      script: magiMasterScript.fullScript,
      deliveryStyle: avatar.deliveryStyle,
      cutoutGestureCue: avatar.cutoutGestureCue,
      hasVoiceReference: resolvedAudioUrls.length > 0,
    });

    await context.checkpoint({
      progress: 45,
      stage: "waiting_for_video_provider",
      status: "waiting_external_service",
    });

    const magiClipCacheKey = `${basePrefix}/th-avatar-clip-1.mp4`;
    let magiClipBuffer: Buffer;
    const cachedMagiClip = await getStoredObjectFn(magiClipCacheKey);
    if (cachedMagiClip) {
      magiClipBuffer = await downloadCachedUrlBuffer(cachedMagiClip.url, MAX_VIDEO_DOWNLOAD_BYTES);
    } else {
      const requestFingerprint = createGenerationRequestFingerprint({
        stage: "th_cutout_magi2_clip",
        model: "magi_2",
        provider: "reapi",
        aspectRatio: "3:4",
        resolution: "1080p",
        durationSeconds: magiDurationSeconds,
        imageUrl: portraitUrl,
        referenceImageUrls: params.referenceImageUrls,
        ...(rawAudioUrls.length ? { referenceAudioUrls: rawAudioUrls } : {}),
        prompt: magiPrompt,
        videoId,
      });
      const reservation = await context.store.reserveGenerationProviderOperation({
        jobId: job.id,
        metadata: {
          role: "th_cutout_magi2_clip",
          mode: "cutout",
          model: "magi_2",
        },
        operationKey: clip1OpKey,
        provider: "reapi",
        requestFingerprint,
      });
      const action = assertProviderOperationCanContinue(reservation);
      let submitted = action === "resume";
      const providerOperationId =
        action === "resume" ? reservation.operation.provider_operation_id ?? undefined : undefined;
      const providerOutputUrl =
        action === "resume" ? reservation.operation.output_url ?? undefined : undefined;

      try {
        magiClipBuffer = await generateReapiVideoFn({
          model: "magi_2",
          prompt: magiPrompt,
          aspectRatio: "3:4",
          durationSeconds: magiDurationSeconds,
          resolution: "1080p",
          generateAudio: true,
          startingFrameImageUrl: portraitUrl,
          referenceImageUrls: [],
          referenceAudioUrls: resolvedAudioUrls,
          referenceAudioDurationSeconds: resolvedAudioDurations,
          providerOperationId,
          providerOutputUrl,
          onOperationCreated: async (operationId: string) => {
            await context.store.markGenerationProviderSubmitted({
              jobId: job.id,
              operationKey: clip1OpKey,
              providerOperationId: operationId,
            });
            submitted = true;
          },
          onOperationSucceeded: async (
            operationId: string,
            outputUrl?: string,
            usage?: { costUsd?: number; generationId?: string },
          ) => {
            await context.store.markGenerationProviderSucceeded({
              jobId: job.id,
              metadata: {
                provider: "reapi",
                role: "th_cutout_magi2_clip",
                mode: "cutout",
                model: "magi_2",
                stage2Prompt: magiPrompt,
                ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
                ...(usage?.generationId ? { generationId: usage.generationId } : {}),
              },
              operationKey: clip1OpKey,
              outputUrl,
              providerOperationId: operationId,
            });
          },
        });
        await uploadBufferToStorageFn({
          buffer: magiClipBuffer,
          cacheControl: "public, max-age=31536000, immutable",
          contentType: "video/mp4",
          key: magiClipCacheKey,
        });
      } catch (error) {
        if (error instanceof ProviderOperationTerminalError) {
          await context.store.markGenerationProviderFailed({
            errorCode: error.code,
            errorMessage: error.message,
            jobId: job.id,
            operationKey: clip1OpKey,
            retryAllowed: false,
          });
          throw error;
        }
        if (submitted || providerOperationId) {
          throw toProviderPollingRetry(error);
        }
        return persistProviderSubmissionFailure({
          error,
          jobId: job.id,
          operationKey: clip1OpKey,
          store: context.store,
        });
      }
    }

    await context.checkpoint({
      progress: 64,
      stage: "compositing_talking_head_video",
      status: "processing",
    });

    const [extractedSpeech, probedVideoDuration, downloadedSegments] = await Promise.all([
      extractVideoSpeechFn(magiClipBuffer),
      probeMediaDurationFn(magiClipBuffer, "mp4").catch(() => null),
      downloadBackgroundMediaSegments(),
    ]);
    const actualClipSec = Math.max(
      1,
      Math.round(
        (probedVideoDuration ?? extractedSpeech?.durationSec ?? magiDurationSeconds) * 1000,
      ) / 1000,
    );

    // Run cached ElevenLabs Scribe STT on MAGI-2's native speech audio for exact word timestamps
    // (used for burned captions, beat-synced slides, and center_to_bottom_left transitions).
    // Never fail a completed paid MAGI-2 video if Scribe is unavailable or detects non-English speech.
    let scribeWords: ElevenLabsWordTimestamp[] = [];
    const needsScribeTimings = Boolean(
      extractedSpeech &&
        (avatar.burnCaptions ||
          avatar.cutoutLayout === "center_to_bottom_left" ||
          avatar.backgroundMedia.some((seg) => Boolean(cleanSection(seg.scriptLine)))),
    );
    if (needsScribeTimings && extractedSpeech) {
      const scribeCacheKey = `${basePrefix}/th-magi2-scribe-alignment.json`;
      const cachedScribe = await getStoredObjectFn(scribeCacheKey);
      if (cachedScribe) {
        try {
          const cachedBytes = await downloadCachedUrlBuffer(cachedScribe.url, 5 * 1024 * 1024);
          const parsed = JSON.parse(cachedBytes.toString("utf8")) as {
            words?: ElevenLabsWordTimestamp[];
          };
          if (Array.isArray(parsed.words)) {
            scribeWords = parsed.words;
          }
        } catch {
          scribeWords = [];
        }
      } else {
        try {
          if (options.transcribeCutoutSpeechFn) {
            scribeWords = await options.transcribeCutoutSpeechFn(
              extractedSpeech.scribeWavBuffer,
              extractedSpeech.durationMs,
            );
          } else {
            const scribeApiKey = resolveScribeElevenLabsApiKey();
            if (scribeApiKey) {
              const scribeDir = await mkdtemp(join(tmpdir(), "ugc-magi2-scribe-"));
              try {
                const wavPath = join(scribeDir, "speech.wav");
                await writeFile(wavPath, extractedSpeech.scribeWavBuffer);
                const scribeProvider = createScribeTranscriptionProvider(scribeApiKey);
                const prepared = await scribeProvider.prepare(wavPath, extractedSpeech.durationMs);
                const transcript = await prepared.submit();
                scribeWords = transcript.words.map((w) => ({
                  word: w.text,
                  start: Math.round((w.startMs / 1000) * 1000) / 1000,
                  end: Math.round((w.endMs / 1000) * 1000) / 1000,
                }));
              } finally {
                await rm(scribeDir, { recursive: true, force: true });
              }
            }
          }
          if (scribeWords.length > 0) {
            await uploadBufferToStorageFn({
              buffer: Buffer.from(JSON.stringify({ words: scribeWords }), "utf8"),
              cacheControl: "public, max-age=31536000, immutable",
              contentType: "application/json",
              key: scribeCacheKey,
            }).catch(() => undefined);
          }
        } catch (scribeErr) {
          console.warn("[talking-head-avatar] MAGI-2 Scribe STT fallback (non-fatal):", {
            jobId: job.id,
            message: scribeErr instanceof Error ? scribeErr.message : String(scribeErr),
          });
          scribeWords = [];
        }
      }
    }

    const scribeDerived =
      scribeWords.length > 0 ? buildCharacterAlignmentFromWords(scribeWords) : null;
    const timingScript = scribeDerived?.text || magiMasterScript.fullScript;
    const timingAlignment = scribeDerived?.alignment ?? {
      characters: [],
      character_start_times_seconds: [],
      character_end_times_seconds: [],
    };
    const magiSplitTimings = resolveTalkingHeadSplitTimings({
      mode: "cutout",
      totalDurationSec: actualClipSec,
      alignment: timingAlignment,
      fullScriptLength: timingScript.length,
      hookEndCharIndex:
        scribeDerived && magiMasterScript.fullScript.length > 0
          ? Math.round(
              (magiMasterScript.hookEndCharIndex / magiMasterScript.fullScript.length) *
                timingScript.length,
            )
          : magiMasterScript.hookEndCharIndex,
      demoEndCharIndex: timingScript.length,
    });
    const beatSlotDurations = resolveBackgroundBeatSlotDurations({
      segments: avatar.backgroundMedia,
      fullScript: timingScript,
      alignment: timingAlignment,
      totalDurationSec: actualClipSec,
    });
    const isBeatSynced = Boolean(
      beatSlotDurations && beatSlotDurations.length === avatar.backgroundMedia.length,
    );
    const backgroundSegments = applyBeatSyncToBackgroundSegments(
      downloadedSegments,
      isBeatSynced ? beatSlotDurations : null,
    );
    const cutoutSplitSec = resolveCutoutSplitSec({
      cutoutLayout: avatar.cutoutLayout,
      isBeatSynced,
      beatSlotDurations,
      demoScript: avatar.demoScript,
      hookEndSec: magiSplitTimings.hookEndSec,
      totalDurationSec: actualClipSec,
    });

    const magiFinalBuffer = await composeCutoutFn({
      avatarGreenVideoBuffer: magiClipBuffer,
      mattingMode: "rvm",
      backgroundSegments,
      splitSec: cutoutSplitSec,
      layout: avatar.cutoutLayout,
      cutoutOutline: avatar.cutoutOutline === true,
      masterAudioBuffer: extractedSpeech?.masterAudioBuffer ?? null,
      keepBackgroundAudio: avatar.demoAudioMode === "original",
      totalDurationSec: actualClipSec,
      aspectRatio,
      words: scribeWords,
      burnCaptions: Boolean(avatar.burnCaptions && scribeWords.length > 0),
      captionStyle: avatar.captionStyle,
    });

    let actualDurationSeconds = actualClipSec;
    try {
      actualDurationSeconds = readMp4DurationSeconds(magiFinalBuffer);
    } catch {
      // Keep probed clip duration if container duration metadata is minimal.
    }

    return {
      buffer: magiFinalBuffer,
      operationKey: clip1OpKey,
      provider: "reapi",
      actualDurationSeconds,
      finalPrompt: magiPrompt,
    };
  }

  // =========================================================================
  // STAGE 1: Portrait / Scene Image (GCS-cached; Cutout reuses across jobs!)
  // =========================================================================
  let portraitImageUrl = "";
  let portraitFingerprintKey = "";
  if (avatar.mode === "cutout") {
    portraitImageUrl = await resolveCutoutGreenScreenPortrait();
  } else if (!avatar.sourceFrameUrl && avatar.sceneSetting === "influencer_photo") {
    // Fastest From-Scratch path: animate the user's primary influencer photo directly (0 Stage 1 calls!).
    // Keep the canonical stored referenceImageUrls[0] for requestFingerprint so rotating GCS signed URLs
    // across worker polling retries never trigger a fingerprint mismatch on th-avatar-clip-1/2.
    await context.checkpoint({
      progress: 16,
      stage: "preparing_talking_head_scene_frame",
      status: "processing",
    });
    const signedPhotos = await ensureResolvedPhotos();
    if (!signedPhotos[0] || !params.referenceImageUrls[0]) {
      throw new ProviderRequestNotSubmittedError(
        "Choose at least one influencer photo before generating.",
      );
    }
    portraitImageUrl = signedPhotos[0];
    portraitFingerprintKey = params.referenceImageUrls[0];
  } else if (!avatar.sourceFrameUrl && avatar.sceneSetting && avatar.sceneSetting !== "influencer_photo") {
    const generatedSetting = avatar.sceneSetting;
    // From-Scratch UGC Setting path: generate & cache a photorealistic portrait in the chosen setting ($0 on repeat!).
    await context.checkpoint({
      progress: 12,
      stage: "preparing_talking_head_scene_frame",
      status: "processing",
    });
    const signedPhotos = await ensureResolvedPhotos();
    const downloadedPhotos = await Promise.all(signedPhotos.map((url) => downloadImageBytes(url)));
    const cacheKey = buildSettingScenePortraitCacheKey(
      userId,
      generatedSetting,
      aspectRatio,
      downloadedPhotos.map((item) => item.buffer),
    );
    const cachedScenePortrait = await getStoredObject(cacheKey);
    if (cachedScenePortrait) {
      portraitImageUrl = cachedScenePortrait.url;
    } else {
      const settingOpKey = "th-avatar-setting-portrait";
      const portraitFingerprint = createGenerationRequestFingerprint({
        stage: "th_avatar_setting_portrait",
        setting: generatedSetting,
        aspectRatio,
        cacheKey,
        referenceImageUrls: params.referenceImageUrls,
        userId,
      });
      const reservation = await context.store.reserveGenerationProviderOperation({
        jobId: job.id,
        metadata: { role: "th_avatar_setting_portrait", setting: generatedSetting, cacheKey },
        operationKey: settingOpKey,
        provider: "openrouter",
        requestFingerprint: portraitFingerprint,
      });
      assertProviderOperationCanContinue(reservation);
      try {
        await context.checkpoint({
          progress: 20,
          stage: "waiting_for_scene_frame_provider",
          status: "waiting_external_service",
        });
        const generatedPortrait = await generateTalkingHeadSettingPortraitBuffer({
          setting: generatedSetting,
          aspectRatio,
          influencerImages: downloadedPhotos.map((item) => ({
            data: item.buffer.toString("base64"),
            mimeType: item.mimeType,
          })),
        });
        const uploaded = await uploadBufferToStorage({
          buffer: generatedPortrait.buffer,
          cacheControl: "public, max-age=31536000, immutable",
          contentType: generatedPortrait.contentType,
          key: cacheKey,
        });
        await context.store.markGenerationOutputPersisted({
          jobId: job.id,
          metadata: {
            provider: "openrouter",
            role: "th_avatar_setting_portrait",
            setting: generatedSetting,
            model: generatedPortrait.model,
            ...(generatedPortrait.requestId ? { generationId: generatedPortrait.requestId } : {}),
          },
          operationKey: settingOpKey,
          outputReference: uploaded.key,
          outputUrl: uploaded.url,
        });
        portraitImageUrl = uploaded.url;
      } catch (error) {
        return persistSyncPortraitStageFailure({
          error,
          jobId: job.id,
          operationKey: settingOpKey,
          store: context.store,
        });
      }
    }
  } else {
    if (!avatar.sourceFrameUrl) {
      throw new ProviderRequestNotSubmittedError(
        "Full, Talk + Demo, and Sandwich modes require a verified scene reference frame or setting.",
      );
    }
    const legacySceneKey = `${basePrefix}/th-avatar-scene-frame.png`;
    const existingLegacyScene = await getStoredObject(legacySceneKey);
    if (existingLegacyScene) {
      portraitImageUrl = existingLegacyScene.url;
    } else {
      const sceneOpKey = "th-avatar-scene-frame-reapi";
      const existingSceneOp = await context.store.getGenerationProviderOperation({
        jobId: job.id,
        operationKey: sceneOpKey,
      });
      const sceneAlreadySubmitted = Boolean(
        existingSceneOp?.provider_operation_id &&
          ["submitted", "provider_succeeded", "output_persisted"].includes(existingSceneOp.status),
      );
      if (!sceneAlreadySubmitted) {
        await context.checkpoint({
          progress: 12,
          stage: "preparing_talking_head_scene_frame",
          status: "processing",
        });
      }
      const signedPhotos = await ensureResolvedPhotos();
      const downloadedPhotos = await Promise.all(signedPhotos.map((url) => downloadImageBytesFn(url)));
      const sharedSceneKey = buildReferenceScenePortraitCacheKey({
        userId,
        referenceKey: avatar.referenceId || avatar.sourceFrameUrl,
        frameKey: avatar.frameSha256 || avatar.sourceFrameUrl,
        aspectRatio,
        photoBuffers: downloadedPhotos.map((item) => item.buffer),
      });
      const existingSharedScene = await getStoredObjectFn(sharedSceneKey);
      if (existingSharedScene) {
        portraitImageUrl = existingSharedScene.url;
      } else {
        const sceneFingerprint = createGenerationRequestFingerprint({
          stage: "th_avatar_scene_frame",
          aspectRatio,
          sourceFrameUrl: avatar.sourceFrameUrl,
          referenceImageUrls: params.referenceImageUrls,
          videoId,
        });
        const sceneReservation = await context.store.reserveGenerationProviderOperation({
          jobId: job.id,
          metadata: { role: "th_avatar_scene_frame", cacheKey: sharedSceneKey },
          operationKey: sceneOpKey,
          provider: "reapi",
          requestFingerprint: sceneFingerprint,
        });
        const sceneAction = assertProviderOperationCanContinue(sceneReservation);
        let sceneSubmitted = sceneAction === "resume";
        const sceneOperationId =
          sceneAction === "resume"
            ? sceneReservation.operation.provider_operation_id ?? undefined
            : undefined;
        const sceneOutputUrl =
          sceneAction === "resume"
            ? sceneReservation.operation.output_url ?? undefined
            : undefined;
        try {
          await context.checkpoint({
            progress: 20,
            stage: "waiting_for_scene_frame_provider",
            status: "waiting_external_service",
          });
          const swapped = await generateReapiTalkingHeadSceneFrameFn({
            sourceFrameUrl: avatar.sourceFrameUrl,
            referenceImageUrls: signedPhotos,
            aspectRatio,
            providerOperationId: sceneOperationId,
            providerOutputUrl: sceneOutputUrl,
            onOperationCreated: async (operationId) => {
              await context.store.markGenerationProviderSubmitted({
                jobId: job.id,
                operationKey: sceneOpKey,
                providerOperationId: operationId,
              });
              sceneSubmitted = true;
            },
            onOperationSucceeded: async (operationId, outputUrl, usage) => {
              await context.store.markGenerationProviderSucceeded({
                jobId: job.id,
                metadata: {
                  provider: "reapi",
                  role: "th_avatar_scene_frame",
                  cacheKey: sharedSceneKey,
                  ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
                  ...(usage?.generationId ? { generationId: usage.generationId } : {}),
                },
                operationKey: sceneOpKey,
                outputUrl,
                providerOperationId: operationId,
              });
            },
          });
          const uploadedScene = await uploadBufferToStorageFn({
            buffer: swapped.buffer,
            cacheControl: "public, max-age=31536000, immutable",
            contentType: swapped.contentType,
            key: sharedSceneKey,
          });
          await context.store.markGenerationOutputPersisted({
            jobId: job.id,
            metadata: { provider: "reapi", role: "th_avatar_scene_frame", cacheKey: sharedSceneKey },
            operationKey: sceneOpKey,
            outputReference: uploadedScene.key,
            outputUrl: uploadedScene.url,
          });
          portraitImageUrl = uploadedScene.url;
        } catch (error) {
          if (error instanceof ProviderOperationTerminalError) {
            await context.store.markGenerationProviderFailed({
              errorCode: error.code,
              errorMessage: error.message,
              jobId: job.id,
              operationKey: sceneOpKey,
              retryAllowed: false,
            });
            throw error;
          }
          if (sceneSubmitted || sceneOperationId) {
            throw toProviderPollingRetry(error);
          }
          return persistProviderSubmissionFailure({
            error,
            jobId: job.id,
            operationKey: sceneOpKey,
            store: context.store,
          });
        }
      }
    }
  }

  const isSourceAudioMotion = Boolean(
    params.videoProvider === "reapi" &&
      avatar.useSourceAudioMotion === true &&
      avatar.mode !== "cutout",
  );

  if (isSourceAudioMotion) {
    if (!avatar.sourceVideoUrl || !avatar.sourceMotionSegments?.length) {
      throw new ProviderRequestNotSubmittedError(
        "Original sound mode requires a verified Talking Head source video and segment timings.",
      );
    }
    const sourceSegments = avatar.sourceMotionSegments;
    const hookSpec = sourceSegments[0]!;
    const outroSpec = avatar.mode === "sandwich" ? sourceSegments[1] : undefined;
    if (avatar.mode === "sandwich" && !outroSpec) {
      throw new ProviderRequestNotSubmittedError(
        "Talk → Demo → Talk Original sound mode requires both Hook and Outro source segments.",
      );
    }

    await context.checkpoint({
      progress: 30,
      stage: "preparing_motion_source_segments",
      status: "processing",
    });

    const sourceMp4Buffer = await downloadSourceVideoFn(avatar.sourceVideoUrl);
    const [hookSlice, outroSlice] = await Promise.all([
      extractSourceMotionSegment(sourceMp4Buffer, hookSpec.startSec, hookSpec.endSec),
      outroSpec
        ? extractSourceMotionSegment(sourceMp4Buffer, outroSpec.startSec, outroSpec.endSec)
        : Promise.resolve(null),
    ]);

    async function runSourceMotionSegmentClip(spec: {
      role: "hook" | "outro";
      slice: { videoBuffer: Buffer; audioBuffer: Buffer | null; durationSec: number };
      operationKey: string;
      cacheKey: string;
      drivingCacheKey: string;
      markSegmentPersisted: boolean;
    }): Promise<Buffer> {
      const cachedClip = await getStoredObjectFn(spec.cacheKey);
      if (cachedClip) {
        return await downloadCachedUrlBuffer(cachedClip.url, MAX_VIDEO_DOWNLOAD_BYTES);
      }

      const existingOp = await context.store.getGenerationProviderOperation({
        jobId: job.id,
        operationKey: spec.operationKey,
      });
      const alreadySubmitted = Boolean(
        existingOp?.provider_operation_id &&
          ["submitted", "provider_succeeded", "output_persisted"].includes(existingOp.status),
      );
      let drivingVideoUrl = "";
      if (!alreadySubmitted) {
        const cachedDriving = await getStoredObjectFn(spec.drivingCacheKey);
        if (cachedDriving) {
          drivingVideoUrl = cachedDriving.url;
        } else {
          const needsPad = spec.slice.durationSec < MOTION_CONTROL_MIN_DRIVING_SECONDS;
          const drivingBytes = needsPad
            ? await padShortMotionControlVideo(
                spec.slice.videoBuffer,
                spec.slice.durationSec,
                undefined,
                Boolean(spec.slice.audioBuffer),
              )
            : spec.slice.videoBuffer;
          const uploadedDriving = await uploadBufferToStorageFn({
            buffer: drivingBytes,
            cacheControl: "public, max-age=31536000, immutable",
            contentType: "video/mp4",
            key: spec.drivingCacheKey,
          });
          drivingVideoUrl = uploadedDriving.url;
        }
      }

      const segmentTag =
        spec.role === "hook" ? "th_source_motion_hook" : "th_source_motion_outro";
      const requestFingerprint = createGenerationRequestFingerprint({
        stage: segmentTag,
        model: "kling_motion_control",
        provider: "reapi",
        aspectRatio,
        imageUrl: portraitFingerprintKey || portraitImageUrl,
        sourceVideoUrl: avatar.sourceVideoUrl,
        role: spec.role,
        durationSec: spec.slice.durationSec,
        videoId,
      });
      const reservation = await context.store.reserveGenerationProviderOperation({
        jobId: job.id,
        metadata: {
          role: segmentTag,
          mode: avatar.mode,
          model: "kling_motion_control",
        },
        operationKey: spec.operationKey,
        provider: "reapi",
        requestFingerprint,
      });
      const action = assertProviderOperationCanContinue(reservation);
      let submitted = action === "resume";
      const providerOperationId =
        action === "resume" ? reservation.operation.provider_operation_id ?? undefined : undefined;
      const providerOutputUrl =
        action === "resume" ? reservation.operation.output_url ?? undefined : undefined;

      try {
        let clipBuffer = await generateReapiMotionControlFn({
          sceneFrameUrl: portraitImageUrl,
          drivingVideoUrl,
          generateAudio: Boolean(spec.slice.audioBuffer),
          providerOperationId,
          providerOutputUrl,
          onOperationCreated: async (operationId) => {
            await context.store.markGenerationProviderSubmitted({
              jobId: job.id,
              operationKey: spec.operationKey,
              providerOperationId: operationId,
            });
            submitted = true;
          },
          onOperationSucceeded: async (operationId, outputUrl, usage) => {
            await context.store.markGenerationProviderSucceeded({
              jobId: job.id,
              metadata: {
                provider: "reapi",
                role: segmentTag,
                mode: avatar.mode,
                model: "kling_motion_control",
                ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
                ...(usage?.generationId ? { generationId: usage.generationId } : {}),
              },
              operationKey: spec.operationKey,
              outputUrl,
              providerOperationId: operationId,
            });
          },
        });
        if (spec.slice.durationSec < MOTION_CONTROL_MIN_DRIVING_SECONDS) {
          clipBuffer = await trimMotionControlVideo(clipBuffer, spec.slice.durationSec);
        }
        const uploadedClip = await uploadBufferToStorageFn({
          buffer: clipBuffer,
          cacheControl: "public, max-age=31536000, immutable",
          contentType: "video/mp4",
          key: spec.cacheKey,
        });
        if (spec.markSegmentPersisted) {
          await context.store.markGenerationOutputPersisted({
            jobId: job.id,
            metadata: {
              provider: "reapi",
              role: segmentTag,
              mode: avatar.mode,
              model: "kling_motion_control",
            },
            operationKey: spec.operationKey,
            outputReference: uploadedClip.key,
            outputUrl: uploadedClip.url,
          });
        }
        return clipBuffer;
      } catch (error) {
        if (error instanceof ProviderOperationTerminalError) {
          await context.store.markGenerationProviderFailed({
            errorCode: error.code,
            errorMessage: error.message,
            jobId: job.id,
            operationKey: spec.operationKey,
            retryAllowed: false,
          });
          throw error;
        }
        if (submitted || providerOperationId) {
          throw toProviderPollingRetry(error);
        }
        return persistProviderSubmissionFailure({
          error,
          jobId: job.id,
          operationKey: spec.operationKey,
          store: context.store,
        });
      }
    }

    await context.checkpoint({
      progress: 45,
      stage: "waiting_for_video_provider",
      status: "waiting_external_service",
    });

    const [mcClip1Buffer, mcClip2Buffer] = outroSlice
      ? await Promise.all([
          runSourceMotionSegmentClip({
            role: "hook",
            slice: hookSlice,
            operationKey: clip1OpKey,
            cacheKey: `${basePrefix}/th-avatar-clip-1.mp4`,
            drivingCacheKey: `${basePrefix}/th-mc-driving-hook.mp4`,
            markSegmentPersisted: false,
          }),
          runSourceMotionSegmentClip({
            role: "outro",
            slice: outroSlice,
            operationKey: clip2OpKey,
            cacheKey: `${basePrefix}/th-avatar-clip-2.mp4`,
            drivingCacheKey: `${basePrefix}/th-mc-driving-outro.mp4`,
            markSegmentPersisted: true,
          }),
        ])
      : [
          await runSourceMotionSegmentClip({
            role: "hook",
            slice: hookSlice,
            operationKey: clip1OpKey,
            cacheKey: `${basePrefix}/th-avatar-clip-1.mp4`,
            drivingCacheKey: `${basePrefix}/th-mc-driving-hook.mp4`,
            markSegmentPersisted: false,
          }),
          undefined,
        ];

    await context.checkpoint({
      progress: 72,
      stage: "compositing_talking_head_video",
      status: "processing",
    });

    const rawDemoSegments =
      avatar.mode === "full" ? [] : await downloadBackgroundMediaSegments();
    const safeHookSec = Math.max(0.5, hookSlice.durationSec);
    const safeOutroSec = outroSlice ? Math.max(0.5, outroSlice.durationSec) : 0;
    const maxTotalCapSec = Math.min(90, avatar.maxTotalSeconds ?? 90);
    const demoBudgetSec =
      avatar.mode === "full"
        ? 0
        : Math.max(
            0.5,
            Math.round((maxTotalCapSec - (safeHookSec + safeOutroSec)) * 1000) / 1000,
          );
    const mcFinalBuffer = await composeTalkDemoFn({
      demoAudioMode: "original",
      hookVideoBuffer: mcClip1Buffer,
      ...(hookSlice.audioBuffer ? { hookAudioBuffer: hookSlice.audioBuffer } : {}),
      hookDurationSec: safeHookSec,
      demoSegments: rawDemoSegments,
      demoDurationSec: demoBudgetSec,
      ...(mcClip2Buffer && outroSlice
        ? {
            outroVideoBuffer: mcClip2Buffer,
            ...(outroSlice.audioBuffer ? { outroAudioBuffer: outroSlice.audioBuffer } : {}),
            outroDurationSec: safeOutroSec,
          }
        : {}),
      totalDurationSec: maxTotalCapSec,
      aspectRatio,
      words: [],
      burnCaptions: false,
    });
    let actualDurationSeconds = Math.round((safeHookSec + safeOutroSec) * 1000) / 1000;
    try {
      actualDurationSeconds = readMp4DurationSeconds(mcFinalBuffer);
    } catch {
      // Keep fallback duration if container metadata is minimal.
    }
    return {
      buffer: mcFinalBuffer,
      operationKey: clip1OpKey,
      provider: "reapi",
      actualDurationSeconds,
      finalPrompt: `Talking Head Original Sound (${avatar.mode})`,
    };
  }

  const keepOriginalDemoAudio =
    (avatar.mode === "talk_demo" || avatar.mode === "sandwich") &&
    avatar.demoAudioMode === "original";
  const isReapiDemoVideo = Boolean(
    params.videoProvider === "reapi" &&
      keepOriginalDemoAudio &&
      (params.videoModel === "seedance_2_5" ||
        params.videoModel === "wan_3_0" ||
        params.videoModel === "kling_4_0"),
  );

  if (isReapiDemoVideo) {
    const reapiModel = params.videoModel!;
    const reapiResolution: "480p" | "720p" | "1080p" =
      reapiModel === "seedance_2_5"
        ? params.resolution === "480p"
          ? "480p"
          : "720p"
        : params.resolution ?? "720p";
    const signedPhotos = await ensureResolvedPhotos();
    const rawAudioUrls = params.referenceAudioUrls ?? [];
    let resolvedAudioUrls: string[] = [];
    let resolvedAudioDurations: number[] = [];
    if (rawAudioUrls.length === 1) {
      if (reapiModel !== "seedance_2_5" && reapiModel !== "wan_3_0") {
        throw new ProviderRequestNotSubmittedError(
          "Choose Seedance 2.5 or WAN 3.0 to use a voice reference.",
        );
      }
      const signedVoiceUrl = await resolveOwnedPrivateMediaUrl(
        rawAudioUrls[0]!,
        job.user_id ?? userId,
      );
      const minSeconds = reapiModel === "seedance_2_5" ? 5 : 1;
      const maxSeconds = reapiModel === "seedance_2_5" ? 30 : 15;
      const maxBytes = 15 * 1024 ** 2;
      let duration: number;
      try {
        const bytes = await downloadAudioToBuffer(signedVoiceUrl, {
          maxBytes,
          timeoutMs: 30_000,
          redirect: "error",
        });
        duration = await probeAudio(bytes, {}, { maxBytes, formats: "mp3,wav" });
      } catch (cause) {
        throw new ProviderRequestNotSubmittedError(
          "Could not verify the voice reference. Choose a complete, playable MP3 or WAV file.",
          {
            cause,
            retryable: !(cause instanceof AudioError) || cause.status === 503,
          },
        );
      }
      if (duration < minSeconds || duration > maxSeconds) {
        throw new ProviderRequestNotSubmittedError(
          `Choose a voice reference that measures ${minSeconds} to ${maxSeconds} seconds.`,
        );
      }
      resolvedAudioUrls = [signedVoiceUrl];
      resolvedAudioDurations = [duration];
    }

    const hasVoiceReference = resolvedAudioUrls.length === 1;
    const extraIdentityPhotos = signedPhotos.filter((url) => url !== portraitImageUrl);
    const hookText = cleanSection(avatar.hookScript);
    const outroText = avatar.mode === "sandwich" ? cleanSection(avatar.outroScript) : "";
    const hookClipSec = resolveTalkingHeadDemoClipDurationSeconds(
      reapiModel,
      hookText,
      avatar.voiceSpeed,
    );
    const outroClipSec = outroText
      ? resolveTalkingHeadDemoClipDurationSeconds(reapiModel, outroText, avatar.voiceSpeed)
      : 0;
    const promptLimit = getVideoPromptCharacterLimit({
      model: reapiModel,
      provider: "reapi",
      hasReferenceVideo: false,
    });
    const buildSegmentPrompt = (segmentRole: "hook" | "outro", script: string, durationSec: number) => {
      const base = buildTalkingHeadAutoStage2Prompt({
        referenceId: avatar.referenceId,
        referenceScenePrompt: avatar.referenceScenePrompt,
        script,
        durationSeconds: durationSec,
        generateAudio: true,
        voiceReference: hasVoiceReference,
        identityPhotoCount: extraIdentityPhotos.length,
        deliveryStyle:
          segmentRole === "outro"
            ? [
                avatar.deliveryStyle?.trim(),
                "Closing reaction right after showing the app demo in the same room, framing, wardrobe, and emotional intensity.",
              ]
                .filter(Boolean)
                .join(" ")
            : avatar.deliveryStyle,
      });
      return typeof promptLimit === "number" && base.length > promptLimit
        ? base.slice(0, promptLimit)
        : base;
    };
    const hookReapiPrompt = buildSegmentPrompt("hook", hookText, hookClipSec);
    const outroReapiPrompt = outroText ? buildSegmentPrompt("outro", outroText, outroClipSec) : "";

    async function runReapiTalkingClip(spec: {
      operationKey: string;
      cacheKey: string;
      durationSeconds: number;
      prompt: string;
      segmentTag: string;
      markSegmentPersisted: boolean;
    }): Promise<Buffer> {
      const cachedClip = await getStoredObjectFn(spec.cacheKey);
      if (cachedClip) {
        return await downloadCachedUrlBuffer(cachedClip.url, MAX_VIDEO_DOWNLOAD_BYTES);
      }
      const requestFingerprint = createGenerationRequestFingerprint({
        stage: spec.segmentTag,
        model: reapiModel,
        provider: "reapi",
        resolution: reapiResolution,
        aspectRatio,
        durationSeconds: spec.durationSeconds,
        imageUrl: portraitFingerprintKey || portraitImageUrl,
        referenceImageUrls: params.referenceImageUrls,
        ...(rawAudioUrls.length ? { referenceAudioUrls: rawAudioUrls } : {}),
        prompt: spec.prompt,
        videoId,
      });
      const reservation = await context.store.reserveGenerationProviderOperation({
        jobId: job.id,
        metadata: { role: spec.segmentTag, mode: avatar.mode, model: reapiModel },
        operationKey: spec.operationKey,
        provider: "reapi",
        requestFingerprint,
      });
      const action = assertProviderOperationCanContinue(reservation);
      let submitted = action === "resume";
      const providerOperationId =
        action === "resume" ? reservation.operation.provider_operation_id ?? undefined : undefined;
      const providerOutputUrl =
        action === "resume" ? reservation.operation.output_url ?? undefined : undefined;
      try {
        const clipBuffer = await generateReapiVideoFn({
          model: reapiModel,
          prompt: spec.prompt,
          aspectRatio,
          durationSeconds: spec.durationSeconds,
          resolution: reapiResolution,
          generateAudio: true,
          ...(hasVoiceReference
            ? {
                startingFrameImageUrl: undefined,
                referenceImageUrls: [portraitImageUrl, ...extraIdentityPhotos],
                referenceAudioUrls: resolvedAudioUrls,
                referenceAudioDurationSeconds: resolvedAudioDurations,
              }
            : {
                startingFrameImageUrl: portraitImageUrl,
                referenceImageUrls: extraIdentityPhotos,
                referenceAudioUrls: [],
                referenceAudioDurationSeconds: [],
              }),
          providerOperationId,
          providerOutputUrl,
          onOperationCreated: async (operationId) => {
            await context.store.markGenerationProviderSubmitted({
              jobId: job.id,
              operationKey: spec.operationKey,
              providerOperationId: operationId,
            });
            submitted = true;
          },
          onOperationSucceeded: async (operationId, outputUrl, usage) => {
            await context.store.markGenerationProviderSucceeded({
              jobId: job.id,
              metadata: {
                provider: "reapi",
                role: spec.segmentTag,
                mode: avatar.mode,
                model: reapiModel,
                stage2Prompt: spec.prompt,
                ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
                ...(usage?.generationId ? { generationId: usage.generationId } : {}),
              },
              operationKey: spec.operationKey,
              outputUrl,
              providerOperationId: operationId,
            });
          },
        });
        const uploadedClip = await uploadBufferToStorageFn({
          buffer: clipBuffer,
          cacheControl: "public, max-age=31536000, immutable",
          contentType: "video/mp4",
          key: spec.cacheKey,
        });
        if (spec.markSegmentPersisted) {
          await context.store.markGenerationOutputPersisted({
            jobId: job.id,
            metadata: { provider: "reapi", role: spec.segmentTag, mode: avatar.mode, model: reapiModel },
            operationKey: spec.operationKey,
            outputReference: uploadedClip.key,
            outputUrl: uploadedClip.url,
          });
        }
        return clipBuffer;
      } catch (error) {
        if (error instanceof ProviderOperationTerminalError) {
          await context.store.markGenerationProviderFailed({
            errorCode: error.code,
            errorMessage: error.message,
            jobId: job.id,
            operationKey: spec.operationKey,
            retryAllowed: false,
          });
          throw error;
        }
        if (submitted || providerOperationId) {
          throw toProviderPollingRetry(error);
        }
        return persistProviderSubmissionFailure({
          error,
          jobId: job.id,
          operationKey: spec.operationKey,
          store: context.store,
        });
      }
    }

    await context.checkpoint({
      progress: 45,
      stage: "waiting_for_video_provider",
      status: "waiting_external_service",
    });

    const [reapiClip1Buffer, reapiClip2Buffer] =
      avatar.mode === "sandwich" && outroText
        ? await Promise.all([
            runReapiTalkingClip({
              operationKey: clip1OpKey,
              cacheKey: `${basePrefix}/th-avatar-clip-1.mp4`,
              durationSeconds: hookClipSec,
              prompt: hookReapiPrompt,
              segmentTag: "th_reapi_hook_clip",
              markSegmentPersisted: false,
            }),
            runReapiTalkingClip({
              operationKey: clip2OpKey,
              cacheKey: `${basePrefix}/th-avatar-clip-2.mp4`,
              durationSeconds: outroClipSec,
              prompt: outroReapiPrompt,
              segmentTag: "th_reapi_outro_clip",
              markSegmentPersisted: true,
            }),
          ])
        : [
            await runReapiTalkingClip({
              operationKey: clip1OpKey,
              cacheKey: `${basePrefix}/th-avatar-clip-1.mp4`,
              durationSeconds: hookClipSec,
              prompt: hookReapiPrompt,
              segmentTag: "th_reapi_hook_clip",
              markSegmentPersisted: false,
            }),
            undefined,
          ];

    await context.checkpoint({
      progress: 72,
      stage: "compositing_talking_head_video",
      status: "processing",
    });

    const [actualHookSec, actualOutroSec, rawDemoSegments] = await Promise.all([
      probeMediaDurationFn(reapiClip1Buffer, "mp4").catch(() => hookClipSec),
      reapiClip2Buffer
        ? probeMediaDurationFn(reapiClip2Buffer, "mp4").catch(() => outroClipSec)
        : Promise.resolve(0),
      downloadBackgroundMediaSegments(),
    ]);
    const safeHookSec = Math.max(0.5, actualHookSec || hookClipSec);
    const safeOutroSec = reapiClip2Buffer ? Math.max(0.5, actualOutroSec || outroClipSec) : 0;
    const maxTotalCapSec = Math.min(90, avatar.maxTotalSeconds ?? 90);
    const demoBudgetSec = Math.max(
      0.5,
      Math.round((maxTotalCapSec - (safeHookSec + safeOutroSec)) * 1000) / 1000,
    );
    const reapiFinalBuffer = await composeSeamlessTalkAndDemo({
      demoAudioMode: "original",
      hookVideoBuffer: reapiClip1Buffer,
      hookDurationSec: safeHookSec,
      demoSegments: rawDemoSegments,
      demoDurationSec: demoBudgetSec,
      ...(reapiClip2Buffer
        ? {
            outroVideoBuffer: reapiClip2Buffer,
            outroDurationSec: safeOutroSec,
          }
        : {}),
      totalDurationSec: maxTotalCapSec,
      aspectRatio,
      words: [],
      burnCaptions: false,
    });
    let actualDurationSeconds = Math.round((safeHookSec + safeOutroSec) * 1000) / 1000;
    try {
      actualDurationSeconds = readMp4DurationSeconds(reapiFinalBuffer);
    } catch {
      // Keep fallback duration if container metadata is minimal.
    }
    return {
      buffer: reapiFinalBuffer,
      operationKey: clip1OpKey,
      provider: "reapi",
      actualDurationSeconds,
      finalPrompt: hookReapiPrompt,
    };
  }

  // =========================================================================
  // STAGE 2: ElevenLabs Speech + Exact Millisecond Timestamps (Cached)
  // =========================================================================
  await context.checkpoint({
    progress: 30,
    stage: "generating_talking_head_voice",
    status: "processing",
  });

  async function synthesizeOrLoadCachedSpeech(spec: {
    script: string;
    audioKey: string;
    alignmentKey: string;
  }): Promise<{
    audioBuffer: Buffer;
    audioUrl: string;
    durationSeconds: number;
    words: ElevenLabsWordTimestamp[];
    alignment: ElevenLabsCharacterAlignment;
  }> {
    const [existingAudioObj, existingAlignmentObj] = await Promise.all([
      getStoredObjectFn(spec.audioKey),
      getStoredObjectFn(spec.alignmentKey),
    ]);
    if (existingAudioObj && existingAlignmentObj) {
      const [audioBytes, alignmentBytes] = await Promise.all([
        downloadCachedUrlBuffer(existingAudioObj.url, 25 * 1024 * 1024),
        downloadCachedUrlBuffer(existingAlignmentObj.url, 5 * 1024 * 1024),
      ]);
      const saved = JSON.parse(alignmentBytes.toString("utf8")) as {
        durationSeconds: number;
        words: ElevenLabsWordTimestamp[];
        alignment: ElevenLabsCharacterAlignment;
      };
      return {
        audioBuffer: audioBytes,
        audioUrl: existingAudioObj.url,
        durationSeconds: saved.durationSeconds,
        words: saved.words ?? [],
        alignment: saved.alignment ?? {
          characters: [],
          character_start_times_seconds: [],
          character_end_times_seconds: [],
        },
      };
    }
    const elevenLabs = new ElevenLabsAudio();
    let speech: ElevenLabsSpeechWithTimestampsResult;
    try {
      speech = await elevenLabs.speechWithTimestamps({
        script: spec.script,
        voiceId: avatar.voiceId,
        modelId: avatar.voiceModelId,
        speed: avatar.voiceSpeed,
        stability: resolveAvatarElevenLabsStability(avatar.voiceModelId, avatar.deliveryStyle),
        style: inferElevenLabsStyleFromDeliveryStyle(avatar.deliveryStyle),
        expressiveCues: true,
        deliveryStyle: avatar.deliveryStyle,
      });
    } catch (error) {
      throw classifyElevenLabsAvatarFailure(error);
    }
    let durationSeconds: number;
    try {
      durationSeconds = await probeAudio(speech.audioBuffer, {}, { formats: "mp3,wav" });
    } catch {
      durationSeconds = speech.durationSeconds;
    }
    const [uploadedAudio] = await Promise.all([
      uploadBufferToStorageFn({
        buffer: speech.audioBuffer,
        cacheControl: "public, max-age=31536000, immutable",
        contentType: "audio/mpeg",
        key: spec.audioKey,
      }),
      uploadBufferToStorageFn({
        buffer: Buffer.from(
          JSON.stringify({
            durationSeconds,
            words: speech.words,
            alignment: speech.alignment,
          }),
          "utf8",
        ),
        cacheControl: "public, max-age=31536000, immutable",
        contentType: "application/json",
        key: spec.alignmentKey,
      }),
    ]);
    return {
      audioBuffer: speech.audioBuffer,
      audioUrl: uploadedAudio.url,
      durationSeconds,
      words: speech.words,
      alignment: speech.alignment,
    };
  }

  const masterScript = composeMasterScript(avatar);
  let masterAudioBuffer: Buffer = Buffer.alloc(0);
  let masterAudioUrl = "";
  let totalDurationSec = 0;
  let words: ElevenLabsWordTimestamp[] = [];
  let alignment: ElevenLabsCharacterAlignment = {
    characters: [],
    character_start_times_seconds: [],
    character_end_times_seconds: [],
  };
  let origHookSpeech:
    | {
        audioBuffer: Buffer;
        audioUrl: string;
        durationSeconds: number;
        words: ElevenLabsWordTimestamp[];
      }
    | undefined;
  let origOutroSpeech:
    | {
        audioBuffer: Buffer;
        audioUrl: string;
        durationSeconds: number;
        words: ElevenLabsWordTimestamp[];
      }
    | undefined;

  if (keepOriginalDemoAudio) {
    const hookText = cleanSection(avatar.hookScript);
    const outroText = avatar.mode === "sandwich" ? cleanSection(avatar.outroScript) : "";
    const [hookSpeech, outroSpeech] = await Promise.all([
      synthesizeOrLoadCachedSpeech({
        script: hookText,
        audioKey: `${basePrefix}/th-avatar-hook.mp3`,
        alignmentKey: `${basePrefix}/th-avatar-hook-alignment.json`,
      }),
      outroText
        ? synthesizeOrLoadCachedSpeech({
            script: outroText,
            audioKey: `${basePrefix}/th-avatar-outro.mp3`,
            alignmentKey: `${basePrefix}/th-avatar-outro-alignment.json`,
          })
        : Promise.resolve(undefined),
    ]);
    origHookSpeech = hookSpeech;
    origOutroSpeech = outroSpeech;
    words = hookSpeech.words;
    totalDurationSec =
      Math.round((hookSpeech.durationSeconds + (outroSpeech?.durationSeconds ?? 0)) * 1000) / 1000;
  } else {
    const masterSpeech = await synthesizeOrLoadCachedSpeech({
      script: masterScript.fullScript,
      audioKey: `${basePrefix}/th-avatar-master.mp3`,
      alignmentKey: `${basePrefix}/th-avatar-alignment.json`,
    });
    masterAudioBuffer = masterSpeech.audioBuffer;
    masterAudioUrl = masterSpeech.audioUrl;
    totalDurationSec = masterSpeech.durationSeconds;
    words = masterSpeech.words;
    alignment = masterSpeech.alignment;
  }

  const splitTimings = keepOriginalDemoAudio
    ? {
        hookEndSec: origHookSpeech!.durationSeconds,
        demoEndSec: origHookSpeech!.durationSeconds,
        hookDurationSec: origHookSpeech!.durationSeconds,
        demoDurationSec: 0,
        outroDurationSec: origOutroSpeech?.durationSeconds ?? 0,
      }
    : resolveTalkingHeadSplitTimings({
        mode: avatar.mode,
        totalDurationSec,
        alignment,
        fullScriptLength: masterScript.fullScript.length,
        hookEndCharIndex: masterScript.hookEndCharIndex,
        demoEndCharIndex: masterScript.demoEndCharIndex,
      });
  const { hookEndSec, demoEndSec } = splitTimings;

  // =========================================================================
  // STAGE 3: HeyGen Avatar 6 Turbo — Direct HeyGen v3 (default) or legacy OpenRouter
  // =========================================================================
  async function runAvatar6Clip(spec: {
    operationKey: string;
    cacheKey: string;
    audioUrl: string;
    audioDurationSec: number;
    segmentTag: string;
    markSegmentPersisted: boolean;
    prompt?: string;
  }): Promise<Buffer> {
    const cachedClip = await getStoredObject(spec.cacheKey);
    if (cachedClip) {
      return await downloadCachedUrlBuffer(cachedClip.url, MAX_VIDEO_DOWNLOAD_BYTES);
    }

    const clipPrompt = spec.prompt ?? finalPrompt;
    const requestFingerprint = createGenerationRequestFingerprint({
      stage: spec.segmentTag,
      model: "heygen_avatar_6",
      provider: activeVideoProvider,
      imageUrl: portraitFingerprintKey || portraitImageUrl,
      audioUrl: spec.audioUrl,
      prompt: clipPrompt,
      videoId,
    });
    const reservation = await context.store.reserveGenerationProviderOperation({
      jobId: job.id,
      metadata: { role: spec.segmentTag, mode: avatar.mode },
      operationKey: spec.operationKey,
      provider: activeVideoProvider,
      requestFingerprint,
    });
    const action = assertProviderOperationCanContinue(reservation);
    let submitted = action === "resume";
    const providerOperationId =
      action === "resume" ? reservation.operation.provider_operation_id ?? undefined : undefined;
    const providerOutputUrl =
      action === "resume" ? reservation.operation.output_url ?? undefined : undefined;

    try {
      const clipRequest = {
        imageUrl: portraitImageUrl,
        audioUrl: spec.audioUrl,
        durationSeconds: spec.audioDurationSec,
        prompt: clipPrompt,
        resolution: "1080p" as const,
        motionExpressiveness,
        providerOperationId,
        providerOutputUrl,
        onOperationCreated: async (operationId: string) => {
          await context.store.markGenerationProviderSubmitted({
            jobId: job.id,
            operationKey: spec.operationKey,
            providerOperationId: operationId,
          });
          submitted = true;
        },
        onOperationSucceeded: async (
          operationId: string,
          outputUrl?: string,
          usage?: { costUsd?: number; generationId?: string },
        ) => {
          await context.store.markGenerationProviderSucceeded({
            jobId: job.id,
            metadata: {
              provider: activeVideoProvider,
              role: spec.segmentTag,
              mode: avatar.mode,
              stage2Prompt: clipPrompt,
              ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
              ...(usage?.generationId ? { generationId: usage.generationId } : {}),
            },
            operationKey: spec.operationKey,
            outputUrl,
            providerOperationId: operationId,
          });
        },
      };
      const clipBuffer =
        activeVideoProvider === "openrouter"
          ? await generateOpenRouterAvatar6VideoBuffer(clipRequest)
          : await generateHeyGenAvatar6VideoBuffer(clipRequest);
      const uploadedClip = await uploadBufferToStorage({
        buffer: clipBuffer,
        cacheControl: "public, max-age=31536000, immutable",
        contentType: "video/mp4",
        key: spec.cacheKey,
      });
      if (spec.markSegmentPersisted) {
        await context.store.markGenerationOutputPersisted({
          jobId: job.id,
          metadata: { provider: activeVideoProvider, role: spec.segmentTag, mode: avatar.mode },
          operationKey: spec.operationKey,
          outputReference: uploadedClip.key,
          outputUrl: uploadedClip.url,
        });
      }
      return clipBuffer;
    } catch (error) {
      if (error instanceof ProviderOperationTerminalError) {
        await context.store.markGenerationProviderFailed({
          errorCode: error.code,
          errorMessage: error.message,
          jobId: job.id,
          operationKey: spec.operationKey,
          retryAllowed: false,
        });
        throw error;
      }
      if (submitted || providerOperationId) {
        throw toProviderPollingRetry(error);
      }
      return persistProviderSubmissionFailure({
        error,
        jobId: job.id,
        operationKey: spec.operationKey,
        store: context.store,
      });
    }
  }

  await context.checkpoint({
    progress: 45,
    stage: "waiting_for_video_provider",
    status: "waiting_external_service",
  });

  let clip1Buffer: Buffer;
  let clip2Buffer: Buffer | undefined;

  if (avatar.mode === "full" || avatar.mode === "cutout") {
    clip1Buffer = await runAvatar6Clip({
      operationKey: clip1OpKey,
      cacheKey: `${basePrefix}/th-avatar-clip-1.mp4`,
      audioUrl: masterAudioUrl,
      audioDurationSec: totalDurationSec,
      segmentTag: avatar.mode === "cutout" ? "th_avatar_cutout_clip" : "th_avatar_full_clip",
      markSegmentPersisted: false,
    });
  } else if (keepOriginalDemoAudio && avatar.mode === "talk_demo") {
    clip1Buffer = await runAvatar6Clip({
      operationKey: clip1OpKey,
      cacheKey: `${basePrefix}/th-avatar-clip-1.mp4`,
      audioUrl: origHookSpeech!.audioUrl,
      audioDurationSec: origHookSpeech!.durationSeconds,
      segmentTag: "th_avatar_hook_clip",
      markSegmentPersisted: false,
      prompt: finalPrompt,
    });
  } else if (keepOriginalDemoAudio && avatar.mode === "sandwich") {
    [clip1Buffer, clip2Buffer] = await Promise.all([
      runAvatar6Clip({
        operationKey: clip1OpKey,
        cacheKey: `${basePrefix}/th-avatar-clip-1.mp4`,
        audioUrl: origHookSpeech!.audioUrl,
        audioDurationSec: origHookSpeech!.durationSeconds,
        segmentTag: "th_avatar_hook_clip",
        markSegmentPersisted: false,
        prompt: finalPrompt,
      }),
      runAvatar6Clip({
        operationKey: clip2OpKey,
        cacheKey: `${basePrefix}/th-avatar-clip-2.mp4`,
        audioUrl: origOutroSpeech!.audioUrl,
        audioDurationSec: origOutroSpeech!.durationSeconds,
        segmentTag: "th_avatar_outro_clip",
        markSegmentPersisted: true,
        prompt: outroPrompt,
      }),
    ]);
  } else if (avatar.mode === "talk_demo") {
    const hookAudioKey = `${basePrefix}/th-avatar-hook.mp3`;
    let hookAudioUrl = (await getStoredObject(hookAudioKey))?.url;
    if (!hookAudioUrl) {
      const hookSlice = await sliceAudioSegment(masterAudioBuffer, 0, hookEndSec);
      hookAudioUrl = (
        await uploadBufferToStorage({
          buffer: hookSlice,
          cacheControl: "public, max-age=31536000, immutable",
          contentType: "audio/mpeg",
          key: hookAudioKey,
        })
      ).url;
    }
    clip1Buffer = await runAvatar6Clip({
      operationKey: clip1OpKey,
      cacheKey: `${basePrefix}/th-avatar-clip-1.mp4`,
      audioUrl: hookAudioUrl,
      audioDurationSec: hookEndSec,
      segmentTag: "th_avatar_hook_clip",
      markSegmentPersisted: false,
    });
  } else {
    // Sandwich mode: slice Hook (0 -> hookEndSec) & Outro (demoEndSec -> end)
    // and run BOTH Avatar 6 generations in parallel!
    const hookAudioKey = `${basePrefix}/th-avatar-hook.mp3`;
    const outroAudioKey = `${basePrefix}/th-avatar-outro.mp3`;
    const [existingHookAudio, existingOutroAudio] = await Promise.all([
      getStoredObject(hookAudioKey),
      getStoredObject(outroAudioKey),
    ]);
    const [hookAudioUrl, outroAudioUrl] = await Promise.all([
      existingHookAudio
        ? Promise.resolve(existingHookAudio.url)
        : (async () => {
            const slice = await sliceAudioSegment(masterAudioBuffer, 0, hookEndSec);
            return (
              await uploadBufferToStorage({
                buffer: slice,
                cacheControl: "public, max-age=31536000, immutable",
                contentType: "audio/mpeg",
                key: hookAudioKey,
              })
            ).url;
          })(),
      existingOutroAudio
        ? Promise.resolve(existingOutroAudio.url)
        : (async () => {
            const slice = await sliceAudioSegment(masterAudioBuffer, demoEndSec, totalDurationSec);
            return (
              await uploadBufferToStorage({
                buffer: slice,
                cacheControl: "public, max-age=31536000, immutable",
                contentType: "audio/mpeg",
                key: outroAudioKey,
              })
            ).url;
          })(),
    ]);

    const outroDurationSec = splitTimings.outroDurationSec;
    [clip1Buffer, clip2Buffer] = await Promise.all([
      runAvatar6Clip({
        operationKey: clip1OpKey,
        cacheKey: `${basePrefix}/th-avatar-clip-1.mp4`,
        audioUrl: hookAudioUrl,
        audioDurationSec: splitTimings.hookDurationSec,
        segmentTag: "th_avatar_hook_clip",
        markSegmentPersisted: false,
        prompt: finalPrompt,
      }),
      runAvatar6Clip({
        operationKey: clip2OpKey,
        cacheKey: `${basePrefix}/th-avatar-clip-2.mp4`,
        audioUrl: outroAudioUrl,
        audioDurationSec: outroDurationSec,
        segmentTag: "th_avatar_outro_clip",
        markSegmentPersisted: true,
        prompt: outroPrompt,
      }),
    ]);
  }

  // =========================================================================
  // STAGE 4: $0 FFmpeg Composition (Stitching / Chroma-Key / Captions)
  // =========================================================================
  await context.checkpoint({
    progress: 72,
    stage: "compositing_talking_head_video",
    status: "processing",
  });

  let finalBuffer: Buffer;
  if (avatar.mode === "full") {
    // Always mux our clean master ElevenLabs track onto the Avatar 6 clip because
    // OpenRouter Avatar 6 requests set `generate_audio: false` and may return a silent MP4.
    finalBuffer = await composeSeamlessTalkAndDemo({
      hookVideoBuffer: clip1Buffer,
      hookDurationSec: totalDurationSec,
      demoSegments: [],
      demoDurationSec: 0,
      masterAudioBuffer,
      totalDurationSec,
      aspectRatio,
      words,
      burnCaptions: Boolean(avatar.burnCaptions && words.length > 0),
      captionStyle: avatar.captionStyle,
    });
  } else if (keepOriginalDemoAudio && (avatar.mode === "talk_demo" || avatar.mode === "sandwich")) {
    const rawDemoSegments = await downloadBackgroundMediaSegments();
    const maxTotalCapSec = Math.min(90, avatar.maxTotalSeconds ?? 90);
    const spokenTotalSec =
      origHookSpeech!.durationSeconds + (origOutroSpeech?.durationSeconds ?? 0);
    const demoBudgetSec = Math.max(0.5, Math.round((maxTotalCapSec - spokenTotalSec) * 1000) / 1000);
    finalBuffer = await composeSeamlessTalkAndDemo({
      demoAudioMode: "original",
      hookVideoBuffer: clip1Buffer,
      hookDurationSec: origHookSpeech!.durationSeconds,
      hookAudioBuffer: origHookSpeech!.audioBuffer,
      demoSegments: rawDemoSegments,
      demoDurationSec: demoBudgetSec,
      outroVideoBuffer: clip2Buffer,
      outroDurationSec: avatar.mode === "sandwich" ? origOutroSpeech?.durationSeconds : undefined,
      outroAudioBuffer: origOutroSpeech?.audioBuffer,
      outroWords: origOutroSpeech?.words,
      totalDurationSec: maxTotalCapSec,
      aspectRatio,
      words: origHookSpeech!.words,
      burnCaptions: avatar.burnCaptions,
      captionStyle: avatar.captionStyle,
    });
  } else if (avatar.mode === "talk_demo" || avatar.mode === "sandwich") {
    const demoBeatSlotDurations =
      masterScript.demoText && masterScript.demoStartCharIndex !== null
        ? resolveBackgroundBeatSlotDurations({
            segments: avatar.backgroundMedia,
            fullScript: masterScript.demoText,
            alignment,
            totalDurationSec: splitTimings.demoDurationSec,
            masterWindow: {
              masterCharOffset: masterScript.demoStartCharIndex,
              masterScriptLength: masterScript.fullScript.length,
              masterDurationSec: totalDurationSec,
              windowStartSec: splitTimings.hookEndSec,
            },
          })
        : null;
    const rawDemoSegments = await downloadBackgroundMediaSegments();
    const demoSegments = applyBeatSyncToBackgroundSegments(
      rawDemoSegments,
      demoBeatSlotDurations && demoBeatSlotDurations.length === rawDemoSegments.length
        ? demoBeatSlotDurations
        : null,
    );
    finalBuffer = await composeSeamlessTalkAndDemo({
      hookVideoBuffer: clip1Buffer,
      hookDurationSec: splitTimings.hookDurationSec,
      demoSegments,
      demoDurationSec: splitTimings.demoDurationSec,
      outroVideoBuffer: clip2Buffer,
      outroDurationSec: avatar.mode === "sandwich" ? splitTimings.outroDurationSec : undefined,
      masterAudioBuffer,
      totalDurationSec,
      aspectRatio,
      words,
      burnCaptions: avatar.burnCaptions,
      captionStyle: avatar.captionStyle,
    });
  } else {
    const beatSlotDurations = resolveBackgroundBeatSlotDurations({
      segments: avatar.backgroundMedia,
      fullScript: masterScript.fullScript,
      alignment,
      totalDurationSec,
    });
    const isBeatSynced = Boolean(
      beatSlotDurations && beatSlotDurations.length === avatar.backgroundMedia.length,
    );
    const downloadedSegments = await downloadBackgroundMediaSegments();
    const backgroundSegments = applyBeatSyncToBackgroundSegments(
      downloadedSegments,
      isBeatSynced ? beatSlotDurations : null,
    );
    const cutoutSplitSec = resolveCutoutSplitSec({
      cutoutLayout: avatar.cutoutLayout,
      isBeatSynced,
      beatSlotDurations,
      demoScript: avatar.demoScript,
      hookEndSec,
      totalDurationSec,
    });
    finalBuffer = await composeCutoutFn({
      avatarGreenVideoBuffer: clip1Buffer,
      backgroundSegments,
      splitSec: cutoutSplitSec,
      layout: avatar.cutoutLayout,
      cutoutOutline: avatar.cutoutOutline === true,
      masterAudioBuffer,
      keepBackgroundAudio: avatar.demoAudioMode === "original",
      totalDurationSec,
      aspectRatio,
      words,
      burnCaptions: avatar.burnCaptions,
      captionStyle: avatar.captionStyle,
    });
  }

  let actualDurationSeconds = totalDurationSec;
  try {
    actualDurationSeconds = readMp4DurationSeconds(finalBuffer);
  } catch {
    // Keep probed master audio duration if container duration metadata is minimal.
  }

  return {
    buffer: finalBuffer,
    operationKey: clip1OpKey,
    provider: activeVideoProvider,
    actualDurationSeconds,
    finalPrompt,
  };
}
