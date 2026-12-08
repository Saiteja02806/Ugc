"use client";

import Link from "next/link";
import { useBillingSubscription } from "@/components/billing/use-billing-subscription";
import { isPaidBillingPlan } from "@/lib/billing/policy";
import styles from "./reference-feed-upgrade.module.css";

/** Browsing uses the authoritative billing query, never generation grants or cached pricing hints. */
export function useFullVideoReferenceFeed() {
  const subscription = useBillingSubscription({ refreshOnFocus: true, freshOnMount: true });
  // Revalidate cached access on entry. Once verified here, child source-button
  // refetches must not collapse/remount the paid feed and trigger another fetch.
  const checking =
    (subscription.isPending && subscription.fetchStatus !== "idle") ||
    (subscription.isFetching && subscription.isFetchedAfterMount !== true);
  return {
    unlimited: subscription.isSuccess && !checking && !subscription.isError && subscription.data.isActive && isPaidBillingPlan(subscription.data.planKey),
    loading: checking,
    failed: subscription.isError,
    retry: () => { void subscription.refetch(); },
  };
}

export function ReferenceFeedUpgrade({
  loading,
  failed,
  retry,
  variant = "inline",
  message = "Explore the full reference collection",
  description,
  actionLabel = "Upgrade",
}: {
  loading?: boolean;
  failed?: boolean;
  retry?: () => void;
  variant?: "inline" | "panel";
  message?: string;
  description?: string;
  actionLabel?: string;
}) {
  if (variant === "panel") {
    return (
      <section className={styles.panelGate} data-reference-feed-upgrade data-cutout-locked-gallery aria-label="Locked references">
        <div className={styles.panelCard}>
          <span className={styles.panelLockIcon} aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </span>
          {loading ? (
            <p role="status" className={styles.panelSubtitle}>Checking your reference access…</p>
          ) : failed ? (
            <>
              <p role="alert" className={styles.panelTitle}>Could not check your reference access.</p>
              <button type="button" className={styles.action} onClick={retry}>Retry access</button>
            </>
          ) : (
            <>
              <p className={styles.panelTitle}>{message}</p>
              {description ? <p className={styles.panelSubtitle}>{description}</p> : null}
              <Link href="/pricing" className={styles.action}>{actionLabel}</Link>
            </>
          )}
        </div>
      </section>
    );
  }
  return <section className={styles.gate} data-reference-feed-upgrade aria-label="More references">
    <div className={styles.fade} aria-hidden="true"><span /><span /><span /></div>
    {loading ? <p role="status">Checking your reference access…</p> : failed ? <><p role="alert">Could not check your reference access.</p><button type="button" className={styles.action} onClick={retry}>Retry access</button></> : <>
      <p>{message}</p>
      <Link href="/pricing" className={styles.action}>{actionLabel}</Link>
    </>}
  </section>;
}
