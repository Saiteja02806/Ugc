import assert from "node:assert/strict";
import test from "node:test";
import {
  canOpenReferenceSource,
  isReferenceSourceAccessChecking,
} from "./reference-source-access.ts";

const ready = { isSuccess: true, isPending: false, isFetching: false, isFetchedAfterMount: true, isError: false };

test("free generation grants never permit original-post access, including spent grants", () => {
  for (const remaining of [0, 5]) {
    const data = { isActive: false, planKey: "free", freeGenerationCredits: { granted: 5, remaining } };
    assert.equal(canOpenReferenceSource({ ...ready, data }), false);
    assert.equal(canOpenReferenceSource({ ...ready, data: { ...data, isActive: true } }), false);
    assert.equal(isReferenceSourceAccessChecking({ ...ready, data }), false);
  }
});

test("only verified active Starter, Growth, and Startup plans open originals, including during background refetches", () => {
  for (const planKey of ["starter", "growth", "startup"]) {
    const data = { isActive: true, planKey };
    assert.equal(canOpenReferenceSource({ ...ready, data }), true);
    assert.equal(canOpenReferenceSource({ ...ready, data: { ...data, isActive: false } }), false);
    // Unverified cached paid data during initial mount fetch stays gated as checking (never Upgrade to Pro).
    assert.equal(canOpenReferenceSource({ ...ready, data, isFetching: true, isFetchedAfterMount: false }), false);
    assert.equal(isReferenceSourceAccessChecking({ ...ready, data, isFetching: true, isFetchedAfterMount: false }), true);
    assert.equal(canOpenReferenceSource({ isSuccess: true, isFetching: true, isError: false, data }), false);
    // Once verified after mount, background focus/tab refetches must NOT revoke Pro source access.
    assert.equal(canOpenReferenceSource({ ...ready, data, isFetching: true, isFetchedAfterMount: true }), true);
    assert.equal(isReferenceSourceAccessChecking({ ...ready, data, isFetching: true, isFetchedAfterMount: true }), false);
    // Pending initial load reports checking and does not unlock yet.
    assert.equal(canOpenReferenceSource({ isPending: true, isSuccess: false, isError: false }), false);
    assert.equal(isReferenceSourceAccessChecking({ isPending: true, isSuccess: false, isError: false }), true);
    assert.equal(canOpenReferenceSource({ ...ready, data, isError: true }), false);
    assert.equal(canOpenReferenceSource({ ...ready, data, isSuccess: false }), false);
  }
  assert.equal(canOpenReferenceSource({ ...ready }), false);
  assert.equal(canOpenReferenceSource({}), false);
  assert.equal(canOpenReferenceSource({ ...ready, data: { isActive: true, planKey: "unknown" } }), false);
});
