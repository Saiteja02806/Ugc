"use client";

import { AudioLines, Plus } from "lucide-react";
import { useState } from "react";

import { RemoveMediaButton, WorkflowFilePicker, WorkflowMediaPlayer, type WorkflowAttachment } from "@/components/explore/hook-workflow-media-controls";
import creation from "@/components/explore/workflow-creation.module.css";
import studio from "@/components/explore/workflow-studio.module.css";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { WorkflowSavedAudioChoices } from "@/components/explore/workflow-saved-audio-choices";
import { WorkflowReferencePreview } from "@/components/explore/workflow-reference-preview";
import reference from "@/components/explore/workflow-reference-preview.module.css";
import { getVideoReferencePolicy } from "@/lib/ai-studio/video-reference-policy";
import type { AIStudioVideoModel } from "@/lib/ai-studio/generation-settings";

export type WorkflowAudioReferenceProps = {
  ownerId?: string | null;
  audioLabel: "Hook audio" | "Creator audio" | "Talking head audio";
  audio: WorkflowAttachment;
  audioMode: "voice" | "recording";
  onAudioModeChange: (mode: "voice" | "recording") => void;
};

/** An AI reference only; no recording is inserted as generated-video music. */
export function WorkflowAudioReference({ audioLabel, audio, ownerId, tile = false, layout = "tile", embedded = false, model = "seedance_2_5" }: WorkflowAudioReferenceProps & { tile?: boolean; layout?: "tile" | "row"; embedded?: boolean; model?: AIStudioVideoModel }) {
  const [open, setOpen] = useState(false);
  const audioName = audioLabel.toLowerCase();
  const { maxAudioDuration: maxDuration, minAudioDuration: minDuration } = getVideoReferencePolicy(model);
  const isRow = layout === "row";
  return <div className={isRow ? "w-full" : reference.picker}>
    {!isRow && audio.asset ? <WorkflowReferencePreview key={audio.asset.url} kind="voice" url={audio.asset.url} name={audio.asset.name} disabled={audio.loading} onRemove={audio.remove}
      media={<div className="flex h-full w-full min-w-0 flex-col items-center justify-center gap-1 px-2 pb-10 pt-2 text-center"><AudioLines aria-hidden="true" className="size-5 shrink-0" /><span className="line-clamp-2 w-full whitespace-normal break-all text-xs leading-4" title={audio.asset.name}>{audio.asset.name}</span></div>} /> : null}
    <Popover open={open} onOpenChange={setOpen}>
    {isRow ? (
      <PopoverTrigger render={<button type="button" disabled={audio.loading} aria-busy={audio.loading} data-state={audio.loading ? "loading" : audio.asset ? "selected" : audio.error ? "error" : "empty"} aria-label={`Select audio, ${audioName}${audio.asset ? ` selected: ${audio.asset.name}` : " optional"}`} title={audio.asset?.name ?? "Choose an optional voice audio reference"} className={cn("flex w-full items-center gap-2.5 px-2.5 text-left transition-colors hover:bg-card-muted/70 focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50", embedded ? "h-[42px] rounded-b-[10px] bg-transparent" : "h-10 rounded-xl border border-border bg-card")} />}>
        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-border/70 bg-card text-muted">
          <AudioLines className="size-3.5" aria-hidden="true" />
        </span>
        <span className={cn("min-w-0 flex-1 truncate text-xs", audio.asset ? "font-medium text-foreground-strong" : "text-muted")}>
          {audio.asset ? audio.asset.name : "Add optional voice audio"}
        </span>
        <Plus className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
      </PopoverTrigger>
    ) : (
      <PopoverTrigger render={<Button type="button" variant="outline" className={cn(creation.referenceButton, reference.action)} aria-busy={audio.loading} data-state={audio.loading ? "loading" : audio.asset ? "selected" : audio.error ? "error" : "empty"} aria-label={`Select audio, ${audioName}${audio.asset ? ` selected: ${audio.asset.name}` : " optional"}`} title={audio.asset?.name ?? "Choose an optional audio reference"} />}>
        {!audio.asset ? <>{tile ? <AudioLines aria-hidden="true" /> : null}<span className={creation.referenceLabel}>{tile ? "Select audio" : "Choose audio"}</span></> : null}<Plus className={reference.add} aria-hidden="true" />
      </PopoverTrigger>
    )}
    <PopoverContent side="right" align="start" className={cn(studio.floating, creation.floating)}>
      <PopoverTitle>Audio reference</PopoverTitle>
      <p className="text-xs text-muted">Pick a sample voice or add your own audio to guide the delivery. Seedance 2.5 accepts 5–30 seconds; WAN 3.0 accepts 1–15; MAGI-2 accepts 2–30.</p>
      <WorkflowFilePicker attachment={{ ...audio, choose: file => audio.choose(file, { minDuration, maxDuration }) }} kind="audio" label={audio.asset ? `Replace ${audioName}` : `Attach ${audioName}`} buttonLabel={audio.asset ? "Replace audio" : "Choose audio"} className="h-9 text-sm" />
      {open && ownerId ? <WorkflowSavedAudioChoices ownerId={ownerId} audio={audio} minDuration={minDuration} maxDuration={maxDuration} onVoiceReference={() => {}} /> : null}
      {audio.asset ? <>
        <div className="flex min-w-0 items-center gap-1"><WorkflowMediaPlayer asset={audio.asset} kind="audio" label={`${audioLabel} preview`} /><RemoveMediaButton label={audioName} onClick={audio.remove} /></div>
        <p className="break-all text-xs text-muted">{audio.asset.name}</p>
      </> : null}
      {audio.error ? <p role="alert" className="text-sm text-destructive">{audio.error}</p> : null}
      {audio.error && !audio.asset ? <Button type="button" variant="ghost" onClick={audio.remove}>Cancel audio selection</Button> : null}
    </PopoverContent>
  </Popover></div>;
}
