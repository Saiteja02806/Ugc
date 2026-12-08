"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type KeyboardEvent } from "react";

import { useAIStudioAccess } from "@/components/generation/use-ai-studio-access";
import { useBillingSubscription } from "@/components/billing/use-billing-subscription";
import { CreditIcon } from "@/components/icons/credit-icon";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import {
  getAIStudioAccessMessage,
  type AIStudioAccessState,
} from "@/lib/ai-studio/access-policy";
import { DEFAULT_VIDEO_GENERATION_CREDITS_PER_SECOND } from "@/lib/billing/generation-credit-policy";
import { isPaidBillingPlan } from "@/lib/billing/policy";
import { cn } from "@/lib/utils";

function AIStudioPanelLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-64 flex-1 items-center justify-center gap-2.5 text-sm text-muted"
    >
      <Spinner className="size-4" aria-hidden="true" />
      Loading studio…
    </div>
  );
}

const ImageGenerationStudioPanel = dynamic(
  () =>
    import("@/components/workspace/ugc-chat-workspace").then(
      (module) => module.ImageGenerationStudioPanel,
    ),
  { loading: AIStudioPanelLoading },
);

const VideoGenerationStudioPanel = dynamic(
  () =>
    import("@/components/video/video-generation-workspace").then(
      (module) => module.VideoGenerationStudioPanel,
    ),
  { loading: AIStudioPanelLoading },
);

export type AIStudioMode = "images" | "videos";

const studioModes: Array<{
  label: string;
  value: AIStudioMode;
}> = [
  {
    label: "Images",
    value: "images",
  },
  {
    label: "Videos",
    value: "videos",
  },
];

export function AIStudioWorkspace({
  initialMode = "images",
}: {
  initialMode?: AIStudioMode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const mode = toAIStudioMode(searchParams.get("mode") ?? initialMode);
  const [visitedModes, setVisitedModes] = useState<{ images: boolean; videos: boolean }>(() => ({
    images: mode === "images" || Boolean(searchParams.get("imageJob")),
    videos: mode === "videos" || Boolean(searchParams.get("videoJob")),
  }));
  const mountImages = visitedModes.images || mode === "images";
  const mountVideos = visitedModes.videos || mode === "videos";
  const accessState = useAIStudioAccess();
  const subscriptionQuery = useBillingSubscription({ refreshOnFocus: true });
  const subscription = subscriptionQuery.data;
  const hasBillingPlan = subscription && (subscription.isActive || subscription.status !== "free");
  const accessMessage = getAIStudioAccessMessage(accessState, subscription?.status);

  function selectMode(nextMode: AIStudioMode) {
    setVisitedModes((current) =>
      current[nextMode] ? current : { ...current, [nextMode]: true },
    );
    const params = new URLSearchParams(searchParams.toString());
    params.set("mode", nextMode);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  return (
    <section className="flex min-h-[calc(100dvh-4rem)] flex-1 flex-col overflow-x-hidden bg-background px-3 text-foreground sm:px-5 md:h-dvh md:min-h-0 md:overflow-hidden lg:px-7">
      <div className="mx-auto flex min-h-0 w-full max-w-[1560px] flex-1 flex-col">
        <header className="flex shrink-0 flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                AI Studio
              </h1>
              <AIStudioAccessBadge
                state={subscription ? accessState : "checking"}
                isPaidPlan={Boolean(subscription?.isActive && isPaidBillingPlan(subscription.planKey))}
                hasFreeCredits={!subscription?.isActive && (subscription?.freeGenerationCredits?.granted ?? 0) > 0}
              />
              <Link
                href={hasBillingPlan ? "/settings#subscription-billing" : "/pricing"}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card-muted px-2.5 py-0.5 text-xs font-semibold text-foreground transition-colors hover:bg-card"
                title="Manage AI generation credits"
              >
                <CreditIcon />
                <span>{subscription ? `${subscription.creditsRemaining} AI credits` : "Checking credits…"}</span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                  · {subscription?.status === "on_hold" ? "Billing on hold" : hasBillingPlan ? "Manage" : "Upgrade"}
                </span>
              </Link>
            </div>
            <p className="mt-1 text-sm text-muted">
              Create platform-ready images and presenter videos from a prompt.
            </p>
          </div>
          <div className="shrink-0">
            <AIStudioModeToggle value={mode} onChange={selectMode} />
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col pb-1">
          {mountImages ? (
            <ImageGenerationStudioPanel
              accessState={accessState}
              accessMessage={accessMessage}
              active={mode === "images"}
              creditCost={subscription?.imageGenerationCreditCost ?? 1}
              creditsRemaining={subscription?.creditsRemaining ?? null}
            />
          ) : null}
          {mountVideos ? (
            <VideoGenerationStudioPanel
              accessState={accessState}
              accessMessage={accessMessage}
              active={mode === "videos"}
              creditsPerSecond={
                subscription?.videoGenerationCreditsPerSecond ??
                DEFAULT_VIDEO_GENERATION_CREDITS_PER_SECOND
              }
              creditsRemaining={subscription?.creditsRemaining ?? null}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}

function AIStudioModeToggle({
  onChange,
  value,
}: {
  onChange: (mode: AIStudioMode) => void;
  value: AIStudioMode;
}) {
  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const currentIndex = studioModes.findIndex((mode) => mode.value === value);
    let nextIndex: number | null = null;

    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % studioModes.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + studioModes.length) % studioModes.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = studioModes.length - 1;
    }

    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    const nextMode = studioModes[nextIndex]?.value;

    if (nextMode) {
      onChange(nextMode);
      window.requestAnimationFrame(() => {
        document.getElementById(`ai-studio-${nextMode}-tab`)?.focus();
      });
    }
  }

  return (
    <div
      className="inline-flex items-center gap-1 rounded-[10px] border border-border/80 bg-card-muted/80 p-1 shadow-xs backdrop-blur-xs"
      role="tablist"
      aria-label="AI Studio mode"
    >
      {studioModes.map((mode) => {
        const selected = value === mode.value;
        const panelId = `ai-studio-${mode.value}-panel`;
        const tabId = `ai-studio-${mode.value}-tab`;

        return (
          <button
            key={mode.value}
            id={tabId}
            type="button"
            role="tab"
            aria-controls={panelId}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(mode.value)}
            onKeyDown={handleKeyDown}
            className={cn(
              "inline-flex h-8 min-w-[76px] items-center justify-center rounded-[10px] px-4 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none sm:min-w-[86px] sm:text-sm",
              selected
                ? "bg-card text-foreground-strong shadow-[0_1px_3px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.04)]"
                : "bg-transparent text-muted hover:text-foreground",
            )}
          >
            {mode.label}
          </button>
        );
      })}
    </div>
  );
}

function AIStudioAccessBadge({
  state,
  isPaidPlan = false,
  hasFreeCredits = false,
}: {
  state: AIStudioAccessState;
  isPaidPlan?: boolean;
  hasFreeCredits?: boolean;
}) {
  if (state !== "pro" || (!isPaidPlan && !hasFreeCredits)) {
    return null;
  }

  return (
    <Badge variant="outline" className="border-border bg-card-muted text-foreground" role="status" aria-live="polite">
      {hasFreeCredits ? "Free credits" : "Pro"}
    </Badge>
  );
}

export function toAIStudioMode(value: string | null | undefined): AIStudioMode {
  return value === "videos" ? "videos" : "images";
}
