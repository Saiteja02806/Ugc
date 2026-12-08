import { logger } from "../logger.js";
import { automaticHookEdit, type AutomaticHookTextPlan } from "../lib/automatic-hook-text.js";
import { wallTextProfile } from "../lib/wall-initial-text-layout.js";
import { parseHookSourceTimeline, type HookSourceTimeline } from "../lib/hook-source-timeline.js";
import { generateAutomaticHookText } from "../lib/automatic-hook-text-worker.js";
import { getGenerationReferenceSoundtrack, isSilentExploreReference } from "../lib/explore-reference-soundtrack.js";
import { applyGeneratedReferenceAudio, silenceGeneratedVideo } from "../lib/explore-generated-reference-audio.js";
import { resolveOwnedPrivateMediaUrl } from "../lib/private-media.js";
import { AudioError } from "../lib/audio-contract.js";
import { probeAudio } from "../lib/audio-media.js";
import { downloadAudioToBuffer, downloadVideoToBuffer } from "../lib/download-video.js";
import {
  assertProviderOperationCanContinue,
  createGenerationRequestFingerprint,
  persistProviderSubmissionFailure,
  ProviderOperationTerminalError,
  ProviderRequestNotSubmittedError,
  ProviderSubmissionUncertainError,
  toProviderPollingRetry,
} from "../lib/generation-provider.js";
import { generateRunwayHookVideoBuffer } from "../lib/runway-video.js";
import { generateRunwaySeedanceVideoBuffer } from "../lib/runway-seedance-video.js";
import { generateRunwayWanVideoBuffer } from "../lib/runway-wan-video.js";
import { generateOpenRouterSeedanceVideoBuffer } from "../lib/openrouter-seedance-video.js";
import { generateOpenRouterWanVideoBuffer } from "../lib/openrouter-wan-video.js";
import { generateOpenRouterOmniVideoBuffer } from "../lib/openrouter-omni-video.js";
import { generateReapiVideoBuffer } from "../lib/reapi-video.js";
import {
  MOTION_CONTROL_MAX_SOURCE_SECONDS,
  MOTION_CONTROL_MIN_DRIVING_SECONDS,
  MOTION_CONTROL_MIN_SOURCE_SECONDS,
  extractMotionControlSceneFrame,
  generateReapiMotionControlSceneFrameBuffer,
  generateReapiMotionControlVideoBuffer,
  generateReapiTalkingHeadSceneFrameBuffer,
  generateReapiWallTextSceneFrameBuffer,
  padShortMotionControlVideo,
  trimMotionControlVideo,
} from "../lib/reapi-motion-control.js";
import {
  resolveTalkingHeadAutoStage2Prompt,
  type TalkingHeadAutoBusinessContext,
} from "../lib/talking-head-auto-prompt.js";
import {
  composeTalkingHeadAvatarSpokenScript,
  estimateTalkingHeadAvatarSpeechSeconds,
  generateTalkingHeadAvatarVideo,
  type SilentReactionCutoutModel,
  type TalkingHeadAvatarJobInput,
  type TalkingHeadDemoVideoModel,
} from "../lib/talking-head-avatar-job.js";
import type { CutoutTextOverlayBeat } from "../lib/talking-head-avatar-compositor.js";
import { parseOwnedVideoImages, type OwnedVideoImages } from "../lib/video-image-reference-contract.js";
import { resolveOwnedVideoImages } from "../lib/owned-video-images.js";
import { parseHookKeyframeGenerationReceipt, type HookKeyframeGenerationReceipt } from "../lib/hook-keyframe-generation-contract.js";
import { resolveHookVideoProvider } from "../lib/hook-video-provider.js";
import { isHookStartingFrameVideoModel, hookStartingFrameVideoDurations, hookStartingFrameVideoProvider, hookStartingFrameFaceReferenceLimit, hookStartingFrameFaceReferenceRoute } from "../lib/hook-starting-frame-video.js";
import { generateGeminiOmniVideoBuffer } from "../lib/gemini-omni-video.js";
import { generateKlingVideoBuffer } from "../lib/kling-video.js";
import { resumeLegacyHiggsfieldVideoBuffer } from "../lib/higgsfield-video.js";
import { getVideoPromptCharacterLimit } from "../lib/video-prompt-policy.js";
import { getStoredObject, uploadBufferToStorage } from "../lib/storage.js";
import {
  buildVideoGenerationPrompt,
  DEFAULT_HOOK_VIDEO_PROVIDER,
  hookVideoCameraStyles,
  hookVideoEmotions,
  hookVideoProviders,
  type HookVideoCameraStyle,
  type HookVideoEmotion,
  type HookVideoProvider,
} from "../lib/ugc-video-prompt.js";
import { assertGeneratedMp4 } from "../lib/video-output.js";
import { assertVideoEditDuration, readMp4DurationSeconds } from "../lib/video-reference-input.js";
import { shouldFallbackToRunway } from "../lib/video-provider-fallback.js";
import { generateVeoHookVideoBuffer } from "../lib/veo-video.js";
import { RetryableJobError } from "../retryable-job-error.js";
import type { BackgroundJobRow, Json } from "../types.js";
import type { WorkerJobContext, WorkerJobOutput } from "./index.js";

type TalkingHeadAutoSceneInput = {
  version: 1;
  referenceId: string;
  sourceSha256: string;
  frameSha256: string;
  sourceFrameUrl: string;
  script?: string;
  deliveryStyle?: string;
  referenceScenePrompt?: string;
  businessContext?: TalkingHeadAutoBusinessContext;
};

type WallTextAutoSceneInput = {
  version: 1;
  referenceId: string;
  sourceSha256: string;
  frameSha256: string;
  sourceFrameUrl: string;
};

type GenerateHookVideoBaseInput = {
  aspectRatio: HookVideoAspectRatio;
  avatarImageUrl?: string;
  referenceImageUrls: string[];
  ownedImageReferences?: OwnedVideoImages;
  referenceAudioUrls: string[];
  referenceAudioDurationSeconds: number[];
  resolution: HookVideoResolution;
  durationSeconds: number;
  hookIdea: string;
  model?: "google_omni" | "seedance_2_5" | "kling_3_0" | "kling_4_0" | "kling_motion_control" | "heygen_avatar_6" | "magi_2" | "wan_3_0" | "flux_3";
  motionControlSceneTimeSeconds?: number;
  talkingHeadAutoScene?: TalkingHeadAutoSceneInput;
  talkingHeadAvatar?: TalkingHeadAvatarJobInput;
  wallTextAutoScene?: WallTextAutoSceneInput;
  projectId: string;
  provider?: HookVideoProvider;
  referenceVideoDurationSeconds?: number;
  referenceVideoUrl?: string;
  referenceVideoMode?: "edit";
  generateAudio?: boolean;
  startingFrameImageUrl?: string;
  startingFrameAssetId?: string;
  startingFrameJobId?: string;
  startingFrameReceipt?: HookKeyframeGenerationReceipt;
  startingFrameSource?: "upload";
  hookSourceTimeline?: HookSourceTimeline;
  userId: string;
  videoId: string;
};

type GenerateHookVideoInput = GenerateHookVideoBaseInput &
  (
    | { promptMode: "direct" }
    | {
        cameraStyle: HookVideoCameraStyle;
        emotion: HookVideoEmotion;
        productDescription?: string;
        productName?: string;
        promptMode: "ugc_template";
      }
  );

const hookVideoAspectRatios = ["9:16", "16:9"] as const;
type HookVideoAspectRatio = (typeof hookVideoAspectRatios)[number];
const hookVideoResolutions = ["480p", "720p", "1080p"] as const;
type HookVideoResolution = (typeof hookVideoResolutions)[number];

const MAX_HOOK_LENGTH = 10_000;
const MAX_PRODUCT_NAME_LENGTH = 120;
const MAX_PRODUCT_DESCRIPTION_LENGTH = 500;

export function shouldSilenceGeneratedHookVideo(
  input: Pick<GenerateHookVideoBaseInput, "generateAudio" | "talkingHeadAvatar">,
): boolean {
  if (input.talkingHeadAvatar?.useSourceAudioMotion === true) return false;
  if (input.generateAudio !== false) return false;
  if (
    input.talkingHeadAvatar?.cutoutStyle === "silent_reaction" &&
    (input.talkingHeadAvatar.usePairedAudio === true ||
      input.talkingHeadAvatar.demoAudioMode === "original")
  ) {
    return false;
  }
  return true;
}

export function isTalkingHeadSourceAudioMotionDispatch(
  selectedProvider: HookVideoProvider,
  input: Pick<GenerateHookVideoBaseInput, "model" | "talkingHeadAvatar">,
): boolean {
  return Boolean(
    selectedProvider === "reapi" &&
      input.model === "kling_motion_control" &&
      input.talkingHeadAvatar &&
      input.talkingHeadAvatar.useSourceAudioMotion === true &&
      input.talkingHeadAvatar.mode !== "cutout",
  );
}

export function isSilentReactionCutoutDispatch(
  selectedProvider: HookVideoProvider,
  input: Pick<GenerateHookVideoBaseInput, "model" | "talkingHeadAvatar">,
): boolean {
  return (
    selectedProvider === "reapi" &&
    input.talkingHeadAvatar?.mode === "cutout" &&
    input.talkingHeadAvatar.cutoutStyle === "silent_reaction" &&
    (input.model === "wan_3_0" || input.model === "kling_3_0" || input.model === "seedance_2_5")
  );
}

export function isMagi2CutoutDispatch(
  selectedProvider: HookVideoProvider,
  input: Pick<GenerateHookVideoBaseInput, "model" | "talkingHeadAvatar">,
): boolean {
  return (
    selectedProvider === "reapi" &&
    input.model === "magi_2" &&
    input.talkingHeadAvatar?.mode === "cutout" &&
    input.talkingHeadAvatar.cutoutStyle !== "silent_reaction"
  );
}

export function isReapiDemoVideoDispatch(
  selectedProvider: HookVideoProvider,
  input: Pick<GenerateHookVideoBaseInput, "model" | "talkingHeadAvatar">,
): boolean {
  return Boolean(
    selectedProvider === "reapi" &&
      input.talkingHeadAvatar &&
      (input.talkingHeadAvatar.mode === "talk_demo" || input.talkingHeadAvatar.mode === "sandwich") &&
      input.talkingHeadAvatar.demoAudioMode === "original" &&
      (input.model === "seedance_2_5" || input.model === "wan_3_0" || input.model === "kling_4_0"),
  );
}

export function parseGenerateHookVideoInput(job: BackgroundJobRow): GenerateHookVideoInput {
  return getInput(job);
}

export async function runGenerateHookVideoJob(
  job: BackgroundJobRow,
  context: WorkerJobContext,
): Promise<WorkerJobOutput> {
  // Validate the video input before any text provider call. Only admitted jobs carry this plan.
  const input = getInput(job);
  const raw = isJsonObject(job.input_json) ? job.input_json.automaticHookText : null;
  if (!raw) return runGenerateHookVideo(job, context);
  const plan = raw as unknown as AutomaticHookTextPlan;
  if (job.user_id !== input.userId || plan.version !== 1 || !["hook", "wall_text"].includes(plan.source?.format) || plan.source.status !== "ready" ||
      !isJsonObject(job.input_json) || job.input_json.exploreFormat !== plan.source.format || plan.source.referenceId !== job.input_json.referenceId ||
      plan.source.format === "wall_text" && (input.hookSourceTimeline !== undefined || !plan.wallLayout))
    throw new ProviderRequestNotSubmittedError("The automatic Hook text source could not be verified.");
  if (plan.source.format === "wall_text" && (input.aspectRatio !== "9:16" ||
      JSON.stringify(wallTextProfile(plan.source.referenceId, plan.source.sourceSha256)) !== JSON.stringify(plan.wallLayout)))
    throw new ProviderRequestNotSubmittedError("The automatic Wall text layout could not be verified.");
  const text = generateAutomaticHookText(job.user_id!, plan).catch((error) => {
    logger.warn("Automatic hook text generation failed; falling back to needs_review.", {
      jobId: job.id,
      requestKey: plan.requestKey,
      format: plan.source.format,
      referenceId: plan.source.referenceId,
      error,
    });
    return null;
  });
  try {
    const output = await runGenerateHookVideo(job, context);
    const copy = await text;
    try {
      if (!copy) throw new Error("Automatic text needs review.");
      const editing = automaticHookEdit(copy, plan, input.hookSourceTimeline ? input.hookSourceTimeline.trimEndMs / 1000 : Number(output.durationSeconds), String(output.ratio));
      return { ...output, automaticHookText: { version: 1, requestKey: plan.requestKey, status: "ready", editing: editing as unknown as Json } };
    } catch {
      return { ...output, automaticHookText: { version: 1, requestKey: plan.requestKey, status: "needs_review" } };
    }
  } finally {
    // Keep the durable text receipt alive even when the video provider asks the job to poll again.
    await text;
  }
}

async function runGenerateHookVideo(
  job: BackgroundJobRow,
  context: WorkerJobContext,
): Promise<WorkerJobOutput> {
  const input = getInput(job);
  const recoveryInput = isJsonObject(job.input_json) ? job.input_json : undefined;
  const collectionOnly = recoveryInput?.providerOutputRecovery !== undefined;
  if (collectionOnly) {
    const operation = await context.store.getGenerationProviderOperation({ jobId: job.id, operationKey: "primary-reapi" });
    if (recoveryInput?.providerOutputRecovery !== "collection-only-v1" || input.provider !== "reapi" ||
        !["seedance_2_5", "wan_3_0", "kling_3_0", "kling_4_0", "kling_motion_control", "google_omni", "flux_3"].includes(input.model ?? "") ||
        operation?.provider !== "reapi" || !operation.provider_operation_id ||
        !["provider_succeeded", "output_persisted"].includes(operation.status)) {
      throw new ProviderOperationTerminalError("The saved completed provider task could not be verified. No new generation was submitted.");
    }
  }
  const prompt = buildVideoGenerationPrompt(input);
  const referenceSoundtrack = input.generateAudio === undefined ? getGenerationReferenceSoundtrack(isJsonObject(job.input_json) ? job.input_json : {}) : null;
  const outputKey = `videos/hooks/${input.userId}/${input.projectId}/${input.videoId}.mp4`;
  const existingOutput = await getStoredObject(outputKey);

  if (existingOutput) {
    const persistedOperation =
      Boolean(input.talkingHeadAvatar)
        ? await context.store.getGenerationProviderOperation({
            jobId: job.id,
            operationKey: "th-avatar-clip-1",
          })
        : input.model === "kling_motion_control" || Boolean(input.talkingHeadAutoScene) || Boolean(input.wallTextAutoScene)
        ? await context.store.getGenerationProviderOperation({
            jobId: job.id,
            operationKey: "primary-reapi",
          })
        : await context.store.getLatestPersistedGenerationOperation(job.id);
    const persistedProvider = persistedOperation?.provider;
    const persistedDurationSeconds =
      (input.referenceVideoMode || input.model === "kling_motion_control" || Boolean(input.talkingHeadAvatar)) &&
      isJsonObject(persistedOperation?.metadata) &&
      typeof persistedOperation.metadata.durationSeconds === "number"
        ? persistedOperation.metadata.durationSeconds
        : input.model === "kling_motion_control" &&
            typeof input.referenceVideoDurationSeconds === "number"
          ? input.referenceVideoDurationSeconds
          : undefined;

    const persistedPrompt =
      isJsonObject(persistedOperation?.metadata) &&
      typeof persistedOperation.metadata.stage2Prompt === "string" &&
      persistedOperation.metadata.stage2Prompt.trim()
        ? persistedOperation.metadata.stage2Prompt
        : undefined;

    return buildOutput({
      bufferSize: undefined,
      input,
      provider:
        (persistedProvider === "gemini" ||
        persistedProvider === "heygen" ||
        persistedProvider === "runway" ||
        persistedProvider === "veo" ||
        persistedProvider === "higgsfield" || persistedProvider === "openrouter" || persistedProvider === "reapi"
          ? persistedProvider
          : undefined) ??
        input.provider ??
        DEFAULT_HOOK_VIDEO_PROVIDER,
      uploaded: existingOutput,
      outputDurationSeconds: persistedDurationSeconds,
      finalPrompt: persistedPrompt,
      referenceSoundtrack,
    });
  }

  await context.checkpoint({
    stage: "waiting_for_video_provider",
    status: "waiting_external_service",
  });
  const generated = await generateWithFallback(job, context, input, prompt);
  await context.checkpoint({
    progress: 80,
    stage: "validating_video_output",
    status: "processing",
  });
  let buffer = assertGeneratedMp4(generated.buffer);
  if (shouldSilenceGeneratedHookVideo(input)) {
    await context.checkpoint({ progress: 85, stage: "applying_silence", status: "processing" });
    buffer = assertGeneratedMp4(await silenceGeneratedVideo(buffer));
  } else if (referenceSoundtrack) {
    await context.checkpoint({ progress: 85, stage: "applying_reference_audio", status: "processing" });
    buffer = assertGeneratedMp4(await applyGeneratedReferenceAudio(buffer, referenceSoundtrack));
  }
  const { provider } = generated;
  let outputDurationSeconds: number | undefined =
    "actualDurationSeconds" in generated && typeof generated.actualDurationSeconds === "number"
      ? generated.actualDurationSeconds
      : undefined;
  if (input.referenceVideoMode === "edit") {
    try {
      outputDurationSeconds = assertVideoEditDuration(buffer, input.referenceVideoDurationSeconds!);
    } catch (cause) {
      const error = new ProviderOperationTerminalError(cause instanceof Error ? cause.message : "The reference duration could not be preserved.");
      await context.store.markGenerationProviderFailed({ jobId: job.id, operationKey: generated.operationKey,
        errorCode: error.code, errorMessage: error.message, retryAllowed: false });
      throw error;
    }
  }

  logger.info("Hook video generated", {
    bufferSize: buffer.length,
    provider,
    videoId: input.videoId,
  });

  await context.checkpoint({
    progress: 90,
    stage: "uploading_video",
    status: "uploading_output",
  });
  const uploaded = await uploadBufferToStorage({
    buffer,
    cacheControl: "public, max-age=31536000, immutable",
    contentType: "video/mp4",
    key: outputKey,
  });
  const completedOperation = provider === "heygen" || provider === "openrouter" || provider === "reapi"
    ? await context.store.getGenerationProviderOperation({ jobId: job.id, operationKey: generated.operationKey })
    : null;
  await context.store.markGenerationOutputPersisted({
    jobId: job.id,
    metadata: {
      ...(completedOperation && isJsonObject(completedOperation.metadata) ? completedOperation.metadata : {}),
      durationSeconds: outputDurationSeconds ?? getOutputDurationSeconds(input, provider),
      provider,
      ratio: input.aspectRatio,
      ...(input.talkingHeadAvatar?.variantLabel ? { variantLabel: input.talkingHeadAvatar.variantLabel } : {}),
      ...(input.talkingHeadAvatar?.variantAngle ? { variantAngle: input.talkingHeadAvatar.variantAngle } : {}),
    },
    operationKey: generated.operationKey,
    outputReference: uploaded.key,
    outputUrl: uploaded.url,
  });
  await context.checkpoint({
    progress: 98,
    stage: "finalizing_video",
    status: "processing",
  });

  const finalPrompt =
    "finalPrompt" in generated && typeof generated.finalPrompt === "string"
      ? generated.finalPrompt
      : undefined;

  return buildOutput({
    bufferSize: buffer.length,
    input,
    provider,
    uploaded,
    outputDurationSeconds,
    finalPrompt,
    referenceSoundtrack,
  });
}

async function generateWithFallback(
  job: BackgroundJobRow,
  context: WorkerJobContext,
  input: GenerateHookVideoInput,
  prompt: string,
) {
  const legacyOperation = input.model === "seedance_2_5" || input.provider === "higgsfield"
    ? await context.store.getGenerationProviderOperation({ jobId: job.id, operationKey: "primary-higgsfield" })
    : null;
  const selectedProvider = resolveHookVideoProvider(input, legacyOperation);
  const legacyGoogleOmni = input.model === "google_omni" && selectedProvider === "gemini";
  if (input.startingFrameImageUrl && !legacyGoogleOmni && selectedProvider !== hookStartingFrameVideoProvider(input.model)) {
    throw new ProviderRequestNotSubmittedError("Starting-frame animation cannot change its saved model/provider route.");
  }
  if (input.model === "wan_3_0" && selectedProvider !== "runway" && selectedProvider !== "reapi" && (input.referenceVideoUrl || input.referenceAudioUrls.length)) {
    throw new ProviderRequestNotSubmittedError("This saved WAN 3.0 request cannot use audio or video references. Start a new generation with your references.");
  }
  if (input.referenceAudioUrls.length && input.model !== "seedance_2_5" && input.model !== "wan_3_0" && input.model !== "magi_2" && selectedProvider !== "higgsfield") {
    throw new ProviderRequestNotSubmittedError("Choose MAGI-2, WAN 3.0, or Seedance 2.5 to use audio references.");
  }

  if (selectedProvider === "higgsfield") {
    return generateWithProvider(job, context, "higgsfield", "primary", input, prompt);
  }

  const isSourceAudioMotionRoute = isTalkingHeadSourceAudioMotionDispatch(selectedProvider, input);

  if (selectedProvider === "reapi" && input.model === "kling_motion_control" && !isSourceAudioMotionRoute) {
    return generateMotionControlHookVideo(job, context, input, prompt);
  }

  const isAvatar6Route =
    (selectedProvider === "heygen" || selectedProvider === "openrouter") &&
    input.model === "heygen_avatar_6" &&
    Boolean(input.talkingHeadAvatar);
  const isSilentReactionRoute = isSilentReactionCutoutDispatch(selectedProvider, input);
  const isMagi2CutoutRoute = isMagi2CutoutDispatch(selectedProvider, input);
  const isReapiDemoVideoRoute = isReapiDemoVideoDispatch(selectedProvider, input);

  if ((isAvatar6Route || isSilentReactionRoute || isMagi2CutoutRoute || isReapiDemoVideoRoute || isSourceAudioMotionRoute) && input.talkingHeadAvatar) {
    let cachedPhotos: string[] | undefined;
    const ensureResolvedPhotos = async () => {
      if (!cachedPhotos) {
        cachedPhotos = input.ownedImageReferences
          ? await resolveOwnedVideoImages(input.ownedImageReferences, job.user_id ?? "")
          : await Promise.all(
              input.referenceImageUrls.map((url) =>
                resolveOwnedPrivateMediaUrl(url, job.user_id ?? ""),
              ),
            );
      }
      return cachedPhotos;
    };
    const avatarPayload: TalkingHeadAvatarJobInput = isSilentReactionRoute
      ? {
          ...input.talkingHeadAvatar,
          reactionModel: input.model as SilentReactionCutoutModel,
        }
      : input.talkingHeadAvatar;
    return generateTalkingHeadAvatarVideo({
      job,
      context,
      userId: input.userId,
      projectId: input.projectId,
      videoId: input.videoId,
      aspectRatio: input.aspectRatio,
      referenceImageUrls: input.referenceImageUrls,
      avatar: avatarPayload,
      videoProvider: selectedProvider as "heygen" | "openrouter" | "reapi",
      ...(isReapiDemoVideoRoute || isMagi2CutoutRoute
        ? {
            videoModel: input.model as TalkingHeadDemoVideoModel,
            resolution: input.resolution,
            referenceAudioUrls: input.referenceAudioUrls,
            referenceAudioDurationSeconds: input.referenceAudioDurationSeconds,
          }
        : {}),
      ensureResolvedPhotos,
    });
  }

  if (selectedProvider === "reapi" && input.talkingHeadAutoScene) {
    return generateTalkingHeadAutoSceneVideo(job, context, input, prompt);
  }

  if (selectedProvider === "reapi" && input.wallTextAutoScene) {
    return generateWallTextAutoSceneVideo(job, context, input, prompt);
  }

  if (selectedProvider === "openrouter" || selectedProvider === "reapi") {
    return generateWithProvider(job, context, selectedProvider, "primary", input, prompt);
  }

  if (input.referenceVideoMode === "edit") {
    return generateWithProvider(job, context, "gemini", "primary", input, prompt);
  }

  if (input.referenceVideoUrl) {
    return generateWithProvider(
      job,
      context,
      "runway",
      "primary",
      input,
      prompt,
    );
  }

  if (selectedProvider === "gemini") {
    return generateWithProvider(job, context, "gemini", "primary", input, prompt);
  }

  if (selectedProvider === "runway") {
    return generateWithProvider(
      job,
      context,
      "runway",
      "primary",
      input,
      prompt,
    );
  }

  try {
    return await generateWithProvider(
      job,
      context,
      "veo",
      "primary",
      input,
      prompt,
    );
  } catch (veoError) {
    const veoErrorMessage = getErrorMessage(veoError);

    if (
      veoError instanceof ProviderSubmissionUncertainError ||
      veoError instanceof RetryableJobError
    ) {
      throw veoError;
    }

    if (!shouldFallbackToRunway(veoError)) {
      logger.error("Veo hook video generation failed; fallback not eligible", {
        error: veoErrorMessage,
        videoId: input.videoId,
      });

      throw new Error(`Veo failed: ${veoErrorMessage}`);
    }

    logger.warn("Veo hook video generation failed; trying Runway fallback", {
      error: veoErrorMessage,
      videoId: input.videoId,
    });

    try {
      return await generateWithProvider(
        job,
        context,
        "runway",
        "fallback",
        input,
        prompt,
      );
    } catch (runwayError) {
      throw new Error(
        `Veo failed: ${veoErrorMessage}. Runway fallback failed: ${
          runwayError instanceof Error
            ? runwayError.message
            : String(runwayError)
        }`,
      );
    }
  }
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function generateMotionControlHookVideo(
  job: BackgroundJobRow,
  context: WorkerJobContext,
  input: GenerateHookVideoInput,
  prompt: string,
) {
  const primaryOperationKey = "primary-reapi";
  const sceneOperationKey = "motion-scene-frame-reapi";
  const collectionOnly =
    isJsonObject(job.input_json) && job.input_json.providerOutputRecovery !== undefined;
  const existingPrimary = await context.store.getGenerationProviderOperation({
    jobId: job.id,
    operationKey: primaryOperationKey,
  });
  const primaryAlreadySubmitted = Boolean(
    existingPrimary && (existingPrimary.provider_operation_id || existingPrimary.output_url),
  );

  let resolvedSourceVideoUrl: string | undefined;
  let sourceVideoBuffer: Buffer | undefined;
  let sourceDurationSeconds = input.referenceVideoDurationSeconds;
  let sceneFrameUrl = "";
  let drivingVideoUrl = "";

  const ensureSourceVideoUrl = async () => {
    if (!resolvedSourceVideoUrl) {
      if (!input.referenceVideoUrl) {
        throw new ProviderRequestNotSubmittedError("Kling Motion Control requires a source video.");
      }
      resolvedSourceVideoUrl = await resolveOwnedPrivateMediaUrl(
        input.referenceVideoUrl,
        job.user_id ?? "",
      );
    }
    return resolvedSourceVideoUrl;
  };

  const ensureSourceVideoBuffer = async () => {
    if (!sourceVideoBuffer) {
      const url = await ensureSourceVideoUrl();
      sourceVideoBuffer = await downloadVideoToBuffer(url, {
        maxBytes: 250 * 1024 * 1024,
        redirect: "error",
      });
      if (sourceDurationSeconds === undefined) {
        sourceDurationSeconds = readMp4DurationSeconds(sourceVideoBuffer);
      }
    }
    return sourceVideoBuffer;
  };

  if (!primaryAlreadySubmitted && !collectionOnly) {
    // Stage 1: Automatic identity-swapped scene frame (Nano Banana 2.1 2k).
    const sceneKey = `videos/hooks/${input.userId}/${input.projectId}/${input.videoId}/motion-scene-frame.png`;
    const existingScene = await getStoredObject(sceneKey);
    if (existingScene) {
      sceneFrameUrl = existingScene.url;
    } else {
      const existingSceneOp = await context.store.getGenerationProviderOperation({
        jobId: job.id,
        operationKey: sceneOperationKey,
      });
      const sceneAlreadySubmitted = Boolean(
        existingSceneOp?.provider_operation_id &&
          ["submitted", "provider_succeeded", "output_persisted"].includes(
            existingSceneOp.status,
          ),
      );
      // Prepare source PNG frame and signed influencer photo URLs BEFORE
      // reserving the provider operation so a local FFmpeg or GCS blip never
      // marks an unsubmitted ReAPI operation as submission_uncertain.
      let sourceFrameUrl = "";
      let resolvedPhotos = input.referenceImageUrls;
      if (!sceneAlreadySubmitted) {
        await context.checkpoint({
          progress: 15,
          stage: "preparing_motion_scene_frame",
          status: "processing",
        });
        const rawSourceKey = `videos/hooks/${input.userId}/${input.projectId}/${input.videoId}/motion-source-frame.png`;
        const existingRawSource = await getStoredObject(rawSourceKey);
        if (existingRawSource) {
          sourceFrameUrl = existingRawSource.url;
        } else {
          const videoBytes = await ensureSourceVideoBuffer();
          const framePng = await extractMotionControlSceneFrame(
            videoBytes,
            input.motionControlSceneTimeSeconds ?? 0,
            sourceDurationSeconds,
          );
          const uploadedRawFrame = await uploadBufferToStorage({
            buffer: framePng,
            cacheControl: "public, max-age=31536000, immutable",
            contentType: "image/png",
            key: rawSourceKey,
          });
          sourceFrameUrl = uploadedRawFrame.url;
        }
        resolvedPhotos = input.ownedImageReferences
          ? await resolveOwnedVideoImages(input.ownedImageReferences, job.user_id ?? "")
          : await Promise.all(
              input.referenceImageUrls.map((url) =>
                resolveOwnedPrivateMediaUrl(url, job.user_id ?? ""),
              ),
            );
      }

      const sceneFingerprint = createGenerationRequestFingerprint({
        stage: "motion_scene_frame",
        aspectRatio: input.aspectRatio,
        model: input.model ?? null,
        prompt,
        provider: "reapi",
        referenceImageUrls: input.referenceImageUrls,
        ...(input.ownedImageReferences
          ? { ownedImageReferences: input.ownedImageReferences }
          : {}),
        referenceVideoUrl: input.referenceVideoUrl ?? null,
        motionControlSceneTimeSeconds: input.motionControlSceneTimeSeconds ?? 0,
        videoId: input.videoId,
      });
      const sceneReservation = await context.store.reserveGenerationProviderOperation({
        jobId: job.id,
        metadata: { role: "motion_scene_frame" },
        operationKey: sceneOperationKey,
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
          progress: 25,
          stage: "waiting_for_scene_frame_provider",
          status: "waiting_external_service",
        });
        const swapped = await generateReapiMotionControlSceneFrameBuffer({
          sourceFrameUrl,
          referenceImageUrls: resolvedPhotos,
          aspectRatio: input.aspectRatio,
          userInstructions: prompt,
          providerOperationId: sceneOperationId,
          providerOutputUrl: sceneOutputUrl,
          onOperationCreated: async (operationId) => {
            await context.store.markGenerationProviderSubmitted({
              jobId: job.id,
              operationKey: sceneOperationKey,
              providerOperationId: operationId,
            });
            sceneSubmitted = true;
          },
          onOperationSucceeded: async (operationId, outputUrl, usage) => {
            await context.store.markGenerationProviderSucceeded({
              jobId: job.id,
              metadata: {
                provider: "reapi",
                role: "motion_scene_frame",
                ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
                ...(usage?.generationId ? { generationId: usage.generationId } : {}),
              },
              operationKey: sceneOperationKey,
              outputUrl,
              providerOperationId: operationId,
            });
          },
        });
        const uploadedScene = await uploadBufferToStorage({
          buffer: swapped.buffer,
          cacheControl: "public, max-age=31536000, immutable",
          contentType: swapped.contentType,
          key: sceneKey,
        });
        await context.store.markGenerationOutputPersisted({
          jobId: job.id,
          metadata: { provider: "reapi", role: "motion_scene_frame" },
          operationKey: sceneOperationKey,
          outputReference: uploadedScene.key,
          outputUrl: uploadedScene.url,
        });
        sceneFrameUrl = uploadedScene.url;
      } catch (error) {
        if (error instanceof ProviderOperationTerminalError) {
          await context.store.markGenerationProviderFailed({
            errorCode: error.code,
            errorMessage: error.message,
            jobId: job.id,
            operationKey: sceneOperationKey,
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
          operationKey: sceneOperationKey,
          store: context.store,
        });
      }
    }

    // Prepare driving video: pad <3s clips to 3.10s so ReAPI Kling Motion Control accepts them.
    if (sourceDurationSeconds === undefined) {
      await ensureSourceVideoBuffer();
    }
    if (
      typeof sourceDurationSeconds === "number" &&
      sourceDurationSeconds < MOTION_CONTROL_MIN_DRIVING_SECONDS
    ) {
      const keepAudio = input.generateAudio === true;
      const paddedKey = `videos/hooks/${input.userId}/${input.projectId}/${input.videoId}/${keepAudio ? "motion-driving-padded-audio" : "motion-driving-padded"}.mp4`;
      const existingPadded = await getStoredObject(paddedKey);
      if (existingPadded) {
        drivingVideoUrl = existingPadded.url;
      } else {
        const videoBytes = await ensureSourceVideoBuffer();
        const paddedBytes = await padShortMotionControlVideo(
          videoBytes,
          sourceDurationSeconds,
          undefined,
          keepAudio,
        );
        const uploadedPadded = await uploadBufferToStorage({
          buffer: paddedBytes,
          cacheControl: "public, max-age=31536000, immutable",
          contentType: "video/mp4",
          key: paddedKey,
        });
        drivingVideoUrl = uploadedPadded.url;
      }
    } else {
      drivingVideoUrl = await ensureSourceVideoUrl();
    }
  }

  // Stage 2: Kling v2.6 Motion Control video generation (crash-safe submit-once + recovery).
  const requestFingerprint = createGenerationRequestFingerprint({
    aspectRatio: input.aspectRatio,
    durationSeconds: input.durationSeconds,
    model: input.model ?? null,
    prompt,
    provider: "reapi",
    resolution: input.resolution,
    referenceImageUrl: input.avatarImageUrl,
    referenceImageUrls: input.referenceImageUrls,
    ...(input.ownedImageReferences ? { ownedImageReferences: input.ownedImageReferences } : {}),
    referenceVideoDurationSeconds: input.referenceVideoDurationSeconds ?? null,
    referenceVideoUrl: input.referenceVideoUrl ?? null,
    ...(input.generateAudio !== undefined ? { generateAudio: input.generateAudio } : {}),
    ...(input.motionControlSceneTimeSeconds !== undefined
      ? { motionControlSceneTimeSeconds: input.motionControlSceneTimeSeconds }
      : {}),
    videoId: input.videoId,
  });
  const reservation = await context.store.reserveGenerationProviderOperation({
    jobId: job.id,
    metadata: { role: "primary" },
    operationKey: primaryOperationKey,
    provider: "reapi",
    requestFingerprint,
  });
  const action = assertProviderOperationCanContinue(reservation);
  if (
    collectionOnly &&
    (action !== "resume" ||
      !["provider_succeeded", "output_persisted"].includes(reservation.operation.status))
  ) {
    throw new ProviderOperationTerminalError(
      "Collection recovery cannot submit a new provider generation.",
    );
  }
  let operationSubmitted = action === "resume";
  const providerOperationId =
    action === "resume" ? reservation.operation.provider_operation_id ?? undefined : undefined;
  const providerOutputUrl =
    action === "resume" ? reservation.operation.output_url ?? undefined : undefined;

  try {
    await context.checkpoint({
      progress: 50,
      stage: "waiting_for_video_provider",
      status: "waiting_external_service",
    });
    let videoBuffer = await generateReapiMotionControlVideoBuffer({
      sceneFrameUrl,
      drivingVideoUrl,
      generateAudio: input.generateAudio ?? false,
      userInstructions: prompt,
      providerOperationId,
      providerOutputUrl,
      onOperationCreated: async (operationId) => {
        await context.store.markGenerationProviderSubmitted({
          jobId: job.id,
          operationKey: primaryOperationKey,
          providerOperationId: operationId,
        });
        operationSubmitted = true;
      },
      onOperationSucceeded: async (operationId, outputUrl, usage) => {
        await context.store.markGenerationProviderSucceeded({
          jobId: job.id,
          metadata: {
            provider: "reapi",
            role: "primary",
            ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
            ...(usage?.generationId ? { generationId: usage.generationId } : {}),
          },
          operationKey: primaryOperationKey,
          outputUrl,
          providerOperationId: operationId,
        });
      },
    });

    const trimTargetSeconds = input.referenceVideoDurationSeconds ?? sourceDurationSeconds;
    if (
      typeof trimTargetSeconds === "number" &&
      trimTargetSeconds > 0 &&
      trimTargetSeconds < MOTION_CONTROL_MIN_DRIVING_SECONDS
    ) {
      await context.checkpoint({
        progress: 82,
        stage: "trimming_motion_video",
        status: "processing",
      });
      videoBuffer = await trimMotionControlVideo(videoBuffer, trimTargetSeconds);
    }

    let actualDurationSeconds: number | undefined;
    try {
      actualDurationSeconds = readMp4DurationSeconds(videoBuffer);
    } catch {
      actualDurationSeconds = trimTargetSeconds ?? input.durationSeconds;
    }

    return {
      buffer: videoBuffer,
      operationKey: primaryOperationKey,
      provider: "reapi" as const,
      actualDurationSeconds,
    };
  } catch (error) {
    if (error instanceof ProviderOperationTerminalError) {
      await context.store.markGenerationProviderFailed({
        errorCode: error.code,
        errorMessage: error.message,
        jobId: job.id,
        operationKey: primaryOperationKey,
        retryAllowed: false,
      });
      throw error;
    }
    if (operationSubmitted || providerOperationId) {
      throw toProviderPollingRetry(error);
    }
    return persistProviderSubmissionFailure({
      error,
      jobId: job.id,
      operationKey: primaryOperationKey,
      store: context.store,
    });
  }
}

async function generateTalkingHeadAutoSceneVideo(
  job: BackgroundJobRow,
  context: WorkerJobContext,
  input: GenerateHookVideoInput,
  prompt: string,
) {
  const autoScene = input.talkingHeadAutoScene;
  if (!autoScene) {
    throw new ProviderRequestNotSubmittedError(
      "Talking Head automatic scene generation is missing its source frame details.",
    );
  }
  const primaryOperationKey = "primary-reapi";
  const sceneOperationKey = "talking-head-scene-frame-reapi";
  const collectionOnly =
    isJsonObject(job.input_json) && job.input_json.providerOutputRecovery !== undefined;
  const existingPrimary = await context.store.getGenerationProviderOperation({
    jobId: job.id,
    operationKey: primaryOperationKey,
  });
  const primaryAlreadySubmitted = Boolean(
    existingPrimary && (existingPrimary.provider_operation_id || existingPrimary.output_url),
  );

  const existingSceneOp = await context.store.getGenerationProviderOperation({
    jobId: job.id,
    operationKey: sceneOperationKey,
  });
  const savedPromptMeta =
    isJsonObject(existingPrimary?.metadata) &&
    typeof existingPrimary.metadata.stage2Prompt === "string" &&
    existingPrimary.metadata.stage2Prompt.trim()
      ? existingPrimary.metadata
      : isJsonObject(existingSceneOp?.metadata) &&
          typeof existingSceneOp.metadata.stage2Prompt === "string" &&
          existingSceneOp.metadata.stage2Prompt.trim()
        ? existingSceneOp.metadata
        : undefined;
  const savedStage2Prompt =
    savedPromptMeta && typeof savedPromptMeta.stage2Prompt === "string"
      ? savedPromptMeta.stage2Prompt
      : undefined;
  const savedStage2PromptSource: "llm" | "fallback" | undefined =
    savedPromptMeta?.stage2PromptSource === "llm"
      ? "llm"
      : savedPromptMeta?.stage2PromptSource === "fallback"
        ? "fallback"
        : undefined;
  const savedStage2PromptModel =
    savedPromptMeta && typeof savedPromptMeta.stage2PromptModel === "string"
      ? savedPromptMeta.stage2PromptModel
      : undefined;

  let sceneFrameUrl = "";
  let stage2Prompt = savedStage2Prompt ?? prompt;
  let stage2PromptSource: "llm" | "fallback" = savedStage2PromptSource ?? "fallback";
  let stage2PromptModel: string | undefined = savedStage2PromptModel;
  let resolvedPhotos: string[] | undefined;
  let resolvedAudioUrls = input.referenceAudioUrls;
  let resolvedAudioDurations = input.referenceAudioDurationSeconds;

  const ensureResolvedPhotos = async () => {
    if (!resolvedPhotos) {
      resolvedPhotos = input.ownedImageReferences
        ? await resolveOwnedVideoImages(input.ownedImageReferences, job.user_id ?? "")
        : await Promise.all(
            input.referenceImageUrls.map((url) =>
              resolveOwnedPrivateMediaUrl(url, job.user_id ?? ""),
            ),
          );
    }
    return resolvedPhotos;
  };

  if (!primaryAlreadySubmitted && !collectionOnly) {
    // Stage 1: Automatic identity-swapped & cleaned scene frame (Nano Banana 2.1 2k),
    // running in parallel with the lightweight personalized Stage 2 performance prompt builder.
    const sceneKey = `videos/hooks/${input.userId}/${input.projectId}/${input.videoId}/talking-head-scene-frame.png`;

    const promptPromise = savedStage2Prompt
      ? Promise.resolve({
          prompt: savedStage2Prompt,
          source: savedStage2PromptSource ?? ("fallback" as const),
          model: savedStage2PromptModel,
        })
      : autoScene.script?.trim()
        ? resolveTalkingHeadAutoStage2Prompt({
            referenceId: autoScene.referenceId,
            referenceScenePrompt: autoScene.referenceScenePrompt,
            script: autoScene.script,
            durationSeconds: input.durationSeconds,
            generateAudio: input.generateAudio ?? true,
            voiceReference: input.referenceAudioUrls.length === 1,
            identityPhotoCount: input.referenceImageUrls.length,
            deliveryStyle: autoScene.deliveryStyle,
            businessContext: autoScene.businessContext,
          })
        : Promise.resolve({
            prompt,
            source: "fallback" as const,
            model: undefined,
          });

    const existingScene = await getStoredObject(sceneKey);
    if (existingScene) {
      sceneFrameUrl = existingScene.url;
      const resolvedPromptResult = await promptPromise;
      stage2Prompt = resolvedPromptResult.prompt;
      stage2PromptSource = resolvedPromptResult.source;
      stage2PromptModel = resolvedPromptResult.model;
    } else {
      const sceneAlreadySubmitted = Boolean(
        existingSceneOp?.provider_operation_id &&
          ["submitted", "provider_succeeded", "output_persisted"].includes(
            existingSceneOp.status,
          ),
      );
      // Resolve signed influencer photos BEFORE reserving the Stage 1 provider
      // operation so a local storage/signing issue never poisons the reservation.
      let stage1Photos = input.referenceImageUrls;
      if (!sceneAlreadySubmitted) {
        await context.checkpoint({
          progress: 15,
          stage: "preparing_talking_head_scene_frame",
          status: "processing",
        });
        stage1Photos = await ensureResolvedPhotos();
      }

      const sceneFingerprint = createGenerationRequestFingerprint({
        stage: "talking_head_scene_frame",
        aspectRatio: input.aspectRatio,
        model: input.model ?? null,
        provider: "reapi",
        referenceImageUrls: input.referenceImageUrls,
        ...(input.ownedImageReferences
          ? { ownedImageReferences: input.ownedImageReferences }
          : {}),
        talkingHeadAutoScene: autoScene,
        videoId: input.videoId,
      });
      const sceneReservation = await context.store.reserveGenerationProviderOperation({
        jobId: job.id,
        metadata: { role: "talking_head_scene_frame" },
        operationKey: sceneOperationKey,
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
          progress: 25,
          stage: "waiting_for_scene_frame_provider",
          status: "waiting_external_service",
        });
        const swapped = await generateReapiTalkingHeadSceneFrameBuffer({
          sourceFrameUrl: autoScene.sourceFrameUrl,
          referenceImageUrls: stage1Photos,
          aspectRatio: input.aspectRatio,
          providerOperationId: sceneOperationId,
          providerOutputUrl: sceneOutputUrl,
          onOperationCreated: async (operationId) => {
            await context.store.markGenerationProviderSubmitted({
              jobId: job.id,
              operationKey: sceneOperationKey,
              providerOperationId: operationId,
            });
            sceneSubmitted = true;
          },
          onOperationSucceeded: async (operationId, outputUrl, usage) => {
            await context.store.markGenerationProviderSucceeded({
              jobId: job.id,
              metadata: {
                provider: "reapi",
                role: "talking_head_scene_frame",
                ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
                ...(usage?.generationId ? { generationId: usage.generationId } : {}),
              },
              operationKey: sceneOperationKey,
              outputUrl,
              providerOperationId: operationId,
            });
          },
        });
        const uploadedScene = await uploadBufferToStorage({
          buffer: swapped.buffer,
          cacheControl: "public, max-age=31536000, immutable",
          contentType: swapped.contentType,
          key: sceneKey,
        });
        const resolvedPromptResult = await promptPromise;
        stage2Prompt = resolvedPromptResult.prompt;
        stage2PromptSource = resolvedPromptResult.source;
        stage2PromptModel = resolvedPromptResult.model;
        await context.store.markGenerationOutputPersisted({
          jobId: job.id,
          metadata: {
            provider: "reapi",
            role: "talking_head_scene_frame",
            stage2Prompt,
            stage2PromptSource,
            ...(stage2PromptModel ? { stage2PromptModel } : {}),
          },
          operationKey: sceneOperationKey,
          outputReference: uploadedScene.key,
          outputUrl: uploadedScene.url,
        });
        sceneFrameUrl = uploadedScene.url;
      } catch (error) {
        if (error instanceof ProviderOperationTerminalError) {
          await context.store.markGenerationProviderFailed({
            errorCode: error.code,
            errorMessage: error.message,
            jobId: job.id,
            operationKey: sceneOperationKey,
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
          operationKey: sceneOperationKey,
          store: context.store,
        });
      }
    }

    // Prepare Stage 2 inputs (signed photos + optional verified voice duration)
    // BEFORE reserving primary-reapi so bad local media never poisons Stage 2.
    await ensureResolvedPhotos();
    if (input.referenceAudioUrls.length === 1) {
      const signedVoiceUrl = await resolveOwnedPrivateMediaUrl(
        input.referenceAudioUrls[0],
        job.user_id ?? "",
      );
      const minSeconds = input.model === "seedance_2_5" ? 5 : 1;
      const maxSeconds = input.model === "seedance_2_5" ? 30 : 15;
      if (
        !input.generateAudio ||
        (input.model !== "seedance_2_5" && input.model !== "wan_3_0")
      ) {
        throw new ProviderRequestNotSubmittedError(
          "The saved Talking Head voice reference is invalid.",
        );
      }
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
  }

  // Stage 2: Talking Head video generation on ReAPI (Seedance 2.5 / WAN 3.0 / Kling 4.0).
  const requestFingerprint = createGenerationRequestFingerprint({
    aspectRatio: input.aspectRatio,
    durationSeconds: input.durationSeconds,
    model: input.model ?? null,
    prompt,
    provider: "reapi",
    resolution: input.resolution,
    referenceImageUrls: input.referenceImageUrls,
    ...(input.ownedImageReferences ? { ownedImageReferences: input.ownedImageReferences } : {}),
    ...(input.referenceAudioUrls.length ? { referenceAudioUrls: input.referenceAudioUrls } : {}),
    ...(input.referenceAudioDurationSeconds.length
      ? { referenceAudioDurationSeconds: input.referenceAudioDurationSeconds }
      : {}),
    ...(input.generateAudio !== undefined ? { generateAudio: input.generateAudio } : {}),
    talkingHeadAutoScene: autoScene,
    videoId: input.videoId,
  });
  const reservation = await context.store.reserveGenerationProviderOperation({
    jobId: job.id,
    metadata: { role: "primary" },
    operationKey: primaryOperationKey,
    provider: "reapi",
    requestFingerprint,
  });
  const action = assertProviderOperationCanContinue(reservation);
  if (
    collectionOnly &&
    (action !== "resume" ||
      !["provider_succeeded", "output_persisted"].includes(reservation.operation.status))
  ) {
    throw new ProviderOperationTerminalError(
      "Collection recovery cannot submit a new provider generation.",
    );
  }
  let operationSubmitted = action === "resume";
  const providerOperationId =
    action === "resume" ? reservation.operation.provider_operation_id ?? undefined : undefined;
  const providerOutputUrl =
    action === "resume" ? reservation.operation.output_url ?? undefined : undefined;

  try {
    await context.checkpoint({
      progress: 50,
      stage: "waiting_for_video_provider",
      status: "waiting_external_service",
    });
    const model = input.model;
    if (model !== "seedance_2_5" && model !== "wan_3_0" && model !== "kling_4_0") {
      throw new ProviderRequestNotSubmittedError(
        "Talking Head automatic scene generation supports Seedance 2.5, WAN 3.0, or Kling 4.0.",
      );
    }
    const hasVoiceReference = resolvedAudioUrls.length === 1;
    const useReferenceMode =
      hasVoiceReference ||
      ((model === "seedance_2_5" || model === "wan_3_0") && input.durationSeconds > 15);
    const stage2Photos = resolvedPhotos ?? input.referenceImageUrls;
    const stage2PromptLimit = getVideoPromptCharacterLimit({
      model,
      provider: "reapi",
      hasReferenceVideo: false,
    });
    const finalStage2Prompt =
      typeof stage2PromptLimit === "number" && stage2Prompt.length > stage2PromptLimit
        ? prompt
        : stage2Prompt;
    const buffer = await generateReapiVideoBuffer({
      aspectRatio: input.aspectRatio,
      durationSeconds: input.durationSeconds,
      model,
      prompt: finalStage2Prompt,
      resolution: input.resolution,
      generateAudio: input.generateAudio ?? true,
      ...(useReferenceMode
        ? {
            startingFrameImageUrl: undefined,
            referenceImageUrls: [sceneFrameUrl, ...stage2Photos],
            referenceAudioUrls: hasVoiceReference ? resolvedAudioUrls : [],
            referenceAudioDurationSeconds: hasVoiceReference ? resolvedAudioDurations : [],
          }
        : {
            startingFrameImageUrl: sceneFrameUrl,
            referenceImageUrls: stage2Photos,
            referenceAudioUrls: [],
            referenceAudioDurationSeconds: [],
          }),
      providerOperationId,
      providerOutputUrl,
      onOperationCreated: async (operationId) => {
        await context.store.markGenerationProviderSubmitted({
          jobId: job.id,
          operationKey: primaryOperationKey,
          providerOperationId: operationId,
        });
        operationSubmitted = true;
      },
      onOperationSucceeded: async (operationId, outputUrl, usage) => {
        await context.store.markGenerationProviderSucceeded({
          jobId: job.id,
          metadata: {
            provider: "reapi",
            role: "primary",
            stage2Prompt: finalStage2Prompt,
            stage2PromptSource,
            ...(stage2PromptModel ? { stage2PromptModel } : {}),
            ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
            ...(usage?.generationId ? { generationId: usage.generationId } : {}),
          },
          operationKey: primaryOperationKey,
          outputUrl,
          providerOperationId: operationId,
        });
      },
    });
    return {
      buffer,
      finalPrompt: finalStage2Prompt,
      operationKey: primaryOperationKey,
      provider: "reapi" as const,
    };
  } catch (error) {
    if (error instanceof ProviderOperationTerminalError) {
      await context.store.markGenerationProviderFailed({
        errorCode: error.code,
        errorMessage: error.message,
        jobId: job.id,
        operationKey: primaryOperationKey,
        retryAllowed: false,
      });
      throw error;
    }
    if (operationSubmitted || providerOperationId) {
      throw toProviderPollingRetry(error);
    }
    return persistProviderSubmissionFailure({
      error,
      jobId: job.id,
      operationKey: primaryOperationKey,
      store: context.store,
    });
  }
}

async function generateWallTextAutoSceneVideo(
  job: BackgroundJobRow,
  context: WorkerJobContext,
  input: GenerateHookVideoInput,
  prompt: string,
) {
  const autoScene = input.wallTextAutoScene;
  if (!autoScene) {
    throw new ProviderRequestNotSubmittedError(
      "Text on screen automatic scene generation is missing its source frame details.",
    );
  }
  const primaryOperationKey = "primary-reapi";
  const sceneOperationKey = "wall-text-scene-frame-reapi";
  const collectionOnly =
    isJsonObject(job.input_json) && job.input_json.providerOutputRecovery !== undefined;
  const existingPrimary = await context.store.getGenerationProviderOperation({
    jobId: job.id,
    operationKey: primaryOperationKey,
  });
  const primaryAlreadySubmitted = Boolean(
    existingPrimary && (existingPrimary.provider_operation_id || existingPrimary.output_url),
  );

  const model = input.model;
  if (
    model !== "kling_3_0" &&
    model !== "kling_4_0" &&
    model !== "seedance_2_5" &&
    model !== "wan_3_0" &&
    model !== "google_omni" &&
    model !== "flux_3"
  ) {
    throw new ProviderRequestNotSubmittedError(
      "Text on screen automatic scene generation requires Kling 3.0, Kling 4.0, Seedance 2.5, WAN 3.0, Omni Flash, or FLUX 3.",
    );
  }
  const forwardsIdentityPhotos =
    model === "kling_4_0" || model === "seedance_2_5" || model === "wan_3_0";

  let sceneFrameUrl = "";
  let resolvedPhotos: string[] | undefined;

  const ensureResolvedPhotos = async () => {
    if (!resolvedPhotos) {
      resolvedPhotos = input.ownedImageReferences
        ? await resolveOwnedVideoImages(input.ownedImageReferences, job.user_id ?? "")
        : await Promise.all(
            input.referenceImageUrls.map((url) =>
              resolveOwnedPrivateMediaUrl(url, job.user_id ?? ""),
            ),
          );
    }
    return resolvedPhotos;
  };

  if (!primaryAlreadySubmitted && !collectionOnly) {
    // Stage 1: Automatic text-free identity-swapped starting frame (Nano Banana 2.1 2k).
    const sceneKey = `videos/hooks/${input.userId}/${input.projectId}/${input.videoId}/wall-text-scene-frame.png`;
    const existingScene = await getStoredObject(sceneKey);
    if (existingScene) {
      sceneFrameUrl = existingScene.url;
    } else {
      const existingSceneOp = await context.store.getGenerationProviderOperation({
        jobId: job.id,
        operationKey: sceneOperationKey,
      });
      const sceneAlreadySubmitted = Boolean(
        existingSceneOp?.provider_operation_id &&
          ["submitted", "provider_succeeded", "output_persisted"].includes(
            existingSceneOp.status,
          ),
      );
      // Resolve signed influencer photos BEFORE reserving Stage 1 so a local
      // storage/signing failure never poisons the Stage 1 reservation.
      let stage1Photos = input.referenceImageUrls;
      if (!sceneAlreadySubmitted) {
        await context.checkpoint({
          progress: 15,
          stage: "preparing_wall_text_scene_frame",
          status: "processing",
        });
        stage1Photos = await ensureResolvedPhotos();
      }

      const sceneFingerprint = createGenerationRequestFingerprint({
        stage: "wall_text_scene_frame",
        aspectRatio: input.aspectRatio,
        model: input.model ?? null,
        provider: "reapi",
        referenceImageUrls: input.referenceImageUrls,
        ...(input.ownedImageReferences
          ? { ownedImageReferences: input.ownedImageReferences }
          : {}),
        wallTextAutoScene: autoScene,
        videoId: input.videoId,
      });
      const sceneReservation = await context.store.reserveGenerationProviderOperation({
        jobId: job.id,
        metadata: { role: "wall_text_scene_frame" },
        operationKey: sceneOperationKey,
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
          progress: 25,
          stage: "waiting_for_scene_frame_provider",
          status: "waiting_external_service",
        });
        const swapped = await generateReapiWallTextSceneFrameBuffer({
          sourceFrameUrl: autoScene.sourceFrameUrl,
          referenceImageUrls: stage1Photos,
          aspectRatio: input.aspectRatio,
          providerOperationId: sceneOperationId,
          providerOutputUrl: sceneOutputUrl,
          onOperationCreated: async (operationId) => {
            await context.store.markGenerationProviderSubmitted({
              jobId: job.id,
              operationKey: sceneOperationKey,
              providerOperationId: operationId,
            });
            sceneSubmitted = true;
          },
          onOperationSucceeded: async (operationId, outputUrl, usage) => {
            await context.store.markGenerationProviderSucceeded({
              jobId: job.id,
              metadata: {
                provider: "reapi",
                role: "wall_text_scene_frame",
                ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
                ...(usage?.generationId ? { generationId: usage.generationId } : {}),
              },
              operationKey: sceneOperationKey,
              outputUrl,
              providerOperationId: operationId,
            });
          },
        });
        const uploadedScene = await uploadBufferToStorage({
          buffer: swapped.buffer,
          cacheControl: "public, max-age=31536000, immutable",
          contentType: swapped.contentType,
          key: sceneKey,
        });
        await context.store.markGenerationOutputPersisted({
          jobId: job.id,
          metadata: {
            provider: "reapi",
            role: "wall_text_scene_frame",
          },
          operationKey: sceneOperationKey,
          outputReference: uploadedScene.key,
          outputUrl: uploadedScene.url,
        });
        sceneFrameUrl = uploadedScene.url;
      } catch (error) {
        if (error instanceof ProviderOperationTerminalError) {
          await context.store.markGenerationProviderFailed({
            errorCode: error.code,
            errorMessage: error.message,
            jobId: job.id,
            operationKey: sceneOperationKey,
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
          operationKey: sceneOperationKey,
          store: context.store,
        });
      }
    }

    // For multi-reference Stage 2 models, resolve signed influencer photos
    // BEFORE reserving primary-reapi so bad local media never poisons Stage 2.
    if (forwardsIdentityPhotos) {
      await ensureResolvedPhotos();
    }
  }

  // Stage 2: Controlled beat-prompt video animation on ReAPI (default Kling 3.0).
  const requestFingerprint = createGenerationRequestFingerprint({
    aspectRatio: input.aspectRatio,
    durationSeconds: input.durationSeconds,
    model,
    prompt,
    provider: "reapi",
    resolution: input.resolution,
    referenceImageUrls: input.referenceImageUrls,
    ...(input.ownedImageReferences ? { ownedImageReferences: input.ownedImageReferences } : {}),
    ...(input.generateAudio !== undefined ? { generateAudio: input.generateAudio } : {}),
    wallTextAutoScene: autoScene,
    videoId: input.videoId,
  });
  const reservation = await context.store.reserveGenerationProviderOperation({
    jobId: job.id,
    metadata: { role: "primary" },
    operationKey: primaryOperationKey,
    provider: "reapi",
    requestFingerprint,
  });
  const action = assertProviderOperationCanContinue(reservation);
  if (
    collectionOnly &&
    (action !== "resume" ||
      !["provider_succeeded", "output_persisted"].includes(reservation.operation.status))
  ) {
    throw new ProviderOperationTerminalError(
      "Collection recovery cannot submit a new provider generation.",
    );
  }
  let operationSubmitted = action === "resume";
  const providerOperationId =
    action === "resume" ? reservation.operation.provider_operation_id ?? undefined : undefined;
  const providerOutputUrl =
    action === "resume" ? reservation.operation.output_url ?? undefined : undefined;

  try {
    await context.checkpoint({
      progress: 50,
      stage: "waiting_for_video_provider",
      status: "waiting_external_service",
    });
    const stage2Photos = forwardsIdentityPhotos
      ? (resolvedPhotos ?? input.referenceImageUrls)
      : [];
    const buffer = await generateReapiVideoBuffer({
      aspectRatio: input.aspectRatio,
      durationSeconds: input.durationSeconds,
      model,
      prompt,
      resolution: input.resolution,
      generateAudio: input.generateAudio ?? false,
      startingFrameImageUrl: sceneFrameUrl,
      referenceImageUrls: stage2Photos,
      referenceAudioUrls: [],
      referenceAudioDurationSeconds: [],
      providerOperationId,
      providerOutputUrl,
      onOperationCreated: async (operationId) => {
        await context.store.markGenerationProviderSubmitted({
          jobId: job.id,
          operationKey: primaryOperationKey,
          providerOperationId: operationId,
        });
        operationSubmitted = true;
      },
      onOperationSucceeded: async (operationId, outputUrl, usage) => {
        await context.store.markGenerationProviderSucceeded({
          jobId: job.id,
          metadata: {
            provider: "reapi",
            role: "primary",
            stage2Prompt: prompt,
            ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}),
            ...(usage?.generationId ? { generationId: usage.generationId } : {}),
          },
          operationKey: primaryOperationKey,
          outputUrl,
          providerOperationId: operationId,
        });
      },
    });
    return {
      buffer,
      finalPrompt: prompt,
      operationKey: primaryOperationKey,
      provider: "reapi" as const,
    };
  } catch (error) {
    if (error instanceof ProviderOperationTerminalError) {
      await context.store.markGenerationProviderFailed({
        errorCode: error.code,
        errorMessage: error.message,
        jobId: job.id,
        operationKey: primaryOperationKey,
        retryAllowed: false,
      });
      throw error;
    }
    if (operationSubmitted || providerOperationId) {
      throw toProviderPollingRetry(error);
    }
    return persistProviderSubmissionFailure({
      error,
      jobId: job.id,
      operationKey: primaryOperationKey,
      store: context.store,
    });
  }
}

async function generateWithProvider(
  job: BackgroundJobRow,
  context: WorkerJobContext,
  provider: HookVideoProvider,
  role: "fallback" | "primary",
  input: GenerateHookVideoInput,
  prompt: string,
) {
  const operationKey = `${role}-${provider}`;
  const requestFingerprint = createGenerationRequestFingerprint({
    aspectRatio: input.aspectRatio,
    durationSeconds: input.durationSeconds,
    model: input.model ?? null,
    prompt,
    provider,
    resolution: input.resolution,
    referenceImageUrl: input.avatarImageUrl,
    referenceImageUrls: input.referenceImageUrls,
    ...(input.ownedImageReferences ? { ownedImageReferences: input.ownedImageReferences } : {}),
    // Keep fingerprints of existing requests unchanged when no audio was attached.
    ...(input.referenceAudioUrls.length ? { referenceAudioUrls: input.referenceAudioUrls } : {}),
    ...(input.referenceAudioDurationSeconds.length ? { referenceAudioDurationSeconds: input.referenceAudioDurationSeconds } : {}),
    referenceVideoDurationSeconds: input.referenceVideoDurationSeconds ?? null,
    referenceVideoUrl: input.referenceVideoUrl ?? null,
    ...(input.referenceVideoMode ? { referenceVideoMode: input.referenceVideoMode } : {}),
    ...(input.generateAudio !== undefined ? { generateAudio: input.generateAudio } : {}),
    // Omit every new field for legacy jobs so accepted request fingerprints
    // and their recovery operations remain byte-for-byte compatible.
    ...(input.startingFrameImageUrl ? {
      startingFrameImageUrl: input.startingFrameImageUrl,
      startingFrameAssetId: input.startingFrameAssetId,
      startingFrameJobId: input.startingFrameJobId,
      startingFrameReceipt: input.startingFrameReceipt,
      ...(input.startingFrameSource ? { startingFrameSource: input.startingFrameSource } : {}),
    } : {}),
    ...(input.hookSourceTimeline ? { hookSourceTimeline: input.hookSourceTimeline } : {}),
    videoId: input.videoId,
  });
  const reservation = await context.store.reserveGenerationProviderOperation({
    jobId: job.id,
    metadata: { role },
    operationKey,
    provider,
    requestFingerprint,
  });
  const action = assertProviderOperationCanContinue(reservation);
  if (isJsonObject(job.input_json) && job.input_json.providerOutputRecovery !== undefined &&
      (provider !== "reapi" || action !== "resume" ||
        !["provider_succeeded", "output_persisted"].includes(reservation.operation.status))) {
    throw new ProviderOperationTerminalError("Collection recovery cannot submit a new provider generation.");
  }
  let operationSubmitted = action === "resume";
  const providerOperationId =
    action === "resume"
      ? reservation.operation.provider_operation_id ?? undefined
      : undefined;
  const providerOutputUrl =
    action === "resume" ? reservation.operation.output_url ?? undefined : undefined;
  const onOperationCreated = async (operationId: string) => {
    await context.store.markGenerationProviderSubmitted({
      jobId: job.id,
      operationKey,
      providerOperationId: operationId,
    });
    operationSubmitted = true;
  };
  const onOperationSucceeded = async (
    operationId: string,
    outputUrl?: string,
    usage?: { costUsd?: number; generationId?: string },
  ) => {
    await context.store.markGenerationProviderSucceeded({
      jobId: job.id,
      metadata: { provider, role, ...(usage?.costUsd !== undefined ? { providerCostUsd: usage.costUsd } : {}), ...(usage?.generationId ? { generationId: usage.generationId } : {}) },
      operationKey,
      outputUrl,
      providerOperationId: operationId,
    });
  };

  try {
    const submittingImages = !providerOperationId && !providerOutputUrl;
    const ownedUrls = submittingImages && input.ownedImageReferences ? await resolveOwnedVideoImages(input.ownedImageReferences, job.user_id ?? "") : undefined;
    const referenceOffset = input.startingFrameImageUrl ? 1 : 0;
    const referenceAudioUrls = submittingImages
      ? await Promise.all(input.referenceAudioUrls.map(url => resolveOwnedPrivateMediaUrl(url, job.user_id ?? ""))) : input.referenceAudioUrls;
    let referenceAudioDurationSeconds = input.referenceAudioDurationSeconds;
    if (submittingImages && isJsonObject(job.input_json) && job.input_json.generationIntent === "image_voice_reference") {
      const [voiceUrl] = referenceAudioUrls;
      const minSeconds = input.model === "seedance_2_5" ? 5 : 1;
      const maxSeconds = input.model === "seedance_2_5" ? 30 : 15;
      if (referenceAudioUrls.length !== 1 || provider !== "reapi" || !input.generateAudio || (input.model !== "seedance_2_5" && input.model !== "wan_3_0")) {
        throw new ProviderRequestNotSubmittedError("The saved Talking Head voice reference is invalid.");
      }
      const maxBytes = 15 * 1024 ** 2;
      let duration;
      try {
        const bytes = await downloadAudioToBuffer(voiceUrl, { maxBytes, timeoutMs: 30_000, redirect: "error" });
        duration = await probeAudio(bytes, {}, { maxBytes, formats: "mp3,wav" });
      } catch (cause) {
        throw new ProviderRequestNotSubmittedError("Could not verify the voice reference. Choose a complete, playable MP3 or WAV file.", { cause, retryable: !(cause instanceof AudioError) || cause.status === 503 });
      }
      if (duration < minSeconds || duration > maxSeconds) {
        throw new ProviderRequestNotSubmittedError(`Choose a voice reference that measures ${minSeconds} to ${maxSeconds} seconds.`);
      }
      referenceAudioDurationSeconds = [duration];
    }
    if (input.model === "heygen_avatar_6" || input.model === "magi_2") {
      throw new ProviderRequestNotSubmittedError("This model requires Talking Head or Cutout configuration.");
    }
    const params = {
      aspectRatio: input.aspectRatio,
      durationSeconds: input.durationSeconds,
      model: input.model,
      onOperationCreated,
      prompt,
      providerOperationId,
      providerOutputUrl,
      referenceImageUrl: !providerOperationId && !providerOutputUrl && input.avatarImageUrl
        ? ownedUrls?.[referenceOffset] ?? await resolveOwnedPrivateMediaUrl(input.avatarImageUrl, job.user_id ?? "") : input.avatarImageUrl,
      referenceImageUrls: !providerOperationId && !providerOutputUrl
        ? ownedUrls?.slice(referenceOffset) ?? await Promise.all(input.referenceImageUrls.map(url => resolveOwnedPrivateMediaUrl(url, job.user_id ?? ""))) : input.referenceImageUrls,
      referenceAudioUrls,
      referenceAudioDurationSeconds,
      referenceVideoDurationSeconds: input.referenceVideoDurationSeconds,
      referenceVideoMode: input.referenceVideoMode,
      generateAudio: input.generateAudio,
      startingFrameImageUrl: !providerOperationId && !providerOutputUrl && input.startingFrameImageUrl
        ? ownedUrls?.[0] ?? await resolveOwnedPrivateMediaUrl(input.startingFrameImageUrl, job.user_id ?? input.userId) : input.startingFrameImageUrl,
      referenceVideoUrl: !providerOperationId && !providerOutputUrl && input.referenceVideoUrl
        ? await resolveOwnedPrivateMediaUrl(input.referenceVideoUrl, job.user_id ?? "") : input.referenceVideoUrl,
      resolution: input.resolution,
    };

    return {
      buffer: await generateProviderBuffer(provider, params, onOperationSucceeded),
      operationKey,
      provider,
    };
  } catch (error) {
    if (error instanceof ProviderOperationTerminalError) {
      await context.store.markGenerationProviderFailed({
        errorCode: error.code,
        errorMessage: error.message,
        jobId: job.id,
        operationKey,
        retryAllowed: false,
      });
      throw error;
    }

    if (operationSubmitted || providerOperationId) {
      throw toProviderPollingRetry(error);
    }

    return persistProviderSubmissionFailure({
      error,
      jobId: job.id,
      operationKey,
      store: context.store,
    });
  }
}

async function generateProviderBuffer(
  provider: HookVideoProvider,
  params: {
    aspectRatio: HookVideoAspectRatio;
    durationSeconds: number;
    model?: "google_omni" | "seedance_2_5" | "kling_3_0" | "kling_4_0" | "kling_motion_control" | "wan_3_0" | "flux_3";
  motionControlSceneTimeSeconds?: number;
    onOperationCreated: (operationId: string) => Promise<void>;
    prompt: string;
    providerOperationId?: string;
    providerOutputUrl?: string;
    referenceImageUrl?: string;
    referenceImageUrls?: string[];
    referenceAudioUrls?: string[];
    referenceAudioDurationSeconds?: number[];
    referenceVideoDurationSeconds?: number;
    referenceVideoUrl?: string;
    referenceVideoMode?: "edit";
    generateAudio?: boolean;
    startingFrameImageUrl?: string;
    resolution: HookVideoResolution;
  },
  onOperationSucceeded: (operationId: string, outputUrl?: string, usage?: { costUsd?: number; generationId?: string }) => Promise<void>,
) {
  if (provider === "heygen") {
    throw new ProviderRequestNotSubmittedError("Avatar 6 requires Talking Head avatar configuration.");
  }
  if (provider === "reapi") {
    if (params.model !== "seedance_2_5" && params.model !== "wan_3_0" && params.model !== "google_omni" && params.model !== "kling_3_0" && params.model !== "kling_4_0" && params.model !== "flux_3") throw new ProviderRequestNotSubmittedError("Choose Omni Flash, Kling, Seedance 2.5, WAN 3.0, or FLUX 3 for ReAPI.");
    return generateReapiVideoBuffer({ ...params, model: params.model, onOperationSucceeded });
  }
  if (provider === "openrouter") {
    if (params.model === "wan_3_0") return generateOpenRouterWanVideoBuffer({ ...params, onOperationSucceeded });
    if (params.model === "google_omni") return generateOpenRouterOmniVideoBuffer({ ...params, onOperationSucceeded });
    return generateOpenRouterSeedanceVideoBuffer({ ...params, onOperationSucceeded });
  }
  if (provider === "gemini") {
    return generateGeminiOmniVideoBuffer({
      ...params,
      onOperationSucceeded,
    });
  }

  if (provider === "higgsfield") {
    return resumeLegacyHiggsfieldVideoBuffer({ ...params, onOperationSucceeded });
  }

  if (provider === "runway") {
    if (params.model === "wan_3_0") {
      return generateRunwayWanVideoBuffer({ ...params, onOperationSucceeded });
    }
    if (params.model === "kling_3_0") {
      return generateKlingVideoBuffer({ ...params, onOperationSucceeded });
    }
    if (params.model === "seedance_2_5") {
      return generateRunwaySeedanceVideoBuffer({ ...params, onOperationSucceeded });
    }
    return generateRunwayHookVideoBuffer({
      ...params,
      onOperationSucceeded,
    });
  }

  return generateVeoHookVideoBuffer({
    ...params,
    onOperationSucceeded: async (operationId) =>
      onOperationSucceeded(operationId),
  });
}

function buildOutput(params: {
  bufferSize?: number;
  input: GenerateHookVideoInput;
  provider: HookVideoProvider;
  uploaded: { key: string; url: string };
  outputDurationSeconds?: number;
  finalPrompt?: string;
  referenceSoundtrack: ReturnType<typeof getGenerationReferenceSoundtrack>;
}) {
  const avatar = params.input.talkingHeadAvatar;
  const avatarMetadata = avatar
    ? {
        spokenScript: composeTalkingHeadAvatarSpokenScript(avatar),
        hookScript: avatar.hookScript,
        ...(avatar.mode !== "full" && (avatar.mode === "cutout" || avatar.demoAudioMode !== "original") && avatar.demoScript ? { demoScript: avatar.demoScript } : {}),
        ...(avatar.demoAudioMode === "original" ? { demoAudioMode: "original" as const } : {}),
        ...(avatar.mode === "sandwich" && avatar.outroScript ? { outroScript: avatar.outroScript } : {}),
        ...(avatar.variantLabel ? { variantLabel: avatar.variantLabel } : {}),
        ...(avatar.variantAngle ? { variantAngle: avatar.variantAngle } : {}),
      }
    : {};
  return {
    durationSeconds: params.outputDurationSeconds ?? getOutputDurationSeconds(params.input, params.provider),
    fileSizeBytes: params.bufferSize,
    key: params.uploaded.key,
    ok: true,
    ...(params.finalPrompt ? { prompt: params.finalPrompt } : {}),
    provider: params.provider,
    ratio: params.input.aspectRatio,
    resolution: params.input.resolution,
    url: params.uploaded.url,
    videoId: params.input.videoId,
    ...avatarMetadata,
    ...(params.input.hookSourceTimeline ? {
      hookSourceTimeline: params.input.hookSourceTimeline as unknown as Json,
      initialHookEdit: { version: 1, format: "hook", trimStartMs: 0, trimEndMs: params.input.hookSourceTimeline.trimEndMs,
        originalVolume: 1, musicVolume: .2, text: null } as Json,
    } : {}),
    ...(params.input.generateAudio !== undefined ? { generateAudio: params.input.generateAudio } : {}),
    ...(params.referenceSoundtrack && !isSilentExploreReference(params.referenceSoundtrack) ? { referenceSoundtrack: { version: 1, referenceId: params.referenceSoundtrack.id, audioSha256: params.referenceSoundtrack.audioSha256, volume: .2 } } : {}),
  };
}

function getInput(job: BackgroundJobRow): GenerateHookVideoInput {
  if (!isJsonObject(job.input_json)) {
    throw new Error("generate_hook_video input_json must be an object.");
  }

  const promptMode =
    job.input_json.promptMode === "direct" ? "direct" : "ugc_template";
  if (job.input_json.generateAudio !== undefined && typeof job.input_json.generateAudio !== "boolean") throw new ProviderRequestNotSubmittedError("Choose a valid sound setting.");
  const model =
    job.input_json.model === "wan_3_0" ? "wan_3_0" :
    job.input_json.model === "heygen_avatar_6" ? "heygen_avatar_6" :
    job.input_json.model === "magi_2" ? "magi_2" :
    job.input_json.model === "kling_motion_control" ? "kling_motion_control" :
    job.input_json.model === "kling_4_0" ? "kling_4_0" :
    job.input_json.model === "kling_3_0" ? "kling_3_0" :
    job.input_json.model === "flux_3" ? "flux_3" :
    job.input_json.model === "seedance_2_5"
      ? "seedance_2_5"
      : job.input_json.model === "google_omni"
        ? "google_omni"
        : undefined;
  const provider = getOptionalChoice(job.input_json.provider, hookVideoProviders);
  const referenceVideoUrl = getOptionalHttpsUrl(job.input_json.referenceVideoUrl);
  const referenceVideoMode = job.input_json.referenceVideoMode === "edit" ? "edit" : undefined;
  if ((job.input_json.referenceVideoMode !== undefined && job.input_json.referenceVideoMode !== "edit") ||
      (referenceVideoMode && (!referenceVideoUrl || (model !== "google_omni" && !(model === "seedance_2_5" && provider === "reapi"))))) {
    throw new ProviderRequestNotSubmittedError("Video editing requires Google Omni or Seedance 2.5 through ReAPI and a source video.");
  }
  const hookIdea = getText(job.input_json.hookIdea, "hookIdea", promptMode === "direct" ? undefined : MAX_HOOK_LENGTH);
  const promptMaxLength = getVideoPromptCharacterLimit({ model, provider, hasReferenceVideo: Boolean(referenceVideoUrl), referenceVideoMode });
  if (promptMode === "direct" && promptMaxLength !== undefined && hookIdea.length > promptMaxLength) {
    throw new ProviderRequestNotSubmittedError("This prompt is too long for the selected model. Shorten it and try again.");
  }
  const sharedInput: GenerateHookVideoBaseInput = {
    aspectRatio:
      getOptionalChoice(job.input_json.aspectRatio, hookVideoAspectRatios) ??
      "9:16",
    avatarImageUrl: getOptionalHttpsUrl(job.input_json.avatarImageUrl),
    referenceImageUrls: getReferenceImageUrls(job.input_json.referenceImageUrls, job.input_json.avatarImageUrl),
    referenceAudioUrls: getReferenceAudioUrls(job.input_json.referenceAudioUrls),
    referenceAudioDurationSeconds: getReferenceAudioDurations(job.input_json.referenceAudioDurationSeconds, model === "seedance_2_5" || model === "magi_2" ? 30 : 15),
    durationSeconds: getGenerationDurationSeconds(job.input_json.durationSeconds, model),
    hookIdea,
    model,
    projectId: getPathSegment(job.input_json.projectId, "projectId"),
    provider,
    referenceVideoDurationSeconds: getOptionalDurationSeconds(
      job.input_json.referenceVideoDurationSeconds,
      model === "seedance_2_5" || model === "kling_motion_control" ? MOTION_CONTROL_MAX_SOURCE_SECONDS : referenceVideoMode ? 10 : model === "wan_3_0" ? 15 : 3,
    ),
    referenceVideoUrl,
    referenceVideoMode,
    ...(typeof job.input_json.generateAudio === "boolean" ? { generateAudio: job.input_json.generateAudio } : {}),
    resolution: getGenerationResolution(job.input_json.resolution, model),
    userId: getPathSegment(job.input_json.userId, "userId"),
    videoId: getPathSegment(job.input_json.videoId, "videoId"),
  };

  const savedInput = job.input_json;
  const hasStartingFrame = ["startingFrameImageUrl", "startingFrameAssetId", "startingFrameJobId", "startingFrameReceipt", "startingFrameSource"]
    .some(field => savedInput[field] !== undefined);
  const isTalkingHeadSourceAudioMotion =
    isJsonObject(savedInput.talkingHeadAvatar) &&
    savedInput.talkingHeadAvatar.useSourceAudioMotion === true;
  if (model === "kling_motion_control" && !isTalkingHeadSourceAudioMotion) {
    const rawSceneTime = savedInput.motionControlSceneTimeSeconds;
    const validSceneTime =
      rawSceneTime === undefined ||
      (typeof rawSceneTime === "number" &&
        Number.isFinite(rawSceneTime) &&
        rawSceneTime >= 0 &&
        (sharedInput.referenceVideoDurationSeconds === undefined ||
          rawSceneTime < sharedInput.referenceVideoDurationSeconds));
    if (
      promptMode !== "direct" ||
      provider !== "reapi" ||
      hasStartingFrame ||
      !sharedInput.referenceVideoUrl ||
      sharedInput.referenceImageUrls.length < 1 ||
      sharedInput.referenceImageUrls.length > 5 ||
      sharedInput.referenceAudioUrls.length > 0 ||
      sharedInput.referenceVideoMode !== undefined ||
      (sharedInput.referenceVideoDurationSeconds !== undefined &&
        sharedInput.referenceVideoDurationSeconds < MOTION_CONTROL_MIN_SOURCE_SECONDS) ||
      !validSceneTime
    ) {
      throw new ProviderRequestNotSubmittedError(
        "Kling Motion Control requires a source video, 1 to 5 influencer photos, and ReAPI without starting-frame or audio references.",
      );
    }
    if (typeof rawSceneTime === "number" && rawSceneTime > 0) {
      sharedInput.motionControlSceneTimeSeconds = rawSceneTime;
    }
  }
  if (savedInput.talkingHeadAutoScene !== undefined) {
    const rawAuto = savedInput.talkingHeadAutoScene;
    const hex64 = /^[a-f0-9]{64}$/;
    const refIdPattern = /^[a-z0-9][a-z0-9_-]{1,79}$/;
    const parsedAuto =
      isJsonObject(rawAuto) &&
      rawAuto.version === 1 &&
      typeof rawAuto.referenceId === "string" &&
      refIdPattern.test(rawAuto.referenceId) &&
      typeof rawAuto.sourceSha256 === "string" &&
      hex64.test(rawAuto.sourceSha256) &&
      typeof rawAuto.frameSha256 === "string" &&
      hex64.test(rawAuto.frameSha256)
        ? {
            version: 1 as const,
            referenceId: rawAuto.referenceId,
            sourceSha256: rawAuto.sourceSha256,
            frameSha256: rawAuto.frameSha256,
            sourceFrameUrl: getOptionalHttpsUrl(rawAuto.sourceFrameUrl),
          }
        : null;
    const autoModelValid =
      model === "seedance_2_5" || model === "wan_3_0" || model === "kling_4_0";
    const autoMinDuration = model === "seedance_2_5" ? 4 : 3;
    const autoDurationValid =
      Number.isInteger(sharedInput.durationSeconds) &&
      sharedInput.durationSeconds >= autoMinDuration &&
      sharedInput.durationSeconds <= 30;
    const autoAudioValid =
      sharedInput.referenceAudioUrls.length === 0 ||
      (sharedInput.referenceAudioUrls.length === 1 &&
        (model === "seedance_2_5" || model === "wan_3_0") &&
        sharedInput.generateAudio === true);
    if (
      !parsedAuto ||
      !parsedAuto.sourceFrameUrl ||
      promptMode !== "direct" ||
      provider !== "reapi" ||
      !autoModelValid ||
      hasStartingFrame ||
      savedInput.exploreFormat !== "hook" ||
      (job.user_id && job.user_id !== sharedInput.userId) ||
      sharedInput.avatarImageUrl ||
      sharedInput.referenceVideoUrl ||
      sharedInput.referenceVideoMode !== undefined ||
      sharedInput.referenceImageUrls.length < 1 ||
      sharedInput.referenceImageUrls.length > 5 ||
      sharedInput.referenceImageUrls.includes(parsedAuto.sourceFrameUrl) ||
      !autoDurationValid ||
      !autoAudioValid
    ) {
      throw new ProviderRequestNotSubmittedError(
        "Talking Head automatic scene generation requires a verified source frame, 1 to 5 influencer photos, ReAPI, and Seedance 2.5, WAN 3.0, or Kling 4.0.",
      );
    }
    const rawScript =
      isJsonObject(rawAuto) && typeof rawAuto.script === "string" && rawAuto.script.trim()
        ? rawAuto.script.trim().slice(0, 6000)
        : typeof savedInput.talkingHeadScript === "string" && savedInput.talkingHeadScript.trim()
          ? savedInput.talkingHeadScript.trim().slice(0, 6000)
          : undefined;
    const rawDeliveryStyle =
      isJsonObject(rawAuto) &&
      typeof rawAuto.deliveryStyle === "string" &&
      rawAuto.deliveryStyle.trim()
        ? rawAuto.deliveryStyle.replace(/\s+/gu, " ").trim().slice(0, 240)
        : undefined;
    const rawReferenceScenePrompt =
      isJsonObject(rawAuto) &&
      typeof rawAuto.referenceScenePrompt === "string" &&
      rawAuto.referenceScenePrompt.trim()
        ? rawAuto.referenceScenePrompt.replace(/\s+/gu, " ").trim().slice(0, 1500)
        : undefined;
    const rawBiz =
      isJsonObject(rawAuto) && isJsonObject(rawAuto.businessContext)
        ? rawAuto.businessContext
        : null;
    const parsedBusinessContext: TalkingHeadAutoBusinessContext | undefined = rawBiz
      ? {
          ...(typeof rawBiz.businessName === "string" && rawBiz.businessName.trim()
            ? { businessName: rawBiz.businessName.trim().slice(0, 120) }
            : {}),
          ...(typeof rawBiz.productSummary === "string" && rawBiz.productSummary.trim()
            ? { productSummary: rawBiz.productSummary.trim().slice(0, 300) }
            : {}),
          ...(typeof rawBiz.primaryAudience === "string" && rawBiz.primaryAudience.trim()
            ? { primaryAudience: rawBiz.primaryAudience.trim().slice(0, 160) }
            : {}),
          ...(typeof rawBiz.brandTone === "string" && rawBiz.brandTone.trim()
            ? { brandTone: rawBiz.brandTone.trim().slice(0, 120) }
            : {}),
        }
      : undefined;
    sharedInput.talkingHeadAutoScene = {
      version: 1,
      referenceId: parsedAuto.referenceId,
      sourceSha256: parsedAuto.sourceSha256,
      frameSha256: parsedAuto.frameSha256,
      sourceFrameUrl: parsedAuto.sourceFrameUrl,
      ...(rawScript ? { script: rawScript } : {}),
      ...(rawDeliveryStyle ? { deliveryStyle: rawDeliveryStyle } : {}),
      ...(rawReferenceScenePrompt ? { referenceScenePrompt: rawReferenceScenePrompt } : {}),
      ...(parsedBusinessContext && Object.keys(parsedBusinessContext).length > 0
        ? { businessContext: parsedBusinessContext }
        : {}),
    };
  }
  if (savedInput.talkingHeadAvatar !== undefined || model === "heygen_avatar_6") {
    const rawAvatar = savedInput.talkingHeadAvatar;
    const validModes = ["full", "talk_demo", "sandwich", "cutout"] as const;
    const validLayouts = [
      "bottom_right_fixed",
      "bottom_left_fixed",
      "center_to_bottom_left",
      "corner_hop",
      "bottom_center_fixed",
    ] as const;
    const validSceneSettings = ["influencer_photo", "bedroom", "car", "desk", "cafe", "outdoor"] as const;
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const hex64 = /^[a-f0-9]{64}$/;
    const parsedMode = isJsonObject(rawAvatar) && typeof rawAvatar.mode === "string" && validModes.includes(rawAvatar.mode as (typeof validModes)[number])
      ? (rawAvatar.mode as (typeof validModes)[number])
      : null;
    const parsedLayout = isJsonObject(rawAvatar) && typeof rawAvatar.cutoutLayout === "string" && validLayouts.includes(rawAvatar.cutoutLayout as (typeof validLayouts)[number])
      ? (rawAvatar.cutoutLayout as (typeof validLayouts)[number])
      : "center_to_bottom_left";
    const cutoutOutline =
      isJsonObject(rawAvatar) && typeof rawAvatar.cutoutOutline === "boolean"
        ? rawAvatar.cutoutOutline
        : false;
    const parsedSceneSetting = isJsonObject(rawAvatar) && typeof rawAvatar.sceneSetting === "string" && validSceneSettings.includes(rawAvatar.sceneSetting as (typeof validSceneSettings)[number])
      ? (rawAvatar.sceneSetting as (typeof validSceneSettings)[number])
      : undefined;
    const voiceId = isJsonObject(rawAvatar) && typeof rawAvatar.voiceId === "string" && /^[\w-]{1,100}$/.test(rawAvatar.voiceId.trim())
      ? rawAvatar.voiceId.trim()
      : null;
    const allowedVoiceModels = [
      "eleven_v4",
      "eleven_v4_turbo",
      "eleven_v3",
      "eleven_flash_v2_5",
      "eleven_multilingual_v2",
    ] as const;
    const voiceModelId =
      isJsonObject(rawAvatar) &&
      typeof rawAvatar.voiceModelId === "string" &&
      (allowedVoiceModels as readonly string[]).includes(rawAvatar.voiceModelId)
        ? rawAvatar.voiceModelId
        : "eleven_v4";
    const voiceSpeed = isJsonObject(rawAvatar) && typeof rawAvatar.voiceSpeed === "number" && Number.isFinite(rawAvatar.voiceSpeed) && rawAvatar.voiceSpeed >= 0.8 && rawAvatar.voiceSpeed <= 1.2
      ? rawAvatar.voiceSpeed
      : 1;
    const hookScript = isJsonObject(rawAvatar) && typeof rawAvatar.hookScript === "string" ? rawAvatar.hookScript.trim() : "";
    const demoScript = isJsonObject(rawAvatar) && typeof rawAvatar.demoScript === "string" ? rawAvatar.demoScript.trim() : undefined;
    const outroScript = isJsonObject(rawAvatar) && typeof rawAvatar.outroScript === "string" ? rawAvatar.outroScript.trim() : undefined;
    const burnCaptions = isJsonObject(rawAvatar) && typeof rawAvatar.burnCaptions === "boolean" ? rawAvatar.burnCaptions : false;
    const validCaptionStyles = ["clean", "bold-box", "active-word"] as const;
    const captionStyle = isJsonObject(rawAvatar) && typeof rawAvatar.captionStyle === "string" &&
      validCaptionStyles.includes(rawAvatar.captionStyle as (typeof validCaptionStyles)[number])
      ? (rawAvatar.captionStyle as (typeof validCaptionStyles)[number])
      : undefined;
    const sourceFrameUrl = isJsonObject(rawAvatar) ? getOptionalHttpsUrl(rawAvatar.sourceFrameUrl) : undefined;
    const rawBg = isJsonObject(rawAvatar) && Array.isArray(rawAvatar.backgroundMedia) ? rawAvatar.backgroundMedia : [];
    const backgroundMedia: TalkingHeadAvatarJobInput["backgroundMedia"] = [];
    const maxBgItems = parsedMode === "cutout" ? 18 : 6;
    let bgValid = rawBg.length <= maxBgItems;
    for (const item of rawBg) {
      if (!isJsonObject(item) || typeof item.assetId !== "string" || !uuidPattern.test(item.assetId) ||
          (item.kind !== "image" && item.kind !== "video")) {
        bgValid = false;
        break;
      }
      const url = getOptionalHttpsUrl(item.url);
      if (!url) {
        bgValid = false;
        break;
      }
      const dur = item.durationSeconds === undefined || item.durationSeconds === null
        ? undefined
        : Number(item.durationSeconds);
      if (dur !== undefined && (!Number.isFinite(dur) || dur <= 0 || dur > 60)) {
        bgValid = false;
        break;
      }
      let trimStartSec: number | undefined;
      if (item.trimStartSec !== undefined) {
        const parsedStart = typeof item.trimStartSec === "number" ? item.trimStartSec : Number.NaN;
        if (item.kind !== "video" || !Number.isFinite(parsedStart) || parsedStart < 0) {
          bgValid = false;
          break;
        }
        trimStartSec = Math.round(parsedStart * 1000) / 1000;
      }
      let trimEndSec: number | undefined;
      if (item.trimEndSec !== undefined) {
        const parsedEnd = typeof item.trimEndSec === "number" ? item.trimEndSec : Number.NaN;
        const minEnd = (trimStartSec ?? 0) + 0.25;
        if (item.kind !== "video" || !Number.isFinite(parsedEnd) || parsedEnd <= minEnd) {
          bgValid = false;
          break;
        }
        trimEndSec = Math.round(parsedEnd * 1000) / 1000;
      }
      let playbackSpeed: number | undefined;
      if (item.playbackSpeed !== undefined) {
        const parsedSpeed = typeof item.playbackSpeed === "number" ? item.playbackSpeed : Number.NaN;
        if (
          item.kind !== "video" ||
          (parsedSpeed !== 1 && parsedSpeed !== 1.25 && parsedSpeed !== 1.5 && parsedSpeed !== 2)
        ) {
          bgValid = false;
          break;
        }
        if (parsedSpeed !== 1) {
          playbackSpeed = parsedSpeed;
        }
      }
      let scriptLine: string | undefined;
      if (item.scriptLine !== undefined) {
        if (
          typeof item.scriptLine !== "string" ||
          /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(item.scriptLine)
        ) {
          bgValid = false;
          break;
        }
        const cleanedLine = item.scriptLine.replace(/\s+/gu, " ").trim();
        if (cleanedLine.length > 300) {
          bgValid = false;
          break;
        }
        if (cleanedLine.length > 0) {
          scriptLine = cleanedLine;
        }
      }
      backgroundMedia.push({
        assetId: item.assetId,
        url,
        kind: item.kind,
        ...(dur !== undefined ? { durationSeconds: dur } : {}),
        ...(trimStartSec !== undefined ? { trimStartSec } : {}),
        ...(trimEndSec !== undefined ? { trimEndSec } : {}),
        ...(playbackSpeed !== undefined ? { playbackSpeed } : {}),
        ...(scriptLine ? { scriptLine } : {}),
      });
    }
    const referenceScenePrompt =
      isJsonObject(rawAvatar) && typeof rawAvatar.referenceScenePrompt === "string"
        ? rawAvatar.referenceScenePrompt
            .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, "")
            .replace(/\s+/gu, " ")
            .trim()
            .slice(0, 1500) || undefined
        : undefined;
    const variantLabel =
      isJsonObject(rawAvatar) && typeof rawAvatar.variantLabel === "string"
        ? rawAvatar.variantLabel
            .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, "")
            .replace(/\s+/gu, " ")
            .trim()
            .slice(0, 80) || undefined
        : undefined;
    const variantAngle =
      isJsonObject(rawAvatar) && typeof rawAvatar.variantAngle === "string"
        ? rawAvatar.variantAngle
            .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, "")
            .replace(/\s+/gu, " ")
            .trim()
            .slice(0, 160) || undefined
        : undefined;
    const validCutoutStyles = ["talking", "silent_reaction"] as const;
    const validDemoAudioModes = ["voiceover", "original"] as const;
    const validSilentReactionModels = ["wan_3_0", "kling_3_0", "seedance_2_5"] as const;
    const validBeatPositions = ["top", "middle", "bottom"] as const;
    const demoAudioModeValid =
      !isJsonObject(rawAvatar) ||
      rawAvatar.demoAudioMode === undefined ||
      (typeof rawAvatar.demoAudioMode === "string" &&
        (validDemoAudioModes as readonly string[]).includes(rawAvatar.demoAudioMode));
    const parsedDemoAudioMode: "voiceover" | "original" =
      isJsonObject(rawAvatar) && rawAvatar.demoAudioMode === "original"
        ? "original"
        : "voiceover";
    const keepOriginalDemoAudio =
      (parsedMode === "talk_demo" || parsedMode === "sandwich") &&
      parsedDemoAudioMode === "original";
    const keepAnyDemoAudio =
      (parsedMode === "talk_demo" || parsedMode === "sandwich" || parsedMode === "cutout") &&
      parsedDemoAudioMode === "original";
    const cutoutStyleValid =
      !isJsonObject(rawAvatar) ||
      rawAvatar.cutoutStyle === undefined ||
      (typeof rawAvatar.cutoutStyle === "string" &&
        (validCutoutStyles as readonly string[]).includes(rawAvatar.cutoutStyle));
    const parsedCutoutStyle: "talking" | "silent_reaction" =
      isJsonObject(rawAvatar) && rawAvatar.cutoutStyle === "silent_reaction"
        ? "silent_reaction"
        : "talking";
    const isSilentReactionCutout =
      parsedMode === "cutout" && parsedCutoutStyle === "silent_reaction";
    const cutoutGestureCue =
      isJsonObject(rawAvatar) && typeof rawAvatar.cutoutGestureCue === "string"
        ? rawAvatar.cutoutGestureCue
            .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, "")
            .replace(/\s+/gu, " ")
            .trim()
            .slice(0, 400) || undefined
        : undefined;
    const reactionMotionPrompt =
      isJsonObject(rawAvatar) && typeof rawAvatar.reactionMotionPrompt === "string"
        ? rawAvatar.reactionMotionPrompt
            .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, "")
            .replace(/\s+/gu, " ")
            .trim()
            .slice(0, 600) || undefined
        : undefined;
    let reactionDurationSeconds: number | undefined;
    let reactionDurationValid = true;
    if (isJsonObject(rawAvatar) && rawAvatar.reactionDurationSeconds !== undefined) {
      if (
        typeof rawAvatar.reactionDurationSeconds === "number" &&
        Number.isFinite(rawAvatar.reactionDurationSeconds) &&
        rawAvatar.reactionDurationSeconds >= 1.5 &&
        rawAvatar.reactionDurationSeconds <= 6
      ) {
        reactionDurationSeconds = Math.round(rawAvatar.reactionDurationSeconds * 1000) / 1000;
      } else {
        reactionDurationValid = false;
      }
    }
    const cutoutEndsAtSplit =
      isJsonObject(rawAvatar) && typeof rawAvatar.cutoutEndsAtSplit === "boolean"
        ? rawAvatar.cutoutEndsAtSplit
        : undefined;
    const usePairedAudio =
      isJsonObject(rawAvatar) && typeof rawAvatar.usePairedAudio === "boolean"
        ? rawAvatar.usePairedAudio
        : undefined;
    const textOverlayBeats: CutoutTextOverlayBeat[] = [];
    let textOverlayBeatsValid = true;
    if (isJsonObject(rawAvatar) && rawAvatar.textOverlayBeats !== undefined) {
      if (!Array.isArray(rawAvatar.textOverlayBeats) || rawAvatar.textOverlayBeats.length > 10) {
        textOverlayBeatsValid = false;
      } else {
        for (const rawBeat of rawAvatar.textOverlayBeats) {
          if (!isJsonObject(rawBeat)) {
            textOverlayBeatsValid = false;
            break;
          }
          const startSec = typeof rawBeat.startSec === "number" ? rawBeat.startSec : Number.NaN;
          const endSec = typeof rawBeat.endSec === "number" ? rawBeat.endSec : Number.NaN;
          if (
            !Number.isFinite(startSec) ||
            !Number.isFinite(endSec) ||
            startSec < 0 ||
            endSec <= startSec ||
            endSec > 30
          ) {
            textOverlayBeatsValid = false;
            break;
          }
          if (
            typeof rawBeat.text !== "string" ||
            /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/u.test(rawBeat.text)
          ) {
            textOverlayBeatsValid = false;
            break;
          }
          const cleanedText = rawBeat.text.trim();
          if (!cleanedText || cleanedText.length > 120) {
            textOverlayBeatsValid = false;
            break;
          }
          let position: CutoutTextOverlayBeat["position"];
          if (rawBeat.position !== undefined) {
            if (
              typeof rawBeat.position !== "string" ||
              !(validBeatPositions as readonly string[]).includes(rawBeat.position)
            ) {
              textOverlayBeatsValid = false;
              break;
            }
            position = rawBeat.position as CutoutTextOverlayBeat["position"];
          }
          textOverlayBeats.push({
            startSec: Math.round(startSec * 1000) / 1000,
            endSec: Math.round(endSec * 1000) / 1000,
            text: cleanedText,
            ...(position ? { position } : {}),
          });
        }
      }
    }
    const maxTotalSeconds =
      isJsonObject(rawAvatar) &&
      typeof rawAvatar.maxTotalSeconds === "number" &&
      Number.isFinite(rawAvatar.maxTotalSeconds) &&
      rawAvatar.maxTotalSeconds > 0
        ? rawAvatar.maxTotalSeconds
        : undefined;
    const needsBg = parsedMode === "talk_demo" || parsedMode === "sandwich" || parsedMode === "cutout";
    const needsScene = parsedMode !== null && parsedMode !== "cutout";
    const isSourceAudioMotion = Boolean(
      isJsonObject(rawAvatar) && rawAvatar.useSourceAudioMotion === true,
    );
    const sourceVideoUrl = isJsonObject(rawAvatar)
      ? getOptionalHttpsUrl(rawAvatar.sourceVideoUrl)
      : undefined;
    const sourceMotionSegments: Array<{ role: "hook" | "outro"; startSec: number; endSec: number }> = [];
    let sourceMotionSegmentsValid = !isSourceAudioMotion;
    if (isSourceAudioMotion && isJsonObject(rawAvatar) && Array.isArray(rawAvatar.sourceMotionSegments)) {
      const expectedCount = parsedMode === "sandwich" ? 2 : 1;
      if (rawAvatar.sourceMotionSegments.length === expectedCount) {
        sourceMotionSegmentsValid = true;
        for (let idx = 0; idx < rawAvatar.sourceMotionSegments.length; idx += 1) {
          const rawSeg = rawAvatar.sourceMotionSegments[idx];
          if (!isJsonObject(rawSeg)) {
            sourceMotionSegmentsValid = false;
            break;
          }
          const expectedRole = idx === 0 ? "hook" : "outro";
          const startSec = typeof rawSeg.startSec === "number" ? rawSeg.startSec : Number.NaN;
          const endSec = typeof rawSeg.endSec === "number" ? rawSeg.endSec : Number.NaN;
          const dur = endSec - startSec;
          if (
            rawSeg.role !== expectedRole ||
            !Number.isFinite(startSec) ||
            !Number.isFinite(endSec) ||
            startSec < 0 ||
            dur < 0.5 ||
            dur > 30 ||
            (idx > 0 && startSec < sourceMotionSegments[idx - 1]!.endSec)
          ) {
            sourceMotionSegmentsValid = false;
            break;
          }
          sourceMotionSegments.push({
            role: expectedRole,
            startSec: Math.round(startSec * 1000) / 1000,
            endSec: Math.round(endSec * 1000) / 1000,
          });
        }
      }
    }
    const silentReactionModelValid =
      typeof model === "string" &&
      (validSilentReactionModels as readonly string[]).includes(model);
    const reapiDemoVideoModelValid =
      model === "seedance_2_5" || model === "wan_3_0" || model === "kling_4_0";
    const isReapiDemoVideo = Boolean(
      !isSourceAudioMotion &&
        !isSilentReactionCutout &&
        provider === "reapi" &&
        keepOriginalDemoAudio &&
        reapiDemoVideoModelValid,
    );
    const isMagi2Cutout = Boolean(
      !isSourceAudioMotion &&
        !isSilentReactionCutout &&
        parsedMode === "cutout" &&
        provider === "reapi" &&
        model === "magi_2",
    );
    const reapiDemoAudioInvalid =
      sharedInput.referenceAudioUrls.length > 1 ||
      (sharedInput.referenceAudioUrls.length === 1 &&
        model !== "seedance_2_5" &&
        model !== "wan_3_0" &&
        model !== "magi_2");
    const commonInvalid =
      !isJsonObject(rawAvatar) ||
      rawAvatar.version !== 1 ||
      !parsedMode ||
      !demoAudioModeValid ||
      (parsedDemoAudioMode === "original" && parsedMode !== "talk_demo" && parsedMode !== "sandwich" && parsedMode !== "cutout") ||
      !cutoutStyleValid ||
      !reactionDurationValid ||
      !textOverlayBeatsValid ||
      (parsedCutoutStyle === "silent_reaction" && parsedMode !== "cutout") ||
      !bgValid ||
      (needsBg && backgroundMedia.length < 1) ||
      promptMode !== "direct" ||
      hasStartingFrame ||
      sharedInput.talkingHeadAutoScene !== undefined ||
      savedInput.exploreFormat !== "hook" ||
      savedInput.workflow !== "talking_head" ||
      (job.user_id && job.user_id !== sharedInput.userId) ||
      sharedInput.referenceImageUrls.length < 1 ||
      sharedInput.referenceImageUrls.length > 5 ||
      (sourceFrameUrl && sharedInput.referenceImageUrls.includes(sourceFrameUrl));
    const modeSpecificInvalid = isSourceAudioMotion
      ? provider !== "reapi" ||
        model !== "kling_motion_control" ||
        parsedMode === "cutout" ||
        !sourceFrameUrl ||
        !sourceVideoUrl ||
        !sourceMotionSegmentsValid ||
        sharedInput.referenceAudioUrls.length > 0 ||
        Boolean(sharedInput.referenceVideoUrl)
      : isSilentReactionCutout
      ? provider !== "reapi" || !silentReactionModelValid
      : isMagi2Cutout
        ? !hookScript ||
          hookScript.length > 1000 ||
          reapiDemoAudioInvalid
      : isReapiDemoVideo
        ? !hookScript ||
          hookScript.length > 1000 ||
          (parsedMode === "sandwich" && !outroScript) ||
          (needsScene && !sourceFrameUrl && !parsedSceneSetting) ||
          reapiDemoAudioInvalid
        : !voiceId ||
          !hookScript ||
          hookScript.length > 1000 ||
          (!keepOriginalDemoAudio && (parsedMode === "talk_demo" || parsedMode === "sandwich") && !demoScript) ||
          (parsedMode === "sandwich" && !outroScript) ||
          (needsScene && !sourceFrameUrl && !parsedSceneSetting) ||
          model !== "heygen_avatar_6" ||
          (provider !== "heygen" && provider !== "openrouter");
    if (commonInvalid || modeSpecificInvalid) {
      throw new ProviderRequestNotSubmittedError(
        isSourceAudioMotion
          ? "Original sound mode requires ReAPI Kling Motion Control, a verified Talking Head source video and frame, 1 to 5 influencer photos, and required demo media."
          : isSilentReactionCutout
          ? "Silent reaction Cutout generation requires ReAPI with WAN 3.0, Kling 3.0, or Seedance 2.5, 1 to 5 influencer photos, and at least 1 demo background item."
          : isMagi2Cutout
            ? "MAGI-2 Cutout generation requires ReAPI MAGI-2, a script, 1 to 5 influencer photos, and at least 1 demo background item."
          : isReapiDemoVideo
            ? "Talk + Demo video generation requires ReAPI with Seedance 2.5, WAN 3.0, or Kling 4.0, original demo audio, a script, 1 to 5 influencer photos, and demo media."
            : "Talking Head Avatar 6 generation requires a valid mode, ElevenLabs voice, script, 1 to 5 influencer photos, and required demo media.",
      );
    }
    if (!isSourceAudioMotion && !isSilentReactionCutout && isReapiDemoVideo) {
      const hookEst = estimateTalkingHeadAvatarSpeechSeconds({
        mode: "full",
        hookScript,
        voiceSpeed,
      });
      if (hookEst > 17) {
        throw new ProviderRequestNotSubmittedError(
          `Opening hook script is ~${hookEst.toFixed(1)}s; keep each on-camera clip within 15 seconds for ${model}.`,
        );
      }
      if (parsedMode === "sandwich" && outroScript) {
        const outroEst = estimateTalkingHeadAvatarSpeechSeconds({
          mode: "full",
          hookScript: outroScript,
          voiceSpeed,
        });
        if (outroEst > 17) {
          throw new ProviderRequestNotSubmittedError(
            `Closing CTA script is ~${outroEst.toFixed(1)}s; keep each on-camera clip within 15 seconds for ${model}.`,
          );
        }
      }
    } else if (!isSourceAudioMotion && !isSilentReactionCutout) {
      const estimatedSpeechSeconds = estimateTalkingHeadAvatarSpeechSeconds({
        mode: parsedMode,
        hookScript,
        demoScript: keepOriginalDemoAudio ? undefined : demoScript,
        outroScript,
        voiceSpeed,
        ...(keepOriginalDemoAudio ? { demoAudioMode: "original" as const } : {}),
      });
      if (parsedMode === "cutout") {
        const cutoutMaxSeconds = Math.min(30, maxTotalSeconds ?? 30);
        if (estimatedSpeechSeconds > cutoutMaxSeconds + 2) {
          throw new ProviderRequestNotSubmittedError(
            `Cutout Explainer scripts must stay within ${cutoutMaxSeconds} seconds (estimated ~${estimatedSpeechSeconds.toFixed(1)}s). Shorten your script before generating.`,
          );
        }
      } else {
        const estimatedOnCameraSeconds = estimateTalkingHeadAvatarSpeechSeconds({
          mode: parsedMode === "sandwich" ? "sandwich" : "full",
          hookScript,
          ...(parsedMode === "sandwich" ? { outroScript } : {}),
          voiceSpeed,
        });
        const onCameraMaxSeconds =
          parsedMode === "full" && maxTotalSeconds !== undefined
            ? Math.min(60, maxTotalSeconds)
            : 60;
        if (estimatedOnCameraSeconds > onCameraMaxSeconds + 2) {
          throw new ProviderRequestNotSubmittedError(
            `Talking Head Avatar 6 on-camera scripts must stay within ${onCameraMaxSeconds} seconds (estimated ~${estimatedOnCameraSeconds.toFixed(1)}s).`,
          );
        }
        const totalMaxSeconds = Math.min(90, maxTotalSeconds ?? 90);
        if (estimatedSpeechSeconds > totalMaxSeconds + 2) {
          throw new ProviderRequestNotSubmittedError(
            `Talking Head Avatar 6 scripts must stay within ${totalMaxSeconds} seconds (estimated ~${estimatedSpeechSeconds.toFixed(1)}s).`,
          );
        }
      }
    }
    sharedInput.talkingHeadAvatar = {
      version: 1,
      mode: parsedMode,
      ...(isSourceAudioMotion
        ? {
            useSourceAudioMotion: true as const,
            sourceVideoUrl: sourceVideoUrl!,
            sourceMotionSegments,
          }
        : {}),
      ...(keepAnyDemoAudio || (isSourceAudioMotion && parsedMode !== "full") ? { demoAudioMode: "original" as const } : {}),
      ...(rawAvatar.cutoutStyle !== undefined ? { cutoutStyle: parsedCutoutStyle } : {}),
      ...(cutoutGestureCue ? { cutoutGestureCue } : {}),
      ...(reactionMotionPrompt ? { reactionMotionPrompt } : {}),
      ...(reactionDurationSeconds !== undefined ? { reactionDurationSeconds } : {}),
      ...(cutoutEndsAtSplit !== undefined ? { cutoutEndsAtSplit } : {}),
      ...(isSilentReactionCutout ? { reactionModel: model as SilentReactionCutoutModel } : {}),
      ...(textOverlayBeats.length > 0 ? { textOverlayBeats } : {}),
      ...(usePairedAudio !== undefined ? { usePairedAudio } : {}),
      voiceId: isSourceAudioMotion || isSilentReactionCutout || isMagi2Cutout || isReapiDemoVideo ? (voiceId ?? "") : voiceId!,
      voiceModelId,
      voiceSpeed,
      hookScript: isSourceAudioMotion ? "" : hookScript,
      ...(!isSourceAudioMotion && !keepOriginalDemoAudio && demoScript ? { demoScript } : {}),
      ...(!isSourceAudioMotion && outroScript ? { outroScript } : {}),
      cutoutLayout: parsedLayout,
      cutoutOutline,
      burnCaptions: isSourceAudioMotion || isReapiDemoVideo ? false : burnCaptions,
      ...(!isSourceAudioMotion && (burnCaptions || textOverlayBeats.length > 0) && captionStyle ? { captionStyle } : {}),
      ...(!isSourceAudioMotion && typeof rawAvatar.deliveryStyle === "string" && rawAvatar.deliveryStyle.trim()
        ? { deliveryStyle: rawAvatar.deliveryStyle.replace(/\s+/gu, " ").trim().slice(0, 240) }
        : {}),
      ...(referenceScenePrompt ? { referenceScenePrompt } : {}),
      ...(variantLabel ? { variantLabel } : {}),
      ...(variantAngle ? { variantAngle } : {}),
      ...(maxTotalSeconds !== undefined ? { maxTotalSeconds } : {}),
      ...(typeof rawAvatar.referenceId === "string" && /^[a-z0-9][a-z0-9_-]{1,79}$/.test(rawAvatar.referenceId)
        ? { referenceId: rawAvatar.referenceId }
        : {}),
      ...(typeof rawAvatar.sourceSha256 === "string" && hex64.test(rawAvatar.sourceSha256)
        ? { sourceSha256: rawAvatar.sourceSha256 }
        : {}),
      ...(typeof rawAvatar.frameSha256 === "string" && hex64.test(rawAvatar.frameSha256)
        ? { frameSha256: rawAvatar.frameSha256 }
        : {}),
      ...(sourceFrameUrl ? { sourceFrameUrl } : {}),
      ...(!isSourceAudioMotion && parsedSceneSetting ? { sceneSetting: parsedSceneSetting } : {}),
      backgroundMedia,
    };
    sharedInput.generateAudio = isSilentReactionCutout
      ? (sharedInput.generateAudio ?? false)
      : true;
  }
  if (savedInput.wallTextAutoScene !== undefined) {
    const rawAuto = savedInput.wallTextAutoScene;
    const hex64 = /^[a-f0-9]{64}$/;
    const refIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
    const parsedAuto =
      isJsonObject(rawAuto) &&
      rawAuto.version === 1 &&
      typeof rawAuto.referenceId === "string" &&
      refIdPattern.test(rawAuto.referenceId) &&
      typeof rawAuto.sourceSha256 === "string" &&
      hex64.test(rawAuto.sourceSha256) &&
      typeof rawAuto.frameSha256 === "string" &&
      hex64.test(rawAuto.frameSha256)
        ? {
            version: 1 as const,
            referenceId: rawAuto.referenceId,
            sourceSha256: rawAuto.sourceSha256,
            frameSha256: rawAuto.frameSha256,
            sourceFrameUrl: getOptionalHttpsUrl(rawAuto.sourceFrameUrl),
          }
        : null;
    if (
      !parsedAuto ||
      !parsedAuto.sourceFrameUrl ||
      promptMode !== "direct" ||
      provider !== "reapi" ||
      !isHookStartingFrameVideoModel(model) ||
      hasStartingFrame ||
      sharedInput.talkingHeadAutoScene !== undefined ||
      savedInput.exploreFormat !== "wall_text" ||
      (job.user_id && job.user_id !== sharedInput.userId) ||
      sharedInput.avatarImageUrl ||
      sharedInput.referenceVideoUrl ||
      sharedInput.referenceVideoMode !== undefined ||
      sharedInput.referenceAudioUrls.length > 0 ||
      sharedInput.referenceAudioDurationSeconds.length > 0 ||
      sharedInput.referenceImageUrls.length < 1 ||
      sharedInput.referenceImageUrls.length > 5 ||
      sharedInput.referenceImageUrls.includes(parsedAuto.sourceFrameUrl) ||
      !hookStartingFrameVideoDurations(model).includes(sharedInput.durationSeconds)
    ) {
      throw new ProviderRequestNotSubmittedError(
        "Text on screen automatic scene generation requires a verified source frame, 1 to 5 influencer photos, ReAPI, and a supported video model and duration.",
      );
    }
    sharedInput.wallTextAutoScene = {
      version: 1,
      referenceId: parsedAuto.referenceId,
      sourceSha256: parsedAuto.sourceSha256,
      frameSha256: parsedAuto.frameSha256,
      sourceFrameUrl: parsedAuto.sourceFrameUrl,
    };
    sharedInput.generateAudio = sharedInput.generateAudio ?? false;
  }
  if (savedInput.startingFrameMode !== undefined && !hasStartingFrame) {
    throw new ProviderRequestNotSubmittedError("The saved identity route is missing its starting frame.");
  }
  if (hasStartingFrame) {
    const receipt = parseHookKeyframeGenerationReceipt(job.input_json.startingFrameReceipt);
    const imageUrl = getOptionalHttpsUrl(job.input_json.startingFrameImageUrl);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const assetId = job.input_json.startingFrameAssetId;
    const imageJobId = job.input_json.startingFrameJobId;
    const uploaded = savedInput.startingFrameSource === "upload";
    const directIdentityFrame = savedInput.startingFrameMode === "first_frame_with_identity";
    if (savedInput.startingFrameMode !== undefined && (!directIdentityFrame || model !== "google_omni" || provider !== "gemini")) {
      throw new ProviderRequestNotSubmittedError("The saved starting-frame identity route is invalid.");
    }
    const validFrameSource = uploaded
      ? imageJobId === undefined && savedInput.startingFrameReceipt === undefined && savedInput.hookSourceTimeline === undefined &&
        savedInput.referenceId == null && (provider === "reapi" || directIdentityFrame) && job.user_id === sharedInput.userId && savedInput.ownedImageReferences !== undefined
      : savedInput.startingFrameSource === undefined && typeof imageJobId === "string" && uuid.test(imageJobId) &&
        receipt?.ownerId === sharedInput.userId && receipt.referenceId === savedInput.referenceId;
    const photos = sharedInput.referenceImageUrls;
    const roles = job.input_json.personReference;
    const faceRolesValid = photos.length ? isJsonObject(roles) && roles.version === 1 && roles.mainImageUrl === photos[0] &&
      Array.isArray(roles.supportingImageUrls) && roles.supportingImageUrls.length === photos.length - 1 &&
      roles.supportingImageUrls.every((url, index) => url === photos[index + 1]) &&
      Object.keys(roles).every(key => ["version", "mainImageUrl", "supportingImageUrls"].includes(key)) : roles === undefined;
    const legacyGoogleOmni = model === "google_omni" && provider === "gemini";
    const durationAllowed = legacyGoogleOmni
      ? Number.isInteger(sharedInput.durationSeconds) && sharedInput.durationSeconds >= 3 && sharedInput.durationSeconds <= 10
      : hookStartingFrameVideoDurations(model).includes(sharedInput.durationSeconds);
    if (promptMode !== "direct" || !isHookStartingFrameVideoModel(model) || (!legacyGoogleOmni && provider !== hookStartingFrameVideoProvider(model)) ||
      (job.input_json.exploreFormat !== "hook" && job.input_json.exploreFormat !== "wall_text") || job.input_json.generationIntent !== "animate_starting_frame" ||
      !imageUrl || typeof assetId !== "string" || !uuid.test(assetId) || !validFrameSource ||
      (job.user_id && job.user_id !== sharedInput.userId) || sharedInput.avatarImageUrl || !faceRolesValid ||
      (photos.length > 0 && job.user_id !== sharedInput.userId) ||
      photos.length > (legacyGoogleOmni ? 5 : hookStartingFrameFaceReferenceLimit(model)) ||
      (photos.length > 0 && !legacyGoogleOmni && hookStartingFrameFaceReferenceRoute(model, savedInput.startingFrameMode) !== "frame_and_references") || photos.includes(imageUrl ?? "") ||
      sharedInput.referenceAudioUrls.length || sharedInput.referenceAudioDurationSeconds.length || sharedInput.referenceVideoUrl ||
      job.input_json.referenceVideoDurationSeconds != null || job.input_json.referenceVideoMode !== undefined ||
      !durationAllowed) {
      throw new ProviderRequestNotSubmittedError("Starting-frame animation requires its owned image receipt and a supported model/duration. New Omni jobs use the starting image alone; source video and audio references cannot be mixed into this request.");
    }
    Object.assign(sharedInput, {
      startingFrameImageUrl: imageUrl, startingFrameAssetId: assetId,
      ...(uploaded ? { startingFrameSource: "upload" } : { startingFrameJobId: imageJobId, startingFrameReceipt: receipt }),
      generateAudio: sharedInput.generateAudio ?? false,
    });
    if (job.input_json.hookSourceTimeline !== undefined) {
      if (job.input_json.exploreFormat !== "hook" || !receipt) throw new ProviderRequestNotSubmittedError("Original-opening trim is only valid for Hook videos.");
      try { Object.assign(sharedInput, { hookSourceTimeline: parseHookSourceTimeline(job.input_json.hookSourceTimeline, receipt, sharedInput.durationSeconds, hookStartingFrameVideoDurations(model).at(-1)) }); }
      catch { throw new ProviderRequestNotSubmittedError("This original-opening action timeline could not be verified. No new video was submitted."); }
    }
  }
  if (!hasStartingFrame && job.input_json.hookSourceTimeline !== undefined) throw new ProviderRequestNotSubmittedError("Original-opening trim requires its approved starting image.");
  if (job.input_json.ownedImageReferences !== undefined) {
    try {
      const ownedImages = parseOwnedVideoImages(job.input_json.ownedImageReferences,
        [...(sharedInput.startingFrameImageUrl ? [sharedInput.startingFrameImageUrl] : []), ...sharedInput.referenceImageUrls]);
      if (sharedInput.startingFrameSource === "upload" && ownedImages.images[0]?.assetId !== sharedInput.startingFrameAssetId) throw new Error("Wrong starting frame");
      Object.assign(sharedInput, { ownedImageReferences: ownedImages });
    } catch { throw new ProviderRequestNotSubmittedError("The saved owned image selection no longer matches this video request."); }
  }

  if (promptMode === "direct") {
    return { ...sharedInput, promptMode: "direct" };
  }

  return {
    ...sharedInput,
    cameraStyle: getChoice(
      job.input_json.cameraStyle,
      hookVideoCameraStyles,
      "cameraStyle",
    ),
    emotion: getChoice(job.input_json.emotion, hookVideoEmotions, "emotion"),
    productDescription: getOptionalText(
      job.input_json.productDescription,
      MAX_PRODUCT_DESCRIPTION_LENGTH,
    ),
    productName: getOptionalText(
      job.input_json.productName,
      MAX_PRODUCT_NAME_LENGTH,
    ),
    promptMode: "ugc_template",
  };
}

function getOutputDurationSeconds(input: GenerateHookVideoInput, provider: HookVideoProvider) {
  if (input.model === "wan_3_0" && (provider === "openrouter" || provider === "runway" || provider === "reapi")) return input.durationSeconds;
  if (input.model === "seedance_2_5" && (provider === "runway" || provider === "openrouter" || provider === "reapi")) return input.durationSeconds;
  if (input.model === "flux_3" && provider === "reapi") return input.durationSeconds;
  if (input.model === "magi_2" && provider === "reapi") return input.durationSeconds;
  return input.referenceVideoUrl
    ? input.referenceVideoDurationSeconds ?? input.durationSeconds
    : input.durationSeconds;
}

function getGenerationDurationSeconds(value: Json | undefined, model: GenerateHookVideoBaseInput["model"]) {
  if (model === "heygen_avatar_6") {
    if (value === undefined) return 5;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 3 || value > 60) {
      throw new ProviderRequestNotSubmittedError("Avatar 6 billed duration must be between 3 and 60 seconds.");
    }
    return value;
  }
  if (model === "magi_2") {
    if (value === undefined) return 5;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 4 || value > 30) {
      throw new ProviderRequestNotSubmittedError("MAGI-2 duration must be between 4 and 30 seconds.");
    }
    return value;
  }
  if (model === "wan_3_0") {
    if (value === undefined) return 5;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 2 || value > 30) {
      throw new ProviderRequestNotSubmittedError("WAN 3.0 duration must be between 2 and 30 seconds.");
    }
    return value;
  }
  if (model === "flux_3") {
    if (value === undefined) return 5;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 5 || value > 20) {
      throw new ProviderRequestNotSubmittedError("FLUX 3 duration must be between 5 and 20 seconds.");
    }
    return value;
  }
  if (model === "seedance_2_5" || model === "kling_3_0" || model === "kling_motion_control" || model === "google_omni") {
    if (value === undefined) return 4;
    const minimum = model === "seedance_2_5" ? 4 : 3;
    const maximum = model === "seedance_2_5" || model === "kling_motion_control" ? 30 : model === "kling_3_0" ? 15 : 10;
    if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > maximum) {
      throw new ProviderRequestNotSubmittedError(`Choose a whole-number duration from ${minimum} to ${maximum} seconds for this model.`);
    }
    return value;
  }
  return typeof value === "number" && Number.isInteger(value) && value >= 3 && value <= 30
    ? value
    : 4;
}

function getReferenceAudioDurations(value: Json | undefined, maxSeconds: number): number[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(seconds => typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0 || seconds > maxSeconds)) {
    throw new ProviderRequestNotSubmittedError(`Audio references must be ${maxSeconds} seconds or shorter for this model.`);
  }
  return value as number[];
}

function getGenerationResolution(
  value: Json | undefined,
  model: GenerateHookVideoBaseInput["model"],
): HookVideoResolution {
  if (model === "heygen_avatar_6" || model === "magi_2") {
    if (value !== undefined && value !== "1080p") {
      throw new ProviderRequestNotSubmittedError(`${model === "magi_2" ? "MAGI-2" : "Avatar 6"} supports 1080p video quality.`);
    }
    return "1080p";
  }
  if (model === "wan_3_0" && value !== undefined && !hookVideoResolutions.includes(value as HookVideoResolution)) {
    throw new ProviderRequestNotSubmittedError("WAN 3.0 supports 480p, 720p or 1080p video quality.");
  }
  const resolution =
    getOptionalChoice(value, hookVideoResolutions) ?? "720p";

  if (model === "seedance_2_5" && resolution === "1080p") {
    throw new Error("Seedance 2.5 supports 480p or 720p video quality.");
  }

  if (model === "google_omni" && resolution === "480p") {
    throw new Error("Google Omni supports 720p or 1080p video quality.");
  }

  return resolution;
}

function getOptionalDurationSeconds(value: Json | undefined, maxDurationSeconds: number) {
  if (typeof value !== "number") {
    return undefined;
  }

  if (!Number.isFinite(value) || value <= 0 || value > maxDurationSeconds) {
    throw new Error(`generate_hook_video reference video must be ${maxDurationSeconds} seconds or shorter.`);
  }

  return value;
}

function isJsonObject(value: Json | undefined): value is Record<string, Json | undefined> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function getText(value: Json | undefined, fieldName: string, maxLength: number | undefined) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`generate_hook_video requires input.${fieldName}.`);
  }

  return maxLength === undefined ? value.trim() : value.trim().slice(0, maxLength);
}

function getOptionalText(value: Json | undefined, maxLength: number) {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  return value.trim().slice(0, maxLength);
}

function getChoice<TValue extends string>(
  value: Json | undefined,
  options: readonly TValue[],
  fieldName: string,
) {
  if (typeof value === "string" && options.includes(value as TValue)) {
    return value as TValue;
  }

  throw new Error(`generate_hook_video has invalid input.${fieldName}.`);
}

function getOptionalChoice<TValue extends string>(
  value: Json | undefined,
  options: readonly TValue[],
) {
  if (typeof value === "string" && options.includes(value as TValue)) {
    return value as TValue;
  }

  return undefined;
}

function getOptionalHttpsUrl(value: Json | undefined) {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  try {
    const url = new URL(value.trim());

    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function getReferenceImageUrls(value: Json | undefined, fallback: Json | undefined): string[] {
  if (value === undefined) {
    const url = getOptionalHttpsUrl(fallback);
    return url ? [url] : [];
  }
  if (!Array.isArray(value) || value.length > 30) {
    throw new Error("generate_hook_video has invalid reference images.");
  }
  const urls = value.map(getOptionalHttpsUrl);
  if (urls.some((url) => !url) || new Set(urls).size !== urls.length) {
    throw new Error("generate_hook_video has invalid reference images.");
  }
  return urls as string[];
}

function getReferenceAudioUrls(value: Json | undefined): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 30) {
    throw new Error("generate_hook_video has invalid audio references.");
  }
  const urls = value.map(getOptionalHttpsUrl);
  if (urls.some((url) => !url) || new Set(urls).size !== urls.length) {
    throw new Error("generate_hook_video has invalid audio references.");
  }
  return urls as string[];
}

function getPathSegment(value: Json | undefined, fieldName: string) {
  if (typeof value !== "string") {
    throw new Error(`generate_hook_video requires input.${fieldName}.`);
  }

  const cleanValue = value
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  if (!cleanValue) {
    throw new Error(`generate_hook_video requires input.${fieldName}.`);
  }

  return cleanValue;
}
