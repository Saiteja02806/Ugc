"use client";

import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";

import { BlocksSpinner } from "@/components/ui/blocks-spinner";
import { Spinner } from "@/components/ui/spinner";

/**
 * Explore shows the branded three-block loader. Everywhere else the app shows
 * the standard rotating spinner. Components that can render on both surfaces
 * (shared workflow/results panels) use this resolver so the decision is made
 * once, at render time, instead of being hard-coded per call site.
 *
 * The proxy mounts Explore at the public root (`/` is rewritten to `/explore`)
 * while the address bar keeps `/`, so `/` counts as Explore here.
 */
export function isExploreSurface(pathname: string | null | undefined) {
  if (!pathname) return false;
  const normalized = pathname === "/" ? "/explore" : pathname.replace(/\/+$/, "");
  return normalized === "/explore" || normalized.startsWith("/explore/");
}

type LoadingIndicatorProps = ComponentProps<"svg"> & {
  size?: number;
  /** `auto` picks by route. Use `explore` for Explore-only subtrees that can be mounted elsewhere (for example fixtures). */
  variant?: "auto" | "explore" | "standard";
};

export function LoadingIndicator({ variant = "auto", ...props }: LoadingIndicatorProps) {
  const pathname = usePathname();
  const explore = variant === "explore" || (variant === "auto" && isExploreSurface(pathname));
  const Indicator = explore ? BlocksSpinner : Spinner;
  return <Indicator {...props} />;
}
