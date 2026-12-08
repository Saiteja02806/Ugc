import type { MediaAsset } from "../media/types.ts";
import type { WorkflowGenerationSettings } from "./workflow-generation-settings.ts";
import { createWorkflowGenerationSettings, normalizeWorkflowGenerationSettings } from "./workflow-generation-settings.ts";
import { readFormatScheduleDraft } from "./format-schedule-draft.ts";
import type { WorkflowScheduleDraft } from "./workflow-scheduling-draft.ts";
import { workflowSourceVideoError, type WorkflowVideoMode } from "./workflow-source-video.ts";
import { EXPLORE_FINISH_STYLES, isExploreUuid, parseDemoFraming, parseExploreImageOverlays, parseExploreTimelineBlocks, type DemoFraming, type ExploreFinishStyle, type ExploreImageOverlay, type ExploreTimelineBlock } from "../../worker/src/lib/explore-finishing-contract.ts";
import { parseSubtitleCorrections, type SubtitleCorrection } from "../../worker/src/subtitles/corrections.ts";

export type WorkflowSessionBackgroundMediaItem = {
  id?: string;
  assetId: string;
  url: string;
  kind: "image" | "video";
  name: string;
  durationSeconds?: number;
  trimStartSec?: number;
  trimEndSec?: number;
  playbackSpeed?: 1 | 1.25 | 1.5 | 2;
  scriptLine?: string;
};
export type WorkflowSessionOptions = { subtitles: boolean; style: ExploreFinishStyle; backgroundMusic: boolean; backgroundAssetId?: string | null; backgroundPlayback?: "once" | "repeat"; backgroundVolume?: number; backgroundScope?: "whole" | "demo"; placement?: "bottom" | "middle" | "top"; corrections?: SubtitleCorrection[] };
export type WorkflowSession = {
  version: 1; ownerId: string; kind: "hook"; section: "create" | "edit" | "schedule";
  sourceMode: WorkflowVideoMode; sourceAssetId: string | null; generatedAssetId: string | null; generatedSelectionCleared: boolean;
  demoAssetId: string | null; demoAudioAssetId: string | null; demoAudioPlayback: "once" | "repeat";
  demoFraming: { frame: DemoFraming; aspect: number } | null;
  pendingSource: boolean; pendingDemo: boolean; pendingDemoAudio: boolean;
  instructions: string; generationSettings: WorkflowGenerationSettings; localReferences: boolean;
  talkingReferenceId?: string | null; referenceInstructions?: string;
  talkingHeadAutoReferenceId?: string | null;
  talkingHeadAutoSound?: boolean;
  talkingHeadDeliveryStyle?: string;
  talkingHeadAvatarMode?: "full" | "talk_demo" | "sandwich" | "cutout";
  talkingHeadVoiceId?: string;
  talkingHeadVoiceSpeed?: number;
  talkingHeadCutoutLayout?: "bottom_right_fixed" | "bottom_left_fixed" | "center_to_bottom_left" | "corner_hop" | "bottom_center_fixed";
  talkingHeadCutoutOutline?: boolean;
  talkingHeadCutoutStyle?: "talking" | "silent_reaction";
  talkingHeadReactionMotionPrompt?: string;
  talkingHeadReactionDurationSeconds?: number;
  talkingHeadCutoutEndsAtSplit?: boolean;
  talkingHeadUsePairedAudio?: boolean;
  talkingHeadTextOverlayBeats?: Array<{
    startSec: number;
    endSec: number;
    text: string;
    position?: "top" | "middle" | "bottom";
  }>;
  talkingHeadTargetDuration?: 10 | 15 | 20 | 30;
  talkingHeadDemoDuration?: 5 | 10 | 15 | 20 | 30;
  talkingHeadDemoAudioMode?: "voiceover" | "original";
  talkingHeadSourceAudioMode?: "custom_script" | "original_sound";
  talkingHeadDemoNotes?: string;
  talkingHeadSceneSetting?: "influencer_photo" | "bedroom" | "car" | "desk" | "cafe" | "outdoor";
  talkingHeadFromScratch?: boolean;
  talkingHeadBurnCaptions?: boolean;
  talkingHeadCaptionStyle?: "clean" | "bold-box" | "active-word";
  talkingHeadDemoScript?: string;
  talkingHeadOutroScript?: string;
  talkingHeadBackgroundMedia?: WorkflowSessionBackgroundMediaItem[];
  talkingHeadScriptVariants?: Array<{
    label: string;
    angle: string;
    hookScript: string;
    demoScript?: string;
    outroScript?: string;
    deliveryStyle?: string;
    beatLines?: string[];
  }>;
  talkingHeadActiveVariantIndex?: number;
  talkingHeadGenerateAllVariants?: boolean;
  talkingHeadScriptMode?: boolean;
  talkingHeadScriptReviewed?: boolean;
  talkingHeadScriptSource?: string;
  talkingHeadRemixDirections?: { frameAssetId: string; text: string };
  timelineBlocks?: ExploreTimelineBlock[];
  imageOverlays?: ExploreImageOverlay[];
  options: WorkflowSessionOptions; scheduleDraft: WorkflowScheduleDraft;
};
export type WorkflowSessionMediaRole = "source" | "demo" | "demoAudio";
export type WorkflowSessionAssets = { source: MediaAsset | null; demo: MediaAsset | null; demoAudio: MediaAsset | null };
export type WorkflowSessionProblems = Partial<Record<WorkflowSessionMediaRole, string>>;
export const WORKFLOW_SESSION_STORAGE_VERSION = 1;
const MAX_SESSION_BYTES = 512 * 1024;
const keys = ["version", "ownerId", "kind", "section", "sourceMode", "sourceAssetId", "generatedAssetId", "generatedSelectionCleared", "demoAssetId", "demoAudioAssetId", "demoAudioPlayback", "demoFraming", "pendingSource", "pendingDemo", "pendingDemoAudio", "instructions", "generationSettings", "localReferences", "options", "scheduleDraft", "talkingReferenceId", "talkingHeadAutoReferenceId", "talkingHeadAutoSound", "talkingHeadDeliveryStyle", "talkingHeadAvatarMode", "talkingHeadVoiceId", "talkingHeadVoiceSpeed", "talkingHeadCutoutLayout", "talkingHeadCutoutOutline", "talkingHeadCutoutStyle", "talkingHeadReactionMotionPrompt", "talkingHeadReactionDurationSeconds", "talkingHeadCutoutEndsAtSplit", "talkingHeadUsePairedAudio", "talkingHeadTextOverlayBeats", "talkingHeadTargetDuration", "talkingHeadDemoDuration", "talkingHeadDemoAudioMode", "talkingHeadSourceAudioMode", "talkingHeadDemoNotes", "talkingHeadSceneSetting", "talkingHeadFromScratch", "talkingHeadBurnCaptions", "talkingHeadCaptionStyle", "talkingHeadDemoScript", "talkingHeadOutroScript", "talkingHeadBackgroundMedia", "talkingHeadScriptVariants", "talkingHeadActiveVariantIndex", "talkingHeadGenerateAllVariants", "referenceInstructions", "talkingHeadScriptMode", "talkingHeadScriptReviewed", "talkingHeadScriptSource", "talkingHeadRemixDirections", "timelineBlocks", "imageOverlays"];
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const fields = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).every(key => allowed.includes(key));
const invalid = () => new Error("This saved workflow could not be verified. Retry recovery or reset the saved workflow; its generation and scheduling requests are kept separately.");
const assetId = (value: unknown) => value === null ? null : isExploreUuid(value) ? value.toLowerCase() : (() => { throw invalid(); })();

export type WorkflowSessionScope = "hook" | "cutout";

export function workflowSessionStorageKey(ownerId: string, scope: WorkflowSessionScope = "hook"): string {
  return `ugc-explore:workflow-session:v1:${encodeURIComponent(ownerId)}:${scope}`;
}
export function createWorkflowSession(ownerId: string, settings = createWorkflowGenerationSettings()): WorkflowSession {
  return { version: 1, ownerId, kind: "hook", section: "create", sourceMode: "generate", sourceAssetId: null, generatedAssetId: null, generatedSelectionCleared: false,
    demoAssetId: null, demoAudioAssetId: null, demoAudioPlayback: "once", demoFraming: null,
    pendingSource: false, pendingDemo: false, pendingDemoAudio: false, instructions: "", generationSettings: settings, localReferences: false,
    options: { subtitles: false, style: "clean", backgroundMusic: false, backgroundVolume: .2, backgroundScope: "whole", placement: "bottom" },
    scheduleDraft: { platform: "", caption: "", date: "", time: "", connectionId: "" } };
}
export function parseWorkflowSession(value: unknown, ownerId: string): WorkflowSession {
  if (!object(value) || !fields(value, keys) || value.version !== 1 || value.ownerId !== ownerId || value.kind !== "hook" ||
      !["create", "edit", "schedule"].includes(String(value.section)) || !["generate", "upload", "assets"].includes(String(value.sourceMode)) ||
      !["once", "repeat"].includes(String(value.demoAudioPlayback)) ||
      [value.pendingSource, value.pendingDemo, value.pendingDemoAudio, value.localReferences, value.generatedSelectionCleared].some(field => typeof field !== "boolean") ||
      typeof value.instructions !== "string" || value.instructions.length > 20_000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value.instructions) ||
      !object(value.generationSettings) || !fields(value.generationSettings, ["model", "duration", "quantity", "resolution", "aspectRatio"]) ||
      !object(value.options) || !fields(value.options, ["subtitles", "style", "backgroundMusic", "backgroundAssetId", "backgroundPlayback", "backgroundVolume", "backgroundScope", "placement", "corrections"]) ||
      typeof value.options.subtitles !== "boolean" || typeof value.options.backgroundMusic !== "boolean" ||
      !EXPLORE_FINISH_STYLES.includes(value.options.style as ExploreFinishStyle) ||
      value.options.placement !== undefined && !["bottom", "middle", "top"].includes(String(value.options.placement)) ||
      value.options.backgroundPlayback !== undefined && !["once", "repeat"].includes(String(value.options.backgroundPlayback)) ||
      value.options.backgroundVolume !== undefined && (typeof value.options.backgroundVolume !== "number" || !Number.isFinite(value.options.backgroundVolume) || value.options.backgroundVolume < 0 || value.options.backgroundVolume > 1) ||
      value.options.backgroundScope !== undefined && value.options.backgroundScope !== "whole" && value.options.backgroundScope !== "demo") throw invalid();
  const scheduleDraft = readFormatScheduleDraft(JSON.stringify({ version: 1, key: "workflow-session", draft: value.scheduleDraft }), "workflow-session");
  if (value.talkingReferenceId !== undefined && value.talkingReferenceId !== null && (typeof value.talkingReferenceId !== "string" || !/^[a-z0-9][a-z0-9_-]{1,79}$/.test(value.talkingReferenceId))) throw invalid();
  if (value.talkingHeadAutoReferenceId !== undefined && value.talkingHeadAutoReferenceId !== null && (typeof value.talkingHeadAutoReferenceId !== "string" || !/^[a-z0-9][a-z0-9_-]{1,79}$/.test(value.talkingHeadAutoReferenceId))) throw invalid();
  if (value.talkingHeadAutoSound !== undefined && typeof value.talkingHeadAutoSound !== "boolean") throw invalid();
  if (value.talkingHeadDeliveryStyle !== undefined && (typeof value.talkingHeadDeliveryStyle !== "string" || value.talkingHeadDeliveryStyle.length > 240 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value.talkingHeadDeliveryStyle))) throw invalid();
  if (value.talkingHeadAvatarMode !== undefined && !["full", "talk_demo", "sandwich", "cutout"].includes(String(value.talkingHeadAvatarMode))) throw invalid();
  if (value.talkingHeadVoiceId !== undefined && (typeof value.talkingHeadVoiceId !== "string" || (value.talkingHeadVoiceId !== "" && !/^[\w-]{1,100}$/.test(value.talkingHeadVoiceId)))) throw invalid();
  if (value.talkingHeadVoiceSpeed !== undefined && (typeof value.talkingHeadVoiceSpeed !== "number" || !Number.isFinite(value.talkingHeadVoiceSpeed) || value.talkingHeadVoiceSpeed < 0.8 || value.talkingHeadVoiceSpeed > 1.2)) throw invalid();
  if (value.talkingHeadCutoutLayout !== undefined && !["bottom_right_fixed", "bottom_left_fixed", "center_to_bottom_left", "corner_hop", "bottom_center_fixed"].includes(String(value.talkingHeadCutoutLayout))) throw invalid();
  if (value.talkingHeadCutoutOutline !== undefined && typeof value.talkingHeadCutoutOutline !== "boolean") throw invalid();
  if (value.talkingHeadCutoutStyle !== undefined && value.talkingHeadCutoutStyle !== "talking" && value.talkingHeadCutoutStyle !== "silent_reaction") throw invalid();
  if (value.talkingHeadReactionMotionPrompt !== undefined && (typeof value.talkingHeadReactionMotionPrompt !== "string" || value.talkingHeadReactionMotionPrompt.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value.talkingHeadReactionMotionPrompt))) throw invalid();
  if (value.talkingHeadReactionDurationSeconds !== undefined && (typeof value.talkingHeadReactionDurationSeconds !== "number" || !Number.isFinite(value.talkingHeadReactionDurationSeconds) || value.talkingHeadReactionDurationSeconds < 1.5 || value.talkingHeadReactionDurationSeconds > 6)) throw invalid();
  if (value.talkingHeadCutoutEndsAtSplit !== undefined && typeof value.talkingHeadCutoutEndsAtSplit !== "boolean") throw invalid();
  if (value.talkingHeadUsePairedAudio !== undefined && typeof value.talkingHeadUsePairedAudio !== "boolean") throw invalid();
  let talkingHeadTextOverlayBeats: WorkflowSession["talkingHeadTextOverlayBeats"];
  if (value.talkingHeadTextOverlayBeats !== undefined) {
    if (!Array.isArray(value.talkingHeadTextOverlayBeats) || value.talkingHeadTextOverlayBeats.length > 10) throw invalid();
    const controlChars = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u;
    const parsedBeats: NonNullable<WorkflowSession["talkingHeadTextOverlayBeats"]> = [];
    for (const item of value.talkingHeadTextOverlayBeats) {
      if (!object(item) || !fields(item, ["startSec", "endSec", "text", "position"])) throw invalid();
      if (typeof item.startSec !== "number" || !Number.isFinite(item.startSec) || item.startSec < 0) throw invalid();
      if (typeof item.endSec !== "number" || !Number.isFinite(item.endSec) || item.endSec <= item.startSec || item.endSec > 30) throw invalid();
      if (typeof item.text !== "string" || item.text.length > 120 || controlChars.test(item.text)) throw invalid();
      if (item.position !== undefined && item.position !== "top" && item.position !== "middle" && item.position !== "bottom") throw invalid();
      parsedBeats.push({
        startSec: item.startSec,
        endSec: item.endSec,
        text: item.text,
        ...(item.position !== undefined ? { position: item.position } : {}),
      });
    }
    if (parsedBeats.length > 0) talkingHeadTextOverlayBeats = parsedBeats;
  }
  if (value.talkingHeadTargetDuration !== undefined && value.talkingHeadTargetDuration !== 10 && value.talkingHeadTargetDuration !== 15 && value.talkingHeadTargetDuration !== 20 && value.talkingHeadTargetDuration !== 30) throw invalid();
  if (value.talkingHeadDemoDuration !== undefined && ![5, 10, 15, 20, 30].includes(Number(value.talkingHeadDemoDuration))) throw invalid();
  if (value.talkingHeadDemoAudioMode !== undefined && value.talkingHeadDemoAudioMode !== "voiceover" && value.talkingHeadDemoAudioMode !== "original") throw invalid();
  if (value.talkingHeadSourceAudioMode !== undefined && value.talkingHeadSourceAudioMode !== "custom_script" && value.talkingHeadSourceAudioMode !== "original_sound") throw invalid();
  if (value.talkingHeadDemoNotes !== undefined && (typeof value.talkingHeadDemoNotes !== "string" || value.talkingHeadDemoNotes.length > 600 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value.talkingHeadDemoNotes))) throw invalid();
  if (value.talkingHeadSceneSetting !== undefined && !["influencer_photo", "bedroom", "car", "desk", "cafe", "outdoor"].includes(String(value.talkingHeadSceneSetting))) throw invalid();
  if (value.talkingHeadFromScratch !== undefined && typeof value.talkingHeadFromScratch !== "boolean") throw invalid();
  if (value.talkingHeadBurnCaptions !== undefined && typeof value.talkingHeadBurnCaptions !== "boolean") throw invalid();
  if (value.talkingHeadCaptionStyle !== undefined && !["clean", "bold-box", "active-word"].includes(String(value.talkingHeadCaptionStyle))) throw invalid();
  if (value.talkingHeadDemoScript !== undefined && (typeof value.talkingHeadDemoScript !== "string" || value.talkingHeadDemoScript.length > 3000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value.talkingHeadDemoScript))) throw invalid();
  if (value.talkingHeadOutroScript !== undefined && (typeof value.talkingHeadOutroScript !== "string" || value.talkingHeadOutroScript.length > 3000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value.talkingHeadOutroScript))) throw invalid();
  let talkingHeadBackgroundMedia: WorkflowSession["talkingHeadBackgroundMedia"];
  if (value.talkingHeadBackgroundMedia !== undefined) {
    if (!Array.isArray(value.talkingHeadBackgroundMedia) || value.talkingHeadBackgroundMedia.length > 18) throw invalid();
    const controlChars = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u;
    const parsedBg: WorkflowSessionBackgroundMediaItem[] = [];
    for (const item of value.talkingHeadBackgroundMedia) {
      if (!object(item) || !fields(item, ["id", "assetId", "url", "kind", "name", "durationSeconds", "trimStartSec", "trimEndSec", "playbackSpeed", "scriptLine"])) throw invalid();
      if (!isExploreUuid(item.assetId)) throw invalid();
      if (
        typeof item.url !== "string" ||
        !(item.url.startsWith("https://") || (item.url.startsWith("/") && !item.url.startsWith("//"))) ||
        item.url.length > 2048 ||
        controlChars.test(item.url)
      ) throw invalid();
      if (item.kind !== "image" && item.kind !== "video") throw invalid();
      if (typeof item.name !== "string" || item.name.length > 260 || controlChars.test(item.name)) throw invalid();
      if (item.id !== undefined && (typeof item.id !== "string" || item.id.length < 1 || item.id.length > 128 || controlChars.test(item.id))) throw invalid();
      if (item.durationSeconds !== undefined && (typeof item.durationSeconds !== "number" || !Number.isFinite(item.durationSeconds) || item.durationSeconds <= 0 || item.durationSeconds > 60)) throw invalid();
      if (item.trimStartSec !== undefined && (item.kind !== "video" || typeof item.trimStartSec !== "number" || !Number.isFinite(item.trimStartSec) || item.trimStartSec < 0 || item.trimStartSec > 60)) throw invalid();
      if (item.trimEndSec !== undefined && (item.kind !== "video" || typeof item.trimEndSec !== "number" || !Number.isFinite(item.trimEndSec) || item.trimEndSec <= 0 || item.trimEndSec > 60.1)) throw invalid();
      if (typeof item.trimStartSec === "number" && typeof item.trimEndSec === "number" && item.trimEndSec <= item.trimStartSec) throw invalid();
      if (item.playbackSpeed !== undefined && (item.kind !== "video" || (item.playbackSpeed !== 1 && item.playbackSpeed !== 1.25 && item.playbackSpeed !== 1.5 && item.playbackSpeed !== 2))) throw invalid();
      if (item.scriptLine !== undefined && (typeof item.scriptLine !== "string" || item.scriptLine.length > 300 || controlChars.test(item.scriptLine))) throw invalid();
      parsedBg.push({
        ...(item.id !== undefined ? { id: item.id } : {}),
        assetId: item.assetId.toLowerCase(),
        url: item.url,
        kind: item.kind,
        name: item.name,
        ...(item.durationSeconds !== undefined ? { durationSeconds: item.durationSeconds } : {}),
        ...(item.trimStartSec !== undefined ? { trimStartSec: item.trimStartSec } : {}),
        ...(item.trimEndSec !== undefined ? { trimEndSec: item.trimEndSec } : {}),
        ...(item.playbackSpeed !== undefined && item.playbackSpeed !== 1 ? { playbackSpeed: item.playbackSpeed } : {}),
        ...(item.scriptLine !== undefined ? { scriptLine: item.scriptLine } : {}),
      });
    }
    if (parsedBg.length > 0) talkingHeadBackgroundMedia = parsedBg;
  }
  let talkingHeadScriptVariants: WorkflowSession["talkingHeadScriptVariants"];
  if (value.talkingHeadScriptVariants !== undefined) {
    if (!Array.isArray(value.talkingHeadScriptVariants) || value.talkingHeadScriptVariants.length > 4) throw invalid();
    const controlChars = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u;
    const parsedVariants: NonNullable<WorkflowSession["talkingHeadScriptVariants"]> = [];
    for (const item of value.talkingHeadScriptVariants) {
      if (!object(item) || !fields(item, ["label", "angle", "hookScript", "demoScript", "outroScript", "deliveryStyle", "beatLines"])) throw invalid();
      if (typeof item.label !== "string" || item.label.length > 80 || controlChars.test(item.label)) throw invalid();
      if (typeof item.angle !== "string" || item.angle.length > 160 || controlChars.test(item.angle)) throw invalid();
      if (typeof item.hookScript !== "string" || item.hookScript.length > 3000 || controlChars.test(item.hookScript)) throw invalid();
      if (item.demoScript !== undefined && (typeof item.demoScript !== "string" || item.demoScript.length > 3000 || controlChars.test(item.demoScript))) throw invalid();
      if (item.outroScript !== undefined && (typeof item.outroScript !== "string" || item.outroScript.length > 3000 || controlChars.test(item.outroScript))) throw invalid();
      if (item.deliveryStyle !== undefined && (typeof item.deliveryStyle !== "string" || item.deliveryStyle.length > 240 || controlChars.test(item.deliveryStyle))) throw invalid();
      let beatLines: string[] | undefined;
      if (item.beatLines !== undefined) {
        if (!Array.isArray(item.beatLines) || item.beatLines.length > 18) throw invalid();
        beatLines = [];
        for (const line of item.beatLines) {
          if (typeof line !== "string" || line.length > 300 || controlChars.test(line)) throw invalid();
          beatLines.push(line);
        }
      }
      parsedVariants.push({
        label: item.label,
        angle: item.angle,
        hookScript: item.hookScript,
        ...(item.demoScript !== undefined ? { demoScript: item.demoScript } : {}),
        ...(item.outroScript !== undefined ? { outroScript: item.outroScript } : {}),
        ...(item.deliveryStyle !== undefined ? { deliveryStyle: item.deliveryStyle } : {}),
        ...(beatLines ? { beatLines } : {}),
      });
    }
    if (parsedVariants.length > 0) talkingHeadScriptVariants = parsedVariants;
  }
  if (value.talkingHeadActiveVariantIndex !== undefined && (typeof value.talkingHeadActiveVariantIndex !== "number" || !Number.isInteger(value.talkingHeadActiveVariantIndex) || value.talkingHeadActiveVariantIndex < 0 || value.talkingHeadActiveVariantIndex > 3)) throw invalid();
  if (value.talkingHeadGenerateAllVariants !== undefined && typeof value.talkingHeadGenerateAllVariants !== "boolean") throw invalid();
  if (value.referenceInstructions !== undefined && (typeof value.referenceInstructions !== "string" || value.referenceInstructions.length > 8000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value.referenceInstructions))) throw invalid();
  if (!scheduleDraft) throw invalid();
  if (value.talkingHeadScriptMode !== undefined && typeof value.talkingHeadScriptMode !== "boolean") throw invalid();
  if (value.talkingHeadScriptReviewed !== undefined && typeof value.talkingHeadScriptReviewed !== "boolean") throw invalid();
  const scriptSource = value.talkingHeadScriptSource;
  if (scriptSource !== undefined && (typeof scriptSource !== "string" ||
      !(/^talking-[a-z0-9-]{1,80}:[a-f0-9]{64}$/u.test(scriptSource) || scriptSource.startsWith("upload:") && isExploreUuid(scriptSource.slice(7))))) throw invalid();
  let talkingHeadRemixDirections: WorkflowSession["talkingHeadRemixDirections"];
  if (value.talkingHeadRemixDirections !== undefined) {
    const directions = value.talkingHeadRemixDirections;
    if (!object(directions) || !fields(directions, ["frameAssetId", "text"]) || !isExploreUuid(directions.frameAssetId) ||
        typeof directions.text !== "string" || directions.text.length > 8000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(directions.text)) throw invalid();
    talkingHeadRemixDirections = { frameAssetId: directions.frameAssetId.toLowerCase(), text: directions.text };
  }
  // Model availability may change between visits; retain supported settings atomically.
  const generationSettings = normalizeWorkflowGenerationSettings(value.generationSettings as Partial<WorkflowGenerationSettings>);
  const demoAssetId = assetId(value.demoAssetId), demoAudioAssetId = assetId(value.demoAudioAssetId);
  if (demoAudioAssetId && !demoAssetId) throw invalid();
  let demoFraming: WorkflowSession["demoFraming"] = null;
  if (value.demoFraming !== null) {
    if (!object(value.demoFraming) || !fields(value.demoFraming, ["frame", "aspect"]) || typeof value.demoFraming.aspect !== "number" || !Number.isFinite(value.demoFraming.aspect) || value.demoFraming.aspect <= 0 || !demoAssetId) throw invalid();
    demoFraming = { frame: parseDemoFraming(value.demoFraming.frame), aspect: value.demoFraming.aspect };
  }
  const timelineBlocks = value.timelineBlocks !== undefined ? parseExploreTimelineBlocks(value.timelineBlocks, Boolean(demoAssetId)) : undefined;
  const imageOverlays = value.imageOverlays !== undefined ? parseExploreImageOverlays(value.imageOverlays) : undefined;
  const options: WorkflowSessionOptions = { subtitles: value.options.subtitles, style: value.options.style as ExploreFinishStyle,
    backgroundMusic: value.options.backgroundMusic, placement: (value.options.placement ?? "bottom") as WorkflowSessionOptions["placement"],
    ...(value.options.backgroundAssetId !== undefined ? { backgroundAssetId: assetId(value.options.backgroundAssetId) } : {}),
    ...(value.options.backgroundPlayback !== undefined ? { backgroundPlayback: value.options.backgroundPlayback as "once" | "repeat" } : {}),
    ...(value.options.backgroundVolume !== undefined ? { backgroundVolume: value.options.backgroundVolume as number } : {}),
    ...(value.options.backgroundScope !== undefined ? { backgroundScope: value.options.backgroundScope as "whole" | "demo" } : {}),
    ...(value.options.corrections !== undefined ? { corrections: parseSubtitleCorrections(value.options.corrections) } : {}) };
  return { version: 1, ownerId, kind: "hook", section: value.section as WorkflowSession["section"], sourceMode: value.sourceMode as WorkflowVideoMode,
    sourceAssetId: assetId(value.sourceAssetId), generatedAssetId: assetId(value.generatedAssetId), generatedSelectionCleared: value.generatedSelectionCleared as boolean, demoAssetId, demoAudioAssetId,
    demoAudioPlayback: demoAudioAssetId ? value.demoAudioPlayback as "once" | "repeat" : "once", demoFraming,
    pendingSource: value.pendingSource as boolean, pendingDemo: value.pendingDemo as boolean, pendingDemoAudio: value.pendingDemoAudio as boolean,
    instructions: value.instructions, generationSettings, localReferences: value.localReferences as boolean, options, scheduleDraft,
    ...(value.talkingReferenceId !== undefined ? { talkingReferenceId: value.talkingReferenceId as string | null } : {}),
    ...(value.talkingHeadAutoReferenceId !== undefined ? { talkingHeadAutoReferenceId: value.talkingHeadAutoReferenceId as string | null } : {}),
    ...(value.talkingHeadAutoSound !== undefined ? { talkingHeadAutoSound: value.talkingHeadAutoSound as boolean } : {}),
    ...(value.talkingHeadDeliveryStyle !== undefined ? { talkingHeadDeliveryStyle: value.talkingHeadDeliveryStyle as string } : {}),
    ...(value.talkingHeadAvatarMode !== undefined ? { talkingHeadAvatarMode: value.talkingHeadAvatarMode as WorkflowSession["talkingHeadAvatarMode"] } : {}),
    ...(value.talkingHeadVoiceId !== undefined ? { talkingHeadVoiceId: value.talkingHeadVoiceId as string } : {}),
    ...(value.talkingHeadVoiceSpeed !== undefined ? { talkingHeadVoiceSpeed: value.talkingHeadVoiceSpeed as number } : {}),
    ...(value.talkingHeadCutoutLayout !== undefined ? { talkingHeadCutoutLayout: value.talkingHeadCutoutLayout as WorkflowSession["talkingHeadCutoutLayout"] } : {}),
    ...(value.talkingHeadCutoutOutline !== undefined ? { talkingHeadCutoutOutline: value.talkingHeadCutoutOutline as boolean } : {}),
    ...(value.talkingHeadCutoutStyle !== undefined ? { talkingHeadCutoutStyle: value.talkingHeadCutoutStyle as WorkflowSession["talkingHeadCutoutStyle"] } : {}),
    ...(value.talkingHeadReactionMotionPrompt !== undefined ? { talkingHeadReactionMotionPrompt: value.talkingHeadReactionMotionPrompt as string } : {}),
    ...(value.talkingHeadReactionDurationSeconds !== undefined ? { talkingHeadReactionDurationSeconds: value.talkingHeadReactionDurationSeconds as number } : {}),
    ...(value.talkingHeadCutoutEndsAtSplit !== undefined ? { talkingHeadCutoutEndsAtSplit: value.talkingHeadCutoutEndsAtSplit as boolean } : {}),
    ...(value.talkingHeadUsePairedAudio !== undefined ? { talkingHeadUsePairedAudio: value.talkingHeadUsePairedAudio as boolean } : {}),
    ...(talkingHeadTextOverlayBeats ? { talkingHeadTextOverlayBeats } : {}),
    ...(value.talkingHeadTargetDuration !== undefined ? { talkingHeadTargetDuration: value.talkingHeadTargetDuration as WorkflowSession["talkingHeadTargetDuration"] } : {}),
    ...(value.talkingHeadDemoDuration !== undefined ? { talkingHeadDemoDuration: value.talkingHeadDemoDuration as WorkflowSession["talkingHeadDemoDuration"] } : {}),
    ...(value.talkingHeadDemoAudioMode !== undefined ? { talkingHeadDemoAudioMode: value.talkingHeadDemoAudioMode as WorkflowSession["talkingHeadDemoAudioMode"] } : {}),
    ...(value.talkingHeadSourceAudioMode !== undefined ? { talkingHeadSourceAudioMode: value.talkingHeadSourceAudioMode as WorkflowSession["talkingHeadSourceAudioMode"] } : {}),
    ...(value.talkingHeadDemoNotes !== undefined ? { talkingHeadDemoNotes: value.talkingHeadDemoNotes as string } : {}),
    ...(value.talkingHeadSceneSetting !== undefined ? { talkingHeadSceneSetting: value.talkingHeadSceneSetting as WorkflowSession["talkingHeadSceneSetting"] } : {}),
    ...(value.talkingHeadFromScratch !== undefined ? { talkingHeadFromScratch: value.talkingHeadFromScratch as boolean } : {}),
    ...(value.talkingHeadBurnCaptions !== undefined ? { talkingHeadBurnCaptions: value.talkingHeadBurnCaptions as boolean } : {}),
    ...(value.talkingHeadCaptionStyle !== undefined ? { talkingHeadCaptionStyle: value.talkingHeadCaptionStyle as WorkflowSession["talkingHeadCaptionStyle"] } : {}),
    ...(value.talkingHeadDemoScript !== undefined ? { talkingHeadDemoScript: value.talkingHeadDemoScript as string } : {}),
    ...(value.talkingHeadOutroScript !== undefined ? { talkingHeadOutroScript: value.talkingHeadOutroScript as string } : {}),
    ...(talkingHeadBackgroundMedia ? { talkingHeadBackgroundMedia } : {}),
    ...(talkingHeadScriptVariants ? { talkingHeadScriptVariants } : {}),
    ...(value.talkingHeadActiveVariantIndex !== undefined ? { talkingHeadActiveVariantIndex: value.talkingHeadActiveVariantIndex as number } : {}),
    ...(value.talkingHeadGenerateAllVariants !== undefined ? { talkingHeadGenerateAllVariants: value.talkingHeadGenerateAllVariants as boolean } : {}),
    ...(value.referenceInstructions !== undefined ? { referenceInstructions: value.referenceInstructions as string } : {}),
    ...(value.talkingHeadScriptMode !== undefined ? { talkingHeadScriptMode: value.talkingHeadScriptMode as boolean } : {}),
    ...(value.talkingHeadScriptReviewed !== undefined ? { talkingHeadScriptReviewed: value.talkingHeadScriptReviewed as boolean } : {}),
    ...(scriptSource !== undefined ? { talkingHeadScriptSource: scriptSource } : {}),
    ...(talkingHeadRemixDirections ? { talkingHeadRemixDirections } : {}),
    ...(timelineBlocks?.length ? { timelineBlocks } : {}),
    ...(imageOverlays?.length ? { imageOverlays } : {}) };
}
export function readWorkflowSession(raw: string | null, ownerId: string): WorkflowSession | null {
  if (raw === null) return null;
  if (!raw || raw.length > MAX_SESSION_BYTES) throw invalid();
  try { return parseWorkflowSession(JSON.parse(raw), ownerId); } catch { throw invalid(); }
}
export function serializeWorkflowSession(session: WorkflowSession): string {
  const raw = JSON.stringify(parseWorkflowSession(session, session.ownerId));
  if (raw.length > MAX_SESSION_BYTES) throw invalid();
  return raw;
}
export function workflowSessionOpeningId(session: WorkflowSession): string | null {
  return session.sourceMode === "generate" ? session.generatedAssetId : session.sourceAssetId;
}
export function workflowSessionAssetError(asset: MediaAsset, id: string, role: WorkflowSessionMediaRole): string | null {
  if (asset.id !== id || !asset.url.startsWith("https://")) return "The saved media could not be verified.";
  if (role === "demoAudio") return asset.status !== "ready" || asset.collection !== "audio" || !asset.mimeType.startsWith("audio/") || asset.durationSeconds === null || !Number.isFinite(asset.durationSeconds) || asset.durationSeconds <= 0 || asset.durationSeconds > 600 ? "Choose ready demo audio up to 10 minutes long." : null;
  return workflowSourceVideoError(asset) ?? (asset.durationSeconds !== null && asset.durationSeconds < 1 ? "Choose a video at least one second long." : null);
}
/** Reads only. A missing selection remains explicit and cannot fall back to another result. */
export async function restoreWorkflowSessionAssets(session: WorkflowSession, load: (id: string) => Promise<MediaAsset>, assertActive: () => void = () => {}) {
  const assets: WorkflowSessionAssets = { source: null, demo: null, demoAudio: null };
  const problems: WorkflowSessionProblems = {};
  const roles: [WorkflowSessionMediaRole, string | null][] = [["source", workflowSessionOpeningId(session)], ["demo", session.demoAssetId], ["demoAudio", session.demoAudioAssetId]];
  const reads = new Map<string, Promise<MediaAsset>>();
  const results = await Promise.allSettled(roles.map(async ([role, id]) => {
    if (!id) return;
    let request = reads.get(id); if (!request) { request = load(id); reads.set(id, request); }
    const asset = await request; assertActive();
    const problem = workflowSessionAssetError(asset, id, role);
    if (problem) throw new Error(problem);
    if (role === "source" && session.sourceMode === "generate" && asset.sourceType !== "generated_video") throw new Error("Choose a generated video for this saved result.");
    return { role, asset };
  }));
  assertActive();
  results.forEach((result, index) => {
    const role = roles[index][0];
    if (result.status === "fulfilled" && result.value) assets[role] = result.value.asset;
    else if (result.status === "rejected") problems[role] = `Your saved ${role === "source" ? "talking-head video" : role === "demo" ? "demo video" : "demo audio"} is unavailable. Retry recovery or choose a replacement.`;
  });
  if (session.pendingSource) problems.source = "Your last video selection was interrupted. Choose it again or remove it before preparing the video.";
  if (session.pendingDemo) problems.demo = "Your last demo upload was interrupted. Choose it again or remove the demo before preparing the video.";
  if (session.pendingDemoAudio) problems.demoAudio = "Your last demo audio upload was interrupted. Choose it again or remove the audio before preparing the video.";
  return { assets, problems };
}
