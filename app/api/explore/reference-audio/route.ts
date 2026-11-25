import { handleExploreReferenceAudio } from "@/lib/explore/reference-paired-audio-api";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(request: Request) {
  return handleExploreReferenceAudio(request);
}
