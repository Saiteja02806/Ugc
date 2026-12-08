/**
 * Zero-dependency ISO BMFF / QuickTime (.mov / .mp4 / .m4v) metadata reader.
 *
 * Chrome/Edge on Windows & Linux often cannot decode HEVC (H.265) iPhone `.mov`
 * screen recordings via HTML `<video>`, which causes `video.onerror` and blocks
 * uploads. Duration (`mvhd`) and video track dimensions/rotation (`tkhd`) live
 * in uncompressed container boxes inside `moov`, so reading ONLY top-level box
 * headers and the `moov` box via `Blob.slice` extracts exact duration, width,
 * and portrait-rotated height in milliseconds without loading `mdat` into RAM.
 */

export type IsoBmffVideoMetadata = {
  durationSeconds: number;
  width: number;
  height: number;
};

const MAX_MOOV_BYTES = 8 * 1024 * 1024;
const MAX_TOP_LEVEL_BOXES = 512;

const EXTENSION_MIME_MAP: Readonly<Record<string, string>> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".qt": "video/quicktime",
  ".webm": "video/webm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
};

/**
 * Normalizes `file.type` and falls back to filename extension when browsers
 * (especially Chrome/Edge on Windows for `.mov`) report an empty MIME string.
 */
export function resolveMediaFileContentType(
  file: Pick<File, "name" | "type">,
  expectedKind?: "image" | "video" | "audio",
): string {
  const rawType = (file.type || "").split(";", 1)[0]?.trim().toLowerCase() ?? "";
  if (rawType) {
    if (!expectedKind || rawType.startsWith(`${expectedKind}/`)) {
      return rawType;
    }
    // Some OS/browsers tag `.mov` or `.m4a` loosely as `application/octet-stream`
    if (rawType !== "application/octet-stream") {
      return rawType;
    }
  }
  const name = (file.name || "").trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  if (dot >= 0) {
    const ext = name.slice(dot);
    if (ext === ".webm" && expectedKind === "audio") {
      return "audio/webm";
    }
    const inferred = EXTENSION_MIME_MAP[ext];
    if (inferred && (!expectedKind || inferred.startsWith(`${expectedKind}/`))) {
      return inferred;
    }
  }
  return rawType;
}

function readFourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function readUint64Safe(view: DataView, offset: number): number {
  const hi = view.getUint32(offset, false);
  const lo = view.getUint32(offset + 4, false);
  return hi * 4294967296 + lo;
}

async function readSlice(
  source: Blob | Uint8Array,
  start: number,
  end: number,
): Promise<Uint8Array> {
  if (source instanceof Uint8Array) {
    return source.subarray(start, Math.min(end, source.byteLength));
  }
  const ab = await source.slice(start, end).arrayBuffer();
  return new Uint8Array(ab);
}

function getSourceLength(source: Blob | Uint8Array): number {
  return source instanceof Uint8Array ? source.byteLength : source.size;
}

function parseBoxHeader(
  bytes: Uint8Array,
  offset: number,
  end: number,
): { type: string; headerSize: number; boxEnd: number } | null {
  if (offset + 8 > end) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rawSize = view.getUint32(offset, false);
  const type = readFourCC(view, offset + 4);
  if (rawSize === 0) {
    return { type, headerSize: 8, boxEnd: end };
  }
  if (rawSize === 1) {
    if (offset + 16 > end) return null;
    const extSize = readUint64Safe(view, offset + 8);
    if (!Number.isFinite(extSize) || extSize < 16) return null;
    return { type, headerSize: 16, boxEnd: Math.min(end, offset + extSize) };
  }
  if (rawSize < 8) return null;
  return { type, headerSize: 8, boxEnd: Math.min(end, offset + rawSize) };
}

function parseMvhdDurationSeconds(bytes: Uint8Array, start: number, end: number): number | null {
  if (start + 20 > end) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint8(start);
  if (version === 0) {
    if (start + 20 > end) return null;
    const timescale = view.getUint32(start + 12, false);
    const duration = view.getUint32(start + 16, false);
    if (timescale > 0 && duration > 0) return duration / timescale;
    return null;
  }
  if (version === 1) {
    if (start + 32 > end) return null;
    const timescale = view.getUint32(start + 20, false);
    const duration = readUint64Safe(view, start + 24);
    if (timescale > 0 && duration > 0) return duration / timescale;
    return null;
  }
  return null;
}

function parseTkhdDimensions(
  bytes: Uint8Array,
  start: number,
  end: number,
): { width: number; height: number } | null {
  if (start + 4 > end) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint8(start);
  const matrixOffset = version === 1 ? start + 52 : version === 0 ? start + 40 : -1;
  const widthOffset = version === 1 ? start + 88 : version === 0 ? start + 76 : -1;
  if (matrixOffset < 0 || widthOffset + 8 > end) return null;

  const rawWidth = view.getUint32(widthOffset, false) / 65536;
  const rawHeight = view.getUint32(widthOffset + 4, false) / 65536;
  if (!Number.isFinite(rawWidth) || !Number.isFinite(rawHeight) || rawWidth <= 0 || rawHeight <= 0) {
    return null;
  }

  // 3x3 fixed-point transformation matrix (a, b, u, c, d, v, tx, ty, w)
  // Portrait iPhone .mov recordings store landscape dimensions + 90°/270° matrix.
  const a = view.getInt32(matrixOffset, false) / 65536;
  const b = view.getInt32(matrixOffset + 4, false) / 65536;
  const c = view.getInt32(matrixOffset + 12, false) / 65536;
  const d = view.getInt32(matrixOffset + 16, false) / 65536;
  const isQuarterTurn =
    Math.abs(a) < 0.05 && Math.abs(d) < 0.05 && Math.abs(b) > 0.5 && Math.abs(c) > 0.5;

  const width = Math.round(isQuarterTurn ? rawHeight : rawWidth);
  const height = Math.round(isQuarterTurn ? rawWidth : rawHeight);
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

function parseTrakVideoDimensions(
  bytes: Uint8Array,
  start: number,
  end: number,
): { width: number; height: number; isVideo: boolean } {
  let dims: { width: number; height: number } | null = null;
  let isVideo = false;
  let cursor = start;
  while (cursor + 8 <= end) {
    const box = parseBoxHeader(bytes, cursor, end);
    if (!box || box.boxEnd <= cursor) break;
    const payloadStart = cursor + box.headerSize;
    if (box.type === "tkhd") {
      dims = parseTkhdDimensions(bytes, payloadStart, box.boxEnd);
    } else if (box.type === "mdia") {
      let mdiaCursor = payloadStart;
      while (mdiaCursor + 8 <= box.boxEnd) {
        const sub = parseBoxHeader(bytes, mdiaCursor, box.boxEnd);
        if (!sub || sub.boxEnd <= mdiaCursor) break;
        if (sub.type === "hdlr") {
          const hdlrStart = mdiaCursor + sub.headerSize;
          if (hdlrStart + 12 <= sub.boxEnd) {
            const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
            if (readFourCC(view, hdlrStart + 8) === "vide") {
              isVideo = true;
            }
          }
        }
        mdiaCursor = sub.boxEnd;
      }
    }
    cursor = box.boxEnd;
  }
  return { width: dims?.width ?? 0, height: dims?.height ?? 0, isVideo };
}

function parseMoovPayload(moovBytes: Uint8Array): IsoBmffVideoMetadata | null {
  const end = moovBytes.byteLength;
  let durationSeconds: number | null = null;
  let videoDims: { width: number; height: number } | null = null;
  let fallbackDims: { width: number; height: number } | null = null;

  let cursor = 0;
  while (cursor + 8 <= end) {
    const box = parseBoxHeader(moovBytes, cursor, end);
    if (!box || box.boxEnd <= cursor) break;
    const payloadStart = cursor + box.headerSize;
    if (box.type === "mvhd" && durationSeconds === null) {
      durationSeconds = parseMvhdDurationSeconds(moovBytes, payloadStart, box.boxEnd);
    } else if (box.type === "trak") {
      const trak = parseTrakVideoDimensions(moovBytes, payloadStart, box.boxEnd);
      if (trak.width > 0 && trak.height > 0) {
        if (trak.isVideo && !videoDims) {
          videoDims = { width: trak.width, height: trak.height };
        } else if (!fallbackDims) {
          fallbackDims = { width: trak.width, height: trak.height };
        }
      }
    }
    cursor = box.boxEnd;
  }

  const chosenDims = videoDims ?? fallbackDims;
  if (
    durationSeconds === null ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 ||
    !chosenDims
  ) {
    return null;
  }

  return {
    durationSeconds,
    width: chosenDims.width,
    height: chosenDims.height,
  };
}

/**
 * Reads `durationSeconds`, `width`, and `height` (rotation-corrected) from any
 * `.mov` / `.mp4` / `.m4v` Blob or Uint8Array without requiring browser codec support.
 */
export async function parseIsoBmffVideoMetadata(
  source: Blob | Uint8Array,
): Promise<IsoBmffVideoMetadata | null> {
  const totalLength = getSourceLength(source);
  if (totalLength < 16) return null;

  let offset = 0;
  let inspectedBoxes = 0;
  let sawValidBox = false;

  while (offset + 8 <= totalLength && inspectedBoxes < MAX_TOP_LEVEL_BOXES) {
    inspectedBoxes += 1;
    const headerBytes = await readSlice(source, offset, Math.min(totalLength, offset + 16));
    if (headerBytes.byteLength < 8) break;
    const view = new DataView(headerBytes.buffer, headerBytes.byteOffset, headerBytes.byteLength);
    const rawSize = view.getUint32(0, false);
    const type = readFourCC(view, 4);

    let headerSize = 8;
    let boxSize: number;
    if (rawSize === 0) {
      boxSize = totalLength - offset;
    } else if (rawSize === 1) {
      if (headerBytes.byteLength < 16) break;
      headerSize = 16;
      boxSize = readUint64Safe(view, 8);
    } else {
      boxSize = rawSize;
    }

    if (!Number.isFinite(boxSize) || boxSize < headerSize || offset + boxSize > totalLength + 16) {
      break;
    }

    if (
      type === "ftyp" ||
      type === "moov" ||
      type === "mdat" ||
      type === "free" ||
      type === "wide" ||
      type === "skip"
    ) {
      sawValidBox = true;
    } else if (!sawValidBox) {
      // Not an ISO BMFF / QuickTime container (e.g. WebM/MKV)
      return null;
    }

    if (type === "moov") {
      const payloadLength = Math.min(totalLength - (offset + headerSize), boxSize - headerSize);
      if (payloadLength <= 0 || payloadLength > MAX_MOOV_BYTES) return null;
      const moovPayload = await readSlice(
        source,
        offset + headerSize,
        offset + headerSize + payloadLength,
      );
      return parseMoovPayload(moovPayload);
    }

    offset += boxSize;
  }

  return null;
}
