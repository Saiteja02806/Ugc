"use client";

import { AlertCircle, Check, ChevronDown, Play, RefreshCw, Search, Square, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import { VoiceOrb } from "@/components/audio/voice-orb";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { TALKING_HEAD_AVATAR_VOICE_STORAGE_KEY } from "@/lib/explore/workflow-recipes";
import { cn } from "@/lib/utils";
import type { AudioVoice } from "@/worker/src/lib/audio-contract";
import { mergeTalkingHeadVoiceCatalogue } from "@/worker/src/lib/curated-ugc-voices";

export type TalkingHeadVoicePickerProps = {
  ownerId: string | null;
  value: string;
  onChange: (voiceId: string) => void;
  disabled?: boolean;
  /** Renders flush inside the unified Presenter container without outer card borders. */
  embedded?: boolean;
};

type GenderFilter = "all" | "female" | "male" | "private";

function readRememberedVoiceId(): string {
  try {
    const raw = localStorage.getItem(TALKING_HEAD_AVATAR_VOICE_STORAGE_KEY)?.trim() ?? "";
    return /^[\w-]{1,100}$/.test(raw) ? raw : "";
  } catch {
    return "";
  }
}

function rememberVoiceId(voiceId: string) {
  try {
    if (voiceId && /^[\w-]{1,100}$/.test(voiceId)) {
      localStorage.setItem(TALKING_HEAD_AVATAR_VOICE_STORAGE_KEY, voiceId);
    }
  } catch {
    // Storage unavailable; selection stays in component & session state.
  }
}

function splitVoiceName(rawName: string): { shortName: string; tagline: string } {
  const parts = rawName.split(/\s+[-–—]\s+/u);
  if (parts.length >= 2) {
    return {
      shortName: parts[0]!.trim(),
      tagline: parts.slice(1).join(" - ").trim(),
    };
  }
  return { shortName: rawName.trim(), tagline: "" };
}

function formatMetaTag(value?: string): string {
  if (!value) return "";
  return value
    .replace(/[_-]+/gu, " ")
    .trim()
    .replace(/\b\w/gu, (ch) => ch.toUpperCase());
}

function formatShortAccent(value?: string): string {
  if (!value) return "";
  const lower = value.trim().toLowerCase();
  if (lower === "american" || lower === "us") return "US";
  if (lower === "british" || lower === "uk") return "UK";
  if (lower === "indian") return "IN";
  if (lower === "canadian") return "CA";
  if (lower === "australian") return "AU";
  return formatMetaTag(value);
}

function buildVoiceTags(voice: AudioVoice): string[] {
  const tags: string[] = [];
  const descriptive = formatMetaTag(voice.labels?.descriptive);
  const accent = formatShortAccent(voice.labels?.accent);
  const gender = formatMetaTag(voice.labels?.gender);
  if (voice.private) tags.push("My voice");
  if (descriptive) tags.push(descriptive);
  if (accent && tags.length < 3) tags.push(accent);
  if (gender && tags.length < 3) tags.push(gender);
  return tags;
}

export function TalkingHeadVoicePicker({
  ownerId,
  value,
  onChange,
  disabled = false,
  embedded = false,
}: TalkingHeadVoicePickerProps) {
  const triggerId = useId();
  const searchId = useId();
  const [voices, setVoices] = useState<AudioVoice[]>([]);
  const [canGenerate, setCanGenerate] = useState<boolean>(true);
  const [availabilityMessage, setAvailabilityMessage] = useState<string | null>(null);
  const [catalogueSource, setCatalogueSource] = useState<"account" | "public-preview" | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(ownerId));
  const [error, setError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [genderFilter, setGenderFilter] = useState<GenderFilter>("all");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const stopPreview = useCallback(() => {
    const player = audioRef.current;
    if (player) {
      player.pause();
      player.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingId(null);
  }, []);

  useEffect(() => () => stopPreview(), [stopPreview]);

  useEffect(() => {
    if (!ownerId) return;
    const controller = new AbortController();

    void (async () => {
      try {
        const token = await getCurrentUserIdToken(ownerId);
        if (!token || controller.signal.aborted) return;
        const response = await fetch(
          reloadTick > 0 ? "/api/audio/bootstrap?refresh=1" : "/api/audio/bootstrap",
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: controller.signal,
          },
        );
        const data = (await response.json().catch(() => null)) as {
          voices?: AudioVoice[];
          canGenerate?: boolean;
          message?: string | null;
          catalogueSource?: "account" | "public-preview";
          error?: string;
        } | null;
        if (controller.signal.aborted) return;
        if (!response.ok || !Array.isArray(data?.voices)) {
          throw new Error(data?.error || "Could not load voices from the voice service.");
        }
        const rawUsable = data.voices.filter(
          (item) => item && typeof item.id === "string" && item.id.trim().length > 0,
        );
        const nextCanGenerate = data.canGenerate !== false;
        const nextCatalogueSource = data.catalogueSource ?? null;
        const usable = mergeTalkingHeadVoiceCatalogue(rawUsable, {
          canGenerate: nextCanGenerate,
          catalogueSource: nextCatalogueSource,
        });
        setVoices(usable);
        setCanGenerate(nextCanGenerate);
        setCatalogueSource(nextCatalogueSource);
        setAvailabilityMessage(
          typeof data.message === "string" && data.message.trim().length > 0
            ? data.message.trim()
            : null,
        );

        if (usable.length > 0) {
          const currentVoice = usable.find((item) => item.id === valueRef.current);
          const hasAnyAvailable = usable.some((item) => item.available);
          if (!currentVoice || (!currentVoice.available && hasAnyAvailable)) {
            const remembered = readRememberedVoiceId();
            const preferred =
              usable.find((item) => item.id === remembered && item.available) ??
              usable.find((item) => item.available) ??
              null;
            if (preferred) {
              onChangeRef.current(preferred.id);
            }
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Could not load voices.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [ownerId, reloadTick]);

  const selectedVoice = voices.find((item) => item.id === value) ?? null;
  const hasPrivateVoices = useMemo(() => voices.some((item) => item.private), [voices]);
  const hasAvailableVoice = useMemo(() => voices.some((item) => item.available), [voices]);
  const isPreviewOnly = catalogueSource === "public-preview" || !hasAvailableVoice;
  const showAvailabilityWarning = !canGenerate || isPreviewOnly;
  const warningText =
    availabilityMessage ||
    (isPreviewOnly
      ? "Preview voices only — voice generation is currently unavailable."
      : "Voice generation is currently unavailable on this account.");

  const filteredVoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return voices.filter((voice) => {
      if (genderFilter === "private" && !voice.private) return false;
      if (genderFilter === "female" && voice.labels?.gender?.toLowerCase() !== "female") {
        return false;
      }
      if (genderFilter === "male" && voice.labels?.gender?.toLowerCase() !== "male") {
        return false;
      }
      if (!q) return true;
      const haystack = [
        voice.name,
        voice.description,
        voice.category,
        ...Object.values(voice.labels ?? {}),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [voices, searchQuery, genderFilter]);

  const voiceRows = useMemo(() => {
    const mine = filteredVoices.filter((voice) => voice.private);
    const ugc = filteredVoices.filter((voice) => !voice.private && voice.category === "ugc");
    const more = filteredVoices.filter((voice) => !voice.private && voice.category !== "ugc");
    const sections: Array<{ key: string; label: string; items: AudioVoice[] }> = [];
    if (mine.length) sections.push({ key: "mine", label: "My voices", items: mine });
    if (ugc.length) sections.push({ key: "ugc", label: "UGC creators", items: ugc });
    if (more.length) sections.push({ key: "more", label: "More voices", items: more });
    const rows: Array<
      | { kind: "heading"; key: string; label: string; first: boolean }
      | { kind: "voice"; key: string; voice: AudioVoice }
    > = [];
    sections.forEach((section, idx) => {
      if (sections.length > 1) {
        rows.push({ kind: "heading", key: `heading-${section.key}`, label: section.label, first: idx === 0 });
      }
      for (const voice of section.items) {
        rows.push({ kind: "voice", key: voice.id, voice });
      }
    });
    return rows;
  }, [filteredVoices]);

  const handleSelectOption = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      const nextId = event.currentTarget.dataset.voiceId;
      if (!nextId) return;
      stopPreview();
      rememberVoiceId(nextId);
      onChange(nextId);
      setOpen(false);
    },
    [onChange, stopPreview],
  );

  function toggleVoicePreview(voice: AudioVoice | null) {
    if (!voice?.previewUrl) return;
    if (playingId === voice.id) {
      stopPreview();
      return;
    }
    stopPreview();
    const player = new Audio(voice.previewUrl);
    audioRef.current = player;
    setPlayingId(voice.id);
    player.addEventListener("ended", () => {
      if (audioRef.current === player) {
        audioRef.current = null;
        setPlayingId(null);
      }
    });
    player.addEventListener("error", () => {
      if (audioRef.current === player) {
        audioRef.current = null;
        setPlayingId(null);
      }
    });
    void player.play().catch(() => {
      if (audioRef.current === player) {
        audioRef.current = null;
        setPlayingId(null);
      }
    });
  }

  if (ownerId && loading) {
    return (
      <div
        className={cn(
          "flex items-center gap-2 px-2.5 text-xs text-muted",
          embedded ? "h-[42px] rounded-b-[10px] bg-transparent" : "h-10 rounded-xl border border-border bg-card",
        )}
      >
        <Volume2 className="size-3.5 animate-pulse" aria-hidden="true" />
        <span>Loading voices…</span>
      </div>
    );
  }

  if (!ownerId) {
    return (
      <div
        className={cn(
          "flex items-center",
          embedded ? "h-[42px] rounded-b-[10px] pr-2" : "gap-1.5",
        )}
        data-talking-head-voice-picker
      >
        <button
          id={triggerId}
          type="button"
          aria-label="Voice"
          disabled
          title="Sign in to choose a voice"
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2.5 px-2.5 text-left text-xs text-muted disabled:cursor-not-allowed disabled:opacity-75",
            embedded
              ? "h-full rounded-bl-[10px] bg-transparent"
              : "h-10 justify-between rounded-xl border border-border bg-card",
          )}
        >
          {embedded ? (
            <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-border/70 bg-card text-muted">
              <Volume2 className="size-3.5" aria-hidden="true" />
            </span>
          ) : null}
          <span className="min-w-0 flex-1 truncate text-xs text-muted">Choose voice…</span>
          <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled
          aria-label="Preview voice"
          title="Sign in to preview voices"
          className={cn(
            "grid shrink-0 place-items-center border border-border/70 bg-card text-muted opacity-55 disabled:cursor-not-allowed",
            embedded ? "size-7 rounded-full" : "size-10 rounded-xl",
          )}
        >
          <Play className={cn(embedded ? "size-3" : "size-3.5", "fill-current")} aria-hidden="true" />
        </button>
      </div>
    );
  }

  if (error || voices.length === 0) {
    return (
      <div
        className={cn(
          "flex items-center justify-between gap-2 px-2.5 py-2 text-xs",
          embedded ? "min-h-[42px] rounded-b-[10px] bg-transparent" : "rounded-xl border border-border bg-card",
        )}
      >
        <p className="truncate text-muted">
          {error || "No voices available right now."}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => {
            setLoading(true);
            setError(null);
            setReloadTick((tick) => tick + 1);
          }}
          className="h-7 shrink-0 gap-1 px-2 text-[11px]"
        >
          <RefreshCw className="size-3" aria-hidden="true" />
          Retry
        </Button>
      </div>
    );
  }

  const selectedParsed = selectedVoice ? splitVoiceName(selectedVoice.name) : null;
  const selectedVibe = formatMetaTag(selectedVoice?.labels?.descriptive);
  const selectedAccent = formatShortAccent(selectedVoice?.labels?.accent);
  const selectedMeta = selectedVoice
    ? [selectedVibe, selectedAccent].filter(Boolean).join(" · ") ||
      selectedParsed?.tagline ||
      [formatMetaTag(selectedVoice.labels?.gender), formatMetaTag(selectedVoice.labels?.accent)]
        .filter(Boolean)
        .join(" · ")
    : "";
  const selectedSub = selectedVoice && !selectedVoice.available
    ? selectedMeta
      ? `Preview only · ${selectedMeta}`
      : "Preview only · Unavailable for generation"
    : selectedMeta;

  const filterChips: Array<{ id: GenderFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "female", label: "Female" },
    { id: "male", label: "Male" },
    ...(hasPrivateVoices ? [{ id: "private" as const, label: "My voices" }] : []),
  ];

  const handleReload = () => {
    setLoading(true);
    setError(null);
    setReloadTick((tick) => tick + 1);
  };

  return (
    <div className={cn(!embedded && "space-y-1.5")} data-talking-head-voice-picker>
      <div
        className={cn(
          "flex items-center",
          embedded
            ? cn(
                "h-[42px] rounded-b-[10px] pr-2 transition-colors hover:bg-card-muted/70",
                open && "bg-card-muted/80",
              )
            : "gap-1.5",
        )}
      >
        <Popover
          open={open}
          onOpenChange={(nextOpen) => {
            setOpen(nextOpen);
            if (!nextOpen) {
              stopPreview();
              setSearchQuery("");
            }
          }}
        >
          <PopoverTrigger
            id={triggerId}
            type="button"
            aria-label="Voice"
            disabled={disabled}
            className={cn(
              "group flex min-w-0 flex-1 items-center gap-2.5 px-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50",
              embedded
                ? "h-full rounded-bl-[10px] bg-transparent"
                : cn(
                    "h-10 rounded-xl border border-border bg-card hover:border-foreground/35 hover:bg-card-muted/60",
                    open && "border-foreground/45 bg-card-muted/70",
                    showAvailabilityWarning && "border-amber-500/45",
                  ),
            )}
          >
            {selectedVoice ? (
              <span className="size-6 shrink-0 overflow-hidden rounded-full [&_.audio-voice-orb]:!size-6">
                <VoiceOrb id={selectedVoice.id} />
              </span>
            ) : (
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-card-muted text-muted">
                <Volume2 className="size-3.5" aria-hidden="true" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium leading-tight text-foreground-strong">
                {selectedParsed?.shortName || "Choose voice…"}
              </span>
              {selectedSub ? (
                <span className="block truncate text-[11px] leading-tight text-muted">
                  {selectedSub}
                </span>
              ) : null}
            </span>
            <ChevronDown
              className={cn(
                "size-3.5 shrink-0 text-muted transition-transform duration-150",
                open && "rotate-180 text-foreground",
              )}
              aria-hidden="true"
            />
          </PopoverTrigger>

          <PopoverContent
            align="start"
            sideOffset={6}
            data-talking-head-voice-popover
            className="w-[min(360px,calc(100vw-2rem))] gap-2.5 rounded-2xl border border-border/90 bg-card/98 p-3 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground-strong">Choose voice</span>
              <span className="text-[11px] tabular-nums text-muted">
                {filteredVoices.length} of {voices.length}
              </span>
            </div>

            {showAvailabilityWarning ? (
              <div
                role="alert"
                data-voice-popover-warning
                className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-700 dark:text-amber-200"
              >
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">{warningText}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleReload}
                  className="shrink-0 font-semibold underline underline-offset-2 hover:opacity-80 disabled:opacity-50"
                >
                  Refresh
                </button>
              </div>
            ) : null}

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                id={searchId}
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search name, tone, accent…"
                aria-label="Search voices"
                className="h-8 w-full rounded-lg border border-border/80 bg-background/70 pl-8 pr-7 text-xs text-foreground placeholder:text-muted focus:border-foreground/50 focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  aria-label="Clear voice search"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-foreground"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div role="group" aria-label="Filter voices" className="flex flex-wrap items-center gap-1">
              {filterChips.map((chip) => {
                const active = genderFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setGenderFilter(chip.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                      active
                        ? "border-foreground bg-foreground text-background"
                        : "border-border/80 bg-background/50 text-muted hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div
              role="listbox"
              aria-label="Available voices"
              className="max-h-[296px] space-y-1 overflow-y-auto overscroll-contain pr-0.5"
            >
              {voiceRows.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted">
                  No voices match your search.
                </p>
              ) : (
                voiceRows.map((row) => {
                  if (row.kind === "heading") {
                    return (
                      <div
                        key={row.key}
                        className={cn(
                          "px-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted",
                          row.first ? "pt-0.5" : "pt-2",
                        )}
                      >
                        {row.label}
                      </div>
                    );
                  }
                  const voice = row.voice;
                  const isSelected = voice.id === selectedVoice?.id;
                  const isPlaying = playingId === voice.id;
                  const parsed = splitVoiceName(voice.name);
                  const tags = buildVoiceTags(voice);
                  const subtitle = parsed.tagline || voice.description;
                  const unavailable = !voice.available;
                  return (
                    <div
                      key={voice.id}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={unavailable || undefined}
                      className={cn(
                        "flex items-center gap-2 rounded-xl border px-2 py-1.5 transition-colors",
                        isSelected
                          ? "border-primary/60 bg-primary/10"
                          : "border-transparent bg-background/40 hover:border-border/80 hover:bg-card-muted/70",
                        unavailable && "opacity-75",
                      )}
                    >
                      <button
                        type="button"
                        data-voice-id={voice.id}
                        onClick={handleSelectOption}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <span className="size-7 shrink-0 overflow-hidden rounded-full [&_.audio-voice-orb]:!size-7">
                          <VoiceOrb id={voice.id} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-foreground-strong">
                              {parsed.shortName}
                            </span>
                            {isSelected ? (
                              <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                            ) : null}
                            {unavailable ? (
                              <span className="shrink-0 rounded-full border border-amber-500/35 bg-amber-500/10 px-1.5 py-px text-[10px] font-medium text-amber-700 dark:text-amber-200">
                                Preview only
                              </span>
                            ) : null}
                          </span>
                          {subtitle ? (
                            <span className="block truncate text-[11px] text-muted">
                              {subtitle}
                            </span>
                          ) : null}
                          {tags.length > 0 ? (
                            <span className="mt-0.5 flex flex-wrap gap-1">
                              {tags.map((tag, tagIdx) => (
                                <span
                                  key={tag}
                                  className={cn(
                                    "rounded-full px-1.5 py-px text-[10px] font-medium",
                                    tagIdx === 0 && !voice.private
                                      ? "bg-primary/10 text-primary"
                                      : "bg-card-muted/90 text-muted",
                                  )}
                                >
                                  {tag}
                                </span>
                              ))}
                            </span>
                          ) : null}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={!voice.previewUrl}
                        aria-label={
                          isPlaying
                            ? `Stop ${parsed.shortName} preview`
                            : `Play ${parsed.shortName} preview`
                        }
                        title={voice.previewUrl ? `Preview ${parsed.shortName}` : "No sample preview"}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleVoicePreview(voice);
                        }}
                        className={cn(
                          "grid size-7 shrink-0 place-items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                          isPlaying
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border/80 bg-card text-foreground hover:border-foreground/50 hover:bg-card-muted",
                        )}
                      >
                        {isPlaying ? (
                          <Square className="size-2.5 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="size-3 fill-current" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </PopoverContent>
        </Popover>

        {embedded ? (
          <button
            type="button"
            disabled={disabled || !selectedVoice?.previewUrl}
            aria-label={
              playingId === selectedVoice?.id
                ? `Stop ${selectedVoice?.name ?? "voice"} preview`
                : `Listen to ${selectedVoice?.name ?? "voice"} preview`
            }
            title={selectedVoice?.previewUrl ? "Listen to selected voice" : "No sample preview"}
            onClick={() => toggleVoicePreview(selectedVoice)}
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-40",
              playingId === selectedVoice?.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border/75 bg-card text-foreground hover:border-foreground/50 hover:bg-card-muted",
            )}
          >
            {playingId === selectedVoice?.id ? (
              <Square className="size-2.5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="size-3 fill-current" aria-hidden="true" />
            )}
          </button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            disabled={disabled || !selectedVoice?.previewUrl}
            aria-label={
              playingId === selectedVoice?.id
                ? `Stop ${selectedVoice?.name ?? "voice"} preview`
                : `Listen to ${selectedVoice?.name ?? "voice"} preview`
            }
            title={selectedVoice?.previewUrl ? "Listen to selected voice" : "No sample preview"}
            onClick={() => toggleVoicePreview(selectedVoice)}
            className="size-10 shrink-0 rounded-xl"
          >
            {playingId === selectedVoice?.id ? (
              <Square className="size-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="size-3.5 fill-current" aria-hidden="true" />
            )}
          </Button>
        )}
      </div>

      {showAvailabilityWarning ? (
        <div
          role="status"
          data-voice-availability-warning
          className={cn(
            "flex items-start justify-between gap-2 border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-snug text-amber-700 dark:text-amber-200",
            embedded ? "border-t" : "rounded-lg border",
          )}
        >
          <span className="min-w-0 flex-1">{warningText}</span>
          <button
            type="button"
            disabled={disabled}
            onClick={handleReload}
            className="shrink-0 font-semibold underline underline-offset-2 hover:opacity-80 disabled:opacity-50"
          >
            Refresh
          </button>
        </div>
      ) : null}
    </div>
  );
}
