import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Loop,
  OffthreadVideo,
  Video,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

// ============================================================================
// VIDMAKE LAUNCH v21 — one continuous camera, chat-driven story.
// Direction (2026-11-17, user-approved): calm off-white canvas with one brand
// bloom, a single world the camera glides through with directional motion blur
// on whips, one element in focus at a time, one typeface with one accent word,
// and proof shown through product UI instead of invented percentages.
// ============================================================================

export const VIDMAKE_V21_FRAMES = 840; // 28.0s @ 30fps

const FONT = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
const MONO = "'JetBrains Mono', 'SFMono-Regular', Consolas, monospace";
const C = {
  canvas: "#F4F3EF",
  ink: "#0B0F17",
  muted: "#6B7280",
  line: "rgba(11,15,23,0.08)",
  cyan: "#00AEFF",
  cyanDeep: "#0077C2",
  black: "#05070B",
};
const V = (p: string) => staticFile(`explore/covers/sources/vidmake/${p}`);
const clampOpt = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// ----------------------------------------------------------------------------
// Camera: world-space keyframes. Each station sits on a horizontal rail.
// ----------------------------------------------------------------------------
const ST = {
  feed: 960,
  studio: 3060,
  hook: 5160,
  apple: 7260,
  library: 9360,
  schedule: 11460,
  finale: 13560,
};
type Key = { f: number; x: number; y: number; s: number };
const KEYS: Key[] = [
  { f: 0, x: ST.feed, y: 520, s: 1.85 },
  { f: 54, x: ST.feed, y: 540, s: 1.0 },
  { f: 140, x: ST.feed + 60, y: 540, s: 0.97 },
  { f: 160, x: ST.studio, y: 540, s: 1.0 },
  { f: 262, x: ST.studio + 40, y: 556, s: 1.05 },
  { f: 280, x: ST.hook, y: 540, s: 1.0 },
  { f: 360, x: ST.hook, y: 540, s: 1.05 },
  { f: 376, x: ST.apple, y: 540, s: 1.0 },
  { f: 448, x: ST.apple, y: 540, s: 1.05 },
  { f: 464, x: ST.library, y: 540, s: 1.0 },
  { f: 560, x: ST.library, y: 548, s: 1.04 },
  { f: 576, x: ST.schedule, y: 540, s: 1.0 },
  { f: 676, x: ST.schedule, y: 540, s: 1.04 },
  { f: 694, x: ST.finale, y: 540, s: 1.0 },
  { f: 840, x: ST.finale, y: 540, s: 1.03 },
];
const WHIP_STARTS = [140, 262, 360, 448, 560, 676];

const cameraAt = (frame: number) => {
  let i = 0;
  while (i < KEYS.length - 2 && frame >= KEYS[i + 1].f) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const isWhip = b.f - a.f <= 20;
  const t = interpolate(frame, [a.f, b.f], [0, 1], {
    ...clampOpt,
    easing: isWhip ? Easing.inOut(Easing.cubic) : Easing.inOut(Easing.sin),
  });
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, s: a.s + (b.s - a.s) * t };
};

// ----------------------------------------------------------------------------
// Primitives
// ----------------------------------------------------------------------------
const Phone: React.FC<{
  w: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
  ring?: boolean;
}> = ({ w, children, style, ring }) => {
  const h = Math.round((w * 16) / 9);
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: w * 0.11,
        padding: Math.max(5, w * 0.022),
        background: C.black,
        boxShadow: ring
          ? `0 0 0 3px ${C.cyan}, 0 40px 80px rgba(0,119,194,0.28)`
          : "0 30px 70px rgba(11,15,23,0.22), 0 6px 16px rgba(11,15,23,0.12)",
        flexShrink: 0,
        ...style,
      }}
    >
      <div style={{ width: "100%", height: "100%", borderRadius: w * 0.09, overflow: "hidden", position: "relative", background: "#111" }}>
        {children}
      </div>
    </div>
  );
};

const Clip: React.FC<{ src: string; frames?: number; browser?: boolean }> = ({ src, frames, browser }) => {
  // browser: decode in Chromium instead of the compositor (used for blurred feed phones;
  // the compositor intermittently threw "No frame found" on them).
  const style: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };
  const v = browser ? <Video src={V(src)} muted style={style} /> : <OffthreadVideo src={V(src)} muted style={style} />;
  return frames ? <Loop durationInFrames={frames}>{v}</Loop> : v;
};

const Label: React.FC<{ children: React.ReactNode; dark?: boolean; style?: React.CSSProperties }> = ({ children, dark, style }) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 8,
      padding: "7px 14px",
      borderRadius: 999,
      fontFamily: MONO,
      fontSize: 17,
      fontWeight: 600,
      letterSpacing: "0.08em",
      color: dark ? "#FFFFFF" : C.ink,
      background: dark ? C.black : "rgba(255,255,255,0.92)",
      border: dark ? "none" : `1px solid ${C.line}`,
      boxShadow: "0 6px 18px rgba(11,15,23,0.08)",
      whiteSpace: "nowrap",
      ...style,
    }}
  >
    {children}
  </div>
);

const Dot: React.FC<{ color?: string }> = ({ color = C.cyan }) => (
  <span style={{ width: 8, height: 8, borderRadius: 99, background: color, display: "inline-block" }} />
);

// Blur-in word reveal; words wrapped in [] get the accent colour.
const BlurWords: React.FC<{ text: string; start: number; size: number; weight?: number; stagger?: number; style?: React.CSSProperties }> = ({
  text,
  start,
  size,
  weight = 700,
  stagger = 3,
  style,
}) => {
  const frame = useCurrentFrame();
  const words = text.split(" ");
  return (
    <div style={{ fontFamily: FONT, fontSize: size, fontWeight: weight, letterSpacing: "-0.035em", lineHeight: 1.05, color: C.ink, whiteSpace: "nowrap", ...style }}>
      {words.map((w, i) => {
        const accent = w.startsWith("[");
        const clean = w.replace(/[[\]]/g, "");
        const p = interpolate(frame, [start + i * stagger, start + i * stagger + 12], [0, 1], { ...clampOpt, easing: Easing.out(Easing.cubic) });
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              marginRight: size * 0.24,
              opacity: p,
              filter: `blur(${(1 - p) * 14}px)`,
              transform: `translateY(${(1 - p) * size * 0.18}px)`,
              color: accent ? C.cyanDeep : undefined,
            }}
          >
            {clean}
          </span>
        );
      })}
    </div>
  );
};

const VidmakeIcon: React.FC<{ size: number }> = ({ size }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: size * 0.26,
      background: C.black,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      boxShadow: `0 ${size * 0.18}px ${size * 0.45}px rgba(0,119,194,0.30)`,
      flexShrink: 0,
    }}
  >
    <Img src={V("vidmake-logo.png")} style={{ width: "90%", height: "90%", objectFit: "contain" }} />
  </div>
);

const Cursor: React.FC<{ x: number; y: number; down?: boolean }> = ({ x, y, down }) => (
  <div style={{ position: "absolute", left: x, top: y, transform: `scale(${down ? 0.86 : 1})`, transformOrigin: "4px 4px", zIndex: 50, filter: "drop-shadow(0 8px 14px rgba(0,0,0,0.25))" }}>
    <svg width="38" height="38" viewBox="0 0 28 28">
      <path d="M5.5 3.2L22.4 13.1C23.5 13.7 23.2 15.4 21.9 15.6L14.6 16.9L11.1 23.6C10.5 24.7 8.8 24.4 8.6 23.1L4.1 4.6C3.9 3.5 4.6 2.7 5.5 3.2Z" fill={C.ink} stroke="#FFF" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  </div>
);

const pathAt = (frame: number, pts: { f: number; x: number; y: number }[]) => {
  const fs = pts.map((p) => p.f);
  const o = { ...clampOpt, easing: Easing.inOut(Easing.cubic) };
  let i = 0;
  while (i < pts.length - 2 && frame >= pts[i + 1].f) i++;
  const a = pts[i];
  const b = pts[i + 1];
  void fs;
  return {
    x: interpolate(frame, [a.f, b.f], [a.x, b.x], o),
    y: interpolate(frame, [a.f, b.f], [a.y, b.y], o),
  };
};

// Chat bubble in screen space (Fastlane-style conversation).
const Bubble: React.FC<{ from: "user" | "vidmake"; text: string; start: number; end: number; typing?: boolean }> = ({ from, text, start, end, typing }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < start || frame > end + 12) return null;
  const inS = spring({ frame: frame - start, fps, config: { damping: 18, stiffness: 170, mass: 0.7 } });
  const out = interpolate(frame, [end, end + 10], [1, 0], clampOpt);
  const chars = typing ? Math.floor(interpolate(frame, [start + 4, start + 4 + text.length * 1.1], [0, text.length], clampOpt)) : text.length;
  const shown = text.slice(0, chars);
  const user = from === "user";
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        flexDirection: user ? "row-reverse" : "row",
        opacity: Math.min(inS, out),
        transform: `translateY(${(1 - inS) * 18}px) scale(${0.94 + inS * 0.06})`,
        filter: `blur(${(1 - Math.min(inS, out)) * 6}px)`,
      }}
    >
      {user ? (
        <div style={{ width: 40, height: 40, borderRadius: 99, background: "#2B2F36", color: "#FFF", fontFamily: FONT, fontWeight: 700, fontSize: 17, display: "flex", alignItems: "center", justifyContent: "center" }}>
          Y
        </div>
      ) : (
        <VidmakeIcon size={40} />
      )}
      <div
        style={{
          padding: "16px 24px",
          borderRadius: 22,
          fontFamily: FONT,
          fontSize: 30,
          fontWeight: 600,
          letterSpacing: "-0.02em",
          whiteSpace: "nowrap",
          color: user ? "#FFFFFF" : C.ink,
          background: user ? `linear-gradient(135deg, ${C.cyan}, ${C.cyanDeep})` : "rgba(255,255,255,0.96)",
          border: user ? "none" : `1px solid ${C.line}`,
          boxShadow: user ? "0 16px 36px rgba(0,119,194,0.30)" : "0 16px 36px rgba(11,15,23,0.10)",
        }}
      >
        {shown}
        {typing && chars < text.length ? <span style={{ opacity: 0.7 }}>|</span> : null}
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// Stations (world space). Each is mounted only around its time window.
// ----------------------------------------------------------------------------
const Station: React.FC<{ cx: number; from: number; to: number; children: React.ReactNode }> = ({ cx, from, to, children }) => (
  <Sequence from={from} durationInFrames={to - from} layout="none">
    <div style={{ position: "absolute", left: cx - 960, top: 0, width: 1920, height: 1080 }}>{children}</div>
  </Sequence>
);

// A — viral hook in a feed. Camera starts inside the phone, pulls back.
const FeedStation: React.FC = () => {
  const frame = useCurrentFrame();
  const focusBlur = interpolate(frame, [70, 100], [0, 10], clampOpt);
  const side = [
    { src: "v21-hook-viral-2.mp4", n: 77 },
    { src: "v21-hookswithlinks-3.mp4", n: 70 },
    { src: "v21-hook-viral-3.mp4", n: 91 },
    { src: "v21-hookswithlinks-5.mp4", n: 111 },
  ];
  const sideOpacity = interpolate(frame, [20, 48], [0, 1], clampOpt);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 48 }}>
        {side.slice(0, 2).map((c, i) => (
          <div key={i} style={{ opacity: sideOpacity * 0.85, filter: `blur(${4 + focusBlur}px)`, transform: `scale(0.86) translateY(${i === 0 ? 30 : -20}px)` }}>
            <Phone w={330}>
              <Clip src={c.src} frames={c.n} browser />
            </Phone>
          </div>
        ))}
        <div style={{ position: "relative", filter: `blur(${focusBlur * 0.6}px)`, zIndex: 3 }}>
          <Phone w={420}>
            <Clip src="v21-viral-glasses.mp4" frames={81} />
          </Phone>
          <div style={{ position: "absolute", left: "50%", bottom: -58, transform: "translateX(-50%)", opacity: interpolate(frame, [40, 54], [0, 1], clampOpt) }}>
            <Label>
              <Dot color="#F43F5E" /> THIS HOOK WENT VIRAL
            </Label>
          </div>
        </div>
        {side.slice(2).map((c, i) => (
          <div key={i} style={{ opacity: sideOpacity * 0.85, filter: `blur(${4 + focusBlur}px)`, transform: `scale(0.86) translateY(${i === 0 ? -24 : 26}px)` }}>
            <Phone w={330}>
              <Clip src={c.src} frames={c.n} browser />
            </Phone>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

// C — Vidmake Studio card: reference, creator pick, script, Generate.
const StudioStation: React.FC = () => {
  const frame = useCurrentFrame(); // local, station mounted at 140
  const { fps } = useVideoConfig();
  const g = frame + 120; // global frame (station mounted at 120)
  const cardIn = spring({ frame: frame - 14, fps, config: { damping: 20, stiffness: 120, mass: 0.9 } });
  const script = "POV: you finally automated your UGC";
  const typed = script.slice(0, Math.floor(interpolate(g, [214, 238], [0, script.length], clampOpt)));
  const picked = g >= 202;
  const gen = interpolate(g, [246, 268], [0, 1], clampOpt);
  const cur = pathAt(g, [
    { f: 160, x: 1500, y: 980 },
    { f: 196, x: 890, y: 520 },
    { f: 208, x: 890, y: 520 },
    { f: 238, x: 1470, y: 800 },
    { f: 280, x: 1470, y: 800 },
  ]);
  const creators = [
    { img: "v21-creator-a.jpg", rot: -7, dx: -150 },
    { img: "v21-creator-pick.jpg", rot: 0, dx: 0 },
    { img: "v21-creator-b.jpg", rot: 7, dx: 150 },
  ];
  const col: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 18, alignItems: "flex-start" };
  const head = (n: string, t: string) => (
    <div style={{ fontFamily: MONO, fontSize: 15, fontWeight: 600, letterSpacing: "0.1em", color: C.muted }}>
      {n} · {t}
    </div>
  );
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          width: 1440,
          height: 800,
          borderRadius: 36,
          background: "rgba(255,255,255,0.97)",
          border: `1px solid ${C.line}`,
          boxShadow: "0 60px 120px rgba(11,15,23,0.14), 0 10px 30px rgba(11,15,23,0.06)",
          opacity: cardIn,
          transform: `translateY(${(1 - cardIn) * 60}px) scale(${0.96 + cardIn * 0.04})`,
          overflow: "hidden",
          position: "relative",
        }}
      >
        <div style={{ height: 76, display: "flex", alignItems: "center", gap: 14, padding: "0 32px", borderBottom: `1px solid ${C.line}` }}>
          <VidmakeIcon size={38} />
          <span style={{ fontFamily: FONT, fontWeight: 800, fontSize: 24, color: C.ink, letterSpacing: "-0.03em" }}>Vidmake</span>
          <span style={{ fontFamily: FONT, fontSize: 20, color: C.muted }}>/ Hook Remix</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "300px 1fr 440px", gap: 48, padding: "40px 48px" }}>
          <div style={col}>
            {head("1", "REFERENCE")}
            <Phone w={250}>
              <Clip src="v21-viral-glasses.mp4" frames={81} />
            </Phone>
          </div>
          <div style={col}>
            {head("2", "CREATOR")}
            <div style={{ position: "relative", width: "100%", height: 470 }}>
              {creators.map((c, i) => {
                const sel = i === 1 && picked;
                const lift = i === 1 ? spring({ frame: g - 202, fps, config: { damping: 14, stiffness: 180 } }) : 0;
                const fan = spring({ frame: frame - 26 - i * 4, fps, config: { damping: 18, stiffness: 140 } });
                return (
                  <div
                    key={i}
                    style={{
                      position: "absolute",
                      left: "50%",
                      top: 30,
                      width: 240,
                      height: 340,
                      marginLeft: -120 + c.dx * fan,
                      transform: `rotate(${c.rot * fan}deg) translateY(${-lift * 22}px) scale(${1 + lift * 0.05})`,
                      borderRadius: 24,
                      overflow: "hidden",
                      zIndex: i === 1 ? 3 : 1,
                      boxShadow: sel ? `0 0 0 4px ${C.cyan}, 0 30px 60px rgba(0,119,194,0.30)` : "0 20px 44px rgba(11,15,23,0.18)",
                      opacity: i === 1 || !picked ? 1 : 0.55,
                    }}
                  >
                    <Img src={V(c.img)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    {sel ? (
                      <div style={{ position: "absolute", top: 12, right: 12, width: 34, height: 34, borderRadius: 99, background: C.cyan, color: "#FFF", fontFamily: FONT, fontWeight: 800, fontSize: 20, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${lift})` }}>
                        ✓
                      </div>
                    ) : null}
                  </div>
                );
              })}
              <div style={{ position: "absolute", left: "50%", top: 400, transform: "translateX(-50%)", opacity: picked ? 1 : 0 }}>
                <Label dark>NEW CREATOR · YOUR BRAND</Label>
              </div>
            </div>
          </div>
          <div style={{ ...col, height: 590 }}>
            {head("3", "SCRIPT")}
            <div style={{ width: "100%", minHeight: 150, borderRadius: 20, border: `1.5px solid ${g >= 212 && g < 246 ? C.cyan : C.line}`, padding: "22px 24px", fontFamily: FONT, fontSize: 30, fontWeight: 600, color: C.ink, lineHeight: 1.25, letterSpacing: "-0.02em", background: "#FAFAF8" }}>
              {typed}
              {g >= 212 && g < 246 && Math.floor(g / 8) % 2 === 0 ? <span style={{ color: C.cyan }}>|</span> : null}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <Label>9:16</Label>
              <Label>SOUND ON</Label>
              <Label>SAME MOTION</Label>
            </div>
            <div style={{ flex: 1 }} />
            <div
              style={{
                alignSelf: "flex-end",
                position: "relative",
                width: 300,
                height: 76,
                borderRadius: 999,
                background: C.black,
                overflow: "hidden",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transform: `scale(${g >= 240 && g <= 246 ? 0.95 : 1})`,
                boxShadow: "0 18px 40px rgba(11,15,23,0.25)",
              }}
            >
              <div style={{ position: "absolute", inset: 0, width: `${gen * 100}%`, background: `linear-gradient(90deg, ${C.cyanDeep}, ${C.cyan})` }} />
              <span style={{ position: "relative", fontFamily: FONT, fontSize: 28, fontWeight: 700, color: "#FFF", letterSpacing: "-0.02em" }}>
                {gen > 0 ? "Generating…" : "Generate"}
              </span>
            </div>
          </div>
        </div>
        <Cursor x={cur.x - 240} y={cur.y - 140} down={(g >= 200 && g <= 205) || (g >= 240 && g <= 246)} />
      </div>
    </AbsoluteFill>
  );
};

// D/E — side-by-side source vs Vidmake recreation.
const PairStation: React.FC<{ title: string; src: string; rec: string; srcLabel: string; start: number }> = ({ title, src, rec, srcLabel, start }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const g = frame + start;
  const a = spring({ frame: frame - 10, fps, config: { damping: 18, stiffness: 140 } });
  const b = spring({ frame: frame - 15, fps, config: { damping: 18, stiffness: 140 } });
  return (
    <AbsoluteFill style={{ alignItems: "center" }}>
      <div style={{ position: "absolute", top: 70 }}>
        <BlurWords text={title} start={14} size={76} />
      </div>
      <div style={{ position: "absolute", top: 205, display: "flex", gap: 56, alignItems: "flex-start" }}>
        {[
          { el: src, lab: srcLabel, p: a, ring: false, dark: false },
          { el: rec, lab: "VIDMAKE · NEW CREATOR", p: b, ring: true, dark: true },
        ].map((x, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 22, opacity: x.p, transform: `translateY(${(1 - x.p) * 50}px)` }}>
            <Phone w={430} ring={x.ring}>
              <Clip src={x.el} />
            </Phone>
            <Label dark={x.dark}>
              {x.ring ? <Dot /> : <Dot color="#F43F5E" />} {x.lab}
            </Label>
          </div>
        ))}
      </div>
      {void g}
    </AbsoluteFill>
  );
};

// F — library of viral hooks (Explore gallery), cascading in.
const LibraryStation: React.FC = () => {
  const frame = useCurrentFrame(); // mounted at 448
  const { fps } = useVideoConfig();
  const clips = [
    { src: "v21-hook-viral-1.mp4", n: 70 },
    { src: "v21-hook-viral-4.mp4", n: 116 },
    { src: "v21-v17-lib-1.mp4", n: 88 },
    { src: "v21-hookswithlinks-6.mp4", n: 91 },
    { src: "v21-hookswithlinks-7.mp4", n: 82 },
    { src: "v21-hook-regen-2.mp4", n: 83 },
    { src: "v21-hook-regen-3.mp4", n: 82 },
    { src: "v21-hook-regen-1.mp4", n: 134 },
  ];
  return (
    <AbsoluteFill style={{ alignItems: "center" }}>
      <div style={{ position: "absolute", top: 150, display: "grid", gridTemplateColumns: "repeat(4, 214px)", gap: 26 }}>
        {clips.map((c, i) => {
          const p = spring({ frame: frame - 18 - i * 3, fps, config: { damping: 16, stiffness: 150, mass: 0.8 } });
          return (
            <div key={i} style={{ opacity: p, transform: `translateY(${(1 - p) * 70}px) scale(${0.85 + p * 0.15})`, filter: `blur(${(1 - p) * 8}px)` }}>
              <Phone w={214}>
                <Clip src={c.src} frames={c.n} />
                <div style={{ position: "absolute", left: 10, bottom: 10 }}>
                  <Label style={{ fontSize: 11, padding: "5px 10px" }}>REMIX</Label>
                </div>
              </Phone>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", top: 952 }}>
        <BlurWords text="A library of viral hooks, [ready] [to] [remix.]" start={36} size={44} weight={650} stagger={2} />
      </div>
    </AbsoluteFill>
  );
};

// G — scheduling to three platforms.
const ScheduleStation: React.FC = () => {
  const frame = useCurrentFrame(); // mounted at 560
  const { fps } = useVideoConfig();
  const items = [
    { src: "v20-hook-rec.mp4", plat: "Instagram Reels", time: "Tue · 9:00 AM", color: "#E1306C", rot: -6, y: 30 },
    { src: "v20-th-rec.mp4", plat: "TikTok", time: "Wed · 12:30 PM", color: "#111111", rot: 0, y: 0 },
    { src: "v21-hook-regen-1.mp4", plat: "YouTube Shorts", time: "Thu · 6:00 PM", color: "#FF0000", rot: 6, y: 30 },
  ];
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ display: "flex", gap: 70, alignItems: "flex-start", marginTop: -30 }}>
        {items.map((it, i) => {
          const p = spring({ frame: frame - 18 - i * 5, fps, config: { damping: 17, stiffness: 140 } });
          const chip = spring({ frame: frame - 50 - i * 9, fps, config: { damping: 12, stiffness: 200, mass: 0.6 } });
          return (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20, opacity: p, transform: `translateY(${it.y + (1 - p) * 80}px) rotate(${it.rot * p}deg)` }}>
              <Phone w={330}>
                <Clip src={it.src} />
              </Phone>
              <Label>
                <Dot color={it.color} /> {it.plat.toUpperCase()}
              </Label>
              <div style={{ transform: `scale(${chip})`, opacity: chip }}>
                <Label dark>
                  <span style={{ color: C.cyan }}>✓</span> SCHEDULED · {it.time.toUpperCase()}
                </Label>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// H — finale.
const FinaleStation: React.FC = () => {
  const frame = useCurrentFrame(); // mounted at 676
  const { fps } = useVideoConfig();
  const g = frame + 656;
  const icon = spring({ frame: g - 688, fps, config: { damping: 13, stiffness: 160 } });
  const cta = spring({ frame: g - 728, fps, config: { damping: 16, stiffness: 160 } });
  const clicked = g >= 776;
  const fill = interpolate(g, [776, 790], [0, 1], clampOpt);
  const cur = pathAt(g, [
    { f: 736, x: 1400, y: 1000 },
    { f: 770, x: 880, y: 630 },
    { f: 840, x: 880, y: 630 },
  ]);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: -40 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 30 }}>
          <div style={{ transform: `scale(${icon}) rotate(${(1 - icon) * -20}deg)` }}>
            <VidmakeIcon size={140} />
          </div>
          <BlurWords text="Vidmake" start={30} size={170} weight={800} />
        </div>
        <div style={{ marginTop: 26 }}>
          <BlurWords text="The AI video studio for [SaaS] [marketing.]" start={44} size={54} weight={600} stagger={2} />
        </div>
        <div style={{ marginTop: 58, display: "flex", alignItems: "center", gap: 20, opacity: cta, transform: `translateY(${(1 - cta) * 30}px)` }}>
          <div style={{ position: "relative", height: 92, padding: "0 46px", borderRadius: 999, background: C.black, overflow: "hidden", display: "flex", alignItems: "center", transform: `scale(${g >= 776 && g <= 781 ? 0.96 : 1})`, boxShadow: "0 24px 50px rgba(11,15,23,0.25)" }}>
            <div style={{ position: "absolute", inset: 0, width: `${fill * 100}%`, background: `linear-gradient(90deg, ${C.cyanDeep}, ${C.cyan})` }} />
            <span style={{ position: "relative", fontFamily: FONT, fontSize: 36, fontWeight: 700, color: "#FFF", letterSpacing: "-0.02em" }}>
              {clicked ? "✓ Start creating" : "Start with Vidmake"}
            </span>
          </div>
          <Label style={{ fontSize: 20, padding: "12px 20px" }}>FROM $29/MO</Label>
        </div>
        <div style={{ marginTop: 34, fontFamily: MONO, fontSize: 26, fontWeight: 600, letterSpacing: "0.06em", color: C.muted, opacity: cta }}>vidmake.io</div>
      </div>
      <Cursor x={cur.x} y={cur.y} down={g >= 774 && g <= 781} />
    </AbsoluteFill>
  );
};

// ----------------------------------------------------------------------------
// Master
// ----------------------------------------------------------------------------
export const VidmakeLaunchV21: React.FC = () => {
  const frame = useCurrentFrame();
  const cam = cameraAt(frame);
  const prev = cameraAt(Math.max(0, frame - 1));
  const vx = (cam.x - prev.x) * cam.s;
  const vs = Math.abs(cam.s - prev.s) * 900;
  const blurX = Math.min(40, Math.abs(vx) / 9);
  const blurY = Math.min(10, vs / 6);
  const tx = 960 - cam.x * cam.s;
  const ty = 540 - cam.y * cam.s;
  const bloomX = interpolate(frame, [0, VIDMAKE_V21_FRAMES], [0, -180]);

  return (
    <AbsoluteFill style={{ backgroundColor: C.canvas, overflow: "hidden" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;600;700&display=swap');`}</style>

      {/* Ambient brand bloom (screen space, slow drift) */}
      <div style={{ position: "absolute", left: 360 + bloomX, top: 520, width: 1400, height: 900, borderRadius: "50%", background: "radial-gradient(closest-side, rgba(0,174,255,0.30), rgba(0,174,255,0.10) 55%, transparent)", filter: "blur(40px)" }} />
      <div style={{ position: "absolute", left: 1100 - bloomX, top: 640, width: 900, height: 600, borderRadius: "50%", background: "radial-gradient(closest-side, rgba(255,170,90,0.20), transparent)", filter: "blur(50px)" }} />

      <svg width="0" height="0" style={{ position: "absolute" }}>
        <filter id="v21-mblur" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation={`${blurX.toFixed(2)} ${blurY.toFixed(2)}`} />
        </filter>
      </svg>

      {/* World */}
      <div style={{ position: "absolute", inset: 0, filter: blurX + blurY > 0.4 ? "url(#v21-mblur)" : undefined }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: 1920, height: 1080, transformOrigin: "0 0", transform: `translate(${tx}px, ${ty}px) scale(${cam.s})` }}>
          <Station cx={ST.feed} from={0} to={162}>
            <FeedStation />
          </Station>
          <Station cx={ST.studio} from={120} to={282}>
            <StudioStation />
          </Station>
          <Station cx={ST.hook} from={242} to={378}>
            <PairStation title="Same hook. [New] [creator.]" src="v20-hook-src.mp4" rec="v20-hook-rec.mp4" srcLabel="ORIGINAL VIRAL HOOK" start={242} />
          </Station>
          <Station cx={ST.apple} from={340} to={466}>
            <PairStation title="Same hands. [Same] [props.]" src="v20-th-src.mp4" rec="v20-th-rec.mp4" srcLabel="ORIGINAL TALKING HEAD" start={340} />
          </Station>
          <Station cx={ST.library} from={428} to={578}>
            <LibraryStation />
          </Station>
          <Station cx={ST.schedule} from={540} to={696}>
            <ScheduleStation />
          </Station>
          <Station cx={ST.finale} from={656} to={VIDMAKE_V21_FRAMES}>
            <FinaleStation />
          </Station>
        </div>
      </div>

      {/* Conversation layer (screen space) */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, pointerEvents: "none" }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 380, display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
          <Bubble from="user" text="Can we make this for our SaaS?" start={82} end={140} typing />
          <Bubble from="vidmake" text="On it. Same hook, new creator." start={116} end={140} />
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 36, display: "flex", justifyContent: "center" }}>
          <Bubble from="user" text="Show me more hooks like this." start={440} end={552} typing />
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: 70, display: "flex", justifyContent: "center" }}>
          <Bubble from="vidmake" text="Scheduled to TikTok, Instagram and YouTube." start={584} end={672} />
        </div>
      </div>

      {/* Sound */}
      <Audio src={V("bg-music.mp3")} volume={(f) => 0.7 * interpolate(f, [VIDMAKE_V21_FRAMES - 30, VIDMAKE_V21_FRAMES], [1, 0], clampOpt)} />
      {WHIP_STARTS.map((f) => (
        <Sequence key={f} from={f - 2} durationInFrames={30}>
          <Audio src={V("sfx-whoosh.mp3")} volume={0.32} />
        </Sequence>
      ))}
      {[82, 116, 440, 584].map((f) => (
        <Sequence key={`p${f}`} from={f} durationInFrames={20}>
          <Audio src={V("sfx-pop.mp3")} volume={0.3} />
        </Sequence>
      ))}
      {[201, 241, 775].map((f) => (
        <Sequence key={`c${f}`} from={f} durationInFrames={20}>
          <Audio src={V("sfx-click.mp3")} volume={0.45} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
