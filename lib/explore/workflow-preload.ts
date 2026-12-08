"use client";

import type { QueryClient } from "@tanstack/react-query";
import {
  BUSINESS_PROFILE_GATE_GC_TIME_MS,
  BUSINESS_PROFILE_GATE_STALE_TIME_MS,
  fetchBusinessProfileGate,
  getBusinessProfileGateQueryKey,
} from "@/lib/business-profiles/profile-gate-query";
import {
  AUDIO_BOOTSTRAP_GC_TIME_MS,
  AUDIO_BOOTSTRAP_STALE_TIME_MS,
  fetchTalkingHeadVoiceBootstrap,
  getTalkingHeadVoiceBootstrapQueryKey,
} from "@/lib/audio/bootstrap-query";
import { fetchRecreateReferences } from "@/lib/explore/reference-catalog-client";
import { fetchTalkingHeadReferences } from "@/lib/explore/talking-head-reference-client";

export type PreloadWorkflow = "explore_home" | "slideshow" | "hook" | "wall_text" | "talking_head" | "character";
export type PreloadComposerWorkflow = Exclude<PreloadWorkflow, "explore_home">;

export function getPreloadWorkflow(destination: string | null): PreloadWorkflow | null {
  if (!destination) return null;
  const normalized = destination === "/" ? "/" : destination.replace(/\/$/, "");
  switch (normalized) {
    case "/":
    case "/explore":
      return "explore_home";
    case "/explore/slideshows":
      return "slideshow";
    case "/explore/hook-video":
      return "hook";
    case "/explore/wall-of-text":
      return "wall_text";
    case "/explore/create-hook":
    case "/explore/cutout":
      return "talking_head";
    case "/explore/build-character":
      return "character";
    default:
      return null;
  }
}

/** Read-only preparation. It neither renders a guarded page nor admits generation. */
export async function preloadExploreWorkflow({
  destination, localPreview, loading, user, queryClient, loadComposer,
}: {
  destination: string | null;
  localPreview: boolean;
  loading: boolean;
  user: { uid: string; emailVerified: boolean } | null;
  queryClient: QueryClient;
  loadComposer(workflow: PreloadComposerWorkflow): Promise<unknown>;
}) {
  const workflow = getPreloadWorkflow(destination);
  if (!workflow || localPreview || loading || !user?.emailVerified) return;
  const ownerId = user.uid;
  const tasks: Promise<unknown>[] = [
    // Match the mounted consumers exactly: React Query shares fresh and in-flight
    // reads. A failed speculative read remains retryable on normal navigation.
    queryClient.prefetchQuery({
      queryKey: getBusinessProfileGateQueryKey(ownerId),
      queryFn: ({ signal }) => fetchBusinessProfileGate(ownerId, signal),
      staleTime: BUSINESS_PROFILE_GATE_STALE_TIME_MS,
      gcTime: BUSINESS_PROFILE_GATE_GC_TIME_MS,
      retry: false,
    }),
  ];

  if (workflow === "slideshow" || workflow === "hook" || workflow === "wall_text") {
    tasks.push(
      queryClient.prefetchQuery({
        queryKey: ["recreate-references", 4, ownerId, workflow],
        queryFn: ({ signal }) => fetchRecreateReferences(signal, ownerId, workflow),
        staleTime: 30 * 60_000,
        gcTime: 60 * 60_000,
        retry: false,
      }),
    );
  } else if (workflow === "talking_head") {
    tasks.push(
      queryClient.prefetchQuery({
        queryKey: ["talking-head-references", ownerId],
        queryFn: ({ signal }) => fetchTalkingHeadReferences(signal, ownerId),
        staleTime: 30 * 60_000,
        gcTime: 60 * 60_000,
        retry: false,
      }),
      queryClient.prefetchQuery({
        queryKey: getTalkingHeadVoiceBootstrapQueryKey(ownerId, 0),
        queryFn: ({ signal }) => fetchTalkingHeadVoiceBootstrap(ownerId, { signal }),
        staleTime: AUDIO_BOOTSTRAP_STALE_TIME_MS,
        gcTime: AUDIO_BOOTSTRAP_GC_TIME_MS,
        retry: false,
      }),
    );
  }

  if (workflow !== "explore_home") {
    // Queue this independently; a module failure must not suppress any data read.
    tasks.push(Promise.resolve().then(() => loadComposer(workflow)));
  }

  await Promise.allSettled(tasks);
}
