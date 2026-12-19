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

export type AvatarMotionStyle =
  | "pirate-rock"
  | "katana-poise"
  | "wind-sway"
  | "flame-pulse"
  | "hero-bob"
  | "cool-tilt"
  | "lightning-snap"
  | "blossom-float"
  | "power-surge"
  | "zen-levitate"
  | "sun-breath"
  | "cute-tilt"
  | "thunder-buzz"
  | "blaze-stand"
  | "flutter-glide"
  | "infinity-float"
  | "curse-lean"
  | "smash-bounce"
  | "frost-sway"
  | "slime-jelly"
  | "assassin-dash"
  | "neko-nod"
  | "chill-vibe"
  | "pup-hop"
  | "panda-sway"
  | "moon-hover"
  | "cloud-drift"
  | "chibi-jump"
  | "royal-pulse";

export type AvatarFxStyle =
  | "none"
  | "gold-gleam"
  | "katana-slash"
  | "star-twinkle"
  | "fire-embers"
  | "rasen-ring"
  | "crimson-spiral"
  | "electric-zaps"
  | "sakura-petals"
  | "golden-ki"
  | "cosmic-orbit"
  | "warm-sparks"
  | "pink-hearts"
  | "bolt-flash"
  | "blaze-ring"
  | "butterfly-wing"
  | "infinity-halo"
  | "crimson-wave"
  | "emerald-arcs"
  | "frost-and-fire"
  | "aqua-shimmer"
  | "cyan-streak"
  | "sunglass-shine"
  | "bamboo-leaf"
  | "moon-halo"
  | "red-mist"
  | "royal-sparkles";

export interface AvatarPreset {
  id: string;
  label: string;
  bg: string;
  accent: string;
  glow: string;
  categories: readonly AvatarCategory[];
  motion: AvatarMotionStyle;
  fx: AvatarFxStyle;
}

export const AVATAR_CATALOG: readonly AvatarPreset[] = [
  // Row 0
  { id: "luffy", label: "Luffy", bg: "#7f1d1d", accent: "#facc15", glow: "#ef4444", categories: ["popular", "shonen"], motion: "pirate-rock", fx: "gold-gleam" },
  { id: "zoro", label: "Zoro", bg: "#064e3b", accent: "#4ade80", glow: "#10b981", categories: ["popular", "shonen", "cool"], motion: "katana-poise", fx: "katana-slash" },
  { id: "nami", label: "Nami", bg: "#9a3412", accent: "#fb923c", glow: "#f97316", categories: ["popular", "slice"], motion: "wind-sway", fx: "star-twinkle" },
  { id: "sanji", label: "Sanji", bg: "#713f12", accent: "#fde047", glow: "#eab308", categories: ["shonen", "cool"], motion: "cool-tilt", fx: "fire-embers" },
  { id: "chopper", label: "Chopper", bg: "#0369a1", accent: "#f9a8d4", glow: "#38bdf8", categories: ["popular", "chibi"], motion: "chibi-jump", fx: "pink-hearts" },
  { id: "ace", label: "Ace", bg: "#7c2d12", accent: "#fb923c", glow: "#ea580c", categories: ["shonen", "fantasy"], motion: "flame-pulse", fx: "fire-embers" },
  { id: "jollyroger", label: "Pirate Crest", bg: "#09090b", accent: "#e4e4e7", glow: "#a855f7", categories: ["others", "shonen"], motion: "pirate-rock", fx: "star-twinkle" },
  { id: "naruto", label: "Naruto", bg: "#92400e", accent: "#fde047", glow: "#f59e0b", categories: ["popular", "shonen"], motion: "hero-bob", fx: "rasen-ring" },
  { id: "sasuke", label: "Sasuke", bg: "#1e1b4b", accent: "#818cf8", glow: "#3b82f6", categories: ["popular", "shonen", "cool"], motion: "cool-tilt", fx: "electric-zaps" },
  { id: "itachi", label: "Itachi", bg: "#450a0a", accent: "#f43f5e", glow: "#e11d48", categories: ["popular", "cool"], motion: "zen-levitate", fx: "crimson-spiral" },
  { id: "kakashi", label: "Kakashi", bg: "#1e293b", accent: "#cbd5e1", glow: "#38bdf8", categories: ["popular", "cool"], motion: "lightning-snap", fx: "electric-zaps" },
  { id: "sakura", label: "Sakura", bg: "#831843", accent: "#f9a8d4", glow: "#ec4899", categories: ["slice", "shonen"], motion: "blossom-float", fx: "sakura-petals" },

  // Row 1
  { id: "boruto", label: "Boruto", bg: "#854d0e", accent: "#fde047", glow: "#eab308", categories: ["shonen"], motion: "hero-bob", fx: "bolt-flash" },
  { id: "madara", label: "Madara", bg: "#31102f", accent: "#ef4444", glow: "#dc2626", categories: ["cool", "fantasy"], motion: "curse-lean", fx: "crimson-wave" },
  { id: "minato", label: "Minato", bg: "#92400e", accent: "#fef08a", glow: "#facc15", categories: ["popular", "shonen"], motion: "assassin-dash", fx: "gold-gleam" },
  { id: "gaara", label: "Gaara", bg: "#7f1d1d", accent: "#fca5a5", glow: "#ef4444", categories: ["cool", "shonen"], motion: "zen-levitate", fx: "red-mist" },
  { id: "hinata", label: "Hinata", bg: "#3b0764", accent: "#e9d5ff", glow: "#a855f7", categories: ["popular", "slice"], motion: "cute-tilt", fx: "pink-hearts" },
  { id: "rocklee", label: "Rock Lee", bg: "#065f46", accent: "#6ee7b7", glow: "#10b981", categories: ["shonen"], motion: "smash-bounce", fx: "emerald-arcs" },
  { id: "goku", label: "Goku", bg: "#713f12", accent: "#fde047", glow: "#f97316", categories: ["popular", "shonen"], motion: "power-surge", fx: "golden-ki" },
  { id: "vegeta", label: "Vegeta", bg: "#1e3a8a", accent: "#93c5fd", glow: "#3b82f6", categories: ["shonen", "cool"], motion: "power-surge", fx: "electric-zaps" },
  { id: "uigoku", label: "UI Goku", bg: "#312e81", accent: "#e0e7ff", glow: "#818cf8", categories: ["popular", "cool", "fantasy"], motion: "infinity-float", fx: "cosmic-orbit" },

  // Row 2
  { id: "tanjiro", label: "Tanjiro", bg: "#14532d", accent: "#6ee7b7", glow: "#10b981", categories: ["popular", "shonen"], motion: "sun-breath", fx: "aqua-shimmer" },
  { id: "nezuko", label: "Nezuko", bg: "#701a75", accent: "#f5d0fe", glow: "#e879f9", categories: ["popular", "chibi", "fantasy"], motion: "cute-tilt", fx: "pink-hearts" },
  { id: "zenitsu", label: "Zenitsu", bg: "#854d0e", accent: "#fef08a", glow: "#facc15", categories: ["shonen", "chibi"], motion: "thunder-buzz", fx: "bolt-flash" },
  { id: "inosuke", label: "Inosuke", bg: "#164e63", accent: "#a5f3fc", glow: "#06b6d4", categories: ["shonen", "others"], motion: "smash-bounce", fx: "katana-slash" },
  { id: "rengoku", label: "Rengoku", bg: "#991b1b", accent: "#fde047", glow: "#f97316", categories: ["shonen", "fantasy"], motion: "blaze-stand", fx: "blaze-ring" },
  { id: "obanai", label: "Obanai", bg: "#18181b", accent: "#e4e4e7", glow: "#a855f7", categories: ["cool", "fantasy"], motion: "frost-sway", fx: "crimson-wave" },
  { id: "shinobu", label: "Shinobu", bg: "#4c1d95", accent: "#ddd6fe", glow: "#a78bfa", categories: ["fantasy", "slice"], motion: "flutter-glide", fx: "butterfly-wing" },
  { id: "giyu", label: "Giyu", bg: "#1e3a8a", accent: "#93c5fd", glow: "#3b82f6", categories: ["cool", "shonen"], motion: "zen-levitate", fx: "aqua-shimmer" },
  { id: "mitsuri", label: "Mitsuri", bg: "#831843", accent: "#fbcfe8", glow: "#f472b6", categories: ["slice"], motion: "blossom-float", fx: "sakura-petals" },
  { id: "tengen", label: "Tengen", bg: "#701a75", accent: "#f0abfc", glow: "#d946ef", categories: ["cool", "shonen"], motion: "cool-tilt", fx: "royal-sparkles" },
  { id: "muichiro", label: "Muichiro", bg: "#134e4a", accent: "#99f6e4", glow: "#14b8a6", categories: ["cool", "fantasy"], motion: "cloud-drift", fx: "aqua-shimmer" },

  // Row 3
  { id: "eren", label: "Eren", bg: "#422006", accent: "#fde68a", glow: "#d97706", categories: ["shonen", "cool"], motion: "flame-pulse", fx: "warm-sparks" },
  { id: "mikasa", label: "Mikasa", bg: "#1e293b", accent: "#f43f5e", glow: "#e11d48", categories: ["popular", "cool"], motion: "katana-poise", fx: "katana-slash" },
  { id: "levi", label: "Levi", bg: "#0f172a", accent: "#cbd5e1", glow: "#64748b", categories: ["popular", "cool"], motion: "assassin-dash", fx: "katana-slash" },
  { id: "armin", label: "Armin", bg: "#1e3a8a", accent: "#fde047", glow: "#38bdf8", categories: ["slice", "shonen"], motion: "wind-sway", fx: "star-twinkle" },
  { id: "gojo", label: "Gojo", bg: "#0f172a", accent: "#67e8f9", glow: "#06b6d4", categories: ["popular", "cool"], motion: "infinity-float", fx: "infinity-halo" },
  { id: "sukuna", label: "Sukuna", bg: "#450a0a", accent: "#fca5a5", glow: "#ef4444", categories: ["cool", "fantasy"], motion: "curse-lean", fx: "crimson-wave" },
  { id: "yuji", label: "Yuji", bg: "#7f1d1d", accent: "#fb7185", glow: "#f43f5e", categories: ["shonen"], motion: "smash-bounce", fx: "warm-sparks" },
  { id: "megumi", label: "Megumi", bg: "#0f172a", accent: "#60a5fa", glow: "#3b82f6", categories: ["cool", "fantasy"], motion: "cloud-drift", fx: "crimson-spiral" },
  { id: "nobara", label: "Nobara", bg: "#7c2d12", accent: "#fda4af", glow: "#fb7185", categories: ["shonen", "slice"], motion: "cool-tilt", fx: "pink-hearts" },
  { id: "kuroko", label: "Azure Hero", bg: "#1e3a8a", accent: "#93c5fd", glow: "#38bdf8", categories: ["cool"], motion: "wind-sway", fx: "cyan-streak" },

  // Row 4
  { id: "deku", label: "Deku", bg: "#065f46", accent: "#6ee7b7", glow: "#34d399", categories: ["popular", "shonen"], motion: "smash-bounce", fx: "emerald-arcs" },
  { id: "bakugo", label: "Bakugo", bg: "#7c2d12", accent: "#fde047", glow: "#f97316", categories: ["shonen", "cool"], motion: "power-surge", fx: "fire-embers" },
  { id: "todoroki", label: "Todoroki", bg: "#1e3a8a", accent: "#fca5a5", glow: "#38bdf8", categories: ["cool", "fantasy"], motion: "frost-sway", fx: "frost-and-fire" },
  { id: "allmight", label: "All Might", bg: "#854d0e", accent: "#fef08a", glow: "#facc15", categories: ["popular", "shonen"], motion: "royal-pulse", fx: "gold-gleam" },
  { id: "kirishima", label: "Kirishima", bg: "#991b1b", accent: "#fca5a5", glow: "#ef4444", categories: ["shonen"], motion: "blaze-stand", fx: "warm-sparks" },
  { id: "kaminari", label: "Kaminari", bg: "#854d0e", accent: "#fef08a", glow: "#eab308", categories: ["shonen", "slice"], motion: "thunder-buzz", fx: "bolt-flash" },
  { id: "asta", label: "Asta", bg: "#27272a", accent: "#d4d4d8", glow: "#a855f7", categories: ["shonen", "fantasy"], motion: "smash-bounce", fx: "crimson-wave" },
  { id: "yuno", label: "Yuno", bg: "#064e3b", accent: "#a7f3d0", glow: "#10b981", categories: ["fantasy", "cool"], motion: "flutter-glide", fx: "emerald-arcs" },
  { id: "blackbull", label: "Black Bull", bg: "#27272a", accent: "#fbbf24", glow: "#f59e0b", categories: ["fantasy", "others"], motion: "royal-pulse", fx: "warm-sparks" },
  { id: "lawliet", label: "L", bg: "#18181b", accent: "#cbd5e1", glow: "#8b5cf6", categories: ["cool", "slice"], motion: "zen-levitate", fx: "star-twinkle" },

  // Row 5
  { id: "rimuru", label: "Rimuru", bg: "#0c4a6e", accent: "#7dd3fc", glow: "#0ea5e9", categories: ["popular", "fantasy"], motion: "slime-jelly", fx: "aqua-shimmer" },
  { id: "killua", label: "Killua", bg: "#1e1b4b", accent: "#93c5fd", glow: "#60a5fa", categories: ["popular", "cool"], motion: "assassin-dash", fx: "electric-zaps" },
  { id: "gon", label: "Gon", bg: "#14532d", accent: "#86efac", glow: "#22c55e", categories: ["shonen"], motion: "hero-bob", fx: "emerald-arcs" },
  { id: "hisoka", label: "Hisoka", bg: "#581c87", accent: "#f472b6", glow: "#c084fc", categories: ["cool", "fantasy"], motion: "curse-lean", fx: "royal-sparkles" },
  { id: "kurapika", label: "Kurapika", bg: "#713f12", accent: "#fde047", glow: "#eab308", categories: ["cool", "shonen"], motion: "katana-poise", fx: "crimson-spiral" },
  { id: "nekochan", label: "Neko Girl", bg: "#881337", accent: "#fbcfe8", glow: "#f472b6", categories: ["slice", "chibi"], motion: "neko-nod", fx: "pink-hearts" },
  { id: "shadescat", label: "Chill Cat", bg: "#3f3f46", accent: "#fef3c7", glow: "#fbbf24", categories: ["slice", "others"], motion: "chill-vibe", fx: "sunglass-shine" },
  { id: "pupfluff", label: "Mochi Pup", bg: "#155e75", accent: "#cffafe", glow: "#22d3ee", categories: ["chibi", "others"], motion: "pup-hop", fx: "star-twinkle" },
  { id: "pandaboss", label: "Sensei Panda", bg: "#1e293b", accent: "#e2e8f0", glow: "#38bdf8", categories: ["cool", "others"], motion: "panda-sway", fx: "bamboo-leaf" },

  // Row 6
  { id: "chibinaruto", label: "Chibi Naruto", bg: "#92400e", accent: "#fde047", glow: "#f59e0b", categories: ["chibi", "popular"], motion: "chibi-jump", fx: "rasen-ring" },
  { id: "chibiluffy", label: "Chibi Luffy", bg: "#7f1d1d", accent: "#facc15", glow: "#ef4444", categories: ["chibi", "popular"], motion: "chibi-jump", fx: "gold-gleam" },
  { id: "chibigoku", label: "Chibi Goku", bg: "#7c2d12", accent: "#fde047", glow: "#f97316", categories: ["chibi"], motion: "chibi-jump", fx: "golden-ki" },
  { id: "chibideku", label: "Chibi Deku", bg: "#065f46", accent: "#6ee7b7", glow: "#34d399", categories: ["chibi"], motion: "smash-bounce", fx: "emerald-arcs" },
  { id: "chibigojo", label: "Chibi Gojo", bg: "#0f172a", accent: "#67e8f9", glow: "#06b6d4", categories: ["chibi", "popular"], motion: "infinity-float", fx: "infinity-halo" },
  { id: "chibizenitsu", label: "Chibi Zenitsu", bg: "#854d0e", accent: "#fef08a", glow: "#facc15", categories: ["chibi"], motion: "thunder-buzz", fx: "bolt-flash" },
  { id: "chibinezuko", label: "Chibi Nezuko", bg: "#701a75", accent: "#f5d0fe", glow: "#e879f9", categories: ["chibi"], motion: "cute-tilt", fx: "sakura-petals" },
  { id: "pixelcat", label: "Pixel Cat", bg: "#312e81", accent: "#c7d2fe", glow: "#818cf8", categories: ["chibi", "others"], motion: "pup-hop", fx: "star-twinkle" },
  { id: "moonronin", label: "Moon Ronin", bg: "#2e1065", accent: "#d8b4fe", glow: "#a855f7", categories: ["fantasy", "others"], motion: "moon-hover", fx: "moon-halo" },
  { id: "cloudcrest", label: "Red Cloud", bg: "#09090b", accent: "#ef4444", glow: "#dc2626", categories: ["cool", "others"], motion: "cloud-drift", fx: "red-mist" },
  { id: "royalcrown", label: "Neon Crown", bg: "#2e1065", accent: "#e879f9", glow: "#c026d3", categories: ["others", "cool"], motion: "royal-pulse", fx: "royal-sparkles" },

  // Fallback monochrome initials
  { id: "initials", label: "Initials", bg: "#27272a", accent: "#f4f4f5", glow: "#a1a1aa", categories: ["others"], motion: "chill-vibe", fx: "none" },
] as const;

export const DEFAULT_AVATAR_ID = "luffy";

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
