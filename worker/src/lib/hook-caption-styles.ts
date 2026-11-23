import styles from "./hook-caption-styles.json" with { type: "json" };
import type { FormatTextPreset } from "./explore-format-edit.ts";

/** Reviewed recreation text presets for Hook references. */
export type HookCaptionStyle = Extract<FormatTextPreset, "snapchat-classic" | "reference-social">;
const reviewed = styles.items as Array<{ referenceId: string; sourceSha256: string; style: HookCaptionStyle }>;

/** The reference's own caption treatment, applied to a new untouched recreation
 * overlay only. Unlisted references and source-hash mismatches keep the
 * reference-social default. */
export function hookCaptionStyle(referenceId: string, sourceSha256: string): HookCaptionStyle | null {
  const entry = reviewed.find(item => item.referenceId === referenceId);
  return entry && entry.sourceSha256 === sourceSha256 ? entry.style : null;
}

/** Base style for a fresh automatic Hook overlay from a reviewed reference.
 * The measured layout fitter still owns the final font size. */
export const SNAPCHAT_CLASSIC_HOOK_TEXT_STYLE = { preset: "snapchat-classic", color: "#ffffff", width: .94, y: .075, fontSize: 56, backgroundOpacity: .58 } as const;
