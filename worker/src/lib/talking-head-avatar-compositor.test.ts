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
  composeCutoutAvatarExplainer,
  composeSeamlessTalkAndDemo,
  computeCornerHopIntervalSec,
  computeDemoVideoSpeedFit,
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

test("computeDemoVideoSpeedFit and compositor speed-fit compress a 3.0s demo into a 1.5s slot at 2x instead of chopping off the ending", async () => {
  const fit30in15 = computeDemoVideoSpeedFit(30, 15);
  assert.equal(fit30in15.speedFactor, 2);
  assert.equal(fit30in15.trimmedAtCap, false);
  assert.equal(fit30in15.loops, false);

  const fit45in15 = computeDemoVideoSpeedFit(45, 15);
  assert.equal(fit45in15.speedFactor, 2);
  assert.equal(fit45in15.trimmedAtCap, true);

  const fit6in15 = computeDemoVideoSpeedFit(6, 15);
  assert.equal(fit6in15.speedFactor, 1);
  assert.equal(fit6in15.loops, true);

  // Build a 3.0s two-color demo video (red 0..1.5s, bright blue 1.5..3.0s) and verify the blue second half survives in a 1.5s slot!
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

    const output = await composeSeamlessTalkAndDemo({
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

    const outPath = join(dir, "out.mp4");
    const tailFramePath = join(dir, "tail.png");
    await import("node:fs/promises").then((fs) => fs.writeFile(outPath, output));
    await execFileAsync(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-ss",
        "2.2",
        "-i",
        outPath,
        "-frames:v",
        "1",
        tailFramePath,
      ],
      { windowsHide: true },
    );
    const { data, info } = await sharp(tailFramePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const midOffset = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels;
    const r = data[midOffset]!;
    const b = data[midOffset + 2]!;
    assert.ok(b > 180 && b > r + 100, `Expected 2x sped-up blue second half at t=2.2s, got rgb(${r}, ${data[midOffset + 1]}, ${b})`);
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

    // Verify omitting cutoutOutline defaults to true (white sticker outline enabled)
    const defaultOutline = await renderAndProbe(undefined, "outline-default");
    assert.ok(
      defaultOutline.leftBoundaryStrip.some(isBrightWhite),
      `Expected white sticker outline by default when cutoutOutline is omitted, got ${JSON.stringify(defaultOutline.leftBoundaryStrip)}`,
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
  assert.equal(resolveCutoutCaptionPlacement("bottom_center_fixed", 2, 10), "middle");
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
