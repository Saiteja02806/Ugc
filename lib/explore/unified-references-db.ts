import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getBusinessProfileForUser } from "@/lib/business-profiles/db";
import {
  detectBusinessProductFit,
  type DetectedProductFit,
} from "./product-fit-targeting.ts";
import {
  formatViewCountCompact,
  isExploreLibraryFormat,
  isExploreProductFit,
  isExploreWorkflowRecipe,
  parseLibraryViralBlueprint,
  type ExploreLibraryFormat,
  type LibraryCutMarker,
  type LibraryScriptJson,
  type LibraryViralBlueprint,
} from "./library-excel-contract.ts";
import type { RecreateFormat, RecreateReference, ReferenceSlide } from "./recreate-types.ts";
import type { TalkingHeadReference } from "./talking-head-reference.ts";
import type { ExploreProductFit, ExploreWorkflowRecipe } from "./workflow-recipes.ts";

export type UnifiedExploreReferenceRow = {
  id: string;
  format: ExploreLibraryFormat;
  workflow_recipe: ExploreWorkflowRecipe;
  status: "pending_review" | "published" | "rejected" | "archived";
  product_fit: ExploreProductFit;
  sub_library: string | null;
  title: string;
  video_url: string | null;
  preview_video_url: string | null;
  hook_preview_video_url: string | null;
  poster_url: string;
  audio_url?: string | null;
  audio_sha256?: string | null;
  audio_duration_seconds?: number | null;
  audio_title?: string | null;
  source_sha256: string | null;
  source_url: string | null;
  source_platform: "tiktok" | "instagram" | "youtube" | "manual" | null;
  view_count: number | null;
  duration_seconds: number | null;
  aspect_ratio: "9:16" | "16:9" | "4:5" | "1:1";
  cut_markers_json: unknown;
  script_json: unknown;
  scene_prompt: string | null;
  slides_json: unknown;
  verified: boolean;
  upload_batch_sequence: number;
};

const CACHE_TTL_MS = 60_000;
let cachedRows: UnifiedExploreReferenceRow[] | null = null;
let cachedAt = 0;
let inFlightRowsPromise: Promise<UnifiedExploreReferenceRow[]> | null = null;

export function clearUnifiedExploreReferencesCache() {
  cachedRows = null;
  cachedAt = 0;
  inFlightRowsPromise = null;
}

function getSupabaseAdminClient() {
  const url =
    process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function parseBlueprintJson(raw: unknown): LibraryViralBlueprint | undefined {
  return parseLibraryViralBlueprint(raw);
}

function parseScriptJson(raw: unknown): LibraryScriptJson | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const hook = typeof rec.hook === "string" && rec.hook.trim() ? rec.hook.trim() : undefined;
  const demo = typeof rec.demo === "string" && rec.demo.trim() ? rec.demo.trim() : undefined;
  const outro = typeof rec.outro === "string" && rec.outro.trim() ? rec.outro.trim() : undefined;
  const blueprint = parseBlueprintJson(rec.blueprint);
  if (!hook && !demo && !outro && !blueprint) return undefined;
  return {
    ...(hook ? { hook } : {}),
    ...(demo ? { demo } : {}),
    ...(outro ? { outro } : {}),
    ...(blueprint ? { blueprint } : {}),
  };
}

function parseCutMarkersJson(raw: unknown): LibraryCutMarker[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const markers: LibraryCutMarker[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const startSeconds = Number(rec.startSeconds);
    const endSeconds =
      rec.endSeconds === undefined || rec.endSeconds === null
        ? undefined
        : Number(rec.endSeconds);
    if (!Number.isFinite(startSeconds) || startSeconds < 0) continue;
    if (endSeconds !== undefined && (!Number.isFinite(endSeconds) || endSeconds <= startSeconds)) {
      continue;
    }
    markers.push({
      label: typeof rec.label === "string" && rec.label.trim() ? rec.label.trim() : `cut_${markers.length + 1}`,
      startSeconds,
      ...(endSeconds !== undefined ? { endSeconds } : {}),
    });
  }
  return markers.length > 0 ? markers : undefined;
}

function parseSlidesJson(raw: unknown): ReferenceSlide[] {
  if (!Array.isArray(raw)) return [];
  const slides: ReferenceSlide[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    const url = typeof rec.url === "string" ? rec.url.trim() : "";
    const width = Number(rec.width) || 1080;
    const height = Number(rec.height) || 1350;
    if (id && url) slides.push({ id, url, width, height });
  }
  return slides;
}

function normalizeRow(raw: Record<string, unknown>): UnifiedExploreReferenceRow | null {
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const format = typeof raw.format === "string" ? raw.format.trim() : "";
  const recipe = typeof raw.workflow_recipe === "string" ? raw.workflow_recipe.trim() : "";
  const status = typeof raw.status === "string" ? raw.status.trim() : "";
  const productFit = typeof raw.product_fit === "string" ? raw.product_fit.trim() : "universal";
  const posterUrl = typeof raw.poster_url === "string" ? raw.poster_url.trim() : "";
  const title = typeof raw.title === "string" ? raw.title.trim() : "";

  if (
    !id ||
    !posterUrl ||
    !title ||
    !isExploreLibraryFormat(format) ||
    !isExploreWorkflowRecipe(recipe) ||
    !isExploreProductFit(productFit) ||
    (status !== "published" && status !== "archived" && status !== "pending_review" && status !== "rejected")
  ) {
    return null;
  }

  const aspectRaw = typeof raw.aspect_ratio === "string" ? raw.aspect_ratio : "9:16";
  const aspect_ratio: UnifiedExploreReferenceRow["aspect_ratio"] =
    aspectRaw === "16:9" || aspectRaw === "4:5" || aspectRaw === "1:1" ? aspectRaw : "9:16";

  const platformRaw = typeof raw.source_platform === "string" ? raw.source_platform : null;
  const source_platform: UnifiedExploreReferenceRow["source_platform"] =
    platformRaw === "tiktok" ||
    platformRaw === "instagram" ||
    platformRaw === "youtube" ||
    platformRaw === "manual"
      ? platformRaw
      : null;

  const viewNum = raw.view_count === null || raw.view_count === undefined ? null : Number(raw.view_count);
  const durNum =
    raw.duration_seconds === null || raw.duration_seconds === undefined
      ? null
      : Number(raw.duration_seconds);
  const audioDurNum =
    raw.audio_duration_seconds === null || raw.audio_duration_seconds === undefined
      ? null
      : Number(raw.audio_duration_seconds);
  const seqNum = Number(raw.upload_batch_sequence);

  return {
    id,
    format,
    workflow_recipe: recipe,
    status,
    product_fit: productFit,
    sub_library: typeof raw.sub_library === "string" && raw.sub_library.trim() ? raw.sub_library.trim() : null,
    title,
    video_url: typeof raw.video_url === "string" && raw.video_url.trim() ? raw.video_url.trim() : null,
    preview_video_url:
      typeof raw.preview_video_url === "string" && raw.preview_video_url.trim()
        ? raw.preview_video_url.trim()
        : null,
    hook_preview_video_url:
      typeof raw.hook_preview_video_url === "string" && raw.hook_preview_video_url.trim()
        ? raw.hook_preview_video_url.trim()
        : null,
    poster_url: posterUrl,
    audio_url: typeof raw.audio_url === "string" && raw.audio_url.trim() ? raw.audio_url.trim() : null,
    audio_sha256:
      typeof raw.audio_sha256 === "string" && raw.audio_sha256.trim()
        ? raw.audio_sha256.trim().toLowerCase()
        : null,
    audio_duration_seconds:
      audioDurNum !== null && Number.isFinite(audioDurNum) && audioDurNum > 0
        ? audioDurNum
        : null,
    audio_title:
      typeof raw.audio_title === "string" && raw.audio_title.trim() ? raw.audio_title.trim() : null,
    source_sha256:
      typeof raw.source_sha256 === "string" && raw.source_sha256.trim()
        ? raw.source_sha256.trim().toLowerCase()
        : null,
    source_url: typeof raw.source_url === "string" && raw.source_url.trim() ? raw.source_url.trim() : null,
    source_platform,
    view_count: viewNum !== null && Number.isFinite(viewNum) ? Math.round(viewNum) : null,
    duration_seconds: durNum !== null && Number.isFinite(durNum) && durNum > 0 ? durNum : null,
    aspect_ratio,
    cut_markers_json: raw.cut_markers_json ?? null,
    script_json: raw.script_json ?? null,
    scene_prompt:
      typeof raw.scene_prompt === "string" && raw.scene_prompt.trim() ? raw.scene_prompt.trim() : null,
    slides_json: raw.slides_json ?? null,
    verified: raw.verified === true,
    upload_batch_sequence: Number.isFinite(seqNum) ? Math.trunc(seqNum) : 0,
  };
}

/**
 * Fetches `published` and `archived` rows from `public.explore_references`.
 * Gracefully returns `[]` when Supabase is not configured or the migration is not applied yet.
 */
export async function listUnifiedExploreReferenceRows(options?: {
  bypassCache?: boolean;
}): Promise<UnifiedExploreReferenceRow[]> {
  if (!options?.bypassCache && cachedRows !== null && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedRows;
  }
  if (!options?.bypassCache && inFlightRowsPromise) {
    return inFlightRowsPromise;
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) return [];

  let loadPromise: Promise<UnifiedExploreReferenceRow[]> | null = null;
  loadPromise = (async () => {
    try {
      const { data, error } = await supabase
        .from("explore_references")
        .select(
          "id,format,workflow_recipe,status,product_fit,sub_library,title,video_url,preview_video_url,hook_preview_video_url,poster_url,audio_url,audio_sha256,audio_duration_seconds,audio_title,source_sha256,source_url,source_platform,view_count,duration_seconds,aspect_ratio,cut_markers_json,script_json,scene_prompt,slides_json,verified,upload_batch_sequence",
        )
        .in("status", ["published", "archived"])
        .order("upload_batch_sequence", { ascending: false })
        .limit(1000);

      if (error || !Array.isArray(data)) {
        if (error) {
          console.error("[unified-references-db] Failed to load explore_references:", error.message);
        }
        return cachedRows ?? [];
      }

      const rows = data
        .map((entry) => normalizeRow(entry as Record<string, unknown>))
        .filter((entry): entry is UnifiedExploreReferenceRow => entry !== null);

      cachedRows = rows;
      cachedAt = Date.now();
      return rows;
    } catch (err) {
      console.error(
        "[unified-references-db] Unexpected exception loading explore_references:",
        err instanceof Error ? err.message : String(err),
      );
      return cachedRows ?? [];
    } finally {
      if (inFlightRowsPromise === loadPromise) {
        inFlightRowsPromise = null;
      }
    }
  })();

  if (!options?.bypassCache) {
    inFlightRowsPromise = loadPromise;
  }
  return loadPromise;
}

export async function getUnifiedExploreReferenceById(
  referenceId: string,
): Promise<UnifiedExploreReferenceRow | null> {
  if (!referenceId || typeof referenceId !== "string") return null;
  const rows = await listUnifiedExploreReferenceRows();
  return rows.find((row) => row.id === referenceId) ?? null;
}

function defaultRecipeForStaticRecreate(item: RecreateReference): ExploreWorkflowRecipe {
  if (item.workflowRecipe) return item.workflowRecipe;
  if (item.format === "wall_text") return "wall_text";
  if (item.format === "slideshow") return "slideshow";
  return item.defaultSoundOn ? "hook_vocal" : "hook_action";
}

function formatCategoryLabel(slug: string | null): string | null {
  if (!slug) return null;
  return slug
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function toRecreateReference(
  row: UnifiedExploreReferenceRow,
  batchSequenceOffset: number,
  latestDbBatch: number,
): RecreateReference | null {
  if (row.format === "talking_head") return null;
  const format: RecreateFormat = row.format;
  const sourcePlatform =
    row.source_platform === "instagram" || row.source_platform === "tiktok"
      ? row.source_platform
      : undefined;
  const formattedViews =
    row.view_count !== null ? formatViewCountCompact(row.view_count) : undefined;
  const script = parseScriptJson(row.script_json);
  const cutMarkers = parseCutMarkersJson(row.cut_markers_json);
  const slides =
    format === "slideshow"
      ? parseSlidesJson(row.slides_json)
      : row.aspect_ratio === "16:9"
        ? [{ id: "shape", url: row.poster_url, width: 1280, height: 720 }]
        : [];
  const effectiveBatch = batchSequenceOffset + Math.max(1, row.upload_batch_sequence);

  return {
    id: row.id,
    format,
    title: row.title,
    category: row.sub_library,
    categoryLabel: formatCategoryLabel(row.sub_library),
    posterUrl: row.poster_url,
    ...(row.video_url ? { videoUrl: row.video_url } : {}),
    ...(row.preview_video_url ? { previewVideoUrl: row.preview_video_url } : {}),
    ...(row.hook_preview_video_url && format === "hook"
      ? { hookPreviewVideoUrl: row.hook_preview_video_url }
      : {}),
    ...(row.source_sha256 ? { sourceSha256: row.source_sha256 } : {}),
    ...(row.source_url ? { sourceUrl: row.source_url } : {}),
    ...(sourcePlatform ? { sourcePlatform } : {}),
    ...(row.view_count !== null ? { viewCount: row.view_count, formattedViews } : {}),
    ...(row.duration_seconds !== null ? { durationSeconds: row.duration_seconds } : {}),
    ...(row.scene_prompt ? { generationPrompt: row.scene_prompt } : {}),
    ...(row.workflow_recipe === "hook_vocal" ? { defaultSoundOn: true } : {}),
    ...(row.audio_url && row.audio_duration_seconds && row.workflow_recipe !== "hook_vocal"
      ? {
          pairedAudio: {
            title: row.audio_title ?? `${row.title} · Original audio`,
            url: row.audio_url,
            durationSeconds: row.audio_duration_seconds,
          },
        }
      : {}),
    productFit: row.product_fit,
    workflowRecipe: row.workflow_recipe,
    ...(script ? { script } : {}),
    ...(cutMarkers ? { cutMarkers } : {}),
    fromUnifiedLibrary: true,
    uploadBatchSequence: effectiveBatch,
    ...(latestDbBatch > 0 && row.upload_batch_sequence === latestDbBatch
      ? { isNew: true as const }
      : {}),
    slides,
  };
}

/**
 * Merges `public.explore_references` (`hook | wall_text | slideshow`) with existing static
 * Recreate references backwards-compatibly:
 * - Static items default to `productFit: "universal"`.
 * - DB `archived` rows matching a static `id` hide that static card from active browsing.
 * - DB `published` rows matching a static `id` or `sourceSha256` enrich/override its tags.
 * - New DB `published` rows prepend cleanly with `isNew: true` for the latest DB batch.
 */
export function mergeUnifiedRecreateReferences(
  staticItems: readonly RecreateReference[],
  dbRows: readonly UnifiedExploreReferenceRow[],
): RecreateReference[] {
  const relevantDb = dbRows.filter((row) => row.format !== "talking_head");
  if (relevantDb.length === 0) {
    return staticItems.map((item) => ({
      ...item,
      productFit: item.productFit ?? "universal",
      workflowRecipe: defaultRecipeForStaticRecreate(item),
    }));
  }

  const archivedIds = new Set(
    relevantDb.filter((row) => row.status === "archived").map((row) => row.id),
  );
  const publishedDb = relevantDb.filter((row) => row.status === "published");
  const dbById = new Map(publishedDb.map((row) => [row.id, row]));
  const dbBySha = new Map<string, UnifiedExploreReferenceRow>();
  for (const row of publishedDb) {
    if (row.source_sha256 && !dbBySha.has(row.source_sha256)) {
      dbBySha.set(row.source_sha256, row);
    }
  }

  const maxStaticBatch = staticItems.reduce(
    (max, item) => Math.max(max, item.uploadBatchSequence ?? 0),
    0,
  );
  const latestDbBatchByFormat = new Map<string, number>();
  for (const row of publishedDb) {
    const current = latestDbBatchByFormat.get(row.format) ?? 0;
    if (row.upload_batch_sequence > current) {
      latestDbBatchByFormat.set(row.format, row.upload_batch_sequence);
    }
  }

  const consumedDbIds = new Set<string>();
  const mergedStatic: RecreateReference[] = [];

  for (const item of staticItems) {
    if (archivedIds.has(item.id)) continue;
    const override =
      dbById.get(item.id) ??
      (item.sourceSha256 ? dbBySha.get(item.sourceSha256.toLowerCase()) : undefined);

    if (override) {
      consumedDbIds.add(override.id);
      const script = parseScriptJson(override.script_json);
      const cutMarkers = parseCutMarkersJson(override.cut_markers_json);
      mergedStatic.push({
        ...item,
        title: override.title || item.title,
        productFit: override.product_fit,
        workflowRecipe: override.workflow_recipe,
        ...(override.workflow_recipe === "hook_vocal" ? { defaultSoundOn: true } : {}),
        ...(override.sub_library
          ? {
              category: override.sub_library,
              categoryLabel: formatCategoryLabel(override.sub_library),
            }
          : {}),
        ...(override.view_count !== null
          ? {
              viewCount: override.view_count,
              formattedViews: formatViewCountCompact(override.view_count),
            }
          : {}),
        ...(override.scene_prompt ? { generationPrompt: override.scene_prompt } : {}),
        ...(override.audio_url && override.audio_duration_seconds && override.workflow_recipe !== "hook_vocal"
          ? {
              pairedAudio: {
                title: override.audio_title ?? `${override.title || item.title} · Original audio`,
                url: override.audio_url,
                durationSeconds: override.audio_duration_seconds,
              },
            }
          : {}),
        ...(script ? { script } : {}),
        ...(cutMarkers ? { cutMarkers } : {}),
      });
    } else {
      const { isNew: _staleStaticNew, ...staticWithoutNew } = item;
      void _staleStaticNew;
      const keepStaticNew = (latestDbBatchByFormat.get(item.format) ?? 0) === 0;
      mergedStatic.push({
        ...(keepStaticNew ? item : staticWithoutNew),
        productFit: item.productFit ?? "universal",
        workflowRecipe: defaultRecipeForStaticRecreate(item),
      });
    }
  }

  const additions: RecreateReference[] = [];
  for (const row of publishedDb) {
    if (consumedDbIds.has(row.id)) continue;
    const formatLatestBatch = latestDbBatchByFormat.get(row.format) ?? 0;
    const converted = toRecreateReference(row, maxStaticBatch, formatLatestBatch);
    if (converted) additions.push(converted);
  }

  return [...additions, ...mergedStatic];
}

function toTalkingHeadReference(
  row: UnifiedExploreReferenceRow,
  batchSequenceOffset: number,
  latestDbBatch: number,
): TalkingHeadReference {
  const sourcePlatform =
    row.source_platform === "instagram" || row.source_platform === "tiktok"
      ? row.source_platform
      : undefined;
  const formattedViews =
    row.view_count !== null ? formatViewCountCompact(row.view_count) : undefined;
  const script = parseScriptJson(row.script_json);
  const cutMarkers = parseCutMarkersJson(row.cut_markers_json);
  const effectiveBatch = batchSequenceOffset + Math.max(1, row.upload_batch_sequence);

  return {
    id: row.id,
    format: "hook",
    title: row.title,
    category: row.sub_library,
    categoryLabel: formatCategoryLabel(row.sub_library),
    posterUrl: row.poster_url,
    ...(row.video_url ? { videoUrl: row.video_url } : {}),
    ...(row.preview_video_url ? { previewVideoUrl: row.preview_video_url } : {}),
    ...(row.source_sha256 ? { sourceSha256: row.source_sha256 } : {}),
    ...(row.source_url ? { sourceUrl: row.source_url } : {}),
    ...(sourcePlatform ? { sourcePlatform } : {}),
    ...(row.view_count !== null ? { viewCount: row.view_count, formattedViews } : {}),
    durationSeconds: row.duration_seconds ?? 15,
    generationPrompt:
      row.scene_prompt ??
      "Natural handheld smartphone talking-head delivery matching the reference framing, pacing, and energy.",
    ...(row.audio_url && row.audio_duration_seconds
      ? {
          pairedAudio: {
            title: row.audio_title ?? `${row.title} · Original audio`,
            url: row.audio_url,
            durationSeconds: row.audio_duration_seconds,
          },
        }
      : {}),
    productFit: row.product_fit,
    workflowRecipe: row.workflow_recipe,
    ...(script ? { script } : {}),
    ...(cutMarkers ? { cutMarkers } : {}),
    fromUnifiedLibrary: true,
    uploadBatchSequence: effectiveBatch,
    ...(latestDbBatch > 0 && row.upload_batch_sequence === latestDbBatch
      ? { isNew: true as const }
      : {}),
    slides:
      row.aspect_ratio === "16:9"
        ? [{ id: "shape", url: row.poster_url, width: 1280, height: 720 }]
        : [],
  };
}

/**
 * Merges `public.explore_references` (`format === 'talking_head'`) with existing static
 * Talking Head references while preserving every legacy card as `universal` / `talking_head_full`.
 */
export function mergeUnifiedTalkingHeadReferences(
  staticItems: readonly TalkingHeadReference[],
  dbRows: readonly UnifiedExploreReferenceRow[],
): TalkingHeadReference[] {
  const relevantDb = dbRows.filter((row) => row.format === "talking_head");
  if (relevantDb.length === 0) {
    return staticItems.map((item) => ({
      ...item,
      productFit: item.productFit ?? "universal",
      workflowRecipe: item.workflowRecipe ?? "talking_head_full",
    }));
  }

  const archivedIds = new Set(
    relevantDb.filter((row) => row.status === "archived").map((row) => row.id),
  );
  const publishedDb = relevantDb.filter((row) => row.status === "published");
  const dbById = new Map(publishedDb.map((row) => [row.id, row]));
  const dbBySha = new Map<string, UnifiedExploreReferenceRow>();
  for (const row of publishedDb) {
    if (row.source_sha256 && !dbBySha.has(row.source_sha256)) {
      dbBySha.set(row.source_sha256, row);
    }
  }

  const maxStaticBatch = staticItems.reduce(
    (max, item) => Math.max(max, item.uploadBatchSequence ?? 0),
    0,
  );
  let latestCutoutDbBatch = 0;
  let latestTalkingHeadDbBatch = 0;
  for (const row of publishedDb) {
    if (row.workflow_recipe === "cutout_avatar") {
      latestCutoutDbBatch = Math.max(latestCutoutDbBatch, row.upload_batch_sequence);
    } else {
      latestTalkingHeadDbBatch = Math.max(latestTalkingHeadDbBatch, row.upload_batch_sequence);
    }
  }

  const consumedDbIds = new Set<string>();
  const mergedStatic: TalkingHeadReference[] = [];

  for (const item of staticItems) {
    if (archivedIds.has(item.id)) continue;
    const override =
      dbById.get(item.id) ??
      (item.sourceSha256 ? dbBySha.get(item.sourceSha256.toLowerCase()) : undefined);

    if (override) {
      consumedDbIds.add(override.id);
      const script = parseScriptJson(override.script_json);
      const cutMarkers = parseCutMarkersJson(override.cut_markers_json);
      mergedStatic.push({
        ...item,
        title: override.title || item.title,
        productFit: override.product_fit,
        workflowRecipe: override.workflow_recipe,
        ...(override.sub_library
          ? {
              category: override.sub_library,
              categoryLabel: formatCategoryLabel(override.sub_library),
            }
          : {}),
        ...(override.view_count !== null
          ? {
              viewCount: override.view_count,
              formattedViews: formatViewCountCompact(override.view_count),
            }
          : {}),
        ...(override.scene_prompt ? { generationPrompt: override.scene_prompt } : {}),
        ...(override.audio_url && override.audio_duration_seconds
          ? {
              pairedAudio: {
                title: override.audio_title ?? `${override.title || item.title} · Original audio`,
                url: override.audio_url,
                durationSeconds: override.audio_duration_seconds,
              },
            }
          : {}),
        ...(script ? { script } : {}),
        ...(cutMarkers ? { cutMarkers } : {}),
      });
    } else {
      const { isNew: _staleStaticNew, ...staticWithoutNew } = item;
      void _staleStaticNew;
      const isCutoutItem = (item.workflowRecipe ?? "talking_head_full") === "cutout_avatar";
      const keepStaticNew = (isCutoutItem ? latestCutoutDbBatch : latestTalkingHeadDbBatch) === 0;
      mergedStatic.push({
        ...(keepStaticNew ? item : staticWithoutNew),
        productFit: item.productFit ?? "universal",
        workflowRecipe: item.workflowRecipe ?? "talking_head_full",
      });
    }
  }

  const additions = publishedDb
    .filter((row) => !consumedDbIds.has(row.id))
    .map((row) =>
      toTalkingHeadReference(
        row,
        maxStaticBatch,
        row.workflow_recipe === "cutout_avatar"
          ? latestCutoutDbBatch
          : latestTalkingHeadDbBatch,
      ),
    );

  return [...additions, ...mergedStatic].sort(
    (a, b) => (b.uploadBatchSequence ?? 0) - (a.uploadBatchSequence ?? 0),
  );
}

/**
 * Reads the signed-in user's business profile to detect Mobile App vs Web SaaS targeting.
 * Returns `null` on missing profile or read error (never blocks Explore loading).
 */
export async function detectUserExploreProductFit(
  userId: string | null | undefined,
): Promise<DetectedProductFit | null> {
  if (!userId) return null;
  try {
    const profile = await getBusinessProfileForUser(userId);
    if (!profile) return null;
    return detectBusinessProductFit({
      intakeType: profile.intakeType,
      primaryGoal: profile.primaryGoal,
      primaryGoals: profile.primaryGoals,
      sourceUrl: profile.sourceUrl,
      context: profile.context,
    });
  } catch {
    return null;
  }
}
