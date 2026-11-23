import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const catalog = JSON.parse(
  readFileSync(new URL("../lib/explore/imported-catalog.json", import.meta.url), "utf8"),
);
const preparer = readFileSync(
  new URL("./prepare-explore-catalog.mjs", import.meta.url),
  "utf8",
);
const importer = readFileSync(
  new URL("./import-explore-recreate-assets.mjs", import.meta.url),
  "utf8",
);
const recreateCatalog = readFileSync(
  new URL("../lib/explore/recreate-catalog.ts", import.meta.url),
  "utf8",
);

test("slideshow references display topics while preserving identity, media and video titles", () => {
  const exports = {};
  const dependencies = {
    "server-only": {},
    "./hook-reference-views": { getHookReferenceViews: () => undefined },
    "./slideshow-reference-views": { getSlideshowReferenceViews: () => undefined },
    "./imported-catalog.json": { default: catalog },
    "./slideshow-reference-sources.json": { default: JSON.parse(readFileSync(new URL("../lib/explore/slideshow-reference-sources.json", import.meta.url), "utf8")) },
    "./slideshow-reference-additions.json": { default: { mediaStatus: "staged", items: [] } },
    "./slideshow-reference-oct23.json": { default: { mediaStatus: "staged", items: [] } },
    "./reference-upload-batches.json": { default: { batches: [] } },
    "./reference-upload-batches.ts": { applyReferenceUploadBatches: items => items },
    "./hook-video-library": { getExploreHookVideos: () => [] },
    "./wall-text-video-library": { getExploreWallTextVideos: () => [] },
    "./wall-text-auto-scene": { getWallTextAutoMetadata: () => undefined },
    "./reference-video-prompts": { getReferenceVideoPrompt: () => undefined },
    "@/lib/storage/storage": { buildPublicStorageUrl: file => `https://media.test/${file}` },
    "@/worker/src/lib/explore-hook-reference-release": { getHookReferenceReleaseItems: () => [], isHookReferenceReleaseActive: () => false },
  };
  const code = ts.transpileModule(recreateCatalog, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, process: { env: { NODE_ENV: "development" } }, require: name => {
    assert.ok(name in dependencies, `Unexpected dependency ${name}`);
    return dependencies[name];
  } });
  for (const refs of [exports.getRecreateReferences(), exports.getLocalRecreateReferences()]) {
    for (const item of catalog.items.filter(item => item.format !== "hook")) {
      const reference = refs.find(reference => reference.id === item.id);
      assert.ok(reference);
      assert.equal(reference.title, item.format === "slideshow" ? item.categoryLabel : item.title);
      assert.deepEqual(Array.from(reference.slides, slide => slide.id), item.slides.map(slide => slide.id));
      assert.deepEqual(Array.from(reference.slides, slide => slide.url), item.slides.map(slide => `https://media.test/explore/recreate/v1/${slide.file}`));
    }
    for (const topic of ["Fitness", "Goal Tracker", "Interview App"]) assert.ok(refs.some(reference => reference.title === topic));
  }
});

test("Hook labels omit catalogue numbers without changing active, archived or staged identities", () => {
  const active = { id: "hook-stable-a", videoUrl: "https://media.test/a.mp4", posterUrl: "https://media.test/a.webp", sourceUrl: "https://www.instagram.com/reel/known/", sourcePlatform: "instagram", durationSeconds: 3 };
  const archived = { ...active, id: "hook-stable-b", videoUrl: "https://media.test/b.mp4" };
  const exports = {};
  const dependencies = {
    "server-only": {},
    "./hook-reference-views": { getHookReferenceViews: () => undefined },
    "./slideshow-reference-views": { getSlideshowReferenceViews: () => undefined },
    "./imported-catalog.json": { default: catalog },
    "./hook-video-library": { getExploreHookVideos: all => all ? [active, archived] : [active] },
    "./slideshow-reference-sources.json": { default: { items: [] } },
    "./slideshow-reference-additions.json": { default: { mediaStatus: "staged", items: [] } },
    "./slideshow-reference-oct23.json": { default: { mediaStatus: "staged", items: [] } },
    "./reference-upload-batches.json": { default: { batches: [] } },
    "./reference-upload-batches.ts": { applyReferenceUploadBatches: items => items },
    "./wall-text-video-library": { getExploreWallTextVideos: () => [] },
    "./wall-text-auto-scene": { getWallTextAutoMetadata: () => undefined },
    "./reference-video-prompts": { getReferenceVideoPrompt: id => id === active.id ? "Reviewed reference prompt" : undefined },
    "@/lib/storage/storage": { buildPublicStorageUrl: file => `https://media.test/${file}` },
    "@/worker/src/lib/explore-hook-reference-release": { getHookReferenceReleaseItems: () => [active], isHookReferenceReleaseActive: () => false },
  };
  const code = ts.transpileModule(recreateCatalog, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, process: { env: { NODE_ENV: "development" } }, require: name => {
    assert.ok(name in dependencies, `Unexpected dependency ${name}`);
    return dependencies[name];
  } });
  for (const refs of [exports.getRecreateReferences(), exports.getLocalRecreateReferences(), exports.getArchivedHookReferences()]) {
    for (const reference of refs.filter(item => item.format === "hook")) assert.equal(reference.title, "Hook");
  }
  const restored = exports.getRecreateReference(active.id);
  for (const [key, value] of Object.entries(active)) assert.equal(restored[key], value);
  assert.equal(restored.generationPrompt, "Reviewed reference prompt");
  assert.equal(exports.getRecreateReference(archived.id).archived, true);
  for (const item of catalog.items.filter(item => item.format === "hook")) {
    const staged = exports.getLocalRecreateReferences().find(reference => reference.id === item.id);
    assert.ok(staged);
    assert.equal(staged.videoUrl, `/api/explore/local-media/${item.videoFile}`);
  }
});

test("the imported Explore catalogue preserves the supplied content structure", () => {
  const slideshows = catalog.items.filter((item) => item.format === "slideshow");
  const wallTextVideos = catalog.items.filter((item) => item.format === "wall_text");

  assert.equal(catalog.version, 1);
  assert.equal(catalog.mediaStatus, "published");
  assert.equal(slideshows.length, 59);
  assert.equal(wallTextVideos.length, 28);
  assert.equal(slideshows.reduce((total, item) => total + item.slides.length, 0), 332);
  assert.deepEqual(
    Object.fromEntries(
      [...new Set(slideshows.map((item) => item.category))]
        .sort()
        .map((category) => [
          category,
          slideshows.filter((item) => item.category === category).length,
        ]),
      ),
    {
      "calory-tracking": 6,
      fitness: 14,
      focus: 1,
      "goal-tracker": 3,
      habit: 2,
      "interior-design": 3,
      "interview-app": 3,
      marketing: 1,
      "note-taking": 1,
      "pet-tracking": 3,
      productivity: 1,
      relationship: 5,
      "screen-blocker": 3,
      skincare: 8,
      study: 5,
    },
  );
  assert.deepEqual(
    Object.fromEntries(
      [...new Set(wallTextVideos.map((item) => item.category))]
        .sort()
        .map((category) => [
          category,
          wallTextVideos.filter((item) => item.category === category).length,
        ]),
      ),
    {
      bible: 7,
      "finance-and-investing": 6,
      fitness: 9,
      marketing: 2,
      mindset: 1,
      study: 3,
    },
  );
});

test("September 30 additions preserve every original item and ordered slide byte-for-byte", () => {
  // Hash of the complete 66-item catalogue before this additive import.
  const originalHash = "c892521201f30b3f2835aba8ab36b9738975ff991ce0515431921b0ec28fb842";
  assert.equal(createHash("sha256").update(JSON.stringify(catalog.items.slice(0, 66))).digest("hex"), originalHash);
  const additions = catalog.items.slice(66, 84);
  assert.equal(additions.filter((item) => item.format === "slideshow").length, 11);
  const hooks = additions.filter((item) => item.format === "hook");
  assert.equal(hooks.length, 7);
  assert.equal(hooks.every((item) => item.category === null && item.categoryLabel === null && item.slides.length === 0 && item.durationSeconds > 0), true);
  assert.equal(new Set(hooks.map((item) => item.videoFile)).size, 7);
});

test("October 5 category additions preserve all 84 previously published references", () => {
  const originalHash = "694b3e0db7a22f17a978be8042da262298b2e8de8f23bdc5c94dcd1d8d4ed13c";
  assert.equal(createHash("sha256").update(JSON.stringify(catalog.items.slice(0, 84))).digest("hex"), originalHash);
  assert.equal(catalog.items.length, 94);
  const additions = catalog.items.slice(84, 93);
  assert.equal(additions.length, 9);
  assert.equal(additions.every((item) => item.format === "slideshow" && ["calory-tracking", "pet-tracking"].includes(item.category)), true);
  assert.deepEqual(additions.map((item) => item.slides.length), [6, 5, 6, 6, 6, 7, 6, 6, 6]);
  assert.deepEqual(additions.map((item) => item.title), [
    ...Array.from({ length: 6 }, (_, index) => `Calory Tracking ${String(index + 1).padStart(2, "0")}`),
    ...Array.from({ length: 3 }, (_, index) => `Pet Tracking ${String(index + 1).padStart(2, "0")}`),
  ]);
  for (const item of additions) {
    assert.equal(item.posterFile, item.slides[0].file);
    assert.deepEqual(item.slides.map((slide) => slide.id.split("-")[1]), item.slides.map((_, index) => String(index + 1)));
    assert.equal(item.slides.every((slide) => slide.width > 0 && slide.height > 0 && /^[a-f0-9]{64}\.jpg$/.test(slide.file)), true);
  }
  assert.equal(catalog.release, createHash("sha256").update(JSON.stringify(catalog.items)).digest("hex").slice(0, 20));
});

test("Focus adds one ordered six-slide reference with matching reviewed Remix text", () => {
  const reviewText = JSON.parse(readFileSync(new URL("../lib/explore/reference-text-catalog.json", import.meta.url), "utf8"));
  const previous = catalog.items.slice(0, 93);
  assert.equal(createHash("sha256").update(JSON.stringify(previous)).digest("hex").slice(0, 20), "ec980f7d578350bba1be", "All previously published references stay unchanged");
  const reference = catalog.items.at(-1);
  assert.equal(reference.id, "explore-slideshow-nota-f79553cb5f15c74e");
  assert.equal(reference.category, "focus"); assert.equal(reference.categoryLabel, "Focus"); assert.equal(reference.format, "slideshow");
  assert.equal(reference.slides.length, 6); assert.equal(reference.posterFile, reference.slides[0].file);
  const texts = reference.slides.map((slide, index) => {
    assert.equal(slide.id, `slide-${index + 1}-${slide.file.slice(0, 12)}`);
    assert.equal(slide.width, 1320); assert.equal(slide.height, 1760);
    const item = reviewText.items.find(item => item.referenceId === reference.id && item.slideId === slide.id);
    assert.equal(item.status, "ready"); assert.equal(item.sourceSha256, slide.file.slice(0, 64));
    assert.equal(item.format, "slideshow"); return item.blocks[0].text;
  });
  assert.deepEqual(texts, ["Imagine you’re driving a car...", "Okay...", "You’re trying to find an\naddress, but the music is\nplaying loudly. What do you\ndo?", "I turn it down.", "Why?", "So I can focus."]);
});

test("every slideshow keeps its own ordered collection rather than flattening slides", () => {
  const slideshows = catalog.items.filter((item) => item.format === "slideshow");
  assert.equal(slideshows.every((item) => item.slides.length >= 2), true);
  assert.equal(
    slideshows.every((item) => item.posterFile === item.slides[0].file),
    true,
  );
  assert.equal(
    new Set(catalog.items.map((item) => item.id)).size,
    catalog.items.length,
  );
});

test("catalog preparation is local by default and does not contain a remote uploader", () => {
  assert.match(preparer, /--stage-local/);
  assert.match(preparer, /remoteWrites: 0/);
  assert.doesNotMatch(preparer, /uploadBufferToStorage|@google-cloud\/storage/);
});

test("the media importer cannot write until an explicit, confirmed execution", () => {
  assert.match(importer, /--execute --yes/);
  assert.match(importer, /if \(!execute\) \{/);
  assert.match(importer, /No cloud object or catalogue metadata was changed/);
  assert.match(importer, /writePublishedManifest\(manifestPath, manifest\)/);
});

test("staged media cannot reach a signed-in user before its cloud objects are verified", () => {
  assert.match(recreateCatalog, /importedCatalog\.mediaStatus === "published"/);
  assert.match(importer, /writePublishedManifest\(manifestPath, manifest\)/);
});

test("local preview media is development-only and restricted to the manifest", () => {
  const route = readFileSync(new URL("../app/api/explore/local-media/[file]/route.ts", import.meta.url), "utf8");
  assert.match(route, /process\.env\.NODE_ENV !== "development"/);
  assert.match(route, /!allowedFiles\.has\(file\)/);
  assert.match(route, /status: 404/);
  assert.match(route, /status: 206/);
  assert.match(recreateCatalog, /process\.env\.NODE_ENV !== "development"/);
});

test("all three approved workflows stay visible with their supplied covers", () => {
  const workflows = readFileSync(new URL("../lib/explore/workflows.ts", import.meta.url), "utf8");
  const liveCatalogue = workflows.slice(workflows.indexOf("export const EXPLORE_WORKFLOWS"), workflows.indexOf("export const LOCAL_PREVIEW_WORKFLOWS"));
  for (const id of ["hook-video", "wall-of-text", "slideshows"]) {
    assert.match(liveCatalogue, new RegExp(`id: "${id}"`));
    assert.match(liveCatalogue, new RegExp(`destination: "/explore/${id}"`));
    const slug = id === "slideshows" ? "slideshow" : id;
    assert.match(liveCatalogue, new RegExp(`coverVideo: "/explore/covers/${slug}-promo-[a-f0-9]{12}\\.mp4"`));
    assert.match(liveCatalogue, new RegExp(`coverPoster: "/explore/covers/${slug}-promo-opening-[a-f0-9]{12}\\.webp"`));
  }
  assert.doesNotMatch(liveCatalogue, /coming_soon|coverVideo: null/);
});

test("Recreate uses embedded generation controls and locks paid actions in preview", () => {
  const panel = readFileSync(new URL("../components/explore/recreate-generation-panel.tsx", import.meta.url), "utf8");
  const workspace = readFileSync(new URL("../components/explore/recreate-workspace.tsx", import.meta.url), "utf8");
  assert.match(panel, /localPreview \? "locked" : accountAccessState/);
  assert.match(panel, /<ImagePanel/);
  assert.match(panel, /<VideoPanel/);
  assert.match(panel, /aria-label="Creation chat"/);
  assert.doesNotMatch(workspace, /Creation handoff|Using as reference/);
});

test("gallery cards are visual-only with one slideshow count on the media", () => {
  const workspace = readFileSync(new URL("../components/explore/recreate-workspace.tsx", import.meta.url), "utf8");
  const card = workspace.slice(workspace.indexOf("function ReferenceCard("), workspace.indexOf("function ReferenceMedia("));
  assert.doesNotMatch(card, /categoryLabel|slides\.length|Use reference/);
  assert.match(card, /compact && !hideCaption/);
  assert.match(card, /aria-label=\{`Recreate \$\{reference\.title\}`\}/);
  const media = workspace.slice(workspace.indexOf("function ReferenceMedia("), workspace.indexOf("export function ReferencePreviewDialog("));
  assert.equal((media.match(/reference\.slides\.length/g) ?? []).length, 1);
});

test("compact composer exposes settings in a scrollable rail without a Settings launcher", () => {
  const composer = readFileSync(new URL("../components/generation/ai-studio-composer.tsx", import.meta.url), "utf8");
  assert.match(composer, /compact = false/);
  assert.match(composer, /<ComposerSettingsRail>\{settings\}<\/ComposerSettingsRail>/);
  assert.doesNotMatch(composer, /composer-settings-label|>Settings<\/span>/);
  assert.match(composer, /compact \? "Generate" : generateLabel/);
  assert.match(composer, /aria-label=\{generateLabel\}/);
});

test("filter options and trigger do not display numeric counts", () => {
  const workspace = readFileSync(new URL("../components/explore/recreate-workspace.tsx", import.meta.url), "utf8");
  const filter = workspace.slice(workspace.indexOf("function FilterMenu("), workspace.indexOf("function ReferenceCard("));
  assert.doesNotMatch(filter, /\{category\.count\}|\$\{count\}/);
  assert.match(filter, /\{category\.label\}/);
  assert.match(filter, /activeCategories\.includes\(category\.id\)/);
});

test("the gallery does not show available video or slideshow totals", () => {
  const workspace = readFileSync(new URL("../components/explore/recreate-workspace.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(workspace, /<span>\{filtered\.length\}/);
  assert.doesNotMatch(workspace, /format === "slideshow" \? "slideshows" : "videos"/);
  assert.match(workspace, /selectedCategories\.length > 0 \? <div/);
  assert.match(workspace, /queryKey: \["recreate-references", 4,/);
});

test("the slideshow-first gallery applies shared stable ordering after filters without changing selection", () => {
  const workspace = readFileSync(new URL("../components/explore/recreate-workspace.tsx", import.meta.url), "utf8");
  assert.match(workspace, /useState<RecreateFormat>\("slideshow"\)/);
  assert.match(workspace, /initialGenerationMode = "images"/);
  assert.match(workspace, /useState<"images" \| "videos">\(initialGenerationMode\)/);
  assert.match(workspace, /filterReferences\(gallery, format, selectedCategories\)/);
  assert.match(workspace, /orderReferenceGallery\(matching, format\)/);
  assert.match(workspace, /key=\{reference\.id\}/);
  assert.doesNotMatch(workspace, /Math\.random\(\)|\.sort\(\(\) =>/);
});
