import { assertProviderOperationCanContinue, ProviderRequestNotSubmittedError } from "./generation-provider.js";
import { DEFAULT_HOOK_VIDEO_PROVIDER, type HookVideoProvider } from "./ugc-video-prompt.js";

export function resolveHookVideoProvider(input: {
  model?: "seedance_2_5" | "google_omni" | "kling_3_0" | "kling_4_0" | "kling_motion_control" | "heygen_avatar_6" | "magi_2" | "wan_3_0" | "flux_3";
  provider?: HookVideoProvider;
}, legacyOperation: { provider_operation_id: string | null; status: string } | null) {
  if (input.model === "heygen_avatar_6") {
    if (input.provider && input.provider !== "heygen" && input.provider !== "openrouter") {
      throw new ProviderRequestNotSubmittedError("Avatar 6 video generation requires the HeyGen or OpenRouter provider.");
    }
    return (input.provider ?? "heygen") as "heygen" | "openrouter";
  }
  if (input.provider === "heygen") {
    throw new ProviderRequestNotSubmittedError("Direct HeyGen video generation is only supported for Avatar 6.");
  }
  if (input.provider === "reapi") {
    if (input.model !== "seedance_2_5" && input.model !== "wan_3_0" && input.model !== "google_omni" && input.model !== "kling_3_0" && input.model !== "kling_4_0" && input.model !== "kling_motion_control" && input.model !== "flux_3" && input.model !== "magi_2") {
      throw new ProviderRequestNotSubmittedError("ReAPI video generation requires MAGI-2, Omni Flash, Kling, Seedance 2.5, WAN 3.0, or FLUX 3.");
    }
    // Newly admitted ReAPI jobs must never migrate an existing paid operation.
    if (legacyOperation) {
      assertProviderOperationCanContinue({ operation: legacyOperation, shouldSubmit: false });
      return "higgsfield" as const;
    }
    return "reapi" as const;
  }
  if (input.model === "magi_2") return "reapi" as const;
  if (input.model === "kling_3_0") return "runway" as const;
  if (input.model === "wan_3_0") {
    if (input.provider && input.provider !== "openrouter" && input.provider !== "runway") {
      throw new ProviderRequestNotSubmittedError("The selected WAN 3.0 generation route is unavailable.");
    }
    // New requests are explicitly frozen to ReAPI at admission. Older jobs
    // retain their recorded route so recovery cannot create a second job.
    return input.provider ?? "openrouter" as const;
  }
  if (legacyOperation) {
    // A paid or uncertain legacy operation cannot become a fresh Runway task.
    assertProviderOperationCanContinue({ operation: legacyOperation, shouldSubmit: false });
    return "higgsfield" as const;
  }
  if (input.provider === "openrouter") {
    if (input.model !== "seedance_2_5" && input.model !== "google_omni") {
      throw new ProviderRequestNotSubmittedError("Choose Seedance 2.5 or Omni for this OpenRouter video route.");
    }
    return "openrouter" as const;
  }
  if (input.model === "seedance_2_5") return "runway" as const;
  if (input.model === "google_omni") return "gemini" as const;
  if (input.provider === "higgsfield") {
    throw new ProviderRequestNotSubmittedError("Higgsfield no longer accepts new generations. Select Runway Seedance 2.5.");
  }
  return input.provider ?? DEFAULT_HOOK_VIDEO_PROVIDER;
}
