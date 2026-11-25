"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchAIStudioMediaAsset } from "@/lib/ai-studio/media-client";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import type { MediaAsset } from "@/lib/media/types";
import type { ExploreImageOverlay, ExploreTimelineBlock } from "@/worker/src/lib/explore-finishing-contract";

/** Resolves and caches owned extra block/overlay MediaAssets across reloads. */
export function useWorkflowExtraAssets({
  ownerId,
  enabled,
  blocks,
  imageOverlays,
}: {
  ownerId: string | null;
  enabled: boolean;
  blocks?: readonly ExploreTimelineBlock[];
  imageOverlays?: readonly ExploreImageOverlay[];
}) {
  const [assetsById, setAssetsById] = useState<Record<string, MediaAsset>>({});
  const inFlight = useRef<Set<string>>(new Set());

  const neededIds = useMemo(() => {
    const ids = new Set<string>();
    for (const block of blocks ?? []) {
      if (block.kind === "video" || block.kind === "image") ids.add(block.assetId);
    }
    for (const overlay of imageOverlays ?? []) {
      ids.add(overlay.assetId);
    }
    return [...ids];
  }, [blocks, imageOverlays]);

  const registerAsset = useCallback((asset: MediaAsset) => {
    setAssetsById(previous => (previous[asset.id]?.url === asset.url ? previous : { ...previous, [asset.id]: asset }));
  }, []);

  useEffect(() => {
    if (!enabled || !ownerId || !neededIds.length) return;
    const missing = neededIds.filter(id => !assetsById[id] && !inFlight.current.has(id));
    if (!missing.length) return;
    let stopped = false;
    const controller = new AbortController();
    for (const id of missing) inFlight.current.add(id);
    void (async () => {
      try {
        const token = await getCurrentUserIdToken(ownerId);
        if (!token || stopped) return;
        const settled = await Promise.allSettled(
          missing.map(id => fetchAIStudioMediaAsset(id, token, { signal: controller.signal })),
        );
        if (stopped) return;
        const fetched: Record<string, MediaAsset> = {};
        for (const result of settled) {
          if (result.status === "fulfilled" && result.value.status === "ready") {
            fetched[result.value.id] = result.value;
          }
        }
        if (Object.keys(fetched).length) {
          setAssetsById(previous => ({ ...previous, ...fetched }));
        }
      } finally {
        for (const id of missing) inFlight.current.delete(id);
      }
    })();
    return () => {
      stopped = true;
      controller.abort();
    };
  }, [enabled, ownerId, neededIds, assetsById]);

  return { assetsById, registerAsset };
}
