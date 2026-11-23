# Reference feed and signed-out preview review — 13 November 2026

Result: **one local correctness gap reproduced and corrected; 270/270 final checks pass. Hosted acceptance remains OPEN. Nothing built, started, pushed or deployed.**

Scope: all changes from [the original view/feed implementation](video-reference-feed-2026-11-12.md) and [the signed-out preview extension](anonymous-reference-preview-2026-11-13.md), including their source, tests and documented limits. The large unrelated dirty worktree was preserved. This is not a review of every unrelated project change.

## Finding corrected

**UGC-UI-20261113-FEED-STALE-PAID-REFRESH:** newly added feed predicates accepted cached paid data while the entry billing query was refreshing. Added tests reproduced shared `unlimited=true` and actual Hook rendering 12 cards instead of 10. Existing source-post admission already handled freshness; feed admission did not.

Both feed access paths now wait for the initial billing revalidation before allowing unlimited discovery and show Checking during it. A completed free/error result stays capped; a paid result expands. Once paid access has been verified in that observer, a source-button background refresh keeps the feed mounted, avoiding collapse/remount/refetch cycles. An authoritative later downgrade still caps immediately when received. This distinction is tested against the installed real QueryObserver, not only fabricated query flags. The correction changes no billing API, generation grants, saved-reference lookup or private route admission.

The initial failing logs are retained: `.tmp/anonymous-reference-preview-20261112/stale-paid-before.log` and `stale-paid-before-exact.log`. Focused corrected suite: 89/89. Baseline original suite: 269/269; final suite including the new real-observer regression: 270/270, no skips (`review-final-tests.log`). Baseline passing tests did not cover this missing state; their earlier success is not evidence that the gap was absent.

## Reviewed paths and evidence

| Behavior | Result |
| --- | --- |
| Hook/Talking Head view badges | VERIFIED locally: exact canonical post join, numeric nonnegative count, genuine zero retained, no badge for missing source/count, recorded retrieval date |
| Highest-first default and filters | VERIFIED locally: highest/lowest, unavailable last, available/unavailable, category and clear handlers |
| Signed-in free preview | VERIFIED locally: fixed ten chosen before filters, resizing/account switching cannot rotate discovery, billing entry refresh fixed |
| Paid preview | VERIFIED locally: all references after confirmation; child source refresh remains stable; authoritative downgrade re-caps |
| Signed-in Text on screen/Slideshows | VERIFIED locally: existing unrestricted browsing/order and sibling controls retained |
| Signed-out four workflows | VERIFIED locally: only exact discovery routes allow guests, ten each, fade/Sign in, exact preview ID and close, filters/clear/retry/loading/error |
| Public endpoint | VERIFIED locally with real catalogs/handler/client: fixed ten, query rotation ignored, private/archive/removed records excluded, private/generation fields omitted |
| Private full-catalog APIs | VERIFIED route handlers locally with auth infrastructure isolated: anonymous requests rejected before catalog access |
| Existing selection/preview/source/Recreate/saved work | VERIFIED locally by existing regression suite; full lookup remains separate from discovery; selected source/frame handlers unchanged by this review |
| Billing query lifecycle | VERIFIED with actual QueryClient/QueryObserver: cached entry refresh, free completion, paid completion, child observer refetch, later downgrade |
| Visuals | Prior actual-card/gallery SSR/CSS desktop/mobile screenshots were reviewed in this conversation; no layout markup/CSS changed during this review. New checking state has handler tests. These remain isolated fixtures, not hydrated candidate screenshots |
| Production sign-in/session transitions, hydrated candidate UI, video playback | NOT VERIFIED; no authorized build/deployment or candidate browser session |
| Fresh/current social counts | NOT VERIFIED where blocked. Existing 69 matching Hook snapshots are dated 4 November; zero new counts retrieved in prior public pass. Talking Head counts remain unavailable. No values fabricated |

The signed-in limit is a rendered discovery limit. Authenticated catalog metadata remains available for saved-reference recovery, as documented previously; it is not a new server-enforced data paywall. Guest endpoint responses are capped server-side. Generation and original-source authorization retain their existing independent rules.

## Public media availability: release check remains open

Read-only HEAD requests checked **125 unique assets for the 40 public preview references** against public storage and `https://www.getugcpilot.com`: **120 returned HTTP 200/206; five returned 404**. Initial requests inside the restricted network sandbox could not connect; an authorized read-only rerun outside it supplied the HTTP results. Evidence: `review-media.json`, `review-media-rerun.log` in the task evidence folder. HEAD availability is not playback validation.

All five missing hosted files exist locally, are untracked in Git, and must be included in the eventual intended release and then verified. They are existing local project assets, not media created by this review. No references were hidden, files uploaded or deployments triggered to bypass this check. Two references need their original media/posters; Car explainer has only its optional derivative missing and retains its reachable original/fallback.

- [Lowlight original video](https://www.getugcpilot.com/explore/talking-head-references/v1/talking-lowlight-instagram-what.mp4)
- [Lowlight poster](https://www.getugcpilot.com/explore/talking-head-references/v1/talking-lowlight-instagram-what.jpg)
- [Nicki original video](https://www.getugcpilot.com/explore/talking-head-references/v1/talking-nicki-kitchen-reaction.mp4)
- [Nicki poster](https://www.getugcpilot.com/explore/talking-head-references/v1/talking-nicki-kitchen-reaction.jpg)
- [Car explainer preview derivative](https://www.getugcpilot.com/explore/talking-head-references/v1/previews/talking-car-explainer.mp4)

Tracked under **UGC-VERIFY-20261113-PUBLIC-PREVIEW-ASSET-READINESS — OPEN**. These asset 404s are separate from [unavailable social view-count links](reference-views-unavailable-2026-11-12.md).

## Commands, scope and records

The same combined command listed in the previous extension receipt was rerun against the final files, yielding 270/270. Final logs: `.tmp/anonymous-reference-preview-20261112/review-final-tests.log`, `review-final-types.log`, `review-final-lint.log`. `npx tsc --noEmit --incremental false`, scoped ESLint across all implementation files/retrieval script and affected tests, and targeted `git diff --check` passed. No build/dev-server/deployment command ran. No provider generation, paid data service, private upload or production mutation occurred.

Preflight sources: reused the completed full review of root AGENTS.md, EXPLORE_CONTEXT.md, clear.md, nonnegotiables.md, ISSUES_LEDGER.md and global mistakes.md from this conversation; reviewed recent append entries and actual current implementation/callers. Refreshed ugc-regression-gate, ugc-immutable-contracts, verify-feature-wiring and cross-feature-regression; continued applying previously read context-memory, UI-clarity and React procedures. Read installed QueryObserver implementation for freshness semantics. Repository preflight passed (`review-preflight.log`).

Files changed during this review:

- `components/explore/reference-feed-upgrade.tsx`
- `components/explore/format-workspace.tsx`
- `scripts/video-reference-feed.test.mjs`
- `scripts/explore-format-source-workspace.test.mjs`
- `docs/reference-feed-review-2026-11-13.md`
- `docs/ai-context/clear.md`
- `docs/ISSUES_LEDGER.md`
- `EXPLORE_CONTEXT.md`
- Global append-only ledger `C:/Users/chund/.codex/mistakes.md`, lesson `GLOBAL-20261113-CACHED-PAID-FEED-ACCESS` (appended and read back).

Rollback only these review deltas, preserving the earlier authorized feature and all unrelated work. Original feature file inventories remain in the linked receipts. New ignored evidence/helper files reside under `.tmp/anonymous-reference-preview-20261112/`. Relevant incident histories are append-only. Local correction is verified; release assets, real login and candidate browser acceptance remain OPEN until separately authorized deployment/verification.
