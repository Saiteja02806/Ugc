# 2026-11-20 — Sub-four-second Talking Head word-stretch prompt fix

Incident: `UGC-VID-20261120-SHORT-TALKING-STRETCH`.
User report: for sources under four seconds the prompt loses the source's drawn-out delivery — "No way" and "What?" are clipped short instead of stretched.

## Scope

Change the stored `generationPrompt` of the eight selectable sub-four-second Talking Head references so that:

1. Each spoken word starts at the measured speech onset, not at an earlier guessed time.
2. The default directions say explicitly that the vowel is sustained / drawn out and, where relevant, that a real pause separates two words or that the vowel continues through a later head movement.
3. A user-supplied replacement script never inherits the default line's stretch note.

Not in scope and unchanged: spoken words and transcripts (they are a record), gesture/ending/cleanup sentences, the archived hidden shorts (`talking-discovery`, `talking-surprised-story`), `talking-bittenbyaturtle-hook-v2` (a continuous eight-word line with no single stretched word), all sources over four seconds, the starting-frame + identity-photo pipeline, and all provider/build/deployment settings.

## Evidence

Local ffmpeg 16 kHz decode plus a 10 ms RMS envelope over all nine selectable short sources; 42 timestamped frames at measured speech times. Full envelope data: `.tmp/talking-short-prosody-20261120/prosody.json`; frames: `.tmp/talking-short-prosody-20261120/frames/*.png`.

| Reference | Measured speech (source seconds) | Defect in the stored prompt | Change |
| --- | --- | --- | --- |
| `talking-carla-eatsss-hook-v2` | 0.29–2.14 continuous (1.85 s); loud sustain 1.27–1.83 | mouth closed at 0.80–1.30 and 1.30–1.93 treated as a silent expression | two words start 0.29, second stretched 1.25–1.93, jaw closes only as the voice ends; added a stretch sentence |
| `talking-taliameals-hook-v2` | 0.13–1.10 | speech stopped being described at 0.70 | vowel holds through the hand lower and finishes during the phone tip after 0.90; added a stretch sentence |
| `talking-kamile-mirror-discovery` | 0.57–1.31 and 1.55–2.18, real pause between words | speech started at 0.40, pause and second stretch never named | retimed both words, named the closed rounded pause, kept the open-mouthed ending; added a stretch sentence |
| `talking-kamile-car-what` | 0.61–1.42 | word placed at 0.23–0.90 | lips closed and holding until 0.61, word opens 0.61–1.05, stretch through ~1.4; added a stretch sentence |
| `talking-kamile-lowlight-what` | 1.11–2.22 | word placed at 0.60–0.80, hand release at 1.23–1.47 | hold before 1.11, word opens 1.11–1.45, stretch 1.45–1.90 with the mouth open through the 2.22 audio tail; added a stretch sentence |
| `talking-lowlight-instagram-what` | 1.15–1.77 | word started at 0.90 | pose held to 1.15, one long open vowel from 1.15, swing follows; added a stretch sentence |
| `talking-discovery-hook-v2` | 0.20–1.62, "crazy" drawn 1.06–1.62 | speech stopped being described at 0.43 | line begins 0.20 and continues through the finger and hand phases, final word drawn out 1.30–1.62; added a stretch sentence |
| `talking-nicki-kitchen-reaction` | 0.95–2.00, pause, 2.08–2.82 | closing question ended at 2.40 and the head lift clipped it | the long vowel is explicitly still sounding through the 2.40–2.73 head lift and fades near 2.8; added a stretch sentence |

The earlier review note for `talking-lowlight-instagram-what` claimed "Visible word delivery is approximately 0.90–1.35s". The original sentence was preserved and a correction pointing to the measured 1.15–1.77 s span was appended to both `talking-head-hook-reviews.json` and `talking-head-transcripts.json` so importer regeneration stays byte-stable. `selectionSha256` is not derived from notes and did not change.

## Files changed

- `lib/explore/talking-head-reference-catalog.json` — eight `generationPrompt` strings.
- `lib/explore/talking-head-animation-prompt.ts` — `talkingHeadPerformanceDirections` strips a default line's own `LINE DELIVERY:` sentence (and its preceding whitespace) when a user supplies replacement words; timing and gesture wording remain.
- `lib/explore/talking-head-animation-prompt.test.ts` — new tests for strip/no-strip and the full short-default prompt budget.
- `lib/explore/talking-head-motion-review.test.ts` — measured-delivery assertions for all eight, including Nicki's vowel continuing through the head lift; updated lowlight timing expectation.
- `scripts/talking-head-references.test.mjs` — updated lowlight gesture window expectation.
- `lib/explore/talking-head-transcripts.json`, `lib/explore/talking-head-hook-reviews.json` — appended correction note only.
- `docs/ai-context/clear.md`, `docs/ISSUES_LEDGER.md`, the authoritative root `EXPLORE_CONTEXT.md`, the smaller `docs/ai-context/EXPLORE_CONTEXT.md` log, this receipt.

## Verification

Commands run locally (Node 24.13.1, no `node_modules` in the worktree):

- Final combined run of all nine relevant test files with the loader flags below — **73/73 PASS** (8.7 s).
- Post-strip audit of all eight replacement-script builds: no `LINE DELIVERY:` residue and no double spaces; prompt lengths 1,494–1,747.
- `node --import ./scripts/next-server-only-test-loader.mjs --experimental-test-module-mocks --experimental-transform-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test lib/explore/talking-head-animation-prompt.test.ts lib/explore/talking-head-motion-review.test.ts lib/explore/talking-head-prompt.test.ts lib/explore/talking-head-script.test.ts` — **16/16 PASS**.
- Same command with `scripts/talking-head-references.test.mjs` — **15/15 PASS**.
- Same command with `scripts/talking-head-hook-trims.test.mjs` — **4/4 PASS**.
- Same command with `scripts/talking-head-transcript-import.test.mjs` — **8/8 PASS**.
- Same command with `scripts/talking-head-script-section.test.mjs scripts/talking-head-full-sources.test.mjs` — **30/30 PASS**.
- Prompt-length recompute through `buildStartingFrameAnimationPrompt` for all eleven short defaults across voice/no-voice, 0/1/5 identity photos and default/replacement scripts — all non-voice prompts ≤ 2,000 characters. Worst case: Nicki 1,949 (default line), 1,873 (five-word script), 1,950 (~90-character script); lowlight-what 1,911; Instagram-what 1,893. Voice-reference variants use the 10,000-character gate and pass.

`scripts/notbeen3-reference-preparation.test.mjs` was **NOT PASSING**: one frame-decode equality assertion at line 59 and one `Missing GCP_STORAGE_BUCKET` environment error at line 66. Neither path touches prompt text, catalog entries or files changed here; both fail independently of this fix. `npm run test:explore`, TypeScript compilation and a Next build were **NOT RUN** because `node_modules` is empty in this worktree.

## Protected behaviors

- Source words/transcripts unchanged — **VERIFIED** (catalog diff is eight `generationPrompt` lines only; transcript `fullText`/`hookText`/hashes unchanged).
- Gestures, endings, cleanup and archived records unchanged — **VERIFIED** by `talking-head-motion-review.test.ts` and `talking-head-references.test.mjs`.
- Replacement script drops the default stretch note — **VERIFIED** by two new tests.
- Starting-frame controls scene and identity photos control identity only — **VERIFIED unchanged** (no workflow/prompt-role code changed).
- 2,000-character Omni ReAPI gate — **VERIFIED locally** by recompute; live provider rejection **NOT TESTED**.
- Generated delivery actually sounds stretched — **NOT VERIFIED**; no paid generation, provider call, build or deployment was run.
- Hosted/production acceptance — **NOT VERIFIED**.

## Follow-up the same day: the composed prompt still lost the stretch

Incident `UGC-VID-20261120-SHORT-TALKING-STRETCH` (recurrence). The stored prompts above were correct, but the prompt that actually reached the provider was not.

- Root cause (CODE CONFIRMED): `talkingHeadPerformanceDirections` removed every `LINE DELIVERY:` sentence whenever `spokenScript` was set. Create always sets it — `workflowGenerationPrompt` returns the frame directions plus the reviewed hook, and Script & Remix seeds that hook from the source — so the measured stretch sentence was stripped even when the approved words were exactly the source words.
- Second defect: replacing `speaks once, out loud: “What?”` with `speaks the approved line once` dropped the terminator, producing the run-on `She speaks the approved line once Keep the room and light.` in the three Kamile short prompts.
- Fix (final, after user decision): the removal rule is gone. `talkingHeadPerformanceDirections` only replaces the quoted source line and keeps every performance sentence, including `LINE DELIVERY:`, for unchanged and replaced scripts alike. The approved-line replacement keeps its period, and `formatTalkingHeadPromptExport` uses the same function, so the Script & Remix copy and the Create prompt agree. Accepted consequence: a replaced business script keeps a delivery sentence that may name the source's word count or duration; the timed beats already behaved that way, and the approved-script block still overrides the words.
- Supporting change: `talking-kamile-lowlight-what` was compacted by 50 characters (two scene-phrase rewrites plus a shorter delivery sentence, all reviewed facts kept), because keeping the full note pushed the five-photo plus cleaned-image case over the 2,000-character Omni/ReAPI gate.
- Verified locally: all eight selectable sub-four-second sources keep their measured `LINE DELIVERY` wording through both the direct Create path and the export→Create round trip, with no run-on, no leftover quote marker and no double space; worst composed prompt 1,993 characters (Nicki), lowlight 1,949, all finite variants under 2,000. Tests: 166/166 Talking Head, prompt and admission suites; scoped ESLint clean; changed files type-clean (whole-repo `tsc` is currently blocked by merge markers in another agent's `components/generation/ai-studio-composer.tsx`).
- Unchanged: spoken words, transcripts, gestures, endings, cleanup, the two archived hidden shorts and all >4-second sources; duration remains the user's choice. Only the one compaction above touches catalog text.
- NOT VERIFIED: generated stretched audio, provider output, hosted acceptance. No paid call, build or deployment. Duration checked and closed: prepared starting frames carry 3 s on WAN/Kling and 4 s on Omni/Seedance for every short source, against measured speech ends of 1.11–2.93 s, so the stretched vowel always has room. The gallery chooser can briefly show 2 s for a sub-2.5-second WAN reference, but Talking Head requires an approved frame and the frame load replaces it, so 2 s cannot reach generation.
