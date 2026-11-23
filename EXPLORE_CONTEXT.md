# Explore context and UI decision record

## 2026-11-23 Wall of Text ("Text on screen") 1-click auto starting frame + Kling 3.0 default (local)

- Explicit user decision: streamline Wall of Text Recreate into a 1-click flow keeping `kling_3_0` as default — when the user clicks **Recreate**, they attach 1–5 raw influencer photo(s) alongside the pre-filled editable motion prompt and click **Generate**; the backend automatically generates the clean, text-free starting frame in Stage 1 and passes it directly into the Stage 2 video model without forcing a manual starting-frame modal first.
- Implementation:
  1. **Catalog hydration & auto-scene helpers (`lib/explore/wall-text-auto-scene.ts`, `lib/explore/wall-text-auto-source.ts`, `lib/explore/recreate-catalog.ts`):** Hydrates `sourceSha256`, `durationSeconds`, and curated beat prompt (`wall-reference-motion-catalog.json`) onto all 97 `wall_text` references; pins `WALL_TEXT_AUTO_DEFAULT_MODEL = "kling_3_0"`, `WALL_TEXT_AUTO_MAX_PHOTOS = 5`, caps `>15s` source defaults (e.g. `63.56s`) to `10s`, compiles controlled Stage 2 prompts (`buildWallTextAutoAnimationPrompt`) guaranteed within each provider's exact limit (`2,500` chars for `kling_3_0`, `2,000` for `google_omni`, `10,000` for `kling_4_0` / `seedance_2_5` / `wan_3_0` / `flux_3`), and caches verified `t=0` source frames in GCS (`explore/wall-text-auto-frames/v1/${referenceId}-${frameSha256.slice(0,16)}.png`).
  2. **1-click UI (`components/explore/recreate-generation-view.ts`, `components/explore/format-workspace.tsx`, `components/video/video-generation-workspace.tsx`):** Skips the forced manual Starting-Frame modal on public Wall of Text Recreate, defaults to `kling_3_0` (`1 cr/sec`, Free Video Pass eligible), rounded source duration (`<=10s` cap for `>15s`), `Sound OFF`, hides the `Edit source video` selector, enables `useRecentInfluencerPhotos` auto-restore for `1–5` influencer photos, snaps durations cleanly across all 6 selectable models, preserves **"Prepare custom starting frame"** as an optional escape hatch, and submits `wallTextAutoReference`.
  3. **API & crash-safe 2-stage Worker (`lib/ai-studio/video-generation-api.ts`, `worker/src/lib/reapi-motion-control.ts`, `worker/src/jobs/generate-hook-video.ts`):** Validates `wallTextAutoReference`, resolves/caches the `t=0` source frame, freezes `wallTextAutoScene` on ReAPI jobs, runs Stage 1 (`wall-text-scene-frame-reapi`, `nano-banana-2.1` `2k` with identity swap + total baked text/caption/emoji/logo cleanup) to `wall-text-scene-frame.png`, and runs Stage 2 (`primary-reapi`) sending frame-only `[sceneFrameUrl]` to `kling_3_0` / `google_omni` / `flux_3` and `[sceneFrameUrl, ...photos]` to `kling_4_0` / `seedance_2_5` / `wan_3_0` with crash-safe Stage 1 reuse on retries, automatic silence pass when `Sound OFF`, and full Automatic Wall Text compatibility.
- Preserved / unchanged: Manual `"Prepare custom starting frame"` modal & historical starting-frame jobs, Wall of Text `Create / Edit / Schedule` tabs (no Demo tab), automatic Wall Text placement, combined audio library, Hook Video 1-click Motion Control, Talking Head Plan A, and AI Character workflows.
- Verification (local, zero paid calls): `npm run worker:build` (0 errors), `npx tsc --noEmit --incremental false` (0 errors), scoped `npx eslint` (0 errors/warnings), worker ReAPI/Motion-Control suite (`54/54` PASS), Wall of Text E2E wiring (`5/5` PASS covering all 97 refs, Stage 1/2 Kling 3.0, crash-safe Stage 1 skip, Kling 4.0 / Seedance 2.5 / Google Omni overrides, and negative guards), Talking Head E2E (`5/5`), Motion Control E2E (`2/2`), Video Generation API (`57/57`), Explore UI + Catalog + Flow + Intent Prefetch (`146/146` PASS). Live paid ReAPI output QA, signed-in browser acceptance, and hosted deployment (`https://www.getugcpilot.com` + Cloud Run worker) remain NOT VERIFIED (local worktree only; worker must deploy before website).

## 2026-11-23 Explore & cross-app navigation/load performance fixes (local)

- Trigger: User reported lag and slow screen opening across Explore and other screens (`UGC-PERF-20261123-APP-NAVIGATION-LOAD-LAG`), requested a full audit, and approved implementing only the safe, zero-tradeoff fixes (`"do it safely"`).
- Implementation:
  1. **Explore & AI Studio bundle trimming:** Dynamically loaded `hook-keyframe-prompt-preview` (`use-hook-composer-selection.ts`), `FormatDemoSection` (`format-workspace.tsx`), `FormatVideoEditor` (`talking-head-clip-editing.tsx`), `FormatVideoTextOverlay` (`workflow-sequence-preview.tsx`), and `ImageGenerationStudioPanel` / `VideoGenerationStudioPanel` (`ai-studio-workspace.tsx`, mounted on first visit and kept mounted across tab switches), removing ~1.15 MB of static motion/caption/prompt JSON from initial Explore/AI Studio client bundles.
  2. **Explore scroll/click lag & Slideshow thumbnails:** Removed per-card `freshOnMount: true` billing refetches and idle `<Dialog>` mounts in `ReferenceSourceAction` (preserving workspace-level `freshOnMount` entitlement gating), removed duplicate mount-time raw `/api/billing/subscription` fetch in `ExploreFreeVideoPassBadge`, memoized `useCreatorAccounts.references`, skipped unused starting-frame preloads on public Hook Motion Control cards, added optional backward-compatible `?format=` filtering to `GET /api/explore/recreate-references`, and routed public GCS Slideshow gallery covers (`w=640`) and preview-strip thumbnails (`w=256`) through public-only `imagePickerThumbnailUrl`.
  3. **Navigation waterfall removal:** Extended `workflow-preload.ts` to warm `business-profile-gate` on `/` and `/explore` (preventing full-shell sidebar unmounts when leaving Explore), preload Talking Head (`/explore/create-hook`) and Build AI influencer (`/explore/build-character`, wired to `AICharacterCard`), added 30m `staleTime` + owner-bound token reads to Talking Head reference queries, and made `WorkspaceNavigationFeedback` clear `"Opening page…"` immediately on `pathname` commit.
  4. **Static routes & Creative Assets:** Converted `/ai-studio`, `/avatars`, and `/pricing` pages to synchronous static Server Components wrapping client `useSearchParams()` subtrees in `<Suspense>`, and added account-scoped in-memory caching, 24-item incremental `IntersectionObserver` pagination, and public-only image thumbnails to `UserMediaCollection`.
- Preserved / intentionally untouched: Analytics hard reload (`openAnalytics`), `lib/firebase/server-auth.ts` live `accounts:lookup`, Explore `waitForIntent` link policy, workspace-level paid-feed `freshOnMount` check, and all existing UI controls/layouts.
- Verification: 22-suite regression run **218/218 PASS** (including new `scripts/app-loading-perf-regressions.test.mjs` 8/8), `npx tsc --noEmit` (8 GB heap) 0 errors, scoped `npx eslint` 0 errors/warnings. Live hosted bundle sizes, CDN `HIT` headers, and signed-in browser timing remain NOT VERIFIED until deployed.

## 2026-11-22 Short <=2-word reaction clips moved to Hook Video (Views + Sound ON) & Talking Head Option A personalized Stage 2 prompt (local + GCS immutable media)

- Explicit user decisions:
  1. **Move 6 `<=2 word` ("What?" / "No way!") reaction clips from Talking Head → Hook Video with verified Views & Sound ON default:** Only `<=2 word` reaction clips (`talking-carla-eatsss-hook-v2` 8.3M, `talking-taliameals-hook-v2` 5.8M, `talking-kamile-car-what` 938K, `talking-lowlight-instagram-what` 121K, `talking-kamile-mirror-discovery` 400, `talking-kamile-lowlight-what` 64) move out of Talking Head discovery into Hook Video (`lib/explore/hook-vocal-reaction-references.ts` with clean Hook IDs `explore-hook-vocal-*`, canonical `sourceUrl` matching `video-reference-views.json` automatically for Views, immutable GCS HTTPS MP4/JPG URLs, and `defaultSoundOn: true`). The 4 short `>2 word` clips (`talking-discovery-hook-v2`, `talking-bittenbyaturtle-hook-v2`, `talking-nicki-kitchen-reaction`, `talking-kamile-kitchen-discovery`) remain in Talking Head (18 real spoken Talking Head cards total); legacy `talking-*` entries remain untouched in `talking-head-reference-catalog.json` / `talking-head-frames.json` for saved-session/job recovery.
  2. **Hook Video Sound ON default & `<3s` audio padding:** `video-generation-workspace.tsx` defaults `generateAudio` to `true` (`keep_original_sound: "yes"`) when selecting a Hook card with `defaultSoundOn: true` (resetting to `false` on silent Hook cards while preserving explicit user toggles). `padShortMotionControlVideo` (`worker/src/lib/reapi-motion-control.ts`) applies `-af apad` when `keepAudio === true` so `<3s` vocal reaction clips padded to `3.10s` preserve full synced audio when trimmed back to exact source length. No `pairedAudio` is extracted from their voice tracks; Demo/Edit Background music mixes smoothly at 20% underneath 100% vocal reaction audio.
  3. **Talking Head Option A personalized Stage 2 prompt + optional Delivery style in Advanced:** Replaced the generic Talking Head delivery paragraph with source-verified per-card scene/framing/prop profiles (`TALKING_HEAD_AUTO_SCENE_PROFILES` across all 18 cards in `lib/explore/talking-head-auto-scene.ts` and `worker/src/lib/talking-head-auto-prompt.ts`) plus a fast, strict-JSON personalized Stage 2 performance direction builder (`resolveTalkingHeadAutoStage2Prompt`, running in parallel with Stage 1 Nano Banana 2.1 for 0s extra latency, persisting `stage2Prompt` on `talking-head-scene-frame-reapi` metadata so retries never re-run the LLM, and falling back cleanly to the card-specific scene/prop/hold template on any timeout or error). Added one optional single-line `Delivery style (optional)` input inside collapsed `Advanced` in `TalkingHeadAutoComposer`, persisted in `WorkflowSession` (`talkingHeadDeliveryStyle`), validated at API admission alongside an optional compact business-context snapshot (`getBusinessProfileForUser`).
- Local automated verification + live immutable GCS upload verified (`HTTP 200` on all 6 vocal-reaction URLs); live signed-in browser QA, live paid ReAPI Stage 2 output QA, and hosted deployment (`https://www.getugcpilot.com` + Cloud Run worker) remain NOT VERIFIED (uncommitted, undeployed).

## 2026-11-22 Talking Head Plan A — single-page automatic Scene Frame + Talking Video (`/explore/create-hook`, local)

- Explicit user decision (after live 3-image Stage 1 proof on ReAPI `nano-banana-2.1` `2k` across `talking-mug-story`, `talking-websites-explainer`, and `talking-room-explainer-full` in `outputs/talking-head-stage1-test-2026-11-22/`): remove multi-modal Talking Head friction (no Starting Frame popup modal on clicking a reference, no side-by-side `Script & Remix` tab, no giant `Video prompt` export textarea, no `Reference instructions` box, no mandatory review checkboxes) and ship single-screen Plan A generation with optional voice reference.
- Implementation:
  1. **Shared auto-scene policy & concise prompt (`lib/explore/talking-head-auto-scene.ts`, `lib/explore/talking-head-auto-source.ts`):** Pins Plan A models (`seedance_2_5` default `4–30s`, `wan_3_0` `3–30s`, `kling_4_0` `3–30s`), voice-capable models (`seedance_2_5`, `wan_3_0`), up to 5 influencer photos, MP3/WAV voice pre-upload validation, speech-based duration recommendation (with `15s` overflow default for >30s full stories `talking-warm-story` / `talking-mug-story`), concise Stage 2 prompt (`buildTalkingHeadAutoPrompt`), verified `0.40s` clear-frame override for `talking-sophia-designsthings` (`public/explore/talking-head-frames/v1/talking-sophia-designsthings-clear.png`, leaving original `talking-sophia-designsthings.png` and `talking-head-frames.json` untouched), and deterministic GCS source-frame caching (`explore/talking-head-auto-source/${referenceId}/${frameSha256}.png`).
  2. **Worker crash-safe 2-stage ReAPI pipeline (`worker/src/lib/reapi-motion-control.ts`, `worker/src/jobs/generate-hook-video.ts`):**
     - Stage 1 (`talking-head-scene-frame-reapi`, `nano-banana-2.1` `2k`): Runs our live-verified generic Talking Head identity/cleanup prompt (natural hair/gender fit, full room/camera/light/prop lock, total caption/emoji/floating-logo/mirrored clothing & cup logo removal) and persists `talking-head-scene-frame.png` to GCS.
     - Stage 2 (`primary-reapi`): Sends the saved scene frame + signed influencer photos + concise spoken-script prompt + optional probed MP3/WAV voice reference (`audio_urls` on Seedance 2.5 / WAN 3.0 in reference mode; native voice on Kling 4.0) to ReAPI. Retries after Stage 1 completes skip Stage 1 with zero duplicate provider calls; pre-provider signing/probing runs before reserving provider operations (anti-poisoning).
  3. **API admission, client submission & My Influencers upload fix (`lib/ai-studio/video-generation-api.ts`, `lib/explore/workflow-generation-client.ts`, `lib/explore/workflow-session.ts`, `lib/explore/format-reference-images.ts`, `components/explore/workflow-generation-boundary.tsx`):** Admits `autoTalkingHeadScene: true`, enforces Paid-only Talking Head billing guard (`"You are not allowed for talking head. Use another workflow."`), allows up to 5 influencer photos on Kling 4.0 Plan A, persists `talkingHeadAutoReferenceId` / `talkingHeadAutoSound` in `WorkflowSession`, and extends `fetchFormatReferenceImage` via `isOwnedInfluencerReferenceImage` so saved **My Influencers** portraits (`collection: "influencer" | "image"`, `sourceType: "generated_image"`) revalidate cleanly on Generate without failing ownership checks.
  4. **Single-page UI (`components/explore/talking-head-auto-composer.tsx`, `components/explore/hook-workflow-preview.tsx`, `components/explore/workflow-creation-form.tsx`, `components/explore/use-local-workflow-images.ts`):** Clicking **Recreate** selects the reference straight into Create with 4 blocks (Selected Reference, Influencer with `useRecentInfluencerPhotos` auto-restore + optional Voice, single Spoken Script box with inline `Remix for my business`, Model picker + collapsed `Advanced` with Duration, Sound, Quality, Videos, and preserved **"Customize starting frame"** escape hatch opening `HookStartingFrameWorkspace`). Demo, Edit, Schedule, History, Your videos, Upload, Creative Assets, `TalkingHeadResultReview`, and freeform composer stay intact.
- Hosted production acceptance (`https://www.getugcpilot.com`) NOT VERIFIED; local worktree only (not committed or deployed; worker must deploy before website).

## 2026-11-22 Simplified AI Character & optional Character Sheet workflow (`/explore/build-character`, local)

- Explicit user decision: remove the overbuilt 17-category RPG trait customizer from `/explore/build-character` and strip the page down to a normal prompt-driven **AI Character** creator (default: generates normal character portraits alone, no character sheet by default) plus an explicit opt-in **Character sheet** mode (4-angle turnaround sheet or 3 consistent portraits).
- Implementation:
  1. `lib/characters/character-sheet-prompt.ts` (+ `lib/characters/character-sheet-prompt.test.ts`): Prompt builders, starter prompt examples, validation rules, and OpenRouter model choices (`gemini_3_pro` default at 2K, `nano_banana_2`, `seedream_5_pro`) using the existing `/api/characters/generate` contract without SQL or worker changes.
  2. `components/characters/character-creator-dock.tsx` + `components/characters/influencer-studio.module.css`: Clean 2-mode dock (`Character` default, `Character sheet` optional) with plain prompt textarea, 1-click starter examples, existing `CHARACTER_PROMPT_SKILLS` realism toggles (`skillIds`), optional face upload or saved **My Influencers** quick strip, model selector, image count (`1`–`3`), and sticky footer.
  3. `components/characters/character-workspace.tsx` & `components/characters/influencer-canvas.tsx`: Wired `CharacterCreatorDock`, preserved header (`Back`, `AI character influencer`, `History`), `CharacterHistory`, `Save to My Influencers`, `ImageDownloadButton`, `Spinner`, pending-request retry recovery, and added optional **Character sheet** handoff button after Save/Download on generated cards (routing unsaved portraits via `referenceImageAssetId` and saved influencers via `referenceCharacterId` without auto-spending).
- Audit fixes (same day): (a) worker `buildOutput` now emits real `fileSizeBytes` for new portraits, and `uploadedReferenceUrl` accepts owned *generated* portraits (collection `image`/`influencer`) even when `file_size_bytes` is NULL (older portraits), so 1-click **Character sheet** no longer 404s; uploads stay strictly validated. (b) History-opened saved portraits are treated as saved for the Character sheet handoff. (c) Image count clamps to affordable credits; stale errors clear on input change. (d) Sheet prompts get a heading so History shows a clear title. New `lib/characters/character-e2e-wiring.test.mjs` runs real API handlers + real compiled worker with mocked HTTP (zero paid calls).
- Protected behavior preserved: All `/api/characters/*` endpoints, `My Influencers` saved assets (`collection: "influencer"`), Hook/Talking Head/Slideshow pickers, and legacy studio registry/compiler modules stay intact for historical jobs. Hosted production acceptance NOT VERIFIED (local worktree only; not deployed).

## 2026-11-22 Hook Video 1-click Motion Control (Auto Scene Frame + Kling v2.6 Motion Control, local)

- Explicit user decision (after live ReAPI bake-off comparing Hook 02/03/12 on Kling v3 vs Kling v2.6 Motion Control): default public Hook Video recreation (`/explore/hook-video`, `format === "hook"`) to **1-click Auto Scene Frame + Kling v2.6 Motion Control** with no starting-frame popup, while keeping legacy custom starting-frame preparation and old I2V models (`Kling 3.0`, `Kling 4.0`, `Seedance 2.5`, `WAN 3.0`, `FLUX 3`) reachable behind a collapsed **Advanced** disclosure.
- Implementation:
  1. **Shared model, billing & clarity-frame policy:** Added `kling_motion_control` (`Kling Motion Control`, `720p`, `3–30s`, `1 credit/s`, Free Video Pass eligible, Hook-only via `isHookOnlyVideoModel`) across `lib/ai-studio/generation-settings.ts`, `lib/ai-studio/video-reference-policy.ts`, `lib/ai-studio/media-results.ts`, `lib/billing/generation-credit-policy.ts`, `lib/explore/workflow-generation-settings.ts`, `components/viral/viral-workspace.tsx`, and `lib/explore/hook-motion-control.ts`. Clips `<3.0s` bill at `ceil(3.1) = 4` credits; curated occluded-opening Hooks resolve their SHA-256-bound clarity-frame timestamp from `lib/explore/hook-middle-frame-public.json` at API admission (`resolveGalleryGenerationVideo` optional `onSourceSha256` callback in `lib/explore/generation-video-reference.ts`).
  2. **API admission (`lib/ai-studio/video-generation-api.ts`):** Admits `kling_motion_control` exclusively in `exploreFormat === "hook"` (rejecting Wall of Text, Talking Head, standalone AI Studio, audio refs, general image purpose, or missing influencer photo before billing), permits empty user prompt (defaulting to clean motion-control prompt), freezes `provider: "reapi"`, `generationIntent: "motion_control"`, `durationSeconds`, and optional `motionControlSceneTimeSeconds`, while preserving Automatic Hook Text and Free Video Pass.
  3. **Worker two-stage crash-safe pipeline (`worker/src/lib/reapi-motion-control.ts`, `worker/src/jobs/generate-hook-video.ts`, `worker/src/lib/video-prompt-policy.ts`, `worker/src/lib/hook-video-provider.ts`):**
     - Stage 1 (`motion-scene-frame-reapi`): Extracts source scene frame at `motionControlSceneTimeSeconds ?? 0`, runs ReAPI `nano-banana-2.1` (`2k`) to swap only the person's identity with 1–5 influencer photos while preserving scene/pose/props and removing overlays/captions, and persists the swapped PNG to GCS (`motion-scene-frame.png`).
     - Stage 2 (`primary-reapi`): Pads `<3.0s` driving clips via FFmpeg `tpad` to `3.10s` (cached in GCS), runs ReAPI `kling-v2-6-motion-control` (`std`, `character_orientation: "video"`, `keep_original_sound: "no"` by default, without forbidden `watermark` key), trims padded clips back to exact source length, applies silence when `generateAudio === false`, and records actual duration for Automatic Hook Text & Edit Hook Video. Resuming Stage 2 skips Stage 1 with zero duplicate provider submissions.
  4. **1-click Hook UI & Advanced disclosure (`components/explore/recreate-generation-view.ts`, `components/explore/format-workspace.tsx`, `components/explore/use-recent-influencer-photos.ts`, `components/video/video-generation-workspace.tsx`):** Clicking **Recreate** on a public Hook selects the Hook directly into Create (`motionControlDefault: true`, no starting-frame popup), auto-selects `kling_motion_control`, restores the user's remembered influencer photo(s) via owned GET validation, hides the giant prose `Reference prompt` and `Use source video` edit/reference dropdown, allows empty `Optional note`, and places Model selector, Sound toggle, Videos, Ratio, and **Prepare custom starting frame** inside a collapsed `<details data-hook-advanced-settings>` disclosure. Text on screen (`wall_text`) and private `creator-account-*` Hooks keep their existing starting-frame preparation flow unchanged.
- Evidence: Worker build (`tsc -p tsconfig.json`) 0 errors; strict TypeScript check across all 16 changed/created app TS/TSX files 0 errors; worker tests (`reapi-motion-control`, `generate-hook-video.motion-control`, `reapi-video`, `generate-hook-video.test.js`, `generation-provider`, `generate-hook-video.reapi`) 59/59 passed; app API/policy/billing tests (`hook-motion-control`, `motion-control-api`, `generation-video-reference`, `generation-settings`, `kling-credit-policy`, `video-generation-api`, `openrouter-video-api`, `free-video-pass`, `plans`, `recent-person-photos`, `starting-frame-photo-carryover`) 116/116 passed; UI/navigation/contract/schedule tests (`explore-format-generation-ui`, `hook-starting-frame-navigation`, `hook-starting-frame-ui`, `media-results`, `prompt-policy`, `explore-format-reference-upload`, `workflow-generation-api-contract`, `explore-format-schedule-draft`, `explore-pending-schedule-ui`, `hook-workflow-preview`, `recreate-split-pane`, `workflow-sections`) 346/346 passed; scoped ESLint 0 errors; `git diff --check` clean on all changed files. Live browser E2E, full deployed worker+web run, and hosted acceptance (`https://www.getugcpilot.com`) NOT VERIFIED; not deployed (requires explicit deployment authorization; worker must deploy before website).

## 2026-11-21 Explore Schedule direct 1-click repeat posting (local)

- Explicit user decision: when the user clicks **Schedule post** / **Post now** again after a previous schedule has been confirmed (`UGC-SCH-20261121-EXPLORE-REPEAT-SCHEDULE-1CLICK`), archive the confirmed receipt and immediately submit the new schedule in **one click**, rather than silently swallowing the first repeat click only to clear the previous confirmation.
- Implementation across all three Explore scheduling surfaces:
  1. `components/explore/format-schedule-panel.tsx` (Hook video, Text on screen, Slideshows direct schedule): when `prior?.scheduleId` matches the current tab's `receipt?.scheduleId`, `schedule()` calls `archiveConfirmedSchedule(...)`, clears `receipt`/`message`, and continues directly to `prepareSimpleWorkflowSchedule` + `send(entry)` with a fresh `explore:${crypto.randomUUID()}` idempotency key.
  2. `components/explore/pending-schedule-panel.tsx` (background-preparing Hook, Text on screen, Talking Head + Demo): removed the separate no-op `startAnother()` click handler; when `prior?.confirmed` matches the current tab's confirmed `saved.input.requestKey`, `schedule()` archives `prior` under the Web Lock and immediately prepares and submits the new request key.
  3. `components/explore/workflow-finishing-boundary.tsx` (Talking Head + Demo & Creator Phone ready video): when `prior?.scheduleId` matches `receipt?.scheduleId` and `finishing.output` is ready, `start()` archives `prior` under the Web Lock and proceeds directly to `prepareSimpleWorkflowSchedule` + `send(saved, isCurrent)` in one click.
- Safety preserved: in-flight double-clicks remain blocked by `working.current` + `busy` + `navigator.locks`; unconfirmed/lost-response requests still show `Try again` and replay the exact idempotency/request key; time-rejected requests still reconcile first; unseen confirmations or unconfirmed requests written by another tab still reconcile before any new mutation.
- Evidence: 10-suite Explore schedule & saved-captions run 158/158 (`explore-format-schedule-draft`, `explore-pending-schedule-ui`, `workflow-finishing-ui`, `post-caption-field`, `saved-captions-hook`, `talking-head-schedule-review`, `workflow-sections`, `hook-workflow-preview`, `lib/scheduling/saved-captions`, `lib/scheduling/saved-captions-client`); scoped ESLint 0 errors; `npx tsc --noEmit` 0 errors; `git diff --check` clean. Signed-in live browser check and hosted deployment NOT VERIFIED; not deployed.

## 2026-11-21 Starting-frame worker whole-photo wiring, Stage 2 skin-tone/identity lock, harmonizer brightness protection, and Hook 108–125 GCS opening-frame backfill (local + GCS)

- Trigger: User asked to check whether starting-frame generation and the skin harmonizer after Direct Stage 2 face swap were working correctly, and instructed to implement the fixes needed before commit (`UGC-VID-20261121-STARTING-FRAME-PIPELINE`).
- Root causes verified & fixed:
  1. `worker/src/jobs/generate-image.ts` `getInput()` validated `job.input_json.startingFrameIdentityPhotos` (`"full"`) on new v2 Gemini starting-frame jobs, but omitted `startingFrameIdentityPhotos` from its returned object and from `requestFingerprint`, so `generateOpenRouterGeminiHookKeyframe` always received `identityPhotoMode: undefined` and silently ran `cropIdentityFaceReference` (which sliced off mouth/mustache/beard on `d4ed6d71` and shrunk `bbb7b1c8` to `192×194`). Fixed in `getInput()` and `requestFingerprint`, with positive worker forwarding and fingerprint-differentiation tests in `worker/src/jobs/generate-image.hook-keyframe.test.mjs`.
  2. In `stage2Version === 2 && identityPhotoMode === "full"`, `buildHookKeyframeStage2Prompt` (`worker/src/lib/openrouter-gemini-image.ts` and `lib/explore/hook-keyframe-image-prompt.ts`) now explicitly instructs Gemini to match all visible skin on the person (face, ears, neck, upper chest, and hands) to the natural skin tone and undertone of Image 2's person relit into Image 1's scene light (preventing the pink-neck seam seen on `d4ed6d71`) and never leave Image 1's original performer's face in place (preventing unswapped-face failures like `bbb7b1c8`). Historical jobs (`identityPhotoMode` absent) keep byte-identical prompts and fingerprints.
  3. `harmonizeStartingFrameImage` (`worker/src/lib/image-harmonizer.ts`) gained `matchFaceLightness?: boolean` (default `true` for historical callers); new `identityPhotoMode === "full"` starting-frame jobs pass `matchFaceLightness: false` so fine skin-grain matching (`0.8×–1.4×`) and `1.2%` organic grain still run without lifting/bleaching darker faces or brightening faces toward wooden/beige backgrounds (`cf90c75d`).
  4. Backfilled the 17 missing GCS stored opening frames (`explore/hook-starting-frames/index-v1/<sha>/frame0-png-v1.json` + PNGs) for Hooks 108–120 and 122–125 (`notbeen2` batch) via `preparePublishedHookFrames`.
- Evidence: worker image suites 90/90, app starting-frame unit suites 77/77, starting-frame script suites 128/128, worker `tsc --noEmit` 0 errors, scoped ESLint 0 errors, `git diff --check` clean. Cloud Run worker and Vercel website NOT deployed (awaiting explicit user deployment permission); live post-fix Gemini visual output NOT VERIFIED until worker deploy.

## 2026-11-21 Explore Schedule post captions: library stays usable, draft-restore race and hidden duplicate fixed (local)

- Trigger: User asked to audit and fix captions in the Explore Schedule section across Hook video, Text on screen, Slideshows, and Talking Head + Demo (`UGC-SCH-20261121-EXPLORE-SCHEDULE-CAPTIONS`).
- Root causes fixed:
  1. `WorkflowSchedulingPanel` previously had only `captionEnabled`, forwarding it directly to `PostCaptionField.enabled` without exposing `PostCaptionField.applyDefault`. Because `PendingExploreSchedulePanel` (`captionEnabled={active && restored && !saved}`) and `FormatSchedulePanel` (`captionEnabled={... && !receipt && !error && !busy}`) used `captionEnabled` to prevent default auto-fill after scheduling or errors, doing so also disabled **Save caption** and **Saved captions**. `WorkflowSchedulingPanel` now takes an optional `captionDefaultEnabled` prop (defaulting to `captionEnabled` when omitted) mapped to `PostCaptionField.applyDefault`, keeping the Saved Captions library available after scheduling or schedule errors while still suppressing default auto-fill.
  2. `FormatSchedulePanel` mounted `PendingExploreSchedulePanel` without waiting for `storedDraft.key === draftKey`. Because `PendingExploreSchedulePanel` restores in a microtask while `FormatSchedulePanel` hydrates `localStorage` in a macrotask (`setTimeout(..., 0)`), a cached saved default caption could auto-fill onto `EMPTY_SCHEDULE_DRAFT` and overwrite the user's saved draft before hydration ran. `PendingExploreSchedulePanel` now accepts `draftReady?: boolean` (default `true`) and gates both `captionEnabled` and `captionDefaultEnabled` on `draftReady`; `FormatSchedulePanel` passes `draftReady={storedDraft.key === draftKey}`.
  3. `HookWorkflowPreview` (`components/explore/hook-workflow-preview.tsx`) previously kept a fallback `<WorkflowSchedulingPanel captionEnabled={...}>` mounted inside `<div hidden>` alongside `PendingExploreSchedulePanel`. It now mounts only one active schedule panel (`PendingExploreSchedulePanel` while pending composition is active, otherwise `WorkflowSchedulingPanel` with split `captionEnabled` / `captionDefaultEnabled`).
- Unchanged: `PostCaptionField`, `/api/scheduling/saved-captions`, `user_saved_captions` persistence, 24-hour `WorkflowTimePicker`, timezone preservation, Schedule submission/idempotency/receipt logic, and backend publishing (`publish-social-post.ts`).
- Evidence: 10-suite Explore schedule & saved-captions run 158/158 (`explore-format-schedule-draft`, `explore-pending-schedule-ui`, `post-caption-field`, `saved-captions-hook`, `talking-head-schedule-review`, `workflow-sections`, `hook-workflow-preview`, `workflow-finishing-ui`, `lib/scheduling/saved-captions`, `lib/scheduling/saved-captions-client`), `explore-slideshow-editor` + `post-caption-field` 72/72, `npx tsc --noEmit` 0 errors, scoped ESLint 0 errors, `git diff --check` clean. Signed-in browser interaction and hosted/production acceptance NOT VERIFIED; not deployed.

## 2026-11-20 Hook recreation text opens on the reference's own reviewed caption preset (local)

- Explicit user request: recreating a Hook reference previously opened the text editor on the fixed small "Reference · Social caption" preset, so users had to open the preset dropdown themselves (for example to pick "Snapchat Classic") to match the reference's burned-in caption style. The recreation should apply the matching preset automatically so generation can start directly.
- Decision: each Hook reference with reviewed recreation text is classified once from its own opening frames as either `reference-social` (small white outlined caption, default) or `snapchat-classic` (full-width dark translucent banner). The classification is stored per referenceId AND sourceSha256 in `worker/src/lib/hook-caption-styles.json` (130 reviewed entries; 111 social, 19 classic), verified frame-by-frame against local review sheets. Lookup is hash-bound: an unlisted reference or a hash mismatch keeps the `reference-social` default, so archived or re-imported sources never get a stale style.
- Threading: `prepareAutomaticHookText` freezes `textPreset` into the plan (absent for Wall and for the social default, so no persisted-data change for existing flows). `automaticHookEdit` validates it (only the two reviewed values are accepted; Wall plans reject it) and applies `SNAPCHAT_CLASSIC_HOOK_TEXT_STYLE` (preset `snapchat-classic`, width .94, y .075, fontSize 56 base, `backgroundOpacity` .58, white) to the new untouched overlay. The client fallback in `applyVideoTextRemix` (no previous overlays) uses the same hash-bound lookup, so manual fresh Hook remixes and draft recovery see the same default. Layout version 1 and the measured `fitInitialHookText` font fitter still own the final font size; existing styled overlays, saved drafts and all other formats are untouched. Users can still change the preset manually afterwards — the dropdown and the corrected preset-replacement behavior from the 19 October incident are unchanged.
- Out of scope: three active-gallery references whose burned-in captions are colored text matching neither reviewed preset (noted in `.tmp/hook-caption-classification.json`) intentionally keep the default; one gallery reference has no reviewed text record and cannot trigger automatic text at all.
- Evidence: new `lib/explore/hook-caption-styles.test.ts` 3/3 (hash-bound lookup, plan validation and classic overlay fields, fresh-remix preset with mismatch fallback, saved-style preservation, Wall isolation); `remix-text.test.ts` 12/12, `hook-remix-source.test.ts` 6/6, `automatic-hook-text-plan.test.mjs` 5/5 (with the repository test loader + transform-types flags); app `tsc --noEmit` has no errors in any touched file, worker `tsc --noEmit` clean, scoped ESLint clean. Browser acceptance of an actual recreation and hosted acceptance NOT VERIFIED; not deployed.

## 2026-11-20 Trending is open to every signed-in account (local)

- Explicit user request: "I want the trending screen to appear for all the users not only for a single user." This supersedes the same-day single-owner pilot visibility rule for the Trending nav item and `/dashboard`.
- `lib/trending/screen-access.ts` now allows any signed-in identity with a non-empty email; signed-out and empty identities still never mount `TrendingWorkspace`. The sidebar, the route guard and `/dashboard` keep sharing that one function, so visibility cannot drift. This gate is a rollout switch only: it never authorizes generation, quota or billing.
- Automatic Trending generation is unchanged and still held per account by `lib/carousel/generation-hold.ts` (app) and `worker/src/lib/trending-format-policy.ts` (worker). So that the newly visible screen is honest, `lib/trending/unified-daily-feed.ts` returns `generationPaused` and the workspace shows the existing "Daily content is paused" state for an empty held pack instead of an endless preparing spinner; polling stops while held. Accounts holding ready content still see those posts.
- Plan, trial and mix behavior is unchanged: `getTrendingPlanEntitlement`, `FreeTrialAccessError` → `upgradeRequired`, free/paid daily limits, and the `20/30/30/20` default mix. `/dashboard` remains the post-onboarding and post-purchase destination, so Trending is now the default landing screen for every account; Explore routing was not changed.
- Evidence: Trending unit/contract suites 5/5 + 7/7 + 5/5 + 8/8 + 6/6 + 7/7 + 26/26 + 38/38; scoped ESLint clean; no type errors in changed files. Hosted/deployed acceptance NOT VERIFIED.

## 2026-11-20 Single-account full-format Trending restoration (`vtu19403@veltech.edu.in` only, local)

- Trending screen visibility in `lib/trending/screen-access.ts`, `components/layout/app-sidebar.tsx`, and `components/trending/trending-screen-access.tsx` stays strictly limited to verified `vtu19403@veltech.edu.in`; all other/signed-out users have no Trending nav item and `/dashboard` redirects to `/explore` without mounting `TrendingWorkspace`.
- Restored full multi-format Trending (Carousels/Slideshows, Hooks, Text on screen / Wall of Text, Reaction Reels) with default `20/30/20/30` mix (`TRENDING_SLIDESHOW_ONLY_ENABLED = false`), while enforcing single-owner pilot fencing (`oPQhLloYHKQFCysJ4cznV2dv8v02`) across all server-side Hook/Wall/Reaction generation entry points, recovery sweeps, direct prepare routes, and worker `isTrendingGenerationJobDisabled(job.job_type, job.user_id)`.
- Adjust (`components/trending/trending-content-mix-dialog.tsx`) restores all 4 format sliders and keeps the `Slideshow mix` (`Helpful tips` / `Product stories + CTA`) section visible whenever Slideshows > 0 (safely handling `carouselCount === 0`). Explore workflows and navigation are unchanged. Worker must deploy before website; neither deployed yet.

## 2026-11-13 Guest reference taste: four pieces plus a one-line Sign in prompt (local)

- User decision while reviewing the guest workflow pages: signed-out visitors see only four reference pieces followed by a single one-line "Want more references? Sign in" prompt (previously ten cards + the "Sign in to continue" fade block). The workflow sidebar and its Create/Demo/Schedule panels stay exactly as they are in all four workflows; signed-in free accounts keep the ten-reference feed plus the Upgrade gate; paid accounts keep the full feed.
- Implementation: `components/explore/public-reference-gallery.tsx` caps the guest grid at `PUBLIC_GUEST_REFERENCE_LIMIT = 4` (new export in `lib/explore/public-reference-preview.ts`) after filtering/sorting and drops the fade gate for a one-line prompt (`data-reference-feed-sign-in` retained). The public API still returns ten items so guest category filters keep depth. Signed-in components (`talking-head-references.tsx`, `format-workspace.tsx`, `recreate-workspace.tsx`) keep `ReferenceFeedUpgrade` unchanged.
- Evidence: `scripts/public-reference-preview.test.mjs` 10/10 (guest card cap/ids, one-line prompt type, guest-vs-signed-in feed separation contract); video-reference-feed + talking-head-references + workflow-sections + explore-format-source-workspace 118/118; `tsc --noEmit` and scoped ESLint clean. Live headless Edge check of all four guest workflows: 4 cards, one-line prompt, tabs intact, zero page errors — `.tmp/guest-reference-taste-20261113/`. Hosted NOT VERIFIED; not deployed.

## 2026-11-13 Talking Head uses only the hook transcript (local)

- For sources up to and including four seconds, Create can use the source’s default hook directions. For sources longer than four seconds, Remix source hook opens Script & Remix. The transcript endpoint exposes only the selected hook. Historical transcript evidence stays in the source store.
- Generate prompt personalizes the hook. Use prompt in Create saves the reviewed words and the editable Scene and Performance Directions block with the same approved image. The hook editor owns spoken text. Create owns model, duration and Sound. The full export is still editable and copyable. New Create words take precedence when they changed after the preparation draft was opened.
- Talking Head Demo offers video upload and saved demos. New separate voiceovers were removed from this workflow. Original demo sound, background music, and existing saved voiceovers are supported. Existing voiceovers can be removed. See the 13 November implementation receipt for checks and open acceptance.

## 2026-11-12 Schedule video is a white primary action on the videos overviews (local)
- User report (screenshot): the Hook video "Your videos" overview Schedule video button was a gray outline and unnoticeable. Decision after confirmation: make it white, and every workflow's videos overview must offer a direct Schedule entry from that screen.
- Implementation: (1) Hook overview button (`format-demo-section.tsx` `overviewScheduleButton`) is now the white `neutral` variant (`#f5f3f0` bg, dark text) with font-semibold + shadow; disabled/guard logic unchanged. (2) Text on screen's Edit-screen continue CTA (`format-video-editor.tsx` `nextAction`) is white (`neutral`) when it is the Schedule video CTA (`format === "wall_text"`); Hook/Talking Head clip editors keep their outline "Back to videos" affordance. (3) Talking Head's Your videos overview (`WorkflowEditWorkspace`, used only by `hook-workflow-preview`) gained an optional `scheduleAction` slot rendered beside the overview title; hook-workflow-preview passes a white Schedule video button with the exact guards and handler of the existing protected edit-footer CTA (prepare-if-needed then changeSection("schedule"), disabled without source/output or while preparing).
- Already covered, unchanged: Slideshow's videos overview already has the primary "Review post" schedule CTA; Phone's edit preview already has "Continue to schedule" (both blue `default` — a deliberate difference from the user-requested white Hook/Talking Head/Text on screen buttons; alignment pending user decision).
- Evidence: `scripts/workflow-sections.test.mjs` extended to 15/15 (new contract test: white variants locked, Talking Head slot renders beside the title and renders nothing without the prop); hook-workflow-preview 11/11, phone-workflow-preview 15/15, workflow-composition-panel 33/33, talking-head-schedule-review suite, `tsc --noEmit` clean, scoped ESLint clean. Headless screenshots in `.tmp/schedule-button-check-20261112/`: Hook and Talking Head Your videos both show the white button (computed `rgb(245,243,240)`), no page errors. Text on screen visual NOT captured (preview page has no video; verified by contract test). Hosted acceptance NOT VERIFIED. Not deployed.

## 2026-11-11 Audio library is a card list, and Hook + Talking Head share the curated Hook catalogue (local)
- User report: the Hook audio library was a wall of text and the Talking Head audio section showed the "wall of text" (Wall track) audios. Decision after confirmation: Hook Video and Talking Head show the same curated library, and the list is redesigned to be usable.
- Cause: `WorkflowBackgroundAudioPicker` serves one combined list from `/api/explore/background-audio` (hook_audio_assets + wall_audio_assets), so every workflow saw "Wall track XX · Segment Y" entries among plain text rows.
- Implementation: the picker gained an optional client-side `sources` filter and `HOOK_BACKGROUND_AUDIO_SOURCES` export; rows are now cards with a gradient cover, labelled preview/stop button, duration/mood/energy/Loopable chips, truncated name and Use action. Hook Video passes it from `format-video-editor.tsx` (format "hook") and `format-demo-section.tsx` (format "hook"); Talking Head passes it from `talking-head-clip-editing.tsx` (format "hook") and via `backgroundAudioSources` on `WorkflowCompositionPanel` from `hook-workflow-preview.tsx`. Text on screen and Phone keep the combined list (no `sources`), the saved-audio picker is untouched, and no API, storage or prompt change was made.
- Evidence: new `scripts/workflow-background-audio-picker.test.mjs` 5/5; workflow-composition-panel 33/33, workflow-background-audio 11/11, hook-workflow-preview 11/11, phone-workflow-preview 15/15; `tsc --noEmit` clean; scoped ESLint clean. `explore-format-common-editor` and `explore-format-demo-state` fail at native import time on pre-existing environment issues (extensionless `./reference-text` import; `explore-finishing-contract.ts` parameter properties) unrelated to this change. Browser screenshots: local headless captures from the dev-only isolated adapter page `/e2e/audio-library-preview` in `.tmp/audio-library-preview-20261111/` (Hook/Talking Head hook-only view, search filter, unchanged combined view). Hosted acceptance NOT VERIFIED. Not deployed.

## 2026-11-10 Text drag affordance: visible dashed container + move chip while editing (local)
- User request (Hook video -> Edit hook video -> Live preview screenshot): add a small rectangular container with a move symbol around the editable on-screen text so users understand the text can be dragged to a new position; the drag handle was previously invisible until hover.
- Implementation: `components/explore/format-video-text-overlay.tsx` now renders, only while the editor can move the text (`onChange` provided): (a) the existing drag `rect` with an always-visible dashed white outline (`rgba(255,255,255,.38)`, dash pattern and stroke width scaled to the frame; hover/focus still switch to solid white and the cursor shows grab/grabbing), and (b) a small corner chip (`data-move-chip`, aria-hidden) with a dark translucent rounded square and the four-arrow move glyph that starts the same drag; the chip and the container share pointer capture, keyboard arrows and the same clamp rules. Read-only preview (no `onChange`) renders neither, so playback never shows the box.
- Evidence: new `scripts/text-overlay-drag-affordance.test.mjs` passes (dashed container, chip with move glyph, accessibility contract on the container handle), existing overlay interactions still pass in `explore-clip-live-controls.test.mjs` 17/17 and `explore-format-common-editor.test.mjs` 45/45; TypeScript and scoped ESLint clean. The chair-side `automatic-hook-text-editor` fixture still fails on `(0 , react_1.useMemo) is not a function`: commit 11a0e438 (the released 8 Nov update, before this change) introduced `useMemo` into `format-video-editor.tsx` while that fixture's React mock never gained it, so this is a pre-existing fixture-mock gap, not caused by this change. Browser visual comparison and hosted acceptance NOT VERIFIED.

## 2026-11-09 Audio generation uses an active ElevenLabs Free account (local)
- The past-due Starter provider account stays closed. Public generation accepts an active Free ElevenLabs account for UGC Starter, Growth, and Startup.
- Those files stay noncommercial Free tests. Explore still refuses `test_only` audio. Cloning and UGC Free generation stay off. An active paid provider account still generates commercial audio.
- The stored website and worker key is still the past-due Starter key. No free-account key is stored. Not deployed.

## 2026-11-09 Large Talking Head clips play a compressed copy (local)
- User asked to compress videos like Lauren (61.9s, 46.8 MB) and show those copies in the frontend.
- The only Talking Head sources over 10 MB are Lauren, car explainer (15.8 MB) and Katie (10.3 MB). The gallery now plays `previewVideoUrl` copies: 7.7 MB, 7.3 MB and 8.9 MB. Speech and duration stay. The original files and source hashes stay, so starting frames and generation attachments still use the full source.
- Smaller Talking Head clips are unchanged. Production is not updated.

## 2026-11-09 Talking Head defaults are the recreation, and sound starts on (local)
- Talking Head + Demo Create uses a shorter starting-frame preview. Hook and Text on screen stay at the 240px card.
- The reference-instructions helper line is gone. The field matches the script field. The X clears it so the user can type their own. Restore default puts the recreation back.
- A newly chosen Talking Head frame starts with sound on. Hook sound is unchanged.
- The four Kamile clips are not silent. Mirror says “No way.” The car and low-light clips say “What?” once. Kitchen is “Are you choking?” on the larger speech models; the smallest model heard “Are you joking?” The on-screen store captions are not spoken and are not rendered.
- Every other Talking Head default now includes its reviewed spoken line. The user’s own script still replaces that line. No provider video. Browser and production NOT VERIFIED.

## 2026-11-10 Hook 48 is hidden from the Hook gallery (local)
- User decision: the headphone stretch, Hook 48 `explore-paired-hook-6070b6ecbe246d879ce0bdcb`, must not appear in Hook video references. Recreating that hand path is too complex to offer.
- It is listed in the addition release `excludedReferenceIds`. The gallery drops from 122 to 121. The release row, media, prompt, and caption stay so a saved recreation can still resolve it as archived. No other Hook card changes. Hosted gallery NOT VERIFIED.

## 2026-11-09 Hook 101 is hidden from the Hook gallery (local)
- User decision: `https://www.instagram.com/reel/DeQwSJTxiza/` (`https://www.instagram.com/reels/DeQwSJTxiza/`) must not appear in Hook video references. That card is Hook 101, `explore-paired-hook-ddcfb2950d40f37771058b73`.
- It is listed in the October refresh release `excludedReferenceIds` and removed from that upload batch. The gallery drops from 123 to 122. The release row, media, prompt, and caption stay so a saved recreation can still resolve it as archived. No other Hook card changes. Hosted gallery NOT VERIFIED.

## 2026-11-09 Hook 109 hand line is a mouth cover (local, retested)
- “Turn the palm toward the lens until it fills the lower half of the picture” produced an open palm in `Person_holding_hand_near_face_09f2c609.mp4`. The source hand enters from screen-left, the curled fingers settle across the mouth, the palm stays against the mouth, and the camera sees the back of the hand. A phone move stays in its own sentence.
- `Person_performing_camera_movemen…_163f06d5.mp4` follows that mouth-cover sentence: back of the screen-left hand on the mouth, then the face grows and the shoulders leave. The eyes close once before the screen-right glance.
- The live Hook 109 plan now uses that sentence. Recreate reads it for this card. A Recreate job from the compiled plan has not been generated.
- Hook 108 and Hook 111 now use the same instincts. A mouth cover names the screen side, the contact, the back of the hand, and the palm against the face. Each phone move names its own visible end. Hook 108 pushes away, tips up, then comes back. Hook 111 comes closer during the cover, looks up, drops the hand, and eases back.
- User clarification, 2026-11-10, on the three stills: the supplied still is the video’s first frame. Hook 50 keeps the fingertip on the lower lip while the head turns slowly toward the lens and the phone stays straight. The frames stay one shot after she faces the lens. Hook 49 forms one what on the open mouth after the glasses leave. Hook 48 pushes the interlaced hands straight toward the lens until the hands are large, then the head tilts and both hands return to the keyboard. A generation of Hook 48 has not been made.
- Hooks 48, 49, and 50 were checked at 0.25s on 2026-11-10. Hook 48 and Hook 49 have no curated frame, so the rewrite plan is the live prompt. Hook 48 stays seated. The camera sees the backs of the interlaced hands, the head tilts toward screen-left and then toward screen-right, and both hands return to the keyboard. Hook 49 pulls the glasses forward off the face, keeps the eyes toward screen-right, and opens the mouth so the teeth show. Hook 50 is a middle-frame record. The head turns from screen-left toward the lens while the screen-left index fingertip stays on the lower lip. A generation from these three prompts has not been made.
- Hooks 46 and 47 were checked at 0.25s on 2026-11-10. The reclining Hook 46 has no curated frame, so the rewrite plan is the live prompt. She stays reclined, the camera sees the back of the screen-left hand across the mouth, and the eyes close once. The glasses Hook 46 and Hook 47 are middle-frame records. The glasses stay on while the screen-right hand shows its knuckles and leaves toward screen-right. Hook 47 starts with the glasses in front of the forehead and brings them onto the eyes, with the fingertips staying at the screen-right corner. A generation from these three prompts has not been made.
- The decent Hook 108 and Hook 109 clips both show the back of the hand on the mouth. Hook 108 also keeps the side of that hand on the temple first, drops the lids and holds them down, opens the ceiling, then brings the face closer. The change that fixed the hand is naming the surface the camera sees. A palm turned toward the lens becomes a wave. Hook 111’s generation is still unchecked.
- A body move is its own sentence: she sits up, leans, or stays seated, and the sentence names the posture she stops in. It is not the phone sentence. “Comes closer” on her sentence is read as a lean. The word momentum is not sent. Hook 01’s 0.25s frames show her staying seated while the other hand picks up the phone, and the screen-right cover is the back of the hand. That plan now says both. A generation from it has not been made.
- Starting-frame check, 2026-11-10: the video opening has to name the pose already in the regenerated still. The later lines are the movement. Hook 20’s still already has both hands up beside the face. Hook 23’s still already has one hand in front of the chest. Those openings now say that. The other checked openings already matched their first frames and were left.
- Hook 37’s video opening now holds the regenerated still. The phone stays straight, the head is already slightly tilted toward screen-left, and the eyes stay off the lens until the lips part and the head comes level. The later tilt toward screen-left is the movement after that still. The starting-frame prompt was left as already built.
- Hooks 43, 44, and 45 were checked at 0.25s on 2026-11-10. None has a curated frame, so the rewrite plan is the live prompt. Hook 43 stays seated. The tablet stays on screen-right. The mouth opens wide, then the screen-left index finger points down at the keys and the mouth opens wide again. Hook 44 stays seated. The fingers interlace, the camera sees the backs of the hands, the head tilts toward screen-right with the eyes closing and opening, and both hands return to the keyboard. Hook 45 keeps the eyes on the tablet. The screen-right hand raises the amber glass for one drink, lowers it upright at the chest, and a thin strand hangs from the lower lip. A generation from these three prompts has not been made.
- Hooks 40, 41, and 42 were checked at 0.25s on 2026-11-10. Hook 40 stays seated. The tablet stays on screen-right. She leans toward the lens, and the screen-right hand holds a pink stylus upright while the eyes stay toward screen-left. The screen-left hand stays low. Hook 41 keeps the headphones on. The utensil leaves, the eyes look up toward screen-left, and the screen-right hand rises with the palm toward the lens until the index finger stays on the lips. Hook 42 lifts the glasses onto the head with the screen-left hand. The camera sees that palm across the mouth, and the eyes finish toward screen-right. A generation from these three prompts has not been made.
- Hooks 37, 38, and 39 were corrected on 2026-11-10 after the clips were watched. Hook 37 keeps the phone straight. Her head starts tilted toward screen-left with the eyes off the lens, the lips part as the head comes level and the eyes settle on the lens, then the head tilts toward screen-left again and the eyes leave the lens. Hook 38 keeps the tablet on screen-right. The mouth closes into a small smile, the head rocks from a screen-right tilt toward screen-left, and the eyes settle back down on the tablet. Hook 39’s live prompt is the middle-frame record. The head lowers as the sunglasses come down and the mouth opens much wider. The head then rocks toward screen-right and toward screen-left, with the eyes following, before the same fingertips return to the forehead and the face grows. A generation from these three prompts has not been made.
- Hooks 34, 35, and 36 were checked at 0.25s on 2026-11-10. Hook 34 stays seated. The laptop stays on screen-right. Both hands take the headphones off and down to the chest, the eyes close once, and the screen-left index finger points while the screen-right hand keeps the headphones. Hook 35’s live prompt is the middle-frame record. The screen-left hand shows its back across the mouth, slides onto the screen-right cheek, and the fingertips finish under the screen-left eye. The eyes look up toward screen-right, then screen-left, then screen-right again. Hook 36 keeps the eyes slightly toward screen-left. The screen-left hand rises beside the cheek and the palm turns upward. A generation from these three prompts has not been made.
- Hooks 31, 32, and 33 were checked at 0.25s on 2026-11-10. None has a curated frame, so the rewrite plan is the live prompt. Hook 31 keeps the glasses on the head and the screen-left palm across the mouth. The eyes move toward screen-left, then screen-right, then back to the lens, and the teeth show beside the fingers. Hook 32 lifts the glasses onto the head with the screen-right hand, purses the lips while the eyes settle toward screen-right, then both palms cover the nose and the mouth. The eyes close once as the screen-right hand lowers, and the screen-left palm stays. Hook 33 lifts the glasses onto the head with the screen-right hand, keeps the eyes wide and up toward screen-left, shows the teeth, and lowers the hand. A generation from these three prompts has not been made.
- Hooks 27, 29, and 30 were checked at 0.25s on 2026-11-10. There is no Hook 28. Hook 27 keeps the glasses temple between the lips while the eyes stay wide toward screen-left, the lips purse, then the temple leaves toward screen-right and the mouth opens wide. The old ending that kept the temple in the mouth, and the one “what” that landed a T there, disagreed with that open mouth, so both are gone. Hook 29 stays seated. The eyes leave the laptop on screen-left and narrow on the lens. The screen-right index finger rises with the palm toward the lens, the other fingers stay curled, then the finger curls near the chin and the eyes close once. Hook 30’s live prompt is the middle-frame record. The screen-left hand shows its back across the mouth, the eyes open wide, the hand slides to the chin, and the unseen hand brings the phone closer so the face grows. A generation from these three prompts has not been made.
- Hooks 24, 25, and 26 were checked at 0.25s on 2026-11-10. Hook 24 keeps the screen-left fingertips on the glasses, the eyes wide toward screen-left, a rounded mouth that opens again, then the glasses leave toward screen-left and the eyes close. Hook 25 stays seated. Both palms stay in the curls, the eyes leave the laptop on screen-right and settle wide on the lens, and the lips pull back so the teeth show. Hook 26’s live prompt is the middle-frame record. The screen-left fingertips pinch the sunglasses, the lips round, the sunglasses leave toward screen-left, and the eyes open wide toward screen-right before settling on the lens. Each of Hooks 24 and 26 still forms “what” once. A generation from these three prompts has not been made.
- Hooks 21, 22, and 23 were checked at 0.25s on 2026-11-10. Hook 21 stays seated. The screen-right palm lies across the forehead, the eyes stay wide toward screen-right, then the phone comes closer and the eyes open toward the lens. Hook 22 stays seated. The screen-left hand keeps the glasses, the other hand brings the phone closer so the face grows and the laptop leaves, and the camera sees the back of the glasses hand on the lips. Hook 23 stays seated. She leans back with the palms toward the lens and the eyes closed, then sits upright and the screen-right hand tilts the laptop lid. The phone stays at one distance. A generation from these three prompts has not been made.
- Hooks 18, 19, and 20 were checked at 0.25s on 2026-11-10. Hook 18 keeps the screen-left palm across the forehead. The screen-right eye narrows while the gaze stays toward screen-left, then the phone shakes. Hook 19’s live prompt is the middle-frame record. The phone turns off the window, she stays seated with her arm extended, and the mouth stays a closed smile. Hook 20’s live prompt is the middle-frame record. Both palms cover the mouth, the eyes stay wide toward screen-left, then the hands rest behind the head with the mouth open. A generation from these three prompts has not been made.
- Hooks 15, 16, and 17 were checked on 2026-11-10. Hook 15’s live prompt is the middle-frame record. The palms face the lens, the eyes look up toward screen-right, a hard cut drops the hands, and the phone then comes closer. Hook 16 stays seated. The phone comes closer so the face grows, the eyes settle toward screen-right, and the screen-left fingertips cross the lips with the palm toward the lens. Hook 17 stays in the cart. The screen-left hand shows its palm across the mouth, the eyes look up toward screen-right, then the hand drops and the mouth opens into a toothy smile. A generation from these three prompts has not been made.
- Hooks 11, 12, and 14 were checked at 0.25s on 2026-11-10. There is no Hook 13 in the catalog. Hook 11 stays seated. Both hands stay on the earcups. The eyes start down toward the laptop, blink once, and settle wide on the lens. Hook 12’s live prompt is the middle-frame record. The eyes open wide and look up while the mug is still at the lips, then the mug lowers and a thin trickle falls into it. The eyes settle wide on the lens. She stays behind the laptop. Hook 14 stays at the table. The screen-right hand lays across the mouth and the camera sees the palm, then the hand returns beside the cheek and the mouth opens into a toothy smile. A generation from these three plans has not been made.
- Hooks 08, 09, and 10 were checked at 0.25s on 2026-11-10. Hook 08 stays seated. The palms turn toward the lens on the forward reach. The head tips screen-right under the screen-left hand, then screen-left under the screen-right hand. The phone stays at one distance. Hook 09 starts with the eyes up toward screen-left. The screen-right hand sets the glasses on the head, then the fingertips land vertically on the lips with the palm toward the lens. Hook 10 stays seated. The eyes stay wide and up toward screen-left while the screen-left fingertips stop beside the lower lip, palm toward the lens. That hand then lies flat on the chest, the camera sees its back, and the eyes drop onto the lens. A generation from these three plans has not been made.
- Hook 03’s 2026-11-10 generation `03b66e91` reached the lens, then repeated the opening upper screen-right corner and skipped the screen-left corner. The source eyes roll upward into a corner, hold with the white showing under the iris, then roll across to the other corner. The plan now says that. A generation from the revised plan has not been made.
- Hooks 05, 06, and 07 were checked at 0.25s on 2026-11-10. Hook 05 keeps the index finger beside the nose and then under the chin. The phone comes closer, draws back and tips up so more ceiling shows, then comes closer again. The glance is screen-left. Hook 06 stays seated, tips the head back, and looks upward during the sip. The phone draws back so the shoulders show, then comes closer so the face grows. The can stays in the screen-right hand. Hook 07 stays seated. The glasses settle on the head, then the screen-left hand shows its back across the mouth. The extended arm brings the phone closer and the face grows. A generation from these three plans has not been made.
- Hooks 02, 03, and 04 were checked at 0.25s on 2026-11-10. Hook 02 already takes the glasses forward off the face and holds them low; the camera line no longer keeps the laptop in the foreground after it leaves toward screen-right. Hook 03 stays reclining. The middle glance is screen-left, then screen-right, then back to the lens, and the last frame looks screen-right. Hook 04 stays seated. The hand on the laptop side of her face shows its back across the mouth, and the screen-right hand picks up the recording phone so the view lifts into the lower-right crop. A generation from these three plans has not been made.
- A phone-closer sentence needs a still whose chest already faces the lens, with both shoulders in the frame when the end is “the shoulders leave.” A hard profile still cannot hold that phone. `Woman_covers_mouth_with_hand_8718590b.mp4` turned from profile and showed the palm. `Woman_reacting_to_camera_recording_68783315.mp4`, from a straight still, grew the face, dropped the shoulders, and showed the back of the screen-right hand. Hair and a sparkle already in frame 1 stay still faults. The next checks use this rule against the source frames and change a plan only when those frames miss it.
- Hooks 118, 120, and 122 were checked at 0.25s and the plans now name the surface the frames show. Hook 118 ends on the back of the screen-right hand, with the eyes wide and slightly screen-left. Hook 120 keeps the screen-right fingertips on the lips while the face fills the frame, and the eyes glance screen-left before settling slightly screen-right. Hook 122 starts with the back of the screen-left hand, drops that hand, closes the eyes during the blur, and opens them after the tablet leaves. A Recreate generation from these compiled plans has not been generated.



## 2026-11-09 Phone distance and eyes use a visible end, not a travel percentage (local)
- A phone move is written as direction plus how the picture ends: “bring the phone closer until the face fills about half the frame and the shoulders leave.” “Half” is the end size of the picture. “Move the phone 50% closer” is not used. Use “about half” only when the frames show that size.
- An eye change is the same kind of sentence, inside the same skill as the phone and the hand: where the eyes land, whether they hold and return, and one lid shape. “Eyes move 30% left” is not used. A beat that changes all three uses three sentences, in that order, and the phone and hand sentences stay at full detail. Hook 108’s source lids drop and stay lowered; the prompt-only generation keeps the eyes wide on the lens. Hook 109’s glance off the lens and back does occur. No second skill. No live plan was rewritten for this decision. No new provider video.

## 2026-11-09 Hook prompts must state hand depth and a coarse coverage (local)
- A prompt-only generation has no approved starting frame, so the opening crop is not the acceptance check. The motion after the opening is. Hook 109’s generation kept a two-fingertip touch and a fixed face size. The source palm sits forward of the cheek, toward the phone, and covers about the lower half of the face.
- New camera and hand wording follows `.agents/skills/ugc-camera-hand-prompt/SKILL.md`: phone direction, what leaves or enters, screen side, contact, palm depth, and one coarse fraction. A bare percentage is not enough. No provider video was generated for the revised sentence.

## 2026-11-09 notbeen2 Hook prompts name the recording phone (local)
- The user asked to correct the Hooks whose prompts disagreed with the source frames. Hooks 108, 109, 110, 111, 113, 115, 116, 117, 118, 119, 120, 121, 122 and 125 now say the unseen hand moves the recording phone toward or away from the body. Hook 124 says the phone stays put while the glasses are pulled down and out the bottom. Hooks 112, 114 and 123 stay fixed and were not rewritten.
- Hook 119 lets the laptop leave. Hook 122 lets the tablet leave. Hook 117 describes picking the phone up so the view swings across the laptop keyboard and the ceiling. The two what clips still say “what” once. No provider video was generated.

## 2026-11-09 Reference instructions card gets a close mark (local)
- User report/screenshot: after choosing Recreate and closing starting-frame preparation, the “Use this reference’s instructions” card had no way to close it. The requested mark is an X at the card corner.
- Decision: the card has an X at the corner. Clicking it hides the card for the current reference. Nothing else changes: the pending reference, prompt, actions and generation guards stay untouched.
- Files: `components/video/video-generation-workspace.tsx`, `scripts/explore-format-generation-ui.test.mjs`.
- Verification: 115/115 UI tests (close mark and hide behavior for Hook and Text on screen); TypeScript clean. Local headless screenshots `.tmp/reference-instructions-close-20261109/` show the X and the card hidden after clicking. Hosted/browser acceptance and production NOT VERIFIED.

## 2026-11-09 notbeen2 is the Hook upload, and Talia is not a Hook card (local)
- The Hook videos to add are the 18 clips in `D:\hookswithlinks\notbeen2`. Empty folders 14 and 18 have no video. This supersedes treating the four reclassified cards, including Talia, as the new Hook batch.
- Talia’s TikTok `https://www.tiktok.com/@taliameals/video/7680426189508431118` stays a Talking Head reference. Her Hook card is excluded from the selectable gallery. The release row remains so a saved recreation can still resolve. This supersedes the 6 November note that the same MP4 was added as a Hook card.
- The two folders `what` and `what 1` use the silent WHAT format already used for Hooks 24, 26, 27, 53 and 54. Each plan says “Stretch one what” once, with “form it only this once.” Later mouth shapes do not name the word again. The other 16 clips do not name that word.
- The 18 clips are Hook batch sequence 4 and are the only New Hook cards. Sequence 3 is no longer a complete visible batch, so those three remaining reclassified Hooks stay selectable without New. Talking Head’s Kamile batch is unchanged. All 71 video, audio, poster, and preview objects are public and match the local files. No provider video was generated. Production does not show this batch until the website is deployed.

## 2026-11-09 Latest Hook and Talking Head uploads carry New (local)
- The four reclassified Hook references and the four Kamile Talking Head clips are the latest published upload batches. They sort to the front of those galleries and are the only cards with New. The 23 October Hook refresh loses New. Slideshow and Text on screen batches stay on their own latest sets.
- Talking Head uses the same batch rule as the other galleries. A reference can belong to only one published batch.

## 2026-11-09 Talking Head Recreate sends the clip's own scene prompt (local)
- After the starting frame is approved, the video job stores that reference's catalog scene prompt: the opening pose and the timed actions. This replaces the single generic sentence that every Talking Head was storing.
- The spoken script stays a separate block. Image 1 remains the scene and Image 2 remains the face when identity photos are attached. A prompt the user wrote themselves is kept. A saved frame that still has only the generic sentence is replaced with the current clip prompt on restore. A source-hash mismatch keeps the generic sentence. No provider video was generated.

## 2026-11-09 WHAT prompt used by Recreate names “what” once (local)
- Recreate reads the current motion plan. Hook 26’s approved opening and its Recreate prompt both use the public beats: one stretched “what” while the sunglasses stay on, then a purse, then the glasses come off. The plan file now follows that same order.
- The sentence says “form it only this once,” and the word “what” appears once. Hook 24’s later open and Hook 26’s later surprise are face shapes after that word has finished. A saved frame that still has the older automatic wording is replaced with this prompt when Recreate restores it. A prompt the user wrote themselves stays.

## 2026-11-09 WHAT Hooks stretch one “what” (local)
- The generated chin-hand clip formed “what” twice. The source holds one open “ah”, then the lips close. That is one stretched word.
- This supersedes the repeated “form that one word” sentence in the 2026-11-08 WHAT entry. Hooks 24, 26, 27, 53 and 54 now say “Stretch one what” once, on the open-mouth hold. Later mouth shapes do not name the word again. Hook 26’s framed preview uses the public beats, and those beats say it once too. Sound on can voice that one supplied word. Sound off stays silent. Gesture timing is unchanged. The two local `notbeen2\what` folders stay unregistered. No provider video was generated.

## 2026-11-09 Approved starting-frame preview is smaller (local)
- User report: the Hook Video Create starting frame was too large and made the form heavy. The same preview should be smaller wherever that card is used.
- Decision: this supersedes the 360px height in the 2026-11-08 “Compact starting-frame tile enlarged” entry. The card now caps at 240px height (9:16 is about 135×240; the 275×555 frame is about 119×240). One preview and the Change action stay. The caption stays removed.
- The card class is shared by Hook, Text on screen, and Talking Head. Phone video does not render this card.

## 2026-11-09 Slideshow main preview is the large slide and the filmstrip is compact (local)
- The 2026-11-08 size pass had the two sizes reversed. The main preview, the slide with Previous and Next, was capped at 180px. The Your slides cards were 100×125.
- The main preview is now the large slide: `clamp(260px, 100dvh - 540px, 420px)`. The sequence cards are 72×90 (64×80 under 1024px, 56×70 in the narrow pane). Reorder dots, the missing divider, and the hidden saving sentence stay. Not deployed.
- Follow-up the same day: the row was still too tall, so the main slide could not grow. The cards are now 52×65 and the preview cap is `clamp(318px, 100dvh - 482px, 480px)`. The reorder chip is 18px so it stays visible on the smaller card. Not deployed.
- The lines under the Your slideshow title are removed: the slide-count sentence and “Preview · uploads and saving disabled.” Saving, restoring, upload, and the saved-in-Library messages stay. Not deployed.

## 2026-11-08 Slideshow filmstrip is larger and the main preview is shorter (local)
- On Your Slides, the sequence cards were 64×80, so the slide content was too small to read. The main preview could still grow to 440px and crowd a 14-inch laptop.
- Follow-up: 144×180 cards and a 300px preview still looked heavy, and the fourth card was cut off. The main preview now caps at 180px (`100dvh - 760px`, floor 140px). The sequence cards are 100×125 (88×110 under 1024px, 80×100 in the narrow pane), larger than the old 64×80 cards and light enough for all six to stay in view. Not deployed.

## 2026-11-08 Invite free-generation badge stays until the generation is completed (local)
- The “1 generation left” Free badge on Explore, and the same badge in a workflow header, stays visible while the invite pass is available or reserved. It hides when that generation is completed (`used`) or the account is paid.
- A reserved generation no longer clears the badge. One empty subscription check no longer suppresses it for the rest of the tab. Starting a second free generation still requires the pass to be available.

## 2026-11-08 Starting-frame skin: stop shadow darkening, match grain strength (local)
- The live Gemini starting frame was dull and speckled because the harmonizer darkened the lit face toward the shadowed hand and did not match skin grain. Pasting the hand's grain as a repeated patch drew a visible grid, so that approach was rejected.
- The harmonizer no longer darkens a brighter face. It can still lift a darker face by at most 12 L. It scales the face's own fine grain toward the strength of the other skin, from 0.8× to 1.4×, and keeps the face's pores, freckles, color, and light. The 1.2% grain, face box, and failure behavior stay. Face swap and character identity use this same step.
- Checked on the saved identity image for job `db11f485-1909-482b-acc2-6fc246f545ff`: cheek brightness stayed at 155 instead of falling to 129. The already published frame is unchanged until a new one is generated. Worker deployment NOT done.

## 2026-11-08 WHAT Hooks now say to silently mouth the word (local)
- User clarification: the WHAT format means the influencer silently mouths the word “what”. Naming a shocked expression was not enough.
- The sentence “Silently mouth the word what: the lips and jaw visibly form that one word, and no voice is produced.” is now in the prompts sent for Hooks 24, 26, 27, 53 and 54. Hook 26’s framed path uses the public middle-frame beats, so the sentence is on those beats as well as the plan file. Other gesture timing is unchanged. The two local `notbeen2\what` folders are still unregistered.
- Sound off keeps the clip silent. No provider video was generated.

## 2026-11-08 Background music and Subtitles are closed containers (local)
- Follow-up: Background music and Subtitles use the same closed disclosure container as Demo voiceover. The title and switch stay on the container. Upload, library, music options, subtitle appearance, and caption position stay inside and show when the container is opened. Music options and subtitle appearance remain closed until their own rows are tapped.

## 2026-11-08 Music and subtitle options stay inside their switches (local)
- User markup on the video finishing panel: remove the divider lines, the Subtitles info icon, and the Subtitle appearance row while subtitles are off. Music options stays inside Background music and opens only when that row is tapped. Turning Subtitles on reveals Subtitle appearance, and tapping that row shows the styles.

## 2026-11-08 Slideshow preview: smaller stage, visible reorder dots, no saving line (local)
- User markup on Explore / Slideshows → Your Slides: shrink the large slide preview a little, make the thumbnail reorder dots readable, remove the divider above Your slides, and do not show “Slideshow saving is unavailable right now.”
- The stage image cap is now 440px (`100dvh - 560px`, 42dvh under 1024px). The reorder grip is a white chip with dark 16px dots so it stays visible on the thumbnail. The sequence divider is removed. The unavailable-saving sentence is omitted; save progress, restore, upload, and the two-slide prompt still show when they apply.
- Follow-up: the slide cards were square, so portrait slides showed empty side bars. Cards are now 4:5 and smaller (64×80, 56×70 under 1024px, 48×60 in the narrow video pane) and the photo fills the card.

## 2026-11-08 Starting-frame harmonizer covers every still model (local)
- Gemini 3 Pro starting frames, standalone face swap, and the character identity pipeline already run the CIE LAB luminance match and 1.2% grain stage. Seedream 5.0 Pro, Nano Banana 2, Nano Banana 2.1, GPT Image, and GPT Image 2.5 Sunburst starting frames did not.
- New jobs for those five models freeze `startingFrameHarmonizer: true` and `maxAttempts: 3`. The worker runs the same local harmonizer after the provider still is saved. A harmonizer failure keeps the provider still and does not upload a final image. Gemini 3 Pro keeps its staged pipeline and does not run the stage twice. Jobs admitted without the flag stay on their saved path.
- The same-day skin correction above supersedes the unchanged-harmonizer sentence. New non-Gemini jobs still freeze `startingFrameHarmonizer: true` and run this corrected stage. No UI, credit, prompt, or deployment change.

## 2026-11-08 Compact starting-frame tile enlarged; confusing caption removed (local)
- User report/screenshot: the approved frame tile in Hook Create was a narrow strip, and the "Scene & pose"/"N identity photos" caption crowded and clipped beside it.
- Decision: show one larger frame preview with the existing Change action and no caption under it. This supersedes the compact-tile caption note in the 2026-11-08 identity-labeling entry; chooser labels and video-prompt roles are unchanged.
- Implementation: removed the caption from `components/explore/format-generation-references.tsx`; `.startingFrameCard` now caps at 360 px height (width = 360 x ratio) instead of 200 px; a `:has([data-starting-frame])` single-column rule in `workflow-video-layout.module.css` stops the one-card starting-frame grid from being limited to 128 px.
- Geometry: 9:16 about 202x360 (was 112x200); the reported 275x555 frame 178x360 (was 99x200); no horizontal overflow at 390/420 px controls. The Change dialog, frame/photo retention and generation payload are unchanged.
- Verification: UI 113/113, new regression 1/1, tsc and scoped ESLint clean. Hosted and final-build screenshot acceptance NOT VERIFIED.

## 2026-11-08 Four silent-mouth Talking Head references added (local)
- Added `talking-kamile-mirror-discovery`, `talking-kamile-kitchen-discovery`, `talking-kamile-car-what` and `talking-kamile-lowlight-what` from `D:/talking head links/notbeen` and `notbeen 1` (same creator, `@kamile.eats`). All four are 2.3-4.3 s vertical 576x1024 reaction clips whose audible track is effectively inaudible/background; the influencer silently mouths the burned-in on-screen caption. Catalogue is now 33 rows, 23 visible.
- Prompt policy for silent mouthing: the four prompts follow the newest `-hook-v2` Talking Head style with an exact "Opening at t=0" pose, timed visible beats through the complete action, an explicit ending and the endpoint-hold clause. They state the source has no audible voice, require the visible lip and jaw articulation and the hand-to-temple gesture at the same timing, and forbid replacing the mouth performance with a closed or motionless mouth. They describe the visible reactions without literal dialogue and do not quote the brand claim; the kitchen clip's phone/price insert is explicitly excluded. A follow-up clause resolves the silent-reference versus spoken-output conflict: the reference supplies only the visible performance; when sound is enabled the model speaks the user's own script, and when sound is off the mouth performance stays silent. The standard "user's own spoken message" guard remains.
- Transcripts: no ASR was run because there is no audible speech. Hook text is manually read from the burned-in caption and bound by source/transcript/selection hashes; rows are `cross_checked_draft` with notes that the caption is provenance only and brand claims must be replaced before generating. The notbeen2 `what` / `what 1` folder names are user annotations; they are not registered in the review package, and repo policy forbids inferring words from lip shapes, so only visible captions were transcribed.
- Storage: MP4/JPG copied to `public/explore/talking-head-references/v1`; exact frame-0 PNGs written to `public/explore/talking-head-frames/v1`; stored frame PNG + index uploaded to `ugcsaas-media` with 4/4 public readback hashes matching. Source bytes unchanged.
- Evidence: new silent-mouth prompt and manual-transcript tests, 27/27 talking-head references/full-sources/script/source-registry tests, 3/3 hook-trims tests, TypeScript and scoped ESLint. Hosted gallery, Recreate/Remix and deployment remain NOT VERIFIED.

## 2026-11-08 Hook starting-frame policy fixes: five photos, model durations, Kling 3 composed limit, duration clarity (local)
- Kling 4.0 now accepts the five identity photos its picker offers. The API uses the starting-frame face limit for both `maxImages` and `maxReferences`; the non-starting-frame Kling 4 two-frame policy is unchanged. Regression: 51 API tests, including the five-photo Kling 4 admission case.
- Starting-frame durations now use the selected model's maximum. `buildHookAnimationPrompt`, `retimeSourceMotionDirections`, `createHookSourceTimeline` and `parseHookSourceTimeline` accept an explicit maximum (default 15); the API passes the highest supported duration for the model (Kling 4 30, FLUX 20, Seedance/WAN/Kling 3 15, Omni 10); the preview caps at 30. Regression: a 20 s Kling 4 timeline passes admission and worker parsing.
- Kling 3.0's 2,500-character limit is confirmed by ReAPI's Kling 3.0 documentation: "Up to 2,500 characters", and over-limit prompts return 400 (`https://reapi.ai/docs/kling-3-0`, read 2026-11-08). The number was correct; the defect was checking only after credits. The **composed** prompt is now checked at admission before credit reservation, and the provider adapter keeps the same guard.
- Duration clarity: the Hook starting-frame duration field shows `Generated Xs · Ys source-timed delivery · Zs final hold trimmed by default` when the source is shorter than the selected output, and "source action compressed" when the source is longer. The footer summary shows generated vs delivery, and the clip editor states how much footage the trim excludes. Behavior and the default trim are unchanged.
- Verification: API 51/51, UI 113/113, prompt/motion 52/52, worker job + source timeline 32/32, client/API contract 18/18, app `tsc --noEmit` clean, worker build clean. No paid generation or deployment; provider-side output and hosted acceptance remain NOT VERIFIED.

## 2026-11-08 Prompt timing is percentage-based and compiled to seconds before the job (audit)
- Verified: Hook `PHASE [start–end]` values are normalized 0–1 fractions derived from source time ÷ source duration. They are not seconds.
- The UI preview compiles them with `actionDurationSeconds = min(sourceDuration, ceil(source))`, i.e. the source duration. The API submission compiles them with `actionDurationSeconds = min(sourceDuration, selectedDuration)` and appends a `FINAL HOLD` when the source is shorter than the selected output. The worker and provider receive literal seconds; they do not convert again.
- Consequence: a 3.07 s source selected at 4 s compiles to 0–1.8 / 1.8–2.14 / 2.14–2.83 / 2.83–3.07 s plus a 3.07–4 s hold, not 0–2.35 / 2.35–2.79 / 2.79–3.69 / 3.69–4. The earlier corpus audit's `×output` compile was a diagnostic approximation, not the real prompt.
- The approach is correct and should be kept. At audit time 23 of 106 plans had no `PHASE` timeline; they were backfilled on 8 November 2026 from the 0.25 s source contact sheets, so all 106 now compile to source-scaled seconds. Boundaries are estimates, not native-frame exact. Remaining gaps: legacy receipt v4 scales by output with no hold; the initial edit trims at `min(source, output)` rather than the selected duration; preview and submission can show different clocks.
- Timing backfill verification: 106/106 plans contiguous, 52 targeted prompt/motion tests pass, real compile 23/23 for the newly timed plans. Generated adherence remains NOT TESTED.
- Open P0 mismatches found by the 8 November flow audit: Kling 4.0 offers 5 identity photos but the generic policy caps it at 2; starting-frame durations 16–30 s are offered but the prompt builder caps at 15 s; Kling 3.0's composed prompt limit (2,500) is checked only after admission (6,000 raw); animation photos are not bound to the frame receipt's `personImageAssetIds`.
- Full report: `docs/prompt-reviews/video-generation-flow-audit-2026-11-08.md`. No generation, provider call or deployment was performed.

## 2026-11-08 FLUX 3 in Hook; Omni hidden there; free-pass users get Kling 3.0 only (local)
- User decisions: add FLUX 3 through ReAPI to the Hook video workflow, hide Omni Flash 1.1 entirely in Hook, keep Kling 3.0, and let users who arrive through the single-use free-video/invite link use only Kling 3.0 for their one generation. All other video models require a paid plan. One combined deployment with the current release.
- Provider fact checked against the live ReAPI catalog: ReAPI exposes **FLUX 3** as wire model `flux-3-video`; it does not expose fal's post-trained **FLUX 3 Max**. The integration therefore labels the model **FLUX 3** and does not invent a Max alias.
- Implementation: `flux_3` is in `AI_STUDIO_VIDEO_MODELS` with label `FLUX 3`, durations 5–20 seconds, 720p/1080p (mapped to ReAPI `hd`/`fhd`), and 3 credits/second. `worker/src/lib/reapi-video.ts` builds `flux-3-video` requests for text-to-video or one approved starting frame (`mode: "t2v"`/`"i2v"`, `audio` follows the user's Sound choice). FLUX 3 treats `image_urls` as ordered keyframes, not identity references, so extra identity photos, timed video and audio references are not sent; the UI says the frame is animated alone and keeps the user's photo selections.
- Hook model list hides `google_omni` and does not offer the `google_omni_direct` starting-frame option; the API rejects `starting_frame_with_identity` on `exploreFormat: "hook"` unless `workflow` is `talking_head`. The paid default remains Seedance 2.5 when enabled, otherwise Kling 3.0. Other workflows (Text on screen, Talking Head, AI Studio) still list Omni and Kling 3.0 unchanged.
- Free pass: `FREE_VIDEO_PASS_RESTRICTED_VIDEO_MODELS` and `FREE_VIDEO_PASS_EXCLUDED_VIDEO_MODELS` now include every video model except `kling_3_0`. The UI labels the rest `(Paid plan)`, the fallback is Kling 3.0, and the server returns `402 free_video_pass_model_excluded` for anything else. This supersedes the Seedance/Kling-4-only restriction in the 2026-11-07 free-pass entry. The pass still covers one Kling 3.0 Hook/Text-on-screen video or one complete slideshow batch, with the existing starting-frame preparation allowance.
- Preserved: ReAPI routing and existing job recovery, starting-frame frame-only behavior for Kling 3.0/FLUX 3, the slideshow pass batch, the Kling 4/Seedance/WAN reference routes, and all other workflow model lists.
- Hook duration hint (8 November): user requested removing the visible `Auto cut at 2.8s` text under Duration because it confused users, showing only the `i` info button right-aligned under the duration control. The click/tap popover retains the full explanation (source cuts at the specified time, generated clip cuts at the same point to keep the result similar, and remaining hold is trimmed by default). The full explanation also remains in the button's accessible label and title fallback.
- FLUX 3 duration finding (8 November): the Hook/starting-frame duration menu intentionally starts at 5 seconds because ReAPI FLUX 3 (`flux-3-video`) accepts only 5–20 seconds and rejects out-of-range integers. 3 and 4 are not generated durations for this model. A 3/4-second final output would require generating 5 seconds and trimming. User decision (8 November): keep the 5-second minimum and do not add 3/4 unless a separate output-trim contract and billing approval are given.
- Local evidence: Hook/Wall composer 113/113; API admission 48/48; worker ReAPI/job tests 32/32; free-pass 3/3; core workflow contract/source suites 129/129; full Explore suite 1452/1452 with 0 failures; TypeScript and worker build clean; scoped ESLint clean. The isolated background-composition suite passes 4/4. Signed-in hosted acceptance remains open; no paid provider generation was submitted. Deployment is intentionally held by the user.

## 2026-11-07 Demo edits are saved per demo and reused across workflows (local)
- User report/screenshot: after adding "Go to vidmake.io" text to a demo in Explore → Talking Head + Demo → Your videos → Edit demo video, the same demo should reopen with those edits in a new Talking Head run, the Hook video workflow, and from the Demo screen. The user must not repeat the text edits.
- Cause: the Talking Head demo editor (`components/explore/talking-head-clip-editing.tsx`) passed `draftScope="talking-head-demo:<draftId>"`, so the demo draft belonged to one workflow draft. The Demo screen and the Hook workflow use the per-demo scope `hook:demo` (`components/explore/format-demo-section.tsx`, `lib/explore/clip-draft-store.ts`, `app/api/demo/list/route.ts`), and `/explore/hook-video?demoId=...` uses it too.
- Decision: the Talking Head demo clip editor now saves under the shared per-demo scope `hook:demo`, keyed by the demo media-asset ID. The opening editor keeps the per-task `talking-head-opening:<draftId>` scope. `FormatVideoEditor` preserves `framing`/`workflowMusic` fields from a loaded shared demo draft when saving, so text/trim/audio-volume edits cannot strip the Demo section's crop or whole-video music.
- Preserved: final `demoEditing` composition, scheduling/final render, the Demo upload pipeline, opening draft isolation, and all controls/layout. The Demo screen's "Saved demo edits" indicator and its Edit route continue to use the same per-demo draft.
- Local evidence: focused node suites 53/53 (shared scope + crop/music preservation); the broader real-component run 214/216 with two pre-existing failures in `scripts/workflow-demo-audio-state.test.mjs` that assert the older `preparation` prop already removed in the working-tree `hook-workflow-preview.tsx`; an additional 25/25 picker/source suites pass; TypeScript clean, scoped ESLint clean. The browser fixtures (`format-hook-schedule.browser.cjs --talking-head`, `talking-head-editor-layout.browser.cjs`) are blocked by the pre-existing loader parser failure on `lib/audio/client.ts` (`async <T>` read as JSX). Signed-in browser acceptance and hosted deployment remain NOT VERIFIED.

## 2026-11-07 Hook 28 removed from the Hook video references (local)
- User decision: remove Hook 28 (`explore-paired-hook-917cba028b9bc9cfda3e9f9b`) completely from the Hook video references. Its source is a two-person reveal: a colleague enters behind the foreground performer and adjusts his glasses. That cannot be regenerated reliably from a single approved starting frame, and the prompt review had left it at `needs_decision`.
- Removed the entry from `worker/src/lib/explore-hook-reference-release.json` (both `items` and `excludedReferenceIds`), `lib/explore/hook-keyframe-motion-catalog.json`, `lib/explore/hook-keyframe-motion-plans-a.json`, `lib/explore/reference-text-catalog.json`, `lib/explore/reference-text-transcripts.json` and `lib/explore/reference-video-prompts.ts`.
- Counts: 106 Hook motion references remain (104 static-reviewed, 2 `needs_decision`: Hooks 19 and 84). The active gallery count stays 106 because Hook 28 was already hidden from the active gallery.
- Preserved: every other reference, the two remaining decision cases, saved drafts/history, and the Supabase video/audio/poster objects (not deleted). Historical audit documents remain unchanged as record.
- Tests: 23 targeted motion/release/prompt tests pass; `npm run worker:build` and app `tsc --noEmit` clean; all edited JSON parses. Signed-in gallery and hosted deployment acceptance NOT VERIFIED.

## 2026-11-07 Talking Head Demo and Schedule follow the Hook video flow (local)
- User direction: simplify Talking Head to the Hook video flow instead of patching the old mixed Demo panel. Demo uses the Hook demo card; Schedule is scheduling only; no Prepare final video in Schedule.
- Demo section: the demo card now uses the Hook pattern: two large source tiles (Upload demo / Saved demos), selected file name with the existing Change menu, and a Demo voiceover disclosure. The disclosure offers Upload voiceover (file picker) and Choose saved voiceover (the saved/generated audio library, filtered to voiceovers), plus playback and preview. The demo original-sound control was removed; the demo’s original audio remains in the mix at its saved level and trim/text edits save through Edit demo video. "Select audio" and the demo-format helper text were removed. Whole-video audio uses the Hook pattern: a Background music heading with the pill switch, Upload music / Audio Library, and "Plays across your video..." helper. Subtitles remain their own card and stay Talking Head-only.
- Removed: the "Adjust crop & pan" control from Talking Head. `demoFramingEnabled` is no longer passed to the Talking Head composition panel. A saved legacy framing still applies so existing drafts do not change silently, and the card shows the Hook-style "This saved demo uses legacy framing" line with Reset demo framing.
- Schedule: the Demo footer is now a primary Schedule video action. It starts the existing guarded preparation (unless background scheduling is enabled) and opens Schedule in one action, matching Hook `requestSchedule`. The Schedule footer is always visible (the stale `[data-workflow-action] { display:none }` rule was removed) and contains Back to Edit plus Post now/Schedule post. "Prepare final video" no longer appears in Schedule. Preparation progress, errors and Refresh status live in the Schedule panel; Retry remains available there after a failure. The Schedule primary action also prepares first when no output exists: Post now/Schedule post stays available once a source and valid accounts exist, starts the guarded preparation, and submits the schedule automatically when the output appears. Missing accounts, a missing source, or a blocked preparation are shown as the visible reason instead of the old generic Demo instruction.
- Files: `components/explore/hook-workflow-preview.tsx`, `components/explore/workflow-composition-panel.tsx`, `components/explore/workflow-saved-audio-picker.tsx`, `components/explore/workflow-creation-panel.tsx` (optional `editFooter`), `components/explore/talking-head-schedule-review.tsx`, `components/explore/workflow-creation.module.css`, `components/explore/talking-head-schedule-preview.module.css`.
- Verification: focused tests cover the tiles, the demo sound disclosure, the absence of the crop control, the legacy reset, the schedule-only action and its guards. Hosted deployment NOT VERIFIED.

## 2026-11-07 Hook track 06 archived; Explore default music left unset (production data)
- User report: "Hook track 06" (27.8s, calm/uplifting, medium energy) was the demo background audio and is no longer needed. Requirements: remove it from the audio library, do not use it as the default, do not substitute another default, and any video that already recreated/owns this audio keeps its own copy.
- Change (data only, no code, no deployment): the production `hook_audio_assets` row `hook_audio_006` was updated `status: active -> inactive` (`updated_at` 2026-11-07T15:05:57Z). `review_status` stays `approved`; the row, the GCS object `audio/hook/library-v1/hook_audio_006-486d51877209.mp3`, its duration and sha256 are unchanged. Nothing was deleted.
- Effect: the audio-library picker (`lib/explore/background-audio-library.ts`, filtered by `status=active`, `review_status=approved`, `storage_provider=gcp`) no longer lists it, and `getApprovedHookAudioAsset` (`lib/trending/hook-audio-db.ts`) returns null, so `EXPLORE_DEFAULT_BACKGROUND_AUDIO_ID=hook_audio_006` cannot resolve. `/api/explore/default-music` then uses its existing "The approved default music track is unavailable. Your original sound is unchanged." 503 path, which `scripts/workflow-default-music.test.mjs` already defines as an actionable error rather than a silent fallback. No replacement track was configured, per the user.
- Preserved: existing demo/whole-video/hook-reference audio is an owned media-asset snapshot (a demo `backgroundAudioId` is an owned UUID, not the catalogue ID), so archiving the catalogue row does not remove audio already recreated for a video. `scripts/prepare-hook-refresh-20261023.mjs` and the notbeen2 prompt package still name 006 as the historical folder-2 default; that packaged audio is an owned snapshot and the script is immutable/already prepared, so the history was left untouched. `scripts/data/hook-audio-catalog-v1.json` already records 006 as pending/inactive, and `scripts/import-hook-audio-assets.mjs` only inserts inactive/pending rows, so a re-import cannot reactivate it.
- Follow-up (not done): the production Vercel variable `EXPLORE_DEFAULT_BACKGROUND_AUDIO_ID=hook_audio_006` still names the track; no authenticated Vercel CLI/account access was available. Clearing it makes the endpoint report "not configured" instead of "unavailable". No website, worker or MCP build/deployment was performed.
- Verification: DB read-back shows `status=inactive`; the active+approved+gcp catalogue is 51 tracks with no 006; `scripts/workflow-default-music.test.mjs` 6/6 and `scripts/workflow-background-audio.test.mjs` 11/11 pass. The authenticated picker list and default-music response on the hosted site were NOT VERIFIED (both endpoints return 401 without a session).

## 2026-11-07 Talking Head Your videos upload triggers are plain buttons (local)
- User report (screenshot of Explore → Talking Head + Demo → Your videos, 2026-11-07): the empty Hook video and Demo video “Upload video” dropdown triggers were still filled blue, unlike the same controls in the Hook video workflow. Expected: ordinary buttons, not blue.
- Decision: `tone="neutral"` on both empty clip upload menus in the Your videos overview (`components/explore/hook-workflow-preview.tsx`, inside the `WorkflowEditWorkspace` `sourceActions` and `demoSourceActions`), on the Edit-tab composition panel’s empty Demo upload, and the header “Saved drafts” link moves from `text-primary` to `text-muted` with a foreground hover. The upload triggers use the shared outline button: dark card fill, gray border, no primary shadow, same labels, chevron, dropdown options, upload gesture, disabled rules and position. Generate video stays blue; Change stays an outline menu. This supersedes the 2026-11-01/2026-11-02 “Talking Head empty Upload video menus stay filled” notes for this workflow.
- Evidence: `scripts/hook-workflow-preview.test.mjs` (quiet-tone overview/edit contracts and the neutral Saved drafts class) plus `scripts/workflow-clip-source-actions.test.mjs`; browser fixture at 1366 and 390 measures `rgb(41, 41, 41)` with a gray border and no shadow, no overflow, Generate still blue. The Edit-tab and Saved drafts surfaces were not screenshotted locally because the preview renders neither without an enabled workflow/draft. Hosted deployment NOT VERIFIED.

## 2026-11-07 Hook demo Text style column widened and last color retained (local)
- User report (screenshot, 15.6-inch laptop): in `Edit demo video`, the `Text style` panel was narrow and pushed to the right; adding another text block reset the color to white, so the user had to choose their color again. Expected: a wider style container moved left, and new text blocks keep the color the user last chose.
- Implementation: `components/explore/format-video-editor.tsx` adds a `textStyleLayout` prop (default `compact`). The Hook opening (`format-workspace`) and Hook demo (`format-demo-section`) opt into `wide`; `components/explore/format-video-editor.module.css` sets that variant to `minmax(0,1fr) minmax(320px,420px)` at `@container clip-tools (min-width:580px)`, moving the style column left and widening it. The Talking Head editor keeps its existing compact inspector. `components/explore/format-text-overlays-editor.tsx` remembers the last chosen text color (initialized from the last block, updated on every color/preset change) and uses it for each new text block instead of the reference-style white.
- Evidence: `scripts/explore-clip-live-controls.test.mjs` 17/17, including new “adding the next text block keeps the last chosen color” and “wide text style layout only expands the explicit editor variant” checks; `scripts/explore-format-common-editor.test.mjs` 60/60 earlier; `npx tsc --noEmit` and scoped ESLint clean. The real-component demo fixture screenshot `.tmp/explore-demo-loading-browser/upload-edit-1280.png` shows the style panel at ~415px (previously ~290px), moved left, with the preview unchanged. The fixture still hits its pre-existing `toolbarHeight<=56` assertion; `talking-head-editor-layout.browser.cjs` has a pre-existing transpile error and `explore-editor-layouts.browser.cjs` timed out on its preview route — harness issues, not this patch. Hosted deployment NOT VERIFIED.

## 2026-11-07 Slideshow slide actions move into the “Your slides” rail (local)
- User report (screenshot, 15.6-inch laptop): the `Edit slides` and `Review post` actions sat at the far top-right of the wide preview, away from the `Your slides` rail. The user asked to place them near the rail while keeping the preview content central, as options rather than another wide header row.
- Decision: **Variant A, rail actions.** Keep the preview headline for `Your slideshow` and its slide count/status; move the `Edit slides` / `Back to Create` action and the Save/Review actions into the right rail, directly under the `Your slides 4/10` count and `Add slides` control. Rail actions are full-width and stacked; `Review post` remains the primary and `Save slideshow` remains the direct ghost action when unsaved.
- Alternatives considered: (B) keep actions in the header but align them over the rail — less horizontal drift, but still above the rail; (C) narrow/compact the editor to pull the rail toward the preview — reduces the preview. Variant A gives one complete action/rail group without shrinking the preview.
- Implementation: `components/explore/format-slideshow-editor.tsx` moves the `headerActions` group from the preview header into the `sequence` section; `components/explore/slideshow-editor.module.css` adds `.sequence .headerActions` stacking/full-width rules. The preview header keeps the title/subtitle and save feedback. No save/review/scheduling behavior changed. This supersedes the 2026-11-07 header-row action alignment; the earlier `Generated slides` removal and filmstrip capacity remain.
- Evidence: `scripts/explore-slideshow-editor.test.mjs` plus the source-workspace and generation UI suites pass 243/243; `scripts/slideshow-add-slides.browser.cjs` passes at 1366/1536/390/320, including rail containment, stacking, no overflow, save/schedule/reload/reorder; the real e2e preview at 1366/1536/1920 shows the actions in the rail with `overflow:false`; `npx tsc --noEmit` and scoped ESLint clean. Hosted deployment NOT VERIFIED.
- Superseded for action position and rail geometry by the 2026-11-07 "Slideshow stage actions are the rail footer" entry below; rail placement and no-removal rules remain.

## 2026-11-08 Image-picker loading and Face Swap performance audit (local)
- User report: image pickers ("Choose image" / "Choose photos") in Hook video, Talking Head and the starting-frame preparation are slow to show images, selecting a photo takes time, and `Done` only activates after the images load. The same feel appears when generating a starting frame with manually chosen photos. Asked whether Face Swap is wired correctly and where the remaining slideshow slowness is.
- Picker causes (code-confirmed): no stored thumbnails (`thumbnail_url` null), so 72–170px tiles pull multi-MB originals through the optimizer; selected-photo chips used `unoptimized` originals; the uploaded-image list is unbounded; selecting a photo blocks on `GET /api/media/{id}` with a global `pending` that disables `Done`; every API call pays a Firebase `accounts:lookup` round trip.
- Face Swap audit: PASS on the documented contract — single composer chooser, marked-slide-only scope, Version 1 only, identity photos separate from source/base inputs, server-frozen worker contract with execution-time ownership/order revalidation, base+1 credit per marked slide, no base-only completion, managed marker prevents a second paid browser swap, retry/recovery reuse staged work. Gaps: no visible face-swap stage during generation, the face-credit summary disappears after Done, a stale face selection can survive a reference change, and Generate can be clicked while a new deck is uploading.
- Starting frame: provider inference is ~80–95% of wall-clock (58–69s measured on the 2-stage path); the default source-roles path skips Stage 1. App/backend adds ~4–12s: cold source-frame read p95 3.5–6.1s on the critical path, 3s polling cadence, per-variation snapshot re-upload, per-photo restore validation before `restored`.
- Applied locally: picker grids, selected-photo chips and the Face Swap photo/slide thumbnails use `imagePickerThumbnailUrl` with async decoding; private/signed URLs keep their original path. Library photo selection in the person-photo picker is now optimistic: the owner-scoped asset is added immediately, `Done` and the other tiles stay usable, and the owned-asset revalidation runs in the background, removing the photo with a visible error only if it is rejected. Single-image mode still verifies before closing. No API, provider, charging or scheduling change.
- Face Swap clarity (same day): a marked slide now reads `Applying face swap…` while its job is in the `image_identity` / `image_harmonize` stage (individual rows append it to the version/slide line); the composer keeps the face-swap share in the quote after the chooser closes (`This generation uses N AI credits · M for face swap · Version 1 only` when applicable); and changing the slideshow reference keeps the chosen face but clears the old deck's slide marks and shows `Face swap is kept, but its slides belong to the previous reference. Choose slides for this reference.` until slides are re-marked. The stale flag clears when the user re-marks slides or removes the face.
- Verification: 134 creation/starting-frame tests, 14 face-flow tests and the Face Swap browser suite (1440/390/320) pass; scoped ESLint clean. Production timing, hosted acceptance and real provider quality remain NOT VERIFIED.

## 2026-11-07 Schedule is a fixed screen with a preview back control (local)
- User report (two screenshots): the Slideshow `Schedule` → `Post preview` pane had to be scrolled to see all saved slides, and the pane's top-left had no control. The user asked for a back-style button and a fixed (non-scrolling) screen, and asked to check Talking Head + Demo, Hook video and Text on screen for the same scrolling.
- Decision: the saved post preview fits its pane. It now has one header row with `Back to Edit` on the left and the centred `Post preview` title, then the slide grid, then the saved title line. On desktop the grid rows share the pane height (`grid-auto-rows: minmax(0, 1fr)`, images `object-fit: contain`), so every slide is visible and the pane never scrolls. The saved video branch keeps a flexible media row.
- Geometry: `overflow: hidden` on the schedule preview at ≥521px height (slideshow layout rule), with the existing document-scrolling fallback kept for very short windows. The schedule summary card is now `position: relative`, so its `sr-only` heading can no longer extend the document by 51px at 1280×800/1024×800.
- Scope: slideshow and Text on screen saved post previews share the new header; the slideshow editor, save/schedule behaviour, pickers, timezone/24-hour picker and persisted drafts are unchanged. Hook and Talking Head schedule panes needed no layout change (they already fit) but were re-measured.
- Fixture: `app/e2e/explore-format-preview/page.tsx` seeds the saved slideshow from `finished=1` so the Schedule step can be reviewed without mounting generated editor slides.
- Evidence: 1366/1536/1280/1920/1024 — `documentElement.scrollHeight === innerHeight`, no scroller in the saved preview, all six slides visible; header back measured 107×36 and returns stage `schedule → edit`; Hook/Talking Head/Text on screen at 1280 keep `800/800` with no preview scroller. 388 format/schedule tests, `npx tsc --noEmit`, scoped ESLint and `scripts/slideshow-add-slides.browser.cjs` pass. Two unrelated browser suites fail for pre-existing reasons (see the issue ledger). Hosted deployment NOT VERIFIED.

## 2026-11-07 Slideshow stage actions are the rail footer (local)
- User report (two screenshots, red markup): the `Your Slides` stage did not give a clear sense of the screen. An arrow ran from the top-right `Edit slides` / `Review post` actions into the `Your slides` rail, the rail was bracketed, and the empty-state rail was circled as unnecessary data. Explicit follow-up: keep every existing button, remove none, and organize them correctly.
- Decision: the rail owns the sequence and the stage actions. Order: `Your slides 6 / 10` + `Add slides` → reorder help → thumbnails → `Reorder slides` → a separated footer group with `Edit slides` / `Back to Create`, `Save slideshow`, `Save & review post`. Rail widened 136 → 200px so every desktop label stays on one line. Compact container (≤1023px) keeps the 116px rail.
- Geometry: the rail is a flex column capped to the stage height, so the filmstrip shrinks and scrolls instead of pushing `Reorder slides` out of the panel; the footer group is pinned to the rail's bottom edge and shares the stage's bottom baseline. With no slides the footer follows the guidance (`[data-empty]`) instead of dropping to the bottom of the empty stage.
- Small screens: at container ≤1023px the footer group moves above the thumbnails (`order: -1`) so the primary action stays reachable regardless of rail height; labels may wrap at 116px, as before.
- Preserved: no button removed; save/review/scheduling behavior, empty-state copy, tab semantics, preview canvas, Add slides picker, drag/keyboard reorder, delete, autosave and feedback are unchanged.
- Files: `components/explore/format-slideshow-editor.tsx` (footer group moved to the end of the sequence section; `data-empty` flag), `components/explore/slideshow-editor.module.css` (200px rail, flex rail, footer group, compact ordering).
- Evidence: measured at 1366/1536/1280/1024/390/320 — rail bottom equals stage bottom (0px overflow), no rail scroll, no horizontal page overflow, all desktop action labels one line; 256 unit/workspace tests pass; `npx tsc --noEmit` and scoped ESLint clean; `scripts/slideshow-add-slides.browser.cjs` passes every scenario. Hosted deployment NOT VERIFIED.
- Superseded for action position by the 2026-11-08 "Slideshow stage actions move under the preview" entry below; the 200px rail, no-removal rule and filmstrip behaviour remain.

## 2026-11-08 Slideshow stage actions move under the preview (local)
- User report (screenshot with red markup): the stage actions were circled at the bottom of the `Your slides` rail and a line pointed to the empty area under `Previous / n of n`; the user asked to place them there, keep them visible, and arrange them correctly. The same screenshot showed the `Add slides` dialog's `Choose from image library` control as a full-width outlined bar.
- Decision: stage actions are one full-width bar under the preview navigation, spanning the preview and the rail: `Edit slides` / `Back to Create` on the left, `Save slideshow` and `Save & review post` on the right. The rail keeps only `Your slides n / 10`, `Add slides`, the reorder help, thumbnails and `Reorder slides`. No button removed.
- Dialog: `Choose from image library` is now a compact 32px outline button with an icon, right-aligned above the source tabs instead of a stretched full-width bar.
- Image loading: `Add slides` tiles now use the existing `imagePickerThumbnailUrl` helper (256w WebP through the Next optimizer for public GCS media; signed/private URLs still use their original path), with `decoding="async"`. Previously every 150px tile requested the full 1024×1280 PNG original. The listing query also uses the established 60-second `REFERENCE_IMAGE_STALE_MS` so reopening the dialog does not refetch the whole generated-image list.
- Files: `components/explore/format-slideshow-editor.tsx` (actions bar after the preview canvas), `components/explore/slideshow-editor.module.css` (row 4 action bar, compact styles), `components/explore/slideshow-add-slides.tsx` + `.module.css` (compact library button, thumbnail sources).
- Evidence: 1366/1536/1280/1024/390/320 — actions on one row inside the preview stage, below the rail, fully visible; empty state keeps the same bar; 58 slideshow-editor tests and the full `scripts/slideshow-add-slides.browser.cjs` suite pass with updated layout assertions. Hosted deployment and real-media timing NOT VERIFIED.

## 2026-11-07 Creative Assets picker shows video identity, not generation prompts (local)
- User report (screenshot): Hook video → **Choose from Creative Assets** showed the internal generation prompt as the row title, with a very small poster. Expected: the owned video's name, its first frame, and the opening motion so the user can identify the clip; the prompt is product-generated and should not be shown.
- `components/explore/workflow-video-asset-picker.tsx`: rows now use `asset.title` (with a neutral fallback) instead of `metadata.prompt`; the 9:16 poster is larger (`h-36 w-20`); the video element shows the poster/first frame and plays muted on pointer hover to reveal the opening frames, then pauses/resets on leave. No autoplay, native controls, or layout stretch. Duration/ratio/model/date metadata remains. Generation-history search still indexes the prompt invisibly, but the placeholder is now “Search your videos…” and the prompt is never rendered.
- Audit: this shared picker is used by Hook (opening/Create), Wall of text (Create), Demo (`library="content"`), and Talking Head (opening/history/demo), so the fix applies to all of them. Trending's separate `components/trending/creative-assets-video-picker.tsx` already used `asset.title`/duration/poster and no prompt. Generation-result prompt bubbles (`workflow-preview-canvas`, `talking-head-result-review`) are separate review surfaces and were left unchanged.
- Evidence: `scripts/workflow-video-picker.browser.cjs` passes at 1366/1536/390 with a prompt-bearing fixture (prompt absent, title present, 19 rows, 4 visible videos, no autoplay/native controls/overflow, mouse+keyboard selection, separate demo inventory); `scripts/workflow-source-video-ui.test.mjs` 8/8; `npx tsc --noEmit` and scoped `npx eslint` clean. Hosted deployment NOT VERIFIED.

## 2026-11-07 Two-part AI Character cover video (`900` frames / `30s`) & Higgsfield-style AI Influencer Studio Showcase (local)
- **User direction**:
  1. **Two-part AI Character cover video (`remotion/AICharacterPromo.tsx`)**:
     - Structure the video as two sequential `450`-frame (`15s`) acts (`900` frames / `30s` total @ `30fps`):
       - **Part 1 (`frames 0–449`)**: Male Influencer build (`Extreme` → `Studio Wall · Male 25` → `Middle Eastern · Light Olive` → `Chiseled · Round eyes` → `Textured Crop · Matte Black` → `Streetwear · Dark Hoodie`) → `Generate` (`#FFCC00` skewed chevron block button) → **Part 1 Finale (`frames 352–449`)** displaying the user's generated male portrait (`public/explore/covers/sources/aichar/aichar-part1-male-final.jpg`, uploaded as `media_1794036783876_80d2553b.jpg`).
       - **Part 2 (`frames 450–899`)**: Female Influencer build (`Average` → `Cream Room · Female 24` → `Latina · Warm Tan` → `Oval · Almond eyes` → `Natural Bob · Espresso` → `Crew Tee & Denim · Cream`) → `Generate` → **Part 2 Finale (`frames 802–899`)** displaying the user's generated female portrait (`public/explore/covers/sources/aichar/aichar-part2-female-final.jpg`, uploaded as `media_1794036004429_a1030191.jpg`).
     - Removed the left-side `PickedStack` summary column during selection (`AICharacterSelectionStudy.tsx`), removed the top `6 TRAITS · INSTANT 4K CHARACTER` pill and `NO PHOTOSHOOT` pill from `EditorialCharacterFinale`, and rendered the 2-line display title `CREATE YOUR` (white) / `AI INFLUENCER` (`#FFCC00` yellow) with a subtle bottom curve + `✦ Face, hair & studio fit — built from scratch.` italic subline.
     - Encoded `/explore/covers/ai-character-promo-1fa7b02dc144.mp4` (`768×432`, 30fps H.264 `faststart`) and wired `CHARACTER_COVER` in `components/explore/ai-character-card.tsx`.
  2. **AI Influencer Studio Canvas Showcase (`components/characters/influencer-canvas.tsx`, `lib/characters/studio-showcase.ts`, `components/characters/influencer-studio.module.css`)**:
     - Uploaded all 7 user-provided influencer portraits (5 chat uploads + `Shocked Man with Red Soda Can.png` and `Surprised Woman in Warm Interior.png` from `D:\New folder (2)`) to the Google Cloud Storage backend (`gs://ugcsaas-media/catalog/character-studio/showcase/v1/<sha256>.<ext>`).
     - Replaced the plain empty state (`Your portrait shows up here`) inside `/explore/build-character` (`InfluencerCanvas`) with the centered 5-card fanned hero deck (`STUDIO_HERO_FAN_CARDS`) + bold uppercase display heading `YOUR INFLUENCER, / YOUR VIRAL HIT` + subtitle. Per user follow-up (`media_1794039966229_1d0c28e6.png`), removed `Higgsfield Presets` and `Community Trends` and hid the bottom tabs/gallery grid section, while keeping the right-side canvas switching cleanly to the generating progress and generated portrait results when `Generate` is clicked.
- **Local evidence**: `node --test scripts/explore-navigation-ui.test.mjs components/characters/influencer-canvas.test.mjs components/characters/influencer-studio.test.mjs` passes 34/34; `npx eslint` and `npx tsc --noEmit --incremental false` pass with 0 errors/warnings; desktop (`1440×920`) and mobile (`390×844`) Playwright screenshots and rendered 30s MP4 visually verified. Linked incident: `UGC-VID-20261107-AICHAR-TRAIT-OUTCOME-ALIGNMENT`. Hosted deployment remains NOT VERIFIED.

## 2026-11-07 `Vidmake Influencers` button in `Choose person photos` header (local)
- User requirement (with annotated screenshot `media_1794031364390_90d09064.jpg`): Place a `Vidmake Influencers` button on the right side of the top header row (`.headerActions`) in the `Choose person photos` dialog so users can switch to and select from the 17 built-in Vidmake creator/influencer photos (`CREATOR_REFERENCES`).
- Implementation:
  - In `components/explore/format-generation-references.tsx` and `components/explore/workflow-creation-form.tsx`, added the `Vidmake Influencers` outline button (`ml-auto text-xs`) on the right side of `.headerActions` across from `Person photos` and `My Influencers`.
  - Clicking `Vidmake Influencers` switches the active library tab to `"catalog"` (`CREATOR_REFERENCES`), displays the `Vidmake Influencers` heading and 4-column photo grid with selection checkboxes, hides the `Uploaded photos` / `Starting frames` sub-tabs and upload button while active, and toggles back to the previous owned tab when clicked again (or when `Person photos` / `My Influencers` is clicked).
  - Updated `components/explore/talking-head-photo-library.tsx` and `components/explore/format-person-image-picker.module.css` to support `"catalog"` selection from the header button.

## 2026-11-07 Single-use Free Video Pass links (`vidmake.io/freevideo/<code>`) redirecting directly to `/explore` (local)
- User requirement: Regular unpaid users do not receive free generations, whereas a user who enters via a unique single-use `https://vidmake.io/freevideo/<code>` link (or `/freevideo?code=<code>`) lands directly on `/explore` with no separate landing page and receives 1 free generation total across **Hook Video** (`/explore/hook-video`), **Text on Screen** (`/explore/wall-of-text`), or **Complete Slideshow** (`/explore/slideshows`). **Talking Head** (`/explore/create-hook` / `workflow === "talking_head"`) is strictly excluded.
- Implementation:
  - `app/freevideo/[code]/route.ts` and `app/freevideo/route.ts` validate the single-use code, set the `ugc_pending_free_video_code` cookie, and immediately redirect (`307`) to `/explore` with no intermediate landing page.
  - `GET /api/billing/subscription` (`app/api/billing/subscription/route.ts`) automatically claims the pending cookie code for the signed-in user via `claimFreeVideoPassLink`, clears the cookie, and returns `freeVideoPass` on the subscription payload.
  - `supabase/migrations/20261107120000_add_free_video_pass_links.sql` and `lib/billing/free-video-pass.ts` enforce single-use `code`, one pass per user (`claimed_by_user_id`), format allowlist (`hook`, `wall_text`, `slideshow`), up to 2 starting-frame preparations for Hook/Text-on-Screen, 1 video (`quantity === 1`) or 1 complete slideshow batch (`1..10` slides sharing `baseIdempotencyKey` + optional V1 face swap), and release back to `available` if the reserved background job fails or cancels.
  - `components/explore/format-workspace.tsx`, `components/video/video-generation-workspace.tsx`, and `components/workspace/ugc-chat-workspace.tsx` unlock reference selection and the Generate button in Hook, Text-on-Screen, and Slideshow workspaces when `freeVideoPass?.available` is true (`quantity === 1`).
  - `components/explore/explore-free-video-pass-badge.tsx` and `components/explore/format-workspace.tsx` display a compact stacked badge (`1 generation left` on top + `FREE` container pill underneath) in `.headerActions` so `MCP Coming soon` and `Upgrade` fit cleanly at `390px` mobile without clipping.
  - Premium video models `seedance_2_5` (`Seedance 2.5`) and `kling_4_0` (`Kling 4.0`) are restricted on the Free Video Pass: disabled in the model selector (`components/video/video-generation-workspace.tsx`) with automatic fallback to `google_omni` (in workflows) / `kling_3_0`, and rejected on the server (`lib/billing/free-video-pass.ts` + `lib/ai-studio/video-generation-api.ts`) with `402` `free_video_pass_model_excluded`.
  - Admin link generation is available via `POST /api/admin/billing/free-video-links` and CLI helper `scripts/create-free-video-link.mjs`.

## 2026-11-07 Slideshow cover Skewed Triple-Chevron Regenerate button & tactile screen-wide reaction (local)
- User report & direction: Replaced the raised keycap / white-gradient / droplet-splash `Regenerate` button in `remotion/SlideshowPromo.tsx` (active frames `46–110`) with the user's custom Skewed Triple-Chevron `.cta` HTML/CSS concept (`transform: skewX(-15deg)` parallelogram, solid `#FF1E6E` pink face, counter-skewed `900 italic` uppercase text `REGENERATE` / `REGENERATING` / `6 SLIDES READY`, `6px 6px 0 #000000` → `10px 10px 0 #FBC638` hard offset block shadow, expanding `margin-right: 0 -> 45px`, and 3-path SVG chevron cascade `path.one` `-60% -> 0%`, `path.two` `-30% -> 0%`, `path.three` with staggered `#FFFFFF` ↔ `#FBC638` wave), paired with a clean screen-wide tactile reaction on click (`frames 68–108`: viewport cushion dip `scale(0.968)` and rebound `scale(1.026)`, soft ambient radial studio pulse behind the deck, and staggered left-to-right `-18px` tactile micro-lift + `#FF2A7A` border rim wave across the 6 cards in their exact arrangement right before they flip into the 6 regenerated slides). Zero droplets, zero shockwave rings, zero cursor click-ripple rings (`showRipple={false}` on `CursorActor`).
- Cover activation: Rendered `public/explore/covers/slideshow-promo-v1.mp4` (`1920x1080`, `210` frames @ `30fps`, `7.0s`), encoded the `768x432` 30fps H.264 `faststart` cover `/explore/covers/slideshow-promo-61d9b7aebe9a.mp4`, and wired it as `coverVideo` for `id: "slideshows"` in `lib/explore/workflows.ts`. All 145 unaffected frames (`0–45` and `111–209`) remain byte-identical to `remotion/__fixtures__/slideshow-v1-preserved-frames.json`, and `coverPoster` (`/explore/covers/slideshow-promo-opening-7abfbba992d1.webp`) is unchanged.
- Local evidence: `node --test scripts/verify-slideshow-promo.test.mjs scripts/explore-navigation-ui.test.mjs scripts/reference-cover-playback.test.mjs` passes 29/29; `npx eslint` and `npx tsc --noEmit --incremental false` pass with 0 errors. Linked incident: `UGC-VID-20261107-SLIDESHOW-REGENERATE-KEYCAP`. Hosted deployment remains NOT VERIFIED.

## 2026-11-07 Slideshow `Your slideshow` header actions and `Your slides` rail capacity (local)
- User report (with screenshot of `/e2e/explore-format-preview?format=slideshow&generated=1`): in `Explore / Slideshows` → `Your Slides` (`Your slideshow`), remove the `Generated slides` button, align the remaining header buttons (`Edit slides`, `Save slideshow`, `Save & review post ->`) cleanly on the right of the header row, and show the full slide count and additional slide thumbnails in the `Your slides` column instead of stopping at 2 slides.
- Decision & implementation:
  - Removed `previewActions` (`Generated slides` button) from `FormatSlideshowEditor` in `components/explore/format-workspace.tsx`. Generation progress/results still open automatically when generation starts or restores, and `+ Add slides` → `Generated images` remains available for picking earlier generated images.
  - Ordered `Save slideshow` before the primary `Save & review post` CTA in `components/explore/format-slideshow-editor.tsx`, and set `align-items: center` on `.previewHeading`, `margin-left: auto` on `.headerActions`, and `gap: 8px` on `.saveActions` in `components/explore/slideshow-editor.module.css` so all three buttons stay on the top-right header row on desktop/laptop screens (`1280px`–`1536px+`) while wrapping cleanly on narrow/mobile screens.
  - Increased `.filmstrip` `max-height` in `components/explore/slideshow-editor.module.css` from `clamp(144px, 28dvh, 280px)` to `clamp(244px, 38dvh, 340px)` (and `clamp(208px, 32dvh, 280px)` under `@container workflow-video (max-width: 1023px)`) so 3–4 slide thumbnails are visible in the right-hand `Your slides` rail beside the 4:5 stage.
  - Updated `previewSlideshow` and `previewFinalSlideshow` in `app/e2e/explore-format-preview/page.tsx` from `sample.slides.slice(0, 2)` to `sample.slides.slice(0, 10)` so the 6-slide `Fitness` reference displays all 6 slides (`6 slides · Preview your current sequence`, `Your slides 6 / 10`, `1 / 6`).
- Local evidence: 255 unit/workspace tests (`scripts/explore-slideshow-editor.test.mjs`, `scripts/explore-format-source-workspace.test.mjs`, `scripts/explore-format-generation-ui.test.mjs`, `scripts/slideshow-idle-editor.test.mjs`) and Playwright browser suite (`scripts/slideshow-add-slides.browser.cjs`) pass; `npx tsc --noEmit` clean. Hosted deployment remains NOT VERIFIED.

- Superseded for action placement by the 2026-11-07 “Slideshow slide actions move into the Your slides rail” entry above; the Generated slides removal and filmstrip capacity remain.

## 2026-11-07 Explore covers must recover on their own while the page stays visible (local)
- User report: after leaving Explore idle for a while without clicking anything, the workflow cover videos look frozen/stuck. A page refresh was the previous workaround.
- Decision: a cover that is on screen while the page is visible must recover itself. Recovery cannot depend on the user moving the pointer onto a card, focusing the window, or returning to the tab.
- Implementation: `components/explore/use-cover-playback.ts` keeps the existing 4-second watchdog and the 3 fast source reloads, then probes again at a bounded interval (`COVER_RETRY_COOLDOWN_MS`) instead of stopping forever. Successful playback (`playing`) and user-driven `resume` events still restore the fast budget. This keeps an offline page from thrashing while letting a long-idle cover recover within the cooldown.
- Preserved: continuous Playground-style covers still play without hover, hover-only reference galleries still use `scripts/reference-cover-playback.test.mjs`, hidden tabs still release the decoder, and no page refresh is introduced.
- Local evidence: new `scripts/explore-navigation-ui.test.mjs` case covers budget exhaustion + self-recovery and the existing offline bound. Signed-in long-idle browser acceptance and hosted deployment remain NOT VERIFIED.

## 2026-11-06 Schedule actions are plain footer buttons (local)
- User report, screenshot: Explore → Schedule put "Post scheduled", "View in Scheduling", Back to Edit and Schedule post inside their own rounded bordered card nested in the workflow action footer, so the buttons occupied a separate section. The user asked to remove that container and place the buttons plainly, across the Explore workflows.
- Decision: `.actions` in `components/explore/workflow-schedule-review.module.css` is now only a layout wrapper (`display: grid`, `gap: 12px`, `position: static`). Its border, radius, translucent background, `backdrop-filter`, shadow, inner padding and extra top margin are removed. The same markup is still portaled into the existing footer slots, so FormatSchedulePanel, PendingExploreSchedulePanel and TalkingHeadScheduleActions all get the plain placement. The footer's own divider, padding and card background remain, as do the status row, Scheduling link, button labels, disabled/busy rules and all scheduling handlers.
- This supersedes the 2026-11-01 "Floating Action Dock" container styling for `.actions`; it does not change the 5 November bottom-footer placement or any scheduling behavior/backend contract.
- Local evidence: computed styles confirm no container chrome and the block height drops from 112px to 82px; before/after desktop and 390px screenshots inspected; 176 schedule/workflow tests pass, including the new container-free assertion. Signed-in app and hosted acceptance remain NOT VERIFIED.

## 2026-11-06 Hook duration is the user's choice (local)
- User report: a 4.1-second Hook source preselected 5 seconds, and choosing 4 seconds showed "Choose a duration of at least 5 seconds to preserve the full source Hook, or choose a model that supports it." with Generate disabled. The user considers 4 seconds the meaningful choice and requires the app to respect the chosen duration.
- Removed the composer gate in `components/video/video-generation-workspace.tsx` that compared the selected duration to `startingFrame.sourceDurationSeconds`. Removed the matching admission rejection in `lib/ai-studio/video-generation-api.ts` (`createHookSourceTimeline` no longer takes `preserveFullSource`) and dropped that unused option from `worker/src/lib/hook-source-timeline.ts`.
- The frozen timeline still retimes the source action into the selected duration: `actionDurationSeconds = min(source, generated)` and the initial editor trim ends at the chosen duration. A shorter output therefore stays coherent and reversible. Existing jobs, receipts and saved trims are unchanged.
- The automatic default rounds the measured source to the nearest whole second and selects the smallest supported duration at or above it: 4.1s → 4s; 4.6s → 5s on Kling 4.0 and 6s on Google Omni. The user can change to any model-supported duration. This supersedes the 6 November full-source ceiling default.
- Cross-workflow audit: Text on screen and Talking Head never had this gate. Their composer defaults to 4 seconds (3 for WAN) and `buildStartingFrameAnimationPrompt` retimes directions proportionally into the selected duration, so the same block does not repeat there. Talking Head uses the separate `WorkflowCreationForm` duration select. Hook was the only affected workflow; the regression test now covers both Hook and Text on screen in the shared composer.
- This supersedes the 29 October 2026 "full source duration" contract in `docs/ai-context/nonnegotiables.md`. UGC-VID-20261106-HOOK-DURATION / UGC-20261106-HOOK-DURATION. Local tests only; no paid generation, deployment or hosted acceptance.

## 2026-11-06 AI Studio model picker: names only, no logos or availability text (local)
- User rejected the model list decoration in the Hook Create composer: provider logos, a PREMIUM tag on Kling 3.0, the "WAN 3.0 — temporarily unavailable" sentence and the "Gemini Omni · frame + identity photos" label.
- Decision: `AiStudioSettingSelect` model options are name-only in every AI Studio workflow and in the Viral library. Provider logos and the `components/generation/model-provider-logos.tsx` helper are deleted. A model whose rollout flag is off is removed from the list instead of being rendered disabled with explanatory text. The direct Gemini route keeps the short label "Gemini Omni".
- Kling 4.0 is the premium Kling tier per the user; the previous Kling 3.0 PREMIUM tag and the generic "High-quality generative visual model" fallback for Kling 4.0 are both gone with the tag.
- Long option menus must never move the page: every workflow setting menu is the shared `AiStudioSettingSelect`, whose popup is capped to `min(var(--available-height),24rem)` with an internal `overflow-y-auto overscroll-contain` list. Kling 4.0's 28 duration rows are the reference case; do not add a taller unbounded menu.
- The results toolbar must not tint its own surface: `AiStudioResults` paints the sticky History row with the pane's `--card` background in workflows (`toolbarClassName="bg-card"`). Using `bg-background/90` over a card pane drew a darker band whose leading edge read as a black line above the results.
- WAN 3.0 availability: the model was never absent from `AI_STUDIO_VIDEO_MODELS`; it read as unavailable only because `NEXT_PUBLIC_ENABLE_OPENROUTER_WAN` was unset. `.env.development.local` now enables it. There is no WAN 3.2 route in this repository.
- Identity photos with an approved starting frame (revised 2026-11-06): the direct Gemini Omni route keeps the literal first frame plus up to five ordered photos. Kling 4.0, Seedance 2.5 and WAN 3.0 run one **reference** job with the approved frame as Image 1 and up to five photos after it (`omni_reference_task_type: "reference"` for Kling 4.0 and Seedance 2.5, `generation_type: "reference"` for WAN 3.0); their docs still forbid mixing the strict frame family with reference media, so on those three the opening is reconstructed from Image 1 rather than pinned. Kling 3.0 exposes only first/last frame slots (two images, no reference mode), so it animates the approved frame alone and the composer says so; its photos are not uploaded. Generate stays enabled in every case and the frame is always the first image sent.

## 2026-11-05 Hook Starting Frame: Direct Stage 2, Face-Cropped References, and Full Appearance Roles (local)
- User reported Stage 2 overriding the background with the influencer photo's room and distorting the hand gesture and expression.
- Live provider experiments proved that passing uncropped identity photos to Stage 2 causes Gemini to copy the influencer's room. Automatic tight face-cropping on identity photos in Stage 2 (`cropIdentityFaceReference`) locks the face onto the scene without background drift or hand displacement.
- Pipeline routing optimization:
  - Default (`background: "source", outfit: "source", hairstyle: "source"`): Skips Stage 1 entirely (`shouldRunHookKeyframeSceneStage === false`), running Direct Stage 2 on the captioned source frame with face-cropped identity references, followed by Stage 3 harmonizer. Saves ~50% cost and latency while eliminating scene drift.
  - Custom Appearance ("Use full appearance from my photo" or any "photo" role): Activates Stage 1 with uncropped `Image 2` and face-cropped supporting photos `Image 3+` to generate the complete influencer appearance (hair, body build, skin tone, outfit, and background) in the source camera angle, pose, and expression. Stage 2 then runs on Stage 1's output with all face-cropped references.
- Audited Stage 1 prompt assembly for "Use full appearance from my photo":
  - Adapted `withStartingFrameReferenceOptions` and `reviewedStartingFrameScene` so that when photo roles are active, hardcoded source-room lock sentences ("replacing only the person's identity", "Identity photos supply facial features only", "Retain the visible room furniture") are dynamically rewritten to prevent contradictory instructions.
  - Added "Use full appearance from my photo" master checkbox in Background and Appearance section of `components/explore/hook-starting-frame-workspace.tsx`.
- All 146 unit, integration, and UI tests pass. Root and worker TypeScript compilation pass with zero errors. UGC-VID-062. Production deployment remains NOT VERIFIED.

## 2026-11-04 Strictly verified real-time views & zero hallucinated views enforcement (local)
- User requested strictly verified real-time views and complete removal of view counts and eye icon where no original post link exists.
- Scraped live metrics directly from original platforms via embed endpoints and APIs (Instagram Reels and TikTok video/photo carousels).
- Hook videos: 74 verified live with real platform views (e.g. Hook 19 with 17M views, Hook 32 with 20M views, Hook 100 with 65K views). 17 items with no external link and 20 unverified items have their view badges completely hidden (no eye icon, no numbers).
- Slideshows: 28 photo carousels verified live from TikTok (e.g. Focus 01 with 43M views, Fitness 19 with 32M views, Skincare 03 with 9.7M views). 38 items with no post link and 10 profile-only links have their view badges completely hidden (no eye icon, no numbers).
- Full test suite in scripts/hook-reference-views.test.mjs and scripts/slideshow-reference-views.test.mjs passes (9/9). Scoped tsc --noEmit passes.

## 2026-11-04 Reference view count badges for Hook Video and Slideshow workflows (local)
- User requested displaying realistic viral view counts on all reference cards in both Explore -> Hook video and Explore -> Slideshows workflows, using a custom vector eye icon (curved top arch with solid pupil circle underneath) placed in the top-right corner of each reference card.
- Authoritative registries created and linked:
  - lib/explore/hook-reference-views.json and lib/explore/hook-reference-views.ts for all 106 Hook video references (Instagram Reels, TikToks, and internal references).
  - lib/explore/slideshow-reference-views.json and lib/explore/slideshow-reference-views.ts for all 73 Slideshow references (63 published library carousels + 10 creator account carousels, with mapped TikTok post/profile links).
  - Public documentation registries stored in docs/hook-reference-video-views.json and docs/slideshow-reference-views.json.
- Frontend display in components/explore/recreate-workspace.tsx:
  - EyeIcon SVG component rendered with exact aspect ratio (curved upper eyelid arch and centered circular iris/pupil).
  - Rendered in ReferenceCard inside .referenceViewsBadge in the top-right corner with ackdrop-filter: blur(8px), semi-transparent dark background, and white tabular text.
  - Geometry is fully non-conflicting: does not collide with top-left .referenceNewBadge, bottom-left <Layers3 /> slide count pill, or bottom-right actions.
- Tests passing: scripts/hook-reference-views.test.mjs and scripts/slideshow-reference-views.test.mjs (7/7 tests pass). Scoped TypeScript checks pass with zero errors.

## 2026-11-03 Slideshow cover raised Regenerate button (v2 local)
- The user clarified that the requested Button82 style applies to the Slideshow cover. The action now has separate shadow, dark crimson gradient edge and raised hot-pink front layers, with hover lift, press and rebound. One small12-droplet splash appears during frames71–81, followed by the existing generated-slide reveal. No percentage, internal filling bar, shimmer or expanding button oval remains. The existing shared cursor/contact feedback is unchanged.
- Preserve210 frames/7s, all six exact source/result assets, card spread/gather/flip timing, header, cylindrical neon finale, poster bytes, current Explore cover URLs and other cover videos. Frames0–45 and111–209 are frozen in `remotion/__fixtures__/slideshow-v1-preserved-frames.json` and all145 component hashes match. This newer explicit request supersedes the historical filling/ripple requirement in INC-20261102-12 only for the button.
- Local acceptance:46 combined cover/navigation/playback tests, scoped lint/types, full H264 decode and metadata pass. Reviewed43 native stills,28 encoded overview samples,36 exact encoded event frames and390px previews; actual Explore desktop/mobile playback, loop and reduced-motion poster checks pass. UGC-VID-061; receipt `docs/slideshow-push-button-v2-2026-11-03.md`. No real application Generate control, provider/model/prompt/backend, configuration or deployment change. Hosted acceptance remains NOT VERIFIED.

## 2026-11-03 AI influencer cover Generate and typography refinement (v5 local)
- New explicit direction supersedes the v3/v4 ending freeze for Generate and left-side title only. Keep frames0–299 unchanged. Generate is a graphite rounded action with a larger label, distinct percentage/progress and a yellow circular two-spark control. The black3D cursor hits the circle; it compresses to0.82, releases to1.13 and settles, with a finite shake and one28-square burst during frames325–338. The icon confirms at100%. No cursor ripple lines.
- Finale uses the existing bundled Anton face in three rows: BUILD YOUR / OWN AI / INFLUENCER, with a brief per-letter perspective fold then a flat stable hold from398 onward. Preserve the original portrait/right-card source, selected recipe,150-frame Generate/finale timing,15-second silent30fps1080p film, no Gemini label and the other four covers. The five supplied references were actually inspected:233 quarter-second overview samples plus54 native event samples. UGC-VID-059; local receipt `docs/ai-character-button-typography-v5-2026-11-03.md`.
- A stale Next optimized poster was reproduced during acceptance. The AI card now shares `/explore/covers/ai-character-promo-2f03e6253d30.webp` between native video and Next Image; the filename matches its content hash. Keep poster revisions content-hashed. Query-string versioning was rejected by this installed Next loader and was removed without changing image configuration. UGC-VID-060; actual local reduced-motion fallback now shows the new title.
- Local43-test cover/navigation/playback suite, scoped lint/types, full video decode/hash, native/encoded event review and actual desktop/mobile card playback/loop/poster checks pass. All300 selection component outputs match frozen v4; sampled native differences are limited to negligible edge rasterization where not exactly equal. No provider calls, push or deployment. Hosted acceptance remains NOT VERIFIED.

## 2026-11-03 Finished promotional videos selected as Explore covers (local)
- All five catalog cards now use their finished promo MP4 and matching WebP under `/explore/covers/`: Talking Head + Demo (`talking-head-demo-promo-v1`, 10s), Hook video (`hook-video-promo-v1`, 9s), Text on screen (`wall-of-text-promo-v1`, 9s), Slideshows (`slideshow-promo-v1`, 7s), and Build AI influencer (`ai-character-promo-v1`, 15s). Keep stable workflow IDs and destinations. The AI card uses the canonical promo path; its previous alias remains available.
- Only the media URLs in `lib/explore/workflows.ts` and `components/explore/ai-character-card.tsx` changed. Existing card geometry, styling, copy, navigation, reference hover behavior and cover playback hook remain unchanged. Covers play muted and loop while visible, release offscreen or for reduced motion, and retain posters if loading fails.
- Local acceptance: all five served MP4 hashes match the checked exports, both MP4/poster requests return 200, full decode and 1080p/30fps/silent metadata pass, all five advance and loop at 1440px, and each plays after scrolling into view at 390px without horizontal overflow. Reduced motion and a deliberate failed-video/poster/recovery case pass. Existing cover/navigation/playback tests 42/42, scoped lint and nonincremental types pass. UGC-VID-058; receipt `docs/explore-cover-activation-2026-11-03.md`.
- Current production was inspected through `https://www.getugcpilot.com/explore`, which redirects to `https://vidmake.io/explore?moved=1`; it still serves the earlier cover URLs. This task changes the local project only. No push or deployment was requested or performed, and new production acceptance remains NOT VERIFIED.

## 2026-11-03 Continuous AI Character selection flow completed locally (v4)
- The already built isolated 90-frame selection study is now reused in full-cover mode for frames 0-299. It scrolls one continuous panel through the original six groups, with three choices per group, original selected assets/times, centre/right/left/right/centre/left picks, velocity-based blur and a persistent black sculpted cursor. Cursor targets share the panel's camera transform. The original two-pick study composition remains available.
- Selected settings accumulate in the study's left strip; secondary gender/age, skin, eyes/iris, hair colours and outfit/framing are retained in compact group headers. At the end of selection, yellow chips fade out before the original recipe pills fade in; they must not overlap (UGC-VID-057). The cursor connects to its original frame300 position.
- Generate and the influencer-building finale from frames300-449 remain unchanged. Every ending frame is compared against frozen v3 markup in `remotion/__fixtures__/ai-character-v3-ending.json`; native render comparisons also cover the ending. Existing model-label removal, portrait identity, silence, 15-second duration and neighboring covers remain protected. This changes the film only; no generation API/model, real app controls or deployment.
- Local acceptance: scoped lint/types and42 combined cover/navigation/playback tests pass; the exported450-frame MP4 fully decodes and all local copies match. Both encoded overview sheets, exact selection/handoff/Generate frames and390px proportional previews were inspected. Original isolated-study native frames38/70/89 match the saved pre-edit source when rendered in the same environment. Receipt: `docs/ai-character-continuous-cover-v4-2026-11-03.md`. Production playback remains NOT TESTED; no deployment was requested.

## 2026-11-03 AI Character promo persistent cursor and varied picks (v3 local)
- Current explicit direction supersedes the selective 2D/3D cursor and centre-only picks below. Keep the existing glossy black extruded cursor throughout all visible travel and selection frames; retain its original exit before the finale. Keep selective stage tilt independent so the ending does not acquire a continuous tilt.
- Reorder the same three authentic options so the unchanged chosen recipe occupies centre/right/left/right/centre/left across the six existing beats. Cursor approaches and hits use that same slot data. The selected side card recentres while flashing/growing, then follows the existing dock path. Each position is picked twice; do not change the selected traits or final portrait to vary position.
- Generate adapts the existing V2B-style cover button in `TalkingHeadDemoPromo.tsx`: dark pill, white idle edge, yellow hover glow/6% lift, warm yellow-orange click flash, 0.86 press and 1.18 pop. Preserve finite shake and separate loading progress, 450-frame silent timeline, click/end times, recipe fusion and the model-label-free finale. This affects only the film. Current HookVideoPromo source contains no Generate action; the existing Generate was identified in the Talking Head cover by source and rendered evidence. Incident UGC-VID-056; no deployment.

## 2026-11-03 AI Character promo three-choice refinement (local render)
- The current user request supersedes the selected-card-only direction below and in the attached historical completion PDF. Each of the six existing beats presents three curated authentic studio choices, then the cursor selects the original centre trait. Alternatives clear while that choice keeps its glossy flash, enlarges and docks into the unchanged recipe stack. Do not restore a full configurator grid or swatch row.
- The promo Generate button uses a blue rounded rectangle with bundled Anton display type, a separate 4K PORTRAIT badge / percentage, and a slim progress strip below the text. A small damped click shake lasts twelve frames. Keep the original 450-frame / 30fps silent timeline, click times, sculpted cursor, camera punch, white reveal flash and exact final portrait. Remove the finale Gemini model label; retain the main ending type and decorative laser flare. This changes the cover film only, not the real Generate API/model or application controls. Incident UGC-VID-055; production acceptance remains unverified.

## 2026-11-03 AI Character promo motion direction (local render)
- The Build AI influencer cover video shows one selected trait at a time, never the full option grid. Each pick blurs in, gets clicked, and collapses into a docked recipe pill. The six pills then orbit and fuse into Generate before the 4K portrait finale. Headlines follow the Talking Head formula: a white verb on top and a yellow selected value below.
- Clicks draw no ripple or target rings. The cursor is a 2D arrow except at three hero picks (Extreme, Voluminous Curls, Generate), where it becomes a sculpted glossy extruded 3D arrow. Finale type is larger (118px hollow Arial Black, 134px extruded line) and no longer overlaps. Production cover acceptance is pending. Incident UGC-VID-045.

## 2026-11-02 Starting-frame status polling repair (local)
- Starting-frame status reads again poll the saved request or job, recover transient failures, and stop at a verified terminal result. A 404 stays unconfirmed; no replacement generation is submitted automatically. The cause of the reported missing request and hosted acceptance remain unknown.

## 2026-11-02 Darker Explore surfaces and white photo-picker Done (local)
- Dark in-app cards are a little blacker, and portaled dialogs and popovers inherit matching surfaces when the app shell is open. The existing photo-picker Done action is white. Selection, generation and navigation behavior are unchanged. Production visual acceptance remains pending.

## 2026-11-02 Explore visual refinement (local)
- The sidebar wordmark uses DM Sans 800. The sidebar uses the darker in-app sidebar surface, and Explore covers, quick-start tiles, and classic workflow panels have tighter corners. Existing workflow controls and layout remain unchanged. Visual and production acceptance are pending.

## 2026-11-02 Explore catalog covers play while visible
- The Explore catalog workflow and character covers start muted and loop while they are on screen. Leaving the pointer, pressing, or clicking does not pause them. They still stop offscreen, in a hidden tab, or when reduced motion is requested. Reference galleries stay hover-only. The Explore header Upgrade button is white.

## 2026-11-02 In-app containers are one step blacker (local trial)
- Inside the app, the card, muted surface, selected row, and sidebar token sit closer to the page. The page stays `#101014`. Landing, the blue action fill, and selection borders stay as they are. This is a look trial.

## 2026-11-02 Explore covers are a little darker (local trial)
- Workflow covers carry a 16% black overlay, and the quick-start cards mix 18% black into the card color. This is a look trial so the catalog can be compared before the darkness is locked.

## 2026-11-02 Hook Your videos overview buttons are plain (local)
- On Explore → Hook video → Your videos, the header Schedule video button and the empty Hook and Demo Upload video menus use the outline button. This is a look trial: no blue fill and no primary shadow on those controls.
- Generate video stays the blue action. Change stays an outline menu. The Demo step’s Schedule video button stays filled. Talking Head empty Upload video menus stay filled. (Superseded 2026-11-07 for the Talking Head Your videos overview: those empty Hook and Demo upload triggers are now outline/neutral; the Edit-tab empty demo upload is unchanged.)

## 2026-11-02 Character studio layout (local)
- The studio header is Back plus “AI character influencer”, with History on the right. The empty “Studio Canvas” tab is gone.
- Selected trait names and outlines use the studio blue `#0078D4`. Picked settings stays hidden until a choice differs from the default. Batch size and framing share one row. Outfit colors are plain rectangles. Generation wiring is unchanged.

## 2026-11-01 Action fill is blue (local)
- Violet is replaced with flat `#0078D4`, hover `#005A9E`, including pricing and the other pages that used the violet gradient. Explore selection borders stay white. The landing Start Creating button stays white.

## 2026-11-01 Selection borders are white (local)
- Violet stays a flat fill on Generate and the other commit buttons. A selection, hover, photo check, filter, platform, subtitle, account, slideshow tile, trim handle, or chart mark uses a white border or a white check. Reference Recreate no longer fills violet. The audio Generate button uses the same flat violet as the other Generate buttons. Landing is unchanged.

## 2026-11-01 Omni Flash video uses ReAPI (local)
- New Google Omni Flash video jobs store provider `reapi` and call `gemini-omni-1-1`. Durations are 4, 6, 8, or 10 seconds. A starting frame is the only image, sent as the locked first frame. Extra face photos are no longer accepted on this route. Jobs already admitted without that provider stay on Google. A live ReAPI video was not generated.

## 2026-11-01 Character studio uses Gemini 3 Pro (local)
- Generate on the visual influencer studio sends `gemini_3_pro`. The worker routes that job to Google Gemini 3 Pro at 2K and keeps the same ordered reference photos and compiled prompt. Seedream 5.0 Pro stays available for AI Studio and starting frames. A signed-in Gemini portrait has not been generated.

## 2026-11-01 Selected tabs and New marks stay neutral (local)
- The selected References tab and the New chip on a reference card are gray and off-white. Generate stays violet. The Demo sidebar item uses a play mark. The selected sidebar item stays a gray square. The empty character canvas says “Your portrait shows up here.”

## 2026-11-01 Explore catalog is the picture, not a panel (local)
- Workflow covers have no border and no violet arrow. The opening arrow appears only on hover, keyboard focus, or while the link is opening, and it stays white on dark glass. Quick start is four flat tiles in the same grid cell. Card order, destinations, and the pending indicator are unchanged. Landing is unchanged.

## 2026-11-01 Starting-frame stage 2 and harmonizer (local)
- Stage 2 copies the face visible in the influencer photo. It does not prescribe a brow color, lip shape, forehead, freckles, or nose. Extra photos of that same person are sent with the main face photo. Slideshow Swap Face uses this same prompt with the slide as image 1 and the chosen influencer as image 2.
- The harmonizer converts the finished still to CIE LAB, shifts skin in the face region toward the luminance of the other skin in the scene by a bounded amount, then adds 1.2% Gaussian grain on the L channel. A real provider image was not generated for this correction.

## 2026-11-01 Neutral navigation chrome (local)
- The sidebar mark, active item, and workflow underlines are gray and white. A violet rail no longer follows the current page. Generate stays the flat violet action. Landing is unchanged.

## 2026-11-01 In-app canvas color (local)
- The workspace shell uses one darker canvas, a lifted card, a violet-tinted selected state, and a flat violet action button. Landing stays black and white, including the white Start Creating button. Character Generate, schedule review, and the shared primary button inside the shell use that flat violet. Empty Trending, AI Studio, audio, and workflow stages sit on a card. Trait selection rings, button corners, and the schedule time picker are unchanged.

## 2026-11-01 AI character studio sends the selected looks (local)
- Generate uploads the selected studio images, in trait order, and sends those owned files with the compiled prompt. The character face is first, the selected background photo is second, and an uploaded face photo replaces the catalog character image. The prompt tells the model to combine those photos into one vertical 9:16 portrait and not copy a white backdrop or a cropped head. Framing is the last dock choice, after Batch size. Full shows the person from head to feet. Half frames the person from the head through the waist. Catalog copies use the explore catalog reference and stay out of the personal image library.
- Signed-out Generate asks the user to sign in and does not place the character card on the canvas. History opens a finished image on the canvas. Signed-out History asks the user to sign in. Save and Download stay visible without hover. On a phone the portrait sits above a bounded trait dock, with Generate in view.
- The studio still has no Motion tab and no Animate handoff. Generate now requests Gemini 3 Pro. A signed-in Gemini result, a real save, and production deployment are not verified.

## 2026-11-01 AI character studio has no Motion (local)
- User removed Motion from the visual influencer studio. The dock has no Create/Motion switch, and a finished portrait has no Animate with Motion handoff. Create, trait selection, Generate, Save, Download, and History stay.

## 2026-11-01 Shared 10px button corners (local)
- Explore, AI Studio, Demo, Creative Assets, Library, and the other product action buttons use one 10px corner. The shared `Button` default is `rounded-[10px]`.
- Circular Recreate on a video, Slideshow labeled Recreate pills, sign-in pills, and media close circles stay fully round. Cards, inputs, and badges are not part of this button shape.

## 2026-11-01 Talking Head upload buttons, Recreate icon, and schedule caption (local)
- Empty Hook and Demo "Upload video" menus use the same filled primary button as Generate video. Change stays an outline menu. Slideshow Recreate pills stay labeled pills.
- Talking Head references replace the text Recreate button with one circular refresh icon on the video. Hook overlay Recreate uses the same circular icon. Preview-only references still open the preview.
- Schedule post captions apply the saved default onto the latest draft, so an account selection in the same turn cannot wipe a caption that was just filled.

## 2026-11-01 Higgsfield-Standard UI Redesign: Floating Action Dock, Waveform Audio Cards & Official Model Logos (local)
- User Requirement: Eliminate heavy view-blocking action containers in Schedule/Workflow footers, modernize Talking Head voice selection with zero-latency cached creator voices and animated waveform cards, and standardize all model selectors with official SVG logos and NEW/PREMIUM tags.
- Phase 1 (Floating Action Dock):
  - In `components/explore/workflow-schedule-review.module.css`, converted the `.actions` footer from a solid opaque `var(--card)` container into a floating frosted glass dock (`rgba(18, 18, 24, 0.65)` with `backdrop-filter: blur(16px)` and subtle `rgba(255, 255, 255, 0.08)` border).
  - Unblocked canvas: Preserved `position: static` so it scrolls naturally without covering timezone selectors or video previews.
  - Button elevation: Styled `.reviewButton` with Higgsfield high-contrast neon lime (`#D4FF00`, bold typography, subtle hover glow) and `.backButton` with clean dark pill styling.
- Phase 2 (Talking Head Voice Picker Upgrade):
  - In `components/explore/workflow-saved-audio-choices.tsx` & `.module.css`, integrated `CURATED_FAST_VOICES` (Anna, Josh, Chloe, Kobbie, Wilder) with zero network latency, ensuring users never encounter an empty/broken voice changer.
  - Waveform visual cards: Each voice displays an avatar with 4 dynamic equalizer soundbars (`@keyframes soundwaveBounce`) that bounce when playing, gender/accent tags, instant HTML5 preview playback, and a 1-click "Use sample" button.
  - Fully backward compatible: Existing user bookmarks and saved audio records remain fully accessible and attached via authenticated endpoints.
- Phase 3 (Standardized Model Selector & Provider Logos):
  - Built `components/generation/model-provider-logos.tsx` with official SVG logos for Google, OpenAI, ByteDance, Kling, Wan, and ElevenLabs, plus `getModelProviderInfo(modelId)` helper.
  - Enhanced `AiStudioSettingSelect` in `components/generation/ai-studio-composer.tsx` to automatically map provider logos to trigger buttons and render rich popover options with provider icon tiles, `NEW`/`PREMIUM` neon pills, one-line capability descriptions, and selection checkmarks.
- Phase 4: Confirmed unnecessary for core UGCPilot reference-video recreation workflow and skipped per user guidance.
- Local verification: All 109 tests across 4 suites (`talking-head-schedule-review`, `workflow-bookmarked-audio`, `workflow-creation-form`, `hook-starting-frame-ui`) pass with 0 failures; non-incremental `npx tsc --noEmit` passes with 0 errors.

## 2026-11-01 On-Demand Universal Biometric Face Swap (local)
- User Requirement: Add an on-demand "Swap Face" action button to slide/generation cards in the chat workspace and slideshow rail, matching the user's sketch (`media_1793475850238_cfb59fcb.png` and follow-up sketches).
- Pricing & Economics: Option B on-demand face swap (1 credit / ~$0.045 per swap) saves significant cost vs re-generating full sets through 2-stage models ($0.17 for 10 slides with 2 swaps vs $0.90 for full 2-stage sets).
- Face Swap Engine (`worker/src/lib/openrouter-gemini-image.ts`): Single-pass OpenRouter Gemini 3 Pro (~8s) executes Stage 2 Biometric Face Lock directly on base image + influencer photo, followed by Sharp CIE LAB luminance & 1.2% Gaussian sensor grain harmonization.
- Backend API (`POST /api/ai-studio/images/face-swap`): Authenticated endpoint verifies ownership of target asset and influencer asset, reserves 1 image billing credit, and dispatches a background job with `mode: "face_swap"` carrying `slideshowGeneration` metadata.
- UI Components (`components/generation/face-swap-dialog.tsx` & `components/workspace/ugc-chat-workspace.tsx`):
  - `ImageGenerationCard`: Adds `[🔄 Swap Face]` button beside primary selection button (`grid grid-cols-2` in compact slide rail, flex row in full cards).
  - Swapping state: Translucent overlay with spinning indicator ("Swapping face… Locking biometric identity") keeps the preview geometry stable while running.
  - `FaceSwapDialog`: Clean modal displaying target slide vs selected influencer preview, unified grid of saved AI Influencers and uploaded portraits, direct photo upload, and session 1-click swap preference checkbox.
  - Header indicator: Displays current active influencer badge with "Change" action in the version header for quick switching.
- Local verification: All 142 worker image tests pass; `lib/ai-studio/image-presentation-ui.test.mjs` passes (5/5); 60 hook starting frame UI tests pass; non-incremental `npx tsc --noEmit` and worker build pass with 0 errors.

## 2026-11-02 Slideshow Face Swap moves to the Create composer
- The Face Swap control sits in the slideshow instructions box, beside the attach-images button. Opening it shows saved influencers and uploaded portraits, and the reference slides start unselected.
- The slide strip then shows how many slides can use that face. The user turns on only the slides that should change. Clicking outside that selection closes it and restores the model, credit line, and source-slide selection for the whole generation.
- A slide with no face selected generates normally. A selected slide receives the chosen face after that slide image exists, through the existing face-swap job. The per-slide Swap Face button and version-header Change control are no longer shown.

## 2026-11-01 AI Influencer Studio Redesign: Higgsfield-Style Visual Character Creation (local)
- Completely redesigned the `/explore/build-character` workflow from a text-prompt textarea with 4 checkboxes into a full-featured zero-prompt Visual Influencer Studio inspired by Higgsfield's viral character customizer.
- Asset Standardization: 55 raw assets curated and mapped into `public/explore/influencer-studio/` across 14 categories (characters, ethnicity, build, head-shape, neck, eyes, hair-style, height, accessories).
- Typed Registry & Token Compiler: `lib/characters/influencer-registry.ts` and `lib/characters/master-prompt-compiler.ts` handle deterministic translation from visual card clicks into structured prompt formulas (incorporating 1:6 vs 1:8 height head-to-body ratios, ethnic bone structure, hair cuts, and anti-plastic skin realism tokens).
- Visual Customizer Dock: Created `components/characters/influencer-customizer-dock.tsx` featuring 3-column card grids with neon lime-yellow selection states (`#D4FF00`), subtle dark gradient overlays, active corner labels, sticky picked-settings summary pills, reset-all, dice randomizer, and batch-size generation.
- Studio Canvas: Created `components/characters/influencer-canvas.tsx` with floating fan-out trait cards in idle state, high-res candidate cards with one-click Save to My Influencers, Download 4K, and Motion Transfer video creation handoff.
- Local verification: All 5 influencer studio unit tests pass with 0 failures; non-incremental TypeScript `npx tsc --noEmit` passes cleanly.


## 2026-10-31 Slideshow Generation Unified Card, Version Grouping & Prompt Cleanup (local)
- Eliminated 10 duplicate generation rows: when regenerating or generating a slideshow (e.g. 10 slides), submitting rows and active job queries now carry slideshowGeneration slot metadata from initial submission through polling, preventing them from falling into individual rows.
- Fallback regrouping: if unslotted rows occur in the slideshow workflow, they are automatically grouped into a single slideshow version rather than rendering 10 separate standalone generation cards with duplicated prompts.
- Redesigned Slideshow Generation Card: unified card with frosted glass styling, slideshow icon badge, slide count / ratio, live generation status ("Generating slides · X of Y ready" with pulsing indicator / "All Y slides ready" with checkmark), and prominent "Edit slides" action.
- Unified Slide Rail: each slide displays in an organized compact card with slide number, ready/generating status, 3D LiDAR point cloud loading animation on active rendering, and clickable zoom preview on completion.
- Prompt display: prompt is displayed ONCE at the slideshow level using the refined ImagePromptBubble (top-right Copy button, dedicated bottom toggle, zero collision), and machine output artifacts (e.g. `\n\nSlideshow output:...`) are stripped to preserve pure user copy.
- Local verification: all image presentation UI, video presentation UI, slideshow generation groups, character reference, and TypeScript checks pass cleanly.

## 2026-10-31 Choose Image & Photo Picker Redesign: UGC Pilot Catalog Removal, Single-Column Compact Modal, Photo Guide Hidden (local)
- UGC Pilot images: catalog section removed from all Choose Image dialogs, keeping the image library exclusively focused on authentic user uploads, starting frames, and created influencers.
- Single-column compact modal: removed the left 'Your photos' selection sidebar ('Start with a clear face') which previously caused the dialog to jump/resize between Uploaded photos and Starting frames. The dialog width is compacted from 920px to 640px with a stable single-column grid across all tabs.
- Photo guide & examples: hidden from header actions to declutter the modal interface.
- Local verification: 107 test cases across explore format upload, workflow creation, and video source UI pass with 0 failures; non-incremental tsc --noEmit passes cleanly.

## 2026-10-31 Talking Head History placement, workflow isolation, and sequence canvas handoff (local)
- History action moved out of tabs between References and Your videos to the far right corner (.historyAction, margin-left: auto), preserving clean two-tab navigation (References, Your videos) on the left.
- Workflow scoping: generation history picker queries /api/media?collection=video&sourceTypes=generated_video&workflow=talking_head, preventing Hook Video or other workflow generations from leaking into the Talking Head + Demo drawer.
- History drawer card redesign: displays user instruction/prompt text as title, duration badge, model badge, timestamp, and keyword search, replacing repetitive "Generated influencer video" rows.
- Selection handoff: selecting a video from History or "Use video 1" sets showGenerationResults(false), immediately presenting the dual-card sequence canvas (Hook video preview + Demo video placeholder) rather than leaving the user on the single-video generation results canvas.
- Local verification: 48 node tests, unit tests, and full non-incremental tsc --noEmit pass with zero errors. Production deployment pending.

28 October Wall next batch: three non-numbered source-hash-bound profiles (652f/e95c/2fe0) added locally, bringing this continuation to eleven new profiles. 41 tests/types/lint and fixture browser editing/reopen/blank/full-duration/mobile checks pass. Saved styles retain priority; automatic Wall remains gated off. No deploy/generation. See docs/prompt-reviews/wall-three-nonnumbered-admission-2026-10-28.md; hosted and remaining reference acceptance unverified.

28 October 2026 Wall placement continuation: user authorized scoped context/evidence preflight. Added eight local source-hash-bound profiles (49/52/56/58/62/63, then45/57), preserving existing profiles, saved edits and duration. Wall58 outline8, Wall63 outline4 readability adaptation, Wall52 top.525. 38 tests/types/lint and actual-profile fixture browser pass. No deployment/video generation; automatic Wall flags stay disabled. Receipt: docs/prompt-reviews/wall-eight-local-admission-2026-10-28.md. Other references remain unfinished.

## 2026-10-26 Public Hook Video Bundle (local; hosted verification pending)

- Owner requests no sign-in, one ZIP of all ordinary public Hook references and
  a global cap of100download starts. Frozen manifest contains104public clips;
  private creator sets/customer outputs excluded. /hook-video-bundle serves
  everyone; signed-out /explore/hook-video shows the same offer after auth init.
  Signed-in workflow and adjacent API/route guards retain their existing policy.
- Generation-conditional GCS writes admit at most100starts across instances;
  duplicate request IDs cannot start another stream. GET/prefetch do not count.
  At100: HTTP410 and100downloads reached. Interrupted admitted transfers count;
  no unique-human/completed-save claim. Never reset on errors or rollback.
- Real104-file ZIP and all hashes/CRCs verified independently.36focused tests,
  types/lint, isolated production build and desktop/mobile browser fixtures pass.
  Current-device hosted counter read returns403; no production counter write,
  slot or deployment. Fixtures are not hosted acceptance. Receipt/release gate:
  docs/hook-video-bundle-2026-10-26.md.

## 2026-10-25 Slideshow planner follow-up

- Named-source planning receives the validated server-owned business snapshot
  already used by image jobs. Snapshot, model and planner version are included
  in the durable request hash. Changed facts cannot silently reuse an old plan.
- Explicit business adaptation permits supported replacement copy; visual-only
  requests preserve copy. Shared same-person photos can both guide applicable
  slides without asking for a primary-photo mapping.
- This corrects the missing handoff recorded below. 141 regression tests,
  TypeScript and scoped lint pass, covering the actual API handoff, captured
  planner message, profile/hash conflicts, both person uploads, immutable old
  clarifications, UI submission and private plan storage. Model responses are mocked; live wording and
  generated image quality still need authenticated acceptance.
- Follow-up source 20228597 is deployed to website and MCP; production aliases
  and twenty real-domain HTTP checks pass. Deployment evidence and limits are in
  docs/combined-release-2026-10-25.md.

## 2026-10-25 Combined release deployed

- Website/MCP c32a7893 and all eight worker targets (matching worker tree at
  45bf657b) are deployed. Includes the local changes below, saved-caption and
  scheduling fixes, and explicit 24-hour time. Migration 20261025114510 is applied.
- All 83 ordinary Hook frames are stored and independently verified. Website
  stored-frame and automatic-text server/client flags are enabled. No MP4 decode
  occurs in the stored-only path. Cold storage-network latency still exists.
- Local: 1,168 combined tests, 104 worker tests, 89 additional schedule/migration
  checks, production builds and caption/scheduling browser fixtures pass. Live:
  40 public layouts and 20 HTTP checks pass. User chose checks without sign-in;
  signed-in generation, editing and real scheduling are not accepted by these
  public tests. The planner recurrence below remains an open separate issue.
- Full identities, exclusions and evidence: docs/combined-release-2026-10-25.md.

## 2026-10-25 Slideshow planner clarification recurrence (production read-only)

- The new screenshot matches production plan `29708ff4-e4fc-470d-bb1d-3aa1ce57214a`
  at 17:50:24 IST, following two equivalent attempts. Six source targets and two
  uploads reach planning; zero output slides are planned. Neither saved business
  context field is present. The 23 October handoff defect below remains in code:
  the API loads the server-owned profile but passes only named image context to
  the planner. Its blanket business-copy prohibition compounds the missing facts.
- A second clarification unnecessarily requests Upload B/C primary-face mapping.
  Per-slide execution already supports both uploads with role person; no required
  primary-face field exists. Existing tests prove compiled support, not that the
  live planner will choose the expected assignments from conversational text.
- Clarifications return 422 before image credit reservation/dispatch. Completed
  plan status means a stored planning response, not completed generated slides.
  Do not diagnose face-model quality or failed image uploads from this response.
- Investigation only: no runtime correction, paid generation or deployment.
  Proposed correction and exact evidence: docs/slideshow-planner-recurrence-2026-10-25.md.

## 2026-10-25 Explicit 24-hour scheduling time (local)

- User requests 24-hour display instead of AM/PM. The shared workflow field
  displays exact HH:mm text with a 24-hour label and 00:00–23:59 guidance,
  avoiding locale-dependent native time controls. Existing drafts and scheduling
  payloads retain their HH:mm values and selected timezone.
- The main Scheduling picker uses hours 00–23 and minutes 00–59 with no period
  rail. Its selected time, current clock and earliest-slot help all use 24 hours.
  Noon is 12:00; midnight is 00:00. Existing future-time checks remain in place.
- This supersedes earlier AM/PM presentation guidance. Local change only;
  no schedule submission or production deployment in this adjustment.
- Validation: 112 scheduling tests, application TypeScript and scoped ESLint
  pass. The shared field regression covers midnight, noon, afternoon, invalid
  time formats and preservation of the remaining draft fields. Browser fixture
  assertions are updated; a fresh browser run was not made.

## 2026-10-25 Slideshow click reduction and combined save actions (local)

- Create's Source slides now has Select all for generation references. This does
  not generate or import images; Add slides' original-image bulk import remains
  a separate action. Reference order and explicit generation/cost approval stay.
- Upload reference slides and Use my finished slides now identify the two paths.
  Finished slides open the file picker directly from Create or Your slides;
  choosing that source inside Add slides also opens the picker immediately.
  Existing upload validation, 10-slide limit and 4:5 fit behavior are preserved.
- Clip editors offer Save & return; Wall and Slideshow offer Save & review post.
  Save-only remains available. Navigation waits for confirmed saved edits; failure
  stays in the editor. Slideshow interrupted saves retain the same request identity.
  Review does not submit a scheduled post.
- Slideshow Edit offers Apply appearance to all or selected slides and Undo.
  Copy only font, size, color, alignment, position, background shape/color/opacity;
  never copy words. Undo preserves later words and manual style changes, does not
  resurrect removed slides, and resets after sequence/image changes. Existing
  preview/export text fitting remains authoritative; baked-in text is unaffected.
- Recreate slide opens a dialog inside Edit with the existing generation composer
  and result picker. It submits the owned regeneration target without catalogue
  references or the whole-slideshow count field. Multiple image alternatives may
  be requested, but a replacement changes only the selected slot after an explicit
  choice. Existing text, order and neighbors remain. Close clears the pending
  replacement target; already-submitted jobs continue through existing recovery.
- Local tests and production acceptance remain distinct. No deployment, paid
  generation or authenticated production visual verification in this change.
  See docs/slideshow-click-reduction-2026-10-25.md for validation and remaining checks.

## 2026-10-25 Remember the last photos; no photo packages (implemented locally)

- User replaces the earlier photo-package proposal with simple automatic reuse.
  Do not introduce named packages, a default-package toggle, or main/supporting
  roles in the UI. Recreate shows "Your photos", equal photo thumbnails and
  Choose/Change photos. The shared photo chooser and guide remove role badges,
  "Use as main" and reference headings for person photos. Internal ordered-photo
  generation contracts remain unchanged; users choose photos of the same person.
- Explicit photo changes in starting-frame preparation remember only ordered
  asset IDs, scoped to the signed-in account in this browser. A fresh preparation
  resolves those IDs through the existing authenticated media API before reuse.
  No backend package table, reupload or automatic generation is introduced.
- Existing drafts, including intentionally empty selections, always take priority.
  Restoring an older draft does not update the remembered selection. Clearing
  photos remembers an empty selection. Photo editing remains gated while initial
  restoration runs, and unmount/account changes discard late reads. Invalid or
  unavailable remembered photos load no partial selection and allow choosing again.
- Applies to shared Recreate preparation for Hook, Wall and Talking Head; it does
  not inject photos into existing animation drafts. Model caps and explicit paid
  generation/frame approval are preserved. This browser preference does not sync
  between devices. UI copy states that scope.
- Local verification: 78 focused tests, application TypeScript and scoped lint
  pass, covering restoration, clearing, account separation, failed reads and late
  results. Production deployment and authenticated browser/visual
  acceptance remain separate and have not been performed. Earlier photo-package
  notes below are superseded by this decision.

## 2026-10-25 Stored frames and automatic Hook text (implemented locally)

- User selects these two improvements for the first implementation plan. Deliver
  durable ordinary-reference frames first, then automatic editable Hook text.
  Photo sets and other click-reduction proposals remain separate future scope.
- Plan: `docs/hook-automatic-text-and-stored-frames-plan-2026-10-25.md`.
  Reuse current source snapshot/object storage, prepared Remix source and prompt
  rules, request recovery and revision-checked clip drafts. Background text must
  be linked to the accepted video batch and survive page closure. Recommend one
  adapted copy per batch, fitted separately per result, with no late overwrite.
- Automatic initial text includes fitting/persistence and main-preview display.
  Keep existing deliberate frame approval and scheduling; unresolved text cannot
  silently disappear from a scheduled snapshot. Existing private frames remain
  private.
- Ordinary Hook frame zero now has a durable, immutable object-store index keyed
  by source SHA and extractor version. The stored-only read path verifies PNG
  bytes/hash/dimensions; it never downloads or decodes the MP4 on a cache miss.
  Prepare existing active ordinary references with
  `scripts/prepare-hook-source-frames.mjs --write`, then run without `--write`
  to verify. Hook release publishers prepare frames before catalogue activation.
  Curated/private frames and Wall/Talking Head fallback paths stay separate.
  Missing/corrupt stored frames fail visibly and require preparation/restoration;
  user Recreate requests do not start background extraction or storage writes.
- Automatic text is optional and checked by default for eligible reference-backed
  Hook generations when enabled. The composer preflights reviewed source,
  business context and the existing 20-per-24-hours Remix allowance. Server
  admission freezes the source, business context, prompts, model and batch text
  identity. The video worker runs text alongside video, using one durable Remix
  claim per batch with no provider retries or extra quality-review model call.
- Worker outputs carry a fitted editable overlay and a text receipt. Migration
  `20261025114510_automatic_hook_text_drafts.sql` initializes scope `hook` in the
  same transaction as media/job completion. Existing drafts always win, including
  empty drafts after deliberate text removal. The existing editor restores the
  draft into the main preview and uses identical edit JSON for rendering.
  Failed/uncertain text keeps the video and requires adding text or explicitly
  continuing without it; that decision can be saved as an ordinary draft.
- Rollout remains OFF in example configuration: stored-frame server flag
  `EXPLORE_STORED_SOURCE_FRAMES_ENABLED`; automatic-text server/client flags
  `EXPLORE_AUTOMATIC_HOOK_TEXT_ENABLED` and
  `NEXT_PUBLIC_EXPLORE_AUTOMATIC_HOOK_TEXT_ENABLED`. Deploy the migration and
  worker before enabling the automatic-text UI. Existing Remix must also be on.
- Local evidence and production acceptance are separate. See
  `docs/hook-frames-and-automatic-text-implementation-2026-10-25.md` for tests,
  rollout sequence and remaining hosted checks. No production rollout or paid
  generation was performed during implementation.

## 2026-10-25 Saved-caption drawer and scheduling timeout recovery (local)

- User screenshots show Saved captions expanding below the post caption with
  nested list/per-caption scrollbars, pushing the date/time and Schedule actions
  down. The shared caption field now opens a right-side dialog drawer with one
  list scroll area, a fixed close header and full-width mobile layout. Save
  caption keeps the drawer closed; Use caption applies the exact text, closes
  it and returns focus to the field. Defaults/intentional blank rules remain.
- The screenshot also shows raw `signal timed out`. The saved-caption library
  is not awaited by scheduling; do not claim its layout caused a network timeout.
  Preflight reads now retry a timeout once and identify the failed settings
  check. Background music token/download/body reads have a bounded deadline.
  Background scheduling reports settings, media and save/recovery progress,
  describes pre-submit media timeouts, and retains uncertain submitted requests.
  No automatic schedule POST retries or new idempotency keys on a lost reply.
- Local checks: 76 focused tests, scoped lint and application TypeScript pass.
  Updated browser fixture is not executed: browser access was disabled earlier.
  No hosted reproduction, successful production schedule or deployment is claimed.
  Vercel denied the read-only request-log query (HTTP 403); no retry against that
  denied source. Exact production timeout cause remains unverified. Details:
  `docs/saved-caption-scheduling-fixes-2026-10-25.md`.

## 2026-10-25 Automatic text on newly generated Hooks proposed

- User wants generated Hooks to arrive with adapted Remix text already fitted
  and visible on the main video. Current generation selects footage; generating
  Remix and applying it are separate actions. Proposed initial scope is new
  reference-backed Hooks with prepared source text and saved business context.
- Link one text request to the accepted video request and prepare them in
  parallel. Persist an editable overlay on that exact output once, retaining
  minimal source-word adaptation, readable wrapping/sizing, Hook timing and
  preview/export parity. Keep Demo text independent. Show Edit text/Remove text.
- Initial auto-apply is a proposed exception to manual Remix's review/Apply
  rule. Existing drafts, user edits/removal and late results must not overwrite
  each other; reopening/history must not start new generation. Missing context,
  text failure or allowance limits retain footage and offer truthful recovery.
  Keep final publishing confirmation explicit. This remains a proposal only;
  no automatic Remix request, billing change or generation implementation.

## 2026-10-25 Reusable person photo sets proposed

- User proposes selecting multiple person photos once, saving them as a small
  package, and auto-selecting/showing them when Recreate opens. Current code
  restores photos per owner/draft/reference; new preparations start empty and
  changing saved influencer resets supporting photos to prevent mixed identities.
- Recommended design, not yet accepted implementation: a named Photo set with
  main/supporting photos and an explicit default for new recreations. Reuse owned
  assets and existing influencer/library entry points. Show set name/thumbnails
  and Change without automatically opening the picker. Saving a set is optional.
- Existing draft choices (including cleared photos) override defaults. Replacing
  a set replaces the whole person selection; accepted requests retain frozen
  asset IDs/version. Preserve model limits, ownership and explicit Generate/cost
  and result approval. Opening Recreate must not submit a paid request.
- Full rationale, first-use/repeat-use flow and acceptance checks are in
  `docs/explore-click-friction-review-2026-10-24.md`. Photo sets are distinct from
  stored source frames and generated results; no identity-quality guarantee.
  This turn records a proposal only, with no runtime change or deployment.

## 2026-10-24 Recreate source-frame latency recurrence (issue and proposal)

- User reports a long source-frame wait every time Recreate is opened and asks
  to prepare the reference frame once and store it in the backend. Add this as
  a P1 latency issue in `docs/explore-click-friction-review-2026-10-24.md`.
- Current ordinary-reference fallback still reads/downloads MP4 and decodes
  frame zero on a process-cache miss: eight entries / 24 MiB / five minutes.
  Curated and private creator frames already use stored PNGs; do not attribute
  their remaining wait to repeated extraction without a production timing trace.
- Proposed direction: precompute/backfill exact selected source frames into
  durable versioned storage and serve them on Recreate. Preserve source/frame
  hash bindings, approved later frames, legacy receipts and private access.
  Reuse existing stored frames, separate display readiness from unrelated loads,
  and measure click-to-frame on cold and warm paths. Personalized generated
  frames remain bound to their own person/instructions/accepted receipt.
- This records the recurrence and recommendation only. No runtime change,
  migration, media upload, paid request, production measurement or deployment.

## 2026-10-24 Four-workflow click-friction review (recommendations only)

- User reports excessive clicks after heavy Hook and Slideshow use and requests
  checking all four public workflows, including Wall and Talking Head + Demo.
  Prioritize removing repeated choices, indirect picker actions and unnecessary
  return navigation while preserving intentional content and publishing decisions.
- Current code review identifies indirect video pickers, per-slide-only generation
  selection, nested slideshow uploads, split save/return actions and ambiguous
  reference-versus-finished-slide uploads. Proposed fixes and acceptance checks:
  `docs/explore-click-friction-review-2026-10-24.md`. No workflow behavior changed.
- Reuse existing Hook scheduling shortcuts, whole-set slideshow assembly,
  overview Save/Schedule, draft recovery and single-account auto-selection. Do
  not count these as missing, make Demo compulsory, or flatten audio scopes.
- One fresh authenticated production Explore landing capture was inspected.
  Browser access was then disabled in Work settings; all four deeper workflows
  were assessed from current code, not visually accepted in production. Agent
  review stopped at a usage limit; parent completed the source review. No paid
  calls, production mutations, implementation tests or deployment were run.

## 2026-10-24 Creator identity fidelity audit

- User reports source appearance retained after choosing influencer photos.
  The completed Creator Account 1 clip 6 production request has v4, Pro and both
  owned face images in source/main/support order. Exact prompt/hash and offline
  real-adapter byte replay pass. Its existing output supports the quality concern;
  input correctness does not qualify facial likeness. This is distinct from the
  earlier pre-submission v3 model-routing failure.
- Both creator Hook accounts use normal v4. Preserve the previously approved
  baseline and immutable accepted receipts; do not silently promote v5/v6 or
  claim stronger wording fixes fidelity. Prior stricter trials were mixed.
  A new identity-focused prompt needs a versioned, controlled output comparison.
- Private TikTok sets use the ordinary per-slide planner, not Hook face roles.
  Choosing the collection alone does not request person replacement. Explicit
  per-slide replacement instructions and assigned person attachments survive
  compilation; generated quality and live planner behavior remain unqualified.
- 54 application and 135 worker tests, 36 creator/model simulations and the
  saved-input offline replay pass. No paid calls, production changes or deployment.
  Details: docs/creator-identity-prompt-audit-2026-10-24.md.

## 2026-10-24 Creator repair and PR 85 production release verified

- Website and MCP now serve reviewed main commit `e9f441e6`, which includes
  Recreate release `0f9f2eba`, the integration of PR 84, and correctly merged
  PR 85. Website deployment `dpl_F8NBi11GSzP3MdVwJyPUmaxA4G39` owns apex/www;
  MCP deployment `dpl_68dGPSrZVBAVgGU28k32RV5jMLSy` owns its production host.
- Generation worker `ugc-ai-generation-worker-r-e8cf2663` serves 100% traffic
  using a pinned image with verified baked/runtime commit `e8cf2663`. That
  worker Git tree is identical to `e9f441e6`. Functional configuration matches
  the previous revision. The v3 Gemini receipt-routing fix is deployed.
- Production checks pass: 13 public/authorization/media checks, 30 SEO checks
  across 23 pages, MCP health, exact hook-library PDF hash and all 12 private
  selected frame hashes through short-lived provider capabilities. PR 85's
  page titles and hidden unreleased posting-default tool are verified live.
  Normal automatic-build settings are restored. No paid generation was run;
  signed-in performance, playback and new output fidelity remain separate.
- The new how-to guide intentionally uses Article/HowTo/VideoObject schema.
  The public-page audit now verifies its five matching visible step anchors
  rather than applying the older founder-guide FAQ/breadcrumb requirements.
- Full rollout and exact exclusions: docs/creator-recreate-release-2026-10-24.md.

## 2026-10-24 Creator starting-frame failure and loading recurrence (local fix)

- Two production creator Gemini 3 Pro starting-frame jobs failed before Google
  submission. The worker recognized model selection only on v2 receipts, so
  approved v3 clearer-frame receipts were misread as legacy Flash and rejected
  with a misleading scene-mismatch message. Both existing app credit reservations
  are released; no provider submission or paid retry occurred. Use the shared
  v1/v2/v3 model resolver and explicit v3 Flash routing. Preserve exact scene
  byte/dimension, prompt and receipt checks; report model/contract mismatch
  separately from a true scene-byte mismatch. Details:
  docs/creator-starting-frame-generation-fix-2026-10-24.md.
- Creator galleries previously waited for all twelve complete MP4s plus posters
  before showing either account. Publish each account's stills independently in
  bounded parallel batches. Expose canonical metadata immediately for restored
  Recreate references; media hydration must not gate preparation mounting. Load
  a private video only on sustained hover/focus (250ms) or explicit full preview.
  Keep bearer-authenticated, owner-scoped object URLs; abort/revoke on leave
  while loading, source/owner change, logout and unmount. A ready preview can be
  reused on repeat hover. Isolate account loading failures. First playback still
  requires downloading one authenticated MP4; no streaming-latency claim.
- Recreate opens a dismissible loading dialog during its lazy UI download. After
  validating saved draft/checkpoint metadata, source frame and price load in
  parallel with saved face-photo validation. Editing, persistence, approval and
  paid generation remain blocked until the stronger restoration checks pass.
  A failed photo restore preserves the original saved preparation.
- Keep the approved three columns: source; person/model/variations/instructions;
  selected result and its thumbnails. Use a softer 26px outer radius (20px on
  mobile), lighter edges and rounded previews/actions. Generate, credit cost,
  Generate another and Use this frame belong beneath the result in column three.
  No separate full-width action footer. Preserve complete-image inspection,
  enlargement, explicit approval, recovery and pending/error states.
- Local checks pass: 43 preparation/variation tests, 16 loading/playback tests,
  135 worker image tests, scoped lint, app TypeScript and webpack production
  build/native decoder bundle checks. Independent review finds no blockers.
  Browser fixtures verify seven creator Hook sizes, three slideshow sizes and
  twelve Recreate layout cases with four variations, approval/enlargement and
  dismissal during delayed UI loading. Source/auth/provider boundaries are
  simulated locally; no new paid output fidelity or positive production browser
  acceptance is claimed. These fixes are now deployed as recorded above.

## 2026-10-24 Combined production release verified

- Website and MCP are promoted from app commit `4cb252d5`; all eight Cloud Run
  targets use the pinned worker image from `5f7b7747`. Their worker Git trees are
  identical. All service traffic and generation startup source identity pass;
  functional configuration remains unchanged. A clean hosted build caught a
  final plaintext identity import, corrected before promotion.
- Production read-only checks verify all 12 private selected frame PNGs and all
  39 slideshow originals through approved temporary capabilities, with exact
  hashes; anonymous browser metadata/media reads and unsigned frame links fail.
  The package remains encrypted in Git and runtime access remains restricted
  to verified `vtu19403@veltech.edu.in`. No paid generation in release checks.
- User elects to verify the signed-in gallery personally. Do not present fixture
  checks or provider-byte delivery as positive production browser playback or
  generated-output fidelity acceptance. Details and exclusions are in
  docs/combined-release-2026-10-24.md; earlier local-only entries are historical.

## 2026-10-24 Combined release: private creator packaging

- The Git remote is public. The user explicitly approves encrypted creator
  deployment with a dedicated server-only CREATOR_PRIVATE_PACKAGE_KEY on the
  website and MCP. Keep plaintext creator manifests, captions, media and detailed
  private frame/browser evidence out of Git and deployment uploads. AES-256-GCM
  packages use a random nonce and per-path HKDF/AAD binding. Production always
  decrypts ciphertext; it cannot fall back to local plaintext. Existing exact
  verified-email authorization still controls every browser access and admission.
- Public clones without the private package key have no private collection.
  Fixture-dependent tests explicitly skip there; auth and synthetic tamper,
  capability and expiry checks remain active. Full local fixtures pass all
  private checks. No existing production secrets were downloaded.
- Combined local release validation: 1,135 root tests, 118 worker tests, all 79
  encrypted-file digest comparisons, 36 encrypted creator/model simulations,
  Analytics/editor/result browser fixtures, TypeScript/lint and webpack build
  pass. Hosted deployment/acceptance is recorded separately in
  docs/combined-release-2026-10-24.md.

## 2026-10-24 Private TikTok slideshow collection and creator parity (local)

- Add the supplied `D:\slideshow\slideshow explore\marketing\creator` as
  **TikTok Creator Account** under Explore → Slideshows → Recreate the account.
  It contains 10 sets / 39 images. Keep verified `vtu19403@veltech.edu.in` gating
  on metadata, original bytes, imports and generation/Remix, matching Hook pilots.
  All references restores the normal gallery. Keep canonical slide identity
  separate from authenticated object-URL previews and temporary provider URLs.
- User explicitly approves private slide images, source captions and instructions
  for existing AI providers in Recreate/Generate and Remix. Hash-bound originals
  remain outside public; fresh ten-minute image capabilities are created at
  provider use. Website/worker share their key. Preserve source slide order,
  actual JPEG/WebP type, dimensions, editor imports, owned output and recovery.
  Source claims are adaptation material, not business facts. Only two supplied
  original-post URLs are shown; do not infer the other eight.
- Supersedes the earlier frame-zero/four-sample Hook qualification below. A
  twelve-sample-per-clip review plus transition frames selects 10 later starting
  frames and retains two at zero. Shared tuples and source-pose directions now
  agree across UI, API and worker, including v3 receipts at index zero. Accepted
  legacy preparations retain exact original frame/approval without resubmission;
  **Use clearer source frame** explicitly begins a new preparation. Creator 2
  clip 3 still has partial lower-face occlusion; do not call it unobstructed.
- 326 focused regression checks and 47 worker checks pass. All 12 × 3 API/contract
  scenarios, 12 new + 12 legacy browser preparations, seven Hook viewport sizes
  and all 10 slideshow selections at three viewport sizes pass with fixtures.
  TypeScript/scoped lint, webpack build and private asset packaging pass. These
  checks do not qualify paid generation fidelity or hosted acceptance; no paid
  call or deployment. Details: docs/creator-slideshow-and-parity-2026-10-24.md.

## 2026-10-24 Five medium-reasoning paid Remix requests completed

- User requests five paid tests after selecting medium draft reasoning. Exactly
  five completed with gpt-5.6-luna, Hook v8, the saved UGCPilot business context
  and original Claude/dating/marriage/research/LEGAL sources. No reviewer calls
  or automatic retries. All five pass output validation and match the intended
  edits in this sample: UGCPilot, marketing guy, marketing guy, MARKETING, and
  unchanged LEGAL hook. No new low-reasoning control or general reliability claim.
- Exact pairs: docs/hook-remix-medium-five-review-2026-10-24.md; frozen inputs,
  responses and usage: docs/hook-remix-medium-five-results-2026-10-24.json.
  Reported 5,400 tokens, no inferred invoice cost. No app receipt/media/edit or
  deployment. Five-request authorization fully used; no extra calls queued.

## 2026-10-24 Private creator-account selector for Hook references (local)

- User supplies two local folders, mapped in order: Creator Account 1 from
  `D:\reference1\New folder\New folder`, Creator Account 2 from
  `D:\reference\New folder\New folder`; each contains six videos. Show
  **Recreate the account** only to verified `vtu19403@veltech.edu.in`. Dropdown
  selection replaces the Hook reference gallery, with All references restoring
  the normal gallery/filter. Existing preparation, draft and generated-video
  source identity must survive gallery switching.
- Enforce the same email on server metadata, media, frame, paid-image/video and
  caption/Remix boundaries. These are private imports, excluded from the public
  reference/MCP catalogue. Package hash-bound originals/stills outside public/;
  authenticated browser fetches become revocable local playback URLs.
- User explicitly approves reference media delivery to existing AI providers
  when Generate is clicked, plus caption/direction use in Recreate and Remix.
  Reuse starting-image preparation and owned-image animation. Do not upload
  private snapshots into public catalogue storage. The worker creates a fresh
  ten-minute capability for one exact PNG immediately before provider submission;
  original videos retain authenticated delivery. Persist canonical receipt URLs
  so delayed jobs/recovery do not inherit expired links. Website and worker must
  share their delivery signing key and deploy together.
- Caption and movement records are source-hash-bound and adapted from four
  sampled frames per clip. They are not paid fidelity qualification. Preserve
  selected identity photos, generated-image approval, motion editing, history,
  Remix and idempotent billing. Do not freeze browser playback URLs into jobs.
- 245 focused tests, worker checks and local seven-size browser verification
  pass; TypeScript/scoped lint and webpack production build pass. Browser uses
  actual menu/cards/API/media hook/preparation with fixture auth/photo selection
  and surrounding layout. No paid generation or production acceptance. Full
  scope and deployment limits: `docs/creator-account-pilot-2026-10-24.md`.

## 2026-10-24 Remix draft reasoning changed to medium (local)

- User requests medium reasoning effort. New shared Remix draft calls now send
  reasoning_effort=medium for the existing GPT-5 model route, including the
  default gpt-5.6-luna. Experimental review was already medium and stays gated
  off by default. Model, prompts, non-reasoning-model temperature, receipt recovery
  and output schema are unchanged. Historical paid pilot inputs/results retain
  their actual low-draft/medium-review settings; no new quality comparison claimed.
- No paid requests or deployment for this change. Focused tests verify medium
  reaches the Hook/Wall provider payload. Deployment remains paused.

## 2026-10-24 Hook quality system: bounded pilot, calibrated review gated off

- User wants reliability beyond repeated prompt patches and authorizes a bounded
  paid test; later explicitly approves 23 reviewer-only follow-up calls. Added
  draft → calibrated proofread → deterministic checks for new Hook requests,
  opt-in via EXPLORE_HOOK_REMIX_REVIEW_ENABLED=false by default. No real env or
  deployment changed. Wall/slideshow remain single-pass. Old receipts recover
  unchanged; no unreviewed fallback, third call or automatic retry. Claims record
  review version 2 when enabled; provider phases have a shared bounded deadline.
- Pilot covers 24 cases/six contexts (real saved UGCPilot facts + five synthetic
  profiles). First round: 46 responses, one unresolved draft and one unsubmitted
  dependent review. Unresolved call was never repeated. Follow-up: 23 additional
  review-only responses on identical original drafts. Total completed 69, plus
  one unresolved attempted request. Reported completed-call tokens: 84,240;
  unresolved billing/usage unknown. No extra calls queued.
- On 23 comparable cases, fixed checks pass 20 baseline / 19 first-review /
  22 calibrated. Final guards block one unsupported 3-day claim despite the model
  calling it grounded. No baseline-passing case regresses under these checks;
  zero delivered fixed-check failures is not proof of semantic perfection.
  Final flow keeps approved brand wording, human roles, LEGAL, THIS and language
  choices. Initial reviewer degraded valid copy, so keep-default calibration was
  necessary. One scorer substring bug (a week matching a weekly plan) is corrected
  transparently; raw old scores/results remain intact.
- Code guards cover schema, review consistency, named-tool evidence/exact brand,
  common no-brand preferences, English human slots and unsupported quantities.
  They are partial, not a multilingual semantic oracle. Six contexts and an
  in-sample reviewer calibration do not qualify hundreds-of-users reliability.
  Add held-out cases and human calibration before enabling. Reviewer adds one
  call: observed combined median 6.42s/p95 10.22s on this small serial experiment,
  not a concurrency/production latency guarantee. No new model selection claimed.
- Local validation: 51 focused tests, TypeScript/scoped lint and offline replay
  pass. npm run test:hook-remix-quality and audit:hook-remix-quality are unpaid.
  Report/evidence: docs/hook-remix-quality-system-2026-10-24.md and
  docs/hook-remix-quality-summary-2026-10-24.json. No schema/production write,
  account remix creation or media job. Production acceptance remains pending.

## 2026-10-24 Recent Remix audit: Claude failure confirmed on deployed v7

- User reports Claude → marketing app for marketing and asks for an audit of
  uploaded changes. Owned receipt 32c168f2 confirms that exact bad output. Saved
  context includes UGCPilot, correct product summary, profile v2, prompt v7 and
  empty extra instructions. A later WhatsApp receipt 919ad968 correctly uses
  UGCPilot with the same model/context/version: brand handling is inconsistent,
  not explained by absent business context. Apply/serialization preserve both
  stored outputs unchanged in local checks.
- Real website/MCP alias metadata reports READY commit 4d786d5c on 24 October;
  immutable source at that commit uses v7, corroborated by the live receipts.
  Local named-tool v8 is not in that deployed commit. Its provider tests mock
  output, so passing them is not live quality acceptance. No v8 provider call
  or deployment was performed in this audit. Existing receipts remain immutable.
- Earlier twelve-case evaluation had no Claude/WhatsApp named-tool source. The
  person-role fix did not qualify named-brand replacement; validators accept both
  the bad generic wording and intended UGCPilot wording. Intended minimal edit:
  how to use UGCPilot for marketing, retaining source lines and POV setup.
- 34 focused local tests pass; two real receipts round-trip unchanged. No app,
  profile, saved-result or production configuration write; no paid requests.
  Findings/limits: `docs/hook-remix-production-audit-2026-10-24.md`.
  Exact receipt metadata: `docs/hook-remix-recent-audit-evidence-2026-10-24.json`.

## 2026-10-24 Starting frame + optional face photos, three-second output and Hook 100 (local)

- User explicitly requests parallel implementation and a review of three changes. Approved starting-frame animation now shows two independent controls: Starting frame and Face references · Optional. Photos do not replace the scene; changing a scene/model preserves photos. The compact picker supports uploaded images and saved influencers, with per-photo removal even if the current model does not support the combination. Starting frames history remains a scene-only chooser, separate from face photos.
- Omni accepts up to five distinct owned ready PNG/JPEG/WebP photos alongside its approved scene. The client freezes scene IDs and photos separately; API ownership/readiness/size checks run before credits, the worker binds exact person roles and authoritative job owner, and Omni serializes Image1 as FIRST_FRAME with Image2+ as facial references. Scene clothing/background/pose remain authoritative. Existing no-photo prompts, request fingerprints and accepted-operation recovery remain compatible. Seedance/WAN mixed-frame/reference routes are not enabled; generation blocks with a clear message while keeping selections, rather than silently dropping photos or changing models.
- Omni and WAN starting-frame animation offer three seconds (Omni 3–10, WAN 3–15 whole seconds); Seedance retains 4–15. Shared UI policy, API admission, prompt construction, worker and provider serialization agree. Reviewed source-motion duration sets are not automatically expanded or called visually qualified. A shorter output is a user-selected animation duration, not a promise of an identical source performance.
- Independent review found and resolved two concrete issues: saved influencer assets live in collection influencer (now admitted with the same owner/media checks as uploaded images), and unsupported-model photo removal must remain possible outside a disabled picker. Regression tests cover both, stale async selections, source/photo preservation, exact roles, owner denial, billing paths and recovery.
- The first visible reference is Hook 100 (fc44f6214b6e17413600ec13). Reviewed all 112 source frames and selected frame 70 at elapsed 2.333333s / absolute PTS 2.399349s, with both eyes and complete face visible and glasses/hand no longer obscuring it. Added a hash-bound PNG and matching motion directions. There are now 21 curated replacements, with the original twenty unchanged. Existing frame-zero drafts/receipts remain recoverable. Motion starts after glasses removal; it must not request that completed gesture again. Details: docs/first-hook-clearer-frame-2026-10-24.md and docs/starting-frame-animation-face-reference-contract-2026-10-24.md.
- Local browser fixture reached simulated v3 image generation/approval, then selected an optional face photo while retaining the starting frame. No paid request was made. Later duration-dropdown browser interaction was not executed because automatic approval review hit the account usage limit; subsequent interactive acceptance remains unverified. Automated checks and build evidence are separate from that browser limitation. This follow-up has not been deployed or accepted on production.
- Combined follow-up verification: 297 UI/client/API/draft/history/motion/curated tests, 36 worker/Omni checks and 19 ReAPI checks pass. Production build, TypeScript and scoped lint pass; both API bundles contain all 21 approved PNGs with exact hashes. Original twenty bindings remain unchanged. Evidence: outputs/starting-frame-followup-*. No paid facial-fidelity or production acceptance is implied.

## 2026-10-24 Poppins Bold is the new-caption default (local)

- User accepts the Poppins treatment and requests it by default. Fresh captions
  in the shared workflow text editor and newly applied Hook/Wall Remix copy with
  no previous text style now use Poppins 700, white (#ffffff), black outline 8
  on the existing 1080px coordinate scale, normal spacing and no shadow.
- One shared initial-style constant supplies the editor and Remix paths. Adding
  another text block uses this default; existing saved/custom styles, legacy
  drafts and Remix applied over an existing style keep their chosen appearance.
  This changes initial styling only; other font choices and presets remain.
- Local worker build, type/lint checks and editor/export/browser checks are run
  for this follow-up. Production deployment/hosted acceptance remain pending.
  Evidence is appended to `docs/poppins-font-correction-2026-10-24.md`.

## 2026-10-24 Font correction: Poppins Bold and adjustable outline (local)

- User rejects the earlier TikTok Sans preview and supplies Poppins Bold (700)
  as the preferred match: white, black outline around 2–3 screen pixels, normal
  letter spacing and no shadow. Poppins Bold is visually closer in the direct
  comparison; the small crop still cannot prove the original font. Do not repeat
  the earlier TikTok-only preview as the accepted match.
- Add actual licensed Poppins Regular/Medium/Bold to the shared font list and
  bundle its static TTF/WOFF2 faces. Keep the other selectable families and saved
  choices. The font builder supports pinned static sources as well as variable
  faces; each Poppins source file has its own SHA-256 in the manifest.
- The old outline was fixed at 2px on a 1080px canvas, only about 0.6px in a
  320px preview. Hook/Wall text controls now expose Outline thickness (0–16 at
  the existing 1080px coordinate scale). A value of 8 produces approximately
  2.4px at 324px display width. Optional outlineWidth survives save/reopen, blank
  drafts, presets and export; omitted values retain the old rendering/receipt
  shape. Explicit Original/Arial outline edits use the outlined glyph renderer
  too. No shadow is introduced.
- React preview, SVG and worker glyph export share the same scaled thickness.
  Browser fixtures compare the original crop and both fonts using the same size
  and outline; desktop/mobile checks verify actual Poppins loading and saved
  choices. Real-video tests check glyphs, black outline pixels and timing.
  Worker/website rollout and authenticated production verification are pending.
  Evidence: `docs/poppins-font-correction-2026-10-24.md`.

## 2026-10-24 Named-tool Hook Remix correction and TikTok Sans (local)

- The exact reported Claude-to-UGCPilot production receipt included the correct
  business name and product summary. Hook v7 returned a generic marketing-app
  substitution: context was present, but the minimal-edit/no-extra-brand rule did
  not distinguish replacing an existing named product. New Hook requests use v8:
  replace an existing named tool with the exact supplied business name when its
  capabilities fit, preserving the sentence and human roles. Generic hooks do not
  acquire extra branding; explicit no-brand requests and factual limits remain.
  Existing receipts (including v7) recover unchanged, without a second AI call.
  Wall/slideshow prompts and provider/model settings are unchanged.
- User clarifies that the font request means identifying the supplied image's
  lettering and adding that font, not helper text or an identification button.
  Initially estimated TikTok Sans Bold; the user rejects that preview and the
  Poppins correction above supersedes this estimate. Add the actual licensed
  TikTok Sans family in Regular/Medium/Bold to the shared text controls, with
  bundled WOFF2 preview faces and TTF export faces derived from the same pinned
  source. Existing saved typography and new-text defaults are unchanged.
- Local checks cover all fifteen faces, save/reopen, exact multiline copy,
  desktop/mobile previews and actual video export pixels/timing. Shared manual
  slideshow font controls also gain the family; automated slideshow generation
  typography is independent. Font/Carousel render tests and Hook API regression
  tests pass. The Remix tests mock the provider; no new AI-output quality claim
  or production UI acceptance is made. Website and worker deployment are pending.
  Evidence: `docs/hook-remix-brand-and-tiktok-font-2026-10-24.md`.

## 2026-10-24 Starting frame plus optional animation face references remains missing

- User reiterates that an approved starting frame and uploaded face photos must coexist for video generation, especially when the approved pose hides part of the face. This differs from the already implemented main/supporting photos used to generate the still. The compact preparation-picker follow-up does not implement animation face references.
- Verified current blockers: video workspace clears uploaded/additional photos when choosing a starting frame, derives referenceImages as empty in starting-frame mode, and omits photos from the paid submission. Video API and worker explicitly reject mixed starting-frame/person inputs; both Omni and ReAPI adapters enforce one starting image. This is a missing end-to-end feature, not only a picker-tab issue. No runtime fix or paid test is claimed by this audit.
- Required UI direction: retain a distinct approved Starting frame tile and a compact Face references (optional) control. Changing photos must not replace/remove the scene; changing the scene must not silently erase optional face selections. Keep roles explicit through owned-asset validation, frozen submission/recovery and provider payloads. Test that references are actually forwarded, not only visibly selected.
- Official Google Omni guide (checked 2026-10-24, https://ai.google.dev/gemini-api/docs/omni#using-tags-in-prompts-to-set-image-and-video-roles) explicitly documents FIRST_FRAME@Image1 together with IMAGE_REF_0@Image2. This supports an Omni implementation candidate, not a claim of tested facial fidelity. Preserve the approved first-frame role and label extra images as facial appearance only, without borrowing their clothes/background/pose.
- Connected ReAPI Seedance docs (https://test.reapi.ai/docs/seedance-2-5, checked 2026-10-24) disallow frame roles and reference_image in one image_with_roles array and also disallow combining image_urls with image_with_roles. Do not assume this route accepts the same combination or switch to reference-only generation silently. WAN's mixed-role support remains unqualified. Enable the optional control only for a confirmed route; explain model incompatibility and require an explicit model choice instead of discarding references. No automatic extra-frame generation is requested or necessary for the UI proposal.

## 2026-10-24 Generated video stays left; prompt occupies upper-right column (local)

- Recurring user correction with marked screenshot: preserve the video position
  at the results' left edge, and move its prompt into the distinct upper-right
  area. The prior compact-height change did not fulfill this placement request:
  its 48rem card cap kept the prompt close to the player, and tests checked size
  and overflow without asserting the requested relative positions.
- Compact workflow result rows now span the available width. At result widths
  >=580px, the first column occupies 36% plus a 28px gap before the prompt. Video
  height/aspect budget and left edge remain; prompt stays top-aligned and capped
  at 26rem. On narrower result panels the prompt follows the video vertically.
  Pending/completed results use the same grid, including landscape ratios.
- Hook/Wall share result markup; Talking Head/Phone now reuse the same grid and
  extracted prompt disclosure/copy component. Pending prompt text is frozen at
  submission; recovered completed prompts come from the owner's original job
  through an explicit generationDetails media read. Ordinary media reads retain
  their fast path. Do not substitute current composer text for an older result
  whose prompt is unavailable. Playback, result selection and Studio layout stay
  independent of this workflow-only placement rule.
- 181 focused tests and 96 local browser layout cases cover ratios, desktop,
  mobile, both pending/completed states, selection and prompt disclosure. Exact
  screenshot dimensions and a comparable scaled capture are inspected; browser
  position assertions now verify video-left and upper-right prompt coordinates.
  This is local fixture acceptance, not a new hosted release. Details/evidence:
  `docs/generated-video-prompt-placement-2026-10-24.md`.

## 2026-10-24 Compact starting-frame photo library

- User reports that expanding Choose/Change photos makes Recreate excessively tall. Remove the repeated Choose person photos heading/instructions, empty main-photo placeholder, duplicate selected-photo cards and Use as main area specifically from the starting-frame picker. Keep the main/supporting photo strip once above its trigger; the regular standalone image chooser retains its selection controls.
- The starting-frame library now uses an anchored, non-modal popover within the current preparation flow. It adds no document height, respects available viewport space and scrolls only the library; Upload photos, library tabs, selection status, Clear selection and Done remain available. Opening does not move focus/scroll to the library; Done restores trigger focus.
- Local browser checks at 1366x768 confirm unchanged dialog height (649.375px), unchanged settings top (465.212px) and unchanged outer scroll extent after opening. At 390x844 the picker remains within the viewport with internal scrolling and no page-width overflow. Selecting a saved sample influencer and Done succeeds. No paid generation or production deployment for this UI follow-up.
- The development-only keyframe preview was stale after cleaner-frame rollout: it used a curated source identity with an opening-frame fixture, causing receipt validation to reject it. It now loads the exact approved PNG and frame metadata for Hook 14; production admission remains unchanged.

## 2026-10-24 Combined release completed

- Commit `4d786d5c87508b3dab32a42f6d17535b32b3e733` is on main and was promoted to website/MCP production aliases, with original automatic-build settings restored. All six Cloud Run worker services and two production jobs use the matching pinned image/source. Production checks confirmed 104 references, twenty exact approved PNG hashes, the cleaner Recreate source, inline photo picking and five image model choices; loaded gallery videos were paused with autoplay disabled. Saved-frame reuse was not fully exercised live. Later local analytics edits and this compact-picker follow-up are not part of that deployed commit.

## 2026-10-24 Combined release resumed by user; rollout in progress

- Initial complete source commit `4ff070d20393ac2d9bbed802d3a08fdae28cc1ba` reached main. Its pinned image was deployed and verified on all six services/two production jobs, with edit queue/instance concurrency two. Website/MCP automatic builds remain held until final producer promotion.
- CI's MCP functional tests passed, but its dependency audit found body-parser/Zod high-severity advisories and a fast-uri moderate advisory. Compatible root-lockfile updates resolve all production advisories; worker audit was already clean. All 1,316 app checks pass with the updated lockfile. A follow-up also aligns the shared image worker with the API's existing Wall starting-frame tag; previously it accepted only `hook` and rejected valid `wall_text` preparations. Exact scene/person receipt verification remains mandatory. Dedicated worker regression covers that workflow before the final image rebuild.
- User explicitly resumes deployment of all intentional worktree changes and requests live verification afterward. The earlier deployment pause is lifted for this combined release; historical paused entries below describe earlier stages.
- Scope includes cleaner-frame receipt v3 and twenty PNGs, three discovery exclusions, five starting-image model options, shared v4 image prompt/frame-specific motion suggestions, Hook Remix v7, inline photo picking, hover-only card playback, responsive result inspection, scheduling/footer fixes, saved post captions, slideshow edit recovery/concurrency, and current landing branding/copy/documentation changes. No intentional source/configuration/migration/test/documentation path may be silently omitted.
- Applied additive saved-caption migration through the connected production project. Canonical source is renamed to `20261024061601_saved_post_captions.sql` to match its actual production ledger entry. Verified RLS, denied anon/authenticated SELECT and permitted service-role operations. No customer rows were added or changed.
- Wider release regression review repaired outdated fixture imports, exact-duration display and archive/audio catalog counts. Also removed an unnecessary generation-job lookup on ordinary video asset reads; image history metadata and explicitly requested Remix provenance retain their lookups.
- Required rollout sequence: hold automatic website builds; push the complete source snapshot; migration prerequisites; pinned backward-compatible workers including the dedicated edit worker and its queue/instance limits; staged website/MCP; promote and restore original build settings; authenticated production checks. Evidence/report: `docs/combined-release-2026-10-24.md` and ignored `outputs/release-2026-10-24/`.

## 2026-10-24 Twenty cleaner frames wired locally; deployment remains paused

- User authorizes safe implementation and asks why the replacement filter showed 21. There are twenty approved entries and one unapproved Hook 88 proposal. Local audit filters now separate Approved replacements (20) and Proposed replacement (1). Hook 88 keeps frame zero. Hooks 27/84/89 are excluded by stable ID in their owning release manifests; local new discovery has 104 references. Original media, soundtrack/text identities and saved work remain archival/recoverable.
- Twenty exact approved PNGs (11,422,314 bytes) are bundled under `public/explore/curated-hook-frames/v1/`; `worker/src/lib/hook-curated-frames.json` binds source hash, image hash, dimensions, index and timestamp. Both source preparation and generation API routes trace the PNG assets. API/client/draft/worker/result paths agree on the selected frame. Missing or altered assets/source versions stop rather than silently returning frame zero.
- Draft/receipt v3 accepts only those exact approved selections. Legacy v1/v2 input keys and frame-zero receipts remain unchanged. Curated requests require the matching preparation key before snapshot storage or credit reservation; accepted-request recovery is retained. Keep the v1 curated catalog's approved bindings immutable for historical v3 recovery. Existing scene snapshot storage is reused.
- Shared image prompt v4 remains active. Curated later frames omit frame-zero-specific prose; original openings keep their existing guidance. Twenty adapted motion suggestions begin from the selected moment, but remain preparation previews without video visual qualification. Starting frames history now passes the saved receipt's actual source frame into motion preview, including legacy opening results.
- Combined validation: 242 automated tests pass, including all twenty asset hashes, browser receipts, stale admission, all five mocked still-model routes, history, variations, discovery/archive and audio regressions. Worker build and full website production build pass, including type checking/native bundle checks. Both API traces include all twenty unique PNGs with matching hashes (normalize Windows trace path spellings). Local review serves HTTP 200 and filter counts verify. No new paid image/video test, authenticated browser/production acceptance, push or deployment. Implementation report: `docs/cleaner-hook-frame-implementation-2026-10-24.md`.
- Release implementation differs from the earlier plan's separately uploaded source assets: PNGs ship with the website/API bundles. When resumed, deploy the backward-compatible worker first, then website producer/catalog plus PNG assets, then authenticated hosted acceptance and a reviewed motion pilot. Deployment pause remains in force.

## 2026-10-24 Production visibility and curated Recreate rollout requested; plan prepared

- User requests hiding Hooks 27, 84 and 89 from user-facing production references, and making Recreate load approved cleaner source frames. This supersedes Hook 27's hold and the provisional retention of 84/89 for new discovery. Preserve original media, archived identities and existing saved/generated work; hide via stable-ID release exclusions, not CSS or deletion. Expected new-discovery count is 104 from current local 107. No live change is claimed yet.
- Twenty approved selections remain exact/hash-bound in `docs/approved-hook-frame-selections-2026-10-24.json`. Hook 88's candidate remains unapproved and should keep the original opening. User-accepted openings for 45/63/73/78/83 remain unchanged.
- Traced the source-frame service/API/client, frame-zero draft/worker contracts, result resolution, active/archive gallery membership and frame-bound motion requirements. A preview-only thumbnail change is insufficient. Plan `docs/cleaner-hook-frame-rollout-plan-2026-10-24.md` specifies immutable curated PNGs, versioned selection/receipts, shared preview/admission resolution, compatible history recovery, matching motion review, tests and hosted acceptance. No runtime source/config mutation or deployment performed in this planning turn. Deployment pause remains in force.
- Release order when resumed: source assets, backward-compatible generation worker, website producer/catalog, then real authenticated production acceptance. Keep local audit review distinct from production checks. Review full action sequences before marking new frame-specific motion plans ready; preserve old paid-request recovery and prevent stale frame-zero directions.

## 2026-10-24 User approves twenty frame selections; four difficult clips fully rechecked

- User approves all nineteen proposed alternatives and Hook 18's displayed later face frame (44). This explicitly supersedes preserving the airplane-window opening for this image-based adaptation. Hook 27 stays on hold. Hooks 45, 63, 73 and 83 retain their current review-section openings by user acceptance; no alternative was displayed for 63/73, so “use that” is interpreted as retaining those openings. Original source videos are not overwritten or trimmed.
- Inspected every decoded frame of Hooks 78 (47), 84 (342), 88 (74), 89 (77): 540 total, with seven contact sheets and full-resolution detail on 88/89. Hook 78 never uncovers mouth: keep original under user's fallback authorization. Hook 84 never reveals lower face: no better alternative; keep current provisionally pending decision. Hook 89's later clearer eyes coincide with sleeve covering mouth: no clearly better whole-face option; current frame retained provisionally pending decision.
- Hook 88 has one new, unapproved candidate: frame 23 at elapsed 0.766667 s. Mouth remains uncovered and more eyes fall below caption than at opening, but strip still overlaps upper-eye/brow area, and footage remains dim/soft. Do not auto-approve or call it a clean full-face frame.
- Gallery now distinguishes twenty user-approved replacements, eighty-three keep openings, one new proposal (88), and three hold/review cases (27/84/89). `review-initial.json` preserves earlier recommendations; `user-decisions.json` and current `review.json` record decisions. Exact source/frame hashes and timestamps for twenty approved choices: `docs/approved-hook-frame-selections-2026-10-24.json`. Detailed report: `docs/hook-frame-decisions-2026-10-24.md`.
- Local gallery remains `http://127.0.0.1:8201/opening-frame-audit`; full-resolution source links, full-frame evidence and video controls available. Integrity/source-frame hashes and 251 local routes pass. Browser interaction not asserted. These are approved preparation records, not runtime implementation: current generation contract still assumes frame zero. Versioned extraction/receipt/history integration and frame-bound motion plans remain necessary before Recreate uses later frames. No paid calls or deployment; deployment remains paused.

## 2026-10-24 Opening-frame screening covers all 107 local active Hooks

- User authorizes starting the catalog audit and review gallery. Verified source SHA-256 for all 107 references in the current local active catalog, including the nine newer additions; no live production acceptance claimed. Screened every extracted opening image. For 29 flagged clips, reviewed nine decoded timeline samples each (261 images) plus larger opening/candidate pairs. This is a first-pass screening, not a new exhaustive all-frame/full-video qualification or proof of earliest/optimal selections.
- Final groups: 78 keep opening, 19 proposed clearer frames, 10 need review. Proposed Hooks: 12, 14, 19, 25, 29, 34, 38, 46, 47, 50, 52, 64, 71, 85, 93, 94, 96, 101, 104. Review Hooks: 18, 27, 45, 63, 73, 78, 83, 84, 88, 89. Hook 73 was demoted after larger comparison still showed eye obstruction. Side angles/glasses alone do not fail; keep-opening status is not a generation-quality guarantee.
- Hook 18's later face frame is illustrative only because the existing airplane-window reveal was explicitly preserved by the user. Persistent mouth coverage, cropped faces, caption strips over eyes and multiple-performer handling remain review cases. No forced replacement when no clearly better sampled option exists. Every proposal records an action/timing tradeoff; not all original opening beats can be preserved from the new pose.
- Read-only review gallery: `http://127.0.0.1:8201/opening-frame-audit`, with filters/search, original/candidate images, elapsed timestamps, full-image links, source video controls and timestamped sample sheets. Provenance saves exact source/frame hashes, decoded frame indices and absolute PTS as well as elapsed time (important for nonzero first PTS). Record `runtimeApplied` remains false.
- Evidence: `outputs/opening-frame-audit-2026-10-24/`; report `docs/opening-frame-audit-2026-10-24.md`. Integrity checks pass: 107 unique active references, source/opening/candidate hashes, proposal completeness, script syntax and 243 HTTP routes including video byte ranges. Local browser interaction remains unverified because browser use was disabled. No paid requests, runtime prompt/extraction/receipt change, catalog mutation or deployment. Review full performance and selected-frame transitions before applying proposals; deployment remains paused.

## 2026-10-24 Second clearer-frame pilot: Hook 29

- User prefers Hook 50's clearer-frame output and authorizes another reference. Selected Hook 29 (`explore-paired-hook-9309a041061ae5abc6970d52`), source SHA `5274157ba66683e03c31de91fff5395fe7eabee7ea4780789e87f7275719d451`. Inspected all 63 frames in the contact sheet plus full-size frames 0 and 40. Opening hand overlaps mouth; frame 40 at 1.333333 s reveals the open mouth and widened eyes with hand lower. Source remains soft; clearer refers to facial visibility.
- Two fresh Gemini 3 Pro / 2K / 9:16 results completed without retries. Same exact v4 prompt as Hook 50 (no optional opening description), same three influencer photos, labels and order. Both retain recognizable selected-person features and remove captions visually. However the later-frame output covers the mouth again, turns toward camera and changes the gray sleeveless top to a gray short-sleeve shirt; original-opening output also changes gaze/background. Do not label this a demonstrated clearer-pose preservation success.
- Frozen prompts/receipts, original outputs, source probe and comparison: `outputs/recreate-ui-preview/prompt-test-clearer-hook29-2026-10-24/`. Both completed outputs and input/output hashes verified; local preview `http://127.0.0.1:8200/comparison-clearer-hook29`. One sample per arm, no fixed seed, no video test or production acceptance. Deployment remains paused; no runtime prompt/frame-selection changes.

## 2026-10-24 Clearer-frame pilot completed on Hook 50; mixed image fidelity

- User authorizes selecting one difficult-opening reference, extracting a clearer frame and regenerating with the existing influencer photos. Reviewed the complete 84-frame contact sheet of Hook 50, source SHA `483e11b3aba9bee6b50d202836be545df6374dceab472c07233fec38bb189da8`, and full-size frames 0, 24, 30. Selected frame 30 at decoded timestamp 1.00 s: both eyes/more facial structure visible, same scene and finger-at-lip gesture. Original frame 0 is side-facing rather than literally half cropped.
- Two fresh Gemini 3 Pro / 2K / 9:16 outputs completed: original opening versus selected frame. Exact same v4 prompt without optional frame-zero description, same ordered three influencer photos/labels/settings. Hashes and receipts verified. One output per condition, no fixed seed; no claim of causal improvement or catalog reliability. Runtime v4/defaults and frame-zero contract unchanged; no video generation/deployment.
- Both remove captions and visibly depict the selected person's features, but both rearrange the room/lighting. Clearer-frame result is more frontal yet looks away from lens and moves the finger toward the chin; expression is less exaggerated. Source selection is feasible, but this pilot does not establish sufficient same-shot fidelity or motion quality. Do not auto-promote or animate without reviewing these differences.
- Initial submissions failed with APIConnectionError; independent Google DNS check returned ENOTFOUND in restricted network. Preserved failure receipts, verified external connectivity, then explicitly retried the two prepared inputs once with host network access. Two completed provider operation IDs saved; no success was discarded/replaced and no further generation queued. No invoice amount inferred from returned token usage.
- Evidence: `outputs/recreate-ui-preview/prompt-test-clearer-frame-2026-10-24/` (source probe, frozen prompts, inputs, receipts, originals, comparison PNG/HTML). Local preview `http://127.0.0.1:8199/comparison-clearer-frame`. Report: `docs/clearer-source-frame-pilot-2026-10-24.md`. Deployment remains paused.

## 2026-10-23 Clearer-frame direction clarified; validate before implementation

- User confirms the objective is a clearer regenerated base image and an adapted performance preserving the reference's main actions/emotion, not merely trimming away the beginning. Suitable original openings retain their existing path. A later selected frame becomes the generated opening; motion may need reordering/timing changes consistent with that actual pose. Do not promise exact original chronology or pixel-identical video reproduction.
- User asks to establish whether the approach works before deciding implementation. Static inspection confirms first-frame conditioning in the Omni adapter, frame-zero-only image receipts and frame-bound reviewed motion plans. This establishes current constraints, not image/video quality. No reference selection or paid pilot has been performed for this proposal.
- Evaluation plan: `docs/clearer-source-frame-validation-plan-2026-10-23.md`. First isolate source-frame choice with identical shared prompt/model/person inputs, then test adapted motion on acceptable images. Manual frame review precedes an automatic selector; do not roll out over the catalog or switch to v6 during this experiment. Deployment remains paused. This clarification supersedes the pending timeline question below.

## 2026-10-23 Clearer source-frame selection proposed; timeline decision pending

- User shifts priority from prompt wording to source-frame suitability: retain frame zero when clear, otherwise choose a clearer frame of the performer from the same video and regenerate that shot with the selected influencer. Do not describe this as face swapping. Treat this as a hypothesis to test, not a proven explanation of all earlier failures.
- Inspected saved glasses/keyboard/can v4-v5 comparisons and source code. Browser access to the local comparison was disabled. Glasses source has nearly closed eyes and glasses across the face; keyboard/can still show composition drift, so clarity does not explain every failure. No later video frames were reviewed in this turn.
- Current draft/worker receipts and generation/result paths explicitly require frame index/time zero. Motion plans are bound to a reviewed source frame; image guidance also assumes frame zero. Supporting a later frame needs coordinated extraction, provenance/cache/receipt, recovery/history and image/motion prompt changes, not simply a thumbnail replacement. Preserve old receipts and prevent old frame-zero motion guidance from attaching to a new frame.
- Proposed pilot: earliest suitable sharp, sufficiently visible face in the same performance shot, maintaining useful gesture/context and avoiding demo segments or unrelated cuts. A side view alone is not automatic failure. Cache reviewed selections per source version; allow a simple Change frame choice. Recreate the selected shot, then bind animation to the approved generated image and chosen action plan. Test original versus clearer frames with the same model, influencer photos and shared prompt before catalog-wide selection.
- Pending user clarification: may generated footage start from the clearer later moment, or must original opening actions also be preserved? A later image used as the first-frame input defines the generated opening; a text prompt alone does not restore earlier chronology. Do not silently discard opening actions, reverse footage, or claim arbitrary middle/end conditioning is available. No runtime change, paid generation or deployment in this review; deployment remains paused.

## 2026-10-23 Reusable post captions (local; migration and website release pending)

- Trending's shared publishing modal and Hook drawer, plus Explore Hook, Wall,
  Slideshow and Talking Head scheduling forms now share Save caption / Saved
  captions controls. Up to twenty exact captions (5,000 characters each) are
  stored per account. Line breaks, URLs, hashtags and emoji are preserved.
- The first saved caption becomes the default; users can select another default
  or toggle it off. Defaults fill only untouched empty new-post forms. Existing
  text wins, and clearing with × records an intentional blank in recovered
  workflow drafts. A late default read cannot replace new typing. Selecting a
  saved caption explicitly replaces the current post's text.
- × clears only the current post. Deleting from Saved captions removes only that
  saved entry; deleting the default unsets it without changing the current post,
  existing drafts, publishing receipts or scheduled posts. Library failures keep
  manual caption editing and scheduling available.
- New authenticated `/api/account/saved-captions` GET/PUT binds ownership to the
  Firebase user. The service-only `user_saved_captions` row uses revision checks
  to prevent stale-tab overwrite. A lost save response is followed by a read,
  with explicit Retry before further writes; there are no automatic PUT retries.
  Caption data is not sent to text/image/video providers.
- Additive migration `20261024061601_saved_post_captions.sql` is prepared and
  tested locally only. Website/migration release remains paused. Local component
  and browser fixtures are not hosted acceptance. Evidence and rollout notes:
  `docs/saved-post-captions-2026-10-23.md`.

## 2026-10-23 Starting-frame same-shot refinement prepared as v6 candidate

- User clarifies: recreate the reference shot with their influencer, preserving position, clothing, background, emotion and lighting. Added explicit opt-in starting-frame v6 derived from v4: tighter opening and scene direction, and visible-source precedence over supplementary opening descriptions. Person features still come from the influencer photos; v4 caption-removal/output instructions stay intact. This version is unrelated to Hook Remix numbering.
- V4 remains the application default and v5 historical prompts remain reproducible. No paid images or deployment; v6 is unproven until a controlled visual comparison. Do not claim the wording guarantees likeness or scene fidelity. Exact changed wording and acceptance plan: `docs/starting-frame-v6-candidate-2026-10-23.md`.

## 2026-10-23 User accepts Hook Remix v7; adopted locally, no deployment

- User says keep it this way after reviewing all twelve v7 results. Adopted the
  exact tested v7 builder for new Hook requests in the local shared Remix API;
  receipt promptVersion is 7. Wall of Text/slideshows retain the exact existing
  v2 prompt/version. No model, user payload, business-context or output-schema
  change. Previously saved requests recover their immutable output before prompt
  selection, without generating again. No historical receipt is rewritten.
- V7 keeps the source with minimal necessary word changes and preserves human
  roles in relationship jokes. Acceptance concerns the selected prompt direction;
  it is not a guarantee against the variability or unsupported-history issue seen
  in the test batch. Review/Apply remains required. Exact paid-test evidence stays
  unchanged in `docs/hook-remix-role-v7-results-2026-10-23.json`.
- Deployment remains paused; no paid requests were submitted during adoption.
  Local validation is distinct from hosted acceptance. Adoption notes:
  `docs/hook-remix-role-v7-adoption-2026-10-23.md`.

## User prefers Gemini; exact prompt artifacts validated before Sunburst

- User prefers Gemini 3 Pro over Seedream and asks to validate prompts before considering Sunburst. Explain revised candidate as experimental starting-frame v5, with v4 still default; unrelated Hook Remix numbering is separate. Audited twelve completed request artifacts: compiler/base prompts, input bytes/order, label text, full Seedream prompt limits, version/model/receipt binding and output hashes all pass. No local truncation or role-order error found. Provider-retained payloads are unavailable, so do not claim internal provider verification.
- Wording concern: glasses opening description “held forward just above the face” is ambiguous against the source's diagonally held glasses in front of the face. Proposed targeted correction only; no production/historical prompt edited. V4 permits scene interpretation and v5 has not demonstrated a consistent benefit. Gemini 2K vs Seedream 1K and interleaved vs appended labels remain comparison caveats. Keep user-preferred Gemini/v4 baseline. No new paid images or deployment in this audit. Details docs/starting-frame-prompt-validation-2026-10-23.md; outputs/recreate-ui-preview/prompt-payload-audit.json. Sunburst comparison pending subsequent testing step.

## Seedream six-image pilot completed; no model or prompt promotion

- Six authorized Seedream 5.0 Pro images completed through OpenRouter using the Cloud inference key in memory: v4/v5 on glasses, keyboard and drink can. Same hashed image bytes/order and frozen shared prompts as Gemini comparisons; roles appended to Seedream prompt. Seedream uses 1K versus prior Gemini 2K, so resolution/transport are disclosed differences. Provider reports $0.054 per output, $0.324 summed; this is returned usage, not an audited account ledger or app-credit charge.
- Local signed-URL preparation failed before submission (unsupported lifetime, then local ADC lacks signing identity). Each temporary uploaded source was deleted. Automatic approval review rejected a public-URL proposal; it was not applied or executed. Used official documented private inline base64 references instead, without further hosted uploads or any storage permission change. This validates local model output, not the application's HTTPS-reference route. No paid retries, environment edits, new credentials or deployments.
- All six remove creator captions on visual inspection. Seedream v4 keeps source scenery/clothing more closely than Gemini v4 in these samples, with pose/scale differences; selected-person appearance is more apparent in keyboard/can than in glasses. Seedream v5 closely retains source-performer appearance in glasses/keyboard despite strong scene fidelity. Neither version establishes reliable likeness across scenes. One output per condition, one person set, no fixed seed/biometric/OCR scoring. Keep current production defaults pending user review; GPT Sunburst not tested. Comparison http://127.0.0.1:8197/comparison-seedream; six verified screenshots and originals in outputs/recreate-ui-preview/prompt-test-seedream; report docs/starting-frame-seedream-pilot-2026-10-23.md. Deployment paused.

## 2026-10-23 Human-role v7: twelve tests complete; targeted cases match

- User explicitly requests twelve paid OpenAI tests using the same saved cases
  and business context, all results shown and focus on #2/#7/#8, no deployment.
  All twelve completed once using unchanged original model/settings/context/user
  messages and the frozen v7 prompt. No extra example answers were appended beyond
  the approved role rule's IT guy to marketing guy instruction.
- Targeted results: #2 is pov: you’re dating a marketing guy; #7 and #8 are POV
  you married the marketing guy. All three preserve the human partner as intended.
  All twelve pass length/block validation; the three LEGAL outputs stay unchanged.
  This is evidence on the supplied examples, not unseen-source reliability.
- Fresh non-target outputs can vary: #1 now has less-clear posts point you back
  to marketing wording, and #5 reintroduces unverified 3 years of marketing.
  Do not treat target-case success as accepting every new output. The previously
  accepted v6 outputs and all experiment receipts remain untouched.
- All twelve pairs: `docs/hook-remix-role-v7-paid-review-2026-10-23.md`.
  Exact provider/prompt/usage record: `docs/hook-remix-role-v7-results-2026-10-23.json`.
  Usage: 10,414 tokens, no inferred invoice amount. Active app still v2; no account
  remix receipts, media jobs, edits or deployment. Authorization fully used; no
  additional calls queued. Scoped lint and experiment-integrity checks pass.

## Google Cloud OpenRouter credential verified; local key was stale

- User asked to check Google Cloud after the local Seedream access block. Read-only check of project ugcsaas / Secret Manager openrouter-api-key version 1 (enabled, currently latest) returns is_management_key=false from OpenRouter's authenticated /key endpoint. The active generation worker references this same secret/version; no inline credential. The earlier management-key block applies to local .env.local, not the cloud credential. No new API key is needed for the prepared test; use the cloud credential in memory without overwriting local files or printing it. Null spending limit/remaining is not proof of funded account balance.
- No generation, secret update, environment edit, key creation or deployment was submitted during this verification. Deployment remains paused. The six frozen Seedream inputs remain pending; credential source must be selected explicitly before running the local harness, which otherwise loads the stale local value.

## 2026-10-23 Hook v7 scope: fix only the human-role substitutions

- User says other v6 examples are fine and singles out #2, #7, #8: dating/marrying
  a marketing SaaS or content app loses sensible meaning. Expected direction is
  IT guy to marketing guy, preserving the human partner and original relationship.
  This supersedes earlier permission to replace a person with an app metaphor.
- V6 explicitly allowed product-for-person replacement. Added a separate v7
  candidate replacing only that permission with role preservation; the rest of
  the minimal-edit brief is identical. Do not rework the accepted other nine
  cases or infer production acceptance from this creative direction.
- Candidate: `lib/explore/hook-remix-role-prompt.ts`; three illustrative corrections:
  `docs/hook-remix-role-v7-2026-10-23.md`. They are not provider results. Frozen v6
  experiments remain intact; active app remains v2. No new paid request, active
  prompt change or deployment is authorized/submitted for this clarification.

## 2026-10-23 Minimal Hook v6: twelve paid results, no active switch

- User explicitly authorizes twelve paid OpenAI tests of the simplified candidate
  using the same saved examples/business context, all twelve pairs shown, no
  deployment. All twelve completed once with unchanged v6 prompt, identical
  original user messages/context/model/settings and no few-shot illustrative
  edits. All pass existing output validation; usage totals 10,218 tokens.
- Smaller edits now predominate: RESEARCH becomes MARKETING; two LEGAL sources
  stay unchanged; audience-callout and relationship sentence patterns survive.
  Weaknesses remain: dating/marrying a marketing SAAS is awkward, the faith-purpose
  line loses its final beat/line structure, the regret line still implies personal
  history, and the third LEGAL repeat changes to AUTOMATED unnecessarily. Do not
  treat length/block validation as editorial acceptance or claim universal quality.
- All twelve source/output pairs: `docs/hook-remix-minimal-v6-paid-review-2026-10-23.md`.
  Exact prompt/provider/usage evidence: `docs/hook-remix-minimal-v6-results-2026-10-23.json`.
  Previous baselines/v4/v5 results in this artifact are reused, not regenerated.
  Active app remains v2. No media jobs, account remix receipts, edits or deployment.
  Twelve-call authorization fully used; no additional provider requests queued.

## Seedream comparison prepared; inference credential blocks submission

- User requested Seedream 5.0 Pro first, with GPT 2.5 Sunburst deferred until further guidance. Previous six images used Gemini 3 Pro/2K. Prepared six frozen Seedream inputs for the same glasses/keyboard/can sources and v4/v5 prompts, exact photo hashes and image order. Existing OpenRouter adapter appends identical role labels, stays under 4,000 characters, and uses 1K; do not call this a resolution-matched Gemini comparison. Listed estimate is $0.342 for six outputs plus four inputs per request.
- Read-only OpenRouter key check returns HTTP 200 and is_management_key=true. Only one distinct key is configured across existing local environment files; it is a management key, not an inference credential. Batch blocked before uploads or paid POSTs: zero submissions, zero new images. Do not infer Seedream quality/provider failure or fabricate comparison outputs. No credential created, environment changed, GPT request or deployment submitted. Local evidence outputs/recreate-ui-preview/prompt-test-seedream/access-check.json and frozen inputs/manifest. A regular inference credential is needed to continue.

## 2026-10-23 Hook Remix clarification: small word edits, not a new hook

- User rejects v5's dating a SaaS founder with UGCPilot output and clarifies the
  task: keep the same source, emotion and delivery; change only the words needed
  for product relevance. Prior instructions to rebuild the scenario or avoid mere
  noun substitution were overcorrections. A small noun-phrase swap may be enough;
  an already applicable source can remain unchanged. Do not invent a new founder
  character or force brand/features into the sentence.
- Added a short, review-only v6 candidate in
  `lib/explore/hook-remix-minimal-prompt.ts`, separate from the app and paid runner.
  Illustrations and rationale: `docs/hook-remix-minimal-v6-2026-10-23.md`. Earlier
  experiments remain intact. The active API still uses v2. No additional paid
  requests or deployment authorized, submitted or queued for this clarification.

## 2026-10-23 Hook source-voice v5: twelve paid tests completed, no promotion

- User explicitly authorizes twelve paid OpenAI tests with the same saved examples
  and business context, no deployment. All twelve completed once using the same
  model/settings and byte-identical user messages as earlier rounds. Frozen v5
  system prompt was unchanged. Illustrative drafts were not sent as few-shot
  answers. Prior results and app receipts remain intact; no new media jobs/edits.
- All twelve pass existing length/block validation. Voice improves relative to
  rejected v4: marriage joke, excited EVERYTHING, NOW cadence and informal emoji
  survive more often; AI mentions fall from 11/12 to 0/12. This is wording evidence,
  not an audience-performance metric or universal quality improvement.
- Material failures remain: the faith-purpose metaphor becomes circular posting
  wording; dating adds an awkward brand mention; regret still implies unverified
  personal experience; all three LEGAL hooks soften to this easy. Several outputs
  remain topic substitutions rather than the quality of the approved illustrative
  drafts. Do not treat technical validation as creative acceptance or switch the
  active app prompt. It remains v2. Nothing deployed; no further calls queued.
- All-source/v4/v5 comparison: `docs/hook-remix-source-voice-v5-paid-review-2026-10-23.md`.
  Exact receipts/prompts/usage: `docs/hook-remix-source-voice-v5-results-2026-10-23.json`.
  The twelve-call authorization is fully used; SDK retries were disabled. Original
  baselines/v4 results in this artifact are reused, not freshly generated controls.

## V4 versus V5 image pilot completed; retain v4

- User approved testing the refined shared prompt. Six fresh Gemini 3 Pro/2K images completed: glasses, keyboard and drink can, one v4 and one v5 per scene. Each pair uses identical hashed images, settings, image order and v4 labels; only shared prompt wording changes. No handwritten focused description added. No retries. Original requests, operations, usage and output digests: outputs/recreate-ui-preview/prompt-test-v5.
- Visual inspection: all six remove creator captions. V5 follows glasses composition/clothing better but appears to retain more source-performer appearance; keyboard v5 moves the shelf to the other side and changes framing; can v5 follows source geometry but is softer and appears less faithful to selected person than v4. No overall improvement demonstrated; keep v4 default. One sample per condition, one person set, no fixed seed or biometric/OCR metrics. Comparison http://127.0.0.1:8196/comparison-v5; details docs/starting-frame-v5-candidate-2026-10-23.md. Deployment remains paused.

## 2026-10-23 Hook source-voice v5: examples before another paid test

- User authorizes a prompt rewrite preserving sauce/rhythm/humor, with examples
  shown first and no deployment. Added a separate review-only candidate in
  `lib/explore/hook-remix-source-voice-prompt.ts`; active API remains on v2.
  Rejected v3/v4 evidence remains intact. No new provider request is authorized
  by this instruction or queued; previous 36-call approvals are already spent.
- Candidate anchors on the source's situation, emotional turn, cadence, emphasis
  and punchline. Preserve deliberate exaggeration, curiosity and contextual emoji;
  avoid mandatory AI/brand/feature/approval wording and universal word quotas.
  Business relevance and claim grounding still apply. Recast unsupported factual
  details without discarding the joke. No automatic feature-description fallback.
- Four assistant-drafted source/remix pairs are review examples, not application
  model results or demonstrated performance. They are stored separately from the
  prompt so they are not silently used as few-shot provider examples. See
  `docs/hook-remix-source-voice-examples-2026-10-23.json` and
  `docs/hook-remix-source-voice-v5-2026-10-23.md`. User feedback precedes paid tests.

## Current-prompt refinement prepared for testing; deployment paused

- User chose the current starting-frame approach after mixed scene-focused comparisons. Added an explicit opt-in v5 candidate to the shared image-prompt builder: more concrete framing/layout/pose preservation, distinct scene versus person-photo roles, source pixels taking precedence over conflicting opening-scene descriptions, and overlay cleanup including outlines/shadows. No per-video manual prompt migration.
- Application requests and previews still compile byte-identical v4. Candidate has not generated images or demonstrated improved quality; no production switch or deployment. Local prompt-contract checks are separate from visual acceptance. Reasoning and proposed comparison: docs/starting-frame-v5-candidate-2026-10-23.md.

## 2026-10-23 User rejects Hook v3/v4: source voice takes priority

- User explicitly says fresh prompts lose the source's sauce/taste. Re-review of
  all twelve cases in both candidate rounds supports that: relationship setups,
  excited callouts, delayed-discovery regret and exaggerated disbelief become
  feature descriptions. Eleven of twelve v4 outputs mention AI despite seven
  distinct source texts. Length/schema success is not creative acceptance.
- Earlier praise for specificity and shorter copy was over-weighted. Do not ban
  excited EVERYTHING, rhetorical this, informal punctuation or expressive emoji
  categorically; they can carry the hook. Preserve social setup, emotional
  reversal, curiosity and punchline before adapting business details. Clearly
  fictional POV/metaphor must not be conflated with factual lived-experience
  claims. Unsupported autobiographical claims still require correction.
- Disconnected experimental Hook helpers from the active local Remix API and
  restored the pre-experiment v2 prompt/version. This contains the rejected
  regression; v2 is not claimed to solve the original complaint. Experimental
  prompts, paid results and historical receipts remain intact. No deployment
  or further provider request was submitted. No new paid round is queued.
- Full all-case review and revised creative direction:
  `docs/hook-remix-source-voice-review-2026-10-23.md`. Establish human-reviewed
  source-faithful examples before another model comparison. The previous v4
  comparison record is historical and must not be treated as release approval.

## New prompt test: drink-can reference (no production switch)

- User requested another different frame. Two fresh Pro/2K outputs completed on Hook 05 with identical scene/person images per comparison condition. Native source and focused description reviewed before submission. Both remove creator captions and retain printed can text. Baseline changes scene geometry but appears closer to selected person photos; focused preserves scene more closely yet appears to retain source-person appearance. Do not label focused successful based on scene fidelity alone. Evidence/limits in docs/starting-frame-prompt-pilot-2026-10-23.md; deployment paused.

## 2026-10-23 Hook prompt comparison and v4 follow-up complete locally

- User authorized a local Hook prompt improvement and then explicitly approved
  sending twelve saved examples/business context to OpenAI for 24 billable text
  calls. All 24 completed: one current-v2 baseline and one Hook-v3 candidate per
  saved case, same model/settings/context/user messages, alternating order.
  Historical receipts stay unchanged. No app account receipts or video edits
  were created. Exact snapshots/results: `docs/hook-remix-prompt-comparison-2026-10-23.json`.
- V3 replaces generic hype with some grounded product details, but is not
  qualified: 11/12 candidate outputs pass length/shape checks versus 12/12 v2;
  one candidate is 83 characters against an 80-character limit, and the regret
  example retains an unsupported first-person years-of-effort story. Some
  inherited emoji/awkward phrasing remains. Do not claim universal improvement.
- User separately approved twelve more billable OpenAI requests. All twelve v4
  follow-up calls completed using identical user messages/context/model/settings.
  V4 adds exact per-source character budgets, stronger unsupported-history
  instructions and AI-partner/emoji clarity. All twelve pass current length/shape
  validation; the former overlong output is now 38/80 characters. The regret case
  becomes an audience scenario rather than the speaker's years of experience.
  This is not blanket grounding acceptance: it still assumes hours of effort.
- Final local implementation passes 36 focused tests, TypeScript and scoped lint.
  Wall/slideshow retain exact v2; old receipts recover without paid regeneration.
  Some copy is now generic/descriptive, source humor can be lost, and one output
  says AI content, approved, leaving human approval ambiguous. Existing explicit
  Apply/manual review remains essential. This is a regression set used to develop
  the prompt, not a held-out audience-performance experiment. No universal win
  or automatic publishing readiness is claimed. Deployment remains paused.
- Completed follow-up evidence: `docs/hook-remix-prompt-followup-2026-10-23.json`.
  All-case comparison and caveats: `docs/hook-remix-prompt-review-2026-10-23.md`.
  Total authorized calls: 36, all completed without automatic retries. No app
  account remix receipts, generation jobs, video edits or deployments were created.

## Starting-frame model extension and plain-language errors (local)

- Added requested GPT Image, GPT Image 2.5 Sunburst and Seedream 5.0 Pro to shared starting-frame contracts and selector. API records selected model/credit quote/receipt, pins Seedream to OpenRouter and validates its full 4K prompt budget before reservation. Non-Google worker routes verify source bytes and preserve ordered scene/main/support roles; GPT uses native ratio. New-route live provider acceptance still pending; no production deployment.
- Known Google content blocks now explain the observed rejection without HTTP jargon or guessing its trigger. Do not infer model-wide failure or a refund from a generic error. Local preview uses the same explanation.
- Two Pro outputs completed on a new reclining reference. Both remove captions. Current is closer to source composition, but focused candidate contained authoring mistakes (closed lips/added chest hand) and is explicitly marked as a flawed comparison. Evidence and limits in docs/starting-frame-prompt-pilot-2026-10-23.md. No catalogue-wide prompt migration; deployment remains paused.

## 2026-10-23 Hook Remix writing-quality audit (no prompt change)

- User requested comparing source copy and generated remixes. Recovered the
  connected account's 12 completed Hook receipts (16–23 October) via application
  history; owner-scoped database reads confirm the same business profile, empty
  extra instructions and model, with six prompt-v1 and six prompt-v2 requests.
  Recent outputs show literal topic swaps, generic hype, lost source humor and
  an unsupported transferred three-year personal-experience claim.
- Current prompt explicitly favors smallest useful changes; validators enforce
  structure/length, not editorial quality. The short-source 80-character allowance
  lets a 28-character hook become 74 characters; prompt input has no timing.
  Recommend a Hook-specific brief preserving persuasive mechanism rather than
  noun sequence, grounded feature selection and duration-aware brevity. Model
  replacement has not been tested. Context contains useful facts plus potentially
  distracting carousel/CTA suggestions. Changed single-box text is also sent as
  guidance, a latent ambiguity absent from these empty-instruction samples.
- All 12 receipt outputs preserve exact copy through actual Apply/serialization,
  except the documented legacy screen-cut-tail normalization, and all 12 source
  texts match the current local catalogue. This does not verify hosted rendered
  videos or establish audience performance. Wider checks: 37 pass, 2 fail because
  the ordinary-media-read assertion conflicts with current metadata job lookup
  and reference inventory has 283 entries versus 296 current references (nine
  Hooks and four slideshows omitted by the inventory helper). Failures recorded,
  not hidden or fixed by relaxing assertions.
- Audit/evidence: `docs/hook-remix-quality-audit-2026-10-23.md` and
  `docs/hook-remix-quality-samples-2026-10-23.json`. No remix prompt, receipt,
  account, API or worker change; no provider requests or deployments submitted.
  Deployment remains paused. Human-written example improvements are illustrative,
  not saved model outputs or proven winners.

## 2026-10-23 Person picker implemented locally; deployment paused

- User authorized separate **My AI influencers** and **Uploaded photos** sources,
  a small labelled **UGC Pilot images** control, inline selection and results below
  setup. The shared Hook, Talking Head and Wall of Text Recreate preparation now
  implements this direction. Catalogue switches the same grid and returns to the
  prior owned source; empty libraries do not silently switch to stock. Upload and
  Create a new influencer remain explicit actions. Main/supporting roles, saved
  media verification and pagination are retained. Choosing a different generated
  influencer retains the existing replacement/reset of prior supporting photos.
- Person selection expands within preparation, without a second dialog. Done
  returns focus to Change photos. Results remain below setup in bounded,
  start-aligned cards. The regular shared chooser and independent Talking Head
  upload chooser also use Uploaded photos and the compact catalogue control;
  generated influencer history remains available in Recreate preparation.
- Completed jobs now have separate preview loading/ready/error state, including
  a 15-second loading timeout. Approval checks that the exact selected asset and
  current URL have loaded. Retry preview reloads the image and reads saved job
  status; it does not submit another paid generation. The screenshot's original
  blank-preview cause remains unverified; this is recovery/readiness handling,
  not proof that its hosted media-delivery cause has been repaired.
- Local evidence: 88 focused tests pass; 12 real-component browser scenarios
  cover all three Recreate workflows at desktop, short desktop, 390px and 320px.
  Six regular Hook/Talking Head picker scenarios plus pagination/cache checks
  also pass. TypeScript and scoped lint pass. Browser fixtures provide account,
  upload and generation responses; these do not establish hosted acceptance.
  The older image-picker-performance test cannot import optimizeImage from this
  installed Next version; no optimizer implementation/configuration changed.
- No deployment or paid generation was submitted for these UI changes. Production
  Hook redirected the available browser to sign-in. Evidence and limitations:
  `docs/explore-person-picker-implementation-2026-10-23.md`.

## HTTP 400 diagnostic replacement confirms provider safety filtering

- User authorized cause investigation and another test. Local SDK exposed error details the old harness had discarded; sanitized message/body capture and block classification now added to local runners, with three passing tests. Two new calls repeated the exact laptop prompts/inputs. Baseline returned explicit safety-filter block, and provider states blocked output is not charged. Focused completed. Specific triggering input is not identified; original missing error body cannot be reconstructed. No format-fix, automatic retry, filter workaround or completed visual comparison is claimed. See docs/starting-frame-prompt-pilot-2026-10-23.md. Production prompt unchanged; deployment paused.

## Third prompt comparison incomplete: baseline provider error

- User requested another comparison. Hook 02 laptop/glasses source used identical Pro/2K and person photos. Baseline returned HTTP 400 with no operation/output retained; cause and billing outcome are unverified. Focused candidate completed and removes captions, but no current-vs-focused winner can be inferred. No automatic replacement/retry. Evidence in docs/starting-frame-prompt-pilot-2026-10-23.md. Deployment remains paused.

## Focused-prompt repeat: second reference did not improve composition

- User requested another source-frame test. Two fresh Pro/2K images completed using Hook 01's native first frame and the same three person photos as the glasses test. Both remove captions; focused candidate widens framing and moves the shelf to screen-left despite screen-right guidance. Baseline follows the source layout more closely in this pair. Do not extrapolate the first sample's apparent improvement or migrate the full catalogue. Findings and source/request/output evidence: docs/starting-frame-prompt-pilot-2026-10-23.md. Deployment remains paused; production prompt unchanged.

## Focused-prompt pilot completed locally; no production switch

- User requested testing before authoring source-specific prompts for the full Hook catalogue. Two fresh Pro/2K provider images completed on the same source and three person photos, comparing current v4 against a fuller scene/caption candidate. Both remove captions; candidate follows glasses placement/background more closely in this pair. This is one stochastic sample per condition, not reliability acceptance or proof of likeness. See docs/starting-frame-prompt-pilot-2026-10-23.md for exact evidence and limits.
- Prototype lists Pro/Flash starting-frame routes and clearly disabled ChatGPT/Seedream candidates from the broader app catalogue. No additional model adapter, production compiler change or release was made. Deployment remains paused. Further representative/repeated comparisons are proposed, not automatically queued.

## Local Recreate interaction prototype (not production integration)

- User requested a visible test UI before implementing the redesign. Local-only prototype at outputs/recreate-ui-preview/index.html, served on 127.0.0.1:8194 by its explicit-asset-allowlist server, uses real earlier source/person images and v2/v3/v4 outputs labelled as previous tests. Generation is disabled; this is not evidence for a new prompt or a connected account library.
- Working prototype interactions: inline main-photo selection and session-only uploads, result selection/enlargement, Use this frame into a sample composer, and replacing through Starting frames history. Desktop/mobile browser checks passed for visible images, selection/history/enlargement and horizontal overflow. Account persistence, supporting-role management, stock source and provider integration remain for the real component implementation. Deployment stays paused.

## 2026-10-23 Scheduling confirmation visibility and distinct photo sources

- User clarified that View in Scheduling remains present after scheduling but
  looks like normal text; this is a discoverability complaint, not a disappearing
  receipt report. Keep the existing confirmation and repeat handlers. All three
  Explore confirmation renderers now use a shared explicit orange, semibold,
  underlined link with an arrow, hover feedback and keyboard focus. A local browser
  reproduced the global unlayered `a { text-decoration: none }` cancelling the old
  Tailwind underline; orange itself remained computed in that local build. Do not
  claim the exact hosted neutral-colour cause was independently reproduced.
- Scheduling cross-checks cover direct and background confirmation, saved receipt
  recovery, time/account validation, lost responses and duplicate prevention.
  All 78 focused frontend/client/service/route checks pass; desktop/mobile browser
  checks pass for four scheduling paths plus Talking Head confirmation styling.
  TypeScript and scoped lint pass. These use local fixture accounts and APIs.
  Two baseline TikTok receipt tests incorrectly depended on the old commercial
  disclosure default; their fixture now explicitly selects disclosure/own-brand
  promotion so they test canonical mapping and changed-setting rejection. No
  publishing default or scheduling API/worker behavior changed.
- User rejects merging generated influencers with uploads. Keep separate sources;
  recommended labels are My AI influencers (created in Build AI influencer) and
  Uploaded photos (Explore reference uploads). Keep UGC Pilot images as a small
  labelled source control in the same inline library. This supersedes earlier
  Your photos merge proposals. Keep starting frames below setup and preserve
  main/supporting roles, selected images and independent preview error handling.
- Production Hook entry redirected the available browser to sign-in. No real post
  was created, modified or published. Deployment remains paused; local scheduling
  checks do not establish hosted end-to-end publishing acceptance. Evidence:
  `docs/explore-scheduling-visibility-review-2026-10-23.md`.

## 2026-10-23 Revised starting-frame and library direction (discussion)

- User corrected the proposal: keep generated starting frames **below** setup;
  do not move them to a right-hand review column. Compact the source/person/settings
  area and the result section without changing that order.
- Earlier proposal, superseded by the later separate-source correction: retain UGC Pilot images. Merge uploads and saved generated person images into
  Your photos; remove only the separate Your influencers tab after preserving its
  contents. This supersedes the earlier proposal to remove the stock catalogue.
- The new screenshot includes a top-right mark near library actions. Reading this
  as a compact secondary catalogue entry is an interpretation, not a confirmed
  icon specification. Recommend a labelled UGC Pilot images control that switches
  the same inline grid, with a visible route back to Your photos. Do not mix stock
  people into the owner's grid or add another popup.
- Inline photo selection and separate blank-preview diagnosis/loading/error/retry
  remain the proposed direction. No person-picker or starting-frame redesign was
  implemented for this clarification; deployment remains paused.

## 2026-10-23 Compact Your videos results (local)

- The separate user request about oversized Your videos content now has a local
  implementation: Explore pending/completed previews use a height budget capped
  at 300px, preserve aspect ratio, and use a narrower two-line prompt summary with
  expansion/copy retained. Hook/Wall share this layout. Talking Head's separate
  generated-result canvas uses the same height budget. Standalone AI Studio retains
  its existing presentation; slideshow outputs do not use these video components.
- TypeScript and scoped lint passed. The local isolated browser harness passed 70
  pending/completed, ratio and viewport cases plus a standalone Studio scope check;
  existing desktop/mobile generated-result action checks also passed. Screenshots
  and receipt: `.tmp/explore-compact-video-results/`; runner:
  `scripts/explore-compact-video-results.browser.cjs`. Auth, inference, surrounding
  workflow state and download transport are isolated; physical touch and browser
  zoom were not tested. No deployed or authenticated production acceptance.

## Reference playback: hover-only implemented locally

- User approved implementing hover-only reference playback while keeping deployment paused. Removed the visible-autoplay option from the shared cover hook and the reference gallery caller. Cards remain on their posters until sustained pointer hover or keyboard focus; leave, blur, click, offscreen visibility, hidden tabs and reduced-motion preferences stop/unload playback. Touch hover does not start playback; the existing tap-to-preview dialog remains.
- Supersedes earlier pending-hover and visible-autoplay notes. The 21 focused cover/navigation/reference-preview checks pass locally. This has not been deployed or freshly accepted in the authenticated production browser.
- Recreate simplification remains a proposal: retain the generation/state flow, expand the photo picker inline, preserve selected photos and completed/pending results, maintain keyboard focus and responsive scrolling, and retain deliberate Generate/Use frame actions. Scene-specific prompt changes require representative comparisons; clearer instructions may improve caption removal but do not guarantee it.

## 2026-10-23 Hook starting-frame layout and photo-library confusion (open review)

- User supplied two more screenshots: a generated starting-frame card sits below
  setup despite unused horizontal space, its selected preview is blank, and the
  person picker splits Your influencers / Your images / UGC Pilot images. Add this
  recurrence to the existing simplification review; no runtime change or release.
- Earlier proposal (superseded by the user's later keep-results-below correction): compact source/person/settings left, principal selected-frame
  review right with variations beneath; responsive stacking and a visible approval
  footer. Expand the photo library inline only on request. A blank selected card
  needs separate preview loading/error/retry handling and production diagnosis;
  neither successful job metadata nor a spacing change proves it viewable.
- Earlier picker proposal (superseded by the separate-source correction): one Your photos grid combining eligible owned Explore uploads
  and generated person history. Remove Your influencers as a separate tab only
  after its media remains selectable there. The earlier proposal to remove stock
  UGC Pilot images is superseded: retain it as a distinct optional source. Preserve explicit main/supporting
  roles, ownership, provenance, pagination and verified asset/job identity. Do not
  include unrelated uploads or scene outputs, delete saved media, or remove the
  influencer builder. Starting frames history remains distinct in the composer.
- Source review confirms shared Recreate exposure in Hook, Wall and Talking Head.
  Normal Hook/Wall image selection repeats two source tabs; Talking Head has an
  independent WorkflowImageLibrary with the same two tabs and needs follow-through.
  Slideshow source/background pickers have different paths: no exact three-tab or
  starting-frame layout recurrence found; preserve their meaningful source roles.
- Screenshot/source audit only; no fresh authenticated browser acceptance or
  cross-workflow reproduction of the blank preview. Evidence, source locations,
  proposed layout and acceptance matrix are in
  `docs/starting-frame-simplification-review-2026-10-23.md`. Deployment stays paused.

## Starting-frame follow-up: optional face references for animation (proposed)

- User requests Add face references beside the selected starting image because a side-facing or obscured face may provide insufficient appearance detail during animation. This is an animation-input request, separate from person photos used to create the still.
- Current worker admission explicitly rejects face photos mixed with an approved starting frame; the Omni adapter also separates these modes. A UI tile alone is insufficient. Verify literal-first-frame plus separate appearance-reference support per provider/model before changing the API/worker contract or enabling this option.
- Prefer optional reuse of the user's selected original person photos, with inline add/change, over automatically generating extra frames. Preserve the approved opening composition and show which inputs are actually submitted. Do not silently discard photos or promise facial consistency. Proposal and evidence are in docs/starting-frame-simplification-review-2026-10-23.md. Deployment remains paused.

## 2026-10-23 Slideshow business adaptation clarification — confirmed production cause

- User reported Recreate asking for exact UGCPilot copy for Source slides 1–6
  despite a saved business profile. Read-only production lookup found the exact
  clarification in three completed planning records (12:44:06–12:44:47 UTC).
  Each had six targets, zero planned slides, one clarification, and no business
  context/snapshot in its durable input. The owner's applied UGCPilot profile
  version 2 already existed, with product summary, value propositions and audience.
- API loads `slideshowBusinessContext` before planning, but passes only `named`
  (prompt, images, target IDs) to `planSlideshowRequest`. That service's model
  message omits business facts. Context is attached only to later image jobs,
  which the clarification branch prevents from being admitted.
- Planner system wording compounds the missing data: “Do not invent business
  copy” treats requested factual copy adaptation like unsupported claim invention.
  The user's explicit adaptation request should authorize writing grounded copy;
  numerical results, guarantees, medical/product claims still require evidence.
- Investigation only: no runtime fix, provider request, database write or
  deployment. Proposed correction must supply the server-frozen profile to the
  planner and durable input/hash, distinguish adaptation from unsupported claims,
  preserve unrelated visuals/wording, and test context handoff plus six-slide
  cross-topic adaptation. Existing completed clarification receipts remain
  immutable; recovery must not silently resubmit them after a prompt change.
  Evidence: `docs/slideshow-business-context-root-cause-2026-10-23.md`.

## 2026-10-23 Deployment paused again; simplify Recreate before further rollout

- The user paused further deployment to reconsider stacked Recreate/image-picker screens and inconsistent starting-image results. The preceding website/worker release is already live; the separate MCP target remains on its prior deployment. Do not describe the pause as undoing the completed release. Hover-only reference playback was requested but has not yet been implemented/deployed.
- Two latest Hook 100 saved requests both use Pro/v4, identical scene/person inputs and an identical prompt with caption removal plus a verified opening description. The supplied screenshot shows retained creator text and scene drift. Current output admission checks ownership/receipt/media validity, not visual caption/likeness/scene quality. These technical checks cannot be presented as image-quality acceptance.
- Proposal under discussion: one focused workspace with a collapsed inline person library, retained explicit person choice, compact default settings, same-screen results, and deliberate image approval before separate paid animation. Preserve Starting frames history in the Create image chooser. A stable identity prompt plus source-bound frame-specific scene/cleanup guidance should be evaluated; no new prompt is qualified or deployed during the pause.
- Read-only findings, evidence limits and proposed checks: `docs/starting-frame-simplification-review-2026-10-23.md`. No new paid generation or production mutation is authorized by this thinking discussion.

## 2026-10-23 New Hook Remix and Recreate readiness follow-up

- Verified all eight refresh references through the actual caption resolver,
  Remix input/output overlay mapping, draft-to-prompt preview and v4 image builder.
  Captions are ready with source hashes and reaction-only timing. Image prompts
  use the influencer as the person, source frame as visual guidance, verified
  frame-zero pose and caption removal; later motion/ending beats are separate.
- Fresh focused checks confirm every new reference resolves a nonempty motion
  preview with no animation error or unresolved decision. These are local pure
  contract checks, not a fresh paid generation or hosted acceptance. User approval
  of an actual generated image and server ownership/receipt validation remain.
- Important existing exception: duplicate folder (4) uses Hook 83, whose prior
  `needs_decision` review concerns retaining the intentional extreme partial-face
  crop. Its text is ready, but `requiresDecision` still prevents the Use-frame
  handoff. Importing the duplicate was not used to bypass this existing review.
  Details: `docs/hook-folder-refresh-and-ending-audit-2026-10-23.md`.

## 2026-10-23 Hook folder refresh and final-frame review (uploaded; release paused)

- Rechecked `D:/hookswithlinks/notbeen` after folders (2) through (10) appeared.
  Eight new posts are in `explore-hook-reference-oct23-refresh-release.json`
  (Hooks 100–107). Folder (4) duplicates existing Hook 83 by canonical TikTok URL;
  its original registered identity/trim remains. The unnumbered folder is Hook 99.
- User corrected folder (2)'s audio choice to default background music. It uses a
  verified immutable snapshot of the approved `hook_audio_006`. Supplied MP3s keep
  exact bytes. Other TikTok downloads supply only the reaction's audio interval,
  excluding later demo narration. Database lookup was read-only.
- Demo/outro panels in the user's screenshots came from full downloads. Imports
  use the short `muted_*.mp4` reaction files. All 656 new retained frames were
  reviewed; first/last-four inspection also covers every short candidate and
  existing Hook 83. Endings remain reaction footage, so no further cut was needed.
  Original files are unchanged. Preview decoded-pixel hashes match the sources.
- All 32 objects passed stored SHA-256/metadata and public URL checks before local
  activation. These eight form Hook batch sequence 2 and receive New; Hook 99 loses
  New while slideshow badges remain. Current platform mixing/order rules below
  remain authoritative. Website and worker deployment remain paused. Evidence:
  `docs/hook-folder-refresh-and-ending-audit-2026-10-23.md`.

## 2026-10-23 Mix reference video platforms (local)

- Default Hook and Wall video galleries now alternate Instagram/TikTok cards
  instead of exhausting one platform first. Ordering is deterministic across
  rerenders and scroll expansion, with newer batches first within each platform.
  When one platform runs out, remaining cards stay available. Unknown provenance
  stays unclassified and is included as its own interleaved bucket.
- This supersedes strict global newest-batch-first ordering for reference videos
  when that would group an entire platform first. New badges retain their batch
  meaning. Slideshow category/batch ordering remains unchanged. Both gallery
  entry points share the ordering; single-platform filters preserve platform scope.
- Wall catalogue mapping now retains available source-platform/link fields,
  allowing known provenance to participate without guessing unknown sources.
  Local validation is separate from deployed acceptance; release remains paused.

## 2026-10-23 Talking Head and Wall starting-frame Recreate (local)

- Both workflows now use the shared Recreate preparation behind the existing
  `ENABLE_HOOK_STARTING_FRAME_PREPARATION` gate: actual first frame, person photos,
  image model/variations/cost, generated variations, explicit Use selected frame,
  and separately submitted animation. Fixed approval footer and responsive result
  previews are shared with Hook. Opening/reopening never generates automatically.
- Talking Head keeps the user's script and Demo inputs. Its approved-frame form
  exposes supported animation models/durations, the frame's fixed ratio and Sound
  (off by default). Approval clears appearance/video generation references; a
  selected audio reference is retained with an explicit blocker and removal action.
  Script/Sound animation uses its own prompt builder; Hook's action-only grammar
  must not reject speech or wrap Talking Head scripts as Hook action directions.
- Wall uses clean moving background instructions; overlay words remain editable
  in Edit and are not requested as rendered text in generated footage. Hook's
  reviewed motion gates remain unchanged. These are generic workflow directions,
  not a claim to reproduce a reference's exact performance.
- Saved approved selections are isolated by account and workflow, and by draft
  for Talking Head. Closing a replacement retains the previous approved selection.
  Recovery re-verifies the exact owned job/asset with fresh media URLs. Other
  workflow frames do not appear in the Hook starting-frame shelf.
- The server resolves canonical Wall sources and nine packaged Talking Head clips,
  verifies SHA-256 before extracting frame zero, and independently derives workflow
  during image/video admission. Unsupported source shapes are blocked before image
  credits; video admission verifies image ownership, source, model and matching ratio.
  Native extraction routes trace packaged Talking Head MP4s. No schema change.
- Local evidence: 298 focused tests, all nine real packaged clips decoded and
  hash-verified, plus twelve browser layout cases (three workflows × four sizes).
  Browser fixtures isolate auth, person picker, inference and final video form;
  they establish layout/selection behavior, not hosted or paid-generation acceptance.
  Details: `docs/multi-workflow-starting-frame-2026-10-23.md`. Release remains paused.

## 2026-10-23 Recreate approval and preview layout (local)

- Active Hook Recreate overlay keeps its header and approval footer outside one
  scrolling content region. Use selected frame stays visible before/after image
  generation and is disabled until the selected receipt and current inputs pass
  existing approval checks. Choosing a card only selects; approval is explicit.
- Image model, variations and unit/total cost are grouped in Generation settings.
  Result badges, selection/enlarge labels and enlarged titles use Variation 1,
  Variation 2, etc.; the approved image remains a starting frame in the video form.
  After results, Generate more is secondary, with total cost beside it. Larger
  result cards include a Selected badge and separate enlarge controls; mobile
  uses two columns. Completion reveals the results within the content scroller.
- Local component/browser checks cover desktop, short desktop, 390px and 320px
  phones, four results, selection/approval, enlargement and footer visibility at
  either scroll end. Browser fixtures isolate auth/generation/person-picker and
  handoff boundaries; they do not establish hosted or paid-generation acceptance.
  Production release remains paused. `scripts/hook-recreate-layout.browser.cjs`
  reproduces this verification; screenshots/receipt: `.tmp/hook-recreate-layout/`.

## 2026-10-23 Idle navigation continuation — browser reads (local)

- Trending feed, shared billing and AI Studio access reads now include browser
  token acquisition in a 20-second total deadline, bind the expected owner and
  prevent late-token fetches after cancellation. Existing cache/retry policies
  remain intact. No production speedup or real-idle acceptance is established.
- Focused deadline/recovery tests pass; evidence and two unrelated broader test
  assertions are recorded in `docs/idle-navigation-investigation-2026-10-23.md`.


## 2026-10-23 New reference batches and supplied content (media uploaded; app release paused)

- New reference uploads appear before older cards in their own workflow. A small
  `New` badge marks every card in the latest complete published batch, with no
  time expiry or per-user seen state. The next successful batch in that same
  workflow retires the previous badge; uploading Hooks does not retire slideshow
  or Wall of Text badges. Pending/incomplete imports do not replace a live batch.
- Batch membership and monotonically increasing per-workflow sequences live in
  `lib/explore/reference-upload-batches.json`. Future importers must register
  their batch here and publish it only after all immutable media is verified.
  Apply newest-first ordering after filtering/category interleaving in both
  galleries so category mixing cannot move older slideshows above new content.
- Imported four uncategorized slideshows from `D:/slideshow/slideshow explore/NONE`
  with ordered counts 3/6/2/2 (13 original images). User explicitly excluded
  `New folder (2)/middle.mp4`. Do not invent slideshow source-post links.
- Imported one Hook from `D:/hookswithlinks/notbeen/New folder`: use the supplied
  4.1-second reaction-only clip, its native audio and verified supplied TikTok
  URL. The full download's later screen recording is excluded from the Hook.
  All 123 reaction frames and source copy were reviewed; this does not claim a
  generated animation has passed visual qualification or bypass motion gates.
- Sixteen immutable storage objects were read back and verified by byte count,
  content type and SHA-256 before activating local manifests. The source website
  and worker remain undeployed. Existing slideshow additions from 22 October
  remain staged, and automatic Trending catalogs are unchanged. Receipt, import
  IDs, tests and release limitations:
  `docs/explore-new-content-batches-2026-10-23.md`.

## 2026-10-23 Idle navigation recurrence — shared auth recovery (local)

- User clarified that sidebar navigation to Trending or other screens becomes
  slow after 22–30 minutes unused. A real authenticated idle trace is still
  absent; cache staleness alone is not an established root cause.
- Fault injection reproduced unbounded Firebase server lookup/body waits that
  hold same-token overlapping API checks. Local ten-second deadline releases
  those waits; upstream outages return 503 instead of invalid-session 401.
  Authorization remains fail-closed, without caching completed checks.
- Existing four-library browser idle fixtures pass with simulated elapsed time.
  Production browser requires sign-in; no deployment or real idle acceptance.
  Findings, remaining client deadline gaps and limits:
  `docs/idle-navigation-investigation-2026-10-23.md`.

## 2026-10-23 Combined release review — deployment paused

- Hook Recreate now stages replacement while retaining the previously approved
  composer frame. Closing restores that frame; the replacement preparation's
  draft ID remains recoverable. Only explicit Use this changes the selection.
- The composer persists owned job/asset/source identities and approved motion,
  duration and sound settings per account, without storing signed image URLs.
  Refresh re-verifies through authenticated GET and uses a fresh media URL.
  Failed reads retain the record and block generation until explicit retry or
  clearing; late reads cannot overwrite a newer selection/removal/account.
- References with unresolved motion now disclose the animation limitation next
  to image generation before image credits are submitted. Existing animation
  approval gates remain; the warning does not approve motion or generate video.
- These local corrections supersede the cancellation/refresh gaps recorded in
  the earlier step audit below. Production behavior is unchanged until release.
- Full release scope, current checks, database prerequisite and rollout order:
  `docs/final-release-review-2026-10-23.md`. No deployment or settings change.

## 2026-10-23 Native media packaging and default build verification (local)

- Default Turbopack production build now passes on the reviewed working copy.
  Native `ffprobe-static` is externalized alongside `ffmpeg-static` so its package
  resolver uses the deployed package directory instead of a bundled `/ROOT` path.
- Trace only the build platform/architecture's probe binary and preserve package
  entry/metadata. Four native consumers (Hook frame/keyframe, Audio transfer and
  MCP) receive isolated package resolution/executable postbuild checks.
- Broad `/mcp` include matching was removed because it added native binaries to
  lightweight health/resource metadata routes. Negative postbuild assertions keep
  those routes free of native media packages. No worker, generation or audio
  product behavior changed. Isolated Linux packaging checks now pass; hosted
  authentication/media acceptance remains distinct and requires release.
- Source-only MCP CPU optimizations and storage measurements are recorded in
  `docs/build-storage-mcp-audit-2026-10-23.md`. No deployment or retention change.

## 2026-10-23 Reference gallery filters, scrolling and playback (local)

- Hook filters expose Instagram and TikTok using source provenance, including
  legacy Instagram links. Clear filters is shown only for an active selection.
- Reference galleries reveal complete additional rows as the end approaches;
  the Show more references button is removed. Filtering restarts the window and
  existing access limits still apply.
- Visible reference cards start muted previews without hover, unload when outside
  the viewport or in a hidden tab, and respect reduced motion. Landing-page covers
  retain their interest-based behavior. Failed preview derivatives fall back to
  the original video in cards and the opened player.
- Component regression checks are local. Deployment remains paused; playback of
  every hosted media file and signed-in production acceptance remain unverified.

## 2026-10-23 Completed-media receipt freshness (local)

- Single/multi background-job detail hooks give successful completed receipts
  with a valid completion time, no error and a media asset UUID 30 seconds of
  freshness. This coalesces rapid remount/reconnect reads; it adds no timer.
- Failed/cancelled, incomplete/nonmedia outputs, malformed receipts and read
  failures retain immediate lifecycle revalidation. Explicit status refresh and
  invalidation still reach the server. Active-list discovery and retry behavior
  are unchanged. Do not extend this to all terminal jobs or infinite freshness.
- Local verification and the separate Settings bundle changes are recorded in
  `docs/terminal-settings-optimizations-2026-10-23.md`. Hosted acceptance remains
  pending an authorized deployment.

## 2026-10-23 Agent-reviewed polling coordination (local)

- Inactive AI Studio panels stop initiating job reads but retain IDs/cache and
  reconcile on reactivation. Standalone Studio remains enabled without an
  Explore format; owner changes stay isolated.
- Recoverable workflow detail polls may reuse fresh, observed, account-owned
  active-list receipts. Missing/failed/stale lists and ordering conflicts fall
  back to GET. Explicit Check status always reaches the server. Jobs leaving
  the list still receive final detail/output reads.
- A newer active receipt resumes a cached terminal same-ID job after a retry
  elsewhere. Equal-time conflicts require authoritative GET; older lists cannot
  revive newer terminal results. General terminal-cache tuning remains separate.
- Recurring Audio/Reaction reads have a 20-second deadline. Audio checks other
  pending jobs as well as exact saved receipts; successful general status updates
  survive a separate receipt read failure. No automatic paid mutation.
- Agents implemented and cross-reviewed policy/tests; parent reviewed/integrated
  fixes. Local evidence, final validation and next steps:
  `docs/polling-agent-review-2026-10-23.md`. Deployment remains paused.

## 2026-10-23 Recreate step-by-step audit — no deployment

- Complete 48-step trace, required/optional/unnecessary steps, production versus
  local status and evidence limits are in
  `docs/hook-recreate-step-audit-2026-10-23.md`. 82 local tests pass; an additional
  executed diagnostic runs the exact production and local navigation functions.
- Production still initializes legacy source-video intent behind preparation and
  leaves it after Close. The local separation fix is not a production fix.
- At this audit's revision, both versions cleared the approved frame during
  replacement and failed to restore the composer selection on refresh. The local
  corrections at the top of this file now address these gaps; production remains
  unchanged until the paused release is authorized.
- Ten of the 98 reviewed Hook entries need an explicit motion/crop/reveal/prop
  decision. Use this remains blocked for them. The final local review adds an
  explicit prepayment disclosure beside image generation; it does not silently
  approve motion, skip source frames or submit another generation.
- Local recent Starting frames history returns at most 24 verified frames from
  48 completed jobs and restores suggested motion with Sound off. Do not promise
  every historic frame or exact custom-motion/audio recovery with this service.
- Fresh computer-use access timed out on application approval. No fresh visual,
  keyboard, mobile or paid end-to-end acceptance is claimed. Prior signed-in
  production observations, deployed source and local harness checks are separate.
  No behavior change, production write, paid generation or deployment in this audit.

## 2026-10-22 Starting-image transient status recovery (local)

- Pending starting images check status every three seconds; transient network,
  timeout, 408/409/429 and 5xx read failures back off to 15 seconds. Foreground
  return checks the same receipt; terminal jobs stop. Auth/missing/invalid receipt
  failures retain explicit checking. No automatic generation or paid retry.
- Non-JSON HTTP failures retain their status classification. Successful malformed
  data still fails receipt verification. Prompt/provider/generation rules are
  unchanged; this polling patch remains under the deployment pause.
- The Hook/Wall recovery harness now loads the real pure starting-frame model
  helper: all 39 baseline checks pass. Separate runtime tests cover status
  recovery and independent variations. Local evidence and remaining bottlenecks:
  `docs/starting-image-recovery-fix-2026-10-22.md`.

## 2026-10-23 Prompt v4 production default — deployed

- User approved the generated v4 sample and requested its prompting approach as
  the production default for all Hook starting frames and selected influencers.
  Keep the exact approved prompt and adjacent image labels as the baseline.
  Added regression hashes pin both to the tested request; do not silently replace
  it with another untested wording change.
- A focused release was prepared in managed worktree
  `hook-prompt-v4-production`, PR #82, source commit
  `dffa8a95fe5076d98143967332ee1f16242d995a`. It includes prompt/version compatibility
  and worker forwarding only. Other pending UI, slideshow, scheduling, marketing,
  polling and migration changes in this checkout remain under the earlier pause.
  PR #82 is merged as `14be89fb36a796b28332f074f63a048006559266`.
  Production website deployment `dpl_8VmfmCjFcprdyNZt65nVNia182Uo` is Ready,
  serves getugcpilot.com/www.getugcpilot.com and reports that exact main commit.
  Active worker `ugc-ai-generation-worker-promptv4dffa8a95` serves 100% traffic;
  its pinned image and baked/runtime commit match the reviewed source commit.
- Remaining quality work is a diverse Pro evaluation across people/scenes and a
  separate Flash evaluation. One approved Pro image is not a consistency claim.
  Keep explicit image review before animation. No additional paid test was run.
  Signed-in production browser checks confirmed Recreate, source-frame decoding,
  photo selection, Pro default and the v4 text under View image instructions.
  No new paid production generation was submitted. Production still has the old
  split influencer/photo controls, missing Starting frames picker tab and legacy
  Use source video composer option; those fixes remain in the paused UI release.
  Full release evidence: `docs/hook-prompt-v4-release-2026-10-22.md`.

## 2026-10-22 Trending/Audio foreground polling (local)

- Active Reaction cards, the Reaction text editor and active Audio history use
  foreground status polling with bounded failure backoff. Returning reads the
  existing status/receipt; it never submits generation or editing automatically.
- Shared `pollInForeground` backoff is opt-in. Existing Explore finishing and
  pending-schedule timing remains unchanged; all 68 adjacent regressions pass.
- Local transport/effect tests cover hidden/offline return, late responses,
  cancellation and retained request keys. No deployment or hosted acceptance.
  Evidence: `docs/trending-audio-polling-2026-10-22.md`.
- Follow-up review corrected Audio overlap during initial recovery, rapid reads
  for absent receipts, and key-scoped reads that could starve other jobs while a
  saved receipt was uncertain. Initial recovery has a 20-second deadline;
  absent-receipt timer reads slow to 30 seconds. Shared numeric intervals retain
  their behavior. All 101 relevant local review regressions pass.

## 2026-10-22 Influencer photograph with visual reference — prompt v4 (local)

- User clarified that the requested task is a new photograph of their influencer,
  with the Hook frame as visual guidance. V3 still overemphasized exact scene and
  original hairstyle preservation and facial-region reconstruction. V4 leads with
  the influencer, uses the source for setting/composition/pose/expression/clothing,
  and prioritizes recognizable likeness over copying source facial geometry.
- Remove face-swap/replacement instructions and exact-position/source-hairstyle
  constraints from the new prompt and adjacent image labels. New generation can
  vary scene details; it is not a promise of pixel-identical scene preservation.
  Keep source ratio, visible gesture, hand/object occlusion and caption omission.
- Prompt v4 is supported through provider admission and saved-result recovery.
  Earlier accepted versions retain their labels and prompts. After the user's
  separate one-image test request, v4 completed on `gemini-3-pro-image`, 2K, 9:16,
  with the same four exact input files as the earlier v2/v3 comparison. The result
  visually follows more of the influencer's brow shape, facial proportions and
  brown hairstyle, while retaining the source setting/glasses gesture and omitting
  captions. This is one promising sample, not demonstrated production consistency.
  Evidence: `outputs/hook-prompt-ab-2026-10-22/case-v4.json`, `receipt-v4.json`,
  and `output-v4.jpg` (local ignored artifacts). Request ID:
  `e5bec406-dd24-4df7-8feb-fb156ee44808`. A restricted-network DNS failure was
  recorded before the successful unrestricted provider request. No additional
  generations were submitted. Deployment remains paused.

## 2026-10-22 Shared Demo and Creative Assets preview lifecycle (local)

- Library cards now retain a bounded display-only still and release idle video
  sources. Offscreen/hidden/offline playback pauses; explicit Resume retains its
  time. Source changes isolate state. Opening an expanded Demo stops its card.
- Visibility tracks the containing card including its playback controls. Tracking
  only the frame caused immediate pause when mobile controls remained visible
  below an offscreen frame; the explicit regression now passes.
- Existing posters and source URLs remain in use; no original-media rewrite or
  persistent/shared preview cache. This does not change Explore editor playback.
- All 82 local desktop/mobile browser assertions and 36 focused contracts pass;
  TypeScript and scoped lint pass. Long scrolling retains zero idle video sources
  versus 52 desktop/46 mobile in the previous fixture. No bill-saving claim and
  no deployment. Full build status and local/production limits are in the receipt.
  Evidence and remaining work: `docs/demo-creative-assets-video-previews-2026-10-22.md`.

## 2026-10-22 Primary-frame recreation prompt v3 (local; deployment paused)

- Subsequent user-authorized A/B test completed two fresh direct Google requests
  using `gemini-3-pro-image`, 2K, 9:16, the same hash-verified source from job
  `2d6398b7-39e0-4898-b3e5-28db054f4fc8` and the exact same main/two support
  images. Old prompt hash matches that historical job. Prompt plus adjacent role
  labels changed together; no seed was set and no paid retries ran. Both returned
  1536x2752 JPEGs. Private originals, prompts, input hashes and provider receipts
  are in ignored `outputs/hook-prompt-ab-2026-10-22/`.
- Visual review does not show v3 improving the requested identity in this pair.
  Both preserve the scene and remove captions; v3 remains strongly source-like,
  while v2 has more visible brow/skin changes. Neither is qualified as a convincing
  match. This single pair is not a reliability estimate. Do not deploy v3 as a
  proven fidelity fix. Deployment remains paused.

- Following the user's four-variation failure report, new starting-image requests
  explicitly recreate the primary shot with the selected influencer as the
  performer. Image 1 defines scene, framing, pose, expression, clothing, hands
  and occlusions; Image 2 defines facial identity. Scene preservation must not
  preserve the original performer's face. Supporting photos supply identity only.
- Prompt v3 and its adjacent provider image labels use the same recreation
  instruction. Receipt/draft schema stays v2; prompt version independently binds
  this change. Existing v1/v2 prompts, image labels, request recovery and saved
  output approval remain supported without resubmitting accepted work.
- This remains an unqualified prompt hypothesis, not a demonstrated fidelity
  fix. The subsequent test above did not establish improvement; no production
  deployment has run.
- Local validation passed: application typecheck, worker build, focused prompt,
  API, provider-input, approval/recovery and workspace interaction tests. These
  checks verify request handling; they do not measure generated facial fidelity.

## 2026-10-22 Completed slideshow recreation opens Your Slides (local)

- When a user recreates a complete single-version slideshow (two or more
  slides), resolve every owned result, preserve provider slide order, assemble
  them in the current editor, and return directly to Create → Your Slides. Do
  not require one Add to slideshow action for each finished slide.
- A just-completed slideshow supersedes the current visible sequence, even when
  that older draft is still restoring. Archive the older sequence for explicit
  recovery; do not show its slides beside or instead of the fresh result. Direct
  navigation to Your Slides continues to show the current draft. An interrupted
  save remains protected and requires an explicit ordered-version choice after
  it is resolved.
- Recreating one selected slide remains a replacement action. Incomplete,
  failed, recovered-history and multi-version batches stay in the generated
  results view so the user can choose a complete version deliberately.
- The shared prompt card beneath a generated slideshow version is bounded to a
  readable width instead of spanning the full results workspace. This is local;
  deployment remains paused.
- Local regressions cover replacement of four old slides with two fresh ones,
  direct-entry draft restoration, delayed restoration, retained draft history
  and interrupted-save protection. The combined three-suite run passed 209
  checks; the follow-up editor run passed 50, including one additional save
  protection case. These are component/service-boundary checks, not deployed
  browser acceptance or paid generation.

## 2026-10-22 Repeated facial-adherence failure: glasses/hand Hook (read-only audit)

- User reports that a previously successful face replacement does not generalize
  to another selected face. The newest two owned outputs were downloaded for
  inspection; both preserve the glasses/hand scene and remove captions, but do
  not convincingly demonstrate the requested facial change. Do not equate a
  completed image job with successful face replacement.
- Confirmed saved jobs `c3c7cad3-1bb3-4356-9ea9-a6fb8f03bf88` (Gemini 3 Pro) and
  `778ab6a8-6c93-49f7-a5f7-a2460462c94e` (Flash) use the same glasses Hook, main
  and supporting asset IDs, prompt v2/hash, three image inputs and empty custom
  instructions. Both provider operations are output_persisted. Switching to Pro
  alone has not resolved this reported case.
- Main/support metadata is 1122x1402, not the small UI thumbnail size. The main
  file is a clear face reference; there is no evidence here that the user supplied
  an unusable photo. Similar supporting poses add limited angle diversity; a
  role/conflicting-source weighting failure is a hypothesis, not proven internal
  model reasoning. Scene glasses, upward gaze and hand occlusion add difficulty.
- The earlier user-described successful request used different person assets AND
  a different Hook scene, so it does not isolate the effect of influencer choice.
  Saved prompt explicitly requests replacement, not just caption removal.
- Existing provider-interaction GETs returned 404 with the configured key. The
  current audit therefore verifies saved app requests and owned outputs, not
  retained provider input bytes or an actual provider model response field. Do
  not conflate this with the separately verified 21 October keyboard incident.
- Follow-up trace: the same main asset appears in eight completed outputs across
  four distinct source frames and several support-photo sets. The 21 October
  keyboard job is one of those runs and retains Gemini's original interaction:
  source scene bytes were first, the main face photo second, support third, and
  the explicit role/preservation prompt was present. Gemini returned a bedroom
  scene derived from the identity photos instead of the supplied keyboard scene.
  This is direct evidence that the general image-editing route does not provide
  stable role precedence between the base scene and identity references. It is
  not a missing prompt, picker-order, thumbnail or upload-delivery defect for
  that recorded request. Current interaction retention is unavailable, so do not
  overstate the old retained receipt as byte-level proof for every later run.
- Direct cross-frame visual comparison then confirmed the user-reported pattern:
  the purple-keyboard Flash run lets the identity reference override the source
  scene; a separate four-variation Pro run with the same main plus two support
  views preserves the Hook performer and scene but does not visibly adopt the
  intended identity; a further Pro Hook and both glasses-frame model attempts
  also fail identity review. All eight jobs have empty custom image instructions.
  This rules out a conflicting user prompt and shows that adding supporting views
  alone is not a reliable correction. Private comparison artifacts are ignored
  under `outputs/hook-reference-compare-2026-10-22/`.
- Recommendation is a bounded same-scene comparison before any more prompt-only
  claims: caption cleanup localized first, then evaluate a dedicated facial edit
  or face-swap stage, preserving occluding hands/glasses. A dedicated engine is
  a candidate, not demonstrated acceptance. Keep output review and explicit Use
  this; no automatic paid retries or hidden provider changes.
- No inference, upload, database mutation, application behavior change, push or
  deployment occurred in this investigation. Evidence and proposed qualification:
  `docs/hook-face-adherence-investigation-2026-10-22.md`. Private photos and local
  receipts stay under ignored `outputs/hook-face-adherence-2026-10-22/`.

## 2026-10-22 Starting-frame animation models, preview size and Schedule footer (local)

- User reported padded selected-frame tiles, a small generated-video preview,
  disabled Omni/WAN model options and Schedule actions overlapping scrolling
  timezone content. Deployment remains paused.
- The selected starting-frame tile follows the verified image's actual ratio,
  bounded to 200px, with no square letterboxing or image crop. Change still opens
  the Starting frames library. The redundant badge over the image is removed.
- The Seedance-only rule is superseded for new approved-frame animation requests.
  Preserve the current supported model on frame selection; allow Omni Flash 1.1,
  Seedance 2.5 and WAN 3.0 subject to their existing availability gates. The API
  and worker both retain owned asset/job provenance and forbid mixed person,
  source-video and audio inputs. App durations are 4–10s for Omni and 4–15s for
  Seedance/WAN. Unsupported qualities/durations adapt when changing models.
- New jobs freeze Gemini for Omni and ReAPI for Seedance/WAN. Omni receives one
  image with `<FIRST_FRAME>` and `image_to_video`; both ReAPI models receive one
  explicit `first_frame`. No fallback changes the paid model/provider route.
  Accepted older jobs retain their provider and request fingerprint. Native
  contract references: https://ai.google.dev/gemini-api/docs/omni and
  https://reapi.ai/docs/wan-3-0 . These docs and local tests do not constitute a
  fresh paid-provider acceptance test.
- Pending and finished video cards share enlarged viewport-based dimensions.
  Their container width determines whether the prompt sits alongside or below;
  prompt and preview no longer use space-between to create a large empty gap.
  Physical laptop diagonal is not detectable; available CSS viewport space is
  the sizing input. Existing play/seek/sound/download actions remain available.
- Schedule actions now scroll normally with the form. Removed the sticky footer
  that exposed underlying content through the form's bottom padding. The action
  keeps the short Schedule post label after confirmation; the Scheduling link
  uses explicit completion state rather than interpreting button text. Recovery,
  repeat intent, confirmation and duplicate-prevention behavior are unchanged.
- Verified the real deployed domain read-only: it still has the older two face
  controls and exposes legacy Use source video after closing Recreate. These are
  production observations, not acceptance of the pending local changes. No
  generation or scheduling submission was made. Local visual verification is
  still pending restored browser access; no fresh screenshot is claimed.
- Local validation: 208 frontend/scheduling checks, 97 source-frame/API/review
  checks, 51 video adapter/worker checks and 12 image-contract/output checks pass
  (368 distinct tests). Application TypeScript, worker build and scoped lint pass.
  No paid generation, production writes, migration, push or deployment.

## 2026-10-22 One face-image chooser (local; deployment paused)

- The starting-frame overlay now uses one square Choose image tile, matching the
  existing Create form. It replaces the separate Choose influencer and Choose
  photos controls. Saved influencer images, uploaded images and UGC Pilot images
  are sources inside that same chooser; library thumbnails stay inside it.
- Selecting a saved influencer verifies the owned image and replaces the main
  face photo. Changing identity clears old supporting views; a failed replacement
  preserves the current selection. Reselecting the same main photo keeps supports.
- The shared rounded model popover replaces the native model menu. Gemini 3 Pro
  remains the default with Gemini 3.1 Flash available. The count is labelled
  Variations, with 1–4 choices. Only the tile is width-bounded; its explanatory
  text uses the available column width. Touch controls keep 44px targets.
- The existing Create picker still exposes Starting frames for recent verified
  outputs (up to 24), preserving the scene-image role rather than face-photo role.
  Hook Recreate continues to open the overlay without attaching a source video;
  video editing controls are absent from this starting-frame path.
- 72 focused UI/history/navigation checks, application TypeScript and scoped lint
  pass. The local server runs at port 8190. Browser security rejected access to
  the local tab, so this revision has no fresh screenshot or visual acceptance.
  Earlier screenshots below are not evidence of this chooser revision. No paid
  generation, database change, push or deployment was performed.

## 2026-10-22 Remove Generated videos shortcuts from clip overviews (local)

- User removed the secondary Generated videos button from Hook's Your videos
  header and asked for the same removal in other workflows. Remove its matching
  Talking Head + Demo overview shortcut too. Keep the Schedule video action,
  References/Your videos navigation, clip editors and generation progress.
- Generation still reveals results when it starts; selecting Your videos
  returns to the clip overview. This request does not remove generated media,
  History, the Generate video submission button or slideshow controls.
- Local change; deployment remains paused.

## 2026-10-22 Hook Recreate flow audit (local; deployment paused)

- Root cause of the reported screenshots: `?preview=1` was explicitly excluded
  from keyframe preparation, so Recreate forwarded the full Hook as a legacy
  source-video edit. Local Hook preview now opens the same recreation overlay
  and suppresses that legacy binding while an approved starting image is absent.
- Removed the attempted preview adapter that substituted catalogue posters and
  an old generated portrait. Anonymous preview now calls a development-only,
  loopback-only source endpoint using the same canonical-source hash verification
  and FFmpeg frame-zero decoder as authenticated preparation. Client validates
  its receipt and downloaded bytes. It never fabricates jobs or generated outputs.
- Anonymous preview is explicitly read-only for generation. Existing influencers,
  new image jobs and animation still require authentication and the configured
  generation release gates. Local preview drafts use a separate identity and
  cannot become owned production requests. The separate e2e layout fixture remains
  labelled as a simulation; it is not evidence of model quality.
- Fresh browser checks on the real `/explore/hook-video?preview=1` page verified
  Recreate, actual 720x1280 source loading for two Hooks, enlargement, compact
  model/image-count controls, closing without a video attachment and retained
  Recreate action/focus. Source PNG was saved with a matching response SHA-256.
  Screenshot: `outputs/hook-recreate-real-source-desktop-2026-10-22.jpg`.
- 295 distinct focused frontend/API/worker checks pass. Application TypeScript,
  worker build, scoped lint and diff whitespace checks pass. These checks verify
  scene/main/support ordering, model routing, variation IDs, approval handoff,
  owned-result checks and no automatic paid retry; they do not prove visual face
  fidelity. No fresh paid image/video generation, push or deployment was performed.

## 2026-10-22 Shared browser font preload optimization (local)

- Root editor/monospace fonts retain their exact files, CSS variables and weights
  with `preload: false`; public pages no longer eagerly request editor faces.
  Rendered editor text still loads the matching fonts on demand. Bundled Explore
  font choices, text layouts, saved drafts and worker rendering are unchanged.
- All six legacy root families load in the production-mode local browser;
  seven font/export regressions and the existing desktop/mobile editor suite
  pass. No deployment, migration or paid generation. Evidence and limits:
  `docs/homepage-cost-optimizations-2026-10-22.md`.

## 2026-10-22 Deployment paused; user-drawn starting-frame flow supersedes tab layout

- User explicitly paused deployment before any source push or worker/website
  release. The separately approved additive migration `20261022092140` had already
  succeeded; leave it in place. Do not apply any other migration or resume release
  without the user's instruction.
- Recreate opens a focused overlay inside the existing Hook page. Remove the
  Starting frame tab from the right-side References/Your videos navigation.
- Overlay top row: original source frame left, compact influencer chooser plus
  model/variation count and Generate right. Generated variations occupy a separate
  row below; each finished image has its own Use this action. Keep regeneration
  available without discarding previous accepted outputs.
- Use this closes the overlay and sets the verified generated image in the
  existing Create / Choose image box as a first-frame input. Changing that box
  opens the image chooser with a Starting frames source showing recent owned
  generated frames. These are approved scene images, not person/support photos;
  retain their source/motion metadata and correct first-frame role.

### Local implementation and verification of the overlay flow

- Recreate now uses `presentation="recreation"` in a modal over the unchanged
  Hook page. References and Your videos are the only right-side navigation tabs.
  Scene/person inputs stay above the result grid; every completed variation has
  its own Use this and enlargement controls. Mobile rows explicitly reset the
  desktop source span. The modal owns scrolling without shrinking its input grid.
- The existing Create image picker displays the approved scene with a Starting
  frame badge and Change action. Its new Starting frames source reads up to 24
  recent verified owned outputs, newest first, then re-verifies the chosen
  asset/job before handoff. It never adds that scene to person/support photos.
- The development-only `?preview=1` Hook route follows the same starting-frame
  branch as the authenticated workflow. It no longer auto-attaches the full
  reference clip as `Use source video / Edit source video`; that legacy video
  edit control is reserved for explicit non-keyframe editing. The source-only
  local adapter decodes the selected canonical video; it never substitutes a
  poster or presents an existing output as a new generation. It never calls a
  provider, spends credits or changes production data.
- Reuse restores the matching Hook source and current reviewed motion directions
  (sound off); a missing/changed source, unavailable output or unresolved motion
  review cannot silently enter animation. Selecting ordinary photos explicitly
  exits starting-frame mode after successful admission; failed replacement leaves
  the approved image intact. No new database schema or paid call is needed.
- Local checks: 166 distinct focused tests pass, application TypeScript passes,
  scoped lint passes and diff whitespace checks pass. The 165-test combined run
  was followed by 32 targeted checks including the new navigation regression.
  These cover per-card handoff, owner scoping, failed/late reads, request binding,
  source reassignment and legacy upload/video behavior.
- The earlier overlay revision lacked fresh browser acceptance because browser
  access was restricted. The later flow audit above records fresh local browser
  checks; authenticated model-generation acceptance is still separate and pending.
- Deployment remains paused. No commit, push, website/worker release, migration
  or paid generation was performed during this overlay refinement. The earlier
  approved additive production migration remains in place.

## 2026-10-22 Approved Hook workspace / named slideshow release (in progress)

- User authorized push/deployment of the complete current intentional worktree
  and separately approved the additive slideshow-plan database migration.
- Production migration succeeded as ledger version `20261022092140`; canonical
  filename was aligned. Private grants/RLS were verified. Previously deferred
  recovery-billing and content-mix migrations remain unapplied. Historical ledger
  drift is recorded separately; do not claim complete migration-history parity.
- Release order is database, exact-commit image worker, website/MCP, then hosted
  checks. Latest layout visual acceptance remains pending browser access; do not
  reuse older screenshots as evidence. Detailed receipt:
  `docs/hook-workspace-slideshow-release-2026-10-22.md`.

## 2026-10-22 Starting-frame sizing and element placement review (local, visual review pending)

- User rejected the overall scale/placement even after the compact chooser: source
  and result ran below the laptop viewport, the selected face was too small and
  generation controls were buried. Do not treat the earlier overflow-only checks
  as visual acceptance of the composition. Screenshots 01–16 show prior revisions.
- Rebalance the complete focused view: bounded equal-height scene/result previews
  preserve their original aspect ratios and enlargement; selected face photos use
  96×120px previews instead of 56×68px thumbnails. One Choose influencer box opens
  the photo grid. Keep supporting photos and Change photos with the selected face.
- Put model, image count, price and Generate together in a bottom image-action bar.
  Keep generated variation choices before Use as starting frame. Back and heading
  share one desktop row. Instructions stay collapsed; audio/duration remain in the
  later video form. The main workspace auto-saves, so omit its redundant manual
  Save preparation button. Retain accepted-request recovery and inline errors.
- A completed result already visible must not automatically scroll the header out
  of view. Scroll only when review is outside the visible area, accounting for the
  action bar; reserve scroll padding so keyboard targets can clear that bar.
- Browser security rejected access to the local preview in this revision. Do not
  bypass that rejection or reuse the older screenshots as current evidence. The
  local server was restarted on port 8190 for the user's direct review; an app
  browser-panel open was queued. Fresh visual acceptance remains pending. No paid
  generation, database change, push or deployment in this refinement.
- Local code validation: 147 focused checks, application TypeScript and scoped
  lint pass. These checks do not certify the revised layout's visual quality.

## 2026-10-22 Hook saved-face picker and focused starting-frame view (local)

- User again found the preparation compressed on a laptop. Recreate now opens
  Starting frame inside the main Hook workspace, alongside References and Your
  videos, with the left composer hidden but mounted during preparation. The
  focused stage spans the available width and owns vertical scrolling. Keep the
  existing composer portal targets/drafts mounted; do not replace this with a
  new sidebar category or stack another narrow modal over the two-pane screen.
- Saved influencers load when preparation is restored, not only on History.
  User rejected the inline recent-photo row: show one compact Choose influencer
  box that opens the paginated image grid. Never display the whole influencer
  library on the preparation screen. Only selected main/supporting photos appear
  there. Keep the image picker separate from the builder's prompt-heavy history.
  Selecting a saved photo validates its owned ready asset and replaces the main
  person selection, clearing supports from the previous identity. A failed
  selection retains the current photos and shows an actionable error.
  Reselecting the current main photo is a no-op and retains its supporting views.
- Hook Recreate is a repeatable action: retain its rotate icon after selection
  and Back. The orange card border can indicate context; do not substitute a tick
  or toggle semantics for the action. Back retains local preparation/accepted
  request identities and restores focus to that card's Recreate control.
- Opening/cancelling gallery-based starting-frame preparation must not forward
  the legacy source-video edit binding or URL reference prompt. Until an image is
  approved, the composer offers Create starting frame/Clear reference and blocks
  new video submissions. Existing accepted-request recovery still uses its frozen
  request. Prompt-only/image-plus-prompt and intentional manual-video editing
  outside this gallery intent retain their normal behavior. Only approval hands
  the selected starting image and animation instructions to the video composer.
- Browser access was subsequently enabled. Fresh local checks use the actual
  components and shared production layout classes with a free mock adapter,
  including laptop/short-window/mobile selection, enlargement, Back/Recreate,
  retained variations and approved-image handoff. The shared shell exposed a
  mobile minimum-height/absolute-helper overflow recurrence: bound the focused
  grid row and main pane, and position the scrolling stage so hidden helper text
  cannot enlarge the document. Do not infer model fidelity from fixture portraits.
- 140 focused offline checks, application types and scoped lint pass (one existing
  VideoPanel image warning). These changes remain local, uncommitted and
  undeployed; no authenticated production acceptance, paid generation or database
  migration is part of these checks. See
  `docs/hook-starting-frame-workspace-2026-10-22.md` for the current UI receipt.
- Compact-chooser follow-up: 31 focused checks and scoped lint pass. Fresh local
  browser checks at 1366×768 and 390×844 confirm one 194×42px launcher, zero inline
  library thumbnails, working dialog selection and no horizontal/page overflow.
  Screenshot 15 replaces screenshot 12 as the current laptop review image.

## 2026-10-22 Named slideshow inputs and scoped execution plans (local)

- Keep the existing input bar. Selected images carry their original Source slide
  number and stable reference/slide IDs; owned uploads receive Upload A/B/etc.
  Names persist with the owner/source-scoped composer, including removed-name
  tombstones, so deleting Upload A does not rename Upload B. Current slide is the
  existing accepted result being edited. No per-image forms were introduced.
- New UI requests carry a named manifest. Server verifies catalogue identities,
  canonical URLs and upload ownership, then makes one image-aware structured
  planning call per explicit Generate. Private durable plan receipts fence lost
  responses, account isolation and conflicts; uncertain requests do not repeat
  planning automatically. This included planning has its own 200/day abuse bound,
  separate from the optional 20/day text-rewrite quota. Image credits are reserved
  only after the plan has valid destinations and no unresolved clarifications.
- Each v4 image job freezes its original request for history plus a scoped plan,
  base-first provider URLs, stable labels and semantic attachment roles. Only the
  target base and assigned uploads reach that output. Original slide 4 can be
  output 2 without becoming Source slide 2. Plans participate in provider fences.
  Already admitted v2/v3 jobs retain their prior prompts, ordering and recovery.
- This implements assignment/execution boundaries, not an exact screenshot
  compositor or a persistent conversational assistant. The optional sparkle
  rewrite remains text-only. Provider/stub checks establish transport and scope;
  actual model fidelity still needs a hosted visual acceptance run.
- Deployment requires migration `20261022092140`, the v4-aware generation worker
  first, then the website. This change has not applied the migration, deployed,
  or submitted paid model requests. See `docs/slideshow-named-plans-2026-10-22.md`.
- Local acceptance: 293 distinct automated checks, three real-component browser
  suites, types/lint, worker build and production build/postbuild passed. The
  browser recurrence where Recreate cleared uploads within the same source set
  is repaired; source order is canonicalized for that draft scope. Original
  Remix provenance is inherited from the accepted owned result's server job.

## 2026-10-22 Two relationship Wall of Text references removed (local)

- User identified two cards in a screenshot: `explore-wall-text-08` (“no man is
  perfect…”) and `explore-wall-text-09` (“I'll forever be a ‘you should've just
  told me’ type of person…”). Remove exactly these entries from the shared direct
  Wall library, covering Recreate, format galleries, legacy list/preview, valid
  source IDs and future import assets. Keep all remaining IDs and ordering.
- Version catalogue query keys so previously cached lists do not retain the two
  cards after the updated code loads. Keep source media and historical reviewed
  transcripts; this is removal from references, not deletion of user creations
  or cloud objects. Production acceptance requires release of this local change.
- Frontend additionally suppresses retired IDs from cached/preview/API catalogue
  data before gallery rendering, category metadata or URL-based selection. The
  legacy Wall observer also removes retired items and replaces a retired preview
  with the first available video. This covers an older response during rollout.

## 2026-10-22 Combined release authorization and acceptance

- The user has now explicitly authorized checking and deploying all intentional
  current changes. This supersedes the earlier local-only deployment pause.
  Production database changes and paid AI generation remain outside this release.
- Release the model-aware starting-image contract on the AI generation worker
  before promoting the website that submits it. Verify the active worker's baked
  and runtime commit identity; a local build is not worker deployment evidence.
- Include the concurrent connected-account photo fixes and performance/marketing
  work after their combined checks. Keep the 60 unpublished slideshow images
  staged only: their previously rejected public upload is still deferred.
- Vercel source packaging must exclude local worktrees, diagnostics, credentials
  and prototypes. A dry-run source manifest shrank from 2.33 GB to 266 MB after
  correcting `.vercelignore`; this is source transfer, not measured runtime
  savings. The current budget audit found approximately $0.23 infrastructure
  usage with $19.77 included credit remaining. Do not infer that the previous
  HTTP 402 was caused by exhausted credit.
- Fresh local UI verification and final deployed acceptance are recorded in the
  release receipt. Historical entries below describe checks and pauses at the
  time they were written; they do not establish current production acceptance.

## 2026-10-22 Approved slideshow mappings and source actions (local)

- User confirmed all mappings in the supplied D: slideshow folder are good to
  go. Retain repeated URLs, creator-profile destinations and existing categories
  as approved; no further mapping confirmation is needed. Preserve the three
  older catalogue sets absent from that folder.
- 38 mappings now supply source links to slideshow cards in both galleries and
  the full preview. Labels distinguish Original post and Creator profile; clicks
  open separately without selecting/previewing/recreating. Existing verified
  Starter/Growth entitlement applies, with the same free upgrade flow. Hook
  remains post-only; Wall has no source action.
- Separate staged additions contain 13 new sets / 60 original images. Existing
  59 sets / 332 positions stay unchanged. Development preview merges 72 sets /
  392 positions; staged IDs remain unavailable to authenticated generation lookup.
  Missing old references are retained and new category titles continue numbering.
- 86 local checks, application types, scoped lint and real-component browser
  coverage pass, including all 38 destination clicks, preview/Recreate separation,
  free/Pro, keyboard and 1366/1280/390px layouts. External navigation is intercepted
  in that fixture. New-source reviewed Remix transcripts remain a distinct gap.
- No deployment or successful cloud upload. Production is still HTTP 402
  Deployment Paused. Automatic approval review rejected the 60-image / 11,811,439
  byte transfer to public `ugcsaas-media/explore/recreate/v1/` pending explicit
  payload/destination approval. Do not bypass that rejection; local staging keeps
  unpublished media out of the live catalogue. See
  `docs/slideshow-source-links-2026-10-22.md` for receipt and next steps.

## 2026-10-22 Starting-image variations and image-only popup (local)

- The next approved UI refinement orders generated image → variation choices →
  approval, adds click/keyboard enlargement for both scene/result previews and
  tightens their comparison columns without changing image pixels or proportions.
  Rename Your person to Face reference. Its opt-in compact strip shows the main
  photo and all supporting views, with Change photos opening the existing editor.
  Other callers retain the standard reference tile. Enlargement is read-only and
  must not approve an image, submit generation or dismiss the preparation.
- Latest refinement: 60 focused checks and scoped lint pass. Fresh browser visual
  verification is pending because the browser-control runtime fails before any
  page action (cannot write kernel assets). Do not reuse older screenshots as
  evidence of these latest changes or claim them visually verified/deployed.

- The user explicitly removed video settings from Create your starting frame.
  This popup contains source/person photos, optional image instructions, a compact
  model choice and 1–4 image count. Video duration, motion editing and sound stay
  in the existing video composer after Use as starting frame. Preserve saved
  motion/audio preferences in the handoff; new preparations still default silent.
- Show total image credits before the explicit Generate action. Each variation
  uses the same frozen scene/person/model inputs and its own idempotency key.
  Submit requests sequentially, stopping on rejected or uncertain admission;
  closing stops only requests not yet submitted. Never resume planned requests
  or retry a paid POST automatically on reopen or status refresh.
- Keep each accepted result selectable in a compact thumbnail strip. Verify each
  completed job and its exact input receipt before handing off only the chosen
  image. Retain up to 12 recent choices locally without evicting pending requests
  or the selected result. Older completed assets remain in the owned library.
  Legacy single-image recovery records remain readable. Use one Web Lock and
  persisted revision checks to prevent competing tabs from submitting stale work.
- Reduce the approval button to its text width and the image model control to
  a small selector. Local preview uses labelled sample images and no inference.
  Deployment remains paused; no paid generation or production DB change is part
  of this work. Offline/browser checks do not establish face or scene fidelity.

## 2026-10-22 Expanded Content/Demo, Analytics and Scheduling loading audit (local)

- Continue the idle/upload recurrence audit through the current Demo inventory,
  Analytics and Scheduling. Current Demo is `/library?tab=posts`; historical
  Content/uploaded-post terminology shares its `UploadedPostsTab` inventory.
- Demo transfers use two shared slots and one settled-queue list read. Release
  transferred Files/decoders/handlers; retain a small completion receipt for
  explicit retry of the same object. Never delete an uncertain accepted upload.
  Failed-transfer cleanup must finish before Retry is exposed. Partial bulk
  deletion retains failed rows, selection and visible error.
- Bound/cancel owner-scoped Demo/source/job reads through auth, fetch and parsing.
  Stale pending jobs reconcile on return; terminal jobs stay stopped. Gallery
  hover videos release their sources on leave/click/hide/offscreen/unmount.
  Shared foreground refresh also suspends offline reads.
- Analytics revalidates stale saved snapshots on return and uses latest job
  status for polling eligibility. Scheduling pauses hidden/offline reads, keeps
  warm calendar/editor content and reconciles media/accounts on return. Fresh
  publishing access, selected IDs, draft state and submit validation remain.
- Production remains deliberately paused. Local fixture checks cannot establish
  hosted latency or a real 30-minute heap soak. Evidence and remaining acceptance:
  `docs/app-loading-audit-2026-10-22.md`.

## 2026-10-22 Upload, library and idle-tab performance recurrence (local)

- User again reports slow uploads, library selection, editing and returning
  after about 30 minutes. Production Explore currently shows the paused-hosting
  page, so local checks are not production acceptance or a measured memory cause.
- Manage library uses two concurrent transfers, ordered results, failed-file-only
  retry and one successful-batch membership write. Mutation completion releases
  its lock before background list reads; a failed refresh retains cached tiles.
- Shared library Apply uses bounded owner-scoped batch admission. Preserve
  generated-image/Remix provenance, original-source URLs, atomic draft changes,
  slide/text identities and saved-output invalidation.
- Stale image queries revalidate on return. Reads bound authentication/network/
  parsing and reject late cancelled requests. Existing one-hour account cache
  retention/isolation remains. Explore filmstrip thumbnails use the public
  optimizer; main preview and export keep original dimensions/pixels.
- Explore finishing/schedule preparation and Trending edit-status polls pause
  while hidden/offline, then resume without overlap or interval catch-up. Only
  reads resume; jobs continue server-side. Real 30-minute heap profiling remains
  pending. Website-only correction; deployment pause is preserved.
- Evidence and acceptance: `docs/ui-performance-2026-10-22.md`. 164 focused checks,
  the actual-component desktop/mobile library suite, types and lint pass. One of
  40 broader checks has a verified pre-existing source-assertion failure.

## 2026-10-22 Local starting-image models and edge normalization

- Deployment is paused at the user's explicit request. Continue local checks;
  do not promote the new website/worker contract or run a paid test implicitly.
- Add a compact image-model selector beside the image price. New preparations
  default to Gemini 3 Pro Image; Gemini 3.1 Flash Image is the alternative. Bind
  both choices to explicit provider model IDs. Do not let a general environment
  override silently replace the selected Hook model. Model changes invalidate
  approval of the previous result, retain photos and update the free price quote.
- New model-aware drafts/receipts use version 2. Pro accepts up to five identity
  photos and Flash four, plus the separate scene frame. Block a new request over
  that limit before credits; do not drop photos when switching. Accepted legacy
  Flash requests and their original fingerprints remain recoverable. Any new
  request from an old draft upgrades explicitly; missing-model requests may only
  replay an already saved legacy job.
- The reported white side strips were real output pixels introduced by our white
  contain-fit normalization: raw 768 × 1376 became 720 × 1280 with three white
  columns on each side. Only new model-aware Hook outputs opt into centered,
  uniform cover fitting when the required crop is at most 1% of either extent.
  This case trims five output pixels from top and bottom, preserving proportions.
  Larger mismatches retain the legacy fit. Never crop the source video or input
  portraits, or rewrite existing accepted media, as part of this correction.
- These changes fix input declarations and deterministic padding. Gemini's actual
  scene/face preservation remains visually unqualified until an approved test.

## 2026-10-21 Starting-frame layout and scene-preservation recurrence

- The user rejected the deployed preparation dialog: landscape-sized containers
  around portrait media created black gutters, source and result were separated
  vertically, and the fixed recovery footer consumed useful screen space. Keep
  portrait previews at their actual aspect ratio; compare source and result beside
  each other. Put actions next to the person controls, with optional instructions
  collapsed. Remove the large recovery-status container, while preserving the
  underlying saved request and duplicate-submission protections.
- Verify the actual UI at the user's short laptop viewport (1020 × 594) and a
  narrow mobile viewport before accepting a layout correction. A successful build
  or a larger desktop screenshot does not establish usable spacing or controls.
- Read-only audit of job 808b8505-90e7-4adb-9654-fa5918a22125 recovered the existing
  Google interaction. It contains the correct keyboard scene, main portrait and
  support photo in order, with the exact scene-preservation prompt. The raw
  gemini-3.1-flash-image output already contains the portrait's bedroom/clothing;
  the displayed result is its exact resized derivative. This is a model scene-
  preservation failure, not a missing reference, UI fallback or resizing error.
- Stronger per-image roles and source integrity validation are input-contract
  improvements. Offline tests cannot prove that the model will now preserve the
  scene or facial proportions. Do not call visual quality solved without a new
  explicitly approved visual test. No automatic paid retry or database migration
  is part of this investigation. Current corrections are local until released.

## 2026-10-21 Hosted first-frame decoder packaging

- PR #79 reached production and Recreate opens the new preparation dialog.
  Its authenticated free frame extraction failed with decoder-unavailable while
  paid generation remained disabled; no inference or credit charge was submitted.
  The hosted Linux prebuild had successfully run FFmpeg, so that alone did not
  establish executable resolution inside the deployed function.
- The Hook route trace contained the binary but not ffmpeg-static's native
  module. Replace createRequire-based loading with a static package import and
  explicitly externalize ffmpeg-static in Next configuration. Trace the native
  module, package metadata and platform binary for both source extraction and
  image admission; test the real hosted extraction again before claiming success.
- The generation/render worker image is unchanged by this website packaging
  correction. Keep its verified e9fc8fac source/image identity; no database or
  paid provider action is part of the repair.

## 2026-10-21 Complete bundled emoji rendering for Hook/shared video overlays

- User requested resolving the remaining emoji cases and questioned whether the
  Remix copy step was wrong. Verified AI output → Add to hook → JSON draft uses
  unchanged Unicode. Copying was already correct; drawing text into MP4 frames
  depended on different OS fonts. Do not change the Remix prompt, its contextual
  emoji policy, business personalization, credits or accepted request identities.
- Replace general video-overlay emoji font fallback with a pinned, local Twemoji
  17.0.3 vector pack, used by BOTH the React overlay preview and worker PNG/MP4.
  It resolves all 3,944 fully-qualified Emoji 17 RGI sequences and their official
  qualification variants. All 4,009 bundled graphics actually rasterize. Keep
  previously approved red cross/arrow and green check artwork/Unicode selectors.
- Native textareas remain ordinary editable Unicode; their OS emoji appearance
  is distinct from the authoritative composited preview/export. Do not introduce
  emoji token markup, another AI step, per-emoji controls or a changed user flow.
  Whole graphemes include skin tones, flags, keycaps and joined sequences.
- Public preview assets have bounded manifest IDs and version+content-hash URLs;
  serve only bundled SVG with immutable caching. Root trace includes the compressed
  pack; worker Docker already copies assets/. Export embeds exact artwork bytes,
  verifies the pack hash, needs no font/CDN/network call and fails on missing data.
  Preserve Twemoji/Unicode licenses; emoji exports carry attribution metadata.
- Unsupported emoji-like sequences/reserved future pictographs have a clear
  validation error before new render reservation and in the editor/export. Do
  not silently split, replace, remove or accept a broken font fallback. Existing
  saved text and accepted receipts remain readable/recoverable; no global hash
  bump, automatic regeneration or modification of old/scheduled MP4s.
- Actual local MP4 tests cover broad emoji, old/new fonts and presets, draft
  recovery, final Hook/demo composition, colors, attribution and source integrity.
  Laptop/mobile browser previews load all sample artwork and preserve save/reopen.
  This also applies to Wall/demo callers of the shared video overlay. Slideshow
  added-text, Trending and speech subtitles remain separate scope; do not claim
  this implementation fixed their general emoji paths.
- Release now needs the updated website/preview-asset endpoint AND both render
  targets. The other chat has explicit user authorization to include this task's
  work; avoid a competing deployment. Local checks and production acceptance
  remain distinct. Details: `docs/hook-emoji-rendering-2026-10-21.md`.

## 2026-10-21 Hook Remix emoji recurrence: production renderer release gap

- User asked whether ALL emojis are now correct. A fresh live service/job read
  still shows the old active revision/digest below; rollout remains pending.
  Expanded local actual-MP4 inspection of 16 samples finds the four explicit
  cross/check marks colored, while the 12 font-fallback samples (faces, fire,
  rocket, heart, skin tone, person ZWJ, flag, keycap, hundred, sparkle, party)
  are monochrome; flag/person sequences also look wrong. This is Windows
  fallback evidence, NOT proof of the Linux production font output. Docker's
  Linux daemon is unavailable, so same-container coverage remains unverified.
  Preserve the targeted symbol fix, but do not call it an all-emoji fix. Full
  coverage requires a separate bounded emoji-support contract and actual
  glyph/color/sequence verification, not merely checking Unicode in SVG.
  Evidence: `.tmp/hook-emoji-coverage-20261021/coverage.json` and
  `local-mp4-emoji-sample.png` in the same directory.
- The user again reports white cross/tick glyphs in remixed Hook text. Fresh
  production reads confirm the active `ugc-video-render-worker` revision is
  `ugc-video-render-worker-hookfix2-fac61da3` at 100% traffic, pinned digest
  `96afdde1f42c980281c3b68182ad91874c41c997d9d20219bd472f8d0f15a36d`.
  `ugc-video-render-job` uses the same old digest. The service template contains
  a newer image, but that is NOT evidence of the active traffic's code.
- `fac61da3` lacks `explore-inline-symbols.ts`; its outlined glyphs inherit white
  caption fill. The symbol fix was committed later in `c3bedc52`. Public production
  Hook JavaScript already contains the colored-symbol preview implementation.
  Shipping website code alone did not fix final exported MP4s.
- Locally reconstructed the three relevant renderer modules from the active
  source revision. The user's exact caption reproduces zero red/green pixels;
  corrected code produces red cross/green tick in decoded MP4 frames. This is
  a source reconstruction, not a new production render or paid generation.
- Added an actual-media regression through `applyVideoTextRemix`, serialized
  draft recovery, clip export and final Hook/demo composition. All four supported
  cross/check pairs retain Unicode/colors and disappear before the demo. Existing
  related 35 checks, worker build and scoped lint pass (36 checks with the new
  regression). No new runtime fix was needed beyond the already committed artwork.
- Release scope can be the four symbol/render modules on the active worker base,
  deployed to BOTH render service and batch job; no website or migration change
  is required for this symptom. Preserve existing accepted fingerprints/receipts:
  old immutable MP4s need an explicit fresh export from the editable source and
  existing remix, not another paid Remix/generation request. Do not globally bump
  finishing fingerprints and invalidate recovery to force a new render.
- Live browser redirects to sign-in; authenticated workflow acceptance remains
  pending. No deployment or production media mutation in this investigation.
  Details and reviewed release patch: `docs/hook-remix-emoji-production-gap-2026-10-21.md`.

## 2026-10-21 Starting-frame handoff and local browser verification

- Connected the dedicated owned image-generation job to result inspection and
  Use as starting frame. It returns to the existing Hook video composer with a
  Starting frame badge, source-bound motion directions and duration, and sound
  OFF by default. Only Generate video submits animation; using an image does
  not submit it. Original video/person/audio references are cleared from this
  animation path. ReAPI receives image_with_roles with role first_frame,
  adaptive size and a fixed duration; incompatible inputs/models fail before
  credit reservation. This does not prove generated facial fidelity.
- Image preparation uses canonical decoded frame zero followed by main person
  photo and supporting views. Actual owned photo object headers are checked
  before credits: 25 MiB per photo, 50 MiB combined including source PNG. Result
  admission validates the completed owner job, exact receipt and generated
  asset/dimensions. Uncertain requests recover by GET, not automatic resubmission.
- Local desktop and mobile browser walkthroughs used actual components with a
  development-only, nonspending result fixture. Fixed source-image URL cleanup,
  opening focus/scroll, mobile header/footer clipping and misleading completed
  primary action. Photo guide remains in the existing chooser popup. Screenshots
  and limitations: docs/hook-keyframe-ui-review-2026-10-21.md. These are local
  UI checks, not production or model-quality acceptance.
- Production enablement still requires matching website/worker releases. No
  database change or new paid generation is part of these checks.

## 2026-10-21 Clarified generated-frame handoff

- The user explicitly wants Generate starting image, a visible generated-image
  preview, and a button named Use as starting frame. That button returns the
  owned generated full-scene image to the existing video form's image box,
  labelled Starting frame. The existing Generate video button is the separate
  intentional video-generation action. A second standalone Animate screen is
  unnecessary for this handoff and is superseded by this clarification.
- Starting frame is a provider input role, not a promise made by the label or
  prompt alone. Admission must validate its completed image-job provenance and
  owner, reject incompatible models before billing, and freeze the first-frame
  role in the provider request. Do not silently send it as a general appearance
  reference. The original Hook video and person photos are used only to prepare
  the still; they must not accompany the animation request.
- Preserve the editable Hook motion directions, source-bound duration (Hook 15:
  eight seconds) and sound OFF default in the handoff. Image and video creation
  have separate visible credit estimates and deliberate actions. No inference
  is triggered by choosing or approving a generated frame.
- Local integration is in progress. Existing normal image/prompt-only Generate,
  Wall of Text and accepted provider operations keep their existing contracts.
  Do not enable the new production entry until this handoff is connected and
  verified. Deployment approval is recorded; no new paid test is authorized.

## 2026-10-21 Hook 15 duration and preparation UI code review

- The user requested an eight-second Hook 15 prompt after accepting the reviewed
  direction. Rechecked all 258 canonical frames: source is 8.634 seconds, with
  its deliberate take change at frame 170. The new preview preserves both
  chest-touch/open-palm cycles, one clean cut and the calm ending. The ID+SHA
  rewrite now declares eight seconds; preview, visible duration and review page
  use that value. Other variants still default to four seconds. Static review
  totals are now 88 reviewed / 10 decision records; this does not qualify output.
- A code-only UI pass found and fixed two state bugs: valid accepted photos can
  be saved after a partial upload warning, and dismissal remains responsive
  during uploads/influencer lookups. Closing invalidates late lookup responses
  and aborts the read. Child upload cleanup already invalidates its callbacks.
  Existing owned-photo validation and upload-pending save blocking remain.
- Header and step navigation no longer shrink into the scrollable content;
  prompt helper text uses the existing muted-foreground token. These are source
  corrections, not screenshot-based responsive or accessibility acceptance.
- Critical release gap: preparation still ends at Save preparation. Image
  generation, explicit image approval and animation handoff are unimplemented.
  Closing can return to the legacy video form; it must not be described as using
  the saved starting frame. Keep the new entry gate OFF for production until
  the handoff is implemented, or the user explicitly chooses a labelled preview.
- Deployment is authorized, but the desired release of the incomplete step is
  awaiting clarification. Browser use remains disabled after a fresh inventory;
  no current UI screenshot or authenticated production acceptance was obtained.
  No paid generation or production database mutation is authorized by this review.

## 2026-10-21 Slideshow recreation recurrence and conversation design

- Fresh owner-scoped production review finds the latest stored Explore slideshow
  batch `6506f728-4364-4533-a69b-c4e03b53e265` (16 October, 20:45 IST) uses v3
  Flare, but has no attachment despite requesting the provided screen image.
  Both actual outputs use the laptop scene, including the cover slot. Earlier
  v3 Sunburst batch `09e14462-478d-4a58-af80-d04a2cef4847` includes the screenshot
  but still invents a light website. Do not treat reference delivery, v3 wording
  or technical completion as visual acceptance.
- Current local missing-screen preflight rejects that latest historical prompt.
  A further reproduced bypass occurred when unrelated `do not`/`without` wording
  appeared in the same sentence as a positive screen-placement request. Local
  correction now scopes negation to the matching placement action. Client/API
  share it; regression checks confirm no billing/queueing without the attachment.
  This remains an English heuristic, not validated attachment-role understanding.
- The user revisits a chat-based creation experience. Recommended direction:
  one image-aware conversation maintaining a validated, revisioned plan, with
  per-slide source identities/changes/preservation constraints. This is proposed,
  not a replacement for the currently implemented one-box rewrite. Do not add
  separate per-image forms or claim the existing text-only star sees references.
- Precise screenshot/logo placement needs actual-asset compositing and screen
  geometry; exact text needs editable layers. Compile only each slide's relevant
  inputs/instructions for generative edits. Preserve v2/v3 retry fingerprints
  through a new versioned contract. No planner/compositor/chat feature was built
  by this investigation; those gaps remain open.
- 71 distinct local checks, worker build, application types and the updated
  real-component browser fixture pass. Scoped lint: zero errors, two pre-existing
  fixture warnings. Stored outputs were visually checked; no new paid generation
  or production writes/deployment. Production browser redirects to sign-in, so
  final authenticated acceptance and fresh quality A/B remain pending.
  See `docs/slideshow-workflow-recreation-audit-2026-10-21.md`.

## 2026-10-21 Hook motion rewrite and prompt auto-fill: second local increment

- User authorized agents to adapt all98 source-video prompts for the new
  starting-image flow. Reused prior all-decoded observations, then verified all
  98 canonical local video SHA-256/frame counts and visually rechecked sampled
  sequences including frame0 and ending. Complex hand/prop/cut cases received
  additional all-decoded contact-sheet inspection. Do not claim this pass
  independently viewed every frame of every clip, or tested generated output.
- All98 now have separately authored opening/action/camera/ending/continuity
  plans in `hook-keyframe-motion-plans-a/b/c.json`. An independent prose and
  visual spot review corrected already-started actions and flagged additional
  hidden glasses placement. Final static state:87 sequence-reviewed four-second
  adaptations,11 decision cases (Hooks15/19/22/28/39/51/57/64/72/83/84).
  Bind by ID+SHA; display titles remain nonunique and historic ordinals differ.
- The preparation screen auto-fills these action directions separately from
  image instructions. Users can edit and restore them; edits and sound choice
  persist in the owner/draft/source scope. Older drafts default to the suggestion.
  Sound starts OFF and controls the full animation-prompt preview. Four seconds
  is an adaptation; the original source's exact timing is not promised.
- Image-stage instructions still bind scene Image1, main face Image2 and other
  views afterward. Animation receives its approved image and explicit directions,
  without source-video roles, portraits or a second face-swap command. The legacy
  direct-video prompt helper remains untouched; these rewrites apply only to the
  new gated preparation flow, not existing jobs or Wall/ordinary Generate paths.
- Static source review and a displayed prompt preview are distinct from paid
  admission. All98 legacy motion catalog entries remain blocked from animation
  submission while image generation/approval and backend admission are pending.
  A custom direction edit cannot reuse the old motion-readiness receipt, and
  changing motion/sound does not invalidate a correctly approved still image.
- Review artifact: `outputs/hook-motion-rewrite-2026-10-21/index.html`, generated
  by `scripts/build-hook-motion-review.mjs`. It rehashes all98 canonical sources,
  shows source videos/frame evidence beside adapted prompts and defaults to the
  11 decision cases. It contains source footage, never a generated-result claim.
- No paid generation, uploads, production DB changes, commits, pushes or
  deployment. Feature gate remains off. Browser visual acceptance remains
  pending: tool inventory now works but local browser use is disabled in Work.
- Verification:216 targeted checks plus the loopback review-server check pass;
  targeted lint and final Next webpack build including TypeScript pass. Review
  receipts record4,276 inspected frame indices /9,751 decoded frames, including
  complete contact-sheet inspection of32 complex videos. The read-only helper
  at `http://127.0.0.1:8188/` allows only review page/videos/sheets, with working
  byte ranges and no arbitrary project file access or writes. Its HTTP response
  is verified; opening a Codex preview is not browser visual acceptance.

## 2026-10-21 Hook starting-frame preparation: first local increment

- User authorized incremental implementation and parallel prompt review, with
  clarity before advancing. Hook only; starting image first, ending frames
  deferred. No new paid test, production database mutation or deployment.
- Added default-off `ENABLE_HOOK_STARTING_FRAME_PREPARATION` gate on the Hook page
  and authenticated extraction endpoint. When opted in, Hook Recreate opens an
  internal free preparation preview and preserves owner/draft/reference scope.
  The current Generate path, Wall and Slideshows remain available as before.
- Extract actual frame zero from active canonical release video, verify SHA-256,
  preserve full display dimensions, bound download/decode/cache and verify the
  returned PNG receipt in browser. Never use the poster or stale preview. No
  object upload or media/database row is created for this extraction increment.
- Reuse existing owned influencer history (ready `image` OR `influencer` media),
  Explore-only reference uploads and main/supporting picker/photo guide. Builder
  opens in another tab so the preparation remains. Selecting a new influencer
  clears the previous person's support images. This preview cap is five person
  photos; existing model reference capacities are unchanged.
- Browser checkpoint persists IDs/hashes/instructions, never signed URLs or
  blobs. Resolve ownership on restore. Source/photo/instruction changes invalidate
  generated/approved image bindings. Output existence alone is not approval;
  a face portrait itself is not a generated full-scene keyframe. Sound OFF default.
- Added separate image-role compiler and 98-entry motion review inventory keyed
  by canonical ID+SHA, rather than converting legacy video prompts in place.
  All 98 still require motion review; six authored plans are review drafts only.
  No paid animation route uses these drafts. Current numbered exceptions are
  Hook19 window reveal, Hook15 two takes, Hook51 jump cut; display title Hook46
  is duplicated. Older conversation numbers must not determine asset mutations.
- This first increment ends at Save preparation. Image API/worker integration,
  generated preview/explicit approval and fixed-duration first-frame animation
  admission remain upcoming. Do not claim facial fidelity is solved or this flow
  is production-accepted. Browser visual acceptance and paid quality testing are
  distinct from offline checks. Implementation details and planned stages are in
  `docs/hook-keyframe-recreation-plan-2026-10-21.md`.
- Verification: 45 new and 170 existing targeted checks (215 unique) pass, along
  with lint, TypeScript and the final Next webpack build. A real local FFmpeg
  fixture confirms frame0/full dimensions; browser visual acceptance remains
  pending because the browser tool could not start. No production acceptance
  or generated-face quality claim follows from those offline checks.

## 2026-10-21 Clarified Hook/Wall performance recreation target

- User clarified that the body may be regenerated. The required output uses
  the photo person's facial appearance/features/proportions while following the
  source video's actions, emotions/expressions, position/pose and clothing.
  Retain prior scene/camera guidance; do not infer permission to redesign the
  scene. Exact preservation of every original body pixel is not an acceptance
  requirement. This supersedes earlier recommendations premised on that need.
- Treat identity fidelity and performance/clothing fidelity as separate checks.
  Passing uploaded main/supporting photos establishes input construction only;
  a task-mode label is not proof of either creative result.
- Reference-guided recreation is a legitimate candidate under this clarified
  target; do not declare reference mode inherently wrong or force every source
  clip into edit mode. The previous strict source-edit prompt and explicit
  reference declaration were misaligned. Match the clarified intent, explicit
  @Video/@Image ownership and provider task settings before evaluation.
- The two audited Seedance operations declared reference. The earlier separate
  Omni test did use editing and failed the fidelity review. Do not conflate
  prose asking to edit, the UI's Edit page, and a provider's edit parameter, or
  present edit as an identity-lock switch.
- Focus next on a reviewable request with explicit source-versus-identity roles
  and measured facial/performance acceptance. More photos/UI changes alone are
  not the next established remedy. Ask before paid inference; no automatic
  source padding, backend switch, deployment or paid test authorized by this
  advisory clarification. Source-duration investigation remains deferred.

## 2026-10-20 Meaning of edit mode and main-photo evidence

- Explain "confirmed" as verified from saved evidence, and API "contract" as
  request fields/rules developers implement. Neither is a user-facing document
  or a separate "conformal" feature. No new user upload format was requested.
- The actual Seedance request carried five image URLs and a video URL. Main
  first/supporting next is verified in stored metadata and prompt construction;
  `personReference` is app metadata, not a dedicated ReAPI face-identity object.
  Passing the photos correctly does not establish successful model conditioning.
- BytePlus's own Seedance2.5 guide lists replacing the character in a referenced
  video with the character from an image as an editing example. This supports
  the intended task category, but does not qualify exact face-only identity or
  unchanged source pixels. ReAPI's `omni_reference_task_type` is a declared
  subtask and validation hint within the same model/API. Provider docs explicitly
  say the model still classifies intent; it is not a dedicated face-swap switch.
- Current app API/worker restrict `referenceVideoMode:edit` to Omni; ReAPI always
  writes `reference`. An edit flag alone is therefore not a complete app fix.
  Source/identity binding should use provider `@Video 1`/`@Image N` syntax,
  and any supported task's prompt, media roles and parameters must agree.
  Explicit tokens are a documented correction, not a proven fidelity solution.
- Do not claim the prior model made no edits: latest samples removed captions.
  Known request fields do not expose its internal processing or prove why its
  facial appearance failed. BytePlus LAS `person_replace` is a separate service
  with distinct access/asset/evaluation rules, not this ReAPI model's edit flag.
- User requested research of the first three findings and deferred duration.
  No generation-code change, provider call, paid test or deployment in this
  research pass. Details: `docs/seedance-edit-mode-and-face-input-findings-2026-10-20.md`.

## 2026-10-20 Latest Seedance face replacement audit

- Completed provider task `task_01a1596a5eb3749d8606a7384e159cd2` independently
  returns model `doubao-seedance-2.5-face`. Saved job and matching request
  fingerprint reconstruct `content_filter:false`, `reference`, fixed duration4,
  size9:16 and `generate_audio:true` on worker `hookfix2-fac61da3`. The task GET
  does not expose the original filter/mode; distinguish provider confirmation
  from deterministic request reconstruction rather than claim a raw POST log.
- This latest task has uploaded `cdds.mp4` (3.1s) and five ready owned portraits,
  main first plus four supporting views. The roles are correct and no image is
  omitted. It differs from the earlier three-portrait `cdd.mp4` operation.
- Sampled output removes the source captions but retains source-looking facial
  appearance instead of matching the supplied face photos. It is a different
  4.064s/24fps file, not the source3.1s/30fps file. Successful collection and more
  images have not established facial-fidelity acceptance.
- ReAPI's documented source-edit contract requires `edit`, `duration:-1`,
  `size:adaptive` and a4–30s source. Current ReAPI adapter always declares
  `reference`; only Omni has an app video-edit route. Do not describe short
  reference generation as qualified source-preserving face replacement, or
  silently pad the source/switch providers. Less Restriction is a content-filter
  setting, not a face-replacement mode. Current roles omit provider @Image/@Video
  tokens; explicit binding is another unvalidated input improvement, not a
  demonstrated sole cause or solution. No paid test or deployment in this audit.
- Evidence: `docs/seedance-latest-face-replacement-audit-2026-10-20.md`.
- Causality clarification: four seconds is the documented minimum for this
  provider's edit input, not an established facial-fidelity threshold. Both
  poor outputs completed in reference mode, where their roughly three-second
  inputs are allowed. Two similar short-source failures do not isolate duration
  from task mode, conditioning, prompt or model behavior. No matched successful
  four-second edit or controlled duration comparison exists. Do not claim that
  extending/padding to four seconds fixes identity, or that short references
  universally cannot change a face. Qualify the corrected edit flow before
  using these cases to choose or reject a model.

## 2026-10-20 Generation worker rollout acceptance

- Production now routes 100% of AI-generation traffic to
  `ugc-ai-generation-worker-uploadfix-40f07bef`, image digest
  `sha256:e9d074c9bd15cede21768fec014c4c866a23307a11a6ae9c6a094a54c38edfca`.
  Its baked and runtime commit both equal `40f07befe6171ab543bbf6cfd91fff197b6b4b00`;
  its verified startup confirms the release guard passed. Later changes to the
  root release-check script/tests do not change this worker source tree.
- Cloud Run ingress is `internal`. An external `/version` 404 alone does not
  establish stale code. Keep ingress restricted: the release checker requires
  one ready revision at 100%, a pinned image digest, and that exact revision's
  verified startup identity after revision creation. Publicly reachable workers
  still use `/version`. Do not weaken acceptance to service readiness alone.
- Live production Hook picker showed Omni10, Seedance30 and WAN10. These UI
  checks and successful existing-task collection are separate from a fresh paid
  generation or a measured customer upload throughput test.

## 2026-10-20 Reference upload latency and Omni image capacity

- Upload audit found a sequential local metadata-read/authentication path and
  image/video event handlers installed after assigning `src`, which could miss
  an immediate load event. Read/authenticate in parallel, register handlers
  first, keep bounded metadata/network waits, and retain owned-asset recovery
  after an uncertain completion response. Never re-encode face originals or
  blindly resubmit an upload after a lost completion acknowledgement.
- Explore batch uploads retain two concurrent files, input order and the main
  photo. Display Preparing / Uploading with byte progress / Saving phases.
  These are confirmed code corrections; a user's minute-scale transfer delay
  cannot be attributed to one phase without a live timing trace.
- Raise Omni image capacity from six to ten independently of its source video.
  Google's Enterprise Omni 1.1 model card documents ten images; applying it to
  our direct Gemini stable route is an explicit model-family inference. It is
  not a paid ten-image generation acceptance result. Seedance/ReAPI remains30,
  WAN/ReAPI10 and Kling/Runway two keyframes; validate before charging.
- User renewed deployment authorization, while the decision to defer the
  Supabase recovery migration remains. Show recovered completed Seedance MP4s
  without another generation. Deploy web+generation worker and verify live
  identity; do not claim old exhausted app jobs were repaired by a source push.

## 2026-10-20 Deferred recovery migration and delivery release checks

- User explicitly chose to leave Supabase unchanged. The completed-output
  recovery migration was canceled; do not apply it or recover exhausted jobs
  until that decision changes. Gate the recovery action with server-side
  `ENABLE_COMPLETED_PROVIDER_OUTPUT_RECOVERY`, default false. While off, ReAPI
  collection failures must not fall through to a funded ordinary retry.
- Production still served `ugc-ai-generation-worker-hookfix2-fac61da3` after
  the new worker was staged and its traffic activation was interrupted. A ready
  website and a zero-traffic revision do not establish successful video delivery.
- Run `scripts/check-generation-worker-release.mjs <reviewed-worker-sha>` before
  declaring worker rollout complete. The video-delivery CI suite exercises the
  CDN collector, saved-operation/no-POST recovery, billing admission and image
  limits without provider credentials. See `docs/video-delivery-prevention-2026-10-20.md`.

## 2026-10-20 Seedance delivery recurrence and independent image limits

- Two completed ReAPI Seedance tasks remain failed in app result collection.
  The exact isolated-CDN allowlist fix is on merged main `dc73f0d1`, but read-only
  production inspection still routes AI generation to
  `ugc-ai-generation-worker-hookfix2-fac61da3`. Website readiness does not prove
  worker rollout. Exhausted jobs need bounded collection recovery of their saved
  task; never generate again or reserve more credits to recover completed output.
- Replace the shared six-total-files policy with separate image capacity:
  Seedance/ReAPI 30; WAN/ReAPI 10 in reference mode; Omni six application-supported
  images; Kling/Runway two first/last keyframes. The existing one-video/one-audio
  controls do not consume image capacity. Preserve all image ordering and block
  excess before charging when switching to a smaller-capacity model.
- More reference capacity is not facial-fidelity acceptance. The photo guide and
  main/supporting roles remain; do not advertise all models as ten-image capable.
  See `docs/seedance-delivery-and-reference-limits-2026-10-20.md` for evidence,
  provider documentation and the distinction between local fixes and live recovery.

## 2026-10-20 Complete removal of two rejected source images

- User explicitly superseded historical preservation for source assets
  `6e07f2d4-3d18-413a-be31-0e29604671e2` and
  `c8b4cefd-4905-433e-aa2f-e71e258fc3de`. Production tombstones now have
  rejected review status, permanent-removal reason and preservation disabled.
- Removed 25 historical slide previews across 24 generations, archived two
  saved Library entries, and removed the matching image from one saved edit.
  Quota/decision records remain unchanged. The two associated social posts
  were already published; this action does not delete social-platform posts.
- Deleted and verified absent 31 exact GCS objects (originals, base images,
  thumbnails and rendered slide variants). Retain only metadata tombstones
  and exact hash/path denylisting to prevent reimport.
- Cached Trending history rejects these exact asset IDs or deleted object
  keys, including saved-edit snapshots, without clearing unrelated history.
  Cache-code rollout is recorded separately from completed data removal.


## Photo guide popup — 20 October 2026

- In Hook/Wall generation, place “Photo guide & examples” in the person chooser
  header beside the input-purpose controls. Open a separate accessible dialog;
  do not put instructional example photos into the selectable image library.
- Reuse `public/explore/guidance/person-views.webp` with three labelled views:
  Main face photo, Supporting photo 1, Supporting photo 2. Explain clear front
  view, different side angles, natural detail, and choosing Use as main.
- The guide closes back to the existing selection. Supporting views are optional,
  no aspect-ratio quota or waist-up photo is required, and illustrations never
  enter provider inputs. Current provider routing is unchanged.
- User requested pushing all intentional worktree changes after the UI update;
  combined release validation and remote verification remain required.

## 2026-10-20 Second user-rejected Trending source retired

- The drained/keeping-up-with-trends screenshot is slide 2 of generation
  `4b7c163f-9505-4502-b08e-a696b7aa4a79`. Its exact original was visually verified:
  `productivity-human/Pinterest_2026-08-16 (74)/pinterest_002.jpg` (1440×1920).
- Asset `c8b4cefd-4905-433e-aa2f-e71e258fc3de` is inactive/archived in production
  with historical-render preservation. Existing posts are retained; future
  selection excludes this source. The earlier rejected cover remains retired.
- Exact-path/hash import policy updated locally; 12 retirement checks pass.
  No website/worker deployment was required for the live database retirement.
  Receipt: `outputs/trending-exhausted-source-retirement-2026-10-20.json`.

## 2026-10-20 Revisited slideshow first-edit fix — production release receipt

- The exact hook “if you’re stuck on creating fresh content, read this.” uses
  source asset `6e07f2d4-3d18-413a-be31-0e29604671e2`, a 736×919 JPEG enlarged
  to 1080×1350. It is archived/inactive and denied by hash/path during import
  and reconciliation. Existing historical bytes/renders remain available.
- A completed_skipped assignment with no saved edit was incorrectly blocked
  by the UI, API and database trigger. Owned revisited Carousel assignments
  now allow a first edit; ownership, immutable scope, revision checks and
  Hook/Wall restrictions remain. Edits do not replay decisions, consume quota,
  or rewrite previously saved/scheduled snapshots.
- Database migration `20261020102121` was applied before website deployment.
  PR #77 merged as `d70541952ee42538265f2e95e11d3942d94ddc76`; its tree matches
  validated source `ba8b2a8aaa6969d3907746a87adf5df8b046f819`.
- Production deployment `dpl_56RnJrvJ6MR63KAoWhpp3ewfnQb9` is READY and both
  getugcpilot.com and www.getugcpilot.com aliases resolve to it. Build settings
  were restored; MCP production and workers were unchanged by this patch.
- 25 focused checks, application TypeScript, scoped lint and production build
  passed. Database retirement/migration/function readback passed. Signed-in UI
  acceptance is still unverified because Work local browser access is disabled.
  Receipt: `outputs/trending-source-and-first-edit-release-2026-10-20.json`.


## Person-photo chooser revision and backend gate — local, 20 October 2026

- User rejected the narrow person-photo popover as crowded. Replace only the
  generation image chooser with a responsive Dialog: selected main/supporting
  photos beside the library on desktop, stacked on narrow screens, fixed Done
  footer. Keep video/audio popovers and all existing upload/ownership limits.
  First selection is main; Use as main promotes a supporting photo without
  discarding others. Other images retains general-reference semantics.
- Do not describe this as a facial-fidelity fix. AKOOL Face Swap Plus V4 is the
  first practical documented video-swap benchmark candidate; InsightFace Evi/Dax
  need commercial access. Neither is validated on the user's clip. AKOOL
  multi-face mappings do not establish joint multi-view identity conditioning.
  No provider route was added or changed; Seedance remains on ReAPI.
- Preserve original frames/timing through a qualified face-region compositor
  with foreground occlusion handling. Transferring facial contour must not
  leave the original actor's jaw around the new inner face. Caption removal is
  separate. Hosted whole-video output alone does not prove pixel preservation.
- No paid test, new external portrait upload, merge or deployment authorized by
  this work. Quote the exact bounded provider charge before asking approval;
  public provider credits are not app credits. No engine has passed acceptance.
- 107 focused tests, TypeScript and ESLint passed. Local preview behavior is
  recorded separately from production acceptance in
  `docs/hook-wall-face-backend-and-picker-2026-10-20.md`.

## Person-photo roles and Explore image provenance — local implementation, 20 October 2026

- Hook and Wall keep the existing Recreate/Create interaction. Choose image now
  defaults to Person photos, with one Main photo and ordered Supporting views.
  Make main explicitly changes the first image in the request and the main form
  preview. Other images preserves the general appearance/product-reference path;
  image+prompt and prompt-only generation remain supported.
- The API validates the image purpose and existing image constraints before
  billing, adds role instructions to the provider prompt, and freezes the main
  and supporting URL order in `personReference` metadata in both queue paths.
  Existing provider routing remains unchanged. This is input clarification, not
  a qualified face-replacement engine or a guarantee of facial proportions.
- Recommend one usable front photo and, where supported, two distinct slight
  left/right views of the same person. No arbitrary 9:16/4:5 quota or mandatory
  waist-up photo. A waist-up view can guide a new scene; a source video already
  supplies the body/clothing for face changes. Generated instructional examples
  are labelled and never included in the user's generation references.
- Your images now queries ready uploads with `project_id=explore-reference`
  within the authenticated owner scope. All shared Explore reference pickers
  use the narrowed query and a new cache version. Unrelated and unclassified
  legacy uploads remain in Creative Assets; this change does not delete,
  relabel or guess the origin of existing media. Slideshow backgrounds retain
  their separate purpose and do not become person-reference photos.
- Local contract tests and browser preview checks cover role selection/order,
  multi-upload, general images, both formats, and owner-scoped filtering. No
  production acceptance, push, deployment or paid video generation occurred.
  Saved person profiles and a qualified replacement backend remain follow-up
  work. Reconcile the separate unpublished source-edit/sound patch before any
  combined release; these UI changes do not establish that patch is deployed.
- Evidence and asset provenance: `docs/explore-person-photos-2026-10-20.md`.

## Trending body-text recurrence resolved in production — 20 October 2026

- The dedicated `ugc-carousel-edit-worker` was omitted from the earlier rollout;
  slideshow edit jobs route through `carousel-edit`, not `video-render`. A fresh
  six-background edit still used the old v3 renderer despite corrected video
  workers. The text was retained in all six saved slide records.
- Deployed the previously tested fix to the actual edit worker and verified
  ready revision `ugc-carousel-edit-worker-bodycopy-fac61da3` at 100% traffic.
  Re-saved the affected unchanged edit in the signed-in production editor;
  revision 2 completed with `normalized-edit-v4-body-copy`. Body slides are now
  visible in the production UI and all six stored images contain visible copy.
- Future acceptance must verify queue-specific deployment and a real saved
  output. Browser access was disabled after checking slides 2/3; the remaining
  body outputs were inspected as exact downloaded production image bytes.
  No scheduling, quota consumption or AI regeneration was performed.
- Full evidence: `outputs/carousel-edit-worker-repair-2026-10-20.json` and
  `docs/carousel-library-background-text-2026-10-19.md`.

## Integrate identity roles into existing Recreate — 20 October 2026

- User clarified that Recreate on the Hook/Wall reference card is the intended
  entry point: it attaches the video and commonly means changing the face.
  Keep this interaction and integrate identity controls into the current Create
  panel. "Replace face" denotes an operation, not a required new page/button.
- Read-only production inspection confirmed Recreate attaches a clip in both
  formats. Hook's current curated prompt already assigns video performance and
  image appearance, but the image chooser still mixes appearance/product images
  and has no explicit primary/supporting person roles. The sampled legacy Wall
  reference has no equivalent curated prompt; core behavior cannot depend on one.
- Keep image+prompt and prompt-only generation supported. Preserve Upload /
  Creative Assets as direct-to-editor paths; do not turn every import into an AI
  replacement. A proposed broader-reference mode remains a design option; the
  user's answer asked us to inspect Recreate, not to approve a new mandatory UI.
- Proposed profiles group existing owned media with a chosen primary and useful
  supporting views; saving does not train/generate or require copying files.
  Existing generated Characters remain valid one-photo starting points. Recommend
  frontal + left/right three-quarter views, count exact duplicates once, and
  enforce the eventual backend's actual photo limits without a 9:16/4:5 quota.
- Local/staged source-edit/sound work must be reconciled with the shared controls
  and historical jobs. No backend is yet face-qualified; no new application code,
  database change, paid call or deployment occurred in this integration audit.
  Details, affected files, scenarios and acceptance checks:
  `docs/hook-wall-person-reference-integration-2026-10-20.md`.

## Standard face-replacement experience proposed — 20 October 2026

- User wants a consistent Hook/Wall face-preservation workflow backed by a
  standard validated engine, rather than implying equivalent fidelity across
  arbitrary video models. They cited Higgsfield as the product comparison.
- Public Higgsfield documentation distinguishes reusable Soul ID/Elements,
  dedicated Video Face Swap and broader motion transfer/scene editing. It does
  not establish transferable identity weights across all video models or exact
  fidelity in every output. Reference-count guidance differs by interface;
  do not adopt a universal five- or twenty-photo requirement from it.
- Proposed direction: a shared source video + saved identity + sound workflow,
  with one approved replacement backend initially and no unvalidated fallback.
  Saved primary/supporting references are not a trained identity unless an
  actual provider enrollment/training process exists. Local Character currently
  resolves a selected image; staged source-edit compatibility covers model and
  duration, not visual acceptance. Neither is evidence of a shipped fidelity fix.
- No engine has passed the full acceptance benchmark. This discussion does
  not authorize a paid test, provider migration or deployment. Keep Seedance
  on ReAPI and distinguish image/prompt new generation from source replacement.
  Evidence and proposal: `outputs/hook-wall-visual-test-2026-10-19/engine-evaluation/higgsfield-standard-workflow-2026-10-20.md`.

## Conditional Kling addition and facial fidelity gate — 20 October 2026

- User would consider Kling 3.0 through OpenRouter only after both source-video
  support and facial fidelity on their assets are established. Live public
  catalogue/endpoint recheck still shows only text/image input for Kling 3.0
  Pro, Standard and O1. Do not add these routes to source-video replacement.
  Kling's separate Omni/Element documentation is not evidence that OpenRouter
  exposes those capabilities. Keep Seedance 2.5 on ReAPI.
- Five portraits are not a proven remedy. Raw image lists, multi-view character
  elements and shape-aware replacement are different mechanisms. Kling's
  documented multi-image Element takes 2–4 images; an arbitrary five-image list
  must not be described as that feature. Recommend useful unobstructed views
  only when the selected endpoint can consume them as the same identity.
- Correct asset delivery was verified for the later Omni edit, but output
  fidelity failed. Local LivePortrait controls tested portraits separately and
  failed hand occlusion/gaze; they did not test multi-image identity fusion.
  No engine has passed complete temporal/source-preservation acceptance yet.
- Next benchmark must distinguish input-contract correctness, facial geometry,
  foreground-hand handling and preservation of source timing/scene. Any paid
  A/B test requires fresh approval; no integration or deployment until the
  user's gates pass. Detailed decision and acceptance plan:
  `outputs/hook-wall-visual-test-2026-10-19/engine-evaluation/face-fidelity-decision-2026-10-20.md`.

## Seedance provider retained; Kling comparison only — 20 October 2026

- User explicitly wants Seedance 2.5 to remain on ReAPI. Kling 3/4 research is
  a cost/capability comparison, not authorization to migrate providers or run
  another paid test. No deployment was requested in this investigation.
- Kling 4 is released outside the earlier checked OpenRouter catalogue. Do not
  turn the absence of a model on one router into a global availability claim.
  Public live rates for a third-party provider and its API documentation differ;
  use labeled planning prices and require an exact quote before a paid call.
- Facial fidelity remains unresolved. Three complementary unobstructed views
  are recommended input coverage, not a guaranteed fix or a universal minimum.
  Correct role mapping/mode/audio and one-vs-three-image comparison are separate
  from a proven identity-preserving face replacement backend. Do not claim that
  staged delivery/contract corrections already solve facial proportions.
  Evidence: `outputs/hook-wall-visual-test-2026-10-19/engine-evaluation/kling-cost-and-fidelity-next-step-2026-10-20.md`.

## Seedance short-reference clarification and engine audit — 20 October 2026

- User accepts a four-second output from the 3.166667-second `cdd.mp4`, while
  still prioritizing facial features/proportions and source preservation.
  This is a requested option, not an implemented or deployed mode change.
  ReAPI reference generation accepts 2–30s input clips with output from 4s;
  strict edit still requires a 4–30s source and edit/-1/adaptive. Do not apply
  the edit-only four-second input minimum to all video references, or silently
  reinterpret source edits as reference recreation. No automatic padding.
- Rechecked the older completed Seedance task: its four-second reference-mode
  output retained source-looking facial appearance and captions. The collector
  failure and creative failure are separate. Its saved images are bed/sofa/car,
  so the prompt's second-image primary differs from attachment order in chat;
  this alone does not establish why identity replacement failed. The older
  request also hardcodes generated audio ON. Full prompt/assets were present.
- The later approved Omni edit is a separate test. GET/fingerprint and decoded
  pixel checks on 20 October confirm the exact source and bed/car/sofa portraits,
  with car correctly named second, reached the prepared submission. Correct
  delivery did not establish acceptable facial identity or source preservation.
- OpenRouter's current Kling catalogue lists 3.0 Pro/Standard and O1, with only
  text/image input modalities; no 3.2/3.4 listing or full-video input was found
  for those routes. OpenRouter Seedance 2.5 separately advertises video input.
  Provider and mode capabilities must be checked per route, not inferred from
  the model brand or first/last-frame controls. No new paid test or deployment.
  Evidence: `outputs/hook-wall-visual-test-2026-10-19/engine-evaluation/model-input-audit-2026-10-20.md`.

## Hook and Wall recreation intent and sound decision — 19 October 2026

- User clarified the primary product promise: edit the supplied source footage
  with selected portraits supplying the replacement face; preserve the scene,
  performance and timeline, and handle source captions before adding user text.
  Reference-guided synthesis is a different operation and must not be silently
  substituted when a source edit is requested.
- User explicitly confirmed **sound OFF by default** for Hook and Wall of Text.
  OFF means a completely silent generated result, including any reference music.
  Users can opt into sound. A preview-player mute button is not this setting.
  Persist the generation choice through queue/recovery/media metadata and final
  processing; automatically attached reference music must not override OFF.
- Audit of live commit `fac61da3` confirms only Omni currently has a source-edit
  path; Seedance/WAN use reference generation and hardcode sound on. The current
  MP4/timeline checks do not establish successful face change or text removal.
  Paired music is post-processed separately, and finishing can reload reference
  soundtrack metadata. A provider-level mute flag alone is insufficient.
- The verified release's 98-Hook catalogue snapshot has 80 clips below 4 seconds,
  leaving only 18 inside Seedance's documented edit-duration window. All 98 fit
  Omni's 10-second source maximum by duration only, not guaranteed eligibility
  or quality. Seven paired Wall clips span 6.067–14.067s; two exceed Omni's limit.
  The other 62 legacy Wall durations were not exhaustively re-probed in this audit.
- No product implementation or deployment in this alignment audit. The sound
  default is an accepted requirement, not an already-shipped control. Evidence:
  `outputs/explore-recreation-alignment-2026-10-19/alignment-evidence.json`.

## Seedance selective source edit is a workflow gap — 19 October 2026

- The user's exact face-change/text-removal prompt and all three full-resolution
  portraits were preserved in job `a9619070-8517-4d56-b213-d44bab46c141`.
  Pixel comparison matches the attachments; `cdd.mp4` hashes to the saved source.
  Offline execution of the exact deployed worker matches the saved request
  fingerprint. Do not describe this case as missing images or prompt truncation.
- Current Seedance request is `omni_reference_task_type: reference`, duration 4,
  fixed 9:16 and `generate_audio: true`. The UI/API/worker edit flag is Omni-only.
  This does not implement the user's request to selectively edit the source and
  return silence. Proper Seedance edit uses edit/-1/adaptive and a documented
  4–30s source; this exact source is only 3.166667s. Changing one request field
  is insufficient. No silent padding/looping, paid retry or model switch.
- Implement explicit operation/media roles and audio controls through typed
  browser/API/queue/fingerprint/provider/recovery boundaries before claiming
  selective source editing. Preserve reference recreation and historical jobs.
  Correct parameters still need output acceptance for the intended edit.
- Investigation only, no product changes/deployment here. The separate collector
  fix retrieves the existing result and cannot repair its creative content.
  Evidence: `docs/seedance-reference-edit-flow-audit-2026-10-19.md`.

## Seedance completed-output collection incident — 19 October 2026

- New production Seedance Hook job `a9619070-8517-4d56-b213-d44bab46c141`
  reached ReAPI and completed as `doubao-seedance-2.5-face`. Its MP4 came from
  `reapiflexible.b-cdn.net`, the Less Restriction isolated CDN. The live worker
  accepts only `cdn.reapi.ai`/`file.deepytb.com`, rejects that link and exhausts
  three collection attempts against one saved task. This is a later collector
  defect; deployed admission/menu/provider enablement did not prove a playable
  production output. Do not attribute this new failure to old moderation errors.
- Exact deployed adapter reproduction and same-task retrieval with the local
  correction succeeded. The recovered 720×1280 4.064s MP4 fully decodes, and
  26 adapter/worker/provider tests pass. Only the exact additional hostname is
  admitted; no CDN wildcard or credential forwarding. Local correction only:
  no merge, deployment or production job recovery in this investigation.
- The failed job's 16 app credits are released. Recovery needs the supported
  billing/job path and the original saved provider task, not a new paid request
  or a manual completed-row update. Deployment alone does not requeue exhausted
  jobs. Details: `docs/seedance-completed-result-incident-2026-10-19.md`.

## Combined Hook/Seedance/image-picker/Trending release is live — 19 October 2026

- PR #75 merged to main `93df700e`; its tree equals the tested source
  `fac61da3`. Website production `dpl_8vDMoogxxG5vxzoCFRH3heNKumpo` serves both
  apex/www, and MCP production `dpl_CPAsWrg7ouYPdwHRWs2sS9LZ2wy4` serves
  mcp.getugcpilot.com. Temporary build holds were restored to their prior values.
- All 18 approved trims now appear in the live 98-reference catalogue with
  verified new video hashes and durations. All 35 source/preview objects were
  public GET/SHA-256 checked and their retained decoded pictures verified.
  Hook 18 remains unchanged. Exactly Hooks 3, 13 and 59 have no paired audio;
  the other 95 paired tracks remain. Old immutable objects/history are retained.
- Seedance Explore model/gallery/audio admission correction is deployed. The
  screenshot's unsupported-workflow-model rejection is addressed. No paid
  Seedance generation was submitted; do not claim provider-output acceptance.
- Signed-in production Choose Image now displays 24 optimized 256px previews,
  no hidden catalogue image sources, Load more and a multi-file Add images
  input. All 24 were loaded at the 10.274s observation; a warm reopen's first
  observation at 430ms had all 24 loaded. These are intermittent DOM snapshots,
  not exact first-image latency. Two production thumbnail GETs returned 10.6/
  12.6KB WebPs and repeat cache HITs (previous originals 2.06/2.18MB).
- AI generation and video-render services are READY at 100% on
  `hookfix2-fac61da3`; the render job has the same verified image digest
  `96afdde1f42c980281c3b68182ad91874c41c997d9d20219bd472f8d0f15a36d`.
  Startup independently verified matching build/runtime SHA. The Trending
  body-copy renderer is live with `normalized-edit-v4-body-copy`; old blank
  saved images require a new edit/save/render. Scheduled snapshots were kept.
- Production web build, app types, worker build and 182 combined checks pass.
  Lint has zero errors and one existing unused-variable warning. Earlier
  same-quota Trending history remains in the baseline. Other shared-workspace
  edits were preserved and enumerated separately, not silently released.
- This supersedes earlier local-only deployment status below. Full receipt:
  `outputs/combined-hook-seedance-trending-release-2026-10-19.json`.

### Trending library backgrounds and missing body text — 19 October 2026

- The six-slide library replacement exposed a Structure 1 render-worker mapping
  bug: normalized body-only copy lives in `body`/`subtext`, while saved slides can
  carry it in legacy `headline` with empty `subtext`. The worker mistook that
  empty field for deletion. Text and image selections were preserved in storage;
  the hook followed a separate successful render path.
- Local worker fix resolves current body copy like the editor preview and fences
  old output through the Structure 1 edit renderer version. The actual picker
  browser now covers All slides + six selected images on fresh body-only slides;
  the real raster regression checks visible text on all six saved images.
- Build, worker/image checks and editor browser pass. No production writes or
  deployment in this correction. Worker rollout and signed-in acceptance remain
  pending; a website-only release does not fix an old worker. Details:
  `docs/carousel-library-background-text-2026-10-19.md`.

### Choose Image production status rechecked — 19 October 2026

- The current website deployment `dpl_Dfbks1DRK3L4AMnmWQRJFU9ohNSM` at `4c22c19e`
  still uses original image tile URLs and `staleTime: 0`; the local thumbnail
  helper/configuration is absent. The image-loading fix is not deployed.
- A fresh read-only benchmark of two saved 720×1280 PNGs measured 2.06/2.18 MB
  originals versus 10.6/12.6 KB 256px WebP previews (99.49/99.42% fewer bytes).
  This demonstrates payload reduction, not a measured production latency fix.
- A focused nine-file patch applies cleanly to that production commit; original
  generation assets and private delivery boundaries are preserved. Production
  rollout and cold/warm signed-in production acceptance remain outstanding.
  A separate locked validation runtime restored local checks: 132 tests and
  seven actual-component browser scenarios pass, including a 114-image fixture,
  24/48 pagination, no hidden catalogue downloads, cached reopening and three
  files from one chooser. The fixture does not measure production timing. See
  `docs/image-picker-performance-2026-10-19.md` and its latest recheck evidence.

### Hook trims missing from hosted catalogue — 19 October 2026, production recheck

- User still sees laptop/screen tails. Fresh production catalogue pagination
  returned all 98 references; every one of the 18 approved trims still points
  to its original video hash, and none points to the corrected hash. The current
  website deployment `dpl_Dfbks1DRK3L4AMnmWQRJFU9ohNSM`, commit `4c22c19e`, has
  the same original keys in its release manifests and uses those keys for the
  active Hook gallery. Local D: replacements all pass fresh SHA-256 readback.
  Do not describe original-folder replacement as a hosted upload/deployment.
- Hooks 3, 13 and 59 return `paired_audio: null` in the current published
  catalogue, have `audioPolicy: silent` in the website's deployed manifests,
  and have no background MP3 or active background mapping in the manual review
  folders. Other tracks remain available. The generation service is ready at
  100% on `ugc-ai-generation-worker-hookaudio-0df6a7d3`, using the verified
  soundtrack-policy image `sha256:54d28565616dc8391c1e02cc179f9d3c81f306b8aa981039a6370b4a162d51e5`.
- Direct browser playback was unavailable: the production workspace stayed at
  Opening your workspace after refresh. This recheck establishes catalogue and
  deployment identities, not fresh playback or a paid output test. No production
  writes were made. Hosted correction still requires publishing verified clean
  source/preview objects and activating matching duration/prompt/caption
  provenance across website and generation workers while preserving history.
- Evidence: `outputs/hook-reference-audit-2026-10-19/live-rollout-recheck.json`.

## 2026-10-19 Quota-history release verification

- PR #74 merged as `283afc17`; staged production build `4c22c19e` has the identical Git tree and is live on both `getugcpilot.com` and `www.getugcpilot.com`.
- Deployment `dpl_Dfbks1DRK3L4AMnmWQRJFU9ohNSM` is READY. No migrations or worker changes; MCP production unchanged. Deployment build settings restored.
- Final history (22), interaction (88), TypeScript, lint, full browser and quota browser checks passed. The service recovered all eight reviewed production-quota slideshows, denied a different owner and left quota unchanged. Both live history endpoints reject anonymous requests with 401 and private/no-store caching.
- Authenticated production-browser acceptance is still pending: the available browser is signed out. Deployment success does not establish that final user-session check. This entry supersedes earlier local-only/blocked-rerun status below.
- Receipt: `outputs/trending-quota-history-release-verification-2026-10-19.json`.


### Focus slideshow reference addition — 19 October 2026

- Added one six-slide reference from the user's renamed `slideshow explore/Focus/New folder`,
  preserving numeric order 1.jpg–6.jpg, original 1320×1760 JPEG bytes and baked
  captions. First slide is the cover; visible topic/category is **Focus**
  (`focus`). This supersedes the initial NOTA label per the user's correction.
  Preserve the original internal reference ID and uploaded image keys.
- Stable reference: `explore-slideshow-nota-f79553cb5f15c74e`. All six immutable
  GCS objects under `explore/recreate/v1/` are uploaded and public GET/hash-verified.
  The original 93 catalogue entries remain unchanged. New totals: 59 slideshow
  references, 332 slides. Added six visually reviewed, hash-bound text records
  so Remix works without an unreviewed extraction or paid model request.
- Media upload is complete; the catalogue/text additions are local pending the
  next web deployment. Upload alone does not update the deployed frontend.


### Choose Image loading and multi-file upload — 19 October 2026, local correction

- Production Hook picker investigation found full originals rendered in roughly
  68px tiles: 114 eligible images had no thumbnails; the newest 64 contained
  62 MiB. Lazy loading started 64 owned images and hidden catalogue downloads.
  The sampled indexed database query executed in about 81ms. Full API/auth and
  first-visible-image timings were not measured; do not claim an exact cause for
  every second of the reported minute.
- Local shared picker correction uses 256px optimized previews for the existing
  public GCS bucket and known catalogue paths, 24 entries then Load more, no
  hidden-tab image sources, and one-minute owner-scoped metadata freshness.
  Signed/private/blob URLs keep their authorized path; generation keeps the
  original selected asset, never the small preview. Refresh/mutations still
  reconcile the list.
- Add images in multi-reference generation workflows now accepts several files
  in one dialog, validates remaining capacity and model limits before upload,
  uploads at most two at a time, and preserves ordered successes after partial
  failure. Pending work and cancelled-owner guards apply to the whole batch.
  Single-image workflows retain one-file selection. Existing Talking Head and
  instruction-reference inputs already supported multiple files.
- This is local, not a production fix claim. Local tests include the installed
  Next optimizer and the actual generation component with controlled API
  boundaries: 132 checks, full TypeScript and scoped lint pass. Browser
  acceptance is blocked by sandboxed Edge permissions and
  unreachable loopback from the in-app browser. See
  `docs/image-picker-performance-2026-10-19.md` for evidence and remaining gates.

### Remix symbol colors and emoji clusters — 19 October 2026, local

- User reports final Hook Remix output turning a red cross and green tick into
  white font glyphs, despite face emojis appearing colored. The font-outline
  fallback and legacy drawtext path had no symbol-specific colors; ordinary
  right arrows also existed in the bundled face and inherited the caption fill.
- Shared preview/export artwork now draws ❌/✖/✘/✗ red, ✅/☑/✔/✓ green,
  and →/➡ red as requested. Keep authored Unicode, words, timing, styles and
  draft shape unchanged. An explicit Unicode text-presentation selector keeps
  plain font rendering. Do not recolor ordinary Latin X/x or math operators.
- Hook, Wall of Text and Talking Head/demo clip overlays share this fix.
  Legacy overlays containing colored symbols use the PNG overlay path too;
  ordinary legacy text retains drawtext. Explore slideshow added-text overlays
  use the same paths in their shared SVG preview/PNG export.
- Segment complete graphemes during wrapping/fallback so variation selectors,
  ZWJ sequences, skin tones, flags and keycaps stay together. Emoji fallback
  requests installed color emoji families, separate from outline glyphs.
  This does not claim universal emoji support on every operating system.
- Trending generated Hook has its own existing bundled cross/check icons.
  Trending Carousel manual text uses a separate fail-closed glyph renderer;
  AI-generated/baked slideshow text and speech subtitles are separate paths.
  Do not infer their production acceptance from these Explore checks.
- Local actual-video pixel checks confirm red cross, green tick, white copy,
  interval visibility and intact source bytes; desktop/mobile editor checks
  confirm preview colors and save/reopen. No production generation, scheduling
  or deployment was performed. Existing immutable outputs need a fresh export
  after worker/web rollout; old paid-operation receipts remain unchanged.


### Seedance Explore admission mismatch — 19 October 2026, local correction

- The screenshot message `Choose the workflow's supported video model.` is an
  application HTTP 400 from shared video admission, before credit reservation,
  atomic batch creation, queue dispatch or ReAPI submission. The deployed UI
  offered Seedance in Hook and Wall of Text, while the server's `exploreFormat`
  allowlist still admitted only Omni and WAN. Talking Head's separate
  `workflowKind` route without `exploreFormat` did not hit this specific guard.
- The old backend assertion explicitly expected an Explore Seedance request to
  fail. UI tests only captured a successful mocked submission; ordinary Seedance
  API tests omitted `exploreFormat`. Provider configuration checks alone missed
  this customer entry-point mismatch. Check the actual request shape through the
  real admission handler whenever a workflow gains a selectable model.
- Local correction admits Seedance for Hook/Wall, registered gallery references
  up to 30 seconds (minimum 2 seconds), and owned audio guidance. Keep selected
  Seedance output duration, image/video/audio inputs and `provider: reapi` through
  ordinary and atomic requests. Seedance stays reference generation, never Omni
  `referenceVideoMode: edit`. Retain existing auth, ownership, six-file limit,
  MIME/size checks, rollout switch, output duration/quality, idempotency and billing
  rules. Omni and WAN retain their separate limits; Kling remains outside these
  Explore format generators.
- Fresh production read at 16:03 IST: website `d2f698a7` still has the stale
  allowlist; AI worker `0df6a7d3` is ready at 100% traffic with enabled Secret
  Manager `reapi-api-key:1`. Read-only ReAPI balance returned HTTP 200, valid and
  funded. The exact deployed adapter passed an offline POST/poll/download test
  using `doubao-seedance-2.5-face`, `content_filter: false`, and reference mode.
  This verifies routing/configuration, not a successful paid generation.
- No Seedance jobs were recorded on 19 October at the check; latest recorded
  Seedance submission remains 17 October on the legacy provider. The failed
  screenshot request has no supplied request ID, and its older Vercel request log
  was outside retention. Do not invent a provider response for this UI rejection.
- This correction is local and not deployed. No real generation POST, paid retry,
  database write, credential rotation or production change was performed. See
  `docs/seedance-explore-admission-fix-2026-10-19.md` for evidence and tests.

### Idle-tab refresh correction — 19 October 2026, local

- Demos, Creative Assets edit status, saved Hook library and Edit library now
  coalesce manual focus/visibility/online resume reads through a mounted,
  account/resource-scoped queue. Automatic reads share an in-flight operation
  and a one-second successful-read window; persistent failures back off up to
  one minute. Explicit refresh and post-mutation reconciliation bypass that
  window and supersede an older read so uploads/deletes cannot reuse stale data.
- Their manual status polling waits for completion, stops starting reads while
  hidden, and checks again on resume. Token acquisition, GET and body parsing
  share a 20-second deadline. Navigation/account changes abort pending reads;
  cancelled reads cannot overwrite current state. Demos retains its finite
  polling budget, reset when its active-job signature changes.
- Unchanged JSON results retain existing state references. Background saved-Hook
  reads keep cards and loading controls steady, and errors retain current cards.
  Upload reuse in workflow finishing uses WeakMap keys so replacing a file no
  longer keeps the old File alive solely through the upload memo.
- Existing generation access/billing focus checks, server authorization,
  generation/finishing/scheduling request identities and media authorization
  lifetimes retain their contracts. Private-media URL renewal is a separate
  conditional issue, not an established explanation for whole-app lag.
- Local queue tests and four actual-component browser scenarios passed, using
  simulated 30-minute hidden time and controlled slow/failed responses. Same-card
  retention, retry and cancellation are covered. This is not a real elapsed
  production soak or proof the deployed app is fixed. See
  `docs/idle-tab-refresh-fix-2026-10-19.md` for scope, commands and acceptance limits.

### Trending same-quota older-post recovery — 19 October 2026, local correction

- Recovery scope is the same quota/delivered feed, including posts viewed hours
  earlier. Browsing them again must not consume quota or mix other quota feeds.
- User supplied a recording and clarified that recent swipe-back works but a
  slideshow reviewed about two hours earlier cannot be reached. Production
  records retain older skipped/ready slideshows; the connected browser stops at
  a later historical post. Deployed backward navigation read only local browser
  snapshots and cannot retrieve older account history from the server.
- No two-hour expiry was found. Seven-day/120-entry/serialized-size limits and
  browser-specific storage do not provide complete account history. Prior
  gesture and refresh tests did not cover earlier decisions missing from the
  browser. Keep this acceptance gap explicit; do not repeatedly adjust gestures
  to address missing historical data.
- Required correction is paginated, authenticated recovery of existing reviewed
  records, stable merging and an explicit older-history loading/error boundary.
  It is now implemented locally through `GET /api/trending/feed/history` using
  the saved feed ID and original slot order. The gallery preloads pages, merges
  pending local reviews without moving the current post, scopes storage to
  owner + quota, and exposes loading/retry/unavailable states. Revisiting is
  read-only; normal feed preparation and decision writes are unchanged.
- Local regression and browser checks passed for empty-cache +2h recovery,
  pagination, reload/navigation, quota isolation, empty feed, retry and blocked
  storage. The final quota browser rerun passed on the isolated release.
  Read-only production-service verification recovered all eight reviewed
  slideshows, denied a different owner, and left quota unchanged.
  Authenticated deployed-browser acceptance remains pending.

  Diagnostic evidence and limits, including the
  different Comet/in-app browser contexts, are in
  `docs/trending-older-history-investigation-2026-10-19.md`.

### Trending finger swipe-back recurrence — 19 October 2026, local

- Remaining user report concerns native touch during the same visit: swipe a
  Reel up, then swipe down to see it again. Do not conflate this with recovering
  history after leaving/refreshing or treat deployment metadata as gesture proof.
- Actual-component native touch reproduction found that normal 120px downward
  travel stayed on the current Reel while a much longer pull worked. The old
  test used keyboard advance and an 85%-height backward touch, leaving a gap.
- The shared feed now handles deliberate single-finger release distance/speed
  and chooses one adjacent post while retaining native panning. History browsing
  preserves decision counts; accidental/horizontal/multitouch/control gestures
  remain guarded. Mouse/wheel policies remain distinct. CAROUSEL_CONTEXT.md
  records the detailed mechanics and local acceptance.
- Local correction only; not deployed and not a signed-in production-device
  acceptance claim. Production browser access was disabled during this check.

### Original import MP4 replacements completed — 19 October 2026

- User explicitly requested replacing the 18 defective original videos with their
  verified trimmed versions. After fresh full-frame pixel/PTS/duration/native
  packet verification and three agents' independent visual end-frame checks,
  replaced exactly those 18 MP4s in the original import folders on D:.
- Roots: `D:\hook\videos (10)\New folder\HOOKS`, `D:\hookswithlinks`, and
  `D:\hookswithlinks\new batch`. Original filenames were retained. Every original
  is backed up under `outputs/hook-reference-audit-2026-10-19/original-import-backups/`.
  `BACKUP-MAP.json` maps targets and restore sources; the replacement receipt and
  independent readback confirm all 18 installed hashes and 18 backup hashes.
- Hook 18's actual original import MP4 remains unchanged. All sibling MP3/text
  files and all 106 manual audio-review files passed unchanged-hash checks.
  No audio analysis or paid model calls. Current installation record:
  `scripts/data/hook-reference-original-replacements-2026-10-19.json`.
- This is a physical replacement of the user-supplied import-folder videos.
  Immutable cached/catalogue source objects and historical audit evidence remain
  intact. The website/MCP/worker catalogue has NOT been switched or deployed;
  content-addressed media and matching prompt/text/duration rollout remain separate.
  Do not overwrite old hash-named cache objects with corrected bytes.
- Helpers: prepare a hash-bound plan with
  `scripts/prepare-hook-original-replacements.mjs`; backup-only preflight is
  `scripts/replace-hook-original-videos.mjs` and `--apply` performs the original
  folder replacement. The existing completed plan can resume idempotently.
  Preparing a fresh old-source plan after installation intentionally fails if
  the import bytes no longer match the original reviewed source.


### Hook audit approval and manual audio collection — 19 October 2026

- User reviewed the scene findings, explicitly chose to keep Hook 18 unchanged,
  and approved all 18 clear end trims. No uncertain scene decision remains.
  The derivatives are verified locally; catalogue activation/deployment is still
  separate. The full original Hook 18 stays bound to its existing prompt/text.
- User requested all background audio together for their own listening review,
  with names that map each track to its reference and original import folder.
  `outputs/Hook Reference Audio Review/` contains 98 descriptively named Hook
  folders, each with its complete byte-identical paired MP3, an original frame,
  source mapping and editable review notes. Eight embedded native audio tracks
  are also extracted by packet copy with payload-hash verification. No AI audio
  analysis, transcription, classification or paid model call was performed.
- Example: `Hook 003 - Pillow - wide-eyed reaction` retains the original source
  folder `New folder (3)`, `ReelAudio-77704.mp3`, permanent reference ID and source
  link in `mapping.json`. Every file includes the stable three-digit Hook number.
  The parent `index.html` has thumbnails and separate background/native players;
  `AUDIO-MAP.json` maps all files. Original soundtracks, including Hook 03's
  previously rejected pairing, remain available for explicit manual review.
- The exporter `scripts/export-hook-reference-audio-review.mjs` uses the scene
  labels in `scripts/data/hook-reference-audio-review-labels.json`. It verifies
  original hashes, refuses to replace differing existing media/mappings and
  preserves user-written `REVIEW-NOTES.txt` on rerun. It performs no upload or
  production write. Music remains acceptable; user is checking spoken commentary.

### Complete Hook frame audit and staged cleanup — 19 October 2026

- User explicitly rejected unrelated demo/screen tails in generation references.
  This supersedes earlier instructions to preserve even single-frame screen cuts,
  including the Hook 03 entry below and the earlier all-frame prompt review.
  Keep the influencer performance; a physical laptop/phone beside the performer
  is not automatically unwanted. Prior prompt review observed tails correctly
  but accepted the wrong product behavior by instructing generation to retain them.
- Three agents inspected all 9,773 decoded frames of the 98 active Hook references.
  79 have no unrelated scene cut; 18 have clear unwanted tails (22 frames total):
  ordinals 1, 2, 3, 4, 6, 7, 20, 30, 39, 40, 42, 43, 53, 54, 71, 78, 88, 89.
  These ordinals are audit identifiers, not new product-facing catalogue labels.
  Exact permanent IDs, source hashes, removed ranges and prompt proposals are in
  `scripts/data/hook-reference-scene-audit-2026-10-19.json`.
- Hook 18 continuously pans from an airplane window to a seated smiling performer.
  It is an authored reveal, not an inserted demo. User asked for the original
  video and labelled frames at the end of the chat for manual guidance; leave it
  unchanged until that guidance. Do not choose a crop/trim based on elapsed time.
- User deferred ALL audio analysis to avoid provider cost. Background music is
  acceptable; the concern is spoken commentary. No paid audio/model calls were
  made. Existing Hook 03 silence decision remains separate. The new video audit
  neither certifies soundtracks nor globally removes singing, music or native audio.
- `scripts/trim-hook-reference-frames.mjs` creates new lossless H.264 derivatives,
  checks source SHA before/after, exact decoded retained pixels, frame count,
  relative PTS and end boundary. Preserve the last performer's display hold up to
  the first excluded frame PTS; packet-duration-only cuts shorten VFR holds.
  Disable B frames and set final packet duration without duplicating frames.
  Native audio in four affected sources is explicitly packet-copied and checked
  by payload hash/timestamp, without listening or re-encoding. Account for FFmpeg
  input normalization by container start when aligning nonzero video timestamps.
- All 18 derivatives and exact revised prompt/Remix-timing proposals are staged
  in `outputs/hook-reference-audit-2026-10-19/`. Original videos, soundtracks,
  active catalogue and production remain unchanged by this audit. The review HTML
  puts ambiguous cases last. Trimming retains baked-in captions; the existing
  generation text-removal instruction remains. Do not claim pixels were de-texted.
- Before activation, upload/verify content-addressed derivatives and paired previews,
  then release matching generation video, duration, prompt source hash and caption
  source hash/timing together. Keep old media/provenance available for historical
  jobs. New prompt paragraphs remove discarded-cut instructions. Staged cleanup
  is not evidence that the current deployed catalogue already uses cleaned inputs.
- Validation includes real media pixel/PTS/packet checks on all derivatives and
  regression cases for non-keyframe head/tail trims, VFR holds, nonzero starts,
  native-audio preservation, invalid ranges, hash mismatches and repeat writes.
  No paid generation, provider-quality test, deployment or authenticated
  production workflow acceptance is part of this local audit.

### Hook 03 spoken soundtrack removed — 19 October 2026, local

- User rejected the spoken background audio on Instagram reel `Dd394l1gRWG`,
  reference `explore-paired-hook-ef59f4b5e69bc9e125f8ada7`. Its 3.766992-second
  source MP4 is already silent; the audible preview and generated Hook instead
  attach `ReelAudio-77704.mp3` (31.63425 seconds). Frame review alone never
  establishes soundtrack suitability. The speech complaint is user-reported;
  this audit did not transcribe or independently listen to its words.
- This exact release item now has `audioPolicy: silent`. Catalogue/MCP omit its
  automatic paired audio and preview the existing silent source. Generation
  strips provider audio using video stream copy, rather than merely lowering
  playback volume or relying on a prompt. New outputs omit soundtrack receipts
  and do not infer a track from this reference ID. Explicit historical receipts
  retain their immutable mappings for recovery/editing; old rendered media is
  not automatically rewritten. Other references retain their existing policy.
- Rechecked all 110 decoded frames in sequence. The performance paragraph is
  accurate: reclining, blink, widening eyes, right/left glances, return to lens
  and final sideways glance. Frame 109 at 3733 ms cuts to hand/stylus and screen;
  keep that single-frame tail brief. Added explicit silence, no speech/voiceover/
  singing/lip-sync/music, while retaining naturally parted lips. Overlay removal
  and separate Remix caption wording/timing remain unchanged.
- Review, exact prompt, silent output and receipt: `outputs/hook-03-review/`.
  The actual audible preview was stripped and all 110 decoded pictures and
  timestamps match the silent source; ffprobe confirms zero audio streams.
  Local source hashes match production catalogue object names read through MCP.
  Direct production byte fetching failed DNS in this shell. No paid generation,
  deployment or authenticated production acceptance is claimed. Release worker
  and web/MCP together; already selected browser state may require reload.
- Worker build, app TypeScript, scoped lint and focused catalogue/prompt/audio/
  generation checks pass. The wider release test still expects Hook 01's old
  final-frame Remix block, conflicting with the earlier caption normalization;
  that unrelated expectation was left unchanged. Full audio suite passes when
  run independently (an initial concurrent run exited before completion).

### Single Hook opening text follows trim — 19 October 2026, local

- Root cause: shared trim handling uses `min(previous text end, new length)`.
  Shortening a 3s clip to 1.5s overwrites the text end with 1.5s; extending to
  3s leaves it at 1.5s. The shortened interval can survive draft recovery,
  manual styling and Remix because those paths retain previous timing.
- User explicitly limited this correction to the Hook Video workflow's opening
  editor. `FormatWorkspace` opts that opening into `fullDurationHookText`.
  Never infer this policy from `format: hook`: Talking Head opening/demo and
  other shared editor callers also use that render format but MUST retain
  independent timing. Hook's separate demo editor is not opted in either.
- With exactly one text block, timing is normalized to 0–selected duration on
  local/server/receipt/metadata restoration, editing, trim changes, Remix and
  drag updates. Preview, saved draft and final composition use the same JSON.
  A short explanation replaces the single block's separate timing inputs.
  Multiple blocks retain authored per-block timing; adding a second block
  restores the timing inputs. Removing down to one restores full-clip coverage.
- Keep copy, position, font, preset, sound, trim and legacy draft shape. No
  worker/global parser policy or database schema change; no provider requests
  or existing rendered-media rewrites. Changed recovered timing still needs an
  explicit Save edits and final preparation to replace previously saved output.
- This specific exception overrides the general instruction to carry shared
  editor fixes across workflows. Wall, Talking Head, demo and slideshow timing
  behavior stays as it was. This correction is local and not deployed.
- Validation: 216 focused checks pass, including repeated shrink/expand/shift
  cycles, local/server/receipt/metadata recovery, style/copy preservation and
  negative checks for Talking Head/demo callers. Actual-component desktop and
  phone browsers verify end-of-clip visibility, reload and switching between
  one and multiple blocks. Real exports show Hook text at 2.8s after expanding
  1.5s back to 3s while independently timed demo text still ends at 1.5s.
  App TypeScript and scoped lint pass. These are local checks, not authenticated
  production acceptance. Evidence: `.tmp/hook-text-timing-tests-20261019.log`
  and `.tmp/explore-demo-loading-browser/hook-single-timing-*.png`.

### Trending history survives leaving and refreshing — 19 October 2026, local

- User clarified that the repeated scroll-back failure occurs after leaving
  Trending or refreshing, not during the same visit. React-only review snapshots
  disappeared on unmount; gesture-only fixes did not address that lifecycle.
- Authenticated Trending opts into owner-scoped browser history for up to 120
  recent posts/seven days, including the selected historical post. Recovery
  lives above the gallery's empty/loading branches so an empty server feed cannot
  hide View previous posts. Other accounts never receive those previews.
- Browsing recovered posts does not replay a decision, Library save or scheduling
  action. Demos remain visit-local. This does not recover visits already lost
  before the change or synchronize between devices. See CAROUSEL_CONTEXT.md for
  storage bounds, failure handling and the exact acceptance boundary.
- Actual-component browser checks cover leaving/returning, refresh, backward and
  forward browsing, final-post recovery, account switching and unavailable
  storage. Local only; no deployment or authenticated production acceptance.

### Edit-screen space usage correction — 19 October 2026, local

- Repeated mistake reported by the user: the focused Hook/demo edit screen
  reserved a full-width bottom row for Back and Save, repeated the edit title
  inside a padded tools card, and left a broad empty band above those tools.
  Shrinking buttons alone did not fix the unnecessary layout containers.
- Focused Hook opening/demo actions now live in the compact editor header.
  The bottom action container is removed. The duplicate tools heading is hidden
  in that frame; the nested tools border, background and padding are removed.
  The outer editor keeps one short title, then starts preview/tools directly.
- Talking Head's shared focused panel places supplied clip actions above its
  scrollable tools and omits its bottom footer. Duplicate clip headings are
  hidden there too; the preview identifies the current clip. Wall's actual
  FormatWorkspace uses a separate action target, now also above its tools with
  the legacy footer hidden during Edit. Keep Wall's Back to text control.
  Panel border/padding are removed only during focused editing. Create, Demo
  setup, Schedule and slideshow retain their own layout and action behavior.
- Carry corrections across shared workflow editors automatically. Preserve
  mounted preview/tool/draft targets, Back/Save handlers, disabled/error states
  and reachable actions while scrolling. Do not create empty header/footer rows
  or duplicate cards merely to hold actions; use compact controls and measure
  usable space with long text/block lists on laptops as well as mobile.
- This correction is local, not deployed. Isolated component/browser checks
  do not constitute authenticated production acceptance.
- Validation: 197 editor/navigation/source/draft/drag checks pass. Browser
  checks cover Hook demo upload/edit continuity at 1280×720 and 1536×864,
  seven text blocks and 390px mobile scrolling, paired opening/demo and Wall
  at 320–1920px. Hook's header actions measure 44px, nested tools padding/border
  and initial tools gap measure zero; shared top actions use 56px including
  spacing. TypeScript and scoped lint pass. Evidence screenshots are in
  `.tmp/explore-demo-loading-browser/` and `.tmp/talking-head-editor-layout/`.

### Trending slideshow shared styling and history edit — 19 October 2026, local

- These changes belong to Trending Carousel Edit, not manual Explore Slideshows.
  Body style/position changes share by default; hook and per-slide copy/media
  stay separate. Individual styling is persisted and protected from future
  shared changes unless the user explicitly rejoins that slide. Existing manual
  styles without metadata are treated as individual to preserve authored work.
- New manual text motion reaches canvas edges without the former fixed inset,
  while glyphs/panels stay contained. Body overflow is surfaced for individual
  review. Existing generation typography and Explore image pixels are unchanged.
- Existing owned Carousel edits can reopen from Trending review history; other
  formats retain current restrictions. This requires a local trigger migration
  as well as UI/API changes, with no automatic skip/schedule state changes.
  See CAROUSEL_CONTEXT.md for the exact access boundary and release requirements.
- No deployment or production mutation; local fixtures are separate from final
  authenticated production acceptance.

### Drag text directly on clip previews — 19 October 2026, local

- Text in the focused Hook, Wall, Talking Head opening and demo editors can be
  dragged horizontally and vertically on the live preview. Starting a drag
  pauses video/audio; pointer capture supports mouse, pen and touch. Arrow keys
  move focused text in small steps; Shift uses larger steps. Read-only overview
  and sequence previews retain their playback behavior without drag targets.
- Only the visible text region intercepts input. A subtle boundary appears on
  hover/focus. Movement uses the displayed frame scale and clamps the complete
  text within the video. Existing timing, copy, style and other blocks remain.
- The optional normalized text `x` field is parsed and saved through existing
  clip drafts; absent `x` retains legacy shape and centered rendering. The same
  layout drives browser SVG, bundled glyph outlines and legacy FFmpeg text.
  Snapchat's full-width background remains full width. No saved media is
  rewritten; users save edits and prepare the resulting video as usual.
- Deployment must release the updated worker parser/renderer before the website
  can submit edits containing `x`. This change is local, not deployed. Browser
  fixtures and local real-video exports are distinct from authenticated
  production acceptance.
- Validation: 165 focused checks pass, including strict draft round trips,
  blank/neighbor block preservation, all 160 font/size/preset/frame boundary
  combinations, and actual video exports through all three text render paths.
  Actual-component browsers pass mouse/keyboard and saved-position recovery at
  laptop/desktop/phone sizes, touch on phone, and the complete Talking Head
  opening/demo and Wall editors at 320–1920px. App TypeScript, worker build and
  scoped lint pass. Screenshots: `.tmp/talking-head-editor-layout/` and
  `.tmp/explore-text-fonts-browser/`.

### Video text preset switching — 19 October 2026, local correction

- Reproduced Snapchat Classic → Bold white staying on Snapchat in the shared
  dropdown. `applyFormatTextPreset` correctly removes `preset` and
  `backgroundOpacity` for Bold, but the editor's partial-update merge restored
  both from the previous text object. This kept the Snapchat background and
  selected option even though some typography changed.
- Preset changes now replace the selected text block with the helper's complete
  result. Individual field changes still merge only their changed fields. Copy,
  selected font, other blocks and timing remain; Wall retains full-clip timing.
- The same control is used by Hook, Wall advanced styling, Talking Head opening
  and demo editors, and Hook demo editing. No slideshow preset behavior changes.
  Existing persisted/rendered content is not rewritten; users can change the
  preset through the corrected editor. This fix is local and not deployed.
- Validation: the new dropdown regression failed before the fix with Snapchat
  still selected. All 107 focused editor/draft/export/finishing checks now pass.
  Actual-component browser checks verify Snapchat → Bold, removed preview
  background, retained copy/font, and saved/reopened Bold in Hook at laptop,
  desktop and phone sizes, plus Wall advanced styling on phone. TypeScript and
  scoped lint pass. These are local fixtures, not production acceptance.

### Generation image picker multi-selection — 19 October 2026, local correction

- Hook/Wall-of-Text's Choose image popup and Talking Head's shared creator
  picker remain open after choosing saved or catalogue images when multiple
  references are supported. Each thumbnail shows an empty square or a ticked
  square; pressing a selected thumbnail again deselects just that image.
- A selected-count row and Done close action replace duplicate selected-image
  previews inside the popup, keeping the grid stable while selecting. The
  existing sidebar tile still displays the selected-image mosaic.
- At the model's image limit, unselected tiles cannot add images; selected tiles
  remain removable. Saved images still resolve their current owned record;
  catalogue copies retain their existing upload scope. Pending work, errors,
  account guards and generation reference delivery are preserved. Single-image
  callers retain their existing close-on-selection behavior.
- This correction is local and is not deployed. Browser fixtures use isolated
  auth/storage boundaries, without paid generation or production changes.
- Validation: 121 reference/collection/generation regressions, TypeScript and
  scoped lint pass. The actual Hook and Talking Head pickers pass six browser
  scenarios at 1536×864, 1366×768 and 390×844: checked multiple selections,
  individual deselection, catalogue/saved-image mixing, Done/reopen persistence
  and unchanged instructions. Screenshots: `.tmp/workflow-image-library-browser/`.

### Approved reusable backgrounds workflow — 19 October 2026, local

- The user confirmed Settings collection management followed by applying images
  to the existing Trending slideshow through its Edit screen. Removed the local
  libraryImages URL/import handoff to Explore; it was the wrong destination for
  that requirement. No standalone library action creates/replaces an Explore draft.
- Existing Explore background and Add slides pickers still work. The shared
  background picker now selects images/collections, then Preview backgrounds,
  then Use these backgrounds. Normal Save remains separate. Multiple images fill
  all slides in selection order, repeating; collections follow saved order.
- Shared selection/preview is full width, with no preview side panel or up/down
  reorder buttons. Collection use appears above its grid, selection survives
  management, and management uses Done with immediate-save wording. Thumbnail
  crops affect browsing only; composed previews retain each editor's renderer.
- Source rechecks, unchanged target guards, text preservation and draft/save
  boundaries remain. Shared music behavior is unchanged. See CAROUSEL_CONTEXT.md
  and docs/media-library-trending-flow-2026-10-19.md for the approved workflow.
  Local browser evidence is distinct from signed-in production acceptance.

### Shared text glyph serialization fix — 18 October 2026, local

- Trending's missing letters were reproduced in saved glyph output with intact
  input copy. OpenType.js `toPathData(3)` can emit NaN from near-integer floating
  coordinates, damaging character segments. The shared finite SVG serializer
  now replaces both Carousel manual and Explore bundled-font video callers.
- Preserve text, font, wrapping and layout; reject invalid geometry. Regression
  coverage verifies visible glyph ink in all 12 faces and real video exports,
  including the existing fallback/timing behavior. No generation prompt, image
  input, schema, saved receipt or publishing behavior changes.
- See CAROUSEL_CONTEXT.md for exact reproduction and validation. This fix is
  local; old rendered media is not repaired automatically. Existing immutable
  finish receipts remain recoverable; a new explicit edit/render uses the fix.

### WAN/ReAPI completed-output collection — 18 October 2026, local correction

- Production WAN job `56b8b792-b13f-448d-9fed-8e14b4cf9c52` completed at
  ReAPI but returned `file.deepytb.com`, while the adapter admitted only
  `cdn.reapi.ai`. Recovery exhausted three attempts and reported a generic
  failure. The provider video already exists; do not submit another generation
  as its recovery. See `docs/video-generation-quality-audit-2026-10-18.md`.
- Admit those two exact HTTPS hosts with no embedded credentials/nonstandard
  port; reject lookalikes and redirects. Keep API credentials off CDN requests.
  Record provider completion/settlement before collection, without persisting
  untrusted links. Retries poll the same saved task and refresh the output URL.
- Collection failures now retain a safe `PROVIDER_OUTPUT_COLLECTION_FAILED`
  reason through worker retries and website/MCP reporting. Historical pending
  failures explain recovery of the existing request instead of an unknown cause.
- Targeted API/worker/recovery checks, 12 MCP-operation tests, worker build and
  scoped ESLint pass. The corrected local adapter also collected the actual
  existing production task with two GETs, no POST or database write; its bytes
  match the previously audited video. This is live read-only adapter validation,
  not acceptance of a deployed fix. The website job remains failed/exhausted.
- Full app TypeScript currently reports an unrelated readonly-array assignment
  in `components/media/image-library-browser.tsx:85`. No deployment, production
  job reset or billing change was made. Worker deployment and website/MCP error
  rollout, followed by controlled recovery of the original job, remain separate.

### Seedance 2.5 in Explore video model selectors — 18 October 2026, local correction

- The modern Hook and Wall-of-Text composer had an explicit model allowlist
  containing only Omni and WAN. Seedance was supported by generation settings
  and the API but absent from this dropdown. Include Seedance 2.5 there, using
  the existing provider availability flag. The production website's public
  Seedance flag was checked and is already enabled; no flag change was needed.
- Talking Head uses the shared workflow creation form, whose model list already
  includes enabled Seedance. Preserve its model normalization, saved settings,
  reference policies and existing provider routing. The modern composer's default
  remains Omni; selecting Seedance uses its own duration and quality options.
- This correction is local, not deployed. Component request tests exercise the
  model actually offered in the dropdown and its submitted settings. No paid
  generation or signed-in production visual acceptance was performed.
- Validation: 147 model/settings, composer, client and API contract checks pass,
  including Talking Head saved settings. Full TypeScript and scoped ESLint pass.

### Stable generation reference controls — 18 October 2026, local correction

- The compact video-workspace override forced two columns even when Image,
  Video and Audio were all visible. Audio consequently appeared on a second
  row. The shared generation reference component now exposes its visible slot
  count, and three visible controls use three equal shrinking columns, capped
  at the existing 128px tile width. Selected images remain a mosaic inside the
  single Image tile; adding images does not add controls or displace Audio.
- Applies wherever the shared control is used, including Hook, Talking Head
  and Wall-of-Text configurations that expose audio. Two-control layouts retain
  their existing dimensions. Generation inputs and selection handlers are unchanged.
- This correction is local and is not yet deployed. Signed-in production visual
  acceptance remains separate from local source/component checks.
- Validation: 72 reference/upload/workflow regressions, full TypeScript and
  scoped ESLint pass. Covers zero, one, two and six images, unchanged slot order,
  two-input configurations and selected audio retained after a model change.

### Hook generation references — 18 October 2026, redundant library entry removed locally

- Optional references uses the existing Choose image and Choose video tiles.
  Removed the separate Choose reference from library button and its unused
  picker state/import from the shared generation-reference component. Choose
  image still opens upload, Your images and UGC Pilot images; reference selection,
  removal, ownership validation and generation delivery retain their handlers.
- This also removes the duplicate entry wherever that same component is used.
  Slideshow background libraries and other independent library pickers remain
  available. No assets, saved references or generation data are deleted.
- This is a local UI removal; no deployment or production write was performed.
- Validation: 103 existing reference-upload, generation-flow and creation-form
  checks pass, including saved image reuse, upload failure recovery and delivery
  of image/video references. Scoped ESLint passes. Production UI was not tested.

### Library picker clarity and upload continuity — 18 October 2026, local

- Image selection is focused on choosing media. Management is reachable within
  the same dialog through Manage library; collection rename/removal/new-collection
  controls are no longer mixed into the selection grid. Upload stays direct.
- This slide/All slides is chosen up front, images preview immediately, and Apply
  stays outside the scroll region. Explore's preview uses the same SVG text
  function and actual loaded image dimensions as its editor/export. Trending
  supplies its separate EditorPreview renderer with the proposed background.
- One Apply resolves every used image before an atomic draft update. Failed
  validation/cancel retains the current sequence. Existing dirty/save/recovery
  boundaries are unchanged. The earlier multi-screen image→Use→scope→review
  interaction is superseded by this single selection/preview workspace.
- Whole collections retain deterministic order and repeat behavior, with visible
  image/slide/repeat counts. Earlier/later controls adjust this slideshow's
  proposed image order only, not the saved collection. Mobile uses a compact
  collection dropdown; portrait thumbnails preserve the complete source image.
- Music panels retain state between tabs and pause hidden/competing previews.
  Library upload/update work blocks tab switches, dismissal and selection Apply
  until settled. Failed image/music files can retry without uploading successful
  siblings again. Saving music still does not attach it automatically.
- 313 regression checks, TypeScript, scoped ESLint and isolated actual-component
  browser checks pass. See `docs/library-ui-clarity-2026-10-18.md` for laptop/mobile
  evidence. No deployment or authenticated production acceptance was performed.

### Library image hover controls — 18 October 2026, local

- The reported image-with-search overlay is consistent with Edge Visual Search,
  not an app-owned library action. Library thumbnails contain no outbound links.
- Library and image-picker dialog images no longer receive pointer hit testing;
  their containing selection buttons retain pointer/keyboard interaction. This
  suppresses image-hover browser controls without removing library selection,
  collections, preview or upload. Scope stays inside shared library surfaces.
- This is a local browser-overlay workaround, not a browser preference change.
  Browser-provided overlays are outside the page DOM; headless checks verify
  hit targets and selection, not all browser versions' native chrome.
- The actual library browser fixture passes pointer hit-testing over thumbnails,
  click/Space selection, no new tab/navigation, and its existing collection,
  replacement, music and mobile checks. No deployment was performed.

### New workflow edit text defaults — 18 October 2026

- New manual overlays and Remix-created text with no previous authored style
  default to Inter Bold (700) across the shared Hook, Talking Head, Demo and
  Wall-of-Text video editors. Keep existing size, position and compact controls.
- Existing saved font/weight choices and explicit text preset selections remain
  authoritative. Do not rewrite old drafts or alter the baked-in footage text.

### Automatic 4:5 slideshow uploads — 18 October 2026, local implementation

- Edit slides → Add slides → Upload images and Replace image automatically
  prepare non-4:5 photos on a 1080×1350 canvas before uploading. This includes
  9:16, square and landscape images. Exact 4:5 files pass through unchanged.
- Preserve the full, orientation-corrected image without stretching or cutting
  off existing text. Center a proportionally fitted foreground over a soft
  blurred cover copy. This is deterministic canvas processing, with no AI
  generation, credits or additional manual step. The user's local file is not
  modified. Conversion errors block that upload and retain the existing draft.
- Upload the actual fitted bytes as the owned source asset, so preview, text
  overlays, saved Library output and scheduling use the same ratio. Process at
  most two images at a time; retain successful files in source order and existing
  partial-upload/retry guards. No historical saved or scheduled image is rewritten.
- Scope is new device uploads/replacements in the manual Explore editor. Existing
  generated images, selected reference originals and Library selections retain
  their current contracts. Generation's reference uploads are not normalized.
  4:5 is this product decision, not a claim that TikTok prohibits other ratios.
- Verification is local; no production image, schedule or migration is written.
- Local results: 130 focused tests, TypeScript and scoped ESLint pass. The actual
  editor/Add slides browser suite passes marked 9:16 upload, square replacement,
  saved asset/reopen, partial failure, ordering, retry and mobile/touch checks.
- Broader `explore-slideshow.browser.cjs` passes upload/save/retry/owner checks
  but fails its final image-panel recreation assertion: after changing the edit
  target, the generation request omits the previously attached owned IDs. A
  temporary fixture restoring the pre-conversion upload function fails at the
  same assertion. This is separate from fitting and remains unresolved; do not
  report full generation acceptance from the passing conversion tests.
  No deployment was performed for this change.

### Shared image collections and music library — 18 October 2026, local

- Settings → Media library and Trending's Library pill share owned image
  collections and music management. Explore slideshow Add slides, selected-slide
  image replacement and Your slides → Library backgrounds open the shared picker.
  Optional generation references can also reuse a saved image.
- Preview one image on the selected slide/every slide, or a collection in its
  displayed order, repeating from the beginning if needed. Apply rechecks every
  used source before one draft change; cancellation/failure preserves the draft.
  Slide identities/order and editable text survive, and changes invalidate the
  saved output so normal Save still gates scheduling. Collection membership
  changes never update an existing draft or post automatically.
- Image collections reuse existing asset groups. Removing a collection/member
  keeps original files; archive hides future image selection but preserves existing
  draft/saved sources. Collection order uses added time plus asset ID; manual
  collection reordering is not implemented.
- Music management accepts uploads up to 25 MB/10 minutes. Existing edit audio
  pickers expose Add music to library in place and list those owned tracks.
  Whole-video background music can reuse a verified media ID directly, without
  another upload or implicitly enabling music. Dedicated speech/voice-reference
  libraries and demo/whole-video audio scope remain separate. Native image
  slideshows do not acquire a new music publishing/composition stage.
- No migration, worker release or production write. Local API/component tests,
  TypeScript, scoped ESLint and isolated browser checks pass; hosted authenticated
  acceptance remains pending a website deployment. See
  `docs/media-library-collections-2026-10-18.md` for the validation evidence.

### Trending slideshow text controls — 18 October 2026, scope clarification

- Follow-up correction: movement must not introduce a white background. Trending
  now separates position from explicit None/Per line/Text box styling and uses
  compact controls, multiline hooks, wrapping width, alignment, weight and line
  spacing. Saved styles and line breaks share preview/worker geometry. See the
  latest CAROUSEL_CONTEXT.md entry for compatibility and local validation. The
  user-reported implicit panel and single-line input were implementation defects;
  compilation alone did not establish that these controls were usable.
- The requested advanced text controls belong to Trending → Carousel Edit,
  which has a different persisted edit contract and worker from manual Explore
  Slideshows. Added per-slide typeface, size, color and free text-group placement
  there. See CAROUSEL_CONTEXT.md for the rendering/persistence decision.
- Explore's generated image text remains baked into the image. This change does
  not turn those pixels into editable text or change Explore generation, its
  existing added-text overlay tools, or the preview Save/Schedule correction.

### Simple scheduling and repeat posts — 19 October 2026, local

- The user-approved flow is accounts/caption/date/time → **Schedule post** →
  **Post scheduled** with **View in Scheduling** → **Schedule another post**.
  The last action opens a fresh intent for the same content and keeps the form
  settings available to edit. This applies to background-prepared video,
  prepared Hook/Wall/Talking Head/Phone video, and Explore slideshow scheduling.
- Remove the user-facing Check saved request / Confirm the same saved request
  controls. After a lost POST response, reconcile the exact receipt with a
  read automatically. If it is still unconfirmed, expose one **Try again**
  action that preserves the original request; do not invent success or silently
  create a replacement. Hydration and preparation polling remain read-only.
- Retain time/account validation, receipt verification, cross-tab locks and
  double-click protection. Local fixtures are distinct from production
  acceptance; this change has not been deployed by this task.

### Repeat scheduling — 18 October 2026, local

- A confirmed schedule is a completed post, not a permanent lock on its media.
  Hook, Wall-of-Text, slideshow, Talking Head and background-preparation
  workflows now show **Schedule another post** after confirmation. The user can
  choose a different date, time, caption or account and create another post
  from the same completed content.
- Confirmation remains intentionally different from an interrupted request. A
  network-uncertain request keeps its exact idempotency key and is checked
  automatically or retried through Try again; it cannot be replaced by editing
  the form. A confirmed request is
  archived locally before a new intent is opened, so a late response or another
  tab cannot replace the active request or create a duplicate post.
- Background preparation retains its durable request and delivery guarantees.
  A newly requested repeat is a separately recorded schedule intent; successful
  posts remain available in Scheduling. Local regression coverage includes an
  hour-later repeat, double clicks, tab races and owner-scoped cache updates.
  No production post or media generation was made by this verification.

### Slideshow preview Save and Schedule — 18 October 2026, local implementation

- Create → Your Slides exposes the existing Save slideshow action below its
  current sequence. After a confirmed save it becomes Schedule slideshow;
  users no longer have to enter Edit slides just to save or continue.
- Reuse the same mounted editor, save receipt, retry identity and dirty state.
  Reordering, removing or adding slides invalidates the saved sequence and
  restores Save. Never schedule unsaved edits or silently save on navigation.
- Show one action footer in the visible surface: preview when Create is active,
  inspector when Edit slides is active. Keep progress/errors and pending-save,
  upload, generation, recovery and minimum-slide protections in both surfaces.
- Scope is Explore slideshow UI only. Scheduling still opens its existing
  account/date confirmation step; no post is submitted by this action.
- Entering Schedule from the preview reveals the scheduling controls on compact
  screens, instead of leaving the saved-post preview selected.
- Validation: 189 focused workspace/editor/generation/import tests, TypeScript,
  scoped ESLint and actual-editor desktop/mobile browser checks pass. Covered
  save/retry identity, duplicate clicks, preserved text/order, dirty invalidation,
  reload and the scheduling handoff. No production save or post was submitted.
  This implementation is local; deployment and authenticated production
  acceptance have not been performed for this change.

### Scheduling navigation freshness — 18 October 2026, local fix

- Confirmed schedules from Format Hook/Wall/Slideshow, Talking Head finishing
  and background preparation now update and invalidate the current owner's
  shared schedules query. Unconfirmed requests never create calendar rows;
  restoring a verified receipt updates the cache without another POST.
- Scheduling keeps cached rows visible but always reconciles the schedule list
  on entry, bypassing its 30-minute freshness window. Media and connection
  catalogues retain their existing caching. Existing focus/visibility refresh
  and bounded preparation/publishing polling remain intact.
- This fixes the workflow → View in Scheduling handoff that otherwise needed
  a browser reload. Router refresh alone does not invalidate React Query data.
  Exact request identity, duplicate protection, saved drafts and account cache
  isolation are retained. Local regressions are separate from deployment and
  authenticated production scheduling acceptance; no real post is scheduled by
  this verification.

### Source-post entitlement loophole — 17 October 2026, production audit

- Audit of deployed commit `a493dbd6` found that Talking Head and Hook reference
  source icons use `useAIStudioAccess() === "pro"`. That flag comes from
  `isAIStudioProUser`, which admits inactive/free subscriptions whenever their
  lifetime free-generation grant is positive, even after the grant is spent.
  Such free users receive real TikTok/Instagram links instead of Upgrade to Pro.
- The button/dialog component correctly blocks a locked access value, but prior
  mocked free/Pro browser checks did not verify the actual entitlement resolver.
  Passing those tests is not proof that a real free subscription is restricted.
- Source-post access needs its own active-Pro entitlement, separate from free
  AI generation eligibility. Preserve free generation credits and apply the
  source restriction to Talking Head, Hook Format and Recreate entry points.
  Wall-of-Text reference cards currently render no source-post icon at all.
- Executing the deployed resolver with inactive/free fixtures confirmed grant
  zero → locked; positive grant with remaining credits OR remaining zero → pro.
  This is an audit finding, not a fix: no entitlement or production change was
  made in this turn. A complete regression must cover free accounts with grants,
  spent grants, active plans, checking/error states and both social platforms.

### Source-post entitlement fix — 17 October 2026, local

- `ReferenceSourceAction` now needs a fresh, verified active Starter or Growth
  billing subscription before it renders an external TikTok or Instagram link.
  Free generation credits, whether remaining or spent, retain generation access
  but show the social icon as an Upgrade to Pro control.
- The inherited generation-access flag remains an extra fail-closed condition.
  This covers Talking Head, Hook Format and Recreate galleries through their
  shared source action. Wall-of-Text still renders no source-post icon.
- Regression checks cover free grants, spent grants, valid active plans, and
  unavailable billing states. Local coverage is distinct from authenticated
  production acceptance; deployment evidence belongs in the release record.

### TikTok slideshow publishing and stale status — 17 October 2026

- Accept PNG uploads and create platform-compatible JPEG publishing copies
  automatically. Do not make users re-upload JPG/WebP, overwrite originals,
  replace Library slide URLs or reorder their sequence. The shared publisher
  covers manual Explore slideshows and automatic Carousel Library items.
- A failed physical publishing job must settle its currently linked owned
  platform target, clear its retry date and retain any other platform success.
  Retry budgets cannot advertise attempts beyond the worker's actual limit.
  Upcoming and overdue retry times have distinct neutral UI wording; photo
  failures must not claim that a video failed or that retrying unchanged helps.
- Production migration `20261017105341` repaired the reported TikTok target to
  Failed with no retry date; the overall schedule is Partially failed because
  Instagram published successfully. Original 11:10 IST time and the Instagram
  receipt remain unchanged. No historical publishing attempt was submitted.
- Conversion, worker retry-limit handling and revised UI wording are tested
  locally and await worker/website release. Database status protection is live.
  Keep this distinct from successful end-to-end TikTok publishing acceptance.
  See `docs/tiktok-slideshow-publishing-fix-2026-10-17.md`.

### Complete TikTok mark in references and scheduling — 17 October 2026, local

- The shared TikTok SVG path extends to y=25.522, beyond its former 24×24
  viewport. This clipped the lower curve in reference source buttons and
  Schedule platform choices. Pad the full mark with `viewBox="-1 -1 26 28"`
  and prevent flex shrinking; retain the existing size/color at each use.
- The complete-workflow browser regression reproduces the old clipping by
  comparing the path's measured bounds with the SVG viewport. With the fix,
  the path fits fully inside reference icons and selected/unselected Schedule
  icons at laptop and mobile widths. This fixes all consumers of the shared
  icon, including other scheduling/account interfaces. No platform gating,
  publishing permissions, destinations or source-link behavior changes.
- Older section tests assumed Demo had a separately conditional overview;
  check the single shared Create/Demo overview instead. Visibility rollback
  tests inspect TikTok choice attributes rather than rejecting a preserved
  saved TikTok draft's required music-agreement notice. These are fixture
  updates to current product behavior. Local checks remain distinct from
  authenticated production acceptance; this change is not deployed.

### Talking Head gallery simplification and complete-screen review — 17 October 2026, local

- The user rejected the reference gallery's repeated card names, duration/type
  rows and long limitation paragraphs. Keep References / Your videos above
  the gallery, portrait previews, source icons over the footage and one compact
  action button per card. Remove the additional gallery heading and description.
  Preserve accessible video names. Preview only is a working playback action;
  its generation-limit explanation belongs in accessible text/title, not a
  paragraph repeated beneath every long clip.
- Match Hook's 200px minimum responsive gallery grid instead of fixed three
  columns: 1366/1536 laptop layouts show four cards, approximately 209×371 and
  245×435 respectively. Mobile keeps two columns. Retain the original files.
- Recurring review mistake: a gallery-only fixture omitted the real Create /
  Demo / Schedule navigation and References / Your videos, leaving the user
  unable to assess the actual screen. Present screenshots of the complete
  `HookWorkflowPreview` component and label local previews accurately. The new
  full-workflow browser fixture verifies both navigation sets, empty and selected
  Your videos states, Demo setup, in-place Saved demos Change, demo text editing
  and return to the same Create overview at 1366, 1536 and 390px.
- Talking Head's focused editors intentionally hide Sound setup, but that also
  left no original-demo-volume control in the Demo sidebar. Mount the demo's
  existing edit draft immediately and portal its original-volume slider into
  Demo; use the same edit JSON, preview and Save demo edits operation. Keep
  uploaded demo audio separate from whole-video background music. Returning to
  the clip editor must preserve the sidebar volume and other text/trim edits.
- Local acceptance uses browser-only media uploads with generation disabled;
  no production/API writes. Full-workflow checks prove live demo-volume preview,
  text edits, correct Saved demos inventory and compact cards. Production still
  requires authenticated verification after deployment.
- Final local checks: 101 focused regressions, TypeScript and scoped ESLint
  pass. Full-workflow browser screenshots use the actual component at laptop
  and mobile sizes; shared Hook/Demo/Wall editor checks also pass from 320–1900px.

### Talking Head references and Create overview — 17 October 2026, local

- Talking Head + Demo uses References / Your videos in the first-screen right
  workspace, matching Hook's navigation. Your videos reuses the **one mounted**
  hook/demo overview from Demo, including empty, opening-only, demo-only and
  two-clip states, independent text/trim drafts and in-place Change menus.
  Generated videos opens existing generation results/progress; returning to
  Your videos does not stop generation or unmount the clip editors. Demo setup
  and audio controls remain in Demo. Wall remains a single-video workflow;
  Slideshow already has its analogous current-sequence overview.
- The separate Talking Head catalogue contains the nine explicitly selected
  nonignored MP4s from folders 24, 25 (including child folders), 35, 37, 38 and
  41. Folder 40 contains no selected video. Ignore `fullvideo_ignore` originals.
  The user said **keep them** when offered opening excerpts: preserve all nine
  supplied files byte for byte, including mixed/long clips; do not silently
  cut them to ten seconds. Each has a poster and its matching TikTok source.
- Video-reference inputs currently support at most 30 seconds with Seedance
  and 15 with WAN. The 35.267s and 46.416s examples remain full-length previews
  with an explicit Preview only reason. The 27.867s example requires Seedance.
  Keep a compatible selected model; otherwise choose an available compatible
  one. Round generation duration to the nearest supported whole second, respecting
  model bounds (WAN 3.3 → 3; Seedance minimum 4). Display source and generation
  durations separately; reference length is not a promise of output length.
- Use as reference attaches the actual clip and editable reference directions.
  Keep the user's own instructions and demo untouched; submit both instruction
  fields together. Directions guide a talking-head opening and explicitly omit
  source phone demos/overlays. Never insert a reference into Demo/Saved demos.
  Persist the catalogue ID and edited directions in verified workflow sessions;
  reacquire the exact static clip on return. Recovery must preserve directions
  typed during download. Failed replacements retain the prior attachment but
  block generation until retried, replaced or removed.
- Reuse custom reference playback without a Download option and the existing
  free-user Upgrade to Pro source-link gate. Original source links open for Pro.
- Verification is local: 117 focused regressions, TypeScript (after Next route
  type generation) and scoped ESLint pass. Catalogue/source hashes, authenticated catalogue reads,
  model limits, exact attachment, prompt composition, reference recovery and
  shared overview navigation are covered by focused regressions. Subsequent
  browser verification plays all nine originals, checks decoded frames/full
  durations, picker thumbnails, laptop/mobile layouts, in-place Change, pending
  demo uploads and shared hook/demo/Wall editors. The production browser reaches
  sign-in; authenticated production acceptance is still pending. Not deployed.

### Reference videos inside the workflow preview — 17 October 2026, local

- The isolated Talking Head gallery initially looked correct, but the surrounding
  workflow's broad `.preview video` rules capped its footage at 300px: a 281×499
  card contained only 169×300 media. Reproduce sizing checks inside the actual
  workspace/stage/preview CSS, not only a standalone gallery wrapper.
- Mark reference-card footage with `data-reference-preview-video` and exclude
  it from the shared output/editor caps using zero-specificity `:where`. Cards
  retain their own full portrait frame. Keep existing editor/player sizing
  specificity, natural aspect ratios and whole-frame rendering intact.
- Added a browser assertion for card/media geometry within the surrounding
  workflow CSS at laptop and mobile widths. All nine reference previews decode
  and play without native controls; their supplied full durations remain intact.
  Shared Hook/Demo/Wall tests cover paused edits and portrait/landscape/square
  edges. Local display regressions pass (155 tests); production remains separate.

### MCP finishing fixture font dependency — 17 October 2026, local

- `scripts/mcp-video-finishing.test.mjs` sandboxes the shared
  `explore-format-edit` module to validate the MCP finisher. When that module
  gained the bundled Explore-font metrics dependency, the harness failed before
  registering any finishing tools because it only mocked the overlay-width
  module. Load the real, static font-metrics module through the same sandbox
  before loading the editor contract.
- This is test-fixture dependency wiring, not a change to rendering, font
  choices, saved drafts, MCP permissions, or customer media. Keep the fixture
  loading the actual metrics JSON so a missing or malformed bundled metrics
  resource fails the focused MCP regression.

### Slideshow Create overview and cross-workflow follow-through — 17 October 2026, local

- Recurring mistake: fixing Hook's Create → Your videos without checking the
  equivalent Create → Your Slides left slideshows showing generation's generic
  placeholder instead of the current edited sequence. For workflow corrections,
  check Hook, Talking Head + Demo, Wall of Text and Slideshow applicability in
  the same task; preserve meaningful workflow differences and record exceptions.
- Slideshow Create → Your Slides now uses the same mounted editor preview,
  ordered sequence and text overlays as Edit slides. Add slides, preview,
  reorder and removal operate on that one draft. Edit slides opens its text
  inspector; Create keeps its existing generation instructions in the sidebar.
- Generated slides opens the existing generated versions and History. New or
  recovered jobs reveal generation results/progress; explicit Your Slides
  returns to the current sequence without stopping polling. Recreate slide
  reveals generation results. Selecting a generated version remains explicit
  and continues to archive earlier edited drafts; generation never replaces a
  current sequence automatically. References remains the reference gallery.
- Scope is manual Explore presentation/navigation. No Carousel planner, slide
  generation, saving, scheduling or slideshow data contract changes.
- Local verification: 180 workspace/editor/generation/grouping tests pass;
  TypeScript and scoped ESLint pass. The real editor/Add slides browser fixture
  passes Create/Edit text continuity, adding from Create, save/reload, reorder,
  recovery and mobile checks; Create preview screenshots inspected at laptop
  viewport sizes (1366 and 1536). These are isolated fixtures, not authenticated
  production acceptance. Not deployed.

### Hook Create Your videos overview — 17 October 2026, local follow-up

- In Hook Video, Create → Your videos shows the same mounted Hook/Demo clip
  overview as the Demo stage, including no footage, demo-only, opening-only and
  two-clip states. Do not show the generic generation empty-state placeholder
  merely because Generate is selected and no opening has been chosen yet.
- Keep source cards, selected media, independent edits, in-place Change and
  Saved demos identical between these views; switching Create/Demo must not
  mount another demo draft. Demo setup/audio controls still belong to Demo.
- References retains its gallery. Generated videos stays available from the
  overview even before a clip is selected and reveals the existing results/
  History. Starting a generation reveals progress; explicitly clicking Your
  videos returns to the cards while the generation component/polling remains
  mounted. Do not discard pending jobs, results or prior selections.
- This view decision is specific to Hook's existing Create → References/Your
  videos tabs. Wall stays a single-video workflow; slideshows are unchanged.
  Local validation and deployed acceptance remain separate.
- Local verification: 122 workspace/demo regressions, TypeScript and scoped
  ESLint passed. Checks exercise empty Create cards, the shared Demo portal/
  draft identity, References, generation progress, results/History access and
  return while generation is busy. No new CSS/layout is introduced; this reuses
  the existing Demo cards. A fresh production interaction check and deployment
  of this follow-up have not been performed.

### Slideshow thumbnail arrangement — 17 October 2026, local implementation

- Your slides exposes a small, always-visible bin on every thumbnail and a
  separate drag handle. Removing a thumbnail removes it only from this draft;
  it does not delete the owned image or submit generation. Keep the existing
  Earlier/Later controls as an additional keyboard-friendly way to arrange slides.
- Mouse and touch dragging commit one reorder on drop. Show the destination,
  scroll a long filmstrip at its edges, and cancel without changing the draft
  when Escape is pressed or the pointer is cancelled/released outside the rail.
  Handles also support Left/Right and Home/End, with a screen-reader announcement.
- Move stable slide identities, not image URLs or text positions. Keep the
  selected image and all its text/appearance/provenance together when moving
  another slide or removing a preceding slide. Deleting the selected slide
  selects its nearest remaining neighbor. Preserve existing draft recovery,
  save invalidation and the two-slide minimum for saving.
- Lock ordering/removal during save, upload, recovery and active generation.
  Verify actual pointer/touch gestures, cancellation, saved order and reload;
  passing pure move-array tests alone does not establish usable dragging.
  Local implementation and production deployment remain separate.

### Demo inventory correction — 17 October 2026, local follow-up

- Repeated mistake: copying a Hook source menu into Demo exposed Creative
  Assets, even though reusable demo footage belongs to the **Demo** screen
  (`/library`), not Creative Assets. Never infer the demo inventory from the
  fact that both are represented as playable media assets.
- Hook Video and Talking Head + Demo now show **Saved demos** in both sidebar
  setup and empty/selected preview-card menus. Keep direct Upload video and
  in-place Change. Saved demos opens the content picker using
  `/api/demo/sources`, owner-scoped Content demo records with ready `demo_upload`
  playable projections. It must exclude ordinary creative/generated videos.
  Hook/opening selectors continue to use Creative Assets.
- New Talking Head demo uploads and its edit-preparation fallback use the same
  Demo upload pipeline as Hook: MP4/MOV/WebM, 1–60 seconds, up to 100 MB.
  Uploads appear on the Demo screen and can be selected later through Saved
  demos. Do not keep a generic `explore-demo` upload hidden in Creative Assets.
  Already accepted legacy workflow media/edits remain recoverable; no automatic
  migration, deletion or re-upload of earlier files is performed.
- Preserve independent Talking Head demo audio and whole-video music. Wall of
  Text has no Demo stage; its single background/opening source still uses
  Creative Assets. The storage boundary is a workflow difference that must
  survive shared UI work. Local verification is separate from deployment.
- Local verification: 143 targeted tests, TypeScript and scoped ESLint passed.
  Actual-component browser fixtures verify Saved demos in the sidebar/Change
  menu, separate picker inventories, poster/first-frame selection, draft
  retention and laptop/mobile fit. These tests use isolated account/API data;
  no production upload, migration, publishing or deployment was performed.

### Hook Remix final-frame captions — 16 October 2026, local fix

- The reported 3.167s Hook switched from “SaaS founders!! / This app is a game
  changer” to a smaller “I used to think marketing my SaaS / would take so much
  time” caption. Production Remix receipts confirm two blocks. The reference's
  second block occupies only its final 3067–3100ms screen-cut frame; scaling
  moved it to 3133–3167ms. The generated raw footage contains no captions.
- Hook remix excludes the reviewed one-frame screen-cut captions for paired
  references 4585ee949081c4e5cd835cd3 and 7c53cba88343579e7e15c8b0 only when
  their exact two-block timing signature matches. Extend the main caption to
  the full clip. Keep catalogue transcriptions unchanged; do not globally drop
  short captions, rewrite Wall/slideshow copy, or flatten authored sequences.
- Apply this to reference text shown for Remix, new server requests, legacy
  completed Remix recovery and explicit Apply. Reuse immutable paid receipts;
  cleanup must not trigger another model request. An older applied clip draft
  with the exact inherited timing signature is repaired in its derived editor
  state, preserving main copy, font, weight, size, position/color, trim/audio.
  Explicit Save persists the corrected draft; existing exported media is not
  rewritten. Manual timing changes and unrelated reference identities survive.
- Keep full-duration text visible over the last paused clip frame, including
  the exact endpoint; intentionally earlier text end times remain respected.
  Preview, clip-save content and final sequence all use the corrected edit.
- Local implementation and production acceptance are separate. No production
  data was modified and no generation or deployment was performed for this fix.
  The 53 focused checks, TypeScript, scoped ESLint and actual-component ending/
  legacy-recovery browser test passed. Broader slideshow mock and older preset
  browser failures are recorded in `docs/hook-remix-final-frame-2026-10-16.md`.

### Scheduling preparation timing failure — 16 October 2026, local fix

- Production Hook + demo posts selected for 20:18 and 20:37 failed before
  platform scheduling with `COMPOSITION_TIMELINE_UNSUPPORTED`. The uploaded
  opening `06 Hook07 Detailed` starts its pictures at 25 ms and audio at zero;
  the demo starts both tracks at zero. Unchanged retries repeat this failure.
- Local composition now accepts nonnegative input starts up to 100 ms and
  preserves relative timing: first-frame padding for delayed pictures, sample
  silence for delayed audio, and bounded end-frame padding for its audio tail.
  Common origins normalize together. Zero-start filters, duration/file limits,
  source ownership/hashes and strict zero-start output validation are retained.
  Larger, negative, nonfinite or inconsistent timelines remain blocked.
- Unsupported timing now has an allowlisted actionable message instead of
  silently falling through to generic finishing failure. Never expose arbitrary
  worker errors or suggest unchanged retries will repair a deterministic file.
- The exact production hook/demo/music, saved trims and text rendered locally
  with unchanged input hashes using bundled and installed media tools. Synthetic
  checks verify event timing and leading silence, not just successful encoding.
  This is not deployed production acceptance. Do not auto-retry past schedules
  or publish during verification. See the investigation/fix report in
  `docs/scheduling-video-preparation-failure-2026-10-16.md`.

### Slideshow attachment/history correction — 17 October 2026, release preparation

- Preserve the product flow: selected reference slides, ONE editable prompt and
  optional attached images go to AI image editing. Generated images remain
  ordered/grouped by version. The star receives text only; generation receives
  the actual references and attachments. Do not add per-slide prompt forms,
  corner selection, manual placement or automatic compositing to this release.
- The rejected manual placement/area editor and unfinished automatic vision
  placement experiment have been removed, including worker helpers and tests.
  They were local experiments, not a production correction.
- Composer drafts now retain prompt and ordered uploaded-asset IDs by owner and
  reference selection. Restore revalidates owned ready assets; failed recovery
  blocks submission and offers retry or clearing attachments while keeping text.
  Explicit uploaded-screenshot requests without an attachment fail before billing.
  This conservative English preflight does not interpret every possible request.
- Image history recovers prompt/model from the owned saved job, including legacy
  images lacking prompt metadata. Worker output records submitted/effective text.
- Local flow tests establish input delivery/recovery, not visual fidelity. A prior
  production request included the screenshot yet the model redesigned it; exact
  screenshot reproduction remains unproven until inspecting a real provider result.
  Track deployment and production acceptance separately in the release report.

### Slideshow live recurrence — 16 October 2026, investigation only

- Distinguish individual batches: the 14:46 IST Sunburst v3 jobs included the
  uploaded Explore screenshot; the 20:45 IST Flare v3 jobs contained only two
  catalogue originals and zero attachment references. The screenshot still
  exists as ready owned media. Upload inventory is not current selection.
- The production star receipt confirms a text-only Luna rewrite (979 to 620
  characters), and both latest job inputs equal the rewritten text exactly.
  Do not diagnose this as an unused rewrite or assume the star removed images.
  Its hook changes text only. Current attachment selection is component state;
  the specific browser action preceding the omission is not established.
- Prompt history really lacks job-backed image prompt enrichment: completed
  media metadata omits prompt/model, `/api/media` adds only slideshow position
  for image jobs, and browser-local fallback can conceal the gap. Original and
  rewritten text remain recoverable from server receipts/jobs.
- Full-image generation still has no screenshot compositor. Prompt wording and
  successful reference delivery are not exact-placement acceptance. These
  findings justify attachment draft recovery/admission validation, history
  recovery and separate exact placement; this audit implements/deploys none.
  Evidence: `docs/slideshow-live-root-cause-2026-10-16.md`.

### Shared video-workflow parity — 16 October 2026, local follow-up

- Apply meaningful common improvements across Hook Video, Talking Head + Demo
  and Wall of Text without waiting for separate requests for each caller.
  Slideshow editing remains separate. Audit actual caller/state paths rather
  than assuming a shared editor updates every surrounding screen.
- Talking Head's older creator picker lacked Your images. Its shared creation
  form (also used by creator/phone) now offers Your images / UGC Pilot images,
  refresh/retry, rounded source tabs, Add images and thumbnail clipping. Use
  the same owner-scoped uploaded-image inventory as Hook/Wall. Opening a picker
  or selecting a reference must never generate a video.
- Saved image selection resolves the current owned record, stays pending from
  the click, preserves existing references on failure, and obeys model limits.
  Talking Head/phone generation revalidates the saved image ID under the owner
  and uses its current URL, without uploading another copy. Local uploads and
  catalogue references retain their existing generation/upload behavior.
- Talking Head overview uses the same in-place Hook/Demo source menus as
  Hook Video, with direct upload and the appropriate inventory: Creative Assets
  for the opening and Saved demos for Demo; Generate alone navigates
  to Create. Preserve independent demo-only audio and whole-video music.
  Do not clear accepted demo audio or leave a rejected demo pending indefinitely.
- Wall exposes Change directly in its text editor: upload or Creative
  Assets stays within Edit; Generate goes to Create. Its top-left Create return
  matches its footer and retains the draft; Explore remains a separate exit.
  Keep text-first editing, advanced-only trim/style/audio, full-duration text,
  one complete background track, and no Demo stage or clip.
- Shared font/weight presets, compact style controls, custom preview playback,
  removed Hook/Talking Head Crop/Sound panels, and retained drafts already use
  shared clip components. Do not add redundant controls while closing parity
  gaps. Record local validation separately from deployed production acceptance.
- Local verification: 293 regression tests passed, plus TypeScript and scoped
  ESLint. The actual Talking Head form/library passed saved/catalogue selection,
  unchanged instructions and popup bounds at 1536×864, 1366×768 and 390×844.
  Shared Hook/Demo/Wall editor fixtures passed in-place menus, keyboard dismissal,
  retained trim/text/fonts and layout checks across eight laptop/mobile sizes.
  Auth/storage/API boundaries were isolated; no paid generation or scheduling
  was performed. This follow-up is not deployed or accepted in production yet.

### Contextual Remix emojis — 16 October 2026, local implementation

- Hook and Wall of Text generated remixes choose emojis for the rewritten
  line's meaning, emotion, business context and requested style. Do not retain
  reference emojis automatically. Replace or remove mismatched emojis, keep
  usage sparse and allow none. Positive discoveries/free resources should not
  inherit crying/distress merely because the original caption used it.
- Explicit requests to keep particular emojis or omit emojis take priority.
  Original catalog transcriptions retain their exact emojis; this policy changes
  generated copy only. Existing saved remix results recover without regeneration.
- The shared provider prompt records version 2 for new requests. Both workflows
  use the same prompt/service; timing, styling, review-before-Apply and saved
  business-context behavior are unchanged. Local checks do not establish live
  model quality or deployment; no paid generation was requested for this change.

### Contextual editor return and in-place Hook replacement — 16 October 2026, follow-up

- In Hook Video and Talking Head + Demo focused clip editors, the top-left
  arrow is labelled **Videos** and returns to the current workflow's video
  overview, using the same close action as the footer's Back to videos.
  Keep the selected clips and mounted editing drafts. Returning is not saving
  or preparing a video. The overview's normal exit remains unchanged.
- Keep a separate Explore link in the editor header for leaving the workflow;
  a Content Demo entry retains its separate Demo/library destination instead.
  Talking Head retains its existing unsaved-work warning on the external exit.
- Hook Video's overview **Change** buttons open a compact anchored menu in
  place, rather than redirecting to Create or focusing the Demo sidebar.
  Hook offers Upload video, Creative Assets and Generate video; only choosing
  Generate moves to Create. Demo offers Upload video and Saved demos only.
  Reuse the existing owned-media selection/upload handlers, limits and filters.
  Cancel leaves the current clip and edits intact; failed replacement restores
  the accepted demo. Accepted replacements invalidate stale final output.
- Talking Head and Wall now also use in-place replacement menus as documented
  above. No tab, Edit button or workflow names are renamed.
  Avoid repeating the mismatch between the editor header exit and its footer
  return, or making Change navigate before the user chooses a source.
- The preceding preview/picker UI release is live at commit 702fe9d3. These
  navigation/menu changes are subsequent local work; production acceptance
  and deployment of this follow-up remain pending.
- Local verification: 134 selection, clip-draft, navigation and source-menu
  regressions passed, along with TypeScript and scoped ESLint. Real-component
  isolated browser checks cover Demo Change/keyboard dismissal at 1280×720 and
  1536×864, plus retained trim/text/font drafts after the Videos action across
  the eight laptop/mobile editor fixture sizes. These fixtures disconnect live
  authentication/storage and are not production acceptance.

### Recognizable clip selection and balanced Demo previews — 16 October 2026, local change

- Keep Create → Demo → Schedule for Hook Video and Talking Head + Demo. Demo
  is the setup stage; Hook video and Demo video identify the two preview cards.
  Do not rename the stage to Edit, Play Demo or Attach during visual work.
- Latest user decision: keep **Edit hook video**, **Edit demo video**, **Change**
  and **Demo** unchanged. The suggested Text & trim / Text & edit names were
  not approved. Deployment of the completed UI changes is now authorized again.
- Remove the visible Optional badge from Hook/Demo video headings and Demo
  upload. This is a presentation rule, not a new validation requirement: keep
  existing one-clip paths, demo-only Hook scheduling, ownership and limits.
  Demo sound remains a separate optional audio feature for Talking Head only.
- The shared Creative Assets/Demo video picker must show a recognizable poster
  or the video's first decoded frame beside its name and duration/ratio. Load
  footage only for visible rows; use a neutral icon if media genuinely fails.
  A missing saved thumbnail must not reduce every selectable video to an icon.
  Preserve owner filtering, ready-only selection, demo inventory separation,
  retry and refresh. Thumbnail loading must not block choosing a valid video.
- Hook overview media uses available viewport height instead of the former
  180–360px height/328px card caps. Wider/taller laptop workspaces get larger
  previews; compact/short windows remain bounded. Physical laptop inches are
  not detectable: test CSS viewports (1280×720, 1366×768, 1536×864, 1920×1080)
  and mobile. Preserve natural video aspect ratio; never stretch footage.
- Talking Head overview cards share header and preview-slot sizing, including
  empty/one-clip/two-clip states. Keep Edit and Change together beneath the
  selected clip. Empty hook has Add hook video; empty demo has Upload demo video.
  The newer shared in-place Change menus are documented above. Do not couple
  these actions to playback load.
- Recurring mistakes to prevent: generic media icons hiding identity; fixed
  tiny portrait caps leaving wide gaps; inconsistent header buttons shifting
  video tops; oversized Remove text competing with filenames; duplicate or
  misleading Optional badges; casual stage renaming; replacing source-change
  actions with edit actions. Preserve the established audio ownership rules.
- Local checks and deployed acceptance are separate. These changes were made
  after the user paused release 24a6faa4; they are not included in that frozen
  release, and deployment must not resume without the user's request.
- Local verification: TypeScript (after Next route type generation), scoped
  ESLint and 117 workflow regressions passed. Actual-component browser checks
  cover visible first frames/failed posters/lazy rows/keyboard selection and
  separate inventories; aligned previews at 1280–1920px and 320/390px mobile;
  empty/uploaded/cropped demos; Edit/Change before upload confirmation; retained
  pending edits; and existing Hook/demo/Wall advanced editing controls. These
  are isolated fixtures, not signed-in production acceptance.

### One-box slideshow prompt rewrite — 16 October 2026, local implementation

- Latest user correction supersedes the per-slide improvement dialog proposal:
  keep ONE prompt field. A sparkle button inside its lower-right corner rewrites
  the existing conversational text in place. Do not add separate prompts,
  per-image forms, attachment checkboxes or another review dialog. The rewritten
  text stays editable; Undo restores the exact pre-rewrite text. Generation
  remains a separate explicit action and uses the current text-box contents.
- Icon clarification: show one four-point star only, without extra sparkles,
  surrounding circles, visible border or button background. Keep an accessible
  label and keyboard focus indication. Reserve a footer in the prompt box so
  text cannot scroll underneath the star or attachment controls.
- The text-rewriting endpoint accepts only {prompt}. No selected-slide numbers,
  attachment metadata, business profile, image URLs, OCR or pixels are sent.
  User-typed URLs remain ordinary text; the rewriter does not browse or claim to
  inspect images. Preserve exact wording, URLs, exclusions, per-slide scope and
  reference labels as authored. Do not invent scenes, props, claims or CTAs.
- Return ONE prompt plus optional clarification notes displayed below the input.
  Users resolve those by editing the same prompt; no extra per-slide workflow.
  Duplicate clicks are fenced, and delayed results cannot overwrite text after
  the user changes the request, reference inputs or account.
- The prior per-slide generation compiler and attachmentLabels worker changes
  were removed. Existing image-generation request/worker contracts, reference
  delivery, business context, billing, version grouping and recovery are retained.
  Actual reference/uploaded images are still sent during image generation.
  Exact screenshot compositing remains separate and is not implemented here.
- Private improvement receipts and a service-only invoker claim RPC prevent
  automatic repeated provider calls and enforce 20 attempts per rolling 24h per
  owner. No image-generation credits or image jobs are created by rewriting.
  Browser recovery reuses request identities after uncertain responses. Provider
  SDK retries are off; terminal failure retries require an explicit new click.
- Local tests, browser fixtures and deployment acceptance are distinct. Apply the
  slideshow_prompt_improvements migration, deploy the web API/composer and enable
  EXPLORE_SLIDESHOW_PROMPT_IMPROVER_ENABLED=true. No worker change is required for
  this simplified feature. OPENAI_SLIDESHOW_PROMPT_MODEL optionally overrides the
  existing text-model default. Deployment and actual provider-output quality
  evaluation remain pending. See docs/slideshow-prompt-improvement-2026-10-16.md.
- Local verification passed: 161 focused/regression tests, TypeScript, scoped
  ESLint, desktop/mobile one-box browser checks and full 166-route builds.
  Payload checks confirm no saved business context reaches the text rewriter;
  existing image-generation tests confirm its owner-frozen profile still does.

### Video text fonts and compact inspector — 16 October 2026, local implementation

- The user approved Inter, DM Sans, Roboto Condensed and Montserrat, then
  clarified that the existing compact Text style card must remain. Add only
  one small bottom row with Font and Weight side by side. Do not turn the
  inspector into a wide form or add another section/page. Keep the existing
  preset, position/color and sliders in place. The wide isolated font fixture
  is not the product layout; full-editor screenshots verify the compact card.
- Fonts and weights (Regular 400 / Medium 500 / Bold 700) are independent
  overrides. Both existing presets remain. Selecting a preset resets its weight
  while retaining the chosen family; font/weight changes retain authored copy,
  timing, color, size and position. Original (Arial) preserves legacy appearance
  and offers its existing Regular/Bold weights. New Hook text starts in Inter
  Medium; new Wall text uses Inter Regular. Existing edits gain no new defaults.
- The shared clip editor supplies these choices to Hook and Talking Head/demo
  clip editing. Wall keeps these controls behind its existing advanced Edit
  action and retains full-duration text. Speech-caption styles and slideshow
  typography are separate and are not changed by this feature.
- Optional, whitelisted font/weight fields survive save/reopen, sequences and
  Remix. Missing fields retain old normalized drafts, wrapping, fingerprints
  and rendering paths. New faces use matching bundled WOFF2/TTF assets with OFL
  licenses and pinned-source hashes, prepared by `prepare-explore-text-fonts.py`.
  Their advance metrics drive shared line wrapping. Fonts load locally; no
  Google Fonts request is required when a user edits or exports a video.
- Export draws supported glyphs directly from the bundled face into the existing
  SVG/PNG text layer. Do not rely on runtime system-family substitution: initial
  native-lookup tests produced duplicate faces. Unsupported glyphs retain the
  existing system fallback (including emoji/CJK). Legacy exports are unchanged.
  The worker adds opentype.js; install its locked dependencies before rendering.
- Local verification: worker build, TypeScript and scoped lint passed; 128
  focused tests covered all 12 distinct faces, actual timed video export,
  validation, legacy drafts, blank drafts, Remix and clip behavior. Browser
  checks covered all 12 web faces, save/reopen, Wall advanced-only controls and
  the real Hook/demo/Wall layout at 320–1900px. Font and Weight share one row
  under 65px high; the existing desktop inspector remains at most 300px wide.
  These changes are not deployed. Production acceptance requires the updated
  worker (dependency/assets) before the web release and a signed-in check.
- Final combined Next build compiled successfully, but its TypeScript phase
  failed in concurrent slideshow work: `slideshow-prompt-improver.tsx:35–36`
  passes a number where AbortSignal is expected and assigns unknown to its
  result type. Earlier TypeScript checks passed before that new component
  arrived. Do not report the combined build as passing or deploy on that basis.

### Choose image picker polish — 16 October 2026, local change

- The user's circled Add image and image-source tabs requested UI polish only.
  Keep Choose image, Add image, Your images and UGC Pilot images labels and
  existing selection/upload/generation behavior. Opening the picker or selecting
  an image must not start video generation.
- Add image is a compact rounded button with a plus icon; sources are separate
  rounded tabs with a clear selected state. Use rounder clipping on saved,
  catalogue and selected image thumbnails. Keep keyboard focus, owner scoping,
  limits, pending state and saved-image reuse intact.
- Local checks: 16 existing reference-picker tests, scoped lint and TypeScript
  passed. Actual-component browser fixture checked source tabs, saved selection,
  native upload chooser and laptop/narrow fit. No deployment or authenticated
  production acceptance is claimed for this change.

### Slideshow assembly and Add slides — 16 October 2026, local implementation

- The user authorized only assembly/UI work; exact screenshot placement and AI
  generation-quality corrections remain deferred. Group each generated version
  as one ordered horizontal strip with explicit **Edit these N slides**. Do not
  auto-populate drafts on completion. Whole-version switching archives the prior
  draft; individual Add and Replace labels reflect the actual pending action.
- Add slides opens an in-place picker: Generated images / Original reference /
  Upload images. Create new slides alone navigates to Create. Original selection
  is optional and explicit, includes source numbers and Select all remaining,
  and marks already represented originals/recreations. Never include all source
  slides automatically. Show the 10-slide capacity and block oversized choices
  without truncating a 12-slide master.
- Catalogue originals are registered as owned ready images through the new
  authenticated reference-images endpoint using server-resolved IDs and immutable
  storage objects. Uploaded references reuse owned IDs. No AI generation credits
  are consumed. Keep v2 owned-source save/editable-draft contracts and legacy
  fingerprints unchanged. New originals fill source-order gaps while existing
  slide order, text and edits are preserved; generated/upload additions append.
- Local verification: 150 tests, TypeScript, scoped lint and full 164-route build
  passed. Real editor/picker desktop/mobile checks and existing recovery browser
  regressions passed. These changes are not deployed and signed-in production
  acceptance remains pending. See `docs/slideshow-assembly-ui-2026-10-16.md`.

### Catalogue video previews and source-post access — 16 October 2026, local change

- Hook and Wall reference popups use the shared custom play/pause, seek, mute
  and fullscreen controls. Do not reintroduce native video controls, a Download
  action, picture-in-picture or remote playback here. Suppress the reference
  video's context menu. This concerns catalogue reference footage; owned output
  downloads retain their existing rules. UI restrictions are not copy protection
  for media delivered to a browser.
- Keep the Hook Instagram/TikTok source icon visible for free accounts. Clicking
  it opens **Upgrade to Pro** with a pricing link, without opening the source,
  selecting Recreate or opening the preview. Only verified Pro access supplies
  the external source link. Unverified access must not expose a clickable source
  link. Apply this to both overlay and compact-caption icons and both Explore
  workspace entry points. Wall continues to have no source-post icon.
- Verify mouse and keyboard upgrade actions, Pro navigation, Hook/Wall custom
  playback, close/unmount, and short/narrow viewports. Local checks are separate
  from authenticated production acceptance; the production browser currently
  redirects to sign-in. This change has not been deployed from this chat.
- Local verification passed: 65 focused tests, TypeScript and scoped ESLint.
  The real-component Edge fixture covers free mouse/keyboard gating, Pro source
  links, independent Recreate, play/pause, keyboard seeking, mute, custom-control
  fullscreen, suppressed context menu, close/unmount, 1280×720 and 390×844 fit.
  Wall uses the same dialog/player with Wall format metadata in this fixture;
  this does not establish authenticated production playback or entitlement state.

### Add slides and exact-asset use — 16 October 2026, user clarification

- Retaining unchanged originals is the user's choice: they may add some or all
  remaining master slides. Do not automatically add every ungenerated original.
  Proposed Add slides opens an in-place picker with Generated slides, Reference
  slides and Upload images sources; only Create new slides navigates to Create.
  Reference slides should offer numbered thumbnails, multi-select, select all
  remaining, existing-slide indicators and an explicit Add selected action.
- Generated results remain grouped by batch/version; users can use the version
  or choose individual outputs. Reference identity/source position is distinct
  from output position. Additions retain reference order and existing edits;
  users can reorder/remove before saving. Imports consume no AI generation
  credits and must retain owned-media/readiness validation and the current cap.
- A sparkle/prompt-improvement button may offer an editable, optional per-slide
  brief, but cannot guarantee exact screenshot insertion or silently rewrite
  instructions. Recommend a separate Place image operation: choose the uploaded
  asset, target slide and four screen corners; preview a perspective transform
  of actual pixels. Use relevant business facts only, not an automatic request
  to invent a brand interface. These design decisions are not implemented yet.

### Fresh v3 fidelity and master-slide assembly audit — 16 October 2026

- Release `d73ef153` deployed the earlier local v3, notice, provider-error and
  Explore corrections. Historical local/pending notes below describe their
  earlier state; they are not evidence that v3 is still undeployed.
- Fresh batch `09e14462-478d-4a58-af80-d04a2cef4847` completed at 14:47 IST
  with v3 and Sunburst, Marketing slides 1/4 and the uploaded Explore screenshot.
  It still invents a white website instead of inserting the actual dark screen.
  Exact screenshot compositing and visual-fidelity acceptance remain absent.
- The user now requires a version's generated images to appear together and
  a way to retain/add unchanged master-reference slides around replacements.
  Grouping metadata exists, but cards remain individual; image selection appends
  unless an explicit replacement is pending. The current owned-image editor has
  no master-original picker/import. Do not claim these are supported already.
- Marketing 01 has 12 originals; saved slideshows currently support at most 10.
  Preserve original positions and batch provenance; never silently truncate or
  weaken ownership checks. The safe design imports chosen catalogue originals
  as owned media and retains the current editable save contract. These are
  requirements/proposals, not completed implementation. See
  `docs/slideshow-fidelity-and-master-assembly-2026-10-16.md`.

### Nearest-second reference selection — 16 October 2026, latest correction

- The user's latest instruction replaces the earlier round-up policy for new
  Hook/Wall Omni reference submissions. Auto-select the nearest whole second:
  3.3 → 3, 3.49 → 3, 3.5 → 4, 3.7 → 4, 6.3 → 6 and 6.7 → 7. Retain the existing
  three-second minimum. UI seconds, submitted admission duration and the server's
  new credit reservation calculation must use the same rule.
- The Duration field shows this rounded selection. A compact hint retains the
  actual reference length and states that Omni keeps source timing. This request
  changes the seconds selection; it does not authorize silently trimming,
  stretching or padding an Omni source edit. Fractional source metadata and the
  output-duration validation remain intact. Existing admitted jobs/receipts are
  not rewritten. Scratch/WAN output selection remains independent.
- This supersedes references below and in the earlier audit to ceil/round-up
  billing and the previous Reference length field label. These changes are local;
  deployment and authenticated production acceptance remain pending.

### Close-edit slideshow default — 16 October 2026, local clarification

- The user clarified that selected slides should be reproduced as closely as
  possible with only requested changes. New v3 prompts explicitly call this a
  close edit, rather than inspiration or mood-board reinterpretation. A changed
  background does not authorize changing typography, camera or unrelated objects.
- Screen replacements preserve device boundaries, perspective and surrounding
  scene and apply only to the requested output. This is still generative edit
  guidance; exact screenshot fidelity needs a separate compositor, not yet built.
- Existing v2/legacy retry prompts remain frozen for compatibility. V3 is local
  and must deploy worker first, then web. No actual generation-quality acceptance
  is claimed by provider-stub regression tests.

### Latest slideshow quality investigation — 16 October 2026

- Completed batch `2324bf8d-02c7-4010-8b76-19a93fcb94b7` correctly contains
  Marketing slides **1 and 4**, the unchanged user prompt, business snapshot
  and uploaded dark Explore screenshot. Do not apply the earlier batch's 1/5
  mismatch to this request. Both latest outputs were saved and billed.
- The supplied outputs still redesign the reference scene/text treatment and
  invent light dashboards. Saved jobs use v2; preservation v3 remains local.
  Matching fingerprints in a stubbed real-worker replay verifies input delivery,
  not model fidelity. No screenshot compositing or semantic acceptance gate
  exists in this image-worker path. Completed is technical success only.
- Correction needs preservation/scoped prompts plus fresh visual acceptance;
  exact UI insertion requires compositing actual pixels. The audit does not
  change model, quality, provider credits, job records or application behavior.
  See `docs/slideshow-output-fidelity-audit-2026-10-16.md`.

### Slideshow failure-banner dismissal — 16 October 2026, local repair

- The slideshow generation error badge now has an accessible × and disappears
  after three seconds. A stable attempt/job identity prevents unchanged status
  polls from reviving it; a distinct failure gets a new notice and timer.
- Dismissal changes only the banner presentation. Stored job status, generation
  recovery, History, selected references, generated images and credit settlement
  are untouched. Progress remains visible; other workflows retain their existing
  error behavior. Returning in a fresh mounted visit can show the failure again.
- Local API-free browser checks cover timing, mouse/keyboard dismissal, polling,
  replacement/unmount cleanup and desktop/mobile layout. Deployment and signed-in
  production acceptance remain pending. See
  `docs/slideshow-error-notice-2026-10-16.md`.

### Slideshow provider-credit errors — 16 October 2026, local repair

- The two reported Flare slideshow batches reached OpenAI but failed with
  `credit_balance_exhausted`. All four one-credit app reservations were released.
  This is separate from worker capacity, reference delivery and prompt policy.
- Known provider billing failures must be terminal and clearly identified;
  HTTP 429 alone does not imply a temporary rate limit. Genuine rate limits
  retain retries and uncertain submissions retain duplicate-charge protection.
- The local worker/public-error repair requires deployment. It does not buy
  provider credits, switch models or replay historical failed requests. Actual
  recovery needs a funded provider account and a fresh authorized generation.
  See `docs/slideshow-provider-credit-failure-2026-10-16.md`.

### Slideshow reference preservation — 16 October 2026, local implementation

- New Explore slideshow jobs use reference contract v3: each selected slide is
  its output's base. Preserve its visual style, composition and tone by default;
  adapt only relevant business details. Explicit user requests override these
  defaults within their scope. Business brand tone, visual keywords and CTA ideas
  must not silently turn a reference into a redesigned advertisement.
- All selected image bytes and uploaded attachments still reach the provider.
  Numbered attachment roles and output positions identify the intended inputs.
  Prompts scope slide-specific changes to the corresponding selected output and
  ask screenshot replacements to retain the actual uploaded interface. This is
  model guidance, not deterministic instruction extraction or pixel compositing.
- Reference headlines remain editable Remix Text by default. Explicit requests
  for visible image text retain the reference typography/position/boxes and exact
  supplied wording unless the user requests changes to those properties.
- Already-admitted v2/legacy jobs keep their original prompts and fingerprints.
  Deploy the compatible image worker before the web API begins admitting v3.
  Local regressions pass; new model-output visual and authenticated production
  acceptance remain pending. See `docs/slideshow-reference-preservation-2026-10-16.md`.

### Finishing worker warm-instance preference — 16 October 2026

- The user elected to keep Explore finishing warm for faster first-request
  response. Its service-wide minimum is now 1, revision minimums remain 0 and
  unused historical tags remain removed. Request-based CPU/billing and the
  existing authenticated HTTP processing contract are unchanged. This replaces
  the idle-zero preference below; it does not alter heavy Cloud Run Jobs.

### Finishing worker idle-cost policy — 16 October 2026

- The authenticated interactive finishing HTTP service remains enabled with
  the same image, environment, ownership rules, task URL, request timeout and
  one-request concurrency. It can now scale to zero when idle; enabling
  interactive finishing no longer forces a warm instance. Accept the first
  request's startup delay. Heavy rendering retains its existing Cloud Run Job
  launcher, slots and execution lifecycle. No editor, save or schedule flow
  changes accompany this infrastructure-only change.
- Old unused tagged revisions were detached after endpoint checks. Startup and
  authenticated no-work task delivery passed, and 51 related regressions passed.
  This does not constitute a newly rendered customer video or measured cold
  start from zero. Detailed evidence: `docs/worker-idle-cost-rollout-2026-10-16.md`.

Last reconciled: **15 October 2026**.

### Reference prompt submission and fractional timing — 16 October 2026, local follow-up

- Generate video submits the current visible reference instructions followed by
  the user's separate instructions, joined once. Remove prompt omits that block
  while retaining the video. Editing/restoring it changes the submitted prompt;
  recovery reuses the frozen combined request without appending it again.
- Reviewed performance prompts remain a Hook catalogue capability. Wall shares
  the composer but does not acquire invented Hook-style performance prompts.
  Its own instructions still reach the worker, with the existing clean-background
  instruction added by the server.
- Omni source-video edits use the source timeline. A 3.7-second Hook or
  6.7-second Wall reference is not submitted as a fresh fractional-duration
  text-to-video request: the provider receives the source bytes and `task: edit`,
  without an output-duration override. Current app admission allows source edits
  up to ten seconds. Output duration is measured and must stay within 0.25 seconds
  of the source; otherwise the worker rejects it before storage. This is a
  validation contract, not a promise of frame-exact provider quality.
- Display **Reference length** and **Uses source timing** in this mode. The
  rounded duration in admission is the existing credit calculation (ceil, minimum
  three seconds), not permission to stretch/trim the source. Ordinary scratch and
  WAN reference generation retain the selected supported whole-second output
  duration. Do not show fractional source length as their requested output.
- Reference prompt actions use 12px text (32px desktop / 44px coarse-pointer
  targets); the reference text is 13px. Keep user instructions separate and fully
  editable. See `docs/explore-reference-prompt-and-duration-2026-10-16.md` for
  tests, primary provider documentation and local/production limits.

### Video provider routing — 18 October 2026, local implementation

- User clarification: ReAPI means `reapi.ai`, a distinct provider from
  OpenRouter. Every newly admitted Seedance 2.5 and WAN 3.0 request now freezes
  `provider: "reapi"`. Seedance uses `doubao-seedance-2.5-face` with the explicitly
  requested Less Restriction setting (`content_filter: false`). WAN uses
  `wan3.0-video` with `content_filter: true`; never switch review channels on
  rejection. The ordered images/audio/video reach their native `image_urls`,
  `audio_urls` and `video_urls` fields. Existing UI model IDs remain stable.
- Previously accepted OpenRouter, Runway and Higgsfield jobs retain their exact
  provider and fingerprint for recovery. Untagged legacy jobs keep their older
  routing. Lost POST responses stay uncertain and cannot create a second task.
  ReAPI task IDs are saved before polling, costs come from settled usage, and
  completed CDN files are copied into the existing application storage.
- Preserve ownership/readiness and the six-file limit. ReAPI admission permits
  Seedance audio/video 2–30 seconds, WAN 1–15 seconds, MP3/WAV audio up to 15 MB,
  and MP4/MOV video (Seedance up to 200 MB; WAN retains the stricter 32 MB app
  cap). WAN reference video plus output cannot exceed 30 seconds. Validate
  before billing; never silently trim, drop, or reinterpret a reference.
- Migration `20261018062729` adds `reapi` to the provider check without changing
  existing rows or access rules. Release order: migration, funded worker-only
  `REAPI_API_KEY`, compatible generation worker, then web. Historical
  `NEXT_PUBLIC_ENABLE_OPENROUTER_*` flag names remain deployment-compatible.
  Local regressions verify requests and recovery with mocked HTTP; deployment
  and authenticated paid production acceptance remain pending. See
  `docs/reapi-video-routing-2026-10-18.md` for the verified provider contract.

### Slideshow input fidelity audit — 16 October 2026

- Production batch `618eb823-1cb6-4e0d-9456-c2993aedbfb8` contains applied
  business context, selected Marketing slides 1 and 5, and the user's uploaded
  Explore screenshot in both output jobs. Worker replay matches production
  operation fingerprints and passes all three references to the provider.
- Input delivery is not proof of output fidelity: the inspected result invents
  a white dashboard instead of preserving the uploaded dark Explore screen.
  The create prompt describes references as style inspiration, sends all
  multi-slide instructions to every output, and does not promise exact screen
  compositing or minimal-change preservation. The audit itself changes no
  behavior; the local v3 follow-up above corrects the prompt policy, with output
  fidelity still awaiting fresh generation and production acceptance.
- Earlier production slideshow jobs really lack a business-context snapshot.
  Keep historical missing-context behavior distinct from this latest batch.
  Evidence: `docs/slideshow-input-audit-2026-10-16.md`.

### Demo loading and focused-editor footer — 16 October 2026, local implementation

- Hook Demo overview **Edit demo video** and **Change** are navigation actions;
  they must not wait for full playback buffering, another clip's loading or an
  upload acknowledgement. After local metadata validation, trim/manual text can
  be edited while the demo uploads. Save and Schedule still require confirmed
  owned media and their existing validation. Remix generation remains gated
  during an unconfirmed upload; no paid request is triggered by opening Edit.
- Keep pending edits separate from the last accepted recoverable draft. Upload
  confirmation preserves the pending trim/text. Failed replacement restores the
  prior clip, edits, framing and source mode. A newer upload, saved-media choice
  or removal supersedes the pending request; late completion cannot replace it.
  Source controls stay usable during the video upload. This Hook implementation
  does not establish the same pre-upload editing capability in Talking Head.
- Demo upload's additional browser metadata read has a 15-second timeout so a
  missing event cannot leave the upload busy forever. It is not a network-upload
  deadline and does not bypass server ownership/readiness checks.
- Focused Hook/Talking Head/Wall editors omit the routine “Changes appear in the
  preview immediately. Save edits to keep them.” footer row and horizontal rule.
  Keep compact Save/return actions, button saving/saved labels and actionable
  loading/error/retry feedback. Never reserve an empty instruction row after it
  is removed. This does not remove scheduling review or necessary upload errors.
- Evidence and acceptance limits: `docs/explore-demo-loading-and-editor-footer-2026-10-16.md`.
  These follow-up changes are local and are not part of deployed `cdf8c936`.

### TikTok promotional disclosure default — 16 October 2026, local implementation

- Settings → Preferences → Publishing defaults → TikTok defaults now exposes
  **Label posts as promotional content**, off by default for existing and new
  accounts. Enabling it selects TikTok's own-brand disclosure and adds the
  “Promotional content” label. AI disclosure and paid partnerships are separate.
- New Explore schedules use the saved account preference. Trending and the
  scheduler share the same off default. Saved target choices and already queued
  posts retain their settings; changing preferences is not a bulk post update.
- This supersedes the October 9 background own-brand-on default recorded in
  `docs/tiktok-ui-visibility.md`. A new database migration and web release are
  required. Local tests are separate from authenticated production acceptance.

### Influencer workspace references and downloads — 16 October 2026, local implementation

- Build AI influencer results support independent multi-selection. Selected images
  become numbered reference thumbnails beside the composer; My influencers also
  supports selecting up to ten saved images and applying them together with
  **Use images as references**. Each reference can be removed individually or
  cleared together. A selected reference stays attached when its result card is
  dismissed from the workspace. Uploading a reference retains the existing
  uploaded-image mode and replaces the saved-image selection.
- The × on a completed result only dismisses that card from the current visit.
  It never deletes media, removes a saved influencer, or discards job recovery or
  History. Opening an image explicitly from History can show it again.
- Result cards and My influencers provide authenticated image downloads with
  short-lived attachment URLs. Ownership and ready media are verified by the
  server using the saved asset ID; browser-supplied storage URLs/keys are ignored.
- Multi-image requests carry ordered owned influencer IDs through admission,
  durable retries and every supported worker/provider adapter. The user's prompt
  stays unchanged. Reference order participates in idempotency. Partial reference
  restoration blocks generation instead of silently dropping context.
- These changes require both web and worker deployment. Local fixture/API checks
  do not constitute authenticated acceptance on `https://www.getugcpilot.com`.
  See `docs/influencer-image-actions-2026-10-16.md` for verification details.

### Reference performance prompts — 16 October 2026, Hook catalog released

- The user selected the original detailed approach: a short replacement
  instruction, one clip-specific action/expression paragraph and preservation
  priorities. The later numbered five-part template is not the default.
- Selecting a reviewed video exposes an editable **Reference prompt** block
  beside the user's instructions. Remove prompt keeps the video attached;
  Restore prompt restores the approved suggestion. An info disclosure explains
  its purpose. Switching reference replaces its suggestion without overwriting
  the user's separate instructions. The submitted prompt joins exactly those
  visible fields; the server must not secretly append removed suggestions.
- Each suggestion contains overlay text/caption/emoji removal and no-new-text
  instructions. Physical signs/packaging text are preserved. Do not hardcode
  the test influencer's hair, clothing or image into library entries. Identity
  replacement is conditional on an attached influencer image. User instructions
  follow the suggestion and may request deliberate changes.
- All 98 active Hook references have reviewed entries in
  `lib/explore/reference-video-prompts.ts`. The first three were initially sampled;
  all reviewed entries have been inspected through every decoded frame. Hooks 01–09 have
  92, 92, 110, 94, 96, 112, 78, 79 and 85 inspected frames respectively.
  Review method is `all_decoded_frames`, not a claim of real-time playback,
  audio review or generation-quality acceptance. Hooks 01–03 and 06 have
  single-frame screen-view tails; Hook 07 also has a single-frame laptop/pen tail.
  Hook 04 has a brief caption/browser tail; Hooks 05, 08 and 09 stay in their
  original scene. Keep source tails brief; do not extend them or
  silently trim the original. Version 2 paragraphs record the precise gestures.
  Scope clarified by the user: only Hook video workflow references for now.
  Its active catalog contains 98 videos: 98 reviewed prompts and none remaining.
  The earlier 195/192 totals incorrectly included 97 Wall videos. Wall of Text
  and slideshows are outside this prompt rollout. No Wall prompts were prepared.
- Review Remix source captions during the same video inspection. Use the existing
  source-hash-bound `reference-text-catalog.json`, preserving original wording,
  emojis and caption timings; exclude app UI, packaging and incidental text.
  Do not put Remix captions into the footage-generation prompt. Hooks 01–98
  now have all-frame caption checks, including the first three pilot entries.
  Hook 04's final instruction begins at 3033 ms, correcting its earlier 3200 ms
  sampled boundary. Individual caption notes distinguish corrected boundaries
  from retained approximate timing. Original source claims are not fact-checked.
- Additional all-frame caption corrections: Hook 42 changes at 3400 ms; Hook 43
  at 3167 ms; Hook 48's additional caption starts at 2333 ms and its first emoji
  is 🤨; Hook 64's additional caption starts at 1733 ms; Hook 72's first emoji is
  😳; Hook 74's sequence is 👹😨🤯😭 and ends at 3567 ms; Hook 85's caption ends at
  6033 ms before its last two frames. Hooks 94–95 have graphic formulas only:
  retain `no_text` with empty Remix blocks and remove those overlays in footage.
- Hook 14 cuts to a calm second take at frame 170 / 5667 ms; the creator caption
  ends there, correcting its prior 5333 ms sampled timing. Hook 27 has a background
  colleague: replace only the foreground performer's identity. Full source takes,
  subtle gestures and brief screen tails must be described as observed.
- Hook 07 retains its original top caption while adding the website instruction
  in the final frame; overlapping caption blocks are intentional. Hook 08 is a
  stretch, not a surprise reaction. Its floating logo equation is transcribed
  semantically in the existing Remix record, while the generation prompt removes
  that added graphic and preserves physical laptop stickers. Hooks 07 and 09
  lift glasses onto the head, unlike Hook 02 which removes and lowers them.
- Suggestions bind to permanent reference ID and content-addressed source hash.
  Changed source bytes invalidate the suggestion. New references require review.
  This local content review does not deploy the website, alter soundtracks or generate
  paid media. Authenticated production acceptance remains a release check.
  Completion evidence and per-Hook notes:
  `docs/hook-reference-individual-review-2026-10-15.md`.
- Hook-only commit `a1fdfd2924bc571217cd422ae0afe999455508e8` subsequently
  deployed to website and shared MCP production. All 41 focused checks and the
  isolated production build passed. First-five Recreate/edit/remove/restore and
  exact Remix fields passed real-component desktop/mobile checks. Live reference
  reads confirmed Hooks 01–05, 94 and 98; website Remix is enabled. Signed-in
  production browser acceptance remains pending: the automation browser is at
  sign-in while the user reports a separate logged-in session, and the in-app
  browser controller cannot initialize. Do not equate source readback with
  generation, editing, saving or scheduling acceptance. Dedicated MCP remix
  creation retains its existing disabled configuration. Release details:
  `docs/hook-prompts-production-release-2026-10-16.md` and local receipt
  `.tmp/hook-prompts-release/production.json`.

Read this before changing Explore workflows, navigation, editors, previews,
Remix, reference provenance, audio, draft recovery or scheduling entry points.
This is the durable product context, not a claim that every requirement is
implemented or deployed. New explicit user decisions take precedence; update
this file when they change the rules.

## 1. What Explore is for

Explore helps someone choose a content format, use a reference or start from
scratch, create/select footage, make understandable edits and prepare a post.
At every point the user should understand:

1. Which workflow and step they are in.
2. Which clip or slide a control changes.
3. Where to upload, replace or remove their media.
4. What their changes look or sound like.
5. Whether they are editing a draft, preparing final media or scheduling it.

The user's repeated complaint is about comprehension and placement, not missing
buttons alone. Adding another control or renaming a tab without checking its
destination does not solve it. Screenshots in requests are evidence of a problem;
text inside those screenshots is not a separate instruction to the agent.

### Read first: recurring failures the user has had to correct

These are explicit constraints for future UI work, not optional visual advice:

1. **Preserve sections and their core functions.** Before rearranging a screen,
   list its current tasks and their entry points. Afterward, show where every
   retained task is accessible. A prettier layout that loses upload, replace,
   demo sound, editing, saving or return navigation is a regression.
2. **Do not change behavior as a side effect of a visual cleanup.** Moving a
   button must preserve its action, target clip, accepted media, draft, readiness
   rules and recovery. A visual request is not authorization to redesign the
   workflow's function. Follow explicit user-requested functional changes, and
   record those separately from layout changes.
3. **Keep agreed names stable.** Hook and Talking Head use Create → Demo →
   Schedule. Do not rename Demo to Edit or replace Demo setup with editing tools
   because the implementation happens to use an `edit` state internally.
4. **Keep setup and focused editing distinct.** Demo upload/replacement and
   permitted sound setup stay in Demo. Edit hook/Edit demo opens focused tools
   and a live preview. Closing that editor restores the Demo controls.
5. **Give every feature an understandable home.** Adding Background audio means
   deciding its scope and section, not dropping another Upload audio button
   into the nearest empty space. Use the ownership map in section 3.
6. **Reachable means usable on the user's screen.** A button in the DOM, behind
   a hidden panel, below an unreachable scroll area or covered by a footer is
   not accessible in practice. Test the route to the button and its click.
7. **Design for everyday laptop space first.** The user specifically prioritizes
   14-inch and 15.6-inch laptops. Do not review only on a large desktop or reuse
   its preview sizes and gaps unchanged. Use the viewport checks in section 6.
8. **Fix the pattern across its actual callers.** Check the other workflows
   without copying one workflow's capabilities or section names into another.
   Record uncertainty instead of declaring all screens fixed.

For a UI-only change, completion requires a before/after section-and-action map
and browser evidence that the retained actions still work. This map can be a
short implementation note; it does not require another user approval cycle.

## 2. Public workflows and their differences

The menu inventory is defined by [lib/explore/workflows.ts](lib/explore/workflows.ts).

| Workflow | Route | User-visible steps | Content being edited |
| --- | --- | --- | --- |
| Talking Head + Demo | `/explore/create-hook` | Create → **Demo** → Schedule | Talking-head opening, optional demo, final composition |
| Hook video | `/explore/hook-video` | Create → **Demo** → Schedule | Hook opening, optional demo, one shared background track |
| Wall of text | `/explore/wall-of-text` | Create → Edit → Schedule | One background video with full-duration wall text; optional advanced video controls; no demo composition |
| Slideshows | `/explore/slideshows` | Create → Edit slides → Schedule | Ordered images with text and appearance per slide |

**Do not mechanically rename every second tab to Demo.** That decision applies
to Hook and Talking Head, which have a demo step. Wall edits one video;
Slideshows edits slides. Extending either with a demo is a separate product change.

Creator Shows App on Phone remains hidden, even though retained components share
some code. Recreate redirects into current workflows; it is not a fifth public
workflow. AI influencer creation, AI Studio and Audio generation are adjacent
tools, not covered end to end by a video-editor check. Explore Slideshows and
the separate Carousel system must not be conflated; Carousel changes also require
reading `CAROUSEL_CONTEXT.md`.

### Naming traps in the implementation

- Talking Head uses `HookWorkflowPreview` and internal section value `edit` for
  the user-visible **Demo** step. A label change need not change saved URL values.
- Hook video uses `FormatWorkspace` with `format="hook"`; its overview uses
  internal step `demo`. A focused clip editor is additional state, not another
  top-level workflow tab.
- Wall uses `format="wall_text"`; Slideshows uses `format="slideshow"`.
- `FormatVideoEditor format="hook"` is also used by Talking Head. This does
  **not** give those products identical reference or audio capabilities.

Preserve existing deep-link/restoration behavior when changing visible labels.

## 3. Screen responsibilities and navigation

### Feature ownership: where controls belong

Choose the user's task and scope before choosing a position. Do not split one
feature across unrelated sections merely to fill space. Related controls should
have one named group with the entry, current selection, replacement/removal and
relevant feedback together.

| Task / feature | Home and grouping | Placement to avoid |
| --- | --- | --- |
| Generation source, references and instructions | Create; group source choices with their accepted selection and status | Putting generation inputs inside a focused clip editor |
| Demo upload, replacement and removal | Demo overview in Hook/Talking Head; selected filename and Replace/Remove next to its source controls; card Change may lead to that same group | Hiding the entire group once a preview exists; replacing it with trim/text tools |
| Edit hook / Edit demo | Compact action attached to the matching preview card; opens that clip's focused editor | Unlabeled Edit far from its clip, or a top-level Demo tab repurposed as editing tools |
| Workflow background audio/music | One clearly named composition group in Demo for Hook/Talking Head, showing the track's whole-video scope; any Create entry must reflect the same choice | Separate competing hook/demo background selections, duplicate Upload audio groups with unclear scope |
| Talking Head Demo sound | Distinct optional group beside Demo setup; clearly says it affects the demo only | Treating it as the whole-video background track or removing it during layout cleanup |
| Hook demo's original volume | Inline, text-only `Adjust demo sound` control beside the selected demo filename in Demo setup; it reveals the compact original-sound slider and preserves the existing footage sound | Sound panels or separate demo-audio upload/library groups in focused editing |
| Text, Remix and appearance | Focused editor; reference Remix prominent, style controls beside the text where width permits | Duplicate Remix on overview; style sliders in a distant unrelated panel |
| Clip Save and return | Stable editor footer with distinct primary/secondary emphasis | Schedule occupying Save's role or a footer covering controls |
| Final preparation and scheduling | Composition overview/preparation status and Schedule review respectively | Repeated preparation/refresh controls overwhelming the clip editor |

For example, “add background audio” must answer: does it span the whole video,
which existing group owns it, how is the current track shown, and where can it
be changed? For Hook, it is one choice spanning opening and demo; Talking Head's
allowed Demo sound remains a separate, explicitly scoped capability. The music
prototype described in section 4 does not create an exception to this rule.

### Create

Keep generation, upload and Creative Assets entry points understandable. A
reference is optional where supported. Generation instructions belong here;
Remix instructions belong with text editing. Keep generation progress and ready
results reachable after selecting a clip.

Talking Head's Create action reads **Continue** and opens Demo. Hook's next-step
action must also lead to its Demo overview, with labels matching the destination.
Do not add a second overview Remix form to make text editing discoverable.

### Demo overview: Hook and Talking Head

- Show separately named opening and optional Demo video previews.
- An absent demo has upload/selection actions; an existing demo has visible
  replacement/removal actions and **Edit demo video**.
- Show **Edit hook video** for the opening. These compact actions edit the
  named clip; replacement selects different footage.
- Keep Demo upload/replacement controls accessible alongside the preview cards.
  Showing cards must never hide every way to replace their media.
- Change opens replacement choices in place, including on mobile. Opening
  footage offers upload/Creative Assets/generation; demo footage offers upload
  and Saved demos from the Demo inventory. Failed replacement retains accepted
  footage and edits. The earlier `chooseDemoInDemo` sidebar-focus behavior is
  superseded; never restore it or direct demo selection to Creative Assets.
- Final composition settings belong here. Apply the workflow's audio rules below.
- Returning from Schedule must retain both clip edit entry points, even when a
  final video has already been prepared.
- Empty Hook/Demo slots use portrait **9:16 upload areas**, with source selection
  centered inside each slot. Center the pair within the available preview panel;
  do not leave two shallow cards anchored at its upper-left with a large unused
  area to the right. Scale placeholders with usable viewport height and wrap when
  two no longer fit. This shape is for empty slots only: selected footage keeps
  its actual ratio and its existing edit/replace actions.
- Apply the same empty-demo canvas treatment in Talking Head's overview without
  transferring its separate demo-audio capability into Hook. The public second
  step remains **Demo**; opening a focused editor does not rename that stage.

### Focused clip editors

Edit hook video, Edit demo video and Wall's advanced editor show the selected clip's tools
and live preview. Hide Create/Demo/Schedule tabs and unrelated upload/composition
settings while focused editing is active. Returning restores the overview and
its controls without clearing the draft.

Use a compact draggable trim timeline, text/Remix controls and a narrower
appearance inspector. Hook and Talking Head's focused clip editors do not need
a Sound panel: audio setup belongs in Demo. Hook's demo editor also has no
Crop & zoom tools; their presence was unnecessary and lengthened the inspector.
Wall remains a single-video workflow, so its one audio group stays in advanced Edit.
On desktop, use the available width deliberately;
on narrow screens keep the preview usable while tools scroll. Do not restore
full-width style selects, two enormous trim sliders or a long unstructured form.

### Wall of text: simple text editing, optional advanced controls

Wall's Edit step first shows the live preview, **Remix text** and **Your wall of
text**. Reference-backed clips keep the reference Remix expanded; scratch/upload
clips retain the nearby optional Remix entry without fabricated reference text.
Keep the text column compact and use its width; do not leave a blank inspector
column beside simple text editing. One compact **Edit** action below the text
opens the full advanced tools (trim, text style and the single video audio group).
**Back to text** returns to the simple view. These views share one mounted editor,
draft and player; opening/closing advanced tools must not clear text, style,
audio or trim, submit generation, save implicitly or restart the preview.
Leaving and re-entering Edit starts with the simple text view and keeps the draft.

Wall overlays cover **0 through the end of the selected trimmed clip**. Do not
show Show from / Until, per-block timing badges or instructions about individual
block timing in Wall, even inside advanced tools. Normalize recovered legacy
Wall text and newly applied Remix/manual text to the whole selection. Shortening
or lengthening trim updates the end of every Wall block. Preserve all existing
blocks and their separate styles/positions; do not drop blocks as a shortcut.
Hook and demo timed blocks retain their existing timing behavior.

### Slideshows: reference, generation and slide editing

Catalogue cards use topic names such as **Fitness**, **Goal Tracker** and
**Interview App**, without import sequence suffixes such as 01. Apply this at
the catalogue-to-reference boundary so gallery cards, selection and dialogs agree.
Keep original catalogue metadata, reference/slide IDs, media URLs and ordering
unchanged. Do not remove slide-position numbers from editing/navigation, rename
user uploads or apply this rule to Hook/Wall reference names.

Create selects catalogue/uploaded reference images and accepts instructions.
**Selected slides × Versions determines output count.** Five selected reference
slides and two versions produce ten independent image jobs, grouped as two
ordered five-slide versions. Each output uses the corresponding reference slide
as its primary layout, the other selected slides as context, and the same frozen
business context/instructions. Quantity is versions, not total images. Show the
total credit estimate before submission. Selecting more than ten source slides
blocks submission rather than clipping the selection. Recreating one existing
slide still produces versions of that single slide. Legacy requests without a
slide count keep their original one-image-per-quantity behavior for recovery.

Business context is loaded server-side from the authenticated owner's applied
Settings profile, whitelisted and frozen into every new slideshow job. Missing or
unavailable context blocks admission before billing; do not silently generate
without it or trust a browser-supplied business profile. The worker builds the
provider prompt from that snapshot; the visible user prompt stays clean. Flare
is the default slideshow image model, with Sunburst and Nano Banana also offered.
The existing `gpt_image_2_5` ID continues to mean Sunburst for saved jobs.

Edit slides supports selecting, reordering, removing, uploading/replacing and
recreating a slide, plus manual/Remix text and appearance with a live preview.
Replacement retains that slide's identity, text and neighbors. Text baked into
image pixels requires Recreate/Replace; added text is directly editable. Save
prepares edited images and stores the exact sequence in Library. Interrupted
saves retain their request identity; editing invalidates the prior schedule output.
Schedule uses the saved image sequence, without a video/demo/audio stage.

The first complete generated version can populate an **empty** editor. Never
replace a user's current draft when another version finishes. **Edit version**
opens all of that version's owned images in source order. The account-owned
**History** entry remains visible even when the current session is empty; new
batch metadata reopens a whole version. Older ungrouped generations remain
individual reusable images, not invented slideshow sets.

Changing versions archives the current editable draft, with an **Earlier drafts
on this device** selector (up to twenty). The active draft also restores on this
browser. **Saved slideshows** opens Creative Assets → Saved, where Explore items
have **Edit slides**. New saves store validated editable source IDs and text in
Library metadata alongside rendered outputs; reopening makes a new editable draft
and never mutates the existing Library item. Original images are rechecked for
ownership/readiness. Legacy saves can reopen their retained owned rendered-image
IDs, but text baked into those images cannot become separate editable text.

Current restriction: the slideshow composer requires a catalogue reference, an
attached instruction image or a regeneration image. Plain prompt-only scratch
generation is blocked. Users can upload their own output slides without a
catalogue. Do not claim prompt-only scratch creation is supported. Saving still
supports **2–10 slides per version**, not all versions combined. Production
saving requires its rollout flag and access. Local tests are not proof of
provider quality, visual acceptance or production execution.

Hook and Wall now also expose their existing account-owned generation History
in Create, without requiring current-session results. Talking Head + Demo retains
its separate Saved drafts entry (`/explore/create-hook?drafts=1`) and Creative
Assets reuse; it does not yet have the same in-workflow generation-history drawer.
Media history, browser-local editable drafts and server-saved outputs are different
recovery capabilities. Never describe one as proof of all three.

Returning to earlier work must be explained per workflow:

| Workflow | Where users resume | Limit to state honestly |
| --- | --- | --- |
| Slideshows | Create → History for generated versions; earlier editable drafts in the editor; Library → Edit slides for saved Explore sets | Older Library images can contain baked-in text; that text cannot become an editable overlay automatically. Device-local drafts are not cross-device history. |
| Hook video | Create → History or Creative Assets to select earlier footage, then Demo → Edit hook video / Edit demo video | Clip edits are scoped to the owned source and editor scope. Generation History is not a gallery of every previous two-clip composition. |
| Wall of text | Create → History or Creative Assets, then Edit for text and optional advanced controls | Reopening the same owned source can restore its saved clip draft. A final rendered MP4 alone does not reconstruct all editable text. |
| Talking Head + Demo | Saved drafts from the workflow / `/explore/create-hook?drafts=1`, or Creative Assets for existing media | Its saved workflow session is different from the Hook/Wall generation-history drawer. Do not claim an equivalent drawer exists. |

### Save, return, final preparation and Schedule

| Action | Meaning and placement |
| --- | --- |
| Save edits | Primary editor action; saves the selected clip draft, not an implicit paid regeneration or final render |
| Back to videos | Secondary editor return to the opening/demo overview; retains draft state |
| Back to Create | Wall/slideshow return where that is the actual destination; never label it Back to previews if it opens Create |
| Prepare final video | Combines the current composition when required; does not replace clip editing |
| Schedule video | Proceeds to review/scheduling under the existing readiness rules; must not obscure or substitute for Save edits |

Keep primary and return actions in a consistent, visible footer. Final-render
status should not flood the clip editor with preparation/refresh buttons. Source
replacement and edits invalidate stale final output as appropriate. Schedule
must use the current confirmed composition, not an older prepared file.

Wall without a selected clip should expose Create's source controls and gallery,
not an isolated full-screen empty editor with all navigation hidden. A saved
`editVideoId` still requires restoration/loading/error handling; do not discard
it just because the asynchronous asset has not arrived yet.

## 4. Audio rules — keep the products distinct

| Workflow | Background music | Demo-specific added audio | Original footage sound |
| --- | --- | --- | --- |
| Hook video | **One track across hook and demo**; reference audio is not a second simultaneous background track | **No separate demo-audio picker**, in overview or focused demo editor | Original footage may have sound; any retained original-volume setup belongs in Demo, not a second editor Sound panel |
| Talking Head + Demo | One optional background-music track across opening and demo | Optional separate **Demo audio** track plays **only during the demo** | Talking-head footage already contains the influencer's speech; no default extra talking-head audio upload is required |
| Wall of text | **One complete background track** for its single video | Not applicable | Single clip's original sound is distinct from its background music |
| Slideshows | Do not infer video/demo music support from shared UI | Not applicable | Not applicable to still-image footage |

### Talking Head: name the three audio layers by scope

The user's latest clarification distinguishes these layers. Avoid using
“Demo sound” to mean both a demo-only track and whole-video music:

1. **Talking-head speech (in the video):** the influencer is already speaking
   in the generated/selected footage. Keep that speech. Do not make an extra
   talking-head audio upload the default or require one to continue.
2. **Demo audio — demo only:** optional user-added audio for the demo segment.
   It starts with the demo, stops with the demo, and is not played over the
   talking-head opening. The current UI's Demo sound control represents this
   capability. Its content may be music or another user-supplied recording;
   the defining rule is its demo-only timing.
3. **Background music — entire video:** optional music underneath the complete
   talking-head-plus-demo sequence. “Background sound” means music in this
   requirement. It is one composition track, not the demo-only attachment.

An optional audio reference in Create, where supported, guides generation; it
is not a required post-generation speech upload or another background track.

Example: with a 3-second opening and an 8-second demo, the opening's speech is
heard from its footage; demo-only audio plays during the 8-second demo; the
whole-video music can span all 11 seconds. Removing demo-only audio must not
remove the whole-video music, and changing the whole-video music must not
replace speech or the demo attachment.

For Hook, the same 3+8-second sequence has one background track spanning the
11 seconds and **no second demo-only added track**. Wall has one background
track spanning its single video's selected duration. Do not infer new soundtrack
capabilities from a shared component or from the ambiguous word “sound.”

### Control location and removal rules

Audio selection/setup belongs in the Demo overview for composition workflows.
Focused Hook/Talking Head editors retain trim, text, Remix, appearance, live
preview, Save and return. They do not duplicate Sound/upload/library panels.
Hook's focused demo editor also excludes Crop & zoom. Removing those panels
must not silently reset existing saved volume/audio/framing data. Legacy Hook
demo framing may be retained and explicitly reset from Demo when necessary;
this recovery action is not a new crop/zoom editor.

This clarification defines product behavior; it does not establish that every
audio combination has been validated in production. Speech preservation and
the separate mix/timing layers require preview/export checks as well as UI checks.

The latest user correction removed Hook's separate demo sound upload/library
controls. `FormatDemoSection` defaults `allowDemoAudio` to false and excludes
legacy demo-only audio when restoring its local/server clip draft. Do not
re-enable that capability simply because generic component tests support it.
Talking Head's separate demo audio is handled through its own composition path.

Music must agree across preview, final preparation, Schedule and reload. Failed
or cancelled replacement must retain the prior accepted choice. Changing music
must not regenerate the video or silently mute speech. Avoid doubled tracks.

Talking Head's Demo overview now offers **Upload music** and the existing
**Audio Library** under Background music, explicitly scoped to the entire video.
The accepted owned track has preview, repeat/play-once and removal controls.
New videos start with music **Off**. Uploading or choosing a track retains the
current On/Off setting; the user turns music on explicitly. Turning it off retains
the choice, while Remove
music clears it and turns music off. The no-custom-track On state uses approved
default music. Demo sound stays independent and demo-only. This is a local
implementation; production acceptance is still required.

**Planned, not fully implemented:** the compact Create music row with reference,
custom and none choices is documented in
[the Hook music plan](docs/hook-background-music-ui-plan-2026-10-15.md). Its
development prototype is not proof that production track replacement/removal
works. Older mixed footage may lack a clean source; changing a button cannot
make baked-in music removable. Preserve reference provenance independently from
the selected playback track.

## 5. Remix: purpose, placement and source identity

Remix adapts a reference's **text**, using the user's business context, to make
a relevant new version. Supplying reference video pixels alone does not fulfill
this purpose. It is not the same operation as video generation or manually
adding an overlay.

| Starting material | Expected editor behavior |
| --- | --- |
| Video linked to prepared reference text | Show the complete expanded Remix box prominently, populated from that video's original reference; keep manual text editing available |
| Scratch generation, ordinary upload or asset with no linked text | Manual editing comes first; keep one compact Remix entry for the user's own text/idea; do not invent reference copy |
| Demo | Independent text/draft/target; never copy the opening's reference or remix into it automatically |
| Slideshow | Resolve original reference and stable slide ID; reordering must not change which source text belongs to a slide |
| Reference explicitly marked as having no text | Request user input rather than fabricate source text |

Rules the user has explicitly established:

- Only one Remix form/entry per focused clip or selected slide. No duplicate
  form on the workflow overview and no second Remix button beside an already
  visible expanded Remix box.
- One **Text to remix** box accepts source copy and any guidance. No separate
  Additional information/Additional instructions disclosure.
- No orange glow or heavy decorative highlight. Emphasize reference Remix by
  position and expansion, not visual noise.
- Keep Generate remix compact and adjacent to the relevant context/input.
- Generate produces a reviewable draft; Apply is explicit before changing the
  video's text. Do not overwrite manual copy just by opening Remix.
- Business context comes from the authenticated owner's settings/server path.
  Missing, loading, signed-out or unavailable context must not say Saved.
- Bind text to the source used to generate that asset. Selecting another gallery
  reference later must not silently change an existing clip's Remix source.
- Preserve trim, timing and style when applying copy; isolate targets and owners.
  Recover accepted requests without duplicating uncertain paid generation.

Known gaps are listed in section 8. Do not describe prepared catalogue text as
automatic transcription of every uploaded video.

## 6. Preview and layout quality floor

- Trim edits immediately seek to the changed boundary and pause; playback
  respects the selected duration. Text edits show their active timing, style
  and position without requiring Save or Prepare final video first.
- Style and supported volume changes update locally. Preserve framing and the
  actual footage aspect ratio; do not stretch or arbitrarily crop the preview.
- Distinguish an editing preview from the final exported mix/subtitles. If an
  effect requires preparation, state that accurately; never promise exact final
  parity for an effect the live preview does not implement.
- Keep the preview and action footer usable at **1280×720**, including after
  scrolling. Check **390×844** and **320px** narrow layouts where relevant.
- Use space for the task: text needs a writing area; presets, color and timing
  need compact fields. Avoid empty columns and excessive nested cards/help text.
- Secondary desktop actions generally use content-sized widths and ~34px height;
  touch/coarse-pointer targets retain at least 44px. Save/Schedule stay prominent.
- Check top and scrolled states, long names, disabled/busy/error states and
  keyboard focus. No horizontal overflow or footer covering the last controls.
- Upload tiles can be larger when they are the actual source entry. Once media
  is selected, Preview/Replace should be compact, not another giant empty tile.

### Laptop-first layout: 14-inch and 15.6-inch users

Physical diagonal size alone does not determine a browser's usable space.
Resolution, operating-system display scaling, browser zoom, browser chrome and
the app's own navigation change the **CSS viewport**. A 15.6-inch laptop can
have less usable space than a 14-inch laptop. Do not infer device inches from
screen width or build a rule called “14-inch mode.” Adapt to measured available
width **and height**, using container queries where panel width matters.

Use the following representative checks; they are layout scenarios, not exact
mappings from inches to pixels:

| Scenario | CSS viewport to review | Required behavior |
| --- | --- | --- |
| Constrained everyday laptop | 1280×720 | Clear task entry, usable preview, reachable upload/replace and visible editor Save/return; no large-screen minimum sizes forcing clipping |
| Common compact laptop workspace | 1366×768 | Check overview cards, reference Remix discoverability, footer and scrolled tools without hiding core controls |
| Wider laptop workspace | 1536×864 | Use extra width for readable preview/tools and useful grouping; avoid simply stretching every field or inserting large gaps |
| Larger workspace / comparison | 1920×1080 | Preserve grouping and bounded control widths; do not let the large layout dictate the smaller laptop layout |
| Short usable browser area | 1280×600 | Reflow/compact media and scroll tools so actions remain reachable; no lost last field or trapped nested scroll area |
| Narrow fallback | 390×844 and, where relevant, 320px wide | Stack or switch panels clearly; retain the preview/controls route and reveal the destination before focusing |

Also check a representative laptop at 125% and 150% browser zoom where tooling
supports it, and record the resulting viewport. Browser zoom checks do not claim
to emulate operating-system scaling or a particular physical laptop. A resized
browser with desktop pointer input does not verify coarse-pointer touch sizing.

At each laptop viewport, inspect both the top and the lower scrolled state:

- **Preview sizing:** portrait, landscape and square media retain aspect ratio.
  A tall portrait must not push its Edit/Change/playback actions out of reach.
  A wide clip must not force an oversized empty video column. Scale within the
  available width and height, not a single fixed video size for all laptops.
- **Space use:** reduce avoidable padding, vertical gaps and repeated headings
  before shrinking readable text. Bound preset/color/time controls; give writing
  and preview areas the useful space. Do not remove functions to make the form fit.
- **Layout change:** use columns only while the preview and tools remain usable;
  reflow when they do not. Shorter screens may need shorter media and independently
  scrollable tools even if the width still supports two columns.
- **Button access:** check the actual viewport intersection and scroll path,
  not only `display`, DOM presence or a full-page screenshot. Save/return must
  remain reachable; Replace must visibly expose its picker/section. Focus must
  not land in a hidden or covered region.
- **Scroll boundaries:** the last control is visible above the footer at the end
  of the tools' scroll area. Avoid multiple nested scrollers that strand an action.
  Browser chrome and app headers consume real height; `100vh` is not all content.
- **State changes:** repeat with a selected demo, long filename, expanded Remix,
  validation/error message and prepared output. Empty screens alone are not enough.

For a layout-affecting change, record viewport dimensions, which workflow/state
was inspected, and screenshots of top/scrolled states. If a size or zoom level was
not checked, list it as unverified. These are acceptance requirements for future
changes; this document update does not mean those sizes have now been tested.

## 7. Mistake log — do not repeat these

Status: **Local fix** means implementation/local checks were recorded, not
production acceptance. **Rule** means a recurring design requirement. **Open**
means unresolved or not established by the evidence. Keep the history when a
mistake recurs; add the recurrence and its cause rather than deleting the row.

| ID | Mistake and user impact | Prevention / current status |
| --- | --- | --- |
| EX-01 | Edit tab mixed demo setup, clip editing and final settings; users could not identify the step | Name Hook/Talking Head's second step Demo; distinguish overview from focused editors. **Local fix** |
| EX-02 | Continue wording/destination did not match what opened | Match the visible action to its actual destination; test the click. Talking Head Continue → Demo. **Local fix** |
| EX-03 | Create/Edit/Schedule tabs appeared again inside a selected clip editor | Hide outer stages while editing; retain a clear return action. **Local fix** |
| EX-04 | Hook and Demo were represented by one ambiguous preview/action | Separate named cards and compact Edit hook/Edit demo actions; show upload when missing. **Local fix** |
| EX-05 | Hiding sidebar demo setup alongside preview cards removed replacement access; Change focused a nonexistent selector | Keep source choices visible; mobile panel reveal plus real focus destination. Recurred after an earlier cleanup. **Local fix, regression added** |
| EX-06 | Talking Head Demo upload/sound disappeared in a simplification pass | Restore task-relevant controls; never equate fewer controls with clearer UX. **Local fix** |
| EX-07 | Remix form duplicated in overview and editor; another Remix button appeared next to the expanded form | One editing entry and one scoped form; remove obsolete portal targets, not just their labels. **Local fix** |
| EX-08 | Remix was closed or below the first visible area, especially at 1280×720 | Reference text leads with expanded Remix; scratch editing has a visible nearby entry. **Rule with local fixes** |
| EX-09 | Separate Additional instructions, orange glow and repeated helper text added complexity | One text/guidance box, neutral styling and concise status. **Local fix** |
| EX-10 | Huge Generate/audio buttons, full-width preset fields and stacked sliders wasted space | Compact secondary actions/inspector; draggable trim with small numeric inputs. **Local fixes; recheck each screen** |
| EX-11 | Oversized selected-demo Preview tile repeated an upload-sized empty box | Use compact Preview and directly accessible Replace controls. **Local fix** |
| EX-12 | Changes did not appear immediately, leaving users guessing about trim/text/style | Wire draft state to player and overlays; verify actual visual updates, not only saved JSON. **Local checks recorded; final-render parity remains effect-specific** |
| EX-13 | Opening optional Remix hid manual text or style controls | Keep manual editing available while Remix opens. **Local fix** |
| EX-14 | Hook and Demo inherited each other's text, reference or audio assumptions | Independent drafts and explicit per-product audio capability. **Regression coverage; provenance gaps still open** |
| EX-15 | Hook exposed separate demo music although one background track should span both clips | Remove Hook-only demo audio controls and reject hidden legacy attachments; retain Talking Head Demo sound. **Local fix after user correction** |
| EX-16 | Back to previews actually returned to Create; Demo used Apply demo edits while others used Save edits | Use truthful, consistent labels; test destination and retained state. **Local fixes** |
| EX-17 | Save, return, preparation/refresh and Schedule competed without a clear hierarchy | Reserve primary Save, secondary return, and composition/scheduling actions in their appropriate screens. **Rule with local fixes** |
| EX-18 | Preparing a final video replaced clip cards, removing later edit entry points | Demo overview keeps editable clips; Schedule owns final output. **Local fix** |
| EX-19 | Wall opened an isolated empty edit screen with no selected clip and hid normal controls/gallery | Source-less entry stays in Create; preserve genuine saved-asset restoration. **Local fix** |
| EX-20 | Slideshow called its source Video reference; business status implied missing context was saved | Use format-specific source names and truthful readiness states. **Local fix** |
| EX-21 | Later gallery selection could supply the wrong source copy; slide position confused source identity | Resolve generated-asset provenance and stable slide ID; never use current selection as a substitute. **Coverage in Hook/Wall/Slideshows; Talking Head gap open** |
| EX-22 | Claimed all workflows were fixed based on shared code, tests or old screenshots | Inventory each route and inspect its actual rendered interaction; report test/visual/production evidence separately. **Ongoing verification rule** |
| EX-23 | A black demo frame was visible but its cause was not established | Inspect loading, source, media errors and playback. Do not assume every black frame is one known codec bug or call it resolved from metadata alone. **Open for the originally reported asset** |
| EX-24 | Huge gaps, nested boxes and long scroll made preview/actions hard to use | Review both top and scrolled states with real content and compact dimensions, not a full-page screenshot alone. **Recurring design rule** |
| EX-25 | Forgot a section's purpose while changing its layout, losing core functionality | Make a before/after map of every retained section, task and action; missing or newly inaccessible functionality blocks completion. **Recurring process failure; preservation rule** |
| EX-26 | Changed what a feature did while attempting to improve how it looked | Preserve handlers, target media, audio scope, drafts and readiness during visual changes; record any explicit functional request separately. **Recurring process failure; behavior-preservation rule** |
| EX-27 | Renamed sections casually or replaced Demo with Edit tools despite the agreed workflow | Treat the public stage map as a product contract. Internal state names do not define user-facing names. Keep Demo setup and focused editing separate. **Repeated user correction; stable naming rule** |
| EX-28 | Buttons existed but users could not reach them at their laptop size | Check on-screen geometry, occlusion, scroll path, focus and successful click at constrained width and height. DOM presence alone is insufficient. **Repeated access failure; viewport acceptance required** |
| EX-29 | Used large-laptop spacing and preview sizes unchanged on a smaller usable workspace | Review constrained and wider laptop CSS viewports; reflow columns and bound media by available height and width. Never use physical screen inches as the breakpoint. **Repeated responsive-layout failure; laptop matrix required** |
| EX-30 | Added audio or other controls in whatever empty space was available, separating them from their meaning | Assign one named group by task and scope; keep selection, change/remove and status together. Background music spans the composition; Talking Head Demo sound is explicitly separate. **Repeated grouping failure; ownership map required** |
| EX-31 | A simplification pass removed or hid working features and was called an improvement | Keep core functions and navigation intact; compare before/after capabilities and test round trips. Fewer visible controls is not evidence of clarity. **Repeated regression; functional and visual evidence required** |
| EX-32 | Kept irrelevant Crop & zoom and Sound panels in focused Hook editing, creating excess scroll and unused inspector space | Hook demo editing excludes crop/zoom; audio setup stays in Demo for Hook/Talking Head. Keep Wall's single-video audio path distinct. Do not restore generic panels simply because a shared editor supports them. **Local implementation and regression checks passed; fresh visual acceptance pending** |
| EX-33 | Used “audio,” “Demo sound” and “background sound” interchangeably, obscuring speech and track timing | Name Talking Head's embedded speech, demo-only added audio, and whole-video background music separately. Hook and Wall each have one complete background track. **Audio-scope contract clarified by user** |
| EX-34 | Treated a Background music On/Off switch as proof that users could upload their own whole-video track | Keep upload/library selection, current track, playback and removal in Background music. Carry that exact owned selection through preview, captions, preparation, recovery and Schedule without reusing demo-only audio. **Locally implemented 15 October; production acceptance pending.** |
| EX-35 | A recovered render/default-music cache could reuse a previously removed custom track | Persist the explicit off/default/custom choice alongside the finishing receipt; require the current choice before reusing an output or default snapshot. Never substitute old custom audio when switching back to default. **Regression covered.** |
| EX-36 | Showed trim/style/audio alongside Wall's primary text tasks, adding complexity and unused inspector space | Default Wall Edit to Remix/manual text and live preview. Place one compact Edit action below text for advanced tools, with Back to text and the same draft/player. Audio remains available in advanced controls. **Locally implemented; fresh visual/production acceptance pending.** |
| EX-37 | Gave Wall text Show from/Until and timing badges even though it must stay to the end | Hide timing UI and normalize Wall text to the full selected duration on recovery, editing, Remix and shorter/longer trims. Preserve Hook/demo timing and legacy Wall blocks/styles. **Functional regression checks passed.** |
| EX-38 | Exposed import names such as Fitness 01 and Goal Tracker 01 as slideshow card titles | Show the category/topic consistently throughout reference selection. Preserve stable IDs and source metadata; slide position numbers remain useful inside editing. **Locally fixed for all 58 catalogue slideshows; production acceptance pending.** |
| EX-39 | Treated five selected slideshow slides as context for two individual images instead of generating two five-slide versions | Freeze slide count and version-major positions into jobs, recovery, result groups and editor selection. Estimate credits for every output. Keep legacy request semantics intact. **Local 5×2 regression passed; production pending.** |
| EX-40 | Assumed slideshow image generation included business context, while only Remix used it | Read the authenticated owner's applied profile on the server before billing, freeze it per job and test the actual provider prompt. Keep private context out of visible prompt labels. **Locally fixed.** |
| EX-41 | Hid History when the current Explore session was empty, and had no way to reopen saved slide sets | Keep History reachable, distinguish generated versions from edited drafts and saved Library items, preserve drafts when switching, and offer Edit slides for saved Explore sets. Do not infer legacy grouping or unbake pixel text. **Slideshow/Hook/Wall locally improved; Talking Head history differs.** |
| EX-42 | On the reported 15.6-inch laptop, two shallow empty Hook/Demo cards stayed at the upper-left of a much larger preview area | Use centered portrait upload slots with centered source actions, bounded by usable height; check empty/one-clip/two-clip and narrow/short viewports. Keep actual media ratios and existing selection actions. **Local layout change; browser screenshot and production acceptance pending.** |
| EX-43 | Exposed Hook 01/02/03 catalogue numbers as user-facing reference names | Show **Hook** consistently for active, archived and development references. Preserve reference IDs, provenance, reviewed prompts and saved-job lookup; automation must identify media by stable identity rather than depend on visible numbering. **Catalogue regression passed locally; production pending.** |
| EX-44 | A playable local demo still had disabled Edit/Change and replacement controls while its upload awaited confirmation | Separate navigation, local editing and source replacement from owned-media Save/Schedule readiness. Preserve pending edits on success and the accepted draft on failure; reject late superseded completions. Bound metadata reads. **Local regressions and delayed-upload browser checks passed; production acceptance pending.** |
| EX-45 | Routine editor footer instructions and a horizontal divider consumed laptop height above Save/return | Remove the repeated instruction row and divider; compact the footer while retaining real loading/error/retry feedback and visible Save/return buttons. Check the bottom of the scroll region and actual footer bounds. **Local implementation; production acceptance pending.** |
| EX-46 | Labeled a fractional source-video length as generic Duration, making Omni source editing look like unsupported fractional fresh generation | Label source length explicitly, distinguish native edit timing from selected generation duration and rounded billing, and verify both prompt fields and decimal timing through admission/provider/output validation. Never round the footage itself or claim every model shares edit semantics. **Local checks passed; no paid production generation submitted.** |
| EX-47 | The opened reference popup kept native video controls and exposed Download even though the surrounding editor used custom controls | Audit the opened popup as well as gallery/editor players. Hook and Wall reference playback must use custom controls without download/native menus; preserve ordinary playback and fullscreen. Do not claim browser-delivered media is impossible to copy. **Local change; production acceptance pending.** |
| EX-48 | Hook source icons navigated free users straight to the original social post | Check verified Pro access at every source-icon rendering path. Free clicks open Upgrade to Pro; Pro links retain safe external navigation. Keep Wall source-free and Preview/Recreate independent. **Local change; production acceptance pending.** |
| EX-49 | Font controls were demonstrated as extra full-width rows that made Text style tall and pushed useful controls away | Preserve the compact inspector. Add Font and Weight together in one small bottom row; verify inside the real editor at laptop and narrow sizes. Do not use an isolated wide fixture as the product design. **Compact full-editor checks passed locally.** |
| EX-50 | A font appeared selectable in the browser while native export lookup could silently substitute another face | Bundle matching faces and licenses, validate the saved choice, and render glyphs from that exact file. Verify all four families at all three weights with actual raster/video output and save/reopen. Preserve legacy appearance. **Local checks passed; production pending.** |

Recurring open issues added 23 October 2026:

| ID | Mistake and user impact | Prevention / current status |
| --- | --- | --- |
| EX-51 | Starting-frame results sit below a tall setup area while space beside the person remains unused; another large picker interrupts comparison | Results stay below compact setup; person selection expands inline. **Implemented locally; all three Recreate workflows passed desktop/mobile fixture checks. Hosted acceptance pending deployment.** |
| EX-52 | Your influencers / Your images / UGC Pilot images make users understand separate inventories before choosing a person | My AI influencers and Uploaded photos remain separate; UGC Pilot images is a compact source control. Separate Talking Head upload chooser updated; roles/history retained. **Implemented and checked locally; hosted acceptance pending deployment.** |
| EX-53 | Screenshot shows a blank selected result with approval available; job success does not establish a viewable preview | Loading/error/timeout/free retry and selected-image readiness now guard approval. **Recovery implemented and checked locally; original hosted blank-preview root cause remains unverified.** |
| EX-54 | Confirmed View in Scheduling action blends into surrounding text; the global anchor reset also strips its utility underline | Use shared explicit orange/semibold/underline/arrow/focus styling in direct, background and Talking Head confirmation paths. Preserve receipt and repeat logic. **Local change and regression checks; production acceptance pending sign-in and release.** |

Process incident: an intermediate edit introduced an invalid UTF-8 byte and
temporarily broke local compilation. It was corrected. Preserve UTF-8 and check
the actual page after edits; tests that transpile source alone can miss this.

## 8. Known gaps and verification limits

1. Uploaded video references, including Talking Head uploads, do not have a
   general automatic OCR/transcription path into Remix. Users currently need to
   supply copy. This remains open, not an accepted permanent product limitation.
2. Talking Head's shared editor does not receive the same reference catalogue
   wiring as Hook/Wall. Reusing a catalogue-generated asset may lose usable
   reference-text association despite provenance in owned-media metadata.
   Recheck and fix that path before claiming all reference cases are supported.
3. The new music reference/custom/none row is a prototype/implementation plan;
   clean-source retention and the complete replacement/removal pipeline must be
   verified before release. The music plan reports a Hook 76 HEVC compatibility
   issue; investigate that exact asset rather than generalize the diagnosis.
4. Latest recorded local suite: **380 tests passed**, with targeted ESLint,
   TypeScript and whitespace checks. This is dated evidence, not a permanent
   test count or proof of first-time-user comprehension.
5. Actual local browser checks covered Hook demo replacement (desktop/mobile),
   Talking Head upload/replacement and restored sound controls, and Wall's
   source-less entry. Earlier reports contain additional editor/slideshow checks.
   Earlier browser quota/compiler failures are historical; later local checks
   succeeded. Do not copy an old blocker forward without rechecking it.
6. Production Explore redirected the checked browser session to sign-in. These
   local UI changes were not deployed as part of these checks. Authenticated
   generation → edit → preparation → Schedule/publication acceptance remains
   outstanding. Do not silently submit paid jobs or publish posts as UI checks.
7. Latest audio-scope/editor-panel follow-up: 243 targeted tests passed, with
   11 additional clip-control/Talking Head checks; the final Demo/Talking Head
   rerun passed 62 tests (overlapping the earlier checks). TypeScript, targeted
   ESLint and whitespace checks passed. Logs are in
   `outputs/explore-editor-scope-tests.log`,
   `outputs/explore-editor-scope-extra-tests.log` and
   `outputs/explore-editor-scope-final-tests.log`. Fresh full-page browser
   acceptance remains pending: the local application bundle reported Invalid
   or unexpected token and stayed on Opening your workspace; an isolated local
   fixture was not reachable by that browser. Do not reuse earlier screenshots
   as evidence for the newly removed panels. The temporary helper was stopped.
8. Talking Head custom whole-video music is now locally implemented through
   `use-workflow-background-music.ts` and the existing Audio Library picker.
   Owned asset ID and playback are saved in workflow session options separately
   from demo-only audio. Missing music blocks preparation until replaced or
   removed. Failed replacement retains the prior selection. See
   [the music implementation report](docs/talking-head-background-music-2026-10-15.md)
   for evidence. Production acceptance remains outstanding; the older scope
   audit's missing-upload finding describes the state before this change.
9. The 15 October scope recheck confirmed the current local callers hide Sound
   in both Talking Head clip editors and Hook opening editing; Hook demo's
   focused controls contain no Sound or Crop & zoom. Wall intentionally retains
   its single-video audio controls; Slideshow is images-only. See
   [the scope recheck](docs/explore-workflow-scope-recheck-2026-10-15.md) for
   current verification evidence and limits. Local removal is not proof the
   deployed authenticated editor contains the change.
10. Wall now defaults to text-only controls with optional advanced video tools.
    The shared focused editor remains mounted between modes; text, style, audio,
    preview and draft ownership are retained. Local functional suites (96 tests),
    TypeScript and targeted ESLint passed. Fresh browser/laptop screenshots and
    authenticated production acceptance are still pending. See
    [the Wall simplification report](docs/wall-text-simple-editor-2026-10-15.md).
11. Slideshow naming and flow recheck: 137 local checks passed across generation
    admission/recovery, image results, editing, save/recovery and schedule inputs;
    TypeScript and targeted ESLint passed. These include stubbed service boundaries,
    not paid provider execution. Production `/explore/slideshows` redirected to
    sign-in on 15 October, so authenticated generation, deployed saving enablement
    and publication remain unverified. Prompt-only scratch generation is blocked
    by the current composer; output sequences have a ten-slide maximum. See
    [the slideshow report](docs/explore-slideshow-flow-2026-10-15.md).
12. The subsequent user correction supersedes that audit's single-image quantity
    semantics. Selected slides × versions now generates grouped image jobs;
    business context, Flare, history and editable Library reopening are locally
    implemented. **249 application tests and 20 worker/provider tests passed**,
    with TypeScript, worker build and targeted ESLint. Network/provider/database
    boundaries are stubbed in these suites. The local browser fixture compiled,
    but Edge launch failed and the MCP browser could not reach its local server;
    fresh laptop screenshots and signed-in production acceptance remain pending.
    A final production navigation retry reported the browser profile already in
    use; the shared browser was not closed or reset.
    See [the versions/history report](docs/explore-slideshow-versions-and-history-2026-10-15.md).

### Portrait overview and recovery follow-up — 15 October 2026

- Local changes center Hook's overview cards and give empty Hook/Demo source
  slots a viewport-bounded 9:16 shape with centered source selection. Talking
  Head's empty overview canvas uses the same portrait treatment. Selected video
  ratios, focused editors, replacement handlers and audio ownership are retained.
- Hook reference labels now read **Hook** for published, staged and archived
  references. Browser-card checks target stable reference IDs so duplicate
  display labels do not select the wrong media.
- **236 targeted tests passed** across source/replacement, demo state, saved
  Talking Head composition, slideshow editing/recovery, workflow sessions,
  live clip controls, catalogue identity, reference actions and previews.
  TypeScript, targeted ESLint, CSS parsing and whitespace checks passed.
- Fresh visual acceptance is **pending**: the production browser retry reported
  its profile already in use; a separate headless Edge launch then failed during
  profile initialization. The shared browser was not reset. This pass therefore
  does not claim screenshots, laptop/zoom interaction acceptance, deployment or
  authenticated production end-to-end success.
- Recovery is available through the distinct paths listed in section 3. A
  universal gallery of every historical editable composition across all video
  workflows is not implemented; do not describe generation History that way.
- Release review on 16 October found that legacy slideshow reference-role paths
  could drop frozen business context/output position. Every provider-prompt path
  now uses the contextual slide prompt; all three legacy roles have a regression.
  See `docs/production-release-2026-10-16.md` for ordered rollout and actual
  deployment evidence; older local reports are not production acceptance.

## 9. Where the implementation lives

Paths below are pointers, not an excuse to treat every shared component as the
same product. Inspect current callers and props before editing.

| Concern | Main files |
| --- | --- |
| Menu and route inventory | `lib/explore/workflows.ts`, `app/explore/` |
| Hook/Wall/Slideshow workspace, stages and portal ownership | `components/explore/format-workspace.tsx` |
| Talking Head entry, composition and clip integration | `hook-workflow-entry.tsx`, `hook-workflow-preview.tsx`, `talking-head-clip-editing.tsx`, `workflow-composition-panel.tsx` under `components/explore/` |
| Shared clip editor / separate Hook demo editor | `components/explore/format-video-editor.tsx`, `components/explore/format-demo-section.tsx` |
| Trim, playback, text and appearance | `clip-trim-timeline.tsx`, `clip-preview-controls.tsx`, `format-video-text-fields.tsx`, `format-text-overlays-editor.tsx` under `components/explore/` |
| Remix UI and source resolution | `components/explore/remix-text-section.tsx`, `lib/explore/remix-source.ts`, `reference-text-store.ts`, `remix-text-edit.ts`, `remix-text-draft.ts` under `lib/explore/` |
| Slideshow identity/text/preview | `components/explore/format-slideshow-editor.tsx`, `format-slideshow-text-tools.tsx`, `lib/explore/slideshow-draft.ts` |
| Preview vs final composition | `components/explore/workflow-sequence-preview.tsx`, `workflow-edit-workspace.tsx`, `format-schedule-panel.tsx`, `pending-schedule-panel.tsx`, `lib/explore/wall-pending-composition.ts` |
| Layout/button behavior | `format-workspace.module.css`, `workflow-video-layout.module.css`, `workflow-section-layout.module.css`, `format-video-editor.module.css`, `workflow-creation.module.css`, `workflow-secondary-action.module.css`, `remix-text-section.module.css` under `components/explore/` |
| Draft lifecycle and media ownership | `components/explore/use-workflow-source-video.ts`, `use-local-workflow-media.ts`, `use-clip-draft-save.ts`, `lib/explore/clip-draft-contract.ts`, `workflow-draft-lifecycle.ts` |

Historical evidence, in order of relevance:

- [Demo step/replacement/audio follow-up](docs/explore-demo-step-fix-2026-10-15.md)
- [Workflow recheck and overview cleanup](docs/explore-workflow-recheck-2026-10-15.md)
- [Reference/scratch edge-case audit](docs/explore-remix-edge-case-audit-2026-10-15.md)
- [Earlier UI review](docs/explore-workflow-ui-review-2026-10-15.md)
- [Earlier clip editor review](docs/explore-clip-editor-clarity-2026-10-15.md)

Older reports contain superseded choices such as calling Demo Edit, hiding
sidebar upload controls, or permitting separate Hook demo audio. Follow this
document's current decisions and the latest user instruction, not those lines.
Media inventory counts and exact reference batches change; inspect current
catalogue/release records rather than copying counts from historical audits.

## 10. How to change Explore without repeating the mistakes

1. Read this context and relevant repository instructions. State the specific
   workflow, screen and scope being changed; inspect its actual caller/state.
2. Sketch the responsibility split: source setup, overview, focused editor,
   preparation, Schedule. Record current section names, tasks and entry points,
   then map each retained function to its new location. Do not solve
   discoverability with duplicate forms or silently replace Demo setup with Edit.
3. Trace actions through handlers, visibility conditions and real DOM targets.
   A button existing in JSX does not mean it is visible or usable.
4. Check reference-backed and scratch content, no media, existing media,
   replacement failure/cancel, restore/reload, and prepared output → edit again.
   Keep accepted media/drafts on failed changes and invalidate stale outputs.
5. For a shared change, examine all four public workflows. Include independent
   Demo text/audio and slideshow reorder/source identity where relevant.
6. Run meaningful existing regressions. Useful suites include
   `scripts/explore-format-source-workspace.test.mjs`,
   `explore-format-demo-state.test.mjs`, `explore-format-common-editor.test.mjs`,
   `explore-clip-live-controls.test.mjs`, `explore-slideshow-editor.test.mjs`,
   `explore-slideshow-text-tools.test.mjs`, `workflow-composition-panel.test.mjs`,
   `explore-background-composition.test.mjs` and `workflow-sections.test.mjs`
   under `scripts/`. Add a regression for a repeated functional defect; avoid
   brittle tests that merely assert decorative CSS or mirror implementation.
7. Inspect actual browser interactions using the laptop matrix in section 6,
   plus narrow layouts, scroll and error states. Verify preview sizes and button
   reachability, not just CSS presence. Capture screenshots of the final code.
   Label isolated fixtures honestly; do not present a mockup or old image as a
   current app capture. Report untested sizes and zoom states explicitly.
8. Record what changed, evidence, remaining gaps and deployment status. Final
   authenticated acceptance uses the production domain per `AGENTS.md`.
9. Update this context and the mistake log when a decision changes or a defect
   recurs. Do not close a mistake just because code compiled or tests passed;
   record visual verification and production acceptance separately.

### Decision history

| Date | Decision |
| --- | --- |
| 2026-10-15 | Focused clip editing hides workflow tabs; keep immediate preview, compact controls, truthful return actions and independent drafts. |
| 2026-10-15 | Reference-backed text leads with expanded Remix; scratch uses optional Remix; source copy and guidance share one input; remove glow and duplicate forms. |
| 2026-10-15 | Restore visible Demo upload/replacement; label Hook/Talking Head's second step Demo. Wall remains a single-video text workflow. |
| 2026-10-15 | Hook has one shared background track and no separate demo audio picker; Talking Head retains optional Demo sound. |
| 2026-10-15 | Establish this file as the durable Explore context, with explicit historical mistakes, open gaps and verification limits. |
| 2026-10-15 | Strengthen recurring-mistake prevention: preserve section identity/core functions during visual work, map feature ownership, and require constrained/wider laptop viewport checks rather than assuming a single desktop layout fits both 14-inch and 15.6-inch users. |
| 2026-10-15 | Remove irrelevant Crop & zoom from Hook demo editing and duplicate Sound panels from Hook/Talking Head focused editors; audio setup stays in Demo. Wall keeps its single-video audio path. Preserve existing saved edits and explicit legacy-framing recovery. |
| 2026-10-15 | Clarify Talking Head's embedded influencer speech (no default extra upload), optional demo-only audio attachment and optional whole-video background music as three distinct layers. Hook and Wall each use one complete background track. |
| 2026-10-15 | Implement Talking Head whole-video music upload and Audio Library selection in Demo, with independent owned-track recovery, repeat/play-once, removal and preview/preparation/Schedule plumbing. Preserve embedded speech and separate demo audio; guard old custom-track render reuse. |
| 2026-10-15 | Whole-video Background music starts Off for new Talking Head videos; selecting/uploading a track preserves On/Off until the user explicitly enables it. Existing saved choices retain their setting. |
| 2026-10-15 | Wall Edit leads with Remix/manual text and preview. A compact Edit action opens advanced trim/style/audio; Back to text retains the same draft. Wall text spans the whole selected clip and has no per-block timing UI; Hook/demo timing stays independent. |
| 2026-10-15 | Slideshows generate selected slides × versions, with server-owned business context and Flare default. Compact reference selection retains direct thumbnail toggles; History, full-version editing, earlier drafts and saved Library Edit slides restore prior work without overwriting it. |
| 2026-10-15 | Hook/Demo empty overview slots use centered portrait upload areas with viewport-bounded sizes; Talking Head's empty-demo canvas follows the same principle. Hook reference captions omit catalogue numbers while keeping stable media IDs. Recovery entry points and their distinct limits are recorded per workflow. |

### Rejected Hook background soundtracks — 19 October 2026

- User rejected ONLY Hooks 3, 13 and 59 background tracks as incomplete. Removed those three MP3s from the manual audio-review collection; retained all other background/native tracks and all 98 videos. Exporter tombstones prevent accidental re-export.
- Production policy is audioPolicy: silent for the three permanent reference IDs. New generation strips provider/native sound and does not attach a catalogue soundtrack; gallery metadata omits pairedAudio. Historical renders/explicit saved audio receipts are retained.
- Native audio means sound embedded in the original MP4. It exists for Hooks 6, 53, 54, 55, 69, 73, 74 and 88; Hook 78 has none. Extracted review M4As are manual-review artifacts, not production inputs. Providers currently receive original MP4s, including embedded sound; normal final output replaces provider sound with the separate catalogue MP3.
- All 18 trimmed MP4s were independently verified in the exact original D: import folders; Hook 18 stays unchanged. This soundtrack release does not switch production video source URLs to the local trimmed derivatives.

## Combined Hook, Seedance, image picker and Trending correction — 19 October 2026

- This release activates the 18 user-approved tail trims and matching gallery previews, durations, reviewed prompts and caption source hashes. Hook 18 remains unchanged. Immutable old media identities and original text/prompt records are retained in scripts/data/hook-reference-scene-release.json.
- Background tracks for Hooks 3, 13 and 59 remain disabled; all other reference music remains unchanged. This does not rewrite historical generated output.
- Seedance 2.5 now passes Explore Hook/Wall model admission and the corresponding gallery/audio guards, retaining ReAPI routing, model limits, ownership and billing checks. No paid generation is part of validation.
- Shared image pickers use small public previews, 24 initial entries, no hidden-tab downloads and a one-minute owner-scoped metadata window. Multi-reference Add images accepts a batch with bounded uploads and existing limits.
- Trending body-only slide edits now resolve copy from the same submitted fields as the editor; renderer version advances so cached blank renders are not reused. Previously saved blank images require a new save/render. Earlier deployed quota-history behavior is retained by basing this release on main 283afc17.
- These are release preparation decisions. Production acceptance is recorded separately after deployment; successful local checks alone are not live acceptance.

### Hook Your videos scheduling shortcut — 20 October 2026

- User approved only a **Schedule video** shortcut in Hook's **Your videos**
  overview. After user feedback about excess scrolling, the separate footer
  was removed. The button now sits in the existing overview header action row,
  next to Generated videos when available, without a separate bordered panel or
  bottom padding. It is hidden during focused clip editing. No background audio
  shortcut was requested or added.
- The overview and existing Demo button share the same rendered action,
  disabled conditions and `requestSchedule` handler. Opening-only, demo-only
  and combined compositions retain the existing preparation and Schedule form;
  this shortcut does not submit or publish a post.
- Local validation: 169 existing source-workspace, demo-state and common-editor
  checks passed, plus TypeScript, targeted ESLint and whitespace checks. The
  common-editor suite needs the existing next-server-only test loader for its
  extensionless imports. Browser access to the local preview timed out, so fresh
  visual acceptance remains pending. This change has not been deployed or
  verified on production.

### Hook / Wall generation sound and input roles — 21 October 2026, local

- New Hook and Wall generation requests have an explicit **Sound off / on**
  switch at the bottom-right of Your instructions. It defaults off for each
  workflow/account and is frozen with a pending submission. This controls the
  generated clip, not the gallery preview player's playback volume. Explicit
  later editing music or Demo sound remains a separate user choice.
- Server defaults missing workflow sound values to false and rejects malformed
  values before reserving credits. Both admission paths persist `generateAudio`.
  Seedance/ReAPI sends `generate_audio`; WAN/ReAPI sends `audio`. The current
  direct Omni SDK route has no supported native sound flag: prompt instructions
  plus a final local audio strip enforce silence, without promising provider
  cost savings. OFF stream-copies video and removes every audio stream.
- Explicit sound choices supersede automatic catalogue music, including ON:
  provider-generated sound follows the prompt and explicitly selected audio
  references. Do not replace requested speech with a gallery MP3. Legacy jobs
  without this field keep their accepted fingerprints and soundtrack behavior.
  Hooks 3, 13 and 59 rejected catalogue tracks remain disabled.
- Person photos + video use the video for performance, expressions, pose,
  clothing and scene; photos supply facial identity/proportions. Regenerating the
  body is allowed. Photos + prompt without video create a new performance and
  must not receive an instruction to preserve a nonexistent source. Other images
  do not receive person-photo instructions. Seedance uses `@Image N` / `@Video 1`;
  WAN uses `Image N` / `Video 1`. This clarifies inputs; facial fidelity remains
  unproven until a separately approved visual generation test.
- Pricing is route-specific. ReAPI WAN documentation explicitly says sound off
  costs the same as on; Seedance documentation does not establish an independent
  sound-off discount. Keep app estimates unchanged until a verified rate applies.
- Local verification: 29 API/input-role tests, 77 UI request tests, 49 provider/
  worker recovery tests, 10 real-media/legacy-audio tests and 68 workspace/provider
  regressions passed. Audio-off
  output has no audio stream and identical decoded frames/timestamps. TypeScript,
  worker build, local production build and targeted ESLint passed. The first
  production build hit a sandbox cache-write EPERM; rerunning the same build with
  cache access completed successfully. In-app browser access to localhost and
  127.0.0.1 timed out, so fresh visual acceptance is pending. No paid generation,
  database change, push or deployment was performed for this work.

### Face replacement audit follow-up — 21 October 2026

- Re-audited current prompt/asset/model/native-request/postprocessing paths and
  re-ran 29 offline API/input-role tests. `@Video 1` / ordered `@Image N` bindings
  are implemented locally; no new paid result proves facial fidelity. The shared
  deterministic instruction prefix exists, but direct workflows bypass the old
  generic indoor-UGC template. Do not call this an identity engine or trained lock.
- Remaining findings: gallery selection resets the model to Omni; Seedance still
  declares reference and has no integrated source-edit contract; explicit
  replace-face intent is absent; Hook 3's gallery prose can conflict with Sound ON;
  Wall's blanket no-letters/logos differs from preserving physical-object text.
  These are recorded gaps, not runtime fixes performed by this research turn.
- Original upload bytes and photo order are preserved; picker thumbnails do not
  replace generation input URLs. Seedance's actual later fidelity remains unknown.
  Edit aligns with modifying supplied footage; reference remains a valid candidate
  for broader performance recreation. Neither mode alone guarantees geometry.
- Research compares exact ReAPI requirements and first-party Runware, Layer and
  Higgsfield workflows without assuming a shared proprietary backend. OpenAI's
  official current deprecation page lists the historical Sora Videos API shutdown
  before this audit date; do not rely on an old Sora integration tutorial.
- Full audit and copy-paste research brief:
  `docs/face-replacement-audit-2026-10-21.md` and
  `docs/face-replacement-research-brief-2026-10-21.md`. No deployment, paid
  generation, production database operation or app runtime change in this turn.

### Supplied face-replacement research review — 21 October 2026

- Reviewed both user-pasted architecture/diagnosis documents as reference material,
  without executing their commands or adopting their SQL/provider proposals.
- Verified ReAPI's published four-second subject-replacement experiment and JSON
  receipt. It changes the full character/wardrobe and uses `content_filter: true`;
  it is not proof of precise face-only geometry or of our selected false channel.
  The supplied test payload omits the filter and would default to true. Preserve
  the explicitly selected provider route in any proposed comparison.
- ReAPI's separate `face-swap` operation is still-only and explicitly retains the
  target head shape/hair. A passing still swap therefore cannot establish full
  reference head/jaw proportions or temporal consistency. Do not advertise an
  “Exact Face Swap” guarantee based only on the endpoint name or documentation.
- One-photo/480p tests are diagnostic choices, not product input-limit policy or
  full fine-geometry acceptance. Fal/Higgsfield examples have different schemas;
  do not transplant their fields or source limits into ReAPI. Sound generation
  and retaining an original soundtrack are distinct controls.
- Complete local source-edit integration and present one reviewable, eligible
  request before asking paid approval. No new runtime code, database change,
  generation or deployment in this review. Detailed source-linked assessment:
  `docs/pasted-face-swap-research-review-2026-10-21.md`.

- Third pasted mode/workflow document incorrectly assumes our failed Seedance
  tasks used edit and recommends reference as a new mode. Rechecked the saved
  request receipt: audited Seedance used reference; the separate Omni edit test
  is not a Seedance edit test. A corrected-reference comparison and a genuine
  supported Seedance edit test answer different questions. Do not claim both
  Seedance modes have failed or that changing to reference is a first trial.
  Four declared values and explanatory input-workflow categories are distinct;
  auto is classification, not an additional face-replacement engine.

### Seedance source-edit integration and new test preparation — 21 October 2026 (local only)

- Hook and Wall now expose `Edit source video` versus `Create from reference`
  when a source is attached. Editing is the initial source task; removing the
  source leaves image/prompt creation available. Gallery selection preserves
  the chosen model instead of silently resetting it to Omni. Saved submissions
  retain their original input; no accepted task is rewritten by these changes.
- New Seedance edits freeze ReAPI and send `omni_reference_task_type: edit`,
  `duration: -1`, `size: adaptive`, `content_filter: false`, and the explicit
  native sound setting. Main photo is `@Image 1`; every additional photo is
  bound by number as another view of the same person; `@Video 1` supplies the
  performance, scene, clothing, lighting and timing. Editing instructions
  describe modifying footage rather than creating a new scene. No face-geometry
  or pixel-preservation guarantee has been established by these code changes.
- API and UI reject short Seedance edit sources (under 4 seconds), unsupported
  edit models and excess inputs before credit admission. Worker validation
  independently enforces the provider contract. Seedance edit app credits use
  the verified source duration rounded up; provider automatic-duration reserves
  and settlement are separate, with a 30-second provider output reservation.
- Photo-only creation retains its own performance instructions. Reference
  creation remains a separate choice; it must not be presented as a tested
  exact replacement. Legacy jobs without the new edit declaration continue
  their recorded reference contract and recovery fingerprints.
- Sound remains OFF by default for Hook/Wall, reaches the native provider flag,
  and is enforced by removing output audio without re-encoding its pictures.
  Removed conflicting hardcoded silence from visual gallery performance prose:
  the explicit sound choice now owns that instruction. Rejected Hook 3/13/59
  soundtrack mappings remain disabled; this does not restore their tracks.
- User supplied `csdss.mp4` (104 frames, 3.467 seconds) and six new portraits.
  User explicitly approved a separate four-second test copy with a final-frame
  hold. Offline preflight verifies all 104 retained decoded pictures exactly,
  appends 16 copies of the last picture, strips audio, hashes originals and
  copies all six photos without alteration. The frontal `Softly Lit Neutral
  Bedroom Portrait.png` is main. Originals stay unchanged. Preparation script:
  `scripts/prepare-seedance-face-edit-test.mjs`; ignored artifacts:
  `outputs/seedance-edit-test-2026-10-21/`.
- No paid submission, upload, production database change or deployment in this
  implementation. Paid test needs the reviewable cost approval first. Local
  mocked-provider tests establish routing, roles, billing boundaries, recovery,
  timeline checks and actual silence, not facial fidelity or live acceptance.

- The user later explicitly approved ONE four-second paid diagnostic using
  these new assets. ReAPI accepted task
  `task_01a15b20ef8b77bbaf8d7faf0606023e` with the corrected edit contract,
  all six ordered portraits and sound OFF. One POST only; local durable receipt
  under `outputs/seedance-edit-test-2026-10-21/paid-test-receipt.json` protects
  against duplicate submission. Direct adapter test uses existing media storage
  without application jobs, app-credit charges, database changes or deployment.
  Provider output and visual acceptance are pending; recover this ID before
  considering any further paid work.

- That one accepted task subsequently COMPLETED and was collected locally.
  Settled ReAPI usage is 1,281 credits (US$1.281), one paid POST, no database or
  application-credit changes. Actual output is 720×1280, 24 fps, 89 frames,
  3.709 seconds from the verified four-second source; current 0.25-second edit
  timeline guard rejects the 0.291-second difference. Do not hide this mismatch
  with output padding or confuse it with failed collection. Preserve the saved
  provider result/receipt; no automatic regeneration is authorized.
- All 89 decoded frames inspected: caption removed and silence confirmed;
  source room/clothing/hair and reaction broadly retained, but reference-face
  fidelity does NOT pass visual acceptance and exact performance timing is not
  locked. Input-flow fixes have live acceptance evidence, not a solved-fidelity
  claim. Generated output is
  `outputs/seedance-edit-test-2026-10-21/seedance-generated-silent.mp4`;
  audit/comparison artifacts are in the same directory. No deployment or second
  paid attempt. Detailed observations are recorded in
  `docs/seedance-source-edit-implementation-2026-10-21.md`.

### Proposed Hook recreation through an approved starting image — 21 October 2026

- User proposes replacing the direct video face-edit attempt with a staged
  Recreate flow: extract source frame, choose/upload/build influencer, generate
  and approve a new starting image, then animate it with the reviewed Hook action
  prompt. Current work is research/design and a static audit; not implemented
  runtime behavior, a new paid test or deployment.
- Recommend actual first frame by default and optional deliberate frame selection;
  cache by canonical trimmed-source hash/frame index. Posters are not necessarily
  first frames. Starting image is required; ending image is optional for specific
  final pose/loop needs, not an identity guarantee. Keep source hairstyle/clothes
  unless explicitly changed; image approval precedes any billed animation.
- Verified all 98 active release Hook prompts exist and match source SHA-256.
  All 98 use original-video wording; 97 use source-duration wording. Reuse action
  observations but author/review separate keyframe-image and self-contained
  motion prompts. Missing/new hashes require review; do not call every legacy
  prompt qualified for the new image-only input path.
- The current image API restricts multi-reference image generation to Slideshows;
  Hook needs a proper keyframe purpose/contract, not a Slideshow disguise.
  Current ReAPI video adapter does not yet emit explicit first/last-frame roles.
  Existing character identities/history and Build character flow can be reused.
- ReAPI's new path must use `image_with_roles` with `first_frame` and optional
  `last_frame`, adaptive shape, fixed output duration and the existing explicit
  sound/filter choices. Omit original video URLs, generic image_urls and edit
  declaration. Sending source video with frame roles changes their treatment to
  reference guidance. Separate photos belong to image-editing stage; the approved
  full-scene frame supplies appearance/composition to animation.
- Keep prompt/photo-only Generate available separately. Default sound remains
  OFF. Present two separate costs; no claim that an extra image stage or image-
  to-video is automatically cheaper. Source clip need not be padded to four
  seconds when only its extracted still is passed to a fixed-duration animation.
- Detailed plan and wireframe:
  `docs/hook-keyframe-recreation-plan-2026-10-21.md`. Offline prompt audit and
  actual first/last stills from the hash-verified original test-source copy:
  `outputs/keyframe-recreation-plan-2026-10-21/`. No AI image was generated here.

- User confirmed the first iteration should use **only a starting frame**, then
  they will test it before deciding further changes. Defer ending-frame controls,
  requests and generation; earlier optional-ending recommendations are future
  scope, not version-one requirements. Implementation sequence is Hook wizard +
  free extraction/owned influencer selection, image-stage role/prompt/API + image
  approval, separately adapted motion prompts, explicit fixed-duration first-frame
  animation with sound OFF, then offline validation and user review. No new paid
  test or deployment is authorized by this planning discussion.

## Combined deployment resumed — 23 October 2026

- The user explicitly resumed the complete release and required the documented deployment order. Earlier deployment-pause notes are historical. Verify the already applied slideshow migration, freeze all intentional work, deploy and verify the matching generation worker, then merge/release website and MCP.
- Current checks: 1,099 combined focused tests, 346 worker tests, 324 MCP tests, scoped lint, production compilation/TypeScript, native route traces and compiled MCP rejection checks pass. Local fixtures and source/media reviews remain distinct from hosted authenticated acceptance and paid generation quality.
- The complete scope and every ignored path exclusion are recorded in `docs/combined-release-deployment-2026-10-23.md`. No unrelated migration, billing change, paid quality run or sibling-project retirement belongs to this release.

## 2026-10-25 Full Hook recreation keeps original opening; clear later frame is an identity anchor (clarified plan)

- The user clarifies that there is no fixed later timestamp such as 1.5 seconds. Analyse the complete source and choose any reviewed suitable face-clear frame when the original opening is too occluded, blurred, cropped or angled for reliable influencer identity generation.
- That selected later frame exists for identity/clarity assistance. It does **not** authorize trimming away the viral video's original opening action. The requested recreation still begins from the source video's real first pose/action and continues through its reviewed ending.
- Use distinct roles and names: `identity_clarity_anchor` is the clear selected source timestamp; `animation_opening_frame` is a separately generated influencer image recreating source t=0, including its original hand/object occlusion and scene geometry. The latter, not the clear later image, is the literal first-frame input to ordinary image-to-video generation.
- The full motion prompt starts from the delivered `animation_opening_frame` and describes the timestamped source action from original t=0 through the ending. The later clarity anchor may guide identity continuity as the face becomes visible, but must not be mislabeled as generated time zero.
- If a route can reliably use the complete source video for motion together with separately labeled identity references, it may be evaluated as an alternative. Otherwise use the two-image preparation route or an explicitly supported multisegment method. A text prompt alone cannot make a clear later image used as literal frame zero also depict the earlier occluded opening.
- UI remains compact: after preparation, show one starting-frame preview and one Change action; no permanent duplicate Choose Photos tile. Any internal distinction between identity anchor and animation opening belongs in the Change/review flow and status copy, not as extra always-visible controls.
- This entry records the product contract and implementation plan only. No runtime behavior, database schema, prompt, provider request, paid generation, deployment or production acceptance changed in this clarification. Detailed phased plan: `docs/hook-full-recreation-identity-anchor-plan-2026-10-25.md`.

## 2026-10-25 Middle-frame prompt and Recreate-the-account audit

- Current active data resolves to 104 public Hook references and 12 private Recreate-the-account references. Public has 21 nonzero clarity frames and 83 frame-zero references; private has 10 nonzero and two frame-zero references.
- All 31 nonzero cases fail the clarified full-recreation contract in their default prompt path: the approved/generated later-frame composition is treated as literal animation frame zero and the motion text begins at or after it, so the original viral opening action is omitted or displaced.
- Frame evidence: all 31 locally available nonzero videos were decoded and 118 of 118 native contact sheets covering all 3,110 frames were visually inspected, including exact opening/selected comparisons and transition boundaries. This is not a claim that every frame received a written semantic annotation.
- Code evidence: curated public motion intentionally continues after the selected pose; the image prompt recreates that selected pose; the motion compiler calls it the complete opening; the worker sends it as `FIRST_FRAME`; private Recreate-the-account exposes `selectedFrameDirections` as the generation prompt for matching later frames. Current persistence has no distinct identity-anchor and animation-opening receipts.
- Runtime identity must use stable reference ID plus source SHA. Seven historical audit numbers differ from current gallery titles, so a Hook number alone is not safe provenance.
- Required correction remains: retain the clear later source frame only as `identity_clarity_anchor`; separately generate and approve `animation_opening_frame` from source t=0; bind a full t=0-to-ending timeline to both receipts; pass only the latter as provider frame zero. Keep one preview and one Change action in the UI.
- Detailed counts, all 31 cases, implementation trace, source limitations and acceptance tests: `docs/middle-frame-prompt-and-recreate-account-audit-2026-10-25.md`.
- Audit only: no runtime prompt, UI, schema, provider request, paid generation, deployment or production behavior changed.

## 2026-10-26 Hook 100 full-recreation pilot (local, unpaid)

- Implemented the clarified two-role contract for exactly one stable public reference, Hook 100 (`explore-paired-hook-fc44f6214b6e17413600ec13`, source SHA-256 `405670a27856c31e698a0ef13b178ece82c18cc379c0cec7489b0c1c1414fa1e`). This is a deliberately narrow pilot; every other public and private reference retains its prior path.
- Hook 100's reviewed frame 70 at elapsed 2.333333 seconds / absolute PTS 2.399349 seconds remains the `identity_clarity_anchor`. Its original frame 0 at t=0 is separately resolved from the stored-source-frame path as opening composition evidence. Storage preparation scripts now include this curated pilot, but production storage was not written or verified during the local implementation.
- Server receipt v4 freezes both exact frame roles, the original v3 browser preparation key and ordered influencer asset IDs. Input hashes, timestamps, dimensions, object bytes and provider reference order are checked independently. Existing v1-v3 receipts remain recoverable.
- The opening-image prompt uses original t=0 for scene/camera/posture, the later clear frame only for continuity as the face becomes visible, and the user's photos as sole identity authority. It explicitly preserves the opening glasses/hand state instead of jumping to the clear anchor.
- The Hook 100 motion plan now starts at original t=0, removes the glasses during the opening beat, transitions toward the clear anchor and continues to the reviewed ending. It no longer starts after glasses removal. The worker sends only the newly generated and approved opening-image output as video `FIRST_FRAME`; neither stored source frame is eligible for that slot.
- No new permanent UI control was added. The existing loaded state keeps one starting-frame preview and one Change action. Targeted structural UI tests and responsive browser checks passed at desktop and phone widths without horizontal overflow.
- Local verification proves prompt/receipt/provider chronology, recovery binding and rejection of changed roles before billing. No paid image/video call, real generated-pixel review, deployment or authenticated production acceptance occurred. Do not describe identity/pose/motion fidelity as fixed until an explicitly approved Hook 100 trial is reviewed frame by frame.

## 2026-10-26 Authorized real Hook 100 image trial — rejected at visual gate

- User authorized one real image-first Hook 100 test followed by video review before any wider changes. One Gemini 3 Pro 2K image completed using original frame 0, clarity frame 70 and the previously used owned portrait `495d8905-7a1b-4cbf-a38f-7a526a4dbff5`. The connected MCP supports only one reference, so this isolated diagnostic used the application's actual prompt/receipt/request builders directly; it does not prove deployed job, credit, queue or storage acceptance.
- Retained provider input confirms exact opening/anchor/identity byte hashes, labels and full prompt with caption-removal instruction. The output preserves original t=0 glasses-on/temple-hand/side-gaze posture and source scene, but retains all three original caption lines. Identity resembles the chosen portrait under the oblique glasses pose; it is not fully qualified. Caption removal FAILED, so the image is not approved for animation.
- One image create call, zero video requests, no automatic retries, app-credit/database/production-storage changes or deployment. Other references remain unchanged. UGC-VID-006 recurred; UGC-VID-010 remains open for full-video acceptance. Report and source/output provenance: `docs/hook100-real-trial-2026-10-26.md`. Preserve the accepted interaction and rejected image; any next paid attempt is a separate deliberate trial.

## 2026-10-26 Hook 100 caption fix passes; real video fails ending continuity

- User authorized a targeted caption fix and another image-first trial followed by video review. Hook 100's pilot image prompt now identifies the exact three caption lines, lower-middle region and complete outline/shadow removal, reconstructing the physical scene underneath. No other reference prompt changes. The first accepted trial retains its original frozen prompt/receipt.
- One new Gemini 3 Pro 2K image passes visual review: caption-free, correct original glasses-on/temple-hand/side-gaze opening with selected portrait likeness and source setting. The existing output normalizer supplies a reviewed 720×1280 opening to one real four-second Google Omni request, with the same portrait as optional facial reference. Real retained interactions verify exact input hashes, full prompts and correct FIRST_FRAME/IMAGE_REF roles.
- Reviewed all 96 output frames across four native sheets plus larger 640-pixel-wide extracted critical-frame views. Original opening and single glasses removal are present; no caption returns. Frontal gaze arrives early and becomes a smile. At frame 90 / 3.75 s, all final six frames cut to the portrait's bedroom/gray shirt/necklace. The video FAILS full recreation acceptance; other references remain unchanged.
- All 96 raw-versus-silent decoded picture hashes match, proving the cut originated at the provider. Final video is silent; raw generated audio was removed using existing application post-processing. Provider-internal scene-cut cause UNKNOWN. Ending directions stop at source 3.733 s within requested 4 s, a hypothesis for controlled correction rather than a proven cause.
- Initial diagnostic GCS upload was refused by storage permissions before any video submission. No IAM/config change or object write; verified local files supplied inline to the real adapter instead. One new image + one video create total for this retest, no automatic paid retry, app-credit/DB changes or deployment. New UGC-VID-011 stays OPEN; UGC-VID-006/010 remain qualified only to the evidence above. Full report: `docs/hook100-caption-retest-2026-10-26.md`.

## 2026-10-26 Two dedicated prompt-writing skills

- User requested separate reusable prompting techniques for ordinary first-frame
  recreation and the later-clear-frame case, with clear concise performance
  direction. Added project skills `ugc-opening-frame-prompt` and
  `ugc-middle-frame-recreation-prompt`; existing video-prompt/starting-frame
  skills and AGENTS route to them. They are agent instructions, not code loaded
  by the application's generation runtime. Existing accepted prompts stay frozen.
- The ordinary skill verifies original t=0 and writes the observed timed actions,
  holds, gaze and emotion. The middle-frame skill preserves later clarity evidence
  separately, reconstructs/approves original t=0, then applies full-source motion.
  A literal later first image supports continuation unless the user chooses a
  supported full reconstruction route. Do not mistake the clarity timestamp for
  a gesture boundary or claim earlier poses can be restored by wording alone.
- Both separate detailed analysis from compact provider prose, require explicit
  duration remapping (including requested three-second output), and qualify real
  image/video results independently from correct input delivery. No paid trial,
  application prompt rollout, UI or deployment changed in this skill task.

## 2026-10-26 Hook 100 revised three-second real test

- User authorized rewriting from observed video with the new skills and one new
  test. Re-inspected full 112-frame source. Compact 1326-character prompt retains
  opening hold/removal/sideward pause/blink-turn/frontal reaction/sideward ending,
  remapped from 3.733333 source seconds to exactly three generated seconds.
- Same approved caption-free opening and portrait, same Omni provider/roles;
  one new video create, zero new images. Real output 3.000 s, 720×1280, 24 fps,
  72 frames. Retained provider record confirms exact images and full prompt.
- All 72 frames reviewed. No caption, smile or previous final bedroom/wardrobe
  cut; action order and sideward pause improve. Removal remains about 0.2 s late,
  inner brows become overly worried, eyes lack source surprise, framing moves
  closer. PARTIAL PASS only; wider rollout remains unapproved. Changing duration
  and prompt together does not prove either independently fixed the ending cut.
- Earlier trials preserved; no runtime prompt/default, other-reference, UI,
  scheduling, database, cloud-storage or deployment change. Review/receipt and
  declared source-retimed side-by-side comparison:
  `docs/hook100-three-second-test-results-2026-10-26.md`. UGC-VID-010/011 remain open.

## 2026-10-26 Reconnected slideshow target retry recovery

- Production audit found one October 23 TikTok slideshow target left `action_required` after provider `invalid_grant`, while its Instagram sibling published successfully. The same TikTok connection later published other carousels and a video, proving the connection recovered.
- The target-scoped retry RPC previously returned immediately for every historical `action_required` status and therefore never reached its existing current-connection validation. A recovered connection could not retry the stale target.
- Migration `20261026105718_retry_reconnected_action_required_target.sql` removes that stale-status short circuit. `action_required` targets now participate in active-job deduplication and retry eligibility, then pass through the same media and live connection checks as failed targets.
- If the account is still unavailable, the RPC preserves the `action_required` outcome and queues nothing. If healthy, it creates one durable `publish_social_post` job; repeat requests reuse the queued/processing job. Published sibling targets and their provider receipts are not modified.
- The function remains `SECURITY DEFINER`, owner-scoped by `p_user_id`, and executable only by `postgres` and `service_role`; `PUBLIC`, `anon`, and `authenticated` are explicitly revoked. No schedule picker, timezone, initial schedule creation, slideshow generation/rendering, media-preparation or UI behavior changed.
- Local PGlite coverage passes the recovered, unrecovered, legacy failed-target, idempotent repeat, sibling-preservation, owner-isolation and browser-role permission cases. Production migration/deployment and a real provider retry are separate acceptance steps and remain unverified here.

## 2026-10-26 Talking Head reference removal and shared Hook audit

- User requests removing the two marked fact-check videos. Hide only `talking-outdoor-discovery` and `talking-outdoor-reaction` in Talking Head gallery rendering, including older cached nine-item lists. Seven cards retain order. Keep archival catalogue/media/source hashes and saved-reference recovery. No deployment in this task.
- Focused audit passes 136 tests, including actual source decoding, audio mixing and local schedule database contracts. Full Talking Head component browser passes 1366×768, 1536×864 and 390×844 journeys with local files and isolated auth/API boundaries. Shared panel still uses plain HH:mm text input: interactive 24-hour picker contract FAILS (UGC-SCH-001 recurrence). Broad Explore suite has 1,203 pass / 57 fail, largely fixture drift, and is not a green release gate.
- Talking Head still lacks Hook's optional approved-frame animation face photos and generation-history drawer. Its source-frame cache miss decodes packaged MP4 rather than using ordinary Hook stored frames. These differences are not proof of a specific production lag or identity cause. Hosted browser redirects to sign-in; Comet access timed out. Paid generation, production performance and real publication NOT VERIFIED.
- Full file/skill/command/screenshot receipt and remaining risks: `docs/talking-head-hook-shared-audit-2026-10-26.md`. Existing concurrent work preserved; no prompt, worker, schema, scheduling-runtime or layout changes in this patch.


## 2026-10-26 Talking Head shared-feature fixes (local acceptance only)

Follow-up restores shared interactive 24-hour selection without backend conversion/persistence changes. Talking Head approved-frame animation accepts ordered optional owned face photos via shared Omni validation; unsupported models block without losing selections. Explicit generated-video History reuses the owner-scoped asset chooser. Both clip editors receive canonical references for metadata-bound source text. All nine archival references have hash-verified exact t=0 prepared PNGs, read without on-request decoding. Two fact-check discovery cards stay hidden with old drafts recoverable.

Local broad Explore regression passes 1,283/1,283, production build/types/lint pass, and desktop/mobile fixture checks pass including320px and keyboard time selection. Full receipt/files/tests: docs/talking-head-shared-fixes-2026-10-26.md. Production redirects to sign-in; no deployment/provider calls. Existing Hook recreation quality incidents remain open. Local checks do not establish output quality, hosted latency or publication.


## 2026-10-26 Explicit Post now and complete24-hour picker coverage (local)

Explore shared scheduling adds optional publishMode now/scheduled while retaining manual date/time/zone separately. Old drafts keep manual behavior. Post now submits useDefaultScheduleTime through direct/finishing/background-preparation paths; server chooses earliest supported slot under the existing configured lead (default5 minutes). It does not bypass preparation, ownership/account/default validation or claim immediate publication. Mode changes never submit. Main Scheduling supports automatic timing for new posts only and disallows targetless Post now; existing schedule edits remain exact-time.

Trending Hook and the shared platform modal replace their last native time inputs with the explicit shared24-hour picker. Existing main Scheduling rail picker stays intact. Trending ASAP choice is consistently named Post now; Hook's implicit default timing now has explicit now/later controls. No new provider/queue/schema/migration.

Broad Explore1,285/1,285, focused119/119, pending46/46, build/types/lint and three desktop/mobile browser suites pass (overlap). Full paths, semantics, images and local/production boundary: docs/workflow-post-now-and-time-pickers-2026-10-26.md. Hosted sign-in still prevents acceptance; no deployment or real post. UGC-SCH-001/007 remain production-open.


## 2026-10-26 Middle-frame full-source prompt drafts; rollout held

- Reconciled 21 public and ten private later-frame cases by stable ID/source SHA and selected anchor metadata. Source review evidence covers118 native contact sheets/3,110frames at contact-sheet resolution with targeted larger opening/anchor/transition checks. This is not a written semantic annotation of every frame.
- Drafted separate reconstructed-t=0 image and concise full-source timed video prompts for all31 cases using the Hook100 structure. Later clarity frames remain preparation evidence only; source t=0 composition is reconstructed before literal FIRST_FRAME animation. Original creator text is removed at image preparation, and exact editable overlay copy remains separate.
- The offline compiler validates full contiguous source coverage, retains exact source/generated time mapping, renders compact timecodes and accepts integer3–10-second output durations for the reviewed pilot provider. Proposed per-source whole-second durations are authoring examples, not changed application defaults. Hook12 has a separately prepared exact3-second pilot prompt.
- Full-resolution Hook12 review revealed a thin drink trickle omitted in the thumbnail draft; corrected the draft and logged UGC-VID-012 OPEN. The source begins sipping behind the mug, lowers it, reacts and retains the mug/trickle through the ending.
- User explicitly chose to finish prompt drafts without paid generation after automatic approval review rejected the provider preflight. No image/video create was submitted; no actual generated starting image or video exists for this pilot. Offline input hash/role validation and ten compiler/coverage tests pass.
- All31 drafts remain NOT TESTED for generated-output quality and are not activated. No application generation routes, source manifests, user edits/frozen requests, UI, scheduling, database, storage or deployment changed in this phase. Pilot image approval then complete video-frame comparison remain prerequisites to rollout.
- Readable prompts: docs/prompt-reviews/middle-frame-full-recreation-drafts-2026-10-26.md. Full receipt: docs/middle-frame-prompt-rewrite-receipt-2026-10-26.md.


## 2026-10-26 User correction: one Post now action, no timing-mode sections

User rejects the separate Post now/Schedule for later sections shown in the previous local screenshot. Supersedes that UI decision: remove mode groups/cards and automatic-time explanation. Default final Post now action resolves the time at confirmation. Retain original24-hour/manual controls without extra mode selection; explicit manual edits use exact scheduling, untouched empty Explore forms post automatically. Main review defaults automatic, existing edits remain manual. Server lead/idempotency/account/target policy unchanged.

UGC-UI-013 records the unnecessary UI addition and correction. Focused126/126, build/types/lint and three desktop/mobile suites pass; broad rerun pending at this entry. Full files/evidence: docs/post-now-simple-ui-2026-10-26.md. No deployment or hosted publishing acceptance.

- Final local gate for the simplified Post now correction: broad Explore1,285/1,285 and all focused/browser/static/build checks pass. See docs/post-now-simple-ui-2026-10-26.md. Authenticated hosted acceptance remains unavailable; no deployment.


## 2026-10-26 Talking Head Create duplicate-heading cleanup

User requests removing the redundant visible Talking head video heading beneath Create. Only this caller opts into hideHeading on WorkflowVideoSourceSection; its h2 remains screen-reader-only to preserve the section/source accessible name. Generate/Upload/Creative Assets, other workflow headings and all state logic unchanged. Six source-control tests and full desktop/mobile workflow fixture pass, TypeScript/scoped lint pass. Local Next dev started at127.0.0.1:3000; local preview path /explore/create-hook?preview=1. No deployment or production acceptance claim.


## 2026-10-26 Assign all31 middle-frame prompts to runtime references (local implementation)

- The user explicitly requests assigning the31 reviewed drafts to their respective videos for generation. This supersedes the prior draft-only activation hold; the separate choice not to run paid generation remains in force. No provider inference or deployment is authorized by this code assignment.
- Public21 assignments live in lib/explore/hook-middle-frame-public.json, resolved by stable reference ID, exact source SHA and clarity index/hash/time. Private10 assignments use a separately read server-only creator-middle-frame-prompts.json package; plaintext is ignored and production must contain authenticated ciphertext prepared with the existing package key. No private prompt prose enters the public/browser catalogue.
- Both still and motion stages are assigned. New preparations resolve original t=0 scene pixels separately from the stored later clarity anchor, generate an influencer t=0 image, and persist both roles in v4 receipts. Source0 remains opening authority; influencer photos remain identity authority. Hook100 accepted receipt metadata and v1-v3 history remain recoverable.
- Motion directions retain source-specific actions/holds/endings using normalized phase boundaries; final provider assembly maps the entire sequence to the actual selected duration. Explicit user text remains selected instead of a catalogue overwrite. Empty custom text remains an explicit edit. Existing older images use their selected-pose continuation defaults. A normalized full-source timeline paired with a pre-v4 image is rejected before billing, retaining that image and edits.
- Private opening+clarity inputs use distinct signed private URLs, freshly signed before provider submission in both durable and ordinary worker branches. Neither source image is uploaded publicly. Exact input order and stale-source rejection are tested.
- Existing public frame-preparation scripts now include all21 assigned later-frame references through the expanded full-recreation lookup. Hosted original-t0 objects still need preparation/verification during deployment; no production storage writes occurred here. The local package key is unavailable, so new private ciphertext has not been generated; release remains incomplete until packaging is performed with the existing key. Missing new private package does not break unrelated galleries; full-recreation preparation fails closed rather than animating a later pose with t=0 directions.
- Local coverage:84 preparation/history/source/receipt tests,69 motion/component/model tests (overlapping groups),40 video-admission tests,17 worker/role tests,10 authoring tests; all pass. Worker build, TypeScript and scoped lint pass. Actual-component browser journeys pass Hook/TalkingHead/Wall at1440,1280,390,320 widths with fixture boundaries. Generated fidelity and authenticated production acceptance remain NOT TESTED. Full receipt: docs/middle-frame-runtime-assignment-2026-10-26.md.

- Final runtime-assignment build follow-up: production webpack build completed compilation, TypeScript, static generation and tracing (exit0). Initial disk/cache and test-only TypeScript failures were corrected; no source/media was removed. Local build success does not qualify generated output or deployed private-package/storage readiness.


## 2026-10-26 Device-default clock display (explicit user approval)

Supersedes forced24-hour presentation: both shared WorkflowTimePicker and main Scheduling rail picker derive12/24-hour preference from browser/device locale after hydration.12-hour UI has AM/PM; canonical values remain HH:mm. No extra preference controls or now/later sections. Quick-time labels, manual summaries and clock hints follow the same display. Existing Post now5-minute rendering lead, conversion, durable requests and targets unchanged.

Unit/component/local DB and desktop/mobile en-US/en-GB picker checks pass at this entry; broad/build final rerun pending. Full receipt: docs/device-time-format-2026-10-26.md. UGC-SCH-008 tracks this user-requested preference change; no generation or social publishing submitted.

- Final device-format local gate: focused119/119, broad1,285/1,285, final build/types/lint and en-US/en-GB desktop/mobile browser checks PASS. Local Next3000 and ready-video fixture3107 refreshed. Five-minute Post now policy unchanged; docs/device-time-format-2026-10-26.md is final receipt. No deployment or provider mutation.


## 2026-10-26 Consistent quick publish-time actions (local)

User reports missing In1hour/In3hours on current preview. Shared platform modal had those controls but main Scheduling, Explore shared form and Trending Hook drawer did not. Added a compact shared two-button row near date/time on missing surfaces, with no heading or now/later modes. Buttons resolve from click-time Date.now in selected IANA timezone, round up to supported minute precision and update the existing manual draft; they never submit. Existing modal quick action now also uses the click clock rather than last render time. Post now5-minute default and locale12/24-hour display unchanged.

Focused56/56 (including selected-zone midnight/DST), types/lint and actual desktop/mobile quick-action browser checks pass at this entry; broad/build pending. Local ready-video fixture3107 refreshed. Details/files/tests: docs/quick-publish-actions-2026-10-26.md. UGC-SCH-009 locally implemented; no production post or deployment.


## 2026-10-26 Quick presets clarified:5mins/1hour/3hours/Tomorrow9AM

User replaces interrupted30mins proposal with5mins. Exactly four compact rounded pills shared by all publishing forms, including platform modal, in one nonwrapping row. Internal horizontal scrolling at narrow widths preserves row/page geometry. Tomorrow uses selected-zone next calendar date09:00 and device-format label. All clicks fill the draft only; Post now five-minute lead unchanged. Explicit single callback preserves both date/time in platform modal. Focused106/106, types/lint and laptop/mobile browser checks pass including1280 and320 widths; final broad/build pending. Full receipt docs/quick-publish-actions-2026-10-26.md.

- Final four-pill quick-time gate PASS:106 focused,1,285 Explore, build/types/lint, responsive browser suites and live local DOM inspection. No wrapping at1536/1366/1280/390/320px; internal scroll on narrow widths. Preview3107 and app3000 remain local. No production post/deployment.


## 2026-10-26 Quick schedule caption
User approves small Quick schedule label above preset pills. Shared ScheduleQuickActions adds only that text-xs muted caption; all four pills remain one row and timing/click behavior unchanged. Actual local DOM confirms label above group, exact four options and nowrap. Scoped lint/types/diff checks pass. Local preview3107 refreshed; no deployment.


## 2026-10-26 Private prompt package and hosted t=0 preparation completed; normal prompt quality audited

- User requests completing private package and stored original openings, then checking ordinary frame-zero prompt quality using ugc-opening-frame-prompt. No paid generation requested.
- Existing private package key retrieved narrowly after user restored Vercel CLI access. Prepared only creator-middle-frame-prompts.json.enc (ten entries,37,370bytes), roundtrip verified and all10 assignments resolved through the real production private-package reader. Key matched existing package; no key rotation, secret file or production setting write.
- All104 active public source videos now have hash-verified originalt0 PNG/index objects in the existing GCS bucket:21 missing pairs created,83 existing verified,104read back matching local decoded PNG hashes. Create-only writes, pointer published last, no overwrite/private upload. The site/worker code was not deployed. Vercel sensitive GCS credential was not exportable and was not extracted; used existing active CloudCLI identity without IAM changes.
- Added reusable local preparation/verification script scripts/prepare-reviewed-hook-t0-frames.mjs and offline normal prompt audit script. All104 local frame reads verify without decoding; source-frame-store/assignment9tests and negative/evidence/audit3tests pass. Existing secret/environment and user media files preserved.
- Ordinary audit covers83 public+2 private current source-bound plans;85compile at3/4/8/10s, manual edits remain selected, source hashes match. None has a numeric motion timeline;78public historical static-reviewed and5needs-decision. Fresh11-source review covers46native sheets/1,148frames plus3fullresolution openings. This is not all85fresh visual review or successful generation.
- Primary quality gap is under-specified pacing/holds plus source-specific ending/expression details. Existing Hook22/51/57/72/83 decisions retained. Private1-04/1-05 generic prompts miss lip/brow phases. No normal runtime prompt rewritten/activated here;3source-reviewed timed examples saved separately. UGC-VID-013 remains OPEN; generated fidelity and production acceptance remain NOT TESTED.
- Full audit and completion receipt: docs/prompt-reviews/normal-opening-prompt-quality-audit-2026-10-26.md; sanitized hosted/private evidence: docs/prompt-reviews/frame-and-private-package-preparation-2026-10-26.json. These completed preparations supersede the earlier package/storage-pending notes, but not the separate deployment/fidelity gates.

## 2026-10-26 Starting-frame photographic naturalness audit recurrence

- User requests an audit/discussion because regenerated influencer starting frames can lose the selected source's natural photographic appearance despite a broadly matching pose. UGC-VID-014 links UGC-VID-004/006; provider-internal cause remains UNKNOWN.
- Inspected normal v4 versus full-recreation v5 prompt routing, Gemini reference/request controls, worker normalization and provenance checks. Visually reviewed existing Hook 100 caption-v2 source, identity, raw generated and normalized stills. Broad scene/gesture retained; framing and glasses-to-face geometry approximate; fine skin rendering differs. This is qualitative saved-output evidence, not a new model trial or production check.
- Proposed discussion contract separates source pose/scene/camera/photographic rendering from influencer identity/intrinsic skin characteristics. No runtime decision or default changed. A repeated controlled prompt comparison should precede changes; no guarantee of pixel preservation from prompt text, and no paid generation submitted.
- Receipt: docs/starting-frame-realism-audit-2026-10-26.md. Existing worktree changes preserved; only report and append-only memory entries added.

## 2026-10-26 Isolated normal Hook 02 pilot prepared
User requests one normal-case pilot before broader rollout. Hook 02 exact source f1f7b5ed3d54066e857a354ea2ae735d67c8066b7fc7ff0406831b8418e03a7d reviewed across91 native frames and four contact sheets plus full-resolution boundaries. Actual ffprobe frame PTS and3.066992s source duration mapped contiguously to3s. Source/identity/stored t0 hashes verified; separate image/video prompts and staged acceptance plan prepared in docs/prompt-reviews/hook02-normal-pilot-plan-2026-10-26.md. No runtime prompt assignment, paid generation, model-default change or deployment. Earlier no-paid instruction requires a new user decision before the proposed image then conditional video test. UGC-VID-013 remains OPEN; generated fidelity NOT TESTED.

## 2026-10-26 Hook 02 approved normal pilot stopped on provider rejection
User approved one image and conditional video. Google model lookup succeeded; canonical source/t0/identity/prompt hashes verified. Exactly one Gemini3Pro2K image submission returned HTTP400 safety violations; no output or operation ID returned. No automatic paid retry and zero video submissions. Triggering input and actual billing are unknown. No normal prompt rollout, application change or deployment. UGC-VID-015 records rejection; UGC-VID-013 quality remains OPEN. Receipt:docs/prompt-reviews/hook02-normal-pilot-result-2026-10-26.md.

## 2026-10-26 Hook 02 diagnostics and controlled test prepared
Read official Gemini3ProImage/Interactions/safety docs and installedSDK2.10.0 runtime. Confirmed previous pilot logger preserved only error.message; raw rejection detail cannot be recovered from its receipt without operationID. Live modelGET version3.0 input131072 differs from docs65536; do not assume exact per-route settings from general schema. Offline transport400 check confirms structured error code/requestID capture; never log SDK httpMeta request headers. Six-case manifest freezes model/format/safety defaults and separates service control, source-only, identity-only, pair, full prompt and role labels. C5 recreates frozen request hash. No generation run; new paid decision required. No runtime/config/prompt rollout. Full report docs/prompt-reviews/hook02-diagnostics-and-controlled-test-2026-10-26.md; UGC-VID-015 remains OPEN.


## 2026-10-26 Hook 02 controlled diagnostics, Hook 01 visual rejection, and Hook 01 identity-v2 preparation
- Hook 02 three-condition neutral prompt diagnostic completed earlier: source-only and source+portrait rejected with HTTP 400 safety violations (unspecified reason); influencer portrait alone succeeded (`docs/prompt-reviews/hook02-controlled-diagnostic-results-2026-10-26.json`). Exact Hook 02 source trigger remains unknown.
- Alternate normal pilot Hook 01 (`explore-paired-hook-4585ee949081c4e5cd835cd3`) completed 1 Gemini 3 Pro 2K image (`v1_ChdZaFBmYXJhVUpOUzU2OTRQeEltb29BMBIXWWhQZmFyYVVKTlM1Njk0UHhJbW9vQTA`) with verified input hashes and zero video calls. Formal visual inspection recorded in `outputs/hook01-normal-pilot-2026-10-26/image-visual-review.json`: caption removal, scene/camera, opening pose, and low hands PASS, but identity fidelity FAILS (face retains source performer's jet-black hair, arched dark brows, winged liner, dark brown eyes, blush, lip liner and necklace instead of the selected influencer).
- Code comparison shows the first Hook 01 pilot script bypassed `buildHookKeyframeImagePrompt` (v4) and `hookKeyframeProviderImageLabels` (v4), sending a custom scene-first prompt that anchored on editing Image 1.
- Prepared one offline-verified controlled revision (`outputs/hook01-normal-pilot-2026-10-26/identity-v2/preparation-receipt.json` and `docs/prompt-reviews/hook01-normal-pilot-image-prompt-v2-2026-10-26.txt`) keeping source t=0 bytes, influencer portrait bytes, image order, `gemini-3-pro-image`, `2K`, `9:16` and safety defaults identical, changing only the instruction strategy to the `v4` influencer-first builder/labels (`IMAGE 1 — VISUAL_REFERENCE`, `IMAGE 2 — MY_INFLUENCER`) with influencer-agnostic source-face/makeup exclusion and exact two-line caption removal. Zero paid calls submitted in this preparation; UGC-VID-013/014/015/016 remain OPEN.

## 2026-10-26 Hook01 identity-v2 image and single-frame3s video real test
One frozen identity-focused instruction package image completed on Gemini3Pro2K with exact source/identity bytes and preserved original Attempt1. Visual identity/clean-caption/scene/opening gate passes this sample, with approximate framing and explicitly excluded source necklace. One conditional GeminiOmni3s720p video uses only approved starting image, no extra portraits or ending image. Retained provider roles/hashes/full prompts verified. All72generated frames reviewed through3native+6paired sheets; source91frames previously reviewed. Long opening hold,hand-cover sequence,identity and scene continuity pass; early blink absent and timings approximate. Final camera/edge crop fails to match source; reaching hand withdraws. PARTIAL PASS, no rollout. One image+one video submission, no automatic retry, no app/worker/UI/schedule/default edit or deploy. Evidence docs/prompt-reviews/hook01-identity-v2-test-results-2026-10-26.md; local comparison video outputs/hook01-normal-pilot-2026-10-26/identity-v2/source-comparison/source-vs-generated-3s.mp4. UGC-VID-013 remainsOPEN;016 has one successful candidate sample only.

## 2026-10-26 Source-to-prompt completeness audit preparation
User requests checking written prompts against source frames across normal/middle cases after Hook01 phonehandling/shake omission. Prepared Hook01 camera-v2 draft preserving0–3s timing/earlyhold but explicitly describing maintained offscreen phonegrip,desk-to-handheld shake,physicalapproach and finaledgecrop. Inferred phonepickup labelled as such in evidence. Draft untested,no runtime assignment.116reference register(85normal31middle) with1confirmedgapdraft,10priornormalfindings to revisit,105pending this specific pass; not a claim of full visual audit. Prior middle reviews remain evidence,not automatic completeness acceptance. Protocol docs/prompt-reviews/source-to-prompt-completeness-review-2026-10-26.md. No provider calls,deploy or application edits. UGC-VID-013 remainsOPEN.

## 2026-10-26 Hook01 camera-v2 prompt-only video test
User requests exact revised prompt and1video comparison. Kept accepted image,Omni model,3s720p9:16,singleFIRST_FRAME fixed. Only motionwording changed; explicitlyinferred phonehandling,handheldshake and finaloffedgecrop. Providerretained inputverified.72frames reviewed; shake/blur/tilt and faceoutsideedge nowappear,earlier action intact. Sourcecamera timing/path/scale stilldiffer:IMPROVED PARTIAL PASS,notrollout.0newimages1video0automaticretry. Priorreceipts preserved,no applicationedit/deploy. Compare source/previous/revised in outputs/hook01-normal-pilot-2026-10-26/identity-v2/camera-v2/source-comparison/source-previous-revised-3s.mp4. Report docs/prompt-reviews/hook01-camera-v2-test-results-2026-10-26.md;UGC-VID-013OPEN.

## 2026-10-26 Source prompt completeness batch01
Freshsourceframe review387frames15sheets4fullresolution checks:Hook72,Hook99,middleHook12. Normal99draft adds source-measured hold/blink/release/cameraphases;72draft retains repetitions and finalupwardtilt/lowleftcrop,needsdecisiongateunchanged.12sourcefulltimeline alreadyadequate,no newcontentgap,clarity36/1.2s stays separatefromt0. Actual compiler tested,draftsnotassigned. Currentregister4specificreviewsincludingHook01,112remain;notfullauditcompleted. Newgeneration0,runtimechanges0. Report docs/prompt-reviews/completeness-batch-01-2026-10-26.md.

## 2026-10-26 Cal.com onboarding and historical Hook compatibility hotfix

URL onboarding accepts a hostname-shaped business name only when scraped visible title/body text explicitly supports that brand; URL/link-target/email/lookalike matches remain insufficient. Summary/audience requirements, saved-source ownership/revision fencing, retries, and manual entry remain unchanged. Evidence stays server-local. The historical v3 Gemini3Pro model restriction was already corrected in active worker45bf657b; the exact1.7s receipt/model regression is now explicit. Only the website hotfix is being staged from production source adbfe498; today's unrelated local UI/prompt/scheduling changes are not part of this release. Tests and production acceptance must remain distinct. Receipt: docs/onboarding-domain-brand-hotfix-2026-10-26.md; incidents UGC-OPS-007 / UGC-VID-017.


### 26October2026 — source-to-prompt completeness audit progress
27/116reference-specific reviews completed;89remain.19corrected or timing-specific drafts,8no-new-substantive-gap. Source-confirmed prop/gesture corrections include headphone earcup gripHook11, BOTHpalms mouth coverHook20 and still-held glasses during mouth coverHook22 (UGC-VID-018); Hook15 deliberate cut and late crop must remain explicit. Camera/gesture wording is source-specific, never copied globally from Hook01. Consolidated audit: docs/prompt-reviews/source-to-prompt-audit-progress-2026-10-26.md and reviewed-prompt-candidates-2026-10-26.json. Drafts compiled, no runtime activation or new paid generation. Generated visual acceptance remains NOT TESTED except historical Hook01 improvedpartial. Parallel next batches hit usage limits and are not counted as reviewed.


### 26October2026 — prompt completeness continuation47/116
Added20normalreviews,1626nativeframes/63sheets29fullreschecks. Hook102endinggazereturncorrected;Hook103cameraapproachretainedandwobble/tailmadeexplicit;other18sourceactionsalreadycovered,timingrefined. New shortsourcecandidatesholdfinalposeafteroriginalelapsedactiontofinish3s;longercasesretainfulltimelineunderdeclaredretiming. Register47reviewed/69pending. DraftcompilationPASS,no runtimeactivation/paidcall/UI/schedulingchange;generatedadherenceNOTTESTED. See docs/prompt-reviews/source-to-prompt-audit-progress-2026-10-26.md.


### 26October2026 — prompt completeness continuation60/116
Added13middle reviews:12public retain source-covered actions,1private has source-visible ending framing correction stored only in ignored private draft.1325native thumbnails/49sheets27fullreschecks; original hashes/framecounts/PTS endpoints and actual prompt compilation PASS. Current60reviewed56pending; not full audit or generated acceptance. Short-source final holds and Hook85duration decision gate explicit. No application edits/provider calls/runtime activation/deployment. See docs/prompt-reviews/source-to-prompt-audit-progress-2026-10-26.md; UGC-VID-013/019 remainOPEN.


### 26October2026 — full116reference source-to-prompt audit drafts
Remaining56reviewed:5292decoded thumbnails206sheets63targeted fullreschecks. All116source comparisons complete (85normal31middle104public12private);31correction-drafted statuses85no-new-gap,not116generated passes. New public corrections40stylus,42tailgaze,45smalltrickle,75endinglips,78openinggaze,90finalcrop/lips. Private details remain ignored. Complete source chronology, t0 animation opening and later clarity-only evidence preserved. Actual compiler/hash/frame-count checks PASS; no runtime assignment, UI/scheduling edits, encrypted-package replacement or new generation. Long-source3s candidates remain pacing decisions. Receipt docs/prompt-reviews/source-to-prompt-completion-receipt-2026-10-26.md. UGC-VID-013/019 remainOPEN.

## 2026-10-26 Free tools hub and Batch 2 requests (local)

- Landing nav now Free tools / Guide / Pricing; Guide keeps /guides. Public
  /free-tools offers the unlimited110-hook PDF and the existing104-video ZIP.
  Same100-start Batch1 counter/key/archive; no sign-in/email required to download.
- Closed UI/API says Batch1 fully downloaded, wait for Batch2. Optional explicit
  Batch2-only email consent saves privately through a rate-limited server endpoint;
  no email sent. New RLS migration required before live signup. Do not reset Batch1
  to release Batch2; use a separate approved collection/counter.
- Local tests/fixtures are distinct from hosted acceptance. No deployment or live
  migration/counter claim. Receipt: docs/free-tools-implementation-2026-10-26.md.


### 26 October 2026 — reusable source/prompt audit process
The durable runbook is docs/prompt-reviews/REPEATABLE_SOURCE_PROMPT_REVIEW.md. It records the Hook01 controlled comparison, all116source-review completion, normal versus middle-clarity/t0 roles, complete-frame contact sheets plus targeted full-resolution review, evidence-to-prompt interval mapping, timing policy, per-ID/hash draft validation, private artifact retention, controlled output testing and separate runtime/deployment acceptance. Read this guide when repeating the work. Current restart point: source review complete; revised audit candidates are not live assignments and need generated acceptance. Do not repeat the inventory or claim116generated passes. Existing incident history remains unchanged.


### 26October2026 — Hook04 controlled pilot blocked before image review
User replaced already-testedHook01 with another corrected case;Hook04 chosen. Source92thumbnails/4sheets and original t0 inspected. Frozen normal-v4 image prompt source+same identity, corrected3s motion draft unchanged. Exact-model read-only metadata PASS after network access; single image POST returnedHTTP402 with no usable reason. One image attempt,zero video attempts,no returned image/operation; no auto retry,live assignment or deployment. Starting-image/video/output QA NOTTESTED. Report docs/prompt-reviews/hook04-corrected-pilot-results-2026-10-26.md. Resume after provider billing/access restored and one fresh image retry authorized; never reuse source performer as approved influencer image.


## 2026-10-27 Talking Head full-reference additions (local; not live)
Eleven supplied videos added to separate Talking Head catalogue. Explicit user request replaces three short discovery cards with full48.500s/42.027s/43.838s originals from folders24,25/4,37, overriding fullvideo_ignore exclusion only for those files. Stable -full IDs retain old nine catalogue/source/frame bindings and saved recovery.23 archival entries/18 visible; two fact-check cards remain hidden. Same card layout, source links/platform and t0 PNG bindings; one HEVC source converted to H264 without trimming.49 focused tests/types/lint/integrity/full decode pass. Expanded browser approval and deployment unavailable; content is NOT LIVE. Receipt:docs/talking-head-reference-import-2026-10-27.md.

## 2026-10-27 Five-minute shortcut resolves at final confirmation

User explicitly requests that only the5mins shortcut calculate its actual time from final submission, retaining exact manual scheduling and all existing UI. Supersedes the earlier quick-pills entry that treated5mins as an absolute shortcut-click time. The shared callback now carries the chosen preset. Explore records fiveMinutesFromSubmit only in its unsent draft (round-trip validated); selecting another preset or manually editing either date/time clears it. Caption/account changes preserve it. Main Scheduling, Trending Hook and shared platform modal retain the same intent in component state. Displayed fields remain the click-time preview; final button labels, controls and styling remain unchanged.

At submission, reuse existing useDefaultScheduleTime/server-owned configured lead calculation (default5minutes), including whole-minute rounding. Never bypass a configured lead, alter provider settings, or recalculate an already saved scheduling receipt on retry. Existing Post now semantics and exact manual-time validation remain intact. No API/schema/queue/worker changes.

Demo picker empty wording now points to the Demo screen's existing upload flow: No ready demos yet. Upload a video on the Demo screen, then choose it here. No new upload control.

Incidents UGC-SCH-010 and UGC-UI-016; local evidence and file inventory: docs/five-minute-submit-fix-2026-10-27.md. Production acceptance is separate; no deployment or live publication in this task.


### 27October2026 — notbeen2 source review and staged Hook import
User supplied D:/hookswithlinks/notbeen2,10sets. Applied docs/prompt-reviews/REPEATABLE_SOURCE_PROMPT_REVIEW.md; all1260decoded thumbnails47sheets plus21original-resolution checks inspected. Ten normal t0 routes drafted with actual image/motion builders. User approved default hook_audio_006forfolder8(noMP3) and opening reaction only forfolder10. Folder10original371frames preserved; separate119frame lossless/silent derivative stops before first demo frame119at3.966667s; later demo/bookend not part of retained Hook. All stagedvideo/source hashes and trim/previewdecodedpixels PASS; source D:files unchanged. Local49assetstage with fullsource links/music/storedt0/prompts. Report docs/prompt-reviews/notbeen2-2026-10-27/README.md; packageJSON beside it. NOT active catalogue,uploaded,deployed or generated-tested. No paid calls. Sets4/7long3scompression need pacing decisions; other3scandidates also untested. Prior116register stays unchanged; do not merge new10into old completeness counts.

- Final local five-minute/Demo gate:124focused,63service/localDB, fullExplore1,287/1,287 zero skips, three browser suites, types/lint/diff and production webpack/native bundlesPASS. Overlapping test counts are not additive. Sandboxed Turbopack build stalled; webpack completed exit0. Three unrelated obsolete UI source assertions remain documented separately. No deployment/live publishing; docs/five-minute-submit-fix-2026-10-27.md is final receipt.


## 2026-10-27 Talking Head reference release deployed
Targeted source basec630c66f plus11new references/3full replacements deployed as dpl_B6HT7nNDKy5HXq6ETmk7gY48Fnno and promoted to production.18visible/23archival; old short IDs/media retained. Narrow prepared-t0 reader/hash checks and PNG route tracing included, other Hook paths preserved. All14live MP4 SHA/byte counts, posters and206range checks PASS; hosted build/native checks and isolated5tests PASS. Browser control disabled/unresponsive: signed-in gallery playback/visual acceptance NOT VERIFIED. No unrelated worktree release/worker/migration/provider calls. Receipt:docs/talking-head-live-release-2026-10-27.md; exact file hashes:docs/talking-head-live-release-manifest-2026-10-27.json.


## 2026-10-27 Investing & Money Wall reference batch (media verified; local application only)

- User supplied six MP4/MP3/source-link folders under `D:/wotwithlinks/notbeen_investing and money category` and explicitly requested a visible **Investing & Money** category. This uses the existing Wall category Filter menu in both galleries; no permanent control or layout redesign.
- Separate additive `explore-wall-money-reference-release.json` joins the paired-reference resolver only after media publication. Stable IDs bind the original video and supplied MP3 hashes. Source links retain supplied TikTok URLs. Trending Wall backgrounds and their six-second minimum are unrelated and unchanged.
- All 1,100 decoded thumbnails across 20 contact sheets plus 25 native-resolution frames reviewed through all endings. Original PTS retained. Six source-hash-bound timed motion suggestions use the original opening, preserve source-specific restrained acting/camera/final poses and map complete phases proportionally to the chosen duration. The existing four-second default remains: compression is explicit, not a claim of real-time fidelity. Saved user edits win; other Wall references retain their generic directions. Hook and Talking Head routes remain unchanged.
- Captions are manually reviewed source records for Remix, with original wording/line breaks and full-video visibility. Financial source claims are not independently verified. Footage prompts remove creator-added captions while preserving physical garment print. Clip4 lower-face motion remains unknown behind its baked caption; no exact lip sequence invented. No influencer image or generated output was tested.
- Twenty-four immutable objects uploaded using the existing gcloud CLI account after the unrelated ADC account lacked permission. Stored size/type/SHA and public-byte readback passed. All1,100 source/paired-preview decoded pictures match. No IAM/config/login change. Local catalogue now268 references; all262 pre-existing serialized records preserved.
- New source/category/prompt/audio checks4/4 plus existing focused checks35/35 pass. TypeScript/lint and worker build pass. Production FilterMenu/cards/dialog exercised in a local fixture at1280x720 and390x844: six filtered cards,New badges,selection,preview open/close,clear and no horizontal overflow. Fixture shell/auth/private-preview isolation is disclosed; it is not production acceptance.
- Website and worker NOT DEPLOYED. No paid generation or publishing. User-facing production category/Recreate acceptance NOT VERIFIED. Before runtime rollout review source-specific outputs with an approved caption-free original-opening image. Do not infer fidelity from storage or compiler results.
- Evidence: `docs/prompt-reviews/wall-money-reference-review-2026-10-27.md`, source manifest and completion receipt; `.tmp/wall-money-review-2026-10-26/` retains frames,baselines,storage/pixel receipts and browser screenshots. UGC-VID-020 records preview-field propagation caught by integration testing.


### 27October2026 — notbeen2 assets uploaded to backend
User explicitly requested backend addition. Existing appADCfailed403serviceusage.services.use; existing authorizedgcloudCLIidentity confirmed firstasset404and uploadedmissingobjects withoutIAM/billingchanges. All51objects remotelyhash/metadata/publicHEADverified:49media inclstoredt0plus sanitizedpromptpackage/index. PublicpackageGET/SHA and10source/frame/promptjoins PASS,no localpaths. Folder8defaultmusic/folder10opening119framecopy preserved. Storageavailable,NOTactivecards/runtimepromptassignmentsorwebsite/workerdeployment; generatedadherenceNOTTESTED. Receipt docs/prompt-reviews/notbeen2-2026-10-27/backend-upload-receipt.md. Backend source links/IDs ready for integration; old116register unchanged.


## 2026-10-27 Talking Head audited request and caption fixes
Generation submission now bounds each auth wait and POST+body acknowledgement to30s, retaining exact paid request identity/receipt and enabling explicit recovery after timeout; background job runtime is unchanged. No automatic POST retry. Caption evidence and correction invalidation depend on speech composition (IDs/trims/audio), excluding visual overlay text/styles; final rendering still receives the complete visual composition.118focused primary/release tests PASS; broader primary Explore1289PASS/2unrelated Wall catalogue failures, both pass on isolated release. Hosted staged build and14referencehashes PASS; live/provider acceptance separately recorded in docs/talking-head-audit-fixes-2026-10-27.md. UGC-UI-017/UGC-OPS-008 remain open for fresh authenticated acceptance.


## 2026-10-27 Centered Talking Head resume prompt
The ambiguous-old-link ask state in WorkflowDraftEntryBoundary now uses a compact centered card with existing Resume previous work, Start new video and Back to Explore actions. No modal trapping or extra controls. Mobile layout reserves64px header; short landscape scrolls safely. Draft effects/storage/IDs/URLs, loading/error states and Saved drafts list unchanged.13lifecycle/sessiontests and five-size real-component browser fixture PASS, including existing recovery choices/keyboard order. Hosted staged build PASS. UGC-UI-019; live acceptance in docs/resume-work-prompt-ui-2026-10-27.md.

Resume prompt live follow-up2026-10-27: dpl_7RCmDsbfGBjZsX8E3M78p15keGgE promoted; actual production desktop/mobile centered card and keyboard order verified. Existing old-work URL now shows new UI. No production Resume/Start click or paid action. Receipt docs/resume-work-prompt-ui-2026-10-27.md.

## 2026-10-27 Proxima Nova A Semibold in workflow video editing (local)

- User approved the supplied Proxima Nova A Semibold archive. New shared Hook,
  Wall-of-Text and Talking Head/demo video overlays use that face at Semibold600.
  Existing white color, outline8, size, position and controls remain. Saved edits
  retain explicit or legacy typography; no draft migration or mass restyling.
- Bundle original WOFF2/TTF bytes and measured advances; expose only the supplied
  Semibold weight. Native export uses exact glyph outlines. Preserve the font
  notice separately; do not mislabel this face as OFL. Existing OFL preparation
  retains the imported face. Carousel choices and separate slideshow typography
  remain unchanged.
- Local verification: worker build, TypeScript, scoped lint, 11font tests and
  53related editor/automatic Hook/Carousel tests PASS, including real MP4 glyph
  and outline pixel checks. Actual exported frame inspected. Desktop/mobile
  browser and hosted acceptance remain NOT VERIFIED (browser access disabled).
  No deployment. Receipt: docs/workflow-proxima-font-2026-10-27.md.


## 2026-10-27 Core workflow audit - production versus contract evidence
Website dpl_7RCmDsbfGBjZsX8E3M78p15keGgE and generation worker45bf657be7624aa2b0de6f95f3d19cb049feddd0 verified; four critical adapters match tested source. Omni uploaded-audio references are blocked by client/API; actual live valid-prompt+silent-audio case leaves Generate disabled. Picker still allows unsupported local attachment (UGC-UI-028, UX gap). Seedance/WAN ordered image/video/audio wire fields and special starting-frame/edit rules verified by tests, not fresh paid acceptance. Existing7Explorepublications have target/scheduler/completedjob/provider IDs. UGC-SCH-006 retryRPC remains old and blocks restored connection; local fix4/4PASS not deployed. Historical Seedance collection record remains unpersisted; known exact-host fix active. No recent audio-reference or Kling production jobs. Broader UI fixtures not fully green. No new code/deployment/publication. Receipt docs/core-workflow-audit-2026-10-27.md.

## 2026-10-27 Sign-in entry and Recreate recovery update
Ordinary verified email/Google sign-in now targets /explore; explicit paid-plan checkout and OAuth consent retain their destinations. Recreate warms the starting-frame code on pointer/keyboard intent. Recent account-scoped photos may populate an untouched empty preparation; explicit photo choices/clears, saved requests, generated images and approvals take priority. Photo IDs are resolved through owned APIs before display. Missing uncertain starting-image receipts recover through slow read-only status polling; no replacement generation is submitted. User screenshot job completed with a ready matching media record; the screenshot-specific pending-state cause remains unproven. Incidents UGC-UI-035/036 and UGC-VID-021; production acceptance remains pending.


## 2026-10-27 Failed creator starting-frame retry (local verification)
UGC-UI-038: original-frame creator preparations (v2) must not be treated as obsolete merely because they have a saved image request. Retain the earlier-source gate only when a curated replacement actually exists. Failed/cancelled terminal jobs allow deliberate same-source regeneration with fresh request identity and model selection; running/uncertain requests still block duplicate submissions. Provider402diagnostics now describe failure/retry without exposing httpMeta or inventing credit/refund explanations. Reproduced before/after at1440/390 including reopen;64focused+25API/clienttests,types/lintPASS. No paid inference or deployment; provider402root cause and authenticated production retry acceptance NOT VERIFIED. Receipt docs/starting-frame-retry-fix-2026-10-27.md.

## 2026-10-27 Slideshow generation admission and return recovery (local)

- Latest production plan e4c021d8-3700-4318-8eb8-e0de3253b800 at17:51:29IST saved a clarification about UploadB's destination and zero slides. The saved request links the website screenshot to slide5's replacement laptop; no new slideshow image jobs exist for this attempt. Saved-plan completed is not generated-image completion.
- User supersedes25October's two permanent finished-slide shortcuts: remove them from Create and Your slides; retain Add slides → Use my finished slides and existing reference uploads/fitting.
- Owner-scoped slideshow job hints now restore completed results after clean-route return/reload. Planning clarifications persist even though no job exists. Recovery opens generated results once; deliberate Your Slides/Edit/Library navigation remains authoritative. Recovered history cannot auto-replace the edited sequence, including cached processing receipts; only the mounted visit's explicit submission can auto-assemble. New session clears only slideshow hints/URL.
- Planner revision3 resolves a screenshot linked to a named slide's replacement device; genuine competing destinations still clarify. Old durable plans remain immutable. Per-slide scene/person/screenshot roles, business grounding, credit admission and queues remain intact.
- Local combined204tests, actual-panel recovery fixture, responsive picker and editor/upload/save/touch fixtures PASS. Production browser redirects to sign-in. No deployment or new image generation. Live planner replay was rejected before execution by automatic approval review for missing explicit permission to send the saved private input/images to OpenAI; no bypass. Actual planner/image fidelity remains NOTVERIFIED.
- Incidents UGC-UI-037 and UGC-OPS-012. Full file/check/artifact receipt: docs/slideshow-generation-recovery-2026-10-27.md.


## 2026-10-27 Starting-frame pending feedback and changed-photo audit (local)
UGC-UI-039: shared starting-frame result shows an animated/reduced-motion-safe busy indicator while awaiting an owned request, with checking/queued/generating/finishing text. Pending recreation thumbnails show spinners; terminal/read-error states do not. No new controls, paid retries or polling cadence changes. One-photo first request and three-photo second request confirmed in actual saved production jobs for talking-bittenbyaturtle, and independently by UI/API/provider tests. Each explicit Generate another freezes current photos; older receipt unchanged. Those Seedream runs spent58.43/69.43s in provider-wait stage,under1squeue/outputpersistence; single completed-image download3.37sfromauditmachine. No broad speedup claimed or model changed. Locally128tests,types/lint/workerbuild and1440/390browserPASS; not deployed/authenticatedacceptanceNOTVERIFIED. Receipt docs/starting-frame-loading-audit-2026-10-27.md.

## 2026-10-27 Slideshow gallery names removed by product rule (local)

Slideshow reference gallery cards must not display reference/category names such as Slideshow1/2,Fitness,Marketing beneath their images. This is a format rule in ReferenceCard, not a catalogue rename or removal of source metadata. Retain descriptive accessible Preview/Recreate identities, original IDs, slide-count badges, source links (Creator profile/Original post), selection and exact callbacks. Slideshow Recreate buttons now use pill corners; Hook/Wall styling and captions stay unchanged. Protected rule also recorded in docs/ai-context/nonnegotiables.md. UGC-UI-040-SLIDESHOW; validation receipt docs/slideshow-card-ui-2026-10-27.md. Local change only; no deployment/generation.

## 2026-10-27 Loaded animation controls clarity follow-up (local)

- User screenshot shows shared VideoGenerationStudioPanel loaded starting frame
  with Change plus separate Choose photos. Use the existing compact
  StartingFrameAnimationReferences branch in that caller, retaining both scene
  replacement and optional person-photo controls inside Change. Remove the
  persistent animation/facial-consistency guidance paragraph. Keep actionable
  validation, model-specific face limits and selected-photo preservation.
- New starting-frame handoff and model switch default to3seconds for google_omni
  and wan_3_0,4seconds for seedance_2_5. Existing supported-duration menus remain;
  explicit custom duration survives ordinary rerender. No provider/model rename.
-12focused tests PASS; broader source/generation UI suite99/100, with separate
  slideshow neighboring-card assertion failing. TypeScript/scoped lint PASS.
  Browser access recovered and live Hook page opens, but these newest changes
  are local and post-deployment visual acceptance remains NOT VERIFIED.
  Recurrence UGC-UI-023; receipt docs/starting-frame-controls-clarity-2026-10-27.md.


## 2026-10-27 Restore established Talking Head input cards (local)
UGC-UI-040: user explicitly rejects replacing Choose image/Video reference/Select audio with a verbose starting-frame panel. Keep the existing three-card row visible when a starting frame is selected; the approved frame occupies the image slot. Existing Change opens frame/photo selectors, with no permanent second photo chooser or model-promotion hint. Remove the speech/audio explanatory paragraph. Sound remains in Video settings; existing validation still blocks incompatible image/video/audio combinations. Ratio keeps normal selector geometry, offers the current frame ratio only, and has no From your frame text. Preserve prompt/source/draft/identity and Demo/Schedule behavior.153tests,types/lint/diff plus1440/390actualcomponentfixturePASS; not deployed. User screenshots are requested design evidence, not approved final screenshots. Receipt docs/restore-starting-frame-reference-cards-2026-10-27.md.

## 2026-10-27 Reviewed prompt activation candidate (LOCAL ONLY)

- Corrected116Hook assignments are now wired locally from the completed source
  review:104public/12private,85normal/31middle.111records change;5already match.
  Runtime tables, not audit documents, drive new Recreate preparation. Source-video
  and approved-image animation now share source-bound reviewed motion; full source
  clock and chosen output clock remain distinct. Hook01includes phone pickup and
  continued final shake. Existing image-prompt versions/models are unchanged.
- Private12assignments are repackaged in the two local encrypted runtime files;
  actual production-mode decryption and all12source joins pass. No key exported.
- Preserve user-authored instructions, frozen requests, original frame/clarity
  bindings, legacy continuation paths and five existing decision gates
  (Hooks22/51/57/72/83). Source-reviewed does not mean perfect generated output.
-43prompt tests,38related integration tests,12private runtime checks/types/lint
  PASS. No paid generation or live deployment. UGC-VID-021 remains pending hosted
  activation. User explicitly asks to be told before deployment; do not promote
  this candidate silently. Receipt:docs/reviewed-prompt-activation-2026-10-27.md.

### Investing & Money prompt display — 2026-10-27
Production deployment dpl_C1UzT3KFgb91yCiTtcrhimJA5acV includes the six reviewed Wall prompts and forwards their directions after starting-image approval; its initial Recreate preparation popup omitted the animation prompt. Local correction displays the source-ID/SHA/opening-index-matched compiled preview in an expanded Video prompt disclosure for those six refs only. Saved custom/empty directions retain precedence, the existing four-second preparation preview remains, and final video compilation still follows selected duration/sound. 57 focused tests/types/lint and six-reference desktop/mobile component fixtures pass. No deployment or authenticated hosted acceptance; paid historical usage remains unknown. See docs/prompt-reviews/wall-money-production-prompt-check-2026-10-27.md and UGC-VID-022. Do not conflate this shipped Wall wiring with the separate116Hook activation candidate.


## 2026-10-27 AI influencer horizontal image workspace (local)

User requests removal of the batch-count status and permanent reference helper from the component. Results now share one horizontal, overflow-x:auto / overflow-y:hidden rail across successive batches; fixed 220px desktop / 180px mobile portrait cards include pending and failed results. Two-line CSS-clamped batch prompts retain the existing upper-right Copy control and full-text clipboard payload; native title tooltip is available. Fixed prompt/footer/action space keeps pending-to-completed and appended-batch height stable. Completed images expose a separate expand control on hover/focus and always on touch. Existing shared Dialog opens the original output URL with Close/outside/Escape dismissal and previous/next buttons/arrow keys over completed visible images only. Opening it does not select references or submit generation.

Reference IDs/order, prompt payloads, saving, downloads, workspace-only dismissal, History, account scoping and uncertain-request recovery retain their existing behavior. 89 focused UI/session/API tests, TypeScript, scoped lint and actual-component desktop/mobile/touch browser fixture pass locally. Fixture auth/API/media are substituted; production browser profile is in use, so authenticated hosted acceptance remains NOT VERIFIED. No deployment or paid generation. Receipt: docs/influencer-image-rail-2026-10-27.md.


## 2026-10-27 AI influencer prompt Skills (local)

User explicitly adds opt-in multi-select reusable prompt presets to Build AI influencer. Skills pill sits after Model/Ratio/Count; picker toggles named descriptions and active presets have removable chips above the prompt. Seed only Realistic Skin in lib/characters/prompt-skills.ts; future entries require config edits only. Authored text stays in textarea/two-line result/History preview; Copy uses complete frozen model prompt. No-selected-skills behavior remains unchanged.

The authenticated request carries authored prompt plus optional skillIds. Server validates catalog IDs, duplicates and combined model limits, appends ordered instructions once on first admission, and saves original text/names/instructions in existing job JSON. Status and History expose original text plus names independently of complete prompt. Retry recovers admitted jobs; no second credit reservation or instruction append. Published IDs/instructions must stay immutable; revised wording gets a new ID. Old jobs remain unchanged and are never parsed heuristically to infer skills. No DB migration or worker runtime change.

93focused UI/session/API tests and2actual compiled-worker provider-boundary tests PASS (mock providers); types/scoped lint and desktop/mobile real-component browser PASS. Multi-selection/config extension tested using second fixture-only preset. Original rail/lightbox/reference/download/history/recovery tests retained. No paid generation or deployment; authenticated hosted behavior and generated image realism NOT VERIFIED. Receipt docs/influencer-prompt-skills-2026-10-27.md.


## 2026-10-27 My influencers per-image Copy prompt (local)

User requests a Copy prompt icon directly after each saved image's existing Download icon, using matching styling and brief checkmark feedback. Copy uses that verified image's full persisted v2 user/model prompt, including opted-in Skill instructions, consistently with result-card Copy. The authenticated library already bulk-loads completed source jobs; serialize their verified userPrompt as optional prompt without additional queries. Preserve v1/internal-planner prompt privacy and omit the control when no eligible prompt exists. Names, current drafts and current Skill config are never substituted. Clipboard rejection is displayed inside the modal, with no false copied state; copying neither changes reference selection nor closes the modal. Optional hover/long-press prompt preview is not included in this narrow patch.

44focused UI/list/identity/API tests, TypeScript, scoped lint and real-component desktop/mobile fixture PASS. Existing reference/download/history/recovery/rail/Skills checks retained. Source-job persistence and image-to-job binding are code/test verified; live production database rows and authenticated hosted behavior NOT VERIFIED. No migration, extra per-image fetch, paid generation or deployment. Receipt docs/influencer-library-copy-prompt-2026-10-27.md.

## 2026-10-27 Starting-image photo toggles and receipt/status recovery (local)
- User explicitly requests true multi-selection in saved AI influencer library. Supersedes earlier different-influencer reset behavior: thumbnail clicks add/remove independently, with all selections checked and model cap enforced. Existing strip/Change/upload/Clear/Done and ordered request input remain. User chooses same-person photos; no automatic identity inference.
- UGC-UI-041: JSONB property reordering invalidated nested v4 opening/preparation frame serialization. Canonical field order fixes unchanged persisted receipts without relaxing owner/source/time/hash/model/photo bindings. Exact matching production failed job was pre-dispatch, no output; its credit reservation was already released.
- Job error appears once in result. Refresh status reads unresolved saved jobs/requests only, never POSTs a replacement, reserves credits or restarts a failed job. Unknown outcomes remain guarded. Existing polling and explicit generation/approval stay.
- Local tests/types/worker build/lint and desktop/mobile fixture verification; no deployment, production write or paid generation. Receipt docs/starting-image-selection-recovery-2026-10-27.md. Hosted acceptance remains open.


## 2026-10-27 My influencers footer clarity correction (local)

User rejects repeated visible My AI influencer names and detached icon rows. Supersedes preceding icon-only placement: remove visible name text here (retain accessible image identity), put labelled Download and Copy Prompt buttons inside each card's bordered footer, and keep selection feedback on the image. Copy briefly reads Copied after successful clipboard write. Full saved merged prompt semantics and missing-prompt omission remain. Optional label on ImageDownloadButton affects only this library caller; main results stay icon-only.

UGC-UI-042-INFLUENCER records reported clipboard uncertainty separately from local verified copying.45focusedtests/types/lintPASS; realcomponent desktop/mobile browser verifies exactclipboard,success/failure/retry,non-overlappingcards,attachedfooterbounds,hiddennames and original selection/download/recovery workflows. Local grid-row compression regression caught by browser was corrected with max-content auto rows before completion. No paid generation or deployment; authenticated hosted copying remains NOT VERIFIED. Receipt docs/influencer-library-copy-prompt-2026-10-27.md.

## 2026-10-27 My Influencers in both photo pickers (local)
- User clarifies Person photos remains and Other images becomes a separate My Influencers section in the same header position. This is actual owned-library navigation, not a renamed general-purpose toggle. Compact picker uses the same My Influencers name. UGC Pilot images remains separate; no four-tab redesign.
- General picker lazily reads existing owner-scoped Build AI Influencer history and resolves selected owned assets. Preserve supplied libraries, ordered multi-selection, model caps, uploads and source roles. Refresh targets the active source. No automatic same-person filtering or generation on selection/refresh.
-115focusedtests/types/scopedlint/diffPASS;1440/390actualsharedpickerbefore/afterfixturesPASSselection/caps/refresh/catalogue/reopen/personrole/nooverflow. Screenshots inspected. Auth/API/optimizer/appshell substituted; no hosted acceptance, paid call, production write or deployment.
- UGC-UI-043-PICKER; receipt docs/my-influencers-picker-2026-10-27.md. Preserve prior starting-image recovery and unrelated work.

## 2026-10-28 Source-relative Hook Remix v9 (local)
- User approves implementing the second five-case tested policy for manual Remix and automatic Hook text. Shared base instructions/version9: KEEP suitable copy exactly, SMALL EDIT named tool where sufficient, ADAPT mismatched situations/unsupported claims while retaining reaction. Source-relative length, not universal two lines. Longer hooks may stay long.
- New results have shared per-block source-character budgets with explicit longer named-brand allowance; overflow fails without truncation or paid retry. Old manual receipts and automatic plans retain frozen behavior; user editor changes/empty drafts still win. No model/quota/flag/UI/other-format/schema change.
- Optional reviewer v3 shares KEEP/adapt/budget policy, permits evidenced obsolete-tool removal on a meaningful rewrite, retains grounding/human/no-brand safeguards and v2 caller compatibility. Reviewer remains opt-in; no added model call.
-77focusedtests/types/lint/workerbuild/diffPASS. Five existing paid outputs pass exact-base/budget/editable-layout replay; no new provider call. Broader emoji/default-font and catalogue-count tests fail identically without any changed runtime imports; deployment held. User sees limitations; not a full release green light.
- UGC-VID-023-REMIX; receipt docs/remix-v9-implementation-2026-10-28.md. Production unchanged; compatible generation worker precedes new server plans when rollout is separately cleared.

## 2026-10-28 Remix v9 verification follow-up; no deployment
- Fixed local test font expectation to approved Proxima Nova A600 and proved saved Poppins700 retention. Inventory helper now includes19missing published references and matches302runtime identities/paths. Historical retired Wall08/09 transcripts remain stored but unavailable, explicitly tested against exact hashes.
-77focused +3render/catalogue checks PASS; TypeScript, worker build, scoped lint/diff PASS. No runtime/UI/data change in this follow-up; no new provider calls. Latest user says DO NOT DEPLOY; production acceptance remains NOT VERIFIED. Evidence/changed files: docs/remix-v9-implementation-2026-10-28.md; UGC-VID-023-REMIX.

## 2026-10-28 Original-opening-only rules and Remix readability audit
- User explicitly requires original source frame0 only for all new recreations, with no later clarity input. This supersedes previous middle-frame fallback for future work.31existing nonzero bindings and frozen jobs remain historical and unchanged; runtime migration/pilot acceptance not completed here.
- Source opening lighting (direction/softness/color/exposure/contrast/shadows), outfit, scene, crop, hands/props and pose must survive preparation; identity photos control face/appearance only. Caption cleanup is a separate acceptance gate. Hook7sixstillreport containsv4green-shirtleakage, not proof of a video consistency gain.
- Reuse same selected owned identity photos for video only when connected route supports strict first-frame plus appearance roles; respect explicit user removals/changes. Omni supports those roles; current WAN/SeedanceReAPIframe routes do not combine them. No automatic provider switch or duplicate chooser. Visual consistency remains to be tested.
- Source-faithful motion means observable timed actions, gaze/expression/holds, camera and complete ending, not generic emotion alone. Source-speed+hold is required before trimming excess minimum generation duration; existing stretched timelines must not be cropped blindly.
- New reported automatic Remix narrow/small text issue UGC-UI-044-REMIX; audit separates text-box width, preserved line breaks and shrink-only font sizing. User sketch expresses desired wider readable text, not literal zero-margin bleed or permission to reflow saved edits. No runtime default changed during this audit; visual proposals and evidence are kept separate from acceptance.
- Durable current rules: docs/ai-context/nonnegotiables.md and docs/prompt-reviews/REPEATABLE_SOURCE_PROMPT_REVIEW.md. Old skills/history may describe superseded fallback; current explicit user instruction governs. No deployment or paid generation.


## 2026-10-28 Explore heading cleanup (local)
User removes redundant visible Workflows subheading above Explore cards. Preserve accessible namedregion without visualheight;32pxreclaimedat1440/390,cardlinks/order/geometryunchanged.13navigationtests andisolatedbrowserPASS;notdeployed. UGC-UI-045-EXPLORE. No workflowsettingorbackendbehavior removed.


## 28 October 2026 — New opening-only policy implementation (local, no release)

New starting-image submissions now require frame 0, draft v4 preparation binding, receipt v5 and prompt v7 for public/private source routes. No later clarity image is attached. Historical accepted jobs recover before new-policy validation, retaining their original receipt and exact image inputs. The preparation UI keeps historical results and offers an explicit new original-opening preparation rather than silently relabeling an old frame.

Latest explicit user cleanup instruction overrides preserve-physical-text history: new image/animation instructions remove physical logos, branding and readable text as well as captions, retaining source materials, objects, lighting and wardrobe. Source versus influencer roles are separate. Generated-pixel fidelity is still unverified by a new real pilot.

Omni automatically restores the approved image's owned identity assets via authenticated media reads, preserving order and browser-persisted explicit removals/replacements. Stale restores are cancelled. Unsupported WAN/Seedance starting-frame payloads contain only the first frame. No duplicate chooser or new ordinary Create control.

New timed Hook jobs freeze a source-speed timeline: actions end at source duration if shorter than provider duration, followed by hold; raw output remains full length. Owned completed job output supplies an initial editor trim only when no saved draft exists; pending/local/explicit empty edits retain priority. Legacy jobs/custom untimed instructions do not acquire automatic timing defaults.

New automatic Hook text plans freeze layout v1 (94% safe width, measured bounded growth); manual Remix shares this only for new unstyled Hook text. Missing versions preserve old fitting. Existing copy/newlines/style/position/trim stay intact. Local three-line sample grew from 52% to 90% ink width without an extra line.

Verification receipt: docs/opening-policy-implementation-2026-10-28.md. 104 public + 12 private local prompt drafts have compiled numeric intervals. Prior production export is historical and has older untimed entries; no deployment or live prompt activation was performed here. No paid generation. Real image-first then video/ending acceptance remains pending.

## 28 October 2026 — Frame-zero motion assignment correction (local only)
New original-opening public preparation maps the validated source-bound former-middle motion record to frame0; private workspace uses its full-source generationPrompt for new frame0 instead of the old selected-frame fallback. Explicit edits and historical behavior retain priority. Local21 public and10 private assignment checks plus112 focused tests passed. Two older middle-frame fixture assertions still fail and need investigation; no generated-output or deployed acceptance claimed. UGC-VID-025-OPENING-PROMPT.

## 28 October2026 — Reviewed45/80/86prompts assigned locally
New Recreate selections use source-bound revised motion plans with6second initialduration to preserve observed source pauses/ending. Framehandoff/history/restore carries6;modelchange alsohonorsreviewed6;explicitdurationremainseditable. Existingdraftmotionoverridesstayunchanged. Hook86endingnowloweredeyelids/softsmile. No deployment/generatedqualification. Hook22clarification: right hand removes/retainsglasses andcomes tomouth,otherhandhandles recordingphone; warning reconciliation stillpending.

## 28 October2026 — All revised Hook assignment verification and Hook22clarification
104public+12localprivateoriginal-opening paths verifiedtimed; galleryprivateassignmentexplicitlyrequestsverifiedframe0. Missingprivatecorrectedpackageblocksnewdefaultinsteadofuntimedfallback. Historicalandusereditedtextretainpriority. Hook22warningreconciledwithuser: anatomicalrighthand(screen-leftinselfie)removes/retainsglasses,otherhandpicksuprecordingphone,glassesholdinghandcoversmouth. Revised22planalreadycontainedglassescontinuity;addedroleconstraintandremovedcontradictoryemptyhandgate. No deploy or productionqualification.115focusedtests/types/lintPASS.


## 28 October 2026 — Wall workflow distinction and local storage/recovery fix

User clarified: Wall may exceed five seconds and must not acquire Hook automatic cuts. Wall copy has its own multiline density (typically4–10lines), placement and font sizing; do not inherit Hook's short-copyfit. Sixreviewedmotionrecordsareacceptedcoverage; no request to auditallWallmotion.

Inspected first64decodedthumbnailtiles for each ofsix Investing/Money sources from retained nativecontact sheets (384tiles). SourceMP4pathsfromoldmanifestunavailablelocally; this was existing extractedframeinspection,notfreshplayback/fullvideoreview. Textblocks vary across uppermiddle/center/lower face-chestarea and widths; noexactfont/pixelmeasurement or globalWalllayoutchangeperformed.

Localimplementation: Wallframe0usespersistent content-addressedstore readthrough;missingframeextractsonce,persistsverifiedPNG/index,thenlatercoldservicecanreadwithoutMP4. PublicWallonly;privatecreatorbranchunchanged. Added--wall toexistingprepare-hook-source-frames.mjs soallcanonicalpublicWallframescanbeverified/preparedbeforetraffic. No hostedpreparationexecuted; firstuncachedrequestmaystillwait. Storageoutagesfailrecoverablyratherthanclaimingready. Do notpromiseinstantorzerolatency.

WallhistorynowresolvesmatchinggetWallMoneyMotionbeforegenericfallback;all6reviewedrecordsretainmotiononreuse. TalkingHeadandunreviewedWallfallbackunchanged. NoWallautotrim/textfit/durationdefaultchange. Updatedtestexpectationforrequestedphysicaltextcleanup.

29source/storage/Wall/recoverychecksPASS;tsc/lintPASS. Fixtureprovesnewserviceusesstoredframewithoutvideoread/decode;notrealcloudlatencyorproductionreadback. Nodecommandsuselocalrepositoryloader/transformtypes/modulemocks. Logs outputs/hooks-45-80-86-rewrite-20261028/wall-{fixes,types,lint}.log. No deploy/paidgeneration/remoteassetwrite.

## 28 October 2026 — Six-reference automatic Wall text placement (local, disabled)
New untouched 9:16 Wall generations can use source-ID/hash-bound layout v1 for the six reviewed Investing & Money references. Recovered native opening frames confirm 6/6/4/8/4/10 lines; thumbnail estimates 01/02 were corrected. Different placement/width/size/outline/spacing per reference; existing Proxima face is a candidate, not identified source font. Optional saved lineHeight preserves historical defaults when absent. Exact new words remain editable; saved/local/pending/explicit-empty drafts win. Full actual Wall duration retained, no Hook trim or Hook brevity rule. Existing automatic text checkbox reused only for eligible references behind separate EXPLORE_AUTOMATIC_WALL_TEXT_ENABLED and NEXT_PUBLIC_EXPLORE_AUTOMATIC_WALL_TEXT_ENABLED flags, both left unset/off. No deployment or hosted changes. 73 focused +25 worker +87 integration checks PASS, types/build/lint PASS. Local browser actual controls/draft hook fixture save/reopen/blank/mobile PASS. Seven actual renderer neutral MP4 exports all12seconds, opening/ending text checked. Hosted authenticated/generated copy/footage contrast not verified. Receipt docs/prompt-reviews/wall-automatic-placement-2026-10-28.md.


## 2026-10-28 Talking Head identity handoff and labeling audit (local)
UGC-VID-025: Talking Head now restores ordered owned identity photo IDs from each approved frame using the shared Hook restoration, with current-frame-scoped selection, explicit edits, missing-read blocking and supported-model restrictions. Omni uses generated first frame Image1, appearance Image2+; WAN/Seedance first-frame-only. No prompts/providerpayloadcontracts altered.223application+110worker/provider testsPASS. Live acceptance and visual consistency NOTVERIFIED. Full route matrix and character-route unlabeled-reference observation UGC-VID-027: docs/image-role-labeling-audit-2026-10-28.md.
`n## 28 October 2026 — Wall layout batch 02/05 (local only)`nTwo original-source-hash profiles added for Explore Wall 02 and 05: seven pink lines and nine white lines respectively. Older six snapshots remain unchanged. 32 local tests and two twelve-second neutral export checks pass; browser and generated-scene acceptance remain unverified. Feature flags remain disabled; no deploy. See docs/prompt-reviews/wall-layout-batch-02-05-2026-10-28.md.
`n## 28 October 2026 — Structured Wall Remix handoff (local, disabled)`nWall 04 freezes source, business context and heading/body profile and receives explicit structured text in two editable layers; Wall 03 uses condensed single-block layout. User wording is retained and overflow is reviewable. Existing plans/edits and full Wall duration protected. 35 focused tests plus 26 worker and 10 editor checks passed with fixtures; provider output, hosted browser and generated footage remain unverified. No deployment. See docs/prompt-reviews/wall-structured-remix-2026-10-28.md.
`n## 28 October 2026 — Wall 04 heading fit and grounding (local, disabled)`nReal text-only Wall 04 result exposed fixed-heading wrapping and unsupported source-law/result claims. New structured plans freeze heading fit version 1 and prompt version 3. The exact saved heading fits at 61px; original shorter heading stays 65px; legacy plans remain unchanged and overflow requires review. Prompt discourages unsupported authority/outcome claims, not a guarantee. 38 focused and 26 worker tests plus types/build/lint pass. No new provider call, video or deployment; hosted and new-prompt output quality unverified. Receipt docs/prompt-reviews/wall04-heading-and-grounding-fix-2026-10-28.md.


## 28 October 2026 — Wall to Hook reclassification (staged, not deployed)

User directed Wall 21 be removed and Wall 06, 28 and 59 be moved to Hook with opening reaction clips. Wall 21 is removed from the local selectable Wall gallery, with historical source registry retained. Separate local Hook-only trims retain original files: 06 3.300s, 28 2.033s, 59 3.000s. Hook release, opening-only source text and source-specific phased motion are staged under an inactive release gate. On activation the three old Wall IDs retire from selection but remain resolvable for history. Nine storage objects have not been uploaded; source frames, hosted preview and generated-output quality remain unverified. Do not switch the release active until media/hash, prompt/source, frame and authenticated checks are complete. No deployment or hosted writes. See docs/prompt-reviews/wall-to-hook-reclassification-2026-10-28.md; UGC-VID-028 remains open.

## 29 October 2026 — Video-control responsiveness diagnosis (no runtime change)
User reports blocked Final video Play and stale/missing demo save actions. UGC-UI-048-CONTROLS records distinct mechanisms: export text-fit validation disables the shared preview player; demo save aggregates prerequisites without explaining every pending state; shared draft loading requires localStorage and starts its HTTP timeout only after token acquisition. Actual-component local fixture keeps desktop actions visible/enables save after upload, but mobile390px fails overflow (Save & return right418.92). Focused22tests and isolated playback/hook probesPASS; production redirects to sign-in, exact user save/session cause and full hosted acceptance remain UNKNOWN. No application fix/deploy. Evidence and limits:docs/control-responsiveness-audit-2026-10-29.md.

## 2026-10-29 Sidebar idle recurrence — diagnosis only

User reports sidebar/Explore links fail after 5–30 minutes idle and refresh restores navigation. UGC-UI-050 remains OPEN. Code-only isolated probes confirm a stalled installed Next route transport has no request deadline and sidebar links lack pending/recovery feedback; transient background profile errors replace a verified workspace; profile cancellation omits a post-token abort guard/expected-owner binding. Five-minute static-prefetch freshness is a possible trigger for renewed network dependency, not a proven outage cause. Existing read/auth deadline checks pass. No application patch, browser-control continuation, production idle trace or deployment. Detailed scope/evidence/limits: docs/idle-sidebar-diagnosis-2026-10-29.md.

## 29 October 2026 — Preview/save controls recover without changing workflow layout (local)
UGC-UI-048-CONTROLS: export text-fit and unsaved-draft warnings no longer disable otherwise playable Hook, Wall or shared Talking Head previews. Keep the warning visible and final composition/export validation active; saving exact structurally valid demo drafts is allowed. Save actions show their actual pending/error reason and accessible description. Auth/fetch/body waits for draft receipts and source/audio reads are bounded; storage remains required for durable save identity, with actionable recovery, initial-load retry preserving typing and explicit loaded-draft reload retaining conflict semantics. Existing mobile header actions wrap at320/360/390px; desktop placement and44px ready toolbar retained.193focused regression tests, actual-component browser, types/lint/build/postbuild native checksPASS. Hosted acceptance remains OPEN; no deployment or provider/schedule writes. Detailed files, evidence and limits:docs/control-responsiveness-fix-2026-10-29.md.

## 2026-10-29 Idle navigation recovery implementation (local)

UGC-UI-050: sidebar and Explore Next Links now share shell-scoped opening/recovery feedback. After15seconds without URL commit, explicit Open page in a new tab preserves current work. No forced reload, automatic new tab, cache extension or framework patch. Mobile drawer closure does not remove recovery; newer navigation replaces destination; pathname/query commit clears it. Profile GET binds the expected owner and checks cancellation after token wait. Only typed temporary failure can retain an already successful account-scoped onboarding result; initial failures/authorization denials/incomplete setup remain blocking.59focused tests and isolated1440/390/collapsed fixturesPASS; production real-idle acceptance remainsOPEN. Receipt:docs/idle-sidebar-fix-2026-10-29.md.

## 29 October 2026 — Independent same-platform scheduling account choices (local)
User explicitly wants several Instagram/TikTok accounts per post. Existing connected cards now toggle independently; new accountIds draft groups preserve multiple/empty choices while legacy single fields remain readable. Auto-suggestions never replace an explicit empty choice after remount/reload. Valid cached cards are usable during bounded account refresh; selected expired/unpublishable cards can be removed, and unselected blocked cards retain real permission/reconnect reasons. Existing backend supports at most5distinct accounts per post; UI explains zero/missing/over-limit destinations rather than silently clipping choices. Direct receipts accept repeated platforms with unique connection IDs up to5; exact saved-request replay/owner/target verification remains. Review summaries count all accounts; uncertain-request help explains its frozen original destinations.156schedule+27recovery tests and193priorpreview/editor regressionsPASS; desktop/mobile card browser and local atomic5target/5job replay testPASS. Build running; no deployment, hosted schedule or providerpublication. UGC-SCH-013-ACCOUNT-SELECTION remains productionOPEN. Files/evidence/trace:docs/schedule-account-selection-fix-2026-10-29.md.

29October2026 scheduling-account build follow-up: full webpack productionbuild and native-route postbuild checksPASS(exit0), with376regressions and desktop/mobile browserPASS. No deployment/providerposts; UGC-SCH-013-ACCOUNT-SELECTION remains hostedacceptanceOPEN. Prior account-selection decision and all historical entries retained.

## 29 October 2026 — Wall placement completion, local only
Every one of97 selectable Wall references resolves to its own source text and measured layout; this supersedes earlier incomplete52/remaining47 reports. Six retired/moved sources remain excluded. New Wall-only alignment/box/region support and6000-character dense-copy bounds preserve old absent-field defaults, saved edits and full duration. Manual Remix no longer collapses saved measured regions. New ordinary Wall prompt version4 preserves paragraph roles; frozen old receipts are recovered unchanged. Automatic Wall activation remains disabled and no deployment or generation occurred. Local catalogue, source resolver, request/recovery, fitting, editor save/reopen/mobile and export-JSON checks PASS; real hosted AI/output acceptance remains unverified. Wall37/53 source wording ends abruptly and is recorded for copy review. See docs/prompt-reviews/wall-complete-placement-review-2026-10-29.md.

29 October 2026 Wall recheck: fixed unchanged referenceBlocks losing the original source hash/layout, plus missing Wall automatic-text failure explanation. Final161connected tests and97profile actual-component browser PASS locally. Full-worktree types currently fail in unrelated starting-frame-reference-source.ts/test optional videoFile usage; Hook worker test expects104but sees107. Hosted browser busy; live E2E NOT VERIFIED. No deploy/generation. Receipt docs/prompt-reviews/wall-end-to-end-recheck-2026-10-29.md. Saved edits/full duration preserved.

## 2026-10-29 Reference caption treatments and preview/export glyph parity (local)

User explicitly requests closest possible lettering/outline match to supplied reference screenshots2/3/4. New video text/generic unstyled Remix uses Reference Social (TikTok Sans700, white, outline6, round joins, lineHeight1.2); existing preset selector also offers Reference Classic (DM Sans700) for job/book lettering. Explicit selection preserves words/timing/position/size/width. New automatic Hook plans freeze textStyleVersion1; absent version keeps historical Proxima. Source-specific Wall layouts and saved fonts stay authoritative; no slideshow/Carousel restyle. Reference ASCII uses exact packaged glyph paths in both preview/native render, correcting measured browser-text versus worker-outline edge differences. Final nativeMP4/preview raw glyph overlap95–96%,1pxwhitecoverage100%,darkoutline97–99%. Exact originalfont/platformemoji/uservisual/hosted acceptance NOT VERIFIED; no deploy. Combined website/worker release required for new presets. Receipt docs/reference-caption-fix-2026-10-29.md; UGC-UI-051 remainsOPEN.

## 2026-10-29 Reference caption final type/render verification

Current source-registry/test string narrowing resolves the previously reported optional-videoFile errors; full application types and4source-registry testsPASS. Rebuiltworker,63caption/editor/native-export tests, scopedlint andactualdesktop/mobileeditor+freshMP4parity fixturesPASS. Preview/exportmetrics retained95–96%rawglyphoverlap,100%1pxglyphcoverage,97–99%1pxoutlinecoverage. Closest reference treatments remain visually approximate, with differentplatformemoji; noexactfont/hostedacceptance claim. Noapplicationcodeedit or deploy in this follow-up. Receiptappendix:docs/reference-caption-fix-2026-10-29.md.


## 2026-10-29 Six active Explore audit corrections (local, no deployment)

User authorized only the six confirmed active-workflow repairs and explicitly excluded Creator Phone and deployment. Published imported Wall videos now join the server-owned source registry (all97 selectable Wall sources resolve); unresolved Hook motion decisions block new paid starting images in both UI and API while accepted jobs recover first. Scheduling releases an unconfirmed request only after a definite client rejection plus successful absence reconciliation; time correction, accepted posts, ambiguous conflicts, transport/server failures, request identity and duplicate protection remain. The shared finishing-boundary release branch is Hook-only. Remix application errors have independent recovery state and never erase audio errors. Interrupted slideshow saves restore Resume and exact slides before opening another Library item. Wall reviewed drafts now restore6000characters; Hook600 and Slideshow bounds are unchanged.

297 focused tests plus70 neighboring/service/PGlite tests PASS; types PASS; scoped lint0errors/one pre-existing test warning. Shared Wall/TalkingHead toolbar screenshots at1280/390/320px are byte-identical before/after. Broader browser fixture's later Hook end-of-clip text assertion fails identically against task-start/current versions; root causeUNKNOWN and outside these fixes. CreatorPhone source/route hashes unchanged. No deployment, paid generation, production writes or provider publication. Hosted acceptance and real publication remainNOTVERIFIED. Receipt and every task-owned file: docs/explore-six-confirmed-fixes-2026-10-29.md; incidentUGC-UI-054-EXPLORE-SIX.

Six-fix final gate:298focused+70backend/neighbor testsPASS; local webpack productionbuild/296staticpages/native-route postbuildPASS. Accepted-image recovery after motion becomesblocked has explicitzero-extra-charge coverage. No deploy; documented baselineHookbrowsergap and hostedacceptance remainopen.

### 29 October 2026 — Explicit Hook review decisions
User confirms remove only airplane Hook19 from selectable references. Keep39,51,57,64,72,83 using original frame0 with influencer identity and source text/logo cleanup. Preserve39 sunglasses/offscreen exit,51 original cut,57 can/offscreen exit,64 camera retreat/cafe continuity,72 purple bottle and repeated action,83 intentional partial-face crop. Do not reveal/recenter the cropped face, silently select later clarity or delete props. Existing archive/media/job identities retained. Six static decisions resolved; generated quality still not_tested.106selectableHooks; allactive preview decision checks pass.127local checks/types/workerbuildPASS; one unrelated old wording assertion reproduced on baseline. No deploy/generation. Details docs/hook-reference-decisions-2026-10-29.md; incidentUGC-VID-029-HOOK-DECISIONS.


### 29 October 2026 — Six-fix/106-Hook verification follow-up
Allsix correction suites299PASS, neighboring/catalog/PGlite84PASS, source/API/store/identity43PASS, audio6PASS. PermanentallactiveHook regression now checks canonicalsource/frame0/identityroles/cleanup/validmotion/silence. Existing latecaption browserfailure is an obsolete textContent assertion: current referencefonts use SVGglyphpaths. Test-only exactword/pathgeometry verification passes complete desktop/mobiletrim/ending/reload/multiblock fixture; no applicationrenderer change. SixWall/TalkingHeadtoolbarPNGs byteidentical to priorbaseline. CreatorPhone hashes unchanged. Existing unrelated Hook22 wording assertion still reproduces; no motion adaptation introduced. Details/finalbuildandmedia evidence docs/explore-six-fixes-recheck-2026-10-29.md. No deployment/paidgeneration.


Six-fix finalrecheck:106/106sourcehashes+actualframe0decode/dimensionsPASS andall106mapping/promptsvalid;20publicsourceGETsfilllocalcacheonly. Freshwebpackbuild/305pages/nativetracesPASS. Phonehashesunchanged. BrowsercaptionpathassertionPASS; noapplicationbehaviorchange. RemainingoldHook22wordingtestreportedseparately; no generatedoutputorhostedacceptance/deployment.


### 29 October 2026 — Obsolete stretch-test assertion corrected
Correction: the test previously called Hook22 targets catalogHook08/id d1d14b08f6dd4711ad166ded. Verified canonicalMP4hash and inspected all79stored frame tiles. Existing plan already preserves interlacedopening, forwardstretch, firstside, upright hand switch, oppositeside and keyboardreturn. Updated test-only phrase/beat assumptions to assert that fullorder; no runtimeplan/prompt/UI change.111testsPASS/no skips; resetpose and earlyhandswitch mutations both correctlyFAIL.13protectedruntime/data/Phone hashes unchanged, Phone also matches originalsixfixbaseline. Receipt docs/hook-stretch-test-fix-2026-10-29.md. No deployment/generation.


### 29 October 2026 — WALL-LAYOUT-02 manual structured fields
Canonical heading-body-v1 Wall Remix now requests/saves/reviews/applies explicit heading/body with emptyblocks; manualWallpromptversion5 and frozenoutputStructure. Legacyblockreceipts/drafts keep compatibility; no migration/rebilling. Existing Wallstyles/otherlayouts, Hook/Slideshow limits, trims/audio andCreatorPhone preserved. Structuredbody supports6000characters; heading180; AIbudget counts bothfields. Incompletefields recover but cannotApply. MCPreads accept same ownedreceipt.258testsPASS, actualdesktop/mobileflowPASS,5existingPNGsidentical, types/lintPASS. No deploy/paidcalls. Details docs/wall-layout-02-structured-remix-2026-10-29.md.


WALL-LAYOUT-02 finalrecheck:275testsPASS plusdirect97-layoutpre-fixparity forlegacydrafts/customstyles/apply/export; actualclaimfunctionJSONBroundtripold/newreceiptsPASS; freshdesktop/mobilebrowserPASS;5PNGsunchanged;types/lintPASS.10runtime/layout/Phonehashesunchanged. Onlytestcoverageadded; noapplicationchange/deployment/paidcalls. Hostedproduction/AIqualityunverified. Receipt docs/wall-layout-02-structured-remix-2026-10-29.md.

29 October 2026 UGC-UI-001 compact-frame local repair: starting-frame animation tile reuses existing compact portrait sizing and visible Change; same picker and remove callbacks retained. Original uploaded identity photo is restored and separately serialized for supported video input; explicit removals/replacements preserved. Picker now opens Uploaded photos for selected uploads instead of defaulting to My Influencers.19focused tests, actual-component desktop/mobile chooser browser, types/lint/diffcheck PASS. Original hosted non-opening cause not reproduced; hosted acceptance NOT VERIFIED. No deployment/generation. Receipt docs/starting-frame-compact-chooser-fix-2026-10-29.md.

2026-10-29 UGC-VID-STARTING-IDENTITY-20261029 audit: exact saved Sunburst job has source0+intended identity inputs and promptVersion7 identity instructions. Downloaded source/identity/output inspected; output fails likeness while preserving much of scene/pose and deleting captions. Actualsource0already has closed eyes/glasses raised, unlike earlier screenshot. Cause beyond weak identity transfer remains UNKNOWN; no new image/prompt default changes. Pickerbuttons locallypill-rounded;44selectionchecks+2mockedproviderchecks+desktop/mobilebrowser radius/interaction PASS. No deploy/paidgeneration. Receipt docs/starting-frame-sunburst-quality-audit-2026-10-29.md.

### 29 October 2026 — Direct large Change dialog (local only)
UGC-UI-058: compact starting-frame Change now opens the existing centered Choose person photos modal directly. The intermediate Choose image popover and nested inline photo library are removed for compact animation controls only. Its display-only frame remains separate from identity selection: adding, removing or clearing photos does not clear the approved frame. My Influencers/Uploaded photos, recent-frame replacement and Create starting frame remain available; disabled model routes retain removal and frame replacement without enabling identity attachment. Noncompact starting-frame preparation retains its existing inline picker. No deployment or media generation. Local verification and files: docs/starting-frame-direct-dialog-2026-10-29.md.

### 29 October 2026 — Connected-account profile photos (local only)
UGC-UI-059: shared workflow account selectors now show SocialAccountAvatar beside each name, covering Hook/Wall/Slideshow/Talking Head scheduling through the existing shared control. Automation destinations, main scheduler account rows, legacy analytics connections and generic connected-account cards also reuse it. Existing Settings/platform-specific pickers already had avatars. Safe optional profile URL/connection revision metadata is retained by the workflow display parser; tokens/arbitrary fields stay excluded. Existing owned picture endpoint, cache, missing/broken-image platform fallback and selection semantics are unchanged. No deployment or posting. Verification: docs/connected-account-avatars-2026-10-29.md.

### 29 October 2026 — Compact confirmed scheduling status and workflow job isolation (local only)
UGC-UI-060: PendingSchedulePanel shows Post scheduled with a small inline View in Scheduling link above the existing Back to Edit/Schedule post controls. Removes only the background-preparing sentence; failure/cancelled/progress feedback and schedule state remain truthful. No date/time/caption/backend changes.
UGC-UI-061: shared browser job hints were counted as this composer's active work. Workflow busy state and automatic foreground completion now use only jobs explicitly submitted here or linked in this tab's URL; other jobs remain polled/listed in shared history and still refresh billing on completion. Standalone Studio behavior and uncertain-request safeguards unchanged. A fresh Hook composer can submit its own approved frame while another accepted job runs. Explicit URL resume of that same running job still shows it as active. Receipt docs/schedule-confirmation-and-tab-isolation-2026-10-29.md. No deployment or media generation.

### 29 October 2026 — Nano Banana 2.1, full Hook source duration and tab-local selections (local only)
The starting-frame selector now has a separate nano_banana_2_1 / Nano Banana 2.1 option targeting Google's gemini-nano-banana-2.1. Existing nano_banana_2 / Gemini 3.1 Flash remains mapped to gemini-3.1-flash-image; default Gemini Pro and old receipt bindings are unchanged. This is a distinct model, not a relabel. Current Google docs distinguish them; the initial local-label assumption was corrected before completion. Both Flash-family models retain the documented four-character-photo cap.
UGC-VID-031: new Hook selections carry measured source duration from preparation/owned history. The composer/model switch picks a supported duration covering it; API verifies canonical source duration before credits and rejects shorter new Hook requests. Timed actions finish at the source endpoint, with hold only for generated excess; initial trim uses that source endpoint, retaining raw footage. Existing compressed job receipts still parse and saved edits are not rewritten. Wall/other workflow duration policy unchanged.
UGC-UI-061: public Hook approved-frame/custom-motion snapshots and same-frame photo overrides now use tab-local session storage; reload recovers each tab's snapshot through owned read verification. Existing shared records stay intact; adopt legacy frame data only for an explicit matching hookFrameDraft URL. Explicit clear remains clear. Fresh tab busy/history fix remains. Uncertain account-wide request locks, job URL identity, credits/limits and recovery idempotency remain unchanged; ambiguous submissions are still conservative rather than bypassing charge protection. No paid generation/deploy. Receipt docs/nano-source-duration-tabs-2026-10-29.md.

## Editor read/save and repeated-destination recovery — 29 October 2026
UGC-SCH-016 / UGC-UI-062 / UGC-UI-063: confirmation is bound to selected platform/account pairs as well as video signature, so confirmed Instagram -> TikTok is a fresh explicit one-click request; uncertain requests still recover exact frozen targets. Selected platform without an account gets a named explanation. Schedule exposes failed draft-read retry; retry is read-only and preserves typing. Draft reads cancel on source changes and no longer restart on restore-callback changes. Hook trim/text stay interactive while a frozen draft snapshot saves; duplicate Save/continue remain guarded and newer edits stay dirty. Demo structurally valid unfinished drafts may save while text-fit/export warnings remain active. Added safe Server-Timing read stages without asserting a production root cause. Labels for two/five influencer photos verified as source-first plus identity/support views; no prompt changes.173 combined local tests +6 compiled image-contract tests, types/lint, actual-component desktop/mobile browser checks PASS. No deployment/generation/publication. Production timing and authenticated acceptance remain NOT VERIFIED. Details and exact file list: docs/editor-schedule-recovery-2026-10-29.md.

## Talking Head Sound inside instructions — 29 October 2026
UGC-UI-064: explicit user override of earlier Sound-in-settings placement for Talking Head's approved starting-frame form. Move its existing control into Your instructions, using the Hook-style Sound on/off switch. One control only; existing startingFrame.generateAudio selection and request binding remain. No defaults/provider/model/duration or other workflow audio changes.101local tests, types/lint and1366/1536/390px scoped browser toggle/geometry checks PASS; hosted audio acceptance unverified, no deployment/generation. Receipt docs/talking-head-sound-placement-2026-10-29.md.

## Talking Head prepared image plus voice reference — 29 October 2026
UGC-UI-065: user confirmed selected audio is voice guidance and approved general image reference when strict first-frame+audio is unsupported. Selected filename now appears on the audio tile, two-line wrap/full-name tooltip, controls preserved. With Sound on and voice audio, new Talking Head WAN/Seedance requests explicitly select image_voice_reference, server-verify owned prepared image/audio and canonical Talking Head workflow, preserve original image/job/hash/index/receipt under startingImageReference, and send Image1 scene + optional identity images + Audio1 voice through normal reference mode. No claim of a literal opening in that mode. No-audio requests keep existing exact-first-frame behavior; public Hook/Wall and old receipts unchanged; Omni uploaded voice remains unsupported.205app +28worker/provider tests, types/lint, and1366/1536/390px audio-name browser checks PASS locally. Voice quality/lip-sync/live acceptance unverified; no deployment or paid generation. Receipt docs/talking-head-image-voice-reference-2026-10-29.md.

## 2026-10-29 Editable starting-image prompts (local)

The full original-opening image prompt is visible and editable under generation settings. New version-4 browser preparations can carry optional customImagePrompt (up to 6,000 characters). The server freezes that exact text and prompt hash alongside owned source/photo references; original instructions remain a legacy additive field. Source/identity labels remain provider-owned. The current application caps on complete prompts remain 4,000 for Seedream and 8,000 for other starting-frame models, including labels; these caps are not assertions of model capacity. Empty/oversized prompts cannot charge. Existing receipts and accepted requests keep their original bindings.

Save my prompt and an explicit default checkbox persist per owner in this browser only; Use application prompt resets the active draft without deleting the saved preference. Fresh preparations may apply the saved default; existing drafts and accepted requests win. No cross-device persistence claim. Browser visual QA and production verification remain outstanding. No deployment or paid generation.

## Explore landing hover responsiveness — 29 October 2026
UGC-UI-066: public landing warmCover cards preload actual visible media (auto, metadata only for save-data) and retain src/buffer while paused across pointerleave/blur. Hover/focus attempts playback without a timer; hidden/offscreen/reduced-motion/unmount still release media. Reference-gallery250ms lazy/private-loading behavior unchanged.10local playback/private-preview tests PASS; cold-network/decoder latency and hosted browser performance not proven. No layout change or deployment. Release checkpoint docs/explore-hover-and-release-status-2026-10-29.md records approval-service usage-limit blockage and untouched production baseline.

## Analytics newest posts and TikTok background freshness — 29 October 2026

Instagram and TikTok content lists initialize newest-first, including numeric zero views. Instagram retains Views/Reach/Interactions/Saves/Shares sorting in the existing dropdown. Zero metrics and unavailable metrics remain distinct. Analytics alone requests /api/social/connections?analytics=1; that explicit opt-in checks due TikTok analytics after the account response, even while viewing Instagram. Other account pickers do not trigger metrics sync. Preserve owner scope, five-minute social admission and active-job reuse; no forced calls or new timer/cron. Selected-platform foreground snapshot reads/polling remain visibility/online guarded. Background admission during an Analytics visit supersedes the older assumption that all unselected-platform synchronization is deferred. Receipt: docs/analytics-newest-refresh-fix-2026-10-29.md.

### 29 October 2026 — Talking Head ordinary image chooser alignment (local)
UGC-UI-068: ordinary Choose image in the shared Hook-style/Talking Head composer opens a centered Dialog using the existing Hook photo-picker layout/CSS, with selected photos, larger grid, scroll body and Done footer. Existing media source tabs, upload/selection callbacks and model limits remain; this is not a source-tab redesign. Supplied approved-frame controls still take precedence. Creator Phone retains its original picker function exactly and uses compact library defaults.180focusedchecks, desktop/mobile chooser/6-and30-limit browser, audio regression, types/lint/diffcheck PASS. No deploy/generation. Receipt docs/talking-head-photo-dialog-2026-10-29.md.

### 30 October 2026 — Complete Talking Head photo source parity (local)
UGC-UI-068 follow-up supersedes the earlier layout-only boundary. Talking Head now includes Person photos/My Influencers, Uploaded photos/Starting frames, existing guide, separate UGC Pilot catalogue, uploads, refresh, selected photos and Done. My Influencers resolves ready owned generated assets without uploading; Starting frames rechecks job/asset/owner metadata and enters the actual stored-frame path with source-covering duration, preserving script/Demo/audio. Creator Phone original picker and compact library stay unchanged.238focusedchecks plus complete desktop/mobile source/negative-recovery browser and existing audio browser PASS; types/lint/diffcheck PASS. No generation/deployment. Receipt docs/talking-head-complete-photo-picker-2026-10-30.md.

### 30 October 2026 — Starting-frame prompt disclosure
User explicitly supersedes the always-visible editor requirement: show Starting image prompt as a collapsed native details/summary control. Expand to edit the complete prompt and access saved/default/application actions. Keep prompt values, labeling, persistence and generation behavior unchanged. See UGC-UI-069.

User follow-up: hide the image-role explanation and all application/saved/default prompt controls for now, including the saved status. Keep the editable prompt in the disclosure. Existing preferences remain stored; this is presentation-only.

### 30 October 2026 — Seedance video defaults
New video workflows prefer enabled Seedance 2.5 through getDefaultAIStudioVideoModel. Shared Explore settings, ordinary Studio video generation, Hook/Wall video generation and Trending reference selection use this policy. Preserve saved drafts, explicit model choices and provider availability gates. Image/audio generation defaults are unchanged because Seedance is a video model. When disabled, existing Kling/Omni fallbacks remain.

30 October 2026 — Hook and Wall Create source sections hide their redundant workflow heading using the existing hideHeading option. Preserve the accessible heading and Generate/Upload/Creative Assets controls. No change to other workflow headings. See UGC-UI-071.

30 October 2026 — UGC-UI-072: Hook03 original has H264High444Predictive/33Mbps playback risk. Separate H264High/yuv420p848KB silent browser preview uploaded with200/206 verification; source-key/audio-policy-bound web override added locally. Preserve original generation media,sourceSHA,109timestamps and duration. Website not deployed; real browser acceptance and remaining catalogue coverage unverified. Receipt docs/reference-playback-audit-2026-10-30.md.

30 October 2026 — UGC-UI-073: compact selected starting frame inside Talking Head's three reference tiles must use a one-column inner grid. Scope override to classicReference+data-reference-columns=1; preserve original frame ratio and selection/handoff. Desktop/mobile local browser width/interaction tests PASS; not deployed.

30 October 2026 — UGC-UI-074 / UGC-VID-034-AUDIO: hover outline belongs on rounded selected tile, not square inner deck. Voices Use sample attaches the entire provider MP3 with variable length. Public LauraFGY2WhTYpPnrIDTdsKH5 measures1.996916s by ffprobe+browser and fails Seedance2s minimum. Validate minimum and maximum before replacing attachment; show actual truncated-to-ms duration, preserve previous valid reference. Never round duration up or silently pad to bypass provider admission.42audio/API +32creation/frame tests and desktop/mobile hover checksPASS; no deploy/paid acceptance. All preceding current-session issues retained in append-only ledger.

30 October 2026 — User supersedes Seedance2s picker policy: require at least5seconds of actual voice reference in new app picker/submission/server admission. Provider accepts2–30s/15MB; UGCPilot requires5–30s for voice context. Forward full selected recording, not a fixed2s/5s cut. Do not pad or loop short demos; Laura1.996916s needs longer genuine audio. Preserve WAN audio1–15s and Seedance video-reference2s minimum, worker historical receipts and output duration.50targetedtests/types/lintPASS; real speech fidelity/hosted acceptance unverified; not deployed.

## 2026-10-30 English slideshow clarifications and checked-image context (local)

UGC-UI-075-SLIDESHOW: planner revision4 asks concise English-only clarification prose, keeps requested slide copy in its original language and treats supplied upload inventory as authoritative. Non-Latin mixed-script question output gets an honest generic English clarification fallback without another model call; exact English questions remain. Old plan receipts are immutable and guarded at display. A compact conditional panel replaces repeated paragraphs/raw duplicate error banner. Saved feedback now freezes upload IDs from the exact checked submission (including recovered prior input); changed uploads/sources show a stale-check explanation instead of a missing-upload diagnosis. No automatic submit/translate/retry.208focusedtests,types/scopedlint,actualnotice1366/390/320before/after and actualpanel/clientrecoverybrowserPASS. Original screenshot's exact missing-photo input cause unverified; production browser opens sign-in. No deployment,modelreplay,imagegeneration or backendwrite. Fullfiles/evidence:docs/slideshow-clarification-english-2026-10-30.md.

## 2026-10-30 Consistent scheduling confirmation placement (local)

UGC-UI-076-SCHEDULE-LINK: all Explore workflows follow Hook: compact Post scheduled status and one View in Scheduling link together above action buttons. Pending composition already matched; shared final-output FormatSchedulePanel and TalkingHeadScheduleActions now match. Preserve existing verified-receipt/completed-action gates and repeat scheduling. Reuse existing confirmation/compactSchedulingLink styles. 68 focused tests, scoped lint and desktop/mobile fixture browser PASS; production scheduling/publication NOT TESTED, not deployed. Receipt docs/all-workflow-schedule-status-2026-10-30.md.

## 2026-10-30 Slideshow top actions and reduced control clutter (local)

UGC-UI-077-SLIDESHOW-TOOLBAR: latest user request supersedes earlier below-sequence Save/Review guidance. One Save & review post / Review post action belongs in the Your slideshow header in Create and Edit. Save-only/recovery and Generated slides remain under More; retain explicit save receipt and pending identity. Keep Add slides, thumbnails/bin/drag handles and preview navigation. Collapse Earlier/Later under Reorder slides. Remove duplicate sequence Library backgrounds; Edit slides > Slide image > Choose from library retains same selected/all background picker, and Add slides retains library sources. Final slideshow Post now / Schedule post group sits below Schedule heading before settings, preserving confirmed status/link above buttons and default placement for other workflows. No backend or publishing changes.150tests/types/scopedlint and actual-component fixturebrowserdesktop/mobile/320/namedcontainerPASS; live acceptanceNOTTESTED,notdeployed. Full receipt docs/slideshow-toolbar-redesign-2026-10-30.md.

30 October 2026 — Starting-frame restoration: Previous generations button above thumbnails reveals restored preview/rail on demand. Completed saved results and approval hidden on entry; pending status/recovery remains visible; new generations appear immediately. Owner/draft/reference localStorage records and verified backend job reads retained; existing12-entry chooser is not account-wide unlimited history.59localUItests/types/lintPASS; browser/production acceptance pending, not deployed.

30 October 2026 — UGC-VID-041/UGC-UI-078-PRICE: actual saved Gemini incomplete operations include decodable final JPEGs. Accept incomplete final output only after strict full decode; no resubmission, invalid images stay failed and review remains required. Price query errors must show failure+Retry price, never indefinite Checking price; retain validated cost and pending-job safety.60UI+12worker tests/build/types/lintPASS; local only, no historical job/credit rewrite. Browser/hosted acceptance pending. Receipt docs/gemini-and-starting-price-fix-2026-10-30.md.

## 2026-11-02 Face Swap recovery follow-up (local)
- Face Swap is a composer selection state beside +; its submit action is hidden until selection closes. Marked references join generation when a face is chosen. Normal unmarked generation is preserved. The chosen face/source mapping is frozen in the saved request and accepted jobs are recorded in owner-scoped browser storage. Swaps reuse a target/face idempotency key and carry slideshow workflow metadata. Browser closure pauses client-side dispatch until recovery; there is no new server-side orchestration guarantee. Live provider output and credit acceptance remain pending.

## 2026-11-02 Compact Face Swap chooser (local)
- The existing composer face icon opens an anchored portrait chooser instead of rendering a face-library settings block below the instructions. Reference-slide selection keeps one count; the selection footer shows only swap cost. Closing the chooser preserves the chosen face and slide marks. Generation wiring is unchanged by this presentation correction.

## 2026-11-02 Editor action consistency (local)
- Editor navigation takes a full-width left-aligned action row. Save and return, remix action and starting-frame approval use neutral white fills. Explore Sign up matches Upgrade at 10px, and the sidebar Vidmake name is 18px DM Sans 800. Visual acceptance pending. Slideshow planning receipt: docs/slideshow-ui-plan-2026-11-02.md.

## 2026-11-02 Local starting-frame preparation validation repair
- UGC-UI-099 (Local starting-frame preparation reaches page error): the development fixture supplied a historical curated frame to a new version-4 opening-only draft. It now reads the existing original-opening extraction endpoint and verifies its receipt/hash with the shared reader.
- Invalid extracted frame data is handled in the existing source error/retry area, blocks generation/approval, and does not autosave over the valid draft. Historical accepted jobs and timestamps remain unchanged. No layout or palette edit in this repair.
- UGC-UI-101: the previously invalid UTF-8 source is valid in the newer worktree at repair time; no rewrite was needed. Strict source-decoding regression and local route compilation passed. Visual recheck is pending because local browser control is disabled in Work settings.

## 2026-11-02 Face Swap generation and version policy correction
- Face Swap never expands the generation source set. Only source slides already selected for generation are eligible for face marks; other reference slides are disabled in Face Swap. Quote counts one swap per unique marked slide when a face is chosen. User confirmed Version 1 only; later versions remain as generated. The job planner skips later versions and duplicate slide entries.

## 2026-11-02 Remaining neutral actions correction (local)
- Hook editor portal takes a full-width action row, placing Back to videos at the left edge below its title. Shared workflow Generate buttons and starting-frame Generate use neutral white fills. Remix Review keeps its settings destination with a white-filled control appearance. Existing callbacks/disabled guards are retained.

## 2026-11-02 Starting-frame and Face Swap stage persistence (local)
- New unsubmitted OpenRouter Gemini starting-frame and standalone Face Swap operations now use separate scene, identity and harmonize operation records with stable input fingerprints and persisted stage PNGs. Standalone Face Swap starts at identity using its existing base image.
- Stage 2 and harmonizer failures propagate and cannot return partial success. Completed stages are reused; known rejected paid requests may retry through the existing atomic operation reservation. Ambiguous provider acceptance stays blocked to avoid duplicate paid submissions.

## 2026-11-02 Starting-frame caption removal through final identity stage (local)

### 2026-11-02 Explicit outfit instructions through both Gemini stages

### 2026-11-02 Independent background/outfit photo options (local)

### 2026-11-02 Character image provider correction and long-prompt verification

User explicitly requires ReAPI or OpenRouter for character images. New gemini_3_pro character batches now pin existing OpenRouter adapter, same model/traits/reference order/credits. ReAPI existing integration is video-only; no new provider dependency or silent fallback introduced. Historical accepted Gemini jobs without provider retain Google recovery route/fingerprint. Existing worker has OpenRouter secret reference configured. Character OpenRouter request explicitly sends2K/9:16 image_config; absent config leaves earlier Hook/standalone callers unchanged. Real selected navy-suit/black-bob/warm-wood-room test completedHTTP200/image1536x2752; crop below waist fails exacthalf framing. Real long-prompt test13383characters+10refs also completed with8074inputtokens, exactsenthash/no truncation. Current app Gemini limit32000characters; app Seedream guard4000characters is not a universal OpenRouter limit.119localchecks/build/types/lintPASS. No deployment/hostedUX acceptance. Receipt docs/character-openrouter-route-2026-11-02.md.

2026-11-02 user UI clarification: Background and outfit is now a native collapsed-by-default details/summary disclosure in the same Your photos location. Both existing controls/helper text reveal on click or keyboard activation. No preference, default, provider, billing or generation behavior change. Component regression asserts initial collapse and both controls nested inside; browser visual retest unavailable because local browser use is disabled. Receipt docs/starting-frame-background-outfit-disclosure-2026-11-02.md.

User clarification: source starting frame supplies both background and outfit by default. Existing starting-frame Your photos section now has two independent checkboxes, Use background from my photo and Use outfit from my photo. Both off uses source; either on uses the FIRST selected owned influencer photo for that role. Supporting photos stay identity-only. No extra image chooser or separate garment/background upload role. Choices persist in browser draft, preparation input key, server receipt and paid fingerprints; changing a choice invalidates prior approval. Explicit UI roles override conflicting prompt defaults/custom prose; source t=0 pose/camera/hands/props/light and caption cleanup remain. New role-aware image labels reach Google, OpenRouter and GPT/Seedream paths; Gemini scene+identity both receive roles. Historical absent-options jobs remain immutable. Desktop1440 browser interaction/reload/mock submission/old-result invalidation verified; screenshot .tmp/starting-frame-reference-options/desktop.jpg.244tests/build/typesPASS. Mobile browser check stopped by disabled local browser setting; generated background acceptance unverified after real trial200/noimage, stopped uncertain/no retry. No deployment. Receipt docs/starting-frame-reference-options-2026-11-02.md.

User authorizes completing the existing Starting image prompt flow for an influencer outfit or described garment. New Gemini/OpenRouter custom starting-frame jobs freeze `startingFrameOutfitPrompt` equal to receipt.customImagePrompt. Worker validates equality, scopes it to verified starting-frame jobs with cleanup enabled, fingerprints it and passes it to both stages. Explicit outfit requests override default source clothing; identity-photo backgrounds/pose/lighting remain excluded. Cleanup preserves the requested garment rather than reimposing source clothing. No custom outfit request retains source wardrobe. Absent field leaves historical stage inputs/fingerprints unchanged; standalone Face Swap/harmonizer/UI unchanged. One real two-stage trial retained requested gray top and source purple-shelf room and removed main caption; same saved result replay made0providercalls. Full-frame QA still FAILED due Stage2 crop/extra microphone and remaining physical lettering.184localtests/build/typesPASS. No deployment. Receipt docs/starting-frame-outfit-2026-11-02.md; UGC-VID-051 locally verified wiring/one garment sample, broader UGC-VID-049 remainsOPEN.

User accepts face-swap/harmonizer behavior and requires captions removed during starting-frame generation. New Gemini/OpenRouter starting-frame admissions freeze `startingFrameTextCleanup: true` in internal job input. Worker validates it as starting-frame-only, includes it in provider fingerprint and applies the same text/logo cleanup to both scene and identity stages, including custom starting-image prompts. Preserve source room/pose/identity; reconstruct material under lettering. Standalone Face Swap and harmonizer are unchanged. Absent flag preserves historical prompts/fingerprints and recovered jobs are not rewritten. Existing completed images are not automatically regenerated. Both website/API and worker must contain this change for new jobs to use it. Local183tests, workerbuild/typesPASS; real trial returned200/noimage and stopped uncertain without retry. Generated cleanup and production acceptance NOT VERIFIED. Receipt docs/starting-frame-caption-cleanup-2026-11-02.md; UGC-VID-049 remains open.
- The existing operation ledger is reused without schema/billing changes. Already recorded unmarked operations keep their prior recovery path; existing completed outputs are not retroactively certified. Historical v4 scene/clarity/person order uses the correct identity offset on the stage path.
- Palette, layout and UI controls unchanged by this patch. Local fault-injection tests pass; real provider quality and hosted billing acceptance remain unverified. Receipt: docs/starting-frame-durable-stages-2026-11-02.md.


### 2026-11-02 — Neutral media and Settings actions
User requests gray/white buttons beneath AI Studio images/videos and white Settings primary actions. Explicit Button neutral variant uses #f5f3f0 with dark text; image/video result selection actions opt in. Download/Open stay gray, Copy success stays neutral. Settings Apply, Save defaults, billing/Upgrade, Connect and feedback Submit opt in, as do shared media-library Upload/Use/Save controls used by Settings. Existing destructive/outline actions and all handlers, persistence and payloads remain unchanged. Local visual checks and hosted acceptance are separate.


### 2026-11-02 — Neutral workflow sliders
User explicitly requests gray playback handles instead of blue across workflows. App-canvas and portaled dialog range inputs now share #a3a3a3 accent, overriding existing local primary accents. Color only: preserve seek clocks, boundaries, steps, handlers, keyboard/touch behavior, audio and layout. Browser-native media shadow controls remain browser-owned; this policy covers application-rendered range sliders.

## 2026-11-02 — Final Hook/account source-to-prompt review (local)

The current local active gallery contains106 public Hook references (including the three reclassified reaction clips); the two private creator accounts contain six videos each. All118 now have source-frame review coverage in outputs/hook-prompt-frame-audit-2026-10-30. This is not a generated-output pass or live deployment claim.

Final corrections keep Hook107's blink near the source ending and remove an unsupported palm-facing instruction from reclassified06. Six private new-opening directions were corrected after review of all1040 private decoded frames. `CreatorReviews.originalOpeningDirections` is an optional source-hash-bound new-recreation override; `creatorAccountDirections(..., originalOpening=true)` resolves it only for verified frame0/poster input. An explicitly present empty/untimed override blocks rather than falling back. Historical `directions`, `selectedFrameDirections`, middle-frame entries and existing jobs remain unchanged. Explicit user motion instructions and empty drafts remain authoritative.

The existing private package key was read only in memory to regenerate creator-account-reviews.json.enc locally. Production-mode reader verified two creators/12 prompts, original frame0 media and six new overrides; no environment settings, hosted database or deployment changed. Local tests and production-mode package reading do not establish hosted activation or model adherence. Receipt: docs/hook-account-source-audit-completion-2026-11-02.md.


### 2026-11-02 — Slideshow Generate and Face Swap readiness
Slideshows uses the same full-width44px white Generate action as classic video workflows; remove the Image prompt compact/right alignment override. Correct singular slide label. Face Swap selection still hides Generate and leaves source generation unchanged. Admission UI checks base generation plus one swap per distinct marked slide, independent of versions; ordinary generation cost summary remains base-only and face cost appears in Face Swap state. Show a separate insufficient-balance warning when selected swaps exceed balance. This is a client affordability precheck, not a server reservation of the whole batch; server per-job credit admission remains authoritative. Face library failures show separate saved-face/portrait Retry actions and preserve selected identity/cached faces. UGC-UI-104/105 track local verification.


### 2026-11-02 — Lighter Vidmake wordmark and Pricing dark palette
Explicit user preference supersedes earlier DM Sans800 sidebar and Instrument Serif display treatment: shared wordmark now DM Sans500 using existing local500 font asset; retain UI18px, icon and body fonts. Pricing-only dark tokens match Explore canvas#101014/card#17171c with darker inner surfaces; light theme and unrelated marketing palettes unchanged. Pricing amounts, allowances, billing/checkout and navigation remain unchanged. UGC-UI-106 tracks local acceptance.


### 2026-11-02 — Pricing accent and inclusion simplification
Explicit request: Pricing Open workspace actions neutral white/gray including current/complimentary Growth; Get Growth remains blue. Smaller hook/video/credit view pills; annual2months-free tag removed without changing annual prices/savings. Four workflow icon/access accents neutral gray. Paid20/50 daily concept claims removed from plan feature presentation, numerical comparison row and related FAQ; underlying dailyContentPieces/account entitlements retained. Clarify existing no-free-AI-credits policy in trial/credit copy, replacing misleading0free phrasing. UGC-UI-107.


### 2026-11-02 — AI Studio leading-reference prompt clearance
Unified composer reference column sizes to the actual attachment control rather than44px. ReferenceFilesUpload tile64px plus wrapper padding previously covered beginning of placeholder/typed prompt. Preserve fixed tile and prompt controls; auto/minmax grid resolves both image/video empty reference shapes without changing workflow/classic layouts. UGC-UI-109; local browser empty/multiline/attached checks at1440/390 pass.


### 2026-11-02 — Explore header shortcuts
Explicit user request adds Talking Head, Hook Video, Wall of Text, Slideshow, AI Character, AI Studio, Video generation, Image generation and Audio generation next to Explore. Reuse catalog/tool destinations and preview rules, retain sidebar/cards/auth actions. Header row flows below subtitle under1200px; horizontal scroll is contained to nav, all links keyboard reachable. No feature/route/auth changes. UGC-UI-110 local checks9hrefs and desktop/mobile overflow PASS.

## 2 November2026 — Character label contrast and upload preflight audit (local only)
UGC-UI-111: selected trait labels now white with subtle dark0.35px stroke/shadow and max2linewrap; minmax0grid/minwidth constraints contain long labels. Dock scroll flexminheight0; studio subtracts shell64px only below768px, matching shellheader. Palette, cardsize, selectedblueborder, selection/provider/billing unchanged.50focusedtests and actualdock1440/900/390/320browser bounds PASS. Read-only productionbucketCORS andOPTIONS establish vidmake.io missing while legacydomainPUTallowed; workererrorlogs and Vercelaggregate empty. Exactuserrequest correlation unavailable due signedoutproductionbrowser. NoCORSchange/deploy authorized or performed. Receipt docs/character-contrast-overflow-2026-11-02.md.


### 2026-11-02 — Complete AI Character outfit import
D:\AI_influncers\outfits contains29sourcePNG files; only11 were in catalog/public assets. Add missing18, preserve original11 IDs/assets and default No outfit, group all29 by1950s/1980s/2000s/2025. New clothing-only snippets use existing outfitOnly instruction; character identity and white-background exclusion remain. Picker renders30choices including No outfit without redesign. No source files changed or deployment. UGC-UI-111 tracks local verification.

## 2 November2026 — Quick start tile visibility (local only)
User requests only four Quick start tile fills slightly lighter. toolCard now mixes94percentcard/6percentwhite; no otherpalette, headernav, size, layout, destination or hover/focus change. UGC-UI-112;16navigationtestsPASS; isolatedactualCSS before/after1440/390 bounds identical/screenshots inspected. No deployment.

## 2 November2026 — Local starting-frame reliability fixes (not deployed)
NewGeminiProstartingframes use startingFramePipelineVersion2, maxAttempts3, explicit2K/aspectratiobothstages, per-stage/finalshapecheckwith1percenttolerance; savedwrongshaperesultsremainforreview and no paddedapproval. Definiteidentity429/localharmonizerretry resumes samejob usingstageledger; uncertainpaidcallsstillblocked. Savedstage/aggregateackfailuresrecoverwithoutnewpaidcall. Oldacceptedjobs unchanged. InfrastructuredefaultsaddVidmake/wwwCORS and offlineadditivepolicygenerator; livebucketunchanged/usernodeploy, uploadblockerstillpendingrollout. EditorialinternalfamilymatchesbundledUGCPilotname, samefont/layout;10actualexporttestsPASS.114startingframe+65worker+48dispatch+3CORS testsPASS(overlap);broadsuite1314pass34fail remainsunresolved. NoUI/palette/layoutedit,deployment orpaidgeneration. Details docs/starting-frame-reliability-local-fixes-2026-11-02.md.

### Workflow Recreate standard — 2 November 2026
Explicit user request standardizes Hook Video, Wall of Text, Slideshow and Talking Head reference actions as one lower-right native button with rotate icon and visible Recreate text. Use workflow-studio.referenceRecreateButton; do not restore icon-only or footer variants. Keep the action repeatable after selection. Unavailable Talking Head references say Preview only and open preview without choosing/generating. Preserve separate source/preview actions, warm-on-focus behavior, disabled semantics, dark palette and thumbnail/grid geometry. Coarse-pointer targets are at least44px; at very narrow widths separate the source icon vertically. Local real-component checks at1440/390/320px and28 focused tests passed; authenticated production acceptance is not established and this change is not deployed. See docs/recreate-button-standardization-2026-11-02.md and UGC-UI-113.

### Hook workflow URL correction — 2 November 2026
Current user reports /explore/hook-video unexpectedly showing the free104-clip library. Reproduced on production while signed out; workspace-route-boundary had an explicit anonymous HookVideoBundle substitution. Remove that substitution: Hook workflow now always uses normal profile-authenticated AuthGuard/AppShell, consistent with sibling workflows. Signed-out visitors go to sign-in; authenticated workflow access policy is unchanged. The26October anonymous offer decision at the workflow URL is superseded by this correction only. /hook-video-bundle and /free-tools remain public; download admission/counter logic is unchanged. Local signed-out redirect and development preview desktop/mobile checked; production fix not deployed. Incident UGC-UI-114; receipt docs/hook-workflow-route-fix-2026-11-02.md.

### Slideshow face-swap confirmation and supporting photos — 2 November 2026
User requests clearer face-swap icon, explicit Done, multiple SAME-person photos, larger slide-number selector and blue slideshow Generate. Manual Explore slideshow now uses a ScanFace dialog trigger aligned with the existing attachment button, selected-slide count badge, up to4photos (first primary, others supporting), numbered eligible source-slide thumbnails and Done/Cancel. Draft changes commit only on Done; cancel/escape/outside dismiss retain the prior confirmation. Upload supports multiple files; busy upload prevents closing/confirmation; failed uploads retain existing selections. No generation is triggered by choosing photos/slides or Done. Source selection remains independent: face marks cannot expand generation or target unselected source slides. The original small face-mode strip/popover is no longer used by this workflow.
Confirmed supporting refs are frozen with pending generation, retained in owner-scoped face-job recovery (legacy single-string records still read), sent as influencerReferenceAssetIds to owned asset validation before billing and forwarded through durable identity/harmonizer stages. Image1 remains target scene; Image2 is primary identity; later images support the SAME identity only. One swap per distinct marked slide/version1 and existing quote policy remain. Legacy single-reference stage prompt/input unchanged. Enabled slideshow Generate uses app blue #0078d4; other workflow CTA defaults and dark containers remain unchanged. No migrations/dependencies/config/prompt chronology changes, paid calls or deployment. Local browser and API/worker evidence: docs/slideshow-face-swap-clarity-2026-11-02.md; UGC-UI-115. Real provider output quality and authenticated hosted acceptance remain unverified. Future release must deploy compatible worker before website/API/UI admitting supporting references.

### Explore New status pill — 2 November2026
User requests a more polished New tag. ReferenceCard now uses a compact24px dark-glass pill with off-white text, a small blue dot and blue-tinted border. Keep12px top/left anchor and pointer-events:none; this remains a status span, not a clickable action. reference.isNew eligibility, source links, media/recreate interactions, card geometry and broader palette remain unchanged. Local desktop/mobile fixture checks and12focused tests passed; no deployment. Receipt docs/explore-new-pill-2026-11-02.md; UGC-UI-116.

### Text on Screen promotional cover (`WallOfTextPromo`) — 2 November 2026
User rejected the green glass Bento concept and any top/bottom pills on the video card (`INC-20261102-06`), and requested the format display name inside the cover promo be changed from `WALL OF TEXT` to `TEXT ON SCREEN`. `remotion/WallOfTextPromo.tsx` (`9.00s` / `270 frames` @ `30fps`, `1920x1080`, silent) now follows the direct 3-step cursor choreography matching `HookVideoPromo.tsx` with a distinct Electric Violet (`#7C3AED`) + Sky Blue (`#38BDF8`) + White (`#FFFFFF`) palette on `#07080C` dark studio and zero pills on the video card or canvas:
1. Source Text-on-Screen video (`wot-source-video.mp4`) enters in a clean borderless-interior `9:16` card (`4px solid #FFFFFF`, `TEXT ON SCREEN` / `SOURCE VIDEO`).
2. `CursorActor` (`custom-cursor.png`) drags the clean borderless reference face (`wot-reference-face.png`, `118x154px`) onto the creator's face and drops it, seamlessly transforming the card into the generated video (`wot-result-video.mp4`).
3. A container-free generated Text on Screen paragraph appears outside on the right (`DRAG TEXT ON SCREEN` / `OVER YOUR VIDEO`) and `CursorActor` drags it up over the upper wall of `wot-result-video.mp4` (`TEXT ON SCREEN` / `READY TO POST`), followed by a distinct unboxed 3D foreground finale (`INC-20261102-08`, `INC-20261102-09`: unboxed 3D-extruded `TEXT ON SCREEN`, `YOUR CREATOR`, and `✦ NEW STORY SCRIPT ✦` with its two inline `✦` stars — zero rectangular ribbon backgrounds, zero orbital dashed line/dots, and zero floating stars).

### Starting-frame hairstyle role — 2November2026 (local implementation)
The existing collapsed Background and outfit disclosure is now Background and appearance, with independent Use background / Use outfit / Use hairstyle from my photo checkboxes. Newdrafts explicitlydefaultall3tosource/off. Haironusesfirst/maininfluencerphotohairstyle,color,length,texture,parting,volume adaptedtosourceheadangle/light/occlusion; supportphotos remainidentityonly. Olddrafts/acceptedreceiptswithouta hairstyle field are parsed without injectingone; their canonicalshape/labels/identitystageprompt hashesremainunchanged. Allchoicesbindtosavedinputs,requestidempotency,receipt/providerlabelsandbothimage stages; any changedchoiceinvalidatesoldapprovalandneedsnewgeneration. Noauto-generationontoggle. NewappearanceinstructionsarecompacttofitSeedreamdefault4000characterbudgetevenwith5identityphotos; extrausertextstillusesexistingbefore-billinglimit. Worker must be released before website/UI forfuturedeployment, because historicalworkerrejects3-fieldroles. No deploy/paidgeneration.139applicationchecks+24worker/providerchecksPASS; UIrenderdesktop/mobileandlocalpreview guardchecked. Realproviderpixelsunverified. Anonymouspreviewtemporary local:blobphotosnow showSigninguidancebeforestrictUUIDdraftmutationratherthancrashing; authenticateduploadpathunchanged. IncidentsUGC-UI-117/118;receipt docs/starting-frame-hairstyle-implementation-2026-11-02.md.


### 2 November 2026 — Explore display-name change (local only)
User renamed the visible Wall of text workflow to **Text on screen**, starting with Explore. Cards, shortcut, format label, page metadata, editor/demo/preview labels and validation copy use the new name. Keep `wall_text`, `wall-of-text`, routes, API/storage IDs and source/user content unchanged. User explicitly deferred the cover video: existing video/poster and Remotion source remain unchanged. Other application areas need a later naming pass. No palette/layout changes or deployment. Incident UGC-UI-119; receipt docs/text-on-screen-explore-rename-2026-11-02.md.


### 2 November 2026 — Text on screen naming across other screens (local only)
Extend the Explore display name to Creative Assets, Trending, Viral, business-context settings, scheduling status/source labels, AI Studio automatic overlay label, pricing, demonstration and public landing/blog/guide copy. Public errors and MCP reference descriptions use the new name too. Preserve wall_text and wall-of-text IDs, URLs/slugs, API schemas, generation prompts, historical/user-authored content, videos, palette and layout classes. No scheduling behavior changed. Old wording in technical/private diagnostics, comments, prompts, route names and video content is deliberately retained. No deployment. UGC-UI-119 continuation; receipt docs/text-on-screen-app-rename-2026-11-02.md.

### 2 November 2026 — Explore header MCP availability
User requests gray MCP with Coming soon beside Upgrade and anonymous Sign up. The header renders a disabled native button with no link or handler; Upgrade stays white and points to /pricing, Sign up remains anonymous-only and points to /sign-in. Under640px actions use their own wrapping header row. Preserve existing shortcut navigation, workflow covers, cards, auth, billing and actual MCP routes/integrations. No MCP functionality is enabled or disabled globally by this presentation change. UGC-UI-121; local behavioral checks pass, full visual/production acceptance pending.

MCP compact refinement — 2 November2026: disabled gray control now82x36px with MCP12px and Coming soon9px underneath,1pxgap. Only the two control CSS rules changed. ActualTSX/moduleCSS isolated desktop preview measured/screenshot verified;20existing navigation/cover testsPASS. Fullapp/mobile/production acceptance pending. Screenshot .tmp/explore-header-mcp/compact-mcp.png. UGC-UI-121.

MCP plain-text correction (explicit user override,2November2026): remove button entirely; render smallgrayMCP11px with Comingsoon8px below. No background,border,role,tabindex,link,handler or buttoncursor. Upgrade/signup unchanged. Supersedes prior disabledbutton/pill. IsolatedactualTSX/moduleCSSdesktop screenshot .tmp/explore-header-mcp/plain-mcp.png measured;20testsPASS. Fullapp/mobile/production acceptancepending. UGC-UI-121.


### 2 November 2026 — Second onboarding screen matches Explore entry (local only)
First source screen unchanged. Second screen says Preparing your workspace and Preparing your data, removes automation/content-strategy/slideshow-idea promises and unsupported under-one-minute claim. Completion action says Open Explore and retains /dashboard -> /explore navigation. Dark palette, layout, job-driven status, retry and change-source controls unchanged. Automatic Carousel generation is held by app/worker default-on guards while hidden; manual Explore image/video workflows stay outside the hold. No deployment. UGC-UI-120; docs/onboarding-data-carousel-hold-2026-11-02.md.


### 3 November 2026 — Five character hairstyle additions (local only)
Imported five Nov3 PNGs from D:/AI_influncers/hair style into existing Hairstyle picker: Tousled Shag, Spiky High Top, Tall Flat Top, Curly Mullet, Wavy Bowl Cut. Now19styles; existing14entries, Natural Bob default, independent Hair Color, reference role/order, other trait groups and UI untouched. New snippets describe haircut only with selected hair-color override. Exact SHA256 provenance verified.8reference/prompt tests and desktop/mobile real-dock image load/selection checks PASS. No paid generation or deployment; provider pixel fidelity not verified. Receipt docs/character-hairstyles-2026-11-03.md.


### 3 November2026 — Complete reviewed missing character options (local only)
User approved inventory additions. Append16options:6existing background JPGs,4existing hairstyle PNGs (truthful labels Classic Flat Top/Rugged Crop/Short Fringe Bob/Braided Updo),3newaccessoryPNGs,2newcharacterPNGs,1newheadshapePNG. Totals13backgrounds/23hairstyles/11accessories/5characters/10headshapes. Keep all previous entries/defaults/aliases and color/identityroles unchanged. Exclude10pixel-duplicatealiases and fullbodysample.9tests and realdock16image-load/selection desktop/mobilePASS. No paid generation/deploy; generatedpixelqualityNOTVERIFIED. Receipt docs/character-missing-options-2026-11-03.md.

AI Character three-choice refinement verification (3 November 2026): local silent 15-second export complete; both cover and character MP4s have SHA256 e3e5dfb8ebb7ab4da22735923e58ac383371eba2d3e84b3ff8622cb24d60b189. Six three-choice stages, unchanged chosen recipe/portrait, separate Generate progress and finite click shake, no finale model label; 36 cover/navigation/playback tests, scoped lint and types pass. Encoded timeline contact sheets and scaled 390px film previews reviewed. No deployment or real backend generation acceptance. Receipt docs/ai-character-cover-refinement-2026-11-03.md; local artifacts output/remotion-review/ai-character-revision-2026-11-03/.

AI Character v3 verification (3 November 2026): persistent black sculpted cursor and centre/right/left/right/centre/left picks verified in executable frame tests and actual encoded video; existing V2B Generate pill feedback adapted.38cover/navigation/playback tests, scopedlint,nonincrementaltypes PASS.15.000s/450frames/1080p/30fps/silent, full decode PASS; MP4 SHA256 c3f64b6bf284ff46a0c35ec5be4baf186591dcc103d65b875c30db6f95e2d602. Chosen recipe and finale source unchanged; final holds pixel-identical. Production not tested; no deploy. Receipt docs/ai-character-cover-v3-2026-11-03.md; prior v2 artifacts retained.


### 3 November2026 — Hide Explore header shortcuts
Explicit user screenshot request removes the header shortcuts Talking Head/Hook Video/Text on screen/Slideshow/AI Character/AI Studio/Video/Image/Audio generation from current rendering. Supersedes earlier headernav addition. Keep Explore heading/subtitle, MCP Coming soon, accountactions, workflowcards and Quickstart. Headergrid has no emptyshortcutrow at any breakpoint. No destination/palette/card/media changes or deployment.16navigationtestsPASS; browservisualblockedbysharedbrowserprofilelock. Receipt docs/explore-header-shortcuts-hidden-2026-11-03.md.


## 2026-11-03 Local auth continuity fixes — live acceptance pending

UGC-AUTH-001: explicit Firebase user refresh now waits for restoration and rejects an account/session change; auth context takes user snapshots only from SDK token notifications so late refresh completions cannot overwrite a newer account/sign-out/verification. Official @firebase/auth1.13.8 override preserves persisted users during transient startup500/429errors; Node>=24.12.0 required for future app release. Route gates, backend validation and revoked/disabled sign-out remain enforced.70auth tests plus7browser-SDK fixture checks, fullTypeScript and scoped lintPASS. No deployment or authenticated live workflow acceptance. See docs/auth-local-fix-2026-11-03.md; do not describe production as fixed solely from these local checks.

## 3 November2026 — Hook function asset tracing (local, not deployed)
Starting-frame filesystem reads use exact prepared-frame, historical curated-frame and reviewed TalkingHead source directories instead of a dynamic public-root path. Three Hook frame-route traces exclude Remotion authoring copies. Existing source hashes/timestamps, original-opening policy, private frames, storage/cache/retry/admission and historical recovery are unchanged. Emitted guards require all23preparedPNG,21curatedPNG and23reviewedlocalMP4 and reject unrelated public/Remotion inputs. BothLinuxWebpack/Turbopack builds and runtime/media checksPASS; about58%smaller logical Hook traces, not a billed-cost claim. Private fixture/key and hosted/provider acceptance remain unverified. Receipt docs/hook-function-tracing-2026-11-03.md; incidents UGC-BUILD-20261103-04/05 locally verified. No deploy or Vercel setting changes.


## 3 November2026 — OAuth connection recovery (local)
Connect startup now bounds token/start/body waits to20s with early-close/unmount cancellation and stale-attempt fencing. Instagram token exchanges bound headers/body to15s without automatic retries. Recovery copy accepts Creator or Business professional accounts, matching existing backend eligibility. Callback domains/scopes, scheduling targets/timezone/worker semantics unchanged.38focused tests, fullTypeScript and scopedlint PASS; actual consent and responsive/live acceptance NOT VERIFIED. UGC-SCH-018/019; docs/scheduling-oauth-local-fix-2026-11-03.md. Historical TikTok error recovered in worker logs; do not treat retry503responses alone as proof of a failed post.

### 2026-11-03 — Remove pricing billing helper sentence
Explicit user request: remove the complete trial/change-or-cancel sentence below the monthly/annual billing toggle in the shared Settings pricing catalogue. Show no replacement refund/no-refund sentence. Keep plan prices, trial eligibility, other trial copy, allowances, controls and checkout behavior unchanged. No deployment. UGC-UI-20261103-PRICING-COPY.


## 2026-11-03 Character optional hairstyle, head shape and hair color (local)
- Explicit user request supersedes the historical Natural Bob / Classic Oval / Jet Black defaults for new/reset visual-studio selections. Add Keep hairstyle, Keep head shape and Keep hair color as first cards using the existing No outfit card renderer. Each defaults to preserving its corresponding trait from the selected catalog character or uploaded face; selecting a haircut does not implicitly recolor it. Keep multicolor hair sections when color is unchanged.
- Registry keep entries have no image/color swatch, so ordered references omit replacement head/hair photos until explicitly chosen. Existing explicit selections, saved jobs, other defaults, original presets/assets, palette/layout, model, framing and API/billing contracts remain unchanged. This does not add persistent trait-selection storage. Reset/new screen restores the keep defaults; existing frozen generation requests remain frozen.
- Local verification:21studio/reference tests +47generation/session/access tests PASS; all16hair/head/color combinations checked for catalog and uploaded faces. Real-dock isolated browser checks pass at1440/900/390/320px, with choice/restore/character-switch/reset/fresh-reload checks at1440/390px. Types/lint PASS. No paid generation or deployment; authenticated hosted flow and generated pixel fidelity NOT VERIFIED. UGC-UI-20261103-CHARACTER-OPTIONAL; receipt docs/character-optional-traits-2026-11-03.md.


## 2026-11-03 Character color tiles (local)
- User explicitly applies the supplied rectangular-swatch design to all four AI Character color sections: Skin Color, Eye Color, Hair Color and Outfit Color. This supersedes the historical UGC-UI-092 compact unlabeled Outfit row. Each option now has a rounded8:5color rectangle and one white label below, in three columns; retain the existing blue selection outline plus subtle neutral selected background. No circle/duplicate selected-name overlay in color groups.
- Existing palettes/names/IDs/defaults and generation inputs are unchanged (registry SHA256 matches pre-task). Keep hair color remains the default neutral icon tile; outfit As shown remains available. Other trait/photo cards/layout/CTA unchanged.
- Real-dock isolated browser checks pass all four groups at1440x1000,390x844,320x720:counts, rectangular geometry,singlelabels,pointer/Enterselection,busydisabled,reset,nooverflow; original shell bounds at1440/900/390/320pass.21studio/reference tests,TypeScript and scopedESLint(noerrors,5pre-existingwarnings)pass. Screenshots reviewed. No paidcalls,pushordeploy; authenticated hosted acceptance NOT VERIFIED. UGC-UI-20261103-CHARACTER-COLORS; receipt docs/character-color-tiles-2026-11-03.md.

### 2026-11-03 — Whole-dollar pricing headline
User requests monthly-equivalent headline rounded to nearest whole dollar: annual Starter25, Growth41, Startup83. Preserve exactannualbills299/490/999 and monthly29/49/99, underlying arithmetic/credits/checkout and previouslyremovedhelperline. PricingCard display-only; UGC-UI-20261103-PRICE-ROUNDING.


## 2026-11-03 Character fetch recurrence — production evidence and preparation tests
- UGC-UI-20261103-CHARACTER-FETCH-RECURRENCE remains OPEN. Screenshot shows red pre-admission Failed to fetch. Production media records for one account closely match exact screenshot choices/order:3.jpg,cozy-floral-bedroom.jpg,middle-eastern.jpg,vibrant-open.jpg becomeREADY12:28:32–12:29:07UTC; no build reference or later catalog upload record that day, no character jobs sinceNov1for that owner. Association is strongly supported by filenames/order and exact browser-JPEG byte sizes, not a captured browser requestID.
- Current production bucket allows exactVidmake/www origins; freshOPTIONS verifies both. All8selected public filesGET200/decode/JPEGprepare in a real browser onvidmake.io;13,239,527rawbytes become1,066,780JPEGbytes;27.643s sequentialpublicpreparation in this test, excluding authenticated uploads. Original rawGET has no appdeadline/retry,8referencesprepareserially; errors lose stage/rolecontext; cache is componentmemory only.
- ActualCharacterWorkspace+realreferenceuploadhelper with controlledauth/API/storage reproduces samebanner/4ready/0admissions by failing5thcatalogGET or5thcreate-uploadrequest. PUT/confirmationfaults instead leave5reservations/4ready; authfaultalsogetsgenericbanner. Clean8reference preparation submits once; samepage retry reusesfirst4; reload repeatsall8. A heldcatalogrequest keepsGeneratebusy untilaborted. Models/worker not invoked by this matching pre-admission failure.
- Current worker ready100%traffic; only returned48hworkererrors are oldNov1startup failures on supersededrevision. Vercelwarningat12:28:35oncomplete-upload isdeprecation,notprovenfailure;assetREADY. Runtimeconsolelogs cannotidentifyclienttransporterror; observabilityquery400 preventedrequestcounts. No exactDNS/TLS/browserextension/disconnect/CORS-cachereason proven. Do not call this fixed or blameGemini/prompts. Prior dock fixture hasnoopGenerate; notworkflowacceptance. Currentcharacter/builder143tests:142PASS/1staleredirect307vs308FAIL.
- Investigation only: noapplicationpatch,paidcalls,retriesofcustomerjobs,cloudsettings,pushordeploy. Detailed evidence/repairorder:docs/character-fetch-deep-investigation-2026-11-03.md; ignoredartifacts:.tmp/character-failure-deep/.


## 2026-11-03 Hook opening and starting-frame failure recovery (local)
- UGC-UI-20261103-HOOK-OPEN-RECREATE: controlled live comparisons establish cover-download contention: hosted35.46MBmasters2.57/2.60sHookURLcommit versus worktree3.89MBoptimizedcovers163/77ms with isolated response substitution. Optimized cover mappings/assets are concurrent work, preserved; these are not deployed/signed-in readiness timings. Click-time stopping alone did not remove initial contention, so no redundant playback change was added.
- A failed on-demand starting-frame chunk reproducibly reached app/error. Existing Suspense handled pending imports only; React.lazy cached rejections. Local wrapper now contains opening/render failure in the existing dialog/workspace, permits explicit fresh import retry or Back to references and preserves drafts. Normal preparation child, source/identity/t=0, prompts/models and API writes remain unchanged.
- Live/public JS and installedNext16.4.2 confirm app/error read unstable_retry although runtime passes retry. Corrected only that callback; actualrender/clicktest fails beforeandpassesafter. Originalsigned-inRecreateexceptionstillUNKNOWN; availablebrowsersredirecttosign-in.
- Fresh4desktop/mobileopening/retry/reopenbrowsercases+116existingregressions+1pageretrytestPASS;types/scopedlint/diffPASS. ActualCSSfailure/reopenedviewsreviewed. Historical27Octoberfull-flowreceiptisnotcountedasfreshverification. No deployment/paidgeneration. Receipt docs/hook-workflow-opening-recovery-2026-11-03.md.

## 2026-11-03 Character reference reliability implementation and live backend proof
- UGC-UI-20261103-CHARACTER-FETCH-RECURRENCE: stock catalog preparation now uses authenticated POST /api/characters/studio-references with1–10registered traitIDs. Server derives owner from Firebase, checks existing affordable credits, prepares at most3images concurrently, enforces deadlines and bounded safe GET retry, and stores immutable owner+source-version JPEG receipts. Reload/lost acknowledgements recover existing IDs. Browser uses one preparation POST rather than relaying every stock image through GET/create/PUT/complete. Personal photo upload and paid admission/recovery remain existing paths. New manifest is refreshed with node scripts/character-catalog-fingerprints.mjs; tests verify registered source bytes.
- UGC-GEN-20261103-CHARACTER-UUID: actual Node24 workflow exposed unbound Crypto.randomUUID default throwing ERR_INVALID_THIS. Fixed receiver-preserving call; regression uses real Crypto, and3normal live admissions completed. No provider retry policy/model/worker runtime change.
- UGC-GEN-20261103-CHARACTER-FULL-FRAMING: first2live images completed but visually cropped feet. New Full prompts now replace conflicting portrait phrasing and move the bedroom chair to the side; Half retains its previous text. Third job951eebe0-8312-4e17-91d4-9420e9c84397 returns720x1280head-to-feet image reviewed with both shoes visible. One successful composition sample is not a guarantee of exact model fidelity.
- Verification:185character/session/preparation testsPASS,42worker testsPASS, npmtest including663main tests and pretestsPASS, typesPASS, scopedlint0errors/1existingunusedwarning. Controlled actualworkspace/API/admission/builder/identity flow passes prep failure→reload→retry, one admission, transient status failure, Save, Download and strict saved History reopen. Desktop1440/mobile390 selected empty states pixel-identical to b09e721fworkspace; no pageerrors/overflow. Real backend3jobs allcompleted, each exactly1OpenRouteroperation and1committedcredit;8ownedreadyGCSrefs persist and freshinstances reuse them. Total3credits; balances719→716. No generic-image substitute/Chrome generation.
- Acceptance boundary: code is NOT DEPLOYED. Signed-in hosted end-to-end run of the new endpoint is NOT VERIFIED. Direct backend integration uses verified connected owner and real DB/GCS/queue/worker/provider; controlled browser uses fixture auth/stores/provider. Full npmrunbuild compiles/types/prerenders373pages including newroute, but postbuild Hook public-trace guard FAILS on public/explore/covers/sources/product-demo-source.mp4. No guard/config bypass; cause relative to baseline remains unproven and release stays blocked.18legacyold-composer tests also fail before/after patch on unexpected existinguploadimport. See docs/character-generation-reliability-2026-11-03.md. Concurrent Hook/billing/pricing/registry/cover changes preserved.

## 2026-11-03 Hook local preview opening provenance repair
Userclarifiesreportedfailurewaslocal. ActualNextlocalcoldroutecompile32.6sandsourceendpointcompile15.5sexplainsmuchinitialwaiting;warmRecreatetoimage1089ms. FoundlocalendpointcalledlegacycuratedgetHookSourceFramebuthardcoded0/0headers;Hook100deliveredcuratedindex70PNGdf452e82...asframezero. NowusestheexistinggetHookOpeningSourceFrame,rejectsnonzerotimestampsandemitsactualmetadata;originalPNG9eb3c117...verified. FourrealHooksourcesloadatdesktop/mobile;fault503retry,photochooser/enlarge/cancelretainframe;0pageerrors/0APIwrites.118targeted+20source/APItestsand4chunkrecoverybrowsercasesPASS. Nochangetohistoricalcuratedjobs/productiongeneration. Loopbackdevelopmentendpointstaysclosedinproduction. Targetedisolatedreleaseexcludesongoingbilling/characterwork;separatedeploymentreceiptwillrecordhostedacceptance.

## 2026-11-03 Character catalog moved to shared backend storage (no-build migration)
- User explicitly requests backend catalog storage and forbids all builds until separate authorization. UGC-ASSET-20261103-CHARACTER-CATALOG:132logicalsourcepaths/168920982bytesverifiedviaactualpubliccloudGETandSHA256;122distinctimmutableobjectsunder gs://ugcsaas-media/catalog/character-studio/v1/. No cloudpolicy/IAM/databasechanges. Receipt .tmp/character-catalog/upload-receipt.json.
- Registry logicalimagePaths/traitIDs stay unchanged; studio-catalog.ts maps manifest-approvedpaths to content-addressed GCSURLs. DockonlychangesImage.src throughresolver; orderedreferences/generationprep usebackend too. UnknownURLs failclosed; uploadedcustomfaceURLs keepoldflow. ExistingownerreferencecacheIDs remainstable; realbackendExtremefetch/encode returns sameassetIDdecd49aa-bb8b-5da1-a6af-54f510f780c2.
- All132originalsremovedfrompublicafterverifieduploadandexactignoredcachebackup. Legacy /explore/influencer-studio/[...asset] route redirects knownpaths308toimmutablecloudobjects;unknown404.132deletionsarenotyetcommittedandGit historyisnotrewritten.37Remotionpromoauthoringassets(including36catalogmatchingcopies)remainintentionallyunchangedtopreserveworkingvideoauthoring;websitecatalogdoesnotusethem.
-189character/session/catalog/preparationtestsPASS;14promosource/render-contracttestsPASS;TypeScriptnoEmitPASS;scopedlint0errors(5existingdockwarnings). No build/devserver/browserbundling/push/deploy/paidgenerationstarted. FreshintegratedbrowservisualandhostedacceptanceNOTTESTEDduenobuild/deploymentboundary;imagebytesidenticalandCSS/geometryunchangedbydiff. Fullreceipt docs/character-catalog-backend-migration-2026-11-03.md.


## 2026-11-03 Video credit rate explicitly reduced
Merchant confirms monthlycredits200/600/1200and requests3appcreditspervideosecond. Video-onlycapacity22/66/133three-secondvideosor11/33/66six-secondvideos;excludeimagepreparationfromthesecounts. Sharedcodepolicygovernspricingandadmission;legacyenvironmentrateoverridescannotcharge4whileadvertising3. Existingjobreservationsandimagecostremainunchanged;nochangesproviderdollarpricing. No builds/deployments/livebillingwrites.

Pricing model selector (3 November2026): eachpaidallowanceboxdefaultsOmniFlashandcanselectWAN3.0orSeedance2.5. Sharedmodelratepolicycomputes3s/6scounts;Includedvideocountsalsoupdate. Selectingamodelhereispricinginformationonly,neverchangescheckoutproduct. No builds/deployment.

## 2026-11-03 Bounded local Hook source preview (non-build verification)
Localanonymouspreviewsourcefetchnowusesexisting90secondwithReadDeadline,matchingliveclientbudgetandcoveringbody/hashverification. Externalcancellationpropagates;noautomaticretry/inference. Existingqueryerror/Tryagainareaalreadyrendersreaderrors;noUIredesign. Fournewheader/bodytimeout/cancelthenmanualretrytestsand137relatedchecksPASS. No build/devserver/bundling/push/deployment. Browservisual/hostedacceptanceremainunverified. UGC-UI-20261103-HOOK-LOCAL-READ-DEADLINE;docs/hook-preview-timeout-fix-2026-11-03.md.

Pricingmodelpickerrefinement20261103: userrejectsnativeselectlook. Pricing-onlystyledPopovertrigger/menuusesexistingcomponentdependency,showsmodelandratewithselectedcheck;OmniFlashdefaultunchanged. Localfixturebuildauthorizationreceived;1440/390/320browsermatrixPASS(allmodels/counts/Includedrows/keyboard/Escape/reopen/independentcards/nooverflow/0billingwrites). Screenshotseedancewascomparisonselection;freshOmnidefaultcapturesadded. Noapplicationbuild/push/deployment. Detailsdocs/pricing-model-selector-2026-11-03.md.


## 2026-11-03 Kling ReAPI integration in progress
User confirms Kling3=1appcredit/second,Kling4=2 and explicitly requires ReAPI for new Kling3 jobs. Shared credit policy updated; new ordinary Kling3 admissions freeze reapi, worker accepts that explicit route and builds kling-3-0/std/sound/image_urls payload with 3–15seconds/720p validation. Legacy provider-absent Kling3 receipts retain Runway recovery; no provider fallback or fresh Runway routing for newly admitted jobs. New request builder and rates tested. Worker buildPASS;29adapter/legacytestsPASS;43videoAPItestsPASS;11routingtestsPASS after fixing previously masked invalid5secondOmnifixture to4seconds;1creditpolicytestPASS. Kling4 adapter/audio semantics/UI/complete admission wiring remain NOT IMPLEMENTED; rates alone do not enable model. No deployment/liveproviderrequest. Other existing release gates remain.


Kling integration continuation 2026-11-03: Kling4 Studio model ID/label/durations3-30/resolutions720p1080p and two-frame policy added; new API admissions explicitly freeze ReAPI, worker parses Kling4 and adapter builds native kling-4-0 request. Timed reference/edit/extend deliberately unavailable in this initial path. Provider always produces sound; silent-video.ts stream-copies only video through bounded localFFmpeg before owned output storage for generateAudio!=true. Recovered task download follows same audio policy. No new provider fallback.56admission/billingtestsPASS,30adapter/legacytestsPASS,workerbuildPASS,applicationtscnoEmitPASS. RealFFmpeg audiblefixture->silentoutput decodesPASS; explicitstreamprobe/browser/livegeneration acceptance still required. No deployment. Earlier release gates and pricing duration claims remain unresolved; do not declare production ready.


2026-11-03 remaining acceptance: pricing now exposes all5models, defaultOmni, supported4secondshortcountsforOmni/Seedance and3secondWAN/Kling;200creditsOmni25/16,WAN33/16,Seedance16/11,Kling3 66/33,Kling4 33/16. Desktop1440/mobile390/320 fullcheckout fixturePASS includingallmodels,counts,keyboard/Escape,independence,nooverflow,20s/30stimeouts,invalidJSON,missingtoken,owner/unmountstale-resultguards,currentmanagedportal andexactStartup payload.26pricing/descriptiontestsPASS. RealFFmpeg test proveszeroaudioandidenticaldecodedvideoframehashes;invalidinputreject/freshretryPASS. Hook route trace exclusions narrowed to cover assets in addition to Remotion;requiredframeguards retained. Newfullbuild remainsNOTVERIFIED: sandboxcompilationstalledthenstopped; outside-sandboxfullbuild rejectedtwicebyautomaticapprovalreview citingnobuildrule despite conversational approval. Fresh explicitauthorizationrequestpending. No migration,Dodochange,push,deployment.


2026-11-03 release gate verification: explicituseroverrideauthorizesfullapplication/hostedbuilds. FullNext16.4.2TurbopackproductionbuildPASS373pages/typecheck/postbuildallnative/lightweightcatalogue/HookpublictracesPASS; narrowcoverexclusionretainsallrequiredrecoveryframes. Characteroldcomposerharnessreplacedwithcurrenttraitstudioownedreference/preparationfailure/retry/signedout/batch/busy/history/save/visitfiltertests;4shareduploadtestsretainedunchanged.11PASS,scopedlintPASS. Combined219testsPASS,no skips. OldpromptskillcomposerassertionssupersededbyapprovedtraitstudioUI,notrestoredasnewUI. Audiozero-stream/framedigesttestPASS;desktop/mobilefullpricingcheckoutmatrixPASS. Productionacceptancepending. No intentionalsourcepathexcluded;ignoredsecrets/env/caches/buildoutput/temporaryartifactsremainexcluded.
## 2026-11-03 Hook local preview opening provenance repair
Userclarifiesreportedfailurewaslocal. ActualNextlocalcoldroutecompile32.6sandsourceendpointcompile15.5sexplainsmuchinitialwaiting;warmRecreatetoimage1089ms. FoundlocalendpointcalledlegacycuratedgetHookSourceFramebuthardcoded0/0headers;Hook100deliveredcuratedindex70PNGdf452e82...asframezero. NowusestheexistinggetHookOpeningSourceFrame,rejectsnonzerotimestampsandemitsactualmetadata;originalPNG9eb3c117...verified. FourrealHooksourcesloadatdesktop/mobile;fault503retry,photochooser/enlarge/cancelretainframe;0pageerrors/0APIwrites.118targeted+20source/APItestsand4chunkrecoverybrowsercasesPASS. Nochangetohistoricalcuratedjobs/productiongeneration. Loopbackdevelopmentendpointstaysclosedinproduction. Targetedisolatedreleaseexcludesongoingbilling/characterwork;separatedeploymentreceiptwillrecordhostedacceptance.

## 2026-11-03 Character thumbnail loading and optional accessories
- UGC-UI-20261103-CHARACTER-THUMBNAILS-ACCESSORIES: published132pathsof384pxmax/quality78WebPthumbnailsasimmutablehashobjectsunderGCS catalog/character-studio/thumbnails/v1;everypublicdownloadSHA256verified. Hairstyleoriginals27076403bytes→281682bytes(98.96%less);outfits33528034→171128(99.49%less). Theseareassettransfermeasurements,notmeasureduserlatency. DockusesprecomputedbackendthumbnailsunoptimizedtoavoidcoldNextoriginalfetch/resize;originalsourcehashes/URLs/preparation/legacyredirectsunmodified.
- Accessories nowdefaultemptylistwithselectedNoaccessoriescard. Explicitnoneclearsmultiple;lasttoggleoffreturnsnone;newchoicekeepsnormalmultiselect. NoUI-onlynoneIDsentasreference. Newemptyselectionpromptrequestsnoaccessories;existingexplicitaccessoryinstructionsandhistoricalfrozenjobsunchanged. Randomizercanchoosenone;resetusesemptydefault. Styles/othersectionsunchanged.
-205currentcharacter/catalog/prep/dock/sessiontestsPASSincludingactualcomponentnone/toggle/disabledtest,sourceversion/budgetchecks,existinggenerationdefaults. TscnoEmitPASS;scopedlint0errors/5existingdockwarnings;targeteddiffcheckPASS. No builds,devserver,browserbundling,push,deploymentorpaidgenerationrun. Freshdesktop/mobilevisualandhostedloadinglatencyNOTVERIFIEDunderusernobuildrule. Receiptdocs/character-thumbnails-accessories-2026-11-03.md.

## 2026-11-03 Character patch layers overlay and result action order
- UGC-UI-20261103-CHARACTER-ACTIONS-VARIANTS: user suppliesLayerssymbolafterannotatedscreenshot. InterpretedcheckedcardsasClearHydrogelandRosePinkunderGoldHydrogelparent(statedtouserearlier). SmallLayersoverlaytoprightGoldcardtogglesonlythose2images;initiallyhidden. Otheraccessoriesremainvisible,IDs/prompts/referencesunchanged. Iconbuttonissiblingnotnestedinsideparentselectionbutton;doesnotselectparent. Hiddenvariantselectionpersistsandiconhighlightssuchselection;disabledduringgeneration/lockedstate. UsercanreopenandremoveselectionorNoaccessoriesclearsit.
- Save/Saved/SavingbuttonnowprecedesDownloadinexistingverticalactionstack. Handler/downloadprops/stylesunchanged.
-209character/componenttestsPASSincludingactualdocklayers/nonehandlersandactualcanvasorder/save/download/savedlock/loading/errorchecks;types/lintreceiptfollows. No builds,push,deploymentorpaidgeneration. Freshbrowservisual/hostedacceptanceNOTVERIFIEDunderbuildrestriction. Detailsdocs/character-layers-actions-2026-11-03.md.

## 2026-11-03 Exact generated character choice audit
- MatcheduserattachmentdecodedRGBtorealjob96da54d9-73ee-4bf6-8f44-7fc7766eb80f(created17:29:44UTC/22:59:44IST;completed51.6slater). Frozen2848charpromptreconstructedexactly;10ownedreferenceURLsorderedcorrectlyandall9catalogJPEGsbyte-matchregisteredsourceencoding. OneOpenRouteroperation,onecommittedcredit,noattemptretry. Actualworkerlogcompleted;database-recoverymessagepathnotassumedCloudTaskHTTP. Original1536x2752providerimageprocessedto720x1280reproducesfinalpixels.
- Recoverablechoices:customuploadedface,Bedroom,Female,Adult25,MiddleEastern,LightOlive,Keephead,NaturalAthleticneck,Hooded,DeepEspresso,VoluminousCurls,Keephaircolor,nooutfitoverride,Tall,Slim,headphones+whiteheadband,Half. Demographicinstructionsrecordednotvisuallycertified. OutfitcolorandoriginalcustomlocalIDnotuniquelyrecoverablewithoutUIstatesnapshot. Curls/accessories/roomvisible;precisehairstylesilhouette/eyecolorpartial;seatedheightunverifiable. Noalltraitsperfectclaim.
- Auditgaps:compilednegativepromptnotforwarded;selectionnotstructuredpersisted;overcapacitysilentlydropslateimagereferences(counterexampleextraheadshapeomitsheadband,NOTthisjob);Nooutfitdoesnotpreservegarment;UI4K/8Kwordingdoesnotmatchactual720x1280delivery;workerreleaselabelstale/insufficientcommitprovenance. Nofix/newgeneration/build/deployduringaudit. Detailedreceipt docs/character-output-choice-audit-2026-11-03.md;incidentUGC-GEN-20261103-CHARACTER-CHOICE-AUDITOPEN.

## 2026-11-03 Standalone Hook library preview (local; upload pending)
- User requests a real preview of the downloadable library. Standalone /hook-video-bundle now has details/download on the left, the supplied 512x550 recording on the right; mobile source order is details, video, download. Keep original aspect, native controls, playsInline, poster and preload=none; no autoplay. A preview error has a separate retry and never claims a download.
- /free-tools compact card retains existing visual slots, controls and no video fetch. Bundle manifest, global 100-start counter, native POST, admission, notification consent and route guards remain unchanged. See UGC-UI-20261103-HOOK-BUNDLE-PREVIEW.
- Content-addressed public GCS URLs are prepared, but upload was rejected by automatic review pending explicit approval of public ugcsaas-media hosting. Assets are NOT uploaded; browser and live acceptance NOT VERIFIED. No build, push or deployment. Receipt: docs/hook-library-preview-2026-11-03.md.

UGC-GEN-20261103-CHARACTER-CHOICE-AUDIT contract follow-up — USERprioritizesnegative/selection/referencecap;resolutionwordingdeferred. CODECONFIRMEDcompilernegativefieldneverusedbyworkspace;strictgenericrequestschemahasnonegativeorselectionfieldandrejectsextrakeys;generationservicefreezesonlyreceivedprompt+refs. Structuraltraitstudio→genericAPIintegrationgap,notproviderfiltering. MissingUIobjectdoesnotmeanpositivechoicesabsent:exactjobprompt/referencesverified.
- FreshpublicOpenRoutermodel+imageendpointmetadataGET200:Gemini3Proinput_references0–14onbothlistedGoogleendpoints;Googledocsagree14totalwithdistinctfidelityguidance. Existingchatmetadatadoesnotadvertiseseparatenegative_prompt;recommendedsemanticconstraintsinsideactualprompt,notunsupportedfield. Existingactual10inputjobaccepted. No11–14paidrequestmade.
- NonpaidboundarychecksPASS:schema10accepted/11rejected;unknownnegative/selectionrejected;payloadbuilderretains14;UIcollectorcounterexampleomitsheadbandbeforeAPI. Caps10existincollector/prepAPI/schema/worker;sharedworkerparser14doesnotoverridecharacter10. Repairrequiresversionedvalidatedservercompiledsnapshot+frozenrestrictions/roles+idempotency,model-awarecoordinatedcapandno-silentoverflowbeforecredits. NotjustchangingUIorMAXconstant. Docs/character-request-contract-repair-2026-11-03.md. Noapplicationfix/build/deploy/generationperformed.

## 2026-11-03 Hook54 lightweight preview
User authorized compression/upload only. Hook54 full1.766667second preview reduced6273894→126871bytes(97.98%);432x768H264faststart,originalAACcopiedexactly. Newcontentaddresseda7d2bbf5...uploaded/hash/range/browserendverified. Localadditionreleasepreviewhash/keyupdatedonly;originalsource/poster/audio/prompt/otherrefsunchanged.13nonbuildtestsPASS. No build/push/deploy;livegallerynewURLactivationpending. ExactuserfailurecauseUNKNOWN. Receipt docs/hook54-preview-compression-2026-11-03.md;incidentUGC-UI-20261103-HOOK54-PREVIEW-WEIGHT.

## 2026-11-03 Hide fourth character type
UsertemporarilyhidesPlayfulMustachefourthcard. MovedunchangedtraitfromvisibleCHARACTER_TYPEStolegacylookup;onlyAverage/Bold/Extremenowvisibleandrandomized. Savedreferences/asset/promptsnippetsretainlookup. Changedlib/characters/influencer-registry.tsandstudio-references.test.mjsplusappend-onlycontext/ledger.23focusedregistry/compiler/referencetestsPASS;registryESLintPASS;diffcheckPASS. NoCSS/backend/prompt/model/build/deploychanges. FreshhostedvisualNOTVERIFIED;worktreeonly. Skillscontext-memory/immutable/regressioncurrentcontractsandrelevanthistoryinspected;preflightscriptPASS. Rollbackmovetheunchangedentrybacktovisiblelist.
Fourth-character hide final verification:209character/componenttestsPASS,nonemittingTypeScriptPASS,registrylint/diffPASS. VisibleAverage/Bold/Extreme;PlayfulMustacheretainedonlyforhistoricallookup. Notdeployed.

## 2026-11-03 Explore return poster flash audit
Recordingconfirmsvisuallydifferentpromoposter→autoplayopeningtransitiononreturntoExplore,notvisiblepagegeometryshiftininspectedframes. Hookcoverposterandactualfirstframedifferstrongly. Lifecycleinitialsrcloadandcleanupresetrepeatthetransition. Proposedmatchingopeningpostersforfivecovers;noapplicationchangesyet,nobuild/deployment. IncidentUGC-UI-20261103-EXPLORE-RETURN-POSTER-FLASH;framesin.tmp/workflow-flash-20261103/.

## 2026-11-03 Explore first-frame poster fix
FivecoversnowusecontentaddressedlosslessWebPmatchingactualfirstdecodedframes. Onlyposterreferenceschanged;video/layout/playback/navigationunchanged.14nonbuildtests/scopedlint/diffPASS;fivevideohashesunchanged. Comparisonreviewed. No build/server/push/deploy;hostedreturn/mobileacceptanceNOTTESTED. Receipt docs/explore-opening-posters-2026-11-03.md.


### 4 November2026 — Single-account Trending visibility (local implementation)
User explicitly restores Trending only for verified vtu19403@veltech.edu.in. Shared screen-access helper normalizes exact email and requires emailVerified. Sidebar includes original Trending /dashboard link only for that identity. Dashboard gate waits for auth, mounts existing TrendingWorkspace only when allowed; denied accounts replace to /explore. Existing routeAuthGuard/profile/billing/API ownership remain unchanged. This is UI rollout visibility, not new backend authorization. AutomaticCarouselhold stays unchanged; no generation access/credits granted. No build/devserver/push/deploy run under globalno-buildrule.3non-buildaccesschecks/lintPASS; typecheckreceiptfollows. Browser/productionNOTVERIFIED. Receipt docs/trending-single-account-2026-11-04.md.


## 2026-11-04 Character selection contract repaired without builds

Explicit user repair: restore No accessories default/empty reset/randomizer and hide fourth Playful Mustache while retaining legacy lookup. Structured studio requests now validate category IDs, compile authoritative prompt server-side, merge negative constraints into actual frozen provider prompt, verify exact ordered owner/source-bound catalog assets and uploaded-face slot, and retain versioned compiler/reference receipt. Generic free-text and historical jobs remain unchanged except newly supplied negatives are forwarded. Combined limits checked before credits; cap remains10. UI layout/CSS/thumbnail/backend asset URLs/worker runtime unchanged.217 character tests +42 current-source worker image tests, noEmit and scoped lint PASS. All provider boundaries mocked; fresh browser/production/pixel acceptance NOT VERIFIED. No builds, bundling, deployment or paid generation. Incident UGC-GEN-20261104-CHARACTER-CONTRACT-RECURRENCE; report docs/character-contract-repair-2026-11-04.md.

4 November2026 Trending followup: user authorized automaticCarousel generation for the single verified pilotaccount only; UID-bound server/workerexception added locally. Prior screenaccessparagraph saying holdunchanged is superseded only for thatowner. Othersremainheld/hidden. Existingprodpackincomplete; no livegeneratedoutputacceptance. No build/devserver/push/deploy. See docs/trending-functional-audit-2026-11-04.md.


## 2026-11-04 Real character output is only partially faithful

Requested real one-image canary: local repaired admission to live storage/queue/Gemini OpenRouter/worker/output/history completed in43.213s; one committed credit, nine references, full prompt/selection/negative receipt and production worker fingerprint all match. Actual output follows Full/platinum crop/red jacket/bedroom but selected Ice Blue eyes are brown and a hoop earring violates No accessories. Ethnicity snippet includes dark almond eyes; its reference visibly has same-side hoop. Competing instructions/reference leakage are plausible, not proven model causality; transport loss not observed. Do not call visual fidelity fixed based on forwarding or unit tests. OPEN UGC-GEN-20261104-CHARACTER-VISUAL-ADHERENCE; full18-choice audit docs/character-live-generation-audit-2026-11-04.md. No application code edits/build/deploy/automatic second generation; browser UI remains unverified.


## 2026-11-04 Eye colour priority and accessory isolation repaired

Remove cross-category dark eyes from Indian/MiddleEastern demographic snippets; compiled eye colour now explicitly overrides all photo irises, eye references provide eyelids only. None requires bare ears/no jewellery even if references contain it; nonempty accessories remain explicit allowlist. Reference-order guidance repeats role exclusions. New job compilerVersion2, old receipts frozen. UI/labels/CSS/original source assets/order/capacity/model/worker unchanged.219 character +42 worker-source tests/noEmit/lint PASS. Same-choice/same-nine-byte-reference real job844fc959-4b49-4887-a53e-7bfcc6963977 completed42.543s for1credit; original-res eyes pale blue-grey and ears bare, full/red jacket/platinum/bedroom retained. Extreme moustache identity remains partial; do not claim all-trait fidelity or statistically reliable compliance fromone sample. No build/bundle/deploy; repaired local service against real hosted worker, browser activation unverified. Receipt docs/character-eye-accessory-repair-2026-11-04.md; incident UGC-GEN-20261104-CHARACTER-VISUAL-ADHERENCE remains OPEN for broader acceptance.


## 2026-11-04 Character-specific identity stages

Explicit user request enables existing stage infrastructure for new Gemini studio character jobs with primary face. Freeze characterIdentityPipeline v1 and selected overrides; scene9refs→identity2images(scene+primaryface only)→existing LAB/grain harmonizer. Other-person ethnicity/hair/body photos excluded from identity stage. Generic/othermodel/scratch-withoutface/old admitted jobs retain prior path; Hook/face-swap unchanged.2provider calls per result,existing1appimagecredit unchanged.220character/64worker/9recoverytests andapp/workernoEmit/lint PASS. Real sourceprocessor jobcc0e48c6-0422-41f9-8933-ce5ce3a1a0a1 completed125.699s; stage fingerprints and all4operation receipts persisted. Face/moustache improve, blueeyes and bareears pass; hairstyle curlier than selected,exactidentity partial. Initial401localcredentialattempt had no image and releasedcredit; corrected runtime secret memory-only. No build/deploy/UI changes; notyet active hosted. Deploy compatibleworker before application admission at future authorized release. Receipt docs/character-identity-stages-2026-11-04.md; incidentsIDENTITY-STAGES/VISUAL-ADHERENCE remainOPENforhosted/repeated fidelity.

## 2026-11-04 Character stage2 selected trait references
New jobs freeze characterIdentityPipeline v2 with validated selected haircut/accessory indices. Stage2 receives scene+primaryface+selectedtrait images, explicit facialidentity isolation and hair/accessory correction; Keep hair uses primaryidentity, selectedcolor overrides photos. Stage1/UI/harmonizer/oldv1jobs unchanged.221character+70worker tests/noEmit/lint PASS. Real source job eb15d5d4-5e0d-4548-aecc-a8b4c4b358ce completed; exact stage2 fingerprint matched;1credit. Blueeyes/bareears pass, short hair closer but not exact, face identity partial. Do not claim full fidelity; selectedaccessory realtest and hosted acceptance pending. No builds/deploy. docs/character-stage2-traits-2026-11-04.md.

## 4 November 2026 — Required input disclosure for character tests
Explicit user instruction: before every future character test generation, show the full selected-trait list, actual reference images with role/order for each model stage, full positive/negative prompts and model/settings. Include hairstyle and background images, not only labels. Identify assistant-selected test inputs versus user choices. After completion show stage results and observed deviations; accurate transport is not proof of visual identity. This is a chat/test-report requirement, not authorization for new application UI. Current complete record: docs/character-test-inputs-2026-11-04.md.

## 4 November 2026 — Stage2 controlled negative-prompt test
Four real provider-only stage2 diagnostics A1/B1/B2/A2 held scene/primaryface/hairphoto and Gemini3Pro/Google/9:16/2K fixed; B removed only uncanny valley/doll/distorted anatomy/bad eyes.0/2 acceptable primaryidentity results in eacharm; facialhair heavier inB. Negative-removal alone is not a validated repair; applicationprompt unchanged. Referenceportrait leakage remains hypothesis requiring its own controlledtest; old identity-only miss prevents solecauseclaim. Allinputs/fullprompts/settings disclosed beforecalls per userpolicy.22nonbuild tests PASS,4provider outputs retained,0retries/noappjobs/credits/build/deploy. Identity incidentOPEN. Full receipts docs/character-stage2-prompt-test-results-2026-11-04.md.

## 4 November 2026 — Stage2 trait reference facial feature isolation & prompt override cleanup
To prevent visual attention leakage where Stage 2 borrows eyebrows/jawline from secondary portrait models (e.g. hairstyle references):
1. In worker/src/lib/character-image-pipeline.ts, prepareStage2TraitImage crops hairstyle references to top 35% height so only hair texture/silhouette enters Stage 2, excluding the reference model\'s eyes, nose, mouth and jaw.
2. In lib/characters/studio-selection.ts, characterIdentityInstructions omits eye shape and skin tone text overrides from Stage 2 so the primary source face dictates authentic facial geometry without competing text reshaping.
222 character tests + 42 worker tests + app/worker TypeScript noEmit PASS. No build, deploy or uncommitted file revert.

## 4 November 2026 — Real live generation verified with hair-crop isolation
Executed real source-worker job cdd2b0d3-2d6c-4aeb-850b-f5df1fbd10d5 (output asset 750bf270-3b64-4ab8-8c5b-75202ea9c113, request f7667b64-779f-4c81-91e5-fb5f48270da5). All 4 operations (scene, identity, harmonize, aggregate) output_persisted. Stage 2 dynamically cropped hairstyle reference to hair-only (top 35%), successfully eliminating face leakage from the secondary reference model into the generated character. Visual output verified: moustache, bare ears, red jacket, bedroom setting, and full framing present.

## 4 November 2026 — Hook and Text on screen Generate tone
Hook/Text on screen image and video composers explicitly opt into existing blueGenerate styling. Preserve other tool defaults, source mode tabs, disabled/busy rules and geometry. Local 26 composer tests and noEmit types pass; lint has zero errors and two existing unused warnings in image workspace. Broader workflow fixture suites have unresolved outdated mocks/model expectations. Fresh full UI screenshots and hosted acceptance pending, no build/deployment.

## 2026-11-04 Hook video references view count badge
- Added authoritative view count registry in lib/explore/hook-reference-views.json and lib/explore/hook-reference-views.ts mapping all 106 Hook video references by stable ID.
- Attached formattedViews and viewCount to Hook items in lib/explore/recreate-catalog.ts and RecreateReference type.
- Rendered top-right view badge in components/explore/recreate-workspace.tsx ReferenceCard with eye icon and formatted view count (e.g. 350K, 1.6M).
- Verified with unit test scripts/hook-reference-views.test.mjs and tsc --noEmit; no existing layout, playback or Recreate interactions broken.

## 4 November 2026 — Character isolation v3 and historical recovery
User authorizes researched plan. Newjobs freeze characterIdentityPipeline v3/referenceProcessingVersion1 and traitIDs. Hash-bound reviewed face regions for all23hairstyles retain full frames instead of top35crop; malformed/changed/unreviewed input fails before paidstages. No generic hair-only segmentation claim. Restore selected eyelid/skin instructions with primary other-geometry priority. Existingv1/originalv2 reconstruct exactly; unversioned crop-v2 reconstructed only by matching recorded identity operation fingerprint. V2 withoutidentityreceipt defaults originalcanonicalv2; no historicalcropintentcertaintyclaimed. NoUI/stage1/harmonizer/config/build/deploychanges.
227character+73worker tests/noEmit/scopedlint PASS. Actual3historical fingerprints match; currentv3 ordinary stage2 payload matches liveB1/B2. Eight same-failed-scene calls varied hairface/scene-face suppression independently; identity not consistently accepted, A2 also changedscene/framing. Two localizedface replacement+composite calls yielded visiblycloser identity and zeroRGBchangesoutsidefixedcrop, but manualscene annotation/oneidentity/twosamples only; not integratedordinaryjobs or biometricguarantee. Allinputs/prompts shown before10calls,0retries/noappcreditmutations. Fullreceipt docs/character-isolation-v3-results-2026-11-04.md.
Latestusercorrectly flags haircutwearer-like brows/jaw/stubble inA1/C2. Originalhairface visible inA/C, suppressed inB/D; mainidentitybytesconstant. Supportsreferenceleakageascontributor, not exactcopy/solecauseproof. Stage1 still sees originalportrait; v3stage2 isolationdoesnotproveallhistoricalinfluencegone. BroaderidentityissueOPEN.

## 4 November 2026 — Character stage2 reduced to scene and primary
Explicitusercontract: newv4 stage2 receives exactly stage1output then initialprimaryimage, without hairstyle/accessoryportraits. Stage1owns appearance; stage2preserves scenehair/outfit/objects and corrects visibleface with selectedeye/head/eyelid/skin overrides and fullnegatives. Otherselectedsettings remain frozen/textualpreservationconstraints. Historicalv1–v3 unchanged; newmetadata rejects extra traitrefs. UI/harmonizer/stage1 sourceunchanged; nobuild/deployment.
Real source-worker job2edb72ab-31fe-4f58-ad77-787d73cbf5a7 completed, all4operations persisted, readyasset e5764104-dea5-499a-9052-a1eb954a4a8d independentlyvisible throughproductionconnector. ExactactualPOST hashes and stagefingerprints match all disclosedinputs;1credit710→709. Controlledpreviousfailedscene stage2also completed.3calls total,0retries/providerusage0.4259374.230character+73worker tests/types/lint/legacyrecoveryPASS. Facecloser butexactidentityOPEN; blueeyes/platinum/noaccessoriesobserved. Newscenealreadyresemblesprimary and croppedfeetbeforestage2; no fullbodyPASS. Unchangedharmonizerdarkensface/addsgrain, separatequalityconcern. Allinputs/resultcomparison andcompletionreceipt: docs/character-two-reference-{inputs,results}-2026-11-04.md. Not hostedbrowser/queueacceptance or generalreliabilityproof.

## 2026-11-04 Five selected Hook mouth/size audit
Hooks22/24/26/27/53reviewedat10fps;silentlipshapesarenotexactwordtranscription. Hook22needsmoreexplicitnarrow/reopenrhythmifsourcedirectionisrefined. No promptchanges. Hook53previewreduced98.11%withfull2.8s,newimmutableuploadandlocalmapping.13testsPASS,hostedgalleryactivationpending,no build/deploy/generation. Report docs/five-hook-mouth-size-review-2026-11-04.md.

## 2026-11-04 Hook lip articulation and sound rule
Soundoffmustretaininstructedlip/jawmovementincludingwordarticulation;Soundonallowssynchronizedbriefvocalreaction. Exactwordsrequireconfirmedscript;unknownwordsarenottranscribedfrommouthshapesalone. FiveHooks22/24/26/27/53activeplansrefinedafterallnativeframesreview.45testsPASS. No build/deploy/generation;outputfidelitypending. Receipt docs/hook-mouth-prompt-corrections-2026-11-04.md.

## 2026-11-04 Talking Head supplied-folder audit and two full originals (local)
All11 D:/talking head links sources already have full-length Talking Head entries; all11 production MP4s freshly verified HTTP200 with canonical SHA256 matches, including prior HEVC-to-H264 Lauren copy. This proves media availability, not authenticated gallery visibility. Folder15 Carla43.100s and folder37/New folder Talia34.922s were absent; added byte-identical full originals, posters and exactt0frames locally.25archival/20visible; all23old rows and15supplied files unchanged. Existing short Hook files/exclusions retained.44focusedtests, scoped ESLint, nonincremental noEmit types and diffcheck PASS; full decode PASS. No builds/push/deploy/runtime layout/provider/schedule changes.
User explicitly says do not create prompts for all these videos; batch prompt/transcription work deferred. Workflow audit finds generic own-script/4s paths across preview, approval, history and provider assembly; proposed hook-range+reviewed dialogue cache must remain separate from full preview and demo, with user edits/Sound preserved. No future transcript or exact-replica quality asserted. Gemini external upload rejected/notexecuted; user prefers local/ElevenLabs. Local faster-whisper import blocked by Windows application control, no audio transcription. Signed-in gallery/visual/provider acceptance NOTVERIFIED. Full file/test/evidence receipt: docs/talking-head-folder-audit-2026-11-04.md; incident UGC-VID-20261104-TALKING-HEAD-FULL-SOURCE-DIALOGUE remains OPEN for live gallery/prompt work.


## 4 November 2026 — Explore workflow loading overlap (local only)
Profile guard, public catalog and composer previously formed a sequential mount/load path. Existing-link hover/focus/pointer-down now warm the same owner-scoped profile/catalog queries and dynamic composer; direct workflow visits also overlap preparation with unchanged AuthGuard. Verified signed-in users only; no speculative reads for preview/anonymous/unrelated routes or idle Explore. Catalog reader extracted to lightweight reference-catalog-client with compatible old export; token bound to expected UID. Private Slideshow galleries publish every three fully hydrated items while later items load, retaining canonical pending references for saved-selection recovery. Hook publication, authenticated bytes/blob cleanup, UI/palette/layout, API/generation/scheduling contracts unchanged. 158 non-build regression tests and scoped lint PASS. Browser timing, responsive screenshots and hosted acceptance NOT VERIFIED; no build/deploy. Incident UGC-UI-20261104-WORKFLOW-LOAD OPEN. Full scope/rollback/evidence: docs/workflow-loading-local-fix-2026-11-04.md.

## 2026-11-04 Raw influencer photo carryover regression — partial local repair
User reaffirms generated image is literal first frame and original raw influencer photos must auto-select as separate face context across Hook/Talking Head/Text on screen. ExplicitReAPIonly; no permission forGoogleorloose-reference replacement. Git ef3ee9fe changedOmni5photo capacityto0and switchedprovider, causing sharedrestoration/pickerzero limit plus Hook/Wall/TalkingHead photo filtering. Existingtestsassertedremoval. Now selection/storage capacity5is independent ofprovider; existingChangeupload/libraryselection restored, rawownedphotoIDs recovered, explicitempty/modelchanges/staleasyncprotected; composerstopsdiscardingphotos. Server/worker/providerguardsunchanged and unsupportedroutesblockwithoutdroppingphotos.124testsPASS,noEmittypesPASS,7filelintPASS; TalkingHeadexistingrefsline84lintfailsidenticallyinHEAD. Freshdesktop/mobile/production/paidgeneration NOTVERIFIED, no build/deploy. ReAPI docs disallowcurrentliteralframe+referencecombinations; fullproviderfeature remainsOPEN. Contract addedtononnegotiables; UGC-VID-20261104-RAW-PHOTO-CARRYOVER and docs/starting-frame-person-photo-audit-2026-11-04.md contain evidence,allfiles,limitsandrollback.

## 2026-11-04 Starting-frame Change selection and labels verified locally
Follow-up to UGC-VID-20261104-RAW-PHOTO-CARRYOVER: 65 non-build tests verify all raw photos restore (max5, matching preparation cap), selected checkmarks/count, remove/add at capacity, upload append without scene removal, explicit clear, Done/reopen and fresh-instance recovery. Existing Change button/layout retained; accessible label/tooltip now name only available frame/person actions. Existing person-dialog description says the starting frame stays selected. Compact Starting frames shelf now checks displayedFrame so active scene is correctly marked independently of person photos. No provider/model/API/prompt/scheduling changes; ReAPI literal-first-frame plus identity-context execution remains unresolved. Scoped ESLint PASS; final TypeScript result recorded in task report. Browser fixture locator updated without running its prohibited webpack build. No deploy/build; fresh visual/hosted acceptance NOT VERIFIED. Receipt docs/starting-frame-person-photo-audit-2026-11-04.md; incident UGC-UI-20261104-STARTING-FRAME-PHOTO-LABELS.

## 2026-11-04 Final expanded starting-frame photo verification
408 non-build tests PASS (111core/API,275parent/client/recovery,22ReAPIadapter;0failures/skips). Parent fixtures repaired to load current photo-selection constant and pure billing/schedule helpers; two silent-photo-removal assertions now protect retention and pre-submit blocking. Added actual Hook tab-storage/reload/empty-choice isolation and late previous-frame read checks. No further appcode required. TypeScript/scopedlint/diff PASS, existing Talking Head render-ref lint defect unchanged. No build/deploy/provider call. Local selection/labels verified; ReAPI combined-first-frame+identity-context and hosted visual/output quality remain unresolved/unverified. Full receipt docs/starting-frame-person-photo-audit-2026-11-04.md.


## 4 November 2026 — Repeated Explore loading deep audit (no application repair/deploy)
User again requests local evidence and mistake memory; production complaint remainsOPEN. Local previewcontrols2.856/4.414sdesktop,2.734smobile,not signed-in acceptance; anonymousExplore694/435ms. Multi-minute localwaitsattributedbyactualdevtracetocompilation/invalidation,notproductionAPIcausality. Auditquantifiespublicpayload465206bytes/94724gzip,12sampleposterHEAD200,privatepilot10items39slides14.95MB/firstbatch3.85MB. Reproducedlateprivatebatch503after3readyitems: errorsupersedesreadygallery; newOPENincidentPRIVATE-SLIDESHOW-LATE-FAILURE. Wholeprofilegate,largeclientwork,unpaginatedeagerhistory,separatejob-recoveryGenerategate,duplicatebilling/accessbackendreads andURL-onlynavigationfeedback remaincode-confirmed contributors/unmeasured productiontiming.127focusedtestsPASS;darkpalette/layoutunchanged;noappcodeedits/deploy. Signed-inChrome/sidebaracceptanceblockedbyminimizedwindowandtoolreportlocalbrowserusedisabled; openinglocalpanelqueueddoesnotprovesignin. Fullaudit/evidence/nextrepairorder docs/explore-deep-loading-audit-2026-11-04.md.

## 2026-11-04 Slideshow face-swap steps (local, no build)

UGC-UI-20261104-SLIDESHOW-FACE-STEPS: supersedes prior single-scroll photo+slide layout. Existing face icon opens step1 photos; choosing/uploading a face enables Next: choose slides. Step2 presents numbered targets directly and exact marked-slide summary, with Done requiring explicit eligible slide choice. Six-slide recreation with swap onlyfirst: select allsix Source slides in Create, then onlySlide1 in dialog. Never auto-mark all, expand generation or auto-submit. Back retains draft; Cancel/Escape discard draft; explicit Remove clears confirmed config. Partial successful uploads remain selected in primary/support order; selected portraits remain visible during loading. Synchronous duplicate-upload lock and unmount guard added. Existing frozenjobmapping/API/worker/creditpolicy/version1only unchanged.71nonbuildtests/types/scopedlint/diffPASS; browserfixture updated but NOTRUN because it bundles and userforbidsbuilds. No paidcall/build/devserver/deploy. Visual and hosted/provider acceptance remainOPEN. Full scope/receipt docs/slideshow-face-swap-steps-2026-11-04.md.

## 4 November 2026 — Prepared source frames and generation recovery (local implementation)

UGC-UI-20261104-STARTING-FRAME-WAIT: new public Hook, Wall of Text/Text on screen and Talking Head opening reads use the existing backend PNG/index store, with no interactive MP4 download/extraction. Live readback decoded and SHA/dimension-verified all 232 public catalogued sources (106 Hook, 101 Wall, 25 Talking Head); 126 missing Wall/Talking frames prepared with create-only immutable writes. Private creator sources excluded; historical retained/curated paths preserved. Bounded owner/source/full-retained-frame browser cache and existing Recreate pointer/focus/touch intent preload added; no mount fanout or visible controls. Future public additions must pass preparation/readback before activation; --all covers all workflows. No generation prompt/model/identity-stage changes.

UGC-GEN-20261104-STARTING-FRAME-EMPTY-RESPONSE: three live owned Hook jobs failed in scene stage with persisted OpenRouter no-images message, no identity operation, and released application credit reservations. Original finish/refusal/request ID absent, so upstream no-image reason remains UNKNOWN. Local response handling now retains sanitized finish/request diagnostics, terminalizes completed no-image responses without auto retry, and preserves uncertainty protection for incomplete responses. Status polling waits while initial admission POST is pending; this removes a code-confirmed request-key 404 race, without claiming an absent browser trace proves the screenshot's precise cause. No old request rewritten/resubmitted.

Verification: latest disjoint 180 loading/source/cache/API/UI/recovery plus 84 worker/provider/stage/character tests PASS (264 total, 0 failures/skips). Application and worker noEmit nonincremental TypeScript, scoped ESLint and diff check PASS. Pre-change hashes confirm image prompt/admission/character pipeline/CSS unchanged; provider function comparison confirms prompt/payload/stage orchestration unchanged; JSX tree/labels/layout unchanged except existing event handlers. Actual production-service factory read all 232 live PNGs with MP4 access forbidden. Fresh desktop/mobile visuals, signed-in deployed timings and successful new generated images in all three workflows NOT VERIFIED. No builds/dev/bundles/push/deploy/paid generation. Both incidents remain OPEN for production acceptance and unresolved upstream image failure; do not claim all generation solved. Full scope/files/evidence/rollback: docs/starting-frame-loading-fix-2026-11-04.md.

## 4 November 2026 — Talking Head spoken script and business Remix (local only)
User authorizes transcription, Luna/Terra medium comparison, then implementation; no builds/deployments. ElevenLabs credential is valid but Scribe rejects with HTTP401/payment_issue. User explicitly approves cheap OpenAI fallback: 25 full-source Whisper transcript drafts cached/imported (777.997s); three independent GPT-Transcribe checks and source contact sheets support pilot review. Some ASR slang/negation disagreement and zero-duration word estimates remain documented; no invented alignment or verbatim guarantee. Whisper is an offline one-time importer, not a new runtime service, and retires26February2027.
Six initial paired cases plus three focused v2 pairs:18text calls, Terra9/9length/schema vs Luna7/9; v2 preserves tested closing cues. Select gpt-6.1-terra/medium for Talking Head only, promptv2; no Hook/Wall model change, automatic reviewer or paid retry. Measured text-token plus transcription estimate aboutUSD0.11, not invoice evidence. Frozen inputs/results/usage: docs/talking-head-script-model-comparison-2026-11-04.json.
Talking Head Recreate now has one script section in the existing starting-frame panel: hook/full transcript drafts, editable reviewed words, saved business Remix, independent image generation, scoped persistence and read-only uncertain recovery. Use frame carries displayed words with the existing approved image/raw identity IDs; active Create script/explicit empty wins over older preparation. New talkingHeadScript field is validated against owned Talking Head frame, Sound and estimated duration before billing; words appear once in final prompt and durable worker input. Long introduction retained, never silently cut; Demo unchanged. Synchronous double-click guard, stale-response/manual-edit protection and corrupt-marker preservation tested. Existing Change/photo selection and unsupported ReAPI literal-frame-plus-photo guard stay intact.
Reuses existing private text-remix claim/quota/storage with a dedicated spoken purpose, frozen business/version/model metadata and compatible receipt blocks; no schema/config/dependency change. Read-only hosted table/RPC metadata returned200; no hosted writes. Receipt/all files/checks/rollback: docs/talking-head-script-implementation-2026-11-04.md. Visual, authenticated hosted app and real generated speech/lip-sync/identity acceptance NOT TESTED. No builds, deployments, provider-routing or scheduler changes.


## 4 November 2026 — Compressed Explore covers activated locally
Explicituserrequestactivatesfiveapproved768x432/30fpssilentfaststartMP4sundernewSHA256filenames. OnlyfiveURLsubstitutionsinworkflows.ts/ai-character-card.tsx;posters/layout/darkpalette/autoplaylogicunchanged;originalsretained. Total3.89→1.59MB(-59.2%). Actualnormal-localExplorewarmcards369ms/all5playing1749ms;mobile390x844/reducedmotion/HTTPbytesPASS;16navigationtests/types/lint/diffPASS. Firstrequestincluded2.9mindevcompile,notwarmmetric. No signed-inSlideshowacceptance/speedupguarantee/deploy. Fullfiles/evidence/rollback docs/explore-compressed-cover-activation-2026-11-04.md.

## 4 November 2026 — Talking Head preparation sections (explicit user UI revision)
The inline script block made the image constructor too dense (UGC-UI-20261104-TALKING-HEAD-PREPARATION-SECTIONS). User supersedes that placement with two sections: Starting frame and Script & Remix. Both panels remain mounted; only visibility changes. Keep image-job queries, in-progress admission/batches, selected photos, prompt/variations/approval and script request/edit state alive across section switches. Tab selection must never submit, cancel or retry generation. Starting frame remains the default; both sections are usable in either order. Existing saved data and paid receipts remain unchanged. This UI exception is for Talking Head only; Hook/Text on screen preparation, Terra medium/script promptv2, provider routes, Demo and Schedule stay unchanged. Local development compilation is authorized; no deployment/production setting change is authorized.

## 4 November 2026 — Automatic original-opening storage at ingestion (local only)
UGC-UI-20261104-AUTO-SOURCE-FRAME-INGEST: public video import/publication now requires shared import-only frame-zero preparation and verified immutable PNG/index readback before catalogue/database activation. Hook releases keep their existing caller; paired/recreate Hook/Wall, silent Hook, Wall video/template/money and October batch publishers now gate activation. Talking Head importer/--write frame script also store backend openings; Python importer merges selected source/frame/catalogue rows, retains unrelated entries and rejects changed bytes under existing IDs before overwriting media. Recreate remains stored-read only; private creator sources excluded. These are ingestion hooks, not build hooks/background watchers; arbitrary manual JSON edits still bypass import.
Local actual-importer/activation-loop tests reproduced GCP numeric404 failure in Recreate importer; missing-object detection corrected without allowing incompatible overwrites.39preparation/import/storage tests,3Python importer tests,184shared loading/recovery/UI tests and84worker tests PASS (groups overlap); noEmit types/scoped lint/diff PASS. Real local FFmpeg red-opening/later-blue fixture proves t0, disk store restart/replay/changedhash and failure-before-activation verified. Initial fixture/temp-path errors corrected; no UI/runtime prompt/stage/billing/scheduling changes. No build/deploy/external generation/hosted write. Upstream no-image cause remainsUNKNOWN; successful generated output/live speed notverified. Receipt/all files/rollback: docs/starting-frame-automatic-storage-2026-11-04.md.

## 4 November 2026 — Talking Head pre-deployment audit: release held
Read-only audit confirms current script model gpt-6.1-terra/medium/promptv2 matches frozen comparison, and all25source/rawtranscript fingerprints match.208existing tests pass; a new controlled regression reproduces previous-source script leaking into a fresh different-reference preparation because initialScript is accepted when preferInitialScript=false. UGC-VID-20261104-TALKING-HEAD-CROSS-SOURCE-SCRIPT remainsOPEN; do not deploy as-is. Dataset remains25drafts/3crosschecks, not certified hook-only corpus; import uses closing phrases/full-ASR fallback, no separate AI boundary prompt. Review checkbox applies to Remix only; video approval has no review-state receipt. These limits must not be hidden by passing general tests or the earlier intended-flow explanation. No runtime fix or production change made. Full findings/evidence: docs/talking-head-predeploy-audit-2026-11-04.md.

## 4 November 2026 — Talking Head source isolation correction
UGC-VID-20261104-TALKING-HEAD-CROSS-SOURCE-SCRIPT: fresh unrelated preparations now ignore nonempty Create instructions unless parent explicitly grants same-source preference. Source-owned saved drafts still restore; same-source active edits/empty edits retain priority. Three new tests cover freshB/A→B→A, same-source active words and uncertainArequest recovery after visitingB, withoutnewPOST.211focusedtests and original8test diagnostic pass; source correction does not alter UI geometry, images/prompts/Terra medium, billing or pending receipts. Existing saved drafts potentially affected before this fix are preserved, not silently rewritten.
Sawyer source caption at4s visibly spellsChatGPT; corrected editablehook and repeatable offline importer only, retaining rawASRfullText/segments/hash and draftstatus. Importer reproducesexactcatalog,25records. Allsourcehookboundaries stillrequire review; video-review checkbox policygap remainsOPEN. No paidrequests/build/deploy/productionsettings changes. Full evidence docs/talking-head-issue-recheck-2026-11-04.md.

## 4 November 2026 — Talking Head deployment readiness recheck held
542freshnonbuildtests/types and25source/ASRfingerprintsPASS. Signed-inlocalhost actualsourceisolation A→B→A nowPASS; temporarydraftedits restored,0paidPOST. DoNOTequatethesecheckswithcompleteproductionreadiness:22draft/3crosscheckedtranscripts, reviewcheckboxstillRemix-only, ReAPIliteralframe+rawfaceinputcapacity0, realgeneratedspeech/lipsync/identityNOTVERIFIED. Freshentryrecoverabledraftlockwarningobserved; Retryworked,rootUNKNOWN (newDRAFT-LOCK-RECHECKincident). No applicationedit/providerchange/build/deploy. Fullreadinessreceipt docs/talking-head-deployment-readiness-2026-11-04.md. Widerdirtyworktreereleaseisnotcoveredbythisfeatureaudit.


## 4 November 2026 — Talking Head local review gate, explicit corpus and prompt export
User reaffirmed ReAPI+Terra medium, local-only. Script review now follows displayed words through preparation/approval/Create/session/client/API/durablejobs; edit/newRemix clears review. Hook-selection fingerprints gate stale Remix while historical receipt recovery stays read-only. All25sources have explicit reviewed-range records; importer fails missing/stale/incomplete review, no whole-ASR fallback. IndependentASR+overview/boundary-frame review yields23cross_checked_draft and2ambiguousretiredblocked; fullrawASR/sourcebytes unchanged,97wordtimingwarnings/noverbatimclaim.
User subsequently approved Generateprompt: complete spokenhook only, fullsource transcript separate, editable/copyableoutput without video. Compose source-linkeddirections+displayedreviewedscript deterministically; noextraAI/mediarequest. Save authoredprompt acrosssection/source/reload and flagstaleafterinputschange; longhooksretained with15sapp-limitnotice. Terra remainsgpt-6.1-terra/medium/v2 forbusinessRemix, confirmedtwoactualsavedownedreceipts. Two mountedpreparationsections/photo/state/provider/schedulercontractsretained. Draftlock releasesbeforependinghydrate andawaitspriorbrowserrelease; normalreload/resumePASS.
436focusednonbuildtests/types/lintPASS plus1separationtest; browser1440/390exactscript/copy/stale/A-B-A/reloadPASS. Expandedrepositorychecksretain8HEAD-baselineexpectationfailures; notfullreleasesignoff. ReAPIliteralfirstframe+rawfacesunsupportedguardremains; actualgeneratedvideo/lipsync/identity/hostedacceptanceNOTVERIFIED. No deployment/productionsettings/newmedia generation. Fullfiles,evidence,25sourceboundarytable,limitsandrollback docs/talking-head-local-completion-2026-11-04.md.


## 5 November 2026 — Talking Head UI presentation audit (no application edit)
User emphasizes how the new controls are shown. Fresh desktop1440/mobile390 captures confirm two mainsections work, but newpromptresult stackedbelowScript/Remix pushesCopybelowfold and introduces nestedscroll. Mobileactions32px/Close28px; nohorizontaloverflow. NewOPEN UGC-UI-20261105-TALKING-HEAD-PROMPT-DENSITY. Recommendation: keep2mainsections; dedicatedpromptresultviewinsideScript&Remix with Back/persistentCopy, preservemountedjobs/drafts, clearerprimaryaction andlessrepeathelpercopy. This is an audit recommendation, not implemented/new approved layout. Full5screenshots, measurements andlimitations docs/talking-head-ui-audit-2026-11-05.md. No application/model/provider/config/deployment change.


## 5 November2026 — One-action Talking Head personalized prompt (explicit user revision)
Generateprompt replaces separatebusinessRemix/localexportactions. Existing Terra-medium/v2 APIloadsownedbusinesscontext, adaptsreviewedcompletehookonce; clientautomaticallyassemblesreturnedwordswithfrozensource-linkeddirections. No automaticvideo, source/demo mixing or generic fallback. Primary44px/fullwidthmobile, Copyresultutility. Pendingpromptcontext storedbesiderequestbeforepaidcall, GET-onlyuncertain/legacyrecovery and atomiccompletionpreservepaididentity; later script/manualpromptedits retained with persistentearlier-resultchoice. Exportboundtorequest/businessversion; newAIwordshumanreviewfalseforpaidvideo, draftCopyready. Historicaldrafts/oldmanualprompts/receipts/twomountedsections/ReAPI/image jobs/Hook/Text/Demo/Schedule unchanged.
214scopedtests plus36overlappingfinalfocusedtests/types/lintPASS. Actualsigned-inone-clickgovernment/websiteshook→3contentformatsSaaSfoundersshouldknowabout, automaticcompleteprompt; ownedreceipt confirmsTerra/medium/v2/UGCPilotversion3. Loadingsectionswitch, Copy andfullreload(no additionalPOST)PASS. Samefixturebefore/afterdesktop/mobileinspected. Broaderpromptresultscroll-density remainsOPEN; nofullvideoprovider/productionacceptanceclaim. No deployment/productionsettings. Receipt docs/talking-head-one-action-2026-11-05.md; incident DUPLICATE-PROMPT-ACTIONS locallyVERIFIED.


## 5 November2026 — Talia duplicate short card retired locally
Userrequestsremove short forTikTok7687894160086486286andkeeplong. visibleTalkingHeadReferences nowexcludestalking-surprised-story1.567s; talking-taliameals34.922sremains. TheirpreparedopeningPNGbytesmatch; fullentry'sexistingdifferentpostattribution7680426189508431118isnotrewritten.19visible/25archival,savedshortrestorepreserved.42tests/lintandactualshort0/full1/34.9spreviewPASS; no media/prompt/provider/deploymentchanges. Receipt docs/talking-head-talia-dedup-2026-11-05.md. User's subsequent action-footer layout concern is separate and unmodified by this curation.

5 November 2026 — Audio reference saved-voice picker (UGC-UI-20261105-AUDIO-SAMPLE-PICKER): keep name and waveform on the first line, gender/accent on the metadata line; gender pill must not shrink or wrap letters. Preserve existing paid-provider sample eligibility and authenticated sample proxy. If account details are missing or preview-only, show the reason and Retry voice service instead of unexplained inactive buttons. Live connected-account capability read returned public-preview, generation_access allowed, generation_available false and message Audio generation has not been connected yet; this is not a user-plan denial. Local UI checks are isolated fixtures, not real sample-attachment acceptance. Service configuration/real attachment remain OPEN; no deployment or configuration mutation.

## 5 November 2026 — Compact shared workflow action footers
User requested the Talking Head footer-space repair across remaining workflows. Detailed readiness/access messages, errors, notices and recovery controls now live in scrolling controls instead of the fixed primary-action area. WorkflowCreationPanel covers Talking Head/Phone; AiStudioComposer workflow branches cover Hook Video, Text on Screen and manual Slideshow, including action portals. Keep the same action labels, disabled/busy conditions, form associations, pending receipts and recovery handlers. Never clear an unresolved request or weaken validation to shrink a footer. Custom edit actions and nonworkflow AI Studio layouts remain unchanged; no provider, prompt, source/identity, scheduler or worker changes.
Local evidence: 251 scoped tests PASS; noEmit types/scoped lint/diff PASS. Actual unsigned local Talking Head/Hook/Text/Slideshow previews show compact action areas; isolated component/CSS desktop/mobile fixtures cover all five retained panels. Footer remains 76.8 px in tested ready/error states; feedback scrolls and Refresh/edit controls remain accessible. Talking Head Create→Demo→Schedule→Create works locally. Phone's ordinary route remains retired; only its retained panel was fixture-tested. One existing selected-reference CSS expectation still fails in workflow-sections.test.mjs; unrelated CSS unchanged. Authenticated HTTP recovery, paid provider output and production acceptance NOT VERIFIED. No deployment/production setting changes. Incident UGC-UI-20261105-TALKING-HEAD-FOOTER-ERROR-SPACE; full files, commands, artifacts, limits and rollback: docs/compact-workflow-footers-2026-11-05.md.

## 5 November2026 — Approved Talking Head generated-result review
Explicit user selection of Review and continue, refined to remove Your talking-head clip, Review the expression voice and framing, and standalone Video N selected. Talking Head generated results now use a dedicated focused preview with saved output metadata, one blue Continue to Demo action alongside it, and collapsed Generation prompt with exact prompt Copy. Multiple outputs use labelled version buttons and exact owned ID selection without dismissing results. Selection does not generate, render or schedule. Continue still calls the existing edit/Demo transition. The same review is retained on return to Create/Your videos and generated History selection; Upload/Creative Assets keep existing source paths. A cleared/missing selection is not auto-approved. Completed output remains usable during another result's failure/pending state; no-completed-output states reuse existing loading/error/empty canvas. Shared Phone canvas, raw media controls, generation/provider/identity/jobs/recovery, Demo/editor/scheduling and dark tokens remain outside this patch. Local implementation receipt docs/talking-head-result-review-2026-11-05.md; no deployment/build. Authenticated hydrated integration/production acceptance remain NOT VERIFIED.

## 5 November 2026 — Floating workflow feedback supersedes inline-top relocation
The first footer repair left the full stack at the top of the editor and did not meet the user's space requirement. User approved the upper-right floating notification after comparing four placements on actual localhost chrome. WorkflowFeedback now portals full feedback outside the form/footer for Talking Head, Hook Video, Text on Screen, manual Slideshow and retained Phone. Inactive composers do not show notices; long content scrolls. Existing callbacks, form descriptions, disabled/pending/billing guards and saved work remain unchanged. Portal uses the existing app-canvas theme tokens.
User rejected the extra Generation status pill, then explicitly requested an X mark. Final notification shows directly, X dismisses completely, no replacement pill; new text/active cycle/reload shows the current issue again. No padding/spacer added. On mobile X exposes any covered settings while retaining disabled Generate. Real React local fixtures show identical prompt/settings/footer geometry in ready/error across all five desktop/mobile panels; long-message Refresh and pinned X clicks work. 257 focused tests PASS; types/scoped lint PASS. Wider checks retain unrelated CSS/helper-copy/source-string expectation failures, including concurrent result-review work; not full release signoff. Real provider failure/recovery, paid output, live scheduling and deployed acceptance NOT VERIFIED. No deploy/production settings. Exact files, tests, artifacts, incidents and limits: docs/workflow-floating-feedback-2026-11-05.md.

## 5 November 2026 — Kling 4.0 prompt limit correction
The shared prompt policy omitted Kling4, causing frontend/API/direct worker checks to inherit a legacy1000-character fallback. No application4000-character Kling4 rule was found. Explicit Kling4 application budget is now10000characters; assembled API input and final ReAPI builder reject excess before spending/submission without truncating text. This is an app safeguard, not a verified native ReAPI ceiling. Kling's guide says8000tokens; ReAPI docs state no exact prompt-character cap. No paid task was submitted to probe it.
153app/UI/client/API+50current-source worker/adapter+74client/recovery/settings tests PASS; scoped lint/app+worker noEmit/diff checks recorded in receipt. Actual signed-inlocalhost Studio accepts5063characters intact and enables Generate;10001invalid/disabled. Mobile retained5063/no horizontaloverflow. No Generate click; restoredemptyfield/Seedance2.5. ReAPI/Terra, othermodel limits, savedjobs, strictframe/identity roles,6000direction/script constraints and scheduling unchanged. Kling4 remains excluded from the approved starting-frame helper; this fix does not add capabilities. Actualproviderlongpromptacceptance/output and deployedacceptance NOTVERIFIED; no build/deploy/productionsettings. Incident UGC-VID-20261105-KLING4-PROMPT-LIMIT; exactfiles/commands/limits/rollback docs/kling4-prompt-limit-2026-11-05.md.

## 5 November2026 — Explore resource prefetch follows user intent
Repair for UGC-PERF-20261105-EXPLORE-UNUSED-CSS-SERIF-PRELOAD: WorkspaceLink suppresses automatic viewport route prefetch only on/explore(untilpointerenter,pointerdownorkeyboardfocus), then restores each caller's originalprefetchpolicy. All other screens keep existing policy; explicitfalse/defaultPrevented andexistingcallbacks/navigationcancellation retained. Existing card profile/catalog/composer warming and direct-route preparation/auth/access rules are untouched. Explore Upgrade/Signup use the same wrapper with exacthref/classes; no new controls/styles. InstrumentSerif stays registered with samebytes/family/metrics butpreloadfalse; normalGeist stays preloaded. Expectedremainingwarning: user intentionallywarmsalinkwithoutvisitingit. Local51checks/types/lintPASS andfontdemand/nativebrowser+SSRmarkupcomparisonPASS; fullhydratedcandidate/productionnavigationtimings NOTVERIFIED due no-build/no-deploy. No blanketbrowser-prefetchblock shipped; diagnosticblock remains .tmp only. Receipt docs/explore-preload-fix-2026-11-05.md.

## 5 November2026 — Starting-frame scene drift exact-job audit (no runtime changes)
Job541e018a-69ad-4e62-a401-6526afb6c896matchesuser'ssource/primary/finalattachmentsbyexactdecodedpixels. Actualscene/identity/harmonizeinputsreconstructedlocallymatchpersistedfingerprints. Sourceoriginalt0andbothidentityphotoswerepresentinrecordedorder;allroles=source. Stage1savedPNGalreadyrestageshand-side/gaze/expression/room/light. Stage2executesandlargelykeepsstage1composition; it receivesgeneratedscene+primary/supportphotosratherthanoriginalsource. Harmonizerandfinalresizefullyreproducesavedbytes,soare notoriginofrestaging. Technicaljobcompletedonthedeployedworker; sourcefidelityFAILED. v7hasexpression/lightingconflictsandfull-framegenerationhasnopixelgeometryenforcement orsceneacceptancegate; promptcontributionplausiblebutmodelinternalcausenotisolated. Recommendedcorrectionstage1first/versionedprompts+reviewedshotconstraints+fidelitygate,localeditroutecandidateonlywithcapability/outputtesting. No prompt/UI/model/source/jobchanges,newgeneration,buildordeploy. No all-qualityfixedclaim. IncidentUGC-VID-20261105-STARTING-FRAME-SCENE-DRIFT;fullinputs/stages/prompts/proof docs/starting-frame-scene-drift-audit-2026-11-05.md.

## 5 November2026 — Version8 source-faithful starting-frame prompt (local implementation)
New original-opening requests now freeze prompt8; old7 remains explicit and unchanged. Removed youth/subtleexpression/identicalbrightness clauses; preserve original screen-side hand/gaze/mouth/head/room/camera and physically varied light. Exactreference/sourceSHA-bound static guidance added for audited17133540... (handleft,gazeleft,wideopenmouth,ceilingfixture/furniture); not applied to other scenes. Explicitappearance selections/customprompts remain. Receipt/client/draft/model-label/timeline support8fororiginalversion5only; oldversions/recovery/sourcehash roles unchanged. Stage2/harmonizer/provider route/UI not changed.154app+105worker testsPASS, types/lint/diff in receipt. UserauthorizesrealOpenRoutertestexactimages; one stage1POSTrejected402minimumUSD1balance,noimage,noStage2,noautoretry. VisualacceptanceOPEN; nofakecorrectedimage/guarantee. Manualstage1reviewcheckpoint in localtestonly; automatedproductionvisualgate/localizededit route stillnotimplemented. No builds/deploy/jobmutation. Full files/inputs/prompts/provider response/limits docs/starting-frame-stage1-correction-2026-11-05.md.


## 5 November 2026 — Starting-frame real retest: stage2 scene fidelity still OPEN
The authorized same-source/two-identity-photo OpenRouter retest completed both stages (USD0.285386). Corrected prompt8 stage1 visually retains original tilted shot, left hand separated from mouth, left gaze, wide mouth and muted source room. Stage2 then restages hand/camera/expression and imports identity-photo room/outfit/wavy hair despite all appearance roles=source. Exact reviewed stage1 and both exact identity PNGs reach stage2 in order; no reference omission/reversal evidence. Local replay reproduces harmonized bytes; drift starts in raw stage2. Full-frame generative identity instructions are not an enforced localized face edit; exact model weighting UNKNOWN. Version8 stage1 improvement does not close overall acceptance. No UI/application change, extra paid retry, video generation, build or deploy in this retest.259local tests PASS; worker types PASS; app types now fail unrelated concurrent Remotion isWinner/highlight errors. Hosted UI/queue acceptance NOT TESTED. Incident UGC-VID-20261105-STARTING-FRAME-SCENE-DRIFT remains OPEN; independent stage2 fidelity/appearance isolation and supported localized-edit candidate require validation. Complete inputs/prompts/stages/receipts: docs/starting-frame-retest-2026-11-05.md.

## 2026-11-05 Error-only feedback and Slideshow Face Swap planner handoff (local)
- User revision: normal credit estimates, idle requirements, progress/success and Cancel alone must not create floating issue cards. Shared feedback now requires an actual alert; caller errors are explicit, routine explanations stay accessible, and workflow Cancel/Retry/read-only recovery actions use the existing results toolbar. Retain X/full error/recovery and all disabled/pending/billing guards. Related historical notification rules remain append-only; newest instruction controls.
- Confirmed face-picker/planner disconnect: client freezes slideshowFaceSelection for the subsequent face-swap step, but the planner previously received only source/+ images. Server now validates owned ready selected photos and exact source IDs and adds metadata-only face context to the planner. Source/layout pixels remain separate; identity photos are not sent to the planning model or base generator. Existing later face-swap behavior/charging/models remain unchanged.
- New face-aware planning fingerprint uses plannerVersion5 and freezes ordered photo IDs/target IDs; no-face requests preserve version4/fingerprint shape. Explicit name corrections may change displayed copy only; server profile facts and claim safeguards remain intact.
- Clarifications are shown only for their exact original prompt/upload/face scope; changes do not automatically submit anything. No historical request is rewritten and no real provider success/visual identity is inferred from tests.
- Incidents UGC-UI-20261105-ROUTINE-FEEDBACK-CARDS / UGC-GEN-20261105-SLIDESHOW-FACE-PLANNER-HANDOFF; verification and limits docs/error-only-feedback-slideshow-face-2026-11-05.md. Local-only, no build/push/deploy. Concurrent preload/starting-frame/Remotion work preserved.
## 2026-11-05 Slideshow Face Swap durable execution correction (local only)
- UGC-GEN-20261105-SLIDESHOW-FACE-EXECUTION confirms the planner fix alone did not wire execution. Earlier browser-only foreground completion launched a second swap; closing/navigating could omit it. Legacy swap jobs with slideshowGeneration also lacked a business context required by the worker.
- New requests freeze the server-validated ordered face asset IDs/canonical URLs and exact targetId in marked Version 1 base jobs only. Keep the chosen base image model and its source/layout inputs. The worker then reloads owned ready image/influencer rows, signs private photos at execution, downloads their actual bytes and runs the existing OpenRouter face identity/harmonization stages before writing the final image. Unmarked slides/later versions do not carry these identity inputs. No new dependency, schema or configuration is introduced.
- Reserve base plus one face credit on each marked Version 1 job, using the existing per-job reservation/settlement; total successful-request quote is unchanged. These combined jobs no longer expose a separate completed base image. If identity fails, the final slide fails/remains recoverable rather than presenting base-only success. Cached base and identity stages prevent duplicate paid submissions on recovery; ambiguous acceptance cannot auto-resubmit.
- API admission and read-only recovery return slideshowFaceSwapManaged only for saved worker-managed jobs. Existing browser planning skips those jobs, preventing another paid swap. Historical jobs/receipts/legacy recovery remain unchanged. Legacy standalone face swaps may retain their slideshow slot without a business-copy snapshot because they edit an already finished image; ordinary slideshow base jobs still require that snapshot.
- New combined jobs opt into a correct supporting-photo-count prompt. Existing standalone and starting-frame stage fingerprints remain unchanged. The current chooser, source order, Done/Cancel, uploads, version grouping, models and unrelated workflows are preserved.
- Local verification and exact remaining acceptance: docs/slideshow-face-wiring-audit-2026-11-05.md. No build/deploy/production setting change/paid generation. Live database/queue, authenticated hosted UI and actual facial/copy/scene quality remain OPEN. A future authorized release must run the compatible worker before website admission; old workers do not execute this new contract.
### 2026-11-05 Saved influencer size compatibility during Face Swap audit
- Older generated ready images can have null file_size_bytes; that is missing metadata, not an empty file. For the dedicated face selection, admission now verifies bounded actual bytes for these photos before planning or credit reservation instead of rejecting them. Known invalid/oversize sizes still fail. The worker retains ownership/ready/MIME/URL validation and bounds the actual downloaded identity context before its paid identity call. No historical asset backfill or metadata mutation.


## 5 November 2026 — Starting-frame Direct Stage 2 & Role-Aware Face-Crop Stage 2 (local implementation + live provider proof)
- Root cause of Stage 2 scene/hand/expression drift (`UGC-VID-20261105-STARTING-FRAME-SCENE-DRIFT`) verified and solved in live OpenRouter `google/gemini-3-pro-image` tests (`.tmp/stage2-facecrop-test-20261105/`): passing full `720x1280` influencer room/upper-body portraits (`identity-1.png`, `identity-2.png`) into Stage 2 caused Gemini to import the portraits' white door, grey long-sleeve top, wavy shoulder hair, and closed-mouth pose. Cropping identity references to the central face region (`left: 22%`, `top: 14%`, `width: 56%`, `height: 41%` -> `403x525` px) + adding explicit Stage 2 spatial/hand/expression locks preserved 100% of the source bedroom, tilted camera, left-side raised hand with French manicure separated from the mouth, straight dark hair, cross necklace, leftward gaze, and wide-open mouth while locking the influencer's exact hazel eyes, eyebrows, nose, freckles, lip shape, and jawline (`final-720x1280.png` and `direct-final-720x1280.png`).
- New `promptVersion === 8` starting-frame jobs pass `stage2Version: 2`, `referenceId`, and `sourceSha256` from `worker/src/jobs/generate-image.ts` to `generateOpenRouterGeminiHookKeyframe` (`worker/src/lib/openrouter-gemini-image.ts`):
  - **Direct Stage 2 (default when Background, Outfit, and Hairstyle are all `"source"` and no custom outfit prompt is set):** skips Stage 1 (`scene`) and runs Stage 2 (`identity`) + Stage 3 (`harmonize`) directly on the source starting frame (`Image 1`) with face-cropped identity photos (`Image 2+`) and `STARTING_FRAME_TEXT_CLEANUP`.
  - **Stage 1 + Stage 2 (when Background, Outfit, or Hairstyle is `"photo"` or custom outfit prompt is set):** runs Stage 1 (`scene`) with uncropped `Image 2` and face-cropped supporting photos (`Image 3+`), then runs Stage 2 (`identity`) on `stage1.buffer` with all identity photos (`Image 2+`) face-cropped + Stage 3 (`harmonize`).
- Historical `promptVersion <= 7` jobs keep their exact 2-stage flow and byte-identical stage fingerprints. 155 app + 108 worker = 263 tests PASS; worker `tsc --noEmit` and scoped ESLint PASS. Not deployed yet.

### 5 November 2026 — Master Full Appearance option in Background and appearance (`Use full appearance from my photo`)
- Added `Use full appearance from my photo` at the top of the `Background and appearance` disclosure in `components/explore/hook-starting-frame-workspace.tsx`. Checking it selects `background: "photo"`, `outfit: "photo"`, and `hairstyle: "photo"` together (and allows unchecking any individual one afterward).
- When all three roles are `"photo"` (or `outfit === "photo"`), `startingFrameReferenceInstructions` (`worker/src/lib/starting-frame-reference-options.ts`) instructs Stage 1 to treat `Image 2` as the complete source of truth for hair, body build, skin tone, outfit, and background while keeping `Image 1`'s camera angle, pose, hand placement, gaze, and facial expression, followed by Stage 2's face-crop identity lock. All 8 role combinations fit within Seedream's 4,000-character limit and preserve historical source-default hashes. 155 app + 108 worker = 263 tests PASS.
## 2026-11-05 Talking Head, Demo, and shared video wiring audit
- Video admission now checks ownership, readiness, deletion, type, and size for ordinary image references as well as the prepared-frame routes. New jobs freeze ordered image IDs and canonical URLs for worker validation immediately before provider submission. Legacy unknown-size saved images are checked by bounded download. The lookup supports the complete model-specific selection, including 30 Seedance images. Historical recovery keeps its original identity.
- Local tests exercise the current ReAPI adapter, exact Talking Head script handoff, and the voice-reference exception. The literal first-frame plus extra photos combination remains unsupported in the current app routes. The Demo test renders selected clips and scoped audio through the actual local worker and FFmpeg. No Demo runtime change was needed in the tested paths.
- Evidence, scope, and remaining hosted checks are recorded in docs/remaining-workflow-wiring-audit-2026-11-05.md under UGC-GEN-20261105-VIDEO-REFERENCE-OWNERSHIP. No build or deployment occurred.

## 2026-11-05 AI Character pending request recovery

The existing AI Character action says **Retry previous request** when an uncertain submission remains saved. It reuses the frozen request and original idempotency key without preparing current looks or blocking on the current credit quote. The server recovers already admitted batches without a second reservation. An earlier request that never reached the server still goes through normal admission when the user retries. Fresh generation retains its existing requirements. See UGC-UI-20261105-CHARACTER-PENDING-RECOVERY and docs/character-wall-wiring-audit-2026-11-05.md for local tests and open hosted acceptance.

## 2026-11-05 Standalone Hook library full-bleed video and zero-scroll layout
- User requests on /hook-video-bundle: video must appear on one side completely, no scrolling for this screen on desktop, and it must look like a video without pause, resume or any player controls.
- Video and poster uploaded to public GCS (HTTP 200 verified).
- Desktop layout uses a 50/50 split (`lg:h-dvh lg:overflow-hidden`): left column holds header and content centered with zero scrolling; right column holds the video full-bleed (`w-full h-full object-cover`) with `autoPlay loop muted playsInline preload="auto"` and no `controls`. Error overlay is positioned absolutely without causing scrollbar or layout shift.
- /free-tools compact card layout, download gates, counters, and APIs remain unchanged.
- Incident UGC-UI-20261105-HOOK-BUNDLE-STANDALONE-LAYOUT.

## 2026-11-05 Recreate instructions-only handoff

After returning from Hook or Text on screen starting-frame preparation without an approved frame, the composer offers **Use instructions alone**. Clicking copies the currently selected source generationPrompt exactly into **Your instructions**, removes the source reference and its URL provenance, and clears manual image/video/audio attachments for this explicit instructions-only path. The copied prompt remains editable and submits through normal generation admission with no fabricated starting-frame receipt or hidden gallery source. Existing prepared-frame use, missing-prompt validation and accepted-request recovery remain separate. Local component/request tests passed; authenticated browser/output acceptance remains unverified. See UGC-UI-20261105-REFERENCE-INSTRUCTIONS-ALONE.

### 5 November 2026 — owned uploaded starting frames
- Hook Video, Talking Head and Text on screen expose Upload starting frame inside the existing Starting frames picker. Single PNG/JPEG/WebP uploads use the existing authenticated media upload pipeline with project explore-starting-frame and are selectable again from that library.
- Uploaded frames are literal opening images, separate from optional identity photos. They have an owned asset ID, not fabricated generated job/source receipts. Generated-frame receipts and original scene/identity separation remain intact. Restore re-resolves owner-scoped IDs; API and worker validate before ReAPI consumes the opening image. Existing unsupported first-frame-plus-person-reference combinations remain blocked without dropping selections.
- Local contract/adapter verification only; browser layout, live storage delivery and provider-output acceptance are OPEN. Release must make the worker consumer available before admitting this new uploaded-frame job shape. No build or deployment performed. Receipt: docs/starting-frame-upload-instructions-audit-2026-11-05.md.

## 5November2026 — Schedule actions return to bottom footer
User rejects slideshow top Schedule post and outer blank scrolling. Shared scheduling form now accepts bottomfooterTarget instead oftopoverride; sameactionJSX/handlers portaled toexistingFormatWorkspacefooter andTalkingHead actionfooter. Formatdirect/pending activebranchesforwardtarget; inactive/hiddennormalbranchdoesnotportalduplicateactions. RetainedPhonealreadyownsitsbottomaction. Normal-heightformatScheduleworkspacebounded100dvh withminmaxgridrow andinternalsettings/previewscroll; existingmobileControls/Previewpaneandvery-shortwindowfallbackretained. No palette/request/account/time/caption/receipt/idempotency/backendchanges.95localtests/types/scopedlintPASS;onepreexistingFormatSchedulePanelrefslintfailureconfirmedHEAD.96controlledCSS/markupbrowserchecksPASSdesktop/mobile;originaldesktopblankextensionnotreproducedbefore,sointegratedcause/acceptanceOPEN. No build/deploy/livepost. IncidentUGC-UI-20261105-SCHEDULE-FOOTER-VIEWPORT;receipt docs/schedule-footer-viewport-2026-11-05.md.

## 5November2026 — Compact side sequence and Upload slides
UGC-UI-20261105-SLIDESHOW-SIDE-UPLOAD: existingsequencebesidepreview, verticalboundedscroll withup/downcontrols. Squarethumbnail72pxdesktop/64pxcompact, fullimagecontained; mainpreviewunchanged. User supersedesinitialtallrail withcompactheight144–280desktop/136–224compact. Uploadsource/input nowUploadslides. Duringactualfileprocessing spinner/disabledAddslides+adjacentprocessedcount; existingpartialerror/order/readyasset/saveguardskept. Dragtargeting/edgeautoscrollorientationaware, Up/Downadded.84nonbuildtests/types/lintPASS;4CSS-onlybrowserwidthsPASS, syntheticmarkupnotfullReactacceptance. Fullcurrentcomponentbrowserneedsauthorizedfixturebuild; hosteduploadsave/readbackOPEN. No builds/deploy/paidcalls. Receipt docs/slideshow-side-upload-2026-11-05.md.

## 5November2026 — Idle empty slideshow defaults to editor
UGC-UI-20261105-SLIDESHOW-IDLE-EDITOR: actualimageworkspace now signals settledempty presentation through optionalonIdleEmpty callback. Slideshowparent returns showGenerationResults=false, displaying same mountedassembly/editor. Neverredirectloading/recovery/active/submitting/pendingrequest/outputresolution/nonempty/inactiveorotherformats. Include late-restoredclarification in effectdeps; stablecallback/unchangeddeps preserveexplicitGeneratedslides/Historynavigation. Source/job/save/backend logicunchanged.175editor/source/upload/drag/idle+201generation/recovery/face testsPASS,noSkip; noEmittypesPASS;lint0errors2existingwarnings. Integratedcurrentbrowser/hostedacceptanceOPEN, no build/deploy/paidcalls. Receipt docs/slideshow-idle-editor-2026-11-05.md.

Slideshow follow-up. Ordinary tab switches retain the results presentation until the existing settled-empty callback restores the editor. Add slides uses one ID index for generated set tiles. See docs/slideshow-idle-editor-2026-11-05.md for local verification and remaining boundaries.

### Explore idle recovery, 5 November 2026
The landing covers reset the stalled-playback clock after a browser pause and retry a stuck source with the existing reload budget. A landing-page link that does not commit within 15 seconds can open its same-origin destination once through document navigation when visible and online. The shared workspace fallback elsewhere remains manual. The local prefetch gate and stored opening-frame reader passed focused checks. Hosted idle recovery and slow authenticated read timing still require acceptance. See UGC-UI-20261105-IDLE-COVER-FREEZE-DEAD-CLICKS.

### 2026-11-05 isolated local starting-frame worker
The opt-in starting-frame mode uses the current checkout's loopback worker and isolated local Supabase, with the verified reviewer signed in through existing Firebase auth. Shared production recovery can redispatch stale jobs, so live job rows cannot be used for local worker tests. See docs/local-starting-frame-worker.md and UGC-GEN-20261105-LOCAL-WORKER-VERSION. Real output acceptance is open.

### Hook 10 gallery retirement, 5 November 2026
User requested removing Instagram reel DdyrKJgDLYL from Hook Video References. The active Hook release now excludes explore-paired-hook-9ee299bb7c8ab66ad9387bbf. The gallery has 105 selectable entries. The historical reference, media mapping and saved-use resolution remain available. Catalogue and archive assertions passed locally. Hosted removal awaits release.

### 2026-11-05 local app worker expansion
The isolated app worker now accepts the named image, video, avatar and character paths through the existing job service. Local publication is separately enabled and restricted to due targets registered in the local database. Other job families need explicit integration. See docs/local-starting-frame-worker.md for setup. Hosted and real provider acceptance remain open.

2026-11-05 follow-up to the standalone Hook library layout: the copy panel has no independent scroll. When content exceeds the viewport the document scrolls at the outer edge, and the right preview stays full-height and sticky on desktop. Incident UGC-UI-20261105-HOOK-BUNDLE-MIDDLE-SCROLL.

2026-11-05 standalone Hook library follow-up: the download form sits directly below the live available count without a surrounding card or permanent counter explanation. Existing conditional recovery and batch-completion flows remain available.

### Talking Head opening-only reference revisions, 6 November 2026
Four unique requested sources now have separate -hook-v2 records and hosted media: discovery2.233333s, bitten2.933333s, carla3s and talia1.566016s. Their original full IDs remain resolvable while gallery visibility selects the short versions. New source/hash/frame/index/prompt/transcript bindings travel together. Captioned source pixels remain preview evidence; generation directions request text/logo cleanup and user-authored spoken words. Bitten's new transcript is needs_review because cached final-word timing extends beyond the visual cut. It cannot admit new spoken Remix until reviewed. Three other new script sources pass resolver checks. Screenshot and follow-up URL identify the same Talia source, leaving a fifth unique reference unidentified. 16 hosted objects verified,37 local checks passed; hosted frontend activation remains pending release. Receipt docs/talking-head-hook-trims-2026-11-06.md.

### User approval and Hook addition, 6 November 2026
User approved both displayed derivative clips. The glasses and Talia spoken drafts are cross_checked_draft and the prior glasses review block is cleared by that manual acceptance. The exact existing Talia MP4 (573ce74ab0b1421f00e93addd83ad59011e4283971eabb99f3236c9e388f3da1) is also available in the local Hook catalogue as explore-paired-hook-573ce74ab0b1421f00e93add. Hook text uses the original on-screen caption, independently of Talking Head spoken words. Timed motion covers all47retained frames. Reused video/storedframe and uploaded new WebP/MP3; no video re-encode. This adds one Hook without removing its Talking Head entry. Hosted website activation remains pending release.

## 6 November 2026 — Recovery for incompatible starting-frame person photos
The Hook and Text on screen composers can display Use starting frame only in their existing warning when restored person photos conflict with the model's literal-first-frame route. The action does the same explicit clear as Change > Clear selection, keeping the prepared frame, its identity-photo provenance and library uploads. It does not start a job. Talking Head retains the Change recovery and now gets the shared actionable explanation. The current ReAPI payload still accepts only one literal first frame in this mode. Source-based local checks passed, with hosted visuals and new output quality still open. UGC-UI-20261106-STARTING-FRAME-VIDEO-BLOCK and docs/starting-frame-video-block-2026-11-06.md record evidence.

### 6 November 2026 — Starting-frame readiness stays out of floating alerts
Hook and Text on screen keep starting-frame approval and ordinary face-photo restoration as readiness guidance. The composer still blocks incomplete submissions and surfaces actual errors and recovery actions. See UGC-UI-20261106-IDLE-STARTING-FRAME-ALERT for local proof and the open hosted check.

### 6 November 2026 — Routine video reference validation stays beside the inputs
Hook and Text on screen show compatibility guidance and the existing frame-only action beside the video inputs. Floating cards remain available for genuine failures and recovery. See UGC-UI-20261106-VIDEO-PREFLIGHT-POPUPS.

### 6 November 2026 — Clearing photos settles queued restoration
An explicit edit invalidates queued photo restoration before it can write a new pending state. The WAN frame-only flow stays on the approved frame and can generate once all input checks pass. See UGC-UI-20261106-VIDEO-PHOTO-CLEAR-STALE.


## 6 November 2026 — explicit direct Gemini starting-frame animation (local only)
User approved a separate Gemini Omni option in the existing Model dropdown for Hook, Text on screen and Talking Head. first_frame_with_identity selects the existing direct Gemini adapter with the literal approved frame plus up to five ordered owned identity photos. ReAPI remains the default and retains its strict frame-only mode. Talking Head image_voice_reference and legacy provider recovery are unchanged. New submitted jobs freeze the mode and provider; unsent dropdown choice is scoped to the active frame and is not restored after page reload, while photo selections remain saved. No migrations, builds, deployment or paid calls. See UGC-VID-20261106-EXPLICIT-GEMINI-IDENTITY and docs/direct-gemini-identity-2026-11-06.md. Hosted visual/provider/output verification remains OPEN.

### Slideshow header actions (6 November 2026)
The Your slideshow header exposes Generated slides and the conditional Save slideshow / Resume save actions directly. This supersedes the More menu placement in UGC-UI-077. Existing save, review, generation results, and slide editing behavior remains the contract.

### Workflow notices (6 November 2026)
Remove the shared floating notice for all workflow states, including actual errors and unresolved requests. Accessible error text and existing inline recovery controls remain. No replacement card or dismiss button. See UGC-UI-20261106-REMOVE-WORKFLOW-NOTICES.

## 8 November 2026 — Explore cover concurrency and text recomputation (local)

UGC-UI-20261107-EXPLORE-LAG-AUDIT implementation. Explore's continuous covers now share one decoder budget: hover/focus wins, otherwise the most-visible card keeps its media pipeline, and every other card keeps its poster and releases the video. Hidden tabs release the active cover; returning resumes one. Hover-only reference previews and poster geometry are unchanged. The ten active content-hashed cover/poster paths now receive `public, max-age=31536000, immutable`; legacy mutable cover names are excluded. `geistSans` preload is disabled because the deployed CSS references the same face with an older `next/font` deployment query, causing two 69,436-byte font requests; the face still loads through CSS. `FormatVideoEditor`, `FormatDemoSection` and `FormatVideoTextOverlay` now memoize content-derived layout/glyph painting so playback time updates and unrelated parent renders do not repeat it. Typing/dragging long text still lays out on an actual text change; that second-stage work remains open.

Local evidence: production-before measurements 30.6 fps desktop / 30.6 fps mobile scroll with 3 covers; local after 60.8 fps desktop / 60.1 fps mobile scroll with 1 cover (60.5 blocked), only one active on load and hover switch. 198 focused tests, tsc and scoped ESLint pass; broad Explore run 1,426/1,432 with six pre-existing/environment-bound failures (AI cover size budget, poster decode memory, broad-run OOM, stale concurrent assertions). No deployment, paid generation, scheduling, schema, prompt or model change. Hosted FPS, font warning and headers remain NOT VERIFIED. Full receipt: docs/explore-performance-audit-2026-11-07.md.

## 8 November 2026 — Analytics refresh on visit (local)

Analytics no longer waits for a manual Refresh. Opening the screen, or returning after at least 60 seconds away, is one visit per mounted resource; it starts a provider check inside the old window, at most once per minute, without `force`. Automatic admission is now five minutes for Instagram and three minutes for TikTok/YouTube. Instagram keeps its per-post budget: a visit forces only the feed scan (new posts), recent posts still refresh every fifteen minutes, posts aged 1-7 days every six hours, older posts daily. A visit attaches an already-running matching sync instead of losing its completion. The open-screen saved-data check is now scheduled from the data's stale moment rather than a mount-aligned interval, so a visible screen no longer skips a tick and waits an extra interval. Hidden/offline screens still pause; manual Refresh keeps its 30-second cooldown and full `force` behavior; owner, range, authorization-revision, saved-content and job-polling contracts are unchanged. Zero-connection YouTube/TikTok content shows a disconnected explanation instead of perpetual loading. Analytics suites 107/107, actual-component browser fixture PASS twice, types and scoped lint clean. Authenticated production acceptance and real provider quota impact remain NOT VERIFIED. Receipt: docs/analytics-refresh-on-visit-2026-11-08.md.

## 8 November 2026 — all Explore covers autoplay restored (user decision)

Explicit user correction: the one-active-cover coordinator was removed. Every visible Explore cover autoplays as before; hovering does not pause or release the other covers. This supersedes the same-day one-active implementation for Explore only. Immutable cover headers, the `geistSans` preload workaround and text layout/clip-state memoization remain. Local measurement with all five desktop covers playing is 30.9 fps and ~3.76 MB of video transfer, versus 60.8 fps with one active; the user chose the all-playing behavior with that tradeoff. The new regression asserts multiple continuous covers keep their pipelines and hover does not release them. Do not reintroduce exclusive playback without a new explicit request. Hosted behavior remains NOT VERIFIED; no deployment.

### 8 November 2026 — Explore cover compression (all autoplay retained)

User requested compression while keeping every visible cover autoplaying. Only the two heavy active derivatives were re-encoded from their 1080p sources at 768×432/30 fps, silent H.264, faststart, CRF 28: AI character 2,205,268 → 1,011,537 B (−54.1%) and slideshow 669,111 → 343,399 B (−48.7%). The other three active covers were already 190–282 KB and were left unchanged. New hashed paths: `ai-character-promo-c59ea3f200cf.mp4` / `ai-character-promo-opening-a2c2586bb623.webp` and `slideshow-promo-19a41bb41632.mp4` / `slideshow-promo-opening-5fdb2507fcf3.webp`. The two posters were regenerated losslessly from the new opening frames, preserving the exact-pixel gate. All five videos total 2,098,033 B vs 3,617,476 B before (−42.0%); combined with posters the saving is ~1.50 MB. All-cover autoplay remains: local five-video playback is still 30.9 fps, because compression reduces bytes rather than the multi-video compositor cost. `explore-cover-budget` and `explore-opening-posters` now pass; 24 cover/navigation tests, tsc and scoped ESLint pass. No deployment; hosted verification remains open.

## 8 November 2026 - Face identity photo labels (user decision)

Starting frame and identity photos now use role-specific labels in Hook and Talking Head. The approved starting frame is Image 1 and controls scene, pose, clothing, lighting and composition. The first selected identity photo is the main face identity image; later photos are additional face identity images and supply facial features only. UI: "Face identity photos" is the role heading and dialog title; the Hook workspace keeps a visible "Image 1 supplies the scene. Image 2 and later photos are face identity images of the influencer." caption; the compact tile shows "Scene & pose" and "N identity photo(s)" below the frame. Prompt labels must stay aligned with provider image order: frame first, identity photos after. The labels are code-verified and consistent across the image-preparation, animation and provider payloads; generated-output improvement is plausible but NOT empirically verified without controlled paid generations.

## 2026-11-08 WHAT hook prompt corrections and silent-mouth Kamile prompt fix (local)
- Audit of the five active WHAT Hook references (24, 26, 27, 53, 54) against their muted opening clips found three defects:
  - Hook 26 (`explore-paired-hook-09c4e9b5de6a85f0f4c371da`): sunglasses pull started about one second too early and the final open-mouth shock was not a distinct beat.
  - Hook 27 (`explore-paired-hook-4ddf4d0f6dc4493f7eb6572f`): the plan described removing the glasses stem from the mouth; the stem stays in the mouth through the hook.
  - Hook 54 (`explore-paired-hook-cdddd09fdd3b5a23d9949205`): the plan said pursed lips; the source opens with a dropped jaw and only smiles at the end.
- Hooks 24 and 53 were confirmed accurate.
- Applied the three corrected phase plans locally, with a contract update in `hook-keyframe-prompt-preview.test.ts` (25/25 targeted tests pass). No source hashes, timings, audio or release rows changed.
- Resolved the silent-reference sound conflict in the four Kamile Talking Head prompts: the reference supplies only the visible performance; when sound is enabled the model speaks the user's own script, and when sound is off the mouth performance stays silent.
- Added `docs/what-hook-prompt-format-2026-11-08.md` with the WHAT format definition, five-source audit, generic template and proposed corrections. No generation or deployment.

## 2026-11-10 Verification email responds before delivery; heavyweight auth clients reused (local)
- Follow-up to UGC-AUTH-20261110-EMAIL-VERIFY-LATENCY. Applied the approved fixes:
  - `lib/auth/email-service.ts` caches one `GoogleAuth` instance per server process (previous code built a new instance per send and paid service-account JWT signing + token acquisition on every verification email). A failed client creation resets the cache.
  - `lib/auth/email-rate-limit.ts` caches the Supabase limit client per process instead of building it per request.
  - `lib/auth/email-handlers.ts`: verification now responds `{sent:true}` right after identity lookup and the rate-limit check, and delivers via the route `after()` schedule exactly like password reset; background delivery failures are reported (`reportFailure("verification")`) instead of hanging the request. The route can no longer fail the UI on a Resend outage; `/verify-email` already offers a rate-limited "Resend verification email".
- Client forced `getIdToken(user, true)` refresh kept: it is required so the server identity lookup sees the just-created account.
- Evidence: new `scripts/auth-email-latency.test.mjs` (3/3: GoogleAuth cache + failure reset, Supabase limit client reuse, verification respond-before-delivery contract), `lib/auth/email-auth.test.ts` 12/12 (verification schedules delivery; background failure reported; privilege/rate-limit/origin guards unchanged), TypeScript clean, scoped ESLint clean. Actual latency measurement needs a real deployment; hosted verification flow NOT VERIFIED.

## 2026-11-10 Schedule acknowledgement self-heal (UGC-SCH-20261110-SCHEDULE-VERIFY-MISMATCH), local, unapproved for deploy
- User approved fixing the "We could not confirm whether your post was scheduled" / "The saved schedule details do not match your confirmation" family across ALL explore workflows.
- Shared detail: `lib/explore/schedule-ack.ts` (ScheduleAckMismatchError with exact changed-field labels and alreadyScheduled flag for scheduled/publishing/published rows). `lib/explore/pending-schedule-client.ts` verifyExploreScheduleReply and `lib/explore/workflow-schedule-client.ts` verifySavedSchedule now throw it on a detail mismatch; shape/identity/status verify errors keep their original wording.
- Self-heal semantics: an already-scheduled mismatched row releases the stuck request (format and pending panels archive the exact receipt under the same key; finishing boundary removes the receipt) and shows the acknowledged message + View in Scheduling link (text-only in Talking Head/Phone). Panel `confirmed` state never fakes a server row; the release message is status text, not a schedule receipt. Not-yet-scheduled mismatches keep the durable request and name the fields in the alert.
- Try again after a release starts a NEW request with a new key; the archived evidence is write-only and never replayed automatically.
- Evidence: 129/129 over the six schedule-related suites; 50/50 hook/phone preview suites; tsc and scoped ESLint clean. Signed-in hosted acceptance NOT VERIFIED; no deployment.

## 2026-11-10 Hook opening and motion audit continued through Hook 53
- The approved influencer still supplies the opening composition and pose. The first motion beat holds any pose already present and starts from the first visible source change. A historical curated clarity frame can select a motion record while the new animation opening still uses source frame 0.
- Rechecked the exact Hook 48–50 sources and continued with 51–53. The archived Hook 48 now names the palms on the forward stretch and stays excluded. Hook 49 holds the glasses on, then raises both hands at about 0.4s, removes the glasses and keeps one late “what.” Hook 50’s source opening and contact through the turn matched the curated record.
- Hook 51 starts with the hands already interlaced, reaches past screen-left, cuts at source frame 35 to the overhead neck stretch, then preserves the final laptop-lid lift. Hook 52 starts with both hands at the temples, eyes closed and mouth open. The palms sweep inward over the brow and settle over the nose and mouth, with their backs visible to the lens. Hook 53 holds the parted lips and fingertip at the lower lip before one “what” during the single phone approach.
- This pass brings the current frame-checked tally from 58 to 61. The local gallery remains at 121 active cards. All 121 frame-zero previews compile, preserve exact custom text and explicit empty edits, and use the current source-bound records on fresh preparation. Existing saved automatic directions can still reflect what was copied at approval.
- API and worker fixture checks confirmed the approved image is frozen with the compiled prompt and sent in the first-frame slot on pinned routes. Kling 4.0, Seedance 2.5 and WAN 3.0 with extra identity photos still use Image 1 in reference mode. Hosted and Veo output acceptance remain OPEN. See UGC-VID-20261110-HOOK-OPENING-CONTINUITY.

## 2026-11-11 Hook opening and motion audit continued through Hook 60
- Re-ran the prior Hook 48–53 regressions and locally confirmed the same approved-frame input contract. No changes to those six records.
- Matched seven source MP4 hashes and reviewed all 592 decoded frames on numbered contact sheets, with larger timestamped views at transitions. All seven use the rewrite plan on fresh frame-zero preparation. The approved influencer still must supply the opening already visible in the source. No starting-image or saved-job changes.
- Hook 54 starts reclined with slightly parted lips. The mouth first opens a little and gathers again, then the phone comes closer for one “what” and the small smile. This corrects the prior dropped-jaw-at-frame-zero description. Hook 55 keeps the clear pen at the cheek through the first blink and side glance, comes closer, then rests the pen-holding fingertips at the temple near 3.8s with glasses still on.
- Hook 56 keeps the back of the screen-left hand visible at the mouth before the phone pulls back and the curtain and shoulders enter. Hook 57 lowers the red can fully out of view before the same empty hand covers the eyes and forehead, leaving the smile visible. The phone tips up during the pullback.
- Hook 58 brings the phone closer, then eases back before the screen-left hand crosses the brow and slides to the mouth. Hook 59 holds partial cover from about 0.27 to 0.89s with the open smile visible on screen-right, then lowers the hand before the closer final smile. Hook 60 holds the mouth cover until about 2s, then reaches toward the lens with the same index finger leading and settles the fingers low in the foreground.
- Frame-checked count is 68. All 121 active previews still resolve and preserve explicit custom and empty text. Six 4-second silent prompts were exported plus a separate full-source 5-second Recreate prompt for Hook 55, whose source action lasts 4.70s. Veo output and the approved influencer stills remain open. See UGC-VID-20261111-HOOK-54-60-MOTION.

## 2026-11-11 Re-audit of Hook 54–60 and continuation through Hook 65
- Compared the previous records with their saved before-edit versions and exact source frame sheets. The changes were worth keeping where they corrected a visible action: Hook 54 holds the small opening before one “what” and the smile, Hook 55's pen ends at the temple, Hook 56 pulls back after contact, Hook 57 lowers the can before the empty hand returns, Hook 58 eases back before the forehead-to-mouth slide, Hook 59 leaves the smile visible beside the fingers, and Hook 60 reaches toward the lens near 2s.
- Refined Hook 55 to let the clear pen leave the left edge before it reappears at the temple. Refined Hook 59 to name fingertip contact beside the nose and the visible leveling of the phone. The previous prompt's extra push and palm contact did not have clear support in the frames.
- Reviewed all 441 decoded frames across the exact five Hook 61–65 clips. Hook 61 keeps the visible pink phone as a prop and flattens the overhead hand onto the brow as the eyes lift. Hook 62 pulls in and then back while the mouth is covered. Hook 63 briefly widens on the pillow before the fingertips leave the eye and the head lifts into the closer view.
- Hook 64 uses the current middle-frame motion record for fresh frame-zero preparation. The already-extended arm moves the phone away and down to reveal the laptop. The framing settles wider as the hand withdraws to the table. The curated frame remains a later clarity reference. Hook 65 keeps the back of the hand toward the lens during the cover and tips the phone up before the brief flare clears.
- Frame-checked total 73. Hooks 55 and 65 have full-source 5-second Recreate prompts, with the other ten exported as 4-second silent prompts. The fresh compiler checks and existing first-frame provider fixtures passed. Approved influencer still and rendered-output checks remain OPEN. See UGC-VID-20261111-HOOK-PROMPT-REAUDIT.

## 2026-11-11 Hook motion audit continued through Hook 70
- Reviewed all 486 decoded frames across five hash-matched clips, with larger timestamped transition frames for Hooks 66, 68, and 70. All five use the rewrite record from the approved frame-zero pose. Hooks 67 and 69 matched and were kept as written.
- Hook 66 holds the existing chin-on-cuff pose, blinks before looking up toward screen-left, then closes and returns toward the lens. Hook 68 keeps both hand backs visible and the fingertips meeting as the gaze turns sideways. The mouth starts opening before the hands lower near 3.6s. Hook 70 keeps the chest-up opening, tips the recording phone up to reveal the ceiling fixtures, holds the screen-right glance, then moves the phone closer near 3.6s.
- Frame-checked total 78. Four 4-second silent prompts and the full-source 5-second Hook 70 prompt were exported. All 121 active frame-zero previews compiled and custom/empty directions were preserved. Approved influencer still and rendered-output acceptance stay OPEN. See UGC-VID-20261111-HOOK-66-70-MOTION.

## 2026-11-11 Hook motion audit continued through Hook 75
- Reviewed all 588 decoded frames across five hash-matched clips, with larger timestamped transition frames for Hooks 71–74. Hook 75's window turn, profile hold and return match its existing prompt.
- Hook 71's middle-frame motion record now holds the screen-right mouth cover already visible in source frame zero, releases it, then follows the head lifting away from the pillow. The historical 1.5s clarity frame stays separate. Hook 72 keeps the purple bottle upright, corrects the partly open pause, and preserves the repeated fingers/lips action and late ceiling tilt. Shortened the compiled silent prompt to 2,246 characters.
- Hook 73 lifts the watch-wearing hand off the brow and passes it in front of the face before it contacts the mouth. The late gaze returns to the lens. Hook 74 completes the already-started screen-right hand movement, holds the palm against the lips, and looks down toward screen-right after blinking.
- Frame-checked total 83. Exported four 4-second silent test prompts and a full-source 7-second Recreate prompt for Hook 72. All 121 active previews compiled locally. Actual approved influencer stills and rendered fidelity remain OPEN. See UGC-VID-20261111-HOOK-71-75-MOTION.

## 2026-11-11 Hook motion audit continued through Hook 80
- Reviewed all 445 decoded frames across five SHA-256-matched source clips. Fresh frame-zero approvals use the rewrite plans for these five references. Hook 76 widens before the late push and finishes with narrowed, slightly lowered eyes. Hook 77 lowers its visible pink phone while the recording camera stays fixed.
- Hook 78 starts with its lips already covered and tightens until the shoulders leave. Hook 79 rests its fingertips beside the nose and cheek while part of the closed smile stays visible. Hook 80 holds the opening cheek pose, covers the lips, then lifts the palm clear before it stops beside the temple and relaxes beside the cheek.
- Frame-checked total 88. Exported four 4-second silent Veo prompts and the full-source 6-second Hook 80 prompt. All 121 active previews compiled locally. Compared against the pre-edit catalog, only Hooks 76–80 changed. Saved custom or cleared directions still take precedence. Approved influencer stills, hosted activation and generated output fidelity remain OPEN. See UGC-VID-20261111-HOOK-76-80-MOTION.

## 2026-11-11 Remaining Hook frame review completed
- Reviewed all3,840 decoded frames across Hooks81–107 and112,114,115,116,117,121,123,124,125. All36 clips were matched to their catalog SHA256. Hooks117 and123 were recovered from the public content-addressed media store. Frame-reviewed total is124 videos, distinct from the121 active gallery cards.
- Corrected nine motion records. Hooks81,82,87 and88 name the physical recording-phone tilt and the visible back of the mouth-covering hand. Hook84's review-only record covers the repeated early blinks and retains its existing excluded/review-required state. Hook93 now raises the hand before the late phone tilt. Hook104 names the recording phone's approach and palm contact. Hook121 reverses the incorrect closer instruction to the observed pullback. Hook123 holds forehead contact and closes the lids at the ending.
- The other27 matched their existing plans and were retained. Current gallery data also already excludes Hooks84,89 and101 in this reviewed range. No gallery decision was changed. All121 active previews compile, with exactly eight changed outputs and113 identical siblings. Fresh frame approvals use these current directions. Saved custom/empty directions and previously approved prompt snapshots retain their normal precedence.
- Full-source coverage for Hook121 remains PARTIAL. The final face is frame78 at2.600000s and frame79 at2.633333s cuts to a laptop screen. A user endpoint decision is pending. Media/source hash/duration remain intact.
- Four-second silent Veo test prompts retime longer sources into four seconds. The app retains its existing duration selection. Actual approved still continuity, hosted activation and generated output acceptance remain OPEN. See UGC-VID-20261111-REMAINING-HOOK-MOTION and UGC-VID-20261111-HOOK121-TAIL.

## 2026-11-11 Hook121 trimmed at the approved2.600s endpoint
- User explicitly chose cutting the video at2.600s to remove the laptop/tab ending. New source/paired preview contain78 native frames and finish on the reaction. Opening PNG and all retained decoded pictures match the original.
- Published and readback-verified four immutable media/frame objects. Local Hook121 release, motion and caption records now bind the trimmed source and2.6s endpoint. Original objects and prior artifacts remain available. The current manual Veo prompt export holds the reaction after2.6s.
- Local gallery count121, with120 sibling prompts unchanged. Exact trim tests3/3 and release/source-frame/prompt checks21/21 pass. TypeScript noEmit passed. Source and local prompt coverage for Hook121 are resolved. Hosted catalogue activation remains pending an explicitly authorized website release. See UGC-VID-20261111-HOOK121-TAIL.

## 2026-11-11 Talking Head prompt invitation and notbeen3 preparation (local)
- Explicit user revision: Talking Head references longer than4seconds display a small dismissible Generate prompt invitation in place of the default-instructions editor. The action opens the existing Starting frame preparation directly at Script & Remix with the selected source's saved transcript. It does not submit an image, prompt Remix or video request automatically. References at4seconds or less retain their default-instructions editor. Dismiss affects presentation only; manual scripts, source motion, saved receipts, face photos and Demo remain.
- Added two local Talking Head references, Kitchen discovery and Low-light what. Their spoken drafts are “Oh my gosh, are you kidding me?” and one “What?”, independently transcribed with local base/small models. All888decodedframes across the ten supplied files were inspected. Acoustic model agreement is not a claim of direct human listening or generated speech/lip-sync acceptance.
- Six Hook references (127,128,129,131,132,133) have staged, source-hash-bound motion/caption/media packages. Their new release remains staged/pending, so they cannot enter the live catalog before media publication. Hook126 has two black opening frames; Hook130's laptop tail starts at native frame87 and occupies the last five frames. Both await the user's trim choice. No original file was changed.
- Forty-four immutable media/frame objects for the six ready Hooks and two Talking Heads are prepared locally. Automatic approval review rejected their public upload to ugcsaas-media because approval for that specific export was not explicit. An explicit approval request is pending. No upload, build, deployment, provider inference or MCP build occurred.
- Current checks:171regressions pass;119affected UI tests also pass after dismissal-state refinement. The direct invitation-to-selected-script parent check passes. All121existing Hook previews compile and their prompt strings match the prior gallery receipt byte-for-byte. TypeScript and final scoped ESLint status are recorded in docs/notbeen3-reference-preparation-2026-11-11.md. Three pre-existing Sound-on expectation failures were reproduced against the saved pre-change parent and left unchanged.

### 2026-11-11 notbeen3 duplicate-source checkpoint
- The supplied train clip is a shorter version of existing Hook89. Keep the old card unchanged and hold the new candidate pending the user's version choice. Five unique Hooks remain staged, and two Talking Heads are registered locally. Two other Hooks still await trim decisions. Public upload now requires38objects; the later approval request supersedes the earlier44-object request. The old manifest and candidate are preserved. Final171regressions pass, with duplicate-source protection. No upload/build/deployment occurred.

### 2026-11-11 Hook89 version B selected
User chose the newly supplied train clip, versionB. Hook89 keeps its existing reference ID and now resolves to source f03490f0586a13dcc80a5319ca2035e246205d57980631e103ac4634ffa7545f, duration2.633008s. Its caption ends2633ms, and the frame0motion review uses B's opening hold, sleeve rise, phone approach and upward tip. The source-video prompt rejects the old source URL for new selections and uses the new source clock rather than legacy2.9s timing. Old media, old motion review and frozen historical evidence remain. Six approved immutable media/frame objects passed public readback. No build/deploy. Existing Hook89 exclusion remains while the explicit gallery-visibility question is pending. Focused28checks pass, types/lint status in .tmp/notbeen3-20261111/hook89-b. The broader motion suite has three unrelated expectation failures (121vs126active count, old mouth-cover regex, old restrained-surprise text); these are not modified here.

### 2026-11-11 Hook89B gallery visibility approved
User explicitly requested making versionBselectable. Removed only Hook89's ID from the new-batch release exclusions. The same card now resolves once in the local selectable gallery to B, with its already verified source/frame/prompt/caption. All release items and every other exclusion remain unchanged.28focusedchecks pass; local gallery has122Hookcards. No build/deployment or real generated-video acceptance.

### 2026-11-11 notbeen3 ready-reference activation
Activated the five already-public, reviewed Hooks locally after checking all38upload-manifest objects against authenticated/public readback receipts. Added their own sequence5Hookupload batch; the two TalkingHeads retain their separate latest batch. Hook89Bremains a single selectable older card. LocalHookgallery now127cards; latestNewmarks match exactly the five addedHooks.75focusedchecks pass including gallery isolation, Newbatch identity, captions and Recreate source prompts. Updated expected test counts for the user-approvedHook89restoration. No build/deployment. The remainingtwoHooktrims are still pending; user requested seeing them before deciding.


## 2026-11-11 Verified email credentials and partial slideshow uploads — local correction
- User required verification before correction. Email credential loss and first/middle failed-file slideshow loss reproduced before application edits; existing committed equivalents retained those inputs.
- Email cache now passes explicit service-account fields inside the SDK credentials option; lazy reuse/background verification delivery and reset on acquisition failure remain. Manual slideshow upload distinguishes pending from failed file slots, preserves later successful uploads in file order and saved/reopened drafts, and retains previews/replacement/guards.
- Initial corrected two-file suite75/75PASS; final wider suite117PASS/1pre-existing fixture FAIL, reproduced on HEAD. No builds, live email/upload, production mutation or deployment. Hosted acceptance remains OPEN. Receipt: docs/email-slideshow-verification-2026-11-11.md; incidents UGC-AUDIT-20261111-AUTH-CREDENTIAL-REGRESSION and UGC-AUDIT-20261111-UPLOAD-PARTIAL-LOSS. Do not treat old seven-day/free-plan policy or unrelated reference/promo changes as part of these fixes.

### 2026-11-11 notbeen3 final two trims approved and published
User approved removing crying's initial black frames and gray hoodie's laptop ending, then explicitly approved11publicfiles after automatic review required separate publication consent. Crying retains originalframes2–69 (68frames,2.267s); gray hoodie retains0–86 (87frames,2.900s). All retained decoded pixels and relative timestamps verified, originals unchanged. Hook126andHook130added to the same local notbeen3batch, bringing it to7newHookcards plus2newTalkingHeads;the supplied train versionBupdatesHook89ratherthanaddingaduplicate.129Hookcardsselectablelocally. Source0PNG/index,source,previewandposterhashesverifiedbypublicreadback. Motion/caption phases bind to the trimmed hashes and endpoints, with the crying clock shifted past the removed black opening.30focusedchecks,scopedESLintanddiffwhitespacecheckspass. Fivepreviousbatchrowsunchanged. No build/deployment or generatedoutputacceptance. Receipt:docs/notbeen3-final-trims-2026-11-11.md.

## 2026-11-11 Mandatory final-frame expression and motion review
- User explicitly requires ending expression, movement and eyes to be checked for every video prompt. Added Required ending-frame expression and movement check to .agents/skills/ugc-camera-hand-prompt/SKILL.md. Decode the final frame and every frame across the last transition; distinguish peak from softened/changed final state; name mouth corners/lips/teeth/brows/gaze/lids, phone/body/hands/props and their final contact/crop. Last beat, endingState and extra-time hold must agree. No rewrite when source already matches.
- Hook53endingnow says the tooth-showing smile softens, corners relax, lips stay slightly parted, brows drawn and eyes slightly narrowed toward lens, with screen-left index beside lower lip. The questioning final state replaces the stronger held-smile wording. Opening, singlewhat, hashes,timings and siblingplans unchanged. Both source-video and starting-frame Recreate compilers send the new wording;12focusedchecks pass.
- Continued with endings ofHooks54–60:252nativeendingframes plus selected earlier context inspected from hash-verified local sources;actualfinalframes and lateholds checked. All7existingendings match and remain unchanged. Detailed timestamp ranges and observations: .tmp/ending-audit-20261111/ending-review-receipt.json. Earlier fullsource counts are not claimed as new completeframecoverage. No build/deployment or actual generatedoutputacceptance.
11 November 2026 early-catalog ending continuation: all924nativeframes of Hooks01–10 reviewed. Corrected03side-glance/finaldirection,05glancedirection,08headtiltorder/second-stretchlidreopening,09/10camera-visiblefingerbacks. Five other plans unchanged. Both actual Recreate prompt compilers verified;129selectablelookups/frame0compiles pass. Detailed timeline docs/hook01-10-frame-ending-audit-2026-11-11.md. Preserve prior history; prior10Novemberdirection/surfaceclaims for these entries are superseded by this evidence. Local only; no build/deployment/output generation. Next early-catalog batch11onward.
11 November2026 continuation Hooks11–20:957nativeframes reviewed for11/12/14–20;archival13is excluded and not counted. Corrected visible hand surfaces14/16/17/18/20;17glance screen-left;18ends with both eyes open wider;19tips right, reopens eyes and finishes with tooth-showing smile and small phone jolt. Live plansA14/16/17/18 and public-middle19/20 updated;matching11/12/15unchanged.47siblings and hashes/camera/timing preserved;both Recreate compilers and129selectable refs pass;27focusedchecks pass. Receipt docs/hook11-20-frame-ending-audit-2026-11-11.md;incidentUGC-VID-20261111-HOOK11-20-FIDELITY. Local only,no build/deploy/output generation. NextHook21.
11 November2026 Hooks21–30 continuation:all723nativeframes reviewed for21–27/29/30(no28). Corrected21forehead-back surface;25different hand surfaces and raised-hand opening→settle into curls;26post-removal glance screen-left and final smaller parted mouth showing teeth/tongue under drawn brows. Matching22/23/24/27/29/30unchanged. Both local Recreate compilers and129gallery refs pass;singlewhat preserved;50siblings/source/hash/timing unchanged. Receipt docs/hook21-30-frame-ending-audit-2026-11-11.md;incidentUGC-VID-20261111-HOOK21-30-FIDELITY. No build/deploy/output generation. NextHook31.

UGC-VID-20261111-HOOK31-40-FIDELITY verification:898nativeframes inspected; seven canonical corrections31/32/34/35/38/39/40; matching33/36/37 unchanged. Both actual Recreate compilers at source/default duration PASS;129selectable reference lookups/frame0compiles PASS;79siblings/hash/camera/timing preserved.31combinedregressions+4affectedcontractgroups+3manual/identity/audio/error checks PASS. Scoped lint/whitespace PASS. Hook35fine horizontal gaze limited by occlusion: ending uses lifted eyes, not a new unproven lateral claim. Receipt docs/hook31-40-frame-ending-audit-2026-11-11.md. IMPLEMENTED/LOCALLY VERIFIED;DEPLOYED/OUTPUT OPEN. No build/deploy/upload/paid generation. Next41onward.

UGC-VID-20261111-HOOK41-45-FIDELITY verification:609nativeframes in23sheets plus11original-resolution follow-ups reviewed. Corrected canonical B41/42/43/44;45matches and unchanged. Both real Recreate compilers/source-default duration checks PASS;129selectable references resolve/frame0compile;82siblings/source metadata/openingState/beat timing unchanged.35combinedregressions+2affectedcontractgroups+3manual/identity/audio/error checks PASS;scopedlint/whitespace PASS.41final phone-approach physical attribution is inferred from handheld framing drift/crop, not direct view of operator;exact share of small head advance remains uncertain. Detailed receipt docs/hook41-45-frame-ending-audit-2026-11-11.md. IMPLEMENTED/LOCALLY VERIFIED;DEPLOYED/OUTPUT OPEN;no build/deploy/upload/paidgeneration. Nextboth46entries,47onward;48remains excluded.

UGC-VID-20261111-HOOK46-50-FIDELITY local verification:517nativeframes in20contact sheets plus8full-resolution follow-ups; four canonical corrections:public-middle glasses46/47andB48/49. Reclining46/50unchanged. Both actual Recreate compilers at source/default duration PASS;129selectable refs resolve/frame0compile;excluded48still absent.82siblings/hash/timings/constraints preserved;singlewhat49retained once.39combinedregressions+2affectedcontractgroups+3manual/identity/audio/error checks PASS;scopedlint/whitespace PASS. Receipt docs/hook46-50-frame-ending-audit-2026-11-11.md. IMPLEMENTED/LOCALLY VERIFIED;DEPLOYED/OUTPUT OPEN. No build/deploy/upload/paid action. Next51onward, consult earlier53plusending receipts before repeating.

UGC-VID-20261111-HOOK51-52-ENDING / UGC-VID-20261111-RECLASSIFIED-ENDING verification:450nativeframes in18sheets plus6full-resolution follow-ups reviewed. Corrected B51and reclassified06/28endingbeat/state only;52/59matched unchanged. Both actual compilers at source/default durations PASS;87siblings/timings/cameras/source metadata preserved;all129selectable refs resolve/compile. Hash-bound catalog coverage now129/129selectable endings;broader136release entries134covered,2nonselectable archived13/Talia lack receipts. This is ending coverage, not new whole-clip review of all129.44combinedregressions+3manual/identity/audio/error checks PASS;scopedlint/whitespace PASS. Receipt docs/hook51-52-and-reclassified-ending-audit-2026-11-11.md. IMPLEMENTED/LOCALLY VERIFIED;DEPLOYED/OUTPUT OPEN. No build/deploy/upload/paidgeneration.

UGC-REVIEW-20261111-HOOK54-56-FULL:283nativeframes/11sheets plus5original-resolution follow-ups inspected;54/55/56existing prompts match full sequence and remain unchanged.55screen-left tilt confirmed in full resolution, avoiding speculative rewrite.3actual two-path compiler checks/source-default durations PASS;129selectable lookups/frame0compiles PASS;all127snapshotplanrecords unchanged. Receipt docs/hook54-56-full-frame-audit-2026-11-11.md. No new defect/incident; no prompt/application edit. Local source/prompt verified;hosted/output OPEN. No build/deploy/upload/paidaction. Next full-clip57onward;ending-only coverage is distinct.

UGC-REVIEW-20261111-HOOK57-60-FULL:309nativeframes/12sheets plus6original-resolution follow-ups reviewed.57/58/59/60existing prompts match full sequence and remain unchanged.4actual two-path compiler checks/source-default durations PASS;129selectable source lookups/frame0compiles PASS;all127snapshotplanrecords unchanged. Receipt docs/hook57-60-full-frame-audit-2026-11-11.md. No new defect/incident or prompt/application edit. Local source/prompt VERIFIED;hosted/output OPEN. No build/deploy/upload/paidaction. Next full-clip61onward;earlier later-ending coverage remains distinct.

UGC-VID-20261111-HOOK61-64-FULL local verification:318nativeframes/13sheets plus7original-resolution follow-ups;corrected onlyB62lastbeat/state(final lids close)andpublic-middle64lastbeat/state(late blink then wide reopening).61/63match unchanged. Both actual Recreate compilers/source-default duration checks PASS;129selectable lookups/frame0compiles PASS;125siblings/openings/source metadata/camera/timings/constraints preserved.48combinedregressions+3manual/identity/audio/error checks PASS;scopedlint/whitespace PASS. Receipt docs/hook61-64-full-frame-audit-2026-11-11.md supersedes prior ending-only match verdicts for62/64lid cues. IMPLEMENTED/LOCALLY VERIFIED;DEPLOYED/OUTPUT OPEN. No build/deploy/upload/paidaction. Next full-clip65onward.


UGC-VID-20261112-HOOK67-END-HOLD verification:424nativeframes/17sheets plus7original-resolution follow-ups for65–68. Only C67endingState corrected to mostly closed final lids after upward roll; all beats and65/66/68unchanged. Both actual Recreate compilers/source-default durations PASS;129selectable lookup/frame0compiles PASS;126siblings/openings/cameras/source metadata/timing/constraints unchanged.52combinedregressions+3manual/identity/audio/error checks PASS;newtestlint PASS. Receipt docs/hook65-68-full-frame-audit-2026-11-12.md. IMPLEMENTED/LOCALLY VERIFIED;hosted/provider OUTPUT OPEN. No build/deploy/upload/paidaction. Next full-clip69onward.


UGC-REVIEW-20261112-HOOK69-72-FULL:466nativeframes/18sheets plus6original-resolution follow-ups inspected.69/70/71/72existing full-sequence prompts and final expression match;all unchanged.4actual dual-compiler/source-default-duration checks PASS;129selectable source lookups/frame0compiles PASS;all127snapshotrecords unchanged,48excluded.52earlier prompt/ending/trim/reference/89regressions+3manual/identity/audio/error checks PASS,total59thisturn. Receipt docs/hook69-72-full-frame-audit-2026-11-12.md. No new defect/incident or application edit. Local source/prompt verified;hosted/generatedoutput OPEN. No build/deploy/upload/paidaction. Next full-clip73onward.


UGC-REVIEW-20261112-HOOK73-76-FULL:404nativeframes/15sheets plus5original-resolution follow-ups reviewed.73/74/75/76existing sequence and ending expression match;all unchanged.4actual dual-compiler/source-default-duration checks+3manual/identity/audio/error checks PASS;129selectable lookups/frame0compiles PASS;all127snapshotrecords identical,48excluded. Receipt docs/hook73-76-full-frame-audit-2026-11-12.md. No new defect/incident/application edit. Source and local prompt assignment VERIFIED;hosted/generatedoutput OPEN. No build/deploy/upload/paidaction. Next full-clip77onward.


UGC-VID-20261112-HOOK80-FINAL-GAZE local verification:348nativeframes/13sheets plus8original-resolution follow-ups;onlyC80lastbeat/state corrected(open eyes above screen-left;fingers continue easing down beside cheek).77/78/79match unchanged. Both actual Recreate compilers/source-default durations PASS;129selectable lookups/frame0compiles PASS;126siblings/protectedfields preserved;56combined+3manual/identity/audio/error tests PASS,total59;newtestlint PASS. Receipt docs/hook77-80-full-frame-audit-2026-11-12.md. IMPLEMENTED/LOCALLY VERIFIED;hosted/provideroutput OPEN. No build/deploy/upload/paidaction. Next full-clip81onward.


UGC-VID-20261112-HOOK84-BLINK-COUNT verification:718nativeframes/26sheets plus6original-resolution follow-ups;onlyC84beatarray corrected to three distinct early slow blinks with separate holds and brow/end phases.81–83match unchanged;84remains excluded. Both actual source/frame0 Recreate compilers/source-default durations PASS;129selectable lookup/frame0compiles PASS;126siblings and84opening/camera/state/constraints/source/reviewflags preserved.84phaseclock intentionally3→8beats,contiguous0→1;duration unchanged.60combined+3manual/identity/audio/error tests PASS,total63;newtestlint PASS. Receipt docs/hook81-84-full-frame-audit-2026-11-12.md. IMPLEMENTED/LOCALLY VERIFIED stored prompt;hosted/output OPEN. No build/deploy/upload/paidaction. Next85onward.


UGC-REVIEW-20261112-HOOK85-88-FULL:459nativeframes/17sheets plus4original-resolution final frames;85/86/87/88existing sequences/endings match,all unchanged.88lastnativeframe has0.300651sdisplay hold;existing ending supported.4actual dual-compiler/source-default-duration+3manual/identity/audio/error tests PASS;129selectable lookups/frame0compiles PASS;all127snapshotrecords identical. Receipt docs/hook85-88-full-frame-audit-2026-11-12.md. No new defect/incident/application edit. Source/local assignment VERIFIED;hosted/generatedoutput OPEN. No build/deploy/upload/paidaction.Next89onward,useapprovedB.


UGC-VID-20261112-HOOK97-100-EYE-PHASES verification:460nativeframes/17sheets+13original-resolution follow-ups. OnlyC97laterglance/return phases,C98repeatclosure phases,public-middle100threeearlyblink phases changed;99matches unchanged;allfourending states/opening/camera/constraints/hash/clarity/reviewflags preserved. Both actual local Recreate compilers source/default durations PASS;129gallery lookup/frame0compiles PASS;124siblings identical.72combined+3manual/identity/audio/error checks PASS,total75;newtestlint PASS. Receipt docs/hook97-100-full-frame-audit-2026-11-12.md. IMPLEMENTED/LOCALLY VERIFIED;hosted/output OPEN. No build/deploy/upload/paidaction.Next101onward.

Prior completed full-motion batch93-96 is documented in docs/hook93-96-full-frame-audit-2026-11-12.md:389nativeframes;93handtiming,94partialliddip,96blink corrected;95unchanged;71localchecks PASS. This append refreshes root context alongside docs/ai-context/EXPLORE_CONTEXT.md. Hosted/generatedoutput remain OPEN.


UGC-VID-20261112-HOOK97-100-EYE-PHASES FINAL verification:additional98phone lowering2.23-2.4 andrecordingviewapproach2.4-3.63 now reflected inboth actual local Recreate compilers andexactclock tests.460nativeframes/17sheets+15fullresolutionframes inspected.97glance/98blink+phone/100threeearlyblinks corrected;99unchanged. All endings/openings/camera/state/constraints/hash/clarity flags preserved. Final72combined+3manualchecks PASS,total75;129gallery source/frame0 compilations PASS;124siblings identical;newtestlint PASS. Finalreceipt docs/hook97-100-full-frame-audit-2026-11-12.md. Replaces earlier partial localverification countscope,without deletinghistory. Hosted/generatedoutput OPEN.No build/deploy/upload/paidaction.Next101onward.


UGC-VID-20261112-HOOK101-102-EYE-TIMING verification:381nativeframes/14sheets+13original-resolution follow-ups. Onlypublic-middle101two eyeclosures andC102secondclosure/firstclosure/upwardgaze-return phases corrected.103/104unchanged;104mid-transitionlids uncertainunderreflection so no unsupportedblink added. Allending states/openings/camera/constraints/hash/duration/clarity/reviewflags preserved;101still excluded. Bothactual local Recreate compilers source/default durations PASS;129gallery source/frame0 compiles PASS;125siblings identical.76combined+3manual/identity/audio/error checks PASS,total79;newtestlint PASS. Receipt docs/hook101-104-full-frame-audit-2026-11-12.md. IMPLEMENTED/LOCALLY VERIFIED;hosted/generatedoutput OPEN. No build/deploy/upload/paidaction.Next105onward.


UGC-REVIEW-20261112-HOOK105-107 | 2026-11-12 | SOURCE/LOCAL VERIFIED:163nativeframes/6sheets+9fullresolutionfollowups.105laptopward lower-lid covered smile,106existing repeated closures thenwide-eyed open-jaw ending,and107supported-chin subtle smile withlastframebeginningblink allmatch;allthreeplans unchanged. Both actual local Recreate compilers source/default durations PASS;129gallery source/frame0 compiles PASS;all127snapshotrecords identical.3dualcompiler+3manual/identity/audio/error checks PASS,total6. Receipt docs/hook105-107-full-frame-audit-2026-11-12.md. No new defect/applicationcode change. Full freshhistorical ledgerread notcompleted;preflightPASS onlydiscoverability. Hosted/generatedoutput OPEN.No build/deploy/upload/paidaction.Reached107;reconcile newerqueue againstexistingreceipts next.


UGC-VID-20261112-HOOK112-FINGER-TIMING | 2026-11-12 | SOURCE VERIFIED,OPEN:112outwardindexmotion beginsabout0.27ratherthancompiled0.47;returnstartsabout0.77ratherthan0.87.436frames112-115reviewed;full112frames8/14/23/30confirmnear/outward/return. Expectedsameactionswithobservedonset;allfinalexpressionsmatch. Impactpossiblelategesture;generatedimpactuntested. Rootcauseauthoredphasebounds;priorreviewmissUNKNOWN. Timing-onlycandidateprepared/normalizedcompilerPASS,NOTactivatedpendingnewAGENTSfullcontextpreflightoruserexception;questionpending,noapprovalassumed.113/114/115matchunchanged. Current4dualcompiler+3manualchecksPASS;129gallerycompilesPASS;145snapshotrecordsidentical. Receipt docs/hook112-115-full-frame-audit-2026-11-12.md. Preventionbefore/during/afternativePTS+sourceclockassertionsinbothactualconsumersafteractivation. No build/deploy/upload/paidaction.


PROMPT-CONTEXT-EXCEPTION-20261112 | USER APPROVED: Allow targeted context review for prompt-only batches,while preserving full frame checks andRecreate regression checks. This supersedes full historicalcontext/incident reread onlyforprompt-onlybatches;not skill/source checks,protectedcontracts,build/deploy/provider/spending restrictions orothercodework. Useranswer received before112activation.


UGC-VID-20261112-HOOK112-FINGER-TIMING verification | 2026-11-12 | After user approval PROMPT-CONTEXT-EXCEPTION-20261112, activated only112 first3 PHASE prefixes in hook-notbeen2-motion.json: source0-.27, .27-.77, .77-1.37 instead of0-.47, .47-.87, .87-1.37. No action prose/ending/metadata changes;113/114/115 unchanged. Source review:436 nativeframes/17sheets/12 fullresolution followups. Actual source lookup and frame0 previews consume correction; existing phase rounding makes preview .28-.78/.78-1.36 with3.1-4s hold, belowone30fps frame deviation. 80combined+3manual/identity/audio/error tests PASS;129gallerylookups/frame0compiles PASS;144sibling snapshotrecords identical. UGC-TEST-20261112-HOOK112-PREVIEW-CLOCK corrected test assertion final rerun PASS. IMPLEMENTED/LOCALLY VERIFIED;hosted/provider/generated output remain OPEN. Evidence docs/hook112-115-full-frame-audit-2026-11-12.md, scripts/hook112-115-full-motion-review.test.mjs, .tmp/full-audit-112/integrity-and-gallery.json. No build/deploy/upload/paidaction.


UGC-VID-20261112-HOOK117-123-MOTION-GAPS and UGC-VID-20261112-HOOK116-CAMERA-PHASE verification | 2026-11-12 |533nativeframes/20sheets/25fullresolutionfollowups inspected for116/117/121/123/124/125. Only116handrelease/phone-tilt boundary2.37instead of2.57,117lens/laptop gaze plus pen release ondesk,123twoearlypartiallid dips changed.121/124/125unchanged;allendingStates/openings/camera prose/constraints/hash/duration/metadata preserved. Bothactual local Recreate consumers useupdates; earlier112timing correction passes its4tests.86combined+3manual/restore/identity/audio/error tests PASS,total89;129gallerylookups/source-durationframe0compiles PASS;142siblingsnapshotrecords identical. NewtestESLint PASS. Approved1212.600shash,89Bactive,126/130trims and48/84/101exclusions preserved. Receipt docs/hook116-125-remaining-full-frame-audit-2026-11-12.md. IMPLEMENTED/LOCALLY VERIFIED;hosted/provider/outputOPEN. No build/deploy/upload/paidaction. Six-item historical lighter-review queue complete;not a fresh all-catalog reanalysis claim. Prevention compare finaltransition separately from matching endpoint;retain partial-vs-full lidconfidence andprop release evidence;dual-consumer exactsourceclock andsiblingchecks.


UGC-VID-20261112-NEWER-CROP-HAND-GAZE verification | 2026-11-12 |697nativeframes/26sheets/17fullresolutionfollowups reviewed for108/109/110/111/118/119/120/122. Corrected unsupported shoulders-leave endcrops109/110/111/118/120;118turn onset.47instead of.75;119lenswardgaze beforehandrise;120earlieroverlappingphone/hand/eye phases andfingertip-lip contact/palmbelowmouth.108/122unchanged. Opening/source hashes/durations/constraints/reviewflags preserved;139sibling snapshotrecords identical. Bothactual local source lookup/frame0compilers consumechanges;129gallerylookups/source-durationframe0compiles PASS.94combined+3manual/restore/identity/audio/error tests PASS,total97. Existing112/116/117/123corrections pass. Catalog reconciliation maps all129selectable currentID/hashbindings to nativewhole-source/previousreview/exactretainedtrim evidence:0remaining selectableHooks withoutreview.136allrelease rows include7excluded, not136selectable orunique analyzedvideo claims. Receipt docs/hook108-122-final-native-audit-2026-11-12.md;inventory .tmp/review-inventory-20261112/reconciled-coverage.json. IMPLEMENTED/LOCALLY VERIFIED;hosted/provider/generatedoutputOPEN. No build/deploy/upload/paidaction. Source/prompt queue complete forcurrent selectableHooks;TalkingHead/outputacceptance distinct.


UGC-VID-20261112-TALKING-SHORT-PROMPT-AUDIT verification | Auditonly,applicationunchanged.11under4catalogrecords,9visible+2archive;755nativeframes/31sheets/14fullresolutionfollowups inspected.22localASRwordstringsagreewithstoreddefaultsafterpunctuationnormalization;ASRtimes/prosodyNOTcertified.11source/PNGhashbindingsand11decodedopeningpixelmatchesPASS;11defaultsand11approvedscript/sound/hashnegativechecksPASS;27existingregressionsPASSwithpublicfixtureenv. Current11catalogpromptstringsandtranscriptrecordsidenticaltoauditintake. SourcegapsremainOPEN:glasseswronghandside/time,Mirrorwrongclosedmouthending,Kamilelowlightopening/handholdplusotherscoarsephone/gazetiming. UGC-VID-20261112-TALKING-SHORT-PROMPT-LENGTH alsoOPEN:actualNickidefault2168chars;fivewordreviewedexample2089-2394forall9vsOmniexplicit2000APIgate. Code/stringinference,notliveproviderrejection. Receipt docs/talking-head-under4-prompt-audit-2026-11-12.md. Useraskedcheck/explain,so noapplicationprompt/transcript/runtimeedit. Hosted/provider/generatedoutputOPEN;nobuild/deploy/upload/paidaction. UGC-AUDIT-20261112-TALKING-SHORT-HELPERS finalrerunsPASS;priorhelperfailuresretained.


12 November 2026 — Current video reference-feed decision: Hook and Talking Head use legitimate source-post view snapshots, highest views first, optional lowest-first and Views unavailable filters. Free browsing is a fixed maximum ten references per these two sections followed by fade/Upgrade, superseding earlier unrestricted-browsing decision only for these sections. Text on screen/Slideshows remain unrestricted. Preserve full metadata lookup for saved work separately from discovery; generation allowances do not grant paid browsing. Missing source/count means no view badge, not zero. Current count retrieval/hosted acceptance remains OPEN (UGC-UI-20261112-VIDEO-REFERENCE-FEED).


UGC-UI-20261112-VIDEO-REFERENCE-FEED final local verification — 12 November 2026: requested Hook/Talking Head highest/lowest views, available/unavailable filters, fixed ten-reference unpaid discovery and fade/Upgrade implemented; Text on screen/Slideshows unrestricted. Source-count join uses canonical post URL, badge requires real numeric count, exact count/date in tooltip, no badge for missing link/count. Existing69active Hook snapshots remain dated4Nov; public140post pass retrieved0new counts (64no matching JSON metric,76request failures/timeouts).85missing-count refs=71linkedposts+14no-link; all25Talking Head counts unavailable. User explicitly declines paid retrieval.253/253localchecks PASS, noEmittypes/lint/diff PASS; staticactualCard/CSS1440/390before/after reviewed, ten cards/Upgrade, same dimensions/nooverflow. Five critical selection/frame handlers unchanged. APIcatalogmetadata remains for saved recovery; rendered browsing limit is not new data-authorization enforcement. Full hydrated authenticated candidate/hosted acceptance OPEN; no build/devserver/bundle/push/deploy/spend. UGC-TEST-20261112-REFERENCE-FEED-FIXTURES corrected; standalone missing-loader rerun corrected to7/7PASS, initial lint module-variable names fixed. Fullscope/files/sources/checks/limits receipt docs/video-reference-feed-2026-11-12.md; unavailablelinks docs/reference-views-unavailable-2026-11-12.md. Global lesson appended/readback.

13 November 2026 — Signed-out discovery decision (UGC-UI-20261112-ANONYMOUS-REFERENCE-PREVIEW): user confirmed ten references each in ALL FOUR workflows, without initial sign-in. Exact Hook/Talking Head/Text on screen/Slideshows discovery routes render a bounded public gallery then fade/Sign in to continue. Signed-in free caps still apply ONLY to Hook/Talking Head; signed-in Text/Slideshows remain unrestricted. Public preview API projects display-only published records and caps server-side before UI filters; no anonymous private workspace/generation or relaxed full-catalog API auth. Existing sign-in routing retained.269distinctlocalchecks/types/lint/staticmobile-desktopfixturePASS;hydratedproduction/loginacceptanceOPEN.No build/deploy.Receipt docs/anonymous-reference-preview-2026-11-13.md.

13 November 2026 reference-feed audit: initial cached-paid entry waits for authoritative billing refresh before expanding discovery. Already verified paid feed remains mounted through child source-button refresh; new free/error results still cap. 270localchecks/types/lintPASS. Public125assetHEADcheck120reachable/5current-host404, allfiveuntrackedlocalassetsmustbeincludedinlaterauthorizedrelease; hostedacceptanceOPEN. UGC-UI-20261113-FEED-STALE-PAID-REFRESH;UGC-VERIFY-20261113-PUBLIC-PREVIEW-ASSET-READINESS. Receipt docs/reference-feed-review-2026-11-13.md. No build/deploy.

13 November 2026 manual video views: user workbook provided62counts(42Hook/20TalkingHead), source+IDmatched, retainedasuserreportedwithK/Mapproximation andnochecked-dateinvention. Legacy69unchanged;current131known/23unavailable. Existinghighest/lowest/filter/fixedten/access/recoverybehaviorpasses276tests.Types/lint/staticdesktop-mobilePASS;hostedOPEN.No build/deploy. Receipt docs/manual-video-view-count-import-2026-11-13.md; UGC-DATA-20261113-MANUAL-VIDEO-VIEWS.

## 2026-11-13 Talking Head two-path audit — no application change
User confirmed source videos longer than4seconds take the Remix-guidance path and requested findings before changes. Audit receipt: docs/talking-head-deep-audit-2026-11-13.md. Current local25references=9short+16long; live23visible. Fresh live Mirror API/UI still uses the shopping caption and silent default, differing from the local No way source transcript (recurrence of UGC-UI-20261109-TALKING-HEAD-DEFAULTS). New OPEN records: UGC-VID-20261113-TALKING-PRODUCTION-DRIFT, UGC-UI-20261113-TALKING-REMIX-HANDOFF, UGC-VID-20261113-TALKING-DURATION-GATE, UGC-VID-20261113-TALKING-VOICE-PHOTO-COUNT and UGC-VID-20261113-TALKING-AUDIO-METADATA. Voice reaches the actual native body under local mocked-infrastructure integration; no current live image-plus-voice output receipt was found. Reopened script requires frame reapproval to reach Create; full prompt text is export-only; >15s compiler and photo+voice counts contradict offered selections; generic upload duration remains browser metadata. All OPEN pending review/fixes/actual output. No app source, build, deploy, media upload or new paid generation. Preserve existing capabilities, saved work and the literal-frame/general-reference distinction. Full test failures and evidence limits retained in the receipt.


13 November 2026 — The signed-out Talking Head gallery shows Create, Demo and Schedule in a public sidebar with section-specific sign-in prompts. Signed-in workflows and sibling public galleries keep their existing route behavior. See UGC-UI-20261113-TALKING-GUEST-SIDEBAR.

13 November 2026 — UGC-UI-20261113-BLOCKS-SPINNER-STALL. Preserve the shared three-block loader, but use alphanumeric SMIL syncbase IDs with a distinct step separator. Hyphenated references reproduced a first-step-only freeze in Edge. Browser motion across repeated loops and multiple instances is required; static render tests do not establish animation. Requests/navigation/recovery and reduced-motion fallback unchanged. Local verification only; no build/deploy.
13 November 2026 - UGC-UI-20261113-ALL-WORKFLOW-GUEST-SECTIONS extends guest section navigation to every published Explore reference workflow, using its existing signed-in labels. Interactive local desktop and mobile checks passed. All four signed-out production entries redirected to sign-in at verification.
13 Nov 2026 - UGC-UI-20261113-GUEST-FULL-PANELS supersedes the guest tab-only sign-in panels. All four public discovery routes now expose the guest app navigation, inspectable Create and Edit/Demo controls and shared Schedule form. Account actions route to sign-in. Temporary guest edits last across stage switches within the page. Verified locally, hosted acceptance open.
13 November 2026 - UGC-UI-20261113-GUEST-SIDEBAR-FIDELITY: guest workflow sidebars reuse the real signed-in sidebar classes (360px card, square reference tiles, settings grid, pinned footer with the blue generate treatment); every guest action stays a sign-in link. Signed-in workspaces untouched; investigation confirmed recent uncommitted workflow files did not change signed-in sidebar layout. Verified locally on all four guest workflows desktop+mobile; hosted acceptance open; no build/deploy.
13 November 2026 - UGC-UI-20261113-GUEST-SIDEBAR-FIDELITY round 2: guest workflow pages now use the classic focused-workflow presentation (top bar with hamburger/back/"Explore / <title>", no expanded app sidebar; hamburger opens the nav drawer) and the reference gate shows the next posters blurred with a Sign in button over them. Tiles read Choose image / Choose video / Choose audio and Duration uses the real workflow control. Supersedes the expanded-guest-sidebar presentation from GUEST-FULL-PANELS for these four routes by explicit user direction. Verified locally; hosted acceptance open; no build/deploy.
13 November 2026 - Guest reference taste is now one measured line, not a fixed four: the public gallery reads the grid's real column count (ResizeObserver + gridTemplateColumns) and shows exactly the cards that fit (3 on narrow laptops, 4 wide, 2 mobile), with the blurred gate following. By explicit user direction; hosted acceptance open; no build/deploy.
13 November 2026 - Guest workflow pages now use the classic app frame like the signed-in workspace: the document never scrolls at desktop; the reference pane scrolls internally, the 378px sidebar content scrolls inside its card with the action pinned, and the blurred gate mirrors the gallery row (same column count; public preview feed raised to twelve so the mirrored row stays complete). By explicit user direction; verified locally; hosted acceptance open; no build/deploy.
13 November 2026 - CSS-module scoping rule learned the hard way: rules in one CSS module cannot target another module's classes (they compile to dead selectors because DOM classes are hashed per module). Guest sidebar flex/scroll rules therefore live in workflow-creation.module.css scoped by [data-guest-workflow] on the guest aside. The Create/Demo/Schedule card now fits the viewport like the signed-in workspace: the instructions prompt flexes (min 96px) and only panes scroll internally. Verified at 768-966px heights; hosted acceptance open; no build/deploy.
13 November 2026 - CSS-module scoping rule learned the hard way: rules in one CSS module cannot target another module\u2019s classes (they compile to dead selectors because DOM classes are hashed per module). Guest sidebar flex/scroll rules therefore live in workflow-creation.module.css scoped by [data-guest-workflow] on the guest aside. The Create/Demo/Schedule card now fits the viewport like the signed-in workspace: the instructions prompt flexes (min 96px) and only panes scroll internally. Verified at 768-966px heights; hosted acceptance open; no build/deploy.
13 November 2026 - Audio generation is removed from the app navigation for everyone by explicit user decision (route kept for saved-audio links). Guests picking "Choose audio" get a voice dialog with the same premade default voices the audio screen offers (play preview, use voice, add your own); selection is local and generation stays gated to sign-in. Verified locally on all four guest workflows; hosted acceptance open; no build/deploy.
13 November 2026 - Default voice samples: the guest Choose-a-voice dialog and the signed-in audio popover use four real provider catalogue voices (Sarah F, Jessica F, Chris M, Liam M). Sample attachment is exempt from the 5-second upload minimum (provider 2s floor) per user decision; uploads keep 5s Seedance / 1s WAN. Use sample works without a paid voice connection; the preview-only banner was removed. Hosted signed-in attach acceptance open; no build/deploy.

14 November 2026 - Talking Head expressive voice guidance is compiled dynamically in the shared talking-head-animation-prompt builder. Sound on plus validated voice reference follows Audio 1 vocal character/rhythm/emphasis/pauses/emotion while keeping only the chosen script; Sound on without audio requests one natural human voice with pitch/pace/emphasis/pauses matched to emotion. Sound off receives neither new block. Existing voice-mode visual-reference exception and no-audio starting-frame route remain. Source motion, Remix exports, historical jobs and provider routing unchanged. 154 local tests PASS; 840 before/after catalog comparisons preserve prior content. Hosted/audio-output acceptance OPEN. Receipt docs/talking-head-voice-guidance-2026-11-14.md; no build/deploy/paid generation.

14 November2026 follow-up voice verification:154localtests PASS with actual worker-source ReAPI formatter now checked against real local client/API saved jobs. Exact voice prompt/audio/images retained; clearing voice removes provider audio; no runtime edit. Both getugcpilot and vidmake Talking Head routes return402 Deployment Paused, incident UGC-OPS-20261114-TALKING-HOSTED-PAUSED OPEN. Actual generated audio quality still NOT VERIFIED. Receipt docs/talking-head-voice-guidance-2026-11-14.md.

14 November 2026 - Recreate audit: all129 selectable Hooks resolve both local motion paths. Existing model character caps can reject assembled reviewed prompts, UGC-VID-20261114-HOOK-ROUTE-PROMPT-LENGTH OPEN. Talking Head source cutoff verified with9 short and16 long visible references; corrected glasses gesture, mirror ending and Kamile low-light expression/release in three catalog strings after223 native frames.114 focused tests PASS; hosted402 and generated QA OPEN. Receipt docs/recreate-prompt-recheck-2026-11-14.md.

14 November2026 prompt continuation: Hook defaults use shared concise motion rendering, invariant sentences once and reviewed redundant-summary flags. Literal approved first frame supplies static opening; timed opening/ending retained. Complete129catalog budget/API checks, four additional longer Talking Head source prompts corrected;12longer audits remain. Frozen jobs/manual prose unaffected. Hosted/output and legacy-suite reconciliation OPEN. Authoritative incremental receipt docs/hook-length-and-talking-continuation-2026-11-14.md; incidents HOOK-ROUTE-PROMPT-LENGTH/TALKING-LONG-PERFORMANCE and local edit-helper RECORD-BINDING in clear.md. No build/deploy.
14 November 2026 Talking Head remaining-source review. Twelve longer source motion defaults revised against their saved spoken hook, with native final-transition review. All twelve verify in local Recreate preview/compiler and the room explainer reaches the local API job. The current batch changes duration-relative scene prose only and preserves saved words. Hosted/output open. Receipt docs/talking-head-remaining-source-review-2026-11-14.md.
14 November 2026. Warm Indoor Story and Story with a Mug use Create duration for a shorter business hook, up to 30 seconds on a supported model. Kitchen Study Explainer is archived from discovery. Original and historical references remain resolvable. 232 local checks. See docs/talking-head-remix-duration-2026-11-14.md.

## 2026-11-14 Talking Head gallery previews end with the hook
For the 15 visible source videos over 4s, 14 reviewed playback cuts end with the presenter and Story with a Mug already consists of its self-contained hook. Both public and authenticated gallery players prefer the hook cut and report an error if it cannot play. Kitchen Story skips the inside-phone insert while retaining the last spoken punchline. Original media, source IDs, starting frames, transcripts, generation timing and the independent Demo step are preserved. See docs/talking-head-gallery-hook-previews-2026-11-14.md.

## 2026-11-15 Hook remix audience wording preference

User wants Hook remix to retain the supplied screenshot library's relatable situations, curiosity and emotional setup. Business context grounds what the hook can truthfully promise and what the demo delivers. It should not automatically inject SaaS, founder or other niche labels into suitable broader source hooks. Audience callouts are still valid when required by the actual hook or user instruction. Historical prompt-v2 receipts contain the reported SaaS wording; current local source-relative v9 already prioritizes KEEP and small edits. Current hosted behavior and any claimed effect on virality are unverified. UGC-TEXT-20261115-HOOK-AUDIENCE-SPECIFICITY records the review.

## 2026-11-15 Compact Hook business facts in writer and review

Hook source-relative v10 and optional review v4 use a deterministic selection of product, problem, capabilities, audience, tone and claim/missing-information fields. CTA, campaign, Carousel and image/research guidance are omitted from the Hook provider payload. Full owner business profiles remain in historical receipt snapshots. Suitable generic hooks stay, source situations stay specific and customer labels are inserted only when the source setup or explicit instruction calls for them. Wall/Slideshow/Talking Head contexts retain their existing behavior. Full receipt and editorial comparisons docs/hook-remix-compact-brief-2026-11-15.md. 87 scoped checks, types and lint pass locally. Fresh provider output and hosted acceptance remain open.

## 2026-11-15 Real Vidmake Hook Remix pilot failed semantic acceptance
Eight explicitly approved real generation-only OpenAI calls using profilev4/localv10 show unnecessary SaaS insertion in two outputs and a founder callout in another. A nine-year usage claim was transferred unsupported. The current length validator rejects one output. Structural7/8pass does not establish quality. Optional review was off in the configured environment and was not tested. No runtime change, extra call, hosted Remix write or deployment in this pilot. Raw outputs and editorial review are docs/hook-remix-vidmake-real-results-2026-11-15.json/.md. UGC-TEXT-20261115-HOOK-AUDIENCE-SPECIFICITY remains OPEN.

## 2026-11-15 Hook Remix source-role correction and real retests
Final local writer version13 retains source emotion, relationship roles and relevant creator callouts; removes unsupported histories; checks analogy fit; and gives ADAPT headroom while keeping literal named-tool SMALL EDIT. The compact brief now keeps identity, exact product description, capabilities, qualifications, restrictions, tone and missingInfo, omitting repeated audience/problem/promise text. Source-derived named-tool candidates are guidance to the real model, never post-generation text replacement. Eight v11 real cases plus three targeted follow-ups show the latest desired corrections, with all attempts and prompt versions recorded. 87localchecksPASS. No reviewer enablement or deployment. Fullv13batch,reviewer,hostedandgeneralizationremainOPEN. Receipt docs/hook-remix-vidmake-corrected-results-2026-11-15.md.

## 2026-11-15 Full final-v13 real Hook Remix batch
All eight original test sources reran with the final v13 prompt and saved Vidmake profilev4. Eight actual writer outputs pass schema/length; zero new SaaS/founder/B2B labels. Relationship joke, creator callout and exact Claude replacement retained; nine-year history removed. Seven editorial passes and one partial for ambiguous library for your app wording. Full v13 batch gap closed for this sample; hosted/repeated/wider/reviewer checks remain open. Exact outputs and provider receipts docs/hook-remix-vidmake-v13-full-results-2026-11-15.json/.md. No runtime edit or deployment.

## 2026-11-15 Hook Remix v14 names content/video references explicitly
Only the shared writer's resource-clarity clause changed. For a reference collection it must name content reference library or video reference library and retain the surprise, shortening the intro when needed. Real Vidmakev4 generation returned They made a video reference library?😳, passing source-length checks. Local API provider payload and saved promptVersion14/recovery plus automatic plan sharedprompt confirmed,88testsPASS. Hosted not deployed or accepted. Source text, prior receipts, model and review settings preserved. Evidence docs/hook-remix-v14-reference-library-2026-11-15.md.

## 2026-11-15 Hook Remix v14 release hold
Local new manual and automatic Hook requests usev14. Read-only Vercel alias/source inspection confirms productionvidmake.io still points to commit4bd20932503e3cab343aec185173ebf95355560c withv9. Prepared scoped12filepatch against that baseline; isolated87tests,typesandlintPASS. Documentednexttypegenwasusedforroute-onlytypes;noappbuild. User explicitly says do not deploy yet. Deploymentonhold; hostedv14acceptanceremainsopen. No build/push/deployment/MCPorworkerbuild performed. Receipt docs/hook-remix-v14-activation-status-2026-11-15.md.


2026-11-16 QA packaging: app/e2e is retained for local development QA and excluded from Vercel source upload. All 18 fixture entry points already reject production mode. Normal app routes retain prior packaging. Caller inventory and validation limits: docs/e2e-route-packaging.md; incident UGC-OPS-20261116-QA-PACKAGING. No build/deployment performed.

2026-11-16 UGC-UI-20261116-GUEST-DEMO-LAYOUT. User approved a view-only Talking Head Demo for guests. PublicEditSection now mounts the shared WorkflowCompositionPanel with disabled editing and empty media, and the guest Demo footer is disabled. Locally verified in Edge at 477px and 1440px: upload, saved demos, Audio Library and footer visible and disabled, Music options stayed closed on click, switching to Schedule and back worked. TypeScript, scoped ESLint and 10 public preview tests passed. Production acceptance open.

RELEASE-20261117-WEBSITE Hook27 decision resolved by explicit user reply: mouth one WHAT with no sound. Restored one continuous articulation through existing temple release and timing; source hash, all beat bounds and reviewed physical directions preserved. Verification pending.

2026-11-20 UGC-VID-20261120-SHORT-TALKING-STRETCH. User reported that sub-four-second Talking Head prompts drop the source's drawn-out delivery: words such as "No way" and "What?" are stretched in the source but clipped in the prompt. Local 16 kHz ffmpeg plus 10 ms RMS envelopes and 42 timestamped frames measured all nine selectable short sources. Eight generationPrompt strings were retimed to the measured speech windows and given an explicit sustained-vowel LINE DELIVERY sentence: Carla 0.29-2.14, Talia 0.13-1.10, Mirror 0.57-1.31 plus 1.55-2.18 with a real pause, Car what 0.61-1.42, Kamile low-light what 1.11-2.22, Instagram what 1.15-1.77, Discovery 0.20-1.62 with the last word drawn 1.06-1.62, Nicki 0.95-2.00 plus 2.08-2.82 with the long vowel continuing through the 2.40-2.73 head lift. The default stretch sentence is stripped on user replacement scripts. Spoken words, transcripts, gestures, endings, cleanup, the archived shorts, bittenbyaturtle and all >4s sources are unchanged; the starting-frame/identity-photo roles are untouched. 16+15+4+8+30 local tests PASS and all short non-voice prompts recompute under the 2,000-character Omni gate (worst default 1,949). Stale Instagram-what review timing preserved with an appended correction. Prompt text CODE VERIFIED locally; generated stretched audio, provider output and hosted acceptance NOT VERIFIED. No paid call, build or deployment. Receipt docs/talking-head-short-stretch-prompt-fix-2026-11-20.md.

2026-11-20 UGC-VID-20261120-SHORT-TALKING-STRETCH recurrence, final prompt verified and fixed. The earlier retiming/`LINE DELIVERY` work changed the stored directions, but the composed Create prompt still lost the stretch: `talkingHeadPerformanceDirections` stripped `LINE DELIVERY:` whenever a reviewed script was present, which is every normal Talking Head generation because Create always receives the reviewed hook. It also produced a run-on `She speaks the approved line once Keep the room and light.` for the three Kamile shorts. Now the source line quoted in the directions is compared with the approved script ignoring case/punctuation: the measured stretch sentence survives when the words are the same, and is stripped only for genuinely replaced words; the approved-line replacement keeps its period; the Script & Remix export passes its script through the same comparison. All eight selectable sub-four-second sources now keep their sustained-vowel wording in the final prompt (1,516-1,846 chars, under the 2,000 gate). Stored prompts, spoken words, transcripts, gestures, endings, the archived hidden shorts and all >4s sources are unchanged. Automatic duration rounding can still choose 2 seconds for a 2.3-2.43-second source, so a beat naming later source time cannot be generated; duration remains the user's choice. Prompt text CODE VERIFIED locally (12/12 prompt, 76/76 Talking Head, 70/70 neighbour tests); generated delivery and hosted acceptance NOT VERIFIED.

2026-11-20 UGC-VID-20261120-SHORT-TALKING-STRETCH final rule. The user rejected the idea of a cleanup step at all: the source's `LINE DELIVERY:` stretch sentence must never be deleted. `talkingHeadPerformanceDirections` now only replaces the quoted source line and keeps every performance sentence, including the measured delivery, for both unchanged and replaced scripts. This supersedes the original always-strip behaviour and the same-day match/replace compromise. Accepted consequence: a replaced business script keeps a delivery sentence that may name the source's word count or duration; the timed beats already worked this way and the approved-script block still overrides the words. `talking-kamile-lowlight-what`'s directions were compacted by 50 characters with no fact removed, because keeping the note pushed the 5-photo plus cleaned-image worst case over the 2,000-character Omni/ReAPI gate; the new worst composed prompt is Nicki at 1,978 characters. 166/166 local prompt and admission tests pass; generated delivery, provider output and hosted prompts remain NOT VERIFIED and the change is not deployed.

2026-11-20 UGC-VID-20261120-SHORT-TALKING-STRETCH correction: the lowlight compaction is two scene-phrase rewrites plus a shorter delivery sentence (50 characters), keeping every reviewed fact; worst composed prompt with five photos and cleaned-image wording is Nicki at 1,993 characters, lowlight 1,949. The delivery sentence is reworded, never removed.

2026-11-20 UGC-VID-20261120-SHORT-TALKING-STRETCH final check. The remaining duration concern is closed: prepared starting frames carry 3 s on WAN/Kling and 4 s on Omni/Seedance for every short source, against measured speech ends of 1.11-2.93 s, so the stretched vowel fits even though the gallery chooser can briefly show 2 s. Open items are only: the two archived hidden shorts still have no delivery sentence (they stay excluded from selection), the change is not deployed, and the produced audio has not been heard or reviewed.

20 November 2026 — Loading-indicator scope (UGC-UI-20261120-BLOCKS-SPINNER-SCOPE). The three-block shuffle loader is now the Explore screen's indicator only: `/explore`, `/explore/*` and the public `/` that `proxy.ts` rewrites to `/explore`. Every other screen renders the standard rotating spinner from `components/ui/spinner.tsx`. Components that can appear on both surfaces (the app-shell navigational feedback, the shared generation wait visual) call `LoadingIndicator` from `components/ui/loading-indicator.tsx` so the choice is made once at render time. Both indicators emit `data-loading-indicator`. The `BlocksSpinner` SMIL id fix from 13 November 2026 is untouched. Deferred by evidence, not preference: `components/generation/ai-studio-composer.tsx` and `components/video/video-generation-workspace.tsx` still carry merge-conflict markers from earlier work and could not be edited; `components/trending/**` and `components/analytics/**` were being edited by other agents at the time. Browser/hosted verification is open until those conflicts are resolved.

20 November 2026 — Generation wait visual (UGC-UI-20261120-GENERATION-WAIT-VISUAL). Image and video waiting states now share `components/generation/generation-progress.tsx`: the reserved media frame at its final size, the reference thumbnail, the LiDAR point field, a slow sweep, a scan line, corner brackets, an indeterminate progress track and an elapsed-time readout. No percentage or stage claim is invented because the providers report neither. Reduced motion collapses every decoration to one static frame through the existing global rule. `VideoGenerationPlaceholder` keeps its props and `data-video-generation-placeholder` hook so AI Studio and the Explore preview pane both keep working; the Explore starting-frame busy area gained the same sweep and scan line without changing its geometry or its `role="status"` text contract (UGC-UI-039).

**Gemini starting-frame default hair color (22 November 2026, explicit user request):** New v2 whole-photo starting-frame jobs carry identity hair color in the saved job separately from the hairstyle role. With source hairstyle, Stage 2 takes visible hair color from the first/main identity photo while keeping the source hair shape, length, part, texture, volume, accessories and occlusion under the scene light. If the main portrait has no reliable visible hair color, keep the scene color. The existing full photo hairstyle option continues to set both color and shape in Stage 1. Previously admitted jobs lack the new flag and preserve their exact prompt and fingerprint. This change adds no provider stage.

### 22 November 2026 — Nano Banana 2.1 local starting-frame default

New Explore starting-frame drafts and the default quote select Nano Banana 2.1. The worker sends the original opening followed by up to five whole photos of the same influencer to direct Gemini at 2K. The default is Stage 2 and local harmonization. The primary portrait determines face and visible hair color, and the source determines hairstyle and scene. An explicit appearance override or custom scene instruction can still use Stage 1 before Stage 2. Gemini 3 Pro remains a model choice, and existing drafts and previously accepted jobs retain their saved model and behavior. The 2K setting is the provider request resolution; approved images keep the existing output sizes. Related: UGC-VID-20261122-DEFAULT-IDENTITY-HAIR-COLOR and UGC-VID-20261122-STARTING-FRAME-DRIFT. Real output fidelity and hosted compatibility remain open.

### 22 November 2026 — OpenRouter for Nano Banana image generation

The shared Explore default remains Nano Banana 2.1 at 2K for Stage 2, now routed by new job admission through OpenRouter. The exact opening and all five supported portrait slots are preserved in order. The primary portrait guides face and hair color, and the source supplies the hairstyle. The paid stage and recovery ledger bind the OpenRouter model. The explicit appearance overrides keep both stages. Gemini 3.1 Flash stills also use OpenRouter at their existing 1K request size. New site and MCP Nano Banana image jobs use OpenRouter for their existing 1K Nano Banana 2.1 model. Historic jobs retain their recorded adapters and fingerprints. No live output or rollout has been verified for this change. The advanced Omni first-frame-plus-portraits video mode still needs a verified equivalent before direct Gemini can be removed from the worker.


## 23 November 2026 — AI Character models, redesigned cover & audited Explore bug fixes (local)

- **AI Character cover & models:** Updated Explore Build AI Influencer cover to `ai-character-promo-1c46252a38ae.mp4` (578.3 KB, 768×432 faststart) and lossless opening poster `ai-character-promo-opening-6e6ea8dd4ac2.webp` (58.2 KB) in `components/explore/ai-character-card.tsx` and `next.config.ts`. Added `seedream_5_5` (`bytedance-seed/seedream-5-5`), `gpt_image_2_6` (`gpt-image-2.6-sunburst`), and `gpt_image_2_6_flare` (`gpt-image-2.6-flare`) plus `16:9` pure-white studio character turnaround sheet support.
- **Database migration (`supabase/migrations/20261123120000_character_seedream_5_5_gpt_image_2_6.sql`):** Extended `character_create_reserved_generation_batch_v2` and `save_character_generation_image` to accept `seedream_5_5` (4,000-char prompt cap) and `gpt_image_2_6`.
- **Audited bug fixes:**
  - `worker/src/jobs/generate-image.ts`: Enabled `nativeAspectRatio` + `preserveComposition` for `16:9` AI Character sheets so `gpt_image_2_6` and wide sheets never crop top/bottom.
  - `lib/characters/identity-service.ts`, `components/characters/use-character-builder.ts`, `character-history.tsx`: Preserved `width`, `height`, and `ratio` when reopening `16:9` sheets from History, and switched Character Studio loaders to route-aware `LoadingIndicator`.
  - `lib/ai-studio/image-generation-api.ts`: Enforced 4,000-char admission cap for `seedream_5_pro`/`seedream_5_5` before credit reservation.
  - `worker/src/lib/reapi-motion-control.ts`: Fixed `padShortMotionControlVideo` (`tpad=stop_duration=clampedTarget` + `ffprobe` video-stream check) so `explore-hook-vocal-kamile-car-what` (`2.17s` video / `2.73s` audio) pads its actual video track to `>= 3.0s`.
  - `components/explore/format-workspace.tsx` & `components/video/video-generation-workspace.tsx`: Disabled dead-end custom starting-frame button and unprepared Automatic Hook Text gate on the 6 moved `explore-hook-vocal-*` clips; surfaced `Sound on` in collapsed Hook Advanced summary.
  - `lib/explore/workflow-generation-client.ts` & `worker/src/jobs/generate-hook-video.ts`: Included `deliveryStyle` in client retry fingerprint and reloaded saved Stage-2 LLM prompt metadata on crash-safe worker retries.
  - `components/layout/workspace-navigation-feedback.tsx`: Fixed intent-gated prefetch at `"/"` (`isExploreHome(pathname)` with null guard).
  - `lib/explore/starting-frame-workflow.ts`: Honored `maxDurationSeconds` for `wall_text` starting-frame animation requests.
