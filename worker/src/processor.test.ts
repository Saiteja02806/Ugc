import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import type { WorkerConfig } from "./config.js";
import {
  processRecoveredWorkerJob,
  processWorkerMessage,
} from "./processor.js";
import type { WorkerQueueTransport } from "./lib/queue-types.js";
import type { SupabaseJobStore } from "./lib/supabase.js";
import { toContentPlanProviderRetry } from "./lib/content-plan-provider-retry.js";
import { ProviderInsufficientCreditsError, ProviderOperationTerminalError } from "./lib/generation-provider.js";
import { EmptyWallTextContentPlanResponseError } from "./lib/wall-text-content-plan.js";
import { toWallTextContentPlanRetry } from "./jobs/generate-wall-text-content-plan.js";
import { DeferredJobError, RetryableJobError } from "./retryable-job-error.js";
import type { BackgroundJobRow } from "./types.js";
import sharp from "sharp";
import { createDurableImageStageRunner } from "./lib/durable-image-stages.js";
import { generateOpenRouterGeminiHookKeyframe } from "./lib/openrouter-gemini-image.js";

function resumeCarouselForTest(context: import("node:test").TestContext) {
  const previous = process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED;
  process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED = "false";
  context.after(() => {
    if (previous === undefined) delete process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED;
    else process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED = previous;
  });
}

test("starting-frame processor retries reuse paid stages after identity rejection or harmonizer failure", async () => {
  for (const failure of ["identity", "harmonize"] as const) {
    const job = createJob();
    job.job_type = "generate_image";
    job.max_attempts = 3; // The new Pro admission budget, asserted in the API suite.
    const store = createJobStore(job);
    const ops = new Map<string, Record<string, unknown>>(), objects = new Map<string, Buffer>();
    Object.assign(store, {
      async reserveGenerationProviderOperation(p: { operationKey: string; requestFingerprint: string; metadata: unknown }) {
        const old = ops.get(p.operationKey);
        if (old) {
          assert.equal(old.request_fingerprint, p.requestFingerprint);
          if (old.status === "failed" && old.retry_allowed) { old.status = "reserved"; old.retry_allowed = false; return { operation: old, shouldSubmit: true }; }
          return { operation: old, shouldSubmit: false };
        }
        const row = { status: "reserved", metadata: p.metadata, request_fingerprint: p.requestFingerprint };
        ops.set(p.operationKey, row); return { operation: row, shouldSubmit: true };
      },
      async markGenerationProviderSucceeded(p: { operationKey: string; metadata: unknown }) { Object.assign(ops.get(p.operationKey)!, { status: "provider_succeeded", metadata: p.metadata }); },
      async markGenerationOutputPersisted(p: { operationKey: string; metadata: unknown }) { Object.assign(ops.get(p.operationKey)!, { status: "output_persisted", metadata: p.metadata }); },
      async markGenerationProviderFailed(p: { operationKey: string; retryAllowed: boolean }) { Object.assign(ops.get(p.operationKey)!, { status: "failed", retry_allowed: p.retryAllowed }); },
    });
    const png = await sharp({ create: { width: 18, height: 32, channels: 3, background: "#a77c62" } }).png().toBuffer();
    const image = { data: png.toString("base64"), mimeType: "image/png" };
    let paidCalls = 0, delivery = 0;
    const commands: string[] = [];
    for (delivery = 0; delivery < 2; delivery++) {
      job.next_attempt_at = null; // Advance the local simulated retry clock.
      await processWorkerMessage({ config: createConfig(["generate_image"]), message: createMessage("generate_image"), queue: createQueue(commands), store,
        dependencies: { async runJob() {
          const run = createDurableImageStageRunner({ jobId: job.id, store, checkpoint: async () => {}, storage: {
            get: async key => objects.has(key) ? { key, url: `https://fixture.invalid/${key}` } : null,
            read: async key => objects.get(key)!,
            write: async p => { objects.set(p.key, p.buffer); return { key: p.key, url: `https://fixture.invalid/${p.key}` }; },
          } });
          await generateOpenRouterGeminiHookKeyframe({ prompt: "Keep source scene", aspectRatio: "9:16", imageSize: "2K", apiKey: "fixture", referenceImages: [image, image],
            runStage: (stage, input, action) => run(stage, input, async () => {
              if (failure === "harmonize" && delivery === 0 && stage === "harmonize") throw Error("Temporary local CPU failure");
              return action();
            }),
            fetchImpl: async () => { paidCalls++; if (failure === "identity" && paidCalls === 2) return new Response("Rate limit", { status: 429 });
              return Response.json({ choices: [{ message: { images: [{ url: `data:image/png;base64,${image.data}` }] } }] }); },
          });
          return { output: { completed: true } };
        } },
      });
      assert.equal(job.status, delivery === 0 ? "queued" : "completed");
    }
    assert.equal(paidCalls, failure === "identity" ? 3 : 2);
    assert.equal(objects.size, 3);
    assert.equal(commands.filter(command => command === "DeleteMessageCommand").length, 1);
  }
});

test("starting-frame recovery stops at its bounded attempt budget", async () => {
  const job = createJob();
  job.job_type = "generate_image"; job.max_attempts = 3; job.attempt_count = 2;
  const store = createJobStore(job), commands: string[] = [];
  store.markFailed = (async () => { job.status = "failed"; return { ...job }; }) as SupabaseJobStore["markFailed"];
  await processWorkerMessage({ config: createConfig(["generate_image"]), message: createMessage("generate_image"), queue: createQueue(commands), store,
    dependencies: { async runJob() { throw new RetryableJobError("Still unavailable", { code: "image_harmonization_failed", retryAfterSeconds: 30 }); } },
  });
  assert.equal(job.status, "failed");
  assert.equal(commands.filter(command => command === "DeleteMessageCommand").length, 1);
  assert.equal(commands.filter(command => command === "ChangeMessageVisibilityCommand").length, 0);
});

test("persists terminal provider reasons instead of JOB_FAILED without retrying the paid request", async () => {
  for (const failureCode of ["INPUT_PREPROCESSING.SAFETY.THIRD_PARTY", "THIRD_PARTY.UNAVAILABLE"]) {
    const job = createJob();
    const commands: string[] = [];
    const store = createJobStore(job);
    let handlerCalls = 0;
    let savedCode: string | undefined;
    store.markFailed = (async (params) => {
      savedCode = params.errorCode;
      job.claim_token = null;
      job.status = "failed";
      return { ...job };
    }) as SupabaseJobStore["markFailed"];

    await processWorkerMessage({
      config: createConfig(),
      dependencies: {
        async runJob() {
          handlerCalls += 1;
          throw new ProviderOperationTerminalError("Runway task failed: provider rejection", { failureCode });
        },
      },
      message: createMessage(),
      queue: createQueue(commands),
      store,
    });

    assert.equal(savedCode, failureCode.includes("SAFETY") ? "PROVIDER_CONTENT_MODERATION" : "provider_operation_failed");
    assert.equal(job.status, "failed");
    assert.equal(handlerCalls, 1);
    assert.equal(commands.filter((name) => name === "DeleteMessageCommand").length, 1);
    assert.equal(commands.filter((name) => name === "ChangeMessageVisibilityCommand").length, 0);
  }
});

test("checkpoint processing accepts the guarded ID-only response", async () => {
  const job = createJob(), commands: string[] = [];
  const store = createJobStore(job);
  const updateStage = store.updateJobStage.bind(store);
  store.updateJobStage = async params => {
    const updated = await updateStage(params);
    return updated ? { id: updated.id } : null;
  };
  let continued = false;
  await processWorkerMessage({
    config: createConfig(), message: createMessage(), queue: createQueue(commands), store,
    dependencies: { async runJob(_job, context) {
      await context.checkpoint({ stage: "Rendering slide 5", progress: 50, status: "rendering" });
      // The local store's completion helper expects processing; the checkpoint
      // contract itself allows rendering/uploading status in the real database.
      job.status = "processing";
      continued = true; return { ok: true };
    } },
  });
  assert.equal(continued, true); assert.equal(job.status, "completed");
});

test("provider credit exhaustion fails once with its billing code and removes delivery instead of requeuing", async () => {
  const job = createJob(), commands: string[] = [];
  const store = createJobStore(job);
  let savedCode: string | undefined;
  let handlerCalls = 0;
  store.markFailed = (async params => {
    savedCode = params.errorCode;
    job.claim_token = null;
    job.status = "failed";
    return { ...job };
  }) as SupabaseJobStore["markFailed"];
  await processWorkerMessage({
    config: createConfig(), message: createMessage(), queue: createQueue(commands), store,
    dependencies: { async runJob() {
      handlerCalls += 1;
      throw new ProviderInsufficientCreditsError(new Error("429 You have no credits remaining. request-private"));
    } },
  });
  assert.equal(savedCode, "PROVIDER_INSUFFICIENT_CREDITS");
  assert.equal(job.status, "failed");
  assert.equal(handlerCalls, 1);
  assert.equal(commands.filter(command => command === "DeleteMessageCommand").length, 1);
  assert.equal(commands.filter(command => command === "ChangeMessageVisibilityCommand").length, 0);
});

test("cancellation during a guarded checkpoint stops the handler before output completion", async () => {
  const job = createJob(), commands: string[] = [];
  const store = createJobStore(job);
  store.updateJobStage = async () => { job.status = "cancel_requested"; return null; };
  let continued = false;
  await processWorkerMessage({
    config: createConfig(), message: createMessage(), queue: createQueue(commands), store,
    dependencies: { async runJob(_job, context) {
      await context.checkpoint({ stage: "Rendering slide 5", status: "rendering" });
      continued = true; return { ok: true };
    } },
  });
  assert.equal(continued, false); assert.equal(job.status, "cancelled");
  assert.equal(commands.filter(command => command === "DeleteMessageCommand").length, 1);
});

test("lost ownership during a guarded checkpoint cannot complete or fail the new owner's job", async () => {
  const job = createJob(), commands: string[] = [];
  const store = createJobStore(job);
  store.updateJobStage = async () => { job.claim_token = "new-owner-claim"; return null; };
  store.markFailed = async params => {
    assert.notEqual(params.claimToken, job.claim_token);
    return null; // The real store predicates the failure update on the claim.
  };
  let continued = false;
  await processWorkerMessage({
    config: createConfig(), message: createMessage(), queue: createQueue(commands), store,
    dependencies: { async runJob(_job, context) {
      await context.checkpoint({ stage: "Rendering slide 5", status: "rendering" });
      continued = true; return { ok: true };
    } },
  });
  assert.equal(continued, false);
  assert.equal(job.status, "processing"); assert.equal(job.claim_token, "new-owner-claim");
});

test("only one delivery can claim and execute a background job", async () => {
  const job = createJob();
  const commands: string[] = [];
  const queue = createQueue(commands);
  let handlerCalls = 0;
  let releaseHandler!: () => void;
  let notifyHandlerStarted!: () => void;
  const handlerStarted = new Promise<void>((resolve) => {
    notifyHandlerStarted = resolve;
  });
  const handlerGate = new Promise<void>((resolve) => {
    releaseHandler = resolve;
  });
  const store = createJobStore(job);
  const params = {
    config: createConfig(),
    dependencies: {
      heartbeatIntervalMs: 1_000,
      async runJob() {
        handlerCalls += 1;
        notifyHandlerStarted();
        await handlerGate;
        return { ok: true };
      },
    },
    message: createMessage(),
    queue,
    store,
  };

  const firstDelivery = processWorkerMessage(params);
  await handlerStarted;
  await processWorkerMessage(params);

  assert.equal(handlerCalls, 1);
  assert.equal(
    commands.filter((name) => name === "DeleteMessageCommand").length,
    0,
  );

  releaseHandler();
  await firstDelivery;

  assert.equal(job.status, "completed");
  assert.equal(
    commands.filter((name) => name === "DeleteMessageCommand").length,
    1,
  );
});

test("extends queue visibility and the database lease while a job runs", async () => {
  const job = createJob();
  const commands: string[] = [];
  const store = createJobStore(job);
  let databaseHeartbeats = 0;
  const originalHeartbeat = store.heartbeatJob.bind(store);

  store.heartbeatJob = (async (params) => {
    databaseHeartbeats += 1;
    return originalHeartbeat(params);
  }) as SupabaseJobStore["heartbeatJob"];

  await processWorkerMessage({
    config: createConfig(),
    dependencies: {
      heartbeatIntervalMs: 5,
      async runJob() {
        await delay(35);
        return { ok: true };
      },
    },
    message: createMessage(),
    queue: createQueue(commands),
    store,
  });

  assert.ok(databaseHeartbeats >= 2);
  assert.ok(
    commands.filter((name) => name === "ChangeMessageVisibilityCommand")
      .length >= 2,
  );
  assert.equal(
    commands.filter((name) => name === "DeleteMessageCommand").length,
    1,
  );
});

test("persists retry state and keeps the queue delivery", async () => {
  const job = createJob();
  const commands: string[] = [];

  await processWorkerMessage({
    config: createConfig(),
    dependencies: {
      heartbeatIntervalMs: 1_000,
      async runJob() {
        throw new RetryableJobError("Temporary provider outage.", {
          code: "provider_publish_failed",
          now: 0,
          retryAfterSeconds: 30,
        });
      },
    },
    message: createMessage(),
    queue: createQueue(commands),
    store: createJobStore(job),
  });

  assert.equal(job.status, "queued");
  assert.equal(job.attempt_count, 1);
  assert.equal(job.next_attempt_at, "1970-01-01T00:00:30.000Z");
  assert.equal(
    commands.filter((name) => name === "ChangeMessageVisibilityCommand").length,
    1,
  );
  assert.equal(
    commands.filter((name) => name === "DeleteMessageCommand").length,
    0,
  );
});

test("keeps a Create Content render non-terminal while its worker retry is pending", async () => {
  const job = createJob();
  const commands: string[] = [];
  const store = createJobStore(job);
  const failures: Array<Record<string, string>> = [];
  job.job_type = "render_create_content_video";
  job.input_json = {
    renderId: "render-1",
    userId: "user-1",
  };
  store.markCreateContentRenderFailed = (async (params) => {
    failures.push(params);
  }) as SupabaseJobStore["markCreateContentRenderFailed"];

  await processWorkerMessage({
    config: createConfig(["render_create_content_video"]),
    dependencies: {
      heartbeatIntervalMs: 1_000,
      async runJob() {
        throw new RetryableJobError("Temporary storage timeout.", {
          code: "storage_timeout",
          now: 0,
          retryAfterSeconds: 30,
        });
      },
    },
    message: createMessage("render_create_content_video"),
    queue: createQueue(commands),
    store,
  });

  assert.equal(job.status, "queued");
  assert.equal(job.attempt_count, 1);
  assert.deepEqual(failures, []);
  assert.equal(
    commands.filter((name) => name === "DeleteMessageCommand").length,
    0,
  );
});

test("reconciles a Create Content render only after its background job terminally fails", async () => {
  const job = createJob();
  const store = createJobStore(job);
  const failures: Array<Record<string, string>> = [];
  job.job_type = "render_create_content_video";
  job.input_json = {
    renderId: "render-1",
    userId: "user-1",
  };

  store.markFailed = (async () => {
    job.claim_token = null;
    job.status = "failed";
    return { ...job };
  }) as SupabaseJobStore["markFailed"];
  store.markCreateContentRenderFailed = (async (params) => {
    failures.push(params);
  }) as SupabaseJobStore["markCreateContentRenderFailed"];

  await processWorkerMessage({
    config: createConfig(["render_create_content_video"]),
    dependencies: {
      async runJob() {
        throw new Error("FFmpeg rejected the input video.");
      },
    },
    message: createMessage("render_create_content_video"),
    queue: createQueue([]),
    store,
  });

  assert.equal(job.status, "failed");
  assert.deepEqual(failures, [
    {
      errorMessage: "FFmpeg rejected the input video.",
      jobId: job.id,
      renderId: "render-1",
      userId: "user-1",
    },
  ]);
});

test("reconciles a cancelled Create Content render against the cancelled job", async () => {
  const job = createJob();
  const store = createJobStore(job);
  const failures: Array<Record<string, string>> = [];
  job.job_type = "render_create_content_video";
  job.input_json = {
    renderId: "render-1",
    userId: "user-1",
  };
  job.status = "cancel_requested";
  store.markCreateContentRenderFailed = (async (params) => {
    failures.push(params);
  }) as SupabaseJobStore["markCreateContentRenderFailed"];

  await processWorkerMessage({
    config: createConfig(["render_create_content_video"]),
    message: createMessage("render_create_content_video"),
    queue: createQueue([]),
    store,
  });

  assert.equal(job.status, "cancelled");
  assert.deepEqual(failures, [
    {
      errorMessage: "Video save was cancelled before execution.",
      jobId: job.id,
      renderId: "render-1",
      userId: "user-1",
    },
  ]);
});

test("requeues an interrupted content-plan request instead of terminally failing it", async () => {
  const job = createJob();
  const commands: string[] = [];

  await processWorkerMessage({
    config: createConfig(),
    dependencies: {
      heartbeatIntervalMs: 1_000,
      async runJob() {
        throw toContentPlanProviderRetry({
          message: "Request timed out.",
          name: "APIConnectionTimeoutError",
        });
      },
    },
    message: createMessage(),
    queue: createQueue(commands),
    store: createJobStore(job),
  });

  assert.equal(job.status, "queued");
  assert.equal(job.attempt_count, 1);
  assert.match(job.error_message ?? "", /will resume from its last saved chunk/);
  assert.equal(
    commands.filter((name) => name === "DeleteMessageCommand").length,
    0,
  );
});

test("does not retry an invalid content-plan provider request", () => {
  const error = Object.assign(new Error("The request schema is invalid."), {
    status: 400,
  });

  assert.equal(toContentPlanProviderRetry(error), error);
});

test("requeues an empty Wall Text model response without losing the plan", async () => {
  const job = createJob();
  const commands: string[] = [];
  job.job_type = "wall_text_content_plan_generation";
  job.input_json = {
    operation: "wall_text_content_plan_generation",
    planId: "plan-test",
    userId: "user-test",
  };

  await processWorkerMessage({
    config: createConfig(["wall_text_content_plan_generation"]),
    dependencies: {
      async runJob() {
        throw toWallTextContentPlanRetry(
          new EmptyWallTextContentPlanResponseError(null),
        );
      },
    },
    message: createMessage("wall_text_content_plan_generation"),
    queue: createQueue(commands),
    store: createJobStore(job),
  });

  assert.equal(job.status, "queued");
  assert.equal(job.attempt_count, 1);
  assert.match(
    job.error_message ?? "",
    /will resume from its last saved chunk/,
  );
  assert.equal(
    commands.filter((name) => name === "DeleteMessageCommand").length,
    0,
  );
});

test("defers expected lane backpressure without consuming a retry attempt", async () => {
  const job = createJob();
  const commands: string[] = [];
  const store = createJobStore(job);

  store.deferJob = (async (params) => {
    if (job.claim_token !== params.claimToken || job.status !== "processing") {
      return null;
    }

    job.claim_token = null;
    job.error_message = params.errorMessage;
    job.next_attempt_at = params.retryAt;
    job.status = "queued";
    return { ...job };
  }) as SupabaseJobStore["deferJob"];

  await processWorkerMessage({
    config: createConfig(),
    dependencies: {
      heartbeatIntervalMs: 1_000,
      async runJob() {
        throw new DeferredJobError("Another post is publishing.", {
          code: "social_publish_account_lane_busy",
          now: 0,
          retryAfterSeconds: 30,
        });
      },
    },
    message: createMessage(),
    queue: createQueue(commands),
    store,
  });

  assert.equal(job.status, "queued");
  assert.equal(job.attempt_count, 0);
  assert.equal(job.next_attempt_at, "1970-01-01T00:00:30.000Z");
  assert.equal(
    commands.filter((name) => name === "ChangeMessageVisibilityCommand").length,
    1,
  );
});

test("retries an atomic completion failure without losing the saved output", async () => {
  const job = createJob();
  const commands: string[] = [];
  const store = createJobStore(job);

  store.markCompleted = (async () => {
    throw new Error("temporary database outage");
  }) as SupabaseJobStore["markCompleted"];

  await processWorkerMessage({
    config: createConfig(),
    dependencies: {
      heartbeatIntervalMs: 1_000,
      async runJob() {
        return { key: "generated/output.png", ok: true };
      },
    },
    message: createMessage(),
    queue: createQueue(commands),
    store,
  });

  assert.equal(job.status, "queued");
  assert.equal(job.attempt_count, 1);
  assert.equal(job.error_message?.includes("database record"), true);
  assert.equal(
    commands.filter((name) => name === "ChangeMessageVisibilityCommand").length,
    1,
  );
  assert.equal(
    commands.filter((name) => name === "DeleteMessageCommand").length,
    0,
  );
});

test("Carousel completion dispatches reconciliation independently without claiming or waiting for feed admission", async context => {
  resumeCarouselForTest(context);
  const job = createJob(); job.job_type = "generate_carousel"; job.user_id = "owner";
  const store = createJobStore(job);
  store.claimTrendingFeedReconciliation = async () => { throw new Error("must not claim inside rendering request"); };
  const dispatched: string[] = [];
  const commands: string[] = [];
  await processWorkerMessage({ config: { ...createConfig(), allowedJobTypes: ["generate_carousel"] },
    dependencies: { runJob: async () => ({ ok: true }),
      enqueueTrendingReconciliation: async params => { dispatched.push(params.sourceJobId); },
      reconcileTrendingFeed: async () => { throw new Error("must not block rendering"); } },
    message: createMessage("generate_carousel"), queue: createQueue(commands), store });
  assert.deepEqual(dispatched, [job.id]);
  assert.equal(job.status, "completed");
  assert.ok(commands.includes("DeleteMessageCommand"));
});

test("terminal Carousel failure dispatches feed recovery without holding the render request", async context => {
  resumeCarouselForTest(context);
  const job = createJob(); job.job_type = "generate_carousel";
  const store = createJobStore(job);
  store.markFailed = (async () => {
    job.claim_token = null; job.status = "failed";
    return { ...job };
  }) as SupabaseJobStore["markFailed"];
  store.claimTrendingFeedReconciliation = async () => { throw new Error("must not claim inside failed generation"); };
  const dispatched: string[] = [];
  const commands: string[] = [];
  await processWorkerMessage({ config: createConfig(["generate_carousel"]),
    dependencies: { runJob: async () => { throw new Error("Copy does not fit"); },
      enqueueTrendingReconciliation: async params => { dispatched.push(params.sourceJobId); } },
    message: createMessage("generate_carousel"), queue: createQueue(commands), store });
  assert.deepEqual(dispatched, [job.id]);
  assert.equal(job.status, "failed");
  assert.ok(commands.includes("DeleteMessageCommand"));
});

test("a failed independent dispatch preserves terminal output and leaves durable recovery available", async context => {
  resumeCarouselForTest(context);
  const job = createJob(); job.job_type = "generate_carousel";
  const store = createJobStore(job);
  let synchronousClaims = 0;
  store.claimTrendingFeedReconciliation = async () => {
    synchronousClaims += 1;
    return { attempt_count: 1, source_job_id: job.id, user_id: job.user_id ?? "" };
  };
  const commands: string[] = [];
  await processWorkerMessage({ config: createConfig(["generate_carousel"]),
    dependencies: { runJob: async () => ({ ok: true }),
      enqueueTrendingReconciliation: async () => { throw new Error("Cloud Tasks temporarily unavailable"); } },
    message: createMessage("generate_carousel"), queue: createQueue(commands), store });
  assert.equal(job.status, "completed");
  assert.equal(synchronousClaims, 0);
  assert.ok(commands.includes("DeleteMessageCommand"));
});

test("defers an early duplicate delivery until the stored retry time", async () => {
  const job = createJob();
  const commands: string[] = [];
  let handlerCalls = 0;
  job.next_attempt_at = new Date(Date.now() + 30_000).toISOString();

  await processWorkerMessage({
    config: createConfig(),
    dependencies: {
      async runJob() {
        handlerCalls += 1;
        return { ok: true };
      },
    },
    message: createMessage(),
    queue: createQueue(commands),
    store: createJobStore(job),
  });

  assert.equal(handlerCalls, 0);
  assert.equal(job.status, "queued");
  assert.equal(
    commands.filter((name) => name === "ChangeMessageVisibilityCommand").length,
    1,
  );
  assert.equal(
    commands.filter((name) => name === "DeleteMessageCommand").length,
    0,
  );
});

test("recovers and completes a due database job without a queue delivery", async () => {
  const job = createJob();
  let handlerCalls = 0;

  const completed = await processRecoveredWorkerJob({
    config: createConfig(),
    dependencies: {
      heartbeatIntervalMs: 1_000,
      async runJob() {
        handlerCalls += 1;
        return { recovered: true };
      },
    },
    jobId: job.id,
    store: createJobStore(job),
  });

  assert.equal(completed, true);
  assert.equal(handlerCalls, 1);
  assert.equal(job.status, "completed");
});

test("reconciles a completed Trending job without waiting for a browser request", async () => {
  const job = createJob();
  const reconciled: Array<{ sourceJobId: string; userId: string }> = [];
  job.job_type = "generate_trending_hook_copy";

  await processWorkerMessage({
    config: createConfig(["generate_trending_hook_copy"]),
    dependencies: {
      async reconcileTrendingFeed(params) {
        reconciled.push(params);
      },
      async runJob() {
        return { ok: true };
      },
    },
    message: createMessage("generate_trending_hook_copy"),
    queue: createQueue([]),
    store: createJobStore(job),
  });

  assert.equal(job.status, "completed");
  assert.deepEqual(reconciled, [{ sourceJobId: job.id, userId: "user-test" }]);
});

test("keeps a completed Trending source job complete and reschedules its durable follow-up", async () => {
  const job = createJob();
  const store = createJobStore(job);
  const rescheduled: Array<{ message: string; sourceJobId: string }> = [];
  job.job_type = "generate_trending_hook_copy";
  store.rescheduleTrendingFeedReconciliation = (async (params) => {
    rescheduled.push(params);
    return true;
  }) as SupabaseJobStore["rescheduleTrendingFeedReconciliation"];

  await processWorkerMessage({
    config: createConfig(["generate_trending_hook_copy"]),
    dependencies: {
      async reconcileTrendingFeed() {
        throw new Error("app temporarily unavailable");
      },
      async runJob() {
        return { ok: true };
      },
    },
    message: createMessage("generate_trending_hook_copy"),
    queue: createQueue([]),
    store,
  });

  assert.equal(job.status, "completed");
  assert.deepEqual(rescheduled, [
    {
      message: "app temporarily unavailable",
      sourceJobId: job.id,
    },
  ]);
});

test("marks a failed content plan terminally failed only after the worker job fails", async context => {
  resumeCarouselForTest(context);
  const job = createJob();
  const store = createJobStore(job);
  const failures: Array<{ planId: string; userId: string }> = [];
  job.job_type = "carousel_content_plan_generation";
  job.input_json = {
    operation: "carousel_content_plan_generation",
    planId: "plan-test",
    userId: "user-test",
  };

  store.markFailed = (async () => {
    job.claim_token = null;
    job.status = "failed";
    return { ...job };
  }) as SupabaseJobStore["markFailed"];
  store.failCarouselContentPlanGeneration = (async (params) => {
    failures.push({ planId: params.planId, userId: params.userId });
  }) as SupabaseJobStore["failCarouselContentPlanGeneration"];

  await processWorkerMessage({
    config: createConfig(["carousel_content_plan_generation"]),
    dependencies: {
      async runJob() {
        throw new Error("provider rejected request");
      },
    },
    message: createMessage("carousel_content_plan_generation"),
    queue: createQueue([]),
    store,
  });

  assert.equal(job.status, "failed");
  assert.deepEqual(failures, [{ planId: "plan-test", userId: "user-test" }]);
});

test("marks a zero-ready Reaction run failed when its background job fails", async () => {
  const job = createJob();
  const store = createJobStore(job);
  const failures: Array<{ generationJobId: string; userId: string }> = [];
  job.job_type = "reaction_generation";

  store.markFailed = (async () => {
    job.claim_token = null;
    job.status = "failed";
    return { ...job };
  }) as SupabaseJobStore["markFailed"];
  store.failReactionGenerationRun = (async (params) => {
    failures.push({ generationJobId: params.generationJobId, userId: params.userId });
    return true;
  }) as SupabaseJobStore["failReactionGenerationRun"];

  await processWorkerMessage({
    config: createConfig(["reaction_generation"]),
    dependencies: {
      async runJob() {
        throw new Error("Reaction generation produced no preview-ready Reels.");
      },
    },
    message: createMessage("reaction_generation"),
    queue: createQueue([]),
    store,
  });

  assert.equal(job.status, "failed");
  assert.deepEqual(failures, [{ generationJobId: job.id, userId: "user-test" }]);
});

test("marks a failed Wall content plan terminally failed only after the worker job fails", async () => {
  const job = createJob();
  const store = createJobStore(job);
  const failures: Array<{ planId: string; userId: string }> = [];
  job.job_type = "wall_text_content_plan_generation";
  job.input_json = {
    operation: "wall_text_content_plan_generation",
    planId: "wall-plan-test",
    userId: "user-test",
  };

  store.markFailed = (async () => {
    job.claim_token = null;
    job.status = "failed";
    return { ...job };
  }) as SupabaseJobStore["markFailed"];
  store.failWallTextContentPlanGeneration = (async (params) => {
    failures.push({ planId: params.planId, userId: params.userId });
  }) as SupabaseJobStore["failWallTextContentPlanGeneration"];

  await processWorkerMessage({
    config: createConfig(["wall_text_content_plan_generation"]),
    dependencies: {
      async runJob() {
        throw new Error("provider rejected request");
      },
    },
    message: createMessage("wall_text_content_plan_generation"),
    queue: createQueue([]),
    store,
  });

  assert.equal(job.status, "failed");
  assert.deepEqual(failures, [
    { planId: "wall-plan-test", userId: "user-test" },
  ]);
});

test("returns a failed Hook chunk to the durable continuation path after its worker job fails", async () => {
  const job = createJob();
  const store = createJobStore(job);
  const failures: Array<{ errorMessage: string; jobId: string }> = [];
  job.job_type = "generate_trending_hook_copy";

  store.markFailed = (async () => {
    job.claim_token = null;
    job.status = "failed";
    return { ...job };
  }) as SupabaseJobStore["markFailed"];
  store.failTrendingHookGenerationRunChunk = (async (params) => {
    failures.push(params);
    return true;
  }) as SupabaseJobStore["failTrendingHookGenerationRunChunk"];

  await processWorkerMessage({
    config: createConfig(["generate_trending_hook_copy"]),
    dependencies: {
      async runJob() {
        throw new Error("provider rejected request");
      },
    },
    message: createMessage("generate_trending_hook_copy"),
    queue: createQueue([]),
    store,
  });

  assert.equal(job.status, "failed");
  assert.deepEqual(failures, [
    { errorMessage: "provider rejected request", jobId: job.id },
  ]);
});

function createJob(): BackgroundJobRow {
  const now = new Date().toISOString();

  return {
    attempt_count: 0,
    cancel_requested_at: null,
    queue_message_id: null,
    claim_token: null,
    completed_at: null,
    created_at: now,
    error_code: null,
    error_message: null,
    failed_at: null,
    id: "d8187032-2774-4aa6-9a8a-f3c46f8e0c7a",
    input_json: {},
    input_reference: null,
    job_type: "test_worker_job",
    last_delivery_at: null,
    last_heartbeat_at: null,
    locked_at: null,
    max_attempts: 3,
    next_attempt_at: null,
    output_json: null,
    output_reference: null,
    progress: null,
    project_id: null,
    queue_name: "test",
    queue_provider: "gcp",
    queued_at: now,
    stage: "queued",
    started_at: null,
    status: "queued",
    updated_at: now,
    user_id: "user-test",
    worker_execution_id: null,
    worker_id: null,
  };
}

function createJobStore(job: BackgroundJobRow) {
  const store = {
    async claimJob(params: {
      claimToken: string;
      jobId: string;
      staleAfterSeconds: number;
      workerId: string;
    }) {
      if (
        job.status !== "queued" ||
        (job.next_attempt_at !== null &&
          Date.parse(job.next_attempt_at) > Date.now())
      ) {
        return null;
      }

      job.claim_token = params.claimToken;
      job.last_heartbeat_at = new Date().toISOString();
      job.stage = "processing";
      job.status = "processing";
      job.worker_id = params.workerId;
      return { ...job };
    },
    async getJobById(jobId: string) {
      return jobId === job.id ? { ...job } : null;
    },
    async heartbeatJob(params: { claimToken: string; jobId: string }) {
      if (
        job.id !== params.jobId ||
        job.claim_token !== params.claimToken ||
        job.status !== "processing"
      ) {
        return false;
      }

      job.last_heartbeat_at = new Date().toISOString();
      return true;
    },
    async markCompleted(params: { claimToken: string; jobId: string }) {
      if (
        job.id !== params.jobId ||
        job.claim_token !== params.claimToken ||
        job.status !== "processing"
      ) {
        return null;
      }

      job.claim_token = null;
      job.status = "completed";
      return { ...job };
    },
    async claimTrendingFeedReconciliation(params: { sourceJobId: string }) {
      return params.sourceJobId === job.id
        ? {
            attempt_count: 1,
            source_job_id: job.id,
            user_id: job.user_id ?? "",
          }
        : null;
    },
    async completeTrendingFeedReconciliation() {
      return true;
    },
    async rescheduleTrendingFeedReconciliation() {
      return true;
    },
    async updateJobStage(params: {
      claimToken: string;
      jobId: string;
      progress?: number | null;
      stage: string;
      status: BackgroundJobRow["status"];
    }) {
      if (
        job.id !== params.jobId ||
        job.claim_token !== params.claimToken ||
        job.status === "cancel_requested"
      ) {
        return null;
      }

      job.progress = params.progress ?? null;
      job.stage = params.stage;
      job.status = params.status;
      return { ...job };
    },
    async markCancelled() {
      job.claim_token = null;
      job.stage = "cancelled";
      job.status = "cancelled";
      return { ...job };
    },
    async markFailed() {
      throw new Error("markFailed should not be called in this test.");
    },
    async markRetrying(params: {
      claimToken: string;
      errorMessage: string;
      retryAt: string;
    }) {
      if (
        job.claim_token !== params.claimToken ||
        job.status !== "processing"
      ) {
        return null;
      }

      job.attempt_count += 1;
      job.claim_token = null;
      job.error_message = params.errorMessage;
      job.next_attempt_at = params.retryAt;
      job.status = "queued";
      return { ...job };
    },
  };

  return store as unknown as SupabaseJobStore;
}

function createConfig(
  allowedJobTypes: WorkerConfig["allowedJobTypes"] = ["test_worker_job"],
): WorkerConfig {
  return {
    allowedJobTypes,
    queueName: "test",
    socialReconciliationBatchSize: 10,
    socialReconciliationEnabled: true,
    socialReconciliationIntervalSeconds: 15,
    supabaseServiceRoleKey: "test",
    supabaseUrl: "https://example.supabase.co",
    visibilityTimeoutSeconds: 60,
    workerBuildGitCommit: "test",
    workerGitCommit: "test",
    workerId: "worker-test",
    workerReleaseVerified: true,
    workerRunOnce: true,
    workerVersion: "test",
  };
}

function createMessage(jobType: BackgroundJobRow["job_type"] = "test_worker_job") {
  return {
    body: JSON.stringify({
      jobId: "d8187032-2774-4aa6-9a8a-f3c46f8e0c7a",
      jobType,
    }),
    id: "message-test",
    ackId: "ack-test",
    providerName: "gcp" as const,
  };
}

function createQueue(commands: string[]): WorkerQueueTransport {
  return {
    async changeMessageVisibility() {
      commands.push("ChangeMessageVisibilityCommand");
    },
    async deleteMessage() {
      commands.push("DeleteMessageCommand");
    },
    providerName: "gcp",
    async receiveMessages() {
      return [];
    },
  };
}


test("Carousel hold preserves queued jobs and attempts without executing or reporting success", async () => {
  const previous = process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED;
  process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED = "true";
  try {
    for (const type of ["generate_carousel", "carousel_content_plan_generation"] as const) {
      const job = createJob(); job.job_type = type;
      const original = structuredClone(job), commands: string[] = [];
      const store = createJobStore(job);
      store.claimJob = async () => { throw Error("Held job was claimed"); };
      const dependencies = { runJob: async () => { throw Error("Provider handler ran"); } };
      await processWorkerMessage({ config: createConfig([type]), dependencies,
        message: createMessage(type), queue: createQueue(commands), store });
      assert.deepEqual(job, original);
      assert.deepEqual(commands, ["DeleteMessageCommand"]);
      assert.equal(await processRecoveredWorkerJob({ config: createConfig([type]), dependencies, jobId: job.id, store }), false);
      assert.deepEqual(job, original);
    }
  } finally {
    if (previous === undefined) delete process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED;
    else process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED = previous;
  }
});


test("Former Carousel pilot owner is also held under the default hold so zero Trending workers run",async()=>{
 const old=process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED;delete process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED;
 try{
  const {CAROUSEL_GENERATION_PILOT_USER_ID}=await import("./lib/carousel-generation-hold.js");
  const job=createJob();job.job_type="generate_carousel";job.user_id=CAROUSEL_GENERATION_PILOT_USER_ID;
  const store=createJobStore(job);let calls=0;
  const done=await processRecoveredWorkerJob({config:createConfig(["generate_carousel"]),jobId:job.id,store,dependencies:{
   runJob:async()=>{calls++;return {ok:true};},enqueueTrendingReconciliation:async()=>undefined,
  }});
  assert.equal(done,false);assert.equal(calls,0);assert.equal(job.status,"queued");
 }finally{if(old===undefined)delete process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED;else process.env.AUTOMATIC_CAROUSEL_GENERATION_PAUSED=old;}
});
