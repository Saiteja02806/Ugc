import manifest from "./hook-video-bundle-manifest.json" with { type: "json" };

export type HookBundleCreator = {
  id: string;
  name: string;
  clipCount: number;
  avatarKey: string;
  avatarUrl: string;
  reactions: string[];
};

export type HookBundleClip = {
  id: string;
  name: string;
  creatorId: string;
  creatorName: string;
  reaction: string;
  reactionLabel: string;
  durationSeconds: number;
  sizeBytes: number;
  key: string;
  videoUrl: string;
  posterKey: string;
  posterUrl: string;
  sha256: string;
};

export const HOOK_BUNDLE_CREATORS: readonly HookBundleCreator[] = manifest.creators;
export const HOOK_BUNDLE_CLIPS: readonly HookBundleClip[] = manifest.items;

export const HOOK_BUNDLE_CREATOR_BY_ID: Readonly<Record<string, HookBundleCreator>> =
  Object.fromEntries(HOOK_BUNDLE_CREATORS.map((creator) => [creator.id, creator]));

/**
 * Interleaves clips round-robin across creators so the default "All creators" grid
 * shows visual diversity across every row, while selecting any creator displays
 * all of that creator's clips together.
 */
export function interleaveBundleClipsByCreator(
  clips: readonly HookBundleClip[],
  creators: readonly HookBundleCreator[],
): HookBundleClip[] {
  const buckets = creators.map((creator) =>
    clips.filter((clip) => clip.creatorId === creator.id),
  );
  const maxLen = buckets.reduce((max, bucket) => Math.max(max, bucket.length), 0);
  const result: HookBundleClip[] = [];
  for (let i = 0; i < maxLen; i++) {
    for (const bucket of buckets) {
      if (i < bucket.length) result.push(bucket[i]);
    }
  }
  return result;
}

export const HOOK_BUNDLE_INTERLEAVED_CLIPS: readonly HookBundleClip[] =
  interleaveBundleClipsByCreator(HOOK_BUNDLE_CLIPS, HOOK_BUNDLE_CREATORS);

export function clipDownloadFilename(name: string): string {
  const slash = name.lastIndexOf("/");
  return slash >= 0 ? name.slice(slash + 1) : name;
}

export function buildReactionCounts(clips: readonly HookBundleClip[]) {
  const counts = new Map<string, { id: string; label: string; count: number }>();
  for (const clip of clips) {
    const existing = counts.get(clip.reaction);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(clip.reaction, {
        id: clip.reaction,
        label: clip.reactionLabel,
        count: 1,
      });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
