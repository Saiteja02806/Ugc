import { createHash } from "node:crypto";
import { constants, createReadStream } from "node:fs";
import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";

import { assertExploreSubtitleScope } from "../subtitles/explore-policy.js";
import { record, SubtitleError } from "../subtitles/contracts.js";
import { runMediaCommand } from "../subtitles/media.js";
import { EXPLORE_BACKGROUND_AUDIO_MAX_BYTES, EXPLORE_BACKGROUND_AUDIO_MAX_DURATION_MS, planExploreBackgroundAudio, type ExploreBackgroundPlayback } from "./explore-background-audio.js";
import { demoFramingExpression, MAX_EXPLORE_IMAGE_OVERLAYS, MAX_EXPLORE_TIMELINE_BLOCKS, parseDemoFraming, resolveImageOverlayBox, type DemoFraming, type ExploreImageBlockMotion, type ExploreImageOverlayPlacement } from "./explore-finishing-contract.js";
import { formatTextOverlays, parseExploreFormatEdit, type ExploreFormatEdit } from "./explore-format-edit.js";
import { formatInlineRuns } from "./explore-inline-symbols.js";
import { EXPLORE_EMOJI_ATTRIBUTION } from "./explore-emoji.js";
import { prepareExploreFormatEditFilter } from "./explore-format-render.js";

type CompositionTools = { ffmpeg: string; ffprobe: string };
type VideoInput = {
  width: number; height: number; durationMs: number; videoIndex: number; audioIndex: number | null;
  videoDelayMs?: number; audioDelayMs?: number; videoTailPadMs?: number;
  role?: "opening" | "demo" | "video" | "image";
  imageMotion?: ExploreImageBlockMotion;
  muteOriginalAudio?: boolean;
};
export type ExploreVideoTimelineInput =
  | { kind: "opening" }
  | { kind: "demo" }
  | { kind: "video"; path: string; muteOriginalAudio?: boolean }
  | { kind: "image"; path: string; durationMs: number; motion?: ExploreImageBlockMotion };
export type ExploreImageOverlayInput = {
  path: string;
  mediaKind?: "image" | "video";
  startMs: number;
  endMs: number;
  placement: ExploreImageOverlayPlacement;
  widthFraction: number;
  x?: number;
  y?: number;
  roundedCorners?: boolean;
};
const MAX_INPUT_BYTES = 250 * 1024 * 1024;
const MAX_IMAGE_INPUT_BYTES = 25 * 1024 * 1024;
const MAX_INPUT_DURATION_MS = 120_000;
const MAX_SEQUENCE_DURATION_MS = 240_000;
// Accept short mux/encoder offsets without silently discarding their A/V sync.
// Larger/negative or unmeasurable timelines still need an explicit re-export.
const MAX_TRACK_START_SECONDS = .1;

async function hashFile(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** Local files only. Ownership/downloads and durable publication belong to the job handler. */
async function probeLocal(path: string, tools: CompositionTools, signal?: AbortSignal, audioOnly = false, allowVideoOffsets = false) {
  if (!path || /^[a-z][a-z\d+.-]*:\/\//i.test(path)) throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Composition requires a downloaded local file.");
  const file = await stat(path);
  const maximumBytes = audioOnly ? EXPLORE_BACKGROUND_AUDIO_MAX_BYTES : MAX_INPUT_BYTES;
  if (!file.isFile() || file.size <= 0 || file.size > maximumBytes) throw new SubtitleError("COMPOSITION_INPUT_INVALID", audioOnly ? "Choose background audio up to 50 MiB." : "Choose a media file up to 250 MiB.");
  const result = await runMediaCommand(tools.ffprobe, ["-v", "error", "-protocol_whitelist", "file,pipe", "-show_streams", "-show_format", "-of", "json", resolve(path)], { signal });
  let data: Record<string, unknown>;
  try { data = record(JSON.parse(result.stdout)); } catch { throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Could not read this media file."); }
  const streams = Array.isArray(data.streams) ? data.streams.map(record) : [];
  const format = record(data.format);
  // Validate metadata here; probeVideo carries supported relative timing into
  // the filters rather than independently moving each track to time zero.
  for (const stream of streams.filter((stream) => stream.codec_type === "video" || stream.codec_type === "audio")) {
    const start = Number(stream.start_time ?? 0);
    // Standalone MP3/AAC uploads commonly carry encoder-delay timestamps. They
    // have no pictures to synchronize; reset their decoded audio to time zero.
    if (!Number.isFinite(start) || (!audioOnly && (start < -1e-6 || start > (allowVideoOffsets ? MAX_TRACK_START_SECONDS : 1e-6))) || !Number.isInteger(stream.index)) {
      throw new SubtitleError("COMPOSITION_TIMELINE_UNSUPPORTED", "This file's track start times need timing review. Choose a file whose tracks start together.");
    }
  }
  return { streams, format };
}

function durationMs(stream: Record<string, unknown>, format: Record<string, unknown>, audioOnly = false) {
  const duration = Number(stream.duration ?? format.duration) * 1000;
  if (!Number.isFinite(duration) || duration <= 0 || duration > (audioOnly ? EXPLORE_BACKGROUND_AUDIO_MAX_DURATION_MS : MAX_INPUT_DURATION_MS)) {
    throw new SubtitleError("COMPOSITION_DURATION_INVALID", audioOnly ? "Choose background audio up to 10 minutes long." : "Each video input must be up to 120 seconds. Videos are never trimmed automatically.");
  }
  // Keep the measured fractional duration for limit checks; rounding must not
  // turn an overlong input into a permitted 60-second subtitle sequence.
  return duration;
}

async function probeVideo(path: string, tools: CompositionTools, signal?: AbortSignal): Promise<VideoInput> {
  const { streams, format } = await probeLocal(path, tools, signal, false, true);
  const video = streams.find((stream) => stream.codec_type === "video" && (!stream.disposition || record(stream.disposition).attached_pic !== 1));
  const audio = streams.find((stream) => stream.codec_type === "audio");
  if (!video) throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Choose a playable video, not an audio-only file.");
  const [numerator, denominator] = String(video.sample_aspect_ratio ?? "1:1").split(":").map(Number);
  const sar = numerator > 0 && denominator > 0 ? numerator / denominator : 1;
  let width = Number(video.width) * sar, height = Number(video.height);
  const rotationData = Array.isArray(video.side_data_list) ? video.side_data_list.map(record).find((side) => typeof side.rotation === "number") : undefined;
  const rotation = Number(rotationData?.rotation ?? 0);
  if (!Number.isFinite(rotation) || rotation % 90 !== 0) throw new SubtitleError("COMPOSITION_INPUT_INVALID", "This video's rotation needs review.");
  if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];
  width = Math.ceil(width / 2) * 2; height = Math.ceil(height / 2) * 2;
  if (![width, height].every((value) => Number.isFinite(value) && value >= 64 && value <= 4096)) throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Unsupported video dimensions.");
  let measuredDurationMs = durationMs(video, format);
  let timing: Pick<VideoInput, "videoDelayMs" | "audioDelayMs" | "videoTailPadMs"> = {};
  const videoStart = Math.max(0, Number(video.start_time ?? 0));
  const audioStart = audio ? Math.max(0, Number(audio.start_time ?? 0)) : videoStart;
  if (videoStart > 1e-6 || audioStart > 1e-6) {
    const origin = Math.min(videoStart, audioStart);
    const videoDelayMs = (videoStart - origin) * 1000, audioDelayMs = (audioStart - origin) * 1000;
    // Stream durations exclude their start; container duration is already an
    // end timestamp. Never add a start twice when a stream omits its duration.
    const endMs = (stream: Record<string, unknown>, start: number) => {
      const end = stream.duration == null ? durationMs(stream, format) - origin * 1000
        : durationMs(stream, format) + (start - origin) * 1000;
      // Some demuxer versions include the MOV edit-list interval in stream
      // duration. Its end cannot extend beyond the measured container end.
      const containerEnd = Number(format.duration) * 1000 - origin * 1000;
      if (Number.isFinite(containerEnd) && containerEnd > 0) {
        if (end - containerEnd > MAX_TRACK_START_SECONDS * 1000 + 1e-3) {
          throw new SubtitleError("COMPOSITION_TIMELINE_UNSUPPORTED", "This file's track start times need timing review. Choose a file whose tracks start together.");
        }
        return Math.min(end, containerEnd);
      }
      return end;
    };
    const videoEndMs = endMs(video, videoStart);
    const audioEndMs = audio ? endMs(audio, audioStart) : videoEndMs;
    measuredDurationMs = Math.max(videoEndMs, audioEndMs);
    const videoTailPadMs = Math.max(0, audioEndMs - videoEndMs);
    if (videoTailPadMs > MAX_TRACK_START_SECONDS * 1000 || !Number.isFinite(measuredDurationMs) || measuredDurationMs <= 0 || measuredDurationMs > MAX_INPUT_DURATION_MS) {
      throw new SubtitleError("COMPOSITION_TIMELINE_UNSUPPORTED", "This file's track start times need timing review. Choose a file whose tracks start together.");
    }
    timing = { videoDelayMs, audioDelayMs, videoTailPadMs };
  }
  return { width, height, durationMs: measuredDurationMs, videoIndex: video.index as number, audioIndex: audio ? audio.index as number : null, ...timing };
}

async function probeAudio(path: string, tools: CompositionTools, signal?: AbortSignal) {
  const { streams, format } = await probeLocal(path, tools, signal, true);
  const audio = streams.find((stream) => stream.codec_type === "audio");
  if (!audio) throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Choose a playable demo audio file.");
  return { audioIndex: audio.index as number, durationMs: durationMs(audio, format, true) };
}

async function probeImage(path: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (!path || /^[a-z][a-z\d+.-]*:\/\//i.test(path)) throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Composition requires a downloaded local image file.");
  const file = await stat(path);
  if (!file.isFile() || file.size <= 0 || file.size > MAX_IMAGE_INPUT_BYTES) {
    throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Choose an image file up to 25 MiB.");
  }
  let meta: { width?: number; height?: number };
  try {
    meta = await sharp(path, { failOn: "error", limitInputPixels: 8192 * 8192 }).rotate().metadata();
  } catch {
    throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Could not read this image file. Choose a PNG, JPG or WebP image.");
  }
  const width = Number(meta.width ?? 0), height = Number(meta.height ?? 0);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 32 || height < 32 || width > 8192 || height > 8192) {
    throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Choose an image between 32 and 8192 pixels on each side.");
  }
  return { width, height };
}

/** Smart-fit still frame for full-screen image blocks and full-screen cutaways:
 * matching orientations render full-bleed; opposite orientations (e.g. 16:9 Web
 * SaaS screenshots on 9:16 video) stay 100% uncropped over a soft blurred backdrop. */
async function renderSmartFitImageCanvas(sourcePath: string, outputPath: string, targetWidth: number, targetHeight: number) {
  const meta = await sharp(sourcePath).rotate().metadata();
  const srcW = Math.max(1, meta.width ?? targetWidth);
  const srcH = Math.max(1, meta.height ?? targetHeight);
  const srcAspect = srcW / srcH;
  const targetAspect = targetWidth / targetHeight;
  if (Math.abs(srcAspect / targetAspect - 1) <= 0.08) {
    await sharp(sourcePath).rotate().resize(targetWidth, targetHeight, { fit: "cover", position: "centre" }).png().toFile(outputPath);
    return;
  }
  const backdrop = await sharp(sourcePath)
    .rotate()
    .resize(targetWidth, targetHeight, { fit: "cover", position: "centre" })
    .blur(Math.max(12, Math.round(Math.min(targetWidth, targetHeight) * 0.035)))
    .modulate({ brightness: 0.42, saturation: 0.9 })
    .png()
    .toBuffer();
  const marginX = Math.round(targetWidth * 0.04);
  const marginY = Math.round(targetHeight * 0.08);
  const maxInnerW = Math.max(64, targetWidth - marginX * 2);
  const maxInnerH = Math.max(64, targetHeight - marginY * 2);
  const foregroundRaw = await sharp(sourcePath)
    .rotate()
    .resize(maxInnerW, maxInnerH, { fit: "inside", withoutEnlargement: false })
    .ensureAlpha()
    .png()
    .toBuffer({ resolveWithObject: true });
  const fgW = foregroundRaw.info.width;
  const fgH = foregroundRaw.info.height;
  const radius = Math.max(8, Math.round(Math.min(fgW, fgH) * 0.035));
  const maskSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${fgW}" height="${fgH}"><rect x="0" y="0" width="${fgW}" height="${fgH}" rx="${radius}" ry="${radius}" fill="#ffffff"/></svg>`);
  const borderSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${fgW}" height="${fgH}"><rect x="1" y="1" width="${Math.max(1, fgW - 2)}" height="${Math.max(1, fgH - 2)}" rx="${radius}" ry="${radius}" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/></svg>`);
  const roundedFg = await sharp(foregroundRaw.data)
    .composite([{ input: maskSvg, blend: "dest-in" }, { input: borderSvg, blend: "over" }])
    .png()
    .toBuffer();
  const left = Math.round((targetWidth - fgW) / 2);
  const top = Math.round((targetHeight - fgH) / 2);
  await sharp(backdrop)
    .composite([{ input: roundedFg, left, top }])
    .png()
    .toFile(outputPath);
}

/** Anti-aliased floating screenshot pop-up card or full-screen cutaway PNG. */
async function renderPreparedImageOverlay(
  overlay: ExploreImageOverlayInput,
  sourcePath: string,
  outputPath: string,
  canvasWidth: number,
  canvasHeight: number,
): Promise<{ left: number; top: number }> {
  if (overlay.placement === "fullscreen_cutaway") {
    await renderSmartFitImageCanvas(sourcePath, outputPath, canvasWidth, canvasHeight);
    return { left: 0, top: 0 };
  }
  const cardMaxW = Math.max(64, Math.min(canvasWidth - 16, Math.round((canvasWidth * overlay.widthFraction) / 2) * 2));
  const cardMaxH = Math.max(64, Math.round(canvasHeight * 0.56));
  const resized = await sharp(sourcePath)
    .rotate()
    .resize(cardMaxW, cardMaxH, { fit: "inside", withoutEnlargement: false })
    .ensureAlpha()
    .png()
    .toBuffer({ resolveWithObject: true });
  const imgW = resized.info.width;
  const imgH = resized.info.height;
  const rounded = overlay.roundedCorners !== false;
  const radius = rounded ? Math.max(8, Math.round(Math.min(imgW, imgH) * 0.055)) : 0;
  const shadowPad = Math.max(6, Math.round(Math.min(canvasWidth, canvasHeight) * 0.02));
  const totalW = Math.min(canvasWidth, imgW + shadowPad * 2);
  const totalH = Math.min(canvasHeight, imgH + shadowPad * 2);
  const insetX = Math.max(0, Math.round((totalW - imgW) / 2));
  const insetY = Math.max(0, Math.round((totalH - imgH) / 2));
  const maskSvg = rounded
    ? Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${imgW}" height="${imgH}"><rect x="0" y="0" width="${imgW}" height="${imgH}" rx="${radius}" ry="${radius}" fill="#ffffff"/></svg>`)
    : null;
  const borderSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${imgW}" height="${imgH}"><rect x="1" y="1" width="${Math.max(1, imgW - 2)}" height="${Math.max(1, imgH - 2)}" rx="${radius}" ry="${radius}" fill="none" stroke="rgba(255,255,255,0.26)" stroke-width="2"/></svg>`);
  const cardPng = await sharp(resized.data)
    .composite([
      ...(maskSvg ? [{ input: maskSvg, blend: "dest-in" as const }] : []),
      { input: borderSvg, blend: "over" as const },
    ])
    .png()
    .toBuffer();
  const shadowSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}"><rect x="${insetX}" y="${Math.min(totalH - imgH, insetY + Math.round(shadowPad * 0.35))}" width="${imgW}" height="${imgH}" rx="${radius}" ry="${radius}" fill="rgba(0,0,0,0.48)"/></svg>`);
  const shadowLayer = await sharp(shadowSvg).blur(Math.max(3, Math.round(shadowPad * 0.45))).png().toBuffer();
  await sharp({ create: { width: totalW, height: totalH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      { input: shadowLayer, left: 0, top: 0 },
      { input: cardPng, left: insetX, top: insetY },
    ])
    .png()
    .toFile(outputPath);
  return resolveImageOverlayBox(overlay, canvasWidth, canvasHeight, totalW, totalH);
}

type AudioInput = { inputIndex: number; audioIndex: number; durationMs: number; playback?: ExploreBackgroundPlayback; volume?: number; startMs?: number; targetDurationMs?: number };
function backgroundAudioFilter(input: AudioInput, targetDurationMs: number, label: string) {
  const target = input.targetDurationMs ?? targetDurationMs;
  const startMs = input.startMs ?? 0;
  const timing = planExploreBackgroundAudio(input.durationMs, target, input.playback);
  const fade = timing.fadeDurationMs / 1000;
  const filters = [`[${input.inputIndex}:${input.audioIndex}]aresample=48000`, "aformat=sample_fmts=fltp:channel_layouts=stereo", "asetpts=PTS-STARTPTS"];
  if (timing.repeat) filters.push(`aloop=loop=-1:size=${Math.max(1, Math.round(input.durationMs * 48))}:start=0`);
  filters.push(`atrim=duration=${timing.audibleDurationMs / 1000}`, "asetpts=PTS-STARTPTS", `volume=${input.volume ?? .2}`,
    `afade=t=in:st=0:d=${fade}`, `afade=t=out:st=${(timing.audibleDurationMs - timing.fadeDurationMs) / 1000}:d=${fade}`);
  if (startMs > 0) filters.push(`adelay=delays=${Math.round(startMs * 48)}S:all=1`);
  filters.push("apad", `atrim=duration=${(startMs + target) / 1000}`, `asetpts=PTS-STARTPTS[${label}]`);
  return filters.join(",");
}
export function buildExploreCompositionFilter(videos: VideoInput[], demoAudio?: Omit<AudioInput, "inputIndex">, options: {
  backgroundMusic?: AudioInput;
  subtitleAudio?: boolean;
  audioOnly?: boolean;
  demoFraming?: DemoFraming;
  sourceFraming?: DemoFraming;
  originalVolume?: number;
  sourceOriginalVolume?: number;
  demoOriginalVolume?: number;
  canvasWidth?: number;
  canvasHeight?: number;
} = {}) {
  const openingIdx = videos.findIndex(video => video.role === "opening");
  const baseVideo = openingIdx >= 0 ? videos[openingIdx] : videos[0];
  const width = options.canvasWidth ?? baseVideo.width;
  const height = options.canvasHeight ?? baseVideo.height;
  const filters: string[] = [];
  for (const [index, video] of videos.entries()) {
    const seconds = String(video.durationMs / 1000);
    const isOpening = video.role ? video.role === "opening" : index === 0;
    const isDemo = video.role ? video.role === "demo" : index === 1;
    const isImage = video.role === "image";
    // fps fills the short leading interval with the first frame; subsequent
    // pictures retain their original relative times on the 30 fps output grid.
    const videoClock = video.videoDelayMs ? `setpts=PTS-STARTPTS+${video.videoDelayMs / 1000}/TB,fps=30:start_time=0` : "setpts=PTS-STARTPTS,fps=30";
    const tailPad = video.videoTailPadMs ? `,tpad=stop_mode=clone:stop_duration=${video.videoTailPadMs / 1000}` : "";
    const framing = isDemo ? options.demoFraming : isOpening ? options.sourceFraming : undefined;
    if (!options.audioOnly) {
      if (isImage) {
        const motion = video.imageMotion ?? "none";
        if (motion === "zoom_in" || motion === "zoom_out") {
          const totalFrames = Math.max(1, Math.round((video.durationMs / 1000) * 30));
          const zoomExpr = motion === "zoom_in"
            ? `1+0.08*on/${totalFrames}`
            : `1.08-0.08*on/${totalFrames}`;
          const preW = Math.ceil((width * 1.12) / 2) * 2;
          const preH = Math.ceil((height * 1.12) / 2) * 2;
          filters.push(`[${index}:v]scale=${preW}:${preH},zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${width}x${height}:fps=30,setsar=1,format=yuv420p,setpts=PTS-STARTPTS[v${index}]`);
        } else {
          filters.push(`[${index}:v]scale=${width}:${height},setsar=1,fps=30,format=yuv420p,setpts=PTS-STARTPTS[v${index}]`);
        }
      } else if (framing) {
        const cropWidth = Math.floor(video.width * framing.width / 2) * 2, cropHeight = Math.floor(video.height * framing.height / 2) * 2;
        if (cropWidth < 64 || cropHeight < 64 || Math.abs((video.width * framing.width) / (video.height * framing.height) / (width / height) - 1) > .015 ||
            framing.points[framing.points.length - 1][0] > video.durationMs + 50) throw new SubtitleError("COMPOSITION_FRAMING_INVALID", "Record a frame matching your selected video, within the demo's duration and at least 64 pixels wide and high.");
        const x = demoFramingExpression(framing, 1, video.width), y = demoFramingExpression(framing, 2, video.height);
        filters.push(`[${index}:${video.videoIndex}]scale=${video.width}:${video.height},setsar=1,${videoClock},crop=w=${cropWidth}:h=${cropHeight}:x='${x}':y='${y}':exact=1,scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p${tailPad}[v${index}]`);
      } else {
        filters.push(`[${index}:${video.videoIndex}]scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,${video.videoDelayMs ? `${videoClock},format=yuv420p` : "fps=30,format=yuv420p,setpts=PTS-STARTPTS"}${tailPad}[v${index}]`);
      }
    }
    const selected = isImage || video.audioIndex === null ? null : { inputIndex: index, audioIndex: video.audioIndex };
    const original = selected === null ? "anullsrc=channel_layout=stereo:sample_rate=48000" : `[${selected.inputIndex}:${selected.audioIndex}]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo`;
    const audioDelay = selected && video.audioDelayMs ? `,asetpts=PTS-STARTPTS,adelay=delays=${Math.round(video.audioDelayMs * 48)}S:all=1` : "";
    filters.push(`${original}${audioDelay},apad,atrim=duration=${seconds},asetpts=PTS-STARTPTS[main${index}]`);
    const originalVolume = video.muteOriginalAudio
      ? 0
      : isOpening
      ? options.sourceOriginalVolume ?? options.originalVolume
      : isDemo
      ? options.demoOriginalVolume ?? options.originalVolume
      : options.originalVolume;
    filters.push(`[main${index}]${originalVolume === undefined ? "anull" : `volume=${originalVolume}`}[original${index}]`);
    if (isDemo && demoAudio) {
      // Added audio is DEMO-ONLY, never a replacement for original speech.
      // Repeat is explicit; uploaded recordings play once by default.
      const inputIndex = videos.length;
      filters.push(backgroundAudioFilter({ ...demoAudio, inputIndex }, video.durationMs, "background"));
      filters.push(`[original${index}][background]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=false:latency=true[a${index}]`);
    } else filters.push(`[original${index}]anull[a${index}]`);
  }
  if (options.audioOnly) {
    filters.push(videos.length === 1 ? "[a0]anull[combinedAudio]" : `${videos.map((_, idx) => `[a${idx}]`).join("")}concat=n=${videos.length}:v=0:a=1[combinedAudio]`);
  } else if (videos.length === 1) {
    filters.push("[v0]null[video];[a0]anull[combinedAudio]");
  } else {
    filters.push(`${videos.map((_, idx) => `[v${idx}][a${idx}]`).join("")}concat=n=${videos.length}:v=1:a=1[video][combinedAudio]`);
  }
  if (options.backgroundMusic) {
    const duration = videos.reduce((sum, video) => sum + video.durationMs, 0) / 1000;
    filters.push(backgroundAudioFilter(options.backgroundMusic, duration * 1000, "music"));
    filters.push("[combinedAudio][music]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95:level=false:latency=true[audio]");
  } else filters.push("[combinedAudio]anull[audio]");
  // Caption the final composed audio, after every optional mix, on exactly the
  // same timeline as the saved video. Preserve both output and ASR branches.
  if (options.subtitleAudio) {
    filters[filters.length - 1] = filters[filters.length - 1].replace(/\[audio\]$/, "[finalAudio]");
    filters.push("[finalAudio]asplit=2[audio][speech]");
  }
  return filters.join(";");
}

/**
 * Bounded composition primitive, not a registered/paid production job.
 * Produces a NEW local MP4. It does not transcribe, render captions, upload,
 * schedule, or change any source. The final worker must persist/own the output.
 */
export async function composeExploreVideo(options: {
  sourcePath: string;
  originalVolume?: number;
  /** Suppress previously added reference music on the opening while retaining demo speech. */
  sourceOriginalVolume?: number;
  demoOriginalVolume?: number;
  musicVolume?: number;
  demoPath?: string;
  demoFraming?: DemoFraming;
  sourceFraming?: DemoFraming;
  /** Demo-only background layer; preserves the demo's original soundtrack. */
  demoAudioPath?: string;
  /** Explicit user preference; never infer looping from an uploaded filename. */
  demoAudioPlayback?: ExploreBackgroundPlayback;
  demoAudioVolume?: number;
  /** Approved default/custom background; selected by the handler, never a client URL. */
  backgroundMusicPath?: string;
  /** Repeat only when the selected music is approved as suitable for looping. */
  backgroundMusicPlayback?: ExploreBackgroundPlayback;
  /** Whole video (default) or demo-only; demo-only starts at the demo segment. */
  backgroundMusicScope?: "whole" | "demo";
  /** Ordered multi-block timeline (videos + smart-fit image cards). */
  timelineBlocks?: ExploreVideoTimelineInput[];
  /** Floating screenshot pop-ups and full-screen cutaways (composited under captions). */
  imageOverlays?: ExploreImageOverlayInput[];
  workDir: string;
  tools: CompositionTools;
  subtitleScope?: { language: unknown };
  /** Decode/mix audio only for caption review. No video frames are encoded. */
  audioOnly?: boolean;
  /** Internal modern export: ASS/fonts live in the sibling subtitles directory. */
  burnSubtitles?: boolean;
  /** Internal attribution survives independent clip preparation and assembly. */
  emojiArtworkAttribution?: boolean;
  signal?: AbortSignal;
}, formatEdit?: { editing: ExploreFormatEdit; fontsDir: string }) {
  options.signal?.throwIfAborted();
  if ([options.originalVolume, options.sourceOriginalVolume, options.demoOriginalVolume, options.musicVolume, options.demoAudioVolume].some(value => value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1))) throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Choose an audio level between 0 and 100 percent.");
  const demoFraming = options.demoFraming === undefined ? undefined : parseDemoFraming(options.demoFraming);
  const sourceFraming = options.sourceFraming === undefined ? undefined : parseDemoFraming(options.sourceFraming);
  const hasTimelineBlocks = Boolean(options.timelineBlocks?.length);
  const hasImageOverlays = Boolean(options.imageOverlays?.length);
  if (sourceFraming && (options.demoPath || hasTimelineBlocks || hasImageOverlays)) throw new SubtitleError("COMPOSITION_FRAMING_INVALID", "Single-clip framing requires one video.");
  if (demoFraming && !options.demoPath) throw new SubtitleError("COMPOSITION_DEMO_REQUIRED", "Add a demo before recording its framing.");
  if (options.demoAudioPath && !options.demoPath) throw new SubtitleError("COMPOSITION_DEMO_REQUIRED", "Add a demo before adding demo audio.");
  if ((!options.demoAudioPath && options.demoAudioPlayback !== undefined) || (!options.backgroundMusicPath && options.backgroundMusicPlayback !== undefined)) {
    throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Select the background audio before choosing its playback mode.");
  }
  if (formatEdit && (options.demoPath || options.subtitleScope || hasTimelineBlocks || hasImageOverlays)) {
    throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Format editing requires one video without auto subtitles.");
  }
  if (options.timelineBlocks && (options.timelineBlocks.length < 1 || options.timelineBlocks.length > MAX_EXPLORE_TIMELINE_BLOCKS)) {
    throw new SubtitleError("COMPOSITION_INPUT_INVALID", `Choose between 1 and ${MAX_EXPLORE_TIMELINE_BLOCKS} video or image blocks.`);
  }
  if (options.imageOverlays && options.imageOverlays.length > MAX_EXPLORE_IMAGE_OVERLAYS) {
    throw new SubtitleError("COMPOSITION_INPUT_INVALID", `Add up to ${MAX_EXPLORE_IMAGE_OVERLAYS} image overlays.`);
  }

  const openingProbe = await probeVideo(options.sourcePath, options.tools, options.signal);
  const canvasWidth = openingProbe.width;
  const canvasHeight = openingProbe.height;
  const videos: VideoInput[] = [];
  const blockSourcePaths: string[] = [];
  const blockSnapshots: Array<{ kind: "video"; probe: VideoInput } | { kind: "image"; dims: { width: number; height: number } }> = [];

  if (options.timelineBlocks?.length) {
    let openingSeen = 0, demoSeen = 0;
    for (const block of options.timelineBlocks) {
      if (block.kind === "opening") {
        openingSeen++;
        videos.push({ ...openingProbe, role: "opening" });
        blockSourcePaths.push(options.sourcePath);
        blockSnapshots.push({ kind: "video", probe: openingProbe });
      } else if (block.kind === "demo") {
        if (!options.demoPath) throw new SubtitleError("COMPOSITION_DEMO_REQUIRED", "Add a demo video before placing a demo block in the timeline.");
        demoSeen++;
        const demoProbe = await probeVideo(options.demoPath, options.tools, options.signal);
        videos.push({ ...demoProbe, role: "demo" });
        blockSourcePaths.push(options.demoPath);
        blockSnapshots.push({ kind: "video", probe: demoProbe });
      } else if (block.kind === "video") {
        const extraProbe = await probeVideo(block.path, options.tools, options.signal);
        videos.push({ ...extraProbe, role: "video", ...(block.muteOriginalAudio ? { muteOriginalAudio: true } : {}) });
        blockSourcePaths.push(block.path);
        blockSnapshots.push({ kind: "video", probe: extraProbe });
      } else if (block.kind === "image") {
        if (!Number.isInteger(block.durationMs) || block.durationMs < 1000 || block.durationMs > 15_000) {
          throw new SubtitleError("COMPOSITION_DURATION_INVALID", "Choose an image block duration between 1 and 15 seconds.");
        }
        const dims = await probeImage(block.path, options.signal);
        videos.push({ width: canvasWidth, height: canvasHeight, durationMs: block.durationMs, videoIndex: 0, audioIndex: null, role: "image", imageMotion: block.motion ?? "none" });
        blockSourcePaths.push(block.path);
        blockSnapshots.push({ kind: "image", dims });
      }
    }
    if (openingSeen !== 1 || demoSeen > 1) {
      throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Keep exactly one opening clip and at most one primary demo clip in the timeline.");
    }
  } else {
    videos.push({ ...openingProbe, role: "opening" });
    blockSourcePaths.push(options.sourcePath);
    blockSnapshots.push({ kind: "video", probe: openingProbe });
    if (options.demoPath) {
      const demoProbe = await probeVideo(options.demoPath, options.tools, options.signal);
      videos.push({ ...demoProbe, role: "demo" });
      blockSourcePaths.push(options.demoPath);
      blockSnapshots.push({ kind: "video", probe: demoProbe });
    }
  }

  const demoAudio = options.demoAudioPath ? await probeAudio(options.demoAudioPath, options.tools, options.signal) : undefined;
  const backgroundMusic = options.backgroundMusicPath ? await probeAudio(options.backgroundMusicPath, options.tools, options.signal) : undefined;
  const overlayProbes = await Promise.all((options.imageOverlays ?? []).map(async overlay =>
    overlay.mediaKind === "video"
      ? { kind: "video" as const, probe: await probeVideo(overlay.path, options.tools, options.signal) }
      : { kind: "image" as const, dims: await probeImage(overlay.path, options.signal) },
  ));
  const measuredDurationMs = videos.reduce((sum, video) => sum + video.durationMs, 0);
  if (!Number.isFinite(measuredDurationMs) || measuredDurationMs <= 0 || measuredDurationMs > MAX_SEQUENCE_DURATION_MS) {
    throw new SubtitleError("COMPOSITION_DURATION_INVALID", "Keep the total combined video up to 240 seconds.");
  }
  const demoVideoIndex = videos.findIndex(video => video.role === "demo");
  const openingVideoIndex = videos.findIndex(video => video.role === "opening");
  const backgroundMusicScope = options.backgroundMusicScope === "demo" && videos.length > 1 ? "demo" : "whole";
  const backgroundMusicStartMs = backgroundMusicScope === "demo"
    ? (openingVideoIndex === 0 ? videos[0].durationMs : demoVideoIndex > 0 ? videos.slice(0, demoVideoIndex).reduce((sum, v) => sum + v.durationMs, 0) : 0)
    : 0;
  const backgroundMusicTargetMs = backgroundMusicScope === "demo"
    ? Math.max(100, measuredDurationMs - backgroundMusicStartMs)
    : measuredDurationMs;
  const editing = formatEdit ? parseExploreFormatEdit(formatEdit.editing) : null;
  if (editing && editing.trimEndMs > measuredDurationMs + 50) throw new SubtitleError("COMPOSITION_INPUT_INVALID", "The trim range extends beyond this video.");
  const targetDurationMs = editing ? editing.trimEndMs - editing.trimStartMs : measuredDurationMs;
  const demoAudioTiming = demoAudio && demoVideoIndex >= 0 ? planExploreBackgroundAudio(demoAudio.durationMs, videos[demoVideoIndex].durationMs, options.demoAudioPlayback) : null;
  const backgroundMusicTiming = backgroundMusic ? planExploreBackgroundAudio(backgroundMusic.durationMs, backgroundMusicTargetMs, options.backgroundMusicPlayback) : null;
  // Before creating outputs or any later paid transcription. This is the
  // complete sequence duration, not the length of the generated opening alone.
  if (options.subtitleScope) assertExploreSubtitleScope(options.subtitleScope.language, measuredDurationMs);
  if (options.audioOnly && (!options.subtitleScope || formatEdit)) throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Audio preparation requires an untrimmed subtitle sequence.");
  if (options.burnSubtitles && (!options.subtitleScope || options.audioOnly || formatEdit)) throw new SubtitleError("COMPOSITION_INPUT_INVALID", "Subtitle burning requires a prepared modern video sequence.");
  // Even a speech-only request validates the recorded video crop before it can
  // make a paid claim. Its later export must be renderable as selected.
  if (options.audioOnly) buildExploreCompositionFilter(videos, undefined, { demoFraming, sourceFraming, canvasWidth, canvasHeight });
  // Validate framing BEFORE any output or later paid transcription is created.
  let filter = buildExploreCompositionFilter(videos, demoAudio ? { ...demoAudio, playback: options.demoAudioPlayback, volume: options.demoAudioVolume } : undefined, {
    backgroundMusic: backgroundMusic ? { ...backgroundMusic, inputIndex: videos.length + (demoAudio ? 1 : 0), playback: options.backgroundMusicPlayback, volume: options.musicVolume, startMs: backgroundMusicStartMs, targetDurationMs: backgroundMusicTargetMs } : undefined,
    subtitleAudio: Boolean(options.subtitleScope) && !options.audioOnly && !options.burnSubtitles, audioOnly: options.audioOnly, demoFraming, sourceFraming, originalVolume: options.originalVolume, sourceOriginalVolume: options.sourceOriginalVolume, demoOriginalVolume: options.demoOriginalVolume, canvasWidth, canvasHeight,
  });
  options.signal?.throwIfAborted();
  const overlayPaths = (options.imageOverlays ?? []).map(overlay => overlay.path);
  const paths = [...blockSourcePaths, ...(options.demoAudioPath ? [options.demoAudioPath] : []), ...(options.backgroundMusicPath ? [options.backgroundMusicPath] : []), ...overlayPaths];
  const sourceHashes = await Promise.all(paths.map(hashFile));
  const workDir = resolve(options.workDir);
  await mkdir(workDir, { recursive: false });
  for (const [index, path] of paths.entries()) {
    options.signal?.throwIfAborted();
    await copyFile(path, join(workDir, `input-${index}`), constants.COPYFILE_EXCL);
    if (await hashFile(join(workDir, `input-${index}`)) !== sourceHashes[index]) throw new SubtitleError("COMPOSITION_SOURCE_CHANGED", "A source changed while preparing the composition. No output was published.");
  }
  // Probe snapshots too: callers must not replace a selected source while it
  // is copied and accidentally render a different video under the old limits.
  for (const [index, snap] of blockSnapshots.entries()) {
    if (snap.kind === "video") {
      const snapshot = await probeVideo(join(workDir, `input-${index}`), options.tools, options.signal);
      if (JSON.stringify(snapshot) !== JSON.stringify(snap.probe)) throw new SubtitleError("COMPOSITION_SOURCE_CHANGED", "The source changed while preparing the composition. No output was published.");
    } else {
      const snapshot = await probeImage(join(workDir, `input-${index}`), options.signal);
      if (JSON.stringify(snapshot) !== JSON.stringify(snap.dims)) throw new SubtitleError("COMPOSITION_SOURCE_CHANGED", "An image block changed while preparing the composition. No output was published.");
    }
  }
  let audioIndex = videos.length;
  for (const input of [demoAudio, backgroundMusic]) {
    if (!input) continue;
    if (JSON.stringify(await probeAudio(join(workDir, `input-${audioIndex++}`), options.tools, options.signal)) !== JSON.stringify(input)) {
      throw new SubtitleError("COMPOSITION_SOURCE_CHANGED", "An audio source changed while preparing the composition. No output was published.");
    }
  }
  const firstOverlaySourceIndex = audioIndex;
  for (const [idx, probed] of overlayProbes.entries()) {
    if (probed.kind === "video") {
      const snapshot = await probeVideo(join(workDir, `input-${firstOverlaySourceIndex + idx}`), options.tools, options.signal);
      if (JSON.stringify(snapshot) !== JSON.stringify(probed.probe)) {
        throw new SubtitleError("COMPOSITION_SOURCE_CHANGED", "A video pop-up overlay changed while preparing the composition. No output was published.");
      }
    } else {
      const snapshot = await probeImage(join(workDir, `input-${firstOverlaySourceIndex + idx}`), options.signal);
      if (JSON.stringify(snapshot) !== JSON.stringify(probed.dims)) {
        throw new SubtitleError("COMPOSITION_SOURCE_CHANGED", "An image overlay changed while preparing the composition. No output was published.");
      }
    }
  }

  // Render smart-fit canvases for image blocks, anti-aliased cards for image overlays,
  // and synced video pop-up specs (with optional rounded-corner alpha masks).
  const preparedImageBlockFiles = new Map<number, string>();
  type PreparedOverlay =
    | { kind: "image"; file: string; left: number; top: number; startSec: string; endSec: string }
    | {
        kind: "video";
        file: string;
        maskFile?: string;
        left: number;
        top: number;
        startSec: string;
        endSec: string;
        windowSec: string;
        placement: ExploreImageOverlayPlacement;
        cardW: number;
        cardH: number;
        srcWidth: number;
        srcHeight: number;
      };
  const preparedOverlays: PreparedOverlay[] = [];
  if (!options.audioOnly) {
    for (const [index, video] of videos.entries()) {
      if (video.role !== "image") continue;
      const outName = `block-image-${index}.png`;
      await renderSmartFitImageCanvas(join(workDir, `input-${index}`), join(workDir, outName), canvasWidth, canvasHeight);
      preparedImageBlockFiles.set(index, outName);
    }
    for (const [idx, overlay] of (options.imageOverlays ?? []).entries()) {
      const effectiveStartMs = Math.max(0, overlay.startMs);
      const effectiveEndMs = Math.min(measuredDurationMs, overlay.endMs);
      if (effectiveEndMs <= effectiveStartMs) continue;
      const probed = overlayProbes[idx];
      if (probed?.kind === "video") {
        const srcW = probed.probe.width;
        const srcH = probed.probe.height;
        const windowSec = Math.max(0.1, (effectiveEndMs - effectiveStartMs) / 1000).toFixed(3);
        const startSec = (effectiveStartMs / 1000).toFixed(3);
        const endSec = (effectiveEndMs / 1000).toFixed(3);
        if (overlay.placement === "fullscreen_cutaway") {
          preparedOverlays.push({
            kind: "video",
            file: `input-${firstOverlaySourceIndex + idx}`,
            left: 0,
            top: 0,
            startSec,
            endSec,
            windowSec,
            placement: "fullscreen_cutaway",
            cardW: canvasWidth,
            cardH: canvasHeight,
            srcWidth: srcW,
            srcHeight: srcH,
          });
        } else {
          const cardMaxW = Math.max(64, Math.min(canvasWidth - 16, Math.round((canvasWidth * overlay.widthFraction) / 2) * 2));
          const cardMaxH = Math.max(64, Math.round(canvasHeight * 0.56));
          const scale = Math.min(cardMaxW / Math.max(1, srcW), cardMaxH / Math.max(1, srcH));
          const cardW = Math.max(32, Math.floor((srcW * scale) / 2) * 2);
          const cardH = Math.max(32, Math.floor((srcH * scale) / 2) * 2);
          let maskFile: string | undefined;
          if (overlay.roundedCorners !== false) {
            const radius = Math.max(6, Math.min(Math.floor(Math.min(cardW, cardH) / 2), Math.round(Math.min(cardW, cardH) * 0.055)));
            const maskName = `overlay-mask-${idx}.png`;
            const maskSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cardW}" height="${cardH}"><rect x="0" y="0" width="${cardW}" height="${cardH}" rx="${radius}" ry="${radius}" fill="#ffffff"/></svg>`);
            await sharp(maskSvg).ensureAlpha().png().toFile(join(workDir, maskName));
            maskFile = maskName;
          }
          const pos = resolveImageOverlayBox(overlay, canvasWidth, canvasHeight, cardW, cardH);
          preparedOverlays.push({
            kind: "video",
            file: `input-${firstOverlaySourceIndex + idx}`,
            ...(maskFile ? { maskFile } : {}),
            left: pos.left,
            top: pos.top,
            startSec,
            endSec,
            windowSec,
            placement: overlay.placement,
            cardW,
            cardH,
            srcWidth: srcW,
            srcHeight: srcH,
          });
        }
      } else {
        const outName = `overlay-${idx}.png`;
        const pos = await renderPreparedImageOverlay(overlay, join(workDir, `input-${firstOverlaySourceIndex + idx}`), join(workDir, outName), canvasWidth, canvasHeight);
        preparedOverlays.push({
          kind: "image",
          file: outName,
          left: pos.left,
          top: pos.top,
          startSec: (effectiveStartMs / 1000).toFixed(3),
          endSec: (effectiveEndMs / 1000).toFixed(3),
        });
      }
    }
  }

  const baseInputCount = videos.length + (demoAudio ? 1 : 0) + (backgroundMusic ? 1 : 0);
  let nextOverlayInputIdx = baseInputCount;
  if (preparedOverlays.length > 0) {
    filter = filter.replaceAll("[video]", "[ov0]");
    for (const [idx, ov] of preparedOverlays.entries()) {
      const outLabel = idx === preparedOverlays.length - 1 ? "video" : `ov${idx + 1}`;
      if (ov.kind === "image") {
        const overlayInputIdx = nextOverlayInputIdx++;
        filter += `;[ov${idx}][${overlayInputIdx}:v]overlay=x=${ov.left}:y=${ov.top}:enable='between(t,${ov.startSec},${ov.endSec})':eof_action=repeat:shortest=0[${outLabel}]`;
      } else if (ov.placement === "fullscreen_cutaway") {
        const vidInputIdx = nextOverlayInputIdx++;
        const srcAspect = ov.srcWidth / Math.max(1, ov.srcHeight);
        const canvasAspect = canvasWidth / Math.max(1, canvasHeight);
        if (Math.abs(srcAspect / canvasAspect - 1) <= 0.08) {
          filter += `;[${vidInputIdx}:v]fps=30,scale=${canvasWidth}:${canvasHeight}:force_original_aspect_ratio=increase,crop=${canvasWidth}:${canvasHeight},setsar=1,trim=duration=${ov.windowSec},setpts=PTS-STARTPTS+${ov.startSec}/TB[ovv${idx}]`;
        } else {
          const innerW = Math.max(32, Math.floor((canvasWidth * 0.92) / 2) * 2);
          const innerH = Math.max(32, Math.floor((canvasHeight * 0.84) / 2) * 2);
          const blurR = Math.max(2, Math.min(16, Math.floor(Math.min(canvasWidth, canvasHeight) / 16)));
          filter += `;[${vidInputIdx}:v]fps=30,trim=duration=${ov.windowSec},setpts=PTS-STARTPTS,split=2[ovv${idx}_bg0][ovv${idx}_fg0]`;
          filter += `;[ovv${idx}_bg0]scale=${canvasWidth}:${canvasHeight}:force_original_aspect_ratio=increase,crop=${canvasWidth}:${canvasHeight},boxblur=${blurR}:1,eq=brightness=-0.22:saturation=0.9,setsar=1[ovv${idx}_bg]`;
          filter += `;[ovv${idx}_fg0]scale=${innerW}:${innerH}:force_original_aspect_ratio=decrease,setsar=1[ovv${idx}_fg]`;
          filter += `;[ovv${idx}_bg][ovv${idx}_fg]overlay=(W-w)/2:(H-h)/2,setpts=PTS-STARTPTS+${ov.startSec}/TB[ovv${idx}]`;
        }
        filter += `;[ov${idx}][ovv${idx}]overlay=x=0:y=0:enable='between(t,${ov.startSec},${ov.endSec})':eof_action=pass:shortest=0[${outLabel}]`;
      } else {
        const vidInputIdx = nextOverlayInputIdx++;
        const maskInputIdx = ov.maskFile ? nextOverlayInputIdx++ : null;
        if (maskInputIdx !== null) {
          filter += `;[${vidInputIdx}:v]fps=30,scale=${ov.cardW}:${ov.cardH}:force_original_aspect_ratio=decrease,pad=${ov.cardW}:${ov.cardH}:(ow-iw)/2:(oh-ih)/2,setsar=1,trim=duration=${ov.windowSec},setpts=PTS-STARTPTS,format=rgba[ovv${idx}_raw]`;
          filter += `;[${maskInputIdx}:v]format=rgba,alphaextract[ovv${idx}_a]`;
          filter += `;[ovv${idx}_raw][ovv${idx}_a]alphamerge,setpts=PTS-STARTPTS+${ov.startSec}/TB[ovv${idx}]`;
        } else {
          filter += `;[${vidInputIdx}:v]fps=30,scale=${ov.cardW}:${ov.cardH}:force_original_aspect_ratio=decrease,pad=${ov.cardW}:${ov.cardH}:(ow-iw)/2:(oh-ih)/2,setsar=1,trim=duration=${ov.windowSec},setpts=PTS-STARTPTS+${ov.startSec}/TB[ovv${idx}]`;
        }
        filter += `;[ov${idx}][ovv${idx}]overlay=x=${ov.left}:y=${ov.top}:enable='between(t,${ov.startSec},${ov.endSec})':eof_action=pass:shortest=0[${outLabel}]`;
      }
    }
  }

  const formatFilter = editing && formatEdit ? await prepareExploreFormatEditFilter({
    width: canvasWidth, height: canvasHeight, durationMs: measuredDurationMs, editing, workDir,
    tools: { ...options.tools, fontsDir: formatEdit.fontsDir }, sourceVideo: "formatSourceVideo", sourceAudio: "formatSourceAudio", firstImageInputIndex: nextOverlayInputIdx,
  }) : null;
  if (formatFilter) filter = `${filter.replaceAll("[video]", "[formatSourceVideo]").replaceAll("[audio]", "[formatSourceAudio]")};${formatFilter.filter}`;
  if (options.burnSubtitles) filter = `${filter.replaceAll("[video]", "[captionSource]")};[captionSource]ass=../subtitles/captions.ass:fontsdir=../subtitles/fonts[video]`;
  const args = ["-nostdin", "-hide_banner", "-loglevel", "error", "-n"];
  for (const [index, video] of videos.entries()) {
    const preparedImg = preparedImageBlockFiles.get(index);
    if (preparedImg) {
      const motion = video.imageMotion ?? "none";
      if (motion === "none") {
        args.push("-loop", "1", "-framerate", "30", "-t", String(video.durationMs / 1000), "-protocol_whitelist", "file,pipe", "-i", preparedImg);
      } else {
        args.push("-protocol_whitelist", "file,pipe", "-i", preparedImg);
      }
    } else {
      args.push("-protocol_whitelist", "file,pipe", "-i", `input-${index}`);
    }
  }
  for (let idx = videos.length; idx < baseInputCount; idx++) {
    args.push("-protocol_whitelist", "file,pipe", "-i", `input-${idx}`);
  }
  for (const ov of preparedOverlays) {
    if (ov.kind === "image") {
      args.push("-protocol_whitelist", "file,pipe", "-i", ov.file);
    } else {
      args.push("-stream_loop", "-1", "-protocol_whitelist", "file,pipe", "-i", ov.file);
      if (ov.maskFile) {
        args.push("-loop", "1", "-framerate", "30", "-t", ov.windowSec, "-protocol_whitelist", "file,pipe", "-i", ov.maskFile);
      }
    }
  }
  for (const file of formatFilter?.captionImages ?? []) args.push("-loop", "1", "-framerate", "30", "-i", file);
  if (demoFraming || sourceFraming || formatFilter || hasTimelineBlocks || preparedOverlays.length > 0) {
    // A bounded recording or multi-block graph may exceed Windows' command-line
    // length. The graph is generated from validated numbers in this owned directory.
    await writeFile(join(workDir, "composition.filter"), filter, { flag: "wx" });
    args.push("-filter_complex_script", "composition.filter");
  } else args.push("-filter_complex", filter);
  if (options.audioOnly) args.push("-map", "[audio]", "-vn", "-t", String(measuredDurationMs / 1000), "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "speech.wav");
  else args.push("-map", formatFilter ? "[v]" : "[video]", "-map", formatFilter ? "[a]" : "[audio]", "-t", String(targetDurationMs / 1000),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", options.burnSubtitles ? "20" : "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "48000", "-ac", "2", "-movflags", "+faststart",
    ...(options.emojiArtworkAttribution || editing && formatTextOverlays(editing).some(text => formatInlineRuns(text.value).some(run => run.artwork)) ? ["-metadata", `comment=${EXPLORE_EMOJI_ATTRIBUTION}`] : []), "composed.mp4");
  if (options.subtitleScope && !options.audioOnly && !options.burnSubtitles) args.push("-map", "[speech]", "-vn", "-t", String(measuredDurationMs / 1000), "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "speech.wav");
  const rendered = await runMediaCommand(options.tools.ffmpeg, args, { cwd: workDir, signal: options.signal, timeoutMs: 240_000 });
  if (options.burnSubtitles && /Glyph.*not found|failed to find.*glyph|fontselect: failed/iu.test(rendered.stderr)) throw new SubtitleError("FONT_UNAVAILABLE", "The selected fonts cannot render this transcript language.");
  const segments = videos.map((video, index) => ({
    kind: (video.role ?? (index === 0 ? "opening" : "demo")) as "opening" | "demo" | "video" | "image",
    durationMs: video.durationMs,
    hasOriginalAudio: video.role === "image" ? false : video.audioIndex !== null && !video.muteOriginalAudio,
  }));
  if (options.audioOnly) return { outputPath: join(workDir, "speech.wav"), subtitleAudioPath: join(workDir, "speech.wav"), durationMs: measuredDurationMs, measuredDurationMs,
    width: canvasWidth, height: canvasHeight, sourceHashes, segments,
    hasDemoBackgroundAudio: Boolean(demoAudio), hasBackgroundMusic: Boolean(backgroundMusic), demoAudioTiming, backgroundMusicTiming };
  const outputPath = join(workDir, "composed.mp4");
  // The final sequence can combine multiple blocks. Reuse the bounded probe
  // directly instead of the single-input duration validator.
  const { streams, format } = await probeLocal(outputPath, options.tools, options.signal);
  const video = streams.find((stream) => stream.codec_type === "video"), audio = streams.find((stream) => stream.codec_type === "audio");
  const outputDurationMs = Number(video?.duration ?? format.duration) * 1000;
  const durationToleranceMs = hasTimelineBlocks ? 250 : 150;
  if (!video || !audio || video.width !== canvasWidth || video.height !== canvasHeight || audio.codec_name !== "aac" ||
      !Number.isFinite(outputDurationMs) || Math.abs(outputDurationMs - targetDurationMs) > durationToleranceMs) {
    throw new SubtitleError("COMPOSITION_OUTPUT_INVALID", "The composition did not preserve its expected dimensions, duration and soundtrack. No output was published.");
  }
  if (options.subtitleScope) assertExploreSubtitleScope(options.subtitleScope.language, outputDurationMs);
  options.signal?.throwIfAborted();
  return { outputPath, durationMs: outputDurationMs, measuredDurationMs, width: canvasWidth, height: canvasHeight,
    sourceHashes, segments,
    hasDemoBackgroundAudio: Boolean(demoAudio), hasBackgroundMusic: Boolean(backgroundMusic),
    demoAudioTiming, backgroundMusicTiming,
    subtitleAudioPath: options.subtitleScope && !options.burnSubtitles ? join(workDir, "speech.wav") : null };
}
