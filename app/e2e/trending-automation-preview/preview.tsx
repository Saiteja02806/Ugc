"use client";

import { useEffect, useRef, useState } from "react";

import { TrendingSlideshowAutomationWorkspace } from "@/components/trending/trending-slideshow-automation-workspace";
import { EDIT_RENDER_E2E_TOKEN_STORAGE_KEY } from "@/lib/firebase/auth";
import {
  createDefaultAutomationConfig,
  type TrendingSlideshowAutomationRecord,
} from "@/lib/trending/slideshow-automation-contract";
import type { SlideshowAutomationWorkspaceState } from "@/lib/trending/slideshow-automation-service";

const E2E_OWNER = "edit-render-e2e";
const TIMEZONE = "Asia/Kolkata";

function buildPreviewState(): SlideshowAutomationWorkspaceState {
  const config = createDefaultAutomationConfig({
    dailyAllowance: 4,
    timezone: TIMEZONE,
  });
  const automation: TrendingSlideshowAutomationRecord = {
    activatedAt: null,
    attentionMessage: null,
    attentionReason: null,
    config,
    pausedAt: null,
    revision: 3,
    rotationCursor: 0,
    status: "draft",
    updatedAt: new Date(0).toISOString(),
    userId: E2E_OWNER,
  };

  return {
    automation,
    // A real collection row so the appearance step can be opened and read.
    collections: [
      {
        assets: [],
        id: "3f0c1a52-2a3b-4c1e-9d55-000000000001",
        name: "Studio backgrounds",
        usableCount: 0,
      },
    ],
    dailyAllowance: 4,
    planDisplayName: "Growth",
    savedCaptions: [],
    savedStyles: [],
    slots: [],
  };
}

export function TrendingAutomationPreview() {
  const [ready, setReady] = useState(false);
  const original = useRef<typeof window.fetch>(null);

  useEffect(() => {
    window.localStorage.setItem(EDIT_RENDER_E2E_TOKEN_STORAGE_KEY, E2E_OWNER);
    const state = buildPreviewState();
    const respond = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        headers: { "Content-Type": "application/json" },
        status,
      });

    original.current = window.fetch;
    window.fetch = async (input, init) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof Request
            ? input.url
            : String(input);
      if (url.includes("/api/trending/slideshow-automation")) {
        if ((init?.method ?? "GET").toUpperCase() === "GET") {
          return respond({ ok: true, state });
        }
        // Draft saves, pause and activation acknowledge without any provider,
        // storage or schedule side effect.
        return respond({ ok: true, state });
      }
      return original.current!.call(window, input, init);
    };
    setReady(true);
    return () => {
      if (original.current) window.fetch = original.current;
      window.localStorage.removeItem(EDIT_RENDER_E2E_TOKEN_STORAGE_KEY);
    };
  }, []);

  if (!ready) return null;

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <TrendingSlideshowAutomationWorkspace
        open
        userId={E2E_OWNER}
        onClose={() => undefined}
      />
    </div>
  );
}
