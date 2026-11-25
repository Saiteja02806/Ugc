import {
  ElevenLabsAudio,
  findSplitTimestampForCharOffset,
  type ElevenLabsCharacterAlignment,
  type ElevenLabsWordTimestamp,
} from "./elevenlabs-audio.js";
import { probeAudio } from "./audio-media.js";
import { downloadVideoToBuffer } from "./download-video.js";
import {
  assertProviderOperationCanContinue,
  createGenerationRequestFingerprint,
  persistProviderSubmissionFailure,
  ProviderImageResponseError,
  ProviderOperationTerminalError,
  ProviderRequestNotSubmittedError,
  toProviderPollingRetry,
} from "./generation-provider.js";
import { isProviderBalanceFailure } from "./provider-balance.js";
import type { SupabaseJobStore } from "./supabase.js";
import { RetryableJobError } from "../retryable-job-error.js";
import {
  buildCutoutGreenScreenCacheKey,
  buildReferenceScenePortraitCacheKey,
  buildSettingScenePortraitCacheKey,
  CUTOUT_AVATAR_6_PROMPT,
  DEFAULT_AVATAR_6_PROMPT,
  detectImageMimeFromMagicBytes,
  generateCutoutGreenScreenPortraitBuffer,
  generateOpenRouterAvatar6VideoBuffer,
  generateTalkingHeadSettingPortraitBuffer,
  inferAvatarMotionExpressiveness,
  type TalkingHeadSceneSetting,
} from "./openrouter-avatar-video.js";
export { inferAvatarMotionExpressiveness } from "./openrouter-avatar-video.js";
import { resolveOwnedPrivateMediaUrl } from "./private-media.js";
import { generateReapiTalkingHeadSceneFrameBuffer } from "./reapi-motion-control.js";
import {
  getStoredObject,
  uploadBufferToStorage,
} from "./storage.js";
import {
  composeCutoutAvatarExplainer,
  composeSeamlessTalkAndDemo,
  sliceAudioSegment,
  type AvatarCaptionStyle,
  type AvatarCompositorBackgroundSegment,
  type CutoutCompositorLayout,
} from "./talking-head-avatar-compositor.js";
import { readMp4DurationSeconds } from "./video-reference-input.js";
import type { BackgroundJobRow } from "../types.js";
import type { WorkerJobContext } from "../jobs/index.js";

export type TalkingHeadAvatarMode = "full" | "talk_demo" | "sandwich" | "cutout";

export type TalkingHeadAvatarBackgroundInput = {
  assetId: string;
  url: string;
  kind: "image" | "video";
  durationSeconds?: number;
  trimStartSec?: number;
  trimEndSec?: number;
  scriptLine?: string;
};

export type TalkingHeadAvatarJobInput = {
  version: 1;
  mode: TalkingHeadAvatarMode;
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
  const hookSec = estimatePart(params.hookScript);
  const demoSec = params.mode === "full" ? 0 : estimatePart(params.demoScript);
  const outroSec = params.mode === "sandwich" ? estimatePart(params.outroScript) : 0;
  return Math.round((hookSec + demoSec + outroSec) * 10) / 10;
}

export function composeTalkingHeadAvatarSpokenScript(avatar: {
  mode: TalkingHeadAvatarMode;
  hookScript: string;
  demoScript?: string;
  outroScript?: string;
}): string {
  const hook = cleanSection(avatar.hookScript);
  const demo = avatar.mode === "full" ? "" : cleanSection(avatar.demoScript);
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
  if (kind === "video") return "mp4";
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

export function inferElevenLabsStabilityFromDeliveryStyle(deliveryStyle?: string): number {
  const s = (deliveryStyle ?? "").toLowerCase();
  if (!s) return 0.48;
  const negatedHigh = /\b(?:not|never|no|avoid|don't be)\s+(?:excited|energetic|urgent|animated|loud|fast-paced|hyper)\b/u.test(s);
  const hasHigh =
    !negatedHigh &&
    /\b(?:excited|energetic|urgent|stunned|shocked|amazed|animated|punchy|enthusiastic|expressive|hot-take|fast-paced)\b/u.test(s);
  const hasCalm =
    /\b(?:calm|whisper|steady|intimate|warm|earnest|relaxed|dry|matter-of-fact|gentle)\b/u.test(s);
  if (hasHigh && hasCalm) return 0.48;
  if (hasHigh) return 0.38;
  if (hasCalm) return 0.58;
  return 0.48;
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
  },
): string {
  const base = mode === "cutout" ? CUTOUT_AVATAR_6_PROMPT : DEFAULT_AVATAR_6_PROMPT;
  const parts: string[] = [base];
  const style = deliveryStyle?.trim();
  if (style) {
    parts.push(`Delivery tone: ${style.replace(/[.]+$/u, "")}.`);
  }
  if (mode !== "cutout") {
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
  return parts.join(" ").slice(0, 2_000);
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

export async function generateTalkingHeadAvatarVideo(params: {
  job: BackgroundJobRow;
  context: WorkerJobContext;
  userId: string;
  projectId: string;
  videoId: string;
  aspectRatio: "9:16" | "16:9";
  referenceImageUrls: string[];
  avatar: TalkingHeadAvatarJobInput;
  ensureResolvedPhotos: () => Promise<string[]>;
}): Promise<{
  buffer: Buffer;
  operationKey: string;
  provider: "openrouter";
  actualDurationSeconds: number;
  finalPrompt: string;
}> {
  const { job, context, userId, projectId, videoId, aspectRatio, avatar, ensureResolvedPhotos } = params;
  const basePrefix = `videos/hooks/${userId}/${projectId}/${videoId}`;
  const clip1OpKey = "th-avatar-clip-1";
  const clip2OpKey = "th-avatar-clip-2";
  const finalPrompt = buildAvatarPrompt(avatar.mode, avatar.deliveryStyle, {
    referenceScenePrompt: avatar.referenceScenePrompt,
    segmentRole: "hook",
  });
  const outroPrompt = buildAvatarPrompt(avatar.mode, avatar.deliveryStyle, {
    referenceScenePrompt: avatar.referenceScenePrompt,
    segmentRole: "outro",
  });
  const motionExpressiveness = inferAvatarMotionExpressiveness(avatar.deliveryStyle);

  // =========================================================================
  // STAGE 1: Portrait / Scene Image (GCS-cached; Cutout reuses across jobs!)
  // =========================================================================
  let portraitImageUrl = "";
  let portraitFingerprintKey = "";
  if (avatar.mode === "cutout") {
    await context.checkpoint({
      progress: 12,
      stage: "preparing_cutout_portrait",
      status: "processing",
    });
    const signedPhotos = await ensureResolvedPhotos();
    const downloadedPhotos = await Promise.all(signedPhotos.map((url) => downloadImageBytes(url)));
    const cacheKey = buildCutoutGreenScreenCacheKey(
      userId,
      downloadedPhotos.map((item) => item.buffer),
    );
    const cachedPortrait = await getStoredObject(cacheKey);
    if (cachedPortrait) {
      portraitImageUrl = cachedPortrait.url;
    } else {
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
        const generatedPortrait = await generateCutoutGreenScreenPortraitBuffer({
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
            role: "th_avatar_cutout_portrait",
            model: generatedPortrait.model,
            ...(generatedPortrait.requestId ? { generationId: generatedPortrait.requestId } : {}),
          },
          operationKey: cutoutOpKey,
          outputReference: uploaded.key,
          outputUrl: uploaded.url,
        });
        portraitImageUrl = uploaded.url;
      } catch (error) {
        return persistSyncPortraitStageFailure({
          error,
          jobId: job.id,
          operationKey: cutoutOpKey,
          store: context.store,
        });
      }
    }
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
      const downloadedPhotos = await Promise.all(signedPhotos.map((url) => downloadImageBytes(url)));
      const sharedSceneKey = buildReferenceScenePortraitCacheKey({
        userId,
        referenceKey: avatar.referenceId || avatar.sourceFrameUrl,
        frameKey: avatar.frameSha256 || avatar.sourceFrameUrl,
        aspectRatio,
        photoBuffers: downloadedPhotos.map((item) => item.buffer),
      });
      const existingSharedScene = await getStoredObject(sharedSceneKey);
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
          const swapped = await generateReapiTalkingHeadSceneFrameBuffer({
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
          const uploadedScene = await uploadBufferToStorage({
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

  // =========================================================================
  // STAGE 2: Master ElevenLabs Speech + Exact Millisecond Timestamps (Cached)
  // =========================================================================
  await context.checkpoint({
    progress: 30,
    stage: "generating_talking_head_voice",
    status: "processing",
  });
  const masterScript = composeMasterScript(avatar);
  const masterAudioKey = `${basePrefix}/th-avatar-master.mp3`;
  const alignmentKey = `${basePrefix}/th-avatar-alignment.json`;

  let masterAudioBuffer: Buffer;
  let masterAudioUrl: string;
  let totalDurationSec: number;
  let words: ElevenLabsWordTimestamp[];
  let alignment: ElevenLabsCharacterAlignment;

  const [existingAudio, existingAlignment] = await Promise.all([
    getStoredObject(masterAudioKey),
    getStoredObject(alignmentKey),
  ]);
  if (existingAudio && existingAlignment) {
    const [audioBytes, alignmentBytes] = await Promise.all([
      downloadCachedUrlBuffer(existingAudio.url, 25 * 1024 * 1024),
      downloadCachedUrlBuffer(existingAlignment.url, 5 * 1024 * 1024),
    ]);
    masterAudioBuffer = audioBytes;
    masterAudioUrl = existingAudio.url;
    const saved = JSON.parse(alignmentBytes.toString("utf8")) as {
      durationSeconds: number;
      words: ElevenLabsWordTimestamp[];
      alignment: ElevenLabsCharacterAlignment;
    };
    totalDurationSec = saved.durationSeconds;
    words = saved.words ?? [];
    alignment = saved.alignment ?? {
      characters: [],
      character_start_times_seconds: [],
      character_end_times_seconds: [],
    };
  } else {
    const elevenLabs = new ElevenLabsAudio();
    const speech = await elevenLabs.speechWithTimestamps({
      script: masterScript.fullScript,
      voiceId: avatar.voiceId,
      modelId: avatar.voiceModelId,
      speed: avatar.voiceSpeed,
      stability: inferElevenLabsStabilityFromDeliveryStyle(avatar.deliveryStyle),
    });
    masterAudioBuffer = speech.audioBuffer;
    words = speech.words;
    alignment = speech.alignment;
    try {
      totalDurationSec = await probeAudio(masterAudioBuffer, {}, { formats: "mp3,wav" });
    } catch {
      totalDurationSec = speech.durationSeconds;
    }
    const [uploadedAudio] = await Promise.all([
      uploadBufferToStorage({
        buffer: masterAudioBuffer,
        cacheControl: "public, max-age=31536000, immutable",
        contentType: "audio/mpeg",
        key: masterAudioKey,
      }),
      uploadBufferToStorage({
        buffer: Buffer.from(
          JSON.stringify({ durationSeconds: totalDurationSec, words, alignment }),
          "utf8",
        ),
        cacheControl: "public, max-age=31536000, immutable",
        contentType: "application/json",
        key: alignmentKey,
      }),
    ]);
    masterAudioUrl = uploadedAudio.url;
  }

  const splitTimings = resolveTalkingHeadSplitTimings({
    mode: avatar.mode,
    totalDurationSec,
    alignment,
    fullScriptLength: masterScript.fullScript.length,
    hookEndCharIndex: masterScript.hookEndCharIndex,
    demoEndCharIndex: masterScript.demoEndCharIndex,
  });
  const { hookEndSec, demoEndSec } = splitTimings;

  // =========================================================================
  // STAGE 3: OpenRouter HeyGen Avatar 6 Turbo (Submit-Once / Poll-by-ID)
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
      provider: "openrouter",
      imageUrl: portraitFingerprintKey || portraitImageUrl,
      audioUrl: spec.audioUrl,
      prompt: clipPrompt,
      videoId,
    });
    const reservation = await context.store.reserveGenerationProviderOperation({
      jobId: job.id,
      metadata: { role: spec.segmentTag, mode: avatar.mode },
      operationKey: spec.operationKey,
      provider: "openrouter",
      requestFingerprint,
    });
    const action = assertProviderOperationCanContinue(reservation);
    let submitted = action === "resume";
    const providerOperationId =
      action === "resume" ? reservation.operation.provider_operation_id ?? undefined : undefined;
    const providerOutputUrl =
      action === "resume" ? reservation.operation.output_url ?? undefined : undefined;

    try {
      const clipBuffer = await generateOpenRouterAvatar6VideoBuffer({
        imageUrl: portraitImageUrl,
        audioUrl: spec.audioUrl,
        durationSeconds: spec.audioDurationSec,
        prompt: clipPrompt,
        resolution: "1080p",
        motionExpressiveness,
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
              provider: "openrouter",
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
      });
      const uploadedClip = await uploadBufferToStorage({
        buffer: clipBuffer,
        cacheControl: "public, max-age=31536000, immutable",
        contentType: "video/mp4",
        key: spec.cacheKey,
      });
      if (spec.markSegmentPersisted) {
        await context.store.markGenerationOutputPersisted({
          jobId: job.id,
          metadata: { provider: "openrouter", role: spec.segmentTag, mode: avatar.mode },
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

  async function downloadBackgroundSegments(): Promise<AvatarCompositorBackgroundSegment[]> {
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
              return { buffer, extension: "mp4" };
            }
            const { buffer, mimeType } = await downloadImageBytes(signedUrl);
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
          ...(item.scriptLine ? { scriptLine: item.scriptLine } : {}),
        };
      }),
    );
  }

  let finalBuffer: Buffer;
  if (avatar.mode === "full") {
    finalBuffer = avatar.burnCaptions && words.length > 0
      ? await composeSeamlessTalkAndDemo({
          hookVideoBuffer: clip1Buffer,
          hookDurationSec: totalDurationSec,
          demoSegments: [],
          demoDurationSec: 0,
          masterAudioBuffer,
          totalDurationSec,
          aspectRatio,
          words,
          burnCaptions: true,
          captionStyle: avatar.captionStyle,
        })
      : clip1Buffer;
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
    const rawDemoSegments = await downloadBackgroundSegments();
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
    const downloadedSegments = await downloadBackgroundSegments();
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
    finalBuffer = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: clip1Buffer,
      backgroundSegments,
      splitSec: cutoutSplitSec,
      layout: avatar.cutoutLayout,
      cutoutOutline: avatar.cutoutOutline !== false,
      masterAudioBuffer,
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
    provider: "openrouter",
    actualDurationSeconds,
    finalPrompt,
  };
}
