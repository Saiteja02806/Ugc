"use client";

import { useState } from "react";
import { InstagramContentDayPickerDialog } from "@/components/analytics/instagram-analytics-workspace";
import { TikTokContentDayPickerDialog } from "@/components/analytics/tiktok-beta-analytics-panel";
import { YouTubeContentDayPickerDialog } from "@/components/analytics/youtube-beta-analytics-panel";
import type { InstagramContentItem } from "@/lib/analytics/instagram-content-insights";

type TikTokFixtureItem = {
  kind: "public";
  accountLabel: string;
  commentCount: number | null;
  coverImageUrl: string | null;
  createdAt: string | null;
  description: string | null;
  id: string;
  likeCount: number | null;
  metricValue: number | null;
  shareCount: number | null;
  shareUrl: string | null;
  title: string | null;
  viewCount: number | null;
};

type YouTubeFixtureItem = {
  accountLabel: string;
  commentCount: number | null;
  description: string | null;
  id: string;
  likeCount: number | null;
  metricValue: number | null;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  title: string | null;
  viewCount: number | null;
  watchUrl: string;
};

const DAY = 8;
const sameDay = (index: number) =>
  new Date(Date.UTC(2026, 10, 20, 3 + index, 11 * index % 24, 0)).toISOString();

const instagramItems: InstagramContentItem[] = Array.from(
  { length: DAY },
  (_, index) => ({
    id: `ig-${index + 1}`,
    connectionId: "fixture-ig",
    accountName: index % 2 === 0 ? "Instagram Demo" : "Second Demo",
    accountUsername: index % 2 === 0 ? "instagramdemo" : "seconddemo",
    caption:
      index % 2 === 0
        ? "I stopped alt-tabbing between 6 different apps once everything moved into my laptop notch."
        : "Most days as a founder are basically: fire, fix, ship, repeat.",
    contentType: "reel",
    publishedAt: sameDay(index),
    mediaType: "VIDEO",
    metrics: { views: 260 - index * 31, reach: 240 - index * 30, interactions: 40 - index, likes: 30 - index, comments: 5, saves: 3, shares: 2 },
    permalink: null,
    thumbnailUrl: null,
  })
);

const tiktokItems: TikTokFixtureItem[] = Array.from(
  { length: DAY },
  (_, index) => ({
    kind: "public" as const,
    accountLabel: "TikTok Demo",
    commentCount: 4,
    coverImageUrl: null,
    createdAt: sameDay(index),
    description: `TikTok day fixture video ${index + 1}`,
    id: `tt-${index + 1}`,
    likeCount: 20 - index,
    metricValue: 300 - index * 35,
    shareCount: 2,
    shareUrl: null,
    title: `TikTok day fixture video ${index + 1}`,
    viewCount: 300 - index * 35,
  })
);

const youtubeItems: YouTubeFixtureItem[] = Array.from(
  { length: DAY },
  (_, index) => ({
    accountLabel: "YouTube Demo",
    commentCount: 3,
    description: `YouTube day fixture video ${index + 1}`,
    id: `yt-${index + 1}`,
    likeCount: 18 - index,
    metricValue: 280 - index * 30,
    publishedAt: sameDay(index),
    thumbnailUrl: null,
    title: `YouTube day fixture video ${index + 1}`,
    viewCount: 280 - index * 30,
    watchUrl: `https://www.youtube.com/watch?v=fixture${index}`,
  })
);

const date = "2026-11-20";

/** Actual analytics day dialogs with local fixture posts and no data reads. */
export function AnalyticsDayDialogPreview() {
  const [open, setOpen] = useState<"instagram" | "tiktok" | "youtube" | null>(null);
  const metric = "views" as const;
  return (
    <main className="min-h-dvh bg-background p-6 text-foreground">
      <h1 className="text-lg font-semibold">Analytics day dialog scroll preview</h1>
      <p className="mt-1 text-sm text-muted">
        Development fixture with {DAY} same-day posts per platform. No API calls, no data reads.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="rounded-lg border border-border px-4 py-2" onClick={() => setOpen("instagram")}>
          Open Instagram day dialog
        </button>
        <button type="button" className="rounded-lg border border-border px-4 py-2" onClick={() => setOpen("tiktok")}>
          Open TikTok day dialog
        </button>
        <button type="button" className="rounded-lg border border-border px-4 py-2" onClick={() => setOpen("youtube")}>
          Open YouTube day dialog
        </button>
      </div>
      <InstagramContentDayPickerDialog
        date={open === "instagram" ? date : null}
        items={instagramItems}
        metric={metric}
        showAccountName
        onOpenChange={(next) => {
          if (!next) setOpen(null);
        }}
        onSelect={() => {}}
      />
      <TikTokContentDayPickerDialog
        date={open === "tiktok" ? date : null}
        items={open === "tiktok" ? tiktokItems : []}
        metric={metric}
        onOpenChange={(next) => {
          if (!next) setOpen(null);
        }}
        onSelect={() => {}}
      />
      <YouTubeContentDayPickerDialog
        date={open === "youtube" ? date : null}
        items={open === "youtube" ? youtubeItems : []}
        metric={metric}
        onOpenChange={(next) => {
          if (!next) setOpen(null);
        }}
        onSelect={() => {}}
      />
    </main>
  );
}
