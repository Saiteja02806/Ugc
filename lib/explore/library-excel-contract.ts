import {
  EXPLORE_PRODUCT_FITS,
  EXPLORE_WORKFLOW_RECIPES,
  isCutoutStyle,
  type CutoutStyle,
  type CutoutTextOverlayBeat,
  type ExploreProductFit,
  type ExploreWorkflowRecipe,
} from "./workflow-recipes.ts";

export const EXPLORE_LIBRARY_FORMATS = [
  "talking_head",
  "hook",
  "wall_text",
  "slideshow",
] as const;

export type ExploreLibraryFormat = (typeof EXPLORE_LIBRARY_FORMATS)[number];

export const EXPLORE_LIBRARY_STATUSES = [
  "pending_review",
  "published",
  "rejected",
  "archived",
] as const;

export type ExploreLibraryStatus = (typeof EXPLORE_LIBRARY_STATUSES)[number];

export const EXPLORE_LIBRARY_PLATFORMS = [
  "tiktok",
  "instagram",
  "youtube",
  "manual",
] as const;

export type ExploreLibraryPlatform = (typeof EXPLORE_LIBRARY_PLATFORMS)[number];

export const EXPLORE_LIBRARY_ASPECT_RATIOS = [
  "9:16",
  "16:9",
  "4:5",
  "1:1",
] as const;

export type ExploreLibraryAspectRatio =
  (typeof EXPLORE_LIBRARY_ASPECT_RATIOS)[number];

export const RECIPE_TO_FORMAT: Record<
  ExploreWorkflowRecipe,
  ExploreLibraryFormat
> = {
  talking_head_full: "talking_head",
  talking_head_demo: "talking_head",
  talking_head_sandwich: "talking_head",
  cutout_avatar: "talking_head",
  hook_action: "hook",
  hook_vocal: "hook",
  wall_text: "wall_text",
  slideshow: "slideshow",
};

export const DEFAULT_RECIPE_FOR_FORMAT: Record<
  ExploreLibraryFormat,
  ExploreWorkflowRecipe
> = {
  talking_head: "talking_head_full",
  hook: "hook_action",
  wall_text: "wall_text",
  slideshow: "slideshow",
};

export const LIBRARY_EXCEL_COLUMNS = [
  "id",
  "status",
  "format",
  "workflow_recipe",
  "product_fit",
  "sub_library",
  "title",
  "source_url",
  "source_platform",
  "view_count",
  "duration_seconds",
  "aspect_ratio",
  "verified",
  "upload_batch_sequence",
  "cut_1_start_s",
  "cut_1_end_s",
  "cut_2_start_s",
  "cut_2_end_s",
  "hook_script",
  "demo_script",
  "outro_script",
  "scene_prompt",
  "notes",
  "local_video_path",
  "local_poster_path",
  "local_contact_strip_path",
  "source_sha256",
  "gcs_video_url",
  "gcs_poster_url",
  "local_preview_video_path",
  "local_audio_path",
  "audio_duration_seconds",
  "audio_sha256",
  "gcs_preview_video_url",
  "gcs_audio_url",
  "hook_formula",
  "demo_coaching_tip",
  "voice_speed",
  "delivery_style",
  "cutout_layout",
  "avoid_copying",
  "blueprint_json",
  "cut_markers_json",
] as const;

export type LibraryExcelColumn = (typeof LIBRARY_EXCEL_COLUMNS)[number];

export type LibraryExcelRawRow = Partial<Record<LibraryExcelColumn, unknown>> & {
  __rowNumber?: number;
};

export type LibraryCutMarker = {
  label: string;
  startSeconds: number;
  endSeconds?: number;
};

export const LIBRARY_CUTOUT_LAYOUTS = [
  "bottom_right_fixed",
  "bottom_left_fixed",
  "center_to_bottom_left",
  "corner_hop",
  "bottom_center_fixed",
] as const;

export type LibraryCutoutLayout = (typeof LIBRARY_CUTOUT_LAYOUTS)[number];

export type LibraryViralBlueprint = {
  hookFormula?: string;
  demoCoachingTip?: string;
  voiceSpeed?: number;
  deliveryStyle?: string;
  recommendedCutoutLayout?: LibraryCutoutLayout;
  avoidCopying?: string;
  cutoutStyle?: CutoutStyle;
  cutoutOutlineDefault?: boolean;
  cutoutGestureCue?: string;
  reactionMotionPrompt?: string;
  reactionDurationSeconds?: number;
  cutoutEndsAtSplit?: boolean;
  overlayHook?: string;
  textOverlayBeats?: CutoutTextOverlayBeat[];
  clarityFrameSeconds?: number;
  hookCaptionStyle?: string;
  defaultDemoAudioMode?: "voiceover" | "original";
};

const BLUEPRINT_CONTROL_CHAR_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu;

function cleanBlueprintString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(BLUEPRINT_CONTROL_CHAR_RE, "").trim();
  return cleaned ? cleaned.slice(0, maxLength) : undefined;
}

function parseBlueprintTextOverlayBeats(raw: unknown): CutoutTextOverlayBeat[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const beats: CutoutTextOverlayBeat[] = [];
  for (const item of raw) {
    if (beats.length >= 10) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const startSec = Number(rec.startSec);
    const endSec = Number(rec.endSec);
    const text = cleanBlueprintString(rec.text, 120);
    if (
      !text ||
      !Number.isFinite(startSec) ||
      !Number.isFinite(endSec) ||
      startSec < 0 ||
      endSec <= startSec ||
      endSec > 30
    ) {
      continue;
    }
    const position =
      rec.position === "top" || rec.position === "middle" || rec.position === "bottom"
        ? rec.position
        : undefined;
    beats.push({
      startSec: Math.round(startSec * 1000) / 1000,
      endSec: Math.round(endSec * 1000) / 1000,
      text,
      ...(position ? { position } : {}),
    });
  }
  return beats.length > 0 ? beats : undefined;
}

export function parseLibraryViralBlueprint(raw: unknown): LibraryViralBlueprint | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const hookFormula = cleanBlueprintString(rec.hookFormula, 600);
  const demoCoachingTip = cleanBlueprintString(rec.demoCoachingTip, 260);
  const deliveryStyle = cleanBlueprintString(rec.deliveryStyle, 240);
  const avoidCopying = cleanBlueprintString(rec.avoidCopying, 400);
  const speedRaw = Number(rec.voiceSpeed);
  const voiceSpeed =
    rec.voiceSpeed !== null &&
    rec.voiceSpeed !== undefined &&
    Number.isFinite(speedRaw) &&
    speedRaw >= 0.7 &&
    speedRaw <= 1.3
      ? Math.round(speedRaw * 100) / 100
      : undefined;
  const layoutRaw =
    typeof rec.recommendedCutoutLayout === "string" ? rec.recommendedCutoutLayout.trim() : "";
  const recommendedCutoutLayout = (LIBRARY_CUTOUT_LAYOUTS as readonly string[]).includes(layoutRaw)
    ? (layoutRaw as LibraryCutoutLayout)
    : undefined;
  const cutoutStyle = isCutoutStyle(rec.cutoutStyle) ? rec.cutoutStyle : undefined;
  const cutoutOutlineDefault =
    typeof rec.cutoutOutlineDefault === "boolean" ? rec.cutoutOutlineDefault : undefined;
  const cutoutGestureCue = cleanBlueprintString(rec.cutoutGestureCue, 300);
  const reactionMotionPrompt = cleanBlueprintString(rec.reactionMotionPrompt, 500);
  const reactionDurRaw = Number(rec.reactionDurationSeconds);
  const reactionDurationSeconds =
    rec.reactionDurationSeconds !== null &&
    rec.reactionDurationSeconds !== undefined &&
    Number.isFinite(reactionDurRaw) &&
    reactionDurRaw >= 1.5 &&
    reactionDurRaw <= 6
      ? Math.round(reactionDurRaw * 100) / 100
      : undefined;
  const cutoutEndsAtSplit =
    typeof rec.cutoutEndsAtSplit === "boolean" ? rec.cutoutEndsAtSplit : undefined;
  const overlayHook = cleanBlueprintString(rec.overlayHook, 300);
  const textOverlayBeats = parseBlueprintTextOverlayBeats(rec.textOverlayBeats);
  const clarityRaw = Number(rec.clarityFrameSeconds);
  const clarityFrameSeconds =
    rec.clarityFrameSeconds !== null &&
    rec.clarityFrameSeconds !== undefined &&
    Number.isFinite(clarityRaw) &&
    clarityRaw > 0 &&
    clarityRaw < 30
      ? Math.round(clarityRaw * 1000) / 1000
      : undefined;
  const hookCaptionStyle = cleanBlueprintString(rec.hookCaptionStyle, 60);
  const defaultDemoAudioMode =
    rec.defaultDemoAudioMode === "voiceover" || rec.defaultDemoAudioMode === "original"
      ? rec.defaultDemoAudioMode
      : undefined;

  if (
    !hookFormula &&
    !demoCoachingTip &&
    !deliveryStyle &&
    !avoidCopying &&
    voiceSpeed === undefined &&
    !recommendedCutoutLayout &&
    !cutoutStyle &&
    cutoutOutlineDefault === undefined &&
    !cutoutGestureCue &&
    !reactionMotionPrompt &&
    reactionDurationSeconds === undefined &&
    cutoutEndsAtSplit === undefined &&
    !overlayHook &&
    !textOverlayBeats &&
    clarityFrameSeconds === undefined &&
    !hookCaptionStyle &&
    !defaultDemoAudioMode
  ) {
    return undefined;
  }
  return {
    ...(hookFormula ? { hookFormula } : {}),
    ...(demoCoachingTip ? { demoCoachingTip } : {}),
    ...(voiceSpeed !== undefined ? { voiceSpeed } : {}),
    ...(deliveryStyle ? { deliveryStyle } : {}),
    ...(recommendedCutoutLayout ? { recommendedCutoutLayout } : {}),
    ...(avoidCopying ? { avoidCopying } : {}),
    ...(cutoutStyle ? { cutoutStyle } : {}),
    ...(cutoutOutlineDefault !== undefined ? { cutoutOutlineDefault } : {}),
    ...(cutoutGestureCue ? { cutoutGestureCue } : {}),
    ...(reactionMotionPrompt ? { reactionMotionPrompt } : {}),
    ...(reactionDurationSeconds !== undefined ? { reactionDurationSeconds } : {}),
    ...(cutoutEndsAtSplit !== undefined ? { cutoutEndsAtSplit } : {}),
    ...(overlayHook ? { overlayHook } : {}),
    ...(textOverlayBeats ? { textOverlayBeats } : {}),
    ...(clarityFrameSeconds !== undefined ? { clarityFrameSeconds } : {}),
    ...(hookCaptionStyle ? { hookCaptionStyle } : {}),
    ...(defaultDemoAudioMode ? { defaultDemoAudioMode } : {}),
  };
}

export type LibraryScriptJson = {
  hook?: string;
  demo?: string;
  outro?: string;
  blueprint?: LibraryViralBlueprint;
};

export type ValidatedLibraryRow = {
  rowNumber: number;
  id: string;
  status: ExploreLibraryStatus;
  format: ExploreLibraryFormat;
  workflowRecipe: ExploreWorkflowRecipe;
  productFit: ExploreProductFit;
  subLibrary: string | null;
  title: string;
  sourceUrl: string | null;
  sourcePlatform: ExploreLibraryPlatform | null;
  viewCount: number | null;
  durationSeconds: number | null;
  aspectRatio: ExploreLibraryAspectRatio;
  verified: boolean;
  uploadBatchSequence: number;
  cutMarkers: LibraryCutMarker[] | null;
  script: LibraryScriptJson | null;
  scenePrompt: string | null;
  notes: string | null;
  localVideoPath: string | null;
  localPosterPath: string | null;
  localContactStripPath: string | null;
  sourceSha256: string | null;
  gcsVideoUrl: string | null;
  gcsPosterUrl: string | null;
  localPreviewVideoPath: string | null;
  localAudioPath: string | null;
  audioDurationSeconds: number | null;
  audioSha256: string | null;
  gcsPreviewVideoUrl: string | null;
  gcsAudioUrl: string | null;
};

export type LibraryValidationIssue = {
  rowNumber: number;
  id: string;
  column: string;
  message: string;
};

export type LibraryCoverageSummary = {
  totalRows: number;
  byStatus: Record<ExploreLibraryStatus, number>;
  publishedTotal: number;
  publishedByFormat: Record<ExploreLibraryFormat, number>;
  publishedByRecipe: Record<ExploreWorkflowRecipe, number>;
  publishedByProductFit: Record<ExploreProductFit, number>;
  /** Share of mobile_app vs web_saas excluding universal (target: 70% mobile / 30% web). */
  mobileSharePercent: number | null;
  webSharePercent: number | null;
  recommendedMobileAdditionsFor7030: number;
  recommendedWebAdditionsFor7030: number;
};

export type LibraryValidationResult = {
  rows: ValidatedLibraryRow[];
  syncableRows: ValidatedLibraryRow[];
  publishedRows: ValidatedLibraryRow[];
  archivedRows: ValidatedLibraryRow[];
  errors: LibraryValidationIssue[];
  warnings: LibraryValidationIssue[];
  coverage: LibraryCoverageSummary;
};

export type ExploreReferenceDbRow = {
  id: string;
  format: ExploreLibraryFormat;
  workflow_recipe: ExploreWorkflowRecipe;
  status: ExploreLibraryStatus;
  product_fit: ExploreProductFit;
  sub_library: string | null;
  title: string;
  video_url: string | null;
  preview_video_url: string | null;
  hook_preview_video_url: string | null;
  poster_url: string;
  audio_url: string | null;
  audio_sha256: string | null;
  audio_duration_seconds: number | null;
  audio_title: string | null;
  source_sha256: string | null;
  source_url: string | null;
  source_platform: ExploreLibraryPlatform | null;
  view_count: number | null;
  duration_seconds: number | null;
  aspect_ratio: ExploreLibraryAspectRatio;
  cut_markers_json: LibraryCutMarker[] | null;
  script_json: LibraryScriptJson | null;
  scene_prompt: string | null;
  slides_json: null;
  verified: boolean;
  upload_batch_sequence: number;
};

export type IngestLinkEntry = {
  filename?: string;
  sourceUrl?: string;
  viewCount?: number | null;
  title?: string;
  format?: ExploreLibraryFormat;
  workflowRecipe?: ExploreWorkflowRecipe;
  productFit?: ExploreProductFit;
  subLibrary?: string;
  notes?: string;
};

const FORMAT_SET = new Set<string>(EXPLORE_LIBRARY_FORMATS);
const RECIPE_SET = new Set<string>(EXPLORE_WORKFLOW_RECIPES);
const PRODUCT_FIT_SET = new Set<string>(EXPLORE_PRODUCT_FITS);
const STATUS_SET = new Set<string>(EXPLORE_LIBRARY_STATUSES);
const PLATFORM_SET = new Set<string>(EXPLORE_LIBRARY_PLATFORMS);
const ASPECT_RATIO_SET = new Set<string>(EXPLORE_LIBRARY_ASPECT_RATIOS);

const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,79}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;

export function isExploreLibraryFormat(value: unknown): value is ExploreLibraryFormat {
  return typeof value === "string" && FORMAT_SET.has(value);
}

export function isExploreWorkflowRecipe(value: unknown): value is ExploreWorkflowRecipe {
  return typeof value === "string" && RECIPE_SET.has(value);
}

export function isExploreProductFit(value: unknown): value is ExploreProductFit {
  return typeof value === "string" && PRODUCT_FIT_SET.has(value);
}

export function isExploreLibraryStatus(value: unknown): value is ExploreLibraryStatus {
  return typeof value === "string" && STATUS_SET.has(value);
}

export function isExploreLibraryPlatform(value: unknown): value is ExploreLibraryPlatform {
  return typeof value === "string" && PLATFORM_SET.has(value);
}

export function isExploreLibraryAspectRatio(
  value: unknown,
): value is ExploreLibraryAspectRatio {
  return typeof value === "string" && ASPECT_RATIO_SET.has(value);
}

export function cleanCellString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

export function parseBooleanCell(value: unknown): boolean | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "boolean") return value;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "yes", "y", "1"].includes(normalized)) return true;
  if (["false", "no", "n", "0"].includes(normalized)) return false;
  return null;
}

export function parseOptionalNumberCell(value: unknown): number | null | "invalid" {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : "invalid";
  }
  const text = String(value).trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : "invalid";
}

/**
 * Parses raw counts (`2400000`, `1,250,000`) or shorthand strings (`2.4M`, `850K`, `1.1B`).
 */
export function parseViewCount(value: unknown): number | null | "invalid" {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return "invalid";
    return Math.round(value);
  }
  const raw = String(value).trim();
  if (!raw) return null;
  const cleaned = raw.replaceAll(",", "").replace(/\s+/g, "");
  const match = /^(\d+(?:\.\d+)?)([kmb])?$/i.exec(cleaned);
  if (!match) return "invalid";
  const base = Number(match[1]);
  if (!Number.isFinite(base) || base < 0) return "invalid";
  const suffix = (match[2] ?? "").toLowerCase();
  const multiplier =
    suffix === "b" ? 1_000_000_000 : suffix === "m" ? 1_000_000 : suffix === "k" ? 1_000 : 1;
  return Math.round(base * multiplier);
}

export function formatViewCountCompact(views: number | null | undefined): string {
  if (views === null || views === undefined || !Number.isFinite(views)) return "";
  if (views >= 1_000_000_000) return `${(views / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(views));
}

export function detectSourcePlatformFromUrl(
  url: string | null | undefined,
): ExploreLibraryPlatform | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("tiktok.com")) return "tiktok";
    if (host.includes("instagram.com") || host.includes("instagr.am")) return "instagram";
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "youtube";
    return "manual";
  } catch {
    return null;
  }
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function classifyAspectRatio(
  width: number | null | undefined,
  height: number | null | undefined,
): ExploreLibraryAspectRatio {
  if (!width || !height || width <= 0 || height <= 0) {
    return "9:16";
  }
  const ratio = width / height;
  if (ratio < 0.72) return "9:16";
  if (ratio < 0.9) return "4:5";
  if (ratio <= 1.15) return "1:1";
  return "16:9";
}

export function slugifyLibraryId(raw: string, fallbackPrefix = "lib"): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  const candidate = cleaned.length >= 2 ? cleaned : `${fallbackPrefix}-clip`;
  return /^[a-z0-9]/.test(candidate) ? candidate : `${fallbackPrefix}-${candidate}`;
}

export function humanizeFilenameTitle(filename: string): string {
  const stem = filename.replace(/\.[^.]+$/, "");
  const spaced = stem.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!spaced) return "Untitled Reference";
  return spaced.replace(/\b\w/g, (letter) => letter.toUpperCase()).slice(0, 96);
}

/**
 * Infers format, workflow_recipe, and product_fit from downloaded subfolder names
 * (e.g. `cutout/mobile/clip1.mp4` -> talking_head + cutout_avatar + mobile_app).
 */
export function inferTagsFromRelativePath(relativePath: string): {
  format?: ExploreLibraryFormat;
  workflowRecipe?: ExploreWorkflowRecipe;
  productFit?: ExploreProductFit;
  subLibrary?: string;
} {
  const segments = relativePath
    .replaceAll("\\", "/")
    .split("/")
    .slice(0, -1)
    .map((segment) => segment.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_"))
    .filter(Boolean);

  let format: ExploreLibraryFormat | undefined;
  let workflowRecipe: ExploreWorkflowRecipe | undefined;
  let productFit: ExploreProductFit | undefined;
  let subLibrary: string | undefined;

  for (const seg of segments) {
    if (
      seg === "cutout" ||
      seg === "cutout_avatar" ||
      seg === "greenscreen" ||
      seg === "green_screen"
    ) {
      format = "talking_head";
      workflowRecipe = "cutout_avatar";
    } else if (
      seg === "sandwich" ||
      seg === "talking_head_sandwich" ||
      seg === "hook_demo_hook" ||
      seg === "talk_demo_talk"
    ) {
      format = "talking_head";
      workflowRecipe = "talking_head_sandwich";
    } else if (
      seg === "talk_demo" ||
      seg === "talking_head_demo" ||
      seg === "hook_demo"
    ) {
      format = "talking_head";
      workflowRecipe = "talking_head_demo";
    } else if (
      seg === "talking_head" ||
      seg === "talking_head_full" ||
      seg === "talking"
    ) {
      format = "talking_head";
      workflowRecipe = workflowRecipe ?? "talking_head_full";
    } else if (seg === "hook_vocal" || seg === "vocal_hook" || seg === "vocal") {
      format = "hook";
      workflowRecipe = "hook_vocal";
    } else if (
      seg === "hook" ||
      seg === "hooks" ||
      seg === "hook_action" ||
      seg === "action_hook" ||
      seg === "hero_demo"
    ) {
      format = "hook";
      workflowRecipe = workflowRecipe ?? "hook_action";
    } else if (
      seg === "wall_text" ||
      seg === "walloftext" ||
      seg === "wall_of_text" ||
      seg === "text_on_screen"
    ) {
      format = "wall_text";
      workflowRecipe = "wall_text";
    } else if (seg === "slideshow" || seg === "slideshows" || seg === "carousel") {
      format = "slideshow";
      workflowRecipe = "slideshow";
    } else if (
      seg === "mobile" ||
      seg === "mobile_app" ||
      seg === "app" ||
      seg === "ios" ||
      seg === "android"
    ) {
      productFit = "mobile_app";
    } else if (
      seg === "web" ||
      seg === "web_saas" ||
      seg === "saas" ||
      seg === "desktop" ||
      seg === "browser"
    ) {
      productFit = "web_saas";
    } else if (seg === "universal" || seg === "both") {
      productFit = "universal";
    } else if (!subLibrary) {
      subLibrary = seg.replaceAll("_", "-");
    }
  }

  return { format, workflowRecipe, productFit, subLibrary };
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }

  fields.push(current.trim());
  return fields;
}

function normalizeHeaderKey(header: string): string {
  return header
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_");
}

function normalizeLinkObject(raw: Record<string, unknown>): IngestLinkEntry {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    normalized[normalizeHeaderKey(key)] = value;
  }

  const filename = cleanCellString(
    normalized.filename ?? normalized.file ?? normalized.video ?? normalized.video_file,
  );
  const sourceUrl = cleanCellString(
    normalized.source_url ?? normalized.url ?? normalized.link ?? normalized.video_url,
  );
  const rawViews = parseViewCount(normalized.view_count ?? normalized.views);
  const viewCount = rawViews === "invalid" ? null : rawViews;
  const title = cleanCellString(normalized.title ?? normalized.name);
  const rawFormat = cleanCellString(normalized.format)?.toLowerCase();
  const rawRecipe = cleanCellString(
    normalized.workflow_recipe ?? normalized.recipe,
  )?.toLowerCase();
  const rawFit = cleanCellString(
    normalized.product_fit ?? normalized.fit,
  )?.toLowerCase();
  const subLibrary = cleanCellString(
    normalized.sub_library ?? normalized.niche ?? normalized.category,
  );
  const notes = cleanCellString(normalized.notes ?? normalized.note);

  return {
    ...(filename ? { filename } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(viewCount !== null ? { viewCount } : {}),
    ...(title ? { title } : {}),
    ...(rawFormat && isExploreLibraryFormat(rawFormat) ? { format: rawFormat } : {}),
    ...(rawRecipe && isExploreWorkflowRecipe(rawRecipe)
      ? { workflowRecipe: rawRecipe }
      : {}),
    ...(rawFit && isExploreProductFit(rawFit) ? { productFit: rawFit } : {}),
    ...(subLibrary ? { subLibrary } : {}),
    ...(notes ? { notes } : {}),
  };
}

/**
 * Parses an optional links/metadata companion file (.csv, .tsv, .json, or plain .txt with 1 URL per line).
 */
export function parseIngestLinksFile(
  content: string,
  fileExtension: string,
): IngestLinkEntry[] {
  const cleaned = content.replace(/^\uFEFF/, "").trim();
  if (!cleaned) return [];
  const ext = fileExtension.toLowerCase();

  if (ext === ".json") {
    const parsed: unknown = JSON.parse(cleaned);
    if (!Array.isArray(parsed)) {
      throw new Error("Links JSON file must contain an array of link objects.");
    }
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      .map(normalizeLinkObject);
  }

  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));

  if (lines.length === 0) return [];

  if (ext === ".txt") {
    return lines.map((line) => {
      const parts = line.split(/\t|\s+\|\s+/).map((part) => part.trim());
      if (parts.length >= 2 && isValidHttpUrl(parts[1])) {
        const parsedViews = parts[2] ? parseViewCount(parts[2]) : null;
        return {
          filename: parts[0],
          sourceUrl: parts[1],
          ...(parsedViews && parsedViews !== "invalid" ? { viewCount: parsedViews } : {}),
        };
      }
      return { sourceUrl: parts[0] };
    });
  }

  const delimiter = ext === ".tsv" || lines[0].includes("\t") ? "\t" : ",";
  const firstCols = parseDelimitedLine(lines[0], delimiter);
  const firstHeaderNorm = firstCols.map(normalizeHeaderKey);
  const looksLikeHeader = firstHeaderNorm.some((col) =>
    [
      "filename",
      "file",
      "video",
      "source_url",
      "url",
      "link",
      "views",
      "view_count",
      "title",
      "format",
      "workflow_recipe",
      "recipe",
      "product_fit",
      "fit",
    ].includes(col),
  );

  if (!looksLikeHeader) {
    return lines.map((line) => {
      const cols = parseDelimitedLine(line, delimiter);
      if (cols.length === 1) {
        return { sourceUrl: cols[0] };
      }
      const parsedViews = cols[2] ? parseViewCount(cols[2]) : null;
      return {
        filename: cols[0] || undefined,
        sourceUrl: cols[1] || undefined,
        ...(parsedViews && parsedViews !== "invalid" ? { viewCount: parsedViews } : {}),
      };
    });
  }

  const entries: IngestLinkEntry[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const values = parseDelimitedLine(lines[i], delimiter);
    const record: Record<string, unknown> = {};
    for (let c = 0; c < firstCols.length; c += 1) {
      record[firstCols[c]] = values[c] ?? "";
    }
    entries.push(normalizeLinkObject(record));
  }
  return entries;
}

export function buildEmptyCoverageSummary(): LibraryCoverageSummary {
  return {
    totalRows: 0,
    byStatus: {
      pending_review: 0,
      published: 0,
      rejected: 0,
      archived: 0,
    },
    publishedTotal: 0,
    publishedByFormat: {
      talking_head: 0,
      hook: 0,
      wall_text: 0,
      slideshow: 0,
    },
    publishedByRecipe: {
      hook_action: 0,
      hook_vocal: 0,
      wall_text: 0,
      talking_head_full: 0,
      talking_head_demo: 0,
      talking_head_sandwich: 0,
      cutout_avatar: 0,
      slideshow: 0,
    },
    publishedByProductFit: {
      mobile_app: 0,
      web_saas: 0,
      universal: 0,
    },
    mobileSharePercent: null,
    webSharePercent: null,
    recommendedMobileAdditionsFor7030: 0,
    recommendedWebAdditionsFor7030: 0,
  };
}

export function computeLibraryCoverage(
  rows: ReadonlyArray<Pick<ValidatedLibraryRow, "status" | "format" | "workflowRecipe" | "productFit">>,
): LibraryCoverageSummary {
  const summary = buildEmptyCoverageSummary();
  summary.totalRows = rows.length;

  for (const row of rows) {
    summary.byStatus[row.status] += 1;
    if (row.status === "published") {
      summary.publishedTotal += 1;
      summary.publishedByFormat[row.format] += 1;
      summary.publishedByRecipe[row.workflowRecipe] += 1;
      summary.publishedByProductFit[row.productFit] += 1;
    }
  }

  const mobile = summary.publishedByProductFit.mobile_app;
  const web = summary.publishedByProductFit.web_saas;
  const targetedTotal = mobile + web;

  if (targetedTotal > 0) {
    summary.mobileSharePercent = Math.round((mobile / targetedTotal) * 1000) / 10;
    summary.webSharePercent = Math.round((web / targetedTotal) * 1000) / 10;

    // Target 70% mobile / 30% web => mobile / web = 7 / 3
    const neededMobile = Math.max(0, Math.ceil((web * 7) / 3) - mobile);
    const neededWeb = Math.max(0, Math.ceil((mobile * 3) / 7) - web);
    summary.recommendedMobileAdditionsFor7030 = neededMobile;
    summary.recommendedWebAdditionsFor7030 = neededWeb;
  }

  return summary;
}

export function validateLibraryExcelRows(
  rawRows: ReadonlyArray<LibraryExcelRawRow>,
): LibraryValidationResult {
  const rows: ValidatedLibraryRow[] = [];
  const errors: LibraryValidationIssue[] = [];
  const warnings: LibraryValidationIssue[] = [];

  const seenIds = new Map<string, number>();
  const seenShas = new Map<string, { rowNumber: number; id: string }>();

  for (let index = 0; index < rawRows.length; index += 1) {
    const raw = rawRows[index];
    const rowNumber =
      typeof raw.__rowNumber === "number" && Number.isFinite(raw.__rowNumber)
        ? raw.__rowNumber
        : index + 2;

    const id = cleanCellString(raw.id);
    const statusRaw = cleanCellString(raw.status)?.toLowerCase() ?? "pending_review";
    const formatRaw = cleanCellString(raw.format)?.toLowerCase();
    const recipeRaw = cleanCellString(raw.workflow_recipe)?.toLowerCase();
    const fitRaw = cleanCellString(raw.product_fit)?.toLowerCase() ?? "universal";
    const title = cleanCellString(raw.title);

    // Skip completely blank trailing rows
    if (!id && !title && !cleanCellString(raw.local_video_path) && !cleanCellString(raw.source_url)) {
      continue;
    }

    const rowErrorsStart = errors.length;
    const rowIdLabel = id ?? `row-${rowNumber}`;

    if (!id || !ID_PATTERN.test(id)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "id",
        message:
          "id must be 2–80 lowercase characters using letters, numbers, '-' or '_' (e.g. 'th-demo-001').",
      });
    } else if (seenIds.has(id)) {
      errors.push({
        rowNumber,
        id,
        column: "id",
        message: `Duplicate id '${id}' (already used on Excel row ${seenIds.get(id)}).`,
      });
    } else {
      seenIds.set(id, rowNumber);
    }

    if (!isExploreLibraryStatus(statusRaw)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "status",
        message: `Invalid status '${statusRaw}'. Allowed: ${EXPLORE_LIBRARY_STATUSES.join(", ")}.`,
      });
    }

    let resolvedFormat: ExploreLibraryFormat | null = null;
    if (!formatRaw || !isExploreLibraryFormat(formatRaw)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "format",
        message: `Invalid format '${formatRaw ?? ""}'. Allowed: ${EXPLORE_LIBRARY_FORMATS.join(", ")}.`,
      });
    } else {
      resolvedFormat = formatRaw;
    }

    let resolvedRecipe: ExploreWorkflowRecipe | null = null;
    if (!recipeRaw || !isExploreWorkflowRecipe(recipeRaw)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "workflow_recipe",
        message: `Invalid workflow_recipe '${recipeRaw ?? ""}'. Allowed: ${EXPLORE_WORKFLOW_RECIPES.join(", ")}.`,
      });
    } else {
      resolvedRecipe = recipeRaw;
    }

    if (resolvedFormat && resolvedRecipe) {
      const expectedFormat = RECIPE_TO_FORMAT[resolvedRecipe];
      if (expectedFormat !== resolvedFormat) {
        errors.push({
          rowNumber,
          id: rowIdLabel,
          column: "workflow_recipe",
          message: `workflow_recipe '${resolvedRecipe}' requires format '${expectedFormat}', but row has format '${resolvedFormat}'.`,
        });
      }
    }

    if (!isExploreProductFit(fitRaw)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "product_fit",
        message: `Invalid product_fit '${fitRaw}'. Allowed: ${EXPLORE_PRODUCT_FITS.join(", ")}.`,
      });
    }

    if (!title) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "title",
        message: "title is required.",
      });
    }

    const sourceUrl = cleanCellString(raw.source_url);
    if (sourceUrl && !isValidHttpUrl(sourceUrl)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "source_url",
        message: `source_url must start with http:// or https:// (got '${sourceUrl}').`,
      });
    }

    const platformRaw = cleanCellString(raw.source_platform)?.toLowerCase() ?? null;
    let resolvedPlatform: ExploreLibraryPlatform | null = null;
    if (platformRaw) {
      if (!isExploreLibraryPlatform(platformRaw)) {
        errors.push({
          rowNumber,
          id: rowIdLabel,
          column: "source_platform",
          message: `Invalid source_platform '${platformRaw}'. Allowed: ${EXPLORE_LIBRARY_PLATFORMS.join(", ")}.`,
        });
      } else {
        resolvedPlatform = platformRaw;
      }
    } else if (sourceUrl && isValidHttpUrl(sourceUrl)) {
      resolvedPlatform = detectSourcePlatformFromUrl(sourceUrl);
    }

    const parsedViews = parseViewCount(raw.view_count);
    if (parsedViews === "invalid") {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "view_count",
        message: `Invalid view_count '${String(raw.view_count)}'. Use an integer or shorthand like 2.4M or 850K.`,
      });
    }

    const parsedDuration = parseOptionalNumberCell(raw.duration_seconds);
    if (
      parsedDuration === "invalid" ||
      (parsedDuration !== null && (parsedDuration <= 0 || parsedDuration > 600))
    ) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "duration_seconds",
        message: `duration_seconds must be > 0 and <= 600 seconds (got '${String(raw.duration_seconds)}').`,
      });
    }

    const aspectRatioRaw = cleanCellString(raw.aspect_ratio) ?? "9:16";
    if (!isExploreLibraryAspectRatio(aspectRatioRaw)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "aspect_ratio",
        message: `Invalid aspect_ratio '${aspectRatioRaw}'. Allowed: ${EXPLORE_LIBRARY_ASPECT_RATIOS.join(", ")}.`,
      });
    }

    const verifiedRaw = parseBooleanCell(raw.verified);
    if (raw.verified !== null && raw.verified !== undefined && String(raw.verified).trim() !== "" && verifiedRaw === null) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "verified",
        message: `Invalid verified value '${String(raw.verified)}'. Use TRUE or FALSE.`,
      });
    }

    const seqParsed = parseOptionalNumberCell(raw.upload_batch_sequence);
    if (
      seqParsed === "invalid" ||
      (seqParsed !== null && (!Number.isInteger(seqParsed) || seqParsed < 0))
    ) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "upload_batch_sequence",
        message: `upload_batch_sequence must be a non-negative integer (got '${String(raw.upload_batch_sequence)}').`,
      });
    }

    // Parse optional cut markers (cut_markers_json JSON array overrides cut_1/cut_2 columns)
    const cutMarkers: LibraryCutMarker[] = [];
    const cutMarkersJsonRaw = cleanCellString(raw.cut_markers_json);
    if (cutMarkersJsonRaw) {
      try {
        const parsedMarkers: unknown = JSON.parse(cutMarkersJsonRaw);
        if (!Array.isArray(parsedMarkers)) {
          errors.push({
            rowNumber,
            id: rowIdLabel,
            column: "cut_markers_json",
            message: "cut_markers_json must be a JSON array of { label, startSeconds, endSeconds? }.",
          });
        } else {
          for (const item of parsedMarkers) {
            if (!item || typeof item !== "object" || Array.isArray(item)) {
              errors.push({
                rowNumber,
                id: rowIdLabel,
                column: "cut_markers_json",
                message: "Each entry in cut_markers_json must be an object.",
              });
              continue;
            }
            const rec = item as Record<string, unknown>;
            const label = cleanCellString(rec.label);
            const startVal = parseOptionalNumberCell(rec.startSeconds);
            const endVal = parseOptionalNumberCell(rec.endSeconds);
            if (!label || startVal === null || startVal === "invalid" || endVal === "invalid") {
              errors.push({
                rowNumber,
                id: rowIdLabel,
                column: "cut_markers_json",
                message: "cut_markers_json entries require string label and numeric startSeconds/endSeconds.",
              });
              continue;
            }
            if (startVal < 0 || (endVal !== null && endVal <= startVal)) {
              errors.push({
                rowNumber,
                id: rowIdLabel,
                column: "cut_markers_json",
                message: `Invalid cut_markers_json bounds for '${label}'.`,
              });
              continue;
            }
            if (
              typeof parsedDuration === "number" &&
              (startVal > parsedDuration + 0.5 ||
                (endVal !== null && endVal > parsedDuration + 0.5))
            ) {
              errors.push({
                rowNumber,
                id: rowIdLabel,
                column: "cut_markers_json",
                message: `cut_markers_json entry '${label}' exceeds clip duration (${parsedDuration}s).`,
              });
              continue;
            }
            cutMarkers.push({
              label,
              startSeconds: Math.round(startVal * 100) / 100,
              ...(endVal !== null ? { endSeconds: Math.round(endVal * 100) / 100 } : {}),
            });
          }
        }
      } catch {
        errors.push({
          rowNumber,
          id: rowIdLabel,
          column: "cut_markers_json",
          message: "cut_markers_json must contain valid JSON.",
        });
      }
    } else {
      const cutPairs: Array<{
        label: string;
        startCol: LibraryExcelColumn;
        endCol: LibraryExcelColumn;
      }> = [
        { label: "cut_1", startCol: "cut_1_start_s", endCol: "cut_1_end_s" },
        { label: "cut_2", startCol: "cut_2_start_s", endCol: "cut_2_end_s" },
      ];

      for (const pair of cutPairs) {
        const startVal = parseOptionalNumberCell(raw[pair.startCol]);
        const endVal = parseOptionalNumberCell(raw[pair.endCol]);

        if (startVal === "invalid") {
          errors.push({
            rowNumber,
            id: rowIdLabel,
            column: pair.startCol,
            message: `${pair.startCol} must be a number in seconds.`,
          });
          continue;
        }
        if (endVal === "invalid") {
          errors.push({
            rowNumber,
            id: rowIdLabel,
            column: pair.endCol,
            message: `${pair.endCol} must be a number in seconds.`,
          });
          continue;
        }
        if (startVal === null && endVal !== null) {
          errors.push({
            rowNumber,
            id: rowIdLabel,
            column: pair.startCol,
            message: `${pair.startCol} is required whenever ${pair.endCol} is provided.`,
          });
          continue;
        }
        if (startVal !== null) {
          if (startVal < 0) {
            errors.push({
              rowNumber,
              id: rowIdLabel,
              column: pair.startCol,
              message: `${pair.startCol} cannot be negative.`,
            });
            continue;
          }
          if (endVal !== null && endVal <= startVal) {
            errors.push({
              rowNumber,
              id: rowIdLabel,
              column: pair.endCol,
              message: `${pair.endCol} (${endVal}s) must be greater than ${pair.startCol} (${startVal}s).`,
            });
            continue;
          }
          if (
            typeof parsedDuration === "number" &&
            (startVal > parsedDuration + 0.5 ||
              (endVal !== null && endVal > parsedDuration + 0.5))
          ) {
            errors.push({
              rowNumber,
              id: rowIdLabel,
              column: endVal !== null ? pair.endCol : pair.startCol,
              message: `Cut marker exceeds clip duration (${parsedDuration}s).`,
            });
            continue;
          }

          cutMarkers.push({
            label: pair.label,
            startSeconds: Math.round(startVal * 100) / 100,
            ...(endVal !== null ? { endSeconds: Math.round(endVal * 100) / 100 } : {}),
          });
        }
      }
    }

    const hookScript = cleanCellString(raw.hook_script);
    const demoScript = cleanCellString(raw.demo_script);
    const outroScript = cleanCellString(raw.outro_script);
    const hookFormula = cleanCellString(raw.hook_formula);
    const demoCoachingTip = cleanCellString(raw.demo_coaching_tip);
    const deliveryStyle = cleanCellString(raw.delivery_style);
    const avoidCopying = cleanCellString(raw.avoid_copying);
    const parsedVoiceSpeed = parseOptionalNumberCell(raw.voice_speed);
    if (
      parsedVoiceSpeed === "invalid" ||
      (parsedVoiceSpeed !== null && (parsedVoiceSpeed < 0.7 || parsedVoiceSpeed > 1.3))
    ) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "voice_speed",
        message: `voice_speed must be between 0.7 and 1.3 (got '${String(raw.voice_speed)}').`,
      });
    }
    const cutoutLayoutRaw = cleanCellString(raw.cutout_layout)?.toLowerCase() ?? null;
    let recommendedCutoutLayout: LibraryCutoutLayout | undefined;
    if (cutoutLayoutRaw) {
      if ((LIBRARY_CUTOUT_LAYOUTS as readonly string[]).includes(cutoutLayoutRaw)) {
        recommendedCutoutLayout = cutoutLayoutRaw as LibraryCutoutLayout;
      } else {
        errors.push({
          rowNumber,
          id: rowIdLabel,
          column: "cutout_layout",
          message: `Invalid cutout_layout '${cutoutLayoutRaw}'. Allowed: ${LIBRARY_CUTOUT_LAYOUTS.join(", ")}.`,
        });
      }
    }
    let extraBlueprint: LibraryViralBlueprint | undefined;
    const blueprintJsonRaw = cleanCellString(raw.blueprint_json);
    if (blueprintJsonRaw) {
      try {
        const parsedJson: unknown = JSON.parse(blueprintJsonRaw);
        if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
          errors.push({
            rowNumber,
            id: rowIdLabel,
            column: "blueprint_json",
            message: "blueprint_json must be a JSON object.",
          });
        } else {
          extraBlueprint = parseLibraryViralBlueprint(parsedJson);
        }
      } catch {
        errors.push({
          rowNumber,
          id: rowIdLabel,
          column: "blueprint_json",
          message: "blueprint_json must contain valid JSON.",
        });
      }
    }
    const mergedBlueprintRaw: LibraryViralBlueprint = {
      ...(extraBlueprint ?? {}),
      ...(hookFormula ? { hookFormula } : {}),
      ...(demoCoachingTip ? { demoCoachingTip } : {}),
      ...(typeof parsedVoiceSpeed === "number"
        ? { voiceSpeed: Math.round(parsedVoiceSpeed * 100) / 100 }
        : {}),
      ...(deliveryStyle ? { deliveryStyle } : {}),
      ...(recommendedCutoutLayout ? { recommendedCutoutLayout } : {}),
      ...(avoidCopying ? { avoidCopying } : {}),
    };
    const blueprint: LibraryViralBlueprint | undefined =
      Object.keys(mergedBlueprintRaw).length > 0 ? mergedBlueprintRaw : undefined;
    const script: LibraryScriptJson | null =
      hookScript || demoScript || outroScript || blueprint
        ? {
            ...(hookScript ? { hook: hookScript } : {}),
            ...(demoScript ? { demo: demoScript } : {}),
            ...(outroScript ? { outro: outroScript } : {}),
            ...(blueprint ? { blueprint } : {}),
          }
        : null;

    const localVideoPath = cleanCellString(raw.local_video_path);
    const localPosterPath = cleanCellString(raw.local_poster_path);
    const localContactStripPath = cleanCellString(raw.local_contact_strip_path);
    const sourceSha256 = cleanCellString(raw.source_sha256)?.toLowerCase() ?? null;
    const gcsVideoUrl = cleanCellString(raw.gcs_video_url);
    const gcsPosterUrl = cleanCellString(raw.gcs_poster_url);
    const localPreviewVideoPath = cleanCellString(raw.local_preview_video_path);
    const localAudioPath = cleanCellString(raw.local_audio_path);
    const parsedAudioDuration = parseOptionalNumberCell(raw.audio_duration_seconds);
    const audioSha256 = cleanCellString(raw.audio_sha256)?.toLowerCase() ?? null;
    const gcsPreviewVideoUrl = cleanCellString(raw.gcs_preview_video_url);
    const gcsAudioUrl = cleanCellString(raw.gcs_audio_url);

    if (
      parsedAudioDuration === "invalid" ||
      (parsedAudioDuration !== null && (parsedAudioDuration <= 0 || parsedAudioDuration > 600))
    ) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "audio_duration_seconds",
        message: `audio_duration_seconds must be > 0 and <= 600 seconds (got '${String(raw.audio_duration_seconds)}').`,
      });
    }
    if (audioSha256 && !SHA256_PATTERN.test(audioSha256)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "audio_sha256",
        message: "audio_sha256 must be a 64-character hex SHA-256 hash.",
      });
    }
    if (gcsPreviewVideoUrl && !isValidHttpUrl(gcsPreviewVideoUrl)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "gcs_preview_video_url",
        message: "gcs_preview_video_url must be a valid http(s) URL.",
      });
    }
    if (gcsAudioUrl && !isValidHttpUrl(gcsAudioUrl)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "gcs_audio_url",
        message: "gcs_audio_url must be a valid http(s) URL.",
      });
    }

    if (sourceSha256) {
      if (!SHA256_PATTERN.test(sourceSha256)) {
        errors.push({
          rowNumber,
          id: rowIdLabel,
          column: "source_sha256",
          message: "source_sha256 must be a 64-character hex SHA-256 hash.",
        });
      } else {
        const previous = seenShas.get(sourceSha256);
        if (previous) {
          warnings.push({
            rowNumber,
            id: rowIdLabel,
            column: "source_sha256",
            message: `Same video content hash as row ${previous.rowNumber} ('${previous.id}').`,
          });
        } else {
          seenShas.set(sourceSha256, { rowNumber, id: rowIdLabel });
        }
      }
    }

    if (gcsVideoUrl && !isValidHttpUrl(gcsVideoUrl)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "gcs_video_url",
        message: "gcs_video_url must be a valid http(s) URL.",
      });
    }
    if (gcsPosterUrl && !isValidHttpUrl(gcsPosterUrl)) {
      errors.push({
        rowNumber,
        id: rowIdLabel,
        column: "gcs_poster_url",
        message: "gcs_poster_url must be a valid http(s) URL.",
      });
    }

    // Strict media requirements for rows marked 'published'
    if (statusRaw === "published") {
      if (resolvedFormat !== "slideshow" && !gcsVideoUrl && !localVideoPath) {
        errors.push({
          rowNumber,
          id: rowIdLabel,
          column: "local_video_path",
          message:
            "Published video rows require either gcs_video_url or local_video_path.",
        });
      }
      if (!gcsPosterUrl && !localPosterPath) {
        errors.push({
          rowNumber,
          id: rowIdLabel,
          column: "local_poster_path",
          message:
            "Published rows require either gcs_poster_url or local_poster_path (public.explore_references.poster_url is NOT NULL).",
        });
      }
      if (verifiedRaw === false) {
        warnings.push({
          rowNumber,
          id: rowIdLabel,
          column: "verified",
          message: "Row is marked 'published' while verified=FALSE.",
        });
      }
    }

    if (
      errors.length === rowErrorsStart &&
      id &&
      isExploreLibraryStatus(statusRaw) &&
      resolvedFormat &&
      resolvedRecipe &&
      isExploreProductFit(fitRaw) &&
      title &&
      isExploreLibraryAspectRatio(aspectRatioRaw)
    ) {
      rows.push({
        rowNumber,
        id,
        status: statusRaw,
        format: resolvedFormat,
        workflowRecipe: resolvedRecipe,
        productFit: fitRaw,
        subLibrary: cleanCellString(raw.sub_library),
        title,
        sourceUrl,
        sourcePlatform: resolvedPlatform,
        viewCount: typeof parsedViews === "number" ? parsedViews : null,
        durationSeconds: typeof parsedDuration === "number" ? parsedDuration : null,
        aspectRatio: aspectRatioRaw,
        verified: verifiedRaw ?? false,
        uploadBatchSequence: typeof seqParsed === "number" ? seqParsed : 0,
        cutMarkers: cutMarkers.length > 0 ? cutMarkers : null,
        script,
        scenePrompt: cleanCellString(raw.scene_prompt),
        notes: cleanCellString(raw.notes),
        localVideoPath,
        localPosterPath,
        localContactStripPath,
        sourceSha256,
        gcsVideoUrl,
        gcsPosterUrl,
        localPreviewVideoPath,
        localAudioPath,
        audioDurationSeconds: typeof parsedAudioDuration === "number" ? parsedAudioDuration : null,
        audioSha256,
        gcsPreviewVideoUrl,
        gcsAudioUrl,
      });
    }
  }

  const publishedRows = rows.filter((row) => row.status === "published");
  const archivedRows = rows.filter(
    (row) =>
      row.status === "archived" &&
      Boolean(row.gcsPosterUrl || row.localPosterPath),
  );
  const syncableRows = [...publishedRows, ...archivedRows];
  const coverage = computeLibraryCoverage(rows);

  return {
    rows,
    syncableRows,
    publishedRows,
    archivedRows,
    errors,
    warnings,
    coverage,
  };
}

export function buildExploreReferenceDbRow(
  row: ValidatedLibraryRow,
  mediaUrls: {
    videoUrl: string | null;
    posterUrl: string;
    previewVideoUrl?: string | null;
    audioUrl?: string | null;
    audioSha256?: string | null;
  },
): ExploreReferenceDbRow {
  const resolvedPreviewUrl = mediaUrls.previewVideoUrl ?? mediaUrls.videoUrl;
  const resolvedAudioUrl = mediaUrls.audioUrl ?? null;
  const resolvedAudioSha = resolvedAudioUrl
    ? (mediaUrls.audioSha256 ?? row.audioSha256 ?? null)
    : null;
  return {
    id: row.id,
    format: row.format,
    workflow_recipe: row.workflowRecipe,
    status: row.status,
    product_fit: row.productFit,
    sub_library: row.subLibrary,
    title: row.title,
    video_url: mediaUrls.videoUrl,
    preview_video_url: resolvedPreviewUrl,
    hook_preview_video_url: row.format === "hook" ? resolvedPreviewUrl : null,
    poster_url: mediaUrls.posterUrl,
    audio_url: resolvedAudioUrl,
    audio_sha256: resolvedAudioSha,
    audio_duration_seconds: resolvedAudioUrl ? row.audioDurationSeconds : null,
    audio_title: resolvedAudioUrl ? `${row.title} · Original audio` : null,
    source_sha256: row.sourceSha256,
    source_url: row.sourceUrl,
    source_platform: row.sourcePlatform,
    view_count: row.viewCount,
    duration_seconds: row.durationSeconds,
    aspect_ratio: row.aspectRatio,
    cut_markers_json: row.cutMarkers,
    script_json: row.script,
    scene_prompt: row.scenePrompt,
    slides_json: null,
    verified: row.verified,
    upload_batch_sequence: row.uploadBatchSequence,
  };
}

export type TranscriptSegment = {
  startSeconds: number;
  endSeconds: number;
  text: string;
};

/**
 * Splits timestamped ASR segments into `hook_script`, `demo_script`, and `outro_script`
 * using detected visual scene cuts so Talking Head + Demo / Sandwich rows pre-fill cleanly in Excel.
 */
export function splitTranscriptByCuts(params: {
  segments: readonly TranscriptSegment[];
  cutsSeconds: readonly number[];
  durationSeconds: number;
  workflowRecipe?: ExploreWorkflowRecipe;
  manualCut1StartSeconds?: number | null;
  manualCut1EndSeconds?: number | null;
}): {
  hookScript: string | null;
  demoScript: string | null;
  outroScript: string | null;
  cut1StartSeconds: number | null;
  cut1EndSeconds: number | null;
} {
  const cleanedSegments = params.segments
    .map((seg) => ({
      startSeconds: Number(seg.startSeconds) || 0,
      endSeconds: Number(seg.endSeconds) || 0,
      text: String(seg.text ?? "").replace(/\s+/g, " ").trim(),
    }))
    .filter((seg) => seg.text.length > 0);

  if (cleanedSegments.length === 0) {
    return {
      hookScript: null,
      demoScript: null,
      outroScript: null,
      cut1StartSeconds: null,
      cut1EndSeconds: null,
    };
  }

  const joinSegments = (list: readonly TranscriptSegment[]) => {
    const joined = list
      .map((item) => item.text)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    return joined.length > 0 ? joined : null;
  };

  const fullText = joinSegments(cleanedSegments);
  const recipe = params.workflowRecipe ?? "talking_head_full";

  const validManualStart =
    typeof params.manualCut1StartSeconds === "number" &&
    Number.isFinite(params.manualCut1StartSeconds) &&
    params.manualCut1StartSeconds > 0.2 &&
    params.manualCut1StartSeconds < params.durationSeconds - 0.2
      ? Math.round(params.manualCut1StartSeconds * 100) / 100
      : null;
  const validManualEnd =
    validManualStart !== null &&
    typeof params.manualCut1EndSeconds === "number" &&
    Number.isFinite(params.manualCut1EndSeconds) &&
    params.manualCut1EndSeconds > validManualStart + 0.5 &&
    params.manualCut1EndSeconds < params.durationSeconds - 0.2
      ? Math.round(params.manualCut1EndSeconds * 100) / 100
      : null;

  // Deduplicate interior visual cuts away from the extreme start/end edges
  const interiorCuts: number[] = [];
  for (const rawCut of [...params.cutsSeconds].sort((a, b) => a - b)) {
    if (!Number.isFinite(rawCut)) continue;
    if (rawCut < 1.5 || rawCut > params.durationSeconds - 1.2) continue;
    if (interiorCuts.length === 0 || rawCut - interiorCuts[interiorCuts.length - 1] >= 0.8) {
      interiorCuts.push(Math.round(rawCut * 100) / 100);
    }
  }

  if (
    recipe === "talking_head_full" ||
    (recipe === "cutout_avatar" && validManualStart === null) ||
    (validManualStart === null && interiorCuts.length === 0)
  ) {
    return {
      hookScript: fullText,
      demoScript: null,
      outroScript: null,
      cut1StartSeconds: null,
      cut1EndSeconds: null,
    };
  }

  const firstCut = validManualStart ?? interiorCuts[0];
  const fallbackEndAfterManual =
    validManualStart !== null
      ? interiorCuts.filter((cut) => cut > validManualStart + 2.0).at(-1) ?? null
      : null;
  const lastCut =
    validManualStart !== null
      ? validManualEnd ?? fallbackEndAfterManual
      : interiorCuts.length >= 2
        ? interiorCuts[interiorCuts.length - 1]
        : null;
  const hasSandwichWindow =
    recipe === "talking_head_sandwich" &&
    lastCut !== null &&
    lastCut - firstCut >= (validManualEnd !== null ? 0.5 : 2.0);

  if (hasSandwichWindow && lastCut !== null) {
    const hookSegs: TranscriptSegment[] = [];
    const demoSegs: TranscriptSegment[] = [];
    const outroSegs: TranscriptSegment[] = [];
    for (const seg of cleanedSegments) {
      const mid = (seg.startSeconds + Math.max(seg.startSeconds, seg.endSeconds)) / 2;
      if (mid < firstCut) hookSegs.push(seg);
      else if (mid < lastCut) demoSegs.push(seg);
      else outroSegs.push(seg);
    }
    return {
      hookScript: joinSegments(hookSegs) ?? fullText,
      demoScript: joinSegments(demoSegs),
      outroScript: joinSegments(outroSegs),
      cut1StartSeconds: firstCut,
      cut1EndSeconds: lastCut,
    };
  }

  const hookSegs: TranscriptSegment[] = [];
  const demoSegs: TranscriptSegment[] = [];
  for (const seg of cleanedSegments) {
    const mid = (seg.startSeconds + Math.max(seg.startSeconds, seg.endSeconds)) / 2;
    if (mid < firstCut) hookSegs.push(seg);
    else demoSegs.push(seg);
  }

  return {
    hookScript: joinSegments(hookSegs) ?? fullText,
    demoScript: joinSegments(demoSegs),
    outroScript: null,
    cut1StartSeconds: firstCut,
    cut1EndSeconds: null,
  };
}
