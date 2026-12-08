import assert from "node:assert/strict";
import test from "node:test";

import { RetryableJobError } from "../retryable-job-error.js";
import {
  assertProviderOperationCanContinue,
  createGenerationRequestFingerprint,
  persistProviderSubmissionFailure,
  ProviderOperationTerminalError,
  ProviderInsufficientCreditsError,
  ProviderRequestNotSubmittedError,
  ProviderSubmissionUncertainError,
  ProviderOutputCollectionError,
  ProviderImageResponseError,
  toProviderPollingRetry,
} from "./generation-provider.js";
import { isProviderBalanceFailure } from "./provider-balance.js";
import type { SupabaseJobStore } from "./supabase.js";

test("completed-output collection failures retain their safe reason through retry wrapping", () => {
  for (const reason of ["missing_output", "untrusted_output_url", "download_failed"] as const) {
    const error = new ProviderOutputCollectionError(reason);
    assert.equal(toProviderPollingRetry(error), error);
    assert.equal(error.code, "PROVIDER_OUTPUT_COLLECTION_FAILED");
    assert.match(error.message, /provider completed the video/);
    assert.equal(error.retryAfterSeconds, 30);
  }
  const unknown = toProviderPollingRetry(new Error("private signed URL"));
  assert.equal(unknown.code, "provider_operation_pending");
  assert.doesNotMatch(unknown.message, /private/);
});

test("terminal provider failures carry a structured code for durable job reporting", () => {
  for (const failureCode of ["INPUT_PREPROCESSING.SAFETY.THIRD_PARTY", "INPUT_PREPROCESSING.SAFETY.TEXT", "SAFETY.INPUT.IMAGE", "SAFETY.OUTPUT.TEXT"]) {
    const details = { failureCode, failure: "private provider diagnostics" };
    const error = new ProviderOperationTerminalError("Runway task failed: content moderation", details);
    assert.equal(error.code, "PROVIDER_CONTENT_MODERATION");
    assert.equal(error.details, details);
  }
  for (const details of [undefined, null, { failureCode: "INPUT_PREPROCESSING.INTERNAL" }, { failureCode: "THIRD_PARTY.UNAVAILABLE" }, { failureCode: 123 }]) {
    assert.equal(new ProviderOperationTerminalError("Provider failed", details).code, "provider_operation_failed");
  }
});

test("uses a stable fingerprint for the same provider request", () => {
  assert.equal(
    createGenerationRequestFingerprint({ prompt: "hello", settings: { b: 2, a: 1 } }),
    createGenerationRequestFingerprint({ settings: { a: 1, b: 2 }, prompt: "hello" }),
  );
});

test("completed image response without output is terminal; incomplete response remains uncertain; neither can retry automatically", async () => {
  for (const completed of [true, false]) {
    const writes: { status: string; retryAllowed?: boolean; errorMessage: string }[] = [];
    const store = {
      markGenerationProviderFailed: async (p: Parameters<SupabaseJobStore["markGenerationProviderFailed"]>[0]) => { writes.push({ ...p, status: "failed" }); },
      markGenerationProviderSubmissionUncertain: async (p: Parameters<SupabaseJobStore["markGenerationProviderSubmissionUncertain"]>[0]) => { writes.push({ ...p, status: "uncertain" }); },
    } as unknown as SupabaseJobStore;
    const error = new ProviderImageResponseError(completed, completed ? "stop" : null, "gen-known");
    await assert.rejects(persistProviderSubmissionFailure({ error, store, jobId: "job", operationKey: "scene" }), caught => {
      assert(caught instanceof Error);
      assert.match(caught.message, /no image|without an image/);
      assert.equal(caught instanceof ProviderSubmissionUncertainError, !completed); return true;
    });
    assert.equal(writes[0].status, completed ? "failed" : "uncertain");
    assert.notEqual(writes[0].retryAllowed, true);
    assert.match(writes[0].errorMessage, /gen-known/);
  }
});

test("only a fresh reservation can submit a provider request", () => {
  assert.equal(
    assertProviderOperationCanContinue({
      operation: { provider_operation_id: null, status: "reserved" },
      shouldSubmit: true,
    }),
    "submit",
  );
  assert.equal(
    assertProviderOperationCanContinue({
      operation: { provider_operation_id: "task-1", status: "submitted" },
      shouldSubmit: false,
    }),
    "resume",
  );
  assert.throws(
    () =>
      assertProviderOperationCanContinue({
        operation: { provider_operation_id: null, status: "reserved" },
        shouldSubmit: false,
      }),
    ProviderSubmissionUncertainError,
  );
});

test("retries a provider rejection only after recording that no task was accepted", async () => {
  let retryAllowed: boolean | null = null;
  const store = {
    async markGenerationProviderFailed(params: { retryAllowed: boolean }) {
      retryAllowed = params.retryAllowed;
    },
  } as unknown as SupabaseJobStore;

  await assert.rejects(
    persistProviderSubmissionFailure({
      error: { message: "rate limited", status: 429 },
      jobId: "job-1",
      operationKey: "primary-runway",
      store,
    }),
    (error) =>
      error instanceof RetryableJobError &&
      error.code === "provider_submission_rejected",
  );
  assert.equal(retryAllowed, true);
});

test("does not resubmit when provider acceptance is uncertain", async () => {
  let uncertainWrites = 0;
  const store = {
    async markGenerationProviderSubmissionUncertain() {
      uncertainWrites += 1;
    },
  } as unknown as SupabaseJobStore;

  await assert.rejects(
    persistProviderSubmissionFailure({
      error: new Error("connection reset after request upload"),
      jobId: "job-1",
      operationKey: "openai-image",
      store,
    }),
    ProviderSubmissionUncertainError,
  );
  assert.equal(uncertainWrites, 1);
});

test("provider billing exhaustion is terminal even when returned as HTTP 429", async () => {
  for (const error of [
    Object.assign(new Error("429 You have no credits remaining. Add credits to continue. request-private"), { status: 429, code: "credit_balance_exhausted" }),
    { status: 429, code: "insufficient_quota", message: "private billing diagnostics" },
    { status: 429, code: "billing_hard_limit_reached", message: "private billing diagnostics" },
    new Error("429 You have no credits remaining. Add credits to continue."),
    new Error("Your credit balance is too low. request-private"),
    Object.assign(
      new Error("This request's maximum cost exceeds your available credits. Add credits, or request a shorter or lower-resolution video."),
      { status: 402, code: "insufficient_credits" },
    ),
    new Error("This request's maximum cost exceeds your available credits. Add credits, or request a shorter or lower-resolution video."),
    new Error("This request requires more credits, or fewer max_tokens."),
    new Error("The OpenRouter API key has insufficient remaining spending allowance for this video."),
    new Error("Insufficient credits. Add more using https://openrouter.ai/settings/credits"),
    Object.assign(
      new Error("Your account has 5 credits but this video requires 10 credits."),
      { status: 402, code: "insufficient_credit" },
    ),
    new Error("Your account has 5 credits but this video requires 10 credits."),
    { status: 402, code: "http_402", message: "OpenRouter cutout portrait generation failed with HTTP 402: request-private" },
  ]) {
    const failures: Array<{ errorCode: string; retryAllowed: boolean }> = [];
    let uncertainWrites = 0;
    const store = {
      async markGenerationProviderFailed(input: { errorCode: string; retryAllowed: boolean }) { failures.push(input); },
      async markGenerationProviderSubmissionUncertain() { uncertainWrites += 1; },
    } as unknown as SupabaseJobStore;
    await assert.rejects(persistProviderSubmissionFailure({ error, jobId: "job-billing", operationKey: "openai-image", store }),
      failure => failure instanceof ProviderInsufficientCreditsError && failure.code === "PROVIDER_INSUFFICIENT_CREDITS" &&
        !/request-private|private billing/.test(failure.message));
    assert.equal(failures.length, 1);
    assert.equal(failures[0].errorCode, "PROVIDER_INSUFFICIENT_CREDITS");
    assert.equal(failures[0].retryAllowed, false);
    assert.equal(uncertainWrites, 0);
  }
});

test("ordinary rate-limit rejections still retry without guessing from unrelated billing words", async () => {
  for (const message of ["Rate limit reached", "Request contains the words no credits remaining", "Billing status temporarily unavailable"]) {
    let retryAllowed = false;
    const store = { async markGenerationProviderFailed(input: { retryAllowed: boolean }) { retryAllowed = input.retryAllowed; } } as unknown as SupabaseJobStore;
    await assert.rejects(persistProviderSubmissionFailure({ error: { status: 429, code: "rate_limit_exceeded", message }, jobId: "job-rate", operationKey: "openai-image", store }),
      failure => failure instanceof RetryableJobError && failure.code === "provider_submission_rejected");
    assert.equal(retryAllowed, true);
  }
});

test("records a bare Gemini configuration validation error as not submitted", async () => {
  const failures: Array<{ errorCode: string; retryAllowed: boolean }> = [];
  let uncertainWrites = 0;
  const configurationError = new Error(
    "generateAudio parameter is only supported in Gemini Enterprise Agent Platform mode, not in Gemini Developer API mode.",
  );
  const store = {
    async markGenerationProviderFailed(params: { errorCode: string; retryAllowed: boolean }) {
      failures.push({ errorCode: params.errorCode, retryAllowed: params.retryAllowed });
    },
    async markGenerationProviderSubmissionUncertain() {
      uncertainWrites += 1;
    },
  } as unknown as SupabaseJobStore;

  await assert.rejects(
    persistProviderSubmissionFailure({
      error: configurationError,
      jobId: "job-1",
      operationKey: "primary-veo",
      store,
    }),
    configurationError,
  );
  assert.deepEqual(failures, [{
    errorCode: "provider_configuration_invalid",
    retryAllowed: false,
  }]);
  assert.equal(uncertainWrites, 0);
});

test("ProviderRequestNotSubmittedError exposes structured default and explicit codes while honoring balance checks first", async () => {
  assert.equal(new ProviderRequestNotSubmittedError("bad input").code, "request_not_submitted");
  assert.equal(
    new ProviderRequestNotSubmittedError("temporary", { retryable: true }).code,
    "request_not_submitted_retryable",
  );
  assert.equal(
    new ProviderRequestNotSubmittedError("missing key", { code: "PROVIDER_KEY_MISSING" }).code,
    "PROVIDER_KEY_MISSING",
  );

  // Explicit non-balance code is recorded by persistProviderSubmissionFailure.
  const recorded: Array<{ errorCode: string; retryAllowed: boolean }> = [];
  const store = {
    async markGenerationProviderFailed(input: { errorCode: string; retryAllowed: boolean }) {
      recorded.push({ errorCode: input.errorCode, retryAllowed: input.retryAllowed });
    },
    async markGenerationProviderSubmissionUncertain() {
      assert.fail("must not mark uncertain");
    },
  } as unknown as SupabaseJobStore;

  const customError = new ProviderRequestNotSubmittedError("Provider auth error", {
    code: "PROVIDER_AUTH_FAILED",
  });
  await assert.rejects(
    persistProviderSubmissionFailure({
      error: customError,
      jobId: "job-custom",
      operationKey: "op-custom",
      store,
    }),
    customError,
  );
  assert.deepEqual(recorded, [{ errorCode: "PROVIDER_AUTH_FAILED", retryAllowed: false }]);

  // Balance code on ProviderRequestNotSubmittedError classifies as PROVIDER_INSUFFICIENT_CREDITS.
  recorded.length = 0;
  const balanceError = new ProviderRequestNotSubmittedError("No credits left", {
    code: "insufficient_credits",
  });
  await assert.rejects(
    persistProviderSubmissionFailure({
      error: balanceError,
      jobId: "job-bal",
      operationKey: "op-bal",
      store,
    }),
    (caught) =>
      caught instanceof ProviderInsufficientCreditsError &&
      caught.code === "PROVIDER_INSUFFICIENT_CREDITS",
  );
  assert.deepEqual(recorded, [{ errorCode: "PROVIDER_INSUFFICIENT_CREDITS", retryAllowed: false }]);
});

test("toProviderPollingRetry fails fast on permanent 400/401/403/404 and 402/balance polling errors while retrying 408/429/5xx", () => {
  for (const status of [400, 401, 403, 404]) {
    assert.throws(
      () => toProviderPollingRetry(Object.assign(new Error(`HTTP ${status} failure`), { status })),
      (caught: unknown) =>
        caught instanceof ProviderOperationTerminalError &&
        caught.code === "provider_operation_failed" &&
        typeof caught.details === "object" &&
        caught.details !== null &&
        (caught.details as { failureCode?: string }).failureCode === "POLLING_PERMANENT_ERROR",
    );
    assert.throws(
      () => toProviderPollingRetry({ statusCode: status, message: `statusCode ${status}` }),
      (caught: unknown) =>
        caught instanceof ProviderOperationTerminalError &&
        (caught.details as { failureCode?: string }).failureCode === "POLLING_PERMANENT_ERROR",
    );
  }

  for (const balanceErr of [
    Object.assign(new Error("Payment required"), { status: 402 }),
    Object.assign(new Error("Scribe transcription failed (HTTP 402). No automatic paid retry was made."), { status: 402 }),
    Object.assign(new Error("Insufficient credits for polling"), { status: 429 }),
  ]) {
    assert.throws(
      () => toProviderPollingRetry(balanceErr),
      (caught: unknown) =>
        caught instanceof ProviderInsufficientCreditsError &&
        caught.code === "PROVIDER_INSUFFICIENT_CREDITS",
    );
  }

  for (const status of [408, 429, 500, 502, 503]) {
    const mapped = toProviderPollingRetry(
      Object.assign(new Error(`Transient HTTP ${status}`), {
        status,
        ...(status === 429 ? { retryAfterSeconds: 75 } : {}),
      }),
    );
    assert.ok(mapped instanceof RetryableJobError, `HTTP ${status} must stay retryable`);
    assert.equal(mapped.code, "provider_operation_pending");
    assert.equal(mapped.retryAfterSeconds, status === 429 ? 75 : 30);
  }

  assert.equal(
    isProviderBalanceFailure(null, "Scribe transcription failed (HTTP 402). No automatic paid retry was made."),
    true,
  );
  assert.equal(
    isProviderBalanceFailure(null, "Scribe transcription failed (HTTP 429). No automatic paid retry was made."),
    false,
  );
});
