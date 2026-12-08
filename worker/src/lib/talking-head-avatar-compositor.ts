import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";

import {
  escapeAssText,
  getSubtitleLayout,
  groupSubtitleWords,
  serializeAss,
} from "../subtitles/captions.ts";
import {
  subtitlePlacementGeometry,
  type SubtitlePlacement,
  type TimedWord,
} from "../subtitles/contracts.ts";
import type { ElevenLabsWordTimestamp } from "./elevenlabs-audio.js";
import { matteVideoWithRvmOnnx } from "./rvm-video-matting.js";

const execFileAsync = promisify(execFile);

export const MAX_DEMO_SPEED_FIT = 2.0;

export function resolveDemoPlaybackSpeed(value: number | undefined): number {
  return value === 1.25 || value === 1.5 || value === 2 ? value : 1;
}

export type AvatarCaptionStyle = "clean" | "bold-box" | "active-word";

export type DemoVideoSpeedFitPlan = {
  speedFactor: number;
  trimmedAtCap: boolean;
  loops: boolean;
  maxCleanSourceSeconds: number;
};

/**
 * Plans how a demo clip fits inside its timeline slot WITHOUT silent automatic speed-up.
 * Clips always play at 1x unless the user explicitly selected `playbackSpeed` (1.25x / 1.5x / 2x) in Edit.
 */
export function computeDemoVideoSpeedFit(
  sourceDurationSec: number,
  slotDurationSec: number,
): DemoVideoSpeedFitPlan {
  const safeSlot = Math.max(0.5, Number.isFinite(slotDurationSec) ? slotDurationSec : 1);
  const safeSrc = Number.isFinite(sourceDurationSec) && sourceDurationSec > 0 ? sourceDurationSec : safeSlot;
  const maxCleanSourceSeconds = Math.round(safeSlot * 10) / 10;

  return {
    speedFactor: 1,
    trimmedAtCap: safeSrc > safeSlot + 0.5,
    loops: safeSrc < safeSlot - 0.15,
    maxCleanSourceSeconds,
  };
}

export type AvatarCompositorBackgroundSegment = {
  buffer: Buffer;
  kind: "image" | "video";
  extension?: string;
  durationSeconds?: number;
  trimStartSec?: number;
  trimEndSec?: number;
  playbackSpeed?: number;
  scriptLine?: string;
  targetSlotDurationSec?: number;
  holdInsteadOfLoop?: boolean;
};

export type CutoutCompositorLayout =
  | "bottom_right_fixed"
  | "bottom_left_fixed"
  | "center_to_bottom_left"
  | "corner_hop"
  | "bottom_center_fixed";

export type CutoutTextOverlayBeat = {
  startSec: number;
  endSec: number;
  text: string;
  position?: "top" | "middle" | "bottom";
};

/**
 * Keeps captions out of the presenter's face/chin:
 * - `"top"` for `bottom_center_fixed` (70%-width centered presenter occupies middle/lower frame)
 *   and when `center_to_bottom_left` opens with a big centered hook.
 * - `"middle"` for corner-hop and fixed corner layouts (`corner_hop`, `bottom_right_fixed`,
 *   `bottom_left_fixed`) or when no opening center hook is active.
 */
export function resolveCutoutCaptionPlacement(
  layout: CutoutCompositorLayout,
  splitSec: number,
  totalDurationSec: number,
): SubtitlePlacement {
  if (layout === "bottom_center_fixed") {
    return "top";
  }
  const safeTotal = Math.max(0.5, Number.isFinite(totalDurationSec) ? totalDurationSec : 0.5);
  const safeSplit = Math.min(safeTotal, Math.max(0, Number.isFinite(splitSec) ? splitSec : 0));
  const hasOpeningCenterHook =
    layout === "center_to_bottom_left" &&
    safeSplit > 0.2 &&
    safeSplit < safeTotal - 0.2;
  return hasOpeningCenterHook ? "top" : "middle";
}

/**
 * Computes the corner-hop cadence (seconds per corner beat) for `corner_hop` layout:
 * - Multiple slides: hops cleanly on slide transitions (clamped 1.0–5.0s).
 * - Single video: hops every ~3.5s (or half the demo span on very short clips).
 */
export function computeCornerHopIntervalSec(
  demoDurationSec: number,
  segmentCount: number,
): number {
  const safeDemo = Math.max(1.0, Number.isFinite(demoDurationSec) ? demoDurationSec : 3.5);
  if (segmentCount >= 2) {
    return Math.round(Math.max(1.0, Math.min(5.0, safeDemo / segmentCount)) * 1000) / 1000;
  }
  return Math.round(Math.max(1.0, Math.min(3.5, safeDemo / 2)) * 1000) / 1000;
}

function ffmpegBin(): string {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

function ffprobeBin(): string {
  return process.env.FFPROBE_PATH || "ffprobe";
}

async function runFfmpeg(args: string[], timeoutMs = 180_000): Promise<void> {
  await execFileAsync(ffmpegBin(), ["-nostdin", "-v", "error", "-y", ...args], {
    timeout: timeoutMs,
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  });
}

async function probeDimensions(filePath: string): Promise<{ width: number; height: number; duration?: number }> {
  try {
    const { stdout } = await execFileAsync(
      ffprobeBin(),
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height:format=duration",
        "-of",
        "json",
        filePath,
      ],
      { timeout: 20_000, windowsHide: true },
    );
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{ width?: number; height?: number }>;
      format?: { duration?: string };
    };
    const stream = parsed.streams?.[0];
    const width = Number(stream?.width ?? 0);
    const height = Number(stream?.height ?? 0);
    const duration = Number(parsed.format?.duration ?? NaN);
    if (width > 0 && height > 0) {
      return {
        width,
        height,
        ...(Number.isFinite(duration) && duration > 0 ? { duration } : {}),
      };
    }
  } catch {
    // Fall back to sharp for still images when ffprobe returns no stream dimensions.
  }
  const meta = await sharp(filePath).metadata();
  return {
    width: meta.width ?? 1080,
    height: meta.height ?? 1920,
  };
}

async function probeHasAudioStream(filePath: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      ffprobeBin(),
      [
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "stream=codec_type",
        "-of",
        "json",
        filePath,
      ],
      { timeout: 15_000, windowsHide: true },
    );
    const parsed = JSON.parse(stdout) as { streams?: Array<{ codec_type?: string }> };
    return Boolean(parsed.streams && parsed.streams.length > 0);
  } catch {
    return false;
  }
}

/** Probes media duration in seconds from an in-memory buffer via ffprobe. Returns null for stills or unreadable media. */
export async function probeMediaDurationSeconds(
  buffer: Buffer,
  extension = "mp4",
): Promise<number | null> {
  if (!buffer?.byteLength) return null;
  const safeExt = extension.replace(/[^a-z0-9]/giu, "").toLowerCase() || "mp4";
  const dir = await mkdtemp(join(tmpdir(), "ugc-probe-dur-"));
  try {
    const filePath = join(dir, `media.${safeExt}`);
    await writeFile(filePath, buffer);
    const dims = await probeDimensions(filePath);
    return typeof dims.duration === "number" && Number.isFinite(dims.duration) && dims.duration > 0
      ? Math.round(dims.duration * 1000) / 1000
      : null;
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Slices an MP3 master track cleanly between startSec and endSec with sample-accurate re-encoding. */
export async function sliceAudioSegment(
  masterMp3Buffer: Buffer,
  startSec: number,
  endSec: number,
): Promise<Buffer> {
  const safeStart = Math.max(0, Number.isFinite(startSec) ? startSec : 0);
  const safeEnd = Math.max(safeStart + 0.25, Number.isFinite(endSec) ? endSec : safeStart + 1);
  const duration = Math.max(0.25, safeEnd - safeStart);
  const dir = await mkdtemp(join(tmpdir(), "ugc-audio-slice-"));
  try {
    const src = join(dir, "master.mp3");
    const out = join(dir, "slice.mp3");
    await writeFile(src, masterMp3Buffer);
    await runFfmpeg([
      "-protocol_whitelist",
      "file,pipe",
      "-i",
      src,
      "-ss",
      safeStart.toFixed(3),
      "-t",
      duration.toFixed(3),
      "-vn",
      "-ar",
      "44100",
      "-ac",
      "1",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "128k",
      out,
    ]);
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Extracts a clean stereo MP3 master audio track plus a 16 kHz mono PCM16 WAV
 * (ready for ElevenLabs Scribe STT) from a generated native-audio MP4 video.
 * Returns `null` if the MP4 has no audio stream.
 */
export async function extractVideoSpeechAudioForCutout(
  mp4Buffer: Buffer,
): Promise<{
  masterAudioBuffer: Buffer;
  scribeWavBuffer: Buffer;
  durationSec: number;
  durationMs: number;
} | null> {
  if (!mp4Buffer?.byteLength) return null;
  const dir = await mkdtemp(join(tmpdir(), "ugc-cutout-audio-extract-"));
  try {
    const srcPath = join(dir, "clip.mp4");
    const mp3Path = join(dir, "speech.mp3");
    const wavPath = join(dir, "speech-16k.wav");
    await writeFile(srcPath, mp4Buffer);
    const hasAudio = await probeHasAudioStream(srcPath);
    if (!hasAudio) return null;
    const dims = await probeDimensions(srcPath);
    await Promise.all([
      runFfmpeg([
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        srcPath,
        "-vn",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        mp3Path,
      ]),
      runFfmpeg([
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        srcPath,
        "-vn",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        wavPath,
      ]),
    ]);
    const [masterAudioBuffer, scribeWavBuffer] = await Promise.all([
      readFile(mp3Path),
      readFile(wavPath),
    ]);
    // Exact duration from PCM16 16kHz mono payload (32 bytes/ms) so Scribe validation matches 1:1.
    let pcmBytes = Math.max(0, scribeWavBuffer.byteLength - 44);
    for (let offset = 12; offset + 8 <= scribeWavBuffer.byteLength; ) {
      const size = scribeWavBuffer.readUInt32LE(offset + 4);
      const start = offset + 8;
      if (start + size > scribeWavBuffer.byteLength) break;
      if (scribeWavBuffer.toString("ascii", offset, offset + 4) === "data") {
        pcmBytes = size;
        break;
      }
      offset = start + size + (size % 2);
    }
    const measuredWavMs = Math.round(pcmBytes / 32);
    const durationMs =
      measuredWavMs >= 100
        ? measuredWavMs
        : Math.max(500, Math.round((dims.duration ?? 5) * 1000));
    const durationSec = Math.round((durationMs / 1000) * 1000) / 1000;
    return { masterAudioBuffer, scribeWavBuffer, durationSec, durationMs };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Slices an exact `[startSec, endSec]` window from a source MP4 video and extracts
 * its pristine original audio track as stereo MP3 (or `null` when the source has no audio).
 */
export async function extractSourceMotionSegment(
  sourceMp4Buffer: Buffer,
  startSec: number,
  endSec: number,
): Promise<{ videoBuffer: Buffer; audioBuffer: Buffer | null; durationSec: number }> {
  const safeStart = Math.max(0, Number.isFinite(startSec) ? startSec : 0);
  const safeEnd = Math.max(safeStart + 0.5, Number.isFinite(endSec) ? endSec : safeStart + 1);
  const durationSec = Math.round(Math.max(0.5, safeEnd - safeStart) * 1000) / 1000;
  const dir = await mkdtemp(join(tmpdir(), "ugc-src-motion-seg-"));
  try {
    const srcPath = join(dir, "source.mp4");
    const videoOutPath = join(dir, "segment.mp4");
    const audioOutPath = join(dir, "segment-audio.mp3");
    await writeFile(srcPath, sourceMp4Buffer);
    const hasAudio = await probeHasAudioStream(srcPath);
    await runFfmpeg([
      "-protocol_whitelist",
      "file,pipe",
      "-i",
      srcPath,
      "-ss",
      safeStart.toFixed(3),
      "-t",
      durationSec.toFixed(3),
      "-map",
      "0:v:0",
      ...(hasAudio ? ["-map", "0:a:0", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k"] : ["-an"]),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "veryfast",
      "-crf",
      "18",
      "-movflags",
      "+faststart",
      videoOutPath,
    ]);
    let audioBuffer: Buffer | null = null;
    if (hasAudio) {
      await runFfmpeg([
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        srcPath,
        "-ss",
        safeStart.toFixed(3),
        "-t",
        durationSec.toFixed(3),
        "-vn",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        audioOutPath,
      ]);
      audioBuffer = await readFile(audioOutPath);
    }
    const videoBuffer = await readFile(videoOutPath);
    return { videoBuffer, audioBuffer, durationSec };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export type GreenScreenInspectionResult = {
  valid: boolean;
  hex: string;
  greenRatio: number;
  greenCorners: number;
  greenPixelCount: number;
};

function inspectGreenScreenRawPixels(
  data: Buffer,
  w: number,
  h: number,
  channels: number,
): GreenScreenInspectionResult {
  if (w < 8 || h < 8 || channels < 3) {
    return { valid: false, hex: "0x1ef60c", greenRatio: 0, greenCorners: 0, greenPixelCount: 0 };
  }

  const patch = Math.max(4, Math.min(20, Math.floor(Math.min(w, h) * 0.04)));
  const corners = [
    { x0: 2, y0: 2 },
    { x0: Math.max(0, w - patch - 2), y0: 2 },
    { x0: 2, y0: Math.max(0, h - patch - 2) },
    { x0: Math.max(0, w - patch - 2), y0: Math.max(0, h - patch - 2) },
  ];
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  let totalPixels = 0;
  let greenCorners = 0;

  for (const corner of corners) {
    let cornerTotal = 0;
    let cornerGreen = 0;
    for (let y = corner.y0; y < Math.min(h, corner.y0 + patch); y += 1) {
      for (let x = corner.x0; x < Math.min(w, corner.x0 + patch); x += 1) {
        const offset = (y * w + x) * channels;
        const r = data[offset]!;
        const g = data[offset + 1]!;
        const b = data[offset + 2]!;
        cornerTotal += 1;
        totalPixels += 1;
        if (g > r + 35 && g > b + 35) {
          cornerGreen += 1;
          rs.push(r);
          gs.push(g);
          bs.push(b);
        }
      }
    }
    if (cornerTotal > 0 && cornerGreen / cornerTotal >= 0.5) {
      greenCorners += 1;
    }
  }

  const greenRatio = totalPixels > 0 ? gs.length / totalPixels : 0;
  if (gs.length < 8) {
    return { valid: false, hex: "0x1ef60c", greenRatio, greenCorners, greenPixelCount: gs.length };
  }
  const median = (arr: number[]) => {
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)]!;
  };
  const hex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
  // Upper corners + at least one lower corner (waist-up portraits may occasionally touch one lower corner)
  const valid = greenRatio >= 0.45 && greenCorners >= 2;
  return {
    valid,
    hex: `0x${hex(median(rs))}${hex(median(gs))}${hex(median(bs))}`,
    greenRatio,
    greenCorners,
    greenPixelCount: gs.length,
  };
}

/**
 * Inspects a Cutout Stage 1 portrait image buffer to confirm it actually has a flat
 * chroma-key green backdrop before caching it immutably in GCS.
 */
export async function inspectGreenScreenImageBuffer(
  imageBuffer: Buffer,
): Promise<GreenScreenInspectionResult> {
  try {
    const { data, info } = await sharp(imageBuffer)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return inspectGreenScreenRawPixels(data, info.width, info.height, info.channels);
  } catch {
    return { valid: false, hex: "0x1ef60c", greenRatio: 0, greenCorners: 0, greenPixelCount: 0 };
  }
}

export type NeutralBackdropInspectionResult = {
  valid: boolean;
  neutralRatio: number;
  neutralCorners: number;
  lumaSpread: number;
};

/**
 * Inspects a Cutout MAGI-2 Stage 1 portrait image buffer to verify that its upper corners
 * depict a clean, low-saturation, uniform light-grey studio wall before caching immutably in GCS.
 */
export async function inspectNeutralBackdropImageBuffer(
  imageBuffer: Buffer,
): Promise<NeutralBackdropInspectionResult> {
  try {
    const { data, info } = await sharp(imageBuffer)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const w = info.width;
    const h = info.height;
    const channels = info.channels;
    if (w < 8 || h < 8 || channels < 3) {
      return { valid: false, neutralRatio: 0, neutralCorners: 0, lumaSpread: 255 };
    }
    const patch = Math.max(4, Math.min(32, Math.floor(Math.min(w, h) * 0.08)));
    const corners = [
      { x0: 0, y0: 0 },
      { x0: Math.max(0, w - patch), y0: 0 },
    ];
    let totalPixels = 0;
    let neutralPixels = 0;
    let neutralCorners = 0;
    const lumas: number[] = [];
    for (const corner of corners) {
      let cornerTotal = 0;
      let cornerNeutral = 0;
      for (let y = corner.y0; y < Math.min(h, corner.y0 + patch); y += 1) {
        for (let x = corner.x0; x < Math.min(w, corner.x0 + patch); x += 1) {
          const offset = (y * w + x) * channels;
          const r = data[offset]!;
          const g = data[offset + 1]!;
          const b = data[offset + 2]!;
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          lumas.push(luma);
          cornerTotal += 1;
          totalPixels += 1;
          if (maxC - minC <= 40 && luma >= 120 && luma <= 252) {
            cornerNeutral += 1;
            neutralPixels += 1;
          }
        }
      }
      if (cornerTotal > 0 && cornerNeutral / cornerTotal >= 0.65) {
        neutralCorners += 1;
      }
    }
    const neutralRatio = totalPixels > 0 ? neutralPixels / totalPixels : 0;
    const meanLuma = lumas.length > 0 ? lumas.reduce((s, v) => s + v, 0) / lumas.length : 0;
    const lumaSpread =
      lumas.length > 0
        ? lumas.reduce((s, v) => s + Math.abs(v - meanLuma), 0) / lumas.length
        : 255;
    const valid = neutralCorners >= 2 && neutralRatio >= 0.7 && lumaSpread <= 28;
    return { valid, neutralRatio, neutralCorners, lumaSpread };
  } catch {
    return { valid: false, neutralRatio: 0, neutralCorners: 0, lumaSpread: 255 };
  }
}

/** Re-encodes a Cutout Stage 1 portrait to lossless PNG to eliminate JPEG chroma ringing around hair edges. */
export async function normalizeCutoutPortraitToPng(imageBuffer: Buffer): Promise<Buffer> {
  return await sharp(imageBuffer).png({ compressionLevel: 6 }).toBuffer();
}

/**
 * Extracts frame 0 of a green-screen avatar video and samples its four corner patches
 * to compute the exact median green chroma-key hex and confirm valid green-screen coverage.
 */
export async function inspectGreenScreenFrame(mp4Path: string): Promise<GreenScreenInspectionResult> {
  const dir = await mkdtemp(join(tmpdir(), "ugc-chroma-sample-"));
  try {
    const framePath = join(dir, "frame0.png");
    await runFfmpeg([
      "-protocol_whitelist",
      "file,pipe",
      "-i",
      mp4Path,
      "-frames:v",
      "1",
      "-f",
      "image2",
      "-c:v",
      "png",
      framePath,
    ]);
    const image = sharp(framePath).removeAlpha();
    const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
    return inspectGreenScreenRawPixels(data, info.width, info.height, info.channels);
  } catch {
    return { valid: false, hex: "0x1ef60c", greenRatio: 0, greenCorners: 0, greenPixelCount: 0 };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Extracts frame 0 of a green-screen avatar video and samples its four corner patches
 * to compute the exact median green chroma-key hex (e.g. `0x1ef60c`).
 * Never assumes a single fixed hex, eliminating green halos across encoder shifts.
 */
export async function sampleGreenScreenCornerHex(mp4Path: string): Promise<string> {
  const result = await inspectGreenScreenFrame(mp4Path);
  return result.hex;
}

function toTimedWords(words: ElevenLabsWordTimestamp[]): TimedWord[] {
  const timed: TimedWord[] = [];
  let prevStartMs = 0;
  for (const item of words) {
    const text = item.word.normalize("NFC").replace(/[\u0000-\u001f\u007f]/gu, "").trim();
    if (!text || !Number.isFinite(item.start) || !Number.isFinite(item.end)) continue;
    const rawStartMs = Math.max(0, Math.round(item.start * 1000));
    const startMs = Math.max(prevStartMs, rawStartMs);
    const rawEndMs = Math.round(item.end * 1000);
    const endMs = Math.max(startMs + 80, rawEndMs);
    prevStartMs = startMs;
    timed.push({ text, startMs, endMs });
  }
  return timed;
}

/**
 * Generates ASS captions using the shared UGCPilot subtitle engine (`worker/src/subtitles/captions.ts`)
 * from ElevenLabs word-level timestamps.
 */
export async function buildSyncedAssCaptions(
  words: ElevenLabsWordTimestamp[],
  options: {
    width: number;
    height: number;
    style?: AvatarCaptionStyle;
    placement?: SubtitlePlacement;
  },
): Promise<string> {
  const style: AvatarCaptionStyle = options.style ?? "clean";
  const placement: SubtitlePlacement = options.placement ?? "bottom";
  const layout = getSubtitleLayout(options.width, options.height, style);
  const timedWords = toTimedWords(words);
  if (timedWords.length === 0) {
    return serializeAss([], layout, style, placement);
  }
  const measure = async (text: string): Promise<number> => {
    const estimated = Math.round(text.length * layout.fontSize * (layout.bold ? 0.56 : 0.52));
    // Never let a single unbroken token exceed maxLineWidth and fail an otherwise ready render.
    return text.includes(" ") ? estimated : Math.min(estimated, layout.maxLineWidth);
  };
  const cues = await groupSubtitleWords(timedWords, layout, measure);
  return serializeAss(cues, layout, style, placement);
}

function formatAssTime(ms: number): string {
  const cs = Math.max(0, Math.floor(ms / 10));
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

function wrapTimedBeatLines(text: string, maxLineWidth: number, charWidthPx: number): string[] {
  const paragraphs = text
    .replace(/\r\n?/gu, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/gu, " ").trim())
    .filter(Boolean);
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.split(" ");
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (!current || candidate.length * charWidthPx <= maxLineWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Generates crisp ASS timed text-overlay beats (for silent-reaction TikTok/Reels cutouts)
 * using the exact same typography & outline styling as `serializeAss`, supporting per-beat
 * vertical positioning (`top` / `middle` / `bottom`) with zero overlap on matching anchors.
 */
export function buildTimedTextOverlayAss(
  beats: readonly CutoutTextOverlayBeat[],
  options: {
    width: number;
    height: number;
    style?: AvatarCaptionStyle;
    defaultPosition?: SubtitlePlacement;
  },
): string {
  const style: AvatarCaptionStyle = options.style ?? "clean";
  const defaultPosition: SubtitlePlacement = options.defaultPosition ?? "top";
  const layout = getSubtitleLayout(options.width, options.height, style);
  const outline = Math.max(1, Math.round(layout.fontSize * 0.065));
  const borderStyle = style === "bold-box" ? 3 : 1;
  const styleOutline = style === "bold-box" ? outline * 3 : outline;
  const header = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${layout.width}\nPlayResY: ${layout.height}\nWrapStyle: 2\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Caption,Arial,${layout.fontSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,${layout.bold ? -1 : 0},0,0,0,100,100,0,0,${borderStyle},${styleOutline},0,5,0,0,0,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;

  const normalized: Array<{
    startMs: number;
    endMs: number;
    text: string;
    position: SubtitlePlacement;
  }> = [];

  for (const beat of beats) {
    if (!Number.isFinite(beat.startSec) || !Number.isFinite(beat.endSec) || beat.endSec <= beat.startSec) {
      continue;
    }
    const cleaned = beat.text
      .normalize("NFC")
      .replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/gu, "")
      .trim();
    if (!cleaned) continue;
    const startMs = Math.max(0, Math.round(beat.startSec * 1000));
    const endMs = Math.round(beat.endSec * 1000);
    if (endMs <= startMs) continue;
    const position: SubtitlePlacement =
      beat.position === "top" || beat.position === "middle" || beat.position === "bottom"
        ? beat.position
        : defaultPosition;
    normalized.push({ startMs, endMs, text: cleaned, position });
  }

  normalized.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  // Prevent overlapping beats on the same vertical anchor from colliding visually.
  for (let i = 0; i < normalized.length; i += 1) {
    const current = normalized[i]!;
    for (let j = i + 1; j < normalized.length; j += 1) {
      const later = normalized[j]!;
      if (later.position === current.position) {
        current.endMs = Math.min(current.endMs, later.startMs);
        break;
      }
    }
  }

  const charWidthPx = layout.fontSize * (layout.bold ? 0.56 : 0.52);
  const x = Math.round(layout.width / 2);
  const events: string[] = [];
  for (const beat of normalized) {
    if (Math.floor(beat.endMs / 10) <= Math.floor(beat.startMs / 10)) continue;
    const y = Math.round(layout.height * subtitlePlacementGeometry(beat.position).anchor);
    const wrapped = wrapTimedBeatLines(beat.text, layout.maxLineWidth, charWidthPx)
      .map((line) => escapeAssText(line))
      .join("\\N");
    if (!wrapped) continue;
    events.push(
      `Dialogue: 0,${formatAssTime(beat.startMs)},${formatAssTime(beat.endMs)},Caption,,0,0,0,,{\\pos(${x},${y})}${wrapped}`,
    );
  }
  return header + events.join("\n") + "\n";
}

function escapeFfmpegFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, "/")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");
}

/**
 * Fits a video or image input cleanly to the target canvas (`width × height`).
 * - Same orientation (within 35% aspect delta): crisp edge-to-edge cover crop.
 * - Opposite orientation (e.g. 16:9 Web SaaS screen on 9:16 mobile vertical):
 *   blurred ambient background + full uncropped foreground centered in upper-middle safe zone.
 */
function buildSmartFitFilter(
  inputLabel: string,
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
  outputLabel: string,
): string {
  const srcAspect = srcWidth / Math.max(1, srcHeight);
  const dstAspect = targetWidth / Math.max(1, targetHeight);
  const ratioDiff = Math.max(srcAspect / dstAspect, dstAspect / srcAspect);

  if (ratioDiff <= 1.38) {
    return `[${inputLabel}]scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=increase,crop=${targetWidth}:${targetHeight},setsar=1,fps=25,format=yuv420p[${outputLabel}]`;
  }

  // Opposite orientation (e.g. landscape SaaS dashboard on vertical 9:16 ad):
  // never chop off the left/right edges of the user's app!
  const fgWidth = Math.round(targetWidth * 0.94);
  const fgHeight = Math.round(targetHeight * 0.68);
  return [
    `[${inputLabel}]split=2[_bg_${outputLabel}][_fg_${outputLabel}]`,
    `[_bg_${outputLabel}]scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=increase,crop=${targetWidth}:${targetHeight},boxblur=24:6,eq=brightness=-0.12:saturation=0.85,setsar=1,fps=25[_bgb_${outputLabel}]`,
    `[_fg_${outputLabel}]scale=${fgWidth}:${fgHeight}:force_original_aspect_ratio=decrease,setsar=1,fps=25[_fgf_${outputLabel}]`,
    `[_bgb_${outputLabel}][_fgf_${outputLabel}]overlay=(W-w)/2:(H-h)*0.36,format=yuv420p[${outputLabel}]`,
  ].join(";");
}

/**
 * Renders a static image into a smooth 25fps subtle Ken Burns zoom (1.00x -> 1.05x)
 * while preserving smart-fit ambient blur for opposite-orientation screenshots.
 * Runs smart-fit & blur ONCE on a single frame before `zoompan` for fast CPU rendering
 * and upscales to 2x before `zoompan` to prevent integer-crop micro-jitter.
 */
function buildSmartFitImageZoomFilter(
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
  slotSec: number,
  outputLabel: string,
): string {
  const fps = 25;
  const totalFrames = Math.max(2, Math.ceil(slotSec * fps) + 1);
  const zoomDenom = Math.max(1, totalFrames - 1);
  const preW = targetWidth * 2;
  const preH = targetHeight * 2;
  const srcAspect = srcWidth / Math.max(1, srcHeight);
  const dstAspect = targetWidth / Math.max(1, targetHeight);
  const ratioDiff = Math.max(srcAspect / dstAspect, dstAspect / srcAspect);

  const zoompanTail = `zoompan=z='1+0.05*min(1,on/${zoomDenom})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${targetWidth}x${targetHeight}:fps=${fps},setsar=1,trim=duration=${slotSec.toFixed(3)},setpts=PTS-STARTPTS,format=yuv420p[${outputLabel}]`;

  if (ratioDiff <= 1.38) {
    return `[0:v]trim=end_frame=1,scale=${preW}:${preH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${preW}:${preH},setsar=1,${zoompanTail}`;
  }

  const fgWidth = Math.round(targetWidth * 0.94);
  const fgHeight = Math.round(targetHeight * 0.68);
  return [
    `[0:v]trim=end_frame=1,split=2[_bg_img][_fg_img]`,
    `[_bg_img]scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=increase,crop=${targetWidth}:${targetHeight},boxblur=24:6,eq=brightness=-0.12:saturation=0.85,setsar=1[_bgb_img]`,
    `[_fg_img]scale=${fgWidth}:${fgHeight}:force_original_aspect_ratio=decrease,setsar=1[_fgf_img]`,
    `[_bgb_img][_fgf_img]overlay=(W-w)/2:(H-h)*0.36,scale=${preW}:${preH}:flags=lanczos,${zoompanTail}`,
  ].join(";");
}

/**
 * Distributes `safeTarget` across segments while respecting a minimum slot
 * floor (capped at `safeTarget / n` when many segments fit in a short target)
 * and guaranteeing `sum(result) === safeTarget` so FFmpeg `-t safeTarget` never
 * clips the final segment.
 */
export function normalizeAvatarBackgroundSlotDurations(
  rawSlots: readonly number[],
  safeTarget: number,
  minSlot = 0.4,
): number[] {
  const count = rawSlots.length;
  if (count === 0) return [];
  const target = Math.max(0.25, Math.round(safeTarget * 1000) / 1000);
  const effectiveMin = Math.min(Math.max(0.05, minSlot), target / count);
  const weights = rawSlots.map((value) => (Number.isFinite(value) && value > 0 ? value : 1));
  const fixed = new Array<boolean>(count).fill(false);
  const values = new Array<number>(count).fill(0);

  for (let iteration = 0; iteration <= count; iteration += 1) {
    let fixedCount = 0;
    let freeWeightSum = 0;
    let freeCount = 0;
    for (let i = 0; i < count; i += 1) {
      if (fixed[i]) {
        fixedCount += 1;
      } else {
        freeWeightSum += weights[i]!;
        freeCount += 1;
      }
    }
    const remaining = Math.max(0, target - fixedCount * effectiveMin);
    if (freeCount === 0) {
      for (let i = 0; i < count; i += 1) values[i] = target / count;
      break;
    }
    let clampedAny = false;
    for (let i = 0; i < count; i += 1) {
      if (fixed[i]) {
        values[i] = effectiveMin;
        continue;
      }
      const proposed =
        freeWeightSum > 0 ? (weights[i]! / freeWeightSum) * remaining : remaining / freeCount;
      if (proposed < effectiveMin - 1e-9) {
        fixed[i] = true;
        values[i] = effectiveMin;
        clampedAny = true;
      } else {
        values[i] = proposed;
      }
    }
    if (!clampedAny) break;
  }

  const rounded = values.map((v) => Math.max(0.001, Math.round(v * 1000) / 1000));
  const roundedSum = rounded.reduce((a, b) => a + b, 0);
  const delta = Math.round((target - roundedSum) * 1000) / 1000;
  if (Math.abs(delta) >= 0.001) {
    let adjustIdx = 0;
    for (let i = 1; i < rounded.length; i += 1) {
      if (rounded[i]! > rounded[adjustIdx]!) adjustIdx = i;
    }
    rounded[adjustIdx] = Math.max(
      0.001,
      Math.round((rounded[adjustIdx]! + delta) * 1000) / 1000,
    );
  }
  return rounded;
}

async function renderBackgroundTimeline(params: {
  segments: AvatarCompositorBackgroundSegment[];
  targetDurationSec: number;
  width: number;
  height: number;
  workDir: string;
  includeAudio?: boolean;
}): Promise<{ path: string; slotDurations: number[]; hasAudibleBackgroundAudio: boolean }> {
  const { segments, targetDurationSec, width, height, workDir, includeAudio = false } = params;
  const safeTarget = Math.max(0.2, targetDurationSec);
  if (!segments.length) {
    const fallback = join(workDir, "bg-solid.mp4");
    await runFfmpeg([
      "-f",
      "lavfi",
      "-i",
      `color=c=0x111318:s=${width}x${height}:r=25:d=${safeTarget.toFixed(3)}`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      fallback,
    ]);
    return { path: fallback, slotDurations: [safeTarget], hasAudibleBackgroundAudio: false };
  }

  // Write and probe segments first so slot allocation uses true (or trimmed) video durations
  // and mixed screenshot + long video uploads never crush screenshots down to 0.4s.
  const preparedSegments: Array<{
    seg: AvatarCompositorBackgroundSegment;
    rawPath: string;
    outPath: string;
    dims: { width: number; height: number; duration?: number };
    effectiveDuration?: number;
    effectiveTrimStart?: number;
    effectiveTrimEnd?: number;
    trimmedSourceDuration?: number;
    userSpeed: number;
    effectiveOutputDuration?: number;
    hasAudio: boolean;
  }> = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const ext = seg.extension || (seg.kind === "image" ? "png" : "mp4");
    const rawPath = join(workDir, `bg-raw-${i}.${ext}`);
    const outPath = join(workDir, `bg-seg-${i}.mp4`);
    await writeFile(rawPath, seg.buffer);
    const dims = await probeDimensions(rawPath);
    const hasAudio = includeAudio && seg.kind === "video" ? await probeHasAudioStream(rawPath) : false;
    const rawVideoDuration =
      seg.kind === "video"
        ? dims.duration && dims.duration > 0
          ? dims.duration
          : seg.durationSeconds && seg.durationSeconds > 0
            ? seg.durationSeconds
            : undefined
        : undefined;

    let effectiveTrimStart: number | undefined;
    let effectiveTrimEnd: number | undefined;
    let trimmedSourceDuration = rawVideoDuration;

    if (seg.kind === "video" && (seg.trimStartSec !== undefined || seg.trimEndSec !== undefined)) {
      const rawStart =
        typeof seg.trimStartSec === "number" && Number.isFinite(seg.trimStartSec)
          ? Math.max(0, seg.trimStartSec)
          : 0;
      const maxDur =
        rawVideoDuration ??
        (typeof seg.trimEndSec === "number" && Number.isFinite(seg.trimEndSec) && seg.trimEndSec > 0
          ? seg.trimEndSec
          : undefined);
      if (maxDur !== undefined && maxDur > 0) {
        const clampedStart = Math.min(Math.max(0, maxDur - 0.25), rawStart);
        const rawEnd =
          typeof seg.trimEndSec === "number" && Number.isFinite(seg.trimEndSec)
            ? seg.trimEndSec
            : maxDur;
        const clampedEnd = Math.min(maxDur, Math.max(clampedStart + 0.25, rawEnd));
        effectiveTrimStart = Math.round(clampedStart * 1000) / 1000;
        effectiveTrimEnd = Math.round(clampedEnd * 1000) / 1000;
        trimmedSourceDuration = Math.max(0.25, Math.round((effectiveTrimEnd - effectiveTrimStart) * 1000) / 1000);
      } else {
        effectiveTrimStart = Math.round(rawStart * 1000) / 1000;
        if (
          typeof seg.trimEndSec === "number" &&
          Number.isFinite(seg.trimEndSec) &&
          seg.trimEndSec > rawStart + 0.25
        ) {
          effectiveTrimEnd = Math.round(seg.trimEndSec * 1000) / 1000;
          trimmedSourceDuration = Math.max(0.25, Math.round((effectiveTrimEnd - effectiveTrimStart) * 1000) / 1000);
        }
      }
    }

    const userSpeed = seg.kind === "video" ? resolveDemoPlaybackSpeed(seg.playbackSpeed) : 1;
    const effectiveOutputDuration =
      seg.kind === "video" && trimmedSourceDuration !== undefined && trimmedSourceDuration > 0
        ? Math.max(0.3, Math.round((trimmedSourceDuration / userSpeed) * 1000) / 1000)
        : undefined;
    const effectiveDuration =
      seg.kind === "video"
        ? effectiveOutputDuration
        : seg.durationSeconds && seg.durationSeconds > 0
          ? seg.durationSeconds
          : undefined;

    preparedSegments.push({
      seg,
      rawPath,
      outPath,
      dims,
      effectiveDuration,
      effectiveTrimStart,
      effectiveTrimEnd,
      trimmedSourceDuration,
      userSpeed,
      effectiveOutputDuration,
      hasAudio,
    });
  }

  const allHaveExplicitTargetSlots = preparedSegments.every(
    (item) =>
      typeof item.seg.targetSlotDurationSec === "number" &&
      Number.isFinite(item.seg.targetSlotDurationSec) &&
      item.seg.targetSlotDurationSec > 0,
  );

  let slotDurations: number[];
  if (preparedSegments.length === 1) {
    slotDurations = [safeTarget];
  } else if (allHaveExplicitTargetSlots) {
    const rawExplicit = preparedSegments.map((item) => item.seg.targetSlotDurationSec!);
    const explicitSum = rawExplicit.reduce((a, b) => a + b, 0);
    if (Math.abs(explicitSum - safeTarget) <= 0.005) {
      slotDurations = rawExplicit.map((d) => Math.max(0.25, Math.round(d * 1000) / 1000));
    } else {
      const scale = safeTarget / Math.max(0.001, explicitSum);
      slotDurations = rawExplicit.map((d) => Math.max(0.25, Math.round(d * scale * 1000) / 1000));
    }
    const sumBeforeLast = slotDurations.slice(0, -1).reduce((a, b) => a + b, 0);
    const lastSlot = Math.max(0.25, Math.round((safeTarget - sumBeforeLast) * 1000) / 1000);
    slotDurations[slotDurations.length - 1] = lastSlot;
  } else {
    const hasImages = preparedSegments.some((item) => item.seg.kind === "image");
    const hasVideos = preparedSegments.some((item) => item.seg.kind === "video");
    if (hasImages && hasVideos) {
      const rawImageDurations = preparedSegments.map((item) => {
        if (item.seg.kind !== "image") return 0;
        if (item.effectiveDuration && item.effectiveDuration > 0) return item.effectiveDuration;
        return Math.min(3.5, Math.max(2.0, safeTarget / (preparedSegments.length * 1.25)));
      });
      const rawImageSum = rawImageDurations.reduce((a, b) => a + b, 0);
      const maxImageBudget = safeTarget * 0.7;
      const imageScale = rawImageSum > maxImageBudget && rawImageSum > 0 ? maxImageBudget / rawImageSum : 1;
      const imageSlots = rawImageDurations.map((d) => d * imageScale);
      const remainingForVideos = Math.max(0.5, safeTarget - imageSlots.reduce((a, b) => a + b, 0));
      const videoWeights = preparedSegments.map((item) =>
        item.seg.kind === "video" ? item.effectiveDuration ?? 5 : 0,
      );
      const videoWeightSum = videoWeights.reduce((a, b) => a + b, 0) || 1;
      const rawMixedSlots = preparedSegments.map((item, idx) =>
        item.seg.kind === "image"
          ? imageSlots[idx]!
          : (videoWeights[idx]! / videoWeightSum) * remainingForVideos,
      );
      slotDurations = normalizeAvatarBackgroundSlotDurations(rawMixedSlots, safeTarget, 0.4);
    } else {
      const specifiedTotal = preparedSegments.reduce(
        (sum, item) => sum + (item.effectiveDuration && item.effectiveDuration > 0 ? item.effectiveDuration : 0),
        0,
      );
      const unspecifiedCount = preparedSegments.filter(
        (item) => !(item.effectiveDuration && item.effectiveDuration > 0),
      ).length;
      const remaining = Math.max(0, safeTarget - specifiedTotal);
      const defaultSlot = unspecifiedCount > 0 ? Math.max(2.0, remaining / unspecifiedCount) : 0;
      const rawDurations = preparedSegments.map((item) =>
        item.effectiveDuration && item.effectiveDuration > 0 ? item.effectiveDuration : defaultSlot,
      );
      slotDurations = normalizeAvatarBackgroundSlotDurations(rawDurations, safeTarget, 0.4);
    }
  }

  const emitAudio = includeAudio && preparedSegments.some((item) => item.hasAudio);
  const normalizedPaths: string[] = [];
  for (let i = 0; i < preparedSegments.length; i += 1) {
    const {
      seg,
      rawPath,
      outPath,
      dims,
      effectiveTrimStart,
      effectiveTrimEnd,
      userSpeed,
      effectiveOutputDuration,
      hasAudio,
    } = preparedSegments[i]!;
    const slotSec = slotDurations[i]!;
    let inputArgs: string[];
    let filter: string;

    if (seg.kind === "image") {
      inputArgs = ["-i", rawPath];
      filter = [
        buildSmartFitImageZoomFilter(dims.width, dims.height, width, height, slotSec, "vout"),
        ...(emitAudio
          ? [`anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${slotSec.toFixed(3)},asetpts=PTS-STARTPTS[aout]`]
          : []),
      ].join(";");
    } else {
      const trimArgs: string[] = [];
      if (effectiveTrimStart !== undefined && effectiveTrimStart > 0) {
        trimArgs.push(`start=${effectiveTrimStart.toFixed(3)}`);
      }
      if (effectiveTrimEnd !== undefined) {
        trimArgs.push(`end=${effectiveTrimEnd.toFixed(3)}`);
      }
      const trimFilter =
        trimArgs.length > 0 ? `[0:v]trim=${trimArgs.join(":")},setpts=PTS-STARTPTS[_trimmed]` : null;
      const videoSourceLabel = trimFilter ? "_trimmed" : "0:v";
      const speedFilter =
        userSpeed > 1
          ? `[${videoSourceLabel}]setpts=(PTS-STARTPTS)/${userSpeed.toFixed(4)}[_spd]`
          : null;
      const pacedSourceLabel = speedFilter ? "_spd" : videoSourceLabel;

      const aTrimFilter =
        emitAudio && hasAudio && trimArgs.length > 0
          ? `[0:a:0]atrim=${trimArgs.join(":")},asetpts=PTS-STARTPTS[_atrim]`
          : null;
      const audioSourceLabel = aTrimFilter ? "_atrim" : "0:a:0";
      const aSpeedFilter =
        emitAudio && hasAudio && userSpeed > 1
          ? `[${audioSourceLabel}]atempo=${userSpeed.toFixed(4)}[_aspd]`
          : null;
      const pacedAudioLabel = aSpeedFilter ? "_aspd" : audioSourceLabel;
      const silentAudioFilter = `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${slotSec.toFixed(3)},asetpts=PTS-STARTPTS[aout]`;

      const needsLoopOrHold =
        effectiveOutputDuration !== undefined
          ? effectiveOutputDuration < slotSec - 0.15
          : true;

      if (needsLoopOrHold && seg.holdInsteadOfLoop) {
        const padDur = Math.max(0.5, slotSec - (effectiveOutputDuration ?? 0) + 0.5);
        inputArgs = ["-i", rawPath];
        filter = [
          ...(trimFilter ? [trimFilter] : []),
          ...(speedFilter ? [speedFilter] : []),
          buildSmartFitFilter(pacedSourceLabel, dims.width, dims.height, width, height, "_fit"),
          `[_fit]tpad=stop_mode=clone:stop_duration=${padDur.toFixed(3)},trim=duration=${slotSec.toFixed(3)},setpts=PTS-STARTPTS[vout]`,
          ...(emitAudio
            ? hasAudio
              ? [
                  ...(aTrimFilter ? [aTrimFilter] : []),
                  ...(aSpeedFilter ? [aSpeedFilter] : []),
                  `[${pacedAudioLabel}]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${slotSec.toFixed(3)},asetpts=PTS-STARTPTS[aout]`,
                ]
              : [silentAudioFilter]
            : []),
        ].join(";");
      } else if (needsLoopOrHold) {
        if (trimFilter || speedFilter) {
          // Materialize the short trimmed/sped clip to disk and loop via -stream_loop -1
          // instead of buffering hundreds of uncompressed 1080p frames in RAM via `loop=`.
          const trimmedPath = join(workDir, `seg-${i}-trimmed.mp4`);
          const trimHasAudio = emitAudio && hasAudio;
          await runFfmpeg([
            "-protocol_whitelist",
            "file,pipe",
            "-i",
            rawPath,
            "-filter_complex",
            [
              ...(trimFilter ? [trimFilter] : []),
              ...(speedFilter ? [speedFilter] : []),
              buildSmartFitFilter(pacedSourceLabel, dims.width, dims.height, width, height, "vtrim"),
              ...(trimHasAudio
                ? [
                    ...(aTrimFilter ? [aTrimFilter] : []),
                    ...(aSpeedFilter ? [aSpeedFilter] : []),
                    `[${pacedAudioLabel}]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[atrim]`,
                  ]
                : []),
            ].join(";"),
            "-map",
            "[vtrim]",
            ...(trimHasAudio
              ? ["-map", "[atrim]", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k"]
              : ["-an"]),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-preset",
            "veryfast",
            "-crf",
            "20",
            trimmedPath,
          ]);
          inputArgs = ["-stream_loop", "-1", "-i", trimmedPath];
          filter = [
            "[0:v]fps=25,setsar=1,setpts=PTS-STARTPTS,format=yuv420p[vout]",
            ...(emitAudio
              ? trimHasAudio
                ? [`[0:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${slotSec.toFixed(3)},asetpts=PTS-STARTPTS[aout]`]
                : [silentAudioFilter]
              : []),
          ].join(";");
        } else {
          inputArgs = ["-stream_loop", "-1", "-i", rawPath];
          filter = [
            buildSmartFitFilter("0:v", dims.width, dims.height, width, height, "_loop_fit"),
            "[_loop_fit]setpts=PTS-STARTPTS[vout]",
            ...(emitAudio
              ? hasAudio
                ? [`[0:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${slotSec.toFixed(3)},asetpts=PTS-STARTPTS[aout]`]
                : [silentAudioFilter]
              : []),
          ].join(";");
        }
      } else {
        // Play at the user's chosen speed (default 1x) and trim cleanly at slotSec — never silently auto-speed.
        inputArgs = ["-i", rawPath];
        filter = [
          ...(trimFilter ? [trimFilter] : []),
          ...(speedFilter ? [speedFilter] : []),
          buildSmartFitFilter(pacedSourceLabel, dims.width, dims.height, width, height, "_fit"),
          `[_fit]tpad=stop_mode=clone:stop_duration=0.5,trim=duration=${slotSec.toFixed(3)},setpts=PTS-STARTPTS[vout]`,
          ...(emitAudio
            ? hasAudio
              ? [
                  ...(aTrimFilter ? [aTrimFilter] : []),
                  ...(aSpeedFilter ? [aSpeedFilter] : []),
                  `[${pacedAudioLabel}]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${slotSec.toFixed(3)},asetpts=PTS-STARTPTS[aout]`,
                ]
              : [silentAudioFilter]
            : []),
        ].join(";");
      }
    }

    await runFfmpeg([
      "-protocol_whitelist",
      "file,pipe",
      ...inputArgs,
      "-filter_complex",
      filter,
      "-map",
      "[vout]",
      ...(emitAudio
        ? ["-map", "[aout]", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k"]
        : ["-an"]),
      "-t",
      slotSec.toFixed(3),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      outPath,
    ]);
    normalizedPaths.push(outPath);
  }

  if (normalizedPaths.length === 1) {
    return { path: normalizedPaths[0]!, slotDurations, hasAudibleBackgroundAudio: emitAudio };
  }

  const concatListPath = join(workDir, "bg-concat.txt");
  await writeFile(
    concatListPath,
    normalizedPaths.map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n") + "\n",
    "utf8",
  );
  const mergedPath = join(workDir, "bg-timeline.mp4");
  await runFfmpeg([
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    concatListPath,
    "-t",
    safeTarget.toFixed(3),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "veryfast",
    "-crf",
    "20",
    ...(emitAudio ? ["-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k"] : ["-an"]),
    mergedPath,
  ]);
  return { path: mergedPath, slotDurations, hasAudibleBackgroundAudio: emitAudio };
}

async function normalizeTalkingClip(params: {
  clipBuffer: Buffer;
  targetDurationSec: number;
  width: number;
  height: number;
  outputPath: string;
  workDir: string;
  tag: string;
}): Promise<string> {
  const srcPath = join(params.workDir, `${params.tag}-raw.mp4`);
  await writeFile(srcPath, params.clipBuffer);
  const dims = await probeDimensions(srcPath);
  const safeTarget = Math.max(0.2, params.targetDurationSec);
  const stopPadSec = Math.max(2.0, Math.min(60, safeTarget));
  const clipFilter = [
    buildSmartFitFilter("0:v", dims.width, dims.height, params.width, params.height, "scaled"),
    `[scaled]tpad=stop_mode=clone:stop_duration=${stopPadSec.toFixed(3)},trim=duration=${safeTarget.toFixed(3)},setpts=PTS-STARTPTS[vout]`,
  ].join(";");
  await runFfmpeg([
    "-protocol_whitelist",
    "file,pipe",
    "-i",
    srcPath,
    "-filter_complex",
    clipFilter,
    "-map",
    "[vout]",
    "-an",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "veryfast",
    "-crf",
    "19",
    params.outputPath,
  ]);
  return params.outputPath;
}

async function normalizeTalkingClipWithAudio(params: {
  clipBuffer: Buffer;
  audioBuffer?: Buffer;
  targetDurationSec: number;
  width: number;
  height: number;
  outputPath: string;
  workDir: string;
  tag: string;
}): Promise<string> {
  const srcPath = join(params.workDir, `${params.tag}-raw.mp4`);
  const hasExternalAudio = Boolean(params.audioBuffer && params.audioBuffer.byteLength > 0);
  const audioPath = join(params.workDir, `${params.tag}-audio.mp3`);
  await Promise.all([
    writeFile(srcPath, params.clipBuffer),
    ...(hasExternalAudio ? [writeFile(audioPath, params.audioBuffer!)] : []),
  ]);
  const dims = await probeDimensions(srcPath);
  const hasNativeAudio = hasExternalAudio ? false : await probeHasAudioStream(srcPath);
  const safeTarget = Math.max(0.2, Math.round(params.targetDurationSec * 1000) / 1000);
  const stopPadSec = Math.max(2.0, Math.min(60, safeTarget));
  const audioFilter = hasExternalAudio
    ? `[1:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${safeTarget.toFixed(3)},asetpts=PTS-STARTPTS[aout]`
    : hasNativeAudio
      ? `[0:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,alimiter=limit=0.95:level=false:latency=true,apad,atrim=duration=${safeTarget.toFixed(3)},asetpts=PTS-STARTPTS[aout]`
      : `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${safeTarget.toFixed(3)},asetpts=PTS-STARTPTS[aout]`;
  const filter = [
    buildSmartFitFilter("0:v", dims.width, dims.height, params.width, params.height, "scaled"),
    `[scaled]tpad=stop_mode=clone:stop_duration=${stopPadSec.toFixed(3)},trim=duration=${safeTarget.toFixed(3)},setpts=PTS-STARTPTS[vout]`,
    audioFilter,
  ].join(";");
  await runFfmpeg([
    "-protocol_whitelist",
    "file,pipe",
    "-i",
    srcPath,
    ...(hasExternalAudio ? ["-i", audioPath] : []),
    "-filter_complex",
    filter,
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "veryfast",
    "-crf",
    "19",
    "-c:a",
    "aac",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-b:a",
    "192k",
    params.outputPath,
  ]);
  return params.outputPath;
}

/**
 * Renders demo segments at exact 1.0x normal speed while preserving each video clip's
 * original audio track (trimmed in sync with video, resampled to 48kHz stereo, peak-limited).
 * Images and silent video clips receive clean stereo silence of identical duration so
 * downstream `concat=v=1:a=1` never fails or drifts.
 */
async function renderOriginalAudioDemoTimeline(params: {
  segments: AvatarCompositorBackgroundSegment[];
  maxTotalDurationSec: number;
  width: number;
  height: number;
  workDir: string;
}): Promise<{ segmentPaths: string[]; totalDemoDurationSec: number }> {
  const { segments, width, height, workDir } = params;
  if (segments.length === 0) {
    return { segmentPaths: [], totalDemoDurationSec: 0 };
  }
  const safeBudget = Math.max(0.5, params.maxTotalDurationSec);
  const segmentPaths: string[] = [];
  let remainingSec = safeBudget;
  let totalDemoMs = 0;

  for (let i = 0; i < segments.length; i += 1) {
    if (remainingSec < 0.25) break;
    const seg = segments[i]!;
    const ext = seg.extension || (seg.kind === "video" ? "mp4" : "png");
    const rawPath = join(workDir, `orig-demo-raw-${i}.${ext}`);
    const outPath = join(workDir, `orig-demo-seg-${i}.mp4`);
    await writeFile(rawPath, seg.buffer);
    const dims = await probeDimensions(rawPath);
    const hasAudio = seg.kind === "video" ? await probeHasAudioStream(rawPath) : false;

    const probedDuration =
      typeof dims.duration === "number" && Number.isFinite(dims.duration) && dims.duration > 0
        ? dims.duration
        : seg.durationSeconds && Number.isFinite(seg.durationSeconds) && seg.durationSeconds > 0
          ? seg.durationSeconds
          : undefined;
    const trimStart =
      seg.kind === "video" && typeof seg.trimStartSec === "number" && Number.isFinite(seg.trimStartSec) && seg.trimStartSec > 0
        ? probedDuration !== undefined
          ? Math.min(Math.max(0, probedDuration - 0.3), seg.trimStartSec)
          : seg.trimStartSec
        : undefined;
    const trimEnd =
      seg.kind === "video" && typeof seg.trimEndSec === "number" && Number.isFinite(seg.trimEndSec)
        ? (() => {
            const minEnd = (trimStart ?? 0) + 0.3;
            const capped = probedDuration !== undefined ? Math.min(probedDuration, seg.trimEndSec) : seg.trimEndSec;
            return capped >= minEnd ? capped : undefined;
          })()
        : undefined;
    const userSpeed = seg.kind === "video" ? resolveDemoPlaybackSpeed(seg.playbackSpeed) : 1;
    const rawSegmentSec =
      seg.kind === "video"
        ? trimStart !== undefined || trimEnd !== undefined
          ? Math.max(0.3, (trimEnd ?? probedDuration ?? 5) - (trimStart ?? 0))
          : probedDuration ?? 5
        : seg.durationSeconds && Number.isFinite(seg.durationSeconds) && seg.durationSeconds > 0
          ? seg.durationSeconds
          : 3.5;

    const spedSegmentSec = seg.kind === "video" ? Math.max(0.25, rawSegmentSec / userSpeed) : rawSegmentSec;
    const slotSec = Math.max(0.25, Math.round(Math.min(spedSegmentSec, remainingSec) * 1000) / 1000);
    const effectiveEnd =
      seg.kind === "video" && (trimStart !== undefined || trimEnd !== undefined || slotSec < spedSegmentSec)
        ? Math.round(((trimStart ?? 0) + Math.min(rawSegmentSec, slotSec * userSpeed)) * 1000) / 1000
        : undefined;

    const filterParts: string[] = [];
    if (seg.kind === "image") {
      filterParts.push(buildSmartFitImageZoomFilter(dims.width, dims.height, width, height, slotSec, "vout"));
      filterParts.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${slotSec.toFixed(3)},asetpts=PTS-STARTPTS[aout]`,
      );
    } else {
      const vTrimArgs: string[] = [];
      if (trimStart !== undefined && trimStart > 0) {
        vTrimArgs.push(`start=${trimStart.toFixed(3)}`);
      }
      if (effectiveEnd !== undefined) {
        vTrimArgs.push(`end=${effectiveEnd.toFixed(3)}`);
      }
      let vSource = "0:v";
      if (vTrimArgs.length > 0) {
        filterParts.push(`[0:v]trim=${vTrimArgs.join(":")},setpts=PTS-STARTPTS[_vtrim]`);
        vSource = "_vtrim";
      }
      if (userSpeed > 1) {
        filterParts.push(`[${vSource}]setpts=(PTS-STARTPTS)/${userSpeed.toFixed(4)}[_vspd]`);
        vSource = "_vspd";
      }
      filterParts.push(buildSmartFitFilter(vSource, dims.width, dims.height, width, height, "_vfit"));
      filterParts.push(
        `[_vfit]tpad=stop_mode=clone:stop_duration=0.5,trim=duration=${slotSec.toFixed(3)},setpts=PTS-STARTPTS[vout]`,
      );

      if (hasAudio) {
        const aTrimPrefix =
          vTrimArgs.length > 0
            ? `[0:a:0]atrim=${vTrimArgs.join(":")},asetpts=PTS-STARTPTS,`
            : "[0:a:0]";
        const atempoFilter = userSpeed > 1 ? `atempo=${userSpeed.toFixed(4)},` : "";
        filterParts.push(
          `${aTrimPrefix}${atempoFilter}aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${slotSec.toFixed(3)},asetpts=PTS-STARTPTS,alimiter=limit=0.95:level=false:latency=true[aout]`,
        );
      } else {
        filterParts.push(
          `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${slotSec.toFixed(3)},asetpts=PTS-STARTPTS[aout]`,
        );
      }
    }

    await runFfmpeg([
      "-protocol_whitelist",
      "file,pipe",
      "-i",
      rawPath,
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      "[vout]",
      "-map",
      "[aout]",
      "-t",
      slotSec.toFixed(3),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "veryfast",
      "-crf",
      "19",
      "-c:a",
      "aac",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-b:a",
      "192k",
      outPath,
    ]);
    segmentPaths.push(outPath);
    totalDemoMs += Math.round(slotSec * 1000);
    remainingSec = Math.max(0, Math.round((remainingSec - slotSec) * 1000) / 1000);
  }

  return { segmentPaths, totalDemoDurationSec: totalDemoMs / 1000 };
}

/**
 * Composes `full` (optional captions), `talk_demo` (`[Hook] + [Demo]`), or
 * `sandwich` (`[Hook] + [Demo] + [Outro]`):
 * - Default (`demoAudioMode !== "original"`): stitches silent parts under ONE continuous ElevenLabs master audio.
 * - Original demo sound (`demoAudioMode === "original"`): splices `[Hook + AI voice] + [Demo at 1x + Demo's real audio] + [Outro + AI voice]`
 *   and shifts Outro captions cleanly after the demo's exact duration.
 */
export async function composeSeamlessTalkAndDemo(params: {
  hookVideoBuffer: Buffer;
  hookDurationSec: number;
  demoSegments: AvatarCompositorBackgroundSegment[];
  demoDurationSec: number;
  outroVideoBuffer?: Buffer;
  outroDurationSec?: number;
  masterAudioBuffer?: Buffer;
  demoAudioMode?: "voiceover" | "original";
  hookAudioBuffer?: Buffer;
  outroAudioBuffer?: Buffer;
  outroWords?: ElevenLabsWordTimestamp[];
  totalDurationSec: number;
  aspectRatio: "9:16" | "16:9";
  words: ElevenLabsWordTimestamp[];
  burnCaptions: boolean;
  captionStyle?: AvatarCaptionStyle;
  captionPlacement?: SubtitlePlacement;
}): Promise<Buffer> {
  const width = params.aspectRatio === "16:9" ? 1920 : 1080;
  const height = params.aspectRatio === "16:9" ? 1080 : 1920;
  const dir = await mkdtemp(join(tmpdir(), "ugc-talk-demo-"));
  try {
    if (params.demoAudioMode === "original") {
      const hookAudio =
        params.hookAudioBuffer && params.hookAudioBuffer.byteLength > 0
          ? params.hookAudioBuffer
          : params.masterAudioBuffer && params.masterAudioBuffer.byteLength > 0
            ? params.masterAudioBuffer
            : undefined;
      const safeHookSec = Math.max(0.2, Math.round(params.hookDurationSec * 1000) / 1000);
      const hookPartPath = await normalizeTalkingClipWithAudio({
        clipBuffer: params.hookVideoBuffer,
        ...(hookAudio ? { audioBuffer: hookAudio } : {}),
        targetDurationSec: safeHookSec,
        width,
        height,
        outputPath: join(dir, "part-hook-av.mp4"),
        workDir: dir,
        tag: "hook-av",
      });

      const partPaths: string[] = [hookPartPath];
      let actualDemoDurationSec = 0;
      if (params.demoSegments.length > 0 && params.demoDurationSec > 0.2) {
        const renderedDemo = await renderOriginalAudioDemoTimeline({
          segments: params.demoSegments,
          maxTotalDurationSec: params.demoDurationSec,
          width,
          height,
          workDir: dir,
        });
        partPaths.push(...renderedDemo.segmentPaths);
        actualDemoDurationSec = renderedDemo.totalDemoDurationSec;
      }

      const outroAudio =
        params.outroAudioBuffer && params.outroAudioBuffer.byteLength > 0
          ? params.outroAudioBuffer
          : undefined;
      const hasOutro = Boolean(
        params.outroVideoBuffer &&
          (params.outroDurationSec ?? 0) > 0.2,
      );
      let safeOutroSec = 0;
      if (hasOutro) {
        safeOutroSec = Math.max(0.2, Math.round(params.outroDurationSec! * 1000) / 1000);
        const outroPartPath = await normalizeTalkingClipWithAudio({
          clipBuffer: params.outroVideoBuffer!,
          ...(outroAudio ? { audioBuffer: outroAudio } : {}),
          targetDurationSec: safeOutroSec,
          width,
          height,
          outputPath: join(dir, "part-outro-av.mp4"),
          workDir: dir,
          tag: "outro-av",
        });
        partPaths.push(outroPartPath);
      }

      const outroOffsetSec = Math.round((safeHookSec + actualDemoDurationSec) * 1000) / 1000;
      const combinedWords: ElevenLabsWordTimestamp[] = [
        ...params.words.filter((w) => w.start < safeHookSec),
        ...(hasOutro && params.outroWords?.length
          ? params.outroWords.map((w) => ({
              word: w.word,
              start: Math.round((w.start + outroOffsetSec) * 1000) / 1000,
              end: Math.round((w.end + outroOffsetSec) * 1000) / 1000,
            }))
          : []),
      ];

      const useCaptions = params.burnCaptions && combinedWords.length > 0;
      let assPath: string | null = null;
      if (useCaptions) {
        assPath = join(dir, "captions-orig.ass");
        await writeFile(
          assPath,
          await buildSyncedAssCaptions(combinedWords, {
            width,
            height,
            style: params.captionStyle ?? "clean",
            placement: params.captionPlacement ?? "middle",
          }),
          "utf8",
        );
      }

      const inputArgs: string[] = [];
      for (const p of partPaths) {
        inputArgs.push("-i", p);
      }
      const filterParts: string[] = [];
      if (partPaths.length === 1) {
        filterParts.push(
          assPath
            ? `[0:v:0]ass='${escapeFfmpegFilterPath(assPath)}'[vfinal]`
            : "[0:v:0]null[vfinal]",
        );
        filterParts.push("[0:a:0]anull[afinal]");
      } else {
        const concatInputs = partPaths.map((_, idx) => `[${idx}:v:0][${idx}:a:0]`).join("");
        filterParts.push(`${concatInputs}concat=n=${partPaths.length}:v=1:a=1[vcat][afinal]`);
        filterParts.push(
          assPath
            ? `[vcat]ass='${escapeFfmpegFilterPath(assPath)}'[vfinal]`
            : "[vcat]null[vfinal]",
        );
      }

      const finalPath = join(dir, "final-orig.mp4");
      const expectedTotalSec = Math.max(
        0.5,
        Math.round((safeHookSec + actualDemoDurationSec + safeOutroSec) * 1000) / 1000,
      );
      await runFfmpeg(
        [
          "-protocol_whitelist",
          "file,pipe",
          ...inputArgs,
          "-filter_complex",
          filterParts.join(";"),
          "-map",
          "[vfinal]",
          "-map",
          "[afinal]",
          "-t",
          expectedTotalSec.toFixed(3),
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-preset",
          "veryfast",
          "-crf",
          "19",
          "-c:a",
          "aac",
          "-ar",
          "48000",
          "-ac",
          "2",
          "-b:a",
          "192k",
          "-movflags",
          "+faststart",
          finalPath,
        ],
        300_000,
      );
      return await readFile(finalPath);
    }

    if (!params.masterAudioBuffer) {
      throw new Error("Voiceover composition requires master audio.");
    }
    const audioPath = join(dir, "master.mp3");
    await writeFile(audioPath, params.masterAudioBuffer);

    const hookPath = await normalizeTalkingClip({
      clipBuffer: params.hookVideoBuffer,
      targetDurationSec: params.hookDurationSec,
      width,
      height,
      outputPath: join(dir, "part-hook.mp4"),
      workDir: dir,
      tag: "hook",
    });

    const parts: string[] = [hookPath];
    if (params.demoDurationSec > 0.2) {
      const { path: demoPath } = await renderBackgroundTimeline({
        segments: params.demoSegments,
        targetDurationSec: params.demoDurationSec,
        width,
        height,
        workDir: dir,
      });
      parts.push(demoPath);
    }
    if (params.outroVideoBuffer && (params.outroDurationSec ?? 0) > 0.2) {
      const outroPath = await normalizeTalkingClip({
        clipBuffer: params.outroVideoBuffer,
        targetDurationSec: params.outroDurationSec!,
        width,
        height,
        outputPath: join(dir, "part-outro.mp4"),
        workDir: dir,
        tag: "outro",
      });
      parts.push(outroPath);
    }

    let videoTrackPath = parts[0]!;
    if (parts.length > 1) {
      const listPath = join(dir, "parts.txt");
      await writeFile(
        listPath,
        parts.map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n") + "\n",
        "utf8",
      );
      videoTrackPath = join(dir, "stitched-video.mp4");
      await runFfmpeg([
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        listPath,
        "-c",
        "copy",
        videoTrackPath,
      ]);
    }

    const finalPath = join(dir, "final.mp4");
    const useCaptions = params.burnCaptions && params.words.length > 0;
    const vfArgs: string[] = [];
    if (useCaptions) {
      const assPath = join(dir, "captions.ass");
      await writeFile(
        assPath,
        await buildSyncedAssCaptions(params.words, {
          width,
          height,
          style: params.captionStyle ?? "clean",
          placement: params.captionPlacement ?? "middle",
        }),
        "utf8",
      );
      vfArgs.push("-vf", `ass='${escapeFfmpegFilterPath(assPath)}'`);
    }

    await runFfmpeg([
      "-protocol_whitelist",
      "file,pipe",
      "-i",
      videoTrackPath,
      "-i",
      audioPath,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      ...vfArgs,
      "-t",
      Math.max(0.5, params.totalDurationSec).toFixed(3),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "veryfast",
      "-crf",
      "19",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-shortest",
      "-movflags",
      "+faststart",
      finalPath,
    ], 300_000);

    return await readFile(finalPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Builds the cleaned RGBA cutout foreground stream at `targetWidth` with optional crisp
 * ~4-5px white (`#FFFFFF`) die-cut sticker outline:
 *   Clean RGBA alpha ramp (`a < 48 -> 0`, `48..208 -> 0..255`) strips faint background haze
 *   around curly/flyaway hair while keeping smooth anti-aliased hair edges.
 * - Optional crisp ~4-5px white (`#FFFFFF`) die-cut sticker outline (`cutoutOutline`, default `false`).
 */
function buildCutoutStickerLayerFilter(
  srcLabel: string,
  targetWidth: number,
  outLabel: string,
  useOutline: boolean,
): string {
  if (!useOutline) {
    return `[${srcLabel}]scale=${targetWidth}:-2:flags=lanczos,format=rgba,lutrgb=a='if(lt(val,48),0,clip((val-48)*255/160,0,255))'[${outLabel}]`;
  }
  const fgSrc = `_${outLabel}_fg_src`;
  const whiteSrc = `_${outLabel}_w_src`;
  const maskSrc = `_${outLabel}_m_src`;
  const fgClean = `_${outLabel}_fg`;
  const whiteRgb = `_${outLabel}_w`;
  const outlineMask = `_${outLabel}_om`;
  const outlineRgba = `_${outLabel}_or`;
  return [
    `[${srcLabel}]scale=${targetWidth}:-2:flags=lanczos,format=rgba,split=3[${fgSrc}][${whiteSrc}][${maskSrc}]`,
    `[${fgSrc}]lutrgb=a='if(lt(val,28),0,val)'[${fgClean}]`,
    `[${whiteSrc}]lutrgb=r=255:g=255:b=255:a=255[${whiteRgb}]`,
    `[${maskSrc}]alphaextract,lut=c0='if(lt(val,96),0,255)',erosion=coordinates=90,dilation=coordinates=90,dilation=coordinates=255,dilation=coordinates=90,dilation=coordinates=255,dilation=coordinates=90,dilation=coordinates=255,boxblur=1:1[${outlineMask}]`,
    `[${whiteRgb}][${outlineMask}]alphamerge[${outlineRgba}]`,
    `[${outlineRgba}][${fgClean}]overlay=0:0:format=rgb:shortest=1,format=rgba[${outLabel}]`,
  ].join(";");
}

function buildBeatCornerHopXExpr(slotDurations: number[], padX: number, startIdx: number): string {
  let cumulative = 0;
  const beats: Array<{ endSec: number; isLeft: boolean }> = [];
  for (let i = 0; i < slotDurations.length; i += 1) {
    cumulative += slotDurations[i]!;
    if (i >= startIdx) {
      beats.push({
        endSec: Math.round(cumulative * 1000) / 1000,
        isLeft: (i - startIdx) % 2 === 0,
      });
    }
  }
  if (beats.length <= 1) {
    return `${padX}`;
  }
  let expr = beats[beats.length - 1]!.isLeft ? `${padX}` : `W-w-${padX}`;
  for (let i = beats.length - 2; i >= 0; i -= 1) {
    const pos = beats[i]!.isLeft ? `${padX}` : `W-w-${padX}`;
    expr = `if(lt(t,${beats[i]!.endSec.toFixed(3)}),${pos},${expr})`;
  }
  return expr;
}

/**
 * Composes the Studley-style Cutout Avatar Explainer:
 * - Auto-samples exact chroma-key green hex from Avatar 6 output
 * - Applies FFmpeg `chromakey + despill` ($0 compute, zero green halo) + optional crisp
 *   4-5px white die-cut sticker outline (`cutoutOutline`, default `false`)
 * - Composites over user's demo videos / screenshots in Bottom-Right / Bottom-Left /
 *   Center -> Bottom-Left / Corner-Hop / Bottom-Center layout with continuous audio + face-safe captions.
 */
export async function composeCutoutAvatarExplainer(params: {
  avatarGreenVideoBuffer: Buffer;
  mattingMode?: "chromakey" | "rvm";
  matteVideoFn?: typeof matteVideoWithRvmOnnx;
  backgroundSegments: AvatarCompositorBackgroundSegment[];
  splitSec: number;
  layout: CutoutCompositorLayout;
  cutoutOutline?: boolean;
  masterAudioBuffer?: Buffer | null;
  musicAudioBuffer?: Buffer | null;
  musicVolume?: number;
  keepBackgroundAudio?: boolean;
  backgroundAudioVolume?: number;
  cutoutEndsAtSplit?: boolean;
  cutoutWidthRatio?: number;
  textOverlayBeats?: CutoutTextOverlayBeat[];
  totalDurationSec: number;
  aspectRatio: "9:16" | "16:9";
  words: ElevenLabsWordTimestamp[];
  burnCaptions: boolean;
  captionStyle?: AvatarCaptionStyle;
}): Promise<Buffer> {
  const width = params.aspectRatio === "16:9" ? 1920 : 1080;
  const height = params.aspectRatio === "16:9" ? 1080 : 1920;
  const safeTotal = Math.max(0.5, params.totalDurationSec);
  const safeSplit = Math.min(safeTotal, Math.max(0, params.splitSec));
  const useOutline = params.cutoutOutline === true;
  const isRvmMatting = params.mattingMode === "rvm";
  const dir = await mkdtemp(join(tmpdir(), "ugc-cutout-avatar-"));

  try {
    const avatarPath = join(dir, "avatar-green.mp4");
    await writeFile(avatarPath, params.avatarGreenVideoBuffer);

    let masterAudioPath: string | null = null;
    let musicAudioPath: string | null = null;
    if (params.masterAudioBuffer) {
      masterAudioPath = join(dir, "master.mp3");
      await writeFile(masterAudioPath, params.masterAudioBuffer);
    } else if (params.musicAudioBuffer) {
      musicAudioPath = join(dir, "music.mp3");
      await writeFile(musicAudioPath, params.musicAudioBuffer);
    }

    let greenHex = "0x1ef60c";
    let rvmFgrPath: string | null = null;
    let rvmAlphaPath: string | null = null;
    if (isRvmMatting) {
      const matteFn = params.matteVideoFn ?? matteVideoWithRvmOnnx;
      rvmFgrPath = join(dir, "rvm-fgr.mp4");
      rvmAlphaPath = join(dir, "rvm-alpha.mp4");
      const needsWideMatte =
        params.layout === "bottom_center_fixed" ||
        (params.layout === "center_to_bottom_left" && safeSplit > 0.2 && safeSplit < safeTotal - 0.2);
      await matteFn({
        inputVideoPath: avatarPath,
        outputFgrPath: rvmFgrPath,
        outputAlphaPath: rvmAlphaPath,
        maxWidth: needsWideMatte ? 640 : 540,
        targetFps: 25,
        downsampleRatio: 0.55,
      });
    } else {
      const greenSample = await inspectGreenScreenFrame(avatarPath);
      if (!greenSample.valid) {
        throw new Error(
          `Cutout background keying failed because the generated clip did not preserve a clean green screen (green corner coverage ${Math.round(greenSample.greenRatio * 100)}%, ${greenSample.greenCorners}/4 corners).`,
        );
      }
      greenHex = greenSample.hex;
    }
    const {
      path: bgPath,
      slotDurations,
      hasAudibleBackgroundAudio,
    } = await renderBackgroundTimeline({
      segments: params.backgroundSegments,
      targetDurationSec: safeTotal,
      width,
      height,
      workDir: dir,
      includeAudio: Boolean(params.keepBackgroundAudio),
    });

    const hasSpokenCaptions = params.burnCaptions && params.words.length > 0;
    const hasBeatOverlays = Boolean(params.textOverlayBeats && params.textOverlayBeats.length > 0);
    let assPath: string | null = null;
    if (hasSpokenCaptions) {
      assPath = join(dir, "captions.ass");
      const captionPlacement = resolveCutoutCaptionPlacement(params.layout, safeSplit, safeTotal);
      await writeFile(
        assPath,
        await buildSyncedAssCaptions(params.words, {
          width,
          height,
          style: params.captionStyle ?? "clean",
          placement: captionPlacement,
        }),
        "utf8",
      );
    } else if (hasBeatOverlays) {
      const assContent = buildTimedTextOverlayAss(params.textOverlayBeats!, {
        width,
        height,
        style: params.captionStyle ?? "clean",
        defaultPosition: resolveCutoutCaptionPlacement(params.layout, safeSplit, safeTotal),
      });
      if (assContent.includes("Dialogue:")) {
        assPath = join(dir, "text-overlays.ass");
        await writeFile(assPath, assContent, "utf8");
      }
    }

    // Scale widths relative to canvas width (even-aligned) so both 9:16 and 16:9 look crisp.
    const roundEven = (n: number) => Math.max(2, Math.round(n / 2) * 2);
    const bigW = roundEven(width * (params.aspectRatio === "16:9" ? 0.36 : 0.7));
    const defaultPipW = roundEven(width * (params.aspectRatio === "16:9" ? 0.22 : 0.38));
    const clampedWidthRatio =
      typeof params.cutoutWidthRatio === "number" && Number.isFinite(params.cutoutWidthRatio)
        ? Math.min(0.72, Math.max(0.3, params.cutoutWidthRatio))
        : null;
    const pipW =
      clampedWidthRatio !== null && params.aspectRatio === "9:16"
        ? roundEven(width * clampedWidthRatio)
        : defaultPipW;
    const padX = Math.round(width * 0.03);
    // When a short Silent Reaction clip stays on screen for the whole demo (`cutoutEndsAtSplit === false`),
    // loop it cleanly via `-stream_loop -1` instead of freezing the last frame like a statue with `tpad`.
    const loopSilentReaction = !masterAudioPath && params.cutoutEndsAtSplit === false;
    const cutoutStopPadSec = Math.max(2.0, Math.min(60, safeTotal));
    const fgPrepFilter = isRvmMatting
      ? [
          `[1:v]setpts=PTS-STARTPTS,format=rgba[_rvm_rgb]`,
          `[2:v]setpts=PTS-STARTPTS,format=gray[_rvm_a]`,
          `[_rvm_rgb][_rvm_a]alphamerge${loopSilentReaction ? "" : `,tpad=stop_mode=clone:stop_duration=${cutoutStopPadSec.toFixed(3)}`},fps=25[fg_prepped]`,
        ].join(";")
      : `[1:v]${
          loopSilentReaction
            ? `setpts=PTS-STARTPTS,format=rgba,chromakey=${greenHex}:0.18:0.08,despill=type=green:mix=0.6:expand=0.15,fps=25`
            : `setpts=PTS-STARTPTS,format=rgba,chromakey=${greenHex}:0.18:0.08,despill=type=green:mix=0.6:expand=0.15,tpad=stop_mode=clone:stop_duration=${cutoutStopPadSec.toFixed(3)},fps=25`
        }[fg_prepped]`;
    const allHaveExplicitSlots =
      params.backgroundSegments.length >= 2 &&
      params.backgroundSegments.every(
        (seg) =>
          typeof seg.targetSlotDurationSec === "number" &&
          Number.isFinite(seg.targetSlotDurationSec) &&
          seg.targetSlotDurationSec > 0,
      );

    const resolveCornerHopXExpr = (activeWindowSec: number): string => {
      if (allHaveExplicitSlots && slotDurations.length === params.backgroundSegments.length) {
        return buildBeatCornerHopXExpr(slotDurations, padX, 0);
      }
      const hopSec = computeCornerHopIntervalSec(
        activeWindowSec,
        params.backgroundSegments.length,
      );
      return `if(eq(mod(floor(t/${hopSec.toFixed(3)}),2),0),${padX},W-w-${padX})`;
    };

    let videoFilterComplex: string;
    if (params.cutoutEndsAtSplit === true && safeSplit > 0.2 && safeSplit < safeTotal - 0.2) {
      const splitStr = safeSplit.toFixed(3);
      const isCenterLayout =
        params.layout === "bottom_center_fixed" || params.layout === "center_to_bottom_left";
      const targetW =
        params.layout === "bottom_center_fixed"
          ? bigW
          : isCenterLayout
            ? clampedWidthRatio !== null
              ? roundEven(width * clampedWidthRatio)
              : bigW
            : clampedWidthRatio !== null
              ? roundEven(width * clampedWidthRatio)
              : pipW;
      const overlayX =
        params.layout === "corner_hop"
          ? `'${resolveCornerHopXExpr(safeSplit)}'`
          : params.layout === "bottom_right_fixed"
            ? `W-w-${padX}`
            : isCenterLayout
              ? `(W-w)/2`
              : `${padX}`;
      videoFilterComplex = [
        fgPrepFilter,
        `[fg_prepped]trim=start=0:end=${splitStr}[fg_trimmed]`,
        buildCutoutStickerLayerFilter("fg_trimmed", targetW, "fg_pip", useOutline),
        `[0:v][fg_pip]overlay=x=${overlayX}:y=H-h:eof_action=pass:enable='lt(t,${splitStr})'[comp]`,
        assPath
          ? `[comp]ass='${escapeFfmpegFilterPath(assPath)}',format=yuv420p[vout]`
          : `[comp]format=yuv420p[vout]`,
      ].join(";");
    } else if (params.layout === "corner_hop") {
      const hopXExpr = resolveCornerHopXExpr(safeTotal);
      videoFilterComplex = [
        fgPrepFilter,
        buildCutoutStickerLayerFilter("fg_prepped", pipW, "fg_pip", useOutline),
        `[0:v][fg_pip]overlay=x='${hopXExpr}':y=H-h:shortest=1[comp]`,
        assPath
          ? `[comp]ass='${escapeFfmpegFilterPath(assPath)}',format=yuv420p[vout]`
          : `[comp]format=yuv420p[vout]`,
      ].join(";");
    } else if (params.layout === "center_to_bottom_left" && safeSplit > 0.2 && safeSplit < safeTotal - 0.2) {
      const splitStr = safeSplit.toFixed(3);
      const endStr = (safeTotal + 0.15).toFixed(3);
      // Trim each split branch strictly to its active time window before running the multi-pass
      // morphological white-outline filter so bigW (70% width) stops at safeSplit and pipW (38%
      // width) starts at safeSplit, cutting 1080p render time roughly in half on long cutouts.
      videoFilterComplex = [
        fgPrepFilter,
        `[fg_prepped]split=2[fg_hook_raw][fg_pip_raw]`,
        `[fg_hook_raw]trim=start=0:end=${splitStr}[fg_hook_src]`,
        `[fg_pip_raw]trim=start=${splitStr}:end=${endStr}[fg_pip_src]`,
        buildCutoutStickerLayerFilter("fg_hook_src", bigW, "fg_hook", useOutline),
        buildCutoutStickerLayerFilter("fg_pip_src", pipW, "fg_pip", useOutline),
        `[0:v][fg_hook]overlay=(W-w)/2:H-h:eof_action=pass:enable='lt(t,${splitStr})'[comp1]`,
        `[comp1][fg_pip]overlay=${padX}:H-h:eof_action=pass:enable='gte(t,${splitStr})'[comp2]`,
        assPath
          ? `[comp2]ass='${escapeFfmpegFilterPath(assPath)}',format=yuv420p[vout]`
          : `[comp2]format=yuv420p[vout]`,
      ].join(";");
    } else if (params.layout === "bottom_right_fixed") {
      videoFilterComplex = [
        fgPrepFilter,
        buildCutoutStickerLayerFilter("fg_prepped", pipW, "fg_pip", useOutline),
        `[0:v][fg_pip]overlay=W-w-${padX}:H-h:shortest=1[comp]`,
        assPath
          ? `[comp]ass='${escapeFfmpegFilterPath(assPath)}',format=yuv420p[vout]`
          : `[comp]format=yuv420p[vout]`,
      ].join(";");
    } else if (params.layout === "bottom_left_fixed") {
      videoFilterComplex = [
        fgPrepFilter,
        buildCutoutStickerLayerFilter("fg_prepped", pipW, "fg_pip", useOutline),
        `[0:v][fg_pip]overlay=${padX}:H-h:shortest=1[comp]`,
        assPath
          ? `[comp]ass='${escapeFfmpegFilterPath(assPath)}',format=yuv420p[vout]`
          : `[comp]format=yuv420p[vout]`,
      ].join(";");
    } else {
      videoFilterComplex = [
        fgPrepFilter,
        buildCutoutStickerLayerFilter("fg_prepped", bigW, "fg_big", useOutline),
        `[0:v][fg_big]overlay=(W-w)/2:H-h:shortest=1[comp]`,
        assPath
          ? `[comp]ass='${escapeFfmpegFilterPath(assPath)}',format=yuv420p[vout]`
          : `[comp]format=yuv420p[vout]`,
      ].join(";");
    }

    const finalPath = join(dir, "cutout-final.mp4");
    const ffmpegArgs: string[] = [
      "-protocol_whitelist",
      "file,pipe",
      "-i",
      bgPath,
      ...(isRvmMatting
        ? [
            ...(loopSilentReaction ? ["-stream_loop", "-1"] : []),
            "-i",
            rvmFgrPath!,
            ...(loopSilentReaction ? ["-stream_loop", "-1"] : []),
            "-i",
            rvmAlphaPath!,
          ]
        : [
            ...(loopSilentReaction ? ["-stream_loop", "-1"] : []),
            "-i",
            avatarPath,
          ]),
    ];
    const extraAudioIdx = isRvmMatting ? 3 : 2;

    let fullFilterComplex = videoFilterComplex;
    const audioOutputArgs: string[] = [];

    if (masterAudioPath && params.keepBackgroundAudio && hasAudibleBackgroundAudio) {
      const bgVol =
        typeof params.backgroundAudioVolume === "number" && Number.isFinite(params.backgroundAudioVolume)
          ? Math.min(1.5, Math.max(0.05, params.backgroundAudioVolume))
          : 0.3;
      ffmpegArgs.push("-i", masterAudioPath);
      fullFilterComplex = `${videoFilterComplex};[${extraAudioIdx}:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${safeTotal.toFixed(3)},asetpts=PTS-STARTPTS[_voice];[0:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${bgVol.toFixed(3)},apad,atrim=duration=${safeTotal.toFixed(3)},asetpts=PTS-STARTPTS[_bga];[_voice][_bga]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=false:latency=true[aout]`;
      audioOutputArgs.push("-map", "[aout]", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k", "-shortest");
    } else if (masterAudioPath) {
      ffmpegArgs.push("-i", masterAudioPath);
      audioOutputArgs.push("-map", `${extraAudioIdx}:a:0`, "-c:a", "aac", "-b:a", "192k", "-shortest");
    } else if (params.keepBackgroundAudio && hasAudibleBackgroundAudio) {
      const bgVol =
        typeof params.backgroundAudioVolume === "number" && Number.isFinite(params.backgroundAudioVolume)
          ? Math.min(2, Math.max(0.05, params.backgroundAudioVolume))
          : 1.0;
      fullFilterComplex = `${videoFilterComplex};[0:a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${bgVol.toFixed(3)},apad,atrim=duration=${safeTotal.toFixed(3)},asetpts=PTS-STARTPTS,alimiter=limit=0.95:level=false:latency=true[aout]`;
      audioOutputArgs.push("-map", "[aout]", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k", "-shortest");
    } else if (musicAudioPath) {
      const vol =
        typeof params.musicVolume === "number" && Number.isFinite(params.musicVolume)
          ? Math.min(2, Math.max(0, params.musicVolume))
          : 0.85;
      const fadeInDur = Math.min(0.15, safeTotal * 0.25);
      const fadeOutDur = Math.min(0.35, safeTotal * 0.35);
      const fadeOutStart = Math.max(0, safeTotal - fadeOutDur);
      ffmpegArgs.push("-stream_loop", "-1", "-i", musicAudioPath);
      fullFilterComplex = `${videoFilterComplex};[${extraAudioIdx}:a]atrim=0:${safeTotal.toFixed(3)},asetpts=PTS-STARTPTS,volume=${vol.toFixed(3)},afade=t=in:st=0:d=${fadeInDur.toFixed(3)},afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOutDur.toFixed(3)}[aout]`;
      audioOutputArgs.push("-map", "[aout]", "-c:a", "aac", "-b:a", "192k", "-shortest");
    } else {
      audioOutputArgs.push("-an");
    }

    await runFfmpeg([
      ...ffmpegArgs,
      "-filter_complex",
      fullFilterComplex,
      "-map",
      "[vout]",
      ...audioOutputArgs,
      "-t",
      safeTotal.toFixed(3),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "veryfast",
      "-crf",
      "19",
      "-movflags",
      "+faststart",
      finalPath,
    ], 300_000);

    return await readFile(finalPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
