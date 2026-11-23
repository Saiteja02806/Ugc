import type { AIStudioVideoAspectRatio } from "@/lib/ai-studio/generation-settings";
import { GenerationProgress } from "@/components/generation/generation-progress";

/** Shared waiting visual for AI Studio and connected Explore video workflows.
 * The media frame keeps its final size, so the finished video drops into the
 * same box instead of reflowing the pane. */
export function VideoGenerationPlaceholder({ aspectRatio = "9:16", referenceImageUrl, referenceImageLabel, label = "Creating your video" }: {
  aspectRatio?: AIStudioVideoAspectRatio;
  referenceImageUrl?: string | null;
  referenceImageLabel?: string | null;
  label?: string;
}) {
  return <GenerationProgress
    data-video-generation-placeholder
    kind="video"
    aspectRatio={aspectRatio}
    referenceImageUrl={referenceImageUrl}
    referenceImageLabel={referenceImageLabel}
    label={label}
  />;
}
