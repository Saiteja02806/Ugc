import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  LATEST_PRODUCT_UPDATE,
  PRODUCT_UPDATES,
  shouldShowProductUpdateNotice,
} from "./product-updates.ts";

test("shows the Studio UI & Viral library update notice only to existing accounts created before release", () => {
  assert.equal(LATEST_PRODUCT_UPDATE.id, "studio-ui-and-viral-library");
  assert.match(LATEST_PRODUCT_UPDATE.title, /Viral library/i);
  assert.equal(
    shouldShowProductUpdateNotice(
      LATEST_PRODUCT_UPDATE,
      "2026-12-08T14:19:59.000Z",
    ),
    true,
  );
  assert.equal(
    shouldShowProductUpdateNotice(
      LATEST_PRODUCT_UPDATE,
      "2026-12-08T14:20:00.000Z",
    ),
    false,
  );
  assert.equal(
    shouldShowProductUpdateNotice(
      LATEST_PRODUCT_UPDATE,
      "2026-12-10T12:00:00.000Z",
    ),
    false,
  );
});

test("retains the Instagram connection notice eligibility rule in update history", () => {
  const instagramFix = PRODUCT_UPDATES.find(
    (entry) => entry.id === "instagram-account-connection",
  );
  assert.ok(instagramFix, "Instagram connection fix remains in history");
  assert.equal(
    shouldShowProductUpdateNotice(instagramFix, "2026-09-10T23:59:59.000Z"),
    true,
  );
  assert.equal(
    shouldShowProductUpdateNotice(instagramFix, "2026-09-11T00:00:00.000Z"),
    false,
  );
});

test("does not show an existing-user notice to guests or when account age cannot be confirmed", () => {
  assert.equal(
    shouldShowProductUpdateNotice(LATEST_PRODUCT_UPDATE, null),
    false,
  );
  assert.equal(
    shouldShowProductUpdateNotice(LATEST_PRODUCT_UPDATE, "not-a-date"),
    false,
  );
});

test("floating update card maintains obsidian monochrome styling without loud blue borders or sparkle badges", () => {
  assert.ok(
    LATEST_PRODUCT_UPDATE.cardSummary &&
      LATEST_PRODUCT_UPDATE.cardSummary.length <= 105,
    "cardSummary stays concise (<=2 lines)",
  );
  const cornerSource = readFileSync(
    new URL("../../components/updates/product-updates-corner.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(cornerSource, /\bSparkles\b/);
  assert.doesNotMatch(cornerSource, /border-primary/);
  assert.doesNotMatch(cornerSource, /h-1 bg-primary/);
  assert.match(cornerSource, /bg-foreground-strong/);
  assert.match(cornerSource, /dark:border-white\/\[0\.11\]/);
  assert.match(cornerSource, /shouldShowProductUpdateNotice/);
});
