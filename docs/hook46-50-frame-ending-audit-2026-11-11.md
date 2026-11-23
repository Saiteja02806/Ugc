# Hooks46–50: native-frame and ending audit — 11 November2026

## Evidence and edit boundary

Reviewed **517 native frames** across six distinct source videos (two are both titled Hook46), in20sequential contact sheets. Each source SHA-256 was checked before extraction. Eight original-resolution follow-ups: reclining46frame71;glasses46frame71;47frames38/82;48frame112;49frames80/92;50frame83. Machine receipt `.tmp/ending-audit-46/ending-review-receipt.json` includes unique reference IDs, source hashes, source paths, every PTS and final-frame display duration. Title-only keys are insufficient for this batch; audit directories include the reference suffix.

Only four canonical records changed: curated-middle glasses46/47, rewrite B48/49. Reclining46 and50 matched and remain unchanged. Opening poses, beat count/timing, source and clarity-frame metadata, saved work/manual overrides and gallery availability preserved.48remains excluded. No source media was trimmed or replaced.

Minimal rollback boundary: these four prompt records and this turn's focused test/assertion changes, against `.tmp/ending-audit-46/*.before`. The worktree contains extensive prior edits; do not reset files to HEAD. No shared compiler, frontend, schema or service code was changed.

Applied the previously loaded frame-analysis, camera-hand-prompt including ending-frame section, video-prompt, starting-frame/opening/middle routing, context-memory, immutable-contracts, regression-gate, global cross-feature-regression and feature-wiring procedures. This continuation reread recent project/global incidents, ending protected contract, ending skill section and edit-boundary/memory instructions; it does not claim a new full read of the large historical ledgers.

## Frame sequence and correction decisions

Times are approximate source presentation times; the receipt records each native timestamp. Compiler timing and any retiming remain unchanged.

### Hook46: reclining mouth cover — unchanged

ID:`explore-paired-hook-318267dcb393c3e701c8c944`.

0–about1.9s: reclined on pillows, screen-left hand already across mouth; palm contacts face and back/nails visible. Lens-directed narrowed eyes and lifted cheeks retain a concealed smile. About1.93–2.07s: one brief eye closure; eyes reopen. Last2.4s frame: same hand contact, gaze toward lens and narrowed smiling eyes. Mouth is covered, so no visible teeth or lip-shape claim is added. Existing plan agrees, including the hold. Minor handheld drift is not a new directed camera move.

### Hook46: glasses and hand release — corrected final framing

ID:`explore-paired-hook-4aa27111a23b04a6dd27717b`.

0–about0.87s: glasses on, screen-right curled hand/knuckles cover mouth, eyes toward lens. About0.9–1.4s: eyes close; hand leaves mouth toward screen-right. Byabout1.6s hand leaves picture, eyes reopen and closed smile shows. About1.8–2.366667s: handheld view briefly wobbles and moves nearer; face grows into a tighter close-up. Final lips remain closed with slightly uneven lifted corners; screen-left upper lid more lowered than the other; glasses stay on. Full-resolution final frame revealed the closer crop after the preliminary thumbnail impression that the plan matched. Final beat, camera and endingState now preserve that approach and actual smile/lid state. Physical phone movement is inferred from changing handheld view/background and crop; the operator is unseen.

### Hook47: glasses put on — corrected omitted eye closure

ID:`explore-paired-hook-892b0f65083c8cf03270a7c9`.

Opening image already has glasses off eyes/in front of forehead, eyes closed and mouth open. Screen-right hand brings glasses over face; eyes reopen. Around0.5–0.8s: glasses settle, fingertips remain at screen-right outer corner. Around1.2–1.37s: eyelids close once again while hand contact and open jaw remain. Full-resolution38confirms this distinct closure. They reopen toward lens and hold slightly narrowed beneath drawn-together brows through final2.733333s. Full-resolution82confirms palm side visible at glasses contact and open mouth. Added only this final-phase closure/reopening and final lid/contact detail. No removal gesture or new opening reset.

### Hook48: headphone stretch — corrected gaze and resumed typing; still excluded

ID:`explore-paired-hook-6070b6ecbe246d879ce0bdcb`.

0–about0.65s: interlaced hands extend toward camera and rotate palms outward. Untilabout1s: hands return to chest. About1.1–1.75s: screen-left hand rises to head during screen-left neck tilt; eyes close. About1.8–2.7s: opposite hand rises over head for screen-right tilt; screen-left hand lowers to keyboard; eyes remain closed. About2.8–3.2s: head levels, raised hand releases/returns and eyes reopen. Through final3.733333s: both hands resume alternating typing presses; closed lips, relaxed brows, eyes open toward a point **above the lens**, not direct eye contact. Full-resolution112confirms typing/gaze. Corrected existing above-lens gaze labels in opening/early hold without changing the pose, and final beat/state for typing/gaze. Complex hand path is not newly offered: gallery exclusion is explicitly asserted in the regression test.

### Hook49: glasses removal and final questioning grimace — corrected final transition

ID:`explore-paired-hook-ac9df55efb6be6e2fefbcf0e`.

0–about0.4s: glasses on, furrowed brows, pursed lips and screen-right gaze. About0.4–1.23s: both hands take outer corners, pull glasses forward and lower them out of view. Throughabout2.6s: eyes narrow and brow tension deepens; lips remain compact. About2.63s: mouth opens for existing single articulation. At2.666667s frame80jaw is more open. Through final3.066667s frame92jaw eases upward and corners pull back to expose teeth in a tight grimace, with deeply narrowed eyes under tightly furrowed brows. This is not a broad happy smile or a frozen open-jaw peak. Added the last contraction/visible expression and matching endingState. Kept the complete one-what W/AH/T instruction once; extra-time hold uses the finished expression and does not repeat the word.

### Hook50: fingertip at lip and turn — unchanged

ID:`explore-paired-hook-c8b971f4cea086703e106c92`.

Opening: head/gaze screen-left, index fingertip already at lower lip, other fingers curled; brows drawn, jaw open, tongue visible. About0.25–1.25s: head turns gradually toward lens and gaze settles wide there. Through final2.766667s: hand/contact, open jaw, wide lens gaze and brow tension hold. Full-resolution83confirms the final pose. Tongue is already visible in the opening rather than a new protrusion; no extra action added to the motion prompt. Existing turn/hold agrees.

## Native final-frame timing

Last-frame PTS is not its complete display interval. Any generated-time extension must hold the final expression after the last transition.

|Source|Native frames|Last PTS(s)|Final display duration(s)|
|---|---:|---:|---:|
|Hook-46-c8c944|72|2.4|0.033333|
|Hook-46-27717b|72|2.366667|0.033333|
|Hook-47-70a7c9|83|2.733333|0.033333|
|Hook-48-e0bdcb|113|3.733333|0.033333|
|Hook-49-fbcf0e|93|3.066667|0.033333|
|Hook-50-106c92|84|2.766667|0.033333|

## Actual local prompt paths and regressions

- Source-video Recreate: actual getReferenceVideoPrompt with selected reference/source URL contains each correction.
- Starting-frame Recreate: frame0 draft through actual getHookKeyframePromptPreview at source and default duration contains each correction. This verifies local compiler output, not provider image consumption or generated-video quality.
- All129selectable references resolve/source-compile/frame0-compile.48remains absent from gallery; its underlying two prompt paths remain testable without making it selectable.
- Snapshot integrity: only B48/49and public-middle glasses46/47changed.82other records identical, including reclining46/50. Hashes, source/curated metadata, beat count/timing and constraints preserved. Camera changes only for glasses46; openingState changes only48gaze description, without moving its supplied starting pose. Unused legacy plans for middle-backed46/47untouched.
- 39combinedtests PASS: existing hook01–10,11–20,21–30,31–40,41–45 plus new46–50motion-review tests;Hook53,61-onwards,reference addition,approved trims andHook89regressions.
- 2 affectedcontract groups PASS via `--test-name-pattern 'Hooks 46 and 47|Hooks 48, 49' lib/explore/hook-motion-rewrite-contract.test.ts`.
- 3 manual-edit/restore,image-role/audio and invalid-command checks PASS via `--test-name-pattern 'explicit motion edits|video-dependent edits|main/support' lib/explore/hook-keyframe-prompt-preview.test.ts`.
- Tests use `node --import ./scripts/next-server-only-test-loader.mjs --experimental-transform-types --experimental-test-module-mocks --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test`. Exact checks are in new `scripts/hook46-50-motion-review.test.mjs`; no external generation requested.
- Integrity/gallery/frame receipt script:`.tmp/ending-audit-46/verify.mjs`. Scoped ESLint and `git diff --check` PASS on the changed prompt/test files.

Files changed: `lib/explore/hook-keyframe-motion-plans-b.json`, `lib/explore/hook-middle-frame-public.json`, `lib/explore/hook-motion-rewrite-contract.test.ts` (one literal smile assertion), new `scripts/hook46-50-motion-review.test.mjs`, this document, append-only EXPLORE_CONTEXT.md, docs/ai-context/clear.md, docs/ISSUES_LEDGER.md and global C:/Users/chund/.codex/mistakes.md. Evidence/scripts are local temporary artifacts.

Incident:UGC-VID-20261111-HOOK46-50-FIDELITY. Initial ledger tally527was an arithmetic error; machine-derived total is517. Correction appended, history preserved. Prevention: derive totals from decoded per-source frame manifests, never hand-sum prose.

**IMPLEMENTED / LOCALLY VERIFIED:** four canonical prompt corrections, actual compilers and44targetedchecks. **DEPLOYED / OUTPUT VERIFIED: OPEN.** No build/push/deployment/upload/paid generation. No generated starting image or video output was reviewed; acting, identity and anatomy remain untested. Hosted acceptance needs an authorized release and actual output comparison. Next51onward;53and later-ending audits already have earlier receipts, so consult them before repeating work.
