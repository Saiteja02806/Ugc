"use client";
import { ArrowDown, Heart } from "lucide-react";
import styles from "./trending-swipe-guide.module.css";

/**
 * The parent consumes the acknowledgement before deciding the post.
 *
 * One instruction, one outcome: the guide used to name a second, differently
 * worded promise for the same gesture, which left users unsure whether the
 * heart posts immediately. It now states that nothing posts until the account
 * and time are chosen, which is true for every format (Carousel, Text on
 * screen and Reaction Reel open the scheduling step; a Hook opens its composer
 * first).
 */
export function TrendingSwipeGuide({ demo = false }: { demo?: boolean }) {
  return <div data-trending-swipe-guide role="status" aria-live="polite"
    className="pointer-events-none absolute inset-0 z-40 flex select-none flex-col items-center justify-center gap-6 rounded-[20px] bg-black/60 px-6 text-center text-white backdrop-blur-[16px]">
    <div className="flex flex-col items-center gap-2">
      <div data-trending-guide-heart className={styles.heartStage} aria-hidden="true">
        <span className={styles.tapRipple} />
        <span className={`${styles.tapRipple} ${styles.secondTap}`} />
        <Heart className={styles.heart} fill="currentColor" strokeWidth={0} />
      </div>
      <span className="text-base font-semibold">Double-tap to schedule</span>
      <span className="text-xs text-white/75">{demo ? "Preview how you’ll choose posts for scheduling." : "Nothing posts until you choose the account and time."}</span>
    </div>
    <div className="flex items-center gap-2 text-sm font-medium"><ArrowDown className="size-5" aria-hidden="true" /> Scroll to skip</div>
    <span className="rounded-full border border-white/25 bg-black/40 px-4 py-2 text-xs text-white/85">Tap once to start</span>
  </div>;
}
