import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, beforeEach, mock, test } from "node:test";

import { splitTranscriptByCuts } from "../lib/explore/library-excel-contract.ts";
import {
  getCachedDetectedProductFit,
  recordDetectedProductFit,
  subscribeDetectedProductFit,
} from "../lib/explore/product-fit-client-store.ts";
import {
  applyProductFitFeedOrder,
  detectBusinessProductFit,
  hasTargetedProductFitItems,
} from "../lib/explore/product-fit-targeting.ts";
import {
  talkingHeadSectionsRemixPayload,
  validateTalkingHeadSectionsOutput,
} from "../lib/explore/talking-head-script-remix.ts";

let mockProfile = {
  id: "biz-1",
  profileVersion: 4,
  intakeType: "website",
  primaryGoal: "increase_signups",
  primaryGoals: ["increase_signups"],
  sourceUrl: "https://mathgpt.example",
  context: {
    businessName: "MathFlow",
    productSummary: "Web SaaS study hub with AP practice exams and AI explanations.",
    claimsToAvoid: ["guaranteed 5"],
  },
};
let openAiCalls = 0;
let openAiSectionsResponse = {
  hookScript: "Taking AP exams this spring? Let me show you MathFlow.",
  demoScript: "Open MathFlow on your browser, pick your AP subject, and run timed mock exams with AI explanations.",
  outroScript: "Good luck on finals and follow for more study workflows.",
};
const remixRows = new Map();

class MockAuthError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

mock.module("@/lib/ai-studio/server-access", {
  namedExports: {
    requireAIStudioProUser: async () => ({ uid: "user-1" }),
    requirePaidExploreRemixUser: async () => ({ uid: "user-1" }),
  },
});
mock.module("@/lib/firebase/server-auth", {
  namedExports: {
    FirebaseAuthRequestError: MockAuthError,
    requireFirebaseUser: async () => ({ uid: "user-1" }),
  },
});
mock.module("@/lib/business-profiles/db", {
  namedExports: { getBusinessProfileForUser: async () => mockProfile },
});
mock.module("../lib/explore/talking-head-script-store.ts", {
  namedExports: {
    getTalkingHeadScript: () => {
      throw new Error("Not a legacy static talking-head script");
    },
  },
});
mock.module("openai", {
  defaultExport: class {
    responses = {
      create: async (body) => {
        openAiCalls += 1;
        return {
          id: "resp-sections-1",
          model: body.model,
          status: "completed",
          output_text: JSON.stringify(openAiSectionsResponse),
          usage: { input_tokens: 50, output_tokens: 40 },
        };
      },
    };
  },
});
mock.module("@supabase/supabase-js", {
  namedExports: {
    createClient: () => ({
      from(table) {
        assert.equal(table, "explore_text_remixes");
        const filters = {};
        let update;
        const run = () => {
          const row = remixRows.get(`${filters.user_id}:${filters.request_key}`);
          if (!update) return { data: row ?? null, error: null };
          if (row && (!filters.status || row.status === filters.status)) {
            Object.assign(row, update);
          }
          return { data: row ? { request_key: filters.request_key } : null, error: null };
        };
        const q = {
          select: () => q,
          eq: (k, v) => {
            filters[k] = v;
            return q;
          },
          update: (v) => {
            update = v;
            return q;
          },
          maybeSingle: async () => run(),
          single: async () => run(),
        };
        return q;
      },
      async rpc(name, args) {
        assert.equal(name, "explore_claim_text_remix");
        remixRows.set(`${args.p_user_id}:${args.p_request_key}`, {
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

const envKeys = [
  "EXPLORE_TEXT_REMIX_ENABLED",
  "OPENAI_API_KEY",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
];
const prevEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));

beforeEach(() => {
  openAiCalls = 0;
  remixRows.clear();
  Object.assign(process.env, {
    EXPLORE_TEXT_REMIX_ENABLED: "true",
    OPENAI_API_KEY: "test-key",
    SUPABASE_URL: "https://db.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "test-key",
  });
});

after(() => {
  for (const k of envKeys) {
    if (prevEnv[k] === undefined) delete process.env[k];
    else process.env[k] = prevEnv[k];
  }
});

const unifiedDb = await import("../lib/explore/unified-references-db.ts");
const scriptApi = await import("../lib/explore/talking-head-script-api.ts");

test("detectBusinessProductFit accurately distinguishes mobile_app, web_saas, and ambiguous profiles", () => {
  assert.equal(
    detectBusinessProductFit({ intakeType: "mobile_app_ai_prompt" }),
    "mobile_app",
  );
  assert.equal(
    detectBusinessProductFit({
      intakeType: "website",
      primaryGoals: ["increase_installs"],
      sourceUrl: "https://apps.apple.com/us/app/fittrack/id123",
    }),
    "mobile_app",
  );
  assert.equal(
    detectBusinessProductFit({
      intakeType: "website",
      sourceUrl: "https://composio.dev",
      primaryGoals: ["increase_signups"],
      context: {
        businessModel: "B2B SaaS",
        productSummary: "Cloud platform connecting AI agents to 1,000+ web apps.",
      },
    }),
    "web_saas",
  );
  assert.equal(
    detectBusinessProductFit({
      intakeType: "manual",
      context: {
        category: "Coaching",
        productSummary: "Personal fitness mentoring for busy parents.",
      },
    }),
    null,
  );
});

test("applyProductFitFeedOrder prioritizes mobile_app first by default and excludes opposite platform in For your app", () => {
  const items = [
    { id: "m1", productFit: "mobile_app" },
    { id: "m2", productFit: "mobile_app" },
    { id: "m3", productFit: "mobile_app" },
    { id: "w1", productFit: "web_saas" },
    { id: "w2", productFit: "web_saas" },
    { id: "u1", productFit: "universal" },
    { id: "u2", productFit: "universal" },
  ];

  assert.equal(hasTargetedProductFitItems(items, "mobile_app"), true);

  const forMobile = applyProductFitFeedOrder(items, {
    detectedProductFit: "mobile_app",
    focus: "for_your_app",
  });
  assert.deepEqual(
    forMobile.map((x) => x.id),
    ["m1", "m2", "u1", "m3", "u2"],
  );
  assert.ok(!forMobile.some((x) => x.productFit === "web_saas"));

  const forWeb = applyProductFitFeedOrder(items, {
    detectedProductFit: "web_saas",
    focus: "for_your_app",
  });
  assert.deepEqual(
    forWeb.map((x) => x.id),
    ["w1", "w2", "u1", "u2"],
  );
  assert.ok(!forWeb.some((x) => x.productFit === "mobile_app"));

  const allFeedMobile = applyProductFitFeedOrder(items, {
    detectedProductFit: "mobile_app",
    focus: "all",
  });
  assert.equal(allFeedMobile.length, 7);
  // "All" always shows mobile_app first, then web_saas, blended cleanly with universal items
  assert.deepEqual(
    allFeedMobile.map((x) => x.id),
    ["m1", "m2", "u1", "m3", "w1", "u2", "w2"],
  );

  // Anonymous / undetected visitors (null) and Web SaaS accounts on "All" also see phone videos first, then web videos
  for (const detectedProductFit of [null, "web_saas"]) {
    const allFeed = applyProductFitFeedOrder(items, {
      detectedProductFit,
      focus: "all",
    });
    assert.deepEqual(
      allFeed.map((x) => x.id),
      ["m1", "m2", "u1", "m3", "w1", "u2", "w2"],
    );
  }

  // All-universal galleries preserve exact original order untouched
  const universalOnly = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.equal(hasTargetedProductFitItems(universalOnly, "mobile_app"), false);
  assert.deepEqual(
    applyProductFitFeedOrder(universalOnly, {
      detectedProductFit: "mobile_app",
      focus: "for_your_app",
    }).map((x) => x.id),
    ["a", "b", "c"],
  );
});

test("mergeUnifiedRecreateReferences and mergeUnifiedTalkingHeadReferences default static to universal, override/archive cleanly, and prepend new DB cards", () => {
  const staticHooks = [
    { id: "hook-01", format: "hook", title: "Hook 1", category: null, categoryLabel: null, posterUrl: "https://cdn/1.jpg", videoUrl: "https://cdn/1.mp4", uploadBatchSequence: 4, slides: [] },
    { id: "hook-02", format: "hook", title: "Hook 2", category: null, categoryLabel: null, posterUrl: "https://cdn/2.jpg", videoUrl: "https://cdn/2.mp4", uploadBatchSequence: 4, slides: [] },
    { id: "hook-03", format: "hook", title: "Hook 3", category: null, categoryLabel: null, posterUrl: "https://cdn/3.jpg", videoUrl: "https://cdn/3.mp4", uploadBatchSequence: 4, slides: [] },
  ];
  const dbRows = [
    {
      id: "hook-02",
      format: "hook",
      workflow_recipe: "hook_action",
      status: "archived",
      product_fit: "universal",
      sub_library: null,
      title: "Retired Hook 2",
      video_url: "https://cdn/2.mp4",
      preview_video_url: null,
      hook_preview_video_url: null,
      poster_url: "https://cdn/2.jpg",
      source_sha256: null,
      source_url: null,
      source_platform: null,
      view_count: null,
      duration_seconds: 5,
      aspect_ratio: "9:16",
      cut_markers_json: null,
      script_json: null,
      scene_prompt: null,
      slides_json: null,
      verified: true,
      upload_batch_sequence: 1,
    },
    {
      id: "hook-03",
      format: "hook",
      workflow_recipe: "hook_action",
      status: "published",
      product_fit: "web_saas",
      sub_library: "saas",
      title: "Laptop Hook 3",
      video_url: "https://cdn/3.mp4",
      preview_video_url: null,
      hook_preview_video_url: null,
      poster_url: "https://cdn/3.jpg",
      source_sha256: null,
      source_url: null,
      source_platform: null,
      view_count: 900_000,
      duration_seconds: 5,
      aspect_ratio: "9:16",
      cut_markers_json: null,
      script_json: null,
      scene_prompt: null,
      slides_json: null,
      verified: true,
      upload_batch_sequence: 1,
    },
    {
      id: "hook-couplejoy",
      format: "hook",
      workflow_recipe: "hook_action",
      status: "published",
      product_fit: "mobile_app",
      sub_library: "relationships",
      title: "CoupleJoy Lockscreen Hook",
      video_url: "https://cdn/cj.mp4",
      preview_video_url: "https://cdn/cj.mp4",
      hook_preview_video_url: "https://cdn/cj.mp4",
      poster_url: "https://cdn/cj.jpg",
      source_sha256: "c".repeat(64),
      source_url: "https://www.tiktok.com/@a/video/1",
      source_platform: "tiktok",
      view_count: 2_400_000,
      duration_seconds: 4.5,
      aspect_ratio: "9:16",
      cut_markers_json: null,
      script_json: null,
      scene_prompt: null,
      slides_json: null,
      verified: true,
      upload_batch_sequence: 2,
    },
    {
      id: "th-mathgpt",
      format: "talking_head",
      workflow_recipe: "talking_head_sandwich",
      status: "published",
      product_fit: "web_saas",
      sub_library: "study",
      title: "MathGPT AP Exam Method",
      video_url: "https://cdn/math.mp4",
      preview_video_url: "https://cdn/math.mp4",
      hook_preview_video_url: null,
      poster_url: "https://cdn/math.jpg",
      source_sha256: "d".repeat(64),
      source_url: "https://www.instagram.com/reel/abc/",
      source_platform: "instagram",
      view_count: 1_100_000,
      duration_seconds: 24.4,
      aspect_ratio: "9:16",
      cut_markers_json: [{ label: "cut_1", startSeconds: 3.7, endSeconds: 21.4 }],
      script_json: {
        hook: "Taking AP exams this year?",
        demo: "Go to mathgpt and build a mock exam.",
        outro: "Good luck on your APs!",
      },
      scene_prompt: "Young man holding cup with highlighters.",
      slides_json: null,
      verified: true,
      upload_batch_sequence: 2,
    },
  ];

  const mergedHooks = unifiedDb.mergeUnifiedRecreateReferences(staticHooks, dbRows);
  assert.deepEqual(
    mergedHooks.map((item) => item.id),
    ["hook-couplejoy", "hook-01", "hook-03"],
  );
  assert.equal(mergedHooks[0].productFit, "mobile_app");
  assert.equal(mergedHooks[0].isNew, true);
  assert.equal(mergedHooks[0].fromUnifiedLibrary, true);
  assert.equal(mergedHooks[1].productFit, "universal");
  assert.equal(mergedHooks[2].productFit, "web_saas");
  assert.equal(mergedHooks[2].title, "Laptop Hook 3");

  const staticTh = [
    { id: "talking-car", format: "hook", title: "Car Story", category: null, categoryLabel: null, posterUrl: "https://cdn/car.jpg", durationSeconds: 10, generationPrompt: "Car", uploadBatchSequence: 2, slides: [] },
  ];
  const mergedTh = unifiedDb.mergeUnifiedTalkingHeadReferences(staticTh, dbRows);
  assert.deepEqual(
    mergedTh.map((item) => item.id),
    ["th-mathgpt", "talking-car"],
  );
  assert.equal(mergedTh[0].workflowRecipe, "talking_head_sandwich");
  assert.equal(mergedTh[0].productFit, "web_saas");
  assert.equal(mergedTh[0].script?.demo, "Go to mathgpt and build a mock exam.");
  assert.equal(mergedTh[1].productFit, "universal");
  assert.equal(mergedTh[1].workflowRecipe, "talking_head_full");
});

test("splitTranscriptByCuts splits sandwich and talk_demo transcripts cleanly across scene cuts", () => {
  const segments = [
    { startSeconds: 0.0, endSeconds: 3.5, text: "If you are taking AP exams this year, let me put you on." },
    { startSeconds: 3.8, endSeconds: 12.0, text: "Go to the website and pick your AP subject." },
    { startSeconds: 12.2, endSeconds: 21.0, text: "Make a mock exam with AI explanations." },
    { startSeconds: 21.5, endSeconds: 24.2, text: "Good luck on your APs, follow for more tips." },
  ];

  const sandwich = splitTranscriptByCuts({
    segments,
    cutsSeconds: [3.67, 8.4, 16.2, 21.37],
    durationSeconds: 24.4,
    workflowRecipe: "talking_head_sandwich",
  });
  assert.equal(sandwich.cut1StartSeconds, 3.67);
  assert.equal(sandwich.cut1EndSeconds, 21.37);
  assert.match(sandwich.hookScript ?? "", /AP exams this year/);
  assert.match(sandwich.demoScript ?? "", /pick your AP subject.*mock exam/);
  assert.match(sandwich.outroScript ?? "", /Good luck on your APs/);

  const talkDemo = splitTranscriptByCuts({
    segments: segments.slice(0, 3),
    cutsSeconds: [3.67],
    durationSeconds: 21.0,
    workflowRecipe: "talking_head_demo",
  });
  assert.equal(talkDemo.cut1StartSeconds, 3.67);
  assert.equal(talkDemo.cut1EndSeconds, null);
  assert.match(talkDemo.hookScript ?? "", /AP exams/);
  assert.match(talkDemo.demoScript ?? "", /pick your AP subject/);
  assert.equal(talkDemo.outroScript, null);

  const cutout = splitTranscriptByCuts({
    segments,
    cutsSeconds: [3.67, 8.4],
    durationSeconds: 24.4,
    workflowRecipe: "cutout_avatar",
  });
  assert.match(cutout.hookScript ?? "", /AP exams.*follow for more tips/);
  assert.equal(cutout.demoScript, null);

  // Manual cut overrides bypass noisy jump-cuts inside the opening hook
  const manualOverride = splitTranscriptByCuts({
    segments,
    cutsSeconds: [1.8, 2.9, 3.67, 8.4, 21.37],
    durationSeconds: 24.4,
    workflowRecipe: "talking_head_sandwich",
    manualCut1StartSeconds: 3.7,
    manualCut1EndSeconds: 21.4,
  });
  assert.equal(manualOverride.cut1StartSeconds, 3.7);
  assert.equal(manualOverride.cut1EndSeconds, 21.4);
  assert.match(manualOverride.hookScript ?? "", /AP exams this year/);
  assert.match(manualOverride.demoScript ?? "", /pick your AP subject.*mock exam/);
  assert.match(manualOverride.outroScript ?? "", /Good luck on your APs/);

  // Partial manual cut_1_start_s on sandwich still preserves later visual outro cut
  const partialManual = splitTranscriptByCuts({
    segments,
    cutsSeconds: [1.8, 3.67, 8.4, 21.37],
    durationSeconds: 24.4,
    workflowRecipe: "talking_head_sandwich",
    manualCut1StartSeconds: 3.7,
    manualCut1EndSeconds: null,
  });
  assert.equal(partialManual.cut1StartSeconds, 3.7);
  assert.equal(partialManual.cut1EndSeconds, 21.37);
  assert.match(partialManual.outroScript ?? "", /Good luck on your APs/);
});

test("3-part sections remix API adapts Hook + Demo + Outro in one call and recovers idempotently", async () => {
  // Validate pure helpers
  const payload = JSON.parse(
    talkingHeadSectionsRemixPayload({
      avatarMode: "sandwich",
      hookScript: "Taking AP exams?",
      demoScript: "Go to this site and practice.",
      outroScript: "Follow for more.",
      businessContext: mockProfile.context,
    }),
  );
  assert.equal(payload.needDemo, true);
  assert.equal(payload.needOutro, true);

  assert.throws(
    () =>
      validateTalkingHeadSectionsOutput(
        { hookScript: "Hook", demoScript: "", outroScript: "Bye" },
        { needDemo: true, needOutro: true },
      ),
    /demo script was empty/i,
  );

  // GET ?mode=sections returns business readiness without calling OpenAI
  const getRes = await scriptApi.handleTalkingHeadScriptGet(
    new Request("https://example.test/api/explore/talking-head-script?mode=sections"),
  );
  assert.equal(getRes.status, 200);
  const getBody = await getRes.json();
  assert.equal(getBody.ok, true);
  assert.equal(getBody.enabled, true);
  assert.equal(getBody.business.name, "MathFlow");
  assert.equal(openAiCalls, 0);

  // POST mode: "sections" remixes all 3 sections in 1 call
  const reqKey = "22222222-2222-4222-8222-222222222222";
  const postRes = await scriptApi.handleTalkingHeadScriptPost(
    new Request("https://example.test/api/explore/talking-head-script", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": reqKey,
      },
      body: JSON.stringify({
        requestKey: reqKey,
        mode: "sections",
        avatarMode: "sandwich",
        referenceId: "th-mathgpt",
        businessProfileVersion: 4,
        hookScript: "Taking AP exams this year?",
        demoScript: "Go to this website and build a mock exam.",
        outroScript: "Good luck on your APs!",
        reviewed: true,
      }),
    }),
  );
  assert.equal(postRes.status, 200);
  const postBody = await postRes.json();
  assert.equal(postBody.ok, true);
  assert.equal(postBody.mode, "sections");
  assert.match(postBody.hookScript, /MathFlow/);
  assert.match(postBody.demoScript, /timed mock exams/);
  assert.match(postBody.outroScript, /study workflows/);
  assert.equal(openAiCalls, 1);

  // Recovery via GET ?requestKey=... returns saved 3-part result with 0 extra AI calls
  const recRes = await scriptApi.handleTalkingHeadScriptGet(
    new Request(`https://example.test/api/explore/talking-head-script?requestKey=${reqKey}`),
  );
  assert.equal(recRes.status, 200);
  const recBody = await recRes.json();
  assert.equal(recBody.mode, "sections");
  assert.equal(recBody.demoScript, postBody.demoScript);
  assert.equal(openAiCalls, 1);
});

test("product-fit client store notifies subscribers cleanly per owner", () => {
  let hits = 0;
  const unsub = subscribeDetectedProductFit(() => {
    hits += 1;
  });
  recordDetectedProductFit("u-mobile", "mobile_app");
  assert.equal(getCachedDetectedProductFit("u-mobile"), "mobile_app");
  assert.equal(hits, 1);
  // Duplicate same value does not re-fire
  recordDetectedProductFit("u-mobile", "mobile_app");
  assert.equal(hits, 1);
  unsub();
});

test("audit regressions: DB IDs, Wall Text fallback, non-Avatar-6 remix, empty-filter escape hatch, and security guards", () => {
  const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

  // 1. API & Worker accept unified library DB IDs (th-*, ^[a-z0-9][a-z0-9_-]{1,79}$)
  const videoApi = read("lib/ai-studio/video-generation-api.ts");
  assert.doesNotMatch(videoApi, /\^talking-\[a-z0-9-\]\{1,80\}\$/);
  assert.match(videoApi, /isAutoTalkingHead \|\| isTalkingHeadAvatar/);
  const workerJob = read("worker/src/jobs/generate-hook-video.ts");
  assert.doesNotMatch(workerJob, /\^talking-\[a-z0-9-\]\{1,80\}\$/);

  // 2. Wall Text auto-source falls back to published unified DB rows with trusted GCS URL + redirect: "error"
  const wallSource = read("lib/explore/wall-text-auto-source.ts");
  assert.match(wallSource, /resolveDbWallTextAutoSourceFrame/);
  assert.match(wallSource, /isTrustedStorageUrl\(dbRef\.poster_url\)/);
  assert.match(wallSource, /redirect: "error"/);

  // 3. Talking Head auto-source and gallery video resolution enforce redirect: "error" & trusted GCS URLs
  const thSource = read("lib/explore/talking-head-auto-source.ts");
  assert.match(thSource, /redirect: "error"/);
  const genVideoRef = read("lib/explore/generation-video-reference.ts");
  assert.match(genVideoRef, /reference\.fromUnifiedLibrary && !isTrustedStorageUrl\(reference\.videoUrl\)/);

  // 4. TalkingHeadAutoComposer routes unified DB cards via sections remix on ALL models and hides blank/unmodified original-hook restore
  const composer = read("components/explore/talking-head-auto-composer.tsx");
  assert.match(composer, /const useMultiSectionRemix = Boolean\(\s*source\?\.unified \|\|/);
  assert.match(
    composer,
    /source &&\s*referenceDisplayHook\.length > 0 &&\s*normalizeScriptCompare\(script\) !== normalizeScriptCompare\(referenceDisplayHook\)/,
  );
  assert.match(composer, /const sectionMode: TalkingHeadAvatarMode = (?:isAvatar6|usesStructuredDemoComposer) \? activeAvatarMode : "full"/);

  // 5. Empty-state Clear filters switches feedFocus to "all" so users are never stuck at 0 cards
  const formatWs = read("components/explore/format-workspace.tsx");
  assert.match(formatWs, /hasTargetedItems && Boolean\(detectedProductFit\) && feedFocus === "for_your_app"/);
  assert.match(formatWs, /setViewSort\("highest"\); setFeedFocus\("all"\)/);
  assert.match(formatWs, /&& !reference\?\.fromUnifiedLibrary/);
  assert.match(formatWs, /preloadStartingFrame=\{!item\.fromUnifiedLibrary &&/);

  const thRefs = read("components/explore/talking-head-references.tsx");
  assert.match(thRefs, /clearFiltersToAll = \(\) => \{.*setFeedFocus\("all"\)/);
  assert.match(thRefs, /!item\.fromUnifiedLibrary\) preloadFrame\(item\)/);

  const thPreview = read("components/explore/hook-workflow-preview.tsx");
  assert.match(thPreview, /startingFrameEnabled && autoReference && !autoReference\.fromUnifiedLibrary/);

  // 6. Sections remix system prompt explicitly handles empty demoScript/outroScript when needDemo/needOutro is true
  const remixPrompt = read("lib/explore/talking-head-script-remix.ts");
  assert.match(remixPrompt, /If needDemo is true and sourceSections\.demoScript is empty/);
  assert.match(remixPrompt, /If needOutro is true and sourceSections\.outroScript is empty/);

  // 7. Captions default OFF across UI/API/Worker, Saved demos picker + missing-demo callout + live stage progress + smart Schedule result CTA
  assert.match(composer, /burnCaptions = false/);
  assert.match(composer, /data-talking-head-demo-required/);
  assert.match(composer, /Saved demos/);
  assert.match(composer, /Caption style/);
  assert.match(thPreview, /talkingHeadBurnCaptions \?\? false/);
  assert.match(thPreview, /assetTarget === "avatar_bg"/);
  assert.match(thPreview, /includesDemo=\{singleClipMode\}/);
  assert.match(thPreview, /const singleClipMode = isCutoutWorkflow \|\| activeAssetIncludesDemo/);
  assert.match(videoApi, /rawTalkingHeadAvatar\.burnCaptions === true/);
  assert.match(workerJob, /typeof rawAvatar\.burnCaptions === "boolean" \? rawAvatar\.burnCaptions : false/);

  const boundary = read("components/explore/workflow-generation-boundary.tsx");
  assert.match(boundary, /describeActiveJobStage/);
  assert.match(boundary, /compositing_talking_head_video/);

  const resultReview = read("components/explore/talking-head-result-review.tsx");
  assert.match(resultReview, /Your video with demo is ready/);
  assert.match(resultReview, /Edit \/ add captions or music/);

  const sessionLib = read("lib/explore/workflow-session.ts");
  assert.doesNotMatch(sessionLib, /\^talking-\[a-z0-9-\]\{1,80\}\$/);
  assert.match(sessionLib, /talkingHeadCaptionStyle/);
});

test("sections API allows demoDurationSeconds fitting without a Business Profile and enforces strict <=30s Cutout cap", async () => {
  const prevProfile = mockProfile;
  const prevResponse = openAiSectionsResponse;
  try {
    // 1. No business profile: user with written hook + demo can fit demoDurationSeconds cleanly
    mockProfile = null;
    openAiSectionsResponse = {
      hookScript: "Stop scrolling if you edit videos every night.",
      demoScript: "Drop your raw screen recording into our timeline, tap auto cut, and export a ready clip in ten seconds flat.",
      outroScript: "",
    };
    const fitKey = "33333333-3333-4333-8333-333333333333";
    const fitRes = await scriptApi.handleTalkingHeadScriptPost(
      new Request("https://example.test/api/explore/talking-head-script", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": fitKey,
        },
        body: JSON.stringify({
          requestKey: fitKey,
          mode: "sections",
          avatarMode: "talk_demo",
          hookScript: "Stop scrolling if you edit videos every night.",
          demoScript: "This is my long unedited demo explanation that needs to be shortened to fit ten seconds cleanly without a business profile.",
          demoDurationSeconds: 10,
          reviewed: true,
        }),
      }),
    );
    assert.equal(fitRes.status, 200);
    const fitBody = await fitRes.json();
    assert.equal(fitBody.ok, true);
    assert.equal(fitBody.mode, "sections");
    assert.match(fitBody.demoScript, /ten seconds flat/i);

    // 2. Strict Cutout <= 30s validation rejects an 88-word AI output (~31.5s > 30s)
    const oversizedCutoutHook = Array.from({ length: 88 }, (_, i) => `cutout${i}`).join(" ");
    openAiSectionsResponse = {
      hookScript: oversizedCutoutHook,
      demoScript: "",
      outroScript: "",
    };
    const cutoutKey = "44444444-4444-4444-8444-444444444444";
    const cutoutRes = await scriptApi.handleTalkingHeadScriptPost(
      new Request("https://example.test/api/explore/talking-head-script", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": cutoutKey,
        },
        body: JSON.stringify({
          requestKey: cutoutKey,
          mode: "sections",
          avatarMode: "cutout",
          hookScript: "A long draft cutout script that needs tightening to fit thirty seconds cleanly.",
          targetDurationSeconds: 30,
          tighten: true,
          reviewed: true,
        }),
      }),
    );
    assert.ok(cutoutRes.status >= 400, `Expected oversized 31.5s Cutout output to be rejected, got ${cutoutRes.status}`);
    const cutoutBody = await cutoutRes.json();
    assert.equal(cutoutBody.ok, false);
    assert.equal(cutoutBody.outcome, "failed");
    assert.match(cutoutBody.message ?? "", /could not be completed|30s/i);
  } finally {
    mockProfile = prevProfile;
    openAiSectionsResponse = prevResponse;
  }
});

test("3-version client request fingerprint includes angle, deliveryStyle, and beatLines so edits refresh Idempotency-Key", async () => {
  const { createWorkflowGenerationClient } = await import("../lib/explore/workflow-generation-client.ts");
  const { createWorkflowGenerationSettings } = await import("../lib/explore/workflow-generation-settings.ts");

  let keySeq = 0;
  let failUpload = true;
  const sentKeys = [];
  const client = createWorkflowGenerationClient({
    assertActive: () => {},
    getOwnerToken: async () => "token-1",
    createIdempotencyKey: () => `00000000-0000-4000-8000-00000000000${++keySeq}`,
    uploadImage: async () => {
      if (failUpload) throw new Error("Temporary upload failure");
      return {
        assetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        url: "https://storage.googleapis.com/bucket/creator.png",
      };
    },
    fetch: async (_url, init) => {
      sentKeys.push(init.headers["Idempotency-Key"]);
      return new Response(
        JSON.stringify({
          ok: true,
          jobId: "job-1",
          jobs: [
            { jobId: "job-1", videoId: "vid-1" },
            { jobId: "job-2", videoId: "vid-2" },
            { jobId: "job-3", videoId: "vid-3" },
          ],
          message: "3 started.",
          partial: false,
        }),
        { status: 202, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  const makeDraft = (v2Patch = {}) => ({
    kind: "hook",
    workflow: "talking_head",
    instructions: "Hook V1",
    settings: { ...createWorkflowGenerationSettings(5, "heygen_avatar_6"), quantity: 3 },
    creator: {
      name: "creator.png",
      url: "https://storage.googleapis.com/bucket/creator.png",
      assetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    },
    referenceImages: [
      {
        name: "creator.png",
        url: "https://storage.googleapis.com/bucket/creator.png",
        assetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      },
    ],
    videoReference: null,
    audioReference: null,
    talkingHeadAvatar: {
      mode: "cutout",
      voiceId: "voice_123",
      hookScript: "Hook V1",
      cutoutLayout: "bottom_right_fixed",
      cutoutOutline: true,
      maxTotalSeconds: 30,
      burnCaptions: true,
      aspectRatio: "9:16",
      backgroundMedia: [
        {
          id: "bg-1",
          name: "demo.mp4",
          assetId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          url: "https://storage.googleapis.com/bucket/demo.mp4",
          kind: "video",
          durationSeconds: 12,
          scriptLine: "Beat 1 line",
        },
      ],
      variants: [
        { id: "v1", label: "V1", angle: "Speed", hookScript: "Hook V1", deliveryStyle: "Crisp", beatLines: ["Beat 1 line"] },
        { id: "v2", label: "V2", angle: "Proof", hookScript: "Hook V2", deliveryStyle: "Warm", beatLines: ["V2 beat 1"], ...v2Patch },
        { id: "v3", label: "V3", angle: "Story", hookScript: "Hook V3", deliveryStyle: "Calm", beatLines: ["V3 beat 1"] },
      ],
    },
  });

  // First pre-POST failure allocates keySeq = 1
  await assert.rejects(() => client.generate(makeDraft()), /Temporary upload failure/);
  assert.equal(keySeq, 1);

  // Identical retry reuses the same cached pending key (keySeq stays 1)
  await assert.rejects(() => client.generate(makeDraft()), /Temporary upload failure/);
  assert.equal(keySeq, 1);

  // Changing angle, deliveryStyle, or beatLines MUST invalidate the cached fingerprint and mint a new key
  await assert.rejects(() => client.generate(makeDraft({ angle: "New angle" })), /Temporary upload failure/);
  assert.equal(keySeq, 2);

  await assert.rejects(() => client.generate(makeDraft({ angle: "New angle", deliveryStyle: "Urgent hot take" })), /Temporary upload failure/);
  assert.equal(keySeq, 3);

  failUpload = false;
  await client.generate(makeDraft({ angle: "New angle", deliveryStyle: "Urgent hot take", beatLines: ["Edited V2 beat line"] }));
  assert.equal(keySeq, 4);
  assert.equal(sentKeys.length, 1);
  assert.equal(sentKeys[0], "00000000-0000-4000-8000-000000000004");
});
