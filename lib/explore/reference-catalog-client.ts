"use client";

import type { RecreateFormat, RecreateReference } from "@/lib/explore/recreate-types";
import { recordDetectedProductFit, recordLockedReferenceFeeds } from "@/lib/explore/product-fit-client-store";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { withReadDeadline } from "@/lib/http/read-deadline";

type RecreateReferencesResponse =
  | {
      items: RecreateReference[];
      archivedHookItems?: RecreateReference[];
      detectedProductFit?: "mobile_app" | "web_saas" | null;
      hasLockedReferences?: boolean;
      lockedByFormat?: Partial<Record<RecreateFormat, boolean>>;
      ok: true;
    }
  | { message?: string; ok?: false };

export async function fetchRecreateReferences(
  signal?: AbortSignal,
  ownerId?: string,
  format?: RecreateFormat,
): Promise<RecreateReference[]> {
  return withReadDeadline(async bounded => {
    const token = await getCurrentUserIdToken(ownerId);
    bounded.throwIfAborted();
    if (!token) throw new Error("Sign in before opening Recreate.");
    const url = format
      ? `/api/explore/recreate-references?format=${encodeURIComponent(format)}`
      : "/api/explore/recreate-references";
    const response = await fetch(url, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
      signal: bounded,
    });
    const data = await response.json().catch(() => null) as RecreateReferencesResponse | null;
    if (!response.ok || data?.ok !== true || !("items" in data) || !Array.isArray(data.items)) throw new Error(data && "message" in data && typeof data.message === "string" ? data.message : "Could not load references.");
    recordDetectedProductFit(ownerId, data.detectedProductFit);
    if (data.lockedByFormat) {
      recordLockedReferenceFeeds(ownerId, data.lockedByFormat);
    } else if (format && typeof data.hasLockedReferences === "boolean") {
      recordLockedReferenceFeeds(ownerId, { [format]: data.hasLockedReferences });
    }
    return [...data.items, ...(data.archivedHookItems ?? [])];
  }, signal);
}
