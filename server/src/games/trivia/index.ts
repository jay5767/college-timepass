import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
  RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import {
  TRIVIA_CATEGORY_LIST,
  TRIVIA_PLACEMENT_TOPICS,
  selectTriviaDeck,
} from "./questions.js";
import type { PreparedQuestion, TriviaSettings, TriviaState } from "./types.js";

const INTRO_DURATION_MS = 2000;
const MAX_HINTS_PER_GAME = 3;

export const triviaSettingsSchema = z.object({
  categories: z.array(z.string()),
  placementTopics: z.array(z.string()).default([]),
  questionCount: z.coerce.number().int().min(5).max(20),
  timePerQuestion: z.coerce.number().int().min(5).max(30),
  difficultyRamp: z.boolean(),
  lifeline5050: z.boolean(),
  allowHints: z.boolean(),
  allowDoubleOrNothing: z.boolean(),
  allowSkip: z.boolean(),
});

const DEFAULT_TRIVIA_SETTINGS: TriviaSettings = {
  categories: TRIVIA_CATEGORY_LIST.map((c) => c.slug),
  placementTopics: [],
  questionCount: 10,
  timePerQuestion: 20,
  difficultyRamp: true,
  lifeline5050: false,
  allowHints: true,
  allowDoubleOrNothing: true,
  allowSkip: true,
};

export const TRIVIA_META: GameMeta = {
  id: "trivia-blitz",
  name: "Trivia Blitz",
  description: "Race the clock on world, India, and Picture Quiz trivia.",
  minPlayers: 1,
  maxPlayers: 12,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "All players see the same question simultaneously. Build hot streaks, risk Double or Nothing, use Hints or 50:50, and race for speed bonuses!",
    steps: [
      "Each round opens with a 2-second category & difficulty intro (including Picture Quiz visual diagrams and landmarks!).",
      "Pick an option (A–D or keys 1–4) and hit Lock Answer (or double-tap / press Enter) for up to +50 speed bonus points.",
      "Consecutive correct answers ignite Streak Bonuses (+20/+40/+60). Toggle Double or Nothing (2× pts if right, -100 if wrong), reveal a Hint (-30 pts), use 50:50, or Pass/Skip anytime.",
    ],
  },
  defaultSettings: { ...DEFAULT_TRIVIA_SETTINGS },
  settingsSchema: [
    {
      key: "categories",
      label: "General Categories",
      type: "multiselect",
      searchable: true,
      description: "World, India & Picture Quiz trivia. Clear these if you want Placement-only questions.",
      options: TRIVIA_CATEGORY_LIST.map((c) => ({
        value: c.slug,
        label: c.name,
        group: c.region === "india" ? "India" : "World",
      })),
    },
    {
      key: "placementTopics",
      label: "Placement (DSA & Aptitude)",
      type: "multiselect",
      searchable: true,
      description: "Select individual DSA topics (LeetCode/CP) and Aptitude topics for placement prep.",
      options: TRIVIA_PLACEMENT_TOPICS.map((t) => ({
        value: t.slug,
        label: t.name,
        group: t.group,
      })),
    },
    {
      key: "questionCount",
      label: "Questions",
      type: "number",
      min: 5,
      max: 20,
      step: 5,
    },
    {
      key: "timePerQuestion",
      label: "Time per Question",
      type: "number",
      min: 5,
      max: 30,
      step: 1,
      unit: "s",
    },
    {
      key: "difficultyRamp",
      label: "Difficulty Ramp",
      type: "boolean",
      description: "Start easier and escalate through medium and hard questions.",
    },
    {
      key: "lifeline5050",
      label: "50:50 Lifeline",
      type: "boolean",
      description: "Allow each player to eliminate two wrong options once per game.",
    },
    {
      key: "allowHints",
      label: "Smart Hints",
      type: "boolean",
      description: "Allow up to 3 masked clues per player (-30 pts on hinted questions).",
    },
    {
      key: "allowDoubleOrNothing",
      label: "Double or Nothing",
      type: "boolean",
      description: "Let each player risk 2× points (or lose 100 pts) once per game.",
    },
    {
      key: "allowSkip",
      label: "Pass & Host Skip",
      type: "boolean",
      description: "Allow players to pass and hosts to skip questions cleanly.",
    },
  ],
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Generates a clue string from the answer shape and masked explanation
 * without revealing the exact answer text.
 */
export function buildSafeHint(q: PreparedQuestion): string {
  const answer = q.options[q.answerIndex].trim();
  const firstChar = answer.charAt(0).toUpperCase() || "?";
  const words = answer.split(/\s+/).filter(Boolean);
  let maskedExp = q.explanation.replace(/^Verified answer:\s*/i, "").trim();

  // Mask full answer phrase
  if (answer.length >= 2) {
    maskedExp = maskedExp.replace(new RegExp(escapeRegex(answer), "gi"), "_____");
  }
  // Mask individual significant words >= 3 chars
  for (const w of words) {
    const clean = w.replace(/[^a-zA-Z0-9]/g, "");
    if (clean.length >= 3) {
      maskedExp = maskedExp.replace(new RegExp(`\\b${escapeRegex(clean)}\\b`, "gi"), "____");
    }
  }

  const shapeClue = `${words.length} word${words.length > 1 ? "s" : ""}`;
  if (!maskedExp || maskedExp === "_____." || maskedExp === "_____") {
    return `${shapeClue} · Look closely at the key term in ${q.category}!`;
  }
  return `${shapeClue} · ${maskedExp}`;
}

function computeRanks(
  players: RoomPlayer[],
  scores: Record<string, number>,
  totalResponseMs: Record<string, number>
): Record<string, number> {
  const sorted = [...players].sort((a, b) => {
    const diff = (scores[b.id] ?? 0) - (scores[a.id] ?? 0);
    if (diff !== 0) return diff;
    return (totalResponseMs[a.id] ?? 0) - (totalResponseMs[b.id] ?? 0);
  });
  const ranks: Record<string, number> = {};
  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    if (i > 0) {
      const prev = sorted[i - 1];
      const sameScore = (scores[p.id] ?? 0) === (scores[prev.id] ?? 0);
      const sameTime = (totalResponseMs[p.id] ?? 0) === (totalResponseMs[prev.id] ?? 0);
      if (!sameScore || !sameTime) {
        currentRank = i + 1;
      }
    }
    ranks[p.id] = currentRank;
  }
  return ranks;
}

function resolveQuestionReveal(state: TriviaState, now: number): TriviaState {
  const currentQ = state.deck[state.questionIdx];
  const totalSec = state.settings.timePerQuestion;
  const totalMs = totalSec * 1000;

  const distribution: [number, number, number, number] = [0, 0, 0, 0];
  const pointsGained: Record<string, number> = {};
  const chosenByPlayer: Record<string, number | null> = {};
  const responseMsByPlayer: Record<string, number | null> = {};
  const doubledPlayers: string[] = [];

  const nextScores = { ...state.scores };
  const nextStreaks = { ...state.streaks };
  const nextCorrectCount = { ...state.correctCount };
  const nextTotalResponseMs = { ...state.totalResponseMs };
  const nextCorrectResponseMs = { ...state.correctResponseMs };

  for (const p of state.players) {
    const locked = state.lockedChoiceByPlayer[p.id];
    const pending = state.pendingChoiceByPlayer[p.id];
    const eliminated = state.eliminated5050ByPlayer[p.id] ?? [];
    const usedHint = Boolean(state.revealedHintByPlayer[p.id]);
    const doubled = Boolean(state.activeDoubleByPlayer[p.id]);
    if (doubled) doubledPlayers.push(p.id);

    let chosenIndex: number | null = null;
    let responseMs: number | null = null;

    if (locked !== undefined) {
      chosenIndex = locked.optionIndex;
      responseMs = locked.responseMs;
    } else if (pending !== undefined && !eliminated.includes(pending)) {
      chosenIndex = pending;
      responseMs = totalMs;
    }

    chosenByPlayer[p.id] = chosenIndex;
    responseMsByPlayer[p.id] = responseMs;

    if (chosenIndex !== null && chosenIndex >= 0 && chosenIndex <= 3) {
      distribution[chosenIndex] += 1;
    }

    if (chosenIndex === currentQ.answerIndex) {
      const usedMs = Math.max(0, Math.min(totalMs, responseMs ?? totalMs));
      const remainingSec = Math.max(0, (totalMs - usedMs) / 1000);
      const speedBonus = Math.round(50 * (remainingSec / Math.max(1, totalSec)));
      const newStreak = (nextStreaks[p.id] ?? 0) + 1;
      nextStreaks[p.id] = newStreak;

      const streakBonus = newStreak >= 2 ? Math.min(60, (newStreak - 1) * 20) : 0;
      const hintPenalty = usedHint ? 30 : 0;
      const rawGained = Math.max(50, 100 + speedBonus + streakBonus - hintPenalty);
      const finalGained = doubled ? rawGained * 2 : rawGained;

      pointsGained[p.id] = finalGained;
      nextScores[p.id] = (nextScores[p.id] ?? 0) + finalGained;
      nextCorrectCount[p.id] = (nextCorrectCount[p.id] ?? 0) + 1;
      nextTotalResponseMs[p.id] = (nextTotalResponseMs[p.id] ?? 0) + usedMs;
      nextCorrectResponseMs[p.id] = (nextCorrectResponseMs[p.id] ?? 0) + usedMs;
    } else {
      nextStreaks[p.id] = 0;
      if (doubled) {
        const before = nextScores[p.id] ?? 0;
        const after = Math.max(0, before - 100);
        pointsGained[p.id] = after - before; // e.g. -100 (or less if floored at 0)
        nextScores[p.id] = after;
      } else {
        pointsGained[p.id] = 0;
      }
      if (chosenIndex !== null && responseMs !== null) {
        nextTotalResponseMs[p.id] = (nextTotalResponseMs[p.id] ?? 0) + responseMs;
      } else {
        nextTotalResponseMs[p.id] = (nextTotalResponseMs[p.id] ?? 0) + totalMs;
      }
    }
  }

  const newRanks = computeRanks(state.players, nextScores, nextTotalResponseMs);
  const rankDelta: Record<string, number> = {};
  const nextWorstMidRank = { ...state.worstMidRank };

  for (const p of state.players) {
    const prev = state.prevRanks[p.id] ?? newRanks[p.id];
    rankDelta[p.id] = prev - newRanks[p.id];
    const existingWorst = nextWorstMidRank[p.id] ?? newRanks[p.id];
    nextWorstMidRank[p.id] = Math.max(existingWorst, newRanks[p.id]);
  }

  return {
    ...state,
    phase: "REVEAL",
    phaseStartedAt: now,
    phaseDeadline: null,
    phaseTotalSec: 0,
    scores: nextScores,
    streaks: nextStreaks,
    correctCount: nextCorrectCount,
    totalResponseMs: nextTotalResponseMs,
    correctResponseMs: nextCorrectResponseMs,
    prevRanks: newRanks,
    worstMidRank: nextWorstMidRank,
    lastReveal: {
      correctIndex: currentQ.answerIndex,
      explanation: currentQ.explanation,
      distribution,
      pointsGained,
      chosenByPlayer,
      responseMsByPlayer,
      rankDelta,
      doubledPlayers,
    },
  };
}

function buildTriviaSummary(state: TriviaState): GameResultSummary {
  const sorted = [...state.players].sort((a, b) => {
    const scoreDiff = (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return (state.totalResponseMs[a.id] ?? 0) - (state.totalResponseMs[b.id] ?? 0);
  });

  const topScore = state.scores[sorted[0]?.id ?? ""] ?? 0;
  const bestTime = state.totalResponseMs[sorted[0]?.id ?? ""] ?? 0;

  let currentRank = 1;
  const rankings: GameRankingEntry[] = sorted.map((p, idx) => {
    const sc = state.scores[p.id] ?? 0;
    const rt = state.totalResponseMs[p.id] ?? 0;
    if (idx > 0) {
      const prev = sorted[idx - 1];
      if (sc < (state.scores[prev.id] ?? 0) || rt !== (state.totalResponseMs[prev.id] ?? 0)) {
        currentRank = idx + 1;
      }
    }
    const correct = state.correctCount[p.id] ?? 0;
    const total = state.deck.length;
    const avgSec = correct > 0 ? ((state.correctResponseMs[p.id] ?? 0) / correct / 1000).toFixed(2) : "—";
    return {
      playerId: p.id,
      nickname: p.nickname,
      score: sc,
      rank: currentRank,
      isWinner: sc === topScore && rt === bestTime && (topScore > 0 || sorted.length === 1),
      stats: `${correct}/${total} correct · ${avgSec === "—" ? "—" : `${avgSec}s avg`}`,
    };
  });

  const awards: AwardEntry[] = [];

  let fastest: { player: RoomPlayer; avgMs: number } | null = null;
  for (const p of state.players) {
    const c = state.correctCount[p.id] ?? 0;
    if (c === 0) continue;
    const avgMs = (state.correctResponseMs[p.id] ?? 0) / c;
    if (!fastest || avgMs < fastest.avgMs) {
      fastest = { player: p, avgMs };
    }
  }
  if (fastest) {
    awards.push({
      title: "Fastest Finger",
      playerId: fastest.player.id,
      playerName: fastest.player.nickname,
      detail: `${(fastest.avgMs / 1000).toFixed(2)}s avg correct response`,
    });
  }

  let brainiac: { player: RoomPlayer; correct: number } | null = null;
  for (const p of sorted) {
    const c = state.correctCount[p.id] ?? 0;
    if (c > 0 && (!brainiac || c > brainiac.correct)) {
      brainiac = { player: p, correct: c };
    }
  }
  if (brainiac) {
    awards.push({
      title: "Brainiac",
      playerId: brainiac.player.id,
      playerName: brainiac.player.nickname,
      detail: `${brainiac.correct}/${state.deck.length} answered accurately`,
    });
  }

  const finalRanks = computeRanks(state.players, state.scores, state.totalResponseMs);
  let comeback: { player: RoomPlayer; gain: number } | null = null;
  for (const p of state.players) {
    const worst = state.worstMidRank[p.id] ?? finalRanks[p.id];
    const gain = worst - finalRanks[p.id];
    if (gain > 0 && (!comeback || gain > comeback.gain)) {
      comeback = { player: p, gain };
    }
  }
  if (comeback) {
    awards.push({
      title: "Comeback",
      playerId: comeback.player.id,
      playerName: comeback.player.nickname,
      detail: `Climbed ${comeback.gain} rank${comeback.gain > 1 ? "s" : ""} to the finish`,
    });
  }

  return {
    gameId: "trivia-blitz",
    rankings,
    awards,
    summaryNote: `Completed ${state.deck.length}-question Trivia Blitz.`,
  };
}

function allActiveLocked(state: TriviaState): boolean {
  const active = state.players.filter((p) => p.connected);
  if (active.length === 0) return false;
  return active.every((p) => state.lockedChoiceByPlayer[p.id] !== undefined);
}

function resetQuestionState(state: TriviaState, nextIdx: number, now: number): TriviaState {
  return {
    ...state,
    questionIdx: nextIdx,
    phase: "INTRO",
    phaseStartedAt: now,
    phaseDeadline: now + INTRO_DURATION_MS,
    phaseTotalSec: 2,
    pendingChoiceByPlayer: {},
    lockedChoiceByPlayer: {},
    eliminated5050ByPlayer: {},
    revealedHintByPlayer: {},
    activeDoubleByPlayer: {},
    lastReveal: null,
  };
}

export const triviaServerModule: ServerGameModule<TriviaState, TriviaSettings> = {
  meta: TRIVIA_META,
  settingsSchema: triviaSettingsSchema,
  defaultSettings: DEFAULT_TRIVIA_SETTINGS,

  initGame(players, rawSettings, now) {
    const settings = triviaSettingsSchema.parse({
      ...DEFAULT_TRIVIA_SETTINGS,
      ...rawSettings,
    });
    const deck = selectTriviaDeck(
      settings.categories,
      settings.questionCount,
      settings.difficultyRamp,
      Math.random,
      settings.placementTopics
    );

    const zeroMap: Record<string, number> = {};
    const falseMap: Record<string, boolean> = {};
    const rankOneMap: Record<string, number> = {};
    for (const p of players) {
      zeroMap[p.id] = 0;
      falseMap[p.id] = false;
      rankOneMap[p.id] = 1;
    }

    return {
      settings,
      players,
      deck,
      questionIdx: 0,
      phase: "INTRO",
      phaseStartedAt: now,
      phaseDeadline: now + INTRO_DURATION_MS,
      phaseTotalSec: 2,
      pendingChoiceByPlayer: {},
      lockedChoiceByPlayer: {},
      used5050ByPlayer: { ...falseMap },
      eliminated5050ByPlayer: {},
      hintsUsedCountByPlayer: { ...zeroMap },
      revealedHintByPlayer: {},
      usedDoubleByPlayer: { ...falseMap },
      activeDoubleByPlayer: {},
      scores: { ...zeroMap },
      streaks: { ...zeroMap },
      correctCount: { ...zeroMap },
      totalResponseMs: { ...zeroMap },
      correctResponseMs: { ...zeroMap },
      prevRanks: { ...rankOneMap },
      worstMidRank: { ...rankOneMap },
      lastReveal: null,
    };
  },

  onTick(state, now) {
    if (state.phaseDeadline === null || now < state.phaseDeadline) {
      return { state, changed: false };
    }

    if (state.phase === "INTRO") {
      const qSec = state.settings.timePerQuestion;
      return {
        state: {
          ...state,
          phase: "QUESTION",
          phaseStartedAt: now,
          phaseDeadline: now + qSec * 1000,
          phaseTotalSec: qSec,
          pendingChoiceByPlayer: {},
          lockedChoiceByPlayer: {},
          eliminated5050ByPlayer: {},
          revealedHintByPlayer: {},
          activeDoubleByPlayer: {},
          lastReveal: null,
        },
        changed: true,
      };
    }

    if (state.phase === "QUESTION") {
      return {
        state: resolveQuestionReveal(state, now),
        changed: true,
      };
    }

    return { state, changed: false };
  },

  handleEvent(state, playerId, eventType, payload, now) {
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return { state, changed: false, error: "Spectators cannot act." };

    if (eventType === "select_answer") {
      if (state.phase !== "QUESTION") return { state, changed: false };
      if (state.lockedChoiceByPlayer[playerId]) return { state, changed: false };
      const parsed = z.object({ optionIndex: z.number().int().min(0).max(3) }).safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Invalid option." };

      const eliminated = state.eliminated5050ByPlayer[playerId] ?? [];
      if (eliminated.includes(parsed.data.optionIndex)) {
        return { state, changed: false, error: "Option eliminated by 50:50 lifeline." };
      }

      return {
        state: {
          ...state,
          pendingChoiceByPlayer: {
            ...state.pendingChoiceByPlayer,
            [playerId]: parsed.data.optionIndex,
          },
        },
        changed: true,
      };
    }

    if (eventType === "lock_answer") {
      if (state.phase !== "QUESTION") return { state, changed: false };
      if (state.lockedChoiceByPlayer[playerId]) return { state, changed: false };

      const optPayload = z
        .object({ optionIndex: z.number().int().min(0).max(3).optional() })
        .safeParse(payload ?? {});
      if (!optPayload.success) return { state, changed: false, error: "Invalid option." };

      const chosen =
        optPayload.data.optionIndex !== undefined
          ? optPayload.data.optionIndex
          : state.pendingChoiceByPlayer[playerId];
      if (chosen === undefined) {
        return { state, changed: false, error: "Select an answer first." };
      }
      const eliminated = state.eliminated5050ByPlayer[playerId] ?? [];
      if (eliminated.includes(chosen)) {
        return { state, changed: false, error: "Option eliminated by 50:50 lifeline." };
      }

      const responseMs = Math.max(
        0,
        Math.min(state.settings.timePerQuestion * 1000, now - state.phaseStartedAt)
      );
      const updated: TriviaState = {
        ...state,
        pendingChoiceByPlayer: { ...state.pendingChoiceByPlayer, [playerId]: chosen },
        lockedChoiceByPlayer: {
          ...state.lockedChoiceByPlayer,
          [playerId]: { optionIndex: chosen, responseMs, lockedAt: now },
        },
      };

      if (allActiveLocked(updated)) {
        return { state: resolveQuestionReveal(updated, now), changed: true };
      }
      return { state: updated, changed: true };
    }

    if (eventType === "pass_question") {
      if (state.phase !== "QUESTION") return { state, changed: false };
      if (!state.settings.allowSkip) {
        return { state, changed: false, error: "Skipping/passing is disabled." };
      }
      if (state.lockedChoiceByPlayer[playerId]) return { state, changed: false };

      const responseMs = state.settings.timePerQuestion * 1000;
      const updated: TriviaState = {
        ...state,
        lockedChoiceByPlayer: {
          ...state.lockedChoiceByPlayer,
          [playerId]: { optionIndex: null, responseMs, lockedAt: now },
        },
      };
      if (allActiveLocked(updated)) {
        return { state: resolveQuestionReveal(updated, now), changed: true };
      }
      return { state: updated, changed: true };
    }

    if (eventType === "skip_question") {
      if (state.phase !== "QUESTION") return { state, changed: false };
      if (!state.settings.allowSkip) {
        return { state, changed: false, error: "Skip question is disabled." };
      }
      if (!player.isHost) {
        return { state, changed: false, error: "Only the host can skip the question for everyone." };
      }
      if (state.questionIdx + 1 >= state.deck.length) {
        return { state, changed: true, finished: buildTriviaSummary(state) };
      }
      return {
        state: resetQuestionState(state, state.questionIdx + 1, now),
        changed: true,
      };
    }

    if (eventType === "use_hint") {
      if (state.phase !== "QUESTION") return { state, changed: false };
      if (!state.settings.allowHints) {
        return { state, changed: false, error: "Hints are disabled." };
      }
      if (state.lockedChoiceByPlayer[playerId]) {
        return { state, changed: false, error: "Answer already locked." };
      }
      if (state.revealedHintByPlayer[playerId]) {
        return { state, changed: false };
      }
      const used = state.hintsUsedCountByPlayer[playerId] ?? 0;
      if (used >= MAX_HINTS_PER_GAME) {
        return { state, changed: false, error: `Max ${MAX_HINTS_PER_GAME} hints per game reached.` };
      }
      const currentQ = state.deck[state.questionIdx];
      return {
        state: {
          ...state,
          hintsUsedCountByPlayer: {
            ...state.hintsUsedCountByPlayer,
            [playerId]: used + 1,
          },
          revealedHintByPlayer: {
            ...state.revealedHintByPlayer,
            [playerId]: buildSafeHint(currentQ),
          },
        },
        changed: true,
      };
    }

    if (eventType === "use_double") {
      if (state.phase !== "QUESTION") return { state, changed: false };
      if (!state.settings.allowDoubleOrNothing) {
        return { state, changed: false, error: "Double or Nothing is disabled." };
      }
      if (state.lockedChoiceByPlayer[playerId]) {
        return { state, changed: false, error: "Cannot wager after locking your answer." };
      }
      if (state.usedDoubleByPlayer[playerId]) {
        return { state, changed: false, error: "Double or Nothing already used this game." };
      }
      return {
        state: {
          ...state,
          usedDoubleByPlayer: { ...state.usedDoubleByPlayer, [playerId]: true },
          activeDoubleByPlayer: { ...state.activeDoubleByPlayer, [playerId]: true },
        },
        changed: true,
      };
    }

    if (eventType === "use_5050") {
      if (state.phase !== "QUESTION") return { state, changed: false };
      if (!state.settings.lifeline5050) {
        return { state, changed: false, error: "50:50 lifeline is disabled." };
      }
      if (state.used5050ByPlayer[playerId]) {
        return { state, changed: false, error: "50:50 lifeline already used this game." };
      }
      if (state.lockedChoiceByPlayer[playerId]) {
        return { state, changed: false, error: "Answer already locked." };
      }

      const q = state.deck[state.questionIdx];
      const wrongIndices = [0, 1, 2, 3].filter((i) => i !== q.answerIndex);
      for (let i = wrongIndices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [wrongIndices[i], wrongIndices[j]] = [wrongIndices[j], wrongIndices[i]];
      }
      const removed = wrongIndices.slice(0, 2);

      const nextPending = { ...state.pendingChoiceByPlayer };
      if (nextPending[playerId] !== undefined && removed.includes(nextPending[playerId])) {
        delete nextPending[playerId];
      }

      return {
        state: {
          ...state,
          pendingChoiceByPlayer: nextPending,
          used5050ByPlayer: { ...state.used5050ByPlayer, [playerId]: true },
          eliminated5050ByPlayer: { ...state.eliminated5050ByPlayer, [playerId]: removed },
        },
        changed: true,
      };
    }

    if (eventType === "next_question") {
      if (state.phase !== "REVEAL") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can advance." };

      if (state.questionIdx + 1 >= state.deck.length) {
        return {
          state,
          changed: true,
          finished: buildTriviaSummary(state),
        };
      }

      return {
        state: resetQuestionState(state, state.questionIdx + 1, now),
        changed: true,
      };
    }

    return { state, changed: false };
  },

  onPlayerDisconnect(state, playerId, now) {
    const players = state.players.map((p) =>
      p.id === playerId ? { ...p, connected: false } : p
    );
    const updated = { ...state, players };
    if (updated.phase === "QUESTION" && allActiveLocked(updated)) {
      return { state: resolveQuestionReveal(updated, now), changed: true };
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
    const currentQ = state.deck[state.questionIdx];
    const isReveal = state.phase === "REVEAL";
    const lockedIds = Object.keys(state.lockedChoiceByPlayer);
    const myLocked = state.lockedChoiceByPlayer[playerId] ?? null;

    return {
      phase: state.phase,
      questionNumber: state.questionIdx + 1,
      totalQuestions: state.deck.length,
      phaseDeadline: state.phaseDeadline,
      phaseTotalSec: state.phaseTotalSec,
      lifelineEnabled: state.settings.lifeline5050,
      allowHints: state.settings.allowHints,
      allowDoubleOrNothing: state.settings.allowDoubleOrNothing,
      allowSkip: state.settings.allowSkip,

      category: currentQ.category,
      difficulty: currentQ.difficulty,
      region: currentQ.region,
      question: state.phase === "INTRO" ? null : currentQ.question,
      options: state.phase === "INTRO" ? null : currentQ.options,
      visual: state.phase === "INTRO" ? null : (currentQ.visual ?? null),

      lockedIds,
      myPendingOption: state.pendingChoiceByPlayer[playerId] ?? null,
      myLockedChoice: myLocked ? { optionIndex: myLocked.optionIndex } : null,
      myUsed5050: Boolean(state.used5050ByPlayer[playerId]),
      myEliminatedOptions: state.eliminated5050ByPlayer[playerId] ?? [],
      myHintsLeft: Math.max(0, MAX_HINTS_PER_GAME - (state.hintsUsedCountByPlayer[playerId] ?? 0)),
      myHintText: state.revealedHintByPlayer[playerId] ?? null,
      myUsedDouble: Boolean(state.usedDoubleByPlayer[playerId]),
      myDoubleActive: Boolean(state.activeDoubleByPlayer[playerId]),

      scores: state.scores,
      streaks: state.streaks,
      correctCount: state.correctCount,
      reveal: isReveal ? state.lastReveal : null,
    };
  },
};
