import { FirebaseAuthRequestError, requireFirebaseUser } from "@/lib/firebase/server-auth";
import { canAccessCreatorAccounts } from "@/lib/explore/creator-account-access";
import { getBackgroundJobForUser } from "@/lib/jobs/background-jobs";
import { remixSourceFromJob } from "@/lib/explore/remix-source";
import { getGeneratedImageHistoryMetadata } from "@/lib/ai-studio/generated-image-history-metadata";
import { getGeneratedVideoHistoryMetadata } from "@/lib/ai-studio/generated-video-history-metadata";
import {
  getMediaAssetForOwner,
  serializeMediaAsset,
  softDeleteMediaAsset,
  updateMediaAssetForOwner,
} from "@/lib/media/media-storage";

export const runtime = "nodejs";

type UpdateAssetBody = {
  draft?: unknown;
  title?: unknown;
  libraryArchived?: unknown;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readTrimmedString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 256
    ? value.trim()
    : null;
}

function deriveExploreSoundFlag(metadata: Record<string, unknown> | null): boolean | undefined {
  if (!metadata) return undefined;
  const exploreGeneration = asRecord(metadata.exploreGeneration);
  if (exploreGeneration?.sound === "on") return true;
  if (exploreGeneration?.sound === "off") return false;
  if (typeof metadata.generateAudio === "boolean") return metadata.generateAudio;
  if (typeof metadata.soundOn === "boolean") return metadata.soundOn;
  return undefined;
}

function deriveExploreReferenceIdFromMetadata(metadata: Record<string, unknown> | null): string | null {
  if (!metadata) return null;
  const direct = readTrimmedString(metadata.exploreReferenceId);
  if (direct) return direct;
  const render = asRecord(metadata.render);
  const soundtrack = asRecord(render?.referenceSoundtrack);
  return readTrimmedString(soundtrack?.referenceId);
}

function deriveExploreHookMetadataFromJob(jobInput: unknown): {
  exploreReferenceId?: string;
  generateAudio?: boolean;
  soundOn?: boolean;
} {
  const input = asRecord(jobInput);
  if (!input) return {};
  const isExploreHookOrWall =
    (input.exploreFormat === "hook" ||
      input.exploreFormat === "wall_text" ||
      input.referenceType === "hook" ||
      input.referenceType === "wall_text") &&
    input.workflow !== "talking_head" &&
    !input.talkingHeadAvatar;
  const referenceId = isExploreHookOrWall ? readTrimmedString(input.referenceId) : null;
  const generateAudio = typeof input.generateAudio === "boolean" ? input.generateAudio : undefined;
  return {
    ...(referenceId ? { exploreReferenceId: referenceId } : {}),
    ...(generateAudio !== undefined ? { generateAudio, soundOn: generateAudio } : {}),
  };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  return handleRequest(request, context, "get");
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  return handleRequest(request, context, "patch");
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  return handleRequest(request, context, "delete");
}

async function handleRequest(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
  action: "delete" | "get" | "patch",
) {
  try {
    const user = await requireFirebaseUser(request);
    const { assetId } = await context.params;
    const asset = await getMediaAssetForOwner({ assetId, userId: user.uid });

    if (!asset || asset.storage_key?.startsWith("explore/creator-slideshows/") && !canAccessCreatorAccounts(user)) {
      return Response.json({ ok: false, error: "Media asset was not found." }, { status: 404 });
    }

    if (action === "get") {
      const serialized = serializeMediaAsset(asset);
      const wantsRemixSource = new URL(request.url).searchParams.get("remixSource") === "1";
      const wantsGenerationDetails = new URL(request.url).searchParams.get("generationDetails") === "1";
      const rawAssetMeta = asRecord(asset.metadata);
      const baseMeta = asRecord(serialized.metadata);
      const baseSoundOn = deriveExploreSoundFlag(baseMeta) ?? deriveExploreSoundFlag(rawAssetMeta);
      const baseRefId = deriveExploreReferenceIdFromMetadata(baseMeta) ?? deriveExploreReferenceIdFromMetadata(rawAssetMeta);
      if (baseSoundOn !== undefined) {
        serialized.metadata = {
          ...serialized.metadata,
          generateAudio: typeof baseMeta?.generateAudio === "boolean" ? baseMeta.generateAudio : baseSoundOn,
          soundOn: typeof baseMeta?.soundOn === "boolean" ? baseMeta.soundOn : baseSoundOn,
        };
      }
      if (baseRefId && !readTrimmedString(baseMeta?.exploreReferenceId)) {
        serialized.metadata = { ...serialized.metadata, exploreReferenceId: baseRefId };
      }

      const generatedVideoJobId = asset.source_type === "generated_video"
        ? asset.source_record_id ?? readTrimmedString(rawAssetMeta?.backgroundJobId)
        : null;
      const shouldReadJob =
        (asset.source_type === "generated_image" && Boolean(asset.source_record_id)) ||
        (asset.source_type === "generated_video" && Boolean(generatedVideoJobId) && (wantsRemixSource || wantsGenerationDetails));
      const job = shouldReadJob
        ? await getBackgroundJobForUser({
            jobId: (asset.source_type === "generated_image" ? asset.source_record_id : generatedVideoJobId)!,
            userId: user.uid,
          })
        : null;

      if (asset.source_type === "generated_image" && job?.jobType === "generate_image") {
        serialized.metadata = { ...serialized.metadata, ...getGeneratedImageHistoryMetadata(job.input) };
      }
      if (wantsGenerationDetails && asset.source_type === "generated_video" && job?.jobType === "generate_hook_video") {
        serialized.metadata = { ...serialized.metadata, ...getGeneratedVideoHistoryMetadata(job.input, job.output) };
      }
      if ((wantsRemixSource || wantsGenerationDetails) && asset.source_type === "generated_video" && job && (!job.jobType || job.jobType === "generate_hook_video")) {
        const derived = deriveExploreHookMetadataFromJob(job.input);
        const resolvedRefId = baseRefId ?? derived.exploreReferenceId;
        const resolvedSoundOn = baseSoundOn ?? derived.soundOn;
        serialized.metadata = {
          ...serialized.metadata,
          ...(resolvedRefId ? { exploreReferenceId: resolvedRefId } : {}),
          ...(resolvedSoundOn !== undefined ? { generateAudio: resolvedSoundOn, soundOn: resolvedSoundOn } : {}),
        };
      }

      let derivedLinkedRemixSource: ReturnType<typeof remixSourceFromJob> = null;
      if ((wantsRemixSource || wantsGenerationDetails) && (asset.source_type === "edit_export" || asset.source_type === "combined_render")) {
        const draftMeta = asRecord(baseMeta?.draft) ?? asRecord(rawAssetMeta?.draft);
        let linkedSourceAssetId =
          readTrimmedString(baseMeta?.sourceAssetId) ??
          readTrimmedString(rawAssetMeta?.sourceAssetId) ??
          readTrimmedString(draftMeta?.sourceAssetId) ??
          readTrimmedString(baseMeta?.hookVideoId) ??
          readTrimmedString(rawAssetMeta?.hookVideoId) ??
          readTrimmedString(asset.parent_asset_id);
        let renderJobDerived: ReturnType<typeof deriveExploreHookMetadataFromJob> = {};
        if ((!baseRefId || !linkedSourceAssetId) && asset.source_record_id) {
          const renderJob = await getBackgroundJobForUser({ jobId: asset.source_record_id, userId: user.uid });
          const renderInput = asRecord(renderJob?.input);
          if (renderInput) {
            renderJobDerived = deriveExploreHookMetadataFromJob(renderInput);
            linkedSourceAssetId ??=
              readTrimmedString(renderInput.sourceAssetId) ??
              readTrimmedString(renderInput.sourceVideoId) ??
              readTrimmedString(renderInput.hookVideoId);
            if (!derivedLinkedRemixSource) {
              derivedLinkedRemixSource = remixSourceFromJob(renderInput);
            }
          }
        }
        let parentRefId: string | null = null;
        let parentSoundOn: boolean | undefined;
        let parentJobDerived: ReturnType<typeof deriveExploreHookMetadataFromJob> = {};
        if (linkedSourceAssetId && linkedSourceAssetId !== asset.id) {
          const parentAsset = await getMediaAssetForOwner({ assetId: linkedSourceAssetId, userId: user.uid });
          if (parentAsset) {
            const parentMeta = asRecord(parentAsset.metadata);
            parentRefId = deriveExploreReferenceIdFromMetadata(parentMeta);
            parentSoundOn = deriveExploreSoundFlag(parentMeta);
            if (parentAsset.source_type === "generated_video") {
              const parentJobId = parentAsset.source_record_id ?? readTrimmedString(parentMeta?.backgroundJobId);
              if (parentJobId) {
                const parentJob = await getBackgroundJobForUser({ jobId: parentJobId, userId: user.uid });
                if (parentJob && (!parentJob.jobType || parentJob.jobType === "generate_hook_video")) {
                  parentJobDerived = deriveExploreHookMetadataFromJob(parentJob.input);
                  if (!derivedLinkedRemixSource) {
                    derivedLinkedRemixSource = remixSourceFromJob(parentJob.input);
                  }
                }
              }
            }
          }
        }
        const resolvedRefId = baseRefId ?? renderJobDerived.exploreReferenceId ?? parentRefId ?? parentJobDerived.exploreReferenceId;
        const resolvedSoundOn = baseSoundOn ?? renderJobDerived.soundOn ?? parentSoundOn ?? parentJobDerived.soundOn;
        serialized.metadata = {
          ...serialized.metadata,
          ...(resolvedRefId ? { exploreReferenceId: resolvedRefId } : {}),
          ...(resolvedSoundOn !== undefined ? { generateAudio: resolvedSoundOn, soundOn: resolvedSoundOn } : {}),
        };
      }

      if (wantsRemixSource) {
        // Read provenance from this owner's original job, never browser state.
        // Original reference imports already contain server-validated provenance.
        // Unlike generated assets, they have no background generation job.
        const importedOriginal = asset.source_type === "upload" && asset.project_id === "explore-catalog-reference";
        serialized.metadata = {
          ...serialized.metadata,
          remixTextSource: job
            ? remixSourceFromJob(job.input)
            : derivedLinkedRemixSource
              ? derivedLinkedRemixSource
              : importedOriginal
                ? serialized.metadata.remixTextSource ?? null
                : null,
        };
      }
      return Response.json({ ok: true, asset: serialized });
    }

    if (action === "delete") {
      const deleted = await softDeleteMediaAsset({ assetId, userId: user.uid });

      return Response.json({ ok: true, asset: deleted ? serializeMediaAsset(deleted) : null });
    }

    const body = (await request.json().catch(() => null)) as UpdateAssetBody | null;
    const title = typeof body?.title === "string" ? body.title.trim().slice(0, 140) : undefined;
    if (body && "draft" in body) {
      return Response.json(
        {
          ok: false,
          error: "Editing changes must be saved to an Edit project, not a Creative Asset.",
        },
        { status: 400 },
      );
    }

    const archive = body && "libraryArchived" in body ? body.libraryArchived : undefined;
    if (archive !== undefined && (typeof archive !== "boolean" || asset.collection !== "image")) {
      return Response.json({ ok: false, error: "Choose a valid image library action." }, { status: 400 });
    }
    if (!title && archive === undefined) {
      return Response.json({ ok: false, error: "No media changes were provided." }, { status: 400 });
    }

    const updated = await updateMediaAssetForOwner({
      assetId,
      title,
      ...(typeof archive === "boolean" ? { metadata: { imageLibraryArchived: archive } } : {}),
      userId: user.uid,
    });

    return Response.json({ ok: true, asset: updated ? serializeMediaAsset(updated) : null });
  } catch (error) {
    const status = error instanceof FirebaseAuthRequestError ? error.status : 500;

    if (status >= 500) {
      console.error("Could not manage media asset:", error);
    }

    return Response.json(
      {
        ok: false,
        error: error instanceof FirebaseAuthRequestError ? error.message : "Could not update media.",
      },
      { status },
    );
  }
}
