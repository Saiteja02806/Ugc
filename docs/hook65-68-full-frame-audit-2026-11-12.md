# Hooks 65–68: full-frame prompt audit — 12 November 2026

Reviewed **424 native frames**, in 17 sequential contact sheets, plus seven original-resolution follow-ups: 65 frames60/122;66 frame92;67 frames72/78/92;68 frame114. Source hashes verified during extraction. No source media changed. This extends prior ending-only receipts to whole-clip review for these four references.

One narrow correction: Hook67 endingState now holds mostly closed eyelids after the upward roll, agreeing with its already correct last beat. Hooks65/66/68 match and remain unchanged. Starting poses, every timed beat and all source metadata remain unchanged.

## Baseline and source evidence

Baseline HEAD: `4b20932503e3cab343aec185173ebf95355560c`; existing uncommitted work preserved. Current-working-tree baselines: plans-a/b/c.before and middle.before in `.tmp/full-audit-65`. Rollback boundary is Hook67 endingState and the new focused regression, not whole files or HEAD.

All four use the rewrite plan; no curated later anchor is selected for them. The supplied approved image establishes literal t=0. This audit inspected source openings, not a newly generated influencer image. Identity asset IDs and actual approved/generated image quality remain unknown in this audit.

|Hook|Reference ID|SHA-256|Frames|Last PTS|Last display hold|
|---|---|---|---:|---:|---:|
|Hook 65|explore-paired-hook-75b1b07ece3bdd13302c96c0|e7b03e08f5b65fc299c567e31fcaec60c99c99717f6f71239a49b236669443ca|123|4.066667|0.033333|
|Hook 66|explore-paired-hook-f0917e5ac7271343ebe3cded|c99eb8c79bbe255a07e42158c98e6a6e7b20ddca24187755589e064c89bf5c50|93|3.066667|0.033333|
|Hook 67|explore-paired-hook-caceb6cb43d6e62137cf9892|923b786dd67b219c34d29e4011429fb56a3c1bdfdb9039480423beb595df4631|93|3.066667|0.033333|
|Hook 68|explore-paired-hook-ac9ab2b1ecf8c6ab095fcc82|d864c622b2a8534724d126def5d50c02369e1dc4641b86bdcc3adcaa30ac26ad|115|3.8|0.033333|

Each is one continuous portrait shot; overlaid captions remain present in source evidence and are excluded by the existing text-removal instruction. No cutaway or dark tail found. All indices/PTS/display durations and exact local source paths are in `.tmp/full-audit-65/ending-review-receipt.json`; original probe metadata retained per source. Timing rows below are source-clock intervals, rounded by the existing compiler. They cover every source interval through the last display hold. Tiny preparatory drift is not treated as a separate gesture.

## Source-to-assembled-prompt comparison

### Hook 65

|Source interval(s)|Visible camera/body/hand/eyes and expression|Actual assembled clause|Gap / decision|
|---|---|---|---|
|0–1.43|Low view; wide eyes/open jaw and raised inward-drawn brows hold. Hand low.|“0â€“1.43s: Hold very wide eyes and open mouth in the low selfie view.”|none|
|1.43–1.67|Screen-left hand rises, back/nails toward camera.|“1.43â€“1.67s: The screen-left hand rises toward the open mouth with its back toward the lens.”|none|
|1.67–1.93|Head turns screen-left; fingers approach lips; eyes close/reopen wide toward that side.|“1.67â€“1.93s: The head turns slightly toward screen-left. The fingers reach the lips. The eyes close once and reopen wide toward screen-left.”|none|
|1.93–2.37|Head returns toward lens; palm settles across mouth/base of nose; back visible. Eyes return lensward.|“1.93â€“2.37s: The head comes back toward the lens. The palm settles against the mouth, with the fingers along the base of the nose and the back of the hand visible. The eyes return wide to the lens.”|none|
|2.37–3.23|Covered-mouth wide-eyed hold.|“2.37â€“3.23s: Hold wide-eyed covered-mouth stare.”|none|
|3.23–3.43|Eyes close and reopen; same hand maintains contact.|“3.23â€“3.43s: Close then reopen eyes, hand remaining in contact.”|none|
|3.43–3.73|Wide lensward gaze, hand remains across mouth.|“3.43â€“3.73s: The eyes stay wide on the lens. The palm stays on the mouth.”|none|
|3.73–4.1|View tips upward; face lower and overhead geometry expands. Brief late flare clears by final frame. Covered mouth and wide eyes remain. Physical unseen-hand phone explanation is inferred from the framing change.|“3.73â€“4.1s: The unseen hand tips the recording phone up slightly. The face drops lower in the frame as more of the overhead structure comes into view. A brief flare washes across and clears. The same palm stays on the mouth.”|none|

Final assembled state: “The hand covers the lower face and the reopened eyes remain wide beneath lifted brows.”

Camera verdict: truthful. Prompt coverage verdict after correction: COMPLETE for observed meaningful action sequence; native timing is frame evidence, compiled decimal clocks retain existing rounding. No unrelated rewrite. Confidence high for contact/sequence/final lids; exact unseen phone grip is inferred, not visible.

### Hook 66

|Source interval(s)|Visible camera/body/hand/eyes and expression|Actual assembled clause|Gap / decision|
|---|---|---|---|
|0–0.87|Chin rests on sleeve-covered screen-left fist; head tilted toward support; closed smile and lensward relaxed eyes. Fixed composition; fan rotates.|“0â€“0.87s: The chin stays on the cuff-covered fist and the closed-lip smile holds. The eyes rest near the lens.”|none|
|0.87–1.06|Lids close, reopen looking up screen-left. Chin support holds.|“0.87â€“1.06s: The lids close briefly, then reopen looking up toward screen-left.”|none|
|1.06–1.87|Up-left gaze held with same small smile and support.|“1.06â€“1.87s: The eyes hold up toward screen-left.”|none|
|1.87–3.1|Lids close, then reopen lensward; final eyes relaxed/narrowed, lips closed with lifted corners. No hand release.|“1.87â€“3.1s: The eyes close briefly, then return toward the lens above the same smile.”|none|

Final assembled state: “The chin remains supported and the relaxed smile faces the lens.”

Camera verdict: truthful. Prompt coverage verdict after correction: COMPLETE for observed meaningful action sequence; native timing is frame evidence, compiled decimal clocks retain existing rounding. No unrelated rewrite. Confidence high for contact/sequence/final lids; exact unseen phone grip is inferred, not visible.

### Hook 67

|Source interval(s)|Visible camera/body/hand/eyes and expression|Actual assembled clause|Gap / decision|
|---|---|---|---|
|0–1.53|Palm already flat at screen-left temple; fingers upright, side/back visible. Eyes screen-right; mouth relaxed behind collar. Small handheld drift.|“0â€“1.53s: Keep palm flat at temple, subdued sideward screen-right stare and relaxed lips behind high collar.”|none|
|1.53–1.83|Eyes slowly close while hand contact stays fixed.|“1.53â€“1.83s: Close eyes slowly, hand never leaving temple.”|none|
|1.83–2.37|Eyes reopen toward lens and hold.|“1.83â€“2.37s: Reopen eyes toward lens and hold.”|none|
|2.37–2.6|Gaze rolls upward while lids narrow.|“2.37â€“2.6s: Roll gaze upward and let eyelids narrow.”|none|
|2.6–3.1|Lids remain mostly closed; hand stays temple. Restrained expression, no open-jaw reaction. Final image has slight motion blur/drift, no new gesture.|“2.6â€“3.1s: Finish with eyes mostly closed in restrained exasperation, palm still fixed at temple.”|Final beat matched; old endingState repeated upward roll. Corrected final state only.|

Final assembled state: “The screen-left palm remains pressed to the temple. After the upward eye roll, the eyelids stay mostly closed in the final pose.”

Camera verdict: truthful. Prompt coverage verdict after correction: COMPLETE for observed meaningful action sequence; native timing is frame evidence, compiled decimal clocks retain existing rounding. No unrelated rewrite. Confidence high for contact/sequence/final lids; exact unseen phone grip is inferred, not visible.

### Hook 68

|Source interval(s)|Visible camera/body/hand/eyes and expression|Actual assembled clause|Gap / decision|
|---|---|---|---|
|0–1.2|Car view stable. Closed smile, lensward eyes, relaxed hands cheek/shoulder; small preparatory finger drift.|“0â€“1.2s: Hold the small closed-lip smile with relaxed hands beside cheek and shoulder.”|none|
|1.2–1.85|Hands move inward to mouth: screen-left horizontal, screen-right diagonal; backs/nails visible, fingertips meet. Smile remains behind fingers.|“1.2â€“1.85s: Both hands move inward. The screen-left fingers slide across the lips horizontally, and the screen-right fingers come up diagonally, with the fingertips meeting across the mouth. The camera sees the backs of both hands.”|none|
|1.85–2.72|Hands hold across mouth, eyes visible.|“1.85â€“2.72s: The hands stay across the mouth with the eyes visible above them.”|none|
|2.72–3.4|Eyes briefly close then look screen-left; mouth begins opening behind fingers.|“2.72â€“3.4s: The lids briefly close and reopen looking toward screen-left. The hands stay near the lips as the mouth starts opening.”|none|
|3.4–3.57|Second brief eye closure then return toward lens. Jaw already open.|“3.4â€“3.57s: The eyes close briefly, then reopen toward the lens. The mouth is already open behind the fingers.”|none|
|3.57–3.833333|Hands lower below lips; fingertips remain near one another. Final open smile shows teeth, relaxed lensward eyes.|“3.57â€“3.83s: Both hands lower just below the lips, revealing the open smile. The fingertips stay near each other. The eyes stay on the lens.”|none|

Final assembled state: “Both hands stay just below the lips as the performer smiles openly toward the lens.”

Camera verdict: truthful. Prompt coverage verdict after correction: COMPLETE for observed meaningful action sequence; native timing is frame evidence, compiled decimal clocks retain existing rounding. No unrelated rewrite. Confidence high for contact/sequence/final lids; exact unseen phone grip is inferred, not visible.

## Correction and local wiring

Old67 endingState: “The hand remains at the temple while the eyes roll upward beneath narrowed lids.”

Replacement: “The screen-left palm remains pressed to the temple. After the upward eye roll, the eyelids stay mostly closed in the final pose.”

Frames72/78/92 checked at original resolution: roll/narrowing precedes the mostly closed final hold. This corrects a state-versus-transition ambiguity; it does not add another blink. Prior match verdict is superseded only for this endingState. Reason prior review accepted it remains UNKNOWN. Incident UGC-VID-20261112-HOOK67-END-HOLD.

|Path / invariant|Evidence and status|
|---|---|
|Selected source ID/hash → rewrite C → source-video prompt|VERIFIED locally with getReferenceVideoPrompt; corrected final state present, old wording absent|
|Literal frame0 draft → preview validation/animation compiler|VERIFIED locally via real create/update draft and getHookKeyframePromptPreview at source/default durations|
|Retiming/final hold|VERIFIED local preview compiles at both durations and retains corrected final state; all PHASE bounds unchanged|
|Siblings/gallery|VERIFIED129 selectable source lookups/frame0 compiles;126 other snapshot records identical;48 remains excluded|
|Protected state|All opening/camera/constraints/source hashes/beat counts/timing/beat actions unchanged, including67; only its endingState differs|
|Existing manual override/restore, photo roles/audio and invalid commands|Three targeted existing preview checks PASS|
|Hosted request, saved production job, worker/provider input and displayed generated result|NOT TESTED; production activation and actual visual adherence OPEN|

No shared frontend/compiler/API/schema/worker code changed. Static trace: hook-keyframe-motion.ts loads rewrite C; reference-video-prompts.ts resolves the hash-bound reviewed candidate and hookMotionPlanDirections; frame0 preview uses the same candidate through validation and animation compilation. Real local consumers exercised, external service boundary not exercised. Previously saved explicit manual instructions remain user-authored; no frozen request is mutated.

## Checks and scope

- `scripts/hook65-68-full-motion-review.test.mjs`: four dual-compiler/source-default-duration checks PASS.
- Combined earlier motion/ending/reference-addition/trim/Hook89/reclassified checks plus this batch:52PASS; three existing manual/identity/audio/error checks:3PASS. Total55.
- `.tmp/full-audit-65/verify.mjs`: only67endingState changed;126sibling records preserved;129gallery references compile.
- Runtime: `node --import ./scripts/next-server-only-test-loader.mjs --experimental-transform-types --experimental-test-module-mocks --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test` with the scoped scripts; manual check adds `--test-name-pattern` for explicit motion edits, video-dependent edits and main/support.
- New permanent test ESLint PASS. Scoped whitespace check recorded below after final documentation writes.
- Final assembled source prompts saved to `.tmp/full-audit-65/assembled-source-prompts.json` and inspected.

Preflight applied frame-analysis, camera/body/hand/eyes with required ending gate, video-prompt, starting-frame/opening routing, source-prompt-completeness, context/protected-contract and cross-feature/feature-wiring procedures. Current continuation reread the camera, frame-analysis, video-prompt, starting-frame, opening/completeness and global regression/wiring skills; relevant recent ledger/context sections and ending contracts read, not all historical ledgers freshly reread in full.

Changed files: lib/explore/hook-keyframe-motion-plans-c.json; new scripts/hook65-68-full-motion-review.test.mjs; this audit; append-only docs/ai-context/clear.md,docs/ISSUES_LEDGER.md,EXPLORE_CONTEXT.md and C:/Users/chund/.codex/mistakes.md. Scratch evidence in .tmp/full-audit-65.

**IMPLEMENTED / LOCALLY VERIFIED:** one ending-state correction;65/66/68 unchanged. **DEPLOYED / OUTPUT VERIFIED: OPEN.** No build, push, deployment, upload, trim or paid generation. Actual generated identity, first-frame use, anatomy and performance require authorized output review; tests do not prove these. Next full-clip batch69onward.
`git diff --check` on final scoped prompt/test/docs/context files: PASS (exit0; line-ending normalization notices only).
