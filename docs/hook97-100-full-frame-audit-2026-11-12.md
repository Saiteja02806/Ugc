# Hooks 97-100: full-frame audit - 12 November 2026

**Updated97,98 and100;99 remains unchanged.** 97now preserves the later screen-left glance until the actual return.98explicitly includes the repeated closure after looking up-left and corrects phone-lowering/recording-view timing.100includes three early blinks:one before glasses removal andtwo during it. All four final-expression descriptions already match;ending states are unchanged.

## Source baseline and coverage

460 native decoded frames inspected on17 sequential sheets,plus15 original-resolution follow-ups:97frames53/55/64/117;98frames62/63/64/70/72/106;99frame122;100frames10/17/24/111. Source SHA-256 verified before extraction;ffprobe count matches extracted images. Only scratch frames are written;original media/audio remain unchanged.

|Hook|Reference ID|Source SHA-256|Frames|First PTS|Last PTS|Last display hold|
|---|---|---|---:|---:|---:|---:|
|Hook 97|explore-paired-hook-2822e820228a01fb4c4273a1|a94d5b7f3fab41fbf5e10d4e3c03fc1f6469b40839fdf5d6b7a7e72060491466|118|0.066016|3.966016|0.033333|
|Hook 98|explore-paired-hook-a9289ca5bd17288593e63eee|df879f22de59f37d4556ee97e831745382c60f2273bc51b8fa0a16fe9c2ae87e|107|0.066016|3.599349|0.033333|
|Hook 99|explore-paired-hook-17133540b2315e0a3a05bfbd|fef0dfdcf3482917368e74bea434b0918144662f5924ccc6b05c4eff86beb9fd|123|0|4.066667|0.033333|
|Hook 100|explore-paired-hook-fc44f6214b6e17413600ec13|405670a27856c31e698a0ef13b178ece82c18cc379c0cec7489b0c1c1414fa1e|112|0.066016|3.766016|0.033333|

Complete source paths/native frame indices/PTS/display holds are in `.tmp/full-audit-97/ending-review-receipt.json`;each source has a `probe.json`. Sheets label elapsed PTS from first decoded frame. Initial timestamp offsets and final display holds are retained;container time is not inferred from index alone. These are continuous portrait performer shots,with stable scenes and no final cutaway/black tail removed. Existing overlay-cleanup prose is untouched. Speech is not inferred from mouth shapes.

## Preflight and edit boundary

Applied ugc-frame-analysis;ugc-camera-hand-prompt with required ending-frame check;ugc-video-prompt;ugc-starting-frame/opening guidance;source-prompt-completeness;context-memory/immutable-contracts/regression procedures;global cross-feature-regression and verify-feature-wiring. Consulted global mistakes,root AGENTS,nonnegotiables and relevant project context/ledger sections. Large historical ledgers were not freshly reread in full. Current dirty worktree preserved;four data-file snapshots taken in `.tmp/full-audit-97/*.before`. No HEAD reset or unrelated edit.

Important prevention checks: distinguish partial lid dip from full closure using original resolution;verify repeated blink count;keep glance hold through actual return;write UTF-8 fixtures explicitly;match canonical referenceId rather than optional number. No new helper failure in this batch.

Approved supplied image is the literal opening:97wide eyes/parted lips;98upright phone;99hand already beside cheek;100glasses on/temple grip.100historical clarity frame70 is preserved as historical metadata,not substituted for the opening. No generated influencer image or video was inspected.

Actual path:release ID/hash -> `getReferenceVideoPrompt` and `getHookKeyframeMotionReviewDraft` -> curated public-middle priority for100 or canonical rewrite for97/98/99 -> normalized plan -> real frame0 preview/retiming. Edits affect only C97/C98 beat arrays and public-middle100 beats;fallback100 remains untouched. All non-beat fields preserved:opening,camera,endingState,constraints,hash,duration,clarity/review/evidence/qualification. Beat counts97:9->10;98:8->9;100:6->9.124 sibling records across A/B/C/public-middle snapshots identical.

No shared UI/API/backend/worker/compiler change;manual/saved motion controls remain supported. No gallery/source-media change. Approved89B and126/130 trims remain protected by existing tests;48 remains excluded. Source-clock targets are converted to normalized phases;100historical authoring duration stays unchanged while release-duration compilation is asserted. No travel percentages or added speech.

## Full source-to-assembled comparison

The following quotes actual source-clock output saved in `.tmp/full-audit-97/assembled-source-prompts.json`. Phase boundaries are rounded observed intervals,not physiological millisecond measurements. Physical unseen recording-phone explanations are inferences from framing/background changes.

### Hook 97

|Actual compiled source-clock clause|Source frame/motion/expression evidence|
|---|---|
|OPENING: 0–0.4s: Hold the very wide eyes, knitted brows and parted lips toward the lens with the head tilted.|Frames0-11: tilted head, very wide lensward eyes, knitted brows and partly open lips. This initial pose is supplied by the approved opening still.|
|MIDDLE: 0.4–0.57s: Briefly close the eyes, keeping the face and mouth nearly fixed.|Frames12-16: brief closure/reopening; mouth and head nearly fixed.|
|MIDDLE: 0.57–0.97s: Reopen the eyes wide toward the lens, retaining the questioning expression.|Frames17-28: wide lensward questioning stare.|
|MIDDLE: 0.97–1.1s: Close and reopen the eyes once more before returning to the wide-eyed stare.|Frames29-33: second brief closure/reopening, then wide eyes.|
|MIDDLE: 1.1–1.7s: Hold the startled skeptical look toward the lens without introducing a hand.|Frames34-50: lensward hold, brows raised/drawn, lips parted.|
|MIDDLE: 1.7–2.17s: Glance screen-left and hold with very wide eyes.|Frames51-64: gaze moves screen-left, holds then starts returning near2.13s; full53/55 verify sideward wide eyes. Old prompt returned at1.8 while source still looked left.|
|MIDDLE: 2.17–2.5s: Return the gaze toward the lens and hold the raised, knitted brow expression.|Frames65-74: lensward gaze returns and holds. Full64 shows transition toward lens at2.13;phase boundary2.17 allows completion.|
|MIDDLE: 2.5–2.67s: Briefly close the eyes as the handheld camera makes a short jolt.|Frames75-79: eyes close during short handheld jolt.|
|MIDDLE: 2.67–3.03s: Reopen the eyes wide and press the lips into a skeptical pout as the camera starts moving into a lower viewpoint.|Frames80-90: eyes reopen wide; lips close into pout as viewpoint lowers/approaches.|
|ENDING: 3.03–4s: Continue the handheld approach into a very tight low-angle off-center crop, eyes wide and lips pursed through the ending.|Frames91-117: very tight low-angle off-centre approach/hold. Full117: knitted brows, very wide eyes toward low lens, closed pursed lips. Hands absent; no smile/cut.|

CAMERA: Use a continuous handheld movement into a lower, tighter off-center close-up.

ENDING STATE: The performer holds a skeptical pout and wide-eyed frown in a very tight off-center crop.

Verdict: COMPLETE for meaningful sequence/ending after scoped corrections;camera truthful. Generated adherence remains untested.

### Hook 98

|Actual compiled source-clock clause|Source frame/motion/expression evidence|
|---|---|
|OPENING: 0–0.4s: Hold the magenta-cased phone upright at screen-right, lips parted and brows questioning while looking forward.|Frames0-11: magenta phone upright screen-right, slightly parted lips/questioning brows, forward gaze. Original opening supplies grip/pose.|
|MIDDLE: 0.4–0.83s: Widen the eyes into an incredulous stare and hold the phone steady.|Frames12-24: eyes widen and hold; phone upright.|
|MIDDLE: 0.83–1s: Briefly close and reopen the eyes without lowering the phone.|Frames25-29: first closure/reopening, phone held.|
|MIDDLE: 1–1.63s: Hold the wide-eyed forward stare with slightly parted lips and knitted brows.|Frames30-48: wide forward stare, mouth slightly parted.|
|MIDDLE: 1.63–1.73s: Briefly close and reopen the eyes, keeping the phone upright.|Frames49-51: closes/reopens eyes before upward glance; phone remains upright.|
|MIDDLE: 1.73–2.07s: Roll the gaze upward toward screen-left and hold with open lids, phone still upright.|Frames52-61: up-left gaze with open lids; phone held.|
|MIDDLE: 2.07–2.23s: Briefly close the eyes again, then reopen them looking forward, phone still upright.|Frames62-66: another eye closure/reopening during return forward; full62/63/64 confirm closing/closed/reopening. Old grouped blink-roll-return omitted this repetition.|
|MIDDLE: 2.23–2.4s: Lower the magenta-cased phone below the picture in the same screen-right hand. Press the lips closed into a small skeptical pout while keeping the questioning eyes.|Frames67-72: lips close while magenta phone lowers in the same hand. Full70shows last magentaedge at2.333;full72at2.4shows phone absent. Earlier serial lip-purse then lowering2.5-2.9 was late.|
|ENDING: 2.4–3.63s: The unseen hand brings the recording phone closer and moves it sideways until the face is off-center toward screen-left, partly cropped by the left edge. Keep the pursed questioning look.|Frames72-106: recording view approaches/moves sideways with growing off-centre face,partly cropped screen-left. Full106confirms final closed pursed lips,mildly knitted brows,relaxed open lensward eyes andphone out. Final expression unchanged.|

CAMERA: Move continuously into a tighter off-center handheld close-up.

ENDING STATE: The phone is below the visible frame and the performer holds a pursed-lip questioning gaze in a tight close-up.

Verdict: COMPLETE for meaningful sequence/ending after scoped corrections;camera truthful. Generated adherence remains untested.

### Hook 99

|Actual compiled source-clock clause|Source frame/motion/expression evidence|
|---|---|
|OPENING: 0–0.8s: Hold the open-mouth surprised look with the already raised hand beside the cheek. Bring the screen-left gaze toward the lens without covering the mouth yet.|Frames0-23: open mouth with hand already raised beside cheek; gaze screen-left then toward lens. Opening still supplies raised hand; no repeated rise invented.|
|MIDDLE: 0.8–1s: Move that same raised hand across the mouth, maintaining a surprised gaze.|Frames24-29: same hand crosses to mouth; nails/back visible, palm to mouth.|
|MIDDLE: 1–2.13s: Hold the hand against the mouth continuously. Glance briefly screen-left then back toward the lens; keep the eyes open and alert.|Frames30-63: continuous mouth contact; gaze screen-left around1.33-1.8 then returns near lens.|
|MIDDLE: 2.13–3.27s: Keep the mouth covered while the handheld selfie camera moves closer and its viewpoint tilts upward. The face grows larger and ceiling becomes prominent. Do not substitute only a body lean for camera movement.|Frames64-97: closer upward viewpoint with larger face/more ceiling, same hand contact, alert lensward eyes.|
|MIDDLE: 3.27–3.47s: Briefly close the eyes while the same hand still covers the mouth; retain the closer crop.|Frames98-103: brief closure and reopening; same covering hand and close crop.|
|MIDDLE: 3.47–3.57s: Reopen the eyes and lower that same hand away from the mouth as the mouth opens again.|Frames104-107: hand lowers from mouth as jaw opens again.|
|ENDING: 3.57–4.1s: Keep the open-mouth reaction toward the lens through the final frame in the closer selfie view; no new gesture or scene transition.|Frames108-122: open-mouth reaction and lensward eyes hold, hand below frame. Full122 confirms final open jaw, relaxed/raised brows, open eyes and closer selfie. Existing prompt retained.|

CAMERA: One continuous handheld selfie, moving closer with an upward viewpoint change during the covered-mouth hold.

ENDING STATE: Same person in closer selfie, hand lowered after the brief eye closure, mouth open and gaze toward the lens.

Verdict: COMPLETE for meaningful sequence/ending after scoped corrections;camera truthful. Generated adherence remains untested.

### Hook 100

|Actual compiled source-clock clause|Source frame/motion/expression evidence|
|---|---|
|OPENING: 0–0.27s: Hold the glasses at temple and the sideward wide-eyed stare with parted lips.|Frames0-7: low tilted view, glasses on, screen-right temple grip, sideward wide eyes and parted lips. Supplied opening establishes this exact pose.|
|MIDDLE: 0.27–0.51s: Keep the screen-right hand gripping the glasses at the temple. Briefly close and reopen the eyes, retaining the sideward gaze and parted lips.|Frames8-14: first brief eye closure/reopening while glasses still on. Full10 confirms closure behind lenses/reflection.|
|MIDDLE: 0.51–0.67s: Pull the glasses forward and down with the screen-right hand, clearing the eyes. Briefly close and reopen the eyes while still facing screen-right.|Frames15-20: glasses pull forward/down; second eye closure/reopening. Full17 confirms closed lids during removal.|
|MIDDLE: 0.67–0.73s: Continue lowering the glasses below the eyes, with the gaze screen-right and the lids open.|Frames20-22: glasses continue lower, eyes reopen sideward between blinks.|
|MIDDLE: 0.73–0.92s: Carry the glasses below the chin in the same hand. Briefly close and reopen the eyes again, keeping the head turned screen-right and the lips parted.|Frames22-27: glasses descend below chin; third early closure/reopening. Full24 confirms closure with glasses already clear. Same hand; no second glasses-removal gesture.|
|MIDDLE: 0.92–1.63s: Hold the glasses-off sideward stare, lips parted, eyebrows lifted; hand and glasses stay low.|Frames28-48: glasses remain low/off; sideward stare with lips parted and lifted brows.|
|MIDDLE: 1.63–1.96s: Blink and turn the head/gaze toward the camera.|Frames49-58: longer closure with head/gaze turn toward camera, reopening as turn settles.|
|MIDDLE: 1.96–2.95s: Hold the direct-camera wide-eyed surprise with parted lips, without smiling or continuously turning.|Frames59-87: direct-camera wide stare, parted mouth, no smile.|
|ENDING: 2.95–3.8s: Turn gaze/head back toward screen-right and hold the sideward surprised expression to the final frame.|Frames88-111: head/gaze turn back screen-right, then hold. Full111 confirms open sideward eyes, slightly drawn brows and parted lips; glasses/hand remain low. Existing final state retained.|

CAMERA: Portrait low-angle close-up with slight phone drift; tilted beams and bright window remain fixed scene authority.

ENDING STATE: Glasses off, eyes screen-right, mouth parted, same tilted window-beam scene.

Verdict: COMPLETE for meaningful sequence/ending after scoped corrections;camera truthful. Generated adherence remains untested.

## Verification and acceptance boundaries

-72 combined targeted tests PASS,including four new real dual-compiler cases and prior full-motion/ending fixes,89B andapproved126/130 trims.3 manual-motion/restore/main-support/audio/error checks PASS:75 total. New test ESLint PASS. These are non-build Node transform tests.
-Exact source-clock assertions:97glance1.7-2.17 andreturn2.17-2.5;98repeatclosure2.07-2.23 plusphone lowering2.23-2.4/recordingviewapproach2.4-3.63;100three early blink windows0.27-0.51,0.51-0.67,0.73-0.92. All revised wording survives source lookup plus actual frame0 animation preview at source/default duration.
-129selectable gallery references resolve andsource-duration frame0 prompts compile. Snapshot integrity:onlythree intended beat arrays changed,124 sibling records andall edited-record non-beat fields preserved. No new source defect or test/helper failure beyond the logged authored prompt gaps.
-IMPLEMENTED/LOCALLY VERIFIED:stored prompt assignment,validation andboth actual local compilers. DEPLOYED:not performed. OUTPUT VERIFIED:not performed;hosted request/provider consumption andframe-aligned generated influencer still/video acceptance remain OPEN. Passing local checks do not prove rendered clip quality.
-No build,deployment,push,upload,paid generation or source-media edit. Next full-motion batch101onward;retain existing gallery exclusions.

Final recheck:98phone visibility/timing correction was added after the first75check run;all72combined+3manualchecks,129gallery compilations,124sibling integrity andnewtestlint were rerun on the final diff and pass. The source-to-compiled table above reflects final wording.
