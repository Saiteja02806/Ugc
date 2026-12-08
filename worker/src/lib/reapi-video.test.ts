import assert from "node:assert/strict";
import test from "node:test";
import { buildReapiVideoRequest, generateReapiVideoBuffer } from "./reapi-video.js";
import { ProviderOperationPollingError, ProviderOperationTerminalError, ProviderOutputCollectionError, ProviderRequestNotSubmittedError } from "./generation-provider.js";

const input = { model: "seedance_2_5", prompt: "The creator introduces an app in a calm voice.", aspectRatio: "9:16", durationSeconds: 17, resolution: "720p" } as const;
const references = { referenceImageUrls: ["https://storage.example.com/portrait.png"], referenceAudioUrls: ["https://storage.example.com/voice.mp3"], referenceAudioDurationSeconds: [8], referenceVideoUrl: "https://storage.example.com/source.mp4", referenceVideoDurationSeconds: 7.923 };
const callbacks = { onOperationCreated: async () => {}, onOperationSucceeded: async () => {} };
const apiKey = "reapi-private-test-key";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const video = () => new Response(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), { headers: { "content-type": "video/mp4" } });

test("approved first-frame animation uses the explicit frame role, adaptive shape and fixed duration with sound off", () => {
  for (const durationSeconds of [4, 8, 15]) {
    const request = buildReapiVideoRequest({ ...input, durationSeconds, startingFrameImageUrl: "https://storage.example.com/approved-frame.png" });
    assert.equal(request.model, "doubao-seedance-2.5-face");
    assert.deepEqual(request.image_with_roles, [{ url: "https://storage.example.com/approved-frame.png", role: "first_frame" }]);
    assert.equal(request.size, "adaptive");
    assert.equal(request.duration, durationSeconds);
    assert.equal("generate_audio" in request && request.generate_audio, false);
    for (const field of ["image_urls", "video_urls", "audio_urls", "omni_reference_task_type", "generation_type"]) assert.equal(field in request, false, field);
  }
  const audible = buildReapiVideoRequest({ ...input, durationSeconds: 8, startingFrameImageUrl: "https://storage.example.com/approved-frame.png", generateAudio: true });
  assert.equal("generate_audio" in audible && audible.generate_audio, true);
});

test("Omni Flash uses ReAPI's locked first frame, discrete durations and no extra photos", () => {
  const request = buildReapiVideoRequest({ ...input, model: "google_omni", durationSeconds: 4, startingFrameImageUrl: "https://storage.example.com/approved-frame.png" });
  assert.deepEqual(request, {
    model: "gemini-omni-1-1", prompt: input.prompt, duration: 4, resolution: "720p", aspect_ratio: "9:16",
    generation_type: "frame", image_urls: ["https://storage.example.com/approved-frame.png"],
  });
  const edited = buildReapiVideoRequest({ ...input, model: "google_omni", durationSeconds: 7, referenceVideoMode: "edit", referenceVideoUrl: "https://storage.example.com/source.mp4" });
  assert.equal("duration" in edited, false);
  assert.deepEqual(edited.video_urls, ["https://storage.example.com/source.mp4"]);
  assert.equal("generation_type" in edited, false);
});

test("WAN starting frames use the literal frame family, not general reference mode", () => {
  const request = buildReapiVideoRequest({ ...input, model: "wan_3_0", durationSeconds: 3, startingFrameImageUrl: "https://storage.example.com/frame.png" });
  assert.equal(request.model, "wan3.0-video"); assert.equal(request.size, "adaptive");
  assert.deepEqual(request.image_with_roles, [{ url: "https://storage.example.com/frame.png", role: "first_frame" }]);
  assert.equal(request.duration, 3);
  assert.equal("audio" in request && request.audio, false); assert.equal(request.content_filter, true);
  assert.equal("generation_type" in request, false); assert.equal("image_urls" in request, false);
});

test("approved frame plus identity photos run as one ordered reference job with the frame first", () => {
  const frame = "https://storage.example.com/approved-frame.png";
  const photos = ["https://storage.example.com/face-a.png", "https://storage.example.com/face-b.png"];
  const seedance = buildReapiVideoRequest({ ...input, durationSeconds: 8, startingFrameImageUrl: frame, referenceImageUrls: photos });
  assert.equal(seedance.model, "doubao-seedance-2.5-face");
  assert.deepEqual(seedance.image_urls, [frame, ...photos]);
  assert.equal(seedance.generation_type, undefined);
  assert.equal("omni_reference_task_type" in seedance && seedance.omni_reference_task_type, "reference");
  assert.equal("image_with_roles" in seedance, false);
  const wan = buildReapiVideoRequest({ ...input, model: "wan_3_0", durationSeconds: 4, startingFrameImageUrl: frame, referenceImageUrls: photos });
  assert.equal(wan.model, "wan3.0-video");
  assert.deepEqual(wan.image_urls, [frame, ...photos]);
  assert.equal(wan.generation_type, "reference");
  assert.equal("image_with_roles" in wan, false);
  const kling = buildReapiVideoRequest({ ...input, model: "kling_4_0", durationSeconds: 4, startingFrameImageUrl: frame, referenceImageUrls: photos });
  assert.equal(kling.model, "kling-4-0");
  assert.deepEqual(kling.image_urls, [frame, ...photos]);
  assert.equal(kling.omni_reference_task_type, "reference");
  // Kling 3.0 exposes only first/last frame slots, so the mix is refused locally.
  assert.throws(() => buildReapiVideoRequest({ ...input, model: "kling_3_0", durationSeconds: 4, startingFrameImageUrl: frame, referenceImageUrls: photos }), ProviderRequestNotSubmittedError);
});

test("first-frame conflicts and unsupported models or durations reject before any paid request", async () => {
  for (const patch of [
    { durationSeconds: -1 }, { durationSeconds: 16 }, { durationSeconds: 3.5 },
    { startingFrameImageUrl: "http://storage.example.com/frame.png" },
    { referenceVideoUrl: "https://storage.example.com/video.mp4", referenceVideoDurationSeconds: 4 },
    { referenceAudioUrls: ["https://storage.example.com/music.mp3"], referenceAudioDurationSeconds: [4] },
    { referenceVideoMode: "edit" },
  ]) {
    await assert.rejects(generateReapiVideoBuffer({ ...input, durationSeconds: 4, startingFrameImageUrl: "https://storage.example.com/frame.png", ...patch, ...callbacks } as Parameters<typeof generateReapiVideoBuffer>[0], {
      apiKey, fetchImpl: (async () => assert.fail("Invalid frame animation must not contact the provider")) as typeof fetch,
    }), ProviderRequestNotSubmittedError);
  }
});

test("first-frame submission sends the native role once and saved-task recovery never rebuilds or resubmits it", async () => {
  let posts = 0, saves = 0;
  const frame = { ...input, durationSeconds: 8, startingFrameImageUrl: "https://storage.example.com/approved-frame.png" };
  const fetchImpl = (async (url, init) => {
    if (init?.method === "POST") {
      posts++;
      assert.equal(String(url), "https://reapi.ai/api/v1/videos/generations");
      assert.deepEqual(JSON.parse(String(init.body)), {
        model: "doubao-seedance-2.5-face", prompt: frame.prompt, duration: 8, size: "adaptive", resolution: "720p",
        content_filter: false, generate_audio: false, output_format: "mp4",
        image_with_roles: [{ url: frame.startingFrameImageUrl, role: "first_frame" }],
      });
      return json({ id: "accepted-first-frame", status: "processing" }, 202);
    }
    if (String(url).startsWith("https://reapi.ai/api/v1/tasks/")) {
      assert.equal(saves, 1, "Save the task before the first poll");
      return json({ id: "accepted-first-frame", status: "completed", output: { video_urls: ["https://cdn.reapi.ai/frame.mp4"] } });
    }
    assert.equal(new Headers(init?.headers).has("Authorization"), false);
    return video();
  }) as typeof fetch;
  await generateReapiVideoBuffer({ ...frame, ...callbacks, onOperationCreated: async id => {
    assert.equal(id, "accepted-first-frame"); saves++;
  } }, { apiKey, fetchImpl });
  await generateReapiVideoBuffer({ ...frame, ...callbacks, providerOperationId: "accepted-first-frame",
    startingFrameImageUrl: "expired-or-unreadable-reference", onOperationCreated: async () => assert.fail("Recovery cannot create a task"),
  }, { apiKey, fetchImpl });
  assert.equal(posts, 1);
});

test("Seedance source editing uses the complete native contract, retaining every photo and explicit silence", () => {
  const images = Array.from({ length: 6 }, (_, i) => `https://storage.example.com/face-${i + 1}.png`);
  const request = buildReapiVideoRequest({ ...input, ...references, durationSeconds: 8, referenceVideoMode: "edit", referenceImageUrls: images, generateAudio: false });
  assert.equal(request.model, "doubao-seedance-2.5-face");
  assert.equal(request.duration, -1);
  assert.equal(request.size, "adaptive");
  assert.equal(request.content_filter, false);
  assert.equal("omni_reference_task_type" in request && request.omni_reference_task_type, "edit");
  assert.equal("generate_audio" in request && request.generate_audio, false);
  assert.deepEqual(request.image_urls, images);
  assert.deepEqual(request.video_urls, [references.referenceVideoUrl]);
  const reference = buildReapiVideoRequest({ ...input, ...references });
  assert.equal(reference.duration, 17);
  assert.equal(reference.size, "9:16");
  assert.equal("omni_reference_task_type" in reference && reference.omni_reference_task_type, "reference");
});

test("ineligible editing cannot make a paid provider request", async () => {
  for (const patch of [{ referenceVideoDurationSeconds: 3.467 }, { referenceVideoDurationSeconds: 30.001 }, { referenceVideoUrl: undefined }, { model: "wan_3_0" }]) {
    await assert.rejects(generateReapiVideoBuffer({ ...input, ...references, referenceVideoMode: "edit", ...patch, ...callbacks } as Parameters<typeof generateReapiVideoBuffer>[0], {
      apiKey, fetchImpl: (async () => assert.fail("incompatible editing must not contact the provider")) as typeof fetch,
    }), ProviderRequestNotSubmittedError);
  }
});

test("explicit sound choices reach the model's native flag without changing reference order", () => {
  for (const generateAudio of [false, true]) for (const model of ["seedance_2_5", "wan_3_0"] as const) {
    const request = buildReapiVideoRequest({ ...input, ...references, model, generateAudio });
    assert.equal("generate_audio" in request ? request.generate_audio : request.audio, generateAudio);
    assert.deepEqual(request.image_urls, references.referenceImageUrls);
    assert.deepEqual(request.video_urls, [references.referenceVideoUrl]);
  }
});

test("Seedance Less Restriction and WAN use ReAPI's exact native schema with every reference intact", () => {
  const seedance = buildReapiVideoRequest({ ...input, ...references });
  assert.ok("generate_audio" in seedance);
  assert.equal(seedance.model, "doubao-seedance-2.5-face");
  assert.equal(seedance.content_filter, false); assert.equal(seedance.generate_audio, true);
  assert.equal(seedance.omni_reference_task_type, "reference");
  assert.equal(seedance.size, "9:16"); assert.equal(seedance.resolution, "720p");
  const wan = buildReapiVideoRequest({ ...input, ...references, model: "wan_3_0" });
  assert.ok("audio" in wan);
  assert.equal(wan.model, "wan3.0-video"); assert.equal(wan.content_filter, true);
  assert.equal(wan.audio, true); assert.equal("generate_audio" in wan, false);
  assert.equal(wan.generation_type, "reference"); assert.equal(wan.resolution, "720P");
  for (const request of [seedance, wan]) {
    assert.equal(request.prompt, input.prompt); assert.equal(request.duration, 17);
    assert.deepEqual(request.image_urls, references.referenceImageUrls);
    assert.deepEqual(request.audio_urls, references.referenceAudioUrls);
    assert.deepEqual(request.video_urls, [references.referenceVideoUrl]);
    assert.equal("input_references" in request, false);
  }
});

test("text, image, audio, video and combined guidance are all preserved independently", () => {
  for (const model of ["seedance_2_5", "wan_3_0"] as const) {
    for (const refs of [{}, { referenceImageUrls: references.referenceImageUrls },
      { referenceAudioUrls: references.referenceAudioUrls, referenceAudioDurationSeconds: [8] },
      { referenceVideoUrl: references.referenceVideoUrl, referenceVideoDurationSeconds: 7.923 }, references]) {
      const request = buildReapiVideoRequest({ ...input, ...refs, model });
      assert.equal(request.model, model === "seedance_2_5" ? "doubao-seedance-2.5-face" : "wan3.0-video");
      assert.deepEqual(request.image_urls, "referenceImageUrls" in refs ? refs.referenceImageUrls : undefined);
      assert.deepEqual(request.audio_urls, "referenceAudioUrls" in refs ? refs.referenceAudioUrls : undefined);
      assert.deepEqual(request.video_urls, "referenceVideoUrl" in refs ? [refs.referenceVideoUrl] : undefined);
    }
  }
});

test("model-specific image limits preserve every ordered image independently of timed references", () => {
  for (const [model, limit] of [["seedance_2_5", 30], ["wan_3_0", 10]] as const) {
    const images = Array.from({ length: limit }, (_, index) => `https://storage.example.com/face-${index}.png`);
    const request = buildReapiVideoRequest({ ...input, ...references, model, referenceImageUrls: images });
    assert.deepEqual(request.image_urls, images);
    assert.deepEqual(request.video_urls, [references.referenceVideoUrl]);
    assert.deepEqual(request.audio_urls, references.referenceAudioUrls);
    assert.throws(() => buildReapiVideoRequest({ ...input, ...references, model,
      referenceImageUrls: [...images, "https://storage.example.com/excess.png"],
    }), ProviderRequestNotSubmittedError);
  }
});

test("invalid ReAPI settings and timed references fail before any paid submission", async () => {
  for (const patch of [{ generateAudio: "false" }, { durationSeconds: 3 }, { referenceAudioUrls: references.referenceAudioUrls },
    { referenceAudioUrls: references.referenceAudioUrls, referenceAudioDurationSeconds: [1] },
    { referenceVideoUrl: references.referenceVideoUrl, referenceVideoDurationSeconds: 31 },
    { referenceImageUrls: ["http://example.com/image.png"] }, { referenceImageUrls: Array(7).fill("https://example.com/x.png") },
    { model: "wan_3_0", ...references, durationSeconds: 30 }, { resolution: "4K" }, { prompt: " " }]) {
    await assert.rejects(generateReapiVideoBuffer({ ...input, ...patch, ...callbacks } as Parameters<typeof generateReapiVideoBuffer>[0], {
      apiKey, fetchImpl: (async () => assert.fail("invalid input must not call ReAPI")) as typeof fetch,
    }), ProviderRequestNotSubmittedError);
  }
});

test("saves the ReAPI task before polling, preserves settlement cost, and never leaks credentials to CDN", async () => {
  const events: string[] = [];
  const bytes = await generateReapiVideoBuffer({ ...input, ...references,
    onOperationCreated: async id => { assert.equal(id, "saved-task"); events.push("save-id"); },
    onOperationSucceeded: async (id, url, usage) => { assert.equal(id, "saved-task"); assert.equal(url, "https://cdn.reapi.ai/media/output.mp4"); assert.deepEqual(usage, { generationId: id, costUsd: 0.189 }); events.push("save-output"); },
  }, { apiKey, fetchImpl: (async (url, init) => {
    assert.equal(init?.redirect, "error");
    if (String(url).startsWith("https://cdn.reapi.ai/")) { assert.equal(new Headers(init?.headers).has("Authorization"), false); events.push("download"); return video(); }
    assert.equal(new Headers(init?.headers).get("Authorization"), `Bearer ${apiKey}`);
    if (init?.method === "POST") { assert.equal(String(url), "https://reapi.ai/api/v1/videos/generations"); assert.equal(JSON.parse(String(init.body)).content_filter, false); events.push("submit"); return json({ id: "saved-task", status: "processing" }, 202); }
    assert.equal(String(url), "https://reapi.ai/api/v1/tasks/saved-task"); events.push("poll"); return json({ id: "saved-task", status: "completed", output: { video_urls: ["https://cdn.reapi.ai/media/output.mp4"] }, usage: { credits: 189 } });
  }) as typeof fetch });
  assert.ok(bytes.length); assert.deepEqual(events, ["submit", "save-id", "poll", "save-output", "download"]);
});

test("saved pending/completed tasks recover by ID with no POST and refresh their output URL", async () => {
  for (const providerOutputUrl of [undefined, "https://expired.example.com/old.mp4"]) {
    await generateReapiVideoBuffer({ ...input, ...callbacks, providerOperationId: "accepted", providerOutputUrl }, { apiKey,
      fetchImpl: (async (url, init) => { assert.notEqual(init?.method, "POST"); return String(url).includes("/tasks/") ? json({ status: "completed", output: { video_urls: ["https://cdn.reapi.ai/fresh.mp4"] } }) : video(); }) as typeof fetch });
  }
  await assert.rejects(generateReapiVideoBuffer({ ...input, ...callbacks, providerOperationId: "pending" }, { apiKey, timeoutMs: 0,
    fetchImpl: (async () => json({ status: "processing" })) as typeof fetch }), ProviderOperationPollingError);
});

test("recovers completed production WAN output from either verified host without submitting or sending credentials to storage", async () => {
  for (const host of ["cdn.reapi.ai", "file.deepytb.com"]) {
    const events: string[] = [];
    const outputUrl = `https://${host}/wan/result.mp4?token=private-signed-token`;
    await generateReapiVideoBuffer({ ...input, model: "wan_3_0", providerOperationId: "saved-wan", ...callbacks,
      onOperationSucceeded: async (id, url, usage) => {
        assert.equal(id, "saved-wan"); assert.equal(url, outputUrl);
        assert.deepEqual(usage, { generationId: id, costUsd: .495 }); events.push("completed");
      },
    }, { apiKey, fetchImpl: (async (url, init) => {
      assert.notEqual(init?.method, "POST"); assert.equal(init?.redirect, "error");
      if (String(url).startsWith("https://reapi.ai/api/v1/tasks/")) {
        assert.equal(new Headers(init?.headers).get("Authorization"), `Bearer ${apiKey}`);
        return json({ id: "saved-wan", status: "completed", output: { video_urls: [outputUrl] }, usage: { credits: 495 } });
      }
      assert.equal(String(url), outputUrl); assert.equal(new Headers(init?.headers).has("Authorization"), false);
      events.push("download"); return video();
    }) as typeof fetch });
    assert.deepEqual(events, ["completed", "download"]);
  }
});

test("recovers the completed Seedance Less Restriction result from its isolated production CDN without a paid POST", async () => {
  const outputUrl = "https://reapiflexible.b-cdn.net/seedance/result.mp4?token=private-signed-token";
  const events: string[] = [];
  const bytes = await generateReapiVideoBuffer({ ...input, providerOperationId: "saved-seedance", ...callbacks,
    onOperationCreated: async () => assert.fail("recovery must not create a task"),
    onOperationSucceeded: async (id, url, usage) => {
      assert.equal(id, "saved-seedance"); assert.equal(url, outputUrl);
      assert.deepEqual(usage, { generationId: id, costUsd: 1.281 }); events.push("completed");
    },
  }, { apiKey, fetchImpl: (async (url, init) => {
    assert.notEqual(init?.method, "POST"); assert.equal(init?.redirect, "error");
    if (String(url) === "https://reapi.ai/api/v1/tasks/saved-seedance") {
      assert.equal(new Headers(init?.headers).get("Authorization"), `Bearer ${apiKey}`);
      return json({ id: "saved-seedance", status: "completed", model: "doubao-seedance-2.5-face",
        output: { video_urls: [outputUrl] }, usage: { credits: 1281 } });
    }
    assert.equal(String(url), outputUrl); assert.equal(new Headers(init?.headers).has("Authorization"), false);
    assert.deepEqual(events, ["completed"]); events.push("download"); return video();
  }) as typeof fetch });
  assert.ok(bytes.length); assert.deepEqual(events, ["completed", "download"]);
});

test("rejects missing and untrusted outputs without fetching them, retaining safe completion and settlement", async () => {
  for (const outputUrl of [undefined, "", "http://file.deepytb.com/video.mp4", "https://file.deepytb.com.evil.example/video.mp4",
    "https://cdn.reapi.ai@evil.example/video.mp4", "https://user:private@file.deepytb.com/video.mp4",
    "https://file.deepytb.com:8443/video.mp4", "https://127.0.0.1/video.mp4", "https://evil.example/private-token",
    "http://reapiflexible.b-cdn.net/video.mp4", "https://reapiflexible.b-cdn.net.evil.example/video.mp4",
    "https://untrusted.b-cdn.net/video.mp4", "https://reapiflexible.b-cdn.net@evil.example/video.mp4",
    "https://private@reapiflexible.b-cdn.net/video.mp4", "https://reapiflexible.b-cdn.net:8443/video.mp4"]) {

    let completed = 0;
    await assert.rejects(generateReapiVideoBuffer({ ...input, ...callbacks, providerOperationId: "saved",
      onOperationSucceeded: async (id, url, usage) => { completed++; assert.equal(id, "saved"); assert.equal(url, undefined); assert.equal(usage?.costUsd, .495); },
    }, { apiKey, fetchImpl: (async (url) => {
      assert.equal(String(url), "https://reapi.ai/api/v1/tasks/saved", "untrusted output must never be fetched");
      return json({ id: "saved", status: "completed", output: { video_urls: outputUrl === undefined ? [] : [outputUrl] }, usage: { credits: 495 } });
    }) as typeof fetch }), error => error instanceof ProviderOutputCollectionError && error.code === "PROVIDER_OUTPUT_COLLECTION_FAILED" &&
      !/private-token|evil|private@/.test(error.message));
    assert.equal(completed, 1);
  }
});

test("completed video download failures retain collection diagnostics without leaking raw CDN errors", async () => {
  let completed = false;
  await assert.rejects(generateReapiVideoBuffer({ ...input, ...callbacks, providerOperationId: "saved",
    onOperationSucceeded: async () => { completed = true; },
  }, { apiKey, fetchImpl: (async (url, init) => {
    assert.notEqual(init?.method, "POST"); assert.equal(init?.redirect, "error");
    if (String(url).includes("/tasks/")) return json({ status: "completed", output: { video_urls: ["https://file.deepytb.com/video.mp4"] } });
    assert.equal(completed, true); throw new Error("private-signed-url private-secret");
  }) as typeof fetch }), error => error instanceof ProviderOutputCollectionError && error.code === "PROVIDER_OUTPUT_COLLECTION_FAILED" &&
    /could not be downloaded/.test(error.message) && !/private|still being recovered/.test(error.message));
});

test("provider rejections remain terminal and raw keys or signed URL diagnostics stay private", async () => {
  await assert.rejects(generateReapiVideoBuffer({ ...input, ...callbacks }, { apiKey,
    fetchImpl: (async () => json({ error: { code: 80006, message: apiKey } }, 400)) as typeof fetch }),
    (error: unknown) => error instanceof ProviderOperationTerminalError && error.code === "PROVIDER_CONTENT_MODERATION" && !error.message.includes(apiKey));
  await assert.rejects(generateReapiVideoBuffer({ ...input, ...callbacks }, { apiKey,
    fetchImpl: (async () => json({ error: { message: apiKey } }, 402)) as typeof fetch }),
    (error: unknown) => error instanceof Error && "code" in error && error.code === "insufficient_credits" && !error.message.includes(apiKey));
  await assert.rejects(generateReapiVideoBuffer({ ...input, ...callbacks, providerOperationId: "failed" }, { apiKey,
    fetchImpl: (async () => json({ status: "failed", error: { code: 80006, message: apiKey } })) as typeof fetch }), ProviderOperationTerminalError);
  await assert.rejects(generateReapiVideoBuffer({ ...input, ...callbacks }, { apiKey,
    fetchImpl: (async () => { throw new Error(apiKey); }) as typeof fetch }), error => error instanceof Error && !error.message.includes(apiKey));
});

test("missing key and malformed acceptance cannot trigger a second paid POST", async () => {
  const previous = process.env.REAPI_API_KEY;
  delete process.env.REAPI_API_KEY;
  try { await assert.rejects(generateReapiVideoBuffer({ ...input, ...callbacks }, { fetchImpl: (async () => assert.fail("no key")) as typeof fetch }), ProviderRequestNotSubmittedError); }
  finally { if (previous !== undefined) process.env.REAPI_API_KEY = previous; }
  let posts = 0;
  await assert.rejects(generateReapiVideoBuffer({ ...input, ...callbacks }, { apiKey,
    fetchImpl: (async () => { posts++; return json({ status: "processing" }, 202); }) as typeof fetch }));
  assert.equal(posts, 1);
});


test("Kling 3 uses only ReAPI documented fields and validates before submission", () => {
  const base = { ...input, model: "kling_3_0", durationSeconds: 3 } as const;
  assert.deepEqual(buildReapiVideoRequest(base), { model: "kling-3-0", prompt: input.prompt, duration: 3, mode: "std", sound: false, aspect_ratio: "9:16" });
  assert.deepEqual(buildReapiVideoRequest({ ...base, referenceImageUrls: ["https://storage.example.com/first.png", "https://storage.example.com/last.png"], generateAudio: true }).image_urls, ["https://storage.example.com/first.png", "https://storage.example.com/last.png"]);
  for (const patch of [{ durationSeconds: 2 }, { durationSeconds: 16 }, { referenceVideoUrl: "https://storage.example.com/video.mp4" }, { resolution: "1080p" as const }]) {
    assert.throws(() => buildReapiVideoRequest({ ...base, ...patch }), ProviderRequestNotSubmittedError);
  }
});


test("FLUX 3 uses ReAPI text-to-video or one approved keyframe and rejects extra references", () => {
  assert.deepEqual(buildReapiVideoRequest({ ...input, model: "flux_3", durationSeconds: 10, resolution: "1080p", generateAudio: true }), {
    model: "flux-3-video", prompt: input.prompt, duration: 10, resolution: "fhd", aspect_ratio: "9:16", audio: true, mode: "t2v",
  });
  assert.deepEqual(buildReapiVideoRequest({ ...input, model: "flux_3", durationSeconds: 5, startingFrameImageUrl: "https://storage.example.com/approved-frame.png" }), {
    model: "flux-3-video", prompt: input.prompt, duration: 5, resolution: "hd", aspect_ratio: "9:16", audio: false, mode: "i2v",
    image_urls: ["https://storage.example.com/approved-frame.png"],
  });
  for (const patch of [
    { durationSeconds: 4 }, { durationSeconds: 21 }, { resolution: "480p" as const },
    { referenceImageUrls: ["https://storage.example.com/extra.png"] },
    { referenceAudioUrls: ["https://storage.example.com/voice.mp3"], referenceAudioDurationSeconds: [5] },
    { referenceVideoUrl: "https://storage.example.com/source.mp4" },
    { referenceVideoMode: "edit" as const, referenceVideoUrl: "https://storage.example.com/source.mp4" },
    { startingFrameImageUrl: "http://storage.example.com/frame.png" },
  ]) assert.throws(() => buildReapiVideoRequest({ ...input, model: "flux_3", durationSeconds: 8, ...patch }), ProviderRequestNotSubmittedError);
});

test("Kling 4 uses its own schema and rejects unsupported references before charging", () => {
  const base = { ...input, model: "kling_4_0", durationSeconds: 3 } as const;
  assert.deepEqual(buildReapiVideoRequest(base), { model: "kling-4-0", prompt: input.prompt, duration: 3, resolution: "720p", aspect_ratio: "9:16" });
  assert.equal(buildReapiVideoRequest({ ...base, durationSeconds: 30, resolution: "1080p" }).duration, 30);
  for (const patch of [{ durationSeconds: 2 }, { durationSeconds: 31 }, { referenceVideoUrl: "https://storage.example.com/source.mp4" }, { resolution: "480p" as const }]) assert.throws(() => buildReapiVideoRequest({ ...base, ...patch }), ProviderRequestNotSubmittedError);
});

test("Kling 4 preserves long prompt content and enforces the shared application budget before provider access", async () => {
  const base = { ...input, model: "kling_4_0", durationSeconds: 3 } as const;
  for (const length of [4001, 6000, 10_000]) {
    const suffix = "Preserve this final camera move.";
    const prompt = "x".repeat(length - suffix.length) + suffix;
    assert.equal(buildReapiVideoRequest({ ...base, prompt }).prompt, prompt);
    assert.equal(buildReapiVideoRequest({ ...base, prompt, startingFrameImageUrl: "https://storage.example.com/first.png" }).prompt, prompt);
  }
  let calls = 0;
  await assert.rejects(generateReapiVideoBuffer({ ...base, prompt: "x".repeat(10_001), ...callbacks }, { apiKey,
    fetchImpl: (async () => { calls++; return json({ id: "must-not-submit" }); }) as typeof fetch }), ProviderRequestNotSubmittedError);
  assert.equal(calls, 0);
});

test("ReAPI video preserves redacted provider details, classifies non-402 balance errors, and parses clamped Retry-After on 429", async () => {
  const longDetail = `Invalid parameter for ${apiKey}: ${"z".repeat(500)}`;
  await assert.rejects(
    generateReapiVideoBuffer({ ...input, ...callbacks }, {
      apiKey,
      fetchImpl: (async () => json({ error: { message: longDetail } }, 400)) as typeof fetch,
    }),
    (error: unknown) => {
      assert(error instanceof Error);
      assert.equal((error as { status?: number }).status, 400);
      assert.equal((error as { code?: string }).code, "reapi_http_400");
      assert.match(error.message, /Invalid parameter for \[redacted\]:/);
      assert.equal(error.message.includes(apiKey), false);
      assert.ok(error.message.length <= 440);
      return true;
    },
  );

  // Terminal failed task preserves sanitized provider detail without leaking apiKey.
  await assert.rejects(
    generateReapiVideoBuffer({ ...input, ...callbacks, providerOperationId: "failed-detail" }, {
      apiKey,
      fetchImpl: (async () => json({ status: "failed", error: { message: `Reference decode failed for ${apiKey}` } })) as typeof fetch,
    }),
    (error: unknown) => {
      assert(error instanceof ProviderOperationTerminalError);
      assert.match(error.message, /Reference decode failed for \[redacted\]/);
      assert.equal(error.message.includes(apiKey), false);
      return true;
    },
  );

  // Non-402 HTTP error with balance message classifies as insufficient_credits.
  for (const status of [400, 403, 429]) {
    await assert.rejects(
      generateReapiVideoBuffer({ ...input, ...callbacks }, {
        apiKey,
        fetchImpl: (async () => json({ message: "Insufficient credits for this video generation" }, status)) as typeof fetch,
      }),
      (error: unknown) =>
        error instanceof Error &&
        (error as { status?: number }).status === status &&
        (error as { code?: string }).code === "insufficient_credits",
    );
  }

  // Numeric Retry-After on HTTP 429 is parsed and clamped to [5, 300].
  for (const [header, expected] of [["2", 5], ["45", 45], ["900", 300], ["Wed, 21 Oct 2026 07:28:00 GMT", undefined]] as const) {
    await assert.rejects(
      generateReapiVideoBuffer({ ...input, ...callbacks }, {
        apiKey,
        fetchImpl: (async () =>
          new Response(JSON.stringify({ error: { message: "Rate limit exceeded" } }), {
            status: 429,
            headers: { "content-type": "application/json", "retry-after": header },
          })) as typeof fetch,
      }),
      (error: unknown) =>
        error instanceof Error &&
        (error as { code?: string }).code === "reapi_http_429" &&
        (error as { retryAfterSeconds?: number }).retryAfterSeconds === expected,
    );
  }
});

test("MAGI-2 builds official image-to-video and reference-to-video payloads and accepts output.url", async () => {
  const i2v = buildReapiVideoRequest({
    model: "magi_2",
    prompt: "Speak clearly to camera.",
    aspectRatio: "3:4",
    durationSeconds: 12,
    resolution: "1080p",
    generateAudio: true,
    startingFrameImageUrl: "https://storage.example.com/neutral-portrait.png",
  });
  assert.deepEqual(i2v, {
    model: "magi-2-image-to-video",
    prompt: "Speak clearly to camera.",
    image_urls: ["https://storage.example.com/neutral-portrait.png"],
    duration: 12,
    quality: "1080p",
    aspect_ratio: "3:4",
    generate_audio: true,
  });

  const r2v = buildReapiVideoRequest({
    model: "magi_2",
    prompt: "Speak clearly to camera.",
    aspectRatio: "3:4",
    durationSeconds: 20,
    resolution: "1080p",
    generateAudio: true,
    startingFrameImageUrl: "https://storage.example.com/neutral-portrait.png",
    referenceImageUrls: ["https://storage.example.com/extra-angle.png"],
    referenceAudioUrls: ["https://storage.example.com/voice-ref.mp3"],
    referenceAudioDurationSeconds: [6.5],
  });
  assert.deepEqual(r2v, {
    model: "magi-2-reference-to-video",
    prompt: "Speak clearly to camera.",
    image_urls: [
      "https://storage.example.com/neutral-portrait.png",
      "https://storage.example.com/extra-angle.png",
    ],
    audio_urls: ["https://storage.example.com/voice-ref.mp3"],
    duration: 20,
    quality: "1080p",
    aspect_ratio: "3:4",
    generate_audio: true,
  });

  // Invalid durations (<4 or >30) or non-1080p fail before submission
  assert.throws(
    () =>
      buildReapiVideoRequest({
        model: "magi_2",
        prompt: "Hi",
        aspectRatio: "3:4",
        durationSeconds: 3,
        resolution: "1080p",
        startingFrameImageUrl: "https://storage.example.com/neutral-portrait.png",
      }),
    ProviderRequestNotSubmittedError,
  );
  assert.throws(
    () =>
      buildReapiVideoRequest({
        model: "magi_2",
        prompt: "Hi",
        aspectRatio: "3:4",
        durationSeconds: 10,
        resolution: "720p",
        startingFrameImageUrl: "https://storage.example.com/neutral-portrait.png",
      }),
    ProviderRequestNotSubmittedError,
  );

  // Accepts output.url fallback documented on ReAPI MAGI-2
  const bytes = await generateReapiVideoBuffer(
    {
      model: "magi_2",
      prompt: "Speak clearly.",
      aspectRatio: "3:4",
      durationSeconds: 8,
      resolution: "1080p",
      startingFrameImageUrl: "https://storage.example.com/neutral-portrait.png",
      ...callbacks,
    },
    {
      apiKey,
      fetchImpl: (async (url, init) => {
        if (init?.method === "POST") return json({ id: "magi-task-1", status: "processing" }, 202);
        if (String(url).includes("/tasks/magi-task-1")) {
          return json({
            id: "magi-task-1",
            status: "completed",
            output: { url: "https://cdn.reapi.ai/magi/result.mp4" },
            usage: { credits: 640 },
          });
        }
        return video();
      }) as typeof fetch,
    },
  );
  assert.ok(bytes.byteLength > 0);
});
