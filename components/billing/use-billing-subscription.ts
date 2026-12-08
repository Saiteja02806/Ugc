"use client";

import { useQuery } from "@tanstack/react-query";

import { syncFreeVideoPassUiCookie } from "@/components/explore/explore-free-video-pass-badge";
import { useAuth } from "@/contexts/auth-context";
import { shouldPollForSubscriptionActivation } from "@/lib/billing/activation-state";
import { freeVideoPassShowsRemainingGeneration } from "@/lib/billing/free-video-pass-badge";
import {
  writeSubscriptionSnapshot,
} from "@/lib/billing/subscription-snapshot";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { withReadDeadline } from "@/lib/http/read-deadline";

export type BillingSubscription = {
  accessSource: "complimentary" | "dodo" | "free";
  billingInterval: "monthly" | "yearly" | null;
  cancelAtPeriodEnd: boolean;
  connectedInstagramAccounts: number;
  creditsRemaining: number;
  creditsReserved: number;
  creditsUsed: number;
  currentPeriodEnd: string | null;
  currentPeriodStart: string | null;
  dailyContentPieces: number | "Limited";
  displayName: "Free" | "Starter" | "Growth" | "Startup";
  freeGenerationCredits?: { granted: number; remaining: number; reserved: number; used: number };
  freeVideoPass?: {
    allowedFormats: readonly ("hook" | "wall_text" | "slideshow")[];
    available: boolean;
    claimedAt: string | null;
    code: string;
    reservedFormat: "hook" | "wall_text" | "slideshow" | null;
    status: "available" | "reserved" | "used";
    usedAt: string | null;
  } | null;
  instagramAccounts: number;
  imageGenerationCreditCost: number;
  isActive: boolean;
  isDodoManaged: boolean;
  planKey: "free" | "starter" | "growth" | "startup";
  sharedMonthlyCredits: number;
  status:
    | "active"
    | "cancelled"
    | "expired"
    | "failed"
    | "free"
    | "on_hold"
    | "paused"
    | "pending";
  trial: {
    contentDaysLimit: number;
    contentDaysRemaining: number;
    contentDaysUsed: number;
    dailyContentPieces: number;
    daysRemaining: number;
    expiresAt: string | null;
    instagramSchedulesLimit: number | null;
    instagramSchedulesRemaining: number | null;
    instagramSchedulesUsed: number;
    startedAt: string | null;
    status: "active" | "expired" | "unavailable";
  };
  updatedAt: string | null;
  userId: string;
  videoGenerationCreditsPerSecond: number;
};

export function getBillingSubscriptionQueryKey(userId: string) {
  return ["billing-subscription", userId] as const;
}

export function useBillingSubscription(options?: {
  activationPolling?: boolean;
  refreshOnFocus?: boolean;
  freshOnMount?: boolean;
}) {
  const { loading, user } = useAuth();

  return useQuery({
    enabled: !loading && Boolean(user),
    gcTime: 60 * 60 * 1_000,
    queryFn: ({ signal }) => fetchBillingSubscription(user?.uid ?? "signed-out", signal),
    queryKey: getBillingSubscriptionQueryKey(user?.uid ?? "signed-out"),
    refetchInterval: (query) =>
      options?.activationPolling &&
      shouldPollForSubscriptionActivation(query.state.data?.status)
        ? 2_000
        : false,
    refetchOnMount: options?.freshOnMount ? "always" : true,
    refetchOnWindowFocus: options?.refreshOnFocus ? "always" : false,
    retry: 1,
    staleTime: options?.activationPolling || options?.freshOnMount ? 0 : 30 * 60 * 1_000,
  });
}

async function fetchBillingSubscription(ownerId: string, signal?: AbortSignal): Promise<BillingSubscription> {
  return withReadDeadline(async bounded => {
    const requestSubscription = async (forceRefresh: boolean) => {
      const token = await getCurrentUserIdToken(ownerId, forceRefresh);
      bounded.throwIfAborted();

      if (!token) {
        throw new Error("Sign in to view billing details.");
      }

      return fetch("/api/billing/subscription", {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
        signal: bounded,
      });
    };

    let response = await requestSubscription(false);
    if (response.status === 401) {
      response = await requestSubscription(true);
    }
    const data = (await response.json().catch(() => null)) as
      | { error?: string; subscription?: BillingSubscription }
      | null;

    if (!response.ok || !data?.subscription) {
      throw new Error(data?.error || "Could not load billing details.");
    }
    const subscription = data.subscription;

    if (typeof document !== "undefined") {
      syncFreeVideoPassUiCookie(
        freeVideoPassShowsRemainingGeneration(
          subscription.freeVideoPass,
          subscription.isActive,
        ),
      );
      // The pricing page hydrates the last known plan action from this
      // snapshot immediately; the next fetch always refreshes it again.
      writeSubscriptionSnapshot(subscription.userId, {
        accessSource: subscription.accessSource,
        billingInterval: subscription.billingInterval,
        isActive: subscription.isActive,
        isDodoManaged: subscription.isDodoManaged,
        planKey: subscription.planKey,
        status: subscription.status,
        trial: { status: subscription.trial?.status ?? "unavailable" },
      });
    }

    return subscription;
  }, signal);
}
