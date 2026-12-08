import assert from "node:assert/strict";
import test from "node:test";

import {
  parseIsoBmffVideoMetadata,
  resolveMediaFileContentType,
} from "./iso-bmff-video-metadata.ts";

function buildBox(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.byteLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.byteLength, false);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(payload, 8);
  return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function buildSyntheticQuickTimeMov(options: {
  timescale: number;
  durationTicks: number;
  width: number;
  height: number;
  rotate90?: boolean;
  moovAtEnd?: boolean;
}): Uint8Array {
  const ftyp = buildBox("ftyp", new TextEncoder().encode("qt  \x00\x00\x00\x00qt  "));
  const mdat = buildBox("mdat", new Uint8Array(256));

  // mvhd v0 (100 bytes payload)
  const mvhdPayload = new Uint8Array(100);
  const mvhdView = new DataView(mvhdPayload.buffer);
  mvhdView.setUint8(0, 0); // version 0
  mvhdView.setUint32(12, options.timescale, false);
  mvhdView.setUint32(16, options.durationTicks, false);
  const mvhd = buildBox("mvhd", mvhdPayload);

  // tkhd v0 (84 bytes payload: matrix @ 40, width @ 76, height @ 80)
  const tkhdPayload = new Uint8Array(84);
  const tkhdView = new DataView(tkhdPayload.buffer);
  tkhdView.setUint8(0, 0);
  if (options.rotate90) {
    // 90-degree clockwise matrix: a=0, b=1, c=-1, d=0 (16.16 fixed-point)
    tkhdView.setInt32(40, 0, false);
    tkhdView.setInt32(44, 0x00010000, false);
    tkhdView.setInt32(52, -0x00010000, false);
    tkhdView.setInt32(56, 0, false);
  } else {
    tkhdView.setInt32(40, 0x00010000, false);
    tkhdView.setInt32(56, 0x00010000, false);
  }
  tkhdView.setUint32(76, options.width << 16, false);
  tkhdView.setUint32(80, options.height << 16, false);
  const tkhd = buildBox("tkhd", tkhdPayload);

  // hdlr with "vide" at payload offset +8
  const hdlrPayload = new Uint8Array(24);
  hdlrPayload.set(new TextEncoder().encode("vide"), 8);
  const mdia = buildBox("mdia", buildBox("hdlr", hdlrPayload));
  const trak = buildBox("trak", concatBytes(tkhd, mdia));
  const moov = buildBox("moov", concatBytes(mvhd, trak));

  return options.moovAtEnd ? concatBytes(ftyp, mdat, moov) : concatBytes(ftyp, moov, mdat);
}

test("resolveMediaFileContentType falls back cleanly to file extension when Windows/browser leaves file.type empty", () => {
  assert.equal(resolveMediaFileContentType({ name: "iphone-demo.MOV", type: "" }, "video"), "video/quicktime");
  assert.equal(resolveMediaFileContentType({ name: "iphone-demo.mov", type: "application/octet-stream" }, "video"), "video/quicktime");
  assert.equal(resolveMediaFileContentType({ name: "clip.mp4", type: "" }), "video/mp4");
  assert.equal(resolveMediaFileContentType({ name: "screen.webm", type: "" }, "video"), "video/webm");
  assert.equal(resolveMediaFileContentType({ name: "voice.webm", type: "" }, "audio"), "audio/webm");
  assert.equal(resolveMediaFileContentType({ name: "photo.jpg", type: "" }, "image"), "image/jpeg");
  assert.equal(resolveMediaFileContentType({ name: "clip.mp4", type: "video/mp4; codecs=avc1" }, "video"), "video/mp4");
});

test("parseIsoBmffVideoMetadata extracts exact duration and 90-degree rotated portrait dimensions from iPhone .mov even with moov at end", async () => {
  const rotatedIphoneMov = buildSyntheticQuickTimeMov({
    timescale: 600,
    durationTicks: 8700, // 14.5 seconds
    width: 1920,
    height: 1080,
    rotate90: true,
    moovAtEnd: true,
  });
  const blob = new Blob([rotatedIphoneMov.buffer as ArrayBuffer], { type: "video/quicktime" });
  const meta = await parseIsoBmffVideoMetadata(blob);
  assert.deepEqual(meta, {
    durationSeconds: 14.5,
    width: 1080,
    height: 1920,
  });

  const landscapeMp4 = buildSyntheticQuickTimeMov({
    timescale: 1000,
    durationTicks: 6250,
    width: 1280,
    height: 720,
    rotate90: false,
    moovAtEnd: false,
  });
  assert.deepEqual(await parseIsoBmffVideoMetadata(landscapeMp4), {
    durationSeconds: 6.25,
    width: 1280,
    height: 720,
  });

  // Non-ISO-BMFF (e.g., random text / WebM header) safely returns null
  assert.equal(await parseIsoBmffVideoMetadata(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0])), null);
});
