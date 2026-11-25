"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { AuthMethodPicker } from "@/components/auth/auth-method-picker";
import { ProductLogoMark, ProductWordmark } from "@/components/brand/product-logo";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/auth-context";
import { resolvePostSignInPath } from "@/lib/business-profiles/profile-gate-query";
import { getPostSignInDestination } from "@/lib/billing/purchase-intent";
import { getEmailVerificationPath } from "@/lib/auth/email-policy";
import { formatPricingAmount, getPlanPricing, parseBillingInterval, pricingPlans } from "@/lib/pricing/plans";

export default function SignInPage() {
  const [hasStartedEmailAuth, setHasStartedEmailAuth] = useState(false);
  return (
    <main className="sign-in-screen instagram-theme min-h-screen bg-background px-5 text-foreground sm:px-8">
      <Suspense fallback={null}>
        <SignInPostAuthRedirect skipRedirect={hasStartedEmailAuth} />
      </Suspense>
      <header className="mx-auto flex h-20 max-w-6xl items-center justify-between">
        <Link
          href="/"
          className="flex items-center gap-3 rounded-lg font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <ProductLogoMark className="size-8" sizes="32px" />
          <ProductWordmark className="text-[18px] text-foreground-strong" />
        </Link>

        <Link
          href="/"
          className="rounded-lg text-sm font-bold text-muted transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          Back to home
        </Link>
      </header>

      <section className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-6xl items-center justify-center pb-12">
        <div className="w-full max-w-[420px] rounded-3xl border border-border bg-card/95 p-7 shadow-floating backdrop-blur sm:p-8">
          <div className="mb-8 text-center">
            <Suspense fallback={<DefaultSignInContext />}>
              <SelectedPlanContext />
            </Suspense>
            <h1 className="text-balance text-3xl font-bold tracking-normal text-foreground">
              Welcome to Vidmake
            </h1>
            <p className="mt-3 text-pretty text-sm leading-6 text-muted">
              Choose how you&apos;d like to continue to your content workspace.
            </p>
          </div>

          <Suspense fallback={<p className="text-center text-sm text-muted">Loading sign-in options…</p>}>
            <PurchaseAwareAuthMethods onAuthFlowStart={() => setHasStartedEmailAuth(true)} />
          </Suspense>

          <p className="mt-6 text-center text-xs leading-5 text-muted-subtle">
            By continuing, you agree to the{" "}
            <Link className="font-bold text-foreground-strong" href="/terms">
              Terms
            </Link>{" "}
            and{" "}
            <Link className="font-bold text-foreground-strong" href="/privacy">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </section>
    </main>
  );
}

function SignInPostAuthRedirect({ skipRedirect }: { skipRedirect: boolean }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (skipRedirect || loading || !user) {
      return;
    }
    if (!user.emailVerified) {
      router.replace(
        getEmailVerificationPath({
          plan: searchParams.get("plan") ?? undefined,
          billing: searchParams.get("billing") ?? undefined,
        }),
      );
      return;
    }
    let cancelled = false;
    const destination = getPostSignInDestination(searchParams);
    void resolvePostSignInPath(queryClient, user.uid, destination).then((nextPath) => {
      if (!cancelled) {
        router.replace(nextPath);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loading, queryClient, router, searchParams, skipRedirect, user]);

  return null;
}

function PurchaseAwareAuthMethods({ onAuthFlowStart }: { onAuthFlowStart: () => void }) {
  const searchParams = useSearchParams();

  return (
    <AuthMethodPicker
      successPath={getPostSignInDestination(searchParams)}
      intent={{ plan: searchParams.get("plan") ?? undefined, billing: searchParams.get("billing") ?? undefined }}
      onAuthFlowStart={onAuthFlowStart}
    />
  );
}

function SelectedPlanContext() {
  const searchParams = useSearchParams();
  const selectedPlan = searchParams.get("plan");
  const plan = pricingPlans.find((candidate) => candidate.slug === selectedPlan);
  const interval = parseBillingInterval(searchParams.get("billing"));
  const pricing = plan ? getPlanPricing(plan, interval) : null;
  const planLabel = plan && pricing
    ? plan.slug === "free"
      ? `${plan.name} (${pricing.billingSummary} · No card required)`
      : `${plan.name} (${formatPricingAmount(pricing.billedAmount)}/${interval === "yearly" ? "year" : "month"})`
    : null;

  return planLabel ? (
    <div className="mb-3">
      <Badge
        variant="secondary"
        className="px-3 py-1 font-bold text-foreground-strong"
      >
        Selected: {planLabel}
      </Badge>
    </div>
  ) : (
    <DefaultSignInContext />
  );
}

function DefaultSignInContext() {
  return (
    <p className="mb-3 text-sm font-bold text-foreground-strong">
      Your content workspace
    </p>
  );
}
