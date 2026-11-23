import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { DEFAULT_PUBLISHING_PREFERENCES, parsePublishingPreferences, parsePublishingPreferencesUpdate } from "./publishing-preferences.ts";

let owner = "owner-a", unavailable = false;
const rows = new Map(), accesses = [];
class FirebaseAuthRequestError extends Error { constructor(message, status) { super(message); this.status = status; } }
mock.module("../firebase/server-auth.ts", { namedExports: {
  FirebaseAuthRequestError,
  requireFirebaseUser: async () => { if (!owner) throw new FirebaseAuthRequestError("Sign in", 401); return { uid: owner }; },
} });
mock.module("./publishing-preferences-db.ts", { namedExports: {
  getPublishingPreferences: async (id) => { accesses.push(id); if (unavailable) throw new Error("private DB details"); return rows.get(id) ?? { ...DEFAULT_PUBLISHING_PREFERENCES }; },
  savePublishingPreferences: async (id, value) => { accesses.push(id); if (unavailable) throw new Error("private DB details"); const saved = { ...DEFAULT_PUBLISHING_PREFERENCES, ...rows.get(id), ...value }; rows.set(id, saved); return saved; },
} });
const { GET, PUT } = await import("../../app/api/account/publishing-preferences/route.ts");
const request = (body) => new Request("https://example.com/api/account/publishing-preferences?schema=3", { method: "PUT", body: typeof body === "string" ? body : JSON.stringify(body) });

test("preferences reject malformed values and client-supplied account identities", async () => {
  for (const body of [null, [], {}, { containsSyntheticMedia: "false" }, { containsSyntheticMedia: false, userId: "owner-b" }, { tiktokPrivacyLevel: "everyone" }, { tiktokPrivacyLevel: ["SELF_ONLY"] }, { tiktokPrivacyLevel: 1 }, { tiktokAllowComments: "true" }, { youtubePrivacyStatus: "everyone" }, { youtubeMadeForKids: "false" }, { youtubeNotifySubscribers: 1 }, { allowComment: true }, { ageRestricted: false }]) {
    assert.throws(() => parsePublishingPreferences(body));
    assert.equal((await PUT(request(body))).status, 400);
  }
  assert.equal((await PUT(request("bad JSON"))).status, 400);
  assert.deepEqual(accesses, []);
});

test("old responses remain readable and partial updates preserve the other saved defaults", async () => {
  owner = "compat-owner";
  assert.deepEqual(parsePublishingPreferences({ containsSyntheticMedia: false }), { ...DEFAULT_PUBLISHING_PREFERENCES, containsSyntheticMedia: false });
  assert.deepEqual(parsePublishingPreferencesUpdate({ youtubePrivacyStatus: "unlisted" }), { youtubePrivacyStatus: "unlisted" });
  await PUT(request({ tiktokPrivacyLevel: "SELF_ONLY", tiktokAllowComments: false, youtubePrivacyStatus: "unlisted", youtubeMadeForKids: true, youtubeNotifySubscribers: true }));
  const response = await PUT(request({ containsSyntheticMedia: false }));
  assert.deepEqual((await response.json()).preferences, { containsSyntheticMedia: false, tiktokPrivacyLevel: "SELF_ONLY", tiktokAllowComments: false, tiktokBrandOrganic: false, youtubePrivacyStatus: "unlisted", youtubeMadeForKids: true, youtubeNotifySubscribers: true });
  const legacyGet = await GET(new Request("https://example.com/api/account/publishing-preferences"));
  assert.deepEqual((await legacyGet.json()).preferences, { containsSyntheticMedia: false });
  const legacyPut = await PUT(new Request("https://example.com/api/account/publishing-preferences", { method: "PUT", body: JSON.stringify({ containsSyntheticMedia: true }) }));
  assert.deepEqual((await legacyPut.json()).preferences, { containsSyntheticMedia: true });
  const full = await GET(new Request("https://example.com/api/account/publishing-preferences?schema=2"));
  assert.deepEqual((await full.json()).preferences, { containsSyntheticMedia: true, tiktokPrivacyLevel: "SELF_ONLY", tiktokAllowComments: false, youtubePrivacyStatus: "unlisted", youtubeMadeForKids: true, youtubeNotifySubscribers: true });
  owner = "owner-a";
});

test("promotional defaults are off, strictly boolean, account-owned and preserved by older clients", async () => {
  owner = "promotional-owner";
  const current = () => GET(new Request("https://example.com/api/account/publishing-preferences?schema=3"));
  assert.equal((await (await current()).json()).preferences.tiktokBrandOrganic, false);
  assert.equal((await PUT(request({ tiktokBrandOrganic: "true" }))).status, 400);
  assert.equal((await PUT(request({ tiktokBrandOrganic: true }))).status, 200);
  assert.equal((await (await current()).json()).preferences.tiktokBrandOrganic, true);
  await PUT(request({ containsSyntheticMedia: false }));
  const prefs = (await (await current()).json()).preferences;
  assert.equal(prefs.tiktokBrandOrganic, true);
  assert.equal(prefs.containsSyntheticMedia, false);
  assert.equal('tiktokBrandOrganic' in (await (await GET(new Request("https://example.com/api/account/publishing-preferences?schema=2"))).json()).preferences, false);
  await PUT(request({ tiktokBrandOrganic: false }));
  assert.equal((await (await current()).json()).preferences.tiktokBrandOrganic, false);
  owner = "owner-a";
});

test("account defaults persist independently and both responses prohibit caching", async () => {
  const first = await GET(new Request("https://example.com"));
  assert.equal(first.headers.get("Cache-Control"), "no-store");
  assert.equal((await first.json()).preferences.containsSyntheticMedia, true);
  const saved = await PUT(request({ containsSyntheticMedia: false }));
  assert.equal(saved.status, 200); assert.equal(saved.headers.get("Cache-Control"), "no-store");
  owner = "owner-b";
  assert.equal((await (await GET(new Request("https://example.com"))).json()).preferences.containsSyntheticMedia, true);
  owner = "owner-a";
  assert.equal((await (await GET(new Request("https://example.com"))).json()).preferences.containsSyntheticMedia, false);
});

test("authentication and database failures never report a successful save or expose internals", async () => {
  owner = null;
  assert.equal((await PUT(request({ containsSyntheticMedia: true }))).status, 401);
  owner = "owner-a"; unavailable = true;
  const failed = await PUT(request({ containsSyntheticMedia: true }));
  assert.equal(failed.status, 503); assert.doesNotMatch(JSON.stringify(await failed.json()), /private DB details/);
  assert.equal(rows.get("owner-a").containsSyntheticMedia, false);
});

test("saved defaults translate into per-platform target settings without inventing values", async () => {
  const { getPublishingDefaultsForPlatform } = await import("./publishing-preferences.ts");  assert.deepEqual(JSON.parse(JSON.stringify(getPublishingDefaultsForPlatform("tiktok", DEFAULT_PUBLISHING_PREFERENCES))), {
    containsSyntheticMedia: true, privacyLevel: "PUBLIC_TO_EVERYONE", allowComment: true, brandOrganic: false, commercialContentDisclosureEnabled: false,
  });
  assert.deepEqual(JSON.parse(JSON.stringify(getPublishingDefaultsForPlatform("youtube", DEFAULT_PUBLISHING_PREFERENCES))), {
    containsSyntheticMedia: true, privacyStatus: "public", madeForKids: false, notifySubscribers: false,
  });
  // Instagram keeps its own platform default; account defaults do not change it.
  assert.deepEqual(JSON.parse(JSON.stringify(getPublishingDefaultsForPlatform("instagram", DEFAULT_PUBLISHING_PREFERENCES))), { containsSyntheticMedia: true });
  // A partial or older response never overwrites a real default with undefined.
  assert.deepEqual(JSON.parse(JSON.stringify(getPublishingDefaultsForPlatform("tiktok", { containsSyntheticMedia: false }))), { containsSyntheticMedia: false });
  assert.deepEqual(JSON.parse(JSON.stringify(getPublishingDefaultsForPlatform("tiktok", { tiktokPrivacyLevel: "everyone" }))), {});
  assert.deepEqual(JSON.parse(JSON.stringify(getPublishingDefaultsForPlatform("youtube", null))), {});
});
