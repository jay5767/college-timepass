import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { HLDataset, HLItem, HigherLowerDifficulty } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface ManifestEntry {
  id: string;
  name: string;
  unit: string;
  count: number;
}

let cachedDatasets: Map<string, HLDataset> | null = null;
let cachedManifest: ManifestEntry[] | null = null;

function resolveHLDir(): string {
  const candidates = [
    path.resolve(process.cwd(), "data", "higherlower"),
    path.resolve(process.cwd(), "..", "data", "higherlower"),
    path.resolve(__dirname, "..", "..", "..", "..", "data", "higherlower"),
    path.resolve(__dirname, "..", "..", "..", "data", "higherlower"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "sets.json"))) return dir;
  }
  throw new Error("Unable to locate /data/higherlower/sets.json");
}

export function loadHLManifest(): ManifestEntry[] {
  if (cachedManifest) return cachedManifest;
  const dir = resolveHLDir();
  const parsed = JSON.parse(
    fs.readFileSync(path.join(dir, "sets.json"), "utf8")
  ) as { sets: ManifestEntry[] };
  cachedManifest = parsed.sets;
  return cachedManifest;
}

export function loadHLDatasets(): Map<string, HLDataset> {
  if (cachedDatasets) return cachedDatasets;
  const dir = resolveHLDir();
  const manifest = loadHLManifest();
  const map = new Map<string, HLDataset>();
  for (const entry of manifest) {
    const file = path.join(dir, `${entry.id}.json`);
    const ds = JSON.parse(fs.readFileSync(file, "utf8")) as HLDataset;
    map.set(entry.id, ds);
  }
  cachedDatasets = map;
  return map;
}

/** Deterministic PRNG helper returning next state + [0..1) float. */
export function nextRand(seed: number): [number, number] {
  let a = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [a >>> 0, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

export function isValidPair(
  a: HLItem,
  b: HLItem,
  difficulty: HigherLowerDifficulty
): boolean {
  if (a.id === b.id) return false;
  if (a.value === b.value) return false;
  if (difficulty === "normal") {
    const denom = Math.max(Math.abs(a.value), Math.abs(b.value), 1);
    const relDiff = Math.abs(a.value - b.value) / denom;
    if (relDiff < 0.03) return false;
  }
  return true;
}

export function pickInitialPair(options: {
  setIds: string[];
  difficulty: HigherLowerDifficulty;
  seed: number;
}): {
  setId: string;
  setName: string;
  itemA: HLItem;
  itemB: HLItem;
  seed: number;
} {
  const datasets = loadHLDatasets();
  const validIds = options.setIds.filter((id) => datasets.has(id));
  const poolIds = validIds.length > 0 ? validIds : Array.from(datasets.keys());

  let [s, r1] = nextRand(options.seed);
  const setId = poolIds[Math.floor(r1 * poolIds.length)]!;
  const ds = datasets.get(setId)!;

  let rA = 0;
  [s, rA] = nextRand(s);
  const itemA = ds.items[Math.floor(rA * ds.items.length)]!;

  const candidates = ds.items.filter((cand) =>
    isValidPair(itemA, cand, options.difficulty)
  );
  const poolB =
    candidates.length > 0
      ? candidates
      : ds.items.filter((cand) => cand.id !== itemA.id && cand.value !== itemA.value);

  let rB = 0;
  [s, rB] = nextRand(s);
  const itemB = poolB[Math.floor(rB * poolB.length)]!;

  return { setId: ds.id, setName: ds.name, itemA, itemB, seed: s };
}

export function pickNextPair(options: {
  activeSetId: string;
  allowedSetIds: string[];
  currentB: HLItem;
  usedItemIds: string[];
  difficulty: HigherLowerDifficulty;
  seed: number;
}): {
  setId: string;
  setName: string;
  itemA: HLItem;
  itemB: HLItem;
  resetUsed: boolean;
  seed: number;
} {
  const datasets = loadHLDatasets();
  const currentDs = datasets.get(options.activeSetId);
  let s = options.seed;

  if (currentDs) {
    const unusedValid = currentDs.items.filter(
      (cand) =>
        !options.usedItemIds.includes(cand.id) &&
        isValidPair(options.currentB, cand, options.difficulty)
    );

    if (unusedValid.length > 0) {
      let r = 0;
      [s, r] = nextRand(s);
      const nextB = unusedValid[Math.floor(r * unusedValid.length)]!;
      return {
        setId: currentDs.id,
        setName: currentDs.name,
        itemA: options.currentB,
        itemB: nextB,
        resetUsed: false,
        seed: s,
      };
    }
  }

  // Switch to another set (or fresh deck in same set if single-set mode)
  const others = options.allowedSetIds.filter(
    (id) => id !== options.activeSetId && datasets.has(id)
  );
  const targetPool =
    others.length > 0
      ? others
      : options.allowedSetIds.filter((id) => datasets.has(id));
  const picked = pickInitialPair({
    setIds: targetPool,
    difficulty: options.difficulty,
    seed: s,
  });

  return {
    setId: picked.setId,
    setName: picked.setName,
    itemA: picked.itemA,
    itemB: picked.itemB,
    resetUsed: true,
    seed: picked.seed,
  };
}
