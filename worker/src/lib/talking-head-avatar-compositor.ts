import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";

import {
  getSubtitleLayout,
  groupSubtitleWords,
  serializeAss,
} from "../subtitles/captions.ts";
import type { SubtitlePlacement, TimedWord } from "../subtitles/contracts.ts";
import type { ElevenLabsWordTimestamp } from "./elevenlabs-audio.js";

const execFileAsync = promisify(execFile);

export const MAX_DEMO_SPEED_FIT = 2.0;

export type AvatarCaptionStyle = "clean" | "bold-box" | "active-word";

export type DemoVideoSpeedFitPlan = {
  speedFactor: number;
  trimmedAtCap: boolean;
  loops: boolean;
  maxCleanSourceSeconds: number;
};

export function computeDemoVideoSpeedFit(
  sourceDurationSec: number,
  slotDurationSec: number,
): DemoVideoSpeedFitPlan {
  const safeSlot = Math.max(0.5, Number.isFinite(slotDurationSec) ? slotDurationSec : 1);
  const safeSrc = Number.isFinite(sourceDurationSec) && sourceDurationSec > 0 ? sourceDurationSec : safeSlot;
  const maxCleanSourceSeconds = Math.round(safeSlot * MAX_DEMO_SPEED_FIT * 10) / 10;

  if (safeSrc > safeSlot * 1.04) {
    const rawRatio = safeSrc / safeSlot;
    const speedFactor = Math.round(Math.min(MAX_DEMO_SPEED_FIT, rawRatio) * 100) / 100;
    return {
      speedFactor,
      trimmedAtCap: rawRatio > MAX_DEMO_SPEED_FIT + 0.02,
      loops: false,
      maxCleanSourceSeconds,
    };
  }
  return {
    speedFactor: 1,
    trimmedAtCap: false,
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

/**
 * Keeps captions out of the presenter's face/chin:
 * - `"top"` when `center_to_bottom_left` opens with a big centered hook.
 * - `"middle"` for corner-hop and fixed corner layouts (`corner_hop`, `bottom_right_fixed`,
 *   `bottom_left_fixed`, `bottom_center_fixed`) or when no opening center hook is active.
 */
export function resolveCutoutCaptionPlacement(
  layout: CutoutCompositorLayout,
  splitSec: number,
  totalDurationSec: number,
): SubtitlePlacement {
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
 * Extracts frame 0 of a green-screen avatar video and samples its four corner patches
 * to compute the exact median green chroma-key hex (e.g. `0x1ef60c`).
 * Never assumes a single fixed hex, eliminating green halos across encoder shifts.
 */
export async function sampleGreenScreenCornerHex(mp4Path: string): Promise<string> {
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
    const w = info.width;
    const h = info.height;
    const channels = info.channels;
    if (w < 8 || h < 8 || channels < 3) return "0x1ef60c";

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

    for (const corner of corners) {
      for (let y = corner.y0; y < Math.min(h, corner.y0 + patch); y += 1) {
        for (let x = corner.x0; x < Math.min(w, corner.x0 + patch); x += 1) {
          const offset = (y * w + x) * channels;
          const r = data[offset]!;
          const g = data[offset + 1]!;
          const b = data[offset + 2]!;
          if (g > r + 35 && g > b + 35) {
            rs.push(r);
            gs.push(g);
            bs.push(b);
          }
        }
      }
    }
    if (gs.length < 8) return "0x1ef60c";
    const median = (arr: number[]) => {
      const sorted = [...arr].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)]!;
    };
    const hex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
    return `0x${hex(median(rs))}${hex(median(gs))}${hex(median(bs))}`;
  } catch {
    return "0x1ef60c";
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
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

async function renderBackgroundTimeline(params: {
  segments: AvatarCompositorBackgroundSegment[];
  targetDurationSec: number;
  width: number;
  height: number;
  workDir: string;
}): Promise<{ path: string; slotDurations: number[] }> {
  const { segments, targetDurationSec, width, height, workDir } = params;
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
    return { path: fallback, slotDurations: [safeTarget] };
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
  }> = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const ext = seg.extension || (seg.kind === "image" ? "png" : "mp4");
    const rawPath = join(workDir, `bg-raw-${i}.${ext}`);
    const outPath = join(workDir, `bg-seg-${i}.mp4`);
    await writeFile(rawPath, seg.buffer);
    const dims = await probeDimensions(rawPath);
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

    const effectiveDuration =
      seg.kind === "video"
        ? trimmedSourceDuration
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
      slotDurations = preparedSegments.map((item, idx) =>
        item.seg.kind === "image"
          ? Math.max(0.4, imageSlots[idx]!)
          : Math.max(0.4, (videoWeights[idx]! / videoWeightSum) * remainingForVideos),
      );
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
      const sumRaw = rawDurations.reduce((a, b) => a + b, 0) || safeTarget;
      const scaleFactor = safeTarget / sumRaw;
      slotDurations = rawDurations.map((d) => Math.max(0.4, d * scaleFactor));
    }
  }

  const normalizedPaths: string[] = [];
  for (let i = 0; i < preparedSegments.length; i += 1) {
    const {
      seg,
      rawPath,
      outPath,
      dims,
      effectiveTrimStart,
      effectiveTrimEnd,
      trimmedSourceDuration,
    } = preparedSegments[i]!;
    const slotSec = slotDurations[i]!;
    let inputArgs: string[];
    let filter: string;

    if (seg.kind === "image") {
      inputArgs = ["-i", rawPath];
      filter = buildSmartFitImageZoomFilter(dims.width, dims.height, width, height, slotSec, "vout");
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

      const speedPlan =
        trimmedSourceDuration && trimmedSourceDuration > 0
          ? computeDemoVideoSpeedFit(trimmedSourceDuration, slotSec)
          : {
              speedFactor: 1,
              trimmedAtCap: false,
              loops: true,
              maxCleanSourceSeconds: Math.round(slotSec * MAX_DEMO_SPEED_FIT * 10) / 10,
            };

      if (speedPlan.speedFactor > 1) {
        inputArgs = ["-i", rawPath];
        filter = [
          ...(trimFilter ? [trimFilter] : []),
          `[${videoSourceLabel}]setpts=(PTS-STARTPTS)/${speedPlan.speedFactor.toFixed(4)}[_spd]`,
          buildSmartFitFilter("_spd", dims.width, dims.height, width, height, "_fit"),
          `[_fit]tpad=stop_mode=clone:stop_duration=0.5,trim=duration=${slotSec.toFixed(3)},setpts=PTS-STARTPTS[vout]`,
        ].join(";");
      } else if (speedPlan.loops && seg.holdInsteadOfLoop) {
        const padDur = Math.max(0.5, slotSec - (trimmedSourceDuration ?? 0) + 0.5);
        inputArgs = ["-i", rawPath];
        filter = [
          ...(trimFilter ? [trimFilter] : []),
          buildSmartFitFilter(videoSourceLabel, dims.width, dims.height, width, height, "_fit"),
          `[_fit]tpad=stop_mode=clone:stop_duration=${padDur.toFixed(3)},trim=duration=${slotSec.toFixed(3)},setpts=PTS-STARTPTS[vout]`,
        ].join(";");
      } else if (speedPlan.loops) {
        if (trimFilter) {
          // Materialize the short trimmed clip to disk and loop via -stream_loop -1
          // instead of buffering hundreds of uncompressed 1080p frames in RAM via `loop=`.
          const trimmedPath = join(workDir, `seg-${i}-trimmed.mp4`);
          await runFfmpeg([
            "-protocol_whitelist",
            "file,pipe",
            "-i",
            rawPath,
            "-filter_complex",
            [
              trimFilter,
              buildSmartFitFilter(videoSourceLabel, dims.width, dims.height, width, height, "vtrim"),
            ].join(";"),
            "-map",
            "[vtrim]",
            "-an",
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
          filter = "[0:v]fps=25,setsar=1,setpts=PTS-STARTPTS,format=yuv420p[vout]";
        } else {
          inputArgs = ["-stream_loop", "-1", "-i", rawPath];
          filter = buildSmartFitFilter("0:v", dims.width, dims.height, width, height, "vout");
        }
      } else {
        inputArgs = ["-i", rawPath];
        filter = [
          ...(trimFilter ? [trimFilter] : []),
          buildSmartFitFilter(videoSourceLabel, dims.width, dims.height, width, height, "_fit"),
          `[_fit]tpad=stop_mode=clone:stop_duration=0.5,trim=duration=${slotSec.toFixed(3)},setpts=PTS-STARTPTS[vout]`,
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
      "-t",
      slotSec.toFixed(3),
      "-an",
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
    return { path: normalizedPaths[0]!, slotDurations };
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
    "-an",
    mergedPath,
  ]);
  return { path: mergedPath, slotDurations };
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
  const stopPadSec = Math.max(2.0, Math.min(15, safeTarget));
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

/**
 * Composes `full` (optional captions), `talk_demo` (`[Hook] + [Demo]`), or
 * `sandwich` (`[Hook] + [Demo] + [Outro]`) under ONE continuous ElevenLabs master audio.
 */
export async function composeSeamlessTalkAndDemo(params: {
  hookVideoBuffer: Buffer;
  hookDurationSec: number;
  demoSegments: AvatarCompositorBackgroundSegment[];
  demoDurationSec: number;
  outroVideoBuffer?: Buffer;
  outroDurationSec?: number;
  masterAudioBuffer: Buffer;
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
 * - Strips faint semi-transparent green-key haze on the foreground (`a < 28 -> 0`).
 * - When `useOutline` is true: thresholds alpha (`>= 96`), runs morphological opening
 *   (`erosion + dilation`) so floating 1px key noise specks never become white dots,
 *   applies 5 alternating octagonal dilations + 1px anti-aliased soften, and composites
 *   cleaned foreground over the pure white silhouette WITHOUT bottom transparent padding
 *   so the cropped torso bottom edge stays flush with `y = H`.
 */
function buildCutoutStickerLayerFilter(
  srcLabel: string,
  targetWidth: number,
  outLabel: string,
  useOutline: boolean,
): string {
  if (!useOutline) {
    return `[${srcLabel}]scale=${targetWidth}:-2:flags=lanczos,format=rgba,lutrgb=a='if(lt(val,24),0,val)'[${outLabel}]`;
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
 *   4-5px white die-cut sticker outline (`cutoutOutline`, default `true`)
 * - Composites over user's demo videos / screenshots in Bottom-Right / Bottom-Left /
 *   Center -> Bottom-Left / Corner-Hop / Bottom-Center layout with continuous audio + face-safe captions.
 */
export async function composeCutoutAvatarExplainer(params: {
  avatarGreenVideoBuffer: Buffer;
  backgroundSegments: AvatarCompositorBackgroundSegment[];
  splitSec: number;
  layout: CutoutCompositorLayout;
  cutoutOutline?: boolean;
  masterAudioBuffer: Buffer;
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
  const useOutline = params.cutoutOutline !== false;
  const dir = await mkdtemp(join(tmpdir(), "ugc-cutout-avatar-"));

  try {
    const avatarPath = join(dir, "avatar-green.mp4");
    const audioPath = join(dir, "master.mp3");
    await writeFile(avatarPath, params.avatarGreenVideoBuffer);
    await writeFile(audioPath, params.masterAudioBuffer);

    const greenHex = await sampleGreenScreenCornerHex(avatarPath);
    const { path: bgPath, slotDurations } = await renderBackgroundTimeline({
      segments: params.backgroundSegments,
      targetDurationSec: safeTotal,
      width,
      height,
      workDir: dir,
    });

    const useCaptions = params.burnCaptions && params.words.length > 0;
    let assPath: string | null = null;
    if (useCaptions) {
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
    }

    // Scale widths relative to canvas width (even-aligned) so both 9:16 and 16:9 look crisp.
    const bigW = Math.round((width * (params.aspectRatio === "16:9" ? 0.36 : 0.7)) / 2) * 2;
    const pipW = Math.round((width * (params.aspectRatio === "16:9" ? 0.22 : 0.38)) / 2) * 2;
    const padX = Math.round(width * 0.03);
    const cutoutStopPadSec = Math.max(2.0, Math.min(15, safeTotal));
    const keyFilter = `format=rgba,chromakey=${greenHex}:0.18:0.08,despill=type=green:mix=0.6:expand=0.15,tpad=stop_mode=clone:stop_duration=${cutoutStopPadSec.toFixed(3)},fps=25`;
    const allHaveExplicitSlots =
      params.backgroundSegments.length >= 2 &&
      params.backgroundSegments.every(
        (seg) =>
          typeof seg.targetSlotDurationSec === "number" &&
          Number.isFinite(seg.targetSlotDurationSec) &&
          seg.targetSlotDurationSec > 0,
      );

    let filterComplex: string;
    if (params.layout === "corner_hop") {
      let hopXExpr: string;
      if (allHaveExplicitSlots && slotDurations.length === params.backgroundSegments.length) {
        hopXExpr = buildBeatCornerHopXExpr(slotDurations, padX, 0);
      } else {
        // Lock corner-hop timing to the actual slide cadence (`safeTotal / N`) when multiple
        // slides exist so hops land right on slide cuts instead of drifting out of phase;
        // for a single continuous video, hop evenly every ~3.5s.
        // Always stay at corner `pipW` size (only `center_to_bottom_left` opens centered at `bigW`).
        const hopSec = computeCornerHopIntervalSec(
          safeTotal,
          params.backgroundSegments.length,
        );
        hopXExpr = `if(eq(mod(floor(t/${hopSec.toFixed(3)}),2),0),${padX},W-w-${padX})`;
      }
      filterComplex = [
        `[1:v]${keyFilter}[fg_keyed]`,
        buildCutoutStickerLayerFilter("fg_keyed", pipW, "fg_pip", useOutline),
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
      filterComplex = [
        `[1:v]${keyFilter},split=2[fg_hook_raw][fg_pip_raw]`,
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
      filterComplex = [
        `[1:v]${keyFilter}[fg_keyed]`,
        buildCutoutStickerLayerFilter("fg_keyed", pipW, "fg_pip", useOutline),
        `[0:v][fg_pip]overlay=W-w-${padX}:H-h:shortest=1[comp]`,
        assPath
          ? `[comp]ass='${escapeFfmpegFilterPath(assPath)}',format=yuv420p[vout]`
          : `[comp]format=yuv420p[vout]`,
      ].join(";");
    } else if (params.layout === "bottom_left_fixed") {
      filterComplex = [
        `[1:v]${keyFilter}[fg_keyed]`,
        buildCutoutStickerLayerFilter("fg_keyed", pipW, "fg_pip", useOutline),
        `[0:v][fg_pip]overlay=${padX}:H-h:shortest=1[comp]`,
        assPath
          ? `[comp]ass='${escapeFfmpegFilterPath(assPath)}',format=yuv420p[vout]`
          : `[comp]format=yuv420p[vout]`,
      ].join(";");
    } else {
      filterComplex = [
        `[1:v]${keyFilter}[fg_keyed]`,
        buildCutoutStickerLayerFilter("fg_keyed", bigW, "fg_big", useOutline),
        `[0:v][fg_big]overlay=(W-w)/2:H-h:shortest=1[comp]`,
        assPath
          ? `[comp]ass='${escapeFfmpegFilterPath(assPath)}',format=yuv420p[vout]`
          : `[comp]format=yuv420p[vout]`,
      ].join(";");
    }

    const finalPath = join(dir, "cutout-final.mp4");
    await runFfmpeg([
      "-protocol_whitelist",
      "file,pipe",
      "-i",
      bgPath,
      "-i",
      avatarPath,
      "-i",
      audioPath,
      "-filter_complex",
      filterComplex,
      "-map",
      "[vout]",
      "-map",
      "2:a:0",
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
