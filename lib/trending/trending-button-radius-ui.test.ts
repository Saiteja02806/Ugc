import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function readProjectFile(relativePath: string) {
  return readFileSync(
    new URL(`../../${relativePath}`, import.meta.url),
    "utf8",
  );
}

const styles = readProjectFile("components/trending/trending-button-styles.ts");
const sharedButton = readProjectFile("components/ui/button.tsx");
const sharedMediaLibrary = readProjectFile("components/media/media-library-dialog.tsx");
const actions = readProjectFile("components/trending/creative-card-actions.tsx");
const workspace = readProjectFile("components/trending/trending-workspace.tsx");
const mixDialog = readProjectFile("components/trending/trending-content-mix-dialog.tsx");
const reactionEditor = readProjectFile("components/trending/reaction-text-editor.tsx");
const creativeEditor = readProjectFile("components/trending/trending-creative-editor.tsx");
const videoPicker = readProjectFile("components/trending/creative-assets-video-picker.tsx");
const automation = readProjectFile(
  "components/trending/trending-slideshow-automation-workspace.tsx",
);
const hookComposer = readProjectFile("components/trending/hook-video-composer.tsx");

test("keeps shared Button and MediaLibraryButton untouched outside Trending", () => {
  assert.match(sharedButton, /rounded-\[10px\]/);
  assert.doesNotMatch(sharedButton, /trending-button-styles/);
  assert.doesNotMatch(sharedMediaLibrary, /trending-button-styles/);
  assert.doesNotMatch(sharedMediaLibrary, /rounded-full/);
});

test("uses full pill styling on Trending header controls and keeps Skip/Schedule circular", () => {
  assert.match(styles, /TRENDING_HEADER_PILL_BUTTON_CLASS = "rounded-full px-4"/);
  assert.match(styles, /TRENDING_HEADER_COMPACT_PILL_BUTTON_CLASS = "rounded-full px-3\.5"/);
  assert.match(styles, /TRENDING_ACTION_BUTTON_CLASS = "rounded-\[14px\]"/);

  // Header controls on Trending screen wrap cleanly without clipping narrow mobile viewports
  assert.match(
    workspace,
    /<div className="flex min-w-0 max-w-full shrink-0 flex-wrap items-center gap-2">/,
  );
  assert.match(
    workspace,
    /<MediaLibraryButton[\s\S]*label="Manage library"[\s\S]*TRENDING_HEADER_PILL_BUTTON_CLASS/,
  );
  assert.match(
    workspace,
    /data-trending-adjust-control[\s\S]*data-trending-button="header-pill"[\s\S]*TRENDING_HEADER_PILL_BUTTON_CLASS/,
  );
  assert.match(
    workspace,
    /data-trending-automation-control[\s\S]*data-trending-button="header-pill"[\s\S]*TRENDING_HEADER_PILL_BUTTON_CLASS/,
  );
  assert.match(
    workspace,
    /data-trending-button="header-pill"[\s\S]*TRENDING_HEADER_COMPACT_PILL_BUTTON_CLASS[\s\S]*Retry missing/,
  );
  assert.match(
    actions,
    /data-trending-edit-control[\s\S]*data-trending-button="header-pill"[\s\S]*TRENDING_HEADER_PILL_BUTTON_CLASS/,
  );

  // Decision circles preserved
  assert.equal((actions.match(/data-trending-button="decision-circle"/g) ?? []).length, 2);
  assert.equal((actions.match(/size="creative-icon"/g) ?? []).length, 2);
});

test("applies soft 14px button radius across Trending workspace, dialogs, and editors", () => {
  assert.match(
    styles,
    /\[data-slot=button\]:not\(\[data-trending-button=header-pill\]\):not\(\[data-trending-button=decision-circle\]\):not\(\.rounded-full\)\]:rounded-\[14px\]/,
  );
  assert.match(
    styles,
    /\[data-slot=dialog-close\]:not\(\.rounded-full\)\]:rounded-\[14px\]/,
  );

  for (const [label, source] of [
    ["trending-workspace", workspace],
    ["trending-content-mix-dialog", mixDialog],
    ["reaction-text-editor", reactionEditor],
    ["trending-creative-editor", creativeEditor],
    ["creative-assets-video-picker", videoPicker],
    ["trending-slideshow-automation-workspace", automation],
    ["hook-video-composer", hookComposer],
  ] as const) {
    assert.match(
      source,
      /TRENDING_BUTTON_SURFACE_CLASS/,
      `${label} must opt into TRENDING_BUTTON_SURFACE_CLASS`,
    );
  }

  // Legacy sharp CTAs on Trending workspace are upgraded to 14px
  assert.doesNotMatch(workspace, /rounded-\[8px\] bg-primary/);
  assert.match(workspace, /rounded-\[14px\] bg-primary[\s\S]*Complete profile/);
  assert.match(workspace, /rounded-\[14px\] bg-error/);
  assert.match(workspace, /rounded-\[14px\] border bg-card-muted/);

  // Automation workspace local Button wrapper defaults to 14px without clobbering header pills
  assert.match(automation, /cn\(TRENDING_ACTION_BUTTON_CLASS,\s*className\)/);
  assert.doesNotMatch(automation, /cn\(className,\s*"rounded-\[10px\]"\)/);
});
