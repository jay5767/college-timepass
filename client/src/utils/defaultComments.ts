import type { AllowedReaction } from "@ctp/shared";

export type CommentEffectKind =
  | "radar"
  | "checkburst"
  | "echowave"
  | "shield"
  | "starburst"
  | "trophy"
  | "laughbounce"
  | "lshake"
  | "flameburst"
  | "ghostfloat"
  | "capbuzz"
  | "crownpop";

export interface DefaultCommentTheme {
  label: AllowedReaction;
  effectKind: CommentEffectKind;
  accentHex: string;
  secondaryHex: string;
  pillClasses: string;
  iconColorClass: string;
  stageCardClasses: string;
  chatBadgeClasses: string;
  sound: "tap" | "success" | "tick" | "notify" | "error";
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
  LUL: {
    label: "LUL",
    effectKind: "laughbounce",
    accentHex: "#eab308",
    secondaryHex: "#ec4899",
    pillClasses:
      "border-yellow-500/40 hover:border-yellow-500 hover:bg-yellow-500/15 text-yellow-700 dark:text-yellow-300",
    iconColorClass: "text-yellow-500",
    stageCardClasses:
      "border-yellow-400 bg-gradient-to-r from-yellow-500/25 via-amber-500/20 to-pink-500/15 shadow-lg shadow-yellow-500/30 text-yellow-700 dark:text-yellow-200",
    chatBadgeClasses:
      "border-yellow-500/45 bg-yellow-500/15 text-yellow-700 dark:text-yellow-200",
    sound: "tick",
  },
  Loser: {
    label: "Loser",
    effectKind: "lshake",
    accentHex: "#dc2626",
    secondaryHex: "#f97316",
    pillClasses:
      "border-red-500/40 hover:border-red-500 hover:bg-red-500/15 text-red-700 dark:text-red-300",
    iconColorClass: "text-red-500",
    stageCardClasses:
      "border-red-500 bg-gradient-to-r from-red-600/25 via-rose-500/20 to-[var(--bg)] shadow-lg shadow-red-500/30 text-red-600 dark:text-red-300",
    chatBadgeClasses:
      "border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300",
    sound: "error",
  },
  Clutch: {
    label: "Clutch",
    effectKind: "flameburst",
    accentHex: "#f97316",
    secondaryHex: "#fbbf24",
    pillClasses:
      "border-orange-500/40 hover:border-orange-500 hover:bg-orange-500/15 text-orange-700 dark:text-orange-300",
    iconColorClass: "text-orange-500",
    stageCardClasses:
      "border-orange-500 bg-gradient-to-r from-orange-500/25 via-amber-500/20 to-rose-500/15 shadow-lg shadow-orange-500/30 text-orange-600 dark:text-orange-200",
    chatBadgeClasses:
      "border-orange-500/45 bg-orange-500/15 text-orange-700 dark:text-orange-200",
    sound: "success",
  },
  RIP: {
    label: "RIP",
    effectKind: "ghostfloat",
    accentHex: "#64748b",
    secondaryHex: "#a855f7",
    pillClasses:
      "border-slate-500/40 hover:border-purple-500 hover:bg-purple-500/10 text-slate-700 dark:text-slate-300",
    iconColorClass: "text-purple-500",
    stageCardClasses:
      "border-purple-500 bg-gradient-to-r from-slate-600/25 via-purple-600/20 to-[var(--bg)] shadow-lg shadow-purple-500/25 text-slate-800 dark:text-purple-200",
    chatBadgeClasses:
      "border-purple-500/40 bg-purple-500/15 text-slate-800 dark:text-purple-200",
    sound: "notify",
  },
  Cap: {
    label: "Cap",
    effectKind: "capbuzz",
    accentHex: "#ef4444",
    secondaryHex: "#38bdf8",
    pillClasses:
      "border-rose-500/35 hover:border-sky-500 hover:bg-rose-500/10 text-rose-700 dark:text-rose-300",
    iconColorClass: "text-rose-500",
    stageCardClasses:
      "border-rose-500 bg-gradient-to-r from-rose-500/25 via-sky-500/15 to-[var(--bg)] shadow-lg shadow-rose-500/25 text-rose-600 dark:text-rose-200",
    chatBadgeClasses:
      "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-200",
    sound: "notify",
  },
  GOAT: {
    label: "GOAT",
    effectKind: "crownpop",
    accentHex: "#eab308",
    secondaryHex: "#10b981",
    pillClasses:
      "border-amber-500/40 hover:border-amber-400 hover:bg-amber-500/15 text-amber-700 dark:text-amber-300",
    iconColorClass: "text-amber-500",
    stageCardClasses:
      "border-amber-400 bg-gradient-to-r from-amber-500/30 via-yellow-500/20 to-emerald-500/15 shadow-lg shadow-amber-500/30 text-amber-700 dark:text-amber-200",
    chatBadgeClasses:
      "border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-200",
    sound: "success",
  },
  Cooked: {
    label: "Cooked",
    effectKind: "flameburst",
    accentHex: "#ea580c",
    secondaryHex: "#ef4444",
    pillClasses:
      "border-orange-600/40 hover:border-red-500 hover:bg-orange-500/15 text-orange-700 dark:text-orange-300",
    iconColorClass: "text-orange-600",
    stageCardClasses:
      "border-orange-600 bg-gradient-to-r from-orange-600/25 via-red-500/20 to-[var(--bg)] shadow-lg shadow-orange-600/30 text-orange-700 dark:text-orange-200",
    chatBadgeClasses:
      "border-orange-600/45 bg-orange-500/15 text-orange-700 dark:text-orange-200",
    sound: "error",
  },
  W: {
    label: "W",
    effectKind: "crownpop",
    accentHex: "#22c55e",
    secondaryHex: "#eab308",
    pillClasses:
      "border-emerald-500/40 hover:border-emerald-500 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    iconColorClass: "text-emerald-500",
    stageCardClasses:
      "border-emerald-500 bg-gradient-to-r from-emerald-500/25 via-lime-500/20 to-amber-500/15 shadow-lg shadow-emerald-500/30 text-emerald-700 dark:text-emerald-200",
    chatBadgeClasses:
      "border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200",
    sound: "success",
  },
  L: {
    label: "L",
    effectKind: "lshake",
    accentHex: "#e11d48",
    secondaryHex: "#f43f5e",
    pillClasses:
      "border-rose-600/40 hover:border-rose-600 hover:bg-rose-600/15 text-rose-700 dark:text-rose-300",
    iconColorClass: "text-rose-600",
    stageCardClasses:
      "border-rose-600 bg-gradient-to-r from-rose-600/25 via-red-500/20 to-[var(--bg)] shadow-lg shadow-rose-600/30 text-rose-700 dark:text-rose-200",
    chatBadgeClasses:
      "border-rose-600/45 bg-rose-600/15 text-rose-700 dark:text-rose-200",
    sound: "error",
  },
  hahahha: {
    label: "hahahha",
    effectKind: "laughbounce",
    accentHex: "#f59e0b",
    secondaryHex: "#fbbf24",
    pillClasses:
      "border-amber-500/40 hover:border-amber-500 hover:bg-amber-500/15 text-amber-700 dark:text-amber-300",
    iconColorClass: "text-amber-500",
    stageCardClasses:
      "border-amber-500 bg-[var(--surface)] shadow-md text-amber-700 dark:text-amber-200",
    chatBadgeClasses:
      "border-amber-500/45 bg-amber-500/15 text-amber-700 dark:text-amber-200",
    sound: "success",
  },
  looserr: {
    label: "looserr",
    effectKind: "lshake",
    accentHex: "#e11d48",
    secondaryHex: "#f43f5e",
    pillClasses:
      "border-rose-500/40 hover:border-rose-500 hover:bg-rose-500/15 text-rose-700 dark:text-rose-300",
    iconColorClass: "text-rose-500",
    stageCardClasses:
      "border-rose-500 bg-[var(--surface)] shadow-md text-rose-700 dark:text-rose-200",
    chatBadgeClasses:
      "border-rose-500/45 bg-rose-500/15 text-rose-700 dark:text-rose-200",
    sound: "error",
  },
  "cmon bruh": {
    label: "cmon bruh",
    effectKind: "capbuzz",
    accentHex: "#8b5cf6",
    secondaryHex: "#a78bfa",
    pillClasses:
      "border-violet-500/40 hover:border-violet-500 hover:bg-violet-500/15 text-violet-700 dark:text-violet-300",
    iconColorClass: "text-violet-500",
    stageCardClasses:
      "border-violet-500 bg-[var(--surface)] shadow-md text-violet-700 dark:text-violet-200",
    chatBadgeClasses:
      "border-violet-500/45 bg-violet-500/15 text-violet-700 dark:text-violet-200",
    sound: "notify",
  },
  stupid: {
    label: "stupid",
    effectKind: "lshake",
    accentHex: "#ef4444",
    secondaryHex: "#f87171",
    pillClasses:
      "border-red-500/40 hover:border-red-500 hover:bg-red-500/15 text-red-700 dark:text-red-300",
    iconColorClass: "text-red-500",
    stageCardClasses:
      "border-red-500 bg-[var(--surface)] shadow-md text-red-700 dark:text-red-200",
    chatBadgeClasses:
      "border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-200",
    sound: "error",
  },
};

export function getCommentTheme(label: string): DefaultCommentTheme {
  if (label in DEFAULT_COMMENT_THEMES) {
    return DEFAULT_COMMENT_THEMES[label as AllowedReaction];
  }
  return DEFAULT_COMMENT_THEMES.GG;
}

/** Matches quick reaction comments typed into chat (case-insensitive, trailing !/. ignored, includes slang aliases like Looser/LOL). */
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
    case "lul":
    case "lol":
    case "lmao":
    case "haha":
      return "LUL";
    case "loser":
    case "looser":
      return "Loser";
    case "clutch":
      return "Clutch";
    case "rip":
      return "RIP";
    case "cap":
    case "no cap":
      return "Cap";
    case "goat":
      return "GOAT";
    case "cooked":
      return "Cooked";
    case "w":
      return "W";
    case "l":
      return "L";
    case "hahahha":
    case "hahaha":
      return "hahahha";
    case "looserr":
      return "looserr";
    case "cmon bruh":
    case "come on bruh":
      return "cmon bruh";
    case "stupid":
      return "stupid";
    default:
      return null;
  }
}
