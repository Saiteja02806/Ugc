"use client";

/* eslint-disable @next/next/no-img-element */
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Film, Flame, Headphones, ImageIcon, MoreHorizontal, Pause, Play, Plus, RefreshCw, Scissors, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import scrollbars from "@/components/ui/quiet-scrollbar.module.css";
import { fetchInfluencerPhotoLibrary } from "@/lib/characters/photo-library-client";
import { mergeCharacterHistoryPages } from "@/lib/characters/history";
import { fetchFormatReferenceImages } from "@/lib/explore/format-reference-images";
import { isWorkflowSourceVideo } from "@/lib/explore/workflow-source-video";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { withReadDeadline } from "@/lib/http/read-deadline";
import { imageLibraryRequest } from "@/lib/media/image-library-client";
import { imagePickerThumbnailUrl, REFERENCE_IMAGE_STALE_MS } from "@/lib/media/image-picker";
import { isLibraryMusic } from "@/lib/media/music-library";
import type { MediaAsset } from "@/lib/media/types";
import type { AudioAsset, AudioHistory } from "@/lib/audio/types";
import { cn } from "@/lib/utils";
import styles from "@/components/explore/explore-studio-shell.module.css";

export type ExploreLibraryTabId = "viral" | "results" | "photos" | "videos" | "audio";

/** UGC-UI-20261209-TH-EDIT-TAB-AND-MORE: an in-panel workspace tab (desktop Talking Head Step 2). */
export type ExploreLibraryEditTab = {
  label: string;
  active: boolean;
  onSelect: () => void;
  /** Receives the always-mounted pane element the workflow portals its Step 2 card into. */
  attachPane: (element: HTMLDivElement | null) => void;
};

export function ExploreLibraryRail({
  ownerId,
  localPreview = false,
  activeTab: controlledTab,
  onTabChange,
  defaultTab,
  viralContent,
  viralLabel = "Viral",
  resultsContent,
  resultsLabel = "Your videos",
  resultsCount,
  headerExtra,
  onSelectPhoto,
  photoActionLabel = "Use photo",
  onSelectVideo,
  videoActionLabel = "Use video",
  onSelectDemoVideo,
  canSelectDemoVideo,
  demoActionLabel = "+ Demo",
  onSelectAudio,
  audioActionLabel = "Use audio",
  hidePhotosTab = false,
  hideVideosTab = false,
  hideAudioTab = false,
  drawerMode = "all",
  editTab,
  collapseSecondaryTabs = false,
}: {
  ownerId: string | null;
  localPreview?: boolean;
  activeTab?: ExploreLibraryTabId;
  onTabChange?: (tab: ExploreLibraryTabId) => void;
  defaultTab?: ExploreLibraryTabId;
  viralContent?: ReactNode;
  viralLabel?: string;
  resultsContent?: ReactNode;
  resultsLabel?: string;
  resultsCount?: number;
  headerExtra?: ReactNode;
  onSelectPhoto?: (photo: { id: string; url: string; title: string; kind: "influencer" | "upload"; asset?: MediaAsset }) => void;
  photoActionLabel?: string;
  onSelectVideo?: (asset: MediaAsset) => void;
  videoActionLabel?: string;
  onSelectDemoVideo?: (asset: MediaAsset) => void;
  canSelectDemoVideo?: (asset: MediaAsset) => boolean;
  demoActionLabel?: string;
  onSelectAudio?: (audio: { id: string; title: string; url?: string; kind: "voiceover" | "music"; asset?: MediaAsset }) => void;
  audioActionLabel?: string;
  hidePhotosTab?: boolean;
  hideVideosTab?: boolean;
  hideAudioTab?: boolean;
  /** When "viral", shows only viral inspiration (no personal tabs); when "library", shows only user assets/generations (no Viral tab). */
  drawerMode?: "viral" | "library" | "all";
  editTab?: ExploreLibraryEditTab;
  /** Moves Your videos, My photos, Saved clips and Audio into a "More" menu beside the primary tabs. */
  collapseSecondaryTabs?: boolean;
}) {
  const initialTab: ExploreLibraryTabId =
    defaultTab ?? (viralContent ? "viral" : resultsContent ? "results" : "photos");
  const [uncontrolledTab, setUncontrolledTab] = useState<ExploreLibraryTabId>(initialTab);
  const [videoFilter, setVideoFilter] = useState<"all" | "generated" | "demos">("all");
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const tab = controlledTab ?? uncontrolledTab;
  const setTab = (next: ExploreLibraryTabId) => {
    onTabChange?.(next);
    if (controlledTab === undefined) setUncontrolledTab(next);
  };

  useEffect(() => {
    return () => {
      audioElRef.current?.pause();
      audioElRef.current = null;
    };
  }, []);

  const showViralTab = drawerMode !== "library" && Boolean(viralContent);
  const showLibraryTabs = drawerMode !== "viral";
  const effectiveTab: ExploreLibraryTabId =
    drawerMode === "viral" && viralContent
      ? "viral"
      : drawerMode === "library" && tab === "viral"
        ? (resultsContent ? "results" : !hidePhotosTab ? "photos" : !hideVideosTab ? "videos" : "audio")
        : tab;

  // Lazy queries — only fetch when the user actually opens the Photos / Videos / Audio tab.
  const photosEnabled = effectiveTab === "photos" && Boolean(ownerId) && !localPreview;
  const influencersQuery = useInfiniteQuery({
    queryKey: ["hook-influencer-history", ownerId ?? "signed-out"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => fetchInfluencerPhotoLibrary(ownerId!, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: photosEnabled,
    staleTime: 60_000,
    retry: false,
  });
  const uploadsQuery = useQuery({
    queryKey: ["explore-reference-images", ownerId ?? "signed-out", "explore-only-v2"],
    queryFn: ({ signal }) => fetchFormatReferenceImages(ownerId!, signal),
    enabled: photosEnabled,
    staleTime: REFERENCE_IMAGE_STALE_MS,
    retry: false,
  });

  const videosEnabled = effectiveTab === "videos" && Boolean(ownerId) && !localPreview;
  const videosQuery = useQuery<MediaAsset[]>({
    queryKey: ["explore-library-rail-videos", ownerId],
    enabled: videosEnabled,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      withReadDeadline(async (bounded) => {
        const token = await getCurrentUserIdToken(ownerId ?? undefined);
        if (!token) throw new Error("Sign in to view your videos.");
        bounded.throwIfAborted();
        const headers = { Authorization: `Bearer ${token}` };
        const [allRes, demoRes] = await Promise.all([
          fetch("/api/media?collection=video", { cache: "no-store", headers, signal: bounded }).catch(() => null),
          fetch("/api/demo/sources", { cache: "no-store", headers, signal: bounded }).catch(() => null),
        ]);
        const allJson = allRes?.ok ? await allRes.json().catch(() => null) : null;
        const demoJson = demoRes?.ok ? await demoRes.json().catch(() => null) : null;
        const combined = [
          ...(Array.isArray(allJson?.assets) ? allJson.assets : []),
          ...(Array.isArray(demoJson?.assets) ? demoJson.assets : []),
        ].filter((item): item is MediaAsset => isWorkflowSourceVideo(item));
        const seen = new Map<string, MediaAsset>();
        for (const item of combined) {
          if (!seen.has(item.id)) seen.set(item.id, item);
        }
        return [...seen.values()].sort((a, b) => {
          const ta = Date.parse(a.updatedAt || a.createdAt || "") || 0;
          const tb = Date.parse(b.updatedAt || b.createdAt || "") || 0;
          return tb - ta;
        });
      }, signal),
  });

  const audioEnabled = effectiveTab === "audio" && Boolean(ownerId) && !localPreview;
  const savedAudioQuery = useQuery<AudioAsset[]>({
    queryKey: ["explore-saved-audio", ownerId],
    enabled: audioEnabled,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) =>
      withReadDeadline(async (bounded) => {
        const token = await getCurrentUserIdToken(ownerId ?? undefined);
        if (!token) throw new Error("Sign in to view your audio.");
        bounded.throwIfAborted();
        const response = await fetch("/api/audio/history", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
          signal: bounded,
        });
        const value = (await response.json()) as AudioHistory;
        if (!response.ok || !Array.isArray(value.assets)) throw new Error("Could not load saved audio.");
        return value.assets.filter(
          (a) => a.status === "ready" && a.testOnly === false && (a.purpose === "generated" || a.purpose === "exact"),
        );
      }, signal),
  });
  const musicQuery = useQuery<MediaAsset[]>({
    queryKey: ["explore-saved-media-audio", ownerId],
    enabled: audioEnabled,
    staleTime: 30_000,
    retry: false,
    queryFn: async ({ signal }) =>
      (await imageLibraryRequest<{ assets: MediaAsset[] }>(ownerId!, "/api/media?collection=audio&sourceTypes=upload", { signal })).assets.filter(
        isLibraryMusic,
      ),
  });

  const influencerItems = useMemo(() => {
    const pages = influencersQuery.data?.pages ?? [];
    return mergeCharacterHistoryPages(pages)
      .filter((img) => Boolean(img.url))
      .map((img) => ({
        id: img.mediaAssetId || img.jobId,
        url: img.url,
        title: img.prompt?.slice(0, 40) || "Influencer",
        kind: "influencer" as const,
      }));
  }, [influencersQuery.data]);

  const uploadedPhotos = useMemo(
    () =>
      (uploadsQuery.data ?? [])
        .filter((asset) => Boolean(asset.url))
        .map((asset) => ({
          id: asset.id,
          url: asset.url,
          title: asset.title || "Uploaded photo",
          kind: "upload" as const,
          asset,
        })),
    [uploadsQuery.data],
  );

  const filteredVideos = useMemo(() => {
    const items = videosQuery.data ?? [];
    if (videoFilter === "generated") return items.filter((a) => a.sourceType === "generated_video");
    if (videoFilter === "demos") {
      return items.filter(
        (a) => a.sourceType === "demo_upload" || a.sourceType === "edit_export" || a.sourceType === "upload",
      );
    }
    return items;
  }, [videosQuery.data, videoFilter]);

  const toggleAudioPreview = (id: string, url?: string) => {
    if (!url) return;
    if (playingAudioId === id && audioElRef.current) {
      audioElRef.current.pause();
      setPlayingAudioId(null);
      return;
    }
    audioElRef.current?.pause();
    const el = new Audio(url);
    audioElRef.current = el;
    el.onended = () => setPlayingAudioId(null);
    el.onerror = () => setPlayingAudioId(null);
    setPlayingAudioId(id);
    void el.play().catch(() => setPlayingAudioId(null));
  };

  const tabs: Array<{ id: ExploreLibraryTabId; label: string; icon: ReactNode; count?: number }> = [
    ...(showViralTab
      ? [{ id: "viral" as const, label: viralLabel, icon: <Flame className="size-3.5" aria-hidden="true" /> }]
      : []),
    ...(showLibraryTabs && resultsContent
      ? [
          {
            id: "results" as const,
            label: resultsLabel,
            icon: <Sparkles className="size-3.5" aria-hidden="true" />,
            count: resultsCount,
          },
        ]
      : []),
    ...(showLibraryTabs && !hidePhotosTab
      ? [{ id: "photos" as const, label: "My photos", icon: <ImageIcon className="size-3.5" aria-hidden="true" /> }]
      : []),
    ...(showLibraryTabs && !hideVideosTab
      ? [{ id: "videos" as const, label: "Saved clips", icon: <Film className="size-3.5" aria-hidden="true" /> }]
      : []),
    ...(showLibraryTabs && !hideAudioTab
      ? [{ id: "audio" as const, label: "Audio", icon: <Headphones className="size-3.5" aria-hidden="true" /> }]
      : []),
  ];

  // UGC-UI-20261209-TH-EDIT-TAB-AND-MORE: Viral stays a visible tab; personal sections collapse under "More".
  const editActive = Boolean(editTab?.active);
  const attachEditPane = editTab?.attachPane;
  const editPaneLabel = editTab?.label;
  const primaryTabs = collapseSecondaryTabs ? tabs.filter((item) => item.id === "viral") : tabs;
  const moreTabs = collapseSecondaryTabs ? tabs.filter((item) => item.id !== "viral") : [];
  const activeMoreTab = editActive ? undefined : moreTabs.find((item) => item.id === effectiveTab);

  const handleRefresh = () => {
    if (effectiveTab === "photos") {
      void influencersQuery.refetch();
      void uploadsQuery.refetch();
    } else if (effectiveTab === "videos") {
      void videosQuery.refetch();
    } else if (effectiveTab === "audio") {
      void savedAudioQuery.refetch();
      void musicQuery.refetch();
    }
  };

  return (
    <>
      {drawerMode !== "viral" ? (
        <div className={styles.libraryHeader}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
            <div role="tablist" aria-label="Library sections" className={styles.libraryTabs}>
              {primaryTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={!editActive && effectiveTab === item.id}
                  onClick={() => setTab(item.id)}
                  className={styles.libraryTab}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {typeof item.count === "number" && item.count > 0 ? (
                    <span className={styles.libraryTabCount}>{item.count}</span>
                  ) : null}
                </button>
              ))}
              {editTab ? (
                <button
                  type="button"
                  role="tab"
                  data-library-edit-tab
                  aria-selected={editActive}
                  onClick={editTab.onSelect}
                  className={styles.libraryTab}
                >
                  <Scissors className="size-3.5" aria-hidden="true" />
                  <span>{editTab.label}</span>
                </button>
              ) : null}
            </div>
            {moreTabs.length > 0 ? (
              <Popover open={moreOpen} onOpenChange={setMoreOpen}>
                <PopoverTrigger
                  render={
                    <button
                      type="button"
                      data-library-more
                      aria-pressed={Boolean(activeMoreTab)}
                      aria-label={activeMoreTab ? `${activeMoreTab.label}, more library sections` : "More library sections"}
                      className={styles.libraryTab}
                    />
                  }
                >
                  {activeMoreTab ? activeMoreTab.icon : <MoreHorizontal className="size-3.5" aria-hidden="true" />}
                  <span>{activeMoreTab ? activeMoreTab.label : "More"}</span>
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                </PopoverTrigger>
                <PopoverContent align="start" className="w-52 gap-0.5 p-1.5" data-library-more-menu>
                  {moreTabs.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={activeMoreTab?.id === item.id}
                      onClick={() => {
                        setTab(item.id);
                        setMoreOpen(false);
                      }}
                      className="flex min-h-10 items-center gap-2 rounded-md px-2.5 text-left text-sm hover:bg-card-muted focus-visible:outline-2 focus-visible:outline-(--focus)"
                    >
                      {item.icon}
                      <span className="flex-1">{item.label}</span>
                      {typeof item.count === "number" && item.count > 0 ? (
                        <span className={styles.libraryTabCount}>{item.count}</span>
                      ) : null}
                      {activeMoreTab?.id === item.id ? <Check className="size-4 text-primary" aria-hidden="true" /> : null}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>
            ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {editActive ? null : headerExtra}
              {!editActive && (effectiveTab === "photos" || effectiveTab === "videos" || effectiveTab === "audio") ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Refresh ${effectiveTab}`}
                  disabled={!ownerId || localPreview}
                  onClick={handleRefresh}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {editTab ? (
        <div
          ref={attachEditPane}
          role="tabpanel"
          aria-label={editPaneLabel}
          data-library-edit-pane
          data-active={editActive ? "true" : "false"}
          className={cn(scrollbars.surface, styles.libraryEditPane)}
        />
      ) : null}
      <div className={cn(scrollbars.surface, styles.libraryScroll)} data-library-scroll hidden={editActive || undefined}>
        {viralContent ? <div hidden={effectiveTab !== "viral"}>{viralContent}</div> : null}
        {resultsContent ? <div hidden={effectiveTab !== "results"}>{resultsContent}</div> : null}

        {!hidePhotosTab && effectiveTab === "photos" ? (
          !ownerId ? (
            <p className="py-8 text-center text-xs text-muted">Sign in to view your saved influencers and photos.</p>
          ) : influencersQuery.isPending && uploadsQuery.isPending ? (
            <div className="flex items-center justify-center py-10" role="status">
              <LoadingIndicator aria-label="Loading photos" />
            </div>
          ) : influencerItems.length === 0 && uploadedPhotos.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted">
              No saved photos yet. Create an AI influencer or upload a face photo in the workflow.
            </p>
          ) : (
            <div className="space-y-4">
              {influencerItems.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">My Influencers</p>
                  <div className={styles.libraryGrid}>
                    {influencerItems.slice(0, 18).map((item) => (
                      <article key={item.id} className={styles.libraryAssetCard}>
                        <div className={styles.libraryAssetMedia}>
                          <img
                            src={imagePickerThumbnailUrl(item.url)}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                          />
                        </div>
                        <div className={styles.libraryAssetMeta}>
                          <p className={styles.libraryAssetName}>{item.title}</p>
                          {onSelectPhoto ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 w-full text-[11px]"
                              onClick={() => onSelectPhoto(item)}
                            >
                              <Plus className="size-3" aria-hidden="true" />
                              {photoActionLabel}
                            </Button>
                          ) : null}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}

              {uploadedPhotos.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Uploaded photos</p>
                  <div className={styles.libraryGrid}>
                    {uploadedPhotos.slice(0, 18).map((item) => (
                      <article key={item.id} className={styles.libraryAssetCard}>
                        <div className={styles.libraryAssetMedia}>
                          <img
                            src={imagePickerThumbnailUrl(item.url)}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                          />
                        </div>
                        <div className={styles.libraryAssetMeta}>
                          <p className={styles.libraryAssetName}>{item.title}</p>
                          {onSelectPhoto ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 w-full text-[11px]"
                              onClick={() => onSelectPhoto(item)}
                            >
                              <Plus className="size-3" aria-hidden="true" />
                              {photoActionLabel}
                            </Button>
                          ) : null}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )
        ) : null}

        {!hideVideosTab && effectiveTab === "videos" ? (
          !ownerId ? (
            <p className="py-8 text-center text-xs text-muted">Sign in to view your generated clips and saved demos.</p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-1.5" role="group" aria-label="Filter videos">
                {(["all", "generated", "demos"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={videoFilter === f}
                    onClick={() => setVideoFilter(f)}
                    className={cn(
                      "h-7 rounded-full border px-2.5 text-[11px] transition-colors",
                      videoFilter === f
                        ? "border-foreground-strong bg-foreground-strong font-semibold text-background shadow-xs"
                        : "border-border/70 bg-card font-medium text-muted hover:text-foreground",
                    )}
                  >
                    {f === "all" ? "All" : f === "generated" ? "Generated" : "Demos"}
                  </button>
                ))}
              </div>

              {videosQuery.isPending ? (
                <div className="flex items-center justify-center py-10" role="status">
                  <LoadingIndicator aria-label="Loading videos" />
                </div>
              ) : videosQuery.isError ? (
                <p className="py-6 text-center text-xs text-destructive">{videosQuery.error.message}</p>
              ) : filteredVideos.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted">
                  No videos in this view yet. Generate a clip or upload a demo in the workflow.
                </p>
              ) : (
                <div className={styles.libraryGrid}>
                  {filteredVideos.slice(0, 24).map((asset) => (
                    <article key={asset.id} className={styles.libraryAssetCard}>
                      <div className={styles.libraryAssetMedia}>
                        <video
                          src={asset.url}
                          muted
                          playsInline
                          preload="metadata"
                          onMouseEnter={(e) => {
                            void e.currentTarget.play().catch(() => {});
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.pause();
                            e.currentTarget.currentTime = 0;
                          }}
                        />
                      </div>
                      <div className={styles.libraryAssetMeta}>
                        <p className={styles.libraryAssetName}>{asset.title || "Video clip"}</p>
                        <div className="flex gap-1.5">
                          {onSelectDemoVideo && (!canSelectDemoVideo || canSelectDemoVideo(asset)) ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 flex-1 px-2 text-[11px]"
                              onClick={() => onSelectDemoVideo(asset)}
                            >
                              {demoActionLabel}
                            </Button>
                          ) : null}
                          {onSelectVideo ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 flex-1 px-2 text-[11px]"
                              onClick={() => onSelectVideo(asset)}
                            >
                              {videoActionLabel}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )
        ) : null}

        {!hideAudioTab && effectiveTab === "audio" ? (
          !ownerId ? (
            <p className="py-8 text-center text-xs text-muted">Sign in to view your saved audio and music.</p>
          ) : savedAudioQuery.isPending && musicQuery.isPending ? (
            <div className="flex items-center justify-center py-10" role="status">
              <LoadingIndicator aria-label="Loading audio" />
            </div>
          ) : (savedAudioQuery.data?.length ?? 0) === 0 && (musicQuery.data?.length ?? 0) === 0 ? (
            <p className="py-8 text-center text-xs text-muted">
              No saved audio tracks yet. Upload voice or music in the workflow.
            </p>
          ) : (
            <div className="space-y-3">
              {(musicQuery.data ?? []).map((track) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-card p-2.5"
                >
                  <button
                    type="button"
                    aria-label={playingAudioId === track.id ? `Pause ${track.title}` : `Play ${track.title}`}
                    onClick={() => toggleAudioPreview(track.id, track.url)}
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card-muted text-foreground hover:bg-card"
                  >
                    {playingAudioId === track.id ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">{track.title || "Music track"}</p>
                    <p className="text-[11px] text-muted">Uploaded music</p>
                  </div>
                  {onSelectAudio ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 shrink-0 px-2.5 text-[11px]"
                      onClick={() => onSelectAudio({ id: track.id, title: track.title || "Music", url: track.url, kind: "music", asset: track })}
                    >
                      {audioActionLabel}
                    </Button>
                  ) : null}
                </div>
              ))}
              {(savedAudioQuery.data ?? []).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-card p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">
                      {item.name || "Saved voiceover"}
                    </p>
                    <p className="text-[11px] text-muted">Saved voice</p>
                  </div>
                  {onSelectAudio ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 shrink-0 px-2.5 text-[11px]"
                      onClick={() =>
                        onSelectAudio({
                          id: item.id,
                          title: item.name || "Saved voiceover",
                          kind: "voiceover",
                        })
                      }
                    >
                      {audioActionLabel}
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )
        ) : null}
      </div>
    </>
  );
}
