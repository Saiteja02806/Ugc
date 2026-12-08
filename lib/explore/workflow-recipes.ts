export {
  AVATAR_CAPTION_STYLES,
  CUTOUT_AVATAR_LAYOUTS,
  CUTOUT_STYLES,
  DEFAULT_AVATAR_CAPTION_STYLE,
  DEFAULT_ELEVENLABS_AVATAR_MODEL_ID,
  MAX_AVATAR_DEMO_SPEED_FIT,
  SILENT_REACTION_CUTOUT_MODELS,
  TALKING_HEAD_AVATAR_MAX_BACKGROUND_ITEMS,
  TALKING_HEAD_AVATAR_MAX_BG_SCRIPT_LINE_CHARS,
  TALKING_HEAD_AVATAR_MAX_ON_CAMERA_SECONDS,
  TALKING_HEAD_AVATAR_MAX_SCRIPT_CHARS,
  TALKING_HEAD_AVATAR_MAX_SECTION_CHARS,
  TALKING_HEAD_AVATAR_MAX_TOTAL_SECONDS,
  TALKING_HEAD_AVATAR_MIN_SECONDS,
  TALKING_HEAD_AVATAR_MIN_TRIM_SPAN_SECONDS,
  TALKING_HEAD_AVATAR_MODES,
  TALKING_HEAD_AVATAR_VOICE_STORAGE_KEY,
  TALKING_HEAD_BLUEPRINT_CONCEPTS,
  TALKING_HEAD_CUTOUT_DEFAULT_AUTO_SECONDS,
  TALKING_HEAD_CUTOUT_MAX_BACKGROUND_ITEMS,
  TALKING_HEAD_CUTOUT_MAX_DEMO_SECONDS,
  TALKING_HEAD_CUTOUT_MAX_TOTAL_SECONDS,
  TALKING_HEAD_CUTOUT_MIN_TARGET_SECONDS,
  TALKING_HEAD_CUTOUT_TARGET_DURATIONS,
  TALKING_HEAD_DEMO_TARGET_DURATIONS,
  TALKING_HEAD_SCENE_SETTINGS,
  composeTalkingHeadAvatarMasterScript,
  computeDemoVideoSpeedFit,
  estimateTalkingHeadAvatarDurations,
  getCutoutDemoPacingGuidance,
  getTalkingHeadAvatarMaxBackgroundItems,
  getTalkingHeadAvatarValidationError,
  getTalkingHeadBlueprintConceptLabel,
  getTalkingHeadSceneSettingLabel,
  isAvatarCaptionStyle,
  isCutoutAvatarLayout,
  isCutoutStyle,
  isCutoutTargetDuration,
  isSilentReactionCutoutModel,
  isTalkingHeadAvatarMode,
  isTalkingHeadBlueprintConcept,
  isTalkingHeadSceneSetting,
  planAvatarBackgroundSlotDurations,
  resolveCutoutTargetDuration,
  talkingHeadAvatarModeRequiresBackgroundMedia,
  talkingHeadAvatarModeRequiresSceneReference,
  type AvatarCaptionStyle,
  type CutoutAvatarLayout,
  type CutoutDemoPacingGuidance,
  type CutoutStyle,
  type CutoutTargetDuration,
  type CutoutTextOverlayBeat,
  type ResolvedCutoutTargetDuration,
  type SilentReactionCutoutModel,
  type TalkingHeadDemoDuration,
  type DemoVideoSpeedFitPlan,
  type TalkingHeadAvatarDurationEstimate,
  type TalkingHeadAvatarMode,
  type TalkingHeadBlueprintConcept,
  type TalkingHeadSceneSetting,
  type TalkingHeadScriptVariant,
} from "./talking-head-auto-scene.ts";
import type {
  CutoutAvatarLayout,
  CutoutStyle,
  CutoutTextOverlayBeat,
  TalkingHeadAvatarMode,
} from "./talking-head-auto-scene.ts";

export const EXPLORE_WORKFLOW_RECIPES = [
  "hook_action",
  "hook_vocal",
  "wall_text",
  "talking_head_full",
  "talking_head_demo",
  "talking_head_sandwich",
  "cutout_avatar",
  "slideshow",
] as const;

export type ExploreWorkflowRecipe = (typeof EXPLORE_WORKFLOW_RECIPES)[number];

export const EXPLORE_PRODUCT_FITS = [
  "mobile_app",
  "web_saas",
  "universal",
] as const;

export type ExploreProductFit = (typeof EXPLORE_PRODUCT_FITS)[number];

export type TalkingHeadAvatarBackgroundItem = {
  assetId: string;
  url: string;
  kind: "image" | "video";
  name?: string;
  durationSeconds?: number | null;
  trimStartSec?: number | null;
  trimEndSec?: number | null;
  scriptLine?: string;
};

export type TalkingHeadAvatarDraftConfig = {
  mode: TalkingHeadAvatarMode;
  voiceId: string;
  voiceModelId?: string;
  voiceSpeed?: number;
  hookScript: string;
  demoScript?: string;
  outroScript?: string;
  cutoutLayout?: CutoutAvatarLayout;
  cutoutOutline?: boolean;
  cutoutStyle?: CutoutStyle;
  cutoutGestureCue?: string;
  reactionMotionPrompt?: string;
  reactionDurationSeconds?: number;
  cutoutEndsAtSplit?: boolean;
  textOverlayBeats?: CutoutTextOverlayBeat[];
  usePairedAudio?: boolean;
  burnCaptions?: boolean;
  backgroundMedia: TalkingHeadAvatarBackgroundItem[];
};

export function recipeToTalkingHeadAvatarMode(
  recipe?: string | null,
): TalkingHeadAvatarMode | null {
  switch (recipe) {
    case "talking_head_full":
      return "full";
    case "talking_head_demo":
      return "talk_demo";
    case "talking_head_sandwich":
      return "sandwich";
    case "cutout_avatar":
      return "cutout";
    default:
      return null;
  }
}

export function talkingHeadAvatarModeToRecipe(
  mode: TalkingHeadAvatarMode,
): ExploreWorkflowRecipe {
  switch (mode) {
    case "full":
      return "talking_head_full";
    case "talk_demo":
      return "talking_head_demo";
    case "sandwich":
      return "talking_head_sandwich";
    case "cutout":
      return "cutout_avatar";
  }
}

export const TALKING_HEAD_REFERENCE_FORMAT_TAGS = [
  "talking_head",
  "silent_demo",
  "voice_demo",
  "demo_cta",
  "cutout",
] as const;

export type TalkingHeadReferenceFormatTag =
  (typeof TALKING_HEAD_REFERENCE_FORMAT_TAGS)[number];

export function getTalkingHeadReferenceFormatTag(item: {
  workflowRecipe?: string | null;
  silentDemo?: boolean;
}): TalkingHeadReferenceFormatTag {
  const mode = recipeToTalkingHeadAvatarMode(item.workflowRecipe) ?? "full";
  if (mode === "cutout") return "cutout";
  if (mode === "sandwich") return "demo_cta";
  if (mode === "talk_demo") return "voice_demo";
  return item.silentDemo ? "silent_demo" : "talking_head";
}

export function getTalkingHeadReferenceFormatTagLabel(
  tag: TalkingHeadReferenceFormatTag,
): string {
  switch (tag) {
    case "talking_head":
      return "Talking Head";
    case "silent_demo":
      return "Talk + Silent Demo";
    case "voice_demo":
      return "Talk + Voice Demo";
    case "demo_cta":
      return "Talk + Demo + CTA";
    case "cutout":
      return "Cutout";
  }
}

export function getTalkingHeadAvatarModeLabel(mode: TalkingHeadAvatarMode): string {
  switch (mode) {
    case "full":
      return "Full Talking Head";
    case "talk_demo":
      return "Talk + Voice Demo";
    case "sandwich":
      return "Talk + Demo + CTA";
    case "cutout":
      return "Cutout Explainer";
  }
}

export function getTalkingHeadAvatarModeBadgeLabel(mode: TalkingHeadAvatarMode): string {
  switch (mode) {
    case "full":
      return "Talking Head";
    case "talk_demo":
      return "Talk + Voice Demo";
    case "sandwich":
      return "Talk + Demo + CTA";
    case "cutout":
      return "Cutout";
  }
}

export function getTalkingHeadReferenceFormatBadge(
  recipe?: string | null,
  silentDemo?: boolean,
  cutoutStyle?: CutoutStyle,
): string {
  if (recipe === "cutout_avatar" && cutoutStyle === "silent_reaction") {
    return "Silent Reaction";
  }
  return getTalkingHeadReferenceFormatTagLabel(
    getTalkingHeadReferenceFormatTag({ workflowRecipe: recipe, silentDemo }),
  );
}

export function getCutoutAvatarLayoutLabel(layout: CutoutAvatarLayout): string {
  switch (layout) {
    case "bottom_right_fixed":
      return "Bottom-right";
    case "bottom_left_fixed":
      return "Bottom-left";
    case "center_to_bottom_left":
      return "Center → corner";
    case "corner_hop":
      return "Corner-hop";
    case "bottom_center_fixed":
      return "Bottom-center";
  }
}
