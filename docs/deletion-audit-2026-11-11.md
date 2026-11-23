# Pending deletion audit — 11 November 2026

Verdict: the screenshot is a genuine Git deletion count, mostly replacement work. It is not evidence that 5,280 lines of application functionality were lost. However, the pending batch contains two reproduced functional regressions and one render-consumer mismatch. Do not approve the entire batch for release from this review.

## Scope and baseline

- Initial tracked snapshot: HEAD `4bd20932503e3cab343aec185173ebf95355560c`; 269 modified tracked files, +6,243 / -5,280. No staged changes or deleted tracked files at intake. 58 untracked files at intake; those additions contribute to desktop totals differently from plain `git diff`. The screenshot's +11,323 is not the tracked-only insertion count.
- Another process changed files during this review: later tracked snapshot reached 271 files, +6,288 / -5,297, including this audit's append-only ledger additions. The extra 17 deletions were not made by this audit. All source findings concern the inspected snapshots, not future edits. Final per-file inventory and important source hashes are in `output/deletion-audit-2026-11-11/`.
- Audit boundary: inspect pending deletions/replacements, dependent callers and tests, and production website deployment identity. No application correction, rollback, staging, commit, push, build, render, migration, provider call, or deployment was performed. Existing changes preserved.

## Where the original 5,280 deleted lines went

| Group | Deleted | Added | Meaning |
| --- | ---: | ---: | --- |
| Launch promotional video source | 3,222 | 1,511 | Large storyboard/timeline replacement; 36s becomes 27s |
| Reference JSON | 1,009 | 1,141 | Prompt, transcript, review and reference-record replacements |
| Application and other source/config | 740 | 1,424 | Shared spinner replacement plus functional edits |
| Tests | 177 | 1,440 | Revised and expanded assertions/fixtures |
| Blog copy | 131 | 146 | Pricing/trial wording replacements |
| Documentation | 1 | 581 | Primarily additions |
| Total | 5,280 | 6,243 | Tracked snapshot at intake |

Git counts replaced lines as both deleted and added. The promo alone is 61% of deletions and contracts from 4,385 to 2,674 lines, a net reduction of 1,711. Its exported composition and top-level named helpers remain; its internal storyboard is materially different. It is not an application generation/API/worker deletion. Imports found only in Remotion entrypoints, not app/components. No tracked file is removed outright.

Reference checks: no removed `id`/`referenceId` values detected in changed JSON; no removed dictionary keys detected in the three main motion-plan files, middle-frame catalog, or Talking Head transcript/review objects. Main motion-plan entry counts remain 32/33/41 and middle-frame count remains 21. That checks record retention, not source-video accuracy. Gallery exclusions are real: three existing reference IDs were added to exclusion lists, while their records remain. The new notbeen3 release is pending, so tests expecting 126 active Hooks currently observe 121. Historical lookup checks in the release test execute before its later count failure; no claim of complete archive/output acceptance.

## Confirmed regressions

1. **P1 — Email authentication loses the explicit service-account option.** `lib/auth/email-service.ts:20` spreads raw `client_email`/`private_key` fields into `new GoogleAuth`, replacing the previous `{ credentials }` option. The helper returns raw fields, while the installed SDK constructor reads `opts.credentials`. A synthetic probe uses the real SDK constructor and stops before network activity: HEAD receives the supplied identity; worktree does not. Verification and password-reset link creation share this path. ADC fallback/live delivery is untested; explicit service-account environments are at risk. OPEN: preserve caching while restoring the correct credentials boundary, then test both email kinds.

2. **P1 — Partial slideshow uploads drop later successful images.** `components/explore/format-slideshow-editor.tsx:515` only advances through truthy settled images. A failed slot never advances, and the old final append of successful results was removed. The actual extracted HEAD/worktree upload handlers and actual sequence helper were executed with synthetic conversion/upload infrastructure. Three images, first fails: HEAD attaches images 1/2; worktree attaches none but reports “2 images added.” Middle fails: HEAD attaches 0/2; worktree attaches only 0 but still reports two. All-success works in both. OPEN: preserve successful files after holes, order and truthful counts; check first/middle/last failure, stale changes, replacement, reload and save.

3. **P2 — Promo render script requests a frame outside the shortened composition.** `remotion/VidmakeLaunchPromo.tsx:19` exports 810 frames, valid indices 0–809; `scripts/render-vidmake-launch.mjs:38` still requests frame 870. The script renders milestones before its movie output. Source contract fails; actual rendering was not run. OPEN: align dependent milestones with the accepted storyboard/duration before an authorized render. Whether removing the older slideshow/storyboard beats was intended cannot be established from Git; do not blindly restore the entire file.

Reproduction harness and JSON: `output/deletion-audit-2026-11-11/reproduce.mjs`, `reproduction.json`. These use synthetic inputs, not customer media or credentials. No source files were edited to reproduce failures.

## Other intentional-looking removals and limits

The free pricing-plan entry, trial pill, trial copy and an onboarding-trial grant are explicitly removed or disabled by pending changes. The existing ledger records a paid-only user decision under UGC-BILL-20261112-PAID-ONLY; that is historical provenance, not a new instruction from an attached document or an independently verified approval transcript. The dated migration is pending locally and was not applied or inspected against a live database. Existing trial enforcement code remains. Full reference browsing is expanded by removing ProReferenceGate; source-profile access and generation billing remain separately gated in inspected callers. These are product changes, not harmless formatting. New untracked helpers (BlocksSpinner, subscription snapshot, schedule-ack and reference JSON) must accompany their importing source in any later release.

## Deployment verified read-only

Vercel `get_project`, `list_deployments`, and `get_deployment(idOrUrl="www.getugcpilot.com", withGitRepoInfo="true")` show:

- Website project `ugc`, production deployment `dpl_CGmxmNnBhE6oEhY246FgtPpJKvbS`, state READY, Git SHA `4bd20932503e3cab343aec185173ebf95355560c` on main.
- Aliases include www.getugcpilot.com, getugcpilot.com, vidmake.io and www.vidmake.io.
- This SHA equals local HEAD. The pending worktree changes, including the reproduced regressions, are not part of that website deployment.
- The immediately preceding production release at 1c42c8e3 failed; the later 4bd20932 deployment is READY. READY is deployment status, not proof of every authenticated workflow.
- Worker revision, live database migration state, authenticated frontend behavior and generated output quality were NOT VERIFIED. No MCP build/deploy or project setting change.

Inspection link: https://vercel.com/ugcpilot/ugc/CGmxmNnBhE6oEhY246FgtPpJKvbS

## Verification results and limits

- Git status/diff/stat/numstat/log, deleted-file check, changed-JSON identity/key/entry checks and caller searches: executed.
- Targeted pricing/subscription/trial, slideshow editor/conversion, pending scheduling, finishing and clip-draft checks: **201/201 PASS**, observed test output. Command used direct node test execution, loader and experimental types/module mocks with concurrency 2; no npm lifecycle/build hook.
- Exact files in that 201-test run: lib/pricing/{plans.test.ts,plan-action.test.ts,pricing-actions-render.test.mjs}; lib/billing/{subscription-snapshot.test.ts,free-trial-policy.test.ts,free-trial-schema-contract.test.ts}; scripts/{slideshow-image-fit.test.mjs,explore-slideshow-editor.test.mjs,explore-pending-schedule-ui.test.mjs,workflow-finishing-ui.test.mjs}; lib/explore/clip-draft.test.mjs.
- Additional reference/prompt/auth/preparation suite: **96 PASS / 12 FAIL / 108 total**, exit 1; durable log `output/deletion-audit-2026-11-11/reference-tests.log`. Includes hook-keyframe-motion, hook-keyframe-prompt-preview, hook-motion-rewrite-contract, slideshow-preparation, hook-reference-release, talking-head-references, email-auth and auth-email-latency. Failures include current 121-versus-126 gallery assertions and prompt wording/timing/WHAT expectations. They are OPEN compatibility/fidelity checks, not all proven application regressions. No baseline execution of that entire suite was performed. Do not weaken tests without checking source footage and current product decisions.
- An earlier broader reference attempt failed before tests with VirtualAlloc memory allocation failure; bounded serial execution above completed. This is a resource failure, not proof of application correctness.
- Whole-app `node node_modules/typescript/bin/tsc --noEmit --incremental false`: ran and emitted no diagnostics. This is a non-build static check and does not catch the reproduced behavior failures.
- Synthetic differential probes: auth credentials and partial uploads fail in worktree and pass in HEAD; promo frame-range mismatch source-confirmed.
- Browser screenshots/interactions, real email delivery, durable live scheduling/provider publication, actual prompt fidelity and new promo render: **NOT TESTED**. No new application change is claimed implemented/fixed/deployed.

## Sources and preservation receipt

Read the user-supplied AGENTS instructions, global mistake ledger, relevant sections of EXPLORE_CONTEXT.md, docs/ai-context/clear.md, docs/ISSUES_LEDGER.md and protected nonnegotiables. The large context/incident files were inspected in relevant sections, not claimed fully read. No application-code edit was made.

Skills read/applied: ugc-context-memory, ugc-immutable-contracts, verify-feature-wiring, cross-feature-regression, ugc-regression-gate, vercel deployments-cicd and vercel-cost-guardian (read-only package/deployment review; no cost/savings claim). No dependency, lockfile, build script, production setting or deployment trigger modified by this audit. Existing package change adds a test; other test scripts can invoke worker builds, so this audit used direct commands.

Documentation changed by this audit: docs/ISSUES_LEDGER.md and docs/ai-context/clear.md (append-only intake and findings); this report. Required reusable lessons appended to C:/Users/chund/.codex/mistakes.md. Evidence artifacts are in output/deletion-audit-2026-11-11/. Application source/config/migrations/media were preserved.

Incident IDs: UGC-AUDIT-20261111-DELETION-5280, UGC-AUDIT-20261111-AUTH-CREDENTIAL-REGRESSION, UGC-AUDIT-20261111-UPLOAD-PARTIAL-LOSS, UGC-AUDIT-20261111-PROMO-RENDER-RANGE. All correction/acceptance checks remain OPEN. Rollback boundary: repair or revert only the specific failing hunks after reviewing concurrent changes; avoid resetting the whole batch.
