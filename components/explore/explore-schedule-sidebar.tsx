"use client";

import { CalendarClock, X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import scrollbars from "@/components/ui/quiet-scrollbar.module.css";
import { cn } from "@/lib/utils";
import styles from "./explore-schedule-sidebar.module.css";

/**
 * Reusable right-hand slide-over Schedule Sidebar for Explore workflows.
 * Keeps its children permanently mounted in the DOM so schedule drafts,
 * connected-account selections, idempotency receipts, and footer portals
 * stay alive when opening or closing the sidebar.
 */
export function ExploreScheduleSidebar({
  open,
  onOpenChange,
  title = "Schedule & publish",
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Do not close the sidebar if an inner modal dialog (e.g. Saved captions) is open on top.
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  return (
    <>
      <div
        aria-hidden="true"
        data-schedule-sidebar-backdrop
        data-open={open ? "true" : "false"}
        className={styles.backdrop}
        onClick={() => onOpenChange(false)}
      />
      <aside
        role="dialog"
        aria-modal="false"
        aria-label={title}
        data-schedule-sidebar
        data-open={open ? "true" : "false"}
        className={styles.sidebar}
      >
        <div className={styles.header}>
          <div className={styles.headerTitleGroup}>
            <CalendarClock className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <h2 className={styles.headerTitle}>{title}</h2>
          </div>
          <button
            type="button"
            data-close-schedule-sidebar
            aria-label="Close Schedule sidebar"
            onClick={() => onOpenChange(false)}
            className={styles.closeBtn}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className={cn(scrollbars.surface, styles.scrollBody)}>
          {children}
        </div>
      </aside>
    </>
  );
}
