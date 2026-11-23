import type { ScheduledPost } from "@/lib/scheduling/types";

export type TikTokPrivatePublishingRecord = {
  connectionId: string;
  id: string;
  publishedAt: string | null;
  title: string | null;
};

/**
 * These records are read from our own database, so the cap only bounds payload
 * size. It must stay well above a normal posting history so an older published
 * day is never hidden from the analytics day lists.
 */
export const TIKTOK_PRIVATE_RECORD_LIMIT = 200;

/**
 * TikTok's video-list response does not contain posts published with Only me
 * visibility. Keep those publishing records visible, but never represent an
 * unavailable provider metric as zero.
 */
export function getTikTokPrivatePublishingRecords(
  schedules: ScheduledPost[],
): TikTokPrivatePublishingRecord[] {
  return schedules
    .flatMap((schedule) =>
      schedule.targets.flatMap((target) => {
        if (
          target.platform !== "tiktok" ||
          target.status !== "published" ||
          target.settings.privacyLevel !== "SELF_ONLY"
        ) {
          return [];
        }

        return [{
          connectionId: target.socialConnectionId,
          id: target.id,
          publishedAt: target.publishedAt ?? schedule.publishedAt,
          title: schedule.title?.trim() || null,
        }];
      }),
    )
    .sort((left, right) => {
      const leftTime = left.publishedAt ? Date.parse(left.publishedAt) : 0;
      const rightTime = right.publishedAt ? Date.parse(right.publishedAt) : 0;

      return rightTime - leftTime;
    })
    // These rows are already stored locally, so the cap only guards payload
    // size; it must not hide published history from the day lists.
    .slice(0, TIKTOK_PRIVATE_RECORD_LIMIT);
}
