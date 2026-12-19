export type AvatarCategory =
  | "popular"
  | "shonen"
  | "slice"
  | "fantasy"
  | "cool"
  | "chibi"
  | "others";

export interface AvatarCategoryTab {
  id: AvatarCategory;
  label: string;
}

export const AVATAR_CATEGORY_TABS: readonly AvatarCategoryTab[] = [
  { id: "popular", label: "Popular" },
  { id: "shonen", label: "Shonen" },
  { id: "slice", label: "Slice of Life" },
  { id: "fantasy", label: "Fantasy" },
  { id: "cool", label: "Cool" },
  { id: "chibi", label: "Chibi" },
  { id: "others", label: "Others" },
] as const;

export interface AvatarPreset {
  id: string;
  label: string;
  bg: string;
  accent: string;
  glow: string;
  categories: readonly AvatarCategory[];
}

export const AVATAR_CATALOG: readonly AvatarPreset[] = [
  {
    id: "strawhat",
    label: "Straw Cap",
    bg: "#7f1d1d",
    accent: "#facc15",
    glow: "#ef4444",
    categories: ["popular", "shonen"],
  },
  {
    id: "ronin",
    label: "Blade Ronin",
    bg: "#064e3b",
    accent: "#4ade80",
    glow: "#10b981",
    categories: ["popular", "shonen", "cool"],
  },
  {
    id: "navigator",
    label: "Navigator",
    bg: "#9a3412",
    accent: "#fb923c",
    glow: "#f97316",
    categories: ["popular", "slice"],
  },
  {
    id: "firefist",
    label: "Flame Ace",
    bg: "#7c2d12",
    accent: "#fb923c",
    glow: "#ea580c",
    categories: ["shonen", "fantasy"],
  },
  {
    id: "shinobi",
    label: "Leaf Ninja",
    bg: "#92400e",
    accent: "#fde047",
    glow: "#f59e0b",
    categories: ["popular", "shonen"],
  },
  {
    id: "crimsonninja",
    label: "Scarlet Eye",
    bg: "#1e1b4b",
    accent: "#f43f5e",
    glow: "#e11d48",
    categories: ["popular", "shonen", "cool"],
  },
  {
    id: "copyninja",
    label: "Mask Sensei",
    bg: "#1e293b",
    accent: "#cbd5e1",
    glow: "#38bdf8",
    categories: ["popular", "cool"],
  },
  {
    id: "cherrykuno",
    label: "Sakura Kuno",
    bg: "#831843",
    accent: "#f9a8d4",
    glow: "#ec4899",
    categories: ["shonen", "slice"],
  },
  {
    id: "saiyan",
    label: "Aura Fighter",
    bg: "#713f12",
    accent: "#fde047",
    glow: "#eab308",
    categories: ["popular", "shonen"],
  },
  {
    id: "ultrainstinct",
    label: "Silver Aura",
    bg: "#312e81",
    accent: "#e0e7ff",
    glow: "#818cf8",
    categories: ["cool", "fantasy"],
  },
  {
    id: "sunslayer",
    label: "Sun Slayer",
    bg: "#14532d",
    accent: "#6ee7b7",
    glow: "#10b981",
    categories: ["popular", "shonen"],
  },
  {
    id: "bamboosister",
    label: "Bamboo Girl",
    bg: "#701a75",
    accent: "#f5d0fe",
    glow: "#e879f9",
    categories: ["popular", "chibi"],
  },
  {
    id: "thunderkid",
    label: "Bolt Kid",
    bg: "#854d0e",
    accent: "#fef08a",
    glow: "#facc15",
    categories: ["shonen", "chibi"],
  },
  {
    id: "flamepillar",
    label: "Blaze Pillar",
    bg: "#991b1b",
    accent: "#fde047",
    glow: "#f97316",
    categories: ["shonen", "fantasy"],
  },
  {
    id: "butterfly",
    label: "Morpho",
    bg: "#4c1d95",
    accent: "#ddd6fe",
    glow: "#a78bfa",
    categories: ["fantasy", "slice"],
  },
  {
    id: "sixeyes",
    label: "Six Eyes",
    bg: "#0f172a",
    accent: "#67e8f9",
    glow: "#06b6d4",
    categories: ["popular", "cool"],
  },
  {
    id: "curseking",
    label: "Cursed King",
    bg: "#450a0a",
    accent: "#fca5a5",
    glow: "#ef4444",
    categories: ["cool", "fantasy"],
  },
  {
    id: "heroic",
    label: "Smash Hero",
    bg: "#065f46",
    accent: "#6ee7b7",
    glow: "#34d399",
    categories: ["shonen", "chibi"],
  },
  {
    id: "frostfire",
    label: "Frost Fire",
    bg: "#1e3a8a",
    accent: "#fca5a5",
    glow: "#38bdf8",
    categories: ["cool", "fantasy"],
  },
  {
    id: "slime",
    label: "Azure Slime",
    bg: "#0c4a6e",
    accent: "#7dd3fc",
    glow: "#0ea5e9",
    categories: ["popular", "fantasy"],
  },
  {
    id: "silverbolt",
    label: "Bolt Assassin",
    bg: "#1e1b4b",
    accent: "#93c5fd",
    glow: "#60a5fa",
    categories: ["popular", "cool"],
  },
  {
    id: "nekochan",
    label: "Neko Chan",
    bg: "#881337",
    accent: "#fbcfe8",
    glow: "#f472b6",
    categories: ["slice", "chibi"],
  },
  {
    id: "shadescat",
    label: "Chill Cat",
    bg: "#3f3f46",
    accent: "#fef3c7",
    glow: "#fbbf24",
    categories: ["slice", "others"],
  },
  {
    id: "pupfluff",
    label: "Mochi Pup",
    bg: "#155e75",
    accent: "#cffafe",
    glow: "#22d3ee",
    categories: ["chibi", "others"],
  },
  {
    id: "pandaboss",
    label: "Sensei Panda",
    bg: "#1e293b",
    accent: "#e2e8f0",
    glow: "#38bdf8",
    categories: ["cool", "others"],
  },
  {
    id: "moonronin",
    label: "Moon Ronin",
    bg: "#2e1065",
    accent: "#d8b4fe",
    glow: "#a855f7",
    categories: ["fantasy", "others"],
  },
  {
    id: "cloudcrest",
    label: "Red Cloud",
    bg: "#09090b",
    accent: "#ef4444",
    glow: "#dc2626",
    categories: ["cool", "others"],
  },
  {
    id: "initials",
    label: "Initials",
    bg: "#27272a",
    accent: "#f4f4f5",
    glow: "#a1a1aa",
    categories: ["others"],
  },
] as const;

export const DEFAULT_AVATAR_ID = "strawhat";

export const MAX_CUSTOM_AVATAR_LENGTH = 28_000;

const CUSTOM_AVATAR_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const AVATAR_ID_SET = new Set(AVATAR_CATALOG.map((a) => a.id));

export function isCustomAvatarDataUrl(id: unknown): id is `data:image/${string}` {
  return (
    typeof id === "string" &&
    id.length >= 30 &&
    id.length <= MAX_CUSTOM_AVATAR_LENGTH &&
    CUSTOM_AVATAR_RE.test(id)
  );
}

export function isValidAvatarId(id: string | undefined | null): id is string {
  return typeof id === "string" && (AVATAR_ID_SET.has(id) || isCustomAvatarDataUrl(id));
}

export function sanitizeAvatarId(id?: string | null): string {
  if (typeof id === "string") {
    const trimmed = id.trim();
    if (isCustomAvatarDataUrl(trimmed)) return trimmed;
    const lower = trimmed.toLowerCase();
    if (AVATAR_ID_SET.has(lower)) return lower;
  }
  return "initials";
}

export function getAvatarPreset(id?: string | null): AvatarPreset {
  const safeId = sanitizeAvatarId(id);
  return AVATAR_CATALOG.find((a) => a.id === safeId) ?? AVATAR_CATALOG[AVATAR_CATALOG.length - 1];
}
