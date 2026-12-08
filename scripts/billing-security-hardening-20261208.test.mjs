import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { getDodoEnvironment, resolveDodoProductConfig } from "../lib/billing/dodo.ts";

test("DODO_PAYMENTS_ENVIRONMENT trims trailing whitespace and newlines", () => {
  const original = process.env.DODO_PAYMENTS_ENVIRONMENT;
  try {
    process.env.DODO_PAYMENTS_ENVIRONMENT = "live_mode\n";
    assert.equal(getDodoEnvironment(), "live_mode");
    process.env.DODO_PAYMENTS_ENVIRONMENT = "  live_mode  ";
    assert.equal(getDodoEnvironment(), "live_mode");
    process.env.DODO_PAYMENTS_ENVIRONMENT = "test_mode ";
    assert.equal(getDodoEnvironment(), "test_mode");
  } finally {
    if (original === undefined) delete process.env.DODO_PAYMENTS_ENVIRONMENT;
    else process.env.DODO_PAYMENTS_ENVIRONMENT = original;
  }
});

test("resolveDodoProductConfig trims input and rejects conflicting env product ids", () => {
  const origGrowth = process.env.DODO_GROWTH_MONTHLY_PRODUCT_ID;
  const origStartup = process.env.DODO_STARTUP_PLAN_MONTHLY;
  try {
    process.env.DODO_GROWTH_MONTHLY_PRODUCT_ID = "pdt_unique_growth_test";
    process.env.DODO_STARTUP_PLAN_MONTHLY = "pdt_unique_startup_test";
    assert.deepEqual(resolveDodoProductConfig(" pdt_unique_startup_test "), {
      billingInterval: "monthly",
      planSlug: "startup",
      productId: "pdt_unique_startup_test",
    });

    process.env.DODO_STARTUP_PLAN_MONTHLY = "pdt_unique_growth_test";
    assert.throws(
      () => resolveDodoProductConfig("pdt_unique_growth_test"),
      /Conflicting Dodo product configuration/,
    );
  } finally {
    if (origGrowth === undefined) delete process.env.DODO_GROWTH_MONTHLY_PRODUCT_ID;
    else process.env.DODO_GROWTH_MONTHLY_PRODUCT_ID = origGrowth;
    if (origStartup === undefined) delete process.env.DODO_STARTUP_PLAN_MONTHLY;
    else process.env.DODO_STARTUP_PLAN_MONTHLY = origStartup;
  }
});

test("debug routes and public test_worker_job POST fail closed outside development", () => {
  const files = [
    "app/api/debug/test-gcp-storage-upload/route.ts",
    "app/api/debug/test-generate-avatar/route.ts",
    "app/api/debug/category-images/status/route.ts",
    "app/api/jobs/route.ts",
  ];
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    assert.match(
      src,
      /process\.env\.NODE_ENV !== "development"/,
      `${file} must guard debug/test route outside development`,
    );
    assert.match(src, /404/, `${file} must return 404 outside development`);
  }
});

test("Startup plan is recognized in free-trial active product plan access", () => {
  const src = readFileSync("lib/billing/free-trial.ts", "utf8");
  assert.match(src, /selectActiveDodoSubscription/);
  assert.match(src, /case "startup":\s*\r?\n\s*return "startup";/);
  assert.match(src, /isPaidBillingPlan\(activeSubscription\.plan_key\)/);
});

test("Dodo webhook retries unknown product/userId with 500 instead of poisoning webhook_id as ignored", () => {
  const src = readFileSync("app/api/webhooks/dodo/route.ts", "utf8");
  assert.match(src, /export const maxDuration = 30;/);
  assert.match(src, /resolveDodoWebhookUserId/);
  assert.match(src, /recordFailedDodoWebhookEvent/);
  assert.match(src, /Dodo payment failed webhook received:/);
  assert.match(src, /return NextResponse\.json\(\{ error: reason \}, \{ status: 500 \}\);/);
});

test("global-error.tsx uses stabilized retry prop instead of removed unstable_retry", () => {
  const src = readFileSync("app/global-error.tsx", "utf8");
  assert.doesNotMatch(src, /unstable_retry/);
  assert.match(src, /retry\?: \(\) => void;/);
  assert.match(src, /typeof retry === "function"/);
});

test("auth email rate limit isolates verification and password-reset global buckets and runtime logs error details", () => {
  const rateLimit = readFileSync("lib/auth/email-rate-limit.ts", "utf8");
  assert.doesNotMatch(rateLimit, /hash\("all:global"\)/);
  assert.match(rateLimit, /hash\(`\$\{kind\}:global`\)/);

  const runtime = readFileSync("lib/auth/email-runtime.ts", "utf8");
  assert.match(runtime, /Auth email delivery error detail/);
});

test("pricing and settings handle bfcache pageshow reset, unverified email CTA, and fresh billing on mount", () => {
  const catalog = readFileSync("components/pricing/pricing-catalog.tsx", "utf8");
  assert.match(catalog, /user\.emailVerified === false/);
  assert.match(catalog, /href="\/verify-email"/);

  const card = readFileSync("components/pricing/pricing-card.tsx", "utf8");
  assert.match(card, /addEventListener\("pageshow"/);
  assert.match(card, /response\.status === 401/);

  const settings = readFileSync("components/settings/settings-workspace.tsx", "utf8");
  assert.match(settings, /useBillingSubscription\(\{\s*freshOnMount: true,\s*refreshOnFocus: true,/);
  assert.match(settings, /addEventListener\("pageshow"/);
});

test("Supabase credit-recovery migration fixes greatest() clamping, webhook retry, stale customer reassign, and past_due", () => {
  const sql = readFileSync(
    "supabase/migrations/20261208120000_fix_billing_credit_recovery_and_webhook_retry.sql",
    "utf8",
  );
  assert.match(sql, /'past_due'/);
  assert.match(sql, /resolved_credit_limit := greatest\(/);
  assert.match(sql, /new\.credit_limit := greatest\(/);
  assert.match(sql, /if existing_event_status = 'failed' then/);
  assert.match(sql, /status = 'processing'/);
  assert.match(sql, /delete from public\.billing_customers as stale_customer/);
});
