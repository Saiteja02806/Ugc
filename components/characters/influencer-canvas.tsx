"use client";

import { LoadingIndicator } from "@/components/ui/loading-indicator";
import Image from "next/image";
import { Bookmark, LayoutGrid } from "lucide-react";
import type {
  InfluencerSelectionState,
  InfluencerTrait,
} from "@/lib/characters/influencer-registry";
import { STUDIO_HERO_FAN_CARDS } from "@/lib/characters/studio-showcase";
import type { CharacterJobStatusResponse } from "@/lib/characters/types";
import { ImageDownloadButton } from "./image-download-button";
import styles from "./influencer-studio.module.css";

interface InfluencerCanvasProps {
  userId: string | null;
  selection?: InfluencerSelectionState;
  activeJobs: CharacterJobStatusResponse["job"][];
  isGenerating: boolean;
  onSaveCharacter: (jobId: string) => void;
  onCreateCharacterSheet?: (job: CharacterJobStatusResponse["job"]) => void;
  savingJobId: string | null;
  onReturnToSession?: () => void;
  savedCharacterIds?: Set<string>;
  customCharacters?: InfluencerTrait[];
}

export function InfluencerCanvas({
  userId,
  activeJobs,
  isGenerating,
  onSaveCharacter,
  onCreateCharacterSheet,
  savingJobId,
  onReturnToSession,
  savedCharacterIds = new Set(),
}: InfluencerCanvasProps) {
  const completedJobs = activeJobs.filter(
    (job) => job.isTerminal && job.output?.url
  );
  const failedJobs = activeJobs.filter(
    (job) => job.isTerminal && !job.output?.url
  );

  return (
    <main className={styles.canvasContainer}>
      {onReturnToSession ? (
        <div className={styles.canvasTopNav}>
          <button type="button" className={styles.canvasTab} onClick={onReturnToSession}>
            Back to session
          </button>
        </div>
      ) : null}

      {/* Generating State */}
      {isGenerating && (
        <div className={styles.generatingState}>
          <LoadingIndicator className="size-16 text-zinc-100" />
          <div className={styles.generatingText}>Creating your AI influencer...</div>
          <div className={styles.generatingSubtext}>
            Rendering natural skin detail, lighting, and portrait composition
          </div>
        </div>
      )}

      {/* Generated Candidates Results */}
      {!isGenerating && failedJobs.length > 0 && (
        <p className={styles.candidateError} role="alert">{failedJobs[0].error || "The portrait could not be generated."}</p>
      )}

      {!isGenerating && completedJobs.length > 0 && (
        <div className={styles.resultsGrid}>
          {completedJobs.map((job) => {
            const isSaved = savedCharacterIds.has(job.output!.mediaAssetId) || savedCharacterIds.has(job.id);
            const isSaving = savingJobId === job.id;
            const isLandscapeSheet =
              job.output!.ratio === "16:9" ||
              ((job.output!.width ?? 0) > 0 &&
                (job.output!.height ?? 0) > 0 &&
                (job.output!.width ?? 0) > (job.output!.height ?? 0));

            return (
              <div
                key={job.id}
                className={
                  isLandscapeSheet
                    ? `${styles.candidateResultCard} ${styles.candidateResultCardWide}`
                    : styles.candidateResultCard
                }
              >
                <div
                  className={
                    isLandscapeSheet
                      ? `${styles.candidateImageFrame} ${styles.candidateImageFrameWide}`
                      : styles.candidateImageFrame
                  }
                >
                  <Image
                    src={job.output!.url}
                    alt={isLandscapeSheet ? "Generated AI Character Sheet" : "Generated AI Influencer"}
                    fill
                    sizes={isLandscapeSheet ? "(max-width: 768px) 100vw, 960px" : "(max-width: 768px) 100vw, 360px"}
                    className={
                      isLandscapeSheet
                        ? `${styles.candidateImage} ${styles.candidateImageContain}`
                        : styles.candidateImage
                    }
                    unoptimized
                  />
                </div>

                <div className={styles.candidateActions}>
                  <button
                    type="button"
                    className={styles.actionButtonPrimary}
                    onClick={() => onSaveCharacter(job.id)}
                    disabled={isSaved || isSaving}
                  >
                    <Bookmark className="w-4 h-4 fill-current" />
                    {isSaved ? "Saved to Influencers" : isSaving ? "Saving..." : "Save to My Influencers"}
                  </button>
                  <ImageDownloadButton
                    assetId={job.output!.mediaAssetId}
                    userId={userId}
                    name="AI Influencer"
                    label="Download"
                    className={styles.actionButtonSecondary}
                  />
                  {onCreateCharacterSheet ? (
                    <button
                      type="button"
                      className={styles.actionButtonSecondary}
                      data-make-character-sheet
                      onClick={() => onCreateCharacterSheet(job)}
                    >
                      <LayoutGrid className="w-4 h-4" aria-hidden="true" />
                      Character sheet
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Empty Hero State (Before Generation) */}
      {!isGenerating && completedJobs.length === 0 && failedJobs.length === 0 && (
        <div className={styles.heroStudioStage}>
          <div className={styles.heroFanDeck} aria-label="Featured AI influencers">
            {STUDIO_HERO_FAN_CARDS.map((card, index) => (
              <div
                key={card.id}
                className={`${styles.heroFanCard} ${styles[`heroFanCardSlot${index}`] ?? ""}`}
              >
                <Image
                  src={card.url}
                  alt={card.title}
                  fill
                  sizes="220px"
                  className={styles.heroFanCardImage}
                  unoptimized
                />
              </div>
            ))}
          </div>

          <h2 className={styles.heroTitle}>
            YOUR INFLUENCER,
            <br />
            YOUR VIRAL HIT
          </h2>
          <p className={styles.heroSubtitle}>
            Describe your AI influencer on the left and tap Generate. Save any portrait to My
            Influencers, or optionally create a multi-angle character sheet.
          </p>
        </div>
      )}
    </main>
  );
}
