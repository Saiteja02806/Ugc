import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mock, test } from "node:test";
import sharp from "sharp";

// Configure storage & OpenRouter test env BEFORE importing API or compiled worker modules.
process.env.GCP_STORAGE_BUCKET = "character-e2e-public";
process.env.GCP_STORAGE_PUBLIC_BASE_URL = "https://character-e2e.example.test";
process.env.GCP_PRIVATE_MEDIA_BUCKET = "character-e2e-private";
process.env.OPENROUTER_API_KEY = "test-openrouter-key-zero-spend";

const OWNER = "firebase-owner-e2e";
const PUBLIC_BASE = "https://character-e2e.example.test";
const PRIVATE_BASE = "https://storage.googleapis.com/character-e2e-private";

// Real 9:16 PNG bytes produced by sharp (zero network, real image decoding/resizing).
const PROVIDER_PNG_9_16 = await sharp({
  create: { width: 360, height: 640, channels: 3, background: { r: 214, g: 176, b: 146 } },
}).png().toBuffer();

const UPLOADED_REF_PNG = await sharp({
  create: { width: 240, height: 320, channels: 3, background: { r: 92, g: 128, b: 184 } },
}).png().toBuffer();

// In-memory GCS bucket + OpenRouter HTTP capture (ZERO real network or paid calls).
const gcsObjects = new Map();
const openRouterCalls = [];
const privateSignCalls = [];

mock.module(new URL("../../worker/dist/lib/storage.js", import.meta.url), {
  namedExports: {
    getStoredObject: async (key) => {
      const hit = gcsObjects.get(key);
      return hit ? { key, url: hit.url } : null;
    },
    downloadStoredObjectBuffer: async (key) => {
      const hit = gcsObjects.get(key);
      if (!hit) throw new Error(`Missing staged GCS object: ${key}`);
      return hit.buffer;
    },
    uploadBufferToStorage: async ({ key, buffer, contentType }) => {
      const clean = key.replace(/^\//, "");
      const url = `${PUBLIC_BASE}/${clean}`;
      gcsObjects.set(clean, { key: clean, url, buffer, contentType });
      return { key: clean, url };
    },
    getStorageProviderName: () => "gcp",
  },
});

mock.module(new URL("../../worker/dist/lib/private-media.js", import.meta.url), {
  namedExports: {
    resolveOwnedPrivateMediaUrl: async (url, owner) => {
      if (url.startsWith(`${PRIVATE_BASE}/`)) {
        privateSignCalls.push({ url, owner });
        const key = url.slice(`${PRIVATE_BASE}/`.length);
        return `https://signed-private.example.test/${key}?sig=test`;
      }
      return url;
    },
    workerMediaReadUrl: async () => assert.fail("Unexpected workerMediaReadUrl call"),
    isPrivateMedia: () => false,
    privateMediaBucket: () => "character-e2e-private",
    validatePrivateMediaKey: (k) => k,
    privateKeyFromUrl: () => null,
  },
});

mock.method(globalThis, "fetch", async (rawUrl, init) => {
  const url = String(rawUrl);

  // Serve generated public portraits and signed private uploads to downloadReferenceImageContext
  if (url.startsWith(`${PUBLIC_BASE}/`)) {
    const key = url.slice(`${PUBLIC_BASE}/`.length);
    const obj = gcsObjects.get(key);
    assert.ok(obj, `Expected public GCS object at ${key}`);
    return new Response(obj.buffer, {
      status: 200,
      headers: { "content-type": obj.contentType || "image/png", "content-length": String(obj.buffer.byteLength) },
    });
  }
  if (url.startsWith("https://signed-private.example.test/")) {
    return new Response(UPLOADED_REF_PNG, {
      status: 200,
      headers: { "content-type": "image/png", "content-length": String(UPLOADED_REF_PNG.byteLength) },
    });
  }

  // OpenRouter Seedream key preflight check
  if (url === "https://openrouter.ai/api/v1/key") {
    openRouterCalls.push({ endpoint: "/key", method: init?.method ?? "GET" });
    return Response.json({ data: { is_management_key: false, limit_remaining: 25 } });
  }

  // OpenRouter Seedream image generation endpoint
  if (url === "https://openrouter.ai/api/v1/images") {
    const body = JSON.parse(String(init?.body ?? "{}"));
    openRouterCalls.push({ endpoint: "/images", method: init?.method, body });
    return new Response(
      JSON.stringify({
        data: [{ b64_json: PROVIDER_PNG_9_16.toString("base64"), media_type: "image/png" }],
        usage: { cost: 0.045 },
      }),
      { status: 200, headers: { "content-type": "application/json", "x-request-id": "req-seedream-e2e" } },
    );
  }

  // OpenRouter Gemini 3 Pro / Nano Banana 2.1 chat completions image endpoint
  if (url === "https://openrouter.ai/api/v1/chat/completions") {
    const body = JSON.parse(String(init?.body ?? "{}"));
    openRouterCalls.push({ endpoint: "/chat/completions", method: init?.method, body });
    return Response.json({
      id: `req-or-${openRouterCalls.length}`,
      model: body.model,
      choices: [
        {
          finish_reason: "stop",
          message: {
            images: [{ image_url: { url: `data:image/png;base64,${PROVIDER_PNG_9_16.toString("base64")}` } }],
          },
        },
      ],
    });
  }

  assert.fail(`Unexpected outbound HTTP call in E2E wiring test: ${url}`);
});

// Import REAL API handlers, identity service, sheet prompt helpers, and REAL compiled worker job!
const { createCharacterGenerationHandlers } = await import("./generation-api.ts");
const { characterAccessFromCredits, characterRequestCount } = await import("./access-policy.ts");
const { CharacterGenerationError } = await import("./generation-service.ts");
const {
  createCharacterIdentityService,
  serializeCharacterHistoryImage,
} = await import("./identity-service.ts");
const {
  buildCharacterSheetPrompt,
  CHARACTER_STARTER_PROMPTS,
  DEFAULT_CHARACTER_CREATOR_MODEL,
  DEFAULT_CHARACTER_SKILL_IDS,
  getCharacterSheetImageCount,
} = await import("./character-sheet-prompt.ts");
const { runGenerateImageJob } = await import("../../worker/dist/jobs/generate-image.js");

/**
 * Mirrors EVERY validation constraint in SQL RPC `character_create_reserved_generation_batch_v2`
 * (`supabase/migrations/20261009111108_character_seedream_sunburst_models.sql`) so any mismatch
 * between API payloads and Postgres RPC checks fails loudly.
 */
function assertPassesPostgresRpcV2(input) {
  assert.match(input.batchId, /^[0-9a-f]{64}$/);
  assert.match(input.fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(input.useFreeAllowance, false);
  assert.ok(input.inputs.length >= 1 && input.inputs.length <= 3);
  assert.ok(Number.isInteger(input.amountPerImage) && input.amountPerImage >= 1);

  const allowedModels = new Set([
    "gpt_image",
    "gemini_3_pro",
    "nano_banana_2",
    "seedream_5_pro",
    "seedream_5_5",
    "gpt_image_2_5",
    "gpt_image_2_6",
  ]);
  const uuidRe = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

  input.inputs.forEach((item, index) => {
    assert.equal(item.characterSource, "ugc-pilot-characters");
    assert.equal(item.characterVersion, 2);
    assert.equal(item.characterRequestFingerprint, input.fingerprint);
    assert.equal(item.batchId, input.batchId);
    assert.equal(item.candidateIndex, index + 1);
    assert.equal(item.batchSize, input.inputs.length);
    assert.ok(allowedModels.has(item.model), `SQL RPC rejects model ${item.model}`);
    assert.match(item.generationId, uuidRe);
    assert.equal(typeof item.prompt, "string");
    assert.ok(item.prompt.trim().length > 0);
    const maxLen = item.model === "seedream_5_pro" || item.model === "seedream_5_5" ? 4000 : 32000;
    assert.ok(item.prompt.length <= maxLen, `SQL RPC prompt length limit exceeded for ${item.model}`);
    assert.equal(item.mode, "custom");
    assert.equal(item.promptSource, "user");
    assert.equal("characterSpec" in item, false);
    assert.equal("characterPlan" in item, false);
    assert.equal("gender" in item, false);
    assert.equal(item.businessProfileId, null);
    assert.equal(item.businessProfileVersion, null);
  });
}

function createEndToEndHarness() {
  const jobs = new Map();
  const jobsByIdempotency = new Map();
  const assets = new Map();
  const providerOps = new Map();
  let creditsRemaining = 100;
  const imageCreditCost = 5;

  const identityStore = {
    async getJob(jobId, userId) {
      const job = jobs.get(jobId);
      return job && job.userId === userId ? job : null;
    },
    async getJobs(jobIds, userId) {
      return jobIds.map((id) => jobs.get(id)).filter((j) => j && j.userId === userId);
    },
    async getAsset(assetId, userId) {
      const asset = assets.get(assetId);
      return asset && asset.user_id === userId ? asset : null;
    },
    async getCandidateAsset(jobId, userId) {
      return [...assets.values()].find(
        (a) => a.user_id === userId && a.source_type === "generated_image" && a.source_record_id === jobId && a.deleted_at === null,
      ) ?? null;
    },
    async listSelectedAssets(userId) {
      return [...assets.values()].filter(
        (a) => a.user_id === userId && a.collection === "influencer" && a.source_type === "generated_image" && a.status === "ready" && a.deleted_at === null,
      );
    },
    async promoteCandidate({ asset, marker, name, userId }) {
      const row = assets.get(asset.id);
      if (!row || row.user_id !== userId || row.collection !== "image") return false;
      row.collection = "influencer";
      row.title = name;
      row.metadata = { ...(row.metadata ?? {}), characterIdentity: marker };
      row.updated_at = marker.selectedAt;
      return true;
    },
  };

  const identityService = createCharacterIdentityService(identityStore);

  const handlers = createCharacterGenerationHandlers({
    authenticate: async () => ({ uid: OWNER }),
    getAccess: async () => characterAccessFromCredits(true, creditsRemaining, imageCreditCost),
    requireRuntime: () => {},
    deliverUsage: async () => {},
    generation: {
      getExistingJob: async (key, userId) => {
        const job = jobsByIdempotency.get(key);
        return job && job.userId === userId ? job : null;
      },
      requireAccess: async (_userId, req) => {
        const count = characterRequestCount(characterAccessFromCredits(true, creditsRemaining, imageCreditCost), req);
        if (!count) throw new CharacterGenerationError("INSUFFICIENT_CREDITS", "Not enough credits", 402);
        return { count, useFreeAllowance: false };
      },
      getReference: async (id, userId) => {
        const trusted = await identityService.get(id, userId);
        return trusted ? { id: trusted.id, userId: trusted.userId, referenceImageUrl: trusted.referenceImageUrl } : null;
      },
      getReferenceAsset: async (id, userId) => identityStore.getAsset(id, userId),
      reserveBatch: async (reservationInput) => {
        assertPassesPostgresRpcV2(reservationInput);
        const total = reservationInput.amountPerImage * reservationInput.inputs.length;
        if (creditsRemaining < total) throw new CharacterGenerationError("INSUFFICIENT_CREDITS", "Not enough credits", 402);
        creditsRemaining -= total;

        return reservationInput.inputs.map((input, idx) => {
          const key = `character:${reservationInput.batchId}:${idx + 1}`;
          const job = {
            id: randomUUID(),
            userId: reservationInput.userId,
            jobType: "generate_image",
            status: "queued",
            input,
            output: null,
            outputReference: null,
            idempotencyKey: key,
            queueName: "ai-generation",
            queueProvider: "gcp",
            queueMessageId: null,
            attemptCount: 0,
            maxAttempts: 3,
            errorCode: null,
            errorMessage: null,
            progress: null,
            stage: null,
            createdAt: "2026-11-22T12:00:00.000Z",
            updatedAt: "2026-11-22T12:00:00.000Z",
          };
          jobs.set(job.id, job);
          jobsByIdempotency.set(key, job);
          return job;
        });
      },
      dispatch: async (job) => job,
      getImageCreditCost: () => imageCreditCost,
    },
    getJob: async (jobId, userId) => {
      const job = jobs.get(jobId);
      return job && job.userId === userId ? job : null;
    },
    getAsset: async (assetId, userId) => identityStore.getAsset(assetId, userId),
  });

  /**
   * Executes the REAL compiled `worker/dist/jobs/generate-image.js` and mirrors
   * `complete_background_job` inserting into `media_assets`.
   */
  async function executeWorkerForJob(jobId) {
    const job = jobs.get(jobId);
    assert.ok(job, `Job ${jobId} not found`);
    const workerRow = {
      id: job.id,
      user_id: job.userId,
      project_id: "ai-studio",
      job_type: "generate_image",
      status: "processing",
      input_json: job.input,
      output_json: null,
      output_reference: null,
    };

    const output = await runGenerateImageJob(workerRow, {
      checkpoint: async () => {},
      store: {
        reserveGenerationProviderOperation: async ({ jobId: jId, operationKey, requestFingerprint, metadata }) => {
          const opKey = `${jId}:${operationKey}`;
          const existing = providerOps.get(opKey);
          if (existing) return { shouldSubmit: false, operation: existing };
          const op = { status: "reserved", request_fingerprint: requestFingerprint, metadata: metadata ?? {} };
          providerOps.set(opKey, op);
          return { shouldSubmit: true, operation: op };
        },
        markGenerationProviderSubmitted: async () => {},
        markGenerationProviderSucceeded: async ({ jobId: jId, operationKey, metadata }) => {
          const op = providerOps.get(`${jId}:${operationKey}`);
          if (op) {
            op.status = "provider_succeeded";
            op.metadata = { ...(op.metadata ?? {}), ...(metadata ?? {}) };
          }
        },
        markGenerationProviderFailed: async () => {},
        markGenerationOutputPersisted: async ({ jobId: jId, operationKey, metadata, outputReference, outputUrl }) => {
          const op = providerOps.get(`${jId}:${operationKey}`);
          if (op) {
            op.status = "output_persisted";
            op.metadata = { ...(op.metadata ?? {}), ...(metadata ?? {}), outputReference, outputUrl };
          }
        },
      },
    });

    // Mirror SQL `complete_background_job` (inserts media_assets & merges mediaAssetId into output_json)
    const fileSizeBytes =
      typeof output.fileSizeBytes === "number" && Number.isInteger(output.fileSizeBytes) && output.fileSizeBytes > 0
        ? output.fileSizeBytes
        : null;
    const asset = {
      id: randomUUID(),
      user_id: job.userId,
      project_id: "ai-studio",
      collection: "image",
      source_type: "generated_image",
      source_record_id: job.id,
      title: "AI Influencer",
      mime_type: "image/png",
      file_size_bytes: fileSizeBytes,
      width: output.width,
      height: output.height,
      ratio: output.ratio,
      storage_key: output.key,
      url: output.url,
      status: "ready",
      deleted_at: null,
      metadata: {},
      created_at: "2026-11-22T12:00:05.000Z",
      updated_at: "2026-11-22T12:00:05.000Z",
    };
    assets.set(asset.id, asset);
    job.status = "completed";
    job.output = { ...output, mediaAssetId: asset.id };
    job.outputReference = output.key;
    return { output, asset };
  }

  return {
    handlers,
    identityService,
    jobs,
    assets,
    executeWorkerForJob,
    getCredits: () => creditsRemaining,
  };
}

function postGenerate(body) {
  return new Request("https://www.getugcpilot.com/api/characters/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function getStatus(jobId) {
  return new Request(`https://www.getugcpilot.com/api/characters/status?jobId=${jobId}`);
}

test("E2E 1: Default Character creation (Gemini 3 Pro 2K, no photo, realism presets) -> worker -> status -> History -> Save -> My Influencers", async () => {
  openRouterCalls.length = 0;
  const h = createEndToEndHarness();

  // 1. User opens /explore/build-character (default: Character mode, Gemini 3 Pro, 1 image, no sheet)
  const prompt = CHARACTER_STARTER_PROMPTS[0].prompt;
  const genRes = await h.handlers.generate(
    postGenerate({
      mode: "custom",
      model: DEFAULT_CHARACTER_CREATOR_MODEL,
      imageCount: 1,
      prompt,
      skillIds: [...DEFAULT_CHARACTER_SKILL_IDS],
      idempotencyKey: randomUUID(),
    }),
  );
  assert.equal(genRes.status, 202);
  const genBody = await genRes.json();
  assert.equal(genBody.ok, true);
  assert.equal(genBody.jobs.length, 1);
  assert.equal(h.getCredits(), 95);

  // 2. Worker executes real compiled generate-image.js -> OpenRouter Gemini 3 Pro 2K
  const { jobId } = genBody.jobs[0];
  const { output, asset } = await h.executeWorkerForJob(jobId);
  assert.equal(output.model, "gemini_3_pro");
  assert.equal(output.provider, "openrouter");
  assert.equal(output.width, 720);
  assert.equal(output.height, 1280);
  assert.ok(typeof output.fileSizeBytes === "number" && output.fileSizeBytes > 0, "Worker must emit positive fileSizeBytes");
  assert.equal(asset.file_size_bytes, output.fileSizeBytes);

  // Verify exact OpenRouter payload sent
  assert.equal(openRouterCalls.length, 1);
  assert.equal(openRouterCalls[0].endpoint, "/chat/completions");
  assert.equal(openRouterCalls[0].body.model, "google/gemini-3-pro-image");
  assert.deepEqual(openRouterCalls[0].body.image_config, { aspect_ratio: "9:16", image_size: "2K" });
  assert.equal(openRouterCalls[0].body.messages[0].content.length, 1); // Text only, no reference image
  assert.match(openRouterCalls[0].body.messages[0].content[0].text, /22-year-old woman/);
  assert.match(openRouterCalls[0].body.messages[0].content[0].text, /Authentic unretouched human skin texture/);

  // Verify actual output PNG uploaded to GCS is 720x1280
  const uploaded = gcsObjects.get(output.key);
  const meta = await sharp(uploaded.buffer).metadata();
  assert.equal(meta.width, 720);
  assert.equal(meta.height, 1280);

  // 3. Frontend polls GET /api/characters/status
  const statusRes = await h.handlers.status(getStatus(jobId));
  assert.equal(statusRes.status, 200);
  const statusBody = await statusRes.json();
  assert.equal(statusBody.ok, true);
  assert.equal(statusBody.job.status, "completed");
  assert.equal(statusBody.job.output.mediaAssetId, asset.id);
  assert.equal(statusBody.job.displayPrompt, prompt);
  assert.deepEqual(statusBody.job.skills.map((s) => s.id), ["realistic-skin", "natural-face"]);

  // 4. History serializer (also backs Explore Hook Video photo picker!)
  const beforeSaveHistory = serializeCharacterHistoryImage(h.jobs.get(jobId), asset, OWNER);
  assert.ok(beforeSaveHistory);
  assert.equal(beforeSaveHistory.saved, false);
  assert.equal(beforeSaveHistory.displayPrompt, prompt);

  // 5. User clicks "Save to My Influencers"
  const saved = await h.identityService.select({ jobId, userId: OWNER, name: "Maya" });
  assert.equal(saved.id, asset.id);
  assert.equal(saved.name, "Maya");
  assert.equal(saved.url, output.url);

  const list = await h.identityService.list(OWNER);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, asset.id);

  const afterSaveHistory = serializeCharacterHistoryImage(h.jobs.get(jobId), asset, OWNER);
  assert.equal(afterSaveHistory.saved, true);
});

test("E2E 2: Nano Banana 2.1 and Seedream 5.0 Pro route cleanly to their exact OpenRouter endpoints and slugs", async () => {
  const h = createEndToEndHarness();

  // Nano Banana 2.1
  openRouterCalls.length = 0;
  const nbRes = await h.handlers.generate(
    postGenerate({
      mode: "custom",
      model: "nano_banana_2",
      imageCount: 1,
      prompt: "28-year-old man at wooden desk by bright window, candid smartphone photo.",
      skillIds: ["realistic-skin"],
      idempotencyKey: randomUUID(),
    }),
  );
  assert.equal(nbRes.status, 202);
  const nbJob = (await nbRes.json()).jobs[0];
  await h.executeWorkerForJob(nbJob.jobId);
  assert.equal(openRouterCalls.length, 1);
  assert.equal(openRouterCalls[0].endpoint, "/chat/completions");
  assert.equal(openRouterCalls[0].body.model, "google/gemini-nano-banana-2.1");
  assert.deepEqual(openRouterCalls[0].body.image_config, { aspect_ratio: "9:16", image_size: "1K" });

  // Seedream 5.0 Pro
  openRouterCalls.length = 0;
  const sdRes = await h.handlers.generate(
    postGenerate({
      mode: "custom",
      model: "seedream_5_pro",
      imageCount: 1,
      prompt: "26-year-old woman in cozy cafe, natural morning light.",
      skillIds: ["natural-face"],
      idempotencyKey: randomUUID(),
    }),
  );
  assert.equal(sdRes.status, 202);
  const sdJob = (await sdRes.json()).jobs[0];
  await h.executeWorkerForJob(sdJob.jobId);
  assert.deepEqual(openRouterCalls.map((c) => c.endpoint), ["/key", "/images"]);
  assert.equal(openRouterCalls[1].body.model, "bytedance-seed/seedream-5-0-pro");
  assert.equal(openRouterCalls[1].body.aspect_ratio, "9:16");
  assert.equal(openRouterCalls[1].body.resolution, "1K");
});

test("E2E 3: 1-click Character Sheet from an UNSAVED portrait (including historical file_size_bytes: null) AND from a SAVED influencer (3-image angle pack)", async () => {
  const h = createEndToEndHarness();

  // Generate an initial character portrait first
  const initialRes = await h.handlers.generate(
    postGenerate({
      mode: "custom",
      model: "gemini_3_pro",
      imageCount: 1,
      prompt: CHARACTER_STARTER_PROMPTS[2].prompt,
      skillIds: [...DEFAULT_CHARACTER_SKILL_IDS],
      idempotencyKey: randomUUID(),
    }),
  );
  const initialJobId = (await initialRes.json()).jobs[0].jobId;
  const { asset: portraitAsset } = await h.executeWorkerForJob(initialJobId);

  // Simulate historical generated portrait where file_size_bytes was NULL in Postgres!
  portraitAsset.file_size_bytes = null;

  // A) Click "Character sheet" BEFORE saving -> 4-angle turnaround sheet (1 image) via referenceImageAssetId
  openRouterCalls.length = 0;
  const turnaroundPrompt = buildCharacterSheetPrompt({ style: "turnaround_sheet", notes: "" });
  const sheetRes = await h.handlers.generate(
    postGenerate({
      mode: "custom",
      model: "seedream_5_5",
      aspectRatio: "16:9",
      imageCount: getCharacterSheetImageCount("turnaround_sheet", 3),
      prompt: turnaroundPrompt,
      referenceImageAssetId: portraitAsset.id,
      idempotencyKey: randomUUID(),
    }),
  );
  assert.equal(sheetRes.status, 202, "Unsaved portrait with null file_size_bytes must succeed for Character sheet");
  const sheetBody = await sheetRes.json();
  assert.equal(sheetBody.jobs.length, 1);

  const { asset: sheetAsset } = await h.executeWorkerForJob(sheetBody.jobs[0].jobId);
  assert.deepEqual(openRouterCalls.map((c) => c.endpoint), ["/key", "/images"]);
  assert.equal(openRouterCalls[1].body.model, "bytedance-seed/seedream-5-5");
  assert.equal(openRouterCalls[1].body.aspect_ratio, "16:9");
  assert.equal(openRouterCalls[1].body.resolution, "2K");
  assert.match(openRouterCalls[1].body.prompt, /^Editorial white-studio character reference sheet — Keep the EXACT same person/);

  const sheetHistory = serializeCharacterHistoryImage(h.jobs.get(sheetBody.jobs[0].jobId), sheetAsset, OWNER);
  assert.equal(sheetHistory?.ratio, "16:9");
  assert.equal(sheetHistory?.width, 1280);
  assert.equal(sheetHistory?.height, 720);

  const sheetStatus = await (await h.handlers.status(getStatus(sheetBody.jobs[0].jobId))).json();
  assert.equal(sheetStatus.ok, true);
  assert.equal(sheetStatus.job.status, "completed");

  // B) Save the portrait to My Influencers, then generate a 3-image angle_pack via referenceCharacterId
  const savedInfluencer = await h.identityService.select({ jobId: initialJobId, userId: OWNER, name: "Priya" });
  openRouterCalls.length = 0;
  const packPrompt = buildCharacterSheetPrompt({ style: "angle_pack", notes: "plain white tee" });
  const packRes = await h.handlers.generate(
    postGenerate({
      mode: "custom",
      model: "gemini_3_pro",
      imageCount: getCharacterSheetImageCount("angle_pack", 3),
      prompt: packPrompt,
      referenceCharacterId: savedInfluencer.id,
      idempotencyKey: randomUUID(),
    }),
  );
  assert.equal(packRes.status, 202);
  const packBody = await packRes.json();
  assert.equal(packBody.jobs.length, 3);

  for (const job of packBody.jobs) {
    await h.executeWorkerForJob(job.jobId);
    const st = await (await h.handlers.status(getStatus(job.jobId))).json();
    assert.equal(st.job.status, "completed");
  }
  assert.equal(openRouterCalls.length, 3);
  for (const call of openRouterCalls) {
    assert.equal(call.body.messages[0].content.length, 2);
    assert.match(call.body.messages[0].content[0].text, /Additional styling direction: plain white tee/);
  }
});

test("E2E 4: Private uploaded reference photo stores canonical URL at enqueue and resolves signed URL only at worker execution", async () => {
  openRouterCalls.length = 0;
  privateSignCalls.length = 0;
  const h = createEndToEndHarness();

  const privateKey = `users/${OWNER}/image-library/uploaded-face.jpg`;
  const uploadedAsset = {
    id: randomUUID(),
    user_id: OWNER,
    project_id: "image-library",
    collection: "image",
    source_type: "upload",
    source_record_id: null,
    title: "Uploaded face",
    mime_type: "image/png",
    file_size_bytes: UPLOADED_REF_PNG.byteLength,
    width: 240,
    height: 320,
    ratio: "other",
    storage_key: privateKey,
    url: `${PRIVATE_BASE}/${privateKey}`,
    status: "ready",
    deleted_at: null,
    metadata: { storageLocation: "private_user_media" },
    created_at: "2026-11-22T12:00:00.000Z",
    updated_at: "2026-11-22T12:00:00.000Z",
  };
  h.assets.set(uploadedAsset.id, uploadedAsset);

  const res = await h.handlers.generate(
    postGenerate({
      mode: "custom",
      model: "gemini_3_pro",
      imageCount: 1,
      prompt: "Same person from reference photo wearing a linen blazer in a bright office.",
      referenceImageAssetId: uploadedAsset.id,
      idempotencyKey: randomUUID(),
    }),
  );
  assert.equal(res.status, 202);
  const { jobId } = (await res.json()).jobs[0];

  // Canonical URL persisted on job row, NOT a signed URL
  assert.equal(h.jobs.get(jobId).input.referenceImageUrl, uploadedAsset.url);
  assert.equal(privateSignCalls.length, 0);

  // Worker signs private URL only during execution and sends bytes to OpenRouter
  await h.executeWorkerForJob(jobId);
  assert.deepEqual(privateSignCalls, [{ url: uploadedAsset.url, owner: OWNER }]);
  assert.equal(openRouterCalls.length, 1);
  assert.equal(openRouterCalls[0].body.messages[0].content.length, 2);
  assert.equal(
    openRouterCalls[0].body.messages[0].content[1].image_url.url,
    `data:image/png;base64,${UPLOADED_REF_PNG.toString("base64")}`,
  );
});
