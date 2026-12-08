import { getErrorMessage, logger } from "../logger.js";
import {
  renderEditedVideoToStorage,
  type RenderEditVideoPayload,
} from "../lib/render-engine.js";
import type { SupabaseJobStore } from "../lib/supabase.js";
import { RetryableJobError } from "../retryable-job-error.js";
import type { BackgroundJobRow, Json } from "../types.js";

const videoRatios = new Set(["9:16", "1:1", "4:5", "16:9"]);
const textOverlayPositions = new Set(["top", "middle", "bottom"]);
const textOverlayStyles = new Set(["clean", "minimal", "bubble"]);
const MAX_TEXT_OVERLAYS = 3;

export async function runRenderEditVideoJob(
  job: BackgroundJobRow,
  context: {
    store: SupabaseJobStore;
  },
) {
  try {
    const payload = parseRenderEditVideoPayload(job.input_json);

    logger.info("Edited video render worker started", {
      jobId: job.id,
      projectId: payload.projectId,
      renderId: payload.renderId,
      sourceVideoId: payload.sourceVideoId,
      userId: payload.userId,
    });

    const renderStart = await context.store.markEditRenderRendering(
      payload.renderId,
    );

    if (renderStart.status === "completed") {
      const repaired = await context.store.markEditRenderCompleted({
        key: renderStart.key,
        projectId: payload.projectId,
        renderId: payload.renderId,
        sourceVideoId: payload.sourceVideoId,
        url: renderStart.url,
        userId: payload.userId,
      });

      if (!repaired) {
        throw new Error(
          "Completed edited video render no longer matches its persisted run.",
        );
      }

      return {
        key: renderStart.key,
        url: renderStart.url,
      } satisfies Record<string, Json>;
    }

    const result = await renderEditedVideoToStorage(payload);

    const persisted = await context.store.markEditRenderCompleted({
      key: result.key,
      projectId: payload.projectId,
      renderId: payload.renderId,
      sourceVideoId: payload.sourceVideoId,
      url: result.url,
      userId: payload.userId,
    });

    if (!persisted) {
      throw new Error(
        "Edited video render finished after its persisted run became terminal.",
      );
    }

    return result satisfies Record<string, Json>;
  } catch (error) {
    // Let durable job retries run first before marking the persisted edit render
    // as terminally failed. Reconcile only on non-retryable or final attempts.
    const isTerminalAttempt =
      !(error instanceof RetryableJobError) ||
      (typeof job.attempt_count === "number" &&
        typeof job.max_attempts === "number" &&
        job.attempt_count + 1 >= job.max_attempts);
    if (isTerminalAttempt) {
      await reconcileRenderEditVideoJobFailure(
        job,
        context.store,
        getErrorMessage(error),
      );
    }
    throw error;
  }
}

export async function reconcileRenderEditVideoJobFailure(
  job: BackgroundJobRow,
  store: SupabaseJobStore,
  errorMessage: string,
) {
  if (job.job_type !== "render_edit_video") {
    return;
  }

  const identity = getRenderEditVideoIdentity(job.input_json);

  if (!identity) {
    logger.error("Could not identify edited video render for reconciliation", {
      jobId: job.id,
    });
    return;
  }

  try {
    await store.markEditRenderFailed({
      errorMessage,
      ...identity,
    });
  } catch (persistenceError) {
    logger.error("Could not persist edited video render failure", {
      error: getErrorMessage(persistenceError),
      jobId: job.id,
      renderId: identity.renderId,
    });
  }
}

function getRenderEditVideoIdentity(value: Json) {
  try {
    const input = getJsonRecord(value, "input_json");

    return {
      projectId: getRequiredString(input.projectId, "projectId"),
      renderId: getRequiredString(input.renderId, "renderId"),
      sourceVideoId: getRequiredString(input.sourceVideoId, "sourceVideoId"),
      userId: getRequiredString(input.userId, "userId"),
    };
  } catch {
    return null;
  }
}

function parseRenderEditVideoPayload(value: Json): RenderEditVideoPayload {
  const input = getJsonRecord(value, "input_json");
  const draft = getJsonRecord(input.draft, "draft");
  const trimStartSeconds = getNumber(
    draft.trimStartSeconds,
    "draft.trimStartSeconds",
    0,
  );
  const trimEndSeconds = getNullableNumber(
    draft.trimEndSeconds,
    "draft.trimEndSeconds",
  );

  if (trimEndSeconds !== null && trimEndSeconds <= trimStartSeconds) {
    throw new Error("draft.trimEndSeconds must be after draft.trimStartSeconds.");
  }

  return {
    draft: {
      trimStartSeconds,
      trimEndSeconds,
      textOverlays: getTextOverlays(draft),
    },
    projectId: getRequiredString(input.projectId, "projectId"),
    ratio: getChoice(
      input.ratio,
      "ratio",
      videoRatios,
      "9:16",
    ) as RenderEditVideoPayload["ratio"],
    renderId: getRequiredString(input.renderId, "renderId"),
    sourceVideoId: getRequiredString(input.sourceVideoId, "sourceVideoId"),
    sourceVideoUrl: getHttpUrl(input.sourceVideoUrl, "sourceVideoUrl"),
    userId: getRequiredString(input.userId, "userId"),
  };
}

function getTextOverlays(
  draft: Record<string, Json | undefined>,
): RenderEditVideoPayload["draft"]["textOverlays"] {
  const rawOverlays = Array.isArray(draft.textOverlays)
    ? draft.textOverlays
    : draft.textOverlay
      ? [draft.textOverlay]
      : [];
  const overlays: RenderEditVideoPayload["draft"]["textOverlays"] = [];
  const usedPositions = new Set<string>();

  for (let index = 0; index < rawOverlays.length; index += 1) {
    const record = getJsonRecord(
      rawOverlays[index],
      `draft.textOverlays[${index}]`,
    );
    const fallbackPosition = getAvailableTextOverlayPosition(usedPositions);

    if (!fallbackPosition) {
      break;
    }

    const position = getChoice(
      record.position,
      `draft.textOverlays[${index}].position`,
      textOverlayPositions,
      fallbackPosition,
    ) as RenderEditVideoPayload["draft"]["textOverlays"][number]["position"];

    if (usedPositions.has(position)) {
      continue;
    }

    overlays.push({
      id: getOptionalString(record.id, 96) || crypto.randomUUID(),
      position,
      style: getChoice(
        record.style,
        `draft.textOverlays[${index}].style`,
        textOverlayStyles,
        "bubble",
      ) as RenderEditVideoPayload["draft"]["textOverlays"][number]["style"],
      text: getOptionalString(record.text, 180),
    });
    usedPositions.add(position);

    if (overlays.length === MAX_TEXT_OVERLAYS) {
      break;
    }
  }

  return overlays.sort(
    (first, second) =>
      getTextOverlayPositionOrder(first.position) -
      getTextOverlayPositionOrder(second.position),
  );
}

function getJsonRecord(
  value: Json | undefined,
  fieldName: string,
): Record<string, Json | undefined> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${fieldName} must be an object.`);
  }

  return value;
}

function getRequiredString(value: Json | undefined, fieldName: string) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${fieldName} must be a non-empty string.`);
  }

  return value.trim();
}

function getOptionalString(value: Json | undefined, maxLength: number) {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim().slice(0, maxLength);
}

function getHttpUrl(value: Json | undefined, fieldName: string) {
  const rawValue = getRequiredString(value, fieldName);

  try {
    const url = new URL(rawValue);

    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error();
    }

    return url.toString();
  } catch {
    throw new Error(`${fieldName} must be a valid http or https URL.`);
  }
}

function getNumber(
  value: Json | undefined,
  fieldName: string,
  fallback: number,
) {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative number.`);
  }

  return value;
}

function getNullableNumber(value: Json | undefined, fieldName: string) {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${fieldName} must be null or a non-negative number.`);
  }

  return value;
}

function getChoice(
  value: Json | undefined,
  fieldName: string,
  allowedValues: Set<string>,
  fallback: string,
) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  if (typeof value === "string" && allowedValues.has(value)) {
    return value;
  }

  throw new Error(`${fieldName} is not supported.`);
}

function getAvailableTextOverlayPosition(usedPositions: Set<string>) {
  return ["top", "middle", "bottom"].find(
    (position) => !usedPositions.has(position),
  );
}

function getTextOverlayPositionOrder(
  position: RenderEditVideoPayload["draft"]["textOverlays"][number]["position"],
) {
  if (position === "top") {
    return 0;
  }

  if (position === "middle") {
    return 1;
  }

  return 2;
}
