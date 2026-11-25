"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { useAuth } from "@/contexts/auth-context";
import { resolvePostSignInPath } from "@/lib/business-profiles/profile-gate-query";
import { consumeGoogleRedirectPending, trackGoogleRedirectAccountCreated } from "@/lib/firebase/auth";
import { getPostSignInDestination } from "@/lib/billing/purchase-intent";

export function GoogleAuthRedirectHandler() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { loading, user } = useAuth();
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current || loading || !user) {
      return;
    }

    if (!consumeGoogleRedirectPending()) {
      return;
    }

    handledRef.current = true;
    void trackGoogleRedirectAccountCreated();
    if (user.emailVerified && window.location.pathname === "/oauth/authorize") {
      // Firebase returns to the page that started redirect sign-in. Keep the
      // OAuth request and consent screen instead of sending the user home.
      return;
    }
    if (!user.emailVerified) {
      router.replace("/verify-email");
      return;
    }
    const destination = window.location.pathname === "/sign-in"
      ? getPostSignInDestination(new URLSearchParams(window.location.search)) : "/explore";
    void resolvePostSignInPath(queryClient, user.uid, destination).then((nextPath) => {
      router.replace(nextPath);
    });
  }, [loading, queryClient, router, user]);

  return null;
}
