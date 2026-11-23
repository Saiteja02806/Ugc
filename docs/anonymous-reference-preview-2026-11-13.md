# Signed-out workflow reference preview — 13 November 2026

IMPLEMENTED / LOCALLY VERIFIED. DEPLOYED and full hydrated/production acceptance: NOT VERIFIED. No build, development server, application bundle, push, deployment, generation, paid retrieval, private upload or production mutation occurred.

The user explicitly confirmed ten references in each of all four workflows for signed-out visitors. This extends the earlier signed-in feed work; signed-in free limits still apply only to Hook and Talking Head. Signed-in Text on screen and Slideshows retain their existing unrestricted browsing.

## Implemented scope and boundaries

- Exact Hook, Talking Head + Demo, Text on screen and Slideshow routes show a guest reference gallery once authentication resolves signed-out. The existing public Explore workflow links enter those routes without an initial sign-in redirect.
- Each gallery displays a fixed maximum ten references, then the existing fade treatment with **Sign in to continue** and a **Sign in** button. Preview opens the exact selected video/slideshow; categories and Hook/Talking Head view filters operate within that fixed set. Clear restores the same membership.
- A separate public GET endpoint selects ten published, active references server-side. Pagination, offset, sort and category parameters cannot rotate through other references. It excludes retired/archived/private creator records and explicitly projects display fields, omitting prompts, source digests, starting-frame metadata, paired audio and nested generation URLs. Published media/post provenance is public preview data; original-post UI actions still ask guests to sign in.
- Guest Recreate/source actions use the existing /sign-in flow. No generation or private draft workspace mounts for guests. Existing sign-in success routing remains /explore (or the existing purchase-intent destination); this change does not silently start a generation or retain a pending Recreate operation.
- While authentication is loading, existing AuthGuard behavior remains. Signed-in users retain the original email/profile onboarding guard and full existing workspace. Private/nested routes, full authenticated catalog APIs, saved work, generation, scheduling, and paid original-post controls retain their guards. New guest source links take precedence even if stale paid subscription data is cached.
- The guest gallery loads dynamically only when needed. No dependencies, schema, migrations, billing policy, workers, global styles, proxy rules, or auth-provider configuration changed.

Minimal rollback boundary: only this task's deltas in the files below. The worktree contains substantial pre-existing changes; do not restore entire files from HEAD. Before snapshots of the shared card and route boundary are under `.tmp/anonymous-reference-preview-20261112/`.

## Preflight actually performed

Reused the completed full-history review from the preceding work in this conversation: root AGENTS.md, authoritative root EXPLORE_CONTEXT.md, docs/ai-context/clear.md, docs/ai-context/nonnegotiables.md, docs/ISSUES_LEDGER.md, global C:/Users/chund/.codex/mistakes.md, and secondary docs/ai-context/EXPLORE_CONTEXT.md. Reviewed latest ledger/context append entries, current route/auth/catalog/preview callers, sign-in purchase-intent routing, workflow preload and billing query enablement. Read installed Next route-handler documentation. `python tools/preflight.py --repo . --task "Signed-out public reference previews, ten per workflow, fade Sign in to continue; preserve authenticated access and existing feed limits"` passed discoverability.

Skills applied: ugc-context-memory, ugc-immutable-contracts, ugc-ui-clarity, ugc-regression-gate, verify-feature-wiring, cross-feature-regression, Vercel react-best-practices. Required skills were read in this conversation; relevant procedures were refreshed during this extension. Preserved lessons: public discovery and saved-work resolution are separate; no anonymous private-media queries; authentication loading must not be treated as signed-out; browser controls do not authorize generation; local fixtures do not prove hosted acceptance.

## Evidence

| Path/invariant | Evidence | Status |
| --- | --- | --- |
| Four public workflow routes | Actual WorkspaceRouteBoundary evaluated with signed-out, loading, signed-in and private-route variants; exact route allowlist | VERIFIED locally |
| UI query → endpoint → catalog → rendered IDs | Actual client fetch/query function invokes actual GET handler and real published catalogs, then actual gallery handlers consume exact IDs | VERIFIED locally with isolated React/network transport |
| Ten fixed references / privacy projection | Real catalogs yield ten each; offset/category/sort query attempts return identical records; archived/private inputs excluded; private fields absent | VERIFIED locally |
| Full private catalog admission | Existing real route handlers reject anonymous auth before reading full catalog (auth infrastructure stub) | VERIFIED locally; real provider auth NOT TESTED |
| Preview/filter/clear/retry | Actual gallery handlers preserve selected ID, close correctly, sort within fixed set, clear, and show loading/error recovery without a misleading sign-in gate | VERIFIED locally |
| Guest source action | Actual source action yields /sign-in even with stale paid query fixture | VERIFIED locally |
| Signed-in feed and existing actions | Existing free/paid, saved-selection, source-action, preview, archived lookup, slideshow, workflow section and route tests pass | VERIFIED locally |
| Desktop/mobile | Actual gallery/card SSR and actual CSS, simplified utility shell, repeated public sample photo/synthetic metrics: Edge 1440/390, ten cards, sign-in gate, all Recreate links /sign-in, no horizontal overflow; both screenshots inspected | VERIFIED isolated static fixture |
| Signed-out browser → sign-in → authenticated production workspace; real media playback; account transitions | Requires authorized candidate release and production session | NOT TESTED / OPEN |
| Generation/provider output and scheduled publishing | No execution changes; no paid/live operation requested | NOT TESTED; unchanged source scope |

Combined final regression command passed **268/268**, no skips, in `.tmp/anonymous-reference-preview-20261112/final-tests.log`. One additional guest source-action regression was then added; final guest suite passed **8/8** in `tests-final.log`. That is 269 distinct passing checks (the guest suite overlaps the combined run). `npx tsc --noEmit --incremental false` exit 0 (`types-final.log`). Scoped `npx eslint` exit 0 (`lint.log`). Targeted `git diff --check` passed; LF/CRLF advisories are not whitespace failures.

```powershell
$env:GCP_STORAGE_BUCKET='ugcsaas-media'
$env:GCP_STORAGE_PUBLIC_BASE_URL='https://storage.googleapis.com/ugcsaas-media'
node --import ./scripts/next-server-only-test-loader.mjs --experimental-test-module-mocks --experimental-transform-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test --test-concurrency=2 scripts/public-reference-preview.test.mjs scripts/video-reference-feed.test.mjs lib/explore/recreate-types.test.ts scripts/hook-reference-views.test.mjs scripts/reference-view-registry-contract.test.mjs scripts/talking-head-references.test.mjs scripts/explore-duration-multiplatform.test.mjs scripts/explore-recreate-catalog-contract.test.mjs scripts/explore-format-source-workspace.test.mjs scripts/explore-recreate-source-action.test.mjs scripts/explore-reference-preview.test.mjs scripts/explore-format-schedule-draft.test.mjs scripts/explore-slideshow-actions.test.mjs scripts/hook-saved-influencer-picker.test.mjs scripts/hook-starting-frame-navigation.test.mjs scripts/slideshow-card-ui.test.mjs scripts/slideshow-reference-views.test.mjs scripts/talking-head-hook-trims.test.mjs scripts/workflow-sections.test.mjs scripts/recreate-split-pane.test.mjs lib/navigation/release-routing.test.mjs
npx tsc --noEmit --incremental false
npx eslint components/layout/workspace-route-boundary.tsx components/explore/public-reference-gallery.tsx components/explore/recreate-workspace.tsx lib/explore/public-reference-preview.ts app/api/explore/public-reference-preview/route.ts
```

Visual evidence: `.tmp/anonymous-reference-preview-20261112/guest-1440.png`, `guest-390.png`, `visual.json`. Initial sandbox Edge launch failed; the same non-build isolated screenshot fixture succeeded outside the sandbox. These are static fixtures, not hydrated website screenshots. No prior anonymous gallery existed: the before baseline was an auth redirect, confirmed in the original boundary snapshot. Shared card deltas were compared against the pre-extension snapshot; only optional guest sign-in plumbing changed. A same-page approved before/after hydrated baseline remains unavailable without a candidate build/release.

Incident intake and local verification: **UGC-UI-20261112-ANONYMOUS-REFERENCE-PREVIEW**, appended to clear.md and ISSUES_LEDGER.md; hosted acceptance stays OPEN. No new application defect was found during this extension. Earlier unavailable-count evidence is unchanged: [reference-views-unavailable-2026-11-12.md](reference-views-unavailable-2026-11-12.md). Missing public metrics are not fabricated or called freshly verified.

## Every file changed by this extension

- `app/api/explore/public-reference-preview/route.ts`
- `lib/explore/public-reference-preview.ts`
- `components/explore/public-reference-gallery.tsx`
- `components/layout/workspace-route-boundary.tsx`
- `components/explore/recreate-workspace.tsx`
- `scripts/public-reference-preview.test.mjs`
- `EXPLORE_CONTEXT.md`
- `docs/ai-context/clear.md`
- `docs/ISSUES_LEDGER.md`
- `docs/anonymous-reference-preview-2026-11-13.md`

Task-owned ignored snapshots, test logs and visual helper/artifacts are under `.tmp/anonymous-reference-preview-20261112/`. Previous feed changes remain listed in [video-reference-feed-2026-11-12.md](video-reference-feed-2026-11-12.md).
