"use client";

import {
  CalendarClock,
  ChevronDown,
  Compass,
  Film,
  HelpCircle,
  Sparkles,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { ProductLogoMark, ProductWordmark } from "@/components/brand/product-logo";
import {
  DEFAULT_IMAGE_GENERATION_CREDITS,
  DEFAULT_VIDEO_GENERATION_CREDITS_PER_SECOND,
  getVideoModelCreditsPerSecond,
} from "@/lib/billing/generation-credit-policy";
import { PricingCatalog } from "@/components/pricing/pricing-catalog";
import { PricingComparison } from "@/components/pricing/pricing-comparison";
import { buttonVariants } from "@/components/ui/button";
import styles from "./pricing-page.module.css";
import { useAuth } from "@/contexts/auth-context";
import {
  displayedPricingPlans,
  getPlanVideoAllowance,
  pricingWorkflows,
  TALKING_HEAD_ON_CAMERA_SECONDS,
  type BillingInterval,
} from "@/lib/pricing/plans";


const platformFeatures = pricingWorkflows.map((workflow, index) => ({
  ...workflow,
  icon: [Film, UserRound, Sparkles, CalendarClock][index],
}));

const allowanceText = displayedPricingPlans.map(plan => {
  const allowance = getPlanVideoAllowance(plan.sharedMonthlyCredits);
  return `${plan.name}: ${plan.sharedMonthlyCredits.toLocaleString("en-US")} credits per month (up to ${allowance.hookVideos} four-second Kling Motion Control hooks, ${allowance.talkingHeadVideos} Talking Head / Cutout videos at ${TALKING_HEAD_ON_CAMERA_SECONDS}s on-camera, or ${allowance.images.toLocaleString("en-US")} AI images)`;
}).join(". ");

const motionControlRate = getVideoModelCreditsPerSecond("kling_motion_control");
const avatar6Rate = getVideoModelCreditsPerSecond("heygen_avatar_6");

const faqs = [
  {
    question: "Do I need a paid plan to use Vidmake?",
    answer: "Yes. Vidmake is paid-only. Choose Starter, Growth, or Startup to unlock all Explore workflows, the full viral reference library with original TikTok and Instagram source links, AI Characters, AI Studio, and monthly AI credits. Creating an account does not include free content or free credits.",
  },
  {
    question: "What workflows are included on paid plans?",
    answer: "Every paid plan includes Talking Head + Demo, Cutout explainer, Hook video, Text on screen, Slideshows, AI Characters (including turnaround sheets), AI Studio image & video generation, the built-in editor, and 24-hour scheduling.",
  },
  {
    question: "How do Vidmake credits work?",
    answer: `AI credits are included with paid plans only. ${allowanceText}. These are alternative uses of the same shared credit balance, including on annual subscriptions. Kling Motion Control and Kling 3.0 use ${motionControlRate} credit per second; Avatar 6 (Talking Head & Cutout), Omni Flash, WAN 3.0, and Kling 4.0 use ${avatar6Rate} credits per second; Seedance 2.5 uses ${DEFAULT_VIDEO_GENERATION_CREDITS_PER_SECOND} credits per second; AI images, slideshow slides, and character portraits use ${DEFAULT_IMAGE_GENERATION_CREDITS} credit per image. Check the displayed credit cost before generating.`,
  },
  {
    question: "Do app demo clips spend video credits in Talking Head + Demo and Cutout?",
    answer: `No. In Talking Head + Demo and Cutout explainer with Avatar 6, you only pay ${avatar6Rate} credits per second for the on-camera speaking presenter. Your uploaded app demo clips, screenshots, and voiceover stitching over the demo do not consume extra video-generation seconds.`,
  },
  {
    question: "Which social platforms and scheduling options are supported?",
    answer: "Connect Instagram (up to 3 accounts on Starter, up to 5 on Growth and Startup), TikTok, and YouTube; verify your email before connecting TikTok or YouTube. Instagram requires a professional account. YouTube supports video uploads; TikTok supports eligible videos and photo posts. You can review, edit, export, or schedule posts with our 24-hour scheduler.",
  },
  {
    question: "How do annual billing and plan changes work?",
    answer: "Annual plans charge $299 for Starter, $490 for Growth, or $999 for Startup upfront. Credits still refresh monthly. Existing subscribers can open the secure Dodo billing portal to manage their plan, payment details and cancellation. Your portal shows when any change takes effect.",
  },
];

type PricingPageProps = {
  initialBillingInterval?: BillingInterval;
};

export function PricingPage({ initialBillingInterval = "monthly" }: PricingPageProps) {
  const { user, loading } = useAuth();

  return (
    <div className={`${styles.page} instagram-theme min-h-screen bg-background text-foreground selection:bg-primary/20 selection:text-foreground-strong`}>
      <Link
        href="#pricing-content"
        className="sr-only focus:fixed focus:left-4 focus:top-4 focus:not-sr-only focus:rounded-control focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-foreground-strong focus:ring-2 focus:ring-focus"
      >
        Skip to pricing
      </Link>

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 px-5 py-3.5 backdrop-blur-xl sm:px-8 lg:px-10">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-5">
          <Link
            href="/"
            className="group flex min-w-0 items-center gap-2.5 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            aria-label="Vidmake home"
          >
            <ProductLogoMark className="size-8" sizes="32px" />
            <ProductWordmark className="truncate text-[18px] text-foreground-strong" />
          </Link>

          <nav aria-label="Pricing navigation" className="flex items-center gap-3">
            {!loading && user ? (
              <div className="flex items-center gap-3">
                <span className="hidden text-xs font-medium text-muted sm:inline">
                  {user.displayName || user.email?.split("@")[0] || "Logged in"}
                </span>
                <Link
                  href="/explore"
                  className={buttonVariants({
                    variant: "neutral",
                    size: "sm",
                    className: "h-8 rounded-lg text-xs font-semibold shadow-xs",
                  })}
                >
                  <Compass className="size-3.5" data-icon="inline-start" aria-hidden="true" />
                  <span>Open workspace</span>
                </Link>
              </div>
            ) : (
              <>
                <span className="hidden text-xs font-medium text-muted sm:inline">
                  Already have an account?
                </span>
                <Link
                  href="/sign-in"
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    className: "h-8 rounded-lg text-xs font-semibold",
                  })}
                >
                  Sign in
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="relative">
        {/* Hero Section */}
        <section
          id="pricing-content"
          aria-labelledby="pricing-title"
          className="px-5 pb-16 pt-12 sm:px-8 sm:pt-16 lg:px-10"
          tabIndex={-1}
        >
          <div className="mx-auto max-w-5xl">
            {/* Hero Header */}
            <div className="mx-auto max-w-2xl text-center">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-xs font-semibold text-foreground shadow-sm">
                <span className="text-primary font-semibold">Plans for your content workflow</span>
                <span className="text-border-strong">•</span>
                <span className="text-muted font-normal">Made for your brand</span>
              </div>
              <h1
                id="pricing-title"
                className="text-balance text-3xl font-semibold leading-tight tracking-[-0.045em] text-foreground-strong sm:text-4xl lg:text-[44px]"
              >
                Your next post
                <span className="mt-1 block">starts here.</span>
              </h1>
              <p className="mx-auto mt-4 max-w-xl text-pretty text-sm font-normal leading-relaxed text-muted sm:text-base">
                Turn proven viral formats into branded videos. Create Talking Head + Demo,
                Cutout explainers, Hook videos, Slideshows, and AI Characters in one workspace.
              </p>
            </div>

            {/* Pricing Cards Catalog */}
            <Suspense fallback={null}>
              <PricingCatalog initialBillingInterval={initialBillingInterval} />
            </Suspense>
          </div>
        </section>

        {/* Product workflows */}
        <section
          aria-labelledby="features-title"
          className="border-b border-border bg-card-muted/20 px-5 py-14 sm:px-8 lg:px-10 lg:py-16"
        >
          <div className="mx-auto max-w-5xl">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Your workflows
              </p>
              <h2
                id="features-title"
                className="mt-2 text-2xl font-semibold tracking-[-0.035em] text-foreground-strong sm:text-3xl"
              >
                From the first idea to a finished asset
              </h2>
              <p className="mt-2 text-sm font-normal text-muted">
                Plans start at $29 a month. Every plan unlocks all Explore workflows and shared monthly AI credits.
              </p>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {platformFeatures.map((item) => {
                const Icon = item.icon;

                return (
                  <div
                    key={item.title}
                    className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-xs transition-all hover:border-border-strong"
                  >
                    <div className="flex size-9 items-center justify-center rounded-xl bg-card-muted text-muted">
                      <Icon className="size-4.5" aria-hidden="true" />
                    </div>
                    <h3 className="mt-3 text-base font-semibold leading-snug text-foreground-strong">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs font-normal leading-relaxed text-muted">
                      {item.description}
                    </p>
                    <p className="mt-auto pt-4 text-[11px] font-medium leading-relaxed text-muted">{item.access}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Feature Comparison Matrix */}
        <PricingComparison plans={displayedPricingPlans} />

        {/* Grouped Accordion FAQ Section */}
        <section
          aria-labelledby="faq-title"
          className="bg-card-muted/40 px-5 py-14 sm:px-8 lg:px-10 lg:py-18"
        >
          <div className="mx-auto max-w-3xl">
            <div className="text-center">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground shadow-xs">
                <HelpCircle className="size-3.5 text-primary" aria-hidden="true" />
                <span>Got Questions?</span>
              </div>
              <h2
                id="faq-title"
                className="mt-3 text-2xl font-semibold tracking-[-0.035em] text-foreground-strong sm:text-3xl"
              >
                Frequently asked questions
              </h2>
              <p className="mt-2 text-sm font-normal text-muted">
                Understand monthly AI credits, video models, Explore workflows, and scheduling.
              </p>
            </div>

            <div className="mt-8 divide-y divide-border rounded-2xl border border-border bg-card p-1 shadow-xs">
              {faqs.map((faq) => (
                <details
                  key={faq.question}
                  className="group p-4 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-card-muted/40"
                >
                  <summary className="flex cursor-pointer items-center justify-between gap-4 text-sm font-semibold text-foreground-strong [&::-webkit-details-marker]:hidden sm:text-base">
                    <span>{faq.question}</span>
                    <ChevronDown className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" />
                  </summary>
                  <p className="mt-2 text-xs font-normal leading-relaxed text-muted sm:text-sm">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-background px-5 py-8 sm:px-8 lg:px-10">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 text-xs font-normal text-muted sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <ProductLogoMark className="size-5" sizes="20px" />
            <span className="font-semibold text-foreground-strong">Vidmake</span>
            <span>— Your content workspace</span>
          </div>
          <span>Prices in USD; applicable taxes shown at checkout. Billing by Dodo Payments.</span>
        </div>
      </footer>
    </div>
  );
}
