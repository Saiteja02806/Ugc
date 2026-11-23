# Hooks57–60: full-clip frame audit — 11 November2026

**No prompt changes needed.** All309nativeframes in12sequential contact sheets were inspected, with six original-resolution follow-ups:57frame76;58frame92;59frames11/56;60frames65/81. Existing plans match the observed motion and final expressions. This expands the previous ending-focused review to full-clip coverage for these four videos.

Sources were SHA-256 verified before extraction. Source paths, hashes, every frame index/PTS and packet display durations are in `.tmp/ending-audit-57/ending-review-receipt.json`. Full-resolution images and sheets are in the per-source directories under that same audit folder. Counts derive from decoded manifests.

## Hook57 — unchanged

Opening image already has red can low on screen-left, rounded lips and gaze up screen-left. About0–0.6s the same hand raises the upright can slightly away from mouth while jaw opens into a tooth-showing smile. Around0.6–1.07s gaze settles wide on lens. About1.07–1.23s can lowers below bottom edge and gaze returns up screen-left. Around1.23–1.97s handheld view eases back/tips up, showing more ceiling and a smaller face. About1.97–2.33s head turns slightly screen-left and the same empty hand rises: palm meets forehead, fingers cross closed eyes/nose bridge, back of hand visible. Through final2.533333s contact holds and teeth remain visible below the hand.

Existing prompt preserves can removal before empty-hand return, the single camera retreat/tip, hidden final eyes and visible smile. No new drink, eye gaze under the hand or extra gesture added.

## Hook58 — unchanged

Opening image: parted lips, some ceiling/chest visible, gaze slightly up screen-left. About0–0.3s handheld approach enlarges face, jaw opens wider; gaze/jaw hold untilabout1.27s. About1.27–1.8s small retreat reveals more ceiling/chest and corners lift into open tooth-showing smile. About1.8–2.13s screen-left hand comes above brows, passes across forehead and eyes close. About2.13–2.33s same hand slides down over nose to mouth; palm contacts mouth, back/nails face camera, fingers angle up along screen-right cheek. Through final3.066667s eyes stay closed and mouth/nose cover holds.

Existing approach/retreat, forehead-to-mouth path, hand surface and closed final lids agree. Hidden mouth is not given an invented visible final smile.

## Hook59 — unchanged

Opening image: seated on couch, wider selfie, small smile and hands low. Around0–0.21s camera approaches, face grows, eyes widen lensward and smile opens. About0.21–0.34s screen-left hand rises diagonally to side of nose: back/nails visible; hand hides only screen-left mouth corner while open smile remains visible screen-right. This partial cover holds. About0.57–0.89s eyes close once then reopen toward screen-left. About0.89–1.01s hand leaves nose and lowers out screen-left, revealing compact closed-lip smile. About1.01–1.41s view levels slightly, gaze returns lensward and smile opens broadly. Final1.866667s holds broad toothy open smile and lens gaze, hand out of view.

Full-resolution11/56confirm partial coverage and the final broad smile. Existing sequence matches without adding a full mouth cover or holding the earlier closed smile at the end.

## Hook60 — unchanged

Opening image: lens gaze, slightly parted lips, hands below picture. Brief hold untilabout0.23s. About0.23–0.4s screen-left hand rises back toward lens; palm meets mouth and fingers lie diagonally toward screen-right cheek. Eyes narrow. About0.4–2s cheeks lift and squint holds behind mouth cover. About2–2.13s same hand leaves lips and reaches toward lens index-first; smile becomes visible and eyes reopen lensward. About2.13–2.43s fingers grow large in lower foreground, face remains visible above. About2.43–2.7s hand settles along bottom edge, smile softens and eyes remain on lens. Phone stays roughly the same distance.

Full-resolution65/81confirm foreground hand depth and softened final smile. Existing prompt correctly separates moving hand from recording-phone movement and does not keep the peak squint through the ending.

## Native ending timing

|Hook|Frames|Last PTS(s)|Final display duration(s)|
|---|---:|---:|---:|
|Hook 57|77|2.533333|0.033333|
|Hook 58|93|3.066667|0.033333|
|Hook 59|57|1.866667|0.033333|
|Hook 60|82|2.7|0.033333|

The final frame's packet hold is included in the source endpoint; extra generated-time holds retain the existing final expression/contact rather than the earlier reaction peak.

## Local compilation and preservation

- Actual getReferenceVideoPrompt and actual frame0 draft/getHookKeyframePromptPreview exercised for57–60at source/default durations. **Four focused compiler checks PASS.** Source/identity roles unchanged; literal opening still establishes initial pose.
-129selectable source references resolve and compile through source-video/frame0 paths.48still excluded. This is local compilation, not hosted acceptance.
- All127records in snapshot plansA/B/Cand public-middle files identical to beginning-of-turn working copies. No source bindings, opening states, timelines, camera fields, constraints or previous corrections changed.
- Commands: `node --import ./scripts/next-server-only-test-loader.mjs --experimental-transform-types --experimental-test-module-mocks --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test .tmp/ending-audit-57/compiler-review.test.mjs`;same runtime `.tmp/ending-audit-57/verify.mjs`. Both PASS. No permanent tests or application edits added for unchanged data.

Applied the previously loaded frame-analysis,camera-hand-prompt,video-prompt,starting-frame/opening/middle routing,context-memory,immutable-contracts and engineering verification procedures. This turn reread the ending skill/contract and recent global/project ledger/context entries; it does not claim a fresh full read of all historical ledgers. Extensive prior dirty work preserved.

Files written: this audit and append-only verification notes in EXPLORE_CONTEXT.md,docs/ai-context/clear.md,docs/ISSUES_LEDGER.md and global C:/Users/chund/.codex/mistakes.md. Temporary manifests, sheets, source frames and checks remain under .tmp/ending-audit-57. No new defect found, no new incident opened and no prompt/application file changed. Prevention applied: preserve same-hand prop continuity, distinguish visible/hidden ending expression, and leave source-matching prompts unchanged.

**LOCALLY VERIFIED:** full source sequence and actual local Recreate prompt compilation. **DEPLOYED / OUTPUT VERIFIED: OPEN.** No build,push,deployment,upload,media edit or paid generation. No generated influencer still/video reviewed; provider-side acting/anatomy/identity fidelity untested. Next full-clip batch starts61;later previous ending reviews do not establish newly reviewed whole-clip coverage.
