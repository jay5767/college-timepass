import { loadJsonData } from "../../data/DataLoader.js";
import type {
  PreparedQuestion,
  TriviaQuestionFile,
  TriviaQuestionRecord,
} from "./types.js";

export interface TriviaCategoryDescriptor {
  slug: string;
  name: string;
  region: "world" | "india";
}

export const TRIVIA_CATEGORY_LIST: TriviaCategoryDescriptor[] = [
  { slug: "science", name: "Science", region: "world" },
  { slug: "history", name: "History", region: "world" },
  { slug: "geography", name: "Geography", region: "world" },
  { slug: "sports", name: "Sports", region: "world" },
  { slug: "technology", name: "Technology", region: "world" },
  { slug: "movies", name: "Movies", region: "world" },
  { slug: "general-knowledge", name: "General Knowledge", region: "world" },
  { slug: "indian-history", name: "Indian History", region: "india" },
  { slug: "constitution-polity", name: "Constitution & Polity", region: "india" },
  { slug: "geography-of-india", name: "Geography of India", region: "india" },
  { slug: "bollywood", name: "Bollywood", region: "india" },
  { slug: "cricket-ipl", name: "Cricket & IPL", region: "india" },
  { slug: "festivals-culture", name: "Festivals & Culture", region: "india" },
  { slug: "food", name: "Food", region: "india" },
  { slug: "mythology", name: "Mythology", region: "india" },
  { slug: "isro-indian-science", name: "ISRO & Indian Science", region: "india" },
  { slug: "picture-quiz", name: "Picture Quiz", region: "world" },
];

let cachedBanks: Map<string, TriviaQuestionRecord[]> | null = null;

export function loadAllTriviaBanks(): Map<string, TriviaQuestionRecord[]> {
  if (cachedBanks) return cachedBanks;
  const map = new Map<string, TriviaQuestionRecord[]>();
  for (const cat of TRIVIA_CATEGORY_LIST) {
    const file = loadJsonData<TriviaQuestionFile>(`trivia/${cat.slug}.json`);
    map.set(cat.slug, file.questions);
  }
  cachedBanks = map;
  return map;
}

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Shuffles the 4 options ONCE on the server so all clients see an identical order
 * while preserving the exact answerIndex.
 */
export function prepareQuestion(q: TriviaQuestionRecord, rng: () => number = Math.random): PreparedQuestion {
  const tagged = q.options.map((text, idx) => ({
    text,
    isCorrect: idx === q.answerIndex,
  }));
  const shuffled = shuffleArray(tagged, rng);
  return {
    id: q.id,
    category: q.category,
    difficulty: q.difficulty,
    region: q.region,
    question: q.question,
    options: [shuffled[0].text, shuffled[1].text, shuffled[2].text, shuffled[3].text],
    answerIndex: shuffled.findIndex((o) => o.isCorrect),
    explanation: q.explanation,
    visual: q.visual,
  };
}

/**
 * Computes easy / medium / hard quota for `count` questions.
 * For default 10 -> 3 easy, 4 medium, 3 hard; proportional for 5, 15, 20.
 */
export function computeRampQuota(count: number): { 1: number; 2: number; 3: number } {
  const easy = Math.round(count * 0.3);
  const hard = Math.round(count * 0.3);
  const medium = Math.max(0, count - easy - hard);
  return { 1: easy, 2: medium, 3: hard };
}

export function selectTriviaDeck(
  selectedSlugs: string[],
  count: number,
  difficultyRamp: boolean,
  rng: () => number = Math.random
): PreparedQuestion[] {
  const banks = loadAllTriviaBanks();
  const validSlugs = selectedSlugs.filter((s) => banks.has(s));
  const slugsToUse = validSlugs.length > 0 ? validSlugs : TRIVIA_CATEGORY_LIST.map((c) => c.slug);

  const pool: TriviaQuestionRecord[] = [];
  for (const slug of slugsToUse) {
    const list = banks.get(slug);
    if (list) pool.push(...list);
  }

  const usedIds = new Set<string>();
  const picked: TriviaQuestionRecord[] = [];

  if (difficultyRamp) {
    const quota = computeRampQuota(count);
    for (const diff of [1, 2, 3] as const) {
      const bucket = shuffleArray(
        pool.filter((q) => q.difficulty === diff && !usedIds.has(q.id)),
        rng
      );
      const needed = quota[diff];
      for (let i = 0; i < Math.min(needed, bucket.length); i++) {
        picked.push(bucket[i]);
        usedIds.add(bucket[i].id);
      }
    }
    if (picked.length < count) {
      const rest = shuffleArray(
        pool.filter((q) => !usedIds.has(q.id)),
        rng
      );
      for (const q of rest) {
        if (picked.length >= count) break;
        picked.push(q);
        usedIds.add(q.id);
      }
      picked.sort((a, b) => a.difficulty - b.difficulty);
    }
  } else {
    const shuffled = shuffleArray(pool, rng);
    for (const q of shuffled) {
      if (picked.length >= count) break;
      if (usedIds.has(q.id)) continue;
      usedIds.add(q.id);
      picked.push(q);
    }
  }

  return picked.map((q) => prepareQuestion(q, rng));
}
