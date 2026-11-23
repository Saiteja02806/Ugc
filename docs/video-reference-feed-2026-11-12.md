# Hook and Talking Head reference feed — 12 November 2026

IMPLEMENTED / LOCALLY VERIFIED. DEPLOYED and authenticated full-app acceptance: NOT VERIFIED. No build, development server, bundle, push, deployment, paid retrieval, generation, private upload or production mutation was performed.

The user requested actual source-post views, highest views first, changeable view ordering/filtering, and a maximum ten-piece free preview followed by fade/Upgrade. The user clarified the cap applies only to Hook and Talking Head, required the full history review, chose unavailable counts instead of paid retrieval, and asked for blocked links at completion. Current requirements supersede the earlier unrestricted-browsing decision only for Hook/Talking Head.

## Scope and behavior

- Hook default ordering ranks numeric source-post counts descending across platforms and upload batches. Talking Head applies the same view ordering. Unknown counts stay last for both highest/lowest sorts. New badges remain independently tied to upload batches.
- The existing Filter control offers Highest first / Lowest first and All references / Views available / Views unavailable; existing platform/category filters and Clear remain. Talking Head gains the requested equivalent Filter control. Filter popup scrolling is viewport bounded.
- Badges require a legitimate source-post URL and a finite, safe, nonnegative integer. Genuine zero is displayable; missing/invalid/no-link counts have no badge. Badge tooltip exposes exact count and retrieval date when known. Slideshow badge behavior is retained.
- Catalogue metric joins use the canonical exact source post rather than a potentially reused reference ID. Existing recorded Hook values are preserved. Supplemental verified snapshots have a separate JSON registry, currently empty because no new public metric could be retrieved.
- Free/unpaid discovery is a fixed top-ten set per section, chosen before filters/order. Changing sort, category or grid width cannot rotate through the remaining collection. Hook creator-account switching uses one allowed discovery set across the available catalogue. Paid active Starter/Growth/Startup plans browse all. Free generation passes are not paid browsing entitlement.
- The ten visible pieces remain usable; a noninteractive faded continuation and Upgrade link to /pricing follow. Pending access shows checking; failed access shows Retry rather than asserting the user must upgrade.
- Full catalogue metadata and archived references remain available to existing saved-work resolution. The change limits rendered discovery using the authoritative billing query; it does not introduce a new server-side catalogue-data authorization boundary. Existing source-link and generation admission rules are unchanged.
- Text on screen and Slideshows retain unrestricted browsing and their existing ordering/pagination. No source media, motion prompt, generation pipeline, worker, schedule API or billing policy was changed.

## Retrieval evidence

154 active public references (129 Hook, 25 Talking Head). 69 Hook references match existing source-post view snapshots dated 4 November 2026. 85 references lack usable counts: 71 linked posts plus 14 references without a post link. No Talking Head count was retrieved; those cards truthfully have no badge.

A bounded, public-GET-only pass attempted 140 distinct source URLs. Zero new metrics were retrieved: 64 responses lacked matching JSON metrics and 76 requests failed or timed out. These are not proofs that every post is deleted or universally blocked. No paid provider call occurred. Existing snapshots are dated, not real-time or newly refreshed.

The retrieval script validates the exact TikTok ID / Instagram shortcode before accepting a play/view field. Likes, recommendations, profiles, unrelated posts, login pages and absent metrics cannot become counts. It writes a review candidate only, never updates the active registry automatically. Full missing-count links: [reference-views-unavailable-2026-11-12.md](reference-views-unavailable-2026-11-12.md).

## Local evidence and preserved paths

| Path | Evidence | Status |
|---|---|---|
| Hook free/paid discovery and sort/filter | Actual FormatWorkspace handlers; fixed-ten, resize, filter clear, paid transition, archived/outside-preview preparation | VERIFIED locally |
| Talking Head | Actual component handlers; fixed-ten, highest/lowest, unavailable, clear, preview exact ID, Recreate exact ID, loading/error | VERIFIED locally |
| Shared Filter | Real menu radio/category/clear handlers; sibling filters omit view controls | VERIFIED locally |
| View badges and provenance | Actual card tests for missing/no-link/zero/date; canonical post join; parser negative cases | VERIFIED locally |
| Text on screen / Slideshow | Unrestricted free discovery; existing order, names, selected feedback and source controls; shared pagination | VERIFIED locally |
| Recreate / saved frame | Five critical FormatWorkspace handlers match pre-task snapshots after newline normalization; archived/saved restore and legacy selection tests pass | VERIFIED locally |
| Playback/source links | Existing hover, derivative fallback, reduced-motion, independent preview/Recreate and paid-source tests pass | VERIFIED locally |
| Desktop/mobile layout | Actual Card SSR + actual CSS, simplified utility shell, repeated public sample photo/synthetic metrics, Edge 1440/390px before/after; 10 cards + Upgrade; dimensions unchanged; no overflow | VERIFIED isolated static fixture |
| Full hydrated app / production | No authorized build or release; no authenticated candidate browser session | NOT TESTED / OPEN |
| New current metrics | Public retrieval produced no usable matching metric | OPEN; no fabricated values |

253/253 relevant checks PASS, zero skipped, in `.tmp/reference-feed-20261112/final-tests2.log`. Seven new feature tests also reran successfully after a test-only identifier rename. Initial standalone rerun omitted the repository loader and failed before imports; corrected loader invocation passed. Initial fixture/source-string failures were repaired without weakening application validation. See UGC-TEST-20261112-REFERENCE-FEED-FIXTURES.

Commands used:

```powershell
$env:GCP_STORAGE_BUCKET='ugcsaas-media'
$env:GCP_STORAGE_PUBLIC_BASE_URL='https://storage.googleapis.com/ugcsaas-media'
node --import ./scripts/next-server-only-test-loader.mjs --experimental-test-module-mocks --experimental-transform-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test --test-concurrency=2 scripts/video-reference-feed.test.mjs lib/explore/recreate-types.test.ts scripts/hook-reference-views.test.mjs scripts/reference-view-registry-contract.test.mjs scripts/talking-head-references.test.mjs scripts/explore-duration-multiplatform.test.mjs scripts/explore-recreate-catalog-contract.test.mjs scripts/explore-format-source-workspace.test.mjs scripts/explore-recreate-source-action.test.mjs scripts/explore-reference-preview.test.mjs scripts/explore-format-schedule-draft.test.mjs scripts/explore-slideshow-actions.test.mjs scripts/hook-saved-influencer-picker.test.mjs scripts/hook-starting-frame-navigation.test.mjs scripts/slideshow-card-ui.test.mjs scripts/slideshow-reference-views.test.mjs scripts/talking-head-hook-trims.test.mjs scripts/workflow-sections.test.mjs scripts/recreate-split-pane.test.mjs
npx tsc --noEmit --incremental false
node --experimental-transform-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/retrieve-public-reference-views.mjs .tmp/reference-feed-20261112/catalog.json .tmp/reference-feed-20261112/public-retrieval.json
```

TypeScript noEmit exit 0, empty diagnostics (`final-types.log`). Scoped ESLint over implementation/retrieval/test files exit 0 (`lint-pass.log`). Targeted diff whitespace checks pass. One new test variable named module was renamed to comply with Next lint; no runtime behavior changed. Visual helper runs in-memory TSX evaluation and static SSR, not a browser/application bundle. Its initial sandbox Edge startup failed; outside-sandbox non-build run passed. Before/after screenshots and `visual.json`/`protected-handlers.json` are under `.tmp/reference-feed-20261112/`. Desktop first-card bounds before/after 177.59375×315.75; mobile 176×312.875. Four images were inspected. This is not a full-app or provider-output claim.

## Preflight and limits

Actually read: root AGENTS.md; authoritative root EXPLORE_CONTEXT.md in full; docs/ai-context/clear.md in full; docs/ai-context/nonnegotiables.md in full; global C:/Users/chund/.codex/mistakes.md in full; docs/ISSUES_LEDGER.md (completed full review during final audit); the secondary docs/ai-context/EXPLORE_CONTEXT.md; installed Next route and use-client documentation. `python tools/preflight.py --repo . --task "Hook and Talking Head legitimate source views, descending sort/filter and ten-reference free preview only"` passed discoverability; the agent separately read the sources.

Skills read/applied: ugc-context-memory, ugc-immutable-contracts, ugc-ui-clarity, ugc-regression-gate, verify-feature-wiring, cross-feature-regression, and Vercel react-best-practices. Lessons applied: paid source/browsing entitlement is separate from generation grants; archived discovery exclusions preserve saved resolution; New is batch metadata; unavailable differs from zero; no dated snapshot is called real-time; evidence snapshots use .snapshot extensions; no unauthorized build/release.

Incidents: UGC-UI-20261112-VIDEO-REFERENCE-FEED implementation locally verified, hosted/current metrics OPEN. UGC-TEST-20261112-REFERENCE-FEED-FIXTURES corrected locally; global lesson GLOBAL-20261112-REFERENCE-FEED-FIXTURES appended/read back. History remains append-only. Other previously open prompt/provider/scheduling issues were not changed.

Rollback boundary: only the deltas in the files listed below. Preserve pre-existing worktree changes. Ten initial source/test snapshots exist under .tmp/reference-feed-20261112/before; do not restore entire dirty files from Git HEAD. No dependency, migration, configuration or worker change is part of this task.

The next acceptance step after separate build/deployment authorization is a real production free account and paid account through Hook/Talking Head sort/filter/Upgrade, saved reference recovery, and unchanged Text on screen/Slideshows. Current post counts need an accessible source or user-supplied verification; blocked/unavailable retrieval is explicitly allowed by the user.

## Every project file changed by this task

- `components/explore/format-workspace.tsx`
- `components/explore/recreate-workspace.tsx`
- `components/explore/talking-head-references.tsx`
- `components/explore/reference-feed-upgrade.tsx`
- `components/explore/reference-feed-upgrade.module.css`
- `lib/explore/recreate-types.ts`
- `lib/explore/video-reference-feed.ts`
- `lib/explore/public-video-views.ts`
- `lib/explore/hook-reference-views.ts`
- `lib/explore/video-reference-views.json`
- `lib/explore/recreate-catalog.ts`
- `lib/explore/talking-head-reference-catalog.ts`
- `scripts/retrieve-public-reference-views.mjs`
- `scripts/video-reference-feed.test.mjs`
- `scripts/hook-reference-views.test.mjs`
- `scripts/explore-duration-multiplatform.test.mjs`
- `scripts/talking-head-references.test.mjs`
- `scripts/explore-recreate-catalog-contract.test.mjs`
- `scripts/explore-format-source-workspace.test.mjs`
- `scripts/explore-recreate-source-action.test.mjs`
- `scripts/explore-reference-preview.test.mjs`
- `scripts/hook-saved-influencer-picker.test.mjs`
- `scripts/slideshow-card-ui.test.mjs`
- `scripts/slideshow-reference-views.test.mjs`
- `EXPLORE_CONTEXT.md`
- `docs/ai-context/clear.md`
- `docs/ISSUES_LEDGER.md`
- `docs/reference-views-unavailable-2026-11-12.md`
- `docs/video-reference-feed-2026-11-12.md`

Global append-only memory: `C:/Users/chund/.codex/mistakes.md`. Task-owned ignored evidence/helper files are under `.tmp/reference-feed-20261112/`.
