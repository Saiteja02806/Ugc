---
name: remotion-launch-primitives
description: Production-ready Remotion React/SVG/CSS primitives for flagship SaaS launch videos (odometer counters, inline UI pills inside sentences, LED dither & CRT scanline shaders, 3D tilted prompt bars, 3.5x macro cursor cuts, rack-focus world backgrounds, radial node graphs, and golden-hour window-blind shadow timelapses). Use alongside saas-launch-video-director when coding launch videos in Remotion.
---

# Remotion Launch Video Primitives Skill

Use these 8 reusable visual primitives when implementing a flagship SaaS launch video in Remotion so that every scene matches the visual fidelity of `Gregoirechp`, `mathiaschpl`, `shapelayer`, and `gohrabbas`.

---

## 1. Odometer / Vertical Slot-Machine Counter (`Gregoirechp` & `mathiaschpl`)
Never use `Math.round()` text replacement for hero numbers (`$100,412` or `$300K MRR`). Roll each digit vertically inside an `overflow: "hidden"` mask with vertical motion blur:

```tsx
export const OdometerDigit: React.FC<{
  fromDigit: number;
  toDigit: number;
  progress: number; // 0..1 spring
  fontSize: number;
  fontFamily: string;
  italic?: boolean;
}> = ({ fromDigit, toDigit, progress, fontSize, fontFamily, italic }) => {
  const velocity = Math.sin(progress * Math.PI);
  const steps = (toDigit - fromDigit + 10) % 10 || 10;
  const currentOffset = progress * steps;
  const strip = Array.from({ length: steps + 1 }, (_, i) => (fromDigit + i) % 10);

  return (
    <span
      style={{
        display: "inline-block",
        height: fontSize * 1.08,
        overflow: "hidden",
        verticalAlign: "bottom",
        filter: velocity > 0.15 ? `blur(0px ${ (velocity * 6).toFixed(1) }px)` : "none",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          transform: `translate3d(0, ${-currentOffset * fontSize * 1.08}px, 0)`,
          fontFamily,
          fontStyle: italic ? "italic" : "normal",
          fontSize,
          lineHeight: `${fontSize * 1.08}px`,
        }}
      >
        {strip.map((d, idx) => (
          <span key={idx}>{d}</span>
        ))}
      </div>
    </span>
  );
};
```

---

## 2. Inline UI-Pill Typography (`Gregoirechp` & `mathiaschpl`)
Embed live miniature UI pills directly inside headline sentences (`Your competitor just hit [🟣 $100,412 📈] in MRR.` or `Their stack: [S][N][▲] tool by tool.`):

```tsx
export const InlineGlassPill: React.FC<{
  children: React.ReactNode;
  dark?: boolean;
  scale?: number;
}> = ({ children, dark = false, scale = 1 }) => (
  <span
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 10,
      padding: "6px 18px",
      margin: "0 8px",
      borderRadius: 999,
      backgroundColor: dark ? "rgba(24, 26, 32, 0.88)" : "rgba(255, 255, 255, 0.92)",
      border: dark
        ? "1.5px solid rgba(255, 255, 255, 0.24)"
        : "1.5px solid rgba(255, 255, 255, 0.85)",
      boxShadow: "0 10px 28px rgba(0, 0, 0, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.65)",
      backdropFilter: "blur(16px)",
      verticalAlign: "middle",
      transform: ` translateY(-3px) scale(${scale})`,
    }}
  >
    {children}
  </span>
);
```

---

## 3. Dithered LED Pixel-Matrix & CRT Scanline Overlay (`mathiaschpl` & `gohrabbas`)
Apply over atmospheric landscapes so the background looks like a tactile hardware display rather than a flat stock photo or CSS gradient:

```tsx
export const LedPixelMatrixOverlay: React.FC<{ pitch?: number; opacity?: number }> = ({
  pitch = 6,
  opacity = 0.28,
}) => (
  <div
    style={{
      position: "absolute",
      inset: 0,
      pointerEvents: "none",
      opacity,
      backgroundImage: `
        linear-gradient(to right, rgba(0, 0, 0, 0.35) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(0, 0, 0, 0.35) 1px, transparent 1px)
      `,
      backgroundSize: `${pitch}px ${pitch}px`,
      mixBlendMode: "overlay",
    }}
  />
);
```

---

## 4. Rack-Focus World Background (`Gregoirechp` & `mathiaschpl`)
Keep the background world sharp (`blur(0px)`) during narrative hooks and finales, and rack-focus to `blur(26px)` whenever a foreground UI card enters:

```tsx
export const RackFocusWorld: React.FC<{
  blurPx: number; // 0 when text-only, 26 when UI card is active
  children: React.ReactNode;
}> = ({ blurPx, children }) => (
  <div
    style={{
      position: "absolute",
      inset: -40,
      filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : "none",
      transform: `scale(${1 + blurPx * 0.0025})`,
    }}
  >
    {children}
  </div>
);
```

---

## 5. 3D Perspective Prompt Bar with Edge Aura (`shapelayer`)
Render the prompt input at a dramatic 3D tilt (`rotateX(26deg) rotateY(-15deg) rotateZ(-8deg) scale(1.8)`) on a clean canvas with colored neon bleed behind the card edge, panning horizontally as characters type:

```tsx
export const Tilted3DPromptStage: React.FC<{
  typedText: string;
  accentWord?: string;
  flattenProgress: number; // 0 = 3D macro angle, 1 = flat 2D
}> = ({ typedText, flattenProgress }) => {
  const rx = 26 * (1 - flattenProgress);
  const ry = -15 * (1 - flattenProgress);
  const rz = -8 * (1 - flattenProgress);
  const sc = 1.78 - 0.78 * flattenProgress;
  const panX = -Math.min(260, typedText.length * 7) * (1 - flattenProgress);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        perspective: "1100px",
      }}
    >
      <div
        style={{
          width: 1120,
          height: 96,
          borderRadius: 999,
          backgroundColor: "#FFFFFF",
          border: "1.5px solid rgba(15, 23, 42, 0.08)",
          boxShadow:
            "0 28px 70px rgba(0, 120, 212, 0.22), 120px -24px 60px rgba(255, 122, 24, 0.28)",
          display: "flex",
          alignItems: "center",
          padding: "0 36px",
          transform: `translate3d(${panX}px, 0, 0) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${sc})`,
          transformStyle: "preserve-3d",
        }}
      >
        <span style={{ fontSize: 38, color: "#64748B", marginRight: 22 }}>+</span>
        <span style={{ fontSize: 34, fontWeight: 500, color: "#0F172A", letterSpacing: "-0.025em" }}>
          {typedText}
        </span>
      </div>
    </div>
  );
};
```

---

## 6. Single-Card Showcase + Cursor Highlight Ring + Right Contextual Callout (`Gregoirechp` & `mathiaschpl`)
Never show more than **1 top headline + 1 center card + 1 cursor-triggered right callout**:
- When the cursor reaches the target row inside the center card, render a translucent coral/blue highlight circle (`width: 52, height: 52, borderRadius: "50%", backgroundColor: "rgba(255, 90, 31, 0.16)", border: "1.5px solid rgba(255, 90, 31, 0.65)"`) around the cursor tip.
- 4 frames after the cursor lands, spring in a single crisp white/glass callout pill `24px` to the right of the card (`● 40.6M visits • 9m 3s` or `● Synced motion & natural hands`).

---

## 7. Radial Synthesis Mind-Map (`mathiaschpl` "All the data. In one click.")
To summarize multiple product outputs in 2.5 seconds without clutter:
- Place the central product pill (`[ ✦ Vidmake Studio ]`) at `(960, 540)` with subtle expanding concentric pulse rings.
- Draw 4–6 smooth cubic bezier SVG paths (`M 960 540 C ...`) radiating to symmetric outer nodes (`Hook Cloner`, `AI Talking Head`, `Product Walkthrough`, `Auto-Schedule`, `TikTok & Reels`, `Analytics`) using `strokeDasharray` / `strokeDashoffset` animated from `0 -> 1`.

---

## 8. Golden-Hour Window-Blind Timelapse + Liquid-Glass Foreground Pill (`shapelayer` "Works 24/7")
To show autonomous background execution (`Works 24/7`):
- Render a diagonal Venetian-blind shadow gobo overlay (`repeating-linear-gradient(-32deg, rgba(15, 10, 5, 0.28) 0px 28px, transparent 28px 64px)`, `filter: "blur(10px)"`) that slowly translates across the workspace while a warm amber tint (`rgba(255, 140, 50, 0.18)`) intensifies.
- Pin a thick, refractive **3D liquid-glass pill** in the lower foreground (`backdropFilter: "blur(24px)"`, `background: "linear-gradient(180deg, rgba(255,255,255,0.88) 0%, rgba(240,242,248,0.78) 100%)"`, `boxShadow: "0 24px 60px rgba(0,0,0,0.25), inset 0 2px 2px #FFFFFF, inset 0 -3px 6px rgba(0,0,0,0.12)"`) while tasks cycle rapidly behind it.
