import assert from "node:assert/strict";
import test, { mock } from "node:test";

process.env.GCP_STORAGE_BUCKET ||= "vidmake-public-test";
process.env.GCP_STORAGE_PUBLIC_BASE_URL ||= "https://storage.googleapis.com/vidmake-public-test";

const MOCK_DB_ROWS = new Map([
  [
    "hook-phia-emotion-appdemo",
    {
      id: "hook-phia-emotion-appdemo",
      format: "hook",
      workflow_recipe: "hook_action",
      status: "published",
      product_fit: "mobile_app",
      sub_library: "shopping",
      title: "Phia Emotion App Demo",
      video_url: "https://storage.googleapis.com/vidmake-public/explore/library/v1/hook-phia/video.mp4",
      preview_video_url: "https://storage.googleapis.com/vidmake-public/explore/library/v1/hook-phia/video.mp4",
      hook_preview_video_url: null,
      poster_url: "https://storage.googleapis.com/vidmake-public/explore/library/v1/hook-phia/poster.jpg",
      source_sha256: "a".repeat(64),
      source_url: "https://www.instagram.com/reel/example/",
      source_platform: "instagram",
      view_count: 250000,
      duration_seconds: 12.5,
      aspect_ratio: "9:16",
      cut_markers_json: null,
      script_json: { hook: "POV: you finally stopped overpaying online" },
      scene_prompt: "Close handheld reaction cutting cleanly to mobile shopping demo",
      slides_json: null,
      verified: true,
      upload_batch_sequence: 1,
    },
  ],
  [
    "hook-unpublished-draft",
    {
      id: "hook-unpublished-draft",
      format: "hook",
      workflow_recipe: "hook_action",
      status: "pending_review",
      product_fit: "universal",
      sub_library: null,
      title: "Unpublished Draft",
      video_url: "https://storage.googleapis.com/vidmake-public/explore/library/v1/draft/video.mp4",
      preview_video_url: null,
      hook_preview_video_url: null,
      poster_url: "https://storage.googleapis.com/vidmake-public/explore/library/v1/draft/poster.jpg",
      source_sha256: "b".repeat(64),
      source_url: null,
      source_platform: null,
      view_count: null,
      duration_seconds: 8,
      aspect_ratio: "9:16",
      cut_markers_json: null,
      script_json: { hook: "Draft hook" },
      scene_prompt: null,
      slides_json: null,
      verified: false,
      upload_batch_sequence: 1,
    },
  ],
]);

await mock.module("../lib/explore/unified-references-db.ts", {
  namedExports: {
    getUnifiedExploreReferenceById: async (id) => MOCK_DB_ROWS.get(id) ?? null,
    listUnifiedExploreReferenceRows: async () => [...MOCK_DB_ROWS.values()],
    clearUnifiedExploreReferencesCache: () => {},
  },
});

const { getReferenceText, getUnifiedReferenceText } = await import(
  "../lib/explore/reference-text-store.ts"
);
const { resolveStartingFrameSource } = await import(
  "../lib/explore/hook-source-frame.ts"
);

test("Track 1: getUnifiedReferenceText falls back cleanly to published DB Hook rows while sync getReferenceText stays unchanged", async () => {
  // Sync lookup still throws for DB-only IDs (backward-compatible)
  assert.throws(
    () => getReferenceText("hook-phia-emotion-appdemo", null, "hook"),
    /Choose an available catalogue reference/,
  );

  // Unified async lookup resolves published DB Hook row
  const refText = await getUnifiedReferenceText("hook-phia-emotion-appdemo", null, "hook");
  assert.ok(refText);
  assert.equal(refText.referenceId, "hook-phia-emotion-appdemo");
  assert.equal(refText.format, "hook");
  assert.equal(refText.status, "ready");
  assert.equal(refText.sourceSha256, "a".repeat(64));
  assert.equal(refText.blocks[0].text, "POV: you finally stopped overpaying online");

  // Format mismatch and unpublished rows fail closed
  await assert.rejects(
    () => getUnifiedReferenceText("hook-phia-emotion-appdemo", null, "wall_text"),
    /Choose a reference from this workflow/,
  );
  await assert.rejects(
    () => getUnifiedReferenceText("hook-unpublished-draft", null, "hook"),
    /Choose an available catalogue reference/,
  );
});

test("Track 1: resolveStartingFrameSource resolves published DB Hook rows with verified source_sha256 and directVideoUrl", async () => {
  const source = await resolveStartingFrameSource("hook-phia-emotion-appdemo");
  assert.equal(source.id, "hook-phia-emotion-appdemo");
  assert.equal(source.workflow, "hook");
  assert.equal(source.unifiedDb, true);
  assert.equal(source.videoSha256, "a".repeat(64));
  assert.equal(
    source.directVideoUrl,
    "https://storage.googleapis.com/vidmake-public/explore/library/v1/hook-phia/video.mp4",
  );

  await assert.rejects(
    () => resolveStartingFrameSource("hook-unpublished-draft"),
    /no longer available|available Hook or Talking Head reference/i,
  );
});
