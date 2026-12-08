import OpenAI from "openai";

import { logger } from "../logger.js";
import { sanitizeAvatarOnCameraSceneCue } from "./talking-head-avatar-job.js";

export type TalkingHeadAutoSceneProfile = {
  sceneSummary: string;
  propsLocked: string;
  cameraStyle: string;
  defaultEnergy: string;
  shortReaction?: boolean;
};

export type TalkingHeadAutoBusinessContext = {
  businessName?: string;
  productSummary?: string;
  primaryAudience?: string;
  brandTone?: string;
};

export type ResolveTalkingHeadAutoPromptInput = {
  referenceId?: string | null;
  referenceScenePrompt?: string | null;
  script: string;
  durationSeconds: number;
  generateAudio: boolean;
  voiceReference?: boolean;
  identityPhotoCount: number;
  deliveryStyle?: string | null;
  businessContext?: TalkingHeadAutoBusinessContext | null;
};

export type ResolvedTalkingHeadAutoPrompt = {
  prompt: string;
  source: "llm" | "fallback";
  model?: string;
  performanceDirection?: string;
  fallbackReason?: string;
};

export type ResolveTalkingHeadAutoPromptOptions = {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  disableLlm?: boolean;
  createCompletion?: (params: {
    model: string;
    systemPrompt: string;
    userPrompt: string;
    timeoutMs: number;
  }) => Promise<string | null>;
};

export const DEFAULT_TALKING_HEAD_PROMPT_MODEL = "gpt-4o-mini";
const DEFAULT_PROMPT_TIMEOUT_MS = 12_000;

export const TALKING_HEAD_AUTO_SCENE_PROFILES: Readonly<
  Record<string, TalkingHeadAutoSceneProfile>
> = {
  "talking-car-story-full": {
    sceneSummary: "Seated inside a parked car in natural daylight.",
    propsLocked: "Plain iced cup with a straw held in one hand.",
    cameraStyle: "Close parked-car handheld selfie framing with gentle natural drift.",
    defaultEnergy: "Candid, confident storytelling with relaxed cup-and-hand emphasis beats.",
  },
  "talking-warm-story": {
    sceneSummary: "Indoor room in warm lamp light.",
    propsLocked: "No held props.",
    cameraStyle: "Low, steady indoor selfie framing.",
    defaultEnergy: "Warm, earnest storytelling with open-hand and small chest-height emphasis gestures.",
  },
  "talking-room-explainer-full": {
    sceneSummary: "Bright indoor room setting.",
    propsLocked: "No held props.",
    cameraStyle: "Slightly low handheld indoor selfie angle with subtle natural drift and slight lean-in near the end.",
    defaultEnergy: "Direct, helpful creator explainer energy with casual counting or pointing hand beats.",
  },
  "talking-car-explainer": {
    sceneSummary: "Seated inside a parked car with the steering wheel visible at lower left.",
    propsLocked: "No held props.",
    cameraStyle: "Nearly fixed handheld phone distance in the car.",
    defaultEnergy: "Candid, matter-of-fact confession and explainer delivery straight to the lens.",
  },
  "talking-mug-story": {
    sceneSummary: "Seated indoors at a tabletop.",
    propsLocked: "Plain ceramic mug held in the hands, lowering naturally from near the lower face to chest height.",
    cameraStyle: "Fixed tabletop camera framing.",
    defaultEnergy: "Intimate, relatable storytelling energy with a gentle forward lean on key lines.",
  },
  "talking-sophia-designsthings": {
    sceneSummary: "Casual indoor room setting.",
    propsLocked: "No held props.",
    cameraStyle: "Close handheld selfie framing that relaxes slightly wider while staying steady on the creator.",
    defaultEnergy: "Energetic, punchy discovery tone with expressive open-hand gestures and wide-eyed emphasis.",
  },
  "talking-emmgr4c3": {
    sceneSummary: "Seated indoors in natural room light.",
    propsLocked: "No held props.",
    cameraStyle: "Low, steady indoor camera framing.",
    defaultEnergy: "Engaging insider-tip explainer delivery, leaning slightly forward with natural open-hand emphasis.",
  },
  "talking-tessam-bible": {
    sceneSummary: "Close indoor selfie setting.",
    propsLocked: "Plain handled tumbler (and phone behind it if visible in Image 1) held in the lower foreground.",
    cameraStyle: "Close handheld selfie angle with gentle head tilts and subtle shift upright as the tumbler lowers.",
    defaultEnergy: "Enthusiastic, conversational storytelling tone with lifted brows and warm expressive smiles.",
  },
  "talking-websites-explainer": {
    sceneSummary: "Casual indoor selfie setting.",
    propsLocked: "No held props.",
    cameraStyle: "Close handheld selfie at a steady distance with slight natural drift.",
    defaultEnergy: "Punchy, urgent listicle-hook delivery with crisp hand-beat emphasis and wide attentive eyes.",
  },
  "talking-katiemeidt8": {
    sceneSummary: "Seated at an indoor desk.",
    propsLocked: "Clear water cup and blue flavor squeeze bottle resting on the desk (only if visible in Image 1).",
    cameraStyle: "Steady desk-height camera framing.",
    defaultEnergy: "Candid hot-take explainer energy with natural chest-height open-palm gestures above the desk.",
  },
  "talking-studyfetchlauren": {
    sceneSummary: "Seated indoors at a warm desk.",
    propsLocked: "Plain tablet braced against the chest that can settle naturally onto the desk later.",
    cameraStyle: "Steady low desk camera framing.",
    defaultEnergy: "Proud, upbeat creator storytelling with relaxed pauses and direct eye contact.",
  },
  "talking-sidghst": {
    sceneSummary: "Indoor kitchen setting.",
    propsLocked: "No held props; creator starts leaning on a forearm before sitting upright.",
    cameraStyle: "Fixed low indoor camera framing.",
    defaultEnergy: "Dry, matter-of-fact story delivery with a subtle lean forward on the punchline.",
  },
  "talking-studywithsawyer": {
    sceneSummary: "Indoor room with wall decor behind.",
    propsLocked: "No held props.",
    cameraStyle: "Low handheld selfie angle with slight side-to-side drift.",
    defaultEnergy: "Casual, urgent creator update delivery with expressive brows and centered lens gaze.",
  },
  "talking-mumtipswithginny": {
    sceneSummary: "Seated in an indoor chair.",
    propsLocked: "No held props.",
    cameraStyle: "Steady close seated framing.",
    defaultEnergy: "Warm, curious conversational question delivery with small chest-level hand beats and a soft questioning finish.",
  },
  "talking-discovery-hook-v2": {
    sceneSummary: "Close indoor handheld selfie.",
    propsLocked: "No held props.",
    cameraStyle: "Close handheld selfie that drifts slightly closer on the final emphasis word.",
    defaultEnergy: "Amazed, disbelieving discovery reaction with a brief raised index gesture beside the face and drawn-out final emphasis.",
    shortReaction: true,
  },
  "talking-bittenbyaturtle-hook-v2": {
    sceneSummary: "Close low-angle indoor selfie.",
    propsLocked: "Glasses worn on face only if present in Image 1; no held props.",
    cameraStyle: "Low-angle handheld selfie moving slightly closer into a tight crop near the end.",
    defaultEnergy: "Excited, stunned disbelief with a quick smile, brief fingertips near the cheek/glasses, and a stunned closed-lip smile hold.",
    shortReaction: true,
  },
  "talking-kamile-kitchen-discovery": {
    sceneSummary: "Indoor kitchen handheld selfie.",
    propsLocked: "No held props; keep hands naturally below frame.",
    cameraStyle: "Nearly fixed handheld selfie distance with small natural drift.",
    defaultEnergy: "Wide-eyed incredulous disbelief softening into a slight disbelieving smile held smoothly after the words finish.",
    shortReaction: true,
  },
  "talking-nicki-kitchen-reaction": {
    sceneSummary: "Indoor kitchen handheld selfie.",
    propsLocked: "No held props.",
    cameraStyle: "Steady handheld selfie distance with slight natural drift.",
    defaultEnergy: "Astonished discovery reaction starting with eyes slightly lowered, fingertips briefly touching the temple, lifting the head wide-eyed to the lens on the closing phrase, then lowering the hand and holding the astonished gaze.",
    shortReaction: true,
  },
};

const DEFAULT_SCENE_PROFILE: TalkingHeadAutoSceneProfile = {
  sceneSummary: "Handheld everyday creator selfie scene from Image 1.",
  propsLocked: "Keep only the exact props already visible in Image 1; never introduce new objects.",
  cameraStyle: "Natural handheld selfie framing matching Image 1's angle and distance.",
  defaultEnergy: "Authentic, conversational creator delivery with genuine lens eye contact and natural expressions.",
};

export function getTalkingHeadAutoSceneProfile(
  referenceId?: string | null,
): TalkingHeadAutoSceneProfile {
  if (typeof referenceId === "string" && referenceId in TALKING_HEAD_AUTO_SCENE_PROFILES) {
    return TALKING_HEAD_AUTO_SCENE_PROFILES[referenceId]!;
  }
  return DEFAULT_SCENE_PROFILE;
}

export function buildTalkingHeadAutoStage2Prompt(
  input: ResolveTalkingHeadAutoPromptInput,
  performanceDirection?: string | null,
): string {
  const cleanScript = input.script.trim();
  const hasKnownProfile =
    typeof input.referenceId === "string" && input.referenceId in TALKING_HEAD_AUTO_SCENE_PROFILES;
  const profile = getTalkingHeadAutoSceneProfile(input.referenceId);
  const customScenePrompt =
    typeof input.referenceScenePrompt === "string" && input.referenceScenePrompt.trim()
      ? sanitizeAvatarOnCameraSceneCue(input.referenceScenePrompt).slice(0, 420)
      : "";
  const customStyle =
    typeof input.deliveryStyle === "string" && input.deliveryStyle.trim()
      ? input.deliveryStyle.replace(/\s+/gu, " ").trim()
      : "";
  const customDirection =
    typeof performanceDirection === "string" && performanceDirection.trim()
      ? performanceDirection.replace(/\s+/gu, " ").trim()
      : "";

  const faceNote =
    input.identityPhotoCount > 0
      ? `Image 2 is the main face identity reference${
          input.identityPhotoCount === 2
            ? " and Image 3 supports that same face identity"
            : input.identityPhotoCount > 2
              ? ` and Images 3-${input.identityPhotoCount + 1} support that same face identity`
              : ""
        }; keep Image 1 for the exact scene, opening pose, outfit, props, framing, and lighting.`
      : "";

  const actingBlock = customDirection
    ? customDirection
    : [
        !hasKnownProfile && customScenePrompt
          ? `CAMERA & SCENE: ${customScenePrompt}`
          : `CAMERA & SCENE: ${profile.cameraStyle} ${profile.propsLocked}`,
        `PERFORMANCE: ${customStyle ? `${customStyle}. ` : ""}${profile.defaultEnergy}`,
        "Finish the complete script cleanly at a natural pace, then hold relaxed eye contact and expression softly if any time remains without rushing or adding extra words.",
      ].join(" ");

  return [
    input.voiceReference
      ? `Create a ${input.durationSeconds}s handheld selfie talking-head UGC hook. Image 1 sets the person, opening pose, camera framing, lighting, and room/car scene. Audio 1 guides vocal timbre and delivery only; ignore its words and any background music.`
      : `Animate Image 1 into a ${input.durationSeconds}s handheld selfie talking-head UGC hook starting directly from Image 1's pose, framing, lighting, and scene.`,
    faceNote,
    `${actingBlock} Keep the same person, hair, clothing, lighting, and background throughout. No demo cutaways, no new props, no text overlays, no captions, no stickers, no logos, and no watermarks.`,
    `SPOKEN SCRIPT (speak naturally once, word for word):\n${JSON.stringify(cleanScript)}`,
    input.generateAudio
      ? "SOUND SETTING: ON. Lip-sync cleanly to the spoken script only. Never speak directions aloud or invent extra words."
      : "SOUND SETTING: OFF. Keep the video silent with natural talking mouth movement and expressions.",
    ...(input.generateAudio
      ? [
          input.voiceReference
            ? "VOICE DELIVERY: Match Audio 1's natural voice tone, cadence, and conversational warmth while speaking the script naturally."
            : "VOICE DELIVERY: Speak in one consistent, natural human voice with realistic conversational pacing, pauses, and authentic room ambience.",
        ]
      : []),
  ]
    .filter(Boolean)
    .join("\n\n");
}

const SYSTEM_PROMPT = [
  "You are a concise UGC talking-head video director writing a short performance direction for Seedance 2.5, WAN 3.0, or Kling 4.0.",
  "Write 3 to 4 crisp, natural sentences (45 to 85 words total) describing ONLY: facial expression, emotional arc, conversational pacing/emphasis, subtle head/hand movement, camera framing stability, natural use of ONLY the props listed in PROPS PRESENT, and a clean held ending after the final word.",
  "HARD RULES:",
  "1. NEVER invent or mention any object, phone screen, product bottle, outfit, room detail, camera cut, or second person not explicitly listed in PROPS PRESENT or SCENE.",
  "2. NEVER rewrite, repeat verbatim, or alter the spoken script, and NEVER mention Image 1, Image 2, Audio 1, SPOKEN SCRIPT, SOUND SETTING, or VOICE DELIVERY.",
  "3. NEVER ask for on-screen text, captions, stickers, logos, or demo cutaways.",
  "4. If USER DELIVERY STYLE is provided, honor that energy and tone directly.",
  "5. Match the acting beats to the actual emotional tone of the user's script and brand context. If the script is very short relative to DURATION, pace the reaction naturally and specify a steady, natural ending hold for the remaining time so the speaker never rushes or invents extra words.",
  "Return JSON strictly matching the schema.",
].join("\n");

const FORBIDDEN_DIRECTION_PATTERN =
  /\b(?:spoken script|sound setting|voice delivery|image\s*[1-9]|audio\s*1)\b|```/i;

export function validatePersonalizedPerformanceDirection(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(raw)) return null;
  const cleaned = raw.replace(/\s+/gu, " ").trim();
  if (cleaned.length < 30 || cleaned.length > 650) return null;
  const words = cleaned.split(/\s+/u).filter(Boolean).length;
  if (words < 8 || words > 110) return null;
  if (FORBIDDEN_DIRECTION_PATTERN.test(cleaned)) return null;
  return cleaned;
}

export function buildTalkingHeadPersonalizerUserPrompt(
  input: ResolveTalkingHeadAutoPromptInput,
): string {
  const hasKnownProfile =
    typeof input.referenceId === "string" && input.referenceId in TALKING_HEAD_AUTO_SCENE_PROFILES;
  const profile = getTalkingHeadAutoSceneProfile(input.referenceId);
  const customScenePrompt =
    typeof input.referenceScenePrompt === "string" && input.referenceScenePrompt.trim()
      ? sanitizeAvatarOnCameraSceneCue(input.referenceScenePrompt).slice(0, 420)
      : "";
  const wordCount = input.script.trim().split(/\s+/u).filter(Boolean).length;
  const lines = [
    `DURATION: ${input.durationSeconds}s`,
    `SCRIPT WORD COUNT: ${wordCount} words`,
    `SCENE: ${!hasKnownProfile && customScenePrompt ? customScenePrompt : profile.sceneSummary}`,
    `CAMERA STYLE: ${profile.cameraStyle}`,
    `PROPS PRESENT: ${profile.propsLocked}`,
    `REFERENCE ENERGY: ${profile.defaultEnergy}`,
    ...(profile.shortReaction
      ? ["CLIP TYPE: Short expressive reaction hook (leave clean reaction beat and natural hold for remaining seconds)."]
      : []),
    ...(input.deliveryStyle?.trim()
      ? [`USER DELIVERY STYLE (high priority): ${input.deliveryStyle.trim()}`]
      : []),
    ...(input.businessContext?.businessName
      ? [`BRAND: ${input.businessContext.businessName}`]
      : []),
    ...(input.businessContext?.productSummary
      ? [`PRODUCT CONTEXT: ${input.businessContext.productSummary.slice(0, 260)}`]
      : []),
    ...(input.businessContext?.primaryAudience
      ? [`AUDIENCE: ${input.businessContext.primaryAudience.slice(0, 140)}`]
      : []),
    ...(input.businessContext?.brandTone
      ? [`BRAND TONE: ${input.businessContext.brandTone.slice(0, 120)}`]
      : []),
    `FINAL SPOKEN SCRIPT TO PERFORM:\n${JSON.stringify(input.script.trim())}`,
  ];
  return lines.join("\n");
}

export async function resolveTalkingHeadAutoStage2Prompt(
  input: ResolveTalkingHeadAutoPromptInput,
  options: ResolveTalkingHeadAutoPromptOptions = {},
): Promise<ResolvedTalkingHeadAutoPrompt> {
  const fallbackPrompt = buildTalkingHeadAutoStage2Prompt(input);
  if (options.disableLlm) {
    return { prompt: fallbackPrompt, source: "fallback", fallbackReason: "disabled" };
  }
  const apiKey = (options.apiKey ?? process.env.OPENAI_API_KEY ?? "").trim();
  if (!apiKey && !options.createCompletion) {
    return { prompt: fallbackPrompt, source: "fallback", fallbackReason: "missing_api_key" };
  }
  const model = (
    options.model ??
    process.env.OPENAI_TALKING_HEAD_PROMPT_MODEL ??
    DEFAULT_TALKING_HEAD_PROMPT_MODEL
  ).trim();
  const timeoutMs = options.timeoutMs ?? DEFAULT_PROMPT_TIMEOUT_MS;
  const userPrompt = buildTalkingHeadPersonalizerUserPrompt(input);

  try {
    const rawJson = options.createCompletion
      ? await options.createCompletion({
          model,
          systemPrompt: SYSTEM_PROMPT,
          userPrompt,
          timeoutMs,
        })
      : await (async () => {
          const ai = new OpenAI({ apiKey, maxRetries: 0, timeout: timeoutMs });
          const completion = await ai.chat.completions.create({
            model,
            max_completion_tokens: 260,
            ...(/^gpt-5|^gpt-6/i.test(model)
              ? { reasoning_effort: "low" as const }
              : { temperature: 0.35 }),
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: userPrompt },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "talking_head_performance_direction",
                strict: true,
                schema: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    performanceDirection: { type: "string" },
                  },
                  required: ["performanceDirection"],
                },
              },
            },
          });
          if (
            completion.choices[0]?.finish_reason !== "stop" ||
            completion.choices[0]?.message.refusal
          ) {
            return null;
          }
          return completion.choices[0]?.message.content ?? null;
        })();

    if (!rawJson) {
      return { prompt: fallbackPrompt, source: "fallback", fallbackReason: "empty_response" };
    }
    const parsed = JSON.parse(rawJson) as { performanceDirection?: unknown };
    const direction = validatePersonalizedPerformanceDirection(parsed?.performanceDirection);
    if (!direction) {
      return { prompt: fallbackPrompt, source: "fallback", fallbackReason: "invalid_direction" };
    }
    return {
      prompt: buildTalkingHeadAutoStage2Prompt(input, direction),
      source: "llm",
      model,
      performanceDirection: direction,
    };
  } catch (error) {
    logger.warn("Talking Head personalized prompt fallback used", {
      referenceId: input.referenceId ?? null,
      reason: error instanceof Error ? error.message : "unknown",
    });
    return { prompt: fallbackPrompt, source: "fallback", fallbackReason: "provider_error" };
  }
}
