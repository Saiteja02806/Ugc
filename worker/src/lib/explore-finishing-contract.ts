/** Shared, serializable contract. Clients submit owned asset IDs, never URLs or storage keys. */
import { parseExploreFormatEdit } from "./explore-format-edit.ts";
import { parseSubtitleCorrections, type SubtitleCorrection } from "../subtitles/corrections.ts";
import { SubtitleError, validateTranscript, type SubtitleTranscript } from "../subtitles/contracts.ts";
export const EXPLORE_FINISH_VERSION = 1;
export const EXPLORE_RENDER_VERSION = "explore-finish-v2";
export const DEMO_FRAMING_RENDER_VERSION = "explore-finish-pan-v2";
export const EXPLORE_COMPOSITION_RENDER_VERSION = "explore-clip-composition-v1";
export const EXPLORE_BLOCK_COMPOSITION_RENDER_VERSION = "explore-block-composition-v1";
export const MAX_EXPLORE_TIMELINE_BLOCKS = 8;
export const MAX_EXPLORE_IMAGE_OVERLAYS = 6;
export const EXPLORE_IMAGE_BLOCK_MOTIONS = ["none", "zoom_in", "zoom_out"] as const;
export type ExploreImageBlockMotion = (typeof EXPLORE_IMAGE_BLOCK_MOTIONS)[number];
export type ExploreTimelineBlock =
  | { kind: "opening" }
  | { kind: "demo" }
  | { kind: "video"; assetId: string; muteOriginalAudio?: boolean }
  | { kind: "image"; assetId: string; durationMs: number; motion?: ExploreImageBlockMotion };
export const EXPLORE_IMAGE_OVERLAY_PLACEMENTS = [
  "top_center",
  "center",
  "top_right",
  "top_left",
  "bottom_center",
  "fullscreen_cutaway",
] as const;
export type ExploreImageOverlayPlacement = (typeof EXPLORE_IMAGE_OVERLAY_PLACEMENTS)[number];
export type ExploreImageOverlay = {
  assetId: string;
  /** Optional media kind; omitted for images so legacy fingerprints stay byte-identical. */
  mediaKind?: "image" | "video";
  startMs: number;
  endMs: number;
  placement: ExploreImageOverlayPlacement;
  widthFraction: number;
  x?: number;
  y?: number;
  roundedCorners?: boolean;
};
/** An immutable edit snapshot for both clips, processed in one owned worker job. */
export type ExploreClipComposition = {
  version: 1;
  sourceEditing: import("./explore-format-edit.js").ExploreFormatEdit | null;
  demoEditing: import("./explore-format-edit.js").ExploreFormatEdit | null;
  sourceAudioAssetId: string | null;
  sourceAudioPlayback: "once" | "repeat";
};
export const MAX_DEMO_FRAMING_POINTS = 512;
/** Fixed-size viewport; timestamps are relative to the DEMO, not the opening. */
export type DemoFramingPoint = [timeMs: number, x: number, y: number];
export type DemoFraming = { version: 1; width: number; height: number; points: DemoFramingPoint[] };
import { SUBTITLE_STYLES } from "../subtitles/styles.ts";
export const EXPLORE_FINISH_STYLES = SUBTITLE_STYLES;
export type ExploreFinishStyle = (typeof EXPLORE_FINISH_STYLES)[number];
export type ExploreFinishDraft = {
  version: 1;
  kind: "hook" | "phone";
  sourceAssetId: string;
  demoAssetId: string | null;
  demoAudioAssetId: string | null;
  demoAudioPlayback: "once" | "repeat";
  backgroundAssetId: string | null;
  backgroundPlayback: "once" | "repeat";
  backgroundVolume?: number;
  backgroundScope?: "whole" | "demo";
  demoFraming?: DemoFraming;
  /** Crop/pan the sole clip after its independent trim/text/audio preparation. */
  sourceFraming?: DemoFraming;
  editing?: import("./explore-format-edit.js").ExploreFormatEdit;
  composition?: ExploreClipComposition;
  /** Ordered sequence of blocks when the user inserts extra videos or screenshot cards. */
  blocks?: ExploreTimelineBlock[];
  /** Timed floating screenshot pop-ups / full-screen cutaways composited under captions. */
  imageOverlays?: ExploreImageOverlay[];
  /** Explicit caption generation saves speech only; it never creates a publishing asset. */
  captionPreview?: true;
  subtitles: { language: "en"; style: ExploreFinishStyle; placement?: "bottom" | "middle" | "top"; version?: 2; corrections?: SubtitleCorrection[] } | null;
};
export function hasExploreVisualComposition(draft: Pick<ExploreFinishDraft, "blocks" | "imageOverlays">) {
  return Boolean(draft.blocks?.length || draft.imageOverlays?.length);
}
export type ExploreFinishReceipt = {
  user_id: string; request_key: string; fingerprint: string; draft: ExploreFinishDraft;
  job_id: string; output_asset_id: string; status: "queued" | "completed" | "uncertain";
  transcript?: SubtitleTranscript;
  /** Retain the authoritative saved speech timeline when a receipt is parsed again. */
  speech_duration_ms?: number;
};
export class ExploreFinishError extends Error {
  constructor(message: string, public readonly status = 400, public readonly code = "explore_finish_invalid") { super(message); }
}
export const isExploreUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
function object(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ExploreFinishError("Choose a valid video finishing draft.");
  return value as Record<string, unknown>;
}
function asset(value: unknown, optional = true) {
  if (optional && value === null) return null;
  if (!isExploreUuid(value)) throw new ExploreFinishError("Select a saved media asset before applying edits.");
  return value.toLowerCase();
}
function playback(value: unknown) {
  if (value !== "once" && value !== "repeat") throw new ExploreFinishError("Choose Play once or Repeat music.");
  return value;
}
export function parseExploreFinishDraft(value: unknown): ExploreFinishDraft {
  const raw = object(value);
  const fields = ["version", "kind", "sourceAssetId", "demoAssetId", "demoAudioAssetId", "demoAudioPlayback", "backgroundAssetId", "backgroundPlayback", "backgroundVolume", "backgroundScope", "subtitles", "demoFraming", "sourceFraming", "editing", "captionPreview", "composition", "blocks", "imageOverlays"];
  if (Object.keys(raw).some(key => !fields.includes(key)) || raw.version !== 1 || (raw.kind !== "hook" && raw.kind !== "phone")) throw new ExploreFinishError("This finishing draft uses an unsupported format.");
  const sourceAssetId = asset(raw.sourceAssetId, false)!;
  const demoAssetId = asset(raw.demoAssetId);
  const demoAudioAssetId = asset(raw.demoAudioAssetId);
  const backgroundAssetId = asset(raw.backgroundAssetId);
  const demoAudioPlayback = playback(raw.demoAudioPlayback), backgroundPlayback = playback(raw.backgroundPlayback);
  const backgroundVolume = raw.backgroundVolume === undefined ? undefined : raw.backgroundVolume;
  if (backgroundVolume !== undefined && (typeof backgroundVolume !== "number" || !Number.isFinite(backgroundVolume) || backgroundVolume < 0 || backgroundVolume > 1)) throw new ExploreFinishError("Choose a background music volume between 0 and 100 percent.");
  const backgroundScope = raw.backgroundScope === undefined ? undefined : raw.backgroundScope;
  if (backgroundScope !== undefined && backgroundScope !== "whole" && backgroundScope !== "demo") throw new ExploreFinishError("Choose whole-video or demo-only background music.");
  const blocks = raw.blocks === undefined ? undefined : parseExploreTimelineBlocks(raw.blocks, Boolean(demoAssetId));
  const imageOverlays = raw.imageOverlays === undefined ? undefined : parseExploreImageOverlays(raw.imageOverlays);
  const hasSecondaryBlocks = Boolean(demoAssetId || (blocks && blocks.length > 1));
  if (backgroundScope === "demo" && !hasSecondaryBlocks) throw new ExploreFinishError("Add a demo before choosing demo-only background music.");
  const composition = raw.composition === undefined ? undefined : parseExploreClipComposition(raw.composition);
  if (composition && (raw.editing !== undefined || !demoAssetId && composition.demoEditing)) throw new ExploreFinishError("Choose one complete clip composition and add a demo before editing it.");
  if (demoAudioAssetId && !demoAssetId) throw new ExploreFinishError("Add a demo before selecting demo audio.");
  const demoFraming = raw.demoFraming === undefined ? undefined : parseDemoFraming(raw.demoFraming);
  const sourceFraming = raw.sourceFraming === undefined ? undefined : parseDemoFraming(raw.sourceFraming);
  if (sourceFraming && !composition && (raw.kind !== "hook" || demoAssetId || demoAudioAssetId || demoFraming || raw.editing !== undefined || raw.subtitles !== null || blocks !== undefined || imageOverlays !== undefined)) throw new ExploreFinishError("Single-clip framing requires one prepared video and no subtitles.");
  const editing = raw.editing === undefined ? undefined : parseExploreFormatEdit(raw.editing);
  if (editing && (raw.kind !== "hook" || demoAssetId || demoAudioAssetId || demoFraming || raw.subtitles !== null || blocks !== undefined || imageOverlays !== undefined)) throw new ExploreFinishError("Format editing uses one video and no subtitles.");
  if (demoFraming && !demoAssetId) throw new ExploreFinishError("Add a demo before recording its framing.");
  if ((!demoAudioAssetId && demoAudioPlayback !== "once") || (!backgroundAssetId && backgroundPlayback !== "once")) throw new ExploreFinishError("Select audio before choosing Repeat music.");
  let subtitles: ExploreFinishDraft["subtitles"] = null;
  if (raw.subtitles !== null) {
    const sub = object(raw.subtitles);
    if (Object.keys(sub).some(key => !["language", "style", "placement", "version", "corrections"].includes(key)) || sub.language !== "en" ||
        (sub.version !== undefined && sub.version !== 2) || (sub.corrections !== undefined && sub.version !== 2) ||
        !EXPLORE_FINISH_STYLES.includes(sub.style as ExploreFinishStyle) || (sub.placement !== undefined && sub.placement !== "top" && sub.placement !== "middle" && sub.placement !== "bottom")) throw new ExploreFinishError("Choose an English subtitle style and placement.");
    // Missing placement means Bottom at render time. Keep it omitted here so
    // durable legacy request fingerprints do not change during recovery.
    subtitles = { language: "en", style: sub.style as ExploreFinishStyle,
      ...(sub.placement === undefined ? {} : { placement: sub.placement as "bottom" | "middle" | "top" }),
      ...(sub.version === 2 ? { version: 2 as const } : {}),
      ...(sub.corrections === undefined ? {} : { corrections: parseSubtitleCorrections(sub.corrections) }) };
  }
  if (raw.captionPreview !== undefined && (raw.captionPreview !== true || subtitles?.version !== 2)) throw new ExploreFinishError("Caption generation requires the current subtitle workflow.");
  // Omit the new option entirely on legacy drafts: existing fingerprints and
  // interrupted finishing requests must remain byte-for-byte compatible.
  return { version: 1, kind: raw.kind, sourceAssetId, demoAssetId, demoAudioAssetId, demoAudioPlayback, backgroundAssetId, backgroundPlayback, subtitles,
    ...(backgroundVolume !== undefined ? { backgroundVolume: backgroundVolume as number } : {}),
    ...(backgroundScope !== undefined ? { backgroundScope: backgroundScope as "whole" | "demo" } : {}),
    ...(demoFraming ? { demoFraming } : {}), ...(sourceFraming ? { sourceFraming } : {}), ...(editing ? { editing } : {}), ...(composition ? { composition } : {}),
    ...(blocks ? { blocks } : {}), ...(imageOverlays ? { imageOverlays } : {}),
    ...(raw.captionPreview ? { captionPreview: true as const } : {}) };
}

export function parseExploreTimelineBlocks(value: unknown, hasDemoAsset: boolean): ExploreTimelineBlock[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_EXPLORE_TIMELINE_BLOCKS) {
    throw new ExploreFinishError(`Choose between 1 and ${MAX_EXPLORE_TIMELINE_BLOCKS} video or image blocks.`);
  }
  let openingCount = 0;
  let demoCount = 0;
  const parsed = value.map(item => {
    const raw = object(item);
    if (raw.kind === "opening") {
      if (Object.keys(raw).some(key => key !== "kind")) throw new ExploreFinishError("Opening block contains unsupported fields.");
      openingCount++;
      return { kind: "opening" as const };
    }
    if (raw.kind === "demo") {
      if (Object.keys(raw).some(key => key !== "kind")) throw new ExploreFinishError("Demo block contains unsupported fields.");
      if (!hasDemoAsset) throw new ExploreFinishError("Add a demo video before placing a demo block in the timeline.");
      demoCount++;
      return { kind: "demo" as const };
    }
    if (raw.kind === "video") {
      if (Object.keys(raw).some(key => !["kind", "assetId", "muteOriginalAudio"].includes(key))) throw new ExploreFinishError("Video block contains unsupported fields.");
      const assetId = asset(raw.assetId, false)!;
      if (raw.muteOriginalAudio !== undefined && typeof raw.muteOriginalAudio !== "boolean") throw new ExploreFinishError("Choose a valid audio mute setting for this video block.");
      return { kind: "video" as const, assetId, ...(raw.muteOriginalAudio ? { muteOriginalAudio: true } : {}) };
    }
    if (raw.kind === "image") {
      if (Object.keys(raw).some(key => !["kind", "assetId", "durationMs", "motion"].includes(key))) throw new ExploreFinishError("Image block contains unsupported fields.");
      const assetId = asset(raw.assetId, false)!;
      if (typeof raw.durationMs !== "number" || !Number.isInteger(raw.durationMs) || raw.durationMs < 1000 || raw.durationMs > 15_000) {
        throw new ExploreFinishError("Choose an image block duration between 1 and 15 seconds.");
      }
      if (raw.motion !== undefined && !EXPLORE_IMAGE_BLOCK_MOTIONS.includes(raw.motion as ExploreImageBlockMotion)) {
        throw new ExploreFinishError("Choose a supported image motion style.");
      }
      const motion = raw.motion && raw.motion !== "none" ? raw.motion as ExploreImageBlockMotion : undefined;
      return { kind: "image" as const, assetId, durationMs: raw.durationMs, ...(motion ? { motion } : {}) };
    }
    throw new ExploreFinishError("Choose a supported video or image timeline block.");
  });
  if (openingCount !== 1) throw new ExploreFinishError("Keep exactly one opening clip in the timeline.");
  if (demoCount > 1) throw new ExploreFinishError("Place the primary demo clip at most once in the timeline.");
  return parsed;
}

export function parseExploreImageOverlays(value: unknown): ExploreImageOverlay[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_EXPLORE_IMAGE_OVERLAYS) {
    throw new ExploreFinishError(`Add up to ${MAX_EXPLORE_IMAGE_OVERLAYS} media pop-up overlays.`);
  }
  return value.map(item => {
    const raw = object(item);
    if (Object.keys(raw).some(key => !["assetId", "mediaKind", "startMs", "endMs", "placement", "widthFraction", "x", "y", "roundedCorners"].includes(key))) {
      throw new ExploreFinishError("Pop-up overlay contains unsupported fields.");
    }
    const assetId = asset(raw.assetId, false)!;
    if (raw.mediaKind !== undefined && raw.mediaKind !== "image" && raw.mediaKind !== "video") {
      throw new ExploreFinishError("Choose an image or video pop-up overlay.");
    }
    if (typeof raw.startMs !== "number" || !Number.isInteger(raw.startMs) || raw.startMs < 0 || raw.startMs > 240_000 ||
        typeof raw.endMs !== "number" || !Number.isInteger(raw.endMs) || raw.endMs <= raw.startMs || raw.endMs > 240_000) {
      throw new ExploreFinishError("Choose valid start and end timestamps for each pop-up overlay.");
    }
    if (!EXPLORE_IMAGE_OVERLAY_PLACEMENTS.includes(raw.placement as ExploreImageOverlayPlacement)) {
      throw new ExploreFinishError("Choose a supported pop-up overlay placement.");
    }
    const placement = raw.placement as ExploreImageOverlayPlacement;
    if (typeof raw.widthFraction !== "number" || !Number.isFinite(raw.widthFraction) || raw.widthFraction < 0.25 || raw.widthFraction > 1) {
      throw new ExploreFinishError("Choose a pop-up overlay width between 25% and 100%.");
    }
    const widthFraction = Math.round(raw.widthFraction * 1000) / 1000;
    let x: number | undefined;
    let y: number | undefined;
    if (raw.x !== undefined) {
      if (typeof raw.x !== "number" || !Number.isFinite(raw.x) || raw.x < 0.05 || raw.x > 0.95) throw new ExploreFinishError("Choose a valid horizontal pop-up overlay position.");
      x = Math.round(raw.x * 1000) / 1000;
    }
    if (raw.y !== undefined) {
      if (typeof raw.y !== "number" || !Number.isFinite(raw.y) || raw.y < 0.05 || raw.y > 0.95) throw new ExploreFinishError("Choose a valid vertical pop-up overlay position.");
      y = Math.round(raw.y * 1000) / 1000;
    }
    if (raw.roundedCorners !== undefined && typeof raw.roundedCorners !== "boolean") {
      throw new ExploreFinishError("Choose a valid corner style for this pop-up overlay.");
    }
    return {
      assetId,
      ...(raw.mediaKind === "video" ? { mediaKind: "video" as const } : {}),
      startMs: raw.startMs,
      endMs: raw.endMs,
      placement,
      widthFraction,
      ...(x !== undefined ? { x } : {}),
      ...(y !== undefined ? { y } : {}),
      ...(raw.roundedCorners === false ? { roundedCorners: false } : {}),
    };
  });
}

/** Shared placement geometry for both live preview and worker FFmpeg compositing. */
export function resolveImageOverlayBox(
  overlay: Pick<ExploreImageOverlay, "placement" | "widthFraction" | "x" | "y">,
  canvasWidth: number,
  canvasHeight: number,
  boxWidth: number,
  boxHeight: number,
): { left: number; top: number } {
  if (overlay.placement === "fullscreen_cutaway") return { left: 0, top: 0 };
  const marginX = Math.round(canvasWidth * 0.04);
  const marginY = Math.round(canvasHeight * 0.04);
  const maxLeft = Math.max(marginX, canvasWidth - boxWidth - marginX);
  const maxTop = Math.max(marginY, canvasHeight - boxHeight - marginY);
  const clamp = (value: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, value)));
  if (overlay.x !== undefined && overlay.y !== undefined) {
    return {
      left: clamp(overlay.x * canvasWidth - boxWidth / 2, marginX, maxLeft),
      top: clamp(overlay.y * canvasHeight - boxHeight / 2, marginY, maxTop),
    };
  }
  switch (overlay.placement) {
    case "top_left":
      return { left: marginX, top: clamp(canvasHeight * 0.09, marginY, maxTop) };
    case "top_right":
      return { left: maxLeft, top: clamp(canvasHeight * 0.09, marginY, maxTop) };
    case "center":
      return { left: clamp((canvasWidth - boxWidth) / 2, marginX, maxLeft), top: clamp((canvasHeight - boxHeight) / 2, marginY, maxTop) };
    case "bottom_center":
      return { left: clamp((canvasWidth - boxWidth) / 2, marginX, maxLeft), top: clamp(canvasHeight * 0.72 - boxHeight / 2, marginY, maxTop) };
    case "top_center":
    default:
      return { left: clamp((canvasWidth - boxWidth) / 2, marginX, maxLeft), top: clamp(canvasHeight * 0.24 - boxHeight / 2, marginY, maxTop) };
  }
}

export function parseExploreClipComposition(value: unknown): ExploreClipComposition {
  const raw = object(value);
  if (raw.version !== 1 || Object.keys(raw).some(key => !["version", "sourceEditing", "demoEditing", "sourceAudioAssetId", "sourceAudioPlayback"].includes(key))) throw new ExploreFinishError("This clip composition is unsupported.");
  const sourceEditing = raw.sourceEditing === null ? null : parseExploreFormatEdit(raw.sourceEditing);
  const demoEditing = raw.demoEditing === null ? null : parseExploreFormatEdit(raw.demoEditing);
  const sourceAudioAssetId = asset(raw.sourceAudioAssetId);
  const sourceAudioPlayback = playback(raw.sourceAudioPlayback);
  if (sourceAudioAssetId && !sourceEditing || !sourceAudioAssetId && sourceAudioPlayback !== "once") throw new ExploreFinishError("Select the opening audio and its edit settings before choosing its playback.");
  return { version: 1, sourceEditing, demoEditing, sourceAudioAssetId, sourceAudioPlayback };
}

export function parseDemoFraming(value: unknown): DemoFraming {
  const raw = object(value);
  const validFraction = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (Object.keys(raw).some(key => !["version", "width", "height", "points"].includes(key)) || raw.version !== 1 ||
      !validFraction(raw.width) || !validFraction(raw.height) || raw.width < .01 || raw.width > 1 || raw.height < .01 || raw.height > 1 ||
      !Array.isArray(raw.points) || raw.points.length < 1 || raw.points.length > MAX_DEMO_FRAMING_POINTS) {
    throw new ExploreFinishError("Choose a valid demo frame and a bounded recording.");
  }
  const width = raw.width, height = raw.height;
  let previous = -1;
  const points: DemoFramingPoint[] = raw.points.map((point, index) => {
    if (!Array.isArray(point) || point.length !== 3 || !point.every(validFraction)) throw new ExploreFinishError("The recorded framing contains an invalid position.");
    const [time, x, y] = point as number[];
    if (!Number.isInteger(time) || time < 0 || time > 120_000 || time <= previous || (index === 0 && time !== 0) ||
        x < 0 || y < 0 || x + width > 1 + 1e-6 || y + height > 1 + 1e-6) throw new ExploreFinishError("Keep recorded positions inside the demo and in playback order.");
    previous = time;
    return [time, Math.min(x, 1 - width), Math.min(y, 1 - height)];
  });
  return { version: 1, width, height, points };
}

/** Shared interpolation for preview and export: hold endpoints and show every
 * intermediate position, preserving the user's actual drag speed. */
export function demoFramingPosition(framing: DemoFraming, timeMs: number) {
  const points = framing.points;
  if (timeMs <= points[0][0]) return { x: points[0][1], y: points[0][2] };
  const last = points[points.length - 1];
  if (timeMs >= last[0]) return { x: last[1], y: last[2] };
  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >>> 1; if (points[mid][0] <= timeMs) lo = mid; else hi = mid; }
  const a = points[lo], b = points[hi], fraction = (timeMs - a[0]) / (b[0] - a[0]);
  return { x: a[1] + (b[1] - a[1]) * fraction, y: a[2] + (b[2] - a[2]) * fraction };
}

/** Remove only samples whose reconstructed motion differs by at most tolerance.
 * Time participates in the error, so long holds never turn into early pans. */
export function simplifyDemoFramingPoints(points: DemoFramingPoint[], tolerance = .0005): DemoFramingPoint[] {
  if (points.length <= 2) return points.map(point => [...point]);
  const keep = new Set([0, points.length - 1]);
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop()!, a = points[lo], b = points[hi];
    let maximum = tolerance, selected = -1;
    for (let i = lo + 1; i < hi; i++) {
      const fraction = (points[i][0] - a[0]) / (b[0] - a[0]);
      const error = Math.hypot(points[i][1] - a[1] - (b[1] - a[1]) * fraction, points[i][2] - a[2] - (b[2] - a[2]) * fraction);
      if (error > maximum) { maximum = error; selected = i; }
    }
    if (selected !== -1) { keep.add(selected); stack.push([lo, selected], [selected, hi]); }
  }
  return [...keep].sort((a, b) => a - b).map(index => [...points[index]]);
}

/** Numeric-only, balanced expression tree avoids both expression injection and
 * deep parser recursion. Source timestamps are reset before this is evaluated. */
export function demoFramingExpression(framing: DemoFraming, axis: 1 | 2, dimension: number) {
  const points = framing.points;
  const number = (value: number) => value.toFixed(6).replace(/\.?0+$/, "") || "0";
  const segment = (index: number) => {
    const a = points[index], b = points[index + 1];
    if (a[axis] === b[axis]) return number(a[axis] * dimension);
    return `${number(a[axis] * dimension)}+(${number((b[axis] - a[axis]) * dimension)})*clip((t-${number(a[0] / 1000)})/${number((b[0] - a[0]) / 1000)},0,1)`;
  };
  const tree = (lo: number, hi: number): string => {
    if (lo === hi) return segment(lo);
    const mid = (lo + hi) >>> 1;
    return `if(lt(t,${number(points[mid + 1][0] / 1000)}),${tree(lo, mid)},${tree(mid + 1, hi)})`;
  };
  return points.length === 1 ? number(points[0][axis] * dimension) : tree(0, points.length - 2);
}
export function exploreFinishOutputKey(assetId: string) {
  if (!isExploreUuid(assetId)) throw new ExploreFinishError("Invalid finished-video identity.");
  return `explore/finishes/${assetId.toLowerCase()}/video.mp4`;
}

/** Pure shared validation; both runtimes verify the same owner-bound receipt. */
export function parseExploreFinishReceipt(raw: unknown, ownerId: string, requestKey: string): ExploreFinishReceipt {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ExploreFinishError("Could not verify the saved finishing request.", 503);
  const r = raw as Record<string, unknown>;
  if (r.user_id !== ownerId || r.request_key !== requestKey || !isExploreUuid(r.job_id) || !isExploreUuid(r.output_asset_id) ||
      typeof r.fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(r.fingerprint) || !["queued","completed","uncertain"].includes(String(r.status))) throw new ExploreFinishError("Could not verify the saved finishing request.", 409);
  let speech: { transcript: SubtitleTranscript; speech_duration_ms: number } | undefined;
  if (r.transcript != null) {
    // This duration comes from the saved speech claim, not the transcript's
    // self-reported duration or the final video's container duration.
    if (typeof r.speech_duration_ms !== "number" || !Number.isInteger(r.speech_duration_ms)) {
      throw new ExploreFinishError("The saved video transcript could not be verified.", 409, "explore_finish_transcript_invalid");
    }
    try {
      speech = { transcript: validateTranscript(r.transcript, r.speech_duration_ms), speech_duration_ms: r.speech_duration_ms };
    } catch (error) {
      if (error instanceof SubtitleError) throw new ExploreFinishError("The saved video transcript could not be verified.", 409, "explore_finish_transcript_invalid");
      throw error;
    }
  }
  return { user_id: ownerId, request_key: requestKey, fingerprint: r.fingerprint, draft: parseExploreFinishDraft(r.draft),
    job_id: r.job_id, output_asset_id: r.output_asset_id, status: r.status as ExploreFinishReceipt["status"],
    ...speech };
}
