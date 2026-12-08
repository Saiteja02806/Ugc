import { createHash } from "node:crypto";

import {
  ProviderImageResponseError,
  ProviderRequestNotSubmittedError,
} from "./generation-provider.js";
import { OPENROUTER_NANO_BANANA_2_1_IMAGE_MODEL } from "./openrouter-gemini-image.js";
import {
  assertSafeOpenRouterRedirectUrl,
  generateOpenRouterVideoBuffer,
  type OpenRouterVideoClientOptions,
  type OpenRouterVideoOperation,
} from "./openrouter-video.js";
import { getRequiredProviderEnv } from "./provider-env.js";

const API_ROOT = "https://openrouter.ai/api/v1";
const MAX_IMAGE_RESPONSE_BYTES = 48 * 1024 * 1024;
const MAX_PROMPT_LENGTH = 1_200;

export const OPENROUTER_HEYGEN_AVATAR_6_TURBO_MODEL = "heygen/heygen-avatar-6-turbo";
export const OPENROUTER_AVATAR_6_1080P_COST_PER_SECOND_USD = 0.05;
export const OPENROUTER_AVATAR_6_2K_COST_PER_SECOND_USD = 0.0875;

export type Avatar6MotionExpressiveness = "low" | "medium" | "high";

const LOW_MOTION_DELIVERY_RE =
  /\b(?:calm(?:ly)?|whisper(?:ed|ing)?|deadpan|dry|relaxed|soft(?:ly)?|slow(?:ly)?|subtle)\b/i;
const HIGH_MOTION_DELIVERY_RE =
  /\b(?:excited|energetic|fast|urgent|hype(?:d)?|shocked|bold|punchy|expressive|passionate|animated)\b/i;

/** Infers HeyGen Avatar 6 motion expressiveness from optional free-text delivery style cues. */
export function inferAvatarMotionExpressiveness(
  deliveryStyle?: string | null,
): Avatar6MotionExpressiveness {
  const text = typeof deliveryStyle === "string" ? deliveryStyle.trim() : "";
  if (!text) return "medium";
  const isLow = LOW_MOTION_DELIVERY_RE.test(text);
  const isHigh = HIGH_MOTION_DELIVERY_RE.test(text);
  if (isHigh && !isLow) return "high";
  if (isLow && !isHigh) return "low";
  return "medium";
}

export type OpenRouterAvatar6Input = {
  imageUrl: string;
  audioUrl: string;
  durationSeconds: number;
  prompt?: string;
  resolution?: "1080p" | "2K";
  motionExpressiveness?: Avatar6MotionExpressiveness;
};

export const DEFAULT_AVATAR_6_PROMPT =
  "Natural, energetic, authentic UGC creator speaking directly to the camera with lively facial expressions, expressive eyebrows, warm eye contact, natural head tilts, and active conversational hand gestures synchronized with the speech. Keep the exact person, hair, clothing, lighting, and background steady throughout.";

export const CUTOUT_AVATAR_6_PROMPT =
  "Natural, energetic, authentic UGC creator speaking directly to the camera in front of a completely solid, flat, bright chroma-key green screen background (#00FF00). Lively, genuine facial emotions with expressive eyebrows, warm smiles, natural head tilts, subtle lean-ins on key points, and active conversational hand gestures (open palms, counting/pointing emphasis, natural hand motion matching the vocal rhythm) kept cleanly within the frame margins. Keep the green screen background completely uniform, flat, motionless, and artifact-free throughout.";

export const CUTOUT_AVATAR_6_CALM_PROMPT =
  "Authentic, composed UGC creator speaking directly to the camera in front of a completely solid, flat, bright chroma-key green screen background (#00FF00). Steady direct eye contact, relaxed composed posture, subtle natural eyebrow and head micro-movements, and minimal restrained conversational gestures kept cleanly within the frame margins — zero forced smiles, zero exaggerated hype, zero theatrical over-gesturing. Keep the green screen background completely uniform, flat, motionless, and artifact-free throughout.";

function isSupportedMediaUrl(value: string): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  if (/^data:(?:image|audio)\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(value.trim())) {
    return true;
  }
  try {
    return new URL(value.trim()).protocol === "https:";
  } catch {
    return false;
  }
}

export function buildOpenRouterAvatar6Request(input: OpenRouterAvatar6Input) {
  if (!isSupportedMediaUrl(input.imageUrl)) {
    throw new ProviderRequestNotSubmittedError(
      "Avatar 6 requires a valid HTTPS portrait image URL or data URI.",
    );
  }
  if (!isSupportedMediaUrl(input.audioUrl)) {
    throw new ProviderRequestNotSubmittedError(
      "Avatar 6 requires a valid HTTPS audio URL or data URI.",
    );
  }
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds <= 0 || input.durationSeconds > 120) {
    throw new ProviderRequestNotSubmittedError(
      "Avatar 6 audio duration must be between 0.1 and 120 seconds.",
    );
  }
  const resolution = input.resolution === "2K" ? "2K" : "1080p";
  const motionExpressiveness: Avatar6MotionExpressiveness =
    input.motionExpressiveness === "high" || input.motionExpressiveness === "low"
      ? input.motionExpressiveness
      : "medium";
  const prompt = (input.prompt?.trim() || DEFAULT_AVATAR_6_PROMPT).slice(0, MAX_PROMPT_LENGTH);

  return {
    model: OPENROUTER_HEYGEN_AVATAR_6_TURBO_MODEL,
    prompt,
    resolution,
    generate_audio: false,
    input_references: [
      {
        type: "image_url" as const,
        image_url: { url: input.imageUrl.trim() },
      },
      {
        type: "audio_url" as const,
        audio_url: { url: input.audioUrl.trim() },
      },
    ],
    provider_options: {
      motion_expressiveness: motionExpressiveness,
    },
  };
}

export function estimateOpenRouterAvatar6CostUsd(
  durationSeconds: number,
  resolution: "1080p" | "2K" = "1080p",
): number {
  const safeSeconds = Math.max(1, Number.isFinite(durationSeconds) ? durationSeconds : 1);
  const perSecond =
    resolution === "2K"
      ? OPENROUTER_AVATAR_6_2K_COST_PER_SECOND_USD
      : OPENROUTER_AVATAR_6_1080P_COST_PER_SECOND_USD;
  return Math.round(safeSeconds * perSecond * 10_000) / 10_000;
}

export async function generateOpenRouterAvatar6VideoBuffer(
  input: OpenRouterAvatar6Input & OpenRouterVideoOperation,
  options: OpenRouterVideoClientOptions = {},
): Promise<Buffer> {
  return generateOpenRouterVideoBuffer(
    input,
    {
      buildRequest: () => buildOpenRouterAvatar6Request(input),
      estimatedCostUsd: () =>
        estimateOpenRouterAvatar6CostUsd(input.durationSeconds, input.resolution ?? "1080p"),
    },
    {
      ...options,
      pollIntervalMs: options.pollIntervalMs ?? 5_000,
    },
  );
}

/** Detects actual image MIME type from magic bytes (Nano Banana 2.1 frequently returns JPEG). */
export function detectImageMimeFromMagicBytes(buffer: Buffer): "image/png" | "image/jpeg" | "image/webp" {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return "image/jpeg";
}

/** Deterministic cache key so repeat MAGI-2 Cutout videos for the same influencer skip Stage 1 ($0). */
export function buildCutoutNeutralBackdropCacheKey(userId: string, photoBuffers: Buffer[]): string {
  const hash = createHash("sha256");
  hash.update("cutout-neutral-v1-png:");
  for (const buf of photoBuffers) {
    hash.update(String(buf.byteLength));
    hash.update(":");
    hash.update(buf);
  }
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80) || "user";
  return `videos/hooks/${safeUser}/cutout-portraits/v5-neutral/${hash.digest("hex")}.png`;
}

/**
 * Stage 1 prompt for MAGI-2 Cutout Explainer mode (RVM ONNX background matting).
 * Uses a clean, uncluttered matte light-grey studio backdrop instead of neon green so
 * MAGI-2 renders natural UGC lighting with zero green color spill while RVM cleanly
 * separates hair strands, hands, and shoulders at $0 API cost.
 */
export function buildCutoutNeutralBackdropPortraitPrompt(personImageCount: number): string {
  const supportingNote =
    personImageCount > 1
      ? ` Images 2 through ${personImageCount} show additional angles of that exact same person; use them only to strengthen facial likeness.`
      : "";
  return [
    `Create a photorealistic candid UGC studio portrait of the EXACT person shown in Image 1.${supportingNote}`,
    "IDENTITY LOCK: Preserve 100% of the person's exact face, eye shape, iris color, eyebrows, nose, lips, jawline, natural skin tone, real skin pores, and exact hairstyle/hair color from Image 1. Dress them in natural casual everyday clothing with clean visual contrast against a light neutral grey backdrop (avoid pale light-grey tops that blend into the wall; prefer charcoal, navy, black, warm earth tones, or saturated casual apparel).",
    "WIDER WAIST-UP FRAMING WITH VISIBLE HANDS FOR EXPRESSIVE CUTOUT: Frame the person from the waist up in a 3:4 portrait, zoomed out roughly 10% wider than a tight selfie so BOTH shoulders, arms, elbows, and both hands sit comfortably inside the frame with generous empty backdrop margin on the left, right, and above the head. Never crop off either shoulder or sleeve against the left or right frame edge.",
    "NATURAL HAND-READY CREATOR POSE: Position both hands naturally raised and relaxed near lower-chest / mid-torso height in an open, conversational mid-explanation pose (never stiff arms pinned straight down at the sides out of frame), ready to gesture naturally while speaking.",
    "CLEAN UNCLUTTERED STUDIO BACKDROP (#D8DCE2): Place the person in front of a completely plain, smooth, evenly lit matte light-grey studio wall (#D8DCE2) extending cleanly to all four edges and corners. Zero furniture, zero door frames, zero pillows, zero headrests, zero plants, zero wall art, zero harsh drop shadows behind the head or shoulders. Clean soft natural daylight front lighting with sharp edge separation on hair and clothing.",
    "EXPRESSION: Looking straight into the camera lens with a warm, animated, authentic creator expression and lively eyes, ready to speak naturally. Zero text, zero captions, zero props, zero watermarks.",
  ].join(" ");
}

/** Deterministic cache key so repeat Cutout Explainer videos for the same influencer skip Stage 1 ($0). */
export function buildCutoutGreenScreenCacheKey(userId: string, photoBuffers: Buffer[]): string {
  const hash = createHash("sha256");
  hash.update("cutout-greenscreen-v4-png:");
  for (const buf of photoBuffers) {
    hash.update(String(buf.byteLength));
    hash.update(":");
    hash.update(buf);
  }
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80) || "user";
  return `videos/hooks/${safeUser}/cutout-portraits/v4/${hash.digest("hex")}.png`;
}

/**
 * Stage 1 prompt for Cutout Avatar Explainer mode.
 * Frames the creator waist-up with relaxed, visible hands ready to gesture and generous
 * left/right green margin (~10% wider than a tight selfie) so HeyGen Avatar 6 animates
 * expressive hands & emotions cleanly without clipping edges or green halos.
 */
export function buildCutoutGreenScreenPortraitPrompt(personImageCount: number): string {
  const supportingNote =
    personImageCount > 1
      ? ` Images 2 through ${personImageCount} show additional angles of that exact same person; use them only to strengthen facial likeness.`
      : "";
  return [
    `Create a photorealistic candid UGC studio portrait of the EXACT person shown in Image 1.${supportingNote}`,
    "IDENTITY LOCK: Preserve 100% of the person's exact face, eye shape, iris color, eyebrows, nose, lips, jawline, natural skin tone, real skin pores, and exact hairstyle/hair color from Image 1. Keep their casual everyday clothing style. If Image 1's clothing is bright, lime, or chroma-key green, shift the garment to a matte neutral charcoal, cream, or navy so clothing never matches the green backdrop.",
    "WIDER WAIST-UP FRAMING WITH VISIBLE HANDS FOR EXPRESSIVE CUTOUT: Frame the person from the waist up in a 3:4 portrait, zoomed out roughly 10% wider than a tight selfie so BOTH shoulders, arms, elbows, and both hands sit comfortably inside the frame with generous solid green margin on the left, right, and above the head. Never crop off either shoulder or sleeve against the left or right frame edge.",
    "NATURAL HAND-READY CREATOR POSE: Position both hands naturally raised and relaxed near lower-chest / mid-torso height in an open, conversational mid-explanation pose (never stiff arms pinned straight down at the sides out of frame), ready to gesture naturally while speaking.",
    "SOLID FLAT CHROMA-KEY GREEN SCREEN (#00FF00): Place the person in front of a completely uniform, flat, evenly lit pure bright chroma-key green screen background (#00FF00) extending all the way to every edge and corner. Zero shadows cast on the backdrop, zero gradient, zero studio floor, zero wrinkles, zero room objects, and ZERO green color spill on skin, hair, hands, or clothing edges. Natural soft white front key light with clean hair/shoulder edge separation.",
    "EXPRESSION: Looking straight into the camera lens with a warm, animated, excited, approachable expression and lively eyes, ready to speak enthusiastically. Zero text, zero captions, zero props, zero watermarks.",
  ].join(" ");
}

export type TalkingHeadSceneSetting =
  | "influencer_photo"
  | "bedroom"
  | "car"
  | "desk"
  | "cafe"
  | "outdoor";

export type TalkingHeadGeneratedSceneSetting = Exclude<
  TalkingHeadSceneSetting,
  "influencer_photo"
>;

const SETTING_SCENE_DESCRIPTIONS: Record<TalkingHeadGeneratedSceneSetting, string> = {
  bedroom:
    "Casual cozy sunlit bedroom selfie setting with warm natural window light, softly out-of-focus bed or neutral wall decor behind, authentic everyday home atmosphere.",
  car:
    "Candid seated front-seat car selfie setting in soft natural daylight coming through car windows, neutral car interior and headrest visible behind, parked safely.",
  desk:
    "Natural indoor desk or home-office selfie setting with soft daylight, clean casual desk atmosphere and subtle laptop edge or warm room background out of focus.",
  cafe:
    "Candid cozy coffee shop table selfie setting with soft window light, warm cafe ambiance softly blurred in the background.",
  outdoor:
    "Candid daytime outdoor walk selfie setting on a pleasant residential sidewalk or park path with natural soft daylight and softly blurred trees/buildings behind.",
};

/** Deterministic cache key so repeat From-Scratch Talking Head videos with the same influencer + setting skip Stage 1 ($0). */
export function buildSettingScenePortraitCacheKey(
  userId: string,
  setting: TalkingHeadGeneratedSceneSetting,
  aspectRatio: "9:16" | "16:9",
  photoBuffers: Buffer[],
): string {
  const hash = createHash("sha256");
  hash.update(`th-setting-scene-v1:${setting}:${aspectRatio}:`);
  for (const buf of photoBuffers) {
    hash.update(String(buf.byteLength));
    hash.update(":");
    hash.update(buf);
  }
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80) || "user";
  return `videos/hooks/${safeUser}/scene-portraits/v1/${setting}-${aspectRatio.replace(":", "x")}-${hash.digest("hex")}.jpg`;
}

/** Deterministic cache key so 3-video reference-backed Talking Head batches share Stage 1 scene swaps ($0 on videos 2 & 3). */
export function buildReferenceScenePortraitCacheKey(params: {
  userId: string;
  referenceKey: string;
  frameKey?: string;
  aspectRatio: "9:16" | "16:9";
  photoBuffers: Buffer[];
}): string {
  const hash = createHash("sha256");
  hash.update(`th-ref-scene-v1:${params.aspectRatio}:${params.referenceKey}:`);
  if (params.frameKey) {
    hash.update(params.frameKey);
    hash.update(":");
  }
  for (const buf of params.photoBuffers) {
    hash.update(String(buf.byteLength));
    hash.update(":");
    hash.update(buf);
  }
  const safeUser = params.userId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80) || "user";
  return `videos/hooks/${safeUser}/scene-portraits/v1/ref-${params.aspectRatio.replace(":", "x")}-${hash.digest("hex")}.png`;
}

export function buildSettingScenePortraitPrompt(
  setting: TalkingHeadGeneratedSceneSetting,
  personImageCount: number,
): string {
  const supportingNote =
    personImageCount > 1
      ? ` Images 2 through ${personImageCount} show additional angles of that exact same person; use them only to strengthen facial likeness.`
      : "";
  return [
    `Create a photorealistic candid handheld smartphone UGC selfie photo of the EXACT person shown in Image 1.${supportingNote}`,
    "IDENTITY LOCK: Preserve 100% of the person's exact face, eye shape, iris color, eyebrows, nose, lips, jawline, natural skin tone, real skin texture, and exact hairstyle/hair color from Image 1. Dress them in natural casual everyday clothing fitting the setting.",
    `SETTING & LIGHTING: ${SETTING_SCENE_DESCRIPTIONS[setting]}`,
    "FRAMING & EXPRESSION: Natural smartphone front-camera chest-up framing at eye level, looking directly into the lens with a warm, approachable, ready-to-speak expression and relaxed posture. Realistic smartphone depth of field and natural skin lighting. Zero text, zero captions, zero logos, zero watermarks, zero split-screen or UI overlays.",
  ].join(" ");
}

async function generateOpenRouterPortraitWithPrompt(
  input: {
    prompt: string;
    aspectRatio: "3:4" | "9:16" | "16:9";
    influencerImages: Array<{ data: string; mimeType: string }>;
    errorLabel: string;
  },
  options: {
    apiKey?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<{ buffer: Buffer; contentType: "image/png" | "image/jpeg" | "image/webp"; model: string; requestId?: string }> {
  if (!input.influencerImages.length || input.influencerImages.length > 5) {
    throw new ProviderRequestNotSubmittedError(
      `${input.errorLabel} requires 1 to 5 influencer photos.`,
    );
  }
  const apiKey = getRequiredProviderEnv("OPENROUTER_API_KEY", {
    OPENROUTER_API_KEY: options.apiKey ?? process.env.OPENROUTER_API_KEY,
  });
  const fetchImpl = options.fetchImpl ?? fetch;

  const payload = {
    model: OPENROUTER_NANO_BANANA_2_1_IMAGE_MODEL,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: input.prompt },
          ...input.influencerImages.map((img) => ({
            type: "image_url",
            image_url: {
              url: img.data.startsWith("data:")
                ? img.data
                : `data:${img.mimeType || "image/jpeg"};base64,${img.data}`,
            },
          })),
        ],
      },
    ],
    modalities: ["image"],
    image_config: {
      aspect_ratio: input.aspectRatio,
      image_size: "1K",
    },
  };

  const response = await fetchImpl(`${API_ROOT}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "https://ugcpilot.com",
      "X-Title": "Vidmake",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(options.timeoutMs ?? 90_000),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw Object.assign(
      new Error(`OpenRouter ${input.errorLabel} failed with HTTP ${response.status}: ${errorText.slice(0, 400)}`),
      { status: response.status, ...(response.status === 402 ? { code: "insufficient_credits" } : {}) },
    );
  }

  const data = (await response.json()) as {
    id?: string;
    model?: string;
    choices?: Array<{
      finish_reason?: string;
      message?: {
        images?: Array<{ image_url?: { url?: string }; url?: string }>;
      };
    }>;
  };

  const images = data.choices?.[0]?.message?.images;
  if (!images || images.length === 0) {
    const finish = data.choices?.[0]?.finish_reason;
    const finishReason = typeof finish === "string" && /^[a-z_]{1,40}$/.test(finish) ? finish : null;
    const requestId = typeof data.id === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(data.id) ? data.id : null;
    throw new ProviderImageResponseError(
      ["stop", "content_filter", "length", "error"].includes(finishReason ?? ""),
      finishReason,
      requestId,
    );
  }

  const rawUrl = images[0]?.image_url?.url || images[0]?.url;
  if (!rawUrl) {
    throw new Error(`OpenRouter ${input.errorLabel} URL was empty.`);
  }
  const trimmedUrl = rawUrl.trim();
  let buffer: Buffer;
  if (/^https:\/\//i.test(trimmedUrl)) {
    const safeUrl = assertSafeOpenRouterRedirectUrl(trimmedUrl, API_ROOT);
    const imgResponse = await fetchImpl(safeUrl, {
      redirect: "error",
      signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
    });
    if (!imgResponse.ok) {
      await imgResponse.body?.cancel().catch(() => undefined);
      throw new Error(`OpenRouter ${input.errorLabel} image download failed with HTTP ${imgResponse.status}.`);
    }
    const contentLength = Number(imgResponse.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_RESPONSE_BYTES) {
      await imgResponse.body?.cancel().catch(() => undefined);
      throw new Error(`Invalid OpenRouter ${input.errorLabel} size: ${contentLength} bytes.`);
    }
    buffer = Buffer.from(await imgResponse.arrayBuffer());
  } else {
    const b64Data = trimmedUrl.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "");
    buffer = Buffer.from(b64Data, "base64");
  }
  if (buffer.byteLength < 64 || buffer.byteLength > MAX_IMAGE_RESPONSE_BYTES) {
    throw new Error(`Invalid OpenRouter ${input.errorLabel} size: ${buffer.byteLength} bytes.`);
  }
  const contentType = detectImageMimeFromMagicBytes(buffer);
  return {
    buffer,
    contentType,
    model: data.model || payload.model,
    requestId: data.id,
  };
}

export async function generateCutoutNeutralBackdropPortraitBuffer(
  input: {
    influencerImages: Array<{ data: string; mimeType: string }>;
  },
  options: {
    apiKey?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<{ buffer: Buffer; contentType: "image/png" | "image/jpeg" | "image/webp"; model: string; requestId?: string }> {
  return generateOpenRouterPortraitWithPrompt(
    {
      prompt: buildCutoutNeutralBackdropPortraitPrompt(input.influencerImages.length),
      aspectRatio: "3:4",
      influencerImages: input.influencerImages,
      errorLabel: "cutout neutral portrait generation",
    },
    options,
  );
}

export async function generateCutoutGreenScreenPortraitBuffer(
  input: {
    influencerImages: Array<{ data: string; mimeType: string }>;
  },
  options: {
    apiKey?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<{ buffer: Buffer; contentType: "image/png" | "image/jpeg" | "image/webp"; model: string; requestId?: string }> {
  return generateOpenRouterPortraitWithPrompt(
    {
      prompt: buildCutoutGreenScreenPortraitPrompt(input.influencerImages.length),
      aspectRatio: "3:4",
      influencerImages: input.influencerImages,
      errorLabel: "cutout portrait generation",
    },
    options,
  );
}

export async function generateTalkingHeadSettingPortraitBuffer(
  input: {
    setting: TalkingHeadGeneratedSceneSetting;
    aspectRatio: "9:16" | "16:9";
    influencerImages: Array<{ data: string; mimeType: string }>;
  },
  options: {
    apiKey?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<{ buffer: Buffer; contentType: "image/png" | "image/jpeg" | "image/webp"; model: string; requestId?: string }> {
  return generateOpenRouterPortraitWithPrompt(
    {
      prompt: buildSettingScenePortraitPrompt(input.setting, input.influencerImages.length),
      aspectRatio: input.aspectRatio,
      influencerImages: input.influencerImages,
      errorLabel: "talking-head setting portrait generation",
    },
    options,
  );
}
