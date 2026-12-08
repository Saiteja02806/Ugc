import { getAIStudioVideoModelLabel, type AIStudioVideoModel } from "./generation-settings";

export type VideoReferencePolicyOptions = { allowOmniVideo?: boolean; hasTimedReferences?: boolean };

/** Limits of the connected generation routes, shared by pickers and submission. */
export function getVideoReferencePolicy(model: AIStudioVideoModel, options: VideoReferencePolicyOptions = {}) {
  const timed = model === "seedance_2_5" || model === "wan_3_0";
  const magi2 = model === "magi_2";
  const omniVideo = model === "google_omni" && options.allowOmniVideo === true;
  const motionControl = model === "kling_motion_control";
  const avatarSix = model === "heygen_avatar_6";
  // FLUX 3 image_urls are ordered keyframes, not identity references. The app's
  // separate approved starting frame is the only image sent to FLUX 3.
  const keyframeOnly = model === "flux_3";
  // Image capacity is independent of the one video / one audio supported by
  // this application. A source clip must not consume a face-photo slot.
  // ReAPI Omni Flash accepts no image, one image, or three images.
  const maxImages = keyframeOnly ? 0 : (motionControl || avatarSix || magi2) ? 5 : model === "seedance_2_5" ? 30 : (model === "kling_3_0" || model === "kling_4_0") ? 2 : model === "google_omni" ? 3 : 10;
  return {
    allowedKinds: (keyframeOnly ? [] : ["image", ...(timed || omniVideo || motionControl ? ["video"] : []), ...(timed || magi2 ? ["audio"] : [])]) as ("image" | "video" | "audio")[],
    maxImages,
    maxFiles: maxImages + (timed ? 2 : omniVideo || motionControl || magi2 ? 1 : 0),
    maxImageBytes: (model === "wan_3_0" && options.hasTimedReferences ? 16 : 20) * 1024 ** 2,
    maxVideoDuration: keyframeOnly ? 0 : model === "wan_3_0" ? 15 : omniVideo ? 10 : 30,
    maxAudioDuration: keyframeOnly ? 0 : model === "wan_3_0" ? 15 : 30,
    // Product policy: require more voice context than Seedance's 2s provider minimum.
    minAudioDuration: model === "seedance_2_5" ? 5 : magi2 ? 2 : model === "wan_3_0" ? 1 : 0,
    maxVideoBytes: keyframeOnly ? 0 : (model === "wan_3_0" || omniVideo ? 32 : model === "seedance_2_5" ? 200 : 250) * 1024 ** 2,
    maxAudioBytes: keyframeOnly ? 0 : (timed || magi2 ? 15 : 25) * 1024 ** 2,
  };
}

export function getVideoReferenceTypeError(model: AIStudioVideoModel, hasVideo: boolean, hasAudio: boolean, options: VideoReferencePolicyOptions = {}) {
  const policy = getVideoReferencePolicy(model, options);
  if (model === "flux_3" && (hasVideo || hasAudio)) return "FLUX 3 animates one approved starting frame or a text prompt and does not accept extra image, video, or audio references.";
  if (model === "kling_motion_control" && hasAudio) return "Kling Motion Control recreates a source video using influencer photos and does not accept audio references.";
  if ((hasAudio && !policy.allowedKinds.includes("audio")) || (hasVideo && !policy.allowedKinds.includes("video"))) {
    return "Choose Seedance 2.5 or WAN 3.0 to use audio or video references, or remove the unsupported reference.";
  }
  return null;
}

export function getVideoTimedReferenceError(model: AIStudioVideoModel, kind: "video" | "audio", duration: number | null | undefined, size?: number, options: VideoReferencePolicyOptions = {}) {
  const typeError = getVideoReferenceTypeError(model, kind === "video", kind === "audio", options);
  if (typeError) return typeError;
  const policy = getVideoReferencePolicy(model, options);
  const maxDuration = kind === "video" ? policy.maxVideoDuration : policy.maxAudioDuration;
  const minDuration = kind === "audio" ? policy.minAudioDuration : model === "kling_motion_control" ? 0.5 : model === "seedance_2_5" ? 2 : model === "wan_3_0" ? 1 : 0;
  const maxBytes = kind === "video" ? policy.maxVideoBytes : policy.maxAudioBytes;
  if (!Number.isFinite(duration) || !duration || duration <= 0 || duration > maxDuration) {
    return `Choose a reference ${kind} up to ${maxDuration} seconds for ${getAIStudioVideoModelLabel(model)}.`;
  }
  if (duration < minDuration) return `Choose a reference ${kind} of at least ${minDuration} seconds for ${getAIStudioVideoModelLabel(model)}.`;
  if (size !== undefined && (!Number.isFinite(size) || size <= 0 || size > maxBytes)) {
    return `Choose a reference ${kind} up to ${maxBytes / 1024 ** 2} MB for ${getAIStudioVideoModelLabel(model)}.`;
  }
  return null;
}
