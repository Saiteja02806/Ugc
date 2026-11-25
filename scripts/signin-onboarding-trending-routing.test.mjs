import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";

let mockToken = "test-id-token";
let mockGateResponse = { ok: true, status: 200, body: { ok: true, profile: null } };
let fetchCallCount = 0;

mock.module("@/lib/firebase/auth", {
  namedExports: {
    getCurrentUserIdToken: async () => mockToken,
  },
});

const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url) === "/api/business-profile") {
    fetchCallCount += 1;
    return new Response(JSON.stringify(mockGateResponse.body), {
      status: mockGateResponse.status,
      headers: { "Content-Type": "application/json" },
    });
  }
  return originalFetch(url, init);
};

const {
  getBusinessProfileGateQueryKey,
  resolvePostSignInPath,
} = await import("../lib/business-profiles/profile-gate-query.ts");

function createMockQueryClient() {
  const cache = new Map();
  return {
    cache,
    async fetchQuery({ queryKey, queryFn }) {
      const key = JSON.stringify(queryKey);
      if (cache.has(key)) return cache.get(key);
      const controller = new AbortController();
      const result = await queryFn({ signal: controller.signal });
      cache.set(key, result);
      return result;
    },
  };
}

test("resolvePostSignInPath routes un-onboarded verified users straight to /onboarding without visiting /explore", async () => {
  fetchCallCount = 0;
  mockGateResponse = { ok: true, status: 200, body: { ok: true, profile: null } };
  const qc = createMockQueryClient();

  const path = await resolvePostSignInPath(qc, "user-new", "/explore");
  assert.equal(path, "/onboarding");
  assert.equal(fetchCallCount, 1);
  assert.deepEqual(
    qc.cache.get(JSON.stringify(getBusinessProfileGateQueryKey("user-new"))),
    { onboardingComplete: false },
  );
});

test("resolvePostSignInPath routes onboarded users straight to /explore and warms the profile gate cache", async () => {
  fetchCallCount = 0;
  mockGateResponse = {
    ok: true,
    status: 200,
    body: { ok: true, profile: { onboardingComplete: true } },
  };
  const qc = createMockQueryClient();

  const first = await resolvePostSignInPath(qc, "user-ready", "/explore");
  const second = await resolvePostSignInPath(qc, "user-ready", "/explore");
  assert.equal(first, "/explore");
  assert.equal(second, "/explore");
  assert.equal(fetchCallCount, 1, "second check reuses warmed React Query cache");
});

test("resolvePostSignInPath preserves paid checkout continuation paths and degrades safely on transient failures", async () => {
  fetchCallCount = 0;
  const qc = createMockQueryClient();

  const checkoutPath = await resolvePostSignInPath(
    qc,
    "user-checkout",
    "/pricing?checkout=continue&plan=starter",
  );
  assert.equal(checkoutPath, "/pricing?checkout=continue&plan=starter");
  assert.equal(fetchCallCount, 0, "checkout continuation bypasses workspace onboarding fetch");

  mockGateResponse = { ok: false, status: 503, body: { ok: false, message: "Temporarily unavailable" } };
  const fallback = await resolvePostSignInPath(qc, "user-flaky", "/explore");
  assert.equal(fallback, "/explore");
});

test("all post-sign-in flows resolve onboarding before navigating and Google prevents redirect races", () => {
  for (const relPath of [
    "components/auth/email-auth-form.tsx",
    "components/auth/google-sign-in-button.tsx",
    "components/auth/google-auth-redirect-handler.tsx",
    "app/sign-in/page.tsx",
    "app/verify-email/page.tsx",
  ]) {
    const src = readFileSync(new URL(`../${relPath}`, import.meta.url), "utf8");
    assert.match(src, /resolvePostSignInPath/, `${relPath} must check onboarding before routing to /explore`);
  }

  const picker = readFileSync(new URL("../components/auth/auth-method-picker.tsx", import.meta.url), "utf8");
  assert.match(picker, /<GoogleSignInButton[\s\S]*onAuthFlowStart=\{onAuthFlowStart\}/);

  const authGuard = readFileSync(new URL("../components/auth/auth-guard.tsx", import.meta.url), "utf8");
  assert.match(authGuard, /if \(!requireAuthentication\) \{[\s\S]*profileGateQuery\.isPending[\s\S]*onboardingComplete === false[\s\S]*if \(profileGateFailed\)[\s\S]*<ProfileGateErrorState/);

  const boundary = readFileSync(new URL("../components/layout/workspace-route-boundary.tsx", import.meta.url), "utf8");
  assert.match(boundary, /requiresSignedInOnboarding =[\s\S]*route\.access === "profile"[\s\S]*route\.activeKey === "explore"[\s\S]*route\.activeKey === "avatars"[\s\S]*route\.activeKey === "audio-generation"/);
  assert.match(boundary, /requireBusinessProfile=\{requiresSignedInOnboarding\}/);

  const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  assert.match(layout, /<JobQueryProvider>[\s\S]*<GoogleAuthRedirectHandler \/>[\s\S]*<\/JobQueryProvider>/);
});

test("Trending /dashboard is completely hidden and all onboarding/workspace redirects target /explore", () => {
  const dashboardPage = readFileSync(new URL("../app/dashboard/page.tsx", import.meta.url), "utf8");
  assert.match(dashboardPage, /redirect\("\/explore"\)/);
  assert.doesNotMatch(dashboardPage, /TrendingScreenAccess|TrendingWorkspace/);

  const sidebar = readFileSync(new URL("../components/layout/app-sidebar.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(sidebar, /label: "Trending"|href: "\/dashboard"/);

  for (const relPath of [
    "components/business-profiles/background-business-onboarding.tsx",
    "components/business-profiles/business-profile-onboarding.tsx",
    "components/pricing/pricing-card.tsx",
    "components/pricing/pricing-page.tsx",
    "components/settings/settings-workspace.tsx",
    "app/error.tsx",
    "app/not-found.tsx",
  ]) {
    const src = readFileSync(new URL(`../${relPath}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /["']\/dashboard["']/, `${relPath} must not redirect or link to /dashboard`);
  }
});
