import assert from "node:assert/strict";
import test from "node:test";

import {
  ElevenLabsAudio,
  extractWordsFromCharacterAlignment,
  findSplitTimestampForCharOffset,
  prepareExpressiveV4TtsScript,
  projectTtsAlignmentToDisplayScript,
} from "./elevenlabs-audio.ts";

function buildAlignmentFromScript(script: string, secPerChar = 0.05, pauseAfterIndex?: number, pauseExtraSec = 0.4) {
  const characters: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let cursor = 0;
  for (let i = 0; i < script.length; i += 1) {
    const ch = script[i]!;
    characters.push(ch);
    starts.push(Math.round(cursor * 1000) / 1000);
    cursor += secPerChar;
    if (pauseAfterIndex !== undefined && i === pauseAfterIndex) {
      cursor += pauseExtraSec;
    }
    ends.push(Math.round(cursor * 1000) / 1000);
  }
  return {
    characters,
    character_start_times_seconds: starts,
    character_end_times_seconds: ends,
  };
}

test("extractWordsFromCharacterAlignment groups characters into accurate word timestamps", () => {
  const alignment = buildAlignmentFromScript("Stop scrolling. Watch this.");
  const words = extractWordsFromCharacterAlignment(alignment);
  assert.deepEqual(
    words.map((w) => w.word),
    ["Stop", "scrolling.", "Watch", "this."],
  );
  assert.equal(words[0]!.start, 0);
  assert.ok(words[0]!.end > words[0]!.start);
  assert.ok(words[2]!.start > words[1]!.end);
});

test("findSplitTimestampForCharOffset places cut in inter-sentence silence even with repeated words", () => {
  const hook = "Watch this.";
  const demo = "Watch this demo work live.";
  const script = `${hook} ${demo}`;
  const alignment = buildAlignmentFromScript(script, 0.05, hook.length, 0.5);
  const totalDuration = alignment.character_end_times_seconds.at(-1)!;
  const split = findSplitTimestampForCharOffset(alignment, hook.length, script.length, totalDuration);

  const hookEnd = alignment.character_end_times_seconds[hook.length - 1]!;
  const demoStart = alignment.character_start_times_seconds[hook.length + 1]!;
  assert.ok(split >= hookEnd, `split ${split} should be >= hook end ${hookEnd}`);
  assert.ok(split <= demoStart, `split ${split} should be <= demo start ${demoStart}`);
});

test("speechWithTimestamps calls ElevenLabs /with-timestamps and returns MP3 buffer + words", async () => {
  const fakeMp3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(256, 0xaa)]);
  const script = "Hey there. Look at this.";
  const alignment = buildAlignmentFromScript(script, 0.06);
  const seen: Array<{ url: string; body: Record<string, unknown> }> = [];

  const client = new ElevenLabsAudio("test-el-key", async (url, init) => {
    seen.push({
      url: String(url),
      body: JSON.parse(String(init?.body ?? "{}")),
    });
    return new Response(
      JSON.stringify({
        audio_base64: fakeMp3.toString("base64"),
        alignment,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });

  const result = await client.speechWithTimestamps({
    script,
    voiceId: "JBFqnCBsd6RMkjVDRZzb",
    modelId: "eleven_multilingual_v2",
    speed: 1.05,
  });

  assert.equal(seen.length, 1);
  assert.match(seen[0]!.url, /\/v1\/text-to-speech\/JBFqnCBsd6RMkjVDRZzb\/with-timestamps\?output_format=mp3_44100_128$/);
  assert.equal(seen[0]!.body.text, script);
  assert.equal(seen[0]!.body.model_id, "eleven_multilingual_v2");
  assert.deepEqual(result.audioBuffer, fakeMp3);
  assert.equal(result.words.length, 5);
  assert.ok(result.durationSeconds > 1);
});

test("speechWithTimestamps defaults to eleven_v4, strips inline [excited]/[amazed] tags from captions, and restores SaaS spelling", async () => {
  const fakeMp3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(256, 0xbb)]);
  const script = "[excited] Wait — SaaS marketing just got solved! [amazed] Under a dollar!";
  const ttsExpected = "[excited] Wait — sass marketing just got solved! [amazed] Under a dollar!";
  const alignment = buildAlignmentFromScript(ttsExpected, 0.05);
  const seen: Array<{ url: string; body: Record<string, unknown> }> = [];

  const client = new ElevenLabsAudio("test-el-key", async (url, init) => {
    seen.push({
      url: String(url),
      body: JSON.parse(String(init?.body ?? "{}")),
    });
    return new Response(
      JSON.stringify({
        audio_base64: fakeMp3.toString("base64"),
        alignment,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });

  const result = await client.speechWithTimestamps({
    script,
    voiceId: "eXpIbVcVbLo8ZJQDlDnl",
    stability: 0,
    style: 0.45,
  });

  assert.equal(seen.length, 1);
  assert.equal(seen[0]!.body.model_id, "eleven_v4");
  assert.equal(seen[0]!.body.text, ttsExpected);
  const vs = seen[0]!.body.voice_settings as Record<string, unknown>;
  assert.equal(vs.stability, 0, "eleven_v4 must allow stability 0 for maximum emotion");
  assert.equal("style" in vs, false, "eleven_v4 must not send unsupported style field");
  assert.equal("use_speaker_boost" in vs, false, "eleven_v4 must not send unsupported use_speaker_boost field");
  assert.deepEqual(
    result.words.map((w) => w.word),
    ["Wait", "—", "SaaS", "marketing", "just", "got", "solved!", "Under", "a", "dollar!"],
  );
  assert.equal(result.words.some((w) => w.word.includes("[")), false);
});

test("prepareExpressiveV4TtsScript + speechWithTimestamps(expressiveCues) injects silent cues with 0.000s split-alignment drift", async () => {
  const hook = "SaaS marketing just got solved.";
  const demo = "Grab a viral format and generate a video in seconds for under 80 cents!";
  const fullScript = `${hook} ${demo}`;

  const prepared = prepareExpressiveV4TtsScript(fullScript, { deliveryStyle: "Energetic hook" });
  assert.ok(prepared.injectedCues.length >= 2, `Expected >=2 cues, got ${prepared.injectedCues.join(",")}`);
  assert.match(prepared.ttsText, /^\[excited\] sass marketing just got solved\./);
  assert.match(prepared.ttsText, /\[amazed\] Grab a viral format/);
  assert.equal(prepared.displayText, fullScript);
  assert.equal(prepared.ttsToDisplayIndex.filter((v) => v !== null).length, fullScript.length);

  // Build synthetic raw ElevenLabs alignment over `prepared.ttsText` with an exact pause between hook & demo
  const rawAlignment = buildAlignmentFromScript(prepared.ttsText, 0.05);
  const hookPeriodTtsIdx = prepared.ttsToDisplayIndex.indexOf(hook.length - 1);
  const demoFirstCharTtsIdx = prepared.ttsToDisplayIndex.indexOf(hook.length + 1);
  assert.ok(hookPeriodTtsIdx > 0 && demoFirstCharTtsIdx > hookPeriodTtsIdx);

  const fakeMp3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(256, 0xcc)]);
  const seenBodies: Array<Record<string, unknown>> = [];
  const client = new ElevenLabsAudio("test-el-key", async (_url, init) => {
    seenBodies.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response(
      JSON.stringify({
        audio_base64: fakeMp3.toString("base64"),
        alignment: rawAlignment,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  });

  const result = await client.speechWithTimestamps({
    script: fullScript,
    voiceId: "eXpIbVcVbLo8ZJQDlDnl",
    modelId: "eleven_v4",
    expressiveCues: true,
    deliveryStyle: "Energetic hook",
  });

  // TTS received silent emotion tags + phonetic "sass"
  assert.equal(seenBodies[0]?.text, prepared.ttsText);
  // Returned alignment has exact clean displayText length & original "SaaS" spelling with ZERO `[tag]` chars
  assert.equal(result.alignment.characters.length, fullScript.length);
  assert.equal(result.alignment.characters.join(""), fullScript);
  assert.equal(result.words.some((w) => w.word.includes("[")), false);
  assert.equal(result.words[0]?.word, "SaaS");

  // Exact 0.000s drift check on hookEndCharIndex split boundary!
  const expectedHookEnd = rawAlignment.character_end_times_seconds[hookPeriodTtsIdx]!;
  const expectedDemoStart = rawAlignment.character_start_times_seconds[demoFirstCharTtsIdx]!;
  const expectedMid = Math.round(((expectedHookEnd + expectedDemoStart) / 2) * 1000) / 1000;
  const computedSplit = findSplitTimestampForCharOffset(
    result.alignment,
    hook.length,
    fullScript.length,
    result.durationSeconds,
  );
  assert.equal(computedSplit, expectedMid);
});

test("prepareExpressiveV4TtsScript respects calm/deadpan deliveryStyle and user-written [tags], and projectTtsAlignmentToDisplayScript handles normalized length fallback", () => {
  const manual = "[laughs] Already tagged by user.";
  const manualPrep = prepareExpressiveV4TtsScript(manual, { deliveryStyle: "Energetic" });
  assert.deepEqual(manualPrep.injectedCues, []);
  assert.equal(manualPrep.ttsText, manual);

  const deadpan = prepareExpressiveV4TtsScript("Here are the facts. Nothing fancy.", {
    deliveryStyle: "Deadpan matter-of-fact dry humor",
  });
  assert.deepEqual(deadpan.injectedCues, []);

  const calm = prepareExpressiveV4TtsScript("Take a deep breath. Here is how it works.", {
    deliveryStyle: "Calm insider storyteller",
  });
  assert.equal(calm.injectedCues[0], "[warmly]");

  // Fallback path when ElevenLabs returns normalized_alignment whose length differs from ttsText
  const display = "SaaS works fast.";
  const normRaw = buildAlignmentFromScript("[excited] sass  works fast.", 0.04);
  const projected = projectTtsAlignmentToDisplayScript(normRaw, display, [null, 0]);
  assert.equal(projected.characters.join(""), display);
  assert.equal(projected.character_start_times_seconds.length, display.length);
  assert.equal(projected.character_end_times_seconds.length, display.length);
});

test("prepareExpressiveV4TtsScript respects opening-clause transitions and frustrated/deadpan openings without injecting [excited]", () => {
  const script =
    "I spent three hours fighting spreadsheets again. Then I dropped the file in here and it finished in seconds! Everything lined up cleanly on the first try. Try this workflow tonight and save your evening.";

  // Frustrated opening flipping into relieved/amazed punchline: NO [excited] on sentence 1, allows later reveal cue
  const frustratedFlip = prepareExpressiveV4TtsScript(script, {
    deliveryStyle: "Dramatic comedic frustration opening that flips into relieved, amazed punchline energy",
  });
  assert.equal(frustratedFlip.ttsText.startsWith("[excited]"), false, "Frustrated opening must not inject [excited]");
  assert.equal(frustratedFlip.ttsText.startsWith("I spent three hours"), true);
  assert.equal(frustratedFlip.injectedCues.includes("[excited]"), false);
  assert.ok(
    frustratedFlip.injectedCues.includes("[amazed]") || frustratedFlip.injectedCues.includes("[conversational]"),
    `Expected later beat cue after flip, got ${JSON.stringify(frustratedFlip.injectedCues)}`,
  );

  // Deadpan opening shifting into casual genuine helpfulness: NO opening cue, restrained natural flow later (no hype tags)
  const deadpanShift = prepareExpressiveV4TtsScript(script, {
    deliveryStyle: "Dry deadpan sarcastic humor in the hook, shifting into casual genuine helpfulness during the demo",
  });
  assert.equal(deadpanShift.ttsText.startsWith("I spent three hours"), true, "Deadpan opening must stay untagged");
  assert.equal(deadpanShift.injectedCues.includes("[excited]"), false);
  assert.equal(deadpanShift.injectedCues.includes("[enthusiastic]"), false);
  assert.equal(deadpanShift.injectedCues.includes("[amazed]"), false);
  assert.ok(
    deadpanShift.injectedCues.includes("[conversational]"),
    `Expected restrained [conversational] on later demo beat, got ${JSON.stringify(deadpanShift.injectedCues)}`,
  );

  // Pure frustrated / annoyed / sobbing / exhausted / skeptical delivery without transition never injects [excited] or [enthusiastic]
  for (const style of [
    "Annoyed founder venting about broken tools",
    "Sobbing exhausted student at 2am",
    "Skeptical reviewer testing claims",
  ]) {
    const res = prepareExpressiveV4TtsScript(script, { deliveryStyle: style });
    assert.equal(res.injectedCues.includes("[excited]"), false, `Unexpected [excited] for "${style}"`);
    assert.equal(res.injectedCues.includes("[enthusiastic]"), false, `Unexpected [enthusiastic] for "${style}"`);
  }
});
