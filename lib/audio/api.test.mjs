import assert from "node:assert/strict";
import { confirmToolResult } from "../../scripts/mcp-confirm-client.mjs";
import { createHash, randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { beforeEach, mock, test } from "node:test";
import { AudioError, resolveAudioAccount } from "../../worker/src/lib/audio-contract.ts";
// Load the real helpers through a distinct URL so the canonical module stays
// uncached and the provider mock below can replace it for the application import.
const { getElevenLabsApiKey, toAudioVoice, ElevenLabsError } = await import("../../worker/src/lib/elevenlabs-audio.ts?audio-test-real=1");

registerHooks({ resolve(specifier, context, nextResolve) { return nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context); } });
class AuthError extends Error { constructor() { super("Sign in to continue."); this.status = 401; } }
class BillingError extends Error { constructor() { super("Billing unavailable."); this.status = 503; } }
let owner, account, subscription, billingError, calls, tables, failAuth, quotaError, emptyCatalogue, catalogueError, providerDeleteError, storageDeleteError, voiceMetadata, onVoiceRead, voiceReadError, onAssetInsert, onSaveAudio, bookmarkDbError, onRequestCreated;
const voices = [
  { voice_id: "default", name: "Default", category: "premade" },
  { voice_id: "community", name: "Community", category: "professional", sharing: { status: "enabled", enabled_in_library: true, review_status: "allowed" } },
  { voice_id: "alice-clone", name: "Alice", category: "cloned" },
  { voice_id: "bob-clone", name: "Bob", category: "cloned" },
  { voice_id: "workspace-private", name: "Private workspace PVC", category: "professional" },
];
const model = { id: "eleven_flash_v2_5", name: "Flash v2.5", languages: ["en"] };
class Provider {
  async account() { calls.accounts++; if (catalogueError) throw catalogueError; return account; }
  async models() { return [model]; }
  async voices(type) { return emptyCatalogue ? [] : type === "default" ? voices.slice(0, 1) : voices; }
  async voice(id) { calls.voiceReads.push(id); onVoiceRead?.(id); if (voiceReadError) throw voiceReadError; return voiceMetadata.get(id) ?? voices.find(voice => voice.voice_id === id); }
  async deleteVoice(id) { calls.events.push("provider.delete"); calls.deleted.push(id); if (providerDeleteError) throw providerDeleteError; }
}
function query(table) {
  const filters = []; const predicates = []; let single = false; let mutation = null; let rowLimit = Infinity; const ordering = [];
  const result = () => {
    if (table === "audio_voice_bookmarks" && bookmarkDbError) return { data: null, error: new Error("Database unavailable") };
    let rows = (tables[table] ?? []).filter(row => filters.every(([field, value, negate]) => negate ? row[field] !== value : row[field] === value) && predicates.every(predicate => predicate(row)));
    if (ordering.length) rows.sort((a,b)=>{for(const [field,ascending] of ordering){const cmp=String(a[field]).localeCompare(String(b[field]));if(cmp)return ascending?cmp:-cmp;}return 0;});
    rows=rows.slice(0,rowLimit);
    if(mutation)calls.dbMutations=(calls.dbMutations??0)+1;
    if (mutation?.type === "insert") {
      if (table === "audio_assets") {
        const injected = onAssetInsert?.(mutation.value); if (injected) return injected;
        if (tables[table]?.some(row => row.id === mutation.value.id)) return { data: null, error: new Error("Duplicate primary key") };
      }
      tables[table] ??= []; tables[table].push(table === "audio_assets" ? {created_at:"2026-10-12T00:00:00Z",generation_id:null,...mutation.value} : mutation.value);
    }
    if (mutation?.type === "delete") tables[table] = (tables[table] ?? []).filter(row => !rows.includes(row));
    if (mutation?.type === "upsert") {
      tables[table] ??= [];
      if (table === "audio_voice_preferences") {
        const existing = tables[table].find(row => row.user_id === mutation.value.user_id);
        if (existing) Object.assign(existing, mutation.value); else tables[table].push(mutation.value);
      } else if (!tables[table].some(row => row.user_id === mutation.value.user_id && row.voice_id === mutation.value.voice_id)) tables[table].push(mutation.value);
    }
    if (mutation?.type === "update") rows.forEach(row => Object.assign(row, mutation.value));
    return { data: single ? rows[0] ?? null : rows, error: null };
  };
  const chain = { select() { return chain; }, eq(field, value) { filters.push([field,value,false]); return chain; }, neq(field, value) { filters.push([field,value,true]); return chain; }, in(field, values) { predicates.push(row => values.includes(row[field])); return chain; }, or(expression) { if(expression.startsWith('created_at.lt.')){const match=/^created_at\.lt\.(.*),and\(created_at\.eq\.(.*),id\.lt\.([^)]*)\)$/.exec(expression);assert.ok(match);predicates.push(row=>row.created_at<match[1]||row.created_at===match[2]&&row.id<match[3]);return chain;} const conditions = expression.split(",").map(part => part.split(".")); predicates.push(row => conditions.some(([field,operator,value]) => operator === "is" && value === "null" ? row[field] == null : operator === "neq" ? row[field] !== value : row[field] === value)); return chain; }, order(field,options) { ordering.push([field,options?.ascending??true]); return chain; }, limit(value) { rowLimit=value; return chain; }, returns() { return chain; }, maybeSingle() { single = true; return chain; }, insert(value) { mutation = { type: "insert", value }; return chain; }, upsert(value, options) { assert.equal(options.onConflict, table === "audio_voice_preferences" ? "user_id" : "user_id,voice_id"); if (table === "audio_voice_bookmarks") assert.equal(options.ignoreDuplicates, true); mutation = { type: "upsert", value }; return chain; }, update(value) { mutation = { type: "update", value }; return chain; }, delete() { mutation = { type: "delete" }; return chain; }, then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); } };
  return chain;
}
const db = { from: query, storage: { from: () => ({ remove: async keys => { calls.events.push("storage.remove"); calls.removed.push(...keys); return { error: storageDeleteError }; } }) } };
async function runRpc(name, args) {
  calls.rpc.push({ name, args });
  if (name === "retire_audio_voice") {
    const profile = tables.audio_voice_profiles.find(row => row.id === args.p_id && row.user_id === args.p_user_id);
    if (!profile) throw new AudioError("Voice not found.", 404);
    if (profile.status === "creating" || tables.audio_generation_requests.some(row => row.user_id === args.p_user_id && row.voice_id === profile.provider_voice_id && ["queued","processing","streaming","uncertain"].includes(row.status))) throw new AudioError("Voice in use.", 409);
    profile.status = "deleted"; calls.events.push("retire.voice"); return { ...profile };
  }
  if (name === "retire_audio_asset") {
    const asset = tables.audio_assets.find(row => row.id === args.p_id && row.user_id === args.p_user_id);
    if (!asset) throw new AudioError("Audio not found.", 404);
    const requests = tables.audio_generation_requests.filter(row => row.user_id === args.p_user_id && [row.source_asset_id,row.output_asset_id,row.id].includes(args.p_id));
    if (asset.status === "processing" || tables.audio_voice_profiles.some(row => row.user_id === args.p_user_id && row.source_asset_id === args.p_id && (["creating","ready","verification_required"].includes(row.status) || row.provider_voice_id)) || requests.some(row => ["queued","processing","streaming","uncertain"].includes(row.status))) throw new AudioError("Recording in use.", 409);
    asset.status = "deleted"; calls.events.push("retire.asset"); return { asset: { ...asset }, chunk_count: requests.find(row => row.id === asset.generation_id)?.chunk_count ?? 0 };
  }
  if (quotaError) throw quotaError;
  if (onRequestCreated) return onRequestCreated(args);
  return { id: args.p_id, job_id: "job", status: "queued", test_only: args.p_payload.testOnly, credits: args.p_credits };
}
mock.module("next/server", { namedExports: { NextResponse: { json: (body, options) => Response.json(body, options) } } });
mock.module("../firebase/server-auth.ts", { namedExports: { FirebaseAuthRequestError: AuthError, requireFirebaseUser: async () => { if (failAuth) throw new AuthError(); return { uid: owner, emailVerified: true }; } } });
mock.module("../billing/subscription-db.ts", { namedExports: { BillingAccessError: BillingError, getUserSubscription: async (_uid, options) => { calls.subscriptionOptions.push(options); if (billingError) throw billingError; return subscription; } } });
mock.module("../jobs/background-jobs.ts", { namedExports: { getBackgroundJobById: async id => {const row=tables.audio_generation_requests.find(r=>r.job_id===id);return {id:row?.job_id??"job",userId:row?.user_id??owner,jobType:"generate_audio",status:row?.status??"queued"};}, getBackgroundJobForUser: async ({jobId,userId})=>{
  const row=tables.audio_generation_requests.find(r=>r.job_id===jobId&&r.user_id===userId);
  return row?{id:jobId,userId:row._jobOwner??row.user_id,jobType:row._jobType??'generate_audio',status:row._jobStatus??row.status,
    idempotencyKey:row._jobKey??'audio:'+row.request_key,input:{audioRequestId:row._jobRequest??row.id}}:null;
} } });
mock.module("../jobs/background-job-service.ts", { namedExports: { dispatchQueuedBackgroundJobForRecovery: async () => { calls.dispatches++; } } });
mock.module("../queues/job-queue.ts", { namedExports: { getMissingJobQueueEnvVars: () => [] } });
mock.module("../../worker/src/lib/elevenlabs-audio.ts", { namedExports: { ElevenLabsAudio: Provider, getElevenLabsApiKey, toAudioVoice } });
mock.module("./public-voice-catalogue.ts", { namedExports: { publicElevenLabsCatalogue: { voices: async () => [{ id: "CwhRBWXzGAHq8TQ4Fs17", name: "Roger", category: "premade", labels: { accent: "american" }, description: "", previewUrl: "https://storage.googleapis.com/eleven-public-prod/premade/voices/CwhRBWXzGAHq8TQ4Fs17/sample.mp3", private: false, available: false }] } } });
mock.module("../../worker/src/lib/audio-store.ts", { namedExports: {
  privateAudioConfigured: () => true,
  deletePrivateAudio: async keys => { calls.events.push("storage.remove"); calls.removed.push(...keys); if (storageDeleteError) throw storageDeleteError; },
  audioDb: () => db, audioRpc: runRpc,
  getAudioRequest: async (id, uid) => tables.audio_generation_requests.find(row => row.id === id && row.user_id === uid) ?? null,
  readPrivateAudio: async key => { calls.reads.push(key); return calls.saved.get(key)??new Uint8Array([1,2,3,4]); }, savePrivateAudio: async (key, bytes) => { calls.writes++; calls.saved.set(key, new Uint8Array(bytes)); await onSaveAudio?.(); },
} });
const api = await import("./api.ts");
const bookmarkApi = await import("../../app/api/audio/bookmarks/route.ts");
const selectionApi = await import("../../app/api/audio/selection/route.ts");
const bookmarkRequest = (body) => new Request("https://www.getugcpilot.com/api/audio/bookmarks?userId=bob", {
  ...(body === undefined ? {} : { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
});

test("Free accounts can persist and remove bookmarks without provider or generation calls", async () => {
  subscription = { isActive: false, planKey: "free" };
  assert.deepEqual(await (await bookmarkApi.GET(bookmarkRequest())).json(), { voiceIds: [] });
  for (let i = 0; i < 2; i++) {
    const response = await bookmarkApi.PUT(bookmarkRequest({ voiceId: "default", bookmarked: true }));
    assert.equal(response.status, 200); assert.match(response.headers.get("cache-control"), /private, no-store/);
    assert.deepEqual(await response.json(), { voiceId: "default", bookmarked: true });
  }
  assert.equal(tables.audio_voice_bookmarks.length, 1);
  assert.deepEqual(await (await bookmarkApi.GET(bookmarkRequest())).json(), { voiceIds: ["default"] });
  await bookmarkApi.PUT(bookmarkRequest({ voiceId: "default", bookmarked: false }));
  await bookmarkApi.PUT(bookmarkRequest({ voiceId: "default", bookmarked: false }));
  assert.deepEqual(await (await bookmarkApi.GET(bookmarkRequest())).json(), { voiceIds: [] });
  assert.equal(calls.accounts, 0); assert.equal(calls.dispatches, 0); assert.equal(calls.rpc.length, 0); assert.equal(calls.writes, 0); assert.equal(calls.subscriptionOptions.length, 0);
});

test("bookmark identities come from verified auth and one account cannot read or remove another's", async () => {
  tables.audio_voice_bookmarks = [{ user_id: "bob", voice_id: "default" }];
  assert.deepEqual(await (await bookmarkApi.GET(bookmarkRequest())).json(), { voiceIds: [] });
  await bookmarkApi.PUT(bookmarkRequest({ voiceId: "default", bookmarked: true }));
  assert.deepEqual(await (await bookmarkApi.GET(bookmarkRequest())).json(), { voiceIds: ["default"] });
  await bookmarkApi.PUT(bookmarkRequest({ voiceId: "default", bookmarked: false }));
  assert.deepEqual(tables.audio_voice_bookmarks, [{ user_id: "bob", voice_id: "default" }]);
  owner = "bob";
  assert.deepEqual(await (await bookmarkApi.GET(bookmarkRequest())).json(), { voiceIds: ["default"] });
});

test("bookmark API rejects unauthenticated reads and writes and malformed or ownership-forging input", async () => {
  failAuth = true;
  assert.equal((await bookmarkApi.GET(bookmarkRequest())).status, 401);
  assert.equal((await bookmarkApi.PUT(bookmarkRequest({ voiceId: "default", bookmarked: true }))).status, 401);
  failAuth = false;
  for (const body of [{ voiceId: "default", bookmarked: true, userId: "bob" }, { voiceId: "default", bookmarked: "true" }, { voiceId: "default" }, { voiceId: "https://example.invalid/voice", bookmarked: true }, { voiceId: "x".repeat(101), bookmarked: true }, null, []]) {
    assert.equal((await bookmarkApi.PUT(bookmarkRequest(body))).status, 400);
  }
  assert.equal((await bookmarkApi.PUT(new Request("https://www.getugcpilot.com/api/audio/bookmarks", { method: "PUT", body: "{" }))).status, 400);
  assert.equal(tables.audio_voice_bookmarks?.length ?? 0, 0);
});

test("bookmark database failure returns a retryable error without impacting speech bootstrap", async () => {
  bookmarkDbError = true;
  for (const response of [await bookmarkApi.GET(bookmarkRequest()), await bookmarkApi.PUT(bookmarkRequest({ voiceId: "default", bookmarked: true }))]) {
    assert.equal(response.status, 503); assert.match((await response.json()).error, /bookmark.*Try again/);
  }
  const bootstrap = await api.handleAudioBootstrap(request("bootstrap?refresh=1"));
  assert.equal(bootstrap.status, 200); assert.equal((await bootstrap.json()).canGenerate, true);
});
beforeEach(() => {
  owner = "alice"; failAuth = false; quotaError = null; emptyCatalogue = false; catalogueError = null; providerDeleteError = null; storageDeleteError = null; voiceMetadata = new Map(); onVoiceRead = null; voiceReadError = null; onAssetInsert = null; onSaveAudio = null;
  account = resolveAudioAccount({ tier: "free", status: "active", character_limit: 10000, can_use_instant_voice_cloning: true });
  subscription = { isActive: true, planKey: "starter" }; billingError = null;
  bookmarkDbError = false; onRequestCreated=null; delete process.env.MEDIA_DELIVERY_SIGNING_SECRET;
  calls = { accounts: 0, dispatches: 0, rpc: [], deleted: [], reads: [], voiceReads: [], writes: 0, saved: new Map(), removed: [], events: [], subscriptionOptions: [] };
  tables = { audio_assets: [], audio_generation_requests: [], audio_voice_profiles: [{ id: randomUUID(), user_id: "alice", provider_voice_id: "alice-clone", name: "My voice", status: "ready" }, { id: randomUUID(), user_id: "bob", provider_voice_id: "bob-clone", name: "Bob", status: "ready" }] };
  process.env.ELEVENLABS_API_KEY = "offline-test"; process.env.AUDIO_GENERATION_ENABLED = "true"; process.env.ELEVENLABS_ALLOWED_VOICE_IDS = "community,bob-clone,workspace-private";
  delete process.env.ELEVENLABS_VOICE_API_KEY;
  process.env.AUDIO_GENERATION_ALLOWED_USER_IDS = "alice"; process.env.AUDIO_GENERATION_PUBLIC_ENABLED = "false"; process.env.NODE_ENV = "production";
});
const request = (path, body, headers) => new Request(`https://offline.invalid/api/audio/${path}`, body ? { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", ...headers } } : { headers });
const input = () => ({ requestKey: randomUUID(), script: "hello", voiceId: "default", modelId: model.id, speed: 1, name: "Test" });

test("Explore Audio selection excludes private voice recordings, free tests and foreign assets before reading bytes", async () => {
  const id = randomUUID(); const asset = { id, user_id: "alice", purpose: "generated", test_only: false, status: "ready", mime_type: "audio/mpeg", object_key: `alice/${id}/final.mp3` };
  tables.audio_assets.push(asset);
  for (const change of [{ purpose: "reference" }, { test_only: true }, { user_id: "bob" }, { status: "deleted" }]) {
    Object.assign(asset, { purpose: "generated", test_only: false, user_id: "alice", status: "ready" }, change);
    assert.ok([403,404].includes((await api.handleAudioAsset(request(`assets/${id}?forExplore=1`), id)).status));
    assert.equal(calls.reads.length, 0);
  }
  Object.assign(asset, { purpose: "generated", test_only: false, user_id: "alice", status: "ready" });
  const response = await api.handleAudioAsset(request(`assets/${id}?forExplore=1`), id);
  assert.equal(response.status, 200); assert.equal(response.headers.get("cache-control"), "private, no-store"); assert.equal(calls.reads.length, 1);
});

test("Audio request-key recovery is a read-only owner lookup, not a new generation or another user's receipt", async () => {
  const key = randomUUID(), otherKey = randomUUID();
  tables.audio_generation_requests.push({ id: randomUUID(), user_id: "alice", request_key: key, status: "queued" }, { id: randomUUID(), user_id: "alice", request_key: otherKey, status: "queued" }, { id: randomUUID(), user_id: "bob", request_key: key, status: "queued" });
  const result = await (await api.handleAudioHistory(request(`history?requestKey=${key}`))).json();
  assert.equal(result.requests.length, 1); assert.equal(result.requests[0].requestKey, key);
  assert.equal(calls.rpc.length, 0); assert.equal(calls.dispatches, 0); assert.equal(calls.accounts, 0);
  assert.equal((await api.handleAudioHistory(request("history?requestKey=malformed"))).status, 400);
});
test("the provider Free tier lists defaults for an eligible UGC plan while hiding community and every private clone", async () => {
  const response = await api.handleAudioBootstrap(request("bootstrap?refresh=1")); const body = await response.json();
  assert.equal(response.status, 200); assert.deepEqual(body.voices.map(v => v.id), ["default"]); assert.equal(body.canClone, false); assert.equal(body.canGenerate, true);
});

test("UGC Free can browse connected Starter voices but cannot create audio, even when invited", async () => {
  subscription = { isActive: false, planKey: "free", trial: { isActive: true }, creditsRemaining: 100 };
  account = resolveAudioAccount({ tier: "starter", status: "active", character_limit: 30000, can_use_instant_voice_cloning: true });
  const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(body.generationAccess, "upgrade_required"); assert.equal(body.canGenerate, false); assert.equal(body.canClone, false); assert.equal(body.canUpload, false);
  assert.deepEqual(body.voices.map(v => v.id), ["default", "community", "alice-clone"]); assert.equal(body.models.length, 1); assert.match(body.message, /Starter, Growth, and Startup/);
  calls.accounts = 0;
  assert.equal((await api.handleAudioGeneration(request("generations", { ...input(), planKey: "growth", isActive: true }))).status, 403);
  assert.equal((await api.handleAudioClone(request("voices", { requestKey: randomUUID(), assetId: randomUUID(), name: "Voice", consent: true }))).status, 403);
  assert.equal((await api.handleAudioUpload(uploadRequest(randomUUID()))).status, 403);
  assert.equal(calls.accounts, 0); assert.equal(calls.rpc.length, 0); assert.equal(calls.dispatches, 0); assert.equal(calls.writes, 0);
});

test("an invite or development environment never grants audio generation to UGC Free", async () => {
  subscription = { isActive: false, planKey: "free" }; process.env.NODE_ENV = "development";
  assert.equal((await api.handleAudioGeneration(request("generations", input()))).status, 403);
  process.env.NODE_ENV = "production"; process.env.AUDIO_GENERATION_PUBLIC_ENABLED = "true"; process.env.AUDIO_GENERATION_ALLOWED_USER_IDS = "";
  const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(body.canGenerate, false); assert.equal(body.voices.length, 1);
  assert.equal((await api.handleAudioGeneration(request("generations", input()))).status, 403);
  assert.equal(calls.rpc.length, 0); assert.equal(calls.dispatches, 0);
});

test("active paid UGC plans can submit a new generation", async () => {
  for (const planKey of ["starter", "growth", "startup"]) {
    subscription = { isActive: true, planKey };
    const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
    assert.equal(body.generationAccess, "allowed"); assert.equal(body.canGenerate, true);
    assert.equal((await api.handleAudioGeneration(request("generations", input()))).status, 202);
  }
  const created = calls.rpc.length;
  for (const subscriptionState of [{ isActive: false, planKey: "starter" }, { isActive: false, planKey: "growth" }, { isActive: true, planKey: "free" }, { isActive: true, planKey: "enterprise" }]) {
    subscription = subscriptionState; assert.equal((await api.handleAudioGeneration(request("generations", input()))).status, 403);
  }
  assert.equal(calls.rpc.length, created);
  assert.ok(calls.subscriptionOptions.every(options => options.strict === true && options.refreshCredits === false));
});

test("an active ElevenLabs Free account generates a noncommercial test for paid UGC plans", async () => {
  process.env.AUDIO_GENERATION_ALLOWED_USER_IDS = ""; process.env.AUDIO_GENERATION_PUBLIC_ENABLED = "true";
  account = resolveAudioAccount({ tier: "free", status: "active", character_limit: 10000, can_use_instant_voice_cloning: true });
  for (const planKey of ["starter", "growth", "startup"]) {
    subscription = { isActive: true, planKey };
    const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
    assert.equal(body.canGenerate, true); assert.equal(body.canClone, false); assert.equal(body.creditCostPer1000, 0);
    assert.equal((await api.handleAudioGeneration(request("generations", input()))).status, 202);
    assert.equal(calls.rpc.at(-1).args.p_payload.testOnly, true); assert.equal(calls.rpc.at(-1).args.p_credits, 0);
  }
  account = resolveAudioAccount({ tier: "starter", status: "past_due", character_limit: 30000, can_use_instant_voice_cloning: true });
  subscription = { isActive: true, planKey: "starter" };
  const blocked = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(blocked.canGenerate, false);
  assert.equal((await api.handleAudioGeneration(request("generations", input()))).status, 403);
});

test("public Starter/Growth subscribers pass the gate and retain existing credit reservations", async () => {
  process.env.AUDIO_GENERATION_ALLOWED_USER_IDS = ""; process.env.AUDIO_GENERATION_PUBLIC_ENABLED = "true";
  account = resolveAudioAccount({ tier: "starter", status: "active", character_limit: 30000 });
  for (const planKey of ["starter", "growth", "startup"]) {
    subscription = { isActive: true, planKey };
    const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
    assert.equal(body.canGenerate, true); assert.equal(body.generationAccess, "allowed"); assert.ok(body.creditCostPer1000 > 0);
    assert.equal((await api.handleAudioGeneration(request("generations", input()))).status, 202);
    assert.ok(calls.rpc.at(-1).args.p_credits > 0);
  }
});

test("downgraded Free owners retain existing recording playback, download, history and cleanup", async () => {
  subscription = { isActive: false, planKey: "free" };
  const id = randomUUID(); tables.audio_assets.push({ id, user_id: owner, name: "Existing voiceover", status: "ready", object_key: `alice/${id}/final.mp3`, mime_type: "audio/mpeg", purpose: "generated", generation_id: null, test_only: false });
  assert.equal((await api.handleAudioHistory(request("history"))).status, 200);
  assert.equal((await api.handleAudioAsset(request(`assets/${id}`), id)).status, 200);
  const download = await api.handleAudioAsset(request(`assets/${id}?download=1`), id); assert.equal(download.status, 200); assert.match(download.headers.get("content-disposition"), /attachment/);
  assert.equal((await api.handleDeleteAudioAsset(request(`assets/${id}`), id)).status, 200);
  assert.equal(calls.accounts, 0); assert.equal(calls.dispatches, 0);
});

test("a billing outage keeps the library usable and fails closed for generation", async () => {
  billingError = new Error("ENTITLEMENTS_UNAVAILABLE");
  const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(body.generationAccess, "unavailable"); assert.equal(body.canGenerate, false); assert.equal(body.voices.length, 1); assert.match(body.message, /could not be checked/);
  calls.accounts = 0; const response = await api.handleAudioGeneration(request("generations", input())); assert.equal(response.status, 503);
  assert.equal(calls.accounts, 0); assert.equal(calls.rpc.length, 0); assert.equal(calls.dispatches, 0);
});

test("downgraded users cannot replay a queued request to dispatch a generation", async () => {
  const value = input(); const { requestKey, ...payload } = value;
  tables.audio_generation_requests.push({ id: randomUUID(), user_id: owner, request_key: requestKey, fingerprint: createHash("sha256").update(JSON.stringify({ kind: "speech", ...payload, testOnly: undefined })).digest("hex"), job_id: "job", status: "queued" });
  subscription = { isActive: false, planKey: "starter" };
  assert.equal((await api.handleAudioGeneration(request("generations", value))).status, 403); assert.equal(calls.dispatches, 0); assert.equal(calls.accounts, 0);
  assert.equal((await api.handleAudioHistory(request("history"))).status, 200);
});
test("Starter lists approved community voices and only the owner's clone", async () => {
  account = resolveAudioAccount({ tier: "starter", status: "active", can_use_instant_voice_cloning: true });
  const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.deepEqual(body.voices.map(v => v.id), ["default","community","alice-clone"]); assert.equal(body.voices[2].name, "My voice");
  assert.equal(body.voices[2].previewUrl, null); assert.equal(body.canClone, true);
});

test("refresh safely reconciles a genuinely verified private clone and its activity state", async () => {
  account = resolveAudioAccount({ tier:"starter",status:"active",can_use_instant_voice_cloning:true });
  const profile = tables.audio_voice_profiles[0]; profile.status = "verification_required";
  tables.audio_generation_requests.push({ id:profile.id,user_id:owner,kind:"clone",status:"completed",voice_profile_id:profile.id });
  voiceMetadata.set("alice-clone",{ voice_id:"alice-clone",name:"Provider name",category:"cloned",preview_url:"https://example.invalid/private.mp3",voice_verification:{ is_verified:true,requires_verification:false } });
  const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(profile.status,"ready"); assert.equal(body.requests[0].voiceStatus,"ready");
  assert.equal(body.voices.find(voice => voice.id === "alice-clone").profileId,profile.id);
  assert.equal(body.voices.find(voice => voice.id === "alice-clone").previewUrl,null);
  assert.deepEqual(calls.voiceReads,["alice-clone"]); assert.equal(calls.rpc.length,0); assert.equal(calls.deleted.length,0);
});

test("verification refresh stays closed for pending, unknown, mismatched and moderated provider records", async () => {
  account = resolveAudioAccount({ tier:"starter",status:"active",can_use_instant_voice_cloning:true });
  const profile = tables.audio_voice_profiles[0]; profile.status = "verification_required";
  const confirmed = { voice_id:"alice-clone",name:"Private",category:"cloned",voice_verification:{ is_verified:true,requires_verification:false } };
  for (const fields of [
    { voice_verification:undefined }, { voice_verification:{ is_verified:false,requires_verification:false } },
    { voice_verification:{ is_verified:true,requires_verification:true } }, { voice_verification:{ is_verified:true } },
    { voice_id:"wrong-voice" }, { category:"premade" }, { sharing:{ review_status:"blocked" } },
    { sharing:{ live_moderation_enabled:true } }, { sharing:{ rate:0.1 } }, { available_for_tiers:["enterprise"] },
  ]) {
    voiceMetadata.set("alice-clone",{ ...confirmed,...fields });
    const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
    assert.equal(profile.status,"verification_required"); assert.equal(body.voices.some(voice => voice.id === "alice-clone"),false);
  }
});

test("verification reconciliation cannot revive concurrent deletion or a changed provider ID", async () => {
  account = resolveAudioAccount({ tier:"starter",status:"active",can_use_instant_voice_cloning:true });
  const profile = tables.audio_voice_profiles[0]; profile.status = "verification_required";
  voiceMetadata.set("alice-clone",{ voice_id:"alice-clone",name:"Private",category:"cloned",voice_verification:{ is_verified:true,requires_verification:false } });
  onVoiceRead = () => { profile.status = "deleted"; };
  let body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(profile.status,"deleted"); assert.equal(body.voices.some(voice => voice.id === "alice-clone"),false);
  profile.status = "verification_required"; profile.provider_voice_id = "alice-clone";
  onVoiceRead = () => { profile.provider_voice_id = "changed-clone"; };
  body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(profile.status,"verification_required"); assert.equal(body.voices.some(voice => voice.private),false);
});

test("Free, foreign and deleted profiles never reconcile, while provider read outages keep defaults usable", async () => {
  tables.audio_voice_profiles[0].status = "verification_required";
  await api.handleAudioBootstrap(request("bootstrap?refresh=1")); assert.equal(calls.voiceReads.length,0);
  account = resolveAudioAccount({ tier:"starter",status:"active",can_use_instant_voice_cloning:true });
  tables.audio_voice_profiles[0].status = "deleted"; tables.audio_voice_profiles[1].status = "verification_required";
  await api.handleAudioBootstrap(request("bootstrap?refresh=1")); assert.equal(calls.voiceReads.length,0);
  tables.audio_voice_profiles[0].status = "verification_required"; voiceReadError = new Error("Provider unavailable");
  const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(body.canGenerate,true); assert.deepEqual(body.voices.map(voice => voice.id),["default","community"]);
  assert.equal(tables.audio_voice_profiles[0].status,"verification_required");
});
test("an identical speech retry returns its original request even after quota runs out", async () => {
  const value = input(); const { requestKey, ...payload } = value;
  const id = randomUUID(); const fingerprint = createHash("sha256").update(JSON.stringify({ kind: "speech", ...payload, testOnly: undefined })).digest("hex");
  tables.audio_generation_requests.push({ id, user_id: owner, request_key: requestKey, fingerprint, job_id: "job", status: "completed", test_only: true, credits: 0 }); account.remaining = 0;
  const response = await api.handleAudioGeneration(request("generations", value)); assert.equal(response.status, 202); assert.equal((await response.json()).id, id);
  assert.equal(calls.accounts, 0); assert.equal(calls.rpc.length, 0);
  const conflict = await api.handleAudioGeneration(request("generations", { ...value, script: "different" })); assert.equal(conflict.status, 409);
});
test("private speech uses the server-selected owner profile, ignoring a client profile ID", async () => {
  account = resolveAudioAccount({ tier: "starter", status: "active", character_limit: 10000, can_use_instant_voice_cloning: true });
  const response = await api.handleAudioGeneration(request("generations", { ...input(), voiceId: "alice-clone", privateVoiceProfileId: tables.audio_voice_profiles[1].id }));
  assert.equal(response.status, 202); assert.equal(calls.rpc[0].args.p_payload.privateVoiceProfileId, tables.audio_voice_profiles[0].id);
});
test("private speech replays its original fingerprint after the voice was retired", async () => {
  const value = { ...input(), voiceId: "alice-clone" }; const { requestKey, ...payload } = value;
  const profile = tables.audio_voice_profiles[0]; profile.status = "deleted"; profile.provider_voice_id = null;
  const fingerprint = createHash("sha256").update(JSON.stringify({ kind: "speech", ...payload, privateVoiceProfileId: profile.id, testOnly: undefined })).digest("hex");
  const id = randomUUID(); tables.audio_generation_requests.push({ id, user_id: owner, request_key: requestKey, fingerprint, voice_profile_id: profile.id, job_id: "job", status: "completed", test_only: false, credits: 0 });
  const response = await api.handleAudioGeneration(request("generations", value));
  assert.equal(response.status, 202); assert.equal((await response.json()).id, id); assert.equal(calls.accounts, 0); assert.equal(calls.rpc.length, 0);
});
test("another user's clone cannot be generated even when its ID is submitted directly", async () => {
  account = resolveAudioAccount({ tier: "starter", status: "active", character_limit: 10000, can_use_instant_voice_cloning: true });
  const response = await api.handleAudioGeneration(request("generations", { ...input(), voiceId: "bob-clone" })); assert.equal(response.status, 403); assert.equal(calls.rpc.length, 0);
});
test("an approved ID cannot expose an unrelated private workspace professional voice", async () => {
  account = resolveAudioAccount({ tier: "starter", status: "active", character_limit: 10000, can_use_instant_voice_cloning: true });
  const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(body.voices.some(voice => voice.id === "workspace-private"), false);
  assert.equal((await api.handleAudioGeneration(request("generations", { ...input(), voiceId: "workspace-private" }))).status, 403);
  assert.equal(calls.rpc.length, 0);
});
test("Free cloning, noninvited production users and unauthenticated access are blocked", async () => {
  assert.equal((await api.handleAudioClone(request("voices", { requestKey: randomUUID(), assetId: randomUUID(), name: "Voice", consent: true }))).status, 403);
  owner = "bob"; assert.equal((await api.handleAudioGeneration(request("generations", input()))).status, 403);
  failAuth = true; assert.equal((await api.handleAudioHistory(request("history"))).status, 401); assert.equal(calls.rpc.length, 0);
});
test("private playback is owner checked and supports byte ranges", async () => {
  const id = randomUUID(); tables.audio_assets.push({ id, user_id: "bob", status: "ready", object_key: "bob/private", mime_type: "audio/mpeg", test_only: true });
  assert.equal((await api.handleAudioAsset(request(`assets/${id}`), id)).status, 404); assert.equal(calls.reads.length, 0);
  owner = "bob"; const response = await api.handleAudioAsset(request(`assets/${id}`, null, { Range: "bytes=1-2" }), id);
  assert.equal(response.status, 206); assert.equal(response.headers.get("content-range"), "bytes 1-2/4"); assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [2,3]);
  assert.match(response.headers.get("content-disposition"), /free-test-audio/);
  assert.equal((await api.handleAudioAsset(request(`assets/${id}`, null, { Range: "bytes=999-" }), id)).status, 416);
});
test("missing configuration leaves a useful disabled screen without provider calls", async () => {
  delete process.env.ELEVENLABS_API_KEY; process.env.AUDIO_GENERATION_ENABLED = "false";
  const response = await api.handleAudioBootstrap(request("bootstrap")); const body = await response.json();
  assert.equal(response.status, 200); assert.equal(body.canGenerate, false); assert.match(body.message, /not been connected/); assert.equal(calls.accounts, 0);
  assert.equal(body.catalogueSource, "public-preview"); assert.equal(body.voices.length, 1); assert.equal(body.voices[0].available, false); assert.equal(body.account, null);
});

test("the existing lowercase hosted ElevenLabs key configures generation", async () => {
  delete process.env.ELEVENLABS_API_KEY; process.env.elevenlabs_api_key = "offline-lowercase";
  try {
    const response = await api.handleAudioBootstrap(request("bootstrap?refresh=1")); const body = await response.json();
    assert.equal(body.configured,true); assert.equal(body.canGenerate,true); assert.deepEqual(body.voices.map(voice => voice.id),["default"]);
    assert.equal(calls.accounts,1);
  } finally { delete process.env.elevenlabs_api_key; }
});
test("public demos do not enable generation when a connected account has no eligible voices", async () => {
  emptyCatalogue = true;
  const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(body.catalogueSource, "public-preview"); assert.equal(body.voices.length, 1); assert.equal(body.canGenerate, false); assert.match(body.message, /No eligible voices/);
  const response = await api.handleAudioGeneration(request("generations", { ...input(), voiceId: body.voices[0].id }));
  assert.equal(response.status, 403); assert.equal(calls.rpc.length, 0);
});
test("provider catalogue errors preserve the real failure reason instead of invite-only or upgrade copy", async () => {
  process.env.AUDIO_GENERATION_ALLOWED_USER_IDS = "";
  process.env.AUDIO_GENERATION_PUBLIC_ENABLED = "true";
  for (const [status, text] of [
    [401, "The ElevenLabs API key is invalid."],
    [402, "The ElevenLabs allowance has been reached."],
    [403, "This voice or feature is unavailable on the ElevenLabs account."],
    [429, "ElevenLabs is busy or its allowance has been reached. Try again later."],
    [503, "ElevenLabs could not complete this request."],
  ]) {
    subscription = { isActive: true, planKey: "starter" };
    catalogueError = new ElevenLabsError(text, status, false);
    const body = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
    assert.equal(body.canGenerate, false);
    assert.equal(body.catalogueSource, "public-preview");
    assert.equal(body.message, text);
    assert.doesNotMatch(body.message, /invited accounts/);
  }
  subscription = { isActive: false, planKey: "free" };
  catalogueError = new ElevenLabsError("The ElevenLabs allowance has been reached.", 402, false);
  const freeOutage = await (await api.handleAudioBootstrap(request("bootstrap?refresh=1"))).json();
  assert.equal(freeOutage.canGenerate, false);
  assert.equal(freeOutage.message, "The ElevenLabs allowance has been reached.");
});
test("quota rejection removes the new recording instead of leaving private storage orphans", async () => {
  quotaError = new AudioError("The audio testing allowance has been reached.", 429);
  const form = new FormData(); const key = randomUUID(); form.append("requestKey", key); form.append("purpose", "reference"); form.append("file", new File([new Uint8Array(100)], "sample.mp3", { type: "audio/mpeg" }));
  const response = await api.handleAudioUpload(new Request("https://offline.invalid/api/audio/uploads", { method: "POST", body: form }));
  assert.equal(response.status, 429); assert.equal(calls.writes, 1); assert.equal(tables.audio_assets.length, 0); assert.equal(calls.removed.length, 1);
});
function uploadRequest(key, fill = 0) {
  const form = new FormData(); form.append("requestKey", key); form.append("purpose", "reference"); form.append("file", new File([new Uint8Array(100).fill(fill)], "sample.mp3", { type: "audio/mpeg" }));
  return new Request("https://offline.invalid/api/audio/uploads", { method: "POST", body: form });
}
test("concurrent conflicting uploads cannot overwrite or remove the winning recording", async () => {
  let release; const bothUploaded = new Promise(resolve => { release = resolve; });
  onSaveAudio = async () => { if (calls.saved.size === 2) release(); await bothUploaded; };
  const key = randomUUID(); const responses = await Promise.all([api.handleAudioUpload(uploadRequest(key, 1)), api.handleAudioUpload(uploadRequest(key, 2))]);
  assert.deepEqual(responses.map(response => response.status).sort(), [202, 409]); assert.equal(tables.audio_assets.length, 1);
  const asset = tables.audio_assets[0]; assert.equal(calls.saved.size, 2); assert.equal(calls.removed.length, 1); assert.equal(calls.removed.includes(asset.object_key), false);
  assert.equal(createHash("sha256").update(calls.saved.get(asset.object_key)).digest("hex"), asset.checksum); assert.equal(calls.dispatches, 1);
});
test("failed initial metadata persistence removes only its unreferenced upload", async () => {
  onAssetInsert = () => ({ data: null, error: new Error("Database unavailable") });
  const response = await api.handleAudioUpload(uploadRequest(randomUUID()));
  assert.equal(response.status, 503); assert.equal(tables.audio_assets.length, 0); assert.deepEqual(calls.removed, [...calls.saved.keys()]); assert.equal(calls.dispatches, 0);
});
test("a lost insert response keeps the committed recording and continues its validation job", async () => {
  onAssetInsert = row => { tables.audio_assets.push(row); return { data: null, error: new Error("Response lost after commit") }; };
  const response = await api.handleAudioUpload(uploadRequest(randomUUID()));
  assert.equal(response.status, 202); assert.equal(tables.audio_assets.length, 1); assert.equal(calls.removed.length, 0); assert.equal(calls.dispatches, 1);
});
test("a recovered initial upload is still removed when no request can reserve quota", async () => {
  onAssetInsert = row => { tables.audio_assets.push(row); return { data: null, error: new Error("Response lost after commit") }; };
  quotaError = new AudioError("Audio quota reached", 429);
  const response = await api.handleAudioUpload(uploadRequest(randomUUID()));
  assert.equal(response.status, 429); assert.equal(tables.audio_assets.length, 0); assert.deepEqual(calls.removed, [...calls.saved.keys()]); assert.equal(calls.dispatches, 0);
});
test("streaming reads persisted chunks only and rejects another owner's request", async () => {
  const id = randomUUID(); tables.audio_generation_requests.push({ id, user_id: "alice", kind: "speech", status: "completed", chunk_count: 2 });
  owner = "bob"; assert.equal((await api.handleAudioStream(request(`generations/${id}/stream`), id)).status, 404); assert.equal(calls.reads.length, 0);
  owner = "alice"; const response = await api.handleAudioStream(request(`generations/${id}/stream`), id);
  assert.equal((await response.arrayBuffer()).byteLength, 8); assert.equal(calls.accounts, 0); assert.deepEqual(calls.reads, [`alice/${id}/chunks/0.mp3`,`alice/${id}/chunks/1.mp3`]);
});
test("removing a recording is owner checked, protects active references and cleans up stream chunks", async () => {
  const id = randomUUID(); const asset = { id, user_id: "alice", status: "ready", object_key: `alice/${id}/final.mp3`, generation_id: id }; tables.audio_assets.push(asset);
  tables.audio_generation_requests.push({ id, user_id: "alice", status: "completed", chunk_count: 2, output_asset_id: id });
  owner = "bob"; assert.equal((await api.handleDeleteAudioAsset(request(`assets/${id}`), id)).status, 404); assert.equal(calls.removed.length, 0);
  owner = "alice"; tables.audio_voice_profiles.push({ id: randomUUID(), user_id: owner, source_asset_id: id, status: "ready" });
  assert.equal((await api.handleDeleteAudioAsset(request(`assets/${id}`), id)).status, 409);
  tables.audio_voice_profiles.pop(); assert.equal((await api.handleDeleteAudioAsset(request(`assets/${id}`), id)).status, 200);
  assert.deepEqual(calls.removed, [`alice/${id}/final.mp3`,`alice/${id}/chunks/0.mp3`,`alice/${id}/chunks/1.mp3`]); assert.equal(asset.status, "deleted");
});
test("private voice removal rejects foreign ownership and active generations", async () => {
  const profile = tables.audio_voice_profiles[0]; owner = "bob";
  assert.equal((await api.handleDeleteAudioVoice(request(`voices/${profile.id}`), profile.id)).status, 404);
  owner = "alice"; tables.audio_generation_requests.push({ user_id: owner, voice_id: profile.provider_voice_id, status: "streaming" });
  assert.equal((await api.handleDeleteAudioVoice(request(`voices/${profile.id}`), profile.id)).status, 409); assert.equal(calls.deleted.length, 0);
  tables.audio_generation_requests = [];
  assert.equal((await api.handleDeleteAudioVoice(request(`voices/${profile.id}`), profile.id)).status, 200); assert.deepEqual(calls.deleted, ["alice-clone"]); assert.equal(profile.status, "deleted");
  assert.deepEqual(calls.events, ["retire.voice","provider.delete"]);
});
test("failed provider removal stays retired and exposes an owner-only explicit cleanup retry", async () => {
  const profile = tables.audio_voice_profiles[0]; providerDeleteError = new AudioError("Provider rejected cleanup.", 500);
  assert.equal((await api.handleDeleteAudioVoice(request(`voices/${profile.id}`), profile.id)).status, 503);
  assert.equal(profile.status, "deleted"); assert.equal(profile.provider_voice_id, "alice-clone");
  const history = await (await api.handleAudioHistory(request("history"))).json();
  assert.deepEqual(history.cleanupPending, [{ id: profile.id, name: "My voice", kind: "voice" }]); assert.equal(JSON.stringify(history).includes("alice-clone"), false);
  owner = "bob"; assert.deepEqual((await (await api.handleAudioHistory(request("history"))).json()).cleanupPending, []);
  owner = "alice"; providerDeleteError = null;
  assert.equal((await api.handleDeleteAudioVoice(request(`voices/${profile.id}`), profile.id)).status, 200); assert.equal(profile.provider_voice_id, null);
  assert.deepEqual((await (await api.handleAudioHistory(request("history"))).json()).cleanupPending, []);
});
test("failed storage removal hides the recording and can resume cleanup after reload", async () => {
  const id = randomUUID(); const asset = { id, name: "Recording", user_id: owner, status: "ready", object_key: `alice/${id}/recording`, generation_id: null, cleanup_completed_at: null }; tables.audio_assets.push(asset);
  storageDeleteError = new Error("Temporary storage failure");
  assert.equal((await api.handleDeleteAudioAsset(request(`assets/${id}`), id)).status, 503); assert.equal(asset.status, "deleted");
  assert.equal((await api.handleAudioAsset(request(`assets/${id}`), id)).status, 404);
  const history = await (await api.handleAudioHistory(request("history"))).json();
  assert.equal(history.assets.length, 0); assert.deepEqual(history.cleanupPending, [{ id, name: "Recording", kind: "asset" }]); assert.equal(JSON.stringify(history).includes(asset.object_key), false);
  storageDeleteError = null;
  assert.equal((await api.handleDeleteAudioAsset(request(`assets/${id}`), id)).status, 200); assert.ok(asset.cleanup_completed_at);
  assert.deepEqual((await (await api.handleAudioHistory(request("history"))).json()).cleanupPending, []);
  assert.equal((await api.handleDeleteAudioAsset(request(`assets/${id}`), id)).status, 200); assert.equal(calls.removed.length, 2);
  assert.deepEqual(calls.events.slice(0,2), ["retire.asset","storage.remove"]);
});


test("Use It persists independently of bookmarks for Free users and is owner scoped", async () => {
  subscription = { isActive: false, planKey: "free" };
  assert.deepEqual(await (await selectionApi.GET(bookmarkRequest())).json(), { voiceId: null });
  assert.equal((await selectionApi.PUT(bookmarkRequest({voiceId:"default"}))).status, 200);
  assert.equal((await selectionApi.PUT(bookmarkRequest({voiceId:"community"}))).status, 200);
  assert.deepEqual(await (await selectionApi.GET(bookmarkRequest())).json(), {voiceId:"community"});
  assert.equal(tables.audio_voice_preferences.length, 1);
  assert.deepEqual(tables.audio_voice_bookmarks ?? [], []);
  owner = "bob";
  assert.deepEqual(await (await selectionApi.GET(bookmarkRequest())).json(), {voiceId:null});
  await selectionApi.PUT(bookmarkRequest({voiceId:"default"}));
  assert.equal(tables.audio_voice_preferences.length, 2);
  assert.equal(calls.accounts, 0); assert.equal(calls.dispatches, 0); assert.equal(calls.writes, 0);
  assert.equal(calls.subscriptionOptions.length, 0);
});
test("selected voice preferences reject unsigned and forged requests", async () => {
  failAuth=true;
  assert.equal((await selectionApi.GET(bookmarkRequest())).status,401);
  assert.equal((await selectionApi.PUT(bookmarkRequest({voiceId:"default"}))).status,401);
  failAuth=false;
  for(const value of [null,[],{}, {voiceId:"https://unsafe.invalid"}, {voiceId:"default",userId:"bob"}]) {
    assert.equal((await selectionApi.PUT(bookmarkRequest(value))).status,400);
  }
  assert.deepEqual(tables.audio_voice_preferences ?? [],[]);
});


const {registerAudioMcpTools}=await import('../mcp/audio-tools.ts');
const audioTools=new Map();registerAudioMcpTools({registerTool:(name,config,callback)=>audioTools.set(name,{config,callback})});
async function mcpAudio(name,args={},uid='alice',scopes=['account:read','assets:read','assets:write','jobs:read','generation:write']){
  const tool=audioTools.get(name);
  const result=await confirmToolResult(async(next)=>tool.callback(tool.config.inputSchema.parse(next),{http:{authInfo:{scopes,extra:{firebaseUid:uid}}}}),args);
  if(!result.isError)tool.config.outputSchema.parse(result.structuredContent);return result;
}
const audioCode=r=>JSON.parse(r.content[0].text).code;
function savedAudioFixture(){
  const key=randomUUID(),id=randomUUID(),job=randomUUID(),assetId=id;
  const row={id,user_id:'alice',job_id:job,request_key:key,kind:'speech',name:'Saved narration',status:'completed',
    created_at:'2026-10-12T00:00:00.123456Z',credits:1,test_only:false,output_asset_id:assetId,source_asset_id:null,voice_profile_id:null,
    script:'private-script-secret',provider_request_id:'private-provider-secret',error_message:'private-error-secret'};
  const asset={id:assetId,user_id:'alice',name:'Saved narration',purpose:'generated',status:'ready',duration_seconds:8,
    created_at:row.created_at,generation_id:id,test_only:false,object_key:'private-storage-secret'};
  tables.audio_generation_requests.push(row);tables.audio_assets.push(asset);return {key,row,asset};
}

test('all eleven audio tools validate scopes and reject forged ownership/settings before database/provider/queue activity',async()=>{
  const inputs={get_audio_capabilities:{},list_audio_voices:{},list_audio_assets:{},get_audio_asset:{asset_id:randomUUID()},
    list_audio_generations:{},get_audio_generation:{request_id:randomUUID()},generate_audio:{request_id:randomUUID(),script:'Requested words',voice_id:'default',model_id:'eleven_flash_v2_5'},
    create_audio_upload:{request_id:randomUUID(),file_name:'clip.wav',mime_type:'audio/wav',file_size_bytes:100,sha256:'a'.repeat(64),purpose:'exact'},get_audio_preferences:{},set_audio_voice_selection:{voice_id:'default'},set_audio_voice_bookmark:{voice_id:'default',bookmarked:true}};
  assert.equal(audioTools.size,11);
  for(const [name,args] of Object.entries(inputs)){
    assert.equal(audioCode(await mcpAudio(name,args,'alice',[])),'INSUFFICIENT_SCOPE');
    const tool=audioTools.get(name);assert.equal(audioCode(await tool.callback(tool.config.inputSchema.parse(args),{})),'UNAUTHENTICATED');
    for(const field of ['user_id','privateVoiceProfileId','provider_key','url','testOnly','credits'])assert.equal(audioTools.get(name).config.inputSchema.safeParse({...args,[field]:'forged'}).success,false);
  }
  assert.equal(calls.accounts,0);assert.equal(calls.rpc.length,0);assert.equal(calls.dispatches,0);assert.equal(calls.dbMutations??0,0);
});

test('MCP catalogue and capabilities are pure reads while website bootstrap retains private voice reconciliation',async()=>{
  account=resolveAudioAccount({tier:'starter',status:'active',character_limit:10000,can_use_instant_voice_cloning:true});
  tables.audio_voice_profiles=[{id:randomUUID(),user_id:'alice',name:'My pending voice',provider_voice_id:'alice-clone',status:'verification_required'}];
  voiceMetadata.set('alice-clone',{voice_id:'alice-clone',name:'My voice',category:'cloned',voice_verification:{is_verified:true,requires_verification:false}});
  await api.getAudioBootstrapForOwner('alice',{refresh:true,refreshVerification:false});
  const catalogue=(await mcpAudio('list_audio_voices')).structuredContent;
  assert.ok(catalogue.items.some(v=>v.id==='default'));assert.equal(catalogue.items.some(v=>v.id==='alice-clone'),false);
  const caps=(await mcpAudio('get_audio_capabilities')).structuredContent;
  assert.equal(caps.generation_available,true);assert.equal(caps.upload_available,false);assert.equal(caps.download_available,false);assert.equal(caps.voice_clone_available,false);
  assert.equal(tables.audio_voice_profiles[0].status,'verification_required');assert.equal(calls.voiceReads.length,0);assert.equal(calls.dbMutations??0,0);
  assert.doesNotMatch(JSON.stringify(catalogue),/previewUrl|private-storage|operationsLimit|voiceSlotsUsed/);
  const website=await api.handleAudioBootstrap(request('bootstrap?refresh=1'));assert.equal(website.status,200);
  assert.equal(tables.audio_voice_profiles[0].status,'ready');assert.ok(calls.voiceReads.includes('alice-clone'));
});

test('MCP shared voice preferences match website reads, replay safely and never enable a foreign voice',async()=>{
  await mcpAudio('set_audio_voice_selection',{voice_id:'default'});await mcpAudio('set_audio_voice_selection',{voice_id:'default'});
  await mcpAudio('set_audio_voice_bookmark',{voice_id:'default',bookmarked:true});await mcpAudio('set_audio_voice_bookmark',{voice_id:'default',bookmarked:true});
  const pref=(await mcpAudio('get_audio_preferences')).structuredContent;
  assert.deepEqual(pref,{voice_id:'default',bookmarked_voice_ids:['default']});
  assert.deepEqual(await(await selectionApi.GET(request('selection'))).json(),{voiceId:'default'});
  assert.deepEqual(await(await bookmarkApi.GET(bookmarkRequest())).json(),{voiceIds:['default']});
  assert.deepEqual((await mcpAudio('get_audio_preferences',{},'bob')).structuredContent,{voice_id:null,bookmarked_voice_ids:[]});
  await mcpAudio('set_audio_voice_selection',{voice_id:'bob-clone'});
  assert.equal(audioCode(await mcpAudio('generate_audio',{request_id:randomUUID(),script:'Hello',voice_id:'bob-clone',model_id:'eleven_flash_v2_5'})),'AUDIO_ACCESS_REQUIRED');
  assert.equal(calls.rpc.length,0);assert.equal(calls.dispatches,0);
});

test('MCP speech uses the website generation/credit service and identical requests recover the original funded job',async()=>{
  const key=randomUUID(),args={request_id:key,script:'Requested exact words',voice_id:'default',model_id:'eleven_flash_v2_5',speed:1,name:'My speech'};
  const created=(await mcpAudio('generate_audio',args)).structuredContent;
  assert.equal(created.request_id,key);assert.equal(created.status,'queued');assert.equal(calls.rpc.length,1);assert.equal(calls.dispatches,1);
  const rpc=calls.rpc[0];assert.equal(rpc.name,'create_audio_generation_request');assert.equal(rpc.args.p_user_id,'alice');assert.equal(rpc.args.p_request_key,key);assert.equal(rpc.args.p_payload.script,args.script);
  const fingerprint=createHash('sha256').update(JSON.stringify({kind:'speech',script:args.script,voiceId:args.voice_id,modelId:args.model_id,speed:1,name:args.name})).digest('hex');
  tables.audio_generation_requests.push({id:created.generation_id,user_id:'alice',request_key:key,fingerprint,job_id:'job',status:'queued',test_only:false,credits:created.credits});
  account.remaining=0;const replay=(await mcpAudio('generate_audio',args)).structuredContent;
  assert.equal(replay.generation_id,created.generation_id);assert.equal(calls.rpc.length,1);
  assert.equal(audioCode(await mcpAudio('generate_audio',{...args,script:'different words'})),'AUDIO_CONFLICT');assert.equal(calls.rpc.length,1);
  subscription={isActive:false,planKey:'free'};assert.equal(audioCode(await mcpAudio('generate_audio',args)),'AUDIO_ACCESS_REQUIRED');
});

test('MCP recovery verifies exact owner/job/output and remains read-only after generation disable or downgrade',async()=>{
  const f=savedAudioFixture();process.env.AUDIO_GENERATION_ENABLED='false';subscription={isActive:false,planKey:'free'};
  const recovered=(await mcpAudio('get_audio_generation',{request_id:f.key})).structuredContent;
  assert.equal(recovered.confirmed,true);assert.deepEqual(recovered.generation.output_asset_ids,[f.asset.id]);
  assert.doesNotMatch(JSON.stringify(recovered),/private-|script|provider_request_id|object_key|error_message|user_id/);
  assert.equal((await mcpAudio('get_audio_generation',{request_id:f.key},'bob')).structuredContent.confirmed,false);
  assert.equal(calls.rpc.length,0);assert.equal(calls.dispatches,0);assert.equal(calls.accounts,0);assert.equal(calls.dbMutations??0,0);
  for(const change of [{user_id:'bob'},{status:'deleted'},{generation_id:randomUUID()},{purpose:'reference'}]){
    const before={...f.asset};Object.assign(f.asset,change);assert.deepEqual((await mcpAudio('get_audio_generation',{request_id:f.key})).structuredContent.generation.output_asset_ids,[]);Object.assign(f.asset,before);
  }
  for(const change of [{_jobOwner:'bob'},{_jobType:'generate_image'},{_jobRequest:randomUUID()},{_jobKey:'another-job'}]){
    Object.assign(f.row,change);assert.equal(audioCode(await mcpAudio('get_audio_generation',{request_id:f.key})),'AUDIO_UNAVAILABLE');for(const key of Object.keys(change))delete f.row[key];
  }
});

test('audio library and generation history paginate without owner/collection cursor substitution',async()=>{
  process.env.SUPABASE_SERVICE_ROLE_KEY='offline-audio-cursor-secret';
  const fixtures=Array.from({length:3},()=>savedAudioFixture());
  tables.audio_assets.push({...fixtures[0].asset,id:randomUUID(),user_id:'bob'});
  const first=(await mcpAudio('list_audio_assets',{limit:1})).structuredContent;assert.equal(first.items.length,1);assert.ok(first.next_cursor);
  const second=(await mcpAudio('list_audio_assets',{limit:2,cursor:first.next_cursor})).structuredContent;
  assert.equal(second.items.length,2);assert.equal(second.next_cursor,null);assert.ok(second.items.every(a=>a.id!==first.items[0].id));
  assert.equal(audioCode(await mcpAudio('list_audio_assets',{cursor:first.next_cursor},'bob')),'INVALID_CURSOR');
  assert.equal(audioCode(await mcpAudio('list_audio_generations',{cursor:first.next_cursor})),'INVALID_CURSOR');
  const generations=(await mcpAudio('list_audio_generations',{limit:2})).structuredContent;assert.equal(generations.items.length,2);assert.ok(generations.next_cursor);
  assert.equal((await mcpAudio('list_audio_generations',{limit:2,cursor:generations.next_cursor})).structuredContent.items.length,1);
  const asset=fixtures[0].asset;assert.equal((await mcpAudio('get_audio_asset',{asset_id:asset.id})).structuredContent.asset.usable_for_video,true);
  asset.test_only=true;assert.equal((await mcpAudio('get_audio_asset',{asset_id:asset.id})).structuredContent.asset.usable_for_video,false);
  assert.equal(audioCode(await mcpAudio('get_audio_asset',{asset_id:asset.id},'bob')),'NOT_FOUND');
});


test('completed upload and clone history verifies their own exact audio or private profile without inventing generation outputs',async()=>{
  const f=savedAudioFixture();f.row.kind='upload';f.row.source_asset_id=f.asset.id;f.asset.purpose='reference';f.asset.generation_id=null;
  const upload=(await mcpAudio('get_audio_generation',{request_id:f.key})).structuredContent;
  assert.deepEqual(upload.generation.output_asset_ids,[f.asset.id]);
  assert.equal((await mcpAudio('get_audio_asset',{asset_id:f.asset.id})).structuredContent.asset.usable_for_video,false);
  f.row.source_asset_id=randomUUID();assert.deepEqual((await mcpAudio('get_audio_generation',{request_id:f.key})).structuredContent.generation.output_asset_ids,[]);
  f.row.kind='clone';f.row.voice_profile_id=f.row.id;f.row.output_asset_id=null;
  const profile={id:f.row.voice_profile_id,user_id:'alice',source_asset_id:f.row.source_asset_id,status:'verification_required'};tables.audio_voice_profiles.push(profile);
  assert.equal((await mcpAudio('get_audio_generation',{request_id:f.key})).structuredContent.generation.voice_profile_id,profile.id);
  profile.user_id='bob';assert.equal((await mcpAudio('get_audio_generation',{request_id:f.key})).structuredContent.generation.voice_profile_id,null);
  profile.user_id='alice';profile.status='deleted';assert.equal((await mcpAudio('get_audio_generation',{request_id:f.key})).structuredContent.generation.voice_profile_id,null);
  assert.equal(calls.dispatches,0);assert.equal(calls.dbMutations??0,0);
});


const {createServer}=await import('node:http');
const {Readable}=await import('node:stream');
const {mkdir,mkdtemp,writeFile,readFile,rm,access}=await import('node:fs/promises');
const path=await import('node:path');
const {signAudioTransferToken,verifyAudioTransferToken,handleAudioTransferUpload,handleAudioTransferDownload}=await import('./transfer.ts');
const {prepareAudioUpload,recoverAudioUpload,uploadAudio,downloadAudio}=await import('../../scripts/ugc-pilot-audio-transfer.mjs');
function wave(){const length=16000*2,buffer=Buffer.alloc(44+length);buffer.write('RIFF',0);buffer.writeUInt32LE(36+length,4);buffer.write('WAVEfmt ',8);
  buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22);buffer.writeUInt32LE(16000,24);buffer.writeUInt32LE(32000,28);
  buffer.writeUInt16LE(2,32);buffer.writeUInt16LE(16,34);buffer.write('data',36);buffer.writeUInt32LE(length,40);return buffer;}
function enableTransfers(){process.env.MEDIA_DELIVERY_SIGNING_SECRET='offline-audio-transfer-signing-secret-32-characters';process.env.APP_BASE_URL='https://getugcpilot.com';}
function transferFixture(bytes=wave()){
  enableTransfers();const input={request_id:randomUUID(),file_name:'recording.wav',mime_type:'audio/wav',file_size_bytes:bytes.length,
    sha256:createHash('sha256').update(bytes).digest('hex'),purpose:'exact'};return {input,bytes};
}
async function rawUpload(input,bytes,headers={}){const token=signAudioTransferToken({v:1,mode:'upload',owner:'alice',expires:Math.floor(Date.now()/1000)+300,input});
  return handleAudioTransferUpload(new Request('https://getugcpilot.com/api/audio/transfer?token='+token,{method:'POST',body:bytes,headers:{'Content-Type':input.mime_type,...headers}}));}
function persistUploadRequests(){onRequestCreated=args=>{
  const old=tables.audio_generation_requests.find(r=>r.user_id===args.p_user_id&&r.request_key===args.p_request_key);
  if(old){if(old.fingerprint!==args.p_fingerprint)throw new AudioError('Request conflict.',409);return old;}
  const row={id:args.p_id,user_id:args.p_user_id,job_id:randomUUID(),request_key:args.p_request_key,fingerprint:args.p_fingerprint,
    kind:args.p_kind,name:args.p_payload.name,status:'queued',created_at:'2026-10-12T00:00:00Z',credits:args.p_credits,test_only:false,
    source_asset_id:args.p_payload.sourceAssetId,output_asset_id:null,voice_profile_id:null};tables.audio_generation_requests.push(row);return row;
};}

test('audio capabilities expire, bind mode/owner/content, reject tampering, and fail before any file access',async()=>{
  const {input}=transferFixture(),now=Math.floor(Date.now()/1000),valid=signAudioTransferToken({v:1,mode:'upload',owner:'alice',expires:now+300,input});
  assert.equal(verifyAudioTransferToken(valid,'upload').owner,'alice');assert.equal(verifyAudioTransferToken(valid,'download'),null);
  assert.equal(verifyAudioTransferToken(valid+'extra','upload'),null);assert.equal(verifyAudioTransferToken(valid,'upload',(now+301)*1000),null);
  assert.equal(verifyAudioTransferToken(signAudioTransferToken({v:1,mode:'upload',owner:'alice',expires:now+601,input}),'upload'),null);
  const parts=valid.split('.'),changed=JSON.parse(Buffer.from(parts[0],'base64url'));changed.owner='bob';
  assert.equal(verifyAudioTransferToken(Buffer.from(JSON.stringify(changed)).toString('base64url')+'.'+parts[1],'upload'),null);
  const response=await handleAudioTransferUpload(new Request('https://getugcpilot.com/api/audio/transfer?token=forged',{method:'POST',body:'bad'}));
  assert.equal(response.status,403);assert.equal(calls.writes,0);assert.equal(calls.rpc.length,0);assert.equal(calls.reads.length,0);
});

test('audio transfer probes complete actual bytes and rejects hash/MIME/size/playlist errors before storage or queue mutation',async()=>{
  const f=transferFixture();persistUploadRequests();
  for(const [input,bytes,headers] of [[{...f.input,sha256:'a'.repeat(64)},f.bytes,{}],[f.input,f.bytes,{'Content-Type':'audio/mpeg'}],
    [f.input,f.bytes,{'Content-Length':String(f.bytes.length+1)}]]){
    assert.ok((await rawUpload(input,bytes,headers)).status>=400);assert.equal(calls.writes,0);assert.equal(calls.rpc.length,0);
  }
  const fake=Buffer.from('RIFFxxxxWAVE'+ '#EXTM3U\nfile:///secret\n'.repeat(4));
  const bad={...f.input,file_size_bytes:fake.length,sha256:createHash('sha256').update(fake).digest('hex')};
  assert.ok((await rawUpload(bad,fake)).status>=400);assert.equal(calls.writes,0);
  const valid=await rawUpload(f.input,f.bytes);assert.equal(valid.status,202);assert.equal(calls.writes,1);assert.equal(tables.audio_generation_requests.length,1);
  const asset=tables.audio_assets[0];assert.equal(asset.id,f.input.request_id);assert.equal(asset.checksum,f.input.sha256);assert.equal(asset.user_id,'alice');
  assert.equal((await rawUpload(f.input,f.bytes)).status,202);assert.equal(calls.writes,1);assert.equal(tables.audio_generation_requests.length,1);
});

test('local actual-byte audio upload/download persists intent, recovers a lost acknowledgement and never overwrites or stores capabilities',async()=>{
  enableTransfers();persistUploadRequests();const bytes=wave(),workspace=path.resolve('.tmp');
  await mkdir(workspace,{recursive:true});const directory=await mkdtemp(path.join(workspace,'audio-transfer-test-'));assert.ok(directory.startsWith(workspace+path.sep));
  const server=createServer(async(req,res)=>{
    try{const request=new Request('https://getugcpilot.com'+req.url,{method:req.method,headers:req.headers,...(req.method==='POST'?{body:Readable.toWeb(req),duplex:'half'}:{})});
      const response=req.method==='POST'?await handleAudioTransferUpload(request):await handleAudioTransferDownload(request,new URL(request.url).pathname.split('/').at(-1));
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
    }catch{res.writeHead(503);res.end();}
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const transport=(url,options)=>{const local=new URL(url);local.protocol='http:';local.host='127.0.0.1:'+server.address().port;return fetch(local,options);};
  try{
    const source=path.join(directory,'recording.wav'),receiptPath=path.join(directory,'receipt.json');await writeFile(source,bytes);
    const intent=await prepareAudioUpload(source,receiptPath);const descriptor=(await mcpAudio('create_audio_upload',intent.create_audio_upload)).structuredContent;
    await assert.rejects(uploadAudio(receiptPath,descriptor,{fetchImpl:async(url,options)=>{await transport(url,options);throw Error('lost acknowledgement');}}),/lost acknowledgement/);
    const local=JSON.parse(await readFile(receiptPath,'utf8'));assert.equal(local.stage,'sending');assert.doesNotMatch(JSON.stringify(local),/token|https:|signature|owner/);
    assert.equal((await recoverAudioUpload(receiptPath)).get_audio_generation.request_id,intent.request_id);
    const recovered=(await mcpAudio('get_audio_generation',{request_id:intent.request_id})).structuredContent;assert.equal(recovered.confirmed,true);assert.equal(recovered.generation.status,'queued');
    await uploadAudio(receiptPath,descriptor,{fetchImpl:transport});assert.equal(tables.audio_generation_requests.length,1);assert.equal(calls.writes,1);
    tables.audio_assets[0].status='ready';tables.audio_assets[0].duration_seconds=1;tables.audio_generation_requests[0].status='completed';tables.audio_generation_requests[0].output_asset_id=intent.request_id;
    const asset=(await mcpAudio('get_audio_asset',{asset_id:intent.request_id})).structuredContent;assert.ok(asset.download);const output=path.join(directory,'download.wav');
    const done=await downloadAudio(output,asset,{fetchImpl:transport});assert.equal(done.sha256,intent.create_audio_upload.sha256);assert.deepEqual(await readFile(output),bytes);
    await assert.rejects(downloadAudio(output,asset,{fetchImpl:transport}),/EEXIST/);assert.deepEqual(await readFile(output),bytes);
    const corrupt=path.join(directory,'corrupt.wav');await assert.rejects(downloadAudio(corrupt,asset,{fetchImpl:async()=>new Response(Buffer.alloc(bytes.length),{headers:{'Content-Type':'audio/wav','Content-Length':String(bytes.length)}})}),/verification/);
    await assert.rejects(access(corrupt));
    const unsafe=structuredClone(asset);unsafe.download.url=unsafe.download.url.replace('getugcpilot.com','evil.example');await assert.rejects(downloadAudio(path.join(directory,'unsafe.wav'),unsafe,{fetchImpl:transport}),/UGC Pilot/);
    tables.audio_assets[0].status='deleted';const old=await transport(asset.download.url);assert.equal(old.status,404);
    assert.equal(audioCode(await mcpAudio('create_audio_upload',intent.create_audio_upload)),'AUDIO_CONFLICT');
    assert.equal((await mcpAudio('get_audio_generation',{request_id:intent.request_id},'bob')).structuredContent.confirmed,false);
  }finally{await new Promise(resolve=>server.close(resolve));assert.ok(directory.startsWith(workspace+path.sep));await rm(directory,{recursive:true,force:true});}
});

test('private download rejects changed content/storage identity or ownership and remains usable after a plan downgrade',async()=>{
  const f=transferFixture();persistUploadRequests();await rawUpload(f.input,f.bytes);const row=tables.audio_assets[0];row.status='ready';row.duration_seconds=1;
  const result=(await mcpAudio('get_audio_asset',{asset_id:row.id})).structuredContent,url=result.download.url;
  subscription={isActive:false,planKey:'free'};process.env.AUDIO_GENERATION_ENABLED='false';
  const get=()=>handleAudioTransferDownload(new Request(url),row.id);assert.equal((await get()).status,200);
  for(const change of [{user_id:'bob'},{checksum:'b'.repeat(64)},{size_bytes:row.size_bytes+1},{object_key:row.object_key.replace('alice/','bob/')}]){
    const saved={...row};Object.assign(row,change);assert.ok((await get()).status>=400);Object.assign(row,saved);
  }
  assert.equal((await handleAudioTransferDownload(new Request(url),randomUUID())).status,403);
  delete process.env.MEDIA_DELIVERY_SIGNING_SECRET;assert.equal((await get()).status,403);assert.equal((await mcpAudio('get_audio_asset',{asset_id:row.id})).structuredContent.download,null);
});


test('a pre-issued upload capability cannot change a committed or partial filename/type/retired identity',async()=>{
  const f=transferFixture();persistUploadRequests();await rawUpload(f.input,f.bytes);const row=tables.audio_assets[0];
  for(const change of [{file_name:'different.wav'},{mime_type:'audio/mpeg'}]){
    const input={...f.input,...change};assert.ok((await rawUpload(input,f.bytes)).status>=400);assert.equal(calls.writes,1);assert.equal(tables.audio_generation_requests.length,1);
  }
  // Even if a request receipt has not committed yet, its persisted upload intent
  // must not be renamed by a different capability minted before that insertion.
  tables.audio_generation_requests=[];assert.equal((await rawUpload({...f.input,file_name:'different.wav'},f.bytes)).status,409);
  assert.equal(tables.audio_generation_requests.length,0);row.status='deleted';assert.equal((await rawUpload(f.input,f.bytes)).status,409);
  assert.equal(calls.writes,1);assert.equal(row.status,'deleted');
});
