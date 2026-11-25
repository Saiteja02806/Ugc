import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as formatEdit from "../worker/src/lib/explore-format-edit.ts";
import { createSequencePreviewTimeline, sequencePreviewActiveImageOverlays, sequencePreviewPosition } from "../lib/explore/sequence-preview.ts";
import { createWorkflowSession, parseWorkflowSession } from "../lib/explore/workflow-session.ts";
import { fingerprintExploreFinish } from "../lib/explore/workflow-finishing-service.ts";
import { parseExploreFinishDraft } from "../worker/src/lib/explore-finishing-contract.ts";
import { runFinishExploreVideoJob } from "../worker/dist/jobs/finish-explore-video.js";

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === "object" ? [tree, ...nodes(tree.props?.children)] : [];
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: "fragment" };
const styles = { default: new Proxy({}, { get: (_, name) => name }) };

function loadOverlayEditor() {
  let cursor = 0;
  const slots = [];
  const react = {
    useRef(value) { return slots[cursor++] ??= { current: value }; },
    useState(value) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof value === "function" ? value() : value;
      return [slots[i], next => { slots[i] = typeof next === "function" ? next(slots[i]) : next; }];
    },
  };
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL("../components/explore/format-text-overlays-editor.tsx", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require(name) {
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return jsx;
      if (name.endsWith(".css")) return styles;
      if (name === "react-dom") return { createPortal: children => children };
      if (name === "@/worker/src/lib/explore-format-edit") return formatEdit;
      if (name === "@/components/ui/button") return { Button: "button" };
      throw new Error(`Unexpected import ${name}`);
    },
  });
  return { exports, render(fn) { cursor = 0; return fn(); } };
}

test("Add text drops a 3-second overlay at the current playhead on a 20s video instead of clamping to the end", () => {
  const h = loadOverlayEditor();
  let overlays = [{ value: "Intro", width: .8, y: .18, fontSize: 48, color: "#ffffff", startMs: 0, endMs: 20_000 }];
  const seeks = [];
  const tree = h.render(() => h.exports.FormatTextOverlaysEditor({
    overlays,
    durationMs: 20_000,
    timeMs: 7400,
    onChange: next => { overlays = next; },
    onSeek: ms => seeks.push(ms),
  }));
  const addButton = nodes(tree).find(n => n.type === "button" && n.props.children === "Add text");
  assert.ok(addButton);
  addButton.props.onClick();
  assert.equal(overlays.length, 2);
  assert.equal(overlays[1].startMs, 7400);
  assert.equal(overlays[1].endMs, 10_400);
  assert.equal(seeks.at(-1), 7400);
});

test("OverlayTimingBar drags pill body preserving 3s duration, trims edges, and applies quick Start here / End here / length chips", () => {
  const h = loadOverlayEditor();
  const changes = [];
  const seeks = [];
  let startMs = 4000, endMs = 7000;
  const render = (timeMs = 11_200) => h.render(() => h.exports.OverlayTimingBar({
    durationMs: 20_000,
    startMs,
    endMs,
    timeMs,
    items: [{ id: 0, label: "Card", startMs, endMs }],
    selectedIndex: 0,
    onChange: (s, e) => { startMs = s; endMs = e; changes.push([s, e]); },
    onSeek: ms => seeks.push(ms),
  }));

  let tree = render();
  const track = nodes(tree).find(n => n.props?.["aria-label"] === "Overlay timing timeline");
  track.props.ref.current = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) };
  const makeEvent = (x, handle) => ({
    clientX: x, button: 0, pointerId: 1, preventDefault() {},
    target: { closest: selector => selector.includes("handle") && handle ? { dataset: { timingHandle: handle } } : null },
    currentTarget: { setPointerCapture() {} },
  });

  // Drag body from 5.0s (x=250) to 9.0s (x=450) -> +4.0s shift keeping exact 3.0s length!
  track.props.onPointerDown(makeEvent(250, "move"));
  track.props.onPointerMove(makeEvent(450, "move"));
  track.props.onPointerUp();
  assert.deepEqual(changes.at(-1), [8000, 11_000]);

  // Drag right handle to 13.0s (x=650) -> extends end cleanly!
  tree = render();
  const track2 = nodes(tree).find(n => n.props?.["aria-label"] === "Overlay timing timeline");
  track2.props.ref.current = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) };
  track2.props.onPointerDown(makeEvent(550, "end"));
  track2.props.onPointerMove(makeEvent(650, "end"));
  track2.props.onPointerUp();
  assert.deepEqual(changes.at(-1), [8000, 13_000]);

  // Quick 3s length chip sets 8000 -> 11000 without mental math.
  tree = render(11_200);
  nodes(tree).find(n => n.type === "button" && [n.props.children].flat().join("") === "3s").props.onClick();
  assert.deepEqual(changes.at(-1), [8000, 11_000]);

  // Quick Start here button snaps start to playhead (11.2s) keeping 3s span.
  tree = render(11_200);
  nodes(tree).find(n => n.type === "button" && n.props.children === "Start here").props.onClick();
  assert.deepEqual(changes.at(-1), [11_200, 14_200]);

  // Empty numeric typing does not reset to 0s.
  const countBefore = changes.length;
  tree = render(11_200);
  nodes(tree).find(n => n.props?.["aria-label"] === "Text start time").props.onChange({ target: { value: "" } });
  assert.equal(changes.length, countBefore);
});

test("WorkflowSession persists timelineBlocks and imageOverlays while keeping legacy sessions untouched", () => {
  const base = createWorkflowSession("owner-1");
  const parsedLegacy = parseWorkflowSession(base, "owner-1");
  assert.equal(Object.hasOwn(parsedLegacy, "timelineBlocks"), false);
  assert.equal(Object.hasOwn(parsedLegacy, "imageOverlays"), false);

  const enriched = parseWorkflowSession({
    ...base,
    demoAssetId: uuid(2),
    timelineBlocks: [
      { kind: "opening" },
      { kind: "image", assetId: uuid(3), durationMs: 3000, motion: "zoom_in" },
      { kind: "demo" },
      { kind: "video", assetId: uuid(4), muteOriginalAudio: true },
    ],
    imageOverlays: [
      { assetId: uuid(5), startMs: 1200, endMs: 4200, placement: "top_center", widthFraction: 0.72, x: 0.45, y: 0.28 },
    ],
  }, "owner-1");
  assert.equal(enriched.timelineBlocks?.length, 4);
  assert.equal(enriched.imageOverlays?.length, 1);
  assert.equal(enriched.imageOverlays?.[0].x, 0.45);
});

test("Sequence preview supports mixed multi-block timelines (video + image + extra video) and active image overlays", () => {
  const timeline = createSequencePreviewTimeline([
    { id: "open", label: "Talking head", url: "https://media.test/open.mp4", durationSeconds: 5, width: 1080, height: 1920 },
    { id: "img-1", label: "Screenshot", url: "https://media.test/shot.png", mediaKind: "image", imageMotion: "zoom_in", durationSeconds: 3, width: 1920, height: 1080 },
    { id: "demo", label: "Demo", url: "https://media.test/demo.mp4", durationSeconds: 4, width: 1080, height: 1920 },
  ]);
  assert.equal(timeline.durationMs, 12_000);
  assert.equal(sequencePreviewPosition(timeline, 6200).entry.id, "img-1");
  assert.equal(sequencePreviewPosition(timeline, 8500).entry.id, "demo");

  const overlays = [
    { id: "ov1", url: "https://media.test/card.png", label: "Card", startMs: 1000, endMs: 4000, placement: "top_center", widthFraction: 0.72 },
  ];
  assert.equal(sequencePreviewActiveImageOverlays(overlays, 999).length, 0);
  assert.equal(sequencePreviewActiveImageOverlays(overlays, 2500).length, 1);
  assert.equal(sequencePreviewActiveImageOverlays(overlays, 4000).length, 0);
});

test("fingerprintExploreFinish keeps legacy hash distinct from visual block/overlay compositions", () => {
  const legacy = parseExploreFinishDraft({
    version: 1, kind: "hook", sourceAssetId: uuid(1), demoAssetId: uuid(2),
    demoAudioAssetId: null, demoAudioPlayback: "once", backgroundAssetId: null, backgroundPlayback: "once", subtitles: null,
  });
  const withOverlay = parseExploreFinishDraft({
    ...legacy,
    imageOverlays: [{ assetId: uuid(5), startMs: 500, endMs: 3500, placement: "top_center", widthFraction: 0.72 }],
  });
  assert.notEqual(fingerprintExploreFinish(legacy), fingerprintExploreFinish(withOverlay));
});

test("runFinishExploreVideoJob verifies owned video/image blocks and overlays before downloading and forwards local paths", async () => {
  const checkedAssets = [];
  let receivedFinishOptions = null;
  const draft = parseExploreFinishDraft({
    version: 1, kind: "hook", sourceAssetId: uuid(1), demoAssetId: uuid(2),
    demoAudioAssetId: null, demoAudioPlayback: "once", backgroundAssetId: null, backgroundPlayback: "once", subtitles: null,
    blocks: [
      { kind: "opening" },
      { kind: "image", assetId: uuid(3), durationMs: 3000, motion: "zoom_in" },
      { kind: "demo" },
      { kind: "video", assetId: uuid(4), muteOriginalAudio: true },
    ],
    imageOverlays: [
      { assetId: uuid(5), startMs: 1000, endMs: 3500, placement: "fullscreen_cutaway", widthFraction: 1 },
    ],
  });
  const receipt = {
    user_id: "owner-a", request_key: uuid(10), job_id: uuid(11), output_asset_id: uuid(12),
    fingerprint: "c".repeat(64), status: "queued", draft,
  };
  const job = {
    id: receipt.job_id, job_type: "render_demo_video", project_id: "explore", user_id: receipt.user_id,
    claim_token: uuid(20), idempotency_key: `explore-finish:${receipt.request_key}`,
    input_json: { version: 1, userId: receipt.user_id, requestKey: receipt.request_key, fingerprint: receipt.fingerprint, outputAssetId: receipt.output_asset_id },
  };
  const deps = {
    store: {
      read: async () => receipt,
      asset: async (owner, assetId, collection) => {
        checkedAssets.push({ owner, assetId, collection });
        return { id: assetId, user_id: owner, collection, storage_key: `${collection}/${assetId}`, ratio: "9:16" };
      },
      claimSpeech: async () => { throw new Error("unexpected"); },
      saveSpeech: async () => { throw new Error("unexpected"); },
      finalize: async () => receipt.output_asset_id,
    },
    storage: {
      existing: async () => null,
      download: async () => {},
      upload: async () => ({ storageKey: "out.mp4", url: "https://storage.example/out.mp4", fileSizeBytes: 1234 }),
    },
    finish: async options => {
      receivedFinishOptions = options;
      return { outputPath: "out.mp4", durationMs: 8000, width: 360, height: 640, sourceHashes: [], segments: [], demoAudioTiming: null, backgroundMusicTiming: null, subtitleStyle: null, subtitlePlacement: null, subtitleWordCount: 0 };
    },
  };
  await runFinishExploreVideoJob(job, { checkpoint: async () => {} }, deps);
  assert.deepEqual(
    checkedAssets.map(a => `${a.collection}:${a.assetId}`),
    [`video:${uuid(1)}`, `video:${uuid(2)}`, `image:${uuid(3)}`, `video:${uuid(4)}`, `image:${uuid(5)}`],
  );
  assert.equal(receivedFinishOptions.timelineBlocks.length, 4);
  assert.equal(receivedFinishOptions.timelineBlocks[1].kind, "image");
  assert.equal(receivedFinishOptions.timelineBlocks[1].motion, "zoom_in");
  assert.equal(receivedFinishOptions.timelineBlocks[3].muteOriginalAudio, true);
  assert.equal(receivedFinishOptions.imageOverlays.length, 1);
  assert.equal(receivedFinishOptions.imageOverlays[0].placement, "fullscreen_cutaway");
});
