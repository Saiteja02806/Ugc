export type ProductUpdateKind = "fix" | "improvement" | "new";

export type ProductUpdate = {
  id: string;
  kind: ProductUpdateKind;
  notifyExistingUsersOnly: boolean;
  noticeEligibleAccountCreatedBefore: string | null;
  publishedAt: string;
  releasedOn: string;
  releasedOnLabel: string;
  title: string;
  headline?: string;
  summary: string;
  cardSummary?: string;
  details: string;
  highlights: readonly string[];
  ctaLabel?: string;
  ctaHref?: string;
  statusEyebrow?: string;
  statusTitle?: string;
  statusDescription?: string;
};

// Keep release notes here so the in-app notice and the full update history
// always describe the same release.
export const PRODUCT_UPDATES: readonly ProductUpdate[] = [
  {
    id: "studio-ui-and-viral-library",
    kind: "new",
    // Existing signed-in users only: newly signed-up accounts start directly
    // on the redesigned studio and Viral library, so they do not see this card.
    notifyExistingUsersOnly: true,
    noticeEligibleAccountCreatedBefore: "2026-12-08T14:20:00.000Z",
    publishedAt: "2026-12-08T14:20:00.000Z",
    releasedOn: "2026-12-08",
    releasedOnLabel: "December 8, 2026",
    title: "Redesigned Studio UI & new Viral library",
    headline: "A fresh workspace & new Viral library.",
    summary:
      "We redesigned the entire Vidmake UI across every workflow and added a new Viral library packed with fresh hooks, talking heads, and cutout examples.",
    cardSummary:
      "A redesigned studio across every workflow, plus a new Viral library ready to recreate.",
    details:
      "Every Explore workflow now runs in a cleaner, faster 3-step studio with a live 9:16 preview stage, wider side-by-side editing and scheduling screens, and a dedicated Viral library loaded with fresh viral assets ready to recreate.",
    highlights: [
      "Redesigned Compose, Edit, and Schedule screens across Hook, Talking Head + Demo, Cutout explainer, Text on screen, and Slideshows.",
      "Added a new Viral library with fresh Hook videos, Talking Head references, and Cutout explainers ready to recreate in one click.",
      "Separated Viral library from your personal Library so browsing inspiration and managing your own clips stay clutter-free.",
      "Streamlined Step 2 editing and Step 3 scheduling so previews, audio controls, and publish actions fit cleanly on laptop screens.",
    ],
    statusEyebrow: "New in Vidmake",
    statusTitle: "Fresh UI & Viral library",
    statusDescription:
      "Jump into any workflow and open Viral library in the top right to explore the new assets.",
    ctaLabel: "Open Explore workspace",
    ctaHref: "/explore",
  },
  {
    id: "instagram-account-connection",
    kind: "fix",
    // This is an existing-user fix: people who signed up after the release
    // started with the corrected connection flow and do not need a notice.
    notifyExistingUsersOnly: true,
    noticeEligibleAccountCreatedBefore: "2026-09-11T00:00:00.000Z",
    publishedAt: "2026-09-11T00:00:00.000Z",
    releasedOn: "2026-09-11",
    releasedOnLabel: "September 11, 2026",
    title: "Instagram account connection fixed",
    summary: "You can connect your Instagram account again.",
    details:
      "We corrected an issue that stopped some people from completing the Instagram account connection flow.",
    highlights: [
      "Connect your Instagram account from Settings → Connected accounts.",
      "The connection flow now returns you to Vidmake after you approve access.",
    ],
  },
];

export const LATEST_PRODUCT_UPDATE = PRODUCT_UPDATES[0];

export function shouldShowProductUpdateNotice(
  update: ProductUpdate,
  accountCreatedAt: string | null,
) {
  if (!update.notifyExistingUsersOnly) {
    return true;
  }

  if (!accountCreatedAt || !update.noticeEligibleAccountCreatedBefore) {
    return false;
  }

  const accountCreatedAtMs = Date.parse(accountCreatedAt);
  const cutoffMs = Date.parse(update.noticeEligibleAccountCreatedBefore);

  return (
    Number.isFinite(accountCreatedAtMs) &&
    Number.isFinite(cutoffMs) &&
    accountCreatedAtMs < cutoffMs
  );
}
