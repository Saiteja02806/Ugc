"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import tools from "./format-video-editor.module.css";
import { Button } from "@/components/ui/button";
import styles from "@/components/explore/format-workspace.module.css";
import { applyFormatTextPreset, REFERENCE_FORMAT_TEXT_STYLE, EXPLORE_TEXT_FONTS, exploreTextWeights, resolveExploreTextWeight, exploreTextFontFamily, MAX_FORMAT_TEXT_OVERLAYS, type ExploreFormatText, type FormatTextPreset, type ExploreTextFont, type ExploreTextWeight } from "@/worker/src/lib/explore-format-edit";
import "./explore-text-fonts.css";

const field = "w-full rounded-lg border border-border bg-card-muted px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-focus";
const DEFAULT_OVERLAY_SPAN_MS = 3000;
const MIN_OVERLAY_SPAN_MS = 300;
const QUICK_DURATION_PRESETS_MS = [1500, 3000, 5000] as const;

export type OverlayTimingItem = {
  id: string | number;
  label: string;
  startMs: number;
  endMs: number;
};

const formatSec = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
const roundStepMs = (ms: number) => Math.round(ms / 100) * 100;

/** Shared visual draggable range bar for BOTH timed text overlays AND image/screenshot pop-ups.
 * Lets creators slide a 3s overlay anywhere, resize edges live, or snap to the playhead with zero math. */
export function OverlayTimingBar({
  durationMs,
  startMs,
  endMs,
  timeMs,
  items = [],
  selectedIndex = 0,
  onSelect,
  onChange,
  onSeek,
  startInputLabel = "Text start time",
  endInputLabel = "Text end time",
  showInputs = true,
  disabled = false,
}: {
  durationMs: number;
  startMs: number;
  endMs: number;
  timeMs: number;
  items?: readonly OverlayTimingItem[];
  selectedIndex?: number;
  onSelect?: (index: number) => void;
  onChange: (startMs: number, endMs: number) => void;
  onSeek: (timeMs: number) => void;
  startInputLabel?: string;
  endInputLabel?: string;
  showInputs?: boolean;
  disabled?: boolean;
}) {
  const track = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ mode: "start" | "end" | "move"; originMs: number; startMs: number; endMs: number } | null>(null);
  const length = Math.max(1000, Math.round(durationMs));
  const minSpan = Math.min(MIN_OVERLAY_SPAN_MS, length);
  const safeStart = Math.max(0, Math.min(length - minSpan, Math.round(startMs)));
  const safeEnd = Math.max(safeStart + minSpan, Math.min(length, Math.round(endMs)));
  const safeTime = Math.max(0, Math.min(length, Math.round(timeMs)));
  const currentSpan = safeEnd - safeStart;
  const pct = (value: number) => Math.max(0, Math.min(100, (value / length) * 100));

  function msAt(event: PointerEvent<HTMLDivElement>) {
    const bounds = track.current?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0) return safeStart;
    return roundStepMs(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * length);
  }

  function applyRange(nextStart: number, nextEnd: number, seekTo?: number) {
    const clampedStart = Math.max(0, Math.min(length - minSpan, Math.round(nextStart)));
    const clampedEnd = Math.max(clampedStart + minSpan, Math.min(length, Math.round(nextEnd)));
    onChange(clampedStart, clampedEnd);
    if (seekTo !== undefined) onSeek(Math.max(0, Math.min(length - 1, Math.round(seekTo))));
  }

  function onTrackPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0 || !track.current) return;
    const targetEl = event.target as HTMLElement | null;
    const ghostIdx = targetEl?.closest<HTMLElement>("[data-timing-ghost]")?.dataset.timingGhost;
    if (ghostIdx !== undefined && onSelect) {
      const idx = Number(ghostIdx);
      if (Number.isInteger(idx) && items[idx]) {
        event.preventDefault();
        onSelect(idx);
        onSeek(items[idx].startMs);
      }
      return;
    }
    const handle = targetEl?.closest<HTMLElement>("[data-timing-handle]")?.dataset.timingHandle;
    const pointerMs = msAt(event);
    if (handle === "start" || handle === "end" || handle === "move") {
      event.preventDefault();
      drag.current = { mode: handle, originMs: pointerMs, startMs: safeStart, endMs: safeEnd };
      event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }
    // Clicking empty track seeks the playhead directly so users can preview & drop overlays fast.
    event.preventDefault();
    onSeek(Math.max(0, Math.min(length - 1, pointerMs)));
  }

  function onTrackPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (disabled || !drag.current) return;
    const currentMs = msAt(event);
    const { mode, originMs, startMs: origStart, endMs: origEnd } = drag.current;
    if (mode === "start") {
      const nextStart = Math.max(0, Math.min(origEnd - minSpan, currentMs));
      applyRange(nextStart, origEnd, nextStart);
    } else if (mode === "end") {
      const nextEnd = Math.min(length, Math.max(origStart + minSpan, currentMs));
      applyRange(origStart, nextEnd, Math.max(origStart, nextEnd - 50));
    } else {
      const span = origEnd - origStart;
      const delta = currentMs - originMs;
      const nextStart = Math.max(0, Math.min(length - span, origStart + delta));
      applyRange(nextStart, nextStart + span, nextStart);
    }
  }

  function endDrag() {
    drag.current = null;
  }

  function onHandleKeyDown(event: KeyboardEvent<HTMLDivElement>, mode: "start" | "end") {
    if (disabled) return;
    const step = event.shiftKey ? 1000 : 100;
    const current = mode === "start" ? safeStart : safeEnd;
    const next =
      event.key === "ArrowLeft" || event.key === "ArrowDown" ? current - step
      : event.key === "ArrowRight" || event.key === "ArrowUp" ? current + step
      : event.key === "Home" ? (mode === "start" ? 0 : safeStart + minSpan)
      : event.key === "End" ? (mode === "start" ? safeEnd - minSpan : length)
      : null;
    if (next === null) return;
    event.preventDefault();
    if (mode === "start") applyRange(next, safeEnd, next);
    else applyRange(safeStart, next, Math.max(safeStart, next - 50));
  }

  function setStartHere() {
    const span = Math.max(minSpan, Math.min(currentSpan, DEFAULT_OVERLAY_SPAN_MS));
    const nextStart = Math.max(0, Math.min(length - minSpan, roundStepMs(safeTime)));
    const nextEnd = nextStart + minSpan <= safeEnd ? safeEnd : Math.min(length, nextStart + span);
    applyRange(nextStart, nextEnd, nextStart);
  }

  function setEndHere() {
    const snapped = Math.max(minSpan, Math.min(length, roundStepMs(safeTime)));
    const nextStart = snapped - minSpan >= safeStart ? safeStart : Math.max(0, snapped - DEFAULT_OVERLAY_SPAN_MS);
    applyRange(nextStart, snapped, Math.max(nextStart, snapped - 50));
  }

  function applyDurationPreset(presetMs: number | "full") {
    if (presetMs === "full") {
      applyRange(0, length);
      return;
    }
    const clampedStart = Math.max(0, Math.min(length - Math.min(presetMs, length), safeStart));
    const nextEnd = Math.min(length, clampedStart + presetMs);
    applyRange(clampedStart, nextEnd, clampedStart);
  }

  function handleNumericStart(raw: string) {
    if (raw.trim() === "") return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const nextStart = Math.round(parsed * 1000);
    const nextEnd = nextStart >= safeEnd ? Math.min(length, nextStart + Math.max(minSpan, Math.min(currentSpan, DEFAULT_OVERLAY_SPAN_MS))) : safeEnd;
    applyRange(nextStart, nextEnd);
  }

  function handleNumericEnd(raw: string) {
    if (raw.trim() === "") return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const nextEnd = Math.min(length, Math.round(parsed * 1000));
    const nextStart = nextEnd <= safeStart ? Math.max(0, nextEnd - minSpan) : safeStart;
    applyRange(nextStart, nextEnd);
  }

  return (
    <div className={tools.overlayTimingBox} aria-label="Overlay timing controls">
      <div className={tools.overlayTimingMeta}>
        <span>{formatSec(safeStart)} – {formatSec(safeEnd)} <strong className="text-foreground">({formatSec(currentSpan)})</strong></span>
        <span>Playhead {formatSec(safeTime)} / {formatSec(length)}</span>
      </div>
      <div className={tools.overlayTimingTrackWrap}>
        <div
          ref={track}
          className={tools.overlayTimingTrack}
          aria-label="Overlay timing timeline"
          onPointerDown={onTrackPointerDown}
          onPointerMove={onTrackPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
        >
          {items.map((item, idx) => idx === selectedIndex ? null : (
            <div
              key={item.id}
              data-timing-ghost={idx}
              title={`${item.label} (${formatSec(item.startMs)}–${formatSec(item.endMs)})`}
              className={tools.overlayTimingGhost}
              style={{ left: `${pct(item.startMs)}%`, width: `${Math.max(2, pct(item.endMs - item.startMs))}%` }}
            >
              <span className="truncate">{item.label}</span>
            </div>
          ))}
          <div
            data-timing-handle="move"
            title="Drag to slide this overlay along the video"
            className={tools.overlayTimingActive}
            style={{ left: `${pct(safeStart)}%`, width: `${Math.max(4, pct(safeEnd - safeStart))}%` }}
          >
            <span className={tools.overlayTimingActiveLabel}>{formatSec(currentSpan)}</span>
            <div
              role="slider"
              tabIndex={disabled ? -1 : 0}
              aria-disabled={disabled}
              data-timing-handle="start"
              aria-label="Overlay start handle"
              aria-valuemin={0}
              aria-valuemax={(safeEnd - minSpan) / 1000}
              aria-valuenow={safeStart / 1000}
              aria-valuetext={formatSec(safeStart)}
              className={`${tools.overlayTimingHandle} ${tools.overlayTimingHandleStart}`}
              onKeyDown={event => onHandleKeyDown(event, "start")}
            />
            <div
              role="slider"
              tabIndex={disabled ? -1 : 0}
              aria-disabled={disabled}
              data-timing-handle="end"
              aria-label="Overlay end handle"
              aria-valuemin={(safeStart + minSpan) / 1000}
              aria-valuemax={length / 1000}
              aria-valuenow={safeEnd / 1000}
              aria-valuetext={formatSec(safeEnd)}
              className={`${tools.overlayTimingHandle} ${tools.overlayTimingHandleEnd}`}
              onKeyDown={event => onHandleKeyDown(event, "end")}
            />
          </div>
          <div className={tools.overlayTimingPlayhead} style={{ left: `${pct(safeTime)}%` }} />
        </div>
      </div>
      <div className={tools.overlayTimingQuickRow}>
        <button type="button" className={tools.overlayTimingChip} disabled={disabled} onClick={setStartHere} title="Set overlay start to current playhead">
          Start here
        </button>
        <button type="button" className={tools.overlayTimingChip} disabled={disabled} onClick={setEndHere} title="Set overlay end to current playhead">
          End here
        </button>
        <span className="ml-auto flex flex-wrap items-center gap-1">
          {QUICK_DURATION_PRESETS_MS.map(preset => (
            <button
              key={preset}
              type="button"
              className={tools.overlayTimingChip}
              disabled={disabled || length < preset}
              aria-pressed={Math.abs(currentSpan - preset) <= 50}
              onClick={() => applyDurationPreset(preset)}
            >
              {preset / 1000}s
            </button>
          ))}
          <button
            type="button"
            className={tools.overlayTimingChip}
            disabled={disabled}
            aria-pressed={safeStart === 0 && safeEnd === length}
            onClick={() => applyDurationPreset("full")}
          >
            Full
          </button>
        </span>
      </div>
      {showInputs ? (
        <div className={tools.textTiming}>
          <label className="space-y-1 text-xs text-muted">Show from (s)
            <input type="number" aria-label={startInputLabel} disabled={disabled} min={0} max={length / 1000} step={.1} value={Math.round(safeStart / 100) / 10} onChange={event => handleNumericStart(event.target.value)} className={field} />
          </label>
          <label className="space-y-1 text-xs text-muted">Until (s)
            <input type="number" aria-label={endInputLabel} disabled={disabled} min={.1} max={length / 1000} step={.1} value={Math.round(safeEnd / 100) / 10} onChange={event => handleNumericEnd(event.target.value)} className={field} />
          </label>
        </div>
      ) : null}
    </div>
  );
}

export function FormatTextOverlaysEditor({ overlays, durationMs, onChange, wallText = false, fullDuration = false, timeMs = 0, onSeek, styleTarget, showStyleControls = true }: {
  overlays: ExploreFormatText[]; durationMs: number; onChange: (value: ExploreFormatText[]) => void;
  wallText?: boolean; fullDuration?: boolean; timeMs?: number; onSeek: (timeMs: number) => void; styleTarget?: HTMLElement | null; showStyleControls?: boolean;
}) {
  const [selected, setSelected] = useState(0);
  const resolvedColor = useRef<string | null>(overlays.at(-1)?.color ?? null);
  const newText = { value: "", width: .8, y: .18, fontSize: 48, ...REFERENCE_FORMAT_TEXT_STYLE };
  const editable = overlays.length ? overlays : [{ ...newText, startMs: 0, endMs: durationMs }];
  const index = Math.min(selected, editable.length - 1);
  const text = editable[index];
  const weight = resolveExploreTextWeight(text.font, text.fontWeight ?? (text.preset === "snapchat-classic" ? 400 : 700));
  const automaticTiming = wallText || fullDuration;
  function changeText(value: ExploreFormatText) {
    if (typeof value.color === "string") resolvedColor.current = value.color;
    const next = automaticTiming ? { ...value, startMs: 0, endMs: durationMs } : value;
    onChange(editable.map((overlay, i) => i === index ? next : overlay));
    // Keep the selected text visible while editing, including paused playback.
    if (timeMs < next.startMs || timeMs >= next.endMs) onSeek(Math.max(0, Math.min(next.startMs, next.endMs - 1, durationMs - 1)));
  }
  function update(patch: Partial<ExploreFormatText>) {
    changeText({ ...text, ...patch });
  }
  function add() {
    const clampedPlayhead = Math.min(Math.max(0, roundStepMs(timeMs)), Math.max(0, durationMs - 1000));
    const startMs = wallText ? 0 : clampedPlayhead;
    const endMs = wallText ? durationMs : Math.min(durationMs, startMs + DEFAULT_OVERLAY_SPAN_MS);
    const color = resolvedColor.current ?? text.color ?? REFERENCE_FORMAT_TEXT_STYLE.color;
    onChange([...editable, { ...newText, color, startMs, endMs }]);
    setSelected(editable.length); onSeek(startMs);
  }
  const styleControls = <details className={`${styles.clipTextStyle} ${tools.stylePanel}`} open><summary className="cursor-pointer text-sm font-medium">Text style</summary><div className={`mt-3 ${styles.clipTextStyleFields}`}>
        <label className="block space-y-2 text-xs text-muted"><span>Text preset{text.font || text.fontWeight !== undefined ? <span className="ml-2 text-[10px]">Customized</span> : null}</span><select aria-label="Text preset" value={text.preset ?? "bold"} onChange={event => changeText(applyFormatTextPreset(text, event.target.value as FormatTextPreset))} className={field}><option value="reference-social">Reference · Social caption</option><option value="reference-classic">Reference · Classic caption</option><option value="bold">Bold white</option><option value="snapchat-classic">Snapchat Classic</option></select></label>
        {text.preset === "snapchat-classic" ? <label className="block space-y-2 text-xs text-muted">Background opacity · {Math.round((text.backgroundOpacity ?? .58) * 100)}%<input aria-label="Caption background opacity" type="range" min={0} max={100} value={(text.backgroundOpacity ?? .58) * 100} onChange={event => update({ backgroundOpacity: Number(event.target.value) / 100 })} className="w-full accent-primary" /></label> : null}
        <div className={tools.positionColor}><label className="space-y-2 text-xs text-muted">Position<select aria-label="Text position" value={text.y} onChange={event => update({ y: Number(event.target.value) })} className={field}><option value={text.preset === "snapchat-classic" ? .075 : .1}>Top</option><option value={.3}>Middle</option><option value={.55}>Bottom</option>{![text.preset === "snapchat-classic" ? .075 : .1,.3,.55].includes(text.y) ? <option value={text.y}>Custom · {Math.round(text.y * 100)}%</option> : null}</select></label><label className="space-y-2 text-xs text-muted">Color<input type="color" aria-label="Text color" value={text.color} onChange={event => update({ color: event.target.value })} className={field} /></label></div>
        <label className="block space-y-2 text-xs text-muted">Vertical position · {Math.round(text.y * 1000) / 10}%<input type="range" aria-label="Text vertical position" min={3} max={90} step={.5} value={text.y * 100} onChange={event => update({ y: Number(event.target.value) / 100 })} className="w-full accent-primary" /></label>
        <label className="block space-y-2 text-xs text-muted">Width · {Math.round(text.width * 100)}%<input type="range" aria-label="Text width" min={40} max={94} value={text.width * 100} onChange={event => update({ width: Number(event.target.value) / 100 })} className="w-full accent-primary" /></label>
        <label className="block space-y-2 text-xs text-muted">Text size · {text.fontSize}<input type="range" aria-label="Text size" min={24} max={84} value={text.fontSize} onChange={event => update({ fontSize: Number(event.target.value) })} className="w-full accent-primary" /></label>
        {text.preset !== "snapchat-classic" ? <label className="block space-y-2 text-xs text-muted">Outline thickness · {text.outlineWidth ?? 2}<input type="range" aria-label="Text outline thickness" min={0} max={16} step={1} value={text.outlineWidth ?? 2} onChange={event => update({ outlineWidth: Number(event.target.value) })} className="w-full accent-primary" /></label> : null}
        <div className={tools.fontControls}>
          <label className="text-xs text-muted">Font<select aria-label="Text font" value={text.font ?? ""} style={{ fontFamily: exploreTextFontFamily(text.font, weight) }} onChange={event => { const font = event.target.value as ExploreTextFont; update(font ? { font, fontWeight: resolveExploreTextWeight(font, weight) } : { font: undefined, fontWeight: undefined }); }} className={field}><option value="">Original (Arial)</option>{EXPLORE_TEXT_FONTS.map(font => <option key={font.id} value={font.id} style={{ fontFamily: exploreTextFontFamily(font.id, 500) }}>{font.label}</option>)}</select></label>
          <label className="text-xs text-muted">Weight<select aria-label="Text weight" value={weight} onChange={event => update({ fontWeight: Number(event.target.value) as ExploreTextWeight })} className={field}>{exploreTextWeights(text.font).filter(item => text.font || item.value !== 500).map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        </div>
      </div></details>;
  return <section className="space-y-3" aria-label="Text overlays">
    <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">{wallText ? "Your on-screen text" : "Text overlays"}</h2>
      <Button type="button" size="sm" variant="outline" disabled={editable.length >= MAX_FORMAT_TEXT_OVERLAYS || durationMs < 1} title={!wallText ? `Adds a 3s text overlay at ${formatSec(timeMs)}` : undefined} onClick={add}>Add text</Button></div>
    {fullDuration && !wallText ? <p className="text-xs leading-5 text-muted">This text stays on screen for the entire selected hook. Its timing follows your trim.</p> : !wallText ? <p className="text-xs leading-5 text-muted">Drag the bar to move or trim each text block. Add text drops a 3s block at the current playhead.</p> : null}
    {editable.length > 1 || text.value ? <div className="space-y-2" role="group" aria-label="Text blocks">
      {editable.map((overlay, i) => <div key={i} className="flex items-center gap-2">
        <Button type="button" size="sm" variant={i === index ? "secondary" : "ghost"} className="min-w-0 flex-1 justify-start" aria-pressed={i === index} aria-label={`Edit text block ${i + 1}`} onClick={() => { setSelected(i); onSeek(overlay.startMs); }}>
          <span className="truncate">{i + 1} · {overlay.value || "Empty text"}</span>{!wallText ? <span className="ml-auto shrink-0 text-xs text-muted">{overlay.startMs / 1000}–{overlay.endMs / 1000}s</span> : null}
        </Button>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove text block ${i + 1}`} onClick={() => { onChange(editable.filter((_, n) => n !== i)); setSelected(Math.max(0, i - 1)); }}>×</Button>
      </div>)}
    </div> : null}
    {text ? <>
      <label className="block space-y-2 text-xs text-muted">Text block {index + 1}<textarea aria-label={wallText ? "Text on screen" : "Overlay text"} placeholder="Type text to show on this clip…" value={text.value} onChange={event => update({ value: event.target.value })} rows={3} maxLength={wallText ? 6000 : 600} className={field} /></label>
      {!automaticTiming ? (
        <>
          <OverlayTimingBar
            durationMs={durationMs}
            startMs={text.startMs}
            endMs={text.endMs}
            timeMs={timeMs}
            items={editable.map((overlay, i) => ({ id: i, label: overlay.value.trim() || `Text ${i + 1}`, startMs: overlay.startMs, endMs: overlay.endMs }))}
            selectedIndex={index}
            onSelect={i => setSelected(i)}
            onChange={(startMs, endMs) => update({ startMs, endMs })}
            onSeek={onSeek}
            showInputs={false}
          />
          <div className={tools.textTiming}>
            <label className="space-y-1 text-xs text-muted">Show from (s)
              <input type="number" aria-label="Text start time" min={0} max={durationMs / 1000} step={.1} value={Math.round(text.startMs / 100) / 10} onChange={event => {
                const raw = event.target.value.trim();
                if (!raw) return;
                const parsed = Number(raw);
                if (!Number.isFinite(parsed) || parsed < 0) return;
                const nextStart = Math.max(0, Math.min(durationMs - Math.min(MIN_OVERLAY_SPAN_MS, durationMs), Math.round(parsed * 1000)));
                const nextEnd = nextStart >= text.endMs ? Math.min(durationMs, nextStart + Math.max(MIN_OVERLAY_SPAN_MS, Math.min(text.endMs - text.startMs, DEFAULT_OVERLAY_SPAN_MS))) : text.endMs;
                update({ startMs: nextStart, endMs: nextEnd });
              }} className={field} />
            </label>
            <label className="space-y-1 text-xs text-muted">Until (s)
              <input type="number" aria-label="Text end time" min={.1} max={durationMs / 1000} step={.1} value={Math.round(text.endMs / 100) / 10} onChange={event => {
                const raw = event.target.value.trim();
                if (!raw) return;
                const parsed = Number(raw);
                if (!Number.isFinite(parsed) || parsed <= 0) return;
                const nextEnd = Math.min(durationMs, Math.round(parsed * 1000));
                const nextStart = nextEnd <= text.startMs ? Math.max(0, nextEnd - Math.min(MIN_OVERLAY_SPAN_MS, durationMs)) : text.startMs;
                update({ startMs: nextStart, endMs: nextEnd });
              }} className={field} />
            </label>
          </div>
        </>
      ) : null}
      {showStyleControls ? styleTarget ? createPortal(styleControls, styleTarget) : styleControls : null}
    </> : <p className="text-xs text-muted">Add text to show a message at a specific time.</p>}
    <p className="text-xs leading-5 text-muted">Text already inside the original video is part of the footage.</p>
  </section>;
}
