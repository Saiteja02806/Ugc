import type { ExploreProductFit } from "./workflow-recipes.ts";

export type DetectedProductFit = "mobile_app" | "web_saas";
export type ExploreFeedFocus = "for_your_app" | "all";

export type BusinessProfileFitInput = {
  intakeType?: string | null;
  primaryGoal?: string | null;
  primaryGoals?: readonly string[] | null;
  sourceUrl?: string | null;
  context?: {
    campaignPurposes?: readonly string[] | null;
    businessModel?: string | null;
    category?: string | null;
    categories?: readonly string[] | null;
    productSummary?: string | null;
    mainPromise?: string | null;
    mainProblem?: string | null;
  } | null;
};

const MOBILE_APP_URL_PATTERN =
  /(?:apps\.apple\.com|itunes\.apple\.com|play\.google\.com|testflight\.apple\.com)/i;

const STRONG_MOBILE_TEXT_PATTERN =
  /\b(?:ios\s+app|android\s+app|mobile\s+app|app\s+store|google\s+play|iphone\s+app|ipad\s+app|download\s+the\s+app|lock\s*screen\s+widget|home\s*screen\s+widget|push\s+notifications?)\b/i;

const STRONG_WEB_SAAS_TEXT_PATTERN =
  /\b(?:saas|web\s+app|browser\s+extension|chrome\s+extension|web\s+platform|web\s+dashboard|desktop\s+app|b2b\s+software|cloud\s+platform|api\s+platform|workspace\s+tool|website\s+builder|crm\s+platform|no-?code\s+platform)\b/i;

/**
 * Classifies a user's business profile as `mobile_app`, `web_saas`, or `null`
 * (ambiguous / hybrid) for Explore feed prioritization.
 */
export function detectBusinessProductFit(
  profile: BusinessProfileFitInput | null | undefined,
): DetectedProductFit | null {
  if (!profile) return null;

  if (profile.intakeType === "mobile_app_ai_prompt") {
    return "mobile_app";
  }

  const goals = new Set<string>();
  if (profile.primaryGoal) goals.add(profile.primaryGoal);
  for (const goal of profile.primaryGoals ?? []) {
    if (goal) goals.add(goal);
  }
  const purposes = new Set<string>(profile.context?.campaignPurposes ?? []);

  const hasAppInstallGoal =
    goals.has("increase_installs") ||
    purposes.has("app_install") ||
    purposes.has("app_installs") ||
    purposes.has("mobile_app_installs");

  const sourceUrl = (profile.sourceUrl ?? "").trim();
  const hasAppStoreUrl = Boolean(sourceUrl && MOBILE_APP_URL_PATTERN.test(sourceUrl));

  const combinedText = [
    profile.context?.businessModel ?? "",
    profile.context?.category ?? "",
    ...(profile.context?.categories ?? []),
    profile.context?.productSummary ?? "",
    profile.context?.mainPromise ?? "",
    profile.context?.mainProblem ?? "",
  ]
    .join(" ")
    .trim();

  const hasStrongMobileText = STRONG_MOBILE_TEXT_PATTERN.test(combinedText);
  const hasStrongWebText = STRONG_WEB_SAAS_TEXT_PATTERN.test(combinedText);

  if (hasAppStoreUrl || hasAppInstallGoal) {
    return "mobile_app";
  }

  if (hasStrongMobileText && !hasStrongWebText) {
    return "mobile_app";
  }

  if (hasStrongWebText && !hasStrongMobileText) {
    return "web_saas";
  }

  if (profile.intakeType === "website" && sourceUrl && !hasStrongMobileText) {
    if (
      goals.has("increase_signups") ||
      goals.has("generate_leads") ||
      goals.has("website_traffic") ||
      purposes.has("saas_signup") ||
      purposes.has("lead_gen") ||
      purposes.has("website_traffic")
    ) {
      return "web_saas";
    }
  }

  return null;
}

export function resolveReferenceProductFit(item: {
  productFit?: ExploreProductFit | null;
}): ExploreProductFit {
  if (item.productFit === "mobile_app" || item.productFit === "web_saas") {
    return item.productFit;
  }
  return "universal";
}

export function hasTargetedProductFitItems<T extends { productFit?: ExploreProductFit | null }>(
  items: readonly T[],
  detectedProductFit?: DetectedProductFit | null,
): boolean {
  if (!items.length) return false;
  if (detectedProductFit) {
    return items.some((item) => resolveReferenceProductFit(item) !== "universal");
  }
  return items.some((item) => {
    const fit = resolveReferenceProductFit(item);
    return fit === "mobile_app" || fit === "web_saas";
  });
}

/**
 * Interleaves primary and secondary buckets at an exact 70/30 cadence
 * (pattern: 2 primary, 1 secondary, 2 primary, 1 secondary, 3 primary, 1 secondary = 7/3),
 * preserving each bucket's existing recency/view order.
 */
function interleave7030<T>(primary: readonly T[], secondary: readonly T[]): T[] {
  if (primary.length === 0) return [...secondary];
  if (secondary.length === 0) return [...primary];

  // 10-slot cycle: 7 primary, 3 secondary -> P,P,S, P,P,S, P,P,P,S
  const cycle = [true, true, false, true, true, false, true, true, true, false];
  const output: T[] = [];
  let p = 0;
  let s = 0;
  let step = 0;

  while (p < primary.length && s < secondary.length) {
    if (cycle[step % cycle.length]) {
      output.push(primary[p++]);
    } else {
      output.push(secondary[s++]);
    }
    step += 1;
  }

  while (p < primary.length) output.push(primary[p++]);
  while (s < secondary.length) output.push(secondary[s++]);
  return output;
}

/**
 * Orders Explore gallery items according to the user's focus mode and detected Mobile/Web fit:
 * - `for_your_app` (with detected `mobile_app` or `web_saas`): excludes opposite-platform-only
 *   items and interleaves exact-fit items (70%) with universal items (30%), keeping the gallery
 *   rich even when only a handful of targeted DB cards exist.
 * - `all`: retains all items and always puts `mobile_app` items first, followed by `web_saas`
 *   items (blended cleanly 70/30 with `universal` items), so every user sees phone videos first
 *   and web videos right after while `"For your web app"` remains one click away.
 */
export function applyProductFitFeedOrder<T extends { productFit?: ExploreProductFit | null }>(
  items: readonly T[],
  options: {
    detectedProductFit?: DetectedProductFit | null;
    focus: ExploreFeedFocus;
  },
): T[] {
  const { detectedProductFit, focus } = options;
  if (items.length <= 1) return [...items];

  const mobile: T[] = [];
  const web: T[] = [];
  const universal: T[] = [];

  for (const item of items) {
    const fit = resolveReferenceProductFit(item);
    if (fit === "mobile_app") mobile.push(item);
    else if (fit === "web_saas") web.push(item);
    else universal.push(item);
  }

  if (focus === "for_your_app" && detectedProductFit) {
    const matching = detectedProductFit === "mobile_app" ? mobile : web;
    // Never show opposite-platform-only items in "For your app"; blend exact matches (70%) + universal (30%).
    return interleave7030(matching, universal);
  }

  // "All" mode: preserve exact existing order if there are no targeted items at all.
  if (mobile.length === 0 && web.length === 0) {
    return [...items];
  }

  // Always show mobile_app (phone) videos first, followed by web_saas videos, blended cleanly with universal items.
  return interleave7030([...mobile, ...web], universal);
}

export function getForYourAppLabel(
  detectedProductFit: DetectedProductFit | null | undefined,
): string {
  if (detectedProductFit === "mobile_app") return "For your mobile app";
  if (detectedProductFit === "web_saas") return "For your web app";
  return "For your app";
}
