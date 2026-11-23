"use client";

import { useEffect, useState } from "react";

import { LidarPointCloudCanvas } from "@/components/video/lidar-point-cloud-canvas";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { cn } from "@/lib/utils";

export type GenerationProgressKind = "image" | "video";

/** Elapsed time is the only progress fact the providers give us, so it is the
 * only number shown. Stage copy stays generic instead of inventing a percentage. */
function useElapsedLabel(enabled: boolean) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    // Counted from mount: the wait visual unmounts when the generation ends.
    const timer = window.setInterval(() => setSeconds((current) => current + 1), 1_000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  if (!enabled || seconds < 1) return null;
  const minutes = Math.floor(seconds / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return minutes > 0 ? `${minutes}:${rest}` : `${rest}s`;
}

/**
 * Shared waiting visual for a generation that produces media: the reserved
 * media frame, the reference thumbnail, the LiDAR field, a scan sweep and an
 * indeterminate progress track. Reduced motion collapses to a static frame;
 * the progress text and `role="status"` keep it announced either way.
 */
export function GenerationProgress({
  kind = "video",
  aspectRatio,
  referenceImageUrl,
  referenceImageLabel,
  label,
  hint,
  detail,
  showElapsed = true,
  compact = false,
  className,
  style,
  ...props
}: {
  kind?: GenerationProgressKind;
  aspectRatio?: string | null;
  referenceImageUrl?: string | null;
  referenceImageLabel?: string | null;
  label: string;
  hint?: string | null;
  detail?: string | null;
  showElapsed?: boolean;
  /** Smaller footprint for status areas inside a panel rather than a full preview pane. */
  compact?: boolean;
  className?: string;
} & Omit<React.ComponentProps<"div">, "children">) {
  const elapsed = useElapsedLabel(showElapsed && !compact);
  const ratio = aspectRatio ? aspectRatio.replace(":", " / ") : undefined;

  return (
    <div
      data-generation-progress={kind}
      className={cn(
        "relative isolate flex overflow-hidden bg-card-muted ring-1 ring-primary/20 select-none",
        compact ? "size-full items-center justify-center rounded-[10px]" : "rounded-[16px]",
        className,
      )}
      style={{ aspectRatio: ratio, ...style }}
      {...props}
    >
      {referenceImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={referenceImageUrl}
          alt={referenceImageLabel ?? (kind === "video" ? "Video reference" : "Image reference")}
          className="absolute inset-0 size-full object-cover opacity-25 blur-[1px]"
        />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-black/35 to-black/75" />
      <LidarPointCloudCanvas className="pointer-events-none absolute inset-0 size-full" />
      <span aria-hidden="true" className="generation-progress-sweep pointer-events-none absolute inset-0" />
      <span aria-hidden="true" className="generation-progress-scanline pointer-events-none absolute inset-x-0" />
      <span aria-hidden="true" className="generation-progress-corners pointer-events-none absolute inset-3" />

      <div
        className={cn(
          "pointer-events-none relative z-10 flex flex-col items-center justify-center text-center",
          compact ? "gap-2 px-2" : "absolute inset-0 gap-3 px-3",
        )}
        role="status"
        aria-live="polite"
        aria-label={label}
      >
        <span
          className={cn(
            "inline-flex items-center justify-center rounded-full border border-white/15 bg-black/45 text-amber-400 shadow-lg backdrop-blur-sm",
            compact ? "size-8" : "size-10",
          )}
        >
          <LoadingIndicator className={compact ? "size-3.5" : "size-4"} aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <p className={cn("font-semibold text-white drop-shadow-sm", compact ? "text-[11px]" : "text-xs")}>{label}</p>
          {hint ?? detail ? (
            <p className="text-[11px] leading-4 text-white/70">{detail ?? hint}</p>
          ) : (
            <p className="text-[11px] leading-4 text-white/70">Your result will appear here.</p>
          )}
          {elapsed ? <p className="text-[10px] tabular-nums text-white/50">{elapsed} elapsed</p> : null}
        </div>
      </div>

      <span aria-hidden="true" className="generation-progress-track pointer-events-none absolute inset-x-0 bottom-0" />
    </div>
  );
}
