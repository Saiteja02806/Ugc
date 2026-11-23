# Hooks 41–45: source frames and endings — 11 November 2026

## Scope and evidence

Inspected all **609 native frames** from five hash-verified local sources, in sequential30-frame contact sheets. Additional original-resolution frames:41 indices68/78/86/93;42 index141;43 indices102/109;44 indices30/94;45 indices145/167. All native timestamps and final packet display durations are in `.tmp/ending-audit-41/ending-review-receipt.json`. Source paths and SHA-256 bindings are in that receipt. Starting-image generation and output quality were not tested.

Change boundary: canonical motion records41–44 in `lib/explore/hook-keyframe-motion-plans-b.json`, focused assertions, and audit/memory records. Preserve source openings, source hashes, beat counts/timings, curated-frame bindings, other records, manual prompt edits and all UI controls. No shared compiler code changed. Rollback boundary is these four prompt records and this turn's assertion changes, compared with the `.before` snapshots in the audit directory; do not revert the pre-existing dirty worktree.

Preflight: root AGENTS.md inspected; task-relevant ending contracts in docs/ai-context/nonnegotiables.md, recent project/global incident entries and EXPLORE_CONTEXT.md consulted. Applied ugc-frame-analysis, ugc-camera-hand-prompt (including required ending-frame check), ugc-video-prompt, ugc-starting-frame, opening/middle-frame routing, context-memory, immutable-contracts, regression-gate, cross-feature-regression and verify-feature-wiring. Some large combined reads truncated; do not interpret this receipt as a fresh full read of the entire historical ledgers. Read-only `python tools/preflight.py --repo . --task ...` reported prerequisites readable. Existing worktree has extensive unrelated changes; snapshots capture the actual baseline.

## Observed source sequence and decisions

These times describe source presentation time, approximately. They do not add a new generated-time clock to the plan. The live compiler retains existing timing and retimes when required.

### Hook41 — corrected

- 0–0.267s: headphones already on, food utensil at lips, open jaw, wide upward gaze. Opening image/pose unchanged. Utensil then drops from picture.
- About0.8–1.5s: wide gaze reaches lens, mouth remains open and brows draw together.
- About1.53–2.23s: upward glance, hand still low. Earlier gaze wording left unchanged; no speculative reversal added.
- About2.27–2.6s: screen-right hand rises and fingertips meet lips. Full-resolution frame78 shows fingernails/back of hand toward camera, not palm. Eyes return wide toward lens.
- About2.8–2.97s: hand releases and lowers beside cheek; lips briefly purse. Last frames3.0–3.133s reopen into a broad rounded jaw with upper teeth visible. Hand is clear of mouth, partly edge-on with palm side visible. Brows remain drawn together, eyes very wide toward lens.
- Framing grows markedly tighter in final frames; the face fills most of the picture and most shoulders leave. Replaced the contradictory constant-face-size line with a final recording-phone approach. Physical phone approach is inferred from handheld viewpoint/background drift and growing crop; the exact share of any small head advance cannot be isolated from monocular frames. Treat that physical attribution as an inference, not visible proof of an unseen operator.

Updated three final beats, endingState, camera and final-contact constraint. A held index finger at lips is no longer requested. Source opening and early beats untouched.

### Hook42 — corrected

- 0–about1.17s: screen-left hand reaches glasses and lifts them onto head; mouth opens and eyes stay wide screen-left.
- Until about2.5s: hand remains at crown, glasses stay on head.
- About2.53–2.9s: same hand descends across mouth. Back, rings and nails face camera; palm contacts lips.
- About3.4–4.3s: gaze settles toward lens, hand cover holds.
- About4.4–4.8s: eyes leave lens toward screen-left and hold very wide beneath raised brows. Actual final frame141 confirms the direction and back-of-hand surface. Mouth remains hidden; do not invent a visible final smile or teeth.

Corrected mouth-cover rise/hold surfaces, final gaze, endingState and surface constraint. Opening, glasses path and camera unchanged.

### Hook43 — corrected

- Opening: seated at tablet/keys, lips initially parted. Brows lift, jaw opens and eyes widen toward tablet.
- Until about2.8s: open jaw and tablet stare hold, hands low.
- About2.8–3.2s: screen-left hand rises/points down toward keys; mouth contracts. Screen-right hand remains at tablet edge.
- About3.3–3.43s: jaw opens wider again. It then lifts, and by final3.666667s the mouth is a **smaller rounded opening**, not the wide peak. Brows relax slightly, eyes remain directed toward tablet with open lids. Full-resolution102/109 distinguish peak from final. Index still points at keys; nail/back visible.

Changed only final beat/endingState, describing the last contraction after the repeated jaw opening. No added smile.

### Hook44 — corrected

- 0–about0.5s: hands come together and interlace in front of chest.
- About0.6–1.0s: arms extend over laptop and joined hands rotate outward. Original-resolution30 shows the **palm side** toward camera; previous back-of-hands wording disagreed.
- About1.1–2.2s: stretch holds, head tilts screen-right, eyelids close/open. Existing body sequence preserved.
- About2.27–2.8s: head levels, hands draw back; fingers begin separating.
- About2.83–3.133333s: hands return to keys and **resume alternating typing presses**. Eyes stay lowered toward laptop, upper lids lowered, lips closed, brows relaxed. Final typing motion is not replaced with a stationary hands-on-keys hold.

Changed stretch surface in one middle beat/constraint, and final beat/state. Recording-phone line unchanged.

### Hook45 — unchanged

- 0–about0.5s: screen-right hand raises amber glass to lips; gaze on tablet, brows drawn.
- About0.5–2.2s: one drink, glass tilts at lips.
- About2.3–3.0s: glass lowers and returns upright at chest; lips close; wide tablet stare remains.
- About4.5–5.666667s: lips part and thin strand hangs toward glass. Full-resolution145/167 confirms strand, parted lips, wide tablet-directed eyes and brow tension. No final smile or second drink. Existing prompt agrees, so no text changed.

## Native ending timing

The last frame is displayed for its packet duration; its PTS alone is not the complete source endpoint. Extra generated-time hold must retain the final state, not the earlier peak.

|Hook|Frames|Last PTS(s)|Last display duration(s)|
|---|---:|---:|---:|
|Hook 41|94|3.133333|0.066667|
|Hook 42|142|4.8|0.033333|
|Hook 43|110|3.666667|0.067318|
|Hook 44|95|3.133333|0.033659|
|Hook 45|168|5.666667|0.033333|

## Wiring and regression receipt

|Path|Invariant|Evidence/status|
|---|---|---|
|Reference lookup → source-video prompt compiler|Selected ID/source resolves corrected plan|VERIFIED locally, four actual getReferenceVideoPrompt checks|
|Frame0 draft → starting-frame prompt compiler|Same correction survives source/default output duration|VERIFIED locally, actual getHookKeyframePromptPreview calls|
|Other references|No unrelated prompt changes or resolution failures|VERIFIED:82 sibling records unchanged;129 selectable references resolve/compile|
|Manual motion edits/restore, photo roles and audio|Defaults do not overwrite explicit edits or relax validation|VERIFIED:three existing targeted checks PASS|
|Hosted request → worker/provider → generated result|Deployed runtime and actual acting consume these corrections|NOT TESTED; requires separately authorized deployment/output review|

Commands/checks:

- Native extraction via ffprobe-static/ffmpeg-static; all609images visually inspected through23contact sheets plus11original-resolution follow-ups.
- `node --import ./scripts/next-server-only-test-loader.mjs --experimental-transform-types --experimental-test-module-mocks --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test` over hook01–10,11–20,21–30,31–40,41–45 motion-review tests;Hook53,61-onwards,reference-addition,approved-trims andHook89 regression scripts: **35 PASS**.
- Same test runner with `--test-name-pattern 'Hooks 40, 41|Hooks 43, 44' lib/explore/hook-motion-rewrite-contract.test.ts`: **2 PASS**, including neighboring40/45 assertions.
- Same runner with `--test-name-pattern 'explicit motion edits|video-dependent edits|main/support' lib/explore/hook-keyframe-prompt-preview.test.ts`: **3 PASS**.
- `.tmp/ending-audit-41/verify.mjs`: only B41/42/43/44 changed;82 siblings identical, including45; source hashes, metadata, beat count/timing and openingState identical. Camera unchanged except41's corrected final approach.129 active gallery references PASS source lookup and frame0 compilation.
- Existing literal contract assertions were updated only for demonstrated surface/contact/gaze corrections; no unrelated test was removed or loosened.
- Scoped ESLint and `git diff --check` PASS on the final changed prompt/test files.

Files changed this turn: `lib/explore/hook-keyframe-motion-plans-b.json`, `lib/explore/hook-motion-rewrite-contract.test.ts`, new `scripts/hook41-45-motion-review.test.mjs`, this audit, append-only `EXPLORE_CONTEXT.md`, `docs/ai-context/clear.md`, `docs/ISSUES_LEDGER.md` and global `C:/Users/chund/.codex/mistakes.md`. Temporary evidence/scripts remain in `.tmp/ending-audit-41/`.

Incident:UGC-VID-20261111-HOOK41-45-FIDELITY. **IMPLEMENTED / LOCALLY VERIFIED** for prompt data and compilers. **DEPLOYED / OUTPUT VERIFIED: OPEN.** No build, push, deployment, upload or paid generation. Correct prompt strings do not prove identity, anatomy, source fidelity or visual quality in generated clips. No new still was generated; source starting pose was preserved. Next: both Hook46 entries, then47 onward; Hook48 remains excluded from gallery.
