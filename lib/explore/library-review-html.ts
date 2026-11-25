import path from "node:path";

import {
  computeLibraryCoverage,
  formatViewCountCompact,
  isExploreLibraryFormat,
  isExploreLibraryStatus,
  isExploreProductFit,
  isExploreWorkflowRecipe,
  isValidHttpUrl,
  parseViewCount,
  type LibraryExcelRawRow,
} from "./library-excel-contract.ts";

export type ReviewGalleryItem = {
  rowNumber: number;
  id: string;
  status: string;
  format: string;
  workflowRecipe: string;
  productFit: string;
  subLibrary: string;
  title: string;
  sourceUrl: string;
  sourcePlatform: string;
  viewCountCompact: string;
  durationLabel: string;
  aspectRatio: string;
  verified: boolean;
  videoHref: string;
  posterHref: string;
  stripHref: string;
  audioHref: string;
  audioDurationLabel: string;
  hasSeparateHookPreview: boolean;
  gcsSynced: boolean;
  notes: string;
  hookScript: string;
  demoScript: string;
  outroScript: string;
  scenePrompt: string;
  hookFormula: string;
  demoCoachingTip: string;
  deliveryStyle: string;
  voiceSpeed: string;
  cutoutLayout: string;
  avoidCopying: string;
  cut1Start: string;
  cut1End: string;
};

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function toReviewRelativeHref(
  rawPath: string | null | undefined,
  reviewDirAbsolute: string,
  repoRootAbsolute: string,
): string {
  if (!rawPath) return "";
  const trimmed = rawPath.trim();
  if (!trimmed) return "";
  if (isValidHttpUrl(trimmed)) return trimmed;

  const absolute = path.isAbsolute(trimmed)
    ? trimmed
    : path.resolve(repoRootAbsolute, trimmed);
  const rel = path.relative(reviewDirAbsolute, absolute).replaceAll("\\", "/");
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
    return `./${rel}`;
  }
  return rel;
}

export function buildLibraryReviewHtml(params: {
  rawRows: ReadonlyArray<LibraryExcelRawRow>;
  workbookDisplayPath: string;
  reviewDirAbsolute: string;
  repoRootAbsolute: string;
  generatedAtIso?: string;
}): string {
  const {
    rawRows,
    workbookDisplayPath,
    reviewDirAbsolute,
    repoRootAbsolute,
    generatedAtIso = new Date().toISOString(),
  } = params;

  const items: ReviewGalleryItem[] = [];
  const coverageInput: Array<{
    status: "pending_review" | "published" | "rejected" | "archived";
    format: "talking_head" | "hook" | "wall_text" | "slideshow";
    workflowRecipe:
      | "hook_action"
      | "hook_vocal"
      | "wall_text"
      | "talking_head_full"
      | "talking_head_demo"
      | "talking_head_sandwich"
      | "cutout_avatar"
      | "slideshow";
    productFit: "mobile_app" | "web_saas" | "universal";
  }> = [];

  for (let i = 0; i < rawRows.length; i += 1) {
    const raw = rawRows[i];
    const id = String(raw.id ?? "").trim();
    const title = String(raw.title ?? "").trim();
    if (!id && !title) continue;

    const status = String(raw.status ?? "pending_review").trim().toLowerCase() || "pending_review";
    const format = String(raw.format ?? "talking_head").trim().toLowerCase() || "talking_head";
    const workflowRecipe =
      String(raw.workflow_recipe ?? "talking_head_full").trim().toLowerCase() ||
      "talking_head_full";
    const productFit = String(raw.product_fit ?? "universal").trim().toLowerCase() || "universal";

    if (
      isExploreLibraryStatus(status) &&
      isExploreLibraryFormat(format) &&
      isExploreWorkflowRecipe(workflowRecipe) &&
      isExploreProductFit(productFit)
    ) {
      coverageInput.push({ status, format, workflowRecipe, productFit });
    }

    const parsedViews = parseViewCount(raw.view_count);
    const viewCountCompact =
      typeof parsedViews === "number" ? formatViewCountCompact(parsedViews) : "";
    const durationNum = Number(raw.duration_seconds);
    const durationLabel =
      Number.isFinite(durationNum) && durationNum > 0 ? `${durationNum.toFixed(1)}s` : "";

    const gcsVideo = String(raw.gcs_video_url ?? "").trim();
    const gcsPreviewVideo = String(raw.gcs_preview_video_url ?? "").trim();
    const gcsAudio = String(raw.gcs_audio_url ?? "").trim();
    const gcsPoster = String(raw.gcs_poster_url ?? "").trim();
    const localVideo = String(raw.local_video_path ?? "").trim();
    const localPreviewVideo = String(raw.local_preview_video_path ?? "").trim();
    const localAudio = String(raw.local_audio_path ?? "").trim();
    const localPoster = String(raw.local_poster_path ?? "").trim();
    const localStrip = String(raw.local_contact_strip_path ?? "").trim();

    const audioDurationNum = Number(raw.audio_duration_seconds);
    const audioDurationLabel =
      Number.isFinite(audioDurationNum) && audioDurationNum > 0
        ? `${audioDurationNum.toFixed(1)}s`
        : "";

    const videoHref = toReviewRelativeHref(
      localPreviewVideo || gcsPreviewVideo || localVideo || gcsVideo,
      reviewDirAbsolute,
      repoRootAbsolute,
    );
    const audioHref = toReviewRelativeHref(
      localAudio || gcsAudio,
      reviewDirAbsolute,
      repoRootAbsolute,
    );
    const posterHref = toReviewRelativeHref(
      localPoster || gcsPoster,
      reviewDirAbsolute,
      repoRootAbsolute,
    );
    const stripHref = toReviewRelativeHref(
      localStrip,
      reviewDirAbsolute,
      repoRootAbsolute,
    );

    const sourceUrlRaw = String(raw.source_url ?? "").trim();
    const sourceUrl = isValidHttpUrl(sourceUrlRaw) ? sourceUrlRaw : "";
    const cut1StartNum = Number(raw.cut_1_start_s);
    const cut1EndNum = Number(raw.cut_1_end_s);
    const cut1Start =
      raw.cut_1_start_s !== null &&
      raw.cut_1_start_s !== undefined &&
      String(raw.cut_1_start_s).trim() !== "" &&
      Number.isFinite(cut1StartNum) &&
      cut1StartNum >= 0
        ? `${cut1StartNum.toFixed(1)}s`
        : "";
    const cut1End =
      raw.cut_1_end_s !== null &&
      raw.cut_1_end_s !== undefined &&
      String(raw.cut_1_end_s).trim() !== "" &&
      Number.isFinite(cut1EndNum) &&
      cut1EndNum >= 0
        ? `${cut1EndNum.toFixed(1)}s`
        : "";

    items.push({
      rowNumber: typeof raw.__rowNumber === "number" ? raw.__rowNumber : i + 2,
      id: id || `row-${i + 2}`,
      status,
      format,
      workflowRecipe,
      productFit,
      subLibrary: String(raw.sub_library ?? "").trim(),
      title: title || id || `Row ${i + 2}`,
      sourceUrl,
      sourcePlatform: String(raw.source_platform ?? "").trim(),
      viewCountCompact,
      durationLabel,
      aspectRatio: String(raw.aspect_ratio ?? "9:16").trim() || "9:16",
      verified: String(raw.verified ?? "").trim().toLowerCase() === "true",
      videoHref,
      posterHref,
      stripHref,
      audioHref,
      audioDurationLabel,
      hasSeparateHookPreview: Boolean(localPreviewVideo || gcsPreviewVideo),
      gcsSynced: Boolean(gcsVideo && gcsPoster),
      notes: String(raw.notes ?? "").trim(),
      hookScript: String(raw.hook_script ?? "").trim(),
      demoScript: String(raw.demo_script ?? "").trim(),
      outroScript: String(raw.outro_script ?? "").trim(),
      scenePrompt: String(raw.scene_prompt ?? "").trim(),
      hookFormula: String(raw.hook_formula ?? "").trim(),
      demoCoachingTip: String(raw.demo_coaching_tip ?? "").trim(),
      deliveryStyle: String(raw.delivery_style ?? "").trim(),
      voiceSpeed:
        raw.voice_speed !== null &&
        raw.voice_speed !== undefined &&
        String(raw.voice_speed).trim() !== ""
          ? `${Number(raw.voice_speed)}×`
          : "",
      cutoutLayout: String(raw.cutout_layout ?? "").trim(),
      avoidCopying: String(raw.avoid_copying ?? "").trim(),
      cut1Start,
      cut1End,
    });
  }

  const coverage = computeLibraryCoverage(coverageInput);
  const mobilePct =
    coverage.mobileSharePercent === null ? "—" : `${coverage.mobileSharePercent}%`;
  const webPct = coverage.webSharePercent === null ? "—" : `${coverage.webSharePercent}%`;

  const cardsHtml =
    items.length === 0
      ? `<div class="empty">
          <h2>No videos ingested yet</h2>
          <p>Drop downloaded videos into a folder and run:</p>
          <pre>npm run library:ingest -- --dir "C:/path/to/videos" --format talking_head --fit mobile_app</pre>
        </div>`
      : items
          .map((item) => {
            const searchBlob = escapeHtml(
              [
                item.id,
                item.title,
                item.format,
                item.workflowRecipe,
                item.productFit,
                item.subLibrary,
                item.status,
                item.notes,
                item.hookScript,
                item.demoScript,
                item.outroScript,
              ]
                .join(" ")
                .toLowerCase(),
            );

            const mediaBlock = item.videoHref
              ? `<video controls preload="metadata" playsinline ${
                  item.posterHref ? `poster="${escapeHtml(item.posterHref)}"` : ""
                } src="${escapeHtml(item.videoHref)}"></video>`
              : item.posterHref
                ? `<img class="poster-only" src="${escapeHtml(item.posterHref)}" alt="${escapeHtml(item.title)}" />`
                : `<div class="no-media">No local or GCS media linked</div>`;

            const stripBlock = item.stripHref
              ? `<div class="strip-wrap">
                  <div class="strip-label">4-Frame Flow Strip</div>
                  <img class="strip-img" loading="lazy" src="${escapeHtml(item.stripHref)}" alt="4-frame contact strip for ${escapeHtml(item.id)}" />
                </div>`
              : "";

            const audioBlock = item.audioHref
              ? `<div class="audio-wrap">
                  <div class="strip-label">Extracted Background Audio${item.audioDurationLabel ? ` (${escapeHtml(item.audioDurationLabel)})` : ""}</div>
                  <audio controls preload="metadata" src="${escapeHtml(item.audioHref)}" style="width:100%;height:32px;"></audio>
                </div>`
              : "";

            const scriptParts: string[] = [];
            if (item.cut1Start) {
              const cutLabel = item.cut1End ? `${item.cut1Start} → ${item.cut1End}` : `${item.cut1Start}`;
              scriptParts.push(`<div class="script-cuts">Cut 1: <code>${escapeHtml(cutLabel)}</code></div>`);
            }
            if (item.hookScript) {
              scriptParts.push(`<div class="script-row"><span class="script-label">Hook:</span> ${escapeHtml(item.hookScript)}</div>`);
            }
            if (item.demoScript) {
              scriptParts.push(`<div class="script-row"><span class="script-label">Demo:</span> ${escapeHtml(item.demoScript)}</div>`);
            }
            if (item.outroScript) {
              scriptParts.push(`<div class="script-row"><span class="script-label">Outro:</span> ${escapeHtml(item.outroScript)}</div>`);
            }
            if (item.hookFormula) {
              scriptParts.push(`<div class="script-row"><span class="script-label">Hook formula:</span> ${escapeHtml(item.hookFormula)}</div>`);
            }
            if (item.demoCoachingTip) {
              scriptParts.push(`<div class="script-row"><span class="script-label">Demo tip:</span> ${escapeHtml(item.demoCoachingTip)}</div>`);
            }
            if (item.deliveryStyle || item.voiceSpeed || item.cutoutLayout) {
              const voiceMeta = [
                item.deliveryStyle,
                item.voiceSpeed ? `Voice ${item.voiceSpeed}` : "",
                item.cutoutLayout ? `Layout ${item.cutoutLayout}` : "",
              ]
                .filter(Boolean)
                .join(" · ");
              scriptParts.push(`<div class="script-row"><span class="script-label">Delivery:</span> ${escapeHtml(voiceMeta)}</div>`);
            }
            if (item.scenePrompt) {
              scriptParts.push(`<div class="script-row"><span class="script-label">Scene:</span> ${escapeHtml(item.scenePrompt)}</div>`);
            }
            if (item.avoidCopying) {
              scriptParts.push(`<div class="script-row"><span class="script-label">Avoid:</span> ${escapeHtml(item.avoidCopying)}</div>`);
            }
            const scriptBlock = scriptParts.length
              ? `<div class="script-box">${scriptParts.join("")}</div>`
              : "";

            const sourceLinkBlock = item.sourceUrl
              ? `<a class="btn-link" href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noreferrer noopener">Original ${escapeHtml(item.sourcePlatform || "link")} ↗</a>`
              : `<span class="muted">No source link</span>`;

            return `<article class="card" data-status="${escapeHtml(item.status)}" data-format="${escapeHtml(item.format)}" data-fit="${escapeHtml(item.productFit)}" data-recipe="${escapeHtml(item.workflowRecipe)}" data-search="${searchBlob}">
  <div class="card-top">
    <span class="row-num">Excel Row ${item.rowNumber}</span>
    <span class="badge status-${escapeHtml(item.status)}">${escapeHtml(item.status)}</span>
    ${item.gcsSynced ? '<span class="badge synced">GCS synced</span>' : ""}
    ${item.verified ? '<span class="badge verified">verified</span>' : ""}
  </div>
  <div class="video-frame">${mediaBlock}</div>
  ${stripBlock}
  ${audioBlock}
  <div class="card-body">
    <div class="id-row">
      <code class="item-id">${escapeHtml(item.id)}</code>
      <button type="button" class="copy-btn" data-copy="${escapeHtml(item.id)}">Copy ID</button>
    </div>
    <h3 class="title">${escapeHtml(item.title)}</h3>
    <div class="tags">
      <span class="tag tag-format">${escapeHtml(item.format)}</span>
      <span class="tag tag-recipe">${escapeHtml(item.workflowRecipe)}</span>
      <span class="tag tag-fit fit-${escapeHtml(item.productFit)}">${escapeHtml(item.productFit)}</span>
      ${item.subLibrary ? `<span class="tag">${escapeHtml(item.subLibrary)}</span>` : ""}
      ${item.durationLabel ? `<span class="tag">${escapeHtml(item.durationLabel)}</span>` : ""}
      <span class="tag">${escapeHtml(item.aspectRatio)}</span>
      ${item.viewCountCompact ? `<span class="tag tag-views">${escapeHtml(item.viewCountCompact)} views</span>` : ""}
    </div>
    ${scriptBlock}
    ${item.notes ? `<p class="notes">${escapeHtml(item.notes)}</p>` : ""}
    <div class="card-footer">${sourceLinkBlock}</div>
  </div>
</article>`;
          })
          .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>UGCPilot Viral Library Review Gallery</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0b0d12;
      --surface: #141822;
      --surface-2: #1c2230;
      --border: #2a3346;
      --text: #f3f5f8;
      --muted: #98a4bc;
      --accent: #6ee7b7;
      --blue: #60a5fa;
      --amber: #fbbf24;
      --rose: #fb7185;
      --purple: #c084fc;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.4;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      background: rgba(11, 13, 18, 0.94);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
      padding: 16px 24px;
    }
    .header-top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 12px;
    }
    h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
    .meta { color: var(--muted); font-size: 12px; }
    .stats {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 12px;
    }
    .stat {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 8px 12px;
      font-size: 12px;
    }
    .stat strong { color: var(--text); font-size: 14px; margin-right: 4px; }
    .controls {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .controls input, .controls select {
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 7px 10px;
      font-size: 13px;
    }
    .controls input { min-width: 240px; }
    .count-label { margin-left: auto; color: var(--muted); font-size: 13px; }
    main {
      padding: 20px 24px 48px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 18px;
    }
    .empty {
      grid-column: 1 / -1;
      background: var(--surface);
      border: 1px dashed var(--border);
      border-radius: 14px;
      padding: 36px;
      text-align: center;
    }
    .empty pre {
      display: inline-block;
      background: var(--bg);
      padding: 10px 14px;
      border-radius: 8px;
      color: var(--accent);
      font-size: 13px;
      overflow-x: auto;
      max-width: 100%;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .card.hidden { display: none; }
    .card-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding: 10px 12px;
      background: var(--surface-2);
      border-bottom: 1px solid var(--border);
      font-size: 11px;
    }
    .row-num { color: var(--muted); font-weight: 600; margin-right: auto; }
    .badge {
      padding: 2px 8px;
      border-radius: 999px;
      font-weight: 600;
      text-transform: lowercase;
      border: 1px solid transparent;
    }
    .status-published { background: rgba(16, 185, 129, 0.16); color: var(--accent); border-color: rgba(110, 231, 183, 0.35); }
    .status-pending_review { background: rgba(251, 191, 36, 0.14); color: var(--amber); border-color: rgba(251, 191, 36, 0.35); }
    .status-rejected { background: rgba(251, 113, 133, 0.16); color: var(--rose); border-color: rgba(251, 113, 133, 0.35); }
    .status-archived { background: rgba(148, 163, 184, 0.16); color: var(--muted); border-color: rgba(148, 163, 184, 0.3); }
    .badge.synced { background: rgba(96, 165, 250, 0.16); color: var(--blue); }
    .badge.verified { background: rgba(192, 132, 252, 0.16); color: var(--purple); }
    .video-frame {
      background: #050608;
      display: flex;
      justify-content: center;
      align-items: center;
      aspect-ratio: 9 / 14;
      max-height: 440px;
      overflow: hidden;
    }
    .video-frame video, .video-frame img.poster-only {
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: #000;
    }
    .no-media { color: var(--muted); font-size: 13px; padding: 24px; text-align: center; }
    .strip-wrap {
      padding: 8px 12px 0;
      background: #0d1017;
      border-top: 1px solid var(--border);
    }
    .audio-wrap {
      padding: 8px 12px 10px;
      background: #0d1017;
      border-top: 1px solid var(--border);
    }
    .strip-label { font-size: 10px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 4px; }
    .strip-img {
      width: 100%;
      height: auto;
      display: block;
      border-radius: 6px;
      border: 1px solid var(--border);
    }
    .card-body { padding: 12px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
    .id-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .item-id { font-size: 12px; color: var(--blue); background: rgba(96, 165, 250, 0.1); padding: 2px 6px; border-radius: 6px; overflow: hidden; text-overflow: ellipsis; }
    .copy-btn {
      background: var(--surface-2);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 3px 8px;
      font-size: 11px;
      cursor: pointer;
    }
    .copy-btn:hover { border-color: var(--blue); }
    .title { margin: 0; font-size: 14px; font-weight: 600; }
    .tags { display: flex; flex-wrap: wrap; gap: 5px; }
    .tag {
      font-size: 11px;
      padding: 2px 7px;
      border-radius: 6px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      color: var(--text);
    }
    .tag-recipe { color: var(--purple); border-color: rgba(192, 132, 252, 0.35); }
    .fit-mobile_app { color: var(--accent); border-color: rgba(110, 231, 183, 0.35); }
    .fit-web_saas { color: var(--blue); border-color: rgba(96, 165, 250, 0.35); }
    .tag-views { color: var(--amber); }
    .script-box {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 11.5px;
      line-height: 1.45;
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: 148px;
      overflow-y: auto;
    }
    .script-cuts { color: var(--accent); font-weight: 600; font-size: 11px; }
    .script-row { color: var(--text); }
    .script-label { color: var(--muted); font-weight: 600; margin-right: 4px; }
    .notes { margin: 0; font-size: 12px; color: var(--muted); }
    .card-footer { margin-top: auto; padding-top: 8px; border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; font-size: 12px; }
    .btn-link { color: var(--blue); text-decoration: none; font-weight: 500; }
    .btn-link:hover { text-decoration: underline; }
    .muted { color: var(--muted); }
  </style>
</head>
<body>
  <header>
    <div class="header-top">
      <div>
        <h1>UGCPilot Viral Library — Visual Review Gallery</h1>
        <div class="meta">Workbook: <code>${escapeHtml(workbookDisplayPath)}</code> · Updated ${escapeHtml(generatedAtIso)}</div>
      </div>
      <div class="meta">Edit tags &amp; flip <code>status</code> to <code>published</code> in Excel, then run <code>npm run library:sync</code>.</div>
    </div>
    <div class="stats">
      <div class="stat"><strong>${coverage.totalRows}</strong> Total</div>
      <div class="stat"><strong>${coverage.byStatus.pending_review}</strong> Pending review</div>
      <div class="stat"><strong>${coverage.byStatus.published}</strong> Published</div>
      <div class="stat"><strong>${coverage.publishedByProductFit.mobile_app}</strong> Published Mobile (${mobilePct} / target 70%)</div>
      <div class="stat"><strong>${coverage.publishedByProductFit.web_saas}</strong> Published Web (${webPct} / target 30%)</div>
      <div class="stat"><strong>${coverage.publishedByProductFit.universal}</strong> Published Universal</div>
    </div>
    <div class="controls">
      <input id="search" type="search" placeholder="Search id, title, recipe, niche, notes..." />
      <select id="filter-status">
        <option value="">All statuses</option>
        <option value="pending_review">pending_review</option>
        <option value="published">published</option>
        <option value="rejected">rejected</option>
        <option value="archived">archived</option>
      </select>
      <select id="filter-format">
        <option value="">All formats</option>
        <option value="talking_head">talking_head</option>
        <option value="hook">hook</option>
        <option value="wall_text">wall_text</option>
        <option value="slideshow">slideshow</option>
      </select>
      <select id="filter-fit">
        <option value="">All product fits</option>
        <option value="mobile_app">mobile_app</option>
        <option value="web_saas">web_saas</option>
        <option value="universal">universal</option>
      </select>
      <span id="visible-count" class="count-label">Showing ${items.length} of ${items.length}</span>
    </div>
  </header>
  <main id="grid">
${cardsHtml}
  </main>
  <script>
    (function () {
      const searchEl = document.getElementById("search");
      const statusEl = document.getElementById("filter-status");
      const formatEl = document.getElementById("filter-format");
      const fitEl = document.getElementById("filter-fit");
      const countEl = document.getElementById("visible-count");
      const cards = Array.from(document.querySelectorAll(".card"));

      function applyFilters() {
        const q = (searchEl.value || "").trim().toLowerCase();
        const status = statusEl.value;
        const format = formatEl.value;
        const fit = fitEl.value;
        let visible = 0;
        for (const card of cards) {
          const matchQ = !q || (card.dataset.search || "").includes(q);
          const matchStatus = !status || card.dataset.status === status;
          const matchFormat = !format || card.dataset.format === format;
          const matchFit = !fit || card.dataset.fit === fit;
          const show = matchQ && matchStatus && matchFormat && matchFit;
          card.classList.toggle("hidden", !show);
          if (show) visible += 1;
        }
        countEl.textContent = "Showing " + visible + " of " + cards.length;
      }

      searchEl.addEventListener("input", applyFilters);
      statusEl.addEventListener("change", applyFilters);
      formatEl.addEventListener("change", applyFilters);
      fitEl.addEventListener("change", applyFilters);

      document.addEventListener("click", function (ev) {
        const btn = ev.target && ev.target.closest ? ev.target.closest(".copy-btn") : null;
        if (!btn) return;
        const text = btn.getAttribute("data-copy") || "";
        if (navigator.clipboard && text) {
          navigator.clipboard.writeText(text).then(function () {
            const orig = btn.textContent;
            btn.textContent = "Copied!";
            setTimeout(function () { btn.textContent = orig; }, 1200);
          });
        }
      });
    })();
  </script>
</body>
</html>
`;
}
