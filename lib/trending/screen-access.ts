type TrendingScreenIdentity = {
  email?: string | null;
  emailVerified?: boolean | null;
};

/**
 * Trending screen is disabled for all accounts (including existing users and
 * `vtu19403@veltech.edu.in`).
 *
 * 24 November 2026, explicit user request: hide Trending in navigation and
 * redirect `/dashboard` to `/explore` without mounting `TrendingWorkspace` or
 * running any Trending background workers.
 */
export function canViewTrendingScreen(
  _identity: TrendingScreenIdentity | null | undefined,
) {
  void _identity;
  return false;
}
