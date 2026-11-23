import "server-only";

import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  getBackgroundJobForUser,
  type BackgroundJobRecord,
  type Json,
} from "@/lib/jobs/background-jobs";
import { buildDirectStorageUrl, buildPublicStorageUrl, isTrustedStorageUrl } from "@/lib/storage/storage";
import type { MediaAssetRow } from "@/lib/media/media-storage";
import { privateKeyForMediaUrl } from "@/lib/media/media-reference";
import { MAX_REFERENCE_IMAGE_BYTES } from "@/lib/generation/reference-image";
import { gatewayRetryFetch } from "@/lib/supabase/gateway-retry-fetch";
import {
  CHARACTER_CANDIDATE_COUNT,
  CHARACTER_SOURCE,
  CHARACTER_VERSION,
  CharacterGenerateRequestSchema,
  type CharacterGenerateRequest,
} from "./schema";
import type { CharacterGenerationResponse, CharacterImageCount } from "./types";
import { composeCharacterPrompt, resolveCharacterPromptSkills } from "./prompt-skills";
import { appendCharacterNegativePrompt, characterFaceOnlyInstructions, compileStudioSelection } from "./studio-selection.ts";
import { studioReferenceIdentity } from "./studio-preparation.ts";

export class CharacterGenerationError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
    this.name = "CharacterGenerationError";
  }
}

export type CharacterReference = {
  id: string;
  userId: string;
  referenceImageUrl: string;
};

export type CharacterReservationInput = {
  userId: string;
  batchId: string;
  fingerprint: string;
  amountPerImage: number;
  inputs: Array<Record<string, Json | undefined>>;
  useFreeAllowance: boolean;
};

export type CharacterGenerationDependencies = {
  getExistingJob: (key: string, userId: string) => Promise<BackgroundJobRecord | null>;
  requireAccess: (userId: string, request: CharacterGenerateRequest) => Promise<{ count: CharacterImageCount; useFreeAllowance: boolean }>;
  getReference: (id: string, userId: string) => Promise<CharacterReference | null>;
  getReferenceAsset: (id: string, userId: string) => Promise<MediaAssetRow | null>;
  reserveBatch: (input: CharacterReservationInput) => Promise<BackgroundJobRecord[]>;
  dispatch: (job: BackgroundJobRecord) => Promise<BackgroundJobRecord>;
  getImageCreditCost: () => number;
  createId?: () => string;
};

export function characterBatchId(userId: string, idempotencyKey: string) {
  return createHash("sha256").update(JSON.stringify([userId, "characters", idempotencyKey.trim()])).digest("hex");
}

export function characterChildIdempotencyKey(batchId: string, index: number) {
  if (!/^[0-9a-f]{64}$/.test(batchId) || !Number.isInteger(index) || index < 1 || index > 3) {
    throw new Error("Invalid character batch key.");
  }
  return `character:${batchId}:${index}`;
}

export function characterRequestFingerprint(request: CharacterGenerateRequest) {
  return createHash("sha256").update(JSON.stringify({
    version: CHARACTER_VERSION,
    mode: request.mode,
    model: request.model,
    ...(request.aspectRatio && request.aspectRatio !== "9:16" ? { aspectRatio: request.aspectRatio } : {}),
    prompt: request.prompt ?? null,
    ...(request.negativePrompt ? { negativePrompt: request.negativePrompt } : {}),
    ...(request.selection ? { selection: request.selection } : {}),
    ...(request.skillIds?.length ? { skillIds: request.skillIds } : {}),
    referenceCharacterId: request.referenceCharacterId ?? null,
    ...(request.referenceCharacterIds ? { referenceCharacterIds: request.referenceCharacterIds } : {}),
    // Preserve fingerprints for requests admitted before uploaded references existed.
    ...(request.referenceImageAssetId ? { referenceImageAssetId: request.referenceImageAssetId } : {}),
    ...(request.referenceImageAssetIds ? { referenceImageAssetIds: request.referenceImageAssetIds } : {}),
    count: request.imageCount ?? CHARACTER_CANDIDATE_COUNT,
  })).digest("hex");
}

export function getCharacterJobInput(job: BackgroundJobRecord) {
  const input = job.input;
  return input && typeof input === "object" && !Array.isArray(input)
    ? input
    : null;
}

export function isCharacterGenerationJob(job: BackgroundJobRecord) {
  const input = getCharacterJobInput(job);
  return job.jobType === "generate_image" &&
    input?.characterSource === CHARACTER_SOURCE &&
    (input.characterVersion === 1 || input.characterVersion === CHARACTER_VERSION) &&
    typeof input.characterRequestFingerprint === "string" &&
    /^[0-9a-f]{64}$/.test(input.characterRequestFingerprint);
}

function uploadedReferenceUrl(asset: MediaAssetRow | null, assetId: string, userId: string) {
  const isGeneratedImage = asset?.source_type === "generated_image";
  const validCollection = isGeneratedImage
    ? asset.collection === "image" || asset.collection === "influencer"
    : asset?.collection === "image";
  const validFileSize = isGeneratedImage
    ? asset.file_size_bytes === null || (asset.file_size_bytes > 0 && asset.file_size_bytes <= MAX_REFERENCE_IMAGE_BYTES)
    : Boolean(asset?.file_size_bytes && asset.file_size_bytes > 0 && asset.file_size_bytes <= MAX_REFERENCE_IMAGE_BYTES);
  if (!asset || asset.id !== assetId || asset.user_id !== userId || asset.status !== "ready" ||
      asset.deleted_at !== null || !validCollection ||
      !["image/png", "image/jpeg", "image/webp"].includes(asset.mime_type) ||
      !validFileSize || !asset.storage_key) {
    throw new CharacterGenerationError("REFERENCE_NOT_FOUND", "This reference image is no longer available. Upload it again or remove it before generating.", 404);
  }
  let trusted = false;
  try {
    const privateKey = privateKeyForMediaUrl(asset.url);
    trusted = asset.url.startsWith("https://") && (privateKey
      ? privateKey === asset.storage_key && typeof asset.metadata === "object" && asset.metadata !== null && !Array.isArray(asset.metadata) && asset.metadata.storageLocation === "private_user_media"
      : isTrustedStorageUrl(asset.url) && (asset.url === buildPublicStorageUrl(asset.storage_key) || asset.url === buildDirectStorageUrl(asset.storage_key)));
  } catch { /* Malformed or unconfigured references fail before reserving credits. */ }
  if (!trusted) throw new CharacterGenerationError("REFERENCE_NOT_FOUND", "This reference image could not be verified. Upload it again or remove it before generating.", 404);
  // Store the canonical URL; the worker signs private media only when executing.
  return asset.url;
}

function assertOwnedBatch(jobs: BackgroundJobRecord[], userId: string, batchId: string, fingerprint: string, requestedCount?: CharacterImageCount) {
  const count = getCharacterJobInput(jobs[0])?.batchSize;
  if ((count !== 1 && count !== 2 && count !== CHARACTER_CANDIDATE_COUNT) || jobs.length !== count) {
    throw new CharacterGenerationError("GENERATION_UNAVAILABLE", "The influencer batch is temporarily unavailable. Retry this request.", 503);
  }
  // Older fingerprints used count=3 even for a one-image free batch. Preserve
  // their omitted-count replays, but never treat an explicit 3 as that same batch.
  if (requestedCount !== undefined && requestedCount !== count) {
    throw new CharacterGenerationError("IDEMPOTENCY_CONFLICT", "This request already belongs to a different number of images. Start a new request.", 409);
  }
  for (const [index, job] of jobs.entries()) {
    const input = getCharacterJobInput(job);
    if (!isCharacterGenerationJob(job) || job.userId !== userId ||
        input?.batchId !== batchId || input?.batchSize !== count || input?.candidateIndex !== index + 1 ||
        job.idempotencyKey !== characterChildIdempotencyKey(batchId, index + 1)) {
      throw new CharacterGenerationError("GENERATION_UNAVAILABLE", "The influencer batch could not be verified.", 503);
    }
    if (input.characterRequestFingerprint !== fingerprint) {
      throw new CharacterGenerationError("IDEMPOTENCY_CONFLICT", "This request already belongs to different character instructions. Start a new request.", 409);
    }
    if (typeof input.generationId !== "string" || !input.generationId.trim()) {
      throw new CharacterGenerationError("GENERATION_UNAVAILABLE", "The influencer batch is temporarily unavailable.", 503);
    }
  }
}

/** Authenticated owner only; the database reserves the entire selected batch atomically. */
export async function generateCharacterBatch(userId: string, rawRequest: unknown, dependencies: CharacterGenerationDependencies): Promise<CharacterGenerationResponse> {
  const parsed = CharacterGenerateRequestSchema.safeParse(rawRequest);
  if (!parsed.success) {
    throw new CharacterGenerationError("INPUT_INVALID", parsed.error.issues[0]?.message || "Invalid character instructions.");
  }
  const request = parsed.data;
  const batchId = characterBatchId(userId, request.idempotencyKey);
  const fingerprint = characterRequestFingerprint(request);
  const existing = await Promise.all(Array.from({ length: CHARACTER_CANDIDATE_COUNT }, (_, index) =>
    dependencies.getExistingJob(characterChildIdempotencyKey(batchId, index + 1), userId)));
  let jobs: BackgroundJobRecord[];
  if (existing.some(Boolean)) {
    // Recover delivery using the admitted prompt; never reserve credits twice.
    jobs = existing.filter((job): job is BackgroundJobRecord => !!job);
    assertOwnedBatch(jobs, userId, batchId, fingerprint, request.imageCount);
  } else {
    const skills = resolveCharacterPromptSkills(request.skillIds);
    const studio = request.selection ? compileStudioSelection(request.selection, request.negativePrompt) : null;
    const uploadedIds = request.referenceImageAssetIds ?? (request.referenceImageAssetId ? [request.referenceImageAssetId] : []);
    const studioBindings = studio ? studio.references.map(reference => ({
      traitId: reference.id, role: reference.role,
      ...studioReferenceIdentity(userId, reference.id),
    })) : [];
    if (studio && (request.referenceCharacterId || request.referenceCharacterIds ||
        uploadedIds.length !== studio.total || studioBindings.some((binding, index) =>
          binding.id !== uploadedIds[index + (studio.uploaded ? 1 : 0)]))) {
      throw new CharacterGenerationError("INPUT_INVALID", "The attached reference images do not match your selected looks. Try Generate again.");
    }
    const access = await dependencies.requireAccess(userId, request);
    const referenceIds = request.referenceCharacterIds ?? (request.referenceCharacterId ? [request.referenceCharacterId] : []);
    const references = await Promise.all(referenceIds.map((id) => dependencies.getReference(id, userId)));
    if (references.some((reference, index) => !reference || reference.id !== referenceIds[index] || reference.userId !== userId ||
        !reference.referenceImageUrl.startsWith("https://") || !isTrustedStorageUrl(reference.referenceImageUrl))) {
      throw new CharacterGenerationError("REFERENCE_NOT_FOUND", "The saved influencer could not be found.", 404);
    }
    const reference = references[0] ?? null;
    const uploadedAssets = await Promise.all(uploadedIds.map(id => dependencies.getReferenceAsset(id, userId)));
    const uploadedUrls = uploadedAssets.map((asset, index) => uploadedReferenceUrl(asset, uploadedIds[index], userId));
    if (studio) {
      for (const [index, binding] of studioBindings.entries()) {
        const asset = uploadedAssets[index + (studio.uploaded ? 1 : 0)]!;
        const metadata = asset.metadata;
        if (asset.project_id !== "explore-catalog-reference" || asset.source_record_id !== binding.id ||
            asset.storage_key !== binding.key || !metadata || typeof metadata !== "object" || Array.isArray(metadata) ||
            metadata.sourceSha256 !== binding.digest) {
          throw new CharacterGenerationError("INPUT_INVALID", "A selected look could not be verified. Prepare your references again.");
        }
      }
      if (studio.uploaded && uploadedAssets[0]?.project_id === "explore-catalog-reference") {
        throw new CharacterGenerationError("INPUT_INVALID", "Upload your face photo again before generating.");
      }
    }
    const referenceImageUrls = [...references.map((reference) => reference!.referenceImageUrl), ...uploadedUrls];
    if (new Set(referenceImageUrls).size !== referenceImageUrls.length) {
      throw new CharacterGenerationError("INPUT_INVALID", "Choose each reference image only once.");
    }
    const referenceImageUrl = referenceImageUrls[0] ?? null;
    const inputs = Array.from({ length: access.count }, (_, index): Record<string, Json | undefined> => ({
      aspectRatio: request.aspectRatio ?? "9:16",
      batchId,
      batchIndex: index + 1,
      batchSize: access.count,
      businessProfileId: null,
      businessProfileVersion: null,
      candidateIndex: index + 1,
      characterSource: CHARACTER_SOURCE,
      characterVersion: CHARACTER_VERSION,
      characterRequestFingerprint: fingerprint,
      generationId: dependencies.createId ? dependencies.createId() : crypto.randomUUID(),
      mode: request.mode,
      model: request.model,
      ...(["seedream_5_pro", "seedream_5_5", "gemini_3_pro", "nano_banana_2"].includes(request.model) ? { provider: "openrouter" } : {}),
      prompt: composeCharacterPrompt(studio?.prompt ?? appendCharacterNegativePrompt(request.prompt, request.negativePrompt), skills),
      ...(studio?.negativePrompt || request.negativePrompt ? { negativePrompt: studio?.negativePrompt ?? request.negativePrompt } : {}),
      ...(request.selection ? { selection: request.selection as unknown as Json } : {}),
      ...(studio && request.model === "gemini_3_pro" && (studio.uploaded || studio.references[0]?.role === "character face") ? {
        characterIdentityPipeline: { version: 4, identityReferenceIndex: 0,
          instructions: characterFaceOnlyInstructions(request.selection!), negativePrompt: studio.negativePrompt },
      } : {}),
      ...(studio ? { characterStudioReceipt: {
        version: 1, compilerVersion: 2,
        positivePrompt: studio.positivePrompt, negativePrompt: studio.negativePrompt,
        references: [
          ...(studio.uploaded ? [{ traitId: request.selection!.characterTypeId, role: "uploaded face", assetId: uploadedIds[0] }] : []),
          ...studioBindings.map(binding => ({ traitId: binding.traitId, role: binding.role, assetId: binding.id, sourceSha256: binding.digest })),
        ],
      } } : {}),
      ...(skills.length ? { characterPromptPresentation: {
        userPrompt: request.prompt,
        skills: skills.map(({ id, name, instruction }) => ({ id, name, instruction })),
      } } : {}),
      promptSource: "user",
      referenceCharacterId: reference?.id ?? null,
      ...(request.referenceCharacterIds ? { referenceCharacterIds: request.referenceCharacterIds, referenceImageUrls } : {}),
      ...(request.referenceImageAssetId ? { referenceImageAssetId: request.referenceImageAssetId } : {}),
      ...(request.referenceImageAssetIds ? { referenceImageAssetIds: request.referenceImageAssetIds, referenceImageUrls } : {}),
      ...(referenceIds.length && uploadedIds.length ? { referenceImageUrls } : {}),
      referenceImageUrl,
    }));
    jobs = await dependencies.reserveBatch({
      userId, batchId, fingerprint,
      amountPerImage: access.useFreeAllowance ? 0 : dependencies.getImageCreditCost(),
      inputs,
      useFreeAllowance: access.useFreeAllowance,
    });
    // A concurrent request may have already committed a different plan for the
    // same semantic input. Always dispatch and return the durable database rows.
    assertOwnedBatch(jobs, userId, batchId, fingerprint, request.imageCount);
  }
  const dispatched = await Promise.all(jobs.map((job) => dependencies.dispatch(job)));
  return {
    ok: true,
    jobs: dispatched.map((job) => ({ jobId: job.id, generationId: String(getCharacterJobInput(job)?.generationId) })),
    requestedCount: jobs.length as CharacterImageCount,
    partial: false,
    message: jobs.length === 1 ? "Your influencer is being created." : `${jobs.length} influencer candidates are being created.`,
  };
}

let databaseClient: SupabaseClient | null = null;
function getDatabaseClient() {
  const url = process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new CharacterGenerationError("GENERATION_UNAVAILABLE", "Character creation is temporarily unavailable.", 503);
  databaseClient ??= createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: gatewayRetryFetch },
  });
  return databaseClient;
}

export async function hasUnusedFreeCharacterGeneration(userId: string) {
  const { data, error } = await getDatabaseClient().from("character_free_generation_allowances")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new CharacterGenerationError("GENERATION_UNAVAILABLE", "Character creation is temporarily unavailable.", 503);
  return data === null;
}

export async function reserveCharacterGenerationBatch(input: CharacterReservationInput): Promise<BackgroundJobRecord[]> {
  const { data, error } = await getDatabaseClient().rpc("character_create_reserved_generation_batch_v2", {
    p_user_id: input.userId,
    p_idempotency_key: input.batchId,
    p_fingerprint: input.fingerprint,
    p_amount_per_image: input.amountPerImage,
    p_inputs_json: input.inputs,
    p_queue_name: "ai-generation",
    p_use_free_allowance: input.useFreeAllowance,
  });
  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("idempotency_conflict") || message.includes("reservation_conflict") || message.includes("job_conflict")) {
      throw new CharacterGenerationError("IDEMPOTENCY_CONFLICT", "This request already belongs to different character instructions.", 409);
    }
    if (message.includes("insufficient_billing_credits")) {
      throw new CharacterGenerationError("INSUFFICIENT_CREDITS", "You don’t have enough credits for the selected number of images.", 402);
    }
    if (message.includes("paid_subscription_required")) {
      throw new CharacterGenerationError("PLAN_REQUIRED", "An active Starter or Growth subscription is required to create an influencer.", 403);
    }
    if (message.includes("character_free_generation_already_used")) {
      throw new CharacterGenerationError("FREE_ALLOWANCE_USED", "Your free influencer generation has been used. Upgrade to create more.", 403);
    }
    throw new CharacterGenerationError("GENERATION_UNAVAILABLE", "Character creation is temporarily unavailable. Retry this request.", 503);
  }
  if (!Array.isArray(data) || data.length !== input.inputs.length) {
    throw new CharacterGenerationError("GENERATION_UNAVAILABLE", "The influencer batch could not be verified.", 503);
  }
  const jobs = await Promise.all(data.map((row: unknown) => {
    const record = row && typeof row === "object" ? row as { job?: { id?: unknown } } : null;
    const id = record?.job?.id;
    return typeof id === "string" ? getBackgroundJobForUser({ jobId: id, userId: input.userId }) : null;
  }));
  if (jobs.some((job) => !job)) throw new CharacterGenerationError("GENERATION_UNAVAILABLE", "The influencer batch is temporarily unavailable.", 503);
  return (jobs as BackgroundJobRecord[]).sort((a, b) => Number(getCharacterJobInput(a)?.candidateIndex) - Number(getCharacterJobInput(b)?.candidateIndex));
}
