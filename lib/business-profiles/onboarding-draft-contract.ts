import type { PrimaryGoal } from "./schema";
import type { PublicBackgroundJob } from "@/lib/jobs/background-job-contract";

export type OnboardingDraft = {
  id: string;
  revision: number;
  sourceRevision: number;
  sourceInput: {
    experience?: "streamlined";
    intakeType: "website" | "manual" | "mobile_app_ai_prompt";
    websiteUrl?: string;
    aiIdeContext?: string;
    businessName?: string;
    description?: string;
    manual?: { businessName: string; brandTone?: string; category: string; mainProblem: string;
      productSummary: string; targetAudience: string; valueProps: string };
  };
  businessName: string;
  suggestedName: string | null;
  logoStorageKey: string | null;
  logoUrl: string | null;
  primaryGoals: PrimaryGoal[];
  step: 2 | 3;
  submitted: boolean;
  completed: boolean;
  analysisReady: boolean;
  analysisJob: PublicBackgroundJob | null;
  finalizationJob: PublicBackgroundJob | null;
};

export type OnboardingSession = {
  ok: true;
  mode: "background" | "legacy";
  draft: OnboardingDraft | null;
};

export function getStreamlinedSavedBusinessName(
  draft: Pick<OnboardingDraft, "businessName" | "sourceInput" | "suggestedName">,
) {
  if (draft.sourceInput.intakeType === "website") return draft.suggestedName?.trim() ?? "";
  return draft.sourceInput.businessName?.trim() || draft.suggestedName?.trim() || draft.businessName.trim();
}

export type OnboardingAnalysisState = Pick<OnboardingDraft, "analysisReady" | "sourceInput"> & {
  analysisJob: Pick<PublicBackgroundJob, "status"> | null;
};

export function getOnboardingAnalysisLabel(draft: OnboardingAnalysisState, unavailable = false) {
  if (unavailable) return "We couldn't update the analysis status. Your saved details are safe.";
  if (draft.analysisReady) return "Website analysis complete.";
  const status = draft.analysisJob?.status;
  if (status === "failed" || status === "cancelled" || status === "stalled") {
    return "We couldn't analyze your website. Retry or enter your business details manually.";
  }
  if (status === "queued" || status === "created") {
    return "Your website analysis is queued. Keep going with your setup.";
  }
  return "Analyzing your website in the background. Keep going with your setup.";
}

export function isOnboardingJobFailed(job: Pick<PublicBackgroundJob, "status"> | null) {
  return job?.status === "failed" || job?.status === "stalled" || job?.status === "cancelled";
}

/** A healthy onboarding job starts within seconds and finishes in under a minute. */
export const ONBOARDING_JOB_START_DEADLINE_MS = 2 * 60_000;
export const ONBOARDING_JOB_RUN_DEADLINE_MS = 5 * 60_000;
export const ONBOARDING_JOB_DELAYED_MESSAGE = "Setup is taking longer than expected";

/**
 * Identifies the wait the browser is observing. It changes only when the job
 * really progresses (new job, new status, or a start), so queue redeliveries
 * that merely touch updated_at do not extend the deadline. Returns null when
 * there is nothing to wait for.
 */
export function getOnboardingJobWaitKey(
  job: Pick<PublicBackgroundJob, "id" | "status" | "startedAt"> | null,
) {
  if (!job || job.status === "completed" || isOnboardingJobFailed(job)) return null;
  return `${job.id}:${job.status}:${job.startedAt ?? ""}`;
}

/**
 * Deadlines are measured on the browser's own clock from when it first saw the
 * current wait, so a skewed device clock cannot fail a healthy job early.
 */
export function isOnboardingJobOverdue(
  job: Pick<PublicBackgroundJob, "id" | "status" | "startedAt"> | null,
  waitingSinceMs: number,
  nowMs: number,
) {
  if (!getOnboardingJobWaitKey(job) || !Number.isFinite(waitingSinceMs) || !Number.isFinite(nowMs)) return false;
  const notStarted = job!.status === "queued" || job!.status === "created";
  return nowMs - waitingSinceMs > (notStarted ? ONBOARDING_JOB_START_DEADLINE_MS : ONBOARDING_JOB_RUN_DEADLINE_MS);
}
