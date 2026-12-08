import { isPaidBillingPlan } from "@/lib/billing/policy";
import { getUserSubscription } from "@/lib/billing/subscription-db";
import * as talkingHeadCatalog from "@/lib/explore/talking-head-reference-catalog";
import { visibleTalkingHeadReferences } from "@/lib/explore/talking-head-reference";
import {
  buildFreeReferencePreviewPayload,
  getTalkingHeadReferenceFormatTag,
} from "@/lib/explore/video-reference-feed";
import { FirebaseAuthRequestError, requireFirebaseUser } from "@/lib/firebase/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const user = await requireFirebaseUser(request);
    const [rawItems, detectedProductFit, subscription] = await Promise.all([
      typeof talkingHeadCatalog.getUnifiedTalkingHeadReferences === "function"
        ? talkingHeadCatalog.getUnifiedTalkingHeadReferences()
        : Promise.resolve(talkingHeadCatalog.getTalkingHeadReferences()),
      typeof talkingHeadCatalog.detectUserExploreProductFit === "function"
        ? talkingHeadCatalog.detectUserExploreProductFit(user.uid)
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
    if (unlimited) {
      return Response.json(
        {
          ok: true,
          items: rawItems,
          detectedProductFit,
          hasLockedReferences: false,
          lockedByVariant: { talking_head: false, cutout: false },
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const visible = visibleTalkingHeadReferences(rawItems);
    const cutoutItems = visible.filter((item) => item.workflowRecipe === "cutout_avatar");
    const talkingHeadItems = visible.filter((item) => item.workflowRecipe !== "cutout_avatar");
    const talkingHeadPayload = buildFreeReferencePreviewPayload(talkingHeadItems, {
      format: "hook",
      unlimited: false,
      detectedProductFit,
      ensureFormatCoverage: getTalkingHeadReferenceFormatTag,
    });
    const cutoutPayload = buildFreeReferencePreviewPayload(cutoutItems, {
      format: "hook",
      unlimited: false,
      detectedProductFit,
      lockAllMedia: true,
    });
    const lockedByVariant = {
      talking_head: talkingHeadPayload.hasLockedReferences,
      cutout: cutoutPayload.hasLockedReferences,
    };
    return Response.json(
      {
        ok: true,
        items: [...talkingHeadPayload.items, ...cutoutPayload.items],
        detectedProductFit,
        hasLockedReferences: lockedByVariant.talking_head || lockedByVariant.cutout,
        lockedByVariant,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      { ok: false, error: "Sign in to browse talking-head references." },
      { status: error instanceof FirebaseAuthRequestError ? error.status : 500 },
    );
  }
}
