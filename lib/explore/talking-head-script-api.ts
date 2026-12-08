import "server-only";
import { createHash } from "node:crypto";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireAIStudioProUser, requirePaidExploreRemixUser } from "@/lib/ai-studio/server-access";
import { isPaidBillingPlan } from "@/lib/billing/policy";
import { getRequestUserSubscription } from "@/lib/billing/request-subscription-cache";
import { getUserSubscription } from "@/lib/billing/subscription-db";
import { FirebaseAuthRequestError, requireFirebaseUser } from "@/lib/firebase/server-auth";
import { getBusinessProfileForUser } from "@/lib/business-profiles/db";
import { getTalkingHeadScript } from "./talking-head-script-store";
import { getStaticTalkingHeadFormat } from "./talking-head-static-formats";
import { detectBusinessProductFit } from "./product-fit-targeting";
import { parseLibraryViralBlueprint } from "./library-excel-contract";
import {
  SilentReactionBeatsRequestSchema as SilentReactionBeatsBody,
  TalkingHeadBlueprintVersionsRequestSchema as BlueprintVersionsBody,
  TalkingHeadScriptRequestSchema as Body,
  TalkingHeadSectionsScriptRequestSchema as SectionsBody,
} from "./talking-head-script-draft";
import { ReferenceTextSchema, validateRemixOutput, type ReferenceText } from "./reference-text";
import {
  hasTalkingHeadRemixDurationLimit,
  SILENT_REACTION_BEATS_PROMPT_VERSION,
  SILENT_REACTION_BEATS_SYSTEM,
  SilentReactionBeatsOutputSchema,
  silentReactionBeatsRemixPayload,
  TALKING_HEAD_BLUEPRINT_VERSIONS_PROMPT_VERSION,
  TALKING_HEAD_BLUEPRINT_VERSIONS_SYSTEM,
  TALKING_HEAD_DURATION_INSTRUCTIONS,
  TALKING_HEAD_DURATION_PROMPT_VERSION,
  TALKING_HEAD_SCRIPT_MODEL,
  TALKING_HEAD_SCRIPT_PROMPT_VERSION,
  TALKING_HEAD_SCRIPT_SYSTEM,
  TALKING_HEAD_SECTIONS_DURATION_INSTRUCTIONS,
  TALKING_HEAD_SECTIONS_REMIX_PROMPT_VERSION,
  TALKING_HEAD_SECTIONS_SYSTEM,
  TALKING_HEAD_SECTIONS_TIGHTEN_INSTRUCTIONS,
  TalkingHeadBlueprintVersionsOutputSchema,
  TalkingHeadSectionsOutputSchema,
  talkingHeadBlueprintVersionsPayload,
  talkingHeadScriptRemixPayload,
  talkingHeadSectionsRemixPayload,
  validateSilentReactionBeatsOutput,
  validateTalkingHeadBlueprintVersionsOutput,
  validateTalkingHeadScriptOutput,
  validateTalkingHeadSectionsOutput,
  type ReferenceScriptContext,
} from "./talking-head-script-remix";

function parseReferenceCutMarkers(
  raw: unknown,
): Array<{ startSeconds: number; endSeconds?: number; label?: string }> | undefined {
  if (!Array.isArray(raw)) return undefined;
  const markers: Array<{ startSeconds: number; endSeconds?: number; label?: string }> = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const startSeconds = Number(rec.startSeconds);
    const endSeconds =
      rec.endSeconds === undefined || rec.endSeconds === null ? undefined : Number(rec.endSeconds);
    if (!Number.isFinite(startSeconds) || startSeconds < 0) continue;
    if (endSeconds !== undefined && (!Number.isFinite(endSeconds) || endSeconds <= startSeconds)) {
      continue;
    }
    markers.push({
      ...(typeof rec.label === "string" && rec.label.trim() ? { label: rec.label.trim().slice(0, 60) } : {}),
      startSeconds,
      ...(endSeconds !== undefined ? { endSeconds } : {}),
    });
  }
  return markers.length > 0 ? markers : undefined;
}

function parseReferenceBlueprint(
  rawScriptJson: unknown,
): ReferenceScriptContext["blueprint"] | undefined {
  if (!rawScriptJson || typeof rawScriptJson !== "object" || Array.isArray(rawScriptJson)) {
    return undefined;
  }
  const bp = (rawScriptJson as { blueprint?: unknown }).blueprint;
  return parseLibraryViralBlueprint(bp);
}

async function resolveReferenceScriptContext(
  referenceId?: string | null,
): Promise<ReferenceScriptContext | null> {
  if (!referenceId || !/^[a-z0-9][a-z0-9_-]{1,79}$/.test(referenceId)) return null;
  try {
    const { getUnifiedExploreReferenceById } = await import("./unified-references-db");
    const dbRef = await getUnifiedExploreReferenceById(referenceId);
    if (dbRef && dbRef.status === "published") {
      const cutMarkers = parseReferenceCutMarkers(dbRef.cut_markers_json);
      const blueprint = parseReferenceBlueprint(dbRef.script_json);
      return {
        title: dbRef.title,
        ...(dbRef.scene_prompt?.trim() ? { scenePrompt: dbRef.scene_prompt.trim().slice(0, 1200) } : {}),
        ...(typeof dbRef.duration_seconds === "number" && dbRef.duration_seconds > 0
          ? { durationSeconds: dbRef.duration_seconds }
          : {}),
        ...(cutMarkers ? { cutMarkers } : {}),
        ...(dbRef.sub_library?.trim() ? { subLibrary: dbRef.sub_library.trim() } : {}),
        ...(dbRef.product_fit ? { productFit: dbRef.product_fit } : {}),
        ...(blueprint ? { blueprint } : {}),
      };
    }
  } catch {
    // Fall back to static reference catalog below.
  }
  try {
    const { getTalkingHeadReferences } = await import("./talking-head-reference-catalog");
    const staticRef = getTalkingHeadReferences().find((item) => item.id === referenceId);
    const staticFormat = getStaticTalkingHeadFormat(referenceId);
    if (staticRef || staticFormat) {
      const cleanScenePrompt =
        staticFormat?.scenePrompt?.trim() || staticRef?.generationPrompt?.trim() || "";
      const cutMarkers = staticFormat?.cutMarkers?.length
        ? parseReferenceCutMarkers(staticFormat.cutMarkers)
        : undefined;
      return {
        title: staticRef?.title ?? referenceId,
        ...(cleanScenePrompt ? { scenePrompt: cleanScenePrompt.slice(0, 1200) } : {}),
        ...(typeof staticRef?.durationSeconds === "number" && staticRef.durationSeconds > 0
          ? { durationSeconds: staticRef.durationSeconds }
          : {}),
        ...(cutMarkers ? { cutMarkers } : {}),
        ...(staticFormat?.blueprint ? { blueprint: staticFormat.blueprint } : {}),
      };
    }
  } catch {
    // Non-fatal: proceed without reference scene context.
  }
  return null;
}

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store", Vary: "Authorization" } });
function db() {
  const url = process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim(), key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw Error("Remix storage is unavailable.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function failure(error: unknown) {
  return error instanceof FirebaseAuthRequestError ? reply({ ok: false, message: error.message }, error.status) : reply({ ok: false, message: "Script Remix is unavailable. Your text is kept." }, 503);
}

/** Compatibility storage only: these blocks never enter an overlay renderer. */
export function scriptReceiptBlocks(text: string, count = Math.max(1, Math.ceil(text.length / 400))) {
  const words = text.trim().split(/\s+/u), chunks: string[] = [];
  for (let remaining = count; remaining > 0; remaining--) chunks.push(words.splice(0, Math.ceil(words.length / remaining)).join(" "));
  if (chunks.some(chunk => !chunk || chunk.length > 600)) throw Error("This script cannot fit the saved receipt. Shorten it before remixing.");
  return chunks;
}
function receipt(status: string, output: unknown, source: unknown) {
  if (status !== "completed") return reply({ ok: false, outcome: status === "failed" ? "failed" : "uncertain", message: status === "failed" ? "This remix failed. Your text is kept; you can start another remix." : "This remix may still be processing. Check its saved result; it will not be submitted again." }, 409);
  try {
    const original = ReferenceTextSchema.parse(source), result = validateRemixOutput(output, original);
    return reply({ ok: true, script: result.blocks.join(" "), sourceSha256: original.sourceSha256, referenceId: original.referenceId });
  } catch { return reply({ ok: false, outcome: "uncertain", message: "The saved result could not be verified. It will not be regenerated automatically." }, 503); }
}
function sectionsReceipt(status: string, output: unknown, referenceId?: string | null) {
  if (status !== "completed") return reply({ ok: false, outcome: status === "failed" ? "failed" : "uncertain", message: status === "failed" ? "This remix failed. Your text is kept; you can start another remix." : "This remix may still be processing. Check its saved result; it will not be submitted again." }, 409);
  try {
    const parsed = TalkingHeadSectionsOutputSchema.parse(output);
    return reply({
      ok: true,
      mode: "sections",
      ...(referenceId ? { referenceId } : {}),
      hookScript: parsed.hookScript,
      demoScript: parsed.demoScript,
      outroScript: parsed.outroScript,
      ...(parsed.demoBeatLines?.length ? { demoBeatLines: parsed.demoBeatLines } : {}),
    });
  } catch {
    return reply({ ok: false, outcome: "uncertain", message: "The saved result could not be verified. It will not be regenerated automatically." }, 503);
  }
}

function blueprintVersionsReceipt(
  status: string,
  output: unknown,
  meta?: { avatarMode?: string | null; referenceId?: string | null },
) {
  if (status !== "completed") {
    return reply(
      {
        ok: false,
        outcome: status === "failed" ? "failed" : "uncertain",
        message:
          status === "failed"
            ? "Could not generate script versions. Your text is kept; you can try again."
            : "This script request may still be processing. Check its saved result; it will not be submitted again.",
      },
      409,
    );
  }
  try {
    const parsed = TalkingHeadBlueprintVersionsOutputSchema.parse(output);
    return reply({
      ok: true,
      mode: "blueprint_versions",
      ...(meta?.avatarMode ? { avatarMode: meta.avatarMode } : {}),
      ...(meta?.referenceId ? { referenceId: meta.referenceId } : {}),
      versions: parsed.versions,
    });
  } catch {
    return reply(
      {
        ok: false,
        outcome: "uncertain",
        message: "The saved script versions could not be verified. They will not be regenerated automatically.",
      },
      503,
    );
  }
}

function silentReactionBeatsReceipt(
  status: string,
  output: unknown,
  referenceId?: string | null,
) {
  if (status !== "completed") {
    return reply(
      {
        ok: false,
        outcome: status === "failed" ? "failed" : "uncertain",
        message:
          status === "failed"
            ? "Could not remix overlay lines. Your text is kept; you can try again."
            : "This remix may still be processing. Check its saved result; it will not be submitted again.",
      },
      409,
    );
  }
  try {
    const parsed = SilentReactionBeatsOutputSchema.parse(output);
    return reply({
      ok: true,
      mode: "silent_reaction_beats",
      ...(referenceId ? { referenceId } : {}),
      hookText: parsed.hookText,
      demoBeats: parsed.demoBeats,
    });
  } catch {
    return reply(
      {
        ok: false,
        outcome: "uncertain",
        message: "The saved overlay lines could not be verified. They will not be regenerated automatically.",
      },
      503,
    );
  }
}

function buildBusinessSummary(profile: Awaited<ReturnType<typeof getBusinessProfileForUser>>) {
  return {
    name: profile?.context.businessName ?? null,
    ready: Boolean(profile?.context.businessName && profile.context.productSummary),
    version: profile?.profileVersion ?? null,
  };
}

export function buildTalkingHeadScriptBusinessContext(
  profile: Awaited<ReturnType<typeof getBusinessProfileForUser>>,
) {
  if (!profile?.context?.businessName || !profile.context.productSummary) return null;
  const ctx = profile.context as Record<string, unknown>;
  const {
    carouselAngles: _carouselAngles,
    pexelsImageQueries: _pexelsImageQueries,
    recommendedCarouselStructure: _recommendedCarouselStructure,
    wallTextPrimaryReader: _wallTextPrimaryReader,
    wallTextSecondaryReader: _wallTextSecondaryReader,
    missingInfo: _missingInfo,
    confidence: _confidence,
    confidenceReason: _confidenceReason,
    ...cleanContext
  } = ctx;
  void _carouselAngles;
  void _pexelsImageQueries;
  void _recommendedCarouselStructure;
  void _wallTextPrimaryReader;
  void _wallTextSecondaryReader;
  void _missingInfo;
  void _confidence;
  void _confidenceReason;
  const detectedProductFit = detectBusinessProductFit(profile);
  return {
    ...cleanContext,
    ...(profile.intakeType ? { intakeType: profile.intakeType } : {}),
    ...(profile.primaryGoal ? { primaryGoal: profile.primaryGoal } : {}),
    ...(Array.isArray(profile.primaryGoals) && profile.primaryGoals.length > 0
      ? { primaryGoals: profile.primaryGoals }
      : {}),
    ...(profile.sourceUrl?.trim() ? { sourceUrl: profile.sourceUrl.trim() } : {}),
    ...(detectedProductFit ? { detectedProductFit } : {}),
  };
}

export async function handleTalkingHeadScriptGet(request: Request) {
  try {
    const url = new URL(request.url), requestKey = url.searchParams.get("requestKey");
    const user = requestKey ? await requireFirebaseUser(request) : await requireAIStudioProUser(request);
    if (requestKey) {
      if (!z.uuid().safeParse(requestKey).success) return reply({ ok: false, message: "Choose a valid saved request." }, 400);
      const result = await db().from("explore_text_remixes").select("status,output_json,input_json").eq("user_id", user.uid).eq("request_key", requestKey).maybeSingle();
      if (result.error) throw Error("Storage unavailable.");
      if (result.data?.input_json?.purpose === "talking_head_sections") {
        return sectionsReceipt(result.data.status, result.data.output_json, result.data.input_json?.referenceId ?? null);
      }
      if (result.data?.input_json?.purpose === "talking_head_blueprint_versions") {
        return blueprintVersionsReceipt(result.data.status, result.data.output_json, {
          avatarMode: result.data.input_json?.avatarMode ?? null,
          referenceId: result.data.input_json?.referenceId ?? null,
        });
      }
      if (result.data?.input_json?.purpose === "silent_reaction_beats") {
        return silentReactionBeatsReceipt(
          result.data.status,
          result.data.output_json,
          result.data.input_json?.referenceId ?? null,
        );
      }
      if (!result.data || result.data.input_json?.purpose !== "talking_head_script") return reply({ ok: false, message: "Saved script remix not found." }, 404);
      return receipt(result.data.status, result.data.output_json, result.data.input_json.source);
    }

    const enabled = process.env.EXPLORE_TEXT_REMIX_ENABLED === "true" && Boolean(process.env.OPENAI_API_KEY?.trim());
    const cachedSubscription = getRequestUserSubscription(user);
    const subscriptionPromise = cachedSubscription
      ? Promise.resolve(cachedSubscription)
      : getUserSubscription(user.uid, {
          strict: false,
          refreshCredits: false,
          initializeFreeCredits: false,
          includeTrial: false,
        }).catch(() => null);
    const referenceId = url.searchParams.get("referenceId") ?? "";
    const sectionsModeRequested = url.searchParams.get("mode") === "sections";

    if (!referenceId && sectionsModeRequested) {
      const [subscription, profile] = await Promise.all([
        subscriptionPromise,
        getBusinessProfileForUser(user.uid),
      ]);
      const requiresUpgrade =
        !subscription || !(subscription.isActive && isPaidBillingPlan(subscription.planKey));
      return reply({ ok: true, source: null, enabled, requiresUpgrade, business: buildBusinessSummary(profile) });
    }

    let source;
    let subscriptionResolved = cachedSubscription;
    let prefetchedProfile: Awaited<ReturnType<typeof getBusinessProfileForUser>> | undefined;
    try {
      source = getTalkingHeadScript(referenceId);
    } catch (legacyError) {
      // Fallback for unified DB references (public.explore_references) with optional script_json.
      if (/^[a-z0-9][a-z0-9_-]{1,79}$/.test(referenceId)) {
        try {
          const [subscription, dbRef, profile] = await Promise.all([
            subscriptionPromise,
            import("./unified-references-db").then(({ getUnifiedExploreReferenceById }) =>
              getUnifiedExploreReferenceById(referenceId),
            ),
            getBusinessProfileForUser(user.uid),
          ]);
          subscriptionResolved = subscription;
          prefetchedProfile = profile;
          const requiresUpgrade =
            !subscription || !(subscription.isActive && isPaidBillingPlan(subscription.planKey));
          if (dbRef && dbRef.format === "talking_head" && dbRef.status === "published") {
            if (dbRef.workflow_recipe === "cutout_avatar" && requiresUpgrade) {
              return reply({
                ok: true,
                source: null,
                enabled,
                requiresUpgrade,
                business: buildBusinessSummary(profile),
              });
            }
            const scriptObj =
              dbRef.script_json && typeof dbRef.script_json === "object" && !Array.isArray(dbRef.script_json)
                ? (dbRef.script_json as { hook?: unknown; demo?: unknown; outro?: unknown })
                : null;
            const hookText = typeof scriptObj?.hook === "string" ? scriptObj.hook.trim() : "";
            const demoText = typeof scriptObj?.demo === "string" ? scriptObj.demo.trim() : "";
            const outroText = typeof scriptObj?.outro === "string" ? scriptObj.outro.trim() : "";
            const cutMarkers = parseReferenceCutMarkers(dbRef.cut_markers_json);
            const hookMarker = cutMarkers?.find(
              (m) =>
                typeof m.label === "string" &&
                /hook/i.test(m.label) &&
                typeof m.endSeconds === "number" &&
                m.endSeconds > 0.5,
            );
            const demoMarker = cutMarkers?.find(
              (m) =>
                typeof m.label === "string" &&
                /demo|walkthrough|cut/i.test(m.label) &&
                m.startSeconds > 0.5,
            );
            const firstPositiveCut = cutMarkers?.find((m) => m.startSeconds > 0.5);
            const hookEndSec =
              hookMarker?.endSeconds ??
              demoMarker?.startSeconds ??
              firstPositiveCut?.startSeconds ??
              dbRef.duration_seconds ??
              15;
            const hashBase = createHash("sha256")
              .update(JSON.stringify({ id: dbRef.id, hookText, demoText, outroText }))
              .digest("hex");
            return reply({
              ok: true,
              source: {
                referenceId: dbRef.id,
                sourceSha256: dbRef.source_sha256 ?? hashBase,
                transcriptSha256: hashBase,
                selectionSha256: hashBase,
                hookText,
                demoText,
                outroText,
                hookEndMs: Math.round(hookEndSec * 1000),
                unified: true,
              },
              enabled,
              requiresUpgrade,
              business: buildBusinessSummary(profile),
            });
          }
        } catch {
          // Fall through to legacy 409 response below.
        }
      }
      if (sectionsModeRequested) {
        const [subscription, profile] = await Promise.all([
          subscriptionResolved ? Promise.resolve(subscriptionResolved) : subscriptionPromise,
          prefetchedProfile !== undefined
            ? Promise.resolve(prefetchedProfile)
            : getBusinessProfileForUser(user.uid),
        ]);
        const requiresUpgrade =
          !subscription || !(subscription.isActive && isPaidBillingPlan(subscription.planKey));
        return reply({ ok: true, source: null, enabled, requiresUpgrade, business: buildBusinessSummary(profile) });
      }
      return reply({ ok: false, message: (legacyError as Error).message }, 409);
    }
    const { referenceId: refId, sourceSha256, transcriptSha256, selectionSha256, hookText, hookEndMs } = source;
    const [subscription, profile] = await Promise.all([
      subscriptionPromise,
      getBusinessProfileForUser(user.uid),
    ]);
    const requiresUpgrade =
      !subscription || !(subscription.isActive && isPaidBillingPlan(subscription.planKey));
    const staticFormat = sectionsModeRequested ? getStaticTalkingHeadFormat(refId) : null;
    const hasStaticSections = Boolean(
      staticFormat?.script?.hook || staticFormat?.script?.demo || staticFormat?.script?.outro,
    );
    const hasStaticSectionsSupport = Boolean(sectionsModeRequested && staticFormat);
    const staticHookMarker = hasStaticSections
      ? staticFormat?.cutMarkers?.find(
          (m) => /hook/i.test(m.label) && typeof m.endSeconds === "number" && m.endSeconds > 0.5,
        )
      : undefined;
    const staticDemoMarker = hasStaticSections
      ? staticFormat?.cutMarkers?.find(
          (m) => /demo|walkthrough|cut/i.test(m.label) && m.startSeconds > 0.5,
        )
      : undefined;
    const derivedStaticHookEndSec = staticHookMarker?.endSeconds ?? staticDemoMarker?.startSeconds;
    const resolvedHookEndMs =
      hasStaticSections && typeof derivedStaticHookEndSec === "number" && Number.isFinite(derivedStaticHookEndSec)
        ? Math.round(derivedStaticHookEndSec * 1000)
        : hookEndMs;
    return reply({
      ok: true,
      source: {
        referenceId: refId,
        sourceSha256,
        transcriptSha256,
        selectionSha256,
        hookText: hasStaticSections && staticFormat?.script?.hook ? staticFormat.script.hook : hookText,
        ...(hasStaticSections && staticFormat?.script?.demo ? { demoText: staticFormat.script.demo } : {}),
        ...(hasStaticSections && staticFormat?.script?.outro ? { outroText: staticFormat.script.outro } : {}),
        hookEndMs: resolvedHookEndMs,
        ...(hasStaticSectionsSupport ? { unified: true } : {}),
      },
      enabled,
      requiresUpgrade,
      business: buildBusinessSummary(profile),
    });
  } catch (error) { return failure(error); }
}

async function handleSectionsPost(
  request: Request,
  rawJson: Record<string, unknown>,
  user: { uid: string },
) {
  const parsed = SectionsBody.safeParse(rawJson);
  if (!parsed.success || request.headers.get("Idempotency-Key") !== parsed.data.requestKey) {
    return reply({ ok: false, message: "Review your script sections before remixing." }, 400);
  }
  const body = parsed.data;
  const storage = db();
  const payloadHash = createHash("sha256")
    .update(JSON.stringify({ purpose: "talking_head_sections", ...body, requestKey: undefined }))
    .digest("hex");
  const previous = await storage
    .from("explore_text_remixes")
    .select("payload_hash,status,output_json,input_json")
    .eq("user_id", user.uid)
    .eq("request_key", body.requestKey)
    .maybeSingle();
  if (previous.error) throw Error("Storage unavailable.");
  if (previous.data) {
    return previous.data.payload_hash !== payloadHash
      ? reply({ ok: false, message: "This request belongs to different script inputs." }, 409)
      : sectionsReceipt(
          previous.data.status,
          previous.data.output_json,
          previous.data.input_json?.referenceId ?? null,
        );
  }

  const profile = await getBusinessProfileForUser(user.uid);
  const hasReadyProfile = Boolean(profile?.context.businessName && profile.context.productSummary);
  const allowWithoutProfile = Boolean(
    body.tighten || (body.demoDurationSeconds !== undefined && body.demoScript?.trim()),
  );
  if (!allowWithoutProfile && !hasReadyProfile) {
    return reply({ ok: false, message: "Add your business context in Settings before remixing." }, 409);
  }
  if (
    !allowWithoutProfile &&
    hasReadyProfile &&
    typeof body.businessProfileVersion === "number" &&
    profile!.profileVersion !== body.businessProfileVersion
  ) {
    return reply({ ok: false, message: "Your business context changed. Reload the script section before remixing." }, 409);
  }
  if (!allowWithoutProfile && typeof body.businessProfileVersion !== "number") {
    return reply({ ok: false, message: "Review your script sections before remixing." }, 400);
  }
  if (!process.env.OPENAI_API_KEY?.trim()) throw Error("Provider unavailable.");
  const model = process.env.OPENAI_TALKING_HEAD_SCRIPT_MODEL?.trim() || TALKING_HEAD_SCRIPT_MODEL;
  if (!["gpt-6.1-terra", "gpt-6-luna"].includes(model)) {
    throw Error("Unvalidated script model configuration.");
  }

  const originalDemoAudio =
    (body.avatarMode === "talk_demo" || body.avatarMode === "sandwich") &&
    body.demoAudioMode === "original";
  const needDemo = originalDemoAudio
    ? false
    : body.avatarMode === "talk_demo" ||
      body.avatarMode === "sandwich" ||
      Boolean(body.demoScript?.trim());
  const needOutro = body.avatarMode === "sandwich";
  const referenceContext = await resolveReferenceScriptContext(body.referenceId);

  const enrichedBusinessContext = hasReadyProfile
    ? buildTalkingHeadScriptBusinessContext(profile)
    : null;
  const input = {
    purpose: "talking_head_sections",
    referenceId: body.referenceId ?? null,
    avatarMode: body.avatarMode,
    ...(originalDemoAudio ? { demoAudioMode: "original" as const } : {}),
    ...(body.targetDurationSeconds !== undefined
      ? { targetDurationSeconds: body.targetDurationSeconds }
      : {}),
    ...(!originalDemoAudio && body.demoDurationSeconds !== undefined
      ? { demoDurationSeconds: body.demoDurationSeconds }
      : {}),
    ...(!originalDemoAudio && body.demoNotes?.trim() ? { demoNotes: body.demoNotes.trim() } : {}),
    ...(!originalDemoAudio && body.demoBeats?.length ? { demoBeats: body.demoBeats } : {}),
    ...(body.tighten ? { tighten: true } : {}),
    originalSections: {
      hookScript: body.hookScript,
      demoScript: originalDemoAudio ? "" : (body.demoScript ?? ""),
      outroScript: body.outroScript ?? "",
    },
    businessProfileId: hasReadyProfile ? profile!.id : null,
    businessProfileVersion: hasReadyProfile ? profile!.profileVersion : null,
    businessContext: enrichedBusinessContext,
    model,
    reasoningEffort: "medium",
    promptVersion: TALKING_HEAD_SECTIONS_REMIX_PROMPT_VERSION,
  };

  const claim = await storage.rpc("explore_claim_text_remix", {
    p_user_id: user.uid,
    p_request_key: body.requestKey,
    p_payload_hash: payloadHash,
    p_input: input,
  });
  if (claim.error) {
    const isDailyLimit = claim.error.message.includes("remix_daily_limit");
    const isConflict = claim.error.message.includes("remix_request_conflict");
    return reply(
      {
        ok: false,
        message: isDailyLimit
          ? "You've reached today's 20 text remixes. Try again tomorrow."
          : isConflict
            ? "This request belongs to different script inputs."
            : "Could not reserve this remix. No AI request was made.",
      },
      isDailyLimit ? 429 : isConflict ? 409 : 503,
    );
  }
  if (!claim.data?.claimed) {
    return sectionsReceipt(claim.data?.status, claim.data?.output, body.referenceId ?? null);
  }

  try {
    const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 60000 });
    const sectionsInstructions = [
      TALKING_HEAD_SECTIONS_SYSTEM,
      body.targetDurationSeconds !== undefined ? TALKING_HEAD_SECTIONS_DURATION_INSTRUCTIONS : "",
      body.tighten ? TALKING_HEAD_SECTIONS_TIGHTEN_INSTRUCTIONS : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const hasDemoBeats = !originalDemoAudio && Boolean(body.demoBeats && body.demoBeats.length > 0);
    const rawEffectiveVoiceSpeed = body.voiceSpeed ?? referenceContext?.blueprint?.voiceSpeed;
    const effectiveVoiceSpeed =
      typeof rawEffectiveVoiceSpeed === "number" && Number.isFinite(rawEffectiveVoiceSpeed)
        ? Math.min(1.2, Math.max(0.8, rawEffectiveVoiceSpeed))
        : undefined;
    const result = await ai.responses.create({
      model,
      reasoning: { effort: "medium" },
      instructions: sectionsInstructions,
      input: talkingHeadSectionsRemixPayload({
        avatarMode: body.avatarMode,
        hookScript: body.hookScript,
        demoScript: originalDemoAudio ? "" : body.demoScript,
        outroScript: body.outroScript,
        businessContext: enrichedBusinessContext,
        referenceContext,
        targetDurationSeconds: body.targetDurationSeconds,
        demoDurationSeconds: originalDemoAudio ? undefined : body.demoDurationSeconds,
        ...(effectiveVoiceSpeed !== undefined ? { voiceSpeed: effectiveVoiceSpeed } : {}),
        ...(originalDemoAudio ? { demoAudioMode: "original" as const } : {}),
        demoNotes: originalDemoAudio ? undefined : body.demoNotes,
        demoBeats: originalDemoAudio ? undefined : body.demoBeats,
        tighten: body.tighten,
      }),
      max_output_tokens: 4000,
      store: false,
      text: {
        format: {
          type: "json_schema",
          name: "talking_head_sections_script",
          strict: true,
          schema: {
            type: "object",
            properties: {
              hookScript: { type: "string" },
              demoScript: { type: "string" },
              outroScript: { type: "string" },
              ...(hasDemoBeats
                ? { demoBeatLines: { type: "array", items: { type: "string" } } }
                : {}),
            },
            required: hasDemoBeats
              ? ["hookScript", "demoScript", "outroScript", "demoBeatLines"]
              : ["hookScript", "demoScript", "outroScript"],
            additionalProperties: false,
          },
        },
      },
    });
    if (result.status !== "completed") throw Error("Incomplete script output.");
    const output = validateTalkingHeadSectionsOutput(JSON.parse(result.output_text), {
      needDemo,
      needOutro,
      avatarMode: body.avatarMode,
      ...(effectiveVoiceSpeed !== undefined ? { voiceSpeed: effectiveVoiceSpeed } : {}),
      targetDurationSeconds: body.targetDurationSeconds,
      demoDurationSeconds: body.demoDurationSeconds,
      ...(hasDemoBeats ? { expectedBeatCount: body.demoBeats!.length } : {}),
    });
    const saved = await storage
      .from("explore_text_remixes")
      .update({
        status: "completed",
        output_json: output,
        input_json: {
          ...input,
          providerResponseId: result.id,
          providerModel: result.model,
          usage: result.usage,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.uid)
      .eq("request_key", body.requestKey)
      .eq("status", "pending")
      .select("request_key")
      .single();
    if (saved.error) {
      return reply(
        {
          ok: false,
          outcome: "uncertain",
          message:
            "The AI answered, but saving could not be confirmed. Check the saved request; do not resubmit.",
        },
        503,
      );
    }
    return sectionsReceipt("completed", output, body.referenceId ?? null);
  } catch (error) {
    await storage
      .from("explore_text_remixes")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("user_id", user.uid)
      .eq("request_key", body.requestKey)
      .eq("status", "pending");
    return reply(
      {
        ok: false,
        outcome: "failed",
        message: formatRemixCatchErrorMessage(
          error,
          "The remix could not be completed. Your script is unchanged. No automatic retry was made.",
        ),
      },
      502,
    );
  }
}

function formatRemixCatchErrorMessage(error: unknown, fallback: string): string {
  const msg = error instanceof Error ? error.message : "";
  if (/exceeds the 30s limit|exceeds the \d+s target|too long for/iu.test(msg)) {
    return "The AI draft ran too long for your target duration. Click Remix again or try a shorter duration — your current script is unchanged.";
  }
  if (/exceeds the .*character limit/iu.test(msg)) {
    return "The AI draft exceeded the script length limit. Click Remix again — your current script is unchanged.";
  }
  return fallback;
}

async function handleBlueprintVersionsPost(
  request: Request,
  rawJson: Record<string, unknown>,
  user: { uid: string },
) {
  const parsed = BlueprintVersionsBody.safeParse(rawJson);
  if (!parsed.success || request.headers.get("Idempotency-Key") !== parsed.data.requestKey) {
    return reply({ ok: false, message: "Review your format and script options before generating." }, 400);
  }
  const body = parsed.data;
  const storage = db();
  const payloadHash = createHash("sha256")
    .update(JSON.stringify({ purpose: "talking_head_blueprint_versions", ...body, requestKey: undefined }))
    .digest("hex");
  const previous = await storage
    .from("explore_text_remixes")
    .select("payload_hash,status,output_json,input_json")
    .eq("user_id", user.uid)
    .eq("request_key", body.requestKey)
    .maybeSingle();
  if (previous.error) throw Error("Storage unavailable.");
  if (previous.data) {
    return previous.data.payload_hash !== payloadHash
      ? reply({ ok: false, message: "This request belongs to different script inputs." }, 409)
      : blueprintVersionsReceipt(previous.data.status, previous.data.output_json, {
          avatarMode: previous.data.input_json?.avatarMode ?? body.avatarMode,
          referenceId: previous.data.input_json?.referenceId ?? null,
        });
  }

  const profile = await getBusinessProfileForUser(user.uid);
  const hasReadyProfile = Boolean(profile?.context.businessName && profile.context.productSummary);
  const hasCustomInstructions = Boolean(body.customInstructions?.trim());
  const hasUserDraftForTiming = Boolean(
    (body.tighten || body.demoDurationSeconds !== undefined) &&
      (body.sourceSections?.hookScript?.trim() || body.sourceSections?.demoScript?.trim()),
  );
  if (!hasReadyProfile && !hasCustomInstructions && !hasUserDraftForTiming) {
    return reply(
      {
        ok: false,
        message: "Add your business context in Settings or enter brief instructions before generating scripts.",
      },
      409,
    );
  }
  if (
    hasReadyProfile &&
    typeof body.businessProfileVersion === "number" &&
    profile!.profileVersion !== body.businessProfileVersion
  ) {
    return reply(
      {
        ok: false,
        message: "Your business context changed. Reload the script section before generating.",
      },
      409,
    );
  }
  if (!process.env.OPENAI_API_KEY?.trim()) throw Error("Provider unavailable.");
  const model = process.env.OPENAI_TALKING_HEAD_SCRIPT_MODEL?.trim() || TALKING_HEAD_SCRIPT_MODEL;
  if (!["gpt-6.1-terra", "gpt-6-luna"].includes(model)) {
    throw Error("Unvalidated script model configuration.");
  }

  const originalDemoAudio =
    (body.avatarMode === "talk_demo" || body.avatarMode === "sandwich") &&
    body.demoAudioMode === "original";
  const needDemo = originalDemoAudio ? false : body.avatarMode !== "full";
  const needOutro = body.avatarMode === "sandwich";
  const referenceContext = await resolveReferenceScriptContext(body.referenceId);
  const enrichedBusinessContext = hasReadyProfile
    ? buildTalkingHeadScriptBusinessContext(profile)
    : null;
  const input = {
    purpose: "talking_head_blueprint_versions",
    avatarMode: body.avatarMode,
    count: body.count,
    concept: body.concept,
    customInstructions: body.customInstructions?.trim() ?? "",
    referenceId: body.referenceId ?? null,
    ...(originalDemoAudio ? { demoAudioMode: "original" as const } : {}),
    ...(body.targetDurationSeconds !== undefined
      ? { targetDurationSeconds: body.targetDurationSeconds }
      : {}),
    ...(!originalDemoAudio && body.demoDurationSeconds !== undefined
      ? { demoDurationSeconds: body.demoDurationSeconds }
      : {}),
    ...(!originalDemoAudio && body.demoNotes?.trim() ? { demoNotes: body.demoNotes.trim() } : {}),
    ...(!originalDemoAudio && body.demoBeats?.length ? { demoBeats: body.demoBeats } : {}),
    ...(body.tighten ? { tighten: true } : {}),
    ...(body.sourceSections ? { sourceSections: body.sourceSections } : {}),
    businessProfileId: hasReadyProfile ? profile!.id : null,
    businessProfileVersion: hasReadyProfile ? profile!.profileVersion : null,
    businessContext: enrichedBusinessContext,
    model,
    reasoningEffort: "medium",
    promptVersion: TALKING_HEAD_BLUEPRINT_VERSIONS_PROMPT_VERSION,
  };

  const claim = await storage.rpc("explore_claim_text_remix", {
    p_user_id: user.uid,
    p_request_key: body.requestKey,
    p_payload_hash: payloadHash,
    p_input: input,
  });
  if (claim.error) {
    const isDailyLimit = claim.error.message.includes("remix_daily_limit");
    const isConflict = claim.error.message.includes("remix_request_conflict");
    return reply(
      {
        ok: false,
        message: isDailyLimit
          ? "You've reached today's 20 AI script generations. Try again tomorrow."
          : isConflict
            ? "This request belongs to different script inputs."
            : "Could not reserve this script generation. No AI request was made.",
      },
      isDailyLimit ? 429 : isConflict ? 409 : 503,
    );
  }
  if (!claim.data?.claimed) {
    return blueprintVersionsReceipt(claim.data?.status, claim.data?.output, {
      avatarMode: body.avatarMode,
      referenceId: body.referenceId ?? null,
    });
  }

  try {
    const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 60000 });
    const blueprintInstructions = [
      TALKING_HEAD_BLUEPRINT_VERSIONS_SYSTEM,
      body.targetDurationSeconds !== undefined ? TALKING_HEAD_SECTIONS_DURATION_INSTRUCTIONS : "",
      body.tighten ? TALKING_HEAD_SECTIONS_TIGHTEN_INSTRUCTIONS : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const hasDemoBeats = !originalDemoAudio && Boolean(body.demoBeats && body.demoBeats.length > 0);
    const rawEffectiveVoiceSpeed = body.voiceSpeed ?? referenceContext?.blueprint?.voiceSpeed;
    const effectiveVoiceSpeed =
      typeof rawEffectiveVoiceSpeed === "number" && Number.isFinite(rawEffectiveVoiceSpeed)
        ? Math.min(1.2, Math.max(0.8, rawEffectiveVoiceSpeed))
        : undefined;
    const result = await ai.responses.create({
      model,
      reasoning: { effort: "medium" },
      instructions: blueprintInstructions,
      input: talkingHeadBlueprintVersionsPayload({
        avatarMode: body.avatarMode,
        count: body.count,
        concept: body.concept,
        customInstructions: body.customInstructions,
        sourceSections: body.sourceSections,
        referenceContext,
        businessContext: enrichedBusinessContext,
        targetDurationSeconds: body.targetDurationSeconds,
        demoDurationSeconds: originalDemoAudio ? undefined : body.demoDurationSeconds,
        ...(effectiveVoiceSpeed !== undefined ? { voiceSpeed: effectiveVoiceSpeed } : {}),
        ...(originalDemoAudio ? { demoAudioMode: "original" as const } : {}),
        demoNotes: originalDemoAudio ? undefined : body.demoNotes,
        demoBeats: originalDemoAudio ? undefined : body.demoBeats,
        tighten: body.tighten,
      }),
      max_output_tokens: 4500,
      store: false,
      text: {
        format: {
          type: "json_schema",
          name: "talking_head_blueprint_versions",
          strict: true,
          schema: {
            type: "object",
            properties: {
              versions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string" },
                    angle: { type: "string" },
                    hookScript: { type: "string" },
                    demoScript: { type: "string" },
                    outroScript: { type: "string" },
                    deliveryStyle: { type: "string" },
                    ...(hasDemoBeats
                      ? { demoBeatLines: { type: "array", items: { type: "string" } } }
                      : {}),
                  },
                  required: hasDemoBeats
                    ? [
                        "label",
                        "angle",
                        "hookScript",
                        "demoScript",
                        "outroScript",
                        "deliveryStyle",
                        "demoBeatLines",
                      ]
                    : [
                        "label",
                        "angle",
                        "hookScript",
                        "demoScript",
                        "outroScript",
                        "deliveryStyle",
                      ],
                  additionalProperties: false,
                },
              },
            },
            required: ["versions"],
            additionalProperties: false,
          },
        },
      },
    });
    if (result.status !== "completed") throw Error("Incomplete script output.");
    const output = validateTalkingHeadBlueprintVersionsOutput(JSON.parse(result.output_text), {
      count: body.count,
      needDemo,
      needOutro,
      avatarMode: body.avatarMode,
      ...(effectiveVoiceSpeed !== undefined ? { voiceSpeed: effectiveVoiceSpeed } : {}),
      targetDurationSeconds: body.targetDurationSeconds,
      demoDurationSeconds: body.demoDurationSeconds,
      ...(hasDemoBeats ? { expectedBeatCount: body.demoBeats!.length } : {}),
    });
    const saved = await storage
      .from("explore_text_remixes")
      .update({
        status: "completed",
        output_json: output,
        input_json: {
          ...input,
          providerResponseId: result.id,
          providerModel: result.model,
          usage: result.usage,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.uid)
      .eq("request_key", body.requestKey)
      .eq("status", "pending")
      .select("request_key")
      .single();
    if (saved.error) {
      return reply(
        {
          ok: false,
          outcome: "uncertain",
          message:
            "The AI answered, but saving could not be confirmed. Check the saved request; do not resubmit.",
        },
        503,
      );
    }
    return blueprintVersionsReceipt("completed", output, {
      avatarMode: body.avatarMode,
      referenceId: body.referenceId ?? null,
    });
  } catch (error) {
    await storage
      .from("explore_text_remixes")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("user_id", user.uid)
      .eq("request_key", body.requestKey)
      .eq("status", "pending");
    return reply(
      {
        ok: false,
        outcome: "failed",
        message: formatRemixCatchErrorMessage(
          error,
          "Could not generate script versions right now. Your current script is unchanged. No automatic retry was made.",
        ),
      },
      502,
    );
  }
}

async function handleSilentReactionBeatsPost(
  request: Request,
  rawJson: Record<string, unknown>,
  user: { uid: string },
) {
  const parsed = SilentReactionBeatsBody.safeParse(rawJson);
  if (!parsed.success || request.headers.get("Idempotency-Key") !== parsed.data.requestKey) {
    return reply({ ok: false, message: "Review your silent reaction text before remixing." }, 400);
  }
  const body = parsed.data;
  const storage = db();
  const payloadHash = createHash("sha256")
    .update(JSON.stringify({ purpose: "silent_reaction_beats", ...body, requestKey: undefined }))
    .digest("hex");
  const previous = await storage
    .from("explore_text_remixes")
    .select("payload_hash,status,output_json,input_json")
    .eq("user_id", user.uid)
    .eq("request_key", body.requestKey)
    .maybeSingle();
  if (previous.error) throw Error("Storage unavailable.");
  if (previous.data) {
    return previous.data.payload_hash !== payloadHash
      ? reply({ ok: false, message: "This request belongs to different overlay inputs." }, 409)
      : silentReactionBeatsReceipt(
          previous.data.status,
          previous.data.output_json,
          previous.data.input_json?.referenceId ?? null,
        );
  }

  const profile = await getBusinessProfileForUser(user.uid);
  const hasReadyProfile = Boolean(profile?.context.businessName && profile.context.productSummary);
  if (!hasReadyProfile) {
    return reply({ ok: false, message: "Add your business context in Settings before remixing." }, 409);
  }
  if (profile!.profileVersion !== body.businessProfileVersion) {
    return reply({ ok: false, message: "Your business context changed. Reload before remixing." }, 409);
  }
  if (!process.env.OPENAI_API_KEY?.trim()) throw Error("Provider unavailable.");
  const model = process.env.OPENAI_TALKING_HEAD_SCRIPT_MODEL?.trim() || TALKING_HEAD_SCRIPT_MODEL;
  if (!["gpt-6.1-terra", "gpt-6-luna"].includes(model)) {
    throw Error("Unvalidated script model configuration.");
  }

  const referenceContext = await resolveReferenceScriptContext(body.referenceId);
  const enrichedBusinessContext = buildTalkingHeadScriptBusinessContext(profile);
  const input = {
    purpose: "silent_reaction_beats",
    referenceId: body.referenceId ?? null,
    beatCount: body.beatCount,
    ...(body.hookText?.trim() ? { hookText: body.hookText.trim() } : {}),
    ...(body.demoBeats?.length ? { demoBeats: body.demoBeats } : {}),
    ...(body.demoNotes?.trim() ? { demoNotes: body.demoNotes.trim() } : {}),
    businessProfileId: profile!.id,
    businessProfileVersion: profile!.profileVersion,
    businessContext: enrichedBusinessContext,
    model,
    reasoningEffort: "medium",
    promptVersion: SILENT_REACTION_BEATS_PROMPT_VERSION,
  };

  const claim = await storage.rpc("explore_claim_text_remix", {
    p_user_id: user.uid,
    p_request_key: body.requestKey,
    p_payload_hash: payloadHash,
    p_input: input,
  });
  if (claim.error) {
    const isDailyLimit = claim.error.message.includes("remix_daily_limit");
    const isConflict = claim.error.message.includes("remix_request_conflict");
    return reply(
      {
        ok: false,
        message: isDailyLimit
          ? "You've reached today's 20 text remixes. Try again tomorrow."
          : isConflict
            ? "This request belongs to different overlay inputs."
            : "Could not reserve this remix. No AI request was made.",
      },
      isDailyLimit ? 429 : isConflict ? 409 : 503,
    );
  }
  if (!claim.data?.claimed) {
    return silentReactionBeatsReceipt(
      claim.data?.status,
      claim.data?.output,
      body.referenceId ?? null,
    );
  }

  try {
    const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 60000 });
    const result = await ai.responses.create({
      model,
      reasoning: { effort: "medium" },
      instructions: SILENT_REACTION_BEATS_SYSTEM,
      input: silentReactionBeatsRemixPayload({
        hookText: body.hookText,
        demoBeats: body.demoBeats,
        beatCount: body.beatCount,
        demoNotes: body.demoNotes,
        businessContext: enrichedBusinessContext,
        referenceContext,
      }),
      max_output_tokens: 1200,
      store: false,
      text: {
        format: {
          type: "json_schema",
          name: "silent_reaction_beats",
          strict: true,
          schema: {
            type: "object",
            properties: {
              hookText: { type: "string" },
              demoBeats: { type: "array", items: { type: "string" } },
            },
            required: ["hookText", "demoBeats"],
            additionalProperties: false,
          },
        },
      },
    });
    if (result.status !== "completed") throw Error("Incomplete overlay output.");
    const output = validateSilentReactionBeatsOutput(JSON.parse(result.output_text), body.beatCount);
    const saved = await storage
      .from("explore_text_remixes")
      .update({
        status: "completed",
        output_json: output,
        input_json: {
          ...input,
          providerResponseId: result.id,
          providerModel: result.model,
          usage: result.usage,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.uid)
      .eq("request_key", body.requestKey)
      .eq("status", "pending")
      .select("request_key")
      .single();
    if (saved.error) {
      return reply(
        {
          ok: false,
          outcome: "uncertain",
          message:
            "The AI answered, but saving could not be confirmed. Check the saved request; do not resubmit.",
        },
        503,
      );
    }
    return silentReactionBeatsReceipt("completed", output, body.referenceId ?? null);
  } catch (error) {
    await storage
      .from("explore_text_remixes")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("user_id", user.uid)
      .eq("request_key", body.requestKey)
      .eq("status", "pending");
    return reply(
      {
        ok: false,
        outcome: "failed",
        message: formatRemixCatchErrorMessage(
          error,
          "Could not remix overlay lines right now. Your text is unchanged.",
        ),
      },
      502,
    );
  }
}

export async function handleTalkingHeadScriptPost(request: Request) {
  try {
    const user = await requirePaidExploreRemixUser(request, { allowFreeVideoPass: false });
    if (process.env.EXPLORE_TEXT_REMIX_ENABLED !== "true") return reply({ ok: false, message: "Script Remix is not enabled. You can still edit your script." }, 503);
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 32768) return reply({ ok: false, message: "The script request is too large." }, 413);
    const jsonBody = JSON.parse(raw) as unknown;
    if (jsonBody && typeof jsonBody === "object" && !Array.isArray(jsonBody)) {
      const mode = (jsonBody as Record<string, unknown>).mode;
      if (mode === "sections") {
        return handleSectionsPost(request, jsonBody as Record<string, unknown>, user);
      }
      if (mode === "blueprint_versions") {
        return handleBlueprintVersionsPost(request, jsonBody as Record<string, unknown>, user);
      }
      if (mode === "silent_reaction_beats") {
        return handleSilentReactionBeatsPost(request, jsonBody as Record<string, unknown>, user);
      }
    }
    const parsed = Body.safeParse(jsonBody);
    if (!parsed.success || request.headers.get("Idempotency-Key") !== parsed.data.requestKey) return reply({ ok: false, message: "Review the hook script before remixing." }, 400);
    const body = parsed.data, storage = db();
    const payloadHash = createHash("sha256").update(JSON.stringify({ purpose: "talking_head_script", ...body, requestKey: undefined })).digest("hex");
    const previous = await storage.from("explore_text_remixes").select("payload_hash,status,output_json,input_json").eq("user_id", user.uid).eq("request_key", body.requestKey).maybeSingle();
    if (previous.error) throw Error("Storage unavailable.");
    if (previous.data) return previous.data.payload_hash !== payloadHash ? reply({ ok: false, message: "This request belongs to different script inputs." }, 409) : receipt(previous.data.status, previous.data.output_json, previous.data.input_json?.source);
    const transcript = getTalkingHeadScript(body.referenceId);
    if (transcript.sourceSha256 !== body.sourceSha256 || transcript.transcriptSha256 !== body.transcriptSha256 || transcript.selectionSha256 !== body.selectionSha256) return reply({ ok: false, message: "The source transcript changed. Reload it before remixing." }, 409);
    const targetDurationSeconds = body.targetDurationSeconds;
    if (hasTalkingHeadRemixDurationLimit(body.referenceId) && targetDurationSeconds === undefined) return reply({ ok: false, message: "Choose a video duration in Create and reopen Script & Remix." }, 400);
    const profile = await getBusinessProfileForUser(user.uid);
    if (!profile?.context.businessName || !profile.context.productSummary) return reply({ ok: false, message: "Add your business context in Settings before remixing." }, 409);
    if (profile.profileVersion !== body.businessProfileVersion) return reply({ ok: false, message: "Your business context changed. Reload the script section before remixing." }, 409);
    if (!process.env.OPENAI_API_KEY?.trim()) throw Error("Provider unavailable.");
    const model = process.env.OPENAI_TALKING_HEAD_SCRIPT_MODEL?.trim() || TALKING_HEAD_SCRIPT_MODEL;
    if (!["gpt-6.1-terra", "gpt-6-luna"].includes(model)) throw Error("Unvalidated script model configuration.");
    const chunks = targetDurationSeconds === undefined ? scriptReceiptBlocks(body.script) : [body.script];
    const source: ReferenceText = { referenceId: body.referenceId, slideId: null, sourceSha256: body.sourceSha256, format: "hook", status: "ready", blocks: chunks.map(text => ({ text, startMs: 0, endMs: transcript.hookEndMs })), extractedAt: transcript.extractedAt, model: "user-reviewed-spoken-script", notes: "Spoken-script receipt only; all blocks cover the selected introduction, not word timings or on-screen overlays." };
    const input = { purpose: "talking_head_script", source, originalScript: body.script, transcriptSha256: body.transcriptSha256, selectionSha256: body.selectionSha256, hookRange: { startMs: 0, endMs: transcript.hookEndMs }, businessProfileId: profile.id, businessProfileVersion: profile.profileVersion, businessContext: profile.context, model, reasoningEffort: "medium", promptVersion: targetDurationSeconds === undefined ? TALKING_HEAD_SCRIPT_PROMPT_VERSION : TALKING_HEAD_DURATION_PROMPT_VERSION, ...(targetDurationSeconds === undefined ? {} : { targetDurationSeconds }) };
    const claim = await storage.rpc("explore_claim_text_remix", { p_user_id: user.uid, p_request_key: body.requestKey, p_payload_hash: payloadHash, p_input: input });
    if (claim.error) return reply({ ok: false, message: claim.error.message.includes("remix_daily_limit") ? "You've reached today's 20 text remixes. Try again tomorrow." : "Could not reserve this remix. No AI request was made." }, claim.error.message.includes("remix_daily_limit") ? 429 : 503);
    if (!claim.data?.claimed) return receipt(claim.data?.status, claim.data?.output, claim.data?.source);
    try {
      const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 60000 });
      const instructions = targetDurationSeconds === undefined ? TALKING_HEAD_SCRIPT_SYSTEM : `${TALKING_HEAD_SCRIPT_SYSTEM}\n\n${TALKING_HEAD_DURATION_INSTRUCTIONS}`;
      const result = await ai.responses.create({ model, reasoning: { effort: "medium" }, instructions, input: talkingHeadScriptRemixPayload(body.script, profile.context, "", targetDurationSeconds), max_output_tokens: 4000, store: false,
        text: { format: { type: "json_schema", name: "talking_head_script", strict: true, schema: { type: "object", properties: { script: { type: "string" } }, required: ["script"], additionalProperties: false } } } });
      if (result.status !== "completed") throw Error("Incomplete script output.");
      const output = validateTalkingHeadScriptOutput(JSON.parse(result.output_text), body.script, targetDurationSeconds);
      const savedOutput = validateRemixOutput({ blocks: scriptReceiptBlocks(output.script, chunks.length), heading: "", body: "" }, source);
      const saved = await storage.from("explore_text_remixes").update({ status: "completed", output_json: savedOutput, input_json: { ...input, providerResponseId: result.id, providerModel: result.model, usage: result.usage }, updated_at: new Date().toISOString() }).eq("user_id", user.uid).eq("request_key", body.requestKey).eq("status", "pending").select("request_key").single();
      if (saved.error) return reply({ ok: false, outcome: "uncertain", message: "The AI answered, but saving could not be confirmed. Check the saved request; do not resubmit." }, 503);
      return receipt("completed", savedOutput, source);
    } catch {
      await storage.from("explore_text_remixes").update({ status: "failed", updated_at: new Date().toISOString() }).eq("user_id", user.uid).eq("request_key", body.requestKey).eq("status", "pending");
      return reply({ ok: false, outcome: "failed", message: targetDurationSeconds === undefined ? "The remix could not be completed. Your script is unchanged. No automatic retry was made." : "A script that fits this duration could not be generated. Your previous words are still available." }, 502);
    }
  } catch (error) { return error instanceof SyntaxError ? reply({ ok: false, message: "Invalid script request." }, 400) : failure(error); }
}
