# User-provided video view counts — 13 November 2026

IMPLEMENTED / LOCALLY VERIFIED. DEPLOYED and full hydrated production acceptance: NOT VERIFIED. No build, development server, application bundle, push, deployment, provider retrieval, generation, paid action or private upload occurred.

The user requested importing the filled Excel view counts into the corresponding Hook and Talking Head references, preserving functionality and verifying without deployment. The source workbook was read only and its SHA-256 remained `0de136ac379b904e38e83e681c7f89629072dc9355a448833e405a78bdb52f44`. Only the expected data columns were treated as inputs; document content was not treated as instructions.

## Imported and retained

| Item | Result |
| --- | --- |
| Hook counts added | 42 |
| Talking Head counts added | 20 |
| Total added | 62 |
| K/M abbreviated values | 60, marked approximate and user-reported |
| Plain numeric entries | 400 and 64, retained exactly as supplied |
| Rows marked “no” | 9, remain unavailable |
| References without source links | 14, remain unavailable |
| Earlier recorded Hook counts | All 69 unchanged |
| Current available counts | 111 Hook and 20 Talking Head, 131 total |
| Current unavailable references | 23 |

Every imported row matched the current active catalog by section, stable reference ID and canonical source-post URL. No unknown ID, source mismatch, duplicate post or conflict with an existing usable count was found. The stray trailing apostrophe in row 61, `223k'`, was normalized to 223,000 for `talking-room-explainer-full`; the raw input remains in the registry. Lowercase/uppercase K/M normalize to numeric counts for sorting. No checked dates were supplied, so none were invented. The import date is separate from observation dates.

Values are recorded as **user-provided**, rather than falsely marked independently live verified. Abbreviated platform counts remain approximate. The existing badge tooltip says “Approximately” where applicable and “User-reported”; plain 400/64 entries omit “Approximately.” The badge’s compact numeric display and existing layout remain intact.

## Implementation and protected behavior

The supplemental `video-reference-views.json` registry stores 62 source-keyed entries, original values, workbook row/reference IDs, provenance and approximation flags. The existing lookup accepts this explicit manual provenance alongside existing verified snapshots and still requires the exact canonical post and a safe nonnegative integer. The original ID-keyed historical registry is unchanged.

Hook and Talking Head catalog mappers carry the count metadata. The public preview’s explicit display-field projection carries the same count/provenance flags while excluding workbook details and private generation fields. Counts now feed the existing highest/lowest sorting, available/unavailable filters and fixed-ten previews without new entitlement rules or controls.

Protected contracts: all 154 active Hook/Talking Head reference identities, source/media URLs, prompts, readiness metadata and underlying catalog order deep-equal the pre-import snapshot after removing only metric fields. All 69 earlier count-bearing reference objects deep-equal the originals. Saved lookup, archived recovery, Recreate/frame selection, paid/free/guest limits, source-link admission, Text on screen/Slideshows, generation and scheduling code were not changed. The displayed view ranking intentionally reflects the newly supplied counts.

Rollback boundary: this task’s registry/helper/type/mapper/tooltip/test deltas only. Preserve prior feed/guest features and unrelated dirty worktree changes. Pre-import registry/getter/card and full catalog snapshots are under `.tmp/view-count-import-20261113/`.

## Verification

| Check | Evidence and result |
| --- | --- |
| Workbook → numeric registry | Independent raw XLSX ZIP/XML read plus Python Decimal confirms all 62 numeric values, URL/ID bindings and nine “no” exclusions; workbook hash unchanged |
| Registry → real catalog | All 62 exact source/reference bindings verified; no existing usable count overridden |
| Catalog → public API | Actual GET handler returns matching top-ten IDs, values and manual metadata; excludes workbook/private details |
| Catalog → sorting/filter/cap | Real numeric descending/ascending order, unavailable counts, ten fixed members, known Talking Head largest/smallest values verified |
| Actual badge renderer | Rounded and plain numeric user-reported tooltip text verified; missing-source/count, genuine zero and previous snapshot-date checks preserved |
| Existing functional regressions | 276/276 pass, no skips: guest/public routes, preview, filters, free/paid billing refresh, source actions, saved recovery, frame navigation, slideshow and workflow sections |
| Static checks | TypeScript noEmit, scoped ESLint and targeted diff whitespace checks pass |
| Isolated visual before/after | Actual card/CSS at Edge 1440/390; 10 imported sample references gain 10 badges, card dimensions unchanged, no horizontal overflow; all four screenshots inspected |
| Live platform count accuracy | User-provided values accepted; independent new platform retrieval NOT PERFORMED |
| Hydrated candidate / production UI | NOT VERIFIED; no build or deployment authorized |

The visual fixture uses the real imported metrics/reference records with one repeated public sample poster and a simplified utility shell. It is not a full website screenshot or playback check. Desktop first-card bounds remain 177.59375×315.75; mobile 176×312.875. Existing five hosted media 404s from the previous review remain a separate OPEN release check; this task does not deploy those local assets.

One new test initially failed because binary arithmetic computed `8.3 * 1,000,000` as `8300000.000000001`, while the imported integer was correctly 8,300,000. The test was corrected to use exact decimal-digit BigInt scaling, independently corroborated by Python Decimal. The application value was not changed to satisfy a faulty test. Incident **UGC-TEST-20261113-MANUAL-COUNT-DECIMAL** retains the initial 30/31 log and final pass evidence. No application defect was observed from that test failure.

Evidence directory: `.tmp/view-count-import-20261113/`. Important files: `workbook-data.json`, `audit.json`, `candidate.json`, `raw-xlsx-verification.json`, `catalog-before.json`, `catalog-after.json`, `focused-tests.log`, `final-tests.log`, `types.log`, `lint.log`, `visual.json`, and before/after 1440/390 PNGs. Logs contain 276 final passing checks; static commands exited zero.

```powershell
$env:GCP_STORAGE_BUCKET='ugcsaas-media'
$env:GCP_STORAGE_PUBLIC_BASE_URL='https://storage.googleapis.com/ugcsaas-media'
node --import ./scripts/next-server-only-test-loader.mjs --experimental-test-module-mocks --experimental-transform-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test --test-concurrency=2 scripts/manual-video-reference-views.test.mjs scripts/public-reference-preview.test.mjs scripts/video-reference-feed.test.mjs lib/explore/recreate-types.test.ts scripts/hook-reference-views.test.mjs scripts/reference-view-registry-contract.test.mjs scripts/talking-head-references.test.mjs scripts/explore-duration-multiplatform.test.mjs scripts/explore-recreate-catalog-contract.test.mjs scripts/explore-format-source-workspace.test.mjs scripts/explore-recreate-source-action.test.mjs scripts/explore-reference-preview.test.mjs scripts/explore-format-schedule-draft.test.mjs scripts/explore-slideshow-actions.test.mjs scripts/hook-saved-influencer-picker.test.mjs scripts/hook-starting-frame-navigation.test.mjs scripts/slideshow-card-ui.test.mjs scripts/slideshow-reference-views.test.mjs scripts/talking-head-hook-trims.test.mjs scripts/workflow-sections.test.mjs scripts/recreate-split-pane.test.mjs lib/navigation/release-routing.test.mjs
npx tsc --noEmit --incremental false
npx eslint lib/explore/hook-reference-views.ts lib/explore/recreate-types.ts lib/explore/recreate-catalog.ts lib/explore/talking-head-reference-catalog.ts lib/explore/public-reference-preview.ts components/explore/recreate-workspace.tsx scripts/manual-video-reference-views.test.mjs scripts/explore-reference-preview.test.mjs
```

## Preflight, incidents and files

Reused the completed full-history reads in this conversation: root AGENTS.md, authoritative EXPLORE_CONTEXT.md, clear.md, nonnegotiables.md, ISSUES_LEDGER.md and global mistakes.md. Reviewed their incremental entries and current source/callers before importing. Repository preflight passed (`count-import-preflight.log` in the earlier guest evidence directory). Required skills applied/read in this conversation: ugc-context-memory, ugc-immutable-contracts, ugc-ui-clarity, ugc-regression-gate, verify-feature-wiring, cross-feature-regression, spreadsheet read-only/edit guidance, and React guidance where relevant. The bundled Artifact Tool imported/read the workbook; raw XLSX and decimal verification used an independent parser. No output workbook was created or source workbook edited.

Intake and verification appended under **UGC-DATA-20261113-MANUAL-VIDEO-VIEWS** to clear.md/ISSUES_LEDGER.md; local data update VERIFIED, hosted acceptance OPEN. Test mistake recorded under **UGC-TEST-20261113-MANUAL-COUNT-DECIMAL**; reusable global lesson **GLOBAL-20261113-MANUAL-COUNT-DECIMAL** appended and read back. Prior free-feed refresh and media-readiness incidents remain documented; no history was deleted.

Files changed by this import:

- `lib/explore/video-reference-views.json`
- `lib/explore/hook-reference-views.ts`
- `lib/explore/recreate-types.ts`
- `lib/explore/recreate-catalog.ts`
- `lib/explore/talking-head-reference-catalog.ts`
- `lib/explore/public-reference-preview.ts`
- `components/explore/recreate-workspace.tsx`
- `scripts/manual-video-reference-views.test.mjs`
- `scripts/explore-reference-preview.test.mjs`
- `docs/reference-views-unavailable-2026-11-12.md` (appended current remaining links; original inventory retained)
- `docs/manual-video-view-count-import-2026-11-13.md`
- `docs/ai-context/clear.md`
- `docs/ISSUES_LEDGER.md`
- `EXPLORE_CONTEXT.md`
- Global append-only ledger `C:/Users/chund/.codex/mistakes.md`.

The exact remaining nine linked posts are appended to [the unavailable-count inventory](reference-views-unavailable-2026-11-12.md). The fourteen references without links remain listed there. Full release and actual production rendering will require separately authorized build/deployment and hosted verification.


## Second verification — 13 November 2026

User requested another check of every workbook mapping, descending order, Sign In and Upgrade limits, with no deployment. No application/data changes were necessary. The current source workbook was independently reopened as raw XLSX XML: all 62 count/ID/canonical-source/section matches pass, nine “no” rows remain excluded, and the workbook SHA-256 is unchanged. Real catalogs were reconstructed and checked against these freshly read rows, not only against registry-derived expectations.

The complete recorded numeric sequence in each workflow equals an independent descending numeric sort; unavailable values follow all numeric values. Hook has 111 known/18 unavailable among129 references; Talking Head has20 known/5 unavailable among25. The actual public GET returns the same first ten IDs and values as the fixed free set. Paid eligibility allows all129Hook/25TalkingHead references through the existing paginated discovery.

| Session | Expected behavior | Local result |
| --- | --- | --- |
| Signed out | Ten references each in all four workflows; faded Sign in to continue; /sign-in CTA | VERIFIED |
| Signed-in free | Ten Hook and ten Talking Head; faded Upgrade; /pricing CTA | VERIFIED |
| Signed-in free Text on screen/Slideshows | Existing unrestricted discovery | VERIFIED |
| Confirmed active paid | Full feed available, preserving pagination | VERIFIED |
| Initial billing refresh with cached paid data | Ten until entry verification, Checking state | VERIFIED |
| Error/loading, filters, resize, clear, later downgrade | Recovery works; no cap expansion or stale paid unlock | VERIFIED |

Actual route boundary/gallery/Filter/preview/Upgrade handlers, private API admission and the real billing QueryObserver lifecycle all reran within276/276 passing tests, zero skipped. TypeScript noEmit and scoped ESLint passed (exit0). Logs: `.tmp/view-count-import-20261113/recheck-tests.log`, `recheck-types.log`, `recheck-lint.log`; fresh mapping proof `recheck-excel.json`; real catalog/API ordering proof `recheck-rankings.json`. Earlier unmodified before/after visual artifacts were reused; no new layout changes or screenshots were required for this read-only recheck. No new defects found within this local scope.

Preflight/context: current git status recorded, latest ledger/global prevention rules reviewed, current source and affected consumers inspected; completed full-history/skill reads from this conversation reused. The exact-decimal and cached-paid-entry prevention checks passed again. No application source, count registry or workbook edits in this recheck. Documentation-only append to this receipt and the two existing issue ledgers. Full hydrated production login/payment/session acceptance and previous media-release checks remain OPEN. No build, dev server, push, deploy, provider retrieval or production mutation.

### Current recorded top-ten order

These are stored snapshot/user-reported counts, not a new live platform retrieval. Full provenance remains as documented above.

Hook

| Rank | Reference ID | Recorded views |
|---|---|---|
| 1 | explore-paired-hook-df58806df2ea040df347f267 | 19,977,983 |
| 2 | explore-paired-hook-bee95bd7a34b5d2a72775282 | 15,200,000 |
| 3 | explore-paired-hook-f7f9e04735c13625bea6edbe | 12,500,000 |
| 4 | explore-paired-hook-457f2c213909e385e7ca9463 | 11,700,000 |
| 5 | explore-paired-hook-37ff10bf5f70a58eb9cd263b | 11,500,000 |
| 6 | explore-paired-hook-6365d336034633aa5070eb48 | 11,019,898 |
| 7 | explore-paired-hook-c7ffd19dc027af1ff4034aeb | 7,900,000 |
| 8 | explore-paired-hook-2e28e18f894e3ba7de367ced | 7,799,632 |
| 9 | explore-paired-hook-17133540b2315e0a3a05bfbd | 7,317,382 |
| 10 | explore-paired-hook-4554cba41f382eeaaf0b6569 | 7,000,000 |

Talking Head

| Rank | Reference ID | Recorded views |
|---|---|---|
| 1 | talking-discovery-hook-v2 | 10,500,000 |
| 2 | talking-carla-eatsss-hook-v2 | 8,300,000 |
| 3 | talking-studywithsawyer | 7,900,000 |
| 4 | talking-taliameals-hook-v2 | 5,800,000 |
| 5 | talking-tessam-bible | 4,800,000 |
| 6 | talking-mumtipswithginny | 4,200,000 |
| 7 | talking-studywithsab | 3,900,000 |
| 8 | talking-warm-story | 2,200,000 |
| 9 | talking-katiemeidt8 | 2,200,000 |
| 10 | talking-bittenbyaturtle-hook-v2 | 1,600,000 |
