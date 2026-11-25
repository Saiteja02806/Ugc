"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { LayoutGrid, Sparkles, Upload, User } from "lucide-react";
import { CREATOR_REFERENCES, type CreatorReference } from "@/lib/ai-studio/creator-references";
import { getCharacterImageModelLabel } from "@/lib/characters/image-models";
import { CHARACTER_PROMPT_SKILLS } from "@/lib/characters/prompt-skills";
import {
  CHARACTER_CREATOR_MODELS,
  CHARACTER_SHEET_STYLE_OPTIONS,
  CHARACTER_STARTER_PROMPTS,
  type CharacterCreatorMode,
  type CharacterSheetStyle,
} from "@/lib/characters/character-sheet-prompt";
import type { PublicCharacter } from "@/lib/characters/identity-service";
import type { CharacterImageModel } from "@/lib/characters/types";
import styles from "./influencer-studio.module.css";

// Put crisp high-res 941x1672 UGCPilot portraits first, followed by 01 & 02.
const UGCPILOT_CHARACTER_PRESETS: readonly CreatorReference[] = [
  ...CREATOR_REFERENCES.slice(2),
  ...CREATOR_REFERENCES.slice(0, 2),
];

export type CharacterAnchorReference = {
  id: string;
  label: string;
  previewUrl: string;
  source: "upload" | "preset" | "saved_character" | "generated_asset";
  file?: File;
  presetSrc?: string;
  presetFileName?: string;
};

interface CharacterCreatorDockProps {
  mode: CharacterCreatorMode;
  onModeChange: (mode: CharacterCreatorMode) => void;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  sheetNotes: string;
  onSheetNotesChange: (notes: string) => void;
  sheetStyle: CharacterSheetStyle;
  onSheetStyleChange: (style: CharacterSheetStyle) => void;
  selectedSkillIds: string[];
  onToggleSkill: (skillId: string) => void;
  anchorReference: CharacterAnchorReference | null;
  onUploadReferenceFile: (file: File) => void;
  onSelectPresetReference: (preset: CreatorReference) => void;
  onSelectSavedCharacter: (character: PublicCharacter) => void;
  onClearAnchorReference: () => void;
  savedCharacters: PublicCharacter[];
  model: CharacterImageModel;
  onModelChange: (model: CharacterImageModel) => void;
  batchSize: number;
  onBatchSizeChange: (size: number) => void;
  maxBatchSize?: number;
  isGenerating: boolean;
  onGenerate: () => void;
  onDiscardPending?: () => void;
  generateDisabled?: boolean;
  generateLabel?: string;
  availabilityMessage?: string | null;
  disabled?: boolean;
}

export function CharacterCreatorDock({
  mode,
  onModeChange,
  prompt,
  onPromptChange,
  sheetNotes,
  onSheetNotesChange,
  sheetStyle,
  onSheetStyleChange,
  selectedSkillIds,
  onToggleSkill,
  anchorReference,
  onUploadReferenceFile,
  onSelectPresetReference,
  onSelectSavedCharacter,
  onClearAnchorReference,
  savedCharacters,
  model,
  onModelChange,
  batchSize,
  onBatchSizeChange,
  maxBatchSize = 3,
  isGenerating,
  onGenerate,
  onDiscardPending,
  generateDisabled = false,
  generateLabel,
  availabilityMessage = null,
  disabled = false,
}: CharacterCreatorDockProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [stripSource, setStripSource] = useState<"ugcpilot" | "saved">("ugcpilot");
  const clampedMaxBatch = Math.max(1, Math.min(3, maxBatchSize));
  const isSheetMode = mode === "character_sheet";
  const activeStripSource = savedCharacters.length > 0 ? stripSource : "ugcpilot";

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    onUploadReferenceFile(file);
  };

  const primaryLabel =
    generateLabel ??
    (isGenerating
      ? isSheetMode
        ? "Generating sheet..."
        : "Generating..."
      : isSheetMode
        ? "Generate character sheet"
        : "Generate character");

  return (
    <aside className={styles.customizerDock} aria-label="AI character controls">
      <div className={styles.accordionScroll}>
        {/* Simple 2-mode switcher: normal Character is always the default; Character Sheet is optional */}
        <div role="tablist" aria-label="Creation mode" className={styles.creatorModeTabs}>
          <button
            type="button"
            role="tab"
            aria-selected={!isSheetMode}
            data-character-mode="character"
            className={!isSheetMode ? styles.creatorModeTabActive : styles.creatorModeTab}
            disabled={disabled}
            onClick={() => onModeChange("character")}
          >
            <User className="size-3.5" aria-hidden="true" />
            Character
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isSheetMode}
            data-character-mode="character_sheet"
            className={isSheetMode ? styles.creatorModeTabActive : styles.creatorModeTab}
            disabled={disabled}
            onClick={() => onModeChange("character_sheet")}
          >
            <LayoutGrid className="size-3.5" aria-hidden="true" />
            Character sheet
          </button>
        </div>

        {/* Anchor / Reference Photo (optional in Character mode, required in Character Sheet mode) */}
        <section className={styles.creatorSection} aria-label={isSheetMode ? "Character sheet face reference" : "Optional reference photo"}>
          <div className={styles.creatorLabelRow}>
            <span className={styles.creatorLabel}>
              {isSheetMode ? "Anchor character photo" : "Reference photo"}
            </span>
            <span className={styles.creatorHint}>
              {isSheetMode ? "Required" : "Optional"}
            </span>
          </div>

          <div
            className={styles.topUploadBanner}
            style={{ marginBottom: 0 }}
            onClick={() => {
              if (!disabled) fileInputRef.current?.click();
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label={isSheetMode ? "Upload anchor character photo" : "Upload optional reference photo"}
              className={styles.topUploadInput}
              disabled={disabled}
              onClick={(event) => event.stopPropagation()}
              onChange={handleFileChange}
            />
            <div className={styles.topUploadLeft}>
              {anchorReference ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={anchorReference.previewUrl}
                  alt={anchorReference.label}
                  className={styles.topUploadThumbnail}
                />
              ) : (
                <div className={styles.topUploadIconBubble}>
                  <Upload className={styles.topUploadIcon} aria-hidden="true" />
                </div>
              )}
              <div className={styles.topUploadMeta}>
                <span className={styles.topUploadTitle}>
                  {anchorReference
                    ? anchorReference.label
                    : isSheetMode
                      ? "Upload or pick a character"
                      : "Upload face reference"}
                </span>
                <span className={styles.topUploadSubtext}>
                  {anchorReference
                    ? anchorReference.source === "preset"
                      ? "Vidmake creator photo"
                      : anchorReference.source === "saved_character"
                        ? "From My Influencers"
                        : anchorReference.source === "generated_asset"
                          ? "From current session"
                          : "Uploaded face photo"
                    : isSheetMode
                      ? "Generates consistent angles of this exact person"
                      : "Leave empty to create a brand-new person"}
                </span>
              </div>
            </div>
            <div className={styles.topUploadRight}>
              {anchorReference ? (
                <button
                  type="button"
                  className={styles.topUploadRemoveBtn}
                  disabled={disabled}
                  onClick={(event) => {
                    event.stopPropagation();
                    onClearAnchorReference();
                  }}
                >
                  Remove
                </button>
              ) : (
                <span className={styles.topUploadOptionalBadge}>
                  {isSheetMode ? "Choose" : "Optional"}
                </span>
              )}
            </div>
          </div>

          <div className={styles.savedInfluencerHeader}>
            <span className={styles.savedInfluencerTitle}>
              {activeStripSource === "saved" ? "My influencers" : "Vidmake creators"}
            </span>
            {savedCharacters.length > 0 ? (
              <div role="tablist" aria-label="Reference photo source" className={styles.savedInfluencerTabs}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeStripSource === "ugcpilot"}
                  disabled={disabled}
                  className={
                    activeStripSource === "ugcpilot"
                      ? styles.savedInfluencerTabActive
                      : styles.savedInfluencerTab
                  }
                  onClick={() => setStripSource("ugcpilot")}
                >
                  Vidmake
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeStripSource === "saved"}
                  disabled={disabled}
                  className={
                    activeStripSource === "saved"
                      ? styles.savedInfluencerTabActive
                      : styles.savedInfluencerTab
                  }
                  onClick={() => setStripSource("saved")}
                >
                  My saved
                </button>
              </div>
            ) : null}
          </div>

          {activeStripSource === "saved" ? (
            <div className={styles.savedInfluencerStrip} aria-label="My saved influencers">
              {savedCharacters.slice(0, 12).map((character) => {
                const selected =
                  anchorReference?.source === "saved_character" &&
                  anchorReference.id === character.id;
                return (
                  <button
                    key={character.id}
                    type="button"
                    aria-label={`Use saved influencer ${character.name}`}
                    aria-pressed={selected}
                    disabled={disabled}
                    className={
                      selected
                        ? styles.savedInfluencerTileSelected
                        : styles.savedInfluencerTile
                    }
                    onClick={() => onSelectSavedCharacter(character)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={character.url}
                      alt={character.name}
                      className={styles.savedInfluencerImg}
                      loading="lazy"
                    />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className={styles.savedInfluencerStrip} aria-label="Vidmake creator portraits" data-ugcpilot-creator-strip>
              {UGCPILOT_CHARACTER_PRESETS.map((preset, index) => {
                const selected =
                  anchorReference?.source === "preset" &&
                  anchorReference.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={`Use Vidmake creator ${index + 1}`}
                    aria-pressed={selected}
                    disabled={disabled}
                    className={
                      selected
                        ? styles.savedInfluencerTileSelected
                        : styles.savedInfluencerTile
                    }
                    onClick={() => onSelectPresetReference(preset)}
                  >
                    <Image
                      src={preset.src}
                      alt={`Vidmake creator ${index + 1}`}
                      width={56}
                      height={74}
                      sizes="56px"
                      className={styles.savedInfluencerImg}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {!isSheetMode ? (
          <>
            {/* Normal prompt-driven Character creator */}
            <section className={styles.creatorSection}>
              <div className={styles.creatorLabelRow}>
                <label htmlFor="character-prompt-input" className={styles.creatorLabel}>
                  Describe your influencer
                </label>
                <span className={styles.creatorHint}>9:16 portrait</span>
              </div>
              <textarea
                id="character-prompt-input"
                name="characterPrompt"
                aria-label="Describe your influencer"
                className={styles.creatorTextarea}
                placeholder="Example: 25-year-old woman with warm brown wavy hair, light freckles, wearing a cream sweater in a sunlit apartment, candid iPhone portrait..."
                value={prompt}
                disabled={disabled}
                onChange={(event) => onPromptChange(event.target.value)}
              />
              <div className={styles.creatorChipRow} aria-label="Starter prompts">
                {CHARACTER_STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter.id}
                    type="button"
                    className={styles.creatorChip}
                    disabled={disabled}
                    onClick={() => onPromptChange(starter.prompt)}
                  >
                    {starter.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Realism skills (existing backend CHARACTER_PROMPT_SKILLS) */}
            <section className={styles.creatorSection}>
              <div className={styles.creatorLabelRow}>
                <span className={styles.creatorLabel}>Realism presets</span>
                <span className={styles.creatorHint}>Optional</span>
              </div>
              <div className={styles.creatorChipRow} role="group" aria-label="Realism presets">
                {CHARACTER_PROMPT_SKILLS.map((skill) => {
                  const active = selectedSkillIds.includes(skill.id);
                  return (
                    <button
                      key={skill.id}
                      type="button"
                      aria-pressed={active}
                      title={skill.description}
                      disabled={disabled}
                      className={active ? styles.creatorChipActive : styles.creatorChip}
                      onClick={() => onToggleSkill(skill.id)}
                    >
                      {skill.name}
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Optional Character Sheet settings */}
            <section className={styles.creatorSection}>
              <div className={styles.creatorLabelRow}>
                <span className={styles.creatorLabel}>Sheet layout</span>
                <span className={styles.creatorHint}>Optional</span>
              </div>
              <div className={styles.sheetStyleGrid} role="radiogroup" aria-label="Character sheet layout">
                {CHARACTER_SHEET_STYLE_OPTIONS.map((option) => {
                  const active = sheetStyle === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-sheet-style={option.id}
                      disabled={disabled}
                      className={active ? styles.sheetStyleCardActive : styles.sheetStyleCard}
                      onClick={() => onSheetStyleChange(option.id)}
                    >
                      <span className={styles.sheetStyleTitle}>{option.label}</span>
                      <span className={styles.sheetStyleDesc}>{option.description}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className={styles.creatorSection}>
              <div className={styles.creatorLabelRow}>
                <label htmlFor="character-sheet-notes" className={styles.creatorLabel}>
                  Optional styling note
                </label>
                <span className={styles.creatorHint}>Leave blank to keep original</span>
              </div>
              <textarea
                id="character-sheet-notes"
                name="characterSheetNotes"
                aria-label="Optional styling note"
                className={`${styles.creatorTextarea} ${styles.creatorTextareaCompact}`}
                placeholder="Optional: e.g., wearing a plain white t-shirt, neutral studio light..."
                value={sheetNotes}
                disabled={disabled}
                onChange={(event) => onSheetNotesChange(event.target.value)}
              />
            </section>
          </>
        )}
      </div>

      {/* Compact Sticky Footer */}
      <div className={styles.dockBottomAction}>
        <div className={styles.generationOptions}>
          <div className={styles.batchSizeRow}>
            <label htmlFor="character-model-select" className={styles.batchSizeLabel}>
              Model
            </label>
            <select
              id="character-model-select"
              aria-label="Image model"
              className={styles.modelSelect}
              value={model}
              disabled={disabled}
              onChange={(event) => onModelChange(event.target.value as CharacterImageModel)}
            >
              {CHARACTER_CREATOR_MODELS.map((item) => (
                <option key={item} value={item}>
                  {getCharacterImageModelLabel(item)}
                </option>
              ))}
            </select>
          </div>

          {!isSheetMode ? (
            <div className={styles.batchSizeRow}>
              <span className={styles.batchSizeLabel}>Images</span>
              <div className={styles.batchSizeControl}>
                <button
                  type="button"
                  className={styles.batchSizeBtn}
                  aria-label="Decrease image count"
                  disabled={disabled || batchSize <= 1}
                  onClick={() => onBatchSizeChange(Math.max(1, batchSize - 1))}
                >
                  −
                </button>
                <span className={styles.batchSizeNumber}>{batchSize}</span>
                <button
                  type="button"
                  className={styles.batchSizeBtn}
                  aria-label="Increase image count"
                  disabled={disabled || batchSize >= clampedMaxBatch}
                  onClick={() => onBatchSizeChange(Math.min(clampedMaxBatch, batchSize + 1))}
                >
                  +
                </button>
              </div>
            </div>
          ) : (
            <span className={styles.batchSizeLabel}>
              {sheetStyle === "turnaround_sheet"
                ? "1 sheet · 16:9 white studio"
                : `${Math.min(3, clampedMaxBatch)} ${Math.min(3, clampedMaxBatch) === 1 ? "portrait image" : "portrait images"}`}
            </span>
          )}
        </div>

        {availabilityMessage ? (
          <p className={styles.availabilityMessage} role="status">
            {availabilityMessage}
          </p>
        ) : null}

        <div className={styles.generateRow}>
          <button
            type="button"
            className={styles.generateButton}
            disabled={disabled || generateDisabled}
            onClick={onGenerate}
          >
            <Sparkles className="size-4" aria-hidden="true" />
            {primaryLabel}
          </button>
          {onDiscardPending ? (
            <button
              type="button"
              disabled={disabled}
              onClick={onDiscardPending}
              className="mt-1.5 w-full rounded-lg border border-border/70 bg-transparent px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-foreground/40 hover:text-foreground disabled:opacity-50"
            >
              Discard previous request
            </button>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
