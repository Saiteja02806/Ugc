import "server-only";
import { createHash } from "node:crypto";
import catalog from "./reference-text-catalog.json" with { type: "json" };
import reclassified from "./hook-wall-reclassification-text.json" with { type: "json" };
import notbeen3Text from "./hook-notbeen3-text.json" with { type: "json" };
import notbeen2Text from "./hook-notbeen2-text.json" with { type: "json" };
import { ReferenceTextSchema, type ReferenceText } from "./reference-text";
import { getRecreateReference } from "./recreate-catalog";
import { getCreatorAccountText } from "./creator-accounts.ts";
import { canAccessCreatorAccounts, isCreatorAccountReference } from "./creator-account-access.ts";
import { isCreatorSlideshowReference, findCreatorSlide } from "./creator-slideshows.ts";
import { readCreatorPrivateJson } from "./creator-private-files.ts";
import { getUnifiedExploreReferenceById } from "./unified-references-db.ts";
const creatorSlideText = readCreatorPrivateJson<{version: number; items: ReferenceText[]}>("creator-slide-text.json", {version: 1, items: []});

/** Only immutable catalogue identities resolve text; URLs from the client never do. */
export function getReferenceText(referenceId: string, slideId: string | null, format?: ReferenceText["format"], actor?: Parameters<typeof canAccessCreatorAccounts>[0]): ReferenceText | null {
  if (isCreatorSlideshowReference(referenceId)) {
    if (!canAccessCreatorAccounts(actor) || !slideId || format && format !== "slideshow") throw new Error("Choose an available slideshow reference.");
    const slide = findCreatorSlide(referenceId,slideId);
    const text = creatorSlideText.items.find(item=>item.referenceId===referenceId && item.slideId===slideId);
    if (!slide || !text || slide.sha256 !== text.sourceSha256) throw new Error("This source slide changed.");
    return ReferenceTextSchema.parse(text);
  }
  if (isCreatorAccountReference(referenceId)) {
    if (!canAccessCreatorAccounts(actor) || slideId !== null || format && format !== "hook") throw new Error("Choose an available catalogue reference.");
    const source = getCreatorAccountText(referenceId, actor);
    return source ? ReferenceTextSchema.parse(source) : null;
  }
  const reference = getRecreateReference(referenceId);
  if (!reference) throw new Error("Choose an available catalogue reference.");
  if (format && reference.format !== format) throw new Error("Choose a reference from this workflow.");
  const sourceUrl = reference.format === "slideshow"
    ? reference.slides.find(s => s.id === slideId)?.url
    : slideId === null ? reference.videoUrl : undefined;
  if (!sourceUrl) throw new Error("Choose a slide belonging to this reference.");
  const hash = new URL(sourceUrl).pathname.match(/\/([a-f0-9]{64})\.[a-z0-9]+$/i)?.[1];
  const raw = ([...catalog.items, ...reclassified.items, ...notbeen2Text.items, ...notbeen3Text.items] as unknown[]).find(value => {
    const item = value as Partial<ReferenceText>;
    return item.referenceId === referenceId && item.slideId === slideId;
  });
  if (!raw) return null;
  const item = ReferenceTextSchema.parse(raw);
  if (!hash || item.sourceSha256 !== hash || item.format !== reference.format) throw new Error("This reference text needs to be re-extracted from its current source.");
  return item;
}

/**
 * Resolves static reference text first, then falls back cleanly to published
 * `public.explore_references` rows (e.g. unified library Hook/Wall videos).
 */
export async function getUnifiedReferenceText(
  referenceId: string,
  slideId: string | null,
  format?: ReferenceText["format"],
  actor?: Parameters<typeof canAccessCreatorAccounts>[0],
): Promise<ReferenceText | null> {
  try {
    return getReferenceText(referenceId, slideId, format, actor);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      error.message !== "Choose an available catalogue reference." ||
      isCreatorSlideshowReference(referenceId) ||
      isCreatorAccountReference(referenceId)
    ) {
      throw error;
    }
  }

  const row = await getUnifiedExploreReferenceById(referenceId);
  if (!row || row.status !== "published" || (row.format !== "hook" && row.format !== "wall_text")) {
    throw new Error("Choose an available catalogue reference.");
  }
  if (format && row.format !== format) {
    throw new Error("Choose a reference from this workflow.");
  }
  if (slideId !== null) {
    throw new Error("Choose a slide belonging to this reference.");
  }

  const scriptRaw =
    row.script_json && typeof row.script_json === "object" && !Array.isArray(row.script_json)
      ? (row.script_json as Record<string, unknown>)
      : null;
  const hook = typeof scriptRaw?.hook === "string" ? scriptRaw.hook.trim() : "";
  const demo = typeof scriptRaw?.demo === "string" ? scriptRaw.demo.trim() : "";
  const outro = typeof scriptRaw?.outro === "string" ? scriptRaw.outro.trim() : "";
  const combinedText =
    row.format === "wall_text"
      ? [hook, demo, outro].filter(Boolean).join("\n").trim()
      : hook;
  if (!combinedText) return null;

  const sourceSha256 =
    typeof row.source_sha256 === "string" && /^[a-f0-9]{64}$/i.test(row.source_sha256)
      ? row.source_sha256.toLowerCase()
      : createHash("sha256")
          .update(`unified-ref:${row.id}:${row.video_url ?? row.poster_url}`)
          .digest("hex");
  const endMs = Math.max(1000, Math.round((row.duration_seconds ?? 6) * 1000));

  const blueprintRaw =
    scriptRaw?.blueprint && typeof scriptRaw.blueprint === "object" && !Array.isArray(scriptRaw.blueprint)
      ? (scriptRaw.blueprint as Record<string, unknown>)
      : null;
  const dbCaptionStyle =
    blueprintRaw?.hookCaptionStyle === "snapchat-classic" ||
    blueprintRaw?.hookCaptionStyle === "reference-social"
      ? blueprintRaw.hookCaptionStyle
      : undefined;

  return ReferenceTextSchema.parse({
    referenceId: row.id,
    slideId: null,
    sourceSha256,
    format: row.format,
    status: "ready",
    blocks: [{ text: combinedText.slice(0, 6000), startMs: 0, endMs }],
    extractedAt: "2026-11-24T00:00:00.000Z",
    model: "unified-explore-library",
    notes: "",
    ...(dbCaptionStyle ? { captionStyle: dbCaptionStyle } : {}),
  });
}
