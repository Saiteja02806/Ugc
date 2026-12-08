import "server-only";
import { canAccessCreatorAccounts } from "@/lib/explore/creator-account-access";
import { creatorSlideFromUrl } from "@/lib/explore/creator-slideshows";
import { requiresScreenshotAttachment } from "@/lib/explore/slideshow-composer-draft";
import { resolveSlideshowNamedContext, SlideshowFaceSelectionError } from "@/lib/explore/slideshow-named-context";
import { planSlideshowRequest, SlideshowPlanError } from "@/lib/explore/slideshow-plan-service";
import { compileSlideshowOutputPlan } from "@/lib/explore/slideshow-request-plan";
import { parseSlideshowFaceSwap, type SlideshowFaceSwap } from "@/worker/src/lib/slideshow-face-swap-contract";
import { readRemixSource, remixSourceFromJob, type RemixTextSource } from "@/lib/explore/remix-source";

import { NextResponse } from "next/server";

import { getMissingJobQueueEnvVars } from "@/lib/queues/job-queue";
import { checkLocalAppWorker } from "@/lib/jobs/local-starting-frame";
import { requireAIStudioProUser } from "@/lib/ai-studio/server-access";
import { normalizeAIStudioPrompt } from "@/lib/ai-studio/prompt-policy";
import {
  AI_STUDIO_IMAGE_MODELS,
  SLIDESHOW_IMAGE_MODELS,
  DEFAULT_SLIDESHOW_IMAGE_MODEL,
  type AIStudioImageModel,
  parseAIStudioGenerationQuantity,
  isAIStudioGenerationQuantity,
  parseAIStudioImageAspectRatio,
  parseAIStudioImageModel,
} from "@/lib/ai-studio/generation-settings";
import { FirebaseAuthRequestError } from "@/lib/firebase/server-auth";
import {
  getBackgroundJobById,
  getMissingBackgroundJobStorageEnvVars,
} from "@/lib/jobs/background-jobs";
import { getPublicBackgroundJob } from "@/lib/jobs/background-job-contract";
import { createAndDispatchBackgroundJob } from "@/lib/jobs/background-job-service";
import { canonicalMediaReference, isTrustedMediaReferenceUrl as isTrustedStorageUrl } from "@/lib/media/media-reference";
import { getMediaAssetForOwner } from "@/lib/media/media-storage";
import { MAX_IMAGE_REFERENCE_CONTEXT, parseImageReferenceContext } from "@/worker/src/lib/image-reference-context";
import { parseSlideshowReferenceContract, slideshowGenerationPrompt, type SlideshowReferenceContract } from "@/worker/src/lib/slideshow-generation-contract";
import { readSlideshowGenerationSlot, slideshowGenerationSlot, slideshowSlotPrompt, type SlideshowGenerationSlot } from "@/worker/src/lib/slideshow-generation-batch";
import { loadSlideshowBusinessContext, slideshowBusinessContextPrompt, SlideshowBusinessContextUnavailableError, type SlideshowBusinessContext } from "@/lib/explore/slideshow-business-context";
import {
  BillingAccessError,
  deliverBillingUsageForJob,
  getGenerationCreditCost,
  releaseBillingCredits,
  reserveBillingCredits,
} from "@/lib/billing/subscription-db";

type GenerateRequest = {
  exploreFormat?: unknown;
  aspectRatio?: unknown;
  idempotencyKey?: unknown;
  model?: unknown;
  prompt?: unknown;
  quantity?: unknown;
  slideshowSlideCount?: unknown;
  referenceImageUrl?: unknown;
  referenceImageUrls?: unknown;
  referenceImageAssetId?: unknown;
  referenceImageAssetIds?: unknown;
  regenerationImageAssetId?: unknown;
  slideshowContext?: unknown;
  slideshowFaceSelection?: unknown;
};

type ImageJobOutput = {
  slideshowGeneration?: unknown;
  generationId?: unknown;
  height?: unknown;
  key?: unknown;
  mediaAssetId?: unknown;
  ok?: unknown;
  ratio?: unknown;
  url?: unknown;
  width?: unknown;
};

const IMAGE_JOB_TYPE = "generate_image";
const TERMINAL_STATUSES = new Set(["cancelled", "completed", "failed"]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function cleanTrustedHttpsUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && isTrustedStorageUrl(url.toString())
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function getMissingRuntimeEnv() {
  return Array.from(
    new Set([
      ...getMissingBackgroundJobStorageEnvVars(),
      ...getMissingJobQueueEnvVars([IMAGE_JOB_TYPE]),
    ]),
  );
}

function getSafeOutput(output: unknown) {
  if (!output || typeof output !== "object") {
    return null;
  }

  const imageOutput = output as ImageJobOutput;

  return {
    ...(readSlideshowGenerationSlot(imageOutput.slideshowGeneration) ? { slideshowGeneration: readSlideshowGenerationSlot(imageOutput.slideshowGeneration) } : {}),
    generationId:
      typeof imageOutput.generationId === "string"
        ? imageOutput.generationId
        : null,
    height:
      typeof imageOutput.height === "number" ? imageOutput.height : null,
    key: typeof imageOutput.key === "string" ? imageOutput.key : null,
    mediaAssetId:
      typeof imageOutput.mediaAssetId === "string"
        ? imageOutput.mediaAssetId
        : null,
    ok: imageOutput.ok === true,
    ratio: typeof imageOutput.ratio === "string" ? imageOutput.ratio : null,
    url: typeof imageOutput.url === "string" ? imageOutput.url : null,
    width: typeof imageOutput.width === "number" ? imageOutput.width : null,
  };
}

export async function handleAIStudioImageGeneration(request: Request) {
  let user: Awaited<ReturnType<typeof requireAIStudioProUser>>;

  try {
    user = await requireAIStudioProUser(request);
    await checkLocalAppWorker(user);
  } catch (error) {
    const status =
      error instanceof FirebaseAuthRequestError ? error.status : 500;

    return NextResponse.json(
      {
        message:
          error instanceof FirebaseAuthRequestError
            ? error.message
            : "Could not verify your session.",
        ok: false,
      },
      { status },
    );
  }

  const body = (await request.json().catch(() => null)) as
    | GenerateRequest
    | null;
  const prompt = normalizeAIStudioPrompt(body?.prompt);
  if (body?.quantity !== undefined && !isAIStudioGenerationQuantity(body.quantity)) {
    return NextResponse.json({ ok: false, message: "Choose 1, 2, 3 or 4 images." }, { status: 400 });
  }
  const aspectRatio = parseAIStudioImageAspectRatio(body?.aspectRatio ?? (body?.exploreFormat === "slideshow" ? "4:5" : undefined));
  const quantity = parseAIStudioGenerationQuantity(body?.quantity);
  const slideCount = body?.slideshowSlideCount === undefined ? 1 : body.slideshowSlideCount;
  if (body?.slideshowSlideCount !== undefined && (body.exploreFormat !== "slideshow" || typeof slideCount !== "number" || !Number.isInteger(slideCount) || slideCount < 1 || slideCount > 10 || body.regenerationImageAssetId !== undefined)) {
    return NextResponse.json({ ok: false, message: "Choose 1–10 slides for each slideshow version." }, { status: 400 });
  }
  const totalOutputs = quantity * Number(slideCount);
  if (body?.exploreFormat !== undefined && body.exploreFormat !== "slideshow") {
    return NextResponse.json({ message: "Choose an image workflow.", ok: false }, { status: 400 });
  }
  const availableModels: readonly AIStudioImageModel[] =
    body?.exploreFormat === "slideshow" ? SLIDESHOW_IMAGE_MODELS : AI_STUDIO_IMAGE_MODELS;
  const model = body?.exploreFormat === "slideshow" && body.model === undefined
    ? DEFAULT_SLIDESHOW_IMAGE_MODEL : parseAIStudioImageModel(body?.model);
  let referenceImageUrl: string | null;
  let referenceImageUrls: string[] | undefined;
  let subjectReferenceIndex: number | undefined;
  let additionalReferenceStartIndex: number | undefined;
  let regenerationReferenceIndex: number | undefined;
  let attachmentReferences: string[] = [];
  let regenerationReferenceUrl: string | null = null;
  let regenerationRemixSource: RemixTextSource | null = null;
  async function requestImageUrl(value: unknown) {
    const privateSlide = creatorSlideFromUrl(value);
    if (privateSlide) {
      if (body?.exploreFormat !== "slideshow" || !canAccessCreatorAccounts(user)) throw new Error("Private reference unavailable.");
      return privateSlide.canonicalUrl;
    }
    return cleanTrustedHttpsUrl(await canonicalMediaReference(value,user.uid));
  }
  try { referenceImageUrl = await requestImageUrl(body?.referenceImageUrl); }
  catch { return NextResponse.json({ ok: false, message: "This reference is unavailable to your account." }, { status: 400 }); }
  if (body?.referenceImageUrl && !referenceImageUrl) {
    return NextResponse.json(
      { message: "The reference image is not a trusted uploaded file.", ok: false },
      { status: 400 },
    );
  }

  if (body?.referenceImageUrls !== undefined) {
    if (body.exploreFormat !== "slideshow") {
      return NextResponse.json({ ok: false, message: "Multiple slide references are available in Slideshows." }, { status: 400 });
    }
    try {
      const requested = parseImageReferenceContext(body.referenceImageUrls);
      const canonical: string[] = [];
      for (const url of requested) {
        const owned = await requestImageUrl(url);
        if (!owned) throw new Error("Untrusted reference.");
        canonical.push(owned);
      }
      referenceImageUrls = parseImageReferenceContext(canonical);
      // Never silently add an unselected primary image to the requested context.
      if (referenceImageUrl && referenceImageUrl !== referenceImageUrls[0]) throw new Error("Primary reference mismatch.");
      referenceImageUrl = referenceImageUrls[0];
    } catch {
      return NextResponse.json({ ok: false, message: "Choose 1–14 distinct reference images available to your account." }, { status: 400 });
    }
  }

  const styleReferences = referenceImageUrls ?? (referenceImageUrl ? [referenceImageUrl] : []);
  if (body?.slideshowSlideCount !== undefined && styleReferences.length !== slideCount) {
    return NextResponse.json({ ok: false, message: "The selected slides changed. Select the reference slides again." }, { status: 400 });
  }
  if (body?.referenceImageAssetId !== undefined) {
    if (body.exploreFormat !== "slideshow" || typeof body.referenceImageAssetId !== "string" || !UUID_PATTERN.test(body.referenceImageAssetId)) {
      return NextResponse.json({ ok: false, message: "Choose a valid uploaded reference image." }, { status: 400 });
    }
    try {
      const asset = await getMediaAssetForOwner({ assetId: body.referenceImageAssetId, userId: user.uid });
      const ownedUrl = asset && await requestImageUrl(asset.url);
      if (!asset || asset.status !== "ready" || asset.collection !== "image" || !["image/png", "image/jpeg", "image/webp"].includes(asset.mime_type) || !ownedUrl || !asset.file_size_bytes || asset.file_size_bytes > 25 * 1024 * 1024) {
        return NextResponse.json({ ok: false, message: "This reference image is no longer available. Upload it again or choose another image." }, { status: 400 });
      }
      const layoutReferences = referenceImageUrls ?? (referenceImageUrl ? [referenceImageUrl] : []);
      const references = [...new Set([...layoutReferences, ownedUrl])];
      if (references.length > 14) return NextResponse.json({ ok: false, message: "Choose at most 13 layout images when attaching a subject/style image." }, { status: 400 });
      referenceImageUrl = references[0];
      attachmentReferences = [ownedUrl];
      if (references.length > 1) {
        referenceImageUrls = references;
        if (!layoutReferences.includes(ownedUrl)) subjectReferenceIndex = references.length;
      }
    } catch {
      return NextResponse.json({ ok: false, message: "Could not verify your reference image. Try again before generating." }, { status: 503 });
    }
  }

  if (body?.referenceImageAssetIds !== undefined || body?.regenerationImageAssetId !== undefined) {
    const ids = body.referenceImageAssetIds ?? [];
    const regenerationId = body.regenerationImageAssetId;
    if (body.exploreFormat !== "slideshow" || body.referenceImageAssetId !== undefined || !Array.isArray(ids) || (body.referenceImageAssetIds !== undefined && ids.length < 1) || ids.length > MAX_IMAGE_REFERENCE_CONTEXT || ids.some(id => typeof id !== "string" || !UUID_PATTERN.test(id)) || new Set(ids).size !== ids.length || (regenerationId !== undefined && (typeof regenerationId !== "string" || !UUID_PATTERN.test(regenerationId)))) {
      return NextResponse.json({ ok: false, message: `Choose 1–${MAX_IMAGE_REFERENCE_CONTEXT} distinct uploaded reference images.` }, { status: 400 });
    }
    try {
      const layoutReferences = referenceImageUrls ?? (referenceImageUrl ? [referenceImageUrl] : []);
      const assets = await Promise.all([...ids, ...(regenerationId ? [regenerationId] : [])].map(assetId => getMediaAssetForOwner({ assetId, userId: user.uid })));
      if (assets.some(asset => !asset || asset.status !== "ready" || asset.collection !== "image" || !["image/png", "image/jpeg", "image/webp"].includes(asset.mime_type) || !asset.file_size_bytes || asset.file_size_bytes > 25 * 1024 * 1024)) {
        return NextResponse.json({ ok: false, message: "A reference image is no longer available. Remove it or upload it again before generating." }, { status: 400 });
      }
      if ([...new Map(assets.map(asset => [asset!.id, asset!])).values()].reduce((bytes, asset) => bytes + asset.file_size_bytes!, 0) > 50 * 1024 * 1024) {
        return NextResponse.json({ ok: false, message: "Use reference images up to 50 MB combined." }, { status: 400 });
      }
      const ownedUrls = await Promise.all(assets.map(async asset => requestImageUrl(asset!.url)));
      if (ownedUrls.some(url => !url)) return NextResponse.json({ ok: false, message: "A reference image is unavailable to your account." }, { status: 400 });
      attachmentReferences = ownedUrls.slice(0, ids.length) as string[];
      const additional = [...new Set(ownedUrls.slice(0, ids.length) as string[])].filter(url => !layoutReferences.includes(url));
      const references = [...layoutReferences, ...additional];
      const regenerationUrl = regenerationId ? ownedUrls.at(-1)! : null;
      regenerationReferenceUrl = regenerationUrl;
      if (body.slideshowContext !== undefined && regenerationId) {
        const target = assets.at(-1)!;
        if (target.source_type === "generated_image" && target.source_record_id) {
          const origin = await getBackgroundJobById(target.source_record_id);
          if (origin?.userId === user.uid && origin.jobType === IMAGE_JOB_TYPE) regenerationRemixSource = remixSourceFromJob(origin.input);
        } else if (target.source_type === "upload" && target.project_id === "explore-catalog-reference" && target.metadata && typeof target.metadata === "object" && !Array.isArray(target.metadata)) {
          regenerationRemixSource = readRemixSource(target.metadata.remixTextSource);
        }
      }
      if (regenerationUrl && !references.includes(regenerationUrl)) { references.push(regenerationUrl); regenerationReferenceIndex = references.length; }
      if (references.length > MAX_IMAGE_REFERENCE_CONTEXT) return NextResponse.json({ ok: false, message: `Use up to ${MAX_IMAGE_REFERENCE_CONTEXT} reference images in total. Select fewer slideshow references or remove an attached image.` }, { status: 400 });
      referenceImageUrls = parseImageReferenceContext(references);
      referenceImageUrl = referenceImageUrls[0];
      if (additional.length || regenerationReferenceIndex) additionalReferenceStartIndex = layoutReferences.length + 1;
    } catch {
      return NextResponse.json({ ok: false, message: "Could not verify your reference images. Try again before generating." }, { status: 503 });
    }
  }

  if (body?.model !== undefined && !availableModels.includes(body.model as AIStudioImageModel)) {
    return NextResponse.json(
      { message: "This image model is unavailable. Refresh AI Studio and choose a model.", ok: false },
      { status: 400 },
    );
  }

  if (!prompt) {
    return NextResponse.json(
      {
        message: "Add a prompt before generating an image.",
        ok: false,
      },
      { status: 400 },
    );
  }

  if ((model === "seedream_5_pro" || model === "seedream_5_5") && prompt.length > 4_000) {
    return NextResponse.json(
      {
        message: "Shorten the prompt to 4,000 characters or less for Seedream.",
        ok: false,
      },
      { status: 400 },
    );
  }

  let slideshowReferenceContract: SlideshowReferenceContract | undefined;
  let businessProfile: { businessProfileId: string; businessProfileVersion: number } | undefined;
  let slideshowBusinessContext: SlideshowBusinessContext | undefined;
  const baseIdempotencyKey = cleanIdempotencyKey(request.headers.get("Idempotency-Key") ?? body?.idempotencyKey);
  let plannedOutputs: ReturnType<typeof compileSlideshowOutputPlan>[] | undefined;
  let plannedFaces: Map<string, SlideshowFaceSwap> | undefined;
  if (body?.slideshowFaceSelection !== undefined && (body.exploreFormat !== "slideshow" || body.slideshowContext === undefined || body.slideshowSlideCount === undefined)) return NextResponse.json({ ok: false, message: "Choose face-swap slides from the current slideshow source selection." }, { status: 400 });
  if (body?.slideshowContext !== undefined && body.exploreFormat !== "slideshow") return NextResponse.json({ ok: false, message: "Image assignments are available in Slideshows." }, { status: 400 });
  if (body?.exploreFormat === "slideshow") {
    if (requiresScreenshotAttachment(prompt) && !attachmentReferences.length) return NextResponse.json({ ok: false, message: "Your instructions refer to an uploaded screenshot, but none is attached. Attach it with + before generating." }, { status: 400 });
    const references = referenceImageUrls ?? (referenceImageUrl ? [referenceImageUrl] : []);
    if (!references.length) return NextResponse.json({ ok: false, message: "Choose a slideshow style reference, attach an image or select a slide to recreate." }, { status: 400 });
    const indexOf = (url: string) => references.indexOf(url) + 1;
    slideshowReferenceContract = parseSlideshowReferenceContract({
      version: 3,
      styleReferenceIndices: styleReferences.map(indexOf),
      attachmentReferenceIndices: attachmentReferences.map(indexOf),
      ...(regenerationReferenceUrl ? { regenerationReferenceIndex: indexOf(regenerationReferenceUrl) } : {}),
    }, references.length);
    try {
      const context = await loadSlideshowBusinessContext(user.uid);
      slideshowBusinessContext = context;
      businessProfile = { businessProfileId: context.businessProfileId, businessProfileVersion: context.businessProfileVersion };
    } catch (error) {
      return NextResponse.json({ ok: false, message: error instanceof SlideshowBusinessContextUnavailableError ? error.message : "Could not load your business context." }, { status: error instanceof SlideshowBusinessContextUnavailableError ? error.status : 503 });
    }
    if (body.slideshowContext !== undefined) {
      try {
        const ids = (body.referenceImageAssetIds ?? []) as string[];
        const named = await resolveSlideshowNamedContext(body.slideshowContext, user.uid, prompt, styleReferences,
          attachmentReferences.map((url, index) => ({ id: ids[index], url })),
          regenerationReferenceUrl ? { id: String(body.regenerationImageAssetId), url: regenerationReferenceUrl } : undefined,user,body.slideshowFaceSelection);
        if (named.targetIds.length !== Number(slideCount)) return NextResponse.json({ ok: false, message: "The selected slide count changed. Select the slides again." }, { status: 400 });
        if (prompt.length > 24000) return NextResponse.json({ ok: false, message: "Use up to 24,000 characters so every slide's instructions can be preserved." }, { status: 400 });
        const missing = getMissingRuntimeEnv();
        if (missing.length) return NextResponse.json({ ok: false, message: "Image generation is not configured yet. Your draft is preserved." }, { status: 501 });
        const planned = await planSlideshowRequest(user.uid, baseIdempotencyKey, named, slideshowBusinessContext!);
        if (planned.clarifications.length) return NextResponse.json({ ok: false, message: planned.clarifications.join(" "), clarifications: planned.clarifications }, { status: 422 });
        plannedOutputs = named.targetIds.map((_, index) => compileSlideshowOutputPlan(named, planned, index));
        if (named.faceSwap) plannedFaces = new Map(named.faceSwap.targetIds.map(targetId => [targetId, parseSlideshowFaceSwap({
          version: 1, targetId, identityAssetIds: named.faceSwap!.identityAssetIds, referenceImageUrls: named.faceSwap!.identityImageUrls,
        })]));
        for (const output of plannedOutputs) {
          const contract = parseSlideshowReferenceContract({ version: 4, styleReferenceIndices: output.styleReferenceIndices, attachmentReferenceIndices: output.attachmentReferenceIndices,
            ...(output.regenerationReferenceIndex ? { regenerationReferenceIndex: output.regenerationReferenceIndex } : {}), plan: output.plan }, output.urls.length);
          if (slideshowBusinessContextPrompt(slideshowGenerationPrompt("", aspectRatio, contract), slideshowBusinessContext!, true).length > 32000) throw new SlideshowPlanError("The instructions for a slide are too long. Shorten them before generating.");
        }
      } catch (error) {
        return NextResponse.json({ ok: false, message: error instanceof SlideshowPlanError || error instanceof SlideshowFaceSelectionError ? error.message : "Could not verify the image names and slide assignments. Review the selected sources and uploads." }, { status: error instanceof SlideshowPlanError ? error.status : 400 });
      }
    }
    if (!plannedOutputs) {
    // Legacy jobs validate their unchanged complete provider prompt.
    const contextualPrompt = slideshowBusinessContextPrompt(prompt, slideshowBusinessContext!, true);
    const longestSlot = body?.slideshowSlideCount === undefined ? undefined
      : slideshowGenerationSlot("prompt-length-check", Number(slideCount), quantity, totalOutputs - 1);
    const longestSlotPrompt = longestSlot ? slideshowSlotPrompt(contextualPrompt, longestSlot, true) : contextualPrompt;
    // Slide 10 also has a two-digit base-image index in its reference guidance.
    const longestSlotContract = longestSlot ? { ...slideshowReferenceContract, styleReferenceIndices: [slideshowReferenceContract.styleReferenceIndices[longestSlot.slideIndex - 1], ...slideshowReferenceContract.styleReferenceIndices.filter((_, position) => position !== longestSlot.slideIndex - 1)] } : slideshowReferenceContract;
    if (slideshowGenerationPrompt(longestSlotPrompt, aspectRatio, longestSlotContract).length > 32_000) {
      return NextResponse.json({ ok: false, message: "Shorten your instructions so the slideshow prompt, including reference guidance, fits within 32,000 characters." }, { status: 400 });
    }
    }
  }


  const missingRuntimeEnv = getMissingRuntimeEnv();

  if (missingRuntimeEnv.length > 0) {
    return NextResponse.json(
      {
        message: `Image generation is not configured. Add ${missingRuntimeEnv.join(
          ", ",
        )}.`,
        ok: false,
      },
      { status: 501 },
    );
  }

  const queuedJobs: { generationId: string; jobId: string; slideshowGeneration?: SlideshowGenerationSlot; slideshowFaceSwapManaged?: true }[] = [];
  let queueError: unknown = null;

  for (let index = 0; index < totalOutputs; index += 1) {
    const slot = body?.slideshowSlideCount === undefined ? undefined : slideshowGenerationSlot(baseIdempotencyKey, Number(slideCount), quantity, index);
    const plannedOutput = plannedOutputs?.[slot ? slot.slideIndex - 1 : 0];
    const slideshowFaceSwap = slot?.versionIndex === 1 && plannedOutput ? plannedFaces?.get(plannedOutput.plan.targetId) : undefined;
    const slotContract = plannedOutput ? parseSlideshowReferenceContract({ version: 4, styleReferenceIndices: plannedOutput.styleReferenceIndices, attachmentReferenceIndices: plannedOutput.attachmentReferenceIndices,
      ...(plannedOutput.regenerationReferenceIndex ? { regenerationReferenceIndex: plannedOutput.regenerationReferenceIndex } : {}), plan: plannedOutput.plan }, plannedOutput.urls.length)
      : slot && slideshowReferenceContract ? { ...slideshowReferenceContract, styleReferenceIndices: [slideshowReferenceContract.styleReferenceIndices[slot.slideIndex - 1], ...slideshowReferenceContract.styleReferenceIndices.filter((_, position) => position !== slot.slideIndex - 1)] } : slideshowReferenceContract;
    const generationId = crypto.randomUUID();
    const idempotencyKey = getChildIdempotencyKey(
      baseIdempotencyKey,
      index,
      totalOutputs,
    );
    let creditsReserved = false;

    try {
      await reserveBillingCredits({
        amount: getGenerationCreditCost("image") * (slideshowFaceSwap ? 2 : 1),
        ...((body?.exploreFormat === "slideshow") && quantity === 1
          ? {
              freeVideoPassContext: {
                format: "slideshow" as const,
                generationKey: baseIdempotencyKey,
                kind: "generation" as const,
                totalUnits: totalOutputs,
              },
            }
          : {}),
        idempotencyKey,
        jobType: IMAGE_JOB_TYPE,
        userId: user.uid,
      });
      creditsReserved = true;
      const backgroundJob = await createAndDispatchBackgroundJob({
        idempotencyKey,
        input: {
          aspectRatio,
          ...(body?.exploreFormat === "slideshow" ? { exploreFormat: body.exploreFormat } : {}),
          batchIndex: index + 1,
          batchSize: totalOutputs,
          generationId,
          model,
          ...(model === "seedream_5_pro" || model === "seedream_5_5" || model === "nano_banana_2" ? { provider: "openrouter" } : {}),
          prompt,
          referenceImageUrl: plannedOutput?.urls[0] ?? referenceImageUrl,
          ...(plannedOutput ? { referenceImageUrls: plannedOutput.urls } : referenceImageUrls ? { referenceImageUrls } : {}),
          ...(!plannedOutput && subjectReferenceIndex ? { subjectReferenceIndex } : {}),
          ...(!plannedOutput && additionalReferenceStartIndex ? { additionalReferenceStartIndex } : {}),
          ...(!plannedOutput && regenerationReferenceIndex ? { regenerationReferenceIndex } : {}),
          ...(slotContract ? { slideshowReferenceContract: slotContract } : {}),
          ...(plannedOutput ? { slideshowRemixSource: regenerationReferenceUrl ? regenerationRemixSource : plannedOutput.plan.images[0].role === "source" ? { format: "slideshow", referenceId: null, sourceUrl: plannedOutput.urls[0] } : null } : {}),
          ...(slot ? { slideshowGeneration: slot } : {}),
          ...(slideshowFaceSwap ? { slideshowFaceSwap } : {}),
          ...(businessProfile ?? {}),
          ...(slideshowBusinessContext ? { slideshowBusinessContext } : {}),
        },
        jobType: IMAGE_JOB_TYPE,
        projectId: "ai-studio",
        userId: user.uid,
      });

      queuedJobs.push({
        generationId:
          getJobInputString(backgroundJob.input, "generationId") ||
          generationId,
        jobId: backgroundJob.id,
        ...(slot ? { slideshowGeneration: slot } : {}),
        ...(getJobInputString(backgroundJob.input, "generationId") && backgroundJob.input && typeof backgroundJob.input === "object" && !Array.isArray(backgroundJob.input) && "slideshowFaceSwap" in backgroundJob.input ? { slideshowFaceSwapManaged: true as const } : {}),
      });
    } catch (error) {
      queueError = error;

      if (creditsReserved) {
        await releaseBillingCredits({ idempotencyKey, userId: user.uid }).catch(
          (releaseError) =>
            console.error(
              "Could not release image generation credits:",
              releaseError,
            ),
        );
      }

      break;
    }
  }

  if (queuedJobs.length > 0) {
    const firstJob = queuedJobs[0];
    const partial = queuedJobs.length < totalOutputs;

    return NextResponse.json(
      {
        generationId: firstJob.generationId,
        jobId: firstJob.jobId,
        jobs: queuedJobs,
        message: partial
          ? `${queuedJobs.length} of ${totalOutputs} slide images started.`
          : `${totalOutputs} image generation${totalOutputs === 1 ? "" : "s"} started.`,
        ok: true,
        partial,
      },
      { status: 202 },
    );
  }

  {
    const error = queueError;

    if (error instanceof BillingAccessError) {
      return NextResponse.json(
        { message: error.message, ok: false },
        { status: error.status },
      );
    }

    console.error("Failed to start image generation:", error);

    return NextResponse.json(
      {
        message: "Could not queue image generation.",
        ok: false,
      },
      { status: 502 },
    );
  }
}

function getChildIdempotencyKey(baseKey: string, index: number, quantity: number) {
  return quantity === 1
    ? baseKey
    : `${baseKey.slice(0, 190)}:${index + 1}`;
}

function cleanIdempotencyKey(value: unknown) {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, 200)
    : crypto.randomUUID();
}

function getJobInputString(value: unknown, key: string) {
  return value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    key in value &&
    typeof value[key as keyof typeof value] === "string"
    ? String(value[key as keyof typeof value])
    : "";
}

export async function handleAIStudioImageStatus(request: Request) {
  let user;

  try {
    user = await requireAIStudioProUser(request);
  } catch (error) {
    const status =
      error instanceof FirebaseAuthRequestError ? error.status : 500;

    return NextResponse.json(
      {
        message:
          error instanceof FirebaseAuthRequestError
            ? error.message
            : "Could not verify your session.",
        ok: false,
      },
      { status },
    );
  }

  const jobId = new URL(request.url).searchParams.get("jobId")?.trim() ?? "";

  if (!UUID_PATTERN.test(jobId)) {
    return NextResponse.json(
      {
        message: "Missing or invalid job id.",
        ok: false,
      },
      { status: 400 },
    );
  }

  try {
    const job = await getBackgroundJobById(jobId);

    if (!job || job.userId !== user.uid) {
      return NextResponse.json(
        {
          message: "Image generation job was not found.",
          ok: false,
        },
        { status: 404 },
      );
    }

    if (job.jobType !== IMAGE_JOB_TYPE) {
      return NextResponse.json(
        {
          message: "The requested job is not an image generation job.",
          ok: false,
        },
        { status: 400 },
      );
    }

    if (job.status === "completed") {
      await deliverBillingUsageForJob(job.id).catch((error) =>
        console.error("Could not deliver image usage to Dodo:", error),
      );
    }

    return NextResponse.json({
      job: {
        error: getPublicBackgroundJob(job).error?.message ?? null,
        id: job.id,
        isTerminal: TERMINAL_STATUSES.has(job.status),
        output: getSafeOutput(job.output),
        status: job.status,
      },
      ok: true,
    });
  } catch (error) {
    console.error("Failed to retrieve image generation status:", error);

    return NextResponse.json(
      {
        message: "Could not retrieve image generation status.",
        ok: false,
      },
      { status: 500 },
    );
  }
}
