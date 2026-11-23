import { ensureCharacterCatalogCache, catalogCacheRoot } from "./character-catalog-test-cache.mjs";
await ensureCharacterCatalogCache();
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as remotion from "remotion";

const root = process.cwd();
const require = createRequire(import.meta.url);
let testFrame = 0;
const remotionMock = {
  ...remotion,
  useCurrentFrame: () => testFrame,
  useVideoConfig: () => ({ fps: 30, width: 1920, height: 1080, durationInFrames: 360 }),
  staticFile: (name) => `/${name}`,
  AbsoluteFill: (props) => React.createElement("div", props),
  Img: (props) => React.createElement("img", props),
};
const moduleCache = new Map();
function loadTsx(file) {
  if (moduleCache.has(file)) return moduleCache.get(file);
  const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = { exports: {} };
  moduleCache.set(file, loaded);
  vm.runInNewContext(compiled, {
    exports: loaded.exports,
    require: (name) =>
      name === "remotion"
        ? remotionMock
        : name.startsWith(".")
          ? loadTsx(path.resolve(path.dirname(file), `${name}.tsx`)).exports
          : require(name),
  });
  return loaded;
}
const promoModule = loadTsx(path.join(root, "remotion/AICharacterPromo.tsx"));
const renderAt = (frame) => {
  testFrame = frame;
  return renderToStaticMarkup(React.createElement(promoModule.exports.AICharacterPromo));
};
const traitOptions = (markup) => [
  ...markup.matchAll(
    /<div\b[^>]*data-trait-beat="([^"]+)"[^>]*data-trait-option="(-?\d+)"[^>]*data-selected="(true|false)"[^>]*>/g
  ),
];

test("AICharacterPromo strictly excludes all 4 forbidden old creator images", () => {
  const promoSource = fs.readFileSync(path.join(root, "remotion/AICharacterPromo.tsx"), "utf8");
  const renderScriptSource = fs.readFileSync(
    path.join(root, "scripts/render-ai-character-promo.mjs"),
    "utf8"
  );

  const forbiddenAssets = [
    "creator-office-v2.webp",
    "creator-bedroom.webp",
    "creator-selfie.webp",
    "creator-window.webp",
  ];

  for (const forbidden of forbiddenAssets) {
    assert.ok(
      !promoSource.includes(forbidden),
      `remotion/AICharacterPromo.tsx must NEVER reference ${forbidden}`
    );
    assert.ok(
      !renderScriptSource.includes(forbidden),
      `scripts/render-ai-character-promo.mjs must NEVER reference ${forbidden}`
    );
  }
});

test("AICharacterPromo stages editorial v8 portraits + pure-white 16:9 studio sheet and preserves catalog", () => {
  const expectedOutcomeSource = path.join(
    root,
    "design/explore-hook-motion/Media/v6/aichar/ChatGPT Image Nov 2, 2026, 11_48_01 PM.png"
  );
  const stagedOutcomeRemotion = path.join(
    root,
    "remotion/public/explore/covers/sources/aichar/aichar-final-outcome.png"
  );
  assert.ok(fs.existsSync(expectedOutcomeSource));
  assert.ok(fs.existsSync(stagedOutcomeRemotion));

  const studioRoot = path.join(catalogCacheRoot, "explore/influencer-studio");
  const studioBuffers = [];
  function collectStudioFiles(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        collectStudioFiles(full);
      } else if (entry.isFile()) {
        studioBuffers.push({ rel: path.relative(root, full), buf: fs.readFileSync(full) });
      }
    }
  }
  collectStudioFiles(studioRoot);

  const stagedDir = path.join(root, "remotion/public/explore/covers/sources/aichar");
  const stagedFiles = fs
    .readdirSync(stagedDir)
    .filter((f) => !f.startsWith("aichar-") && !f.startsWith("showcase-fan-"));
  assert.ok(stagedFiles.length >= 30);

  for (const stagedFile of stagedFiles) {
    const stagedBuf = fs.readFileSync(path.join(stagedDir, stagedFile));
    assert.ok(studioBuffers.find((s) => Buffer.compare(s.buf, stagedBuf) === 0));
  }

  const v8Dir = path.join(root, "remotion/public/explore/covers/sources/aichar-v8");
  for (const v8File of [
    "aichar-v8-portrait.jpg",
    "aichar-v8-cast-hazel.jpg",
    "aichar-v8-cast-flight.jpg",
    "aichar-v8-cast-buns.jpg",
    "aichar-v8-sheet-white-studio.jpg",
  ]) {
    const p = path.join(v8Dir, v8File);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 20_000, `Expected authentic UGC v8 asset ${v8File}`);
  }
  for (const rejected of [
    "aichar-v8-cast-founder.jpg",
    "aichar-v8-cast-cafe.jpg",
    "aichar-v8-cast-wellness.jpg",
    "aichar-v8-cast-sky.jpg",
  ]) {
    assert.ok(!fs.existsSync(path.join(v8Dir, rejected)), `Rejected portrait ${rejected} must stay removed`);
  }
});

test("AICharacterPromo implements the 12s (360-frame) 4-Act flagship promo with normal portraits as hero + optional white-studio sheet", () => {
  const promoSource = fs.readFileSync(path.join(root, "remotion/AICharacterPromo.tsx"), "utf8");
  assert.ok(promoSource.includes("export const AI_CHARACTER_PROMO_FRAMES = 360;"));

  // Frame 0: Iconic normal cast opening silhouette
  const f0 = renderAt(0);
  assert.ok(f0.includes('data-active-act="act-1-normal-characters"'));
  assert.ok(f0.includes('data-opening-cast="normal-characters"'));
  assert.ok(f0.includes("aichar-v8-portrait.jpg"));

  // Act 1B: Floating 3-Model selector (Gemini 3 Pro, Seedream 5.5, GPT Image 2.6) + prompt capsule
  const f50 = renderAt(50);
  assert.ok(f50.includes('data-prompt-stage="floating-prompt-and-models"'));
  assert.ok(f50.includes('data-selected-model="gemini_3_pro"'));
  assert.ok(f50.includes("Gemini 3 Pro"));
  assert.ok(f50.includes("Seedream 5.5"));
  assert.ok(f50.includes("GPT Image 2.6"));

  // Act 1D: 4-Card Diverse Normal Character Portrait Showcase
  const f126 = renderAt(126);
  assert.ok(f126.includes('data-cast-showcase="normal-portraits"'));
  for (const id of ["hero-apartment", "bedroom-hazel", "flight-hook", "bedroom-buns"]) {
    assert.ok(f126.includes(`data-cast-card="${id}"`));
  }

  // Act 2A & 2B: Optional 1-click Character Sheet -> Seamless 16:9 Pure-White Studio Sheet
  const f186 = renderAt(186);
  assert.ok(f186.includes('data-active-act="act-2-character-sheet"'));
  assert.ok(f186.includes('data-action="character-sheet-trigger"'));

  const f224 = renderAt(224);
  assert.ok(f224.includes('data-sheet-showcase="white-studio-sheet"'));
  assert.ok(f224.includes("aichar-v8-sheet-white-studio.jpg"));

  // Act 3: 1-Click Save to My Influencers -> Ready in Hook Video & Talking Head
  const f273 = renderAt(273);
  assert.ok(f273.includes('data-action="save-to-my-influencers" data-saved="true"'));
  assert.ok(f273.includes("SAVED TO MY INFLUENCERS"));

  const f294 = renderAt(294);
  assert.ok(f294.includes('data-workflow-ready="hook-video"'));
  assert.ok(f294.includes('data-workflow-ready="talking-head"'));
  assert.ok(f294.includes("HOOK VIDEO • READY") && f294.includes("TALKING HEAD • READY"));

  // Act 4: Flagship Editorial Hero Finale
  const f342 = renderAt(342);
  assert.ok(f342.includes('data-active-act="act-4-finale"'));
  assert.ok(f342.includes('data-finale-title="BUILD YOUR AI INFLUENCER"'));
  assert.ok(f342.includes("BUILD YOUR") && f342.includes("AI INFLUENCER"));
});

test("Retained visual contracts: no old step configurator, shared studio cursor with showRipple={false}", () => {
  const promoSource = fs.readFileSync(path.join(root, "remotion/AICharacterPromo.tsx"), "utf8");
  assert.ok(!promoSource.includes("LeftStepConfigurator"));
  for (const banned of ["rippleRadius", "rippleOpacity", "dashed"]) {
    assert.ok(!promoSource.includes(banned), `Must not draw ring effects (${banned})`);
  }
  assert.ok(promoSource.includes("CursorActor") && promoSource.includes("showRipple={false}"));
  assert.ok(promoSource.includes("StackedKineticTypography"));
});

test("The original isolated study still has two picks and its next-group preview", () => {
  const study = loadTsx(path.join(root, "remotion/AICharacterSelectionStudy.tsx")).exports
    .AICharacterSelectionStudy;
  testFrame = 70;
  const markup = renderToStaticMarkup(React.createElement(study));
  assert.ok(markup.includes('data-selection-flow="study"'));
  assert.equal(traitOptions(markup).filter((m) => m[3] === "true").length, 2);
  assert.equal(traitOptions(markup).filter((m) => m[1] === "heritage").length, 3);
});

test("AICharacterPromo rendered MP4, WebP, contact sheet, and 12 milestone stills exist", () => {
  const mp4Cover = path.join(root, "public/explore/covers/ai-character-promo-v1.mp4");
  const webpCover = path.join(root, "public/explore/covers/ai-character-promo-v1.webp");
  const liveMp4 = path.join(root, "public/explore/characters/ai-character-create-yours-v5.mp4");
  const liveWebp = path.join(root, "public/explore/characters/ai-character-create-yours-v5.webp");
  const contactSheet = path.join(root, "output/remotion-review/ai-character-promo-contact-sheet.png");

  for (const p of [mp4Cover, webpCover, liveMp4, liveWebp, contactSheet]) {
    assert.ok(fs.existsSync(p), `Expected rendered output ${p} to exist`);
    assert.ok(fs.statSync(p).size > 10_000, `Expected ${p} to be non-empty (>10KB)`);
  }

  const expectedStills = [
    "aichar-034-type-extreme-3d-pick.png",
    "aichar-050-type-docks-to-stack.png",
    "aichar-090-scene-studio-wall-male25.png",
    "aichar-138-heritage-middle-eastern-olive.png",
    "aichar-186-face-chiseled-round-eyes.png",
    "aichar-226-hair-curls-3d-pick.png",
    "aichar-242-hair-black-platinum.png",
    "aichar-286-outfit-crew-tee-black-half.png",
    "aichar-312-generate-traits-orbit.png",
    "aichar-330-generate-3d-click.png",
    "aichar-372-finale-reveal.png",
    "aichar-430-finale-hold.png",
  ];

  for (const still of expectedStills) {
    const stillPath = path.join(root, "output/remotion-review", still);
    assert.ok(fs.existsSync(stillPath), `Expected milestone still ${still} to exist`);
    assert.ok(fs.statSync(stillPath).size > 15_000, `Expected ${still} to be non-empty`);
  }
});
