import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

const interFont = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
const serifFont = "'Instrument Serif', 'Playfair Display', Georgia, serif";
const monoFont = "'JetBrains Mono', 'SFMono-Regular', Consolas, monospace";

export const VIDMAKE_LAUNCH_PROMO_DURATION = 855; // 28.5s @ 30fps (Scene 5 trimmed to its opening 2.8s)
export const VIDMAKE_LAUNCH_FRAMES = 855; // 28.5s @ 30fps

// Official Vidmake brand palette extracted from vidmake-logo.png
const BRAND = {
  cyan: "#00AEFF",
  cyanDeep: "#0084CC",
  cyanLight: "#7CE2FF",
  cyanGlow: "rgba(0, 174, 255, 0.42)",
  black: "#05070B",
  ink: "#0B111E",
};

// ============================================================================
// SHARED BRAND PRIMITIVES — OFFICIAL VIDMAKE LOGO & CURSOR
// ============================================================================

const VidmakeAppIcon: React.FC<{
  size?: number;
  withOuterRim?: boolean;
  style?: React.CSSProperties;
}> = ({ size = 44, withOuterRim = false, style }) => {
  const radius = Math.round(size * 0.26);
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: BRAND.black,
        padding: withOuterRim ? Math.max(3, Math.round(size * 0.06)) : 0,
        background: withOuterRim
          ? "linear-gradient(180deg, rgba(124,226,255,0.85) 0%, rgba(0,174,255,0.45) 100%)"
          : BRAND.black,
        boxShadow: withOuterRim
          ? `0 18px 42px ${BRAND.cyanGlow}, 0 4px 12px rgba(0,0,0,0.28), inset 0 1.5px 1px rgba(255,255,255,0.85)`
          : "0 4px 12px rgba(0, 174, 255, 0.25), inset 0 1px 0.5px rgba(255,255,255,0.2)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        overflow: "hidden",
        ...style,
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: withOuterRim ? Math.round(radius * 0.82) : radius,
          backgroundColor: BRAND.black,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <Img
          src={staticFile("explore/covers/sources/vidmake/vidmake-logo.png")}
          style={{
            width: "92%",
            height: "92%",
            objectFit: "contain",
          }}
        />
      </div>
    </div>
  );
};

// Exact vector reproduction of the official Vidmake mark (cyan rounded play triangle + 'm' wave)
const VidmakeMarkSVG: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" fill="none" style={{ flexShrink: 0 }}>
    <path
      d="M18 23C18 11.5 30.5 4.3 40.5 10.1L81.5 33.8C91.5 39.6 91.5 54.0 81.5 59.8L40.5 83.5C30.5 89.3 18 82.1 18 70.6V23Z"
      fill={BRAND.cyan}
    />
    <path
      d="M17 53C17 61 23 65 28 65C33 65 36 60 36 53V45C36 38 40 34 45 34C50 34 54 38 54 45V56C54 58 55 58 55 56V45C55 38 59 34 64 34C69 34 73 38 73 45V54C73 60 76 64 81 64"
      stroke={BRAND.black}
      strokeWidth="6.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const MacCursor: React.FC<{
  x: number;
  y: number;
  scale?: number;
}> = ({ x, y, scale = 1 }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      transform: `scale(${scale})`,
      transformOrigin: "4px 4px",
      pointerEvents: "none",
      zIndex: 80,
      filter: "drop-shadow(0 8px 16px rgba(0,0,0,0.32))",
    }}
  >
    <svg width="34" height="34" viewBox="0 0 28 28" fill="none">
      <path
        d="M5.5 3.2L22.4 13.1C23.5 13.7 23.2 15.4 21.9 15.6L14.6 16.9L11.1 23.6C10.5 24.7 8.8 24.4 8.6 23.1L4.1 4.6C3.9 3.5 4.6 2.7 5.5 3.2Z"
        fill="#0F172A"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  </div>
);

// ============================================================================
// PRE-BAKED VOLUMETRIC CUMULUS SKY & ROLLING GREEN MEADOW WORLD
// ============================================================================

const VolumetricSkyWorld: React.FC<{
  blurAmount?: number;
  showTelemetry?: boolean;
}> = ({ blurAmount = 0, showTelemetry = true }) => {
  const frame = useCurrentFrame();
  const driftX = interpolate(frame, [0, 900], [0, -24], {
    extrapolateRight: "clamp",
  });
  const blurOpacity = interpolate(blurAmount, [0, 22], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#2C67A0" }}>
      <Img
        src={staticFile("explore/covers/sources/vidmake/vidmake-sky-meadow.png")}
        style={{
          position: "absolute",
          inset: -16,
          width: 1952,
          height: 1112,
          objectFit: "cover",
          transform: `translateX(${driftX * 0.35}px)`,
        }}
      />
      {blurOpacity > 0.01 && (
        <Img
          src={staticFile("explore/covers/sources/vidmake/vidmake-sky-meadow-blur.png")}
          style={{
            position: "absolute",
            inset: -16,
            width: 1952,
            height: 1112,
            objectFit: "cover",
            opacity: blurOpacity,
            transform: `translateX(${driftX * 0.35}px)`,
          }}
        />
      )}

      {showTelemetry && (
        <>
          <div
            style={{
              position: "absolute",
              left: 36,
              bottom: 26,
              fontFamily: monoFont,
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: "0.14em",
              color: "rgba(255,255,255,0.88)",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: 99,
                backgroundColor: BRAND.cyan,
                boxShadow: `0 0 10px ${BRAND.cyan}`,
              }}
            />
            VIDMAKE.IO • LIVE STUDIO
          </div>
          <div
            style={{
              position: "absolute",
              right: 36,
              bottom: 26,
              fontFamily: monoFont,
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: "0.14em",
              color: "rgba(255,255,255,0.88)",
            }}
          >
            +318% LIFT • THIS MONTH
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 1 (0.0s – 3.2s | Frames 0–96):
// ODOMETER COUNTER -> SINGLE-LINE INLINE GLASS PILL SENTENCE
// Fix: Hero odometer fades out cleanly (frames 34..42) BEFORE the single-line
// sentence fades in (frames 41..50), and the entire sentence stays on ONE
// unbroken horizontal line (no orphan "this week." wrapping!).
// ============================================================================

const Scene1SkyOdometerHook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const rollProgress = interpolate(frame, [0, 34], [0, 1], {
    easing: Easing.bezier(0.16, 1, 0.3, 1),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const currentMillions = interpolate(rollProgress, [0, 1], [1.1, 3.4]);
  const wholeDigit = Math.floor(currentMillions);
  const tenthsDigit = Math.floor((currentMillions - wholeDigit) * 10);

  const morphSpring = spring({
    frame: frame - 38,
    fps,
    config: { damping: 16, stiffness: 145, mass: 0.85 },
  });

  const counterScale = interpolate(morphSpring, [0, 1], [1, 0.48]);
  const counterY = interpolate(morphSpring, [0, 1], [-12, -6]);
  const counterOpacity = interpolate(frame, [34, 42], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const sentenceOpacity = interpolate(frame, [41, 50], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const sentenceY = interpolate(morphSpring, [0, 1], [28, -14]);

  const sparkDraw = interpolate(frame, [5, 34], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill>
      <VolumetricSkyWorld blurAmount={0} />

      {/* Phase 1 (0..42): Hero Odometer Counter */}
      {counterOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            transform: `translateY(${counterY}px) scale(${counterScale})`,
            opacity: counterOpacity,
          }}
        >
          <div
            style={{
              fontFamily: monoFont,
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: "0.18em",
              color: "#FFFFFF",
              backgroundColor: "rgba(5, 7, 11, 0.48)",
              border: "1px solid rgba(255,255,255,0.28)",
              padding: "7px 18px",
              borderRadius: 999,
              marginBottom: 16,
              backdropFilter: "blur(10px)",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <VidmakeMarkSVG size={16} />
            COMPETITOR AI REELS • THIS WEEK
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 14,
              color: "#FFFFFF",
              textShadow: "0 18px 48px rgba(7, 24, 52, 0.38)",
            }}
          >
            <span
              style={{
                fontFamily: serifFont,
                fontStyle: "italic",
                fontSize: 196,
                lineHeight: 0.92,
                letterSpacing: "-0.03em",
              }}
            >
              {wholeDigit}.{tenthsDigit}M
            </span>
            <span
              style={{
                fontFamily: interFont,
                fontSize: 64,
                fontWeight: 700,
                letterSpacing: "-0.04em",
              }}
            >
              views
            </span>
          </div>

          <svg width="460" height="70" viewBox="0 0 460 70" style={{ marginTop: -6, overflow: "visible" }}>
            <path
              d="M 10 58 Q 140 52, 230 34 T 448 8"
              fill="none"
              stroke={BRAND.cyanLight}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={500}
              strokeDashoffset={500 * (1 - sparkDraw)}
              style={{ filter: `drop-shadow(0 6px 16px ${BRAND.cyan})` }}
            />
            <circle
              cx={448}
              cy={8}
              r={7 * sparkDraw}
              fill="#FFFFFF"
              stroke={BRAND.cyan}
              strokeWidth="4"
            />
          </svg>
        </div>
      )}

      {/* Phase 2 (41..96): Single-Line Inline Pill Sentence (Gregoirechp grammar) */}
      {sentenceOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            opacity: sentenceOpacity,
            transform: `translateY(${sentenceY}px)`,
          }}
        >
          <div
            style={{
              fontFamily: interFont,
              fontSize: 100,
              fontWeight: 800,
              letterSpacing: "-0.045em",
              color: "#FFFFFF",
              whiteSpace: "nowrap",
              lineHeight: 1.05,
              marginBottom: 22,
              textShadow: "0 14px 40px rgba(8, 28, 58, 0.38)",
            }}
          >
            Your competitor&apos;s AI reels
          </div>
          <div
            style={{
              fontFamily: interFont,
              fontSize: 100,
              fontWeight: 800,
              letterSpacing: "-0.045em",
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 24,
              whiteSpace: "nowrap",
              flexWrap: "nowrap",
              lineHeight: 1.05,
              textShadow: "0 14px 40px rgba(8, 28, 58, 0.38)",
            }}
          >
            <span>just hit</span>

            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 12,
                padding: "7px 22px 7px 12px",
                borderRadius: 999,
                background:
                  "linear-gradient(180deg, rgba(255,255,255,0.36) 0%, rgba(255,255,255,0.20) 100%)",
                border: "2px solid rgba(255,255,255,0.82)",
                boxShadow:
                  "0 16px 36px rgba(9, 30, 66, 0.24), inset 0 1.5px 1px rgba(255,255,255,0.88)",
                backdropFilter: "blur(16px)",
                transform: `scale(${interpolate(morphSpring, [0.15, 1], [0.84, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                })})`,
              }}
            >
              <VidmakeAppIcon size={64} />
              <span
                style={{
                  fontFamily: serifFont,
                  fontStyle: "italic",
                  fontSize: 100,
                  fontWeight: 400,
                  color: "#FFFFFF",
                  lineHeight: 0.9,
                  paddingRight: 2,
                }}
              >
                3.4M views
              </span>
              <svg width="72" height="36" viewBox="0 0 48 24" fill="none">
                <path
                  d="M2 20C14 19 22 14 31 9L45 3M45 3L36 3M45 3L43 12"
                  stroke={BRAND.cyanLight}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>

            <span>this week.</span>
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 2 (3.2s – 8.0s | Frames 96–240):
// KINETIC BLOCK-CURSOR TYPING + LIVE INLINE 3-REEL PILL + 3D CASCADE +
// 3D TUMBLING ICON DROP WITH RADIAL PIXEL-MATRIX WAVE (mathiaschpl)
// ============================================================================

const Scene2DitherSkyNarrationAndDrop: React.FC = () => {
  const frame = useCurrentFrame(); // 0..144 (global 96..240)
  const { fps } = useVideoConfig();

  // Three crisp editorial sub-beats (no teleporting mid-sentence!):
  // Beat A (0..48): Centered character-by-character typing + live 3-video inline pill
  // Beat B (48..96): Top-left character-by-character typing + 5-card 3D diagonal cascade
  // Beat C (96..144): Centered typing + 3D tumbling Vidmake icon drop + radial pixel-matrix wave
  const isBeatA = frame < 48;
  const isBeatB = frame >= 48 && frame < 96;
  const isBeatC = frame >= 96;

  const cursorVisible = Math.floor(frame / 5) % 2 === 0;

  // --- Beat A Typing & Live Video Pill (0..48) ---
  const lineA1Full = "And you're still ";
  const lineA1Ital = "wondering";
  const a1Typed = Math.floor(
    interpolate(frame, [0, 14], [0, lineA1Full.length + lineA1Ital.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );
  const a1Part1 = lineA1Full.slice(0, Math.min(a1Typed, lineA1Full.length));
  const a1Part2 =
    a1Typed > lineA1Full.length ? lineA1Ital.slice(0, a1Typed - lineA1Full.length) : "";

  const pillExpand = spring({
    frame: frame - 15,
    fps,
    config: { damping: 15, stiffness: 155, mass: 0.8 },
  });
  const pillWidth = interpolate(pillExpand, [0, 1], [0, 206]);

  const lineA2Suffix = "do it?";
  const a2Typed = Math.floor(
    interpolate(frame, [20, 30], [0, lineA2Suffix.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );

  // --- Beat B Typing & 3D Diagonal Cascade (48..96) ---
  const localB = Math.max(0, frame - 48);
  const lineB1Full = "Shooting manually takes";
  const b1Typed = Math.floor(
    interpolate(localB, [0, 14], [0, lineB1Full.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );
  const lineB2Suffix = "Zero reach.";
  const b2Typed = Math.floor(
    interpolate(localB, [16, 28], [0, lineB2Suffix.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );

  const cascadeVideos = [
    { img: "explore/covers/sources/vidmake/v19-casc-1.jpg", views: "3.4M" },
    { img: "explore/covers/sources/vidmake/v19-casc-2.jpg", views: "2.8M" },
    { img: "explore/covers/sources/vidmake/v19-casc-3.jpg", views: "4.1M" },
    { img: "explore/covers/sources/vidmake/v19-casc-4.jpg", views: "1.9M" },
    { img: "explore/covers/sources/vidmake/v19-casc-5.jpg", views: "2.6M" },
  ];

  // --- Beat C Typing + 3D Tumbling Icon Drop + Dotted Pixel Wave (96..144) ---
  const localC = Math.max(0, frame - 96);
  const lineC1Full = "What if your entire UGC studio";
  const c1Typed = Math.floor(
    interpolate(localC, [0, 14], [0, lineC1Full.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );

  const iconDropSpring = spring({
    frame: localC - 8,
    fps,
    config: { damping: 13, stiffness: 155, mass: 0.82 },
  });
  const pillLockSpring = spring({
    frame: localC - 23,
    fps,
    config: { damping: 15, stiffness: 170, mass: 0.78 },
  });

  const waveProgress = interpolate(localC, [17, 44], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill>
      <VolumetricSkyWorld blurAmount={18} showTelemetry={!isBeatC} />

      {/* ==================== BEAT 2A (3.2s – 4.8s): CENTERED KINETIC TYPING + LIVE 3-VIDEO PILL ==================== */}
      {isBeatA && (
        <AbsoluteFill
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 20,
          }}
        >
          {/* Line 1 pushed by block cursor */}
          <div
            style={{
              fontFamily: interFont,
              fontSize: 108,
              fontWeight: 700,
              letterSpacing: "-0.04em",
              color: "#FFFFFF",
              lineHeight: 1.15,
              display: "flex",
              alignItems: "center",
              gap: 14,
              textShadow: "0 12px 32px rgba(7, 22, 48, 0.35)",
            }}
          >
            <span>{a1Part1}</span>
            {a1Part2.length > 0 && (
              <span
                style={{
                  color: BRAND.cyanLight,
                  fontFamily: serifFont,
                  fontStyle: "italic",
                  fontWeight: 400,
                  fontSize: 126,
                }}
              >
                {a1Part2}
              </span>
            )}
            {frame < 15 && (
              <span
                style={{
                  display: "inline-block",
                  width: 26,
                  height: 88,
                  backgroundColor: "#FFFFFF",
                  opacity: cursorVisible ? 0.95 : 0.25,
                }}
              />
            )}
          </div>

          {/* Line 2: "how [ 3 live moving viral reels ] do it? ▊" */}
          {frame >= 14 && (
            <div
              style={{
                fontFamily: interFont,
                fontSize: 108,
                fontWeight: 700,
                letterSpacing: "-0.04em",
                color: "#FFFFFF",
                lineHeight: 1.15,
                marginTop: 12,
                display: "flex",
                alignItems: "center",
                gap: 16,
                textShadow: "0 12px 32px rgba(7, 22, 48, 0.35)",
              }}
            >
              <span>how</span>

              {/* Live 3-Video Capsule (single compositor stream with SVG 3-slot rounded clip) */}
              <div
                style={{
                  width: Math.max(58, pillWidth), zoom: 1.55,
                  height: 70,
                  borderRadius: 999,
                  backgroundColor: "rgba(255,255,255,0.94)",
                  border: "2.5px solid #FFFFFF",
                  boxShadow: "0 18px 40px rgba(5, 18, 42, 0.28)",
                  overflow: "hidden",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "4px 8px",
                }}
              >
                <svg width="0" height="0" style={{ position: "absolute" }}>
                  <defs>
                    <clipPath id="inline3Clip" clipPathUnits="userSpaceOnUse">
                      <rect x="0" y="0" width="56" height="56" rx="12" ry="12" />
                      <rect x="62" y="0" width="56" height="56" rx="12" ry="12" />
                      <rect x="124" y="0" width="56" height="56" rx="12" ry="12" />
                    </clipPath>
                  </defs>
                </svg>
                <div style={{ position: "relative", width: 180, height: 56, flexShrink: 0 }}>
                  <OffthreadVideo
                    src={staticFile("explore/covers/sources/vidmake/v19-inline-3up.mp4")}
                    muted
                    style={{
                      width: 180,
                      height: 56,
                      objectFit: "fill",
                      clipPath: "url(#inline3Clip)",
                    }}
                  />
                  {[0, 62, 124].map((xPos) => (
                    <div
                      key={xPos}
                      style={{
                        position: "absolute",
                        left: xPos,
                        top: 0,
                        width: 56,
                        height: 56,
                        borderRadius: 12,
                        border: "1px solid rgba(15,23,42,0.14)",
                        pointerEvents: "none",
                      }}
                    />
                  ))}
                </div>
              </div>

              <span>{lineA2Suffix.slice(0, a2Typed)}</span>
              <span
                style={{
                  display: "inline-block",
                  width: 26,
                  height: 88,
                  backgroundColor: "#FFFFFF",
                  opacity: cursorVisible ? 0.95 : 0.2,
                  marginLeft: 2,
                }}
              />
            </div>
          )}
        </AbsoluteFill>
      )}

      {/* ==================== BEAT 2B (4.8s – 6.4s): TOP-LEFT KINETIC TYPING + 5-CARD 3D STAIRCASE ==================== */}
      {isBeatB && (
        <AbsoluteFill>
          <div
            style={{
              position: "absolute",
              left: 112,
              top: 132,
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              zIndex: 25,
            }}
          >
            <div
              style={{
                fontFamily: interFont,
                fontSize: 94,
                fontWeight: 700,
                letterSpacing: "-0.04em",
                color: "#FFFFFF",
                lineHeight: 1.15,
                textShadow: "0 12px 32px rgba(7, 22, 48, 0.35)",
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <span>{lineB1Full.slice(0, b1Typed)}</span>
              {localB < 15 && (
                <span
                  style={{
                    display: "inline-block",
                    width: 24,
                    height: 76,
                    backgroundColor: "#FFFFFF",
                    opacity: cursorVisible ? 0.95 : 0.25,
                  }}
                />
              )}
            </div>

            {localB >= 14 && (
              <div
                style={{
                  marginTop: 16,
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  fontFamily: interFont,
                  fontSize: 90,
                  fontWeight: 700,
                  letterSpacing: "-0.04em",
                  color: "#FFFFFF",
                  textShadow: "0 10px 28px rgba(5,18,42,0.35)",
                }}
              >
                <span
                  style={{
                    padding: "4px 22px",
                    borderRadius: 999,
                    backgroundColor: "rgba(5, 7, 11, 0.58)",
                    border: "1.5px solid rgba(255,255,255,0.42)",
                    color: BRAND.cyanLight,
                    fontFamily: serifFont,
                    fontStyle: "italic",
                    fontWeight: 400,
                    fontSize: 96,
                  }}
                >
                  14 days.
                </span>
                <span>{lineB2Suffix.slice(0, b2Typed)}</span>
                <span
                  style={{
                    display: "inline-block",
                    width: 24,
                    height: 76,
                    backgroundColor: "#FFFFFF",
                    opacity: cursorVisible ? 0.95 : 0.2,
                  }}
                />
              </div>
            )}
          </div>

          {/* 5-Card Diagonal 3D Viral Reel Staircase */}
          {cascadeVideos.map((v, i) => {
            const cardSp = spring({
              frame: localB - i * 3,
              fps,
              config: { damping: 14, stiffness: 160, mass: 0.75 },
            });
            const baseX = 740 + i * 198;
            const baseY = 560 - i * 90;
            const yOffset = interpolate(cardSp, [0, 1], [110, 0]);
            const scale = interpolate(cardSp, [0, 1], [0.76, 1]);

            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  left: baseX,
                  top: baseY + yOffset,
                  width: 214,
                  height: 362,
                  borderRadius: 22,
                  padding: 5,
                  backgroundColor: "rgba(255,255,255,0.90)",
                  boxShadow: "0 28px 60px rgba(5, 15, 35, 0.38)",
                  transform: `scale(${scale}) rotate(${(i - 2) * 2.2}deg)`,
                  opacity: cardSp,
                  zIndex: 10 + i,
                }}
              >
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    borderRadius: 18,
                    overflow: "hidden",
                    position: "relative",
                    backgroundColor: "#0B0F19",
                  }}
                >
                  <Img
                    src={staticFile(v.img)}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      top: 10,
                      left: 10,
                      padding: "4px 10px",
                      borderRadius: 999,
                      backgroundColor: "rgba(5, 7, 11, 0.74)",
                      backdropFilter: "blur(8px)",
                      fontFamily: monoFont,
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#FFFFFF",
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <VidmakeMarkSVG size={11} />
                    {v.views}
                  </div>
                </div>
              </div>
            );
          })}
        </AbsoluteFill>
      )}

      {/* ==================== BEAT 2C (6.4s – 8.0s): 3D TUMBLING ICON DROP + PIXEL-MATRIX WAVE ==================== */}
      {isBeatC && (
        <AbsoluteFill
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {/* Radial Dotted Pixel-Matrix Shockwave (radiating cleanly around the landing pill!) */}
          {localC >= 17 && (
            <svg
              width="900"
              height="420"
              viewBox="-450 -210 900 420"
              style={{
                position: "absolute",
                transform: "translateY(124px)",
                pointerEvents: "none",
                overflow: "visible",
              }}
            >
              {[0, 1, 2].map((ringIdx) => {
                const ringP = Math.max(0, Math.min(1, waveProgress * 1.25 - ringIdx * 0.16));
                const rx = interpolate(ringP, [0, 1], [65, 360 + ringIdx * 42]);
                const ry = interpolate(ringP, [0, 1], [24, 92 + ringIdx * 16]);
                const ringAlpha = interpolate(ringP, [0, 0.2, 1], [0, 0.9, 0]);
                const dotCount = 28 + ringIdx * 8;
                return Array.from({ length: dotCount }).map((_, dIdx) => {
                  const angle = (dIdx / dotCount) * Math.PI * 2;
                  const cx = Math.cos(angle) * rx;
                  const cy = Math.sin(angle) * ry;
                  return (
                    <rect
                      key={`${ringIdx}-${dIdx}`}
                      x={cx - 3.5}
                      y={cy - 3.5}
                      width={7}
                      height={7}
                      rx={1.5}
                      fill={ringIdx % 2 === 0 ? "#FFFFFF" : BRAND.cyanLight}
                      opacity={ringAlpha}
                    />
                  );
                });
              })}
            </svg>
          )}

          {/* Top Kinetic Headline ("What if your entire UGC studio / lived in one click? ▊") */}
          <div
            style={{
              fontFamily: interFont,
              fontSize: 98,
              fontWeight: 700,
              letterSpacing: "-0.04em",
              color: "#FFFFFF",
              textAlign: "center",
              lineHeight: 1.14,
              marginBottom: 42,
              textShadow: "0 12px 32px rgba(5, 18, 42, 0.36)",
            }}
          >
            <div>{lineC1Full.slice(0, c1Typed)}</div>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 14,
                marginTop: 6,
                opacity: localC >= 10 ? 1 : 0,
              }}
            >
              <span>lived in</span>
              <span
                style={{
                  fontFamily: serifFont,
                  fontStyle: "italic",
                  fontWeight: 400,
                  fontSize: 116,
                  color: BRAND.cyanLight,
                }}
              >
                one click?
              </span>
              <span
                style={{
                  display: "inline-block",
                  width: 24,
                  height: 76,
                  backgroundColor: "#FFFFFF",
                  opacity: cursorVisible ? 0.92 : 0.2,
                }}
              />
            </div>
          </div>

          {/* 3D Tumbling Vidmake Icon that drops from top and expands into Frosted Glass Pill */}
          <div
            style={{
              position: "relative",
              height: 120,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {localC < 23 ? (
              <div
                style={{
                  transform: `translateY(${interpolate(iconDropSpring, [0, 1], [-320, 0])}px) rotateX(${interpolate(
                    iconDropSpring,
                    [0, 1],
                    [55, 0]
                  )}deg) rotateZ(${interpolate(iconDropSpring, [0, 1], [-28, 0])}deg) scale(${interpolate(
                    iconDropSpring,
                    [0, 1],
                    [1.35, 1.1]
                  )})`,
                }}
              >
                <VidmakeAppIcon size={96} withOuterRim />
              </div>
            ) : (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 18,
                  padding: "14px 36px 14px 16px",
                  borderRadius: 999,
                  background:
                    "linear-gradient(180deg, rgba(255,255,255,0.96) 0%, rgba(240,249,255,0.90) 100%)",
                  border: "2.5px solid #FFFFFF",
                  boxShadow: `0 24px 60px rgba(5, 18, 42, 0.35), 0 0 40px ${BRAND.cyanGlow}`,
                  transform: `scale(${interpolate(pillLockSpring, [0, 1], [0.82, 1])})`,
                }}
              >
                <VidmakeAppIcon size={64} />
                <span
                  style={{
                    fontFamily: interFont,
                    fontSize: 44,
                    fontWeight: 800,
                    letterSpacing: "-0.04em",
                    color: BRAND.ink,
                  }}
                >
                  Vidmake
                </span>
                <span
                  style={{
                    padding: "6px 16px",
                    borderRadius: 999,
                    background: `linear-gradient(135deg, ${BRAND.cyan} 0%, ${BRAND.cyanDeep} 100%)`,
                    fontFamily: monoFont,
                    fontSize: 16,
                    fontWeight: 700,
                    color: "#FFFFFF",
                    letterSpacing: "0.06em",
                  }}
                >
                  STUDIO
                </span>
              </div>
            )}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 3 (8.0s – 10.5s | Frames 240–315):
// 3D TILTED PERSPECTIVE PROMPT BAR + 3.3x MACRO CLICK + CONTINUOUS VORTEX
// Fix: High-contrast VidmakeAppIcon inside the cyan clicked button (never
// cyan-on-cyan) and vortex cards remain visible through frame 75.
// ============================================================================

const Scene3PromptAndMacroVortex: React.FC = () => {
  const frame = useCurrentFrame(); // 0..75 (global 240..315)
  const { fps } = useVideoConfig();

  const fullText = "Clone this viral hook & apple-cut creator for our SaaS";
  const typedCount = Math.floor(
    interpolate(frame, [2, 26], [0, fullText.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );
  const typedText = fullText.slice(0, typedCount);

  const isMacroCut = frame >= 28 && frame < 50;
  const isVortex = frame >= 50;

  const isClicked = frame >= 36;
  const clickBump = spring({
    frame: frame - 36,
    fps,
    config: { damping: 12, stiffness: 220, mass: 0.6 },
  });

  const panX = interpolate(frame, [0, 26], [110, -110], {
    easing: Easing.inOut(Easing.quad),
    extrapolateRight: "clamp",
  });

  const vortexLocal = Math.max(0, frame - 50);
  const vortexItems = [
    { src: "explore/covers/sources/vidmake/v19-casc-1.jpg", angle: 0 },
    { src: "explore/covers/sources/vidmake/v19-casc-2.jpg", angle: 60 },
    { src: "explore/covers/sources/vidmake/v19-casc-3.jpg", angle: 120 },
    { src: "explore/covers/sources/vidmake/v19-casc-4.jpg", angle: 180 },
    { src: "explore/covers/sources/vidmake/v19-casc-5.jpg", angle: 240 },
    { src: "explore/covers/sources/vidmake/v17-lib-7.jpg", angle: 300 },
  ];

  return (
    <AbsoluteFill
      style={{
        background: isVortex
          ? "radial-gradient(circle at 50% 50%, #FFFFFF 0%, #D8F3FF 48%, #8ED8FF 100%)"
          : "radial-gradient(circle at 50% 50%, #FFFFFF 0%, #F0F9FF 62%, #E0F2FE 100%)",
        overflow: "hidden",
      }}
    >
      {!isVortex && (
        <AbsoluteFill
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            perspective: 1400,
          }}
        >
          {!isMacroCut && (
            <div
              style={{
                position: "absolute",
                top: 112,
                fontFamily: monoFont,
                fontSize: 14,
                fontWeight: 600,
                letterSpacing: "0.16em",
                color: BRAND.cyanDeep,
                backgroundColor: "rgba(0, 174, 255, 0.08)",
                border: "1px solid rgba(0, 174, 255, 0.24)",
                padding: "8px 20px",
                borderRadius: 999,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <VidmakeMarkSVG size={15} />
              STEP 1 • DROP ANY VIRAL REFERENCE LINK OR PROMPT
            </div>
          )}

          <div
            style={{
              width: 1360,
              height: 128,
              borderRadius: 999,
              backgroundColor: "#FFFFFF",
              border: "2.5px solid rgba(0, 174, 255, 0.32)",
              boxShadow: `0 38px 90px ${BRAND.cyanGlow}, 0 14px 32px rgba(15, 23, 42, 0.08), inset 0 2px 0 #FFFFFF`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 20px 0 32px",
              transform: isMacroCut
                ? "scale(2.85) translate(-385px, -8px)"
                : `translateX(${panX}px) rotateX(18deg) rotateY(-12deg) rotateZ(-5deg) scale(1.06)`,
              transformStyle: "preserve-3d",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
              <VidmakeAppIcon size={58} />
              <div
                style={{
                  fontFamily: interFont,
                  fontSize: 33,
                  fontWeight: 600,
                  letterSpacing: "-0.03em",
                  color: "#0F172A",
                  whiteSpace: "nowrap",
                }}
              >
                {typedText}
                <span
                  style={{
                    display: "inline-block",
                    width: 3.5,
                    height: 36,
                    backgroundColor: BRAND.cyan,
                    marginLeft: 5,
                    verticalAlign: "middle",
                  }}
                />
              </div>
            </div>

            <div
              style={{
                height: 86,
                padding: "0 34px 0 22px",
                borderRadius: 999,
                background: isClicked
                  ? `linear-gradient(135deg, ${BRAND.cyan} 0%, ${BRAND.cyanDeep} 100%)`
                  : BRAND.black,
                color: "#FFFFFF",
                fontFamily: interFont,
                fontSize: 25,
                fontWeight: 700,
                letterSpacing: "-0.02em",
                whiteSpace: "nowrap",
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                gap: 14,
                transform: `scale(${isClicked ? interpolate(clickBump, [0, 0.5, 1], [1, 0.92, 1.03]) : 1})`,
                boxShadow: isClicked
                  ? `0 16px 38px ${BRAND.cyanGlow}`
                  : "0 12px 24px rgba(15, 23, 42, 0.22)",
              }}
            >
              {/* High-contrast dark squircle icon so cyan triangle is never invisible on cyan button! */}
              <VidmakeAppIcon size={38} />
              <span>{isClicked ? "Generating Studio..." : "Generate"}</span>
            </div>
          </div>

          {isMacroCut && (
            <MacCursor
              x={interpolate(frame, [28, 35], [1340, 1140], {
                easing: Easing.out(Easing.cubic),
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              })}
              y={interpolate(frame, [28, 35], [760, 565], {
                easing: Easing.out(Easing.cubic),
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              })}
              scale={isClicked ? 0.88 : 1.25}
            />
          )}
        </AbsoluteFill>
      )}

      {isVortex && (
        <AbsoluteFill
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {vortexItems.map((item, idx) => {
            const progress = interpolate(vortexLocal, [0, 25], [0, 0.88], {
              easing: Easing.inOut(Easing.cubic),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const deg = item.angle + progress * 125;
            const rad = (deg * Math.PI) / 180;
            const radius = interpolate(progress, [0, 1], [540, 95]);
            const x = Math.cos(rad) * radius;
            const y = Math.sin(rad) * radius * 0.68;
            const cardScale = interpolate(progress, [0, 1], [1, 0.42]);

            return (
              <div
                key={idx}
                style={{
                  position: "absolute",
                  width: 176,
                  height: 304,
                  borderRadius: 22,
                  overflow: "hidden",
                  border: "4px solid #FFFFFF",
                  boxShadow: "0 24px 48px rgba(0, 132, 204, 0.25)",
                  transform: `translate(${x}px, ${y}px) rotate(${deg * 0.15}deg) scale(${cardScale})`,
                }}
              >
                <Img
                  src={staticFile(item.src)}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </div>
            );
          })}

          <div
            style={{
              transform: `scale(${interpolate(vortexLocal, [0, 14, 25], [0.75, 1.15, 1.32], {
                extrapolateRight: "clamp",
              })})`,
              zIndex: 20,
            }}
          >
            <VidmakeAppIcon size={132} withOuterRim />
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 4 (10.5s – 14.5s | Frames 315–435):
// VIRAL HOOK CLONE SHOWCASE
// Fix: Uses synced, non-freezing v19-hook-src.mp4 + v19-hook-rec.mp4 (both
// start with eyes open holding the glasses rim at frame 0 and move in sync).
// ============================================================================

const Scene4HookCloneShowcase: React.FC = () => {
  const frame = useCurrentFrame(); // 0..120 (global 315..435)
  const { fps } = useVideoConfig();

  const cardIn = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 140, mass: 0.85 },
  });

  const statIn = spring({
    frame: frame - 12,
    fps,
    config: { damping: 15, stiffness: 150, mass: 0.8 },
  });

  return (
    <AbsoluteFill>
      <VolumetricSkyWorld blurAmount={22} showTelemetry={false} />

      {/* Top Headline with Inline Pill */}
      <div
        style={{
          position: "absolute",
          top: 42,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 14,
          fontFamily: interFont,
          fontSize: 62,
          fontWeight: 700,
          letterSpacing: "-0.035em",
          color: "#FFFFFF",
          textShadow: "0 8px 24px rgba(7, 22, 48, 0.28)",
          zIndex: 20,
        }}
      >
        <span>Clone any viral hook</span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "6px 20px 6px 12px",
            borderRadius: 999,
            background: "rgba(255,255,255,0.24)",
            border: "1.5px solid rgba(255,255,255,0.72)",
            backdropFilter: "blur(12px)",
            fontFamily: serifFont,
            fontStyle: "italic",
            fontSize: 66,
            fontWeight: 400,
          }}
        >
          <VidmakeAppIcon size={28} />
          frame for frame
        </span>
      </div>

      {/* Main Centered Side-by-Side 9:16 Glass Frame */}
      <div
        style={{
          position: "absolute",
          left: 260,
          top: 152,
          width: 1020,
          height: 876,
          borderRadius: 34,
          padding: 8,
          background: "rgba(255,255,255,0.44)",
          border: "1.5px solid rgba(255,255,255,0.78)",
          boxShadow: "0 36px 90px rgba(8, 25, 54, 0.28)",
          backdropFilter: "blur(20px)",
          transform: `translateY(${interpolate(cardIn, [0, 1], [36, 0])}px) scale(${interpolate(
            cardIn,
            [0, 1],
            [0.95, 1]
          )})`,
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            borderRadius: 26,
            backgroundColor: "#FFFFFF",
            padding: 14,
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 14,
          }}
        >
          {/* Left: Synced & Non-Freezing Viral Reference */}
          <div
            style={{
              position: "relative",
              borderRadius: 20,
              overflow: "hidden",
              backgroundColor: "#0B0F19",
            }}
          >
            <OffthreadVideo
              src={staticFile("explore/covers/sources/vidmake/v20-hook-src.mp4")}
              muted
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
            <div
              style={{
                position: "absolute",
                top: 16,
                left: 16,
                padding: "7px 14px",
                borderRadius: 999,
                backgroundColor: "rgba(15, 23, 42, 0.72)",
                backdropFilter: "blur(10px)",
                color: "#FFFFFF",
                fontFamily: monoFont,
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: "0.08em",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: 99, backgroundColor: "#F43F5E" }} />
              VIRAL SOURCE • 3.4M
            </div>
          </div>

          {/* Right: Synced AI Recreation (starts at 0.85s with eyes open holding glasses frame!) */}
          <div
            style={{
              position: "relative",
              borderRadius: 20,
              overflow: "hidden",
              backgroundColor: "#0B0F19",
              border: `2.5px solid ${BRAND.cyan}`,
            }}
          >
            <OffthreadVideo
              src={staticFile("explore/covers/sources/vidmake/v20-hook-rec.mp4")}
              muted
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
            <div
              style={{
                position: "absolute",
                top: 16,
                left: 16,
                padding: "7px 14px",
                borderRadius: 999,
                backgroundColor: BRAND.black,
                border: `1px solid ${BRAND.cyan}`,
                color: "#FFFFFF",
                fontFamily: monoFont,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.08em",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <VidmakeMarkSVG size={14} />
              YOUR AI RECREATION
            </div>
          </div>
        </div>
      </div>

      {/* Right Side: Clean Percentage */}
      <div
        style={{
          position: "absolute",
          left: 1330,
          top: 430,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          opacity: statIn,
          transform: `translateX(${interpolate(statIn, [0, 1], [28, 0])}px)`,
        }}
      >
        <div
          style={{
            padding: "6px 16px",
            borderRadius: 999,
            backgroundColor: "rgba(5, 7, 11, 0.52)",
            border: "1px solid rgba(255,255,255,0.38)",
            backdropFilter: "blur(12px)",
            fontFamily: monoFont,
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: "0.14em",
            color: BRAND.cyanLight,
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            marginBottom: 10,
          }}
        >
          <VidmakeMarkSVG size={14} />
          MOTION SYNC
        </div>

        <div
          style={{
            fontFamily: serifFont,
            fontStyle: "italic",
            fontSize: 148,
            lineHeight: 0.9,
            color: "#FFFFFF",
            letterSpacing: "-0.03em",
            textShadow: "0 18px 44px rgba(5, 18, 42, 0.38)",
          }}
        >
          99.4%
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 5 (14.5s – 18.8s | Frames 435–564):
// APPLE TALKING HEAD + GLOWING GREEN/CYAN MESH AUDIO-WAVEFORM BADGE
// Fix: Uses v19-th-src.mp4 trimmed at -ss 2.35s so BOTH left and right clips
// start with the black knife resting on top of the apple and slice down in
// lockstep from frame 0!
// ============================================================================

const Scene5TalkingHeadShowcase: React.FC = () => {
  const frame = useCurrentFrame(); // 0..129 (global 435..564)
  const { fps } = useVideoConfig();

  const whipIn = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 180, mass: 0.75 },
  });

  const badgeIn = spring({
    frame: frame - 12,
    fps,
    config: { damping: 15, stiffness: 150, mass: 0.8 },
  });

  return (
    <AbsoluteFill>
      <VolumetricSkyWorld blurAmount={22} showTelemetry={false} />

      {/* Top Headline with Inline Pill */}
      <div
        style={{
          position: "absolute",
          top: 42,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 14,
          fontFamily: interFont,
          fontSize: 62,
          fontWeight: 700,
          letterSpacing: "-0.035em",
          color: "#FFFFFF",
          textShadow: "0 8px 24px rgba(7, 22, 48, 0.28)",
          zIndex: 20,
        }}
      >
        <span>Same hands, voice &amp; props.</span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "6px 20px 6px 12px",
            borderRadius: 999,
            background: "rgba(255,255,255,0.24)",
            border: "1.5px solid rgba(255,255,255,0.72)",
            backdropFilter: "blur(12px)",
            fontFamily: serifFont,
            fontStyle: "italic",
            fontSize: 66,
            fontWeight: 400,
          }}
        >
          <VidmakeAppIcon size={28} />
          Brand new creator
        </span>
      </div>

      {/* Main Centered Side-by-Side 9:16 Glass Frame */}
      <div
        style={{
          position: "absolute",
          left: 260,
          top: 152,
          width: 1020,
          height: 876,
          borderRadius: 34,
          padding: 8,
          background: "rgba(255,255,255,0.44)",
          border: "1.5px solid rgba(255,255,255,0.78)",
          boxShadow: "0 36px 90px rgba(8, 25, 54, 0.28)",
          backdropFilter: "blur(20px)",
          transform: `translateX(${interpolate(whipIn, [0, 1], [60, 0])}px) scale(${interpolate(
            whipIn,
            [0, 1],
            [0.95, 1]
          )})`,
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            borderRadius: 26,
            backgroundColor: "#FFFFFF",
            padding: 14,
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 14,
          }}
        >
          {/* Left: Synced Apple-Cutting Talking Head Source (trimmed at 2.35s so knife is on the apple at t=0!) */}
          <div
            style={{
              position: "relative",
              borderRadius: 20,
              overflow: "hidden",
              backgroundColor: "#0B0F19",
            }}
          >
            <OffthreadVideo
              src={staticFile("explore/covers/sources/vidmake/v20-th-src.mp4")}
              muted
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
            <div
              style={{
                position: "absolute",
                top: 16,
                left: 16,
                padding: "7px 14px",
                borderRadius: 999,
                backgroundColor: "rgba(15, 23, 42, 0.72)",
                backdropFilter: "blur(10px)",
                color: "#FFFFFF",
                fontFamily: monoFont,
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: "0.08em",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: 99, backgroundColor: "#F59E0B" }} />
              SOURCE TALKING HEAD
            </div>
          </div>

          {/* Right: Synced AI Creator slicing the apple in lockstep */}
          <div
            style={{
              position: "relative",
              borderRadius: 20,
              overflow: "hidden",
              backgroundColor: "#0B0F19",
              border: `2.5px solid ${BRAND.cyan}`,
            }}
          >
            <OffthreadVideo
              src={staticFile("explore/covers/sources/vidmake/v20-th-rec.mp4")}
              muted
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
            <div
              style={{
                position: "absolute",
                top: 16,
                left: 16,
                padding: "7px 14px",
                borderRadius: 999,
                backgroundColor: BRAND.black,
                border: `1px solid ${BRAND.cyan}`,
                color: "#FFFFFF",
                fontFamily: monoFont,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: "0.08em",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <VidmakeMarkSVG size={14} />
              SYNCED AI CREATOR
            </div>
          </div>
        </div>
      </div>

      {/* Right Side: Glowing Emerald/Cyan Mesh-Gradient Audio Waveform Square + 100% */}
      <div
        style={{
          position: "absolute",
          left: 1330,
          top: 340,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 22,
          opacity: badgeIn,
          transform: `translateX(${interpolate(badgeIn, [0, 1], [28, 0])}px)`,
        }}
      >
        <div
          style={{
            width: 164,
            height: 164,
            borderRadius: 28,
            position: "relative",
            overflow: "hidden",
            backgroundColor: "#0A191E",
            border: "1.5px solid rgba(255,255,255,0.45)",
            boxShadow:
              "0 28px 60px rgba(5, 22, 42, 0.38), inset 0 1.5px 1px rgba(255,255,255,0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: -24,
              background:
                "radial-gradient(circle at 28% 28%, #34D399 0%, rgba(52,211,153,0.45) 36%, transparent 68%), radial-gradient(circle at 76% 74%, #00AEFF 0%, rgba(0,174,255,0.5) 38%, transparent 72%), radial-gradient(circle at 60% 25%, #10B981 0%, transparent 55%), linear-gradient(135deg, #071A1E 0%, #0D2D38 100%)",
            }}
          />

          <OffthreadVideo
            src={staticFile("explore/covers/sources/audio-wave.mp4")}
            muted
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              mixBlendMode: "screen",
              opacity: 0.42,
            }}
          />

          <div
            style={{
              position: "relative",
              zIndex: 2,
              display: "flex",
              alignItems: "center",
              gap: 7,
              height: 64,
            }}
          >
            {[0.45, 0.85, 1.0, 0.78, 0.5].map((baseH, idx) => {
              const wave = Math.sin(frame * 0.32 + idx * 1.1) * 0.24;
              const barH = Math.max(16, Math.min(58, (baseH + wave) * 52));
              return (
                <div
                  key={idx}
                  style={{
                    width: 6,
                    height: barH,
                    borderRadius: 99,
                    backgroundColor: "#FFFFFF",
                    boxShadow: "0 2px 10px rgba(255,255,255,0.45)",
                  }}
                />
              );
            })}
          </div>
        </div>

        <div>
          <div
            style={{
              padding: "5px 14px",
              borderRadius: 999,
              backgroundColor: "rgba(5, 7, 11, 0.52)",
              border: "1px solid rgba(255,255,255,0.38)",
              fontFamily: monoFont,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.14em",
              color: "#6EE7B7",
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              marginBottom: 8,
            }}
          >
            AUDIO &amp; PROP SYNC
          </div>
          <div
            style={{
              fontFamily: serifFont,
              fontStyle: "italic",
              fontSize: 136,
              lineHeight: 0.9,
              color: "#FFFFFF",
              letterSpacing: "-0.03em",
              textShadow: "0 18px 44px rgba(5, 18, 42, 0.38)",
            }}
          >
            100%
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 6 (18.8s – 23.2s | Frames 564–696):
// REAL VIRAL HOOK & AI CREATOR LIBRARY SHOWCASE
// Fix: ALL 8 CARDS ARE NOW LIVE MOVING 30FPS VIDEOS (v19-g1.mp4 .. v19-g8.mp4)
// with zero frozen JPEGs and zero laptop/keyboard cutaway splices!
// ============================================================================

const Scene6RealViralLibraryGrid: React.FC = () => {
  const frame = useCurrentFrame(); // 0..132 (global 564..696)
  const { fps } = useVideoConfig();

  const rows = [
    {
      video: "explore/covers/sources/vidmake/v19-grid-row1.mp4",
      badges: ["3.4M VIEWS", "2.8M VIEWS", "4.1M VIEWS", "1.9M VIEWS"],
      delay: 0,
    },
    {
      video: "explore/covers/sources/vidmake/v19-grid-row2.mp4",
      badges: ["AI CREATOR", "AI CREATOR", "FACE SWAP", "AI STUDIO"],
      delay: 7,
    },
  ];

  return (
    <AbsoluteFill>
      <VolumetricSkyWorld blurAmount={22} showTelemetry={false} />

      <svg width="0" height="0" style={{ position: "absolute" }}>
        <defs>
          <clipPath id="gridRowClip" clipPathUnits="userSpaceOnUse">
            <rect x="6" y="6" width="330" height="418" rx="19" ry="19" />
            <rect x="366" y="6" width="330" height="418" rx="19" ry="19" />
            <rect x="726" y="6" width="330" height="418" rx="19" ry="19" />
            <rect x="1086" y="6" width="330" height="418" rx="19" ry="19" />
          </clipPath>
        </defs>
      </svg>

      {/* Top Headline with Inline Pill */}
      <div
        style={{
          position: "absolute",
          top: 30,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 14,
          fontFamily: interFont,
          fontSize: 62,
          fontWeight: 700,
          letterSpacing: "-0.035em",
          color: "#FFFFFF",
          textShadow: "0 8px 24px rgba(7, 22, 48, 0.28)",
          zIndex: 20,
        }}
      >
        <span>Hundreds of viral hooks.</span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            padding: "6px 20px 6px 12px",
            borderRadius: 999,
            background: "rgba(255,255,255,0.24)",
            border: "1.5px solid rgba(255,255,255,0.72)",
            backdropFilter: "blur(12px)",
            fontFamily: serifFont,
            fontStyle: "italic",
            fontSize: 66,
            fontWeight: 400,
          }}
        >
          <VidmakeAppIcon size={28} />
          Ready in your library
        </span>
      </div>

      {/* 2x4 Bento Grid of 8 Live Moving Videos (2 compositor streams cleanly masked into 8 frosted glass cards!) */}
      <div
        style={{
          position: "absolute",
          left: 249,
          top: 152,
          width: 1422,
          height: 878,
          display: "flex",
          flexDirection: "column",
          gap: 18,
        }}
      >
        {rows.map((row, rowIdx) => {
          const sp = spring({
            frame: frame - row.delay,
            fps,
            config: { damping: 15, stiffness: 155, mass: 0.78 },
          });

          return (
            <div
              key={rowIdx}
              style={{
                position: "relative",
                width: 1422,
                height: 430,
                transform: `translateY(${interpolate(sp, [0, 1], [36, 0])}px) scale(${interpolate(
                  sp,
                  [0, 1],
                  [0.95, 1]
                )})`,
                opacity: sp,
              }}
            >
              {/* Frosted glass card frames aligned under each of the 4 video slots */}
              {row.badges.map((_, colIdx) => (
                <div
                  key={`bg-${colIdx}`}
                  style={{
                    position: "absolute",
                    left: colIdx * 360,
                    top: 0,
                    width: 342,
                    height: 430,
                    borderRadius: 24,
                    backgroundColor: "rgba(255,255,255,0.52)",
                    border: "1.5px solid rgba(255,255,255,0.82)",
                    boxShadow: "0 24px 54px rgba(6, 20, 46, 0.26)",
                    backdropFilter: "blur(16px)",
                  }}
                />
              ))}

              {/* Single 4-up Live 30fps OffthreadVideo clipped to the 4 inner rounded cards */}
              <OffthreadVideo
                src={staticFile(row.video)}
                muted
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: 1422,
                  height: 430,
                  objectFit: "fill",
                  clipPath: "url(#gridRowClip)",
                  zIndex: 2,
                }}
              />

              {/* Crisp dark pill badges over each card slot */}
              {row.badges.map((badge, colIdx) => (
                <div
                  key={`badge-${colIdx}`}
                  style={{
                    position: "absolute",
                    top: 18,
                    left: colIdx * 360 + 18,
                    padding: "5px 12px",
                    borderRadius: 999,
                    backgroundColor: "rgba(5, 7, 11, 0.72)",
                    backdropFilter: "blur(8px)",
                    fontFamily: monoFont,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    color: "#FFFFFF",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    zIndex: 4,
                  }}
                >
                  <VidmakeMarkSVG size={12} />
                  {badge}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 7 (23.2s – 27.0s | Frames 696–810):
// GOLDEN-HOUR MACBOOK "VIDMAKE WORKS 24/7" SHOWCASE
// Fix: All 3 fresh videos (v19-m1..m3.mp4) play live simultaneously, camera
// notch never overlaps top-bar text, and golden-hour window-blind shadows are
// softly diffused with optical blur (blur(22px)).
// ============================================================================

const Scene7MacBook247Autopilot: React.FC = () => {
  const frame = useCurrentFrame(); // 0..114 (global 696..810)
  const { fps } = useVideoConfig();

  const shadowX = interpolate(frame, [0, 114], [-140, 220]);
  const shadowY = interpolate(frame, [0, 114], [-35, 85]);

  const pillRise = spring({
    frame: frame - 6,
    fps,
    config: { damping: 15, stiffness: 130, mass: 0.9 },
  });

  const sparkProgress = interpolate(frame, [10, 75], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const freshReels = [
    {
      src: "explore/covers/sources/vidmake/v19-m1.mp4",
      platform: "Instagram Reels",
    },
    {
      src: "explore/covers/sources/vidmake/v19-m2.mp4",
      platform: "TikTok",
    },
    {
      src: "explore/covers/sources/vidmake/v19-m3.mp4",
      platform: "YouTube Shorts",
    },
  ];

  return (
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(circle at 22% 18%, #FFE2B8 0%, #D99B66 36%, #5B3821 82%, #2B190E 100%)",
        overflow: "hidden",
      }}
    >
      {/* Warm wooden desk surface at bottom */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 250,
          background: "linear-gradient(180deg, #6E4326 0%, #4A2B16 45%, #2D180B 100%)",
          borderTop: "2px solid rgba(255, 214, 165, 0.28)",
          boxShadow: "0 -20px 60px rgba(0,0,0,0.45)",
        }}
      />

      {/* Soft Diffused Golden-Hour Venetian Window-Blind Shadow Gobo */}
      <div
        style={{
          position: "absolute",
          inset: -260,
          pointerEvents: "none",
          transform: `translate(${shadowX}px, ${shadowY}px) rotate(-24deg)`,
          background:
            "repeating-linear-gradient(180deg, rgba(28, 14, 5, 0.26) 0px, rgba(28, 14, 5, 0.26) 44px, rgba(255, 210, 150, 0.08) 44px, rgba(255, 210, 150, 0.08) 108px)",
          filter: "blur(22px)",
          mixBlendMode: "multiply",
          zIndex: 5,
        }}
      />

      {/* Physical MacBook Pro Bezel */}
      <div
        style={{
          position: "absolute",
          left: 220,
          top: 58,
          width: 1480,
          height: 854,
          borderRadius: "36px 36px 18px 18px",
          backgroundColor: "#0D1117",
          padding: "20px 20px 26px 20px",
          boxShadow:
            "0 50px 120px rgba(0,0,0,0.68), 0 0 0 3px #334155, inset 0 2px 3px rgba(255,255,255,0.22)",
          zIndex: 20,
        }}
      >
        {/* Camera Notch */}
        <div
          style={{
            position: "absolute",
            top: 20,
            left: "50%",
            transform: "translateX(-50%)",
            width: 160,
            height: 24,
            borderRadius: "0 0 12px 12px",
            backgroundColor: "#0D1117",
            zIndex: 30,
          }}
        />

        {/* Inner Screen */}
        <div
          style={{
            width: "100%",
            height: "100%",
            borderRadius: 20,
            backgroundColor: "#F8FAFC",
            overflow: "hidden",
            position: "relative",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* Minimal Top Header (Notch-safe: left and right clusters leave center notch clear!) */}
          <div
            style={{
              height: 60,
              backgroundColor: "#FFFFFF",
              borderBottom: "1px solid #E2E8F0",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 32px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <VidmakeAppIcon size={28} />
              <span
                style={{
                  fontFamily: interFont,
                  fontSize: 18,
                  fontWeight: 800,
                  color: "#0F172A",
                  letterSpacing: "-0.03em",
                }}
              >
                vidmake.io
              </span>
              <div
                style={{
                  padding: "5px 14px",
                  borderRadius: 999,
                  backgroundColor: "#F1F5F9",
                  fontFamily: monoFont,
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#334155",
                }}
              >
                Auto-Publishing • Active
              </div>
            </div>

            <div
              style={{
                fontFamily: monoFont,
                fontSize: 13,
                fontWeight: 700,
                color: "#10B981",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: 99, backgroundColor: "#10B981" }} />
              LIVE AUTOPILOT
            </div>
          </div>

          {/* Screen Body: Single-Stream 3-up Live Videos + Clean +318% Sparkline Card */}
          <div
            style={{
              flex: 1,
              padding: "28px 36px 90px 36px",
              display: "flex",
              gap: 22,
              alignItems: "stretch",
            }}
          >
            <svg width="0" height="0" style={{ position: "absolute" }}>
              <defs>
                <clipPath id="mac3Clip" clipPathUnits="userSpaceOnUse">
                  <rect x="0" y="0" width="306" height="630" rx="22" ry="22" />
                  <rect x="328" y="0" width="306" height="630" rx="22" ry="22" />
                  <rect x="656" y="0" width="306" height="630" rx="22" ry="22" />
                </clipPath>
              </defs>
            </svg>

            <div
              style={{
                position: "relative",
                width: 962,
                height: 630,
                flexShrink: 0,
              }}
            >
              <OffthreadVideo
                src={staticFile("explore/covers/sources/vidmake/v19-macbook-3up.mp4")}
                muted
                style={{
                  width: 962,
                  height: 630,
                  objectFit: "fill",
                  clipPath: "url(#mac3Clip)",
                }}
              />

              {freshReels.map((r, idx) => (
                <div
                  key={idx}
                  style={{
                    position: "absolute",
                    left: idx * 328,
                    top: 0,
                    width: 306,
                    height: 630,
                    borderRadius: 22,
                    border: "2px solid #FFFFFF",
                    boxShadow: "0 16px 36px rgba(15, 23, 42, 0.12)",
                    pointerEvents: "none",
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      bottom: 14,
                      left: 14,
                      right: 14,
                      padding: "8px 12px",
                      borderRadius: 12,
                      backgroundColor: "rgba(5, 7, 11, 0.76)",
                      backdropFilter: "blur(8px)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      color: "#FFFFFF",
                      fontFamily: interFont,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    <span>{r.platform}</span>
                    <span style={{ color: "#34D399", fontFamily: monoFont, fontSize: 11 }}>
                      ✓ POSTED
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Clean Visual Metric Card (+318% + Upward Green Sparkline) */}
            <div
              style={{
                flex: 1,
                borderRadius: 22,
                backgroundColor: "#FFFFFF",
                border: "1.5px solid #E2E8F0",
                boxShadow: "0 16px 36px rgba(15, 23, 42, 0.06)",
                padding: "32px 28px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div>
                <div
                  style={{
                    fontFamily: monoFont,
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: "0.1em",
                    color: "#64748B",
                    marginBottom: 8,
                  }}
                >
                  ORGANIC REEL REACH
                </div>
                <div
                  style={{
                    fontFamily: serifFont,
                    fontStyle: "italic",
                    fontSize: 112,
                    lineHeight: 0.92,
                    color: "#10B981",
                    letterSpacing: "-0.03em",
                  }}
                >
                  +318%
                </div>
              </div>

              <svg width="100%" height="120" viewBox="0 0 300 120" style={{ overflow: "visible" }}>
                <defs>
                  <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path
                  d="M 8 104 Q 95 96, 165 58 T 292 14 L 292 114 L 8 114 Z"
                  fill="url(#sparkFill)"
                  opacity={sparkProgress}
                />
                <path
                  d="M 8 104 Q 95 96, 165 58 T 292 14"
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={360}
                  strokeDashoffset={360 * (1 - sparkProgress)}
                />
              </svg>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontFamily: interFont,
                  fontSize: 15,
                  fontWeight: 600,
                  color: "#10B981",
                }}
              >
                <span style={{ width: 8, height: 8, borderRadius: 99, backgroundColor: "#10B981" }} />
                Publishing 24/7 on autopilot
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Foreground 3D Liquid-Glass Pill ("Vidmake works 24/7") */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 54,
          display: "flex",
          justifyContent: "center",
          zIndex: 60,
          transform: `translateY(${interpolate(pillRise, [0, 1], [80, 0])}px)`,
          opacity: pillRise,
        }}
      >
        <div
          style={{
            padding: "18px 48px",
            borderRadius: 999,
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.88) 0%, rgba(255,255,255,0.68) 100%)",
            border: "2.5px solid rgba(255,255,255,0.95)",
            boxShadow:
              "0 30px 70px rgba(0,0,0,0.45), inset 0 3px 2px #FFFFFF, inset 0 -3px 6px rgba(0, 174, 255, 0.24)",
            backdropFilter: "blur(24px)",
            display: "flex",
            alignItems: "center",
            gap: 18,
          }}
        >
          <VidmakeAppIcon size={48} />
          <span
            style={{
              fontFamily: interFont,
              fontSize: 46,
              fontWeight: 800,
              letterSpacing: "-0.04em",
              color: "#0F172A",
            }}
          >
            Vidmake works{" "}
            <span
              style={{
                fontFamily: serifFont,
                fontStyle: "italic",
                fontWeight: 400,
                fontSize: 54,
                color: BRAND.cyanDeep,
              }}
            >
              24/7
            </span>
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ============================================================================
// SCENE 8 (27.0s – 30.0s | Frames 810–900):
// CLEAN VOLUMETRIC SKY & MEADOW FINALE
// Fix: Widen CTA button (540px) + whiteSpace: "nowrap" so "✓ Start Creating"
// stays on one single horizontal line after click!
// ============================================================================

const Scene8CleanFinale: React.FC = () => {
  const frame = useCurrentFrame(); // 0..90 (global 810..900)
  const { fps } = useVideoConfig();

  const cardIn = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 135, mass: 0.9 },
  });

  const isClicked = frame >= 28;
  const fillProgress = spring({
    frame: frame - 28,
    fps,
    config: { damping: 16, stiffness: 140, mass: 0.8 },
  });

  return (
    <AbsoluteFill>
      <VolumetricSkyWorld blurAmount={0} />

      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          transform: `translateY(${interpolate(cardIn, [0, 1], [28, -14])}px)`,
          opacity: cardIn,
          zIndex: 20,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 22,
            marginBottom: 16,
          }}
        >
          <VidmakeAppIcon size={140} withOuterRim />
          <span
            style={{
              fontFamily: interFont,
              fontSize: 150,
              fontWeight: 800,
              letterSpacing: "-0.045em",
              color: "#FFFFFF",
              textShadow: "0 18px 44px rgba(7, 22, 48, 0.35)",
            }}
          >
            Vidmake
          </span>
        </div>

        <div
          style={{
            fontFamily: interFont,
            fontSize: 58,
            fontWeight: 600,
            letterSpacing: "-0.03em",
            color: "#FFFFFF",
            marginBottom: 34,
            textShadow: "0 8px 24px rgba(7, 22, 48, 0.32)",
          }}
        >
          The AI Video Studio for{" "}
          <span
            style={{
              fontFamily: serifFont,
              fontStyle: "italic",
              fontSize: 70,
              fontWeight: 400,
              color: "#FEF08A",
            }}
          >
            SaaS Marketing
          </span>
        </div>

        <div
          style={{
            position: "relative",
            borderRadius: 999,
            padding: 6,
            background: "rgba(255,255,255,0.34)",
            border: "2px solid rgba(255,255,255,0.85)",
            boxShadow: "0 24px 60px rgba(7, 22, 48, 0.32)",
            backdropFilter: "blur(16px)", zoom: 1.35,
          }}
        >
          <div
            style={{
              position: "relative",
              width: 540,
              height: 82,
              borderRadius: 999,
              backgroundColor: "#FFFFFF",
              overflow: "hidden",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 24px 0 28px",
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: `linear-gradient(135deg, ${BRAND.cyan} 0%, ${BRAND.cyanDeep} 100%)`,
                clipPath: `circle(${interpolate(fillProgress, [0, 1], [0, 620])}px at 360px 41px)`,
              }}
            />

            <div
              style={{
                position: "relative",
                zIndex: 2,
                display: "flex",
                alignItems: "center",
                gap: 14,
                fontFamily: interFont,
                fontSize: 25,
                fontWeight: 800,
                letterSpacing: "-0.03em",
                color: isClicked ? "#FFFFFF" : "#0F172A",
                whiteSpace: "nowrap",
              }}
            >
              <VidmakeAppIcon size={38} />
              <span style={{ whiteSpace: "nowrap" }}>
                {isClicked ? "✓ Start Creating" : "+ Start with Vidmake"}
              </span>
            </div>

            <div
              style={{
                position: "relative",
                zIndex: 2,
                padding: "8px 18px",
                borderRadius: 999,
                backgroundColor: isClicked ? "#FFFFFF" : BRAND.black,
                fontFamily: monoFont,
                fontSize: 14,
                fontWeight: 700,
                color: isClicked ? BRAND.cyanDeep : "#FFFFFF",
                letterSpacing: "0.06em",
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              {isClicked ? "VIDMAKE.IO" : "FROM $29/MO"}
            </div>
          </div>
        </div>

        <div
          style={{
            marginTop: 22,
            padding: "8px 24px",
            borderRadius: 999,
            backgroundColor: "rgba(5, 7, 11, 0.45)",
            border: "1px solid rgba(255,255,255,0.32)",
            backdropFilter: "blur(10px)",
            fontFamily: monoFont,
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: "0.08em",
            color: "#FFFFFF",
          }}
        >
          vidmake.io
        </div>
      </div>

      <MacCursor
        x={interpolate(frame, [6, 26], [1340, 1020], {
          easing: Easing.out(Easing.cubic),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })}
        y={interpolate(frame, [6, 26], [860, 652], {
          easing: Easing.out(Easing.cubic),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })}
        scale={frame >= 26 && frame <= 32 ? 0.9 : 1}
      />
    </AbsoluteFill>
  );
};

// ============================================================================
// v20 ATTENTION LAYER: continuous camera moves (no static holds) + flash cuts
// ============================================================================

const CameraMove: React.FC<{
  children: React.ReactNode;
  dur: number;
  fromScale?: number;
  toScale?: number;
  fromX?: number;
  toX?: number;
  fromY?: number;
  toY?: number;
  origin?: string;
  punchScale?: number;
  punchDelay?: number;
}> = ({
  children,
  dur,
  fromScale = 1,
  toScale = 1.06,
  fromX = 0,
  toX = 0,
  fromY = 0,
  toY = 0,
  origin = "50% 50%",
  punchScale,
  punchDelay = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = interpolate(frame, [0, dur], [0, 1], {
    easing: Easing.inOut(Easing.sin),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  let scale = fromScale + (toScale - fromScale) * t;
  if (punchScale) {
    const sp = spring({
      frame: frame - punchDelay,
      fps,
      config: { damping: 20, stiffness: 90, mass: 0.9 },
    });
    scale *= interpolate(sp, [0, 1], [punchScale, 1]);
  }
  const x = fromX + (toX - fromX) * t;
  const y = fromY + (toY - fromY) * t;
  return (
    <AbsoluteFill
      style={{
        transform: `translate(${x}px, ${y}px) scale(${scale})`,
        transformOrigin: origin,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

const FlashCut: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#FFFFFF",
        opacity: interpolate(frame, [0, 2, 9], [0, 0.75, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
        pointerEvents: "none",
      }}
    />
  );
};

// ============================================================================
// MASTER COMPOSITION (900 FRAMES / 30.0s @ 30fps)
// ============================================================================

export const VidmakeLaunchPromo: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: BRAND.black }}>
      <style>
        {`@import url('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;600;700&display=swap');`}
      </style>
      <Audio
        src={staticFile("explore/covers/sources/vidmake/bg-music.mp3")}
        volume={0.78}
      />
      <Sequence from={42} durationInFrames={30}>
        <Audio src={staticFile("explore/covers/sources/vidmake/sfx-pop.mp3")} volume={0.35} />
      </Sequence>
      <Sequence from={188} durationInFrames={35}>
        <Audio src={staticFile("explore/covers/sources/vidmake/sfx-impact.mp3")} volume={0.38} />
      </Sequence>
      <Sequence from={276} durationInFrames={25}>
        <Audio src={staticFile("explore/covers/sources/vidmake/sfx-click.mp3")} volume={0.5} />
      </Sequence>
      <Sequence from={315} durationInFrames={30}>
        <Audio src={staticFile("explore/covers/sources/vidmake/sfx-whoosh.mp3")} volume={0.35} />
      </Sequence>
      <Sequence from={435} durationInFrames={30}>
        <Audio src={staticFile("explore/covers/sources/vidmake/sfx-whoosh.mp3")} volume={0.35} />
      </Sequence>
      <Sequence from={519} durationInFrames={30}>
        <Audio src={staticFile("explore/covers/sources/vidmake/sfx-pop.mp3")} volume={0.35} />
      </Sequence>
      <Sequence from={651} durationInFrames={30}>
        <Audio src={staticFile("explore/covers/sources/vidmake/sfx-whoosh.mp3")} volume={0.3} />
      </Sequence>
      <Sequence from={793} durationInFrames={25}>
        <Audio src={staticFile("explore/covers/sources/vidmake/sfx-click.mp3")} volume={0.48} />
      </Sequence>

      {/* Scene 1 (0.0s – 3.2s): Odometer -> big two-line inline-pill hook, slow push-in */}
      <Sequence from={0} durationInFrames={96}>
        <CameraMove dur={96} fromScale={1.0} toScale={1.06}>
          <Scene1SkyOdometerHook />
        </CameraMove>
      </Sequence>

      {/* Scene 2 (3.2s – 8.0s): Kinetic block-cursor typing + cascade + icon drop, drifting camera */}
      <Sequence from={96} durationInFrames={144}>
        <CameraMove dur={144} fromScale={1.02} toScale={1.07} fromX={-12} toX={12}>
          <Scene2DitherSkyNarrationAndDrop />
        </CameraMove>
      </Sequence>

      {/* Scene 3 (8.0s – 10.5s): Prompt bar + macro click + vortex */}
      <Sequence from={240} durationInFrames={75}>
        <Scene3PromptAndMacroVortex />
      </Sequence>

      {/* Scene 4 (10.5s – 14.5s): Hook clone — light punch-in, then a slow push (max 1.04x: layout spans y=42..1028, so more scale clips headline/card) */}
      <Sequence from={315} durationInFrames={120}>
        <CameraMove dur={120} fromScale={1.0} toScale={1.04} toX={-14} origin="50% 50%" punchScale={1.08}>
          <Scene4HookCloneShowcase />
        </CameraMove>
      </Sequence>
      <Sequence from={315} durationInFrames={10}>
        <FlashCut />
      </Sequence>

      {/* Scene 5 (14.5s – 17.3s): Talking head — only the opening 2.8s of the apple cut, then straight to the library */}
      <Sequence from={435} durationInFrames={84}>
        <CameraMove dur={84} fromScale={1.045} toScale={1.0} fromX={20} toX={0} origin="50% 50%">
          <Scene5TalkingHeadShowcase />
        </CameraMove>
      </Sequence>
      <Sequence from={435} durationInFrames={10}>
        <FlashCut />
      </Sequence>

      {/* Scene 6 (18.8s – 23.2s): Library — macro on card 1, pull back to reveal all 8 */}
      <Sequence from={519} durationInFrames={132}>
        <CameraMove dur={132} fromScale={1.0} toScale={1.05} origin="420px 368px" punchScale={2.3} punchDelay={6}>
          <Scene6RealViralLibraryGrid />
        </CameraMove>
      </Sequence>
      <Sequence from={519} durationInFrames={10}>
        <FlashCut />
      </Sequence>

      {/* Scene 7 (23.2s – 27.0s): MacBook 24/7 — dolly-in toward the screen */}
      <Sequence from={651} durationInFrames={114}>
        <CameraMove dur={114} fromScale={1.0} toScale={1.08} fromY={10} toY={-14} origin="50% 45%">
          <Scene7MacBook247Autopilot />
        </CameraMove>
      </Sequence>
      <Sequence from={651} durationInFrames={10}>
        <FlashCut />
      </Sequence>

      {/* Scene 8 (27.0s – 30.0s): Finale — settle-in with big logo + CTA */}
      <Sequence from={765} durationInFrames={90}>
        <CameraMove dur={90} fromScale={1.06} toScale={1.0}>
          <Scene8CleanFinale />
        </CameraMove>
      </Sequence>
      <Sequence from={765} durationInFrames={10}>
        <FlashCut />
      </Sequence>
    </AbsoluteFill>
  );
};

