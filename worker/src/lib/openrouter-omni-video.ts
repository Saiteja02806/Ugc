import { ProviderRequestNotSubmittedError } from "./generation-provider.js";
import { generateOpenRouterVideoBuffer, type OpenRouterVideoClientOptions, type OpenRouterVideoOperation } from "./openrouter-video.js";

export const OPENROUTER_OMNI_MODEL = "google/gemini-omni-1.1-flash";

type OmniVideoInput = {
  aspectRatio: "9:16" | "16:9";
  durationSeconds: number;
  resolution: "480p" | "720p" | "1080p";
  prompt: string;
  referenceImageUrl?: string;
  referenceImageUrls?: string[];
  startingFrameImageUrl?: string;
  referenceVideoUrl?: string;
  referenceVideoMode?: "edit";
  referenceAudioUrls?: string[];
};

export function buildOpenRouterOmniRequest(input: OmniVideoInput) {
  const prompt = input.prompt.trim();
  if (!prompt || prompt.length > 2_000) {
    throw new ProviderRequestNotSubmittedError("Add an Omni prompt of 1–2000 characters.");
  }
  if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 3 || input.durationSeconds > 10) {
    throw new ProviderRequestNotSubmittedError("Omni on OpenRouter supports whole-second durations from 3 to 10.");
  }
  if (!["720p", "1080p"].includes(input.resolution) || !["9:16", "16:9"].includes(input.aspectRatio)) {
    throw new ProviderRequestNotSubmittedError("Choose 720p or 1080p and a portrait or landscape frame for Omni.");
  }
  if (input.startingFrameImageUrl || input.referenceVideoUrl || input.referenceVideoMode || input.referenceAudioUrls?.length) {
    throw new ProviderRequestNotSubmittedError("This Omni route supports a prompt and an optional image reference.");
  }
  const images = input.referenceImageUrls?.length ? input.referenceImageUrls : input.referenceImageUrl ? [input.referenceImageUrl] : [];
  if (images.length > 1 || images.some(url => !isHttpsUrl(url))) {
    throw new ProviderRequestNotSubmittedError("Choose at most one HTTPS image reference for this Omni route.");
  }
  return {
    model: OPENROUTER_OMNI_MODEL,
    prompt,
    duration: input.durationSeconds,
    resolution: input.resolution,
    aspect_ratio: input.aspectRatio,
    generate_audio: true,
    ...(images.length ? { input_references: [{ type: "image_url", image_url: { url: images[0] } }] } : {}),
  };
}

export function generateOpenRouterOmniVideoBuffer(input: OmniVideoInput & OpenRouterVideoOperation, options: OpenRouterVideoClientOptions = {}) {
  return generateOpenRouterVideoBuffer(input, {
    buildRequest: () => buildOpenRouterOmniRequest(input),
    // Audio-inclusive prices published by the OpenRouter video catalog.
    estimatedCostUsd: () => (input.resolution === "720p" ? 0.10136 : 0.15204) * input.durationSeconds,
  }, options);
}

function isHttpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
