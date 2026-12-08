import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  applyProductFitFeedOrder,
  buildFreeReferencePreviewPayload,
  getTalkingHeadReferenceFormatTag,
  sortReferenceViews,
  videoReferencePreview,
} from "../lib/explore/video-reference-feed.ts";
import { getStaticTalkingHeadFormat } from "../lib/explore/talking-head-static-formats.ts";
import { EXPLORE_WORKFLOWS } from "../lib/explore/workflows.ts";
import { productExamples } from "../lib/marketing/product-examples.ts";

const read = (relPath) => readFileSync(new URL(`../${relPath}`, import.meta.url), "utf8");

test("Task 1: static mobile-app Talking Head references are explicitly tagged mobile_app", () => {
  for (const id of [
    "talking-tessam-bible",
    "talking-studyfetchlauren",
    "talking-car-explainer",
    "talking-warm-story",
    "talking-mug-story",
    "talking-emmgr4c3",
  ]) {
    const profile = getStaticTalkingHeadFormat(id);
    assert.ok(profile, `Missing static Talking Head profile for ${id}`);
    assert.equal(profile.productFit, "mobile_app", `${id} must be tagged productFit: "mobile_app"`);
  }
});

test("Task 1: applyProductFitFeedOrder puts phone (mobile_app) videos first and web_saas right after in All mode, while For your web app filters to web_saas", () => {
  const items = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `mob-${i + 1}`, productFit: "mobile_app" })),
    ...Array.from({ length: 4 }, (_, i) => ({ id: `web-${i + 1}`, productFit: "web_saas" })),
    ...Array.from({ length: 4 }, (_, i) => ({ id: `uni-${i + 1}`, productFit: "universal" })),
  ];

  for (const detectedProductFit of [null, undefined, "mobile_app", "web_saas"]) {
    const ordered = applyProductFitFeedOrder(items, { detectedProductFit, focus: "all" });
    assert.equal(ordered.length, items.length);
    const firstWebIdx = ordered.findIndex((item) => item.productFit === "web_saas");
    const lastMobileIdx = ordered.findLastIndex((item) => item.productFit === "mobile_app");
    assert.ok(
      lastMobileIdx < firstWebIdx,
      `Every mobile_app item must appear before web_saas in All mode for detected=${String(detectedProductFit)}`,
    );
    for (const slotIndex of [0, 1, 2, 3, 4, 5]) {
      assert.notEqual(
        ordered[slotIndex].productFit,
        "web_saas",
        `Early slot #${slotIndex + 1} must not interleave web_saas ahead of mobile_app`,
      );
    }
  }

  // "For your web app" filters strictly to web_saas + universal (zero mobile_app)
  const forWeb = applyProductFitFeedOrder(items, {
    detectedProductFit: "web_saas",
    focus: "for_your_app",
  });
  assert.ok(!forWeb.some((item) => item.productFit === "mobile_app"));
  assert.equal(forWeb[0].productFit, "web_saas");
});

test("Task 1: feed pipelines filter and prioritize product fit BEFORE videoReferencePreview caps unpaid previews", () => {
  const thRefs = read("components/explore/talking-head-references.tsx");
  assert.ok(
    thRefs.indexOf("activeFormatFilter") < thRefs.indexOf("videoReferencePreview("),
    "talking-head-references.tsx must apply format filter before videoReferencePreview",
  );
  assert.ok(
    thRefs.indexOf("applyProductFitFeedOrder(") < thRefs.indexOf("videoReferencePreview("),
    "talking-head-references.tsx must apply applyProductFitFeedOrder before videoReferencePreview",
  );

  const recreateWs = read("components/explore/recreate-workspace.tsx");
  assert.ok(
    recreateWs.indexOf("applyProductFitFeedOrder(") < recreateWs.indexOf("videoReferencePreview("),
    "recreate-workspace.tsx must apply applyProductFitFeedOrder before videoReferencePreview",
  );

  const formatWs = read("components/explore/format-workspace.tsx");
  const filteredBlock = formatWs.slice(
    formatWs.indexOf("const filtered = useMemo("),
    formatWs.indexOf("const hasLockedReferences ="),
  );
  assert.ok(
    filteredBlock.indexOf("applyProductFitFeedOrder(") < filteredBlock.indexOf("videoReferencePreview("),
    "format-workspace.tsx must apply applyProductFitFeedOrder before videoReferencePreview",
  );

  // End-to-end Cutout + Talking Head + Hook unpaid preview simulation
  const cutouts = [
    { id: "th-composio-sankey-email", format: "hook", title: "Composio", category: null, categoryLabel: null, posterUrl: "/p.jpg", slides: [], productFit: "web_saas", workflowRecipe: "cutout_avatar", viewCount: 500000, sourceUrl: "https://www.instagram.com/reel/abc/" },
    { id: "th-phia-web-saas-cutout", format: "hook", title: "Phia Web", category: null, categoryLabel: null, posterUrl: "/p.jpg", slides: [], productFit: "web_saas", workflowRecipe: "cutout_avatar" },
    { id: "th-raya-cutout", format: "hook", title: "Raya", category: null, categoryLabel: null, posterUrl: "/p.jpg", slides: [], productFit: "mobile_app", workflowRecipe: "cutout_avatar" },
    { id: "th-sprout-cutout", format: "hook", title: "Sprout", category: null, categoryLabel: null, posterUrl: "/p.jpg", slides: [], productFit: "mobile_app", workflowRecipe: "cutout_avatar" },
    { id: "th-teaapp-cutout", format: "hook", title: "Tea", category: null, categoryLabel: null, posterUrl: "/p.jpg", slides: [], productFit: "mobile_app", workflowRecipe: "cutout_avatar" },
    { id: "th-poke-mobile-cutout", format: "hook", title: "Poke Mobile", category: null, categoryLabel: null, posterUrl: "/p.jpg", slides: [], productFit: "mobile_app", workflowRecipe: "cutout_avatar" },
    { id: "th-poke-nyc-cutout", format: "hook", title: "Poke NYC", category: null, categoryLabel: null, posterUrl: "/p.jpg", slides: [], productFit: "mobile_app", workflowRecipe: "cutout_avatar" },
  ];
  const cutoutPreview = buildFreeReferencePreviewPayload(cutouts, {
    format: "hook",
    unlimited: false,
    detectedProductFit: null,
  });
  assert.deepEqual(
    cutoutPreview.items.slice(0, 5).map((item) => item.id),
    ["th-raya-cutout", "th-sprout-cutout", "th-teaapp-cutout", "th-poke-mobile-cutout", "th-poke-nyc-cutout"],
  );

  // preserveOrder caps cleanly without reshuffling
  const ordered = applyProductFitFeedOrder(sortReferenceViews(cutouts), {
    detectedProductFit: null,
    focus: "all",
  });
  const capped = videoReferencePreview(ordered, false, "hook", { preserveOrder: true });
  assert.deepEqual(
    capped.slice(0, 5).map((item) => item.id),
    ["th-raya-cutout", "th-sprout-cutout", "th-teaapp-cutout", "th-poke-mobile-cutout", "th-poke-nyc-cutout"],
  );

  // Talking Head server preview guarantees Airlearn (voice_demo) stays present inside the 6-card cap
  const talkingHeads = [
    ...Array.from({ length: 6 }, (_, i) => ({
      id: `static-mob-${i + 1}`,
      format: "hook",
      title: `Static Mobile ${i + 1}`,
      category: null,
      categoryLabel: null,
      posterUrl: "/p.jpg",
      slides: [],
      productFit: "mobile_app",
      workflowRecipe: "talking_head_sandwich",
      viewCount: (10 - i) * 100000,
      sourceUrl: `https://www.tiktok.com/@c/video/${100 + i}`,
    })),
    {
      id: "th-airlearn-spanish-sandwich",
      format: "hook",
      title: "Airlearn Talk + Demo",
      category: null,
      categoryLabel: null,
      posterUrl: "/p.jpg",
      slides: [],
      productFit: "mobile_app",
      workflowRecipe: "talking_head_demo",
    },
    {
      id: "th-studlyai-study-demo",
      format: "hook",
      title: "StudlyAI Demo",
      category: null,
      categoryLabel: null,
      posterUrl: "/p.jpg",
      slides: [],
      productFit: "web_saas",
      workflowRecipe: "talking_head_demo",
    },
  ];
  const thPreview = buildFreeReferencePreviewPayload(talkingHeads, {
    format: "hook",
    unlimited: false,
    detectedProductFit: null,
    ensureFormatCoverage: getTalkingHeadReferenceFormatTag,
  });
  assert.equal(thPreview.items.length, 6);
  assert.ok(
    thPreview.items.some((item) => item.id === "th-airlearn-spanish-sandwich"),
    "Airlearn Talk + Voice Demo must remain in unpaid Talking Head preview",
  );
  assert.ok(
    !thPreview.items.some((item) => item.id === "th-studlyai-study-demo"),
    "web_saas Talking Head stays below mobile_app items by default",
  );
});

test("Task 3: public positioning, Explore workflows, SEO landing pages, examples, and llms.txt lead with Mobile Apps first", () => {
  const layout = read("app/layout.tsx");
  assert.match(layout, /Mobile Apps/i);
  assert.match(layout, /iPhone & Android app-screen cutaways/i);
  assert.match(layout, /cutout explainers/i);
  assert.match(layout, /slideshows/i);

  const exploreWs = read("components/explore/explore-workspace.tsx");
  assert.match(exploreWs, /mobile app/i);
  const thWorkflow = EXPLORE_WORKFLOWS.find((w) => w.id === "talking-head-demo");
  const cutoutWorkflow = EXPLORE_WORKFLOWS.find((w) => w.id === "cutout-explainer");
  const hookWorkflow = EXPLORE_WORKFLOWS.find((w) => w.id === "hook-video");
  assert.match(thWorkflow?.description ?? "", /iPhone or Android app demo/i);
  assert.match(cutoutWorkflow?.description ?? "", /mobile app screen recording/i);
  assert.match(hookWorkflow?.description ?? "", /mobile app hook/i);

  const aiUgcPage = read("app/ai-ugc-video-generator/page.tsx");
  assert.match(aiUgcPage, /AI UGC Video Generator for Mobile Apps & Digital Products/);
  assert.doesNotMatch(aiUgcPage, /AI UGC Video Generator for SaaS & Apps/);

  const seoLanding = read("components/marketing/seo-landing-page.tsx");
  assert.match(seoLanding, /Create AI UGC videos for your mobile app or digital product\./);
  // In every section that links to /guides/saas-content-marketing, mobile-app & slideshow data posts appear ahead of it
  for (const sectionName of ["carousel", "manager"]) {
    const start = seoLanding.indexOf(`  ${sectionName}: {`);
    const nextSection = sectionName === "carousel"
      ? seoLanding.indexOf("  video: {", start)
      : seoLanding.indexOf("} satisfies Record<", start);
    const slice = seoLanding.slice(start, nextSection);
    const mobileIdx = slice.indexOf("/blog/ai-video-generator-for-mobile-apps");
    const slideshowIdx = slice.indexOf("/blog/tiktok-slideshow-view-data");
    const saasIdx = slice.indexOf("/guides/saas-content-marketing");
    assert.ok(mobileIdx >= 0 && slideshowIdx >= 0 && saasIdx >= 0, `${sectionName} relatedPages links missing`);
    assert.ok(mobileIdx < saasIdx && slideshowIdx < saasIdx, `${sectionName} must rank mobile-app & slideshow guides ahead of /guides/saas-content-marketing`);
  }
  const videoSlice = seoLanding.slice(
    seoLanding.indexOf("  video: {"),
    seoLanding.indexOf("  startups: {"),
  );
  assert.ok(
    videoSlice.indexOf("/blog/ai-video-generator-for-mobile-apps") <
      videoSlice.indexOf("/case-studies/ai-ugc-video-generator-saas-founders"),
    "video relatedPages surfaces mobile app blog ahead of SaaS case study",
  );
  assert.ok(
    videoSlice.indexOf("/blog/tiktok-slideshow-view-data") <
      videoSlice.indexOf("/case-studies/ai-ugc-video-generator-saas-founders"),
    "video relatedPages surfaces TikTok slideshow view data ahead of SaaS case study",
  );

  // Product example video brief leads with iOS/Android mobile app
  assert.match(productExamples.video.title, /iOS or Android app/i);
  assert.match(productExamples.video.introduction, /mobile app brief/i);
  assert.match(productExamples.video.input, /iPhone and Android users/i);

  // llms.txt generator leads with mobile app founders & consumer app growth teams
  const mcpPublic = read("lib/marketing/mcp-public.ts");
  assert.match(mcpPublic, /built for mobile app founders \(iOS & Android\) and consumer app growth teams/i);
  assert.doesNotMatch(mcpPublic, /AI UGC video and SaaS marketing studio/);
});
