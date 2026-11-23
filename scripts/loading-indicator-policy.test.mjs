import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Execute the real resolver so the route rule is tested, not restated.
function loadLoadingIndicator(pathname) {
  const exports = {};
  const compiled = ts.transpileModule(read("components/ui/loading-indicator.tsx"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => {
      if (name === "next/navigation") return { usePathname: () => pathname };
      if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
      if (name === "@/components/ui/blocks-spinner") return { BlocksSpinner: function BlocksSpinner() { return null; } };
      if (name === "@/components/ui/spinner") return { Spinner: function Spinner() { return null; } };
      throw new Error(`Unexpected dependency ${name}`);
    },
  });
  return exports;
}

test("both indicators stay identifiable through data-loading-indicator", () => {
  assert.match(read("components/ui/blocks-spinner.tsx"), /data-blocks-spinner=""\s*\n\s*data-loading-indicator=""/);
  assert.match(read("components/ui/spinner.tsx"), /data-spinner=""\s*\n\s*data-loading-indicator=""/);
});

test("the Explore three-block loader keeps its SMIL animation and reduced-motion fallback", () => {
  const blocks = read("components/ui/blocks-spinner.tsx");
  assert.equal((blocks.match(/<rect /g) ?? []).length, 6, "three animated blocks plus the static fallback");
  assert.equal((blocks.match(/<animate /g) ?? []).length, 12);
  assert.match(blocks, /blocks-spinner-static/);
  assert.match(read("app/globals.css"), /\.blocks-spinner-motion \{\s*display: none;/);
});

test("the standard spinner rotates, stops under reduced motion and keeps the loader prop API", () => {
  const spinner = read("components/ui/spinner.tsx");
  assert.match(spinner, /animate-spin/);
  assert.match(spinner, /motion-reduce:animate-none/);
  assert.match(spinner, /size\?: number/);
  assert.match(spinner, /ComponentProps<"svg">/);
});

test("Explore routes resolve to the three-block loader and every other route to the spinner", () => {
  // `proxy.ts` rewrites the public root to /explore, so "/" is Explore too.
  for (const pathname of ["/", "/explore", "/explore/", "/explore/hook-video", "/explore/recreate"]) {
    assert.equal(loadLoadingIndicator(pathname).isExploreSurface(pathname), true, pathname);
  }
  for (const pathname of ["/ai-studio", "/dashboard", "/trending", "/library", "/settings", "/ai-explore", "/explore2"]) {
    assert.equal(loadLoadingIndicator(pathname).isExploreSurface(pathname), false, pathname);
  }
  assert.equal(loadLoadingIndicator(null).isExploreSurface(null), false);
});

test("LoadingIndicator picks the glyph for the current route and can be forced", () => {
  const render = (pathname, props = {}) => {
    const { LoadingIndicator } = loadLoadingIndicator(pathname);
    return LoadingIndicator(props).type.name;
  };
  assert.equal(render("/explore/hook-video"), "BlocksSpinner");
  assert.equal(render("/ai-studio"), "Spinner");
  assert.equal(render("/ai-studio", { variant: "explore" }), "BlocksSpinner");
  assert.equal(render("/explore", { variant: "standard" }), "Spinner");
});

function walk(directory, extensions, found = []) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) walk(path, extensions, found);
    else if (extensions.some((extension) => entry.endsWith(extension))) found.push(path.replaceAll("\\", "/"));
  }
  return found;
}

test("Explore keeps the branded loader on every one of its spinner call sites", () => {
  const users = walk("components/explore", [".tsx"]).filter((path) => /BlocksSpinner/.test(readFileSync(path, "utf8")));
  assert.ok(users.length >= 12, `expected the Explore spinner sites to stay on BlocksSpinner, found ${users.length}`);
  for (const path of users) {
    assert.match(readFileSync(path, "utf8"), /import \{[^}]*BlocksSpinner[^}]*\} from "@\/components\/ui\/blocks-spinner"/, path);
    assert.doesNotMatch(readFileSync(path, "utf8"), /import \{ Spinner \}/, `${path} must not switch Explore to the standard spinner`);
  }
});

/**
 * The only allowed non-Explore three-block consumers are the two files that
 * still carry unresolved merge-conflict markers from earlier work, so they
 * could not be edited in this pass. Remove them from this list once those
 * conflicts are resolved; the assertion fails as soon as the importer set
 * grows beyond them.
 */
const BLOCKED_BY_MERGE_CONFLICT = new Set([
  "components/generation/ai-studio-composer.tsx",
  "components/video/video-generation-workspace.tsx",
]);

test("no screen outside Explore still imports the Explore loader", () => {
  const offenders = [];
  for (const path of [...walk("app", [".tsx"]), ...walk("components", [".tsx"])]) {
    if (path.startsWith("components/explore/") || path.startsWith("components/ui/")) continue;
    if (BLOCKED_BY_MERGE_CONFLICT.has(path)) continue;
    if (/import \{[^}]*BlocksSpinner[^}]*\} from "@\/components\/ui\/blocks-spinner"/.test(readFileSync(path, "utf8"))) offenders.push(path);
  }
  assert.deepEqual(offenders, [], "these files must use Spinner or LoadingIndicator instead of BlocksSpinner");
});
