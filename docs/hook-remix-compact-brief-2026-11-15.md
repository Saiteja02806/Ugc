# Hook Remix compact business brief — 15 November 2026

Hook Remix now uses source-relative prompt v10. It tells the writer to use audience facts for relevance and avoid inserting SaaS, founder, B2B or other customer labels just because those words appear in the business profile. A useful existing audience callout and explicit user targeting remain supported. Generic reactions remain unchanged where they can introduce the business. Specific situations, jokes, emotion, readable length, factual grounding and exact named-tool replacement remain part of the writing procedure.

## Finding and scope

The manual Remix route previously sent the full profile through remixTextPrompt. Its optional proofreader received the same full profile. The automatic Hook text plan used that same serializer. The profile includes CTA ideas, campaign purposes, Carousel suggestions and stock-image guidance. Their presence is code-confirmed. Whether a particular live output was caused by any one field remains unverified. Historical v2 saved receipts in docs/hook-remix-quality-samples-2026-10-23.json contain the user's reported SaaS-focused outputs.

A deterministic field selection now sends businessName, productSummary, mainProblem, mainPromise, valueProps, differentiators, targetAudience, brandTone, claimsToAvoid and missingInfo when present. It keeps the complete selected field values, including long owner qualifications. It omits campaign/CTA/Carousel/image/research metadata from the Hook provider request. It makes no summary-model request and does not rewrite a saved business profile. The complete owner profile and version remain in the existing immutable receipt snapshot for audit and recovery. The optional review is version4 and receives the same compact brief. The proofreader's earlier payload versions retain their historical representation. Wall, Slideshow and Talking Head keep their existing context requests.

Character comparison on the saved historical UGCPilot profile showed 2012 JSON characters before and 934 after field selection, about 54% less context. This is a character measurement on one example, not a token, cost or latency measurement. Long owner descriptions or constraints can still make the brief longer than a few lines.

Benefits are fewer unrelated writing signals, a smaller repeated payload and consistent factual input to the writer and reviewer. Tradeoffs are reduced access to campaign guidance, continued need to send enough context on each independent request, and possible loss of niche relevance if the writer ignores useful audience facts. The prompt therefore preserves source-led targeting where appropriate. Strict brevity never clips an approval condition or claim restriction. Context reduction and prompt instructions do not establish an improvement in retention or reach.

## Comparison examples

These are editorial examples written in this session, checked against the real source-relative character budget. They are not fresh application-provider outputs. The brand used for illustration is Vidmake, following the user's current name. Source examples come from the supplied screenshot-transcription library, with the Claude example from a saved reviewed source. The library is a best-effort transcription and has no measured reach attached.

| Source hook | Editorial remix |
| --- | --- |
| Is this even legal?... | Is this even legal?... |
| pov: you’re dating an IT guy | pov: dating a marketer |
| 9 years using Canva and I JUST found this?... 💀💀💀 | Wait… making videos can look like THIS? 🤯 |
| How I study Math in 2026📚 | How to make videos📹 |
| POV: you finally understand / how to use Claude / for marketing | POV: you finally understand / how to use Vidmake / for marketing |
| UGC creators, are we cooked? | UGC creators, are we cooked? |

The Canva adaptation removes an unsupported first-person usage history. The math adaptation uses a how-to rather than attributing a personal study routine to the narrator. Source text, authored edits, historical results and stored request replay remain distinct.

## Verification and files

87 scoped tests passed. Tests exercised real Hook provider payload construction and optional review, exact selected restrictions, omission of CTA and Carousel material, full receipt snapshot and duplicate recovery, automatic plan freezing and worker rendering, named-brand budgets and historical v9 validation, plus Wall, Slideshow and Talking Head context contracts. Providers and persistence infrastructure were mocked. Root TypeScript no-emit and scoped ESLint passed. No UI markup changed. Final hosted input and fresh model-output quality remain OPEN. No build, deployment or live generation was run.

Changed runtime files:
- lib/explore/hook-remix-business-brief.ts
- lib/explore/remix-text-prompt.ts
- lib/explore/hook-remix-quality.ts
- lib/explore/hook-remix-quality-policy.ts
- worker/src/lib/hook-remix-source-relative.ts
- worker/src/lib/automatic-hook-text.ts

Changed test files:
- lib/explore/hook-remix-business-brief.test.ts
- lib/explore/remix-text-api.test.mjs
- lib/explore/hook-remix-brand-prompt.test.ts
- lib/explore/automatic-hook-text-plan.test.mjs
- worker/src/lib/hook-remix-source-relative.test.ts

Preflight read AGENTS, applicable protected contracts, targeted Explore/incident/global memory and the prior hook audits, the supplied hook library and ugc-hook-intelligence/shared workflow, context-memory, immutable-contracts, feature-wiring, cross-feature and regression procedures. Next route guidance and the actual API/automatic-plan/review consumers were inspected. The read-only project preflight passed. UGC-TEXT-20261115-HOOK-AUDIENCE-SPECIFICITY tracks the user report and local correction. Rollback is these incremental changes. Historical v9 source-relative validation stays active through an explicit version9 boundary instead of following the new prompt version.
