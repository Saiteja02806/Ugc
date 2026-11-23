import catalog from "./wall-reference-motion-catalog.json" with { type: "json" };
import { getWallReferenceMotion } from "./wall-money-motion.ts";
import { formatGeneratedMotionPhases, formatMotionPromptTimes } from "./motion-phase-display.ts";
import {
  buildStartingFrameAnimationPrompt,
  startingFrameWorkflowDirections,
} from "./starting-frame-workflow.ts";

export const WALL_TEXT_AUTO_DEFAULT_MODEL = "kling_3_0" as const;
export const WALL_TEXT_AUTO_MAX_PHOTOS = 5;
export const WALL_TEXT_AUTO_MODELS = [
  "kling_3_0",
  "kling_4_0",
  "seedance_2_5",
  "wan_3_0",
  "google_omni",
  "flux_3",
] as const;

export type WallTextAutoModel = (typeof WALL_TEXT_AUTO_MODELS)[number];

export function isWallTextAutoModel(value: unknown): value is WallTextAutoModel {
  return (
    typeof value === "string" &&
    (WALL_TEXT_AUTO_MODELS as readonly string[]).includes(value)
  );
}

export function getWallTextAutoDurations(model: WallTextAutoModel): number[] {
  if (model === "google_omni") return [4, 6, 8, 10];
  if (model === "flux_3") return Array.from({ length: 16 }, (_, i) => i + 5);
  if (model === "seedance_2_5") return Array.from({ length: 12 }, (_, i) => i + 4);
  if (model === "wan_3_0") return Array.from({ length: 13 }, (_, i) => i + 3);
  if (model === "kling_4_0") return Array.from({ length: 28 }, (_, i) => i + 3);
  return Array.from({ length: 13 }, (_, i) => i + 3); // kling_3_0: 3–15s
}

/**
 * Picks a sensible default duration for 1-click Text on screen generation:
 * matches the source clip length within 3–15s, and caps unusually long clips
 * (>15s, such as a 63s reference) to 10s so users never overspend credits.
 */
export function getWallTextAutoDefaultDuration(
  sourceDurationSeconds?: number | null,
  model: WallTextAutoModel = WALL_TEXT_AUTO_DEFAULT_MODEL,
): number {
  const supported = getWallTextAutoDurations(model);
  const raw =
    typeof sourceDurationSeconds === "number" &&
    Number.isFinite(sourceDurationSeconds) &&
    sourceDurationSeconds > 0
      ? sourceDurationSeconds > 15
        ? 10
        : Math.round(sourceDurationSeconds)
      : 6;
  const clamped = Math.max(supported[0], Math.min(supported[supported.length - 1], raw));
  return supported.reduce((best, value) =>
    Math.abs(value - clamped) < Math.abs(best - clamped) ? value : best,
  );
}

export type WallTextAutoReferenceMetadata = {
  referenceId: string;
  sourceSha256: string;
  durationSeconds: number;
  defaultPrompt: string;
};

type RawWallMotionEntry = {
  referenceId: string;
  sourceSha256: string;
  sourceDurationSeconds: number;
};

const entriesById = new Map<string, RawWallMotionEntry>(
  (catalog.entries as readonly RawWallMotionEntry[]).map((entry) => [entry.referenceId, entry]),
);

const metadataCache = new Map<string, WallTextAutoReferenceMetadata>();

export function getWallTextAutoMetadata(
  referenceId?: string | null,
): WallTextAutoReferenceMetadata | undefined {
  if (!referenceId) return undefined;
  const cached = metadataCache.get(referenceId);
  if (cached) return cached;
  const entry = entriesById.get(referenceId);
  if (!entry) return undefined;
  const rawMotion =
    getWallReferenceMotion(referenceId, entry.sourceSha256, 0) ??
    startingFrameWorkflowDirections("wall_text");
  const defaultPrompt = formatMotionPromptTimes(formatGeneratedMotionPhases(rawMotion));
  const value: WallTextAutoReferenceMetadata = {
    referenceId,
    sourceSha256: entry.sourceSha256,
    durationSeconds: entry.sourceDurationSeconds,
    defaultPrompt,
  };
  metadataCache.set(referenceId, value);
  return value;
}

/**
 * Compiles the controlled Stage 2 animation prompt for 1-click Wall of Text
 * generation, guaranteeing compliance with each model's provider prompt limit
 * (2,000 chars for ReAPI Google Omni, 2,500 chars for Kling 3.0, 10,000 chars
 * for Kling 4.0 / Seedance 2.5 / WAN 3.0 / FLUX 3) without dropping
 * clean-background or sound rules.
 */
export function buildWallTextAutoAnimationPrompt(params: {
  directions: string;
  durationSeconds: number;
  generateAudio: boolean;
  model: WallTextAutoModel;
  identityPhotoCount: number;
}): string {
  const maxDurationSeconds = Math.max(...getWallTextAutoDurations(params.model));
  const forwardsIdentityPhotos =
    params.model === "kling_4_0" ||
    params.model === "seedance_2_5" ||
    params.model === "wan_3_0";
  const promptLimit =
    params.model === "google_omni"
      ? 2_000
      : params.model === "kling_3_0"
        ? 2_500
        : 10_000;

  const compile = (directions: string) =>
    buildStartingFrameAnimationPrompt({
      workflow: "wall_text",
      directions,
      durationSeconds: params.durationSeconds,
      generateAudio: params.generateAudio,
      removePhysicalText: true,
      identityPhotoCount: forwardsIdentityPhotos ? params.identityPhotoCount : 0,
      maxDurationSeconds,
    });

  const trimmed = params.directions.trim();
  const full = compile(trimmed);
  if (full.length <= promptLimit) return full;

  // First try collapsing redundant whitespace/newlines without dropping words.
  const singleSpaced = trimmed.replace(/\s+/gu, " ");
  const singleSpacedFull = compile(singleSpaced);
  if (singleSpacedFull.length <= promptLimit) return singleSpacedFull;

  // Bound directions cleanly while preserving exact header, clean-background,
  // and sound clauses from buildStartingFrameAnimationPrompt.
  const overhead = singleSpacedFull.length - singleSpaced.length;
  const budget = Math.max(180, promptLimit - overhead - 24);
  const compacted = singleSpaced
    .slice(0, budget)
    .replace(/\s+\S*$/u, "")
    .trim();
  const bounded = compile(compacted || startingFrameWorkflowDirections("wall_text"));
  return bounded.length <= promptLimit ? bounded : bounded.slice(0, promptLimit).trim();
}
