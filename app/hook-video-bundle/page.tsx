import type { Metadata } from "next";
import { HookVideoBundle } from "@/components/marketing/hook-video-bundle";

export const metadata: Metadata = {
  title: "Hook Video Library — Batch 2 · 200 Reaction Clips (8 Creators + Other)",
  description: "Browse 200 silent UGC reaction clips grouped into 8 consistent creator folders plus 68 standalone clips in Other. Preview every clip, download individual clips, or grab the full ZIP — no signup.",
  alternates: { canonical: "/hook-video-bundle" },
  robots: { index: false, follow: true },
};
export default function HookVideoBundlePage() { return <HookVideoBundle />; }
