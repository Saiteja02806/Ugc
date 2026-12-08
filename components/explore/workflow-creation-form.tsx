"use client";

/* eslint-disable @next/next/no-img-element -- Selected-photo chips use the public thumbnail helper; signed/private URLs bypass /_next/image. */
import Image from "next/image";
import { Check, Plus, UserRound, Video, X } from "lucide-react";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";

import { WorkflowFilePicker, WorkflowMediaPlayer, type WorkflowAttachment } from "@/components/explore/hook-workflow-media-controls";
import { WorkflowAudioReference, type WorkflowAudioReferenceProps } from "@/components/explore/workflow-audio-reference";
import { AiStudioSettingSelect } from "@/components/generation/ai-studio-composer";
import { WorkflowDurationControl } from "@/components/explore/workflow-duration-control";
import { WorkflowReferencePreview } from "@/components/explore/workflow-reference-preview";
import { TalkingHeadPhotoLibrary } from "@/components/explore/talking-head-photo-library";
import { PersonPhotoGuide } from "@/components/explore/person-photo-guide";
import type { StartingFrameSelection } from "@/lib/explore/uploaded-starting-frame";
import { WorkflowImageLibrary } from "@/components/explore/workflow-image-library";
import type { WorkflowImageAttachment } from "@/components/explore/use-local-workflow-images";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { CREATOR_REFERENCES } from "@/lib/ai-studio/creator-references";
import { AI_STUDIO_GENERATION_QUANTITIES, AI_STUDIO_VIDEO_ASPECT_RATIOS, getAIStudioVideoResolutions, parseAIStudioGenerationQuantity, parseAIStudioVideoAspectRatio, parseAIStudioVideoModel, parseAIStudioVideoResolution } from "@/lib/ai-studio/generation-settings";
import { getWorkflowVideoModels, type WorkflowGenerationSettings } from "@/lib/explore/workflow-generation-settings";
import { getVideoReferencePolicy } from "@/lib/ai-studio/video-reference-policy";
import { hookStartingFrameVideoDurations, isHookStartingFrameVideoModel } from "@/worker/src/lib/hook-starting-frame-video";
import type { AIStudioVideoDuration } from "@/lib/ai-studio/generation-settings";
import { cn } from "@/lib/utils";
import { imagePickerThumbnailUrl } from "@/lib/media/image-picker";
import studio from "@/components/explore/workflow-studio.module.css";
import creation from "@/components/explore/workflow-creation.module.css";
import sections from "@/components/explore/workflow-section-layout.module.css";
import imagePreview from "@/components/explore/workflow-reference-preview.module.css";
import photoPicker from "@/components/explore/format-person-image-picker.module.css";

const OUTPUTS = AI_STUDIO_GENERATION_QUANTITIES.map((count) => ({ value: String(count), label: `${count} version${count > 1 ? "s" : ""}` }));
const RATIOS = AI_STUDIO_VIDEO_ASPECT_RATIOS.map((ratio) => ({ value: ratio, label: ratio }));

export type WorkflowCreationFormProps = WorkflowAudioReferenceProps & {
  promptInvitation?: { referenceId: string; onOpen: () => void; disabled?: boolean };
  referenceInstructions?: { value: string; onChange: (value: string) => void; defaultValue?: string };
  instructions: string;
  onInstructionsChange: (value: string) => void;
  creator: WorkflowAttachment;
  imageReferences?: WorkflowImageAttachment;
  videoReference: WorkflowAttachment;
  generationSettings: WorkflowGenerationSettings;
  onGenerationSettingsChange: (patch: Partial<WorkflowGenerationSettings>) => void;
  startingFrameControl?: ReactNode;
  onStartingFrameSelect?: (frame: StartingFrameSelection) => boolean | void;
  onStartingFramePendingChange?: (pending: boolean) => void;
  onStartingFrameErrorChange?: (error: string | null) => void;
  startingFrameMode?: boolean;
  startingFrameSoundControl?: ReactNode;
  spokenScriptMode?: boolean;
  spokenScriptReview?: { reviewed: boolean; onChange: (reviewed: boolean) => void };
};

/** One mounted form at every size. Only the user can change instructions. */
export function WorkflowCreationForm({ kind, promptInvitation, referenceInstructions, instructions, onInstructionsChange, creator, imageReferences, videoReference, audio, audioLabel, audioMode, onAudioModeChange, ownerId, appScreenControl, generationSettings, onGenerationSettingsChange, startingFrameControl, onStartingFrameSelect, onStartingFramePendingChange, onStartingFrameErrorChange, startingFrameMode = false, startingFrameSoundControl, spokenScriptMode = false, spokenScriptReview }: WorkflowCreationFormProps & {
  kind: "hook" | "phone";
  appScreenControl?: ReactNode;
}) {
  const [dismissedPromptFor, setDismissedPromptFor] = useState<Set<string>>(new Set());
  const promptId = useId();
  const helperId = useId();
  const { model, duration, quantity, resolution, aspectRatio } = generationSettings;
  const referencePolicy = getVideoReferencePolicy(model);
  const models = getWorkflowVideoModels().filter(option => !startingFrameMode || isHookStartingFrameVideoModel(option.value));
  const qualities = getAIStudioVideoResolutions(model).map((value) => ({ value, label: value }));
  const prefix = kind === "hook" ? "Hook" : "Phone video";
  const referenceCount = (imageReferences?.assets.length ?? Number(Boolean(creator.asset))) + [videoReference.asset, audio.asset].filter(Boolean).length;
  const qualityField = <SettingField label="Quality"><AiStudioSettingSelect fieldLayout="classic" ariaLabel={`${prefix} quality`} value={resolution} onChange={(value) => onGenerationSettingsChange({ resolution: parseAIStudioVideoResolution(value) })} options={qualities} /></SettingField>;
  const quantityField = <SettingField label="Versions"><AiStudioSettingSelect fieldLayout="classic" ariaLabel={kind === "hook" ? "Number of hook videos" : "Number of phone videos"} value={String(quantity)} onChange={(value) => onGenerationSettingsChange({ quantity: parseAIStudioGenerationQuantity(Number(value)) })} options={OUTPUTS} /></SettingField>;
  const ratioField = <SettingField label="Ratio"><AiStudioSettingSelect fieldLayout="classic" ariaLabel={`${prefix} aspect ratio`} value={aspectRatio} onChange={(value) => onGenerationSettingsChange({ aspectRatio: parseAIStudioVideoAspectRatio(value) })} options={startingFrameMode ? RATIOS.filter(option => option.value === aspectRatio) : RATIOS} /></SettingField>;

  return <section aria-label={kind === "hook" ? "Hook composer" : "Phone video composer"} className={creation.composer}>
    <h2 className="sr-only">Create</h2>
    {appScreenControl ? <section aria-label="App screen input" className={creation.finishRow}>
      <h3 className="text-sm font-medium">Inside the phone</h3>
      {appScreenControl}
    </section> : null}
    <section aria-label="Optional references" className={kind === "hook" ? creation.classicReferences : sections.references}>
      <div className={sections.referencesHeading}><h3>{kind === "hook" ? "Optional references" : "Generation references"}</h3>{kind !== "hook" ? <span>Optional</span> : null}{referenceCount ? <span>{referenceCount} attached</span> : null}</div>
      <div className={creation.referenceGrid}>
        <div className={kind === "hook" ? creation.classicReference : sections.referenceCard}><h4 className={kind === "hook" ? "sr-only" : undefined}>Image reference</h4>{kind !== "hook" ? <p>Appearance</p> : null}
        {startingFrameControl ?? (kind === "hook" ? <TalkingHeadCreatorPicker creator={creator} imageReferences={imageReferences} ownerId={ownerId} tile onStartingFrameSelect={onStartingFrameSelect} onStartingFramePendingChange={onStartingFramePendingChange} onStartingFrameErrorChange={onStartingFrameErrorChange} startingFrameMaxBytes={getVideoReferencePolicy(generationSettings.model).maxImageBytes} /> : <CreatorPicker creator={creator} imageReferences={imageReferences} ownerId={ownerId} />)}
        </div>
        <div className={kind === "hook" ? creation.classicReference : sections.referenceCard}><h4 className={kind === "hook" ? "sr-only" : undefined}>Video reference</h4>{kind !== "hook" ? <p>Scene & motion</p> : null}
        <div className={imagePreview.picker}>
        {videoReference.asset ? <WorkflowReferencePreview key={videoReference.asset.url} kind="video" url={videoReference.asset.url} name={videoReference.asset.name} disabled={videoReference.loading} onRemove={videoReference.remove} media={<ReferenceVideoThumbnail url={videoReference.asset.url} />} /> : null}
        <Popover>
          <PopoverTrigger render={<Button type="button" variant="outline" aria-label="Choose video reference" aria-busy={videoReference.loading} data-state={videoReference.loading ? "loading" : videoReference.error ? "error" : videoReference.asset ? "selected" : "empty"} title={videoReference.asset?.name ?? "Choose an optional video reference"} className={cn(creation.referenceButton, imagePreview.action)} />}>
            {!videoReference.asset ? <>{kind === "hook" ? <Video aria-hidden="true" /> : null}<span className={creation.referenceLabel}>{kind === "hook" ? "Video reference" : "Choose video"}</span></> : null}<Plus className={imagePreview.add} aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent side="right" align="start" className={cn(studio.floating, creation.floating)}>
            <PopoverTitle>Video reference</PopoverTitle>
            <p className="text-sm leading-6 text-muted">Guide the scene and motion. WAN 3.0: up to 15 seconds and 32 MB · Seedance 2.5: up to 30 seconds and 250 MB.</p>
            {videoReference.asset ? <><WorkflowMediaPlayer asset={videoReference.asset} kind="video" label="Video reference preview" className="mx-auto aspect-auto h-auto max-h-[40dvh] w-auto max-w-full bg-transparent" /><p className="break-all text-xs text-muted">{videoReference.asset.name}</p></> : null}
            <WorkflowFilePicker attachment={{ ...videoReference, choose: file => videoReference.choose(file, { maxDuration: referencePolicy.maxVideoDuration, maxBytes: referencePolicy.maxVideoBytes }) }} kind="video" label={videoReference.asset ? "Replace video reference" : "Attach video reference"} className="h-9 text-sm" />
            {videoReference.asset || videoReference.error ? <Button type="button" variant="ghost" aria-label="Remove video reference" className="h-9 text-sm" onClick={videoReference.remove}>Remove video</Button> : null}
            {videoReference.error ? <p role="alert" className="text-sm text-destructive">{videoReference.error}</p> : null}
          </PopoverContent>
        </Popover>
        </div>
        </div>
        <div className={kind === "hook" ? creation.classicReference : sections.referenceCard}><h4 className={kind === "hook" ? "sr-only" : undefined}>Audio reference</h4>{kind !== "hook" ? <p>Vocal delivery</p> : null}
        <WorkflowAudioReference audio={audio} audioLabel={audioLabel} audioMode={audioMode} onAudioModeChange={onAudioModeChange} ownerId={ownerId} tile={kind === "hook"} model={model} />
        </div>
      </div>
      <p className={kind === "hook" ? "sr-only" : creation.sectionHelp}>References are optional. Use WAN 3.0 or Seedance 2.5 for video and audio guidance.</p>
    </section>
    {creator.loading || videoReference.loading || audio.loading ? <p role="status" className={creation.sectionHelp}>Reading your reference…</p> : null}
    {creator.error || videoReference.error || audio.error ? <p role="alert" className="text-xs leading-5 text-destructive">{creator.error || videoReference.error || audio.error}</p> : null}

    {promptInvitation ? !dismissedPromptFor.has(promptInvitation.referenceId) ? <section aria-label="Personalize this Talking Head" className="relative rounded-xl border border-border p-3 pr-10">
      <button type="button" aria-label="Dismiss prompt suggestion" className="absolute right-1 top-1 flex size-8 items-center justify-center rounded-md text-muted hover:text-foreground" onClick={() => setDismissedPromptFor(new Set([...dismissedPromptFor, promptInvitation.referenceId]))}><X className="size-3.5" aria-hidden="true" /></button>
      <Button type="button" variant="outline" size="sm" disabled={promptInvitation.disabled} onClick={promptInvitation.onOpen}>Remix source hook</Button>
      <p className="mt-2 text-xs leading-5 text-muted">Open Script &amp; Remix to adapt this video&apos;s spoken hook for your business.</p>
    </section> : null : referenceInstructions ? <div className={cn(creation.instructionsField, creation.referencePromptSection)} aria-label="Reference instructions">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`${promptId}-reference`} className="text-sm font-medium">Reference instructions</label>
        <span className="flex items-center gap-2">
          {referenceInstructions.defaultValue && referenceInstructions.value !== referenceInstructions.defaultValue ? <button type="button" className={creation.referencePromptAction} aria-label="Restore default instructions" onClick={() => referenceInstructions.onChange(referenceInstructions.defaultValue ?? "")}>Restore default</button> : null}
          {referenceInstructions.value ? <button type="button" className={creation.referencePromptAction} aria-label="Clear default instructions" onClick={() => referenceInstructions.onChange("")}><X className="size-3.5" aria-hidden="true" /></button> : null}
        </span>
      </div>
      <textarea id={`${promptId}-reference`} maxLength={8000} value={referenceInstructions.value} onChange={event => referenceInstructions.onChange(event.target.value)} placeholder="Write your own scene instructions." className={cn(creation.prompt, creation.referencePrompt)} />
    </div> : null}
    <div className={creation.instructionsField}>
      <label htmlFor={promptId} className="block text-sm font-medium">{spokenScriptMode ? "Talking Head script" : "Your instructions"}</label>
      {spokenScriptMode ? <p className="text-xs leading-5 text-muted">Only these words will be spoken. Use Sound on and choose enough time for the full hook.</p> : null}
      {kind === "hook" ? <p id={helperId} className="sr-only">Describe the words, delivery and setting. Text-only prompts are supported; reference images are optional.</p> : null}
      <div data-prompt-editor className={cn("relative", startingFrameSoundControl && creation.promptWithAction)}>
      <textarea id={promptId} name={`${kind}Instructions`} autoComplete="off" rows={4} value={instructions}
        onChange={(event) => onInstructionsChange(event.target.value)}
        placeholder={kind === "hook" ? "Example: A creator looks into the camera and says, “Still planning your day in five apps? Try this instead.” Use natural lighting, a close-up shot, and a casual, friendly tone." : "Example: A creator holds a phone toward the camera and says, “This app keeps my day in one place.” Show the attached app screen inside the phone. Use natural lighting and a casual, friendly delivery."} aria-describedby={helperId}
        className={cn(creation.prompt, startingFrameSoundControl && creation.promptWithAttachments)} />
      {startingFrameSoundControl ? <div className="absolute right-3 bottom-3">{startingFrameSoundControl}</div> : null}
      </div>
    </div>
    {spokenScriptMode && spokenScriptReview ? <label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={spokenScriptReview.reviewed} onChange={event => spokenScriptReview.onChange(event.target.checked)} className="mt-1" />I reviewed these spoken words; demo narration is excluded.</label> : null}
    {kind === "phone" ? <p id={helperId} className="sr-only">Nothing is prefilled or rewritten. Your instructions stay unchanged. Text-only prompts are supported; reference images are optional.</p> : null}

    <section aria-label="Video settings" className={kind === "hook" ? "space-y-3" : "mt-4 border-t border-border pt-4"}>
    <div role="group" aria-label={`${prefix} generation settings`} className={creation.settingsGrid}>
      <SettingField label="Model"><AiStudioSettingSelect fieldLayout="classic" ariaLabel={`${prefix} model`} value={model} onChange={(value) => { onGenerationSettingsChange({ model: parseAIStudioVideoModel(value) }); }} options={models} /></SettingField>
      <SettingField label="Duration">{startingFrameMode ? <AiStudioSettingSelect fieldLayout="classic" ariaLabel={`${prefix} duration`} value={String(duration)} onChange={value => onGenerationSettingsChange({ duration: Number(value) as AIStudioVideoDuration })} options={hookStartingFrameVideoDurations(model).map(value => ({ value: String(value), label: `${value} seconds` }))} /> : <WorkflowDurationControl fieldLayout="classic" key={model} ariaLabel={`${prefix} duration`} model={model} value={duration} onChange={(duration) => onGenerationSettingsChange({ duration })} />}</SettingField>
      {qualityField}{quantityField}
      {ratioField}
    </div>
    </section>
  </section>;
}

function SettingField({ label, children }: { label: string; children: ReactNode }) {
  return <div className={creation.settingField}><span className="text-sm font-medium">{label}</span>{children}</div>;
}

export function TalkingHeadCreatorPicker({ creator, imageReferences, ownerId, tile = false, layout = "tile", embedded = false, onStartingFrameSelect, onStartingFramePendingChange, onStartingFrameErrorChange, startingFrameMaxBytes }: {
  creator: WorkflowAttachment; imageReferences?: WorkflowImageAttachment; ownerId?: string | null; tile?: boolean; layout?: "tile" | "row" | "strip"; embedded?: boolean;
  onStartingFrameSelect?: (frame: StartingFrameSelection) => boolean | void;
  onStartingFramePendingChange?: (pending: boolean) => void; startingFrameMaxBytes: number;
  onStartingFrameErrorChange?: (error: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [librarySection, setLibrarySection] = useState<"person" | "influencers" | "catalog">("person");
  const [libraryRevision, setLibraryRevision] = useState(0);
  const [hasAutoSwitchedToCatalog, setHasAutoSwitchedToCatalog] = useState(false);
  const uploadInput = useRef<HTMLInputElement>(null);
  const images = imageReferences?.assets ?? (creator.asset ? [creator.asset] : []);
  const full = Boolean(imageReferences && images.length >= imageReferences.maxImages);
  const selected = CREATOR_REFERENCES.find((reference) => reference.src === creator.asset?.url);
  const label = selected ? `Creator ${CREATOR_REFERENCES.indexOf(selected) + 1}` : creator.asset ? "Custom creator" : "Creator";
  const isRow = layout === "row";
  const isStrip = layout === "strip";
  const quickCreators = CREATOR_REFERENCES.slice(0, 5);
  const quickCreatorSrcs = new Set(quickCreators.map((ref) => ref.src));
  const customSelectedImages = images.filter((image) => !quickCreatorSrcs.has(image.url));
  return <div className={isRow || isStrip ? "w-full min-w-0" : imagePreview.picker}>
    {!isRow && !isStrip && images.length ? <><div className={imagePreview.images} data-count={images.length}>{images.map(image => <WorkflowReferencePreview key={image.url} url={image.url} name={image.name} disabled={creator.loading} onRemove={imageReferences ? () => imageReferences.removeImage(image.url) : creator.remove} />)}</div>{images.length > 1 ? <span className={imagePreview.count}>{images.length} images</span> : null}</> : null}
    {imageReferences ? <input ref={uploadInput} type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Add reference images" disabled={creator.loading || full} onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; if (files.length) void imageReferences.chooseFiles(files); }} /> : null}
    <Dialog open={open} onOpenChange={setOpen}>
    {isStrip ? (
      <div data-presenter-strip className="flex items-center gap-2 overflow-x-auto pb-0.5">
        {customSelectedImages.map((image) => (
          <div key={image.url} className="relative h-[86px] w-[68px] shrink-0 overflow-hidden rounded-xl border-2 border-foreground-strong bg-card">
            <img src={imagePickerThumbnailUrl(image.url)} alt={image.name} className="h-full w-full object-cover" />
            <button
              type="button"
              aria-label={`Remove ${image.name}`}
              disabled={creator.loading}
              onClick={imageReferences ? () => imageReferences.removeImage(image.url) : creator.remove}
              className="absolute right-1 top-1 inline-flex size-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </div>
        ))}
        {quickCreators.map((reference, index) => {
          const isPicked = images.some((image) => image.url === reference.src);
          return (
            <button
              key={reference.id}
              type="button"
              disabled={creator.loading || (full && !isPicked)}
              aria-pressed={isPicked}
              aria-label={`Choose influencer ${index + 1}`}
              onClick={() => {
                const existing = images.find((image) => image.url === reference.src);
                if (existing) {
                  if (imageReferences) imageReferences.removeImage(existing.url);
                  else creator.remove();
                  return;
                }
                if (imageReferences && images.length > 0) {
                  imageReferences.remove();
                }
                creator.chooseLibraryImage({ name: reference.fileName, url: reference.src });
              }}
              className={cn(
                "relative h-[86px] w-[68px] shrink-0 overflow-hidden rounded-xl bg-card transition-all focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50",
                isPicked
                  ? "border-2 border-foreground-strong shadow-xs"
                  : "border border-border/75 opacity-85 hover:border-foreground/35 hover:opacity-100",
              )}
            >
              <img
                src={reference.src}
                alt=""
                width={68}
                height={86}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
              {isPicked ? (
                <span aria-hidden="true" className="absolute right-1 top-1 inline-flex size-4 items-center justify-center rounded-full bg-foreground-strong text-background shadow-xs">
                  <Check className="size-2.5" strokeWidth={3} />
                </span>
              ) : null}
            </button>
          );
        })}
        <DialogTrigger render={<button type="button" disabled={creator.loading} aria-busy={creator.loading} data-state={creator.loading ? "loading" : creator.error ? "error" : creator.asset ? "selected" : "available"} aria-label={`Choose or upload influencer, currently ${creator.asset ? label : "none selected"}`} className="flex h-[86px] w-[72px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border/85 bg-card-muted/35 px-1.5 text-center text-muted transition-colors hover:border-foreground/40 hover:bg-card-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50" />}>
          <span className="inline-flex size-7 items-center justify-center rounded-full border border-border/80 bg-card text-foreground">
            <Plus className="size-3.5" aria-hidden="true" />
          </span>
          <span className="text-[11px] font-medium leading-3">Upload</span>
        </DialogTrigger>
      </div>
    ) : isRow ? (
      <DialogTrigger render={<button type="button" disabled={creator.loading} aria-busy={creator.loading} data-state={creator.loading ? "loading" : creator.error ? "error" : creator.asset ? "selected" : "available"} title={creator.asset?.name ?? "Choose or upload an influencer"} aria-label={`Choose image, currently ${creator.asset ? label : "none selected"}`} className={cn("flex w-full items-center gap-2.5 px-2.5 text-left transition-colors hover:bg-card-muted/70 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50", embedded ? "h-[42px] rounded-t-[10px] bg-transparent" : "h-11 rounded-xl border border-border bg-card")} />}>
        {images.length ? (
          <>
            <span className="flex shrink-0 items-center -space-x-1.5">
              {images.slice(0, 4).map((image) => (
                <img
                  key={image.url}
                  src={imagePickerThumbnailUrl(image.url)}
                  alt=""
                  className="size-7 rounded-lg border border-background object-cover"
                />
              ))}
            </span>
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground-strong">
              {images.length === 1 ? images[0]!.name : `${images.length} influencer photos`}
            </span>
            <span className="shrink-0 text-[11px] font-medium text-muted">Change</span>
          </>
        ) : (
          <>
            <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-border/70 bg-card text-muted">
              <UserRound className="size-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted">Choose or upload influencer</span>
            <Plus className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
          </>
        )}
      </DialogTrigger>
    ) : (
      <DialogTrigger render={<Button type="button" variant="outline" className={cn(creation.referenceButton, imagePreview.action)} aria-busy={creator.loading} data-state={creator.loading ? "loading" : creator.error ? "error" : creator.asset ? "selected" : "available"} title={creator.asset?.name ?? "Choose an optional creator image"} aria-label={`Choose image, currently ${creator.asset ? label : "none selected"}`} />}>
        {!creator.asset ? <>{tile ? <UserRound aria-hidden="true" /> : null}<span className={creation.referenceLabel}>Choose image</span></> : null}<Plus className={imagePreview.add} aria-hidden="true" />
      </DialogTrigger>
    )}
    <DialogContent className={photoPicker.dialog}>
      <header className={photoPicker.header}>
      <DialogTitle className={photoPicker.title}>Choose person photos</DialogTitle>
      <DialogDescription className={photoPicker.description}>Choose clear photos of the same person.</DialogDescription>
      <div className={photoPicker.headerActions}><div className={photoPicker.purpose} role="group" aria-label="Photo library sections">{(["person", "influencers"] as const).map(section => <Button key={section} type="button" variant="outline" size="sm" aria-pressed={librarySection === section} disabled={creator.loading} onClick={() => { setLibrarySection(section); setLibraryRevision(value => value + 1); }} className={cn(librarySection === section && "border-foreground/30 bg-card")}>{section === "person" ? "Person photos" : "My Influencers"}</Button>)}</div><Button type="button" variant="outline" size="sm" aria-pressed={librarySection === "catalog"} disabled={creator.loading} onClick={() => { setLibrarySection(librarySection === "catalog" ? "person" : "catalog"); setLibraryRevision(value => value + 1); }} className={cn("ml-auto text-xs", librarySection === "catalog" && "border-foreground/30 bg-card")}>Vidmake Influencers</Button><PersonPhotoGuide /></div>
      </header>
      <div className={photoPicker.body}>
      <aside hidden className={photoPicker.selection} aria-label="Selected reference images">
        <div className={photoPicker.selectionHeading}><h3>Your photos</h3><p>Choose clear photos of the same person.</p></div>
        {images.length ? <div className={photoPicker.selectedGrid}>{images.map(image => <div className={photoPicker.selectedPhoto} key={image.url}><div className={photoPicker.selectedVisual}><img src={imagePickerThumbnailUrl(image.url)} alt={`Selected reference: ${image.name}`} width={128} height={160} /><Button type="button" variant="ghost" size="icon-sm" className={photoPicker.removePhoto} aria-label={`Remove selected image: ${image.name}`} disabled={creator.loading} onClick={imageReferences ? () => imageReferences.removeImage(image.url) : creator.remove}><X className="size-3.5" aria-hidden="true" /></Button></div></div>)}</div> : <div className={photoPicker.emptySelection}><UserRound aria-hidden="true" /><strong>Start with a clear face</strong><span>Upload a photo or choose one from the library.</span></div>}
      </aside>
      <div className={photoPicker.library}>
      <TalkingHeadPhotoLibrary key={`${ownerId}:${librarySection}:${libraryRevision}`} ownerId={ownerId} section={librarySection} onSectionChange={setLibrarySection}
        canAutoSwitchEmptyUploads={!hasAutoSwitchedToCatalog}
        onAutoSwitchEmptyUploads={() => {
          if (!hasAutoSwitchedToCatalog) {
            setHasAutoSwitchedToCatalog(true);
            setLibrarySection("catalog");
          }
        }}
        disabled={creator.loading} selectedIds={images.map(image => image.assetId)} limitReached={full}
        onStartingFramePendingChange={onStartingFramePendingChange} onStartingFrameErrorChange={onStartingFrameErrorChange} startingFrameMaxBytes={startingFrameMaxBytes}
        onDeselect={id => { const image = images.find(image => image.assetId === id); if (image && imageReferences) imageReferences.removeImage(image.url); }}
        onSelectUpload={async asset => Boolean(ownerId && await imageReferences?.chooseSavedImage?.(asset, ownerId))}
        onSelectInfluencer={async id => Boolean(ownerId && await imageReferences?.chooseInfluencerImage?.(id, ownerId))}
        onSelectStartingFrame={onStartingFrameSelect ? frame => { const accepted = onStartingFrameSelect(frame); if (accepted !== false) setOpen(false); return accepted; } : undefined}
        uploadControl={<Button type="button" variant="outline" size="sm" disabled={creator.loading || full} onClick={() => uploadInput.current?.click()}><Plus className="size-3.5" aria-hidden="true" />Upload photos</Button>}>
      <div className={photoPicker.libraryGrid}>
        {CREATOR_REFERENCES.map((reference, index) => <Button key={reference.id} type="button" variant="ghost" aria-label={`Use creator ${index + 1}`} aria-pressed={images.some(image => image.url === reference.src)}
          disabled={creator.loading || full && !images.some(image => image.url === reference.src)} className="relative h-auto overflow-hidden rounded-2xl p-0" onClick={() => { const existing = images.find(image => image.url === reference.src); if (existing && imageReferences) { imageReferences.removeImage(existing.url); return; } creator.chooseLibraryImage({ name: reference.fileName, url: reference.src }); if (!imageReferences) setOpen(false); }}>
          <Image src={reference.src} alt="" width={56} height={74} sizes="56px" className="aspect-[3/4] w-full object-cover" />
          <span aria-hidden="true" className={cn("pointer-events-none absolute right-1 top-1 flex size-5 items-center justify-center rounded-md border-2 shadow-sm", images.some(image => image.url === reference.src) ? "border-white bg-black/70 text-white" : "border-white bg-black/60")}>{images.some(image => image.url === reference.src) ? <Check className="size-3.5" /> : null}</span>
        </Button>)}
      </div>
      </TalkingHeadPhotoLibrary>
      </div></div>
      <footer className={photoPicker.footer}>
        <div className={photoPicker.footerStatus}><p role="status">{images.length} of {imageReferences?.maxImages ?? 1} images selected</p>{creator.error ? <p role="alert" className="text-destructive">{creator.error}</p> : null}</div>
        {images.length ? <Button type="button" variant="ghost" aria-label="Clear selected photos" disabled={creator.loading} onClick={creator.remove}>Clear selection</Button> : null}
        <Button type="button" disabled={creator.loading} onClick={() => setOpen(false)}>Done</Button>
      </footer>
    </DialogContent>
  </Dialog></div>;
}

function CreatorPicker({ creator, imageReferences, ownerId, tile = false }: { creator: WorkflowAttachment; imageReferences?: WorkflowImageAttachment; ownerId?: string | null; tile?: boolean }) {
  const [open, setOpen] = useState(false);
  const uploadInput = useRef<HTMLInputElement>(null);
  const images = imageReferences?.assets ?? (creator.asset ? [creator.asset] : []);
  const full = Boolean(imageReferences && images.length >= imageReferences.maxImages);
  const selected = CREATOR_REFERENCES.find((reference) => reference.src === creator.asset?.url);
  const label = selected ? `Creator ${CREATOR_REFERENCES.indexOf(selected) + 1}` : creator.asset ? "Custom creator" : "Creator";
  return <div className={imagePreview.picker}>
    {images.length ? <><div className={imagePreview.images} data-count={images.length}>{images.map(image => <WorkflowReferencePreview key={image.url} url={image.url} name={image.name} disabled={creator.loading} onRemove={imageReferences ? () => imageReferences.removeImage(image.url) : creator.remove} />)}</div>{images.length > 1 ? <span className={imagePreview.count}>{images.length} images</span> : null}</> : null}
    {imageReferences ? <input ref={uploadInput} type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" aria-label="Add reference images" disabled={creator.loading || full} onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; if (files.length) void imageReferences.chooseFiles(files); }} /> : null}
    <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger render={<Button type="button" variant="outline" className={cn(creation.referenceButton, imagePreview.action)} aria-busy={creator.loading} data-state={creator.loading ? "loading" : creator.error ? "error" : creator.asset ? "selected" : "available"} title={creator.asset?.name ?? "Choose an optional creator image"} aria-label={`Choose image, currently ${creator.asset ? label : "none selected"}`} />}>
      {!creator.asset ? <>{tile ? <UserRound aria-hidden="true" /> : null}<span className={creation.referenceLabel}>Choose image</span></> : null}<Plus className={imagePreview.add} aria-hidden="true" />
    </PopoverTrigger>
    <PopoverContent side="bottom" align="center" className={cn(studio.floating, creation.floating)} style={{ maxHeight: "min(calc(100dvh - 2rem), var(--available-height))", maxWidth: "min(calc(100vw - 2rem), var(--available-width))" }}>
      <PopoverTitle>Choose image</PopoverTitle>
      <p className="text-sm leading-6 text-muted">{imageReferences ? `Add up to ${imageReferences.maxImages} appearance or product images. Describe how to use them in your instructions.` : "Optional creator image. Your instructions decide how the creator appears."}</p>
      <div className="flex flex-wrap items-center gap-2">{imageReferences ? <Button type="button" variant="outline" className="h-9 gap-2 text-sm" disabled={creator.loading || full} onClick={() => uploadInput.current?.click()}><Plus className="size-4" aria-hidden="true" />Add images</Button> : <WorkflowFilePicker attachment={creator} kind="image" label="Upload creator" className="h-9 text-sm" />}<Button type="button" variant="ghost" aria-label="Remove creator" className="h-9 text-sm" onClick={() => { creator.remove(); setOpen(false); }}>None</Button></div>
      {imageReferences ? <div className="flex items-center justify-between gap-3"><p role="status" className="text-xs text-muted">{images.length} of {imageReferences.maxImages} images selected</p><Button type="button" variant="outline" size="sm" disabled={creator.loading} onClick={() => setOpen(false)}>Done</Button></div> : null}
      <WorkflowImageLibrary ownerId={ownerId} open={open} disabled={creator.loading} limitReached={full} selectedIds={images.map(image => image.assetId)} onDeselect={imageReferences ? id => { const image = images.find(image => image.assetId === id); if (image) imageReferences.removeImage(image.url); } : undefined} onSelect={async asset => {
        if (!ownerId) return false;
        const accepted = await imageReferences?.chooseSavedImage?.(asset, ownerId) ?? false;
        if (accepted && !imageReferences) setOpen(false); return accepted;
      }}>
      <div className="grid max-h-60 grid-cols-4 gap-2 overflow-y-auto py-1 sm:grid-cols-5">
        {CREATOR_REFERENCES.map((reference, index) => <Button key={reference.id} type="button" variant="ghost" aria-label={`Use creator ${index + 1}`} aria-pressed={images.some(image => image.url === reference.src)}
          disabled={creator.loading || full && !images.some(image => image.url === reference.src)} className="relative h-auto overflow-hidden rounded-2xl p-0" onClick={() => { const existing = images.find(image => image.url === reference.src); if (existing && imageReferences) { imageReferences.removeImage(existing.url); return; } creator.chooseLibraryImage({ name: reference.fileName, url: reference.src }); if (!imageReferences) setOpen(false); }}>
          <Image src={reference.src} alt="" width={56} height={74} sizes="56px" className="aspect-[3/4] w-full object-cover" />
          <span aria-hidden="true" className={cn("pointer-events-none absolute right-1 top-1 flex size-5 items-center justify-center rounded-md border-2 shadow-sm", images.some(image => image.url === reference.src) ? "border-white bg-black/70 text-white" : "border-white bg-black/60")}>{images.some(image => image.url === reference.src) ? <Check className="size-3.5" /> : null}</span>
        </Button>)}
      </div>
      </WorkflowImageLibrary>
      {creator.error ? <p role="alert" className="text-sm text-destructive">{creator.error}</p> : null}
    </PopoverContent>
  </Popover></div>;
}

/** No playback or crop controls inside a tile; detach before the blob is released. */
export function ReferenceVideoThumbnail({ url, onDurationChange }: { url: string; onDurationChange?: (duration: number) => void }) {
  const current = useRef<HTMLVideoElement | null>(null);
  const playerRef = useCallback((player: HTMLVideoElement | null) => {
    if (current.current && current.current !== player) {
      current.current.pause();
      current.current.removeAttribute("src");
      current.current.load();
    }
    current.current = player;
    if (player && player.getAttribute("src") !== url) player.setAttribute("src", url);
  }, [url]);
  return <video key={url} ref={playerRef} src={url} muted playsInline preload="metadata" aria-hidden="true" className={creation.referenceMedia}
    onLoadedMetadata={event => {
      const duration = event.currentTarget.duration;
      if (Number.isFinite(duration) && duration > 0) onDurationChange?.(duration);
    }} />;
}
