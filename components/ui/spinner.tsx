import { cn } from "@/lib/utils";
import type { ComponentProps } from "react";

type SpinnerProps = ComponentProps<"svg"> & { size?: number };

/** Standard application loading indicator: one rotating arc.
 * Explore keeps the branded three-block loader (`BlocksSpinner`); every other
 * surface uses this one through `LoadingIndicator`. */
export function Spinner({ className, size = 16, ...props }: SpinnerProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      data-spinner=""
      data-loading-indicator=""
      className={cn("shrink-0 animate-spin motion-reduce:animate-none", className)}
      {...props}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
