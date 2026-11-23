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

// Clean up any leftover temp directory on D:/ from older scripts
if (fs.existsSync("D:/remotion-temp-aichar")) {
  try {
    fs.rmSync("D:/remotion-temp-aichar", { recursive: true, force: true });
  } catch {}
}

const customTempDir = path.join(os.tmpdir(), "remotion-temp-aichar");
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
const publicCharacterDir = path.resolve(root, "public/explore/characters");

if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
if (!fs.existsSync(publicCoverDir)) fs.mkdirSync(publicCoverDir, { recursive: true });
if (!fs.existsSync(publicCharacterDir)) fs.mkdirSync(publicCharacterDir, { recursive: true });

// OneDrive can transiently lock files for the copyfile syscall; read/write avoids it.
function copyFileSafe(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, fs.readFileSync(src));
}

function buildMinimalPublicDir() {
  const minimalPublic = path.join(customTempDir, "minimal-public");
  const requiredFiles = [
    "fonts/instrument-serif-latin-400-italic.woff2",
    "fonts/anton-latin-400-normal.woff2",
    "explore/covers/sources/custom-cursor.png",
    "explore/covers/sources/aichar-v8/aichar-v8-portrait.jpg",
    "explore/covers/sources/aichar-v8/aichar-v8-cast-hazel.jpg",
    "explore/covers/sources/aichar-v8/aichar-v8-cast-flight.jpg",
    "explore/covers/sources/aichar-v8/aichar-v8-cast-buns.jpg",
    "explore/covers/sources/aichar-v8/aichar-v8-sheet-white-studio.jpg",
  ];
  for (const rel of requiredFiles) {
    const src = path.resolve(root, "remotion/public", rel);
    const dest = path.join(minimalPublic, rel);
    copyFileSafe(src, dest);
  }
  return minimalPublic;
}

async function main() {
  try {
    console.log("=== Step 1: Bundling Remotion composition (AICharacterPromo) ===");
    const minimalPublicDir = buildMinimalPublicDir();
    const bundleLocation = await bundle({
      entryPoint: path.resolve(root, "remotion/index.tsx"),
      publicDir: minimalPublicDir,
    });
    console.log("Bundle created at:", bundleLocation);

    const composition = await selectComposition({
      serveUrl: bundleLocation,
      id: "AICharacterPromo",
      port: 3482,
      timeoutInMilliseconds: 60000,
    });
    console.log(
      "Composition selected:",
      composition.id,
      `${composition.width}x${composition.height}`,
      `${composition.durationInFrames} frames @ ${composition.fps}fps (${(composition.durationInFrames / composition.fps).toFixed(2)}s)`
    );

    // 12 milestones across the 360-frame (12.00s @ 30fps) flagship 4-act workflow demonstration
    const milestones = [
      { frame: 0, name: "aichar-034-type-extreme-3d-pick.png" },
      { frame: 40, name: "aichar-050-type-docks-to-stack.png" },
      { frame: 50, name: "aichar-090-scene-studio-wall-male25.png" },
      { frame: 66, name: "aichar-138-heritage-middle-eastern-olive.png" },
      { frame: 84, name: "aichar-186-face-chiseled-round-eyes.png" },
      { frame: 126, name: "aichar-226-hair-curls-3d-pick.png" },
      { frame: 160, name: "aichar-242-hair-black-platinum.png" },
      { frame: 186, name: "aichar-286-outfit-crew-tee-black-half.png" },
      { frame: 224, name: "aichar-312-generate-traits-orbit.png" },
      { frame: 273, name: "aichar-330-generate-3d-click.png" },
      { frame: 294, name: "aichar-372-finale-reveal.png" },
      { frame: 342, name: "aichar-430-finale-hold.png" },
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
        port: 3482,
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

    const contactSheetPath = path.join(outputDir, "ai-character-promo-contact-sheet.png");
    const publicContactSheetPath = path.join(publicCoverDir, "ai-character-promo-contact-sheet.png");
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
    copyFileSafe(contactSheetPath, publicContactSheetPath);
    console.log("Saved contact sheet ->", contactSheetPath);

    const brainDir =
      "C:/Users/chund/.gemini/antigravity/brain/74aab207-038e-4700-89cb-5c3f87afd0e1";
    if (fs.existsSync(brainDir)) {
      copyFileSafe(contactSheetPath, path.join(brainDir, "ai-character-promo-contact-sheet.png"));
      console.log("Copied contact sheet to brain folder!");
    }

    if (process.env.AICHAR_STILLS_ONLY === "1") {
      console.log("AICHAR_STILLS_ONLY=1 -> skipping MP4/WebP render.");
      return;
    }

    console.log("\n=== Step 4: Rendering Full MP4 Video (360 frames @ 30fps = 12.00s, 1920x1080) ===");
    const mp4Path = path.join(publicCoverDir, "ai-character-promo-v1.mp4");
    const liveCharacterMp4Path = path.join(publicCharacterDir, "ai-character-create-yours-v5.mp4");
    const tempMp4Path = path.join(customTempDir, "ai-character-promo-v1.mp4");
    await renderMedia({
      composition,
      serveUrl: bundleLocation,
      codec: "h264",
      outputLocation: tempMp4Path,
      pixelFormat: "yuv420p",
      crf: 18,
      muted: true,
      concurrency: 4,
      port: 3483,
      timeoutInMilliseconds: 180000,
      onProgress: ({ progress }) => {
        const pct = Math.round(progress * 100);
        if (pct % 20 === 0) {
          process.stdout.write(`\rRendering MP4: ${pct}%`);
        }
      },
    });
    copyFileSafe(tempMp4Path, mp4Path);
    copyFileSafe(tempMp4Path, liveCharacterMp4Path);
    console.log("\nSaved MP4 ->", mp4Path);
    console.log("Saved Live Explore Card MP4 ->", liveCharacterMp4Path);

    console.log("\n=== Step 5: Generating WebP Poster Frame ===");
    const webpPath = path.join(publicCoverDir, "ai-character-promo-v1.webp");
    const liveCharacterWebpPath = path.join(publicCharacterDir, "ai-character-create-yours-v5.webp");
    await sharp(path.join(outputDir, "aichar-430-finale-hold.png"))
      .webp({ quality: 92 })
      .toFile(webpPath);
    copyFileSafe(webpPath, liveCharacterWebpPath);
    console.log("Saved WebP poster ->", webpPath);
    console.log("Saved Live Explore Card WebP poster ->", liveCharacterWebpPath);

    console.log("\n=== Step 6: Packaging Content-Hashed 768x432 Explore Cover & Pixel-Exact Frame-0 Poster ===");
    const ffmpegBin = ffmpegPath || "ffmpeg";
    const temp768Mp4 = path.join(customTempDir, "ai-character-promo-768.mp4");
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
        "24",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        temp768Mp4,
      ],
      { stdio: "inherit" }
    );

    const mp4768Bytes = fs.readFileSync(temp768Mp4);
    const mp4Digest = createHash("sha256").update(mp4768Bytes).digest("hex").slice(0, 12);
    const hashedMp4Name = `ai-character-promo-${mp4Digest}.mp4`;
    const hashedMp4Path = path.join(publicCoverDir, hashedMp4Name);
    fs.writeFileSync(hashedMp4Path, mp4768Bytes);

    // Extract frame 0 from the exact 768x432 MP4 and encode lossless WebP so raw RGB pixels match frame 0 byte-for-byte
    const frame0Png = execFileSync(
      "ffmpeg",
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
    const losslessWebpBytes = await sharp(frame0Png).webp({ lossless: true, effort: 6 }).toBuffer();
    const webpDigest = createHash("sha256").update(losslessWebpBytes).digest("hex").slice(0, 12);
    const hashedWebpName = `ai-character-promo-opening-${webpDigest}.webp`;
    const hashedWebpPath = path.join(publicCoverDir, hashedWebpName);
    fs.writeFileSync(hashedWebpPath, losslessWebpBytes);

    console.log(`Hashed 768x432 Cover MP4: /explore/covers/${hashedMp4Name} (${mp4768Bytes.length} bytes)`);
    console.log(`Hashed Frame-0 Opening WebP: /explore/covers/${hashedWebpName} (${losslessWebpBytes.length} bytes)`);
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
