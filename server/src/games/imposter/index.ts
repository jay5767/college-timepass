import { z } from "zod";
import {
  levenshtein,
  normalizeText,
  type AwardEntry,
  type GameMeta,
  type GameRankingEntry,
  type GameResultSummary,
  type RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import { loadJsonData } from "../../data/DataLoader.js";

export interface ImposterWord {
  text: string;
  difficulty: "easy" | "medium" | "hard";
  hint: string;
  aliases: string[];
}

export interface ImposterCategory {
  id: string;
  name: string;
  group: "classic" | "themed";
  words: ImposterWord[];
}

interface ImposterDataset {
  categories: ImposterCategory[];
}

let cachedCategories: ImposterCategory[] | null = null;
export function getImposterCategories(): ImposterCategory[] {
  if (!cachedCategories) {
    const data = loadJsonData<ImposterDataset>("imposter/categories.json");
    cachedCategories = data.categories;
  }
  return cachedCategories;
}

export type ImposterPhase =
  | "ROLE_REVEAL"
  | "CLUES"
  | "DISCUSSION"
  | "VOTING"
  | "VOTE_REVEAL"
  | "IMPOSTER_GUESS"
  | "ROUND_RESULT";

export interface ImposterClueEntry {
  id: string;
  playerId: string;
  nickname: string;
  pass: number;
  word: string;
  timedOut: boolean;
}

export interface ImposterVoteEntry {
  voterId: string;
  voterName: string;
  targetId: string; // playerId or "skip"
  targetName: string;
}

export interface ImposterSettings {
  categories: string[];
  difficulty: "easy" | "medium" | "hard" | "mixed";
  imposterCount: number;
  imposterClueMode: "nothing" | "category" | "hint";
  clueStyle: "one_word" | "sentence";
  cluePasses: number;
  clueTimerSec: number;
  discussionTimerSec: number;
  rounds: number;
  allowDuplicateClues: boolean;
  voiceMode: boolean;
  voiceSpeakScope: "full_round" | "discussion_only";
}

export interface ImposterState {
  settings: ImposterSettings;
  players: RoomPlayer[];
  round: number;
  totalRounds: number;
  phase: ImposterPhase;
  phaseDeadline: number | null;
  phaseTotalSec: number;

  // Secret round data (NEVER exposed directly by viewFor)
  secretWord: ImposterWord;
  secretCategoryName: string;
  imposterIds: string[];
  usedWordKeys: string[];
  imposterHistory: Record<string, number>;
  lastRoundImposters: string[];

  // Round progress
  seenRoleIds: string[];
  aliveIds: string[];
  ejectedIds: string[];
  turnOrder: string[];
  currentTurnIdx: number;
  currentPass: number;
  totalPassesThisCycle: number;
  typingPlayerId: string | null;
  clues: ImposterClueEntry[];

  // Discussion & voting
  suspectMarkers: Record<string, string | null>; // voterId -> suspected playerId
  readyToVoteIds: string[];
  votes: Record<string, string>; // voterId -> targetId ("skip" or playerId)
  lockedVoteIds: string[];
  voteCycle: number;
  isRevote: boolean;
  revoteCandidates: string[];
  voteRevealEntries: ImposterVoteEntry[];
  voteRevealStartedAt: number;
  lastEjectedId: string | null;
  lastEjectedRole: "imposter" | "crew" | null;
  guessingImposterId: string | null;
  imposterGuessText: string | null;
  imposterGuessCorrect: boolean | null;

  // Scores & Award tracking
  scores: Record<string, number>;
  roundPointsDelta: Record<string, number>;
  roundWinner: "crew" | "imposters" | "void" | null;
  roundWinReason: string | null;
  imposterWinsByPlayer: Record<string, number>;
  correctVotesByPlayer: Record<string, number>;
  clueSuspectCounts: Record<string, number>; // playerId -> suspect count on survival
  bestSurvivingImposterClue: { playerId: string; nickname: string; word: string; suspects: number } | null;
}

export const imposterSettingsSchema = z.object({
  categories: z.array(z.string()),
  difficulty: z.enum(["easy", "medium", "hard", "mixed"]),
  imposterCount: z.coerce.number().int().min(1).max(4),
  imposterClueMode: z.enum(["nothing", "category", "hint"]),
  clueStyle: z.enum(["one_word", "sentence"]),
  cluePasses: z.coerce.number().int().min(1).max(4),
  clueTimerSec: z.coerce.number().int().refine((v) => [0, 15, 30, 45, 60].includes(v)),
  discussionTimerSec: z.coerce.number().int().min(0).max(300),
  rounds: z.coerce.number().int().min(1).max(10),
  allowDuplicateClues: z.boolean(),
  voiceMode: z.boolean(),
  voiceSpeakScope: z.enum(["full_round", "discussion_only"]),
});

function buildImposterMeta(): GameMeta {
  let categoryOptions: { value: string; label: string; group?: string }[] = [];
  try {
    categoryOptions = getImposterCategories().map((c) => ({
      value: c.id,
      label: c.name,
      group: c.group === "classic" ? "Classic" : "Themed",
    }));
  } catch {
    categoryOptions = [];
  }

  return {
    id: "imposter",
    name: "Imposter",
    description: "Give one-word clues, spot the faker, and vote them out.",
    minPlayers: 3,
    maxPlayers: 12,
    soloAllowed: false,
    implemented: true,
    howToPlay: {
      summary:
        "Everyone gets the same secret word except the imposter. Blend in with one-word clues, debate who sounds off, and vote them out.",
      steps: [
        "Set up: three or more players join and the host hits Start.",
        "Deal: everyone gets the same secret word except the imposter, who gets nothing or just a hint.",
        "Clues: go round the circle, each saying one word about the secret word, for two to four passes; blend in if you are the imposter.",
        "Discuss: talk about whose clue felt off; the imposter argues too.",
        "Vote: everyone points at who they think the imposter is. Catch the imposter and the crew wins; if the imposter is caught but guesses the word, the imposter wins instead.",
      ],
    },
    defaultSettings: {
      categories: categoryOptions.map((o) => o.value),
      difficulty: "easy",
      imposterCount: 1,
      imposterClueMode: "category",
      clueStyle: "one_word",
      cluePasses: 1,
      clueTimerSec: 60,
      discussionTimerSec: 120,
      rounds: 2,
      allowDuplicateClues: false,
      voiceMode: false,
      voiceSpeakScope: "full_round",
    },
    settingsSchema: [
      {
        key: "voiceMode",
        label: "Voice Mode (Oral Clues)",
        type: "boolean",
        description: "Players say their clue orally on their timed turn and pass the turn instead of typing.",
      },
      {
        key: "voiceSpeakScope",
        label: "Voice Speaking Rules",
        type: "select",
        options: [
          { value: "full_round", label: "Full Round (Everyone hears & speaks)" },
          { value: "discussion_only", label: "Discussion Round Only (+ Turn Speaker)" },
        ],
      },
      {
        key: "categories",
        label: "Word Categories",
        type: "multiselect",
        options: categoryOptions,
        minSelected: 1,
        searchable: true,
      },
      {
        key: "difficulty",
        label: "Word Difficulty",
        type: "select",
        options: [
          { value: "easy", label: "Easy" },
          { value: "medium", label: "Medium" },
          { value: "hard", label: "Hard" },
          { value: "mixed", label: "Mixed" },
        ],
      },
      {
        key: "imposterCount",
        label: "Imposters",
        type: "number",
        min: 1,
        max: 4,
        step: 1,
      },
      {
        key: "imposterClueMode",
        label: "Imposter Sees",
        type: "select",
        options: [
          { value: "nothing", label: "Nothing", description: "Hardest for imposters: they see neither the word nor the category." },
          { value: "category", label: "Category Only", description: "Imposters know the word's category (e.g. Food) so they can bluff." },
          { value: "hint", label: "Vague Hint", description: "Imposters get a subtle hint word related to the secret word." },
        ],
      },
      {
        key: "clueStyle",
        label: "Clue Format",
        type: "select",
        options: [
          { value: "one_word", label: "One Word", description: "Each player gives a single-word clue on their turn." },
          { value: "sentence", label: "Sentence / Phrase", description: "Players can describe clues using a short sentence or phrase." },
        ],
      },
      {
        key: "cluePasses",
        label: "Clue Passes",
        type: "select",
        options: [
          { value: "1", label: "1" },
          { value: "2", label: "2" },
          { value: "3", label: "3" },
          { value: "4", label: "4" },
        ],
      },
      {
        key: "clueTimerSec",
        label: "Clue Timer",
        type: "select",
        options: [
          { value: "15", label: "15s" },
          { value: "30", label: "30s" },
          { value: "45", label: "45s" },
          { value: "60", label: "60s" },
          { value: "0", label: "Off" },
        ],
      },
      {
        key: "discussionTimerSec",
        label: "Discussion Timer",
        type: "number",
        min: 0,
        max: 300,
        step: 15,
        unit: "s",
        description: "0s goes straight to asking the host to open voting (no wait timer).",
      },
      {
        key: "rounds",
        label: "Rounds",
        type: "number",
        min: 1,
        max: 10,
        step: 1,
      },
      {
        key: "allowDuplicateClues",
        label: "Allow Duplicate Clues",
        type: "boolean",
      },
    ],
  };
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickWordForRound(
  settings: ImposterSettings,
  usedKeys: string[]
): { word: ImposterWord; categoryName: string; key: string } {
  const allCats = getImposterCategories();
  const chosenSet = new Set(settings.categories);
  const matchingCats = allCats.filter((c) => chosenSet.has(c.id));
  const poolCats = matchingCats.length > 0 ? matchingCats : allCats;

  const used = new Set(usedKeys);
  const candidates: { word: ImposterWord; categoryName: string; key: string }[] = [];

  for (const cat of poolCats) {
    for (const w of cat.words) {
      if (settings.difficulty !== "mixed" && w.difficulty !== settings.difficulty) continue;
      const key = `${cat.id}:${w.text.toLowerCase()}`;
      if (!used.has(key)) {
        candidates.push({ word: w, categoryName: cat.name, key });
      }
    }
  }

  // Fallback if all unused words exhausted
  if (candidates.length === 0) {
    for (const cat of poolCats) {
      for (const w of cat.words) {
        candidates.push({
          word: w,
          categoryName: cat.name,
          key: `${cat.id}:${w.text.toLowerCase()}`,
        });
      }
    }
  }

  return candidates[Math.floor(Math.random() * candidates.length)];
}

function pickFairImposters(
  activePlayers: RoomPlayer[],
  requestedCount: number,
  history: Record<string, number>,
  lastRoundImposters: string[]
): string[] {
  const maxAllowed = Math.max(1, Math.floor(activePlayers.length / 3));
  const count = Math.min(requestedCount, maxAllowed);
  const lastSet = new Set(lastRoundImposters);

  const eligible =
    activePlayers.length > 3
      ? activePlayers.filter((p) => !lastSet.has(p.id))
      : activePlayers;

  const pool = eligible.length >= count ? eligible : activePlayers;
  const sorted = shuffle(pool).sort(
    (a, b) => (history[a.id] ?? 0) - (history[b.id] ?? 0)
  );
  return sorted.slice(0, count).map((p) => p.id);
}

export function isSingleWordClueValid(raw: string): { ok: true; word: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "Enter a one-word clue." };
  if (trimmed.length > 20) return { ok: false, error: "Clue max 20 characters." };
  if (/\s/.test(trimmed)) return { ok: false, error: "Clue must be a single word (no spaces)." };
  if (!/^[A-Za-z][A-Za-z'-]*$/.test(trimmed)) {
    return { ok: false, error: "Use letters, apostrophes, or hyphens only." };
  }
  return { ok: true, word: trimmed };
}

export function isSentenceClueValid(raw: string): { ok: true; word: string } | { ok: false; error: string } {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (cleaned.length < 2) return { ok: false, error: "Write a short phrase or sentence." };
  if (cleaned.length > 120) return { ok: false, error: "Description max 120 characters." };
  if (!/[A-Za-z]/.test(cleaned)) {
    return { ok: false, error: "Include letters in your description." };
  }
  return { ok: true, word: cleaned };
}

export function clueLeaksSecretForCrew(clue: string, secretWord: ImposterWord): boolean {
  const normClue = normalizeText(clue).replace(/\s+/g, "");
  const normSecret = normalizeText(secretWord.text).replace(/\s+/g, "");
  if (!normClue || !normSecret) return false;
  if (normClue === normSecret) return true;
  if (normClue.length >= 3 && (normSecret.includes(normClue) || normClue.includes(normSecret))) {
    return true;
  }
  return false;
}

function stripPlural(s: string): string {
  if (s.endsWith("es") && s.length > 4) return s.slice(0, -2);
  if (s.endsWith("s") && s.length > 3) return s.slice(0, -1);
  return s;
}

export function isImposterGuessCorrect(guess: string, secretWord: ImposterWord): boolean {
  const normGuess = normalizeText(guess);
  if (!normGuess) return false;
  const targets = [secretWord.text, ...secretWord.aliases].map((t) => normalizeText(t));

  for (const target of targets) {
    if (!target) continue;
    if (normGuess === target) return true;
    if (stripPlural(normGuess) === stripPlural(target)) return true;
    const compactGuess = normGuess.replace(/\s+/g, "");
    const compactTarget = target.replace(/\s+/g, "");
    if (compactGuess === compactTarget) return true;
    if (compactTarget.length >= 5 && levenshtein(compactGuess, compactTarget) <= 1) {
      return true;
    }
  }
  return false;
}

function setupRound(
  prevState: Omit<
    ImposterState,
    | "phase"
    | "phaseDeadline"
    | "phaseTotalSec"
    | "secretWord"
    | "secretCategoryName"
    | "imposterIds"
    | "seenRoleIds"
    | "aliveIds"
    | "ejectedIds"
    | "turnOrder"
    | "currentTurnIdx"
    | "currentPass"
    | "totalPassesThisCycle"
    | "typingPlayerId"
    | "clues"
    | "suspectMarkers"
    | "readyToVoteIds"
    | "votes"
    | "lockedVoteIds"
    | "voteCycle"
    | "isRevote"
    | "revoteCandidates"
    | "voteRevealEntries"
    | "voteRevealStartedAt"
    | "lastEjectedId"
    | "lastEjectedRole"
    | "guessingImposterId"
    | "imposterGuessText"
    | "imposterGuessCorrect"
    | "roundPointsDelta"
    | "roundWinner"
    | "roundWinReason"
  >,
  now: number
): ImposterState {
  const connected = prevState.players.filter((p) => p.connected);
  const poolPlayers = connected.length >= 3 ? connected : prevState.players;

  const picked = pickWordForRound(prevState.settings, prevState.usedWordKeys);
  const imposters = pickFairImposters(
    poolPlayers,
    prevState.settings.imposterCount,
    prevState.imposterHistory,
    prevState.lastRoundImposters
  );

  const nextHistory = { ...prevState.imposterHistory };
  for (const impId of imposters) {
    nextHistory[impId] = (nextHistory[impId] ?? 0) + 1;
  }

  const aliveIds = poolPlayers.map((p) => p.id);

  return {
    ...prevState,
    phase: "ROLE_REVEAL",
    phaseDeadline: now + 25_000,
    phaseTotalSec: 25,
    secretWord: picked.word,
    secretCategoryName: picked.categoryName,
    imposterIds: imposters,
    usedWordKeys: [...prevState.usedWordKeys, picked.key],
    imposterHistory: nextHistory,
    lastRoundImposters: imposters,
    seenRoleIds: [],
    aliveIds,
    ejectedIds: [],
    turnOrder: shuffle(aliveIds),
    currentTurnIdx: 0,
    currentPass: 1,
    totalPassesThisCycle: prevState.settings.cluePasses,
    typingPlayerId: null,
    clues: [],
    suspectMarkers: {},
    readyToVoteIds: [],
    votes: {},
    lockedVoteIds: [],
    voteCycle: 1,
    isRevote: false,
    revoteCandidates: [],
    voteRevealEntries: [],
    voteRevealStartedAt: now,
    lastEjectedId: null,
    lastEjectedRole: null,
    guessingImposterId: null,
    imposterGuessText: null,
    imposterGuessCorrect: null,
    roundPointsDelta: Object.fromEntries(prevState.players.map((p) => [p.id, 0])),
    roundWinner: null,
    roundWinReason: null,
  };
}

function startCluesPhase(state: ImposterState, passes: number, now: number): ImposterState {
  const connectedAlive = state.aliveIds.filter((id) =>
    state.players.find((p) => p.id === id)?.connected
  );
  const order =
    state.turnOrder.length > 0 && state.voteCycle === 1
      ? state.turnOrder.filter((id) => state.aliveIds.includes(id))
      : shuffle(connectedAlive.length > 0 ? connectedAlive : state.aliveIds);

  const timerSec = state.settings.clueTimerSec;
  return {
    ...state,
    phase: "CLUES",
    turnOrder: order,
    currentTurnIdx: 0,
    currentPass: 1,
    totalPassesThisCycle: passes,
    typingPlayerId: null,
    phaseTotalSec: timerSec,
    phaseDeadline: timerSec > 0 ? now + timerSec * 1000 : null,
  };
}

function startDiscussionPhase(state: ImposterState, now: number): ImposterState {
  const baseSec = state.settings.discussionTimerSec;
  const sec =
    baseSec <= 0
      ? 0
      : state.voteCycle === 1
      ? baseSec
      : Math.max(15, Math.floor(baseSec / 2));

  return {
    ...state,
    phase: "DISCUSSION",
    typingPlayerId: null,
    readyToVoteIds: [],
    phaseTotalSec: sec,
    phaseDeadline: sec > 0 ? now + sec * 1000 : null,
  };
}

function startVotingPhase(
  state: ImposterState,
  now: number,
  isRevote = false,
  revoteCandidates: string[] = []
): ImposterState {
  return {
    ...state,
    phase: "VOTING",
    votes: {},
    lockedVoteIds: [],
    isRevote,
    revoteCandidates,
    phaseTotalSec: 30,
    phaseDeadline: now + 30_000,
  };
}

function advanceTurnOrDiscussion(state: ImposterState, now: number): ImposterState {
  let nextIdx = state.currentTurnIdx + 1;
  let nextPass = state.currentPass;

  // Skip disconnected players automatically
  while (true) {
    if (nextIdx >= state.turnOrder.length) {
      if (nextPass >= state.totalPassesThisCycle) {
        return startDiscussionPhase(state, now);
      }
      nextPass++;
      nextIdx = 0;
    }
    const candidateId = state.turnOrder[nextIdx];
    const p = state.players.find((pl) => pl.id === candidateId);
    if (p && p.connected && state.aliveIds.includes(candidateId)) {
      const sec = state.settings.clueTimerSec;
      return {
        ...state,
        currentTurnIdx: nextIdx,
        currentPass: nextPass,
        typingPlayerId: null,
        phaseTotalSec: sec,
        phaseDeadline: sec > 0 ? now + sec * 1000 : null,
      };
    }
    nextIdx++;
    // Guard against all disconnected
    if (nextIdx > state.turnOrder.length * 2) {
      return startDiscussionPhase(state, now);
    }
  }
}

function awardRoundPoints(
  state: ImposterState,
  winner: "crew" | "imposters",
  reason: string,
  decidingVotes: Record<string, string>,
  now: number,
  guessedCorrect = false
): ImposterState {
  const delta: Record<string, number> = Object.fromEntries(
    state.players.map((p) => [p.id, 0])
  );
  const scores = { ...state.scores };
  const impWins = { ...state.imposterWinsByPlayer };
  const correctVotes = { ...state.correctVotesByPlayer };
  let bestClue = state.bestSurvivingImposterClue;

  const impSet = new Set(state.imposterIds);

  if (winner === "crew") {
    for (const p of state.players) {
      if (impSet.has(p.id)) continue;
      let pts = 2;
      const votedFor = decidingVotes[p.id];
      if (votedFor && impSet.has(votedFor)) {
        pts += 1;
        correctVotes[p.id] = (correctVotes[p.id] ?? 0) + 1;
      }
      delta[p.id] = pts;
      scores[p.id] = (scores[p.id] ?? 0) + pts;
    }
  } else {
    const impPts = guessedCorrect ? 2 : 3;
    for (const impId of state.imposterIds) {
      delta[impId] = impPts;
      scores[impId] = (scores[impId] ?? 0) + impPts;
      impWins[impId] = (impWins[impId] ?? 0) + 1;

      if (!guessedCorrect) {
        // Track Smoothest Clue among surviving imposters
        const suspectsOnImp = Object.values(state.suspectMarkers).filter((t) => t === impId).length;
        const impClue = state.clues.find((c) => c.playerId === impId && !c.timedOut);
        if (impClue) {
          if (!bestClue || suspectsOnImp < bestClue.suspects) {
            bestClue = {
              playerId: impId,
              nickname: impClue.nickname,
              word: impClue.word,
              suspects: suspectsOnImp,
            };
          }
        }
      }
    }
  }

  return {
    ...state,
    phase: "ROUND_RESULT",
    phaseTotalSec: 0,
    phaseDeadline: null,
    scores,
    roundPointsDelta: delta,
    roundWinner: winner,
    roundWinReason: reason,
    imposterWinsByPlayer: impWins,
    correctVotesByPlayer: correctVotes,
    bestSurvivingImposterClue: bestClue,
  };
}

function finalizeVoteReveal(state: ImposterState, now: number): ImposterState {
  const tally = new Map<string, number>();
  for (const entry of state.voteRevealEntries) {
    tally.set(entry.targetId, (tally.get(entry.targetId) ?? 0) + 1);
  }

  let maxVotes = 0;
  for (const count of tally.values()) {
    if (count > maxVotes) maxVotes = count;
  }

  const leaders = Array.from(tally.entries())
    .filter(([, count]) => count === maxVotes)
    .map(([targetId]) => targetId);

  const playerLeaders = leaders.filter((id) => id !== "skip");

  // Unique non-skip winner -> eject!
  if (leaders.length === 1 && playerLeaders.length === 1) {
    const ejectedId = playerLeaders[0];
    const wasImposter = state.imposterIds.includes(ejectedId);
    const nextEjected = [...state.ejectedIds, ejectedId];
    const nextAlive = state.aliveIds.filter((id) => id !== ejectedId);

    const aliveImposters = state.imposterIds.filter((id) => nextAlive.includes(id));
    const aliveCrew = nextAlive.filter((id) => !state.imposterIds.includes(id));

    const updated: ImposterState = {
      ...state,
      ejectedIds: nextEjected,
      aliveIds: nextAlive,
      lastEjectedId: ejectedId,
      lastEjectedRole: wasImposter ? "imposter" : "crew",
    };

    if (aliveImposters.length === 0) {
      // Last imposter ejected -> gets 20s to guess the secret word
      return {
        ...updated,
        phase: "IMPOSTER_GUESS",
        guessingImposterId: ejectedId,
        phaseTotalSec: 20,
        phaseDeadline: now + 20_000,
      };
    }

    if (aliveImposters.length >= aliveCrew.length) {
      return awardRoundPoints(
        updated,
        "imposters",
        "Imposters outnumbered the crew.",
        state.votes,
        now
      );
    }

    if (state.voteCycle >= state.imposterIds.length + 1) {
      return awardRoundPoints(
        updated,
        "imposters",
        "Imposters survived the maximum vote cycles.",
        state.votes,
        now
      );
    }

    return startCluesPhase({ ...updated, voteCycle: state.voteCycle + 1 }, 1, now);
  }

  // Tie or Skip highest
  if (!state.isRevote && playerLeaders.length >= 2) {
    return startVotingPhase(state, now, true, playerLeaders);
  }

  // Second tie or Skip won outright -> nobody ejected
  const updated: ImposterState = {
    ...state,
    lastEjectedId: null,
    lastEjectedRole: null,
  };

  if (state.imposterIds.length === 1 || state.voteCycle >= state.imposterIds.length + 1) {
    return awardRoundPoints(
      updated,
      "imposters",
      "Imposters survived without being caught.",
      state.votes,
      now
    );
  }

  return startCluesPhase({ ...updated, voteCycle: state.voteCycle + 1 }, 1, now);
}

function enterVoteReveal(state: ImposterState, now: number): ImposterState {
  const entries: ImposterVoteEntry[] = state.aliveIds.map((voterId) => {
    const voter = state.players.find((p) => p.id === voterId);
    const targetId = state.votes[voterId] ?? "skip";
    const target =
      targetId === "skip" ? null : state.players.find((p) => p.id === targetId);
    return {
      voterId,
      voterName: voter?.nickname ?? "Player",
      targetId,
      targetName: targetId === "skip" ? "Skip" : target?.nickname ?? "Player",
    };
  });

  const revealSeconds = Math.max(3, Math.ceil(entries.length * 0.7 + 1.5));
  return {
    ...state,
    phase: "VOTE_REVEAL",
    voteRevealEntries: entries,
    voteRevealStartedAt: now,
    phaseTotalSec: revealSeconds,
    phaseDeadline: now + revealSeconds * 1000,
  };
}

function buildFinalSummary(state: ImposterState): GameResultSummary {
  const sorted = [...state.players].sort(
    (a, b) => (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0)
  );
  const topScore = state.scores[sorted[0]?.id ?? ""] ?? 0;

  let currentRank = 1;
  const rankings: GameRankingEntry[] = sorted.map((p, idx) => {
    const sc = state.scores[p.id] ?? 0;
    if (idx > 0 && sc < (state.scores[sorted[idx - 1].id] ?? 0)) {
      currentRank = idx + 1;
    }
    return {
      playerId: p.id,
      nickname: p.nickname,
      score: sc,
      rank: currentRank,
      isWinner: sc === topScore && topScore > 0,
      stats: `${state.correctVotesByPlayer[p.id] ?? 0} correct votes`,
    };
  });

  const awards: AwardEntry[] = [];

  const bestBlufferId = Object.entries(state.imposterWinsByPlayer).sort(
    (a, b) => b[1] - a[1]
  )[0];
  if (bestBlufferId && bestBlufferId[1] > 0) {
    const p = state.players.find((pl) => pl.id === bestBlufferId[0]);
    if (p) {
      awards.push({
        title: "Best Bluffer",
        playerId: p.id,
        playerName: p.nickname,
        detail: `${bestBlufferId[1]} imposter win${bestBlufferId[1] > 1 ? "s" : ""}`,
      });
    }
  }

  const sharpestId = Object.entries(state.correctVotesByPlayer).sort(
    (a, b) => b[1] - a[1]
  )[0];
  if (sharpestId && sharpestId[1] > 0) {
    const p = state.players.find((pl) => pl.id === sharpestId[0]);
    if (p) {
      awards.push({
        title: "Sharpest Detective",
        playerId: p.id,
        playerName: p.nickname,
        detail: `${sharpestId[1]} accurate imposter vote${sharpestId[1] > 1 ? "s" : ""}`,
      });
    }
  }

  if (state.bestSurvivingImposterClue) {
    awards.push({
      title: "Smoothest Clue",
      playerId: state.bestSurvivingImposterClue.playerId,
      playerName: state.bestSurvivingImposterClue.nickname,
      detail: `"${state.bestSurvivingImposterClue.word}" (${state.bestSurvivingImposterClue.suspects} suspect marks)`,
    });
  }

  return {
    gameId: "imposter",
    rankings,
    awards,
    summaryNote: `Completed ${state.totalRounds} round${state.totalRounds > 1 ? "s" : ""} of Imposter.`,
  };
}

export const imposterServerModule: ServerGameModule<ImposterState, ImposterSettings> = {
  meta: buildImposterMeta(),
  settingsSchema: imposterSettingsSchema,
  defaultSettings: buildImposterMeta().defaultSettings as unknown as ImposterSettings,

  initGame(players, rawSettings, now) {
    const settings: ImposterSettings = {
      ...this.defaultSettings,
      ...rawSettings,
      cluePasses: Number(rawSettings.cluePasses ?? this.defaultSettings.cluePasses),
      clueTimerSec: Number(rawSettings.clueTimerSec ?? this.defaultSettings.clueTimerSec),
      discussionTimerSec: Number(
        rawSettings.discussionTimerSec ?? this.defaultSettings.discussionTimerSec
      ),
      rounds: Number(rawSettings.rounds ?? this.defaultSettings.rounds),
      imposterCount: Number(rawSettings.imposterCount ?? this.defaultSettings.imposterCount),
    };

    const baseScores = Object.fromEntries(players.map((p) => [p.id, 0]));
    return setupRound(
      {
        settings,
        players,
        round: 1,
        totalRounds: settings.rounds,
        usedWordKeys: [],
        imposterHistory: { ...baseScores },
        lastRoundImposters: [],
        scores: { ...baseScores },
        imposterWinsByPlayer: { ...baseScores },
        correctVotesByPlayer: { ...baseScores },
        clueSuspectCounts: { ...baseScores },
        bestSurvivingImposterClue: null,
      },
      now
    );
  },

  handleEvent(state, playerId, eventType, payload, now) {
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return { state, changed: false, error: "Spectators cannot act." };
    const isAlive = state.aliveIds.includes(playerId);

    if (eventType === "seen_role") {
      if (state.phase !== "ROLE_REVEAL" || !isAlive) return { state, changed: false };
      if (state.seenRoleIds.includes(playerId)) return { state, changed: false };
      const seenRoleIds = [...state.seenRoleIds, playerId];
      const connectedAlive = state.aliveIds.filter((id) =>
        state.players.find((p) => p.id === id)?.connected
      );
      if (connectedAlive.every((id) => seenRoleIds.includes(id))) {
        return { state: startCluesPhase({ ...state, seenRoleIds }, state.settings.cluePasses, now), changed: true };
      }
      return { state: { ...state, seenRoleIds }, changed: true };
    }

    if (eventType === "clue_typing") {
      if (state.phase !== "CLUES") return { state, changed: false };
      if (state.turnOrder[state.currentTurnIdx] !== playerId) return { state, changed: false };
      const typing = Boolean((payload as { typing?: boolean })?.typing);
      return {
        state: { ...state, typingPlayerId: typing ? playerId : null },
        changed: true,
      };
    }

    if (eventType === "submit_clue") {
      if (state.phase !== "CLUES" || !isAlive) {
        return { state, changed: false, error: "Not in clue phase." };
      }
      if (state.turnOrder[state.currentTurnIdx] !== playerId) {
        return { state, changed: false, error: "Not your turn." };
      }
      const rawWord = (payload as { word?: string })?.word ?? "";
      const valid =
        state.settings.clueStyle === "sentence"
          ? isSentenceClueValid(rawWord)
          : isSingleWordClueValid(rawWord);
      if (!valid.ok) return { state, changed: false, error: valid.error };

      if (!state.settings.allowDuplicateClues) {
        const lower = valid.word.toLowerCase();
        if (state.clues.some((c) => !c.timedOut && c.word.toLowerCase() === lower)) {
          return { state, changed: false, error: "That clue was already used this round." };
        }
      }

      // Check secret-word leak ONLY for crew players (never leak secret to imposter!)
      const isImposter = state.imposterIds.includes(playerId);
      if (!isImposter && clueLeaksSecretForCrew(valid.word, state.secretWord)) {
        return {
          state,
          changed: false,
          error: "Clue cannot be the secret word or part of it.",
        };
      }

      const entry: ImposterClueEntry = {
        id: `${state.currentPass}-${state.currentTurnIdx}-${playerId}`,
        playerId,
        nickname: player.nickname,
        pass: state.currentPass,
        word: valid.word,
        timedOut: false,
      };

      const nextState = advanceTurnOrDiscussion(
        { ...state, clues: [...state.clues, entry], typingPlayerId: null },
        now
      );
      return { state: nextState, changed: true };
    }

    if (eventType === "pass_turn") {
      if (!state.settings.voiceMode) {
        return { state, changed: false, error: "Voice Mode is not enabled." };
      }
      if (state.phase !== "CLUES" || !isAlive) {
        return { state, changed: false, error: "Not in clue phase." };
      }
      if (state.turnOrder[state.currentTurnIdx] !== playerId) {
        return { state, changed: false, error: "Not your turn." };
      }
      const entry: ImposterClueEntry = {
        id: `${state.currentPass}-${state.currentTurnIdx}-${playerId}`,
        playerId,
        nickname: player.nickname,
        pass: state.currentPass,
        word: "🎤 Spoke orally",
        timedOut: false,
      };
      const nextState = advanceTurnOrDiscussion(
        { ...state, clues: [...state.clues, entry], typingPlayerId: null },
        now
      );
      return { state: nextState, changed: true };
    }

    if (eventType === "toggle_suspect") {
      if (state.phase !== "DISCUSSION" || !isAlive) return { state, changed: false };
      const targetId = (payload as { targetId?: string | null })?.targetId ?? null;
      if (targetId && !state.aliveIds.includes(targetId)) {
        return { state, changed: false, error: "Invalid suspect target." };
      }
      const nextVal = state.suspectMarkers[playerId] === targetId ? null : targetId;
      return {
        state: {
          ...state,
          suspectMarkers: { ...state.suspectMarkers, [playerId]: nextVal },
        },
        changed: true,
      };
    }

    if (eventType === "ready_to_vote") {
      if (state.phase !== "DISCUSSION" || !isAlive) return { state, changed: false };
      const already = state.readyToVoteIds.includes(playerId);
      const nextReady = already
        ? state.readyToVoteIds.filter((id) => id !== playerId)
        : [...state.readyToVoteIds, playerId];
      const aliveConnected = state.aliveIds.filter((id) => {
        const p = state.players.find((pl) => pl.id === id);
        return Boolean(p?.connected);
      });
      const requiredIds = aliveConnected.length > 0 ? aliveConnected : state.aliveIds;
      if (requiredIds.length > 0 && requiredIds.every((id) => nextReady.includes(id))) {
        return {
          state: startVotingPhase({ ...state, readyToVoteIds: nextReady }, now),
          changed: true,
        };
      }
      return {
        state: { ...state, readyToVoteIds: nextReady },
        changed: true,
      };
    }

    if (eventType === "start_voting") {
      if (state.phase !== "DISCUSSION") return { state, changed: false };
      if (!player.isHost) {
        return { state, changed: false, error: "Only the host can start voting early." };
      }
      return {
        state: startVotingPhase(state, now),
        changed: true,
      };
    }

    if (eventType === "force_clues") {
      if (state.phase !== "ROLE_REVEAL") return { state, changed: false };
      if (!player.isHost) {
        return { state, changed: false, error: "Only the host can continue early." };
      }
      return {
        state: startCluesPhase(state, state.settings.cluePasses, now),
        changed: true,
      };
    }

    if (eventType === "cast_vote") {
      if (state.phase !== "VOTING" || !isAlive) {
        return { state, changed: false, error: "Voting is closed." };
      }
      const targetId = (payload as { targetId?: string })?.targetId ?? "";
      if (targetId !== "skip") {
        if (targetId === playerId) {
          return { state, changed: false, error: "You cannot vote for yourself." };
        }
        if (!state.aliveIds.includes(targetId)) {
          return { state, changed: false, error: "Invalid vote target." };
        }
        if (state.isRevote && !state.revoteCandidates.includes(targetId)) {
          return { state, changed: false, error: "Revote is limited to tied players." };
        }
      }

      const lock = Boolean((payload as { lock?: boolean })?.lock);
      const votes = { ...state.votes, [playerId]: targetId };
      const lockedVoteIds = lock
        ? Array.from(new Set([...state.lockedVoteIds, playerId]))
        : state.lockedVoteIds;

      const connectedAlive = state.aliveIds.filter((id) =>
        state.players.find((p) => p.id === id)?.connected
      );
      if (connectedAlive.every((id) => lockedVoteIds.includes(id))) {
        return {
          state: enterVoteReveal({ ...state, votes, lockedVoteIds }, now),
          changed: true,
        };
      }
      return { state: { ...state, votes, lockedVoteIds }, changed: true };
    }

    if (eventType === "guess_word") {
      if (state.phase !== "IMPOSTER_GUESS") return { state, changed: false };
      if (playerId !== state.guessingImposterId) {
        return { state, changed: false, error: "Only the caught imposter may guess." };
      }
      const guess = String((payload as { guess?: string })?.guess ?? "").trim();
      if (!guess) return { state, changed: false, error: "Enter your guess." };

      const correct = isImposterGuessCorrect(guess, state.secretWord);
      const updated = {
        ...state,
        imposterGuessText: guess,
        imposterGuessCorrect: correct,
      };
      const finishedState = correct
        ? awardRoundPoints(
            updated,
            "imposters",
            `Caught imposter guessed "${state.secretWord.text}"!`,
            state.votes,
            now,
            true
          )
        : awardRoundPoints(
            updated,
            "crew",
            `Imposter guessed "${guess}" — wrong!`,
            state.votes,
            now,
            false
          );
      return { state: finishedState, changed: true };
    }

    if (eventType === "next_round") {
      if (state.phase !== "ROUND_RESULT") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can advance early." };
      if (state.round >= state.totalRounds) {
        return { state, changed: true, finished: buildFinalSummary(state) };
      }
      return {
        state: setupRound({ ...state, round: state.round + 1 }, now),
        changed: true,
      };
    }

    return { state, changed: false, error: "Unsupported action." };
  },

  onTick(state, now) {
    if (state.phase === "VOTE_REVEAL") {
      if (state.phaseDeadline && now >= state.phaseDeadline) {
        return { state: finalizeVoteReveal(state, now), changed: true };
      }
      return { state, changed: false };
    }

    if (!state.phaseDeadline || now < state.phaseDeadline) {
      return { state, changed: false };
    }

    if (state.phase === "ROLE_REVEAL") {
      return {
        state: startCluesPhase(state, state.settings.cluePasses, now),
        changed: true,
      };
    }

    if (state.phase === "CLUES") {
      const activeId = state.turnOrder[state.currentTurnIdx];
      const activePlayer = state.players.find((p) => p.id === activeId);
      const timeoutEntry: ImposterClueEntry = {
        id: `${state.currentPass}-${state.currentTurnIdx}-${activeId}`,
        playerId: activeId,
        nickname: activePlayer?.nickname ?? "Player",
        pass: state.currentPass,
        word: "(no clue)",
        timedOut: true,
      };
      return {
        state: advanceTurnOrDiscussion(
          { ...state, clues: [...state.clues, timeoutEntry], typingPlayerId: null },
          now
        ),
        changed: true,
      };
    }

    if (state.phase === "DISCUSSION") {
      return { state: startVotingPhase(state, now), changed: true };
    }

    if (state.phase === "VOTING") {
      return { state: enterVoteReveal(state, now), changed: true };
    }

    if (state.phase === "IMPOSTER_GUESS") {
      const finishedState = awardRoundPoints(
        { ...state, imposterGuessText: "(no guess)", imposterGuessCorrect: false },
        "crew",
        "Imposter ran out of time to guess!",
        state.votes,
        now,
        false
      );
      return { state: finishedState, changed: true };
    }

    if (state.phase === "ROUND_RESULT") {
      // Wait explicitly for host to trigger Next Round / Show Final Results
      return { state, changed: false };
    }

    return { state, changed: false };
  },

  onPlayerDisconnect(state, playerId, now) {
    const players = state.players.map((p) =>
      p.id === playerId ? { ...p, connected: false } : p
    );
    let next: ImposterState = { ...state, players };

    // Spec: if disconnected player is the ONLY imposter, void round and re-deal
    if (
      state.imposterIds.length === 1 &&
      state.imposterIds[0] === playerId &&
      state.phase !== "ROUND_RESULT"
    ) {
      const connectedCount = players.filter((p) => p.connected).length;
      if (connectedCount >= 3) {
        next = setupRound(next, now);
        next.roundWinReason = "Previous deal voided after sole imposter disconnected.";
        return { state: next, changed: true };
      }
    }

    // If active clue giver disconnected, advance turn
    if (state.phase === "CLUES" && state.turnOrder[state.currentTurnIdx] === playerId) {
      return { state: advanceTurnOrDiscussion(next, now), changed: true };
    }

    return { state: next, changed: true };
  },

  onPlayerReconnect(state, playerId) {
    const players = state.players.map((p) =>
      p.id === playerId ? { ...p, connected: true } : p
    );
    return { state: { ...state, players }, changed: true };
  },

  viewFor(state, playerId) {
    const isParticipant = state.players.some((p) => p.id === playerId);
    const isImposter = state.imposterIds.includes(playerId);
    const isAlive = state.aliveIds.includes(playerId);
    const revealAll = state.phase === "ROUND_RESULT";

    let privateRole: "crew" | "imposter" | "spectator" = "spectator";
    let secretWord: string | null = null;
    let categoryName: string | null = null;
    let hint: string | null = null;

    if (revealAll) {
      privateRole = isParticipant ? (isImposter ? "imposter" : "crew") : "spectator";
      secretWord = state.secretWord.text;
      categoryName = state.secretCategoryName;
      hint = state.secretWord.hint;
    } else if (isParticipant) {
      if (isImposter) {
        privateRole = "imposter";
        secretWord = null; // STRICT: NEVER send secret word to imposter before ROUND_RESULT
        categoryName =
          state.settings.imposterClueMode === "category" ||
          state.settings.imposterClueMode === "hint"
            ? state.secretCategoryName
            : null;
        hint = state.settings.imposterClueMode === "hint" ? state.secretWord.hint : null;
      } else {
        privateRole = "crew";
        secretWord = state.secretWord.text;
        categoryName = state.secretCategoryName;
      }
    }

    return {
      round: state.round,
      totalRounds: state.totalRounds,
      clueStyle: state.settings.clueStyle,
      voiceMode: Boolean(state.settings.voiceMode),
      voiceSpeakScope: state.settings.voiceSpeakScope ?? "full_round",
      phase: state.phase,
      phaseDeadline: state.phaseDeadline,
      phaseTotalSec: state.phaseTotalSec,

      role: privateRole,
      isAlive,
      isEjected: state.ejectedIds.includes(playerId),
      secretWord,
      categoryName,
      hint,

      hasSeenRole: state.seenRoleIds.includes(playerId),
      seenRoleCount: state.seenRoleIds.length,
      aliveCount: state.aliveIds.length,
      aliveIds: state.aliveIds,
      ejectedIds: state.ejectedIds,

      turnOrder: state.turnOrder,
      activePlayerId:
        state.phase === "CLUES" ? state.turnOrder[state.currentTurnIdx] ?? null : null,
      currentPass: state.currentPass,
      totalPasses: state.totalPassesThisCycle,
      typingPlayerId: state.typingPlayerId,
      clues: state.clues,

      suspectMarkers: state.suspectMarkers,
      readyToVoteIds: state.readyToVoteIds,

      myVote: state.votes[playerId] ?? null,
      myVoteLocked: state.lockedVoteIds.includes(playerId),
      lockedVoteIds: state.lockedVoteIds,
      isRevote: state.isRevote,
      revoteCandidates: state.revoteCandidates,

      voteRevealEntries:
        state.phase === "VOTE_REVEAL" || state.phase === "ROUND_RESULT"
          ? state.voteRevealEntries
          : [],
      voteRevealStartedAt: state.voteRevealStartedAt,
      lastEjectedId: state.lastEjectedId,
      lastEjectedRole: state.lastEjectedRole,

      guessingImposterId: state.guessingImposterId,
      imposterGuessText: state.imposterGuessText,
      imposterGuessCorrect: state.imposterGuessCorrect,

      scores: state.scores,
      roundPointsDelta: state.phase === "ROUND_RESULT" ? state.roundPointsDelta : null,
      roundWinner: state.roundWinner,
      roundWinReason: state.roundWinReason,
      revealedImposterIds: revealAll ? state.imposterIds : [],
    };
  },
};
