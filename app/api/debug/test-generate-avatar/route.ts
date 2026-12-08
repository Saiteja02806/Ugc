import { NextResponse } from "next/server";

import {
  getMissingJobQueueEnvVars,
  getQueueNameForJobType,
  sendJobMessage,
} from "@/lib/queues/job-queue";
import {
  attachQueueMessageToBackgroundJob,
  createBackgroundJob,
  getMissingBackgroundJobStorageEnvVars,
  markBackgroundJobFailed,
} from "@/lib/jobs/background-jobs";
import { requireAIStudioProUser } from "@/lib/ai-studio/server-access";
import { FirebaseAuthRequestError } from "@/lib/firebase/server-auth";

const AVATAR_JOB_TYPE = "generate_avatar";

export const runtime = "nodejs";

const defaultInput = {
  persona: "SaaS productivity creator",
  ageRange: "Late 20s",
  hair: "curly dark brown hair",
  expression: "surprised",
  background: "modern home office",
};

function cleanText(value: unknown, fallback: string) {
  if (typeof value !== "string") {
    return fallback;
  }

  const trimmed = value.trim();

  if (!trimmed) {
    return fallback;
  }

  return trimmed.slice(0, 240);
}

function cleanPathSegment(value: unknown, fallback: string) {
  if (typeof value !== "string") {
    return fallback;
  }

  const cleanValue = value
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  return cleanValue || fallback;
}

function getMissingRuntimeEnv() {
  return Array.from(
    new Set([
      ...getMissingBackgroundJobStorageEnvVars(),
      ...getMissingJobQueueEnvVars([AVATAR_JOB_TYPE]),
    ]),
  );
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found", ok: false }, { status: 404 });
  }

  try {
    const user = await requireAIStudioProUser(request);
    const body = (await request.json().catch(() => null)) as
      | {
          projectId?: unknown;
          input?: Record<string, unknown>;
        }
      | null;
    const rawInput = body?.input ?? {};
    const generationId = crypto.randomUUID();
    const userId = user.uid;
    const projectId = cleanPathSegment(body?.projectId, "test-project-001");
    const input = {
      persona: cleanText(rawInput.persona, defaultInput.persona),
      ageRange: cleanText(rawInput.ageRange, defaultInput.ageRange),
      hair: cleanText(rawInput.hair, defaultInput.hair),
      expression: cleanText(rawInput.expression, defaultInput.expression),
      background: cleanText(rawInput.background, defaultInput.background),
    };
    const missingRuntimeEnv = getMissingRuntimeEnv();

    if (missingRuntimeEnv.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `GCP avatar generation is not configured. Add ${missingRuntimeEnv.join(
            ", ",
          )}.`,
        },
        { status: 501 },
      );
    }

    const backgroundJob = await createBackgroundJob({
      input: {
        generationId,
        input,
        projectId,
        userId,
      },
      jobType: AVATAR_JOB_TYPE,
      projectId,
      queueName: getQueueNameForJobType(AVATAR_JOB_TYPE),
      userId,
    });

    try {
      const message = await sendJobMessage({
        jobId: backgroundJob.id,
        jobType: AVATAR_JOB_TYPE,
      });

      await attachQueueMessageToBackgroundJob({
        queueMessageId: message.messageId,
        jobId: backgroundJob.id,
      });
    } catch (error) {
      await markBackgroundJobFailed({
        errorMessage:
          error instanceof Error
            ? error.message
            : "Could not enqueue avatar generation.",
        jobId: backgroundJob.id,
      }).catch((persistenceError) => {
        console.error(
          "Failed to persist avatar enqueue failure:",
          persistenceError,
        );
      });

      throw error;
    }

    return NextResponse.json({
      ok: true,
      message: "Avatar image generation queued in GCP Cloud Tasks",
      generationId,
      jobId: backgroundJob.id,
    });
  } catch (error) {
    if (error instanceof FirebaseAuthRequestError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }

    console.error("Failed to queue avatar image job:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "Failed to queue avatar image job",
      },
      { status: 500 },
    );
  }
}
