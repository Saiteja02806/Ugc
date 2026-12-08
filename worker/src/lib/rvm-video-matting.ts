import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import * as ort from "onnxruntime-node";

const execFileAsync = promisify(execFile);

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));

function ffmpegBin(): string {
  return process.env.FFMPEG_PATH || "ffmpeg";
}

function ffprobeBin(): string {
  return process.env.FFPROBE_PATH || "ffprobe";
}

/** Resolves the bundled Robust Video Matting ONNX model (`rvm_mobilenetv3_fp32.onnx`). */
export function resolveRvmOnnxModelPath(explicitPath?: string): string {
  const candidates = [
    explicitPath?.trim(),
    process.env.RVM_ONNX_MODEL_PATH?.trim(),
    resolve(MODULE_DIR, "../../assets/models/rvm_mobilenetv3_fp32.onnx"),
    resolve(MODULE_DIR, "../../src/assets/models/rvm_mobilenetv3_fp32.onnx"),
    resolve(MODULE_DIR, "../assets/models/rvm_mobilenetv3_fp32.onnx"),
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `RVM ONNX model file (rvm_mobilenetv3_fp32.onnx) was not found. Checked: ${candidates.join(", ")}`,
  );
}

const sessionCache = new Map<string, Promise<ort.InferenceSession>>();

async function getRvmSession(modelPath: string): Promise<ort.InferenceSession> {
  let promise = sessionCache.get(modelPath);
  if (!promise) {
    const numThreads = Math.max(1, Math.min(8, Math.floor((cpus().length || 4) / 2) || 2));
    promise = ort.InferenceSession.create(modelPath, {
      executionProviders: ["cpu"],
      intraOpNumThreads: numThreads,
      interOpNumThreads: 1,
      graphOptimizationLevel: "all",
    }).catch((error) => {
      sessionCache.delete(modelPath);
      throw error;
    });
    sessionCache.set(modelPath, promise);
  }
  return promise;
}

async function probeVideoSize(inputPath: string): Promise<{ width: number; height: number }> {
  const { stdout } = await execFileAsync(
    ffprobeBin(),
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height",
      "-of",
      "json",
      inputPath,
    ],
    { timeout: 20_000, windowsHide: true },
  );
  const parsed = JSON.parse(stdout) as { streams?: Array<{ width?: number; height?: number }> };
  const stream = parsed.streams?.[0];
  const width = Number(stream?.width ?? 0);
  const height = Number(stream?.height ?? 0);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 16 || height < 16) {
    throw new Error(`Could not determine video dimensions for RVM matting (${inputPath}).`);
  }
  return { width, height };
}

function roundEven(value: number): number {
  return Math.max(16, Math.round(value / 2) * 2);
}

async function writeChunkWithBackpressure(
  stream: NodeJS.WritableStream,
  chunk: Uint8Array,
): Promise<void> {
  if (!stream.write(chunk)) {
    await new Promise<void>((resolveDrain, rejectDrain) => {
      const onDrain = () => {
        cleanup();
        resolveDrain();
      };
      const onError = (err: Error) => {
        cleanup();
        rejectDrain(err);
      };
      const cleanup = () => {
        stream.off("drain", onDrain);
        stream.off("error", onError);
      };
      stream.once("drain", onDrain);
      stream.once("error", onError);
    });
  }
}

function waitForProcessExit(
  proc: ReturnType<typeof spawn>,
  label: string,
  stderrChunks: string[],
): Promise<void> {
  return new Promise<void>((resolveExit, rejectExit) => {
    proc.once("error", (err) => rejectExit(new Error(`${label} failed to start: ${err.message}`)));
    proc.once("close", (code, signal) => {
      if (code === 0) {
        resolveExit();
      } else {
        const detail = stderrChunks.join("").trim().slice(0, 400);
        rejectExit(
          new Error(
            `${label} exited with code ${code ?? "null"} (signal ${signal ?? "none"})${detail ? `: ${detail}` : ""}`,
          ),
        );
      }
    });
  });
}

export type RvmVideoMattingParams = {
  inputVideoPath: string;
  outputFgrPath: string;
  outputAlphaPath: string;
  maxWidth?: number;
  targetFps?: number;
  downsampleRatio?: number;
  modelPath?: string;
};

export type RvmVideoMattingResult = {
  width: number;
  height: number;
  fps: number;
  frameCount: number;
  elapsedMs: number;
};

/**
 * Runs self-hosted Robust Video Matting (`rvm_mobilenetv3_fp32.onnx`) on CPU via
 * `onnxruntime-node`, streaming raw RGB24 frames directly from FFmpeg and piping the
 * decontaminated foreground (`outputFgrPath`) and temporal alpha matte (`outputAlphaPath`)
 * to FFmpeg encoders with zero intermediate raw frame files on disk.
 */
export async function matteVideoWithRvmOnnx(
  params: RvmVideoMattingParams,
): Promise<RvmVideoMattingResult> {
  const startedAt = Date.now();
  const modelPath = resolveRvmOnnxModelPath(params.modelPath);
  const session = await getRvmSession(modelPath);
  const { width: srcW, height: srcH } = await probeVideoSize(params.inputVideoPath);

  const maxW = Math.max(128, Math.min(1080, Math.round(params.maxWidth ?? 540)));
  const fps = Math.max(12, Math.min(30, Math.round(params.targetFps ?? 25)));
  const downsample = Math.max(0.2, Math.min(1.0, params.downsampleRatio ?? 0.45));

  const scale = srcW > maxW ? maxW / srcW : 1;
  const width = roundEven(srcW * scale);
  const height = roundEven(srcH * scale);
  const pixelCount = width * height;
  const frameBytes = pixelCount * 3;

  const decoderStderr: string[] = [];
  const fgrStderr: string[] = [];
  const alphaStderr: string[] = [];

  const decoder = spawn(
    ffmpegBin(),
    [
      "-nostdin",
      "-v",
      "error",
      "-protocol_whitelist",
      "file,pipe",
      "-i",
      params.inputVideoPath,
      "-an",
      "-vf",
      `fps=${fps},scale=${width}:${height}:flags=lanczos`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "pipe:1",
    ],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );
  decoder.stderr.setEncoding("utf8");
  decoder.stderr.on("data", (chunk: string) => {
    if (decoderStderr.length < 20) decoderStderr.push(chunk);
  });

  const fgrEncoder = spawn(
    ffmpegBin(),
    [
      "-v",
      "error",
      "-y",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "-s",
      `${width}x${height}`,
      "-r",
      String(fps),
      "-i",
      "pipe:0",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "veryfast",
      "-crf",
      "16",
      params.outputFgrPath,
    ],
    { stdio: ["pipe", "ignore", "pipe"], windowsHide: true },
  );
  fgrEncoder.stderr.setEncoding("utf8");
  fgrEncoder.stderr.on("data", (chunk: string) => {
    if (fgrStderr.length < 20) fgrStderr.push(chunk);
  });
  // Guard against uncaught EPIPE if ffmpeg closes early while frames are still streaming.
  fgrEncoder.stdin.on("error", (err: NodeJS.ErrnoException) => {
    if (fgrStderr.length < 20) fgrStderr.push(err.message);
  });

  const alphaEncoder = spawn(
    ffmpegBin(),
    [
      "-v",
      "error",
      "-y",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "gray",
      "-s",
      `${width}x${height}`,
      "-r",
      String(fps),
      "-i",
      "pipe:0",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-color_range",
      "pc",
      "-preset",
      "veryfast",
      "-crf",
      "14",
      params.outputAlphaPath,
    ],
    { stdio: ["pipe", "ignore", "pipe"], windowsHide: true },
  );
  alphaEncoder.stderr.setEncoding("utf8");
  alphaEncoder.stderr.on("data", (chunk: string) => {
    if (alphaStderr.length < 20) alphaStderr.push(chunk);
  });
  alphaEncoder.stdin.on("error", (err: NodeJS.ErrnoException) => {
    if (alphaStderr.length < 20) alphaStderr.push(err.message);
  });

  const decoderExit = waitForProcessExit(decoder, "RVM ffmpeg decoder", decoderStderr);
  const fgrExit = waitForProcessExit(fgrEncoder, "RVM fgr encoder", fgrStderr);
  const alphaExit = waitForProcessExit(alphaEncoder, "RVM alpha encoder", alphaStderr);

  let r1: ort.Tensor = new ort.Tensor("float32", new Float32Array([0]), [1, 1, 1, 1]);
  let r2: ort.Tensor = new ort.Tensor("float32", new Float32Array([0]), [1, 1, 1, 1]);
  let r3: ort.Tensor = new ort.Tensor("float32", new Float32Array([0]), [1, 1, 1, 1]);
  let r4: ort.Tensor = new ort.Tensor("float32", new Float32Array([0]), [1, 1, 1, 1]);
  const downsampleTensor = new ort.Tensor("float32", new Float32Array([downsample]), [1]);

  const srcFloat = new Float32Array(3 * pixelCount);
  const fgrOutBuf = Buffer.allocUnsafe(frameBytes);
  const alphaOutBuf = Buffer.allocUnsafe(pixelCount);

  let frameCount = 0;
  let pending = Buffer.alloc(0);

  const processFrame = async (rgbFrame: Buffer) => {
    const inv255 = 1 / 255;
    for (let i = 0, p = 0; p < pixelCount; p += 1, i += 3) {
      srcFloat[p] = rgbFrame[i]! * inv255;
      srcFloat[pixelCount + p] = rgbFrame[i + 1]! * inv255;
      srcFloat[2 * pixelCount + p] = rgbFrame[i + 2]! * inv255;
    }

    const srcTensor = new ort.Tensor("float32", srcFloat, [1, 3, height, width]);
    let outputs: ort.InferenceSession.OnnxValueMapType | null = null;
    try {
      outputs = await session.run({
        src: srcTensor,
        r1i: r1,
        r2i: r2,
        r3i: r3,
        r4i: r4,
        downsample_ratio: downsampleTensor,
      });

      const fgrData = outputs.fgr!.data as Float32Array;
      const phaData = outputs.pha!.data as Float32Array;
      const prevR1 = r1;
      const prevR2 = r2;
      const prevR3 = r3;
      const prevR4 = r4;
      r1 = outputs.r1o!;
      r2 = outputs.r2o!;
      r3 = outputs.r3o!;
      r4 = outputs.r4o!;
      prevR1.dispose();
      prevR2.dispose();
      prevR3.dispose();
      prevR4.dispose();

      for (let p = 0, i = 0; p < pixelCount; p += 1, i += 3) {
        const rVal = fgrData[p]! * 255;
        const gVal = fgrData[pixelCount + p]! * 255;
        const bVal = fgrData[2 * pixelCount + p]! * 255;
        const aVal = phaData[p]! * 255;
        fgrOutBuf[i] = rVal <= 0 ? 0 : rVal >= 255 ? 255 : rVal | 0;
        fgrOutBuf[i + 1] = gVal <= 0 ? 0 : gVal >= 255 ? 255 : gVal | 0;
        fgrOutBuf[i + 2] = bVal <= 0 ? 0 : bVal >= 255 ? 255 : bVal | 0;
        alphaOutBuf[p] = aVal <= 0 ? 0 : aVal >= 255 ? 255 : aVal | 0;
      }
    } finally {
      srcTensor.dispose();
      outputs?.fgr?.dispose();
      outputs?.pha?.dispose();
    }

    await writeChunkWithBackpressure(fgrEncoder.stdin, fgrOutBuf);
    await writeChunkWithBackpressure(alphaEncoder.stdin, alphaOutBuf);
    frameCount += 1;
  };

  try {
    for await (const rawChunk of decoder.stdout) {
      const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
      pending = pending.length > 0 ? Buffer.concat([pending, chunk]) : chunk;
      let offset = 0;
      while (offset + frameBytes <= pending.length) {
        await processFrame(pending.subarray(offset, offset + frameBytes));
        offset += frameBytes;
      }
      if (offset > 0) {
        pending = offset === pending.length ? Buffer.alloc(0) : Buffer.from(pending.subarray(offset));
      }
    }

    fgrEncoder.stdin.end();
    alphaEncoder.stdin.end();
    await Promise.all([decoderExit, fgrExit, alphaExit]);
  } catch (error) {
    decoder.kill("SIGKILL");
    fgrEncoder.kill("SIGKILL");
    alphaEncoder.kill("SIGKILL");
    await Promise.allSettled([decoderExit, fgrExit, alphaExit]);
    throw error;
  } finally {
    r1.dispose();
    r2.dispose();
    r3.dispose();
    r4.dispose();
    downsampleTensor.dispose();
  }

  if (frameCount < 1) {
    throw new Error("RVM matting produced zero frames from the generated video.");
  }

  return {
    width,
    height,
    fps,
    frameCount,
    elapsedMs: Date.now() - startedAt,
  };
}
