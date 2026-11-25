import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import sharp from "sharp";
import ffmpegPath from "ffmpeg-static";

const root = process.cwd();

const customTempDir = path.join(os.tmpdir(), "remotion-temp-cutout");
if (fs.existsSync(customTempDir)) {
  try {
    fs.rmSync(customTempDir, { recursive: true, force: true });
  } catch {}
}
fs.mkdirSync(customTempDir, { recursive: true });
process.env.TEMP = customTempDir;
process.env.TMP = customTempDir;
process.env.TMPDIR = customTempDir;

const outputDir = path.resolve(root, "output/remotion-review");
const publicCoverDir = path.resolve(root, "public/explore/covers");

if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
if (!fs.existsSync(publicCoverDir)) fs.mkdirSync(publicCoverDir, { recursive: true });

// OneDrive can transiently lock files for the copyfile syscall; read/write avoids it.
function copyFileSafe(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, fs.readFileSync(src));
}

function buildMinimalPublicDir() {
  const minimalPublic = path.join(customTempDir, "minimal-public");
  const requiredFiles = [
    "fonts/instrument-serif-latin-400-italic.woff2",
    "fonts/jetbrains-mono-700.woff2",
    "explore/covers/sources/custom-cursor.png",
  ];
  for (let i = 0; i < 180; i++) {
    requiredFiles.push(
      `explore/covers/sources/cutout/presenter/frame_${String(i).padStart(3, "0")}.webp`
    );
  }
  const demoDir = path.resolve(root, "remotion/public/explore/covers/sources/cutout/demo");
  if (!fs.existsSync(demoDir)) {
    throw new Error(`Missing extracted DEMO.mp4 frames directory: ${demoDir}`);
  }
  const demoFrames = fs
    .readdirSync(demoDir)
    .filter((f) => /^frame_\d+\.webp$/i.test(f))
    .sort();
  if (demoFrames.length === 0) {
    throw new Error(`No extracted frame_*.webp files found in: ${demoDir}`);
  }
  for (const frameFile of demoFrames) {
    requiredFiles.push(`explore/covers/sources/cutout/demo/${frameFile}`);
  }
  for (const rel of requiredFiles) {
    const src = path.resolve(root, "remotion/public", rel);
    const dest = path.join(minimalPublic, rel);
    copyFileSafe(src, dest);
  }
  return minimalPublic;
}

async function main() {
  try {
    console.log("=== Step 1: Bundling Remotion composition (CutoutExplainerPromo) ===");
    const minimalPublicDir = buildMinimalPublicDir();
    const bundleLocation = await bundle({
      entryPoint: path.resolve(root, "remotion/index.tsx"),
      publicDir: minimalPublicDir,
    });
    console.log("Bundle created at:", bundleLocation);

    const composition = await selectComposition({
      serveUrl: bundleLocation,
      id: "CutoutExplainerPromo",
      port: 3486,
      timeoutInMilliseconds: 60000,
    });
    console.log(
      "Composition selected:",
      composition.id,
      `${composition.width}x${composition.height}`,
      `${composition.durationInFrames} frames @ ${composition.fps}fps (${(
        composition.durationInFrames / composition.fps
      ).toFixed(2)}s)`
    );

    // 12 milestones across the 180-frame (6.00s @ 30fps) 5-beat choreography
    const milestones = [
      { frame: 0, name: "cutout-000-opening.png" },
      { frame: 22, name: "cutout-022-sankey-roll.png" },
      { frame: 44, name: "cutout-044-corner-hop-hover.png" },
      { frame: 50, name: "cutout-050-corner-hop-click.png" },
      { frame: 56, name: "cutout-056-mid-hop-swipe.png" },
      { frame: 70, name: "cutout-070-dark-mobile-settled.png" },
      { frame: 86, name: "cutout-086-matrix-hop-back.png" },
      { frame: 100, name: "cutout-100-matrix-settled.png" },
      { frame: 118, name: "cutout-118-dual-split.png" },
      { frame: 132, name: "cutout-132-finale-push.png" },
      { frame: 148, name: "cutout-148-finale-reveal.png" },
      { frame: 170, name: "cutout-170-finale-hold.png" },
    ];

    console.log("\n=== Step 2: Rendering 12 Milestone Stills ===");
    for (const m of milestones) {
      const outPath = path.join(outputDir, m.name);
      await renderStill({
        composition,
        serveUrl: bundleLocation,
        output: outPath,
        frame: m.frame,
        imageFormat: "png",
        port: 3486,
        timeoutInMilliseconds: 60000,
      });
      console.log(`Rendered frame ${m.frame.toString().padStart(3, "0")} -> ${m.name}`);
    }

    console.log("\n=== Step 3: Building 12-Panel Contact Sheet (4x3 Grid, 2560x1080) ===");
    const tileWidth = 640;
    const tileHeight = 360;
    const cols = 4;
    const rows = 3;
    const sheetWidth = tileWidth * cols; // 2560
    const sheetHeight = tileHeight * rows; // 1080

    const composites = [];
    for (let i = 0; i < milestones.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const left = col * tileWidth;
      const top = row * tileHeight;

      const imgBuffer = await sharp(path.join(outputDir, milestones[i].name))
        .resize(tileWidth, tileHeight)
        .toBuffer();

      composites.push({
        input: imgBuffer,
        left,
        top,
      });
    }

    const contactSheetPath = path.join(outputDir, "cutout-explainer-promo-contact-sheet.png");
    await sharp({
      create: {
        width: sheetWidth,
        height: sheetHeight,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      },
    })
      .composite(composites)
      .png()
      .toFile(contactSheetPath);
    console.log("Saved contact sheet ->", contactSheetPath);

    if (process.env.CUTOUT_STILLS_ONLY === "1") {
      console.log("CUTOUT_STILLS_ONLY=1 -> skipping MP4/WebP render.");
      return;
    }

    console.log("\n=== Step 4: Rendering Full MP4 Video (180 frames @ 30fps = 6.00s, 1920x1080) ===");
    const tempMp4Path = path.join(customTempDir, "cutout-explainer-promo-1080.mp4");
    await renderMedia({
      composition,
      serveUrl: bundleLocation,
      codec: "h264",
      outputLocation: tempMp4Path,
      pixelFormat: "yuv420p",
      crf: 18,
      muted: true,
      concurrency: 4,
      port: 3487,
      timeoutInMilliseconds: 180000,
      onProgress: ({ progress }) => {
        const pct = Math.round(progress * 100);
        if (pct % 20 === 0) {
          process.stdout.write(`\rRendering MP4: ${pct}%`);
        }
      },
    });
    console.log("\nMaster 1080p MP4 rendered.");

    console.log(
      "\n=== Step 5: Packaging Content-Hashed 768x432 Explore Cover & Pixel-Exact Frame-0 Poster ==="
    );
    const ffmpegBin = ffmpegPath || "ffmpeg";
    const temp768Mp4 = path.join(customTempDir, "cutout-explainer-promo-768.mp4");

    const encode768 = (crfValue) => {
      execFileSync(
        ffmpegBin,
        [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-i",
          tempMp4Path,
          "-vf",
          "scale=768:432:flags=lanczos",
          "-an",
          "-c:v",
          "libx264",
          "-preset",
          "slow",
          "-crf",
          String(crfValue),
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          temp768Mp4,
        ],
        { stdio: "inherit" }
      );
      return fs.readFileSync(temp768Mp4);
    };

    let chosenCrf = 23;
    let mp4768Bytes = encode768(chosenCrf);
    if (mp4768Bytes.length > 450 * 1024) {
      chosenCrf = 25;
      mp4768Bytes = encode768(chosenCrf);
    }
    if (mp4768Bytes.length > 450 * 1024) {
      chosenCrf = 27;
      mp4768Bytes = encode768(chosenCrf);
    }
    if (mp4768Bytes.length > 450 * 1024) {
      chosenCrf = 28;
      mp4768Bytes = encode768(chosenCrf);
    }

    // Remove any previous hashed cutout-explainer-promo artifacts before writing new hash
    for (const existing of fs.readdirSync(publicCoverDir)) {
      if (
        /^cutout-explainer-promo-[a-f0-9]{12}\.mp4$/i.test(existing) ||
        /^cutout-explainer-promo-opening-[a-f0-9]{12}\.webp$/i.test(existing)
      ) {
        fs.rmSync(path.join(publicCoverDir, existing), { force: true });
      }
    }

    const mp4Digest = createHash("sha256").update(mp4768Bytes).digest("hex").slice(0, 12);
    const hashedMp4Name = `cutout-explainer-promo-${mp4Digest}.mp4`;
    const hashedMp4Path = path.join(publicCoverDir, hashedMp4Name);
    fs.writeFileSync(hashedMp4Path, mp4768Bytes);

    // Extract Frame 0 from the exact packaged 768x432 MP4 and encode lossless WebP
    const frame0Png = execFileSync(
      ffmpegBin,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        hashedMp4Path,
        "-frames:v",
        "1",
        "-f",
        "image2pipe",
        "-c:v",
        "png",
        "pipe:1",
      ],
      { maxBuffer: 12e6 }
    );
    const losslessWebpBytes = await sharp(frame0Png)
      .webp({ lossless: true, effort: 6 })
      .toBuffer();
    const webpDigest = createHash("sha256").update(losslessWebpBytes).digest("hex").slice(0, 12);
    const hashedWebpName = `cutout-explainer-promo-opening-${webpDigest}.webp`;
    const hashedWebpPath = path.join(publicCoverDir, hashedWebpName);
    fs.writeFileSync(hashedWebpPath, losslessWebpBytes);

    // Byte-exact RGB equality verification between packaged MP4 Frame 0 and lossless WebP poster
    const mp4Rgb = await sharp(frame0Png).removeAlpha().raw().toBuffer();
    const webpRgb = await sharp(hashedWebpPath).removeAlpha().raw().toBuffer();
    const byteExact = mp4Rgb.length === webpRgb.length && mp4Rgb.equals(webpRgb);
    if (!byteExact) {
      throw new Error("Frame-0 RGB mismatch between packaged MP4 and lossless WebP poster!");
    }

    // Extract 4x3 verification contact sheet directly from the final packaged 768x432 MP4
    const packagedContactSheet = path.join(
      outputDir,
      "cutout-explainer-promo-packaged-contact-sheet.png"
    );
    execFileSync(
      ffmpegBin,
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        hashedMp4Path,
        "-vf",
        "select='eq(n,0)+eq(n,22)+eq(n,44)+eq(n,50)+eq(n,56)+eq(n,70)+eq(n,86)+eq(n,100)+eq(n,118)+eq(n,132)+eq(n,148)+eq(n,170)',scale=640:360:flags=lanczos,tile=4x3",
        "-vsync",
        "vfr",
        "-frames:v",
        "1",
        packagedContactSheet,
      ],
      { stdio: "inherit" }
    );

    console.log(
      `Hashed 768x432 Cover MP4 (CRF ${chosenCrf}): /explore/covers/${hashedMp4Name} (${mp4768Bytes.length} bytes)`
    );
    console.log(
      `Hashed Frame-0 Opening WebP: /explore/covers/${hashedWebpName} (${losslessWebpBytes.length} bytes)`
    );
    console.log(`Frame-0 RGB Byte-Exact Match: ${byteExact ? "PASS" : "FAIL"} (${mp4Rgb.length} bytes)`);
    console.log(`Packaged MP4 Contact Sheet: ${packagedContactSheet}`);
  } finally {
    try {
      fs.rmSync(customTempDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error("Render failed:", err);
  process.exit(1);
});
