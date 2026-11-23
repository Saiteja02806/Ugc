# Talking Heads under four seconds: prompt construction and source audit - 12 November 2026

**Audit only: no application prompt, transcript, media, gallery setting or runtime code changed.** There are **9 selectable Talking Head references under4seconds**, plus **2 archived short records**. No current record is exactly4seconds. The UI rule is strictly `durationSeconds > 4` for the Generate prompt invitation, so all nine retain prepared default instructions.

Inspected all **755 native decoded frames on31sequential sheets**, plus14full-resolution endings/details. All11sourceSHA-256 values match the source manifest. The saved source-opening PNG for every one of the11records exactly matches the newly decoded first frame's RGB pixels and expected PNG hash. These are source frames, not newly generated influencer images.

Both local Whisper base.en and small.en were run on every clip's audio: **22 acoustic transcription runs**. After punctuation normalization their words match the stored default scripts. This is local acoustic/model cross-check evidence, not a claim of direct human listening, certified intonation, precise word alignment or generated lip-sync. Several segment endpoints overrun short files (for example Nicki base.en ends at7s), so they were not used as speech timestamps. No paid/external transcription or generation was invoked.

**Finding:** speech text is consistent, but movement prompts are uneven. Three clear contradictions are the glasses hand side/timing, Mirror's closed-mouth ending, and Kamile low-light opening/hand timing. Additional prompts need finer gaze/phone/gesture timing. Some fully assembled examples also exceed the explicit Omni2,000-character admission gate; compiling a prompt is not proof it is usable on every model.

## The nine selectable defaults

| Reference | Duration | Default spoken words | Motion assessment |
| --- | ---: | --- | --- |
| Expressive discovery (talking-discovery-hook-v2) | 2.233s | Um, this is crazy. | PARTIAL |
| Close glasses selfie (talking-bittenbyaturtle-hook-v2) | 2.933s | Okay, I actually cannot believe this right now | INCOMPLETE / contradictory hand |
| Carla grocery discovery (talking-carla-eatsss-hook-v2) | 3.000s | No way | PARTIAL / broad sequence matches |
| Talia grocery discovery (talking-taliameals-hook-v2) | 1.566s | No way! | PARTIAL / broad sequence matches |
| Mirror discovery reaction (talking-kamile-mirror-discovery) | 2.433s | No way. | INCOMPLETE / ending contradicts source |
| Car what reaction (talking-kamile-car-what) | 2.730s | What? | PARTIAL / camera path omitted |
| Low-light what reaction (talking-kamile-lowlight-what) | 2.300s | What? | INCOMPLETE / opening-hand timing |
| Kitchen discovery (talking-nicki-kitchen-reaction) | 3.628s | Oh my gosh, are you kidding me? | MOSTLY COMPLETE / minor phase precision |
| Low-light what (talking-lowlight-instagram-what) | 1.834s | What? | COMPLETE main sequence / ending-hold wording can clarify |

## How the application builds them

1. **Stored reference and exact source.** `talking-head-reference-catalog.json` contains each `generationPrompt`. `talking-head-source-manifest.json` supplies its sourceSHA. `getTalkingHeadSceneDirections(id, hash)` returns that reference's actual catalog prompt only when the hash agrees. It does not generate new motion text on selection. A mismatched hash cannot borrow another clip's actions.
2. **Prepared source opening.** `talking-head-frames.json` maps each ID/source hash to a PNG, frameIndex0 and elapsed frameTime0. `hook-source-frame.ts` reads the saved PNG and validates its hash; the normal Talking Head branch does not decode the video on opening. All11saved source PNGs were checked against actual source-first pixels here. This supports prepared availability, not a measured browser-latency guarantee. Users recreate that source opening with their influencer; new generated-image quality remains untested.
3. **Scene directions and default speech.** Four selectable older hook-v2 entries use opening description -> timestamped movements -> end-on-face/extra-hold sentence -> `Speak this line out loud`. Three Kamile entries put `She speaks once` near the opening, followed by timed expressions and gestures. The two newest entries have explicit movement prose followed by a `SPOKEN SCRIPT` block. Each also has a separate transcript record, but the catalog motion string still contains a copy of the default spoken words. The two archived short entries are generic untimed paragraphs.
4. **Default versus authored script.** `workflowGenerationPrompt` normally combines Reference instructions with Your instructions. In approved-script mode it sends scene/reference directions as the motion text and transports the reviewed words separately as `talkingHeadScript`. The UI preserves manual text and requires script acknowledgement on that path. `getTalkingHeadScript` loads the source-bound stored transcript for Remix; it does not infer a script from on-screen store captions.
5. **Final model prompt.** The actual server in `video-generation-api.ts` invokes `buildStartingFrameAnimationPrompt`: chosen duration, approved-image/identity roles, continuity instructions, talking-head-only/no-demo rule, per-video scene string, then optional `APPROVED SPOKEN SCRIPT`, cleanup and Sound setting. The approved block explicitly overrides conflicting dialogue in the earlier directions. It **does not remove the embedded old default words**. This is an explicit priority rule, not clean physical separation of all dialogue from motion.
6. **Duration and Sound.** The local Talking Head preview compiles a4second example. A real job uses the user's selected supported duration. Approved scripts require Sound on and pass a rough2.8words/second duration check; this does not prove real delivery will fit. Talking Head free-text timecodes are not retimed by the Hook PHASE retimer: the compiler passes their text through. The source endpoint/final hold is chiefly an authored instruction in each default, not proof of generated timing. Voice-reference mode is a separate supported route where the image is a visual reference rather than a guaranteed literal first frame.
7. **Submission.** The assembled `generationPrompt` is stored in the job as `hookIdea`, and the worker reads that string and checks the selected route's prompt limit. This connection was inspected in source; a new authenticated API/job/provider round trip was not submitted in this audit.

The supplied approved image must establish the opening. Motion should continue from its already-present hand/head/gaze pose. Background, outfit and identity are not supposed to reset because the motion paragraph repeats scene description. No generic hand-wave or smile should replace a source-specific ending.

## Detailed source comparison

### Expressive discovery — talking-discovery

Status: ARCHIVED / HIDDEN. Verdict: **ARCHIVED / generic**.

Source SHA-256: `44b3755fb54b4748618a5f445d0d57c52b658dd492d2438869649892dfa51999`. 66nativeframes; firstPTS0.000000, lastPTS2.166667, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Generic raised-hand description misses detailed finger/blink/camera sequence. The archived source even has a final app-screen frame. It is hidden; do not revive or rewrite its saved history.

Current stored directions (unchanged):

> An expressive close selfie, with a raised hand and an animated opening reaction. Use the reference for framing, scene and delivery. Speak this line out loud: "Um, this is crazy.". Follow the user's own spoken message when they replace this line. If appearance images are attached, use them for the person's appearance. Keep this clip talking-head only: do not add the source's phone demonstration, app screens, captions, logos or watermarks.

### Surprised opening — talking-surprised-story

Status: ARCHIVED / HIDDEN. Verdict: **ARCHIVED / generic**.

Source SHA-256: `19004ffd28c04c4cc1239da185e7b254a804a0584d83ed6d1839f1e4da837894`. 47nativeframes; firstPTS0.000000, lastPTS1.533333, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Generic energetic selfie lacks the open-palm hold, early blink, hand drop and low-face camera finish. Hidden; current Talia derivative is separate.

Current stored directions (unchanged):

> An energetic close selfie with expressive eyebrows and a conversational hand gesture. Use the reference for framing, scene and delivery. Speak this line out loud: "No way!". Follow the user's own spoken message when they replace this line. If appearance images are attached, use them for the person's appearance. Keep this clip talking-head only: do not add the source's phone demonstration, app screens, captions, logos or watermarks.

### Expressive discovery — talking-discovery-hook-v2

Status: SELECTABLE. Verdict: **PARTIAL**.

Source SHA-256: `dbabaee92552950f16dc3af7a78f74ad115db5c1581c6c06c31c11ba638d57e4`. 67nativeframes; firstPTS0.000000, lastPTS2.200000, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Index starts near chest, rises around0.4-0.6, lowers/curls around0.7-1.2; eyes close around0.73-0.83. The prompt says lift0.60-1.40 and lower1.40-2.233, so the hand phases are late/coarse and blink omitted. Final66 has slightly parted lips/teeth and raised inner brows, not a fixed peak smile. Physical camera approach versus body lean is not established by a close-up alone.

Current stored directions (unchanged):

> Opening at t=0: a close handheld indoor selfie, hair tied back, striped knit top, an index finger held upright near the upper chest and a questioning, slightly open mouth. 0.00-0.60s: speak directly to the lens with small mouth and brow changes while keeping the finger near the chest. 0.60-1.40s: lift the index finger beside the face, widen the eyes and emphasize the reaction. 1.40-2.233s: lower the hand out of view and lean slightly closer as the mouth opens into an animated, incredulous smile. End on the face in the same room. Keep the source lighting, room, clothing, framing and visible props, with natural handheld drift. Speak this line out loud: "Um, this is crazy.". Follow the user's own spoken message when they replace this line. If appearance images are attached, use them for the person's appearance. If generation lasts longer than this source hook, finish the described action by the source endpoint and hold its final composition. Keep this clip talking-head only: do not add the source's phone demonstration, app screens, captions, logos or watermarks.

### Close glasses selfie — talking-bittenbyaturtle-hook-v2

Status: SELECTABLE. Verdict: **INCOMPLETE / contradictory hand**.

Source SHA-256: `4075ec2ecb124995718a68f27ece439a31279d2e0d269f04cb45cb9b630fa6cc`. 88nativeframes; firstPTS0.000000, lastPTS2.900000, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Prompt says hand near screen-left glasses at2.30-2.933. Actual full25 (0.833s) shows fingertips at screen-right glasses edge; hand is already gone well before ending. Final87 shows glasses on, lowered/lens-near eyes and closed small smile. Camera/body explanation also needs precision; do not infer a lean from crop growth alone.

Current stored directions (unchanged):

> Opening at t=0: a very close, low-held indoor selfie, large dark glasses with blue reflections, hair pulled back, a light wall above the head and lips gently closed. 0.00-0.70s: begin the user's spoken reaction with small mouth movements and a faint smile. 0.70-1.60s: continue speaking, raise the brows and tilt the head slightly while the phone drifts naturally. 1.60-2.30s: lean nearer to the lens with an animated, disbelieving expression. 2.30-2.933s: bring a hand briefly near the screen-left edge of the glasses, dip the gaze and settle the mouth at the end. Keep the glasses on and end on the face. Keep the source lighting, room, clothing, framing and visible props, with natural handheld drift. Speak this line out loud: "Okay, I actually cannot believe this right now". Follow the user's own spoken message when they replace this line. If appearance images are attached, use them for the person's appearance. If generation lasts longer than this source hook, finish the described action by the source endpoint and hold its final composition. Keep this clip talking-head only: do not add the source's phone demonstration, app screens, captions, logos or watermarks.

### Carla grocery discovery — talking-carla-eatsss-hook-v2

Status: SELECTABLE. Verdict: **PARTIAL / broad sequence matches**.

Source SHA-256: `e5f0a6eca640e5dcd09f4ee458f9761f02a9b00dead48cede7c9eb019b32b05e`. 90nativeframes; firstPTS0.000000, lastPTS2.966667, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Forehead palm stays. Rounded/open speech shape becomes brief compressed pout, then wide distressed mouth around1.4-1.9, then downturned pout by2.1 through89. Prompt broadly captures sequence but peak timings are coarse (1.65-2.30) and ending eyes should be narrowed/squinting with partial opening, not implied fully closed. No ending smile.

Current stored directions (unchanged):

> Opening at t=0: a close indoor selfie, curly hair, dark T-shirt and one hand resting across the forehead from screen-left. 0.00-0.90s: speak with raised inner brows and an open, incredulous mouth, keeping the palm on the forehead. 0.90-1.65s: narrow the eyes and purse the lips briefly between syllables while the head stays nearly still. 1.65-2.30s: open the mouth wider and squeeze the eyes into a distressed, exaggerated reaction. 2.30-2.667s: close the mouth into a downturned pout with eyes squeezed and the hand still touching the forehead. 2.667-3.000s: retain that final pose. End on the face. Keep the source lighting, room, clothing, framing and visible props, with natural handheld drift. Speak this line out loud: "No way". Follow the user's own spoken message when they replace this line. If appearance images are attached, use them for the person's appearance. If generation lasts longer than this source hook, finish the described action by the source endpoint and hold its final composition. Keep this clip talking-head only: do not add the source's phone demonstration, app screens, captions, logos or watermarks.

### Talia grocery discovery — talking-taliameals-hook-v2

Status: SELECTABLE. Verdict: **PARTIAL / broad sequence matches**.

Source SHA-256: `573ce74ab0b1421f00e93addd83ad59011e4283971eabb99f3236c9e388f3da1`. 47nativeframes; firstPTS0.000000, lastPTS1.533333, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Open palm advances screen-left0-0.27, spread-finger hold/wobble with early closure around0.23-0.37, hand lowers around0.7-0.9, view grows/tilts upward to low close face through1.57. Main gesture and face ending match; phone actor and separation from claimed lean need clarification. Final46: knitted brows, open eyes near lens, parted mouth/teeth, hand gone.

Current stored directions (unchanged):

> Opening at t=0: a handheld indoor selfie, long straight dark hair, light camisole, pendant necklace and wall art behind the head. 0.00-0.27s: speak with lifted inner brows and an open mouth while raising an open palm toward the lens from screen-left. 0.27-0.83s: hold the spread fingers near the camera, close the eyes briefly and make a small side-to-side hand movement during the emphatic reaction. 0.83-1.17s: lower the hand and lean toward the camera. 1.17-1.567s: the phone tilts back slightly so more ceiling appears and the face moves lower and closer, continuing the final mouth movement. End on the face. Keep the source lighting, room, clothing, framing and visible props, with natural handheld drift. Speak this line out loud: "No way!". Follow the user's own spoken message when they replace this line. If appearance images are attached, use them for the person's appearance. If generation lasts longer than this source hook, finish the described action by the source endpoint and hold its final composition. Keep this clip talking-head only: do not add the source's phone demonstration, app screens, captions, logos or watermarks.

### Mirror discovery reaction — talking-kamile-mirror-discovery

Status: SELECTABLE. Verdict: **INCOMPLETE / ending contradicts source**.

Source SHA-256: `d34547d2eb28cf8ed25ad89eae3393ea0265dcf2ddc60da1ebdd3a8342d2923d`. 73nativeframes; firstPTS0.000000, lastPTS2.400000, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Prompt says small closed-mouth final smile and hold it. Actual full72: mouth still open with teeth visible, mild smile, lowered upper lids and lens-near gaze. Hand begins leaving temple around1.23, before prompt1.50. Earlier complete blink around0.57-0.67 is vague/omitted. Clear ending correction needed.

Current stored directions (unchanged):

> Opening at t=0: a close vertical selfie in a bright bathroom, with a round mirror and grey wall behind her, a light top and hoop earrings, one hand raised to the screen-left temple, wide eyes and an open mouth. She speaks once, out loud: “No way.” 0.00-0.50s: hold the hand at the temple and say those words with the wide-eyed, open mouth. 0.50-1.50s: the mouth rounds, then softens, while the hand stays near the temple and the eyes ease. 1.50-2.43s: lower the hand out of frame and finish on a small closed-mouth smile. Do not render the on-screen caption, emoji, logos or watermarks. End on the face. Keep the source lighting, room, clothing, framing and visible props, with natural handheld drift. If generation lasts longer than this reference, hold the final smile. Use the reference for framing, scene and delivery. Follow the user's own spoken message when they replace this line. If appearance images are attached, use them for the person's appearance. Keep this clip talking-head only: do not add the source's phone demonstration, app screens, captions, logos or watermarks.

### Car what reaction — talking-kamile-car-what

Status: SELECTABLE. Verdict: **PARTIAL / camera path omitted**.

Source SHA-256: `1845b89a8b940dcffb7243548a344b33f2307452fa5b8ac8fb08f02c6db3d8c8`. 65nativeframes; firstPTS0.000000, lastPTS2.133333, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Early eye closure begins around0.23, lids reopen around0.83-1.0; hand leaves temple around1.3-1.7. View tips upward so face drops under more curtain/ceiling. Generic natural handheld drift fails to specify this phone path. Final64: parted lips, open eyes toward lens, knitted/raised inner brows and hand in lower foreground. Visual track ends around2.17 while container/audio continues to2.73; no timing inferred from audio tail.

Current stored directions (unchanged):

> Opening at t=0: a close vertical selfie in a parked car, with dark seats and a curtain behind her, a beige hoodie, fingers pressed to the screen-right temple, wide eyes and an open mouth. She speaks once, out loud: “What?” 0.00-0.50s: hold the hand at the temple and say that word with the open mouth. 0.50-1.20s: squeeze the eyes, round the lips, then open the mouth again, keeping the fingers at the temple. 1.20-1.80s: lower the hand away from the temple while the face stays in the reaction. 1.80-2.73s: settle the mouth and hold the face to the lens. Do not say that word again. Do not render the on-screen caption, emoji, logos or watermarks. End on the face. Keep the source lighting, room, clothing, framing and visible props, with natural handheld drift. If generation lasts longer than this reference, hold the final face. Use the reference for framing, scene and delivery. Follow the user's own spoken message when they replace this line. If appearance images are attached, use them for the person's appearance. Keep this clip talking-head only: do not add the source's phone demonstration, app screens, captions, logos or watermarks.

### Low-light what reaction — talking-kamile-lowlight-what

Status: SELECTABLE. Verdict: **INCOMPLETE / opening-hand timing**.

Source SHA-256: `02438cb46d6db746f4a0ce4602d360ec8a2dd8eed6101fd500026c9fedb64b0d`. 62nativeframes; firstPTS0.000000, lastPTS2.033333, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Source opening eyes are open/wide, not the narrowed opening in the default text. Eyes close briefly around0.63-0.73 then reopen/narrow; hand leaves temple around1.3-1.4, while prompt holds it until1.80. Full41 confirms release; final61: hand out, knitted brows, open/narrowed lensward eyes and parted mouth. Upward phone reframing/closer lower face also needs explicit wording.

Current stored directions (unchanged):

> Opening at t=0: a close vertical selfie in a dim room with a warm brown wall behind her, a black top and hair tied back, the screen-right hand raised with fingers at the temple, eyes narrowed and an open mouth. She speaks once, out loud: “What?” 0.00-0.50s: hold the hand at the temple and say that word with the open mouth. 0.50-1.20s: close the eyes briefly and round the lips while the hand stays at the temple. 1.20-1.80s: reopen the eyes into a narrow stare and keep the hand at the temple. 1.80-2.30s: lower the hand slightly and settle the mouth. Do not say that word again. Do not render the on-screen caption, emoji, logos or watermarks. End on the face. Keep the source lighting, room, clothing, framing and visible props, with natural handheld drift. If generation lasts longer than this reference, hold the final face. Use the reference for framing, scene and delivery. Follow the user's own spoken message when they replace this line. If appearance images are attached, use them for the person's appearance. Keep this clip talking-head only: do not add the source's phone demonstration, app screens, captions, logos or watermarks.

### Kitchen discovery — talking-nicki-kitchen-reaction

Status: SELECTABLE. Verdict: **MOSTLY COMPLETE / minor phase precision**.

Source SHA-256: `48fe1d29d6a4a96ba2e5c284646fc31254b6d53913569c9f61e21802988fc54e`. 97nativeframes; firstPTS0.066016, lastPTS3.266016, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Downward look; screen-right fingertips rise to temple around0.43-0.7; hold through speech; head lifts/eyes land on lens around2.43-2.6 and hand lowers. Default2.65 head-lift onset is slightly late, but main sequence and final96 wide lensward eyes/parted mouth are right. Camera stays near one distance. Visual action ends3.23; original audio tail extends container3.628.

Current stored directions (unchanged):

> The attached approved image is the literal first frame. Hold its opening pose before the first change. 0.00–0.40s: Keep the supplied starting pose with the eyes lowered and lips closed. 0.40–0.70s: Raise the screen-right hand and rest the fingertips against the screen-right temple, with the palm toward the head and the backs of the fingers visible. Keep the eyes lowered. 0.70–2.65s: Keep those fingertips at the temple while delivering the spoken line, with a quick opening exclamation, a brief pause, then the questioning phrase. The brows lift while the eyes stay lowered. 2.65–3.23s: Lift the head to face the lens and stop upright. Lower the same hand out of view. The eyes land wide on the lens and hold; the mouth settles slightly parted. Keep that final face through the remaining audio tail. The unseen hand holds the phone at almost one distance, with slight drift and almost the same face size.
> SPOKEN SCRIPT: "Oh my gosh, are you kidding me?". Speak these words once with matching lip movements. Follow the user's own spoken message when they replace this line; the reviewed script overrides the default words. Keep scene directions separate from spoken words. Do not speak the on-screen caption, render text, introduce product claims, or add a demo cutaway. Keep the scene and appearance from the approved starting image. If extra time remains, hold the final pose.

### Low-light what — talking-lowlight-instagram-what

Status: SELECTABLE. Verdict: **COMPLETE main sequence / ending-hold wording can clarify**.

Source SHA-256: `0507e79442a29a2dc498e925ec38985ec537f9a4fc422f08a4ecc93bb7f35f6b`. 53nativeframes; firstPTS0.066016, lastPTS1.799349, lastdisplay0.033333s. Raw PTS and holds are preserved in the manifest.

Screen-left palm at cheek and wide open-jaw opening; single visible articulation around0.9-1.35; palm releases1.35-1.5; camera swings away, face exits screen-right and last52 is dark. Prompt captures this. Its specific hold-the-dark-ending instruction should take precedence over generic later hold-final-pose wording; unify that wording in a future edit to avoid implying a face hold.

Current stored directions (unchanged):

> The attached approved image is the literal first frame. Hold its opening pose before the first change. 0.00–0.90s: Keep the supplied starting pose, the screen-left palm against the cheek, wide eyes toward the lens and open jaw. 0.90–1.35s: Form the single spoken word once, allowing the rounded lips to open through the vowel. Keep the same palm at the cheek and the eyes wide. 1.35–1.50s: Lift the same palm off the cheek and lower it, with the side and back of the hand visible. Keep the mouth open. 1.50–1.77s: The unseen hand swings the recording phone away from the face. The face blurs and exits toward screen-right, leaving the dark background. Do not turn this into a digital zoom or a new shot. Hold the dark ending for any remaining time.
> SPOKEN SCRIPT: "What?". Speak these words once with matching lip movements. Follow the user's own spoken message when they replace this line; the reviewed script overrides the default words. Keep scene directions separate from spoken words. Do not speak the on-screen caption, render text, introduce product claims, or add a demo cutaway. Keep the scene and appearance from the approved starting image. If extra time remains, hold the final pose.

## Prompt-length finding: model-specific, not all generation

All11default previews and all11approved-script examples compiled through the actual local builder. However, `video-generation-api.ts` has a separate explicit `google_omni` rejection above2,000characters. The no-extra-identity-photo, four-second Nicki default preview is2,168characters. With the simple five-word approved script `Here is one helpful tip.`, **all nine selectable examples exceed2,000characters**. These are measured assembled strings; rejection on that route is a code-based inference, not a new observed HTTP/provider failure. Other models have different limits. Extra identity-role paragraphs can increase length further and need their own selected-route check. Do not silently drop the script, source motion or identity references to fit.

| Selectable reference | Default assembled chars | With five-word approved script |
| --- | ---: | ---: |
| talking-discovery-hook-v2 | 1862 | 2089 |
| talking-bittenbyaturtle-hook-v2 | 1962 | 2189 |
| talking-carla-eatsss-hook-v2 | 1912 | 2144 |
| talking-taliameals-hook-v2 | 1930 | 2157 |
| talking-kamile-mirror-discovery | 1872 | 2098 |
| talking-kamile-car-what | 1933 | 2159 |
| talking-kamile-lowlight-what | 1931 | 2157 |
| talking-nicki-kitchen-reaction | 2168 | 2394 |
| talking-lowlight-instagram-what | 1983 | 2209 |

## Evidence, checks and remaining status

Artifacts under `.tmp/talking-short-audit-20261112`:

- `items.json`: all11short IDs, durations, source hashes, exact catalog instructions and transcript records.
- `frame-review-receipt.json`:755native indices, PTS and final display holds. All31contact sheets were viewed. Full-resolution reviewed: each clip's actual final image, plus glasses frame25, Mirror37 and Kamile low-light41 (14total). Eleven additional first-frame PNGs were decoded for pixel comparison.
- `base.json` / `small.json` per source:22local ASR outputs; original WAV extraction is local. Segment times are not accepted as word alignment.
- `compiled-prompts.json`: every actual default preview, approved-script example, visibility, expected frame0 and hash checks.
- `opening-pixel-comparison.json`:11/11stored openings equal decoded source pixels.
- `verify.mjs`: exact catalog hash lookup, mismatch rejection, prepared-PNG hash/index/time, formatted preview, approved-script priority and Sound-off rejection pass for all11. The formatter shortens displayed clocks, so raw catalog and formatted preview were checked separately.

Existing tests run with the nonsecret public storage fixture values and the repository Node loader: `scripts/talking-head-references.test.mjs`, `scripts/talking-head-hook-trims.test.mjs`, `scripts/notbeen3-reference-preparation.test.mjs`, `lib/explore/talking-head-script.test.ts`: **27/27passed**. These cover source/transcript binding, prepared openings without MP4 decoding for the new clips, current/archived gallery visibility, selection/recovery/manual edits and speech validation. They do not prove correct visible performance; the source gaps above remain despite passing structural tests.

Initial audit helper failures were corrected and retained as UGC-AUDIT-20261112-TALKING-SHORT-HELPERS: platform-defaultcp1252 versusUTF8, raw-versus-formatted preview assertion, and omitted public bucket fixture causing two test failures. Final checks pass without application/test assertion changes. No secrets or production configuration were changed.

Procedures applied from the skills read in this conversation: ugc-frame-analysis; ugc-camera-hand-prompt including actual ending-frame expression gate; ugc-video-prompt; ugc-starting-frame and opening-frame continuity; source-prompt-completeness; context-memory/protected contracts; feature-wiring/cross-feature checks. Historical context was reviewed under the approved targeted exception. The source endings, actual speech text, starting-image authority and final compiled string were assessed separately.

Incidents recorded: UGC-VID-20261112-TALKING-SHORT-PROMPT-AUDIT and UGC-VID-20261112-TALKING-SHORT-PROMPT-LENGTH remain **OPEN**. Authored source discrepancies and wrapper/route-cap mismatch are evidenced; why earlier reviews missed them remainsUNKNOWN. This user request was an audit/explanation, so no motion/transcript/capability was rewritten. Proposed next implementation: correct only source-supported gaps, separate motion from default dialogue cleanly while preserving manual/frozen work, and fit the complete prompt to the chosen route without losing requested content.

SOURCE REVIEWED and LOCAL COMPILATION VERIFIED. DEPLOYED, actual provider consumption, generated influencer image quality, generated speech prosody/lip-sync and complete output adherence NOT VERIFIED. No build, dev server, deployment, public upload, paid transcription or paid generation occurred.

Files changed by this audit: this report, append-only `EXPLORE_CONTEXT.md` and `docs/ai-context/EXPLORE_CONTEXT.md`, and append-only `docs/ai-context/clear.md`, `docs/ISSUES_LEDGER.md`, `C:/Users/chund/.codex/mistakes.md`; application sources and catalog JSON unchanged.

Final static checks: scoped git diff --check and strict UTF-8/no replacement-character/trailing-whitespace checks PASS. The27-test rerun and all local source/compiled checks passed; the documented source-fidelity and model-length findings remain OPEN.
