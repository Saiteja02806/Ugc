import { z } from "zod";
import { TALKING_HEAD_REMIX_MAX_SECONDS } from "./talking-head-script-remix.ts";
const scriptText = z.string().max(6000).regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f]*$/u);
const targetDuration = z.number().int().min(3).max(TALKING_HEAD_REMIX_MAX_SECONDS).optional();
export const TalkingHeadScriptRequestSchema = z.object({ requestKey: z.uuid(), referenceId: z.string().regex(/^talking-[a-z0-9-]{1,80}$/), sourceSha256: z.string().regex(/^[a-f0-9]{64}$/), transcriptSha256: z.string().regex(/^[a-f0-9]{64}$/), selectionSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(), businessProfileVersion: z.number().int().nonnegative(), script: scriptText.trim().min(1), reviewed: z.literal(true), targetDurationSeconds: targetDuration }).strict();
const demoBeatSchema = z
  .object({
    kind: z.enum(["image", "video"]).optional(),
    startSec: z.number().min(0).max(600).optional(),
    endSec: z.number().min(0.1).max(600).optional(),
    durationSec: z.number().min(0.2).max(60).optional(),
    cue: scriptText.trim().max(300).optional(),
  })
  .strict();

export const TalkingHeadSectionsScriptRequestSchema = z.object({
  requestKey: z.uuid(),
  mode: z.literal("sections"),
  avatarMode: z.enum(["full", "talk_demo", "sandwich", "cutout"]),
  referenceId: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,79}$/).optional(),
  sourceSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  businessProfileVersion: z.number().int().nonnegative().nullable().optional(),
  hookScript: scriptText.trim().min(1).max(3000),
  demoScript: scriptText.max(3000).optional(),
  outroScript: scriptText.max(3000).optional(),
  targetDurationSeconds: z.number().int().min(10).max(30).optional(),
  demoDurationSeconds: z.number().int().min(5).max(30).optional(),
  voiceSpeed: z.number().finite().min(0.8).max(1.2).optional(),
  demoAudioMode: z.enum(["voiceover", "original"]).optional(),
  demoNotes: scriptText.trim().max(600).optional(),
  demoBeats: z.array(demoBeatSchema).max(18).optional(),
  tighten: z.boolean().optional(),
  reviewed: z.literal(true),
}).strict();
export const TalkingHeadBlueprintVersionsRequestSchema = z.object({
  requestKey: z.uuid(),
  mode: z.literal("blueprint_versions"),
  avatarMode: z.enum(["full", "talk_demo", "sandwich", "cutout"]),
  count: z.union([z.literal(1), z.literal(3)]),
  concept: z.enum(["auto", "pain_point", "secret_hack", "before_after", "founder_story"]),
  customInstructions: scriptText.trim().max(500).optional(),
  referenceId: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,79}$/).optional(),
  sourceSections: z
    .object({
      hookScript: scriptText.max(3000).optional(),
      demoScript: scriptText.max(3000).optional(),
      outroScript: scriptText.max(3000).optional(),
    })
    .strict()
    .optional(),
  businessProfileVersion: z.number().int().nonnegative().nullable().optional(),
  targetDurationSeconds: z.number().int().min(10).max(30).optional(),
  demoDurationSeconds: z.number().int().min(5).max(30).optional(),
  voiceSpeed: z.number().finite().min(0.8).max(1.2).optional(),
  demoAudioMode: z.enum(["voiceover", "original"]).optional(),
  demoNotes: scriptText.trim().max(600).optional(),
  demoBeats: z.array(demoBeatSchema).max(18).optional(),
  tighten: z.boolean().optional(),
}).strict();
export const SilentReactionBeatsRequestSchema = z.object({
  requestKey: z.uuid(),
  mode: z.literal("silent_reaction_beats"),
  referenceId: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,79}$/).optional(),
  businessProfileVersion: z.number().int().nonnegative(),
  hookText: scriptText.max(120).optional(),
  demoBeats: z.array(scriptText.max(120)).max(6).optional(),
  beatCount: z.number().int().min(1).max(6),
  demoNotes: scriptText.trim().max(600).optional(),
}).strict();
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const videoPrompt = z.object({ version: z.literal(1), text: z.string().max(24000).regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f]*$/u), script: scriptText, sceneDirections: scriptText, selectionSha256: fingerprint, durationSeconds: z.number().int().positive(), targetDurationSeconds: targetDuration, businessProfileVersion: z.number().int().nonnegative().optional(), requestKey: z.uuid().optional() }).strict();
const pendingPrompt = z.object({ requestKey: z.uuid(), sceneDirections: scriptText.min(1), selectionSha256: fingerprint, hookEndMs: z.number().int().positive() }).strict();
const draft = z.object({ version: z.literal(1), script: scriptText.nullable(), createScriptAtOpen: scriptText.nullable().optional(), reviewed: z.boolean(), reviewedSelectionSha256: fingerprint.optional(), pending: TalkingHeadScriptRequestSchema.nullable(), pendingPrompt: pendingPrompt.optional(), videoPrompt: videoPrompt.optional(), earlierPrompt: videoPrompt.optional() }).strict();
export function readTalkingHeadScriptDraft(raw: string | null, referenceId: string, sourceSha256: string) {
  if (raw === null) return null;
  if (!raw || raw.length > 256000) throw Error("Saved script draft is invalid.");
  const value = draft.parse(JSON.parse(raw));
  if (value.pending && (value.pending.referenceId !== referenceId || value.pending.sourceSha256 !== sourceSha256)) throw Error("Saved script request belongs to another source.");
  if (value.pendingPrompt && (!value.pending || value.pendingPrompt.requestKey !== value.pending.requestKey || value.pendingPrompt.selectionSha256 !== value.pending.selectionSha256)) throw Error("Saved prompt context does not match its script request.");
  return value;
}
