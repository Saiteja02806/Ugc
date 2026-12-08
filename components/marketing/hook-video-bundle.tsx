"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Lock,
  Play,
  Sparkles,
  Video,
  VolumeX,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BatchNotificationForm } from "@/components/marketing/batch-notification-form";
import { BATCH_COMPLETE } from "@/lib/resources/hook-bundle-copy";
import {
  HOOK_BUNDLE_CLIPS,
  HOOK_BUNDLE_CREATORS,
  HOOK_BUNDLE_CREATOR_BY_ID,
  HOOK_BUNDLE_INTERLEAVED_CLIPS,
  buildReactionCounts,
  clipDownloadFilename,
  type HookBundleClip,
} from "@/lib/resources/hook-video-bundle-catalog";

const endpoint = "/api/resources/hook-video-bundle";
const clipEndpoint = "/api/resources/hook-video-bundle/clip";

type Status = {
  count: number;
  limit: number;
  exhausted: boolean;
  started: boolean;
  videoCount: number;
};

const TOTAL_CLIPS = HOOK_BUNDLE_CLIPS.length;
const TOTAL_FOLDERS = HOOK_BUNDLE_CREATORS.length;
const NAMED_CREATOR_COUNT = HOOK_BUNDLE_CREATORS.filter((creator) => creator.id !== "other").length;
const OTHER_FOLDER = HOOK_BUNDLE_CREATOR_BY_ID["other"] ?? null;

function formatDuration(seconds: number): string {
  return `${seconds.toFixed(1)}s`;
}

export function HookVideoBundle({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [started, setStarted] = useState(false);

  // Interactive gallery state (standalone page)
  const [selectedCreatorId, setSelectedCreatorId] = useState<string>("all");
  const [selectedReaction, setSelectedReaction] = useState<string>("all");
  const [creatorMenuOpen, setCreatorMenuOpen] = useState(false);
  const [reactionMenuOpen, setReactionMenuOpen] = useState(false);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [modalPreviewUnavailable, setModalPreviewUnavailable] = useState(false);

  const input = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const modalVideo = useRef<HTMLVideoElement>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const requestId = useRef<string | null>(null);

  const refresh = useCallback(async (id?: string | null, signal?: AbortSignal) => {
    const response = await fetch(`${endpoint}${id ? `?requestId=${encodeURIComponent(id)}` : ""}`, {
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
    });
    const next = await response.json();
    if (
      !response.ok ||
      !Number.isInteger(next.count) ||
      next.count < 0 ||
      next.count > 100 ||
      next.limit !== 100 ||
      typeof next.started !== "boolean" ||
      next.exhausted !== (next.count === 100) ||
      !Number.isInteger(next.videoCount) ||
      next.videoCount < 1
    ) {
      throw new Error("Downloads are temporarily unavailable. Please try again.");
    }
    if (signal?.aborted) return;
    setStatus(next);
    setError(null);
    if (next.started) {
      setStarted(true);
      setPending(false);
      busy.current = false;
    }
    return next as Status;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void refresh(null, controller.signal).catch(() => {
        if (!controller.signal.aborted) {
          setError("Could not check download availability. Please try again.");
        }
      });
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [refresh]);

  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = Date.now() + 60_000;
    const poll = async () => {
      try {
        await refresh(requestId.current, controller.signal);
      } catch {
        /* The native download may still be running. */
      }
      if (controller.signal.aborted) return;
      if (Date.now() >= deadline) {
        setPending(false);
        busy.current = false;
        setError("The download has not been confirmed. Check your browser downloads, then retry if needed.");
      } else {
        timer = setTimeout(() => {
          void poll();
        }, 1500);
      }
    };
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [pending, refresh]);

  // Close dropdown menus on outside click
  useEffect(() => {
    if (!creatorMenuOpen && !reactionMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (filterBarRef.current && !filterBarRef.current.contains(event.target as Node)) {
        setCreatorMenuOpen(false);
        setReactionMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [creatorMenuOpen, reactionMenuOpen]);

  const activeCreator =
    selectedCreatorId === "all" ? null : (HOOK_BUNDLE_CREATOR_BY_ID[selectedCreatorId] ?? null);

  const creatorScopedClips = useMemo<readonly HookBundleClip[]>(() => {
    if (selectedCreatorId === "all") return HOOK_BUNDLE_INTERLEAVED_CLIPS;
    return HOOK_BUNDLE_CLIPS.filter((clip) => clip.creatorId === selectedCreatorId);
  }, [selectedCreatorId]);

  const reactionOptions = useMemo(
    () => buildReactionCounts(creatorScopedClips),
    [creatorScopedClips],
  );

  const effectiveReaction = useMemo(() => {
    if (selectedReaction === "all") return "all";
    return reactionOptions.some((option) => option.id === selectedReaction) ? selectedReaction : "all";
  }, [reactionOptions, selectedReaction]);

  const visibleClips = useMemo(() => {
    if (effectiveReaction === "all") return creatorScopedClips;
    return creatorScopedClips.filter((clip) => clip.reaction === effectiveReaction);
  }, [creatorScopedClips, effectiveReaction]);

  const activeClipIndex = useMemo(() => {
    if (!activeClipId) return -1;
    return visibleClips.findIndex((clip) => clip.id === activeClipId);
  }, [activeClipId, visibleClips]);

  const activeClip = activeClipIndex >= 0 ? visibleClips[activeClipIndex] : null;
  const activeClipCreator = activeClip ? HOOK_BUNDLE_CREATOR_BY_ID[activeClip.creatorId] : null;

  const openClip = useCallback((clipId: string) => {
    setModalPreviewUnavailable(false);
    setActiveClipId(clipId);
  }, []);

  const stepClip = useCallback(
    (delta: number) => {
      if (activeClipIndex < 0 || visibleClips.length <= 1) return;
      const nextIndex = (activeClipIndex + delta + visibleClips.length) % visibleClips.length;
      setModalPreviewUnavailable(false);
      setActiveClipId(visibleClips[nextIndex].id);
    },
    [activeClipIndex, visibleClips],
  );

  // Keyboard navigation for lightbox modal & dropdown Escape
  useEffect(() => {
    if (!activeClip && !creatorMenuOpen && !reactionMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (activeClip) setActiveClipId(null);
        setCreatorMenuOpen(false);
        setReactionMenuOpen(false);
      } else if (activeClip && event.key === "ArrowLeft") {
        event.preventDefault();
        stepClip(-1);
      } else if (activeClip && event.key === "ArrowRight") {
        event.preventDefault();
        stepClip(1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeClip, creatorMenuOpen, reactionMenuOpen, stepClip]);

  // Auto-play active clip inside modal cleanly
  useEffect(() => {
    if (!activeClip || !modalVideo.current) return;
    modalVideo.current.defaultMuted = true;
    modalVideo.current.muted = true;
    void modalVideo.current.play().catch(() => {});
  }, [activeClip]);

  function submit(event: FormEvent<HTMLFormElement>) {
    if (busy.current || !status || status.exhausted || started || !input.current) {
      event.preventDefault();
      return;
    }
    requestId.current ??= crypto.randomUUID();
    input.current.value = requestId.current;
    busy.current = true;
    setPending(true);
    setError(null);
    // Native POST to an iframe streams straight to browser downloads, avoiding
    // a complete multi-video archive in JavaScript memory. POSTs never prefetch.
  }

  function readDownloadError() {
    try {
      const body = frame.current?.contentDocument?.body.textContent;
      if (!body?.startsWith("{")) return;
      const result = JSON.parse(body);
      if (typeof result.error !== "string") return;
      setError(result.error);
      setPending(false);
      busy.current = false;
      void refresh(requestId.current)
        .then((next) => {
          if (!next?.started) setError(result.error);
        })
        .catch(() => setError(result.error));
    } catch {
      /* An attachment response has no readable iframe document. */
    }
  }

  function selectCreator(creatorId: string) {
    setSelectedCreatorId(creatorId);
    setCreatorMenuOpen(false);
    setActiveClipId(null);
  }

  function selectReaction(reactionId: string) {
    setSelectedReaction(reactionId);
    setReactionMenuOpen(false);
    setActiveClipId(null);
  }

  if (compact) {
    return (
      <article className="flex min-w-0 flex-col rounded-[28px] border border-border bg-card p-6 sm:p-8">
        <div className="mb-7 flex items-center justify-between gap-3 text-xs font-medium text-muted">
          <span>VIDEO LIBRARY · ZIP</span>
          <span className="rounded-full border border-border px-3 py-1.5">Batch 2 · 100 downloads</span>
        </div>
        <div className="mb-8 flex h-52 shrink-0 flex-col items-center justify-center rounded-[20px] bg-background px-4 text-center sm:h-60">
          <div className="flex items-center -space-x-2.5" aria-hidden="true">
            {HOOK_BUNDLE_CREATORS.slice(0, 6).map((creator) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={creator.id}
                src={creator.avatarUrl}
                alt=""
                loading="lazy"
                className="size-10 rounded-full border-2 border-background object-cover sm:size-11"
              />
            ))}
              <span className="flex size-10 items-center justify-center rounded-full border-2 border-background bg-card text-xs font-semibold text-foreground-strong sm:size-11">
                +{Math.max(0, TOTAL_FOLDERS - 6)}
              </span>
            </div>
            <p className="mt-4 text-3xl font-semibold tracking-tight text-foreground-strong sm:text-4xl">
              {TOTAL_CLIPS} clips · {NAMED_CREATOR_COUNT} creators{OTHER_FOLDER ? " + Other" : ""}
            </p>
            <p className="mt-1.5 text-sm text-muted">
              Grouped into {NAMED_CREATOR_COUNT} creator folders{OTHER_FOLDER ? " + Other" : ""}.
            </p>
          </div>
          <h2 id="bundle-title" className="lg:min-h-[2.5em] text-3xl font-semibold leading-tight tracking-tight text-foreground-strong">
            Hook Video Library
          </h2>
          <p className="mt-4 leading-7 text-muted lg:min-h-[84px]">
            {TOTAL_CLIPS} silent UGC reaction clips: {NAMED_CREATOR_COUNT} consistent influencers (Chloe, Lila, Hannah, Sofia &amp; more) plus {OTHER_FOLDER ? `${OTHER_FOLDER.clipCount} standalone clips in Other` : "more"} in one ZIP.
          </p>
          <p className="mt-3 text-sm leading-6 text-muted">
            MP4 videos · {TOTAL_FOLDERS} folders ({NAMED_CREATOR_COUNT} creators{OTHER_FOLDER ? " + Other" : ""}) · 100 new hooks added every week · No signup · First 100 downloads
          </p>
        <div className="pt-7">
          <p role="status" aria-live="polite" className="min-h-12 text-sm leading-6 text-muted">
            {status?.exhausted
              ? BATCH_COMPLETE
              : status
                ? `${status.count} of 100 downloads started · ${100 - status.count} remaining`
                : "Checking download availability…"}
          </p>
          <form action={endpoint} method="post" target="hook-bundle-download" onSubmit={submit} className="mt-4">
            <input ref={input} type="hidden" name="requestId" />
            <Button
              type="submit"
              size="lg"
              className="min-h-[52px] w-full rounded-full px-5 text-sm font-semibold"
              disabled={!status || status.exhausted || pending || started}
            >
              <Download className="size-4" aria-hidden="true" />
              {status?.exhausted
                ? "Downloads completed"
                : started
                  ? "Download started"
                  : pending
                    ? "Preparing your download…"
                    : `Download all ${TOTAL_CLIPS} videos`}
            </Button>
          </form>
          {started ? (
            <p className="mt-3 text-sm text-muted">Your ZIP download has started. Check your browser downloads.</p>
          ) : null}
          {error ? (
            <div className="mt-4 space-y-2">
              <p role="alert" className="text-sm text-destructive">{error}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setError(null);
                  void refresh(requestId.current).catch(() =>
                    setError("Could not check download availability. Please try again."),
                  );
                }}
              >
                Check availability again
              </Button>
            </div>
          ) : null}
          <p className="mt-4 text-xs leading-5 text-muted">
            The counter records full ZIP downloads when they start. Individual clip previews are always free to browse.
          </p>
            <Link
              href="/hook-video-bundle"
              className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm text-primary underline underline-offset-4"
            >
              Browse {NAMED_CREATOR_COUNT} creators{OTHER_FOLDER ? " + Other" : ""} &amp; preview clips
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
        </div>
        {status?.exhausted ? <BatchNotificationForm /> : null}
        <iframe ref={frame} name="hook-bundle-download" title="Hook bundle download" hidden onLoad={readDownloadError} />
      </article>
    );
  }

  const remaining = status ? Math.max(0, status.limit - status.count) : null;
  const activeReactionMeta = reactionOptions.find((option) => option.id === effectiveReaction) ?? null;

  return (
    <main className="min-h-dvh bg-[#09090b] text-foreground">
      {/* Top sticky navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#09090b]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-lg font-semibold tracking-tight text-white">
              Vidmake
            </Link>
            <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-xs font-medium text-zinc-400 sm:inline-flex">
              Batch 2 · Free Library
            </span>
          </div>
          <nav className="flex items-center gap-2 sm:gap-3" aria-label="Hook bundle navigation">
            <Link
              href="/explore"
              className="inline-flex min-h-10 items-center rounded-full bg-white px-4 text-sm font-semibold text-black transition-colors hover:bg-zinc-200"
            >
              Open Vidmake
            </Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-[1380px] px-4 pb-20 pt-6 sm:px-6 sm:pt-8 lg:px-8">
        {/* Top 2-pill bundle switcher: Hook Bundle open vs Slideshow Bundle locked */}
        <div className="mb-7">
          <div
            role="tablist"
            aria-label="Free creator bundles"
            className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-white/10 bg-[#111114] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-1.5 sm:p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected="true"
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1.5 text-xs font-semibold text-black shadow-sm sm:gap-2 sm:px-4 sm:text-sm"
            >
              <Video className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Hook Bundle</span>
              <span className="hidden rounded-full bg-black/10 px-2 py-0.5 text-[11px] font-medium text-zinc-700 tabular-nums sm:inline-flex">
                {TOTAL_CLIPS} clips
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected="false"
              aria-disabled="true"
              disabled
              title="Slideshow Bundle is separate and locked for now"
              className="inline-flex min-h-9 shrink-0 cursor-not-allowed items-center gap-1.5 rounded-full border border-transparent px-2.5 py-1.5 text-xs font-medium text-zinc-400 opacity-75 sm:gap-2 sm:px-4 sm:text-sm"
            >
              <Lock className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
              <span>Slideshow Bundle</span>
              <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-zinc-400 sm:inline-flex">
                Locked
              </span>
            </button>
          </div>
        </div>

        {/* Hero header — VolumeReel split two-tone display style */}
        <section aria-labelledby="bundle-title" className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-zinc-300">
                <FolderOpen className="size-3.5 text-emerald-400" aria-hidden="true" />
                <span>Batch 2 · {NAMED_CREATOR_COUNT} creators{OTHER_FOLDER ? " + Other" : ""} · {TOTAL_CLIPS} reaction clips</span>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                <span>100 new hooks added every week</span>
              </div>
            </div>
            <h1
              id="bundle-title"
              className="mt-4 text-3xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl"
            >
              {TOTAL_CLIPS} UGC reactions grouped by creator.{" "}
              <span className="text-zinc-500">
                Same face per creator folder{OTHER_FOLDER ? `, plus ${OTHER_FOLDER.clipCount} clips under Other` : ""}.
              </span>
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-zinc-400">
              Pick an influencer so one account can post every reaction with a consistent face, or open the Other column for standalone clips. Put any clip in front of your app demo and post — silent 9:16 MP4s with zero signup required.
            </p>
          </section>

          {/* Full ZIP download banner — VolumeReel action bar style */}
          <section
            aria-label="Download full creator bundle"
            className="mt-7 rounded-2xl border border-white/10 bg-[#111114] p-4 sm:p-5"
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-base font-semibold text-white">
                    Download all {TOTAL_CLIPS} clips in {TOTAL_FOLDERS} folders
                  </p>
                  {remaining !== null && !status?.exhausted ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-400">
                      <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                      {remaining} of {status?.limit} ZIP spots left
                    </span>
                  ) : null}
                </div>
                <p role="status" aria-live="polite" className="mt-1.5 text-sm text-zinc-400">
                  {status?.exhausted
                    ? BATCH_COMPLETE
                    : status
                      ? `Available downloads: ${remaining} · Organized into ${HOOK_BUNDLE_CREATORS.map((creator) => `${creator.name}/`).join(", ")} · No signup`
                      : error
                        ? "Checking download status failed."
                        : "Checking download availability…"}
                </p>
            </div>

            <div className="flex shrink-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
              <form action={endpoint} method="post" target="hook-bundle-download" onSubmit={submit}>
                <input ref={input} type="hidden" name="requestId" />
                <Button
                  type="submit"
                  size="lg"
                  className="min-h-11 w-full rounded-full bg-white px-5 text-sm font-semibold text-black hover:bg-zinc-200 disabled:bg-zinc-800 disabled:text-zinc-500 sm:w-auto"
                  disabled={!status || status.exhausted || pending || started}
                >
                  <Download className="size-4" aria-hidden="true" />
                  {status?.exhausted
                    ? "Downloads completed"
                    : started
                      ? "Download started"
                      : pending
                        ? "Preparing your download…"
                        : `Download all ${TOTAL_CLIPS} videos`}
                </Button>
              </form>
            </div>
          </div>

          {started ? (
            <p className="mt-3 text-sm text-emerald-400">
              Your folder-organized ZIP download has started. Check your browser downloads.
            </p>
          ) : null}

          {error ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p role="alert" className="text-sm text-red-400">
                {error}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full border-white/15 bg-transparent text-zinc-200 hover:bg-white/10"
                onClick={() => {
                  setError(null);
                  void refresh(requestId.current).catch(() =>
                    setError("Could not check download availability. Please try again."),
                  );
                }}
              >
                Check availability again
              </Button>
            </div>
          ) : null}

          {status?.exhausted ? (
            <div className="mt-4 max-w-lg">
              <BatchNotificationForm />
            </div>
          ) : null}
        </section>

        {/* Creator strip — fast 1-click switching across 8 influencers + Other */}
        <section aria-label="Browse by folder" className="mt-7">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
              Folders ({TOTAL_FOLDERS} · {NAMED_CREATOR_COUNT} creators{OTHER_FOLDER ? " + Other" : ""})
            </h2>
            {selectedCreatorId !== "all" ? (
              <button
                type="button"
                onClick={() => selectCreator("all")}
                className="text-xs font-medium text-zinc-400 underline underline-offset-4 transition-colors hover:text-white"
              >
                Show all {TOTAL_FOLDERS} folders
              </button>
            ) : null}
          </div>

          <div className="mt-3 flex gap-2.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => selectCreator("all")}
              aria-pressed={selectedCreatorId === "all"}
              className={`flex shrink-0 items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition-all ${
                selectedCreatorId === "all"
                  ? "border-white/30 bg-white text-black"
                  : "border-white/10 bg-[#111114] text-zinc-200 hover:border-white/20 hover:bg-white/[0.06]"
              }`}
            >
              <span className="flex items-center -space-x-2" aria-hidden="true">
                {HOOK_BUNDLE_CREATORS.slice(0, 3).map((creator) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={creator.id}
                    src={creator.avatarUrl}
                    alt=""
                    className={`size-7 rounded-full border-2 object-cover ${
                      selectedCreatorId === "all" ? "border-white" : "border-[#111114]"
                    }`}
                  />
                ))}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-tight">All folders</span>
                <span
                  className={`block text-xs ${
                    selectedCreatorId === "all" ? "text-zinc-600" : "text-zinc-400"
                  }`}
                >
                  {TOTAL_CLIPS} clips
                </span>
              </span>
            </button>

            {HOOK_BUNDLE_CREATORS.map((creator) => {
              const isSelected = selectedCreatorId === creator.id;
              return (
                <button
                  key={creator.id}
                  type="button"
                  onClick={() => selectCreator(creator.id)}
                  aria-pressed={isSelected}
                  className={`flex shrink-0 items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-all ${
                    isSelected
                      ? "border-white/30 bg-white text-black"
                      : "border-white/10 bg-[#111114] text-zinc-200 hover:border-white/20 hover:bg-white/[0.06]"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={creator.avatarUrl}
                    alt=""
                    className="size-8 rounded-full object-cover ring-1 ring-white/15"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold leading-tight">{creator.name}</span>
                    <span
                      className={`block text-xs tabular-nums ${
                        isSelected ? "text-zinc-600" : "text-zinc-400"
                      }`}
                    >
                      {creator.clipCount} clips
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Active Creator Spotlight header (VolumeReel /reactions/mina style) */}
        {activeCreator ? (
          <section
            aria-label={`${activeCreator.name} folder overview`}
            className="mt-5 flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#111114]/70 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-center gap-3.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeCreator.avatarUrl}
                alt={activeCreator.name}
                className="size-12 rounded-full object-cover ring-2 ring-white/15"
              />
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-white">
                  {activeCreator.name}
                </h2>
                <p className="mt-0.5 text-sm text-zinc-400">
                  {activeCreator.id === "other"
                    ? `${activeCreator.clipCount} standalone reactions (${activeCreator.reactions.join(", ")}) in the Other/ folder — mixed creators ready for any app demo.`
                    : `${activeCreator.clipCount} reactions: ${activeCreator.reactions.join(", ")}. Same face in every clip, so one account can post them all.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => selectCreator("all")}
              className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-full border border-white/15 px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10"
            >
              View all {TOTAL_FOLDERS} folders
            </button>
          </section>
        ) : null}

        {/* VolumeReel-style Filter Dropdown Bar */}
        <div
          ref={filterBarRef}
          className="mt-6 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Creator Dropdown */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={creatorMenuOpen}
                aria-haspopup="listbox"
                onClick={() => {
                  setCreatorMenuOpen((open) => !open);
                  setReactionMenuOpen(false);
                }}
                className="inline-flex min-h-10 items-center gap-2.5 rounded-full border border-white/15 bg-[#111114] py-1.5 pl-2 pr-3.5 text-sm font-medium text-white transition-colors hover:border-white/25 hover:bg-white/[0.06]"
              >
                {activeCreator ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activeCreator.avatarUrl}
                    alt=""
                    className="size-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex items-center -space-x-1.5" aria-hidden="true">
                    {HOOK_BUNDLE_CREATORS.slice(0, 3).map((creator) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={creator.id}
                        src={creator.avatarUrl}
                        alt=""
                        className="size-6 rounded-full border border-[#111114] object-cover"
                      />
                    ))}
                  </span>
                )}
                <span>{activeCreator ? activeCreator.name : "All folders"}</span>
                <ChevronDown className="size-4 text-zinc-400" aria-hidden="true" />
              </button>

              {creatorMenuOpen ? (
                <div
                  role="listbox"
                  aria-label="Filter by creator"
                  className="absolute left-0 top-full z-20 mt-2 w-60 rounded-2xl border border-white/15 bg-[#121216] p-1.5 shadow-2xl"
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={selectedCreatorId === "all"}
                    onClick={() => selectCreator("all")}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-sm transition-colors ${
                      selectedCreatorId === "all"
                        ? "bg-white/10 text-white"
                        : "text-zinc-300 hover:bg-white/[0.06]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="flex items-center -space-x-1.5" aria-hidden="true">
                        {HOOK_BUNDLE_CREATORS.slice(0, 3).map((creator) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={creator.id}
                            src={creator.avatarUrl}
                            alt=""
                            className="size-5 rounded-full border border-[#121216] object-cover"
                          />
                        ))}
                      </span>
                      <span className="font-medium">All folders</span>
                    </span>
                    <span className="flex items-center gap-1.5 text-xs tabular-nums text-zinc-400">
                      {TOTAL_CLIPS}
                      {selectedCreatorId === "all" ? (
                        <Check className="size-3.5 text-emerald-400" aria-hidden="true" />
                      ) : null}
                    </span>
                  </button>
                  <div className="my-1 border-t border-white/10" />
                  {HOOK_BUNDLE_CREATORS.map((creator) => {
                    const isSelected = selectedCreatorId === creator.id;
                    return (
                      <button
                        key={creator.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => selectCreator(creator.id)}
                        className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-sm transition-colors ${
                          isSelected
                            ? "bg-white/10 text-white"
                            : "text-zinc-300 hover:bg-white/[0.06]"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={creator.avatarUrl}
                            alt=""
                            className="size-6 rounded-full object-cover"
                          />
                          <span className="font-medium">{creator.name}</span>
                        </span>
                        <span className="flex items-center gap-1.5 text-xs tabular-nums text-zinc-400">
                          {creator.clipCount}
                          {isSelected ? (
                            <Check className="size-3.5 text-emerald-400" aria-hidden="true" />
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {/* Reaction Filter Dropdown */}
            <div className="relative">
              <button
                type="button"
                aria-expanded={reactionMenuOpen}
                aria-haspopup="listbox"
                onClick={() => {
                  setReactionMenuOpen((open) => !open);
                  setCreatorMenuOpen(false);
                }}
                className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 bg-[#111114] px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:border-white/25 hover:bg-white/[0.06]"
              >
                <Sparkles className="size-3.5 text-zinc-400" aria-hidden="true" />
                <span>{activeReactionMeta ? activeReactionMeta.label : "All reactions"}</span>
                <ChevronDown className="size-4 text-zinc-400" aria-hidden="true" />
              </button>

              {reactionMenuOpen ? (
                <div
                  role="listbox"
                  aria-label="Filter by reaction"
                  className="absolute left-0 top-full z-20 mt-2 w-56 rounded-2xl border border-white/15 bg-[#121216] p-1.5 shadow-2xl"
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={effectiveReaction === "all"}
                    onClick={() => selectReaction("all")}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm transition-colors ${
                      effectiveReaction === "all"
                        ? "bg-white/10 text-white"
                        : "text-zinc-300 hover:bg-white/[0.06]"
                    }`}
                  >
                    <span className="font-medium">All reactions</span>
                    <span className="flex items-center gap-1.5 text-xs tabular-nums text-zinc-400">
                      {creatorScopedClips.length}
                      {effectiveReaction === "all" ? (
                        <Check className="size-3.5 text-emerald-400" aria-hidden="true" />
                      ) : null}
                    </span>
                  </button>
                  <div className="my-1 border-t border-white/10" />
                  {reactionOptions.map((option) => {
                    const isSelected = effectiveReaction === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => selectReaction(option.id)}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm transition-colors ${
                          isSelected
                            ? "bg-white/10 text-white"
                            : "text-zinc-300 hover:bg-white/[0.06]"
                        }`}
                      >
                        <span className="font-medium">{option.label}</span>
                        <span className="flex items-center gap-1.5 text-xs tabular-nums text-zinc-400">
                          {option.count}
                          {isSelected ? (
                            <Check className="size-3.5 text-emerald-400" aria-hidden="true" />
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {selectedCreatorId !== "all" || effectiveReaction !== "all" ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedCreatorId("all");
                  setSelectedReaction("all");
                  setActiveClipId(null);
                }}
                className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-medium text-zinc-400 transition-colors hover:text-white"
              >
                <X className="size-3.5" aria-hidden="true" />
                Reset filters
              </button>
            ) : null}
          </div>

          <p className="flex items-center gap-2 text-xs text-zinc-400">
            <VolumeX className="size-3.5 text-zinc-500" aria-hidden="true" />
            <span className="tabular-nums">
              {visibleClips.length} {visibleClips.length === 1 ? "clip" : "clips"}
              {activeCreator ? ` · ${activeCreator.name}` : ` · ${NAMED_CREATOR_COUNT} creators${OTHER_FOLDER ? " + Other" : ""}`}
            </span>
          </p>
        </div>

        {/* 5-column 9:16 Reaction Grid — VolumeReel card anatomy */}
        <section aria-label="Reaction clips gallery" className="mt-5">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 sm:gap-5">
            {visibleClips.map((clip) => {
              const creator = HOOK_BUNDLE_CREATOR_BY_ID[clip.creatorId];
              const filename = clipDownloadFilename(clip.name);
              return (
                <article
                  key={clip.id}
                  className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111114] transition-colors hover:border-white/20"
                >
                  <button
                    type="button"
                    onClick={() => openClip(clip.id)}
                    aria-label={`Preview ${clip.creatorName} ${clip.reactionLabel} (${formatDuration(clip.durationSeconds)})`}
                    className="relative aspect-[9/16] w-full overflow-hidden bg-black text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={clip.posterUrl}
                      alt={`${clip.creatorName} ${clip.reactionLabel} reaction`}
                      loading="lazy"
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent opacity-60 transition-opacity group-hover:opacity-80" />
                    <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white/90 backdrop-blur-xs">
                      {formatDuration(clip.durationSeconds)}
                    </span>
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                      <span className="grid size-11 place-items-center rounded-full bg-white/95 text-black shadow-lg">
                        <Play className="ml-0.5 size-4 fill-current" aria-hidden="true" />
                      </span>
                    </span>
                  </button>

                  {/* Compact VolumeReel footer: [avatar] Creator / Reaction + quick download */}
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => selectCreator(clip.creatorId)}
                      title={`View all of ${clip.creatorName}`}
                      className="flex min-w-0 items-center gap-2.5 text-left"
                    >
                      {creator ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={creator.avatarUrl}
                          alt=""
                          loading="lazy"
                          className="size-7 shrink-0 rounded-full object-cover ring-1 ring-white/15"
                        />
                      ) : null}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold leading-tight text-white hover:underline">
                          {clip.creatorName}
                        </span>
                        <span className="block truncate text-xs leading-tight text-zinc-400">
                          {clip.reactionLabel}
                        </span>
                      </span>
                    </button>

                    <a
                      href={`${clipEndpoint}?id=${encodeURIComponent(clip.id)}`}
                      download={filename}
                      aria-label={`Download ${filename}`}
                      title={`Download ${filename}`}
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300 transition-colors hover:border-white/25 hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Bottom footer cross-link */}
        <footer className="mt-14 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-sm text-zinc-400 sm:flex-row sm:items-center">
          <p>
            Batch 2 · {TOTAL_CLIPS} silent clips grouped into {NAMED_CREATOR_COUNT} creator folders{OTHER_FOLDER ? " + Other" : ""}.
          </p>
          <Link
            href="/explore"
            className="inline-flex items-center gap-1.5 font-medium text-white underline underline-offset-4 hover:text-zinc-200"
          >
            Open Vidmake Explore
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </footer>
      </div>

      {/* Click-to-play Lightbox Modal — VolumeReel player pattern */}
      {activeClip ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activeClip.creatorName} — ${activeClip.reactionLabel}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget) setActiveClipId(null);
          }}
        >
          <div className="relative flex w-full max-w-[430px] items-center justify-center">
            {visibleClips.length > 1 ? (
              <button
                type="button"
                onClick={() => stepClip(-1)}
                aria-label="Previous clip"
                className="absolute -left-14 hidden size-10 items-center justify-center rounded-full border border-white/15 bg-[#141418] text-white transition-colors hover:bg-white/15 sm:inline-flex"
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
            ) : null}

            <div className="w-full overflow-hidden rounded-3xl border border-white/15 bg-[#111114] shadow-2xl">
              <div className="relative aspect-[9/16] max-h-[74dvh] w-full bg-black">
                <video
                  key={activeClip.id}
                  ref={modalVideo}
                  src={activeClip.videoUrl}
                  poster={activeClip.posterUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  controls
                  aria-label={`${activeClip.creatorName} ${activeClip.reactionLabel} video preview`}
                  className="size-full object-cover"
                  onError={() => setModalPreviewUnavailable(true)}
                />

                {/* Top-right Download clip pill (free individual download) */}
                <a
                  href={`${clipEndpoint}?id=${encodeURIComponent(activeClip.id)}`}
                  download={clipDownloadFilename(activeClip.name)}
                  className="absolute right-3 top-3 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black shadow-lg transition-colors hover:bg-zinc-200"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  Download clip
                </a>

                {modalPreviewUnavailable ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-6 text-center">
                    <p role="alert" className="text-sm text-zinc-300">
                      The preview could not load. You can still download this clip or the full ZIP.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3 rounded-full border-white/20 bg-transparent text-white hover:bg-white/10"
                      onClick={() => {
                        setModalPreviewUnavailable(false);
                        modalVideo.current?.load();
                      }}
                    >
                      Retry preview
                    </Button>
                  </div>
                ) : null}
              </div>

              {/* Bottom lightbox info bar (VolumeReel style) */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">{activeClip.reactionLabel}</p>
                  <p className="text-xs text-zinc-400 tabular-nums">
                    {activeClip.creatorName} · {activeClipIndex + 1} of {visibleClips.length} ·{" "}
                    {formatDuration(activeClip.durationSeconds)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {activeClipCreator && selectedCreatorId !== activeClipCreator.id ? (
                    <button
                      type="button"
                      onClick={() => selectCreator(activeClipCreator.id)}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] py-1 pl-1 pr-3 text-xs font-medium text-white transition-colors hover:bg-white/15"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={activeClipCreator.avatarUrl}
                        alt=""
                        className="size-5 rounded-full object-cover"
                      />
                      All of {activeClipCreator.name}
                    </button>
                  ) : null}
                  {visibleClips.length > 1 ? (
                    <div className="flex items-center gap-1 sm:hidden">
                      <button
                        type="button"
                        onClick={() => stepClip(-1)}
                        aria-label="Previous clip"
                        className="inline-flex size-8 items-center justify-center rounded-full border border-white/15 text-white"
                      >
                        <ChevronLeft className="size-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => stepClip(1)}
                        aria-label="Next clip"
                        className="inline-flex size-8 items-center justify-center rounded-full border border-white/15 text-white"
                      >
                        <ChevronRight className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setActiveClipId(null)}
                    className="inline-flex min-h-8 items-center rounded-full border border-white/15 px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>

            {visibleClips.length > 1 ? (
              <button
                type="button"
                onClick={() => stepClip(1)}
                aria-label="Next clip"
                className="absolute -right-14 hidden size-10 items-center justify-center rounded-full border border-white/15 bg-[#141418] text-white transition-colors hover:bg-white/15 sm:inline-flex"
              >
                <ChevronRight className="size-5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <iframe ref={frame} name="hook-bundle-download" title="Hook bundle download" hidden onLoad={readDownloadError} />
    </main>
  );
}
