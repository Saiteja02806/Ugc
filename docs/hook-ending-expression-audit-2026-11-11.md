# Hook ending-expression audit — 11 November 2026

Hook53's ending now describes the brief tooth-showing smile softening into relaxed mouth corners, slightly parted lips, drawn brows and slightly narrowed lensward eyes. The screen-left index stays beside the lower lip in the tight crop. Last transition, ending beat and endingState agree; extra generated time holds that completed final pose. Sourcehash,startingframe,timing,openingandonewhatarticulationareunchanged.

Recreate evidence: scripts/hook53-ending-expression.test.mjs executes the actual source-video lookup and actual starting-frame prompt compiler for source-timed3sandreviewed4sdefault exports. Both include the corrected ending and exclude the old stronger smile hold. Twelve focused checks pass across the new regressions and existing release/trim/Hook89checks. Scoped ESLint and gitdiff--check pass. JSON plan integrity comparison shows onlyHook53changed inplansB,with32siblings unchanged and its firstthreebeats identical. No TypeScript implementation changed and no new whole-app typecheck was required for this data-only prompt change.

The user-requested ending-frame section was appended to .agents/skills/ugc-camera-hand-prompt/SKILL.md using skill-creator guidance. It requires actual finalframeplusallframesinthefinaltransition,includingpresentationholds;observableemotion,mouth/brows/gaze/lids;phone/body/hands/props;peakversusending;agreementacrosslastbeat,endingState,extraholdandbothcompiledRecreatepaths. Relevant projectprotectedcontracts,contextandglobalmistakememorynowrecordtheinstruction. No future requirement is inferred to authorize uploads, builds or generations.

Continued audit:Hooks54–60. Hash-verified sources decoded, selected earlier context inspected and all252nativeframesinthefinal1.2sreviewed. Finalframesandlateholdscheckedindependently. Allsevenexistingendingsmatchandwereleftunchanged:
- 54: small slightly open smile,drawnbrows,lenswardeyes,towelinplace.
- 55: openjaw,wideeyes,fingertipsattemple,glassesandpenretained.
- 56: mouth/nosecovered,eyesonthelens,widercrop;noinferenceofhiddensmile.
- 57: forehead/eyescovered,visibletoothysmilebelowhand,canoutofview.
- 58: eyesclosed,mouth/nosecovered afterforehead-to-mouthslide.
- 59: handoutofview,broadopentoothysmileonthelens.
- 60: fingerslownearlens,eyesreopenedonthelens,smilesoftened.

Coverage and actual timestamp ranges: .tmp/ending-audit-20261111/ending-review-receipt.json. Sheets:Hook-54throughHook-60/ending-1.jpgandending-2.jpg. Hook53evidence:.tmp/hook53-ending-20261111/all-1.jpgthroughall-4.jpgandfinalframe-077.jpg. This is an ending-focused new review, not a claim of newly inspecting every frame of allsevenwholevideos.

Changedfiles:lib/explore/hook-keyframe-motion-plans-b.json;scripts/hook53-ending-expression.test.mjs;.agents/skills/ugc-camera-hand-prompt/SKILL.md;EXPLORE_CONTEXT.md;docs/ai-context/nonnegotiables.md;docs/ai-context/clear.md;docs/ISSUES_LEDGER.md;thisreceipt. Global C:/Users/chund/.codex/mistakes.md includes GLOBAL-20261111-ENDING-STATE. Existingdirtyworkpreserved.

Preflight/procedures: carriedAGENTS/context/ledger/contracts;ugc-context-memory,ugc-immutable-contracts,ugc-frame-analysis,ugc-camera-hand-prompt,ugc-video-prompt,ugc-regression-gate,cross-feature-regressionandskill-creator. Hook53endwasreviewedbeforechange. Implemented/localcompilerchecksVERIFIED;productionRecreate,andactualgeneratedimage/videovisualqualityNOTVERIFIED. No build,push,deployment,paidgenerationormediauploadperformed. Remainingrequestedcontinuationstarts atHook61'sending;earliercatalogandlaterbatchesstillneedthesamefocusedendingauditbeforecallingthewholecatalogending-verified.

## Continuation: Hook 61 onward — 11 November 2026

Reviewed 72 current video endings: Hooks 61–128 and 130–133. There is no separate Hook 129; its duplicate train clip was adopted as Hook 89 version B. Hook 101 was inspected but remains excluded from selection. All 2,619 native frames in the final 1.2 seconds were inspected alongside earlier context, independently checking the final decoded image and its display hold. This is ending-focused coverage, not a new whole-video frame-by-frame completion claim.

Only four prompts required changes:

| Hook | Verified difference and correction | Authoritative record |
| --- | --- | --- |
| 61 | The earlier upward gaze closes beneath the brow hand. Preserve the tipped-back head, open mouth, upright pink phone and closed final eyes. | hook-keyframe-motion-plans-b.json |
| 72 | The low-left final face still shows lowered eyes/lids and tongue beside the holding fingers. Preserve that visible performance alongside the upward phone tip. | hook-keyframe-motion-plans-c.json |
| 77 | The upward eye roll becomes closed eyes as fingertips settle beside the nose bridge. Preserve the lowered upright phone and open mouth. | hook-keyframe-motion-plans-c.json |
| 94 | After the lower/forward look, the eyes lift upward toward screen-left again. Preserve open lids, closed downturned lips and lightly raised inner brows. | hook-middle-frame-public.json |

The other 68 endings match their existing instructions and are unchanged. Hook 121 was reviewed using the approved 2.600s media, downloaded read-only from its existing public object and SHA256-verified as 8caa12e6de5bc31c4d5393369bb6635dde87918dc2e146ac048b286afee56cf4. It ends on the reaction with no screen cut. Hook 89 uses version B. Hook 126 and Hook 130 use the approved trims.

Affected paths: release ID/hash → source-video prompt lookup → reviewed canonical plan; and literal frame-0 draft → preview/animation compiler → source-duration or default-duration final prompt. Hook 94's frame-0 route deliberately resolves the curated full-video record, rather than editing an unused rewrite or frozen legacy continuation. Compilers themselves, user-authored instructions, historical drafts, media/release bindings and starting frames were not changed.

Verification:
- scripts/hook61-onwards-ending-expression.test.mjs executes both actual compilers for all four corrections, with source-specific and default durations. The new Hook 94 assertion failed before its correction and passed afterward. Final combined suite: 16/16 PASS, including Hook 53, release, approved trims and Hook 89 regressions.
- A separate actual compiler sweep resolves all 129 selectable Hook source prompts and compiles their literal-opening animation previews without errors. Evidence: .tmp/ending-audit-61/integrity-and-gallery.json.
- Structural comparisons against the start-of-task working files show only Hook 61 in plans B, Hooks 72/77 in plans C and Hook 94 in public middle-frame records changed. All 91 sibling records in those files remain identical. Opening states, camera fields, source hashes, beat counts/timelines and non-ending beats remain identical.
- Scoped ESLint and git diff --check PASS. Data-only changes; no application build or new whole-app typecheck required. Existing dirty work preserved.

Per-video observations, source paths/hashes, decoded counts, exact raw presentation timestamps and final-frame duration metadata: .tmp/ending-audit-61/ending-review-receipt.json. Native-frame contact sheets: Hook-61 through Hook-133 folders in that directory, excluding the nonexistent 129. Full-resolution follow-ups are retained for 61,65,67,72,77,94.

Status: IMPLEMENTED and LOCALLY VERIFIED. Updated defaults are consumed by the current local Recreate code. DEPLOYED and actual generated-video OUTPUT VERIFIED remain OPEN; no website build, deployment, upload or paid generation was performed. Ending review from Hook 61 through the latest numbered Hook is complete. Earlier Hooks 01–52 have not been reclassified as verified under this new ending-specific audit by this continuation.

Continuation verification rerun after workspace permissions refresh: all16focused checks PASS again. The first rerun passed15checks but the folder-import fixture received EPERM creating its temporary directory after repository write permission was removed by the refreshed environment. Explicit filesystem access was restored and that same unchanged test passed; no application/test assertion change. Final scoped git diff --check PASS. Existing four prompt corrections remain saved and locally consumed. No build/deployment.
