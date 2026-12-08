import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { downloadVideoToBuffer } from "./download-video.js";
import {
  ProviderOperationPollingError,
  ProviderOperationTerminalError,
  ProviderOutputCollectionError,
  ProviderRequestNotSubmittedError,
} from "./generation-provider.js";
import { isProviderBalanceFailure } from "./provider-balance.js";
import { getRequiredProviderEnv } from "./provider-env.js";
import { readMp4DurationSeconds } from "./video-reference-input.js";

const execFileAsync = promisify(execFile);

const API_ROOT = "https://api.reapi.ai/v1";
const OUTPUT_HOSTS = new Set(["cdn.reapi.ai", "file.deepytb.com", "reapiflexible.b-cdn.net"]);

export const REAPI_MOTION_CONTROL_MODEL = "kling-v2-6-motion-control";
export const REAPI_MOTION_CONTROL_SCENE_FRAME_MODEL = "nano-banana-2.1";
export const MOTION_CONTROL_MIN_DRIVING_SECONDS = 3;
export const MOTION_CONTROL_PAD_TARGET_SECONDS = 3.1;
export const MOTION_CONTROL_MAX_SOURCE_SECONDS = 30;
export const MOTION_CONTROL_MIN_SOURCE_SECONDS = 0.5;
const MAX_SCENE_IMAGE_BYTES = 30 * 1024 * 1024;
const DEFAULT_GENERIC_NOTE =
  "Natural handheld UGC reaction matching the source video's motion, expressions, gaze, and pacing.";

export type ReapiMotionControlSceneFrameRequest = {
  model: typeof REAPI_MOTION_CONTROL_SCENE_FRAME_MODEL;
  prompt: string;
  aspect_ratio: "9:16" | "16:9";
  resolution: "2k";
  image_urls: string[];
};

export type ReapiMotionControlVideoRequest = {
  model: typeof REAPI_MOTION_CONTROL_MODEL;
  prompt: string;
  image_url: string;
  video_url: string;
  character_orientation: "video";
  mode: "std";
  keep_original_sound: "yes" | "no";
};

type ReapiOperationCallbacks = {
  providerOperationId?: string;
  providerOutputUrl?: string;
  onOperationCreated: (id: string) => Promise<void>;
  onOperationSucceeded: (
    id: string,
    url?: string,
    usage?: { costUsd?: number; generationId?: string },
  ) => Promise<void>;
};

type ReapiMotionControlOptions = {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  pollIntervalMs?: number;
  timeoutMs?: number;
};

function sanitizeUserInstructions(userInstructions?: string | null): string {
  const trimmed = (userInstructions ?? "").trim();
  if (!trimmed || trimmed === DEFAULT_GENERIC_NOTE) return "";
  return trimmed.slice(0, 1200);
}

export function buildReapiMotionControlSceneFramePrompt(params: {
  personImageCount: number;
  userInstructions?: string | null;
}): string {
  const supportingNote =
    params.personImageCount > 1
      ? ` Image 3${params.personImageCount > 2 ? ` through Image ${params.personImageCount + 1}` : ""} show additional angles of that exact same person from Image 2; use them only to strengthen facial likeness.`
      : "";
  const customNote = sanitizeUserInstructions(params.userInstructions);
  const parts = [
    `Edit Image 1 by replacing ONLY the person's identity with the person from Image 2.${supportingNote}`,
    "IDENTITY: Use the exact face, eye shape, eyebrows, nose, lips, natural skin texture, and hair color/texture of the person in Image 2, relit naturally into Image 1's room lighting. Never blend the original performer's face. Unify skin tone naturally across face, ears, neck, shoulders, and hands.",
    "EXACT SCENE, POSE & PROPS LOCK (from Image 1): Keep the exact body posture, head angle, eye gaze, facial expression, clothing, hand positions, every held or worn prop (glasses, mug, phone, laptop, headphones, pillow, etc.), handheld camera angle, framing, and background room/objects from Image 1.",
    "CLEANUP: Completely remove all creator-added text overlays, captions, subtitles, emojis, stickers, logos, and watermarks, reconstructing clean background, hair, or fabric behind them. Preserve only natural physical text printed on real-world objects.",
    "Photorealistic candid smartphone photograph, real skin pores, zero plastic AI sheen.",
  ];
  if (customNote) {
    parts.push(`USER ADJUSTMENT: ${customNote}`);
  }
  return parts.join(" ");
}

export function buildReapiTalkingHeadSceneFramePrompt(params: {
  personImageCount: number;
}): string {
  const supportingNote =
    params.personImageCount > 1
      ? ` Image 3${params.personImageCount > 2 ? ` through Image ${params.personImageCount + 1}` : ""} show additional angles of that exact same person from Image 2; use them only to strengthen facial likeness.`
      : "";
  return [
    `Edit Image 1 by replacing the person in Image 1 with the exact person from Image 2.${supportingNote}`,
    "IDENTITY & NATURAL FIT: Copy the exact face, facial bone structure, eye shape, iris color, eyebrows, nose, lips, natural skin tone, real skin texture, and natural hair color, length, and texture of the person in Image 2 — relit completely into Image 1's physical lighting and shadows. Never blend the original creator's face. Unify skin tone naturally across face, ears, neck, shoulders, and hands. Keep Image 1's casual everyday clothing style and color palette, naturally tailored to fit Image 2's person (if Image 2 is a different gender than Image 1, adapt neckline, shoulders, grooming, and hair naturally to Image 2's person).",
    "SCENE, CAMERA & POSE LOCK (from Image 1): Preserve 100% of Image 1's background room/car/desk environment, handheld smartphone camera angle, crop, framing, lighting, shadows, and clean everyday props. Keep a clear, unobstructed face with natural ready-to-talk expression looking near the lens (never keep a motion-blurred finger or hand blocking the mouth).",
    "TOTAL TEXT, STICKER & LOGO CLEANUP: Completely remove EVERY creator-added text overlay, caption, subtitle, emoji, floating app icon, sticker, graphic box, and watermark — AND completely remove all brand logos, lettering, and readable text printed on clothing, cups, mugs, packets, or props — seamlessly reconstructing clean natural skin, hair, plain fabric, clean ceramic/plastic prop surfaces, walls, and background behind them in Image 1's exact lighting.",
    "Photorealistic candid smartphone photograph, real skin pores, natural lens grain, zero plastic AI sheen.",
  ].join(" ");
}

export function buildReapiTalkingHeadSceneFrameRequest(params: {
  sourceFrameUrl: string;
  referenceImageUrls: string[];
  aspectRatio: "9:16" | "16:9";
}): ReapiMotionControlSceneFrameRequest {
  if (!isHttpsUrl(params.sourceFrameUrl)) {
    throw new ProviderRequestNotSubmittedError("Talking Head automatic scene frame requires a valid HTTPS source frame URL.");
  }
  if (!["9:16", "16:9"].includes(params.aspectRatio)) {
    throw new ProviderRequestNotSubmittedError("Choose a 9:16 or 16:9 aspect ratio for Talking Head.");
  }
  const photos = params.referenceImageUrls;
  if (!photos.length || photos.length > 5 || photos.some((url) => !isHttpsUrl(url))) {
    throw new ProviderRequestNotSubmittedError("Choose 1 to 5 HTTPS influencer photos for Talking Head.");
  }
  const imageUrls = [params.sourceFrameUrl, ...photos];
  if (new Set(imageUrls).size !== imageUrls.length) {
    throw new ProviderRequestNotSubmittedError("Influencer reference photos must be distinct HTTPS URLs.");
  }
  return {
    model: REAPI_MOTION_CONTROL_SCENE_FRAME_MODEL,
    prompt: buildReapiTalkingHeadSceneFramePrompt({
      personImageCount: photos.length,
    }),
    aspect_ratio: params.aspectRatio,
    resolution: "2k",
    image_urls: imageUrls,
  };
}

export function buildReapiWallTextSceneFramePrompt(params: {
  personImageCount: number;
}): string {
  const supportingNote =
    params.personImageCount > 1
      ? ` Image 3${params.personImageCount > 2 ? ` through Image ${params.personImageCount + 1}` : ""} show additional angles of that exact same person from Image 2; use them only to strengthen facial likeness.`
      : "";
  return [
    `Edit Image 1 by replacing ONLY the person in Image 1 with the exact person from Image 2.${supportingNote}`,
    "IDENTITY & NATURAL FIT: Copy the exact face, facial bone structure, eye shape, iris color, eyebrows, nose, lips, natural skin tone, real skin texture, and natural hair color, length, and texture of the person in Image 2 — relit completely into Image 1's physical lighting and shadows. Never blend the original creator's face. Unify skin tone naturally across face, ears, neck, shoulders, and hands. Keep Image 1's casual everyday clothing style and color palette naturally tailored to fit Image 2's person (if Image 2 is a different gender than Image 1, adapt neckline, shoulders, grooming, and hair naturally to Image 2's person).",
    "EXACT OPENING SCENE, POSE & CAMERA LOCK (from Image 1): Preserve 100% of Image 1's opening body posture, head angle, eye gaze, facial expression, hand positions, every everyday prop, handheld smartphone camera angle, crop, framing, lighting, shadows, and room/car/outdoor background environment.",
    "TOTAL TEXT, STICKER & LOGO CLEANUP: Completely remove EVERY creator-added wall-of-text paragraph, caption, subtitle, emoji, sticker, graphic box, UI chrome, and watermark — AND completely remove all brand logos, lettering, and readable printed text on clothing, cups, bottles, packets, screens, or props — seamlessly reconstructing clean natural skin, hair, plain fabric, plain prop surfaces, walls, and background behind them in Image 1's exact lighting so the entire frame is completely text-free and ready for fresh overlay text.",
    "Photorealistic candid smartphone photograph, real skin pores, natural lens grain, zero plastic AI sheen.",
  ].join(" ");
}

export function buildReapiWallTextSceneFrameRequest(params: {
  sourceFrameUrl: string;
  referenceImageUrls: string[];
  aspectRatio: "9:16" | "16:9";
}): ReapiMotionControlSceneFrameRequest {
  if (!isHttpsUrl(params.sourceFrameUrl)) {
    throw new ProviderRequestNotSubmittedError("Text on screen automatic scene frame requires a valid HTTPS source frame URL.");
  }
  if (!["9:16", "16:9"].includes(params.aspectRatio)) {
    throw new ProviderRequestNotSubmittedError("Choose a 9:16 or 16:9 aspect ratio for Text on screen.");
  }
  const photos = params.referenceImageUrls;
  if (!photos.length || photos.length > 5 || photos.some((url) => !isHttpsUrl(url))) {
    throw new ProviderRequestNotSubmittedError("Choose 1 to 5 HTTPS influencer photos for Text on screen.");
  }
  const imageUrls = [params.sourceFrameUrl, ...photos];
  if (new Set(imageUrls).size !== imageUrls.length) {
    throw new ProviderRequestNotSubmittedError("Influencer reference photos must be distinct HTTPS URLs.");
  }
  return {
    model: REAPI_MOTION_CONTROL_SCENE_FRAME_MODEL,
    prompt: buildReapiWallTextSceneFramePrompt({
      personImageCount: photos.length,
    }),
    aspect_ratio: params.aspectRatio,
    resolution: "2k",
    image_urls: imageUrls,
  };
}

export function buildReapiMotionControlVideoPrompt(userInstructions?: string | null): string {
  const customNote = sanitizeUserInstructions(userInstructions);
  const base =
    "Keep the exact person, face, hair, clothing, props, lighting, and room background from the reference image. Follow the exact motion, facial expressions, eye gaze, head and body movement, hand gestures, and pacing from the reference video smoothly and realistically. Zero overlaid text, captions, emojis, or watermarks.";
  if (!customNote) return base;
  return `${base} ${customNote}`.slice(0, 2_500);
}

export function buildReapiMotionControlSceneFrameRequest(params: {
  sourceFrameUrl: string;
  referenceImageUrls: string[];
  aspectRatio: "9:16" | "16:9";
  userInstructions?: string | null;
}): ReapiMotionControlSceneFrameRequest {
  if (!isHttpsUrl(params.sourceFrameUrl)) {
    throw new ProviderRequestNotSubmittedError("Motion control requires a valid HTTPS source frame URL.");
  }
  if (!["9:16", "16:9"].includes(params.aspectRatio)) {
    throw new ProviderRequestNotSubmittedError("Choose a 9:16 or 16:9 aspect ratio for Kling Motion Control.");
  }
  const photos = params.referenceImageUrls;
  if (!photos.length || photos.length > 5 || photos.some((url) => !isHttpsUrl(url))) {
    throw new ProviderRequestNotSubmittedError("Choose 1 to 5 HTTPS influencer photos for Kling Motion Control.");
  }
  const imageUrls = [params.sourceFrameUrl, ...photos];
  if (new Set(imageUrls).size !== imageUrls.length) {
    throw new ProviderRequestNotSubmittedError("Influencer reference photos must be distinct HTTPS URLs.");
  }
  return {
    model: REAPI_MOTION_CONTROL_SCENE_FRAME_MODEL,
    prompt: buildReapiMotionControlSceneFramePrompt({
      personImageCount: photos.length,
      userInstructions: params.userInstructions,
    }),
    aspect_ratio: params.aspectRatio,
    resolution: "2k",
    image_urls: imageUrls,
  };
}

export function buildReapiMotionControlVideoRequest(params: {
  sceneFrameUrl: string;
  drivingVideoUrl: string;
  generateAudio?: boolean;
  userInstructions?: string | null;
}): ReapiMotionControlVideoRequest {
  if (!isHttpsUrl(params.sceneFrameUrl)) {
    throw new ProviderRequestNotSubmittedError("Motion control requires a valid HTTPS scene frame URL.");
  }
  if (!isHttpsUrl(params.drivingVideoUrl)) {
    throw new ProviderRequestNotSubmittedError("Motion control requires a valid HTTPS source video URL.");
  }
  return {
    model: REAPI_MOTION_CONTROL_MODEL,
    prompt: buildReapiMotionControlVideoPrompt(params.userInstructions),
    image_url: params.sceneFrameUrl,
    video_url: params.drivingVideoUrl,
    character_orientation: "video",
    mode: "std",
    keep_original_sound: params.generateAudio ? "yes" : "no",
  };
}

export async function extractMotionControlSceneFrame(
  videoBuffer: Buffer,
  sceneTimeSeconds = 0,
  sourceDurationSeconds?: number,
): Promise<Buffer> {
  const duration =
    typeof sourceDurationSeconds === "number" && Number.isFinite(sourceDurationSeconds) && sourceDurationSeconds > 0
      ? sourceDurationSeconds
      : readMp4DurationSeconds(videoBuffer);
  const maxSeek = Math.max(0, duration - 0.1);
  const safeTime =
    Number.isFinite(sceneTimeSeconds) && sceneTimeSeconds > 0
      ? Math.min(sceneTimeSeconds, maxSeek)
      : 0;
  const dir = await mkdtemp(join(tmpdir(), "ugc-mc-frame-"));
  try {
    const source = join(dir, "source.mp4");
    const output = join(dir, "scene.png");
    await writeFile(source, videoBuffer);
    const args = [
      "-nostdin",
      "-v",
      "error",
      "-protocol_whitelist",
      "file,pipe",
      ...(safeTime > 0 ? ["-ss", safeTime.toFixed(3)] : []),
      "-i",
      source,
      "-frames:v",
      "1",
      "-f",
      "image2",
      "-c:v",
      "png",
      output,
    ];
    await execFileAsync(process.env.FFMPEG_PATH || "ffmpeg", args, {
      timeout: 60_000,
      windowsHide: true,
    });
    const png = await readFile(output);
    if (
      png.length < 33 ||
      !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ) {
      throw new Error("Could not extract a valid PNG scene frame from the source video.");
    }
    return png;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function padShortMotionControlVideo(
  videoBuffer: Buffer,
  sourceDurationSeconds: number,
  targetSeconds = MOTION_CONTROL_PAD_TARGET_SECONDS,
  keepAudio = false,
): Promise<Buffer> {
  if (!Number.isFinite(sourceDurationSeconds) || sourceDurationSeconds <= 0) {
    throw new ProviderRequestNotSubmittedError("Could not read the source video duration for motion control.");
  }
  const clampedTarget = Math.max(MOTION_CONTROL_MIN_DRIVING_SECONDS + 0.05, targetSeconds);
  // Clone the last video frame for at least clampedTarget seconds; -t clamps both
  // video and audio to exact clampedTarget even when the source video stream is
  // shorter than its container/audio duration (e.g. 2.17s video + 2.73s audio).
  const padDuration = clampedTarget;
  const dir = await mkdtemp(join(tmpdir(), "ugc-mc-pad-"));
  try {
    const source = join(dir, "source.mp4");
    const output = join(dir, "padded.mp4");
    await writeFile(source, videoBuffer);
    await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        source,
        "-map",
        "0:v:0",
        ...(keepAudio ? ["-map", "0:a?"] : []),
        "-vf",
        `tpad=stop_mode=clone:stop_duration=${padDuration.toFixed(3)}`,
        "-t",
        clampedTarget.toFixed(3),
        ...(keepAudio ? ["-af", "apad", "-c:a", "aac", "-b:a", "128k"] : ["-an"]),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "18",
        "-movflags",
        "+faststart",
        output,
      ],
      { timeout: 120_000, windowsHide: true },
    );
    const padded = await readFile(output);
    const paddedDuration = readMp4DurationSeconds(padded);
    if (paddedDuration < MOTION_CONTROL_MIN_DRIVING_SECONDS) {
      throw new Error("Padded driving video did not reach the 3-second minimum.");
    }
    try {
      const { stdout } = await execFileAsync(
        process.env.FFPROBE_PATH || "ffprobe",
        [
          "-v",
          "error",
          "-select_streams",
          "v:0",
          "-show_entries",
          "stream=duration",
          "-of",
          "default=noprint_wrappers=1:nokey=1",
          output,
        ],
        { timeout: 15_000, windowsHide: true },
      );
      const videoStreamDuration = Number.parseFloat(stdout.trim());
      if (Number.isFinite(videoStreamDuration) && videoStreamDuration < MOTION_CONTROL_MIN_DRIVING_SECONDS) {
        throw new Error("Padded driving video stream did not reach the 3-second minimum.");
      }
    } catch (probeError) {
      if (probeError instanceof Error && probeError.message.includes("3-second minimum")) {
        throw probeError;
      }
      // If ffprobe is unavailable in a minimal test environment, container check above already ran.
    }
    return padded;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function trimMotionControlVideo(
  videoBuffer: Buffer,
  targetDurationSeconds: number,
): Promise<Buffer> {
  if (!Number.isFinite(targetDurationSeconds) || targetDurationSeconds <= 0) {
    return videoBuffer;
  }
  const dir = await mkdtemp(join(tmpdir(), "ugc-mc-trim-"));
  try {
    const source = join(dir, "source.mp4");
    const output = join(dir, "trimmed.mp4");
    await writeFile(source, videoBuffer);
    await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-i",
        source,
        "-map",
        "0:v:0",
        "-map",
        "0:a?",
        "-t",
        targetDurationSeconds.toFixed(3),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "18",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        output,
      ],
      { timeout: 120_000, windowsHide: true },
    );
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function generateReapiMotionControlSceneFrameBuffer(
  input: {
    sourceFrameUrl: string;
    referenceImageUrls: string[];
    aspectRatio: "9:16" | "16:9";
    userInstructions?: string | null;
  } & ReapiOperationCallbacks,
  options: ReapiMotionControlOptions = {},
): Promise<{ buffer: Buffer; contentType: string }> {
  const request = input.providerOperationId
    ? undefined
    : buildReapiMotionControlSceneFrameRequest(input);
  return executeReapiSceneFrameGeneration(request, input, options);
}

export async function generateReapiTalkingHeadSceneFrameBuffer(
  input: {
    sourceFrameUrl: string;
    referenceImageUrls: string[];
    aspectRatio: "9:16" | "16:9";
  } & ReapiOperationCallbacks,
  options: ReapiMotionControlOptions = {},
): Promise<{ buffer: Buffer; contentType: string }> {
  const request = input.providerOperationId
    ? undefined
    : buildReapiTalkingHeadSceneFrameRequest(input);
  return executeReapiSceneFrameGeneration(request, input, options);
}

export async function generateReapiWallTextSceneFrameBuffer(
  input: {
    sourceFrameUrl: string;
    referenceImageUrls: string[];
    aspectRatio: "9:16" | "16:9";
  } & ReapiOperationCallbacks,
  options: ReapiMotionControlOptions = {},
): Promise<{ buffer: Buffer; contentType: string }> {
  const request = input.providerOperationId
    ? undefined
    : buildReapiWallTextSceneFrameRequest(input);
  return executeReapiSceneFrameGeneration(request, input, options);
}

async function executeReapiSceneFrameGeneration(
  request: ReapiMotionControlSceneFrameRequest | undefined,
  input: ReapiOperationCallbacks,
  options: ReapiMotionControlOptions = {},
): Promise<{ buffer: Buffer; contentType: string }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const apiKey = getRequiredProviderEnv("REAPI_API_KEY", {
    REAPI_API_KEY: options.apiKey ?? process.env.REAPI_API_KEY,
  });
  let id = input.providerOperationId;
  if (!id) {
    const submitted = await fetchJson(`${API_ROOT}/images/generations`, apiKey, fetchImpl, {
      method: "POST",
      body: JSON.stringify(request),
      headers: { "Content-Type": "application/json" },
    });
    const acceptedId = submitted.id ?? submitted.task_id;
    if (
      typeof acceptedId !== "string" ||
      !acceptedId.trim() ||
      acceptedId.length > 4096 ||
      (submitted.id && submitted.task_id && submitted.id !== submitted.task_id)
    ) {
      throw new Error("ReAPI returned no unambiguous recoverable scene-frame task ID.");
    }
    id = acceptedId;
    await input.onOperationCreated(id);
  }

  const deadline = Date.now() + (options.timeoutMs ?? 6 * 60_000);
  while (true) {
    const task = await fetchJson(`${API_ROOT}/tasks/${encodeURIComponent(id)}`, apiKey, fetchImpl);
    if (task.id !== undefined && task.id !== id) {
      throw new ProviderOperationPollingError("ReAPI returned a different saved scene-frame task.");
    }
    if (task.status === "failed" || task.status === "cancelled" || task.status === "expired") {
      const error = asRecord(task.error);
      const moderated = Number(error?.code) === 80006;
      const detail = sanitizeProviderDetail(task, apiKey);
      throw new ProviderOperationTerminalError(
        detail
          ? `The automatic scene-frame preparation failed: ${detail}`
          : "The automatic scene-frame preparation failed.",
        {
          failureCode: moderated ? "SAFETY.REAPI" : "REAPI.SCENE_FRAME_FAILED",
        },
      );
    }
    if (task.status === "completed") {
      const urls = asRecord(task.output)?.image_urls;
      const url = Array.isArray(urls) ? urls[0] : undefined;
      const acceptedUrl = typeof url === "string" && isReapiOutputUrl(url) ? url : undefined;
      const credits = asRecord(task.usage)?.credits;
      await input.onOperationSucceeded(id, acceptedUrl, {
        generationId: id,
        ...(typeof credits === "number" && Number.isSafeInteger(credits) && credits >= 0
          ? { costUsd: credits / 1000 }
          : {}),
      });
      if (typeof url !== "string" || !url) throw new ProviderOutputCollectionError("missing_output");
      if (!acceptedUrl) throw new ProviderOutputCollectionError("untrusted_output_url");
      return await downloadImageToBuffer(acceptedUrl, fetchImpl);
    }
    if (task.status !== "processing" && task.status !== "pending" && task.status !== "queued") {
      throw new ProviderOperationPollingError("ReAPI returned an unrecognized saved-task status.");
    }
    if (Date.now() >= deadline) {
      throw new ProviderOperationPollingError("The saved ReAPI scene frame is still rendering and will be checked again.");
    }
    await new Promise((resolve) => setTimeout(resolve, options.pollIntervalMs ?? 5_000));
  }
}

export async function generateReapiMotionControlVideoBuffer(
  input: {
    sceneFrameUrl: string;
    drivingVideoUrl: string;
    generateAudio?: boolean;
    userInstructions?: string | null;
  } & ReapiOperationCallbacks,
  options: ReapiMotionControlOptions = {},
): Promise<Buffer> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const request = input.providerOperationId
    ? undefined
    : buildReapiMotionControlVideoRequest(input);
  const apiKey = getRequiredProviderEnv("REAPI_API_KEY", {
    REAPI_API_KEY: options.apiKey ?? process.env.REAPI_API_KEY,
  });
  let id = input.providerOperationId;
  if (!id) {
    const submitted = await fetchJson(`${API_ROOT}/videos/generations`, apiKey, fetchImpl, {
      method: "POST",
      body: JSON.stringify(request),
      headers: { "Content-Type": "application/json" },
    });
    const acceptedId = submitted.id ?? submitted.task_id;
    if (
      typeof acceptedId !== "string" ||
      !acceptedId.trim() ||
      acceptedId.length > 4096 ||
      (submitted.id && submitted.task_id && submitted.id !== submitted.task_id)
    ) {
      throw new Error("ReAPI returned no unambiguous recoverable motion-control task ID.");
    }
    id = acceptedId;
    await input.onOperationCreated(id);
  }

  const deadline = Date.now() + (options.timeoutMs ?? 18 * 60_000);
  while (true) {
    const task = await fetchJson(`${API_ROOT}/tasks/${encodeURIComponent(id)}`, apiKey, fetchImpl);
    if (task.id !== undefined && task.id !== id) {
      throw new ProviderOperationPollingError("ReAPI returned a different saved video task.");
    }
    if (task.status === "failed" || task.status === "cancelled" || task.status === "expired") {
      const error = asRecord(task.error);
      const moderated = Number(error?.code) === 80006;
      const detail = sanitizeProviderDetail(task, apiKey);
      throw new ProviderOperationTerminalError(
        detail
          ? `The saved ReAPI motion-control video generation failed: ${detail}`
          : "The saved ReAPI motion-control video generation failed.",
        {
          failureCode: moderated ? "SAFETY.REAPI" : "REAPI.GENERATION_FAILED",
        },
      );
    }
    if (task.status === "completed") {
      const urls = asRecord(task.output)?.video_urls;
      const url = Array.isArray(urls) ? urls[0] : undefined;
      const acceptedUrl = typeof url === "string" && isReapiOutputUrl(url) ? url : undefined;
      const credits = asRecord(task.usage)?.credits;
      await input.onOperationSucceeded(id, acceptedUrl, {
        generationId: id,
        ...(typeof credits === "number" && Number.isSafeInteger(credits) && credits >= 0
          ? { costUsd: credits / 1000 }
          : {}),
      });
      if (typeof url !== "string" || !url) throw new ProviderOutputCollectionError("missing_output");
      if (!acceptedUrl) throw new ProviderOutputCollectionError("untrusted_output_url");
      try {
        return await downloadVideoToBuffer(acceptedUrl, { fetchImpl, redirect: "error" });
      } catch {
        throw new ProviderOutputCollectionError("download_failed");
      }
    }
    if (task.status !== "processing" && task.status !== "pending" && task.status !== "queued") {
      throw new ProviderOperationPollingError("ReAPI returned an unrecognized saved-task status.");
    }
    if (Date.now() >= deadline) {
      throw new ProviderOperationPollingError("The saved ReAPI motion-control task is still rendering and will be checked again.");
    }
    await new Promise((resolve) => setTimeout(resolve, options.pollIntervalMs ?? 10_000));
  }
}

async function downloadImageToBuffer(url: string, fetchImpl: typeof fetch) {
  try {
    const response = await fetchImpl(url, {
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() ?? "image/png";
    if (!contentType.startsWith("image/")) {
      throw new Error("Unexpected content type");
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > MAX_SCENE_IMAGE_BYTES) {
      throw new Error("Invalid scene image size");
    }
    return { buffer, contentType };
  } catch {
    throw new ProviderOutputCollectionError("download_failed");
  }
}

class ReapiMotionControlApiError extends Error {
  readonly retryAfterSeconds?: number;
  constructor(
    readonly status: number,
    readonly code: string,
    detail?: string | null,
    retryAfterSeconds?: number,
  ) {
    super(detail ? `ReAPI request failed (${status}): ${detail}` : `ReAPI request failed (${status}).`);
    this.name = "ReapiMotionControlApiError";
    if (retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = retryAfterSeconds;
    }
  }
}

function sanitizeProviderDetail(body: Record<string, unknown> | null, apiKey: string): string | null {
  const errorObj = asRecord(body?.error);
  const raw =
    typeof errorObj?.message === "string"
      ? errorObj.message
      : typeof body?.message === "string"
        ? body.message
        : null;
  if (!raw) return null;
  const redacted = apiKey ? raw.replaceAll(apiKey, "[redacted]") : raw;
  const cleaned = redacted.replace(/\s+/g, " ").trim().slice(0, 400);
  return cleaned || null;
}

function parseRetryAfterSeconds(response: Response): number | undefined {
  if (response.status !== 429) return undefined;
  const raw = response.headers.get("retry-after")?.trim();
  if (!raw || !/^\d+(?:\.\d+)?$/.test(raw)) return undefined;
  const seconds = Math.ceil(Number(raw));
  if (!Number.isFinite(seconds)) return undefined;
  return Math.max(5, Math.min(300, seconds));
}

async function fetchJson(
  url: string,
  apiKey: string,
  fetchImpl: typeof fetch,
  init: RequestInit = {},
) {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${apiKey}` },
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new Error("ReAPI could not confirm this request.");
  }
  const body = asRecord(await response.json().catch(() => null));
  if (!response.ok) {
    const errorObj = asRecord(body?.error);
    const detail = sanitizeProviderDetail(body, apiKey);
    if (Number(errorObj?.code) === 80006) {
      throw new ProviderOperationTerminalError(
        detail
          ? `ReAPI rejected the generation through content moderation: ${detail}`
          : "ReAPI rejected the generation through content moderation.",
        { failureCode: "SAFETY.REAPI" },
      );
    }
    const rawCode =
      typeof errorObj?.code === "string"
        ? errorObj.code
        : typeof body?.code === "string"
          ? body.code
          : null;
    const isBalance = response.status === 402 || isProviderBalanceFailure(rawCode, detail);
    throw new ReapiMotionControlApiError(
      response.status,
      isBalance ? "insufficient_credits" : `reapi_http_${response.status}`,
      detail,
      parseRetryAfterSeconds(response),
    );
  }
  if (!body) throw new Error("ReAPI returned an unreadable response.");
  return body;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isHttpsUrl(value: string) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isReapiOutputUrl(value: string) {
  try {
    const url = new URL(value);
    return isHttpsUrl(value) && !url.port && OUTPUT_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}
