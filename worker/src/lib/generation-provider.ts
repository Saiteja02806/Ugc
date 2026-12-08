import { createHash } from "node:crypto";

import { RetryableJobError } from "../retryable-job-error.ts";
import { isProviderBalanceFailure } from "./provider-balance.ts";
import type { SupabaseJobStore } from "./supabase.js";

export class ProviderRequestNotSubmittedError extends Error {
  readonly retryable: boolean;
  readonly code: string;

  constructor(message: string, params?: { cause?: unknown; code?: string; retryable?: boolean }) {
    super(message, { cause: params?.cause });
    this.name = "ProviderRequestNotSubmittedError";
    this.retryable = params?.retryable ?? false;
    const explicitCode = params?.code?.trim();
    this.code =
      explicitCode ||
      (this.retryable ? "request_not_submitted_retryable" : "request_not_submitted");
  }
}

export class ProviderOperationTerminalError extends Error {
  readonly code: "PROVIDER_CONTENT_MODERATION" | "provider_operation_failed";
  readonly details: unknown;

  constructor(message: string, details?: unknown) {
    super(message, { cause: details });
    const failureCode = details && typeof details === "object" && "failureCode" in details
      ? details.failureCode : null;
    this.code = typeof failureCode === "string" &&
      /^(?:INPUT_PREPROCESSING\.SAFETY\.|SAFETY\.)/i.test(failureCode)
      ? "PROVIDER_CONTENT_MODERATION" : "provider_operation_failed";
    this.details = details;
    this.name = "ProviderOperationTerminalError";
  }
}

export class ProviderOperationPollingError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ProviderOperationPollingError";
  }
}

/** The provider finished; recovery must collect that task, never submit again. */
export class ProviderOutputCollectionError extends RetryableJobError {
  constructor(reason: "missing_output" | "untrusted_output_url" | "download_failed") {
    const messages = {
      missing_output: "The provider completed the video but returned no output link.",
      untrusted_output_url: "The provider completed the video but its output link was not accepted.",
      download_failed: "The provider completed the video but its output could not be downloaded.",
    };
    super(messages[reason], { code: "PROVIDER_OUTPUT_COLLECTION_FAILED", retryAfterSeconds: 30 });
    this.name = "ProviderOutputCollectionError";
  }
}

export class ProviderSubmissionUncertainError extends Error {
  readonly code = "provider_submission_uncertain";

  constructor(reason?: string) {
    super(
      reason ?? "The provider may have accepted this generation, so it was stopped instead of submitting a duplicate paid request.",
    );
    this.name = "ProviderSubmissionUncertainError";
  }
}

/** Received image response diagnostics. An incomplete response remains ambiguous; no automatic paid retry. */
export class ProviderImageResponseError extends Error {
  readonly code = "provider_image_missing";
  constructor(public completed: boolean, public finishReason: string | null, public requestId: string | null) {
    super(completed
      ? `The image provider returned a completed response without an image${finishReason === "content_filter" ? " (content filter)" : ""}. No usable image was returned. [finish=${finishReason}; request=${requestId ?? "unavailable"}]`
      : `The image provider returned no image and did not confirm a completed result. This request will not be submitted again automatically. [finish=${finishReason ?? "unknown"}; request=${requestId ?? "unavailable"}]`);
    this.name = "ProviderImageResponseError";
  }
}

export class ProviderInsufficientCreditsError extends Error {
  readonly code = "PROVIDER_INSUFFICIENT_CREDITS";

  constructor(cause: unknown) {
    super("The generation provider's credit balance is too low. Contact support before starting a new generation.", { cause });
    this.name = "ProviderInsufficientCreditsError";
  }
}

export function createGenerationRequestFingerprint(value: unknown) {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

export function assertProviderOperationCanContinue(params: {
  operation: {
    provider_operation_id: string | null;
    status: string;
  };
  shouldSubmit: boolean;
}) {
  if (params.shouldSubmit) {
    return "submit" as const;
  }

  if (
    params.operation.provider_operation_id &&
    ["submitted", "provider_succeeded", "output_persisted"].includes(
      params.operation.status,
    )
  ) {
    return "resume" as const;
  }

  throw new ProviderSubmissionUncertainError();
}

export async function persistProviderSubmissionFailure(params: {
  error: unknown;
  jobId: string;
  operationKey: string;
  store: SupabaseJobStore;
}): Promise<never> {
  const message = getErrorMessage(params.error);
  const rejection = classifySubmissionFailure(params.error);

  if (rejection !== "uncertain") {
    const retryAllowed = rejection === "retryable_rejection";
    await params.store.markGenerationProviderFailed({
      errorCode: getErrorCode(params.error),
      errorMessage: message,
      jobId: params.jobId,
      operationKey: params.operationKey,
      retryAllowed,
    });

    if (retryAllowed) {
      throw new RetryableJobError(
        "The generation provider temporarily rejected the request.",
        {
          code: "provider_submission_rejected",
          retryAfterSeconds: getRetryAfterSeconds(params.error),
        },
      );
    }

    if (isProviderBalanceFailure(getStringErrorField(params.error, "code"), message)) {
      throw new ProviderInsufficientCreditsError(params.error);
    }

    throw params.error instanceof Error
      ? params.error
      : new Error("The generation provider rejected the request.");
  }

  await params.store.markGenerationProviderSubmissionUncertain({
    errorMessage: message,
    jobId: params.jobId,
    operationKey: params.operationKey,
  });
  throw new ProviderSubmissionUncertainError(params.error instanceof ProviderImageResponseError ? params.error.message : undefined);
}

export function toProviderPollingRetry(error: unknown): RetryableJobError {
  if (error instanceof RetryableJobError) {
    return error;
  }

  if (
    error instanceof ProviderInsufficientCreditsError ||
    error instanceof ProviderOperationTerminalError
  ) {
    throw error;
  }

  const status = getNumericErrorField(error, "status", "statusCode");
  if (
    status === 402 ||
    isProviderBalanceFailure(getStringErrorField(error, "code"), getErrorMessage(error))
  ) {
    throw new ProviderInsufficientCreditsError(error);
  }

  if (
    status !== null &&
    (status === 400 || status === 401 || status === 403 || status === 404)
  ) {
    throw new ProviderOperationTerminalError(getErrorMessage(error), {
      failureCode: "POLLING_PERMANENT_ERROR",
    });
  }

  return new RetryableJobError(
    "The saved provider generation is still being recovered.",
    {
      code: "provider_operation_pending",
      retryAfterSeconds: getRetryAfterSeconds(error),
    },
  );
}

function classifySubmissionFailure(error: unknown) {
  if (error instanceof ProviderImageResponseError) return error.completed ? "permanent_rejection" : "uncertain";
  if (isProviderBalanceFailure(getStringErrorField(error, "code"), getErrorMessage(error))) {
    return "permanent_rejection";
  }
  if (error instanceof ProviderRequestNotSubmittedError) {
    return error.retryable ? "retryable_rejection" : "permanent_rejection";
  }

  // Some SDK versions expose a provider validation failure only as a message,
  // without the HTTP 400 status. This is still known to be pre-submission: no
  // paid provider operation could have been created, so it must not become an
  // ambiguous submission that blocks recovery.
  if (isKnownPermanentProviderConfigurationError(error)) {
    return "permanent_rejection";
  }

  const status = getNumericErrorField(error, "status", "statusCode");

  if (status === 429) {
    return "retryable_rejection";
  }

  if (status !== null && status >= 400 && status < 500 && status !== 408) {
    return "permanent_rejection";
  }

  return "uncertain";
}

function getRetryAfterSeconds(error: unknown) {
  const seconds = getNumericErrorField(error, "retryAfterSeconds");

  if (seconds !== null && seconds > 0) {
    return Math.min(seconds, 43_200);
  }

  return 30;
}

function getErrorCode(error: unknown) {
  if (isProviderBalanceFailure(getStringErrorField(error, "code"), getErrorMessage(error))) {
    return "PROVIDER_INSUFFICIENT_CREDITS";
  }
  if (error instanceof ProviderRequestNotSubmittedError) {
    const normalized = error.code
      .trim()
      .replace(/[^A-Za-z0-9_-]+/g, "_")
      .slice(0, 120);
    return (
      normalized ||
      (error.retryable ? "request_not_submitted_retryable" : "request_not_submitted")
    );
  }

  if (isKnownPermanentProviderConfigurationError(error)) {
    return "provider_configuration_invalid";
  }

  const code = getStringErrorField(error, "code");
  const status = getNumericErrorField(error, "status", "statusCode");

  return (code || (status ? `http_${status}` : "provider_rejected"))
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .slice(0, 120);
}

function isKnownPermanentProviderConfigurationError(error: unknown) {
  const message = getErrorMessage(error);
  return /\bgenerateaudio parameter is only supported in gemini enterprise agent platform mode, not in gemini developer api mode\b/iu.test(message);
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : getStringErrorField(error, "message") ?? String(error);
}

function getNumericErrorField(error: unknown, ...fields: string[]) {
  if (!error || typeof error !== "object") {
    return null;
  }

  const record = error as Record<string, unknown>;

  for (const field of fields) {
    const value = record[field];

    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
  }

  return null;
}

function getStringErrorField(error: unknown, field: string) {
  if (!error || typeof error !== "object") {
    return null;
  }

  const value = (error as Record<string, unknown>)[field];

  return typeof value === "string" ? value : null;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, child]) => child !== undefined)
      .sort(([left], [right]) => left.localeCompare(right));

    return `{${entries
      .map(
        ([key, child]) =>
          `${JSON.stringify(key)}:${stableStringify(child)}`,
      )
      .join(",")}}`;
  }

  return JSON.stringify(value) ?? "null";
}
