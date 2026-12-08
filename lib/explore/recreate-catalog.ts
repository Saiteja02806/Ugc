import "server-only";

import importedCatalog from "./imported-catalog.json" with { type: "json" };
import slideshowSources from "./slideshow-reference-sources.json" with { type: "json" };
import slideshowAdditions from "./slideshow-reference-additions.json" with { type: "json" };
import octoberSlideshows from "./slideshow-reference-oct23.json" with { type: "json" };
import uploadBatches from "./reference-upload-batches.json" with { type: "json" };
import { applyReferenceUploadBatches, type ReferenceUploadBatch } from "./reference-upload-batches.ts";
import {
  getExploreHookVideos,
} from "./hook-video-library";
import {
  getExploreWallTextVideos,
} from "./wall-text-video-library";
import type { RecreateReference, ReferenceSlide } from "./recreate-types";
import { getReferenceVideoPrompt } from "./reference-video-prompts";
import { getHookReferenceViews } from "./hook-reference-views";
import { getWallTextAutoMetadata } from "./wall-text-auto-scene";
import { getSlideshowReferenceViews } from "./slideshow-reference-views";
import { buildPublicStorageUrl } from "@/lib/storage/storage";
import { getHookReferenceReleaseItems, isHookReferenceReleaseActive } from "@/worker/src/lib/explore-hook-reference-release";

const IMPORTED_CATALOG_STORAGE_PREFIX = "explore/recreate/v1";

type ImportedCatalogItem = {
  id: string;
  format: "slideshow" | "wall_text" | "hook";
  title: string;
  category: string | null;
  categoryLabel: string | null;
  posterFile: string;
  videoFile?: string;
  durationSeconds?: number;
  slides: Array<{
    id: string;
    file: string;
    height: number;
    width: number;
  }>;
};

const importedItems = importedCatalog.mediaStatus === "published"
  ? [...importedCatalog.items, ...(slideshowAdditions.mediaStatus === "published" ? slideshowAdditions.items : []), ...(octoberSlideshows.mediaStatus === "published" ? octoberSlideshows.items : [])] as ImportedCatalogItem[]
  : [];

const recreateCatalogCache = new Map<string, RecreateReference[]>();
const archivedHookCatalogCache = new Map<string, RecreateReference[]>();

function getCatalogCacheKey(suffix: string) {
  return [
    suffix,
    isHookReferenceReleaseActive() ? "1" : "0",
    process.env.GCP_STORAGE_BUCKET ?? "",
    process.env.GOOGLE_CLOUD_STORAGE_BUCKET ?? "",
    process.env.GCP_STORAGE_PUBLIC_BASE_URL ?? "",
    process.env.GCS_PUBLIC_BASE_URL ?? "",
  ].join("|");
}

export function getRecreateReferences(includeArchivedHooks = false): RecreateReference[] {
  const cacheKey = getCatalogCacheKey(`recreate:${includeArchivedHooks ? "1" : "0"}`);
  const cached = recreateCatalogCache.get(cacheKey);
  if (cached) return [...cached];
  const hooks = getExploreHookVideos(includeArchivedHooks).map((item): RecreateReference => {
    const views = getHookReferenceViews(item.id, item.sourceUrl ?? item.instagramUrl);
    return {
      category: null,
      categoryLabel: null,
      format: "hook",
      id: item.id,
      posterUrl: item.posterUrl,
      slides: [],
      title: "Hook",
      videoUrl: item.videoUrl,
      ...(views ? { viewCount: views.viewCount, formattedViews: views.formattedViews, viewsRetrievedAt: views.retrievedAt,
        ...(views.verificationMethod === "user-provided-workbook" ? { viewsSource: "user-reported" as const, viewsApproximate: views.approximate === true } : {}),
      } : {}),
      ...(item.instagramUrl ? { instagramUrl: item.instagramUrl } : {}),
      ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}),
      ...(item.sourcePlatform ? { sourcePlatform: item.sourcePlatform } : {}),
      ...(item.previewVideoUrl ? { previewVideoUrl: item.previewVideoUrl } : {}),
      ...(item.durationSeconds === undefined ? {} : { durationSeconds: item.durationSeconds }),
      ...(item.pairedAudio ? { pairedAudio: item.pairedAudio } : {}),
      ...(item.defaultSoundOn ? { defaultSoundOn: true } : {}),
    };
  });
  const existingWallText = getExploreWallTextVideos().map((item, index): RecreateReference => ({
    category: item.category ?? (item.pairedAudio ? null : "productivity"),
    categoryLabel: item.categoryLabel ?? (item.pairedAudio ? null : "Productivity"),
    format: "wall_text",
    id: item.id,
    posterUrl: item.posterUrl,
    slides: [],
    title: item.title ?? `${item.pairedAudio ? "Text on screen" : "Productivity"} ${String(index + 1).padStart(2, "0")}`,
    videoUrl: item.videoUrl,
    ...(item.previewVideoUrl ? { previewVideoUrl: item.previewVideoUrl } : {}),
    ...(item.instagramUrl ? { instagramUrl: item.instagramUrl } : {}),
    ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}),
    ...(item.sourcePlatform ? { sourcePlatform: item.sourcePlatform } : {}),
    ...(item.durationSeconds === undefined ? {} : { durationSeconds: item.durationSeconds }),
    ...(item.pairedAudio ? { pairedAudio: item.pairedAudio } : {}),
  }));

  // Published imported Hooks already enter through the dedicated Hook library.
  const references = [...hooks, ...existingWallText, ...importedItems.filter((item) => item.format !== "hook").map((item) => toImportedReference(item))].map(item => {
    const generationPrompt = getReferenceVideoPrompt(item.id, item.videoUrl);
    const wallMeta = item.format === "wall_text" ? getWallTextAutoMetadata(item.id) : undefined;
    const effectivePrompt = item.format === "wall_text" ? (wallMeta?.defaultPrompt ?? generationPrompt) : generationPrompt;
    return {
      ...item,
      ...(wallMeta && item.durationSeconds === undefined ? { durationSeconds: wallMeta.durationSeconds } : {}),
      ...(wallMeta && !item.sourceSha256 ? { sourceSha256: wallMeta.sourceSha256 } : {}),
      ...(effectivePrompt ? { generationPrompt: effectivePrompt } : {}),
    };
  });
  const resolved = applyReferenceUploadBatches(references, uploadBatches.batches as ReferenceUploadBatch[]);
  recreateCatalogCache.set(cacheKey, resolved);
  return [...resolved];
}

export function isKnownRecreateReferenceId(value: unknown) {
  return typeof value === "string" && Boolean(getRecreateReference(value));
}

/** Retired gallery cards remain addressable by saved jobs, text and edit drafts. */
export function getRecreateReference(id: unknown) {
  if (typeof id !== "string") return undefined;
  return getRecreateReferences().find(item => item.id === id) ?? getArchivedHookReferences().find(item => item.id === id);
}

/** Merges published `public.explore_references` rows with the static Recreate catalog. */
export async function getUnifiedRecreateReferences(includeArchivedHooks = false): Promise<RecreateReference[]> {
  const staticItems = getRecreateReferences(includeArchivedHooks);
  const { listUnifiedExploreReferenceRows, mergeUnifiedRecreateReferences } = await import("./unified-references-db");
  const dbRows = await listUnifiedExploreReferenceRows();
  return mergeUnifiedRecreateReferences(staticItems, dbRows);
}

export async function detectUserExploreProductFit(userId: string | null | undefined) {
  const { detectUserExploreProductFit: detect } = await import("./unified-references-db");
  return detect(userId);
}

export async function getUnifiedRecreateReference(id: unknown): Promise<RecreateReference | undefined> {
  if (typeof id !== "string") return undefined;
  const staticHit = getRecreateReference(id);
  if (staticHit) return staticHit;
  const { getUnifiedExploreReferenceById, mergeUnifiedRecreateReferences } = await import("./unified-references-db");
  const dbRow = await getUnifiedExploreReferenceById(id);
  if (!dbRow || dbRow.status !== "published" || dbRow.format === "talking_head") return undefined;
  return mergeUnifiedRecreateReferences([], [dbRow])[0];
}

export function getArchivedHookReferences(): RecreateReference[] {
  // A gallery rollback must retain references used by already-saved creations.
  if (!getHookReferenceReleaseItems().length) return [];
  const cacheKey = getCatalogCacheKey("archived-hooks");
  const cached = archivedHookCatalogCache.get(cacheKey);
  if (cached) return [...cached];
  const active = new Set(getRecreateReferences().map(item => item.id));
  const resolved = getRecreateReferences(true).filter(item => item.format === "hook" && !active.has(item.id)).map(item => ({ ...item, archived: true as const }));
  archivedHookCatalogCache.set(cacheKey, resolved);
  return [...resolved];
}

/** Real source media for local visual review; never used by the authenticated API. */
export function getLocalRecreateReferences(): RecreateReference[] {
  if (process.env.NODE_ENV !== "development") return [];
  const existing = getRecreateReferences();
  const existingIds = new Set(existing.map((item) => item.id));
  const staged = ([...importedCatalog.items, ...slideshowAdditions.items, ...octoberSlideshows.items] as ImportedCatalogItem[])
    .filter((item) => !existingIds.has(item.id) && !(item.format === "hook" && isHookReferenceReleaseActive()))
    .map((item) => {
      const reference = toImportedReference(item, (file) => `/api/explore/local-media/${file}`);
      return item.format === "hook" ? { ...reference, title: "Hook" } : reference;
    });
  return applyReferenceUploadBatches([...existing, ...staged], uploadBatches.batches as ReferenceUploadBatch[], true);
}

function toImportedReference(item: ImportedCatalogItem, assetUrl = getImportedAssetUrl): RecreateReference {
  const source = item.format === "slideshow" ? slideshowSources.items.find(source => source.referenceId === item.id) : undefined;
  const views = item.format === "slideshow" ? getSlideshowReferenceViews(item.id) : undefined;
  const slides: ReferenceSlide[] = item.slides.map((slide) => ({
    height: slide.height,
    id: slide.id,
    url: assetUrl(slide.file),
    width: slide.width,
  }));

  return {
    category: item.category,
    categoryLabel: item.categoryLabel,
    durationSeconds: item.durationSeconds,
    format: item.format,
    id: item.id,
    posterUrl: assetUrl(item.posterFile),
    slides,
    ...(views ? { viewCount: views.viewCount, formattedViews: views.formattedViews } : {}),
    ...(source ? { sourceUrl: source.sourceUrl, sourcePlatform: "tiktok" as const, sourceKind: source.sourceKind === "profile" ? "profile" as const : "post" as const } : {}),
    // Catalogue sequence numbers identify imports, not the user's topic.
    title: item.format === "slideshow" ? item.categoryLabel?.trim() || item.title : item.title,
    videoUrl: item.videoFile ? assetUrl(item.videoFile) : undefined,
  };
}

function getImportedAssetUrl(fileName: string) {
  return buildPublicStorageUrl(`${IMPORTED_CATALOG_STORAGE_PREFIX}/${fileName}`);
}
