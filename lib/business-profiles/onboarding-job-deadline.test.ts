// Regression for UGC-OPS-20261209-ONBOARDING-PREP-STUCK: a worker outage left
// onboarding jobs `queued` for hours and the "Preparing your workspace" screen
// spun forever. A job that never starts or finishes must become a recoverable
// delay (Retry / Use a different source), and recover by itself if it completes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  getOnboardingJobWaitKey,
  isOnboardingJobOverdue,
  ONBOARDING_JOB_DELAYED_MESSAGE,
  ONBOARDING_JOB_RUN_DEADLINE_MS,
  ONBOARDING_JOB_START_DEADLINE_MS,
} from "./onboarding-draft-contract.ts";

const queued = { id: "job-1", status: "queued" as const, startedAt: null };
const processing = { id: "job-1", status: "processing" as const, startedAt: "2026-12-09T12:42:05Z" };
const t0 = 1_000_000;

test("a job that is never picked up becomes overdue after the start deadline", () => {
  assert.equal(isOnboardingJobOverdue(queued, t0, t0 + 5_000), false);
  assert.equal(isOnboardingJobOverdue(queued, t0, t0 + ONBOARDING_JOB_START_DEADLINE_MS), false);
  assert.equal(isOnboardingJobOverdue(queued, t0, t0 + ONBOARDING_JOB_START_DEADLINE_MS + 1), true);
  assert.equal(isOnboardingJobOverdue({ ...queued, status: "created" }, t0, t0 + ONBOARDING_JOB_START_DEADLINE_MS + 1), true);
});

test("a started job gets the longer run deadline before it is reported as delayed", () => {
  assert.equal(isOnboardingJobOverdue(processing, t0, t0 + ONBOARDING_JOB_START_DEADLINE_MS + 1), false);
  assert.equal(isOnboardingJobOverdue(processing, t0, t0 + ONBOARDING_JOB_RUN_DEADLINE_MS + 1), true);
});

test("retry restarts the wait window instead of failing again immediately", () => {
  const retriedAt = t0 + ONBOARDING_JOB_START_DEADLINE_MS + 10_000;
  assert.equal(isOnboardingJobOverdue(queued, t0, retriedAt), true);
  assert.equal(isOnboardingJobOverdue(queued, retriedAt, retriedAt + 1_000), false);
});

test("finished, failed and missing jobs are never reported as delayed", () => {
  for (const status of ["completed", "failed", "stalled", "cancelled"] as const) {
    const job = { id: "job-1", status, startedAt: null };
    assert.equal(getOnboardingJobWaitKey(job), null, status);
    assert.equal(isOnboardingJobOverdue(job, t0, t0 + 24 * 60 * 60_000), false, status);
  }
  assert.equal(isOnboardingJobOverdue(null, t0, t0 + 24 * 60 * 60_000), false);
  assert.equal(isOnboardingJobOverdue(queued, Number.NaN, t0), false);
});

test("the wait key ignores queue redeliveries but resets on real progress", () => {
  const key = getOnboardingJobWaitKey(queued);
  assert.equal(getOnboardingJobWaitKey({ ...queued }), key);
  assert.notEqual(getOnboardingJobWaitKey(processing), key);
  assert.notEqual(getOnboardingJobWaitKey({ ...queued, id: "job-2" }), key);
});

test("the onboarding screen turns an overdue job into a recoverable error", () => {
  const ui = readFileSync(new URL("../../components/business-profiles/background-business-onboarding.tsx", import.meta.url), "utf8");
  assert.match(ui, /function useOnboardingJobDelay\(job: PublicBackgroundJob \| null\)/);
  assert.match(ui, /isOnboardingJobOverdue\(jobRef\.current, current\.since, now\)/);
  assert.match(ui, /window\.setInterval\(check, 5_000\)/);
  assert.match(ui, /const failed = !!failedJob && \(isOnboardingJobFailed\(failedJob\) \|\| delayed\)/);
  // Streamlined screen: the delay renders as the step error with Retry and a different source.
  assert.match(ui, /error=\{error \?\? \(delayed \? ONBOARDING_JOB_DELAYED_MESSAGE : null\)\}/);
  assert.match(ui, /onRetry=\{failedJob\?\.error\?\.retryable \|\| delayed \? retrySetup :/);
  assert.match(ui, /const failed = analysisFailed \|\| finalizationFailed \|\| Boolean\(error\)/);
  assert.match(ui, /Use a different source/);
  // A delay before analysis is ready marks "Understanding your product", the step that was spinning.
  assert.match(ui, /const failedIndex = analysisFailed \|\| !analysisReady \? 0 : 2/);
  // Retry restarts the browser's wait window after the server accepts it.
  assert.match(ui, /accept\(result\);\s*restartDelay\(\);/);
  // Classic draft screen offers the same recovery.
  assert.match(ui, /\(failedJob\?\.error\?\.retryable \|\| delayed\) && <Button[^>]*onClick=\{retrySetup\}>Retry setup<\/Button>/);
  assert.equal(ONBOARDING_JOB_DELAYED_MESSAGE, "Setup is taking longer than expected");
});

test("a completed classic onboarding draft opens Explore instead of waiting forever (UGC-ONBOARD-20261209)", () => {
  const ui = readFileSync(new URL("../../components/business-profiles/background-business-onboarding.tsx", import.meta.url), "utf8");
  assert.match(ui, /const classicCompleted = !isStreamlined && draft\?\.completed === true;/);
  assert.match(ui, /if \(!classicCompleted\) return;\s*cache\.setQueryData\(getBusinessProfileGateQueryKey\(userId\), \{ onboardingComplete: true \}\);\s*router\.replace\("\/explore"\);/);
  // Streamlined drafts keep their explicit "workspace ready" Continue screen.
  assert.match(ui, /onContinue=\{\(\) => \{\s*cache\.setQueryData\(getBusinessProfileGateQueryKey\(userId\), \{ onboardingComplete: true \}\);\s*router\.replace\("\/explore"\);/);
  assert.equal((ui.match(/router\.replace\("\/explore"\)/g) ?? []).length, 2);
});
