import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { mock, test } from "node:test";
import ts from "typescript";

import {
  buildExploreReferenceDbRow,
  validateLibraryExcelRows,
} from "../lib/explore/library-excel-contract.ts";
import { buildLibraryReviewHtml } from "../lib/explore/library-review-html.ts";
import { loadWorkflowReferenceMusic } from "../lib/explore/workflow-default-music-client.ts";
import { canonicalHookSource, canonicalInstagramSource } from "../worker/src/lib/explore-instagram-source.ts";
import { defaultDemoEdit, readFormatDemoDraft, trimmedDemoFraming } from "../lib/explore/format-demo.ts";
import * as formatEdit from "../worker/src/lib/explore-format-edit.ts";
import * as finishingContract from "../worker/src/lib/explore-finishing-contract.ts";
import * as editDraft from "../lib/explore/format-edit-draft.ts";
import { canReuseUnchangedHookSource } from "../lib/explore/unchanged-hook-source.ts";
import { getReferenceAudioPreview } from "../lib/explore/reference-audio-preview.ts";
import { applyVideoTextRemix } from "../lib/explore/remix-text-edit.ts";
import { formatPreviewAudioPosition, mapSequencePreviewDemoReference } from "../lib/explore/sequence-preview.ts";
import { withReadDeadline } from "../lib/http/read-deadline.ts";
import * as remixSource from "../lib/explore/remix-source.ts";
import * as referenceSoundtrack from "../worker/src/lib/explore-reference-soundtrack.ts";

let mockDbRows = [];
mock.module("@/lib/business-profiles/db", {
  namedExports: {
    getBusinessProfileForUser: async () => null,
  },
});
mock.module("@/lib/ai-studio/server-access", {
  namedExports: {
    requireAIStudioProUser: async () => ({ uid: "pro-user" }),
  },
});
mock.module("@/lib/firebase/server-auth", {
  namedExports: {
    FirebaseAuthRequestError: class FirebaseAuthRequestError extends Error {
      status;
      constructor(message, status = 401) {
        super(message);
        this.status = status;
      }
    },
  },
});
mock.module("@/lib/storage/storage", {
  namedExports: {
    buildPublicStorageUrl: (key) => `https://storage.googleapis.com/test-bucket/${key}`,
    isTrustedStorageUrl: (url) => url.startsWith("https://storage.googleapis.com/test-bucket/"),
  },
});
const unifiedDbActual = await import("../lib/explore/unified-references-db.ts");
const { mergeUnifiedRecreateReferences } = unifiedDbActual;
mock.module("../lib/explore/unified-references-db", {
  namedExports: {
    ...unifiedDbActual,
    getUnifiedExploreReferenceById: async (id) => mockDbRows.find((r) => r.id === id) ?? null,
  },
});

const { handleExploreReferenceAudio, resolvePairedReferenceAudioById } = await import(
  "../lib/explore/reference-paired-audio-api.ts"
);

const VALID_SHA = "a".repeat(64);
const AUDIO_SHA = "b".repeat(64);

test("Excel contract validates paired Hook audio + separate preview columns and compiles DB row", () => {
  const result = validateLibraryExcelRows([
    {
      __rowNumber: 2,
      id: "hook-closure-test",
      status: "published",
      format: "hook",
      workflow_recipe: "hook_action",
      product_fit: "mobile_app",
      sub_library: "wellness",
      title: "Closure App Silent UGC",
      source_url: "https://www.instagram.com/reels/DfuiqeZBpZl/",
      source_platform: "instagram",
      duration_seconds: 7.17,
      aspect_ratio: "9:16",
      verified: "TRUE",
      upload_batch_sequence: 1,
      local_video_path: "outputs/viral-library/videos/hook-closure-test.mp4",
      local_poster_path: "outputs/viral-library/previews/hook-closure-test/poster.jpg",
      local_preview_video_path: "outputs/viral-library/previews/hook-closure-test/preview.mp4",
      local_audio_path: "outputs/viral-library/audio/hook-closure-test.mp3",
      audio_duration_seconds: 12.23,
      audio_sha256: AUDIO_SHA,
      source_sha256: VALID_SHA,
    },
    {
      __rowNumber: 3,
      id: "hook-bad-audio",
      status: "pending_review",
      format: "hook",
      workflow_recipe: "hook_action",
      product_fit: "mobile_app",
      title: "Bad Audio Row",
      audio_duration_seconds: 999,
      audio_sha256: "not-a-sha",
      gcs_preview_video_url: "ftp://invalid",
      gcs_audio_url: "javascript:alert(1)",
    },
  ]);

  assert.equal(result.rows.length, 1);
  assert.equal(result.errors.length, 4);
  assert.deepEqual(
    result.errors.map((e) => e.column).sort(),
    ["audio_duration_seconds", "audio_sha256", "gcs_audio_url", "gcs_preview_video_url"],
  );

  const dbRow = buildExploreReferenceDbRow(result.rows[0], {
    videoUrl: "https://storage.googleapis.com/test-bucket/v.mp4",
    previewVideoUrl: "https://storage.googleapis.com/test-bucket/preview.mp4",
    posterUrl: "https://storage.googleapis.com/test-bucket/poster.jpg",
    audioUrl: "https://storage.googleapis.com/test-bucket/audio.mp3",
    audioSha256: AUDIO_SHA,
  });

  assert.equal(dbRow.video_url, "https://storage.googleapis.com/test-bucket/v.mp4");
  assert.equal(dbRow.preview_video_url, "https://storage.googleapis.com/test-bucket/preview.mp4");
  assert.equal(dbRow.hook_preview_video_url, "https://storage.googleapis.com/test-bucket/preview.mp4");
  assert.equal(dbRow.audio_url, "https://storage.googleapis.com/test-bucket/audio.mp3");
  assert.equal(dbRow.audio_sha256, AUDIO_SHA);
  assert.equal(dbRow.audio_duration_seconds, 12.23);
  assert.equal(dbRow.audio_title, "Closure App Silent UGC · Original audio");
});

test("mergeUnifiedRecreateReferences hydrates pairedAudio on silent DB Hooks and omits it on vocal Hooks", () => {
  const merged = mergeUnifiedRecreateReferences([], [
    {
      id: "hook-silent-db",
      format: "hook",
      workflow_recipe: "hook_action",
      status: "published",
      product_fit: "mobile_app",
      sub_library: "wellness",
      title: "Closure Hook",
      video_url: "https://storage.googleapis.com/test-bucket/silent.mp4",
      preview_video_url: "https://storage.googleapis.com/test-bucket/preview.mp4",
      hook_preview_video_url: "https://storage.googleapis.com/test-bucket/preview.mp4",
      poster_url: "https://storage.googleapis.com/test-bucket/poster.jpg",
      audio_url: "https://storage.googleapis.com/test-bucket/audio.mp3",
      audio_sha256: AUDIO_SHA,
      audio_duration_seconds: 12.23,
      audio_title: "Closure Hook · Original audio",
      source_sha256: VALID_SHA,
      source_url: "https://www.instagram.com/reels/DfuiqeZBpZl/",
      source_platform: "instagram",
      view_count: null,
      duration_seconds: 7.17,
      aspect_ratio: "9:16",
      cut_markers_json: null,
      script_json: null,
      scene_prompt: null,
      slides_json: null,
      verified: true,
      upload_batch_sequence: 1,
    },
    {
      id: "hook-vocal-db",
      format: "hook",
      workflow_recipe: "hook_vocal",
      status: "published",
      product_fit: "mobile_app",
      sub_library: null,
      title: "Vocal Hook",
      video_url: "https://storage.googleapis.com/test-bucket/vocal.mp4",
      preview_video_url: "https://storage.googleapis.com/test-bucket/vocal.mp4",
      hook_preview_video_url: "https://storage.googleapis.com/test-bucket/vocal.mp4",
      poster_url: "https://storage.googleapis.com/test-bucket/vocal.jpg",
      audio_url: "https://storage.googleapis.com/test-bucket/should-ignore.mp3",
      audio_sha256: AUDIO_SHA,
      audio_duration_seconds: 5,
      audio_title: "Vocal",
      source_sha256: null,
      source_url: null,
      source_platform: null,
      view_count: null,
      duration_seconds: 2.1,
      aspect_ratio: "9:16",
      cut_markers_json: null,
      script_json: null,
      scene_prompt: null,
      slides_json: null,
      verified: true,
      upload_batch_sequence: 1,
    },
  ]);

  const silent = merged.find((item) => item.id === "hook-silent-db");
  const vocal = merged.find((item) => item.id === "hook-vocal-db");
  assert.ok(silent);
  assert.equal(silent.videoUrl, "https://storage.googleapis.com/test-bucket/silent.mp4");
  assert.equal(silent.hookPreviewVideoUrl, "https://storage.googleapis.com/test-bucket/preview.mp4");
  assert.deepEqual(silent.pairedAudio, {
    title: "Closure Hook · Original audio",
    url: "https://storage.googleapis.com/test-bucket/audio.mp3",
    durationSeconds: 12.23,
  });

  assert.ok(vocal);
  assert.equal(vocal.defaultSoundOn, true);
  assert.equal(vocal.pairedAudio, undefined);
});

test("handleExploreReferenceAudio enforces strict ID validation, trusted GCS URL, and streams DB paired MP3", async () => {
  mockDbRows = [
    {
      id: "hook-db-good",
      format: "hook",
      workflow_recipe: "hook_action",
      status: "published",
      product_fit: "mobile_app",
      sub_library: null,
      title: "Closure Hook",
      video_url: "https://storage.googleapis.com/test-bucket/hook.mp4",
      preview_video_url: "https://storage.googleapis.com/test-bucket/preview.mp4",
      hook_preview_video_url: "https://storage.googleapis.com/test-bucket/preview.mp4",
      poster_url: "https://storage.googleapis.com/test-bucket/poster.jpg",
      audio_url: "https://storage.googleapis.com/test-bucket/audio.mp3",
      audio_sha256: AUDIO_SHA,
      audio_duration_seconds: 12.2,
      audio_title: "Closure Hook · Original audio",
      source_sha256: VALID_SHA,
      source_url: null,
      source_platform: null,
      view_count: null,
      duration_seconds: 7.2,
      aspect_ratio: "9:16",
      cut_markers_json: null,
      script_json: null,
      scene_prompt: null,
      slides_json: null,
      verified: true,
      upload_batch_sequence: 1,
    },
    {
      id: "hook-db-untrusted",
      format: "hook",
      workflow_recipe: "hook_action",
      status: "published",
      product_fit: "mobile_app",
      sub_library: null,
      title: "Untrusted Host",
      video_url: null,
      preview_video_url: null,
      hook_preview_video_url: null,
      poster_url: "https://storage.googleapis.com/test-bucket/poster.jpg",
      audio_url: "https://evil.example.com/audio.mp3",
      audio_sha256: AUDIO_SHA,
      audio_duration_seconds: 10,
      audio_title: "Bad",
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
  ];

  // 400 on missing/extra/bad params
  const bad1 = await handleExploreReferenceAudio(new Request("https://app.test/api/explore/reference-audio"));
  assert.equal(bad1.status, 400);
  const bad2 = await handleExploreReferenceAudio(
    new Request("https://app.test/api/explore/reference-audio?referenceId=../bad"),
  );
  assert.equal(bad2.status, 400);
  const bad3 = await handleExploreReferenceAudio(
    new Request("https://app.test/api/explore/reference-audio?referenceId=hook-db-good&url=https://evil.test"),
  );
  assert.equal(bad3.status, 400);

  // 404 on unknown
  const notFound = await handleExploreReferenceAudio(
    new Request("https://app.test/api/explore/reference-audio?referenceId=hook-does-not-exist"),
  );
  assert.equal(notFound.status, 404);

  // 503 on untrusted host
  const untrusted = await handleExploreReferenceAudio(
    new Request("https://app.test/api/explore/reference-audio?referenceId=hook-db-untrusted"),
  );
  assert.equal(untrusted.status, 503);

  // 200 streaming valid GCS MP3
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.equal(String(url), "https://storage.googleapis.com/test-bucket/audio.mp3");
    return new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg", "Content-Length": "4" },
    });
  };
  try {
    const ok = await handleExploreReferenceAudio(
      new Request("https://app.test/api/explore/reference-audio?referenceId=hook-db-good"),
    );
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("Content-Type"), "audio/mpeg");
    assert.equal(ok.headers.get("X-Explore-Music-Loopable"), "true");
    assert.equal(ok.headers.get("X-Explore-Music-Title"), "Closure Hook Original audio");
    assert.equal((await ok.arrayBuffer()).byteLength, 4);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Also resolves static paired Hook release items when absent from DB
  const staticResolved = await resolvePairedReferenceAudioById("explore-paired-hook-f525568f0bb9b496bb4545fb");
  assert.ok(staticResolved);
  assert.match(staticResolved.audioUrl, /^https:\/\/storage\.googleapis\.com\/test-bucket\/explore\/paired-references\/v1\/.*\.mp3$/);
});

test("loadWorkflowReferenceMusic fetches reference-audio and falls back to default-music on 404", async () => {
  const calls = [];
  const res = await loadWorkflowReferenceMusic({
    referenceId: "hook-closure-test",
    token: async () => "tok-1",
    assertActive: () => {},
    fetch: async (url) => {
      calls.push(String(url));
      return new Response(new Uint8Array([9, 8, 7]), {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Content-Length": "3",
          "X-Explore-Music-Loopable": "true",
          "X-Explore-Music-Title": "Closure Audio",
        },
      });
    },
  });
  assert.deepEqual(calls, ["/api/explore/reference-audio?referenceId=hook-closure-test"]);
  assert.equal(res.playback, "repeat");
  assert.equal(res.title, "Closure Audio");
  assert.equal(res.file.name, "reference-hook-closure-test.mp3");

  const fallbackCalls = [];
  const fallbackRes = await loadWorkflowReferenceMusic({
    referenceId: "hook-no-audio",
    token: async () => "tok-1",
    assertActive: () => {},
    fetch: async (url) => {
      fallbackCalls.push(String(url));
      if (String(url).startsWith("/api/explore/reference-audio")) {
        return new Response(JSON.stringify({ ok: false, error: "Not found" }), { status: 404 });
      }
      return new Response(new Uint8Array([1, 2]), {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Content-Length": "2",
          "X-Explore-Music-Loopable": "false",
        },
      });
    },
  });
  assert.deepEqual(fallbackCalls, [
    "/api/explore/reference-audio?referenceId=hook-no-audio",
    "/api/explore/default-music",
  ]);
  assert.equal(fallbackRes.playback, "once");
});

test("review.html prefers audible Hook preview video and renders extracted MP3 player", () => {
  const html = buildLibraryReviewHtml({
    rawRows: [
      {
        __rowNumber: 2,
        id: "hook-closure-november-theory",
        status: "pending_review",
        format: "hook",
        workflow_recipe: "hook_action",
        product_fit: "mobile_app",
        title: "Closure App Silent UGC",
        duration_seconds: 7.17,
        local_video_path: "outputs/viral-library/videos/hook-closure-november-theory.mp4",
        local_preview_video_path: "outputs/viral-library/previews/hook-closure-november-theory/preview.mp4",
        local_audio_path: "outputs/viral-library/audio/hook-closure-november-theory.mp3",
        audio_duration_seconds: 12.23,
        local_poster_path: "outputs/viral-library/previews/hook-closure-november-theory/poster.jpg",
      },
    ],
    workbookDisplayPath: "outputs/viral-library/library-master.xlsx",
    reviewDirAbsolute: path.resolve("outputs/viral-library"),
    repoRootAbsolute: process.cwd(),
  });

  assert.match(html, /src="\.\/previews\/hook-closure-november-theory\/preview\.mp4"/);
  assert.match(html, /Extracted Background Audio \(12\.2s\)/);
  assert.match(html, /<audio controls preload="metadata" src="\.\/audio\/hook-closure-november-theory\.mp3"/);
});

test("FormatDemoSection and FormatWorkspace wire silent-Hook paired audio cleanly while preserving vocal hooks", () => {
  const demoSrc = readFileSync("components/explore/format-demo-section.tsx", "utf8");
  const wsSrc = readFileSync("components/explore/format-workspace.tsx", "utf8");
  const finSrc = readFileSync("components/explore/use-workflow-finishing.ts", "utf8");
  const editorSrc = readFileSync("components/explore/format-video-editor.tsx", "utf8");

  assert.match(wsSrc, /hookPairedAudioReferences/);
  assert.match(wsSrc, /pairedAudioReferences=\{hookPairedAudioReferences\}/);
  assert.match(wsSrc, /selectedVideoSoundOn=\{selectedVideoSoundOn\}/);
  assert.match(wsSrc, /pairedAudioResolving=\{pairedAudioResolving\}/);
  assert.match(wsSrc, /pairedAudioPreviewUrl=\{format === "hook" \? hookPairedAudioPreviewUrl : null\}/);
  assert.match(demoSrc, /openingAsset\?\.metadata\?\.generateAudio === true/);
  assert.match(demoSrc, /openingExploreGeneration\?\.sound === "on"/);
  assert.match(demoSrc, /selectedVideoSoundOn/);
  assert.match(demoSrc, /backgroundMusicVideoId/);
  assert.match(demoSrc, /effectiveBackgroundMusic = backgroundMusicOverrideApplies/);
  assert.match(demoSrc, /loadWorkflowReferenceMusic/);
  assert.match(demoSrc, /defaultMusicReferenceId: pairedAudioRef\?\.id \?\? null/);
  assert.match(editorSrc, /pairedAudioPreviewUrl/);
  assert.match(finSrc, /defaultMusicReferenceId\?: string \| null/);
  assert.match(finSrc, /loadWorkflowReferenceMusic\(\{ \.\.\.deps\(\), referenceId: defaultMusicReferenceId \}\)/);
});

test("canonicalHookSource and canonicalInstagramSource accept /reels/, /reel/, and /p/ and normalize cleanly", () => {
  assert.deepEqual(
    canonicalHookSource("https://www.instagram.com/reels/DfuiqeZBpZl/"),
    { platform: "instagram", url: "https://www.instagram.com/reel/DfuiqeZBpZl/" },
  );
  assert.deepEqual(
    canonicalHookSource("https://instagram.com/reels/DfuiqeZBpZl?igsh=tracking#frag"),
    { platform: "instagram", url: "https://www.instagram.com/reel/DfuiqeZBpZl/" },
  );
  assert.deepEqual(
    canonicalHookSource("https://www.instagram.com/reel/Ab_C-12/"),
    { platform: "instagram", url: "https://www.instagram.com/reel/Ab_C-12/" },
  );
  assert.deepEqual(
    canonicalHookSource("https://www.instagram.com/p/Post_99"),
    { platform: "instagram", url: "https://www.instagram.com/p/Post_99/" },
  );
  assert.equal(
    canonicalInstagramSource("https://www.instagram.com/reels/DfuiqeZBpZl/?utm_source=ig"),
    "https://www.instagram.com/reel/DfuiqeZBpZl/",
  );
  assert.equal(canonicalHookSource("https://www.instagram.com/reels/DfuiqeZBpZl/extra"), null);
  assert.equal(canonicalHookSource("https://www.instagram.com/reelss/DfuiqeZBpZl/"), null);
  assert.equal(canonicalHookSource("http://www.instagram.com/reels/DfuiqeZBpZl/"), null);
});

function loadTsModule(filePath, imports = {}, globals = {}) {
  const exports = {};
  const moduleUrl = JSON.stringify(new URL(`file:///${path.resolve(filePath).replace(/\\/g, "/")}`).href);
  const code = ts.transpileModule(readFileSync(filePath, "utf8"), {
    fileName: filePath,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText.replace(/\bimport\.meta\.url\b/g, moduleUrl);
  vm.runInNewContext(code, {
    exports,
    URL,
    URLSearchParams,
    Response,
    Request,
    AbortController,
    AbortSignal,
    Buffer,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    console,
    process,
    require(name) {
      if (name in imports) return imports[name];
      if (name.startsWith("@/components/") || name === "lucide-react") {
        return new Proxy({}, { get: (_, key) => String(key) });
      }
      throw new Error(`Unexpected import in ${filePath}: ${name}`);
    },
    ...globals,
  });
  return exports;
}

test("GET /api/media/[assetId] exposes exploreReferenceId and soundOn from job input, exploreGeneration, and edit_export/combined_render parents", async () => {
  const assets = new Map();
  const jobs = new Map();
  const route = loadTsModule("app/api/media/[assetId]/route.ts", {
    "@/lib/firebase/server-auth": {
      FirebaseAuthRequestError: class extends Error { status = 401; },
      requireFirebaseUser: async () => ({ uid: "owner-1" }),
    },
    "@/lib/explore/creator-account-access": { canAccessCreatorAccounts: () => false },
    "@/lib/jobs/background-jobs": {
      getBackgroundJobForUser: async ({ jobId, userId }) => (userId === "owner-1" ? jobs.get(jobId) ?? null : null),
    },
    "@/lib/explore/remix-source": remixSource,
    "@/lib/ai-studio/generated-image-history-metadata": { getGeneratedImageHistoryMetadata: () => ({}) },
    "@/lib/ai-studio/generated-video-history-metadata": { getGeneratedVideoHistoryMetadata: () => ({ model: "kling_motion_control" }) },
    "@/lib/media/media-storage": {
      getMediaAssetForOwner: async ({ assetId, userId }) => (userId === "owner-1" ? assets.get(assetId) ?? null : null),
      serializeMediaAsset: (row) => ({ id: row.id, metadata: { ...(row.metadata ?? {}) } }),
      softDeleteMediaAsset: async () => null,
      updateMediaAssetForOwner: async () => null,
    },
  });

  const jobSilentId = "00000000-0000-4000-8000-000000000101";
  const jobSoundOnId = "00000000-0000-4000-8000-000000000102";
  jobs.set(jobSilentId, {
    jobType: "generate_hook_video",
    input: { exploreFormat: "hook", referenceType: "hook", referenceId: "hook-closure-test", generateAudio: false, hookIdea: "PRIVATE_PROMPT" },
    output: {},
  });
  jobs.set(jobSoundOnId, {
    jobType: "generate_hook_video",
    input: { exploreFormat: "hook", referenceType: "hook", referenceId: "hook-closure-test", generateAudio: true },
    output: {},
  });

  assets.set("vid-silent", { id: "vid-silent", source_type: "generated_video", source_record_id: jobSilentId, metadata: { backgroundJobId: jobSilentId } });
  assets.set("vid-sound-on", { id: "vid-sound-on", source_type: "generated_video", source_record_id: jobSoundOnId, metadata: { backgroundJobId: jobSoundOnId } });
  assets.set("vid-meta-sound", { id: "vid-meta-sound", source_type: "generated_video", source_record_id: null, metadata: { exploreGeneration: { sound: "on" } } });
  assets.set("combined-child", {
    id: "combined-child",
    source_type: "combined_render",
    source_record_id: null,
    parent_asset_id: "vid-silent",
    metadata: { exploreFinish: true, draft: { sourceAssetId: "vid-silent" } },
  });
  assets.set("edit-child", {
    id: "edit-child",
    source_type: "edit_export",
    source_record_id: null,
    parent_asset_id: null,
    metadata: { sourceAssetId: "vid-sound-on" },
  });

  const read = async (assetId, query = "") => {
    const res = await route.GET(new Request(`https://app.test/api/media/${assetId}${query}`), { params: Promise.resolve({ assetId }) });
    assert.equal(res.status, 200);
    return (await res.json()).asset;
  };

  const silent = await read("vid-silent", "?remixSource=1");
  assert.equal(silent.metadata.exploreReferenceId, "hook-closure-test");
  assert.equal(silent.metadata.generateAudio, false);
  assert.equal(silent.metadata.soundOn, false);
  assert.doesNotMatch(JSON.stringify(silent), /PRIVATE_PROMPT/);

  const soundOn = await read("vid-sound-on", "?generationDetails=1");
  assert.equal(soundOn.metadata.exploreReferenceId, "hook-closure-test");
  assert.equal(soundOn.metadata.generateAudio, true);
  assert.equal(soundOn.metadata.soundOn, true);

  const metaSound = await read("vid-meta-sound");
  assert.equal(metaSound.metadata.soundOn, true);
  assert.equal(metaSound.metadata.generateAudio, true);

  const combined = await read("combined-child", "?remixSource=1");
  assert.equal(combined.metadata.exploreReferenceId, "hook-closure-test");
  assert.equal(combined.metadata.soundOn, false);

  const edited = await read("edit-child", "?remixSource=1");
  assert.equal(edited.metadata.exploreReferenceId, "hook-closure-test");
  assert.equal(edited.metadata.soundOn, true);
});

function createFormatDemoHarness(storage = new Map()) {
  const slots = [];
  const effects = [];
  const queryInputs = [];
  let cursor = 0;
  let needsRender = false;
  let tree = null;
  let composition = null;
  const previewAudioUrls = [];
  const localStorage = {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k),
  };
  const queueEffect = (callback, deps, layout = false) => {
    const i = cursor++;
    const previous = slots[i];
    if (!previous || !deps || deps.some((dep, n) => !Object.is(dep, previous.deps?.[n]))) {
      slots[i] = { deps, cleanup: previous?.cleanup };
      effects.push({ i, callback, layout });
    }
  };
  const react = {
    useId: () => "demo-test-id",
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = { value: typeof initial === "function" ? initial() : initial };
      return [
        slots[i].value,
        (next) => {
          const value = typeof next === "function" ? next(slots[i].value) : next;
          if (!Object.is(value, slots[i].value)) {
            slots[i].value = value;
            needsRender = true;
          }
        },
      ];
    },
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useCallback(callback, deps) {
      const i = cursor++;
      const previous = slots[i];
      if (!previous || deps.some((dep, n) => !Object.is(dep, previous.deps[n]))) slots[i] = { callback, deps };
      return slots[i].callback;
    },
    useMemo(callback, deps) {
      const i = cursor++;
      const previous = slots[i];
      if (!previous || deps.some((dep, n) => !Object.is(dep, previous.deps[n]))) slots[i] = { value: callback(), deps };
      return slots[i].value;
    },
    useEffect: (callback, deps) => queueEffect(callback, deps),
    useLayoutEffect: (callback, deps) => queueEffect(callback, deps, true),
  };
  const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: "fragment" };
  const mod = loadTsModule(
    "components/explore/format-demo-section.tsx",
    {
      react,
      "react/jsx-runtime": jsx,
      "react-dom": { createPortal: (children, target) => ({ type: "portal", props: { children, target } }) },
      "@tanstack/react-query": {
        useQuery(input) {
          queryInputs.push(input);
          return { data: undefined, isError: false, isPending: false, isFetching: false, refetch() {} };
        },
      },
      "@/contexts/auth-context": { useAuth: () => ({ user: { uid: "owner-1" } }) },
      "@/lib/http/read-deadline": { withReadDeadline },
      "./clip-preview-controls": { ClipPreviewControls: "ClipPreviewControls" },
      "./clip-trim-timeline": { ClipTrimTimeline: "ClipTrimTimeline" },
      "./format-video-editor.module.css": { default: new Proxy({}, { get: (_, name) => name }) },
      "@/components/explore/use-workflow-source-video": {
        useWorkflowSourceVideo: () => ({
          mode: "upload", source: null, preview: null, busy: false, error: null,
          setMode() {}, selectAsset: () => false, chooseUpload: async () => false, cancelUpload() {}, removeUpload() {}, clearSelection() {}, clearUploadError() {},
        }),
      },
      "@/components/explore/use-local-workflow-media": {
        useLocalWorkflowMedia: () => ({ asset: null, loading: false, error: null, choose: async () => true, remove() {} }),
      },
      "@/components/explore/use-workflow-finishing": { DEFAULT_FINISHING_OPTIONS: {}, useWorkflowFinishing: () => ({}) },
      "@/lib/explore/remix-text-edit": { applyVideoTextRemix },
      "@/lib/explore/format-demo": { defaultDemoEdit, readFormatDemoDraft, trimmedDemoFraming },
      "@/lib/explore/unchanged-hook-source": { canReuseUnchangedHookSource },
      "@/lib/explore/reference-audio-preview": { getReferenceAudioPreview },
      "@/lib/explore/workflow-default-music-client": { loadWorkflowDefaultMusic: async () => { throw new Error("unexpected"); }, loadWorkflowReferenceMusic },
      "@/lib/explore/sequence-preview": { mapSequencePreviewDemoReference },
      "@/worker/src/lib/explore-format-edit": formatEdit,
      "@/worker/src/lib/explore-finishing-contract": finishingContract,
      "@/lib/explore/format-edit-draft": editDraft,
      "@/components/explore/use-clip-draft-save": {
        useClipDraftSave: () => ({ loaded: true, busy: false, dirty: false, saved: null, error: null, reload() {}, save: async () => null }),
      },
      "@/lib/explore/format-video-source": { formatVideoFromAsset: (v) => v },
      "@/lib/firebase/auth": { getCurrentUserIdToken: async () => "tok" },
      "@/lib/ai-studio/media-client": { fetchAIStudioMediaAsset: async () => { throw new Error("unexpected"); } },
      "@/lib/ai-studio/reference-media-upload": { uploadAIStudioReferenceMedia: async () => { throw new Error("unexpected"); } },
      "@/components/explore/workflow-creation.module.css": new Proxy({}, { get: (_, name) => name }),
    },
    { window: { localStorage }, localStorage },
  );
  const nodes = (n) => (Array.isArray(n) ? n.flatMap(nodes) : n && typeof n === "object" ? [n, ...nodes(n.props?.children)] : []);
  const idA = "00000000-0000-4000-8000-000000000010";
  const baseProps = {
    format: "hook",
    videoId: idA,
    opening: null,
    openingRevision: 0,
    enabled: true,
    active: true,
    backgroundScheduling: true,
    controlsTarget: { name: "controls" },
    actionsTarget: { name: "actions" },
    resultsTarget: { name: "results" },
    openingClipState: { sourceId: idA, editing: defaultDemoEdit(6), backgroundAssetId: null, backgroundPlayback: "once", output: null, busy: false, error: null, needsSaving: false },
    onDirty() {},
    onSelectionChange() {},
    onSaved() {},
    onSkip() {},
    onContinue() {},
    onPendingCompositionChange: (value) => { composition = value; },
    onPairedAudioPreviewUrlChange: (url) => { previewAudioUrls.push(url); },
    pairedAudioReferences: [{ id: "hook-closure-test", title: "Closure Audio", url: "https://storage.googleapis.com/test-bucket/audio.mp3" }],
    selectedPairedReferenceId: "hook-closure-test",
    selectedVideoSoundOn: false,
    pairedAudioResolving: false,
  };
  function render(patch = {}) {
    Object.assign(baseProps, patch);
    queryInputs.length = 0;
    for (let pass = 0; pass < 20; pass++) {
      needsRender = false;
      cursor = 0;
      tree = mod.FormatDemoSection(baseProps);
      while (effects.length) {
        const layout = effects.findIndex((e) => e.layout);
        const [effect] = effects.splice(layout < 0 ? 0 : layout, 1);
        slots[effect.i].cleanup?.();
        slots[effect.i].cleanup = effect.callback();
      }
      if (!needsRender) return tree;
    }
    throw new Error("Demo harness did not settle");
  }
  return {
    render,
    storage,
    queryInputs,
    previewAudioUrls,
    get composition() { return composition; },
    switchNode: () => nodes(tree).find((n) => n.props?.role === "switch" && n.props?.["aria-label"] === "Background audio"),
  };
}

test("FormatDemoSection prevents Sound-ON double-mix, isolates per-video music toggle, blocks generic stock music while resolving, and emits paired audio preview URL", () => {
  const idA = "00000000-0000-4000-8000-000000000010";
  const idB = "00000000-0000-4000-8000-000000000011";
  const storage = new Map();
  const h = createFormatDemoHarness(storage);

  // 1. Fresh silent Hook A with paired audio defaults ON and emits paired preview URL for Demo/Edit playback.
  h.render({ videoId: idA });
  assert.equal(h.switchNode().props["aria-checked"], true);
  assert.equal(h.previewAudioUrls.at(-1), "https://storage.googleapis.com/test-bucket/audio.mp3");
  assert.equal(h.queryInputs.findLast((q) => q.queryKey[0] === "format-default-music-preview").enabled, true);

  // 2. Toggling Background audio OFF on Hook A turns it OFF for Hook A and clears preview URL.
  h.switchNode().props.onClick();
  h.render();
  assert.equal(h.switchNode().props["aria-checked"], false);
  assert.equal(h.previewAudioUrls.at(-1), null);
  assert.equal(h.composition.draft.backgroundVolume, 0, "Explicit OFF marks backgroundVolume: 0 so worker fallback cannot re-add music");

  // 3. Reloading Hook A preserves OFF; switching to newly created Hook B re-enables paired audio automatically!
  const reloadedA = createFormatDemoHarness(storage);
  reloadedA.render({ videoId: idA });
  assert.equal(reloadedA.switchNode().props["aria-checked"], false);

  const hookB = createFormatDemoHarness(storage);
  hookB.render({
    videoId: idB,
    openingClipState: { sourceId: idB, editing: defaultDemoEdit(6), backgroundAssetId: null, backgroundPlayback: "once", output: null, busy: false, error: null, needsSaving: false },
  });
  assert.equal(hookB.switchNode().props["aria-checked"], true, "Toggling OFF on Hook A never kills paired audio on Hook B");
  assert.equal(hookB.previewAudioUrls.at(-1), "https://storage.googleapis.com/test-bucket/audio.mp3");

  // 4. Sound-ON Hook (even with backgroundScheduling=true and opening=null) never double-mixes paired audio.
  const soundOn = createFormatDemoHarness(new Map());
  soundOn.render({ videoId: idB, selectedVideoSoundOn: true });
  assert.equal(soundOn.switchNode().props["aria-checked"], false);
  assert.equal(soundOn.previewAudioUrls.at(-1), null);
  assert.equal(soundOn.queryInputs.findLast((q) => q.queryKey[0] === "format-default-music-preview").enabled, false);

  // 5. While pairedAudioResolving is true (reload/History race), defaultMusicQuery waits and composition refuses premature generic stock audio.
  const resolving = createFormatDemoHarness(new Map());
  resolving.render({ videoId: idA, selectedPairedReferenceId: null, pairedAudioResolving: true });
  assert.equal(resolving.queryInputs.findLast((q) => q.queryKey[0] === "format-default-music-preview").enabled, false);
  assert.match(resolving.composition.error ?? "", /Loading reference audio/);
});

test("FormatVideoEditor plays pairedAudioPreviewUrl in Hook Demo/Edit without double-mixing Schedule addedAudio or affecting Wall", () => {
  const nodes = (n) => (Array.isArray(n) ? n.flatMap(nodes) : n && typeof n === "object" ? [n, ...nodes(n.props?.children)] : []);
  for (const format of ["hook", "wall_text"]) {
    let cursor = 0;
    const slots = [];
    const effects = [];
    let reportedPreview = null;
    const react = {
      useId: () => "ed-id",
      useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial; return [slots[i], (v) => { slots[i] = typeof v === "function" ? v(slots[i]) : v; }]; },
      useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
      useCallback: (fn) => fn,
      useMemo: (fn) => fn(),
      useEffect: (fn) => effects.push(fn),
    };
    const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: "fragment" };
    const source = { id: "00000000-0000-4000-8000-000000000010", status: "ready", collection: "video", mimeType: "video/mp4", url: "/hook.mp4", durationSeconds: 6, width: 720, height: 1280, metadata: {} };
    const mod = loadTsModule(
      "components/explore/format-video-editor.tsx",
      {
        react,
        "react/jsx-runtime": jsx,
        "react-dom": { createPortal: (children, target) => ({ type: "portal", props: { children, target } }) },
        "@tanstack/react-query": { useQuery: (opts) => ({ data: opts.queryKey[0] === "explore-edit-source" ? source : undefined }) },
        "@/contexts/auth-context": { useAuth: () => ({ user: { uid: "owner-1" } }) },
        "./clip-preview-controls": { ClipPreviewControls: "ClipPreviewControls" },
        "./clip-trim-timeline": { ClipTrimTimeline: "ClipTrimTimeline" },
        "@/components/explore/format-video-text-fields": { FormatVideoTextFields: "FormatVideoTextFields", trimFormatVideoEdit: (e) => e },
        "@/components/explore/remix-text-section": { RemixTextSection: "RemixTextSection" },
        "@/components/explore/format-video-text-overlay": { FormatVideoTextOverlay: "FormatVideoTextOverlay" },
        "@/lib/explore/remix-text-edit": { applyVideoTextRemix },
        "@/lib/explore/hook-remix-source": { repairHookRemixEdit: (e) => e },
        "@/lib/explore/clip-preview-time": { clipPreviewTextTimeMs: (t) => t },
        "@/lib/explore/remix-source": remixSource,
        "@/components/explore/use-local-workflow-media": { useLocalWorkflowMedia: () => ({ asset: null, loading: false, error: null }) },
        "@/components/explore/use-workflow-finishing": { DEFAULT_FINISHING_OPTIONS: {}, useWorkflowFinishing: () => ({ output: null, action: { disabled: false, busy: false, message: "", error: null } }) },
        "@/lib/ai-studio/media-client": { fetchAIStudioMediaAsset: async () => source },
        "@/lib/explore/format-video-source": { formatVideoFromAsset: (v) => v },
        "@/lib/ai-studio/reference-media-upload": { uploadAIStudioReferenceMedia: async () => { throw new Error("unexpected"); } },
        "@/lib/firebase/auth": { getCurrentUserIdToken: async () => "tok" },
        "@/worker/src/lib/explore-format-edit": formatEdit,
        "@/lib/explore/format-edit-draft": editDraft,
        "@/lib/explore/wall-text-editor": { fullDurationWallText: (e) => e },
        "@/lib/explore/hook-text-timing": { fullDurationSingleHookText: (e) => e },
        "@/lib/explore/unchanged-hook-source": { canReuseUnchangedHookSource },
        "@/worker/src/lib/explore-finishing-contract": finishingContract,
        "@/components/explore/format-workspace.module.css": new Proxy({}, { get: (_, k) => k }),
        "./format-video-editor.module.css": new Proxy({}, { get: (_, k) => k }),
        "@/lib/explore/reference-audio-preview": { getReferenceAudioPreview },
        "@/components/explore/use-clip-draft-save": { useClipDraftSave: () => ({ loaded: true, busy: false, dirty: false, saved: null, error: null, reload() {}, save: async () => null }) },
        "@/lib/http/read-deadline": { withReadDeadline },
        "@/lib/explore/sequence-preview": { formatPreviewAudioPosition },
      },
      { window: {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } },
    );
    const tree = mod.FormatVideoEditor({
      format,
      video: { ...source, mediaAssetId: source.id, title: "Hook", ratio: "9:16" },
      active: true,
      editingActive: true,
      controlsTarget: {},
      resultsTarget: {},
      enabled: true,
      pairedAudioPreviewUrl: "https://storage.googleapis.com/test-bucket/audio.mp3",
      onDirty() {},
      onSaved() {},
      onContinue() {},
      onPreviewChange: (p) => { reportedPreview = p; },
    });
    for (const effect of effects) effect();
    const audioEl = nodes(tree).find((n) => n.type === "audio" && n.props?.["aria-label"] === "Background audio preview");
    if (format === "hook") {
      assert.ok(audioEl, "Hook Demo/Edit renders synchronized paired audio preview");
      assert.equal(audioEl.props.src, "https://storage.googleapis.com/test-bucket/audio.mp3");
      assert.equal(audioEl.props.loop, true);
    } else {
      assert.equal(audioEl, undefined, "Non-Hook workflows never play Hook pairedAudioPreviewUrl");
    }
    assert.equal(reportedPreview.segment.addedAudio, null, "Paired preview audio never duplicates into Schedule segment.addedAudio");
  }
});

test("worker finish-explore-video resolves DB paired audio via backgroundJobId fallback and never double-mixes Sound-ON, music-OFF, or custom audio", async () => {
  const prevBucket = process.env.GCP_STORAGE_BUCKET;
  const prevBase = process.env.GCP_STORAGE_PUBLIC_BASE_URL;
  process.env.GCP_STORAGE_BUCKET = "test-bucket";
  process.env.GCP_STORAGE_PUBLIC_BASE_URL = "https://storage.googleapis.com/test-bucket";
  try {
    const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    // 1. Verify ExploreFinishingStore.readBackgroundJobInput enforces owner scoping, UUID check, and generate_hook_video type.
    const queryCalls = [];
    const mockDb = {
      from(table) {
        queryCalls.push(["from", table]);
        return {
          select(cols) { queryCalls.push(["select", cols]); return this; },
          eq(k, v) { queryCalls.push(["eq", k, v]); return this; },
          maybeSingle: async () => ({
            data: { job_type: "generate_hook_video", input_json: { exploreFormat: "hook", referenceId: "hook-db-closure", generateAudio: false } },
            error: null,
          }),
        };
      },
    };
    const { ExploreFinishingStore } = loadTsModule("worker/src/lib/explore-finishing-store.ts", {
      "@supabase/supabase-js": { createClient: () => { throw new Error("unexpected"); } },
      "./explore-finishing-contract.js": finishingContract,
      "../subtitles/contracts.js": { validateTranscript: (v) => v },
      "../subtitles/elevenlabs-contract.js": { SCRIBE_MODEL: "scribe_v2", SCRIBE_PROVIDER_KEY: "elevenlabs" },
    });
    const store = new ExploreFinishingStore(mockDb);
    assert.equal(await store.readBackgroundJobInput("owner-1", "not-a-uuid"), null);
    assert.equal(queryCalls.length, 0);
    const loadedInput = await store.readBackgroundJobInput("owner-1", id(50));
    assert.deepEqual(loadedInput, { exploreFormat: "hook", referenceId: "hook-db-closure", generateAudio: false });
    assert.ok(queryCalls.some((c) => c[0] === "eq" && c[1] === "user_id" && c[2] === "owner-1"));

    // 2. Exercise real worker/src/jobs/finish-explore-video.ts via TS load.
    const verifiedAudio = [];
    const finishJobMod = loadTsModule(
      "worker/src/jobs/finish-explore-video.ts",
      {
        "node:fs/promises": await import("node:fs/promises"),
        "node:os": await import("node:os"),
        "node:path": await import("node:path"),
        "node:url": await import("node:url"),
        "../lib/explore-finishing-contract.js": finishingContract,
        "../lib/explore-finishing-store.js": { ExploreFinishingStore },
        "../lib/explore-finishing-storage.js": { ExploreFinishingStorage: class {} },
        "../lib/private-media.js": { isPrivateMedia: () => false },
        "../lib/explore-video-finishing.js": { finishExploreVideo: async () => { throw new Error("stub"); } },
        "../retryable-job-error.js": { RetryableJobError: class extends Error {} },
        "../subtitles/elevenlabs-provider.js": { configuredScribeProvider: () => undefined },
        "../subtitles/contracts.js": { parsePlacement: () => null, parseStyle: () => null },
        "../lib/explore-reference-soundtrack.js": referenceSoundtrack,
        "../lib/explore-reference-audio-render.js": {
          verifyReferenceAudioFile: async (file, sha) => { verifiedAudio.push({ file, sha }); },
        },
        "../lib/schedule-finalization.js": { finalizeExploreVideoSchedule: async () => ({ ok: true }) },
      },
    );

    const runScenario = async ({ sourceMeta, jobInput, draftPatch = {} }) => {
      const downloads = [];
      let finishOpts = null;
      const receipt = {
        user_id: "owner-1",
        request_key: id(3),
        job_id: id(4),
        output_asset_id: id(5),
        fingerprint: "a".repeat(64),
        status: "queued",
        draft: {
          version: 1,
          kind: "hook",
          sourceAssetId: id(1),
          demoAssetId: id(2),
          demoAudioAssetId: null,
          demoAudioPlayback: "once",
          backgroundAssetId: null,
          backgroundPlayback: "once",
          subtitles: null,
          ...draftPatch,
        },
      };
      const job = {
        id: receipt.job_id,
        job_type: "render_demo_video",
        project_id: "explore",
        user_id: "owner-1",
        claim_token: id(7),
        idempotency_key: `explore-finish:${receipt.request_key}`,
        input_json: { version: 1, userId: "owner-1", requestKey: receipt.request_key, fingerprint: receipt.fingerprint, outputAssetId: receipt.output_asset_id },
      };
      const deps = {
        store: {
          read: async () => receipt,
          asset: async (_owner, assetId) =>
            assetId === id(1)
              ? { id: id(1), source_type: "generated_video", storage_key: "videos/hook.mp4", ratio: "9:16", metadata: sourceMeta }
              : { id: assetId, source_type: "upload", storage_key: `owned/${assetId}`, ratio: "9:16", metadata: {} },
          readBackgroundJobInput: async (owner, jobId) => {
            assert.equal(owner, "owner-1");
            assert.equal(jobId, id(50));
            return jobInput;
          },
          readExploreReferenceAudio: async (refId) =>
            refId === "hook-db-closure"
              ? {
                  id: "hook-db-closure",
                  format: "hook",
                  status: "published",
                  audio_url: "https://storage.googleapis.com/test-bucket/explore/library/v1/hook-db-closure/audio.mp3",
                  audio_sha256: AUDIO_SHA,
                  audio_duration_seconds: 12.2,
                }
              : null,
          claimSpeech: async () => { throw new Error("unexpected"); },
          saveSpeech: async () => { throw new Error("unexpected"); },
          finalize: async () => receipt.output_asset_id,
        },
        storage: {
          existing: async () => null,
          download: async (key) => { downloads.push(key); },
          upload: async () => ({ storageKey: `explore/finishes/${receipt.output_asset_id}/video.mp4`, url: "https://storage.googleapis.com/test-bucket/out.mp4" }),
        },
        finish: async (opts) => {
          finishOpts = opts;
          return { outputPath: "out.mp4", referenceAudioBasePath: "clean.mp4", durationMs: 4000, width: 720, height: 1280, sourceHashes: [], segments: [], demoAudioTiming: null, backgroundMusicTiming: null, subtitleStyle: null, subtitlePlacement: null, subtitleWordCount: 0 };
        },
      };
      await finishJobMod.runFinishExploreVideoJob(job, { checkpoint: async () => {} }, deps);
      return { downloads, finishOpts };
    };

    // Case A: Silent DB Hook without exploreReferenceId -> resolves via backgroundJobId and mixes paired MP3!
    const fallback = await runScenario({
      sourceMeta: { backgroundJobId: id(50), jobType: "generate_hook_video", exploreFormat: "hook" },
      jobInput: { exploreFormat: "hook", referenceType: "hook", referenceId: "hook-db-closure", generateAudio: false },
    });
    assert.ok(fallback.downloads.includes("explore/library/v1/hook-db-closure/audio.mp3"), "DB paired MP3 downloaded via backgroundJobId fallback");
    assert.ok(fallback.finishOpts.referenceAudioPath, "Paired MP3 passed to FFmpeg finisher");
    assert.equal(verifiedAudio.at(-1).sha, AUDIO_SHA);

    // Case B: Sound-ON in jobInput (generateAudio: true) -> NEVER double-mix!
    const soundOnJob = await runScenario({
      sourceMeta: { backgroundJobId: id(50), jobType: "generate_hook_video", exploreFormat: "hook" },
      jobInput: { exploreFormat: "hook", referenceType: "hook", referenceId: "hook-db-closure", generateAudio: true },
    });
    assert.equal(soundOnJob.finishOpts.referenceAudioPath, undefined, "Sound-ON job never double-mixes paired MP3");

    // Case C: Sound-ON in exploreGeneration.sound -> NEVER double-mix!
    const soundOnMeta = await runScenario({
      sourceMeta: { backgroundJobId: id(50), exploreGeneration: { sound: "on" } },
      jobInput: { exploreFormat: "hook", referenceType: "hook", referenceId: "hook-db-closure", generateAudio: false },
    });
    assert.equal(soundOnMeta.finishOpts.referenceAudioPath, undefined, "exploreGeneration.sound==='on' never double-mixes paired MP3");

    // Case D: User turned Background music OFF (backgroundVolume: 0) -> NEVER re-add paired MP3!
    const musicOff = await runScenario({
      sourceMeta: { backgroundJobId: id(50), exploreFormat: "hook" },
      jobInput: { exploreFormat: "hook", referenceType: "hook", referenceId: "hook-db-closure", generateAudio: false },
      draftPatch: { backgroundVolume: 0 },
    });
    assert.equal(musicOff.finishOpts.referenceAudioPath, undefined, "Explicit background music OFF skips DB paired fallback");

    // Case E: Custom or already-attached backgroundAssetId -> NEVER double-mix or override!
    const customAudio = await runScenario({
      sourceMeta: { backgroundJobId: id(50), exploreFormat: "hook" },
      jobInput: { exploreFormat: "hook", referenceType: "hook", referenceId: "hook-db-closure", generateAudio: false },
      draftPatch: { backgroundAssetId: id(99), backgroundPlayback: "repeat" },
    });
    assert.equal(customAudio.finishOpts.referenceAudioPath, undefined, "Explicit draft.backgroundAssetId skips DB paired fallback");
    assert.ok(customAudio.finishOpts.backgroundMusicPath, "Explicit draft.backgroundAssetId stays intact");

    // Case F: Muted DB Hook (rawMeta.generateAudio === false) WITH draft.editing enabled keeps paired MP3!
    const mutedWithEditsAndRef = await runScenario({
      sourceMeta: { exploreReferenceId: "hook-db-closure", generateAudio: false, exploreFormat: "hook" },
      draftPatch: { editing: { version: 1, trimStartMs: 0, trimEndMs: 3500, musicVolume: 0.4, overlays: [] } },
    });
    assert.ok(mutedWithEditsAndRef.finishOpts.referenceAudioPath, "Muted DB Hook with exploreReferenceId + draft.editing retains paired MP3");

    // Case G: Muted DB Hook via backgroundJobId fallback WITH draft.editing enabled keeps paired MP3!
    const mutedWithEditsFallback = await runScenario({
      sourceMeta: { backgroundJobId: id(50), generateAudio: false, exploreFormat: "hook" },
      jobInput: { exploreFormat: "hook", referenceType: "hook", referenceId: "hook-db-closure", generateAudio: false },
      draftPatch: { editing: { version: 1, trimStartMs: 0, trimEndMs: 3500, musicVolume: 0.4, overlays: [] } },
    });
    assert.ok(mutedWithEditsFallback.finishOpts.referenceAudioPath, "Muted DB Hook via backgroundJobId + draft.editing retains paired MP3");

    // Case H: Muted DB Hook with editing.musicVolume === 0 stays suppressed!
    const mutedMusicZero = await runScenario({
      sourceMeta: { exploreReferenceId: "hook-db-closure", generateAudio: false, exploreFormat: "hook" },
      draftPatch: { editing: { version: 1, trimStartMs: 0, trimEndMs: 3500, musicVolume: 0, overlays: [] } },
    });
    assert.equal(mutedMusicZero.finishOpts.referenceAudioPath, undefined, "editing.musicVolume === 0 suppresses paired MP3");

    // Case I: recoverPendingSchedule rethrows permanent 4xx / missing-config errors directly, retries transient errors
    assert.equal(finishJobMod.isPermanentScheduleFinalizationError(new Error("Schedule finalization failed (HTTP 400): bad payload")), true);
    assert.equal(finishJobMod.isPermanentScheduleFinalizationError(new Error("Schedule finalization failed (HTTP 401): unauthorized")), true);
    assert.equal(finishJobMod.isPermanentScheduleFinalizationError(new Error("Schedule finalization failed (HTTP 403): forbidden")), true);
    assert.equal(finishJobMod.isPermanentScheduleFinalizationError(new Error("Schedule finalization failed (HTTP 404): not found")), true);
    assert.equal(finishJobMod.isPermanentScheduleFinalizationError(new Error("Schedule finalization failed (HTTP 409): conflict")), true);
    assert.equal(finishJobMod.isPermanentScheduleFinalizationError(new Error("Missing UGC_INTERNAL_APP_URL")), true);
    assert.equal(finishJobMod.isPermanentScheduleFinalizationError(new Error("Set UGC_INTERNAL_SCHEDULING_SECRET")), true);
    assert.equal(finishJobMod.isPermanentScheduleFinalizationError(new Error("Response lost")), false);
    assert.equal(finishJobMod.isPermanentScheduleFinalizationError(new Error("Schedule finalization failed (HTTP 503): unavailable")), false);

    // End-to-end completed recovery through runFinishExploreVideoJob
    const runRecovery = async (scheduleError) => {
      const reqKey = id(77);
      const outAssetId = id(78);
      const job = {
        id: id(79),
        user_id: "user-1",
        job_type: "render_demo_video",
        project_id: "explore",
        idempotency_key: `explore-finish:${reqKey}`,
        claim_token: "claim-79",
        input_json: { version: 1, userId: "user-1", requestKey: reqKey, fingerprint: "fp-79", outputAssetId: outAssetId },
      };
      const deps = {
        store: {
          read: async () => ({
            id: id(80),
            user_id: "user-1",
            job_id: job.id,
            request_key: reqKey,
            fingerprint: "fp-79",
            output_asset_id: outAssetId,
            status: "completed",
            draft: { kind: "hook", sourceAssetId: id(81) },
            transcript: null,
          }),
          asset: async () => ({ id: outAssetId, storage_key: "explore/finishes/out.mp4", metadata: {} }),
          claimSpeech: async () => {},
          saveSpeech: async () => {},
          finalize: async () => {},
          hasPendingSchedule: async () => true,
        },
        storage: { existing: async () => null, download: async () => {}, upload: async () => ({ storageKey: "", url: "" }) },
        finish: async () => { throw new Error("Must not re-render completed video"); },
        finalizeSchedule: async () => { throw scheduleError; },
      };
      await finishJobMod.runFinishExploreVideoJob(job, { checkpoint: async () => {} }, deps);
    };
    await assert.rejects(
      () => runRecovery(new Error("Schedule finalization failed (HTTP 400): bad request")),
      (err) => !/schedule confirmation will be recovered/i.test(err.message) && /HTTP 400/.test(err.message),
    );
    await assert.rejects(
      () => runRecovery(new Error("Missing UGC_INTERNAL_APP_URL")),
      (err) => !/schedule confirmation will be recovered/i.test(err.message) && /Missing UGC_INTERNAL_APP_URL/.test(err.message),
    );
    await assert.rejects(
      () => runRecovery(new Error("Response lost")),
      (err) => /schedule confirmation will be recovered/i.test(err.message),
    );
  } finally {
    if (prevBucket === undefined) delete process.env.GCP_STORAGE_BUCKET; else process.env.GCP_STORAGE_BUCKET = prevBucket;
    if (prevBase === undefined) delete process.env.GCP_STORAGE_PUBLIC_BASE_URL; else process.env.GCP_STORAGE_PUBLIC_BASE_URL = prevBase;
  }
});
