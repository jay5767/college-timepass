import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../../data/DataLoader.js";

export interface WordChainDictionary {
  baseWords: Set<string>;
  genzWords: Set<string>;
}

let cachedDict: WordChainDictionary | null = null;

function readLinesIntoSet(filePath: string, target: Set<string>): void {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    const w = line.trim().toLowerCase();
    if (w.length >= 2 && /^[a-z]+$/.test(w)) {
      target.add(w);
    }
  }
}

export function getWordChainDictionary(): WordChainDictionary {
  if (cachedDict) return cachedDict;

  const dir = path.join(DATA_DIR, "wordchain");
  const baseWords = new Set<string>();
  readLinesIntoSet(path.join(dir, "enable1.txt"), baseWords);
  readLinesIntoSet(path.join(dir, "words_alpha.txt"), baseWords);

  const extrasPath = path.join(dir, "extras.json");
  if (fs.existsSync(extrasPath)) {
    const parsed = JSON.parse(fs.readFileSync(extrasPath, "utf8")) as { words: string[] };
    for (const raw of parsed.words ?? []) {
      const w = raw.trim().toLowerCase();
      if (w.length >= 2 && /^[a-z]+$/.test(w)) {
        baseWords.add(w);
      }
    }
  }

  const genzWords = new Set<string>();
  const genzPath = path.join(dir, "genz.json");
  if (fs.existsSync(genzPath)) {
    const parsed = JSON.parse(fs.readFileSync(genzPath, "utf8")) as { words: string[] };
    for (const raw of parsed.words ?? []) {
      const w = raw.trim().toLowerCase();
      if (w.length >= 2 && /^[a-z]+$/.test(w)) {
        genzWords.add(w);
      }
    }
  }

  cachedDict = { baseWords, genzWords };
  return cachedDict;
}

export function isValidDictionaryWord(word: string, allowGenZ: boolean): boolean {
  const dict = getWordChainDictionary();
  const w = word.trim().toLowerCase();
  if (dict.baseWords.has(w)) return true;
  if (allowGenZ && dict.genzWords.has(w)) return true;
  return false;
}

// Weighted common starting letters (avoids Q, X, Z, J, K, V, Y)
const WEIGHTED_START_POOL =
  "AAAAAABBBBCCCCCCDDDDDEEEEEFFFFGGGGHHHHIIIILLLLMMMMNNNNOOOOPPPPRRRRRRSSSSSSTTTTTTUUUWW";

export function pickWeightedLetter(banned: Set<string> = new Set()): string {
  const allowed = Array.from(WEIGHTED_START_POOL).filter((ch) => !banned.has(ch));
  if (allowed.length === 0) return "A";
  return allowed[Math.floor(Math.random() * allowed.length)];
}
