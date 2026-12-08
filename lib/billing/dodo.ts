import DodoPayments from "dodopayments";
import type { UnwrapWebhookEvent } from "dodopayments/resources/webhooks/webhooks";

import { resolvePrimaryAppOrigin } from "@/lib/marketing/public-origin";

export type DodoBillingInterval = "monthly" | "yearly";
export type DodoPlanSlug = "starter" | "growth" | "startup";

export type DodoCheckoutParams = {
  billingInterval: DodoBillingInterval;
  customerId?: string | null;
  planSlug: DodoPlanSlug;
  userEmail: string;
  userId: string;
  userName?: string | null;
};

export type DodoCheckoutResult = {
  checkoutUrl: string;
  productId: string;
  sessionId: string;
};

export type DodoProductConfig = {
  billingInterval: DodoBillingInterval;
  planSlug: DodoPlanSlug;
  productId: string;
};

let dodoClient: DodoPayments | null = null;

export function getDodoEnvironment(): "test_mode" | "live_mode" {
  return process.env.DODO_PAYMENTS_ENVIRONMENT?.trim() === "live_mode"
    ? "live_mode"
    : "test_mode";
}

export function getDodoApiKey(): string | null {
  return process.env.DODO_PAYMENTS_API_KEY?.trim() || null;
}

export function getDodoWebhookKey(): string | null {
  return process.env.DODO_PAYMENTS_WEBHOOK_KEY?.trim() || null;
}

export function assertDodoCheckoutConfigured() {
  if (!getDodoApiKey() || !getDodoWebhookKey()) {
    throw new Error(
      "Dodo checkout requires both API and signed webhook credentials.",
    );
  }
}

export function getDodoClient() {
  const apiKey = getDodoApiKey();

  if (!apiKey) {
    throw new Error("DODO_PAYMENTS_API_KEY is not configured.");
  }

  dodoClient ??= new DodoPayments({
    bearerToken: apiKey,
    environment: getDodoEnvironment(),
    webhookKey: getDodoWebhookKey(),
  });

  return dodoClient;
}

export function resolveDodoProductId(
  planSlug: DodoPlanSlug,
  billingInterval: DodoBillingInterval,
): string {
  const variableName = getProductEnvironmentVariable(
    planSlug,
    billingInterval,
  );
  const productId = process.env[variableName]?.trim();

  if (!productId) {
    throw new Error(`${variableName} is not configured.`);
  }

  // Never sell another tier/cadence when a deployment variable was copied.
  for (const otherPlan of ["starter", "growth", "startup"] as const) {
    for (const otherInterval of ["monthly", "yearly"] as const) {
      const otherVariable = getProductEnvironmentVariable(otherPlan, otherInterval);
      if (otherVariable !== variableName && process.env[otherVariable]?.trim() === productId) {
        throw new Error(`Conflicting Dodo product configuration: ${variableName} and ${otherVariable}.`);
      }
    }
  }

  return productId;
}

export function resolveDodoProductConfig(
  productId: string,
): DodoProductConfig | null {
  const normalizedProductId = productId.trim();
  if (!normalizedProductId) {
    return null;
  }

  const matches: Array<DodoProductConfig & { variableName: string }> = [];

  for (const planSlug of ["starter", "growth", "startup"] as const) {
    for (const billingInterval of ["monthly", "yearly"] as const) {
      const variableName = getProductEnvironmentVariable(planSlug, billingInterval);
      const configuredId = process.env[variableName]?.trim();

      if (configuredId && configuredId === normalizedProductId) {
        matches.push({ billingInterval, planSlug, productId: normalizedProductId, variableName });
      }
    }
  }

  if (matches.length > 1) {
    throw new Error(
      `Conflicting Dodo product configuration: ${matches.map((m) => m.variableName).join(" and ")}.`,
    );
  }

  if (matches.length === 1) {
    const { billingInterval, planSlug, productId: matchedId } = matches[0];
    return { billingInterval, planSlug, productId: matchedId };
  }

  return null;
}

export function getBillingAppBaseUrl() {
  const url = new URL(resolvePrimaryAppOrigin());

  if (getDodoEnvironment() === "live_mode" && url.protocol !== "https:") {
    throw new Error("APP_BASE_URL must use HTTPS in Dodo live mode.");
  }

  url.pathname = "/";
  url.search = "";
  url.hash = "";

  return url.toString().replace(/\/$/, "");
}

export function resolveDefaultReturnUrl(): string {
  return `${getBillingAppBaseUrl()}/dashboard/billing?checkout=returned`;
}

export function resolveCheckoutCancelUrl(params: {
  billingInterval: DodoBillingInterval;
  planSlug: DodoPlanSlug;
}) {
  const url = new URL("/pricing", `${getBillingAppBaseUrl()}/`);
  url.searchParams.set("checkout", "cancelled");
  url.searchParams.set("plan", params.planSlug);

  if (params.billingInterval === "yearly") {
    url.searchParams.set("billing", "yearly");
  }

  return url.toString();
}

export async function createDodoCheckoutSession(
  params: DodoCheckoutParams,
): Promise<DodoCheckoutResult> {
  assertDodoCheckoutConfigured();
  const productId = resolveDodoProductId(
    params.planSlug,
    params.billingInterval,
  );
  const trimmedName = params.userName?.trim() || "";
  const emailCustomer = trimmedName
    ? { email: params.userEmail, name: trimmedName }
    : { email: params.userEmail };
  const buildPayload = (useCustomerId: boolean) => ({
    cancel_url: resolveCheckoutCancelUrl(params),
    customer: useCustomerId && params.customerId
      ? { customer_id: params.customerId }
      : emailCustomer,
    feature_flags: {
      allow_customer_editing_email: false,
    },
    metadata: {
      billing_interval: params.billingInterval,
      plan_slug: params.planSlug,
      user_id: params.userId,
    },
    product_cart: [{ product_id: productId, quantity: 1 }],
    return_url: resolveDefaultReturnUrl(),
    show_saved_payment_methods: Boolean(useCustomerId && params.customerId),
  });

  const client = getDodoClient();
  let session;
  try {
    session = await client.checkoutSessions.create(
      buildPayload(Boolean(params.customerId)),
      { maxRetries: 0, timeout: 15_000 },
    );
  } catch (error) {
    // Recover once if a stored customer_id belonged to test_mode or was deleted in Dodo.
    if (
      params.customerId &&
      error instanceof DodoPayments.APIError &&
      [400, 404, 422].includes(error.status ?? 0)
    ) {
      console.warn("Stored Dodo customer_id rejected during checkout; falling back to email customer.", {
        status: error.status,
      });
      session = await client.checkoutSessions.create(
        buildPayload(false),
        { maxRetries: 0, timeout: 15_000 },
      );
    } else {
      throw error;
    }
  }

  if (!session.checkout_url) {
    throw new Error("Dodo checkout response did not include a checkout URL.");
  }

  return {
    checkoutUrl: session.checkout_url,
    productId,
    sessionId: session.session_id,
  };
}

export async function createDodoCustomerPortalSession(params: {
  customerId: string;
}) {
  const session = await getDodoClient().customers.customerPortal.create(
    params.customerId,
    {
      return_url: `${getBillingAppBaseUrl()}/settings#subscription-billing`,
      send_email: false,
    },
    { maxRetries: 0, timeout: 15_000 },
  );

  return session.link;
}

export function unwrapDodoWebhook(params: {
  headers: Record<
    "webhook-id" | "webhook-signature" | "webhook-timestamp",
    string
  >;
  rawBody: string;
}): UnwrapWebhookEvent {
  const webhookKey = getDodoWebhookKey();

  if (!webhookKey) {
    throw new Error("DODO_PAYMENTS_WEBHOOK_KEY is not configured.");
  }

  return getDodoClient().webhooks.unwrap(params.rawBody, {
    headers: params.headers,
    key: webhookKey,
  });
}

export class DodoUsageRejectedError extends Error {}

export async function ingestDodoUsageEvent(params: {
  customerId: string;
  eventId: string;
  eventName: string;
  metadata: Record<string, boolean | number | string>;
  timestamp: string;
}) {
  const client = getDodoClient();
  const options = { maxRetries: 0, timeout: 10_000 };
  const timestamp = Date.parse(params.timestamp);
  const age = Date.now() - timestamp;
  const isMatchingEvent = async () => {
    const event = await client.usageEvents.retrieve(params.eventId, options);
    return event.customer_id === params.customerId &&
      event.event_name === params.eventName &&
      Date.parse(event.timestamp) === timestamp &&
      event.metadata?.job_id === params.metadata.job_id;
  };

  // Never re-date historical usage into a different billing period.
  if (!Number.isFinite(timestamp) || age >= 60 * 60 * 1000 || age < -5 * 60 * 1000) {
    if (Number.isFinite(timestamp)) {
      try {
        if (await isMatchingEvent()) return;
      } catch (error) {
        if (!(error instanceof DodoPayments.APIError) || error.status !== 404) throw error;
      }
    }
    throw new DodoUsageRejectedError("Usage timestamp is outside Dodo's ingestion window; retained for reconciliation.");
  }

  try {
    // Test-mode access may coexist with live billing. Only report customers
    // that exist in the configured Dodo environment.
    await client.customers.retrieve(params.customerId, options);
    const response = await client.usageEvents.ingest({
      events: [{
        customer_id: params.customerId,
        event_id: params.eventId,
        event_name: params.eventName,
        metadata: params.metadata,
        timestamp: params.timestamp,
      }],
    }, options);

    if (response.ingested_count === 1) return;
    if (response.ingested_count === 0 && await isMatchingEvent()) return;
    throw new Error("Dodo did not acknowledge this usage event.");
  } catch (error) {
    if (error instanceof DodoPayments.APIError &&
        [400, 404, 422].includes(error.status ?? 0)) {
      throw new DodoUsageRejectedError(`Dodo rejected usage in ${getDodoEnvironment()}: ${error.message.slice(0, 800)}`);
    }
    throw error;
  }
}

function getProductEnvironmentVariable(
  planSlug: DodoPlanSlug,
  billingInterval: DodoBillingInterval,
) {
  if (planSlug === "startup") {
    return billingInterval === "monthly"
      ? "DODO_STARTUP_PLAN_MONTHLY"
      : "DODO_STARTUP_PLAN_YEARLY";
  }

  return `DODO_${planSlug.toUpperCase()}_${billingInterval.toUpperCase()}_PRODUCT_ID`;
}
