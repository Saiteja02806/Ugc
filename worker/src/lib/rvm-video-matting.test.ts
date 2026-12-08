import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import sharp from "sharp";

import {
  matteVideoWithRvmOnnx,
  resolveRvmOnnxModelPath,
} from "./rvm-video-matting.js";
import {
  composeCutoutAvatarExplainer,
  extractVideoSpeechAudioForCutout,
  inspectNeutralBackdropImageBuffer,
} from "./talking-head-avatar-compositor.js";
import {
  buildCharacterAlignmentFromWords,
  buildMagi2CutoutPrompt,
  generateTalkingHeadAvatarVideo,
} from "./talking-head-avatar-job.js";

const execFileAsync = promisify(execFile);

async function runFfmpeg(args: string[]) {
  await execFileAsync(process.env.FFMPEG_PATH || "ffmpeg", ["-nostdin", "-v", "error", "-y", ...args], {
    timeout: 60_000,
    windowsHide: true,
  });
}

test("matteVideoWithRvmOnnx runs real Node ONNX inference and composeCutoutAvatarExplainer preserves native audio with mattingMode='rvm'", async () => {
  const modelPath = resolveRvmOnnxModelPath();
  assert.ok(modelPath.endsWith("rvm_mobilenetv3_fp32.onnx"));

  const dir = await mkdtemp(join(tmpdir(), "ugc-rvm-node-test-"));
  try {
    const inputPath = join(dir, "clip.mp4");
    const bgPath = join(dir, "bg.mp4");
    const fgrPath = join(dir, "fgr.mp4");
    const alphaPath = join(dir, "alpha.mp4");

    // 1. Create a 1s 240x320 clip with an audible 440Hz speech-like tone + plain grey backdrop
    await runFfmpeg([
      "-f", "lavfi", "-i", "color=c=#D8DCE2:s=240x320:d=1:r=15",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=1",
      "-vf", "drawbox=x=60:y=60:w=120:h=240:color=#223344:t=fill",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast",
      "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k",
      inputPath,
    ]);
    await runFfmpeg([
      "-f", "lavfi", "-i", "color=c=#112233:s=360x640:d=1:r=25",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast",
      bgPath,
    ]);

    // 2. Run real ONNX Runtime Node RVM matting (zero Python!)
    const matteResult = await matteVideoWithRvmOnnx({
      inputVideoPath: inputPath,
      outputFgrPath: fgrPath,
      outputAlphaPath: alphaPath,
      maxWidth: 240,
      targetFps: 15,
      downsampleRatio: 0.5,
      modelPath,
    });
    assert.equal(matteResult.width, 240);
    assert.equal(matteResult.height, 320);
    assert.ok(matteResult.frameCount >= 14, `Expected >=14 matted frames, got ${matteResult.frameCount}`);
    assert.ok((await stat(fgrPath)).size > 500);
    assert.ok((await stat(alphaPath)).size > 500);

    // 3. Extract stereo MP3 + 16 kHz mono PCM16 WAV (ready for ElevenLabs Scribe)
    const clipBuffer = await readFile(inputPath);
    const extracted = await extractVideoSpeechAudioForCutout(clipBuffer);
    assert.ok(extracted);
    assert.ok(extracted.masterAudioBuffer.byteLength > 1000);
    assert.equal(extracted.scribeWavBuffer.subarray(0, 4).toString("ascii"), "RIFF");
    assert.equal(extracted.scribeWavBuffer.subarray(8, 12).toString("ascii"), "WAVE");
    assert.ok(extracted.durationMs >= 900 && extracted.durationMs <= 1150, `Unexpected durationMs ${extracted.durationMs}`);

    // 4. Composite via composeCutoutAvatarExplainer with mattingMode="rvm" (clean edge, no white outline by default) + captions + native audio
    const bgBuffer = await readFile(bgPath);
    const composed = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: clipBuffer,
      mattingMode: "rvm",
      backgroundSegments: [{ buffer: bgBuffer, kind: "video", extension: "mp4", durationSeconds: 1 }],
      splitSec: 0.5,
      layout: "bottom_right_fixed",
      masterAudioBuffer: extracted.masterAudioBuffer,
      totalDurationSec: 1.0,
      aspectRatio: "9:16",
      words: [
        { word: "Hello", start: 0.0, end: 0.45 },
        { word: "world", start: 0.5, end: 0.95 },
      ],
      burnCaptions: true,
      captionStyle: "clean",
    });

    const outPath = join(dir, "final-rvm.mp4");
    await writeFile(outPath, composed);
    const { stdout } = await execFileAsync(
      process.env.FFPROBE_PATH || "ffprobe",
      [
        "-v", "error",
        "-show_entries", "stream=codec_type,width,height:format=duration",
        "-of", "json",
        outPath,
      ],
      { windowsHide: true },
    );
    const probed = JSON.parse(stdout) as {
      streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
      format?: { duration?: string };
    };
    const vStream = probed.streams?.find((s) => s.codec_type === "video");
    const aStream = probed.streams?.find((s) => s.codec_type === "audio");
    assert.equal(vStream?.width, 1080);
    assert.equal(vStream?.height, 1920);
    assert.ok(aStream, "Expected preserved native speech audio stream in final RVM cutout MP4");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("MAGI-2 Talking Cutout pipeline uses neutral Stage 1 portrait, ReAPI MAGI-2, Scribe STT, and RVM matting", async () => {
  const prompt = buildMagi2CutoutPrompt({
    script: "This one feature saves two hours every day.",
    deliveryStyle: "calm direct founder",
    hasVoiceReference: false,
  });
  assert.match(prompt, /matte light-grey studio backdrop/i);
  assert.match(prompt, /ZERO background music/i);
  assert.match(prompt, /"This one feature saves two hours every day\."/);

  const aligned = buildCharacterAlignmentFromWords([
    { word: "This", start: 0.0, end: 0.3 },
    { word: "works", start: 0.35, end: 0.8 },
  ]);
  assert.equal(aligned.text, "This works");
  assert.equal(aligned.alignment.characters.length, "This works".length);

  let reapiArgs: Record<string, unknown> | null = null;
  let composeArgs: Record<string, unknown> | null = null;
  let neutralPortraitCalled = 0;
  let scribeCalled = 0;

  const fakePng = await sharp({
    create: { width: 16, height: 16, channels: 3, background: { r: 216, g: 220, b: 226 } },
  })
    .png()
    .toBuffer();
  const fakeMp4 = Buffer.from("00000018667479706d703432000000006d703432", "hex");

  const result = await generateTalkingHeadAvatarVideo(
    {
      job: {
        id: "job-magi2-test",
        user_id: "user-1",
      } as never,
      context: {
        checkpoint: async () => undefined,
        store: {
          reserveGenerationProviderOperation: async () => ({
            status: "reserved",
            shouldSubmit: true,
            operation: { status: "reserved", provider_operation_id: null, output_url: null },
          }),
          markGenerationProviderSubmitted: async () => undefined,
          markGenerationProviderSucceeded: async () => undefined,
          markGenerationOutputPersisted: async () => undefined,
          markGenerationProviderFailed: async () => undefined,
          markGenerationProviderSubmissionUncertain: async () => undefined,
        },
      } as never,
      userId: "user-1",
      projectId: "ai-studio",
      videoId: "vid-magi2-1",
      aspectRatio: "9:16",
      referenceImageUrls: ["https://storage.googleapis.com/bucket/face1.png"],
      avatar: {
        version: 1,
        mode: "cutout",
        cutoutStyle: "talking",
        voiceId: "",
        voiceModelId: "eleven_v3",
        voiceSpeed: 1,
        hookScript: "Stop wasting hours editing videos manually. Try Vidmake today.",
        cutoutLayout: "bottom_right_fixed",
        cutoutOutline: true,
        burnCaptions: true,
        captionStyle: "clean",
        backgroundMedia: [
          {
            assetId: "11111111-1111-4111-8111-111111111111",
            url: "https://storage.googleapis.com/bucket/demo.mp4",
            kind: "video",
            durationSeconds: 8,
          },
        ],
      },
      videoProvider: "reapi",
      videoModel: "magi_2",
      resolution: "1080p",
      ensureResolvedPhotos: async () => ["https://storage.googleapis.com/bucket/face1.png"],
    },
    {
      getStoredObjectFn: async () => null,
      uploadBufferToStorageFn: async ({ key }) => ({
        key,
        url: `https://storage.googleapis.com/bucket/${key}`,
      }),
      downloadImageBytesFn: async () => ({ buffer: fakePng, mimeType: "image/png" }),
      generateCutoutNeutralPortrait: async () => {
        neutralPortraitCalled += 1;
        return { buffer: fakePng, contentType: "image/png", model: "nano-banana-2.1" };
      },
      generateReapiVideo: async (args) => {
        reapiArgs = args as unknown as Record<string, unknown>;
        return fakeMp4;
      },
      extractVideoSpeechFn: async () => ({
        masterAudioBuffer: Buffer.from("fake-mp3-audio"),
        scribeWavBuffer: Buffer.from("fake-wav-audio"),
        durationSec: 5.0,
        durationMs: 5000,
      }),
      transcribeCutoutSpeechFn: async () => {
        scribeCalled += 1;
        return [
          { word: "Stop", start: 0.1, end: 0.4 },
          { word: "wasting", start: 0.45, end: 0.9 },
        ];
      },
      probeMediaDurationFn: async () => 5.0,
      downloadBackgroundSegmentsFn: async () => [
        { buffer: fakeMp4, kind: "video", extension: "mp4", durationSeconds: 8 },
      ],
      composeCutout: async (args) => {
        composeArgs = args as unknown as Record<string, unknown>;
        return fakeMp4;
      },
    },
  );

  assert.equal(neutralPortraitCalled, 1);
  assert.equal(scribeCalled, 1);
  assert.equal(result.provider, "reapi");
  assert.equal(reapiArgs?.["model"], "magi_2");
  assert.equal(reapiArgs?.["aspectRatio"], "3:4");
  assert.equal(reapiArgs?.["resolution"], "1080p");
  assert.equal(reapiArgs?.["generateAudio"], true);
  assert.deepEqual(reapiArgs?.["referenceImageUrls"], []);
  assert.equal(composeArgs?.["mattingMode"], "rvm");
  assert.equal(composeArgs?.["burnCaptions"], true);
  assert.equal(Array.isArray(composeArgs?.["words"]) && (composeArgs["words"] as unknown[]).length, 2);

  // Neutral backdrop validator accepts uniform light-grey wall and rejects bright green/cluttered corners
  const okNeutral = await inspectNeutralBackdropImageBuffer(fakePng);
  assert.equal(okNeutral.valid, true);
  const brightGreenPng = await sharp({
    create: { width: 32, height: 32, channels: 3, background: { r: 20, g: 240, b: 20 } },
  })
    .png()
    .toBuffer();
  const badNeutral = await inspectNeutralBackdropImageBuffer(brightGreenPng);
  assert.equal(badNeutral.valid, false);
});
