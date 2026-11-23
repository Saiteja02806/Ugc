type TrendingScreenIdentity = {
  email?: string | null;
  emailVerified?: boolean | null;
};

/**
 * Trending is available to every signed-in account.
 *
 * 20 November 2026, explicit user request: this supersedes the temporary
 * single-owner pilot allowlist recorded in EXPLORE_CONTEXT.md on the same date.
 * Only the screen gate is opened here.
 * Automatic content generation stays governed by
 * `lib/carousel/generation-hold.ts` (app) and
 * `worker/src/lib/trending-format-policy.ts` (worker), and daily volume stays
 * governed by the account's Trending entitlement. This function must never be
 * used as a generation, quota or billing authorization.
 */
export function canViewTrendingScreen(
  identity: TrendingScreenIdentity | null | undefined,
) {
  return Boolean(identity?.email?.trim());
}
