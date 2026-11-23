# Talking Head: both source-duration paths — 13 November 2026

Audit requested before fixes. **No application source, prompt, catalog, dependency, configuration, database, worker or deployment was changed by this audit.** Only this report, required append-only incident records and local audit artifacts were written. No build, development server, media upload, new Remix inference, image/video inference or publishing action was started. Production navigation performed the application's ordinary source-preparation requests; these are distinct from image generation.

## Scope and acceptance

The threshold is the **source video's duration**, strictly greater than 4 seconds. A 26.956-second source whose selected spoken introduction is 2.74 seconds still belongs to the longer-source path. Current local gallery: 25 references, 9 at/below 4 seconds and 16 above 4 seconds. No current catalog entry is exactly 4 seconds; the existing parent boundary test covers 4 versus 4.001 seconds.

Trace: source → original-opening image preparation → approved image and identity photos → voice selection → serialized request → ownership/capability validation → frozen job → worker → native provider HTTP body → selected result. Longer sources additionally require source-bound transcript → business Remix → review → Create → video. Starting-image quality was outside new paid execution: the user's accepted starting-frame behavior must be preserved.

Baseline: current working tree at HEAD `4bd20932503e3cab343aec185173ebf95355560c`, with substantial pre-existing uncommitted work. This report does not attribute those changes to this audit. Authenticated production began at `https://www.getugcpilot.com/explore`, which redirects to `https://vidmake.io/explore`. The Talking Head flow was checked on the resulting production domain. The connected database project's URL matched the local application's Supabase URL; database inspection used SELECT only.

Preflight: repository preflight passed discoverability/readability; it does not prove functional acceptance. Read the supplied/current AGENTS instructions, full nonnegotiables, relevant sections of EXPLORE_CONTEXT, clear.md, ISSUES_LEDGER and global mistakes, existing Talking Head audit receipts, and actual source/test code. The two very large historical context/incident files were reviewed selectively for this audit, not claimed as full reads. No application-code editing preflight was bypassed to make a fix.

Procedures read/applied: ugc-context-memory, ugc-immutable-contracts, ugc-ui-clarity, ugc-starting-frame, ugc-video-prompt, verify-feature-wiring and cross-feature-regression; Supabase guidance for read-only persisted evidence. Product Design index/audit guidance was consulted for screenshot evidence, but this is primarily a code/wiring audit, not a claim of complete visual/accessibility acceptance.

## Findings, in priority order

### F1 — Production uses older, incorrect short-source words and default instructions (P1, live observed)

Production GET `/api/explore/talking-head-script?referenceId=talking-kamile-mirror-discovery` returns the shopping caption `Been shopping at Lidl for 8 years and NOW I FIND THIS??` as `hookText`. Its review notes explicitly describe caption extraction and no audible speech. The live UI displays those words as **Your script**. The same source hash in the current local transcript has `No way.` Production's catalog default also says the reaction is silent; the current local default explicitly speaks the line.

This is fresh production API/UI evidence of a mismatch. The local correction's acoustic/source acceptance is documented in the earlier short-source audit; the source video was not re-listened to or re-reviewed frame by frame in this audit. All 23 shared live catalog default strings differ from the local ones. Production returns 33 raw catalog entries/23 after the existing discovery filter; local returns 35/25. The two new short references are absent from production. **Do not equate passing local tests with corrected production behavior.** Exact release packaging/version cause remains unverified; this audit does not authorize deployment.

Related incident: UGC-UI-20261109-TALKING-HEAD-DEFAULTS. Production recurrence: UGC-VID-20261113-TALKING-PRODUCTION-DRIFT.

Evidence: `.tmp/talking-head-deep-audit-20261113/production-mirror-script.json`, `production-references.json`, `03-short-script.png`, `04-mobile-script.png`, `probes.json`.

### F2 — Reopening Remix after frame approval can leave old words active and supersede newer preparation edits (P1, local reproduced)

`TalkingHeadScriptSection.onChange` updates `preparation.script`, not Create immediately. The parent commits it only through `approveStartingFrame`. Closing the preparation merely sets `preparation` to null. A real-parent local probe approves original words, reopens via the invitation, edits the script, closes, and observes the original script still in the generation draft. On reopening, `preferInitialScript=true` and `initialScript` again contain the older Create words. The child restoration logic gives that initial value priority over a different saved preparation draft.

The UI footer mentions using the starting frame to carry words into Create, but there is no direct Apply script/return action in Script & Remix. For an already approved image, this is a poor handoff and a recoverability risk. Preserve explicit newer Create edits when designing the correction; do not simply remove all precedence/recovery guards.

Additionally, editing **Video prompt** modifies only `saved.videoPrompt.text`. It is copy/export text. `onChange` and frame approval carry only spoken words and review state; generation reassembles directions plus `talkingHeadScript`. Full exported prompt edits never automatically reach the video request. This is established copy/export behavior, but it does not satisfy an expectation that edits in that box automatically control in-app generation.

Sources: `components/explore/hook-workflow-preview.tsx:156`, `:469`; `components/explore/talking-head-script-section.tsx:19`, `:45`, `:136`; `lib/explore/workflow-generation-client.ts:44`. Probe: `parent-probe.tap` (`AUDIT_PARENT`). Incident: UGC-UI-20261113-TALKING-REMIX-HANDOFF.

### F3 — Offered durations and full scripts do not fit the Talking Head compiler (P1, local API reproduced)

The starting-frame picker offers Kling 4.0 durations 3–30 seconds and FLUX 3 durations 5–20 seconds. `buildStartingFrameAnimationPrompt` hard-rejects anything above 15 seconds for Talking Head, even though the API passes a model-specific `maxDurationSeconds`. Actual common-API probes at 16 seconds return HTTP 400 for both models before reservation. The full catalog/duration probe finds all Kling 16–30 and FLUX 16–20 choices rejected by this compiler.

Four visible prepared hook ranges exceed 15 seconds: warm story 24.78s, mug story 27.78s, Katie 26.48s, Sab 44.38s. Six visible source scripts exceed the app's 15-second speech estimate; Car story's 9.24-second hook is estimated at 15.8 seconds. These are heuristic estimates, not measured delivery durations. The Remix system deliberately preserves full introduction length; prompt generation can finish before the user discovers that the resulting script cannot fit an available Talking Head generation path. A warning after output is not an executable long-video solution.

Sources: `worker/src/lib/hook-starting-frame-video.ts`, `lib/explore/starting-frame-workflow.ts:37`, `lib/explore/talking-head-script-input.ts`, `components/explore/talking-head-script-section.tsx:138`. Evidence: `probes.json`, `api-probe.tap` (`AUDIT_DURATION`). Incident: UGC-VID-20261113-TALKING-DURATION-GATE.

### F4 — Five identity photos plus voice pass the client but fail backend admission (P2, local API reproduced)

The client allows the approved image, five owned identity photos and one voice on WAN/Seedance. Backend checks initially allow that image count, then set the total-file limit to the five-photo limit. Five photos + one audio are consequently rejected with `This model accepts up to 5 reference files in Vidmake.` Four photos + audio are accepted. Both models reproduce this in the actual API; their actual provider request builders accept all six ordered images plus audio. No reference was dropped or paid provider called in these probes.

The source of the inconsistency is `maxReferences = startingFramePhotoLimit` at `lib/ai-studio/video-generation-api.ts:513`, followed by counting audio at `:519`. Align the existing capability across client/admission/provider; silently discarding a photo or reducing existing functionality is not an acceptable correction.

Evidence: `api-probe.tap`, `probes.json` audioChecks. Incident: UGC-VID-20261113-TALKING-VOICE-PHOTO-COUNT.

### F5 — Some short prompts exceed the selected Omni route's limit (P2, local reproduced; prior OPEN issue)

ReAPI Omni has a 2,000-character application/adapter gate. The current four-second Nicki default compiles to 2,168 characters even without identity photos. A five-word approved script causes all nine selectable short prompts to exceed the limit (2,089–2,394 characters). The source motion still embeds old default speech; the separate approved block overrides it but adds length and leaves competing dialogue in the assembled text. The client validates the shorter pre-wrapper directions rather than this final route-specific string, so valid-looking inputs can fail at server admission. The direct Gemini route is distinct and must not be generalized from this ReAPI limit.

This rechecks UGC-VID-20261112-TALKING-SHORT-PROMPT-LENGTH against the current API/shared policy and adapter. New provider HTTP rejection/output was not requested. Source-motion fidelity findings from the previous under-four-second audit remain OPEN; no new source-frame quality claim is made here.

Sources: `lib/explore/starting-frame-workflow.ts`, `lib/ai-studio/video-generation-api.ts:469`, `worker/src/lib/video-prompt-policy.ts`, `worker/src/lib/reapi-video.ts`. Evidence: `probes.json`.

### F6 — Voice selection has an important mode change and a live sample limitation (P2 clarity/acceptance gap)

Adding audio changes a generated frame from a literal first-frame input to **image_voice_reference** mode. The approved picture becomes Image 1 in general reference images. It is not sent as `first_frame`; Audio 1 supplies voice characteristics/delivery, while the reviewed script supplies words. This is an existing explicitly approved product exception, not an accidental dropped image. The picker currently explains vocal guidance but does not explain the first-frame tradeoff. Provider documentation distinguishes strict frames from freely interpreted references; schema acceptance cannot prove identical opening pixels, exact voice matching or lip-sync.

The live voice selector also shows bookmarked voices with **Use sample** disabled. The audio bootstrap returned `canGenerate=false`, `canClone=false`, `canUpload=false` and an invited-account message. Its UI truthfully calls these preview-only. This blocks that saved-preview route for the checked account; it is not evidence that the separate generic user-file upload route is disabled. The uploaded-file route remains distinct and needs its own live upload/output acceptance.

Official checks: [WAN media families and audio inputs](https://reapi.ai/docs/wan-3-0), [Seedance reference inputs](https://reapi.ai/docs/seedance-2-5). The app intentionally allows fewer audio inputs/shorter outputs than the provider; these documented provider capabilities are not an authorization to expand them here.

Evidence: `02-voice-selector.png`, `production-audio-bootstrap.json`, `api-probe.tap`, source worker/adapter checks. Acceptance incident: UGC-AUDIT-20261113-TALKING-HEAD-PATHS.

### F7 — Audio duration validation trusts browser-reported metadata (P2, code-confirmed validation gap)

The generic upload completion route checks ownership, storage key, object size and declared storage content type, then saves `body.durationSeconds`. It does not decode/probe the uploaded audio's actual duration or playability. Generation correctly consults that saved record, but its 1/5-second minimum and 15/30-second maximum are therefore based on browser-reported metadata, not an independent server measurement of the bytes. A malformed/mislabeled recording or inaccurate duration can reach later provider validation; actual failures from such a file were not exercised here. Do not describe saved duration alone as proof the correct usable audio was validated.

Sources: `app/api/media/complete-upload/route.ts:49`, `:88`, `:114`; `lib/ai-studio/video-generation-api.ts:677`. Keep this OPEN for a narrowly scoped upload/consumer check using distinguishable real audio bytes, with no live invalid uploads performed by this audit. Incident: UGC-VID-20261113-TALKING-AUDIO-METADATA.

## Exact voice path and models

1. **Choose audio:** `WorkflowAudioReference` uses `useLocalWorkflowMedia('audio')`. Initial selection reads browser metadata and retains a File; it does not upload immediately. Replacement revisions prevent stale completion. Errors retain the prior preview but block generation until recovery/removal.
2. **Generate snapshot:** `WorkflowGenerationBoundary.uploadReference` calls `uploadAIStudioReferenceMedia`. That helper uses prepare-upload → storage PUT → complete-upload and obtains an owned media asset. `createWorkflowGenerationClient` freezes the click and sends `referenceAudioUrls`, `referenceAudioAssetIds` and `startingFrameMode: image_voice_reference` to workflow-start.
3. **Admission:** workflow-start delegates to the actual common API. It requires a generated owned Talking Head frame, Sound on, exactly one voice, compatible model, matching asset URL/owner/readiness/MIME/size and stored duration. The duration originates in browser metadata; F7 limits the strength of this validation claim. A standalone uploaded starting picture cannot use this voice exception. WAN voice 1–15s; Seedance voice 5–30s (app policy), MP3/WAV and 15 MB maximum. Unsupported modes block; they do not silently switch the model. The generic picker accepts audio broadly, so MP3/WAV requirements should be clearer before users select another recording format.
4. **Job:** the atomic path freezes audio URL/ID/duration, final prompt, provider and a `startingImageReference` provenance receipt. Image 1 is prepended to general reference photos; literal-frame fields are intentionally omitted on this branch. Durable workflow admission commits the batch before dispatch; recovery uses the original request identity.
5. **Worker/provider:** worker reads the frozen audio URLs/durations, resolves readable owned references at execution and passes them to `generateReapiVideoBuffer`. The native request contains exact `audio_urls`, ordered `image_urls`, reference mode and generated-audio on. Recovery reuses the saved task, rather than resubmitting it.
6. **Result:** normal job/owned-asset selection/recovery logic exists. Correct voice identity, exact words, natural prosody, mouth timing and image adherence require watching/listening to the actual generated clip.

| User choice | Actual route | Voice reference |
| --- | --- | --- |
| WAN 3.0 | ReAPI `wan3.0-video` | Supported under conditions above |
| Seedance 2.5 | ReAPI `doubao-seedance-2.5-face` | Supported under conditions above |
| Omni Flash | ReAPI `gemini-omni-1-1` | Not supported |
| Explicit direct Gemini identity mode | Gemini | Not supported together with voice |
| Kling 3 / Kling 4 / FLUX 3 | Respective ReAPI model | Not supported in this app |

Voice is currently optional; without it, a model generates speech from the script with Sound on. A recording is not automatically transcribed into the script and is not used as a background track. Requiring audio universally would be a product change, not a current invariant.

## Default instructions and Remix content

Short references retain editable source instructions. The source-hash-bound catalog supplies the clip's own directions. The server then adds duration; approved-image identity/scene continuity; optional ordered identity-photo roles; natural Talking Head/user-script-only/no-demo/no-invented-claims rules; the per-source directions; optional highest-priority **APPROVED SPOKEN SCRIPT**; text/logo cleanup; and Sound on natural speech/lip-sync or Sound off silence. Adding voice prepends Audio 1 voice/delivery-only guidance and explicitly relaxes literal first-frame semantics. These are generated-model instructions, not a guarantee the model follows them. Exact current source directions and fully compiled four-second default/approved-script-plus-voice examples for all 25 visible references are frozen in `.tmp/talking-head-deep-audit-20261113/compiled-instructions.json`; the reviewed script there is clearly labeled as a five-word test fixture.

For sources >4 seconds, current local code replaces the reference editor with the compact dismissible invitation. Its action opens the same source/draft at Script & Remix and does not call the model. Dismissing does not clear source directions; those still participate in compilation. This is guidance, not a mandatory paid-Remix gate. Actual invitation rendering after a generated frame was not exercised live because no matching generated frame was created in this audit.

Inside Remix, the source API separates immutable full transcript from selected hook words. Source, transcript and selection hashes are checked. Review is required. The POST freezes business context/version and source/script, claims a durable unique request and calls `gpt-6.1-terra`, medium reasoning, prompt version 2 (validated environment override can select gpt-6-luna). Its system requests small natural business-specific changes, source structure/tone/length preservation, no unsupported claims/testimonials/numbers, no demo narration or new sales pitch, and JSON spoken words only. A returned draft is not automatically video-approved. Late results cannot replace newer edits; uncertain requests recover by GET without another model call. Semantic business accuracy still requires human review and real output checking.

## Evidence matrix and remaining acceptance

| Boundary | Local/code evidence | Production/output evidence |
| --- | --- | --- |
| Source >4 invitation and <=4 defaults | VERIFIED threshold, navigation, preservation in current code and targeted real-parent probe | NOT TESTED after live frame approval |
| Starting-frame source/identity roles | VERIFIED receipt/selection code and existing relevant UI tests | Source-frame UI viewed; no new generated-image quality acceptance |
| Voice serialization → API → job → worker HTTP body | VERIFIED actual integrated path with mocked DB/billing/network; photo-count failure also reproduced | No current image-plus-voice success receipt found; fresh upload and provider consumption NOT TESTED |
| Voice unsupported/invalid inputs | VERIFIED local rejection/recovery tests | Preview-only saved sample limitation OBSERVED |
| Default instructions/transcript | Current strings compiled; model limits measured | FAILED alignment: old live defaults/caption-as-script observed |
| Business Remix | Source/review/business/claim/recovery checks VERIFIED locally; four completed Terra-v2 receipts exist in DB | Source/section UI OBSERVED; no new Remix/semantic result acceptance |
| Remix script/full-prompt handoff | FAILED requested seamless return; reproduced old script after close; export-only text confirmed | Actual new business output → video NOT TESTED |
| Long durations/scripts | FAILED model-offered durations at actual local API; all visible hooks measured | New long video NOT TESTED |
| Final video voice/words/lip-sync/scene | NOT VERIFIED by mocks or job status | OPEN: actual watched/listened output needed |

Read-only DB evidence found three completed WAN/ReAPI jobs labeled Talking Head on 4 November, all without audio references, approved-script fields or frame receipts. Four completed Terra-v2 Talking Head text-remix receipts exist. No completed current `startingImageReference` voice job was found. The older unrelated audio-reference records do not prove this path. These aggregate/field checks do not claim exhaustive knowledge of every unlabeled historical job.

## Commands, tests and screenshot receipt

Artifacts: `.tmp/talking-head-deep-audit-20261113/`.

- `python tools/preflight.py --repo . --task ...`: PASS discoverability/readability, no mutation.
- Actual client/API/script suites using `next-server-only-test-loader`, Node module mocks and TypeScript transformation: **139/139 PASS** (`local-tests.tap`).
- Current worker TypeScript plus real native adapter using both existing loaders, no worker build: **34/34 PASS** (`worker-source-tests.tap`).
- Actual cross-boundary reference wiring suite, with real client/API/job serialization/worker/HTTP builder and external dependencies mocked: **8/8 PASS** (`reference-wiring.tap`).
- Temporary real-API audit probes: **2/2 PASS**, reproducing photo-count and long-duration failures (`api-probe.tap`). Passing here means the defect was reproduced, not fixed.
- Wider existing UI/parent run: **101 PASS / 19 FAIL**. One file initially failed from omission of the source worker loader; correct invocation then passed all 8 tests above. Eighteen parent checks stopped on an existing missing harness stub for `workflow-background-audio-picker`; they do not establish product regressions (`ui-parent-tests.tap`).
- Temporary parent harness with that unrelated import represented: long-source navigation and new close/reopen audit probe PASS; existing frame-approval check FAILS its old Sound-never-changes assertion because current code intentionally defaults a newly approved Talking Head frame to Sound on. This pre-existing assertion/policy mismatch was not changed (`parent-probe.tap`: 2 PASS / 1 FAIL). Do not claim all regressions pass.
- `probe.mjs`: all 25 visible catalog/transcript rows compiled/measured, all offered model durations tried against the actual compiler, and 6 WAN/Seedance audio/image native bodies checked (`probes.json`). Production catalog label was corrected to distinguish 33 raw entries from 23 visible entries.
- Final receipt checker initially omitted explicit UTF-8 for its first JSON read and failed under Windows cp1252. The corrected UTF-8 command PASS verifies all25instruction snapshots, six audit/product records in both project ledgers and five screenshot files. Recorded as corrected helper recurrence UGC-AUDIT-20261113-TALKING-RECEIPT-UTF8; no application behavior was implicated. Scoped documentation diff whitespace check PASS (existing LF/CRLF notices only).
- Production UI: long Car story starting frame → Script & Remix; close → short Mirror starting frame → Script & Remix; switch sections and return. No paid button clicked. Long source API and short source API returned 200. No browser console errors were observed; warnings were present and are not claimed resolved.
- Desktop captures at the browser's initial desktop size (long-script image 1102×605); mobile at 390×844. Mobile dialog scrollWidth and clientWidth both 373px: no horizontal overflow in that captured state. This is not complete accessibility/responsiveness acceptance.

Captured files were opened and inspected: `01-long-script.png`, `02-voice-selector.png`, `03-short-script.png`, `04-mobile-script.png`, `05-mobile-frame.png`. The live script example below illustrates F1:

![Production short source script](C:/Users/chund/OneDrive/Desktop/UGC/.tmp/talking-head-deep-audit-20261113/04-mobile-script.png)

These screenshots show source preparation, not newly generated output. No before/after implementation comparison exists because no application change was made.

## Recommended correction order, pending the user's decision

1. Resolve production/local transcript and default divergence through a separately authorized, complete release; do not deploy as part of this audit.
2. Define an explicit script/prompt Apply-and-return behavior for the already-approved frame, preserving newer Create edits, recovery receipts and image identity. Decide whether full prompt edits should drive in-app generation or remain clearly labeled copy/export output.
3. Align duration selection and compiler/provider support while preserving existing capabilities and full reviewed scripts. Longer-than-supported hooks need an explicit supported workflow decision; never silently shorten/speed up them.
4. Fix the voice/photo total-count inconsistency without dropping references. Explain the existing general-reference versus literal-frame tradeoff at selection.
5. Assemble and validate complete prompts against the selected route before submission; separate source motion from replaceable dialogue while preserving historical frozen jobs and user edits.
6. Only after those boundaries are ready, perform authorized live short and longer-source runs. Verify exact submitted audio asset/bytes, worker task/provider receipt, rendered speech/script, voice match, lip-sync, identity/scene, duration and visible selected result. Keep generated-output acceptance OPEN until watched/listened.

No application fix is implemented by this receipt. New records: UGC-AUDIT-20261113-TALKING-HEAD-PATHS; UGC-VID-20261113-TALKING-PRODUCTION-DRIFT; UGC-UI-20261113-TALKING-REMIX-HANDOFF; UGC-VID-20261113-TALKING-DURATION-GATE; UGC-VID-20261113-TALKING-VOICE-PHOTO-COUNT; UGC-VID-20261113-TALKING-AUDIO-METADATA. Prior prompt-length and source-fidelity issues remain OPEN. The test-invocation/harness limitations are retained rather than erased.

Files written by this audit: this report; append-only `docs/ISSUES_LEDGER.md`, `docs/ai-context/clear.md`, `EXPLORE_CONTEXT.md`, `docs/ai-context/EXPLORE_CONTEXT.md` and `C:/Users/chund/.codex/mistakes.md`; evidence/helpers under `.tmp/talking-head-deep-audit-20261113/` and browser tool captures. The context append records the observed recurrence; no product/architecture decision or historical entry was rewritten. No existing application file was edited.
