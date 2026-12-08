import type {
  BackgroundJobRecord,
  BackgroundJobStatus,
  BackgroundJobType,
  Json,
} from "./background-jobs.ts";
import { remixSourceFromJob, type RemixTextSource } from "../explore/remix-source.ts";
import { readSlideshowGenerationSlot, type SlideshowGenerationSlot } from "../../worker/src/lib/slideshow-generation-batch.ts";
import { isProviderBalanceFailure as isKnownProviderBalanceFailure } from "../../worker/src/lib/provider-balance.ts";

export const CANONICAL_BACKGROUND_JOB_TYPES = [
  "audio_generation",
  "hook_text_generation",
  "trending_prebuild",
  "wall_text_content_plan_generation",
  "wall_text_generation",
  "carousel_generation",
  "image_generation",
  "video_generation",
  "preview_render",
  "final_render",
  "media_analysis",
  "paid_trending_prebuild",
  "social_publish",
  "analytics_sync",
] as const;

export type CanonicalBackgroundJobType =
  (typeof CANONICAL_BACKGROUND_JOB_TYPES)[number];

export const ACTIVE_BACKGROUND_JOB_STATUSES = [
  "created",
  "queued",
  "processing",
  "waiting_external_service",
  "rendering",
  "uploading_output",
  "cancel_requested",
  "stalled",
] as const satisfies readonly BackgroundJobStatus[];

export const TERMINAL_BACKGROUND_JOB_STATUSES = [
  "completed",
  "failed",
  "cancelled",
] as const satisfies readonly BackgroundJobStatus[];

const canonicalTypeByImplementation: Record<
  BackgroundJobType,
  CanonicalBackgroundJobType
> = {
  generate_audio: "audio_generation",
  analytics_sync: "analytics_sync",
  carousel_content_plan_generation: "carousel_generation",
  carousel_generation: "carousel_generation",
  extract_video_metadata: "media_analysis",
  final_render: "final_render",
  generate_avatar: "video_generation",
  generate_carousel: "carousel_generation",
  generate_hook_video: "video_generation",
  generate_image: "image_generation",
  generate_thumbnail: "media_analysis",
  generate_trending_hook_copy: "hook_text_generation",
  hook_text_generation: "hook_text_generation",
  image_generation: "image_generation",
  media_analysis: "media_analysis",
  paid_trending_prebuild: "trending_prebuild",
  preview_render: "preview_render",
  publish_social_post: "social_publish",
  reaction_generation: "video_generation",
  reaction_render: "video_generation",
  render_create_content_video: "final_render",
  render_demo_video: "final_render",
  render_edit_video: "final_render",
  render_schedule_combination: "final_render",
  render_trending_carousel_edit: "carousel_generation",
  render_wall_text_video: "final_render",
  social_publish: "social_publish",
  test_worker_job: "media_analysis",
  video_generation: "video_generation",
  wall_text_content_plan_generation: "wall_text_generation",
  wall_text_generation: "wall_text_generation",
};

/** Customer history includes website jobs as well as MCP jobs. */
export function getImplementationBackgroundJobTypes(type?: CanonicalBackgroundJobType): BackgroundJobType[] {
  return (Object.keys(canonicalTypeByImplementation) as BackgroundJobType[])
    .filter(key => key !== "test_worker_job" && (!type || canonicalTypeByImplementation[key] === type));
}

export type PublicBackgroundJob = {
  slideshowGeneration?: SlideshowGenerationSlot;
  remixTextSource?: RemixTextSource | null;
  exploreFormat?: "hook" | "wall_text" | "slideshow";
  cancelRequestedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  error: {
    code: string;
    message: string;
    retryable: boolean;
  } | null;
  failedAt: string | null;
  id: string;
  jobType: CanonicalBackgroundJobType;
  output: Json | null;
  outputReference: string | null;
  progress: number | null;
  projectId: string | null;
  queuedAt: string | null;
  stage: string | null;
  startedAt: string | null;
  status: BackgroundJobStatus;
  updatedAt: string;
};

export function getCanonicalBackgroundJobType(
  jobType: BackgroundJobType,
): CanonicalBackgroundJobType {
  return canonicalTypeByImplementation[jobType];
}

export function isActiveBackgroundJobStatus(status: BackgroundJobStatus) {
  return (ACTIVE_BACKGROUND_JOB_STATUSES as readonly string[]).includes(status);
}

export function isTerminalBackgroundJobStatus(status: BackgroundJobStatus) {
  return (TERMINAL_BACKGROUND_JOB_STATUSES as readonly string[]).includes(
    status,
  );
}

const NON_RETRYABLE_JOB_ERROR_CODES = new Set([
  "PROVIDER_CONTENT_MODERATION",
  "PROVIDER_REFERENCE_IMAGE_REJECTED",
  "PROVIDER_INSUFFICIENT_CREDITS",
  "provider_submission_uncertain",
  "provider_operation_failed",
  "provider_image_missing",
  "audio_not_configured",
  "elevenlabs_error",
  "request_not_submitted",
  "reapi_http_400",
  "reapi_http_401",
  "reapi_http_403",
  "reapi_http_404",
  "reapi_http_422",
  "heygen_http_400",
  "heygen_http_401",
  "heygen_http_403",
  "heygen_http_404",
  "heygen_http_422",
  "audio_error",
  "explore_finish_invalid",
  "explore_finish_transcript_invalid",
  "NO_AUDIO",
  "NO_SPEECH",
  "SUBTITLE_LANGUAGE_UNSUPPORTED",
  "SUBTITLE_DURATION_UNSUPPORTED",
  "FONT_UNAVAILABLE",
  "PROVIDER_AUTH_FAILED",
  "PROVIDER_KEY_MISSING",
  "TEXT_DOES_NOT_FIT",
]);

export function isRetryableBackgroundJob(job: BackgroundJobRecord) {
  if (isProviderOutputRecoveryCandidate(job)) return true;
  const errorCode = getPublicJobErrorCode(job);
  // Completed ReAPI outputs use the complimentary collection RPC exclusively.
  // Never fall back to the ordinary funded retry when its rollout is deferred.
  if (errorCode === "PROVIDER_OUTPUT_COLLECTION_FAILED" && job.input &&
      typeof job.input === "object" && !Array.isArray(job.input) && job.input.provider === "reapi") return false;
  // A provider's terminal failure needs a new, explicitly requested generation.
  // Replaying this job cannot revive its saved provider operation.
  if (
    NON_RETRYABLE_JOB_ERROR_CODES.has(errorCode) ||
    isProviderBalanceFailure(job.errorMessage) ||
    /ended with status (?:failed|moderated|nsfw|canceled|cancelled)/i.test(job.errorMessage ?? "")
  ) {
    return false;
  }
  return (
    (job.status === "failed" || job.status === "stalled") &&
    job.attemptCount < job.maxAttempts
  );
}

/** The database verifies the saved completed operation before granting this once. */
export function isProviderOutputRecoveryCandidate(job: BackgroundJobRecord) {
  // Enable only after the reviewed recovery migration is installed. In
  // particular, do not advertise exhausted-job recovery on a schema without it.
  if (process.env.ENABLE_COMPLETED_PROVIDER_OUTPUT_RECOVERY !== "true") return false;
  const input = job.input;
  return job.jobType === "generate_hook_video" && job.status === "failed" &&
    Number.isInteger(job.attemptCount) && job.attemptCount >= 0 && job.attemptCount < 20 &&
    job.errorCode === "PROVIDER_OUTPUT_COLLECTION_FAILED" &&
    Boolean(input && typeof input === "object" && !Array.isArray(input) &&
      input.provider === "reapi" && ["seedance_2_5", "wan_3_0"].includes(String(input.model)) &&
      input.providerOutputRecovery === undefined);
}

export function getPublicBackgroundJob(job: BackgroundJobRecord) {
  const slot = job.jobType === "generate_image" && job.input && typeof job.input === "object" && !Array.isArray(job.input) ? readSlideshowGenerationSlot(job.input.slideshowGeneration) : null;
  const format = job.input && typeof job.input === "object" && !Array.isArray(job.input) ? job.input.exploreFormat : undefined;
  const hideWallTextFailureDetails = isWallTextJob(job.jobType);
  const errorCode = getPublicJobErrorCode(job);
  const retryable = isRetryableBackgroundJob(job);
  return {
    ...(slot ? { slideshowGeneration: slot } : {}),
    ...((job.jobType === "generate_hook_video" || job.jobType === "generate_image") ? { remixTextSource: remixSourceFromJob(job.input) } : {}),
    ...((job.jobType === "generate_hook_video" && (format === "hook" || format === "wall_text") || job.jobType === "generate_image" && format === "slideshow") ? { exploreFormat: format as "hook" | "wall_text" | "slideshow" } : {}),
    cancelRequestedAt: job.cancelRequestedAt,
    completedAt: job.completedAt,
    createdAt: job.createdAt,
    error:
      job.status === "failed" || job.status === "stalled"
        ? {
            code: hideWallTextFailureDetails
              ? "CONTENT_PREPARATION_UNAVAILABLE"
              : errorCode,
            message: hideWallTextFailureDetails
              ? "We’re handling content preparation automatically. No action is needed from you."
              : getSafeJobErrorMessage(errorCode, job.errorMessage, retryable, job.jobType),
            retryable,
          }
        : null,
    failedAt: job.failedAt,
    id: job.id,
    jobType: getCanonicalBackgroundJobType(job.jobType),
    output: job.output,
    outputReference: job.outputReference,
    progress: job.progress,
    projectId: job.projectId,
    queuedAt: job.queuedAt,
    stage: job.stage,
    startedAt: job.startedAt,
    status: job.status,
    updatedAt: job.updatedAt,
  } satisfies PublicBackgroundJob;
}

/**
 * Wall generation includes provider and content-quality diagnostics which are
 * useful to operations only. The public job contract must never reveal them.
 */
function isWallTextJob(jobType: BackgroundJobType) {
  return jobType === "wall_text_generation" ||
    jobType === "wall_text_content_plan_generation";
}

function getSafeJobErrorMessage(
  errorCode: string | null,
  errorMessage: string | null,
  retryable: boolean,
  jobType: BackgroundJobType,
) {
  if (
    errorCode === "PROVIDER_INSUFFICIENT_CREDITS" ||
    isProviderBalanceFailure(errorMessage)
  ) {
    if (jobType === "generate_image" || jobType === "image_generation") {
      return "The image provider's credit balance is too low to create these images. Contact support before starting a new generation.";
    }
    return "The video provider's credit balance is too low to create this video. Contact support before starting a new generation.";
  }

  switch (errorCode) {
    case "PROVIDER_REFERENCE_IMAGE_REJECTED":
      return "Your reference image was rejected by the video provider because it may contain a real person's face. No video was generated. Contact support about approved portrait references before submitting this image again.";
    case "PROVIDER_CONTENT_MODERATION":
      return "The model provider blocked this generation through content moderation. Review your prompt and reference media before starting a new generation.";
    case "provider_submission_uncertain":
      return "The provider could not confirm this request. Contact support to check its status before starting another generation to avoid a duplicate charge.";
    case "provider_operation_failed":
      return "The model provider could not complete this generation. This request cannot be resumed. Start a new generation, or contact support if it fails again.";
    case "provider_image_missing":
      return "The image provider did not return a usable image for this generation. Review your prompt and reference photos before starting a new generation.";
    case "portrait_stage_transient_error":
      return `Portrait preparation is temporarily unavailable. ${getRetryGuidance(retryable)}`;
    case "provider_submission_rejected":
      return `The generation provider is busy right now. ${getRetryGuidance(retryable)}`;
    case "audio_not_configured":
      return "Voice generation is not configured right now. Contact support before starting a new generation.";
    case "elevenlabs_error":
      return "Voice generation could not complete with the selected voice or script. Try another voice or review your script before starting a new generation.";
    case "request_not_submitted":
      return "This request could not be submitted with the selected settings or media. Review your inputs before starting a new generation.";
    case "request_not_submitted_retryable":
      return `The generation provider could not be reached before submitting your request. ${getRetryGuidance(retryable)}`;
    case "reapi_http_400":
    case "reapi_http_422":
    case "heygen_http_400":
    case "heygen_http_422":
      return "The video provider rejected this request's settings or reference media. Review your inputs before starting a new generation.";
    case "reapi_http_401":
    case "reapi_http_403":
    case "heygen_http_401":
    case "heygen_http_403":
      return "The video provider is currently unavailable due to a service authorization issue. Contact support before starting a new generation.";
    case "reapi_http_404":
    case "heygen_http_404":
      return "The video provider could not find the requested model or task. Start a new generation, or contact support if this repeats.";
    case "audio_error":
      return "Audio processing could not complete for this clip. Check the selected audio or script before starting a new generation.";
    case "audio_storage_error":
      return `The generated voiceover could not be saved to storage. ${getRetryGuidance(retryable)}`;
    case "explore_finish_invalid":
      return "This video edit request is no longer valid. Review your clips and settings before preparing the video again.";
    case "explore_finish_transcript_invalid":
      return "The caption transcript could not be validated for this video. Review the captions before trying again.";
    case "explore_finish_storage_error":
      return `The finished video could not be saved to storage. ${getRetryGuidance(retryable)}`;
    case "explore_schedule_finalization_pending":
      return `Your scheduled video is still being finalized. ${getRetryGuidance(retryable)}`;
    case "explore_finish_finalization_pending":
      return `Your finished video was rendered, but its final record is still pending. ${getRetryGuidance(retryable)}`;
    case "explore_finish_upload_uncertain":
      return `The finished video upload could not be confirmed. ${getRetryGuidance(retryable)}`;
    case "image_stage_persistence_pending":
      return `An intermediate image stage could not be saved yet. ${getRetryGuidance(retryable)}`;
    case "NO_AUDIO":
      return "No audio track was found in this video. Add speech audio before generating captions.";
    case "NO_SPEECH":
      return "No speech was detected in this video's audio. Your original video is unchanged.";
    case "SUBTITLE_LANGUAGE_UNSUPPORTED":
      return "Auto subtitles support English speech only.";
    case "SUBTITLE_DURATION_UNSUPPORTED":
      return "Auto subtitles support up to 60 seconds in total. Your video was not shortened.";
    case "FONT_UNAVAILABLE":
      return "The selected caption or overlay font is unavailable on the renderer. Choose another style or contact support.";
    case "PROVIDER_AUTH_FAILED":
    case "PROVIDER_KEY_MISSING":
      return "This generation provider is temporarily unavailable due to a server configuration issue. Contact support before starting a new generation.";
    case "TEXT_DOES_NOT_FIT":
      return "The text overlay is too long to fit cleanly inside the video frame. Shorten the text or adjust its layout before trying again.";
    case "PROVIDER_OUTPUT_COLLECTION_FAILED":
      return retryable
        ? "The provider finished your video, but we could not collect the result. Retry to recover the existing video."
        : "The provider finished your video, but we could not collect the result. Contact support to recover the existing video.";
    case "provider_operation_pending":
      return retryable
        ? "We could not recover the saved generation's result. Retry to check the existing request."
        : "We could not recover the saved generation's result. Contact support to check the existing request.";
    case "CANCELLED":
      return "This job was cancelled.";
    case "INPUT_INVALID":
      return "The job input is no longer valid.";
    case "OUTPUT_UPLOAD_FAILED":
    case "job_completion_persistence_failed":
      return `The generated output could not be saved. ${getRetryGuidance(retryable)}`;
    case "PROVIDER_TIMEOUT":
      return `The generation provider timed out. ${getRetryGuidance(retryable)}`;
    case "ELEVENLABS_TRANSIENT_ERROR":
      return `Voice generation is temporarily unavailable. ${getRetryGuidance(retryable)}`;
    case "QUEUE_DELIVERY_FAILED":
      return `The job could not be started. ${getRetryGuidance(retryable)}`;
    case "WORKER_STALLED":
      return `The job stopped responding. ${getRetryGuidance(retryable)}`;
    default:
      return `The job failed, but the cause could not be identified automatically. ${getRetryGuidance(retryable)}`;
  }
}

function getRetryGuidance(retryable: boolean) {
  return retryable
    ? "You can retry the job."
    : "This job cannot be retried. Contact support with this job's ID.";
}

function getPublicJobErrorCode(job: BackgroundJobRecord) {
  const code = job.errorCode || "JOB_FAILED";
  // OpenAI image submissions use this durable SDK error code. Keep historical
  // rejections understandable without exposing raw provider diagnostics.
  if (code === "moderation_blocked") return "PROVIDER_CONTENT_MODERATION";
  if (isKnownProviderBalanceFailure(code, null)) return "PROVIDER_INSUFFICIENT_CREDITS";
  // Older video workers persisted terminal provider errors as JOB_FAILED.
  // Recognize only known signatures; never publish arbitrary stored diagnostics.
  if (
    (code === "JOB_FAILED" || code === "provider_operation_failed" || code === "PROVIDER_CONTENT_MODERATION") &&
    (job.jobType === "generate_hook_video" || job.jobType === "video_generation")
  ) {
    if (isProviderImagePrivacyFailure(job.errorMessage)) {
      return "PROVIDER_REFERENCE_IMAGE_REJECTED";
    }
    if (code === "PROVIDER_CONTENT_MODERATION") return code;
    if (/^Runway task failed: .*\bblocked by .*content moderation system\b/i.test(job.errorMessage ?? "")) {
      return "PROVIDER_CONTENT_MODERATION";
    }
    if (/^Runway task (?:failed:|was cancelled\.)/i.test(job.errorMessage ?? "")) {
      return "provider_operation_failed";
    }
  }
  return code;
}

function isProviderImagePrivacyFailure(errorMessage: string | null) {
  // OpenRouter can wrap this upstream validation error in its message. Older
  // workers saved that message as JOB_FAILED. Only recognize the exact code in
  // a structured HTTP 400 response; never guess from a prompt or publish it.
  if (!errorMessage || errorMessage.length > 65_536) return false;
  const response = /^HTTP 400:\s*(\{[\s\S]*\})$/u.exec(errorMessage);
  if (!response) return false;
  try {
    const body: unknown = JSON.parse(response[1]);
    if (!body || typeof body !== "object" || Array.isArray(body)) return false;
    const error = (body as Record<string, unknown>).error;
    return Boolean(error && typeof error === "object" && !Array.isArray(error) &&
      (error as Record<string, unknown>).code === "InputImageSensitiveContentDetected.PrivacyInformation");
  } catch {
    return false;
  }
}

function isProviderBalanceFailure(errorMessage: string | null) {
  return isKnownProviderBalanceFailure(null, errorMessage);
}
