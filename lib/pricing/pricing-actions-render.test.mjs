import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import test, { mock } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const local = (file) => pathToFileURL(path.resolve(file)).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/")) {
      for (const extension of [".ts", ".tsx"]) {
        const url = local(specifier.slice(2) + extension);
        if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
      }
    }
    if (["next/navigation", "next/link", "next/image"].includes(specifier)) {
      return next(specifier + ".js", context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith(".module.css")) {
      return { format: "module", shortCircuit: true, source: 'export default {page:"pricing-page"};' };
    }
    if (/\.tsx(?:\?|$)/u.test(url)) {
      return {
        format: "module", shortCircuit: true,
        source: ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
          compilerOptions: {
            target: ts.ScriptTarget.ESNext,
            module: ts.ModuleKind.ESNext,
            jsx: ts.JsxEmit.ReactJSX,
          },
        }).outputText,
      };
    }
    return next(url, context);
  },
});

let user = { uid: "fixture" }, authLoading = false, searchParams = new URLSearchParams();
let query = { data: null, isError: false, isFetching: false, isPending: false, refetch: async () => {} };
mock.module(local("contexts/auth-context.tsx"), {
  namedExports: { useAuth: () => ({ user, loading: authLoading }) },
});
mock.module(local("lib/firebase/auth.ts"), {
  namedExports: { getCurrentUserIdToken: async () => null },
});
mock.module(local("components/billing/use-billing-subscription.ts"), {
  namedExports: { useBillingSubscription: () => query },
});
mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => searchParams },
});
mock.module("next/link", {
  defaultExport: ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children),
});
mock.module("next/image", {
  defaultExport: (props) => React.createElement("img", props),
});
mock.module(local("components/ui/badge.tsx"), {
  namedExports: { Badge: ({ children, className }) => React.createElement("span", { className }, children) },
});
mock.module(local("components/ui/separator.tsx"), {
  namedExports: { Separator: () => React.createElement("hr") },
});
mock.module(local("components/brand/product-logo.tsx"), {
  namedExports: { ProductLogoMark: () => null, ProductWordmark: () => null },
});
mock.module(local("components/auth/auth-method-picker.tsx"), {
  namedExports: { AuthMethodPicker: () => null },
});

const { PricingCard } = await import(local("components/pricing/pricing-card.tsx"));
const { PricingComparison } = await import(local("components/pricing/pricing-comparison.tsx"));
const { PricingPage } = await import(local("components/pricing/pricing-page.tsx"));
const { PricingCatalog } = await import(local("components/pricing/pricing-catalog.tsx"));
const { default: SignInPage } = await import(local("app/sign-in/page.tsx"));
const { pricingPlans } = await import(local("lib/pricing/plans.ts"));
const paid = { accessSource: "dodo", planKey: "starter", isActive: true, isDodoManaged: true, status: "active", billingInterval: "monthly", trial: { status: "expired" } };
function card(planSlug, subscription, props = {}) {
  return renderToStaticMarkup(React.createElement(PricingCard, {
    plan: pricingPlans.find((plan) => plan.slug === planSlug),
    billingInterval: "monthly", isSubscriptionLoading: false, subscription, ...props,
  }));
}
function primaryButton(html) {
  return html.match(/<button\b[^>]*aria-label="[^"]+"[^>]*>[\s\S]*?<\/button>/u)?.[0];
}

test("each paid allowance has a labelled model selector defaulting to Kling Motion", () => {
  for (const plan of ["starter", "growth", "startup"]) {
    const html = card(plan, paid);
    assert.match(html, /Video generation varies by model/);
    assert.match(html, /aria-label="Video model for [^"]+ allowance"/);
    assert.match(html, /role="combobox"/);
    assert.match(html, /aria-haspopup="listbox"/);
    assert.match(html, />Kling Motion<\/span>/);
    assert.match(html, /1 credit\/s/);
  }
});

test("current paid management and annual-switch buttons render enabled", () => {
  const current = card("starter", paid);
  assert.match(current, /Manage current plan/u);
  assert.doesNotMatch(primaryButton(current), /disabled=""/u);
  const yearly = card("starter", paid, { billingInterval: "yearly" });
  assert.match(yearly, /Switch to annual billing/u);
  assert.doesNotMatch(primaryButton(yearly), /disabled=""/u);
  assert.match(yearly, /Current plan/u);
});

test("held subscriber has an enabled recovery button and no current-free badge", () => {
  const subscription = { ...paid, isActive: false, status: "on_hold" };
  const starter = card("starter", subscription);
  assert.match(starter, /Payment needed/u);
  assert.match(starter, /Update payment method/u);
  assert.doesNotMatch(primaryButton(starter), /disabled=""/u);
  assert.doesNotMatch(starter, /Current plan|Trial active|Free plan/u);
});

test("complimentary current tier opens the workspace without a checkout label", () => {
  const html = card("starter", { ...paid, accessSource: "complimentary", isDodoManaged: false });
  assert.match(html, /Complimentary/u);
  assert.match(html, /Open workspace/u);
  assert.doesNotMatch(html, /Get Starter/u);
  assert.doesNotMatch(primaryButton(html), /disabled=""/u);
});

test("billing query failure renders retry and blocks every plan action", () => {
  query = { ...query, data: null, isError: true };
  const html = renderToStaticMarkup(React.createElement(PricingCatalog, { initialBillingInterval: "monthly" }));
  assert.match(html, /role="alert"/u);
  assert.match(html, /Retry billing details/u);
  assert.equal((html.match(/disabled=""[^>]+aria-label="Billing unavailable/gu) ?? []).length, 3);
  assert.doesNotMatch(html, /2 months free/u);
  assert.doesNotMatch(html, /Save 20%/u);
  query = { ...query, isError: false };
});

test("anonymous visitors see paid plan actions and paid cards use the shared coin icon", () => {
  user = null;
  // User decision, 2026-11-12: Vidmake is paid-only; no free plan card exists.
  assert.match(card("starter", null), /Get Starter/u);
  assert.doesNotMatch(card("starter", null), /free plan|Free plan|Start free|-day trial/u);
  assert.match(card("starter", null), /credits\.png/u);
  authLoading = true;
  assert.match(primaryButton(card("starter", null)), /disabled=""/u);
  authLoading = false;
  user = { uid: "fixture" };
});

test("sign-in displays the catalog's billed price instead of historical hardcoded amounts", () => {
  for (const [plan, billing, expected] of [
    ["starter", "monthly", "Starter ($29/month)"],
    ["starter", "yearly", "Starter ($299/year)"],
    ["growth", "yearly", "Growth ($490/year)"],
    ["startup", "monthly", "Startup ($99/month)"],
  ]) {
    searchParams = new URLSearchParams({ plan, billing });
    const html = renderToStaticMarkup(React.createElement(SignInPage));
    assert.ok(html.includes(expected), expected);
    assert.doesNotMatch(html, /\$19\/month|\$24\/mo/u);
  }
  searchParams = new URLSearchParams({ plan: "free" });
  const freeHtml = renderToStaticMarkup(React.createElement(SignInPage));
  // User decision, 2026-11-12: Vidmake is paid-only; a free plan URL falls
  // back to the default context and never advertises free content.
  assert.doesNotMatch(freeHtml, /free plan|Free plan|free trial|-day trial|trial ends/u);
});


test("pricing follows the URL after returning from signup with stale server props", () => {
  user = null;
  query = { ...query, isError: false };
  searchParams = new URLSearchParams({ billing: "yearly" });
  const annual = renderToStaticMarkup(React.createElement(PricingCatalog, { initialBillingInterval: "monthly" }));
  assert.match(annual, /Billed \$299 yearly/u);
  assert.match(annual, /plan=starter&amp;billing=yearly/u);
  searchParams = new URLSearchParams();
  const monthly = renderToStaticMarkup(React.createElement(PricingCatalog, { initialBillingInterval: "yearly" }));
  assert.match(monthly, /Billed \$29 monthly/u);
  assert.match(monthly, /plan=starter&amp;billing=monthly/u);
  user = { uid: "fixture" };
});


test("paid plans keep the credit coin and YouTube benefits without a free column", () => {
  user = null;
  const starter = card("starter", null);
  assert.match(starter, /credits\.png/u);
  assert.match(starter, /Connect Instagram, TikTok &amp; YouTube/u);
  const comparison = renderToStaticMarkup(React.createElement(PricingComparison, { plans: pricingPlans }));
  const creditRow = comparison.match(/<tr[^>]*><th[^>]*>AI generation credits<\/th>[\s\S]*?<\/tr>/u)?.[0];
  assert.ok(creditRow);
  assert.doesNotMatch(creditRow, /Not included/u);
  assert.doesNotMatch(creditRow, /Once per account/u);
  assert.equal((creditRow.match(/Per month/gu) ?? []).length, 3);
  assert.match(comparison, /Connect Instagram, TikTok &amp; YouTube/u);
  assert.match(comparison, /Video editing, demo stitching, captions &amp; export/u);
  assert.match(comparison, /Up to 3/u);
  assert.match(comparison, /Up to 5/u);
  assert.doesNotMatch(comparison, /Uses free credits|Daily slideshow|Trending/u);
  user = { uid: "fixture" };
});

test("the full pricing page explains paid-only Explore workflows without Trending or Trial copy", () => {
  const html = renderToStaticMarkup(React.createElement(PricingPage, { initialBillingInterval: "monthly" }));
  assert.match(html, /Plans start at \$29 a month/u);
  assert.match(html, /Vidmake is paid-only/u);
  assert.match(html, /AI credits are included with paid plans only/u);
  assert.doesNotMatch(html, /2 free credits|one-time free AI credits|Uses free credits/iu);
  assert.match(html, /YouTube supports video uploads/u);
  assert.match(html, /Talking Head \+ Demo/u);
  assert.match(html, /Cutout explainer/u);
  assert.match(html, /Full reference library/u);
  assert.match(html, /24-hour/u);
  assert.match(html, /50 4-second hook videos each month/u);
  assert.match(html, /300 4-second hook videos each month/u);
  assert.match(html, /10 Talking Head \/ Cutout videos/u);
  assert.match(html, /60 Talking Head \/ Cutout videos/u);
  // User decisions 2026-11-12 & 2026-11-25: Vidmake is paid-only and Trending is hidden.
  assert.doesNotMatch(html, /\bTrial\b|Free trial|free trial|free plan|Free plan|-day trial|trial ends|Trial ends|Trending|Daily slideshow|daily slideshow/u);
  assert.match(html, /TikTok supports eligible videos and photo posts/u);
  assert.doesNotMatch(html, /Custom AI Studio image and video generation requires a paid plan/u);
});


test("workspace actions are neutral while Get Growth remains blue and paid idea quotas are absent", () => {
  user = { uid: "fixture" };
  const complimentaryGrowth = { ...paid, planKey: "growth", accessSource: "complimentary", isDodoManaged: false };
  const workspace = primaryButton(card("growth", complimentaryGrowth));
  assert.match(workspace, /Open workspace/u);
  assert.match(workspace, /bg-foreground/u);
  assert.doesNotMatch(workspace, /bg-primary/u);
  user = null;
  const growth = card("growth", null);
  assert.match(growth, /Get Growth/u);
  assert.match(growth, /bg-primary/u);
  for (const slug of ["starter", "growth", "startup"]) assert.doesNotMatch(card(slug, null), /(?:20|50) daily slideshow concepts/u);
  const comparison = renderToStaticMarkup(React.createElement(PricingComparison, { plans: pricingPlans.filter(plan => plan.slug !== "free") }));
  assert.doesNotMatch(comparison, /(?:20|50) \/ day|Daily slideshow concepts to review/u);
  user = { uid: "fixture" };
});
