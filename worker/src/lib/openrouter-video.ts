import { isIP } from "node:net";
import {
  ProviderInsufficientCreditsError,
  ProviderOperationPollingError,
  ProviderOperationTerminalError,
  ProviderRequestNotSubmittedError,
} from "./generation-provider.js";
import { isProviderBalanceFailure } from "./provider-balance.js";
import { getRequiredProviderEnv } from "./provider-env.js";

const API_ROOT = "https://openrouter.ai/api/v1";
const DEFAULT_DOWNLOAD_TIMEOUT_MS = 120_000;
const DEFAULT_DOWNLOAD_MAX_BYTES = 500 * 1024 * 1024;
const MAX_CONTENT_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const ACCEPTED_VIDEO_CONTENT_TYPES = ["video/", "application/octet-stream", "binary/octet-stream"];
export type OpenRouterVideoOperation = {
  onOperationCreated: (id: string) => Promise<void>;
  onOperationSucceeded: (id: string, outputUrl?: string, usage?: { costUsd?: number; generationId?: string }) => Promise<void>;
  providerOperationId?: string;
  providerOutputUrl?: string;
};
export type OpenRouterVideoClientOptions = {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  pollIntervalMs?: number;
  timeoutMs?: number;
};

export async function generateOpenRouterVideoBuffer(
  input: OpenRouterVideoOperation,
  adapter: { buildRequest: () => Record<string, unknown>; estimatedCostUsd: () => number },
  options: OpenRouterVideoClientOptions = {},
) {
  const apiKey = getRequiredProviderEnv("OPENROUTER_API_KEY", {
    OPENROUTER_API_KEY: options.apiKey ?? process.env.OPENROUTER_API_KEY,
  });
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers = { Authorization: `Bearer ${apiKey}` };
  let id = input.providerOperationId;

  if (!id) {
    const request = adapter.buildRequest();
    // Reads happen before a paid submission. Their failures are safe to retry.
    try {
      const key = asRecord((await fetchJson(`${API_ROOT}/key`, { headers }, fetchImpl, apiKey)).data);
      if (!key || key.is_management_key === true) {
        throw new ProviderRequestNotSubmittedError("Configure a regular OpenRouter inference API key.");
      }
      // Each model supplies its own conservative estimate before a paid POST.
      const estimatedCost = adapter.estimatedCostUsd();
      if (typeof key.limit_remaining === "number" && key.limit_remaining < estimatedCost) {
        throw new ProviderRequestNotSubmittedError("The OpenRouter API key has insufficient remaining spending allowance for this video.");
      }
    } catch (error) {
      throw new ProviderRequestNotSubmittedError(
        error instanceof Error ? error.message : "Could not validate the OpenRouter API key.",
        { cause: error, retryable: !(error instanceof ProviderRequestNotSubmittedError) && (!(error instanceof OpenRouterApiError) || error.status === 429 || error.status >= 500) },
      );
    }

    // Never automatically retry a POST: a lost response may still mean a paid job exists.
    const submitted = await fetchJson(`${API_ROOT}/videos`, {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(request),
    }, fetchImpl, apiKey);
    if (typeof submitted.id !== "string" || !submitted.id.trim() || submitted.id.length > 4096) {
      throw new Error("OpenRouter accepted a response without a recoverable video job ID.");
    }
    id = submitted.id;
    await input.onOperationCreated(id);
  }

  // Build our own same-origin URL. Provider URLs and redirects must never receive our key.
  const jobUrl = `${API_ROOT}/videos/${encodeURIComponent(id)}`;
  const contentUrl = `${jobUrl}/content?index=0`;
  if (!input.providerOutputUrl) {
    const deadline = Date.now() + (options.timeoutMs ?? 20 * 60_000);
    while (true) {
      const job = await fetchJson(jobUrl, { headers }, fetchImpl, apiKey);
      if (job.status === "completed") {
        const usage = asRecord(job.usage);
        await input.onOperationSucceeded(id, contentUrl, {
          ...(typeof usage?.cost === "number" && Number.isFinite(usage.cost) && usage.cost >= 0 ? { costUsd: usage.cost } : {}),
          ...(typeof job.generation_id === "string" ? { generationId: job.generation_id } : {}),
        });
        break;
      }
      if (["failed", "cancelled", "expired"].includes(String(job.status))) {
        const error = asRecord(job.error);
        const message = redact(
          typeof job.error === "string" ? job.error : typeof error?.message === "string" ? error.message : `OpenRouter video generation ${job.status}.`, apiKey,
        );
        const errorCode = typeof error?.code === "string" ? error.code : null;
        if (isProviderBalanceFailure(errorCode, message)) {
          throw new ProviderInsufficientCreditsError(message);
        }
        const moderated = /moderation|content[ _-]*policy|safety|policy[ _-]*violation/i.test(`${error?.code ?? ""} ${message}`);
        throw new ProviderOperationTerminalError(message, { failureCode: moderated ? "SAFETY.OPENROUTER" : "OPENROUTER.GENERATION_FAILED" });
      }
      if (job.status !== "pending" && job.status !== "in_progress") {
        throw new ProviderOperationPollingError("OpenRouter returned an unrecognized saved-job status.");
      }
      if (Date.now() >= deadline) {
        throw new ProviderOperationPollingError("The saved OpenRouter video is still rendering and will be checked again.");
      }
      await new Promise((resolve) => setTimeout(resolve, options.pollIntervalMs ?? 30_000));
    }
  }
  return downloadOpenRouterVideoContent(contentUrl, { headers, fetchImpl, apiKey });
}

class OpenRouterApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((segment) => Number(segment));
  if (parts.length !== 4 || parts.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return true;
  }
  const [a, b, c] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  return false;
}

function expandIpv6Groups(ip: string): number[] | null {
  let normalized = ip.toLowerCase();
  const zoneIdx = normalized.indexOf("%");
  if (zoneIdx >= 0) normalized = normalized.slice(0, zoneIdx);

  const lastColon = normalized.lastIndexOf(":");
  if (lastColon >= 0 && normalized.slice(lastColon + 1).includes(".")) {
    const ipv4Tail = normalized.slice(lastColon + 1);
    const octets = ipv4Tail.split(".").map((segment) => Number(segment));
    if (octets.length !== 4 || octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) {
      return null;
    }
    const hi = ((octets[0]! << 8) | octets[1]!).toString(16);
    const lo = ((octets[2]! << 8) | octets[3]!).toString(16);
    normalized = `${normalized.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = normalized.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = halves.length === 2 ? 8 - (left.length + right.length) : 0;
  if (missing < 0 || (halves.length === 1 && left.length !== 8)) return null;

  const groups = [...left, ...new Array<string>(missing).fill("0"), ...right];
  if (groups.length !== 8) return null;
  const parsed = groups.map((group) => Number.parseInt(group, 16));
  if (parsed.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff)) return null;
  return parsed;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const groups = expandIpv6Groups(ip);
  if (!groups) return true;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups as [number, number, number, number, number, number, number, number];
  const allZeroPrefix = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0;
  // Unspecified (::) and loopback (::1)
  if (allZeroPrefix && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)) return true;
  // IPv4-mapped (::ffff:0:0/96), IPv4-compatible (::/96), or NAT64 (64:ff9b::/96)
  if (
    (allZeroPrefix && (g5 === 0xffff || g5 === 0)) ||
    (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0)
  ) {
    const ipv4 = `${(g6 >> 8) & 0xff}.${g6 & 0xff}.${(g7 >> 8) & 0xff}.${g7 & 0xff}`;
    return isPrivateOrReservedIpv4(ipv4);
  }
  // Unique local (fc00::/7), link-local (fe80::/10), deprecated site-local (fec0::/10), multicast (ff00::/8)
  if ((g0 & 0xfe00) === 0xfc00) return true;
  if ((g0 & 0xffc0) === 0xfe80) return true;
  if ((g0 & 0xffc0) === 0xfec0) return true;
  if ((g0 & 0xff00) === 0xff00) return true;
  // Documentation range (2001:db8::/32)
  if (g0 === 0x2001 && g1 === 0x0db8) return true;
  return false;
}

/** Validates an OpenRouter video redirect destination: HTTPS only, no credentials, no loopback/private/metadata/internal hosts. */
export function assertSafeOpenRouterRedirectUrl(target: string, baseUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(target, baseUrl);
  } catch {
    throw new Error("OpenRouter video download redirect URL is invalid.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("OpenRouter video download redirect must use HTTPS.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("OpenRouter video download redirect must not include credentials.");
  }
  const host = parsed.hostname.toLowerCase().replace(/\.+$/u, "");
  const unbracketed = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (!unbracketed) {
    throw new Error("OpenRouter video download redirect host is missing.");
  }
  if (
    unbracketed === "localhost" ||
    unbracketed.endsWith(".localhost") ||
    unbracketed.endsWith(".local") ||
    unbracketed.endsWith(".internal") ||
    unbracketed.endsWith(".localdomain") ||
    unbracketed === "metadata" ||
    unbracketed === "instance-data"
  ) {
    throw new Error("OpenRouter video download redirect target host is blocked.");
  }
  const ipVersion = isIP(unbracketed);
  if (ipVersion === 4 && isPrivateOrReservedIpv4(unbracketed)) {
    throw new Error("OpenRouter video download redirect target IP is blocked.");
  }
  if (ipVersion === 6 && isPrivateOrReservedIpv6(unbracketed)) {
    throw new Error("OpenRouter video download redirect target IP is blocked.");
  }
  return parsed;
}

function isFetchRedirectError(error: unknown): boolean {
  const messages: string[] = [];
  if (error instanceof Error) {
    messages.push(error.message);
    const cause = (error as { cause?: unknown }).cause;
    if (cause instanceof Error) {
      messages.push(cause.message);
    } else if (typeof cause === "string") {
      messages.push(cause);
    }
  }
  return messages.some((msg) => /unexpected redirect|redirect mode|redirect/i.test(msg));
}

async function readBoundedResponseBuffer(response: Response, maxBytes: number): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) {
      throw new Error("Source video is too large to render.");
    }
    return buffer;
  }
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        throw new Error("Source video is too large to render.");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, totalBytes);
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/**
 * Downloads OpenRouter `/videos/{id}/content` with safe manual HTTPS redirect following (max 5 hops):
 * - Starts with `redirect: "error"` on hop 0 and switches to `redirect: "manual"` if the endpoint redirects.
 * - Blocks non-HTTPS and loopback/private/link-local/metadata/internal SSRF targets.
 * - Strips `Authorization` permanently whenever redirecting to a different origin so the API key never leaks.
 * - Enforces HTTP status, accepted video content-types, and bounded byte limits.
 */
export async function downloadOpenRouterVideoContent(
  url: string,
  options: {
    headers?: Record<string, string>;
    fetchImpl?: typeof fetch;
    maxBytes?: number;
    timeoutMs?: number;
    apiKey?: string;
  } = {},
): Promise<Buffer> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxBytes = options.maxBytes ?? DEFAULT_DOWNLOAD_MAX_BYTES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS;
  const apiKey = options.apiKey ?? "";

  let currentUrl = new URL(url);
  if (currentUrl.protocol !== "https:") {
    throw new Error("Only https video URLs are supported.");
  }
  const initialOrigin = currentUrl.origin;
  let allowAuthHeaders = true;

  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    let response: Response | null = null;

    for (let hops = 0; hops <= MAX_CONTENT_REDIRECTS; hops += 1) {
      const requestHeaders = allowAuthHeaders ? options.headers : undefined;
      const init: RequestInit = {
        signal: controller.signal,
        ...(requestHeaders ? { headers: requestHeaders } : {}),
        redirect: hops === 0 ? "error" : "manual",
      };

      let res: Response;
      try {
        res = await fetchImpl(currentUrl, init);
      } catch (error) {
        if (hops === 0 && isFetchRedirectError(error)) {
          res = await fetchImpl(currentUrl, { ...init, redirect: "manual" });
        } else {
          throw error;
        }
      }

      if (REDIRECT_STATUSES.has(res.status)) {
        const location = res.headers.get("location");
        await res.body?.cancel().catch(() => undefined);
        if (hops >= MAX_CONTENT_REDIRECTS) {
          throw new Error("OpenRouter video download exceeded maximum redirects.");
        }
        if (!location?.trim()) {
          throw new Error(`OpenRouter video download returned redirect (${res.status}) without a Location header.`);
        }
        const nextUrl = assertSafeOpenRouterRedirectUrl(location.trim(), currentUrl.toString());
        allowAuthHeaders = allowAuthHeaders && nextUrl.origin === initialOrigin;
        currentUrl = nextUrl;
        continue;
      }

      response = res;
      break;
    }

    if (!response) {
      throw new Error("OpenRouter video download exceeded maximum redirects.");
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      const statusText = apiKey ? redact(response.statusText, apiKey) : response.statusText;
      throw new Error(`Could not download source video: ${response.status} ${statusText}`.trim());
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType) {
      const normalizedContentType = contentType.toLowerCase();
      const accepted = ACCEPTED_VIDEO_CONTENT_TYPES.some((candidate) =>
        normalizedContentType.includes(candidate),
      );
      if (!accepted) {
        await response.body?.cancel().catch(() => undefined);
        throw new Error(`Source URL did not return video. Got ${contentType}.`);
      }
    }

    const contentLength = Number(response.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error("Source video is too large to render.");
    }

    return await readBoundedResponseBuffer(response, maxBytes);
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJson(url: string, init: RequestInit, fetchImpl: typeof fetch, apiKey: string) {
  const response = await fetchImpl(url, { ...init, redirect: "error", signal: AbortSignal.timeout(60_000) });
  const body = asRecord(await response.json().catch(() => null));
  if (!response.ok) {
    const error = asRecord(body?.error);
    const message = typeof error?.message === "string" ? error.message : typeof body?.error === "string" ? body.error : `OpenRouter request failed (${response.status}).`;
    const code = response.status === 402 ? "insufficient_credits" : typeof error?.code === "string" ? error.code : undefined;
    throw new OpenRouterApiError(redact(message, apiKey), response.status, code);
  }
  if (!body) throw new Error("OpenRouter returned an unreadable video response.");
  return body;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function redact(message: string, apiKey: string) { return message.replaceAll(apiKey, "[redacted]"); }
