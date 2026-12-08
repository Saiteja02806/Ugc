import { AI_STUDIO_KLING_PROMPT_MAX_LENGTH, AI_STUDIO_VIDEO_PROMPT_MAX_LENGTH, getAIStudioPromptLengthError, getAIStudioVideoPromptMaxLength, normalizeAIStudioPrompt } from "../ai-studio/prompt-policy";
import { getAIStudioVideoDurations } from "../ai-studio/generation-settings";
import { normalizeWorkflowGenerationSettings, type WorkflowGenerationSettings } from "./workflow-generation-settings";
import { getVideoReferencePolicy, getVideoReferenceTypeError, getVideoTimedReferenceError } from "../ai-studio/video-reference-policy";
import { resolveMediaFileContentType } from "../media/iso-bmff-video-metadata";
import { uploadedStartingFrameRatio, type StartingFrameSelection } from "./uploaded-starting-frame";
import { isHookStartingFrameVideoModel, hookStartingFrameVideoDurations, hookStartingFrameVideoProvider } from "../../worker/src/lib/hook-starting-frame-video";
import { startingFrameFaceReferenceError, startingFrameForwardsPhotos } from "./starting-frame-animation-input";
import { ReadDeadlineError, withReadDeadline } from "../http/read-deadline";
import { talkingHeadScriptInputError } from "./talking-head-script-input";
import { buildTalkingHeadAnimationPrompt } from "./talking-head-animation-prompt";
import {
  buildTalkingHeadAutoPrompt,
  computeTalkingHeadBackgroundDemoSeconds,
  computeTalkingHeadBatchBilledSecondsPerVideo,
  DEFAULT_AVATAR_CAPTION_STYLE,
  DEFAULT_ELEVENLABS_AVATAR_MODEL_ID,
  estimateTalkingHeadAvatarDurations,
  getTalkingHeadAutoDurations,
  getTalkingHeadAutoScriptError,
  getTalkingHeadAvatarValidationError,
  isSilentReactionCutoutModel,
  isTalkingHeadAutoModel,
  isTalkingHeadDemoPlaybackSpeed,
  isTalkingHeadDemoVideoModel,
  normalizeTalkingHeadDeliveryStyle,
  supportsTalkingHeadVoiceReference,
  TALKING_HEAD_AUTO_AUDIO_MIME_TYPES,
  TALKING_HEAD_AUTO_MAX_PHOTOS,
  talkingHeadAvatarModeRequiresSceneReference,
  talkingHeadModeSupportsDemoAudioToggle,
  talkingHeadModeSupportsDemoVideoModel,
  talkingHeadModeSupportsOriginalDemoAudio,
  type AvatarCaptionStyle,
  type CutoutAvatarLayout,
  type CutoutStyle,
  type CutoutTextOverlayBeat,
  type SilentReactionCutoutModel,
  type TalkingHeadAutoModel,
  type TalkingHeadAvatarMode,
  type TalkingHeadDemoAudioMode,
  type TalkingHeadDemoPlaybackSpeed,
  type TalkingHeadSceneSetting,
  type TalkingHeadScriptVariant,
} from "./talking-head-auto-scene";

export const WORKFLOW_GENERATION_REQUEST_TIMEOUT_MS = 30_000;

export type WorkflowKind = "hook" | "phone";
export type WorkflowImageSource = { name: string; url: string; file?: File; assetId?: string };
export type WorkflowTimedSource = { url: string; name?: string; duration?: number | null; file?: File };
export type TalkingHeadAutoReferenceSelection = {
  referenceId: string;
  sourceSha256?: string;
  aspectRatio: "9:16" | "16:9";
  generateAudio: boolean;
  posterUrl?: string;
  deliveryStyle?: string;
};
export type TalkingHeadAvatarBackgroundSource = {
  id: string;
  name: string;
  url: string;
  kind: "image" | "video";
  assetId?: string;
  file?: File;
  durationSeconds?: number | null;
  trimStartSec?: number | null;
  trimEndSec?: number | null;
  playbackSpeed?: TalkingHeadDemoPlaybackSpeed | null;
  scriptLine?: string;
};
export type TalkingHeadAvatarDraft = {
  mode: TalkingHeadAvatarMode;
  useSourceAudioMotion?: boolean;
  sourceMotionBilledSeconds?: number;
  voiceId: string;
  voiceModelId?: string;
  voiceSpeed?: number;
  hookScript: string;
  demoScript?: string;
  outroScript?: string;
  demoAudioMode?: TalkingHeadDemoAudioMode;
  variants?: TalkingHeadScriptVariant[];
  sceneSetting?: TalkingHeadSceneSetting;
  cutoutLayout: CutoutAvatarLayout;
  cutoutOutline?: boolean;
  cutoutStyle?: CutoutStyle;
  cutoutGestureCue?: string;
  reactionMotionPrompt?: string;
  reactionDurationSeconds?: number;
  cutoutEndsAtSplit?: boolean;
  reactionModel?: SilentReactionCutoutModel;
  textOverlayBeats?: CutoutTextOverlayBeat[];
  usePairedAudio?: boolean;
  maxTotalSeconds?: number;
  burnCaptions: boolean;
  captionStyle?: AvatarCaptionStyle;
  deliveryStyle?: string;
  referenceId?: string | null;
  sourceSha256?: string;
  aspectRatio: "9:16" | "16:9";
  backgroundMedia: TalkingHeadAvatarBackgroundSource[];
};
export type WorkflowGenerationDraft = {
  kind: WorkflowKind;
  workflow?: "talking_head" | "hook" | "phone" | "wall_text";
  instructions: string;
  talkingHeadScript?: string;
  talkingHeadScriptReviewed?: boolean;
  talkingHeadAutoReference?: TalkingHeadAutoReferenceSelection | null;
  talkingHeadAvatar?: TalkingHeadAvatarDraft | null;
  /** Editable reference directions shown beside the user's own instructions. */
  referenceInstructions?: string;
  settings: WorkflowGenerationSettings;
  creator: WorkflowImageSource | null;
  referenceImages?: WorkflowImageSource[];
  appScreen?: (WorkflowImageSource & { kind: "image" | "video"; duration?: number | null }) | null;
  videoReference: WorkflowTimedSource | null;
  audioReference: WorkflowTimedSource | null;
  referencesPending?: boolean;
  referencesError?: string | null;
  startingFrame?: StartingFrameSelection | null;
  startingFramePhotos?: WorkflowImageSource[];
  startingFrameMode?: "first_frame_with_identity";
};
export type WorkflowGenerationBatch = {
  jobs: { jobId: string; videoId: string }[];
  partial: boolean;
  message: string;
};

const JOB_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));

function isSilentReactionCutoutAvatar(avatar: TalkingHeadAvatarDraft | null | undefined): boolean {
  return Boolean(avatar && avatar.mode === "cutout" && avatar.cutoutStyle === "silent_reaction");
}

function isSourceAudioMotionAvatar(avatar: TalkingHeadAvatarDraft | null | undefined): boolean {
  return Boolean(avatar && avatar.useSourceAudioMotion === true && avatar.mode !== "cutout");
}

function resolveSilentReactionCutoutModel(avatar: TalkingHeadAvatarDraft): SilentReactionCutoutModel {
  return isSilentReactionCutoutModel(avatar.reactionModel) ? avatar.reactionModel : "wan_3_0";
}

function resolveSilentReactionCutoutDuration(avatar: TalkingHeadAvatarDraft): number {
  const model = resolveSilentReactionCutoutModel(avatar);
  const minDur = Number(getAIStudioVideoDurations(model)[0] ?? 2);
  const raw =
    typeof avatar.reactionDurationSeconds === "number" && Number.isFinite(avatar.reactionDurationSeconds)
      ? avatar.reactionDurationSeconds
      : 3;
  return Math.max(minDur, Math.min(6, Math.ceil(raw)));
}

function isMagi2CutoutAvatar(
  model: WorkflowGenerationSettings["model"] | undefined,
  avatar: Pick<TalkingHeadAvatarDraft, "mode" | "cutoutStyle"> | null | undefined,
): boolean {
  return Boolean(
    avatar &&
      avatar.mode === "cutout" &&
      avatar.cutoutStyle !== "silent_reaction" &&
      model === "magi_2",
  );
}

function isReapiDemoVideoAvatar(
  model: WorkflowGenerationSettings["model"] | undefined,
  avatar: Pick<TalkingHeadAvatarDraft, "mode" | "demoAudioMode"> | null | undefined,
): boolean {
  return Boolean(
    avatar &&
      isTalkingHeadDemoVideoModel(model) &&
      talkingHeadModeSupportsDemoVideoModel(avatar.mode, avatar.demoAudioMode),
  );
}

export function getWorkflowGenerationBilledDuration(draft: Pick<WorkflowGenerationDraft, "settings" | "talkingHeadAvatar">): number {
  if (draft.talkingHeadAvatar) {
    const avatar = draft.talkingHeadAvatar;
    if (isSilentReactionCutoutAvatar(avatar)) {
      return resolveSilentReactionCutoutDuration(avatar);
    }
    if (isSourceAudioMotionAvatar(avatar)) {
      if (
        typeof avatar.sourceMotionBilledSeconds === "number" &&
        Number.isInteger(avatar.sourceMotionBilledSeconds) &&
        avatar.sourceMotionBilledSeconds >= 3 &&
        avatar.sourceMotionBilledSeconds <= 30
      ) {
        return avatar.sourceMotionBilledSeconds;
      }
      return Math.max(3, Math.min(30, Math.round(draft.settings.duration)));
    }
    const isMagi2Cutout = isMagi2CutoutAvatar(draft.settings.model, avatar);
    const isReapiDemoVideo = isReapiDemoVideoAvatar(draft.settings.model, avatar);
    if (draft.settings.model === "heygen_avatar_6" || isMagi2Cutout || isReapiDemoVideo) {
      const keepOriginalDemoAudio =
        talkingHeadModeSupportsOriginalDemoAudio(avatar.mode) &&
        avatar.demoAudioMode === "original";
      const demoMediaSeconds = keepOriginalDemoAudio
        ? computeTalkingHeadBackgroundDemoSeconds(avatar.backgroundMedia)
        : undefined;
      const estimateModel =
        isReapiDemoVideo || isMagi2Cutout
          ? (draft.settings.model as TalkingHeadAutoModel)
          : undefined;
      if (avatar.variants && avatar.variants.length > 1 && avatar.variants.length === draft.settings.quantity) {
        return computeTalkingHeadBatchBilledSecondsPerVideo(
          avatar.variants.map(
            (variant) =>
              estimateTalkingHeadAvatarDurations({
                mode: avatar.mode,
                hookScript: variant.hookScript,
                demoScript: keepOriginalDemoAudio ? "" : variant.demoScript,
                outroScript: variant.outroScript,
                speed: avatar.voiceSpeed,
                ...(keepOriginalDemoAudio ? { demoAudioMode: "original" as const, demoMediaSeconds } : {}),
                ...(estimateModel ? { model: estimateModel } : {}),
              }).billedAvatarSeconds,
          ),
        );
      }
      return estimateTalkingHeadAvatarDurations({
        mode: avatar.mode,
        hookScript: avatar.hookScript,
        demoScript: keepOriginalDemoAudio ? "" : avatar.demoScript,
        outroScript: avatar.outroScript,
        speed: avatar.voiceSpeed,
        ...(keepOriginalDemoAudio ? { demoAudioMode: "original" as const, demoMediaSeconds } : {}),
        ...(estimateModel ? { model: estimateModel } : {}),
      }).billedAvatarSeconds;
    }
  }
  return draft.settings.duration;
}

export function workflowGenerationPrompt(draft: Pick<WorkflowGenerationDraft, "instructions" | "referenceInstructions" | "talkingHeadScript" | "talkingHeadAutoReference" | "talkingHeadAvatar" | "workflow" | "startingFrame">) {
  if (draft.talkingHeadAvatar) {
    if (isSourceAudioMotionAvatar(draft.talkingHeadAvatar)) return "";
    return normalizeAIStudioPrompt(
      isSilentReactionCutoutAvatar(draft.talkingHeadAvatar)
        ? (draft.talkingHeadAvatar.reactionMotionPrompt ?? "")
        : draft.talkingHeadAvatar.hookScript,
    );
  }
  if (draft.talkingHeadAutoReference) return normalizeAIStudioPrompt(draft.talkingHeadScript ?? draft.instructions);
  if (draft.talkingHeadScript !== undefined) return normalizeAIStudioPrompt(draft.referenceInstructions ?? "") || "Perform the approved talking-head script naturally in the approved scene. Keep the camera stable with subtle gestures.";
  const own = normalizeAIStudioPrompt(draft.instructions);
  const reference = normalizeAIStudioPrompt(draft.referenceInstructions ?? "");
  if (!own && draft.workflow === "talking_head" && draft.startingFrame) return reference;
  return reference ? `Reference instructions:\n${reference}\n\nYour instructions:\n${own}` : own;
}

function selectedWorkflowImages(draft: WorkflowGenerationDraft) {
  const selected = [...(draft.referenceImages ?? (draft.creator ? [draft.creator] : [])), ...(draft.appScreen?.kind === "image" ? [draft.appScreen] : [])];
  return [...new Map(selected.map(image => [image.url, image])).values()];
}

export function getWorkflowGenerationDraftError(draft: WorkflowGenerationDraft) {
  if (draft.referencesPending) return "Wait for your selected files to finish loading.";
  // A failed replacement may retain the prior preview. Do not submit that
  // stale reference until the user replaces or removes the rejected input.
  if (draft.referencesError) return draft.referencesError;
  if (draft.talkingHeadAvatar) {
    const avatar = draft.talkingHeadAvatar;
    const silentReaction = isSilentReactionCutoutAvatar(avatar);
    const sourceAudioMotion = isSourceAudioMotionAvatar(avatar);
    const magi2Cutout = !sourceAudioMotion && isMagi2CutoutAvatar(draft.settings.model, avatar);
    const reapiDemoVideo = !sourceAudioMotion && isReapiDemoVideoAvatar(draft.settings.model, avatar);
    if (draft.kind !== "hook" || draft.workflow !== "talking_head") return "Avatar 6 Talking Head is available in the Talking Head workflow.";
    if (sourceAudioMotion) {
      if (draft.settings.model !== "kling_motion_control") {
        return "Original sound mode uses Kling Motion Control.";
      }
      if (draft.settings.quantity !== 1) {
        return "Original sound mode generates 1 video at a time.";
      }
      if (avatar.variants && avatar.variants.length > 0) {
        return "Script versions are not used in Original sound mode.";
      }
    } else if (silentReaction) {
      if (avatar.reactionModel !== undefined && !isSilentReactionCutoutModel(avatar.reactionModel)) {
        return "Choose WAN 3.0, Kling 3.0, or Seedance 2.5 for silent reaction cutout.";
      }
      if (
        draft.settings.model !== "heygen_avatar_6" &&
        draft.settings.model !== "magi_2" &&
        !isSilentReactionCutoutModel(draft.settings.model)
      ) {
        return "Choose WAN 3.0, Kling 3.0, or Seedance 2.5 for silent reaction cutout.";
      }
    } else if (draft.settings.model !== "heygen_avatar_6" && !magi2Cutout && !reapiDemoVideo) {
      return avatar.mode === "talk_demo" || avatar.mode === "sandwich"
        ? "Talk + Demo uses HeyGen with your chosen voice."
        : "Select MAGI-2 or Avatar 6 to use this Talking Head format.";
    }
    if (draft.startingFrame || draft.videoReference || draft.appScreen) return "Remove other video or starting-frame references before generating.";
    const images = selectedWorkflowImages(draft);
    if (images.length < 1) return "Pick at least one AI influencer photo so we know who appears on camera.";
    if (images.length > TALKING_HEAD_AUTO_MAX_PHOTOS) {
      return `Use up to ${TALKING_HEAD_AUTO_MAX_PHOTOS} influencer photos. Remove an extra photo.`;
    }
    const policy = getVideoReferencePolicy(
      sourceAudioMotion
        ? "kling_motion_control"
        : silentReaction
        ? resolveSilentReactionCutoutModel(avatar)
        : magi2Cutout || reapiDemoVideo
          ? draft.settings.model
          : "heygen_avatar_6",
    );
    for (const image of images) {
      if (image.file) {
        const resolvedImageMime = resolveMediaFileContentType(image.file);
        if (!["image/png", "image/jpeg", "image/webp"].includes(resolvedImageMime) || !Number.isFinite(image.file.size) || image.file.size <= 0 || image.file.size > policy.maxImageBytes) {
          return `Use a PNG, JPEG or WebP influencer photo up to ${policy.maxImageBytes / 1024 ** 2} MB.`;
        }
      }
    }
    if ((reapiDemoVideo || magi2Cutout) && draft.audioReference) {
      if (!supportsTalkingHeadVoiceReference(draft.settings.model)) {
        return "Choose MAGI-2, Seedance 2.5, or WAN 3.0 to use a voice reference, or remove the audio reference.";
      }
      if (draft.audioReference.file && (!TALKING_HEAD_AUTO_AUDIO_MIME_TYPES.includes(draft.audioReference.file.type as (typeof TALKING_HEAD_AUTO_AUDIO_MIME_TYPES)[number]) || !Number.isFinite(draft.audioReference.file.size) || draft.audioReference.file.size <= 0 || draft.audioReference.file.size > policy.maxAudioBytes)) {
        return `Use an MP3 or WAV voice reference up to ${policy.maxAudioBytes / 1024 ** 2} MB.`;
      }
      if (typeof draft.audioReference.duration === "number") {
        const audioDurationError = getVideoTimedReferenceError(draft.settings.model, "audio", draft.audioReference.duration);
        if (audioDurationError) return audioDurationError;
      }
    }
    const keepOriginalDemoAudio =
      talkingHeadModeSupportsOriginalDemoAudio(avatar.mode) &&
      (sourceAudioMotion || avatar.demoAudioMode === "original");
    const demoMediaSeconds = keepOriginalDemoAudio
      ? computeTalkingHeadBackgroundDemoSeconds(avatar.backgroundMedia)
      : undefined;
    const validationError = getTalkingHeadAvatarValidationError({
      mode: avatar.mode,
      ...(sourceAudioMotion
        ? {
            model: "kling_motion_control" as const,
            useSourceAudioMotion: true,
            sourceMotionSeconds: avatar.sourceMotionBilledSeconds ?? draft.settings.duration,
          }
        : reapiDemoVideo || magi2Cutout
          ? { model: draft.settings.model as TalkingHeadAutoModel }
          : {}),
      voiceId: sourceAudioMotion || magi2Cutout ? "" : avatar.voiceId,
      hookScript: sourceAudioMotion ? "" : avatar.hookScript,
      demoScript: keepOriginalDemoAudio ? "" : avatar.demoScript,
      outroScript: sourceAudioMotion ? "" : avatar.outroScript,
      ...(sourceAudioMotion
        ? avatar.mode !== "full"
          ? { demoAudioMode: "original" as const }
          : {}
        : avatar.demoAudioMode
          ? { demoAudioMode: avatar.demoAudioMode }
          : {}),
      ...(demoMediaSeconds !== undefined ? { demoMediaSeconds } : {}),
      backgroundMediaCount: avatar.backgroundMedia.length,
      hasSceneReference: !talkingHeadAvatarModeRequiresSceneReference(avatar.mode) || Boolean(avatar.referenceId),
      sceneSetting: sourceAudioMotion ? undefined : avatar.sceneSetting,
      voiceSpeed: avatar.voiceSpeed,
      ...(avatar.cutoutStyle ? { cutoutStyle: avatar.cutoutStyle } : {}),
      ...(avatar.reactionDurationSeconds !== undefined ? { reactionDurationSeconds: avatar.reactionDurationSeconds } : {}),
      ...(avatar.reactionMotionPrompt !== undefined ? { reactionMotionPrompt: avatar.reactionMotionPrompt } : {}),
      ...(avatar.textOverlayBeats !== undefined ? { textOverlayBeats: avatar.textOverlayBeats } : {}),
      ...(typeof avatar.maxTotalSeconds === "number" ? { maxTotalSeconds: avatar.maxTotalSeconds } : {}),
    });
    if (validationError) return validationError;
    if (!silentReaction && !sourceAudioMotion && avatar.variants && avatar.variants.length > 0) {
      if (avatar.variants.length < 2 || avatar.variants.length > 4 || avatar.variants.length !== draft.settings.quantity) {
        return "Choose 1 video or generate all script versions together.";
      }
      for (let i = 0; i < avatar.variants.length; i += 1) {
        const variant = avatar.variants[i]!;
        const vErr = getTalkingHeadAvatarValidationError({
          mode: avatar.mode,
          ...(reapiDemoVideo || magi2Cutout ? { model: draft.settings.model as TalkingHeadAutoModel } : {}),
          voiceId: sourceAudioMotion || magi2Cutout ? "" : avatar.voiceId,
          hookScript: variant.hookScript,
          demoScript: keepOriginalDemoAudio ? "" : variant.demoScript,
          outroScript: variant.outroScript,
          ...(avatar.demoAudioMode ? { demoAudioMode: avatar.demoAudioMode } : {}),
          ...(demoMediaSeconds !== undefined ? { demoMediaSeconds } : {}),
          backgroundMediaCount: avatar.backgroundMedia.length,
          hasSceneReference: !talkingHeadAvatarModeRequiresSceneReference(avatar.mode) || Boolean(avatar.referenceId),
          sceneSetting: avatar.sceneSetting,
          voiceSpeed: avatar.voiceSpeed,
          ...(typeof avatar.maxTotalSeconds === "number" ? { maxTotalSeconds: avatar.maxTotalSeconds } : {}),
        });
        if (vErr) return `Version ${i + 1}: ${vErr}`;
      }
    }
    for (const item of avatar.backgroundMedia) {
      if (item.file) {
        const resolvedBgMime = resolveMediaFileContentType(item.file);
        if (item.kind === "image" && (!["image/png", "image/jpeg", "image/webp"].includes(resolvedBgMime) || item.file.size <= 0 || item.file.size > 20 * 1024 ** 2)) {
          return "Use PNG, JPEG, or WebP demo screenshots up to 20 MB.";
        }
        if (item.kind === "video" && (!["video/mp4", "video/quicktime", "video/webm"].includes(resolvedBgMime) || item.file.size <= 0 || item.file.size > 100 * 1024 ** 2)) {
          return "Use MP4, MOV, or WebM demo videos up to 100 MB.";
        }
      } else if (!item.assetId || !item.url.startsWith("https://")) {
        return "Choose or upload your demo media again.";
      }
      const hasTrim =
        (typeof item.trimStartSec === "number" && Number.isFinite(item.trimStartSec)) ||
        (typeof item.trimEndSec === "number" && Number.isFinite(item.trimEndSec));
      if (hasTrim) {
        if (item.kind !== "video") return "Start and end trim times apply to video clips only.";
        const start = typeof item.trimStartSec === "number" && Number.isFinite(item.trimStartSec) ? item.trimStartSec : 0;
        const end = typeof item.trimEndSec === "number" && Number.isFinite(item.trimEndSec) ? item.trimEndSec : (item.durationSeconds ?? 0);
        if (start < 0 || end <= start + 0.29 || end > 60.1) {
          return "Choose a valid clip start and end range (at least 0.3s, within 60s).";
        }
        if (typeof item.durationSeconds === "number" && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0 && end > item.durationSeconds + 0.15) {
          return "Clip end time cannot exceed the uploaded demo duration.";
        }
      }
      if (item.playbackSpeed !== undefined && item.playbackSpeed !== null) {
        if (item.kind !== "video") return "Playback speed applies to video clips only.";
        if (!isTalkingHeadDemoPlaybackSpeed(item.playbackSpeed)) {
          return "Choose a demo playback speed of 1×, 1.25×, 1.5×, or 2×.";
        }
      }
      if (typeof item.scriptLine === "string") {
        if (item.scriptLine.length > 300 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(item.scriptLine)) {
          return "Keep each matched demo line within 300 plain-text characters.";
        }
      }
    }
    try {
      normalizeTalkingHeadDeliveryStyle(avatar.deliveryStyle);
    } catch (error) {
      return error instanceof Error ? error.message : "Choose a valid delivery style.";
    }
    return null;
  }
  if (draft.talkingHeadAutoReference) {
    const autoRef = draft.talkingHeadAutoReference;
    if (draft.kind !== "hook" || draft.workflow !== "talking_head") return "Automatic Talking Head is available in the Talking Head workflow.";
    if (draft.startingFrame || draft.videoReference || draft.appScreen) return "Remove other video or starting-frame references before generating.";
    const validSettings = normalizeWorkflowGenerationSettings(draft.settings);
    if ((Object.keys(validSettings) as (keyof WorkflowGenerationSettings)[]).some((key) => validSettings[key] !== draft.settings[key])) {
      return "These generation settings are unavailable. Choose a supported model, duration and quality.";
    }
    if (!isTalkingHeadAutoModel(draft.settings.model)) {
      return "Choose Seedance 2.5, WAN 3.0, or Kling 4.0 for Talking Head.";
    }
    const autoDurations = getTalkingHeadAutoDurations(draft.settings.model);
    if (!autoDurations.includes(draft.settings.duration)) {
      return `Choose a duration from ${autoDurations[0]} to ${autoDurations.at(-1)} seconds for this model.`;
    }
    if (draft.settings.aspectRatio !== autoRef.aspectRatio) {
      return "Talking Head keeps the selected reference's shape. Choose its matching aspect ratio.";
    }
    const images = selectedWorkflowImages(draft);
    if (images.length < 1) return "Pick at least one AI influencer photo so we know who appears on camera.";
    if (images.length > TALKING_HEAD_AUTO_MAX_PHOTOS) {
      return `Use up to ${TALKING_HEAD_AUTO_MAX_PHOTOS} influencer photos. Remove an extra photo.`;
    }
    const policy = getVideoReferencePolicy(draft.settings.model, { hasTimedReferences: Boolean(draft.audioReference) });
    for (const image of images) {
      if (image.file) {
        const resolvedImageMime = resolveMediaFileContentType(image.file);
        if (!["image/png", "image/jpeg", "image/webp"].includes(resolvedImageMime) || !Number.isFinite(image.file.size) || image.file.size <= 0 || image.file.size > policy.maxImageBytes) {
          return `Use a PNG, JPEG or WebP influencer photo up to ${policy.maxImageBytes / 1024 ** 2} MB.`;
        }
      }
    }
    const scriptText = draft.talkingHeadScript ?? draft.instructions;
    const scriptError = getTalkingHeadAutoScriptError(scriptText, draft.settings.duration, autoRef.generateAudio);
    if (scriptError) return scriptError;
    if (draft.audioReference) {
      if (!supportsTalkingHeadVoiceReference(draft.settings.model)) {
        return "Choose Seedance 2.5 or WAN 3.0 to use a voice reference, or remove the audio reference.";
      }
      if (!autoRef.generateAudio) return "Turn Sound on to use your voice reference.";
      const audio = draft.audioReference;
      if (!audio.file || !audio.file.type.startsWith("audio/")) return "Choose or upload the voice reference again.";
      if (!TALKING_HEAD_AUTO_AUDIO_MIME_TYPES.includes(audio.file.type as (typeof TALKING_HEAD_AUTO_AUDIO_MIME_TYPES)[number])) {
        return "Choose an MP3 or WAV voice reference file.";
      }
      const audioError = getVideoTimedReferenceError(draft.settings.model, "audio", audio.duration, audio.file.size);
      if (audioError) return audioError;
    }
    let normalizedDeliveryStyle: string | undefined;
    try {
      normalizedDeliveryStyle = normalizeTalkingHeadDeliveryStyle(autoRef.deliveryStyle);
    } catch (error) {
      return error instanceof Error ? error.message : "Choose a valid delivery style.";
    }
    const composed = buildTalkingHeadAutoPrompt({
      referenceId: autoRef.referenceId,
      script: scriptText,
      durationSeconds: draft.settings.duration,
      generateAudio: autoRef.generateAudio,
      voiceReference: Boolean(draft.audioReference),
      identityPhotoCount: images.length,
      deliveryStyle: normalizedDeliveryStyle,
    });
    const limit = getAIStudioVideoPromptMaxLength({ model: draft.settings.model, provider: "reapi" });
    const composedError = getAIStudioPromptLengthError(composed, limit);
    if (composedError) return composedError;
    return null;
  }
  const hasFrameDirections = draft.workflow === "talking_head" && draft.startingFrame && normalizeAIStudioPrompt(draft.referenceInstructions ?? "");
  if (!normalizeAIStudioPrompt(draft.instructions) && (!hasFrameDirections || draft.talkingHeadScript !== undefined)) return "Write your instructions before generating a video.";
  if (draft.talkingHeadScript !== undefined) {
    if (draft.talkingHeadScriptReviewed !== true) return "Review the spoken words and confirm demo narration is excluded before generating.";
    if (draft.workflow !== "talking_head" || !draft.startingFrame) return "Choose an approved Talking Head starting frame for this script.";
    const scriptError = talkingHeadScriptInputError(draft.talkingHeadScript, draft.settings.duration, draft.startingFrame.generateAudio);
    if (scriptError) return scriptError;
  }
  const prompt = workflowGenerationPrompt(draft);
  const lengthError = getAIStudioPromptLengthError(prompt, draft.settings.model === "kling_3_0" ? AI_STUDIO_KLING_PROMPT_MAX_LENGTH : AI_STUDIO_VIDEO_PROMPT_MAX_LENGTH);
  if (lengthError) return lengthError;
  if (draft.settings.model === "kling_3_0" && prompt.length < 2) return "Kling 3.0 requires a prompt of at least 2 characters.";
  const validSettings = normalizeWorkflowGenerationSettings(draft.settings);
  if ((Object.keys(validSettings) as (keyof WorkflowGenerationSettings)[]).some((key) => validSettings[key] !== draft.settings[key])) {
    return "These generation settings are unavailable. Choose a supported model, duration and quality.";
  }
  if (draft.startingFrameMode) return "Direct Gemini Omni identity mode has been retired. Choose Kling 4.0, Seedance 2.5, WAN 3.0, or regular Omni Flash on ReAPI.";
  if (draft.startingFrame) {
    if (draft.kind !== "hook") return "Starting-frame Recreate is unavailable in this workflow.";
    if (!isHookStartingFrameVideoModel(draft.settings.model) || !hookStartingFrameVideoDurations(draft.settings.model).includes(draft.settings.duration)) return "Choose a supported starting-frame model and duration.";
    const { width, height } = draft.startingFrame;
    const frameRatio = !draft.startingFrame.jobId ? uploadedStartingFrameRatio(width, height)
      : Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0
      ? width * 16 === height * 9 ? "9:16" : width * 9 === height * 16 ? "16:9" : null : null;
    if (!frameRatio || draft.settings.aspectRatio !== frameRatio) return "Starting-frame animation keeps your approved image's shape. Choose a matching frame.";
    if (draft.audioReference) {
      if (!draft.startingFrame.jobId) return "Remove the voice reference to use this uploaded starting frame.";
      const typeError = getVideoReferenceTypeError(draft.settings.model, false, true);
      if (typeError) return typeError;
      if (!draft.startingFrame.generateAudio) return "Turn Sound on to use your voice reference.";
      const audio = draft.audioReference;
      if (!audio.file || !audio.file.type.startsWith("audio/")) return "Choose or upload the voice reference again.";
      const audioError = getVideoTimedReferenceError(draft.settings.model, "audio", audio.duration, audio.file.size);
      if (audioError) return audioError;
    }
    if (draft.videoReference || draft.creator || draft.referenceImages?.length || draft.appScreen) return "Remove other generation references before animating your approved starting frame.";
    const photos = draft.startingFramePhotos ?? [];
    if (photos.some(photo => !photo.assetId || !photo.url.startsWith("https://"))) return "Choose owned ready face photos before generating.";
    const faceError = startingFrameFaceReferenceError(draft.settings.model, draft.startingFrame, photos.map(photo => ({ asset: { id: photo.assetId!, url: photo.url } })), draft.startingFrameMode);
    if (faceError) return faceError;
    if (draft.workflow === "talking_head") {
      if (prompt.length > 6000) return "Describe the video within 6,000 characters.";
      const provider = hookStartingFrameVideoProvider(draft.settings.model, draft.startingFrameMode) ?? undefined;
      const limit = getAIStudioVideoPromptMaxLength({ model: draft.settings.model, provider });
      const composed = buildTalkingHeadAnimationPrompt({ directions: prompt, durationSeconds: draft.settings.duration, generateAudio: draft.startingFrame.generateAudio,
        spokenScript: draft.talkingHeadScript, voiceReference: Boolean(draft.audioReference), voiceIdentityPhotoCount: photos.length,
        identityPhotoCount: startingFrameForwardsPhotos(draft.settings.model, draft.startingFrameMode) ? photos.length : 0, removePhysicalText: Boolean(draft.startingFrame.jobId) });
      const composedError = getAIStudioPromptLengthError(composed, limit);
      if (composedError) return composedError;
    }
    return null;
  }
  // Reject before uploading or spending. Never quietly discard an attached input.
  const videos = [draft.videoReference, draft.appScreen?.kind === "video" ? draft.appScreen : null].filter(Boolean) as WorkflowTimedSource[];
  const referenceTypeError = getVideoReferenceTypeError(draft.settings.model, videos.length > 0, Boolean(draft.audioReference));
  if (referenceTypeError) return referenceTypeError;
  if (videos.length > 1) return "Use one reference video: either Choose video or an app recording, not both.";
  for (const source of [...videos, ...(draft.audioReference ? [draft.audioReference] : [])]) {
    const audio = source === draft.audioReference;
    if (!source.file) return "Choose or upload the reference file again.";
    const referenceError = getVideoTimedReferenceError(draft.settings.model, audio ? "audio" : "video", source.duration, source.file.size);
    if (referenceError) return referenceError;
    if (!source.file.type.startsWith(audio ? "audio/" : "video/")) return "Use a playable audio or video reference file.";
  }
  const images = selectedWorkflowImages(draft);
  const policy = getVideoReferencePolicy(draft.settings.model, { hasTimedReferences: videos.length > 0 || Boolean(draft.audioReference) });
  const imageLimit = policy.maxImages;
  if (images.length > imageLimit) return `This model accepts up to ${imageLimit} image references. Remove an image or choose another model.`;
  for (const image of images) {
    if (image?.file && (!["image/png", "image/jpeg", "image/webp"].includes(image.file.type) || !Number.isFinite(image.file.size) || image.file.size <= 0 || image.file.size > policy.maxImageBytes)) {
      return `Use a PNG, JPEG or WebP reference image up to ${policy.maxImageBytes / 1024 ** 2} MB with these references.`;
    }
  }
  if (draft.kind === "phone" && draft.appScreen && draft.settings.model === "kling_3_0") {
    return "Choose Omni Flash 1.1, Seedance 2.5 or WAN 3.0 to use an app screenshot. Kling uses its images as first/last frames.";
  }
  return null;
}

/** All queued outputs are kept, including partial batches. Malformed success is uncertain. */
export function parseWorkflowGenerationBatch(value: unknown, quantity: number): WorkflowGenerationBatch {
  if (!isRecord(value) || value.ok !== true || !Array.isArray(value.jobs) || value.jobs.length < 1 || value.jobs.length > quantity) {
    throw new Error("The generation response could not be confirmed. Retry the same request to recover its saved status.");
  }
  const jobs = value.jobs.map((job) => {
    if (!isRecord(job) || typeof job.jobId !== "string" || !JOB_ID.test(job.jobId) || typeof job.videoId !== "string" || !JOB_ID.test(job.videoId)) {
      throw new Error("The generation response could not be confirmed. Retry the same request to recover its saved status.");
    }
    return { jobId: job.jobId, videoId: job.videoId };
  });
  if (new Set(jobs.map((job) => job.jobId)).size !== jobs.length || new Set(jobs.map((job) => job.videoId)).size !== jobs.length || value.jobId !== jobs[0].jobId) {
    throw new Error("The generation response could not be confirmed. Retry the same request to recover its saved status.");
  }
  return {
    jobs,
    partial: value.partial === true || jobs.length < quantity,
    message: typeof value.message === "string" ? value.message : `${jobs.length} video generation${jobs.length === 1 ? "" : "s"} started.`,
  };
}

/** Owner-scoped client. No automatic submission, provider retry or embedded credentials. */
export function createWorkflowGenerationClient(dependencies: {
  getOwnerToken: () => Promise<string | null>;
  uploadImage: (image: WorkflowImageSource) => Promise<{ url: string; assetId?: string }>;
  uploadReference?: (source: WorkflowTimedSource, kind: "video" | "audio", options?: { maxDurationSeconds?: number }) => Promise<{ url: string; assetId: string; duration: number }>;
  fetch: typeof fetch;
  createIdempotencyKey: () => string;
  assertActive: () => void;
  recovery?: WorkflowGenerationRecovery;
  requestTimeoutMs?: number;
}) {
  const { fetch: sendRequest } = dependencies;
  const uploaded = new Map<string, { url: string; assetId?: string }>();
  const inFlightImages = new Map<string, Promise<{ url: string; assetId?: string }>>();
  const uploadedMedia = new Map<string, { url: string; assetId: string; duration: number }>();
  const inFlightMedia = new Map<string, Promise<{ url: string; assetId: string; duration: number }>>();
  let pending: { fingerprint: string; key: string; body?: string; attempted?: boolean } | null = null;
  let submitting = false;

  async function prepareImage(image: WorkflowImageSource) {
    // A saved record can be removed or replaced between explicit generations.
    const cached = image.assetId ? undefined : uploaded.get(image.url);
    if (cached) return cached;
    if (!image.assetId) {
      const pendingUpload = inFlightImages.get(image.url);
      if (pendingUpload) {
        const result = await pendingUpload;
        dependencies.assertActive();
        return result;
      }
    }
    dependencies.assertActive();
    const uploadPromise = (async () => {
      const result = await dependencies.uploadImage(image);
      dependencies.assertActive();
      if (!result.url.startsWith("https://")) throw new Error("The reference image was not saved as an uploaded file.");
      uploaded.set(image.url, result);
      return result;
    })();
    if (!image.assetId) {
      inFlightImages.set(image.url, uploadPromise);
    }
    try {
      return await uploadPromise;
    } finally {
      if (!image.assetId) {
        inFlightImages.delete(image.url);
      }
    }
  }

  const client = {
    async generate(draft: WorkflowGenerationDraft): Promise<WorkflowGenerationBatch> {
      if (dependencies.recovery) return dependencies.recovery.withLock(async () => {
        const recovery = dependencies.recovery!;
        if (readWorkflowGenerationRequest(recovery.storage(), recovery.ownerId, recovery.kind)) {
          throw new Error("A previous request is not confirmed. Refresh status to recover it before starting another generation.");
        }
        if (draft.kind !== recovery.kind) throw new Error("Open the correct workflow before generating.");
        return submit(draft);
      });
      return submit(draft);
    },
  };

  async function submit(draft: WorkflowGenerationDraft): Promise<WorkflowGenerationBatch> {
      if (submitting) throw new Error("This generation request is already starting.");
      const error = getWorkflowGenerationDraftError(draft);
      if (error) throw new Error(error);
      dependencies.assertActive();
      // Snapshot the click, so later edits cannot change an in-flight request.
      const settings = { ...draft.settings };
      const prompt = workflowGenerationPrompt(draft);
      const talkingHeadScript = draft.talkingHeadScript;
      const talkingHeadScriptReviewed = draft.talkingHeadScriptReviewed;
      const images = (draft.startingFrame ? draft.startingFramePhotos ?? [] : selectedWorkflowImages(draft)).map(image => ({ ...image }));
      const video = draft.videoReference ? { ...draft.videoReference } : draft.appScreen?.kind === "video" ? { ...draft.appScreen } : null;
      const audio = draft.audioReference ? { ...draft.audioReference } : null;
      const startingFrameMode = draft.startingFrameMode;
      const startingFrame = draft.startingFrame ? { ...draft.startingFrame } : null;
      const autoReference = draft.talkingHeadAutoReference ? { ...draft.talkingHeadAutoReference } : null;
      const avatarDraft = draft.talkingHeadAvatar ? {
        ...draft.talkingHeadAvatar,
        ...(draft.talkingHeadAvatar.variants ? { variants: draft.talkingHeadAvatar.variants.map((item) => ({ ...item, ...(item.beatLines ? { beatLines: [...item.beatLines] } : {}) })) } : {}),
        ...(draft.talkingHeadAvatar.textOverlayBeats ? { textOverlayBeats: draft.talkingHeadAvatar.textOverlayBeats.map((beat) => ({ ...beat })) } : {}),
        backgroundMedia: draft.talkingHeadAvatar.backgroundMedia.map((item) => ({ ...item })),
      } : null;
      const autoDeliveryStyleForFingerprint = autoReference
        ? normalizeTalkingHeadDeliveryStyle(autoReference.deliveryStyle)
        : avatarDraft
          ? normalizeTalkingHeadDeliveryStyle(avatarDraft.deliveryStyle)
          : undefined;
      const autoScript = autoReference ? (draft.talkingHeadScript ?? draft.instructions) : talkingHeadScript;
      const avatarSourceAudioMotion = isSourceAudioMotionAvatar(avatarDraft);
      const avatarOriginalDemoAudio = Boolean(
        avatarDraft &&
          talkingHeadModeSupportsOriginalDemoAudio(avatarDraft.mode) &&
          (avatarSourceAudioMotion || avatarDraft.demoAudioMode === "original"),
      );
      const avatarKeepDemoSound = Boolean(
        avatarDraft &&
          talkingHeadModeSupportsDemoAudioToggle(avatarDraft.mode) &&
          (avatarSourceAudioMotion || avatarDraft.demoAudioMode === "original"),
      );
      const fingerprint = JSON.stringify({ kind: draft.kind, ...(startingFrameMode ? { startingFrameMode } : {}), prompt, ...(autoScript !== undefined ? { talkingHeadScript: autoScript } : {}), ...(autoReference ? { talkingHeadAutoReference: { referenceId: autoReference.referenceId, sourceSha256: autoReference.sourceSha256, aspectRatio: autoReference.aspectRatio, generateAudio: autoReference.generateAudio, ...(autoDeliveryStyleForFingerprint ? { deliveryStyle: autoDeliveryStyleForFingerprint } : {}) } } : {}), ...(avatarDraft ? { talkingHeadAvatar: { mode: avatarDraft.mode, ...(avatarSourceAudioMotion ? { useSourceAudioMotion: true, sourceMotionBilledSeconds: avatarDraft.sourceMotionBilledSeconds ?? settings.duration } : {}), ...(avatarKeepDemoSound ? { demoAudioMode: "original" } : {}), voiceId: avatarSourceAudioMotion ? "" : avatarDraft.voiceId, voiceModelId: avatarDraft.voiceModelId ?? DEFAULT_ELEVENLABS_AVATAR_MODEL_ID, voiceSpeed: avatarDraft.voiceSpeed ?? 1, hookScript: avatarSourceAudioMotion ? "" : avatarDraft.hookScript, demoScript: avatarOriginalDemoAudio || avatarSourceAudioMotion ? "" : (avatarDraft.demoScript ?? ""), outroScript: avatarSourceAudioMotion ? "" : (avatarDraft.outroScript ?? ""), ...(!avatarSourceAudioMotion && avatarDraft.variants?.length ? { variants: avatarDraft.variants.map((v) => ({ label: v.label, ...(v.angle?.trim() ? { angle: v.angle.trim() } : {}), hookScript: v.hookScript, demoScript: avatarOriginalDemoAudio ? "" : (v.demoScript ?? ""), outroScript: v.outroScript ?? "", ...(v.deliveryStyle?.trim() ? { deliveryStyle: v.deliveryStyle.trim() } : {}), ...(!avatarOriginalDemoAudio && v.beatLines?.some((line) => line.trim()) ? { beatLines: v.beatLines.map((line) => line.trim()) } : {}) })) } : {}), ...(!avatarSourceAudioMotion && avatarDraft.sceneSetting ? { sceneSetting: avatarDraft.sceneSetting } : {}), cutoutLayout: avatarDraft.cutoutLayout, ...(avatarDraft.cutoutOutline !== undefined ? { cutoutOutline: avatarDraft.cutoutOutline } : {}), ...(avatarDraft.cutoutStyle ? { cutoutStyle: avatarDraft.cutoutStyle } : {}), ...(avatarDraft.cutoutGestureCue?.trim() ? { cutoutGestureCue: avatarDraft.cutoutGestureCue.trim() } : {}), ...(avatarDraft.reactionMotionPrompt?.trim() ? { reactionMotionPrompt: avatarDraft.reactionMotionPrompt.trim() } : {}), ...(avatarDraft.reactionDurationSeconds !== undefined ? { reactionDurationSeconds: avatarDraft.reactionDurationSeconds } : {}), ...(avatarDraft.cutoutEndsAtSplit !== undefined ? { cutoutEndsAtSplit: avatarDraft.cutoutEndsAtSplit } : {}), ...(avatarDraft.reactionModel ? { reactionModel: avatarDraft.reactionModel } : {}), ...(avatarDraft.textOverlayBeats?.length ? { textOverlayBeats: avatarDraft.textOverlayBeats } : {}), ...(avatarDraft.usePairedAudio !== undefined ? { usePairedAudio: avatarDraft.usePairedAudio } : {}), burnCaptions: avatarSourceAudioMotion ? false : avatarDraft.burnCaptions, ...(!avatarSourceAudioMotion && avatarDraft.burnCaptions ? { captionStyle: avatarDraft.captionStyle ?? DEFAULT_AVATAR_CAPTION_STYLE } : {}), referenceId: avatarDraft.referenceId ?? null, aspectRatio: avatarDraft.aspectRatio, ...(autoDeliveryStyleForFingerprint ? { deliveryStyle: autoDeliveryStyleForFingerprint } : {}), backgroundMedia: avatarDraft.backgroundMedia.map((item) => ({ id: item.id, kind: item.kind, url: item.url, durationSeconds: item.durationSeconds ?? null, ...(typeof item.trimStartSec === "number" ? { trimStartSec: item.trimStartSec } : {}), ...(typeof item.trimEndSec === "number" ? { trimEndSec: item.trimEndSec } : {}), ...(item.kind === "video" && isTalkingHeadDemoPlaybackSpeed(item.playbackSpeed) && item.playbackSpeed !== 1 ? { playbackSpeed: item.playbackSpeed } : {}), ...(!avatarOriginalDemoAudio && item.scriptLine?.trim() ? { scriptLine: item.scriptLine.trim() } : {}) })) } } : {}), settings, images: images.map((image) => image.url), video: video?.url, audio: avatarSourceAudioMotion ? undefined : audio?.url, startingFrame: startingFrame ? { assetId: startingFrame.assetId, jobId: startingFrame.jobId, referenceId: startingFrame.referenceId, generateAudio: startingFrame.generateAudio } : null });
      if (pending?.attempted && pending.fingerprint !== fingerprint) {
        throw new Error("The previous request has not been confirmed. Restore its original instructions, references and settings, then retry to recover its saved status before starting a different request.");
      }
      if (!pending || pending.fingerprint !== fingerprint) pending = { fingerprint, key: dependencies.createIdempotencyKey() };
      const submission = pending;
      submitting = true;
      try {
        if (!await withReadDeadline(() => dependencies.getOwnerToken(), undefined, dependencies.requestTimeoutMs ?? WORKFLOW_GENERATION_REQUEST_TIMEOUT_MS)) throw new Error("Sign in before generating a video.");
        dependencies.assertActive();
        if (!submission.body) {
          // Kling 3.0 exposes only first/last frame slots, so photos that cannot
          // travel with the approved frame are not uploaded for that request.
          const forwardsStartingFramePhotos = !startingFrame || startingFrameForwardsPhotos(settings.model, startingFrameMode);
          const references = forwardsStartingFramePhotos ? await Promise.all(images.map(prepareImage)) : [];
          const referenceImageUrls = [...new Set(references.map((image) => image.url))];
          async function prepareMedia(source: WorkflowTimedSource | null, kind: "video" | "audio") {
            if (!source) return null;
            if (!dependencies.uploadReference) throw new Error("Reference uploads are unavailable. No generation was submitted.");
            dependencies.assertActive();
            const cacheKey = `${kind}:${source.url}`;
            const result = uploadedMedia.get(cacheKey) ?? await dependencies.uploadReference(source, kind);
            dependencies.assertActive();
            if (!result.url.startsWith("https://") || !REQUEST_ID.test(result.assetId) || !Number.isFinite(result.duration) || result.duration <= 0 || result.duration > 30) throw new Error("The reference file could not be verified after uploading.");
            const uploadedReferenceError = getVideoTimedReferenceError(settings.model, kind, result.duration);
            if (uploadedReferenceError) throw new Error(uploadedReferenceError);
            uploadedMedia.set(cacheKey, result);
            return result;
          }
          const avatarSilentReaction = isSilentReactionCutoutAvatar(avatarDraft);
          const avatarMagi2Cutout = !avatarSourceAudioMotion && isMagi2CutoutAvatar(settings.model, avatarDraft);
          const avatarReapiDemoVideo = !avatarSourceAudioMotion && isReapiDemoVideoAvatar(settings.model, avatarDraft);
          const videoReference = await prepareMedia(video, "video"), audioReference = await prepareMedia(!avatarDraft || avatarReapiDemoVideo || avatarMagi2Cutout ? audio : null, "audio");
          const autoDeliveryStyle = autoReference
            ? normalizeTalkingHeadDeliveryStyle(autoReference.deliveryStyle)
            : avatarDraft
              ? normalizeTalkingHeadDeliveryStyle(avatarDraft.deliveryStyle)
              : undefined;
          let uploadedAvatarBg: Array<{
            assetId: string;
            url: string;
            kind: "image" | "video";
            durationSeconds?: number;
            trimStartSec?: number;
            trimEndSec?: number;
            playbackSpeed?: TalkingHeadDemoPlaybackSpeed;
            scriptLine?: string;
          }> = [];
          if (avatarDraft && avatarDraft.backgroundMedia.length > 0) {
            const bgMetaFields = (item: TalkingHeadAvatarBackgroundSource) => ({
              ...(item.kind === "video" && typeof item.trimStartSec === "number" && Number.isFinite(item.trimStartSec)
                ? { trimStartSec: Math.round(item.trimStartSec * 100) / 100 }
                : {}),
              ...(item.kind === "video" && typeof item.trimEndSec === "number" && Number.isFinite(item.trimEndSec)
                ? { trimEndSec: Math.round(item.trimEndSec * 100) / 100 }
                : {}),
              ...(item.kind === "video" && isTalkingHeadDemoPlaybackSpeed(item.playbackSpeed) && item.playbackSpeed !== 1
                ? { playbackSpeed: item.playbackSpeed }
                : {}),
              ...(!avatarOriginalDemoAudio && item.scriptLine?.trim() ? { scriptLine: item.scriptLine.trim() } : {}),
            });
            uploadedAvatarBg = await Promise.all(
              avatarDraft.backgroundMedia.map(async (item) => {
                if (item.assetId && item.url.startsWith("https://")) {
                  return {
                    assetId: item.assetId,
                    url: item.url,
                    kind: item.kind,
                    ...(item.durationSeconds ? { durationSeconds: item.durationSeconds } : {}),
                    ...bgMetaFields(item),
                  };
                }
                if (item.kind === "image") {
                  const uploadedImg = await prepareImage({ name: item.name, url: item.url, file: item.file, assetId: item.assetId });
                  if (!uploadedImg.assetId || !REQUEST_ID.test(uploadedImg.assetId)) {
                    throw new Error("The demo screenshot could not be saved with a verified asset ID.");
                  }
                  return {
                    assetId: uploadedImg.assetId,
                    url: uploadedImg.url,
                    kind: "image" as const,
                    ...(item.durationSeconds ? { durationSeconds: item.durationSeconds } : {}),
                    ...bgMetaFields(item),
                  };
                }
                if (!dependencies.uploadReference || !item.file) {
                  throw new Error("Choose or upload your demo video again.");
                }
                const cacheKey = `bg-video:${item.url}`;
                let result = uploadedMedia.get(cacheKey);
                if (!result) {
                  let uploadPromise = inFlightMedia.get(cacheKey);
                  if (!uploadPromise) {
                    uploadPromise = (async () => {
                      const uploadedRes = await dependencies.uploadReference!(
                        { url: item.url, name: item.name, file: item.file, duration: item.durationSeconds },
                        "video",
                        { maxDurationSeconds: 60 },
                      );
                      dependencies.assertActive();
                      if (!uploadedRes.url.startsWith("https://") || !REQUEST_ID.test(uploadedRes.assetId) || !Number.isFinite(uploadedRes.duration) || uploadedRes.duration <= 0 || uploadedRes.duration > 60) {
                        throw new Error("The demo video could not be verified after uploading (must be up to 60s).");
                      }
                      uploadedMedia.set(cacheKey, uploadedRes);
                      return uploadedRes;
                    })();
                    inFlightMedia.set(cacheKey, uploadPromise);
                  }
                  try {
                    result = await uploadPromise;
                  } finally {
                    inFlightMedia.delete(cacheKey);
                  }
                }
                dependencies.assertActive();
                return {
                  assetId: result.assetId,
                  url: result.url,
                  kind: "video" as const,
                  durationSeconds: item.durationSeconds ?? result.duration,
                  ...bgMetaFields(item),
                };
              }),
            );
          }
          const avatarResolvedModel = avatarDraft
            ? avatarSourceAudioMotion
              ? "kling_motion_control"
              : avatarSilentReaction
              ? resolveSilentReactionCutoutModel(avatarDraft)
              : avatarMagi2Cutout || avatarReapiDemoVideo
                ? settings.model
                : "heygen_avatar_6"
            : null;
          const avatarBilledSeconds = avatarDraft
            ? getWorkflowGenerationBilledDuration({ settings, talkingHeadAvatar: avatarDraft })
            : null;
          const avatarResolution = avatarSourceAudioMotion || avatarSilentReaction
            ? "720p"
            : avatarReapiDemoVideo
              ? (avatarResolvedModel === "seedance_2_5" ? (settings.resolution === "480p" ? "480p" : "720p") : settings.resolution)
              : "1080p";
          submission.body = JSON.stringify(avatarDraft && avatarBilledSeconds !== null && avatarResolvedModel ? {
            talkingHeadAvatar: {
              mode: avatarDraft.mode,
              ...(avatarSourceAudioMotion ? { useSourceAudioMotion: true as const } : {}),
              ...(avatarKeepDemoSound ? { demoAudioMode: "original" as const } : {}),
              voiceId: avatarSourceAudioMotion || avatarSilentReaction || avatarMagi2Cutout || avatarReapiDemoVideo ? "" : avatarDraft.voiceId,
              voiceModelId: avatarDraft.voiceModelId ?? DEFAULT_ELEVENLABS_AVATAR_MODEL_ID,
              voiceSpeed: avatarDraft.voiceSpeed ?? 1,
              hookScript: avatarSourceAudioMotion || avatarSilentReaction ? "" : avatarDraft.hookScript,
              ...(!avatarSourceAudioMotion && !avatarSilentReaction && !avatarOriginalDemoAudio && avatarDraft.demoScript?.trim() ? { demoScript: avatarDraft.demoScript.trim() } : {}),
              ...(!avatarSourceAudioMotion && !avatarSilentReaction && avatarDraft.outroScript?.trim() ? { outroScript: avatarDraft.outroScript.trim() } : {}),
              ...(!avatarSourceAudioMotion && !avatarSilentReaction && avatarDraft.variants?.length
                ? {
                    variants: avatarDraft.variants.map((variant) => ({
                      label: variant.label,
                      ...(variant.angle?.trim() ? { angle: variant.angle.trim() } : {}),
                      hookScript: variant.hookScript,
                      ...(!avatarOriginalDemoAudio && variant.demoScript?.trim() ? { demoScript: variant.demoScript.trim() } : {}),
                      ...(variant.outroScript?.trim() ? { outroScript: variant.outroScript.trim() } : {}),
                      ...(variant.deliveryStyle?.trim() ? { deliveryStyle: variant.deliveryStyle.trim() } : {}),
                      ...(!avatarOriginalDemoAudio && variant.beatLines?.some((line) => line.trim()) ? { beatLines: variant.beatLines.map((line) => line.trim()) } : {}),
                    })),
                  }
                : {}),
              ...(!avatarSourceAudioMotion && avatarDraft.sceneSetting && !avatarDraft.referenceId ? { sceneSetting: avatarDraft.sceneSetting } : {}),
              cutoutLayout: avatarDraft.cutoutLayout,
              ...(avatarDraft.cutoutOutline !== undefined ? { cutoutOutline: avatarDraft.cutoutOutline } : {}),
              ...(avatarDraft.cutoutStyle ? { cutoutStyle: avatarDraft.cutoutStyle } : {}),
              ...(avatarDraft.cutoutGestureCue?.trim() ? { cutoutGestureCue: avatarDraft.cutoutGestureCue.trim() } : {}),
              ...(avatarSilentReaction && avatarDraft.reactionMotionPrompt?.trim()
                ? { reactionMotionPrompt: avatarDraft.reactionMotionPrompt.trim() }
                : {}),
              ...(avatarSilentReaction && typeof avatarDraft.reactionDurationSeconds === "number"
                ? { reactionDurationSeconds: avatarDraft.reactionDurationSeconds }
                : {}),
              ...(avatarDraft.cutoutEndsAtSplit !== undefined ? { cutoutEndsAtSplit: avatarDraft.cutoutEndsAtSplit } : {}),
              ...(avatarDraft.textOverlayBeats?.length ? { textOverlayBeats: avatarDraft.textOverlayBeats } : {}),
              ...(avatarDraft.usePairedAudio !== undefined ? { usePairedAudio: avatarDraft.usePairedAudio } : {}),
              burnCaptions: avatarSourceAudioMotion || avatarReapiDemoVideo ? false : avatarDraft.burnCaptions,
              ...(!avatarSourceAudioMotion && !avatarReapiDemoVideo && avatarDraft.burnCaptions ? { captionStyle: avatarDraft.captionStyle ?? DEFAULT_AVATAR_CAPTION_STYLE } : {}),
              ...(!avatarSourceAudioMotion && autoDeliveryStyle ? { deliveryStyle: autoDeliveryStyle } : {}),
              backgroundMedia: uploadedAvatarBg,
            },
            ...(avatarDraft.referenceId ? { referenceId: avatarDraft.referenceId } : {}),
            exploreFormat: "hook",
            workflow: "talking_head",
            generateAudio: !avatarSilentReaction,
            model: avatarResolvedModel,
            durationSeconds: avatarBilledSeconds,
            quantity: avatarSourceAudioMotion ? 1 : settings.quantity,
            resolution: avatarResolution,
            aspectRatio: avatarDraft.aspectRatio,
            referenceImageUrls,
            imageReferencePurpose: "person",
            ...((avatarReapiDemoVideo || avatarMagi2Cutout) && audioReference ? { referenceAudioUrls: [audioReference.url], referenceAudioAssetIds: [audioReference.assetId] } : {}),
            idempotencyKey: submission.key,
            ...(dependencies.recovery ? { workflowKind: draft.kind } : {}),
          } : autoReference ? {
            autoTalkingHeadScene: true,
            referenceId: autoReference.referenceId,
            exploreFormat: "hook",
            workflow: "talking_head",
            talkingHeadScript: autoScript,
            talkingHeadScriptReviewed: true,
            ...(autoDeliveryStyle ? { talkingHeadDeliveryStyle: autoDeliveryStyle } : {}),
            generateAudio: autoReference.generateAudio,
            model: settings.model,
            durationSeconds: settings.duration,
            quantity: settings.quantity,
            resolution: settings.resolution,
            aspectRatio: settings.aspectRatio,
            referenceImageUrls,
            imageReferencePurpose: "person",
            ...(audioReference ? { referenceAudioUrls: [audioReference.url], referenceAudioAssetIds: [audioReference.assetId] } : {}),
            idempotencyKey: submission.key,
            ...(dependencies.recovery ? { workflowKind: draft.kind } : {}),
          } : {
            prompt,
            ...(talkingHeadScript !== undefined ? { talkingHeadScript, talkingHeadScriptReviewed } : {}),
            model: settings.model,
            durationSeconds: settings.duration,
            quantity: settings.quantity,
            resolution: settings.resolution,
            aspectRatio: settings.aspectRatio,
            ...(startingFrame ? { startingFrameAssetId: startingFrame.assetId,
              ...(startingFrame.jobId ? { startingFrameJobId: startingFrame.jobId, referenceId: startingFrame.referenceId } : {}),
              ...(audioReference ? { startingFrameMode: "image_voice_reference" } : startingFrameMode ? { startingFrameMode } : {}), exploreFormat: "hook", generateAudio: startingFrame.generateAudio,
              ...(referenceImageUrls.length && (!startingFrame || startingFrameForwardsPhotos(settings.model, startingFrameMode)) ? { referenceImageUrls, imageReferencePurpose: "person" } : {}) }
              : { avatarImageUrl: referenceImageUrls[0] ?? null, referenceImageUrls }),
            ...(videoReference ? { referenceVideoUrl: videoReference.url, referenceVideoAssetId: videoReference.assetId, referenceVideoDurationSeconds: videoReference.duration } : {}),
            ...(audioReference ? { referenceAudioUrls: [audioReference.url], referenceAudioAssetIds: [audioReference.assetId] } : {}),
            idempotencyKey: submission.key,
            ...(dependencies.recovery ? { workflowKind: draft.kind } : {}),
            workflow: draft.workflow ?? (draft.kind === "hook" ? "talking_head" : "phone"),
          });
        }
        const token = await withReadDeadline(() => dependencies.getOwnerToken(), undefined, dependencies.requestTimeoutMs ?? WORKFLOW_GENERATION_REQUEST_TIMEOUT_MS);
        if (!token) throw new Error("Sign in before generating a video.");
        dependencies.assertActive();
        if (dependencies.recovery) {
          const recovery = dependencies.recovery;
          persistWorkflowGenerationRequest(recovery.storage(), recovery.ownerId, recovery.kind, submission.key, settings.quantity);
          recovery.onChange();
        }
        submission.attempted = true;
        const { response, value } = await withReadDeadline(async signal => {
          const response = await sendRequest(dependencies.recovery ? "/api/ai-studio/videos/workflow-start" : "/api/ai-studio/videos/generate", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Idempotency-Key": submission.key },
            body: submission.body,
            signal,
          });
          signal.throwIfAborted();
          const value: unknown = await response.json().catch(() => null);
          signal.throwIfAborted();
          return { response, value };
        }, undefined, dependencies.requestTimeoutMs ?? WORKFLOW_GENERATION_REQUEST_TIMEOUT_MS);
        dependencies.assertActive();
        if (!response.ok) throw new Error(isRecord(value) && typeof value.error === "string" ? value.error : "Video generation could not start. Retry the same request to check its saved status.");
        if (dependencies.recovery) assertAtomicReceiptResponse(value, {
          requestKey: submission.key, kind: draft.kind, quantity: settings.quantity,
        }, "accepted");
        const batch = parseWorkflowGenerationBatch(value, settings.quantity);
        if (dependencies.recovery) {
          const recovery = dependencies.recovery;
          acknowledgeWorkflowGenerationRequest(recovery.storage(), recovery.ownerId, recovery.kind, submission.key, batch);
          recovery.onChange();
        }
        pending = null;
        return batch;
      } catch (error) {
        if (error instanceof ReadDeadlineError) throw new Error(submission.attempted
          ? "The generation reply took too long. Refresh status to recover the saved request before generating again."
          : "Preparing generation took too long. No generation was submitted. Try again.");
        throw error;
      } finally {
        // Keep the same key/body after a network error or an uncertain response.
        submitting = false;
      }
  }
  return client;
}

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function assertAtomicReceiptResponse(value: unknown, request: { requestKey: string; kind: WorkflowKind; quantity: number }, outcome: "accepted" | "not_started") {
  if (!isRecord(value) || value.ok !== true || value.receiptVersion !== 2 || value.requestKey !== request.requestKey ||
      value.kind !== request.kind || value.quantity !== request.quantity || value.outcome !== outcome || value.partial !== false ||
      !Array.isArray(value.jobs) || value.jobs.length !== (outcome === "accepted" ? request.quantity : 0) ||
      value.jobs.some(job => !isRecord(job) || typeof job.jobId !== "string" || !REQUEST_ID.test(job.jobId) ||
        typeof job.videoId !== "string" || !REQUEST_ID.test(job.videoId))) {
    throw new Error("The recovery response could not be verified. Refresh status before generating again.");
  }
}
export type WorkflowGenerationRequest = { version: 1 | 2; ownerId: string; kind: WorkflowKind; requestKey: string; quantity: 1 | 2 | 3 | 4 };
export type WorkflowGenerationRecovery = {
  ownerId: string;
  kind: WorkflowKind;
  storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem">;
  onChange: () => void;
  withLock: (work: () => Promise<WorkflowGenerationBatch>) => Promise<WorkflowGenerationBatch>;
};
export function workflowGenerationRequestStorageKey(ownerId: string, kind: WorkflowKind) {
  return `ugc-explore.request.v1.${encodeURIComponent(ownerId)}.${kind}`;
}

/** Only opaque identity is retained; never prompts, tokens, files or media URLs. */
export function readWorkflowGenerationRequest(storage: Pick<Storage, "getItem">, ownerId: string, kind: WorkflowKind): WorkflowGenerationRequest | null {
  const raw = storage.getItem(workflowGenerationRequestStorageKey(ownerId, kind));
  if (!raw) return null;
  try {
    if (raw.length > 1024) throw new Error("oversized");
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || ![1, 2].includes(Number(value.version)) || typeof value.version !== "number" || value.ownerId !== ownerId || value.kind !== kind ||
      typeof value.requestKey !== "string" || !REQUEST_ID.test(value.requestKey) || ![1, 2, 3, 4].includes(Number(value.quantity)) || typeof value.quantity !== "number") throw new Error("invalid");
    return { version: value.version as 1 | 2, ownerId, kind, requestKey: value.requestKey, quantity: value.quantity as 1 | 2 | 3 | 4 };
  } catch {
    throw new Error("The saved request cannot be verified. Contact support before starting another generation; do not clear browser storage to retry.");
  }
}

export function persistWorkflowGenerationRequest(storage: Pick<Storage, "getItem" | "setItem">, ownerId: string, kind: WorkflowKind, requestKey: string, quantity: number) {
  if (!REQUEST_ID.test(requestKey) || ![1, 2, 3, 4].includes(quantity)) throw new Error("The request identity is invalid.");
  if (readWorkflowGenerationRequest(storage, ownerId, kind)) throw new Error("A previous request is not confirmed. Refresh status first.");
  storage.setItem(workflowGenerationRequestStorageKey(ownerId, kind), JSON.stringify({ version: 2, ownerId, kind, requestKey, quantity }));
  const saved = readWorkflowGenerationRequest(storage, ownerId, kind);
  if (saved?.requestKey !== requestKey || saved.version !== 2 || saved.quantity !== quantity) throw new Error("Could not save request recovery. No generation was submitted.");
}

/** Save all acknowledged jobs BEFORE removing the uncertain-request marker. */
export function acknowledgeWorkflowGenerationRequest(storage: Pick<Storage, "getItem" | "setItem" | "removeItem">, ownerId: string, kind: WorkflowKind, requestKey: string, batch: WorkflowGenerationBatch) {
  const request = readWorkflowGenerationRequest(storage, ownerId, kind);
  if (!request || request.requestKey !== requestKey) throw new Error("The saved request identity changed. Refresh status before generating again.");
  if (request.version === 2 && (batch.partial || batch.jobs.length !== request.quantity)) {
    throw new Error("The complete saved request could not be confirmed. Refresh status before generating again.");
  }
  persistWorkflowGenerationJobs(storage, ownerId, kind, batch);
  const saved = readWorkflowGenerationJobs(storage, ownerId, kind);
  if (JSON.stringify(saved) !== JSON.stringify(batch.jobs.map((job) => job.jobId))) throw new Error("Your server jobs are saved, but browser recovery could not be confirmed. Refresh status before generating again.");
  storage.removeItem(workflowGenerationRequestStorageKey(ownerId, kind));
}

/** Automatic recovery is read-only. Explicit v2 resolution fences an unreceived request without generating anything. */
export async function recoverWorkflowGenerationRequest(dependencies: {
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  ownerId: string;
  kind: WorkflowKind;
  getOwnerToken: () => Promise<string | null>;
  fetch: typeof fetch;
  assertActive: () => void;
  resolveUnreceived?: boolean;
}): Promise<{ batch: WorkflowGenerationBatch | null; resolved: boolean; message?: string }> {
  const request = readWorkflowGenerationRequest(dependencies.storage, dependencies.ownerId, dependencies.kind);
  if (!request) return { batch: null, resolved: true };
  const assertCurrentRequest = () => {
    const current = readWorkflowGenerationRequest(dependencies.storage, dependencies.ownerId, dependencies.kind);
    if (!current || current.version !== request.version || current.requestKey !== request.requestKey || current.quantity !== request.quantity) {
      throw new Error("The request was already resolved or changed in another tab. Refresh status.");
    }
  };
  dependencies.assertActive();
  const token = await dependencies.getOwnerToken();
  if (!token) throw new Error("Sign in to recover your saved request.");
  dependencies.assertActive();
  const url = `/api/ai-studio/videos/recover?requestKey=${encodeURIComponent(request.requestKey)}&quantity=${request.quantity}${request.version === 2 ? `&receipt=2&kind=${request.kind}` : ""}`;
  const { fetch: sendRequest } = dependencies;
  let response = await sendRequest(url, {
    method: "GET", cache: "no-store", headers: { Authorization: `Bearer ${token}` },
  });
  let value: unknown = await response.json().catch(() => null);
  dependencies.assertActive();
  if (request.version === 2 && dependencies.resolveUnreceived && response.ok && isRecord(value) && value.ok === true &&
      value.requestKey === request.requestKey && value.resolved === false && value.canResolve === true && Array.isArray(value.jobs) && value.jobs.length === 0) {
    assertCurrentRequest();
    const currentToken = await dependencies.getOwnerToken();
    dependencies.assertActive();
    if (!currentToken) throw new Error("Sign in to resolve your saved request.");
    assertCurrentRequest();
    response = await sendRequest(url, { method: "POST", cache: "no-store", headers: { Authorization: `Bearer ${currentToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ action: "resolve" }) });
    value = await response.json().catch(() => null);
    dependencies.assertActive();
  }
  if (!response.ok || !isRecord(value) || value.ok !== true || value.requestKey !== request.requestKey || !Array.isArray(value.jobs) || typeof value.resolved !== "boolean") {
    throw new Error("Could not confirm the previous request. Refresh status; no new generation has been submitted.");
  }
  if (!value.jobs.length) {
    if (value.resolved) {
      if (request.version !== 2) throw new Error("The recovery response could not be verified.");
      assertAtomicReceiptResponse(value, request, "not_started");
      assertCurrentRequest();
      dependencies.storage.removeItem(workflowGenerationRequestStorageKey(dependencies.ownerId, dependencies.kind));
      return { batch: null, resolved: true, message: "The previous request did not start. No new generation was submitted." };
    }
    return { batch: null, resolved: false };
  }
  if (request.version === 2) {
    assertAtomicReceiptResponse(value, request, "accepted");
    if (value.resolved !== true) throw new Error("The recovery response could not be verified.");
  }
  const batch = parseWorkflowGenerationBatch({ ...value, jobId: value.jobs[0]?.jobId }, request.quantity);
  if (value.resolved && batch.jobs.length !== request.quantity) throw new Error("The recovery response could not be verified.");
  assertCurrentRequest();
  if (value.resolved) acknowledgeWorkflowGenerationRequest(dependencies.storage, dependencies.ownerId, dependencies.kind, request.requestKey, batch);
  else persistWorkflowGenerationJobs(dependencies.storage, dependencies.ownerId, dependencies.kind, batch);
  return { batch, resolved: value.resolved };
}

const STORAGE_PREFIX = "ugc-explore.generation.v1.";
export function workflowGenerationStorageKey(ownerId: string, kind: WorkflowKind) {
  return `${STORAGE_PREFIX}${encodeURIComponent(ownerId)}.${kind}`;
}

export function readWorkflowGenerationJobs(storage: Pick<Storage, "getItem">, ownerId: string, kind: WorkflowKind) {
  try {
    const raw = storage.getItem(workflowGenerationStorageKey(ownerId, kind));
    if (!raw || raw.length > 4096) return [];
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || value.version !== 1 || value.ownerId !== ownerId || value.kind !== kind || !Array.isArray(value.jobIds)) return [];
    const ids = value.jobIds;
    if (ids.length > 4 || ids.some((id) => typeof id !== "string" || !JOB_ID.test(id)) || new Set(ids).size !== ids.length) return [];
    return ids as string[];
  } catch { return []; }
}

export function persistWorkflowGenerationJobs(storage: Pick<Storage, "setItem">, ownerId: string, kind: WorkflowKind, batch: WorkflowGenerationBatch) {
  try {
    storage.setItem(workflowGenerationStorageKey(ownerId, kind), JSON.stringify({ version: 1, ownerId, kind, jobIds: batch.jobs.map((job) => job.jobId) }));
  } catch { /* Durable server jobs remain authoritative if browser storage is unavailable. */ }
}
