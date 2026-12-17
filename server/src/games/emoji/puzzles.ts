import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { EmojiCategory, EmojiPuzzle, EmojiSettings } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const EMOJI_CATEGORIES: readonly EmojiCategory[] = [
  "Movies",
  "Bollywood",
  "Characters",
  "Phrases & Idioms",
  "Songs",
  "Objects",
  "Places",
  "Food",
] as const;

let cachedPuzzles: EmojiPuzzle[] | null = null;

function resolveDataDir(): string {
  const candidates = [
    path.resolve(process.cwd(), "data", "emoji"),
    path.resolve(process.cwd(), "..", "data", "emoji"),
    path.resolve(__dirname, "..", "..", "..", "..", "data", "emoji"),
    path.resolve(__dirname, "..", "..", "..", "data", "emoji"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "puzzles.json"))) {
      return dir;
    }
  }
  throw new Error("Unable to locate /data/emoji/puzzles.json");
}

export function loadEmojiPuzzles(): EmojiPuzzle[] {
  if (cachedPuzzles) return cachedPuzzles;
  const dir = resolveDataDir();
  const raw = JSON.parse(fs.readFileSync(path.join(dir, "puzzles.json"), "utf8")) as {
    puzzles: EmojiPuzzle[];
  };
  cachedPuzzles = raw.puzzles;
  return cachedPuzzles;
}

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function selectEmojiDeck(settings: EmojiSettings): EmojiPuzzle[] {
  const all = loadEmojiPuzzles();
  const allowed = new Set(
    settings.categories.length > 0 ? settings.categories : EMOJI_CATEGORIES
  );
  const filtered = all.filter((p) => allowed.has(p.category));
  const pool = filtered.length >= settings.rounds ? filtered : all;

  if (settings.difficulty === "ramp") {
    const d1 = shuffle(pool.filter((p) => p.difficulty === 1));
    const d2 = shuffle(pool.filter((p) => p.difficulty === 2));
    const d3 = shuffle(pool.filter((p) => p.difficulty === 3));

    const easyTarget = Math.max(1, Math.round(settings.rounds * 0.4));
    const medTarget = Math.max(1, Math.round(settings.rounds * 0.4));
    const hardTarget = Math.max(0, settings.rounds - easyTarget - medTarget);

    const chosen = [
      ...d1.slice(0, easyTarget),
      ...d2.slice(0, medTarget),
      ...d3.slice(0, hardTarget),
    ];
    if (chosen.length < settings.rounds) {
      const used = new Set(chosen.map((p) => p.id));
      chosen.push(...shuffle(pool.filter((p) => !used.has(p.id))).slice(0, settings.rounds - chosen.length));
    }
    return chosen.slice(0, settings.rounds);
  }

  const diffNum =
    settings.difficulty === "easy" ? 1 : settings.difficulty === "medium" ? 2 : 3;
  const match = shuffle(pool.filter((p) => p.difficulty === diffNum));
  const rest = shuffle(pool.filter((p) => p.difficulty !== diffNum));
  return [...match, ...rest].slice(0, settings.rounds);
}

/** Builds underscore blanks for an answer, optionally revealing each word's first letter. */
export function buildEmojiBlanks(answer: string, showFirstLetters: boolean): string {
  const words = answer.trim().split(/\s+/);
  return words
    .map((word) => {
      let seenFirstAlpha = false;
      return word
        .split("")
        .map((ch) => {
          if (/[A-Za-z0-9]/.test(ch)) {
            if (showFirstLetters && !seenFirstAlpha) {
              seenFirstAlpha = true;
              return ch.toUpperCase();
            }
            seenFirstAlpha = true;
            return "_";
          }
          return ch;
        })
        .join(" ");
    })
    .join("   ·   ");
}

function normalizePhrase(raw: string): { compact: string; words: string[] } {
  const cleaned = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`.&]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  return {
    compact: words.join(""),
    words,
  };
}

function stripLeadingArticles(words: string[]): string[] {
  if (words.length > 1 && ["the", "a", "an"].includes(words[0])) {
    return words.slice(1);
  }
  return words;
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

export function evaluateEmojiGuess(
  guess: string,
  puzzle: EmojiPuzzle
): "correct" | "close" | "wrong" {
  const g = normalizePhrase(guess);
  if (!g.compact) return "wrong";
  const gNoArt = stripLeadingArticles(g.words).join("");

  const candidates = [puzzle.answer, ...puzzle.aliases];
  let closeFound = false;

  for (const cand of candidates) {
    const c = normalizePhrase(cand);
    const cNoArt = stripLeadingArticles(c.words).join("");

    if (
      g.compact === c.compact ||
      (gNoArt.length >= 2 && gNoArt === cNoArt)
    ) {
      return "correct";
    }

    // Small 1-typo tolerance on 6+ character normalized targets
    if (c.compact.length >= 6 && Math.abs(g.compact.length - c.compact.length) <= 1) {
      if (levenshtein(g.compact, c.compact) <= 1) {
        return "correct";
      }
    }

    // "So close!" check (distance <= 2 on >=4 chars, or >=50% word overlap on multi-word phrases)
    const dist = levenshtein(g.compact, c.compact);
    if ((c.compact.length >= 4 && dist <= 2) || (c.compact.length >= 9 && dist <= 3)) {
      closeFound = true;
    }
    if (c.words.length >= 2 && g.words.length >= 1) {
      const cWordSet = new Set(c.words.filter((w) => w.length >= 3));
      const overlap = g.words.filter((w) => cWordSet.has(w)).length;
      if (overlap >= 1 && overlap >= Math.ceil(cWordSet.size * 0.5)) {
        closeFound = true;
      }
    }
  }

  return closeFound ? "close" : "wrong";
}
