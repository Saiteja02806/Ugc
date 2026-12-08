"use client";

import { useEffect } from "react";
import Link from "next/link";

import "./globals.css";

const globalErrorThemeScript = `(() => {
  document.documentElement.classList.add("dark");
  document.documentElement.dataset.theme = "dark";
  document.documentElement.style.colorScheme = "dark";
})();`;

export default function GlobalError({
  error,
  reset,
  retry,
}: {
  error: Error & { digest?: string };
  reset?: () => void;
  retry?: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <title>Something went wrong | Vidmake</title>
        <script
          id="ugc-pilot-global-error-theme"
          dangerouslySetInnerHTML={{ __html: globalErrorThemeScript }}
        />
      </head>
      <body className="instagram-theme flex min-h-dvh items-center justify-center bg-background px-5 py-12 font-sans text-foreground">
        <main className="w-full max-w-lg rounded-[var(--radius-modal)] border border-border bg-card p-7 text-center shadow-floating sm:p-10">
          <img src="/brand/vidmake-mark.png" alt="" width={44} height={48} className="mx-auto mb-5 h-12 w-auto" />
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-error">
            Vidmake needs a refresh
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-[-0.035em] text-foreground-strong sm:text-4xl">
            The application could not load.
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-muted sm:text-base">
            Nothing was published. Retry the application, or return home and
            start again.
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                if (typeof retry === "function") retry();
                else if (typeof reset === "function") reset();
                else window.location.reload();
              }}
              className="inline-flex h-11 items-center justify-center rounded-control bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              Try again
            </button>
            <Link
              href="/"
              className="inline-flex h-11 items-center justify-center rounded-control border border-border-strong bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-card-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              Back to home
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
