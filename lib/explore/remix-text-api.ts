import { assertSourceRelativeHookLength } from "../../worker/src/lib/hook-remix-source-relative.ts";
import "server-only";
import { createHash } from "node:crypto";
import OpenAI from "openai";
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import { createClient } from "@supabase/supabase-js";
import { requireAIStudioProUser, requirePaidExploreRemixUser } from "@/lib/ai-studio/server-access";
import { FirebaseAuthRequestError } from "@/lib/firebase/server-auth";
import { getBusinessProfileForUser } from "@/lib/business-profiles/db";
import * as referenceTextStore from "./reference-text-store";

async function resolveReferenceText(
  ...args: Parameters<typeof referenceTextStore.getReferenceText>
) {
  if (typeof referenceTextStore.getUnifiedReferenceText === "function") {
    return referenceTextStore.getUnifiedReferenceText(...args);
  }
  return referenceTextStore.getReferenceText(...args);
}
import { ReferenceTextSchema, RemixRequestSchema, RemixOutputSchema, WallHeadingBodyRemixOutputSchema, isWallHeadingBodySource, validateRemixOutput } from "./reference-text";
import { REMIX_TEXT_PROMPT_VERSION, WALL_REMIX_TEXT_PROMPT_VERSION, remixTextSystemPrompt, remixTextPrompt } from "./remix-text-prompt";
import { HOOK_BRAND_REMIX_PROMPT_VERSION, hookBrandRemixSystemPrompt } from "./hook-remix-brand-prompt";
import { remixInputSource } from "./remix-text-input";
import { hookRemixSource } from "./hook-remix-source";
import { wallTextProfile } from "../../worker/src/lib/wall-initial-text-layout.ts";
import { canAccessCreatorAccounts, isCreatorAccountReference } from "./creator-account-access.ts";
import { isCreatorSlideshowReference } from "./creator-slideshows.ts";
import { HookRemixReviewSchema, HookRemixQualityError, hookRemixReviewPayload, acceptHookRemixReview } from "./hook-remix-quality";
import { HOOK_REMIX_CALIBRATED_REVIEW_VERSION as HOOK_REMIX_REVIEW_VERSION, HOOK_REMIX_CALIBRATED_REVIEW_PROMPT as HOOK_REMIX_REVIEW_PROMPT } from "./hook-remix-quality-policy";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store", Vary: "Authorization" } });
function client() {
  const url = process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("Remix storage is unavailable.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function errorResponse(error: unknown) {
  if (error instanceof FirebaseAuthRequestError) return json({ ok: false, message: error.message }, error.status);
  return json({ ok: false, message: "Could not load Remix Text. Try again." }, 503);
}
export async function handleReferenceText(request: Request) {
  try {
    const user = await requireAIStudioProUser(request);
    const url = new URL(request.url), referenceId = url.searchParams.get("referenceId"), slideId = url.searchParams.get("slideId");
    const format = url.searchParams.get("format");
    if (referenceId && referenceId.length > 160 || slideId && slideId.length > 160 || !referenceId && !["hook", "wall_text", "slideshow"].includes(format ?? "")) return json({ ok: false, message: "Choose a valid workflow or reference." }, 400);
    let source = null;
    try { if (referenceId) source = await resolveReferenceText(referenceId, slideId, undefined, user); } catch { return json({ ok: false, message: "This reference text is unavailable. Choose another source." }, 400); }
    const profile = await getBusinessProfileForUser(user.uid);
    const enabled = process.env.EXPLORE_TEXT_REMIX_ENABLED === "true"
      && Boolean(process.env.OPENAI_API_KEY?.trim())
      && Boolean((process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
    let automaticTextRemaining: number | undefined;
    if (url.searchParams.get("automatic") === "true" && enabled) {
      const allowance = await client().from("explore_text_remixes").select("request_key", { count: "exact", head: true }).eq("user_id", user.uid).gt("created_at", new Date(Date.now() - 86400000).toISOString());
      if (allowance.error) return json({ ok: false, message: "Could not check your text allowance. Retry or turn off automatic text." }, 503);
      automaticTextRemaining = Math.max(0, 20 - (allowance.count ?? 20));
    }
    return json({ ok: true, source: source ? hookRemixSource(source) : null, enabled,
      ...(url.searchParams.get("automatic") === "true" ? { automaticTextEnabled: enabled && (source?.format === "wall_text"
        ? process.env.EXPLORE_AUTOMATIC_WALL_TEXT_ENABLED === "true" && Boolean(wallTextProfile(source.referenceId, source.sourceSha256))
        : process.env.EXPLORE_AUTOMATIC_HOOK_TEXT_ENABLED === "true"), automaticTextRemaining } : {}),
      businessContext: { name: profile?.context.businessName ?? null, ready: Boolean(profile?.context.businessName && profile.context.productSummary) } });
  } catch (error) { return errorResponse(error); }
}

/** A saved claim precedes every paid call. Pending/uncertain requests never resubmit. */
export async function handleTextRemix(request: Request) {
  try {
    const user = await requirePaidExploreRemixUser(request, { allowFreeVideoPass: true });
    if (process.env.EXPLORE_TEXT_REMIX_ENABLED !== "true") return json({ ok: false, message: "Remix Text is not enabled yet." }, 503);
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 32768) return json({ ok: false, message: "The remix request is too large." }, 413);
    const parsed = RemixRequestSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || request.headers.get("Idempotency-Key") !== parsed.data.requestKey) return json({ ok: false, message: "Choose a valid reference and request." }, 400);
    return await remixTextForOwner(user.uid, parsed.data, user);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ ok: false, message: "Invalid remix request." }, 400);
    return errorResponse(error);
  }
}

/** Caller authenticates and checks current access; the website and MCP share claims and validation. */
export async function remixTextForOwner(userId: string, value: unknown, actor?: { uid: string; email: string | null; emailVerified: boolean }) {
  try {
    if (process.env.EXPLORE_TEXT_REMIX_ENABLED !== "true") return json({ ok: false, message: "Remix Text is not enabled yet." }, 503);
    const parsed = RemixRequestSchema.safeParse(value);
    if (!parsed.success) return json({ ok: false, message: "Choose a valid reference and request." }, 400);
    const body = parsed.data;
    if ((isCreatorAccountReference(body.referenceId) || isCreatorSlideshowReference(body.referenceId)) && (actor?.uid !== userId || !canAccessCreatorAccounts(actor))) return json({ ok: false, message: "This reference is unavailable." }, 404);
    const db = client();
    // Omitted fields keep the original hash so existing receipts remain recoverable.
    const payloadHash = createHash("sha256").update(JSON.stringify({ referenceId: body.referenceId, slideId: body.slideId, instructions: body.instructions,
      ...(body.format !== undefined ? { format: body.format } : {}), ...(body.referenceBlocks !== undefined ? { referenceBlocks: body.referenceBlocks } : {}) })).digest("hex");
    const { data: previous, error: readError } = await db.from("explore_text_remixes").select("payload_hash,status,output_json,input_json").eq("user_id", userId).eq("request_key", body.requestKey).maybeSingle();
    if (readError) return json({ ok: false, message: "Remix storage is unavailable. No AI request was made." }, 503);
    if (previous) {
      if (previous.payload_hash !== payloadHash) return json({ ok: false, message: "This remix request belongs to different instructions." }, 409);
      return receiptResponse(previous.status, previous.output_json, previous.input_json?.source);
    }
    let original = null;
    try { if (body.referenceId) original = await resolveReferenceText(body.referenceId, body.slideId, body.format, actor); } catch { return json({ ok: false, message: "Choose an available reference or slide." }, 400); }
    if (body.referenceId && !body.referenceBlocks && (!original || original.status !== "ready")) return json({ ok: false, message: "This reference text has not been prepared for remixing yet." }, 409);
    let source;
    try { source = remixInputSource(body, original); } catch (error) { return json({ ok: false, message: error instanceof Error ? error.message : "Enter valid starting text." }, 400); }
    const profile = await getBusinessProfileForUser(userId);
    if (!profile?.context.businessName || !profile.context.productSummary) return json({ ok: false, message: "Add your business context in Settings before remixing." }, 409);
    if (!process.env.OPENAI_API_KEY?.trim()) return json({ ok: false, message: "Text generation is unavailable." }, 503);
    const model = process.env.OPENAI_TEXT_REMIX_MODEL?.trim() || "gpt-5.6-luna";
    const promptVersion = source.format === "hook" ? HOOK_BRAND_REMIX_PROMPT_VERSION : source.format === "wall_text" ? WALL_REMIX_TEXT_PROMPT_VERSION : REMIX_TEXT_PROMPT_VERSION;
    // Opt-in until the broader paid comparison and release review are accepted.
    const reviewEnabled = source.format === "hook" && process.env.EXPLORE_HOOK_REMIX_REVIEW_ENABLED === "true";
    const structuredWall = isWallHeadingBodySource(source);
    const input = { source, businessProfileId: profile.id, businessProfileVersion: profile.profileVersion, businessContext: profile.context, instructions: body.instructions, model, promptVersion,
      ...(structuredWall ? { outputStructure: "heading-body-v1" } : {}),
      ...(reviewEnabled ? { qualityReviewVersion: HOOK_REMIX_REVIEW_VERSION } : {}) };
    const { data: claim, error: claimError } = await db.rpc("explore_claim_text_remix", { p_user_id: userId, p_request_key: body.requestKey, p_payload_hash: payloadHash, p_input: input });
    if (claimError) return json({ ok: false, message: claimError.message.includes("remix_daily_limit") ? "You've reached today's 20 text remixes. Try again tomorrow." : "Could not reserve this remix. No AI request was made." }, claimError.message.includes("remix_daily_limit") ? 429 : 409);
    if (!claim?.claimed) return receiptResponse(claim?.status, claim?.output, claim?.source);
    try {
      const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: reviewEnabled ? 35000 : 60000 });
      const providerDeadline = Date.now() + 70000;
      const completion = await ai.chat.completions.parse({
        model, ...(/^gpt-5/.test(model) ? { reasoning_effort: "medium" as const } : { temperature: 0.2 }), max_completion_tokens: 4000,
        messages: [{ role: "system", content: source.format === "hook" ? hookBrandRemixSystemPrompt(source, profile.context) : remixTextSystemPrompt(source.format, source) }, { role: "user", content: remixTextPrompt(source, profile.context, body.instructions) }],
        response_format: zodResponseFormat(structuredWall ? WallHeadingBodyRemixOutputSchema : RemixOutputSchema, "reference_text_remix"),
      });
      let output;
      if (reviewEnabled) {
        const draft = RemixOutputSchema.parse(completion.choices[0]?.message.parsed);
        const remaining = providerDeadline - Date.now();
        if (remaining <= 0) throw new HookRemixQualityError("review_deadline");
        const reviewed = await ai.chat.completions.parse({
          model, ...(/^gpt-5/.test(model) ? { reasoning_effort: "medium" as const } : { temperature: 0.2 }), max_completion_tokens: 4000,
          messages: [{ role: "system", content: HOOK_REMIX_REVIEW_PROMPT }, { role: "user", content: hookRemixReviewPayload(source, profile.context, body.instructions, draft, HOOK_REMIX_REVIEW_VERSION) }],
          response_format: zodResponseFormat(HookRemixReviewSchema, "hook_remix_review"),
        }, { timeout: Math.min(35000, remaining) });
        const accepted = acceptHookRemixReview(reviewed.choices[0]?.message.parsed, source, profile.context, body.instructions, draft, HOOK_REMIX_REVIEW_VERSION);
        output = accepted.output;
        // Operational counts without customer source text or business facts in logs.
        console.info("Hook remix quality review", { requestKey: body.requestKey, version: HOOK_REMIX_REVIEW_VERSION, decision: accepted.review.decision, providerMs: 70000 - (providerDeadline - Date.now()) });
      } else output = validateRemixOutput(structuredWall ? WallHeadingBodyRemixOutputSchema.parse(completion.choices[0]?.message.parsed) : completion.choices[0]?.message.parsed, source);
      if (source.format === "hook") assertSourceRelativeHookLength(output.blocks, source, profile.context);
      const saved = await db.from("explore_text_remixes").update({ status: "completed", output_json: output, updated_at: new Date().toISOString() }).eq("user_id", userId).eq("request_key", body.requestKey).eq("status", "pending").select("request_key").single();
      if (saved.error) return json({ ok: false, outcome: "uncertain", message: "The AI answered, but saving its result could not be confirmed. This request will not run again automatically." }, 503);
      return json({ ok: true, output, source });
    } catch (error) {
      // Terminal record prevents automatic SDK/network retries from billing twice.
      await db.from("explore_text_remixes").update({ status: "failed", updated_at: new Date().toISOString() }).eq("user_id", userId).eq("request_key", body.requestKey).eq("status", "pending");
      if (error instanceof HookRemixQualityError) {
        console.warn("Hook remix quality check failed", { requestKey: body.requestKey, version: HOOK_REMIX_REVIEW_VERSION, code: error.code });
        return json({ ok: false, outcome: "failed", message: error.message }, 502);
      }
      return json({ ok: false, outcome: "failed", message: "The remix could not be completed. Your text is unchanged. You can start a new remix." }, 502);
    }
  } catch (error) {
    if (error instanceof SyntaxError) return json({ ok: false, message: "Invalid remix request." }, 400);
    return errorResponse(error);
  }
}
function receiptResponse(status: string, output: unknown, source: unknown) {
  if (status === "completed") {
    try {
      const original = ReferenceTextSchema.parse(source);
      return json({ ok: true, output: validateRemixOutput(output, original), source: original });
    } catch { return json({ ok: false, outcome: "uncertain", message: "The saved remix could not be verified. This request will not be submitted again." }, 503); }
  }
  return json({ ok: false, outcome: status === "failed" ? "failed" : "uncertain", message: status === "failed" ? "This remix failed. You can start a new remix." : "This request may still be processing. Check its result again; it will not be submitted twice." }, 409);
}


/** Read an owned receipt without current creation gates, plan checks or provider calls. */
export async function getTextRemixForOwner(userId: string, requestKey: string) {
  try {
    const { data, error } = await client().from("explore_text_remixes")
      .select("status,output_json,input_json").eq("user_id", userId).eq("request_key", requestKey).maybeSingle();
    if (error) return json({ ok: false, message: "Remix storage is unavailable." }, 503);
    if (!data) return json({ ok: false, message: "This saved remix was not found." }, 404);
    return receiptResponse(data.status, data.output_json, data.input_json?.source);
  } catch (error) { return errorResponse(error); }
}


const remixHistoryCursor = z.strictObject({ version:z.literal(1), owner:z.string().regex(/^[a-f0-9]{64}$/),
  createdAt:z.string().datetime({offset:true}), requestKey:z.uuid() });
export async function listTextRemixesForOwner(userId: string, options: { limit:number; cursor?:string }) {
  try {
    const owner = createHash("sha256").update(userId).digest("hex");
    let cursor: z.infer<typeof remixHistoryCursor> | null = null;
    if (options.cursor) {
      try {
        if (!/^[A-Za-z0-9_-]+$/.test(options.cursor)) throw Error();
        cursor = remixHistoryCursor.parse(JSON.parse(Buffer.from(options.cursor,"base64url").toString("utf8")));
        if (cursor.owner !== owner) throw Error();
      } catch { return json({ ok:false, message:"Choose a valid text-remix history cursor for this account." },400); }
    }
    let query = client().from("explore_text_remixes").select("request_key,status,created_at,updated_at")
      .eq("user_id",userId).order("created_at",{ascending:false}).order("request_key",{ascending:false}).limit(options.limit+1);
    if (cursor) query = query.or(`created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},request_key.lt.${cursor.requestKey})`);
    const { data,error } = await query;
    if (error) return json({ok:false,message:"Remix history is unavailable."},503);
    const items = (data ?? []).slice(0,options.limit), last = items.at(-1);
    return json({ok:true,items,next_cursor:data && data.length>options.limit && last
      ? Buffer.from(JSON.stringify({version:1,owner,createdAt:last.created_at,requestKey:last.request_key})).toString("base64url") : null});
  } catch (error) { return errorResponse(error); }
}
