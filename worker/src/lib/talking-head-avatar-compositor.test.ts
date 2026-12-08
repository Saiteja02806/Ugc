import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import sharp from "sharp";

import {
  buildSyncedAssCaptions,
  buildTimedTextOverlayAss,
  composeCutoutAvatarExplainer,
  composeSeamlessTalkAndDemo,
  computeCornerHopIntervalSec,
  computeDemoVideoSpeedFit,
  inspectGreenScreenImageBuffer,
  normalizeAvatarBackgroundSlotDurations,
  normalizeCutoutPortraitToPng,
  probeMediaDurationSeconds,
  resolveCutoutCaptionPlacement,
  sampleGreenScreenCornerHex,
  sliceAudioSegment,
} from "./talking-head-avatar-compositor.ts";
import {
  applyBeatSyncToBackgroundSegments,
  resolveBackgroundBeatSlotDurations,
  resolveCutoutSplitSec,
  resolveTalkingHeadSplitTimings,
} from "./talking-head-avatar-job.ts";
import {
  lookupExploreReferenceSoundtrackFromDb,
  resolveDbAssetReferenceSoundtrack,
  toDbExplorePairedReference,
} from "./explore-reference-soundtrack.ts";
import { readMp4DurationSeconds } from "./video-reference-input.ts";

const execFileAsync = promisify(execFile);

async function makeSyntheticMp4(
  dir: string,
  name: string,
  color: string,
  size: string,
  durationSec: number,
  overlayBox?: string,
): Promise<Buffer> {
  const out = join(dir, name);
  const vf = overlayBox ? `${overlayBox},format=yuv420p` : "format=yuv420p";
  await execFileAsync(
    process.env.FFMPEG_PATH || "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      `color=c=${color}:s=${size}:r=25:d=${durationSec.toFixed(2)}`,
      "-vf",
      vf,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "ultrafast",
      out,
    ],
    { windowsHide: true },
  );
  return readFile(out);
}

async function makeSyntheticMp3(dir: string, name: string, durationSec: number): Promise<Buffer> {
  const out = join(dir, name);
  await execFileAsync(
    process.env.FFMPEG_PATH || "ffmpeg",
    [
      "-nostdin",
      "-v",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=440:duration=${durationSec.toFixed(2)}`,
      "-c:a",
      "libmp3lame",
      "-b:a",
      "128k",
      out,
    ],
    { windowsHide: true },
  );
  return readFile(out);
}

test("sliceAudioSegment and sampleGreenScreenCornerHex work cleanly with real FFmpeg", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-comp-test-"));
  try {
    const mp3 = await makeSyntheticMp3(dir, "master.mp3", 4.0);
    const sliced = await sliceAudioSegment(mp3, 0.5, 2.0);
    assert.ok(sliced.byteLength > 1000);

    const greenVideo = await makeSyntheticMp4(
      dir,
      "green.mp4",
      "0x1ef60c",
      "270x360",
      1.5,
      "drawbox=x=90:y=100:w=90:h=240:color=0xd09070:t=fill",
    );
    assert.ok(greenVideo.byteLength > 1000);
    const detected = await sampleGreenScreenCornerHex(join(dir, "green.mp4"));
    // YUV420p quantization shifts pure green slightly, verify G channel dominates cleanly
    const r = Number.parseInt(detected.slice(2, 4), 16);
    const g = Number.parseInt(detected.slice(4, 6), 16);
    const b = Number.parseInt(detected.slice(6, 8), 16);
    assert.ok(g > 200 && g > r + 100 && g > b + 100, `Unexpected sampled hex ${detected}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("composeSeamlessTalkAndDemo stitches sandwich Talk -> Demo (image + video) -> Talk under one audio", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-sandwich-test-"));
  try {
    const hookClip = await makeSyntheticMp4(dir, "hook.mp4", "0x2244aa", "270x480", 1.2);
    const outroClip = await makeSyntheticMp4(dir, "outro.mp4", "0xaa4422", "270x480", 1.0);
    const demoVideo = await makeSyntheticMp4(dir, "demo.mp4", "0x22aa66", "480x270", 1.0);
    const demoScreenshot = await sharp({
      create: { width: 640, height: 360, channels: 3, background: { r: 30, g: 40, b: 60 } },
    })
      .png()
      .toBuffer();
    const masterAudio = await makeSyntheticMp3(dir, "master.mp3", 3.6);

    const output = await composeSeamlessTalkAndDemo({
      hookVideoBuffer: hookClip,
      hookDurationSec: 1.2,
      demoSegments: [
        { buffer: demoScreenshot, kind: "image", extension: "png" },
        { buffer: demoVideo, kind: "video", extension: "mp4" },
      ],
      demoDurationSec: 1.4,
      outroVideoBuffer: outroClip,
      outroDurationSec: 1.0,
      masterAudioBuffer: masterAudio,
      totalDurationSec: 3.6,
      aspectRatio: "9:16",
      words: [
        { word: "Wait", start: 0.0, end: 0.4 },
        { word: "watch", start: 0.45, end: 0.85 },
        { word: "this", start: 0.9, end: 1.2 },
        { word: "demo", start: 1.3, end: 1.9 },
        { word: "now.", start: 2.7, end: 3.3 },
      ],
      burnCaptions: false,
    });

    const duration = readMp4DurationSeconds(output);
    assert.ok(duration >= 3.2 && duration <= 4.0, `Expected ~3.6s stitched video, got ${duration}s`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("composeCutoutAvatarExplainer chroma-keys green-screen avatar over app background cleanly", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-cutout-test-"));
  try {
    const avatarGreen = await makeSyntheticMp4(
      dir,
      "avatar-green.mp4",
      "0x1ef60c",
      "270x360",
      2.4,
      "drawbox=x=95:y=90:w=80:h=250:color=0xd8a080:t=fill",
    );
    const bgShot = await sharp({
      create: { width: 720, height: 1280, channels: 3, background: { r: 22, g: 26, b: 36 } },
    })
      .png()
      .toBuffer();
    const masterAudio = await makeSyntheticMp3(dir, "master.mp3", 2.4);

    const ass = await buildSyncedAssCaptions(
      [
        { word: "Stop", start: 0, end: 0.4 },
        { word: "scrolling!", start: 0.45, end: 0.9 },
      ],
      { width: 1080, height: 1920, style: "clean", placement: "middle" },
    );
    assert.match(ass, /Style: Caption,Arial,/);
    assert.match(ass, /Dialogue: 0,0:00:00\.00,/);
    assert.match(ass, /Stop scrolling!/);

    const activeAss = await buildSyncedAssCaptions(
      [
        { word: "Stop", start: 0, end: 0.4 },
        { word: "scrolling!", start: 0.45, end: 0.9 },
      ],
      { width: 1080, height: 1920, style: "active-word", placement: "bottom" },
    );
    assert.match(activeAss, /\\c&H0059DDFF&\}Stop/);

    const output = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: avatarGreen,
      backgroundSegments: [{ buffer: bgShot, kind: "image", extension: "png" }],
      splitSec: 1.1,
      layout: "center_to_bottom_left",
      masterAudioBuffer: masterAudio,
      totalDurationSec: 2.4,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });

    const duration = readMp4DurationSeconds(output);
    assert.ok(duration >= 2.1 && duration <= 2.8, `Expected ~2.4s cutout video, got ${duration}s`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("compositor never silently auto-speeds demos at default 1x and applies explicit user playbackSpeed=2x cleanly", async () => {
  const fit30in15 = computeDemoVideoSpeedFit(30, 15);
  assert.equal(fit30in15.speedFactor, 1);
  assert.equal(fit30in15.trimmedAtCap, true);
  assert.equal(fit30in15.loops, false);

  const fit15in15 = computeDemoVideoSpeedFit(15, 15);
  assert.equal(fit15in15.speedFactor, 1);
  assert.equal(fit15in15.trimmedAtCap, false);
  assert.equal(fit15in15.loops, false);

  const fit6in15 = computeDemoVideoSpeedFit(6, 15);
  assert.equal(fit6in15.speedFactor, 1);
  assert.equal(fit6in15.loops, true);

  // Build a 3.0s two-color demo video (red 0..1.5s, bright blue 1.5..3.0s):
  // 1) Default (no playbackSpeed): MUST play at 1x and trim at 1.5s (stays red at t=2.2s, zero silent auto-speed).
  // 2) Explicit playbackSpeed: 2: MUST compress full 3.0s into 1.5s (blue second half plays at t=2.2s).
  const dir = await mkdtemp(join(tmpdir(), "ugc-speedfit-test-"));
  try {
    const hookClip = await makeSyntheticMp4(dir, "hook.mp4", "0x202020", "270x480", 1.0);
    const twoPartDemoPath = join(dir, "two-part-demo.mp4");
    await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0xdd2222:s=270x480:r=25:d=1.50",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x2244ff:s=270x480:r=25:d=1.50",
        "-filter_complex",
        "[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p[v]",
        "-map",
        "[v]",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        twoPartDemoPath,
      ],
      { windowsHide: true },
    );
    const demoBuf = await readFile(twoPartDemoPath);
    const masterAudio = await makeSyntheticMp3(dir, "master.mp3", 2.5);

    const sampleTailCenter = async (videoBytes: Buffer, tag: string) => {
      const outPath = join(dir, `${tag}.mp4`);
      const tailFramePath = join(dir, `${tag}.png`);
      await import("node:fs/promises").then((fs) => fs.writeFile(outPath, videoBytes));
      await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        ["-nostdin", "-v", "error", "-y", "-ss", "2.2", "-i", outPath, "-frames:v", "1", tailFramePath],
        { windowsHide: true },
      );
      const { data, info } = await sharp(tailFramePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const midOffset = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels;
      return { r: data[midOffset]!, g: data[midOffset + 1]!, b: data[midOffset + 2]! };
    };

    // 1) Default (no playbackSpeed): stays 1x red (no silent auto-speed)
    const defaultOutput = await composeSeamlessTalkAndDemo({
      hookVideoBuffer: hookClip,
      hookDurationSec: 1.0,
      demoSegments: [{ buffer: demoBuf, kind: "video", extension: "mp4" }],
      demoDurationSec: 1.5,
      masterAudioBuffer: masterAudio,
      totalDurationSec: 2.5,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });
    const defaultPx = await sampleTailCenter(defaultOutput, "default-1x");
    assert.ok(
      defaultPx.r > 180 && defaultPx.r > defaultPx.b + 100,
      `Expected 1x normal-speed red first half (no silent auto-speed) at t=2.2s, got ${JSON.stringify(defaultPx)}`,
    );

    // 2) Explicit user playbackSpeed: 2 compresses full 3.0s into 1.5s (blue second half plays at t=2.2s)
    const spedOutput = await composeSeamlessTalkAndDemo({
      hookVideoBuffer: hookClip,
      hookDurationSec: 1.0,
      demoSegments: [{ buffer: demoBuf, kind: "video", extension: "mp4", playbackSpeed: 2 }],
      demoDurationSec: 1.5,
      masterAudioBuffer: masterAudio,
      totalDurationSec: 2.5,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });
    const spedPx = await sampleTailCenter(spedOutput, "explicit-2x");
    assert.ok(
      spedPx.b > 180 && spedPx.b > spedPx.r + 100,
      `Expected explicit 2x sped-up blue second half at t=2.2s, got ${JSON.stringify(spedPx)}`,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Cutout v2 corner_hop always stays corner-sized from Slide 1 and hops bottom-left -> bottom-right across slides and beat boundaries", async () => {
  assert.equal(computeCornerHopIntervalSec(18, 6), 3);
  assert.equal(computeCornerHopIntervalSec(36, 18), 2);
  assert.equal(computeCornerHopIntervalSec(15, 1), 3.5);

  // resolveCutoutSplitSec must ONLY produce a centered opening split for center_to_bottom_left.
  assert.equal(
    resolveCutoutSplitSec({
      cutoutLayout: "corner_hop",
      isBeatSynced: true,
      beatSlotDurations: [2.4, 3.6, 4.0],
      demoScript: "Walkthrough text",
      hookEndSec: 2.5,
      totalDurationSec: 10,
    }),
    0,
  );
  for (const fixedLayout of ["bottom_right_fixed", "bottom_left_fixed", "bottom_center_fixed"] as const) {
    assert.equal(
      resolveCutoutSplitSec({
        cutoutLayout: fixedLayout,
        isBeatSynced: true,
        beatSlotDurations: [2.4, 3.6],
        demoScript: "Walkthrough text",
        hookEndSec: 2.5,
        totalDurationSec: 6,
      }),
      0,
    );
  }
  assert.equal(
    resolveCutoutSplitSec({
      cutoutLayout: "center_to_bottom_left",
      isBeatSynced: true,
      beatSlotDurations: [2.4, 3.6],
      demoScript: "",
      hookEndSec: 6,
      totalDurationSec: 6,
    }),
    2.4,
  );
  assert.equal(
    resolveCutoutSplitSec({
      cutoutLayout: "center_to_bottom_left",
      isBeatSynced: false,
      beatSlotDurations: null,
      demoScript: "Walkthrough text",
      hookEndSec: 2.8,
      totalDurationSec: 10,
    }),
    2.8,
  );
  assert.equal(
    resolveCutoutSplitSec({
      cutoutLayout: "center_to_bottom_left",
      isBeatSynced: false,
      beatSlotDurations: null,
      demoScript: "",
      hookEndSec: 10,
      totalDurationSec: 10,
    }),
    2.5,
  );

  const dir = await mkdtemp(join(tmpdir(), "ugc-corner-hop-test-"));
  try {
    // Bright orange-red person silhouette centered in green frame so pixel detection is unmistakable
    const avatarGreen = await makeSyntheticMp4(
      dir,
      "avatar-green.mp4",
      "0x1ef60c",
      "270x360",
      3.6,
      "drawbox=x=55:y=60:w=160:h=280:color=0xe85a20:t=fill",
    );
    const slide1 = await sharp({
      create: { width: 720, height: 1280, channels: 3, background: { r: 18, g: 24, b: 44 } },
    })
      .png()
      .toBuffer();
    const slide2 = await sharp({
      create: { width: 720, height: 1280, channels: 3, background: { r: 24, g: 36, b: 56 } },
    })
      .png()
      .toBuffer();
    const masterAudio = await makeSyntheticMp3(dir, "master.mp3", 3.6);

    async function sampleVideoAt(videoPath: string, tag: string, sec: number) {
      const framePath = join(dir, `${tag}-${sec.toFixed(1)}.png`);
      await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        ["-nostdin", "-v", "error", "-y", "-ss", sec.toFixed(2), "-i", videoPath, "-frames:v", "1", framePath],
        { windowsHide: true },
      );
      const { data, info } = await sharp(framePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const readPx = (xRatio: number, yRatio: number) => {
        const x = Math.floor(info.width * xRatio);
        const y = Math.floor(info.height * yRatio);
        const off = (y * info.width + x) * info.channels;
        return { r: data[off]!, g: data[off + 1]!, b: data[off + 2]! };
      };
      return {
        left: readPx(0.22, 0.85),
        center: readPx(0.5, 0.78),
        right: readPx(0.78, 0.85),
      };
    }

    // 1) Standard 2-slide corner_hop (3.6s => hopSec = 1.8s), even when a non-zero splitSec=1.0 is passed:
    //    MUST NOT blow up centered over Slide 1; stays corner-sized bottom-left (0..1.8s) -> bottom-right (1.8..3.6s).
    const output = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: avatarGreen,
      backgroundSegments: [
        { buffer: slide1, kind: "image", extension: "png" },
        { buffer: slide2, kind: "image", extension: "png" },
      ],
      splitSec: 1.0,
      layout: "corner_hop",
      masterAudioBuffer: masterAudio,
      totalDurationSec: 3.6,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });

    const outPath = join(dir, "corner-hop.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(outPath, output));

    const slide1Start = await sampleVideoAt(outPath, "std", 0.4);
    assert.ok(
      slide1Start.left.r > 180 && slide1Start.left.r > slide1Start.left.b + 100,
      `Expected corner-sized avatar on bottom-left during Slide 1 at t=0.4s, got ${JSON.stringify(slide1Start)}`,
    );
    assert.ok(
      slide1Start.center.r < 80,
      `Expected center clear (NEVER big centered hook) on corner_hop at t=0.4s, got ${JSON.stringify(slide1Start)}`,
    );
    assert.ok(
      slide1Start.right.r < 80,
      `Expected bottom-right clear on Slide 1 at t=0.4s, got ${JSON.stringify(slide1Start)}`,
    );

    const slide2Mid = await sampleVideoAt(outPath, "std", 2.6);
    assert.ok(
      slide2Mid.right.r > 180 && slide2Mid.right.r > slide2Mid.right.b + 100,
      `Expected avatar hopped to bottom-right on Slide 2 at t=2.6s, got ${JSON.stringify(slide2Mid)}`,
    );
    assert.ok(
      slide2Mid.left.r < 80 && slide2Mid.center.r < 80,
      `Expected bottom-left and center clear after hop at t=2.6s, got ${JSON.stringify(slide2Mid)}`,
    );

    // 2) Beat-synced corner_hop ("Match lines to demo"): Slide 1 = 1.2s, Slide 2 = 2.4s.
    //    Must stay bottom-left on Slide 1 (NOT centered at bigW) and hop to bottom-right right at t=1.2s!
    const beatOutput = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: avatarGreen,
      backgroundSegments: [
        { buffer: slide1, kind: "image", extension: "png", targetSlotDurationSec: 1.2 },
        { buffer: slide2, kind: "image", extension: "png", targetSlotDurationSec: 2.4 },
      ],
      splitSec: 1.2,
      layout: "corner_hop",
      masterAudioBuffer: masterAudio,
      totalDurationSec: 3.6,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });
    const beatPath = join(dir, "corner-hop-beat.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(beatPath, beatOutput));

    const beat1Sample = await sampleVideoAt(beatPath, "beat", 0.5);
    assert.ok(
      beat1Sample.left.r > 180 && beat1Sample.center.r < 80 && beat1Sample.right.r < 80,
      `Expected beat-synced corner_hop Slide 1 on bottom-left (never centered) at t=0.5s, got ${JSON.stringify(beat1Sample)}`,
    );

    const beat2Sample = await sampleVideoAt(beatPath, "beat", 1.8);
    assert.ok(
      beat2Sample.right.r > 180 && beat2Sample.left.r < 80 && beat2Sample.center.r < 80,
      `Expected beat-synced corner_hop Slide 2 hopped to bottom-right at t=1.8s, got ${JSON.stringify(beat2Sample)}`,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("bottom_right_fixed renders flush bottom-right cutout with crisp white sticker outline when enabled and none when disabled", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-cutout-outline-test-"));
  try {
    // Presenter torso extends cleanly to bottom edge (y=60..360 on 270x360) in warm terracotta
    const avatarGreen = await makeSyntheticMp4(
      dir,
      "avatar-green.mp4",
      "0x1ef60c",
      "270x360",
      1.6,
      "drawbox=x=75:y=60:w=120:h=300:color=0xd86838:t=fill",
    );
    const bgShot = await sharp({
      create: { width: 720, height: 1280, channels: 3, background: { r: 20, g: 30, b: 50 } },
    })
      .png()
      .toBuffer();
    const masterAudio = await makeSyntheticMp3(dir, "master.mp3", 1.6);

    async function renderAndProbe(cutoutOutline: boolean | undefined, tag: string) {
      const output = await composeCutoutAvatarExplainer({
        avatarGreenVideoBuffer: avatarGreen,
        backgroundSegments: [{ buffer: bgShot, kind: "image", extension: "png" }],
        splitSec: 0,
        layout: "bottom_right_fixed",
        ...(cutoutOutline !== undefined ? { cutoutOutline } : {}),
        masterAudioBuffer: masterAudio,
        totalDurationSec: 1.6,
        aspectRatio: "9:16",
        words: [],
        burnCaptions: false,
      });
      const outPath = join(dir, `${tag}.mp4`);
      const framePath = join(dir, `${tag}.png`);
      await import("node:fs/promises").then((fs) => fs.writeFile(outPath, output));
      await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        ["-nostdin", "-v", "error", "-y", "-ss", "0.6", "-i", outPath, "-frames:v", "1", framePath],
        { windowsHide: true },
      );
      const { data, info } = await sharp(framePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const px = (x: number, y: number) => {
        const off = (y * info.width + x) * info.channels;
        return { r: data[off]!, g: data[off + 1]!, b: data[off + 2]! };
      };
      // On 1080x1920: pipW = 410, pipH = 546, padX = 32 -> x0 = 638, y0 = 1374.
      // Box x=75..195 (270w) -> scaled x=114..296 -> canvas x=752..934.
      // Box y=60..360 (360h) -> scaled y=91..546 -> canvas y=1465..1920.
      const leftBoundaryStrip = [];
      for (let x = 742; x <= 752; x += 1) leftBoundaryStrip.push(px(x, 1700));
      const topBoundaryStrip = [];
      for (let y = 1455; y <= 1465; y += 1) topBoundaryStrip.push(px(840, y));
      return {
        bgBottomLeft: px(200, 1700),
        presenterBottomRight: px(840, 1700),
        torsoBottomEdge: px(840, 1919),
        leftBoundaryStrip,
        topBoundaryStrip,
      };
    }

    const withOutline = await renderAndProbe(true, "outline-on");
    assert.ok(
      withOutline.bgBottomLeft.r < 50 && withOutline.bgBottomLeft.b > 35,
      `Expected dark navy background visible on bottom-left, got ${JSON.stringify(withOutline.bgBottomLeft)}`,
    );
    assert.ok(
      withOutline.presenterBottomRight.r > 180 && withOutline.presenterBottomRight.r > withOutline.presenterBottomRight.b + 100,
      `Expected presenter on bottom-right, got ${JSON.stringify(withOutline.presenterBottomRight)}`,
    );
    assert.ok(
      withOutline.torsoBottomEdge.r > 180 && withOutline.torsoBottomEdge.b < 110,
      `Expected flush torso at y=H-1 with no white bottom bar, got ${JSON.stringify(withOutline.torsoBottomEdge)}`,
    );
    const isBrightWhite = (p: { r: number; g: number; b: number }) => p.r > 220 && p.g > 220 && p.b > 220;
    assert.ok(
      withOutline.leftBoundaryStrip.some(isBrightWhite),
      `Expected bright white sticker outline pixels along left silhouette edge, got ${JSON.stringify(withOutline.leftBoundaryStrip)}`,
    );
    assert.ok(
      withOutline.topBoundaryStrip.some(isBrightWhite),
      `Expected bright white sticker outline pixels along top silhouette edge, got ${JSON.stringify(withOutline.topBoundaryStrip)}`,
    );

    // Verify omitting cutoutOutline defaults to false (clean edge with no thick white border)
    const defaultOutline = await renderAndProbe(undefined, "outline-default");
    assert.ok(
      !defaultOutline.leftBoundaryStrip.some(isBrightWhite),
      `Expected NO white sticker outline by default when cutoutOutline is omitted, got ${JSON.stringify(defaultOutline.leftBoundaryStrip)}`,
    );
    assert.ok(
      !defaultOutline.topBoundaryStrip.some(isBrightWhite),
      `Expected NO white sticker outline on top edge by default when cutoutOutline is omitted, got ${JSON.stringify(defaultOutline.topBoundaryStrip)}`,
    );

    const withoutOutline = await renderAndProbe(false, "outline-off");
    assert.ok(
      withoutOutline.bgBottomLeft.r < 50 && withoutOutline.bgBottomLeft.b > 35,
      `Expected background on bottom-left when outline disabled, got ${JSON.stringify(withoutOutline.bgBottomLeft)}`,
    );
    assert.ok(
      withoutOutline.presenterBottomRight.r > 180 && withoutOutline.presenterBottomRight.r > withoutOutline.presenterBottomRight.b + 100,
      `Expected presenter on bottom-right when outline disabled, got ${JSON.stringify(withoutOutline.presenterBottomRight)}`,
    );
    assert.ok(
      !withoutOutline.leftBoundaryStrip.some(isBrightWhite),
      `Expected NO white sticker border on left edge when cutoutOutline=false, got ${JSON.stringify(withoutOutline.leftBoundaryStrip)}`,
    );
    assert.ok(
      !withoutOutline.topBoundaryStrip.some(isBrightWhite),
      `Expected NO white sticker border on top edge when cutoutOutline=false, got ${JSON.stringify(withoutOutline.topBoundaryStrip)}`,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("frame-accurate trimStartSec/trimEndSec slicing, targetSlotDurationSec beat sync, and holdInsteadOfLoop hold final UI frame cleanly", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-trim-sync-test-"));
  try {
    // 9.0s synthetic demo video: 0-3s red, 3-6s blue, 6-9s green (long GOP so t=3.0s is non-keyframe!)
    const multiColorPath = join(dir, "multi-color.mp4");
    await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0xdd2222:s=360x640:r=25:d=3.00",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x2244ff:s=360x640:r=25:d=3.00",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x22bb44:s=360x640:r=25:d=3.00",
        "-filter_complex",
        "[0:v][1:v][2:v]concat=n=3:v=1:a=0,format=yuv420p[v]",
        "-map",
        "[v]",
        "-g",
        "250",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        multiColorPath,
      ],
      { windowsHide: true },
    );
    const multiColorBuf = await readFile(multiColorPath);
    const avatarGreen = await makeSyntheticMp4(
      dir,
      "avatar-green.mp4",
      "0x1ef60c",
      "270x360",
      4.0,
      "drawbox=x=95:y=90:w=80:h=270:color=0xd89070:t=fill",
    );
    const masterAudio = await makeSyntheticMp3(dir, "master.mp3", 4.0);

    // Beat 1 (1.5s slot): slices 3.0..6.0s (pure BLUE, sped up 2x into 1.5s)
    // Beat 2 (2.5s slot): slices 2.5..3.5s (0.5s RED -> 0.5s BLUE, 1.0s clip) with holdInsteadOfLoop=true
    //   -> must play RED (1.5..2.0s), then BLUE (2.0..2.5s), then HOLD BLUE (2.5..4.0s) instead of looping back to RED!
    const output = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: avatarGreen,
      backgroundSegments: [
        {
          buffer: multiColorBuf,
          kind: "video",
          extension: "mp4",
          trimStartSec: 3.0,
          trimEndSec: 6.0,
          targetSlotDurationSec: 1.5,
          holdInsteadOfLoop: true,
        },
        {
          buffer: multiColorBuf,
          kind: "video",
          extension: "mp4",
          trimStartSec: 2.5,
          trimEndSec: 3.5,
          targetSlotDurationSec: 2.5,
          holdInsteadOfLoop: true,
        },
      ],
      splitSec: 0,
      layout: "bottom_right_fixed",
      cutoutOutline: true,
      masterAudioBuffer: masterAudio,
      totalDurationSec: 4.0,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });

    const duration = readMp4DurationSeconds(output);
    assert.ok(duration >= 3.85 && duration <= 4.15, `Expected ~4.0s beat-synced video, got ${duration}s`);

    const outPath = join(dir, "trim-sync.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(outPath, output));

    async function sampleTopCenter(sec: number) {
      const framePath = join(dir, `t-${sec.toFixed(2)}.png`);
      await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        ["-nostdin", "-v", "error", "-y", "-ss", sec.toFixed(2), "-i", outPath, "-frames:v", "1", framePath],
        { windowsHide: true },
      );
      const { data, info } = await sharp(framePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const off = (Math.floor(info.height * 0.25) * info.width + Math.floor(info.width * 0.5)) * info.channels;
      return { r: data[off]!, g: data[off + 1]!, b: data[off + 2]! };
    }

    const beat1Mid = await sampleTopCenter(0.75);
    assert.ok(
      beat1Mid.b > 180 && beat1Mid.b > beat1Mid.r + 100,
      `Expected Beat 1 (trim 3..6s) at t=0.75s to be BLUE, got ${JSON.stringify(beat1Mid)}`,
    );

    const beat2Start = await sampleTopCenter(1.7);
    assert.ok(
      beat2Start.r > 170 && beat2Start.r > beat2Start.b + 100,
      `Expected Beat 2 start (trim 2.5..3.5s) at t=1.70s to be RED, got ${JSON.stringify(beat2Start)}`,
    );

    const beat2HeldTail = await sampleTopCenter(3.6);
    assert.ok(
      beat2HeldTail.b > 180 && beat2HeldTail.b > beat2HeldTail.r + 100,
      `Expected Beat 2 tail at t=3.60s to HOLD final BLUE frame (not loop back to red), got ${JSON.stringify(beat2HeldTail)}`,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("static image subtle Ken Burns zoom renders cleanly at 25fps and face-safe caption placement avoids center hook", async () => {
  assert.equal(resolveCutoutCaptionPlacement("bottom_right_fixed", 0, 10), "middle");
  assert.equal(resolveCutoutCaptionPlacement("bottom_left_fixed", 2, 10), "middle");
  assert.equal(resolveCutoutCaptionPlacement("bottom_center_fixed", 2, 10), "top");
  assert.equal(resolveCutoutCaptionPlacement("bottom_center_fixed", 0, 10), "top");
  assert.equal(resolveCutoutCaptionPlacement("center_to_bottom_left", 2.5, 10), "top");
  assert.equal(resolveCutoutCaptionPlacement("corner_hop", 2.5, 10), "middle");
  assert.equal(resolveCutoutCaptionPlacement("center_to_bottom_left", 0, 10), "middle");

  const dir = await mkdtemp(join(tmpdir(), "ugc-kenburns-test-"));
  try {
    const avatarGreen = await makeSyntheticMp4(
      dir,
      "avatar-green.mp4",
      "0x1ef60c",
      "270x360",
      2.4,
      "drawbox=x=90:y=80:w=90:h=280:color=0xd89070:t=fill",
    );
    // Patterned portrait image + opposite-orientation landscape screenshot so both zoom paths are exercised
    const svgPortrait = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280"><rect width="720" height="1280" fill="#141e32"/><rect x="160" y="240" width="400" height="300" fill="#f59e0b"/></svg>`,
    );
    const portraitSlide = await sharp(svgPortrait).png().toBuffer();
    const landscapeSlide = await sharp({
      create: { width: 1280, height: 720, channels: 3, background: { r: 28, g: 42, b: 68 } },
    })
      .png()
      .toBuffer();
    const masterAudio = await makeSyntheticMp3(dir, "master.mp3", 2.4);

    const output = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: avatarGreen,
      backgroundSegments: [
        { buffer: portraitSlide, kind: "image", extension: "png", targetSlotDurationSec: 1.4 },
        { buffer: landscapeSlide, kind: "image", extension: "png", targetSlotDurationSec: 1.0 },
      ],
      splitSec: 1.0,
      layout: "center_to_bottom_left",
      cutoutOutline: true,
      masterAudioBuffer: masterAudio,
      totalDurationSec: 2.4,
      aspectRatio: "9:16",
      words: [
        { word: "Watch", start: 0.0, end: 0.5 },
        { word: "this", start: 0.55, end: 1.0 },
      ],
      burnCaptions: true,
      captionStyle: "clean",
    });

    const outPath = join(dir, "kenburns.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(outPath, output));
    const { stdout } = await execFileAsync(
      process.env.FFPROBE_PATH || "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,r_frame_rate:format=duration",
        "-of",
        "json",
        outPath,
      ],
      { windowsHide: true },
    );
    const probed = JSON.parse(stdout) as {
      streams?: Array<{ width?: number; height?: number; r_frame_rate?: string }>;
      format?: { duration?: string };
    };
    assert.equal(probed.streams?.[0]?.width, 1080);
    assert.equal(probed.streams?.[0]?.height, 1920);
    assert.equal(probed.streams?.[0]?.r_frame_rate, "25/1");
    const dur = Number(probed.format?.duration ?? 0);
    assert.ok(dur >= 2.2 && dur <= 2.6, `Expected ~2.4s output, got ${dur}s`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("resolveBackgroundBeatSlotDurations maps ElevenLabs alignment cleanly with 0.00s drift and graceful fallbacks", () => {
  function buildAlignment(script: string, secPerChar = 0.08, pauseIndices: number[] = [], pauseExtraSec = 0.35) {
    const characters: string[] = [];
    const starts: number[] = [];
    const ends: number[] = [];
    let cursor = 0;
    for (let i = 0; i < script.length; i += 1) {
      characters.push(script[i]!);
      starts.push(Math.round(cursor * 1000) / 1000);
      cursor += secPerChar;
      if (pauseIndices.includes(i)) cursor += pauseExtraSec;
      ends.push(Math.round(cursor * 1000) / 1000);
    }
    return {
      alignment: {
        characters,
        character_start_times_seconds: starts,
        character_end_times_seconds: ends,
      },
      totalDurationSec: Math.round(cursor * 1000) / 1000,
    };
  }

  // 1) Returns null when no segment carries scriptLine
  assert.equal(
    resolveBackgroundBeatSlotDurations({
      segments: [{}, { scriptLine: "   " }],
      fullScript: "Hello world.",
      alignment: undefined,
      totalDurationSec: 5.0,
    }),
    null,
  );

  // 2) Exact sequential match (including repeated phrase & case/punctuation tolerance)
  const b1 = "Watch this.";
  const b2 = "First, tap Create!";
  const b3 = "Watch this.";
  const b4 = "Export ready to post.";
  const fullScript = `${b1} ${b2} ${b3} ${b4}`;
  const pause1 = b1.length;
  const pause2 = b1.length + 1 + b2.length;
  const pause3 = pause2 + 1 + b3.length;
  const { alignment, totalDurationSec } = buildAlignment(fullScript, 0.08, [pause1, pause2, pause3], 0.4);

  const slots = resolveBackgroundBeatSlotDurations({
    segments: [
      { scriptLine: "watch this." },
      { scriptLine: "first tap   create" },
      { scriptLine: "Watch this." },
      { scriptLine: "Export ready to post." },
    ],
    fullScript,
    alignment,
    totalDurationSec,
  });
  assert.ok(slots && slots.length === 4);
  const sum = Math.round(slots.reduce((a, b) => a + b, 0) * 1000) / 1000;
  assert.equal(sum, totalDurationSec, "Beat slots must sum to totalDurationSec with 0.000s drift");
  for (const s of slots) assert.ok(s >= 0.4, `Expected beat slot >= 0.4s, got ${s}`);
  // Beat 2 (18 chars) should be noticeably longer than Beat 1 (11 chars) and Beat 3 (11 chars)
  assert.ok(slots[1]! > slots[0]! + 0.3, `Expected beat 2 (${slots[1]}) > beat 1 (${slots[0]})`);
  assert.ok(slots[3]! > slots[2]! + 0.3, `Expected beat 4 (${slots[3]}) > beat 3 (${slots[2]})`);

  // 3) Partial mismatch: unmatched middle beat automatically gets the gap between Beat 0 and Beat 2
  const partialSlots = resolveBackgroundBeatSlotDurations({
    segments: [
      { scriptLine: b1 },
      { scriptLine: "completely rewritten cue not in script" },
      { scriptLine: b4 },
    ],
    fullScript,
    alignment,
    totalDurationSec,
  });
  assert.ok(partialSlots && partialSlots.length === 3);
  assert.equal(
    Math.round(partialSlots.reduce((a, b) => a + b, 0) * 1000) / 1000,
    totalDurationSec,
  );
  // Beat 0 should match b1 end (~same as slots[0]) and Beat 2 should match b4 (~same as slots[3])
  assert.ok(Math.abs(partialSlots[0]! - slots[0]!) <= 0.05);
  assert.ok(Math.abs(partialSlots[2]! - slots[3]!) <= 0.05);

  // 4) Total mismatch: falls back proportionally by word count with 0.000s drift
  const fallbackSlots = resolveBackgroundBeatSlotDurations({
    segments: [
      { scriptLine: "one two" },
      { scriptLine: "three four five six seven eight" },
    ],
    fullScript,
    alignment,
    totalDurationSec,
  });
  assert.ok(fallbackSlots && fallbackSlots.length === 2);
  assert.equal(
    Math.round(fallbackSlots.reduce((a, b) => a + b, 0) * 1000) / 1000,
    totalDurationSec,
  );
  assert.ok(fallbackSlots[1]! > fallbackSlots[0]! * 2, `Expected 6-word beat > 2x 2-word beat, got ${JSON.stringify(fallbackSlots)}`);

  // 5) Tiny 1-char beat clamps to >= 0.4s while keeping 0.000s drift
  const shortScript = "A. Long second sentence with plenty of words here.";
  const shortAlign = buildAlignment(shortScript, 0.05);
  const clampedSlots = resolveBackgroundBeatSlotDurations({
    segments: [{ scriptLine: "A." }, { scriptLine: "Long second sentence with plenty of words here." }],
    fullScript: shortScript,
    alignment: shortAlign.alignment,
    totalDurationSec: shortAlign.totalDurationSec,
  });
  assert.ok(clampedSlots && clampedSlots.length === 2);
  assert.ok(clampedSlots[0]! >= 0.4, `Expected clamped slot >= 0.4s, got ${clampedSlots[0]}`);
  assert.equal(
    Math.round(clampedSlots.reduce((a, b) => a + b, 0) * 1000) / 1000,
    shortAlign.totalDurationSec,
  );

  // 6) Word-boundary enforcement: "app" must NOT match inside "applying"
  const wbScript = "I was applying everywhere before I finally found this app. Now tap export.";
  const wbAlign = buildAlignment(wbScript, 0.08);
  const wbSlots = resolveBackgroundBeatSlotDurations({
    segments: [
      { scriptLine: "I was applying everywhere" },
      { scriptLine: "app" },
      { scriptLine: "Now tap export." },
    ],
    fullScript: wbScript,
    alignment: wbAlign.alignment,
    totalDurationSec: wbAlign.totalDurationSec,
  });
  assert.ok(wbSlots && wbSlots.length === 3);
  assert.equal(Math.round(wbSlots.reduce((a, b) => a + b, 0) * 1000) / 1000, wbAlign.totalDurationSec);
  // Segment 0 is "I was applying everywhere", Segment 1 covers up to "app." (which includes "before I finally found this app.")
  // If "app" had wrongly matched inside "applying" earlier or skipped to nowhere, slot 1 would not match the real "app." position.
  const wbStandaloneScript = "Applying this trick daily changed everything until this app launched.";
  const wbStandaloneAlign = buildAlignment(wbStandaloneScript, 0.1);
  const wbStandaloneSlots = resolveBackgroundBeatSlotDurations({
    segments: [
      { scriptLine: "app" },
      { scriptLine: "launched." },
    ],
    fullScript: wbStandaloneScript,
    alignment: wbStandaloneAlign.alignment,
    totalDurationSec: wbStandaloneAlign.totalDurationSec,
  });
  assert.ok(wbStandaloneSlots && wbStandaloneSlots.length === 2);
  // "launched." starts near the very end (~6.0s of 6.9s), so slot 0 must be > 5.0s (proving "app" matched near char 56, NOT char 0 "Applying")
  assert.ok(
    wbStandaloneSlots[0]! > 5.0 && wbStandaloneSlots[1]! < 1.8,
    `Expected word-bounded "app" match near end before "launched.", got ${JSON.stringify(wbStandaloneSlots)}`,
  );

  // 7) Blank scriptLine beat between back-to-back matched beats gets proportional share instead of collapsing to 400ms flash
  const blankScript = "Watch how fast this works. Export ready in seconds.";
  const blankAlign = buildAlignment(blankScript, 0.15);
  const blankSlots = resolveBackgroundBeatSlotDurations({
    segments: [
      { scriptLine: "Watch how fast this works." },
      { scriptLine: "" },
      { scriptLine: "Export ready in seconds." },
    ],
    fullScript: blankScript,
    alignment: blankAlign.alignment,
    totalDurationSec: blankAlign.totalDurationSec,
  });
  assert.ok(blankSlots && blankSlots.length === 3);
  assert.equal(Math.round(blankSlots.reduce((a, b) => a + b, 0) * 1000) / 1000, blankAlign.totalDurationSec);
  assert.ok(
    blankSlots[1]! > 2.0,
    `Expected blank middle beat to get proportional share (~${(blankAlign.totalDurationSec / 3).toFixed(2)}s), not 0.4s flash, got ${JSON.stringify(blankSlots)}`,
  );

  // 8) Single-beat loop safety: segments.length === 1 must NOT force holdInsteadOfLoop=true
  const singleSynced = applyBeatSyncToBackgroundSegments([{ kind: "video" as const }], [18.0]);
  assert.equal(singleSynced[0]?.targetSlotDurationSec, 18.0);
  assert.equal(singleSynced[0]?.holdInsteadOfLoop, false);

  const multiSynced = applyBeatSyncToBackgroundSegments(
    [{ kind: "video" as const }, { kind: "video" as const }],
    [6.0, 12.0],
  );
  assert.equal(multiSynced[0]?.holdInsteadOfLoop, true);
  assert.equal(multiSynced[1]?.holdInsteadOfLoop, true);
});

test("resolveTalkingHeadSplitTimings keeps Sandwich demoEndSec at or before outro speech start with 0.000s drift", () => {
  // Hook = 25 chars (2.5s), tiny Demo = 3 chars (0.2s -> ends at 2.7s), Outro = 20 chars (2.0s -> total 4.7s)
  const hook = "Stop wasting hours daily.";
  const demo = "Go.";
  const outro = "Comment link right now.";
  const full = `${hook} ${demo} ${outro}`;
  const chars = [...full];
  const starts = chars.map((_, i) => Math.round(i * 0.08 * 1000) / 1000);
  const ends = chars.map((_, i) => Math.round((i + 1) * 0.08 * 1000) / 1000);
  const totalSec = ends[ends.length - 1]!;
  const hookEndChar = hook.length;
  const demoEndChar = `${hook} ${demo}`.length;
  const outroFirstCharStart = starts[demoEndChar + 1]!;

  const timings = resolveTalkingHeadSplitTimings({
    mode: "sandwich",
    totalDurationSec: totalSec,
    alignment: {
      characters: chars,
      character_start_times_seconds: starts,
      character_end_times_seconds: ends,
    },
    fullScriptLength: full.length,
    hookEndCharIndex: hookEndChar,
    demoEndCharIndex: demoEndChar,
  });

  assert.ok(
    timings.demoEndSec <= outroFirstCharStart,
    `Expected demoEndSec (${timings.demoEndSec}s) <= outro speech start (${outroFirstCharStart}s)`,
  );
  assert.ok(timings.hookDurationSec > 0 && timings.demoDurationSec > 0 && timings.outroDurationSec > 0);
  const sum = Math.round((timings.hookDurationSec + timings.demoDurationSec + timings.outroDurationSec) * 1000) / 1000;
  assert.equal(sum, Math.round(totalSec * 1000) / 1000);
});

test("trimmed looping background video renders cleanly via temp trim + -stream_loop -1 without RAM loop filter", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-trim-loop-test-"));
  try {
    // 6.0s two-color clip: 0..3.0s RED, 3.0..6.0s BLUE
    const srcPath = join(dir, "two-color.mp4");
    await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0xdd2222:s=360x640:r=25:d=3.00",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x2244ff:s=360x640:r=25:d=3.00",
        "-filter_complex",
        "[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p[v]",
        "-map",
        "[v]",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        srcPath,
      ],
      { windowsHide: true },
    );
    const srcBuf = await readFile(srcPath);
    const avatarGreen = await makeSyntheticMp4(
      dir,
      "avatar-green.mp4",
      "0x1ef60c",
      "270x360",
      3.0,
      "drawbox=x=95:y=90:w=80:h=270:color=0xd89070:t=fill",
    );
    const masterAudio = await makeSyntheticMp3(dir, "master.mp3", 3.0);

    // Trim 2.5..3.5s (0.5s RED + 0.5s BLUE = 1.0s trimmed clip) and loop across a 3.0s slot with holdInsteadOfLoop=false!
    const output = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: avatarGreen,
      backgroundSegments: [
        {
          buffer: srcBuf,
          kind: "video",
          extension: "mp4",
          trimStartSec: 2.5,
          trimEndSec: 3.5,
          targetSlotDurationSec: 3.0,
          holdInsteadOfLoop: false,
        },
      ],
      splitSec: 0,
      layout: "bottom_right_fixed",
      cutoutOutline: false,
      masterAudioBuffer: masterAudio,
      totalDurationSec: 3.0,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });

    const outPath = join(dir, "trim-loop.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(outPath, output));
    const dur = readMp4DurationSeconds(output);
    assert.ok(dur >= 2.85 && dur <= 3.15, `Expected ~3.0s looped video, got ${dur}s`);

    async function sampleTopCenter(sec: number) {
      const framePath = join(dir, `loop-${sec.toFixed(2)}.png`);
      await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        ["-nostdin", "-v", "error", "-y", "-ss", sec.toFixed(2), "-i", outPath, "-frames:v", "1", framePath],
        { windowsHide: true },
      );
      const { data, info } = await sharp(framePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const off = (Math.floor(info.height * 0.25) * info.width + Math.floor(info.width * 0.5)) * info.channels;
      return { r: data[off]!, g: data[off + 1]!, b: data[off + 2]! };
    }

    const firstRed = await sampleTopCenter(0.2);
    const firstBlue = await sampleTopCenter(0.75);
    const secondRed = await sampleTopCenter(1.25);
    const secondBlue = await sampleTopCenter(1.75);
    assert.ok(firstRed.r > 170 && firstRed.r > firstRed.b + 100, `Expected RED at 0.20s, got ${JSON.stringify(firstRed)}`);
    assert.ok(firstBlue.b > 170 && firstBlue.b > firstBlue.r + 100, `Expected BLUE at 0.75s, got ${JSON.stringify(firstBlue)}`);
    assert.ok(secondRed.r > 170 && secondRed.r > secondRed.b + 100, `Expected looped RED at 1.25s, got ${JSON.stringify(secondRed)}`);
    assert.ok(secondBlue.b > 170 && secondBlue.b > secondBlue.r + 100, `Expected looped BLUE at 1.75s, got ${JSON.stringify(secondBlue)}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("composeSeamlessTalkAndDemo pads Avatar 6 clip shortfall >2s without Outro drift and renders middle captions", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-tpad-drift-test-"));
  try {
    // Hook clip returned by Avatar 6 is ONLY 0.8s long for a 3.4s hook slot (2.6s shortfall > old 2.0s tpad cap!)
    const shortHookClip = await makeSyntheticMp4(dir, "hook-short.mp4", "0x22aa44", "270x480", 0.8);
    const demoClip = await makeSyntheticMp4(dir, "demo.mp4", "0x2244dd", "270x480", 1.0);
    const outroClip = await makeSyntheticMp4(dir, "outro.mp4", "0xdd3322", "270x480", 1.0);
    const masterAudio = await makeSyntheticMp3(dir, "master.mp3", 5.4);

    const output = await composeSeamlessTalkAndDemo({
      hookVideoBuffer: shortHookClip,
      hookDurationSec: 3.4,
      demoSegments: [{ buffer: demoClip, kind: "video", extension: "mp4" }],
      demoDurationSec: 1.0,
      outroVideoBuffer: outroClip,
      outroDurationSec: 1.0,
      masterAudioBuffer: masterAudio,
      totalDurationSec: 5.4,
      aspectRatio: "9:16",
      words: [
        { word: "Watch", start: 0.0, end: 0.5 },
        { word: "this", start: 0.55, end: 1.0 },
        { word: "demo", start: 3.5, end: 4.1 },
        { word: "now!", start: 4.6, end: 5.1 },
      ],
      burnCaptions: true,
      captionStyle: "clean",
    });

    const dur = readMp4DurationSeconds(output);
    assert.ok(dur >= 5.2 && dur <= 5.6, `Expected ~5.4s output (zero cumulative drift), got ${dur}s`);

    const outPath = join(dir, "tpad-out.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(outPath, output));
    const sampleCorner = async (sec: number) => {
      const framePath = join(dir, `tpad-${sec.toFixed(1)}.png`);
      await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        ["-nostdin", "-v", "error", "-y", "-ss", sec.toFixed(2), "-i", outPath, "-frames:v", "1", framePath],
        { windowsHide: true },
      );
      const { data, info } = await sharp(framePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      // Sample upper-left away from middle captions
      const off = (Math.floor(info.height * 0.15) * info.width + Math.floor(info.width * 0.2)) * info.channels;
      return { r: data[off]!, g: data[off + 1]!, b: data[off + 2]! };
    };

    const heldHookTail = await sampleCorner(3.1);
    const demoMid = await sampleCorner(3.9);
    const outroMid = await sampleCorner(4.9);
    assert.ok(heldHookTail.g > 130 && heldHookTail.g > heldHookTail.r + 60, `Expected padded GREEN hook at t=3.1s, got ${JSON.stringify(heldHookTail)}`);
    assert.ok(demoMid.b > 160 && demoMid.b > demoMid.r + 80, `Expected BLUE demo at t=3.9s, got ${JSON.stringify(demoMid)}`);
    assert.ok(outroMid.r > 160 && outroMid.r > outroMid.b + 80, `Expected RED outro at t=4.9s, got ${JSON.stringify(outroMid)}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("DB reference soundtrack fallback validates trusted GCS URLs and returns null gracefully without Supabase env", async () => {
  const sha = "a".repeat(64);
  const env = {
    GCP_STORAGE_PUBLIC_BASE_URL: "https://cdn.example.test",
    GCP_STORAGE_BUCKET: "ugc-bucket",
  };
  const dbRef = toDbExplorePairedReference(
    {
      id: "db-hook-ref-1",
      format: "hook",
      status: "published",
      audio_url: "https://cdn.example.test/explore/library/v1/db-hook-ref-1/audio.mp3",
      audio_sha256: sha,
      audio_duration_seconds: 12.4,
    },
    env,
  );
  assert.ok(dbRef);
  assert.equal(dbRef.audioStorageKey, "explore/library/v1/db-hook-ref-1/audio.mp3");
  assert.equal(dbRef.audioDurationSeconds, 12.4);

  // Untrusted external host must be rejected
  assert.equal(
    toDbExplorePairedReference(
      {
        id: "db-hook-ref-evil",
        format: "hook",
        status: "published",
        audio_url: "https://evil.example.test/audio.mp3",
        audio_sha256: sha,
      },
      env,
    ),
    null,
  );

  const soundtrack = resolveDbAssetReferenceSoundtrack({ exploreReferenceId: "db-hook-ref-1" }, dbRef);
  assert.deepEqual(soundtrack, {
    version: 1,
    referenceId: "db-hook-ref-1",
    audioSha256: sha,
    volume: 0.2,
  });
  // Explicit generateAudio suppresses automatic soundtrack
  assert.equal(
    resolveDbAssetReferenceSoundtrack({ exploreReferenceId: "db-hook-ref-1", generateAudio: false }, dbRef),
    null,
  );
  // Missing Supabase env returns null gracefully without throwing
  assert.equal(await lookupExploreReferenceSoundtrackFromDb("db-hook-ref-1", {}), null);
});

test("center_to_bottom_left trims bigW and pipW branches to active windows and preserves crisp outline at both Hook and Walkthrough", async () => {
  const dir = await mkdtemp(join(tmpdir(), "th-center-to-bl-"));
  try {
    const avatarBuf = await makeSyntheticMp4(
      dir,
      "avatar.mp4",
      "0x1ef60c",
      "270x360",
      4.0,
      "drawbox=x=55:y=70:w=160:h=290:color=0xdd3333:t=fill",
    );
    const bgBuf = await makeSyntheticMp4(dir, "bg.mp4", "0x112244", "270x480", 4.0);
    const audioBuf = await makeSyntheticMp3(dir, "master.mp3", 4.0);

    const output = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: avatarBuf,
      masterAudioBuffer: audioBuf,
      totalDurationSec: 4.0,
      splitSec: 1.8,
      layout: "center_to_bottom_left",
      backgroundSegments: [{ buffer: bgBuf, kind: "video", extension: "mp4" }],
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
      cutoutOutline: true,
    });

    const outPath = join(dir, "out.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(outPath, output));

    async function sampleFrame(sec: number, name: string) {
      const framePath = join(dir, name);
      await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        ["-nostdin", "-v", "error", "-y", "-ss", String(sec), "-i", outPath, "-frames:v", "1", framePath],
        { windowsHide: true },
      );
      const { data, info } = await sharp(framePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const px = (xFrac: number, yFrac: number) => {
        const x = Math.max(0, Math.min(info.width - 1, Math.round(info.width * xFrac)));
        const y = Math.max(0, Math.min(info.height - 1, Math.round(info.height * yFrac)));
        const off = (y * info.width + x) * info.channels;
        return { r: data[off]!, g: data[off + 1]!, b: data[off + 2]! };
      };
      return { px, width: info.width, height: info.height };
    }

    // Hook phase (t=0.8s < 1.8s): centered bigW cutout occupies bottom-center
    const hookFrame = await sampleFrame(0.8, "hook.png");
    const hookCenter = hookFrame.px(0.5, 0.85);
    assert.ok(
      hookCenter.r > 180 && hookCenter.g < 100,
      `Expected centered red avatar foreground at Hook t=0.8s, got ${JSON.stringify(hookCenter)}`,
    );

    // Walkthrough phase (t=2.8s >= 1.8s): shrunk to bottom-left; bottom-center returns to dark blue bg
    const pipFrame = await sampleFrame(2.8, "pip.png");
    const pipCenter = pipFrame.px(0.5, 0.85);
    const pipLeft = pipFrame.px(0.22, 0.85);
    assert.ok(
      pipCenter.b > pipCenter.r + 15 && pipCenter.r < 60,
      `Expected clean dark-blue background at bottom-center during Walkthrough t=2.8s, got ${JSON.stringify(pipCenter)}`,
    );
    assert.ok(
      pipLeft.r > 180 && pipLeft.g < 100,
      `Expected bottom-left red avatar foreground at Walkthrough t=2.8s, got ${JSON.stringify(pipLeft)}`,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("normalizeAvatarBackgroundSlotDurations sums exactly to safeTarget even under aggressive floor clamping", () => {
  // 12 segments in 4.0s (naive 0.4s floor would overflow to 4.8s and truncate the tail segments!)
  const twelve = normalizeAvatarBackgroundSlotDurations(Array.from({ length: 12 }, () => 0.2), 4.0, 0.4);
  assert.equal(twelve.length, 12);
  const sumTwelve = Math.round(twelve.reduce((a, b) => a + b, 0) * 1000) / 1000;
  assert.equal(sumTwelve, 4.0);
  assert.ok(twelve.every((d) => d > 0.3 && d < 0.35));

  // Extreme skew [0.05, 0.05, 10] in 5.0s: clamps tiny segments up to 0.4s and trims the large slot so total === 5.0s
  const skewed = normalizeAvatarBackgroundSlotDurations([0.05, 0.05, 10], 5.0, 0.4);
  assert.deepEqual(skewed, [0.4, 0.4, 4.2]);
  assert.equal(Math.round(skewed.reduce((a, b) => a + b, 0) * 1000) / 1000, 5.0);

  // Normal balanced slots keep exact proportions and total
  const balanced = normalizeAvatarBackgroundSlotDurations([2, 3, 5], 10.0, 0.4);
  assert.deepEqual(balanced, [2, 3, 5]);
});

test("silent_reaction Cutout vanishes cleanly at splitSec, renders timed textOverlayBeats, supports silent (-an) and music-only muxing, and probes media duration", async () => {
  // 1) buildTimedTextOverlayAss clamps overlapping beats at the same anchor and honors per-beat position
  const ass = buildTimedTextOverlayAss(
    [
      { startSec: 0, endSec: 2.2, text: "POV: you found this tool", position: "top" },
      { startSec: 1.5, endSec: 3.5, text: "Step 1: watch the demo", position: "top" },
      { startSec: 1.5, endSec: 3.5, text: "No voice needed", position: "bottom" },
    ],
    { width: 1080, height: 1920, style: "bold-box" },
  );
  assert.match(ass, /Dialogue: 0,0:00:00\.00,0:00:01\.50,Caption,,0,0,0,,\{\\pos\(540,422\)\}POV: you found this tool/);
  assert.match(ass, /Dialogue: 0,0:00:01\.50,0:00:03\.50,Caption,,0,0,0,,\{\\pos\(540,422\)\}Step 1: watch the demo/);
  assert.match(ass, /Dialogue: 0,0:00:01\.50,0:00:03\.50,Caption,,0,0,0,,\{\\pos\(540,1498\)\}No voice needed/);

  const dir = await mkdtemp(join(tmpdir(), "ugc-silent-reaction-test-"));
  try {
    // Bright orange-red presenter silhouette on chroma green so pixel presence is unmistakable
    const reactionGreen = await makeSyntheticMp4(
      dir,
      "reaction-green.mp4",
      "0x1ef60c",
      "270x360",
      2.0,
      "drawbox=x=55:y=60:w=160:h=300:color=0xe85a20:t=fill",
    );
    const demoBg = await makeSyntheticMp4(dir, "demo-bg.mp4", "0x162448", "360x640", 3.4);
    const musicMp3 = await makeSyntheticMp3(dir, "paired-music.mp3", 2.0);
    const pngStill = await sharp({
      create: { width: 320, height: 568, channels: 3, background: { r: 16, g: 24, b: 48 } },
    })
      .png()
      .toBuffer();

    // 2) probeMediaDurationSeconds measures MP4 accurately and returns null for stills / empty buffers
    const probedDur = await probeMediaDurationSeconds(demoBg, "mp4");
    assert.ok(probedDur !== null && probedDur >= 3.2 && probedDur <= 3.6, `Unexpected probed duration ${probedDur}`);
    assert.equal(await probeMediaDurationSeconds(pngStill, "png"), null);
    assert.equal(await probeMediaDurationSeconds(Buffer.alloc(0), "mp4"), null);

    // 3) Silent-only output (masterAudioBuffer: null, musicAudioBuffer: null) + cutoutEndsAtSplit + textOverlayBeats
    const silentOut = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: reactionGreen,
      backgroundSegments: [{ buffer: demoBg, kind: "video", extension: "mp4" }],
      splitSec: 1.5,
      layout: "bottom_right_fixed",
      cutoutOutline: true,
      cutoutEndsAtSplit: true,
      cutoutWidthRatio: 0.48,
      masterAudioBuffer: null,
      musicAudioBuffer: null,
      totalDurationSec: 3.4,
      aspectRatio: "9:16",
      words: [],
      textOverlayBeats: [
        { startSec: 0, endSec: 1.5, text: "Wait for this...", position: "top" },
        { startSec: 1.6, endSec: 3.3, text: "Full screen demo!", position: "top" },
      ],
      burnCaptions: true,
      captionStyle: "clean",
    });

    const silentPath = join(dir, "silent-cutout.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(silentPath, silentOut));

    // Confirm zero audio streams (-an) on silent output
    const { stdout: silentProbeJson } = await execFileAsync(
      process.env.FFPROBE_PATH || "ffprobe",
      ["-v", "error", "-show_entries", "stream=codec_type:format=duration", "-of", "json", silentPath],
      { windowsHide: true },
    );
    const silentProbe = JSON.parse(silentProbeJson) as {
      streams?: Array<{ codec_type?: string }>;
      format?: { duration?: string };
    };
    assert.equal(
      silentProbe.streams?.some((s) => s.codec_type === "audio"),
      false,
      "Expected silent cutout MP4 to have zero audio streams",
    );
    const silentDur = Number(silentProbe.format?.duration ?? 0);
    assert.ok(silentDur >= 3.2 && silentDur <= 3.6, `Expected ~3.4s silent cutout, got ${silentDur}s`);

    const sampleBottomRight = async (sec: number, tag: string) => {
      const framePath = join(dir, `${tag}.png`);
      await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        ["-nostdin", "-v", "error", "-y", "-ss", sec.toFixed(2), "-i", silentPath, "-frames:v", "1", framePath],
        { windowsHide: true },
      );
      const { data, info } = await sharp(framePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const off = (Math.floor(info.height * 0.85) * info.width + Math.floor(info.width * 0.76)) * info.channels;
      return { r: data[off]!, g: data[off + 1]!, b: data[off + 2]! };
    };

    const duringReaction = await sampleBottomRight(0.6, "during-reaction");
    assert.ok(
      duringReaction.r > 180 && duringReaction.r > duringReaction.b + 100,
      `Expected orange-red reaction cutout in bottom-right at t=0.6s, got ${JSON.stringify(duringReaction)}`,
    );

    const afterSplit = await sampleBottomRight(2.4, "after-split");
    assert.ok(
      afterSplit.r < 60 && afterSplit.b > 40,
      `Expected cutout to vanish cleanly at splitSec=1.5s leaving navy demo at t=2.4s, got ${JSON.stringify(afterSplit)}`,
    );

    // 4) Music-only output (masterAudioBuffer: null, musicAudioBuffer: musicMp3) loops short 2.0s music cleanly across 3.4s
    const musicOut = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: reactionGreen,
      backgroundSegments: [{ buffer: demoBg, kind: "video", extension: "mp4" }],
      splitSec: 1.5,
      layout: "bottom_left_fixed",
      cutoutOutline: false,
      cutoutEndsAtSplit: true,
      cutoutWidthRatio: 0.48,
      masterAudioBuffer: null,
      musicAudioBuffer: musicMp3,
      musicVolume: 0.85,
      totalDurationSec: 3.4,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });

    const musicPath = join(dir, "music-cutout.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(musicPath, musicOut));
    const { stdout: musicProbeJson } = await execFileAsync(
      process.env.FFPROBE_PATH || "ffprobe",
      ["-v", "error", "-show_entries", "stream=codec_type,codec_name:format=duration", "-of", "json", musicPath],
      { windowsHide: true },
    );
    const musicProbe = JSON.parse(musicProbeJson) as {
      streams?: Array<{ codec_type?: string; codec_name?: string }>;
      format?: { duration?: string };
    };
    const audioStream = musicProbe.streams?.find((s) => s.codec_type === "audio");
    assert.ok(audioStream && audioStream.codec_name === "aac", "Expected AAC audio stream on music-backed silent cutout");
    const musicDur = Number(musicProbe.format?.duration ?? 0);
    assert.ok(musicDur >= 3.2 && musicDur <= 3.6, `Expected ~3.4s music-backed cutout, got ${musicDur}s`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("composeSeamlessTalkAndDemo demoAudioMode='original' preserves trimmed demo's real audio at 1x between Hook and Outro (and handles silent demos)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-orig-demo-audio-"));
  try {
    const hookClip = await makeSyntheticMp4(dir, "hook.mp4", "0xdc2626", "360x640", 1.4);
    const outroClip = await makeSyntheticMp4(dir, "outro.mp4", "0xeab308", "360x640", 1.4);
    const hookAudio = await makeSyntheticMp3(dir, "hook.mp3", 1.2);
    const outroAudio = await makeSyntheticMp3(dir, "outro.mp3", 1.2);

    // Build a 3.0s blue demo clip WITH its own loud 880Hz audio track
    const demoWithAudioPath = join(dir, "demo-with-audio.mp4");
    await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x1d4ed8:s=360x640:r=25:d=3.00",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=880:duration=3.00",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "ultrafast",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        demoWithAudioPath,
      ],
      { windowsHide: true },
    );
    const demoWithAudioBuf = await readFile(demoWithAudioPath);

    // Trim middle demo to [0.5s .. 2.5s] = 2.0s at 1.0x speed -> total expected: 1.2 + 2.0 + 1.2 = 4.4s
    const stitched = await composeSeamlessTalkAndDemo({
      demoAudioMode: "original",
      hookVideoBuffer: hookClip,
      hookDurationSec: 1.2,
      hookAudioBuffer: hookAudio,
      demoSegments: [
        {
          buffer: demoWithAudioBuf,
          kind: "video",
          extension: "mp4",
          trimStartSec: 0.5,
          trimEndSec: 2.5,
        },
      ],
      demoDurationSec: 10,
      outroVideoBuffer: outroClip,
      outroDurationSec: 1.2,
      outroAudioBuffer: outroAudio,
      outroWords: [{ word: "Try", start: 0.1, end: 0.4 }, { word: "now", start: 0.5, end: 0.9 }],
      totalDurationSec: 90,
      aspectRatio: "9:16",
      words: [{ word: "Wait", start: 0.1, end: 0.5 }],
      burnCaptions: true,
      captionStyle: "clean",
    });

    const outPath = join(dir, "sandwich-orig-audio.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(outPath, stitched));

    // 1) Verify duration ~4.4s (1.2s Hook + 2.0s trimmed Demo at 1x + 1.2s Outro) and AAC 48kHz stereo audio
    const { stdout: probeJson } = await execFileAsync(
      process.env.FFPROBE_PATH || "ffprobe",
      ["-v", "error", "-show_entries", "stream=codec_type,codec_name,sample_rate,channels:format=duration", "-of", "json", outPath],
      { windowsHide: true },
    );
    const probe = JSON.parse(probeJson) as {
      streams?: Array<{ codec_type?: string; codec_name?: string; sample_rate?: string; channels?: number }>;
      format?: { duration?: string };
    };
    const audioStream = probe.streams?.find((s) => s.codec_type === "audio");
    assert.ok(audioStream && audioStream.codec_name === "aac");
    assert.equal(audioStream.sample_rate, "48000");
    assert.equal(audioStream.channels, 2);
    const totalDur = Number(probe.format?.duration ?? 0);
    assert.ok(totalDur >= 4.2 && totalDur <= 4.7, `Expected ~4.4s stitched output, got ${totalDur}s`);

    // 2) Verify video segment colors: t=0.5s red Hook, t=2.2s blue Demo, t=3.8s yellow Outro
    const sampleCenter = async (sec: number, tag: string) => {
      const framePath = join(dir, `${tag}.png`);
      await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        ["-nostdin", "-v", "error", "-y", "-ss", sec.toFixed(2), "-i", outPath, "-frames:v", "1", framePath],
        { windowsHide: true },
      );
      const { data, info } = await sharp(framePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const off = (Math.floor(info.height * 0.25) * info.width + Math.floor(info.width * 0.5)) * info.channels;
      return { r: data[off]!, g: data[off + 1]!, b: data[off + 2]! };
    };
    const hookRgb = await sampleCenter(0.5, "hook");
    assert.ok(hookRgb.r > 180 && hookRgb.b < 80, `Expected red Hook at 0.5s, got ${JSON.stringify(hookRgb)}`);
    const demoRgb = await sampleCenter(2.2, "demo");
    assert.ok(demoRgb.b > 160 && demoRgb.r < 80, `Expected blue Demo at 2.2s, got ${JSON.stringify(demoRgb)}`);
    const outroRgb = await sampleCenter(3.8, "outro");
    assert.ok(outroRgb.r > 180 && outroRgb.g > 150 && outroRgb.b < 80, `Expected yellow Outro at 3.8s, got ${JSON.stringify(outroRgb)}`);

    // 3) Verify demo's original audio is genuinely audible (not muted!) during t=1.5s..2.9s
    const { stderr: volStderr } = await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      ["-nostdin", "-y", "-ss", "1.50", "-t", "1.40", "-i", outPath, "-af", "volumedetect", "-f", "null", "-"],
      { windowsHide: true },
    );
    const meanMatch = volStderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
    assert.ok(meanMatch, `Expected volumedetect output, got: ${volStderr}`);
    const meanDb = Number(meanMatch[1]);
    assert.ok(meanDb > -30, `Expected audible original demo audio (> -30 dB), got ${meanDb} dB`);

    // 4) Silent demo video (no audio track) + static image still stitches cleanly without FFmpeg failure
    const silentDemoClip = await makeSyntheticMp4(dir, "silent-demo.mp4", "0x15803d", "360x640", 1.0);
    const slidePng = await sharp({
      create: { width: 360, height: 640, channels: 3, background: { r: 30, g: 41, b: 59 } },
    })
      .png()
      .toBuffer();
    const silentStitched = await composeSeamlessTalkAndDemo({
      demoAudioMode: "original",
      hookVideoBuffer: hookClip,
      hookDurationSec: 1.2,
      hookAudioBuffer: hookAudio,
      demoSegments: [
        { buffer: silentDemoClip, kind: "video", extension: "mp4" },
        { buffer: slidePng, kind: "image", extension: "png", durationSeconds: 1.0 },
      ],
      demoDurationSec: 10,
      totalDurationSec: 90,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });
    const silentDur = readMp4DurationSeconds(silentStitched);
    assert.ok(silentDur >= 2.9 && silentDur <= 3.5, `Expected ~3.2s talk_demo with silent demo + slide, got ${silentDur}s`);

    // 5) Explicit user playbackSpeed: 2 on original-audio 3.0s demo compresses to 1.5s with audible pitch-preserving atempo=2.0
    const spedOrigStitched = await composeSeamlessTalkAndDemo({
      demoAudioMode: "original",
      hookVideoBuffer: hookClip,
      hookDurationSec: 1.2,
      hookAudioBuffer: hookAudio,
      demoSegments: [
        {
          buffer: demoWithAudioBuf,
          kind: "video",
          extension: "mp4",
          playbackSpeed: 2,
        },
      ],
      demoDurationSec: 10,
      outroVideoBuffer: outroClip,
      outroDurationSec: 1.2,
      outroAudioBuffer: outroAudio,
      totalDurationSec: 90,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });
    const spedOrigPath = join(dir, "sandwich-orig-audio-2x.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(spedOrigPath, spedOrigStitched));
    const spedOrigDur = readMp4DurationSeconds(spedOrigStitched);
    assert.ok(spedOrigDur >= 3.6 && spedOrigDur <= 4.2, `Expected ~3.9s (1.2 + 1.5 at 2x + 1.2), got ${spedOrigDur}s`);
    const { stderr: spedVolStderr } = await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      ["-nostdin", "-y", "-ss", "1.40", "-t", "1.00", "-i", spedOrigPath, "-af", "volumedetect", "-f", "null", "-"],
      { windowsHide: true },
    );
    const spedMeanMatch = spedVolStderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
    assert.ok(spedMeanMatch && Number(spedMeanMatch[1]) > -30, `Expected audible 2x original demo audio, got: ${spedVolStderr}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("composeCutoutAvatarExplainer supports optional keepBackgroundAudio in both Talking Cutout (mixed under voice) and Silent reaction Cutout (solo demo sound + 2x atempo)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-cutout-demo-audio-test-"));
  try {
    const avatarGreen = await makeSyntheticMp4(
      dir,
      "avatar-green.mp4",
      "0x1ef60c",
      "270x360",
      2.2,
      "drawbox=x=95:y=90:w=80:h=250:color=0xd8a080:t=fill",
    );
    const demoWithAudioPath = join(dir, "cutout-demo-audio.mp4");
    await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x1e3a8a:s=360x640:r=25:d=4.00",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=660:duration=4.00",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "ultrafast",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        demoWithAudioPath,
      ],
      { windowsHide: true },
    );
    const demoWithAudioBuf = await readFile(demoWithAudioPath);
    const masterAudio = await makeSyntheticMp3(dir, "voice.mp3", 2.0);

    // 1) Talking Cutout + keepBackgroundAudio mixes presenter voice + background demo audio cleanly
    const mixedBuf = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: avatarGreen,
      backgroundSegments: [{ buffer: demoWithAudioBuf, kind: "video", extension: "mp4" }],
      splitSec: 0,
      layout: "bottom_right_fixed",
      masterAudioBuffer: masterAudio,
      keepBackgroundAudio: true,
      totalDurationSec: 2.0,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });
    const mixedPath = join(dir, "cutout-mixed.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(mixedPath, mixedBuf));
    const mixedDur = readMp4DurationSeconds(mixedBuf);
    assert.ok(mixedDur >= 1.8 && mixedDur <= 2.3, `Expected ~2.0s mixed cutout, got ${mixedDur}s`);
    const { stderr: mixedVol } = await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      ["-nostdin", "-y", "-i", mixedPath, "-af", "volumedetect", "-f", "null", "-"],
      { windowsHide: true },
    );
    const mixedDbMatch = mixedVol.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
    assert.ok(mixedDbMatch && Number(mixedDbMatch[1]) > -30, `Expected audible mixed audio, got ${mixedVol}`);

    // 2) Silent reaction Cutout + keepBackgroundAudio + playbackSpeed: 2 uses demo's own sound via atempo=2.0
    const silentDemoAudioBuf = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: avatarGreen,
      backgroundSegments: [{ buffer: demoWithAudioBuf, kind: "video", extension: "mp4", playbackSpeed: 2 }],
      splitSec: 1.0,
      layout: "bottom_right_fixed",
      cutoutEndsAtSplit: true,
      masterAudioBuffer: null,
      musicAudioBuffer: null,
      keepBackgroundAudio: true,
      totalDurationSec: 2.0,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });
    const silentDemoAudioPath = join(dir, "cutout-silent-demo-sound.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(silentDemoAudioPath, silentDemoAudioBuf));
    const { stderr: soloVol } = await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      ["-nostdin", "-y", "-i", silentDemoAudioPath, "-af", "volumedetect", "-f", "null", "-"],
      { windowsHide: true },
    );
    const soloDbMatch = soloVol.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
    assert.ok(soloDbMatch && Number(soloDbMatch[1]) > -30, `Expected audible solo demo audio in silent cutout, got ${soloVol}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("composeSeamlessTalkAndDemo stitches ReAPI native-audio Hook + trimmed original-audio Demo + native-audio Outro with omitted external audio buffers", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-reapi-orig-stitch-test-"));
  try {
    const makeVideoWithTone = async (name: string, color: string, freqHz: number, durSec: number) => {
      const out = join(dir, name);
      await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        [
          "-nostdin",
          "-v",
          "error",
          "-y",
          "-f",
          "lavfi",
          "-i",
          `color=c=${color}:s=360x640:r=25:d=${durSec.toFixed(2)}`,
          "-f",
          "lavfi",
          "-i",
          `sine=frequency=${freqHz}:duration=${durSec.toFixed(2)}`,
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-preset",
          "ultrafast",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          out,
        ],
        { windowsHide: true },
      );
      return readFile(out);
    };

    const reapiHookClip = await makeVideoWithTone("reapi-hook.mp4", "0xcc3333", 440, 1.4);
    const demoOrigClip = await makeVideoWithTone("demo-orig.mp4", "0x2255cc", 660, 3.0);
    const reapiOutroClip = await makeVideoWithTone("reapi-outro.mp4", "0xddaa22", 520, 1.2);

    // Omitting hookAudioBuffer & outroAudioBuffer uses each ReAPI clip's native audio stream!
    // Demo trimmed 0.5..2.0 (1.5s) at 1.5x -> 1.0s => total ~3.6s (1.4 + 1.0 + 1.2)
    const stitched = await composeSeamlessTalkAndDemo({
      demoAudioMode: "original",
      hookVideoBuffer: reapiHookClip,
      hookDurationSec: 1.4,
      demoSegments: [
        {
          buffer: demoOrigClip,
          kind: "video",
          extension: "mp4",
          trimStartSec: 0.5,
          trimEndSec: 2.0,
          playbackSpeed: 1.5,
        },
      ],
      demoDurationSec: 10,
      outroVideoBuffer: reapiOutroClip,
      outroDurationSec: 1.2,
      totalDurationSec: 90,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });

    const outPath = join(dir, "reapi-sandwich.mp4");
    await import("node:fs/promises").then((fs) => fs.writeFile(outPath, stitched));
    const totalDur = readMp4DurationSeconds(stitched);
    assert.ok(totalDur >= 3.3 && totalDur <= 3.9, `Expected ~3.6s ReAPI stitched sandwich, got ${totalDur}s`);

    // Verify all 3 segments carry audible sound (> -30 dB)
    for (const [label, startSec, spanSec] of [
      ["hook", "0.20", "0.90"],
      ["demo", "1.60", "0.60"],
      ["outro", "2.60", "0.80"],
    ] as const) {
      const { stderr } = await execFileAsync(
        process.env.FFMPEG_PATH || "ffmpeg",
        ["-nostdin", "-y", "-ss", startSec, "-t", spanSec, "-i", outPath, "-af", "volumedetect", "-f", "null", "-"],
        { windowsHide: true },
      );
      const match = stderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
      assert.ok(match && Number(match[1]) > -30, `Expected audible ${label} segment, got: ${stderr}`);
    }

    // Silent video-only hook clip with omitted hookAudioBuffer still succeeds via anullsrc fallback
    const silentHookClip = await makeSyntheticMp4(dir, "silent-hook.mp4", "0x333333", "360x640", 1.2);
    const silentFallbackOut = await composeSeamlessTalkAndDemo({
      demoAudioMode: "original",
      hookVideoBuffer: silentHookClip,
      hookDurationSec: 1.2,
      demoSegments: [{ buffer: demoOrigClip, kind: "video", extension: "mp4", trimStartSec: 0, trimEndSec: 1.2 }],
      demoDurationSec: 10,
      totalDurationSec: 90,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });
    const fallbackDur = readMp4DurationSeconds(silentFallbackOut);
    assert.ok(fallbackDur >= 2.1 && fallbackDur <= 2.7, `Expected ~2.4s fallback talk_demo, got ${fallbackDur}s`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Cutout green-screen validation blocks opaque-box fallback, normalizes PNG, and loops Silent Reaction when staying on screen", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ugc-cutout-gs-guard-"));
  try {
    // 1) Image green-screen check passes clean #00FF00 corners and rejects dark room corners
    const validGreenJpg = await sharp({
      create: { width: 120, height: 160, channels: 3, background: { r: 0, g: 255, b: 0 } },
    })
      .jpeg({ quality: 88 })
      .toBuffer();
    const validCheck = await inspectGreenScreenImageBuffer(validGreenJpg);
    assert.equal(validCheck.valid, true);
    assert.equal(validCheck.greenCorners, 4);
    const pngOut = await normalizeCutoutPortraitToPng(validGreenJpg);
    assert.equal(pngOut[0], 0x89);
    assert.equal(pngOut[1], 0x50);

    const darkRoomJpg = await sharp({
      create: { width: 120, height: 160, channels: 3, background: { r: 28, g: 30, b: 36 } },
    })
      .jpeg()
      .toBuffer();
    const badCheck = await inspectGreenScreenImageBuffer(darkRoomJpg);
    assert.equal(badCheck.valid, false);
    assert.equal(badCheck.greenCorners, 0);

    // 2) composeCutoutAvatarExplainer rejects non-green avatar video instead of pasting an opaque box
    const badAvatarVideo = await makeSyntheticMp4(dir, "dark-room-avatar.mp4", "0x24262b", "240x320", 1.5);
    const bgVideo = await makeSyntheticMp4(dir, "bg-demo.mp4", "0x2244aa", "360x640", 3.0);
    await assert.rejects(
      () =>
        composeCutoutAvatarExplainer({
          avatarGreenVideoBuffer: badAvatarVideo,
          backgroundSegments: [{ buffer: bgVideo, kind: "video", extension: "mp4" }],
          splitSec: 1.5,
          layout: "bottom_right_fixed",
          cutoutEndsAtSplit: true,
          masterAudioBuffer: null,
          totalDurationSec: 3.0,
          aspectRatio: "9:16",
          words: [],
          burnCaptions: false,
        }),
      /did not preserve a clean green screen/i,
    );

    // 3) Silent Reaction with cutoutEndsAtSplit: false loops short green clip smoothly over full demo
    const shortGreenAvatar = await makeSyntheticMp4(dir, "short-green.mp4", "0x1ef60c", "240x320", 1.0);
    const loopedBuf = await composeCutoutAvatarExplainer({
      avatarGreenVideoBuffer: shortGreenAvatar,
      backgroundSegments: [{ buffer: bgVideo, kind: "video", extension: "mp4" }],
      splitSec: 1.0,
      layout: "bottom_right_fixed",
      cutoutEndsAtSplit: false,
      masterAudioBuffer: null,
      totalDurationSec: 2.6,
      aspectRatio: "9:16",
      words: [],
      burnCaptions: false,
    });
    const loopedDur = readMp4DurationSeconds(loopedBuf);
    assert.ok(loopedDur >= 2.4 && loopedDur <= 2.9, `Expected ~2.6s looped silent cutout, got ${loopedDur}s`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
