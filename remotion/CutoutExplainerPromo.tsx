import React, { useEffect, useState } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { CursorActor } from "./effects/CursorActor";
import { StackedKineticTypography } from "./effects/StackedKineticTypography";

/**
 * CutoutExplainerPromo — Flagship 6.00-Second (180 Frames @ 30fps, 1920x1080) Explore Cover Promo
 *
 * Showcases all three authentic, relatable real-world Cutout Explainer backgrounds:
 *   1. Real Web App Demo — User-trimmed vertical footage (DEMO_(online-video-cutter.com).mp4,
 *      HLG->BT.709 tonemapped @ 30fps: live AI prompt typing -> AI agent build checklist)
 *   2. Sleek Mobile App Demo — iOS Dynamic Island, animated 88% daily goal ring & frosted glass cards
 *   3. Real-World Viral Data Sankey — Bright white panning Sankey flow modeled directly on viral
 *      cutout data explainers (Sent -> Delivered / Replied) for crisp light/dark visual rhythm
 *
 * Timeline (180 frames = 6.00s @ 30fps):
 * - Beat 0 (f0–f44,   0.00s–1.47s): Iconic Frame-0 Poster (Real Web Demo center + live cutout BR +
 *                                   Mobile App left flank + Viral Data Sankey right flank)
 * - Beat 1 (f45–f81,  1.50s–2.70s): Dynamic Screen Swap + Corner-Hop (Cursor clicks [CORNER-HOP] ->
 *                                   spring swipe to Mobile App Demo + presenter hops BR -> BL)
 * - Beat 2 (f82–f107, 2.73s–3.57s): Viral Data Sankey + Hop Back (Panning white Sankey chart +
 *                                   presenter springs BL -> BR)
 * - Beat 3 (f108–f134, 3.60s–4.47s): Dual-Card Split (Real Web Demo left + Mobile App right)
 * - Beat 4 (f135–f179, 4.50s–6.00s): Kinetic Hero Finale (Flanking Web Demo + Mobile App cards
 *                                    framing fixed VIDMAKE • CUTOUT EXPLAINER lockup)
 */

export const CUTOUT_EXPLAINER_PROMO_FRAMES = 180; // 6.00s @ 30 FPS

const ELECTRIC_MINT = "#00E5A0";
const MINT_DEEP = "#059669";
const ICE_CYAN = "#38BDF8";
const ROSE_SANKEY = "#E879B9";
const INK_DARK = "#07080C";

const DISPLAY_FONT =
  "'Clash Display', 'Cabinet Grotesk', Inter, -apple-system, BlinkMacSystemFont, sans-serif";
const BODY_FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const MONO_FONT = "'JetBrains Mono', 'SFMono-Regular', Consolas, monospace";

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const CARD_W = 436;
const CARD_H = 775;

// Choreography keyframe constants
export const BEAT1_START = 45;
export const CORNER_HOP_CLICK_FRAME = 50;
export const BEAT2_START = 82;
export const BEAT3_START = 108;
export const FINALE_START = 135;

const PRESENTER_FRAME_COUNT = 180;
const WEB_DEMO_FRAME_COUNT = 125;

function presenterFramePath(index: number): string {
  const safe =
    ((Math.floor(index) % PRESENTER_FRAME_COUNT) + PRESENTER_FRAME_COUNT) %
    PRESENTER_FRAME_COUNT;
  return staticFile(
    `explore/covers/sources/cutout/presenter/frame_${String(safe).padStart(3, "0")}.webp`
  );
}

function webDemoFramePath(index: number): string {
  const safe =
    ((Math.floor(index) % WEB_DEMO_FRAME_COUNT) + WEB_DEMO_FRAME_COUNT) %
    WEB_DEMO_FRAME_COUNT;
  return staticFile(
    `explore/covers/sources/cutout/demo/frame_${String(safe).padStart(3, "0")}.webp`
  );
}

/* ------------------------------------------------------------------------ */
/* Deterministic Offline Font Loader (JetBrains Mono)                       */
/* ------------------------------------------------------------------------ */

const useLocalStudioFonts = () => {
  const [handle] = useState(() => delayRender("Loading JetBrains Mono"));

  useEffect(() => {
    let cancelled = false;
    const loadAll = async () => {
      try {
        const mono = new FontFace(
          "JetBrains Mono",
          `url(${staticFile("fonts/jetbrains-mono-700.woff2")}) format("woff2")`,
          { style: "normal", weight: "700" }
        );
        const loaded = await mono.load();
        if (!cancelled) {
          document.fonts.add(loaded);
        }
      } catch {
        // Fallback fonts remain active if FontFace API throws in non-browser environment
      } finally {
        if (!cancelled) continueRender(handle);
      }
    };
    loadAll();
    return () => {
      cancelled = true;
    };
  }, [handle]);
};

/* ------------------------------------------------------------------------ */
/* Reusable Icons & Silky Die-Cut Sticker Outline Filter                    */
/* ------------------------------------------------------------------------ */

const SwapArrowsIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 24,
  color = ELECTRIC_MINT,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={2.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flexShrink: 0 }}
  >
    <path d="M7 16l-4-4 4-4" />
    <path d="M3 12h18" />
    <path d="M17 8l4 4-4 4" />
  </svg>
);

const CheckCircleIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 24,
  color = ELECTRIC_MINT,
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
    <circle cx="12" cy="12" r="10" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="2" />
    <path
      d="M8 12.4l2.7 2.7L16.4 9.4"
      stroke={color}
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const BoltCircleIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 24,
  color = ICE_CYAN,
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
    <circle cx="12" cy="12" r="10" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="2" />
    <path d="M13 6.5L8.2 13h3.6l-.8 4.5 4.8-6.5h-3.6l.8-4.5z" fill={color} />
  </svg>
);

/**
 * Silky-smooth 4px white die-cut vinyl sticker outline filter.
 * Soft anti-aliased transfer curve prevents hair stair-stepping at 768x432 over dark & light UIs.
 */
const StickerOutlineFilterDefs: React.FC = () => (
  <svg
    width="0"
    height="0"
    style={{ position: "absolute", width: 0, height: 0, pointerEvents: "none" }}
    aria-hidden="true"
  >
    <defs>
      <filter
        id="cutout-sticker-outline"
        x="-14%"
        y="-14%"
        width="128%"
        height="128%"
        colorInterpolationFilters="sRGB"
      >
        <feMorphology in="SourceAlpha" operator="dilate" radius="4.3" result="dilated" />
        <feGaussianBlur in="dilated" stdDeviation="1.25" result="smoothed" />
        <feComponentTransfer in="smoothed" result="crispMask">
          <feFuncA type="linear" slope="13" intercept="-5.2" />
        </feComponentTransfer>
        <feFlood floodColor="#FFFFFF" floodOpacity="1" result="whiteFill" />
        <feComposite in="whiteFill" in2="crispMask" operator="in" result="whiteOutline" />
        <feMerge>
          <feMergeNode in="whiteOutline" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  </svg>
);

/* ------------------------------------------------------------------------ */
/* SCREEN 1: Real Web App Demo (User-Trimmed DEMO_(online-video-cutter).mp4)*/
/* ------------------------------------------------------------------------ */

const RealWebDemoScreen: React.FC<{
  frame: number;
  clipStart: number;
  clipEnd: number;
  enterFrame?: number;
  pushScale?: number;
  speed?: number;
}> = ({
  frame,
  clipStart,
  clipEnd,
  enterFrame = 0,
  pushScale = 0.032,
  speed = 1,
}) => {
  const rel = Math.max(0, frame - enterFrame);
  const span = Math.max(1, clipEnd - clipStart);
  const rawOffset = Math.floor(rel * speed);
  const demoIndex = clipStart + Math.min(span, rawOffset);

  const zoomProgress = Math.min(1, rel / Math.max(1, span));
  const scale = 1.01 + zoomProgress * pushScale;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: "#0B0D12",
        overflow: "hidden",
      }}
    >
      <Img
        src={webDemoFramePath(demoIndex)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${scale.toFixed(4)})`,
          transformOrigin: "50% 42%",
          display: "block",
        }}
      />
      {/* Subtle lower-edge contrast scrim so the white-outlined cutout presenter pops cleanly */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(7, 8, 12, 0.14) 0%, rgba(7, 8, 12, 0) 20%, rgba(7, 8, 12, 0) 64%, rgba(7, 8, 12, 0.42) 100%)",
          pointerEvents: "none",
        }}
      />
    </div>
  );
};

/* ------------------------------------------------------------------------ */
/* SCREEN 2: Sleek Dark Glass Mobile App Demo (Kept as Requested!)          */
/* ------------------------------------------------------------------------ */

const DarkMobileAppScreen: React.FC<{
  frame: number;
  enterFrame?: number;
  statsSide?: "left" | "right";
}> = ({ frame, enterFrame = 0, statsSide = "right" }) => {
  const { fps } = useVideoConfig();
  const rel = Math.max(0, frame - enterFrame);

  const ringSpr = spring({
    frame: rel,
    fps,
    config: { damping: 14, mass: 0.65, stiffness: 150 },
  });
  const pct = Math.round(interpolate(ringSpr, [0, 1], [33, 88], CLAMP));
  const r = 68;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - pct / 100);

  const card1Spr = spring({
    frame: Math.max(0, rel - 3),
    fps,
    config: { damping: 13, mass: 0.42, stiffness: 280 },
  });
  const card2Spr = spring({
    frame: Math.max(0, rel - 7),
    fps,
    config: { damping: 13, mass: 0.42, stiffness: 280 },
  });
  const card3Spr = spring({
    frame: Math.max(0, rel - 11),
    fps,
    config: { damping: 13, mass: 0.42, stiffness: 280 },
  });

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "linear-gradient(170deg, #0E172A 0%, #080C17 55%, #07131E 100%)",
        display: "flex",
        flexDirection: "column",
        fontFamily: BODY_FONT,
        overflow: "hidden",
      }}
    >
      {/* Ambient Mint & Cyan Glass Orbs */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(circle at 50% 18%, rgba(0, 229, 160, 0.2) 0%, rgba(0, 229, 160, 0) 46%), radial-gradient(circle at 86% 78%, rgba(56, 189, 248, 0.16) 0%, rgba(56, 189, 248, 0) 46%)",
          pointerEvents: "none",
        }}
      />

      {/* iOS Status Bar + Dynamic Island */}
      <div
        style={{
          position: "relative",
          padding: "16px 24px 0",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          zIndex: 2,
        }}
      >
        <span style={{ fontWeight: 700, fontSize: 14, color: "#FFFFFF" }}>9:41</span>
        <div
          style={{
            width: 96,
            height: 24,
            borderRadius: 999,
            backgroundColor: "#020408",
            border: "1px solid rgba(255,255,255,0.1)",
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            paddingRight: 8,
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              backgroundColor: ELECTRIC_MINT,
              boxShadow: "0 0 8px rgba(0, 229, 160, 0.8)",
            }}
          />
        </div>
        <svg width="46" height="14" viewBox="0 0 46 14" fill="none">
          <rect x="0" y="8" width="3.5" height="5" rx="1" fill="#FFFFFF" />
          <rect x="5" y="5.5" width="3.5" height="7.5" rx="1" fill="#FFFFFF" />
          <rect x="10" y="3" width="3.5" height="10" rx="1" fill="#FFFFFF" />
          <rect x="15" y="1" width="3.5" height="12" rx="1" fill="#FFFFFF" fillOpacity="0.45" />
          <rect x="23" y="2" width="19" height="10" rx="3" stroke="#FFFFFF" strokeWidth="1.4" />
          <rect x="25.5" y="4.5" width="13" height="5" rx="1.2" fill={ELECTRIC_MINT} />
          <rect x="43" y="4.8" width="2.2" height="4.4" rx="1" fill="#FFFFFF" />
        </svg>
      </div>

      {/* Hero Glowing Circular Progress Ring (33% -> 88%) */}
      <div
        style={{
          position: "relative",
          marginTop: 14,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          zIndex: 2,
        }}
      >
        <div style={{ position: "relative", width: 170, height: 170 }}>
          <svg
            width="170"
            height="170"
            viewBox="0 0 170 170"
            style={{
              transform: "rotate(-90deg)",
              filter: "drop-shadow(0 0 16px rgba(0, 229, 160, 0.42))",
            }}
          >
            <defs>
              <linearGradient id="ringMintCyan" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={ELECTRIC_MINT} />
                <stop offset="100%" stopColor={ICE_CYAN} />
              </linearGradient>
            </defs>
            <circle
              cx="85"
              cy="85"
              r={r}
              fill="rgba(255, 255, 255, 0.03)"
              stroke="rgba(255, 255, 255, 0.1)"
              strokeWidth="14"
            />
            <circle
              cx="85"
              cy="85"
              r={r}
              fill="none"
              stroke="url(#ringMintCyan)"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span
              style={{
                fontFamily: BODY_FONT,
                fontWeight: 900,
                fontSize: 44,
                lineHeight: 1,
                color: "#FFFFFF",
                letterSpacing: "-0.04em",
              }}
            >
              {pct}%
            </span>
            <span
              style={{
                marginTop: 4,
                fontFamily: MONO_FONT,
                fontWeight: 700,
                fontSize: 10.5,
                letterSpacing: "0.1em",
                color: ELECTRIC_MINT,
              }}
            >
              DAILY GOAL
            </span>
          </div>
        </div>
      </div>

      {/* Spring-Entering Frosted Glass Cards */}
      <div
        style={{
          position: "relative",
          marginTop: 112,
          padding: "0 18px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
          zIndex: 2,
        }}
      >
        <div
          style={{
            padding: "14px 16px",
            borderRadius: 18,
            backgroundColor: "rgba(255, 255, 255, 0.065)",
            border: "1.5px solid rgba(255, 255, 255, 0.14)",
            boxShadow: "0 16px 36px rgba(0, 0, 0, 0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            transform: `translate3d(0, ${interpolate(card1Spr, [0, 1], [26, 0])}px, 0) scale(${interpolate(card1Spr, [0, 1], [0.92, 1])})`,
            opacity: interpolate(card1Spr, [0, 0.4], [0, 1], CLAMP),
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <CheckCircleIcon size={28} color={ELECTRIC_MINT} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 15, color: "#FFFFFF" }}>
                Hook Video Published
              </div>
              <div style={{ fontSize: 12, color: "rgba(255, 255, 255, 0.56)", marginTop: 2 }}>
                Auto-captions • 60fps export
              </div>
            </div>
          </div>
          <span
            style={{
              padding: "4px 10px",
              borderRadius: 999,
              backgroundColor: "rgba(0, 229, 160, 0.16)",
              border: "1px solid rgba(0, 229, 160, 0.4)",
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 12,
              color: ELECTRIC_MINT,
            }}
          >
            +340%
          </span>
        </div>

        <div
          style={{
            padding: "14px 16px",
            borderRadius: 18,
            backgroundColor: "rgba(255, 255, 255, 0.065)",
            border: "1.5px solid rgba(255, 255, 255, 0.14)",
            boxShadow: "0 16px 36px rgba(0, 0, 0, 0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            transform: `translate3d(0, ${interpolate(card2Spr, [0, 1], [26, 0])}px, 0) scale(${interpolate(card2Spr, [0, 1], [0.92, 1])})`,
            opacity: interpolate(card2Spr, [0, 0.4], [0, 1], CLAMP),
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <BoltCircleIcon size={28} color={ICE_CYAN} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 15, color: "#FFFFFF" }}>
                Retention Spike
              </div>
              <div style={{ fontSize: 12, color: "rgba(255, 255, 255, 0.56)", marginTop: 2 }}>
                Top 2% creator pacing
              </div>
            </div>
          </div>
          <span
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 15,
              color: ICE_CYAN,
            }}
          >
            94/100
          </span>
        </div>

        <div
          style={{
            alignSelf: statsSide === "right" ? "flex-end" : "flex-start",
            width: 194,
            marginTop: 6,
            padding: "14px 16px",
            borderRadius: 18,
            background:
              "linear-gradient(145deg, rgba(0, 229, 160, 0.15) 0%, rgba(56, 189, 248, 0.09) 100%)",
            border: "1.5px solid rgba(0, 229, 160, 0.36)",
            boxShadow: "0 16px 34px rgba(0, 0, 0, 0.4)",
            transform: `translate3d(0, ${interpolate(card3Spr, [0, 1], [24, 0])}px, 0) scale(${interpolate(card3Spr, [0, 1], [0.9, 1])})`,
            opacity: interpolate(card3Spr, [0, 0.4], [0, 1], CLAMP),
          }}
        >
          <div
            style={{
              fontFamily: MONO_FONT,
              fontWeight: 700,
              fontSize: 10.5,
              color: ELECTRIC_MINT,
              letterSpacing: "0.08em",
            }}
          >
            ACTIVE VIEWERS
          </div>
          <div
            style={{
              marginTop: 4,
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
            }}
          >
            <span style={{ fontWeight: 900, fontSize: 28, color: "#FFFFFF", lineHeight: 1 }}>
              14.2K
            </span>
            <svg width="58" height="32" viewBox="0 0 58 32" fill="none">
              {[12, 20, 16, 26, 22, 30].map((h, i) => {
                const animH = h + Math.sin(frame * 0.3 + i * 1.1) * 2.5;
                return (
                  <rect
                    key={i}
                    x={i * 10}
                    y={32 - animH}
                    width="6"
                    height={animH}
                    rx="3"
                    fill={i >= 4 ? ELECTRIC_MINT : ICE_CYAN}
                  />
                );
              })}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------------ */
/* SCREEN 3: Real-World Viral Cutout Data Sankey (Composio/SankeyMATIC style)*/
/* ------------------------------------------------------------------------ */

const ViralSankeyDataScreen: React.FC<{
  frame: number;
  enterFrame?: number;
}> = ({ frame, enterFrame = 0 }) => {
  const rel = Math.max(0, frame - enterFrame);
  // Smooth horizontal pan mimicking real viral SankeyMATIC screen recordings
  const panX = interpolate(rel, [0, 28], [0, -196], CLAMP);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: "#FFFFFF",
        display: "flex",
        flexDirection: "column",
        fontFamily: BODY_FONT,
        overflow: "hidden",
      }}
    >
      {/* Top Viral Data Context Header */}
      <div
        style={{
          padding: "24px 20px 10px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 6,
          zIndex: 4,
        }}
      >
        <div
          style={{
            padding: "5px 14px",
            borderRadius: 999,
            backgroundColor: "#FDF2F8",
            border: "1.5px solid #F9A8D4",
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: 11.5,
            color: "#9D174D",
            letterSpacing: "0.06em",
          }}
        >
          OUTREACH FUNNEL • 5.3M SENT
        </div>
        <div
          style={{
            fontFamily: BODY_FONT,
            fontWeight: 900,
            fontSize: 28,
            lineHeight: 1.08,
            letterSpacing: "-0.03em",
            color: "#0F172A",
            textAlign: "center",
          }}
        >
          5,315,357 Emails Sent
        </div>
      </div>

      {/* Panning Full-Bleed Viral Sankey Canvas (Modeled directly on real Composio cutout videos) */}
      <div
        style={{
          position: "relative",
          flex: 1,
          width: "100%",
          overflow: "hidden",
        }}
      >
        <svg
          width="660"
          height="540"
          viewBox="0 0 660 540"
          fill="none"
          style={{
            position: "absolute",
            top: 22,
            left: panX,
          }}
        >
          <defs>
            <linearGradient id="sankeyPinkMain" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={ROSE_SANKEY} stopOpacity="0.62" />
              <stop offset="100%" stopColor="#F472B6" stopOpacity="0.46" />
            </linearGradient>
            <linearGradient id="sankeyMintReply" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={ELECTRIC_MINT} stopOpacity="0.72" />
              <stop offset="100%" stopColor={MINT_DEEP} stopOpacity="0.58" />
            </linearGradient>
            <linearGradient id="sankeyCyanConv" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={ICE_CYAN} stopOpacity="0.65" />
              <stop offset="100%" stopColor="#2563EB" stopOpacity="0.52" />
            </linearGradient>
          </defs>

          {/* Sweeping Sankey Ribbons: Sent -> Delivered (top) & Left On Seen (bottom) */}
          <path
            d="M 152 146 C 242 146, 260 112, 344 112"
            stroke="url(#sankeyPinkMain)"
            strokeWidth="128"
          />
          <path
            d="M 152 322 C 242 322, 260 368, 344 368"
            stroke="url(#sankeyPinkMain)"
            strokeWidth="94"
          />

          {/* Secondary Ribbons: Delivered -> Replied (Mint) & Booked Calls (Cyan) */}
          <path
            d="M 358 100 C 446 100, 466 86, 548 86"
            stroke="url(#sankeyMintReply)"
            strokeWidth="62"
          />
          <path
            d="M 358 164 C 446 164, 466 218, 548 218"
            stroke="url(#sankeyCyanConv)"
            strokeWidth="36"
          />

          {/* Stage 1 Bar: Emails Sent */}
          <rect x="138" y="80" width="16" height="310" rx="3" fill="#DB2777" />
          <text
            x="126"
            y="214"
            textAnchor="end"
            fill="#0F172A"
            fontSize="18"
            fontWeight="800"
            fontFamily="Inter, sans-serif"
          >
            Emails Sent
          </text>
          <text
            x="126"
            y="238"
            textAnchor="end"
            fill="#334155"
            fontSize="18"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            5,315,357
          </text>

          {/* Stage 2 Top Bar: Delivered */}
          <rect x="344" y="48" width="16" height="148" rx="3" fill="#64748B" />
          <text
            x="372"
            y="96"
            textAnchor="start"
            fill="#0F172A"
            fontSize="18"
            fontWeight="800"
            fontFamily="Inter, sans-serif"
          >
            Delivered
          </text>
          <text
            x="372"
            y="120"
            textAnchor="start"
            fill="#334155"
            fontSize="18"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            3,032,323
          </text>

          {/* Stage 2 Bottom Bar: Left On Seen */}
          <rect x="344" y="320" width="16" height="100" rx="3" fill="#CA8A04" />
          <text
            x="372"
            y="366"
            textAnchor="start"
            fill="#0F172A"
            fontSize="18"
            fontWeight="800"
            fontFamily="Inter, sans-serif"
          >
            Left On Seen
          </text>
          <text
            x="372"
            y="390"
            textAnchor="start"
            fill="#334155"
            fontSize="18"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            2,133,000
          </text>

          {/* Stage 3 Top Bar: Replied */}
          <rect x="548" y="54" width="16" height="66" rx="3" fill={MINT_DEEP} />
          <text
            x="574"
            y="84"
            textAnchor="start"
            fill="#0F172A"
            fontSize="17"
            fontWeight="800"
            fontFamily="Inter, sans-serif"
          >
            Replied
          </text>
          <text
            x="574"
            y="106"
            textAnchor="start"
            fill={MINT_DEEP}
            fontSize="17"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            412,840
          </text>

          {/* Stage 3 Mid Bar: Paid */}
          <rect x="548" y="200" width="16" height="38" rx="3" fill="#2563EB" />
          <text
            x="574"
            y="218"
            textAnchor="start"
            fill="#0F172A"
            fontSize="17"
            fontWeight="800"
            fontFamily="Inter, sans-serif"
          >
            Converted
          </text>
          <text
            x="574"
            y="240"
            textAnchor="start"
            fill="#2563EB"
            fontSize="17"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            68,420
          </text>
        </svg>
      </div>

      {/* Minimal Authentic Mobile Browser Pill at Bottom-Left (Balances BR Cutout Presenter) */}
      <div
        style={{
          position: "absolute",
          left: 18,
          bottom: 22,
          padding: "9px 16px",
          borderRadius: 999,
          backgroundColor: "#F1F5F9",
          border: "1.5px solid #CBD5E1",
          display: "flex",
          alignItems: "center",
          gap: 8,
          zIndex: 5,
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            backgroundColor: ELECTRIC_MINT,
          }}
        />
        <span
          style={{
            fontFamily: MONO_FONT,
            fontWeight: 700,
            fontSize: 12,
            color: "#334155",
          }}
        >
          sankey-flow.live
        </span>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------------ */
/* CutoutPresenter (Pre-Keyed Transparent RGBA Presenter + White Sticker)   */
/* ------------------------------------------------------------------------ */

const CutoutPresenter: React.FC<{
  frameIndex: number;
  /** 0 = Bottom-Left flush, 1 = Bottom-Right flush */
  horizontalPos: number;
  hopLift?: number;
  hopTilt?: number;
  width?: number;
  mirror?: boolean;
}> = ({
  frameIndex,
  horizontalPos,
  hopLift = 0,
  hopTilt = 0,
  width = 252,
  mirror = false,
}) => {
  const height = Math.round(width * (724 / 540));
  const leftPx = interpolate(horizontalPos, [0, 1], [-14, CARD_W - width + 14]);
  const bottomPx = -32 + hopLift * 14;
  const microBreatheY = Math.sin(frameIndex * 0.14) * 1.4;

  return (
    <div
      data-cutout-presenter="live"
      style={{
        position: "absolute",
        left: leftPx,
        bottom: bottomPx,
        width,
        height,
        transform: `translate3d(0, ${microBreatheY.toFixed(2)}px, 0) rotate(${hopTilt.toFixed(2)}deg) scaleX(${mirror ? -1 : 1})`,
        transformOrigin: "50% 85%",
        pointerEvents: "none",
        zIndex: 45,
        filter: "drop-shadow(0 16px 28px rgba(0, 0, 0, 0.5))",
      }}
    >
      <Img
        src={presenterFramePath(frameIndex)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          filter: "url(#cutout-sticker-outline)",
          display: "block",
        }}
      />
    </div>
  );
};

/* ------------------------------------------------------------------------ */
/* On-Card Viral Explainer Caption                                          */
/* ------------------------------------------------------------------------ */

const OnCardCaption: React.FC<{
  line1: string;
  highlight: string;
  enterFrame: number;
  frame: number;
  fps: number;
  accentBg?: string;
  accentText?: string;
  top?: number;
  isStaticAtZero?: boolean;
  opacity?: number;
}> = ({
  line1,
  highlight,
  enterFrame,
  frame,
  fps,
  accentBg = ELECTRIC_MINT,
  accentText = INK_DARK,
  top = 248,
  isStaticAtZero = false,
  opacity = 1,
}) => {
  if (opacity <= 0.01) return null;
  const rel = Math.max(0, frame - enterFrame);
  const spr = isStaticAtZero
    ? 1
    : spring({
        frame: rel,
        fps,
        config: { damping: 12, mass: 0.36, stiffness: 360 },
      });
  const scale = interpolate(spr, [0, 1], [0.84, 1], CLAMP);
  const y = interpolate(spr, [0, 1], [12, 0], CLAMP);

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 5,
        transform: `translate3d(0, ${y}px, 0) scale(${scale})`,
        opacity,
        zIndex: 40,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          padding: "4px 14px",
          borderRadius: 9,
          backgroundColor: "rgba(7, 8, 12, 0.92)",
          border: "1.5px solid rgba(255, 255, 255, 0.24)",
          boxShadow: "0 12px 26px rgba(0, 0, 0, 0.48)",
          fontFamily: DISPLAY_FONT,
          fontWeight: 900,
          fontSize: 22,
          lineHeight: 1.04,
          letterSpacing: "-0.025em",
          color: "#FFFFFF",
          textTransform: "uppercase",
          whiteSpace: "nowrap",
        }}
      >
        {line1}
      </div>
      <div
        style={{
          padding: "4px 16px",
          borderRadius: 9,
          backgroundColor: accentBg,
          boxShadow: "0 12px 28px rgba(0, 229, 160, 0.34), 0 6px 14px rgba(0, 0, 0, 0.34)",
          transform: "rotate(-1.2deg)",
          fontFamily: DISPLAY_FONT,
          fontWeight: 900,
          fontSize: 24,
          lineHeight: 1.04,
          letterSpacing: "-0.025em",
          color: accentText,
          textTransform: "uppercase",
          whiteSpace: "nowrap",
        }}
      >
        {highlight}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------------ */
/* Flagship Unobstructed Top/Bottom Beat Display Band (Zero Fade on f=0!)   */
/* ------------------------------------------------------------------------ */

interface BeatBandConfig {
  start: number;
  end: number;
  topText: string;
  bottomText: string;
  bottomSlabBg?: string;
  bottomTextColor?: string;
  staticEnter?: boolean;
}

const BEAT_BANDS: readonly BeatBandConfig[] = [
  {
    start: 0,
    end: BEAT1_START,
    topText: "CUTOUT EXPLAINER",
    bottomText: "OVER YOUR DEMO",
    bottomSlabBg: ELECTRIC_MINT,
    bottomTextColor: INK_DARK,
    staticEnter: true,
  },
  {
    start: BEAT1_START,
    end: BEAT2_START,
    topText: "CORNER-HOP LIVE",
    bottomText: "ANY APP • ANY SCREEN",
    bottomTextColor: ICE_CYAN,
  },
  {
    start: BEAT2_START,
    end: BEAT3_START,
    topText: "HIGH CONVERTING",
    bottomText: "ZERO GREEN SCREEN",
    bottomSlabBg: ELECTRIC_MINT,
    bottomTextColor: INK_DARK,
  },
  {
    start: BEAT3_START,
    end: FINALE_START,
    topText: "WEB DEMO + MOBILE",
    bottomText: "READY TO POST",
    bottomSlabBg: ICE_CYAN,
    bottomTextColor: INK_DARK,
  },
];

const CutoutHeaderBand: React.FC<{ frame: number; fps: number }> = ({ frame, fps }) => {
  if (frame >= FINALE_START) return null;

  const band = BEAT_BANDS.find((b) => frame >= b.start && frame < b.end);
  if (!band) return null;

  const rel = frame - band.start;
  const enterSpr = band.staticEnter
    ? 1
    : spring({
        frame: rel,
        fps,
        config: { damping: 14, mass: 0.35, stiffness: 420 },
      });

  const scaleX = interpolate(enterSpr, [0, 0.7, 1], [1.14, 0.96, 1], CLAMP);
  const scaleY = interpolate(enterSpr, [0, 0.7, 1], [0.76, 1.04, 1], CLAMP);
  const yOffset = interpolate(enterSpr, [0, 1], [14, 0], CLAMP);
  const bandFadeIn = band.staticEnter ? 1 : interpolate(rel, [0, 4], [0, 1], CLAMP);
  const bandFadeOut =
    frame >= FINALE_START - 8
      ? interpolate(frame, [FINALE_START - 8, FINALE_START - 1], [1, 0], CLAMP)
      : 1;
  const opacity = bandFadeIn * bandFadeOut;

  return (
    <div
      data-beat-band={band.topText}
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        paddingTop: 32,
        paddingBottom: 28,
        opacity,
        pointerEvents: "none",
        zIndex: 70,
      }}
    >
      <div
        style={{
          fontFamily: DISPLAY_FONT,
          fontWeight: 900,
          fontSize: 80,
          lineHeight: 0.94,
          letterSpacing: "-0.04em",
          color: "#FFFFFF",
          textTransform: "uppercase",
          textShadow: "0 12px 34px rgba(0, 0, 0, 0.92)",
          transform: `translate3d(0, ${-yOffset}px, 0) scale(${scaleX}, ${scaleY})`,
          whiteSpace: "nowrap",
        }}
      >
        {band.topText}
      </div>

      <div style={{ transform: `translate3d(0, ${yOffset}px, 0) scale(${scaleX}, ${scaleY})` }}>
        {band.bottomSlabBg ? (
          <div
            style={{
              padding: "10px 36px",
              borderRadius: 12,
              backgroundColor: band.bottomSlabBg,
              transform: "rotate(-1.4deg) skewX(-5deg)",
              boxShadow:
                band.bottomSlabBg === ELECTRIC_MINT
                  ? "0 18px 46px rgba(0, 0, 0, 0.88), 0 0 34px rgba(0, 229, 160, 0.34)"
                  : "0 18px 46px rgba(0, 0, 0, 0.88), 0 0 34px rgba(56, 189, 248, 0.34)",
            }}
          >
            <span
              style={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 900,
                fontSize: 68,
                lineHeight: 0.96,
                letterSpacing: "-0.035em",
                color: band.bottomTextColor ?? INK_DARK,
                textTransform: "uppercase",
                whiteSpace: "nowrap",
                display: "block",
              }}
            >
              {band.bottomText}
            </span>
          </div>
        ) : (
          <div
            style={{
              fontFamily: DISPLAY_FONT,
              fontWeight: 900,
              fontSize: 70,
              lineHeight: 0.94,
              letterSpacing: "-0.04em",
              color: band.bottomTextColor ?? ICE_CYAN,
              textTransform: "uppercase",
              textShadow:
                "0 0 32px rgba(56, 189, 248, 0.32), 0 12px 34px rgba(0, 0, 0, 0.92)",
              whiteSpace: "nowrap",
            }}
          >
            {band.bottomText}
          </div>
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------------ */
/* Cursor Choreography (Beat 1: Clicks Floating [ CORNER-HOP ] Pill @ f50)  */
/* ------------------------------------------------------------------------ */

function getCursorPose(frame: number): {
  x: number;
  y: number;
  opacity: number;
  clickFrame?: number;
} {
  if (frame < 38 || frame > 66) {
    return { x: 560, y: 260, opacity: 0 };
  }

  const targetX = 432;
  const targetY = 12;

  let x = targetX;
  let y = targetY;
  let opacity = 1;

  if (frame < CORNER_HOP_CLICK_FRAME) {
    const p = interpolate(frame, [38, CORNER_HOP_CLICK_FRAME - 1], [0, 1], CLAMP);
    const eased = 1 - Math.pow(1 - p, 3);
    x = interpolate(eased, [0, 1], [620, targetX]);
    y = interpolate(eased, [0, 1], [250, targetY]);
    opacity = interpolate(frame, [38, 43], [0, 1], CLAMP);
  } else if (frame <= CORNER_HOP_CLICK_FRAME + 4) {
    x = targetX;
    y = targetY;
    opacity = 1;
  } else {
    const p = interpolate(frame, [CORNER_HOP_CLICK_FRAME + 4, 66], [0, 1], CLAMP);
    const eased = 1 - Math.pow(1 - p, 2.4);
    x = interpolate(eased, [0, 1], [targetX, 650]);
    y = interpolate(eased, [0, 1], [targetY, 220]);
    opacity = interpolate(frame, [58, 66], [1, 0], CLAMP);
  }

  const clickFrame =
    frame >= CORNER_HOP_CLICK_FRAME && frame <= CORNER_HOP_CLICK_FRAME + 10
      ? CORNER_HOP_CLICK_FRAME
      : undefined;

  return { x, y, opacity, clickFrame };
}

/* ------------------------------------------------------------------------ */
/* Main Flagship Composition                                                */
/* ------------------------------------------------------------------------ */

export const CutoutExplainerPromo: React.FC = () => {
  useLocalStudioFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cursor = getCursorPose(frame);

  // =========================================================================
  // GLOBAL CAMERA CHOREOGRAPHY
  // =========================================================================
  let cameraScale = 1.0;

  if (frame < BEAT1_START) {
    cameraScale = interpolate(frame, [0, BEAT1_START], [1.0, 1.015], CLAMP);
  } else if (frame >= BEAT1_START && frame < FINALE_START - 10) {
    cameraScale = 1.01;
  } else if (frame >= FINALE_START - 10 && frame < FINALE_START) {
    cameraScale = interpolate(frame, [FINALE_START - 10, FINALE_START - 1], [1.01, 1.12], CLAMP);
  } else {
    const endSpr = spring({
      frame: frame - FINALE_START,
      fps,
      config: { damping: 14, mass: 0.42, stiffness: 340 },
    });
    const finalPunch =
      frame >= 158
        ? interpolate(
            spring({ frame: frame - 158, fps, config: { damping: 11, mass: 0.48, stiffness: 260 } }),
            [0, 1],
            [0, 0.022]
          )
        : 0;
    cameraScale = interpolate(endSpr, [0, 1], [1.12, 1.0]) + finalPunch;
  }

  for (const impactF of [CORNER_HOP_CLICK_FRAME, BEAT2_START]) {
    if (frame >= impactF && frame <= impactF + 14) {
      cameraScale *= interpolate(
        frame - impactF,
        [0, 2, 6, 14],
        [1.0, 0.976, 1.022, 1.0],
        CLAMP
      );
    }
  }

  const finaleBlur =
    frame >= FINALE_START - 7 && frame <= FINALE_START + 4
      ? interpolate(frame, [FINALE_START - 7, FINALE_START - 1, FINALE_START + 4], [0, 4.4, 0], CLAMP)
      : 0;

  let bloomOpacity = 0;
  let bloomColor = "rgba(0, 229, 160, 0.28)";
  if (frame >= CORNER_HOP_CLICK_FRAME && frame <= CORNER_HOP_CLICK_FRAME + 20) {
    bloomOpacity = interpolate(frame - CORNER_HOP_CLICK_FRAME, [0, 4, 20], [0, 1, 0], CLAMP);
    bloomColor = "rgba(0, 229, 160, 0.30)";
  } else if (frame >= BEAT2_START && frame <= BEAT2_START + 18) {
    bloomOpacity = interpolate(frame - BEAT2_START, [0, 4, 18], [0, 0.85, 0], CLAMP);
    bloomColor = "rgba(56, 189, 248, 0.26)";
  }

  // =========================================================================
  // BEAT 0–2: CENTER SINGLE-CARD STAGE (f0–f107)
  // =========================================================================
  const showSingleStage = frame < BEAT3_START;

  const flankExit = interpolate(frame, [35, 45], [0, 1], CLAMP);
  const showFlanks = frame < 46;

  // Screen swipe tracks inside center 9:16 card:
  // Track 0: Real Web App Demo (DEMO_(online-video-cutter.com).mp4)
  // Track 1: Mobile App Demo (DarkMobileAppScreen @ f50)
  // Track 2: Viral Cutout Data Sankey (ViralSankeyDataScreen @ f82)
  const swapTo2Spr =
    frame >= CORNER_HOP_CLICK_FRAME
      ? spring({
          frame: frame - CORNER_HOP_CLICK_FRAME,
          fps,
          config: { damping: 14, mass: 0.45, stiffness: 250 },
        })
      : 0;
  const swapTo3Spr =
    frame >= BEAT2_START
      ? spring({
          frame: frame - BEAT2_START,
          fps,
          config: { damping: 14, mass: 0.45, stiffness: 260 },
        })
      : 0;

  const trackOffsetX = -(swapTo2Spr * CARD_W + swapTo3Spr * CARD_W);

  // Cutout Presenter corner-hop position: BR (1) -> BL (0 @ f50) -> BR (1 @ f82)
  const hop1Spr =
    frame >= CORNER_HOP_CLICK_FRAME
      ? spring({
          frame: frame - CORNER_HOP_CLICK_FRAME,
          fps,
          config: { damping: 12, mass: 0.48, stiffness: 230 },
        })
      : 0;
  const hop2Spr =
    frame >= BEAT2_START
      ? spring({
          frame: frame - BEAT2_START,
          fps,
          config: { damping: 12, mass: 0.48, stiffness: 245 },
        })
      : 0;

  const singlePresenterPos = 1 - hop1Spr + hop2Spr;
  const hop1Arc = Math.sin(Math.min(1, hop1Spr) * Math.PI);
  const hop2Arc = Math.sin(Math.min(1, hop2Spr) * Math.PI);
  const singleHopLift = Math.max(hop1Arc, hop2Arc);
  const singleHopTilt = -hop1Arc * 4.5 + hop2Arc * 4.5;

  const pillEnterSpr =
    frame >= 37
      ? spring({
          frame: frame - 37,
          fps,
          config: { damping: 13, mass: 0.4, stiffness: 300 },
        })
      : 0;
  const pillExitP = interpolate(frame, [74, 82], [0, 1], CLAMP);
  const pillPresence = pillEnterSpr * (1 - pillExitP);
  const centerCardX = interpolate(pillPresence, [0, 1], [0, -148]);
  const centerCardRotY = interpolate(pillPresence, [0, 1], [0, 7]);
  const centerCardRotZ = interpolate(pillPresence, [0, 1], [0, -1.2]);
  const isCornerHopClicked = frame >= CORNER_HOP_CLICK_FRAME;
  const cornerHopBtnPress =
    frame >= CORNER_HOP_CLICK_FRAME && frame <= CORNER_HOP_CLICK_FRAME + 9
      ? interpolate(frame - CORNER_HOP_CLICK_FRAME, [0, 2, 6, 9], [1.05, 0.87, 1.09, 1.0], CLAMP)
      : frame >= CORNER_HOP_CLICK_FRAME - 5 && frame < CORNER_HOP_CLICK_FRAME
        ? interpolate(frame, [CORNER_HOP_CLICK_FRAME - 5, CORNER_HOP_CLICK_FRAME], [1.0, 1.06], CLAMP)
        : 1.0;

  const centerRimGlow =
    (frame >= CORNER_HOP_CLICK_FRAME && frame < CORNER_HOP_CLICK_FRAME + 22) ||
    (frame >= BEAT2_START && frame < BEAT2_START + 18);

  // =========================================================================
  // BEAT 3 & BEAT 4: DUAL-CARD SPLIT (REAL WEB DEMO + MOBILE APP) -> FINALE
  // =========================================================================
  const showDualStage = frame >= BEAT3_START;
  const dualEnterSpr = showDualStage
    ? spring({
        frame: frame - BEAT3_START,
        fps,
        config: { damping: 12, mass: 0.42, stiffness: 320 },
      })
    : 0;
  const finaleSwingSpr =
    frame >= FINALE_START
      ? spring({
          frame: frame - FINALE_START,
          fps,
          config: { damping: 13, mass: 0.46, stiffness: 250 },
        })
      : 0;

  const dualOffsetX =
    interpolate(dualEnterSpr, [0, 1], [110, 305]) +
    interpolate(finaleSwingSpr, [0, 1], [0, 285]);
  const dualCardScale =
    interpolate(dualEnterSpr, [0, 1], [0.84, 0.85]) +
    interpolate(finaleSwingSpr, [0, 1], [0, 0.11]);
  const dualRotY = interpolate(finaleSwingSpr, [0, 1], [9, 11]);
  const dualRotZ = interpolate(finaleSwingSpr, [0, 1], [2.1, 2.8]);
  const dualBadgeOpacity =
    frame >= FINALE_START - 6
      ? interpolate(frame, [FINALE_START - 6, FINALE_START], [1, 0], CLAMP)
      : interpolate(dualEnterSpr, [0.25, 1], [0, 1], CLAMP);

  const eyebrowSpr =
    frame >= FINALE_START
      ? spring({
          frame: frame - FINALE_START,
          fps,
          config: { damping: 12, mass: 0.44, stiffness: 290 },
        })
      : 0;

  const activeBeat =
    frame < BEAT1_START
      ? "beat-0-frame0-web-demo"
      : frame < BEAT2_START
        ? "beat-1-mobile-corner-hop"
        : frame < BEAT3_START
          ? "beat-2-viral-sankey-data"
          : frame < FINALE_START
            ? "beat-3-dual-web-and-mobile"
            : "beat-4-hero-finale";

  return (
    <AbsoluteFill
      data-active-beat={activeBeat}
      style={{ backgroundColor: INK_DARK, overflow: "hidden" }}
    >
      <StickerOutlineFilterDefs />

      {/* Obsidian Studio Void + Electric Mint & Ice Cyan Ambient Aura */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(255, 255, 255, 0.048) 0%, rgba(10, 13, 20, 0.96) 62%, #06070B 100%)",
        }}
      />
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 22% 24%, rgba(0, 229, 160, 0.12) 0%, rgba(0, 229, 160, 0) 46%), radial-gradient(circle at 78% 76%, rgba(56, 189, 248, 0.10) 0%, rgba(56, 189, 248, 0) 48%)",
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(255, 255, 255, 0.022) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.022) 1px, transparent 1px)",
          backgroundSize: "80px 80px",
          opacity: 0.55,
        }}
      />

      {bloomOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(circle at 50% 50%, ${bloomColor} 0%, rgba(0, 0, 0, 0) 56%)`,
            opacity: bloomOpacity,
            pointerEvents: "none",
          }}
        />
      )}

      {/* MAIN CAMERA STAGE */}
      <AbsoluteFill
        style={{
          transform: `scale(${cameraScale})`,
          transformOrigin: "50% 50%",
          filter: finaleBlur > 0.2 ? `blur(${finaleBlur}px)` : "none",
        }}
      >
        {/* =============================================================== */}
        {/* BEAT 0–2: CENTER 9:16 CARD + FLANKS + [CORNER-HOP] CHOREOGRAPHY */}
        {/* =============================================================== */}
        {showSingleStage && (
          <AbsoluteFill>
            {/* Beat 0 Depth-Blurred Flanking Cards (Mobile App left + White Viral Sankey Data right) */}
            {showFlanks && (
              <>
                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    width: CARD_W,
                    height: CARD_H,
                    marginLeft: -CARD_W / 2,
                    marginTop: -CARD_H / 2,
                    transform: `perspective(1200px) translate3d(${interpolate(flankExit, [0, 1], [-368, -560])}px, 12px, 0) scale(${interpolate(flankExit, [0, 1], [0.73, 0.64])}) rotateY(14deg) rotate(-5.5deg)`,
                    opacity: (1 - flankExit) * 0.84,
                    borderRadius: 28,
                    overflow: "hidden",
                    border: "3px solid rgba(255, 255, 255, 0.42)",
                    boxShadow: "0 30px 70px rgba(0, 0, 0, 0.85)",
                    filter: "blur(3.0px) brightness(0.74)",
                    pointerEvents: "none",
                    zIndex: 10,
                  }}
                >
                  <DarkMobileAppScreen frame={frame + 24} enterFrame={0} />
                  <CutoutPresenter frameIndex={frame + 32} horizontalPos={0} width={244} />
                </div>

                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    width: CARD_W,
                    height: CARD_H,
                    marginLeft: -CARD_W / 2,
                    marginTop: -CARD_H / 2,
                    transform: `perspective(1200px) translate3d(${interpolate(flankExit, [0, 1], [368, 560])}px, 12px, 0) scale(${interpolate(flankExit, [0, 1], [0.73, 0.64])}) rotateY(-14deg) rotate(5.5deg)`,
                    opacity: (1 - flankExit) * 0.84,
                    borderRadius: 28,
                    overflow: "hidden",
                    border: "3px solid rgba(255, 255, 255, 0.42)",
                    boxShadow: "0 30px 70px rgba(0, 0, 0, 0.85)",
                    filter: "blur(3.0px) brightness(0.76)",
                    pointerEvents: "none",
                    zIndex: 10,
                  }}
                >
                  <ViralSankeyDataScreen frame={frame + 8} enterFrame={0} />
                </div>
              </>
            )}

            {/* Center Flagship 9:16 Live Cutout Explainer Card */}
            <div
              data-hero-card="cutout-single"
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: CARD_W,
                height: CARD_H,
                marginLeft: -CARD_W / 2,
                marginTop: -CARD_H / 2,
                transform: `perspective(1200px) translate3d(${centerCardX}px, -4px, 0) scale(0.89) rotateY(${centerCardRotY}deg) rotate(${centerCardRotZ}deg)`,
                borderRadius: 28,
                overflow: "hidden",
                backgroundColor: "#0B0D12",
                border: centerRimGlow ? `4px solid ${ELECTRIC_MINT}` : "4px solid #FFFFFF",
                boxShadow: centerRimGlow
                  ? "0 40px 96px rgba(0, 0, 0, 0.94), 0 0 46px rgba(0, 229, 160, 0.42)"
                  : "0 40px 96px rgba(0, 0, 0, 0.92), 0 0 36px rgba(0, 229, 160, 0.16)",
                zIndex: 30,
              }}
            >
              {/* Horizontal Swipe Carousel: Real Web Demo -> Mobile App Demo -> Viral Data Sankey */}
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: CARD_W * 3,
                  height: CARD_H,
                  transform: `translate3d(${trackOffsetX}px, 0, 0)`,
                  display: "flex",
                }}
              >
                {/* Track 0 (Beat 0): User-Trimmed Real Web Demo (Prompt Typing -> AI Checklist) */}
                <div style={{ position: "relative", width: CARD_W, height: CARD_H, flexShrink: 0 }}>
                  <RealWebDemoScreen
                    frame={frame}
                    clipStart={8}
                    clipEnd={90}
                    enterFrame={0}
                    speed={1.75}
                    pushScale={0.03}
                  />
                </div>
                {/* Track 1 (Beat 1): Sleek Mobile App Demo */}
                <div style={{ position: "relative", width: CARD_W, height: CARD_H, flexShrink: 0 }}>
                  <DarkMobileAppScreen frame={frame} enterFrame={CORNER_HOP_CLICK_FRAME} />
                </div>
                {/* Track 2 (Beat 2): Bright White Viral Cutout Data Sankey */}
                <div style={{ position: "relative", width: CARD_W, height: CARD_H, flexShrink: 0 }}>
                  <ViralSankeyDataScreen frame={frame} enterFrame={BEAT2_START} />
                </div>
              </div>

              {/* Clean Safe-Zone Viral Captions (Zero Overlap With UI or Presenter Face) */}
              {frame < CORNER_HOP_CLICK_FRAME + 3 && (
                <OnCardCaption
                  line1="DROP OVER"
                  highlight="ANY WEB DEMO"
                  enterFrame={0}
                  frame={frame}
                  fps={fps}
                  top={52}
                  isStaticAtZero={true}
                />
              )}
              {frame >= CORNER_HOP_CLICK_FRAME + 3 && frame < BEAT2_START + 2 && (
                <OnCardCaption
                  line1="CORNER-HOP"
                  highlight="MOBILE APP"
                  enterFrame={CORNER_HOP_CLICK_FRAME + 3}
                  frame={frame}
                  fps={fps}
                  accentBg={ICE_CYAN}
                  accentText={INK_DARK}
                  top={246}
                />
              )}
              {frame >= BEAT2_START + 2 && (
                <OnCardCaption
                  line1="VIRAL FORMAT"
                  highlight="BUILT TO CONVERT"
                  enterFrame={BEAT2_START + 2}
                  frame={frame}
                  fps={fps}
                  accentBg={ELECTRIC_MINT}
                  accentText={INK_DARK}
                  top={354}
                />
              )}

              {/* Silky White-Outlined Die-Cut Live Cutout Presenter (BR -> BL -> BR) */}
              <CutoutPresenter
                frameIndex={frame}
                horizontalPos={singlePresenterPos}
                hopLift={singleHopLift}
                hopTilt={singleHopTilt}
                width={254}
              />
            </div>

            {/* Beat 1 Sleek Floating [ CORNER-HOP ] Action Pill on Right */}
            {pillPresence > 0.01 && (
              <div
                data-action="corner-hop-pill"
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  transform: `translate3d(${interpolate(pillEnterSpr, [0, 1], [470, 390])}px, -4px, 0) translate(-50%, -50%) scale(${interpolate(pillPresence, [0, 1], [0.85, 1])})`,
                  opacity: pillPresence,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 14,
                  zIndex: 45,
                }}
              >
                <span
                  style={{
                    fontFamily: BODY_FONT,
                    fontWeight: 800,
                    fontSize: 20,
                    letterSpacing: "0.14em",
                    color: ELECTRIC_MINT,
                    textTransform: "uppercase",
                  }}
                >
                  1-CLICK POSITION
                </span>

                <div
                  style={{
                    padding: "22px 42px",
                    borderRadius: 999,
                    backgroundColor: isCornerHopClicked
                      ? ELECTRIC_MINT
                      : "rgba(14, 17, 24, 0.96)",
                    border: `3px solid ${ELECTRIC_MINT}`,
                    boxShadow: isCornerHopClicked
                      ? "0 28px 70px rgba(0, 0, 0, 0.9), 0 0 46px rgba(0, 229, 160, 0.54)"
                      : "0 28px 70px rgba(0, 0, 0, 0.9), 0 0 32px rgba(0, 229, 160, 0.24)",
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    fontFamily: DISPLAY_FONT,
                    fontWeight: 900,
                    fontSize: 34,
                    color: isCornerHopClicked ? INK_DARK : "#FFFFFF",
                    letterSpacing: "0.02em",
                    transform: `scale(${cornerHopBtnPress})`,
                    whiteSpace: "nowrap",
                  }}
                >
                  <SwapArrowsIcon
                    size={28}
                    color={isCornerHopClicked ? INK_DARK : ELECTRIC_MINT}
                  />
                  CORNER-HOP
                </div>

                <span
                  style={{
                    fontFamily: MONO_FONT,
                    fontWeight: 700,
                    fontSize: 18,
                    color: isCornerHopClicked ? ICE_CYAN : "rgba(255, 255, 255, 0.72)",
                  }}
                >
                  {isCornerHopClicked ? "Bottom-Left • Active" : "Bottom-Right -> Left"}
                </span>
              </div>
            )}
          </AbsoluteFill>
        )}

        {/* =============================================================== */}
        {/* BEAT 3 & BEAT 4: DUAL-CARD SPLIT (REAL WEB DEMO + MOBILE APP)   */}
        {/* =============================================================== */}
        {showDualStage && (
          <AbsoluteFill data-dual-split="web-demo-and-mobile-app">
            {/* LEFT CARD: REAL WEB DEMO (User's trimmed DEMO_(online-video-cutter).mp4) */}
            <div
              data-card="web-demo"
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: CARD_W,
                height: CARD_H,
                marginLeft: -CARD_W / 2,
                marginTop: -CARD_H / 2,
                transform: `perspective(1200px) translate3d(${-dualOffsetX}px, -16px, 0) rotateY(${dualRotY}deg) rotate(${-dualRotZ}deg) scale(${dualCardScale})`,
                opacity: interpolate(dualEnterSpr, [0, 0.25], [0, 1], CLAMP),
                zIndex: 30,
              }}
            >
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  height: "100%",
                  borderRadius: 28,
                  overflow: "hidden",
                  backgroundColor: "#0B0D12",
                  border:
                    frame < FINALE_START ? `4px solid ${ELECTRIC_MINT}` : "4px solid #FFFFFF",
                  boxShadow:
                    frame < FINALE_START
                      ? "0 38px 90px rgba(0, 0, 0, 0.92), 0 0 38px rgba(0, 229, 160, 0.28)"
                      : "0 38px 90px rgba(0, 0, 0, 0.92)",
                }}
              >
                <RealWebDemoScreen
                  frame={frame}
                  clipStart={52}
                  clipEnd={92}
                  enterFrame={BEAT3_START}
                  speed={0.55}
                  pushScale={0.03}
                />
                <OnCardCaption
                  line1="LIVE WALKTHROUGH"
                  highlight="WEB DEMO"
                  enterFrame={BEAT3_START}
                  frame={frame}
                  fps={fps}
                  accentBg={ELECTRIC_MINT}
                  accentText={INK_DARK}
                  top={354}
                  opacity={dualBadgeOpacity}
                />
                <CutoutPresenter frameIndex={frame + 18} horizontalPos={0} width={250} />
              </div>

              {dualBadgeOpacity > 0.01 && (
                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    bottom: -62,
                    transform: "translateX(-50%) rotate(-1.8deg)",
                    padding: "10px 28px",
                    borderRadius: 999,
                    backgroundColor: ELECTRIC_MINT,
                    border: "2.5px solid #FFFFFF",
                    boxShadow: "0 18px 40px rgba(0, 0, 0, 0.88)",
                    fontFamily: DISPLAY_FONT,
                    fontWeight: 900,
                    fontSize: 25,
                    color: INK_DARK,
                    letterSpacing: "0.03em",
                    whiteSpace: "nowrap",
                    opacity: dualBadgeOpacity,
                    zIndex: 60,
                  }}
                >
                  WEB DEMO
                </div>
              )}
            </div>

            {/* RIGHT CARD: KEPT MOBILE APP DEMO (Dark Glass Mobile UI + Cutout Presenter BR) */}
            <div
              data-card="mobile-app"
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: CARD_W,
                height: CARD_H,
                marginLeft: -CARD_W / 2,
                marginTop: -CARD_H / 2,
                transform: `perspective(1200px) translate3d(${dualOffsetX}px, -10px, 0) rotateY(${-dualRotY}deg) rotate(${dualRotZ}deg) scale(${dualCardScale})`,
                opacity: interpolate(dualEnterSpr, [0, 0.25], [0, 1], CLAMP),
                zIndex: 30,
              }}
            >
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  height: "100%",
                  borderRadius: 28,
                  overflow: "hidden",
                  border:
                    frame < FINALE_START ? `4px solid ${ICE_CYAN}` : "4px solid #FFFFFF",
                  boxShadow:
                    frame < FINALE_START
                      ? "0 38px 90px rgba(0, 0, 0, 0.92), 0 0 38px rgba(56, 189, 248, 0.28)"
                      : "0 38px 90px rgba(0, 0, 0, 0.92)",
                }}
              >
                <DarkMobileAppScreen frame={frame} enterFrame={BEAT3_START - 12} statsSide="left" />
                <OnCardCaption
                  line1="APP DEMO"
                  highlight="MOBILE APP"
                  enterFrame={BEAT3_START}
                  frame={frame}
                  fps={fps}
                  accentBg={ICE_CYAN}
                  accentText={INK_DARK}
                  top={244}
                  opacity={dualBadgeOpacity}
                />
                <CutoutPresenter
                  frameIndex={frame + 110}
                  horizontalPos={1}
                  width={250}
                />
              </div>

              {dualBadgeOpacity > 0.01 && (
                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    bottom: -62,
                    transform: "translateX(-50%) rotate(1.8deg)",
                    padding: "10px 28px",
                    borderRadius: 999,
                    backgroundColor: ICE_CYAN,
                    border: "2.5px solid #FFFFFF",
                    boxShadow: "0 18px 40px rgba(0, 0, 0, 0.88)",
                    fontFamily: DISPLAY_FONT,
                    fontWeight: 900,
                    fontSize: 25,
                    color: INK_DARK,
                    letterSpacing: "0.03em",
                    whiteSpace: "nowrap",
                    opacity: dualBadgeOpacity,
                    zIndex: 60,
                  }}
                >
                  MOBILE APP
                </div>
              )}
            </div>
          </AbsoluteFill>
        )}

        {/* =============================================================== */}
        {/* BEAT 4: KINETIC HERO FINALE LOCKUP (Frames 135–179)             */}
        {/* =============================================================== */}
        {frame >= FINALE_START && (
          <AbsoluteFill
            data-finale-title="CUTOUT EXPLAINER"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              paddingBottom: 24,
              background:
                "radial-gradient(ellipse 58% 54% at 50% 50%, rgba(7, 8, 14, 0.86) 0%, rgba(7, 8, 14, 0.46) 60%, rgba(7, 8, 14, 0) 100%)",
              zIndex: 60,
              pointerEvents: "none",
            }}
          >
            {/* Clean Unskewed Eyebrow Pill (Zero border-vs-text skew clipping!) */}
            <div
              style={{
                marginBottom: 18,
                padding: "11px 28px",
                borderRadius: 12,
                backgroundColor: "rgba(9, 12, 20, 0.96)",
                border: "2.5px solid rgba(0, 229, 160, 0.82)",
                boxShadow: "0 18px 44px rgba(0, 0, 0, 0.78), 0 0 24px rgba(0, 229, 160, 0.22)",
                display: "inline-flex",
                alignItems: "center",
                gap: 12,
                transform: `translate3d(0, ${interpolate(eyebrowSpr, [0, 1], [18, 0], CLAMP)}px, 0) rotate(-1.2deg) scale(${interpolate(eyebrowSpr, [0, 1], [0.88, 1], CLAMP)})`,
                opacity: interpolate(frame - FINALE_START, [0, 5], [0, 1], CLAMP),
              }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: "50%",
                  backgroundColor: ELECTRIC_MINT,
                  boxShadow: `0 0 14px ${ELECTRIC_MINT}`,
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontFamily: DISPLAY_FONT,
                  fontWeight: 900,
                  fontSize: 25,
                  lineHeight: 1,
                  letterSpacing: "0.02em",
                  textTransform: "uppercase",
                  color: "#FFFFFF",
                  whiteSpace: "nowrap",
                }}
              >
                VIDMAKE • CUTOUT EXPLAINER
              </span>
            </div>

            <StackedKineticTypography
              startFrame={FINALE_START}
              blocks={[
                {
                  text: "CUTOUT",
                  bgColor: "#FFFFFF",
                  textColor: INK_DARK,
                  rotation: -2.2,
                  fontSize: 138,
                  paddingX: 48,
                  paddingY: 16,
                  delayFrames: 3,
                  offsetY: 0,
                },
                {
                  text: "EXPLAINER",
                  bgColor: ELECTRIC_MINT,
                  textColor: INK_DARK,
                  rotation: 1.5,
                  fontSize: 126,
                  paddingX: 46,
                  paddingY: 16,
                  delayFrames: 7,
                  offsetY: 4,
                },
              ]}
            />

            <div
              style={{
                marginTop: 26,
                display: "flex",
                alignItems: "center",
                gap: 14,
                fontFamily: DISPLAY_FONT,
                fontWeight: 900,
                fontSize: 24,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                opacity: interpolate(frame - FINALE_START, [10, 17], [0, 1], CLAMP),
                transform: `translate3d(0, ${interpolate(frame - FINALE_START, [10, 17], [16, 0], CLAMP)}px, 0)`,
              }}
            >
              <span
                style={{
                  color: "#FFFFFF",
                  WebkitTextStroke: "5px #07080C",
                  paintOrder: "stroke fill",
                }}
              >
                ANY SCREEN
              </span>
              <span style={{ color: "rgba(255,255,255,0.65)" }}>•</span>
              <span
                style={{
                  color: ELECTRIC_MINT,
                  WebkitTextStroke: "5px #07080C",
                  paintOrder: "stroke fill",
                }}
              >
                CORNER-HOP
              </span>
              <span style={{ color: "rgba(255,255,255,0.65)" }}>•</span>
              <span
                style={{
                  color: ICE_CYAN,
                  WebkitTextStroke: "5px #07080C",
                  paintOrder: "stroke fill",
                }}
              >
                ZERO GREEN SCREEN
              </span>
            </div>
          </AbsoluteFill>
        )}

        <CursorActor
          x={cursor.x}
          y={cursor.y}
          opacity={cursor.opacity}
          clickFrame={cursor.clickFrame}
          showRipple={false}
        />
      </AbsoluteFill>

      <CutoutHeaderBand frame={frame} fps={fps} />
    </AbsoluteFill>
  );
};
