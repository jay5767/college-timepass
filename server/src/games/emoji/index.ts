import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import {
  EMOJI_CATEGORIES,
  buildEmojiBlanks,
  evaluateEmojiGuess,
  loadEmojiPuzzles,
  selectEmojiDeck,
} from "./puzzles.js";
import type {
  EmojiGameState,
  EmojiHintKind,
  EmojiPuzzle,
  EmojiRoundReveal,
  EmojiSettings,
  EmojiSolverEntry,
} from "./types.js";

const INTRO_DURATION_MS = 1500;

const DIFFICULTY_BASE_POINTS: Record<1 | 2 | 3, number> = {
  1: 100,
  2: 150,
  3: 200,
};

export const emojiSettingsSchema = z.object({
  rounds: z.coerce.number().int().min(5).max(20),
  timePerPuzzle: z.coerce.number().int().min(15).max(60),
  categories: z.array(z.string()),
  difficulty: z.enum(["easy", "medium", "hard", "ramp"]),
  answerMode: z.enum(["type", "options"]).default("type"),
  hintsEnabled: z.boolean(),
});

const DEFAULT_EMOJI_SETTINGS: EmojiSettings = {
  rounds: 10,
  timePerPuzzle: 30,
  categories: [...EMOJI_CATEGORIES],
  difficulty: "ramp",
  answerMode: "type",
  hintsEnabled: true,
};

export const EMOJI_META: GameMeta = {
  id: "emoji-decoder",
  name: "Emoji Decoder",
  description: "Decode movies, Bollywood, songs, phrases, places, and food from emoji.",
  minPlayers: 1,
  maxPlayers: 12,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Crack the emoji sequence before time runs out! Play in Typed mode or 4-Choice Options mode; solving faster earns higher points plus a +25 first-solver bonus.",
    steps: [
      "Look at the large emoji clue and the category badge.",
      "In Typed mode, type your guess anytime; in Options mode, pick one of the 4 choices.",
      "Optional hint: Reveal an Emoji Meaning (-20%). First solver each round gets +25 bonus points!",
    ],
  },
  defaultSettings: { ...DEFAULT_EMOJI_SETTINGS },
  settingsSchema: [
    {
      key: "answerMode",
      label: "Answer Mode",
      type: "select",
      options: [
        { value: "type", label: "Type the Answer", description: "Type the exact decoded phrase from the emojis — faster answers earn bonus points." },
        { value: "options", label: "Options Mode (4 Choices)", description: "Pick the right answer from 4 multiple-choice options." },
      ],
    },
    {
      key: "categories",
      label: "Categories",
      type: "multiselect",
      options: EMOJI_CATEGORIES.map((c) => ({
        value: c,
        label: c,
        group: c === "Bollywood" ? "India" : "General",
      })),
    },
    {
      key: "rounds",
      label: "Rounds",
      type: "number",
      min: 5,
      max: 20,
      step: 5,
    },
    {
      key: "timePerPuzzle",
      label: "Time per Puzzle",
      type: "number",
      min: 15,
      max: 60,
      step: 5,
      unit: "s",
    },
    {
      key: "difficulty",
      label: "Difficulty",
      type: "select",
      options: [
        { value: "ramp", label: "Ramp (Easy → Hard)" },
        { value: "easy", label: "Easy" },
        { value: "medium", label: "Medium" },
        { value: "hard", label: "Hard" },
      ],
    },
    {
      key: "hintsEnabled",
      label: "Allow Hints",
      type: "boolean",
      description: "Players can reveal an emoji meaning (-20%).",
    },
  ],
};

function buildEmojiOptions(puzzle: EmojiPuzzle): string[] {
  const all = loadEmojiPuzzles();
  const sameCat = all.filter((p) => p.id !== puzzle.id && p.category === puzzle.category);
  const others = all.filter((p) => p.id !== puzzle.id && p.category !== puzzle.category);
  const shuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const distractors: string[] = [];
  const seen = new Set<string>([puzzle.answer.toLowerCase()]);
  for (const candidate of [...shuffle(sameCat), ...shuffle(others)]) {
    if (distractors.length >= 3) break;
    const key = candidate.answer.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      distractors.push(candidate.answer);
    }
  }
  return shuffle([puzzle.answer, ...distractors]);
}

function allActiveFinished(state: EmojiGameState): boolean {
  const active = state.players.filter((p) => p.connected);
  if (active.length === 0) return false;
  return active.every(
    (p) => Boolean(state.solvers[p.id]) || state.optionPicks[p.id] !== undefined
  );
}

function allActiveSolved(state: EmojiGameState): boolean {
  const active = state.players.filter((p) => p.connected);
  if (active.length === 0) return false;
  return active.every((p) => Boolean(state.solvers[p.id]));
}

function computeSolvePoints(
  state: EmojiGameState,
  playerId: string,
  elapsedMs: number,
  isFirst: boolean
): number {
  const puzzle = state.deck[state.roundIdx];
  const base = DIFFICULTY_BASE_POINTS[puzzle.difficulty];
  const totalMs = Math.max(1000, state.settings.timePerPuzzle * 1000);
  const clampedRatio = Math.max(0, Math.min(1, elapsedMs / totalMs));
  // Linear decay from 1.0 down to 0.5 across the timer
  const timeFactor = 1 - 0.5 * clampedRatio;

  const hints = state.hintsUsedByPlayer[playerId] ?? [];
  const penalty = hints.includes("emoji_meaning") ? 0.2 : 0;
  const hintMultiplier = Math.max(0.5, 1 - penalty);

  return Math.round(base * timeFactor * hintMultiplier) + (isFirst ? 25 : 0);
}

function resetPuzzleState(state: EmojiGameState, nextIdx: number, now: number): EmojiGameState {
  const nextPuzzle = state.deck[nextIdx];
  return {
    ...state,
    roundIdx: nextIdx,
    phase: "INTRO",
    phaseStartedAt: now,
    phaseDeadline: now + INTRO_DURATION_MS,
    phaseTotalSec: INTRO_DURATION_MS / 1000,
    solvers: {},
    solveOrder: [],
    currentOptions:
      state.settings.answerMode === "options" && nextPuzzle ? buildEmojiOptions(nextPuzzle) : null,
    optionPicks: {},
    hintsUsedByPlayer: {},
    guessFeedbackByPlayer: {},
    lastReveal: null,
  };
}

function resolveEmojiReveal(state: EmojiGameState): EmojiGameState {
  const puzzle = state.deck[state.roundIdx];
  const playerMap = new Map(state.players.map((p) => [p.id, p]));
  const pointsGained: Record<string, number> = {};
  for (const p of state.players) {
    pointsGained[p.id] = state.solvers[p.id]?.points ?? 0;
  }

  const solversOrdered = state.solveOrder
    .map((pid) => {
      const entry = state.solvers[pid];
      const p = playerMap.get(pid);
      if (!entry || !p) return null;
      return {
        playerId: pid,
        nickname: p.nickname,
        elapsedMs: entry.elapsedMs,
        isFirst: entry.isFirst,
        points: entry.points,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const reveal: EmojiRoundReveal = {
    puzzleId: puzzle.id,
    emojis: puzzle.emojis,
    answer: puzzle.answer,
    aliases: puzzle.aliases,
    category: puzzle.category,
    difficulty: puzzle.difficulty,
    explanation: puzzle.explanation,
    solversOrdered,
    pointsGained,
  };

  return {
    ...state,
    phase: "REVEAL",
    phaseDeadline: null,
    phaseTotalSec: 0,
    lastReveal: reveal,
  };
}

function buildEmojiSummary(state: EmojiGameState): GameResultSummary {
  const sorted = [...state.players].sort((a, b) => {
    const scoreDiff = (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const solvedDiff = (state.solvedCount[b.id] ?? 0) - (state.solvedCount[a.id] ?? 0);
    if (solvedDiff !== 0) return solvedDiff;
    return (state.totalSolveMs[a.id] ?? 0) - (state.totalSolveMs[b.id] ?? 0);
  });

  const topScore = state.scores[sorted[0]?.id ?? ""] ?? 0;
  const rankings: GameRankingEntry[] = sorted.map((p, idx) => {
    const score = state.scores[p.id] ?? 0;
    const solved = state.solvedCount[p.id] ?? 0;
    const firsts = state.firstSolveCount[p.id] ?? 0;
    const isWinner = topScore > 0 ? score === topScore : idx === 0;
    return {
      playerId: p.id,
      nickname: p.nickname,
      score,
      rank: idx + 1,
      isWinner,
      stats: `${solved}/${state.deck.length} decoded · ${firsts} first`,
    };
  });

  const awards: AwardEntry[] = [];
  const mindCandidates = [...state.players]
    .filter((p) => (state.firstSolveCount[p.id] ?? 0) > 0)
    .sort((a, b) => {
      const fDiff = (state.firstSolveCount[b.id] ?? 0) - (state.firstSolveCount[a.id] ?? 0);
      if (fDiff !== 0) return fDiff;
      return (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0);
    });

  if (mindCandidates.length > 0) {
    const top = mindCandidates[0];
    const firsts = state.firstSolveCount[top.id];
    awards.push({
      title: "Mind Reader",
      playerId: top.id,
      playerName: top.nickname,
      detail: `Decoded first ${firsts} time${firsts === 1 ? "" : "s"}.`,
    });
  }

  return {
    gameId: "emoji-decoder",
    rankings,
    awards,
    summaryNote: `Completed ${state.deck.length}-puzzle Emoji Decoder.`,
  };
}

export const emojiServerModule: ServerGameModule<EmojiGameState, EmojiSettings> = {
  meta: EMOJI_META,
  settingsSchema: emojiSettingsSchema,
  defaultSettings: DEFAULT_EMOJI_SETTINGS,

  initGame(players, rawSettings, now) {
    const parsed = emojiSettingsSchema.safeParse({
      ...DEFAULT_EMOJI_SETTINGS,
      ...rawSettings,
    });
    const settings = parsed.success ? parsed.data : { ...DEFAULT_EMOJI_SETTINGS };
    const deck = selectEmojiDeck(settings);

    const zeroMap: Record<string, number> = {};
    for (const p of players) {
      zeroMap[p.id] = 0;
    }

    return {
      players,
      settings,
      deck,
      roundIdx: 0,
      phase: "INTRO",
      phaseStartedAt: now,
      phaseDeadline: now + INTRO_DURATION_MS,
      phaseTotalSec: INTRO_DURATION_MS / 1000,
      solvers: {},
      solveOrder: [],
      currentOptions:
        settings.answerMode === "options" && deck[0] ? buildEmojiOptions(deck[0]) : null,
      optionPicks: {},
      hintsUsedByPlayer: {},
      guessFeedbackByPlayer: {},
      scores: { ...zeroMap },
      solvedCount: { ...zeroMap },
      firstSolveCount: { ...zeroMap },
      totalSolveMs: { ...zeroMap },
      lastReveal: null,
    };
  },

  onTick(state, now) {
    if (state.phaseDeadline === null || now < state.phaseDeadline) {
      return { state, changed: false };
    }

    if (state.phase === "INTRO") {
      const sec = state.settings.timePerPuzzle;
      return {
        state: {
          ...state,
          phase: "SOLVE",
          phaseStartedAt: now,
          phaseDeadline: now + sec * 1000,
          phaseTotalSec: sec,
        },
        changed: true,
      };
    }

    if (state.phase === "SOLVE") {
      return {
        state: resolveEmojiReveal(state),
        changed: true,
      };
    }

    return { state, changed: false };
  },

  handleEvent(state, playerId, eventType, payload, now) {
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return { state, changed: false, error: "Spectators cannot act." };

    const puzzle = state.deck[state.roundIdx];

    if (eventType === "use_hint") {
      if (state.phase !== "SOLVE") return { state, changed: false };
      if (!state.settings.hintsEnabled) {
        return { state, changed: false, error: "Hints are disabled for this match." };
      }
      if (state.solvers[playerId]) return { state, changed: false };

      const parsed = z
        .object({ kind: z.enum(["emoji_meaning"]) })
        .safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Invalid hint." };

      const prev = state.hintsUsedByPlayer[playerId] ?? [];
      if (prev.includes(parsed.data.kind)) {
        return { state, changed: false, error: "Hint already unlocked." };
      }

      return {
        state: {
          ...state,
          hintsUsedByPlayer: {
            ...state.hintsUsedByPlayer,
            [playerId]: [...prev, parsed.data.kind],
          },
        },
        changed: true,
      };
    }

    if (eventType === "submit_option") {
      if (state.phase !== "SOLVE") return { state, changed: false };
      if (state.settings.answerMode !== "options" || !state.currentOptions) {
        return { state, changed: false, error: "Options mode is not active." };
      }
      if (state.solvers[playerId] || state.optionPicks[playerId] !== undefined) {
        return { state, changed: false };
      }

      const parsed = z
        .object({ optionIndex: z.number().int().min(0).max(3) })
        .safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Invalid option." };

      const pickedIdx = parsed.data.optionIndex;
      const chosenText = state.currentOptions[pickedIdx];
      const nextPicks = { ...state.optionPicks, [playerId]: pickedIdx };

      if (chosenText && chosenText.toLowerCase() === puzzle.answer.toLowerCase()) {
        const totalMs = state.settings.timePerPuzzle * 1000;
        const elapsedMs = Math.max(0, Math.min(totalMs, now - state.phaseStartedAt));
        const isFirst = state.solveOrder.length === 0;
        const points = computeSolvePoints(state, playerId, elapsedMs, isFirst);

        const entry: EmojiSolverEntry = {
          playerId,
          solvedAtMs: now,
          elapsedMs,
          isFirst,
          points,
        };
        const nextFeedback = { ...state.guessFeedbackByPlayer };
        delete nextFeedback[playerId];

        const updated: EmojiGameState = {
          ...state,
          solvers: { ...state.solvers, [playerId]: entry },
          solveOrder: [...state.solveOrder, playerId],
          optionPicks: nextPicks,
          guessFeedbackByPlayer: nextFeedback,
          scores: {
            ...state.scores,
            [playerId]: (state.scores[playerId] ?? 0) + points,
          },
          solvedCount: {
            ...state.solvedCount,
            [playerId]: (state.solvedCount[playerId] ?? 0) + 1,
          },
          firstSolveCount: {
            ...state.firstSolveCount,
            [playerId]: (state.firstSolveCount[playerId] ?? 0) + (isFirst ? 1 : 0),
          },
          totalSolveMs: {
            ...state.totalSolveMs,
            [playerId]: (state.totalSolveMs[playerId] ?? 0) + elapsedMs,
          },
        };

        if (allActiveFinished(updated)) {
          return { state: resolveEmojiReveal(updated), changed: true };
        }
        return { state: updated, changed: true };
      }

      const updated: EmojiGameState = {
        ...state,
        optionPicks: nextPicks,
        guessFeedbackByPlayer: {
          ...state.guessFeedbackByPlayer,
          [playerId]: { status: "wrong", message: "Wrong option!", at: now },
        },
      };
      if (allActiveFinished(updated)) {
        return { state: resolveEmojiReveal(updated), changed: true };
      }
      return { state: updated, changed: true };
    }

    if (eventType === "submit_guess") {
      if (state.phase !== "SOLVE") return { state, changed: false };
      if (state.solvers[playerId]) return { state, changed: false };

      const parsed = z.object({ text: z.string().trim().min(1).max(80) }).safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Type a guess first." };

      const verdict = evaluateEmojiGuess(parsed.data.text, puzzle);
      if (verdict === "correct") {
        const totalMs = state.settings.timePerPuzzle * 1000;
        const elapsedMs = Math.max(0, Math.min(totalMs, now - state.phaseStartedAt));
        const isFirst = state.solveOrder.length === 0;
        const points = computeSolvePoints(state, playerId, elapsedMs, isFirst);

        const entry: EmojiSolverEntry = {
          playerId,
          solvedAtMs: now,
          elapsedMs,
          isFirst,
          points,
        };
        const nextFeedback = { ...state.guessFeedbackByPlayer };
        delete nextFeedback[playerId];

        const updated: EmojiGameState = {
          ...state,
          solvers: { ...state.solvers, [playerId]: entry },
          solveOrder: [...state.solveOrder, playerId],
          guessFeedbackByPlayer: nextFeedback,
          scores: {
            ...state.scores,
            [playerId]: (state.scores[playerId] ?? 0) + points,
          },
          solvedCount: {
            ...state.solvedCount,
            [playerId]: (state.solvedCount[playerId] ?? 0) + 1,
          },
          firstSolveCount: {
            ...state.firstSolveCount,
            [playerId]: (state.firstSolveCount[playerId] ?? 0) + (isFirst ? 1 : 0),
          },
          totalSolveMs: {
            ...state.totalSolveMs,
            [playerId]: (state.totalSolveMs[playerId] ?? 0) + elapsedMs,
          },
        };

        if (allActiveSolved(updated)) {
          return { state: resolveEmojiReveal(updated), changed: true };
        }
        return { state: updated, changed: true };
      }

      return {
        state: {
          ...state,
          guessFeedbackByPlayer: {
            ...state.guessFeedbackByPlayer,
            [playerId]:
              verdict === "close"
                ? { status: "close", message: "So close! Check spelling or wording.", at: now }
                : { status: "wrong", message: "Not quite — keep trying!", at: now },
          },
        },
        changed: true,
      };
    }

    if (eventType === "skip_puzzle") {
      if (state.phase !== "SOLVE") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can skip the puzzle." };
      return { state: resolveEmojiReveal(state), changed: true };
    }

    if (eventType === "next_puzzle" || eventType === "next_round") {
      if (state.phase !== "REVEAL") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can advance." };

      if (state.roundIdx + 1 >= state.deck.length) {
        return {
          state,
          changed: true,
          finished: buildEmojiSummary(state),
        };
      }

      return {
        state: resetPuzzleState(state, state.roundIdx + 1, now),
        changed: true,
      };
    }

    return { state, changed: false };
  },

  onPlayerDisconnect(state, playerId, _now) {
    const players = state.players.map((p) =>
      p.id === playerId ? { ...p, connected: false } : p
    );
    const updated = { ...state, players };
    if (updated.phase === "SOLVE" && allActiveFinished(updated)) {
      return { state: resolveEmojiReveal(updated), changed: true };
    }
    return { state: updated, changed: true };
  },

  onPlayerReconnect(state, playerId) {
    const players = state.players.map((p) =>
      p.id === playerId ? { ...p, connected: true } : p
    );
    return { state: { ...state, players }, changed: true };
  },

  viewFor(state, playerId) {
    const puzzle = state.deck[state.roundIdx];
    const isIntro = state.phase === "INTRO";
    const isReveal = state.phase === "REVEAL";
    const usedHints = state.hintsUsedByPlayer[playerId] ?? [];
    const mySolve = state.solvers[playerId] ?? null;

    return {
      phase: state.phase,
      roundNumber: state.roundIdx + 1,
      totalRounds: state.deck.length,
      phaseDeadline: state.phaseDeadline,
      phaseTotalSec: state.phaseTotalSec,
      answerMode: state.settings.answerMode,
      hintsEnabled: state.settings.hintsEnabled,

      category: puzzle.category,
      difficulty: puzzle.difficulty,
      emojis: isIntro ? null : puzzle.emojis,
      wordCount: puzzle.answer.trim().split(/\s+/).length,
      blanks:
        isIntro || state.settings.answerMode === "options"
          ? null
          : buildEmojiBlanks(puzzle.answer, false),
      options:
        isIntro || state.settings.answerMode !== "options" ? null : state.currentOptions,
      myPickedOption: state.optionPicks[playerId] ?? null,

      solvedPlayerIds: state.solveOrder,
      mySolve: mySolve
        ? {
            elapsedMs: mySolve.elapsedMs,
            isFirst: mySolve.isFirst,
            points: mySolve.points,
          }
        : null,
      myUsedHints: usedHints,
      myMeaningHint: usedHints.includes("emoji_meaning") ? puzzle.hintText : null,
      myFeedback: state.guessFeedbackByPlayer[playerId] ?? null,

      scores: state.scores,
      firstSolveCount: state.firstSolveCount,
      reveal: isReveal ? state.lastReveal : null,
    };
  },
};
