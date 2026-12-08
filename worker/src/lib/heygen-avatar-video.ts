import {
  ProviderInsufficientCreditsError,
  ProviderOperationPollingError,
  ProviderOperationTerminalError,
  ProviderOutputCollectionError,
  ProviderRequestNotSubmittedError,
} from "./generation-provider.js";
import {
  DEFAULT_AVATAR_6_PROMPT,
  type Avatar6MotionExpressiveness,
} from "./openrouter-avatar-video.js";
import {
  assertSafeOpenRouterRedirectUrl,
  downloadOpenRouterVideoContent,
} from "./openrouter-video.js";
import { isProviderBalanceFailure } from "./provider-balance.js";
import { getRequiredProviderEnv } from "./provider-env.js";

const API_ROOT = "https://api.heygen.com/v3";
const MAX_PROMPT_LENGTH = 1_200;
const MAX_MEDIA_URL_LENGTH = 8_192;
const DEFAULT_POLL_INTERVAL_MS = 5_000;
const DEFAULT_POLL_TIMEOUT_MS = 18 * 60_000;
const REQUEST_TIMEOUT_MS = 60_000;

export const HEYGEN_AVATAR_6_TURBO_MODEL = "heygen-avatar-6-turbo";
export const HEYGEN_AVATAR_6_1080P_COST_PER_SECOND_USD = 0.05;
export const HEYGEN_AVATAR_6_2K_COST_PER_SECOND_USD = 0.0875;

export type HeyGenV3MotionExpressiveness = "default" | "less";

export type HeyGenAvatar6Input = {
  imageUrl: string;
  audioUrl: string;
  durationSeconds: number;
  prompt?: string;
  resolution?: "1080p" | "2K";
  motionExpressiveness?: Avatar6MotionExpressiveness;
};

export type HeyGenVideoOperation = {
  onOperationCreated: (id: string) => Promise<void>;
  onOperationSucceeded: (
    id: string,
    outputUrl?: string,
    usage?: { costUsd?: number; generationId?: string },
  ) => Promise<void>;
  providerOperationId?: string;
  providerOutputUrl?: string;
};

export type HeyGenVideoClientOptions = {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  pollIntervalMs?: number;
  timeoutMs?: number;
};

export class HeyGenApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "HeyGenApiError";
  }
}

/**
 * Direct HeyGen v3 `/models/avatars` only accepts `"default"` or `"less"` for
 * `motion_expressiveness`. Map internal `"low"` to `"less"` and `"medium"` / `"high"`
 * to `"default"`.
 */
export function mapExpressivenessToHeyGenV3(
  value?: Avatar6MotionExpressiveness,
): HeyGenV3MotionExpressiveness {
  return value === "low" ? "less" : "default";
}

export function estimateHeyGenAvatar6CostUsd(
  durationSeconds: number,
  resolution: "1080p" | "2K" = "1080p",
): number {
  const safeSeconds = Math.max(1, Number.isFinite(durationSeconds) ? durationSeconds : 1);
  const perSecond =
    resolution === "2K"
      ? HEYGEN_AVATAR_6_2K_COST_PER_SECOND_USD
      : HEYGEN_AVATAR_6_1080P_COST_PER_SECOND_USD;
  return Math.round(safeSeconds * perSecond * 10_000) / 10_000;
}

function validateHttpsMediaUrl(value: string, label: string): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed || trimmed.length > MAX_MEDIA_URL_LENGTH) {
    throw new ProviderRequestNotSubmittedError(
      `Direct HeyGen Avatar 6 requires a valid HTTPS ${label} URL.`,
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ProviderRequestNotSubmittedError(
      `Direct HeyGen Avatar 6 requires a valid HTTPS ${label} URL.`,
    );
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new ProviderRequestNotSubmittedError(
      `Direct HeyGen Avatar 6 requires a valid HTTPS ${label} URL without embedded credentials.`,
    );
  }
  return trimmed;
}

export function buildHeyGenAvatar6Request(input: HeyGenAvatar6Input) {
  const imageUrl = validateHttpsMediaUrl(input.imageUrl, "portrait image");
  const audioUrl = validateHttpsMediaUrl(input.audioUrl, "audio");
  if (
    !Number.isFinite(input.durationSeconds) ||
    input.durationSeconds <= 0 ||
    input.durationSeconds > 120
  ) {
    throw new ProviderRequestNotSubmittedError(
      "Avatar 6 audio duration must be between 0.1 and 120 seconds.",
    );
  }
  // HeyGen v3 schema uses lowercase "2k" (distinct from OpenRouter's uppercase "2K").
  const resolution: "1080p" | "2k" = input.resolution === "2K" ? "2k" : "1080p";
  const motionPrompt = (input.prompt?.trim() || DEFAULT_AVATAR_6_PROMPT).slice(
    0,
    MAX_PROMPT_LENGTH,
  );
  const motionExpressiveness = mapExpressivenessToHeyGenV3(input.motionExpressiveness);

  return {
    model: HEYGEN_AVATAR_6_TURBO_MODEL,
    reference_images: [
      {
        type: "url" as const,
        url: imageUrl,
      },
    ],
    audio: {
      type: "url" as const,
      url: audioUrl,
    },
    resolution,
    motion_prompt: motionPrompt,
    motion_expressiveness: motionExpressiveness,
  };
}

/**
 * Generates an Avatar 6 Turbo clip directly through HeyGen's v3 Model API
 * (`POST /v3/models/avatars` -> poll `GET /v3/models/videos/{video_id}` -> download CDN video).
 *
 * - Submits POST at most once; callers persist `video_id` via `onOperationCreated` so retries poll by ID.
 * - Never forwards `x-api-key` to HeyGen CDN downloads and validates CDN URLs against SSRF rules.
 * - If a saved signed CDN URL (`providerOutputUrl`) has expired (`403`/`404`/`410`), falls back to
 *   re-polling `GET /v3/models/videos/{video_id}` to fetch a fresh download link.
 */
export async function generateHeyGenAvatar6VideoBuffer(
  input: HeyGenAvatar6Input & HeyGenVideoOperation,
  options: HeyGenVideoClientOptions = {},
): Promise<Buffer> {
  const apiKey = getRequiredProviderEnv("HEYGEN_API_KEY", {
    HEYGEN_API_KEY: options.apiKey ?? process.env.HEYGEN_API_KEY,
  });
  const fetchImpl = options.fetchImpl ?? fetch;
  const authHeaders = {
    Accept: "application/json",
    "x-api-key": apiKey,
  };

  let videoId = input.providerOperationId;

  if (!videoId) {
    const requestBody = buildHeyGenAvatar6Request(input);
    // Never automatically retry POST: a dropped response could still have created a billed video job.
    const submitted = await fetchHeyGenJson(
      `${API_ROOT}/models/avatars`,
      {
        method: "POST",
        headers: {
          ...authHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      },
      fetchImpl,
      apiKey,
    );
    const data = asRecord(submitted.data) ?? submitted;
    const rawId = typeof data.video_id === "string" ? data.video_id.trim() : "";
    if (!rawId || rawId.length > 4_096) {
      throw new Error("HeyGen accepted a response without a recoverable video job ID.");
    }
    videoId = rawId;
    await input.onOperationCreated(videoId);
  }

  const downloadFromHeyGenCdn = async (rawVideoUrl: string): Promise<Buffer> => {
    let safeUrl: URL;
    try {
      safeUrl = assertSafeOpenRouterRedirectUrl(rawVideoUrl, API_ROOT);
    } catch {
      throw new ProviderOutputCollectionError("untrusted_output_url");
    }
    // Intentionally omit `headers` so `x-api-key` is NEVER sent to CDN hosts.
    return await downloadOpenRouterVideoContent(safeUrl.toString(), {
      fetchImpl,
      apiKey,
    });
  };

  if (input.providerOutputUrl) {
    try {
      return await downloadFromHeyGenCdn(input.providerOutputUrl);
    } catch (error) {
      if (!isExpiredDownloadUrlError(error)) {
        throw error;
      }
      // Signed HeyGen CDN link expired between attempts; fall through to re-poll for a fresh URL.
    }
  }

  const statusUrl = `${API_ROOT}/models/videos/${encodeURIComponent(videoId)}`;
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const deadline = Date.now() + (options.timeoutMs ?? DEFAULT_POLL_TIMEOUT_MS);

  while (true) {
    const payload = await fetchHeyGenJson(statusUrl, { headers: authHeaders }, fetchImpl, apiKey);
    const data = asRecord(payload.data) ?? payload;
    const status = typeof data.status === "string" ? data.status.trim().toLowerCase() : "";

    if (status === "completed") {
      const videoUrl =
        typeof data.video_url === "string" && data.video_url.trim()
          ? data.video_url.trim()
          : typeof payload.video_url === "string" && payload.video_url.trim()
            ? payload.video_url.trim()
            : "";
      if (!videoUrl) {
        throw new ProviderOutputCollectionError("missing_output");
      }
      try {
        assertSafeOpenRouterRedirectUrl(videoUrl, API_ROOT);
      } catch {
        throw new ProviderOutputCollectionError("untrusted_output_url");
      }
      const reportedDuration =
        typeof data.duration === "number" && Number.isFinite(data.duration) && data.duration > 0
          ? data.duration
          : input.durationSeconds;
      await input.onOperationSucceeded(videoId, videoUrl, {
        costUsd: estimateHeyGenAvatar6CostUsd(reportedDuration, input.resolution ?? "1080p"),
        generationId: videoId,
      });
      return await downloadFromHeyGenCdn(videoUrl);
    }

    if (["failed", "cancelled", "canceled", "expired"].includes(status)) {
      const errorObj = asRecord(data.error) ?? asRecord(payload.error);
      const failureCode =
        readString(data.failure_code) ??
        readString(errorObj?.code) ??
        readString(payload.code) ??
        null;
      const rawMessage =
        readString(data.failure_message) ??
        (typeof data.error === "string" && data.error.trim() ? data.error.trim() : null) ??
        readString(errorObj?.message) ??
        readString(errorObj?.detail) ??
        (typeof payload.error === "string" && payload.error.trim() ? payload.error.trim() : null) ??
        `HeyGen video generation ${status}.`;
      const message = redact(rawMessage, apiKey);
      if (isProviderBalanceFailure(failureCode, message)) {
        throw new ProviderInsufficientCreditsError(message);
      }
      const moderated = /moderation|content[ _-]*policy|safety|policy[ _-]*violation|nsfw|deepfake|prohibited/i.test(
        `${failureCode ?? ""} ${message}`,
      );
      throw new ProviderOperationTerminalError(message, {
        failureCode: moderated ? "SAFETY.HEYGEN" : "HEYGEN.GENERATION_FAILED",
      });
    }

    if (["pending", "waiting", "processing", "in_progress", "queued"].includes(status)) {
      if (Date.now() >= deadline) {
        throw new ProviderOperationPollingError(
          "The saved HeyGen video is still rendering and will be checked again.",
        );
      }
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      continue;
    }

    throw new ProviderOperationPollingError("HeyGen returned an unrecognized saved-job status.");
  }
}

async function fetchHeyGenJson(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
  apiKey: string,
): Promise<Record<string, unknown>> {
  const response = await fetchImpl(url, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await response.text().catch(() => "");
  const body = parseJsonRecord(text);

  if (!response.ok) {
    const errorObj = asRecord(body?.error) ?? asRecord(asRecord(body?.data)?.error);
    const rawCode =
      readString(errorObj?.code) ??
      readString(body?.code) ??
      readString(asRecord(body?.data)?.failure_code) ??
      undefined;
    const rawMessage =
      readString(errorObj?.message) ??
      readString(errorObj?.detail) ??
      (typeof body?.error === "string" && body.error.trim() ? body.error.trim() : null) ??
      readString(body?.message) ??
      readString(body?.detail) ??
      (text.trim() ? text.trim().slice(0, 400) : null) ??
      `HeyGen request failed (${response.status}).`;
    const message = redact(rawMessage, apiKey);
    const isBalance =
      response.status === 402 || isProviderBalanceFailure(rawCode, message);
    const code = isBalance
      ? "insufficient_credits"
      : [400, 401, 403, 404, 422].includes(response.status)
        ? `heygen_http_${response.status}`
        : rawCode || `heygen_http_${response.status}`;
    const retryAfterSeconds =
      response.status === 429 ? parseRetryAfterHeader(response.headers.get("retry-after")) : undefined;
    throw new HeyGenApiError(message, response.status, code, retryAfterSeconds);
  }

  if (!body) {
    throw new Error("HeyGen returned an unreadable video response.");
  }
  return body;
}

function parseRetryAfterHeader(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d+)?$/u.test(trimmed)) return undefined;
  const seconds = Math.ceil(Number(trimmed));
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return Math.max(5, Math.min(300, seconds));
}

function isExpiredDownloadUrlError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /Could not download source video:\s*(?:403|404|410)\b/i.test(error.message)
  );
}

function parseJsonRecord(text: string): Record<string, unknown> | null {
  if (!text.trim()) return null;
  try {
    return asRecord(JSON.parse(text));
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function redact(message: string, apiKey: string): string {
  return apiKey ? message.replaceAll(apiKey, "[redacted]") : message;
}
