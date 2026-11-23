import {
  getAIStudioVideoModelLabel,
  type AIStudioVideoModel,
} from "../ai-studio/generation-settings.ts";
import { estimateTalkingHeadSpeechSeconds } from "./talking-head-script-remix.ts";

export const TALKING_HEAD_AUTO_MODELS = [
  "seedance_2_5",
  "wan_3_0",
  "kling_4_0",
] as const;

export type TalkingHeadAutoModel = (typeof TALKING_HEAD_AUTO_MODELS)[number];

export const TALKING_HEAD_AUTO_MAX_PHOTOS = 5;
export const TALKING_HEAD_AUTO_DELIVERY_STYLE_MAX_LENGTH = 240;

export const TALKING_HEAD_VOICE_MODELS = [
  "seedance_2_5",
  "wan_3_0",
] as const;

export type TalkingHeadAutoSceneProfile = {
  sceneSummary: string;
  propsLocked: string;
  cameraStyle: string;
  defaultEnergy: string;
  shortReaction?: boolean;
};

export type TalkingHeadBusinessTone = {
  businessName?: string;
  productSummary?: string;
  primaryAudience?: string;
};

/**
 * Source-verified scene, camera, and held-prop facts for the 18 Talking Head
 * cards (prevents the personalized prompt writer from inventing props, outfits,
 * or cuts absent from Image 1, and supplies a card-specific fallback if LLM
 * personalization is unavailable).
 */
export const TALKING_HEAD_AUTO_SCENE_PROFILES: Readonly<
  Record<string, TalkingHeadAutoSceneProfile>
> = {
  "talking-car-story-full": {
    sceneSummary: "Seated inside a parked car in natural daylight.",
    propsLocked: "Plain iced cup with a straw held in one hand.",
    cameraStyle: "Close parked-car handheld selfie framing with gentle natural drift.",
    defaultEnergy: "Candid, confident storytelling with relaxed cup-and-hand emphasis beats.",
  },
  "talking-warm-story": {
    sceneSummary: "Indoor room in warm lamp light.",
    propsLocked: "No held props.",
    cameraStyle: "Low, steady indoor selfie framing.",
    defaultEnergy: "Warm, earnest storytelling with open-hand and small chest-height emphasis gestures.",
  },
  "talking-room-explainer-full": {
    sceneSummary: "Bright indoor room setting.",
    propsLocked: "No held props.",
    cameraStyle: "Slightly low handheld indoor selfie angle with subtle natural drift and slight lean-in near the end.",
    defaultEnergy: "Direct, helpful creator explainer energy with casual counting or pointing hand beats.",
  },
  "talking-car-explainer": {
    sceneSummary: "Seated inside a parked car with the steering wheel visible at lower left.",
    propsLocked: "No held props.",
    cameraStyle: "Nearly fixed handheld phone distance in the car.",
    defaultEnergy: "Candid, matter-of-fact confession and explainer delivery straight to the lens.",
  },
  "talking-mug-story": {
    sceneSummary: "Seated indoors at a tabletop.",
    propsLocked: "Plain ceramic mug held in the hands, lowering naturally from near the lower face to chest height.",
    cameraStyle: "Fixed tabletop camera framing.",
    defaultEnergy: "Intimate, relatable storytelling energy with a gentle forward lean on key lines.",
  },
  "talking-sophia-designsthings": {
    sceneSummary: "Casual indoor room setting.",
    propsLocked: "No held props.",
    cameraStyle: "Close handheld selfie framing that relaxes slightly wider while staying steady on the creator.",
    defaultEnergy: "Energetic, punchy discovery tone with expressive open-hand gestures and wide-eyed emphasis.",
  },
  "talking-emmgr4c3": {
    sceneSummary: "Seated indoors in natural room light.",
    propsLocked: "No held props.",
    cameraStyle: "Low, steady indoor camera framing.",
    defaultEnergy: "Engaging insider-tip explainer delivery, leaning slightly forward with natural open-hand emphasis.",
  },
  "talking-tessam-bible": {
    sceneSummary: "Close indoor selfie setting.",
    propsLocked: "Plain handled tumbler (and phone behind it if visible in Image 1) held in the lower foreground.",
    cameraStyle: "Close handheld selfie angle with gentle head tilts and subtle shift upright as the tumbler lowers.",
    defaultEnergy: "Enthusiastic, conversational storytelling tone with lifted brows and warm expressive smiles.",
  },
  "talking-websites-explainer": {
    sceneSummary: "Casual indoor selfie setting.",
    propsLocked: "No held props.",
    cameraStyle: "Close handheld selfie at a steady distance with slight natural drift.",
    defaultEnergy: "Punchy, urgent listicle-hook delivery with crisp hand-beat emphasis and wide attentive eyes.",
  },
  "talking-katiemeidt8": {
    sceneSummary: "Seated at an indoor desk.",
    propsLocked: "Clear glass or cup resting on the desk (and small plain packet only if visible in Image 1).",
    cameraStyle: "Steady desk-height camera framing.",
    defaultEnergy: "Candid hot-take explainer energy with natural chest-height open-palm gestures above the desk.",
  },
  "talking-studyfetchlauren": {
    sceneSummary: "Seated indoors at a warm desk.",
    propsLocked: "Plain tablet braced against the chest that can settle naturally onto the desk later.",
    cameraStyle: "Steady low desk camera framing.",
    defaultEnergy: "Proud, upbeat creator storytelling with relaxed pauses and direct eye contact.",
  },
  "talking-sidghst": {
    sceneSummary: "Indoor kitchen setting.",
    propsLocked: "No held props; creator starts leaning on a forearm before sitting upright.",
    cameraStyle: "Fixed low indoor camera framing.",
    defaultEnergy: "Dry, matter-of-fact story delivery with a subtle lean forward on the punchline.",
  },
  "talking-studywithsawyer": {
    sceneSummary: "Indoor room with wall decor behind.",
    propsLocked: "No held props.",
    cameraStyle: "Low handheld selfie angle with slight side-to-side drift.",
    defaultEnergy: "Casual, urgent creator update delivery with expressive brows and centered lens gaze.",
  },
  "talking-mumtipswithginny": {
    sceneSummary: "Seated in an indoor chair.",
    propsLocked: "No held props.",
    cameraStyle: "Steady close seated framing.",
    defaultEnergy: "Warm, curious conversational question delivery with small chest-level hand beats and a soft questioning finish.",
  },
  "talking-discovery-hook-v2": {
    sceneSummary: "Close indoor handheld selfie.",
    propsLocked: "No held props.",
    cameraStyle: "Close handheld selfie that drifts slightly closer on the final emphasis word.",
    defaultEnergy: "Amazed, disbelieving discovery reaction with a brief raised index gesture beside the face and drawn-out final emphasis.",
    shortReaction: true,
  },
  "talking-bittenbyaturtle-hook-v2": {
    sceneSummary: "Close low-angle indoor selfie.",
    propsLocked: "Glasses worn on face only if present in Image 1; no held props.",
    cameraStyle: "Low-angle handheld selfie moving slightly closer into a tight crop near the end.",
    defaultEnergy: "Excited, stunned disbelief with a quick smile, brief fingertips near the cheek/glasses, and a stunned closed-lip smile hold.",
    shortReaction: true,
  },
  "talking-kamile-kitchen-discovery": {
    sceneSummary: "Indoor kitchen handheld selfie.",
    propsLocked: "No held props; keep hands naturally below frame.",
    cameraStyle: "Nearly fixed handheld selfie distance with small natural drift.",
    defaultEnergy: "Wide-eyed incredulous disbelief softening into a slight disbelieving smile held smoothly after the words finish.",
    shortReaction: true,
  },
  "talking-nicki-kitchen-reaction": {
    sceneSummary: "Indoor kitchen handheld selfie.",
    propsLocked: "No held props.",
    cameraStyle: "Steady handheld selfie distance with slight natural drift.",
    defaultEnergy: "Astonished discovery reaction starting with eyes slightly lowered, fingertips briefly touching the temple, lifting the head wide-eyed to the lens on the closing phrase, then lowering the hand and holding the astonished gaze.",
    shortReaction: true,
  },
};

export const DEFAULT_TALKING_HEAD_AUTO_SCENE_PROFILE: TalkingHeadAutoSceneProfile = {
  sceneSummary: "Handheld everyday creator selfie scene from Image 1.",
  propsLocked: "Keep only the exact props already visible in Image 1; never introduce new objects.",
  cameraStyle: "Natural handheld selfie framing matching Image 1's angle and distance.",
  defaultEnergy: "Authentic, conversational creator delivery with genuine lens eye contact and natural expressions.",
};

export function getTalkingHeadAutoSceneProfile(
  referenceId?: string | null,
): TalkingHeadAutoSceneProfile {
  if (typeof referenceId === "string" && referenceId in TALKING_HEAD_AUTO_SCENE_PROFILES) {
    return TALKING_HEAD_AUTO_SCENE_PROFILES[referenceId]!;
  }
  return DEFAULT_TALKING_HEAD_AUTO_SCENE_PROFILE;
}

export function normalizeTalkingHeadDeliveryStyle(
  value: unknown,
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new Error("Delivery style must be plain text.");
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value)) {
    throw new Error("Remove unsupported control characters from delivery style.");
  }
  const normalized = value.replace(/\s+/gu, " ").trim();
  if (!normalized) return undefined;
  if (normalized.length > TALKING_HEAD_AUTO_DELIVERY_STYLE_MAX_LENGTH) {
    throw new Error(
      `Keep delivery style within ${TALKING_HEAD_AUTO_DELIVERY_STYLE_MAX_LENGTH} characters.`,
    );
  }
  return normalized;
}

export type TalkingHeadClearFrameOverride = {
  fileName: string;
  sourceSha256: string;
  frameSha256: string;
  width: number;
  height: number;
  frameIndex: number;
  frameTimeSeconds: number;
};

/**
 * Verified clean-face frame overrides for Talking Head references whose frame 0
 * has a motion-blurred hand/finger blocking the mouth. Original frame-0 PNGs and
 * talking-head-frames.json stay unchanged so legacy starting-frame contracts
 * keep their exact hashes.
 */
export const TALKING_HEAD_CLEAR_FRAME_OVERRIDES: Record<
  string,
  TalkingHeadClearFrameOverride
> = {
  "talking-sophia-designsthings": {
    fileName: "talking-sophia-designsthings-clear.png",
    sourceSha256:
      "cb8b08f63bd15c4ef512e83741893dd5ab856e017b27b8b7adb2dbc7aa68bdba",
    frameSha256:
      "3160d2f8f856155b56824b838b27e9e834fac3f603237a399df7093c9685d832",
    width: 720,
    height: 1280,
    frameIndex: 12,
    frameTimeSeconds: 0.4,
  },
};

export function isTalkingHeadAutoModel(
  model: unknown,
): model is TalkingHeadAutoModel {
  return (
    model === "seedance_2_5" || model === "wan_3_0" || model === "kling_4_0"
  );
}

export function supportsTalkingHeadVoiceReference(model: unknown): boolean {
  return model === "seedance_2_5" || model === "wan_3_0";
}

export function getTalkingHeadAutoModelOptions(
  availableModels: readonly AIStudioVideoModel[] = TALKING_HEAD_AUTO_MODELS,
): {
  value: TalkingHeadAutoModel;
  label: string;
  supportsVoice: boolean;
}[] {
  const available = new Set<AIStudioVideoModel>(availableModels);
  return TALKING_HEAD_AUTO_MODELS.filter((model) => available.has(model)).map(
    (model) => ({
      value: model,
      label: getAIStudioVideoModelLabel(model),
      supportsVoice: supportsTalkingHeadVoiceReference(model),
    }),
  );
}

export function getDefaultTalkingHeadAutoModel(
  availableModels: readonly AIStudioVideoModel[] = TALKING_HEAD_AUTO_MODELS,
): TalkingHeadAutoModel {
  const options = getTalkingHeadAutoModelOptions(availableModels);
  return options[0]?.value ?? "seedance_2_5";
}

export const TALKING_HEAD_AUTO_AUDIO_MIME_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/vnd.wave",
] as const;

export function getTalkingHeadAutoDurations(
  model: TalkingHeadAutoModel,
): number[] {
  const minimum = model === "seedance_2_5" ? 4 : 3;
  return Array.from({ length: 30 - minimum + 1 }, (_, index) => index + minimum);
}

export function recommendTalkingHeadAutoDuration(
  model: TalkingHeadAutoModel,
  script: string,
  fallbackDurationSeconds?: number,
  options?: { preferTargetOnOverflow?: number },
): number {
  const durations = getTalkingHeadAutoDurations(model);
  const maxDuration = durations.at(-1)!;
  const trimmed = script.trim();
  if (trimmed) {
    const estimate = estimateTalkingHeadSpeechSeconds(trimmed);
    const needed = Math.ceil(estimate);
    if (needed > maxDuration && options?.preferTargetOnOverflow) {
      return (
        durations.find((seconds) => seconds >= options.preferTargetOnOverflow!) ??
        maxDuration
      );
    }
    return durations.find((seconds) => seconds >= needed) ?? maxDuration;
  }
  if (
    typeof fallbackDurationSeconds === "number" &&
    Number.isFinite(fallbackDurationSeconds) &&
    fallbackDurationSeconds > 0
  ) {
    const rounded = Math.round(fallbackDurationSeconds);
    if (rounded > maxDuration && options?.preferTargetOnOverflow) {
      return (
        durations.find((seconds) => seconds >= options.preferTargetOnOverflow!) ??
        maxDuration
      );
    }
    return durations.find((seconds) => seconds >= rounded) ?? maxDuration;
  }
  return durations.includes(5) ? 5 : durations[0]!;
}

export function getTalkingHeadAutoScriptError(
  script: unknown,
  durationSeconds: number,
  generateAudio: boolean,
): string | null {
  if (
    typeof script !== "string" ||
    !script.trim() ||
    script.length > 6000 ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(script)
  ) {
    return "Write a spoken script within 6,000 characters before generating.";
  }
  if (generateAudio) {
    const estimate = estimateTalkingHeadSpeechSeconds(script);
    if (estimate > durationSeconds) {
      return `This script needs about ${estimate}s of speech. Choose a longer duration or shorten the script so words are not cut off.`;
    }
  }
  return null;
}

export function buildTalkingHeadAutoPrompt(params: {
  script: string;
  durationSeconds: number;
  generateAudio: boolean;
  voiceReference?: boolean;
  identityPhotoCount: number;
  referenceId?: string | null;
  deliveryStyle?: string | null;
  performanceDirection?: string | null;
}): string {
  const cleanScript = params.script.trim();
  const profile = getTalkingHeadAutoSceneProfile(params.referenceId);
  const customStyle =
    typeof params.deliveryStyle === "string" && params.deliveryStyle.trim()
      ? params.deliveryStyle.replace(/\s+/gu, " ").trim()
      : "";
  const customDirection =
    typeof params.performanceDirection === "string" &&
    params.performanceDirection.trim()
      ? params.performanceDirection.replace(/\s+/gu, " ").trim()
      : "";

  const faceNote =
    params.identityPhotoCount > 0
      ? `Image 2 is the main face identity reference${
          params.identityPhotoCount === 2
            ? " and Image 3 supports that same face identity"
            : params.identityPhotoCount > 2
              ? ` and Images 3-${params.identityPhotoCount + 1} support that same face identity`
              : ""
        }; keep Image 1 for the exact scene, opening pose, outfit, props, framing, and lighting.`
      : "";

  const actingBlock = customDirection
    ? customDirection
    : [
        `CAMERA & SCENE: ${profile.cameraStyle} ${profile.propsLocked}`,
        `PERFORMANCE: ${customStyle ? `${customStyle}. ` : ""}${profile.defaultEnergy}`,
        "Finish the complete script cleanly at a natural pace, then hold relaxed eye contact and expression softly if any time remains without rushing or adding extra words.",
      ].join(" ");

  return [
    params.voiceReference
      ? `Create a ${params.durationSeconds}s handheld selfie talking-head UGC hook. Image 1 sets the person, opening pose, camera framing, lighting, and room/car scene. Audio 1 guides vocal timbre and delivery only; ignore its words and any background music.`
      : `Animate Image 1 into a ${params.durationSeconds}s handheld selfie talking-head UGC hook starting directly from Image 1's pose, framing, lighting, and scene.`,
    faceNote,
    `${actingBlock} Keep the same person, hair, clothing, lighting, and background throughout. No demo cutaways, no new props, no text overlays, no captions, no stickers, no logos, and no watermarks.`,
    `SPOKEN SCRIPT (speak naturally once, word for word):\n${JSON.stringify(cleanScript)}`,
    params.generateAudio
      ? "SOUND SETTING: ON. Lip-sync cleanly to the spoken script only. Never speak directions aloud or invent extra words."
      : "SOUND SETTING: OFF. Keep the video silent with natural talking mouth movement and expressions.",
    ...(params.generateAudio
      ? [
          params.voiceReference
            ? "VOICE DELIVERY: Match Audio 1's natural voice tone, cadence, and conversational warmth while speaking the script naturally."
            : "VOICE DELIVERY: Speak in one consistent, natural human voice with realistic conversational pacing, pauses, and authentic room ambience.",
        ]
      : []),
  ]
    .filter(Boolean)
    .join("\n\n");
}
