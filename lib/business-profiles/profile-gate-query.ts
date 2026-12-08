"use client";

import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { ReadDeadlineError, withReadDeadline } from "@/lib/http/read-deadline";

export const BUSINESS_PROFILE_GATE_STALE_TIME_MS = 30 * 60 * 1_000;
export const BUSINESS_PROFILE_GATE_GC_TIME_MS = 60 * 60 * 1_000;

export type BusinessProfileGateResult = {
  onboardingComplete: boolean;
};

export class BusinessProfileGateError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "BusinessProfileGateError";
  }
}

export function canRetainBusinessProfileGate(data: BusinessProfileGateResult | undefined, error: unknown) {
  return data?.onboardingComplete === true && (
    error instanceof ReadDeadlineError ||
    (error instanceof BusinessProfileGateError && (error.status === 429 || error.status >= 500))
  );
}

export function getBusinessProfileGateQueryKey(userId: string) {
  return ["business-profile-gate", userId] as const;
}

export async function fetchBusinessProfileGate(
  ownerId: string,
  signal?: AbortSignal,
): Promise<BusinessProfileGateResult> {
  return withReadDeadline(async bounded => {
  const requestProfile = async (forceRefresh: boolean) => {
    const token = await getCurrentUserIdToken(ownerId, forceRefresh);
    bounded.throwIfAborted();

    if (!token) {
      throw new Error("Could not verify your sign-in session.");
    }

    return fetch("/api/business-profile", {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
      signal: bounded,
    }).catch(error => {
      bounded.throwIfAborted();
      if (error instanceof TypeError) throw new BusinessProfileGateError("Check your connection, then try again.", 503);
      throw error;
    });
  };

  let response = await requestProfile(false);
  if (response.status === 401) {
    response = await requestProfile(true);
  }
  const data = (await response.json().catch(() => null)) as {
    message?: string;
    ok?: boolean;
    profile?: { onboardingComplete?: boolean } | null;
  } | null;

  if (!response.ok || !data?.ok) {
    throw new BusinessProfileGateError(data?.message ?? "Could not verify your business profile.", response.ok ? 502 : response.status);
  }

  return {
    onboardingComplete: data.profile?.onboardingComplete === true,
  };
  }, signal);
}

type PostSignInGateQueryClient = {
  fetchQuery: <T>(options: {
    gcTime: number;
    queryFn: (context: { signal: AbortSignal }) => Promise<T>;
    queryKey: readonly unknown[];
    staleTime: number;
  }) => Promise<T>;
};

/**
 * Resolve the immediate post-sign-in route for a verified user before leaving
 * `/sign-in` or `/verify-email` so un-onboarded accounts go straight to
 * `/onboarding` without landing on `/explore` first. Also warms the shared
 * React Query gate cache for 30 minutes so onboarded users open `/explore` and
 * workflows with zero extra profile-gate roundtrip. Explicit paid checkout
 * continuation destinations (`/pricing?...`) pass through untouched.
 */
export async function resolvePostSignInPath(
  queryClient: PostSignInGateQueryClient | null | undefined,
  userId: string,
  fallbackPath: string,
): Promise<string> {
  if (fallbackPath !== "/explore") {
    return fallbackPath;
  }

  try {
    const gate = queryClient
      ? await queryClient.fetchQuery({
          gcTime: BUSINESS_PROFILE_GATE_GC_TIME_MS,
          queryFn: ({ signal }) => fetchBusinessProfileGate(userId, signal),
          queryKey: getBusinessProfileGateQueryKey(userId),
          staleTime: BUSINESS_PROFILE_GATE_STALE_TIME_MS,
        })
      : await fetchBusinessProfileGate(userId);
    return gate.onboardingComplete ? fallbackPath : "/onboarding";
  } catch {
    return fallbackPath;
  }
}
