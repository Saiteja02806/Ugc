"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import dynamic from "next/dynamic";
import { Maximize, Move, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";

const FormatVideoTextOverlay = dynamic(
  () => import("@/components/explore/format-video-text-overlay").then((mod) => mod.FormatVideoTextOverlay),
  { ssr: false }
);
import styles from "@/components/explore/workflow-sequence-preview.module.css";
import { WorkflowCaptionOverlay, type SequenceCaptions } from "./workflow-caption-overlay";
import { createSequencePreviewTimeline, sequencePreviewActiveImageOverlays, sequencePreviewAudioState, sequencePreviewOverlays, sequencePreviewPosition,
  sequencePreviewProjection, validateSequencePreviewAudio, type SequencePreviewAudio, type SequencePreviewImageOverlay, type SequencePreviewSegment, type SequencePreviewTimeline } from "@/lib/explore/sequence-preview";

export type { SequencePreviewAudio, SequencePreviewImageOverlay, SequencePreviewSegment } from "@/lib/explore/sequence-preview";
type Props = { segments: readonly SequencePreviewSegment[]; backgroundAudio?: SequencePreviewAudio | null; active?: boolean;
  outputWidth?: number; outputHeight?: number; className?: string; onPlaybackStart?: () => void; playbackDisabledReason?: string | null; playbackWarning?: string | null; showDescription?: boolean; captions?: SequenceCaptions | null;
  imageOverlays?: readonly SequencePreviewImageOverlay[];
  selectedImageOverlayIndex?: number;
  onSelectImageOverlay?: (index: number) => void;
  onImageOverlayMove?: (index: number, x: number, y: number) => void;
  onTimeChange?: (timeMs: number) => void;
  seekRequest?: { timeMs: number; token: number } | null;
};
const stamp = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const clockNowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

function imageOverlayPreviewPositionStyle(overlay: SequencePreviewImageOverlay): CSSProperties {
  if (overlay.placement === "fullscreen_cutaway") {
    return { position: "absolute", inset: 0 };
  }
  const widthPct = `${Math.round(overlay.widthFraction * 1000) / 10}%`;
  const base: CSSProperties = { position: "absolute", width: widthPct, maxHeight: "56%", display: "flex", justifyContent: "center" };
  if (overlay.x !== undefined && overlay.y !== undefined) {
    return { ...base, left: `${overlay.x * 100}%`, top: `${overlay.y * 100}%`, transform: "translate(-50%, -50%)" };
  }
  switch (overlay.placement) {
    case "top_left":
      return { ...base, left: "4%", top: "9%" };
    case "top_right":
      return { ...base, right: "4%", top: "9%" };
    case "center":
      return { ...base, left: "50%", top: "50%", transform: "translate(-50%, -50%)" };
    case "bottom_center":
      return { ...base, left: "50%", top: "72%", transform: "translate(-50%, -50%)" };
    case "top_center":
    default:
      return { ...base, left: "50%", top: "24%", transform: "translate(-50%, -50%)" };
  }
}

/** Local playback never submits a render or changes publication readiness. */
export function WorkflowSequencePreview({ segments, backgroundAudio, active = true, outputWidth, outputHeight, className, onPlaybackStart, playbackDisabledReason, playbackWarning, showDescription = true, captions, imageOverlays, selectedImageOverlayIndex, onSelectImageOverlay, onImageOverlayMove, onTimeChange, seekRequest }: Props) {
  let timeline: SequencePreviewTimeline;
  try { timeline = createSequencePreviewTimeline(segments); if (backgroundAudio) validateSequencePreviewAudio(backgroundAudio); }
  catch (error) { return <p role="alert" className="text-sm leading-6 text-destructive">{error instanceof Error ? error.message : "Choose your video again to preview it."}</p>; }
  const firstVideo = timeline.entries.find(entry => entry.mediaKind !== "image") ?? timeline.entries[0];
  const width = outputWidth ?? firstVideo.width, height = outputHeight ?? firstVideo.height;
  try { for (const entry of timeline.entries) if (entry.mediaKind !== "image") sequencePreviewProjection(entry, entry.sourceStartMs, width, height); }
  catch (error) { return <p role="alert" className="text-sm leading-6 text-destructive">{error instanceof Error ? error.message : "Review your crop before previewing."}</p>; }
  // A changed clip/audio draft gets a fresh paused session; overlay tweaks keep the playhead live.
  return <SequencePreviewSession key={JSON.stringify([segments, backgroundAudio, width, height, active])} timeline={timeline}
    backgroundAudio={backgroundAudio} active={active} width={width} height={height} className={className}
    onPlaybackStart={onPlaybackStart} playbackDisabledReason={playbackDisabledReason} playbackWarning={playbackWarning} showDescription={showDescription} captions={captions}
    imageOverlays={imageOverlays} selectedImageOverlayIndex={selectedImageOverlayIndex} onSelectImageOverlay={onSelectImageOverlay} onImageOverlayMove={onImageOverlayMove} onTimeChange={onTimeChange} seekRequest={seekRequest} />;
}

function SequencePreviewSession({ timeline, backgroundAudio, active, width, height, className, onPlaybackStart, playbackDisabledReason, playbackWarning, showDescription, captions, imageOverlays, selectedImageOverlayIndex, onSelectImageOverlay, onImageOverlayMove, onTimeChange, seekRequest }: {
  timeline: SequencePreviewTimeline; backgroundAudio?: SequencePreviewAudio | null; active: boolean; width: number; height: number; className?: string;
  onPlaybackStart?: () => void; playbackDisabledReason?: string | null; playbackWarning?: string | null;
  showDescription?: boolean;
  captions?: SequenceCaptions | null;
  imageOverlays?: readonly SequencePreviewImageOverlay[];
  selectedImageOverlayIndex?: number;
  onSelectImageOverlay?: (index: number) => void;
  onImageOverlayMove?: (index: number, x: number, y: number) => void;
  onTimeChange?: (timeMs: number) => void;
  seekRequest?: { timeMs: number; token: number } | null;
}) {
  const playbackStatusId = useId();
  const blockedReason = playbackDisabledReason ?? (!active ? "Open this preview to play it." : null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]), layers = useRef<(HTMLDivElement | null)[]>([]);
  const overlayVideos = useRef<Record<string, HTMLVideoElement | null>>({});
  const addedAudio = useRef<(HTMLAudioElement | null)[]>([]), background = useRef<HTMLAudioElement | null>(null), surface = useRef<HTMLElement | null>(null);
  const stageFrame = useRef<HTMLDivElement | null>(null);
  const referenceAudio = useRef<(HTMLAudioElement | null)[]>([]);
  const runtime = useRef({ index: 0, timeMs: 0, playing: false, buffering: false, epoch: 0, frame: 0, mounted: true, lastUi: -1000, overlayKey: "", imageClockOrigin: 0, imageStartOffsetMs: 0 });
  const dragOverlay = useRef<{ index: number; pointerId: number } | null>(null);
  const lastSeekToken = useRef<number | null>(null);
  const onTimeChangeRef = useRef(onTimeChange);
  useEffect(() => { onTimeChangeRef.current = onTimeChange; }, [onTimeChange]);
  const [timeMs, setTimeMs] = useState(0), [playing, setPlaying] = useState(false), [waiting, setWaiting] = useState(false);
  const [muted, setMuted] = useState(false), [error, setError] = useState<string | null>(null);
  const position = sequencePreviewPosition(timeline, timeMs), visible = position.index;
  const mute = useRef(false);

  function syncOverlayVideos(nowMs: number, shouldPlay: boolean) {
    for (const overlay of imageOverlays ?? []) {
      if (overlay.mediaKind !== "video") continue;
      const vid = overlayVideos.current[overlay.id];
      if (!vid) continue;
      vid.muted = true;
      const isVisible = nowMs >= overlay.startMs && nowMs < overlay.endMs;
      if (!isVisible) {
        if (!vid.paused) vid.pause();
        continue;
      }
      const rawOffsetSec = Math.max(0, (nowMs - overlay.startMs) / 1000);
      const targetSec = Number.isFinite(vid.duration) && vid.duration > 0.05 ? rawOffsetSec % vid.duration : rawOffsetSec;
      if (vid.readyState >= 1 && Math.abs(vid.currentTime - targetSec) > 0.2) {
        try { vid.currentTime = targetSec; } catch { /* ignore unseekable readiness window */ }
      }
      if (shouldPlay) {
        if (vid.paused) void vid.play().catch(() => {});
      } else if (!vid.paused) {
        vid.pause();
      }
    }
  }

  function pauseMedia() {
    runtime.current.playing = false; runtime.current.buffering = false; runtime.current.epoch++;
    cancelAnimationFrame(runtime.current.frame);
    for (const video of videos.current) video?.pause();
    for (const video of Object.values(overlayVideos.current)) video?.pause();
    for (const audio of addedAudio.current) audio?.pause();
    for (const audio of referenceAudio.current) audio?.pause();
    background.current?.pause();
  }
  function pause() { pauseMedia(); if (runtime.current.mounted) { setPlaying(false); setWaiting(false); } }
  function fail(message: string) { pause(); if (runtime.current.mounted) setError(message); }

  useEffect(() => {
    const current = runtime.current, players = videos.current, ovPlayers = overlayVideos.current, sounds = addedAudio.current, references = referenceAudio.current, music = background.current;
    current.mounted = true;
    const hidden = () => { if (document.hidden) pause(); };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      current.mounted = false; current.playing = false; current.epoch++; cancelAnimationFrame(current.frame);
      for (const player of players) player?.pause(); for (const player of Object.values(ovPlayers)) player?.pause(); for (const sound of sounds) sound?.pause(); for (const sound of references) sound?.pause(); music?.pause();
      document.removeEventListener("visibilitychange", hidden);
    };
    // The keyed session owns an immutable draft. Changing the draft remounts it paused.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function syncSound(audio: HTMLAudioElement | null, track: SequencePreviewAudio | null | undefined, elapsed: number, target: number) {
    if (!audio || !track || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    if (audio.duration > 600) { fail("Choose preview audio up to 10 minutes long."); return; }
    const state = sequencePreviewAudioState(audio.duration * 1000, track, elapsed, target);
    audio.volume = track.volume * state.gain; audio.muted = mute.current;
    if (!state.audible) { audio.pause(); return; }
    const seconds = state.positionMs / 1000;
    if (Math.abs(audio.currentTime - seconds) > .12) audio.currentTime = seconds;
    const currentEntry = timeline.entries[runtime.current.index];
    const visualActive = currentEntry?.mediaKind === "image" || !videos.current[runtime.current.index]?.paused;
    if (runtime.current.playing && !runtime.current.buffering && visualActive) {
      if (audio.paused) {
        const epoch = runtime.current.epoch;
        void audio.play().then(() => { if (epoch !== runtime.current.epoch || !runtime.current.playing) audio.pause(); })
          .catch(() => { if (epoch === runtime.current.epoch && runtime.current.mounted) fail("The selected audio could not play. Try again or choose another track."); });
      }
    } else audio.pause();
  }
  function draw(force = false) {
    const current = runtime.current, entry = timeline.entries[current.index];
    if (!entry) return;
    let elapsed = 0;
    if (entry.mediaKind === "image") {
      elapsed = current.playing
        ? Math.max(0, Math.min(entry.durationMs, current.imageStartOffsetMs + (clockNowMs() - current.imageClockOrigin)))
        : Math.max(0, Math.min(entry.durationMs, current.timeMs - entry.startMs));
      current.timeMs = entry.startMs + elapsed;
    } else {
      const player = videos.current[current.index];
      if (!player) return;
      elapsed = Math.max(0, Math.min(entry.durationMs, player.currentTime * 1000 - entry.sourceStartMs));
      current.timeMs = entry.startMs + elapsed;
      const style = sequencePreviewProjection(entry, player.currentTime * 1000, width, height), layer = layers.current[current.index];
      if (layer) { layer.style.left = `${style.left}%`; layer.style.top = `${style.top}%`; }
      player.volume = entry.muteOriginalAudio ? 0 : (entry.editing?.originalVolume ?? 1);
      player.muted = mute.current;
    }
    for (const [index, audio] of addedAudio.current.entries()) {
      if (index === current.index) syncSound(audio, entry.addedAudio, elapsed, entry.durationMs); else audio?.pause();
    }
    for (const [index, audio] of referenceAudio.current.entries()) {
      if (index === current.index) syncSound(audio, entry.referenceAudio, elapsed, entry.durationMs); else audio?.pause();
    }
    syncSound(background.current, backgroundAudio, current.timeMs, timeline.durationMs);
    syncOverlayVideos(current.timeMs, current.playing && !current.buffering);
    const activeImagesKey = sequencePreviewActiveImageOverlays(imageOverlays, current.timeMs).map(({ index }) => index).join(",");
    const overlayKey = `${current.index}:${sequencePreviewOverlays(entry, elapsed).map(text => `${text.startMs}:${text.endMs}`).join(",")}:${activeImagesKey}`;
    if (force || current.timeMs - current.lastUi >= (captions || entry.mediaKind === "image" ? 33 : 100) || current.overlayKey !== overlayKey) {
      current.lastUi = current.timeMs; current.overlayKey = overlayKey;
      if (current.mounted) {
        setTimeMs(current.timeMs);
        onTimeChangeRef.current?.(current.timeMs);
      }
    }
  }
  async function playCurrent() {
    const current = runtime.current, entry = timeline.entries[current.index];
    if (!active || playbackDisabledReason || !entry || !current.mounted) return;
    const epoch = ++current.epoch;
    current.playing = true; current.buffering = false; setPlaying(true); setError(null);
    if (entry.mediaKind === "image") {
      current.imageStartOffsetMs = Math.max(0, Math.min(entry.durationMs, current.timeMs - entry.startMs));
      current.imageClockOrigin = clockNowMs();
      onPlaybackStart?.();
      draw(true); cancelAnimationFrame(current.frame); current.frame = requestAnimationFrame(tick);
      return;
    }
    const player = videos.current[current.index];
    if (!player) return;
    try {
      await player.play();
      if (epoch !== current.epoch || !current.playing || !active || !current.mounted) { player.pause(); return; }
      onPlaybackStart?.();
      draw(true); cancelAnimationFrame(current.frame); current.frame = requestAnimationFrame(tick);
    } catch {
      if (epoch === current.epoch && current.mounted) fail("This preview could not start. Try playing it again.");
    }
  }
  function finishSegment() {
    const current = runtime.current;
    if (!current.playing) return;
    videos.current[current.index]?.pause(); addedAudio.current[current.index]?.pause(); referenceAudio.current[current.index]?.pause();
    if (current.index + 1 >= timeline.entries.length) {
      pause(); current.timeMs = timeline.durationMs; setTimeMs(timeline.durationMs); onTimeChangeRef.current?.(timeline.durationMs); return;
    }
    current.index++;
    const entry = timeline.entries[current.index], player = videos.current[current.index];
    current.timeMs = entry.startMs; setTimeMs(entry.startMs); current.lastUi = entry.startMs;
    current.imageStartOffsetMs = 0; current.imageClockOrigin = clockNowMs();
    onTimeChangeRef.current?.(entry.startMs);
    if (player && entry.mediaKind !== "image") player.currentTime = entry.sourceStartMs / 1000;
    void playCurrent();
  }
  function tick() {
    const current = runtime.current, entry = timeline.entries[current.index];
    if (!current.mounted || !current.playing || !entry) return;
    if (entry.mediaKind === "image") {
      const elapsed = current.imageStartOffsetMs + (clockNowMs() - current.imageClockOrigin);
      if (elapsed >= entry.durationMs - 1) { finishSegment(); return; }
      draw(); current.frame = requestAnimationFrame(tick);
      return;
    }
    const player = videos.current[current.index];
    if (!player) return;
    if (player.currentTime * 1000 >= entry.sourceEndMs - .5 || player.ended) { finishSegment(); return; }
    draw(); current.frame = requestAnimationFrame(tick);
  }
  function seek(nextMs: number) {
    const wasPlaying = runtime.current.playing;
    pauseMedia();
    const next = sequencePreviewPosition(timeline, nextMs);
    runtime.current.index = next.index; runtime.current.timeMs = next.timeMs; runtime.current.lastUi = next.timeMs;
    runtime.current.imageStartOffsetMs = next.localMs; runtime.current.imageClockOrigin = clockNowMs();
    const player = videos.current[next.index];
    if (player && next.entry.mediaKind !== "image") player.currentTime = next.sourceMs / 1000;
    setTimeMs(next.timeMs); onTimeChangeRef.current?.(next.timeMs); draw(true);
    if (wasPlaying && !next.ended) void playCurrent(); else setPlaying(false);
  }
  useEffect(() => {
    if (!seekRequest || seekRequest.token === lastSeekToken.current) return;
    lastSeekToken.current = seekRequest.token;
    seek(seekRequest.timeMs);
    // Imperative seek requests originate from sibling timing controls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seekRequest?.token]);
  function toggle() {
    if (runtime.current.playing) { pause(); return; }
    if (runtime.current.timeMs >= timeline.durationMs) seek(0);
    void playCurrent();
  }

  function handleOverlayDragStart(event: ReactPointerEvent<HTMLDivElement>, index: number) {
    if (!onImageOverlayMove || event.button !== 0 || !stageFrame.current) return;
    event.preventDefault();
    event.stopPropagation();
    pause();
    onSelectImageOverlay?.(index);
    dragOverlay.current = { index, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  function handleOverlayDragMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragOverlay.current || dragOverlay.current.pointerId !== event.pointerId || !stageFrame.current || !onImageOverlayMove) return;
    const rect = stageFrame.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0.08, Math.min(0.92, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0.08, Math.min(0.92, (event.clientY - rect.top) / rect.height));
    onImageOverlayMove(dragOverlay.current.index, Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000);
  }
  function handleOverlayDragEnd() {
    dragOverlay.current = null;
  }

  const activeOverlays = sequencePreviewActiveImageOverlays(imageOverlays, timeMs);

  return <section ref={surface} data-sequence-preview className={`${styles.preview} ${className ?? ""}`} aria-label="Combined video preview" style={{ "--sequence-aspect": width / height } as CSSProperties}>
    <div className={styles.stage}>
      <div ref={stageFrame} data-sequence-player className={styles.frame} aria-label={`${timeline.entries[visible].label} preview`}>
        {timeline.entries.map((entry, index) => {
          if (entry.mediaKind === "image") {
            const progress = index === visible ? Math.max(0, Math.min(1, position.localMs / Math.max(1, entry.durationMs))) : 0;
            const scale = entry.imageMotion === "zoom_in" ? 1 + 0.08 * progress : entry.imageMotion === "zoom_out" ? 1.08 - 0.08 * progress : 1;
            const srcAspect = entry.width / Math.max(1, entry.height);
            const canvasAspect = width / Math.max(1, height);
            const needsBackdrop = Math.abs(srcAspect / canvasAspect - 1) > 0.08;
            return <div key={entry.id} ref={node => { layers.current[index] = node; }} hidden={visible !== index} className="absolute inset-0 overflow-hidden bg-black">
              {needsBackdrop ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={entry.url} alt="" aria-hidden="true" className="absolute inset-0 size-full scale-110 object-cover opacity-50 blur-xl brightness-50" />
              ) : null}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={entry.url}
                alt={entry.label}
                className={needsBackdrop ? "relative z-[1] size-full object-contain p-[4%]" : "relative z-[1] size-full object-cover"}
                style={{ transform: `scale(${scale.toFixed(4)})`, transformOrigin: "center center" }}
              />
            </div>;
          }
          const projection = sequencePreviewProjection(entry, entry.sourceStartMs, width, height);
          const style: CSSProperties = { position: "absolute", left: `${projection.left}%`, top: `${projection.top}%`, width: `${projection.width}%`, height: `${projection.height}%` };
          return <div key={entry.id} ref={node => { layers.current[index] = node; }} hidden={visible !== index} style={style}>
            <video ref={node => { videos.current[index] = node; }} src={entry.url} preload="auto" playsInline aria-hidden="true" tabIndex={-1}
              className="size-full object-fill" style={{ width: "100%", height: "100%", maxWidth: "none", maxHeight: "none", objectFit: "fill" }} onLoadedMetadata={event => {
                const player = event.currentTarget;
                if (!Number.isFinite(player.duration) || player.duration * 1000 + 50 < entry.sourceEndMs) { fail(`The ${entry.label.toLowerCase()} has changed. Choose it again to preview.`); return; }
                player.volume = entry.muteOriginalAudio ? 0 : (entry.editing?.originalVolume ?? 1); player.muted = mute.current;
                player.currentTime = index === runtime.current.index ? sequencePreviewPosition(timeline, runtime.current.timeMs).sourceMs / 1000 : entry.sourceStartMs / 1000;
                if (index === runtime.current.index) draw(true);
              }} onSeeked={() => { if (index === runtime.current.index) draw(true); }}
              onWaiting={() => { if (index === runtime.current.index && runtime.current.playing) { runtime.current.buffering = true; setWaiting(true); background.current?.pause(); addedAudio.current[index]?.pause(); referenceAudio.current[index]?.pause(); } }}
              onPlaying={() => { if (index === runtime.current.index) { runtime.current.buffering = false; setWaiting(false); draw(true); } }}
              onPause={event => { if (index === runtime.current.index && runtime.current.playing && event.currentTarget.paused && !event.currentTarget.ended &&
                event.currentTarget.currentTime * 1000 < entry.sourceEndMs - .5) pause(); }}
              onEnded={() => { if (index === runtime.current.index) finishSegment(); }}
              onError={() => fail(`The ${entry.label.toLowerCase()} preview is unavailable. Choose this clip again.`)} />
            {index === visible ? sequencePreviewOverlays(entry, position.localMs).map((text, overlayIndex) =>
              <FormatVideoTextOverlay key={overlayIndex} label={`${entry.label} text overlay ${overlayIndex + 1}`} text={text} width={entry.width} height={entry.height} />) : null}
          </div>;
        })}
        {activeOverlays.map(({ overlay, index }) => {
          const isCutaway = overlay.placement === "fullscreen_cutaway";
          const isVideoOverlay = overlay.mediaKind === "video";
          const editable = Boolean(onImageOverlayMove) && !isCutaway;
          const isSelected = selectedImageOverlayIndex === index;
          return <div
            key={overlay.id}
            data-image-overlay={index}
            data-overlay-media-kind={isVideoOverlay ? "video" : "image"}
            style={imageOverlayPreviewPositionStyle(overlay)}
            className={isCutaway ? "z-[5] overflow-hidden bg-black" : `z-[5] ${editable ? "cursor-grab active:cursor-grabbing" : "pointer-events-none"}`}
            onPointerDown={editable ? event => handleOverlayDragStart(event, index) : undefined}
            onPointerMove={editable ? handleOverlayDragMove : undefined}
            onPointerUp={editable ? handleOverlayDragEnd : undefined}
            onPointerCancel={editable ? handleOverlayDragEnd : undefined}
            onLostPointerCapture={editable ? handleOverlayDragEnd : undefined}
          >
            {isCutaway ? (
              isVideoOverlay ? (
                <video
                  ref={node => { overlayVideos.current[overlay.id] = node; }}
                  src={overlay.url}
                  muted
                  loop
                  playsInline
                  preload="auto"
                  aria-label={overlay.label}
                  onLoadedMetadata={() => syncOverlayVideos(runtime.current.timeMs, runtime.current.playing && !runtime.current.buffering)}
                  className="relative z-[1] size-full bg-black object-contain"
                />
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={overlay.url} alt="" aria-hidden="true" className="absolute inset-0 size-full scale-110 object-cover opacity-50 blur-xl brightness-50" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={overlay.url} alt={overlay.label} className="relative z-[1] size-full object-contain p-[4%]" />
                </>
              )
            ) : (
              <div className={`relative max-h-full w-full overflow-hidden bg-black/80 shadow-[0_10px_28px_rgba(0,0,0,0.48)] ${overlay.roundedCorners !== false ? "rounded-xl" : "rounded-none"} ${editable && isSelected ? "ring-2 ring-dashed ring-white/80" : "ring-1 ring-white/25"}`}>
                {isVideoOverlay ? (
                  <video
                    ref={node => { overlayVideos.current[overlay.id] = node; }}
                    src={overlay.url}
                    muted
                    loop
                    playsInline
                    preload="auto"
                    aria-label={overlay.label}
                    onLoadedMetadata={() => syncOverlayVideos(runtime.current.timeMs, runtime.current.playing && !runtime.current.buffering)}
                    className="pointer-events-none block max-h-full w-full select-none object-contain"
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={overlay.url} alt={overlay.label} draggable={false} className="block max-h-full w-full select-none object-contain" />
                )}
                {editable ? (
                  <span aria-hidden="true" className="pointer-events-none absolute right-1.5 top-1.5 grid size-5 place-items-center rounded bg-black/65 text-white">
                    <Move className="size-3" />
                  </span>
                ) : null}
              </div>
            )}
          </div>;
        })}
        {captions && Math.abs(captions.transcript.durationMs - timeline.durationMs) <= 150 ? <WorkflowCaptionOverlay captions={captions} timeMs={timeMs} width={width} height={height} /> : null}
        {waiting && active ? <div role="status" className="absolute inset-0 grid place-items-center bg-black/30 text-sm text-white">Loading next frame…</div> : null}
      </div>
    </div>
    <div className={styles.controls}>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={playing && active ? "Pause combined preview" : "Play combined preview"} aria-describedby={blockedReason || playbackWarning ? playbackStatusId : undefined} disabled={Boolean(blockedReason)} onClick={toggle}>{playing && active ? <Pause className="size-4" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}</Button>
      <input type="range" min={0} max={timeline.durationMs} step={50} value={timeMs} disabled={!active} aria-label="Combined preview position"
        aria-valuetext={`${stamp(timeMs)} of ${stamp(timeline.durationMs)}, ${timeline.entries[visible].label}`} className="min-w-0 flex-1 accent-primary" onChange={event => seek(Number(event.target.value))} />
      <span className="whitespace-nowrap text-xs tabular-nums text-muted">{stamp(timeMs)} / {stamp(timeline.durationMs)}</span>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={muted ? "Unmute combined preview" : "Mute combined preview"} aria-pressed={muted} onClick={() => {
        mute.current = !mute.current; setMuted(mute.current); draw(true);
      }}>{muted ? <VolumeX className="size-4" aria-hidden="true" /> : <Volume2 className="size-4" aria-hidden="true" />}</Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="View combined preview fullscreen" onClick={() => {
        const target = surface.current;
        if (target?.requestFullscreen) void target.requestFullscreen().catch(() => setError("Fullscreen is unavailable in this browser."));
      }}><Maximize className="size-4" aria-hidden="true" /></Button>
    </div>
    {showDescription ? <p className="text-center text-xs leading-5 text-muted">Preview · {timeline.entries.map(entry => entry.label).join(" → ")}. Your publishing file prepares separately.</p> : null}
    {blockedReason || playbackWarning ? <p id={playbackStatusId} role="status" className="text-center text-xs leading-5 text-muted">{blockedReason ?? playbackWarning}</p> : null}
    {error ? <div role="alert" className="text-sm leading-6 text-destructive">{error} <Button type="button" variant="ghost" size="sm" onClick={() => {
      for (const player of videos.current) player?.load(); for (const sound of addedAudio.current) sound?.load(); for (const sound of referenceAudio.current) sound?.load(); background.current?.load();
      setError(null); seek(0);
    }}>Retry preview</Button></div> : null}
    {backgroundAudio ? <audio ref={background} src={backgroundAudio.url} preload="auto" loop={backgroundAudio.playback === "repeat"} aria-label="Combined background audio"
      onLoadedMetadata={() => draw(true)} onError={() => fail("Your background audio preview is unavailable. Choose another track.")} /> : null}
    {timeline.entries.map((entry, index) => entry.addedAudio ? <audio key={entry.id} ref={node => { addedAudio.current[index] = node; }} src={entry.addedAudio.url}
      preload="auto" loop={entry.addedAudio.playback === "repeat"} aria-label={`${entry.label} added audio`} onLoadedMetadata={() => draw(true)}
      onError={() => fail(`The added audio for ${entry.label.toLowerCase()} could not load. Choose another track.`)} /> : null)}
    {timeline.entries.map((entry, index) => entry.referenceAudio ? <audio key={entry.id} ref={node => { referenceAudio.current[index] = node; }} src={entry.referenceAudio.url}
      preload="auto" loop={entry.referenceAudio.playback === "repeat"} aria-label={`${entry.label} reference audio`} onLoadedMetadata={() => draw(true)}
      onError={() => fail(`The reference audio for ${entry.label.toLowerCase()} could not load. Choose this clip again.`)} /> : null)}
  </section>;
}
