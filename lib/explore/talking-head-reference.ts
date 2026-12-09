import { getAIStudioVideoDurations, type AIStudioVideoModel } from "../ai-studio/generation-settings";
import { getWorkflowVideoModels } from "./workflow-generation-settings";
import { getVideoReferencePolicy } from "../ai-studio/video-reference-policy";
import type { RecreateReference } from "./recreate-types";
import { MOVED_TALKING_HEAD_TO_HOOK_IDS } from "./hook-vocal-reaction-references";

export type TalkingHeadReference = RecreateReference & { durationSeconds: number; generationPrompt: string; sourceSha256?: string };

/**
 * Discovery only: keep the packaged sources and saved-reference recovery intact.
 * 2026-12-09: owner restored talking-sophia-designsthings, talking-websites-explainer,
 * talking-katiemeidt8 and talking-studyfetchlauren after a frame review found their
 * on-camera sections recreatable (the screen sections are the user's own demo).
 */
export const REMOVED_TALKING_HEAD_DISCOVERY_IDS = new Set([
  "talking-mumtipswithginny",
  "talking-sidghst",
  "talking-car-story-full",
]);

export function visibleTalkingHeadReferences<T extends { id: string }>(items: T[]): T[] {
  const replaced = new Set(["talking-discovery-full", "talking-bittenbyaturtle", "talking-carla-eatsss", "talking-taliameals"]);
  return items.filter(item => !replaced.has(item.id) && !REMOVED_TALKING_HEAD_DISCOVERY_IDS.has(item.id) && !MOVED_TALKING_HEAD_TO_HOOK_IDS.has(item.id) && item.id !== "talking-outdoor-discovery" && item.id !== "talking-outdoor-reaction" && item.id !== "talking-car-story" && item.id !== "talking-room-explainer" && item.id !== "talking-discovery" && item.id !== "talking-surprised-story");
}

export function talkingHeadReferenceSettings(model: AIStudioVideoModel, duration: number, availableModels = getWorkflowVideoModels().map(item => item.value)) {
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("This reference has no readable duration. Choose another example.");
  if (duration > 30) throw new Error("Preview only: video references support up to 30 seconds. This original is kept at its full length.");
  const supported = [model, ...availableModels].find(candidate => {
    const policy = getVideoReferencePolicy(candidate);
    return policy.allowedKinds.includes("video") && duration <= policy.maxVideoDuration;
  });
  if (!supported) throw new Error("Video references are unavailable right now. You can still upload a talking-head video or generate from your instructions.");
  const rounded = Math.round(duration);
  const seconds = getAIStudioVideoDurations(supported).reduce((best, value) => Math.abs(value - rounded) < Math.abs(best - rounded) ? value : best);
  return { model: supported, duration: seconds };
}
