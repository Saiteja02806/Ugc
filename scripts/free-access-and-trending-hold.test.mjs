import assert from "node:assert/strict";
import { mock, test } from "node:test";

process.env.GCP_STORAGE_BUCKET = process.env.GCP_STORAGE_BUCKET || "fixture-bucket";
process.env.GCP_STORAGE_PUBLIC_BASE_URL = process.env.GCP_STORAGE_PUBLIC_BASE_URL || "https://storage.googleapis.com/fixture-bucket";

// End-to-end verification for:
// 1. requirePaidExploreRemixUser (blocks free accounts with 402; allows paid plans;
//    allows Free Video Pass link holders ONLY when allowFreeVideoPass: true)
// 2. GET /api/explore/recreate-references & GET /api/explore/talking-head-references
//    (enforces 6-item cap per format/variant + strips sourceUrl/instagramUrl for free users)
// 3. Trending hold (stops paid_trending_prebuild dispatch, daily replenishment sweep,
//    and screen visibility for ALL accounts including vtu19403@veltech.edu.in)

let mockUser = { uid: "free-user", email: "free@example.test", emailVerified: true };
let mockSub = {
  isActive: false,
  planKey: "free",
  freeGenerationCredits: { granted: 0 },
  freeVideoPass: null,
};
let prebuildJobLookupCalls = 0;
let sweepClaimCalls = 0;

class FirebaseAuthRequestError extends Error {
  constructor(message, status = 401) {
    super(message);
    this.status = status;
  }
}

mock.module("@/lib/firebase/server-auth", {
  namedExports: {
    FirebaseAuthRequestError,
    requireFirebaseUser: async () => {
      if (!mockUser) throw new FirebaseAuthRequestError("Sign in required.", 401);
      return mockUser;
    },
  },
});

mock.module("@/lib/billing/subscription-db", {
  namedExports: {
    getUserSubscription: async () => mockSub,
  },
});

mock.module("@/lib/jobs/background-jobs", {
  namedExports: {
    getBackgroundJobByIdempotencyKey: async () => {
      prebuildJobLookupCalls++;
      return { id: "unexpected-prebuild-job" };
    },
  },
});

mock.module("@/lib/jobs/background-job-service", {
  namedExports: {
    dispatchQueuedBackgroundJobForRecovery: async () => {
      throw new Error("Trending prebuild must not dispatch while paused");
    },
  },
});

mock.module("@/lib/trending/daily-replenishment-sweep-state", {
  namedExports: {
    claimDailyCarouselReplenishmentCycle: async () => {
      sweepClaimCalls++;
      throw new Error("Daily replenishment sweep must not claim cycles while paused");
    },
    advanceDailyCarouselReplenishmentCycle: async () => {
      throw new Error("Daily replenishment sweep must not advance cycles while paused");
    },
  },
});

mock.module("@/lib/business-profiles/db", {
  namedExports: {
    getBusinessProfileForUser: async () => null,
    listBusinessProfilesForDailyReplenishment: async () => {
      throw new Error("Daily replenishment sweep must not query profiles while paused");
    },
  },
});

mock.module("@/lib/trending/unified-daily-feed", {
  namedExports: {
    ensureUnifiedTrendingDailyFeed: async () => {
      throw new Error("Trending feed generation must not run while paused");
    },
  },
});

mock.module("@/lib/trending/slideshow-automation-service", {
  namedExports: {
    sweepActiveSlideshowAutomationForUser: async () => {
      throw new Error("Slideshow automation sweep must not run while paused");
    },
  },
});

mock.module("@/lib/trending/hook-video-feature", {
  namedExports: { areTrendingHookVideosEnabled: () => true },
});

mock.module("@/lib/trending/wall-text-access", {
  namedExports: { isWallTextEnabled: () => true },
});

mock.module("@/lib/billing/free-trial", {
  namedExports: { FreeTrialAccessError: class FreeTrialAccessError extends Error {} },
});

const { requirePaidExploreRemixUser } = await import("../lib/ai-studio/server-access.ts");
const { dispatchPaidTrendingPrebuild } = await import("../lib/billing/paid-trending-prebuild-dispatch.ts");
const { replenishTrendingCarouselFeedCyclePage } = await import("../lib/trending/daily-replenishment-sweep.ts");
const { canViewTrendingScreen } = await import("../lib/trending/screen-access.ts");
const {
  CAROUSEL_GENERATION_PILOT_USER_ID,
  isAutomaticCarouselGenerationPaused,
  isAutomaticTrendingGenerationPaused,
} = await import("../lib/carousel/generation-hold.ts");
const recreateRoute = await import("../app/api/explore/recreate-references/route.ts");
const talkingHeadRoute = await import("../app/api/explore/talking-head-references/route.ts");
const { getReferenceSource } = await import("../lib/explore/reference-source-link.ts");

test("requirePaidExploreRemixUser blocks regular free users with 402, allows paid plans, and scopes Free Video Pass only to allowed formats", async () => {
  mockUser = { uid: "free-user", email: "free@example.test", emailVerified: true };
  mockSub = { isActive: false, planKey: "free", freeGenerationCredits: { granted: 0 }, freeVideoPass: null };

  // Regular free user: blocked everywhere (both allowFreeVideoPass false and true)
  await assert.rejects(
    requirePaidExploreRemixUser(new Request("https://app.test"), { allowFreeVideoPass: false }),
    (err) => err instanceof FirebaseAuthRequestError && err.status === 402,
  );
  await assert.rejects(
    requirePaidExploreRemixUser(new Request("https://app.test"), { allowFreeVideoPass: true }),
    (err) => err instanceof FirebaseAuthRequestError && err.status === 402,
  );

  // Free Video Pass holder: allowed on Hook/Wall/Slideshow (allowFreeVideoPass: true), blocked on Talking Head/Cutout (false)
  mockSub = {
    isActive: false,
    planKey: "free",
    freeGenerationCredits: { granted: 0 },
    freeVideoPass: { available: true, status: "available" },
  };
  await assert.rejects(
    requirePaidExploreRemixUser(new Request("https://app.test"), { allowFreeVideoPass: false }),
    (err) => err instanceof FirebaseAuthRequestError && err.status === 402,
  );
  const passUser = await requirePaidExploreRemixUser(new Request("https://app.test"), { allowFreeVideoPass: true });
  assert.equal(passUser.uid, "free-user");

  // Active paid plan: allowed everywhere
  for (const planKey of ["starter", "growth", "startup"]) {
    mockSub = { isActive: true, planKey, freeGenerationCredits: { granted: 0 }, freeVideoPass: null };
    const paidUser = await requirePaidExploreRemixUser(new Request("https://app.test"), { allowFreeVideoPass: false });
    assert.equal(paidUser.uid, "free-user");
  }
});

test("GET /api/explore/recreate-references enforces 6-card cap per format, hides archived items, and strips raw sourceUrl/instagramUrl for free users", async () => {
  mockUser = { uid: "free-user", email: "free@example.test", emailVerified: true };
  mockSub = {
    isActive: false,
    planKey: "free",
    freeGenerationCredits: { granted: 0 },
    freeVideoPass: { available: true, status: "available" },
  };

  for (const format of ["hook", "wall_text", "slideshow"]) {
    const res = await recreateRoute.GET(new Request(`https://app.test/api/explore/recreate-references?format=${format}`));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(body.items.length <= 6, `${format} must return at most 6 free teaser items, got ${body.items.length}`);
    assert.deepEqual(body.archivedHookItems, [], "free users never receive archived hook items");
    for (const item of body.items) {
      assert.equal(item.sourceUrl, undefined, `${format}:${item.id} must not expose raw sourceUrl to free user`);
      assert.equal(item.instagramUrl, undefined, `${format}:${item.id} must not expose raw instagramUrl to free user`);
      if (item.sourceLocked) {
        const src = getReferenceSource(item);
        assert.ok(src && src.url === "" && src.locked === true, "locked source retains platform metadata with empty URL");
      }
    }
  }

  // Paid user receives full catalog and real sourceUrls
  mockSub = { isActive: true, planKey: "starter", freeGenerationCredits: { granted: 0 }, freeVideoPass: null };
  const paidRes = await recreateRoute.GET(new Request("https://app.test/api/explore/recreate-references?format=hook"));
  assert.equal(paidRes.status, 200);
  const paidBody = await paidRes.json();
  assert.ok(paidBody.items.length > 6, "paid users receive the full hook catalog");
  assert.equal(paidBody.hasLockedReferences, false);
  assert.ok(paidBody.items.some((item) => typeof item.sourceUrl === "string" && item.sourceUrl.startsWith("https://")));
});

test("GET /api/explore/talking-head-references caps free users to 6 per variant and strips raw sourceUrls", async () => {
  mockUser = { uid: "free-user", email: "free@example.test", emailVerified: true };
  mockSub = { isActive: false, planKey: "free", freeGenerationCredits: { granted: 0 }, freeVideoPass: null };
  const freeRes = await talkingHeadRoute.GET(new Request("https://app.test/api/explore/talking-head-references"));
  assert.equal(freeRes.status, 200);
  const freeBody = await freeRes.json();
  const talkingItems = freeBody.items.filter((i) => i.workflowRecipe !== "cutout_avatar");
  const cutoutItems = freeBody.items.filter((i) => i.workflowRecipe === "cutout_avatar");
  assert.ok(talkingItems.length <= 6);
  assert.ok(cutoutItems.length <= 6);
  assert.equal(freeBody.lockedByVariant.talking_head, true);
  for (const item of freeBody.items) {
    assert.equal(item.sourceUrl, undefined);
    assert.equal(item.instagramUrl, undefined);
  }
});

test("Trending screen, paid prebuild dispatch, and daily replenishment sweep are completely stopped for all accounts including vtu19403@veltech.edu.in", async () => {
  const prev = process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED;
  delete process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED;
  try {
    assert.equal(canViewTrendingScreen({ email: "vtu19403@veltech.edu.in", emailVerified: true }), false);
    assert.equal(canViewTrendingScreen({ email: "existing-user@example.com", emailVerified: true }), false);
    assert.equal(isAutomaticCarouselGenerationPaused(undefined, CAROUSEL_GENERATION_PILOT_USER_ID), true);
    assert.equal(isAutomaticTrendingGenerationPaused(undefined, CAROUSEL_GENERATION_PILOT_USER_ID), true);

    prebuildJobLookupCalls = 0;
    await dispatchPaidTrendingPrebuild({
      periodStart: "2026-11-24T00:00:00Z",
      planKey: "starter",
      subscriptionId: "sub-pilot",
      userId: CAROUSEL_GENERATION_PILOT_USER_ID,
    });
    assert.equal(prebuildJobLookupCalls, 0, "paid Trending prebuild must not look up or dispatch jobs while paused");

    sweepClaimCalls = 0;
    const sweep = await replenishTrendingCarouselFeedCyclePage({
      limit: 5,
      requestedCycleId: "2026-11-24T00:00:00.000Z",
    });
    assert.equal(sweep.cycleStatus, "paused");
    assert.equal(sweep.processedCount, 0);
    assert.equal(sweep.hasMore, false);
    assert.equal(sweepClaimCalls, 0, "replenishment sweep must not touch DB while paused");
  } finally {
    if (prev === undefined) delete process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED;
    else process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED = prev;
  }
});
