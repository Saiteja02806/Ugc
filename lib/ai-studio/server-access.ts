import "server-only";

import { isPaidBillingPlan } from "@/lib/billing/policy";
import { rememberRequestUserSubscription } from "@/lib/billing/request-subscription-cache";
import { getUserSubscription } from "@/lib/billing/subscription-db";
import {
  FirebaseAuthRequestError,
  requireFirebaseUser,
  type VerifiedFirebaseUser,
} from "@/lib/firebase/server-auth";

const PRO_ACCESS_MESSAGE =
  "Your free generation credits have been used. Choose Starter or Growth for more AI credits.";
const PAID_REMIX_ACCESS_MESSAGE =
  "Upgrade to a paid plan to remix scripts and copy for your business.";

export async function isAIStudioProUser(user: VerifiedFirebaseUser) {
  const subscription = await getUserSubscription(user.uid, {
    strict: true,
    refreshCredits: false,
    initializeFreeCredits: false,
    includeTrial: false,
  });
  rememberRequestUserSubscription(user, subscription);

  // "isPro" is the existing client capability flag for Explore and AI Studio
  // routes. A free account can open those routes, and generation still requires
  // a paid credit balance.
  return subscription.isActive || subscription.planKey === "free" || subscription.freeGenerationCredits.granted > 0;
}

export async function requireAIStudioProUser(request: Request) {
  const user = await requireFirebaseUser(request);

  if (!(await isAIStudioProUser(user))) {
    throw new FirebaseAuthRequestError(PRO_ACCESS_MESSAGE, 403);
  }

  return user;
}

/**
 * Authoritative billing guard for Explore OpenAI text/script remix mutations.
 * Regular free accounts are blocked before any database claim or LLM call.
 * Free Video Pass link holders remain allowed only where the pass applies
 * (Hook, Text on screen, Slideshow), never Talking Head or Cutout.
 */
export async function requirePaidExploreRemixUser(
  request: Request,
  options: { allowFreeVideoPass?: boolean } = {},
) {
  const user = await requireFirebaseUser(request);
  const subscription = await getUserSubscription(user.uid, { strict: true });
  const hasPaidPlan =
    subscription.isActive && isPaidBillingPlan(subscription.planKey);
  const hasFreeVideoPass =
    options.allowFreeVideoPass === true &&
    Boolean(
      subscription.freeVideoPass?.available ||
        subscription.freeVideoPass?.status === "reserved",
    );

  if (!hasPaidPlan && !hasFreeVideoPass) {
    throw new FirebaseAuthRequestError(PAID_REMIX_ACCESS_MESSAGE, 402);
  }

  return user;
}
