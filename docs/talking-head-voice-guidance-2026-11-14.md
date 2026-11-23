# Conditional Talking Head voice delivery — 14 November 2026

IMPLEMENTED and LOCALLY VERIFIED. Not deployed; generated speech quality remains OPEN.

The actual Talking Head animation compiler adds one delivery instruction when Sound is on. With an attached, server-validated voice reference it says:

> VOICE DELIVERY: Follow Audio 1's vocal character, rhythm, emphasis, pauses and emotional delivery; adapt them naturally to the spoken words and scene.

Without voice audio it says:

> VOICE DELIVERY: Keep one natural human voice; vary pitch, pace, emphasis and pauses to fit the emotion.

Sound off receives neither new instruction. Existing exact-word/lip-sync instructions remain authoritative. Reference dialogue and music are excluded. These are directions to a generative model, not a guarantee of natural speech or exact voice matching.

## Scope and preserved boundaries

Only `lib/explore/talking-head-animation-prompt.ts` changes application behavior. Client composed-length validation and real API compilation already call this same builder. No new state, picker, provider, dependency, schema or API input is introduced. Source movement and ending directions are not rewritten. Exported editable Remix text is unchanged; delivery guidance is added when the video prompt is compiled from the current generation inputs.

The client freezes selected audio into the request. The API validates the owned frame, canonical Talking Head workflow, supported image_voice_reference mode, Sound, owned audio and capability/duration limits before deriving voiceReference. With audio, the image remains a visual reference under the existing WAN/Seedance exception; without audio, existing first-frame behavior remains. Do not describe the reference-mode image as a guaranteed literal first frame.

The worker reads the frozen hookIdea string; this patch does not rewrite historical jobs. Worker/provider prompt forwarding was inspected in source. Actual newly generated provider output was not requested or observed.

## Preflight and contract

Baseline: existing dirty working tree, with the pre-edit builder copied to `.tmp/talking-voice-guidance-20261114/before.ts`. All unrelated edits preserved. Rollback boundary is the added delivery block, new unit test, added integration assertions and this task's appended documentation only.

Read root AGENTS.md, protected nonnegotiables, targeted authoritative EXPLORE_CONTEXT.md and clear.md history, global mistakes, and skills ugc-context-memory, ugc-immutable-contracts, ugc-video-prompt, ugc-regression-gate, verify-feature-wiring and cross-feature-regression. Targeted historical review follows user-approved PROMPT-CONTEXT-EXCEPTION-20261112. Relevant history: UGC-UI-065 (voice-reference roles), UGC-VID-20261112-TALKING-SHORT-PROMPT-LENGTH, 13 November script handoff/photo-count corrections and voice-sample duration exception. No per-source visual/action prompt was changed; a new frame audit is not claimed.

Read-only `python tools/preflight.py --repo . --task ...` passed prerequisite discovery. Next's local documentation index was inspected; no Next-specific API or component changed.

## Local evidence

Before edits, 114 client/API integration and generation tests passed. After the final change, 154 tests passed across:

- lib/explore/talking-head-animation-prompt.test.ts
- scripts/workflow-generation-client.test.mjs
- scripts/workflow-generation-api-contract.test.mjs
- lib/ai-studio/video-generation-api.test.mjs
- lib/explore/talking-head-prompt.test.ts
- lib/explore/talking-head-script.test.ts
- scripts/workflow-generation-recovery.test.mjs
- scripts/starting-frame-animation-references.test.mjs

Command: `node --import ./scripts/next-server-only-test-loader.mjs --experimental-transform-types --experimental-test-module-mocks --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test <the eight files above>`. External writes/providers are fixtures; the client and API handler under test are real local code. Evidence: `.tmp/talking-voice-guidance-20261114/baseline.log` and `final.log`.

The tests exercise no voice, selected voice on WAN/Seedance, voice clear back to first-frame routing, legacy/default and reviewed scripts, supported face roles, Sound off, invalid inputs before billing, stale/uncertain request recovery and sibling workflows. A previously captured voice job remains unchanged after the current reference is cleared. JSON-restored builder inputs select the same branch; live browser picker/reload acceptance is not claimed.

840 before/after comparisons across all 35 catalog records, Sound on/off, reference on/off, 0/1/5 identity photos and default/replacement dialogue confirm every pre-existing compiled character remains unchanged before the added delivery block. All eleven short catalog defaults plus the tested replacement script fit the tightest 2,000-character safeguard; maximum 1,995. Full measurements: `.tmp/talking-voice-guidance-20261114/measurements.json`. This does not assert arbitrary long/custom scripts fit every model. Existing complete-prompt rejection remains; no truncation or fallback was added.

The initial long delivery wording failed the new length check (Nicki 2,053 characters; maximum default 2,087). A first compact revision passed defaults but the expanded replacement-script matrix exposed 2,019 characters. Final wording reduces only the new instruction; final maximum 1,995. This draft-only regression and prevention are recorded under UGC-VID-20261114-VOICE-GUIDANCE-LENGTH. Earlier unsuccessful test results are summarized here; final.log contains the final rerun.

## Acceptance boundaries

VERIFIED locally: conditional wording, exact words retained once, source directions unchanged, silent branch unchanged, owned-reference admission, no new generation action, existing recovery and relevant sibling tests. No UI/layout code changed; screenshots are N/A for this patch.

OPEN: authenticated hosted add/replace/clear/reload and result-display checks after deployment; a separately authorized generated sample for each voice mode, reviewed by listening for naturalness, script accuracy, emotional fit and lip-sync. No build, deployment, public upload or paid generation was performed.

## Final static checks and changed files

Root `node node_modules/typescript/bin/tsc --noEmit --incremental false` exited 0. Scoped ESLint exited 0: `node node_modules/eslint/bin/eslint.js lib/explore/talking-head-animation-prompt.ts lib/explore/talking-head-animation-prompt.test.ts scripts/workflow-generation-api-contract.test.mjs`. `git diff --check -- scripts/workflow-generation-api-contract.test.mjs` passed. No build command ran.

Files changed by this task:

- lib/explore/talking-head-animation-prompt.ts — conditional wording only, preserving the pre-existing untracked builder.
- lib/explore/talking-head-animation-prompt.test.ts — new mode/script/catalog regressions.
- scripts/workflow-generation-api-contract.test.mjs — added delivery/voice-clear/frozen-job assertions, preserving prior worktree edits.
- EXPLORE_CONTEXT.md — appended current behavior and evidence.
- docs/ai-context/clear.md — appended draft length incident and verification.
- docs/ISSUES_LEDGER.md — appended request/status entry.
- docs/talking-head-voice-guidance-2026-11-14.md — this receipt.
- C:/Users/chund/.codex/mistakes.md — appended reusable wrapper-budget lesson under the required global memory rule.

Temporary evidence/snapshot/helper files are contained in `.tmp/talking-voice-guidance-20261114/`; these are not release source files. All other existing worktree changes remain outside this task's edit boundary.

## Follow-up: does it actually work? — 14 November 2026

Extended `scripts/workflow-generation-api-contract.test.mjs` to import the current worker-source `buildReapiVideoRequest` without a build. The test now passes real client/API-created job payloads to the real provider formatter, using the worker's existing null-to-undefined normalization for optional video fields. It asserts the exact final provider prompt, image URLs, audio URLs and enabled Sound for WAN/Seedance voice mode. No-voice Omni and voice-cleared WAN assert the complete prompt and absence of provider audio references. Saved-job prompt immutability after clearing is still checked.

The first follow-up test incorrectly passed raw nullable job JSON directly to the formatter, bypassing the worker's normalization; the adapter correctly rejected null optional video fields. This was a test-harness error, not an observed application defect. Corrected the test to follow inspected worker normalization for video URL, mode and duration. Root cause and correction recorded as UGC-TEST-20261114-VOICE-PROVIDER-NORMALIZATION. It does not execute the entire worker or send a real provider request.

The thirteen extended integration tests PASS. Final combined regression rerun:154/154 PASS, evidence `.tmp/talking-voice-guidance-20261114/provider-check.log` and `provider-final.log`. No runtime application code changed in this follow-up. Earlier TypeScript check still applies to unchanged TypeScript; scoped integration-test lint and whitespace checks were rerun.

Live read-only browser check at approximately09:01–09:02UTC: both https://www.getugcpilot.com/explore/talking-head and https://vidmake.io/explore/talking-head returned HTTP402 with page title Deployment Paused. This prevents live picker, authenticated job and resulting audio acceptance. Root cause UNKNOWN; do not infer billing status or attempt a deployment/settings change. Browser snapshots: `.playwright-mcp/page-2026-11-14T09-01-36-336Z.yml` and `.playwright-mcp/page-2026-11-14T09-02-15-606Z.yml`. Incident UGC-OPS-20261114-TALKING-HOSTED-PAUSED remains OPEN.

Conclusion: locally VERIFIED conditional compilation, API admission and provider-request formatting. Hosted execution and actual natural expressive speech/lip-sync remain NOT VERIFIED. Next acceptance requires a reachable deployment containing the change, authenticated add/replace/clear/reload checks, then separately authorized samples in both voice modes listened to and visually reviewed. No build, deployment, settings mutation or paid generation was performed.
