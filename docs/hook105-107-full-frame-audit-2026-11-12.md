# Hooks 105-107: full-frame audit - 12 November 2026

**All three existing prompts match;no application or prompt data changed.** Reviewed163 native decoded frames on6 sequential sheets,plus9 original-resolution follow-ups:105frames43/52;106frames45/50/54/81;107frames25/26/27. Each source SHA-256 was verified before extraction andprobe/extracted frame counts agree.

## Baseline and exact ending coverage

|Hook|Reference ID|Source SHA-256|Frames|First native PTS|Last native PTS|Last display hold|
|---|---|---|---:|---:|---:|---:|
|Hook 105|explore-paired-hook-3cddc94937cdb32947f9e0c2|05738540ee02c011cf73cfe2db7cae40b88c0886af99c23a99704e630bbfc955|53|0.066016|1.799349|0.033333|
|Hook 106|explore-paired-hook-44d165d51084f977f5146f69|b9b0c519f1e061ae9cdc91965cb6797777cee0f763d1e1f94cf0614f1d438f06|82|0.066016|2.766016|0.033333|
|Hook 107|explore-paired-hook-c15a0f9f2a7c4a28d5330825|3b75bff5ce95145b5779f91b8bb9a235009e69f4829d756679ee1b6cc0ee79a2|28|0.066016|0.966016|0.033333|

Source file/native indices/PTS/display durations are in `.tmp/full-audit-105/ending-review-receipt.json`;per-source `probe.json` records container metadata. Sheets use elapsed PTS from first decoded frame. Initial offsets/final display duration are preserved.107ends while a blink begins;no unseen completion/reopening is asserted. All three are continuous portrait performer shots;no cutaway/black tail was edited. Speech is not inferred from lips. Existing overlay-cleanup wording remains unchanged.

## Preflight, scope and source/identity separation

Scope contract:read-only source/prompt audit;retain matching plans,source media,all gallery membership,starting poses,hashes,review flags andmanual/saved work. Snapshot A/B/C/public-middle data before review. No application-code edit,source edit,shared compiler/UI/API/backend change,dependency orpermanent test file added. Scratch audit helpers andchecks stay under `.tmp/full-audit-105/`.

Read analysis/camera-hand/context-memory/immutable-contract skill files,video-prompt/starting-frame/opening guidance,source-prompt-completeness,regression/feature-wiring guidance andprotected-contract content. Consulted global mistake tail andactual root EXPLORE_CONTEXT/relevant incident history. Full fresh reading of the large historical clear/context ledgers was NOT completed;do not interpret the read-only preflight discoverability PASS as proof of that requirement. No application change was made in this batch. The newer AGENTS full-preflight requirement remains applicable before further application-code changes.

`python tools/preflight.py --repo . --task ...` confirms required paths are discoverable/readable,not agent comprehension. Root `EXPLORE_CONTEXT.md` is authoritative;the shorter docs/ai-context companion is not a replacement. Dirty worktree preserved. Prevention checks applied:hold opening pose;native final frame/display hold;visible hand surface/contact;repeat eyelid pattern;no invented eye closure behind glare;actual assembled rather than dormant-plan wording;strict UTF-8 artifacts. No new defect observed.

Supplied approved image remains literal original opening.105starts laptopward with mouth open andhand low;106starts sideward with hand on chest;107starts with chin already supported. No later clarity image substituted,no influencer starting image generated orreviewed. Identity quality andprovider input/output acceptance remain separate.

Real local consumer chain:release ID/hash -> canonical candidate plan -> source reference prompt lookup andframe0 draft animation compiler/retiming. Both source/default preview duration variants exercised. All127A/B/C/public-middle snapshot records identical,including all three plans. No gallery visibility change. Unseen physical camera explanations are inferences from composition;these three maintain mostly stable framing.

## Source-to-assembled comparison

Quoted source-clock clauses come from `.tmp/full-audit-105/assembled-source-prompts.json`;rounded phases are observational intervals,not millisecond performance measurements.

### Hook 105

|Actual compiled source-clock clause|Observed movement/expression/contact|
|---|---|
|OPENING: 0–0.17s: Remain seated beside the laptop with glasses on, mouth open and gaze toward its screen; the red-manicured hand begins lifting from below the mouth.|Frames0-5: seated beside open laptop, glasses on, open jaw and laptopward gaze; red-manicured hand starts below mouth. Supplied opening establishes pose.|
|MIDDLE: 0.17–0.37s: Raise that hand across the mouth as the eyes lift toward the lens, keeping the mouth open behind the fingers.|Frames5-11: same hand rises to mouth, backs/red nails toward camera; gaze lifts toward lens.|
|MIDDLE: 0.37–0.7s: Hold the fingers across the mouth and lower nose; soften the eyes into amusement while starting a small head tilt.|Frames11-20: fingers across mouth/lower nose; eyes soften and smile appears beside cover; small head tilt begins.|
|MIDDLE: 0.7–1.4s: Gradually deepen the head tilt toward screen-left while smiling behind the same hand and keeping the gaze near the lens.|Frames21-41: head gradually tilts screen-left, same mouth contact, lensward softened eyes and covered smile.|
|ENDING: 1.4–1.63s: Lower the eyelids and gaze toward the laptop, keeping the fingers against the lower face and the smile visible around them.|Frames42-48: eyelids lower/close and gaze drops toward laptop; full43confirms closure with unchanged hand and smile.|
|ENDING: 1.63–1.83s: Ease the head slightly back toward upright while looking down toward the laptop; finish smiling behind the same hand without uncovering the mouth.|Frames49-52: head eases toward upright, gaze remains down/lids lowered; smile visible beside same hand. Full52confirms final. Laptop remains foreground,glasses on;no uncover/cut.|

CAMERA: Keep the steady seated medium-close view with the open laptop in the foreground and the pale room and stairs behind.

ENDING STATE: The performer looks down toward the laptop with lowered eyelids, smiling behind the same hand, glasses on and the tilted head easing slightly toward upright.

Verdict: COMPLETE for observable meaningful sequence/ending;camera truthful. Prompt retained. Generated adherence untested.

### Hook 106

|Actual compiled source-clock clause|Observed movement/expression/contact|
|---|---|
|OPENING: 0–0.37s: Hold the wide-eyed open-mouth stare off screen-left, ringed hand resting against the throat and upper chest.|Frames0-10: wide eyes/open jaw off screen-left; ringed screen-right hand against throat/upper chest. Opening image establishes this held pose.|
|MIDDLE: 0.37–0.62s: Turn the face and eyes toward the lens while keeping the mouth open and the hand at the chest.|Frames11-18: face/gaze turn lensward, jaw stays open; hand at chest.|
|MIDDLE: 0.62–1.34s: Hold the surprised direct stare; let the hand settle slightly lower along the upper chest without lifting it toward the mouth.|Frames19-43: direct wide-eyed stare; hand settles slightly lower on upper chest,not toward mouth.|
|MIDDLE: 1.34–1.84s: Make a slow eyelid closure with a brief partial reopening and another small closure, keeping the jaw open and hand at the chest.|Frames44-57: slow closure, partial reopening, another small closure. Full45closed,50partly reopened,54closed. Existing prose already preserves the repeated lid pattern.|
|ENDING: 1.84–2.61s: Reopen the eyes wide and hold the open-mouth expression toward the lens through the final frame.|Frames58-77: eyes reopen wide toward lens, jaw remains open, chest contact unchanged.|
|ENDING: 2.61–2.8s: Sustain the same final pose, expression, hand and prop positions with only tiny natural motion; no new gesture or scene transition.|Frames78-81: same final wide-eyed open jaw, brows gently raised, ringed hand upper chest. Full81confirms final. Camera/scene remain almost fixed;no smile/mouth cover.|

CAMERA: Keep the nearly fixed, front-facing upper-body view with warm wall lights and the pale bed and room behind.

ENDING STATE: The performer faces the lens with wide eyes and open mouth, the ringed hand remaining on the upper chest.

Verdict: COMPLETE for observable meaningful sequence/ending;camera truthful. Prompt retained. Generated adherence untested.

### Hook 107

|Actual compiled source-clock clause|Observed movement/expression/contact|
|---|---|
|OPENING: 0–0.65s: Keep the curled hand under the chin, index finger below the lips, with a small closed-mouth smile and gaze slightly screen-right.|Frames0-19: chin supported by curled hand,index just below lips; subtle closed-mouth smile and gaze slightly screen-right. Opening supplies contact;no new chin gesture.|
|MIDDLE: 0.65–0.88s: Make only small eye adjustments while retaining the supported chin, restrained smile and slightly sideward gaze.|Frames20-26: small eye adjustments, same slight sideward gaze/closed smile/support; full25/26show open eyes.|
|ENDING: 0.88–1s: Begin a soft blink near the final frame while maintaining the same hand position and small smile; no large head turn or new gesture.|Frame27: upper lids begin dropping into a soft blink; full27confirms partial lowering rather than a completed shut-eye hold. Small closed-lip smile and chin contact persist. Existing final beat correctly says begin a soft blink,no new gesture.|

CAMERA: Maintain the close, mostly steady handheld selfie with a pale wall and white door behind.

ENDING STATE: The chin remains supported by the same hand, the mouth stays closed in a subtle smile and the gaze rests just off screen-right.

Verdict: COMPLETE for observable meaningful sequence/ending;camera truthful. Prompt retained. Generated adherence untested.

## Verification and acceptance

-3 scratch dual-compiler checks PASS (`.tmp/full-audit-105/motion-check.test.mjs`):each actual source lookup plusframe0 preview at source/default duration retains reviewed final expressions/actions.3 existing manual-motion/restore/main-support/audio/error checks PASS:6scoped tests total. No application change warranted repeating broader suites.
-`.tmp/full-audit-105/verify.mjs` PASS:all129selectable gallery references resolve andsource-duration frame0 prompts compile;all127snapshot records identical. Existing exclusions remain unchanged. The scratch frame uses a synthetic frame-hash fixture;it proves prompt compilation,not provider image transport.
-IMPLEMENTED:no new application change. LOCALLY VERIFIED:source frames,matching stored prompts andboth actual local compiler paths. DEPLOYED:not performed. OUTPUT VERIFIED:not performed. Actual hosted request/provider use andframe-aligned generated influencer still/video quality remain NOT VERIFIED/OPEN.
-No build,local website server,deployment,push,upload,paid generation orsource-media mutation. Read-only preflight PASS is discoverability only;no claim that all large historical context was freshly read.
-Files added/updated outside scratch:this audit document,root EXPLORE_CONTEXT.md,docs/ai-context/EXPLORE_CONTEXT.md,docs/ai-context/clear.md anddocs/ISSUES_LEDGER.md. Review receipt UGC-REVIEW-20261112-HOOK105-107;no new defect incident. This reaches107in the current sequential catalog audit;remaining newer-hook coverage must be reconciled against prior receipts before selecting the next batch.
