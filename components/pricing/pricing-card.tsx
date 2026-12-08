import {
  ArrowRight,
  Check,
} from "lucide-react";
import { Spinner } from "@/components/ui/spinner";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { PricingSubscription } from "@/lib/pricing/plan-action";
import { CreditIcon } from "@/components/icons/credit-icon";
import { PricingModelSelect } from "@/components/pricing/pricing-model-select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/contexts/auth-context";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { withReadDeadline } from "@/lib/http/read-deadline";
import { resolvePricingPlanAction } from "@/lib/pricing/plan-action";
import {
  DEFAULT_PRICING_VIDEO_MODEL,
  formatPlanAllowance,
  formatPricingAmount,
  getPlanPricing,
  getPlanVideoAllowance,
  TALKING_HEAD_ON_CAMERA_SECONDS,
  type PricingVideoModel,
  type BillingInterval,
  type PlanAllowanceView,
  type PricingPlan,
} from "@/lib/pricing/plans";
import { cn } from "@/lib/utils";

type PricingCardProps = {
  allowanceView: PlanAllowanceView;
  billingInterval: BillingInterval;
  isEmailUnverified?: boolean;
  isSubscriptionError?: boolean;
  isSubscriptionLoading: boolean;
  plan: PricingPlan;
  subscription: PricingSubscription | null;
};

export function PricingCard({
  allowanceView = "hooks",
  billingInterval,
  isEmailUnverified = false,
  isSubscriptionError = false,
  isSubscriptionLoading,
  plan,
  subscription,
}: PricingCardProps) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [actionState, setActionState] = useState<{
    ownerId: string | undefined;
    working: boolean;
    error: string | null;
  }>({ ownerId: undefined, working: false, error: null });
  const isWorking = actionState.ownerId === user?.uid && actionState.working;
  const actionError = actionState.ownerId === user?.uid ? actionState.error : null;
  const actionInFlight = useRef(false);
  const actionController = useRef<AbortController | null>(null);
  useEffect(() => {
    function handlePageShow(event: PageTransitionEvent) {
      if (!event.persisted) {
        return;
      }
      actionController.current?.abort();
      actionController.current = null;
      actionInFlight.current = false;
      setActionState({ ownerId: user?.uid, working: false, error: null });
    }
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      actionController.current?.abort();
      actionController.current = null;
      actionInFlight.current = false;
    };
  }, [user?.uid]);
  const pricing = getPlanPricing(plan, billingInterval);
  const [allowanceModel, setAllowanceModel] = useState<PricingVideoModel>(
    DEFAULT_PRICING_VIDEO_MODEL,
  );
  const videoAllowance = getPlanVideoAllowance(plan.sharedMonthlyCredits, allowanceModel);
  const displayedFeatures = plan.sharedMonthlyCredits > 0 ? [
    videoAllowance.isTalkingHeadModel
      ? `Up to ${videoAllowance.hookVideos} Talking Head / Cutout videos (${videoAllowance.hookSeconds}s on-camera; demo free)`
      : `Up to ${videoAllowance.hookVideos} ${videoAllowance.hookSeconds}-second hook videos each month`,
    videoAllowance.isTalkingHeadModel
      ? `Or up to ${videoAllowance.fullVideos} longer Talking Head videos (${videoAllowance.fullSeconds}s on-camera)`
      : allowanceModel === DEFAULT_PRICING_VIDEO_MODEL
        ? `Or up to ${videoAllowance.talkingHeadVideos} Talking Head / Cutout videos (${TALKING_HEAD_ON_CAMERA_SECONDS}s on-camera; demo free)`
        : `Or up to ${videoAllowance.fullVideos} six-second videos each month`,
    ...plan.features.slice(2),
  ] : plan.features;
  const isFree = plan.slug === "free";
  const isGrowth = plan.highlighted;
  const ctaHref = `/sign-in?plan=${plan.slug}&billing=${billingInterval}`;
  const action = resolvePricingPlanAction({
    authLoading: loading,
    billingInterval,
    isEmailUnverified,
    isSubscriptionError,
    isSubscriptionLoading,
    plan,
    signedIn: Boolean(user),
    subscription,
  });
  const ctaText = action.label;
  const isDisabled = isWorking || action.disabled;

  async function handleAction() {
    if (isDisabled || actionInFlight.current) {
      return;
    }

    if (action.destination === "sign-in") {
      router.push(ctaHref);
      return;
    }

    if (action.destination === "verify-email") {
      router.push("/verify-email");
      return;
    }

    if (action.destination === "workspace") {
      router.push("/explore");
      return;
    }

    actionInFlight.current = true;
    const controller = new AbortController();
    actionController.current = controller;
    setActionState({ ownerId: user?.uid, working: true, error: null });

    try {
      const endpoint = action.destination === "portal"
        ? "/api/billing/portal"
        : "/api/billing/checkout";
      const submitBilling = async (forceRefresh: boolean) => {
        const token = await withReadDeadline(
          () => getCurrentUserIdToken(user?.uid, forceRefresh),
          controller.signal,
        );

        if (!token) {
          throw new Error("Sign in again before continuing to billing.");
        }

        // Bound headers AND body parsing. Never automatically replay a billing POST
        // except on a rejected 401 token where the server never called Dodo.
        return withReadDeadline(async (signal) => {
          const response = await fetch(endpoint, {
            signal,
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: action.destination === "portal"
              ? undefined
              : JSON.stringify({ billingInterval, planSlug: plan.slug }),
          });
          const data = (await response.json().catch(() => null)) as
            | { checkoutUrl?: string; error?: string; portalUrl?: string }
            | null;
          return { response, data };
        }, controller.signal, 30_000);
      };

      let { response, data } = await submitBilling(false);
      if (response.status === 401 && !controller.signal.aborted) {
        ({ response, data } = await submitBilling(true));
      }
      const destination = data?.portalUrl ?? data?.checkoutUrl;

      if (!response.ok || !destination) {
        throw new Error(data?.error || "Could not open secure billing.");
      }

      if (!controller.signal.aborted) window.location.assign(destination);
    } catch (error) {
      if (controller.signal.aborted || actionController.current !== controller) return;
      actionInFlight.current = false;
      actionController.current = null;
      setActionState({ ownerId: user?.uid, working: false, error: error instanceof Error
          ? error.message
          : "Could not open secure billing. Try again." });
    }
  }

  return (
    <article
      className={cn(
        "relative flex h-full flex-col rounded-2xl border bg-card p-6 shadow-sm transition-all duration-200",
        isGrowth
          ? "border-primary shadow-md md:-translate-y-2"
          : "border-border hover:border-border-strong hover:shadow-md",
      )}
    >
      {/* Plan capacity badge */}
      {plan.badgeLabel ? (
        <div className="absolute -top-3 right-6 z-10">
          <span className="inline-flex items-center rounded-full bg-primary px-3 py-0.5 text-[11px] font-semibold text-primary-foreground shadow-xs">
            {plan.badgeLabel}
          </span>
        </div>
      ) : null}

      {/* 1. Header: Plan Name & Audience */}
      <div>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold tracking-tight text-foreground-strong">
            {plan.name}
          </h2>
          {action.badgeLabel ? (
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-medium",
                action.badgeTone === "attention"
                  ? "border-warning/40 bg-warning/10 text-warning"
                  : action.badgeTone === "neutral"
                    ? "border-border bg-card-muted text-muted"
                    : "border-success/40 bg-success/10 text-success",
              )}
            >
              {action.badgeLabel}
            </Badge>
          ) : null}
        </div>
        <p className="mt-1 text-xs font-normal text-muted">{plan.bestFor}</p>
      </div>

      {/* 2. Price Header */}
      <div className="mt-4">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-4xl font-bold tracking-tight text-foreground-strong">
            {formatPricingAmount(Math.round(pricing.monthlyEquivalent))}
          </span>
          <span className="text-xs font-medium uppercase tracking-wider text-muted">
            {isFree ? "" : "/ month"}
          </span>
        </div>
        <p className="mt-1 min-h-4 text-xs font-normal text-muted">
          {isFree
            ? `${pricing.billingSummary} · No card required`
            : pricing.savings > 0
              ? `${pricing.billingSummary} (Save ${formatPricingAmount(pricing.savings)}/yr)`
              : pricing.billingSummary}
        </p>
      </div>

      {/* 3. CTA Button (Positioned at top) */}
      <div className="mt-5">
        {action.destination !== "sign-in" ? (
          <button
            type="button"
            onClick={() => void handleAction()}
            disabled={isDisabled}
            aria-busy={isWorking || (action.disabled && !isSubscriptionError)}
            aria-label={`${ctaText} for ${plan.name} plan`}
            className={cn(
              "group flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default",
              isDisabled
                ? "border border-border bg-card-muted text-muted cursor-default"
                : action.destination === "workspace"
                  ? "bg-foreground text-background hover:bg-foreground/90"
                : isGrowth
                  ? "bg-primary text-primary-foreground hover:bg-primary-hover shadow-sm"
                  : "bg-foreground text-background hover:bg-foreground/90",
            )}
          >
            {isWorking || (action.disabled && !isSubscriptionError) ? (
              <Spinner
                data-icon="inline-start"
                className="size-4"
                aria-hidden="true"
              />
            ) : null}
            <span>
              {isWorking
                ? action.destination === "portal"
                  ? "Opening billing…"
                  : "Opening checkout…"
                : ctaText}
            </span>
            {!isDisabled ? (
              <ArrowRight
                data-icon="inline-end"
                className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            ) : null}
          </button>
        ) : (
          <Link
            href={ctaHref}
            aria-label={`${ctaText} for ${plan.name} plan`}
            className={cn(
              "group flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              isGrowth
                ? "bg-primary text-primary-foreground hover:bg-primary-hover shadow-sm"
                : "bg-foreground text-background hover:bg-foreground/90",
            )}
          >
            <span>{ctaText}</span>
            <ArrowRight
              data-icon="inline-end"
              className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        )}

        {actionError ? (
          <p className="mt-2 text-center text-xs font-medium text-destructive" role="alert">
            {actionError}
          </p>
        ) : null}
      </div>

      {/* 4. Deliverable Callout Pill */}
      {plan.sharedMonthlyCredits > 0 ? (
        <div className="mt-4 rounded-xl border border-border bg-card-muted/60 px-3 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            What you can make every month
          </p>
          <PricingModelSelect planName={plan.name} value={allowanceModel} onChange={setAllowanceModel} />
          <p className="mt-2 text-[11px] text-muted">
            {videoAllowance.isTalkingHeadModel
              ? "Video generation varies by model. Demo clips cost 0 video credits."
              : "Video generation varies by model."}
          </p>
          <p className="mt-2 text-sm font-semibold text-foreground-strong">
            {allowanceView === "hooks"
              ? videoAllowance.isTalkingHeadModel
                ? `${videoAllowance.hookVideos} talking-head or cutout videos, ${videoAllowance.hookSeconds}s on-camera`
                : `${videoAllowance.hookVideos} hook videos, ${videoAllowance.hookSeconds} seconds each`
              : allowanceView === "full"
                ? videoAllowance.isTalkingHeadModel
                  ? `${videoAllowance.fullVideos} talking-head videos, ${videoAllowance.fullSeconds}s on-camera`
                  : `${videoAllowance.talkingHeadVideos} Talking Head / Cutout videos (${TALKING_HEAD_ON_CAMERA_SECONDS}s on-camera)`
                : formatPlanAllowance(plan.sharedMonthlyCredits, "credits")}
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-xs text-muted">
            {videoAllowance.isTalkingHeadModel ? (
              <>
                <li>{videoAllowance.hookVideos} videos at {videoAllowance.hookSeconds}s on-camera (demo free)</li>
                <li>or {videoAllowance.fullVideos} videos at {videoAllowance.fullSeconds}s on-camera</li>
              </>
            ) : (
              <>
                <li>{videoAllowance.hookVideos} {videoAllowance.hookSeconds}-second hook videos</li>
                <li>or {videoAllowance.fullVideos} six-second videos</li>
                {allowanceModel === DEFAULT_PRICING_VIDEO_MODEL ? (
                  <li>or {videoAllowance.talkingHeadVideos} Talking Head / Cutout ({TALKING_HEAD_ON_CAMERA_SECONDS}s on-camera)</li>
                ) : null}
              </>
            )}
            <li className="flex items-center gap-1.5">
              <CreditIcon className="size-4" />
              <span>{formatPlanAllowance(plan.sharedMonthlyCredits, "credits")}</span>
            </li>
          </ul>
        </div>
      ) : plan.capacityLabel ? (
        <div className="mt-4">
          <div className="flex items-center gap-2 rounded-xl border border-border bg-card-muted/60 px-3 py-2 text-xs font-medium text-foreground-strong">
            <CreditIcon className="size-5" />
            <span>{plan.capacityLabel}</span>
          </div>
        </div>
      ) : null}

      <p className="mt-3 text-xs font-normal leading-relaxed text-muted">
        {plan.description}
      </p>

      <Separator className="my-4" />

      {/* 5. Features Checklist */}
      <div className="flex flex-1 flex-col">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          Included
        </p>
        <ul className="mt-3 flex flex-1 flex-col gap-2.5 text-xs">
          {displayedFeatures.map((feature) => (
            <li key={feature} className="flex items-start gap-2.5">
              <Check
                className="mt-0.5 size-3.5 shrink-0 text-success"
                aria-hidden="true"
              />
              <span className="font-normal text-foreground leading-snug">
                {feature}
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-4">
          <p className="text-center text-[11px] font-normal text-muted">
            {isFree
              ? "No payment method required."
              : "Secured checkout · Cancel anytime"}
          </p>
        </div>
      </div>
    </article>
  );
}
