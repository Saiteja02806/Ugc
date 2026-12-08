import type { Metadata } from "next";

import {
  SeoLandingPage,
  seoPageContent,
} from "@/components/marketing/seo-landing-page";

const content = seoPageContent.video;

export const metadata: Metadata = {
  title: "AI UGC Video Generator for Mobile Apps & Digital Products",
  description:
    "Create creator-style AI UGC hooks, talking cutout explainers, and iPhone/Android app-screen cutaways for TikTok, Reels, and Shorts — plus SaaS and web apps. Review each result in Vidmake.",
  alternates: { canonical: content.canonicalPath },
  openGraph: {
    title: "AI UGC Video Generator for Mobile Apps & Digital Products | Vidmake",
    description:
      "Create creator-style AI UGC hooks, talking cutout explainers, and iPhone/Android app-screen cutaways for TikTok, Reels, and Shorts — plus SaaS and web apps.",
    url: content.canonicalPath,
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "AI UGC Video Generator for Mobile Apps & Digital Products | Vidmake",
    description:
      "Create creator-style AI UGC hooks, talking cutout explainers, and iPhone/Android app-screen cutaways for TikTok, Reels, and Shorts — plus SaaS and web apps.",
  },
};

export default function AiUgcVideoGeneratorPage() {
  return <SeoLandingPage content={content} />;
}
