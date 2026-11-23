"use client";

import { useEffect, useRef, useState } from "react";
import { fetchAIStudioMediaAsset } from "@/lib/ai-studio/media-client";
import type { AIStudioReferenceMedia } from "@/lib/ai-studio/reference-media-upload";
import {
  readRecentPersonPhotos,
  recentPersonPhotosKey,
  serializeRecentPersonPhotos,
} from "@/lib/explore/recent-person-photos";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";

/**
 * Restores the user's most recently chosen influencer photo(s) for 1-click Hook
 * Motion Control, verifying ownership afresh via GET before displaying.
 * Never re-inserts photos after an explicit user edit or removal.
 */
export function useRecentInfluencerPhotos(
  ownerId: string | null | undefined,
  enabled: boolean,
  hasPhotos: boolean,
  apply: (photos: AIStudioReferenceMedia[]) => void,
) {
  const [pending, setPending] = useState(false);
  const applyRef = useRef(apply);
  const restoredForOwnerRef = useRef<string | null>(null);
  const explicitEditRef = useRef(false);
  useEffect(() => {
    applyRef.current = apply;
  }, [apply]);

  useEffect(() => {
    if (!ownerId) {
      restoredForOwnerRef.current = null;
      explicitEditRef.current = false;
      return;
    }
    if (
      !enabled ||
      hasPhotos ||
      explicitEditRef.current ||
      restoredForOwnerRef.current === ownerId
    ) {
      return;
    }
    restoredForOwnerRef.current = ownerId;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(recentPersonPhotosKey(ownerId));
    } catch {
      return;
    }
    const ids = readRecentPersonPhotos(raw, ownerId);
    if (!ids.length) return;

    const controller = new AbortController();
    void (async () => {
      setPending(true);
      try {
        const token = await getCurrentUserIdToken(ownerId);
        if (!token || controller.signal.aborted) return;
        const settled = await Promise.allSettled(
          ids.map(async (id) => {
            const asset = await fetchAIStudioMediaAsset(id, token, {
              signal: controller.signal,
            });
            if (
              asset.id !== id ||
              asset.status !== "ready" ||
              !["image", "influencer"].includes(asset.collection) ||
              !["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(asset.mimeType)
            ) {
              throw new Error("Unavailable photo");
            }
            return { kind: "image" as const, asset };
          }),
        );
        if (controller.signal.aborted || explicitEditRef.current) return;
        const verified: AIStudioReferenceMedia[] = [];
        for (const item of settled) {
          if (item.status === "fulfilled") {
            verified.push(item.value);
          }
        }
        if (verified.length) {
          applyRef.current(verified);
        }
      } catch {
        // Non-blocking convenience preference: fail silent and let the user pick a photo.
      } finally {
        if (!controller.signal.aborted) setPending(false);
      }
    })();
    return () => controller.abort();
  }, [ownerId, enabled, hasPhotos]);

  function remember(photos: AIStudioReferenceMedia[]) {
    explicitEditRef.current = true;
    if (!ownerId) return;
    try {
      localStorage.setItem(
        recentPersonPhotosKey(ownerId),
        serializeRecentPersonPhotos(
          ownerId,
          photos.slice(0, 5).map((photo) => photo.asset.id),
        ),
      );
    } catch {
      // Browser storage can be unavailable; selection still works in-memory.
    }
  }

  return { pending, remember };
}
