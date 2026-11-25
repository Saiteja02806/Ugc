import { getVideoModelCreditsPerSecond } from "../billing/generation-credit-policy.ts";
import { PAID_PLAN_MONTHLY_CREDITS } from "../billing/policy.ts";

export type BillingInterval = "monthly" | "yearly";
export type PricingPlan = {
  badgeLabel?: string;
  bestFor: string;
  capacityLabel: string;
  dailyContentPieces: number | string;
  description: string;
  features: string[];
  highlighted?: boolean;
  instagramAccounts: number;
  name: string;
  oneTimeCredits: number;
  prices: Record<BillingInterval, number>;
  sharedMonthlyCredits: number;
  slug: "free" | "starter" | "growth" | "startup";
};
export type PlanAllowanceView = "credits" | "full" | "hooks";
export type PlanPricing = {
  billedAmount: number;
  billingSummary: string;
  monthlyEquivalent: number;
  savings: number;
};
const usdPriceFormatter = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2,
});
export const HOOK_VIDEO_SECONDS = 4;
export const FULL_VIDEO_SECONDS = 6;
export const TALKING_HEAD_ON_CAMERA_SECONDS = 10;
export const TALKING_HEAD_EXTENDED_ON_CAMERA_SECONDS = 15;
export const PRICING_VIDEO_MODELS = [
  { id: "kling_motion_control", label: "Kling Motion" },
  { id: "heygen_avatar_6", label: "Avatar 6" },
  { id: "kling_3_0", label: "Kling 3.0" },
  { id: "kling_4_0", label: "Kling 4.0" },
  { id: "google_omni", label: "Omni Flash" },
  { id: "wan_3_0", label: "WAN 3.0" },
  { id: "seedance_2_5", label: "Seedance 2.5" },
] as const;
export type PricingVideoModel = typeof PRICING_VIDEO_MODELS[number]["id"];
export const DEFAULT_PRICING_VIDEO_MODEL: PricingVideoModel = "kling_motion_control";
export function formatPricingAmount(amount: number) { return usdPriceFormatter.format(amount); }
export function getPlanVideoAllowance(
  monthlyCredits: number,
  model: PricingVideoModel = DEFAULT_PRICING_VIDEO_MODEL,
) {
  const rate = getVideoModelCreditsPerSecond(model);
  const isTalkingHeadModel = model === "heygen_avatar_6";
  const hookSeconds = isTalkingHeadModel
    ? TALKING_HEAD_ON_CAMERA_SECONDS
    : model === "kling_motion_control" || model === "google_omni" || model === "seedance_2_5"
      ? 4
      : 3;
  const fullSeconds = isTalkingHeadModel
    ? TALKING_HEAD_EXTENDED_ON_CAMERA_SECONDS
    : FULL_VIDEO_SECONDS;
  return {
    hookSeconds,
    fullSeconds,
    isTalkingHeadModel,
    fullVideos: Math.floor(monthlyCredits / (fullSeconds * rate)),
    hookVideos: Math.floor(monthlyCredits / (hookSeconds * rate)),
    talkingHeadVideos: Math.floor(
      monthlyCredits /
        (TALKING_HEAD_ON_CAMERA_SECONDS *
          getVideoModelCreditsPerSecond("heygen_avatar_6")),
    ),
    images: monthlyCredits,
  };
}
export function formatPlanAllowance(
  monthlyCredits: number,
  view: PlanAllowanceView,
) {
  const allowance = getPlanVideoAllowance(monthlyCredits);
  if (view === "hooks") return `${allowance.hookVideos} hook videos`;
  if (view === "full") return `${allowance.talkingHeadVideos} Talking Head videos`;
  return `${monthlyCredits.toLocaleString("en-US")} credits`;
}
function monthlyVideoFeatures(monthlyCredits: number) {
  const allowance = getPlanVideoAllowance(monthlyCredits);
  return [
    `Up to ${allowance.hookVideos} ${allowance.hookSeconds}-second hook videos each month`,
    `Or up to ${allowance.talkingHeadVideos} Talking Head / Cutout videos (${TALKING_HEAD_ON_CAMERA_SECONDS}s on-camera; demo free)`,
    `${monthlyCredits.toLocaleString("en-US")} AI credits each month (or up to ${allowance.images.toLocaleString("en-US")} AI images & slides)`,
  ];
}
export function parseBillingInterval(value: string | string[] | null | undefined): BillingInterval {
  return (Array.isArray(value) ? value[0] : value) === "yearly" ? "yearly" : "monthly";
}
export function getPlanPricing(plan: PricingPlan, interval: BillingInterval): PlanPricing {
  if (plan.prices.monthly === 0) return {
    billedAmount: 0, billingSummary: "Free", monthlyEquivalent: 0, savings: 0,
  };
  if (interval === "monthly") return {
    billedAmount: plan.prices.monthly,
    billingSummary: `Billed ${formatPricingAmount(plan.prices.monthly)} monthly`,
    monthlyEquivalent: plan.prices.monthly, savings: 0,
  };
  return {
    billedAmount: plan.prices.yearly,
    billingSummary: `Billed ${formatPricingAmount(plan.prices.yearly)} yearly`,
    monthlyEquivalent: plan.prices.yearly / 12,
    savings: plan.prices.monthly * 12 - plan.prices.yearly,
  };
}

export const pricingPlans: PricingPlan[] = [
  {
    slug: "starter", name: "Starter", bestFor: "For solo creators & early brands",
    description: "Create viral hooks, talking-head demos, cutout explainers, and slideshows for your brand.",
    prices: { monthly: 29, yearly: 299 }, sharedMonthlyCredits: PAID_PLAN_MONTHLY_CREDITS.starter, oneTimeCredits: 0,
    dailyContentPieces: 20, instagramAccounts: 3,
    capacityLabel: `${PAID_PLAN_MONTHLY_CREDITS.starter.toLocaleString("en-US")} credits / month`,
    features: [
      ...monthlyVideoFeatures(PAID_PLAN_MONTHLY_CREDITS.starter),
      "All Explore workflows: Talking Head + Demo, Cutout explainer, Hook video, Text on screen & Slideshows",
      "Full viral reference library & original TikTok/Instagram source links",
      "AI Studio & AI Characters (Seedream 5.5, GPT Image 2.6 & video models)",
      "Video editing, demo stitching, captions and export",
      "Connect Instagram, TikTok & YouTube (up to 3 Instagram accounts)",
      "24-hour direct scheduling & saved captions",
    ],
  },
  {
    slug: "growth", name: "Growth", bestFor: "For growing apps & content calendars",
    description: "3× the monthly AI credits and up to 5 connected accounts for a faster posting cadence.",
    prices: { monthly: 49, yearly: 490 }, sharedMonthlyCredits: PAID_PLAN_MONTHLY_CREDITS.growth, oneTimeCredits: 0,
    dailyContentPieces: 50, instagramAccounts: 5,
    highlighted: true, badgeLabel: "Best seller",
    capacityLabel: `${PAID_PLAN_MONTHLY_CREDITS.growth.toLocaleString("en-US")} credits / month`,
    features: [
      ...monthlyVideoFeatures(PAID_PLAN_MONTHLY_CREDITS.growth),
      "All Explore workflows: Talking Head + Demo, Cutout explainer, Hook video, Text on screen & Slideshows",
      "Full viral reference library & original TikTok/Instagram source links",
      "AI Studio & AI Characters (Seedream 5.5, GPT Image 2.6 & video models)",
      "Video editing, demo stitching, captions and export",
      "Connect Instagram, TikTok & YouTube (up to 5 Instagram accounts)",
      "24-hour direct scheduling & saved captions",
    ],
  },
  {
    slug: "startup", name: "Startup", bestFor: "For teams publishing every day",
    description: "Our largest monthly AI credit allowance built for high-volume UGC testing and daily output.",
    prices: { monthly: 99, yearly: 999 }, sharedMonthlyCredits: PAID_PLAN_MONTHLY_CREDITS.startup, oneTimeCredits: 0,
    dailyContentPieces: 50, instagramAccounts: 5,
    capacityLabel: `${PAID_PLAN_MONTHLY_CREDITS.startup.toLocaleString("en-US")} credits / month`,
    features: [
      ...monthlyVideoFeatures(PAID_PLAN_MONTHLY_CREDITS.startup),
      "All Explore workflows: Talking Head + Demo, Cutout explainer, Hook video, Text on screen & Slideshows",
      "Full viral reference library & original TikTok/Instagram source links",
      "AI Studio & AI Characters (Seedream 5.5, GPT Image 2.6 & video models)",
      "Video editing, demo stitching, captions and export",
      "Connect Instagram, TikTok & YouTube (up to 5 Instagram accounts)",
      "24-hour direct scheduling & saved captions",
    ],
  },
];

export const displayedPricingPlans = pricingPlans.filter((plan) => plan.slug !== "free");

export const pricingWorkflows = [
  { id: "explore", title: "Viral video workflows", description: "Recreate proven Talking Head + Demo, Cutout explainer, Hook video, Text on screen, and Slideshow formats in Explore.", access: "Included on Starter, Growth & Startup" },
  { id: "characters", title: "AI characters & AI Studio", description: "Build consistent AI brand creators and generate custom images or videos with Seedream 5.5, Kling, Avatar 6, and more.", access: "Uses shared monthly AI credits" },
  { id: "references", title: "Full reference library", description: "Browse the complete viral reference collection and open original TikTok and Instagram source posts directly.", access: "Unlocked on all paid plans" },
  { id: "publish", title: "Edit, export & schedule", description: "Stitch app demos, add captions and audio, then export or schedule posts directly to Instagram, TikTok & YouTube.", access: "Included on Starter, Growth & Startup" },
] as const;
