import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
  RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import { isValidDictionaryWord, pickWeightedLetter } from "./dictionary.js";

export type WordChainMode =
  | "classic"
  | "hard"
  | "chaos"
  | "chosen_letter"
  | "random_letter"
  | "banned_letters"
  | "required_letter"
  | "elimination"
  | "mixed_elimination";

type ActiveVariant = Exclude<WordChainMode, "elimination" | "mixed_elimination">;

export type WordChainLetterRule = "last_letter" | "random";

export interface WordChainSettings {
  mode: WordChainMode;
  letterRule: WordChainLetterRule;
  turnTimerSec: number;
  timerDecayEnabled: boolean;
  timerDecayAfterRounds: number;
  timerDecayAmountSec: number;
  lives: number;
  minWordLength: number;
  minLengthCap: number;
  allowGenZ: boolean;
  liveTypingPreview: boolean;
  turnsPerRound: number;
  chosenLetter: string;
  bannedLettersCount: number;
}

export interface WordHistoryEntry {
  id: string;
  playerId: string;
  nickname: string;
  word: string;
  round: number;
  responseMs: number;
}

export interface WordChainState {
  settings: WordChainSettings;
  players: RoomPlayer[];
  aliveIds: string[];
  eliminationOrder: string[]; // earliest eliminated first
  lives: Record<string, number>;

  activeVariant: ActiveVariant;
  isEliminationMode: boolean;
  chainRound: number;
  cycleTurnsCompleted: number;
  eliminationRound: number;
  roundTurnsTaken: Record<string, number>;
  roundScore: Record<string, number>;
  roundLongest: Record<string, number>;
  roundTotalResponseMs: Record<string, number>;
  roundValidCount: Record<string, number>;

  turnOrder: string[];
  activePlayerId: string;
  nextPlayerId: string | null;
  turnStartedAt: number;
  turnDeadline: number;
  turnTotalSec: number;

  previousWord: string | null;
  requiredStartLetter: string | null;
  chosenRoundLetter: string;
  bannedLetters: string[];
  requiredContainLetter: string | null;
  bannerMessage: string | null;
  livePreviewText: string;

  usedWords: string[];
  history: WordHistoryEntry[];

  // Per-player overall stats for awards & tiebreaks
  totalLetters: Record<string, number>;
  longestWord: Record<string, { word: string; len: number }>;
  validWordsCount: Record<string, number>;
  totalResponseMs: Record<string, number>;
}

const ALL_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const VOWELS = new Set(["A", "E", "I", "O", "U"]);
const REQUIRED_CONTAIN_POOL = ["E", "A", "R", "I", "O", "T", "N", "S", "L", "C", "D", "U", "P", "M"];
const MIXED_VARIANTS: ActiveVariant[] = [
  "classic",
  "hard",
  "chosen_letter",
  "random_letter",
  "banned_letters",
  "required_letter",
];

const MODE_LABELS: Record<WordChainMode, string> = {
  classic: "Classic",
  hard: "Hard",
  chaos: "Chaos",
  chosen_letter: "Chosen First Letter",
  random_letter: "Random First Letter",
  banned_letters: "Banned Letters",
  required_letter: "Required Letter",
  elimination: "Elimination",
  mixed_elimination: "Mixed Elimination",
};

export const wordChainSettingsSchema = z.object({
  mode: z.enum([
    "classic",
    "hard",
    "chaos",
    "chosen_letter",
    "random_letter",
    "banned_letters",
    "required_letter",
    "elimination",
    "mixed_elimination",
  ]),
  letterRule: z.enum(["last_letter", "random"]),
  turnTimerSec: z.coerce.number().int().min(10).max(60),
  timerDecayEnabled: z.boolean(),
  timerDecayAfterRounds: z.coerce.number().int().min(1).max(10),
  timerDecayAmountSec: z.coerce.number().int().min(1).max(15),
  lives: z.coerce.number().int().min(1).max(3),
  minWordLength: z.coerce.number().int().min(2).max(10),
  minLengthCap: z.coerce.number().int().min(3).max(20),
  allowGenZ: z.boolean(),
  liveTypingPreview: z.boolean(),
  turnsPerRound: z.coerce.number().int().min(1).max(5),
  chosenLetter: z.string().min(1).max(6),
  bannedLettersCount: z.coerce.number().int().min(1).max(4),
});

const WORD_CHAIN_META: GameMeta = {
  id: "word-chain",
  name: "Word Chain",
  description: "Chain words starting with the previous word's last letter.",
  minPlayers: 2,
  maxPlayers: 12,
  soloAllowed: false,
  implemented: true,
  howToPlay: {
    summary:
      "Type a valid English word starting with the required letter before the clock hits zero. Minimum length climbs as the chain grows.",
    steps: [
      "On your turn, look at the required starting letter, minimum length, and any mode banner.",
      "Type a valid English word and hit Enter. Rejected words shake with the exact reason and do not cost a life.",
      "Running out of time costs one life (or scores 0 in Elimination rounds). Last player standing wins.",
    ],
  },
  defaultSettings: {
    mode: "classic",
    letterRule: "random",
    turnTimerSec: 30,
    timerDecayEnabled: true,
    timerDecayAfterRounds: 3,
    timerDecayAmountSec: 4,
    lives: 1,
    minWordLength: 3,
    minLengthCap: 15,
    allowGenZ: true,
    liveTypingPreview: true,
    turnsPerRound: 2,
    chosenLetter: "random",
    bannedLettersCount: 2,
  },
  settingsSchema: [
    {
      key: "mode",
      label: "Mode",
      type: "select",
      options: [
        { value: "classic", label: "Classic", description: "Standard chain: match the required starting letter before your timer runs out." },
        { value: "hard", label: "Hard", description: "Shorter turn clock and steeper word length scaling as the chain grows." },
        { value: "chaos", label: "Chaos", description: "Unpredictable random turn order every play with fast-paced letter switches." },
        { value: "chosen_letter", label: "Chosen Letter", description: "Every word in the round must start with the chosen letter." },
        { value: "random_letter", label: "Random Letter", description: "A fresh random starting letter is rolled for each turn." },
        { value: "banned_letters", label: "Banned Letters", description: "Certain forbidden letters cannot appear anywhere in your word." },
        { value: "required_letter", label: "Required Letter", description: "Every word must contain a specific required letter inside it." },
        { value: "elimination", label: "Elimination", description: "Play set turns per round; the lowest scorer at the end of each round is eliminated." },
        { value: "mixed_elimination", label: "Mixed Elimination", description: "Elimination rounds with a rotating rule twist (banned, required, chaos, etc.) each round." },
      ],
    },
    {
      key: "letterRule",
      label: "Next Starting Letter",
      type: "select",
      description: "Chain from the previous word's last letter or pick a random letter every turn.",
      options: [
        { value: "last_letter", label: "Previous Last Letter" },
        { value: "random", label: "Random Letter" },
      ],
    },
    {
      key: "turnTimerSec",
      label: "Turn Timer",
      type: "number",
      min: 10,
      max: 60,
      step: 5,
      unit: "s",
    },
    {
      key: "timerDecayEnabled",
      label: "Reduce Timer After Rounds",
      type: "boolean",
      description: "Automatically cut turn time after a set number of table rounds.",
    },
    {
      key: "timerDecayAfterRounds",
      label: "Reduce Every N Rounds",
      type: "number",
      min: 1,
      max: 10,
      step: 1,
      unit: "rds",
      description: "Rounds before each timer reduction (e.g. after 3 rounds).",
    },
    {
      key: "timerDecayAmountSec",
      label: "Timer Reduction Amount",
      type: "number",
      min: 1,
      max: 15,
      step: 1,
      unit: "s",
      description: "Seconds deducted at each step (never drops below 5s).",
    },
    {
      key: "lives",
      label: "Lives",
      type: "select",
      options: [
        { value: "1", label: "1" },
        { value: "2", label: "2" },
        { value: "3", label: "3" },
      ],
    },
    {
      key: "minWordLength",
      label: "Starting Min Word Length",
      type: "number",
      min: 2,
      max: 10,
      step: 1,
      unit: "letters",
      description: "Words must be at least this many letters from the first turn.",
    },
    {
      key: "minLengthCap",
      label: "Max Word Length Limit",
      type: "number",
      min: 3,
      max: 20,
      step: 1,
      unit: "letters",
      description: "Minimum word length can grow up to this limit.",
    },
    {
      key: "turnsPerRound",
      label: "Turns / Round (Elimination)",
      type: "number",
      min: 1,
      max: 5,
      step: 1,
    },
    {
      key: "chosenLetter",
      label: "Chosen First Letter",
      type: "select",
      options: [
        { value: "random", label: "Random" },
        ..."ABCDEFGHLMNOPRSTW".split("").map((l) => ({ value: l, label: l })),
      ],
    },
    {
      key: "bannedLettersCount",
      label: "Banned Letters Count",
      type: "select",
      options: [
        { value: "1", label: "1" },
        { value: "2", label: "2" },
        { value: "3", label: "3" },
        { value: "4", label: "4" },
      ],
    },
    {
      key: "allowGenZ",
      label: "Allow Gen Z Words",
      type: "boolean",
    },
    {
      key: "liveTypingPreview",
      label: "Live Typing Preview",
      type: "boolean",
    },
  ],
};

function computeMinLength(state: Pick<WordChainState, "activeVariant" | "settings" | "usedWords">): number {
  const total = state.usedWords.length;
  const startLen = Math.max(2, state.settings.minWordLength ?? 3);
  const configuredCap = Math.max(startLen, state.settings.minLengthCap ?? 6);
  if (state.activeVariant === "hard") {
    const hardBase = Math.max(4, startLen);
    const hardCap = Math.max(8, configuredCap, hardBase);
    return Math.min(hardCap, hardBase + Math.floor(total / 3));
  }
  return Math.min(configuredCap, startLen + Math.floor(total / 4));
}

function computeTurnTimerSec(
  state: Pick<
    WordChainState,
    "activeVariant" | "settings" | "usedWords" | "isEliminationMode" | "chainRound" | "eliminationRound"
  >
): number {
  const base =
    state.activeVariant === "hard"
      ? Math.max(8, 20 - Math.floor(state.usedWords.length / 3))
      : state.settings.turnTimerSec;

  if (!state.settings.timerDecayEnabled) {
    return base;
  }

  const currentRound = state.isEliminationMode ? state.eliminationRound : state.chainRound;
  const afterRounds = Math.max(1, state.settings.timerDecayAfterRounds ?? 3);
  const stepSec = Math.max(1, state.settings.timerDecayAmountSec ?? 5);
  const reductions = Math.floor(Math.max(0, currentRound - 1) / afterRounds);
  return Math.max(5, base - reductions * stepSec);
}

function rollBannedLetters(count: number): string[] {
  const clamped = Math.max(1, Math.min(4, count));
  const pool = [...ALL_LETTERS].sort(() => Math.random() - 0.5);
  const chosen: string[] = [];
  let vowelCount = 0;

  for (const ch of pool) {
    if (chosen.length >= clamped) break;
    // Never ban all vowels (keep at least 2 vowels unbanned)
    if (VOWELS.has(ch) && vowelCount >= 3) continue;
    if (VOWELS.has(ch)) vowelCount++;
    chosen.push(ch);
  }
  return chosen.sort();
}

function pickRequiredContainLetter(): string {
  return REQUIRED_CONTAIN_POOL[Math.floor(Math.random() * REQUIRED_CONTAIN_POOL.length)];
}

function computeRequiredStartLetter(
  variant: ActiveVariant,
  letterRule: WordChainLetterRule,
  previousWord: string | null,
  chosenRoundLetter: string,
  bannedLetters: string[]
): string | null {
  const bannedSet = new Set(bannedLetters);
  if (variant === "chosen_letter") return chosenRoundLetter;
  if (variant === "random_letter" || letterRule === "random") {
    return pickWeightedLetter(bannedSet);
  }
  if (previousWord) {
    const last = previousWord[previousWord.length - 1].toUpperCase();
    if (variant === "banned_letters" && bannedSet.has(last)) {
      return null; // Next player may start with any non-banned letter
    }
    return last;
  }
  return pickWeightedLetter(bannedSet);
}

function chooseNextActiveAndPreview(
  aliveIds: string[],
  players: RoomPlayer[],
  currentActiveId: string,
  variant: ActiveVariant,
  isEliminationMode: boolean,
  roundTurnsTaken: Record<string, number>,
  turnsPerRound: number
): { nextActive: string; previewNext: string | null } {
  const connectedAlive = aliveIds.filter((id) =>
    players.find((p) => p.id === id)?.connected
  );
  const pool = connectedAlive.length > 0 ? connectedAlive : aliveIds;
  if (pool.length === 0) return { nextActive: currentActiveId, previewNext: null };
  if (pool.length === 1) return { nextActive: pool[0], previewNext: null };

  if (isEliminationMode) {
    const eligible = pool.filter((id) => (roundTurnsTaken[id] ?? 0) < turnsPerRound);
    const searchPool = eligible.length > 0 ? eligible : pool;
    const idx = searchPool.indexOf(currentActiveId);
    const nextActive = idx === -1 ? searchPool[0] : searchPool[(idx + 1) % searchPool.length];
    const nextIdx = searchPool.indexOf(nextActive);
    const previewNext = searchPool.length > 1 ? searchPool[(nextIdx + 1) % searchPool.length] : null;
    return { nextActive, previewNext };
  }

  if (variant === "chaos") {
    const others = pool.filter((id) => id !== currentActiveId);
    const nextActive = others[Math.floor(Math.random() * others.length)];
    return { nextActive, previewNext: null }; // Chaos is random!
  }

  const idx = pool.indexOf(currentActiveId);
  const nextActive = idx === -1 ? pool[0] : pool[(idx + 1) % pool.length];
  const nextIdx = pool.indexOf(nextActive);
  const previewNext = pool.length > 1 ? pool[(nextIdx + 1) % pool.length] : null;
  return { nextActive, previewNext };
}

function buildFinalSummary(state: WordChainState): GameResultSummary {
  const aliveSet = new Set(state.aliveIds);
  // Alive players first (sorted by totalLetters desc), then eliminated in reverse elimination order
  const ordered = [
    ...state.aliveIds.sort((a, b) => (state.totalLetters[b] ?? 0) - (state.totalLetters[a] ?? 0)),
    ...[...state.eliminationOrder].reverse(),
  ];

  const uniqueOrdered = Array.from(new Set(ordered));
  const pointsTable = [10, 5, 3];

  const rankings: GameRankingEntry[] = uniqueOrdered.map((pid, idx) => {
    const p = state.players.find((pl) => pl.id === pid);
    const score = pointsTable[idx] ?? 1;
    const wordsCount = state.validWordsCount[pid] ?? 0;
    return {
      playerId: pid,
      nickname: p?.nickname ?? "Player",
      score,
      rank: idx + 1,
      isWinner: idx === 0 && (aliveSet.has(pid) || uniqueOrdered.length > 0),
      stats: `${wordsCount} word${wordsCount === 1 ? "" : "s"} · ${state.totalLetters[pid] ?? 0} letters`,
    };
  });

  const awards: AwardEntry[] = [];

  // Wordsmith (longest word)
  let bestWordEntry: { pid: string; word: string; len: number } | null = null;
  for (const [pid, info] of Object.entries(state.longestWord)) {
    if (info.len > 0 && (!bestWordEntry || info.len > bestWordEntry.len)) {
      bestWordEntry = { pid, word: info.word, len: info.len };
    }
  }
  if (bestWordEntry) {
    const p = state.players.find((pl) => pl.id === bestWordEntry!.pid);
    if (p) {
      awards.push({
        title: "Wordsmith",
        playerId: p.id,
        playerName: p.nickname,
        detail: `Longest word: "${bestWordEntry.word}" (${bestWordEntry.len} letters)`,
      });
    }
  }

  // Speed Demon (fastest average answer among players with >=1 word)
  let fastestEntry: { pid: string; avgMs: number } | null = null;
  for (const pid of uniqueOrdered) {
    const cnt = state.validWordsCount[pid] ?? 0;
    if (cnt === 0) continue;
    const avgMs = (state.totalResponseMs[pid] ?? 0) / cnt;
    if (!fastestEntry || avgMs < fastestEntry.avgMs) {
      fastestEntry = { pid, avgMs };
    }
  }
  if (fastestEntry) {
    const p = state.players.find((pl) => pl.id === fastestEntry!.pid);
    if (p) {
      awards.push({
        title: "Speed Demon",
        playerId: p.id,
        playerName: p.nickname,
        detail: `${(fastestEntry.avgMs / 1000).toFixed(2)}s avg response`,
      });
    }
  }

  // Marathoner (most valid words)
  let mostWords: { pid: string; count: number } | null = null;
  for (const pid of uniqueOrdered) {
    const count = state.validWordsCount[pid] ?? 0;
    if (count > 0 && (!mostWords || count > mostWords.count)) {
      mostWords = { pid, count };
    }
  }
  if (mostWords) {
    const p = state.players.find((pl) => pl.id === mostWords!.pid);
    if (p) {
      awards.push({
        title: "Marathoner",
        playerId: p.id,
        playerName: p.nickname,
        detail: `${mostWords.count} valid word${mostWords.count > 1 ? "s" : ""}`,
      });
    }
  }

  return {
    gameId: "word-chain",
    rankings,
    awards,
    summaryNote: `Chain reached ${state.usedWords.length} word${state.usedWords.length === 1 ? "" : "s"}.`,
  };
}

export function validateWordSubmission(
  state: WordChainState,
  rawWord: string
): { ok: true; word: string } | { ok: false; reason: string } {
  const trimmed = rawWord.trim();
  if (!trimmed || !/^[A-Za-z]+$/.test(trimmed)) {
    return { ok: false, reason: "Letters only (A-Z)" };
  }

  const lower = trimmed.toLowerCase();
  const upper = trimmed.toUpperCase();

  if (state.requiredStartLetter && upper[0] !== state.requiredStartLetter) {
    return { ok: false, reason: `Must start with ${state.requiredStartLetter}` };
  }

  const minLen = computeMinLength(state);
  if (lower.length < minLen) {
    return { ok: false, reason: `Needs at least ${minLen} letters` };
  }

  if (state.activeVariant === "banned_letters" && state.bannedLetters.length > 0) {
    for (const b of state.bannedLetters) {
      if (upper.includes(b)) {
        return { ok: false, reason: `Contains banned letter ${b}` };
      }
    }
  }

  if (state.activeVariant === "required_letter" && state.requiredContainLetter) {
    if (!upper.includes(state.requiredContainLetter)) {
      return { ok: false, reason: `Must contain the letter ${state.requiredContainLetter}` };
    }
  }

  if (state.usedWords.includes(lower)) {
    return { ok: false, reason: "Already used" };
  }

  if (!isValidDictionaryWord(lower, state.settings.allowGenZ)) {
    return { ok: false, reason: "Not in dictionary" };
  }

  return { ok: true, word: lower };
}

function setupVariantModifiers(
  variant: ActiveVariant,
  settings: WordChainSettings
): {
  chosenRoundLetter: string;
  bannedLetters: string[];
  requiredContainLetter: string | null;
  bannerMessage: string | null;
} {
  const chosenRoundLetter =
    settings.chosenLetter !== "random" && /^[A-Z]$/i.test(settings.chosenLetter)
      ? settings.chosenLetter.toUpperCase()
      : pickWeightedLetter();

  const bannedLetters =
    variant === "banned_letters" ? rollBannedLetters(settings.bannedLettersCount) : [];
  const requiredContainLetter =
    variant === "required_letter" ? pickRequiredContainLetter() : null;

  let bannerMessage: string | null = null;
  if (variant === "hard") {
    bannerMessage = "Hard Mode: 4+ letters min, shrinking timer!";
  } else if (variant === "chaos") {
    bannerMessage = "Chaos Mode: random player each turn!";
  } else if (variant === "chosen_letter") {
    bannerMessage = `Chosen Letter: every word must start with ${chosenRoundLetter}`;
  } else if (variant === "random_letter") {
    bannerMessage = "Random First Letter: new starting letter every turn!";
  } else if (variant === "banned_letters") {
    bannerMessage = `Banned Letters: ${bannedLetters.join(", ")}`;
  } else if (variant === "required_letter") {
    bannerMessage = `Required Letter: must contain ${requiredContainLetter}`;
  } else if (settings.letterRule === "random") {
    bannerMessage = "Random Starting Letter: a new starting letter is picked each turn!";
  }

  return { chosenRoundLetter, bannedLetters, requiredContainLetter, bannerMessage };
}

function resolveEliminationRoundEnd(state: WordChainState, now: number): {
  state: WordChainState;
  finished?: GameResultSummary;
} {
  const alive = [...state.aliveIds];
  if (alive.length <= 1) {
    return { state, finished: buildFinalSummary(state) };
  }

  const minScore = Math.min(...alive.map((id) => state.roundScore[id] ?? 0));
  let candidates = alive.filter((id) => (state.roundScore[id] ?? 0) === minScore);

  if (candidates.length > 1) {
    // Tiebreak 1: shorter longest word
    const minLongest = Math.min(...candidates.map((id) => state.roundLongest[id] ?? 0));
    candidates = candidates.filter((id) => (state.roundLongest[id] ?? 0) === minLongest);
  }

  if (candidates.length > 1) {
    // Tiebreak 2: slower average response
    const avgMs = (id: string) => {
      const cnt = state.roundValidCount[id] ?? 0;
      return cnt === 0 ? Number.MAX_SAFE_INTEGER : (state.roundTotalResponseMs[id] ?? 0) / cnt;
    };
    const maxAvg = Math.max(...candidates.map(avgMs));
    candidates = candidates.filter((id) => avgMs(id) === maxAvg);
  }

  // If still tied and eliminating all would remove everyone, eliminate nobody this round
  const toEliminate = candidates.length >= alive.length ? [] : candidates;
  const nextElimSet = new Set(toEliminate);
  const nextAlive = alive.filter((id) => !nextElimSet.has(id));
  const nextElimOrder = [...state.eliminationOrder, ...toEliminate];

  const updatedAfterElim: WordChainState = {
    ...state,
    aliveIds: nextAlive,
    eliminationOrder: nextElimOrder,
    lives: {
      ...state.lives,
      ...Object.fromEntries(toEliminate.map((id) => [id, 0])),
    },
  };

  if (nextAlive.length <= 1) {
    return { state: updatedAfterElim, finished: buildFinalSummary(updatedAfterElim) };
  }

  // Start next elimination round
  const nextRound = state.eliminationRound + 1;
  const nextVariant: ActiveVariant =
    state.settings.mode === "mixed_elimination"
      ? MIXED_VARIANTS[Math.floor(Math.random() * MIXED_VARIANTS.length)]
      : "classic";
  const mods = setupVariantModifiers(nextVariant, state.settings);

  const elimNames = toEliminate
    .map((id) => state.players.find((p) => p.id === id)?.nickname ?? "Player")
    .join(", ");
  const roundBanner =
    state.settings.mode === "mixed_elimination"
      ? `Round ${nextRound} (${MODE_LABELS[nextVariant]}): ${mods.bannerMessage ?? "Standard chain"}${
          elimNames ? ` · Eliminated: ${elimNames}` : " · Tie saved everyone!"
        }`
      : `Round ${nextRound}${elimNames ? ` · Eliminated: ${elimNames}` : " · Tie saved everyone!"}`;

  const zeroRound = Object.fromEntries(state.players.map((p) => [p.id, 0]));
  const nextActive = nextAlive[0];
  const previewNext = nextAlive.length > 1 ? nextAlive[1] : null;
  const reqStart = computeRequiredStartLetter(
    nextVariant,
    state.settings.letterRule ?? "last_letter",
    state.previousWord,
    mods.chosenRoundLetter,
    mods.bannedLetters
  );
  const timerSec = computeTurnTimerSec({
    activeVariant: nextVariant,
    settings: state.settings,
    usedWords: state.usedWords,
    isEliminationMode: state.isEliminationMode,
    chainRound: state.chainRound,
    eliminationRound: nextRound,
  });

  return {
    state: {
      ...updatedAfterElim,
      activeVariant: nextVariant,
      eliminationRound: nextRound,
      roundTurnsTaken: { ...zeroRound },
      roundScore: { ...zeroRound },
      roundLongest: { ...zeroRound },
      roundTotalResponseMs: { ...zeroRound },
      roundValidCount: { ...zeroRound },
      activePlayerId: nextActive,
      nextPlayerId: previewNext,
      turnStartedAt: now,
      turnTotalSec: timerSec,
      turnDeadline: now + timerSec * 1000,
      requiredStartLetter: reqStart,
      chosenRoundLetter: mods.chosenRoundLetter,
      bannedLetters: mods.bannedLetters,
      requiredContainLetter: mods.requiredContainLetter,
      bannerMessage: roundBanner,
      livePreviewText: "",
    },
  };
}

function advanceTurn(state: WordChainState, now: number): {
  state: WordChainState;
  finished?: GameResultSummary;
} {
  if (state.aliveIds.length <= 1) {
    return { state, finished: buildFinalSummary(state) };
  }

  if (state.isEliminationMode) {
    const allDone = state.aliveIds.every(
      (id) => (state.roundTurnsTaken[id] ?? 0) >= state.settings.turnsPerRound
    );
    if (allDone) {
      return resolveEliminationRoundEnd(state, now);
    }
  }

  let { bannedLetters, requiredContainLetter, bannerMessage, chainRound, cycleTurnsCompleted } =
    state;
  const totalWords = state.usedWords.length;

  // Track table rounds in non-elimination modes (1 full cycle of alive players = 1 round)
  let roundAdvancedTo: number | null = null;
  if (!state.isEliminationMode) {
    const aliveCount = Math.max(1, state.aliveIds.length);
    if (cycleTurnsCompleted >= aliveCount) {
      chainRound += 1;
      cycleTurnsCompleted = 0;
      roundAdvancedTo = chainRound;
    }
  }

  // Periodic re-rolls
  if (state.activeVariant === "banned_letters" && totalWords > 0 && totalWords % 8 === 0) {
    bannedLetters = rollBannedLetters(state.settings.bannedLettersCount);
    bannerMessage = `Banned Letters rerolled: ${bannedLetters.join(", ")}`;
  }
  if (state.activeVariant === "required_letter" && totalWords > 0 && totalWords % 5 === 0) {
    requiredContainLetter = pickRequiredContainLetter();
    bannerMessage = `Required Letter rerolled: must contain ${requiredContainLetter}`;
  }

  const { nextActive, previewNext } = chooseNextActiveAndPreview(
    state.aliveIds,
    state.players,
    state.activePlayerId,
    state.activeVariant,
    state.isEliminationMode,
    state.roundTurnsTaken,
    state.settings.turnsPerRound
  );

  const reqStart = computeRequiredStartLetter(
    state.activeVariant,
    state.settings.letterRule ?? "last_letter",
    state.previousWord,
    state.chosenRoundLetter,
    bannedLetters
  );

  const timerSec = computeTurnTimerSec({
    ...state,
    chainRound,
  });

  if (
    roundAdvancedTo !== null &&
    state.settings.timerDecayEnabled &&
    (roundAdvancedTo - 1) % Math.max(1, state.settings.timerDecayAfterRounds ?? 3) === 0
  ) {
    bannerMessage = `Round ${roundAdvancedTo}: Speed up! Turn timer reduced to ${timerSec}s.`;
  }

  return {
    state: {
      ...state,
      chainRound,
      cycleTurnsCompleted,
      activePlayerId: nextActive,
      nextPlayerId: previewNext,
      turnStartedAt: now,
      turnTotalSec: timerSec,
      turnDeadline: now + timerSec * 1000,
      requiredStartLetter: reqStart,
      bannedLetters,
      requiredContainLetter,
      bannerMessage,
      livePreviewText: "",
    },
  };
}

export const wordChainServerModule: ServerGameModule<WordChainState, WordChainSettings> = {
  meta: WORD_CHAIN_META,
  settingsSchema: wordChainSettingsSchema,
  defaultSettings: WORD_CHAIN_META.defaultSettings as unknown as WordChainSettings,

  initGame(players, rawSettings, now) {
    const settings: WordChainSettings = {
      ...this.defaultSettings,
      ...rawSettings,
      letterRule: rawSettings.letterRule === "random" ? "random" : "last_letter",
      turnTimerSec: Number(rawSettings.turnTimerSec ?? this.defaultSettings.turnTimerSec),
      timerDecayEnabled: Boolean(
        rawSettings.timerDecayEnabled ?? this.defaultSettings.timerDecayEnabled
      ),
      timerDecayAfterRounds: Number(
        rawSettings.timerDecayAfterRounds ?? this.defaultSettings.timerDecayAfterRounds
      ),
      timerDecayAmountSec: Number(
        rawSettings.timerDecayAmountSec ?? this.defaultSettings.timerDecayAmountSec
      ),
      lives: Number(rawSettings.lives ?? this.defaultSettings.lives),
      minWordLength: Number(rawSettings.minWordLength ?? this.defaultSettings.minWordLength),
      minLengthCap: Number(rawSettings.minLengthCap ?? this.defaultSettings.minLengthCap),
      turnsPerRound: Number(rawSettings.turnsPerRound ?? this.defaultSettings.turnsPerRound),
      bannedLettersCount: Number(
        rawSettings.bannedLettersCount ?? this.defaultSettings.bannedLettersCount
      ),
    };

    const isEliminationMode =
      settings.mode === "elimination" || settings.mode === "mixed_elimination";
    const activeVariant: ActiveVariant =
      settings.mode === "mixed_elimination"
        ? MIXED_VARIANTS[Math.floor(Math.random() * MIXED_VARIANTS.length)]
        : settings.mode === "elimination"
        ? "classic"
        : settings.mode;

    const mods = setupVariantModifiers(activeVariant, settings);
    const turnOrder = players.map((p) => p.id);
    for (let i = turnOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [turnOrder[i], turnOrder[j]] = [turnOrder[j], turnOrder[i]];
    }
    const activePlayerId = turnOrder[0];
    const nextPlayerId =
      activeVariant === "chaos" ? null : turnOrder.length > 1 ? turnOrder[1] : null;

    const livesMap = Object.fromEntries(
      players.map((p) => [p.id, isEliminationMode ? 1 : settings.lives])
    );
    const zeroMap = Object.fromEntries(players.map((p) => [p.id, 0]));

    const reqStart = computeRequiredStartLetter(
      activeVariant,
      settings.letterRule,
      null,
      mods.chosenRoundLetter,
      mods.bannedLetters
    );

    const timerSec = computeTurnTimerSec({
      activeVariant,
      settings,
      usedWords: [],
      isEliminationMode,
      chainRound: 1,
      eliminationRound: 1,
    });
    const initialBanner =
      settings.mode === "mixed_elimination"
        ? `Round 1 (${MODE_LABELS[activeVariant]}): ${mods.bannerMessage ?? "Standard chain"}`
        : settings.mode === "elimination"
        ? `Elimination Round 1: ${settings.turnsPerRound} turns per player`
        : mods.bannerMessage;

    return {
      settings,
      players,
      aliveIds: [...turnOrder],
      eliminationOrder: [],
      lives: livesMap,
      activeVariant,
      isEliminationMode,
      chainRound: 1,
      cycleTurnsCompleted: 0,
      eliminationRound: 1,
      roundTurnsTaken: { ...zeroMap },
      roundScore: { ...zeroMap },
      roundLongest: { ...zeroMap },
      roundTotalResponseMs: { ...zeroMap },
      roundValidCount: { ...zeroMap },
      turnOrder,
      activePlayerId,
      nextPlayerId,
      turnStartedAt: now,
      turnDeadline: now + timerSec * 1000,
      turnTotalSec: timerSec,
      previousWord: null,
      requiredStartLetter: reqStart,
      chosenRoundLetter: mods.chosenRoundLetter,
      bannedLetters: mods.bannedLetters,
      requiredContainLetter: mods.requiredContainLetter,
      bannerMessage: initialBanner,
      livePreviewText: "",
      usedWords: [],
      history: [],
      totalLetters: { ...zeroMap },
      longestWord: Object.fromEntries(players.map((p) => [p.id, { word: "", len: 0 }])),
      validWordsCount: { ...zeroMap },
      totalResponseMs: { ...zeroMap },
    };
  },

  handleEvent(state, playerId, eventType, payload, now) {
    if (eventType === "typing_preview") {
      if (!state.settings.liveTypingPreview) return { state, changed: false };
      if (playerId !== state.activePlayerId) return { state, changed: false };
      const text = String((payload as { text?: string })?.text ?? "")
        .replace(/[^A-Za-z]/g, "")
        .slice(0, 28);
      if (text === state.livePreviewText) return { state, changed: false };
      return { state: { ...state, livePreviewText: text }, changed: true };
    }

    if (eventType === "submit_word") {
      if (playerId !== state.activePlayerId) {
        return { state, changed: false, error: "Not your turn." };
      }
      const rawWord = String((payload as { word?: string })?.word ?? "");
      const check = validateWordSubmission(state, rawWord);
      if (!check.ok) {
        return { state, changed: false, error: check.reason };
      }

      const word = check.word;
      const responseMs = Math.max(0, now - state.turnStartedAt);
      const player = state.players.find((p) => p.id === playerId);
      const entry: WordHistoryEntry = {
        id: `${state.usedWords.length + 1}-${playerId}`,
        playerId,
        nickname: player?.nickname ?? "Player",
        word,
        round: state.eliminationRound,
        responseMs,
      };

      const prevLongest = state.longestWord[playerId] ?? { word: "", len: 0 };
      const nextLongest =
        word.length > prevLongest.len ? { word, len: word.length } : prevLongest;

      const nextState: WordChainState = {
        ...state,
        cycleTurnsCompleted: state.isEliminationMode ? 0 : state.cycleTurnsCompleted + 1,
        previousWord: word,
        usedWords: [...state.usedWords, word],
        history: [...state.history, entry],
        livePreviewText: "",
        totalLetters: {
          ...state.totalLetters,
          [playerId]: (state.totalLetters[playerId] ?? 0) + word.length,
        },
        longestWord: { ...state.longestWord, [playerId]: nextLongest },
        validWordsCount: {
          ...state.validWordsCount,
          [playerId]: (state.validWordsCount[playerId] ?? 0) + 1,
        },
        totalResponseMs: {
          ...state.totalResponseMs,
          [playerId]: (state.totalResponseMs[playerId] ?? 0) + responseMs,
        },
        roundTurnsTaken: {
          ...state.roundTurnsTaken,
          [playerId]: (state.roundTurnsTaken[playerId] ?? 0) + 1,
        },
        roundScore: {
          ...state.roundScore,
          [playerId]: (state.roundScore[playerId] ?? 0) + word.length,
        },
        roundLongest: {
          ...state.roundLongest,
          [playerId]: Math.max(state.roundLongest[playerId] ?? 0, word.length),
        },
        roundTotalResponseMs: {
          ...state.roundTotalResponseMs,
          [playerId]: (state.roundTotalResponseMs[playerId] ?? 0) + responseMs,
        },
        roundValidCount: {
          ...state.roundValidCount,
          [playerId]: (state.roundValidCount[playerId] ?? 0) + 1,
        },
      };

      const res = advanceTurn(nextState, now);
      return { state: res.state, changed: true, finished: res.finished };
    }

    return { state, changed: false, error: "Unsupported action." };
  },

  onTick(state, now) {
    if (now < state.turnDeadline) {
      return { state, changed: false };
    }

    const activeId = state.activePlayerId;

    if (state.isEliminationMode) {
      // Timeout scores 0 for this turn and increments roundTurnsTaken
      const nextState: WordChainState = {
        ...state,
        livePreviewText: "",
        roundTurnsTaken: {
          ...state.roundTurnsTaken,
          [activeId]: (state.roundTurnsTaken[activeId] ?? 0) + 1,
        },
      };
      const res = advanceTurn(nextState, now);
      return { state: res.state, changed: true, finished: res.finished };
    }

    // Normal mode: lose 1 life; eliminate at 0
    const nextLives = Math.max(0, (state.lives[activeId] ?? 1) - 1);
    const lives = { ...state.lives, [activeId]: nextLives };
    let aliveIds = [...state.aliveIds];
    let eliminationOrder = [...state.eliminationOrder];

    if (nextLives === 0) {
      aliveIds = aliveIds.filter((id) => id !== activeId);
      eliminationOrder.push(activeId);
    }

    const updated: WordChainState = {
      ...state,
      cycleTurnsCompleted: state.cycleTurnsCompleted + 1,
      lives,
      aliveIds,
      eliminationOrder,
      livePreviewText: "",
    };

    if (aliveIds.length <= 1) {
      return { state: updated, changed: true, finished: buildFinalSummary(updated) };
    }

    const res = advanceTurn(updated, now);
    return { state: res.state, changed: true, finished: res.finished };
  },

  onPlayerDisconnect(state, playerId) {
    const players = state.players.map((p) =>
      p.id === playerId ? { ...p, connected: false } : p
    );
    return { state: { ...state, players }, changed: true };
  },

  onPlayerReconnect(state, playerId) {
    const players = state.players.map((p) =>
      p.id === playerId ? { ...p, connected: true } : p
    );
    return { state: { ...state, players }, changed: true };
  },

  viewFor(state, _playerId) {
    const minLength = computeMinLength(state);
    // Dictionary is NEVER sent to clients
    return {
      mode: state.settings.mode,
      modeLabel: MODE_LABELS[state.settings.mode],
      letterRule: state.settings.letterRule,
      activeVariant: state.activeVariant,
      isEliminationMode: state.isEliminationMode,
      chainRound: state.isEliminationMode ? state.eliminationRound : state.chainRound,
      timerDecayEnabled: state.settings.timerDecayEnabled,
      eliminationRound: state.eliminationRound,
      turnsPerRound: state.settings.turnsPerRound,
      roundTurnsTaken: state.roundTurnsTaken,
      roundScore: state.roundScore,

      aliveIds: state.aliveIds,
      totalPlayers: state.players.length,
      lives: state.lives,
      maxLives: state.isEliminationMode ? 1 : state.settings.lives,

      activePlayerId: state.activePlayerId,
      nextPlayerId: state.nextPlayerId,
      turnDeadline: state.turnDeadline,
      turnTotalSec: state.turnTotalSec,

      previousWord: state.previousWord,
      requiredStartLetter: state.requiredStartLetter,
      minLength,
      totalWords: state.usedWords.length,
      bannedLetters: state.bannedLetters,
      requiredContainLetter: state.requiredContainLetter,
      bannerMessage: state.bannerMessage,
      livePreviewText: state.settings.liveTypingPreview ? state.livePreviewText : "",
      liveTypingPreviewEnabled: state.settings.liveTypingPreview,
      history: state.history.slice(-40),
      totalLetters: state.totalLetters,
    };
  },
};
