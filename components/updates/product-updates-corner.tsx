"use client";

import { ArrowUpRight, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { useAuth } from "@/contexts/auth-context";
import {
  LATEST_PRODUCT_UPDATE,
  shouldShowProductUpdateNotice,
} from "@/lib/updates/product-updates";

const PRODUCT_UPDATES_SEEN_STORAGE_KEY = "ugc-pilot.product-updates.last-seen";
const PRODUCT_UPDATES_CHANGE_EVENT = "ugc-pilot:product-updates-change";

export function ProductUpdatesCorner() {
  const pathname = usePathname();
  const { loading: isAuthLoading, user } = useAuth();
  const [isDismissedInSession, setIsDismissedInSession] = useState(false);
  const isAnalyticsPage =
    pathname === "/analytics" || pathname.startsWith("/analytics/");
  const lastSeenUpdateId = useSyncExternalStore(
    subscribeToProductUpdatePreference,
    getLastSeenUpdateId,
    getServerLastSeenUpdateId,
  );
  // Show only to existing signed-in users (not signed-out visitors and not
  // brand-new accounts created after this release shipped).
  const isVisible =
    !isAuthLoading &&
    Boolean(user) &&
    !isDismissedInSession &&
    lastSeenUpdateId !== LATEST_PRODUCT_UPDATE.id &&
    shouldShowProductUpdateNotice(
      LATEST_PRODUCT_UPDATE,
      user?.createdAt ?? null,
    ) &&
    pathname !== "/updates" &&
    !isAnalyticsPage;

  if (!isVisible) {
    return null;
  }

  const isFix = LATEST_PRODUCT_UPDATE.kind === "fix";
  const eyebrow =
    LATEST_PRODUCT_UPDATE.kind === "new"
      ? "What’s new"
      : LATEST_PRODUCT_UPDATE.kind === "improvement"
        ? "Workspace update"
        : "Issue fixed";
  const summaryText =
    LATEST_PRODUCT_UPDATE.cardSummary ?? LATEST_PRODUCT_UPDATE.summary;

  function markAsSeen() {
    try {
      window.localStorage.setItem(
        PRODUCT_UPDATES_SEEN_STORAGE_KEY,
        LATEST_PRODUCT_UPDATE.id,
      );
    } catch {
      // The notice remains usable when storage is unavailable.
    }

    window.dispatchEvent(new Event(PRODUCT_UPDATES_CHANGE_EVENT));
    setIsDismissedInSession(true);
  }

  return (
    <aside
      aria-labelledby="product-update-notice-title"
      data-product-update-card={LATEST_PRODUCT_UPDATE.id}
      className="fixed bottom-4 right-4 z-[var(--z-overlay)] w-[calc(100vw-2rem)] max-w-[316px] overflow-hidden rounded-[16px] border border-border/80 bg-card/95 text-foreground shadow-[0_24px_56px_-14px_rgba(0,0,0,0.58)] backdrop-blur-2xl motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-300 dark:border-white/[0.11] dark:bg-[#131417]/95 dark:ring-1 dark:ring-inset dark:ring-white/[0.04] sm:bottom-5 sm:right-5"
    >
      <div
        className="pointer-events-none absolute inset-x-8 top-0 hidden h-px bg-gradient-to-r from-transparent via-white/25 to-transparent dark:block"
        aria-hidden="true"
      />
      <div className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card-muted/80 px-2.5 py-0.5 text-[11px] font-medium tracking-[0.01em] text-muted dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-300">
            <span
              className={
                isFix
                  ? "size-1.5 rounded-full bg-success"
                  : "size-1.5 rounded-full bg-emerald-400"
              }
              aria-hidden="true"
            />
            {eyebrow}
          </span>
          <button
            type="button"
            onClick={markAsSeen}
            aria-label="Dismiss this product update"
            title="Dismiss"
            className="-mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-subtle transition-colors hover:bg-card-muted hover:text-foreground-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-card dark:hover:bg-white/[0.08]"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>

        <h2
          id="product-update-notice-title"
          className="mt-3 text-[15px] font-semibold leading-[1.3] tracking-[-0.02em] text-foreground-strong"
        >
          {LATEST_PRODUCT_UPDATE.title}
        </h2>

        <p className="mt-1.5 text-[13px] leading-[1.5] text-muted dark:text-zinc-400">
          {summaryText}
        </p>

        <div className="mt-4 flex items-center gap-2">
          <Link
            href={`/updates#${LATEST_PRODUCT_UPDATE.id}`}
            onClick={markAsSeen}
            className="group inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-foreground-strong px-3 text-[12.5px] font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            See what’s new
            <ArrowUpRight
              className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none"
              aria-hidden="true"
            />
          </Link>
          <button
            type="button"
            onClick={markAsSeen}
            className="inline-flex h-8 items-center rounded-[9px] px-2.5 text-[12.5px] font-medium text-muted-subtle transition-colors hover:bg-card-muted hover:text-foreground-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-card dark:hover:bg-white/[0.06]"
          >
            Dismiss
          </button>
        </div>
      </div>
    </aside>
  );
}

function getLastSeenUpdateId() {
  try {
    return window.localStorage.getItem(PRODUCT_UPDATES_SEEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getServerLastSeenUpdateId() {
  // Keep the card out of the server-rendered shell; the browser reveals it
  // only for eligible existing signed-in accounts that have not seen it yet.
  return LATEST_PRODUCT_UPDATE.id;
}

function subscribeToProductUpdatePreference(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(PRODUCT_UPDATES_CHANGE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(PRODUCT_UPDATES_CHANGE_EVENT, onStoreChange);
  };
}
