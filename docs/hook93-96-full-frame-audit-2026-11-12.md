# Hooks 93-96: full-frame audit - 12 November 2026

**Updated the active public-middle prompts for 93, 94 and 96.** 93 receives timing-only hand-boundary refinements;94 gains the missing partial late lid dip distinct from its earlier full blink;96 gains the omitted full blink before its hands lower.95 matches unchanged. All four ending states already match and remain unchanged.

## Baseline and source coverage

389 native decoded frames inspected across14 sequential sheets;14 original-resolution follow-ups:93frames35/36/37/58/81;94frames75/89/90/91/92/117;95frame102;96frames21/85. Actual source SHA-256 verified before extraction;probe counts match extracted counts. No source video/audio was edited.

|Hook|Reference ID|SHA-256|Frames|First PTS|Last PTS|Final display hold|
|---|---|---|---:|---:|---:|---:|
|Hook 93|explore-paired-hook-61eb29067f56267684b7cfe6|58d47b1374e44a4c83ad4d34a72ac424b4f476ab028d4992f33b805ca212e361|82|0.066016|2.766016|0.033333|
|Hook 94|explore-paired-hook-f12c90a72871c0cdaf3503db|42e1d5861cd1238f8f8bf4fada49c92ebdd7552de9dc061e9455abcd48de2c6c|118|0.066016|3.966016|0.033333|
|Hook 95|explore-paired-hook-095c5d08848977c4a1dda973|6033dbd8c2a2c8fb849b37224d798bde39f492b2702bd5b58f5a9f1cf74cbad0|103|0.066016|3.466016|0.033333|
|Hook 96|explore-paired-hook-50dd086ef9d1c758d5ae3bb5|fd68174881fb1e29456a56b5360ff1d4f6052ed31da4e91796dfbe8bbccac4e1|86|0.066016|2.899349|0.033333|

Source files/native frame indices/PTS/display holds: `.tmp/full-audit-93/ending-review-receipt.json`;per-source `probe.json` includes container metadata. Sheets use elapsed PTS from first decoded frame. These are continuous single-performer portrait shots with no source cutaway or black tail to remove. Existing overlay-cleanup prose remains unchanged;no dialogue is inferred from lip shape.

## Preflight, edit boundary and real consumer

Read global mistake tail and relevant project ledger/context/protected-contract sections;root AGENTS;ugc-frame-analysis,ugc-camera-hand-prompt ending rule,ugc-video-prompt,ugc-starting-frame/opening-frame guidance,ugc-source-prompt-completeness,ugc-immutable-contracts,ugc-context-memory,ugc-regression-gate and global cross-feature-regression/verify-feature-wiring guidance. Large historical ledgers were consulted by relevant sections, not freshly reread in full. Existing dirty-worktree changes are preserved. No unrelated Next.js/UI code was changed.

Source selection -> release ID/hash -> curated frame metadata -> `getHookKeyframeMotionReviewDraft` -> `getCuratedHookMotionPlan`/`sourceMotionPlan` -> source reference prompt and frame0 animation preview. Curated public-middle data takes precedence for93/94/96;the C rewrite is a dormant fallback for these current bindings.96 fallback already contains blink wording,which did not prove the active compiled prompt contained it. Changed only `lib/explore/hook-middle-frame-public.json` beats in these three records. C/A/B fallback files remain identical to current-batch snapshots.

Original opening still is the literal first frame:93fingers at lips;94glasses on/temple grip;95hand beside cheek;96both hands covering lower face. No later clarity frame is newly selected or treated as the opening. Historical clarity index41/29/43 and source hashes are preserved;generated influencer starting images were not inspected.

Authoring retains each historical middle-record duration (decoded frame count / fps);desired source-clock boundaries are mapped into its normalized phases using current release duration. Actual assembled clocks below are checked after compilation,not assumed from the stored seconds. All timelines remain contiguous0->1. source/default preview durations are exercised separately.

Pre-edit snapshots `.tmp/full-audit-93/plans-{a,b,c}.before` and `middle.before`. Integrity check:124 other snapshot records unchanged;all non-beat fields in the three edited records identical,including opening/camera/endingState/constraints/source metadata/clarity/evidence/visual qualification.93action prose/beat count unchanged;94beats4->7;96beats5->6. No gallery visibility change,source trim,shared compiler/API/worker/UI or saved-user-edit change.

## Complete source-to-assembled comparison

Physical explanations of an unseen recording phone are inferred from framing/background geometry. Tables compare observed frames with actual `getReferenceVideoPrompt` output stored in `.tmp/full-audit-93/assembled-source-prompts.json`. Approximate phase boundaries are rounded to the compiler clock;they are not physiological millisecond measurements.

### Hook 93

|Compiled source-clock clause|Frame evidence, movement and final expression|
|---|---|
|OPENING: 0–1.17s: Hold fingertips at lips and look screen-right with lifted brows and a growing smile.|Frames0-34: fingers already at lips/chin, raised brows, gaze screen-right; smile grows. Approved opening supplies this initial pose.|
|MIDDLE: 1.17–1.43s: Lower the hand away from lips to chest while opening into a broad smile, gaze still screen-right.|Frames35-42: same screen-right hand leaves lips and lowers toward chest while broad tooth-showing smile opens. Full35/36/37 support release onset about1.17s; prior compiled1.05s was early.|
|MIDDLE: 1.43–1.93s: Hold the open smiling reaction, briefly narrowing/closing eyes with small head movement.|Frames43-57: lowered hand and open smile hold; eyes narrow/briefly close around1.77-1.87s; gaze begins returning nearer lens.|
|MIDDLE: 1.93–2.3s: Her screen-right hand lifts from chest level and rests across the forehead, with the backs of the fingers visible.|Frames58-69: hand rises from chest toward forehead, backs/nails visible; starts about1.93s rather than prior2.08s. Full58 supports onset.|
|MIDDLE: 2.3–2.55s: The unseen hand tips the recording phone up, showing more ceiling with her face lower. She tips her head toward the hand and settles there. Her open smile stays and her eyes narrow toward the lens.|Frames69-76: viewpoint tips up, more ceiling/face lower; head tips toward hand. Smile remains open and eyes narrow near lens.|
|ENDING: 2.55–2.8s: Hold the forehead contact and open smile, with narrowed eyes toward the lens.|Frames77-81: forehead contact holds, fingers partly overlap brow/eye; visible eye narrowed toward lens and broad tooth-showing open smile. Full81 verifies final expression.|

CAMERA: The unseen hand holds the recording phone steady at first, then tips it up late in the shot so her face drops lower and more ceiling enters.

ENDING STATE: Hand rests across forehead, eyes narrowed with broad open smile and head tilted.

Verdict: COMPLETE for meaningful motion/expression sequence after the scoped edits;camera truthful. Generated adherence is untested.

### Hook 94

|Compiled source-clock clause|Frame evidence, movement and final expression|
|---|---|
|OPENING: 0–0.58s: Hold glasses at temple and stare slightly upward with closed/pursed lips.|Frames0-16: glasses on, screen-right hand gripping temple; upward stare and closed lips. Opening image supplies this contact.|
|MIDDLE: 0.58–1.19s: Lift glasses up and away from face in one continuous motion, carrying them out through upper-right of frame.|Frames17-35: glasses lifted above forehead and carried out upper-right once; fixed desk view.|
|MIDDLE: 1.19–2.4s: Lower arm out of view and hold an uncovered upward/forward stare with slightly parted lips and a small head movement.|Frames36-71: arm lowers, hands/glasses leave view; uncovered upward/forward stare with briefly parted lips, slight head motion.|
|MIDDLE: 2.4–2.67s: Keep the head subtly angled to screen-left. Close and reopen the eyes, lowering the gaze slightly. The lips stay closed with the corners drawn slightly down, and the inner brows lift gently.|Frames72-80: lids close fully around2.43-2.6 then reopen; head subtly angled screen-left; lips close with corners down and inner brows raised. Full75 confirms full closure.|
|MIDDLE: 2.67–2.93s: Hold the slightly lowered gaze with open lids, keeping the lips closed and the hands below the frame.|Frames81-87: slightly lower sideward gaze; closed lips/downturned corners and hands remain out.|
|MIDDLE: 2.93–3.07s: Briefly lower the upper lids, then reopen them, keeping the same head angle and closed lips.|Frames88-92: brief partial upper-lid dip near2.97-3.03 then reopen; full89/90/91/92 confirm this is not another complete closure. Prompt must not force a second full blink.|
|ENDING: 3.07–4s: Near the end, lift the gaze upward toward screen-left again and hold with open lids. Keep the lips closed with the corners drawn slightly down and the inner brows gently raised.|Frames93-117: head angle and closed mouth persist; gaze gradually lifts upward toward screen-left near endpoint. Full117 confirms open lids/upward gaze, mildly downturned corners and raised inner brows.|

CAMERA: Fixed portrait medium desk shot, warm overhead light, wall decor and chair remain unchanged.

ENDING STATE: Glasses remain off and both hands stay below the frame. The head stays subtly angled to screen-left. The lips stay closed with the corners drawn slightly down, and the eyes finish open and lifted toward screen-left beneath gently raised inner brows.

Verdict: COMPLETE for meaningful motion/expression sequence after the scoped edits;camera truthful. Generated adherence is untested.

### Hook 95

|Compiled source-clock clause|Frame evidence, movement and final expression|
|---|---|
|OPENING: 0–0.87s: Hold the hand beside the cheek and mouth with fingers together and palm inward, mouth rounded open and gaze upward screen-left.|Frames0-25: hand already beside screen-left cheek/mouth, palm inward/fingers together, back/nails visible; rounded open mouth and up-left gaze.|
|MIDDLE: 0.87–2s: Sustain the surprised pose with small eye and brow movements; do not bring the hand across the mouth.|Frames26-59: sustained rounded-mouth pose, same hand distance; small eye/brow changes. Hand does not cover mouth.|
|MIDDLE: 2–2.7s: Lift the gaze a little farther upward while maintaining the same raised-hand distance and rounded lips.|Frames60-80: gaze lifts a little farther screen-left/upward; hand and rounded lips remain.|
|ENDING: 2.7–3.5s: Briefly blink and reopen into the upward off-camera stare, hand still beside the cheek through the final frame.|Frames81-102: brief eye closure around2.83-2.93 then reopen into upward off-camera stare; hand still beside cheek, jaw rounded open. Full102 verifies final. No change needed.|

CAMERA: Keep the slightly low desk-camera composition steady.

ENDING STATE: The hand remains beside the cheek as the performer holds the rounded-mouth upward stare.

Verdict: COMPLETE for meaningful motion/expression sequence after the scoped edits;camera truthful. Generated adherence is untested.

### Hook 96

|Compiled source-clock clause|Frame evidence, movement and final expression|
|---|---|
|OPENING: 0–0.6s: Hold both hands over mouth and nose, eyes looking upward/forward in surprise.|Frames0-17: both palms already covering mouth/nose, backs/nails visible; raised eyes toward screen-left. Opening still supplies both-hand contact.|
|MIDDLE: 0.6–0.81s: Keep both hands covering the mouth and nose. Briefly close and reopen the eyes before the hands lower.|Frames18-24: brief full eye closure/reopening before hands lower; full21 confirms closed lids. This event was missing from the active public-middle prompt, even though dormant fallback prose mentions a blink.|
|MIDDLE: 0.81–1.2s: Lower both hands together from mouth toward chin/chest, revealing an open rounded mouth.|Frames24-36: joined hands lower from face to chin/chest; rounded open mouth revealed; no clap or hand switch.|
|MIDDLE: 1.2–1.66s: Keep palms together at upper chest and hold the open-mouth, raised-gaze reaction.|Frames36-49: palms together at upper chest, fingers up; open rounded mouth and raised off-camera gaze.|
|MIDDLE: 1.66–2.8s: Remain seated with palms together and small natural finger/head movement; keep eyes lifted and mouth partly open through the ending.|Frames50-81: seated joined-hand hold with tiny finger/head motion; gaze lifted and mouth partly open.|
|ENDING: 2.8–2.93s: Sustain the final pose and expression with tiny natural motion; keep hand and prop positions, without another gesture or scene transition.|Frames82-85: final hold; joined palms at upper chest, open jaw, wide raised screen-left gaze and lightly drawn brows. Full85 confirms no smile or new gesture.|

CAMERA: Fixed portrait medium desk view with warm ceiling light and wall decor.

ENDING STATE: Palms together at chest, mouth open, gaze slightly upward.

Verdict: COMPLETE for meaningful motion/expression sequence after the scoped edits;camera truthful. Generated adherence is untested.

## Verification and acceptance

-68 combined targeted tests PASS,including new93-96 actual dual-compiler cases,prior motion/ending corrections,approved89B and126/130 trims.3 existing manual-motion/restore/main-support/audio/error checks PASS:71 total. New test ESLint PASS. These Node transform tests do not build the application.
-Exact source-clock assertions verify93hand release1.17-1.43 andrise1.93-2.3;94full blink2.4-2.67 andpartial upper-lid dip2.93-3.07;96pre-release blink0.6-0.81. All action wording reaches source lookup and frame0 preview at source/default duration.94 explicitly rejects wording that demands a second full blink.
-129 selectable gallery references resolve and their frame0 source-duration prompts compile. Hook48 exclusion remains;89B selection and126/130 trims pass existing targeted tests.124 sibling records/all edited-record non-beat fields remain unchanged.
-Local scratch preparation had two recoverable errors:initial mutation script assumed every public entry had a number;schema actually requires referenceId matching,so it stopped before prompt-file write. An extra ffmpeg extraction attempt lost the comma escape in its select filter;reused the already working escaped helper and decoded the requested frames. Neither changed source media. Relevant record UGC-TOOL-20261112-AUDIT-HELPERS.
-IMPLEMENTED / LOCALLY VERIFIED:authoritative stored prompt and both actual local compilers. DEPLOYED:not performed. OUTPUT VERIFIED:not performed. Hosted request/provider consumption and generated influencer still/video quality remain OPEN;no live job is claimed.
-No build,deployment,push,upload,paid generation or source media edit. Next full-motion batch97 onward.
