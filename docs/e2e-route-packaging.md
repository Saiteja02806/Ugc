# Local QA routes and the Vercel website

The website's Vercel source upload excludes `/app/e2e/`. Reviewers and browser tests can still use the original paths in a local development checkout. All the pages and handlers checked below already reject production-mode requests, including on hosted previews. Existing authentication flags, test tokens and loopback checks still apply. A raw local Next.js build uses a full checkout; the upload exclusion applies when Vercel prepares its build inputs.

The November 8 production build listed 13 pages and four handlers. The working tree also contains an audio-library page. The following is evidence of use in code and review records, not visitor telemetry. Paths in the table are relative to `/e2e/`.

| Page or handler | Test or reviewer evidence |
| --- | --- |
| `explore-format-preview` | Explore format and workflow-responsive browser checks; editor and reference review notes. |
| `explore-format-preview/final-video`, `explore-format-preview/music-audio` | Requested by the format preview page and music-choice fixture, respectively. Both serve local media. |
| `hook-keyframe-preview`, `hook-keyframe-preview/scene` | Hook recreation layout and person-picker browser harnesses use the preview and its scene URL. Some harnesses import the fixture directly. |
| `hook-keyframe-preview/source` | Used by the local starting-frame runtime. The source tests exercise loopback, catalogue identity, and production rejection. |
| `trending-feed-preview` | Post/feed interaction script and local screenshot audit. |
| `trending-walkthrough-preview` | Trending creative-card source contract inspects this page; review notes also identify it. |
| `onboarding-preview` | Onboarding screenshot capture script. |
| `carousel-slide-image-preview` | Local screenshot audit and slide-upload review; a production smoke check expects HTTP 404. |
| `explore-schedule-inline-preview` | Inline scheduling review and local verification/screenshot scripts. |
| `video-failure-preview`, `workflow-feedback-preview` | Local screenshot audit covers both. The video-failure UI test also reads the first page directly. |
| `avatar-preview`, `avatars`, `edit-render`, `editor-preview` | Local avatar asset review, authenticated test seeding, or editor visual fixtures. No direct URL caller was identified in the searched tests or reviewer scripts. These fixtures are retained. |
| `audio-library-preview` (local addition) | Audio-library capture and blocks-spinner review scripts. |

Only two report paths were excluded. The carousel evidence JSON is cited by historical reports and the PDF is an internal benchmark. No application, worker or website build consumer of either file was found. Both remain in Git for local review.

The website postbuild check reads Next's app-paths manifest to reject any packaged `/e2e/` entry. It still validates both production Hook API traces and validates the QA source trace for full local builds. When a build is authorized, check the actual Vercel route list, the Hook trace verification, a normal application route, and an expected 404 for an old fixture URL.

## Verification receipt — 16 November 2026

Compared 6,615 repository inputs using the installed ignore matcher. The new rules change inclusion only for 29 QA source files and the two reports (14,227,518 bytes). All 422 other app route entries retain their prior inclusion status.

The selected trace, local starting-frame, video-failure, creative-card and account-isolation suites ran 69 tests. 68 passed. The account-isolation test still expects the former authentication expression, while the existing workspace-boundary edits use a guest-preview condition. This patch changes neither file. That auth regression remains OPEN.

Scoped ESLint, diff whitespace checks and TypeScript `--noEmit --incremental false` passed. The trace tests cover leaked QA routes, missing required production API traces, local QA trace requirements, packaged preview inputs, and missing/unrelated media.

Preflight used AGENTS.md, EXPLORE_CONTEXT.md, CAROUSEL_CONTEXT.md, clear.md, nonnegotiables.md, the issue/global ledgers, the context-memory, immutable-contracts, regression-gate, cross-feature-regression and Vercel cost skills, and installed Next documentation/source. `tools/preflight.py` passed.

Changed files are .vercelignore, scripts/check-hook-public-traces.mjs, its test, this inventory, and append-only context/ledger notes. Existing source edits were retained. The earlier preview-media regex change in the trace checker was already present before this patch.

No build, local dev compilation, browser run, deployment or hosted modification was performed. Emitted build output and cost savings remain unverified. Rollback is removal of the three new ignore entries and reversal of this patch's manifest branch in the checker/test, preserving all pre-existing changes.
