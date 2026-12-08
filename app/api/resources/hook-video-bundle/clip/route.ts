import { prepareHookBundleClipDownloadUrl } from "@/lib/resources/hook-video-bundle-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id")?.trim() ?? "";
  if (!id || !/^hook-b2-[a-z]+-\d{2}-[a-f0-9]{10}$/.test(id)) {
    return Response.json({ error: "Invalid clip request." }, { status: 400, headers });
  }
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
    const result = await prepareHookBundleClipDownloadUrl(id, signal);
    if (!result) {
      return Response.json({ error: "Clip not found." }, { status: 404, headers });
    }
    if (result.signedUrl) {
      return new Response(null, {
        status: 303,
        headers: {
          ...headers,
          Location: result.signedUrl,
          "Referrer-Policy": "no-referrer",
        },
      });
    }
    if (!result.videoUrl) {
      return Response.json({ error: "Clip not found." }, { status: 404, headers });
    }
    const upstream = await fetch(result.videoUrl, { signal });
    if (!upstream.ok || !upstream.body) {
      return Response.json(
        { error: "Clip download is temporarily unavailable. Please try again." },
        { status: 503, headers },
      );
    }
    const contentLength = upstream.headers.get("content-length");
    return new Response(upstream.body, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": "video/mp4",
        "Content-Disposition": `attachment; filename="${result.filename}"`,
        ...(contentLength ? { "Content-Length": contentLength } : {}),
      },
    });
  } catch {
    return Response.json(
      { error: "Clip download is temporarily unavailable. Please try again." },
      { status: 503, headers },
    );
  }
}
