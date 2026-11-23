import React from "react";
import {
  AbsoluteFill,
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
 * AICharacterPromo — Flagship 12.00-Second (360 Frames @ 30fps, 1920x1080) Explore Cover Promo
 *
 * Harmonized with the flagship sibling Explore covers (TalkingHeadDemoPromo, HookVideoPromo,
 * SlideshowPromo, WallOfTextPromo): vast #07080C obsidian void, sculptural floating portrait cards,
 * minimal sleek floating prompt/model pills, zero boxed SaaS forms, and a kinetic editorial finale.
 *
 * Runtime Balance:
 * - Act 1 (Frames 0–167, 46.7%): Normal AI Character Portraits as the Hero (opening cast silhouette ->
 *   macro push into minimalist floating prompt capsule + 3-model selector [Gemini 3 Pro, Seedream 5.5,
 *   GPT Image 2.6] -> explosive hero portrait reveal -> 4-card diverse normal creator fan showcase).
 * - Act 2 (Frames 168–261, 26.1%): Optional 1-Click Character Sheet (floating trigger pill -> whip-pull
 *   of the seamless 16:9 pure-white studio sheet showing 3 full-body views + 4 close-up face angles).
 * - Act 3 (Frames 262–305, 12.2%): 1-Click Save to My Influencers -> emerald morph -> dual vertical
 *   Hook Video & Talking Head ready cards.
 * - Act 4 (Frames 306–359, 15.0%): Camera push + motion blur -> flanking editorial portrait cards
 *   framing StackedKineticTypography ("BUILD YOUR AI INFLUENCER").
 */

export const AI_CHARACTER_PROMO_FRAMES = 360; // 12.00s @ 30 FPS

const STUDIO_GOLD = "#FFE600";
const STUDIO_EMERALD = "#34D399";
const HOOK_MAGENTA = "#FF176B";
const DISPLAY_FONT =
  "'Clash Display', 'Cabinet Grotesk', Inter, -apple-system, BlinkMacSystemFont, sans-serif";
const BODY_FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const ASSET_V8 = (name: string) => `explore/covers/sources/aichar-v8/${name}`;

// Key choreography frames (30fps, 360 frames total)
export const ACT1_PROMPT_START = 18;
export const MODEL_TAP_SEEDREAM = 40;
export const MODEL_CLICK_GEMINI = 50;
export const GENERATE_CLICK_FRAME = 66;
export const HERO_REVEAL_FRAME = 76;
export const FAN_SPREAD_FRAME = 106;
export const FAN_PICK_FRAME = 160;

export const ACT2_START = 168;
export const SHEET_CLICK_FRAME = 186;
export const SHEET_REVEAL_FRAME = 194;

export const ACT3_START = 262;
export const SAVE_CLICK_FRAME = 273;
export const DUAL_READY_FRAME = 282;

export const FINALE_START = 306;

const PROMPT_TEXT = "22yo UGC creator, bedroom selfie, natural skin";

const CAST_CARDS = [
  {
    id: "hero-apartment",
    src: ASSET_V8("aichar-v8-portrait.jpg"),
    objectPosition: "50% 16%",
    modelLabel: "Gemini 3 Pro",
    accent: STUDIO_GOLD,
  },
  {
    id: "bedroom-hazel",
    src: ASSET_V8("aichar-v8-cast-hazel.jpg"),
    objectPosition: "50% 24%",
    modelLabel: "Seedream 5.5",
    accent: "#FFFFFF",
  },
  {
    id: "flight-hook",
    src: ASSET_V8("aichar-v8-cast-flight.jpg"),
    objectPosition: "50% 42%",
    modelLabel: "GPT Image 2.6",
    accent: "#FFFFFF",
  },
  {
    id: "bedroom-buns",
    src: ASSET_V8("aichar-v8-cast-buns.jpg"),
    objectPosition: "50% 34%",
    modelLabel: "Gemini 3 Pro",
    accent: "#FFFFFF",
  },
] as const;

const WIDE_X = [-596, -198, 198, 596] as const;
const WIDE_Y = [-10, -28, -28, -10] as const;
const WIDE_ROT = [-2.8, -0.9, 0.9, 2.8] as const;

/* ------------------------------------------------------------------------ */
/* Inline SVG Vector Marks (Zero raw OS emojis)                             */
/* ------------------------------------------------------------------------ */

const SparkleMark: React.FC<{ size?: number; color?: string }> = ({
  size = 22,
  color = "#07080C",
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
    <path
      d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4L12 2Z"
      fill={color}
    />
  </svg>
);

const GridSheetMark: React.FC<{ size?: number; color?: string }> = ({
  size = 24,
  color = STUDIO_GOLD,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={2.4}
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flexShrink: 0 }}
  >
    <rect x="3" y="3" width="7.5" height="18" rx="2" />
    <rect x="13.5" y="3" width="7.5" height="8" rx="2" />
    <rect x="13.5" y="13" width="7.5" height="8" rx="2" />
  </svg>
);

const CheckMark: React.FC<{ size?: number; color?: string }> = ({
  size = 24,
  color = "#07080C",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={3.4}
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flexShrink: 0 }}
  >
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/* ------------------------------------------------------------------------ */
/* Flagship Unobstructed Top/Bottom Display Band (Klickpin/Wot Grammar)     */
/* ------------------------------------------------------------------------ */

interface BeatBandConfig {
  start: number;
  end: number;
  topText: string;
  bottomText: string;
  bottomSlabBg?: string;
  bottomTextColor?: string;
}

const BEAT_BANDS: readonly BeatBandConfig[] = [
  {
    start: 2,
    end: ACT1_PROMPT_START,
    topText: "AI CHARACTERS",
    bottomText: "FROM ONE PROMPT",
    bottomTextColor: STUDIO_GOLD,
  },
  {
    start: ACT1_PROMPT_START,
    end: HERO_REVEAL_FRAME,
    topText: "PICK YOUR MODEL",
    bottomText: "WRITE ANY PROMPT",
    bottomTextColor: STUDIO_GOLD,
  },
  {
    start: HERO_REVEAL_FRAME,
    end: FAN_SPREAD_FRAME,
    topText: "PHOTOREALISTIC",
    bottomText: "AI CHARACTER",
    bottomSlabBg: STUDIO_GOLD,
    bottomTextColor: "#07080C",
  },
  {
    start: FAN_SPREAD_FRAME,
    end: ACT2_START,
    topText: "ANY CREATOR • ANY LOOK",
    bottomText: "3 FRONTIER MODELS",
    bottomTextColor: STUDIO_GOLD,
  },
  {
    start: ACT2_START,
    end: SHEET_REVEAL_FRAME,
    topText: "OPTIONAL 1-CLICK",
    bottomText: "CHARACTER SHEET",
    bottomSlabBg: STUDIO_GOLD,
    bottomTextColor: "#07080C",
  },
  {
    start: SHEET_REVEAL_FRAME,
    end: ACT3_START,
    topText: "STUDIO CHARACTER SHEET",
    bottomText: "FULL BODY + FACE ANGLES",
    bottomTextColor: STUDIO_GOLD,
  },
  {
    start: ACT3_START,
    end: DUAL_READY_FRAME,
    topText: "1-CLICK SAVE",
    bottomText: "MY INFLUENCERS",
    bottomSlabBg: STUDIO_EMERALD,
    bottomTextColor: "#07080C",
  },
  {
    start: DUAL_READY_FRAME,
    end: FINALE_START,
    topText: "SAVED TO MY INFLUENCERS",
    bottomText: "READY FOR VIDEO",
    bottomSlabBg: STUDIO_EMERALD,
    bottomTextColor: "#07080C",
  },
];

const AICharHeaderBand: React.FC<{ frame: number; fps: number }> = ({ frame, fps }) => {
  if (frame < 2 || frame >= FINALE_START) return null;

  const band = BEAT_BANDS.find((b) => frame >= b.start && frame < b.end);
  if (!band) return null;

  const rel = frame - band.start;
  const enterSpr = spring({
    frame: rel,
    fps,
    config: { damping: 14, mass: 0.35, stiffness: 420 },
  });

  const scaleX = interpolate(enterSpr, [0, 0.7, 1], [1.14, 0.96, 1], CLAMP);
  const scaleY = interpolate(enterSpr, [0, 0.7, 1], [0.76, 1.04, 1], CLAMP);
  const yOffset = interpolate(enterSpr, [0, 1], [14, 0], CLAMP);
  const bandFadeIn = interpolate(rel, [0, 5], [0, 1], CLAMP);
  const bandFadeOut =
    frame >= FINALE_START - 10
      ? interpolate(frame, [FINALE_START - 10, FINALE_START - 2], [1, 0], CLAMP)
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
        paddingTop: 34,
        paddingBottom: 30,
        opacity,
        pointerEvents: "none",
        zIndex: 70,
      }}
    >
      {/* TOP DISPLAY HEADLINE */}
      <div
        style={{
          fontFamily: DISPLAY_FONT,
          fontWeight: 900,
          fontSize: 82,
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

      {/* BOTTOM DISPLAY HEADLINE (Optional slanted accent slab) */}
      <div
        style={{
          transform: `translate3d(0, ${yOffset}px, 0) scale(${scaleX}, ${scaleY})`,
        }}
      >
        {band.bottomSlabBg ? (
          <div
            style={{
              padding: "10px 36px",
              borderRadius: 12,
              backgroundColor: band.bottomSlabBg,
              transform: "rotate(-1.4deg) skewX(-5deg)",
              boxShadow: "0 18px 46px rgba(0, 0, 0, 0.88)",
            }}
          >
            <span
              style={{
                fontFamily: DISPLAY_FONT,
                fontWeight: 900,
                fontSize: 72,
                lineHeight: 0.96,
                letterSpacing: "-0.035em",
                color: band.bottomTextColor ?? "#07080C",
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
              fontSize: 74,
              lineHeight: 0.94,
              letterSpacing: "-0.04em",
              color: band.bottomTextColor ?? STUDIO_GOLD,
              textTransform: "uppercase",
              textShadow:
                "0 0 32px rgba(255, 230, 0, 0.28), 0 12px 34px rgba(0, 0, 0, 0.92)",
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
/* Cursor Choreography (Smooth Cubic Ease-Out Glides, Zero Click Ripples)   */
/* ------------------------------------------------------------------------ */

interface CursorSegment {
  frame: number;
  x: number;
  y: number;
  isClick?: boolean;
}

const CURSOR_SEGMENTS: readonly CursorSegment[] = [
  // Act 1B: Model pills (Seedream 5.5 -> Gemini 3 Pro) -> Generate CTA
  { frame: 30, x: 460, y: 310 },
  { frame: MODEL_TAP_SEEDREAM, x: 10, y: -112, isClick: true },
  { frame: MODEL_CLICK_GEMINI, x: -255, y: -112, isClick: true },
  { frame: 60, x: 372, y: 32 },
  { frame: GENERATE_CLICK_FRAME, x: 368, y: 26, isClick: true },
  { frame: 75, x: 520, y: 260 },
  // Act 1D: Pick Card 1 (Maya) on the 4-portrait fan
  { frame: 146, x: -420, y: 240 },
  { frame: 154, x: -580, y: 18 },
  { frame: FAN_PICK_FRAME, x: -592, y: 8, isClick: true },
  // Act 2A: Click optional "CHARACTER SHEET" pill on the right
  { frame: 178, x: 256, y: 24 },
  { frame: SHEET_CLICK_FRAME, x: 248, y: 16, isClick: true },
  { frame: 202, x: 520, y: 310 },
  // Act 3A: Click "+ SAVE TO MY INFLUENCERS" pill
  { frame: 262, x: 320, y: 400 },
  { frame: SAVE_CLICK_FRAME, x: 12, y: 356, isClick: true },
  { frame: 285, x: 460, y: 430 },
];

function getCursorPose(frame: number): {
  x: number;
  y: number;
  opacity: number;
  clickFrame?: number;
} {
  // Active cursor windows: [30..75], [146..202], [262..285]
  const inWindow1 = frame >= 30 && frame <= 75;
  const inWindow2 = frame >= 146 && frame <= 202;
  const inWindow3 = frame >= 262 && frame <= 285;
  if (!inWindow1 && !inWindow2 && !inWindow3) {
    return { x: 520, y: 360, opacity: 0 };
  }

  let prev = CURSOR_SEGMENTS[0];
  let next = CURSOR_SEGMENTS[CURSOR_SEGMENTS.length - 1];
  for (let i = 0; i < CURSOR_SEGMENTS.length - 1; i++) {
    if (frame >= CURSOR_SEGMENTS[i].frame && frame <= CURSOR_SEGMENTS[i + 1].frame) {
      prev = CURSOR_SEGMENTS[i];
      next = CURSOR_SEGMENTS[i + 1];
      break;
    }
  }

  const rawP = interpolate(frame, [prev.frame, next.frame], [0, 1], CLAMP);
  const eased = 1 - Math.pow(1 - rawP, 3);
  const x = interpolate(eased, [0, 1], [prev.x, next.x]);
  const y = interpolate(eased, [0, 1], [prev.y, next.y]);

  let opacity = 1;
  if (inWindow1) {
    opacity =
      frame < 35
        ? interpolate(frame, [30, 35], [0, 1], CLAMP)
        : interpolate(frame, [68, 75], [1, 0], CLAMP);
  } else if (inWindow2) {
    opacity =
      frame < 151
        ? interpolate(frame, [146, 151], [0, 1], CLAMP)
        : interpolate(frame, [193, 202], [1, 0], CLAMP);
  } else {
    opacity =
      frame < 267
        ? interpolate(frame, [262, 267], [0, 1], CLAMP)
        : interpolate(frame, [278, 285], [1, 0], CLAMP);
  }

  let clickFrame: number | undefined;
  for (const s of CURSOR_SEGMENTS) {
    if (s.isClick && frame >= s.frame && frame <= s.frame + 9) {
      clickFrame = s.frame;
      break;
    }
  }

  return { x, y, opacity, clickFrame };
}

/* ------------------------------------------------------------------------ */
/* Main Flagship Composition                                                */
/* ------------------------------------------------------------------------ */

const MAJOR_CLICK_FRAMES = [
  GENERATE_CLICK_FRAME,
  SHEET_CLICK_FRAME,
  SAVE_CLICK_FRAME,
] as const;

export const AICharacterPromo: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cursor = getCursorPose(frame);

  // =========================================================================
  // GLOBAL CAMERA CHOREOGRAPHY (Macro Push -> Cushion Pulses -> Finale Settle)
  // =========================================================================
  let cameraScale = interpolate(frame, [0, ACT1_PROMPT_START], [0.98, 1.0], CLAMP);

  if (frame >= ACT1_PROMPT_START && frame < HERO_REVEAL_FRAME) {
    const pushSpr = spring({
      frame: frame - ACT1_PROMPT_START,
      fps,
      config: { damping: 14, mass: 0.55, stiffness: 180 },
    });
    const pullBack =
      frame >= GENERATE_CLICK_FRAME
        ? interpolate(frame, [GENERATE_CLICK_FRAME, HERO_REVEAL_FRAME], [0, 0.14], CLAMP)
        : 0;
    cameraScale = interpolate(pushSpr, [0, 1], [1.0, 1.15]) - pullBack;
  } else if (frame >= HERO_REVEAL_FRAME && frame < FINALE_START - 12) {
    const popSpr = spring({
      frame: frame - HERO_REVEAL_FRAME,
      fps,
      config: { damping: 11, mass: 0.48, stiffness: 250 },
    });
    cameraScale = interpolate(popSpr, [0, 1], [0.985, 1.01]);
  } else if (frame >= FINALE_START - 12 && frame < FINALE_START) {
    cameraScale = interpolate(frame, [FINALE_START - 12, FINALE_START - 1], [1.01, 1.12], CLAMP);
  } else if (frame >= FINALE_START) {
    const endSpr = spring({
      frame: frame - FINALE_START,
      fps,
      config: { damping: 14, mass: 0.42, stiffness: 340 },
    });
    const finalPunch =
      frame >= 334
        ? interpolate(
            spring({ frame: frame - 334, fps, config: { damping: 11, mass: 0.48, stiffness: 260 } }),
            [0, 1],
            [0, 0.025]
          )
        : 0;
    cameraScale = interpolate(endSpr, [0, 1], [1.12, 1.0]) + finalPunch;
  }

  // Whole-stage tactile cushion dip on major clicks (Generate / Character Sheet / Save)
  for (const cf of MAJOR_CLICK_FRAMES) {
    if (frame >= cf && frame <= cf + 16) {
      cameraScale *= interpolate(
        frame - cf,
        [0, 2, 7, 16],
        [1.0, 0.974, 1.026, 1.0],
        CLAMP
      );
    }
  }

  // Directional transition blur into Hero Finale
  const finaleBlur =
    frame >= FINALE_START - 8 && frame <= FINALE_START + 4
      ? interpolate(frame, [FINALE_START - 8, FINALE_START - 2, FINALE_START + 4], [0, 4.5, 0], CLAMP)
      : 0;

  // Ambient gold/emerald bloom behind major clicks
  let bloomOpacity = 0;
  let bloomColor = "rgba(255, 230, 0, 0.24)";
  for (const cf of MAJOR_CLICK_FRAMES) {
    if (frame >= cf && frame <= cf + 22) {
      bloomOpacity = interpolate(frame - cf, [0, 4, 22], [0, 1, 0], CLAMP);
      bloomColor =
        cf === SAVE_CLICK_FRAME
          ? "rgba(52, 211, 153, 0.28)"
          : "rgba(255, 230, 0, 0.24)";
    }
  }

  // =========================================================================
  // BEAT 1A: ICONIC FRAME-0 OPENING CAST SILHOUETTE (Frames 0–25)
  // =========================================================================
  const openingVisible = frame < ACT1_PROMPT_START + 8;
  const openingExit =
    frame >= ACT1_PROMPT_START
      ? interpolate(frame, [ACT1_PROMPT_START, ACT1_PROMPT_START + 8], [0, 1], CLAMP)
      : 0;

  // =========================================================================
  // BEAT 1B: FLOATING 3-MODEL DOCK + 3D PROMPT CAPSULE (Frames 18–75)
  // =========================================================================
  const promptVisible = frame >= ACT1_PROMPT_START && frame < HERO_REVEAL_FRAME;
  const promptEnterSpr = promptVisible
    ? spring({
        frame: frame - ACT1_PROMPT_START,
        fps,
        config: { damping: 13, mass: 0.48, stiffness: 240 },
      })
    : 0;
  const promptExitP =
    frame >= GENERATE_CLICK_FRAME + 2
      ? interpolate(frame, [GENERATE_CLICK_FRAME + 2, HERO_REVEAL_FRAME], [0, 1], CLAMP)
      : 0;
  const typedLen = Math.round(
    interpolate(frame, [ACT1_PROMPT_START + 2, ACT1_PROMPT_START + 24], [8, PROMPT_TEXT.length], CLAMP)
  );
  const activeModel =
    frame >= MODEL_CLICK_GEMINI
      ? "gemini_3_pro"
      : frame >= MODEL_TAP_SEEDREAM
        ? "seedream_5_5"
        : "gpt_image_2_6";
  const genHover = frame >= GENERATE_CLICK_FRAME - 6 && frame < GENERATE_CLICK_FRAME;
  const genPress =
    frame >= GENERATE_CLICK_FRAME && frame <= GENERATE_CLICK_FRAME + 9
      ? interpolate(frame - GENERATE_CLICK_FRAME, [0, 2, 6, 9], [1.04, 0.88, 1.09, 1.0], CLAMP)
      : genHover
        ? interpolate(frame, [GENERATE_CLICK_FRAME - 6, GENERATE_CLICK_FRAME], [1.0, 1.06], CLAMP)
        : 1.0;

  // =========================================================================
  // BEAT 1C & 1D & 2A: NORMAL PORTRAIT HERO -> 4-CARD CAST FAN -> SHEET TRIGGER
  // =========================================================================
  const castVisible = frame >= HERO_REVEAL_FRAME && frame < SHEET_REVEAL_FRAME + 10;
  const heroPopSpr =
    frame >= HERO_REVEAL_FRAME
      ? spring({
          frame: frame - HERO_REVEAL_FRAME,
          fps,
          config: { damping: 8.5, mass: 0.45, stiffness: 320 },
        })
      : 0;
  const fanSpr =
    frame >= FAN_SPREAD_FRAME
      ? spring({
          frame: frame - FAN_SPREAD_FRAME,
          fps,
          config: { damping: 13, mass: 0.46, stiffness: 205 },
        })
      : 0;
  const isolateSpr =
    frame >= ACT2_START
      ? spring({
          frame: frame - ACT2_START,
          fps,
          config: { damping: 12, mass: 0.44, stiffness: 270 },
        })
      : 0;
  const heroExitOffLeft =
    frame >= SHEET_REVEAL_FRAME - 2
      ? interpolate(frame, [SHEET_REVEAL_FRAME - 2, SHEET_REVEAL_FRAME + 8], [0, 1], CLAMP)
      : 0;

  // Optional 1-Click Character Sheet Trigger Pill (Act 2A, frames 168–194)
  const sheetTriggerVisible = frame >= ACT2_START && frame < SHEET_REVEAL_FRAME + 2;
  const sheetTriggerSpr = sheetTriggerVisible
    ? spring({
        frame: frame - ACT2_START,
        fps,
        config: { damping: 12, mass: 0.42, stiffness: 310 },
      })
    : 0;
  const sheetBtnPress =
    frame >= SHEET_CLICK_FRAME && frame <= SHEET_CLICK_FRAME + 8
      ? interpolate(frame - SHEET_CLICK_FRAME, [0, 2, 6, 8], [1.04, 0.88, 1.09, 1.0], CLAMP)
      : frame >= SHEET_CLICK_FRAME - 6 && frame < SHEET_CLICK_FRAME
        ? interpolate(frame, [SHEET_CLICK_FRAME - 6, SHEET_CLICK_FRAME], [1.0, 1.06], CLAMP)
        : 1.0;

  // =========================================================================
  // BEAT 2B & 3A: SEAMLESS 16:9 PURE-WHITE STUDIO CHARACTER SHEET (Frames 194–287)
  // =========================================================================
  const sheetVisible = frame >= SHEET_REVEAL_FRAME && frame < DUAL_READY_FRAME + 6;
  const sheetPullSpr = sheetVisible
    ? spring({
        frame: frame - SHEET_REVEAL_FRAME,
        fps,
        config: { damping: 12, mass: 0.4, stiffness: 350 },
      })
    : 0;
  const sheetLiftForSave =
    frame >= ACT3_START
      ? spring({
          frame: frame - ACT3_START,
          fps,
          config: { damping: 13, mass: 0.45, stiffness: 260 },
        })
      : 0;
  const sheetExitP =
    frame >= DUAL_READY_FRAME - 2
      ? interpolate(frame, [DUAL_READY_FRAME - 2, DUAL_READY_FRAME + 5], [0, 1], CLAMP)
      : 0;
  // Gentle editorial inspection pan across the 16:9 white studio sheet (full-body left -> face close-ups right)
  const sheetPanX =
    frame >= SHEET_REVEAL_FRAME + 14 && frame < ACT3_START
      ? interpolate(frame, [SHEET_REVEAL_FRAME + 14, ACT3_START], [24, -24], CLAMP)
      : 0;
  const sheetPanScale =
    frame >= SHEET_REVEAL_FRAME + 14 && frame < ACT3_START
      ? interpolate(frame, [SHEET_REVEAL_FRAME + 14, ACT3_START], [1.0, 1.05], CLAMP)
      : 1.0;

  // Save to My Influencers Floating Pill (Act 3A, frames 262–284)
  const savePillVisible = frame >= ACT3_START && frame < DUAL_READY_FRAME + 3;
  const savePillSpr = savePillVisible
    ? spring({
        frame: frame - ACT3_START,
        fps,
        config: { damping: 12, mass: 0.4, stiffness: 320 },
      })
    : 0;
  const isSaved = frame >= SAVE_CLICK_FRAME;
  const savePillPress =
    frame >= SAVE_CLICK_FRAME && frame <= SAVE_CLICK_FRAME + 9
      ? interpolate(frame - SAVE_CLICK_FRAME, [0, 2, 6, 9], [1.04, 0.89, 1.09, 1.0], CLAMP)
      : 1.0;

  // =========================================================================
  // BEAT 3B & ACT 4: DUAL HOOK / TALKING HEAD READY CARDS -> HERO FINALE
  // =========================================================================
  const dualVisible = frame >= DUAL_READY_FRAME;
  const dualEnterSpr = dualVisible
    ? spring({
        frame: frame - DUAL_READY_FRAME,
        fps,
        config: { damping: 12, mass: 0.42, stiffness: 340 },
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

  const dualOffsetX = interpolate(finaleSwingSpr, [0, 1], [305, 540]);
  const dualCardScale =
    interpolate(dualEnterSpr, [0, 1], [0.76, 1.0]) *
    interpolate(finaleSwingSpr, [0, 1], [0.85, 1.02]);
  const dualRotY = interpolate(finaleSwingSpr, [0, 1], [9, 7]);
  const dualRotZ = interpolate(finaleSwingSpr, [0, 1], [2.0, 2.6]);
  const stickerOpacity =
    frame >= FINALE_START - 6
      ? interpolate(frame, [FINALE_START - 6, FINALE_START], [1, 0], CLAMP)
      : interpolate(dualEnterSpr, [0.3, 1], [0, 1], CLAMP);

  const activeAct =
    frame < ACT2_START
      ? "act-1-normal-characters"
      : frame < ACT3_START
        ? "act-2-character-sheet"
        : frame < FINALE_START
          ? "act-3-save-ready"
          : "act-4-finale";

  return (
    <AbsoluteFill
      data-active-act={activeAct}
      style={{ backgroundColor: "#07080C", overflow: "hidden" }}
    >
      {/* Neutral-Warm Obsidian Studio Void + Subtle 80px Architectural Grid */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(255, 255, 255, 0.048) 0%, rgba(11, 13, 20, 0.96) 62%, #06070B 100%)",
        }}
      />
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(circle at 22% 24%, rgba(255, 230, 0, 0.075) 0%, rgba(255, 230, 0, 0) 44%), radial-gradient(circle at 78% 76%, rgba(52, 211, 153, 0.06) 0%, rgba(52, 211, 153, 0) 46%)",
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)",
          backgroundSize: "80px 80px",
          opacity: 0.5,
        }}
      />

      {/* Ambient Action Bloom Behind Major Clicks */}
      {bloomOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(circle at 50% 50%, ${bloomColor} 0%, rgba(0, 0, 0, 0) 58%)`,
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
        {/* BEAT 1A: ICONIC FRAME-0 NORMAL CHARACTERS SILHOUETTE (Frames 0–25) */}
        {/* =============================================================== */}
        {openingVisible && (
          <AbsoluteFill
            data-opening-cast="normal-characters"
            style={{
              opacity: 1 - openingExit,
              transform: `translate3d(0, ${interpolate(openingExit, [0, 1], [0, -70])}px, 0) scale(${interpolate(openingExit, [0, 1], [1, 0.86])})`,
              pointerEvents: "none",
            }}
          >
            {/* Left tucked creator card */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 344,
                height: 460,
                marginLeft: -172,
                marginTop: -230 - 38,
                transform:
                  "perspective(1200px) translate3d(-190px, 16px, 0) rotateY(10deg) rotate(-6.5deg)",
                borderRadius: 24,
                overflow: "hidden",
                border: "2.5px solid rgba(255,255,255,0.68)",
                boxShadow: "0 30px 70px rgba(0, 0, 0, 0.85)",
              }}
            >
              <Img
                src={staticFile(CAST_CARDS[1].src)}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: CAST_CARDS[1].objectPosition,
                  filter: "brightness(0.84)",
                }}
              />
            </div>

            {/* Right tucked creator card */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 344,
                height: 460,
                marginLeft: -172,
                marginTop: -230 - 38,
                transform:
                  "perspective(1200px) translate3d(190px, 16px, 0) rotateY(-10deg) rotate(6.5deg)",
                borderRadius: 24,
                overflow: "hidden",
                border: "2.5px solid rgba(255,255,255,0.68)",
                boxShadow: "0 30px 70px rgba(0, 0, 0, 0.85)",
              }}
            >
              <Img
                src={staticFile(CAST_CARDS[2].src)}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: CAST_CARDS[2].objectPosition,
                  filter: "brightness(0.84)",
                }}
              />
            </div>

            {/* Center crisp normal hero portrait */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 408,
                height: 544,
                marginLeft: -204,
                marginTop: -272 - 52,
                transform: "perspective(1200px) rotateY(-4deg) rotate(-1.2deg)",
                borderRadius: 28,
                overflow: "hidden",
                border: "4px solid #FFFFFF",
                boxShadow:
                  "0 36px 90px rgba(0, 0, 0, 0.92), 0 0 38px rgba(255, 230, 0, 0.16)",
              }}
            >
              <Img
                src={staticFile(CAST_CARDS[0].src)}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: CAST_CARDS[0].objectPosition,
                }}
              />
            </div>

            {/* Sleek minimalist floating prompt pill below */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 900,
                height: 80,
                marginLeft: -450,
                marginTop: 266,
                borderRadius: 999,
                backgroundColor: "rgba(14, 17, 24, 0.95)",
                border: "2px solid rgba(255, 255, 255, 0.22)",
                boxShadow: "0 24px 60px rgba(0, 0, 0, 0.88)",
                padding: "0 12px 0 32px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span
                style={{
                  fontFamily: BODY_FONT,
                  fontWeight: 600,
                  fontSize: 25,
                  color: "rgba(255, 255, 255, 0.92)",
                  letterSpacing: "-0.02em",
                  whiteSpace: "nowrap",
                }}
              >
                “{PROMPT_TEXT}”
              </span>
              <div
                style={{
                  height: 56,
                  padding: "0 28px",
                  borderRadius: 999,
                  backgroundColor: STUDIO_GOLD,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  fontFamily: DISPLAY_FONT,
                  fontWeight: 900,
                  fontSize: 22,
                  color: "#07080C",
                  letterSpacing: "0.02em",
                }}
              >
                <SparkleMark size={18} color="#07080C" />
                GENERATE
              </div>
            </div>
          </AbsoluteFill>
        )}

        {/* =============================================================== */}
        {/* BEAT 1B: FLOATING 3-MODEL DOCK + 3D PROMPT CAPSULE (Frames 18–75) */}
        {/* =============================================================== */}
        {promptVisible && (
          <AbsoluteFill
            data-prompt-stage="floating-prompt-and-models"
            data-selected-model={activeModel}
            style={{
              opacity:
                interpolate(promptEnterSpr, [0, 1], [0, 1], CLAMP) * (1 - promptExitP),
              transform: `perspective(1400px) rotateX(${interpolate(promptExitP, [0, 1], [7, 0])}deg) rotateY(${interpolate(promptExitP, [0, 1], [-4, 0])}deg) rotateZ(${interpolate(promptExitP, [0, 1], [-1.0, 0])}deg) scale(${interpolate(promptEnterSpr, [0, 1], [0.88, 1.0]) * interpolate(promptExitP, [0, 1], [1.0, 0.9])})`,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 28,
            }}
          >
            {/* 3 Frontier Model Pills */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 18,
                padding: "12px 16px",
                borderRadius: 999,
                backgroundColor: "rgba(14, 17, 24, 0.92)",
                border: "2px solid rgba(255, 255, 255, 0.16)",
                boxShadow: "0 26px 64px rgba(0, 0, 0, 0.88)",
              }}
            >
              {(
                [
                  { id: "gemini_3_pro", label: "Gemini 3 Pro" },
                  { id: "seedream_5_5", label: "Seedream 5.5" },
                  { id: "gpt_image_2_6", label: "GPT Image 2.6" },
                ] as const
              ).map((m) => {
                const selected = activeModel === m.id;
                const tapBounce =
                  (m.id === "seedream_5_5" &&
                    frame >= MODEL_TAP_SEEDREAM &&
                    frame <= MODEL_TAP_SEEDREAM + 8) ||
                  (m.id === "gemini_3_pro" &&
                    frame >= MODEL_CLICK_GEMINI &&
                    frame <= MODEL_CLICK_GEMINI + 8)
                    ? interpolate(
                        frame - (m.id === "seedream_5_5" ? MODEL_TAP_SEEDREAM : MODEL_CLICK_GEMINI),
                        [0, 3, 8],
                        [0.92, 1.06, 1.0],
                        CLAMP
                      )
                    : 1;
                return (
                  <div
                    key={m.id}
                    data-model-pill={m.id}
                    data-selected={selected}
                    style={{
                      padding: "14px 28px",
                      borderRadius: 999,
                      backgroundColor: selected
                        ? m.id === "gemini_3_pro"
                          ? STUDIO_GOLD
                          : "#FFFFFF"
                        : "rgba(255, 255, 255, 0.06)",
                      border: selected
                        ? `2px solid ${m.id === "gemini_3_pro" ? STUDIO_GOLD : "#FFFFFF"}`
                        : "2px solid rgba(255, 255, 255, 0.14)",
                      color: selected ? "#07080C" : "#FFFFFF",
                      fontFamily: BODY_FONT,
                      fontWeight: 900,
                      fontSize: 25,
                      letterSpacing: "-0.02em",
                      transform: `scale(${tapBounce})`,
                      boxShadow: selected
                        ? "0 12px 32px rgba(255, 230, 0, 0.34)"
                        : "none",
                    }}
                  >
                    {m.label}
                  </div>
                );
              })}
            </div>

            {/* Sleek Floating Prompt Capsule */}
            <div
              style={{
                width: 1080,
                height: 108,
                borderRadius: 999,
                backgroundColor: "rgba(14, 17, 24, 0.96)",
                border:
                  frame >= GENERATE_CLICK_FRAME
                    ? `3px solid ${STUDIO_GOLD}`
                    : "2.5px solid rgba(255, 255, 255, 0.24)",
                boxShadow:
                  "0 36px 90px rgba(0, 0, 0, 0.92), 0 0 42px rgba(255, 230, 0, 0.14)",
                padding: "0 16px 0 40px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 24,
              }}
            >
              <div
                style={{
                  fontFamily: BODY_FONT,
                  fontWeight: 600,
                  fontSize: 31,
                  color: "#FFFFFF",
                  letterSpacing: "-0.025em",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                }}
              >
                {PROMPT_TEXT.slice(0, typedLen)}
                <span
                  style={{
                    display: "inline-block",
                    width: 4,
                    height: 32,
                    backgroundColor: STUDIO_GOLD,
                    marginLeft: 5,
                    verticalAlign: "middle",
                  }}
                />
              </div>

              <div
                data-action="generate"
                style={{
                  height: 76,
                  padding: "0 36px",
                  borderRadius: 999,
                  backgroundColor: STUDIO_GOLD,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  fontFamily: DISPLAY_FONT,
                  fontWeight: 900,
                  fontSize: 28,
                  color: "#07080C",
                  letterSpacing: "0.02em",
                  transform: `scale(${genPress})`,
                  boxShadow: "0 14px 36px rgba(255, 230, 0, 0.42)",
                  flexShrink: 0,
                }}
              >
                <SparkleMark size={22} color="#07080C" />
                GENERATE
              </div>
            </div>
          </AbsoluteFill>
        )}

        {/* =============================================================== */}
        {/* BEAT 1C, 1D & 2A: NORMAL CHARACTER HERO -> 4-CARD FAN -> ISOLATE */}
        {/* =============================================================== */}
        {castVisible && (
          <AbsoluteFill data-cast-showcase="normal-portraits">
            {CAST_CARDS.map((card, i) => {
              const isHero = i === 0;

              // Only the hero portrait is visible during Beat 1C (76..105)
              if (!isHero && frame < FAN_SPREAD_FRAME) return null;

              const floatY = Math.sin((frame + i * 9) * 0.08) * 3.5;

              let x = 0;
              let y = floatY;
              let scale = 1;
              let rotZ = 0;
              let rotY = 0;
              let opacity = 1;
              let width = 436;
              let height = 592;

              if (frame < FAN_SPREAD_FRAME) {
                // Beat 1C: Solo Hero Portrait Pop-Up
                scale = interpolate(heroPopSpr, [0, 0.45, 1], [0.8, 1.08, 1.0], CLAMP);
                rotY = interpolate(heroPopSpr, [0, 1], [-10, -2]);
                rotZ = -1.2;
                y = floatY - 6;
              } else if (frame < ACT2_START) {
                // Beat 1D: Simultaneous 4-Card Diverse Normal Portraits Spread
                width = interpolate(fanSpr, [0, 1], [isHero ? 436 : 368, 368]);
                height = interpolate(fanSpr, [0, 1], [isHero ? 592 : 504, 504]);
                x = interpolate(fanSpr, [0, 1], [isHero ? 0 : WIDE_X[i] * 0.35, WIDE_X[i]]);
                y = interpolate(fanSpr, [0, 1], [isHero ? -6 : 40, WIDE_Y[i]]) + floatY;
                rotZ = interpolate(fanSpr, [0, 1], [isHero ? -1.2 : 0, WIDE_ROT[i]]);
                opacity = isHero ? 1 : interpolate(fanSpr, [0, 0.35], [0, 1], CLAMP);

                // Hover & pick highlight on Card 1 (f154..167)
                if (isHero && frame >= 152) {
                  const lift = spring({
                    frame: frame - 152,
                    fps,
                    config: { damping: 12, mass: 0.4, stiffness: 280 },
                  });
                  y -= interpolate(lift, [0, 1], [0, 18]);
                  scale = interpolate(lift, [0, 1], [1.0, 1.055]);
                }
              } else {
                // Beat 2A: Card 1 snaps left to pair with Optional Character Sheet trigger; Cards 2–4 glide out
                width = isHero ? interpolate(isolateSpr, [0, 1], [368, 424]) : 368;
                height = isHero ? interpolate(isolateSpr, [0, 1], [504, 580]) : 504;
                if (isHero) {
                  x =
                    interpolate(isolateSpr, [0, 1], [WIDE_X[0], -360]) -
                    interpolate(heroExitOffLeft, [0, 1], [0, 820]);
                  y = interpolate(isolateSpr, [0, 1], [WIDE_Y[0] - 18, -6]) + floatY;
                  rotY = interpolate(isolateSpr, [0, 1], [0, 9]);
                  rotZ = interpolate(isolateSpr, [0, 1], [WIDE_ROT[0], -2.0]);
                  opacity = 1 - heroExitOffLeft;
                } else {
                  x = interpolate(isolateSpr, [0, 1], [WIDE_X[i], WIDE_X[i] + 640]);
                  y = WIDE_Y[i];
                  rotZ = WIDE_ROT[i];
                  opacity = interpolate(isolateSpr, [0, 0.55], [1, 0], CLAMP);
                }
              }

              const goldRimFlash =
                (isHero && frame >= HERO_REVEAL_FRAME && frame < HERO_REVEAL_FRAME + 24) ||
                (isHero && frame >= 152 && frame < ACT2_START + 6);

              return (
                <div
                  key={card.id}
                  data-cast-card={card.id}
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    width,
                    height,
                    marginLeft: -width / 2,
                    marginTop: -height / 2,
                    transform: `perspective(1200px) translate3d(${x}px, ${y}px, 0) rotateY(${rotY}deg) rotate(${rotZ}deg) scale(${scale})`,
                    opacity,
                    zIndex: isHero ? 35 : 25 + i,
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      borderRadius: 26,
                      overflow: "hidden",
                      border: goldRimFlash
                        ? `4px solid ${STUDIO_GOLD}`
                        : "3.5px solid #FFFFFF",
                      boxShadow: goldRimFlash
                        ? "0 36px 90px rgba(0, 0, 0, 0.92), 0 0 42px rgba(255, 230, 0, 0.42)"
                        : "0 34px 84px rgba(0, 0, 0, 0.88)",
                    }}
                  >
                    <Img
                      src={staticFile(card.src)}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        objectPosition: card.objectPosition,
                      }}
                    />
                  </div>

                  {/* Clean floating model pill BELOW card during 4-card spread (never covers portrait) */}
                  {frame >= FAN_SPREAD_FRAME + 4 && frame < ACT2_START && (
                    <div
                      style={{
                        position: "absolute",
                        left: "50%",
                        bottom: -54,
                        transform: "translateX(-50%)",
                        padding: "8px 20px",
                        borderRadius: 999,
                        backgroundColor: "rgba(14, 17, 24, 0.92)",
                        border: `1.5px solid ${isHero ? STUDIO_GOLD : "rgba(255,255,255,0.22)"}`,
                        fontFamily: BODY_FONT,
                        fontWeight: 800,
                        fontSize: 21,
                        color: isHero ? STUDIO_GOLD : "#FFFFFF",
                        whiteSpace: "nowrap",
                        opacity: interpolate(fanSpr, [0.4, 1], [0, 1], CLAMP),
                      }}
                    >
                      {card.modelLabel}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Beat 2A: Sleek Floating "CHARACTER SHEET" Trigger Pill on Right */}
            {sheetTriggerVisible && (
              <div
                data-action="character-sheet-trigger"
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  transform: `translate3d(${interpolate(sheetTriggerSpr, [0, 1], [340, 220])}px, -4px, 0) translate(-50%, -50%) scale(${interpolate(sheetTriggerSpr, [0, 1], [0.82, 1.0])})`,
                  opacity:
                    interpolate(sheetTriggerSpr, [0, 0.35], [0, 1], CLAMP) *
                    (frame >= SHEET_REVEAL_FRAME - 2
                      ? interpolate(frame, [SHEET_REVEAL_FRAME - 2, SHEET_REVEAL_FRAME + 2], [1, 0], CLAMP)
                      : 1),
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 16,
                  zIndex: 45,
                }}
              >
                <span
                  style={{
                    fontFamily: BODY_FONT,
                    fontWeight: 800,
                    fontSize: 22,
                    letterSpacing: "0.14em",
                    color: STUDIO_GOLD,
                    textTransform: "uppercase",
                  }}
                >
                  OPTIONAL • 1 CLICK
                </span>
                <div
                  style={{
                    padding: "24px 44px",
                    borderRadius: 999,
                    backgroundColor:
                      frame >= SHEET_CLICK_FRAME ? STUDIO_GOLD : "rgba(14, 17, 24, 0.96)",
                    border: `3px solid ${STUDIO_GOLD}`,
                    boxShadow:
                      "0 28px 70px rgba(0, 0, 0, 0.9), 0 0 38px rgba(255, 230, 0, 0.28)",
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    fontFamily: DISPLAY_FONT,
                    fontWeight: 900,
                    fontSize: 34,
                    color: frame >= SHEET_CLICK_FRAME ? "#07080C" : "#FFFFFF",
                    letterSpacing: "0.02em",
                    transform: `scale(${sheetBtnPress})`,
                    whiteSpace: "nowrap",
                  }}
                >
                  <GridSheetMark
                    size={28}
                    color={frame >= SHEET_CLICK_FRAME ? "#07080C" : STUDIO_GOLD}
                  />
                  CHARACTER SHEET
                </div>
                <span
                  style={{
                    fontFamily: BODY_FONT,
                    fontWeight: 600,
                    fontSize: 22,
                    color: "rgba(255, 255, 255, 0.72)",
                  }}
                >
                  Pure white studio • Full body + face angles
                </span>
              </div>
            )}
          </AbsoluteFill>
        )}

        {/* =============================================================== */}
        {/* BEAT 2B & 3A: SEAMLESS 16:9 PURE-WHITE STUDIO SHEET + SAVE CTA   */}
        {/* =============================================================== */}
        {sheetVisible && (
          <AbsoluteFill data-sheet-showcase="white-studio-sheet">
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 1220,
                height: 686,
                marginLeft: -610,
                marginTop: -343,
                transform: `perspective(1400px) translate3d(${interpolate(sheetPullSpr, [0, 1], [460, 0])}px, ${interpolate(sheetPullSpr, [0, 1], [260, 0]) - interpolate(sheetLiftForSave, [0, 1], [0, 56])}px, 0) rotateY(${interpolate(sheetPullSpr, [0, 1], [-14, 0])}deg) scale(${interpolate(sheetPullSpr, [0, 1], [0.54, 1.0]) * interpolate(sheetLiftForSave, [0, 1], [1.0, 0.84]) * interpolate(sheetExitP, [0, 1], [1.0, 0.86])})`,
                opacity:
                  interpolate(sheetPullSpr, [0, 0.25], [0, 1], CLAMP) * (1 - sheetExitP),
                borderRadius: 26,
                overflow: "hidden",
                backgroundColor: "#FFFFFF",
                border:
                  frame < SHEET_REVEAL_FRAME + 22
                    ? `4px solid ${STUDIO_GOLD}`
                    : isSaved
                      ? `4px solid ${STUDIO_EMERALD}`
                      : "4px solid #FFFFFF",
                boxShadow:
                  isSaved
                    ? "0 40px 100px rgba(0, 0, 0, 0.94), 0 0 46px rgba(52, 211, 153, 0.38)"
                    : "0 40px 100px rgba(0, 0, 0, 0.94), 0 0 42px rgba(255, 230, 0, 0.22)",
                zIndex: 40,
              }}
            >
              <Img
                src={staticFile(ASSET_V8("aichar-v8-sheet-white-studio.jpg"))}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: `translate3d(${sheetPanX}px, 0, 0) scale(${sheetPanScale})`,
                }}
              />
            </div>

            {/* Beat 3A: Floating "+ SAVE TO MY INFLUENCERS" Pill */}
            {savePillVisible && (
              <div
                data-action="save-to-my-influencers"
                data-saved={isSaved}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  transform: `translate3d(0, ${interpolate(savePillSpr, [0, 1], [410, 352])}px, 0) translate(-50%, -50%) scale(${savePillPress})`,
                  opacity:
                    interpolate(savePillSpr, [0, 0.35], [0, 1], CLAMP) * (1 - sheetExitP),
                  padding: "20px 46px",
                  borderRadius: 999,
                  backgroundColor: isSaved ? STUDIO_EMERALD : STUDIO_GOLD,
                  boxShadow: isSaved
                    ? "0 24px 60px rgba(0, 0, 0, 0.9), 0 0 40px rgba(52, 211, 153, 0.48)"
                    : "0 24px 60px rgba(0, 0, 0, 0.9), 0 0 38px rgba(255, 230, 0, 0.4)",
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  fontFamily: DISPLAY_FONT,
                  fontWeight: 900,
                  fontSize: 30,
                  color: "#07080C",
                  letterSpacing: "0.02em",
                  whiteSpace: "nowrap",
                  zIndex: 55,
                }}
              >
                {isSaved ? (
                  <>
                    <CheckMark size={26} color="#07080C" />
                    SAVED TO MY INFLUENCERS
                  </>
                ) : (
                  <>+ SAVE TO MY INFLUENCERS</>
                )}
              </div>
            )}
          </AbsoluteFill>
        )}

        {/* =============================================================== */}
        {/* BEAT 3B & ACT 4: HOOK VIDEO & TALKING HEAD READY -> HERO FINALE */}
        {/* =============================================================== */}
        {dualVisible && (
          <AbsoluteFill data-workflow-handoff="hook-and-talking-head">
            {/* LEFT CARD: Hook Video Ready (Hero Creator) */}
            <div
              data-workflow-ready="hook-video"
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 436,
                height: 680,
                marginLeft: -218,
                marginTop: -340,
                transform: `perspective(1200px) translate3d(${-dualOffsetX}px, 0, 0) rotateY(${dualRotY}deg) rotate(${-dualRotZ}deg) scale(${dualCardScale})`,
                opacity: interpolate(dualEnterSpr, [0, 0.3], [0, 1], CLAMP),
                zIndex: 30,
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  borderRadius: 28,
                  overflow: "hidden",
                  border:
                    frame < FINALE_START
                      ? `4px solid ${STUDIO_EMERALD}`
                      : "4px solid #FFFFFF",
                  boxShadow: "0 36px 90px rgba(0, 0, 0, 0.92)",
                }}
              >
                <Img
                  src={staticFile(CAST_CARDS[0].src)}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    objectPosition: "50% 16%",
                  }}
                />
              </div>

              {stickerOpacity > 0.01 && (
                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    bottom: 32,
                    transform: "translateX(-50%) rotate(-4deg)",
                    padding: "12px 26px",
                    borderRadius: 12,
                    backgroundColor: HOOK_MAGENTA,
                    border: "2.5px solid #FFFFFF",
                    boxShadow: "0 18px 44px rgba(0, 0, 0, 0.88)",
                    fontFamily: DISPLAY_FONT,
                    fontWeight: 900,
                    fontSize: 25,
                    color: "#FFFFFF",
                    letterSpacing: "0.02em",
                    whiteSpace: "nowrap",
                    opacity: stickerOpacity,
                  }}
                >
                  HOOK VIDEO • READY
                </div>
              )}
            </div>

            {/* RIGHT CARD: Talking Head Ready (Authentic UGC Selfie Creator) */}
            <div
              data-workflow-ready="talking-head"
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 436,
                height: 680,
                marginLeft: -218,
                marginTop: -340,
                transform: `perspective(1200px) translate3d(${dualOffsetX}px, 0, 0) rotateY(${-dualRotY}deg) rotate(${dualRotZ}deg) scale(${dualCardScale})`,
                opacity: interpolate(dualEnterSpr, [0, 0.3], [0, 1], CLAMP),
                zIndex: 30,
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  borderRadius: 28,
                  overflow: "hidden",
                  border:
                    frame < FINALE_START
                      ? `4px solid ${STUDIO_EMERALD}`
                      : "4px solid #FFFFFF",
                  boxShadow: "0 36px 90px rgba(0, 0, 0, 0.92)",
                }}
              >
                <Img
                  src={staticFile(CAST_CARDS[1].src)}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    objectPosition: CAST_CARDS[1].objectPosition,
                  }}
                />
              </div>

              {stickerOpacity > 0.01 && (
                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    bottom: 32,
                    transform: "translateX(-50%) rotate(4deg)",
                    padding: "12px 26px",
                    borderRadius: 12,
                    backgroundColor: STUDIO_EMERALD,
                    border: "2.5px solid #07080C",
                    boxShadow: "0 18px 44px rgba(0, 0, 0, 0.88)",
                    fontFamily: DISPLAY_FONT,
                    fontWeight: 900,
                    fontSize: 25,
                    color: "#07080C",
                    letterSpacing: "0.02em",
                    whiteSpace: "nowrap",
                    opacity: stickerOpacity,
                  }}
                >
                  TALKING HEAD • READY
                </div>
              )}
            </div>
          </AbsoluteFill>
        )}

        {/* =============================================================== */}
        {/* ACT 4: EDITORIAL HERO FINALE LOCKUP (Frames 306–359)             */}
        {/* =============================================================== */}
        {frame >= FINALE_START && (
          <AbsoluteFill
            data-finale-title="BUILD YOUR AI INFLUENCER"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              background:
                "radial-gradient(ellipse 56% 52% at 50% 50%, rgba(7, 8, 14, 0.82) 0%, rgba(7, 8, 14, 0.42) 60%, rgba(7, 8, 14, 0) 100%)",
              zIndex: 60,
              pointerEvents: "none",
            }}
          >
            <StackedKineticTypography
              startFrame={FINALE_START}
              blocks={[
                {
                  text: "VIDMAKE • AI CHARACTER",
                  bgColor: "#07080C",
                  textColor: "#FFFFFF",
                  borderColor: "rgba(255, 230, 0, 0.7)",
                  accentDotColor: STUDIO_GOLD,
                  rotation: -1.4,
                  fontSize: 26,
                  paddingX: 28,
                  paddingY: 10,
                  delayFrames: 0,
                },
                {
                  text: "BUILD YOUR",
                  bgColor: "#FFFFFF",
                  textColor: "#07080C",
                  rotation: -2.2,
                  fontSize: 122,
                  paddingX: 44,
                  paddingY: 14,
                  delayFrames: 3,
                  offsetY: 8,
                },
                {
                  text: "AI INFLUENCER",
                  bgColor: STUDIO_GOLD,
                  textColor: "#07080C",
                  rotation: 1.5,
                  fontSize: 118,
                  paddingX: 44,
                  paddingY: 14,
                  delayFrames: 7,
                  offsetY: 2,
                },
              ]}
            />

            {/* Unboxed Editorial Spec Line */}
            <div
              style={{
                marginTop: 28,
                display: "flex",
                alignItems: "center",
                gap: 16,
                fontFamily: DISPLAY_FONT,
                fontWeight: 900,
                fontSize: 27,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                opacity: interpolate(frame - FINALE_START, [11, 18], [0, 1], CLAMP),
                transform: `translate3d(0, ${interpolate(frame - FINALE_START, [11, 18], [16, 0], CLAMP)}px, 0)`,
              }}
            >
              <span
                style={{
                  color: "#FFFFFF",
                  WebkitTextStroke: "5px #07080C",
                  paintOrder: "stroke fill",
                }}
              >
                PORTRAITS
              </span>
              <span style={{ color: "rgba(255,255,255,0.65)" }}>•</span>
              <span
                style={{
                  color: STUDIO_GOLD,
                  WebkitTextStroke: "5px #07080C",
                  paintOrder: "stroke fill",
                }}
              >
                OPTIONAL SHEET
              </span>
              <span style={{ color: "rgba(255,255,255,0.65)" }}>•</span>
              <span
                style={{
                  color: STUDIO_EMERALD,
                  WebkitTextStroke: "5px #07080C",
                  paintOrder: "stroke fill",
                }}
              >
                HOOK & TALKING HEAD
              </span>
            </div>
          </AbsoluteFill>
        )}

        {/* Shared Flagship Studio Cursor (Zero Click Ripples) */}
        <CursorActor
          x={cursor.x}
          y={cursor.y}
          opacity={cursor.opacity}
          clickFrame={cursor.clickFrame}
          showRipple={false}
        />
      </AbsoluteFill>

      {/* Unobstructed Top & Bottom Beat Display Bands */}
      <AICharHeaderBand frame={frame} fps={fps} />
    </AbsoluteFill>
  );
};
