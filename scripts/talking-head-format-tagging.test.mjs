import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

import { visibleTalkingHeadReferences } from "../lib/explore/talking-head-reference.ts";
import {
  STATIC_TALKING_HEAD_FORMATS,
  getStaticTalkingHeadFormat,
} from "../lib/explore/talking-head-static-formats.ts";
import {
  getTalkingHeadReferenceFormatBadge,
  getTalkingHeadReferenceFormatTag,
  getTalkingHeadReferenceFormatTagLabel,
} from "../lib/explore/workflow-recipes.ts";
import * as recreateTypes from "../lib/explore/recreate-types.ts";
import * as videoFeed from "../lib/explore/video-reference-feed.ts";
import * as workflowRecipes from "../lib/explore/workflow-recipes.ts";
import { publicReferencePreview } from "../lib/explore/public-reference-preview.ts";

const catalogue = JSON.parse(
  readFileSync("lib/explore/talking-head-reference-catalog.json", "utf8"),
);

function load(file, imports, globals = {}) {
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(readFileSync(file, "utf8"), {
      fileName: file,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    {
      exports,
      require: (key) => {
        assert.ok(key in imports, `Missing mock import: ${key}`);
        return imports[key];
      },
      ...globals,
    },
  );
  return exports;
}

function nodes(value) {
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.flatMap(nodes);
  return [value, ...nodes(value.props?.children)];
}

function buildTaggedVisibleItems() {
  return visibleTalkingHeadReferences(catalogue.items).map((item) => {
    const profile = getStaticTalkingHeadFormat(item.id);
    return {
      ...item,
      format: "hook",
      category: null,
      categoryLabel: null,
      slides: [],
      ...(profile
        ? {
            workflowRecipe: profile.workflowRecipe,
            ...(profile.silentDemo ? { silentDemo: true } : {}),
            ...(profile.script ? { script: profile.script } : {}),
          }
        : {}),
    };
  });
}

test("all 13 visible static Talking Head references carry exact frame-verified format tags, scripts, and full-video playback", () => {
  const visible = visibleTalkingHeadReferences(catalogue.items);
  assert.equal(visible.length, 13);

  const removedIds = [
    "talking-mumtipswithginny",
    "talking-sidghst",
    "talking-car-story-full",
    "talking-sophia-designsthings",
    "talking-websites-explainer",
  ];
  for (const id of removedIds) {
    assert.equal(visible.some((item) => item.id === id), false, `${id} must stay hidden from Talking Head discovery`);
  }

  const fullPlaybackIds = [
    "talking-studywithsawyer",
    "talking-tessam-bible",
    "talking-warm-story",
    "talking-katiemeidt8",
    "talking-car-explainer",
    "talking-room-explainer-full",
    "talking-emmgr4c3",
    "talking-mug-story",
    "talking-studyfetchlauren",
  ];
  for (const id of fullPlaybackIds) {
    const item = visible.find((entry) => entry.id === id);
    assert.ok(item, `Updated full-video item ${id} must remain visible`);
    assert.equal(item.hookPreviewVideoUrl, undefined, `${id} must play the full video, not a hook-only cut`);
    const playback = recreateTypes.referencePlayback(item);
    assert.ok(playback.url && !playback.url.includes("/previews/hook-only/"), `${id} playback URL must be the full video`);
  }

  const mug = visible.find((entry) => entry.id === "talking-mug-story");
  assert.equal(mug.previewVideoUrl, "/explore/talking-head-references/v1/previews/talking-mug-story-full.mp4");
  assert.ok(mug.durationSeconds > 49 && mug.durationSeconds < 51);

  const counts = {
    talking_head: 0,
    silent_demo: 0,
    voice_demo: 0,
    demo_cta: 0,
    cutout: 0,
  };

  for (const item of visible) {
    const profile = STATIC_TALKING_HEAD_FORMATS[item.id];
    assert.ok(profile, `Missing static format profile for visible card ${item.id}`);
    const tag = getTalkingHeadReferenceFormatTag(profile);
    counts[tag] += 1;

    if (profile.workflowRecipe === "talking_head_demo") {
      assert.ok(profile.script?.hook?.trim(), `${item.id} needs verified hook script`);
      assert.ok(profile.script?.demo?.trim(), `${item.id} needs verified demo script`);
      assert.equal(profile.script?.outro, undefined);
    } else if (profile.workflowRecipe === "talking_head_sandwich") {
      assert.ok(profile.script?.hook?.trim(), `${item.id} needs verified hook script`);
      assert.ok(profile.script?.demo?.trim(), `${item.id} needs verified demo script`);
      assert.ok(profile.script?.outro?.trim(), `${item.id} needs verified outro CTA script`);
    }
  }

  assert.deepEqual(counts, {
    talking_head: 2,
    silent_demo: 4,
    voice_demo: 0,
    demo_cta: 7,
    cutout: 0,
  });

  // Spot-check key user-highlighted videos (full audio + frame verified)
  assert.equal(
    getTalkingHeadReferenceFormatBadge(
      STATIC_TALKING_HEAD_FORMATS["talking-discovery-hook-v2"].workflowRecipe,
      STATIC_TALKING_HEAD_FORMATS["talking-discovery-hook-v2"].silentDemo,
    ),
    "Talk + Silent Demo",
  );
  assert.equal(
    getTalkingHeadReferenceFormatBadge(
      STATIC_TALKING_HEAD_FORMATS["talking-tessam-bible"].workflowRecipe,
      STATIC_TALKING_HEAD_FORMATS["talking-tessam-bible"].silentDemo,
    ),
    "Talk + Demo + CTA",
  );
  assert.equal(
    getTalkingHeadReferenceFormatBadge(
      STATIC_TALKING_HEAD_FORMATS["talking-studywithsawyer"].workflowRecipe,
    ),
    "Talk + Demo + CTA",
  );
  assert.equal(
    getTalkingHeadReferenceFormatBadge(
      STATIC_TALKING_HEAD_FORMATS["talking-mug-story"].workflowRecipe,
    ),
    "Talk + Demo + CTA",
  );
  assert.equal(
    getTalkingHeadReferenceFormatBadge(
      STATIC_TALKING_HEAD_FORMATS["talking-studyfetchlauren"].workflowRecipe,
    ),
    "Talk + Demo + CTA",
  );
  assert.equal(
    getTalkingHeadReferenceFormatBadge(
      STATIC_TALKING_HEAD_FORMATS["talking-warm-story"].workflowRecipe,
    ),
    "Talking Head",
  );
});

test("TalkingHeadReferences renders active format filter pills, accurate card badges, and unlocks Recreate on all 13 tagged videos", () => {
  const jsx = (type, props) => ({ type, props });
  const { TalkingHeadReferences } = load("components/explore/talking-head-references.tsx", {
    react: { useState: (value) => [value, () => {}], useEffect: () => {} },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "lucide-react": { RotateCcw: "rotate" },
    "@/components/generation/use-ai-studio-access": { useAIStudioAccess: () => "pro" },
    "./reference-feed-upgrade": {
      useFullVideoReferenceFeed: () => ({ unlimited: true }),
      ReferenceFeedUpgrade: "upgrade",
    },
    "@/lib/explore/recreate-types": recreateTypes,
    "@/lib/explore/video-reference-feed": videoFeed,
    "@/lib/explore/workflow-recipes": workflowRecipes,
    "@/lib/utils": { cn: (...parts) => parts.filter(Boolean).join(" ") },
    "./recreate-workspace": {
      FilterMenu: "filter",
      ProductFitFocusToggle: "productFit",
      ReferenceCard: "reference",
      ReferencePreviewDialog: "preview",
      ReferenceGridSkeleton: "loading",
      LoadError: "error",
    },
    "@/lib/explore/talking-head-reference": { visibleTalkingHeadReferences },
    "./talking-head-references.module.css": { default: {} },
    "./workflow-studio.module.css": { default: { referenceRecreateButton: "btn" } },
    "./lazy-hook-starting-frame-workspace": {
      preloadHookStartingFrameWorkspace: async () => {},
    },
    "./use-starting-frame-preload": { useStartingFramePreload: () => () => {} },
  });

  const items = buildTaggedVisibleItems();
  const tree = TalkingHeadReferences({
    items,
    loading: false,
    failed: false,
    disabled: false,
    selectedId: null,
    model: "heygen_avatar_6",
    onChoose() {},
    onRetry() {},
  });

  const allNodes = nodes(tree);
  const filterGroup = allNodes.find((n) => n.props?.["data-talking-head-format-filter"] !== undefined);
  assert.ok(filterGroup, "Format filter bar renders when multiple formats exist");

  const pills = allNodes
    .filter((n) => n.props?.["data-talking-head-format-pill"] !== undefined)
    .map((n) => ({
      tag: n.props["data-talking-head-format-pill"],
      label: n.props.children,
    }));
  assert.deepEqual(pills, [
    { tag: "talking_head", label: getTalkingHeadReferenceFormatTagLabel("talking_head") },
    { tag: "silent_demo", label: getTalkingHeadReferenceFormatTagLabel("silent_demo") },
    { tag: "demo_cta", label: getTalkingHeadReferenceFormatTagLabel("demo_cta") },
  ]);

  const cardBadges = new Map(
    allNodes
      .filter((n) => n.type === "reference")
      .map((n) => [n.props.reference.id, n.props.formatBadge]),
  );
  assert.equal(cardBadges.get("talking-discovery-hook-v2"), "Talk + Silent Demo");
  assert.equal(cardBadges.get("talking-tessam-bible"), "Talk + Demo + CTA");
  assert.equal(cardBadges.get("talking-studywithsawyer"), "Talk + Demo + CTA");
  assert.equal(cardBadges.get("talking-mug-story"), "Talk + Demo + CTA");
  assert.equal(cardBadges.get("talking-studyfetchlauren"), "Talk + Demo + CTA");
  assert.equal(cardBadges.get("talking-warm-story"), "Talking Head");

  const recreateButtons = allNodes.filter(
    (n) => n.type === "button" && n.props?.["data-reference-recreate"] !== undefined,
  );
  assert.equal(recreateButtons.length, 13);
  assert.ok(
    recreateButtons.every((btn) => btn.props.children[1]?.props.children === "Recreate"),
    "All 13 tagged Talking Head videos should offer Recreate instead of Preview only",
  );

  // When a unified DB Talk + Voice Demo card is present, all 4 pills render cleanly.
  const withVoiceDemo = TalkingHeadReferences({
    items: [
      ...items,
      {
        ...items[0],
        id: "th-voice-demo-sample",
        title: "Voice demo sample",
        workflowRecipe: "talking_head_demo",
        silentDemo: undefined,
      },
    ],
    loading: false,
    failed: false,
    disabled: false,
    selectedId: null,
    model: "heygen_avatar_6",
    onChoose() {},
    onRetry() {},
  });
  const fourPills = nodes(withVoiceDemo)
    .filter((n) => n.props?.["data-talking-head-format-pill"] !== undefined)
    .map((n) => n.props["data-talking-head-format-pill"]);
  assert.deepEqual(fourPills, ["talking_head", "silent_demo", "voice_demo", "demo_cta"]);
});

test("publicReferencePreview carries workflowRecipe and silentDemo into guest talking_head previews", () => {
  const preview = publicReferencePreview(buildTaggedVisibleItems(), "talking_head");
  assert.ok(preview.length > 0);
  const discovery = preview.find((item) => item.id === "talking-discovery-hook-v2");
  if (discovery) {
    assert.equal(discovery.workflowRecipe, "talking_head_full");
    assert.equal(discovery.silentDemo, true);
  }
  assert.ok(
    preview.every((item) => typeof item.workflowRecipe === "string"),
    "Every public preview talking_head item preserves its workflowRecipe",
  );
});

test("TalkingHeadAutoComposer hides Format picker when a reference is selected, labels HeyGen cleanly, and locks HeyGen on demo/CTA formats", () => {
  const source = readFileSync("components/explore/talking-head-auto-composer.tsx", "utf8");
  assert.doesNotMatch(source, /2 cr\/s · ElevenLabs/, "No technical '2 cr/s · ElevenLabs' jargon in Model dropdown");
  assert.match(source, /option\.value === "heygen_avatar_6"\s*\?\s*"HeyGen"/, "HeyGen model displays simply as 'HeyGen'");
  assert.match(
    source,
    /isAvatar6 && !isCutoutWorkflow && !reference && onAvatarModeChange/,
    "Format dropdown renders ONLY when starting from scratch (!reference), never on a selected reference",
  );
  assert.match(
    source,
    /!isCutoutWorkflow && modelOptions\.length > 1/,
    "Model dropdown hides when HeyGen is the sole supported model for the selected format",
  );
  assert.match(
    source,
    /getTalkingHeadReferenceFormatBadge\(reference\.workflowRecipe, reference\.silentDemo\)/,
    "Selected reference header pill matches the exact card tag including Talk + Silent Demo",
  );
});
