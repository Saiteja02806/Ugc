"use client";

import { ArrowDown, Check, Heart, Pencil, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TRENDING_HEADER_PILL_BUTTON_CLASS } from "./trending-button-styles";
import reviewLayout from "./trending-review-layout.module.css";

const LAPTOP_AND_DESKTOP_DECISION_BUTTON_CLASS =
  "min-[1024px]:size-[clamp(3.5rem,calc((100dvh-252px)*0.155),clamp(4.75rem,calc(124.5px-3.25vw),5rem))] min-[1024px]:[&_svg:not([class*='size-'])]:size-[clamp(1.25rem,calc((100dvh-252px)*0.0543),clamp(1.625rem,calc(44.125px-1.18vw),1.75rem))]";

export function CreativeDecisionActions({
  interaction = "swipe",
  acceptAriaLabel = interaction === "post" ? "Like and schedule this post" : "Accept this creative",
  acceptCaption = interaction === "post" ? "Schedule" : "Accept",
  acceptDisabled = false,
  acceptTitle = interaction === "post" ? "Like and schedule" : "Accept",
  disabled = false,
  onAccept,
  onReject,
  rejectAriaLabel = interaction === "post" ? "Skip to the next post" : "Reject this creative",
  rejectCaption = "Skip",
  rejectDisabled = false,
  rejectTitle = interaction === "post" ? "Skip to the next post" : "Reject",
}: {
  interaction?: "swipe" | "post";
  acceptAriaLabel?: string;
  acceptCaption?: string;
  acceptDisabled?: boolean;
  acceptTitle?: string;
  disabled?: boolean;
  onAccept: () => void;
  onReject: () => void;
  rejectAriaLabel?: string;
  rejectCaption?: string;
  rejectDisabled?: boolean;
  rejectTitle?: string;
}) {
  const AcceptIcon = interaction === "post" ? Heart : Check;
  const RejectIcon = interaction === "post" ? ArrowDown : X;

  return (
    <div
      data-deck-control
      aria-label="Creative decisions"
      className={`mx-auto mt-3.5 sm:mt-4 flex items-center justify-center gap-4 sm:gap-5 ${reviewLayout.compactHeightDecisionGroup}`}
      role="group"
    >
      <div className="flex flex-col items-center gap-1.5">
        <Button
          data-trending-button="decision-circle"
          type="button"
          variant="creative-reject"
          size="creative-icon"
          aria-label={rejectAriaLabel}
          title={rejectTitle}
          disabled={disabled || rejectDisabled}
          onClick={onReject}
          className={`transition-transform duration-150 active:scale-95 ${LAPTOP_AND_DESKTOP_DECISION_BUTTON_CLASS} ${reviewLayout.compactHeightDecisionButton}`}
        >
          <RejectIcon
            data-icon="inline-start"
            className={reviewLayout.compactHeightDecisionIcon}
            aria-hidden="true"
          />
        </Button>
        {/* The caption names the outcome at every width: on a phone the
            actions are otherwise two unlabelled icons and a heart reads as a
            "like", not a scheduling step. The key hint stays desktop-only. */}
        <span className="flex items-center gap-1 text-[11px] font-medium text-muted">
          <kbd className="hidden rounded border border-border/80 bg-card-muted px-1.5 py-0.5 text-[10px] font-mono font-semibold text-foreground/75 sm:inline-block">
            {interaction === "post" ? "↓" : "←"}
          </kbd>
          {rejectCaption}
        </span>
      </div>

      <div className="flex flex-col items-center gap-1.5">
        <Button
          data-trending-button="decision-circle"
          type="button"
          variant="creative-accept"
          size="creative-icon"
          aria-label={acceptAriaLabel}
          title={acceptTitle}
          disabled={disabled || acceptDisabled}
          onClick={onAccept}
          className={`transition-transform duration-150 active:scale-95 ${LAPTOP_AND_DESKTOP_DECISION_BUTTON_CLASS} ${reviewLayout.compactHeightDecisionButton}`}
        >
          <AcceptIcon
            data-icon="inline-start"
            className={reviewLayout.compactHeightDecisionIcon}
            aria-hidden="true"
          />
        </Button>
        <span className="flex items-center gap-1 text-[11px] font-medium text-muted">
          {acceptCaption}
          <kbd className="hidden rounded border border-border/80 bg-card-muted px-1.5 py-0.5 text-[10px] font-mono font-semibold text-foreground/75 sm:inline-block">
            {interaction === "post" ? "↵" : "→"}
          </kbd>
        </span>
      </div>
    </div>
  );
}

export function CreativeEditAction({
  disabled = false,
  onEdit,
}: {
  disabled?: boolean;
  onEdit: () => void;
}) {
  return (
    <Button
      data-deck-control
      data-trending-edit-control
      data-trending-button="header-pill"
      type="button"
      variant="creative-edit"
      size="creative-edit"
      aria-label="Edit this creative (Press E)"
      title="Edit (E)"
      className={cn(
        TRENDING_HEADER_PILL_BUTTON_CLASS,
        "group transition-all duration-200 hover:border-white/50 hover:bg-card hover:text-foreground active:scale-[0.98]",
      )}
      disabled={disabled}
      onClick={onEdit}
    >
      <Pencil
        data-icon="inline-start"
        className="size-3.5 transition-transform duration-200 group-hover:-rotate-12 group-hover:scale-110"
        aria-hidden="true"
      />
      <span>Edit</span>
      <kbd className="hidden ml-1 rounded-full border border-border/80 bg-card-muted px-1.5 py-0.5 text-[10px] font-mono font-medium text-muted transition-colors group-hover:border-white/30 group-hover:text-primary sm:inline-block">
        E
      </kbd>
    </Button>
  );
}
