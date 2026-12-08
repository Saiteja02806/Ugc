import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { bundleStatus, claimBundleDownload, readBundleState, validateBundleItems, type BundleState, type BundleStateStore } from "./hook-video-bundle.ts";
import { bundleZipSize, streamBundleZip, type BundleZipEntry } from "./hook-video-bundle-zip.ts";
import { createHookBundleHandlers } from "./hook-video-bundle-api.ts";
import { interleaveBundleClipsByCreator, buildReactionCounts } from "./hook-video-bundle-catalog.ts";

const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const bundleHash = hash("test bundle");
function memory(): BundleStateStore {
  let state: BundleState | null = null, generation = 0;
  return {
    async read() { return state ? { value: structuredClone(state), generation: String(generation) } : null; },
    async replace(expected, value) { if (expected !== String(generation)) return false; generation++; state = structuredClone(value); return true; },
  };
}
function entry(name = "Chloe/Chloe-01-Shock.mp4", data = Buffer.from("video bytes")): BundleZipEntry {
  return { name, size: data.length, sha256: hash(data), async *open() { yield data.subarray(0, 2); yield data.subarray(2); } };
}
function handlers(store = memory(), prepare: (signal: AbortSignal) => Promise<BundleZipEntry[]> = async () => [entry()]) {
  return { store, ...createHookBundleHandlers({ store, prepare, bundleHash, videoCount: 1 }) };
}
function post(id: string = randomUUID(), origin = "https://getugcpilot.com") {
  return new Request("https://getugcpilot.com/api/resources/hook-video-bundle", { method: "POST",
    headers: { origin, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ requestId: id }) });
}
const statusRequest = () => new Request("https://getugcpilot.com/api/resources/hook-video-bundle");

test("frozen Batch 2 bundle retains 8 creators + Other and 200 folder-organized public clips", () => {
  const m = JSON.parse(readFileSync(new URL("./hook-video-bundle-manifest.json", import.meta.url), "utf8"));
  assert.equal(m.version, 2);
  assert.equal(m.batch, 2);
  assert.equal(m.creators.length, 9);
  assert.deepEqual(
    m.creators.map((c: { name: string }) => c.name),
    ["Chloe", "Lila", "Hannah", "Sofia", "Maya", "Elena", "Grace", "Clara", "Other"],
  );
  assert.equal(m.items.length, 200);
  assert.equal(m.items.filter((it: { creatorId: string }) => it.creatorId === "other").length, 68);
  assert.match(validateBundleItems(m.items), /^[a-f0-9]{64}$/);
  for (const item of m.items) {
    assert.match(item.name, /^[A-Z][a-z]+\/[A-Z][a-z]+-\d{2}-[A-Z][a-z]+\.mp4$/);
    assert.equal(item.key, `resources/hook-video-bundle/v2/clips/${item.sha256}.mp4`);
    assert.ok(m.creators.some((c: { id: string }) => c.id === item.creatorId));
  }
  const interleaved = interleaveBundleClipsByCreator(m.items, m.creators);
  assert.equal(interleaved.length, 200);
  assert.deepEqual(interleaved.slice(0, 9).map((c) => c.creatorName), ["Chloe", "Lila", "Hannah", "Sofia", "Maya", "Elena", "Grace", "Clara", "Other"]);
  assert.ok(buildReactionCounts(m.items).length >= 6);
  assert.throws(() => validateBundleItems([{ ...m.items[0], key: "users/private.mp4" }]));
  assert.throws(() => validateBundleItems([{ ...m.items[0], name: "../escape.mp4" }]));
});
test("110 concurrent claims accept exactly 100 and reject the remaining 10", async () => {
  const store = memory();
  const results = await Promise.all(Array.from({ length: 110 }, () => claimBundleDownload(store, bundleHash, randomUUID(), { pause: async () => undefined, maxAttempts: 120 })));
  assert.equal(results.filter(r => r === "accepted").length, 100); assert.equal(results.filter(r => r === "exhausted").length, 10);
  assert.equal((await bundleStatus(store, bundleHash)).count, 100);
});
test("concurrent repeated request IDs get only one admission", async () => {
  const store = memory(), id = randomUUID();
  const results = await Promise.all(Array.from({ length: 8 }, () => claimBundleDownload(store, bundleHash, id, { pause: async () => undefined })));
  assert.equal(results.filter(r => r === "accepted").length, 1); assert.equal((await bundleStatus(store, bundleHash)).count, 1);
});
test("lost storage acknowledgement recovers exactly its own write", async () => {
  const real = memory(); let once = true;
  const store = { ...real, async replace(g: string, v: BundleState) { const result = await real.replace(g, v); if (once) { once = false; throw new Error("Lost reply"); } return result; } };
  const id = randomUUID(); assert.equal(await claimBundleDownload(store, bundleHash, id), "accepted");
  assert.equal(await claimBundleDownload(store, bundleHash, id), "duplicate"); assert.equal((await bundleStatus(store, bundleHash)).count, 1);
});
test("changed bundle, malformed counter and duplicate receipts fail closed", () => {
  assert.throws(() => readBundleState({ version: 1, bundleHash: hash("other"), starts: [] }, bundleHash));
  const r = { requestId: randomUUID(), executionId: randomUUID() };
  assert.throws(() => readBundleState({ version: 1, bundleHash, starts: [r, r] }, bundleHash));
  assert.throws(() => readBundleState({ version: 1, bundleHash, starts: [{ requestId: "bad", executionId: randomUUID() }] }, bundleHash));
});
test("anonymous GET, refresh and prefetch never consume a slot", async () => {
  const api = handlers();
  for (let i = 0; i < 3; i++) { const r = await api.GET(statusRequest()); assert.equal(r.status, 200); assert.equal((await r.json()).count, 0); }
});
test("anonymous native POST streams a ZIP attachment and rejects replay", async () => {
  const api = handlers(), id = randomUUID(), response = await api.POST(post(id));
  assert.equal(response.status, 200); assert.equal(response.headers.get("content-type"), "application/zip");
  assert.match(response.headers.get("content-disposition")!, /attachment.*Vidmake-Hook-Video-Bundle.zip/);
  const zip = Buffer.from(await response.arrayBuffer()); assert.equal(zip.length, Number(response.headers.get("content-length")));
  assert.equal(zip.readUInt32LE(), 0x04034b50); assert.equal((await api.POST(post(id))).status, 409);
  assert.equal((await bundleStatus(api.store, bundleHash)).count, 1);
});
test("100th succeeds; 101st returns 410 without opening any media", async () => {
  const store = memory(); for (let i = 0; i < 99; i++) await claimBundleDownload(store, bundleHash, randomUUID());
  let prepared = 0; const api = handlers(store, async () => { prepared++; return [entry()]; });
  const last = await api.POST(post()); assert.equal(last.status, 200); await last.arrayBuffer();
  const closed = await api.POST(post()); assert.equal(closed.status, 410); assert.equal((await closed.json()).error, "Batch 2 is fully downloaded. Wait for Batch 3.");
  assert.equal(prepared, 1); assert.equal((await bundleStatus(store, bundleHash)).count, 100);
});
test("invalid requests and cross-origin forms do not consume slots", async () => {
  const api = handlers(); assert.equal((await api.POST(post("bad"))).status, 400);
  assert.equal((await api.POST(post(randomUUID(), "https://attacker.example"))).status, 403);
  const invalid = new Request(statusRequest(), { method: "POST", headers: { origin: "https://getugcpilot.com", "content-type": "application/x-www-form-urlencoded" }, body: "requestId=" + "x".repeat(300) });
  assert.equal((await api.POST(invalid)).status, 400); assert.equal((await bundleStatus(api.store, bundleHash)).count, 0);
});
test("metadata failure and missing first file consume no slots", async () => {
  for (const prepare of [async () => { throw new Error("Missing object"); }, async () => [{ ...entry(), async *open() { throw new Error("read denied"); yield Buffer.alloc(0); } }]]) {
    const api = handlers(memory(), prepare); assert.equal((await api.POST(post())).status, 503); assert.equal((await bundleStatus(api.store, bundleHash)).count, 0);
  }
});
test("independent Python ZIP reader verifies exact folder-organized entries, CRCs and bytes", async () => {
  const entries = [entry(), entry("Grace/Grace-01-Shock.mp4", Buffer.from("another video"))], chunks: Buffer[] = [];
  for await (const b of streamBundleZip(entries)) chunks.push(b);
  const zip = Buffer.concat(chunks); assert.equal(zip.length, bundleZipSize(entries));
  const r = spawnSync("python", ["-c", "import sys,io,zipfile; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); assert z.testzip() is None; assert z.namelist()==['Chloe/Chloe-01-Shock.mp4','Grace/Grace-01-Shock.mp4']; assert z.read('Chloe/Chloe-01-Shock.mp4')==b'video bytes'; assert z.read('Grace/Grace-01-Shock.mp4')==b'another video'"], { input: zip, timeout: 30000 });
  assert.equal(r.status, 0, r.stderr?.toString());
});
test("ZIP rejects bad hashes, changed sizes, unsafe names and oversize files", async () => {
  for (const bad of [{ ...entry(), sha256: hash("wrong") }, { ...entry(), size: 2 }]) await assert.rejects(async () => { for await (const b of streamBundleZip([bad])) void b; });
  assert.throws(() => bundleZipSize([{ ...entry(), name: "../private.mp4" }]));
  assert.throws(() => bundleZipSize([{ ...entry(), size: 65 * 1024 ** 2 }]));
});
test("cancellation closes the current source and never opens a later file", async () => {
  let closed = false, later = false;
  const first = { ...entry(), async *open() { try { yield Buffer.from("video bytes"); } finally { closed = true; } } };
  const second = { ...entry("Hook-002.mp4"), async *open() { later = true; yield Buffer.from("video bytes"); } };
  const zip = streamBundleZip([first, second]); await zip.next(); await zip.return(undefined);
  assert.equal(closed, true); assert.equal(later, false);
});

test("prebuilt signed-URL redirect returns 303 See Other, claims one slot, rejects replay, and blocks 101st without signing", async () => {
  const store = memory();
  let signCalls = 0;
  let streamPrepCalls = 0;
  const signedUrl = "https://storage.googleapis.com/ugcsaas-media/resources/hook-video-bundle/v1/archives/test.zip?X-Goog-Signature=abc";
  const api = createHookBundleHandlers({
    store,
    bundleHash,
    videoCount: 104,
    prepare: async () => { streamPrepCalls++; return [entry()]; },
    prepareDownloadUrl: async () => { signCalls++; return signedUrl; },
  });

  const id = randomUUID();
  const res = await api.POST(post(id));
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), signedUrl);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  assert.equal(signCalls, 1);
  assert.equal(streamPrepCalls, 0);
  assert.equal((await bundleStatus(store, bundleHash, id)).started, true);
  assert.equal((await bundleStatus(store, bundleHash)).count, 1);

  // Replay of same requestId rejects with 409 without re-signing
  const replay = await api.POST(post(id));
  assert.equal(replay.status, 409);
  assert.equal(signCalls, 1);

  // Fill remaining 99 slots; 101st returns 410 without signing
  for (let i = 0; i < 99; i++) await claimBundleDownload(store, bundleHash, randomUUID());
  const exhausted = await api.POST(post());
  assert.equal(exhausted.status, 410);
  assert.equal(signCalls, 1);
});

test("signed-URL failure or non-HTTPS redirect URL returns 503 and consumes zero slots", async () => {
  for (const prepareDownloadUrl of [
    async () => { throw new Error("GCS metadata error"); },
    async () => "http://insecure.example.com/bundle.zip",
    async () => "javascript:alert(1)",
  ]) {
    const store = memory();
    const api = createHookBundleHandlers({
      store,
      bundleHash,
      videoCount: 104,
      prepare: async () => [entry()],
      prepareDownloadUrl,
    });
    const res = await api.POST(post());
    assert.equal(res.status, 503);
    assert.equal((await bundleStatus(store, bundleHash)).count, 0);
  }
});

test("missing prebuilt archive (prepareDownloadUrl returns null) falls back cleanly to streaming ZIP", async () => {
  const store = memory();
  const api = createHookBundleHandlers({
    store,
    bundleHash,
    videoCount: 1,
    prepare: async () => [entry()],
    prepareDownloadUrl: async () => null,
  });
  const res = await api.POST(post());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/zip");
  const zip = Buffer.from(await res.arrayBuffer());
  assert.equal(zip.length, Number(res.headers.get("content-length")));
  assert.equal((await bundleStatus(store, bundleHash)).count, 1);
});

test("prebuilt archive stream fallback serves attachment directly and consumes 0 slots on empty/failed first read", async () => {
  const bytes = Buffer.from("PK\x03\x04mock-zip");
  const okStore = memory();
  const okApi = createHookBundleHandlers({
    store: okStore,
    bundleHash,
    videoCount: 200,
    prepare: async () => { throw new Error("Should not fall back to 200 per-clip fetches"); },
    prepareDownloadUrl: async () => ({
      sizeBytes: bytes.length,
      async *open() { yield bytes; },
    }),
  });
  const okRes = await okApi.POST(post());
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get("content-type"), "application/zip");
  assert.equal(okRes.headers.get("content-length"), String(bytes.length));
  assert.match(okRes.headers.get("content-disposition") ?? "", /attachment.*Vidmake-Hook-Video-Bundle\.zip/);
  assert.deepEqual(Buffer.from(await okRes.arrayBuffer()), bytes);
  assert.equal((await bundleStatus(okStore, bundleHash)).count, 1);

  const errStore = memory();
  const errApi = createHookBundleHandlers({
    store: errStore,
    bundleHash,
    videoCount: 200,
    prepare: async () => [],
    prepareDownloadUrl: async () => ({
      sizeBytes: bytes.length,
      async *open() { throw new Error("Stream read failed"); yield Buffer.alloc(0); },
    }),
  });
  const errRes = await errApi.POST(post());
  assert.equal(errRes.status, 503);
  assert.equal((await bundleStatus(errStore, bundleHash)).count, 0);
});
