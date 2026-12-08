/**
 * Client-safe helper kept separate from `reference-video-prompts.ts` so UI
 * components do not pull ~1 MB of static per-video motion JSON into client bundles.
 */
export function combineReferenceVideoPrompt(
  referencePrompt: string,
  userPrompt: string,
): string {
  return [referencePrompt.trim(), userPrompt.trim()].filter(Boolean).join("\n\n");
}
