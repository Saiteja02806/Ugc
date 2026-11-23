export const WALL_TEXT_CONTENT_LAYOUT_VERSION =
  "wall-text-overlay-v13" as const;
export const PREVIOUS_WALL_TEXT_CONTENT_LAYOUT_VERSION =
  "wall-text-overlay-v12" as const;
export const LEGACY_WALL_TEXT_CONTENT_LAYOUT_VERSION =
  "wall-text-overlay-v11" as const;
export const OLDER_WALL_TEXT_CONTENT_LAYOUT_VERSION =
  "wall-text-overlay-v10" as const;
export const HISTORICAL_WALL_TEXT_CONTENT_LAYOUT_VERSION =
  "wall-text-overlay-v9" as const;
// V5 first introduced the measured final-layout contract. V4 predates it and
// remains readable for the writer's historical semantic payloads.
export const EARLIEST_WALL_TEXT_CONTENT_LAYOUT_VERSION =
  "wall-text-overlay-v8" as const;
export const OLDEST_WALL_TEXT_CONTENT_LAYOUT_VERSION =
  "wall-text-overlay-v7" as const;
export const ANCIENT_WALL_TEXT_CONTENT_LAYOUT_VERSION =
  "wall-text-overlay-v6" as const;
export const WALL_TEXT_LAYOUT_VERSION = "wall-text-layout-v4" as const;
// V9 is the approved B treatment: Arial Bold 700 at 52px with a crisp 4px
// outline and no drop shadow. Older treatments remain immutable for historical cards.
export const WALL_TEXT_FINAL_LAYOUT_VERSION = "wall-text-final-layout-v9" as const;
export const PREVIOUS_WALL_TEXT_FINAL_LAYOUT_VERSION =
  "wall-text-final-layout-v8" as const;
export const LEGACY_WALL_TEXT_FINAL_LAYOUT_VERSION =
  "wall-text-final-layout-v7" as const;
export const OLDER_WALL_TEXT_FINAL_LAYOUT_VERSION =
  "wall-text-final-layout-v6" as const;
export const HISTORICAL_WALL_TEXT_FINAL_LAYOUT_VERSION =
  "wall-text-final-layout-v5" as const;
export const EARLIEST_WALL_TEXT_FINAL_LAYOUT_VERSION =
  "wall-text-final-layout-v4" as const;
export const OLDEST_WALL_TEXT_FINAL_LAYOUT_VERSION =
  "wall-text-final-layout-v3" as const;
export const WALL_TEXT_GENERATOR_VERSION =
  "business-profile-wall-text-v9" as const;
// Version the measured inner text boundary separately from the generator.
// This lets the feed recognize V9 rows saved before the raster edge guard and
// send them through the existing measured backfill path.
export const WALL_TEXT_RENDER_SAFETY_VERSION =
  "wall-text-inner-safe-v3" as const;
// Freeform is the current Wall writing mode. It is deliberately separate from
// the dormant 30-format registry so new copy is never mislabeled as a format
// it was not asked to follow.
export const WALL_TEXT_FREEFORM_PATTERN = "freeform" as const;
export const WALL_TEXT_FREEFORM_FORMAT_LIBRARY_VERSION =
  "wall-text-formats-disabled-v1" as const;
export const WALL_TEXT_FREEFORM_SELECTOR_VERSION =
  "wall-text-freeform-selection-v1" as const;
export const PREVIOUS_WALL_TEXT_GENERATOR_VERSION =
  "business-profile-wall-text-v8" as const;
export const LEGACY_WALL_TEXT_GENERATOR_VERSION =
  "business-profile-wall-text-v7" as const;
export const OLDER_WALL_TEXT_GENERATOR_VERSION =
  "business-profile-wall-text-v6" as const;
export const WALL_TEXT_READABLE_GENERATOR_VERSIONS = [
  OLDER_WALL_TEXT_GENERATOR_VERSION,
  LEGACY_WALL_TEXT_GENERATOR_VERSION,
  PREVIOUS_WALL_TEXT_GENERATOR_VERSION,
  WALL_TEXT_GENERATOR_VERSION,
] as const;

export const LEGACY_WALL_TEXT_PATTERNS = [
  "problem_change_result",
  "mistake_correction",
  "situation_discovery",
  "before_after",
  "belief_reframe",
  "action_benefit",
] as const;

export const LEGACY_WALL_TEXT_FORMAT_IDS = [
  "identity_mirror",
  "recognizable_moment",
  "hidden_truth",
  "contrarian_reframe",
  "personal_confession",
  "aspiration_redefinition",
  "pain_beneath_the_pain",
  "niche_insight",
  "list_rules",
  "community_prompt",
  "analogy_reframe",
  "progression_sequence",
] as const;

export const WALL_TEXT_FORMAT_IDS = [
  "hidden_alternative",
  "manual_automatic",
  "secret_advantage",
  "outcome_mystery",
  "authority_reaction",
  "personal_obsession",
  "numbered_curiosity",
  "rule_checklist",
  "hidden_cause",
  "contrarian_opinion",
  "niche_pov",
  "community_question",
  "transformation_timeframe",
  "method_framework",
  "emotional_reframe",
  "personal_manifesto",
  "relatable_situation",
  "desire_identity_stack",
  "old_way_regret",
  "retrospective_lesson",
  "self_audit",
  "warning_alert",
  "personal_stance",
  "future_snapshot",
  "metaphor_reframe",
  "swap_upgrade_stack",
  "niche_milestones",
  "insider_truths",
  "aspirational_archetype",
  "internal_conflict",
] as const;

// Kept as a compatibility export for consumers that read legacy saved Walls.
export const WALL_TEXT_PATTERNS = [
  ...LEGACY_WALL_TEXT_PATTERNS,
  ...LEGACY_WALL_TEXT_FORMAT_IDS,
  ...WALL_TEXT_FORMAT_IDS,
  WALL_TEXT_FREEFORM_PATTERN,
] as const;

export const WALL_TEXT_SEGMENT_ROLES = [
  "lead",
  "support",
  "closing",
] as const;
export const WALL_TEXT_PLACEMENT_ZONES = [
  "upper-middle",
  "middle",
  "lower-middle",
] as const;

export type LegacyWallTextPattern =
  (typeof LEGACY_WALL_TEXT_PATTERNS)[number];
export type WallTextFormatId = (typeof WALL_TEXT_FORMAT_IDS)[number];
export type LegacyWallTextFormatId =
  (typeof LEGACY_WALL_TEXT_FORMAT_IDS)[number];
export type WallTextPattern = (typeof WALL_TEXT_PATTERNS)[number];
export type WallTextSegmentRole = (typeof WALL_TEXT_SEGMENT_ROLES)[number];
export type WallTextPlacementZone = (typeof WALL_TEXT_PLACEMENT_ZONES)[number];
// Existing 36-42px layouts remain readable without reflow. The current layout
// engine emits fixed 50px layouts; earlier saved sizes remain readable.
export type WallTextFontSize = 36 | 38 | 40 | 42 | 44 | 46 | 48 | 50 | 52;
export type WallTextNormalizedBox = {
  height: number;
  width: number;
  x: number;
  y: number;
};
export type WallTextSegment = {
  lines: string[];
  role: WallTextSegmentRole;
};
export type WallTextProseContent = {
  kind: "prose";
  text: string;
};
export type WallTextListContent = {
  items: string[];
  kind: "list";
  title: string;
};
export type WallTextPlainContent = {
  kind: "text";
  text: string;
};
export type WallTextSourceContent =
  | WallTextPlainContent
  | WallTextProseContent
  | WallTextListContent;
// Grounding is optional only so historical Wall cards remain readable. New
// fact-grounded reservations persist this compact audit record alongside the
// rendered copy; the complete immutable snapshot lives on the assignment.
export type WallTextGroundingMetadata = {
  anchorId: string;
  factSnapshotVersion: "business-facts-v1";
  factText: string;
  factType: "audience" | "capability" | "differentiator" | "outcome" | "pain";
  version: "wall-text-grounding-v2";
};
export type WallTextLayoutBlock = {
  gapAfterPx?: number;
  lines: string[];
  role: "item" | "prose" | "text" | "title";
};
type WallTextFinalLayoutBase = {
  textMode?: "manual";
  blocks: WallTextLayoutBlock[];
  fontSizePx: WallTextFontSize;
  lineHeightPx: number;
  textBox: WallTextNormalizedBox;
};
export type WallTextFinalLayout =
  | (WallTextFinalLayoutBase & {
      fontFamily: "Arial";
      fontWeight: 700;
      version: typeof WALL_TEXT_FINAL_LAYOUT_VERSION;
    })
  | (WallTextFinalLayoutBase & {
      fontFamily: "Arial";
      fontWeight: 700;
      version: typeof PREVIOUS_WALL_TEXT_FINAL_LAYOUT_VERSION;
    })
  | (WallTextFinalLayoutBase & {
      fontFamily: "Arial";
      fontWeight: 700;
      version: typeof LEGACY_WALL_TEXT_FINAL_LAYOUT_VERSION;
    })
  | (WallTextFinalLayoutBase & {
      fontFamily: "Arial";
      fontWeight: 700;
      version: typeof OLDER_WALL_TEXT_FINAL_LAYOUT_VERSION;
    })
  | (WallTextFinalLayoutBase & {
      fontFamily: "Avenir Next";
      fontWeight: 600;
      version: typeof HISTORICAL_WALL_TEXT_FINAL_LAYOUT_VERSION;
    })
  | (WallTextFinalLayoutBase & {
      fontFamily: "Arial";
      fontWeight: 400;
      version: typeof EARLIEST_WALL_TEXT_FINAL_LAYOUT_VERSION;
    })
  | (WallTextFinalLayoutBase & {
      fontFamily: "Arial";
      fontWeight: 500;
      version: typeof OLDEST_WALL_TEXT_FINAL_LAYOUT_VERSION;
    })
  | (WallTextFinalLayoutBase & {
      fontFamily: "Inter";
      fontWeight: 400;
      version:
        | "wall-text-final-layout-v2"
        | "wall-text-final-layout-v1";
    });
export type WallTextPlacementAnalysis = {
  contrastScore: number;
  faceBoxes: WallTextNormalizedBox[];
  faceOverlap: number;
  importantRegions: WallTextNormalizedBox[];
  selectedZone: WallTextPlacementZone;
  version: "wall-text-placement-v2";
};

export type TrendingWallTextContent = {
  finalLayout?: WallTextFinalLayout;
  formatId?: WallTextPattern;
  fullText: string;
  grounding?: WallTextGroundingMetadata;
  kind: "wall_text";
  layoutVersion:
    | typeof WALL_TEXT_CONTENT_LAYOUT_VERSION
    | typeof PREVIOUS_WALL_TEXT_CONTENT_LAYOUT_VERSION
    | typeof LEGACY_WALL_TEXT_CONTENT_LAYOUT_VERSION
    | typeof OLDER_WALL_TEXT_CONTENT_LAYOUT_VERSION
    | typeof HISTORICAL_WALL_TEXT_CONTENT_LAYOUT_VERSION
    | typeof EARLIEST_WALL_TEXT_CONTENT_LAYOUT_VERSION
    | typeof OLDEST_WALL_TEXT_CONTENT_LAYOUT_VERSION
    | typeof ANCIENT_WALL_TEXT_CONTENT_LAYOUT_VERSION
    | "wall-text-overlay-v5"
    | "wall-text-overlay-v4";
  pattern: WallTextPattern;
  renderFontSize?: WallTextFontSize;
  renderSafetyVersion?: typeof WALL_TEXT_RENDER_SAFETY_VERSION;
  segments: WallTextSegment[];
  sourceContent?: WallTextSourceContent;
};

export type TrendingWallTextLayout = {
  alignment: "center";
  placement: WallTextPlacementZone;
  placementSource: "face-analysis" | "visual-group-fallback";
  safeArea: {
    bottom: number;
    left: number;
    right: number;
    top: number;
  };
  textBox: WallTextNormalizedBox;
  version: typeof WALL_TEXT_LAYOUT_VERSION;
};

export function getWallTextRenderBlocks(content: TrendingWallTextContent): WallTextLayoutBlock[] {
  const blocks = content.finalLayout?.blocks;
  if (blocks?.length) {
    return blocks;
  }
  return (content.segments ?? []).map((segment) => ({
    lines: segment.lines,
    role: "prose" as const,
  }));
}
