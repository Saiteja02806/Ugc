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

// ============================================================================
// VIDMAKE LAUNCH v22 — built from scratch (2026-11-17, user-approved).
// Goal: match the energy of the D:\assests references (Fastlane launch film,
// text-animation presets): 60 fps, something new every few frames, a centred
// hero object, a constant stream of real reels flying past in depth, a 3D
// carousel, fast typed/slammed typography, short 1–3 s beats, no dead ending.
// Story: viral hook -> "want it for your SaaS?" -> Vidmake reads it ->
// same hook / new creator -> same hands / same props -> hook library ->
// scheduled everywhere -> Vidmake CTA. No invented metrics.
// ============================================================================

export const VIDMAKE_V22_FPS = 60;
export const VIDMAKE_V22_FRAMES = 1320; // 22.0 s

const FONT = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
const MONO = "'JetBrains Mono', 'SFMono-Regular', Consolas, monospace";
const C = {
  canvas: "#F3F2EE",
  ink: "#0A0D14",
  muted: "#6B7280",
  line: "rgba(10,13,20,0.08)",
  cyan: "#00AEFF",
  cyanDeep: "#0074C4",
  black: "#05070B",
};
const V = (p: string) => staticFile(`explore/covers/sources/vidmake/${p}`);
const CL = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const THUMBS = [
  ...Array.from({ length: 8 }, (_, i) => `hook-lib-${i + 1}.jpg`),
  ...Array.from({ length: 8 }, (_, i) => `th-lib-${i + 1}.jpg`),
  ...Array.from({ length: 11 }, (_, i) => `v17-lib-${i + 1}.jpg`),
  ...Array.from({ length: 5 }, (_, i) => `v19-casc-${i + 1}.jpg`),
];

// Deterministic pseudo-random
const rnd = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ----------------------------------------------------------------------------
// Scene timing (60 fps)
// ----------------------------------------------------------------------------
const S = {
  hookText: [0, 132],
  wantText: [120, 236],
  orb: [224, 430],
  hookPair: [418, 600],
  applePair: [588, 724],
  library: [712, 904],
  schedule: [892, 1084],
  finale: [1072, VIDMAKE_V22_FRAMES],
} as const;

// Stream behaviour per frame: speed (+ = toward camera, - = into the centre),
// and overall visibility.
const streamSpeed = (f: number) =>
  interpolate(
    f,
    [0, 40, 210, 236, 300, 400, 430, 470, 700, 740, 880, 1072, 1100, 1180, 1320],
    [0.006, 0.010, 0.010, 0.020, -0.020, -0.024, 0.030, 0.006, 0.006, 0.014, 0.006, 0.006, 0.034, 0.006, 0.004],
    CL
  );
const streamOpacity = (f: number) =>
  interpolate(f, [0, 20, 430, 470, 700, 730, 880, 900, 1072, 1090], [0, 1, 1, 0.45, 0.45, 0.2, 0.2, 0.45, 0.45, 1], CL);

// ----------------------------------------------------------------------------
// Background: canvas, blooms and a depth stream of real reel thumbnails.
// ----------------------------------------------------------------------------
const Backdrop: React.FC = () => {
  const f = useCurrentFrame();
  const drift = Math.sin(f / 90) * 60;
  return (
    <AbsoluteFill style={{ background: C.canvas, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 260 + drift, top: 380, width: 1400, height: 1000, borderRadius: "50%", background: "radial-gradient(closest-side, rgba(0,174,255,0.34), rgba(0,174,255,0.10) 55%, transparent)", filter: "blur(30px)" }} />
      <div style={{ position: "absolute", left: 1080 - drift, top: 600, width: 900, height: 700, borderRadius: "50%", background: "radial-gradient(closest-side, rgba(255,160,80,0.22), transparent)", filter: "blur(40px)" }} />
    </AbsoluteFill>
  );
};

const Stream: React.FC = () => {
  const f = useCurrentFrame();
  // Integrate speed so direction changes stay continuous.
  let phase = 0;
  for (let i = 0; i < f; i++) phase += streamSpeed(i);
  const vis = streamOpacity(f);
  const speed = Math.abs(streamSpeed(f));
  const N = 26;
  const cards = Array.from({ length: N }, (_, i) => {
    const ang = rnd(i + 1) * Math.PI * 2;
    const rad = 0.55 + rnd(i + 7) * 0.6; // keep the centre clear for the hero content
    let z = (rnd(i + 3) + phase) % 1;
    if (z < 0) z += 1;
    const depth = 1 - z; // 0 far, 1 near
    const persp = 0.16 + depth * depth * 1.25;
    const x = 960 + Math.cos(ang) * rad * 1100 * persp;
    const y = 540 + Math.sin(ang) * rad * 640 * persp;
    const fade = interpolate(depth, [0, 0.15, 0.85, 1], [0, 1, 1, 0], CL);
    const blur = depth > 0.7 ? (depth - 0.7) * 30 : (0.3 - Math.min(depth, 0.3)) * 10;
    const streak = Math.min(18, speed * 600 * depth);
    return { i, x, y, persp, fade, blur: blur + streak * 0.35, depth, rot: (rnd(i + 9) - 0.5) * 24, img: THUMBS[i % THUMBS.length] };
  }).sort((a, b) => a.depth - b.depth);
  if (vis < 0.01) return null;
  return (
    <AbsoluteFill style={{ opacity: vis, pointerEvents: "none", zIndex: 1 }}>
      {cards.map((c) => (
        <div
          key={c.i}
          style={{
            position: "absolute",
            left: c.x,
            top: c.y,
            width: 150,
            height: 266,
            marginLeft: -75,
            marginTop: -133,
            transform: `scale(${c.persp}) rotate(${c.rot}deg)`,
            opacity: c.fade,
            filter: `blur(${c.blur.toFixed(1)}px)`,
            borderRadius: 18,
            overflow: "hidden",
            boxShadow: "0 18px 40px rgba(10,13,20,0.18)",
            background: "#222",
          }}
        >
          <Img src={V(c.img)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      ))}
    </AbsoluteFill>
  );
};

// ----------------------------------------------------------------------------
// Typography
// ----------------------------------------------------------------------------
// Words slam in: oversized + blurred -> crisp, one every `gap` frames.
const Slam: React.FC<{ text: string; at: number; size: number; gap?: number; color?: string }> = ({ text, at, size, gap = 7, color = C.ink }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = text.split(" ");
  return (
    <div style={{ display: "flex", justifyContent: "center", flexWrap: "nowrap", fontFamily: FONT, fontWeight: 800, fontSize: size, letterSpacing: "-0.05em", lineHeight: 1, color, whiteSpace: "nowrap" }}>
      {words.map((w, i) => {
        const accent = w.startsWith("[");
        const clean = w.replace(/[[\]]/g, "");
        const s = spring({ frame: f - at - i * gap, fps, config: { damping: 14, stiffness: 260, mass: 0.6 } });
        const appear = interpolate(f - at - i * gap, [0, 4], [0, 1], CL);
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              marginRight: size * 0.22,
              opacity: appear,
              transform: `scale(${interpolate(s, [0, 1], [1.7, 1])}) translateY(${(1 - s) * -size * 0.1}px)`,
              filter: `blur(${(1 - s) * 22}px)`,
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

// Fast typing, `cpf` characters per frame, with block caret.
const Type: React.FC<{ text: string; at: number; size: number; cpf?: number; weight?: number; mono?: boolean; color?: string; accentFrom?: number }> = ({
  text,
  at,
  size,
  cpf = 0.7,
  weight = 750,
  mono,
  color = C.ink,
  accentFrom,
}) => {
  const f = useCurrentFrame();
  const n = Math.max(0, Math.min(text.length, Math.floor((f - at) * cpf)));
  if (f < at) return null;
  const typing = n < text.length;
  const a = accentFrom ?? text.length;
  return (
    <div style={{ fontFamily: mono ? MONO : FONT, fontSize: size, fontWeight: weight, letterSpacing: mono ? "0.04em" : "-0.04em", color, whiteSpace: "nowrap", lineHeight: 1.05 }}>
      <span>{text.slice(0, Math.min(n, a))}</span>
      <span style={{ color: C.cyanDeep }}>{n > a ? text.slice(a, n) : ""}</span>
      {typing || Math.floor(f / 16) % 2 === 0 ? (
        <span style={{ display: "inline-block", width: size * 0.09, height: size * 0.9, marginLeft: size * 0.06, background: C.cyan, verticalAlign: "-0.1em", opacity: typing ? 1 : 0.8 }} />
      ) : null}
    </div>
  );
};

const Chip: React.FC<{ children: React.ReactNode; dark?: boolean; size?: number; style?: React.CSSProperties }> = ({ children, dark, size = 18, style }) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 10,
      padding: `${size * 0.45}px ${size * 0.9}px`,
      borderRadius: 999,
      fontFamily: MONO,
      fontSize: size,
      fontWeight: 650,
      letterSpacing: "0.07em",
      whiteSpace: "nowrap",
      color: dark ? "#FFF" : C.ink,
      background: dark ? C.black : "rgba(255,255,255,0.94)",
      border: dark ? "none" : `1px solid ${C.line}`,
      boxShadow: "0 10px 26px rgba(10,13,20,0.12)",
      ...style,
    }}
  >
    {children}
  </div>
);

// ----------------------------------------------------------------------------
// Objects
// ----------------------------------------------------------------------------
const Phone: React.FC<{ w: number; children: React.ReactNode; glow?: boolean; style?: React.CSSProperties }> = ({ w, children, glow, style }) => {
  const h = Math.round((w * 16) / 9);
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: w * 0.12,
        padding: w * 0.024,
        background: C.black,
        boxShadow: glow ? `0 0 0 4px ${C.cyan}, 0 0 60px rgba(0,174,255,0.45), 0 40px 90px rgba(10,13,20,0.25)` : "0 40px 90px rgba(10,13,20,0.25), 0 8px 20px rgba(10,13,20,0.14)",
        flexShrink: 0,
        ...style,
      }}
    >
      <div style={{ width: "100%", height: "100%", borderRadius: w * 0.1, overflow: "hidden", position: "relative", background: "#111" }}>{children}</div>
    </div>
  );
};
const Vid: React.FC<{ src: string }> = ({ src }) => <OffthreadVideo src={V(src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />;

const Logo: React.FC<{ size: number }> = ({ size }) => (
  <div style={{ width: size, height: size, borderRadius: size * 0.26, background: "#000", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 ${size * 0.15}px ${size * 0.4}px rgba(0,116,196,0.35)`, flexShrink: 0 }}>
    <Img src={V("vidmake-logo.png")} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
  </div>
);

// Hero tile: the Vidmake app-icon shape. The logo PNG is opaque #000, so the
// tile face is exactly #000 and the logo fills it edge to edge — no visible
// inner square at any zoom level.
const Orb: React.FC<{ size: number; spin: number; pulse: number }> = ({ size, spin, pulse }) => {
  const r = size * 0.26;
  return (
    <div style={{ position: "relative", width: size, height: size }}>
      <div style={{ position: "absolute", inset: -size * 0.34, borderRadius: r * 2, background: "radial-gradient(closest-side, rgba(0,174,255,0.45), transparent)", filter: "blur(22px)", transform: `scale(${1 + pulse * 0.12})` }} />
      {/* rotating light ring, same rounded-square shape */}
      <div style={{ position: "absolute", inset: -10, borderRadius: r + 10, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: "50%", top: "50%", width: size * 2, height: size * 2, marginLeft: -size, marginTop: -size, background: `conic-gradient(from ${spin}deg, rgba(0,174,255,0), ${C.cyan}, rgba(124,226,255,0.95), rgba(0,174,255,0) 65%)` }} />
      </div>
      <div style={{ position: "absolute", inset: -4, borderRadius: r + 4, background: C.canvas }} />
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: r,
          background: "#000",
          overflow: "hidden",
          boxShadow: "0 30px 70px rgba(10,13,20,0.35), 0 0 0 1px rgba(255,255,255,0.06)",
          transform: `scale(${1 + pulse * 0.025})`,
        }}
      >
        <Img src={V("vidmake-logo.png")} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }} />
        <div style={{ position: "absolute", inset: 0, borderRadius: r, background: "linear-gradient(160deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 38%)" }} />
      </div>
    </div>
  );
};

const Cursor: React.FC<{ x: number; y: number; down?: boolean }> = ({ x, y, down }) => (
  <div style={{ position: "absolute", left: x, top: y, transform: `scale(${down ? 0.84 : 1})`, transformOrigin: "4px 4px", zIndex: 60, filter: "drop-shadow(0 10px 16px rgba(0,0,0,0.28))" }}>
    <svg width="44" height="44" viewBox="0 0 28 28">
      <path d="M5.5 3.2L22.4 13.1C23.5 13.7 23.2 15.4 21.9 15.6L14.6 16.9L11.1 23.6C10.5 24.7 8.8 24.4 8.6 23.1L4.1 4.6C3.9 3.5 4.6 2.7 5.5 3.2Z" fill={C.ink} stroke="#FFF" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  </div>
);

// Scene wrapper: push-through exit (scale up, blur, fade) in the last frames.
const Scene: React.FC<{ range: readonly [number, number]; children: React.ReactNode; exit?: number }> = ({ range, children, exit = 14 }) => {
  const [a, b] = range;
  return (
    <Sequence from={a} durationInFrames={b - a}>
      <ExitWrap len={b - a} exit={exit}>
        {children}
      </ExitWrap>
    </Sequence>
  );
};
const ExitWrap: React.FC<{ len: number; exit: number; children: React.ReactNode }> = ({ len, exit, children }) => {
  const f = useCurrentFrame();
  const t = interpolate(f, [len - exit, len], [0, 1], { ...CL, easing: Easing.in(Easing.cubic) });
  return (
    <AbsoluteFill style={{ zIndex: 10, transform: `scale(${1 + t * 0.35})`, opacity: 1 - t, filter: t > 0.01 ? `blur(${t * 24}px)` : undefined }}>
      {/* soft canvas halo keeps the centre readable over the stream */}
      <div style={{ position: "absolute", left: 160, top: 90, width: 1600, height: 900, borderRadius: "50%", background: "radial-gradient(closest-side, rgba(243,242,238,0.92), rgba(243,242,238,0.55) 60%, transparent)" }} />
      {children}
    </AbsoluteFill>
  );
};

// ----------------------------------------------------------------------------
// Scenes (local frames)
// ----------------------------------------------------------------------------
const HookTextScene: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ transform: `scale(${1 + f * 0.0012})` }}>
        <Slam text="You saw a" at={6} size={170} />
        <div style={{ height: 14 }} />
        <Slam text="[viral] [hook.]" at={26} size={210} gap={8} />
      </div>
    </AbsoluteFill>
  );
};

const WantTextScene: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ transform: `scale(${1 + f * 0.0012})` }}>
        <Slam text="Want it for" at={12} size={170} gap={6} />
        <div style={{ height: 14 }} />
        <Slam text="your [SaaS?]" at={30} size={210} gap={8} />
      </div>
    </AbsoluteFill>
  );
};

const OrbScene: React.FC = () => {
  const f = useCurrentFrame(); // 0..206
  const { fps } = useVideoConfig();
  const inS = spring({ frame: f - 4, fps, config: { damping: 11, stiffness: 160, mass: 0.8 } });
  const pulse = (Math.sin(f / 5) + 1) / 2;
  const stages = [
    { at: 20, label: "READING THE HOOK", to: 100, end: 84 },
    { at: 84, label: "MAPPING MOTION & PACING", to: 100, end: 140 },
    { at: 140, label: "CASTING A NEW CREATOR", to: 100, end: 206 },
  ];
  const st = stages.find((s) => f < s.end) ?? stages[stages.length - 1];
  const pct = Math.floor(interpolate(f, [st.at, st.end - 8], [0, st.to], CL));
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "absolute", top: 120 }}>
        <Type text="Vidmake reads every frame." at={22} size={84} accentFrom={8} cpf={0.75} />
      </div>
      <div style={{ transform: `scale(${inS}) rotate(${(1 - inS) * -40}deg)` }}>
        <Orb size={320} spin={f * 7} pulse={pulse} />
      </div>
      <div style={{ position: "absolute", top: 790, display: "flex", flexDirection: "column", alignItems: "center", gap: 16, opacity: interpolate(f, [16, 24], [0, 1], CL) }}>
        <Chip dark size={22}>
          <span style={{ color: C.cyan }}>●</span> {st.label}
          <span style={{ color: C.cyan, minWidth: 64, textAlign: "right" }}>{pct}%</span>
        </Chip>
        <div style={{ width: 460, height: 6, borderRadius: 99, background: "rgba(10,13,20,0.08)", overflow: "hidden" }}>
          <div style={{ width: `${interpolate(f, [20, 196], [0, 100], CL)}%`, height: "100%", background: `linear-gradient(90deg, ${C.cyanDeep}, ${C.cyan})` }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const PairScene: React.FC<{ title: string; accentFrom: number; src: string; rec: string; srcLabel: string; len: number }> = ({ title, accentFrom, src, rec, srcLabel, len }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = (d: number) => spring({ frame: f - d, fps, config: { damping: 15, stiffness: 210, mass: 0.7 } });
  const a = pop(2);
  const b = pop(8);
  const sway = Math.sin(f / 26) * 4;
  const scanX = interpolate(f, [40, len - 30], [-80, 1160], { ...CL, easing: Easing.inOut(Easing.cubic) });
  const synced = f > 70;
  return (
    <AbsoluteFill style={{ alignItems: "center" }}>
      <div style={{ position: "absolute", top: 70 }}>
        <Type text={title} at={6} size={96} accentFrom={accentFrom} cpf={0.8} />
      </div>
      <div style={{ position: "absolute", top: 210, width: 1100, height: 830, perspective: 1600 }}>
        {[
          { el: src, lab: srcLabel, p: a, side: -1 },
          { el: rec, lab: "VIDMAKE · NEW CREATOR", p: b, side: 1 },
        ].map((x, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x.side < 0 ? 70 : 590,
              top: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 18,
              transform: `translate(${(1 - x.p) * -x.side * 420}px, ${(1 - x.p) * 160}px) scale(${0.3 + x.p * 0.7}) rotateY(${x.side * (14 - x.p * 6) + sway}deg)`,
              opacity: Math.min(1, x.p * 2),
            }}
          >
            <Phone w={420} glow={i === 1}>
              <Vid src={x.el} />
              {synced ? (
                <div style={{ position: "absolute", right: 14, top: 14 }}>
                  <Chip size={14} dark={i === 1}>
                    <span style={{ color: i === 1 ? C.cyan : "#F43F5E" }}>●</span> {i === 1 ? "IN SYNC" : "SOURCE"}
                  </Chip>
                </div>
              ) : null}
            </Phone>
            <Chip dark={i === 1}>{x.lab}</Chip>
          </div>
        ))}
        {/* scan beam */}
        <div style={{ position: "absolute", left: scanX, top: -10, width: 6, height: 770, borderRadius: 99, background: C.cyan, boxShadow: `0 0 24px ${C.cyan}, 0 0 60px rgba(0,174,255,0.6)`, opacity: interpolate(f, [40, 52, len - 40, len - 30], [0, 0.9, 0.9, 0], CL) }} />
      </div>
    </AbsoluteFill>
  );
};

const LibraryScene: React.FC = () => {
  const f = useCurrentFrame(); // 0..192
  const { fps } = useVideoConfig();
  const N = 14;
  const rotSpeed = interpolate(f, [0, 30, 150, 192], [2.2, 0.9, 0.6, 1.6], CL);
  let rot = 0;
  for (let i = 0; i < f; i++) rot += interpolate(i, [0, 30, 150, 192], [2.2, 0.9, 0.6, 1.6], CL);
  void rotSpeed;
  const inS = spring({ frame: f, fps, config: { damping: 18, stiffness: 120 } });
  const R = 700 * Math.max(inS, 0.02); // never 0: R is also an interpolate range
  const items = Array.from({ length: N }, (_, i) => {
    const ang = ((i / N) * 360 + rot) % 360;
    const rad = (ang * Math.PI) / 180;
    const x = Math.sin(rad) * R;
    const z = Math.cos(rad) * R;
    const p = 2400 / (2400 - z);
    return { i, x, z, p, ang };
  }).sort((a, b) => a.z - b.z);
  const videos: Record<number, string> = { 0: "v21-hook-viral-1.mp4", 5: "v21-hookswithlinks-6.mp4", 10: "v21-hook-regen-2.mp4" };
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "absolute", top: 70 }}>
        <Type text="A library of viral hooks." at={8} size={96} accentFrom={2} cpf={0.8} />
      </div>
      <div style={{ position: "absolute", left: 960, top: 640 }}>
        {items.map((c) => {
          const front = interpolate(c.z, [-R, R], [0, 1], CL);
          return (
            <div
              key={c.i}
              style={{
                position: "absolute",
                left: c.x * c.p - 120 * c.p,
                top: -213 * c.p,
                width: 240,
                height: 426,
                transformOrigin: "0 0",
                transform: `scale(${c.p}) rotateY(${Math.sin((c.ang * Math.PI) / 180) * -28}deg)`,
                borderRadius: 26,
                overflow: "hidden",
                opacity: 0.35 + front * 0.65,
                filter: `blur(${(1 - front) * 6}px) brightness(${0.8 + front * 0.2})`,
                boxShadow: front > 0.85 ? `0 0 0 3px rgba(0,174,255,${(front - 0.85) * 6}), 0 40px 80px rgba(10,13,20,0.3)` : "0 24px 50px rgba(10,13,20,0.2)",
                background: "#222",
              }}
            >
              {videos[c.i] && front > 0.4 ? <Vid src={videos[c.i]} /> : <Img src={V(THUMBS[(c.i * 3) % THUMBS.length])} style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
              <div style={{ position: "absolute", left: 12, bottom: 12 }}>
                <Chip size={13}>REMIX</Chip>
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const ScheduleScene: React.FC = () => {
  const f = useCurrentFrame(); // 0..192
  const { fps } = useVideoConfig();
  const items = [
    { src: "v20-hook-rec.mp4", plat: "INSTAGRAM REELS", when: "TUE 9:00", dot: "#E1306C", rot: -8, dx: -520, dy: 40 },
    { src: "v20-th-rec.mp4", plat: "TIKTOK", when: "WED 12:30", dot: "#111", rot: 0, dx: 0, dy: 0 },
    { src: "v21-hook-regen-1.mp4", plat: "YOUTUBE SHORTS", when: "THU 18:00", dot: "#FF0000", rot: 8, dx: 520, dy: 40 },
  ];
  const days = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN", "MON", "TUE", "WED", "THU", "FRI"];
  const stripX = -f * 6;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "absolute", top: 70 }}>
        <Type text="Scheduled. Everywhere." at={6} size={96} accentFrom={11} cpf={0.8} />
      </div>
      <div style={{ position: "absolute", top: 520, left: 0, display: "flex", gap: 24, transform: `translateX(${stripX}px)`, opacity: 0.55 }}>
        {days.concat(days).map((d, i) => (
          <div key={i} style={{ width: 170, height: 120, borderRadius: 22, background: "rgba(255,255,255,0.7)", border: `1px solid ${C.line}`, fontFamily: MONO, fontSize: 18, fontWeight: 650, color: C.muted, padding: 16, flexShrink: 0 }}>
            {d}
            <div style={{ marginTop: 18, height: 10, width: `${40 + rnd(i) * 50}%`, borderRadius: 99, background: i % 3 === 0 ? C.cyan : "rgba(10,13,20,0.10)" }} />
          </div>
        ))}
      </div>
      {items.map((it, i) => {
        const p = spring({ frame: f - 10 - i * 7, fps, config: { damping: 13, stiffness: 220, mass: 0.7 } });
        const chip = spring({ frame: f - 60 - i * 12, fps, config: { damping: 10, stiffness: 280, mass: 0.5 } });
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: 960 + it.dx - 175,
              top: 210 + it.dy,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 16,
              transform: `translateY(${(1 - p) * 700}px) rotate(${it.rot * p + (1 - p) * it.rot * 3}deg)`,
            }}
          >
            <Phone w={350}>
              <Vid src={it.src} />
              <div style={{ position: "absolute", left: "50%", bottom: 24, transform: `translateX(-50%) scale(${chip})`, opacity: chip }}>
                <Chip dark size={17}>
                  <span style={{ color: C.cyan }}>✓</span> SCHEDULED · {it.when}
                </Chip>
              </div>
            </Phone>
            <Chip size={17}>
              <span style={{ color: it.dot }}>●</span> {it.plat}
            </Chip>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

const FinaleScene: React.FC = () => {
  const f = useCurrentFrame(); // 0..248
  const { fps } = useVideoConfig();
  const icon = spring({ frame: f - 10, fps, config: { damping: 11, stiffness: 200, mass: 0.7 } });
  const cta = spring({ frame: f - 92, fps, config: { damping: 12, stiffness: 240, mass: 0.6 } });
  const click = 168;
  const fill = interpolate(f, [click, click + 22], [0, 1], { ...CL, easing: Easing.out(Easing.cubic) });
  const cur = {
    x: interpolate(f, [120, 162], [1500, 1015], { ...CL, easing: Easing.inOut(Easing.cubic) }),
    y: interpolate(f, [120, 162], [1060, 742], { ...CL, easing: Easing.inOut(Easing.cubic) }),
  };
  const breathe = 1 + Math.sin(f / 30) * 0.008 + f * 0.0004;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: -60, transform: `scale(${breathe})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 34 }}>
          <div style={{ transform: `scale(${icon}) rotate(${(1 - icon) * -90}deg)` }}>
            <Logo size={170} />
          </div>
          <Slam text="Vidmake" at={18} size={210} />
        </div>
        <div style={{ marginTop: 30, height: 70 }}>
          <Type text="The AI video studio for SaaS marketing." at={46} size={60} weight={650} accentFrom={24} cpf={0.9} />
        </div>
        <div style={{ marginTop: 50, display: "flex", alignItems: "center", gap: 22, transform: `scale(${cta})`, opacity: Math.min(1, cta * 1.5) }}>
          <div style={{ position: "relative", height: 104, padding: "0 56px", borderRadius: 999, background: C.black, overflow: "hidden", display: "flex", alignItems: "center", transform: `scale(${f >= click && f <= click + 6 ? 0.95 : 1})`, boxShadow: `0 26px 60px rgba(10,13,20,0.28)${fill > 0 ? `, 0 0 ${60 * fill}px rgba(0,174,255,0.6)` : ""}` }}>
            <div style={{ position: "absolute", inset: 0, width: `${fill * 100}%`, background: `linear-gradient(90deg, ${C.cyanDeep}, ${C.cyan})` }} />
            <span style={{ position: "relative", fontFamily: FONT, fontSize: 40, fontWeight: 800, color: "#FFF", letterSpacing: "-0.03em" }}>{f >= click ? "✓ Start creating" : "Start with Vidmake"}</span>
          </div>
          <Chip size={22}>FROM $29/MO</Chip>
        </div>
        <div style={{ marginTop: 34, fontFamily: MONO, fontSize: 28, fontWeight: 650, letterSpacing: "0.06em", color: C.muted, opacity: cta }}>vidmake.io</div>
      </div>
      <Cursor x={cur.x} y={cur.y} down={f >= click - 2 && f <= click + 6} />
    </AbsoluteFill>
  );
};

// ----------------------------------------------------------------------------
// Master
// ----------------------------------------------------------------------------
export const VidmakeLaunchV22: React.FC = () => {
  const whooshes = [S.wantText[0], S.orb[0], S.hookPair[0], S.applePair[0], S.library[0], S.schedule[0], S.finale[0]];
  return (
    <AbsoluteFill style={{ background: C.canvas, overflow: "hidden" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@500;600;650;700;750;800;900&family=JetBrains+Mono:wght@500;600;650;700&display=swap');`}</style>
      <Backdrop />
      <Stream />

      <Scene range={S.hookText}>
        <HookTextScene />
      </Scene>
      <Scene range={S.wantText}>
        <WantTextScene />
      </Scene>
      <Scene range={S.orb}>
        <OrbScene />
      </Scene>
      <Scene range={S.hookPair}>
        <PairScene title="Same hook. New creator." accentFrom={10} src="v20-hook-src.mp4" rec="v20-hook-rec.mp4" srcLabel="ORIGINAL VIRAL HOOK" len={S.hookPair[1] - S.hookPair[0]} />
      </Scene>
      <Scene range={S.applePair}>
        <PairScene title="Same hands. Same props." accentFrom={11} src="v20-th-src.mp4" rec="v20-th-rec.mp4" srcLabel="ORIGINAL TALKING HEAD" len={S.applePair[1] - S.applePair[0]} />
      </Scene>
      <Scene range={S.library}>
        <LibraryScene />
      </Scene>
      <Scene range={S.schedule}>
        <ScheduleScene />
      </Scene>
      <Scene range={S.finale} exit={1}>
        <FinaleScene />
      </Scene>

      <Audio src={V("bg-music.mp3")} volume={(f) => 0.75 * interpolate(f, [VIDMAKE_V22_FRAMES - 50, VIDMAKE_V22_FRAMES], [1, 0], CL)} />
      {whooshes.map((f) => (
        <Sequence key={`w${f}`} from={Math.max(0, f - 6)} durationInFrames={60}>
          <Audio src={V("sfx-whoosh.mp3")} volume={0.3} />
        </Sequence>
      ))}
      {[6, 26, 34, S.wantText[0] + 12, S.wantText[0] + 30, S.orb[0] + 4, S.finale[0] + 18].map((f) => (
        <Sequence key={`i${f}`} from={f} durationInFrames={50}>
          <Audio src={V("sfx-impact.mp3")} volume={0.18} />
        </Sequence>
      ))}
      {[S.schedule[0] + 60, S.schedule[0] + 72, S.schedule[0] + 84].map((f) => (
        <Sequence key={`p${f}`} from={f} durationInFrames={40}>
          <Audio src={V("sfx-pop.mp3")} volume={0.3} />
        </Sequence>
      ))}
      <Sequence from={S.finale[0] + 168} durationInFrames={40}>
        <Audio src={V("sfx-click.mp3")} volume={0.5} />
      </Sequence>
    </AbsoluteFill>
  );
};
