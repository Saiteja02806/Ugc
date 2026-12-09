"use client";

import Link from "next/link";
import { ArrowLeft, CalendarClock, Check, Flame, FolderOpen, Maximize2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { WorkflowNavigationButton } from "@/components/layout/workflow-navigation";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import scrollbars from "@/components/ui/quiet-scrollbar.module.css";
import { cn } from "@/lib/utils";
import styles from "./explore-studio-shell.module.css";

export type ExploreStudioFormatId =
  | "talking_head"
  | "cutout"
  | "hook"
  | "wall_text"
  | "slideshow"
  | "build_character";

export type ExploreStudioStepMeta = {
  id: string;
  number: number;
  label: string;
  done?: boolean;
};

/**
 * Clean border-light phase pane (permanently mounted in the DOM so portals,
 * drafts, uploads, and polling never reset when switching phases).
 */
export function WorkflowStepCard({
  id,
  stepNumber,
  title,
  subtitle: _subtitle,
  summary: _summary,
  done = false,
  open,
  active = false,
  onOpenChange: _onOpenChange,
  headerActions: _headerActions,
  footer,
  children,
  className,
  "data-step-card": dataStepCard,
}: {
  id: string;
  stepNumber: number;
  title: string;
  subtitle?: string;
  summary?: string;
  done?: boolean;
  open: boolean;
  active?: boolean;
  onOpenChange: (open: boolean) => void;
  headerActions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  "data-step-card"?: string;
}) {
  void _subtitle;
  void _summary;
  void _onOpenChange;
  void _headerActions;
  return (
    <section
      id={id}
      aria-label={`Step ${stepNumber}: ${title}`}
      data-step-card={dataStepCard ?? id}
      data-open={open ? "true" : "false"}
      data-done={done ? "true" : "false"}
      data-active={active ? "true" : "false"}
      className={cn(styles.phasePane, className)}
    >
      <div id={`${id}-body`} className={styles.phaseBody}>
        {children}
        {footer ? <div className={styles.phaseFooter}>{footer}</div> : null}
      </div>
    </section>
  );
}

export function ExploreStudioShell({
  activeFormat,
  pageTitle,
  backHref = "/explore",
  backLabel = "Back to Explore",
  onBackClick,
  topBarActions,
  steps,
  activeStepId,
  onJumpToStep,
  onPrefetchStep,
  stage,
  compactStage,
  stageControls,
  library,
  libraryLabel = "Library & Inspiration",
  defaultRailOpen = false,
  railOpen: controlledRailOpen,
  onRailOpenChange,
  activeDrawerSection,
  onOpenViralDrawer,
  onOpenLibraryDrawer,
  hasViralDrawer = true,
  hasLibraryDrawer = true,
  scheduleSidebarOpen = false,
  onToggleScheduleSidebar,
  onPrefetchScheduleSidebar,
  fullFocus = false,
  dockAllSteps = false,
  mobilePane: _unusedMobilePane,
  onMobilePaneChange: _unusedOnMobilePaneChange,
  children,
  className,
  "data-workspace-root": dataWorkspaceRoot,
}: {
  activeFormat: ExploreStudioFormatId;
  pageTitle: string;
  backHref?: string;
  backLabel?: string;
  onBackClick?: () => void;
  topBarActions?: ReactNode;
  steps?: readonly ExploreStudioStepMeta[];
  activeStepId?: string;
  onJumpToStep?: (stepId: string) => void;
  onPrefetchStep?: (stepId: string) => void;
  /** Full 9:16 Stage preview (shown inside Expand modal in 2-column mode, or standalone when not docked). */
  stage?: ReactNode;
  /** Compact docked preview strip placed at the top of the left Obsidian Composer card in Option A 2-column mode. */
  compactStage?: ReactNode;
  /** Tactile 1-row controls directly beneath/inside the stage (position pills, scene toggle, slide filmstrip). */
  stageControls?: ReactNode;
  library?: ReactNode;
  libraryLabel?: string;
  defaultRailOpen?: boolean;
  railOpen?: boolean;
  onRailOpenChange?: (open: boolean) => void;
  activeDrawerSection?: "viral" | "library" | null;
  onOpenViralDrawer?: () => void;
  onOpenLibraryDrawer?: () => void;
  hasViralDrawer?: boolean;
  /** Guests have no personal library: their drawer holds only the viral references. */
  hasLibraryDrawer?: boolean;
  scheduleSidebarOpen?: boolean;
  onToggleScheduleSidebar?: () => void;
  onPrefetchScheduleSidebar?: () => void;
  fullFocus?: boolean;
  /** Keep the desktop Compose + right-panel layout on every step (Step 2 is a right-panel tab). */
  dockAllSteps?: boolean;
  mobilePane?: "workflow" | "library";
  onMobilePaneChange?: (pane: "workflow" | "library") => void;
  children: ReactNode;
  className?: string;
  "data-workspace-root"?: string;
}) {
  void _unusedMobilePane;
  void _unusedOnMobilePaneChange;
  const [uncontrolledRailOpen, setUncontrolledRailOpen] = useState(defaultRailOpen);
  const [expandedStageOpen, setExpandedStageOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const railOpen = controlledRailOpen ?? uncontrolledRailOpen;
  const setRailOpen = useCallback(
    (next: boolean) => {
      if (controlledRailOpen === undefined) setUncontrolledRailOpen(next);
      onRailOpenChange?.(next);
    },
    [controlledRailOpen, onRailOpenChange],
  );

  useEffect(() => {
    if (!railOpen || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRailOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [railOpen, setRailOpen]);

  const handleJump = useCallback(
    (stepId: string) => {
      onJumpToStep?.(stepId);
      if (scrollRef.current) {
        scrollRef.current.scrollTo?.({ top: 0, behavior: "smooth" });
      }
    },
    [onJumpToStep],
  );

  const hasLibrary = Boolean(library);
  const desktopDocked =
    hasLibrary &&
    !fullFocus &&
    (dockAllSteps || !activeStepId || activeStepId === "step-create" || activeStepId === "create");
  const hasCompactStage = Boolean(compactStage) && !fullFocus;
  const hasStage = Boolean(stage) && !fullFocus;

  const phaseSwitcher =
    steps && steps.length > 0 && !fullFocus ? (
      <nav aria-label="Workflow steps" className={styles.phaseSwitcher}>
        {steps.map((step) => {
          const isActive = activeStepId === step.id;
          return (
            <button
              key={step.id}
              type="button"
              data-step-jump={step.id}
              data-active={isActive ? "true" : "false"}
              data-done={step.done ? "true" : "false"}
              aria-current={isActive ? "step" : undefined}
              onPointerEnter={() => onPrefetchStep?.(step.id)}
              onFocus={() => onPrefetchStep?.(step.id)}
              onClick={() => handleJump(step.id)}
              className={styles.phasePill}
            >
              {step.done ? (
                <span className={styles.phasePillCheck} aria-hidden="true">
                  <Check className="size-2.5" strokeWidth={3} />
                </span>
              ) : null}
              <span>
                {step.number}. {step.label}
              </span>
            </button>
          );
        })}
      </nav>
    ) : null;

  return (
    <div
      data-studio-shell={activeFormat}
      data-rail-open={railOpen ? "true" : "false"}
      data-desktop-docked={desktopDocked ? "true" : "false"}
      data-full-focus={fullFocus ? "true" : "false"}
      data-dock-all-steps={dockAllSteps ? "true" : undefined}
      data-has-stage={hasStage ? "true" : "false"}
      data-workspace-root={dataWorkspaceRoot}
      className={cn(styles.shell, className)}
    >
      <header className={styles.topBar}>
        <div className={styles.topBarLeft}>
          <WorkflowNavigationButton />
          {onBackClick ? (
            <button
              type="button"
              onClick={onBackClick}
              aria-label={backLabel}
              title={backLabel}
              className={styles.backLink}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <Link
              href={backHref}
              prefetch
              aria-label={backLabel}
              title={backLabel}
              className={styles.backLink}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
            </Link>
          )}
          <Link href={backHref} prefetch className={cn(styles.breadcrumbRoot, "hidden sm:inline")}>
            Explore
          </Link>
          <span aria-hidden="true" className={cn(styles.breadcrumbSep, "hidden sm:inline")}>
            /
          </span>
          <h1 className={styles.pageTitle}>{pageTitle}</h1>
        </div>

        <div className={styles.topBarCenter}>{phaseSwitcher}</div>

        <div className={styles.topBarRight}>
          {hasLibrary && !fullFocus ? (
            <>
              {hasViralDrawer ? (
                <button
                  type="button"
                  data-open-viral-drawer
                  aria-expanded={railOpen && activeDrawerSection === "viral"}
                  onClick={() => {
                    if (railOpen && activeDrawerSection === "viral") {
                      setRailOpen(false);
                      return;
                    }
                    onOpenViralDrawer?.();
                    setRailOpen(true);
                  }}
                  className={styles.drawerTrigger}
                >
                  <Flame className="size-3.5 text-muted" aria-hidden="true" />
                  <span>
                    Viral<span className="hidden xl:inline"> library</span>
                  </span>
                </button>
              ) : null}
              {hasLibraryDrawer ? <button
                type="button"
                data-open-library-drawer
                aria-expanded={
                  railOpen && (activeDrawerSection === undefined || activeDrawerSection === "library")
                }
                onClick={() => {
                  if (railOpen && activeDrawerSection !== "viral") {
                    setRailOpen(false);
                    return;
                  }
                  onOpenLibraryDrawer?.();
                  setRailOpen(true);
                }}
                className={styles.drawerTrigger}
              >
                <FolderOpen className="size-3.5 text-muted" aria-hidden="true" />
                <span>Library</span>
              </button> : null}
            </>
          ) : null}
          {onToggleScheduleSidebar && !fullFocus ? (
            <button
              type="button"
              data-open-schedule-sidebar
              aria-expanded={scheduleSidebarOpen}
              onPointerEnter={() => onPrefetchScheduleSidebar?.()}
              onFocus={() => onPrefetchScheduleSidebar?.()}
              onClick={onToggleScheduleSidebar}
              className={styles.scheduleTrigger}
            >
              <CalendarClock className="size-3.5" aria-hidden="true" />
              <span>Schedule</span>
            </button>
          ) : null}
          {topBarActions ? <div className={styles.topBarActions}>{topBarActions}</div> : null}
        </div>
      </header>

      {phaseSwitcher ? <div className={styles.mobilePhaseBar}>{phaseSwitcher}</div> : null}

      <div className={styles.body}>
        <main className={styles.workflowPane} data-studio-workflow-pane>
          <div ref={scrollRef} className={cn(scrollbars.surface, styles.workflowScroll)}>
            <div className={styles.composerCard} data-studio-composer-card>
              <div className={styles.studioGrid} data-has-stage={hasStage && !hasCompactStage ? "true" : "false"}>
                {hasCompactStage ? (
                  <section aria-label="Live video preview" data-studio-docked-preview className={styles.dockedStageBar}>
                    <div className={styles.dockedStageMain}>
                      {compactStage}
                      {stageControls ? <div className={styles.dockedStageControls}>{stageControls}</div> : null}
                    </div>
                    {hasStage ? (
                      <button
                        type="button"
                        data-studio-expand-preview
                        onClick={() => setExpandedStageOpen(true)}
                        className={styles.expandPreviewBtn}
                        aria-label="Expand live preview"
                      >
                        <Maximize2 className="size-3.5" aria-hidden="true" />
                        <span>Expand</span>
                      </button>
                    ) : null}
                  </section>
                ) : hasStage ? (
                  <section aria-label="Live video preview" data-studio-stage className={styles.stageColumn}>
                    {stage}
                    {stageControls ? <div className={styles.stageControls}>{stageControls}</div> : null}
                  </section>
                ) : null}
                <div className={styles.ingredientsColumn} data-studio-ingredients>
                  {children}
                </div>
              </div>
            </div>
          </div>
        </main>

        {hasLibrary ? (
          <>
            <div
              aria-hidden="true"
              className={styles.drawerBackdrop}
              onClick={() => setRailOpen(false)}
            />
            <aside
              role={desktopDocked ? "region" : "dialog"}
              aria-modal={desktopDocked ? undefined : "false"}
              aria-label={libraryLabel}
              data-studio-library-pane
              className={styles.libraryPane}
            >
              <div className={styles.drawerHeaderBar}>
                <span className="text-sm font-semibold text-foreground-strong">{libraryLabel}</span>
                <button
                  type="button"
                  aria-label={`Close ${libraryLabel}`}
                  onClick={() => setRailOpen(false)}
                  className={styles.drawerTopClose}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex min-h-0 flex-1 flex-col">{library}</div>
            </aside>
          </>
        ) : null}
      </div>

      {hasStage && hasCompactStage ? (
        <Dialog open={expandedStageOpen} onOpenChange={setExpandedStageOpen}>
          <DialogContent className="w-[min(94vw,380px)] border-border/80 bg-card p-5">
            <DialogTitle className="text-sm font-semibold text-foreground-strong">
              Live preview · {pageTitle}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Expanded 9:16 live preview for {pageTitle}.
            </DialogDescription>
            <div className="mt-2 flex flex-col items-center gap-3">
              {stage}
              {stageControls ? <div className={styles.stageControls}>{stageControls}</div> : null}
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
