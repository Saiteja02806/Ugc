import { getCurrentUserIdToken } from "../firebase/auth";
import { withReadDeadline } from "../http/read-deadline";
import { recordDetectedProductFit, recordLockedReferenceFeeds } from "./product-fit-client-store";
import type { TalkingHeadReference } from "./talking-head-reference";

export async function fetchTalkingHeadReferences(signal?: AbortSignal, ownerId?: string): Promise<TalkingHeadReference[]> {
  return withReadDeadline(async bounded => {
    const token = await getCurrentUserIdToken(ownerId);
    bounded.throwIfAborted();
    if (!token) throw new Error("Sign in to browse talking-head references.");
    const response = await fetch("/api/explore/talking-head-references", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: bounded });
    const data = await response.json();
    if (!response.ok || data.ok !== true || !Array.isArray(data.items)) throw new Error("Talking-head references could not load. Try again.");
    recordDetectedProductFit(ownerId, data.detectedProductFit);
    if (data.lockedByVariant && typeof data.lockedByVariant === "object") {
      recordLockedReferenceFeeds(ownerId, data.lockedByVariant);
    }
    return data.items;
  }, signal);
}

const LOCAL_TALKING_HEAD_VIDEO_RE = /^\/explore\/talking-head-references\/v1\/[a-z0-9-]+\.mp4$/;
const TRUSTED_GCS_EXPLORE_VIDEO_RE = /^https:\/\/storage\.googleapis\.com\/ugcsaas-media\/explore\/library\/v1\/[a-z0-9-]+\/(?:video|preview)\.mp4$/;

export async function loadTalkingHeadReferenceFile(reference: TalkingHeadReference, signal?: AbortSignal) {
  return withReadDeadline(async bounded => {
    const path = reference.videoUrl;
    if (!path || (!LOCAL_TALKING_HEAD_VIDEO_RE.test(path) && !TRUSTED_GCS_EXPLORE_VIDEO_RE.test(path))) throw new Error("This reference is unavailable. Choose another example.");
    const response = await fetch(path, { signal: bounded, redirect: "error" });
    if (!response.ok) throw new Error("The reference video could not load. Try again; your previous reference is kept.");
    const blob = await response.blob();
    if (!blob.size || blob.size > 32 * 1024 ** 2) throw new Error("This reference video is unavailable.");
    return new File([blob], `${reference.id}.mp4`, { type: "video/mp4" });
  }, signal);
}
