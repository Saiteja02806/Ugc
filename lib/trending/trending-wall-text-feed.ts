import "server-only";
import { assertAutomaticTrendingGenerationEnabled } from "@/lib/carousel/generation-hold";
import { assertTrendingFormatGenerationEnabled } from "./format-policy";

import { createHash, randomUUID } from "node:crypto";

import type { BusinessProfileRecord } from "@/lib/business-profiles/db";
import { listMediaAssets } from "@/lib/media/media-storage";
import {
  createAuthoritativeWallTextContent,
  deriveWallTextSpatialBudget,
} from "@/lib/trending/wall-layout-engine";
import { getBackfillWallTextFormatId } from "@/lib/trending/wall-formats";
import { WALL_TEXT_PROMPT_VERSION } from "@/lib/trending/wall-prompt";
import {
  buildWallTextFactGroundingAssignments,
  parseWallTextFactGrounding,
  selectWallTextGroundingFact,
  serializeWallTextFactGrounding,
} from "@/lib/trending/wall-text-grounding";
import {
  generateBusinessTrendingWallTextIdeas,
  getTrendingWallTextModelName,
  WallTextCandidateRepairExhaustedError,
} from "@/lib/trending/generate-trending-wall-text-ideas";
import {
  areTrendingWallTextCreativesCurrent,
  claimWallTextGenerationChunk,
  ensureWallTextOverlayAssetsForMediaAssets,
  ensureTrendingWallTextAssignments,
  getWallTextGenerationReservation,
  getWallTextPrivateCreativeContexts,
  isTrendingWallTextCreativeCurrent,
  listActiveWallTextInstagramReelTemplates,
  listActiveTrendingWallTextIdeas,
  listUsedWallTextBackgroundAssetIds,
  listTrendingWallTextCreatives,
  listUnassignedWallTextCreatives,
  listWallTextDuplicateSignatures,
  listWallTextOverlayAssetsByIds,
  listWallTextOverlayAssetsForMediaAssetIds,
  listReservedWallTextBackgroundAssetIds,
  listWallTextVideoAssetInventory,
  needsTrendingWallTextCreativeRefresh,
  parseWallTextContent,
  parseWallTextLayout,
  publishTrendingWallTextAssignments,
  recordWallTextFailureDiagnostic,
  recordWallTextGenerationChunkFailure,
  replaceTrendingWallTextCreativeCopy,
  reserveWallTextGenerationBatch,
  saveWallTextGenerationCandidate,
  terminalizeWallTextStaleLayoutFailures,
  updateWallTextGenerationAssignmentGrounding,
  type WallTextCreativeRow,
} from "@/lib/trending/wall-text-db";
import {
  WALL_TEXT_FREEFORM_FORMAT_LIBRARY_VERSION,
  WALL_TEXT_FREEFORM_SELECTOR_VERSION,
  WALL_TEXT_GENERATOR_VERSION,
} from "@/lib/trending/wall-text-types";
import {
  classifyWallTextGenerationFailure,
  getWallTextFailurePrivateMessage,
  isWallTextRenderFitFailure,
  markWallTextFailureDiagnosticRecorded,
  WALL_TEXT_RENDER_FIT_REJECTED,
} from "@/lib/trending/wall-text-generation-failure";
import {
  createUnavailableTrendingFeedProvider,
  createWallTextTrendingFeedProvider,
  type TrendingFeedProviderResult,
  type TrendingWallTextFeedItem,
  type TrendingWallTextSourceRecord,
} from "@/lib/trending/feed-items";
import {
  createWallTextLayout,
  selectTrendingWallTextCandidates,
} from "@/lib/trending/wall-text-feed-logic";
import { getWallTextPreviewTitle } from "@/lib/trending/wall-text-text-logic";
import {
  applyWallTextRenderFit,
  validateWallTextRenderFit,
} from "@/lib/trending/wall-text-render-validation";
import { resolveTrendingVideoSource } from "@/lib/trending/video-source-selection";
import { enqueueTrendingWallTextJob } from "@/lib/trending/wall-text-jobs";
import { selectFreshThenRecycledWallTextGenerationSources } from "@/lib/trending/wall-text-source-selector";

const DEFAULT_WALL_TEXT_ACTIVE_TARGET = 6;

export async function enqueueTrendingWallTextRefill(
  profile: BusinessProfileRecord,
  options: {
    dailyFeedId?: string;
    recoveryKey?: string | null;
    refillKey?: string | null;
    targetActive?: number;
  } = {},
) {
  assertTrendingFormatGenerationEnabled("wall_text");
  assertAutomaticTrendingGenerationEnabled(profile.userId);
  const targetActive = Math.max(
    Math.trunc(options.targetActive ?? DEFAULT_WALL_TEXT_ACTIVE_TARGET),
    1,
  );
  const source = await resolveTrendingVideoSource({
    format: "wall_text",
    userId: profile.userId,
  });
  const selectedInventory = source.selection
    ? await listWallTextOverlayAssetsForMediaAssetIds({
        mediaAssetIds: source.assets.map((asset) => asset.id),
        userId: profile.userId,
      })
    : null;
  const backgroundAssetIds = selectedInventory?.map((asset) => asset.id);
  const [active, existing, fullInventory, instagramTemplates] = await Promise.all([
    listActiveTrendingWallTextIdeas({
      backgroundAssetIds,
      businessProfileId: profile.id,
      businessProfileVersion: profile.profileVersion,
      userId: profile.userId,
    }),
    listTrendingWallTextCreatives({
      backgroundAssetIds,
      businessProfileId: profile.id,
      businessProfileVersion: profile.profileVersion,
      userId: profile.userId,
    }),
    selectedInventory
      ? Promise.resolve(selectedInventory)
      : listWallTextVideoAssetInventory(),
    source.selection
      ? Promise.resolve([])
      : listActiveWallTextInstagramReelTemplates(),
  ]);

  if (active.length >= targetActive) {
    return {
      activeCount: active.length,
      status: "ready" as const,
    };
  }

  const usedBackgroundAssetIds = new Set(
    existing.map((creative) => creative.overlay_media_asset_id),
  );
  const hasUnusedBackground =
    fullInventory.some((asset) => !usedBackgroundAssetIds.has(asset.id)) ||
    instagramTemplates.some(
      (template) => !usedBackgroundAssetIds.has(template.asset.id),
    );

  const needsTypographyRefresh = existing.some(
    needsTrendingWallTextCreativeRefresh,
  );
  const job = await enqueueTrendingWallTextJob({
    dailyFeedId: options.dailyFeedId,
    businessProfileId: profile.id,
    businessProfileVersion: profile.profileVersion,
    profile,
    ...(needsTypographyRefresh ? {} : { refillKey: options.refillKey ?? String(existing.length) }),
    recoveryKey: options.recoveryKey,
    requestedCount: Math.max(targetActive - active.length, 1),
    userId: profile.userId,
  });

  if (!job) return { activeCount: active.length, status: "ready" as const };

  return {
    activeCount: active.length,
    jobId: job.id,
    rotatedLibrary: !hasUnusedBackground,
    status:
      job.status === "completed"
        ? ("ready" as const)
        : job.status === "failed"
          ? ("failed" as const)
          : ("scheduled" as const),
  };
}

export async function prepareTrendingWallTextIdeas(
  profile: BusinessProfileRecord,
  options: {
    earlyPlanId?: string | null;
    dailyFeedId?: string | null;
    mode?: "initial" | "refill";
    recoveryIteration?: number | null;
    recoveryKey?: string | null;
    requestedCount?: number;
    requestKey?: string;
  } = {},
) {
  assertTrendingFormatGenerationEnabled("wall_text");
  assertAutomaticTrendingGenerationEnabled(profile.userId);
  let mode = options.mode ?? "initial";
  const requestedCount = Math.min(
    Math.max(Math.trunc(options.requestedCount ?? DEFAULT_WALL_TEXT_ACTIVE_TARGET), 1),
    50,
  );
  const existingReservation = options.requestKey
    ? await getWallTextGenerationReservation({
        requestKey: options.requestKey,
        userId: profile.userId,
      })
    : null;
  if (existingReservation) {
    if (
      existingReservation.batch.business_profile_id !== profile.id ||
      existingReservation.batch.business_profile_version !== profile.profileVersion ||
      existingReservation.batch.requested_count !== requestedCount
    ) {
      throw new TrendingWallTextPreparationError(
        "This Wall-of-text request no longer matches the current Business Profile.",
        409,
      );
    }
    const historicalSignatures = await listWallTextDuplicateSignatures({
      businessProfileId: profile.id,
      userId: profile.userId,
    });
    return completeReservedWallTextGeneration({
      historicalSignatures,
      profile,
      requestKey: options.requestKey!,
      reservation: existingReservation,
    });
  }
  const source = await resolveTrendingVideoSource({
    format: "wall_text",
    userId: profile.userId,
  });
  const selectedInventory = source.selection
    ? await ensureWallTextOverlayAssetsForMediaAssets({
        assets: source.assets,
        userId: profile.userId,
      })
    : null;
  const selectedBackgroundAssetIds = selectedInventory?.map(
    (asset) => asset.id,
  );
  const existing = await listTrendingWallTextCreatives({
    backgroundAssetIds: selectedBackgroundAssetIds,
    businessProfileId: profile.id,
    businessProfileVersion: profile.profileVersion,
    userId: profile.userId,
  });

  let activeIdeaCount = 0;
  if (mode === "initial" && existing.length > 0) {
    const active = await listActiveTrendingWallTextIdeas({
      backgroundAssetIds: selectedBackgroundAssetIds,
      businessProfileId: profile.id,
      businessProfileVersion: profile.profileVersion,
      userId: profile.userId,
    });
    activeIdeaCount = active.length;

    if (active.length === 0 && areTrendingWallTextCreativesCurrent(existing)) {
      // Assignment upserts intentionally never reactivate rejected creatives.
      // Existing accounts that consumed their first batch therefore need a
      // new batch from unused backgrounds.
      mode = "refill";
    }
  }

  if (
    mode === "initial" &&
    !options.earlyPlanId &&
    !options.dailyFeedId &&
    areTrendingWallTextCreativesCurrent(existing)
  ) {
    const ideas = await ensureTrendingWallTextAssignments({
      businessProfileId: profile.id,
      businessProfileVersion: profile.profileVersion,
      creatives: existing.filter(isTrendingWallTextCreativeCurrent),
      userId: profile.userId,
    });
    return { ideaCount: ideas.length };
  }

  if (
    mode === "initial" &&
    !options.earlyPlanId &&
    !options.dailyFeedId &&
    existing.length > 0
  ) {
    const inventory =
      selectedInventory ?? (await listWallTextVideoAssetInventory());

    const ideas = await backfillExistingTrendingWallTextIdeas(
      profile,
      existing,
      inventory,
      {
        recoveryIteration: options.recoveryIteration,
        recoveryKey: options.recoveryKey,
        requiredCurrentCount: activeIdeaCount + requestedCount,
        requestKey: options.requestKey,
      },
    );
    return { ideaCount: ideas.length };
  }

  const [
    fullInventory,
    usedBackgroundAssetIds,
    activeInstagramTemplates,
    reservedBackgroundAssetIds,
  ] = await Promise.all([
    selectedInventory ?? listWallTextVideoAssetInventory(),
    listUsedWallTextBackgroundAssetIds({ userId: profile.userId }),
    source.selection
      ? Promise.resolve([])
      : listActiveWallTextInstagramReelTemplates(),
    listReservedWallTextBackgroundAssetIds({
      businessProfileId: profile.id,
      businessProfileVersion: profile.profileVersion,
      userId: profile.userId,
    }),
  ]);
  // A reservation is temporary and cannot be shared with another live batch.
  // Completed ideas remain available as the recycle pool once new uploads have
  // been consumed.
  const availableInventory = fullInventory.filter(
    (asset) => !reservedBackgroundAssetIds.has(asset.id),
  );
  const freshUgcpilotCandidates = selectTrendingWallTextCandidates(
    availableInventory.filter(
      (asset) => !usedBackgroundAssetIds.has(asset.id),
    ),
    requestedCount,
  );
  const recycledUgcpilotCandidates = selectTrendingWallTextCandidates(
    availableInventory.filter((asset) => usedBackgroundAssetIds.has(asset.id)),
    requestedCount,
  );
  const availableInstagramTemplates = activeInstagramTemplates.filter(
    (template) => !reservedBackgroundAssetIds.has(template.asset.id),
  );
  const freshInstagramTemplates = availableInstagramTemplates.filter(
    (template) => !usedBackgroundAssetIds.has(template.asset.id),
  );
  const recycledInstagramTemplates = rotateEntries(
    availableInstagramTemplates.filter((template) =>
      usedBackgroundAssetIds.has(template.asset.id),
    ),
    existing.filter((creative) => creative.source_kind === "instagram_reel").length,
  );
  const selectedSources = source.selection
    ? [
        ...freshUgcpilotCandidates,
        ...recycledUgcpilotCandidates,
      ]
        .slice(0, requestedCount)
        .map((candidate) => ({
          kind: "creative_asset" as const,
          value: candidate,
        }))
    : selectFreshThenRecycledWallTextGenerationSources({
        freshInstagramTemplates,
        freshUgcpilotCandidates,
        recycledInstagramTemplates,
        recycledUgcpilotCandidates,
        requestedCount,
      });
  const generationSources = selectedSources.map((selected, candidateIndex) =>
    selected.kind === "instagram_reel"
      ? {
          candidateIndex,
          durationSeconds: selected.value.asset.durationSeconds!,
          entry: selected.value.asset,
          instagramAudioFitMode: selected.value.audioFitMode,
          instagramLockedAudioAssetId: selected.value.lockedAudioAssetId,
          instagramReelTemplateId: selected.value.id,
          instagramReelTemplateVersion: selected.value.templateVersion,
          instagramReferenceText: selected.value.referenceText,
          instagramReferenceTextHash: selected.value.referenceTextHash,
          layout: selected.value.layout,
          sourceKind: "instagram_reel" as const,
          writerFormatId: selected.value.writerFormatId,
        }
      : {
          candidateIndex,
          durationSeconds: selected.value.durationSeconds,
          entry: selected.value.entry,
          layout: selected.value.layout,
          sourceKind:
            selected.kind === "creative_asset"
              ? ("creative_asset" as const)
              : ("ugcpilot" as const),
        },
  );

  if (generationSources.length === 0) {
    throw new TrendingWallTextPreparationError(
      "No active 9:16 Wall-of-text background videos are available yet.",
      409,
    );
  }

  // There is intentionally no minimum fact count. A smaller catalog safely
  // cycles across requested cards, but a *new* business-specific Wall batch
  // cannot honestly be created without a single approved fact. Existing
  // legacy reservations continue through their historical Reviewer path in
  // completeReservedWallTextGeneration below.
  const groundingByCandidateIndex = buildWallTextFactGroundingAssignments({
    analysis: profile.context,
    candidateIndexes: generationSources.map((candidate) => candidate.candidateIndex),
  });
  if (groundingByCandidateIndex.size === 0) {
    throw new TrendingWallTextPreparationError(
      "Business Context needs at least one approved pain, audience, capability, differentiator, or outcome before Wall-of-text can be generated.",
      409,
      "wall_text_business_context_needed",
    );
  }

  const historicalSignatures = await listWallTextDuplicateSignatures({
    businessProfileId: profile.id,
    userId: profile.userId,
  });

  const candidateBudgets = await Promise.all(
    generationSources.map(async (candidate) => {
      const assignment =
        candidate.sourceKind === "instagram_reel"
          ? {
              // This is a source-integrity snapshot for an imported Instagram
              // template only. It is never sent to the Wall writer.
              assignedFormatId: candidate.writerFormatId,
              selectionMode: "instagram_template" as const,
              selectionWeight: 1,
            }
          : {
              assignedFormatId: null,
              selectionMode: "freeform" as const,
              selectionWeight: 1,
            };
      const budget = await deriveWallTextSpatialBudget({
        durationSeconds: candidate.durationSeconds,
        layout: candidate.layout,
      });
      return { assignment, budget, candidate };
    }),
  );
  const requestDescriptor = candidateBudgets.map(({ budget, candidate }) => ({
    assetId: candidate.entry.id,
    instagramReelTemplateId:
      "instagramReelTemplateId" in candidate
        ? candidate.instagramReelTemplateId
        : null,
    instagramReferenceTextHash:
      "instagramReferenceTextHash" in candidate
        ? candidate.instagramReferenceTextHash
        : null,
    instagramReelTemplateVersion:
      "instagramReelTemplateVersion" in candidate
        ? candidate.instagramReelTemplateVersion
        : null,
    maxWords: budget.maxWords,
    sourceKind: candidate.sourceKind,
    // target_words is retained for the reservation RPC, not as a writing goal.
    targetWords: budget.maxWords,
    grounding: groundingByCandidateIndex.get(candidate.candidateIndex) ?? null,
  }));
  const requestHash = createHash("sha256")
    .update(JSON.stringify(requestDescriptor), "utf8")
    .digest("hex");
  const requestKey =
    options.requestKey ??
    [
      "wall-v7",
      profile.profileVersion,
      mode,
      existing.length,
      requestHash.slice(0, 16),
    ].join(":");
  const reservation = await reserveWallTextGenerationBatch({
    assignments: candidateBudgets.map(({ assignment, budget, candidate }) => ({
      assignment,
      durationSeconds: candidate.durationSeconds,
      ...(groundingByCandidateIndex.has(candidate.candidateIndex)
        ? {
            focus: serializeWallTextFactGrounding(
              groundingByCandidateIndex.get(candidate.candidateIndex)!,
            ),
          }
        : {}),
      ...(candidate.sourceKind === "instagram_reel"
        ? {
            instagramAudioFitMode: candidate.instagramAudioFitMode,
            instagramLockedAudioAssetId:
              candidate.instagramLockedAudioAssetId,
            instagramReelTemplateId: candidate.instagramReelTemplateId,
            instagramReelTemplateVersion:
              candidate.instagramReelTemplateVersion,
            instagramReferenceText: candidate.instagramReferenceText,
            instagramReferenceTextHash:
              candidate.instagramReferenceTextHash,
          }
        : {}),
      layout: candidate.layout,
      maxWords: budget.maxWords,
      overlayMediaAssetId: candidate.entry.id,
      sourceKind: candidate.sourceKind,
      targetWords: budget.maxWords,
    })),
    businessProfileId: profile.id,
    businessProfileVersion: profile.profileVersion,
    formatLibraryVersion: WALL_TEXT_FREEFORM_FORMAT_LIBRARY_VERSION,
    generatorVersion: WALL_TEXT_GENERATOR_VERSION,
    promptVersion: WALL_TEXT_PROMPT_VERSION,
    requestHash,
    requestKey,
    selectorVersion: WALL_TEXT_FREEFORM_SELECTOR_VERSION,
    userId: profile.userId,
  });
  try {
    return await completeReservedWallTextGeneration({
      historicalSignatures,
      profile,
      requestKey,
      reservation,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("wall_text_business_profile_changed")
    ) {
      throw new TrendingWallTextPreparationError(
        "Your Business Profile changed while Wall-of-text ideas were being prepared. Refresh and try again.",
        409,
      );
    }

    if (
      error instanceof Error &&
      error.message.includes("wall_text_background_not_ready")
    ) {
      throw new TrendingWallTextPreparationError(
        "A selected Wall-of-text background is no longer available. Try preparing again.",
        409,
      );
    }

    throw error;
  }

}

async function completeReservedWallTextGeneration(params: {
  historicalSignatures: Awaited<ReturnType<typeof listWallTextDuplicateSignatures>>;
  profile: BusinessProfileRecord;
  requestKey: string;
  reservation: NonNullable<
    Awaited<ReturnType<typeof getWallTextGenerationReservation>>
  >;
}) {
  // Recover a save whose publication was interrupted before writing more copy.
  if (params.reservation.assignments.some((assignment) => assignment.status === "completed")) {
    await publishReservedWallTextGeneration(params);
  }
  const unfinished = params.reservation.assignments.filter(
    (assignment) => assignment.status !== "completed",
  );

  // Terminal failures retire their plan items. Check this before loading
  // reserved-only contexts so replays request replacement rather than retrying
  // the same retired idea as an infrastructure failure.
  if (unfinished.some((assignment) => assignment.status === "failed")) {
    throw new WallTextCandidateRepairExhaustedError(
      "A Wall-of-text chunk exhausted its content-repair attempts.",
    );
  }

  if (unfinished.length > 0) {
    let privateContextsByAssignment: Awaited<
      ReturnType<typeof getWallTextPrivateCreativeContexts>
    >;
    try {
      privateContextsByAssignment = await getWallTextPrivateCreativeContexts({
        assignments: unfinished,
        userId: params.profile.userId,
      });
      const assets = await listWallTextOverlayAssetsByIds(
        unfinished.map((assignment) => assignment.overlay_media_asset_id),
      );
      const availableAssetIds = new Set(assets.map((asset) => asset.id));
      if (
        unfinished.some(
          (assignment) =>
            !availableAssetIds.has(assignment.overlay_media_asset_id) ||
            (assignment.source_kind === "instagram_reel" &&
              (!assignment.instagram_reel_template_id ||
                !assignment.instagram_reel_template_version ||
                !assignment.instagram_reference_text ||
                !assignment.instagram_reference_text_hash ||
                !assignment.instagram_locked_audio_asset_id ||
                !assignment.instagram_audio_fit_mode)),
        )
      ) {
        throw new TrendingWallTextPreparationError(
          "A reserved Wall-of-text background is no longer available.",
          409,
        );
      }
    } catch (error) {
      const failure = classifyWallTextGenerationFailure(error, "reservation");
      try {
        await recordWallTextFailureDiagnostic({
          details: failure.diagnostic,
          errorCode: failure.errorCode,
          errorMessage: getWallTextFailurePrivateMessage(error),
          requestKey: params.requestKey,
          retryable: failure.retryable,
          userId: params.profile.userId,
        });
        markWallTextFailureDiagnosticRecorded(error);
      } catch (recordError) {
        console.error("Could not persist private Wall-of-text reservation diagnostic:", recordError);
      }
      throw error;
    }

    const reservedByLocalIndex = new Map(
      unfinished.map((assignment) => [assignment.batch_candidate_index, assignment]),
    );
    const runtimeSignatures = [...params.historicalSignatures];
    const chunks = groupReservedAssignmentsByChunk(unfinished);

    for (const chunk of chunks) {
      const chunkId = chunk[0]!.chunk_id;
      const claimToken = await claimWallTextGenerationChunk({
        chunkId,
        userId: params.profile.userId,
      });
      if (!claimToken) continue;

      try {
        const candidates = await Promise.all(
          chunk.map(async (assignment) => {
            const layout = parseWallTextLayout(assignment.layout_json);
            const privateCreativeContext = privateContextsByAssignment.get(
              assignment.id,
            );
            let grounding = parseWallTextFactGrounding(assignment.focus_json);
            if (!layout) {
              throw new Error("Reserved Wall-of-text placement is invalid.");
            }
            if (!privateCreativeContext) {
              throw new Error(
                "Reserved Wall-of-text content-plan context is unavailable.",
              );
            }
            const selectedFactId =
              privateCreativeContext.planningBrief?.selectedFactId;
            if (grounding && selectedFactId) {
              const selectedGrounding = selectWallTextGroundingFact(
                grounding,
                selectedFactId,
              );
              if (selectedGrounding.assignedFact.id !== grounding.assignedFact.id) {
                await updateWallTextGenerationAssignmentGrounding({
                  assignmentId: assignment.id,
                  batchId: assignment.batch_id,
                  focus: serializeWallTextFactGrounding(selectedGrounding),
                  userId: params.profile.userId,
                });
              }
              grounding = selectedGrounding;
            }
            return {
              candidateIndex: assignment.batch_candidate_index,
              ...(grounding ? { grounding } : {}),
              privateCreativeContext: privateCreativeContext,
              durationSeconds: Number(assignment.duration_seconds),
              layout,
              maxWords: assignment.max_words,
              ...(assignment.instagram_reel_template_id
                ? {
                    referenceText: assignment.instagram_reference_text!,
                  }
                : {}),
              targetWords: assignment.target_words,
            };
          }),
        );
        await generateBusinessTrendingWallTextIdeas({
          business: params.profile.context,
          candidates,
          historicalSignatures: runtimeSignatures,
          onChunkAccepted: async (ideas) => {
            // Save accepted candidates sequentially so 10 concurrent RPCs do not
            // self-contend on the same `wall_text_generation_chunks` FOR UPDATE
            // row lock, while still persisting every healthy sibling before
            // surfacing any individual save/publication error.
            const savedCreatives: WallTextCreativeRow[] = [];
            let firstError: unknown = null;
            for (const idea of ideas) {
              const reserved = reservedByLocalIndex.get(idea.candidateIndex);
              if (!reserved) {
                firstError ??= new Error("Reserved Wall-of-text candidate is missing.");
                continue;
              }
              try {
                const creative = await saveWallTextGenerationCandidate({
                  assignmentId: reserved.id,
                  claimToken,
                  contentHash: idea.duplicateSignature.contentHash,
                  creativeId: randomUUID(),
                  generatorModel: getTrendingWallTextModelName(),
                  layout: idea.layout,
                  normalizedText: idea.duplicateSignature.normalizedText,
                  similaritySignature: idea.duplicateSignature,
                  text: idea.content,
                  userId: params.profile.userId,
                });
                savedCreatives.push(creative);
              } catch (error) {
                firstError ??= error;
              }
            }
            if (savedCreatives.length > 0) {
              try {
                await publishTrendingWallTextAssignments({
                  businessProfileId: params.profile.id,
                  businessProfileVersion: params.profile.profileVersion,
                  creatives: savedCreatives,
                  userId: params.profile.userId,
                });
              } catch (error) {
                firstError ??= error;
              }
            }
            if (firstError !== null) throw firstError;
            runtimeSignatures.push(
              ...ideas.map((idea) => idea.duplicateSignature),
            );
          },
        });
      } catch (error) {
        const failure = classifyWallTextGenerationFailure(error);
        try {
          await recordWallTextFailureDiagnostic({
            details: failure.diagnostic,
            errorCode: failure.errorCode,
            errorMessage: getWallTextFailurePrivateMessage(error),
            generationChunkId: chunkId,
            requestKey: params.requestKey,
            retryable: failure.retryable,
            userId: params.profile.userId,
          });
          markWallTextFailureDiagnosticRecorded(error);
        } catch (diagnosticError) {
          // Keep the established chunk-state path intact during a rolling
          // deployment if the diagnostics migration has not reached this
          // application instance yet.
          console.error("Could not persist private Wall-of-text diagnostic:", diagnosticError);
        }
        try {
          await recordWallTextGenerationChunkFailure({
            claimToken,
            chunkId,
            errorCode: failure.errorCode,
            errorMessage: getWallTextFailurePrivateMessage(error),
            retryable: failure.retryable,
            userId: params.profile.userId,
          });
        } catch (recordError) {
          console.error("Could not persist Wall-of-text chunk failure:", recordError);
        }
        throw error;
      }
    }
  }

  return publishReservedWallTextGeneration(params);
}

async function publishReservedWallTextGeneration(params: {
  profile: BusinessProfileRecord;
  requestKey: string;
}) {
  const reservation = await getWallTextGenerationReservation({
    requestKey: params.requestKey,
    userId: params.profile.userId,
  });
  if (!reservation) throw new Error("Wall-of-text generation reservation is unavailable.");
  const completedIds = new Set(reservation.assignments.flatMap((assignment) =>
    assignment.status === "completed" && assignment.wall_text_creative_id
      ? [assignment.wall_text_creative_id] : [],
  ));
  if (completedIds.size === 0) return { ideaCount: 0 };
  const allCreatives = await listTrendingWallTextCreatives({
    creativeIds: [...completedIds],
    businessProfileId: params.profile.id,
    businessProfileVersion: params.profile.profileVersion,
    userId: params.profile.userId,
  });
  const creatives = allCreatives.filter((creative) =>
    completedIds.has(creative.id) && isTrendingWallTextCreativeCurrent(creative),
  );
  const unassigned = await listUnassignedWallTextCreatives({
    businessProfileId: params.profile.id,
    businessProfileVersion: params.profile.profileVersion,
    creatives,
    userId: params.profile.userId,
  });
  if (unassigned.length > 0) {
    await publishTrendingWallTextAssignments({
      businessProfileId: params.profile.id,
      businessProfileVersion: params.profile.profileVersion,
      creatives: unassigned,
      userId: params.profile.userId,
    });
  }
  // Count this reservation's published cards, including cards already decided
  // by the user. Historical active cards cannot satisfy or inflate this count.
  return { ideaCount: creatives.length };
}

function groupReservedAssignmentsByChunk<
  T extends { batch_candidate_index: number; chunk_id: string },
>(assignments: readonly T[]) {
  const chunks = new Map<string, T[]>();
  for (const assignment of assignments) {
    const entries = chunks.get(assignment.chunk_id) ?? [];
    entries.push(assignment);
    chunks.set(assignment.chunk_id, entries);
  }
  return [...chunks.values()]
    .map((entries) =>
      entries.sort(
        (left, right) => left.batch_candidate_index - right.batch_candidate_index,
      ),
    )
    .sort(
      (left, right) =>
        left[0]!.batch_candidate_index - right[0]!.batch_candidate_index,
    );
}

function rotateEntries<T>(entries: readonly T[], offset: number) {
  if (entries.length === 0) return [];
  const normalizedOffset = Math.max(Math.trunc(offset), 0) % entries.length;
  return [
    ...entries.slice(normalizedOffset),
    ...entries.slice(0, normalizedOffset),
  ];
}

export async function getTrendingWallTextFeedProvider(
  profile: BusinessProfileRecord,
  options: {
    pinnedAssignmentIds?: readonly string[];
  } = {},
): Promise<TrendingFeedProviderResult<TrendingWallTextFeedItem>> {
  try {
    const pinnedAssignmentIds = new Set(options.pinnedAssignmentIds ?? []);
    const [source, readyMediaAssets] = await Promise.all([
      resolveTrendingVideoSource({
        format: "wall_text",
        userId: profile.userId,
      }),
      listMediaAssets({ userId: profile.userId }),
    ]);
    const selectedInventory = source.selection
      ? await listWallTextOverlayAssetsForMediaAssetIds({
          mediaAssetIds: source.assets.map((asset) => asset.id),
          userId: profile.userId,
        })
      : null;
    const backgroundAssetIds = selectedInventory?.map((asset) => asset.id);
    const availableSourceMediaAssetIds = readyMediaAssets
      .filter((asset) => asset.mime_type.startsWith("video/"))
      .map((asset) => asset.id);
    const creatives = await listTrendingWallTextCreatives({
      backgroundAssetIds,
      businessProfileId: profile.id,
      businessProfileVersion: profile.profileVersion,
      userId: profile.userId,
    });
    // Also recover older failed jobs and a crash between saving and publishing.
    // Only absent assignments are repaired; existing user decisions are final.
    try {
      const unassigned = await listUnassignedWallTextCreatives({
        businessProfileId: profile.id,
        businessProfileVersion: profile.profileVersion,
        creatives,
        userId: profile.userId,
      });
      for (let offset = 0; offset < unassigned.length; offset += 10) {
        const publications = await Promise.allSettled(
          unassigned.slice(offset, offset + 10).map((creative) =>
            publishTrendingWallTextAssignments({
              businessProfileId: profile.id,
              businessProfileVersion: profile.profileVersion,
              creatives: [creative],
              userId: profile.userId,
            }),
          ),
        );
        for (const publication of publications) {
          if (publication.status === "rejected") {
            console.error("Could not publish a saved Wall-of-text card:", publication.reason);
          }
        }
      }
    } catch (error) {
      // Repair availability must not hide the cards that are already ready.
      console.error("Could not reconcile saved Wall-of-text cards:", error);
    }
    const ideas = await listActiveTrendingWallTextIdeas({
      availableSourceMediaAssetIds,
      backgroundAssetIds,
      businessProfileId: profile.id,
      businessProfileVersion: profile.profileVersion,
      pinnedAssignmentIds: options.pinnedAssignmentIds,
      userId: profile.userId,
    });

    if (
      source.selection &&
      source.assets.length === 0 &&
      pinnedAssignmentIds.size === 0
    ) {
      return createUnavailableTrendingFeedProvider<TrendingWallTextFeedItem>(
        "wall_text",
        "The selected Creative Assets source has no available videos.",
      );
    }

    // Active assignments can stay pinned across a mutable source-library
    // change, but never across a text-layout version change. Report an empty,
    // resolved provider here so the daily-feed integrity step detaches the
    // stale pin and schedules its measured V9 refresh.
    if (ideas.length > 0) {
      return createWallTextTrendingFeedProvider(
        ideas.map(toWallTextSourceRecord),
      );
    }

    if (
      pinnedAssignmentIds.size > 0 &&
      creatives.length > 0 &&
      !areTrendingWallTextCreativesCurrent(creatives)
    ) {
      return createWallTextTrendingFeedProvider([]);
    }

    if (
      creatives.length > 0 &&
      !areTrendingWallTextCreativesCurrent(creatives)
    ) {
      return createUnavailableTrendingFeedProvider<TrendingWallTextFeedItem>(
        "wall_text",
        "Wall-of-text ideas are being refreshed with the latest format.",
      );
    }

    return createUnavailableTrendingFeedProvider<TrendingWallTextFeedItem>(
      "wall_text",
      source.selection
        ? "Wall-of-text ideas are being prepared from the selected videos."
        : "Wall-of-text ideas are being prepared from the business profile.",
    );
  } catch (error) {
    console.error("Could not load unified Trending Wall-of-text ideas:", error);
    return createUnavailableTrendingFeedProvider<TrendingWallTextFeedItem>(
      "wall_text",
      "Wall-of-text ideas are temporarily unavailable.",
    );
  }
}

export class TrendingWallTextPreparationError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code = "wall_text_preparation_rejected",
  ) {
    super(message);
    this.name = "TrendingWallTextPreparationError";
  }
}

export function toWallTextSourceRecord(
  idea: Awaited<ReturnType<typeof listActiveTrendingWallTextIdeas>>[number],
): TrendingWallTextSourceRecord {
  return {
    aspectRatio: "9:16",
    assignmentId: idea.assignmentId,
    audio: {
      assetDurationSeconds: idea.audio.audioAssetDurationSeconds,
      assetId: idea.audio.audioAssetId,
      audioUrl: idea.audio.audioUrl,
      cueStartSeconds: idea.audio.cueStartSeconds,
      fadeOutSeconds: idea.audio.fadeOutSeconds,
      fitMode: idea.audio.fitMode,
      matchingVersion: idea.audio.matchingVersion,
      outputDurationSeconds: idea.audio.outputDurationSeconds,
      selectionId: idea.audio.selectionId,
    },
    creativeId: idea.id,
    durationSeconds: idea.durationSeconds,
    feedItemId: idea.assignmentId,
    feedPosition: idea.position,
    feedSource: "new",
    layout: idea.layout,
    previewUrl: idea.previewUrl,
    text: idea.text,
    thumbnailUrl: idea.thumbnailUrl,
    title: getWallTextPreviewTitle(idea.text.fullText),
  };
}

async function backfillExistingTrendingWallTextIdeas(
  profile: BusinessProfileRecord,
  existing: WallTextCreativeRow[],
  inventory: Awaited<ReturnType<typeof listWallTextVideoAssetInventory>>,
  recovery: {
    recoveryIteration?: number | null;
    recoveryKey?: string | null;
    requiredCurrentCount: number;
    requestKey?: string | null;
  },
) {
  const staleCreatives = existing.filter(
    needsTrendingWallTextCreativeRefresh,
  );
  const hasTerminalStaleCreative = existing.some(
    (creative) =>
      !isTrendingWallTextCreativeCurrent(creative) &&
      !needsTrendingWallTextCreativeRefresh(creative),
  );

  const upgradeResults = await Promise.allSettled(
    staleCreatives.map(async (creative) => {
      const background = inventory.find(
        (asset) => asset.id === creative.overlay_media_asset_id,
      );
      const existingContent = parseWallTextContent(creative.text_content);

      if (!background) {
        throw new TrendingWallTextPreparationError(
          "A Wall-of-text background is no longer eligible for safe text placement.",
          409,
        );
      }

      if (!existingContent) {
        throw new TrendingWallTextPreparationError(
          "An existing Wall-of-text idea cannot be upgraded safely.",
          409,
        );
      }

      const upgraded = await createAuthoritativeWallTextContent({
        // Rebuild saved copy with the current measured single-text layout.
        // This preserves the words while replacing legacy, cramped line breaks.
        content: { kind: "text", text: existingContent.fullText },
        formatId: getBackfillWallTextFormatId(existingContent.pattern),
        layout: createWallTextLayout(background),
      });
      const render = await validateWallTextRenderFit(upgraded.content);

      return {
        candidateIndex: creative.candidate_index,
        id: creative.id,
        layout: upgraded.layout,
        text: applyWallTextRenderFit(upgraded.content, render),
      };
    }),
  );
  const terminalCreativeIds: string[] = [];
  for (const [index, result] of upgradeResults.entries()) {
    if (result.status === "fulfilled") continue;
    if (isWallTextRenderFitFailure(result.reason)) {
      terminalCreativeIds.push(staleCreatives[index]!.id);
      continue;
    }
    throw result.reason;
  }

  if (terminalCreativeIds.length > 0) {
    await terminalizeWallTextStaleLayoutFailures({
      businessProfileId: profile.id,
      businessProfileVersion: profile.profileVersion,
      creativeIds: terminalCreativeIds,
      userId: profile.userId,
    });
  }

  const upgrades = upgradeResults.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  const creatives =
    upgrades.length > 0
      ? await replaceTrendingWallTextCreativeCopy({
          businessProfileId: profile.id,
          businessProfileVersion: profile.profileVersion,
          creatives: upgrades,
          generatorModel: "wall-layout-engine-v1",
          recoveryIteration: recovery.recoveryIteration,
          recoveryKey: recovery.recoveryKey,
          requestKey: recovery.requestKey,
          userId: profile.userId,
        })
      : existing;
  const currentCreatives = creatives.filter(
    isTrendingWallTextCreativeCurrent,
  );
  const activeIdeas = await ensureTrendingWallTextAssignments({
    businessProfileId: profile.id,
    businessProfileVersion: profile.profileVersion,
    creatives: currentCreatives,
    userId: profile.userId,
  });

  if (
    (hasTerminalStaleCreative || terminalCreativeIds.length > 0) &&
    activeIdeas.length < recovery.requiredCurrentCount
  ) {
    throw new TrendingWallTextPreparationError(
      "Wall-of-text could not be arranged safely inside enough videos. Fresh replacements are required.",
      422,
      WALL_TEXT_RENDER_FIT_REJECTED,
    );
  }

  return activeIdeas;
}
