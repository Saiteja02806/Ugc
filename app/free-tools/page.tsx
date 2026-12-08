import type { Metadata } from "next";
import { HookVideoBundle } from "@/components/marketing/hook-video-bundle";
import { JsonLd } from "@/components/marketing/json-ld";
import { publicOrigin } from "@/lib/marketing/public-origin";

const description =
  "Browse 200 silent UGC reaction clips grouped into 8 consistent creator folders plus 68 standalone clips in Other. Preview every clip, download individual clips, or grab the full ZIP — no signup.";

export const metadata: Metadata = {
  title: "Free Hook Video Bundle — Batch 2 · 200 Reaction Clips",
  description,
  alternates: { canonical: "/free-tools" },
  openGraph: { title: "Free Hook Video Bundle | Vidmake", description, url: "/free-tools", type: "website" },
  twitter: { card: "summary_large_image", title: "Free Hook Video Bundle | Vidmake", description },
};

export default function FreeToolsPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Free Hook Video Bundle — Batch 2 · 200 Reaction Clips",
          description,
          url: `${publicOrigin}/free-tools`,
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: 1,
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Hook Video Bundle", url: `${publicOrigin}/free-tools` },
            ],
          },
        }}
      />
      <HookVideoBundle />
    </>
  );
}
