import "server-only";

import { NextResponse } from "next/server";

import { getMissingJobQueueEnvVars } from "@/lib/queues/job-queue";
import { checkLocalAppWorker } from "@/lib/jobs/local-starting-frame";
import { requireAIStudioProUser } from "@/lib/ai-studio/server-access";
import {
  getAIStudioPromptLengthError,
  getAIStudioVideoPromptMaxLength,
  normalizeAIStudioPrompt,
} from "@/lib/ai-studio/prompt-policy";
import {
  parseAIStudioGenerationQuantity,
  isAIStudioGenerationQuantity,
  parseAIStudioVideoDuration,
  parseAIStudioVideoAspectRatio,
  parseAIStudioVideoModel,
  parseAIStudioVideoResolution,
  isAIStudioVideoResolutionSupported,
  AI_STUDIO_VIDEO_MODELS,
  isAIStudioVideoModelAvailable,
  getAIStudioVideoModelLabel,
  getAIStudioVideoDurations,
  getAIStudioVideoResolutions,
  type AIStudioVideoModel,
} from "@/lib/ai-studio/generation-settings";
import { isExploreHookVideoId } from "@/lib/explore/hook-video-library";
import { isExploreWallTextVideoId } from "@/lib/explore/wall-text-video-library";
import { getGenerationReferenceSoundtrack } from "@/worker/src/lib/explore-reference-soundtrack";
import { personReferenceRoles } from "@/lib/explore/person-reference";
import { buildExploreGenerationInstructions } from "@/lib/explore/generation-input-instructions";
import { buildStartingFrameAnimationPrompt } from "@/lib/explore/starting-frame-workflow";
import { REFERENCE_PERFORMANCE_INTRO } from "@/lib/explore/reference-video-prompts";
import { resolveApprovedHookStartingFrame } from "@/lib/explore/hook-keyframe-result";
import { UPLOADED_STARTING_FRAME_PROJECT, uploadedStartingFrameRatio } from "@/lib/explore/uploaded-starting-frame";
import { createHookSourceTimeline } from "@/worker/src/lib/hook-source-timeline";
import { isHookStartingFrameVideoModel, hookStartingFrameVideoDurations, hookStartingFrameVideoProvider, hookStartingFrameFaceReferenceLimit } from "@/worker/src/lib/hook-starting-frame-video";

import { getExploreVideoPromptMaxLength, WALL_TEXT_VIDEO_BACKGROUND_INSTRUCTIONS } from "@/lib/explore/format-generation-prompt";
import { resolveGalleryGenerationVideo } from "@/lib/explore/generation-video-reference";
import {
  DEFAULT_MOTION_CONTROL_PROMPT,
  getMotionControlBilledDuration,
  resolveMotionControlSceneTimeSeconds,
} from "@/lib/explore/hook-motion-control";
import {
  buildTalkingHeadAutoPrompt,
  computeTalkingHeadBackgroundDemoSeconds,
  computeTalkingHeadBatchBilledSecondsPerVideo,
  getTalkingHeadAutoDurations,
  getTalkingHeadAutoScriptError,
  isTalkingHeadAutoModel,
  isTalkingHeadDemoAudioMode,
  isTalkingHeadDemoPlaybackSpeed,
  isTalkingHeadDemoVideoModel,
  normalizeTalkingHeadDeliveryStyle,
  supportsTalkingHeadVoiceReference,
  TALKING_HEAD_AUTO_MAX_PHOTOS,
  talkingHeadModeSupportsDemoAudioToggle,
  talkingHeadModeSupportsDemoVideoModel,
  talkingHeadModeSupportsOriginalDemoAudio,
  type TalkingHeadAutoModel,
  type TalkingHeadBusinessTone,
  type TalkingHeadDemoAudioMode,
  type TalkingHeadDemoPlaybackSpeed,
} from "@/lib/explore/talking-head-auto-scene";
import {
  DEFAULT_AVATAR_CAPTION_STYLE,
  DEFAULT_ELEVENLABS_AVATAR_MODEL_ID,
  estimateTalkingHeadAvatarDurations,
  getTalkingHeadAvatarMaxBackgroundItems,
  getTalkingHeadAvatarValidationError,
  isAvatarCaptionStyle,
  isCutoutAvatarLayout,
  isCutoutStyle,
  isSilentReactionCutoutModel,
  isTalkingHeadAvatarMode,
  isTalkingHeadSceneSetting,
  TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS,
  talkingHeadAvatarModeRequiresBackgroundMedia,
  talkingHeadAvatarModeRequiresSceneReference,
  type AvatarCaptionStyle,
  type CutoutAvatarLayout,
  type CutoutStyle,
  type CutoutTextOverlayBeat,
  type SilentReactionCutoutModel,
  type TalkingHeadAvatarMode,
  type TalkingHeadSceneSetting,
} from "@/lib/explore/workflow-recipes";
import { parseLibraryViralBlueprint } from "@/lib/explore/library-excel-contract";
import {
  buildWallTextAutoAnimationPrompt,
  getWallTextAutoDurations,
  isWallTextAutoModel,
  WALL_TEXT_AUTO_MAX_PHOTOS,
  type WallTextAutoModel,
} from "@/lib/explore/wall-text-auto-scene";
import { canAccessCreatorAccounts, isCreatorAccountReference } from "@/lib/explore/creator-account-access";
import { OMNI_EDIT_MAX_VIDEO_SECONDS } from "@/worker/src/lib/video-reference-input";
import { FirebaseAuthRequestError } from "@/lib/firebase/server-auth";
import {
  getBackgroundJobById,
  getMissingBackgroundJobStorageEnvVars,
  type Json,
} from "@/lib/jobs/background-jobs";
import { getPublicBackgroundJob } from "@/lib/jobs/background-job-contract";
import { createAndDispatchBackgroundJob } from "@/lib/jobs/background-job-service";
import { validateVideoImage } from "./video-image-validation";
import { parseOwnedVideoImages, type OwnedVideoImages } from "@/worker/src/lib/video-image-reference-contract";
import { canonicalMediaReference, isTrustedMediaReferenceUrl as isTrustedStorageUrl } from "@/lib/media/media-reference";
import { getMediaAssetForOwner, getMediaAssetsForOwnerByUrls } from "@/lib/media/media-storage";
import { getVideoReferencePolicy, getVideoTimedReferenceError } from "@/lib/ai-studio/video-reference-policy";
import {
  BillingAccessError,
  deliverBillingUsageForJob,
  getGenerationCreditCost,
  releaseBillingCredits,
  reserveBillingCredits,
} from "@/lib/billing/subscription-db";

type GenerateVideoRequest = {
  autoTalkingHeadScene?: unknown;
  talkingHeadAvatar?: unknown;
  wallTextAutoReference?: unknown;
  talkingHeadDeliveryStyle?: unknown;
  talkingHeadScript?: unknown;
  talkingHeadScriptReviewed?: unknown;
  automaticHookText?: unknown;
  exploreFormat?: unknown;
  workflow?: unknown;
  aspectRatio?: unknown;
  avatarImageUrl?: unknown;
  referenceImageUrls?: unknown;
  imageReferencePurpose?: unknown;
  generateAudio?: unknown;
  referenceAudioUrls?: unknown;
  referenceAudioAssetIds?: unknown;
  hookIdea?: unknown;
  idempotencyKey?: unknown;
  model?: unknown;
  prompt?: unknown;
  quantity?: unknown;
  referenceVideoDurationSeconds?: unknown;
  referenceVideoAssetId?: unknown;
  referenceVideoUrl?: unknown;
  referenceVideoMode?: unknown;
  useGalleryVideoReference?: unknown;
  referenceId?: unknown;
  referenceType?: unknown;
  referenceUrl?: unknown;
  durationSeconds?: unknown;
  resolution?: unknown;
  startingFrameAssetId?: unknown;
  startingFrameJobId?: unknown;
  startingFrameMode?: unknown;
};

function referenceSoundtrackInput(body: GenerateVideoRequest | null) {
  // New explicit sound controls own the entire soundtrack. Do not overwrite
  // requested speech with automatically paired gallery music.
  if (body?.exploreFormat === "hook" || body?.exploreFormat === "wall_text") return {};
  const reference = getGenerationReferenceSoundtrack({ referenceId: body?.referenceId, referenceType: body?.referenceType, exploreFormat: body?.exploreFormat });
  return reference ? { referenceSoundtrack: { version: 1, referenceId: reference.id, audioSha256: reference.audioSha256, volume: .2 } } : {};
}

type VideoJobOutput = {
  key?: unknown;
  mediaAssetId?: unknown;
  ok?: unknown;
  provider?: unknown;
  ratio?: unknown;
  url?: unknown;
  videoId?: unknown;
};

const VIDEO_JOB_TYPE = "generate_hook_video";
const TERMINAL_STATUSES = new Set(["cancelled", "completed", "failed"]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function cleanHttpsUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  try {
    const url = new URL(value.trim());

    if (url.protocol !== "https:") {
      return null;
    }

    return isTrustedStorageUrl(url.toString()) ? url.toString() : null;
  } catch {
    return null;
  }
}

function getMissingRuntimeEnv() {
  return Array.from(
    new Set([
      ...getMissingBackgroundJobStorageEnvVars(),
      ...getMissingJobQueueEnvVars([VIDEO_JOB_TYPE]),
    ]),
  );
}

function getSafeOutput(output: unknown) {
  if (!output || typeof output !== "object") {
    return null;
  }

  const videoOutput = output as VideoJobOutput;

  return {
    key: typeof videoOutput.key === "string" ? videoOutput.key : null,
    mediaAssetId:
      typeof videoOutput.mediaAssetId === "string"
        ? videoOutput.mediaAssetId
        : null,
    ok: videoOutput.ok === true,
    provider:
      typeof videoOutput.provider === "string" ? videoOutput.provider : null,
    ratio: typeof videoOutput.ratio === "string" ? videoOutput.ratio : null,
    url: typeof videoOutput.url === "string" ? videoOutput.url : null,
    videoId:
      typeof videoOutput.videoId === "string" ? videoOutput.videoId : null,
  };
}

export type ValidatedWorkflowVideoBatch = {
  amountPerVideo: number;
  inputs: Record<string, Json | undefined>[];
  requestKey: string;
  userId: string;
};

export async function handleAIStudioVideoGeneration(request: Request, options?: {
  /** Explore's atomic adapter runs only after the existing validation/access checks. */
  startBatch: (batch: ValidatedWorkflowVideoBatch) => Promise<Response>;
}) {
  let user;

  try {
    user = await requireAIStudioProUser(request);
    await checkLocalAppWorker(user);
  } catch (error) {
    const status =
      error instanceof FirebaseAuthRequestError ? error.status : 500;

    return NextResponse.json(
      {
        error:
          error instanceof FirebaseAuthRequestError
            ? error.message
            : "Could not verify your session.",
        ok: false,
      },
      { status },
    );
  }

  const body = (await request.json().catch(() => null)) as
    | GenerateVideoRequest
    | null;
  if (isCreatorAccountReference(body?.referenceId) && !canAccessCreatorAccounts(user)) return NextResponse.json({ ok: false, error: "This reference is unavailable." }, { status: 404 });
  if (isCreatorAccountReference(body?.referenceId) && !body?.startingFrameAssetId) return NextResponse.json({ ok: false, error: "Choose Recreate and approve a starting image for this private reference first." }, { status: 400 });
  const prompt = normalizeAIStudioPrompt(body?.prompt ?? body?.hookIdea);
  if (body?.autoTalkingHeadScene !== undefined && typeof body.autoTalkingHeadScene !== "boolean") {
    return NextResponse.json({ ok: false, error: "Choose a valid Talking Head generation mode." }, { status: 400 });
  }
  const isAutoTalkingHead = body?.autoTalkingHeadScene === true;
  if (
    body?.talkingHeadAvatar !== undefined &&
    body.talkingHeadAvatar !== null &&
    (typeof body.talkingHeadAvatar !== "object" || Array.isArray(body.talkingHeadAvatar))
  ) {
    return NextResponse.json({ ok: false, error: "Choose valid Talking Head Avatar 6 settings." }, { status: 400 });
  }
  const rawTalkingHeadAvatar =
    body?.talkingHeadAvatar && typeof body.talkingHeadAvatar === "object" && !Array.isArray(body.talkingHeadAvatar)
      ? (body.talkingHeadAvatar as {
          mode?: unknown;
          useSourceAudioMotion?: unknown;
          voiceId?: unknown;
          voiceModelId?: unknown;
          voiceSpeed?: unknown;
          hookScript?: unknown;
          demoScript?: unknown;
          outroScript?: unknown;
          demoAudioMode?: unknown;
          variants?: unknown;
          sceneSetting?: unknown;
          cutoutLayout?: unknown;
          cutoutOutline?: unknown;
          cutoutStyle?: unknown;
          cutoutGestureCue?: unknown;
          reactionMotionPrompt?: unknown;
          reactionDurationSeconds?: unknown;
          cutoutEndsAtSplit?: unknown;
          textOverlayBeats?: unknown;
          usePairedAudio?: unknown;
          burnCaptions?: unknown;
          captionStyle?: unknown;
          deliveryStyle?: unknown;
          backgroundMedia?: unknown;
        })
      : null;
  const isTalkingHeadAvatar = Boolean(rawTalkingHeadAvatar);
  const isSourceAudioMotionRequest = Boolean(
    rawTalkingHeadAvatar &&
      rawTalkingHeadAvatar.useSourceAudioMotion === true,
  );
  const isSilentReactionCutoutRequest = Boolean(
    rawTalkingHeadAvatar &&
      !isSourceAudioMotionRequest &&
      rawTalkingHeadAvatar.mode === "cutout" &&
      rawTalkingHeadAvatar.cutoutStyle === "silent_reaction",
  );
  const isMagi2CutoutRequest = Boolean(
    rawTalkingHeadAvatar &&
      !isSourceAudioMotionRequest &&
      !isSilentReactionCutoutRequest &&
      rawTalkingHeadAvatar.mode === "cutout" &&
      body?.model === "magi_2",
  );
  const isReapiDemoVideoRequest = Boolean(
    rawTalkingHeadAvatar &&
      !isSourceAudioMotionRequest &&
      isTalkingHeadAvatarMode(rawTalkingHeadAvatar.mode) &&
      isTalkingHeadDemoAudioMode(rawTalkingHeadAvatar.demoAudioMode) &&
      talkingHeadModeSupportsDemoVideoModel(
        rawTalkingHeadAvatar.mode,
        rawTalkingHeadAvatar.demoAudioMode,
      ) &&
      isTalkingHeadDemoVideoModel(body?.model),
  );
  if (body?.model === "heygen_avatar_6" && !isTalkingHeadAvatar) {
    return NextResponse.json({ ok: false, error: "Avatar 6 requires Talking Head voice and script settings." }, { status: 400 });
  }
  if (body?.model === "magi_2" && !isMagi2CutoutRequest) {
    return NextResponse.json({ ok: false, error: "MAGI-2 is available in the Cutout Explainer workflow only." }, { status: 400 });
  }
  if (
    body?.wallTextAutoReference !== undefined &&
    body.wallTextAutoReference !== null &&
    (typeof body.wallTextAutoReference !== "object" || Array.isArray(body.wallTextAutoReference))
  ) {
    return NextResponse.json({ ok: false, error: "Choose a valid Text on screen reference." }, { status: 400 });
  }
  const rawWallAuto =
    body?.wallTextAutoReference && typeof body.wallTextAutoReference === "object" && !Array.isArray(body.wallTextAutoReference)
      ? (body.wallTextAutoReference as { referenceId?: unknown; sourceSha256?: unknown })
      : null;
  const isAutoWallText = Boolean(rawWallAuto);
  const usesStartingFrame = body?.startingFrameAssetId !== undefined || body?.startingFrameJobId !== undefined;
  const usesUploadedFrame = usesStartingFrame && body?.startingFrameJobId === undefined;
  const uploadedFrameWorkflow = body?.exploreFormat === "wall_text" ? "wall_text" : body?.workflow === "talking_head" ? "talking_head" : "hook";
  if (body?.talkingHeadScript !== undefined && ((!usesStartingFrame && !isAutoTalkingHead) || body.workflow !== "talking_head" || typeof body.talkingHeadScript !== "string")) return NextResponse.json({ ok: false, error: "Use an approved Talking Head starting frame or reference with a spoken script." }, { status: 400 });
  if (body?.talkingHeadScript !== undefined && !isAutoTalkingHead && body.talkingHeadScriptReviewed !== true) return NextResponse.json({ ok: false, error: "Review the spoken words and confirm demo narration is excluded before generating." }, { status: 400 });
  if (body?.startingFrameMode === "first_frame_with_identity") {
    return NextResponse.json(
      { ok: false, error: "Direct Gemini Omni identity mode has been retired. Choose Kling 4.0, Seedance 2.5, WAN 3.0, or regular Omni Flash on ReAPI." },
      { status: 400 },
    );
  }
  const frameVoiceReference = body?.startingFrameMode === "image_voice_reference";
  if (body?.startingFrameMode !== undefined && (!frameVoiceReference || !usesStartingFrame || usesUploadedFrame ||
    (body.model !== "wan_3_0" && body.model !== "seedance_2_5") || body.generateAudio !== true ||
    !Array.isArray(body.referenceAudioUrls) || body.referenceAudioUrls.length !== 1)) {
    return NextResponse.json({ ok: false, error: "Use WAN 3.0 or Seedance 2.5 with Sound on and one voice reference." }, { status: 400 });
  }
  if (usesStartingFrame) {
    if (process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION !== "true") {
      return NextResponse.json({ ok: false, error: "Starting-frame animation is not available yet." }, { status: 404 });
    }
    if ((body?.exploreFormat !== "hook" && body?.exploreFormat !== "wall_text") || !isHookStartingFrameVideoModel(body.model) ||
      typeof body.startingFrameAssetId !== "string" || !UUID_PATTERN.test(body.startingFrameAssetId) ||
      (!usesUploadedFrame && (typeof body.startingFrameJobId !== "string" || !UUID_PATTERN.test(body.startingFrameJobId)))) {
      return NextResponse.json({ ok: false, error: "Choose a generated Hook starting image and a supported animation model." }, { status: 400 });
    }
    if (usesUploadedFrame && (body.referenceId !== undefined || body.referenceType !== undefined ||
      body.workflow !== undefined && body.workflow !== uploadedFrameWorkflow)) {
      return NextResponse.json({ ok: false, error: "Use the uploaded image as a standalone starting frame." }, { status: 400 });
    }
    const faceCount = Array.isArray(body.referenceImageUrls) ? body.referenceImageUrls.length : 0;
    if (faceCount && body.model === "kling_3_0") {
      return NextResponse.json({ ok: false, error: "Kling 3.0 animates the approved frame alone. Choose Kling 4.0, Seedance 2.5, or WAN 3.0 to use identity photos." }, { status: 400 });
    }
    if (faceCount && (!frameVoiceReference && (!hookStartingFrameFaceReferenceLimit(body.model, body.startingFrameMode) || faceCount > hookStartingFrameFaceReferenceLimit(body.model, body.startingFrameMode)) ||
      frameVoiceReference && faceCount + 1 > getVideoReferencePolicy(body.model as AIStudioVideoModel, { hasTimedReferences: true }).maxImages)) {
      return NextResponse.json({ ok: false, error: "Use up to five face photos with your starting frame. Remove an extra photo." }, { status: 400 });
    }
    if ((faceCount && body.imageReferencePurpose !== "person") || (!faceCount && body.imageReferencePurpose !== undefined)) {
      return NextResponse.json({ ok: false, error: "Use the additional images as face references for the same person." }, { status: 400 });
    }
    if (body.avatarImageUrl || body.referenceVideoUrl || body.referenceVideoAssetId ||
      body.referenceVideoDurationSeconds != null || body.referenceVideoMode !== undefined || body.useGalleryVideoReference === true ||
      (!frameVoiceReference && Array.isArray(body.referenceAudioUrls) && body.referenceAudioUrls.length) ||
      (!frameVoiceReference && Array.isArray(body.referenceAudioAssetIds) && body.referenceAudioAssetIds.length) || body.referenceUrl) {
      return NextResponse.json({ ok: false, error: "Keep the approved starting image and optional face photos. Remove source videos and audio references; use Sound on for generated audio." }, { status: 400 });
    }
    if (typeof body.durationSeconds !== "number" || !hookStartingFrameVideoDurations(body.model).includes(body.durationSeconds)) {
      return NextResponse.json({ ok: false, error: body.model === "google_omni"
        ? "Google Omni duration must be 4, 6, 8, or 10 seconds."
        : `Choose a whole-number starting-frame duration from ${hookStartingFrameVideoDurations(body.model)[0]} to ${hookStartingFrameVideoDurations(body.model).at(-1)} seconds.` }, { status: 400 });
    }
  }
  if (isAutoTalkingHead) {
    if (usesStartingFrame || body?.startingFrameMode !== undefined) {
      return NextResponse.json({ ok: false, error: "Automatic Talking Head generation cannot be combined with a manual starting frame." }, { status: 400 });
    }
    if (body?.exploreFormat !== "hook" || body?.workflow !== "talking_head" || !isTalkingHeadAutoModel(body?.model) || body?.model === "heygen_avatar_6" || body?.model === "magi_2") {
      return NextResponse.json({ ok: false, error: "Choose Seedance 2.5, WAN 3.0, or Kling 4.0 in the Talking Head workflow." }, { status: 400 });
    }
    if (typeof body.referenceId !== "string" || !/^[a-z0-9][a-z0-9_-]{1,79}$/.test(body.referenceId)) {
      return NextResponse.json({ ok: false, error: "Choose a Talking Head video from the reference library." }, { status: 400 });
    }
    const autoPhotoCount = Array.isArray(body.referenceImageUrls) ? body.referenceImageUrls.length : 0;
    if (autoPhotoCount < 1 || autoPhotoCount > TALKING_HEAD_AUTO_MAX_PHOTOS) {
      return NextResponse.json({ ok: false, error: `Choose 1 to ${TALKING_HEAD_AUTO_MAX_PHOTOS} influencer photos before generating.` }, { status: 400 });
    }
    if (body.imageReferencePurpose !== "person") {
      return NextResponse.json({ ok: false, error: "Talking Head requires influencer person photos." }, { status: 400 });
    }
    if (body.avatarImageUrl || body.referenceVideoUrl || body.referenceVideoAssetId ||
      body.referenceVideoDurationSeconds != null || body.referenceVideoMode !== undefined ||
      body.useGalleryVideoReference === true || body.referenceUrl) {
      return NextResponse.json({ ok: false, error: "Automatic Talking Head uses the selected reference, your influencer photos, and an optional voice reference only." }, { status: 400 });
    }
    const autoDurations = getTalkingHeadAutoDurations(body.model);
    if (typeof body.durationSeconds !== "number" || !autoDurations.includes(body.durationSeconds)) {
      return NextResponse.json({ ok: false, error: `Choose a whole-number duration from ${autoDurations[0]} to ${autoDurations.at(-1)} seconds for ${getAIStudioVideoModelLabel(body.model)}.` }, { status: 400 });
    }
    const autoAudioCount = Array.isArray(body.referenceAudioUrls) ? body.referenceAudioUrls.length : 0;
    if (autoAudioCount > 1) {
      return NextResponse.json({ ok: false, error: "Use one voice reference in Vidmake." }, { status: 400 });
    }
    if (autoAudioCount === 1) {
      if (!supportsTalkingHeadVoiceReference(body.model)) {
        return NextResponse.json({ ok: false, error: "Choose Seedance 2.5 or WAN 3.0 to use a voice reference, or remove the audio reference." }, { status: 400 });
      }
      if (body.generateAudio !== true) {
        return NextResponse.json({ ok: false, error: "Turn Sound on to use your voice reference." }, { status: 400 });
      }
    }
  }
  let parsedAvatarConfig: {
    mode: TalkingHeadAvatarMode;
    useSourceAudioMotion?: true;
    voiceId: string;
    voiceModelId: "eleven_v4" | "eleven_v4_turbo" | "eleven_v3" | "eleven_flash_v2_5" | "eleven_multilingual_v2";
    voiceSpeed: number;
    hookScript: string;
    demoScript?: string;
    outroScript?: string;
    demoAudioMode?: TalkingHeadDemoAudioMode;
    variants?: Array<{
      label?: string;
      angle?: string;
      hookScript: string;
      demoScript?: string;
      outroScript?: string;
      deliveryStyle?: string;
      beatLines?: string[];
    }>;
    sceneSetting?: TalkingHeadSceneSetting;
    cutoutLayout: CutoutAvatarLayout;
    cutoutOutline: boolean;
    cutoutStyle?: CutoutStyle;
    cutoutGestureCue?: string;
    reactionMotionPrompt?: string;
    reactionDurationSeconds?: number;
    cutoutEndsAtSplit?: boolean;
    textOverlayBeats?: CutoutTextOverlayBeat[];
    usePairedAudio?: boolean;
    burnCaptions: boolean;
    captionStyle: AvatarCaptionStyle;
    deliveryStyle?: string;
    rawBackgroundMedia: Array<{
      assetId: string;
      url: string;
      kind: "image" | "video";
      durationSeconds?: number;
      trimStartSec?: number;
      trimEndSec?: number;
      playbackSpeed?: TalkingHeadDemoPlaybackSpeed;
      scriptLine?: string;
    }>;
    billedAvatarSeconds: number;
  } | null = null;
  if (isTalkingHeadAvatar && rawTalkingHeadAvatar) {
    if (usesStartingFrame || body?.startingFrameMode !== undefined || isAutoTalkingHead || isAutoWallText) {
      return NextResponse.json({ ok: false, error: "Avatar 6 Talking Head cannot be combined with a manual starting frame or other auto-scene modes." }, { status: 400 });
    }
    if (
      rawTalkingHeadAvatar.cutoutStyle !== undefined &&
      rawTalkingHeadAvatar.cutoutStyle !== null &&
      !isCutoutStyle(rawTalkingHeadAvatar.cutoutStyle)
    ) {
      return NextResponse.json({ ok: false, error: "Choose a valid Cutout style (talking or silent reaction)." }, { status: 400 });
    }
    if (rawTalkingHeadAvatar.cutoutStyle === "silent_reaction" && rawTalkingHeadAvatar.mode !== "cutout") {
      return NextResponse.json({ ok: false, error: "Silent reaction style is available in Cutout Explainer only." }, { status: 400 });
    }
    if (
      rawTalkingHeadAvatar.useSourceAudioMotion !== undefined &&
      rawTalkingHeadAvatar.useSourceAudioMotion !== null &&
      typeof rawTalkingHeadAvatar.useSourceAudioMotion !== "boolean"
    ) {
      return NextResponse.json({ ok: false, error: "Choose a valid audio source setting." }, { status: 400 });
    }
    if (body?.exploreFormat !== "hook" || body?.workflow !== "talking_head") {
      return NextResponse.json({ ok: false, error: "Avatar 6 is available in the Talking Head workflow only." }, { status: 400 });
    }
    if (isSourceAudioMotionRequest) {
      if (body?.model !== "kling_motion_control") {
        return NextResponse.json({ ok: false, error: "Original sound mode uses Kling Motion Control." }, { status: 400 });
      }
      if (rawTalkingHeadAvatar.mode === "cutout") {
        return NextResponse.json({ ok: false, error: "Original sound mode is available in Talking Head formats only." }, { status: 400 });
      }
      if (body?.quantity !== undefined && body.quantity !== 1) {
        return NextResponse.json({ ok: false, error: "Original sound mode generates 1 video at a time." }, { status: 400 });
      }
    } else if (isSilentReactionCutoutRequest) {
      if (!isSilentReactionCutoutModel(body?.model)) {
        return NextResponse.json({ ok: false, error: "Silent reaction cutout supports WAN 3.0, Kling 3.0, or Seedance 2.5." }, { status: 400 });
      }
    } else if (isMagi2CutoutRequest) {
      // ReAPI MAGI-2 Talking Cutout (1080p, 4-30s, native audio + RVM ONNX matting).
    } else if (isReapiDemoVideoRequest) {
      // Seedance 2.5, WAN 3.0, or Kling 4.0 with original demo audio (`talk_demo` / `sandwich`).
    } else if (body?.model !== "heygen_avatar_6") {
      const demoModeErr =
        isTalkingHeadAvatarMode(rawTalkingHeadAvatar.mode) &&
        talkingHeadModeSupportsOriginalDemoAudio(rawTalkingHeadAvatar.mode) &&
        isTalkingHeadDemoVideoModel(body?.model)
          ? "Talk + Demo uses HeyGen with your chosen voice."
          : "Avatar 6 is available in the Talking Head workflow only.";
      return NextResponse.json({ ok: false, error: demoModeErr }, { status: 400 });
    }
    if (!isTalkingHeadAvatarMode(rawTalkingHeadAvatar.mode)) {
      return NextResponse.json({ ok: false, error: "Choose a valid Talking Head format (Full, Talk + Demo, Talk → Demo → Talk, or Cutout Explainer)." }, { status: 400 });
    }
    const avatarMode = rawTalkingHeadAvatar.mode;
    if (
      rawTalkingHeadAvatar.demoAudioMode !== undefined &&
      rawTalkingHeadAvatar.demoAudioMode !== null &&
      !isTalkingHeadDemoAudioMode(rawTalkingHeadAvatar.demoAudioMode)
    ) {
      return NextResponse.json(
        { ok: false, error: "Choose a valid demo audio mode (AI voiceover or original demo sound)." },
        { status: 400 },
      );
    }
    const parsedDemoAudioMode: TalkingHeadDemoAudioMode | undefined =
      isSourceAudioMotionRequest
        ? talkingHeadModeSupportsOriginalDemoAudio(avatarMode)
          ? "original"
          : undefined
        : isTalkingHeadDemoAudioMode(rawTalkingHeadAvatar.demoAudioMode)
          ? rawTalkingHeadAvatar.demoAudioMode
          : undefined;
    if (
      parsedDemoAudioMode === "original" &&
      !talkingHeadModeSupportsDemoAudioToggle(avatarMode)
    ) {
      return NextResponse.json(
        { ok: false, error: "Keeping original demo audio is available in Talk + Demo, Talk → Demo → Talk, and Cutout Explainer formats only." },
        { status: 400 },
      );
    }
    const keepOriginalDemoAudio =
      talkingHeadModeSupportsOriginalDemoAudio(avatarMode) &&
      parsedDemoAudioMode === "original";
    const parsedCutoutStyle: CutoutStyle | undefined = isCutoutStyle(rawTalkingHeadAvatar.cutoutStyle)
      ? rawTalkingHeadAvatar.cutoutStyle
      : undefined;
    const controlCharRe = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u;
    let parsedCutoutGestureCue: string | undefined;
    if (rawTalkingHeadAvatar.cutoutGestureCue !== undefined && rawTalkingHeadAvatar.cutoutGestureCue !== null) {
      if (
        typeof rawTalkingHeadAvatar.cutoutGestureCue !== "string" ||
        rawTalkingHeadAvatar.cutoutGestureCue.length > 300 ||
        controlCharRe.test(rawTalkingHeadAvatar.cutoutGestureCue)
      ) {
        return NextResponse.json({ ok: false, error: "Keep cutout gesture cue within 300 plain-text characters." }, { status: 400 });
      }
      const trimmed = rawTalkingHeadAvatar.cutoutGestureCue.replace(/\s+/gu, " ").trim();
      if (trimmed) parsedCutoutGestureCue = trimmed;
    }
    let parsedReactionMotionPrompt: string | undefined;
    if (rawTalkingHeadAvatar.reactionMotionPrompt !== undefined && rawTalkingHeadAvatar.reactionMotionPrompt !== null) {
      if (
        typeof rawTalkingHeadAvatar.reactionMotionPrompt !== "string" ||
        rawTalkingHeadAvatar.reactionMotionPrompt.length > 500 ||
        controlCharRe.test(rawTalkingHeadAvatar.reactionMotionPrompt)
      ) {
        return NextResponse.json({ ok: false, error: "Keep the reaction motion prompt within 500 plain-text characters." }, { status: 400 });
      }
      const trimmed = rawTalkingHeadAvatar.reactionMotionPrompt.replace(/\s+/gu, " ").trim();
      if (trimmed) parsedReactionMotionPrompt = trimmed;
    }
    let parsedReactionDurationSeconds: number | undefined;
    if (rawTalkingHeadAvatar.reactionDurationSeconds !== undefined && rawTalkingHeadAvatar.reactionDurationSeconds !== null) {
      const dur = Number(rawTalkingHeadAvatar.reactionDurationSeconds);
      if (typeof rawTalkingHeadAvatar.reactionDurationSeconds !== "number" || !Number.isFinite(dur) || dur < 1.5 || dur > 6) {
        return NextResponse.json({ ok: false, error: "Choose a silent reaction duration between 1.5 and 6 seconds." }, { status: 400 });
      }
      parsedReactionDurationSeconds = Math.round(dur * 100) / 100;
    }
    if (rawTalkingHeadAvatar.cutoutEndsAtSplit !== undefined && typeof rawTalkingHeadAvatar.cutoutEndsAtSplit !== "boolean") {
      return NextResponse.json({ ok: false, error: "Choose a valid cutout split-ending setting." }, { status: 400 });
    }
    const parsedCutoutEndsAtSplit =
      typeof rawTalkingHeadAvatar.cutoutEndsAtSplit === "boolean"
        ? rawTalkingHeadAvatar.cutoutEndsAtSplit
        : undefined;
    if (rawTalkingHeadAvatar.usePairedAudio !== undefined && typeof rawTalkingHeadAvatar.usePairedAudio !== "boolean") {
      return NextResponse.json({ ok: false, error: "Choose a valid paired audio setting." }, { status: 400 });
    }
    const parsedUsePairedAudio =
      typeof rawTalkingHeadAvatar.usePairedAudio === "boolean"
        ? rawTalkingHeadAvatar.usePairedAudio
        : undefined;
    let parsedTextOverlayBeats: CutoutTextOverlayBeat[] | undefined;
    if (rawTalkingHeadAvatar.textOverlayBeats !== undefined && rawTalkingHeadAvatar.textOverlayBeats !== null) {
      if (!Array.isArray(rawTalkingHeadAvatar.textOverlayBeats) || rawTalkingHeadAvatar.textOverlayBeats.length > 10) {
        return NextResponse.json({ ok: false, error: "Use up to 10 text overlay beats." }, { status: 400 });
      }
      const beats: CutoutTextOverlayBeat[] = [];
      for (const item of rawTalkingHeadAvatar.textOverlayBeats) {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          return NextResponse.json({ ok: false, error: "Each text overlay beat must include valid timing and text." }, { status: 400 });
        }
        const rec = item as { startSec?: unknown; endSec?: unknown; text?: unknown; position?: unknown };
        if (
          typeof rec.startSec !== "number" ||
          !Number.isFinite(rec.startSec) ||
          typeof rec.endSec !== "number" ||
          !Number.isFinite(rec.endSec) ||
          rec.startSec < 0 ||
          rec.endSec <= rec.startSec ||
          rec.endSec > 30
        ) {
          return NextResponse.json({ ok: false, error: "Each text overlay beat needs valid start and end times within 0 to 30 seconds." }, { status: 400 });
        }
        if (
          typeof rec.text !== "string" ||
          controlCharRe.test(rec.text) ||
          !rec.text.trim() ||
          rec.text.length > 120
        ) {
          return NextResponse.json({ ok: false, error: "Keep each text overlay beat non-empty and within 120 plain-text characters." }, { status: 400 });
        }
        if (
          rec.position !== undefined &&
          rec.position !== "top" &&
          rec.position !== "middle" &&
          rec.position !== "bottom"
        ) {
          return NextResponse.json({ ok: false, error: "Choose top, middle, or bottom for text overlay placement." }, { status: 400 });
        }
        beats.push({
          startSec: Math.round(rec.startSec * 1000) / 1000,
          endSec: Math.round(rec.endSec * 1000) / 1000,
          text: rec.text.replace(/\s+/gu, " ").trim(),
          ...(rec.position !== undefined ? { position: rec.position } : {}),
        });
      }
      if (beats.length > 0) parsedTextOverlayBeats = beats;
    }
    const needsSceneRef = talkingHeadAvatarModeRequiresSceneReference(avatarMode);
    const hasValidRefId = typeof body.referenceId === "string" && /^[a-z0-9][a-z0-9_-]{1,79}$/.test(body.referenceId);
    const rawSceneSetting = rawTalkingHeadAvatar.sceneSetting;
    if (rawSceneSetting !== undefined && rawSceneSetting !== null && !isTalkingHeadSceneSetting(rawSceneSetting)) {
      return NextResponse.json({ ok: false, error: "Choose a valid Talking Head scene setting." }, { status: 400 });
    }
    const parsedSceneSetting: TalkingHeadSceneSetting | undefined =
      !hasValidRefId && avatarMode !== "cutout" && isTalkingHeadSceneSetting(rawSceneSetting)
        ? rawSceneSetting
        : undefined;
    if (body.referenceId !== undefined && body.referenceId !== null && !hasValidRefId) {
      return NextResponse.json({ ok: false, error: "Choose a valid Talking Head reference scene." }, { status: 400 });
    }
    if (isSourceAudioMotionRequest && !hasValidRefId) {
      return NextResponse.json({ ok: false, error: "Choose a Talking Head reference video to use Original sound." }, { status: 400 });
    }
    if (needsSceneRef && !hasValidRefId && !parsedSceneSetting) {
      return NextResponse.json({ ok: false, error: "Choose a Talking Head reference scene, pick a setting, or switch format to Cutout Explainer." }, { status: 400 });
    }
    const avatarPhotoCount = Array.isArray(body.referenceImageUrls) ? body.referenceImageUrls.length : 0;
    if (avatarPhotoCount < 1 || avatarPhotoCount > TALKING_HEAD_AUTO_MAX_PHOTOS) {
      return NextResponse.json({ ok: false, error: `Choose 1 to ${TALKING_HEAD_AUTO_MAX_PHOTOS} influencer photos before generating.` }, { status: 400 });
    }
    if (body.imageReferencePurpose !== "person") {
      return NextResponse.json({ ok: false, error: "Talking Head requires influencer person photos." }, { status: 400 });
    }
    const reapiDemoAudioCount = Array.isArray(body.referenceAudioUrls) ? body.referenceAudioUrls.length : 0;
    const reapiDemoAudioIdsCount = Array.isArray(body.referenceAudioAssetIds) ? body.referenceAudioAssetIds.length : 0;
    if (
      body.avatarImageUrl ||
      body.referenceVideoUrl ||
      body.referenceVideoAssetId ||
      body.referenceVideoDurationSeconds != null ||
      body.referenceVideoMode !== undefined ||
      body.useGalleryVideoReference === true ||
      (!isReapiDemoVideoRequest && !isMagi2CutoutRequest && (reapiDemoAudioCount > 0 || reapiDemoAudioIdsCount > 0))
    ) {
      return NextResponse.json({
        ok: false,
        error: isReapiDemoVideoRequest || isMagi2CutoutRequest
          ? "This format uses your influencer photos, optional voice reference, and demo media only."
          : "Avatar 6 uses your influencer photos, ElevenLabs voice, and optional demo media only.",
      }, { status: 400 });
    }
    if (isReapiDemoVideoRequest || isMagi2CutoutRequest) {
      if (reapiDemoAudioCount > 1 || reapiDemoAudioIdsCount > 1) {
        return NextResponse.json({ ok: false, error: "Use one voice reference in Vidmake." }, { status: 400 });
      }
      if (reapiDemoAudioCount === 1 && !supportsTalkingHeadVoiceReference(body.model)) {
        return NextResponse.json({ ok: false, error: "Choose MAGI-2, Seedance 2.5, or WAN 3.0 to use a voice reference, or remove the audio reference." }, { status: 400 });
      }
    }
    const maxBgItems =
      avatarMode === "cutout"
        ? getTalkingHeadAvatarMaxBackgroundItems("cutout")
        : getTalkingHeadAvatarMaxBackgroundItems(avatarMode) || 6;
    const rawBgList = rawTalkingHeadAvatar.backgroundMedia === undefined ? [] : rawTalkingHeadAvatar.backgroundMedia;
    if (!Array.isArray(rawBgList) || rawBgList.length > maxBgItems) {
      return NextResponse.json({ ok: false, error: `Use up to ${maxBgItems} demo videos or screenshots.` }, { status: 400 });
    }
    const voiceSpeed =
      isMagi2CutoutRequest || rawTalkingHeadAvatar.voiceSpeed === undefined
        ? 1
        : Number(rawTalkingHeadAvatar.voiceSpeed);
    const voiceIdStr = typeof rawTalkingHeadAvatar.voiceId === "string" ? rawTalkingHeadAvatar.voiceId : "";
    const cutoutMaxTotalSeconds =
      avatarMode === "cutout" ? TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS : undefined;
    const estimatedDemoMediaSeconds = keepOriginalDemoAudio
      ? computeTalkingHeadBackgroundDemoSeconds(
          rawBgList
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
            .map((item) => ({
              kind: item.kind === "video" ? "video" : "image",
              durationSeconds: typeof item.durationSeconds === "number" ? item.durationSeconds : undefined,
              trimStartSec: typeof item.trimStartSec === "number" ? item.trimStartSec : undefined,
              trimEndSec: typeof item.trimEndSec === "number" ? item.trimEndSec : undefined,
              playbackSpeed: isTalkingHeadDemoPlaybackSpeed(item.playbackSpeed) ? item.playbackSpeed : undefined,
            })),
        )
      : undefined;
    const validationError = getTalkingHeadAvatarValidationError({
      mode: avatarMode,
      ...(isSourceAudioMotionRequest
        ? { model: "kling_motion_control" as const, useSourceAudioMotion: true }
        : isReapiDemoVideoRequest || isMagi2CutoutRequest
          ? { model: body.model as TalkingHeadAutoModel }
          : {}),
      voiceId: isSourceAudioMotionRequest ? "" : voiceIdStr,
      hookScript: isSourceAudioMotionRequest ? "" : (typeof rawTalkingHeadAvatar.hookScript === "string" ? rawTalkingHeadAvatar.hookScript : ""),
      demoScript:
        isSourceAudioMotionRequest || keepOriginalDemoAudio
          ? ""
          : typeof rawTalkingHeadAvatar.demoScript === "string"
            ? rawTalkingHeadAvatar.demoScript
            : undefined,
      outroScript: isSourceAudioMotionRequest ? "" : (typeof rawTalkingHeadAvatar.outroScript === "string" ? rawTalkingHeadAvatar.outroScript : undefined),
      ...(parsedDemoAudioMode ? { demoAudioMode: parsedDemoAudioMode } : {}),
      ...(estimatedDemoMediaSeconds !== undefined ? { demoMediaSeconds: estimatedDemoMediaSeconds } : {}),
      backgroundMediaCount: rawBgList.length,
      hasSceneReference: !needsSceneRef || hasValidRefId,
      sceneSetting: isSourceAudioMotionRequest ? undefined : parsedSceneSetting,
      voiceSpeed,
      ...(parsedCutoutStyle ? { cutoutStyle: parsedCutoutStyle } : {}),
      ...(parsedReactionDurationSeconds !== undefined ? { reactionDurationSeconds: parsedReactionDurationSeconds } : {}),
      ...(parsedReactionMotionPrompt !== undefined ? { reactionMotionPrompt: parsedReactionMotionPrompt } : {}),
      ...(parsedTextOverlayBeats !== undefined ? { textOverlayBeats: parsedTextOverlayBeats } : {}),
      ...(cutoutMaxTotalSeconds !== undefined ? { maxTotalSeconds: cutoutMaxTotalSeconds } : {}),
    });
    if (validationError) {
      return NextResponse.json({ ok: false, error: validationError }, { status: 400 });
    }
    if ((isSilentReactionCutoutRequest || isSourceAudioMotionRequest) && rawTalkingHeadAvatar.variants !== undefined) {
      return NextResponse.json(
        {
          ok: false,
          error: isSourceAudioMotionRequest
            ? "Script versions are not used in Original sound mode."
            : "Script versions are not used in silent reaction cutout.",
        },
        { status: 400 },
      );
    }
    let parsedVariants:
      | Array<{
          label?: string;
          angle?: string;
          hookScript: string;
          demoScript?: string;
          outroScript?: string;
          deliveryStyle?: string;
          beatLines?: string[];
        }>
      | undefined;
    if (rawTalkingHeadAvatar.variants !== undefined) {
      if (body?.quantity !== undefined && !isAIStudioGenerationQuantity(body.quantity)) {
        return NextResponse.json({ ok: false, error: "Choose 1, 2, 3 or 4 videos." }, { status: 400 });
      }
      const requestedQty = parseAIStudioGenerationQuantity(body?.quantity);
      const rawVariants = rawTalkingHeadAvatar.variants;
      if (
        !Array.isArray(rawVariants) ||
        rawVariants.length < 2 ||
        rawVariants.length > 4 ||
        rawVariants.length !== requestedQty
      ) {
        return NextResponse.json(
          { ok: false, error: "Script versions must match the selected number of videos (2 to 4)." },
          { status: 400 },
        );
      }
      parsedVariants = [];
      for (let i = 0; i < rawVariants.length; i += 1) {
        const item = rawVariants[i];
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          return NextResponse.json({ ok: false, error: `Version ${i + 1} script is invalid.` }, { status: 400 });
        }
        const rec = item as {
          label?: unknown;
          angle?: unknown;
          hookScript?: unknown;
          demoScript?: unknown;
          outroScript?: unknown;
          deliveryStyle?: unknown;
          beatLines?: unknown;
        };
        const vHook = typeof rec.hookScript === "string" ? rec.hookScript.trim() : "";
        const vDemo =
          !keepOriginalDemoAudio && typeof rec.demoScript === "string" && rec.demoScript.trim()
            ? rec.demoScript.trim()
            : undefined;
        const vOutro = typeof rec.outroScript === "string" && rec.outroScript.trim() ? rec.outroScript.trim() : undefined;
        const vErr = getTalkingHeadAvatarValidationError({
          mode: avatarMode,
          ...(isReapiDemoVideoRequest || isMagi2CutoutRequest ? { model: body.model as TalkingHeadAutoModel } : {}),
          voiceId: isSourceAudioMotionRequest || isMagi2CutoutRequest ? "" : voiceIdStr,
          hookScript: vHook,
          demoScript: vDemo,
          outroScript: vOutro,
          ...(parsedDemoAudioMode ? { demoAudioMode: parsedDemoAudioMode } : {}),
          ...(estimatedDemoMediaSeconds !== undefined ? { demoMediaSeconds: estimatedDemoMediaSeconds } : {}),
          backgroundMediaCount: rawBgList.length,
          hasSceneReference: !needsSceneRef || hasValidRefId,
          sceneSetting: parsedSceneSetting,
          voiceSpeed,
          ...(cutoutMaxTotalSeconds !== undefined ? { maxTotalSeconds: cutoutMaxTotalSeconds } : {}),
        });
        if (vErr) {
          return NextResponse.json({ ok: false, error: `Version ${i + 1}: ${vErr}` }, { status: 400 });
        }
        const cleanLabel =
          typeof rec.label === "string" && rec.label.trim()
            ? rec.label.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu, "").replace(/\s+/gu, " ").trim().slice(0, 80)
            : undefined;
        const cleanAngle =
          typeof rec.angle === "string" && rec.angle.trim()
            ? rec.angle.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu, "").replace(/\s+/gu, " ").trim().slice(0, 160)
            : undefined;
        let cleanVariantDelivery: string | undefined;
        if (rec.deliveryStyle !== undefined && rec.deliveryStyle !== null && rec.deliveryStyle !== "") {
          try {
            cleanVariantDelivery = normalizeTalkingHeadDeliveryStyle(rec.deliveryStyle);
          } catch (error) {
            return NextResponse.json(
              { ok: false, error: `Version ${i + 1}: ${error instanceof Error ? error.message : "Invalid delivery style."}` },
              { status: 400 },
            );
          }
        }
        let cleanBeatLines: string[] | undefined;
        if (rec.beatLines !== undefined && rec.beatLines !== null) {
          if (!Array.isArray(rec.beatLines) || rec.beatLines.length > rawBgList.length) {
            return NextResponse.json(
              { ok: false, error: `Version ${i + 1}: matched demo lines cannot exceed the attached demo items.` },
              { status: 400 },
            );
          }
          const lines: string[] = [];
          for (const rawLine of rec.beatLines) {
            if (typeof rawLine !== "string" || rawLine.length > 300 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(rawLine)) {
              return NextResponse.json(
                { ok: false, error: `Version ${i + 1}: keep each matched demo line within 300 plain-text characters.` },
                { status: 400 },
              );
            }
            lines.push(rawLine.replace(/\s+/gu, " ").trim());
          }
          if (lines.some((line) => line.length > 0)) {
            cleanBeatLines = lines;
          }
        }
        parsedVariants.push({
          ...(cleanLabel ? { label: cleanLabel } : {}),
          ...(cleanAngle ? { angle: cleanAngle } : {}),
          hookScript: vHook,
          ...(vDemo ? { demoScript: vDemo } : {}),
          ...(vOutro ? { outroScript: vOutro } : {}),
          ...(cleanVariantDelivery ? { deliveryStyle: cleanVariantDelivery } : {}),
          ...(!keepOriginalDemoAudio && cleanBeatLines ? { beatLines: cleanBeatLines } : {}),
        });
      }
    }
    let normalizedDeliveryStyle: string | undefined;
    try {
      normalizedDeliveryStyle = normalizeTalkingHeadDeliveryStyle(rawTalkingHeadAvatar.deliveryStyle ?? body?.talkingHeadDeliveryStyle);
    } catch (error) {
      return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Invalid delivery style." }, { status: 400 });
    }
    const parsedBg: Array<{
      assetId: string;
      url: string;
      kind: "image" | "video";
      durationSeconds?: number;
      trimStartSec?: number;
      trimEndSec?: number;
      playbackSpeed?: TalkingHeadDemoPlaybackSpeed;
      scriptLine?: string;
    }> = [];
    for (const item of rawBgList) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return NextResponse.json({ ok: false, error: "Choose valid demo media items." }, { status: 400 });
      }
      const rec = item as {
        assetId?: unknown;
        url?: unknown;
        kind?: unknown;
        durationSeconds?: unknown;
        trimStartSec?: unknown;
        trimEndSec?: unknown;
        playbackSpeed?: unknown;
        scriptLine?: unknown;
      };
      if (typeof rec.assetId !== "string" || !UUID_PATTERN.test(rec.assetId) || (rec.kind !== "image" && rec.kind !== "video") || typeof rec.url !== "string") {
        return NextResponse.json({ ok: false, error: "Each demo item must be a saved image or video upload." }, { status: 400 });
      }
      const dur = rec.durationSeconds === undefined || rec.durationSeconds === null ? undefined : Number(rec.durationSeconds);
      if (dur !== undefined && (!Number.isFinite(dur) || dur <= 0 || dur > 60)) {
        return NextResponse.json({ ok: false, error: "Demo item duration must be between 0.5 and 60 seconds." }, { status: 400 });
      }
      const trimStart = rec.trimStartSec === undefined || rec.trimStartSec === null ? undefined : Number(rec.trimStartSec);
      const trimEnd = rec.trimEndSec === undefined || rec.trimEndSec === null ? undefined : Number(rec.trimEndSec);
      if (trimStart !== undefined || trimEnd !== undefined) {
        if (rec.kind !== "video") {
          return NextResponse.json({ ok: false, error: "Trim ranges apply to video clips only." }, { status: 400 });
        }
        const safeStart = trimStart ?? 0;
        const safeEnd = trimEnd ?? dur ?? 0;
        if (!Number.isFinite(safeStart) || !Number.isFinite(safeEnd) || safeStart < 0 || safeEnd <= safeStart + 0.29 || safeEnd > 60.1) {
          return NextResponse.json({ ok: false, error: "Choose a valid clip start and end range (at least 0.3s, within 60s)." }, { status: 400 });
        }
      }
      let playbackSpeed: TalkingHeadDemoPlaybackSpeed | undefined;
      if (rec.playbackSpeed !== undefined && rec.playbackSpeed !== null) {
        if (rec.kind !== "video") {
          return NextResponse.json({ ok: false, error: "Playback speed applies to video clips only." }, { status: 400 });
        }
        const parsedSpeed = Number(rec.playbackSpeed);
        if (!isTalkingHeadDemoPlaybackSpeed(parsedSpeed)) {
          return NextResponse.json({ ok: false, error: "Choose a demo playback speed of 1×, 1.25×, 1.5×, or 2×." }, { status: 400 });
        }
        if (parsedSpeed !== 1) {
          playbackSpeed = parsedSpeed;
        }
      }
      let cleanScriptLine: string | undefined;
      if (rec.scriptLine !== undefined && rec.scriptLine !== null) {
        if (typeof rec.scriptLine !== "string" || rec.scriptLine.length > 300 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(rec.scriptLine)) {
          return NextResponse.json({ ok: false, error: "Keep each matched demo line within 300 plain-text characters." }, { status: 400 });
        }
        const trimmed = rec.scriptLine.replace(/\s+/gu, " ").trim();
        if (trimmed) cleanScriptLine = trimmed;
      }
      parsedBg.push({
        assetId: rec.assetId,
        url: rec.url,
        kind: rec.kind,
        ...(dur !== undefined ? { durationSeconds: dur } : {}),
        ...(trimStart !== undefined ? { trimStartSec: Math.round(trimStart * 100) / 100 } : {}),
        ...(trimEnd !== undefined ? { trimEndSec: Math.round(trimEnd * 100) / 100 } : {}),
        ...(playbackSpeed !== undefined ? { playbackSpeed } : {}),
        ...(!keepOriginalDemoAudio && cleanScriptLine ? { scriptLine: cleanScriptLine } : {}),
      });
    }
    const allowedVoiceModels = [
      "eleven_v4",
      "eleven_v4_turbo",
      "eleven_v3",
      "eleven_flash_v2_5",
      "eleven_multilingual_v2",
    ] as const;
    const voiceModelId =
      typeof rawTalkingHeadAvatar.voiceModelId === "string" &&
      (allowedVoiceModels as readonly string[]).includes(rawTalkingHeadAvatar.voiceModelId)
        ? (rawTalkingHeadAvatar.voiceModelId as (typeof allowedVoiceModels)[number])
        : DEFAULT_ELEVENLABS_AVATAR_MODEL_ID;
    const cutoutLayout: CutoutAvatarLayout = isCutoutAvatarLayout(rawTalkingHeadAvatar.cutoutLayout)
      ? rawTalkingHeadAvatar.cutoutLayout
      : "center_to_bottom_left";
    const cutoutOutline =
      typeof rawTalkingHeadAvatar.cutoutOutline === "boolean"
        ? rawTalkingHeadAvatar.cutoutOutline
        : false;
    const billedAvatarSeconds = isSourceAudioMotionRequest
      ? 4
      : isSilentReactionCutoutRequest
      ? Math.max(
          Number(getAIStudioVideoDurations(body.model as SilentReactionCutoutModel)[0] ?? 2),
          Math.min(6, Math.ceil(parsedReactionDurationSeconds ?? 3)),
        )
      : parsedVariants
        ? computeTalkingHeadBatchBilledSecondsPerVideo(
            parsedVariants.map(
              (variant) =>
                estimateTalkingHeadAvatarDurations({
                  mode: avatarMode,
                  hookScript: variant.hookScript,
                  demoScript: keepOriginalDemoAudio ? "" : variant.demoScript,
                  outroScript: variant.outroScript,
                  speed: voiceSpeed,
                  ...(keepOriginalDemoAudio
                    ? { demoAudioMode: "original" as const, demoMediaSeconds: estimatedDemoMediaSeconds }
                    : {}),
                  ...(isReapiDemoVideoRequest || isMagi2CutoutRequest ? { model: body.model as TalkingHeadAutoModel } : {}),
                }).billedAvatarSeconds,
            ),
          )
        : estimateTalkingHeadAvatarDurations({
            mode: avatarMode,
            hookScript: String(rawTalkingHeadAvatar.hookScript).trim(),
            demoScript:
              keepOriginalDemoAudio
                ? ""
                : typeof rawTalkingHeadAvatar.demoScript === "string"
                  ? rawTalkingHeadAvatar.demoScript.trim()
                  : undefined,
            outroScript: typeof rawTalkingHeadAvatar.outroScript === "string" ? rawTalkingHeadAvatar.outroScript.trim() : undefined,
            speed: voiceSpeed,
            ...(keepOriginalDemoAudio
              ? { demoAudioMode: "original" as const, demoMediaSeconds: estimatedDemoMediaSeconds }
              : {}),
            ...(isReapiDemoVideoRequest || isMagi2CutoutRequest ? { model: body.model as TalkingHeadAutoModel } : {}),
          }).billedAvatarSeconds;
    parsedAvatarConfig = {
      mode: avatarMode,
      ...(isSourceAudioMotionRequest ? { useSourceAudioMotion: true as const } : {}),
      ...(parsedDemoAudioMode === "original" ? { demoAudioMode: "original" as const } : {}),
      voiceId: isSourceAudioMotionRequest || isSilentReactionCutoutRequest || isMagi2CutoutRequest || isReapiDemoVideoRequest ? "" : String(rawTalkingHeadAvatar.voiceId).trim(),
      voiceModelId,
      voiceSpeed,
      hookScript: isSourceAudioMotionRequest || isSilentReactionCutoutRequest ? "" : String(rawTalkingHeadAvatar.hookScript).trim(),
      ...(!isSourceAudioMotionRequest && !isSilentReactionCutoutRequest && !keepOriginalDemoAudio && typeof rawTalkingHeadAvatar.demoScript === "string" && rawTalkingHeadAvatar.demoScript.trim()
        ? { demoScript: rawTalkingHeadAvatar.demoScript.trim() }
        : {}),
      ...(!isSourceAudioMotionRequest && !isSilentReactionCutoutRequest && typeof rawTalkingHeadAvatar.outroScript === "string" && rawTalkingHeadAvatar.outroScript.trim()
        ? { outroScript: rawTalkingHeadAvatar.outroScript.trim() }
        : {}),
      ...(parsedVariants ? { variants: parsedVariants } : {}),
      ...(!isSourceAudioMotionRequest && parsedSceneSetting ? { sceneSetting: parsedSceneSetting } : {}),
      cutoutLayout,
      cutoutOutline,
      ...(parsedCutoutStyle ? { cutoutStyle: parsedCutoutStyle } : {}),
      ...(parsedCutoutGestureCue ? { cutoutGestureCue: parsedCutoutGestureCue } : {}),
      ...(parsedReactionMotionPrompt ? { reactionMotionPrompt: parsedReactionMotionPrompt } : {}),
      ...(parsedReactionDurationSeconds !== undefined ? { reactionDurationSeconds: parsedReactionDurationSeconds } : {}),
      ...(parsedCutoutEndsAtSplit !== undefined ? { cutoutEndsAtSplit: parsedCutoutEndsAtSplit } : {}),
      ...(parsedTextOverlayBeats ? { textOverlayBeats: parsedTextOverlayBeats } : {}),
      ...(parsedUsePairedAudio !== undefined ? { usePairedAudio: parsedUsePairedAudio } : {}),
      burnCaptions: isSourceAudioMotionRequest || isReapiDemoVideoRequest ? false : rawTalkingHeadAvatar.burnCaptions === true,
      captionStyle: isAvatarCaptionStyle(rawTalkingHeadAvatar.captionStyle)
        ? rawTalkingHeadAvatar.captionStyle
        : DEFAULT_AVATAR_CAPTION_STYLE,
      ...(!isSourceAudioMotionRequest && normalizedDeliveryStyle ? { deliveryStyle: normalizedDeliveryStyle } : {}),
      rawBackgroundMedia: parsedBg,
      billedAvatarSeconds,
    };
  }
  if (isAutoWallText && rawWallAuto) {
    if (usesStartingFrame || body?.startingFrameMode !== undefined || isAutoTalkingHead) {
      return NextResponse.json({ ok: false, error: "Automatic Text on screen generation cannot be combined with a manual starting frame or Talking Head mode." }, { status: 400 });
    }
    if (body?.exploreFormat !== "wall_text" || !isWallTextAutoModel(body?.model)) {
      return NextResponse.json({ ok: false, error: "Choose a supported video model in the Text on screen workflow." }, { status: 400 });
    }
    if (typeof rawWallAuto.referenceId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(rawWallAuto.referenceId)) {
      return NextResponse.json({ ok: false, error: "Choose a Text on screen video from the reference library." }, { status: 400 });
    }
    if (body?.referenceId !== undefined && body.referenceId !== null && body.referenceId !== rawWallAuto.referenceId) {
      return NextResponse.json({ ok: false, error: "The selected Text on screen reference does not match." }, { status: 400 });
    }
    if (
      rawWallAuto.sourceSha256 !== undefined &&
      rawWallAuto.sourceSha256 !== null &&
      (typeof rawWallAuto.sourceSha256 !== "string" || !/^[a-f0-9]{64}$/.test(rawWallAuto.sourceSha256))
    ) {
      return NextResponse.json({ ok: false, error: "The Text on screen reference signature is invalid." }, { status: 400 });
    }
    const autoPhotoCount = Array.isArray(body.referenceImageUrls) ? body.referenceImageUrls.length : 0;
    if (autoPhotoCount < 1 || autoPhotoCount > WALL_TEXT_AUTO_MAX_PHOTOS) {
      return NextResponse.json({ ok: false, error: `Choose 1 to ${WALL_TEXT_AUTO_MAX_PHOTOS} influencer photos before generating.` }, { status: 400 });
    }
    if (body.imageReferencePurpose !== "person") {
      return NextResponse.json({ ok: false, error: "Text on screen requires influencer person photos." }, { status: 400 });
    }
    if (
      body.avatarImageUrl ||
      body.referenceVideoUrl ||
      body.referenceVideoAssetId ||
      body.referenceVideoDurationSeconds != null ||
      body.referenceVideoMode !== undefined ||
      body.useGalleryVideoReference === true ||
      (Array.isArray(body.referenceAudioUrls) && body.referenceAudioUrls.length > 0) ||
      (Array.isArray(body.referenceAudioAssetIds) && body.referenceAudioAssetIds.length > 0)
    ) {
      return NextResponse.json({ ok: false, error: "Automatic Text on screen uses the selected library reference and your influencer photos only." }, { status: 400 });
    }
    const autoDurations = getWallTextAutoDurations(body.model);
    if (typeof body.durationSeconds !== "number" || !autoDurations.includes(body.durationSeconds)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            body.model === "google_omni"
              ? "Google Omni duration must be 4, 6, 8, or 10 seconds."
              : `Choose a whole-number duration from ${autoDurations[0]} to ${autoDurations.at(-1)} seconds for ${getAIStudioVideoModelLabel(body.model)}.`,
        },
        { status: 400 },
      );
    }
    if (prompt.length < 2) {
      return NextResponse.json({ ok: false, error: "Add scene motion directions before generating." }, { status: 400 });
    }
  }
  if (body?.quantity !== undefined && !isAIStudioGenerationQuantity(body.quantity)) {
    return NextResponse.json({ ok: false, error: "Choose 1, 2, 3 or 4 videos." }, { status: 400 });
  }
  // Resolve private browser links once, with ownership, before validation/billing.
  try {
    if (body) {
      body.avatarImageUrl = await canonicalMediaReference(body.avatarImageUrl, user.uid);
      if (Array.isArray(body.referenceImageUrls)) body.referenceImageUrls =
        await Promise.all(body.referenceImageUrls.map(value => canonicalMediaReference(value, user.uid)));
      if (Array.isArray(body.referenceAudioUrls)) body.referenceAudioUrls =
        await Promise.all(body.referenceAudioUrls.map(value => canonicalMediaReference(value, user.uid)));
      body.referenceVideoUrl = await canonicalMediaReference(body.referenceVideoUrl, user.uid);
      if (parsedAvatarConfig && parsedAvatarConfig.rawBackgroundMedia.length > 0) {
        parsedAvatarConfig.rawBackgroundMedia = await Promise.all(
          parsedAvatarConfig.rawBackgroundMedia.map(async (item) => ({
            ...item,
            url: String(await canonicalMediaReference(item.url, user.uid) ?? ""),
          })),
        );
      }
    }
  } catch {
    return NextResponse.json({ error: "The selected private reference is unavailable to this account.", ok: false }, { status: 400 });
  }
  const avatarImageUrl = cleanHttpsUrl(body?.avatarImageUrl);
  const imageUrlsInput = body?.referenceImageUrls;
  const referenceImageUrls = Array.isArray(imageUrlsInput)
    ? imageUrlsInput.map(cleanHttpsUrl)
    : avatarImageUrl ? [avatarImageUrl] : [];
  let referenceVideoUrl = cleanHttpsUrl(body?.referenceVideoUrl);
  const referenceVideoAssetId = typeof body?.referenceVideoAssetId === "string" && UUID_PATTERN.test(body.referenceVideoAssetId)
    ? body.referenceVideoAssetId : null;
  const audioUrlsInput = body?.referenceAudioUrls;
  const audioAssetIdsInput = body?.referenceAudioAssetIds;
  const referenceAudioUrls = Array.isArray(audioUrlsInput) ? audioUrlsInput.map(cleanHttpsUrl) : [];
  const referenceAudioAssetIds = Array.isArray(audioAssetIdsInput) ? audioAssetIdsInput : [];
  const referenceAudioDurationSeconds: number[] = [];
  let referenceVideoDurationSeconds = cleanReferenceVideoDuration(
    body?.referenceVideoDurationSeconds,
  );
  const aspectRatio = parseAIStudioVideoAspectRatio(body?.aspectRatio);
  const quantity = parseAIStudioGenerationQuantity(body?.quantity);
  if (body?.model !== undefined && !AI_STUDIO_VIDEO_MODELS.some((value) => value === body?.model)) {
    return NextResponse.json({ error: "Choose a supported video model.", ok: false }, { status: 400 });
  }
  const model = parseAIStudioVideoModel(body?.model);
  const isMotionControl = model === "kling_motion_control";
  let motionControlSceneTimeSeconds = 0;
  const referencePolicy = getVideoReferencePolicy(model, { allowOmniVideo: Boolean(body?.exploreFormat), hasTimedReferences: Boolean(referenceVideoUrl || referenceAudioUrls.length || body?.useGalleryVideoReference) });
  if (body?.exploreFormat !== undefined && body.exploreFormat !== "hook" && body.exploreFormat !== "wall_text") {
    return NextResponse.json({ error: "Choose a video workflow.", ok: false }, { status: 400 });
  }
  const useGalleryVideoReference = body?.useGalleryVideoReference === true;
  if (isMotionControl && !isSourceAudioMotionRequest) {
    if (body?.exploreFormat !== "hook" || body?.workflow === "talking_head") {
      return NextResponse.json({ error: "Kling Motion Control is available in the Hook video workflow.", ok: false }, { status: 400 });
    }
    if (!useGalleryVideoReference && !referenceVideoUrl) {
      return NextResponse.json({ error: "Choose a Hook video or upload a reference video before generating.", ok: false }, { status: 400 });
    }
    if (referenceImageUrls.length < 1 || referenceImageUrls.length > 5) {
      return NextResponse.json({ error: "Choose 1 to 5 influencer photos before generating with Kling Motion Control.", ok: false }, { status: 400 });
    }
    if (body?.imageReferencePurpose === "general") {
      return NextResponse.json({ error: "Kling Motion Control requires influencer person photos.", ok: false }, { status: 400 });
    }
  }
  if ((body?.useGalleryVideoReference !== undefined && typeof body.useGalleryVideoReference !== "boolean") ||
      (body?.referenceVideoMode !== undefined && body.referenceVideoMode !== "edit" && body.referenceVideoMode !== "reference")) {
    return NextResponse.json({ error: "Choose a supported video reference mode.", ok: false }, { status: 400 });
  }
  const referenceVideoMode = body?.referenceVideoMode === "edit" || (body?.referenceVideoMode === undefined && ((useGalleryVideoReference && model === "google_omni") ||
    Boolean(body?.exploreFormat && model === "google_omni" && referenceVideoUrl && referenceImageUrls.length)))
    ? "edit" : undefined;
  if (referenceVideoMode && (!body?.exploreFormat || (model !== "google_omni" && model !== "seedance_2_5") || (!referenceVideoUrl && !useGalleryVideoReference))) {
    return NextResponse.json({ error: "Use Seedance 2.5 or Google Omni with a source video to edit footage. This model only supports reference-guided creation here.", ok: false }, { status: 400 });
  }
  if (useGalleryVideoReference) {
    if (!body?.exploreFormat || (model !== "google_omni" && model !== "seedance_2_5" && model !== "wan_3_0" && model !== "kling_motion_control")) {
      return NextResponse.json({ error: "Choose a supported model in this video workflow to use a gallery video reference.", ok: false }, { status: 400 });
    }
    if (body?.referenceVideoUrl || body?.referenceVideoAssetId || body?.referenceVideoDurationSeconds != null) {
      return NextResponse.json({ error: "Choose either a gallery video or an uploaded video as the source.", ok: false }, { status: 400 });
    }
    try {
      if (isMotionControl) {
        let gallerySourceSha256: string | null = null;
        const gallery = await resolveGalleryGenerationVideo(
          body?.referenceId,
          body?.exploreFormat,
          30,
          (sha256) => {
            gallerySourceSha256 = sha256;
          },
        );
        const referenceError = getVideoTimedReferenceError(model, "video", gallery.durationSeconds);
        if (referenceError) return NextResponse.json({ error: referenceError, ok: false }, { status: 400 });
        referenceVideoUrl = gallery.url;
        referenceVideoDurationSeconds = gallery.durationSeconds;
        let dbClarityFrameSeconds: number | null = null;
        if (typeof body?.referenceId === "string" && /^[a-z0-9][a-z0-9_-]{1,79}$/.test(body.referenceId)) {
          try {
            const { getUnifiedExploreReferenceById } = await import("@/lib/explore/unified-references-db");
            const dbRef = await getUnifiedExploreReferenceById(body.referenceId).catch(() => null);
            if (
              dbRef &&
              dbRef.status === "published" &&
              dbRef.script_json &&
              typeof dbRef.script_json === "object" &&
              !Array.isArray(dbRef.script_json)
            ) {
              const bp = parseLibraryViralBlueprint(
                (dbRef.script_json as { blueprint?: unknown }).blueprint,
              );
              if (typeof bp?.clarityFrameSeconds === "number") {
                dbClarityFrameSeconds = bp.clarityFrameSeconds;
              }
            }
          } catch {
            // Optional DB clarity timestamp; fall back safely to static table or t=0.
          }
        }
        motionControlSceneTimeSeconds = resolveMotionControlSceneTimeSeconds(
          typeof body?.referenceId === "string" ? body.referenceId : null,
          gallerySourceSha256,
          {
            clarityFrameSeconds: dbClarityFrameSeconds,
            sourceDurationSeconds: gallery.durationSeconds,
          },
        );
      } else {
        const gallery = await resolveGalleryGenerationVideo(body?.referenceId, body?.exploreFormat, model === "seedance_2_5" ? 30 : model === "wan_3_0" ? 15 : 10);
        if (model === "seedance_2_5") {
          const referenceError = getVideoTimedReferenceError(model, "video", gallery.durationSeconds);
          if (referenceError) return NextResponse.json({ error: referenceError, ok: false }, { status: 400 });
        }
        referenceVideoUrl = gallery.url;
        referenceVideoDurationSeconds = gallery.durationSeconds;
      }
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Could not verify the gallery video.", ok: false }, { status: 400 });
    }
  }
  const isFormatVideoReference = Boolean(body?.exploreFormat && referenceVideoUrl && model === "google_omni");
  let durationSeconds = parsedAvatarConfig
    ? parsedAvatarConfig.billedAvatarSeconds
    : isMotionControl
    ? getMotionControlBilledDuration(referenceVideoDurationSeconds ?? 4)
    : referenceVideoMode ? model === "seedance_2_5" ? Math.ceil(referenceVideoDurationSeconds ?? 4) : Math.max(3, Math.round(referenceVideoDurationSeconds ?? 3))
    : isFormatVideoReference ? 3
    : model === "google_omni" && body?.durationSeconds === undefined ? 4
    : parseAIStudioVideoDuration(body?.durationSeconds);
  const resolution = parsedAvatarConfig
    ? parsedAvatarConfig.cutoutStyle === "silent_reaction" || parsedAvatarConfig.useSourceAudioMotion
      ? "720p"
      : isReapiDemoVideoRequest
        ? (model === "seedance_2_5"
            ? (body?.resolution === "480p" ? "480p" : "720p")
            : parseAIStudioVideoResolution(body?.resolution))
        : "1080p"
    : parseAIStudioVideoResolution(body?.resolution);
  if (!parsedAvatarConfig && !referenceVideoMode && !isFormatVideoReference && !isMotionControl && body?.durationSeconds !== undefined && (
    typeof body.durationSeconds !== "number" || !Number.isInteger(body.durationSeconds) ||
    !getAIStudioVideoDurations(model).some(seconds => seconds === body.durationSeconds)
  )) {
    const durations = getAIStudioVideoDurations(model);
    return NextResponse.json({ error: model === "google_omni"
      ? "Google Omni duration must be 4, 6, 8, or 10 seconds."
      : `${getAIStudioVideoModelLabel(model)} supports whole-number durations from ${durations[0]} to ${durations.at(-1)} seconds.`, ok: false }, { status: 400 });
  }
  if ((!parsedAvatarConfig || isReapiDemoVideoRequest) && body?.resolution !== undefined && !getAIStudioVideoResolutions(model).some(value => value === body.resolution)) {
    return NextResponse.json({ error: `${getAIStudioVideoModelLabel(model)} supports ${getAIStudioVideoResolutions(model).join(" or ")} video quality.`, ok: false }, { status: 400 });
  }
  if (body?.aspectRatio !== undefined && body.aspectRatio !== "9:16" && body.aspectRatio !== "16:9") {
    return NextResponse.json({ error: "Choose portrait 9:16 or landscape 16:9.", ok: false }, { status: 400 });
  }
  if (!isAIStudioVideoModelAvailable(model)) {
    return NextResponse.json({ error: `${getAIStudioVideoModelLabel(model)} is temporarily unavailable. Choose another video model.`, ok: false }, { status: 503 });
  }
  let startingFrame: Awaited<ReturnType<typeof resolveApprovedHookStartingFrame>> | undefined;
  let uploadedFrame: { assetId: string; imageUrl: string } | undefined;
  if (usesUploadedFrame) {
    try {
      const asset = await getMediaAssetForOwner({ assetId: body!.startingFrameAssetId as string, userId: user.uid });
      if (!asset || asset.id !== body!.startingFrameAssetId || asset.collection !== "image" || asset.source_type !== "upload" ||
          asset.project_id !== UPLOADED_STARTING_FRAME_PROJECT || !isTrustedStorageUrl(asset.url) ||
          uploadedStartingFrameRatio(asset.width, asset.height) !== aspectRatio ||
          !await validateVideoImage(asset, user.uid, asset.url, referencePolicy.maxImageBytes)) {
        return NextResponse.json({ ok: false, error: "Choose your own ready starting-frame upload and its matching video orientation." }, { status: 400 });
      }
      uploadedFrame = { assetId: asset.id, imageUrl: asset.url };
    } catch {
      return NextResponse.json({ ok: false, error: "Could not verify the uploaded starting frame. Try again." }, { status: 503 });
    }
  } else if (usesStartingFrame) {
    try {
      startingFrame = await resolveApprovedHookStartingFrame({
        assetId: body!.startingFrameAssetId as string,
        imageJobId: body!.startingFrameJobId as string,
        ownerId: user.uid,
      });
      if (isCreatorAccountReference(startingFrame.referenceId) && !canAccessCreatorAccounts(user)) return NextResponse.json({ ok: false, error: "This reference is unavailable." }, { status: 404 });
      if (frameVoiceReference && startingFrame.workflow !== "talking_head") return NextResponse.json({ ok: false, error: "Image and voice references are available in Talking Head only." }, { status: 400 });
      if (body?.talkingHeadScript !== undefined && startingFrame.workflow !== "talking_head") return NextResponse.json({ ok: false, error: "This starting frame does not belong to Talking Head." }, { status: 400 });
      if (frameVoiceReference) {
        const image = await getMediaAssetForOwner({ assetId: startingFrame.assetId, userId: user.uid });
        if (!image || image.collection !== "image" || image.mime_type !== "image/png" ||
          !await validateVideoImage(image, user.uid, startingFrame.imageUrl, referencePolicy.maxImageBytes)) return NextResponse.json({ ok: false, error: `Choose a ready starting image up to ${referencePolicy.maxImageBytes / 1024 ** 2} MB for this voice-reference request.` }, { status: 400 });
      }
      if ((body?.referenceId !== undefined && body.referenceId !== startingFrame.referenceId) ||
        body?.exploreFormat !== startingFrame.exploreFormat ||
        (body?.referenceType !== undefined && body.referenceType !== startingFrame.exploreFormat)) {
        return NextResponse.json({ ok: false, error: "The starting image belongs to a different Hook reference. Choose it again." }, { status: 400 });
      }
      if (prompt.includes("PHASE [") && startingFrame.receipt?.version !== 4 && startingFrame.receipt?.version !== 5) {
        return NextResponse.json({ ok: false, error: "These full-video directions need a newly prepared original-opening image. Your saved image and edits are kept; prepare a new starting image before using this timeline." }, { status: 409 });
      }
      if (referenceImageUrls.includes(startingFrame.imageUrl)) {
        return NextResponse.json({ ok: false, error: "Keep the starting frame separate. Choose clear photos of the same person as optional face references." }, { status: 400 });
      }
      // The provider animates the generated full-scene asset, not the source
      // video's frame. Verify that actual output's stored shape before billing.
      const { width, height, ratio } = startingFrame.output;
      const validDimensions = typeof width === "number" && typeof height === "number" &&
        Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0;
      const imageRatio = validDimensions ? width * 16 === height * 9 ? "9:16" : width * 9 === height * 16 ? "16:9" : null : null;
      if (!imageRatio || ratio !== imageRatio || aspectRatio !== imageRatio) {
        return NextResponse.json({ ok: false, error: "Starting-frame animation keeps the approved image's shape. Choose its matching aspect ratio." }, { status: 400 });
      }
    } catch (error) {
      const status = error instanceof Error && "status" in error && typeof error.status === "number" && [400, 404, 409, 503].includes(error.status) ? error.status : 503;
      return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Could not verify the approved starting image. No generation was started." }, { status });
    }
  }
  let autoTalkingHeadFrame: Awaited<ReturnType<(typeof import("@/lib/explore/talking-head-auto-source"))["resolveTalkingHeadAutoSourceFrame"]>> | undefined;
  let resolvedSourceMotionVideo: Awaited<ReturnType<(typeof import("@/lib/explore/talking-head-auto-source"))["resolveTalkingHeadSourceVideoForMotionControl"]>> | undefined;
  let talkingHeadAutoSourceModule: typeof import("@/lib/explore/talking-head-auto-source") | undefined;
  let talkingHeadDeliveryStyle: string | undefined;
  if (isAutoTalkingHead) {
    const scriptError = getTalkingHeadAutoScriptError(body?.talkingHeadScript, durationSeconds, body?.generateAudio === true);
    if (scriptError) {
      return NextResponse.json({ ok: false, error: scriptError }, { status: 400 });
    }
    try {
      talkingHeadDeliveryStyle = normalizeTalkingHeadDeliveryStyle(body?.talkingHeadDeliveryStyle);
    } catch (error) {
      return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Invalid delivery style." }, { status: 400 });
    }
    try {
      talkingHeadAutoSourceModule = await import("@/lib/explore/talking-head-auto-source");
      autoTalkingHeadFrame = await talkingHeadAutoSourceModule.resolveTalkingHeadAutoSourceFrame(body!.referenceId as string);
      const frameRatio = talkingHeadAutoSourceModule.talkingHeadAutoSourceFrameRatio(autoTalkingHeadFrame.width, autoTalkingHeadFrame.height);
      if (!frameRatio || aspectRatio !== frameRatio) {
        return NextResponse.json({ ok: false, error: "Talking Head generation keeps the selected reference's shape. Choose its matching aspect ratio." }, { status: 400 });
      }
    } catch (error) {
      const status = error instanceof Error && "status" in error && typeof error.status === "number" && [400, 404, 409, 503].includes(error.status) ? error.status : 503;
      return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Could not verify the Talking Head reference frame. No generation was started." }, { status });
    }
  } else if (
    parsedAvatarConfig &&
    talkingHeadAvatarModeRequiresSceneReference(parsedAvatarConfig.mode) &&
    !parsedAvatarConfig.sceneSetting
  ) {
    try {
      talkingHeadAutoSourceModule = await import("@/lib/explore/talking-head-auto-source");
      autoTalkingHeadFrame = await talkingHeadAutoSourceModule.resolveTalkingHeadAutoSourceFrame(body!.referenceId as string);
      const frameRatio = talkingHeadAutoSourceModule.talkingHeadAutoSourceFrameRatio(autoTalkingHeadFrame.width, autoTalkingHeadFrame.height);
      if (!frameRatio || aspectRatio !== frameRatio) {
        return NextResponse.json({ ok: false, error: "Talking Head generation keeps the selected reference's shape. Choose its matching aspect ratio." }, { status: 400 });
      }
      if (parsedAvatarConfig.useSourceAudioMotion) {
        resolvedSourceMotionVideo = await talkingHeadAutoSourceModule.resolveTalkingHeadSourceVideoForMotionControl(
          body!.referenceId as string,
          parsedAvatarConfig.mode,
        );
        if (!isTrustedStorageUrl(resolvedSourceMotionVideo.sourceVideoUrl)) {
          return NextResponse.json({ ok: false, error: "Could not verify the Talking Head reference video URL. No video was started." }, { status: 503 });
        }
        parsedAvatarConfig.billedAvatarSeconds = resolvedSourceMotionVideo.billedSeconds;
        durationSeconds = resolvedSourceMotionVideo.billedSeconds;
        const sourceDemoMediaSeconds = computeTalkingHeadBackgroundDemoSeconds(parsedAvatarConfig.rawBackgroundMedia);
        const totalWithDemoError = getTalkingHeadAvatarValidationError({
          mode: parsedAvatarConfig.mode,
          model: "kling_motion_control",
          useSourceAudioMotion: true,
          sourceMotionSeconds: resolvedSourceMotionVideo.billedSeconds,
          demoMediaSeconds: sourceDemoMediaSeconds,
          backgroundMediaCount: parsedAvatarConfig.rawBackgroundMedia.length,
          hasSceneReference: true,
        });
        if (totalWithDemoError) {
          return NextResponse.json({ ok: false, error: totalWithDemoError }, { status: 400 });
        }
      }
    } catch (error) {
      const status = error instanceof Error && "status" in error && typeof error.status === "number" && [400, 404, 409, 503].includes(error.status) ? error.status : 503;
      return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Could not verify the Talking Head reference frame. No generation was started." }, { status });
    }
  }
  let autoWallTextFrame: Awaited<ReturnType<(typeof import("@/lib/explore/wall-text-auto-source"))["resolveWallTextAutoSourceFrame"]>> | undefined;
  let wallTextAutoSourceModule: typeof import("@/lib/explore/wall-text-auto-source") | undefined;
  if (isAutoWallText && rawWallAuto) {
    try {
      wallTextAutoSourceModule = await import("@/lib/explore/wall-text-auto-source");
      autoWallTextFrame = await wallTextAutoSourceModule.resolveWallTextAutoSourceFrame(
        rawWallAuto.referenceId as string,
        typeof rawWallAuto.sourceSha256 === "string" ? rawWallAuto.sourceSha256 : undefined,
      );
      const hasKnownWallFrameDimensions =
        typeof autoWallTextFrame.width === "number" &&
        typeof autoWallTextFrame.height === "number" &&
        Number.isSafeInteger(autoWallTextFrame.width) &&
        Number.isSafeInteger(autoWallTextFrame.height) &&
        autoWallTextFrame.width > 0 &&
        autoWallTextFrame.height > 0;
      if (hasKnownWallFrameDimensions) {
        const frameRatio =
          autoWallTextFrame.width * 16 === autoWallTextFrame.height * 9
            ? "9:16"
            : autoWallTextFrame.width * 9 === autoWallTextFrame.height * 16
              ? "16:9"
              : autoWallTextFrame.width > autoWallTextFrame.height
                ? "16:9"
                : "9:16";
        if (aspectRatio !== frameRatio) {
          return NextResponse.json(
            { ok: false, error: "Text on screen generation keeps the selected reference's shape. Choose its matching aspect ratio." },
            { status: 400 },
          );
        }
      }
    } catch (error) {
      const status = error instanceof Error && "status" in error && typeof error.status === "number" && [400, 404, 409, 503].includes(error.status) ? error.status : 503;
      return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Could not verify the Text on screen reference frame. No generation was started." }, { status });
    }
  }
  const isExploreRecreate =
    (body?.referenceType === "hook" && isExploreHookVideoId(body?.referenceId)) ||
    (body?.referenceType === "wall_text" &&
      isExploreWallTextVideoId(body?.referenceId));

  if (body?.avatarImageUrl && !avatarImageUrl) {
    return NextResponse.json(
      { error: "The reference image is not a trusted uploaded file.", ok: false },
      { status: 400 },
    );
  }

  if (
    (imageUrlsInput !== undefined && !Array.isArray(imageUrlsInput)) ||
    referenceImageUrls.some((url) => !url) ||
    (avatarImageUrl && referenceImageUrls[0] !== avatarImageUrl) ||
    new Set(referenceImageUrls).size !== referenceImageUrls.length
  ) {
    return NextResponse.json(
      { error: "Reference images must be distinct trusted uploaded files.", ok: false },
      { status: 400 },
    );
  }

  if (body?.imageReferencePurpose !== undefined &&
      ((!body.exploreFormat || !referenceImageUrls.length) ||
       (body.imageReferencePurpose !== "person" && body.imageReferencePurpose !== "general"))) {
    return NextResponse.json({ error: "Choose Person photos or Other images for the selected workflow images.", ok: false }, { status: 400 });
  }
  const personPhotos = (body?.imageReferencePurpose === "person" || isMotionControl) && !frameVoiceReference;
  const imageRoles = personPhotos ? personReferenceRoles(referenceImageUrls as string[]) : undefined;
  const soundWorkflow = body?.exploreFormat === "hook" || body?.exploreFormat === "wall_text";
  if (body?.generateAudio !== undefined && typeof body.generateAudio !== "boolean") {
    return NextResponse.json({ error: "Choose Sound on or Sound off before generating.", ok: false }, { status: 400 });
  }
  const generateAudio = parsedAvatarConfig
    ? parsedAvatarConfig.cutoutStyle !== "silent_reaction"
    : soundWorkflow
      ? body?.generateAudio === true
      : undefined;
  const firstFrame = startingFrame ?? uploadedFrame;
  const inputInstructions = firstFrame
    ? { intent: frameVoiceReference ? "image_voice_reference" : "animate_starting_frame", instructions: "" }
    : parsedAvatarConfig
      ? { intent: `talking_head_avatar_${parsedAvatarConfig.mode}`, instructions: "" }
      : isAutoTalkingHead
      ? { intent: referenceAudioUrls.length ? "talking_head_auto_voice" : "talking_head_auto_scene", instructions: "" }
      : isAutoWallText
        ? { intent: "wall_text_auto_scene", instructions: "" }
        : isMotionControl
          ? { intent: "motion_control", instructions: "" }
          : buildExploreGenerationInstructions({ model, personPhotos,
              imageCount: referenceImageUrls.length, hasVideo: Boolean(referenceVideoUrl || useGalleryVideoReference), generateAudio, referenceVideoMode,
              compact: body?.exploreFormat === "hook" && useGalleryVideoReference });
  let generationPrompt: string;
  let hookSourceTimeline;
  const maxDurationSeconds = firstFrame ? hookStartingFrameVideoDurations(model).at(-1) : undefined;
  try {
    if (startingFrame?.receipt.version === 5 && startingFrame.workflow === "hook") {
      // A shorter user-selected duration is allowed; the timeline retimes the
      // source action into it (user decision, 2026-11-06).
      const verifiedSourceTimeline = createHookSourceTimeline(startingFrame.receipt,
        (startingFrame as typeof startingFrame & { sourceDurationSeconds: number }).sourceDurationSeconds, durationSeconds, maxDurationSeconds);
      if (prompt.includes("PHASE [")) hookSourceTimeline = verifiedSourceTimeline;
    }
    generationPrompt = firstFrame ? buildStartingFrameAnimationPrompt({ workflow: startingFrame?.workflow ?? uploadedFrameWorkflow, directions: prompt, durationSeconds, generateAudio: generateAudio === true,
      ...(maxDurationSeconds !== undefined ? { maxDurationSeconds } : {}),
      ...(typeof body?.talkingHeadScript === "string" ? { spokenScript: body.talkingHeadScript } : {}),
      ...(frameVoiceReference ? { voiceReference: true, voiceIdentityPhotoCount: referenceImageUrls.length } : {}),
      ...(personPhotos && referenceImageUrls.length ? { identityPhotoCount: referenceImageUrls.length } : {}),
      ...(startingFrame?.receipt.version === 5 ? { removePhysicalText: true } : {}), ...(hookSourceTimeline ? { actionDurationSeconds: hookSourceTimeline.actionDurationSeconds } : {}) })
      : parsedAvatarConfig
        ? parsedAvatarConfig.useSourceAudioMotion
          ? `Talking Head Original Sound (${parsedAvatarConfig.mode})`
          : parsedAvatarConfig.cutoutStyle === "silent_reaction"
          ? [
              "Silent Reaction Cutout (cutout)",
              parsedAvatarConfig.reactionMotionPrompt ||
                "Natural silent reaction matching the reference framing and gesture.",
            ]
              .filter(Boolean)
              .join(". ")
              .slice(0, 1_900)
          : [
              `${isMagi2CutoutRequest ? "Talking Head MAGI-2" : "Talking Head Avatar 6"} (${parsedAvatarConfig.mode})`,
              parsedAvatarConfig.deliveryStyle ? `Delivery: ${parsedAvatarConfig.deliveryStyle}` : "",
              parsedAvatarConfig.hookScript,
            ]
              .filter(Boolean)
              .join(". ")
              .slice(0, 1_900)
      : isAutoTalkingHead ? buildTalkingHeadAutoPrompt({
          referenceId: autoTalkingHeadFrame?.referenceId,
          script: body!.talkingHeadScript as string,
          durationSeconds,
          generateAudio: generateAudio === true,
          voiceReference: referenceAudioUrls.length > 0,
          identityPhotoCount: referenceImageUrls.length,
          deliveryStyle: talkingHeadDeliveryStyle,
        })
      : isAutoWallText ? buildWallTextAutoAnimationPrompt({
          directions: prompt,
          durationSeconds,
          generateAudio: generateAudio === true,
          model: model as WallTextAutoModel,
          identityPhotoCount: referenceImageUrls.length,
        })
      : isMotionControl ? (prompt || DEFAULT_MOTION_CONTROL_PROMPT)
      : inputInstructions.instructions ? `${inputInstructions.instructions}\n\n${body?.exploreFormat === "hook" && useGalleryVideoReference
        ? prompt.replace(`${REFERENCE_PERFORMANCE_INTRO}\n\n`, "") : prompt}` : prompt;
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Review the animation directions before generating." }, { status: 400 });
  }

  const composedPromptLimit = getAIStudioVideoPromptMaxLength({
    model,
    provider: firstFrame ? hookStartingFrameVideoProvider(model, body?.startingFrameMode) ?? undefined : "reapi",
    hasReferenceVideo: Boolean(referenceVideoUrl),
    referenceVideoMode,
  });
  const composedPromptError = getAIStudioPromptLengthError(generationPrompt, composedPromptLimit);
  if (composedPromptError) return NextResponse.json({ ok: false, error: composedPromptError }, { status: 400 });

  if (
    (audioUrlsInput !== undefined && !Array.isArray(audioUrlsInput)) ||
    (audioAssetIdsInput !== undefined && !Array.isArray(audioAssetIdsInput)) ||
    referenceAudioUrls.some((url) => !url) ||
    new Set(referenceAudioUrls).size !== referenceAudioUrls.length ||
    referenceAudioAssetIds.length !== referenceAudioUrls.length ||
    new Set(referenceAudioAssetIds).size !== referenceAudioAssetIds.length ||
    referenceAudioAssetIds.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id))
  ) {
    return NextResponse.json(
      { error: "Audio references must be distinct uploaded audio files.", ok: false },
      { status: 400 },
    );
  }
  if (body?.exploreFormat && referenceAudioUrls.length && model !== "seedance_2_5" && model !== "wan_3_0" && model !== "magi_2") {
    return NextResponse.json({ error: "Add narration in Edit video; voice references are not used in this workflow.", ok: false }, { status: 400 });
  }
  if (referenceVideoMode && model === "seedance_2_5" && (!referenceVideoDurationSeconds || referenceVideoDurationSeconds < 4 || referenceVideoDurationSeconds > 30)) {
    return NextResponse.json({ error: "Seedance editing requires a source video from 4 to 30 seconds. Choosing a longer output does not lengthen the source. Use a longer source or choose Create from reference.", ok: false }, { status: 400 });
  }
  if (referenceVideoMode && model === "google_omni" && (!referenceVideoDurationSeconds || referenceVideoDurationSeconds > OMNI_EDIT_MAX_VIDEO_SECONDS)) {
    return NextResponse.json({ error: "Use a reference video up to 10 seconds.", ok: false }, { status: 400 });
  }
  if (isFormatVideoReference && !referenceVideoMode && (referenceImageUrls.length || !referenceVideoDurationSeconds || referenceVideoDurationSeconds > 3)) {
    return NextResponse.json({ error: "Choose one optional image or a video reference up to 3 seconds.", ok: false }, { status: 400 });
  }
  if ((referenceAudioUrls.length || (referenceVideoUrl && !isMotionControl)) && model !== "seedance_2_5" && model !== "wan_3_0" && model !== "magi_2" && !isFormatVideoReference) {
    return NextResponse.json(
      { error: "Choose WAN 3.0 or Seedance 2.5 to use the attached audio or video references. This model supports image references here.", ok: false },
      { status: 400 },
    );
  }
  if (referenceAudioUrls.length > 1) {
    return NextResponse.json({ error: "Use one audio reference in Vidmake.", ok: false }, { status: 400 });
  }
  const startingFramePhotoLimit = usesStartingFrame ? hookStartingFrameFaceReferenceLimit(body.model, body.startingFrameMode) : null;
  const maxReferences = isAutoTalkingHead || parsedAvatarConfig
    ? TALKING_HEAD_AUTO_MAX_PHOTOS + (referenceAudioUrls.length ? 1 : 0)
    : isAutoWallText
      ? WALL_TEXT_AUTO_MAX_PHOTOS
      : startingFramePhotoLimit === null ? referencePolicy.maxFiles : startingFramePhotoLimit + (frameVoiceReference ? 1 : 0);
  const maxImages = isAutoTalkingHead || parsedAvatarConfig
    ? TALKING_HEAD_AUTO_MAX_PHOTOS
    : isAutoWallText
      ? WALL_TEXT_AUTO_MAX_PHOTOS
      : startingFramePhotoLimit ?? referencePolicy.maxImages;
  if (referenceImageUrls.length > maxImages) {
    return NextResponse.json({ error: `${getAIStudioVideoModelLabel(model)} accepts up to ${maxImages} reference images in Vidmake. Remove an image or choose another model.`, ok: false }, { status: 400 });
  }
  if (referenceImageUrls.length + referenceAudioUrls.length + (referenceVideoUrl ? 1 : 0) > maxReferences) {
    return NextResponse.json(
      { error: `This model accepts up to ${maxReferences} reference files in Vidmake.`, ok: false },
      { status: 400 },
    );
  }

  if (body?.referenceVideoUrl && !referenceVideoUrl) {
    return NextResponse.json(
      { error: "The reference video is not a trusted uploaded file.", ok: false },
      { status: 400 },
    );
  }

  if (isExploreRecreate && !body?.exploreFormat && referenceImageUrls.length === 0) {
    return NextResponse.json(
      {
        error:
          "Add a reference image before recreating an Explore video. This format is image-reference-only for better results.",
        ok: false,
      },
      { status: 400 },
    );
  }

  if ((referenceVideoUrl && !useGalleryVideoReference && (!referenceVideoAssetId || !referenceVideoDurationSeconds)) ||
      (!referenceVideoUrl && (body?.referenceVideoAssetId != null || body?.referenceVideoDurationSeconds != null))) {
    return NextResponse.json(
      { error: "Choose an uploaded reference video up to 30 seconds with its saved asset ID and duration. Videos are not shortened automatically.", ok: false },
      { status: 400 },
    );
  }
  if (model === "wan_3_0" && referenceVideoUrl && referenceVideoDurationSeconds! > referencePolicy.maxVideoDuration) {
    return NextResponse.json({ error: "WAN 3.0 video references must be 15 seconds or shorter. Choose a shorter reference; videos are not trimmed automatically.", ok: false }, { status: 400 });
  }

  if (!isAIStudioVideoResolutionSupported(model, resolution)) {
    const supportedResolutions = getAIStudioVideoResolutions(model).join(" or ");

    return NextResponse.json(
      {
        error: `${getAIStudioVideoModelLabel(model)} supports ${supportedResolutions}.`,
        ok: false,
      },
      { status: 400 },
    );
  }

  if (model === "google_omni" && !referenceVideoMode && !isFormatVideoReference && ![4, 6, 8, 10].includes(durationSeconds)) {
    return NextResponse.json(
      { error: "Google Omni duration must be 4, 6, 8, or 10 seconds.", ok: false },
      { status: 400 },
    );
  }
  if (model === "google_omni" && !usesStartingFrame && !isAutoWallText && referenceImageUrls.length !== 0 && referenceImageUrls.length !== 1 && referenceImageUrls.length !== 3) {
    return NextResponse.json(
      { error: "Omni Flash accepts no image, one image, or three images.", ok: false },
      { status: 400 },
    );
  }
  if (model === "kling_4_0") {
    const error = getAIStudioPromptLengthError(generationPrompt, getAIStudioVideoPromptMaxLength({ model, provider: "reapi" }));
    if (error) return NextResponse.json({ ok: false, error }, { status: 400 });
  }
  if (body?.talkingHeadScript !== undefined && generationPrompt.length > 10_000) return NextResponse.json({ ok: false, error: "The script and scene directions exceed the video prompt limit. Shorten them before generating." }, { status: 400 });
  if (isAutoWallText && model === "kling_3_0") {
    const wallKlingError = getAIStudioPromptLengthError(generationPrompt, 2_500);
    if (wallKlingError) return NextResponse.json({ ok: false, error: wallKlingError }, { status: 400 });
  }
  if (model === "google_omni" && generationPrompt.length > 2_000) {
    return NextResponse.json(
      { error: "Omni Flash prompts must be 2,000 characters or fewer.", ok: false },
      { status: 400 },
    );
  }

  if (model === "kling_3_0" && (durationSeconds < 3 || durationSeconds > 15)) {
    return NextResponse.json(
      {
        error: "Kling 3.0 duration must be between 3 and 15 seconds.",
        ok: false,
      },
      { status: 400 },
    );
  }

  if (model === "seedance_2_5" && !parsedAvatarConfig && !referenceVideoMode && body?.durationSeconds !== undefined && (
    typeof body.durationSeconds !== "number" || !Number.isInteger(body.durationSeconds) ||
    body.durationSeconds < 4 || body.durationSeconds > 30
  )) {
    return NextResponse.json({ error: "Seedance 2.5 duration must be between 4 and 30 seconds.", ok: false }, { status: 400 });
  }

  if (model === "seedance_2_5" && !parsedAvatarConfig && body?.resolution !== undefined && body.resolution !== "480p" && body.resolution !== "720p") {
    return NextResponse.json({ error: "Seedance 2.5 supports 480p or 720p video quality.", ok: false }, { status: 400 });
  }

  if (model === "wan_3_0") {
    if (!parsedAvatarConfig && body?.durationSeconds !== undefined && (
      typeof body.durationSeconds !== "number" || !Number.isInteger(body.durationSeconds) ||
      body.durationSeconds < 2 || body.durationSeconds > 30
    )) {
      return NextResponse.json({ error: "WAN 3.0 duration must be between 2 and 30 seconds.", ok: false }, { status: 400 });
    }
    if (!parsedAvatarConfig && body?.resolution !== undefined && (typeof body.resolution !== "string" || !["480p", "720p", "1080p"].includes(body.resolution))) {
      return NextResponse.json({ error: "WAN 3.0 supports 480p, 720p or 1080p video quality.", ok: false }, { status: 400 });
    }
    if (body?.aspectRatio !== undefined && body.aspectRatio !== "9:16" && body.aspectRatio !== "16:9") {
      return NextResponse.json({ error: "Choose portrait 9:16 or landscape 16:9 for WAN 3.0.", ok: false }, { status: 400 });
    }
  }

  if (!prompt && !isMotionControl && !isAutoTalkingHead && !parsedAvatarConfig) {
    return NextResponse.json(
      {
        error: "Add a prompt before generating a video.",
        ok: false,
      },
      { status: 400 },
    );
  }

  const promptLengthError = isAutoTalkingHead || parsedAvatarConfig ? null : getAIStudioPromptLengthError(
    prompt,
    isAutoWallText && model === "kling_3_0" ? 2_500 : firstFrame || isAutoWallText ? 6_000 : isMotionControl ? 2_500 : getExploreVideoPromptMaxLength({ model, hasReferenceVideo: Boolean(referenceVideoUrl), referenceVideoMode, format: body?.exploreFormat === "hook" || body?.exploreFormat === "wall_text" ? body.exploreFormat : undefined, personPhotos, imageCount: referenceImageUrls.length, generateAudio }),
  );

  if (promptLengthError) {
    return NextResponse.json(
      { error: promptLengthError, ok: false },
      { status: 400 },
    );
  }

  if (model === "kling_3_0" && !parsedAvatarConfig && prompt.length < 2) {
    return NextResponse.json({ error: "Kling 3.0 requires a prompt of at least 2 characters.", ok: false }, { status: 400 });
  }

  // A trusted storage host does not prove ownership. Resolve timed references
  // before billing or freezing an Explore receipt; never silently discard them.
  let ownedImageReferences: OwnedVideoImages | undefined;
  try {
    const ownedImages: OwnedVideoImages["images"] = [];
    if (firstFrame) ownedImages.push({ assetId: firstFrame.assetId, url: firstFrame.imageUrl });
    if (referenceImageUrls.length) {
      const images = await getMediaAssetsForOwnerByUrls({ urls: referenceImageUrls as string[], userId: user.uid });
      for (const url of referenceImageUrls) {
        const asset = images.find(image => image.url === url);
        if (!await validateVideoImage(asset, user.uid, url!, referencePolicy.maxImageBytes)) {
          return NextResponse.json({ error: `Choose your own ready PNG, JPEG or WebP ${usesStartingFrame ? "face photos" : "reference images"} up to ${referencePolicy.maxImageBytes / 1024 ** 2} MB.`, ok: false }, { status: 400 });
        }
        ownedImages.push({ assetId: asset!.id, url: url! });
      }
    }
    if (ownedImages.length) ownedImageReferences = parseOwnedVideoImages({ version: 1, maxImageBytes: referencePolicy.maxImageBytes, images: ownedImages }, ownedImages.map(image => image.url));
    const references = [
      ...referenceAudioUrls.map((url, index) => ({ kind: "audio" as const, url, id: referenceAudioAssetIds[index] as string })),
      ...(referenceVideoUrl && referenceVideoAssetId ? [{ kind: "video" as const, url: referenceVideoUrl, id: referenceVideoAssetId }] : []),
    ];
    if (new Set([...referenceImageUrls, ...references.map(ref => ref.url)]).size !== referenceImageUrls.length + references.length) {
      return NextResponse.json({ error: "Reference files must be distinct.", ok: false }, { status: 400 });
    }
    for (const reference of references) {
      const asset = await getMediaAssetForOwner({ assetId: reference.id, userId: user.uid });
      if (!asset || asset.id !== reference.id || asset.user_id !== user.uid || asset.deleted_at !== null ||
          asset.status !== "ready" || asset.collection !== reference.kind || asset.url !== reference.url ||
          !asset.mime_type.startsWith(`${reference.kind}/`) ||
          typeof asset.file_size_bytes !== "number" || !Number.isFinite(asset.file_size_bytes) || asset.file_size_bytes <= 0 ||
          typeof asset.duration_seconds !== "number" || !Number.isFinite(asset.duration_seconds) || asset.duration_seconds <= 0 ||
          (reference.kind === "video" && asset.duration_seconds !== referenceVideoDurationSeconds)) {
        return NextResponse.json({ error: `Choose your own ready reference ${reference.kind} file up to ${model === "wan_3_0" ? 15 : 30} seconds. Its saved URL, type and duration must match.`, ok: false }, { status: 400 });
      }
      const referenceError = getVideoTimedReferenceError(model, reference.kind, asset.duration_seconds, asset.file_size_bytes, { allowOmniVideo: isFormatVideoReference });
      if (referenceError) return NextResponse.json({ error: referenceError, ok: false }, { status: 400 });
      if ((model === "seedance_2_5" || model === "wan_3_0" || model === "magi_2" || model === "kling_motion_control") && !(reference.kind === "audio"
        ? ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"]
        : ["video/mp4", "video/quicktime"]).includes(asset.mime_type)) {
        return NextResponse.json({ error: reference.kind === "audio" ? "Choose an MP3 or WAV reference audio file." : "Choose an MP4 or MOV reference video file.", ok: false }, { status: 400 });
      }
      if (reference.kind === "audio" && (model === "wan_3_0" || model === "seedance_2_5" || model === "magi_2")) referenceAudioDurationSeconds.push(asset.duration_seconds);
    }
    if (parsedAvatarConfig && parsedAvatarConfig.rawBackgroundMedia.length > 0) {
      const verifiedBg: Array<{
        assetId: string;
        url: string;
        kind: "image" | "video";
        durationSeconds?: number;
        trimStartSec?: number;
        trimEndSec?: number;
        playbackSpeed?: TalkingHeadDemoPlaybackSpeed;
        scriptLine?: string;
      }> = [];
      for (const item of parsedAvatarConfig.rawBackgroundMedia) {
        const cleanBgUrl = cleanHttpsUrl(item.url);
        if (!cleanBgUrl) {
          return NextResponse.json({ error: "Demo media must be trusted uploaded files.", ok: false }, { status: 400 });
        }
        const asset = await getMediaAssetForOwner({ assetId: item.assetId, userId: user.uid });
        const validImage = item.kind === "image" && asset && (asset.collection === "image" || asset.collection === "influencer") && asset.mime_type.startsWith("image/");
        const validVideo = item.kind === "video" && asset && asset.collection === "video" && asset.mime_type.startsWith("video/") &&
          (asset.duration_seconds === null || (Number.isFinite(asset.duration_seconds) && asset.duration_seconds > 0 && asset.duration_seconds <= 60));
        if (!asset || asset.id !== item.assetId || asset.user_id !== user.uid || asset.deleted_at !== null ||
            asset.status !== "ready" || asset.url !== cleanBgUrl || (!validImage && !validVideo)) {
          return NextResponse.json({ error: "Choose your own ready demo videos (up to 60s) or screenshots before generating.", ok: false }, { status: 400 });
        }
        if (
          item.kind === "video" &&
          item.trimEndSec !== undefined &&
          asset.duration_seconds !== null &&
          Number.isFinite(asset.duration_seconds) &&
          item.trimEndSec > asset.duration_seconds + 0.15
        ) {
          return NextResponse.json({ error: "Clip end time cannot exceed the uploaded demo duration.", ok: false }, { status: 400 });
        }
        verifiedBg.push({
          assetId: asset.id,
          url: cleanBgUrl,
          kind: item.kind,
          ...(item.durationSeconds !== undefined ? { durationSeconds: item.durationSeconds } : {}),
          ...(item.trimStartSec !== undefined ? { trimStartSec: item.trimStartSec } : {}),
          ...(item.trimEndSec !== undefined ? { trimEndSec: item.trimEndSec } : {}),
          ...(item.playbackSpeed !== undefined ? { playbackSpeed: item.playbackSpeed } : {}),
          ...(item.scriptLine !== undefined ? { scriptLine: item.scriptLine } : {}),
        });
      }
      parsedAvatarConfig.rawBackgroundMedia = verifiedBg;
    } else if (parsedAvatarConfig && talkingHeadAvatarModeRequiresBackgroundMedia(parsedAvatarConfig.mode)) {
      return NextResponse.json({ error: "Add at least one demo video or screenshot before generating.", ok: false }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Could not verify your reference uploads. No generation was started. Try again after your files are available.", ok: false }, { status: 503 });
  }

  if (model === "wan_3_0" && referenceVideoUrl && (referenceVideoDurationSeconds ?? 0) + durationSeconds > 30) {
    return NextResponse.json({ error: "For WAN 3.0, reference video plus output must fit within 30 seconds. Choose a shorter reference or output duration.", ok: false }, { status: 400 });
  }

  const missingRuntimeEnv = getMissingRuntimeEnv();

  if (missingRuntimeEnv.length > 0) {
    return NextResponse.json(
      {
        error: "Video generation is temporarily unavailable. No video was started. Try again later.",
        ok: false,
      },
      { status: 501 },
    );
  }

  const projectId = "ai-studio";
  // Direct HeyGen v3 is frozen on new Avatar 6 requests; ReAPI is frozen on
  // Seedance/WAN/Omni/Kling/FLUX; recorded OpenRouter/Runway/Higgsfield jobs
  // stay on their existing recovery adapters.
  const provider = parsedAvatarConfig
    ? (parsedAvatarConfig.cutoutStyle === "silent_reaction" || parsedAvatarConfig.useSourceAudioMotion || isMagi2CutoutRequest || isReapiDemoVideoRequest ? "reapi" : "heygen")
    : usesStartingFrame ? hookStartingFrameVideoProvider(model, body?.startingFrameMode) ?? undefined
    : isAutoWallText || model === "seedance_2_5" || model === "wan_3_0" || model === "google_omni" || model === "kling_3_0" || model === "kling_4_0" || model === "kling_motion_control" || model === "flux_3" || model === "magi_2" ? "reapi" : undefined;
  let avatarSourceFrameUrl: string | undefined;
  if (parsedAvatarConfig && talkingHeadAvatarModeRequiresSceneReference(parsedAvatarConfig.mode) && !parsedAvatarConfig.sceneSetting) {
    if (!autoTalkingHeadFrame || !talkingHeadAutoSourceModule) {
      return NextResponse.json({ ok: false, error: "Could not verify the Talking Head reference frame. No video was started." }, { status: 400 });
    }
    try {
      const ensured = await talkingHeadAutoSourceModule.ensureTalkingHeadAutoSourceFrameUrl(autoTalkingHeadFrame);
      if (!isTrustedStorageUrl(ensured)) {
        return NextResponse.json({ ok: false, error: "Could not verify the Talking Head reference snapshot URL. No video was started." }, { status: 503 });
      }
      avatarSourceFrameUrl = ensured;
    } catch {
      return NextResponse.json({ ok: false, error: "Could not prepare the Talking Head reference scene frame. No video was started." }, { status: 503 });
    }
  }
  let referenceScenePrompt: string | undefined;
  let referenceCutoutGestureCue: string | undefined;
  let referenceReactionMotionPrompt: string | undefined;
  let referencePairedAudioUrl: string | undefined;
  const targetTalkingHeadRefId =
    autoTalkingHeadFrame?.referenceId ??
    (parsedAvatarConfig && typeof body?.referenceId === "string" && /^[a-z0-9][a-z0-9_-]{1,79}$/.test(body.referenceId)
      ? body.referenceId
      : undefined);
  if ((parsedAvatarConfig || isAutoTalkingHead) && targetTalkingHeadRefId) {
    try {
      const { getUnifiedExploreReferenceById } = await import("@/lib/explore/unified-references-db");
      const dbRef = await getUnifiedExploreReferenceById(targetTalkingHeadRefId).catch(() => null);
      if (dbRef && dbRef.status === "published") {
        if (dbRef.scene_prompt?.trim()) {
          referenceScenePrompt = dbRef.scene_prompt.trim().slice(0, 1500);
        }
        if (dbRef.script_json && typeof dbRef.script_json === "object" && !Array.isArray(dbRef.script_json)) {
          const bp = parseLibraryViralBlueprint(
            (dbRef.script_json as { blueprint?: unknown }).blueprint,
          );
          if (bp?.cutoutGestureCue) {
            referenceCutoutGestureCue = bp.cutoutGestureCue;
          }
          if (bp?.reactionMotionPrompt) {
            referenceReactionMotionPrompt = bp.reactionMotionPrompt;
          }
        }
        if (dbRef.audio_url?.trim() && isTrustedStorageUrl(dbRef.audio_url.trim())) {
          referencePairedAudioUrl = dbRef.audio_url.trim();
        }
      }
      if (!referenceScenePrompt) {
        const { getStaticTalkingHeadFormat } = await import("@/lib/explore/talking-head-static-formats");
        const staticFormat = getStaticTalkingHeadFormat(targetTalkingHeadRefId);
        if (staticFormat?.scenePrompt?.trim()) {
          referenceScenePrompt = staticFormat.scenePrompt.trim().slice(0, 1500);
        }
      }
      if (!referenceScenePrompt) {
        const { getTalkingHeadReferences } = await import("@/lib/explore/talking-head-reference-catalog");
        const staticRef = getTalkingHeadReferences().find((item) => item.id === targetTalkingHeadRefId);
        if (staticRef?.generationPrompt?.trim()) {
          referenceScenePrompt = staticRef.generationPrompt.trim().slice(0, 1500);
        }
      }
    } catch {
      // Optional per-video scene direction; never block generation if metadata lookup is unavailable.
    }
  }
  const buildTalkingHeadAvatarInputForJob = (index: number): Record<string, Json | undefined> => {
    if (!parsedAvatarConfig) return {};
    const variant = parsedAvatarConfig.variants?.[index];
    const jobHook = variant ? variant.hookScript : parsedAvatarConfig.hookScript;
    const jobDemo = variant ? variant.demoScript : parsedAvatarConfig.demoScript;
    const jobOutro = variant ? variant.outroScript : parsedAvatarConfig.outroScript;
    const jobDeliveryStyle = variant?.deliveryStyle || parsedAvatarConfig.deliveryStyle;
    const effectiveCutoutGestureCue =
      parsedAvatarConfig.cutoutGestureCue || referenceCutoutGestureCue;
    const effectiveReactionMotionPrompt =
      parsedAvatarConfig.reactionMotionPrompt || referenceReactionMotionPrompt;
    const omitScriptLine = (
      seg: (typeof parsedAvatarConfig.rawBackgroundMedia)[number],
    ) => {
      const copy = { ...seg };
      delete copy.scriptLine;
      return copy;
    };
    const jobBackgroundMedia = variant
      ? variant.beatLines && variant.beatLines.length > 0
        ? parsedAvatarConfig.rawBackgroundMedia.map((seg, segIdx) => {
            const rest = omitScriptLine(seg);
            const line = variant.beatLines?.[segIdx]?.trim();
            return line ? { ...rest, scriptLine: line } : rest;
          })
        : parsedAvatarConfig.rawBackgroundMedia.map(omitScriptLine)
      : parsedAvatarConfig.rawBackgroundMedia;
    return {
      talkingHeadAvatar: {
        version: 1,
        mode: parsedAvatarConfig.mode,
        ...(parsedAvatarConfig.useSourceAudioMotion && resolvedSourceMotionVideo
          ? {
              useSourceAudioMotion: true as const,
              sourceVideoUrl: resolvedSourceMotionVideo.sourceVideoUrl,
              sourceMotionSegments: resolvedSourceMotionVideo.segments,
            }
          : {}),
        ...(parsedAvatarConfig.demoAudioMode === "original" ? { demoAudioMode: "original" as const } : {}),
        voiceId: parsedAvatarConfig.voiceId,
        voiceModelId: parsedAvatarConfig.voiceModelId,
        voiceSpeed: parsedAvatarConfig.voiceSpeed,
        hookScript: jobHook,
        ...((parsedAvatarConfig.mode === "cutout" || parsedAvatarConfig.demoAudioMode !== "original") && jobDemo ? { demoScript: jobDemo } : {}),
        ...(jobOutro ? { outroScript: jobOutro } : {}),
        cutoutLayout: parsedAvatarConfig.cutoutLayout,
        cutoutOutline: parsedAvatarConfig.cutoutOutline,
        ...(parsedAvatarConfig.cutoutStyle ? { cutoutStyle: parsedAvatarConfig.cutoutStyle } : {}),
        ...(effectiveCutoutGestureCue ? { cutoutGestureCue: effectiveCutoutGestureCue } : {}),
        ...(parsedAvatarConfig.cutoutStyle === "silent_reaction" && effectiveReactionMotionPrompt
          ? { reactionMotionPrompt: effectiveReactionMotionPrompt }
          : {}),
        ...(parsedAvatarConfig.cutoutStyle === "silent_reaction" &&
        parsedAvatarConfig.reactionDurationSeconds !== undefined
          ? { reactionDurationSeconds: parsedAvatarConfig.reactionDurationSeconds }
          : {}),
        ...(parsedAvatarConfig.cutoutEndsAtSplit !== undefined
          ? { cutoutEndsAtSplit: parsedAvatarConfig.cutoutEndsAtSplit }
          : {}),
        ...(parsedAvatarConfig.textOverlayBeats?.length
          ? { textOverlayBeats: parsedAvatarConfig.textOverlayBeats }
          : {}),
        ...(parsedAvatarConfig.usePairedAudio !== undefined
          ? { usePairedAudio: parsedAvatarConfig.usePairedAudio }
          : {}),
        ...(parsedAvatarConfig.usePairedAudio && referencePairedAudioUrl
          ? { pairedAudioUrl: referencePairedAudioUrl }
          : {}),
        burnCaptions: parsedAvatarConfig.burnCaptions,
        ...(parsedAvatarConfig.burnCaptions ? { captionStyle: parsedAvatarConfig.captionStyle } : {}),
        ...(jobDeliveryStyle ? { deliveryStyle: jobDeliveryStyle } : {}),
        ...(referenceScenePrompt ? { referenceScenePrompt } : {}),
        ...(variant?.label ? { variantLabel: variant.label } : {}),
        ...(variant?.angle ? { variantAngle: variant.angle } : {}),
        ...(parsedAvatarConfig.mode === "cutout"
          ? { maxTotalSeconds: TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS }
          : {}),
        ...(autoTalkingHeadFrame
          ? {
              referenceId: autoTalkingHeadFrame.referenceId,
              sourceSha256: autoTalkingHeadFrame.sourceSha256,
              frameSha256: autoTalkingHeadFrame.frameSha256,
            }
          : targetTalkingHeadRefId
            ? { referenceId: targetTalkingHeadRefId }
            : {}),
        ...(avatarSourceFrameUrl ? { sourceFrameUrl: avatarSourceFrameUrl } : {}),
        ...(parsedAvatarConfig.sceneSetting ? { sceneSetting: parsedAvatarConfig.sceneSetting } : {}),
        backgroundMedia: jobBackgroundMedia,
      } as unknown as Json,
    };
  };
  const buildHookIdeaForJob = (index: number): string => {
    if (parsedAvatarConfig?.variants?.[index]) {
      const variant = parsedAvatarConfig.variants[index]!;
      const tag = variant.label ? `V${index + 1} · ${variant.label}` : `V${index + 1}`;
      const effectiveDelivery = variant.deliveryStyle || parsedAvatarConfig.deliveryStyle;
      return [
        `${isMagi2CutoutRequest ? "Talking Head MAGI-2" : "Talking Head Avatar 6"} (${parsedAvatarConfig.mode}, ${tag})`,
        effectiveDelivery ? `Delivery: ${effectiveDelivery}` : "",
        variant.hookScript,
      ]
        .filter(Boolean)
        .join(". ")
        .slice(0, 1_900);
    }
    return body?.exploreFormat === "wall_text" && !isAutoWallText
      ? `${generationPrompt}\n${WALL_TEXT_VIDEO_BACKGROUND_INSTRUCTIONS}`
      : generationPrompt;
  };
  let talkingHeadAutoSceneInput: Record<string, Json | undefined> = {};
  if (isAutoTalkingHead && autoTalkingHeadFrame && talkingHeadAutoSourceModule) {
    try {
      const sourceFrameUrl = await talkingHeadAutoSourceModule.ensureTalkingHeadAutoSourceFrameUrl(autoTalkingHeadFrame);
      if (!isTrustedStorageUrl(sourceFrameUrl)) {
        return NextResponse.json({ ok: false, error: "Could not verify the Talking Head reference snapshot URL. No video was started." }, { status: 503 });
      }
      let talkingHeadBusinessContext: TalkingHeadBusinessTone | undefined;
      try {
        const { getBusinessProfileForUser } = await import("@/lib/business-profiles/db");
        const profile = await getBusinessProfileForUser(user.uid);
        if (profile?.context) {
          const compact: TalkingHeadBusinessTone = {
            ...(typeof profile.context.businessName === "string" && profile.context.businessName.trim()
              ? { businessName: profile.context.businessName.trim().slice(0, 120) }
              : {}),
            ...(typeof profile.context.productSummary === "string" && profile.context.productSummary.trim()
              ? { productSummary: profile.context.productSummary.trim().slice(0, 300) }
              : {}),
            ...(Array.isArray(profile.context.targetAudience) && profile.context.targetAudience.some((s) => typeof s === "string" && s.trim())
              ? { primaryAudience: profile.context.targetAudience.filter((s): s is string => typeof s === "string" && s.trim().length > 0).map((s) => s.trim()).join(", ").slice(0, 160) }
              : {}),
            ...(typeof profile.context.brandTone === "string" && profile.context.brandTone.trim()
              ? { brandTone: profile.context.brandTone.trim().slice(0, 120) }
              : {}),
          };
          if (Object.keys(compact).length > 0) talkingHeadBusinessContext = compact;
        }
      } catch {
        // Optional brand tone snapshot; never block video generation if profile storage is absent.
      }
      talkingHeadAutoSceneInput = {
        talkingHeadAutoScene: {
          version: 1,
          referenceId: autoTalkingHeadFrame.referenceId,
          sourceSha256: autoTalkingHeadFrame.sourceSha256,
          frameSha256: autoTalkingHeadFrame.frameSha256,
          sourceFrameUrl,
          script: (body!.talkingHeadScript as string).trim(),
          ...(talkingHeadDeliveryStyle ? { deliveryStyle: talkingHeadDeliveryStyle } : {}),
          ...(referenceScenePrompt ? { referenceScenePrompt } : {}),
          ...(talkingHeadBusinessContext ? { businessContext: talkingHeadBusinessContext } : {}),
        } as unknown as Json,
      };
    } catch {
      return NextResponse.json({ ok: false, error: "Could not prepare the Talking Head reference scene frame. No video was started." }, { status: 503 });
    }
  }
  let wallTextAutoSceneInput: Record<string, Json | undefined> = {};
  if (isAutoWallText && autoWallTextFrame && wallTextAutoSourceModule) {
    try {
      const sourceFrameUrl = await wallTextAutoSourceModule.ensureWallTextAutoSourceFrameUrl(autoWallTextFrame);
      if (!isTrustedStorageUrl(sourceFrameUrl)) {
        return NextResponse.json({ ok: false, error: "Could not verify the Text on screen reference snapshot URL. No video was started." }, { status: 503 });
      }
      wallTextAutoSceneInput = {
        wallTextAutoScene: {
          version: 1,
          referenceId: autoWallTextFrame.referenceId,
          sourceSha256: autoWallTextFrame.sourceSha256,
          frameSha256: autoWallTextFrame.frameSha256,
          sourceFrameUrl,
        } as unknown as Json,
      };
    } catch {
      return NextResponse.json({ ok: false, error: "Could not prepare the Text on screen reference scene frame. No video was started." }, { status: 503 });
    }
  }
  const providerReferenceImages = frameVoiceReference && startingFrame ? [startingFrame.imageUrl, ...referenceImageUrls] : referenceImageUrls;
  const startingFrameInput = frameVoiceReference && startingFrame ? {
    startingImageReference: { version: 1, mode: "image_voice_reference", assetId: startingFrame.assetId, imageJobId: startingFrame.imageJobId,
      referenceId: startingFrame.referenceId, sourceSha256: startingFrame.sourceSha256, sourceFrameIndex: startingFrame.startingFrameIndex,
      receipt: startingFrame.receipt as unknown as Json },
  } : startingFrame ? {
    ...(hookSourceTimeline ? { hookSourceTimeline: hookSourceTimeline as unknown as Json } : {}),
    startingFrameAssetId: startingFrame.assetId,
    startingFrameJobId: startingFrame.imageJobId,
    startingFrameImageUrl: startingFrame.imageUrl,
    startingFrameReceipt: startingFrame.receipt as unknown as Json,
  } : uploadedFrame ? {
    startingFrameSource: "upload",
    startingFrameAssetId: uploadedFrame.assetId,
    startingFrameImageUrl: uploadedFrame.imageUrl,
  } : {};
  const baseIdempotencyKey = cleanIdempotencyKey(
    request.headers.get("Idempotency-Key") ?? body?.idempotencyKey,
  );
  let automaticHookText;
  try {
    automaticHookText = body?.automaticHookText === undefined || body.automaticHookText === false ? null : await (await import("@/lib/explore/automatic-hook-text-plan")).prepareAutomaticHookText({ enabled: body?.automaticHookText, format: body?.exploreFormat,
      referenceId: startingFrame?.referenceId ?? autoWallTextFrame?.referenceId ?? body?.referenceId, owner: user, requestKey: baseIdempotencyKey,
      firstJobKey: options ? `explore:${baseIdempotencyKey}:1` : getChildIdempotencyKey(baseIdempotencyKey, 0, quantity) });
    if (automaticHookText?.source.format === "wall_text" && aspectRatio !== "9:16") throw new Error("Use 9:16 for this Wall text layout, or turn off automatic text.");
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Could not prepare automatic text. No video was started." }, { status: 409 });
  }
  if (options) {
    return options.startBatch({
      amountPerVideo: getGenerationCreditCost("video", durationSeconds, model),
      requestKey: baseIdempotencyKey,
      userId: user.uid,
      inputs: Array.from({ length: quantity }, (_, index) => ({
        ...(automaticHookText ? { automaticHookText: automaticHookText as unknown as Json } : {}),
        aspectRatio, avatarImageUrl, referenceImageUrls: providerReferenceImages, referenceAudioUrls,
        ...(ownedImageReferences ? { ownedImageReferences: ownedImageReferences as unknown as Json } : {}),
        ...(typeof body?.talkingHeadScript === "string" ? { talkingHeadScript: body.talkingHeadScript, talkingHeadScriptReviewed: true } : {}),
        ...(imageRoles ? { personReference: imageRoles } : {}),
        ...(soundWorkflow ? { generateAudio, generationIntent: inputInstructions.intent } : {}),
        ...(referenceAudioAssetIds.length ? { referenceAudioAssetIds: referenceAudioAssetIds as string[] } : {}),
        ...(referenceAudioDurationSeconds.length ? { referenceAudioDurationSeconds } : {}),
        ...(referenceVideoAssetId ? { referenceVideoAssetId } : {}),
        batchIndex: index + 1, batchSize: quantity, durationSeconds,
        hookIdea: buildHookIdeaForJob(index), model,
        ...(body?.exploreFormat === "hook" || body?.exploreFormat === "wall_text" ? { exploreFormat: body.exploreFormat } : {}),
        ...(typeof body?.workflow === "string" ? { workflow: body.workflow } : startingFrame?.workflow ? { workflow: startingFrame.workflow } : isAutoTalkingHead || isTalkingHeadAvatar || (typeof body?.referenceId === "string" && (body.referenceId.startsWith("talking-") || body.referenceId.includes("talking"))) ? { workflow: "talking_head" } : body?.exploreFormat === "wall_text" ? { workflow: "wall_text" } : body?.exploreFormat === "hook" ? { workflow: "hook" } : {}),
        ...(provider ? { provider } : {}),
        promptMode: "direct", projectId,
        referenceVideoDurationSeconds, referenceVideoUrl,
        ...(referenceVideoMode ? { referenceVideoMode } : {}),
        ...(isMotionControl && motionControlSceneTimeSeconds > 0 ? { motionControlSceneTimeSeconds } : {}),
        referenceId: startingFrame?.referenceId ?? autoWallTextFrame?.referenceId ?? (typeof body?.referenceId === "string" ? body.referenceId : null),
        referenceType: startingFrame ? startingFrame.exploreFormat : isAutoWallText ? "wall_text" : isAutoTalkingHead || isTalkingHeadAvatar ? "hook" : useGalleryVideoReference ? body!.exploreFormat as string : typeof body?.referenceType === "string" ? body.referenceType : null,
        referenceUrl: isCreatorAccountReference(startingFrame?.referenceId) ? null : useGalleryVideoReference ? referenceVideoUrl : typeof body?.referenceUrl === "string" ? body.referenceUrl : null,
        ...referenceSoundtrackInput(body),
        ...startingFrameInput,
        ...talkingHeadAutoSceneInput,
        ...buildTalkingHeadAvatarInputForJob(index),
        ...wallTextAutoSceneInput,
        resolution, userId: user.uid, videoId: crypto.randomUUID(),
      })),
    });
  }
  const queuedJobs: { jobId: string; videoId: string }[] = [];
  let queueError: unknown = null;

  for (let index = 0; index < quantity; index += 1) {
    const videoId = crypto.randomUUID();
    const idempotencyKey = getChildIdempotencyKey(
      baseIdempotencyKey,
      index,
      quantity,
    );
    let creditsReserved = false;

    try {
      const resolvedWorkflow =
        typeof body?.workflow === "string"
          ? body.workflow
          : startingFrame?.workflow
            ? startingFrame.workflow
            : isAutoTalkingHead ||
                isTalkingHeadAvatar ||
                (typeof body?.referenceId === "string" &&
                  (body.referenceId.startsWith("talking-") ||
                    body.referenceId.includes("talking")))
              ? "talking_head"
              : body?.exploreFormat === "wall_text"
                ? "wall_text"
                : body?.exploreFormat === "hook"
                  ? "hook"
                  : null;
      const eligibleFreeVideoFormat =
        (body?.exploreFormat === "hook" || body?.exploreFormat === "wall_text") &&
        resolvedWorkflow !== "talking_head" &&
        typeof body?.talkingHeadScript !== "string" &&
        quantity === 1
          ? body.exploreFormat
          : null;
      await reserveBillingCredits({
        amount: getGenerationCreditCost("video", durationSeconds, model),
        // The free video pass excludes Talking Head (paid-only workflow), so a
        // pass holder attempting it gets a workflow-specific message instead of
        // the generic credits error.
        ...(resolvedWorkflow === "talking_head" || body?.talkingHeadScript !== undefined
          ? { insufficientPlanMessage: "You are not allowed for talking head. Use another workflow." }
          : {}),
        ...(eligibleFreeVideoFormat
          ? {
              freeVideoPassContext: {
                format: eligibleFreeVideoFormat,
                generationKey: baseIdempotencyKey,
                kind: "generation" as const,
                model,
                totalUnits: 1,
                durationSeconds,
              },
            }
          : {}),
        idempotencyKey,
        jobType: VIDEO_JOB_TYPE,
        userId: user.uid,
      });
      creditsReserved = true;
      const backgroundJob = await createAndDispatchBackgroundJob({
        idempotencyKey,
        input: {
          ...(automaticHookText ? { automaticHookText: automaticHookText as unknown as Json } : {}),
          aspectRatio,
          ...(body?.exploreFormat === "hook" || body?.exploreFormat === "wall_text" || body?.exploreFormat === "slideshow" ? { exploreFormat: body.exploreFormat } : {}),
          ...(typeof body?.workflow === "string" ? { workflow: body.workflow } : startingFrame?.workflow ? { workflow: startingFrame.workflow } : isAutoTalkingHead || isTalkingHeadAvatar || (typeof body?.referenceId === "string" && (body.referenceId.startsWith("talking-") || body.referenceId.includes("talking"))) ? { workflow: "talking_head" } : body?.exploreFormat === "wall_text" ? { workflow: "wall_text" } : body?.exploreFormat === "hook" ? { workflow: "hook" } : {}),
          avatarImageUrl,
          ...(ownedImageReferences ? { ownedImageReferences: ownedImageReferences as unknown as Json } : {}),
          ...(typeof body?.talkingHeadScript === "string" ? { talkingHeadScript: body.talkingHeadScript, talkingHeadScriptReviewed: true } : {}),
          referenceImageUrls: providerReferenceImages,
          ...(imageRoles ? { personReference: imageRoles } : {}),
          ...(soundWorkflow ? { generateAudio, generationIntent: inputInstructions.intent } : {}),
          referenceAudioUrls,
          ...(referenceAudioAssetIds.length ? { referenceAudioAssetIds: referenceAudioAssetIds as string[] } : {}),
          ...(referenceAudioDurationSeconds.length ? { referenceAudioDurationSeconds } : {}),
          ...(referenceVideoAssetId ? { referenceVideoAssetId } : {}),
          batchIndex: index + 1,
          batchSize: quantity,
          durationSeconds,
          hookIdea: buildHookIdeaForJob(index),
          model,
          ...(provider ? { provider } : {}),
          promptMode: "direct",
          projectId,
          referenceVideoDurationSeconds,
          referenceVideoUrl,
          ...(referenceVideoMode ? { referenceVideoMode } : {}),
          ...(isMotionControl && motionControlSceneTimeSeconds > 0 ? { motionControlSceneTimeSeconds } : {}),
          referenceId:
            startingFrame?.referenceId ?? autoWallTextFrame?.referenceId ?? (typeof body?.referenceId === "string" ? body.referenceId : null),
          referenceType:
            startingFrame ? startingFrame.exploreFormat : isAutoWallText ? "wall_text" : isAutoTalkingHead || isTalkingHeadAvatar ? "hook" : useGalleryVideoReference ? body!.exploreFormat as string : typeof body?.referenceType === "string" ? body.referenceType : null,
          referenceUrl:
            isCreatorAccountReference(startingFrame?.referenceId) ? null : useGalleryVideoReference ? referenceVideoUrl : typeof body?.referenceUrl === "string" ? body.referenceUrl : null,
          ...referenceSoundtrackInput(body),
          ...startingFrameInput,
          ...talkingHeadAutoSceneInput,
          ...buildTalkingHeadAvatarInputForJob(index),
          ...wallTextAutoSceneInput,
          resolution,
          userId: user.uid,
          videoId,
        },
        jobType: VIDEO_JOB_TYPE,
        projectId,
        userId: user.uid,
      });

      queuedJobs.push({
        jobId: backgroundJob.id,
        videoId: getJobInputString(backgroundJob.input, "videoId") || videoId,
      });
    } catch (error) {
      queueError = error;

      if (creditsReserved) {
        await releaseBillingCredits({ idempotencyKey, userId: user.uid }).catch(
          (releaseError) =>
            console.error(
              "Could not release video generation credits:",
              releaseError,
            ),
        );
      }

      break;
    }
  }

  if (queuedJobs.length > 0) {
    const firstJob = queuedJobs[0];
    const partial = queuedJobs.length < quantity;

    return NextResponse.json(
      {
        jobId: firstJob.jobId,
        jobs: queuedJobs,
        message: partial
          ? `${queuedJobs.length} of ${quantity} video generations started.`
          : `${quantity} video generation${quantity === 1 ? "" : "s"} started.`,
        ok: true,
        partial,
        videoId: firstJob.videoId,
      },
      { status: 202 },
    );
  }

  {
    const error = queueError;

    if (error instanceof BillingAccessError) {
      return NextResponse.json(
        { error: error.message, ok: false },
        { status: error.status },
      );
    }

    console.error("Failed to start video generation:", error);

    return NextResponse.json(
      {
        error: "Could not queue video generation.",
        ok: false,
      },
      { status: 502 },
    );
  }
}

function getChildIdempotencyKey(baseKey: string, index: number, quantity: number) {
  return quantity === 1
    ? baseKey
    : `${baseKey.slice(0, 190)}:${index + 1}`;
}

function cleanIdempotencyKey(value: unknown) {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, 200)
    : crypto.randomUUID();
}

function cleanReferenceVideoDuration(value: unknown) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= 30
    ? value
    : null;
}

function getJobInputString(value: unknown, key: string) {
  return value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    key in value &&
    typeof value[key as keyof typeof value] === "string"
    ? String(value[key as keyof typeof value])
    : "";
}

export async function handleAIStudioVideoStatus(request: Request) {
  let user;

  try {
    user = await requireAIStudioProUser(request);
  } catch (error) {
    const status =
      error instanceof FirebaseAuthRequestError ? error.status : 500;

    return NextResponse.json(
      {
        error:
          error instanceof FirebaseAuthRequestError
            ? error.message
            : "Could not verify your session.",
        ok: false,
      },
      { status },
    );
  }

  const jobId = new URL(request.url).searchParams.get("jobId")?.trim() ?? "";

  if (!UUID_PATTERN.test(jobId)) {
    return NextResponse.json(
      {
        error: "Missing or invalid job id.",
        ok: false,
      },
      { status: 400 },
    );
  }

  try {
    const job = await getBackgroundJobById(jobId);

    if (!job || job.userId !== user.uid) {
      return NextResponse.json(
        {
          error: "Video generation job was not found.",
          ok: false,
        },
        { status: 404 },
      );
    }

    if (job.jobType !== VIDEO_JOB_TYPE) {
      return NextResponse.json(
        {
          error: "The requested job is not a video generation job.",
          ok: false,
        },
        { status: 400 },
      );
    }

    if (job.status === "completed") {
      await deliverBillingUsageForJob(job.id).catch((error) =>
        console.error("Could not deliver video usage to Dodo:", error),
      );
    }

    return NextResponse.json({
      job: {
        error: getPublicBackgroundJob(job).error?.message ?? null,
        id: job.id,
        isTerminal: TERMINAL_STATUSES.has(job.status),
        output: getSafeOutput(job.output),
        status: job.status,
      },
      ok: true,
    });
  } catch (error) {
    console.error("Failed to retrieve video generation status:", error);

    return NextResponse.json(
      {
        error: "Could not retrieve video generation status.",
        ok: false,
      },
      { status: 500 },
    );
  }
}
