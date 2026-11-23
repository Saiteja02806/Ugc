<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Carousel source of truth

Before changing any Carousel API, worker, matcher, image sourcing, review,
readiness, rendering, schema, or frontend behavior, read `CAROUSEL_CONTEXT.md`.
Update that file when a Carousel product or architecture decision changes.

## Explore source of truth

Before changing Explore workflows, navigation, editors, previews, Remix,
reference provenance, audio, draft recovery or scheduling entry points, read
`EXPLORE_CONTEXT.md`. It records workflow differences, current UI/audio rules,
recurring mistakes and known gaps. Update it when an Explore product decision
changes or a recorded issue recurs. Keep local checks and production acceptance
distinct; historical review documents may describe superseded behavior.

## Push and deployment scope

When the user asks to push or deploy all current changes, treat every
intentional project change in the worktree as part of the release, regardless
of whether it is a small fix or a large feature.

- Audit the complete `git status` before staging.
- Include all intentional source, configuration, migration, script, test, and
  documentation changes. Never silently omit a smaller fix because another
  change appears more important.
- Run validation appropriate to the combined release scope before pushing.
- Exclude only secrets and local environment files, caches/build output,
  temporary generated artifacts, or work the user explicitly defers.
- Report every excluded path and the reason before declaring the push complete.
- After pushing, verify that the remote commit and each relevant deployment
  target contain the complete intended release.

## Vercel build-cost guardrails

For changes affecting package manifests, lockfiles, build scripts, Next.js or
Vercel configuration, static generation, CI workflows, workspace topology, or
deployment triggers, use `.agents/skills/vercel-cost-guardian/SKILL.md` in PR
guard mode to review the actual changes, including uncommitted changes. For
Vercel build-cost, deployment fanout, or build-cache investigations, use its
full audit as appropriate. Treat static signals as hypotheses and report unknown
costs honestly. Preserve required checks and a preview QA path. Do not change
production Vercel settings, disconnect projects, or delete deployments without
explicit authorization.

## Production verification

When verifying user-facing flows that depend on authentication, production data,
or hosted integrations, use the real production domain instead of localhost.
Localhost checks are acceptable for quick compile, layout, or isolated preview
sanity checks, but final acceptance must be checked against the deployed site
such as `https://www.getugcpilot.com`.

## UGCPilot mandatory skill system

These requirements apply to every Codex task in this repository. The files under
`.agents/skills/` are mandatory engineering procedures when their triggers match;
they are not optional suggestions. Never claim to have read a file, inspected a
video, run a test, or verified a backend call unless that work actually occurred.

### Required preflight before code changes

1. Read this `AGENTS.md` and the applicable project context. Always read
   `EXPLORE_CONTEXT.md` for Explore workflows and `CAROUSEL_CONTEXT.md` for
   Carousel behavior. Read any other feature-specific context named by this file.
2. Read `docs/ai-context/clear.md` and
   `docs/ai-context/nonnegotiables.md` in full. Extract the relevant historical
   incidents and protected contracts; do not treat ledger entries as proven root
   causes unless code or runtime evidence establishes them.
3. Read `.agents/skills/ugc-context-memory/SKILL.md` and
   `.agents/skills/ugc-immutable-contracts/SKILL.md` before every code task.
4. Load every applicable task-specific skill in full:
   - UI, interaction, layout, loading, modal, picker, or responsive work:
     `ugc-ui-clarity`.
   - Reference-video or frame-by-frame analysis: `ugc-frame-analysis`.
   - Source/identity starting-frame selection or generation:
     `ugc-starting-frame`.
   - Prompt, recreation, motion, or generation-pipeline work:
     `ugc-video-prompt`.
     For prompt writing, follow its mode routing: `ugc-opening-frame-prompt`
     for an original-t=0 animation opening, or
     `ugc-middle-frame-recreation-prompt` when later clarity evidence assists
     reconstructing the original opening for full-video recreation.
    For camera movement, a phone moving toward or away from the body, the
    person sitting up, leaning, or turning, a hand gesture, or an eye
    movement, also read `ugc-camera-hand-prompt`.
   - Scheduling, timezone, targets, queues, workers, or publishing:
     `ugc-scheduling`.
5. Inspect `git status`, existing behavior, source, tests, architecture, callers,
   persistence, and backend effects before editing. Run
   `python tools/preflight.py --repo . --task "<actual request>"` when available.
6. State a minimal scope contract: exact requested behavior, what must remain
   unchanged, implementation files/functions identified from repository evidence,
   acceptance tests, risks, and rollback boundary.

If a required context file is missing or unreadable, stop application-code edits
and report the gap unless the user explicitly approves proceeding without it.
Preserve all uncommitted user work.

### Historical incident memory

`docs/ai-context/clear.md` is append-only. When the user reports a new defect or
recurrence, add an OPEN incident before implementing its fix. Record observed or
reported behavior separately from verified cause, keep root cause UNKNOWN until
evidence exists, and name a regression test. Link recurrences rather than erasing
or rewriting history. Mark an incident fixed only with concrete verification.

### Protected product behavior

- Make the smallest scoped change. Do not add dependencies, migrations, permanent
  UI, global styling, refactors, IAM/config changes, or architecture rewrites
  unless explicitly required and approved by the task.
- Preserve unrelated working functionality, neighboring tabs, routes, responsive
  layout, navigation, scrolling, loading/error states, and existing controls.
- A loaded Hook starting frame has one preview with a `Change` action. Do not add
  an always-visible duplicate photo chooser. Keep restoration geometry stable and
  make failure recoverable.
- Source video controls scene, camera, action, pacing, and composition. Influencer
  images control identity. Keep roles and the exact source timestamp linked across
  frame selection, prompts, jobs, and results.
- Preserve an interactive 24-hour scheduling picker and the user's local wall-clock
  time. Convert the selected IANA-zone time exactly once. Scheduling success requires
  durable server-side schedule and target records; publication requires provider
  evidence. Browser-only state or a successful button click is not proof.
- A successful build is not proof that the application works. Local fixtures and
  mocked provider tests are not production acceptance.

### Mandatory regression verification

After every code change, read and apply
`.agents/skills/ugc-regression-gate/SKILL.md`. Run repository-appropriate static,
behavioral, negative, loading/error, persistence, responsive, cross-feature, and
backend checks. For UI work, compare approved before/after baselines at relevant
desktop and mobile sizes. For generation work, verify source/identity separation,
timestamp mapping, and prompt chronology. For scheduling, verify durable jobs,
targets, retries, idempotency, browser-independent execution, and status evidence.

Report each protected behavior as `VERIFIED`, `NOT TESTED`, or `FAILED`. If a
required environment, credential, baseline, or production integration is missing,
report the result as partial or unverified; do not declare the task done from a
build alone.

### Completion receipt

Every implementation report must list:

1. Scope implemented and every file changed.
2. Preflight sources and skill files actually read.
3. Protected behaviors confirmed unchanged.
4. Commands/tests run and their outcomes, plus visual artifacts when relevant.
5. Prompt/model or schedule/backend evidence when relevant.
6. Incident IDs added or updated with supporting evidence.
7. Remaining risks, skipped checks, and explicit `NOT VERIFIED` details.


<!-- TRIGGER.DEV advanced-tasks START -->
# Trigger.dev Advanced Tasks (v4)

**Advanced patterns and features for writing tasks**

## Tags & Organization

```ts
import { task, tags } from "@trigger.dev/sdk";

export const processUser = task({
  id: "process-user",
  run: async (payload: { userId: string; orgId: string }, { ctx }) => {
    // Add tags during execution
    await tags.add(`user_${payload.userId}`);
    await tags.add(`org_${payload.orgId}`);

    return { processed: true };
  },
});

// Trigger with tags
await processUser.trigger(
  { userId: "123", orgId: "abc" },
  { tags: ["priority", "user_123", "org_abc"] } // Max 10 tags per run
);

// Subscribe to tagged runs
for await (const run of runs.subscribeToRunsWithTag("user_123")) {
  console.log(`User task ${run.id}: ${run.status}`);
}
```

**Tag Best Practices:**

- Use prefixes: `user_123`, `org_abc`, `video:456`
- Max 10 tags per run, 1-64 characters each
- Tags don't propagate to child tasks automatically

## Batch Triggering v2

Enhanced batch triggering with larger payloads and streaming ingestion.

### Limits

- **Maximum batch size**: 1,000 items (increased from 500)
- **Payload per item**: 3MB each (increased from 1MB combined)
- Payloads > 512KB automatically offload to object storage

### Rate Limiting (per environment)

| Tier | Bucket Size | Refill Rate |
|------|-------------|-------------|
| Free | 1,200 runs | 100 runs/10 sec |
| Hobby | 5,000 runs | 500 runs/5 sec |
| Pro | 5,000 runs | 500 runs/5 sec |

### Concurrent Batch Processing

| Tier | Concurrent Batches |
|------|-------------------|
| Free | 1 |
| Hobby | 10 |
| Pro | 10 |

### Usage

```ts
import { myTask } from "./trigger/myTask";

// Basic batch trigger (up to 1,000 items)
const runs = await myTask.batchTrigger([
  { payload: { userId: "user-1" } },
  { payload: { userId: "user-2" } },
  { payload: { userId: "user-3" } },
]);

// Batch trigger with wait
const results = await myTask.batchTriggerAndWait([
  { payload: { userId: "user-1" } },
  { payload: { userId: "user-2" } },
]);

for (const result of results) {
  if (result.ok) {
    console.log("Result:", result.output);
  }
}

// With per-item options
const batchHandle = await myTask.batchTrigger([
  {
    payload: { userId: "123" },
    options: {
      idempotencyKey: "user-123-batch",
      tags: ["priority"],
    },
  },
  {
    payload: { userId: "456" },
    options: {
      idempotencyKey: "user-456-batch",
    },
  },
]);
```

## Debouncing

Consolidate multiple triggers into a single execution by debouncing task runs with a unique key and delay window.

### Use Cases

- **User activity updates**: Batch rapid user actions into a single run
- **Webhook deduplication**: Handle webhook bursts without redundant processing
- **Search indexing**: Combine document updates instead of processing individually
- **Notification batching**: Group notifications to prevent user spam

### Basic Usage

```ts
await myTask.trigger(
  { userId: "123" },
  {
    debounce: {
      key: "user-123-update",  // Unique identifier for debounce group
      delay: "5s",              // Wait duration ("5s", "1m", or milliseconds)
    },
  }
);
```

### Execution Modes

**Leading Mode** (default): Uses payload/options from the first trigger; subsequent triggers only reschedule execution time.

```ts
// First trigger sets the payload
await myTask.trigger({ action: "first" }, {
  debounce: { key: "my-key", delay: "10s" }
});

// Second trigger only reschedules - payload remains "first"
await myTask.trigger({ action: "second" }, {
  debounce: { key: "my-key", delay: "10s" }
});
// Task executes with { action: "first" }
```

**Trailing Mode**: Uses payload/options from the most recent trigger.

```ts
await myTask.trigger(
  { data: "latest-value" },
  {
    debounce: {
      key: "trailing-example",
      delay: "10s",
      mode: "trailing",
    },
  }
);
```

In trailing mode, these options update with each trigger:
- `payload` — task input data
- `metadata` — run metadata
- `tags` — run tags (replaces existing)
- `maxAttempts` — retry attempts
- `maxDuration` — maximum compute time
- `machine` — machine preset

### Important Notes

- Idempotency keys take precedence over debounce settings
- Compatible with `triggerAndWait()` — parent runs block correctly on debounced execution
- Debounce key is scoped to the task

## Concurrency & Queues

```ts
import { task, queue } from "@trigger.dev/sdk";

// Shared queue for related tasks
const emailQueue = queue({
  name: "email-processing",
  concurrencyLimit: 5, // Max 5 emails processing simultaneously
});

// Task-level concurrency
export const oneAtATime = task({
  id: "sequential-task",
  queue: { concurrencyLimit: 1 }, // Process one at a time
  run: async (payload) => {
    // Critical section - only one instance runs
  },
});

// Per-user concurrency
export const processUserData = task({
  id: "process-user-data",
  run: async (payload: { userId: string }) => {
    // Override queue with user-specific concurrency
    await childTask.trigger(payload, {
      queue: {
        name: `user-${payload.userId}`,
        concurrencyLimit: 2,
      },
    });
  },
});

export const emailTask = task({
  id: "send-email",
  queue: emailQueue, // Use shared queue
  run: async (payload: { to: string }) => {
    // Send email logic
  },
});
```

## Error Handling & Retries

```ts
import { task, retry, AbortTaskRunError } from "@trigger.dev/sdk";

export const resilientTask = task({
  id: "resilient-task",
  retry: {
    maxAttempts: 10,
    factor: 1.8, // Exponential backoff multiplier
    minTimeoutInMs: 500,
    maxTimeoutInMs: 30_000,
    randomize: false,
  },
  catchError: async ({ error, ctx }) => {
    // Custom error handling
    if (error.code === "FATAL_ERROR") {
      throw new AbortTaskRunError("Cannot retry this error");
    }

    // Log error details
    console.error(`Task ${ctx.task.id} failed:`, error);

    // Allow retry by returning nothing
    return { retryAt: new Date(Date.now() + 60000) }; // Retry in 1 minute
  },
  run: async (payload) => {
    // Retry specific operations
    const result = await retry.onThrow(
      async () => {
        return await unstableApiCall(payload);
      },
      { maxAttempts: 3 }
    );

    // Conditional HTTP retries
    const response = await retry.fetch("https://api.example.com", {
      retry: {
        maxAttempts: 5,
        condition: (response, error) => {
          return response?.status === 429 || response?.status >= 500;
        },
      },
    });

    return result;
  },
});
```

## Machines & Performance

```ts
export const heavyTask = task({
  id: "heavy-computation",
  machine: { preset: "large-2x" }, // 8 vCPU, 16 GB RAM
  maxDuration: 1800, // 30 minutes timeout
  run: async (payload, { ctx }) => {
    // Resource-intensive computation
    if (ctx.machine.preset === "large-2x") {
      // Use all available cores
      return await parallelProcessing(payload);
    }

    return await standardProcessing(payload);
  },
});

// Override machine when triggering
await heavyTask.trigger(payload, {
  machine: { preset: "medium-1x" }, // Override for this run
});
```

**Machine Presets:**

- `micro`: 0.25 vCPU, 0.25 GB RAM
- `small-1x`: 0.5 vCPU, 0.5 GB RAM (default)
- `small-2x`: 1 vCPU, 1 GB RAM
- `medium-1x`: 1 vCPU, 2 GB RAM
- `medium-2x`: 2 vCPU, 4 GB RAM
- `large-1x`: 4 vCPU, 8 GB RAM
- `large-2x`: 8 vCPU, 16 GB RAM

## Idempotency

```ts
import { task, idempotencyKeys } from "@trigger.dev/sdk";

export const paymentTask = task({
  id: "process-payment",
  retry: {
    maxAttempts: 3,
  },
  run: async (payload: { orderId: string; amount: number }) => {
    // Automatically scoped to this task run, so if the task is retried, the idempotency key will be the same
    const idempotencyKey = await idempotencyKeys.create(`payment-${payload.orderId}`);

    // Ensure payment is processed only once
    await chargeCustomer.trigger(payload, {
      idempotencyKey,
      idempotencyKeyTTL: "24h", // Key expires in 24 hours
    });
  },
});

// Payload-based idempotency
import { createHash } from "node:crypto";

function createPayloadHash(payload: any): string {
  const hash = createHash("sha256");
  hash.update(JSON.stringify(payload));
  return hash.digest("hex");
}

export const deduplicatedTask = task({
  id: "deduplicated-task",
  run: async (payload) => {
    const payloadHash = createPayloadHash(payload);
    const idempotencyKey = await idempotencyKeys.create(payloadHash);

    await processData.trigger(payload, { idempotencyKey });
  },
});
```

## Metadata & Progress Tracking

```ts
import { task, metadata } from "@trigger.dev/sdk";

export const batchProcessor = task({
  id: "batch-processor",
  run: async (payload: { items: any[] }, { ctx }) => {
    const totalItems = payload.items.length;

    // Initialize progress metadata
    metadata
      .set("progress", 0)
      .set("totalItems", totalItems)
      .set("processedItems", 0)
      .set("status", "starting");

    const results = [];

    for (let i = 0; i < payload.items.length; i++) {
      const item = payload.items[i];

      // Process item
      const result = await processItem(item);
      results.push(result);

      // Update progress
      const progress = ((i + 1) / totalItems) * 100;
      metadata
        .set("progress", progress)
        .increment("processedItems", 1)
        .append("logs", `Processed item ${i + 1}/${totalItems}`)
        .set("currentItem", item.id);
    }

    // Final status
    metadata.set("status", "completed");

    return { results, totalProcessed: results.length };
  },
});

// Update parent metadata from child task
export const childTask = task({
  id: "child-task",
  run: async (payload, { ctx }) => {
    // Update parent task metadata
    metadata.parent.set("childStatus", "processing");
    metadata.root.increment("childrenCompleted", 1);

    return { processed: true };
  },
});
```

## Logging & Tracing

```ts
import { task, logger } from "@trigger.dev/sdk";

export const tracedTask = task({
  id: "traced-task",
  run: async (payload, { ctx }) => {
    logger.info("Task started", { userId: payload.userId });

    // Custom trace with attributes
    const user = await logger.trace(
      "fetch-user",
      async (span) => {
        span.setAttribute("user.id", payload.userId);
        span.setAttribute("operation", "database-fetch");

        const userData = await database.findUser(payload.userId);
        span.setAttribute("user.found", !!userData);

        return userData;
      },
      { userId: payload.userId }
    );

    logger.debug("User fetched", { user: user.id });

    try {
      const result = await processUser(user);
      logger.info("Processing completed", { result });
      return result;
    } catch (error) {
      logger.error("Processing failed", {
        error: error.message,
        userId: payload.userId,
      });
      throw error;
    }
  },
});
```

## Hidden Tasks

```ts
// Hidden task - not exported, only used internally
const internalProcessor = task({
  id: "internal-processor",
  run: async (payload: { data: string }) => {
    return { processed: payload.data.toUpperCase() };
  },
});

// Public task that uses hidden task
export const publicWorkflow = task({
  id: "public-workflow",
  run: async (payload: { input: string }) => {
    // Use hidden task internally
    const result = await internalProcessor.triggerAndWait({
      data: payload.input,
    });

    if (result.ok) {
      return { output: result.output.processed };
    }

    throw new Error("Internal processing failed");
  },
});
```

## Best Practices

- **Concurrency**: Use queues to prevent overwhelming external services
- **Retries**: Configure exponential backoff for transient failures
- **Idempotency**: Always use for payment/critical operations
- **Metadata**: Track progress for long-running tasks
- **Machines**: Match machine size to computational requirements
- **Tags**: Use consistent naming patterns for filtering
- **Debouncing**: Use for user activity, webhooks, and notification batching
- **Batch triggering**: Use for bulk operations up to 1,000 items
- **Error Handling**: Distinguish between retryable and fatal errors

Design tasks to be stateless, idempotent, and resilient to failures. Use metadata for state tracking and queues for resource management.

<!-- TRIGGER.DEV advanced-tasks END -->


## No automatic MCP builds — explicit user rule, 6 November 2026
Website, worker and combined-release approval does not authorize building or deploying the MCP service/project. Require explicit MCP-build authorization. Check Git/CI/deployment fanout before pushing; do not silently change project settings/connections. Continue separately authorized website/worker work. This rule persists until the user changes it.

## Global preserve existing functionality — explicit user instruction, 6 November 2026
Preserve existing functionality across fixes, refactors, migrations and releases. If the user has not explicitly requested removing, disabling, hiding or materially restricting an existing capability, ask for and obtain their explicit permission before doing so. A provider change, general fix, or deployment approval does not grant permission to drop a working capability or silently substitute a weaker mode. If a proposed change conflicts with existing behavior, explain the exact capability affected, why, and the available alternatives. Continue independent work that preserves the feature while awaiting a decision. Applies across all projects until explicitly changed.

## User-reported issue ledger

Record each issue the user reports in docs/ISSUES_LEDGER.md at intake. Append verification and status updates under its stable ID, link related engineering incidents, and keep open checks visible.

## Website build and deployment authorization — updated 6 November 2026

A request to run the website locally authorizes the local development server and its compilation without separate confirmation. A real Vercel deployment or action that triggers one requires explicit user authorization. This supersedes the prior no-build rule for local website development only. Existing restrictions on other targets, including the no-automatic-MCP-build rule, still apply.
