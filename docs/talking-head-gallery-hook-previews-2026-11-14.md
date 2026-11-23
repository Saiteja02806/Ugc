# Talking Head gallery hook cuts — 14 November 2026

The signed-in Talking Head reference gallery and public discovery use the reviewed hook cut for the 14 edited references. The full Original Source link remains available through the existing source control. The playback resolver returns no original-file fallback for these cuts, including when the asset is missing or its playback fails. The source hashes, media files, transcript records, starting frames, reviewed directions, selected Create duration and separate Demo stage keep their existing inputs.

## Review

15 selectable sources exceeded four seconds. Compared the saved spoken hook boundaries with sampled images throughout each source and targeted frames around cut or screen transitions. Checked the first and final frames of the exported media, and both sides of the single interior edit. Source times below refer to the source timeline. Encoded lengths can vary by a frame.

| Reference | Preview | Decision |
| --- | ---: | --- |
| Room explainer | 7.80s | Ends on the presenter before the laptop demonstration. |
| Car story | 9.27s | Ends on the presenter with the iced cup before the laptop. |
| Warm indoor story | 24.80s | Ends before the creator moves into the app recommendation. |
| Car explainer | 4.10s | Ends with the introduction before the first numbered point. |
| Story with a mug | 27.87s | Reuses the self-contained source, which stays on the presenter. |
| Indoor side-hustle story | 7.33s | Ends on the presenter after the opening setup. |
| Seated travel explainer | 12.73s | Ends before the phone walkthrough. |
| Story with a tumbler | 4.90s | Ends on the presenter before the app playback. |
| Three-websites explainer | 2.73s | Stops at the first frame of the website walkthrough, at 2.733333s. |
| Kitchen story | 5.72s | Retains 0–4.433333s and 8.533333s to the end, skipping the close phone display and retaining the spoken punchline on the presenter. |
| Desk study explainer | 26.50s | Ends before the laptop demonstration. The drink and prop gesture are part of her delivery. |
| Warm desk story | 10.87s | Ends with the presenter reaching forward before the computer display. |
| Casual study story | 8.00s | Ends after the opening claim, before the demonstration material. |
| Kitchen discovery reaction | 2.97s | Ends on the presenter at the cut to the phone. |
| Seated parenting story | 5.17s | Ends with the opening question and personal setup. |

The review used the previously prepared spoken selections for the majority of endpoints. It did not create fresh word-level alignment or transcribe the originals again. FFmpeg decoded all 14 derived MP4s with audio. All 14 original file fingerprints matched the source manifest after the cuts. The preserved transcript JSON fingerprint was 0ABC779E47C9E33D1B63512A6AF33D3FAC6DC9756EAF80EF5ECBEAC31ABEB7A3.

Files changed are the Talking Head catalog JSON and TS, the shared reference type and playback resolver, public reference preview projection, and shared reference gallery card/modal. Fourteen preview assets were added in public/explore/talking-head-references/v1/previews/hook-only. Three test files cover timing scope, public feed transport, legacy playback fallback and restored historical trim checks. The earlier trim test still expected wording retired by the performance pass. Updated its assertions to cover the same opening hold and final hold requirements in the current prompts without rewriting prompts.

Preflight reviewed AGENTS, targeted Explore context, incident and global mistake history, protected contracts, and Next public-folder guidance. Applied the context memory, immutable contracts, frame analysis, UI clarity, feature wiring, cross-feature and regression procedures. Project preflight passed. Incident UGC-VID-20261114-TALKING-GALLERY-HOOK-PREVIEW tracks the change. Generated media verification, source proof and contact sheets are under .tmp/talking-head-gallery-review. The 132-test scoped local run covers signed-in and public feeds, transcript and source links, starting-frame preparation, workflow state and Create admission. Hosted UI remains open. No app build, upload, deployment or provider generation occurred.

Local desktop/mobile playback QA was attempted in headless Edge, which closed before opening the test page. Browser playback and the hosted gallery remain open. FFmpeg decoding and endpoint images, scoped ESLint, no-emit TypeScript and the 132-test client/server regression run passed.
