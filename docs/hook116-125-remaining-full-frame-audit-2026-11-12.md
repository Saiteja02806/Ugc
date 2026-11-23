# Remaining lighter-review Hooks: full source and prompt audit - 12 November 2026

Hooks **116, 117, 121, 123, 124 and 125** were reviewed through every decoded frame. **533 native frames, 20 sequential sheets and 25 full-resolution follow-ups** were inspected. This completes the six-item historical lighter-review queue. It does not claim a fresh review of every previously audited reference today.

Three local prompt records changed: **116** camera-phase timing, **117** gaze/pen release, **123** two early partial eyelid dips. **121, 124 and 125 remain unchanged.** All six final expressions match their existing ending states. Hook112's earlier correction remains active in the local source lookup and frame-zero preview tests.

## Scope and preflight receipt

The baseline was the current dirty worktree, not HEAD. Snapshots in `.tmp/full-audit-116` capture A/B/C/public-middle/notbeen2 records before edits. Only `lib/explore/hook-notbeen2-motion.json` application data was changed, limited to three records' beats. Opening state, endingState, camera prose, constraints, source hashes/durations, review flags and all other metadata are identical. Saved/frozen requests and explicit manual instructions were not rewritten. Rollback boundary: restore only these three entries' beats from `notbeen2.before`, preserving all unrelated edits.

Actually read: supplied AGENTS instructions and repository preflight; protected `docs/ai-context/nonnegotiables.md`; relevant current EXPLORE_CONTEXT/clear/global-mistake entries under the persistent user-approved PROMPT-CONTEXT-EXCEPTION-20261112. The broad historical reread is waived only for these prompt-only batches. Skills read: ugc-context-memory, ugc-immutable-contracts, ugc-frame-analysis, ugc-camera-hand-prompt including ending-frame review, ugc-video-prompt, ugc-opening-frame-prompt, ugc-starting-frame, ugc-source-prompt-completeness, ugc-regression-gate; cross-feature-regression and verify-feature-wiring. `python tools/preflight.py --repo . --task ...` passed discoverability/readability; it is not proof of semantic reading or user-facing behavior.

Prevention rules applied: original elapsed t=0 still only; source/identity roles separate; no repeated what articulation; no travel percentages; phone movement distinguished from body/held props; visible hand surface and screen side; partial lid dips distinguished from full closures; actual final native frame and display hold checked. Approved121trim,89versionB,126/130trims and48/84/101 exclusions preserved. No new identity/starting image was supplied/generated, so its visual quality is NOT VERIFIED.

## Source facts

All six are H.264 portrait sources at30fps with no muxed audio streams. This is a silent performance audit, not a transcript/listening claim. Hashes were verified before extraction. All clips are one continuous shot;117 pickup blur is not a scene cut.121 uses the exact approved trimmed hash. First decoded PTS offsets in116/124/125 are retained; elapsed time starts at the first decoded frame, avoiding the misleading container duration.

| Hook | Canonical reference ID | SHA-256 | Native frames | First PTS | Last PTS | Last display | Elapsed action |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Hook 116 | explore-paired-hook-463165a281dab247a37fd485 | 12d99a76a2a6d6202eabf0fbd68364c0fa1b12f235edd623f3eaee0d932bffc3 | 102 | 0.066016 | 3.432682 | 0.033333 | 3.399999 |
| Hook 117 | explore-paired-hook-457f2c213909e385e7ca9463 | aa3ca681de14f390e0e0893e5a7b7ed91941025d9a3417f7f25233af2e1b84c3 | 119 | 0.000000 | 3.933333 | 0.033333 | 3.966666 |
| Hook 121 | explore-paired-hook-8d1bbacd825c45f74e3eb78a | 8caa12e6de5bc31c4d5393369bb6635dde87918dc2e146ac048b286afee56cf4 | 78 | 0.000000 | 2.566667 | 0.033333 | 2.600000 |
| Hook 123 | explore-paired-hook-ff0b0f9fa6d78a532749579f | 6fb3f52cc77e1a227918763a0d738e95f8a9d3f276c1966843d7ce2e07f3f931 | 81 | 0.000000 | 2.666667 | 0.033333 | 2.700000 |
| Hook 124 | explore-paired-hook-4554cba41f382eeaaf0b6569 | 6a65ca4890354e4b0cb343fe78335b10a3a75f750e1401644cb857398100583a | 90 | 0.066016 | 3.032682 | 0.033333 | 2.999999 |
| Hook 125 | explore-paired-hook-37ff10bf5f70a58eb9cd263b | 6daa2489bac20e1a3fb95131818b293d651257c397a5a00e3382fa2b4d83f397 | 63 | 0.066016 | 2.132682 | 0.033333 | 2.099999 |

Full source paths, exact native frame indices, PTS and display durations are recorded in `.tmp/full-audit-116/ending-review-receipt.json`; stream metadata in each source directory's `streams.json`. Full-resolution images reviewed:11668/69/71/77/101;11745/48/60/63/65/67/70/75/77/78/118;12177;12317/40/41/61/76/80;12489;12562. All native-frame sheets were viewed, including the complete final transition and last frame of each source.

## Source-to-current-compiled clause comparison

Each clause below comes from the actual `getReferenceVideoPrompt` result captured in `assembled-after.json`, not a hand-written draft. Timings are elapsed source seconds. The frame-zero animation preview separately rounds normalized phase fractions before scaling; that existing formatting can differ slightly from these source clocks. Ownership/motion of an unseen recording phone is a physical inference from changing framing; the visible crop changes themselves are observed. Motion blur/glasses reflections are not proof of full lid closure.

### Hook 116

| Actual source-clock clause | Native-frame observation / comparison |
| --- | --- |
| 0–0.67s: Hold the wide eyes and pursed skeptical lips, with no glasses on the face. | Frames0-19: warm close selfie, eyes wide toward lens, raised brows, pursed closed lips, glasses absent; supplied still establishes this pose. |
| 0.67–1.27s: Let the lips soften into a small amused smile as the unseen hand edges the recording phone closer. | Frames20-37: corners soften into a small closed-lip smile; view approaches. No full eye closure asserted. |
| 1.27–1.77s: Raise black eyeglasses from below the frame with the screen-right hand and guide them toward the nose. | Frames38-52: screen-right hand raises black glasses from lower foreground; rims approach nose, outer temple passes screen-right. |
| 1.77–2.27s: Seat the glasses over the nose and ears. Keep the fingertips at the screen-right temple corner while the smile continues. | Frames53-68: glasses seat over nose/ears; fingertips stay at screen-right temple; smile persists, eyes slightly narrower than opening. |
| 2.27–2.37s: Release the glasses and lower the hand, leaving the glasses on. | Frames68-71: hand releases outer corner and leaves the picture by2.37. Full68/69/71 confirm the boundary. |
| 2.37–3s: Tip that phone briefly upward with a small bob, showing more ceiling and moving the face lower. | Frames71-89: view tips up, more ceiling enters and face sits lower; full77 shows changed framing before the old2.57 onset. New onset2.37. |
| 3–3.4s: Push the phone in to the face until the glasses and one eye fill the frame. Leave the glasses on. | Frames90-101: recording view approaches to extreme glasses/eye crop. Full101 shows open eye behind reflected lens, brow/bridge dominant; mouth cropped out, so no unseen final mouth shape is claimed. |

CAMERA: The unseen hand brings the recording phone gradually closer. After the glasses are on, it tips the phone upward, then pushes the phone in until the face is an extreme crop. Do not use a smooth digital zoom.

ENDING STATE: An extreme cropped face with the glasses on, the bridge and a lens filling much of the image.

Verdict: **COMPLETE after the scoped refinement** for the meaningful performance at the documented phase precision. Camera: truthful. Generated adherence: NOT VERIFIED.

### Hook 117

| Actual source-clock clause | Native-frame observation / comparison |
| --- | --- |
| 0–1.5s: Hold the open-mouth puzzled stare toward the laptop. Keep the hands low at the desk and the pink pen gripped. | Frames0-44: stable desk view, leaning forward in black sleeves, mouth open, brows drawn, eyes toward screen-left laptop; pink pen held screen-left, free hand across notebook. |
| 1.5–1.9s: Bring the eyes nearer the lens and hold with open lids, keeping the mouth parted and the brows drawn. | Frames45-56: eyes turn nearer lens and remain open; full45/48 verify change before hand action. Head/body retain desk posture. |
| 1.9–2.17s: Return the eyes toward the laptop on screen-left, with the lids still open. | Frames57-64: eyes return toward screen-left laptop; full60/63 show sideward position, not a blink. |
| 2.17–2.57s: Lower the pink pen with the screen-left hand and release it onto the desk beside the notebook. The pen stays on the desk. | Frames65-76: pen lowers from horizontal grip, becomes upright near desk and is released beside notebook. Full65/67/70/75 show sequence; pen visible resting by78. Previous instruction to retain it contradicted this. |
| 2.57–2.9s: Reach the free screen-right hand toward the recording phone, with the back of that hand visible as it passes through the foreground. Bring the eyes nearer the lens again, with the lids open. | Frames77-86: free screen-right hand reaches camera through foreground, back of hand visible; eyes return nearer lens. Full77/78 confirm pen stays on desk and nearer-lens gaze. |
| 2.9–3.03s: Lift the recording phone off the desk. The picture blurs and swings sideways across the laptop keyboard, and the body slides partly off screen-right. This is the phone being picked up, not a digital zoom. | Frames87-93: camera pickup begins with blur and lateral swing past keyboard; body exits screen-right due to reframing, not an instructed body turn. |
| 3.03–3.5s: Keep lifting that phone so it tips up across the ceiling and pendant, then bring it back down toward the face. | Frames94-104: phone pickup carries view up past ceiling/pendant, then down toward face. Motion blur limits precise lid judgments; no unsupported blink added. |
| 3.5–3.97s: Settle the phone close under the face. Finish on this low-angle frontal reaction, mouth parted and brows drawn, with the hands out of the tight crop. | Frames105-118: low-angle close frontal face, brows drawn, mouth parted, lensward open eyes, hands out of crop; full118 confirms questioning reaction without smile. |

CAMERA: The recording phone starts low at the desk. One hand picks it up, so the picture swings across the laptop keyboard, tips up through the ceiling, and comes back down close under the face. Do not use a smooth digital zoom.

ENDING STATE: A close front face below the ceiling pendant, mouth parted, brows drawn, and the hands out of the tight crop.

Verdict: **COMPLETE after the scoped refinement** for the meaningful performance at the documented phase precision. Camera: truthful. Generated adherence: NOT VERIFIED.

### Hook 121

| Actual source-clock clause | Native-frame observation / comparison |
| --- | --- |
| 0–1.5s: Hold the hand under the chin, with the lips slightly parted and the eyes toward the lens. | Frames0-44: close selfie below fan, screen-right chin-support hand showing back/curled fingers, slightly parted lips, lensward questioning eyes; starting image already contains contact. |
| 1.5–1.9s: The unseen hand tips the recording phone up and draws it farther away, leaving the face smaller and lower beneath more ceiling and the fan. Lower the screen-right hand from the chin. Open the mouth and keep the eyes toward the lens. | Frames45-56: view moves away/tips up so face shrinks and ceiling opens; chin hand lowers, mouth opens, eyes remain generally lensward. |
| 1.9–2.6s: Hold the open mouth and the direct look, with the hand out of view. | Frames57-77: smaller lower face below fan, mouth remains open with teeth visible, brows mildly drawn and eyes open/lensward; full77 includes last display hold. Approved2.600s trim ends on face, no laptop/screen cut. |

CAMERA: The unseen hand tips the recording phone upward and draws it away. The face gets smaller and settles low in the frame as more ceiling opens around the fan. Do not use a smooth digital zoom.

ENDING STATE: The smaller face sits low beneath the fan, with the mouth open, the eyes toward the lens and the chin hand lowered.

Verdict: **COMPLETE; matching record retained** for the meaningful performance at the documented phase precision. Camera: truthful. Generated adherence: NOT VERIFIED.

### Hook 123

| Actual source-clock clause | Native-frame observation / comparison |
| --- | --- |
| 0–0.53s: Hold the same hand across the forehead, with closed skeptical lips and the eyes toward the lens. | Frames0-15: screen-left fingertips across forehead, backs facing camera; direct open eyes, closed/pursed skeptical lips, stable chest/head framing. |
| 0.53–0.7s: Briefly narrow the upper lids to thin slits, then reopen the eyes toward the lens. | Frames16-20: upper lids dip to narrow slits and reopen; full17 shows limited opening, not proof of complete closure. Explicit partial dip replaces vague wording. |
| 0.7–1.3s: Hold the direct gaze with the lids open and the same forehead contact. | Frames21-38: eyes reopen toward lens and hold; hand/closed lips stay put. |
| 1.3–1.47s: Briefly narrow the upper lids to thin slits again, then reopen the eyes toward the lens. | Frames39-44: second partial upper-lid dip and reopening; full40/41 retain a slit. Do not turn it into a full blink. |
| 1.47–2s: Hold the direct gaze with the lids open and the same forehead contact. | Frames45-59: direct open eyes, same forehead fingertips and skeptical closed lips. |
| 2–2.3s: Briefly close and reopen the eyes. The screen-left fingertips stay against the forehead, with their backs facing the lens. | Frames60-68: existing brief complete eye closure then reopening; full61 confirms closed lids. Forehead contact and hand surface unchanged. |
| 2.3–2.7s: Hold the same forehead contact and direct gaze, then close the eyelids again through the final frame. | Frames69-80: direct eyes briefly hold, then close again around75-76 and remain closed through final80. Full76/80 confirm ending; no smile, head turn or hand release. |

CAMERA: A steady close selfie.

ENDING STATE: The same fingertips rest across the forehead, the lips stay closed and the eyelids finish closed.

Verdict: **COMPLETE after the scoped refinement** for the meaningful performance at the documented phase precision. Camera: truthful. Generated adherence: NOT VERIFIED.

### Hook 124

| Actual source-clock clause | Native-frame observation / comparison |
| --- | --- |
| 0–1.1s: Hold the glasses over the eyes and the hand at the outer corner. Keep the mouth only slightly parted. | Frames0-32: orange-tinted glasses over eyes, screen-left hand at outer corner, drawn brows and slightly parted lips; seated close framing stays stable. |
| 1.1–1.6s: Pull the glasses down with that same screen-left hand, across the eyes and mouth and out through the bottom of the frame. Keep the mouth only slightly parted. | Frames33-47: same hand pulls glasses down past eyes/mouth toward bottom edge; body/camera remain nearly fixed. |
| 1.6–2s: Stretch one what across this hold, and form it only this once: start the W, keep the AH open and held for the whole beat, and land the T only at the end. | Frames48-59: mouth rounds/opens then settles while glasses remain off; retained single-articulation instruction is not new speech inferred from silent lip shapes. |
| 2–3s: The one word has already finished, so leave the mouth slightly parted and look down. This is a face shape, not another word. Leave the glasses off below the frame. | Frames60-89: lips briefly purse and relax parted, brows remain knitted, eyes lowered with squint; full89 confirms questioning expression without smile and glasses off face. A temple/prop edge can remain at lower border; no second articulation added. |

CAMERA: The recording phone stays at one distance in the unseen hand. The glasses leave because the screen-left hand pulls them down and out through the bottom, not because the phone moves. Do not use a smooth digital zoom.

ENDING STATE: The glasses are off below the frame, the mouth is still slightly parted, and the eyes look down.

Verdict: **COMPLETE; matching record retained** for the meaningful performance at the documented phase precision. Camera: truthful. Generated adherence: NOT VERIFIED.

### Hook 125

| Actual source-clock clause | Native-frame observation / comparison |
| --- | --- |
| 0–0.9s: Stretch one what across this opening hold, and form it only this once: the jaw is already open on the AH, keep that opening held, and land the T only at the end. | Frames0-26: low close wet-hair face, deeply drawn brows, already open rounded jaw; eyes become more lensward. Opening is already present, not a new jaw-drop instruction. |
| 0.9–1.1s: The one word has already finished, so close the lips and hold that closed shape. This is a face shape, not another word. | Frames27-32: lips close into held compressed shape after opening; no repeated word instruction. |
| 1.1–2.1s: Open into the laugh and settle into a squinting smile as the holding arm pushes the recording phone away from the face and tips it upward. Do not form that word again. | Frames33-62: mouth opens into laugh, teeth-visible squinting smile settles as view draws away and tips up, face shrinks under more ceiling/light. Full62 confirms final smile, drawn brow and narrowed lensward eyes; jaw is not held at opening peak. |

CAMERA: The recording phone starts close under the face. As the smile arrives, the holding arm pushes the phone away from the body and tips it upward, so the face gets smaller and more ceiling enters. Do not use a smooth digital zoom.

ENDING STATE: A squinting smile on a smaller face, with more ceiling above and the jaw no longer held open.

Verdict: **COMPLETE; matching record retained** for the meaningful performance at the documented phase precision. Camera: truthful. Generated adherence: NOT VERIFIED.

## Corrections and why they were warranted

- **116:** hand-release endpoint/upward-tip onset moved from about2.57s to2.37s. Full68/69/71/77 show hand leaving and more ceiling entering before the old camera phase. All action prose and final extreme crop are unchanged. Source clocks now2.27-2.37 hand release and2.37-3 upward tip, followed by existing3-3.4 approach.
- **117:** the old opening laptop hold continued until2.2s although eyes moved nearer the lens earlier. New1.5-1.9 nearer-lens gaze and1.9-2.17 laptop return restore the visible eye path. The old text lifted the pen hand and kept the pen until out of view; it now lowers/releases the pen on the desk2.17-2.57, then names the free screen-right hand's foreground reach and lensward return2.57-2.9. Existing pickup/ceiling/close-face ending beats are identical.
- **123:** two early partial lid dips around.53-.7 and1.3-1.47 are now explicit, separated by open lensward holds. Full17/40/41 show narrow slits, so no extra full closure was invented. Existing2s blink and final closed-eye beat are identical.

These are source-supported corrections. Matching endings were not rewritten merely to add detail. No source videos, prepared frames, index files, gallery placement, UI, API, shared compiler, provider selection or generation settings changed.

## Consumer mapping and final verification

| Path / invariant | Final evidence | Status |
| --- | --- | --- |
| Release ID/hash -> notbeen2 source-performance lookup | Canonical release records -> `reference-video-prompts.ts` -> real `getReferenceVideoPrompt` output; exact corrected source clocks and text asserted | VERIFIED locally |
| ID/hash + literal frame0 -> reviewed plan -> animation preview | `hook-keyframe-motion.ts` candidate -> `hookMotionPlanDirections` -> real `getHookKeyframePromptPreview`, tested with explicit source duration and default fallback | VERIFIED locally |
| Earlier112 correction and older prompt regressions | Existing112-115 and earlier motion/ending suites run on final data | VERIFIED locally |
| Neighboring records / ending-state metadata |145snapshotrecords; only116/117/123beats differ,142siblings identical;117last3beats and123last2beats exact;116onlytwo prefix boundaries change | VERIFIED |
| Selectable gallery references / excluded contracts |129lookups andframe0 source-duration compiles pass;48/84/101excluded,89active;approved121hash/duration and126/130trim suites pass | VERIFIED locally |
| Existing manual edits, restore, photos/audio and invalid directions | Three existing preview tests passed | VERIFIED locally |
| Fresh hosted Recreate request -> saved job -> actual provider -> displayed generated result | No build/deployment or paid trial authorized/performed | NOT TESTED; OPEN |
| Generated influencer opening and clip visual quality | No generated media reviewed | NOT TESTED; OPEN |

Final test execution: `node --import ./scripts/next-server-only-test-loader.mjs --experimental-transform-types --experimental-test-module-mocks --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test` with the prior80-test suite plus `scripts/hook116-125-remaining-motion-review.test.mjs`: **86/86 passed**. Three scoped existing `hook-keyframe-prompt-preview.test.ts` checks (`explicit motion edits|video-dependent edits|main/support`): **3/3 passed**, total **89**. Snapshot/gallery verifier `.tmp/full-audit-116/verify.mjs`: PASS. ESLint on the new test: PASS. Strict UTF-8 and scoped diff checks recorded below. Tests are local, not hosted/provider or generated-output acceptance. No full-repository build or deployment was run.

## Files and incident receipt

Files changed in this batch: `lib/explore/hook-notbeen2-motion.json`; new `scripts/hook116-125-remaining-motion-review.test.mjs`; this report; `EXPLORE_CONTEXT.md`; `docs/ai-context/EXPLORE_CONTEXT.md`; `docs/ai-context/clear.md`; `docs/ISSUES_LEDGER.md`; global `C:/Users/chund/.codex/mistakes.md`. Temporary extraction/probe/test artifacts remain under `.tmp/full-audit-116`. Unrelated dirty worktree edits were preserved.

Incidents **UGC-VID-20261112-HOOK117-123-MOTION-GAPS** and **UGC-VID-20261112-HOOK116-CAMERA-PHASE** were recorded before edits, with evidence, expected behavior, verified authored gaps, prevention checks and local correction receipts. Earlier review misses remain UNKNOWN; documenting these does not prove generated performance or prevent every recurrence. Both are IMPLEMENTED/LOCALLY VERIFIED; hosted/output checks remain OPEN.

No build, dev server, deployment, push, upload, external publication, source trim or paid generation occurred. This finishes the identified six-item lighter-review queue; other historical/full-review references were not all re-inspected in this batch. New source revisions or new releases need their own hash-bound review.

Final static checks: scoped git diff --check PASS; strict UTF-8/no replacement-character validation PASS; JSON parse PASS; new test/report trailing-whitespace check PASS.
