# Hooks 89-92: full-frame audit - 12 November 2026

**Only Hook 91 required a prompt correction:** move its screen-left glance from 0.93-1.1s to 1.6-1.9s, adjusting the adjacent holds. Hooks 89 (approved version B), 90 and 92 match and remain unchanged. No ending prose needed changing in this batch.

Reviewed 415 native decoded frames on 16 sequential sheets, plus 9 original-resolution follow-ups: 89 frame76; 90 frame135; 91 frames28/45/48/53/56/96; 92 frame104. Source SHA-256 checked before extraction; decoded probe and extracted counts agree.

## Source and ending coverage

|Hook|Reference ID|Source SHA-256|Frames|First native PTS|Last native PTS|Last display hold|
|---|---|---|---:|---:|---:|---:|
|Hook 89|explore-paired-hook-6365d336034633aa5070eb48|f03490f0586a13dcc80a5319ca2035e246205d57980631e103ac4634ffa7545f|77|0.066016|2.599349|0.033333|
|Hook 90|explore-paired-hook-349e499826f7491d91f6b712|2a7b50e5af6a4ae022ce388de44598b7c5de4a67e7b9bf06e33b076df8fbe02a|136|0.066016|4.566016|0.033333|
|Hook 91|explore-paired-hook-88b4f433fe4fcb0504aca67f|3fd1ed03b048203fddd4df7fdae61b2980a0e4eabc8b4d376ac66e9615baa5aa|97|0.066016|3.266016|0.033333|
|Hook 92|explore-paired-hook-c5e3806f418bbe37e864485a|66bb907a5d4ada74dc2a5312fb098efb056c8dee007212e8bda29c8424fc8b0d|105|0.066016|3.532682|0.033333|

Every native index, timestamp, display hold and source file is in `.tmp/full-audit-89/ending-review-receipt.json`. Sheets label elapsed PTS from first decoded frame; native timestamp offsets and final display durations are retained. All four are continuous portrait performer shots; no black tail/cutaway was removed. Source media is unchanged. Text-cleanup instructions are preserved; speech is not inferred from mouth movement.

## Skills and protected baseline

Applied ugc-frame-analysis; ugc-camera-hand-prompt including required ending-frame check; ugc-starting-frame/opening-frame guidance; ugc-video-prompt; middle-frame/source-completeness/context-memory/immutable-contracts/regression guidance; global cross-feature-regression and verify-feature-wiring. Relevant ledger/prevention sections were reread; this is not a claim of freshly rereading the entire large historical ledgers.

Supplied approved opening is the literal first frame. Existing opening poses are preserved; each next beat continues from that pose. No new influencer still or generated output was inspected. The frame0 draft exercises the opening path; no later curated frame replaces the opening. Phone/body/hand/eyes are checked against visible changes; unseen phone ownership is an inference from framing, not a visible device.

Pre-change dirty-worktree snapshots: `.tmp/full-audit-89/plans-{a,b,c}.before` and `middle.before`. No reset to HEAD. Only C91 PHASE bounds in beats1/2/3 changed. Action prose, opening, camera, endingState, constraints, source hash/duration, review flags and beat count are identical. Across these four snapshot files, 126 sibling records are identical. Approved 89B remains selectable; 48/84 exclusions,121 trim and126/130 approved media are preserved.

## Source-to-compiled motion comparison

Intervals below quote actual source-clock output from `getReferenceVideoPrompt`, saved in `.tmp/full-audit-89/assembled-source-prompts.json`. Rounding follows the existing compiler.

### Hook 89

|Actual assembled interval/clause|Visible evidence|Verdict|
|---|---|---|
|0–0.4s: Hold the open-mouth smile with the eyes toward the lens.|Low seated train view; open-mouth smile and lensward eyes; hands low. Opening image already supplies this pose.|Matches; retained|
|0.4–0.8s: The screen-right hand rises inside the yellow sleeve and presses the cuff over the mouth and lower nose. The camera sees the back of the sleeve-covered hand. The eyes narrow into a smiling squint and stay on the lens.|Sleeve-covered screen-right hand rises to mouth/lower nose; back of cuff faces camera; smiling lids narrow toward lens.|Matches; retained|
|0.8–1.7s: The unseen hand brings the recording phone closer, so the face grows and less of the chest remains. She stays seated. Keep the same cuff pressed over the mouth, with the back of the covered hand toward the camera. Keep the eyes on the lens.|View approaches: face grows and less chest is visible. Same seated pose, cuff contact and lensward squint.|Matches; retained|
|1.7–2.63s: The unseen hand tips the recording phone upward, leaving the covered face low beneath more train ceiling. She stays seated. Keep the mouth covered and the eyes narrowed toward the lens.|View tips upward, revealing more train ceiling and leaving face low. Cuff remains over mouth; smiling narrowed eyes hold toward lens.|Matches; retained|

CAMERA: The unseen hand brings the phone nearer, then tips it upward so more train ceiling enters and the face drops low. The phone stays out of frame. Do not use a smooth digital zoom.

ENDING STATE: The close face sits low beneath the train ceiling, with the yellow cuff still covering the mouth and the eyes toward the lens.

### Hook 90

|Actual assembled interval/clause|Visible evidence|Verdict|
|---|---|---|
|OPENING: 0–0.23s: Hold temple contact, brows drawn and mouth open.|Temple fingertips screen-right, brows drawn, mouth open; initial image supplies this pose.|Matches; retained|
|MIDDLE: 0.23–0.4s: Blink once, keeping the fingertips beside the temple.|Brief blink, same temple contact.|Matches; retained|
|MIDDLE: 0.4–0.7s: Reopen into the questioning open-mouth look; keep the hand at the temple.|Reopens lensward with jaw open, hand unchanged.|Matches; retained|
|MIDDLE: 0.7–0.93s: Blink again, then reopen and widen the eyes dramatically while the jaw stays open.|Second blink then eyes widen; jaw remains open.|Matches; retained|
|MIDDLE: 0.93–1.43s: Hold the very wide-eyed surprised lens-directed stare.|Wide lensward stare holds.|Matches; retained|
|MIDDLE: 1.43–2.47s: Alternate the lens-directed stare with several brief blinks; keep the fingertips beside the temple throughout.|Lensward open-jaw hold with further brief blinks; fingers remain at temple.|Matches; retained|
|MIDDLE: 2.47–2.67s: Close the eyes briefly as the fingertips leave the temple and the hand lowers out of view.|Eyes close briefly as fingers leave temple and lower out of view.|Matches; retained|
|MIDDLE: 2.67–2.97s: Knit the brows more deeply, briefly squeeze the eyes and reopen them while moving the face closer; keep the hand lowered.|Brows squeeze, eyes briefly squeeze/reopen; face/view approaches. Hand stays lowered.|Matches; retained|
|MIDDLE: 2.97–3.27s: Hold open-mouth questioning look with hand lowered.|Questioning open-mouth hold.|Matches; retained|
|MIDDLE: 3.27–3.53s: Glance screen-right and round the lips.|Eyes glance screen-right; lips round.|Matches; retained|
|MIDDLE: 3.53–3.8s: Briefly purse lips while returning eyes toward lens.|Lips purse; eyes return toward lens.|Matches; retained|
|ENDING: 3.8–4.6s: Part the lips again as the viewpoint drifts into a tighter off-center close-up; finish with the face partly cropped at screen-left and the hand still out of view.|Lips part again with visible teeth; tighter view drifts, face partly cropped at screen-left. Final brows remain knitted; hand stays out.|Matches; retained|

CAMERA: Drift into a tighter, slightly off-center handheld close-up.

ENDING STATE: Hand out of view; tight off-center face partly cropped at screen-left, brows drawn and lips parted after the brief purse.

### Hook 91

|Actual assembled interval/clause|Visible evidence|Verdict|
|---|---|---|
|OPENING: 0–0.3s: Raise the sleeve-covered hand from screen-left over the open mouth, keeping the eyes very wide toward the lens.|Initial wide eyes/open jaw, sleeve hand below face screen-left. Hand rises over mouth by approximately 0.3s; this is the first movement after the supplied still.|Matches; retained|
|MIDDLE: 0.3–1.6s: Hold the mouth covered with the same hand, eyes remaining wide.|Covered-mouth wide lensward hold persists through approximately 1.6s. Original-resolution frames28 and45 confirm gaze has not yet shifted left.|Timing corrected; action retained|
|MIDDLE: 1.6–1.9s: Glance briefly screen-left, then bring the eyes back toward the lens.|Frames48/53 show leftward glance, frame56 returning and57 lensward again: approximately 1.6-1.9s. Old 0.93-1.1s placement was unsupported.|Timing corrected; action retained|
|MIDDLE: 1.9–2.13s: Maintain the covered-mouth stare through the long pause, with only small eye movement.|Short covered-mouth lensward hold after the return; no second gesture.|Timing corrected; action retained|
|MIDDLE: 2.13–2.3s: Briefly close the eyes during a small handheld jolt, keeping the hand in contact.|Brief eye closure with handheld jolt, same mouth contact.|Matches; retained|
|MIDDLE: 2.3–2.5s: Reopen the eyes as the viewpoint pulls back and shifts, momentarily revealing more wall and moving the face lower in the picture.|Eyes reopen during pullback/shift; more wall, face lower.|Matches; retained|
|MIDDLE: 2.5–2.73s: Rapidly move the camera nearer again with natural handheld wobble and blur; keep the same hand covering the mouth.|Quick push toward face with blur/wobble; same hand contact.|Matches; retained|
|ENDING: 2.73–3.3s: Finish in an extreme close-up of wide eyes, nose and the covering fingers, with the lower face partly beyond the frame.|Final extreme close-up: wide eyes/nose/covering fingers; lower face partly outside picture. No smile or hand release is visible.|Matches; retained|

CAMERA: Use a handheld pullback followed by a quick push into an extreme close-up, without a cut.

ENDING STATE: The eyes remain wide in a tight close-up, with the same hand covering the lower face.

### Hook 92

|Actual assembled interval/clause|Visible evidence|Verdict|
|---|---|---|
|OPENING: 0–0.13s: Keep the eyes looking up toward screen-left, lips slightly parted and head subtly tilted.|Initial upward screen-left gaze, slightly parted lips and subtle tilt; supplied still establishes pose.|Matches; retained|
|MIDDLE: 0.13–1.43s: Snap the eyes toward the lens and hold them very wide under raised brows.|Eyes snap toward lens and remain very wide beneath raised brows.|Matches; retained|
|MIDDLE: 1.43–1.67s: Glance briefly off screen-left and return toward the lens while keeping the eyes wide.|Brief leftward glance then lensward return; wide lids persist.|Matches; retained|
|MIDDLE: 1.67–1.87s: Press the lips together into a small wry smile without changing the close framing.|Lips close into a small restrained wry smile.|Matches; retained|
|MIDDLE: 1.87–3.1s: Hold the restrained closed-mouth smile and wide-eyed near-lens gaze.|Closed-mouth smile and wide near-lens eyes hold.|Matches; retained|
|ENDING: 3.1–3.57s: Lift the eyes upward again, keeping the small closed-mouth smile through the ending.|Final eyes lift upward; small closed-mouth smile persists. Hands remain absent; composition steady.|Matches; retained|

CAMERA: Keep the close composition steady with only small head adjustments.

ENDING STATE: The performer holds a restrained wry smile and looks upward.

## Verification and acceptance boundary

- Both actual local Recreate consumers: source reference lookup and frame0 animation preview at source/default duration pass for all four. Hook91 exact source clock is asserted at1.6-1.9s and old0.93-1.1s is rejected. Retimed preview retains the corrected normalized phase. No shared compiler/UI/backend edit. Existing manual-motion A-to-B/restore, main/support photo and audio/error checks pass.
- 129 selectable gallery lookups and source-duration frame0 compilations pass. Snapshot integrity verifies only91 phase prefixes differ;126 sibling records and protected fields are unchanged.
- 64 combined targeted tests pass, including previous motion/ending fixes, approved89B and126/130 trims;3 manual/identity/audio/error checks pass:67 total. New test ESLint passes. These execute Node TypeScript transforms, not a build.
- First new-test run:3pass/1fail because the newly written test file used Windows cp1252 dash bytes. Corrected fixture encoding to explicit UTF-8; real compiled91 clock was already correct. Final64+3 checks all pass. Record UGC-TEST-20261112-UTF8-FIXTURE records this verification mistake.
- IMPLEMENTED / LOCALLY VERIFIED: corrected stored prompt consumed by both real local compilers. DEPLOYED: not performed. OUTPUT VERIFIED: not performed; hosted compiler/provider receipt and frame-aligned generated influencer video remain OPEN.
- No build, deployment, push, upload, paid generation, source-media edit or gallery visibility change. Next full-clip batch:93 onward.
