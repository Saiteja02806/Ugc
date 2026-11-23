# Hooks 31–40: frame and ending audit — 11 November 2026

Source verification: all **898 native frames** across ten source videos inspected in sequential contact sheets. Source SHA-256 checked before extraction. Full-resolution follow-ups:31 frames0/14/36/68;32 frame92;34 frame110;35 frames0/50/104;36 frames0/47;38 frames0/62;39 frames114/115;40 frame134. Machine frame/PTS/display-duration receipt: `.tmp/ending-audit-31/ending-review-receipt.json`.

The source opening is supplied as the literal first frame. Corrections describe its held pose and subsequent changes; they do not request a new opening pose. Source bindings, beat timing, recording-phone direction and all other records are preserved. Apply phone, body, hand, then eyes when those channels change. No new movement is inferred from an emotion label.

## Frame observations and decisions

Times below are approximate source presentation times, not claims that every gesture starts exactly on a beat boundary. The receipt contains every native timestamp.

- **31 — corrected.** 0s: glasses already on head; screen-right hand cups lower mouth/cheek; back of hand/fingers visible, not palm. Eyes initially slightly screen-left. About0.3–0.8s: eyes settle on lens. About0.9–2.0s: look screen-left. About2.07s through final2.267s: eyes return toward lens with slightly lowered upper lids; teeth remain visible above/beside fingers. Corrected all hand-side/surface references and the gaze sequence, including endingState. No new hand gesture or camera approach added.
- **32 — corrected.** Glasses lift from eyes to head; lips purse and gaze moves screen-right. About1.83–2.67s: hands rise over mouth/nose, showing backs and pink nails rather than palms. Final2.67–3.067s: blink, screen-right hand lowers; screen-left stays over mouth and beside nose; small smile visible beside fingers. Final eyes open slightly screen-right with relaxed upper lids. Corrected only hand surfaces and final description.
- **33 — unchanged.** Screen-right hand lifts glasses to head; mouth opens to a tooth-showing smile; hand lowers around1.2–1.3s. Final2.133s retains the upward screen-left wide gaze, exposed teeth and glasses on head. Existing prompt agrees.
- **34 — corrected.** Seated/laptop look, then lens and brow tension; hands remove headphones forward/down to chest. Gaze returns laptop, followed by a blink around3.1–3.27s. About3.3s onward: free screen-left hand first curls then opens/spreads toward camera. Final3.733s shows the spread palm, not a held index point. Screen-right hand keeps headphones at chest. Final eyes narrow toward lens under drawn brows; lips release the press into a small rounded opening. Replaced only final beat/state.
- **35 — corrected final detail.** Hand covers mouth until about1.4s, slides to cheek, then travels back across nose toward opposite under-eye contact. About3.0–3.467s: fingertips rest under screen-left eye; that eyelid narrows at contact; other eye stays open, gaze lifted. Lips closed with slightly downturned corners, tense/slightly raised inner brows; tear on screen-right cheek. Added these visible final cues to the live curated-middle record. Fine horizontal gaze direction is hard to establish because hair/contact obscure the irises: ending says lifted, rather than adding a new precise horizontal claim. Earlier gaze wording is retained, not independently certified to that precision.
- **36 — unchanged.** Starts looking screen-left with drawn brows and small closed smile. Screen-left hand rises around0.3s and rotates palm-up around0.7s; final1.6s keeps it at chest, gaze near lens/slightly screen-left and small asymmetric closed smile. Existing plan agrees; no speculative gaze reversal.
- **37 — unchanged.** Initial head/gaze screen-left and closed lips; head levels, lips part and gaze reaches lens. Natural blinks around1.5s and2.6s. Final3.2s head and eyes return screen-left with lips parted. Existing plan agrees.
- **38 — corrected final head posture.** Starts tilted screen-right, open mouth and lowered tablet gaze. About1.2s mouth closes into small smile. Head rocks back toward upright; final2.133s retains only a slight screen-right tilt rather than stopping tilted screen-left. Preserved existing tablet/gaze sequence and camera line; corrected final body direction/posture only.
- **39 — corrected final mouth transition.** Sunglasses lower to chin, mouth and eyes open wide; glasses leave picture and head/gaze rock. Last beat: recording phone moves closer and screen-left fingertips return to forehead. Frame114 at3.8s has pursed lips; **last native frame115 at3.866667s reopens into a small rounded mouth**. Ending now describes purse then release, and the final rounded opening, rather than freezing the preceding purse. Wide lens gaze stays. Both last frames checked at full resolution.
- **40 — corrected final gaze/expression.** Initially seated looking down at tablet; brow tension/lens glance, then look screen-left and lean forward. Screen-right hand raises pink stylus about3.47–3.83s, palm visible. Final4.466667s has gaze returned toward lens, open lids, brows drawn up/together and a small rounded parted mouth. Stylus remains upright, screen-left hand low. Corrected final beat/state; earlier screen-left glance preserved.

## Final-frame timing

Native frame PTS is separate from the container duration and from extra generated hold time. EndingState describes the last visible expression so any compiler-added hold continues that expression.

|Hook|Native frames|Last PTS (s)|Last packet display duration (s)|
|---|---:|---:|---:|
|Hook 31|69|2.266667|0.133333|
|Hook 32|93|3.066667|0.033333|
|Hook 33|64|2.133333|0.033333|
|Hook 34|111|3.733333|0.033333|
|Hook 35|105|3.466667|0.033333|
|Hook 36|48|1.6|0.033333|
|Hook 37|94|3.2|0.033333|
|Hook 38|63|2.133333|0.033333|
|Hook 39|116|3.866667|0.033333|
|Hook 40|135|4.466667|0.067318|

## Authoritative files and verification

- Rewrite plans A:31/32/34. Rewrite plans B:38/40. Curated public-middle record:35/39. Unused legacy rewrite records for35/39 were not changed.
- Snapshot comparison against this turn's dirty baseline: exactly seven records changed;79 sibling records identical. Source hashes, camera lines, beat counts/timings and source/curated-frame metadata preserved. Matching33/36/37 unchanged.
- Both actual local compilers exercised: source-video `getReferenceVideoPrompt` and starting-frame `getHookKeyframePromptPreview` with frame0 at source and default duration. All seven corrected descriptions appear; obsolete conflicting phrases are absent.
- All129 selectable Hook references resolve and compile through source-video and frame0 paths.
- 31 combined regression tests PASS (new seven plus earlier correction, media-addition, trim and Hook89 tests);four affected contract groups PASS;three manual-edit/restore, image-role/audio and invalid-command checks PASS. One older Hook40 literal assertion initially expected “stylus stays upright”; updated to the equivalent explicit hand wording and reran all four affected groups successfully.
- Scoped ESLint and `git diff --check` PASS on the changed prompt/test files.

**IMPLEMENTED / LOCALLY VERIFIED:** canonical prompt data, both real local compilers and scoped regressions. **DEPLOYED / OUTPUT VERIFIED: OPEN.** No build, push, deployment, upload or paid generation. Provider-side attached-image consumption and generated acting quality require actual authorized output review. Exact fine horizontal gaze in35 remains limited by occlusion; do not infer certainty from string tests.

Next batch:41 onward. Project incident:UGC-VID-20261111-HOOK31-40-FIDELITY; append-only records in docs/ai-context/clear.md and docs/ISSUES_LEDGER.md.
