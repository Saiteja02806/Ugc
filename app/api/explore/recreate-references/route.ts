import { NextResponse } from "next/server";

import { isPaidBillingPlan } from "@/lib/billing/policy";
import { getUserSubscription } from "@/lib/billing/subscription-db";
import * as recreateCatalog from "@/lib/explore/recreate-catalog";
import { RECREATE_FORMATS, type RecreateFormat } from "@/lib/explore/recreate-types";
import { buildFreeReferencePreviewPayload } from "@/lib/explore/video-reference-feed";
import {
  FirebaseAuthRequestError,
  requireFirebaseUser,
} from "@/lib/firebase/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  let user: { uid: string };
  try {
    user = await requireFirebaseUser(request);
  } catch (error) {
    const status = error instanceof FirebaseAuthRequestError ? error.status : 500;
    if (!(error instanceof FirebaseAuthRequestError)) {
      console.error("Could not verify Recreate access:", error);
    }
    return json({
      message: status === 401 ? "Sign in before opening Recreate." : "Could not verify your access.",
      ok: false,
    }, status);
  }

  const formatParam = new URL(request.url).searchParams.get("format");
  const format =
    formatParam === "hook" || formatParam === "wall_text" || formatParam === "slideshow"
      ? formatParam
      : null;
  const [allItems, detectedProductFit, subscription] = await Promise.all([
    typeof recreateCatalog.getUnifiedRecreateReferences === "function"
      ? recreateCatalog.getUnifiedRecreateReferences()
      : Promise.resolve(recreateCatalog.getRecreateReferences()),
    typeof recreateCatalog.detectUserExploreProductFit === "function"
      ? recreateCatalog.detectUserExploreProductFit(user.uid)
      : Promise.resolve(null),
    getUserSubscription(user.uid, {
      strict: false,
      refreshCredits: false,
      initializeFreeCredits: false,
      includeTrial: false,
    }).catch(() => null),
  ]);
  const unlimited = Boolean(
    subscription?.isActive && isPaidBillingPlan(subscription.planKey),
  );
  const formatsToServe: readonly RecreateFormat[] = format ? [format] : RECREATE_FORMATS;
  const lockedByFormat: Partial<Record<RecreateFormat, boolean>> = {};
  const servedItems = formatsToServe.flatMap((candidateFormat) => {
    const forFormat = allItems.filter((item) => item.format === candidateFormat);
    const payload = buildFreeReferencePreviewPayload(forFormat, {
      format: candidateFormat,
      unlimited,
      detectedProductFit,
    });
    lockedByFormat[candidateFormat] = payload.hasLockedReferences;
    return payload.items;
  });
  const hasLockedReferences = Object.values(lockedByFormat).some(Boolean);
  const archivedHookItems =
    unlimited && (!format || format === "hook")
      ? recreateCatalog.getArchivedHookReferences()
      : [];

  return json({
    items: servedItems,
    archivedHookItems,
    detectedProductFit,
    hasLockedReferences,
    lockedByFormat,
    ok: true,
  });
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
