import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { selectActiveDodoSubscription } from "./complimentary-plan-policy";

import {
  getActiveComplimentaryPlanGrant,
  resolveBillingAccess,
  type BillingAccessSource,
} from "./complimentary-plan-grants";
import { DodoUsageRejectedError, ingestDodoUsageEvent } from "@/lib/billing/dodo";
import {
  getFreeTrialEntitlement,
  unavailableFreeTrialEntitlement,
  type FreeTrialEntitlement,
} from "@/lib/billing/free-trial";
import {
  calculateVideoGenerationCreditCost,
  getVideoModelCreditsPerSecond,
  DEFAULT_IMAGE_GENERATION_CREDITS,
  DEFAULT_VIDEO_GENERATION_CREDITS_PER_SECOND,
} from "@/lib/billing/generation-credit-policy";
import {
  emptyFreeGenerationCredits,
  type FreeGenerationCredits,
} from "@/lib/billing/free-generation-credit-policy";
import {
  FreeVideoPassError,
  reserveFreeVideoPassCredits,
  type FreeVideoPassReservationContext,
  type FreeVideoPassStatus,
} from "./free-video-pass";
import {
  getBillingUsageRetryDelayMs,
  isPaidBillingPlan,
  getSubscriptionEntitlementPlanKey,
  MAX_BILLING_USAGE_ATTEMPTS,
  PAID_PLAN_MONTHLY_CREDITS,
  resolveDailyContentPieces,
  resolveInstagramAccountLimit,
  type BillingPlanKey,
  type PaidBillingPlanKey,
} from "@/lib/billing/policy";

export type { BillingPlanKey } from "@/lib/billing/policy";
export type BillingSubscriptionStatus =
  | "active"
  | "cancelled"
  | "expired"
  | "failed"
  | "free"
  | "on_hold"
  | "paused"
  | "pending";

export type UserSubscriptionInfo = {
  accessSource: BillingAccessSource;
  billingInterval: "monthly" | "yearly" | null;
  cancelAtPeriodEnd: boolean;
  connectedInstagramAccounts: number;
  creditsRemaining: number;
  creditsReserved: number;
  creditsUsed: number;
  currentPeriodEnd: string | null;
  currentPeriodStart: string | null;
  dailyContentPieces: number | "Limited";
  displayName: "Free" | "Starter" | "Growth" | "Startup";
  freeGenerationCredits: FreeGenerationCredits;
  freeVideoPass?: FreeVideoPassStatus | null;
  instagramAccounts: number;
  imageGenerationCreditCost: number;
  isActive: boolean;
  isDodoManaged: boolean;
  planKey: BillingPlanKey;
  sharedMonthlyCredits: number;
  status: BillingSubscriptionStatus;
  trial: FreeTrialEntitlement;
  updatedAt: string | null;
  userId: string;
  videoGenerationCreditsPerSecond: number;
};

export type DodoSubscriptionEventInput = {
  billingInterval: "monthly" | "yearly";
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  customerEmail: string;
  customerId: string;
  eventTimestamp: string;
  eventType: string;
  metadata: Record<string, unknown>;
  payload: Record<string, unknown>;
  periodEnd: string | null;
  periodStart: string | null;
  planKey: PaidBillingPlanKey;
  productId: string;
  status: Exclude<BillingSubscriptionStatus, "free">;
  subscriptionId: string;
  userId: string;
  webhookId: string;
};

export class BillingAccessError extends Error {
  status: number;

  constructor(message: string, status = 402) {
    super(message);
    this.name = "BillingAccessError";
    this.status = status;
  }
}

let client: SupabaseClient | null = null;

function getSupabaseUrl(): string {
  return (
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    ""
  );
}

function getClient(): SupabaseClient {
  const url = getSupabaseUrl();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !key) {
    throw new Error("Supabase is not configured for billing operations.");
  }

  client ??= createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return client;
}

export function normalizeSubscriptionPlanKey(
  rawKey: string | null | undefined,
): BillingPlanKey {
  if (!rawKey) return "free";
  const normalized = rawKey.trim().toLowerCase();

  if (normalized === "startup") return "startup";

  if (
    normalized === "growth" ||
    normalized === "creator" ||
    normalized === "ultra_pro"
  ) {
    return "growth";
  }

  if (normalized === "starter" || normalized === "pro") {
    return "starter";
  }

  return "free";
}

export function resolveSubscriptionEntitlements(
  planKey: BillingPlanKey,
  isActive: boolean,
  userId: string,
  updatedAt?: string | null,
  configuredDailyContentPieces?: number | null,
  accessSource: BillingAccessSource = isActive ? "dodo" : "free",
  isDodoManaged = accessSource === "dodo",
): UserSubscriptionInfo {
  const paidPlan = planKey;
  const sharedMonthlyCredits =
    isActive && paidPlan !== "free" ? PAID_PLAN_MONTHLY_CREDITS[paidPlan] : 0;

  return {
    accessSource,
    billingInterval: null,
    cancelAtPeriodEnd: false,
    connectedInstagramAccounts: 0,
    creditsRemaining: sharedMonthlyCredits,
    creditsReserved: 0,
    creditsUsed: 0,
    currentPeriodEnd: null,
    currentPeriodStart: null,
    dailyContentPieces: resolveDailyContentPieces(
      isActive ? paidPlan : "free",
      isActive,
      configuredDailyContentPieces,
    ),
    displayName:
      paidPlan === "startup"
        ? "Startup"
        : paidPlan === "growth"
          ? "Growth"
          : paidPlan === "starter"
            ? "Starter"
            : "Free",
    instagramAccounts: resolveInstagramAccountLimit(paidPlan, isActive),
    freeGenerationCredits: emptyFreeGenerationCredits(),
    imageGenerationCreditCost: getGenerationCreditCost("image"),
    isActive: isActive && paidPlan !== "free",
    isDodoManaged,
    planKey: paidPlan,
    sharedMonthlyCredits,
    status: paidPlan === "free" ? "free" : isActive ? "active" : "pending",
    trial: unavailableFreeTrialEntitlement(),
    updatedAt: updatedAt ?? null,
    userId,
    videoGenerationCreditsPerSecond: getVideoGenerationCreditsPerSecond(),
  };
}

export async function getUserSubscription(
  userId: string,
  options?: {
    strict?: boolean;
    refreshCredits?: boolean;
    initializeFreeCredits?: boolean;
    includeTrial?: boolean;
  },
): Promise<UserSubscriptionInfo> {
  if (!userId.trim()) {
    return resolveSubscriptionEntitlements("free", false, "");
  }

  const db = getClient();
  if (options?.refreshCredits !== false) {
    const refreshResult = await db.rpc("refresh_billing_credit_balance", {
      p_user_id: userId,
    });

    if (refreshResult.error) {
      if (options?.strict) throw new Error("ENTITLEMENTS_UNAVAILABLE");
      console.warn(
        `Could not refresh billing credit cycle for user ${userId}:`,
        refreshResult.error.message,
      );
    }
  }

  const [
    subscriptionResult,
    activeSubscriptionsResult,
    creditsResult,
    accountsResult,
    entitlementsResult,
    trialResult,
    complimentaryGrant,
  ] = await Promise.all([
    db
      .from("billing_subscriptions")
      .select(
        "dodo_subscription_id,billing_interval,cancel_at_period_end,current_period_end,current_period_start,last_event_at,plan_key,status",
      )
      .eq("user_id", userId)
      .order("last_event_at", { ascending: false })
      .limit(10),
    db
      .from("billing_subscriptions")
      .select(
        "dodo_subscription_id,billing_interval,cancel_at_period_end,current_period_end,current_period_start,last_event_at,plan_key,status",
      )
      .eq("user_id", userId)
      .eq("status", "active")
      .order("last_event_at", { ascending: false })
      .limit(10),
    db
      .from("billing_credit_balances")
      .select(
        "dodo_subscription_id,credit_limit,period_end,period_start,reserved_credits,used_credits",
      )
      .eq("user_id", userId)
      .maybeSingle(),
    options?.includeTrial === false
      ? Promise.resolve({ count: 0, error: null })
      : db
          .from("social_connections")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("platform", "instagram")
          .is("revoked_at", null),
    options?.includeTrial === false
      ? Promise.resolve({
          data: [] as Array<{ daily_trending_limit: number | null; plan_key: string }>,
          error: null,
        })
      : db
          .from("subscription_entitlements")
          .select("daily_trending_limit,plan_key")
          .in("plan_key", ["free", "pro", "creator"]),
    options?.includeTrial === false
      ? Promise.resolve(unavailableFreeTrialEntitlement())
      : getFreeTrialEntitlement(userId).catch((error: unknown) => {
          console.error("Could not load free trial entitlement:", error);
          return unavailableFreeTrialEntitlement();
        }),
    getActiveComplimentaryPlanGrant(userId),
  ]);

  if (options?.strict && [
    subscriptionResult.error,
    activeSubscriptionsResult.error,
    creditsResult.error,
    entitlementsResult.error,
  ].some(Boolean)) {
    throw new Error("ENTITLEMENTS_UNAVAILABLE");
  }

  if (subscriptionResult.error) {
    console.warn(
      `Could not fetch billing subscription for user ${userId}:`,
      subscriptionResult.error.message,
    );
  }

  if (activeSubscriptionsResult.error) {
    console.warn(
      `Could not fetch active billing subscriptions for user ${userId}:`,
      activeSubscriptionsResult.error.message,
    );
  }

  // Prefer the subscription that owns the balance, so an old cancellation
  // cannot hide the current subscription's payment recovery state.
  const row = subscriptionResult.data?.find(
    (subscription) => subscription.dodo_subscription_id === creditsResult.data?.dodo_subscription_id,
  ) ?? subscriptionResult.data?.[0] ?? null;
  const activeDodoRow = selectActiveDodoSubscription((activeSubscriptionsResult.data ?? []).map(
    subscription => ({ ...subscription, plan_key: normalizeSubscriptionPlanKey(subscription.plan_key) }),
  ));
  const activeDodoPlanKey = activeDodoRow
    ? normalizeSubscriptionPlanKey(activeDodoRow.plan_key)
    : "free";
  const dodoPlanKey =
    isPaidBillingPlan(activeDodoPlanKey)
      ? activeDodoPlanKey
      : null;
  const access = resolveBillingAccess({
    complimentaryPlanKey: complimentaryGrant?.planKey ?? null,
    dodoPlanKey,
  });
  const planKey =
    access.accessSource === "free"
      ? normalizeSubscriptionPlanKey(row?.plan_key)
      : access.planKey;
  const status =
    access.accessSource === "free"
      ? normalizeSubscriptionStatus(row?.status)
      : "active";
  const isActive = access.accessSource !== "free";
  const entitlementPlanKey = getSubscriptionEntitlementPlanKey(
    isActive ? planKey : "free",
  );
  const configuredDailyContentPieces = entitlementsResult.data?.find(
    (entitlement) => entitlement.plan_key === entitlementPlanKey,
  )?.daily_trending_limit;

  if (entitlementsResult.error) {
    console.warn(
      `Could not fetch subscription entitlements for user ${userId}:`,
      entitlementsResult.error.message,
    );
  }

  const base = resolveSubscriptionEntitlements(
    planKey,
    isActive,
    userId,
    access.accessSource === "complimentary"
      ? complimentaryGrant?.updatedAt
      : activeDodoRow?.last_event_at ?? row?.last_event_at,
    configuredDailyContentPieces,
    access.accessSource,
    Boolean(dodoPlanKey) || ["on_hold", "paused"].includes(row?.status ?? ""),
  );
  const complimentaryCreditsResult =
    access.accessSource === "complimentary" && complimentaryGrant
      ? await db
          .from("complimentary_plan_credit_balances")
          .select("credit_limit,period_end,period_start,reserved_credits,used_credits")
          .eq("grant_id", complimentaryGrant.id)
          .maybeSingle()
      : null;

  if (complimentaryCreditsResult?.error) {
    if (options?.strict) throw new Error("ENTITLEMENTS_UNAVAILABLE");
    console.error(
      `Could not load complimentary credit balance for user ${userId}:`,
      complimentaryCreditsResult.error.message,
    );
  }

  const creditBalance =
    access.accessSource === "complimentary"
      ? complimentaryCreditsResult?.data
      : creditsResult.data;
  if (options?.strict && base.isActive && !creditBalance) {
    throw new Error("ENTITLEMENTS_UNAVAILABLE");
  }
  // MCP reads must not roll the billing row forward. The reservation RPC will
  // perform the actual rollover when the user next starts a generation.
  const previewExpiredCycle = options?.refreshCredits === false &&
    access.accessSource === "dodo" &&
    Boolean(creditBalance?.period_end) &&
    Date.parse(creditBalance!.period_end) <= Date.now();
  const creditLimit = Math.max(
    0,
    previewExpiredCycle ? base.sharedMonthlyCredits
      : toInteger(creditBalance?.credit_limit, base.sharedMonthlyCredits),
  );
  const creditsUsed = previewExpiredCycle ? 0 : Math.max(0, toInteger(creditBalance?.used_credits));
  const creditsReserved = Math.max(
    0,
    previewExpiredCycle ? 0 : toInteger(creditBalance?.reserved_credits),
  );

  let freeGenerationCredits = emptyFreeGenerationCredits();
  if (!base.isActive) {
    // Read-only clients must inspect an existing allowance without granting one.
    // Website callers retain the normal initialization behavior by default.
    const readOnlyFreeCredits = options?.initializeFreeCredits === false;
    const freeResult = readOnlyFreeCredits
      ? await db.from("free_generation_credit_balances")
          .select("credit_limit,reserved_credits,used_credits")
          .eq("user_id", userId)
          .maybeSingle()
      : await db.rpc("ensure_free_generation_credit_balance", { p_user_id: userId });
    const storedFreeBalance = freeResult.data as {
      credit_limit: number; reserved_credits: number; used_credits: number;
    } | null;
    const freeBalance = readOnlyFreeCredits
      ? storedFreeBalance && {
          granted: storedFreeBalance.credit_limit,
          remaining: storedFreeBalance.credit_limit - storedFreeBalance.reserved_credits - storedFreeBalance.used_credits,
          reserved: storedFreeBalance.reserved_credits,
          used: storedFreeBalance.used_credits,
        }
      : freeResult.data as FreeGenerationCredits | null;
    const missingReadOnlyBalance = readOnlyFreeCredits && !freeResult.error && freeResult.data === null;
    const valid = Boolean(freeBalance) &&
      [freeBalance!.granted, freeBalance!.remaining, freeBalance!.reserved, freeBalance!.used].every(
        (amount) => Number.isInteger(amount) && amount >= 0,
      ) && freeBalance!.remaining + freeBalance!.reserved + freeBalance!.used === freeBalance!.granted;
    if (freeResult.error || (!valid && !missingReadOnlyBalance)) {
      if (options?.strict) throw new Error("ENTITLEMENTS_UNAVAILABLE");
      console.warn("Could not load one-time generation credits.");
    } else if (freeBalance) {
      // Free accounts have no spendable AI credits. Keep reserved and used
      // amounts so an in-flight job can still settle.
      freeGenerationCredits = { ...freeBalance, remaining: 0 };
    }
  }

  return {
    ...base,
    billingInterval:
      activeDodoRow?.billing_interval === "monthly" ||
      activeDodoRow?.billing_interval === "yearly"
        ? activeDodoRow.billing_interval
        : null,
    cancelAtPeriodEnd: Boolean(activeDodoRow?.cancel_at_period_end),
    connectedInstagramAccounts: Math.max(0, accountsResult.count ?? 0),
    creditsRemaining: base.isActive
      ? Math.max(creditLimit - creditsUsed - creditsReserved, 0)
      : freeGenerationCredits.remaining,
    creditsReserved: base.isActive ? creditsReserved : freeGenerationCredits.reserved,
    creditsUsed: base.isActive ? creditsUsed : freeGenerationCredits.used,
    freeGenerationCredits,
    currentPeriodEnd:
      access.accessSource === "complimentary"
        ? creditBalance?.period_end ?? null
        : activeDodoRow?.current_period_end ?? row?.current_period_end ?? null,
    currentPeriodStart:
      access.accessSource === "complimentary"
        ? creditBalance?.period_start ?? null
        : activeDodoRow?.current_period_start ?? row?.current_period_start ?? null,
    dailyContentPieces: base.isActive
      ? base.dailyContentPieces
      : trialResult.dailyContentPieces,
    sharedMonthlyCredits: base.isActive ? creditLimit : 0,
    status,
    trial: trialResult,
  };
}

/** Checkout needs billing ownership, not dashboard entitlements or credit grants. */
export async function getBillingCheckoutAccount(userId: string) {
  if (!userId.trim()) throw new Error("BILLING_ACCOUNT_UNAVAILABLE");
  const db = getClient();
  const [recent, active, balance, customerId] = await Promise.all([
    db.from("billing_subscriptions")
      .select("dodo_subscription_id,dodo_customer_id,plan_key,status")
      .eq("user_id", userId)
      .order("last_event_at", { ascending: false })
      .limit(10),
    db.from("billing_subscriptions")
      .select("dodo_subscription_id,dodo_customer_id,plan_key,status")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("last_event_at", { ascending: false })
      .limit(10),
    db.from("billing_credit_balances")
      .select("dodo_subscription_id")
      .eq("user_id", userId)
      .maybeSingle(),
    getBillingCustomerId(userId),
  ]);
  if (recent.error || active.error || balance.error) {
    throw new Error("BILLING_ACCOUNT_UNAVAILABLE");
  }
  // Match getUserSubscription: an older cancellation must not hide the
  // current balance owner's held/paused subscription or another active plan.
  // Terminal "failed" initial checkouts must NOT lock users into the portal —
  // Dodo requires starting a new checkout session after a failed initial attempt.
  const row = recent.data?.find(
    subscription => subscription.dodo_subscription_id === balance.data?.dodo_subscription_id,
  ) ?? recent.data?.[0] ?? null;
  const activeSubscription = selectActiveDodoSubscription((active.data ?? []).map(
    subscription => ({ ...subscription, plan_key: normalizeSubscriptionPlanKey(subscription.plan_key) }),
  ));
  const fallbackCustomerId =
    (typeof activeSubscription?.dodo_customer_id === "string" && activeSubscription.dodo_customer_id.trim()) ||
    (typeof row?.dodo_customer_id === "string" && row.dodo_customer_id.trim()) ||
    null;
  return {
    customerId: customerId ?? fallbackCustomerId,
    isDodoManaged: Boolean(activeSubscription) || ["on_hold", "paused"].includes(row?.status ?? ""),
  };
}

export async function getBillingCustomerId(userId: string) {
  const { data, error } = await getClient()
    .from("billing_customers")
    .select("dodo_customer_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load billing customer: ${error.message}`);
  }

  return typeof data?.dodo_customer_id === "string"
    ? data.dodo_customer_id
    : null;
}

export async function processDodoSubscriptionEvent(
  input: DodoSubscriptionEventInput,
) {
  const { data, error } = await getClient().rpc(
    "apply_dodo_subscription_event",
    {
      p_billing_interval: input.billingInterval,
      p_cancel_at_period_end: input.cancelAtPeriodEnd,
      p_cancelled_at: input.cancelledAt,
      p_customer_email: input.customerEmail,
      p_customer_id: input.customerId,
      p_event_timestamp: input.eventTimestamp,
      p_event_type: input.eventType,
      p_metadata: input.metadata,
      p_payload: input.payload,
      p_period_end: input.periodEnd,
      p_period_start: input.periodStart,
      p_plan_key: input.planKey,
      p_product_id: input.productId,
      p_status: input.status,
      p_subscription_id: input.subscriptionId,
      p_user_id: input.userId,
      p_webhook_id: input.webhookId,
    },
  );

  if (error) {
    throw new Error(`Could not apply Dodo subscription event: ${error.message}`);
  }

  return data;
}

export async function recordIgnoredDodoWebhookEvent(params: {
  eventTimestamp: string;
  eventType: string;
  payload: Record<string, unknown>;
  reason: string;
  webhookId: string;
}) {
  const { error } = await getClient().rpc("record_ignored_dodo_webhook_event", {
    p_event_timestamp: params.eventTimestamp,
    p_event_type: params.eventType,
    p_payload: params.payload,
    p_reason: params.reason,
    p_webhook_id: params.webhookId,
  });

  if (error) {
    throw new Error(`Could not record ignored Dodo webhook: ${error.message}`);
  }
}

export async function resolveDodoWebhookUserId(params: {
  customerId?: string | null;
  subscriptionId?: string | null;
}): Promise<string | null> {
  const db = getClient();
  const subscriptionId = params.subscriptionId?.trim() || "";
  if (subscriptionId) {
    const { data, error } = await db
      .from("billing_subscriptions")
      .select("user_id")
      .eq("dodo_subscription_id", subscriptionId)
      .maybeSingle();
    if (!error && typeof data?.user_id === "string" && data.user_id.trim()) {
      return data.user_id.trim();
    }
  }

  const customerId = params.customerId?.trim() || "";
  if (customerId) {
    const { data, error } = await db
      .from("billing_customers")
      .select("user_id")
      .eq("dodo_customer_id", customerId)
      .maybeSingle();
    if (!error && typeof data?.user_id === "string" && data.user_id.trim()) {
      return data.user_id.trim();
    }
  }

  return null;
}

export async function recordFailedDodoWebhookEvent(params: {
  errorMessage: string;
  eventTimestamp: string;
  eventType: string;
  payload: Record<string, unknown>;
  webhookId: string;
}) {
  try {
    // Runs outside the rolled-back apply_dodo_subscription_event transaction so
    // webhook processing failures remain visible for diagnostics without
    // preventing future Dodo retries (which update or retry 'failed' rows).
    await getClient()
      .from("billing_webhook_events")
      .upsert(
        {
          error_message: params.errorMessage.slice(0, 1000),
          event_timestamp: params.eventTimestamp,
          event_type: params.eventType,
          payload: params.payload,
          processed_at: null,
          status: "failed",
          webhook_id: params.webhookId,
        },
        { onConflict: "webhook_id" },
      );
  } catch (recordError) {
    console.error("Could not persist failed Dodo webhook event:", {
      error: recordError instanceof Error ? recordError.message : "Unknown error",
      webhookId: params.webhookId,
    });
  }
}

export async function reserveBillingCredits(params: {
  amount: number;
  freeVideoPassContext?: FreeVideoPassReservationContext;
  idempotencyKey: string;
  /** Shown instead of the generic credits message when the account has no
   * active plan and the workflow is excluded from the free video pass. */
  insufficientPlanMessage?: string;
  jobType: string;
  userId: string;
}) {
  const subscription = await getUserSubscription(params.userId, {
    strict: true,
    initializeFreeCredits: false,
    refreshCredits: false,
  });
  if (!subscription.isActive) {
    if (
      params.freeVideoPassContext &&
      (params.jobType === "generate_image" ||
        params.jobType === "generate_hook_video")
    ) {
      try {
        return await reserveFreeVideoPassCredits({
          amount: params.amount,
          context: params.freeVideoPassContext,
          idempotencyKey: params.idempotencyKey,
          jobType: params.jobType,
          userId: params.userId,
        });
      } catch (error) {
        if (error instanceof FreeVideoPassError) {
          throw new BillingAccessError(error.message, error.status);
        }
        throw error;
      }
    }
    throw new BillingAccessError(
      params.insufficientPlanMessage ??
        "You do not have enough AI credits for this generation.",
    );
  }
  const { data, error } = await getClient().rpc("reserve_billing_credits", {
    p_amount: params.amount,
    p_idempotency_key: params.idempotencyKey,
    p_job_type: params.jobType,
    p_user_id: params.userId,
  });

  if (error) {
    const normalized = error.message.toLowerCase();

    if (normalized.includes("insufficient_billing_credits")) {
      throw new BillingAccessError(
        "You do not have enough AI credits for this generation.",
      );
    }

    if (normalized.includes("paid_subscription_required")) {
      throw new BillingAccessError(
        "An active Starter or Growth subscription is required.",
      );
    }

    if (normalized.includes("billing_credit_reservation_released") ||
      normalized.includes("billing_credit_idempotency_conflict")) {
      throw new BillingAccessError("This generation request has already been settled. Start a new request.", 409);
    }

    throw new Error(`Could not reserve billing credits: ${error.message}`);
  }

  return data;
}

export async function releaseBillingCredits(params: {
  idempotencyKey: string;
  userId: string;
}) {
  const { error } = await getClient().rpc(
    "settle_billing_credit_reservation",
    {
      p_background_job_id: null,
      p_commit: false,
      p_idempotency_key: params.idempotencyKey,
      p_user_id: params.userId,
    },
  );

  if (error) {
    throw new Error(`Could not release billing credits: ${error.message}`);
  }
}

export async function deliverBillingUsageForJob(jobId: string): Promise<"delivered" | "skipped" | "deferred"> {
  const db = getClient();
  const { data, error } = await db
    .from("billing_usage_outbox")
    .select(
      "attempt_count,credit_cost,dodo_customer_id,event_id,generation_kind,next_attempt_at,occurred_at,status,user_id",
    )
    .eq("background_job_id", jobId)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load billing usage event: ${error.message}`);
  }

  if (
    !data ||
    ["delivered", "skipped"].includes(data.status) ||
    toInteger(data.attempt_count) >= MAX_BILLING_USAGE_ATTEMPTS ||
    isFutureTimestamp(data.next_attempt_at)
  ) {
    return "deferred";
  }

  const eventName =
    data.generation_kind === "video"
      ? process.env.DODO_VIDEO_USAGE_EVENT_NAME?.trim() ||
        "video.generation"
      : process.env.DODO_IMAGE_USAGE_EVENT_NAME?.trim() ||
        "image.generation";

  try {
    await ingestDodoUsageEvent({
      customerId: data.dodo_customer_id,
      eventId: data.event_id,
      eventName,
      metadata: {
        credits_cost: toInteger(data.credit_cost),
        generation_kind: data.generation_kind,
        job_id: jobId,
        occurred_at: data.occurred_at,
        user_id: data.user_id,
      },
      timestamp: data.occurred_at,
    });

    const attemptedAt = new Date().toISOString();
    const { error: updateError } = await db
      .from("billing_usage_outbox")
      .update({
        attempt_count: toInteger(data.attempt_count) + 1,
        delivered_at: attemptedAt,
        last_attempt_at: attemptedAt,
        last_error: null,
        next_attempt_at: null,
        status: "delivered",
        updated_at: attemptedAt,
      })
      .eq("event_id", data.event_id);

    if (updateError) {
      throw new Error(`Could not mark Dodo usage as delivered: ${updateError.message}`);
    }
    return "delivered";
  } catch (usageError) {
    const rejected = usageError instanceof DodoUsageRejectedError;
    const attemptCount = toInteger(data.attempt_count) + 1;
    const attemptedAt = new Date();
    const nextAttemptAt =
      rejected || attemptCount >= MAX_BILLING_USAGE_ATTEMPTS
        ? null
        : new Date(
            attemptedAt.getTime() + getBillingUsageRetryDelayMs(attemptCount),
          ).toISOString();
    const { error: updateError } = await db
      .from("billing_usage_outbox")
      .update({
        attempt_count: attemptCount,
        last_attempt_at: attemptedAt.toISOString(),
        last_error:
          usageError instanceof Error
            ? usageError.message.slice(0, 1000)
            : "Dodo usage delivery failed.",
        next_attempt_at: nextAttemptAt,
        status: rejected ? "skipped" : "failed",
        updated_at: attemptedAt.toISOString(),
      })
      .eq("event_id", data.event_id);

    if (updateError) {
      console.error("Could not record Dodo usage delivery failure:", {
        error: updateError.message,
        eventId: data.event_id,
      });
    }

    if (updateError) throw new Error(`Could not record usage outcome: ${updateError.message}`);
    if (rejected) return "skipped";
    throw usageError;
  }
}

export async function flushPendingBillingUsageEvents(limit = 50) {
  const db = getClient();
  const boundedLimit = Math.max(1, Math.min(Math.trunc(limit), 100));
  const { data, error } = await db
    .from("billing_usage_outbox")
    .select("background_job_id,event_id")
    .in("status", ["pending", "failed"])
    .lt("attempt_count", MAX_BILLING_USAGE_ATTEMPTS)
    .lte("next_attempt_at", new Date().toISOString())
    .order("created_at", { ascending: true })
    .limit(boundedLimit);

  if (error) throw new Error(`Could not load pending billing usage: ${error.message}`);

  const result = { delivered: 0, failed: 0, skipped: 0, deferred: 0, inspected: 0 };
  const startedAt = Date.now();
  const events = data ?? [];
  // Bound each run to the scheduler's 60-second request deadline.
  for (let index = 0; index < events.length; index += 4) {
    if (Date.now() - startedAt >= 25_000) {
      result.deferred += events.length - index;
      break;
    }
    await Promise.all(events.slice(index, index + 4).map(async (event) => {
      result.inspected += 1;
      try {
        const outcome = await deliverBillingUsageForJob(event.background_job_id);
        result[outcome] += 1;
      } catch (usageError) {
        result.failed += 1;
        console.error("Pending Dodo usage delivery failed:", {
          error: usageError instanceof Error ? usageError.message : "Usage delivery failed.",
          eventId: event.event_id,
        });
      }
    }));
  }
  return result;
}

export function getGenerationCreditCost(kind: "image"): number;
export function getGenerationCreditCost(
  kind: "video",
  durationSeconds: number,
  model?: string,
): number;
export function getGenerationCreditCost(
  kind: "image" | "video",
  durationSeconds?: number,
  model?: string,
) {
  if (kind === "video") {
    if (durationSeconds === undefined) {
      throw new Error("Video credit calculation requires durationSeconds.");
    }

    return calculateVideoGenerationCreditCost(
      durationSeconds,
      getVideoModelCreditsPerSecond(model),
    );
  }

  return getConfiguredPositiveInteger(
    "BILLING_IMAGE_GENERATION_CREDITS",
    DEFAULT_IMAGE_GENERATION_CREDITS,
  );
}

export function getVideoGenerationCreditsPerSecond() {
  // The advertised rate and admission charge share one policy. Historical
  // environment overrides must not silently charge a different amount.
  return DEFAULT_VIDEO_GENERATION_CREDITS_PER_SECOND;
}

function getConfiguredPositiveInteger(name: string, fallback: number) {
  const configured = Number.parseInt(process.env[name] ?? "", 10);

  return Number.isFinite(configured) && configured > 0 ? configured : fallback;
}

function normalizeSubscriptionStatus(value: unknown): BillingSubscriptionStatus {
  switch (value) {
    case "active":
    case "cancelled":
    case "expired":
    case "failed":
    case "on_hold":
    case "paused":
    case "pending":
      return value;
    default:
      return "free";
  }
}

function toInteger(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.trunc(value)
    : fallback;
}

function isFutureTimestamp(value: unknown) {
  if (typeof value !== "string") return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp > Date.now();
}
