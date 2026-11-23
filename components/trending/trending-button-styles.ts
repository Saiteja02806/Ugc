/**
 * Trending-only button corner-radius tokens.
 *
 * Scoped strictly to the Trending workspace and its Trending-only dialogs and
 * editors so shared primitives (`components/ui/button.tsx`) and every other
 * screen in the application stay untouched.
 */
export const TRENDING_HEADER_PILL_BUTTON_CLASS = "rounded-full px-4";

export const TRENDING_HEADER_COMPACT_PILL_BUTTON_CLASS = "rounded-full px-3.5";

export const TRENDING_ACTION_BUTTON_CLASS = "rounded-[14px]";

/**
 * Applies the soft 14px corner radius to rectangular `Button` / `DialogClose`
 * primitives inside a Trending surface while preserving full-pill header
 * controls, circular Skip/Schedule decision buttons, and any explicit
 * `rounded-full` button.
 */
export const TRENDING_BUTTON_SURFACE_CLASS =
  "[&_[data-slot=button]:not([data-trending-button=header-pill]):not([data-trending-button=decision-circle]):not(.rounded-full)]:rounded-[14px] [&_[data-slot=dialog-close]:not(.rounded-full)]:rounded-[14px]";
