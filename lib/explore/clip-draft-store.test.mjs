import assert from "node:assert/strict";
import test from "node:test";
import { ExploreClipDraftStore } from "./clip-draft-store.ts";
import { hookKeyframeGenerationInputKey } from "../../worker/src/lib/hook-keyframe-generation-contract.ts";
import { createHookSourceTimeline } from "../../worker/src/lib/hook-source-timeline.ts";

const OWNER = "owner-clip-draft-store";
const ASSET_ID = "11111111-1111-4111-8111-111111111111";
const JOB_ID = "22222222-2222-4222-8222-222222222222";
const REQ_KEY = "33333333-3333-4333-8333-333333333333";

function mockDb(assetRow, jobRow) {
  return {
    from(table) {
      const filters = {};
      const chain = {
        select: () => chain,
        eq(col, val) {
          filters[col] = val;
          return chain;
        },
        maybeSingle: async () => {
          if (table === "media_assets") {
            const match =
              assetRow &&
              assetRow.user_id === filters.user_id &&
              assetRow.id === filters.id;
            return { data: match ? assetRow : null, error: null };
          }
          if (table === "background_jobs") {
            const match =
              jobRow &&
              jobRow.user_id === filters.user_id &&
              jobRow.id === filters.id;
            return { data: match ? jobRow : null, error: null };
          }
          return { data: null, error: null };
        },
      };
      return chain;
    },
  };
}

const baseAsset = {
  id: ASSET_ID,
  user_id: OWNER,
  source_record_id: JOB_ID,
  status: "ready",
  collection: "video",
  deleted_at: null,
};

function makeHookEditing(trimEndMs) {
  return {
    version: 1,
    format: "hook",
    trimStartMs: 0,
    trimEndMs,
    originalVolume: 1,
    musicVolume: 0.2,
    text: null,
    textOverlays: [
      {
        value: "POV: you stopped doing this manually",
        width: 0.84,
        y: 0.18,
        fontSize: 48,
        color: "#ffffff",
        startMs: 0,
        endMs: trimEndMs,
      },
    ],
  };
}

test("ExploreClipDraftStore.initialContent preserves Automatic Hook Text on Motion Control & DB Hook jobs without hookSourceTimeline", async () => {
  const editing = makeHookEditing(4300);
  const job = {
    id: JOB_ID,
    user_id: OWNER,
    job_type: "generate_hook_video",
    status: "completed",
    input_json: {
      exploreFormat: "hook",
      referenceId: "hook-db-motion-01",
      model: "kling_motion_control",
      automaticHookText: {
        version: 1,
        requestKey: REQ_KEY,
        source: {
          format: "hook",
          referenceId: "hook-db-motion-01",
          sourceSha256: "a".repeat(64),
        },
      },
    },
    output_json: {
      mediaAssetId: ASSET_ID,
      durationSeconds: 4.3,
      automaticHookText: {
        version: 1,
        requestKey: REQ_KEY,
        status: "ready",
        editing,
      },
    },
  };

  const store = new ExploreClipDraftStore(mockDb(baseAsset, job));
  const initial = await store.initialContent(OWNER, ASSET_ID, "hook");
  assert.ok(initial, "Motion Control Hook job with ready automaticHookText must return initialContent");
  assert.equal(initial.sourceAssetId, ASSET_ID);
  assert.equal(initial.editing.format, "hook");
  assert.equal(initial.editing.trimStartMs, 0);
  assert.equal(initial.editing.trimEndMs, 4300);
  assert.equal(initial.editing.textOverlays?.length, 1);
  assert.equal(initial.editing.textOverlays?.[0]?.value, "POV: you stopped doing this manually");

  // Tolerance within 100ms (e.g. rounded output durationSeconds 4.35 vs 4300ms) still passes
  const withinToleranceJob = {
    ...job,
    output_json: { ...job.output_json, durationSeconds: 4.35 },
  };
  const tolerantInitial = await new ExploreClipDraftStore(
    mockDb(baseAsset, withinToleranceJob),
  ).initialContent(OWNER, ASSET_ID, "hook");
  assert.ok(tolerantInitial);
  assert.equal(tolerantInitial.editing.trimEndMs, 4300);
});

test("ExploreClipDraftStore.initialContent rejects invalid, needs_review, mismatched, or missing automaticHookText on non-timeline Hook jobs", async () => {
  const validEditing = makeHookEditing(4300);
  const validJob = {
    id: JOB_ID,
    user_id: OWNER,
    job_type: "generate_hook_video",
    status: "completed",
    input_json: {
      exploreFormat: "hook",
      referenceId: "hook-db-motion-01",
      automaticHookText: {
        version: 1,
        requestKey: REQ_KEY,
        source: { format: "hook", referenceId: "hook-db-motion-01" },
      },
    },
    output_json: {
      mediaAssetId: ASSET_ID,
      durationSeconds: 4.3,
      automaticHookText: {
        version: 1,
        requestKey: REQ_KEY,
        status: "ready",
        editing: validEditing,
      },
    },
  };

  const invalidCases = [
    // No automaticHookText plan
    { ...validJob, input_json: { exploreFormat: "hook", referenceId: "hook-db-motion-01" } },
    // status !== ready
    {
      ...validJob,
      output_json: {
        ...validJob.output_json,
        automaticHookText: { version: 1, requestKey: REQ_KEY, status: "needs_review" },
      },
    },
    // requestKey mismatch
    {
      ...validJob,
      output_json: {
        ...validJob.output_json,
        automaticHookText: { version: 1, requestKey: "wrong-key", status: "ready", editing: validEditing },
      },
    },
    // referenceId mismatch
    {
      ...validJob,
      input_json: { ...validJob.input_json, referenceId: "other-hook-id" },
    },
    // format mismatch inside plan
    {
      ...validJob,
      input_json: {
        ...validJob.input_json,
        automaticHookText: {
          ...validJob.input_json.automaticHookText,
          source: { format: "wall_text", referenceId: "hook-db-motion-01" },
        },
      },
    },
    // durationMs < 500
    {
      ...validJob,
      output_json: {
        ...validJob.output_json,
        durationSeconds: 0.4,
        automaticHookText: {
          version: 1,
          requestKey: REQ_KEY,
          status: "ready",
          editing: makeHookEditing(400),
        },
      },
    },
    // trimEndMs drift > 100ms
    {
      ...validJob,
      output_json: {
        ...validJob.output_json,
        durationSeconds: 5.0,
      },
    },
  ];

  for (const jobCase of invalidCases) {
    const result = await new ExploreClipDraftStore(mockDb(baseAsset, jobCase)).initialContent(
      OWNER,
      ASSET_ID,
      "hook",
    );
    assert.equal(result, null);
  }
});

test("ExploreClipDraftStore.initialContent preserves existing v5 hookSourceTimeline path untouched", async () => {
  const receipt = {
    version: 5,
    purpose: "hook_starting_frame",
    ownerId: OWNER,
    draftId: "44444444-4444-4444-8444-444444444444",
    referenceId: "hook-v5-ref",
    sourceSha256: "b".repeat(64),
    sourceFrame: { index: 0, timeSeconds: 0, width: 720, height: 1280, sha256: "c".repeat(64) },
    personImageAssetIds: ["55555555-5555-4555-8555-555555555555"],
    instructions: "Keep opening.",
    promptVersion: 7,
    promptSha256: "d".repeat(64),
    imageModel: "nano_banana_2",
  };
  receipt.preparationInputKey = JSON.stringify({
    version: 4,
    ownerId: receipt.ownerId,
    draftId: receipt.draftId,
    referenceId: receipt.referenceId,
    sourceSha256: receipt.sourceSha256,
    sourceFrame: receipt.sourceFrame,
    imageAssetIds: receipt.personImageAssetIds,
    instructions: receipt.instructions,
    imageModel: receipt.imageModel,
  });
  receipt.inputKey = hookKeyframeGenerationInputKey(receipt);

  const timeline = createHookSourceTimeline(receipt, 2.433, 4);
  const editing = makeHookEditing(timeline.trimEndMs);
  const v5Job = {
    id: JOB_ID,
    user_id: OWNER,
    job_type: "generate_hook_video",
    status: "completed",
    input_json: {
      exploreFormat: "hook",
      referenceId: "hook-v5-ref",
      durationSeconds: 4,
      startingFrameReceipt: receipt,
      hookSourceTimeline: timeline,
    },
    output_json: {
      mediaAssetId: ASSET_ID,
      durationSeconds: 4,
      initialHookEdit: editing,
    },
  };

  const initial = await new ExploreClipDraftStore(mockDb(baseAsset, v5Job)).initialContent(
    OWNER,
    ASSET_ID,
    "hook",
  );
  assert.ok(initial);
  assert.equal(initial.editing.trimEndMs, timeline.trimEndMs);
});
