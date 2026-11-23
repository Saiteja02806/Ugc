# Hook Video and Talking Head Recreate prompt check

## Hook Video

All 129 selectable local Hook references resolved through both the source-video prompt lookup and the original-opening animation compiler. The source-video route resolves the reviewed performance by source hash. The starting-frame route loads the reviewed motion for the same source, carries it into Create after image approval, and compiles it to the selected generation duration. The API freezes the prompt in the job and the worker uses that text for direct generation. Hook 53's tests confirm the final questioning expression, slightly parted lips and narrowed gaze in both paths. Previously approved drafts can still carry their stored directions.

The selected model can still reject a prompt that compiles. For a four-second silent approved-frame fixture with no additional photos, 116 of 129 prompts exceed ReAPI Omni's 2,000-character cap and 39 exceed Kling 3's 2,500-character cap. Hook 53 measures 2,971 characters on that path. These are exact local string measurements against code limits. Different durations, photos or provider modes can change the total. Preserving the reviewed action while making every prompt fit those models remains open. Existing higher-budget WAN and Seedance routes allow 10,000 characters in the app and adapter. No Hook prompt, model selection or limit was changed in this audit.

## Talking Head

The gallery filter yields 9 references at or below four seconds and 16 above. The cutoff uses source reference duration. Generated duration is a separate setting.

| Source duration | What happens in Create and Recreate |
| --- | --- |
| Four seconds or less | Recreate uses the saved source opening. The user prepares and approves the influencer image. Create exposes the clip's prepared scene directions and original short line. The user can also review replacement words. Generate video combines the approved image, performance, dialogue and Sound setting. |
| More than four seconds | Create shows **Remix source hook** in place of the default instructions editor. Its dismiss button hides the invitation for that reference. The action opens **Script & Remix** on the selected reference and loads its prepared spoken hook. The user can review and edit those words, or use **Generate prompt** to adapt them to the saved business profile. The user reviews the result and applies the hook or prompt to Create, or carries it over with frame approval. Generate video is a separate action. |

The long flow separates the reviewed hook from demo narration and the generated words from scene directions. The current product contract permits a manually reviewed hook. A selected video duration must be sufficient for the reviewed words. Some longer catalog entries have broad scene summaries and lack frame-verified timing. Study with Sab is an example of a prepared hook slice extending to 44.38 seconds. A reviewed script that exceeds the selected model duration must be shortened or given a supported longer duration before admission.

Sound on adds the selected voice mode at video compilation. WAN and Seedance voice-reference mode uses the audio for delivery and the approved image as a visual reference. The first-frame-only route uses the approved image for the opening and asks for natural pitch, pace, emphasis and pauses. Sound off omits the added delivery instruction.

## Corrections and evidence

Rechecked 223 native frames across three sources. SHA-256 matched the original audit and the catalog source bindings. The published video bytes, saved openings and transcript records were untouched. Speech text was cross-checked against the previous local ASR audit. Human prosody and generated lip-sync remain unverified.

| Prompt changed | Evidence and correction |
| --- | --- |
| Close glasses selfie | The hand enters screen-right around 0.70 seconds beside the glasses, with nails visible, and leaves by roughly 1.30 seconds. The final close-up has a lowered gaze and a small closed-lip smile. The prompt previously put the gesture on screen-left at the end. |
| Mirror discovery reaction | The screen-left hand releases around 1.23 seconds. The brief blink is around 0.57–0.67 seconds. The final smile is slight with lips parted, visible upper teeth and lowered lids. The earlier wording closed the lips. |
| Low-light what reaction | The starting eyes are open. A blink follows around 0.63–0.73 seconds. The temple hand releases around 1.23–1.47 seconds. The final face has knitted brows, a narrowed gaze and parted lips. Video ends at 2.067 seconds, with audio continuing to 2.300 seconds. The prompt holds the last face across that tail. |

Only three `generationPrompt` values changed in `lib/explore/talking-head-reference-catalog.json`. `scripts/talking-head-references.test.mjs` now checks the corrected gesture and endings. The three source-bound previews and reviewed-script compiles pass. The verified short defaults and replacement examples on the frame-only Omni path fit the budget. A 2,012-character Nicki example with five extra identity photos is a conservative size fixture, rather than a supported ReAPI Omni request shape.

The focused Node suite passed 114 tests across the catalog, Hook 53, newer Hook prompts, trimmed Hook assets, Talking Head duration boundary, Script & Remix, client and API admission, and the worker with a mocked provider. The broader baseline and final runs each showed the same 13 failures in 167 checks. Some assertions expect old wording and others expose existing Hook prompt lengths. They were not rewritten to force a green result. Scoped ESLint and whitespace checks passed. Evidence is in `.tmp/recreate-prompt-recheck/acceptance.log`, `baseline.log`, `final.log` and `measurements.json`.

Reviewed the existing AGENTS instructions, targeted Explore context, incident history, global mistake memory and protected contracts. Used the previously loaded video-prompt, context-memory, immutable-contracts, regression-gate and feature-wiring procedures with frame-analysis, camera/hand/eye, original-opening and starting-frame guidance. Read-only project preflight passed. The rollback boundary is the three catalog strings and their new test. No layout or execution code changed.

Hosted acceptance is open. Both the live Hook Video route on getugcpilot.com and the Talking Head route on vidmake.io showed Deployment Paused, HTTP 402. Local checks do not establish which prompts the hosted site serves. Generated performance, speech and lip-sync are unverified. No build, deployment or paid generation occurred.
