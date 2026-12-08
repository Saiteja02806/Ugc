import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";

import {
  TalkingHeadBlueprintVersionsRequestSchema,
} from "../lib/explore/talking-head-script-draft.ts";
import {
  talkingHeadBlueprintVersionsPayload,
  validateTalkingHeadBlueprintVersionsOutput,
} from "../lib/explore/talking-head-script-remix.ts";
import {
  createWorkflowSession,
  parseWorkflowSession,
  serializeWorkflowSession,
} from "../lib/explore/workflow-session.ts";
import {
  getWorkflowGenerationBilledDuration,
  getWorkflowGenerationDraftError,
} from "../lib/explore/workflow-generation-client.ts";
import { createWorkflowGenerationSettings } from "../lib/explore/workflow-generation-settings.ts";

// Configure test env before dynamically importing server-only talking-head-script-api
process.env.EXPLORE_TEXT_REMIX_ENABLED = "true";
process.env.OPENAI_API_KEY = "sk-test-zero-spend";
process.env.SUPABASE_URL = "https://supabase.example.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";

const OWNER = "owner-batch-b1-test";
let mockProfile = {
  id: randomUUID(),
  profileVersion: 4,
  context: {
    businessName: "Vidmake",
    productSummary: "Create UGC ads in minutes with AI influencers and demo stitching.",
    targetAudience: ["App founders", "SaaS marketers"],
  },
};

const savedRemixes = new Map();
let openAiCallCount = 0;
let openAiNextOutput = null;

mock.module(new URL("../lib/ai-studio/server-access.ts", import.meta.url), {
  namedExports: {
    requireAIStudioProUser: async () => ({ uid: OWNER, email: "owner@example.test" }),
    requirePaidExploreRemixUser: async () => ({ uid: OWNER, email: "owner@example.test" }),
  },
});

mock.module(new URL("../lib/firebase/server-auth.ts", import.meta.url), {
  namedExports: {
    FirebaseAuthRequestError: class FirebaseAuthRequestError extends Error {
      constructor(message, status = 401) {
        super(message);
        this.status = status;
      }
    },
    requireFirebaseUser: async () => ({ uid: OWNER, email: "owner@example.test" }),
  },
});

mock.module(new URL("../lib/business-profiles/db.ts", import.meta.url), {
  namedExports: {
    getBusinessProfileForUser: async () => mockProfile,
  },
});

mock.module("@supabase/supabase-js", {
  namedExports: {
    createClient: () => ({
      from: () => ({
        select: () => {
          const filters = {};
          const chain = {
            eq: (col, val) => {
              filters[col] = val;
              return chain;
            },
            maybeSingle: async () => ({
              data: savedRemixes.get(`${filters.user_id}:${filters.request_key}`) ?? null,
              error: null,
            }),
          };
          return chain;
        },
        update: (patch) => {
          const filters = {};
          const chain = {
            eq: (col, val) => {
              filters[col] = val;
              return chain;
            },
            select: () => ({
              single: async () => {
                const key = `${filters.user_id}:${filters.request_key}`;
                const row = savedRemixes.get(key);
                if (!row) return { data: null, error: { message: "not found" } };
                Object.assign(row, patch);
                return { data: { request_key: filters.request_key }, error: null };
              },
            }),
            then: (resolve) => {
              const key = `${filters.user_id}:${filters.request_key}`;
              const row = savedRemixes.get(key);
              if (row) Object.assign(row, patch);
              return Promise.resolve({ error: null }).then(resolve);
            },
          };
          return chain;
        },
      }),
      rpc: async (_fn, args) => {
        const key = `${args.p_user_id}:${args.p_request_key}`;
        const existing = savedRemixes.get(key);
        if (existing) {
          return {
            data: { claimed: false, status: existing.status, output: existing.output_json },
            error: null,
          };
        }
        savedRemixes.set(key, {
          user_id: args.p_user_id,
          request_key: args.p_request_key,
          payload_hash: args.p_payload_hash,
          input_json: args.p_input,
          status: "pending",
          output_json: null,
        });
        return { data: { claimed: true }, error: null };
      },
    }),
  },
});

mock.module("openai", {
  defaultExport: class MockOpenAI {
    responses = {
      create: async () => {
        openAiCallCount += 1;
        return {
          id: `resp-${openAiCallCount}`,
          model: "gpt-6.1-terra",
          status: "completed",
          output_text: JSON.stringify(openAiNextOutput),
          usage: { input_tokens: 120, output_tokens: 240 },
        };
      },
    };
  },
});

const {
  handleTalkingHeadScriptGet,
  handleTalkingHeadScriptPost,
} = await import("../lib/explore/talking-head-script-api.ts");

test("blueprint_versions schema, payload, and validator enforce distinct 3-version output and required sections", () => {
  const validReq = TalkingHeadBlueprintVersionsRequestSchema.parse({
    requestKey: randomUUID(),
    mode: "blueprint_versions",
    avatarMode: "sandwich",
    count: 3,
    concept: "auto",
    customInstructions: "Focus on fast onboarding",
    businessProfileVersion: 4,
  });
  assert.equal(validReq.count, 3);

  const payload = JSON.parse(
    talkingHeadBlueprintVersionsPayload({
      avatarMode: "sandwich",
      count: 3,
      concept: "auto",
      customInstructions: "Focus on fast onboarding",
      businessContext: mockProfile.context,
    }),
  );
  assert.equal(payload.needDemo, true);
  assert.equal(payload.needOutro, true);
  assert.equal(payload.count, 3);

  // Rejects duplicate hooks across 3 versions
  assert.throws(
    () =>
      validateTalkingHeadBlueprintVersionsOutput(
        {
          versions: [
            { label: "A", angle: "Pain", hookScript: "Same hook here.", demoScript: "Demo 1.", outroScript: "CTA 1." },
            { label: "B", angle: "Hack", hookScript: "Same hook here.", demoScript: "Demo 2.", outroScript: "CTA 2." },
            { label: "C", angle: "Story", hookScript: "Third hook.", demoScript: "Demo 3.", outroScript: "CTA 3." },
          ],
        },
        { count: 3, needDemo: true, needOutro: true },
      ),
    /repeated the same opening hook/i,
  );

  // Rejects missing outro when needOutro=true
  assert.throws(
    () =>
      validateTalkingHeadBlueprintVersionsOutput(
        {
          versions: [
            { label: "Pain Hook", angle: "Pain", hookScript: "Hook.", demoScript: "Demo.", outroScript: "" },
          ],
        },
        { count: 1, needDemo: true, needOutro: true },
      ),
    /closing CTA/i,
  );

  // Rejects combined section length > 1,500 chars so AI output never fails video admission
  assert.throws(
    () =>
      validateTalkingHeadBlueprintVersionsOutput(
        {
          versions: [
            {
              label: "Too Long",
              angle: "Overflow",
              hookScript: "a".repeat(800),
              demoScript: "b".repeat(800),
              outroScript: "",
            },
          ],
        },
        { count: 1, needDemo: true, needOutro: false },
      ),
    /1,500-character/i,
  );
});

test("POST /api/explore/talking-head-script mode=blueprint_versions generates 3 versions, recovers via GET, and works instructions-only without a business profile", async () => {
  savedRemixes.clear();
  openAiCallCount = 0;
  openAiNextOutput = {
    versions: [
      {
        label: "Pain Hook",
        angle: "Agency cost pain",
        hookScript: "Stop paying two grand a month for simple UGC videos.",
        demoScript: "Upload your app demo into Vidmake and pick a natural creator.",
        outroScript: "Try it free today.",
      },
      {
        label: "Secret Hack",
        angle: "Speed workflow hack",
        hookScript: "Found a faster way to launch three video ads before lunch.",
        demoScript: "Just drop your walkthrough clip and Vidmake handles voice and stitching.",
        outroScript: "Link in bio to test it.",
      },
      {
        label: "Before / After",
        angle: "Weekly output contrast",
        hookScript: "Last week we filmed zero ads and today we shipped three.",
        demoScript: "Vidmake turns one screen recording into full talking-head explainers.",
        outroScript: "Check it out below.",
      },
    ],
  };

  const requestKey = randomUUID();
  const postRes = await handleTalkingHeadScriptPost(
    new Request("https://app.test/api/explore/talking-head-script", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": requestKey },
      body: JSON.stringify({
        requestKey,
        mode: "blueprint_versions",
        avatarMode: "sandwich",
        count: 3,
        concept: "auto",
        customInstructions: "Keep it punchy",
        businessProfileVersion: 4,
      }),
    }),
  );
  const postJson = await postRes.json();
  assert.equal(postRes.status, 200, JSON.stringify(postJson));
  assert.equal(postJson.ok, true);
  assert.equal(postJson.mode, "blueprint_versions");
  assert.equal(postJson.versions.length, 3);
  assert.equal(openAiCallCount, 1);

  // GET ?requestKey recovers saved versions with ZERO extra OpenAI calls
  const getRes = await handleTalkingHeadScriptGet(
    new Request(`https://app.test/api/explore/talking-head-script?requestKey=${requestKey}`),
  );
  const getJson = await getRes.json();
  assert.equal(getRes.status, 200);
  assert.equal(getJson.ok, true);
  assert.equal(getJson.mode, "blueprint_versions");
  assert.equal(getJson.versions.length, 3);
  assert.equal(openAiCallCount, 1, "Recovery must not call OpenAI again");

  // Without business profile: fails 409 if no customInstructions, succeeds if customInstructions supplied
  const prevProfile = mockProfile;
  mockProfile = null;
  try {
    const emptyKey = randomUUID();
    const rejectRes = await handleTalkingHeadScriptPost(
      new Request("https://app.test/api/explore/talking-head-script", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": emptyKey },
        body: JSON.stringify({
          requestKey: emptyKey,
          mode: "blueprint_versions",
          avatarMode: "full",
          count: 1,
          concept: "founder_story",
        }),
      }),
    );
    assert.equal(rejectRes.status, 409);

    openAiNextOutput = {
      versions: [
        {
          label: "Founder Story",
          angle: "Direct founder note",
          hookScript: "I built a lightweight habit tracker for busy nurses who hate complicated dashboards.",
          demoScript: "",
          outroScript: "",
        },
      ],
    };
    const instrKey = randomUUID();
    const okRes = await handleTalkingHeadScriptPost(
      new Request("https://app.test/api/explore/talking-head-script", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": instrKey },
        body: JSON.stringify({
          requestKey: instrKey,
          mode: "blueprint_versions",
          avatarMode: "full",
          count: 1,
          concept: "founder_story",
          customInstructions: "Lightweight habit tracker for busy nurses",
        }),
      }),
    );
    const okJson = await okRes.json();
    assert.equal(okRes.status, 200, JSON.stringify(okJson));
    assert.equal(okJson.versions.length, 1);
    assert.equal(okJson.versions[0].demoScript, "");
  } finally {
    mockProfile = prevProfile;
  }
});

test("workflow-session and workflow-generation-client preserve corner_hop, sceneSetting, fromScratch, and 3-variant max billing", () => {
  const base = createWorkflowSession(OWNER);
  const raw = serializeWorkflowSession({
    ...base,
    talkingHeadAvatarMode: "sandwich",
    talkingHeadCutoutLayout: "corner_hop",
    talkingHeadSceneSetting: "car",
    talkingHeadFromScratch: true,
  });
  const parsed = parseWorkflowSession(JSON.parse(raw), OWNER);
  assert.equal(parsed.talkingHeadCutoutLayout, "corner_hop");
  assert.equal(parsed.talkingHeadSceneSetting, "car");
  assert.equal(parsed.talkingHeadFromScratch, true);

  const settings = {
    ...createWorkflowGenerationSettings(5, "heygen_avatar_6"),
    model: "heygen_avatar_6",
    resolution: "1080p",
    quantity: 3,
  };
  const draft = {
    kind: "hook",
    workflow: "talking_head",
    instructions: "Short hook.",
    settings,
    creator: { name: "ava.png", url: "https://cdn.example.test/ava.png", assetId: randomUUID() },
    referenceImages: [{ name: "ava.png", url: "https://cdn.example.test/ava.png", assetId: randomUUID() }],
    videoReference: null,
    audioReference: null,
    talkingHeadAvatar: {
      mode: "talk_demo",
      sceneSetting: "car",
      voiceId: "JBFqnCBsd6RMkjVDRZzb",
      hookScript: "Short hook.",
      demoScript: "Short demo.",
      variants: [
        { id: "v1", label: "Pain", angle: "Pain", hookScript: "Short hook.", demoScript: "Demo one." },
        {
          id: "v2",
          label: "Hack",
          angle: "Hack",
          hookScript: "This second version has a much longer opening hook so we verify max duration billing matches server.",
          demoScript: "Demo two.",
        },
        { id: "v3", label: "Story", angle: "Story", hookScript: "Third short hook.", demoScript: "Demo three." },
      ],
      cutoutLayout: "corner_hop",
      burnCaptions: false,
      aspectRatio: "9:16",
      backgroundMedia: [
        {
          id: "bg1",
          assetId: randomUUID(),
          name: "demo.png",
          url: "https://cdn.example.test/demo.png",
          kind: "image",
        },
      ],
    },
  };

  assert.equal(getWorkflowGenerationDraftError(draft), null);
  const billed = getWorkflowGenerationBilledDuration(draft);
  assert.equal(billed, 5, "Fair 3-video batch (3s + 7s + 3s = 13s) bills ceil(13/3) = 5s per video instead of 7s max*3");

  // Mismatched quantity vs variants fails client validation before submit
  assert.match(
    getWorkflowGenerationDraftError({
      ...draft,
      settings: { ...settings, quantity: 1 },
    }) ?? "",
    /script versions/i,
  );
});

test("UI source contracts: Video-first format badges, smart format filters, zero Start-from-scratch strip, and calm 1-screen composer with progressive disclosure", () => {
  const refsSrc = readFileSync(
    new URL("../components/explore/talking-head-references.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(refsSrc, /data-talking-head-blueprint-strip/, "Cluttered 4-card Start from scratch strip must stay removed");
  assert.doesNotMatch(refsSrc, /Start from scratch/, "Cluttered Start from scratch heading must stay removed");
  assert.match(refsSrc, /data-talking-head-format-filter/);
  assert.match(refsSrc, /formatBadge=\{getTalkingHeadReferenceFormatBadge\(item\.workflowRecipe, item\.silentDemo/);

  const recreateSrc = readFileSync(
    new URL("../components/explore/recreate-workspace.tsx", import.meta.url),
    "utf8",
  );
  assert.match(recreateSrc, /data-reference-format-badge/);

  const formatWsSrc = readFileSync(
    new URL("../components/explore/format-workspace.tsx", import.meta.url),
    "utf8",
  );
  assert.match(formatWsSrc, /With sound/);

  const composerSrc = readFileSync(
    new URL("../components/explore/talking-head-auto-composer.tsx", import.meta.url),
    "utf8",
  );
  assert.match(composerSrc, /data-talking-head-script-sections/);
  assert.match(composerSrc, /data-talking-head-ai-write/);
  assert.match(composerSrc, /layout="row"/);
  assert.doesNotMatch(composerSrc, /data-talking-head-ai-customize/, "Jargon-heavy Customize angle-chip drawer must stay removed");
  assert.doesNotMatch(composerSrc, /TALKING_HEAD_BLUEPRINT_CONCEPTS/, "Marketing jargon chips must not clutter composer UI");
  assert.match(composerSrc, /data-talking-head-scene-setting/);
  assert.match(composerSrc, /data-talking-head-avatar-modes/);
  assert.match(composerSrc, /data-talking-head-blueprint-generator/);
  assert.match(composerSrc, /data-talking-head-version-tabs/);
  assert.match(composerSrc, /data-talking-head-batch-mode/);
  assert.match(composerSrc, /mode: "blueprint_versions"/);
  assert.match(composerSrc, /getTalkingHeadAvatarMaxBackgroundItems/);
  assert.match(composerSrc, /Remix script for your business/);
  assert.match(composerSrc, /Write script with AI/);
  assert.match(composerSrc, /blueprint-versions-\$\{effectiveMode\}/);

  const previewSrc = readFileSync(
    new URL("../components/explore/hook-workflow-preview.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(previewSrc, /onStartBlueprint=/, "Removed 4-card Start from scratch strip callback must not be wired");
  assert.match(previewSrc, /effectiveGenerationSettings/);
  assert.doesNotMatch(previewSrc, /Start cutout/, "Duplicate left-panel Start cutout box must stay removed");
  assert.match(
    previewSrc,
    /<TalkingHeadResultReview generation=\{generationView \?\? undefined\} onContinue=\{\(\) => changeSection\("edit"\)\}/,
  );
});
