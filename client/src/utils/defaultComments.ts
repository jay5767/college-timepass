import type { AllowedReaction } from "@ctp/shared";

export type CommentEffectKind =
  | "radar"
  | "checkburst"
  | "echowave"
  | "shield"
  | "starburst"
  | "trophy";

export interface DefaultCommentTheme {
  label: AllowedReaction;
  effectKind: CommentEffectKind;
  accentHex: string;
  secondaryHex: string;
  pillClasses: string;
  iconColorClass: string;
  stageCardClasses: string;
  chatBadgeClasses: string;
  sound: "tap" | "success" | "tick" | "notify";
}

export const DEFAULT_COMMENT_THEMES: Record<AllowedReaction, DefaultCommentTheme> = {
  Sus: {
    label: "Sus",
    effectKind: "radar",
    accentHex: "#f43f5e",
    secondaryHex: "#fb7185",
    pillClasses:
      "border-rose-500/35 hover:border-rose-500 hover:bg-rose-500/10 text-rose-700 dark:text-rose-300",
    iconColorClass: "text-rose-500",
    stageCardClasses:
      "border-rose-500 bg-gradient-to-r from-rose-500/20 via-red-500/15 to-[var(--bg)] shadow-lg shadow-rose-500/25 text-rose-600 dark:text-rose-300",
    chatBadgeClasses:
      "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300",
    sound: "notify",
  },
  Agree: {
    label: "Agree",
    effectKind: "checkburst",
    accentHex: "#10b981",
    secondaryHex: "#34d399",
    pillClasses:
      "border-emerald-500/35 hover:border-emerald-500 hover:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    iconColorClass: "text-emerald-500",
    stageCardClasses:
      "border-emerald-500 bg-gradient-to-r from-emerald-500/20 via-teal-500/15 to-[var(--bg)] shadow-lg shadow-emerald-500/25 text-emerald-600 dark:text-emerald-300",
    chatBadgeClasses:
      "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    sound: "success",
  },
  Same: {
    label: "Same",
    effectKind: "echowave",
    accentHex: "#8b5cf6",
    secondaryHex: "#a78bfa",
    pillClasses:
      "border-violet-500/35 hover:border-violet-500 hover:bg-violet-500/10 text-violet-700 dark:text-violet-300",
    iconColorClass: "text-violet-500",
    stageCardClasses:
      "border-violet-500 bg-gradient-to-r from-violet-500/20 via-fuchsia-500/15 to-[var(--bg)] shadow-lg shadow-violet-500/25 text-violet-600 dark:text-violet-300",
    chatBadgeClasses:
      "border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300",
    sound: "tick",
  },
  "Not me": {
    label: "Not me",
    effectKind: "shield",
    accentHex: "#0ea5e9",
    secondaryHex: "#38bdf8",
    pillClasses:
      "border-sky-500/35 hover:border-sky-500 hover:bg-sky-500/10 text-sky-700 dark:text-sky-300",
    iconColorClass: "text-sky-500",
    stageCardClasses:
      "border-sky-500 bg-gradient-to-r from-sky-500/20 via-cyan-500/15 to-[var(--bg)] shadow-lg shadow-sky-500/25 text-sky-600 dark:text-sky-300",
    chatBadgeClasses:
      "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300",
    sound: "notify",
  },
  Nice: {
    label: "Nice",
    effectKind: "starburst",
    accentHex: "#f59e0b",
    secondaryHex: "#fbbf24",
    pillClasses:
      "border-amber-500/35 hover:border-amber-500 hover:bg-amber-500/10 text-amber-700 dark:text-amber-300",
    iconColorClass: "text-amber-500",
    stageCardClasses:
      "border-amber-500 bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-[var(--bg)] shadow-lg shadow-amber-500/25 text-amber-600 dark:text-amber-300",
    chatBadgeClasses:
      "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300",
    sound: "success",
  },
  GG: {
    label: "GG",
    effectKind: "trophy",
    accentHex: "#6366f1",
    secondaryHex: "#ec4899",
    pillClasses:
      "border-indigo-500/35 hover:border-indigo-500 hover:bg-gradient-to-r hover:from-indigo-500/15 hover:to-rose-500/15 text-indigo-700 dark:text-indigo-300",
    iconColorClass: "text-indigo-500",
    stageCardClasses:
      "border-indigo-500 bg-gradient-to-r from-indigo-500/25 via-fuchsia-500/20 to-amber-500/15 shadow-lg shadow-indigo-500/30 text-indigo-600 dark:text-indigo-200",
    chatBadgeClasses:
      "border-indigo-500/45 bg-gradient-to-r from-indigo-500/20 to-rose-500/20 text-indigo-700 dark:text-indigo-200",
    sound: "success",
  },
};

export function getCommentTheme(label: string): DefaultCommentTheme {
  if (label in DEFAULT_COMMENT_THEMES) {
    return DEFAULT_COMMENT_THEMES[label as AllowedReaction];
  }
  return DEFAULT_COMMENT_THEMES.GG;
}

/** Matches exact default quick comment typed into chat (case-insensitive, trailing !/. ignored). */
export function matchDefaultComment(rawText: string): AllowedReaction | null {
  const cleaned = rawText
    .trim()
    .toLowerCase()
    .replace(/[!?.]+$/g, "")
    .replace(/\s+/g, " ");
  switch (cleaned) {
    case "sus":
      return "Sus";
    case "agree":
      return "Agree";
    case "same":
      return "Same";
    case "not me":
      return "Not me";
    case "nice":
      return "Nice";
    case "gg":
      return "GG";
    default:
      return null;
  }
}
