# Hooks 101-104: full-frame audit - 12 November 2026

**Updated101 and102;103 and104 remain unchanged.** 101now includes both brief eye closures during hand-at-chin/head-turn sequence.102now includes the second closure andcorrects first-closure/upward-glance/return timing. All four final-expression states match and remain unchanged.101remains excluded from selectable gallery.

## Source coverage

381 native decoded frames inspected across14 sequential sheets,plus13 original-resolution follow-ups:101frames79/100/112;102frames54/61/62/65/80;103frame86;104frames73/75/78/99. Source SHA-256 checked before extraction;probe/extracted counts agree. No source video/audio was edited.

|Hook|Reference ID|SHA-256|Frames|First PTS|Last PTS|Last display hold|
|---|---|---|---:|---:|---:|---:|
|Hook 101|explore-paired-hook-ddcfb2950d40f37771058b73|cd230e98db5d44712ca1541712b3ccc34c241af65c1142a3bb4c5136c581df22|113|0.066016|3.799349|0.033333|
|Hook 102|explore-paired-hook-4d44e59d5acbbad7f138d3a3|ddb24f03edb483ef194be7cbe0c74d26a9ec4ae39507642efd2d334759fddf35|81|0.066016|2.732682|0.033333|
|Hook 103|explore-paired-hook-20d3e0c0a3051477008bd86b|109ec5d49c4f33800c23a26329107d1ffd26d98b5048c8a210d8534164a1e7c6|87|0.066016|2.932682|0.033333|
|Hook 104|explore-paired-hook-185ed6ac17073e3bc1b8f6b5|7e43f6ca3c30d32d362c8370e7e1d82dd722604f4146db11ad1f4fbb0bdceb22|100|0.066016|3.366016|0.033333|

Every native index/PTS/display hold and source file is in `.tmp/full-audit-101/ending-review-receipt.json`;each source has a `probe.json`. Sheets label elapsed PTS from first native frame. Offsets andfinal native display holds are retained. These are continuous performer portrait shots with no final cutaway or black tail removed.101street background contains naturally moving scene elements;its drift is preserved. Existing text-cleanup prose is unchanged. Dialogue is not inferred from lip movement.

## Preflight and protected boundary

Applied ugc-frame-analysis;ugc-camera-hand-prompt with required ending-frame check;ugc-video-prompt;ugc-starting-frame/opening guidance;source-prompt-completeness;context-memory/immutable-contracts/regression guidance;global cross-feature-regression andverify-feature-wiring. Consulted global mistakes and relevant project context/ledger/protected-contract sections. Large historical ledgers were not freshly reread in full. Current dirty worktree is the baseline;A/B/C/public-middle snapshots saved before edits in `.tmp/full-audit-101/*.before`. No unrelated reset/reformat.

Prevention applied:verify blink before/during/after;distinguish full closure from partial lids/reflection;compare prop disappearance with phase time;use canonical ID andexplicit UTF-8;inspect final native frames independently from reaction peaks. No new tool/test failure occurred this batch.

Approved supplied image is the literal opening:101low skyward selfie;102questioning lean with hands initially low;103can/finger beside lips;104reading held phone. Historical101clarity28 and104clarity37 remain unchanged metadata,not newly selected openings. No generated influencer still or video was inspected.

Active producer/consumer:release ID/hash -> curatedpublic-middle priority for101/104 or canonical rewrite for102/103 -> `getHookKeyframeMotionReviewDraft`/normalized plan -> actual source prompt lookup andframe0 animation preview/retiming. Changed only public-middle101beats andC102beats. Existing101fallback/104public-middle/103rewrite are unchanged. All non-beat fields identical,including opening,camera,endingState,constraints,source hash/duration,clarity/review/evidence/qualification.101beats6->9;102beats8->10.125other snapshot records identical.

No UI,shared compiler,API,worker,source media,gallery membership ormanual/saved motion-control change.101/48 exclusions preserved;89B and126/130 approved trims protected byexisting tests.101internal source/frame0 compilation is verified without making it selectable. Historical public-middle authoring clock is normalized to current release duration;source/default preview clocks are checked after assembly.

## Source-to-assembled comparison

Clauses quote actual source-clock output saved in `.tmp/full-audit-101/assembled-source-prompts.json`. Times are rounded observed phases,not physiological millisecond measurements. Unseen recording-phone explanations are inferred from framing/background geometry.

### Hook 101

|Actual compiled source-clock clause|Observed frames/action/expression|
|---|---|
|OPENING: 0–0.31s: Keep chin high in low upward view while the phone begins to lift/reorient, face emerging from lower frame.|Frames0-8: steep skyward low view with chin high and face near lower edge; phone starts lifting/reorienting. Opening still establishes this low-angle pose.|
|MIDDLE: 0.31–0.74s: Reframe continuously to a centered more level face view, revealing bright street signs/buildings; settle into a slight closed-mouth smile.|Frames9-22: continuous reorientation reveals illuminated street/magenta sign and centres face; lips close into small smile.|
|MIDDLE: 0.74–2.1s: Continue the moving street selfie with a small smile and gaze near lens as buildings drift behind.|Frames23-62: moving street selfie, background parallax, smile and near-lens gaze; hands initially low.|
|MIDDLE: 2.1–2.23s: Raise the screen-left hand to touch the lower mouth and chin, with the back of the hand toward the lens. Keep the small smile and walking-camera drift.|Frames63-67: hand rises from lower screen-left to lower mouth/chin, back visible; small smile persists.|
|MIDDLE: 2.23–2.6s: Hold the hand against the lower mouth and chin, keeping the small smile and gaze near the lens.|Frames67-77: hand holds lower mouth/chin; mouth corners lifted and eyes near lens.|
|MIDDLE: 2.6–2.73s: Briefly close and reopen the eyes, keeping the same hand contact and small smile.|Frames78-82: eyes briefly close and reopen; full79 verifies closure with unchanged contact/smile.|
|MIDDLE: 2.73–3.3s: Turn the head and gaze toward screen-right, keeping the hand against the lower mouth and chin and the lips in a small smile.|Frames82-98: head/gaze turn screen-right and hold, hand unchanged; smile persists.|
|MIDDLE: 3.3–3.5s: Turn the head back toward the lens. Briefly close and reopen the eyes again, keeping the hand against the lower mouth and chin and the small smile.|Frames99-104: second closure/reopening with head returning toward lens. Full100 confirms closed eyes, contact and smile.|
|ENDING: 3.5–3.83s: Hold the near-frontal face and gaze near the lens with open lids, hand still at the lower mouth and chin and the restrained smile, maintaining the continuous night-street background.|Frames105-112: near-frontal face and open near-lens eyes, same hand at chin/lower lip, closed-lip smile. Full112 verifies final. No new gesture/cut. Gallery exclusion preserved.|

CAMERA: Handheld portrait camera rapidly reorients from very low skyward angle to a face-centered street selfie, revealing bright magenta sign and illuminated buildings; continued walking/turning causes background parallax.

ENDING STATE: Face closer to frontal, hand at lower mouth/chin, small smile, illuminated street behind.


Verdict: COMPLETE for meaningful sequence/ending after scoped corrections;camera truthful. Generated adherence remains untested.

### Hook 102

|Actual compiled source-clock clause|Observed frames/action/expression|
|---|---|
|OPENING: 0–0.25s: Keep the knitted questioning brows and slightly parted lips while leaning toward the lens.|Frames0-7: lensward questioning brows/parted lips and forward leaning pose; approved opening supplies this initial state.|
|MIDDLE: 0.25–0.89s: Open the mouth farther in disbelief and move closer, retaining the furrowed brow.|Frames8-26: jaw opens farther with approach, brow furrow retained.|
|MIDDLE: 0.89–1.08s: Raise the hand from screen-right to cover the mouth as the framing tightens.|Frames27-32: screen-right hand moves to mouth while crop tightens; back/fingers visible.|
|MIDDLE: 1.08–1.73s: Hold the mouth covered and gaze toward the lens with the same hand in contact.|Frames33-51: mouth covered, questioning lensward eyes and same hand contact. Earlier prompt ended this hold too soon.|
|MIDDLE: 1.73–1.9s: Briefly close the eyes while keeping the hand over the lower face.|Frames52-56: full eye closure/reopening around1.73-1.9 while mouth stays covered; full54 verifies closed lids.|
|MIDDLE: 1.9–2.03s: Reopen the eyes toward the lens, keeping the same hand over the mouth.|Frames57-60: eyes reopen toward lens, same mouth contact.|
|MIDDLE: 2.03–2.13s: Slide the same hand toward the chin. Briefly close and reopen the eyes again.|Frames61-63: second brief closure/reopening while hand begins easing toward chin. Full61/62 verify near-closed/closed lids;old prompt omitted this repetition.|
|MIDDLE: 2.13–2.4s: Open into an incredulous smile with the same hand near the chin. Glance upward screen-left with open lids.|Frames64-72: eyes up screen-left with open lids; open incredulous smile appears as hand rests near chin/lower lip. Full65 verifies upward gaze;old prompt returned lensward at2.24 while source still looked up-left.|
|ENDING: 2.4–2.55s: Return the gaze nearer the lens while retaining the open smile, knitted brows and hand near the chin in the final close-up.|Frames72-76: gaze returns nearer lens, open smile/visible teeth and knitted brows retained.|
|ENDING: 2.55–2.77s: Sustain the same final pose, expression, hand and prop positions with only tiny natural motion; no new gesture or scene transition.|Frames77-80: same close final pose with hand at chin/lower lip, visible open smile, raised/knitted inner brows and near-lens open eyes. Full80 verifies final. Existing final hold retained.|

CAMERA: Keep a single handheld room selfie, moving closer during the mouth-covering gesture and holding the tight ending crop.

ENDING STATE: Same hand rests near chin under the open incredulous smile; eyes return nearer the lens after the upward side glance, brows still knitted.


Verdict: COMPLETE for meaningful sequence/ending after scoped corrections;camera truthful. Generated adherence remains untested.

### Hook 103

|Actual compiled source-clock clause|Observed frames/action/expression|
|---|---|
|OPENING: 0–0.33s: Keep the tall light can upright at screen-left with extended finger near the lower lip, gaze upward screen-left and lips parted.|Frames0-9: seated orange-lit scene, glasses on, tall light can screen-left and extended finger beside lower lip; up-left gaze and parted lips. Opening supplies grip/pose.|
|MIDDLE: 0.33–1.15s: Widen the eyes and open the mouth into surprise; maintain the can grip without drinking.|Frames10-34: eyes widen and jaw opens, can held without drinking.|
|MIDDLE: 1.15–1.42s: Lower the can and hand fully below the main face area, keeping the mouth open.|Frames35-42: can and same hand lower below face; jaw stays open.|
|MIDDLE: 1.42–1.91s: Bring the widened eyes toward the lens while holding the open-mouth reaction.|Frames43-57: wide gaze moves toward lens; jaw remains open.|
|MIDDLE: 1.91–2.31s: Move the handheld view physically nearer with a short wobble and motion blur, transitioning from upper-body framing to a tighter face view; do not substitute a smooth digital zoom.|Frames58-69: physical handheld approach/jolt/blur, upper-body view becomes tighter face view; scene remains orange.|
|ENDING: 2.31–2.93s: Continue into the very close face crop with eyes wide and mouth open, glasses still on and orange room continuous; hold through the ending.|Frames70-86: close face with very wide lensward eyes and open jaw, glasses still on; can stays below face. Full86 verifies final expression, no smile or new gesture.|
|ENDING: 2.93–2.97s: Sustain the same final pose, expression, hand and prop positions with only tiny natural motion; no new gesture or scene transition.|Final native display/compiled tail holds the same pose;no cut or scene transition. Existing prompt retained.|

CAMERA: One handheld selfie moves from a seated upper-body view into a close face view against the warm orange wall lighting.

ENDING STATE: The face is much closer to the lens with glasses still on, eyes wide and mouth open; the can is below the face area.


Verdict: COMPLETE for meaningful sequence/ending after scoped corrections;camera truthful. Generated adherence remains untested.

### Hook 104

|Actual compiled source-clock clause|Observed frames/action/expression|
|---|---|
|OPENING: 0–0.64s: Read the phone with lowered gaze and slight lip movement, maintaining the initially restrained expression.|Frames0-19: seated purple room, glasses on; held phone screen-left, lowered reading gaze and small lip movement. Opening still supplies phone/pose.|
|MIDDLE: 0.64–1.15s: Widen eyes and open mouth into a rounded shocked expression as phone lowers out of the lower-left foreground.|Frames20-34: eyes widen and jaw rounds open as held phone descends out lower-left.|
|MIDDLE: 1.15–2.14s: She stays seated and turns her face toward the lens. The free screen-left hand lifts beside the lower face. Her mouth stays open and her eyes stay wide.|Frames35-64: face turns toward lens, free screen-left hand lifted beside lower face; open jaw/wide eyes.|
|MIDDLE: 2.14–2.65s: The unseen hand brings the recording phone closer and tips it up, enlarging the face as the chair drops out below. The screen-left palm meets the lips, with the backs of the ringed fingers and yellow nails facing the lens.|Frames65-78: recording view grows closer/tips up, chair leaves below; ringed screen-left hand crosses to lips with yellow nails/back visible. Full73/75/78 show blur/blue lens glare: mid-transition complete lid closure cannot be established confidently,so no invented blink is added.|
|ENDING: 2.65–3.4s: The unseen hand finishes drawing the phone closer until the face fills the shot. She stays seated. Hold the palm on the lips, back visible. Her wide eyes hold near the lens.|Frames79-99: nearer face fills view; same palm contact, back visible, glasses on and wide eyes near lens. Full99 clearly verifies open eyes and final contact. Purple scene remains. Existing prompt retained.|

CAMERA: Her phone-holding hand draws the recording phone closer and tips it up late. The face grows, the chair leaves and more ceiling shows.

ENDING STATE: Close wide-eyed face with hand over mouth; glasses stay on and purple room persists.

Verdict: COMPLETE for observable meaningful movement/ending after scoped corrections;camera truthful.104mid-transition eyelid closure is UNKNOWN under reflection/blur,not a claimed missing event. Generated adherence remains untested.


## Verification and acceptance

-76combined targeted tests PASS,including four new actual dual-compiler cases andprior motion/ending fixes,89B and126/130 trims.3 existing manual-motion/restore/main-support/audio/error checks PASS:79total. New test ESLint PASS. Tests use Node TypeScript transforms,not a build.
-Exact source-clock assertions:101closures2.6-2.73 and3.3-3.5;102firstclosure1.73-1.9,secondclosure2.03-2.13,andnear-lensreturn2.4-2.55. All revised wording survives real source lookup andframe0 preview at source/default durations. No paid request was submitted.
-129selectable gallery lookups andsource-duration frame0 compilations PASS.101and48remain excluded. Snapshot integrity verifies125siblings identical andall edited-record non-beat fields preserved. Manual edited motion still passes restore/validation checks;no provider behavior inferred from those tests.
-IMPLEMENTED/LOCALLY VERIFIED:stored plan priority,validation,source prompt andboth actual local compilers. DEPLOYED:not performed. OUTPUT VERIFIED:not performed;hosted request/provider consumption andframe-aligned generated influencer still/video quality remain OPEN.
-No build,deployment,push,upload,paid generation orsource media edit. Next full-motion batch105onward.
