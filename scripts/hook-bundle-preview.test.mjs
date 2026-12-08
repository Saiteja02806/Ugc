import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as catalog from "../lib/resources/hook-video-bundle-catalog.ts";

// Execute the component directly; no application build or browser bundle.
const source = readFileSync(new URL("../components/marketing/hook-video-bundle.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;

const available = { count: 2, limit: 100, exhausted: false, started: false, videoCount: 200 };

function harness(status = available) {
  const states = [status, null, false, false, "all", "all", false, false, null, false];
  let stateIndex;
  let refIndex;
  let loads = 0;
  let fetches = 0;
  const refs = [
    { current: { value: "" } }, // input
    { current: null }, // frame
    { current: { load() { loads++; }, play() { return Promise.resolve(); } } }, // modalVideo
    { current: null }, // filterBarRef
    { current: false }, // busy
    { current: null }, // requestId
  ];
  const exports = {};
  const element = (type, props) => ({ type, props });
  const iconProxy = new Proxy({}, { get: (_, prop) => `${String(prop)}-icon` });
  vm.runInNewContext(compiled, {
    exports,
    AbortSignal,
    crypto: { randomUUID: () => "preview-test-request" },
    fetch() {
      fetches++;
      throw new Error("Preview must not call the download API");
    },
    require(name) {
      if (name === "react/jsx-runtime") return { jsx: element, jsxs: element, Fragment: "fragment" };
      if (name === "react") {
        return {
          useState(initial) {
            const index = stateIndex++;
            if (!(index in states)) states[index] = initial;
            return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
          },
          useRef() { return refs[refIndex++]; },
          useEffect() {},
          useCallback: (callback) => callback,
          useMemo: (factory) => factory(),
        };
      }
      if (name === "next/link") return { __esModule: true, default: "link" };
      if (name === "lucide-react") return iconProxy;
      if (name.endsWith("/button")) return { Button: "button" };
      if (name.endsWith("/batch-notification-form")) return { BatchNotificationForm: "notification-form" };
      if (name.endsWith("/hook-bundle-copy")) return { BATCH_COMPLETE: "Batch 2 complete", BATCH_ONE_COMPLETE: "Batch 2 complete" };
      if (name.endsWith("/hook-video-bundle-catalog")) return catalog;
      throw new Error(`Unexpected dependency ${name}`);
    },
  });
  return {
    states,
    refs,
    get loads() { return loads; },
    get fetches() { return fetches; },
    render(compact = false) {
      stateIndex = 0;
      refIndex = 0;
      return exports.HookVideoBundle({ compact });
    },
  };
}

function all(node, type) {
  if (Array.isArray(node)) return node.flatMap((child) => all(child, type));
  if (!node || typeof node !== "object") return [];
  return [...(node.type === type ? [node] : []), ...all(node.props?.children, type)];
}

function download(tree) {
  return all(tree, "button").find((node) => node.props.type === "submit");
}

test("standalone page renders creator-grouped gallery cards with individual clip links while compact stays lightweight", () => {
  const h = harness();
  const standalone = h.render();
  const compact = h.render(true);

  // No eager <video> tags on initial render — posters keep gallery fast until a clip is clicked
  assert.equal(all(standalone, "video").length, 0);
  assert.equal(all(compact, "video").length, 0);

  // All 200 clip cards render with individual clip download links
  const clipDownloadLinks = all(standalone, "a").filter((node) =>
    typeof node.props.href === "string" && node.props.href.startsWith("/api/resources/hook-video-bundle/clip?id="),
  );
  assert.equal(clipDownloadLinks.length, 200);

  // Compact card keeps full-width rounded-full download CTA and links to /hook-video-bundle
  assert.match(download(compact).props.className, /min-h-\[52px\].*rounded-full/);
  assert.equal(all(compact, "link").some((node) => node.props.href === "/hook-video-bundle"), true);

  // Native POST full-ZIP form preserved and button copy omits "batch"
  assert.equal(all(standalone, "form")[0].props.action, "/api/resources/hook-video-bundle");
  assert.equal(all(standalone, "form")[0].props.method, "post");
  assert.equal(all(standalone, "form")[0].props.target, "hook-bundle-download");
  assert.doesNotMatch(JSON.stringify(download(standalone).props.children), /batch/i);
  assert.doesNotMatch(JSON.stringify(download(compact).props.children), /batch/i);
  assert.match(JSON.stringify(standalone), /100 new hooks added every week/);

  // Top 2-pill bar keeps Hook Bundle unlocked and Slideshow Bundle locked; no Hook lines link
  const tabs = all(standalone, "button").filter((node) => node.props.role === "tab");
  assert.equal(tabs.length, 2);
  assert.equal(tabs[0].props["aria-selected"], "true");
  assert.equal(Boolean(tabs[0].props.disabled), false);
  assert.equal(tabs[1].props["aria-selected"], "false");
  assert.equal(tabs[1].props.disabled, true);
  assert.match(JSON.stringify(tabs[1]), /Slideshow Bundle/);
  assert.match(JSON.stringify(tabs[1]), /Lock-icon/);
  assert.equal(all(standalone, "link").some((node) => node.props.href === "/free-hook-lines"), false);
});

test("filtering by influencer scopes the grid strictly to that influencer's clips", () => {
  const h = harness();
  h.states[4] = "chloe"; // selectedCreatorId = chloe (27 clips)
  const tree = h.render();
  const clipDownloadLinks = all(tree, "a").filter((node) =>
    typeof node.props.href === "string" && node.props.href.startsWith("/api/resources/hook-video-bundle/clip?id="),
  );
  assert.equal(clipDownloadLinks.length, 27);
  assert.equal(h.fetches, 0);

  const otherHarness = harness();
  otherHarness.states[4] = "other"; // selectedCreatorId = other (68 standalone clips)
  const otherTree = otherHarness.render();
  const otherLinks = all(otherTree, "a").filter((node) =>
    typeof node.props.href === "string" && node.props.href.startsWith("/api/resources/hook-video-bundle/clip?id="),
  );
  assert.equal(otherLinks.length, 68);
});

test("opening a clip modal plays its v2 GCS video and preview failure/retry never locks or consumes a ZIP slot", () => {
  const h = harness();
  h.states[8] = catalog.HOOK_BUNDLE_CLIPS[0].id; // activeClipId
  const openTree = h.render();
  const videos = all(openTree, "video");
  assert.equal(videos.length, 1);
  assert.match(videos[0].props.src, /^https:\/\/storage\.googleapis\.com\/ugcsaas-media\/resources\/hook-video-bundle\/v2\/clips\/.+\.mp4$/);
  assert.equal(videos[0].props.playsInline, true);
  assert.equal(videos[0].props.autoPlay, true);
  assert.equal(videos[0].props.loop, true);
  assert.equal(videos[0].props.muted, true);

  videos[0].props.onError();
  const failed = h.render();
  assert.equal(download(failed).props.disabled, false);
  assert.equal(all(failed, "p").some((node) => node.props.role === "alert"), true);

  const retry = all(failed, "button").find((node) => node.props.children === "Retry preview");
  retry.props.onClick();
  assert.equal(h.loads, 1);
  assert.equal(h.states[9], false);
  assert.equal(h.states[0], available);
  assert.equal(h.fetches, 0);
  assert.equal(download(h.render()).props.disabled, false);
});

test("preview modal preserves loading, exhausted and already-started full-ZIP download gates", () => {
  for (const [status, started] of [
    [null, false],
    [{ ...available, count: 100, exhausted: true }, false],
    [available, true],
  ]) {
    const h = harness(status);
    h.states[3] = started;
    h.states[8] = catalog.HOOK_BUNDLE_CLIPS[0].id;
    all(h.render(), "video")[0].props.onError();
    assert.equal(download(h.render()).props.disabled, true);
    assert.equal(h.states[3], started);
    assert.equal(h.fetches, 0);
  }
});
