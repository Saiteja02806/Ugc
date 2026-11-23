import type { ScheduleTargetSettings } from "./platform-settings.ts";
import type { SchedulePlatform } from "./types.ts";

export type PublishingPreferences = {
  containsSyntheticMedia: boolean;
  tiktokPrivacyLevel: "PUBLIC_TO_EVERYONE" | "SELF_ONLY" | "FOLLOWER_OF_CREATOR" | "MUTUAL_FOLLOW_FRIENDS";
  tiktokAllowComments: boolean;
  tiktokBrandOrganic: boolean;
  youtubePrivacyStatus: "public" | "private" | "unlisted";
  youtubeMadeForKids: boolean;
  youtubeNotifySubscribers: boolean;
};

export type PublishingPreferencesUpdate = Partial<PublishingPreferences>;

export const TIKTOK_PRIVACY_LEVELS = [
  "PUBLIC_TO_EVERYONE",
  "SELF_ONLY",
  "FOLLOWER_OF_CREATOR",
  "MUTUAL_FOLLOW_FRIENDS",
] as const;

// Preserve the existing disclosure default until an account saves its choice.
export const DEFAULT_PUBLISHING_PREFERENCES: PublishingPreferences = {
  containsSyntheticMedia: true,
  tiktokPrivacyLevel: "PUBLIC_TO_EVERYONE",
  tiktokAllowComments: true,
  tiktokBrandOrganic: false,
  youtubePrivacyStatus: "public",
  youtubeMadeForKids: false,
  youtubeNotifySubscribers: false,
};

/**
 * Translate saved account publishing defaults into per-platform target
 * settings. Missing or unrecognised values are omitted so a partial/older
 * response never overwrites the platform defaults with `undefined`.
 */
export function getPublishingDefaultsForPlatform(
  platform: SchedulePlatform,
  preferences: Partial<PublishingPreferences> | null | undefined,
): ScheduleTargetSettings {
  if (!preferences) {
    return {};
  }

  const settings: ScheduleTargetSettings = {};

  if (typeof preferences.containsSyntheticMedia === "boolean") {
    settings.containsSyntheticMedia = preferences.containsSyntheticMedia;
  }

  if (platform === "tiktok") {
    if (
      typeof preferences.tiktokPrivacyLevel === "string" &&
      TIKTOK_PRIVACY_LEVELS.includes(preferences.tiktokPrivacyLevel)
    ) {
      settings.privacyLevel = preferences.tiktokPrivacyLevel;
    }
    if (typeof preferences.tiktokAllowComments === "boolean") {
      settings.allowComment = preferences.tiktokAllowComments;
    }
    if (typeof preferences.tiktokBrandOrganic === "boolean") {
      settings.brandOrganic = preferences.tiktokBrandOrganic;
      settings.commercialContentDisclosureEnabled =
        preferences.tiktokBrandOrganic;
    }
  }

  if (platform === "youtube") {
    if (
      preferences.youtubePrivacyStatus === "public" ||
      preferences.youtubePrivacyStatus === "private" ||
      preferences.youtubePrivacyStatus === "unlisted"
    ) {
      settings.privacyStatus = preferences.youtubePrivacyStatus;
    }
    if (typeof preferences.youtubeMadeForKids === "boolean") {
      settings.madeForKids = preferences.youtubeMadeForKids;
    }
    if (typeof preferences.youtubeNotifySubscribers === "boolean") {
      settings.notifySubscribers = preferences.youtubeNotifySubscribers;
    }
  }

  return settings;
}

export function parsePublishingPreferences(value: unknown): PublishingPreferences {
  const update = parsePublishingPreferencesUpdate(value);
  if (typeof update.containsSyntheticMedia !== "boolean") {
    throw new Error("Choose a valid AI content disclosure default.");
  }
  // Older responses contain only AI disclosure; keep them readable during rollout.
  return { ...DEFAULT_PUBLISHING_PREFERENCES, ...update };
}

export function parsePublishingPreferencesUpdate(value: unknown): PublishingPreferencesUpdate {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Choose valid publishing defaults.");
  }
  const entries = Object.entries(value);
  if (!entries.length || entries.some(([key, setting]) => {
    if (key === "tiktokPrivacyLevel") {
      return typeof setting !== "string" || !["PUBLIC_TO_EVERYONE", "SELF_ONLY", "FOLLOWER_OF_CREATOR", "MUTUAL_FOLLOW_FRIENDS"].includes(setting);
    }
    if (key === "youtubePrivacyStatus") {
      return setting !== "public" && setting !== "private" && setting !== "unlisted";
    }
    return !["containsSyntheticMedia", "tiktokAllowComments", "tiktokBrandOrganic", "youtubeMadeForKids", "youtubeNotifySubscribers"].includes(key)
      || typeof setting !== "boolean";
  })) {
    throw new Error("Choose valid publishing defaults.");
  }
  return Object.fromEntries(entries) as PublishingPreferencesUpdate;
}
