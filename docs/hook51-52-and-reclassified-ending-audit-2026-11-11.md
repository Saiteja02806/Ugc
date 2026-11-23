# Final numbered gap and reclassified Hook endings — 11 November2026

## Result and coverage boundary

Reviewed **450 native frames** across Hook51,Hook52 and three selectable reclassified references06/28/59. Every frame was inspected in18sequential contact sheets; six original-resolution follow-ups were51indices89/95,52index103,06index98,28index60,59index89. Sources were SHA-256 checked before extraction.

Three canonical prompt records corrected:Hook51and reclassified06/28. Hook52and reclassified59matched and remain unchanged. Only ending beat/state wording changed. Literal supplied openings, source hashes/metadata, camera fields, beat count/timing, all other beats, constraints, gallery flags, saved drafts and explicit user edits preserved.

Authoritative files: `lib/explore/hook-keyframe-motion-plans-b.json` (51), `lib/explore/hook-wall-reclassification-motion.json` (06/28). Source-video Recreate and frame0 starting-frame Recreate both consume these records. No shared compiler/API/frontend code changed.

Earlier receipts already cover53and54–133(excluding the absent separate129). This continuation also compared current release IDs/source hashes against every earlier receipt, rather than assuming a numbered title filter covers the gallery. That uncovered three selectable **Reclassified reference** records, reviewed now. The initial all-release coverage assertion correctly exposed those three plus two nonselectable archived sources; it was an audit discovery, not an application regression.

Final source-hash coverage:

|Measure|Count|Meaning|
|---|---:|---|
|Selectable Hook references|129|Every one has an ending-review receipt for its current source hash|
|Release records including nonselectable entries|136|Broader catalog, not number of selectable cards|
|Release sources with ending evidence|134|Includes previously reviewed excluded sources|
|Unreviewed nonselectable entries|2|Archived Hook13 and Talia grocery discovery; neither offered in gallery|

Do not equate this with a new full-video native-frame review of all129references. This batch and prior01–52batches inspected whole clips;54–60and61–133receipts are explicitly ending-focused, with earlier context. Existing52/59prompt wording is retained because it agrees with observed performance. Generated output has not been reviewed.

## Source observations

### Hook51 — ending expression added

Opening still already establishes interlaced fingers at chest behind the silver laptop. Around0.1–0.7s both arms extend, hands rotate palms outward and travel screen-left; forward stretch holds. At native frame35(~1.166667s) there is a **hard cut** to the overhead screen-right arm/hand on hair and a screen-left head tilt. The neck stretch holds untilabout2.4s. Hand releases and lowers, head levels and gaze lowers to laptop. Around2.77–3s both hands reach laptop/base. Last3.0–3.166667s screen-left hand raises the lid; it is still rising at the final frame. Original-resolution89/95show closed lips with slightly lifted corners, relaxed brows and a lowered laptop-directed gaze with slightly lowered upper lids.

The previous ending described the lid action but omitted these final expression/lid cues. Added those details to the last beat and endingState. The actual cut, still-rising lid, opening pose and every clock boundary are preserved. Do not invent an extra smile growth, open jaw or teeth.

### Hook52 — unchanged

Opening has both hands already braced at temples, elbows out, eyes closed and mouth open. Eyes open screen-right; mouth closes to a small smile. Brief early eye closure around0.47–0.63s, then lensward gaze. About1.1–1.53s hands leave temples, sweep by brows and settle over mouth/nose with fingers meeting at bridge and backs/nails visible. Eyes narrow/close around2s, reopen toward screen-right around2.2s and settle forward above hands around2.8s. Final3.433333s holds the same mouth/nose coverage with narrowed open eyes and raised/tensed inner brows. Lips are hidden: no invented final mouth shape or visible smile. Existing prompt agrees, so unchanged.

### Reclassified reference06 — final lowered lids clarified

Opening: seated kitchen view, head tilted, screen-right hand already over mouth/chin, back/nails visible. Hand cover holds throughabout0.9s; an early blink occurs. Gaze lifts screen-right and hand lowers toward chin as closed smile shows around1–1.6s. Hand rises beside face around1.7–2.2s, fingers upward/partly edge-on. Through last2.6–3.266667s, lips retain small closed smile with slightly lifted corners, brows relax and upper lids sink almost shut. Full-resolution98shows the nearly closed lid state and side of raised hand at right edge.

Earlier final beat said briefly close and endingState omitted eyes. Both now specify the almost-shut lowered lids through the finish, rather than implying a reopened final gaze. The same hand remains raised; no wave cycles or palm-to-camera gesture added.

### Reclassified reference28 — final contact/expression completed

Opening: seated behind silver laptop, gripping hand at its upper edge and lowered gaze. About0–0.6s lid lowers into foreground as gaze lifts. About0.6–1.2s gripping hand releases outward toward screen-right; other hand remains low. About1.2–2s both hands rise near hair/ears, chin lifts slightly and lips purse. Final2s frame shows fingers/thumbs at hair and sides of neck below ears, hands partly edge-on, relaxed brows and lensward eyes beneath relaxed upper lids.

Earlier final state only held hands near ears/hair. Added actual fingertip landing, compact lip purse, lifted chin and gaze/lid hold. All timing/opening/camera fields preserved. No new hair-flip motion or toothy smile.

### Reclassified reference59 — unchanged

Initial lensward furrowed-brow look with slightly parted lips. Around0.4–1.1s hand covers nose/mouth while eyes squeeze shut; visible back/nails. Hand lowers throughabout1.3s, eyes open wide. Another squeeze around1.67–1.77s; hand remains down. Around1.9–2.2s leans nearer, eyes widen and jaw opens. Through final2.966667s wide lens gaze and rounded open jaw hold in tight close-up. Actual final frame confirms existing ending; unchanged.

## Native ending times

Final-frame PTS plus its display duration defines the source endpoint. Compiler-added generated-time holds should retain the completed final expression/contact.

|Source|Frames|Last PTS(s)|Last display duration(s)|
|---|---:|---:|---:|
|Hook 51|96|3.166667|0.033333|
|Hook 52|104|3.433333|0.033333|
|Reclassified reference 06|99|3.266667|0.033333|
|Reclassified reference 28|61|2|0.033333|
|Reclassified reference 59|90|2.966667|0.033333|

## Wiring, regressions and protected behavior

|Path or invariant|Final evidence/status|
|---|---|
|Selected source ID/hash → source-video prompt|VERIFIED:actual getReferenceVideoPrompt for all five reviewed sources|
|Literal opening frame0 → animation prompt|VERIFIED:actual draft/preview compiler at source and default duration|
|Current gallery|VERIFIED:129source lookups and frame0compiles;129/129hash-bound ending receipts|
|Unchanged siblings|VERIFIED:87records identical across snapshot files, including52/59;51non-ending beats and all timings/camera/metadata preserved|
|Manual edits, reset, roles/audio and invalid instructions|VERIFIED:three existing targeted checks PASS|
|Hosted runtime/provider/result quality|NOT TESTED;needs separately authorized release and actual output review|

Commands and receipts:

- `node --import ./scripts/next-server-only-test-loader.mjs --experimental-transform-types --experimental-test-module-mocks --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test` over hook01–10,11–20,21–30,31–40,41–45,46–50,51–52and reclassified-ending motion tests plusHook53,61-onwards,reference addition,trims andHook89regressions: **44 PASS**.
- Same runner with `--test-name-pattern 'explicit motion edits|video-dependent edits|main/support' lib/explore/hook-keyframe-prompt-preview.test.ts`: **3 PASS**. Total47targetedchecks.
- `.tmp/ending-audit-51/verify.mjs`: only B51last beat6/endingState and reclassified06/28last beat2/endingState changed.87siblings untouched;all129gallery paths compile;48stays excluded.
- `.tmp/ending-audit-51/coverage.mjs`: current source hashes matched against earlier and new ending receipts. Final all-selectable assertion PASS. Two excluded archived sources remain without evidence; no whole-release completion claim.
- Scoped ESLint and `git diff --check` PASS. No whole-app typecheck/build run for these JSON-only prompt edits.

Preflight/skills: carried forward the read frame-analysis,camera-hand-prompt,video-prompt,starting-frame,opening/middle routing,context-memory,immutable-contracts,regression-gate,cross-feature-regression and feature-wiring procedures. This continuation reread recent global/project ledger/context entries, ending skill section and ending protected contract. Historical ledgers were not freshly read in full. Extensive unrelated dirty work preserved. `.before` snapshots are the rollback boundary for this turn;do not reset whole files to HEAD.

Files changed this turn: the two authoritative JSON files above;new `scripts/hook51-52-motion-review.test.mjs` and `scripts/reclassified-hook-ending-review.test.mjs`;this audit;append-only EXPLORE_CONTEXT.md,docs/ai-context/clear.md,docs/ISSUES_LEDGER.md and global C:/Users/chund/.codex/mistakes.md. Evidence and helper scripts remain in .tmp/ending-audit-51.

Incidents:UGC-VID-20261111-HOOK51-52-ENDING and UGC-VID-20261111-RECLASSIFIED-ENDING. **IMPLEMENTED / LOCALLY VERIFIED:** three prompt corrections and all selectable-source ending coverage. **DEPLOYED / OUTPUT VERIFIED: OPEN.** No build,push,deployment,upload,paidgeneration or source-media edit. Local prompt/compiler acceptance does not prove influencer identity, anatomy or motion fidelity in an actual generated clip.
