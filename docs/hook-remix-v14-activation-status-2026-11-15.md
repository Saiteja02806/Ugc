# Hook Remix v14 activation status — 15 November 2026

Deployment is on hold at the user's explicit request. New local manual Hook Remix and automatic Hook plans use v14. The actual local provider request and persisted receipt version were verified. Existing historical receipts retain their frozen prompt/output.

Read-only Vercel metadata confirms vidmake.io currently aliases deployment dpl_CGmxmNnBhE6oEhY246FgtPpJKvbS, sourced from commit4bd20932503e3cab343aec185173ebf95355560c. That commit contains shared Hook promptv9. This is a verified deployment-source gap. It does not prove a new hosted user request has usedv14.

A 12-file scoped patch was prepared and applied to an isolated snapshot of that exact production commit. It passed87scopedtests, scopedESLint and TypeScript no-emit. The initial clean-snapshot type check lacked Next's generated PageProps type. Documented next typegen created route definitions without an application build, after which TypeScript passed. No source workaround or app behavior change was introduced for that generated prerequisite.

Release files are:
- lib/explore/hook-remix-brand-prompt.ts
- lib/explore/hook-remix-business-brief.ts
- lib/explore/hook-remix-quality.ts
- lib/explore/hook-remix-quality-policy.ts
- lib/explore/remix-text-prompt.ts
- worker/src/lib/hook-remix-source-relative.ts
- worker/src/lib/automatic-hook-text.ts
- lib/explore/hook-remix-business-brief.test.ts
- lib/explore/hook-remix-brand-prompt.test.ts
- lib/explore/remix-text-api.test.mjs
- lib/explore/automatic-hook-text-plan.test.mjs
- worker/src/lib/hook-remix-source-relative.test.ts

Two current-workspace entry-point checks passed for the manual API and automatic plan. The optional reviewer is already instructed to preserve source voice and human roles and avoid audience/claim insertion. It remains off in the saved real-test configuration and was not newly enabled.

The release snapshot and manifest are .tmp/hook-remix-v14-release-review/. The patch SHA256 is e1b27b86f35837568b67fcc2ea0b11aa7b8655055584c5ca74ee3d64d0afb84e. Existing other local work is preserved. The planned target is the website project ugc. No Git push, application build, deployment, MCP service build or media-worker build occurred.

Preflight used AGENTS, targeted Explore/project/global memory, prior v14 real-provider receipts and applicable context-memory, immutable-contracts, feature-wiring, cross-feature, regression and Vercel Cost Guardian guidance. The no-build/deployment rules apply. User explicitly said do not deploy yet. Further release action requires that hold to be lifted and the required authorization.

Hosted v14 acceptance remains OPEN. After an authorized release it requires a new owner-scoped Hook Remix request and readback confirming promptVersion14, its exact source, business profile and corrected output. Local tests and direct real-provider tests are distinct evidence.
