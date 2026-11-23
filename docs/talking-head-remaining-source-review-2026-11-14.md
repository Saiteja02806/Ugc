# Remaining Talking Head source review

The twelve longer references had useful scene descriptions but omitted meaningful gestures, eye changes or the final expression. The local catalog now describes those actions from the approved opening pose through the reviewed spoken hook. The original source dialogue and reviewed transcript are preserved. This review follows the saved spoken-hook range. In the Kitchen story, where a phone demonstration interrupts that range, the prompt adapts the interval into a face-focused pause and retains the reaction after the prop drops.

All twelve local source SHA-256 values match the extraction receipt. Review used sampled frames through each spoken hook, 60 native frames for each ending, selected endpoint images, and a sampled look at the later source footage. The ending times below come from the source PTS and the saved script boundary. They are source evidence, not mandatory clock times for business remixes with different durations.

| Catalog reference | Source hook end / last frame PTS | Action and ending corrections |
| --- | --- | --- |
| Car story | 9.240 / 9.233 s | Iced cup stays low. The index rises beside the straw again, gaze returns from the window and the faint smile softens. |
| Warm indoor story | 24.780 / 24.767 s | Chest gesture develops into pinches and an open palm. The hand lowers beside the lamp as soft lids and a small closed-lip smile settle. |
| Room explainer | 7.780 / 7.767 s | Finger count gives way to a broad smile. The screen-right index rises for the closing phrase as the smile softens, with eyes near the lens. |
| Story with a mug | 27.780 / 27.766 s | The mug lowers and changes from a handle grip to a two-handed hold. Finish slightly forward with open eyes and parted lips. |
| Indoor side-hustle story | 7.320 / 7.300 s | Close pointing gives way to a wider palm gesture. Hand settles low while the eyes widen and the upper teeth show. |
| Seated travel explainer | 12.720 / 12.700 s | Pinches and open hands give way to the thumb-index circle. Forearms settle low, gaze returns near the lens and lips purse softly. |
| Desk study explainer | 26.480 / 26.467 s | Packet lifts as the drink turns red. Both thumbs briefly rise, then the screen-left index stays near the chin as the lips soften into a purse. |
| Warm desk story | 10.860 / 10.833 s | The tablet lowers to the table after a screen-left turn. Fingers briefly rise and the arm extends toward the lower-left of the recording camera. Eyes are open and lips slightly parted. |
| Kitchen story | 9.540 / 9.533 s | Downward look and a sit-back lead to a pause. The original shows a phone in that pause. Keep the generated pause focused on the face, then return to direct gaze and the parted-lip last word. |
| Kitchen study explainer | 44.380 / 44.367 s | Blade and apple handling alternate with glances at the lens. The eyes return to the lens for the last phrase, with the blade low and mouth slightly open. |
| Casual study story | 7.980 / 7.967 s | Slight handheld angle change and a brief blurred hand give way to a centered gaze and slightly parted lips. |
| Seated parenting story | 5.160 / 5.133 s | The raised index curls into a pinch, then lowers slightly. The eyes return to the lens with a soft questioning look and a hint of teeth. |

The frame review sampled the complete spoken interval at quarter-second intervals and reviewed the final two seconds frame by frame. It did not manually inspect every native frame of the entire source or independently revalidate the audio transcription. Evidence is under .tmp/hook-length-fix/talking-remaining, including source and frame receipts, contact sheets, the exact pre-edit catalog and the final local test log.

Only the twelve targeted generationPrompt values changed in lib/explore/talking-head-reference-catalog.json. Structural before/after comparison verified the unchanged speech suffix for every record and equality of all other catalog fields. Tests changed in lib/explore/talking-head-motion-review.test.ts and lib/ai-studio/video-generation-api.test.mjs. Project context and incident records were appended. Rollback consists of restoring only these twelve prompt values from the pre-edit snapshot and reverting the incremental test assertions.

Recreate source lookup, wrong-hash rejection, preview and final compiler are VERIFIED locally for all twelve. The exact updated Room explainer motion reaches the API job input with the owned opening frame and a reviewed replacement script. Focused client, API, worker-adapter, recovery, script and Hook regressions passed 205 of 205 with external services mocked. Root TypeScript no-emit, scoped ESLint and scoped diff whitespace check passed. Saved custom and historical snapshots can retain their original directions. Hosted Recreate and generated quality remain NOT TESTED. No build, deployment or generation was run.

Preflight used the workspace instructions, targeted Explore context, incident and global mistake history under the existing permission for targeted prompt work, applicable protected contracts and read-only preflight. Applied frame analysis, source prompt completeness, camera and hand, starting frame, opening frame, video prompt, immutable contracts, regression gate, feature wiring and cross-feature regression. UGC-VID-20261114-TALKING-LONG-PERFORMANCE now covers this final batch.
