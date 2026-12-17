import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import type {
  CountryLoaded,
  CountryRecord,
  FlagSettings,
  PreparedFlagRound,
  RoundFlagTier,
} from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const TIER_DEFAULT_TIME: Record<RoundFlagTier, number> = {
  easy: 10,
  medium: 8,
  hard: 6,
  expert: 12,
};

let cachedCountries: CountryLoaded[] | null = null;

function resolveFlagsDataFile(): string {
  const candidates = [
    path.resolve(process.cwd(), "data", "flags", "countries.json"),
    path.resolve(process.cwd(), "..", "data", "flags", "countries.json"),
    path.resolve(__dirname, "..", "..", "..", "..", "data", "flags", "countries.json"),
    path.resolve(__dirname, "..", "..", "..", "data", "flags", "countries.json"),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return file;
  }
  throw new Error("Unable to locate /data/flags/countries.json");
}

export function loadVerifiedCountries(): CountryLoaded[] {
  if (cachedCountries) return cachedCountries;

  const dataFile = resolveFlagsDataFile();
  const raw = JSON.parse(fs.readFileSync(dataFile, "utf8")) as {
    countries: CountryRecord[];
  };
  const flagPkgDir = path.dirname(require.resolve("flag-icons/package.json"));
  const svgDir = path.join(flagPkgDir, "flags", "4x3");

  const loaded: CountryLoaded[] = [];
  for (const c of raw.countries) {
    const svgPath = path.join(svgDir, `${c.code}.svg`);
    if (!fs.existsSync(svgPath)) continue;
    const svgRaw = fs
      .readFileSync(svgPath, "utf8")
      .replace(/<\?xml[^>]*\?>/gi, "")
      .trim();
    loaded.push({
      ...c,
      flagSvg: svgRaw,
    });
  }

  cachedCountries = loaded;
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

export function buildFlagDistractors(
  target: CountryLoaded,
  roundTier: RoundFlagTier,
  allCountries: CountryLoaded[]
): { options: [string, string, string, string]; correctIndex: number } {
  const isEasyOrMed = roundTier === "easy" || roundTier === "medium";

  let pools: CountryLoaded[][];
  if (isEasyOrMed) {
    // Strictly exclude nearly identical flags (same lookalikeGroup) on Easy & Medium
    const sameContinent = shuffle(
      allCountries.filter(
        (c) =>
          c.code !== target.code &&
          c.continent === target.continent &&
          (!target.lookalikeGroup || c.lookalikeGroup !== target.lookalikeGroup)
      )
    );
    const otherSafe = shuffle(
      allCountries.filter(
        (c) =>
          c.code !== target.code &&
          c.continent !== target.continent &&
          (!target.lookalikeGroup || c.lookalikeGroup !== target.lookalikeGroup)
      )
    );
    pools = [sameContinent, otherSafe];
  } else {
    // On Hard: deliberately prioritize same lookalikeGroup first, then same continent
    const sameLookalike = target.lookalikeGroup
      ? shuffle(
          allCountries.filter(
            (c) => c.code !== target.code && c.lookalikeGroup === target.lookalikeGroup
          )
        )
      : [];
    const sameContinent = shuffle(
      allCountries.filter(
        (c) =>
          c.code !== target.code &&
          c.continent === target.continent &&
          c.lookalikeGroup !== target.lookalikeGroup
      )
    );
    const fallbackOthers = shuffle(
      allCountries.filter((c) => c.code !== target.code && c.continent !== target.continent)
    );
    pools = [sameLookalike, sameContinent, fallbackOthers];
  }

  const distractors: string[] = [];
  const used = new Set([target.name.toLowerCase()]);
  for (const pool of pools) {
    for (const c of pool) {
      if (distractors.length >= 3) break;
      const lower = c.name.toLowerCase();
      if (!used.has(lower)) {
        used.add(lower);
        distractors.push(c.name);
      }
    }
  }

  const combined = shuffle([target.name, ...distractors.slice(0, 3)]);
  return {
    options: combined as [string, string, string, string],
    correctIndex: combined.indexOf(target.name),
  };
}

export function selectFlagDeck(settings: FlagSettings): PreparedFlagRound[] {
  const all = loadVerifiedCountries();
  const count = settings.flagCount;
  const deckSpecs: Array<{ country: CountryLoaded; tier: RoundFlagTier }> = [];

  if (settings.level === "ramp") {
    const easyN = Math.max(1, Math.round(count * 0.3));
    const medN = Math.max(1, Math.round(count * 0.3));
    const hardN = Math.max(1, Math.round(count * 0.25));
    const expN = Math.max(1, count - easyN - medN - hardN);

    const usedCodes = new Set<string>();
    const pick = (pool: CountryLoaded[], n: number, roundTier: RoundFlagTier) => {
      for (const c of shuffle(pool)) {
        if (deckSpecs.length >= count) break;
        if (usedCodes.has(c.code)) continue;
        usedCodes.add(c.code);
        deckSpecs.push({ country: c, tier: roundTier });
        if (--n <= 0) break;
      }
    };

    const easyPool = all.filter((c) => c.tier === "easy");
    const medPool = all.filter((c) => c.tier === "medium");
    const hardPool = all.filter((c) => c.tier === "hard");
    const expertPool = [...medPool, ...easyPool, ...hardPool];

    pick(easyPool, easyN, "easy");
    pick(medPool, medN, "medium");
    pick(hardPool, hardN, "hard");
    pick(expertPool, expN, "expert");

    if (deckSpecs.length < count) {
      pick(all, count - deckSpecs.length, "hard");
    }
  } else if (settings.level === "expert") {
    // Expert tests popular + tricky global nations cleanly in typed mode
    const pool = shuffle([
      ...shuffle(all.filter((c) => c.tier === "easy")).slice(0, Math.ceil(count * 0.5)),
      ...shuffle(all.filter((c) => c.tier === "medium" || c.tier === "hard")),
    ]);
    const used = new Set<string>();
    for (const c of pool) {
      if (deckSpecs.length >= count) break;
      if (used.has(c.code)) continue;
      used.add(c.code);
      deckSpecs.push({ country: c, tier: "expert" });
    }
  } else {
    const matching = shuffle(all.filter((c) => c.tier === settings.level));
    const others = shuffle(all.filter((c) => c.tier !== settings.level));
    const picked = [...matching, ...others].slice(0, count);
    for (const c of picked) {
      deckSpecs.push({ country: c, tier: settings.level });
    }
  }

  return deckSpecs.slice(0, count).map(({ country, tier }) => {
    const answerMode = tier === "expert" ? "typed" : "multiple_choice";
    const timeSec = settings.useTierDefaultTimers
      ? TIER_DEFAULT_TIME[tier]
      : settings.timePerFlag;
    const mc =
      answerMode === "multiple_choice" ? buildFlagDistractors(country, tier, all) : null;

    return {
      country,
      roundTier: tier,
      answerMode,
      timeSec,
      options: mc ? mc.options : null,
      correctOptionIndex: mc ? mc.correctIndex : null,
    };
  });
}

function normalizeCountry(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^the\s+/i, "")
    .replace(/['’`.-]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .trim()
    .replace(/\s+/g, "");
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

export function isCountryGuessCorrect(guess: string, country: CountryLoaded): boolean {
  const normGuess = normalizeCountry(guess);
  if (!normGuess) return false;
  const candidates = [country.name, ...country.aliases];
  for (const cand of candidates) {
    const normCand = normalizeCountry(cand);
    if (normGuess === normCand) return true;
    if (normCand.length >= 6 && Math.abs(normGuess.length - normCand.length) <= 1) {
      if (levenshtein(normGuess, normCand) <= 1) return true;
    }
  }
  return false;
}
