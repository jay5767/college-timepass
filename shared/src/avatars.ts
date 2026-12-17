export interface AvatarPreset {
  id: string;
  label: string;
  bg: string;
  accent: string;
}

export const AVATAR_CATALOG: readonly AvatarPreset[] = [
  { id: "fox", label: "Fox", bg: "#ea580c", accent: "#ffedd5" },
  { id: "cat", label: "Cat", bg: "#db2777", accent: "#fce7f3" },
  { id: "panda", label: "Panda", bg: "#059669", accent: "#d1fae5" },
  { id: "owl", label: "Owl", bg: "#4f46e5", accent: "#e0e7ff" },
  { id: "alien", label: "Alien", bg: "#65a30d", accent: "#ecfccb" },
  { id: "robot", label: "Bot", bg: "#0891b2", accent: "#cffafe" },
  { id: "ghost", label: "Ghost", bg: "#7c3aed", accent: "#ede9fe" },
  { id: "ninja", label: "Ninja", bg: "#e11d48", accent: "#ffe4e6" },
  { id: "astro", label: "Astro", bg: "#2563eb", accent: "#dbeafe" },
  { id: "crown", label: "Royal", bg: "#ca8a04", accent: "#fef9c3" },
  { id: "bolt", label: "Spark", bg: "#0d9488", accent: "#ccfbf1" },
  { id: "dragon", label: "Dragon", bg: "#15803d", accent: "#bbf7d0" },
  { id: "unicorn", label: "Unicorn", bg: "#c026d3", accent: "#fae8ff" },
  { id: "frog", label: "Frog", bg: "#16a34a", accent: "#dcfce7" },
  { id: "bear", label: "Bear", bg: "#b45309", accent: "#fde68a" },
  { id: "wolf", label: "Wolf", bg: "#4338ca", accent: "#c7d2fe" },
  { id: "devil", label: "Imp", bg: "#be123c", accent: "#fecdd3" },
  { id: "angel", label: "Halo", bg: "#0284c7", accent: "#e0f2fe" },
  { id: "wizard", label: "Mage", bg: "#6d28d9", accent: "#ddd6fe" },
  { id: "pirate", label: "Pirate", bg: "#0f766e", accent: "#99f6e4" },
  { id: "phoenix", label: "Flame", bg: "#dc2626", accent: "#fed7aa" },
  { id: "koala", label: "Koala", bg: "#475569", accent: "#e2e8f0" },
  { id: "octopus", label: "Octo", bg: "#e11d48", accent: "#fecdd3" },
  { id: "initials", label: "Initials", bg: "#27272a", accent: "#f4f4f5" },
] as const;

export const DEFAULT_AVATAR_ID = "fox";

const AVATAR_ID_SET = new Set(AVATAR_CATALOG.map((a) => a.id));

export function isValidAvatarId(id: string | undefined | null): id is string {
  return typeof id === "string" && AVATAR_ID_SET.has(id);
}

export function sanitizeAvatarId(id?: string | null): string {
  if (typeof id === "string") {
    const trimmed = id.trim().toLowerCase();
    if (AVATAR_ID_SET.has(trimmed)) return trimmed;
  }
  return "initials";
}

export function getAvatarPreset(id?: string | null): AvatarPreset {
  const safeId = sanitizeAvatarId(id);
  return AVATAR_CATALOG.find((a) => a.id === safeId) ?? AVATAR_CATALOG[AVATAR_CATALOG.length - 1];
}
