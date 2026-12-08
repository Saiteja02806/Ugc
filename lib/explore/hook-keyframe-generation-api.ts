import "server-only";
import { isStartingFrameReferenceOptions, canonicalStartingFrameReferenceOptions, withStartingFrameReferenceOptions, type StartingFrameReferenceOptions } from "../../worker/src/lib/starting-frame-reference-options.ts";
import { startingFrameErrorMessage } from "./starting-frame-error";
import { canAccessCreatorAccounts, isCreatorAccountReference } from "./creator-account-access.ts";
import { creatorSceneCanonicalUrl, resolveCreatorSceneDelivery } from "../../worker/src/lib/creator-scene-delivery.ts";
import { hookKeyframeProviderImageLabels } from "../../worker/src/lib/hook-keyframe-generation-contract.ts";
import { createHash } from "node:crypto";
import { requireAIStudioProUser } from "../ai-studio/server-access";
import { FirebaseAuthRequestError } from "../firebase/server-auth";
import { BillingAccessError, getGenerationCreditCost, releaseBillingCredits, reserveBillingCredits } from "../billing/subscription-db";
import { getBackgroundJobByIdempotencyKey, getBackgroundJobForUser, getMissingBackgroundJobStorageEnvVars, type BackgroundJobRecord } from "../jobs/background-jobs";
import { createAndDispatchBackgroundJob } from "../jobs/background-job-service";
import { getMissingJobQueueEnvVars } from "../queues/job-queue";
import { checkLocalAppWorker, startingFrameLocalDelivery } from "../jobs/local-starting-frame";
import type { VerifiedFirebaseUser } from "../firebase/server-auth";
import { canonicalMediaReference, isTrustedMediaReferenceUrl } from "../media/media-reference";
import { getMediaAssetForOwner } from "../media/media-storage";
import { isPrivateUserMedia } from "../media/media-delivery";
import { privateMediaHead } from "../media/private-media-storage";
import { getMissingStorageEnvVars, headStorageObject, uploadBufferToStorage } from "../storage/storage";
import { getHookOpeningSourceFrame, HookSourceFrameError } from "./hook-source-frame.ts";
import { buildOriginalOpeningImagePrompt } from "./hook-keyframe-image-prompt.ts";
import { getHookKeyframeMotionReviewDraft } from "./hook-keyframe-motion.ts";
import { HOOK_KEYFRAME_MAX_CONTEXT_BYTES, HOOK_KEYFRAME_MAX_PERSON_IMAGE_BYTES, hookKeyframeGenerationInputKey, hookKeyframePreparationInputKey, hookKeyframePromptSha256, hookKeyframeSnapshotKey, hookKeyframeSourceRatio, isHookKeyframeImageInput, type HookKeyframeGenerationReceipt } from "../../worker/src/lib/hook-keyframe-generation-contract.ts";
import { HookKeyframeGenerationError, hookKeyframeReceiptFromJob, resolveOwnedHookKeyframeResult } from "./hook-keyframe-result.ts";
import { DEFAULT_HOOK_KEYFRAME_IMAGE_MODEL, hookKeyframeMaxPersonImages, hookKeyframeReceiptImageModel, isHookKeyframeImageModel, type HookKeyframeImageModel } from "../../worker/src/lib/hook-keyframe-image-model.ts";

export { resolveApprovedHookStartingFrame } from "./hook-keyframe-result.ts";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const errorResponse = (message: string, status: number) => Response.json({ ok: false, message }, { status, headers });
const requestStorageKey = (ownerId: string, key: string) => `hook-keyframe:${createHash("sha256").update(JSON.stringify([ownerId, key])).digest("hex")}`;
// Coalesce simultaneous deliveries in one instance. Durable job and billing
// idempotency remain the cross-instance safeguards; this is not a transaction.
const inFlight = new Map<string, { preparation: string; job: Promise<BackgroundJobRecord> }>();
function errorResult(error: unknown) {
  if (error instanceof HookKeyframeGenerationError || error instanceof HookSourceFrameError || error instanceof FirebaseAuthRequestError || error instanceof BillingAccessError) return errorResponse(error.message, error.status);
  console.error("Hook starting-image request could not be completed:", error instanceof Error ? error.name : "unknown");
  return errorResponse("The starting-image request could not be confirmed. Check its saved status before trying again.", 503);
}
async function readRequest(request: Request) {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim() !== "application/json" || !request.body) throw new HookKeyframeGenerationError("Send a valid starting-image preparation.", 400);
  const reader = request.body.getReader(), chunks: Uint8Array[] = []; let size = 0;
  try { while (true) { const next = await reader.read(); if (next.done) break; size += next.value.byteLength;
    if (size > 131_072) throw new HookKeyframeGenerationError("This preparation is too large.", 413); chunks.push(next.value); }
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
  let input: unknown; try { input = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new HookKeyframeGenerationError("Send a valid starting-image preparation.", 400); }
  if (!record(input) || input.preparationInputKey !== undefined && (typeof input.preparationInputKey !== "string" || input.preparationInputKey.length > 24000) || Object.keys(input).some(key => !["referenceId", "sourceSha256", "draftId", "personImageAssetIds", "instructions", "customImagePrompt", "referenceOptions", "idempotencyKey", "imageModel", "preparationInputKey"].includes(key)) ||
    input.referenceOptions !== undefined && !isStartingFrameReferenceOptions(input.referenceOptions) ||
    input.customImagePrompt !== undefined && (typeof input.customImagePrompt !== "string" || !input.customImagePrompt.trim() || input.customImagePrompt.length > 6000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(input.customImagePrompt)) ||
    input.imageModel !== undefined && !isHookKeyframeImageModel(input.imageModel) ||
    typeof input.referenceId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input.referenceId) ||
    typeof input.sourceSha256 !== "string" || !/^[a-f0-9]{64}$/.test(input.sourceSha256) ||
    typeof input.draftId !== "string" || !uuid.test(input.draftId) || typeof input.idempotencyKey !== "string" || !uuid.test(input.idempotencyKey) ||
    !Array.isArray(input.personImageAssetIds) || input.personImageAssetIds.length < 1 || input.personImageAssetIds.length > 5 ||
    input.personImageAssetIds.some(id => typeof id !== "string" || !uuid.test(id)) || new Set(input.personImageAssetIds.map(id => String(id).toLowerCase())).size !== input.personImageAssetIds.length ||
    typeof input.instructions !== "string" || input.instructions.length > 2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(input.instructions)) throw new HookKeyframeGenerationError("Choose a Hook, one main face photo and up to four supporting views with valid instructions.", 400);
  if (input.imageModel !== undefined && (input.personImageAssetIds as string[]).length > hookKeyframeMaxPersonImages(input.imageModel as HookKeyframeImageModel)) {
    throw new HookKeyframeGenerationError(`This image model accepts up to ${hookKeyframeMaxPersonImages(input.imageModel as HookKeyframeImageModel)} person photos. Remove an extra supporting view or choose Gemini 3 Pro.`, 400);
  }
  // Missing model is the cached legacy Flash client, never an implicit Pro
  // upgrade of an already accepted request. Current clients send it explicitly.
  return input as { referenceId: string; sourceSha256: string; draftId: string; personImageAssetIds: string[]; instructions: string; customImagePrompt?: string; referenceOptions?: StartingFrameReferenceOptions; idempotencyKey: string; imageModel?: HookKeyframeImageModel; preparationInputKey?: string };
}
function samePreparation(receipt: HookKeyframeGenerationReceipt, input: Awaited<ReturnType<typeof readRequest>>) {
  return receipt.referenceId === input.referenceId && receipt.sourceSha256 === input.sourceSha256 && receipt.draftId === input.draftId &&
    (receipt.version === 1 ? input.imageModel === undefined : receipt.imageModel === input.imageModel) &&
    (input.preparationInputKey === undefined || input.preparationInputKey === hookKeyframePreparationInputKey(receipt)) && receipt.instructions === input.instructions && receipt.customImagePrompt === input.customImagePrompt &&
    JSON.stringify(receipt.referenceOptions ? canonicalStartingFrameReferenceOptions(receipt.referenceOptions) : null) === JSON.stringify(input.referenceOptions ? canonicalStartingFrameReferenceOptions(input.referenceOptions) : null) && JSON.stringify(receipt.personImageAssetIds) === JSON.stringify(input.personImageAssetIds);
}
function queuedResponse(job: BackgroundJobRecord, ownerId: string) {
  const { receipt, generationId } = hookKeyframeReceiptFromJob(job, ownerId);
  const input = record(job.input) ? job.input : {};
  return Response.json({ ok: true, jobId: job.id, generationId, receipt, creditCost: input.creditCost ?? getGenerationCreditCost("image") }, { status: 202, headers });
}
export async function handleHookKeyframeGeneration(request: Request) {
  if (process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION !== "true") return errorResponse("Starting-image generation is not enabled.", 404);
  try {
    const user = await requireAIStudioProUser(request), input = await readRequest(request);
    if (isCreatorAccountReference(input.referenceId) && !canAccessCreatorAccounts(user)) return errorResponse("This reference is unavailable.", 404);
    const key = requestStorageKey(user.uid, input.idempotencyKey);
    const preparation = JSON.stringify([input.referenceId, input.sourceSha256, input.draftId, input.personImageAssetIds, input.instructions, input.imageModel ?? "legacy_flash", input.preparationInputKey ?? null, input.customImagePrompt ?? null,
      input.referenceOptions ? canonicalStartingFrameReferenceOptions(input.referenceOptions) : null]);
    const pending = inFlight.get(key);
    if (pending) {
      if (pending.preparation !== preparation) throw new HookKeyframeGenerationError("This request ID already belongs to different image instructions. Recover its saved result.", 409);
      return queuedResponse(await pending.job, user.uid);
    }
    const submission = submitPreparation(user, input, key);
    inFlight.set(key, { preparation, job: submission });
    try { return queuedResponse(await submission, user.uid); }
    finally { if (inFlight.get(key)?.job === submission) inFlight.delete(key); }
  } catch (error) { return errorResult(error); }
}
async function submitPreparation(user: VerifiedFirebaseUser, input: Awaited<ReturnType<typeof readRequest>>, key: string) {
    const ownerId = user.uid;
    const local = startingFrameLocalDelivery(user);
    const previous = await getBackgroundJobByIdempotencyKey(key, { userId: ownerId, jobType: "generate_image" });
    if (previous) {
      const { receipt } = hookKeyframeReceiptFromJob(previous, ownerId);
      if (!samePreparation(receipt, input)) throw new HookKeyframeGenerationError("This request ID already belongs to different image instructions. Recover its saved result.", 409);
      if (local && previous.status === "queued" && record(previous.input) && previous.input.localStartingFrameMode === local.mode) await local.dispatch(previous);
      return previous;
    }
    if (!input.imageModel) throw new HookKeyframeGenerationError("Refresh this preparation before generating a new starting image.", 400);
    if ([...getMissingBackgroundJobStorageEnvVars(), ...(local ? [] : getMissingJobQueueEnvVars(["generate_image"])), ...getMissingStorageEnvVars()].length) throw new HookKeyframeGenerationError("Starting-image generation is not configured.", 501);
    await checkLocalAppWorker(user);
    await local?.check();
    const photos = await Promise.all(input.personImageAssetIds.map(async id => {
      const asset = await getMediaAssetForOwner({ assetId: id, userId: ownerId });
      if (!asset || asset.user_id !== ownerId || asset.deleted_at !== null || asset.status !== "ready" || !["image", "influencer"].includes(asset.collection) ||
        !["image/png", "image/jpeg", "image/webp"].includes(asset.mime_type)) throw new HookKeyframeGenerationError("A selected face photo is unavailable. Choose it again.", 400);
      const url = await canonicalMediaReference(asset.url, ownerId);
      if (typeof url !== "string" || !isTrustedMediaReferenceUrl(url)) throw new HookKeyframeGenerationError("A selected face photo is unavailable.", 400);
      // Generated portraits may have no saved file-size metadata. Read the
      // actual owned object; client-declared upload sizes are not admission proof.
      const object = isPrivateUserMedia(asset) ? await privateMediaHead(asset.storage_key) : await headStorageObject({ key: asset.storage_key });
      const bytes = object.ContentLength, mime = object.ContentType?.split(";", 1)[0].trim().toLowerCase();
      if (!Number.isSafeInteger(bytes) || !bytes || bytes < 0 || bytes > HOOK_KEYFRAME_MAX_PERSON_IMAGE_BYTES || mime !== asset.mime_type) throw new HookKeyframeGenerationError("A selected face photo is empty, exceeds 25 MiB or no longer matches its saved type.", 400);
      return { url, bytes };
    }));
    if (new Set(photos.map(photo => photo.url)).size !== photos.length) throw new HookKeyframeGenerationError("Choose distinct face photos rather than duplicate copies.", 400);
    const frame = await getHookOpeningSourceFrame(input.referenceId);
    if (frame.sourceSha256 !== input.sourceSha256 || frame.frameIndex !== 0 || frame.frameTimeSeconds !== 0) throw new HookKeyframeGenerationError("The original opening changed. Refresh this preparation before generating.", 409);
    // Accepted requests recover above this gate without another reservation.
    if ((!frame.workflow || frame.workflow === "hook") && getHookKeyframeMotionReviewDraft(input.referenceId, frame.sourceSha256, 0)?.requiresDecision) {
      throw new HookKeyframeGenerationError("This reference's motion still needs review. Choose another reference before generating a starting image.", 409);
    }
    const openingFrame = frame;
    if (photos.reduce((total, photo) => total + photo.bytes, openingFrame.png.byteLength) > HOOK_KEYFRAME_MAX_CONTEXT_BYTES) throw new HookKeyframeGenerationError("The scene and face photos exceed 50 MiB combined. Choose fewer or smaller face photos.", 400);
    const aspectRatio = hookKeyframeSourceRatio(openingFrame.width, openingFrame.height);
    if (!aspectRatio) throw new HookKeyframeGenerationError("This reference's frame shape is not supported without changing its composition.", 400);
    if (frame.workflow && frame.workflow !== "hook" && !["9:16", "16:9"].includes(aspectRatio)) throw new HookKeyframeGenerationError("Choose a portrait or landscape reference.", 400);
    const promptResult = buildOriginalOpeningImagePrompt({ personImageCount: photos.length, instructions: input.instructions, referenceId: input.referenceId, sourceSha256: frame.sourceSha256 });
    const referenceOptions = input.referenceOptions ? canonicalStartingFrameReferenceOptions(input.referenceOptions) : undefined;
    const prompt = withStartingFrameReferenceOptions(input.customImagePrompt ?? promptResult.prompt, referenceOptions);
    const model = input.imageModel ?? "nano_banana_2";
    const sourceFrame = { index: 0, timeSeconds: 0, width: frame.width, height: frame.height, sha256: frame.frameSha256 };
    const expectedPreparationInputKey = JSON.stringify({ version: 4, ownerId, draftId: input.draftId, referenceId: input.referenceId,
      sourceSha256: frame.sourceSha256, sourceFrame, imageAssetIds: input.personImageAssetIds, instructions: input.instructions, ...(input.customImagePrompt !== undefined ? { customImagePrompt: input.customImagePrompt } : {}),
      ...(referenceOptions ? { referenceOptions } : {}), imageModel: model });
    if (input.preparationInputKey !== expectedPreparationInputKey) throw new HookKeyframeGenerationError("The source frame changed. Refresh this preparation before generating.", 409);
    const partial = { version: 5 as const, imageModel: model, ownerId, draftId: input.draftId, referenceId: input.referenceId, sourceSha256: frame.sourceSha256,
      sourceFrame, preparationInputKey: expectedPreparationInputKey, personImageAssetIds: input.personImageAssetIds, instructions: input.instructions, ...(input.customImagePrompt !== undefined ? { customImagePrompt: input.customImagePrompt } : {}),
      ...(referenceOptions ? { referenceOptions } : {}) };
    const receipt: HookKeyframeGenerationReceipt = { ...partial, purpose: "hook_starting_frame", promptVersion: promptResult.version,
      inputKey: hookKeyframeGenerationInputKey(partial), promptSha256: hookKeyframePromptSha256(prompt) };
    const privateCreator = isCreatorAccountReference(input.referenceId);
    const snapshot = privateCreator ? { url: creatorSceneCanonicalUrl(receipt) }
      : await uploadBufferToStorage({ key: hookKeyframeSnapshotKey(receipt), buffer: openingFrame.png, contentType: "image/png", cacheControl: "public, max-age=31536000, immutable" });
    if (privateCreator) resolveCreatorSceneDelivery(snapshot.url, receipt);
    const referenceImageUrls = [snapshot.url, ...photos.map(photo => photo.url)];
    if ((!privateCreator && !isTrustedMediaReferenceUrl(snapshot.url)) || !isHookKeyframeImageInput({ receipt, ownerId, model, aspectRatio, prompt,
      referenceImageUrl: snapshot.url, referenceImageUrls })) throw new HookKeyframeGenerationError("The original scene snapshot could not be verified. No generation was submitted.", 503);
    if ((model === "seedream_5_pro" || model === "seedream_5_5") && `${prompt}\n\nIMAGE INPUT ORDER:\n${hookKeyframeProviderImageLabels(input.personImageAssetIds.length, promptResult.version, referenceOptions).join("\n")}`.length > 4_000) throw new HookKeyframeGenerationError("Shorten the image instructions for Seedream to fit its 4,000-character prompt limit including image roles.", 400);
    const creditCost = hookImageCreditCost(model);
    const eligibleKeyframeFormat = frame.workflow === "talking_head" ? null : frame.workflow === "wall_text" ? ("wall_text" as const) : ("hook" as const);
    await reserveBillingCredits({ amount: creditCost, ...(eligibleKeyframeFormat ? { freeVideoPassContext: { format: eligibleKeyframeFormat, generationKey: key, kind: "starting_frame" as const } } : {}), idempotencyKey: key, jobType: "generate_image", userId: ownerId });
    // Use the existing image reservation/job primitives. Release credits only if
    // job creation failed before any background_jobs row was persisted; an
    // uncertain dispatch with a persisted row stays intact for safe recovery.
    let jobRowPersisted = false;
    try {
      const job = await createAndDispatchBackgroundJob({ jobType: "generate_image", userId: ownerId, projectId: "hook-starting-frame", idempotencyKey: key, maxAttempts: 3,
        input: { generationId: crypto.randomUUID(), model, ...(local ? { localStartingFrameMode: local.mode } : {}), ...(["seedream_5_pro", "seedream_5_5", "gemini_3_pro", "nano_banana_2_1", "nano_banana_2"].includes(model) ? { provider: "openrouter" } : {}), aspectRatio, prompt, referenceImageUrl: snapshot.url,
          referenceImageUrls, hookKeyframe: receipt, ...(model === "gemini_3_pro" || model === "nano_banana_2_1" ? {
            startingFrameTextCleanup: true, startingFramePipelineVersion: 2, startingFrameIdentityPhotos: "full", startingFrameIdentityHairColor: true,
            ...(input.customImagePrompt !== undefined ? { startingFrameOutfitPrompt: input.customImagePrompt } : {}),
          } : { startingFrameHarmonizer: true }),
          exploreFormat: frame.workflow === "wall_text" ? "wall_text" : "hook", creditCost, batchSize: 1, batchIndex: 1 },
      }, { dispatchLocal: local?.dispatch, beforeDispatch: async stored => {
        jobRowPersisted = true;
        const existing = hookKeyframeReceiptFromJob(stored, ownerId);
        if (!samePreparation(existing.receipt, input) || existing.receipt.inputKey !== receipt.inputKey) throw new HookKeyframeGenerationError("This request ID belongs to different work. Recover its original result.", 409);
      } });
      return job;
    } catch (error) {
      if (!jobRowPersisted) {
        const existingJob = await getBackgroundJobByIdempotencyKey(key, {
          userId: ownerId,
          jobType: "generate_image",
        }).catch(() => undefined);
        if (existingJob === null) {
          await releaseBillingCredits({ idempotencyKey: key, userId: ownerId }).catch(
            (releaseError) =>
              console.error(
                "Could not release hook starting-image generation credits:",
                releaseError,
              ),
          );
        }
      }
      throw error;
    }
}
export async function handleHookKeyframeStatus(request: Request) {
  if (process.env.ENABLE_HOOK_STARTING_FRAME_PREPARATION !== "true") return errorResponse("Starting-image generation is not enabled.", 404);
  try {
    const user = await requireAIStudioProUser(request), query = new URL(request.url).searchParams;
    if (query.get("cost") === "1") {
      const model = query.get("model") ?? DEFAULT_HOOK_KEYFRAME_IMAGE_MODEL;
      if (!isHookKeyframeImageModel(model) || query.size !== (query.has("model") ? 2 : 1)) throw new HookKeyframeGenerationError("Choose a supported starting-image model.", 400);
      return Response.json({ ok: true, creditCost: hookImageCreditCost(model), model, maxPersonImages: hookKeyframeMaxPersonImages(model) }, { headers });
    }
    if (query.size !== 1) throw new HookKeyframeGenerationError("Choose a valid starting-image request.", 400);
    const jobId = query.get("jobId"), requestKey = query.get("requestKey");
    if (!uuid.test(jobId ?? requestKey ?? "")) throw new HookKeyframeGenerationError("Choose a valid starting-image request.", 400);
    const job = jobId ? await getBackgroundJobForUser({ jobId, userId: user.uid })
      : await getBackgroundJobByIdempotencyKey(requestStorageKey(user.uid, requestKey!), { userId: user.uid, jobType: "generate_image" });
    if (!job) throw new HookKeyframeGenerationError("The request has not been confirmed. Keep its saved request ID and check again; do not create a replacement request.", 404);
    const { receipt, generationId } = hookKeyframeReceiptFromJob(job, user.uid);
    if (job.status === "queued" && record(job.input) && job.input.localStartingFrameMode) {
      await startingFrameLocalDelivery(user)?.dispatch(job);
    }
    const input = record(job.input) ? job.input : {};
    let output = null;
    if (job.status === "completed") {
      const raw = record(job.output) ? job.output : null;
      if (!raw || typeof raw.mediaAssetId !== "string") throw new HookKeyframeGenerationError("The completed image is still being collected. Check this saved request again.", 409);
      output = (await resolveOwnedHookKeyframeResult({ assetId: raw.mediaAssetId, imageJobId: job.id, ownerId: user.uid })).output;
    }
    return Response.json({ ok: true, creditCost: input.creditCost ?? hookImageCreditCost(hookKeyframeReceiptImageModel(receipt)), job: { id: job.id, status: job.status,
      isTerminal: ["completed", "failed", "cancelled"].includes(job.status), error: startingFrameErrorMessage(job.errorMessage), generationId, receipt, output } }, { headers });
  } catch (error) { return errorResult(error); }
}

/** Both eligible still models currently share the existing app image-credit
 * policy. The quote is selected-model-specific and this exact amount is reserved;
 * provider dollar pricing is not an invented app credit multiplier. */
function hookImageCreditCost(model: HookKeyframeImageModel) {
  if (!isHookKeyframeImageModel(model)) throw new HookKeyframeGenerationError("Choose a supported starting-image model.", 400);
  return getGenerationCreditCost("image");
}
