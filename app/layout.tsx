import type { Metadata } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import { Suspense } from "react";

import { GoogleAuthRedirectHandler } from "@/components/auth/google-auth-redirect-handler";
import { AuthProvider } from "@/contexts/auth-context";
import { JobQueryProvider } from "@/components/providers/job-query-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { WorkspaceRouteBoundary } from "@/components/layout/workspace-route-boundary";
import { DomainMoveNotice } from "@/components/marketing/domain-move-notice";
import {
  THEME_BACKGROUND_COLORS,
  THEME_STORAGE_KEY,
} from "@/lib/theme";

import "./globals.css";

const brandSerif = localFont({
  src: "../public/subtitle-fonts/serif/InstrumentSerif-Regular.ttf",
  display: "swap",
  variable: "--font-brand-serif",
  preload: false,
  weight: "400",
});

const geistSans = localFont({
  src: [
    {
      path: "../node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2",
      style: "normal",
      weight: "100 900",
    },
  ],
  display: "swap",
  variable: "--font-geist-sans",
  declarations: [{ prop: "font-family", value: "geistSans" }],
  // The deployed CSS currently references this face with an older next/font
  // deployment query, so the preload cannot be reused and the browser fetches
  // the same font twice. The CSS still loads the face. Restore preload after a
  // clean deployment proves the preload and CSS URLs share one ?dpl value.
  preload: false,
});

// Register italic in the same family, but let actual italic text request it.
// next/font's preload option applies to an entire call, not individual sources.
const geistSansItalic = localFont({
  src: "../node_modules/geist/dist/fonts/geist-sans/Geist-Italic[wght].woff2",
  style: "italic",
  weight: "100 900",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "font-family", value: "geistSans" }],
  variable: "--font-geist-sans-italic",
});

// Keep the original workspace faces/variables available, but request them only
// when rendered text needs them. Public routes preload just the primary sans.
const geistMono = localFont({
  src: "../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2",
  display: "swap",
  variable: "--font-geist-mono",
  preload: false,
});

// The worker registers this exact static face before rasterizing overlays.
// Loading the matching browser asset keeps preview glyph metrics stable across
// hydration and avoids the bare-family fallback that previously rendered serif.
const geistEditOverlay = localFont({
  src: "../node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.woff2",
  display: "swap",
  variable: "--font-edit-overlay",
  preload: false,
  weight: "600",
});

const interWallText = localFont({
  src: "../node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2",
  display: "swap",
  variable: "--font-wall-text-inter",
  preload: false,
  weight: "400",
});

const arialRegularWallText = localFont({
  src: "../lib/trending/fonts/arial-regular.ttf",
  adjustFontFallback: false,
  display: "swap",
  variable: "--font-wall-text-arial-regular",
  preload: false,
  weight: "400",
});

const avenirNextDemiBoldWallText = localFont({
  src: "../lib/trending/fonts/avenir-next-demi-bold.ttf",
  adjustFontFallback: false,
  display: "swap",
  variable: "--font-wall-text-avenir-next",
  preload: false,
  weight: "600",
});

const arialWallText = localFont({
  src: "../lib/trending/fonts/arial-bold.ttf",
  adjustFontFallback: false,
  display: "swap",
  variable: "--font-wall-text-arial",
  preload: false,
  // Retained for persisted V3 metadata.
  weight: "500",
});

const arialBoldWallText = localFont({
  src: "../lib/trending/fonts/arial-bold.ttf",
  adjustFontFallback: false,
  display: "swap",
  variable: "--font-wall-text-arial-bold",
  preload: false,
  weight: "700",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://vidmake.io"),
  applicationName: "Vidmake",
  title: {
    default: "Vidmake — AI UGC Video Studio for Mobile Apps",
    template: "%s | Vidmake",
  },
  description:
    "Create AI UGC videos, cutout explainers, creator hooks with iPhone & Android app-screen cutaways, and TikTok/Instagram slideshows for mobile apps — plus SaaS and web apps.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Vidmake",
    title: "Vidmake — AI UGC Video Studio for Mobile Apps",
    description:
      "Create AI UGC videos, cutout explainers, creator hooks with iPhone & Android app-screen cutaways, and TikTok/Instagram slideshows for mobile apps — plus SaaS and web apps.",
    url: "https://vidmake.io/",
  },
  twitter: {
    card: "summary_large_image",
    title: "Vidmake — AI UGC Video Studio for Mobile Apps",
    description:
      "Create AI UGC videos, cutout explainers, creator hooks with iPhone & Android app-screen cutaways, and TikTok/Instagram slideshows for mobile apps — plus SaaS and web apps.",
  },
  verification: {
    google: "X8wAlsUNDn-IxZoXdj-k5R1WhTKxO8Eb1GEJKzzFyvM",
  },
};

const RETIRED_GLOBAL_CONTENT_STORAGE_KEYS = [
  "ugc-studio.carousel-library.v1",
  "ugc-studio.schedule-drafts.v1",
  "ugc-studio.editable-videos.v1",
] as const;

const retiredContentStorageCleanupScript = `(() => {
  try {
    for (const key of ${JSON.stringify(RETIRED_GLOBAL_CONTENT_STORAGE_KEYS)}) {
      window.localStorage.removeItem(key);
    }
  } catch {}
})();`;

const themeInitializationScript = `(() => {
  const themeBackgroundColors = ${JSON.stringify(THEME_BACKGROUND_COLORS)};

  try {
    const savedTheme = window.localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});
    const theme = savedTheme === "light" ? "light" : "dark";
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    root.style.backgroundColor = themeBackgroundColors[theme];
  } catch {
    const root = document.documentElement;
    root.classList.add("dark");
    root.dataset.theme = "dark";
    root.style.colorScheme = "dark";
    root.style.backgroundColor = themeBackgroundColors.dark;
  }
})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistSansItalic.variable} ${brandSerif.variable} ${geistMono.variable} ${geistEditOverlay.variable} ${interWallText.variable} ${arialRegularWallText.variable} ${arialWallText.variable} ${arialBoldWallText.variable} ${avenirNextDemiBoldWallText.variable} h-full dark`}
      data-theme="dark"
      style={{
        backgroundColor: THEME_BACKGROUND_COLORS.dark,
        colorScheme: "dark",
      }}
      suppressHydrationWarning
    >
      <body
        className={`${geistSans.className} min-h-full bg-background text-foreground antialiased`}
      >
        <Script
          id="ugc-pilot-theme"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: themeInitializationScript }}
        />
        <Script
          id="ugc-pilot-retired-content-storage-cleanup"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: retiredContentStorageCleanupScript,
          }}
        />
        <Suspense fallback={null}>
          <DomainMoveNotice />
        </Suspense>
        <ThemeProvider>
          <AuthProvider>
            <JobQueryProvider>
              <GoogleAuthRedirectHandler />
              <WorkspaceRouteBoundary>{children}</WorkspaceRouteBoundary>
            </JobQueryProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
