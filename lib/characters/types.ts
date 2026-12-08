import type { z } from "zod";
import type { BackgroundJobStatus } from "@/lib/jobs/background-jobs";
import type { CharacterGenderSchema, CharacterImageCountSchema, CharacterImageModelSchema } from "./schema";
import type { CharacterPromptPresentation } from "./prompt-skills";

export type { CharacterGenerateRequest, CharacterSpec, InfluencerSelection } from "./schema";
export type CharacterGender = z.infer<typeof CharacterGenderSchema>;
export type CharacterImageModel = z.infer<typeof CharacterImageModelSchema>;
export type CharacterImageCount = z.infer<typeof CharacterImageCountSchema>;

export type CharacterJobReceipt = { jobId: string; generationId: string };
export type CharacterHistoryImage = CharacterJobReceipt & CharacterPromptPresentation & {
  mediaAssetId: string;
  url: string;
  prompt: string | null;
  model: CharacterImageModel;
  createdAt: string;
  saved: boolean;
  width?: number | null;
  height?: number | null;
  ratio?: string | null;
};
export type CharacterHistoryPage = { ok: true; images: CharacterHistoryImage[]; nextCursor: string | null };
export type CharacterGenerationResponse = {
  ok: true;
  jobs: CharacterJobReceipt[];
  requestedCount: CharacterImageCount;
  partial: false;
  message: string;
};

export type CharacterGenerationAccess = {
  isPaid: boolean;
  canGenerate: boolean;
  freeGenerationAvailable: boolean;
  requestedCount: 1 | 3;
  imageCreditCost: number;
  affordableImageCount: number;
  creditsRequired: number;
  creditsRemaining: number;
  message: string | null;
};

export type CharacterJobStatusResponse = {
  ok: true;
  job: CharacterPromptPresentation & {
    id: string;
    model?: CharacterImageModel;
    prompt?: string | null;
    batchId?: string | null;
    status: BackgroundJobStatus;
    isTerminal: boolean;
    error: string | null;
    retryable?: boolean;
    output: null | {
      url: string;
      mediaAssetId: string;
      generationId: string;
      width: number | null;
      height: number | null;
      ratio: string | null;
    };
  };
};
