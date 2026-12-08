import "server-only";
import catalog from "./talking-head-reference-catalog.json" with { type: "json" };
import sources from "./talking-head-source-manifest.json" with { type: "json" };
import uploadBatches from "./reference-upload-batches.json" with { type: "json" };
import { applyReferenceUploadBatches, type ReferenceUploadBatch } from "./reference-upload-batches.ts";
import type { TalkingHeadReference } from "./talking-head-reference";
import { getVideoReferenceViews } from "./hook-reference-views.ts";
import { getStaticTalkingHeadFormat } from "./talking-head-static-formats.ts";

const talkingHeadCatalogCache = new Map<string, TalkingHeadReference[]>();

/** Separate catalogue: these examples never enter Hook Video or Saved demos. */
export function getTalkingHeadReferences(): TalkingHeadReference[] {
  const cacheKey = [
    process.env.GCP_STORAGE_BUCKET ?? "",
    process.env.GOOGLE_CLOUD_STORAGE_BUCKET ?? "",
    process.env.GCP_STORAGE_PUBLIC_BASE_URL ?? "",
    process.env.GCS_PUBLIC_BASE_URL ?? "",
  ].join("|");
  const cached = talkingHeadCatalogCache.get(cacheKey);
  if (cached) return [...cached];
  const items = catalog.items as Array<Pick<TalkingHeadReference, "id" | "title" | "videoUrl" | "previewVideoUrl" | "hookPreviewVideoUrl" | "posterUrl" | "durationSeconds" | "generationPrompt" | "sourceUrl">>;
  const built = items.map(item => { const views = getVideoReferenceViews(item.sourceUrl); const staticFormat = getStaticTalkingHeadFormat(item.id); return ({ ...item,
    ...(views ? { viewCount: views.viewCount, formattedViews: views.formattedViews, viewsRetrievedAt: views.retrievedAt,
      ...(views.verificationMethod === "user-provided-workbook" ? { viewsSource: "user-reported" as const, viewsApproximate: views.approximate === true } : {}),
    } : {}),
    ...(staticFormat ? {
      workflowRecipe: staticFormat.workflowRecipe,
      ...(staticFormat.productFit ? { productFit: staticFormat.productFit } : {}),
      ...(staticFormat.silentDemo ? { silentDemo: true as const } : {}),
      ...(staticFormat.script || staticFormat.blueprint
        ? {
            script: {
              ...(staticFormat.script ?? {}),
              ...(staticFormat.blueprint ? { blueprint: staticFormat.blueprint } : {}),
            },
          }
        : {}),
      ...(staticFormat.cutMarkers?.length ? { cutMarkers: staticFormat.cutMarkers } : {}),
    } : {}),
    sourceSha256: sources.items.find(source => source.id === item.id)?.sourceSha256,
    format: "hook" as const, category: null, categoryLabel: null, sourcePlatform: item.sourceUrl?.startsWith("https://www.instagram.com/") ? "instagram" as const : "tiktok" as const, slides: [] }); });
  const marked = applyReferenceUploadBatches(built.map(item => ({ ...item, format: "talking_head" as const })), uploadBatches.batches as ReferenceUploadBatch[]);
  const resolved = marked.map(item => ({ ...item, format: "hook" as const })).sort((a, b) => (b.uploadBatchSequence ?? 0) - (a.uploadBatchSequence ?? 0));
  talkingHeadCatalogCache.set(cacheKey, resolved);
  return [...resolved];
}

/** Merges published `public.explore_references` talking-head rows with static Talking Head references. */
export async function getUnifiedTalkingHeadReferences(): Promise<TalkingHeadReference[]> {
  const staticItems = getTalkingHeadReferences();
  const { listUnifiedExploreReferenceRows, mergeUnifiedTalkingHeadReferences } = await import("./unified-references-db");
  const dbRows = await listUnifiedExploreReferenceRows();
  return mergeUnifiedTalkingHeadReferences(staticItems, dbRows);
}

export async function detectUserExploreProductFit(userId: string | null | undefined) {
  const { detectUserExploreProductFit: detect } = await import("./unified-references-db");
  return detect(userId);
}
