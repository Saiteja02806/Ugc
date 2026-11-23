import { notFound } from "next/navigation";
import { AnalyticsDayDialogPreview } from "./preview";

/** Development-only scroll check for the analytics day dialogs. Never served in production. */
export default function Page() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <AnalyticsDayDialogPreview />;
}
