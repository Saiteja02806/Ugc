"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

import { WorkspaceLink as Link } from "@/components/layout/workspace-navigation-feedback";
import styles from "@/components/explore/explore-workspace.module.css";
import {
  FREE_CONTENT_QUERY_PARAM,
  FREE_CONTENT_QUERY_VALUE,
} from "@/lib/marketing/free-content-unlock";
import { cn } from "@/lib/utils";

function ExploreFreeBundlesBadgeContent({
  className,
}: {
  className?: string;
}) {
  const searchParams = useSearchParams();
  if (searchParams.get(FREE_CONTENT_QUERY_PARAM) !== FREE_CONTENT_QUERY_VALUE) {
    return null;
  }

  return (
    <Link
      href="/free-tools"
      data-free-bundles-badge="available"
      className={cn(
        styles.freeBundlesButton,
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] px-3.5 text-sm font-semibold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        className,
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-3.5 shrink-0 text-emerald-400"
        aria-hidden="true"
        data-free-bundles-icon="star"
      >
        <path d="M12 2.5L14.65 9.35L21.5 12L14.65 14.65L12 21.5L9.35 14.65L2.5 12L9.35 9.35Z" />
      </svg>
      <span>Free bundles</span>
    </Link>
  );
}

export function ExploreFreeBundlesBadge({
  className,
}: {
  className?: string;
} = {}) {
  return (
    <Suspense fallback={null}>
      <ExploreFreeBundlesBadgeContent className={className} />
    </Suspense>
  );
}
