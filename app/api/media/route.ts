import { getGeneratedVideoHistoryMetadata } from "@/lib/ai-studio/generated-video-history-metadata";
import { canAccessCreatorAccounts } from "@/lib/explore/creator-account-access";
import { getGeneratedImageHistoryMetadata } from "@/lib/ai-studio/generated-image-history-metadata";
import { FirebaseAuthRequestError, requireFirebaseUser } from "@/lib/firebase/server-auth";
import { getBackgroundJobsByIds } from "@/lib/jobs/background-jobs";
import {
  listMediaAssets,
  serializeMediaAsset,
} from "@/lib/media/media-storage";
import { isMediaAssetVisibleInMediaList } from "@/lib/media/media-library-visibility";
import {
  isMediaCollection,
  isMediaSourceType,
  type MediaSourceType,
} from "@/lib/media/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireFirebaseUser(request);
    const searchParams = new URL(request.url).searchParams;
    const rawCollection = searchParams.get("collection");
    const collection = isMediaCollection(rawCollection) ? rawCollection : null;
    const rawSourceTypes = searchParams.get("sourceTypes");
    const sourceTypes = parseSourceTypes(rawSourceTypes);
    const purpose = searchParams.get("purpose");
    const workflow = searchParams.get("workflow");

    if (rawCollection && !collection) {
      return Response.json(
        { ok: false, error: "Unknown media collection." },
        { status: 400 },
      );
    }

    if (rawSourceTypes && sourceTypes === null) {
      return Response.json(
        { ok: false, error: "Unknown media source type." },
        { status: 400 },
      );
    }

    const rows = await listMediaAssets({
      collection,
      sourceTypes,
      projectId: searchParams.get("projectId") || undefined,
      userId: user.uid,
    });

    const visibleAssets = rows
      .filter(row => !row.storage_key?.startsWith("explore/creator-slideshows/") || canAccessCreatorAccounts(user))
      .filter((row) =>
        isMediaAssetVisibleInMediaList({
          metadata: row.metadata,
          sourceType: row.source_type,
          status: row.status,
        }, purpose),
      )
      .map(serializeMediaAsset);
    const generatedJobIds = visibleAssets
      .filter((asset) => asset.sourceType === "generated_video" || asset.sourceType === "generated_image")
      .map((asset) => asset.sourceRecordId ?? "");
    const generatedJobs = await getBackgroundJobsByIds(generatedJobIds);
    const generatedJobMetadata = new Map(
      generatedJobs
        .filter(
          (job) =>
            (job.jobType === "generate_hook_video" || job.jobType === "generate_image") && job.userId === user.uid,
        )
        .map((job) => [
          job.id,
          job.jobType === "generate_hook_video" ? getGeneratedVideoHistoryMetadata(job.input, job.output) : getGeneratedImageHistoryMetadata(job.input),
        ]),
    );

    const mappedAssets = visibleAssets.map((asset) => {
      const metadata = generatedJobMetadata.get(asset.sourceRecordId ?? "");

      return metadata
        ? { ...asset, metadata: { ...asset.metadata, ...metadata } }
        : asset;
    });

    const filteredAssets = workflow
      ? mappedAssets.filter((asset) => asset.metadata?.workflow === workflow)
      : mappedAssets;

    return Response.json(
      {
        ok: true,
        assets: filteredAssets,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return mediaErrorResponse(error, "Could not load your media.");
  }
}

function parseSourceTypes(value: string | null): MediaSourceType[] | null {
  if (!value) {
    return null;
  }

  const sourceTypes = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  if (sourceTypes.length === 0) {
    return null;
  }

  if (!sourceTypes.every(isMediaSourceType)) {
    return null;
  }

  return Array.from(new Set(sourceTypes));
}

function mediaErrorResponse(error: unknown, fallback: string) {
  const status = error instanceof FirebaseAuthRequestError ? error.status : 500;

  if (status >= 500) {
    console.error(fallback, error);
  }

  return Response.json(
    {
      ok: false,
      error:
        error instanceof FirebaseAuthRequestError ? error.message : fallback,
    },
    { status },
  );
}
