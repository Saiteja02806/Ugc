"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, History } from "lucide-react";
import { WorkflowNavigationButton } from "@/components/layout/workflow-navigation";
import { useAuth } from "@/contexts/auth-context";
import type { CreatorReference } from "@/lib/ai-studio/creator-references";
import { uploadAIStudioReferenceMedia } from "@/lib/ai-studio/reference-media-upload";
import {
  buildCharacterSheetPrompt,
  DEFAULT_CHARACTER_CREATOR_MODEL,
  DEFAULT_CHARACTER_SKILL_IDS,
  getCharacterCreatorValidationError,
  getCharacterSheetAspectRatio,
  getCharacterSheetImageCount,
  type CharacterCreatorMode,
  type CharacterSheetStyle,
} from "@/lib/characters/character-sheet-prompt";
import { getCharacterPromptLimit } from "@/lib/characters/image-models";
import type { PublicCharacter } from "@/lib/characters/identity-service";
import { composeCharacterPrompt, resolveCharacterPromptSkills } from "@/lib/characters/prompt-skills";
import { studioReferenceSize } from "@/lib/characters/studio-references";
import type { CharacterImageModel, CharacterJobStatusResponse } from "@/lib/characters/types";
import { getReferenceImageFileError } from "@/lib/generation/reference-image";
import { useCharacterBuilder } from "./use-character-builder";
import {
  CharacterCreatorDock,
  type CharacterAnchorReference,
} from "./character-creator-dock";
import { InfluencerCanvas } from "./influencer-canvas";
import { CharacterHistory } from "./character-history";
import styles from "./influencer-studio.module.css";

async function studioReferenceFile(blob: Blob, filename: string) {
  const fallbackType = blob.type.startsWith("image/") ? blob.type : "image/png";
  const fallback = () => new File([blob], filename, { type: fallbackType });
  try {
    const bitmap = await createImageBitmap(blob);
    try {
      const size = studioReferenceSize(bitmap.width, bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (!context) return fallback();
      context.drawImage(bitmap, 0, 0, size.width, size.height);
      const jpeg = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.86),
      );
      if (!jpeg) return fallback();
      const base = filename.replace(/\.[^.]+$/, "") || "reference";
      return new File([jpeg], `${base}.jpg`, { type: "image/jpeg" });
    } finally {
      bitmap.close();
    }
  } catch {
    return fallback();
  }
}

export function CharacterWorkspace({ localPreview = false }: { localPreview?: boolean }) {
  const { user, loading } = useAuth();
  return (
    <CharacterSessionScreen
      key={user?.uid ?? "signed-out"}
      userId={user?.uid ?? null}
      authLoading={loading}
      localPreview={localPreview}
    />
  );
}

type CharacterScreenProps = {
  userId: string | null;
  authLoading: boolean;
  localPreview: boolean;
};

function CharacterSessionScreen(props: CharacterScreenProps) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [referencePending, setReferencePending] = useState(false);
  const builder = useCharacterBuilder(props.userId, historyOpen, referencePending);

  return (
    <CharacterStudioScreen
      key={builder.sessionResetVersion}
      {...props}
      builder={builder}
      historyOpen={historyOpen}
      setHistoryOpen={setHistoryOpen}
      referencePending={referencePending}
      setReferencePending={setReferencePending}
    />
  );
}

function CharacterStudioScreen({
  userId,
  localPreview,
  builder,
  historyOpen,
  setHistoryOpen,
  setReferencePending,
}: CharacterScreenProps & {
  builder: ReturnType<typeof useCharacterBuilder>;
  historyOpen: boolean;
  setHistoryOpen: (open: boolean) => void;
  referencePending: boolean;
  setReferencePending: (pending: boolean) => void;
}) {
  const [mode, setMode] = useState<CharacterCreatorMode>("character");
  const [prompt, setPrompt] = useState("");
  const [sheetNotes, setSheetNotes] = useState("");
  const [sheetStyle, setSheetStyle] = useState<CharacterSheetStyle>("turnaround_sheet");
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([
    ...DEFAULT_CHARACTER_SKILL_IDS,
  ]);
  const [anchorReference, setAnchorReference] = useState<CharacterAnchorReference | null>(null);
  const uploadedAssetIds = useRef(new Map<string, string>());
  const previewObjectUrls = useRef(new Set<string>());
  const [model, setModel] = useState<CharacterImageModel>(DEFAULT_CHARACTER_CREATOR_MODEL);
  const [batchSize, setBatchSize] = useState<number>(1);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadingReferences, setUploadingReferences] = useState(false);
  const [savedPreviewIds, setSavedPreviewIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const urls = previewObjectUrls.current;
    return () => {
      for (const url of urls) {
        if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
          URL.revokeObjectURL(url);
        }
      }
      urls.clear();
    };
  }, []);

  const savedCharacters = useMemo(
    () => builder.characters.data?.characters ?? [],
    [builder.characters.data?.characters],
  );
  const savedCharacterIds = new Set<string>([
    ...savedCharacters.map((c) => c.id),
    ...savedPreviewIds,
    ...(builder.historyImage?.saved ? [builder.historyImage.mediaAssetId] : []),
  ]);

  const handleModeChange = useCallback(
    (nextMode: CharacterCreatorMode) => {
      builder.touchSession();
      builder.generate.reset();
      setErrorMessage(null);
      setMode(nextMode);
    },
    [builder],
  );

  const handlePromptChange = useCallback(
    (value: string) => {
      builder.touchSession();
      builder.generate.reset();
      setErrorMessage(null);
      setPrompt(value);
    },
    [builder],
  );

  const handleSheetNotesChange = useCallback(
    (value: string) => {
      builder.touchSession();
      builder.generate.reset();
      setErrorMessage(null);
      setSheetNotes(value);
    },
    [builder],
  );

  const handleToggleSkill = useCallback(
    (skillId: string) => {
      builder.touchSession();
      setSelectedSkillIds((current) =>
        current.includes(skillId)
          ? current.filter((id) => id !== skillId)
          : [...current, skillId],
      );
    },
    [builder],
  );

  const handleUploadReferenceFile = useCallback(
    (file: File) => {
      builder.touchSession();
      builder.generate.reset();
      const fileError = getReferenceImageFileError(file);
      if (fileError) {
        setErrorMessage(fileError);
        return;
      }
      setErrorMessage(null);
      const id = `upload_${crypto.randomUUID()}`;
      const previewUrl =
        typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(file)
          : "";
      if (previewUrl) previewObjectUrls.current.add(previewUrl);
      setAnchorReference({
        id,
        label: file.name.replace(/\.[^.]+$/, "") || "Uploaded photo",
        previewUrl,
        source: "upload",
        file,
      });
    },
    [builder],
  );

  const handleSelectPresetReference = useCallback(
    (preset: CreatorReference) => {
      builder.touchSession();
      builder.generate.reset();
      setErrorMessage(null);
      setAnchorReference((current) =>
        current?.source === "preset" && current.id === preset.id
          ? null
          : {
              id: preset.id,
              label: "Vidmake creator",
              previewUrl: preset.src,
              source: "preset",
              presetSrc: preset.src,
              presetFileName: preset.fileName,
            },
      );
    },
    [builder],
  );

  const handleSelectSavedCharacter = useCallback(
    (character: PublicCharacter) => {
      builder.touchSession();
      builder.generate.reset();
      setErrorMessage(null);
      setAnchorReference((current) =>
        current?.source === "saved_character" && current.id === character.id
          ? null
          : {
              id: character.id,
              label: character.name,
              previewUrl: character.url,
              source: "saved_character",
            },
      );
    },
    [builder],
  );

  const handleClearAnchorReference = useCallback(() => {
    builder.touchSession();
    builder.generate.reset();
    setAnchorReference(null);
  }, [builder]);

  const handleCreateCharacterSheet = useCallback(
    (job: CharacterJobStatusResponse["job"]) => {
      if (!job.output?.url || !job.output.mediaAssetId) return;
      builder.touchSession();
      builder.generate.reset();
      setErrorMessage(null);
      const assetId = job.output.mediaAssetId;
      const isSaved =
        savedCharacters.some((c) => c.id === assetId) ||
        savedPreviewIds.has(assetId) ||
        (builder.historyImage?.mediaAssetId === assetId && builder.historyImage.saved);
      setAnchorReference({
        id: assetId,
        label: "Selected character",
        previewUrl: job.output.url,
        source: isSaved ? "saved_character" : "generated_asset",
      });
      setMode("character_sheet");
    },
    [builder, savedCharacters, savedPreviewIds],
  );

  const access = builder.access.data?.access;
  const retryingPreviousRequest = Boolean(builder.session.pendingRequest);
  const effectiveBatchSize =
    access && access.affordableImageCount > 0
      ? Math.max(1, Math.min(batchSize, access.affordableImageCount))
      : Math.max(1, Math.min(3, batchSize));
  const requestedImageCount: 1 | 2 | 3 =
    mode === "character_sheet"
      ? getCharacterSheetImageCount(sheetStyle, access?.affordableImageCount ?? 3)
      : (effectiveBatchSize as 1 | 2 | 3);

  const handleGenerate = useCallback(async () => {
    setErrorMessage(null);
    builder.generate.reset();
    builder.touchSession();

    if (!userId) {
      setErrorMessage("Please sign in to generate and save your AI influencer.");
      return;
    }

    if (builder.session.pendingRequest) {
      setUploadingReferences(true);
      setReferencePending(true);
      try {
        await builder.generate.mutateAsync(builder.session.pendingRequest);
      } catch {
        // React Query stores the error in builder.generate.error (rendered once in the top alert).
      } finally {
        setUploadingReferences(false);
        setReferencePending(false);
      }
      return;
    }

    const validationError = getCharacterCreatorValidationError({
      mode,
      prompt,
      hasAnchorFace: Boolean(anchorReference),
      retryingPreviousRequest: false,
    });
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    const finalPrompt =
      mode === "character_sheet"
        ? buildCharacterSheetPrompt({ style: sheetStyle, notes: sheetNotes })
        : prompt.trim();
    const skillIds = mode === "character" ? selectedSkillIds : [];
    const composedPrompt = composeCharacterPrompt(
      finalPrompt,
      resolveCharacterPromptSkills(skillIds),
    );
    const promptLimit = getCharacterPromptLimit(model);
    if (composedPrompt.length > promptLimit) {
      setErrorMessage(
        `Your description exceeds this model's ${promptLimit.toLocaleString("en-US")}-character limit. Shorten it and try again.`,
      );
      return;
    }

    setUploadingReferences(true);
    setReferencePending(true);
    let submitted = false;
    try {
      let referenceCharacterId: string | undefined;
      let referenceImageAssetId: string | undefined;

      if (anchorReference) {
        if (anchorReference.source === "upload" || anchorReference.source === "preset") {
          let uploadedAssetId = uploadedAssetIds.current.get(anchorReference.id);
          if (!uploadedAssetId) {
            let sourceFile = anchorReference.file;
            if (!sourceFile && anchorReference.source === "preset" && anchorReference.presetSrc) {
              const presetResponse = await fetch(anchorReference.presetSrc);
              if (!presetResponse.ok) {
                throw new Error("Could not load the selected Vidmake creator photo.");
              }
              const blob = await presetResponse.blob();
              sourceFile = new File(
                [blob],
                anchorReference.presetFileName ?? `${anchorReference.id}.png`,
                { type: blob.type || "image/png" },
              );
            }
            if (!sourceFile) {
              throw new Error("Upload the reference photo again before generating.");
            }
            const prepared = await studioReferenceFile(sourceFile, sourceFile.name);
            const uploaded = await uploadAIStudioReferenceMedia(
              prepared,
              "image",
              undefined,
              userId,
              { purpose: "image-library" },
            );
            uploadedAssetId = uploaded.asset.id;
            uploadedAssetIds.current.set(anchorReference.id, uploadedAssetId);
          }
          referenceImageAssetId = uploadedAssetId;
        } else if (
          anchorReference.source === "saved_character" ||
          savedCharacters.some((c) => c.id === anchorReference.id)
        ) {
          referenceCharacterId = anchorReference.id;
        } else {
          referenceImageAssetId = anchorReference.id;
        }
      }

      submitted = true;
      const requestedAspectRatio =
        mode === "character_sheet" ? getCharacterSheetAspectRatio(sheetStyle) : undefined;
      await builder.generate.mutateAsync({
        mode: "custom",
        model,
        ...(requestedAspectRatio && requestedAspectRatio !== "9:16"
          ? { aspectRatio: requestedAspectRatio }
          : {}),
        imageCount: requestedImageCount,
        prompt: finalPrompt,
        ...(skillIds.length ? { skillIds } : {}),
        ...(referenceCharacterId ? { referenceCharacterId } : {}),
        ...(referenceImageAssetId ? { referenceImageAssetId } : {}),
        idempotencyKey: crypto.randomUUID(),
      });
    } catch (error) {
      if (!submitted) {
        setErrorMessage(
          error instanceof Error ? error.message : "Could not attach the reference photo.",
        );
      }
    } finally {
      setUploadingReferences(false);
      setReferencePending(false);
    }
  }, [
    userId,
    builder,
    mode,
    prompt,
    sheetNotes,
    sheetStyle,
    selectedSkillIds,
    anchorReference,
    savedCharacters,
    model,
    requestedImageCount,
    setReferencePending,
  ]);

  const handleSaveCharacter = useCallback(
    (jobId: string) => {
      if (!userId) {
        if (localPreview) {
          setSavedPreviewIds((prev) => new Set([...prev, jobId]));
          return;
        }
        setErrorMessage("Please sign in to save your character.");
        return;
      }
      builder.select.mutate(jobId);
    },
    [userId, localPreview, builder],
  );

  const isBusy =
    builder.generate.isPending || builder.inProgress || builder.restoring || uploadingReferences;

  const historyImages = builder.historyImages;
  const activeGenerateError = builder.generate.error?.message ?? null;
  const activeSaveError = builder.select.error?.message ?? null;
  const activeStatusError = builder.inProgress && builder.jobs.error ? builder.jobs.error.message : null;

  const generateBlocked = Boolean(
    !retryingPreviousRequest &&
      userId &&
      access &&
      requestedImageCount > access.affordableImageCount,
  );
  const inputIncomplete = Boolean(
    getCharacterCreatorValidationError({
      mode,
      prompt,
      hasAnchorFace: Boolean(anchorReference),
      retryingPreviousRequest,
    }),
  );
  const visitJobIds = new Set(builder.visibleJobs.map((job) => job.jobId));
  const sessionJobs = (builder.visibleStatuses ?? []).filter(
    (job) => builder.historyImage || visitJobIds.has(job.id),
  );
  const activeCanvasJobs = sessionJobs;

  return (
    <div className={styles.studioRoot}>
      {errorMessage && errorMessage !== activeGenerateError && (
        <div className="bg-red-950/80 border-b border-red-800 text-red-200 px-4 py-2.5 text-xs flex justify-between items-center z-50">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="text-red-400 hover:text-white font-bold ml-4"
            onClick={() => setErrorMessage(null)}
          >
            ×
          </button>
        </div>
      )}

      {activeGenerateError && (
        <div className="bg-amber-950/80 border-b border-amber-800 text-amber-200 px-4 py-2.5 text-xs flex justify-between items-center gap-3 z-50">
          <span>{activeGenerateError}</span>
          <div className="flex items-center gap-2 shrink-0">
            {retryingPreviousRequest ? (
              <button
                type="button"
                className="rounded border border-amber-500/40 px-2 py-0.5 text-[11px] font-medium text-amber-100 hover:bg-amber-900/60"
                onClick={() => {
                  setErrorMessage(null);
                  builder.discardPendingRequest();
                }}
              >
                Discard
              </button>
            ) : null}
            <button
              type="button"
              className="text-amber-400 hover:text-white font-bold"
              onClick={() => builder.generate.reset()}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {activeSaveError && (
        <div role="alert" className="bg-red-950/80 border-b border-red-800 text-red-200 px-4 py-2.5 text-xs flex justify-between items-center z-50">
          <span>{activeSaveError}</span>
          <button
            type="button"
            className="text-red-400 hover:text-white font-bold ml-4"
            onClick={() => builder.select.reset()}
          >
            ×
          </button>
        </div>
      )}

      {activeStatusError && (
        <div role="alert" className="bg-amber-950/80 border-b border-amber-800 text-amber-200 px-4 py-2.5 text-xs flex justify-between items-center gap-3 z-50">
          <span>{activeStatusError}</span>
          <button
            type="button"
            className="rounded border border-amber-500/40 px-2 py-0.5 text-[11px] font-medium text-amber-100 hover:bg-amber-900/60 shrink-0"
            onClick={() => void builder.jobs.refetch()}
          >
            Retry status
          </button>
        </div>
      )}

      <header className={styles.studioHeader}>
        <div className="flex items-center gap-1.5">
          <WorkflowNavigationButton />
          <Link href={localPreview ? "/explore?preview=1" : "/explore"} className={styles.studioBack}>
            <ArrowLeft aria-hidden="true" />
            Back
          </Link>
        </div>
        <h1 className={styles.studioTitle}>AI character influencer</h1>
        <button type="button" className={styles.studioHistory} onClick={() => setHistoryOpen(true)}>
          <History aria-hidden="true" />
          History
        </button>
      </header>

      <div className={styles.studioLayout}>
        <CharacterCreatorDock
          mode={mode}
          onModeChange={handleModeChange}
          prompt={prompt}
          onPromptChange={handlePromptChange}
          sheetNotes={sheetNotes}
          onSheetNotesChange={handleSheetNotesChange}
          sheetStyle={sheetStyle}
          onSheetStyleChange={(nextStyle) => {
            builder.touchSession();
            setSheetStyle(nextStyle);
          }}
          selectedSkillIds={selectedSkillIds}
          onToggleSkill={handleToggleSkill}
          anchorReference={anchorReference}
          onUploadReferenceFile={handleUploadReferenceFile}
          onSelectPresetReference={handleSelectPresetReference}
          onSelectSavedCharacter={handleSelectSavedCharacter}
          onClearAnchorReference={handleClearAnchorReference}
          savedCharacters={savedCharacters}
          model={model}
          onModelChange={(nextModel) => {
            builder.touchSession();
            setModel(nextModel);
          }}
          batchSize={effectiveBatchSize}
          onBatchSizeChange={setBatchSize}
          maxBatchSize={access?.affordableImageCount ?? 3}
          isGenerating={isBusy}
          onGenerate={() => void handleGenerate()}
          onDiscardPending={
            retryingPreviousRequest
              ? () => {
                  setErrorMessage(null);
                  builder.discardPendingRequest();
                }
              : undefined
          }
          availabilityMessage={generateBlocked ? access?.message : null}
          generateDisabled={generateBlocked || inputIncomplete}
          generateLabel={retryingPreviousRequest ? "Retry previous request" : undefined}
          disabled={isBusy}
        />

        <InfluencerCanvas
          userId={userId}
          activeJobs={activeCanvasJobs}
          isGenerating={isBusy}
          onSaveCharacter={handleSaveCharacter}
          onCreateCharacterSheet={handleCreateCharacterSheet}
          onRetryJob={builder.retryJob}
          retryingJobId={builder.retryingJobId ?? null}
          retryError={builder.retry?.error?.message ?? null}
          savingJobId={builder.select.isPending ? String(builder.select.variables) : null}
          onReturnToSession={builder.historyImage ? builder.returnToSession : undefined}
          savedCharacterIds={savedCharacterIds}
        />
      </div>

      <CharacterHistory
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        images={historyImages}
        selectedJobId={builder.historyImage?.jobId ?? null}
        onSelect={(image) => {
          builder.openHistoryImage(image);
          setHistoryOpen(false);
        }}
        loading={Boolean(userId) && builder.history.isFetching && historyImages.length === 0}
        error={builder.history.error}
        onRetry={() => void builder.history.refetch()}
        hasMore={Boolean(builder.history.hasNextPage)}
        loadingMore={builder.history.isFetchingNextPage}
        onLoadMore={() => void builder.history.fetchNextPage()}
        signedIn={Boolean(userId)}
        busy={isBusy}
      />
    </div>
  );
}
