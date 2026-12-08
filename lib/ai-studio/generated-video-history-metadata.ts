export type GeneratedVideoHistoryMetadata = {
  model?: "google_omni" | "seedance_2_5" | "wan_3_0" | "kling_3_0" | "kling_4_0" | "kling_motion_control" | "flux_3" | "heygen_avatar_6" | "magi_2";
  prompt?: string;
  resolution?: "480p" | "720p" | "1080p";
  workflow?: "talking_head" | "hook" | "wall_text" | "phone";
  talkingHeadAvatarMode?: "full" | "talk_demo" | "sandwich" | "cutout";
  burnCaptions?: boolean;
  variantLabel?: string;
  variantAngle?: string;
  deliveryStyle?: string;
  spokenScript?: string;
};

export function getGeneratedVideoHistoryMetadata(
  value: unknown,
  outputValue?: unknown,
): GeneratedVideoHistoryMetadata {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const input = value as Record<string, unknown>;
  const output =
    outputValue && typeof outputValue === "object" && !Array.isArray(outputValue)
      ? (outputValue as Record<string, unknown>)
      : null;
  const model = input.model;
  const prompt =
    typeof output?.prompt === "string" && output.prompt.trim()
      ? output.prompt
      : input.hookIdea;
  const resolution = input.resolution;

  let workflow: GeneratedVideoHistoryMetadata["workflow"];
  if (input.workflow === "talking_head" || input.workflow === "hook" || input.workflow === "wall_text" || input.workflow === "phone") {
    workflow = input.workflow;
  } else if ((input.startingFrameReceipt as Record<string, unknown> | undefined)?.workflow === "talking_head") {
    workflow = "talking_head";
  } else if (typeof input.referenceId === "string" && (input.referenceId.startsWith("talking-") || input.referenceId.includes("talking"))) {
    workflow = "talking_head";
  } else if (input.workflowKind === "phone") {
    workflow = "phone";
  } else if (input.exploreFormat === "wall_text" || (input.startingFrameReceipt as Record<string, unknown> | undefined)?.workflow === "wall_text") {
    workflow = "wall_text";
  } else if (input.exploreFormat === "hook" || (input.startingFrameReceipt as Record<string, unknown> | undefined)?.workflow === "hook" || (typeof input.referenceId === "string" && (input.referenceId.startsWith("HV_") || input.referenceId.startsWith("hook-")))) {
    workflow = "hook";
  }

  const rawAvatar =
    input.talkingHeadAvatar && typeof input.talkingHeadAvatar === "object" && !Array.isArray(input.talkingHeadAvatar)
      ? (input.talkingHeadAvatar as Record<string, unknown>)
      : null;
  const talkingHeadAvatarMode =
    rawAvatar &&
    (rawAvatar.mode === "full" ||
      rawAvatar.mode === "talk_demo" ||
      rawAvatar.mode === "sandwich" ||
      rawAvatar.mode === "cutout")
      ? rawAvatar.mode
      : undefined;
  const variantLabel =
    typeof rawAvatar?.variantLabel === "string" && rawAvatar.variantLabel.trim()
      ? rawAvatar.variantLabel.trim().slice(0, 80)
      : undefined;
  const variantAngle =
    typeof rawAvatar?.variantAngle === "string" && rawAvatar.variantAngle.trim()
      ? rawAvatar.variantAngle.trim().slice(0, 160)
      : undefined;
  const deliveryStyle =
    typeof rawAvatar?.deliveryStyle === "string" && rawAvatar.deliveryStyle.trim()
      ? rawAvatar.deliveryStyle.trim().slice(0, 160)
      : undefined;
  const spokenScript = rawAvatar
    ? [rawAvatar.hookScript, rawAvatar.demoScript, rawAvatar.outroScript]
        .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
        .map((part) => part.trim())
        .join(" ")
        .slice(0, 1800) || undefined
    : undefined;
  const burnCaptions =
    typeof output?.burnCaptions === "boolean"
      ? output.burnCaptions
      : typeof rawAvatar?.burnCaptions === "boolean"
        ? rawAvatar.burnCaptions
        : undefined;
  const resolvedPrompt =
    variantLabel && typeof input.hookIdea === "string" && input.hookIdea.trim()
      ? input.hookIdea.trim()
      : typeof prompt === "string" && prompt.trim()
        ? prompt.trim()
        : undefined;

  return {
    ...(model === "google_omni" || model === "seedance_2_5" || model === "wan_3_0" || model === "kling_3_0" || model === "kling_4_0" || model === "kling_motion_control" || model === "flux_3" || model === "heygen_avatar_6" || model === "magi_2" ? { model } : {}),
    ...(resolvedPrompt ? { prompt: resolvedPrompt } : {}),
    ...(resolution === "480p" || resolution === "720p" || resolution === "1080p"
      ? { resolution }
      : {}),
    ...(workflow ? { workflow } : {}),
    ...(talkingHeadAvatarMode ? { talkingHeadAvatarMode } : {}),
    ...(typeof burnCaptions === "boolean" ? { burnCaptions } : {}),
    ...(variantLabel ? { variantLabel } : {}),
    ...(variantAngle ? { variantAngle } : {}),
    ...(deliveryStyle ? { deliveryStyle } : {}),
    ...(spokenScript ? { spokenScript } : {}),
  };
}
