"use client";

import { Headphones, ImageIcon, Sparkles, Video } from "lucide-react";

import { WorkspaceLink as Link } from "@/components/layout/workspace-navigation-feedback";
import { useBillingSubscription } from "@/components/billing/use-billing-subscription";
import { useAuth } from "@/contexts/auth-context";
import { isPaidBillingPlan } from "@/lib/billing/policy";

import { AICharacterCard } from "@/components/explore/ai-character-card";
import { ExploreFreeBundlesBadge } from "@/components/explore/explore-free-bundles-badge";
import { ExploreFreeVideoPassBadge } from "@/components/explore/explore-free-video-pass-badge";
import { ExploreWorkflowCard } from "@/components/explore/explore-workflow-card";
import { ExploreLinkIndicator } from "@/components/explore/explore-link-indicator";
import styles from "@/components/explore/explore-workspace.module.css";
import scrollbars from "@/components/ui/quiet-scrollbar.module.css";
import { EXPLORE_QUICK_STARTS, getQuickStartPreviewHref } from "@/lib/explore/launch-presets";
import { EXPLORE_WORKFLOWS } from "@/lib/explore/workflows";
import { cn } from "@/lib/utils";

const QUICK_START_ICONS = { studio: Sparkles, video: Video, image: ImageIcon, audio: Headphones };
/** Temporarily hide the 4 Quick start shortcut cards on /explore while keeping all destination tools intact. */
export const SHOW_EXPLORE_QUICK_STARTS = false;
export function ExploreWorkspace({ localPreview = false }: { localPreview?: boolean }) {
  const { user, loading: authLoading } = useAuth();
  const subscription = useBillingSubscription();
  const isActivePaidUser = Boolean(
    user &&
    subscription.data?.isActive &&
    isPaidBillingPlan(subscription.data.planKey),
  );
  const showUpgradeAction = (!authLoading && !user) || (Boolean(subscription.data) && !isActivePaidUser);

  return (
    <section className={cn(scrollbars.surface, scrollbars.page, "min-h-dvh bg-background px-4 py-7 text-foreground sm:px-6 lg:px-8 lg:py-8")}>
      <div className={styles.page}>
        <header className={styles.header}>
          <h1 className={`${styles.heading} text-3xl font-semibold tracking-[-0.04em] text-foreground-strong`}>Explore</h1>
          <div className={`${styles.headerActions} flex shrink-0 items-center gap-2`}>
            <ExploreFreeVideoPassBadge />
            <span className={styles.mcpComingSoon}>
              <span>MCP</span>
              <span className={styles.comingSoonLabel}>Coming soon</span>
            </span>
            {showUpgradeAction ? (
              <Link
                href="/pricing"
                className="inline-flex h-9 items-center rounded-[10px] bg-foreground-strong px-3.5 text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                Upgrade
              </Link>
            ) : null}
            {authLoading || user ? null : (
              <Link
                href="/sign-in"
                className="inline-flex h-9 items-center rounded-[10px] bg-foreground-strong px-3.5 text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                Sign up
              </Link>
            )}
            <ExploreFreeBundlesBadge />
          </div>
          <p className={`${styles.description} text-sm text-muted`}>Create viral AI UGC for your mobile app — hooks, talking cutouts, app-demo cutaways, and slideshows.</p>
        </header>
        <section aria-label="Workflows">
          <div className={styles.workflowGrid}>
            {EXPLORE_WORKFLOWS.map((workflow) => (
              <ExploreWorkflowCard key={workflow.id} workflow={workflow} localPreview={localPreview} />
            ))}
            <AICharacterCard localPreview={localPreview} />
          </div>
        </section>
        {SHOW_EXPLORE_QUICK_STARTS ? (
          <section aria-labelledby="explore-quick-start-title" className={styles.quickStarts}>
            <div className={styles.quickStartHeader}>
              <h2 id="explore-quick-start-title" className="text-base font-semibold tracking-tight text-foreground-strong">Quick start</h2>
              <p className="text-sm text-muted">Open a tool to create images, videos, or audio.</p>
            </div>
            <div className={styles.toolGrid}>
              {EXPLORE_QUICK_STARTS.map((shortcut) => {
                const Icon = QUICK_START_ICONS[shortcut.id];
                return (
                  <Link
                    key={shortcut.id}
                    href={localPreview ? getQuickStartPreviewHref(shortcut) : shortcut.destination}
                    data-explore-shortcut={shortcut.id}
                    aria-label={`${shortcut.title}: ${shortcut.description}. Opens ${shortcut.target}.`}
                    className={cn(styles.toolCard, "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-background")}
                  >
                    <Icon className="size-[18px] shrink-0 text-muted" strokeWidth={1.7} aria-hidden="true" />
                    <span className={styles.toolTitle}>{shortcut.title}</span>
                    <ExploreLinkIndicator label={shortcut.title} className={cn(styles.arrow, "size-3.5 shrink-0 text-muted")} />
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>
    </section>
  );
}
