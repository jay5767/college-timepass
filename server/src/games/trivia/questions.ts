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

export interface PlacementTopicDescriptor {
  slug: string;
  name: string;
  group: "DSA Topics" | "Aptitude Topics";
}

export const TRIVIA_PLACEMENT_TOPICS: PlacementTopicDescriptor[] = [
  { slug: "dsa-arrays", name: "Arrays & Matrix", group: "DSA Topics" },
  { slug: "dsa-strings", name: "Strings & Pattern Matching", group: "DSA Topics" },
  { slug: "dsa-hashing", name: "Hashing & HashMaps", group: "DSA Topics" },
  { slug: "dsa-two-pointers", name: "Two Pointers", group: "DSA Topics" },
  { slug: "dsa-sliding-window", name: "Sliding Window", group: "DSA Topics" },
  { slug: "dsa-binary-search", name: "Binary Search", group: "DSA Topics" },
  { slug: "dsa-linked-list", name: "Linked Lists", group: "DSA Topics" },
  { slug: "dsa-stack-queue", name: "Stacks & Queues", group: "DSA Topics" },
  { slug: "dsa-recursion-backtracking", name: "Recursion & Backtracking", group: "DSA Topics" },
  { slug: "dsa-trees", name: "Trees & Binary Trees", group: "DSA Topics" },
  { slug: "dsa-bst", name: "Binary Search Trees (BST)", group: "DSA Topics" },
  { slug: "dsa-heaps", name: "Heaps & Priority Queues", group: "DSA Topics" },
  { slug: "dsa-tries", name: "Tries & Prefix Trees", group: "DSA Topics" },
  { slug: "dsa-graphs", name: "Graphs (BFS/DFS/Topo/DSU/Shortest Path)", group: "DSA Topics" },
  { slug: "dsa-dp", name: "Dynamic Programming (DP)", group: "DSA Topics" },
  { slug: "dsa-greedy", name: "Greedy & Intervals", group: "DSA Topics" },
  { slug: "dsa-bit-manipulation", name: "Bit Manipulation & Math", group: "DSA Topics" },
  { slug: "dsa-segment-fenwick", name: "Segment Trees & Fenwick (BIT)", group: "DSA Topics" },
  { slug: "apt-percentages-profit", name: "Percentages, Profit & Loss", group: "Aptitude Topics" },
  { slug: "apt-time-work-pipes", name: "Time, Work & Pipes", group: "Aptitude Topics" },
  { slug: "apt-speed-distance", name: "Speed, Time, Distance & Boats", group: "Aptitude Topics" },
  { slug: "apt-ratios-averages", name: "Ratios, Ages & Averages", group: "Aptitude Topics" },
  { slug: "apt-probability-pnc", name: "Permutations, Combinations & Probability", group: "Aptitude Topics" },
  { slug: "apt-number-system", name: "Number System & HCF/LCM", group: "Aptitude Topics" },
  { slug: "apt-interest", name: "Simple & Compound Interest", group: "Aptitude Topics" },
  { slug: "apt-logical-reasoning", name: "Logical Reasoning", group: "Aptitude Topics" },
  { slug: "apt-data-interpretation", name: "Data Interpretation", group: "Aptitude Topics" },
  { slug: "apt-verbal", name: "Verbal Ability", group: "Aptitude Topics" },
];

let cachedBanks: Map<string, TriviaQuestionRecord[]> | null = null;
let cachedPlacementBanks: Map<string, TriviaQuestionRecord[]> | null = null;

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

export function loadPlacementBanks(): Map<string, TriviaQuestionRecord[]> {
  if (cachedPlacementBanks) return cachedPlacementBanks;
  const map = new Map<string, TriviaQuestionRecord[]>();
  const files = ["trivia/placement-dsa.json", "trivia/placement-aptitude.json"];
  for (const path of files) {
    const file = loadJsonData<TriviaQuestionFile>(path);
    for (const q of file.questions) {
      if (!q.topicSlug) continue;
      const list = map.get(q.topicSlug) ?? [];
      list.push(q);
      map.set(q.topicSlug, list);
    }
  }
  cachedPlacementBanks = map;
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
  rng: () => number = Math.random,
  placementTopics: string[] = []
): PreparedQuestion[] {
  const banks = loadAllTriviaBanks();
  const placementBanks = loadPlacementBanks();
  const validSlugs = selectedSlugs.filter((s) => banks.has(s));
  const validPlacement = placementTopics.filter((s) => placementBanks.has(s));

  const pool: TriviaQuestionRecord[] = [];
  for (const slug of validSlugs) {
    const list = banks.get(slug);
    if (list) pool.push(...list);
  }
  for (const slug of validPlacement) {
    const list = placementBanks.get(slug);
    if (list) pool.push(...list);
  }

  if (pool.length === 0) {
    for (const cat of TRIVIA_CATEGORY_LIST) {
      const list = banks.get(cat.slug);
      if (list) pool.push(...list);
    }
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
