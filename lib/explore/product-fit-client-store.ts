import type { DetectedProductFit } from "./product-fit-targeting.ts";

export type LockedReferenceFeedScope =
  | "hook"
  | "wall_text"
  | "slideshow"
  | "talking_head"
  | "cutout";

const store = new Map<string, DetectedProductFit | null>();
const lockedFeedsStore = new Map<string, Partial<Record<LockedReferenceFeedScope, boolean>>>();
const listeners = new Set<() => void>();

function normalizeKey(ownerId?: string | null): string {
  return ownerId?.trim() || "__anon__";
}

function parseFit(value: unknown): DetectedProductFit | null {
  return value === "mobile_app" || value === "web_saas" ? value : null;
}

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function recordDetectedProductFit(
  ownerId: string | null | undefined,
  fit: unknown,
): void {
  if (fit === undefined) return;
  const key = normalizeKey(ownerId);
  const next = parseFit(fit);
  if (store.has(key) && store.get(key) === next) return;
  store.set(key, next);
  notify();
}

export function getCachedDetectedProductFit(
  ownerId?: string | null,
): DetectedProductFit | null {
  return store.get(normalizeKey(ownerId)) ?? null;
}

export function recordLockedReferenceFeeds(
  ownerId: string | null | undefined,
  patch: Partial<Record<LockedReferenceFeedScope, unknown>> | null | undefined,
): void {
  if (!patch || typeof patch !== "object") return;
  const key = normalizeKey(ownerId);
  const existing = lockedFeedsStore.get(key) ?? {};
  let changed = false;
  const next = { ...existing };
  for (const scope of ["hook", "wall_text", "slideshow", "talking_head", "cutout"] as const) {
    if (typeof patch[scope] === "boolean" && next[scope] !== patch[scope]) {
      next[scope] = patch[scope];
      changed = true;
    }
  }
  if (!changed) return;
  lockedFeedsStore.set(key, next);
  notify();
}

export function isReferenceFeedLocked(
  ownerId: string | null | undefined,
  scope: LockedReferenceFeedScope,
): boolean {
  return lockedFeedsStore.get(normalizeKey(ownerId))?.[scope] === true;
}

export function subscribeDetectedProductFit(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
