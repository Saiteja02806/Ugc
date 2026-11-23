import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workspace = readFileSync(
  new URL("../../components/trending/trending-workspace.tsx", import.meta.url),
  "utf8",
);

test("retries a timed out or transient Trending feed request without relying on a reload", () => {
  assert.match(workspace, /readTrendingFeed<CarouselHistoryResponse>\(\s*userId, feedSearchParams, controller.signal/);
  assert.match(workspace, /error instanceof ReadDeadlineError/);
  assert.match(
    workspace,
    /error instanceof TrendingFeedRequestError[\s\S]*?: error instanceof TypeError/,
  );
  assert.match(
    workspace,
    /if \(retryable\) \{[\s\S]*?scheduleFeedRefresh\([\s\S]*?getSmartPreparingPollInterval/,
  );
  assert.match(
    workspace,
    /if \(shouldPollTrendingFeed\(\{[\s\S]*upgradeRequired: data\.upgradeRequired[\s\S]*scheduleFeedRefresh/,
  );
  assert.match(workspace, /if \(attemptCount <= 10\) return 10_000/);
  assert.match(workspace, /return 10_000/);
});

test("shows generation progress instead of caught-up while daily slots remain pending", () => {
  assert.match(
    workspace,
    /setTrendingFeedProgress\(nextFeedProgress\)/,
  );
  assert.match(
    workspace,
    /pendingSlotCount=\{trendingFeedProgress\?\.pendingSlotCount \?\? 0\}/,
  );
  assert.match(
    workspace,
    /!retainingReviewShell[\s\S]*!showSkeleton[\s\S]*items\.length === 0[\s\S]*\(preparing \|\| pendingSlotCount > 0\)[\s\S]*TrendingPreparingEmptyState/,
  );
  assert.match(
    workspace,
    /\) : pendingSlotCount > 0 \? \([\s\S]*TrendingPreparingEmptyState[\s\S]*TrendingReadyEmptyState/,
  );
  assert.match(workspace, /const preparationState = useContext\(TrendingPreparationContext\)/);
  assert.match(workspace, /getTrendingPreparationCopy\(preparationState\)/);
  assert.match(workspace, /preparationState: data\.feed\.preparationState/);
  assert.match(workspace, /<EmptyTitle>\{copy\.title\}<\/EmptyTitle>/);
  assert.match(
    workspace,
    /remainingCount > 0[\s\S]*TrendingIncompleteEmptyState/,
  );
  assert.match(
    workspace,
    /remainingCount: Math\.max\(current\.remainingCount - 1, 0\)/,
  );
  assert.match(
    workspace,
    /data\.feed\.remainingCount - pendingLocalDecisionCount/,
  );
});

test("offers a user-initiated retry when only part of the visible feed failed", () => {
  assert.match(
    workspace,
    /retryFailedFeedRef\.current = Boolean\(trendingFeedFailure\)/,
  );
  assert.match(
    workspace,
    /aria-label="Retry missing Trending content"[\s\S]*Retry missing/,
  );
});

test("shows a neutral paused state and stops the generation spinner when an existing free-trial feed requires an upgrade", () => {
  assert.match(workspace, /upgradeRequired\?: boolean/);
  assert.match(
    workspace,
    /setTrendingUpgradeRequired\(Boolean\(data\.upgradeRequired\)\)/,
  );
  assert.match(
    workspace,
    /items\.length === 0 && upgradeRequired[\s\S]*TrendingPausedEmptyState/,
  );
  assert.match(
    workspace,
    /\) : upgradeRequired \? \([\s\S]*TrendingPausedEmptyState[\s\S]*\) : pendingSlotCount > 0/,
  );
  assert.match(workspace, /Daily content is paused/);
  // The upgrade marketing line was removed per user decision, 2026-11-12:
  // the free-trial-ended screen no longer renders "Upgrade to generate..."
  // or a View plans link, and the component no longer exists at all.
  assert.doesNotMatch(workspace, /Upgrade to generate the remaining daily content pieces/);
  assert.doesNotMatch(workspace, /View plans/);
  assert.doesNotMatch(workspace, /TrendingUpgradeRequiredEmptyState/);
});

test("a held automatic-generation account sees the paused state instead of an endless spinner", () => {
  const server = readFileSync(
    new URL("./unified-daily-feed.ts", import.meta.url),
    "utf8",
  );
  // Both the not-yet-prepared and the existing-pack feed responses expose it.
  assert.equal(
    (server.match(/generationPaused: isAutomaticCarouselGenerationPaused\(/g) ?? []).length,
    2,
  );
  assert.match(workspace, /generationPaused\?: boolean/);
  assert.match(workspace, /setTrendingGenerationPaused\(Boolean\(data\.generationPaused\)\)/);
  assert.match(
    workspace,
    /items\.length === 0 && generationPaused[\s\S]*TrendingPausedEmptyState/,
  );
  assert.match(
    workspace,
    /shouldPollTrendingFeed\(\{\s*generationPaused: Boolean\(data\.generationPaused\)/,
  );
  // Accounts that already hold ready content keep seeing it while generation
  // is held: the paused branch only applies to an empty pack.
  assert.match(workspace, /retainingReviewShell[\s\S]*items\.length === 0 && generationPaused/);
});
