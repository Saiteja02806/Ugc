import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import sharp from "sharp";

import {
  parseExploreFinishDraft,
  resolveImageOverlayBox,
  hasExploreVisualComposition,
} from "./explore-finishing-contract.js";
import { composeExploreVideo } from "./explore-video-composition.js";
import { runMediaCommand } from "../subtitles/media.js";

const tools = {
  ffmpeg: process.env.FFMPEG_PATH || "ffmpeg",
  ffprobe: process.env.FFPROBE_PATH || "ffprobe",
};

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function makeTestVideo(outPath: string, color: string, width: number, height: number, seconds: number, freq = 440) {
  await runMediaCommand(tools.ffmpeg, [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    "-f", "lavfi", "-i", `color=c=${color}:s=${width}x${height}:r=30:d=${seconds}`,
    "-f", "lavfi", "-i", `sine=frequency=${freq}:sample_rate=48000:duration=${seconds}`,
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-ar", "48000", "-ac", "2",
    outPath,
  ]);
}

async function makeSolidPng(outPath: string, width: number, height: number, r: number, g: number, b: number) {
  await sharp({ create: { width, height, channels: 3, background: { r, g, b } } }).png().toFile(outPath);
}

async function sampleFrameRgb(videoPath: string, atSeconds: number, x: number, y: number) {
  const framePath = `${videoPath}.sample-${Math.round(atSeconds * 1000)}.png`;
  await runMediaCommand(tools.ffmpeg, [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    "-ss", String(atSeconds),
    "-i", videoPath,
    "-frames:v", "1",
    framePath,
  ]);
  const { data, info } = await sharp(framePath).raw().toBuffer({ resolveWithObject: true });
  const offset = (Math.min(info.height - 1, Math.max(0, y)) * info.width + Math.min(info.width - 1, Math.max(0, x))) * info.channels;
  return { r: data[offset], g: data[offset + 1], b: data[offset + 2] };
}

test("parseExploreFinishDraft preserves legacy drafts verbatim and validates blocks and image overlays", () => {
  const legacy = parseExploreFinishDraft({
    version: 1,
    kind: "hook",
    sourceAssetId: uuid(1),
    demoAssetId: uuid(2),
    demoAudioAssetId: null,
    demoAudioPlayback: "once",
    backgroundAssetId: null,
    backgroundPlayback: "once",
    subtitles: null,
  });
  assert.equal(Object.hasOwn(legacy, "blocks"), false);
  assert.equal(Object.hasOwn(legacy, "imageOverlays"), false);
  assert.equal(hasExploreVisualComposition(legacy), false);

  const visual = parseExploreFinishDraft({
    ...legacy,
    blocks: [
      { kind: "opening" },
      { kind: "image", assetId: uuid(3), durationMs: 3000, motion: "zoom_in" },
      { kind: "demo" },
      { kind: "video", assetId: uuid(4), muteOriginalAudio: true },
    ],
    imageOverlays: [
      { assetId: uuid(5), startMs: 500, endMs: 2500, placement: "top_center", widthFraction: 0.72 },
      { assetId: uuid(6), startMs: 3000, endMs: 5000, placement: "fullscreen_cutaway", widthFraction: 1, x: 0.5, y: 0.5, roundedCorners: false },
    ],
  });
  assert.equal(hasExploreVisualComposition(visual), true);
  assert.equal(visual.blocks?.length, 4);
  assert.equal(visual.imageOverlays?.length, 2);

  assert.throws(() => parseExploreFinishDraft({ ...legacy, demoAssetId: null, blocks: [{ kind: "opening" }, { kind: "demo" }] }), /Add a demo/);
  assert.throws(() => parseExploreFinishDraft({ ...legacy, blocks: [{ kind: "image", assetId: uuid(3), durationMs: 3000 }] }), /exactly one opening/);
  assert.throws(() => parseExploreFinishDraft({ ...legacy, blocks: [{ kind: "opening" }, { kind: "image", assetId: uuid(3), durationMs: 500 }] }), /1 and 15 seconds/);
  assert.throws(() => parseExploreFinishDraft({ ...legacy, imageOverlays: [{ assetId: uuid(5), startMs: 3000, endMs: 2000, placement: "center", widthFraction: 0.6 }] }), /start and end/);

  const centered = resolveImageOverlayBox({ placement: "center", widthFraction: 0.6 }, 360, 640, 200, 120);
  assert.deepEqual(centered, { left: 80, top: 260 });
  const full = resolveImageOverlayBox({ placement: "fullscreen_cutaway", widthFraction: 1 }, 360, 640, 360, 640);
  assert.deepEqual(full, { left: 0, top: 0 });
});

test("composeExploreVideo stitches mixed video + landscape smart-fit image block (zoom_in) + muted extra video and exact audioOnly speech timeline", async () => {
  const root = await mkdtemp(join(tmpdir(), "ugc-visual-blocks-"));
  try {
    const openingPath = join(root, "opening.mp4");
    const extraPath = join(root, "extra.mp4");
    const landscapeImgPath = join(root, "saas-shot.png");
    await makeTestVideo(openingPath, "0x102080", 360, 640, 2, 440);
    await makeTestVideo(extraPath, "0x108020", 360, 640, 2, 660);
    await makeSolidPng(landscapeImgPath, 640, 360, 230, 60, 40);

    const blocks = [
      { kind: "opening" as const },
      { kind: "image" as const, path: landscapeImgPath, durationMs: 2000, motion: "zoom_in" as const },
      { kind: "video" as const, path: extraPath, muteOriginalAudio: true },
    ];

    const composed = await composeExploreVideo({
      sourcePath: openingPath,
      timelineBlocks: blocks,
      workDir: join(root, "render-full"),
      tools,
    });

    assert.equal(composed.width, 360);
    assert.equal(composed.height, 640);
    assert.ok(Math.abs(composed.durationMs - 6000) <= 250, `Expected ~6000ms, got ${composed.durationMs}`);
    assert.deepEqual(composed.segments.map(s => s.kind), ["opening", "image", "video"]);
    assert.equal(composed.segments[1].hasOriginalAudio, false);
    assert.equal(composed.segments[2].hasOriginalAudio, false);

    // Mid-opening (0.8s) should be blue; mid-image block (3.0s) center should be bright red/orange; mid-extra video (5.0s) should be green.
    const cOpening = await sampleFrameRgb(composed.outputPath, 0.8, 180, 320);
    const cImage = await sampleFrameRgb(composed.outputPath, 3.0, 180, 320);
    const cExtra = await sampleFrameRgb(composed.outputPath, 5.0, 180, 320);
    assert.ok(cOpening.b > cOpening.r + 40, `Expected blue opening pixel, got ${JSON.stringify(cOpening)}`);
    assert.ok(cImage.r > cImage.b + 80, `Expected red/orange smart-fit image pixel, got ${JSON.stringify(cImage)}`);
    assert.ok(cExtra.g > cExtra.r + 40, `Expected green extra video pixel, got ${JSON.stringify(cExtra)}`);

    // Audio-only speech extraction matches exact 6.0s timeline without rendering video frames.
    const speech = await composeExploreVideo({
      sourcePath: openingPath,
      timelineBlocks: blocks,
      subtitleScope: { language: "en" },
      audioOnly: true,
      workDir: join(root, "render-speech"),
      tools,
    });
    assert.ok(Math.abs(speech.measuredDurationMs - 6000) <= 50);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("composeExploreVideo composites timed floating screenshot pop-up card and full-screen cutaway cleanly over continuous talking video", async () => {
  const root = await mkdtemp(join(tmpdir(), "ugc-image-overlays-"));
  try {
    const openingPath = join(root, "talking.mp4");
    const popupPath = join(root, "popup.png");
    const cutawayPath = join(root, "cutaway.png");
    await makeTestVideo(openingPath, "0x151520", 360, 640, 4, 440);
    await makeSolidPng(popupPath, 400, 240, 240, 210, 30); // bright yellow floating card
    await makeSolidPng(cutawayPath, 360, 640, 20, 190, 220); // bright cyan full-screen cutaway

    const composed = await composeExploreVideo({
      sourcePath: openingPath,
      imageOverlays: [
        { path: popupPath, startMs: 800, endMs: 2000, placement: "top_center", widthFraction: 0.7, roundedCorners: true },
        { path: cutawayPath, startMs: 2400, endMs: 3400, placement: "fullscreen_cutaway", widthFraction: 1 },
      ],
      workDir: join(root, "render-overlays"),
      tools,
    });

    assert.equal(composed.width, 360);
    assert.equal(composed.height, 640);
    assert.ok(Math.abs(composed.durationMs - 4000) <= 200);

    // At 0.3s (before popup): dark background everywhere.
    const beforeTop = await sampleFrameRgb(composed.outputPath, 0.3, 180, 150);
    assert.ok(beforeTop.r < 60 && beforeTop.g < 60, `Expected dark base before overlay, got ${JSON.stringify(beforeTop)}`);

    // At 1.4s (during top_center yellow popup): top-center is bright yellow, lower frame stays dark talking video!
    const duringTop = await sampleFrameRgb(composed.outputPath, 1.4, 180, 150);
    const duringBottom = await sampleFrameRgb(composed.outputPath, 1.4, 180, 560);
    assert.ok(duringTop.r > 180 && duringTop.g > 150, `Expected yellow popup card at top_center, got ${JSON.stringify(duringTop)}`);
    assert.ok(duringBottom.r < 60 && duringBottom.g < 60, `Expected talking video visible below popup card, got ${JSON.stringify(duringBottom)}`);

    // At 2.9s (during full-screen cyan cutaway): full frame is cyan (both top and bottom)!
    const cutawayBottom = await sampleFrameRgb(composed.outputPath, 2.9, 180, 560);
    assert.ok(cutawayBottom.b > 160 && cutawayBottom.g > 140, `Expected cyan full-screen cutaway, got ${JSON.stringify(cutawayBottom)}`);

    // At 3.7s (after cutaway): returns to dark talking video!
    const afterCutaway = await sampleFrameRgb(composed.outputPath, 3.7, 180, 320);
    assert.ok(afterCutaway.b < 70 && afterCutaway.g < 60, `Expected return to talking video after cutaway, got ${JSON.stringify(afterCutaway)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
