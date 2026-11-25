import { Check, Minus } from "lucide-react";

import {
  formatPricingAmount,
  getPlanVideoAllowance,
  type PricingPlan,
} from "@/lib/pricing/plans";
import { CreditIcon } from "@/components/icons/credit-icon";
import { cn } from "@/lib/utils";

type PricingComparisonProps = {
  plans: PricingPlan[];
};

type FeatureRow = {
  free: string | boolean;
  growth: string | boolean;
  label: string;
  starter: string | boolean;
  startup: string | boolean;
};


const featureMatrix: FeatureRow[] = [
  { label: "Talking Head + Demo & Cutout explainer", free: "Not offered", starter: true, growth: true, startup: true },
  { label: "Hook video, Text on screen & Slideshows", free: "Not offered", starter: true, growth: true, startup: true },
  { label: "Full viral reference library & TikTok/Instagram source links", free: "Not offered", starter: true, growth: true, startup: true },
  { label: "AI Studio images & videos (Seedream 5.5, Kling, Avatar 6 & more)", free: "Not offered", starter: "Uses shared credits", growth: "Uses shared credits", startup: "Uses shared credits" },
  { label: "AI character & turnaround sheet generation", free: "Not offered", starter: "Uses shared credits", growth: "Uses shared credits", startup: "Uses shared credits" },
  { label: "Video editing, demo stitching, captions & export", free: "Not offered", starter: true, growth: true, startup: true },
  { label: "Connect Instagram, TikTok & YouTube", free: "Not offered", starter: true, growth: true, startup: true },
  { label: "24-hour direct scheduling & saved captions", free: "Not offered", starter: true, growth: true, startup: true },
  { label: "Connected-account analytics", free: "Not offered", starter: true, growth: true, startup: true },
];

export function PricingComparison({ plans }: PricingComparisonProps) {
  return (
    <section
      aria-labelledby="plan-comparison-title"
      className="overflow-x-hidden border-y border-border/80 bg-card-muted/30 py-14 text-foreground sm:py-16"
    >
      <div className="mx-auto min-w-0 max-w-5xl px-5 sm:px-8 lg:px-10">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            Feature Comparison
          </p>
          <h2
            id="plan-comparison-title"
            className="mt-2 text-2xl font-semibold tracking-[-0.035em] text-foreground-strong sm:text-3xl"
          >
            Compare plan features &amp; limits
          </h2>
          <p className="mt-2 text-sm font-normal text-muted">
            Every paid plan unlocks all Explore workflows, the full reference library, and direct scheduling. Credits are shared across videos, images, and AI characters.
          </p>
        </div>

        <div className="mt-8 min-w-0 max-w-full overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
          <div role="region" aria-label="Plan comparison table" tabIndex={0} className="max-w-full overflow-x-auto overscroll-x-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
            <table className="w-full min-w-[620px] table-fixed border-collapse text-left">
              <caption className="sr-only">
                Starter, Growth, and Startup price, credit, video, and feature comparison
              </caption>
              <colgroup>
                <col className="w-[34%]" />
                <col className="w-[22%]" />
                <col className="w-[22%]" />
                <col className="w-[22%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-border bg-card-muted/60 text-xs font-semibold uppercase text-foreground">
                  <th scope="col" className="px-5 py-4">
                    Plan Detail
                  </th>
                  {plans.map((plan) => (
                    <th
                      key={plan.slug}
                      scope="col"
                      className={cn(
                        "px-4 py-4 text-center text-sm font-semibold tracking-tight",
                        plan.highlighted
                          ? "bg-primary/[0.06] text-primary"
                          : "text-foreground-strong",
                      )}
                    >
                      {plan.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-sm">
                <tr className="hover:bg-card-muted/30 transition-colors">
                  <th
                    scope="row"
                    className="px-5 py-3.5 text-xs font-normal text-muted"
                  >
                    Monthly subscription
                  </th>
                  {plans.map((plan) => (
                    <td
                      key={plan.slug}
                      className={cn(
                        "px-4 py-3.5 text-center font-mono text-xs font-semibold tabular-nums text-foreground-strong",
                        plan.highlighted ? "bg-primary/[0.04]" : "",
                      )}
                    >
                      {plan.prices.monthly === 0
                        ? "$0"
                        : `${formatPricingAmount(plan.prices.monthly)}/mo`}
                    </td>
                  ))}
                </tr>
                <tr className="hover:bg-card-muted/30 transition-colors">
                  <th
                    scope="row"
                    className="px-5 py-3.5 text-xs font-normal text-muted"
                  >
                    Annual subscription
                  </th>
                  {plans.map((plan) => (
                    <td
                      key={plan.slug}
                      className={cn(
                        "px-4 py-3.5 text-center font-mono text-xs font-semibold tabular-nums text-foreground-strong",
                        plan.highlighted ? "bg-primary/[0.04]" : "",
                      )}
                    >
                      {plan.prices.yearly === 0
                        ? "No subscription"
                        : `${formatPricingAmount(plan.prices.yearly)}/yr`}
                    </td>
                  ))}
                </tr>
                <tr className="hover:bg-card-muted/30 transition-colors">
                  <th
                    scope="row"
                    className="px-5 py-3.5 text-xs font-normal text-muted"
                  >
                    AI generation credits
                  </th>
                  {plans.map((plan) => (
                    <td
                      key={plan.slug}
                      className={cn(
                        "px-4 py-3.5 text-center font-mono text-xs font-semibold tabular-nums text-foreground-strong",
                        plan.highlighted ? "bg-primary/[0.04] text-primary" : "",
                      )}
                    >
                      {plan.oneTimeCredits > 0 || plan.sharedMonthlyCredits > 0 ? (
                        <>
                          <span className="inline-flex items-center justify-center gap-1.5"><CreditIcon />{plan.oneTimeCredits || plan.sharedMonthlyCredits}</span>
                          <span className="mt-1 block font-sans text-[11px] font-normal text-muted">{plan.oneTimeCredits > 0 ? "Once per account" : "Per month"}</span>
                        </>
                      ) : "Not included"}
                    </td>
                  ))}
                </tr>
                <tr className="hover:bg-card-muted/30 transition-colors">
                  <th scope="row" className="px-5 py-3.5 text-xs font-normal text-muted">
                    4-second Hook videos (Kling Motion Control · 1 credit/s)
                  </th>
                  {plans.map((plan) => (
                    <td key={plan.slug} className={cn("px-4 py-3.5 text-center text-xs font-semibold text-foreground-strong", plan.highlighted ? "bg-primary/[0.04] text-primary" : "")}>
                      {plan.sharedMonthlyCredits > 0 ? `Up to ${getPlanVideoAllowance(plan.sharedMonthlyCredits, "kling_motion_control").hookVideos} / month` : "Not included"}
                    </td>
                  ))}
                </tr>
                <tr className="hover:bg-card-muted/30 transition-colors">
                  <th scope="row" className="px-5 py-3.5 text-xs font-normal text-muted">
                    Talking Head &amp; Cutout (Avatar 6 · 10s on-camera, demo free)
                  </th>
                  {plans.map((plan) => (
                    <td key={plan.slug} className={cn("px-4 py-3.5 text-center text-xs font-semibold text-foreground-strong", plan.highlighted ? "bg-primary/[0.04] text-primary" : "")}>
                      {plan.sharedMonthlyCredits > 0 ? `Up to ${getPlanVideoAllowance(plan.sharedMonthlyCredits).talkingHeadVideos} / month` : "Not included"}
                    </td>
                  ))}
                </tr>
                <tr className="hover:bg-card-muted/30 transition-colors">
                  <th scope="row" className="px-5 py-3.5 text-xs font-normal text-muted">
                    AI images, slides &amp; characters (1 credit/image)
                  </th>
                  {plans.map((plan) => (
                    <td key={plan.slug} className={cn("px-4 py-3.5 text-center text-xs font-semibold text-foreground-strong", plan.highlighted ? "bg-primary/[0.04] text-primary" : "")}>
                      {plan.sharedMonthlyCredits > 0 ? `Up to ${plan.sharedMonthlyCredits.toLocaleString("en-US")} / month` : "Not included"}
                    </td>
                  ))}
                </tr>
                <tr className="hover:bg-card-muted/30 transition-colors">
                  <th scope="row" className="px-5 py-3.5 text-xs font-normal text-muted">
                    Connected Instagram accounts
                  </th>
                  {plans.map((plan) => (
                    <td key={plan.slug} className={cn("px-4 py-3.5 text-center text-xs font-semibold text-foreground-strong", plan.highlighted ? "bg-primary/[0.04] text-primary" : "")}>
                      {plan.instagramAccounts > 0 ? `Up to ${plan.instagramAccounts}` : "Not included"}
                    </td>
                  ))}
                </tr>
                {featureMatrix.map((row) => (
                  <tr key={row.label} className="hover:bg-card-muted/30 transition-colors">
                    <th
                      scope="row"
                      className="px-5 py-3 text-xs font-normal text-foreground"
                    >
                      {row.label}
                    </th>
                    {plans.map((plan) => {
                      const val =
                        plan.slug === "free"
                          ? row.free
                          : plan.slug === "starter"
                            ? row.starter
                            : plan.slug === "growth"
                              ? row.growth
                              : row.startup;

                      return (
                        <td
                          key={plan.slug}
                          className={cn(
                            "px-4 py-3 text-center",
                            plan.highlighted ? "bg-primary/[0.04]" : "",
                          )}
                        >
                          {typeof val === "boolean" ? (
                            val ? (
                              <span
                                className="inline-flex justify-center"
                                role="img"
                                aria-label="Included"
                              >
                                <span className="flex size-4 items-center justify-center rounded-full bg-primary/10 text-primary">
                                  <Check
                                    className="size-2.5 stroke-[3]"
                                    aria-hidden="true"
                                  />
                                </span>
                              </span>
                            ) : (
                              <span
                                className="inline-flex justify-center"
                                role="img"
                                aria-label="Not included"
                              >
                                <Minus
                                  className="size-3.5 text-muted/30"
                                  aria-hidden="true"
                                />
                              </span>
                            )
                          ) : (
                            <span className="inline-block rounded-md bg-card-muted px-2 py-0.5 text-xs font-medium text-foreground">
                              {val}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
