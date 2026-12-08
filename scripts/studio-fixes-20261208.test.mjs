import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  mergeUnifiedRecreateReferences,
  mergeUnifiedTalkingHeadReferences,
} from "../lib/explore/unified-references-db.ts";
import {
  buildFreeReferencePreviewPayload,
  prioritizeNewReferences,
} from "../lib/explore/video-reference-feed.ts";

test("mergeUnifiedTalkingHeadReferences tracks latest batch per sub-workflow (cutout vs talking_head) so both stay New", () => {
  const baseRow = {
    status: "published",
    format: "talking_head",
    product_fit: "mobile_app",
    sub_library: "lifestyle",
    source_url: null,
    source_platform: "manual",
    view_count: null,
    duration_seconds: 15,
    aspect_ratio: "9:16",
    poster_url: "https://storage.googleapis.com/test/poster.jpg",
    video_url: "https://storage.googleapis.com/test/video.mp4",
    preview_video_url: null,
    audio_url: null,
    audio_title: null,
    audio_duration_seconds: null,
    scene_prompt: null,
    script_json: null,
    cut_markers_json: null,
    source_sha256: null,
    verified: true,
    slides_json: null,
    notes: null,
  };

  const merged = mergeUnifiedTalkingHeadReferences([], [
    { ...baseRow, id: "cutout-old", title: "Cutout Old", workflow_recipe: "cutout_avatar", upload_batch_sequence: 10 },
    { ...baseRow, id: "cutout-new-1", title: "Cutout New 1", workflow_recipe: "cutout_avatar", upload_batch_sequence: 35 },
    { ...baseRow, id: "cutout-new-2", title: "Cutout New 2", workflow_recipe: "cutout_avatar", upload_batch_sequence: 35 },
    { ...baseRow, id: "th-new", title: "TH New", workflow_recipe: "talking_head_full", upload_batch_sequence: 36 },
  ]);

  const byId = new Map(merged.map((item) => [item.id, item]));
  assert.equal(byId.get("cutout-old")?.isNew, undefined);
  assert.equal(byId.get("cutout-new-1")?.isNew, true, "newest cutout batch keeps isNew even when talking_head has a higher batch");
  assert.equal(byId.get("cutout-new-2")?.isNew, true);
  assert.equal(byId.get("th-new")?.isNew, true);
});

test("mergeUnifiedRecreateReferences tracks latest batch per format and prioritizeNewReferences pins isNew items to top even when view_count is null", () => {
  const baseRow = {
    status: "published",
    format: "hook",
    workflow_recipe: "hook_action",
    product_fit: "mobile_app",
    sub_library: "wellness",
    source_url: null,
    source_platform: "manual",
    view_count: null,
    duration_seconds: 8,
    aspect_ratio: "9:16",
    poster_url: "https://storage.googleapis.com/test/poster.jpg",
    video_url: "https://storage.googleapis.com/test/video.mp4",
    preview_video_url: null,
    audio_url: null,
    audio_title: null,
    audio_duration_seconds: null,
    scene_prompt: null,
    script_json: null,
    cut_markers_json: null,
    source_sha256: null,
    verified: true,
    slides_json: null,
    notes: null,
  };

  const merged = mergeUnifiedRecreateReferences(
    Array.from({ length: 10 }, (_, idx) => ({
      id: `older-viral-${idx}`,
      format: "hook",
      title: `Older Viral ${idx}`,
      category: "wellness",
      categoryLabel: "Wellness",
      posterUrl: "/poster.jpg",
      videoUrl: "/video.mp4",
      sourceUrl: `https://www.tiktok.com/@creator/video/${200000 + idx}`,
      viewCount: (idx + 1) * 100_000,
      slides: [],
    })),
    [
      { ...baseRow, id: "notbeen4-new-1", title: "New Hook 1", upload_batch_sequence: 35 },
      { ...baseRow, id: "notbeen4-new-2", title: "New Hook 2", upload_batch_sequence: 35 },
    ],
  );

  const payload = buildFreeReferencePreviewPayload(merged, { format: "hook", unlimited: false });
  assert.deepEqual(
    payload.items.slice(0, 2).map((item) => item.id),
    ["notbeen4-new-1", "notbeen4-new-2"],
    "new null-view items must appear first instead of being buried below high-view older items",
  );

  const reordered = prioritizeNewReferences([
    { id: "old", isNew: undefined },
    { id: "fresh", isNew: true },
  ]);
  assert.deepEqual(reordered.map((x) => x.id), ["fresh", "old"]);
});

test("presenter strip uses Vidmake creators folder button instead of 5 inline stock PNGs", () => {
  const source = readFileSync("components/explore/workflow-creation-form.tsx", "utf8");
  assert.match(source, /data-vidmake-creators-folder/);
  assert.match(source, /\/brand\/vidmake-mark\.png/);
  assert.match(source, /openStripSection\("catalog"\)/);
  assert.doesNotMatch(source, /const quickCreators = CREATOR_REFERENCES\.slice/);
});

test("auth hardening and header Saved drafts non-clipping contracts are in place", () => {
  const profileGate = readFileSync("lib/business-profiles/profile-gate-query.ts", "utf8");
  const billingSub = readFileSync("components/billing/use-billing-subscription.ts", "utf8");
  const authContext = readFileSync("contexts/auth-context.tsx", "utf8");
  const firebaseAuth = readFileSync("lib/firebase/auth.ts", "utf8");
  const exploreWs = readFileSync("components/explore/explore-workspace.tsx", "utf8");
  const shellCss = readFileSync("components/explore/explore-studio-shell.module.css", "utf8");
  const shellTsx = readFileSync("components/explore/explore-studio-shell.tsx", "utf8");

  assert.match(profileGate, /if \(response\.status === 401\)/);
  assert.match(billingSub, /if \(response\.status === 401\)/);
  assert.match(authContext, /if \(!hasActiveFirebaseSession\(\)\)/);
  assert.match(firebaseAuth, /max-age=0; SameSite=Lax\$\{secure\}/);
  assert.match(exploreWs, /authLoading \|\| user \? null/);
  assert.match(shellCss, /minmax\(180px, 1fr\) auto minmax\(max-content, 1fr\)/);
  assert.match(shellTsx, /styles\.topBarActions/);
  assert.match(shellTsx, /data-desktop-docked/);
  assert.match(shellTsx, /data-studio-docked-preview/);
  assert.match(shellTsx, /data-studio-expand-preview/);
  assert.match(shellCss, /\.shell\[data-desktop-docked="true"\] \.body/);
});
