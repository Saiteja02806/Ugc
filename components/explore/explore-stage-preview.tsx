"use client";

/* eslint-disable @next/next/no-img-element -- Stage previews display local blob URLs, public posters, or signed preview thumbnails. */
import { Film, Images, Play, Sparkles, Upload, UserRound } from "lucide-react";
import { imagePickerThumbnailUrl } from "@/lib/media/image-picker";
import type { CutoutAvatarLayout } from "@/lib/explore/workflow-recipes";
import { cn } from "@/lib/utils";

export type ExploreStageMode = "cutout" | "talking_head" | "hook" | "wall_text" | "slideshow";

type ExploreStagePreviewProps = {
  mode: ExploreStageMode;
  /** Ready playable generated or uploaded video URL — takes priority when present. */
  readyVideoUrl?: string | null;
  readyVideoPosterUrl?: string | null;
  readyVideoLabel?: string | null;
  /** Selected presenter / influencer portrait URL. */
  presenterImageUrl?: string | null;
  presenterLabel?: string | null;
  /** Selected demo background media (video or image). */
  demoMediaUrl?: string | null;
  demoMediaKind?: "video" | "image" | null;
  demoMediaLabel?: string | null;
  /** Selected viral reference media preview. */
  referencePosterUrl?: string | null;
  referenceVideoUrl?: string | null;
  referenceTitle?: string | null;
  referenceViewsLabel?: string | null;
  /** Live caption / script / on-screen text shown safely inside the 9:16 stage. */
  captionText?: string | null;
  showCaption?: boolean;
  /** Cutout-specific placement & style. */
  cutoutLayout?: CutoutAvatarLayout;
  cutoutSilent?: boolean;
  /** Talking Head 2-part scene preview ("hook" | "demo"). */
  talkingHeadScene?: "hook" | "demo";
  demoAudioLabel?: string | null;
  /** Text on screen vertical alignment ("top" | "center" | "bottom"). */
  wallTextPosition?: "top" | "center" | "bottom";
  /** Slideshow active slide. */
  slideImageUrl?: string | null;
  slideIndex?: number;
  slideTotal?: number;
  slideLabel?: string | null;
  /** Interactive empty-state triggers so clicking the stage feels alive. */
  onClickEmptyDemo?: () => void;
  onClickEmptyViral?: () => void;
  /** Compact horizontal strip inside Option A's Left Composer Card vs full 9:16 modal stage. */
  variant?: "full" | "compact";
  className?: string;
};

function formatPresenterLabel(raw: string | null | undefined): string {
  const clean = (raw ?? "").trim();
  if (!clean) return "Presenter";
  const creatorMatch = /^creator-reference-0*(\d+)/i.exec(clean);
  if (creatorMatch) return `Creator ${creatorMatch[1]}`;
  return clean.replace(/\.[a-z0-9]{2,5}$/i, "");
}

function shortCaption(text: string | null | undefined, max = 82): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function ExploreStagePreview({
  mode,
  readyVideoUrl,
  readyVideoPosterUrl,
  readyVideoLabel,
  presenterImageUrl,
  presenterLabel,
  demoMediaUrl,
  demoMediaKind,
  demoMediaLabel,
  referencePosterUrl,
  referenceVideoUrl,
  referenceTitle,
  referenceViewsLabel,
  captionText,
  showCaption = true,
  cutoutLayout = "bottom_right_fixed",
  cutoutSilent = false,
  talkingHeadScene = "hook",
  demoAudioLabel,
  wallTextPosition = "center",
  slideImageUrl,
  slideIndex = 0,
  slideTotal = 0,
  slideLabel,
  onClickEmptyDemo,
  onClickEmptyViral,
  variant = "full",
  className,
}: ExploreStagePreviewProps) {
  const safeCaption = showCaption ? shortCaption(captionText) : "";
  const isSlideshow = mode === "slideshow";
  const frameAspect = isSlideshow ? "aspect-[3/4]" : "aspect-[9/16]";

  if (variant === "compact") {
    const thumbMediaUrl = readyVideoPosterUrl
      ?? (isSlideshow ? slideImageUrl : null)
      ?? (mode === "cutout" ? (demoMediaKind === "image" ? demoMediaUrl : null) ?? referencePosterUrl : null)
      ?? (mode === "talking_head"
        ? (talkingHeadScene === "demo"
          ? ((demoMediaKind === "image" ? demoMediaUrl : null) ?? referencePosterUrl ?? presenterImageUrl)
          : (presenterImageUrl ?? referencePosterUrl))
        : (referencePosterUrl ?? presenterImageUrl));
    const thumbVideoUrl = !thumbMediaUrl
      ? (readyVideoUrl ?? (demoMediaKind === "video" ? demoMediaUrl : null) ?? referenceVideoUrl ?? null)
      : null;

    const cutoutPosLabel =
      cutoutLayout === "bottom_left_fixed"
        ? "Presenter bottom-left"
        : cutoutLayout === "bottom_center_fixed"
          ? "Presenter bottom-center"
          : cutoutLayout === "center_to_bottom_left"
            ? "Center → Left"
            : cutoutLayout === "corner_hop"
              ? "Corner hop"
              : "Presenter bottom-right";

    const compactPipPos =
      cutoutLayout === "bottom_left_fixed"
        ? "bottom-1 left-1"
        : cutoutLayout === "bottom_center_fixed"
          ? "bottom-1 left-1/2 -translate-x-1/2"
          : "bottom-1 right-1";

    const title =
      readyVideoLabel
      ?? referenceTitle
      ?? (isSlideshow && slideTotal > 0 ? `Slide ${slideIndex + 1} of ${slideTotal}` : null)
      ?? (demoMediaLabel ? demoMediaLabel : null)
      ?? (mode === "cutout"
        ? "Cutout preview"
        : mode === "talking_head"
          ? "Talking Head preview"
          : mode === "wall_text"
            ? "Text on screen preview"
            : isSlideshow
              ? "Slideshow preview"
              : "Hook video preview");

    const subtitle = readyVideoUrl
      ? "Ready to edit or schedule"
      : mode === "cutout"
        ? `Live 9:16 cutout · ${cutoutPosLabel}`
        : mode === "talking_head"
          ? (talkingHeadScene === "demo"
            ? `Part 2 · App demo (${demoAudioLabel ?? "AI voice"})`
            : presenterLabel
              ? `Part 1 · ${formatPresenterLabel(presenterLabel)}`
              : "Live 9:16 talking-head preview")
          : isSlideshow
            ? (slideTotal > 0 ? `${slideTotal} slides · 3:4 preview` : "Pick a viral style to preview slides")
            : presenterLabel
              ? `9:16 preview · ${formatPresenterLabel(presenterLabel)}`
              : "Live 9:16 preview";

    return (
      <div
        data-explore-stage={mode}
        data-stage-variant="compact"
        data-cutout-pos={mode === "cutout" ? cutoutLayout : undefined}
        className={cn("flex min-w-0 items-center gap-3", className)}
      >
        <div
          className={cn(
            "relative shrink-0 overflow-hidden rounded-[8px] border border-border/90 bg-background",
            isSlideshow ? "h-[56px] w-[42px]" : "h-[64px] w-[38px]",
          )}
        >
          {thumbMediaUrl ? (
            <img
              src={imagePickerThumbnailUrl(thumbMediaUrl, 256) ?? thumbMediaUrl}
              alt={title}
              width={52}
              height={78}
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : thumbVideoUrl ? (
            <video
              key={thumbVideoUrl}
              src={thumbVideoUrl}
              muted
              playsInline
              preload="metadata"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted">
              {isSlideshow ? <Images className="size-4" aria-hidden="true" /> : <Film className="size-4" aria-hidden="true" />}
            </div>
          )}

          {mode === "cutout" && presenterImageUrl && !readyVideoUrl ? (
            <img
              src={imagePickerThumbnailUrl(presenterImageUrl, 256) ?? presenterImageUrl}
              alt={formatPresenterLabel(presenterLabel)}
              width={22}
              height={28}
              decoding="async"
              className={cn(
                "absolute h-[28px] w-[22px] rounded-[5px] border border-white/75 object-cover shadow-md",
                compactPipPos,
              )}
            />
          ) : null}

          {mode === "hook" && presenterImageUrl && referencePosterUrl && !readyVideoUrl ? (
            <img
              src={imagePickerThumbnailUrl(presenterImageUrl, 256) ?? presenterImageUrl}
              alt={formatPresenterLabel(presenterLabel)}
              width={18}
              height={18}
              decoding="async"
              className="absolute bottom-1 left-1 size-[18px] rounded-full border border-white/80 object-cover shadow-sm"
            />
          ) : null}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold leading-4 text-foreground-strong">{title}</p>
          <p className="mt-0.5 truncate text-[11px] leading-4 text-muted">{subtitle}</p>
        </div>
      </div>
    );
  }

  // 1. Ready playable video takes center stage seamlessly across Compose -> Edit -> Schedule!
  if (readyVideoUrl && !isSlideshow) {
    return (
      <div
        data-explore-stage={mode}
        data-stage-state="video-ready"
        className={cn(
          "relative w-full max-w-[288px] overflow-hidden rounded-[24px] border border-border/80 bg-card shadow-xl",
          frameAspect,
          className,
        )}
      >
        <video
          key={readyVideoUrl}
          src={readyVideoUrl}
          poster={readyVideoPosterUrl ?? undefined}
          controls
          playsInline
          preload="metadata"
          className="h-full w-full bg-black object-contain"
        />
        {readyVideoLabel ? (
          <div className="pointer-events-none absolute left-3 top-3 rounded-full border border-white/15 bg-black/65 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
            {readyVideoLabel}
          </div>
        ) : null}
      </div>
    );
  }

  // 2. Slideshow active slide stage
  if (isSlideshow) {
    return (
      <div
        data-explore-stage="slideshow"
        data-stage-state={slideImageUrl ? "slide" : "empty"}
        className={cn(
          "relative flex w-full max-w-[288px] flex-col justify-between overflow-hidden rounded-[24px] border border-border/80 bg-card shadow-xl",
          frameAspect,
          className,
        )}
      >
        {slideImageUrl ? (
          <img
            src={imagePickerThumbnailUrl(slideImageUrl)}
            alt={slideLabel ?? `Slide ${slideIndex + 1}`}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.06),transparent_60%)]" />
        )}

        <div className="relative z-10 flex items-center justify-between gap-2 p-3">
          <span className="rounded-full border border-white/15 bg-black/60 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
            {slideTotal > 0 ? `Slide ${slideIndex + 1} / ${slideTotal}` : "Slideshow preview"}
          </span>
          {referenceViewsLabel ? (
            <span className="rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white/90">
              {referenceViewsLabel}
            </span>
          ) : null}
        </div>

        {!slideImageUrl ? (
          <div className="relative z-10 my-auto flex flex-col items-center gap-2.5 px-5 text-center">
            <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-border/70 bg-card-muted text-muted">
              <Images className="size-5" aria-hidden="true" />
            </span>
            <p className="text-xs font-medium text-foreground-strong">Your slide preview appears here</p>
            <p className="text-[11px] leading-4 text-muted">
              Pick a viral slideshow style or describe your slides to begin.
            </p>
            {onClickEmptyViral ? (
              <button
                type="button"
                onClick={onClickEmptyViral}
                className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card-muted px-3 text-xs font-medium text-foreground hover:border-foreground/30"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                Browse viral styles
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="relative z-10 flex flex-col items-center gap-2 p-3">
          {safeCaption && !slideImageUrl ? (
            <div className="max-w-[92%] rounded-lg bg-black/70 px-3 py-1.5 text-center text-xs font-semibold text-white">
              {safeCaption}
            </div>
          ) : null}
          {slideTotal > 1 ? (
            <div className="flex items-center justify-center gap-1">
              {Array.from({ length: Math.min(slideTotal, 8) }).map((_, idx) => (
                <span
                  key={idx}
                  className={cn(
                    "h-1.5 rounded-full transition-all",
                    idx === slideIndex ? "w-4 bg-white" : "w-1.5 bg-white/40",
                  )}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // 3. Cutout Explainer Living 9:16 Stage (Demo background + safe-zone caption + positioned presenter cutout)
  if (mode === "cutout") {
    const cutoutPositionClass =
      cutoutLayout === "bottom_left_fixed"
        ? "bottom-3 left-3"
        : cutoutLayout === "bottom_center_fixed"
          ? "bottom-3 left-1/2 -translate-x-1/2"
          : cutoutLayout === "center_to_bottom_left"
            ? "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
            : cutoutLayout === "corner_hop"
              ? "bottom-3 left-3 ring-1 ring-primary/50"
              : "bottom-3 right-3";
    const cutoutLayoutBadge =
      cutoutLayout === "center_to_bottom_left"
        ? "Center → Left"
        : cutoutLayout === "corner_hop"
          ? "Corner hop"
          : null;

    return (
      <div
        data-explore-stage="cutout"
        data-cutout-pos={cutoutLayout}
        className={cn(
          "relative flex w-full max-w-[260px] xl:max-w-[288px] flex-col justify-between overflow-hidden rounded-[24px] border border-border/80 bg-card shadow-xl",
          frameAspect,
          className,
        )}
      >
        {/* Background App Demo layer */}
        {demoMediaUrl ? (
          demoMediaKind === "image" ? (
            <img
              src={imagePickerThumbnailUrl(demoMediaUrl)}
              alt={demoMediaLabel ?? "App demo background"}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <video
              key={demoMediaUrl}
              src={demoMediaUrl}
              muted
              playsInline
              preload="metadata"
              className="absolute inset-0 h-full w-full object-cover"
            />
          )
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.06),transparent_65%)]" />
        )}

        {/* Top subtle status badge */}
        <div className="relative z-10 flex items-center justify-between gap-2 p-3">
          <span className="rounded-full border border-white/10 bg-black/60 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-xs">
            {demoMediaLabel ?? (cutoutLayoutBadge ? `9:16 · ${cutoutLayoutBadge}` : "9:16 Cutout")}
          </span>
          {cutoutSilent ? (
            <span className="rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white/85">
              Silent
            </span>
          ) : null}
        </div>

        {/* Interactive empty demo hint in upper-middle if no demo uploaded yet */}
        {!demoMediaUrl ? (
          <div className="relative z-10 mx-auto my-auto flex flex-col items-center gap-2 px-5 pb-20 text-center">
            {onClickEmptyDemo ? (
              <button
                type="button"
                onClick={onClickEmptyDemo}
                className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border/80 bg-card-muted/50 px-5 py-4 text-center transition-colors hover:border-foreground/35 hover:bg-card-muted"
              >
                <Upload className="size-4 text-muted" aria-hidden="true" />
                <span className="text-xs font-medium text-foreground-strong">Add app demo</span>
                <span className="text-[11px] text-muted">Video or slides fill this screen</span>
              </button>
            ) : (
              <div className="flex flex-col items-center gap-1.5 text-center">
                <Film className="size-5 text-muted" aria-hidden="true" />
                <span className="text-xs font-medium text-muted">App demo fills this screen</span>
              </div>
            )}
          </div>
        ) : null}

        {/* Safe-zone caption sits strictly ABOVE the cutout corner so it never overlaps */}
        {safeCaption ? (
          <div className="pointer-events-none relative z-10 mx-auto mb-36 max-w-[88%] rounded-lg bg-black/75 px-2.5 py-1.5 text-center text-xs font-semibold leading-snug text-white shadow-md backdrop-blur-xs">
            {safeCaption}
          </div>
        ) : null}

        {/* Positioned Cutout Presenter layer */}
        <div
          className={cn(
            "absolute z-20 flex h-32 w-24 flex-col items-center justify-end overflow-hidden rounded-2xl border bg-card/95 shadow-lg transition-all duration-200",
            presenterImageUrl ? "border-white/75" : "border-dashed border-border/90",
            cutoutPositionClass,
          )}
        >
          {presenterImageUrl ? (
            <>
              <img
                src={imagePickerThumbnailUrl(presenterImageUrl)}
                alt={presenterLabel ?? "Selected presenter"}
                className="absolute inset-0 h-full w-full object-cover"
              />
              <span className="relative z-10 w-full truncate bg-gradient-to-t from-black/80 via-black/40 to-transparent px-1.5 pb-1 pt-4 text-center text-[10px] font-semibold text-white">
                {formatPresenterLabel(presenterLabel)}
              </span>
            </>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-muted">
              <UserRound className="size-5" aria-hidden="true" />
              <span className="text-[10px] font-medium leading-3">Presenter</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 4. Talking Head + Demo Living 9:16 Stage (2-scene switcher: Hook vs Demo)
  if (mode === "talking_head") {
    const showingDemo = talkingHeadScene === "demo";
    const visualUrl = showingDemo
      ? demoMediaUrl
      : presenterImageUrl ?? referencePosterUrl;

    return (
      <div
        data-explore-stage="talking_head"
        data-stage-scene={talkingHeadScene}
        className={cn(
          "relative flex w-full max-w-[288px] flex-col justify-between overflow-hidden rounded-[24px] border border-border/80 bg-card shadow-xl",
          frameAspect,
          className,
        )}
      >
        {visualUrl ? (
          showingDemo && demoMediaKind !== "image" ? (
            <video
              key={visualUrl}
              src={visualUrl}
              muted
              playsInline
              preload="metadata"
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <img
              src={imagePickerThumbnailUrl(visualUrl)}
              alt={showingDemo ? (demoMediaLabel ?? "App demo") : (presenterLabel ?? referenceTitle ?? "Talking head preview")}
              className="absolute inset-0 h-full w-full object-cover"
            />
          )
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.06),transparent_65%)]" />
        )}

        <div className="relative z-10 flex items-center justify-between gap-2 p-3">
          <span className="rounded-full border border-white/10 bg-black/65 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
            {showingDemo ? "Part 2 · App Demo" : "Part 1 · Hook"}
          </span>
          {showingDemo && demoAudioLabel ? (
            <span className="rounded-full bg-black/65 px-2 py-0.5 text-[11px] text-white/85">
              {demoAudioLabel}
            </span>
          ) : referenceViewsLabel ? (
            <span className="rounded-full bg-black/65 px-2 py-0.5 text-[11px] text-white/85">
              {referenceViewsLabel}
            </span>
          ) : null}
        </div>

        {!visualUrl ? (
          <div className="relative z-10 my-auto flex flex-col items-center gap-2 px-5 text-center">
            <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-border/70 bg-card-muted text-muted">
              {showingDemo ? <Film className="size-5" aria-hidden="true" /> : <UserRound className="size-5" aria-hidden="true" />}
            </span>
            <p className="text-xs font-medium text-foreground-strong">
              {showingDemo ? "Add your app demo clip" : "Pick a viral hook or presenter"}
            </p>
            <p className="text-[11px] leading-4 text-muted">
              {showingDemo
                ? "Plays right after your talking-head hook."
                : "Choose a presenter face or browse viral talking-head examples."}
            </p>
            {!showingDemo && onClickEmptyViral ? (
              <button
                type="button"
                onClick={onClickEmptyViral}
                className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card-muted px-3 text-xs font-medium text-foreground hover:border-foreground/30"
              >
                <Play className="size-3" aria-hidden="true" />
                Browse viral library
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="relative z-10 p-3 pb-4">
          {safeCaption ? (
            <div className="mx-auto max-w-[94%] rounded-lg bg-black/75 px-3 py-1.5 text-center text-xs font-semibold leading-snug text-white shadow-md backdrop-blur-xs">
              {safeCaption}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // 5. Hook Video & Text on Screen Living 9:16 Stage
  const alignClass =
    wallTextPosition === "top"
      ? "justify-start pt-14"
      : wallTextPosition === "bottom"
        ? "justify-end pb-10"
        : "justify-center";
  const stageImage = presenterImageUrl && mode === "hook" && !referencePosterUrl ? presenterImageUrl : referencePosterUrl ?? presenterImageUrl;

  return (
    <div
      data-explore-stage={mode}
      className={cn(
        "relative flex w-full max-w-[288px] flex-col overflow-hidden rounded-[24px] border border-border/80 bg-card shadow-xl",
        frameAspect,
        className,
      )}
    >
      {referenceVideoUrl && mode === "hook" && !presenterImageUrl ? (
        <video
          key={referenceVideoUrl}
          src={referenceVideoUrl}
          poster={referencePosterUrl ?? undefined}
          muted
          loop
          playsInline
          preload="metadata"
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : stageImage ? (
        <img
          src={imagePickerThumbnailUrl(stageImage)}
          alt={referenceTitle ?? "Video preview"}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.06),transparent_65%)]" />
      )}

      <div className="relative z-10 flex items-center justify-between gap-2 p-3">
        <span className="truncate rounded-full border border-white/10 bg-black/65 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
          {referenceTitle ?? (mode === "wall_text" ? "Text on screen · 9:16" : "Hook video · 9:16")}
        </span>
        {referenceViewsLabel ? (
          <span className="shrink-0 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white/90">
            {referenceViewsLabel}
          </span>
        ) : null}
      </div>

      {/* Text on Screen: live overlay rendered right on the 9:16 stage */}
      {mode === "wall_text" && safeCaption ? (
        <div className={cn("relative z-10 flex flex-1 flex-col px-4", alignClass)}>
          <div className="rounded-xl bg-black/60 px-3.5 py-2.5 text-center text-sm font-bold leading-snug text-white shadow-lg backdrop-blur-[2px]">
            {safeCaption}
          </div>
        </div>
      ) : !stageImage && !referenceVideoUrl ? (
        <div className="relative z-10 my-auto flex flex-col items-center gap-2 px-5 text-center">
          <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-border/70 bg-card-muted text-muted">
            <Film className="size-5" aria-hidden="true" />
          </span>
          <p className="text-xs font-medium text-foreground-strong">
            {mode === "wall_text" ? "Preview your text & scene here" : "Pick a viral hook to recreate"}
          </p>
          <p className="text-[11px] leading-4 text-muted">
            {mode === "wall_text"
              ? "Generate an aesthetic background or upload your own clip."
              : "Choose a viral example or upload your own opening clip."}
          </p>
          {onClickEmptyViral ? (
            <button
              type="button"
              onClick={onClickEmptyViral}
              className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card-muted px-3 text-xs font-medium text-foreground hover:border-foreground/30"
            >
              <Play className="size-3" aria-hidden="true" />
              Browse viral library
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* When recreating a Hook with an influencer attached, show a crisp face badge */}
      {mode === "hook" && presenterImageUrl && referencePosterUrl ? (
        <div className="relative z-10 m-3 mt-auto flex items-center gap-2 self-start rounded-full border border-white/20 bg-black/70 p-1 pr-2.5 backdrop-blur-xs">
          <img
            src={imagePickerThumbnailUrl(presenterImageUrl)}
            alt={presenterLabel ?? "Selected influencer"}
            className="size-7 rounded-full object-cover"
          />
          <span className="text-[11px] font-medium text-white">
            {presenterLabel ?? "Influencer matched"}
          </span>
        </div>
      ) : null}
    </div>
  );
}
