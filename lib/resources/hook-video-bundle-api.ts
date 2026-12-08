import { Readable } from "node:stream";
import { bundleStatus, claimBundleDownload, HOOK_BUNDLE_FILENAME, validBundleRequestId, type BundleStateStore } from "./hook-video-bundle.ts";
import { bundleZipSize, streamBundleZip, type BundleZipEntry } from "./hook-video-bundle-zip.ts";
import { BATCH_ONE_COMPLETE } from "./hook-bundle-copy.ts";

export type PrebuiltArchiveDownload =
  | string
  | { sizeBytes: number; open(signal: AbortSignal): AsyncIterable<Uint8Array> };

type Dependencies = {
  store: BundleStateStore;
  bundleHash: string;
  videoCount: number;
  prepare(signal: AbortSignal): Promise<BundleZipEntry[]>;
  prepareDownloadUrl?(signal: AbortSignal): Promise<PrebuiltArchiveDownload | null>;
};
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const reply = (value: object, status = 200) => Response.json(value, { status, headers });

function isValidDownloadRedirectUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim() || value.length > 4096) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function createHookBundleHandlers(deps: Dependencies) {
  async function GET(request: Request) {
    try {
      const requestId = new URL(request.url).searchParams.get("requestId");
      if (requestId && !validBundleRequestId(requestId)) return reply({ error: "Invalid download request." }, 400);
      return reply({ ...await bundleStatus(deps.store, deps.bundleHash, requestId), videoCount: deps.videoCount });
    } catch { return reply({ error: "Downloads are temporarily unavailable. Please try again." }, 503); }
  }

  async function POST(request: Request) {
    let iterator: AsyncGenerator<Buffer> | undefined;
    let handedOff = false;
    try {
      // Public does not mean third-party pages may silently consume the offer.
      if (request.headers.get("origin") !== new URL(request.url).origin) return reply({ error: "Open the bundle page to download." }, 403);
      if (Number(request.headers.get("content-length") ?? 0) > 256 ||
        request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") return reply({ error: "Invalid download request." }, 400);
      const body = await request.text();
      if (Buffer.byteLength(body) > 256) return reply({ error: "Invalid download request." }, 400);
      const params = new URLSearchParams(body);
      const requestId = params.get("requestId");
      if (params.size !== 1 || !validBundleRequestId(requestId)) return reply({ error: "Invalid download request." }, 400);
      const current = await bundleStatus(deps.store, deps.bundleHash, requestId);
      if (current.started) return reply({ error: "This download request has already started.", ...current }, 409);
      if (current.exhausted) return reply({ error: BATCH_ONE_COMPLETE, ...current }, 410);
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(290_000)]);

      // Prefer the prebuilt, SHA-256-verified archive in GCS via short-lived V4 signed URL
      // redirect (303 See Other -> GET) so the browser downloads directly from GCS with
      // native Range/resume support and zero serverless streaming timeout risk.
      // When local ADC credentials cannot sign V4 URLs, stream the already-verified prebuilt
      // archive directly instead of rebuilding 200 sequential clips or returning 503.
      if (deps.prepareDownloadUrl) {
        const preparedDownload = await deps.prepareDownloadUrl(signal);
        if (typeof preparedDownload === "string") {
          if (!isValidDownloadRedirectUrl(preparedDownload)) {
            throw new Error("Invalid bundle download URL.");
          }
          signal.throwIfAborted();
          const admitted = await claimBundleDownload(deps.store, deps.bundleHash, requestId, { signal });
          if (admitted !== "accepted") {
            return reply(
              {
                error: admitted === "exhausted" ? BATCH_ONE_COMPLETE : "This download request has already started.",
                ...await bundleStatus(deps.store, deps.bundleHash, requestId),
              },
              admitted === "exhausted" ? 410 : 409,
            );
          }
          return new Response(null, {
            status: 303,
            headers: {
              ...headers,
              Location: preparedDownload,
              "Referrer-Policy": "no-referrer",
            },
          });
        }
        if (preparedDownload !== null) {
          const archiveIterator = preparedDownload.open(signal)[Symbol.asyncIterator]();
          try {
            const firstChunk = await archiveIterator.next();
            if (firstChunk.done || !firstChunk.value?.byteLength) {
              throw new Error("Prebuilt Hook bundle archive is empty.");
            }
            signal.throwIfAborted();
            const admitted = await claimBundleDownload(deps.store, deps.bundleHash, requestId, { signal });
            if (admitted !== "accepted") {
              await archiveIterator.return?.().catch(() => undefined);
              return reply(
                {
                  error: admitted === "exhausted" ? BATCH_ONE_COMPLETE : "This download request has already started.",
                  ...await bundleStatus(deps.store, deps.bundleHash, requestId),
                },
                admitted === "exhausted" ? 410 : 409,
              );
            }
            const stream = Readable.from((async function* () {
              try {
                yield firstChunk.value;
                while (true) {
                  const next = await archiveIterator.next();
                  if (next.done) break;
                  yield next.value;
                }
              } finally {
                await archiveIterator.return?.().catch(() => undefined);
              }
            })());
            const abort = () => stream.destroy(new Error("Bundle download canceled or timed out."));
            signal.addEventListener("abort", abort, { once: true });
            stream.once("close", () => signal.removeEventListener("abort", abort));
            if (signal.aborted) abort();
            return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
              headers: {
                ...headers,
                "Content-Type": "application/zip",
                "Content-Length": String(preparedDownload.sizeBytes),
                "Content-Disposition": `attachment; filename="${HOOK_BUNDLE_FILENAME}"`,
              },
            });
          } catch (error) {
            await archiveIterator.return?.().catch(() => undefined);
            throw error;
          }
        }
      }

      const entries = await deps.prepare(signal);
      const size = bundleZipSize(entries);
      iterator = streamBundleZip(entries);
      const first = await iterator.next(); // verifies first source read before consuming a slot
      signal.throwIfAborted();
      const admitted = await claimBundleDownload(deps.store, deps.bundleHash, requestId, { signal });
      if (admitted !== "accepted") return reply({ error: admitted === "exhausted" ? BATCH_ONE_COMPLETE : "This download request has already started.",
        ...await bundleStatus(deps.store, deps.bundleHash, requestId) }, admitted === "exhausted" ? 410 : 409);
      const source = iterator;
      const stream = Readable.from((async function* () { try { yield first.value!; yield* source; } finally { await source.return(undefined); } })());
      const abort = () => stream.destroy(new Error("Bundle download canceled or timed out."));
      signal.addEventListener("abort", abort, { once: true });
      stream.once("close", () => signal.removeEventListener("abort", abort));
      if (signal.aborted) abort();
      handedOff = true;
      return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { headers: { ...headers,
        "Content-Type": "application/zip", "Content-Length": String(size),
        "Content-Disposition": `attachment; filename="${HOOK_BUNDLE_FILENAME}"` } });
    } catch { return reply({ error: "Could not start the download. Please try again." }, 503); }
    finally { if (!handedOff && iterator) await iterator.return(undefined).catch(() => undefined); }
  }
  return { GET, POST };
}
