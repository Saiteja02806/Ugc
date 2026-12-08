import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { mock } from "node:test";

function readSource(relPath) {
  return readFileSync(new URL(`../${relPath}`, import.meta.url), "utf8");
}

test("recreate and talking-head static catalog helpers memoize across repeated calls and invalidate on env change", async () => {
  const { getRecreateReferences, getArchivedHookReferences } = await import(
    "../lib/explore/recreate-catalog.ts"
  );
  const { getTalkingHeadReferences } = await import(
    "../lib/explore/talking-head-reference-catalog.ts"
  );

  const prevBucket = process.env.GCP_STORAGE_BUCKET;
  const prevBase = process.env.GCP_STORAGE_PUBLIC_BASE_URL;
  try {
    process.env.GCP_STORAGE_BUCKET = "perf-test-bucket-a";
    process.env.GCP_STORAGE_PUBLIC_BASE_URL = "https://cdn-a.example.com";

    const firstRecreate = getRecreateReferences(false);
    const secondRecreate = getRecreateReferences(false);
    assert.notEqual(firstRecreate, secondRecreate, "callers get a shallow copy");
    assert.equal(firstRecreate.length, secondRecreate.length);
    assert.ok(firstRecreate.length > 0);
    // Exact same object entries confirm memoization hit without rebuilding items.
    assert.equal(firstRecreate[0], secondRecreate[0]);

    const firstArchived = getArchivedHookReferences();
    const secondArchived = getArchivedHookReferences();
    if (firstArchived.length > 0) {
      assert.equal(firstArchived[0], secondArchived[0]);
    }

    const firstTalkingHead = getTalkingHeadReferences();
    const secondTalkingHead = getTalkingHeadReferences();
    assert.notEqual(firstTalkingHead, secondTalkingHead);
    assert.equal(firstTalkingHead[0], secondTalkingHead[0]);

    process.env.GCP_STORAGE_BUCKET = "perf-test-bucket-b";
    const invalidatedTalkingHead = getTalkingHeadReferences();
    assert.notEqual(firstTalkingHead[0], invalidatedTalkingHead[0]);
  } finally {
    if (prevBucket === undefined) delete process.env.GCP_STORAGE_BUCKET;
    else process.env.GCP_STORAGE_BUCKET = prevBucket;
    if (prevBase === undefined) delete process.env.GCP_STORAGE_PUBLIC_BASE_URL;
    else process.env.GCP_STORAGE_PUBLIC_BASE_URL = prevBase;
  }
});

test("listUnifiedExploreReferenceRows coalesces concurrent in-flight Supabase reads", async () => {
  let supabaseQueryCalls = 0;
  let releaseQuery;
  const queryGate = new Promise((resolve) => {
    releaseQuery = resolve;
  });

  mock.module("@supabase/supabase-js", {
    namedExports: {
      createClient: () => ({
        from() {
          supabaseQueryCalls += 1;
          return {
            select() {
              return {
                in() {
                  return {
                    order() {
                      return {
                        async limit() {
                          await queryGate;
                          return {
                            data: [
                              {
                                id: "coalesced-ref-1",
                                format: "talking_head",
                                workflow_recipe: "cutout_avatar",
                                status: "published",
                                product_fit: "universal",
                                sub_library: null,
                                title: "Coalesced Ref",
                                video_url: "https://example.com/v.mp4",
                                preview_video_url: null,
                                hook_preview_video_url: null,
                                poster_url: "https://example.com/p.jpg",
                                audio_url: null,
                                audio_sha256: null,
                                audio_duration_seconds: null,
                                audio_title: null,
                                source_sha256: "abc",
                                source_url: null,
                                source_platform: null,
                                view_count: null,
                                duration_seconds: 12,
                                aspect_ratio: "9:16",
                                cut_markers_json: null,
                                script_json: null,
                                scene_prompt: null,
                                slides_json: null,
                                verified: true,
                                upload_batch_sequence: 1,
                              },
                            ],
                            error: null,
                          };
                        },
                      };
                    },
                  };
                },
              };
            },
          };
        },
      }),
    },
  });

  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_URL = "https://mock.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-key";

  try {
    const mod = await import("../lib/explore/unified-references-db.ts");
    mod.clearUnifiedExploreReferencesCache();

    const p1 = mod.listUnifiedExploreReferenceRows();
    const p2 = mod.listUnifiedExploreReferenceRows();
    releaseQuery();
    const [r1, r2] = await Promise.all([p1, p2]);

    assert.equal(supabaseQueryCalls, 1, `expected 1 query call, got ${supabaseQueryCalls} with r1=${JSON.stringify(r1)}`);
    assert.equal(r1.length, 1);
    assert.equal(r1[0]?.id, "coalesced-ref-1");
    assert.equal(r2[0]?.id, "coalesced-ref-1");
    mod.clearUnifiedExploreReferencesCache();
  } finally {
    mock.restoreAll();
    if (prevUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test("getUserSubscription with includeTrial:false and read-only credit flags skips RPCs and unused trial/social queries", async () => {
  const queriedTables = [];
  const calledRpcs = [];

  mock.module("@supabase/supabase-js", {
    namedExports: {
      createClient: () => ({
        rpc(fnName) {
          calledRpcs.push(fnName);
          return Promise.resolve({ data: null, error: null });
        },
        from(tableName) {
          queriedTables.push(tableName);
          const chain = {
            select() {
              return chain;
            },
            eq() {
              return chain;
            },
            is() {
              return chain;
            },
            in() {
              return chain;
            },
            gte() {
              return chain;
            },
            gt() {
              return chain;
            },
            neq() {
              return chain;
            },
            or() {
              return chain;
            },
            order() {
              return chain;
            },
            limit() {
              return chain;
            },
            maybeSingle() {
              return Promise.resolve({ data: null, error: null });
            },
            then(resolve, reject) {
              return Promise.resolve({ data: [], error: null }).then(resolve, reject);
            },
          };
          return chain;
        },
      }),
    },
  });

  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_URL = "https://mock.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-key";

  try {
    const subDb = await import("../lib/billing/subscription-db.ts");
    const result = await subDb.getUserSubscription("user-perf-1", {
      strict: true,
      refreshCredits: false,
      initializeFreeCredits: false,
      includeTrial: false,
    });

    assert.equal(result.userId, "user-perf-1");
    assert.equal(result.planKey, "free");
    assert.deepEqual(calledRpcs, []);
    assert.equal(queriedTables.includes("social_connections"), false);
    assert.equal(queriedTables.includes("subscription_entitlements"), false);
    assert.equal(queriedTables.includes("billing_subscriptions"), true);
    assert.equal(queriedTables.includes("billing_credit_balances"), true);
    assert.equal(queriedTables.includes("free_generation_credit_balances"), true);
  } finally {
    mock.restoreAll();
    if (prevUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test("handleTalkingHeadScriptGet reuses request-scoped subscription cached by isAIStudioProUser without duplicate lookup", async () => {
  let subscriptionLookups = 0;
  let profileLookups = 0;
  const verifiedUser = { uid: "perf-script-user", emailVerified: true };

  mock.module("@/lib/firebase/server-auth", {
    namedExports: {
      FirebaseAuthRequestError: class FirebaseAuthRequestError extends Error {
        status;
        constructor(message, status = 401) {
          super(message);
          this.status = status;
        }
      },
      requireFirebaseUser: async () => verifiedUser,
    },
  });

  mock.module("@/lib/billing/subscription-db", {
    namedExports: {
      BillingAccessError: class BillingAccessError extends Error {},
      getUserSubscription: async (_userId, opts) => {
        subscriptionLookups += 1;
        assert.equal(opts?.refreshCredits, false);
        assert.equal(opts?.initializeFreeCredits, false);
        assert.equal(opts?.includeTrial, false);
        return {
          userId: verifiedUser.uid,
          planKey: "growth",
          isActive: true,
          status: "active",
          freeGenerationCredits: { granted: 0, remaining: 0, reserved: 0, used: 0 },
        };
      },
    },
  });

  mock.module("@/lib/business-profiles/db", {
    namedExports: {
      getBusinessProfileForUser: async () => {
        profileLookups += 1;
        return null;
      },
    },
  });

  try {
    const { handleTalkingHeadScriptGet } = await import(
      "../lib/explore/talking-head-script-api.ts"
    );
    const response = await handleTalkingHeadScriptGet(
      new Request("https://vidmake.io/api/explore/talking-head-script?mode=sections"),
    );
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.ok, true);
    assert.equal(payload.requiresUpgrade, false);
    assert.equal(subscriptionLookups, 1, "only requireAIStudioProUser should fetch subscription");
    assert.equal(profileLookups, 1);
  } finally {
    mock.restoreAll();
  }
});

test("getAudioBootstrapForOwner runs generationAccess, history, and ElevenLabs getCatalogue in parallel", async () => {
  const events = [];
  let releaseAccess;
  const accessGate = new Promise((r) => {
    releaseAccess = r;
  });
  let releaseCatalogue;
  const catalogueGate = new Promise((r) => {
    releaseCatalogue = r;
  });

  mock.module("@/lib/billing/subscription-db", {
    namedExports: {
      BillingAccessError: class BillingAccessError extends Error {},
      getUserSubscription: async (_uid, opts) => {
        events.push(`sub:${opts?.refreshCredits}:${opts?.initializeFreeCredits}:${opts?.includeTrial}`);
        await accessGate;
        return { isActive: true, planKey: "growth", freeGenerationCredits: { granted: 0, remaining: 0, reserved: 0, used: 0 } };
      },
    },
  });

  mock.module("@/worker/src/lib/audio-store", {
    namedExports: {
      privateAudioConfigured: () => true,
      audioDb: () => ({
        from() {
          events.push("history:query");
          const chain = {
            select() { return chain; },
            eq() { return chain; },
            order() { return chain; },
            limit() { return Promise.resolve({ data: [], error: null }); },
            then(resolve) { return Promise.resolve({ data: [], error: null }).then(resolve); },
          };
          return chain;
        },
      }),
      audioRpc: async () => ({ data: null, error: null }),
      savePrivateAudio: async () => {},
      deletePrivateAudio: async () => {},
    },
  });

  const prevEnv = {
    AUDIO_GENERATION_ENABLED: process.env.AUDIO_GENERATION_ENABLED,
    ELEVENLABS_API_KEY: process.env.ELEVENLABS_API_KEY,
  };
  process.env.AUDIO_GENERATION_ENABLED = "true";
  process.env.ELEVENLABS_API_KEY = "test-eleven-key";

  try {
    const audioService = await import("../lib/audio/service.ts");
    audioService.invalidateAudioCatalogue();
    audioService.audioProvider.account = async () => {
      events.push("catalogue:start");
      await catalogueGate;
      return { paid: true, cloning: false };
    };
    audioService.audioProvider.voices = async () => [];
    audioService.audioProvider.models = async () => [{ model_id: "eleven_v3", name: "v3" }];

    const pending = audioService.getAudioBootstrapForOwner("audio-user-1", {
      refresh: true,
      refreshVerification: false,
    });

    // Wait one microtask tick: BOTH history and catalogue should start BEFORE generationAccess resolves!
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(events.includes("sub:false:false:false"));
    assert.ok(events.includes("history:query"), "history must start concurrently without waiting on generationAccess");
    assert.ok(events.includes("catalogue:start"), "ElevenLabs catalogue must start concurrently");

    releaseAccess();
    releaseCatalogue();
    const bootstrap = await pending;
    assert.equal(bootstrap.configured, true);
  } finally {
    mock.restoreAll();
    if (prevEnv.AUDIO_GENERATION_ENABLED === undefined) delete process.env.AUDIO_GENERATION_ENABLED;
    else process.env.AUDIO_GENERATION_ENABLED = prevEnv.AUDIO_GENERATION_ENABLED;
    if (prevEnv.ELEVENLABS_API_KEY === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = prevEnv.ELEVENLABS_API_KEY;
  }
});

test("preloadExploreWorkflow prefetches voice bootstrap and preloads FormatWorkspace / TalkingHeadAutoComposer", async () => {
  const prefetchedKeys = [];
  const loaded = [];
  const originalFetch = globalThis.fetch;

  mock.module("@/lib/firebase/auth", {
    namedExports: {
      getCurrentUserIdToken: async () => "mock-token",
    },
  });

  globalThis.fetch = async (url) => {
    const s = String(url);
    if (s.includes("/api/audio/bootstrap")) {
      return new Response(
        JSON.stringify({ ok: true, voices: [], canGenerate: true, catalogueSource: "account" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ ok: true, items: [], profile: null }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const { preloadExploreWorkflow } = await import("../lib/explore/workflow-preload.ts");
    const mockQueryClient = {
      async prefetchQuery(opts) {
        prefetchedKeys.push(opts.queryKey);
        return opts.queryFn({ signal: new AbortController().signal });
      },
    };
    await preloadExploreWorkflow({
      destination: "/explore/create-hook",
      localPreview: false,
      loading: false,
      user: { uid: "u-preload", emailVerified: true },
      queryClient: mockQueryClient,
      async loadComposer(workflow) {
        loaded.push(workflow);
      },
    });

    assert.ok(prefetchedKeys.some((k) => Array.isArray(k) && k[0] === "talking-head-voice-bootstrap"));
    assert.ok(prefetchedKeys.some((k) => Array.isArray(k) && k[0] === "talking-head-references"));
    assert.deepEqual(loaded, ["talking_head"]);

    const hookPreloadSrc = readSource("components/explore/use-explore-workflow-preload.ts");
    assert.match(hookPreloadSrc, /import\("@\/components\/explore\/format-workspace"\)/);
    assert.match(hookPreloadSrc, /import\("@\/components\/explore\/talking-head-auto-composer"\)/);
  } finally {
    globalThis.fetch = originalFetch;
    mock.restoreAll();
  }
});

test("TalkingHeadVoicePicker, TalkingHeadAutoComposer, and HookWorkflowPreview retain UI contracts with lazy/cached optimizations", () => {
  const voicePickerSrc = readSource("components/explore/talking-head-voice-picker.tsx");
  assert.match(voicePickerSrc, /DEFAULT_CURATED_VOICE_BOOTSTRAP/);
  assert.match(voicePickerSrc, /useQuery\(/);
  assert.doesNotMatch(voicePickerSrc, /Loading voices…/);
  assert.match(voicePickerSrc, /PopoverContent/);
  assert.match(voicePickerSrc, /VoiceOrb/);

  const composerSrc = readSource("components/explore/talking-head-auto-composer.tsx");
  assert.match(composerSrc, /queryClient\.fetchQuery/);
  assert.match(composerSrc, /talking-head-script-source/);

  const previewSrc = readSource("components/explore/hook-workflow-preview.tsx");
  assert.match(previewSrc, /import dynamic from "next\/dynamic";/);
  assert.match(previewSrc, /const WorkflowEditWorkspace = dynamic\(/);
  assert.match(previewSrc, /const WorkflowSchedulingPanel = dynamic\(/);
  assert.match(previewSrc, /const WorkflowCompositionPanel = dynamic\(/);
  assert.match(previewSrc, /const WorkflowVideoAssetPicker = dynamic\(/);
  assert.match(previewSrc, /editStepMounted \|\| stepOpen\.edit/);
  assert.match(previewSrc, /scheduleStepMounted \|\| stepOpen\.schedule/);
  assert.match(previewSrc, /useBackgroundScheduleAvailability\(\s*ownerId,\s*generationEnabled && \(editStepMounted \|\| scheduleStepMounted/);

  const routes = [
    readSource("app/api/explore/talking-head-references/route.ts"),
    readSource("app/api/explore/recreate-references/route.ts"),
    readSource("lib/ai-studio/server-access.ts"),
  ];
  for (const routeSrc of routes) {
    assert.match(routeSrc, /refreshCredits:\s*false/);
    assert.match(routeSrc, /initializeFreeCredits:\s*false/);
    assert.match(routeSrc, /includeTrial:\s*false/);
  }
});
