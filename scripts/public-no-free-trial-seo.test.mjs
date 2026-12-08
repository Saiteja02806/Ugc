import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const local = (file) => pathToFileURL(path.resolve(file)).href;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/")) {
      for (const extension of [".ts", ".tsx", ".json"]) {
        const candidate = local(specifier.slice(2) + extension);
        if (existsSync(fileURLToPath(candidate))) {
          return { url: candidate, shortCircuit: true };
        }
      }
    }
    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const base = path.resolve(parentDir, specifier);
      for (const candidatePath of [base, `${base}.ts`, `${base}.tsx`, `${base}.json`]) {
        if (existsSync(candidatePath)) {
          return { url: pathToFileURL(candidatePath).href, shortCircuit: true };
        }
      }
    }
    if (specifier === "next/og") {
      return next("next/og.js", context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith(".json")) {
      return {
        format: "module",
        shortCircuit: true,
        source: `export default ${readFileSync(fileURLToPath(url), "utf8")};`,
      };
    }
    if (/\.(?:ts|tsx)(?:\?|$)/u.test(url)) {
      return {
        format: "module",
        shortCircuit: true,
        source: ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
          compilerOptions: {
            target: ts.ScriptTarget.ESNext,
            module: ts.ModuleKind.ESNext,
            jsx: ts.JsxEmit.ReactJSX,
          },
        }).outputText,
      };
    }
    return next(url, context);
  },
});

const { buildLlmsText, homepageJsonLd, mcpPages } = await import(local("lib/marketing/mcp-public.ts"));
const { articleJsonLd } = await import(local("lib/marketing/brand-videos.ts"));
const publicPagePaths = JSON.parse(readFileSync(path.resolve("lib/marketing/public-page-paths.json"), "utf8"));

const readText = (relPath) => readFileSync(path.resolve(relPath), "utf8");

test("homepageJsonLd, /mcp FAQs, and /llms.txt declare Vidmake paid-only from $29/mo with no free trial or $19/$0 offer", () => {
  const ld = homepageJsonLd("AI UGC video studio for SaaS founders.");
  const appNode = ld["@graph"].find((node) => node["@type"] === "SoftwareApplication");
  assert.ok(appNode?.offers, "SoftwareApplication.offers must exist");
  assert.equal(appNode.offers.price, "29");
  assert.equal(appNode.offers.priceCurrency, "USD");
  assert.match(appNode.offers.description, /paid-only/i);
  assert.match(appNode.offers.description, /no free trial/i);
  assert.match(appNode.offers.description, /\$29/);
  assert.doesNotMatch(JSON.stringify(ld), /\$19|"price":"0"|free trial\s+included/i);

  const mcpFaqJson = JSON.stringify(mcpPages);
  assert.doesNotMatch(mcpFaqJson, /lists the trial|trial credits/i);
  assert.match(mcpFaqJson, /paid-only \(no free trial\)/i);
  assert.match(mcpFaqJson, /\$29\/mo/);

  const llms = buildLlmsText();
  assert.match(llms, /## Pricing/);
  assert.match(llms, /Paid-only \(no free trial or free plan\)/i);
  assert.match(llms, /Starter \$29\/month/);
  assert.match(llms, /Growth \$49\/month/);
  assert.match(llms, /Startup \$99\/month/);
  assert.doesNotMatch(llms, /\$19|7-day free trial/i);
});

test("articleJsonLd emits optional dateModified without altering existing callers", () => {
  const withoutModified = articleJsonLd({
    path: "/blog/example",
    headline: "Example",
    description: "Example description",
    imagePath: "/blog/example/opengraph-image",
    datePublished: "2026-11-01",
  });
  assert.equal("dateModified" in withoutModified, false);

  const withModified = articleJsonLd({
    path: "/blog/example",
    headline: "Example",
    description: "Example description",
    imagePath: "/blog/example/opengraph-image",
    datePublished: "2026-11-01",
    dateModified: "2026-11-27",
  });
  assert.equal(withModified.dateModified, "2026-11-27");
});

test("targeted public marketing, pricing, and blog pages explicitly state No Free Trial / Paid-Only from $29/mo", () => {
  const freeTrialPost = readText("app/blog/ai-ugc-video-generator-free-trial/page.tsx");
  const freeTrialOg = readText("app/blog/ai-ugc-video-generator-free-trial/opengraph-image.tsx");
  const bestToolsPost = readText("app/blog/best-ai-ugc-tools-for-saas/page.tsx");
  const synthesiaPost = readText("app/blog/synthesia-vs-ai-ugc-saas/page.tsx");
  const pricingPage = readText("app/pricing/page.tsx");
  const seoLanding = readText("components/marketing/seo-landing-page.tsx");
  const mcpMarketing = readText("components/marketing/mcp-marketing-page.tsx");
  const chooseMakerPost = readText("app/blog/how-to-choose-a-ugc-video-maker/page.tsx");
  const revidPost = readText("app/blog/revid-alternative-for-saas/page.tsx");

  // 1. /blog/ai-ugc-video-generator-free-trial explicitly states No Free Trial in title, description, FAQ, OG, and copy
  assert.match(freeTrialPost, /const title = "AI UGC Video Generator \(No Free Trial\): What to Test Before You Pay";/);
  assert.match(freeTrialPost, /no free trial/i);
  assert.match(freeTrialPost, /paid-only/i);
  assert.match(freeTrialPost, /\$29\/month/);
  assert.match(freeTrialPost, /dateModified = "2026-11-27"/);
  assert.doesNotMatch(freeTrialPost, /\$19|7-day|finish a trial|Is a trial enough|daily content concepts/i);
  assert.match(freeTrialOg, /No Free Trial/i);
  assert.match(freeTrialOg, /\$29\/mo/);

  // 2. /blog/best-ai-ugc-tools-for-saas and /blog/synthesia-vs-ai-ugc-saas explicitly state paid-only (no free trial) from $29/mo
  for (const [label, source] of [
    ["best-ai-ugc-tools-for-saas", bestToolsPost],
    ["synthesia-vs-ai-ugc-saas", synthesiaPost],
  ]) {
    assert.match(source, /paid-only \(no free trial\)/i, `${label} must state paid-only (no free trial)`);
    assert.match(source, /\$29/, `${label} must state $29 entry price`);
    assert.match(source, /\$99/, `${label} must include Startup $99`);
    assert.match(source, /dateModified = "2026-11-27"/, `${label} must publish dateModified`);
    assert.doesNotMatch(source, /\$19|7-day/i, `${label} must not contain stale $19 or 7-day claims`);
  }

  // 3. /pricing, /ai-ugc-video-generator, and /mcp* never advertise trial credits or trial details
  assert.match(pricingPage, /paid-only \(no free trial\)/i);
  assert.doesNotMatch(seoLanding, /Pricing and trial details|Review the current trial|daily content concepts/i);
  assert.match(seoLanding, /does not offer a free trial/i);
  assert.doesNotMatch(mcpMarketing, /Trial credits/i);
  assert.match(mcpMarketing, /Paid-only plans \(no free trial\)/i);

  // 4. Supporting comparison guides do not imply Vidmake offers a free trial
  assert.doesNotMatch(chooseMakerPost, /on their free trials|How to run a fair trial/i);
  assert.match(chooseMakerPost, /paid-only \(no free trial\)/i);
  assert.doesNotMatch(revidPost, /without wasting a trial/i);
  assert.match(revidPost, /paid-only \(no free trial\)/i);
});

test("existing sitemap public page paths remain intact so no URLs or internal links break", () => {
  for (const requiredPath of [
    "/pricing",
    "/ai-ugc-video-generator",
    "/mcp",
    "/blog/ai-ugc-video-generator-free-trial",
    "/blog/best-ai-ugc-tools-for-saas",
    "/blog/synthesia-vs-ai-ugc-saas",
  ]) {
    assert.ok(publicPagePaths.includes(requiredPath), `Expected ${requiredPath} in public-page-paths.json`);
  }
  assert.equal(new Set(publicPagePaths).size, publicPagePaths.length, "Duplicate public paths found");

  const pageFiles = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(fullPath);
      else if (entry.name === "page.tsx") pageFiles.push(fullPath);
    }
  };
  walk(path.resolve("app/blog"));
  const seenTitles = new Map();
  const seenDescriptions = new Map();
  for (const file of pageFiles) {
    const src = readFileSync(file, "utf8");
    const titleMatch = src.match(/const\s+title\s*=\s*"([^"]+)"/);
    const descMatch = src.match(/const\s+description\s*=\s*(?:\r?\n\s*)?"([^"]+)"/);
    if (titleMatch) {
      const prev = seenTitles.get(titleMatch[1]);
      assert.equal(prev, undefined, `Duplicate blog title "${titleMatch[1]}" in ${file} and ${prev}`);
      seenTitles.set(titleMatch[1], file);
    }
    if (descMatch) {
      const prev = seenDescriptions.get(descMatch[1]);
      assert.equal(prev, undefined, `Duplicate blog description "${descMatch[1]}" in ${file} and ${prev}`);
      seenDescriptions.set(descMatch[1], file);
    }
  }
  assert.ok(seenTitles.size >= 40, `Expected blog pages scanned, got ${seenTitles.size}`);
});
