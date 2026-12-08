import { silenceGeneratedVideo } from "./silent-video.js";
import { downloadVideoToBuffer } from "./download-video.js";
import { ProviderOperationPollingError, ProviderOperationTerminalError, ProviderOutputCollectionError, ProviderRequestNotSubmittedError } from "./generation-provider.js";
import { isProviderBalanceFailure } from "./provider-balance.js";
import { getRequiredProviderEnv } from "./provider-env.js";
import { KLING_4_VIDEO_PROMPT_MAX_LENGTH } from "./video-prompt-policy.js";

const API_ROOT = "https://reapi.ai/api/v1";
// Exact hosts verified in authenticated completed tasks: public CDN, WAN
// storage, and Seedance Less Restriction's isolated CDN. No CDN wildcards.
const OUTPUT_HOSTS = new Set(["cdn.reapi.ai", "file.deepytb.com", "reapiflexible.b-cdn.net"]);

export const REAPI_SEEDANCE_MODEL = "doubao-seedance-2.5-face";
export const REAPI_WAN_MODEL = "wan3.0-video";
export const REAPI_OMNI_MODEL = "gemini-omni-1-1";
export const REAPI_FLUX_MODEL = "flux-3-video";
export const REAPI_MAGI_2_I2V_MODEL = "magi-2-image-to-video";
export const REAPI_MAGI_2_R2V_MODEL = "magi-2-reference-to-video";
const OMNI_DURATIONS = new Set([4, 6, 8, 10]);

type ReapiVideoInput = {
  model: "seedance_2_5" | "wan_3_0" | "google_omni" | "kling_3_0" | "kling_4_0" | "flux_3" | "magi_2";
  prompt: string;
  aspectRatio: "9:16" | "16:9" | "3:4";
  durationSeconds: number;
  resolution: "480p" | "720p" | "1080p";
  startingFrameImageUrl?: string;
  referenceImageUrl?: string;
  referenceImageUrls?: string[];
  referenceAudioUrls?: string[];
  referenceAudioDurationSeconds?: number[];
  referenceVideoUrl?: string;
  referenceVideoDurationSeconds?: number;
  referenceVideoMode?: "edit";
  generateAudio?: boolean;
};
type ReapiOperation = {
  providerOperationId?: string;
  providerOutputUrl?: string;
  onOperationCreated: (id: string) => Promise<void>;
  onOperationSucceeded: (id: string, url?: string, usage?: { costUsd?: number; generationId?: string }) => Promise<void>;
};
type ReapiOptions = { apiKey?: string; fetchImpl?: typeof fetch; pollIntervalMs?: number; timeoutMs?: number };

type ReapiVideoRequest = {
  model: string;
  prompt: string;
  duration?: number;
  size?: string;
  resolution?: string;
  quality?: string;
  mode?: string;
  sound?: boolean;
  aspect_ratio?: ReapiVideoInput["aspectRatio"];
  content_filter?: boolean;
  generate_audio?: boolean;
  audio?: boolean;
  output_format?: string;
  image_with_roles?: { url: string; role: "first_frame" }[];
  image_urls?: string[];
  video_urls?: string[];
  audio_urls?: string[];
  generation_type?: "frame" | "reference";
  omni_reference_task_type?: string;
};

/** New requests only. Legacy provider adapters and fingerprints stay frozen. */
export function buildReapiVideoRequest(input: ReapiVideoInput): ReapiVideoRequest {
  if (input.model === "magi_2") {
    const prompt = input.prompt.trim();
    if (!prompt || prompt.length > 15_000) {
      throw new ProviderRequestNotSubmittedError("Add a MAGI-2 prompt of 1–15000 characters.");
    }
    if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 4 || input.durationSeconds > 30) {
      throw new ProviderRequestNotSubmittedError("MAGI-2 durations must be whole seconds from 4 to 30.");
    }
    if (input.resolution !== "1080p") {
      throw new ProviderRequestNotSubmittedError("MAGI-2 outputs 1080p video.");
    }
    if (!["9:16", "16:9", "3:4"].includes(input.aspectRatio)) {
      throw new ProviderRequestNotSubmittedError("MAGI-2 supports 9:16, 16:9, or 3:4 aspect ratio.");
    }
    if (input.referenceVideoUrl || input.referenceVideoMode) {
      throw new ProviderRequestNotSubmittedError("MAGI-2 Cutout uses portrait images and optional voice audio only.");
    }
    const extraImages = input.referenceImageUrls?.length
      ? input.referenceImageUrls
      : input.referenceImageUrl
        ? [input.referenceImageUrl]
        : [];
    const rawImages = input.startingFrameImageUrl
      ? [input.startingFrameImageUrl, ...extraImages.filter((u) => u !== input.startingFrameImageUrl)]
      : extraImages;
    const audioUrls = input.referenceAudioUrls ?? [];
    const audioDurations = input.referenceAudioDurationSeconds ?? [];
    if (
      rawImages.length < 1 ||
      rawImages.length > 10 ||
      audioUrls.length > 5 ||
      rawImages.some((url) => !isHttpsUrl(url)) ||
      audioUrls.some((url) => !isHttpsUrl(url))
    ) {
      throw new ProviderRequestNotSubmittedError("MAGI-2 requires 1–10 HTTPS image URLs and up to 5 HTTPS audio URLs.");
    }
    if (
      audioDurations.length !== audioUrls.length ||
      audioDurations.some((sec) => !Number.isFinite(sec) || sec < 2 || sec > 30)
    ) {
      throw new ProviderRequestNotSubmittedError("MAGI-2 audio references must be between 2 and 30 seconds.");
    }
    // Single starting frame with no extra references runs `magi-2-image-to-video` (first-frame lock);
    // multi-image or audio-reference runs `magi-2-reference-to-video`.
    const useReferenceRoute = rawImages.length > 1 || audioUrls.length > 0;
    return {
      model: useReferenceRoute ? REAPI_MAGI_2_R2V_MODEL : REAPI_MAGI_2_I2V_MODEL,
      prompt,
      image_urls: rawImages,
      ...(useReferenceRoute && audioUrls.length ? { audio_urls: audioUrls } : {}),
      duration: input.durationSeconds,
      quality: "1080p",
      aspect_ratio: input.aspectRatio,
      generate_audio: input.generateAudio ?? true,
    };
  }
  if (input.model === "kling_4_0") {
    if (input.prompt.trim().length > KLING_4_VIDEO_PROMPT_MAX_LENGTH) throw new ProviderRequestNotSubmittedError("This prompt is too long for the selected model. Shorten it and try again.");
    // https://reapi.ai/docs/kling-4-0: frames and reference media cannot be mixed
    // in one request. An approved frame plus identity photos therefore runs as a
    // reference job with the frame as Image 1 and the photos after it.
    const identityReferences = input.referenceImageUrls?.length ? input.referenceImageUrls : input.referenceImageUrl ? [input.referenceImageUrl] : [];
    if (input.startingFrameImageUrl && identityReferences.length) {
      const referenceImages = [input.startingFrameImageUrl, ...identityReferences];
      if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 3 || input.durationSeconds > 30 || !["720p", "1080p"].includes(input.resolution) ||
        !["9:16", "16:9"].includes(input.aspectRatio) || !input.prompt.trim() || referenceImages.length > 10 || referenceImages.some(url => !isHttpsUrl(url)) ||
        input.referenceVideoUrl || input.referenceAudioUrls?.length || input.referenceVideoMode) {
        throw new ProviderRequestNotSubmittedError("Choose supported Kling 4.0 settings: 3-30 seconds, 720p/1080p, and up to ten HTTPS reference images.");
      }
      return { model: "kling-4-0", prompt: input.prompt.trim(), duration: input.durationSeconds, resolution: input.resolution, aspect_ratio: input.aspectRatio, omni_reference_task_type: "reference", image_urls: referenceImages };
    }
    const images = input.startingFrameImageUrl ? [input.startingFrameImageUrl] : identityReferences;
    if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 3 || input.durationSeconds > 30 || !["720p", "1080p"].includes(input.resolution) || !["9:16", "16:9"].includes(input.aspectRatio) || !input.prompt.trim() || images.length > 2 || images.some(url => !isHttpsUrl(url)) || input.referenceVideoUrl || input.referenceAudioUrls?.length || input.referenceVideoMode || (input.startingFrameImageUrl && (input.referenceImageUrl || input.referenceImageUrls?.length))) throw new ProviderRequestNotSubmittedError("Choose supported Kling 4.0 settings: 3-30 seconds, 720p/1080p, and up to two HTTPS frames.");
    return { model: "kling-4-0", prompt: input.prompt.trim(), duration: input.durationSeconds, resolution: input.resolution, aspect_ratio: input.aspectRatio, ...(images.length ? { image_urls: images } : {}) };
  }
  if (input.model === "kling_3_0") {
    const images = input.startingFrameImageUrl ? [input.startingFrameImageUrl] : input.referenceImageUrls?.length ? input.referenceImageUrls : input.referenceImageUrl ? [input.referenceImageUrl] : [];
    if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 3 || input.durationSeconds > 15 || input.resolution !== "720p" || !["9:16", "16:9"].includes(input.aspectRatio) || input.prompt.trim().length < 2 || input.prompt.trim().length > 2500 || images.length > 2 || images.some(url => !isHttpsUrl(url)) || input.referenceVideoUrl || input.referenceAudioUrls?.length || input.referenceVideoMode || (input.startingFrameImageUrl && (input.referenceImageUrl || input.referenceImageUrls?.length))) {
      throw new ProviderRequestNotSubmittedError("Kling 3.0 requires 3-15 seconds, 720p and up to two HTTPS frames without timed references.");
    }
    return { model: "kling-3-0", prompt: input.prompt.trim(), duration: input.durationSeconds, mode: "std", sound: input.generateAudio ?? false, aspect_ratio: input.aspectRatio, ...(images.length ? { image_urls: images } : {}) };
  }
  if (input.model === "google_omni") return buildReapiOmniVideoRequest(input);
  if (input.model === "flux_3") {
    const prompt = input.prompt.trim();
    if (!prompt || prompt.length > 10_000) throw new ProviderRequestNotSubmittedError("Add a FLUX 3 prompt of 1–10000 characters.");
    if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 5 || input.durationSeconds > 20) {
      throw new ProviderRequestNotSubmittedError("FLUX 3 durations must be whole seconds from 5 to 20.");
    }
    if (!["720p", "1080p"].includes(input.resolution) || !["9:16", "16:9"].includes(input.aspectRatio)) {
      throw new ProviderRequestNotSubmittedError("FLUX 3 supports 720p or 1080p and a 9:16 or 16:9 frame.");
    }
    if (input.referenceImageUrl || input.referenceImageUrls?.length || input.referenceVideoUrl || input.referenceAudioUrls?.length || input.referenceVideoMode) {
      throw new ProviderRequestNotSubmittedError("FLUX 3 animates one approved starting frame or a text prompt and does not accept extra image, video, or audio references.");
    }
    const images = input.startingFrameImageUrl ? [input.startingFrameImageUrl] : [];
    if (images.some(url => !isHttpsUrl(url))) throw new ProviderRequestNotSubmittedError("FLUX 3 requires a public HTTPS starting frame.");
    return {
      model: REAPI_FLUX_MODEL,
      prompt,
      duration: input.durationSeconds,
      resolution: input.resolution === "1080p" ? "fhd" : "hd",
      aspect_ratio: input.aspectRatio,
      audio: input.generateAudio ?? false,
      mode: images.length ? "i2v" : "t2v",
      ...(images.length ? { image_urls: images } : {}),
    };
  }
  const seedance = input.model === "seedance_2_5";
  const startingFrame = input.startingFrameImageUrl !== undefined;
  const editing = input.referenceVideoMode === "edit";
  // https://reapi.ai/docs/seedance-2-5 and /wan-3-0 separate strict frame roles
  // from reference images, so an approved frame plus identity photos runs as a
  // reference job with the frame as Image 1.
  const frameReferences = startingFrame
    ? (input.referenceImageUrls?.length ? input.referenceImageUrls : input.referenceImageUrl ? [input.referenceImageUrl] : [])
    : [];
  const frameWithReferences = startingFrame && frameReferences.length > 0;
  if (startingFrame && (!isHttpsUrl(input.startingFrameImageUrl!) ||
    (input.referenceAudioUrls?.length ?? 0) > 0 || (input.referenceAudioDurationSeconds?.length ?? 0) > 0 ||
    input.referenceVideoUrl !== undefined || input.referenceVideoDurationSeconds !== undefined || input.referenceVideoMode !== undefined)) {
    throw new ProviderRequestNotSubmittedError("Starting-frame animation requires one HTTPS starting image without video or audio references.");
  }
  if (input.referenceVideoMode !== undefined && (!editing || !seedance || !input.referenceVideoUrl)) {
    throw new ProviderRequestNotSubmittedError("Source editing on ReAPI requires Seedance 2.5 and a source video.");
  }
  if (!seedance && input.model !== "wan_3_0") throw new ProviderRequestNotSubmittedError("Choose Seedance 2.5 or WAN 3.0 for this generation route.");
  const minDuration = seedance ? 4 : 2;
  if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < minDuration || input.durationSeconds > (startingFrame ? 15 : 30)) {
    throw new ProviderRequestNotSubmittedError(`Choose a whole-number output duration from ${minDuration} to ${startingFrame ? 15 : 30} seconds.`);
  }
  if (!(seedance ? ["480p", "720p"] : ["480p", "720p", "1080p"]).includes(input.resolution) ||
      !["9:16", "16:9"].includes(input.aspectRatio)) {
    throw new ProviderRequestNotSubmittedError("Choose a supported video quality and aspect ratio.");
  }
  const prompt = input.prompt.trim();
  if (input.generateAudio !== undefined && typeof input.generateAudio !== "boolean") throw new ProviderRequestNotSubmittedError("Choose a valid sound setting.");
  if (!prompt || prompt.length > 10_000) throw new ProviderRequestNotSubmittedError("Add a video prompt of 1–10000 characters.");
  const images = frameWithReferences ? frameReferences : input.referenceImageUrls?.length ? input.referenceImageUrls : input.referenceImageUrl ? [input.referenceImageUrl] : [];
  const providerImages = frameWithReferences ? [input.startingFrameImageUrl!, ...frameReferences] : images;
  const audio = input.referenceAudioUrls ?? [];
  const media = [...images, ...audio, ...(input.referenceVideoUrl ? [input.referenceVideoUrl] : [])];
  const maxImages = seedance ? 30 : 10;
  // ReAPI counts image references separately from timed references. The app
  // currently exposes one audio and one video slot; neither consumes an image.
  if (providerImages.length > maxImages || audio.length > 1 || new Set(media).size !== media.length || media.some(url => !isHttpsUrl(url)) || providerImages.some(url => !isHttpsUrl(url))) {
    throw new ProviderRequestNotSubmittedError(`Use up to ${maxImages} distinct HTTPS images, plus one audio and one video reference.`);
  }
  const minReferenceDuration = seedance ? 2 : 1;
  const maxReferenceDuration = seedance ? 30 : 15;
  if (editing && (!Number.isFinite(input.referenceVideoDurationSeconds) || input.referenceVideoDurationSeconds! < 4 || input.referenceVideoDurationSeconds! > 30)) {
    throw new ProviderRequestNotSubmittedError("Seedance editing requires a source video from 4 to 30 seconds. A longer output setting does not lengthen the source.");
  }
  const audioDurations = input.referenceAudioDurationSeconds ?? [];
  if (audioDurations.length !== audio.length || audioDurations.some(seconds => !Number.isFinite(seconds) || seconds < minReferenceDuration || seconds > maxReferenceDuration) ||
      (input.referenceVideoUrl && (!Number.isFinite(input.referenceVideoDurationSeconds) || input.referenceVideoDurationSeconds! < minReferenceDuration || input.referenceVideoDurationSeconds! > maxReferenceDuration))) {
    throw new ProviderRequestNotSubmittedError(`Use saved audio and video references from ${minReferenceDuration} to ${maxReferenceDuration} seconds.`);
  }
  if (!seedance && input.referenceVideoUrl && input.referenceVideoDurationSeconds! + input.durationSeconds > 30) {
    throw new ProviderRequestNotSubmittedError("For WAN 3.0, reference video plus output must fit within 30 seconds. Choose a shorter reference or output duration.");
  }
  return {
    model: seedance ? REAPI_SEEDANCE_MODEL : REAPI_WAN_MODEL,
    // Editing follows the source's timeline and shape. The integer duration in
    // our job remains its app-credit estimate, never a fixed provider duration.
    prompt, duration: editing ? -1 : input.durationSeconds, size: editing || startingFrame ? "adaptive" : input.aspectRatio,
    resolution: seedance ? input.resolution : input.resolution.toUpperCase(),
    // The user explicitly selected ReAPI's Less Restriction Seedance route.
    // WAN uses its moderated route; never retry on a different review channel.
    content_filter: !seedance,
    ...(seedance
      ? { generate_audio: input.generateAudio ?? !startingFrame, output_format: "mp4", ...(frameWithReferences ? { omni_reference_task_type: "reference" } : !startingFrame && media.length ? { omni_reference_task_type: editing ? "edit" : "reference" } : {}) }
      : { audio: input.generateAudio ?? !startingFrame, ...(media.length || frameWithReferences ? { generation_type: "reference" } : {}) }),
    ...(startingFrame && !frameWithReferences ? { image_with_roles: [{ url: input.startingFrameImageUrl!, role: "first_frame" as const }] } : {}),
    ...(providerImages.length ? { image_urls: providerImages } : {}),
    ...(audio.length ? { audio_urls: audio } : {}),
    ...(input.referenceVideoUrl ? { video_urls: [input.referenceVideoUrl] } : {}),
  };
}

export async function generateReapiVideoBuffer(input: ReapiVideoInput & ReapiOperation, options: ReapiOptions = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  // Validate before credentials or any provider access. Recovery never rebuilds
  // an accepted request from current settings or expired reference URLs.
  const request = input.providerOperationId ? undefined : buildReapiVideoRequest(input);
  const apiKey = getRequiredProviderEnv("REAPI_API_KEY", { REAPI_API_KEY: options.apiKey ?? process.env.REAPI_API_KEY });
  let id = input.providerOperationId;
  if (!id) {
    // Exactly one paid POST. Network/5xx/malformed acceptance stays uncertain.
    const submitted = await fetchJson(`${API_ROOT}/videos/generations`, apiKey, fetchImpl, {
      method: "POST", body: JSON.stringify(request), headers: { "Content-Type": "application/json" },
    });
    const acceptedId = submitted.id ?? submitted.task_id;
    if (typeof acceptedId !== "string" || !acceptedId.trim() || acceptedId.length > 4096 ||
        (submitted.id && submitted.task_id && submitted.id !== submitted.task_id)) {
      throw new Error("ReAPI returned no unambiguous recoverable video task ID.");
    }
    id = acceptedId;
    await input.onOperationCreated(id);
  }
  const deadline = Date.now() + (options.timeoutMs ?? 18 * 60_000);
  while (true) {
    // Always re-read the task for recovery, including to refresh expiring CDN
    // links. Never turn a saved provider task into a fresh generation.
    const task = await fetchJson(`${API_ROOT}/tasks/${encodeURIComponent(id)}`, apiKey, fetchImpl);
    if (task.id !== undefined && task.id !== id) throw new ProviderOperationPollingError("ReAPI returned a different saved task.");
    if (task.status === "failed" || task.status === "cancelled" || task.status === "expired") {
      const error = asRecord(task.error);
      const moderated = Number(error?.code) === 80006;
      const detail = sanitizeProviderDetail(task, apiKey);
      throw new ProviderOperationTerminalError(
        detail
          ? `The saved ReAPI video generation failed: ${detail}`
          : "The saved ReAPI video generation failed.",
        { failureCode: moderated ? "SAFETY.REAPI" : "REAPI.GENERATION_FAILED" },
      );
    }
    if (task.status === "completed") {
      const outputObj = asRecord(task.output);
      const urls = outputObj?.video_urls;
      const url = Array.isArray(urls) && typeof urls[0] === "string"
        ? urls[0]
        : typeof outputObj?.url === "string"
          ? outputObj.url
          : undefined;
      const acceptedUrl = typeof url === "string" && isReapiOutputUrl(url) ? url : undefined;
      const credits = asRecord(task.usage)?.credits;
      // Persist completion/usage even if collection fails. Never persist an
      // untrusted link; retries re-read this same task for a refreshed output.
      await input.onOperationSucceeded(id, acceptedUrl, {
        generationId: id,
        ...(typeof credits === "number" && Number.isSafeInteger(credits) && credits >= 0 ? { costUsd: credits / 1000 } : {}),
      });
      if (typeof url !== "string" || !url) throw new ProviderOutputCollectionError("missing_output");
      if (!acceptedUrl) throw new ProviderOutputCollectionError("untrusted_output_url");
      // CDN downloads are public bearer URLs, never authenticated with our key.
      try {
        const buffer = await downloadVideoToBuffer(acceptedUrl, { fetchImpl, redirect: "error" });
        return input.model === "kling_4_0" && input.generateAudio !== true ? await silenceGeneratedVideo(buffer) : buffer;
      } catch {
        // Raw download errors can contain signed links. Keep a safe, distinct
        // collection diagnostic instead of misreporting rendering as pending.
        throw new ProviderOutputCollectionError("download_failed");
      }
    }
    if (task.status !== "processing" && task.status !== "pending" && task.status !== "queued") {
      throw new ProviderOperationPollingError("ReAPI returned an unrecognized saved-task status.");
    }
    if (Date.now() >= deadline) throw new ProviderOperationPollingError("The saved ReAPI task is still rendering and will be checked again.");
    await new Promise(resolve => setTimeout(resolve, options.pollIntervalMs ?? 10_000));
  }
}

class ReapiApiError extends Error {
  readonly retryAfterSeconds?: number;
  constructor(
    readonly status: number,
    readonly code: string,
    detail?: string | null,
    retryAfterSeconds?: number,
  ) {
    super(detail ? `ReAPI request failed (${status}): ${detail}` : `ReAPI request failed (${status}).`);
    this.name = "ReapiApiError";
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
async function fetchJson(url: string, apiKey: string, fetchImpl: typeof fetch, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetchImpl(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${apiKey}` }, redirect: "error", signal: AbortSignal.timeout(60_000) });
  } catch {
    // Do not persist raw provider errors that may include signed URLs or keys.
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
    throw new ReapiApiError(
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
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function buildReapiOmniVideoRequest(input: ReapiVideoInput): ReapiVideoRequest {
  const prompt = input.prompt.trim();
  if (!prompt || prompt.length > 2_000) throw new ProviderRequestNotSubmittedError("Add an Omni prompt of 1–2000 characters.");
  if (!["720p", "1080p"].includes(input.resolution) || !["9:16", "16:9"].includes(input.aspectRatio)) {
    throw new ProviderRequestNotSubmittedError("Google Omni supports 720p or 1080p and a 9:16 or 16:9 frame.");
  }
  if ((input.referenceAudioUrls?.length ?? 0) > 0) {
    throw new ProviderRequestNotSubmittedError("Omni Flash on ReAPI does not take an audio reference.");
  }
  const editing = input.referenceVideoMode === "edit";
  const startingFrame = input.startingFrameImageUrl;
  const extraImages = input.referenceImageUrls?.length ? input.referenceImageUrls : input.referenceImageUrl ? [input.referenceImageUrl] : [];
  if (startingFrame && (!isHttpsUrl(startingFrame) || extraImages.length > 0 || input.referenceVideoUrl !== undefined || editing)) {
    throw new ProviderRequestNotSubmittedError("Omni Flash animates one starting image. Remove extra photos, video, and audio.");
  }
  if (input.referenceVideoUrl || editing) {
    if (!input.referenceVideoUrl || !isHttpsUrl(input.referenceVideoUrl) || ![0, 1, 3].includes(extraImages.length) || new Set(extraImages).size !== extraImages.length || extraImages.some(url => !isHttpsUrl(url))) {
      throw new ProviderRequestNotSubmittedError("Omni Flash video input requires one source video and no image, one image, or three images.");
    }
    return {
      model: REAPI_OMNI_MODEL,
      prompt,
      resolution: input.resolution,
      aspect_ratio: input.aspectRatio,
      video_urls: [input.referenceVideoUrl],
      ...(extraImages.length ? { image_urls: extraImages, generation_type: "reference" as const } : {}),
    };
  }
  const images = startingFrame ? [startingFrame] : extraImages;
  if (!OMNI_DURATIONS.has(input.durationSeconds)) {
    throw new ProviderRequestNotSubmittedError("Google Omni duration must be 4, 6, 8, or 10 seconds.");
  }
  if (![0, 1, 3].includes(images.length) || new Set(images).size !== images.length || images.some(url => !isHttpsUrl(url))) {
    throw new ProviderRequestNotSubmittedError("Omni Flash accepts no image, one distinct HTTPS image, or three distinct HTTPS images.");
  }
  return {
    model: REAPI_OMNI_MODEL,
    prompt,
    duration: input.durationSeconds,
    resolution: input.resolution,
    aspect_ratio: input.aspectRatio,
    ...(images.length === 1 ? { image_urls: images, generation_type: (startingFrame ? "frame" : "reference") as "frame" | "reference" } : {}),
    ...(images.length === 3 ? { image_urls: images, generation_type: "reference" as const } : {}),
  };
}

function isHttpsUrl(value: string) {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
}
function isReapiOutputUrl(value: string) {
  try {
    const url = new URL(value);
    return isHttpsUrl(value) && !url.port && OUTPUT_HOSTS.has(url.hostname);
  } catch { return false; }
}
