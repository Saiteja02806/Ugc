import assert from "node:assert/strict";
import test from "node:test";

import {
  ElevenLabsAudio,
  extractWordsFromCharacterAlignment,
  findSplitTimestampForCharOffset,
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
