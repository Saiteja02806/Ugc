import { notFound } from "next/navigation";

import { TrendingAutomationPreview } from "./preview";

/**
 * Development-only route that mounts the real Trending automation workspace
 * with an isolated, non-spending adapter. Never served in production.
 */
export default function TrendingAutomationPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <TrendingAutomationPreview />;
}
