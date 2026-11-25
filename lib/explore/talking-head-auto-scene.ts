import {
  getAIStudioVideoModelLabel,
  type AIStudioVideoModel,
} from "../ai-studio/generation-settings.ts";
import { estimateTalkingHeadSpeechSeconds } from "./talking-head-script-remix.ts";

export const TALKING_HEAD_AUTO_MODELS = [
  "heygen_avatar_6",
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

export const TALKING_HEAD_AVATAR_MODES = [
  "full",
  "talk_demo",
  "sandwich",
  "cutout",
] as const;

export type TalkingHeadAvatarMode = (typeof TALKING_HEAD_AVATAR_MODES)[number];

export const CUTOUT_AVATAR_LAYOUTS = [
  "bottom_right_fixed",
  "bottom_left_fixed",
  "center_to_bottom_left",
  "corner_hop",
  "bottom_center_fixed",
] as const;

export type CutoutAvatarLayout = (typeof CUTOUT_AVATAR_LAYOUTS)[number];

export const TALKING_HEAD_CUTOUT_TARGET_DURATIONS = [15, 20, 30] as const;
export type CutoutTargetDuration = (typeof TALKING_HEAD_CUTOUT_TARGET_DURATIONS)[number];

export const TALKING_HEAD_DEMO_TARGET_DURATIONS = [5, 10, 15, 20, 30] as const;
export type TalkingHeadDemoDuration = (typeof TALKING_HEAD_DEMO_TARGET_DURATIONS)[number];

export function isCutoutTargetDuration(value: unknown): value is CutoutTargetDuration {
  return value === 15 || value === 20 || value === 30;
}

export const TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS = 30;
export const TALKING_HEAD_CUTOUT_MAX_DEMO_SECONDS = 60;
export const TALKING_HEAD_AVATAR_MAX_BG_SCRIPT_LINE_CHARS = 300;
export const TALKING_HEAD_AVATAR_MIN_TRIM_SPAN_SECONDS = 0.3;

export type CutoutDemoPacingGuidance = {
  status: "smooth" | "fast" | "too_long";
  speedFactor: number;
  maxCleanDemoSeconds: number;
  message: string;
};

export function getCutoutDemoPacingGuidance(
  demoSeconds: number,
  voiceSeconds: number,
): CutoutDemoPacingGuidance {
  const safeVoice = Math.max(3, Number.isFinite(voiceSeconds) ? voiceSeconds : 20);
  const safeDemo = Math.max(0.5, Number.isFinite(demoSeconds) ? demoSeconds : safeVoice);
  const maxCleanDemoSeconds = Math.min(
    TALKING_HEAD_CUTOUT_MAX_DEMO_SECONDS,
    Math.round(safeVoice * MAX_AVATAR_DEMO_SPEED_FIT),
  );
  const ratio = safeDemo / safeVoice;
  const speedFactor = Math.round(Math.min(MAX_AVATAR_DEMO_SPEED_FIT, Math.max(1, ratio)) * 100) / 100;
  if (safeDemo > TALKING_HEAD_CUTOUT_MAX_DEMO_SECONDS || ratio > MAX_AVATAR_DEMO_SPEED_FIT + 0.02) {
    return {
      status: "too_long",
      speedFactor: MAX_AVATAR_DEMO_SPEED_FIT,
      maxCleanDemoSeconds,
      message: `Your demo is ${Math.round(safeDemo)}s — for a ~${Math.round(safeVoice)}s voice, keep it under ${maxCleanDemoSeconds}s so the ending isn't cut off. Pick the best section below (Start–End) or upload a shorter clip.`,
    };
  }
  if (ratio > 1.6) {
    const calmerCap = Math.max(5, Math.round(safeVoice * 1.6));
    return {
      status: "fast",
      speedFactor,
      maxCleanDemoSeconds,
      message: `${Math.round(safeDemo)}s demo · plays fast at ${speedFactor.toFixed(1)}× — trim under ${calmerCap}s for calmer pacing.`,
    };
  }
  if (ratio > 1.04) {
    return {
      status: "smooth",
      speedFactor,
      maxCleanDemoSeconds,
      message: `${Math.round(safeDemo)}s demo · plays smoothly at ${speedFactor.toFixed(1)}× to match your ~${Math.round(safeVoice)}s voice.`,
    };
  }
  return {
    status: "smooth",
    speedFactor: 1,
    maxCleanDemoSeconds,
    message: `${Math.round(safeDemo)}s demo · matches your ~${Math.round(safeVoice)}s voice cleanly.`,
  };
}

export const TALKING_HEAD_SCENE_SETTINGS = [
  "influencer_photo",
  "bedroom",
  "car",
  "desk",
  "cafe",
  "outdoor",
] as const;

export type TalkingHeadSceneSetting = (typeof TALKING_HEAD_SCENE_SETTINGS)[number];

export function isTalkingHeadSceneSetting(value: unknown): value is TalkingHeadSceneSetting {
  return (
    value === "influencer_photo" ||
    value === "bedroom" ||
    value === "car" ||
    value === "desk" ||
    value === "cafe" ||
    value === "outdoor"
  );
}

export function getTalkingHeadSceneSettingLabel(setting: TalkingHeadSceneSetting): string {
  switch (setting) {
    case "influencer_photo":
      return "Use influencer's photo as-is (fastest)";
    case "bedroom":
      return "Cozy bedroom selfie";
    case "car":
      return "Car front seat";
    case "desk":
      return "Desk / laptop setup";
    case "cafe":
      return "Coffee shop";
    case "outdoor":
      return "Outdoor walk";
  }
}

export const TALKING_HEAD_BLUEPRINT_CONCEPTS = [
  "auto",
  "pain_point",
  "secret_hack",
  "before_after",
  "founder_story",
] as const;

export type TalkingHeadBlueprintConcept = (typeof TALKING_HEAD_BLUEPRINT_CONCEPTS)[number];

export function isTalkingHeadBlueprintConcept(value: unknown): value is TalkingHeadBlueprintConcept {
  return (
    value === "auto" ||
    value === "pain_point" ||
    value === "secret_hack" ||
    value === "before_after" ||
    value === "founder_story"
  );
}

export function getTalkingHeadBlueprintConceptLabel(concept: TalkingHeadBlueprintConcept): string {
  switch (concept) {
    case "auto":
      return "Auto-mix";
    case "pain_point":
      return "Pain → Fix";
    case "secret_hack":
      return "Secret hack";
    case "before_after":
      return "Before / After";
    case "founder_story":
      return "Founder story";
  }
}

export type TalkingHeadScriptVariant = {
  id: string;
  label: string;
  angle: string;
  hookScript: string;
  demoScript?: string;
  outroScript?: string;
  deliveryStyle?: string;
  beatLines?: string[];
};

export const AVATAR_CAPTION_STYLES = ["clean", "bold-box", "active-word"] as const;
export type AvatarCaptionStyle = (typeof AVATAR_CAPTION_STYLES)[number];
export const DEFAULT_AVATAR_CAPTION_STYLE: AvatarCaptionStyle = "clean";
export const MAX_AVATAR_DEMO_SPEED_FIT = 2.0;

export function isAvatarCaptionStyle(value: unknown): value is AvatarCaptionStyle {
  return value === "clean" || value === "bold-box" || value === "active-word";
}

export type DemoVideoSpeedFitPlan = {
  /** Playback speed multiplier applied to fit the demo video into its voiceover slot (1.0 .. MAX_AVATAR_DEMO_SPEED_FIT). */
  speedFactor: number;
  /** True when source video exceeds `slotDurationSec * MAX_AVATAR_DEMO_SPEED_FIT`, so speed caps at 2x and the tail is trimmed. */
  trimmedAtCap: boolean;
  /** True when source video is shorter than the voiceover slot and will loop smoothly. */
  loops: boolean;
  /** Maximum demo length (seconds) that fits cleanly at 2x speed inside `slotDurationSec`. */
  maxCleanSourceSeconds: number;
};

/**
 * Plans how an uploaded demo video fits inside the spoken Demo voiceover slot:
 * - Slightly longer up to 2.0x: smoothly speeds up (1.05x–2.0x) so the full walkthrough finishes without chopping off the ending.
 * - Longer than 2.0x: caps speed at 2.0x so motion stays watchable and flags `trimmedAtCap` for clear UI guidance.
 * - Shorter than the slot: plays at 1.0x and loops gently.
 */
export function computeDemoVideoSpeedFit(
  sourceDurationSec: number,
  slotDurationSec: number,
): DemoVideoSpeedFitPlan {
  const safeSlot = Math.max(0.5, Number.isFinite(slotDurationSec) ? slotDurationSec : 1);
  const safeSrc = Number.isFinite(sourceDurationSec) && sourceDurationSec > 0 ? sourceDurationSec : safeSlot;
  const maxCleanSourceSeconds = Math.round(safeSlot * MAX_AVATAR_DEMO_SPEED_FIT * 10) / 10;

  if (safeSrc > safeSlot * 1.04) {
    const rawRatio = safeSrc / safeSlot;
    const speedFactor = Math.round(Math.min(MAX_AVATAR_DEMO_SPEED_FIT, rawRatio) * 100) / 100;
    return {
      speedFactor,
      trimmedAtCap: rawRatio > MAX_AVATAR_DEMO_SPEED_FIT + 0.02,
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

/**
 * Computes per-segment slot durations inside `targetDurationSec` so mixed screenshot + long video
 * uploads never crush a screenshot down to an unreadable 0.4s flash.
 */
export function planAvatarBackgroundSlotDurations(
  segments: ReadonlyArray<{ kind: "image" | "video"; durationSeconds?: number | null }>,
  targetDurationSec: number,
): number[] {
  if (segments.length === 0) return [];
  const safeTarget = Math.max(0.5, Number.isFinite(targetDurationSec) ? targetDurationSec : 1);
  if (segments.length === 1) return [safeTarget];

  const hasImages = segments.some((item) => item.kind === "image");
  const hasVideos = segments.some((item) => item.kind === "video");

  if (hasImages && hasVideos) {
    const rawImageDurations = segments.map((item) => {
      if (item.kind !== "image") return 0;
      if (typeof item.durationSeconds === "number" && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0) {
        return item.durationSeconds;
      }
      return Math.min(3.5, Math.max(2.0, safeTarget / (segments.length * 1.25)));
    });
    const rawImageSum = rawImageDurations.reduce((a, b) => a + b, 0);
    const maxImageBudget = safeTarget * 0.7;
    const imageScale = rawImageSum > maxImageBudget && rawImageSum > 0 ? maxImageBudget / rawImageSum : 1;
    const imageSlots = rawImageDurations.map((d) => d * imageScale);
    const remainingForVideos = Math.max(0.5, safeTarget - imageSlots.reduce((a, b) => a + b, 0));

    const videoWeights = segments.map((item) =>
      item.kind === "video"
        ? typeof item.durationSeconds === "number" && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0
          ? item.durationSeconds
          : 5
        : 0,
    );
    const videoWeightSum = videoWeights.reduce((a, b) => a + b, 0) || 1;
    return segments.map((item, idx) =>
      item.kind === "image"
        ? Math.max(0.4, imageSlots[idx]!)
        : Math.max(0.4, (videoWeights[idx]! / videoWeightSum) * remainingForVideos),
    );
  }

  const specifiedTotal = segments.reduce(
    (sum, item) =>
      sum +
      (typeof item.durationSeconds === "number" && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0
        ? item.durationSeconds
        : 0),
    0,
  );
  const unspecifiedCount = segments.filter(
    (item) => !(typeof item.durationSeconds === "number" && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0),
  ).length;
  const remaining = Math.max(0, safeTarget - specifiedTotal);
  const defaultSlot =
    unspecifiedCount > 0 ? Math.max(2.0, remaining / unspecifiedCount) : 0;
  const rawDurations = segments.map((item) =>
    typeof item.durationSeconds === "number" && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0
      ? item.durationSeconds
      : defaultSlot,
  );
  const sumRaw = rawDurations.reduce((a, b) => a + b, 0) || safeTarget;
  const scaleFactor = safeTarget / sumRaw;
  return rawDurations.map((d) => Math.max(0.4, d * scaleFactor));
}

export const TALKING_HEAD_AVATAR_MIN_SECONDS = 3;
export const TALKING_HEAD_AVATAR_MAX_ON_CAMERA_SECONDS = 60;
export const TALKING_HEAD_AVATAR_MAX_TOTAL_SECONDS = 90;
export const TALKING_HEAD_AVATAR_MAX_BACKGROUND_ITEMS = 6;
export const TALKING_HEAD_CUTOUT_MAX_BACKGROUND_ITEMS = 18;
export const TALKING_HEAD_AVATAR_MAX_SCRIPT_CHARS = 1500;
export const TALKING_HEAD_AVATAR_MAX_SECTION_CHARS = 1000;
export const DEFAULT_ELEVENLABS_AVATAR_MODEL_ID = "eleven_multilingual_v2";
export const TALKING_HEAD_AVATAR_VOICE_STORAGE_KEY = "ugc-talking-head:last-voice:v1";

export function getTalkingHeadAvatarMaxBackgroundItems(mode: TalkingHeadAvatarMode): number {
  if (mode === "cutout") return TALKING_HEAD_CUTOUT_MAX_BACKGROUND_ITEMS;
  if (mode === "talk_demo" || mode === "sandwich") return TALKING_HEAD_AVATAR_MAX_BACKGROUND_ITEMS;
  return 0;
}

export type TalkingHeadAvatarDurationEstimate = {
  hookSeconds: number;
  demoSeconds: number;
  outroSeconds: number;
  totalEstimatedSeconds: number;
  onCameraSeconds?: number;
  billedAvatarSeconds: number;
};

export function isTalkingHeadAvatarMode(value: unknown): value is TalkingHeadAvatarMode {
  return value === "full" || value === "talk_demo" || value === "sandwich" || value === "cutout";
}

export function isCutoutAvatarLayout(value: unknown): value is CutoutAvatarLayout {
  return (
    value === "bottom_right_fixed" ||
    value === "bottom_left_fixed" ||
    value === "center_to_bottom_left" ||
    value === "corner_hop" ||
    value === "bottom_center_fixed"
  );
}

export function talkingHeadAvatarModeRequiresBackgroundMedia(mode: TalkingHeadAvatarMode): boolean {
  return mode === "talk_demo" || mode === "sandwich" || mode === "cutout";
}

export function talkingHeadAvatarModeRequiresSceneReference(mode: TalkingHeadAvatarMode): boolean {
  return mode !== "cutout";
}

function cleanAvatarScriptSegment(value: string | undefined | null): string {
  return typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : "";
}

export function composeTalkingHeadAvatarMasterScript(params: {
  mode: TalkingHeadAvatarMode;
  hookScript: string;
  demoScript?: string;
  outroScript?: string;
}): { fullScript: string; hookEndCharIndex: number; demoEndCharIndex: number | null } {
  const hook = cleanAvatarScriptSegment(params.hookScript);
  const demo = params.mode === "full" ? "" : cleanAvatarScriptSegment(params.demoScript);
  const outro = params.mode === "sandwich" ? cleanAvatarScriptSegment(params.outroScript) : "";
  if (!demo && !outro) return { fullScript: hook, hookEndCharIndex: hook.length, demoEndCharIndex: null };
  if (!outro) {
    const fullScript = `${hook} ${demo}`.trim();
    return { fullScript, hookEndCharIndex: hook.length, demoEndCharIndex: fullScript.length };
  }
  const hookAndDemo = `${hook} ${demo}`.trim();
  const fullScript = `${hookAndDemo} ${outro}`.trim();
  return { fullScript, hookEndCharIndex: hook.length, demoEndCharIndex: hookAndDemo.length };
}

export function estimateTalkingHeadAvatarDurations(params: {
  mode: TalkingHeadAvatarMode;
  hookScript: string;
  demoScript?: string;
  outroScript?: string;
  speed?: number;
}): TalkingHeadAvatarDurationEstimate {
  const speed =
    typeof params.speed === "number" && Number.isFinite(params.speed) && params.speed >= 0.8 && params.speed <= 1.2
      ? params.speed
      : 1;
  const hookText = cleanAvatarScriptSegment(params.hookScript);
  const demoText = params.mode === "full" ? "" : cleanAvatarScriptSegment(params.demoScript);
  const outroText = params.mode === "sandwich" ? cleanAvatarScriptSegment(params.outroScript) : "";
  const scale = (text: string) => (text ? Math.round((estimateTalkingHeadSpeechSeconds(text) / speed) * 10) / 10 : 0);
  const hookSeconds = scale(hookText);
  const demoSeconds = scale(demoText);
  const outroSeconds = scale(outroText);
  const totalEstimatedSeconds = Math.round((hookSeconds + demoSeconds + outroSeconds) * 10) / 10;
  const rawAvatarSeconds =
    params.mode === "full" || params.mode === "talk_demo"
      ? hookSeconds
      : params.mode === "sandwich"
        ? hookSeconds + outroSeconds
        : hookSeconds + demoSeconds;
  const onCameraSeconds = Math.round(rawAvatarSeconds * 10) / 10;
  const billedAvatarSeconds = Math.min(
    TALKING_HEAD_AVATAR_MAX_ON_CAMERA_SECONDS,
    Math.max(TALKING_HEAD_AVATAR_MIN_SECONDS, Math.ceil(rawAvatarSeconds || TALKING_HEAD_AVATAR_MIN_SECONDS)),
  );
  return { hookSeconds, demoSeconds, outroSeconds, totalEstimatedSeconds, onCameraSeconds, billedAvatarSeconds };
}

export function getTalkingHeadAvatarValidationError(input: {
  mode: TalkingHeadAvatarMode;
  voiceId?: string | null;
  hookScript?: string | null;
  demoScript?: string | null;
  outroScript?: string | null;
  backgroundMediaCount: number;
  hasSceneReference: boolean;
  sceneSetting?: TalkingHeadSceneSetting | null;
  voiceSpeed?: number;
  maxTotalSeconds?: number;
}): string | null {
  if (!isTalkingHeadAvatarMode(input.mode)) return "Choose a valid Talking Head format.";
  if (!input.voiceId || !/^[\w-]{1,100}$/.test(input.voiceId.trim())) {
    return "Choose a voice for your influencer before generating.";
  }
  if (input.voiceSpeed !== undefined && (typeof input.voiceSpeed !== "number" || !Number.isFinite(input.voiceSpeed) || input.voiceSpeed < 0.8 || input.voiceSpeed > 1.2)) {
    return "Voice speed must be between 0.8 and 1.2.";
  }
  const hook = cleanAvatarScriptSegment(input.hookScript);
  const demo = cleanAvatarScriptSegment(input.demoScript);
  const outro = cleanAvatarScriptSegment(input.outroScript);
  const hasControl = (s: string | null | undefined) => typeof s === "string" && /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(s);
  if (hasControl(input.hookScript) || hasControl(input.demoScript) || hasControl(input.outroScript)) {
    return "Remove unsupported control characters from your script.";
  }
  if (!hook) return input.mode === "full" ? "Write a spoken script before generating." : "Write your opening hook script (or click Remix) before generating.";
  if (hook.length > TALKING_HEAD_AVATAR_MAX_SECTION_CHARS) return `Keep the hook script within ${TALKING_HEAD_AVATAR_MAX_SECTION_CHARS} characters.`;
  if ((input.mode === "talk_demo" || input.mode === "sandwich") && !demo) {
    return "Write your demo voiceover script (or click Remix) so your influencer narrates seamlessly over your demo.";
  }
  if (demo.length > TALKING_HEAD_AVATAR_MAX_SECTION_CHARS) return `Keep the demo voiceover within ${TALKING_HEAD_AVATAR_MAX_SECTION_CHARS} characters.`;
  if (input.mode === "sandwich" && !outro) return "Write your closing CTA script (or click Remix) for the final on-camera segment.";
  if (outro.length > TALKING_HEAD_AVATAR_MAX_SECTION_CHARS) return `Keep the closing script within ${TALKING_HEAD_AVATAR_MAX_SECTION_CHARS} characters.`;
  const composed = composeTalkingHeadAvatarMasterScript({ mode: input.mode, hookScript: hook, demoScript: demo, outroScript: outro });
  if (composed.fullScript.length > TALKING_HEAD_AVATAR_MAX_SCRIPT_CHARS) {
    return `Keep the combined script within ${TALKING_HEAD_AVATAR_MAX_SCRIPT_CHARS} characters.`;
  }
  const estimates = estimateTalkingHeadAvatarDurations({ mode: input.mode, hookScript: hook, demoScript: demo, outroScript: outro, speed: input.voiceSpeed });
  const rawOnCameraSeconds =
    estimates.onCameraSeconds ??
    (input.mode === "full" || input.mode === "talk_demo"
      ? estimates.hookSeconds
      : input.mode === "sandwich"
        ? estimates.hookSeconds + estimates.outroSeconds
        : estimates.hookSeconds + estimates.demoSeconds);
  if (Math.ceil(rawOnCameraSeconds) > TALKING_HEAD_AVATAR_MAX_ON_CAMERA_SECONDS) {
    return `Your on-camera talking parts are ~${rawOnCameraSeconds.toFixed(1)}s. Keep on-camera talking within ${TALKING_HEAD_AVATAR_MAX_ON_CAMERA_SECONDS} seconds.`;
  }
  const maxTotal =
    typeof input.maxTotalSeconds === "number" &&
    Number.isFinite(input.maxTotalSeconds) &&
    input.maxTotalSeconds > 0
      ? Math.min(TALKING_HEAD_AVATAR_MAX_TOTAL_SECONDS, input.maxTotalSeconds)
      : TALKING_HEAD_AVATAR_MAX_TOTAL_SECONDS;
  if (estimates.totalEstimatedSeconds > maxTotal) {
    return `This script is ~${estimates.totalEstimatedSeconds.toFixed(1)}s. Keep total length within ${maxTotal} seconds.`;
  }
  if (talkingHeadAvatarModeRequiresBackgroundMedia(input.mode) && input.backgroundMediaCount < 1) {
    if (input.mode === "cutout") {
      return "To recreate this Cutout Explainer format, add at least one demo video or screenshot background first.";
    }
    const formatName = input.mode === "sandwich" ? "Talk → Demo → Talk" : "Talk + Demo";
    return `To recreate this ${formatName} format, add at least one app demo video or screenshot first.`;
  }
  const maxBgItems =
    input.mode === "cutout"
      ? TALKING_HEAD_CUTOUT_MAX_BACKGROUND_ITEMS
      : TALKING_HEAD_AVATAR_MAX_BACKGROUND_ITEMS;
  if (input.backgroundMediaCount > maxBgItems) {
    return `Use up to ${maxBgItems} demo clips or screenshots.`;
  }
  if (
    talkingHeadAvatarModeRequiresSceneReference(input.mode) &&
    !input.hasSceneReference &&
    !isTalkingHeadSceneSetting(input.sceneSetting)
  ) {
    return "Choose a Talking Head reference scene, pick a setting, or switch format to Cutout Explainer.";
  }
  return null;
}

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
  brandTone?: string;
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
    model === "heygen_avatar_6" ||
    model === "seedance_2_5" ||
    model === "wan_3_0" ||
    model === "kling_4_0"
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
  if (model === "heygen_avatar_6") {
    return Array.from({ length: 58 }, (_, index) => index + 3);
  }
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
