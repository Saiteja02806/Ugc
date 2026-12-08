import sharp from "sharp";
import { ProviderRequestNotSubmittedError, ProviderImageResponseError } from "./generation-provider.js";
import { STARTING_FRAME_IDENTITY_HAIR_COLOR, startingFrameReferenceInstructions, withStartingFrameReferenceOptions, type StartingFrameReferenceOptions } from "./starting-frame-reference-options.js";
import { reviewedStartingFrameScene } from "./starting-frame-reviewed-scene.js";
import { AI_STUDIO_IMAGE_RATIOS, assertImageOutputAspectRatio, type AIStudioImageRatio } from "./image-output.js";
import { getRequiredProviderEnv } from "./provider-env.js";
import { harmonizeStartingFrameImage, STARTING_FRAME_HARMONIZER_GRAIN } from "./image-harmonizer.js";

export const OPENROUTER_GEMINI_3_PRO_IMAGE_MODEL = "google/gemini-3-pro-image";
export const OPENROUTER_NANO_BANANA_2_1_IMAGE_MODEL = "google/gemini-nano-banana-2.1";
export const OPENROUTER_GEMINI_FLASH_IMAGE_MODEL = "google/gemini-3.1-flash-image";
const API_ROOT = "https://openrouter.ai/api/v1";
const MAX_RESPONSE_BYTES = 48 * 1024 * 1024;

export type ImageStageResult = { buffer: Buffer; model: string; requestId?: string };
export type ImageStageRunner = (stage: "scene" | "identity" | "harmonize", input: unknown, action: () => Promise<ImageStageResult>) => Promise<ImageStageResult>;
const directStage: ImageStageRunner = (_stage, _input, action) => action();

export const STAGE2_IDENTITY_FACE_CROP = {
  leftRatio: 0.22,
  topRatio: 0.14,
  widthRatio: 0.56,
  heightRatio: 0.41,
} as const;

export async function cropIdentityFaceReference(
  image: { data: string; mimeType: string },
): Promise<{ data: string; mimeType: string }> {
  try {
    const rawBase64 = image.data.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "");
    const inputBuffer = Buffer.from(rawBase64, "base64");
    const meta = await sharp(inputBuffer).metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (width < 4 || height < 4) return image;
    const left = Math.min(width - 1, Math.max(0, Math.round(width * STAGE2_IDENTITY_FACE_CROP.leftRatio)));
    const top = Math.min(height - 1, Math.max(0, Math.round(height * STAGE2_IDENTITY_FACE_CROP.topRatio)));
    const cropWidth = Math.max(1, Math.min(width - left, Math.round(width * STAGE2_IDENTITY_FACE_CROP.widthRatio)));
    const cropHeight = Math.max(1, Math.min(height - top, Math.round(height * STAGE2_IDENTITY_FACE_CROP.heightRatio)));
    const cropped = await sharp(inputBuffer)
      .extract({ left, top, width: cropWidth, height: cropHeight })
      .png()
      .toBuffer();
    return { data: cropped.toString("base64"), mimeType: "image/png" };
  } catch {
    return image;
  }
}

export function shouldRunHookKeyframeSceneStage(input: {
  identityReferenceStartIndex?: number;
  startingFrameOutfitPrompt?: string;
  referenceOptions?: StartingFrameReferenceOptions;
}): boolean {
  if ((input.identityReferenceStartIndex ?? 1) > 1) return true;
  if (Boolean(input.startingFrameOutfitPrompt?.trim())) return true;
  return (
    input.referenceOptions?.background === "photo" ||
    input.referenceOptions?.outfit === "photo" ||
    input.referenceOptions?.hairstyle === "photo"
  );
}

const STARTING_FRAME_TEXT_CLEANUP = "STARTING-FRAME TEXT CLEANUP: Return a caption-free photograph. Remove every creator caption, subtitle, hook word, emoji, watermark and graphic overlay, including letter outlines, shadows and fragments. Also remove physical logos, branding and readable text on clothing, props, screens and background surfaces. Reconstruct the actual fabric, skin or scene material beneath the lettering with matching texture and light. Keep the source room, objects, clothing, camera, crop, pose, hands and influencer identity; do not blur, crop, cover text with a box, replace the background, or add replacement lettering. If the input is already clean, keep it clean. This cleanup requirement applies to the final image as well as the scene stage.";

function startingFrameCleanup(outfitPrompt?: string, options?: StartingFrameReferenceOptions) {
  if (options) return STARTING_FRAME_TEXT_CLEANUP.replace("Keep the source room, objects, clothing, camera, crop, pose, hands and influencer identity;",
    options.hairstyle !== undefined
      ? "Preserve the background, outfit and hairstyle selected in USER-SELECTED IMAGE ROLES while reconstructing their surfaces. Keep source camera, crop, pose, hands, props and influencer identity;"
      : "Preserve the background and outfit selected in USER-SELECTED IMAGE ROLES while reconstructing their surfaces. Keep source camera, crop, pose, hands, props and influencer identity;");
  // Keep older accepted jobs' stage inputs byte-for-byte stable.
  return outfitPrompt ? STARTING_FRAME_TEXT_CLEANUP.replace("Keep the source room, objects, clothing, camera, crop, pose, hands and influencer identity;",
    "Preserve the user's explicitly requested outfit while removing its lettering. If no outfit change is requested, keep the source video's outfit. Keep the source room, objects, camera, crop, pose, hands, lighting and influencer identity;") : STARTING_FRAME_TEXT_CLEANUP;
}

function startingFrameOutfitInstructions(prompt?: string) {
  return prompt ? `STARTING-FRAME CUSTOM INSTRUCTIONS:\n${prompt}\n\nOUTFIT PRIORITY: An explicit outfit request in these instructions overrides the default source wardrobe. If requested, use the outfit visible in the influencer reference (Image 2), adapted to the source pose and light. Otherwise retain Image 1's outfit. Identity/reference photos do not override the source room, camera, pose or lighting. Preserve the explicitly selected outfit through identity replacement. Caption and logo removal still applies.` : "";
}

export type OpenRouterGeminiImageInput = {
  prompt: string;
  aspectRatio: AIStudioImageRatio;
  referenceImages?: { data: string; mimeType: string }[];
  model?: string;
  /** Explicit on new character jobs; absent preserves existing callers. */
  imageSize?: "1K" | "2K";
};

export function buildHookKeyframeStage2Prompt(input: {
  instructions?: string;
  supportingImageCount?: number;
  startingFrameTextCleanup?: boolean;
  startingFrameOutfitPrompt?: string;
  referenceOptions?: StartingFrameReferenceOptions;
  stage2Version?: 2;
  /** New jobs send the influencer photos whole; absent preserves frozen legacy crops. */
  identityPhotoMode?: "full";
  identityHairColor?: true;
  referenceId?: string;
  sourceSha256?: string;
} = {}) {
  const instructions = input.instructions?.trim() ?? "";
  const supporting = Math.max(0, Math.floor(input.supportingImageCount ?? 0));
  if (input.stage2Version === 2) {
    const fullPhotos = input.identityPhotoMode === "full";
    const copyHairColor = fullPhotos && input.identityHairColor === true && input.referenceOptions?.hairstyle !== "photo";
    const supportingCropLine = supporting === 0
      ? fullPhotos ? "Image 2 is the only influencer identity photo." : "Image 2 is the only close-up identity face photo."
      : supporting === 1
        ? fullPhotos
          ? "Image 3 is another photo of the same person as Image 2. Use it only to confirm that person's facial features from another angle."
          : "Image 3 is another close-up face photo of the same person as Image 2. Use it only to confirm that person's facial features from another angle."
        : fullPhotos
          ? `Images 3 through ${2 + supporting} are other photos of the same person as Image 2. Use them only to confirm that person's facial features from other angles.`
          : `Images 3 through ${2 + supporting} are other close-up face photos of the same person as Image 2. Use them only to confirm that person's facial features from other angles.`;
    return [
      copyHairColor
        ? "STAGE 2 IDENTITY LOCK (FACE SWAP, HAIR COLOR & CAPTION CLEANUP):"
        : "STAGE 2 IDENTITY LOCK (FACE SWAP & CAPTION CLEANUP ONLY):",
      "Image 1 is the scene photograph. Keep 100% of its composition, camera angle and tilt, crop, subject size and screen position, background room, visible furniture and objects, lighting, shadows, jewelry, wardrobe, and hairstyle.",
      fullPhotos
        ? "POSE, HAND & EXPRESSION LOCK — Match Image 1's exact head size, crown height (preserving the same space above the hair), and head-to-shoulder proportion; do not enlarge the head to Image 2's closer selfie scale or paste a flat cutout head onto Image 1's neck. Keep Image 1's exact body pose, head tilt, eye gaze direction, and mouth opening/expression. Keep any raised hand on its original screen side with the same finger positions and separation from the mouth. Do not mirror, recenter, straighten, zoom, frontalize, move the hand to the other side, or place fingers on the lips or chin if Image 1 does not show that contact. Do not copy the closed mouth or neutral expression from Image 2."
        : "POSE, HAND & EXPRESSION LOCK — Keep Image 1's exact body pose, head tilt, eye gaze direction, and mouth opening/expression. Keep any raised hand on its original screen side with the same finger positions and separation from the mouth. Do not mirror, recenter, straighten, zoom, frontalize, move the hand to the other side, or place fingers on the lips or chin if Image 1 does not show that contact. Do not copy the closed mouth or neutral expression from Image 2.",
      reviewedStartingFrameScene(input.referenceId, input.sourceSha256, input.referenceOptions),
      fullPhotos
        ? "Image 2 is the influencer's photo, supplied whole and unmodified. It decides the face. It is not the output scene: never copy its room, background, clothing, hairstyle, body pose, camera angle or lighting."
        : "Image 2 is the close-up influencer face reference. It decides the face.",
      supportingCropLine,
      copyHairColor ? STARTING_FRAME_IDENTITY_HAIR_COLOR : "",
      fullPhotos
        ? "IDENTITY REPLACEMENT — Photograph the person from Image 2 naturally inside Image 1's shot as one continuous human being so the output unmistakably depicts Image 2's person (never leave Image 1's original performer's face in place, even on tight framing or strong expressions). Copy the facial features that photo actually shows: facial bone structure, eye shape, eye spacing, iris color, brows, nose, glasses if worn in Image 2, natural freckles/skin detail, facial hair/mustache/beard if present in Image 2, lip shape (opened or shaped to match Image 1's exact mouth opening and visible teeth), and jawline, with a natural forehead, hairline, and ear integration at Image 1's exact head scale (omit earbuds/AirPods from Image 2 unless Image 1 shows them). Keep 100% of Image 1's shirt, collar, neckline, shoulders, and background behind the shoulders; do not import any background, chair, clothing, collar, pattern, or hairstyle from the identity photos."
        : "IDENTITY REPLACEMENT — Replace only the visible face in Image 1 with the person shown in Image 2. Copy the facial features that photo actually shows: facial bone structure, eye shape, eye spacing, iris color, brows, nose, natural freckles/skin detail, lip shape (adapted to Image 1's exact mouth opening), and jawline. Do not import any background, clothing, or hairstyle from the face crops.",
      fullPhotos
        ? "SKIN TONE & LIGHTING HARMONY — Recolor the exposed skin already visible in Image 1 (face, forehead, ears, visible neck above Image 1's original collar, and any visible hands) to match one continuous natural skin tone and undertone of Image 2's person with a seamless anatomical chin-to-neck transition and no cutout outline, pink ears, or mismatched neck seam, without changing Image 1's clothing neckline. Relight the entire head, glasses, hair, and neck purely into Image 1's exact physical scene light and shadows, removing any frontal flash hotspot or screen reflection from Image 2."
        : "LIGHTING HARMONY — Relight that swapped face to Image 1 so the face, neck, and hands share the same physical scene light.",
      instructions ? `USER IMAGE INSTRUCTIONS:\n${instructions}` : "",
      input.startingFrameOutfitPrompt ? `USER CUSTOM INSTRUCTIONS:\n${input.startingFrameOutfitPrompt}` : "",
      input.startingFrameTextCleanup ? STARTING_FRAME_TEXT_CLEANUP : "",
    ].filter(Boolean).join("\n\n");
  }
  const supportingLine = supporting === 0
    ? "Image 2 is the only identity photo."
    : supporting === 1
      ? "Image 3 is another photo of the same person as Image 2. Use it only to confirm that person's features from another angle."
      : `Images 3 through ${2 + supporting} are other photos of the same person as Image 2. Use them only to confirm that person's features from other angles.`;
  return [
    "STAGE 2 IDENTITY LOCK:",
    "Image 1 is the scene photograph. Keep its composition, camera, pose, hand placement, jewelry, wardrobe, lighting, background, and any part of the face covered by a hand or object.",
    "Image 2 is the influencer photo. It decides the face.",
    supportingLine,
    "Replace the visible face in Image 1 with the person shown in Image 2. Copy the features that photo actually shows: face shape, eye shape, eye spacing, iris color, brows, nose, lips, jawline, hairline, and natural skin detail. Do not assign a brow color, lip shape, forehead size, freckles, or nose shape that Image 2 does not show.",
    "Relight that face to Image 1 so the face, neck, and hands share the scene light. Keep the identity from Image 2.",
    instructions ? `USER IMAGE INSTRUCTIONS:\n${instructions}` : "",
    input.referenceOptions ? input.startingFrameOutfitPrompt ? `USER CUSTOM INSTRUCTIONS:\n${input.startingFrameOutfitPrompt}` : "" : startingFrameOutfitInstructions(input.startingFrameOutfitPrompt),
    startingFrameReferenceInstructions(input.referenceOptions, 1),
    input.startingFrameTextCleanup ? startingFrameCleanup(input.startingFrameOutfitPrompt, input.referenceOptions) : "",
  ].filter(Boolean).join("\n\n");
}

export function buildOpenRouterGeminiImagePayload(input: OpenRouterGeminiImageInput) {
  const prompt = input.prompt.trim();
  if (!prompt || prompt.length > 32_000 || !AI_STUDIO_IMAGE_RATIOS.includes(input.aspectRatio) ||
    input.imageSize !== undefined && input.imageSize !== "1K" && input.imageSize !== "2K") {
    throw new ProviderRequestNotSubmittedError("Gemini image generation requires a prompt of up to 32,000 characters and a supported aspect ratio.");
  }

  const images = input.referenceImages ?? [];
  const content: Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }> = [
    { type: "text", text: prompt },
    ...images.map((img) => ({
      type: "image_url" as const,
      image_url: {
        url: img.data.startsWith("data:") ? img.data : `data:${img.mimeType || "image/png"};base64,${img.data}`,
      },
    })),
  ];

  return {
    model: input.model || OPENROUTER_GEMINI_3_PRO_IMAGE_MODEL,
    messages: [
      {
        role: "user",
        content,
      },
    ],
    modalities: ["image"],
    ...(input.imageSize ? { image_config: { aspect_ratio: input.aspectRatio, image_size: input.imageSize } } : {}),
  };
}

export async function generateOpenRouterGeminiImage(
  input: OpenRouterGeminiImageInput,
  options: {
    apiKey?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<{ buffer: Buffer; model: string; requestId?: string }> {
  const apiKey = getRequiredProviderEnv("OPENROUTER_API_KEY", {
    OPENROUTER_API_KEY: options.apiKey ?? process.env.OPENROUTER_API_KEY,
  });

  const payload = buildOpenRouterGeminiImagePayload(input);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 60_000;

  const response = await fetchImpl(`${API_ROOT}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "https://ugcpilot.com",
      "X-Title": "Vidmake",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw Object.assign(
      new Error(`OpenRouter image generation failed with HTTP ${response.status}: ${errorText.slice(0, 500)}`),
      { status: response.status, ...(response.status === 402 ? { code: "insufficient_credits" } : {}) },
    );
  }

  const data = (await response.json()) as {
    id?: string;
    model?: string;
    choices?: Array<{
      finish_reason?: string;
      message?: {
        images?: Array<{
          image_url?: { url?: string };
          url?: string;
        }>;
      };
    }>;
  };

  const images = data.choices?.[0]?.message?.images;
  if (!images || images.length === 0) {
    const finish = data.choices?.[0]?.finish_reason;
    const finishReason = typeof finish === "string" && /^[a-z_]{1,40}$/.test(finish) ? finish : null;
    const requestId = typeof data.id === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(data.id) ? data.id : null;
    throw new ProviderImageResponseError(["stop", "content_filter", "length", "error"].includes(finishReason ?? ""), finishReason, requestId);
  }

  const rawUrl = images[0].image_url?.url || images[0].url;
  if (!rawUrl) {
    throw new Error("OpenRouter Gemini image URL was empty.");
  }

  const b64Data = rawUrl.replace(/^data:image\/[a-z]+;base64,/, "");
  const buffer = Buffer.from(b64Data, "base64");

  if (buffer.byteLength === 0 || buffer.byteLength > MAX_RESPONSE_BYTES) {
    throw new Error(`Invalid OpenRouter image buffer size: ${buffer.byteLength} bytes.`);
  }

  return {
    buffer,
    model: data.model || payload.model,
    requestId: data.id,
  };
}

/**
 * Role-aware Hook keyframe pipeline:
 * - When `stage2Version === 2` and no background/outfit/hairstyle photo override is selected:
 *   Direct Stage 2 (Identity Lock + Text Cleanup directly on the source starting frame) + Harmonize.
 * - When `stage2Version === 2` and a background/outfit/hairstyle photo override (or custom outfit prompt) IS selected:
 *   Stage 1 (Scene & Appearance Builder) ->
 *   Stage 2 (Identity Lock on Stage 1 output) ->
 *   Harmonize.
 * - `identityPhotoMode === "full"` (new jobs) sends every influencer photo whole and
 *   unmodified. Absent keeps the frozen fixed-ratio face crops so queued or retryable
 *   historical jobs keep identical stage fingerprints.
 * - Legacy jobs (`stage2Version` absent) retain the exact historical 2-stage flow and fingerprints.
 */
type HookKeyframeImageParams = {
  prompt: string;
  aspectRatio: AIStudioImageRatio;
  referenceImages: { data: string; mimeType: string }[];
  model?: typeof OPENROUTER_NANO_BANANA_2_1_IMAGE_MODEL;
  identityReferenceStartIndex?: number;
  /** New versioned starting-frame jobs only; absent keeps accepted stage inputs stable. */
  imageSize?: "2K";
  /** Frozen on new jobs only; absent preserves historical stage fingerprints. */
  startingFrameTextCleanup?: boolean;
  startingFrameOutfitPrompt?: string;
  referenceOptions?: StartingFrameReferenceOptions;
  /** Enabled on promptVersion 8 starting-frame jobs; absent preserves historical stage fingerprints. */
  stage2Version?: 2;
  /** New jobs send every influencer photo whole and unmodified; absent keeps historical face crops. */
  identityPhotoMode?: "full";
  identityHairColor?: true;
  referenceId?: string;
  sourceSha256?: string;
  runStage?: ImageStageRunner;
  instructions?: string;
};

export function generateOpenRouterGeminiHookKeyframe(params: HookKeyframeImageParams & {
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<ImageStageResult> {
  return generateHookKeyframeImage(params, input =>
    generateOpenRouterGeminiImage(input, { apiKey: params.apiKey, fetchImpl: params.fetchImpl }));
}

export async function generateHookKeyframeImage(
  params: HookKeyframeImageParams,
  generateImage: (input: OpenRouterGeminiImageInput) => Promise<ImageStageResult>,
): Promise<ImageStageResult> {
  const identityIndex = params.identityReferenceStartIndex ?? 1;
  if (!Number.isInteger(identityIndex) || identityIndex < 1 || !params.referenceImages[identityIndex]) {
    throw new ProviderRequestNotSubmittedError("Choose a verified scene and influencer photo before preparing a starting frame.");
  }
  const run = params.runStage ?? directStage;

  if (params.stage2Version === 2) {
    // Historical jobs keep the fixed face crops byte-for-byte. New jobs send the
    // photos exactly as the user supplied them, because a blind crop can miss the
    // face entirely on a full-body or half-body portrait.
    const identityImages = params.identityPhotoMode === "full"
      ? params.referenceImages.slice(identityIndex)
      : await Promise.all(params.referenceImages.slice(identityIndex).map(img => cropIdentityFaceReference(img)));
    const needsSceneStage = shouldRunHookKeyframeSceneStage({
      identityReferenceStartIndex: identityIndex,
      startingFrameOutfitPrompt: params.startingFrameOutfitPrompt,
      referenceOptions: params.referenceOptions,
    });

    let baseSceneImage = params.referenceImages[0];
    if (needsSceneStage) {
      const scenePrompt = [
        withStartingFrameReferenceOptions(params.prompt, params.referenceOptions),
        params.referenceOptions ? "" : startingFrameOutfitInstructions(params.startingFrameOutfitPrompt),
        params.startingFrameTextCleanup ? startingFrameCleanup(params.startingFrameOutfitPrompt, params.referenceOptions) : "",
      ].filter(Boolean).join("\n\n");
      const sceneReferenceImages = [
        ...params.referenceImages.slice(0, identityIndex + 1),
        ...identityImages.slice(1),
      ];
      const sceneInput = {
        prompt: scenePrompt,
        ...(params.model ? { model: params.model } : {}),
        ...(params.imageSize ? { imageSize: params.imageSize } : {}),
        aspectRatio: params.aspectRatio,
        referenceImages: sceneReferenceImages,
      };
      const stage1 = await run("scene", sceneInput, () => generateImage(sceneInput));
      if (params.imageSize) await assertImageOutputAspectRatio(stage1.buffer, params.aspectRatio);
      baseSceneImage = { data: stage1.buffer.toString("base64"), mimeType: "image/png" };
    }

    const stage2Input = {
      ...(params.model ? { model: params.model } : {}),
      ...(params.imageSize ? { imageSize: params.imageSize } : {}),
      prompt: buildHookKeyframeStage2Prompt({
        instructions: params.instructions,
        supportingImageCount: params.referenceImages.length - identityIndex - 1,
        startingFrameTextCleanup: params.startingFrameTextCleanup,
        startingFrameOutfitPrompt: params.startingFrameOutfitPrompt,
        referenceOptions: params.referenceOptions,
        stage2Version: 2,
        identityPhotoMode: params.identityPhotoMode,
        identityHairColor: params.identityHairColor,
        referenceId: params.referenceId,
        sourceSha256: params.sourceSha256,
      }),
      aspectRatio: params.aspectRatio,
      referenceImages: [
        baseSceneImage,
        ...identityImages,
      ],
    };
    const stage2 = await run("identity", stage2Input, () => generateImage(stage2Input));
    if (params.imageSize) await assertImageOutputAspectRatio(stage2.buffer, params.aspectRatio);
    const matchFaceLightness = params.identityPhotoMode === "full" ? false : undefined;
    return run("harmonize", {
      image: stage2.buffer.toString("base64"),
      grain: STARTING_FRAME_HARMONIZER_GRAIN,
      ...(matchFaceLightness === false ? { matchFaceLightness: false } : {}),
    }, async () => ({
      ...stage2,
      buffer: (await harmonizeStartingFrameImage(stage2.buffer, {
        grainIntensity: STARTING_FRAME_HARMONIZER_GRAIN,
        ...(matchFaceLightness === false ? { matchFaceLightness: false } : {}),
      })).buffer,
    }));
  }

  const scenePrompt = [withStartingFrameReferenceOptions(params.prompt, params.referenceOptions, 1),
    params.referenceOptions ? "" : startingFrameOutfitInstructions(params.startingFrameOutfitPrompt),
    params.startingFrameTextCleanup ? startingFrameCleanup(params.startingFrameOutfitPrompt, params.referenceOptions) : ""].filter(Boolean).join("\n\n");
  const sceneInput = { prompt: scenePrompt,
    ...(params.imageSize ? { imageSize: params.imageSize } : {}),
    aspectRatio: params.aspectRatio, referenceImages: params.referenceImages };
  const stage1 = await run("scene", sceneInput, () => generateImage(sceneInput));
  if (params.imageSize) await assertImageOutputAspectRatio(stage1.buffer, params.aspectRatio);
  const stage2Input = {
    ...(params.imageSize ? { imageSize: params.imageSize } : {}),
    prompt: buildHookKeyframeStage2Prompt({ instructions: params.instructions, supportingImageCount: params.referenceImages.length - identityIndex - 1,
      startingFrameTextCleanup: params.startingFrameTextCleanup, startingFrameOutfitPrompt: params.startingFrameOutfitPrompt, referenceOptions: params.referenceOptions }),
    aspectRatio: params.aspectRatio,
    referenceImages: [
      { data: stage1.buffer.toString("base64"), mimeType: "image/png" },
      ...params.referenceImages.slice(identityIndex),
    ],
  };
  const stage2 = await run("identity", stage2Input, () => generateImage(stage2Input));
  if (params.imageSize) await assertImageOutputAspectRatio(stage2.buffer, params.aspectRatio);
  return run("harmonize", { image: stage2.buffer.toString("base64"), grain: STARTING_FRAME_HARMONIZER_GRAIN }, async () => ({
    ...stage2, buffer: (await harmonizeStartingFrameImage(stage2.buffer, { grainIntensity: STARTING_FRAME_HARMONIZER_GRAIN })).buffer,
  }));
}

/**
 * Direct On-Demand Face Swap via OpenRouter:
 * Takes an existing slide/scene (baseImage) and locks the exact biometric identity
 * of the chosen influencer (influencerImage), followed by organic sensor grain harmonization.
 * Executes in a single fast pass (~8-9 seconds).
 */
export async function performOpenRouterFaceSwap(params: {
  runStage?: ImageStageRunner;
  /** Opt in for new slideshow jobs; preserve historical paid stage fingerprints. */
  identityPromptVersion?: 2;
  baseImage: { data: string; mimeType: string };
  influencerImage: { data: string; mimeType: string };
  supportingIdentityImages?: { data: string; mimeType: string }[];
  aspectRatio: AIStudioImageRatio;
  instructions?: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ buffer: Buffer; model: string; requestId?: string }> {
  const run = params.runStage ?? directStage;
  const stage2Input = {
    prompt: buildHookKeyframeStage2Prompt({ instructions: params.instructions,
      ...(params.identityPromptVersion === 2 ? { supportingImageCount: params.supportingIdentityImages?.length } : {}) }) + (params.supportingIdentityImages?.length ? "\nImages 3 onward are supporting photographs of the SAME person as Image 2. Use them only to clarify facial identity. Image 2 remains primary. Preserve Image 1 scene, clothing, composition and pose; do not copy supporting-photo backgrounds, outfits or poses." : ""),
    aspectRatio: params.aspectRatio,
    referenceImages: [params.baseImage, params.influencerImage, ...(params.supportingIdentityImages ?? [])],
  };
  const result = await run("identity", stage2Input, () => generateOpenRouterGeminiImage(stage2Input,
    { apiKey: params.apiKey, fetchImpl: params.fetchImpl }));
  return run("harmonize", { image: result.buffer.toString("base64"), grain: STARTING_FRAME_HARMONIZER_GRAIN }, async () => ({
    ...result, buffer: (await harmonizeStartingFrameImage(result.buffer, { grainIntensity: STARTING_FRAME_HARMONIZER_GRAIN })).buffer,
  }));
}
