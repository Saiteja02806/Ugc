"use client";

import { ArrowRight, AudioLines, Pencil, Video } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { RemoveMediaButton, WorkflowFilePicker, WorkflowMediaPlayer, type WorkflowAttachment } from "@/components/explore/hook-workflow-media-controls";
import { SCHEDULE_PLATFORMS, type WorkflowScheduleDraft } from "@/components/explore/workflow-scheduling-panel";
import creation from "@/components/explore/workflow-creation.module.css";
import { Button } from "@/components/ui/button";
import type { LocalWorkflowMedia } from "@/components/explore/use-local-workflow-media";
import type { MediaAsset } from "@/lib/media/types";
import { workflowSelectedPlatforms } from "@/lib/explore/workflow-scheduling-draft";
import { WorkflowDemoPreview } from "@/components/explore/workflow-demo-controls";
import type { DemoFraming, ExploreImageOverlay, ExploreTimelineBlock } from "@/worker/src/lib/explore-finishing-contract";
import type { FormatOpeningPreview } from "@/components/explore/format-video-editor";
import type { FinishingOptions } from "@/components/explore/use-workflow-finishing";
import { WorkflowSequencePreview } from "@/components/explore/workflow-sequence-preview";
import { mapSequencePreviewDemoReference, mapSequencePreviewDemoAudio, type SequencePreviewAudio, type SequencePreviewImageOverlay, type SequencePreviewSegment } from "@/lib/explore/sequence-preview";
import { getReferenceAudioPreview } from "@/lib/explore/reference-audio-preview";
import { loadWorkflowDefaultMusic } from "@/lib/explore/workflow-default-music-client";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import schedulePreview from "@/components/explore/talking-head-schedule-preview.module.css";
import type { SubtitleTranscript } from "@/worker/src/subtitles/contracts";

/** Shows only user-selected demo media, never a stock or pretend generated video. */
export function WorkflowEditWorkspace({ kind, demo, demoAudio, generatedVideo, sourcePreview, onChangeSource, sourceActions, demoSourceActions, finishedVideo, demoFraming, demoPreview, openingPreview, demoSegmentPreview, rawComposition = false, onAddDemo, onEditSource, onEditDemo, editingBusy = false, sequenceStrip, compositionPreview, scheduleAction, hideScheduleAction = false, singleClipMode = false, singleClipLabel, finalPreview, editorPanel }: {
  kind: "hook" | "phone";
  demo: WorkflowAttachment;
  demoAudio: WorkflowAttachment;
  generatedVideo?: MediaAsset | null;
  sourcePreview?: LocalWorkflowMedia | null;
  onChangeSource?: () => void;
  sourceActions?: ReactNode;
  demoSourceActions?: ReactNode;
  finishedVideo?: MediaAsset | null;
  demoFraming?: DemoFraming | null;
  demoPreview?: LocalWorkflowMedia;
  openingPreview?: FormatOpeningPreview | null;
  demoSegmentPreview?: FormatOpeningPreview | null;
  rawComposition?: boolean;
  onAddDemo?: () => void;
  onEditSource?: () => void;
  onEditDemo?: () => void;
  editingBusy?: boolean;
  sequenceStrip?: ReactNode;
  compositionPreview?: ReactNode;
  /** Primary Schedule entry offered directly on the videos overview; the caller owns its guards. */
  scheduleAction?: ReactNode;
  /** Hide the top Schedule jump button when Schedule is shown side-by-side on the same screen (Cutout). */
  hideScheduleAction?: boolean;
  /** True for Cutout explainer or already-stitched Talking Head + Demo videos: renders one clean video card instead of Hook -> Demo. */
  singleClipMode?: boolean;
  /** Label shown on the single video card when singleClipMode is true (e.g. "Cutout video" or "Your video"). */
  singleClipLabel?: string;
  /** UGC-UI-20261209-STEP2-EDITOR-LAYOUT: the one combined preview shown beside the clip list. */
  finalPreview?: ReactNode;
  /** Opts into the editor layout (preview + clip list); this is the audio, pop-ups and Schedule panel under the clips. */
  editorPanel?: ReactNode;
}) {
  const hasDemo = Boolean(demo.asset || demoPreview);
  const singleClip = Boolean(singleClipMode && !hasDemo);
  const videoLabel = singleClip ? (singleClipLabel ?? "Your video") : kind === "hook" ? "Hook video" : "Phone video";
  const sourceEditLabel = singleClip ? "Edit video" : kind === "hook" ? "Edit hook video" : "Edit phone video";
  const hasOpening = Boolean(openingPreview || sourcePreview || generatedVideo);
  const editedOpening = openingPreview && (generatedVideo
    ? openingPreview.segment.id === generatedVideo.id
    : sourcePreview && openingPreview.segment.url === sourcePreview.url) ? openingPreview : null;
  const editedDemo = demoSegmentPreview ? mapSequencePreviewDemoAudio(demoSegmentPreview.segment, { rawComposition }) : null;
  const outputWidth = editedOpening?.segment.width ?? generatedVideo?.width ?? undefined;
  const outputHeight = editedOpening?.segment.height ?? generatedVideo?.height ?? undefined;
  if (finishedVideo && kind !== "hook") return <section aria-label="Saved finished video" className={creation.editWorkspace}><h2 className={creation.sectionTitle}>Your finished video</h2><WorkflowMediaPlayer asset={{ name: finishedVideo.title, url: finishedVideo.url, duration: finishedVideo.durationSeconds, width: finishedVideo.width, height: finishedVideo.height }} kind="video" label="Finished video preview" /><p className="text-xs text-muted">Saved to your Library. Review the rendered subtitles and audio before scheduling.</p>{onEditSource || onEditDemo ? <div className={creation.segmentActions}>{onEditSource ? <Button type="button" variant="outline" aria-label={sourceEditLabel} disabled={editingBusy} onClick={onEditSource}><Pencil className="size-3.5" aria-hidden="true" />{sourceEditLabel}</Button> : null}{onEditDemo ? <Button type="button" variant="outline" aria-label="Edit demo video" disabled={editingBusy} onClick={onEditDemo}><Pencil className="size-3.5" aria-hidden="true" />Edit demo video</Button> : null}</div> : null}</section>;
  if (editorPanel !== undefined) {
    // UGC-UI-20261209-STEP2-EDITOR-LAYOUT (option A): one final preview beside compact clip rows,
    // then audio / pop-ups and Schedule. Same labels, handlers and guards as the segment cards below.
    const openingUrl = editedOpening?.segment.url ?? sourcePreview?.url ?? generatedVideo?.url ?? null;
    const openingSeconds = editedOpening?.segment.durationSeconds ?? sourcePreview?.duration ?? generatedVideo?.durationSeconds ?? null;
    const demoUrl = demoPreview?.url ?? demo.asset?.url ?? null;
    const demoSeconds = editedDemo?.durationSeconds ?? demoPreview?.duration ?? demo.asset?.duration ?? null;
    const clock = (seconds: number | null | undefined) => seconds && seconds > 0 ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}` : null;
    const thumb = (url: string | null) => <span className={creation.clipRowThumb} aria-hidden="true">{url ? <video src={url.includes("#") ? url : `${url}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} /> : <Video className="size-4 text-muted" />}</span>;
    const showDemoRow = hasDemo || (kind === "hook" && !singleClip);
    return <section aria-label="Video editing workspace" data-step2-layout="editor" className={creation.editorLayout}><div className={creation.editorGrid}>
      <div data-step2-final-preview className={creation.editorPreview}>{finalPreview ?? <div data-workflow-empty-post className={creation.editorPreviewEmpty}><Video className="size-5 text-muted" aria-hidden="true" /><p>Your final video appears here once you add your {videoLabel.toLowerCase()}.</p></div>}</div>
      <div className={creation.editorPanel}>
        <div className={creation.editorClips}>
          <div>
            <h2 className={creation.editorTitle}>{singleClip ? (singleClipLabel ?? "Your clip") : "Clips"}</h2>
            <p className={creation.sectionHelp}>{singleClip ? "Edit your video, then add optional music or pop-ups." : `${videoLabel} plays first${showDemoRow ? ", then your optional demo" : ""}.`}</p>
          </div>
          <div data-workflow-sequence data-layout="rows" data-demo-selected={hasDemo} data-single-clip={singleClip || undefined} data-kind={kind} className={creation.clipRows}>
            <section aria-label={`${videoLabel} segment`} data-clip-row="opening" data-clip-empty={!hasOpening} className={creation.clipRow}>
              {thumb(openingUrl)}
              <div className={creation.clipRowCopy}>
                <h3>{videoLabel}{hasOpening && clock(openingSeconds) ? <span>{clock(openingSeconds)}</span> : null}</h3>
                <p title={generatedVideo?.title ?? sourcePreview?.name}>{hasOpening ? generatedVideo?.title ?? sourcePreview?.name : `Upload, choose or generate your ${videoLabel.toLowerCase()}.`}</p>
              </div>
              <div className={creation.clipRowActions}>{hasOpening ? <>{onEditSource ? <Button type="button" variant="outline" size="sm" disabled={editingBusy} onClick={onEditSource}><Pencil className="size-3.5" aria-hidden="true" />{sourceEditLabel}</Button> : null}{sourceActions ?? (onChangeSource ? <Button type="button" variant="outline" size="sm" aria-label={singleClip ? `Change ${videoLabel.toLowerCase()}` : kind === "hook" ? "Change hook video" : "Change phone video"} disabled={editingBusy} onClick={onChangeSource}>Change</Button> : null)}</>
                : sourceActions ?? (onChangeSource ? <Button type="button" variant="outline" size="sm" disabled={editingBusy} onClick={onChangeSource}>Add {videoLabel.toLowerCase()}</Button> : null)}</div>
            </section>
            {showDemoRow ? <section aria-label="Demo segment" data-clip-row="demo" data-clip-empty={!hasDemo} className={creation.clipRow}>
              {thumb(hasDemo ? demoUrl : null)}
              <div className={creation.clipRowCopy}>
                <h3>Demo video{hasDemo && clock(demoSeconds) ? <span>{clock(demoSeconds)}</span> : !hasDemo ? <span>Optional</span> : null}</h3>
                <p title={demo.asset?.name ?? demoPreview?.name}>{hasDemo ? demo.asset?.name ?? demoPreview?.name : "Show your product or app after the hook."}</p>
              </div>
              <div className={creation.clipRowActions}>{hasDemo ? <>{onEditDemo ? <Button type="button" variant="outline" size="sm" disabled={editingBusy} onClick={onEditDemo}><Pencil className="size-3.5" aria-hidden="true" />Edit demo video</Button> : null}{demoSourceActions ?? <WorkflowFilePicker attachment={demo} kind="video" label="Replace demo video" buttonLabel="Change" disabled={editingBusy} />}{demo.asset && !editingBusy ? <RemoveMediaButton label="demo" onClick={demo.remove} /> : null}</>
                : demoSourceActions ?? <WorkflowFilePicker attachment={demo} kind="video" label="Upload demo video" disabled={editingBusy} />}</div>
              {demo.error ? <p role="alert" className="col-span-full text-sm text-destructive">{demo.error}</p> : null}
            </section> : null}
          </div>
          {hasDemo && demoAudio.asset ? <section aria-label="Demo audio summary" className={creation.audioSummary}>
            <AudioLines className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <div className="min-w-0"><h3 className="text-sm font-medium">Saved demo voiceover</h3><p className="mt-1 truncate text-xs text-muted" title={demoAudio.asset.name}>{demoAudio.asset.name}</p></div>
          </section> : null}
          {sequenceStrip}
        </div>
        {editorPanel}
      </div>
    </div></section>;
  }
  return <section aria-label="Video editing workspace" className={creation.editWorkspace}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h2 className={creation.sectionTitle}>{singleClip ? (singleClipLabel ?? "Your video") : kind === "hook" ? "Your videos" : hasDemo ? "Your video sequence" : "Your video"}</h2>
        <p className={creation.sectionHelp}>{singleClip ? "Review your video, add optional music or pop-ups, then schedule when ready." : kind === "hook" ? "Your hook plays first. Add a demo after it, or continue with just the hook." : hasDemo ? `${videoLabel} first, then Demo.` : "Publish this video on its own, or add an optional demo."}</p>
        {kind !== "hook" && !hasDemo && onAddDemo ? <Button type="button" variant="outline" className="mt-3" disabled={editingBusy} onClick={onAddDemo}>Add optional demo</Button> : null}
      </div>
      {scheduleAction && !hideScheduleAction ? <div className="shrink-0">{scheduleAction}</div> : null}
    </div>
    <div data-workflow-sequence data-demo-selected={hasDemo} data-single-clip={singleClip || undefined} data-kind={kind} className={creation.sequenceGrid} style={singleClip ? { gridTemplateColumns: "minmax(0, 480px)" } : undefined}>
      <section aria-label={`${videoLabel} segment`} className={creation.segment}>
        {!(singleClip && !hasOpening) ? (
        <div className={creation.segmentHeader}>
          <h3 className="text-sm font-medium">{videoLabel}</h3>
        </div>
        ) : null}
        <div className={creation.segmentMedia}>
        {editedOpening ? <WorkflowSequencePreview segments={[editedOpening.segment]} backgroundAudio={editedOpening.referenceAudio} className={creation.editSequence} playbackDisabledReason={editedOpening.disabledReason} playbackWarning={editedOpening.warning} /> : sourcePreview ? <WorkflowMediaPlayer asset={sourcePreview} kind="video" label={`${videoLabel} segment preview`} className={creation.demoPlayer} /> : generatedVideo ? <WorkflowMediaPlayer asset={{ name: generatedVideo.title, url: generatedVideo.url, duration: generatedVideo.durationSeconds, width: generatedVideo.width, height: generatedVideo.height }} kind="video" label={`${videoLabel} segment preview`} className={creation.demoPlayer} />
          : <div data-workflow-empty-segment className={creation.segmentEmpty}><Video className="size-5 text-muted" aria-hidden="true" /><p>Upload, choose or generate your {videoLabel.toLowerCase()}.</p>{sourceActions ?? (onChangeSource ? <Button type="button" variant="outline" disabled={editingBusy} onClick={onChangeSource}>Add {videoLabel.toLowerCase()}</Button> : null)}</div>}
        </div>
        {hasOpening ? <p className="truncate text-center text-xs text-muted" title={generatedVideo?.title ?? sourcePreview?.name}>{generatedVideo?.title ?? sourcePreview?.name}</p> : null}
        {hasOpening && (onEditSource || onChangeSource) ? <div className={creation.segmentActions}>{onEditSource ? <Button type="button" variant="outline" disabled={editingBusy} onClick={onEditSource}><Pencil className="size-3.5" aria-hidden="true" />{sourceEditLabel}</Button> : null}{sourceActions ?? (onChangeSource ? <Button type="button" variant="outline" aria-label={singleClip ? `Change ${videoLabel.toLowerCase()}` : kind === "hook" ? "Change hook video" : "Change phone video"} disabled={editingBusy} onClick={onChangeSource}>Change</Button> : null)}</div> : null}
      </section>
      {hasDemo || (kind === "hook" && !singleClip) ? <><ArrowRight className={creation.sequenceArrow} aria-hidden="true" />
      <section aria-label="Demo segment" className={creation.segment}>
        <div className={creation.segmentHeader}>
          <h3 className="text-sm font-medium">Demo video</h3>
        </div>
        <div className={creation.segmentMedia}>
        {editedDemo ? <WorkflowSequencePreview segments={[{ ...editedDemo, framing: demoFraming }]} outputWidth={outputWidth} outputHeight={outputHeight} backgroundAudio={demoSegmentPreview?.referenceAudio} className={creation.editSequence} playbackDisabledReason={demoSegmentPreview?.disabledReason} playbackWarning={demoSegmentPreview?.warning} /> : demo.asset ? <>{demoFraming ? <WorkflowDemoPreview key={`${(demoPreview ?? demo.asset).url}:${JSON.stringify(demoFraming)}`} asset={demoPreview ?? demo.asset} framing={demoFraming} /> : <WorkflowMediaPlayer asset={demoPreview ?? demo.asset} kind="video" label="Video sequence demo preview" className={creation.demoPlayer} />}</>
          : demoPreview ? <WorkflowMediaPlayer asset={demoPreview} kind="video" label="Video sequence demo preview" className={creation.demoPlayer} />
          : <div data-workflow-empty-segment className={creation.segmentEmpty}><Video className="size-5 text-muted" aria-hidden="true" /><p>Show your product or app after the hook.</p>{demoSourceActions ?? <WorkflowFilePicker attachment={demo} kind="video" label="Upload demo video" disabled={editingBusy} />}<p>{demoSourceActions ? "Upload or choose from your saved demos." : "Up to 120 seconds"}</p></div>}
        </div>
        {hasDemo ? <p className="truncate text-center text-xs text-muted" title={demo.asset?.name ?? demoPreview?.name}>{demo.asset?.name ?? demoPreview?.name}</p> : null}
        {hasDemo ? <div className={creation.segmentActions}>{onEditDemo ? <Button type="button" variant="outline" disabled={editingBusy} onClick={onEditDemo}><Pencil className="size-3.5" aria-hidden="true" />Edit demo video</Button> : null}{demoSourceActions ?? <WorkflowFilePicker attachment={demo} kind="video" label="Replace demo video" buttonLabel="Change" disabled={editingBusy} />}{demo.asset && !editingBusy ? <RemoveMediaButton label="demo" onClick={demo.remove} /> : null}</div> : null}
        {demo.error ? <p role="alert" className="text-sm text-destructive">{demo.error}</p> : null}
      </section></> : null}
    </div>
    {hasDemo && demoAudio.asset ? <section aria-label="Demo audio summary" className={creation.audioSummary}>
      <AudioLines className="size-4 shrink-0 text-muted" aria-hidden="true" />
      <div className="min-w-0"><h3 className="text-sm font-medium">Saved demo voiceover</h3><p className="mt-1 truncate text-xs text-muted" title={demoAudio.asset.name}>{demoAudio.asset.name}</p></div>
    </section> : null}
    {sequenceStrip}
    {compositionPreview}
    <p className="text-xs leading-5 text-muted">{singleClip ? finishedVideo ? (hideScheduleAction ? "Your final video is ready to schedule on the right, or edit your video to make changes." : "Your final video is ready. Open Schedule to review it, or edit your video to make changes.") : (hideScheduleAction ? "Edit your video or adjust audio and pop-ups, then schedule it directly on the right." : "Edit your video or adjust audio and pop-ups, then choose Schedule video to prepare and schedule.") : kind === "hook" ? finishedVideo ? "Your final video is ready. Open Schedule to review it, or edit a clip to make changes." : "Edit each clip separately, then choose Schedule video to prepare and schedule your video." : "Editing preview. Save your clip edits, then prepare the final video to review the complete audio mix."}</p>
  </section>;
}

export function WorkflowScheduleWorkspace({ draft, finishedVideo, source, sourcePreview, demoSource, demo, demoAudio, demoAudioPlayback = "once", openingPreview, demoPreview, demoFraming, rawDemoFraming, options, backgroundSource = null, backgroundPlayback = "repeat", ownerId = null, enabled = false, previewDisabledReason, previewWarning, active = true, captions, captionReview = false, rawComposition = false, editingPreview = false, kind = "hook", onChangeSource, blocks, imageOverlays, extraAssets, selectedImageOverlayIndex, onSelectImageOverlay, onImageOverlayMove, onTimeChange, seekRequest, editTabLabel, openingLabelOverride }: {
  draft: WorkflowScheduleDraft; finishedVideo?: MediaAsset | null;
  source?: MediaAsset | null; sourcePreview?: LocalWorkflowMedia | null;
  demoSource?: MediaAsset | null; demo?: LocalWorkflowMedia | null; demoAudio?: LocalWorkflowMedia | null;
  demoAudioPlayback?: "once" | "repeat"; openingPreview?: FormatOpeningPreview | null; demoPreview?: FormatOpeningPreview | null;
  demoFraming?: DemoFraming | null; rawDemoFraming?: DemoFraming | null; options?: FinishingOptions;
  backgroundSource?: MediaAsset | null; backgroundPlayback?: "once" | "repeat";
  ownerId?: string | null; enabled?: boolean; previewDisabledReason?: string | null; previewWarning?: string | null; active?: boolean;
  captions?: SubtitleTranscript | null;
  captionReview?: boolean;
  rawComposition?: boolean;
  editingPreview?: boolean;
  kind?: "hook" | "phone";
  onChangeSource?: () => void;
  blocks?: readonly ExploreTimelineBlock[];
  imageOverlays?: readonly ExploreImageOverlay[];
  extraAssets?: Readonly<Record<string, MediaAsset>>;
  selectedImageOverlayIndex?: number;
  onSelectImageOverlay?: (index: number) => void;
  onImageOverlayMove?: (index: number, x: number, y: number) => void;
  onTimeChange?: (timeMs: number) => void;
  seekRequest?: { timeMs: number; token: number } | null;
  editTabLabel?: string;
  openingLabelOverride?: string;
}) {
  const openingLabel = openingLabelOverride ?? (kind === "phone" ? "Phone video" : "Talking head");
  const resolvedEditTabLabel = editTabLabel ?? "Demo";
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number; duration: number }>>({});
  const [sizeErrors, setSizeErrors] = useState<Record<string, boolean>>({});
  const [music, setMusic] = useState<{ key: string; audio: SequencePreviewAudio | null; error: string | null } | null>(null);
  const [watched, setWatched] = useState<string | null>(null), [finishedSelected, setFinishedSelected] = useState<string | null>(null);
  const preparedOpening = !!source && source.id !== openingPreview?.segment.id;
  const openingReference = preparedOpening ? getReferenceAudioPreview(source) : null;
  const referenceAudio: SequencePreviewAudio | null = openingReference ? { url: openingReference.audioUrl, volume: openingReference.volume, playback: "repeat" }
    : openingPreview?.referenceAudio ?? null;
  const customMusic = !!options?.backgroundMusic && !!options.backgroundAssetId;
  const needsMusic = !!options?.backgroundMusic && !referenceAudio && !customMusic;
  const musicKey = needsMusic ? JSON.stringify([ownerId, enabled]) : null;
  useEffect(() => {
    if (!musicKey || !enabled || !ownerId) return;
    let stopped = false, url: string | null = null;
    const assertActive = () => { if (stopped) throw new Error("This music preview is no longer active."); };
    void loadWorkflowDefaultMusic({ token: () => getCurrentUserIdToken(ownerId), fetch, assertActive }).then(track => {
      if (stopped) return;
      url = URL.createObjectURL(track.file);
      setMusic({ key: musicKey, audio: { url, volume: .2, playback: track.playback }, error: null });
    }).catch(error => { if (!stopped) setMusic({ key: musicKey, audio: null, error: error instanceof Error ? error.message : "Could not preview background music. Turn it off or try again." }); });
    return () => { stopped = true; if (url) URL.revokeObjectURL(url); };
  }, [musicKey, enabled, ownerId]);
  const musicState = music?.key === musicKey ? music : null;
  const sourceUrl = source?.url ?? sourcePreview?.url;
  const demoUrl = demoSource?.url ?? demo?.url;
  const sourceSize = sourceUrl ? sizes[sourceUrl] : null, demoSize = demoUrl ? sizes[demoUrl] : null;
  const opening: SequencePreviewSegment | null = openingPreview && !preparedOpening ? { ...openingPreview.segment, id: `opening:${openingPreview.segment.id}`, label: openingLabel }
    : sourceUrl && (source?.durationSeconds ?? sourcePreview?.duration ?? sourceSize?.duration ?? 0) > 0 ? {
      id: `opening:${source?.id ?? sourceUrl}`, label: openingLabel, url: openingReference?.cleanVideoUrl ?? sourceUrl,
      durationSeconds: source?.durationSeconds ?? sourcePreview?.duration ?? sourceSize?.duration ?? 0,
      width: source?.width ?? sourceSize?.width ?? 1080, height: source?.height ?? sourceSize?.height ?? 1920,
      ...(openingReference && !openingReference.cleanVideoUrl ? { editing: { version: 1 as const, format: "hook" as const, trimStartMs: 0, trimEndMs: Math.round((source?.durationSeconds ?? 0) * 1000), originalVolume: 0, musicVolume: openingReference.volume, text: null } } : {}),
    } : null;
  const preparedDemo = !!demoSource && demoSource.id !== demoPreview?.segment.id;
  let secondary: SequencePreviewSegment | null = demoPreview && !preparedDemo ? { ...demoPreview.segment, id: `demo:${demoPreview.segment.id}`, label: "Demo", framing: rawDemoFraming, referenceAudio: referenceAudio ? null : demoPreview.referenceAudio }
    : demoUrl && (demoSource?.durationSeconds ?? demo?.duration ?? demoSize?.duration ?? 0) > 0 ? {
      id: `demo:${demoSource?.id ?? demoUrl}`, label: "Demo", url: demoUrl,
      durationSeconds: demoSource?.durationSeconds ?? demo?.duration ?? demoSize?.duration ?? 0,
      width: demoSource?.width ?? demoSize?.width ?? 1080, height: demoSource?.height ?? demoSize?.height ?? 1920, framing: preparedDemo ? demoFraming : rawDemoFraming,
    } : null;
  // Final joining replaces a Demo's paired reference only when the opening has
  // its own continuous reference. Prepared clips already contain their edits.
  if (secondary && referenceAudio) secondary = mapSequencePreviewDemoReference(secondary, getReferenceAudioPreview(demoSource), { openingHasReference: true, requiresPreparation: false });
  if (secondary && !preparedDemo) secondary = mapSequencePreviewDemoAudio(secondary, { rawComposition });
  const extraAudio: SequencePreviewAudio | null = demoAudio ? { url: demoAudio.url, volume: .2, playback: demoAudioPlayback } : null;
  const extraAudioNeedsSavedMix = Boolean(secondary?.addedAudio && secondary?.referenceAudio && extraAudio);
  if (secondary && extraAudio) secondary = secondary.addedAudio ? { ...secondary, referenceAudio: secondary.referenceAudio ?? extraAudio } : { ...secondary, addedAudio: extraAudio };
  let segments: SequencePreviewSegment[] = [];
  let missingExtraMedia = false;
  if (opening && blocks?.length) {
    for (const [idx, block] of blocks.entries()) {
      if (block.kind === "opening") { segments.push(opening); continue; }
      if (block.kind === "demo") { if (secondary) segments.push(secondary); continue; }
      const asset = extraAssets?.[block.assetId];
      if (!asset?.url) { missingExtraMedia = true; continue; }
      if (block.kind === "image") {
        segments.push({
          id: `block-image:${idx}:${asset.id}`,
          label: asset.title || `Screenshot ${idx + 1}`,
          url: asset.url,
          mediaKind: "image",
          imageMotion: block.motion ?? "none",
          durationSeconds: block.durationMs / 1000,
          width: asset.width ?? opening.width,
          height: asset.height ?? opening.height,
        });
      } else {
        const extraDuration = asset.durationSeconds ?? sizes[asset.url]?.duration ?? 0;
        if (extraDuration > 0) {
          segments.push({
            id: `block-video:${idx}:${asset.id}`,
            label: asset.title || `Clip ${idx + 1}`,
            url: asset.url,
            durationSeconds: extraDuration,
            width: asset.width ?? sizes[asset.url]?.width ?? opening.width,
            height: asset.height ?? sizes[asset.url]?.height ?? opening.height,
            muteOriginalAudio: Boolean(block.muteOriginalAudio),
          });
        } else {
          missingExtraMedia = true;
        }
      }
    }
  } else {
    segments = opening ? secondary ? [opening, secondary] : [opening] : [];
  }
  const resolvedImageOverlays: SequencePreviewImageOverlay[] = [];
  for (const [idx, overlay] of (imageOverlays ?? []).entries()) {
    const asset = extraAssets?.[overlay.assetId];
    if (!asset?.url) { missingExtraMedia = true; continue; }
    const mediaKind: "image" | "video" =
      overlay.mediaKind === "video" || asset.collection === "video" || asset.mimeType?.startsWith("video/")
        ? "video"
        : "image";
    resolvedImageOverlays.push({
      id: `overlay:${idx}:${overlay.assetId}`,
      url: asset.url,
      label: asset.title || (mediaKind === "video" ? `Video ${idx + 1}` : `Image ${idx + 1}`),
      mediaKind,
      startMs: overlay.startMs,
      endMs: overlay.endMs,
      placement: overlay.placement,
      widthFraction: overlay.widthFraction,
      ...(overlay.x !== undefined ? { x: overlay.x } : {}),
      ...(overlay.y !== undefined ? { y: overlay.y } : {}),
      ...(overlay.roundedCorners === false ? { roundedCorners: false } : {}),
    });
  }
  const openingDurationMs = opening ? (opening.editing ? opening.editing.trimEndMs - opening.editing.trimStartMs : opening.durationSeconds * 1000) : 0;
  const totalSequenceMs = segments.reduce((sum, seg) => sum + (seg.editing ? seg.editing.trimEndMs - seg.editing.trimStartMs : seg.durationSeconds * 1000), 0);
  const afterOpeningMs = Math.max(0, totalSequenceMs - openingDurationMs);
  const backgroundVolume = options?.backgroundVolume ?? .2;
  const demoOnlyMusic = options?.backgroundScope === "demo" && segments.length > 1 && openingDurationMs > 0 && afterOpeningMs > 0;
  const musicTiming = demoOnlyMusic ? { startMs: openingDurationMs, mixDurationMs: totalSequenceMs } : {};
  const backgroundAudio: SequencePreviewAudio | null = customMusic ? backgroundSource ? { url: backgroundSource.url, volume: backgroundVolume, playback: backgroundPlayback, ...musicTiming } : null : referenceAudio ?? (musicState?.audio ? { ...musicState.audio, volume: backgroundVolume, ...musicTiming } : null);
  const sequenceKey = JSON.stringify([segments, backgroundAudio, resolvedImageOverlays]);
  const showFinished = !editingPreview && !!finishedVideo && (watched !== sequenceKey || finishedSelected === finishedVideo.id);
  const sizePending = !openingPreview && sourceUrl && (!source?.width || !source?.height) && !sourceSize || !demoPreview && demoUrl && (!demoSource?.width || !demoSource?.height) && !demoSize;
  const disabledReason = previewDisabledReason ?? (customMusic && !backgroundSource ? "Loading your selected background music…" : null) ?? (missingExtraMedia ? "Loading inserted clips and pop-ups…" : null) ?? (!preparedOpening ? openingPreview?.disabledReason : null) ?? (!preparedDemo ? demoPreview?.disabledReason : null)
    ?? (sourceUrl && sizeErrors[sourceUrl] || demoUrl && sizeErrors[demoUrl] ? "A preview clip could not load. Go back to Edit and replace it or try again." : null)
    ?? (extraAudioNeedsSavedMix ? "Save the demo's clip audio edits before previewing all its audio layers together." : null)
    ?? (sizePending ? "Loading video dimensions for your preview…" : needsMusic && !backgroundAudio ? !enabled || !ownerId ? "Sign in to preview selected background music, or turn it off." : musicState?.error ?? "Loading your background music…" : null);
  function readSize(url: string, video: HTMLVideoElement) {
    if (video.videoWidth >= 64 && video.videoHeight >= 64 && Number.isFinite(video.duration) && video.duration > 0) setSizes(previous => ({ ...previous, [url]: { width: video.videoWidth, height: video.videoHeight, duration: video.duration } }));
  }
  const platform = workflowSelectedPlatforms(draft).map(value => SCHEDULE_PLATFORMS.find(option => option.value === value)?.label).filter(Boolean).join(" + ");
  return <section aria-label={editingPreview ? "Combined editing preview" : captionReview ? "Caption video preview" : "Post preview"} className={captionReview ? "flex h-full min-h-0 flex-col gap-3" : editingPreview ? "flex min-w-0 flex-col gap-3 border-t border-border/60 pt-5" : `${creation.editWorkspace} ${segments.length ? schedulePreview.workspace : ""}`}>
    {sourceUrl && !openingPreview && (!source?.width || !source?.height) ? <video key={`source:${sourceUrl}`} src={sourceUrl} preload="metadata" hidden aria-hidden="true" onLoadedMetadata={event => readSize(sourceUrl, event.currentTarget)} onError={() => setSizeErrors(previous => ({ ...previous, [sourceUrl]: true }))} /> : null}
    {demoUrl && !demoPreview && (!demoSource?.width || !demoSource?.height) ? <video key={`demo:${demoUrl}`} src={demoUrl} preload="metadata" hidden aria-hidden="true" onLoadedMetadata={event => readSize(demoUrl, event.currentTarget)} onError={() => setSizeErrors(previous => ({ ...previous, [demoUrl]: true }))} /> : null}
    <div><h2 className={creation.sectionTitle}>{editingPreview ? "Combined preview" : captionReview ? "Video preview" : showFinished ? "Prepared publishing video" : segments.length ? "Editing preview" : "Post preview"}</h2><p className={creation.sectionHelp}>{editingPreview ? "Your current clips, audio and subtitles. Changes appear here as you edit." : captionReview ? `${openingLabel}${secondary ? " → Demo" : ""}` : platform || "Choose a platform in Schedule."}</p></div>
    {onChangeSource ? <Button type="button" variant="ghost" className="self-end" onClick={onChangeSource}>Change video</Button> : null}
    {showFinished ? <WorkflowMediaPlayer asset={{ name: finishedVideo!.title, url: finishedVideo!.url, duration: finishedVideo!.durationSeconds, width: finishedVideo!.width, height: finishedVideo!.height }} kind="video" label="Scheduled finished video preview" /> : segments.length ? <>
      <WorkflowSequencePreview segments={segments} backgroundAudio={backgroundAudio} active={active} className={captionReview ? "min-h-0 flex-1" : schedulePreview.sequence} playbackDisabledReason={disabledReason} playbackWarning={previewWarning ?? (!preparedOpening ? openingPreview?.warning : null) ?? (!preparedDemo ? demoPreview?.warning : null)} onPlaybackStart={() => setWatched(sequenceKey)} showDescription={false}
        imageOverlays={resolvedImageOverlays.length ? resolvedImageOverlays : undefined}
        selectedImageOverlayIndex={selectedImageOverlayIndex}
        onSelectImageOverlay={onSelectImageOverlay}
        onImageOverlayMove={onImageOverlayMove}
        onTimeChange={onTimeChange}
        seekRequest={seekRequest}
        captions={options?.subtitles && captions && !disabledReason ? { transcript: captions, style: options.style, placement: options.placement ?? "bottom", corrections: options.corrections } : null} />
      <p role="status" className="text-xs leading-5 text-muted">{editingPreview ? "Play to check the complete video with your current settings." : captionReview ? "Play or scrub the video to check your words. Corrections appear in this preview." : <>{openingLabel}{secondary ? " → Demo" : ""} · Preview. {finishedVideo ? "Your publishing file is ready." : kind === "hook" ? `Choose Schedule video in ${resolvedEditTabLabel} to prepare your publishing file.` : "Choose Prepare final video to save your publishing file."}{options?.subtitles ? captions ? " Captions are shown in this preview. Review the rendered style in your final file." : " Generate captions in Edit to preview and correct the words." : ""}</>}</p>
      {finishedVideo ? <Button type="button" variant="outline" className="self-center" onClick={() => setFinishedSelected(finishedVideo.id)}>View finished video</Button> : null}
    </> : <div data-workflow-empty-post className={creation.postEmpty}><Video className="size-6 text-muted" aria-hidden="true" /><h3 className="text-lg font-semibold">Your finished video will appear here.</h3><p className={creation.sectionHelp}>{kind === "hook" ? `Choose Schedule video in ${resolvedEditTabLabel} to prepare your finished video.` : "Apply edits to save a finished video before scheduling."}</p></div>}
    {!segments.length ? <section aria-label="Post caption preview" className={creation.captionPreview}>
      <h3 className="text-sm font-medium">Post caption</h3>
      <p>{draft.caption || "Write a caption in Schedule to preview it here."}</p>
    </section> : null}
  </section>;
}
