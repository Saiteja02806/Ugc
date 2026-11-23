# Three-block loading indicator correction — 13 November 2026

The recording shows the Opening page indicator move once and then freeze while navigation remains pending. The destination appears near the end. The shared SVG reproduced the freeze in an isolated Edge browser. Changing its animation IDs restored the complete shuffle.

## Scope and cause

`components/ui/blocks-spinner.tsx` now produces alphanumeric SMIL syncbase IDs with a literal step separator. Hyphens in the previous IDs prevented the chained steps from advancing in the tested browser. The separator also avoids ambiguous concatenation of instance IDs with numeric animation steps. All three rectangles, coordinates, timing, size, color, accessibility attributes, caller props and reduced-motion CSS are unchanged.

The component has 88 component-file callers, including Explore link feedback, navigation status, generation buttons, starting-frame loading and other workspaces. No caller, fetch, navigation recovery, generation or backend logic was changed. Rollback boundary is the ID expression and explanatory comment only, preserving the pre-existing uncommitted spinner migration.

## Files changed in this task

- `components/ui/blocks-spinner.tsx` — safe animation IDs.
- `scripts/blocks-spinner.browser.cjs` — no-build browser regression against the real component-rendered SVG and existing global CSS.
- `docs/ISSUES_LEDGER.md` — intake and verification.
- `docs/ai-context/clear.md` — intake, confirmed cause and verification.
- `EXPLORE_CONTEXT.md` — animation prevention note.
- `docs/blocks-spinner-stall-2026-11-13.md` — this receipt.
- Global ledger `C:/Users/chund/.codex/mistakes.md` — reusable lesson, linked to the project incident.

All existing unrelated worktree edits are retained. No dependency/configuration/API/schema changes.

## Verification

- Before fix: actual rendered SVG in Edge advanced the first block then stayed frozen during a 3.5-second observation. Evidence `.tmp/spinner-stall-20261113/before-samples.json` and the supplied recording crops.
- Controlled candidate with safe IDs advanced all three blocks. Evidence `candidate-samples.json` in the same directory.
- `node scripts/blocks-spinner.browser.cjs` — five grouped checks PASS. 49 concurrent instances have unique safe IDs; all three blocks continue across more than two full loops; delayed insertion and removal/remount work; reduced motion shows the static fallback; desktop/mobile fixture has no horizontal overflow.
- Browser launch failed inside the Windows sandbox. The same isolated local test passed outside the sandbox. No account or network service was involved. The test evaluates TSX in memory and renders SVG without an application build or bundle.
- 117/117 tests PASS using `node --import ./scripts/next-server-only-test-loader.mjs --experimental-test-module-mocks --experimental-transform-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test scripts/explore-navigation-ui.test.mjs scripts/explore-intent-prefetch.test.mjs scripts/generate-button-ui.test.mjs scripts/hook-starting-frame-ui.test.mjs scripts/workflow-sections.test.mjs`.
- `node node_modules/eslint/bin/eslint.js components/ui/blocks-spinner.tsx scripts/blocks-spinner.browser.cjs` — PASS.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false` — PASS.
- Scoped whitespace diff check — PASS.
- Inspected real-time phase screenshots and 390px mobile fixture. Evidence `.tmp/spinner-stall-20261113/phase-0.png`, `phase-1.png`, `mobile.png`, `reduced-motion.png` and `verification.json`. These are isolated presentation fixtures, not screenshots of the fully hydrated application.

## Protected behavior and evidence limits

| Behavior | Status |
| --- | --- |
| Three-block shuffle, repeated loops and concurrent instances | VERIFIED in Edge browser fixture |
| Reduced-motion static fallback, dimensions and aria-hidden | VERIFIED in browser fixture |
| Explore link pending/completed feedback, destinations and cancellation | VERIFIED in existing local component tests |
| Starting-frame UI, generation button and Create/Demo/Schedule contracts | VERIFIED in relevant local tests |
| Existing API requests, generation prompts/models/voice and backend behavior | Unchanged by this patch; no new backend verification claimed |
| Original Comet browser, full React hydration and hosted navigation | NOT TESTED; OPEN |
| Page-loading speed / development compilation delay | Not changed or claimed fixed |

Preflight sources consulted include the supplied/project AGENTS rules, existing conversation context review, current relevant EXPLORE_CONTEXT and clear.md history (especially UGC-UI-20261110-BLOCKS-SPINNER), nonnegotiables, issue ledger and global mistake ledger. Skills read: ugc-context-memory, ugc-immutable-contracts, ugc-ui-clarity, ugc-regression-gate, verify-feature-wiring and cross-feature-regression. Bundled Next use-client and CSS guides consulted. `python tools/preflight.py --repo . --task ...` confirmed required files are available; it is not itself proof of a fresh full historical-document review.

Incident UGC-UI-20261113-BLOCKS-SPINNER-STALL is implemented and locally verified; hosted acceptance stays OPEN. No build, development server, deployment, push, paid generation, upload or production mutation was performed.
