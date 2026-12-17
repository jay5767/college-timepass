import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type {
  ConcreteObscuringStyle,
  LogoBrandLoaded,
  LogoBrandRecord,
  LogoCategory,
  LogoSettings,
  ObscuringStyleSetting,
  PreparedLogoRound,
} from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const simpleIcons = require("simple-icons") as Record<
  string,
  { slug: string; title: string; path: string; hex: string }
>;

export const LOGO_CATEGORIES: readonly LogoCategory[] = [
  "Tech",
  "Food & Drink",
  "Fashion",
  "Automotive",
  "Entertainment",
  "Retail",
  "Finance",
  "Sports",
  "Social",
  "India",
] as const;

const OBSCURING_OPTIONS: ConcreteObscuringStyle[] = [
  "blur",
  "pixelate",
  "zoom_out",
  "partial_reveal",
];

function resolveDataDir(): string {
  const candidates = [
    path.resolve(process.cwd(), "data", "logos"),
    path.resolve(process.cwd(), "..", "data", "logos"),
    path.resolve(__dirname, "..", "..", "..", "..", "data", "logos"),
    path.resolve(__dirname, "..", "..", "..", "data", "logos"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "brands.json"))) {
      return dir;
    }
  }
  throw new Error("Unable to locate /data/logos/brands.json");
}

let cachedBrands: LogoBrandLoaded[] | null = null;

export function loadVerifiedBrands(): LogoBrandLoaded[] {
  if (cachedBrands) return cachedBrands;

  const dir = resolveDataDir();
  const raw = JSON.parse(fs.readFileSync(path.join(dir, "brands.json"), "utf8")) as {
    brands: LogoBrandRecord[];
  };

  const bySlug = new Map(
    Object.values(simpleIcons).map((icon) => [icon.slug, icon])
  );

  const loaded: LogoBrandLoaded[] = [];
  for (const item of raw.brands) {
    const icon = bySlug.get(item.id);
    if (!icon || !icon.path) continue;
    loaded.push({
      ...item,
      svgPath: icon.path,
      brandColor: `#${icon.hex}`,
    });
  }

  cachedBrands = loaded;
  return loaded;
}

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildOptionsForBrand(
  target: LogoBrandLoaded,
  allBrands: LogoBrandLoaded[]
): { options: [string, string, string, string]; correctIndex: number } {
  const sameCategory = shuffle(
    allBrands.filter((b) => b.id !== target.id && b.category === target.category)
  );
  const sameDiffOther = shuffle(
    allBrands.filter(
      (b) =>
        b.id !== target.id &&
        b.category !== target.category &&
        b.difficulty === target.difficulty
    )
  );
  const fallbackOthers = shuffle(
    allBrands.filter((b) => b.id !== target.id && b.category !== target.category)
  );

  const distractors: string[] = [];
  const usedNames = new Set([target.name.toLowerCase()]);

  for (const pool of [sameCategory, sameDiffOther, fallbackOthers]) {
    for (const candidate of pool) {
      if (distractors.length >= 3) break;
      const lower = candidate.name.toLowerCase();
      if (!usedNames.has(lower)) {
        usedNames.add(lower);
        distractors.push(candidate.name);
      }
    }
  }

  const combined = shuffle([target.name, ...distractors.slice(0, 3)]);
  return {
    options: combined as [string, string, string, string],
    correctIndex: combined.indexOf(target.name),
  };
}

function pickMode(
  answerStyle: LogoSettings["answerStyle"],
  difficulty: 1 | 2 | 3,
  roundIndex: number
): "multiple_choice" | "typed" {
  if (answerStyle === "multiple_choice") return "multiple_choice";
  if (answerStyle === "typed") return "typed";
  // Mixed by difficulty: easy & early rounds favor multiple choice, harder ones shift to typed
  if (difficulty === 1) return "multiple_choice";
  if (difficulty === 3) return "typed";
  return roundIndex % 2 === 1 ? "typed" : "multiple_choice";
}

function pickObscuring(
  setting: ObscuringStyleSetting,
  roundIndex: number
): ConcreteObscuringStyle {
  if (setting !== "mixed") return setting;
  return OBSCURING_OPTIONS[roundIndex % OBSCURING_OPTIONS.length];
}

export function selectLogoDeck(settings: LogoSettings): PreparedLogoRound[] {
  const allBrands = loadVerifiedBrands();
  const allowedCats = new Set(
    settings.categories.length > 0 ? settings.categories : LOGO_CATEGORIES
  );
  const pool = allBrands.filter((b) => allowedCats.has(b.category));
  const effectivePool = pool.length >= 4 ? pool : allBrands;

  let chosen: LogoBrandLoaded[] = [];
  if (settings.difficulty === "mixed_ramp") {
    const d1 = shuffle(effectivePool.filter((b) => b.difficulty === 1));
    const d2 = shuffle(effectivePool.filter((b) => b.difficulty === 2));
    const d3 = shuffle(effectivePool.filter((b) => b.difficulty === 3));

    const easyTarget = Math.max(1, Math.round(settings.rounds * 0.4));
    const medTarget = Math.max(1, Math.round(settings.rounds * 0.4));
    const hardTarget = Math.max(0, settings.rounds - easyTarget - medTarget);

    chosen.push(...d1.slice(0, easyTarget));
    chosen.push(...d2.slice(0, medTarget));
    chosen.push(...d3.slice(0, hardTarget));

    if (chosen.length < settings.rounds) {
      const used = new Set(chosen.map((b) => b.id));
      const extras = shuffle(effectivePool.filter((b) => !used.has(b.id)));
      chosen.push(...extras.slice(0, settings.rounds - chosen.length));
    }
  } else {
    const diffNum =
      settings.difficulty === "easy" ? 1 : settings.difficulty === "medium" ? 2 : 3;
    const matching = shuffle(effectivePool.filter((b) => b.difficulty === diffNum));
    const adjacent = shuffle(effectivePool.filter((b) => b.difficulty !== diffNum));
    chosen = [...matching, ...adjacent].slice(0, settings.rounds);
  }

  chosen = chosen.slice(0, settings.rounds);
  const obscuringOrder =
    settings.obscuringStyle === "mixed"
      ? shuffle(OBSCURING_OPTIONS)
      : ([settings.obscuringStyle] as ConcreteObscuringStyle[]);

  return chosen.map((brand, idx) => {
    const mode = pickMode(settings.answerStyle, brand.difficulty, idx);
    const obscuring =
      settings.obscuringStyle === "mixed"
        ? obscuringOrder[idx % obscuringOrder.length]
        : pickObscuring(settings.obscuringStyle, idx);
    const mc = mode === "multiple_choice" ? buildOptionsForBrand(brand, allBrands) : null;
    return {
      brand,
      mode,
      obscuring,
      options: mc ? mc.options : null,
      correctOptionIndex: mc ? mc.correctIndex : null,
      focalPoint: {
        x: Math.round(25 + Math.random() * 50),
        y: Math.round(25 + Math.random() * 50),
      },
    };
  });
}

const NOISE_SUFFIXES = new Set([
  "inc",
  "incorporated",
  "corp",
  "corporation",
  "co",
  "company",
  "ltd",
  "limited",
  "llc",
  "gmbh",
  "plc",
  "the",
  "group",
  "platforms",
  "motors",
]);

export function normalizeBrandString(input: string): string {
  const folded = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`.]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();

  const words = folded
    .split(/\s+/)
    .filter((w) => w.length > 0 && !NOISE_SUFFIXES.has(w));
  return words.join("");
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function isBrandGuessCorrect(guess: string, brand: LogoBrandLoaded): boolean {
  const normGuess = normalizeBrandString(guess);
  if (!normGuess) return false;

  const rawAlpha = guess
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  const candidates = [brand.name, ...brand.aliases];
  for (const cand of candidates) {
    const normCand = normalizeBrandString(cand);
    const rawCand = cand
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

    if (normGuess === normCand || (rawAlpha && rawAlpha === rawCand)) {
      return true;
    }
    if (normCand.length >= 6 && Math.abs(normGuess.length - normCand.length) <= 1) {
      if (levenshtein(normGuess, normCand) <= 1) {
        return true;
      }
    }
  }
  return false;
}

export function buildBrandPattern(name: string): string {
  return name
    .split("")
    .map((ch) => {
      if (ch === " ") return "  ";
      if (/[A-Za-z0-9]/.test(ch)) return "_";
      return ch;
    })
    .join(" ");
}

export function extractFirstLetter(name: string): string {
  const match = name.match(/[A-Za-z0-9]/);
  return match ? match[0].toUpperCase() : name[0]?.toUpperCase() ?? "?";
}
