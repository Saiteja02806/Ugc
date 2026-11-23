# Hooks61–64: full-clip frame and prompt audit — 11 November2026

## Result

Reviewed **318nativeframes** in13sequential contact sheets, plus seven original-resolution follow-ups:61frame63;62frame89;63frames0/72;64frames65/82/90. Source SHA-256 verified before extraction. Current source paths, all native frame indices/PTS and display durations are in `.tmp/full-audit-61/ending-review-receipt.json`.

Two corrections:Hook62final eye closure andHook64late blink/reopening. Hook61and63match and remain unchanged. This expands their prior ending-focused review to full-clip coverage. It does not claim whole-video completion for later references.

Both corrections are in the canonical files actually consumed by local Recreate:rewrite B62and public-middle64. Only last motion beat/endingState changed. Openings, source/clarity metadata, camera fields, constraints, beat counts/timing, preceding beats, manual overrides and gallery availability preserved. No source media, shared compiler, UI/API/schema or worker code changed.

## Hook61 — unchanged

Opening image already establishes low seated pose/bent knees, upright pink phone in screen-left hand and opposite arm over head with fingertips at forehead. Eyes look at held phone and mouth remains open throughabout1.4s. About1.4–1.78s head tips back and gaze lifts away from phone. About1.78–2.37s upper hand flattens across forehead/brow, back visible, eyelids close beneath it. Through final2.625s head stays back, mouth open, phone upright, eyes closed.

Original-resolution63confirms the previously corrected closed-eye ending. Existing sequence agrees; no edits. Recording camera stays fixed; visible pink phone is a separate held prop, not the recording device.

## Hook62 — final eye closure corrected

Opening: small smile, gaze up screen-right, watch-wearing screen-left hand low. About0.06–0.18s same hand rises back toward camera, palm covers mouth/base of nose diagonally and fingers point screen-right. Held upward gaze untilabout0.48s. About0.48–1.2s camera approaches, face fills view; eyes glance screen-left then narrow/lower. Tight covered-face hold untilabout1.73s. About1.73–2.1s phone retreats, shoulders return, eyes close briefly. Wider view then holds with lowered gaze. About2.63–2.8s hand lowers screen-left, revealing small closed-lip smile.

Final2.8–3s: smile remains soft, gaze lowered, then **last native frame89at2.966667s closes the eyelids again**. Original-resolution final frame confirms closure despite motion blur. Old last beat only requested relaxed lowered gaze; old endingState omitted lids. Added final-moment closure to last beat and closed final lids to endingState. Do not close eyes for the whole last beat or reopen them in an added hold.

The earlier ending-focused receipt recorded this as matching; this whole-clip/original-final-frame review supersedes that verdict for the final lid cue. Reason for the earlier miss remains UNKNOWN. Historical notes are append-only; correction recorded under UGC-VID-20261111-HOOK61-64-FULL.

## Hook63 — unchanged

Opening image: reclined on pale blue pillow, screen-right fingertip contact at outer eye/eyelid area, strained open mouth with teeth, raised knitted brows and narrowed watery-looking eyes. Opening touch/crying expression holds. About0.76–1.4s phone eases back revealing more pillow/shirt and eyes close. About1.4–1.53s contact releases and hand lowers. About1.53–1.95s camera approaches/rolls; face grows and slides screen-left with blur while head lifts from pillow. About1.95–2.31s close face returns nearer center; narrowed eyes/brow tension and smaller strained mouth remain. Through final2.4s hand stays down, face close, movement settling.

Original-resolution0/72confirm starting contact and final strained expression. Existing plan agrees. No new tears or happy smile added; no attempt to change a starting-image contact through motion prose.

## Hook64 — late blink and final reopened gaze clarified

Opening image: seated close to lens, screen-right arm already extended toward recording device, headphones on, open jaw/wide eyes. About0–0.87s extended arm moves phone away/down: face shrinks, table/laptop enter screen-left. Wide gaze remains toward laptop. Throughabout1.63s extended forearm holds beside lens. About1.63–2.2s phone settles lower/farther, more keyboard appears; screen-right hand passes close to lens and withdraws toward tabletop/laptop edge. Through2.7s hand settles while mouth remains open. About2.73–2.8s head dips and **eyes close once**; they reopen byabout2.83s and remain wide toward laptop through final3s.

Original-resolution65shows hand withdrawing/settling;82shows closed eyes;90shows wide reopened eyes, open jaw and hand at table beside laptop. Back/nails visible. Old final beat kept gaze toward screen-left without the closure/reopening. Corrected only final beat/state, ordering head, hand, eyes; preserved mouth opening and camera path. Ending now holds reopened wide eyes, not blink closure. Earlier ending-focused verdict is superseded for this omitted transition.

## Native ending timing

|Hook|Frames|Last PTS(s)|Final display duration(s)|
|---|---:|---:|---:|
|Hook 61|64|2.625|0.041667|
|Hook 62|90|2.966667|0.033333|
|Hook 63|73|2.4|0.033333|
|Hook 64|91|3|0.033333|

Final display hold is part of the source endpoint. Any generated-time extension must use the corrected final state:62eyes closed;64eyes reopened wide.

## Wiring and regressions

|Path/invariant|Evidence/status|
|---|---|
|Source selection/ID/hash → canonical prompt|VERIFIED locally with actual getReferenceVideoPrompt for61–64|
|Literal frame0 draft → animation preview|VERIFIED locally with actual getHookKeyframePromptPreview at source/default duration|
|All selectable refs|VERIFIED129source lookups/frame0compiles;48remains excluded|
|Unchanged siblings and protected fields|VERIFIED125other records identical across plansA/B/C/public-middle snapshots;camera/opening/constraints/source metadata/timing/earlier beats unchanged|
|Manual edits/restore, photo roles/audio, invalid commands|VERIFIED three existing targeted checks PASS|
|Hosted request/worker/provider/generated result|NOT TESTED;authorized deployment/output review still required|

- New `scripts/hook61-64-full-motion-review.test.mjs`:four source/default-duration dual-compiler checks PASS, including61/63matching behavior and exact62/64corrections.
- Combined old/new motion-review, ending, reference-addition, trim, Hook89and reclassified tests: **48PASS**. Plus3manual/identity/audio/error checks: **51targetedchecks PASS**.
- Runtime command:`node --import ./scripts/next-server-only-test-loader.mjs --experimental-transform-types --experimental-test-module-mocks --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test` followed by corresponding script paths. Manual checks use `--test-name-pattern 'explicit motion edits|video-dependent edits|main/support' lib/explore/hook-keyframe-prompt-preview.test.ts`.
- `.tmp/full-audit-61/verify.mjs`:only62beat8/state and64beat3/state changed;125siblings preserved;all129active references compile. Machine receipts retained.
- Scoped ESLint for new permanent test and `git diff --check` for changed prompt/test files PASS. JSON parsed by actual compilers/integrity checks. No whole-app build/typecheck run for this scoped prompt-data change.

Preflight:reused loaded camera/body/hand/eyes,video-prompt,starting-frame,opening/middle routing,context-memory,immutable-contracts,regression-gate,cross-feature and feature-wiring procedures;this continuation reread frame-analysis in full,ending skill/contract,recent global/project ledgers and context entries. Historical ledgers were not freshly reread in full. Actual existing dirty work captured in `.before` snapshots and preserved. Rollback boundary is these two records and new test, not entire files/HEAD.

Files changed:lib/explore/hook-keyframe-motion-plans-b.json;lib/explore/hook-middle-frame-public.json;new scripts/hook61-64-full-motion-review.test.mjs;this document;append-only EXPLORE_CONTEXT.md,docs/ai-context/clear.md,docs/ISSUES_LEDGER.md and global C:/Users/chund/.codex/mistakes.md. Temporary sources/frames/checks under .tmp/full-audit-61. Incident UGC-VID-20261111-HOOK61-64-FULL.

**IMPLEMENTED / LOCALLY VERIFIED:** two prompt corrections and actual local compilation. **DEPLOYED / OUTPUT VERIFIED: OPEN.** No build,push,deployment,upload,source trim or paid generation. No generated influencer still/video inspected;provider image use,identity,anatomy and acting remain untested. Next full-clip batch65onward. Previous later ending reviews remain distinct from new whole-clip frame coverage.
