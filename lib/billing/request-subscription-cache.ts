import type { UserSubscriptionInfo } from "./subscription-db";

// WeakMap keyed by the verified per-request user object so distinct routes
// and helpers within the same request can reuse the loaded subscription
// without ever leaking state across requests or bypassing token checks.
const requestUserSubscriptions = new WeakMap<object, UserSubscriptionInfo>();

export function rememberRequestUserSubscription(
  user: object,
  subscription: UserSubscriptionInfo,
) {
  requestUserSubscriptions.set(user, subscription);
}

export function getRequestUserSubscription(
  user: object,
): UserSubscriptionInfo | null {
  return requestUserSubscriptions.get(user) ?? null;
}
