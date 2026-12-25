import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import { isCountryGuessCorrect, selectFlagDeck } from "./countries.js";
import type {
  FlagGameState,
  FlagRevealData,
  FlagSettings,
  FlagSubmission,
} from "./types.js";

const INTRO_DURATION_MS = 1200;

export const flagSettingsSchema = z.object({
  level: z.enum(["easy", "medium", "hard", "expert", "ramp"]),
  flagCount: z.coerce.number().int().min(5).max(30),
  useTierDefaultTimers: z.boolean(),
  timePerFlag: z.coerce.number().int().min(4).max(30),
});

const DEFAULT_FLAG_SETTINGS: FlagSettings = {
  level: "ramp",
  flagCount: 20,
  useTierDefaultTimers: false,
  timePerFlag: 20,
};

export const FLAG_META: GameMeta = {
  id: "flag-frenzy",
  name: "Flag Frenzy",
  description: "Name national flags fast, dodge lookalikes, and multiply your streak.",
  minPlayers: 1,
  maxPlayers: 12,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Identify each 4:3 national flag before time runs out. Consecutive correct answers build a streak multiplier up to ×3 plus speed bonuses!",
    steps: [
      "On Easy, Medium, and Hard tiers, tap one of 4 country names (or keys 1–4) to lock your answer immediately. Expert rounds require typing the country name (aliases like USA, UK, UAE accepted).",
      "Wrong answers or timeouts reset your streak to 0. Easy & Medium never mix near-identical flags; Hard mixes deliberate lookalikes (e.g. Chad vs Romania, Monaco vs Indonesia).",
      "Scoring: 100 × streak multiplier (×1 for 1–2, ×1.5 for 3–4, ×2 for 5–9, ×3 for 10+) plus up to +20 speed bonus!",
    ],
  },
  defaultSettings: { ...DEFAULT_FLAG_SETTINGS },
  settingsSchema: [
    {
      key: "level",
      label: "Level",
      type: "select",
      options: [
        { value: "ramp", label: "Ramp (Easy → Expert)" },
        { value: "easy", label: "Easy (10s default)" },
        { value: "medium", label: "Medium (8s default)" },
        { value: "hard", label: "Hard Lookalikes (6s)" },
        { value: "expert", label: "Expert Typed (12s)" },
      ],
    },
    {
      key: "flagCount",
      label: "Number of Flags",
      type: "number",
      min: 5,
      max: 30,
      step: 5,
    },
    {
      key: "useTierDefaultTimers",
      label: "Tier Default Timers",
      type: "boolean",
      description: "Automatically set Easy 10s, Medium 8s, Hard 6s, Expert 12s per flag.",
    },
    {
      key: "timePerFlag",
      label: "Custom Timer per Flag",
      type: "number",
      min: 4,
      max: 30,
      step: 1,
      unit: "s",
      description: "Used when Tier Default Timers is turned off.",
    },
  ],
};

export function getStreakMultiplier(streak: number): number {
  if (streak >= 10) return 3;
  if (streak >= 5) return 2;
  if (streak >= 3) return 1.5;
  return 1;
}

function allActiveSubmitted(state: FlagGameState): boolean {
  const active = state.players.filter((p) => p.connected);
  if (active.length === 0) return false;
  return active.every((p) => Boolean(state.submissions[p.id]));
}

function resetFlagRound(state: FlagGameState, nextIdx: number, now: number): FlagGameState {
  return {
    ...state,
    roundIdx: nextIdx,
    phase: "INTRO",
    phaseStartedAt: now,
    phaseDeadline: now + INTRO_DURATION_MS,
    phaseTotalSec: INTRO_DURATION_MS / 1000,
    submissions: {},
    lastReveal: null,
  };
}

function resolveFlagReveal(state: FlagGameState): FlagGameState {
  const round = state.deck[state.roundIdx];
  const pointsGained: Record<string, number> = {};
  const multipliers: Record<string, number> = {};
  const streaksAfter: Record<string, number> = { ...state.streaks };
  const chosenOptionByPlayer: Record<string, number | null> = {};

  for (const p of state.players) {
    const sub = state.submissions[p.id];
    if (!sub) {
      // Timeout or non-answer resets streak
      streaksAfter[p.id] = 0;
      pointsGained[p.id] = 0;
      multipliers[p.id] = 1;
      chosenOptionByPlayer[p.id] = null;
    } else {
      pointsGained[p.id] = sub.points;
      multipliers[p.id] = sub.multiplier;
      streaksAfter[p.id] = sub.streakAfter;
      chosenOptionByPlayer[p.id] = sub.chosenOptionIndex;
    }
  }

  const reveal: FlagRevealData = {
    code: round.country.code,
    name: round.country.name,
    aliases: round.country.aliases,
    continent: round.country.continent,
    roundTier: round.roundTier,
    lookalikeGroup: round.country.lookalikeGroup ?? null,
    flagSvg: round.country.flagSvg,
    correctOptionIndex: round.correctOptionIndex,
    pointsGained,
    multipliers,
    streaksAfter,
    chosenOptionByPlayer,
  };

  return {
    ...state,
    phase: "REVEAL",
    phaseDeadline: null,
    phaseTotalSec: 0,
    streaks: streaksAfter,
    lastReveal: reveal,
  };
}

function buildFlagSummary(state: FlagGameState): GameResultSummary {
  const sorted = [...state.players].sort((a, b) => {
    const scoreDiff = (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const streakDiff = (state.bestStreaks[b.id] ?? 0) - (state.bestStreaks[a.id] ?? 0);
    if (streakDiff !== 0) return streakDiff;
    return (state.correctMsSum[a.id] ?? 0) - (state.correctMsSum[b.id] ?? 0);
  });

  const topScore = state.scores[sorted[0]?.id ?? ""] ?? 0;
  const rankings: GameRankingEntry[] = sorted.map((p, idx) => {
    const score = state.scores[p.id] ?? 0;
    const correct = state.correctCount[p.id] ?? 0;
    const best = state.bestStreaks[p.id] ?? 0;
    const isWinner = topScore > 0 ? score === topScore : idx === 0;
    return {
      playerId: p.id,
      nickname: p.nickname,
      score,
      rank: idx + 1,
      isWinner,
      stats: `${correct}/${state.deck.length} flags · best streak ${best}`,
    };
  });

  const awards: AwardEntry[] = [];
  const streakLeaders = [...state.players]
    .filter((p) => (state.bestStreaks[p.id] ?? 0) >= 2)
    .sort((a, b) => (state.bestStreaks[b.id] ?? 0) - (state.bestStreaks[a.id] ?? 0));

  if (streakLeaders.length > 0) {
    const p = streakLeaders[0];
    awards.push({
      title: "Streak Master",
      playerId: p.id,
      playerName: p.nickname,
      detail: `Chained a ${state.bestStreaks[p.id]}-flag streak.`,
    });
  }

  return {
    gameId: "flag-frenzy",
    rankings,
    awards,
    summaryNote: `Completed ${state.deck.length}-flag Flag Frenzy.`,
  };
}

function applySubmission(
  state: FlagGameState,
  playerId: string,
  correct: boolean,
  chosenOptionIndex: number | null,
  typedText: string | null,
  now: number
): FlagGameState {
  const round = state.deck[state.roundIdx];
  const totalMs = Math.max(1000, round.timeSec * 1000);
  const elapsedMs = Math.max(0, Math.min(totalMs, now - state.phaseStartedAt));
  const remainingRatio = Math.max(0, 1 - elapsedMs / totalMs);

  const prevStreak = state.streaks[playerId] ?? 0;
  const nextStreak = correct ? prevStreak + 1 : 0;
  const multiplier = correct ? getStreakMultiplier(nextStreak) : 1;
  const speedBonus = correct ? Math.round(20 * remainingRatio) : 0;
  const points = correct ? Math.round(100 * multiplier) + speedBonus : 0;

  const sub: FlagSubmission = {
    playerId,
    correct,
    chosenOptionIndex,
    typedText,
    elapsedMs,
    points,
    multiplier,
    streakAfter: nextStreak,
  };

  return {
    ...state,
    submissions: { ...state.submissions, [playerId]: sub },
    scores: {
      ...state.scores,
      [playerId]: (state.scores[playerId] ?? 0) + points,
    },
    streaks: {
      ...state.streaks,
      [playerId]: nextStreak,
    },
    bestStreaks: {
      ...state.bestStreaks,
      [playerId]: Math.max(state.bestStreaks[playerId] ?? 0, nextStreak),
    },
    correctCount: {
      ...state.correctCount,
      [playerId]: (state.correctCount[playerId] ?? 0) + (correct ? 1 : 0),
    },
    correctMsSum: {
      ...state.correctMsSum,
      [playerId]: (state.correctMsSum[playerId] ?? 0) + (correct ? elapsedMs : 0),
    },
  };
}

export const flagServerModule: ServerGameModule<FlagGameState, FlagSettings> = {
  meta: FLAG_META,
  settingsSchema: flagSettingsSchema,
  defaultSettings: DEFAULT_FLAG_SETTINGS,

  initGame(players, rawSettings, now) {
    const parsed = flagSettingsSchema.safeParse({
      ...DEFAULT_FLAG_SETTINGS,
      ...rawSettings,
    });
    const settings = parsed.success ? parsed.data : { ...DEFAULT_FLAG_SETTINGS };
    const deck = selectFlagDeck(settings);

    const zeroMap: Record<string, number> = {};
    for (const p of players) zeroMap[p.id] = 0;

    return {
      players,
      settings,
      deck,
      roundIdx: 0,
      phase: "INTRO",
      phaseStartedAt: now,
      phaseDeadline: now + INTRO_DURATION_MS,
      phaseTotalSec: INTRO_DURATION_MS / 1000,
      submissions: {},
      scores: { ...zeroMap },
      streaks: { ...zeroMap },
      bestStreaks: { ...zeroMap },
      correctCount: { ...zeroMap },
      correctMsSum: { ...zeroMap },
      lastReveal: null,
    };
  },

  onTick(state, now) {
    if (state.phaseDeadline === null || now < state.phaseDeadline) {
      return { state, changed: false };
    }

    if (state.phase === "INTRO") {
      const sec = state.deck[state.roundIdx].timeSec;
      return {
        state: {
          ...state,
          phase: "GUESS",
          phaseStartedAt: now,
          phaseDeadline: now + sec * 1000,
          phaseTotalSec: sec,
        },
        changed: true,
      };
    }

    if (state.phase === "GUESS") {
      return {
        state: resolveFlagReveal(state),
        changed: true,
      };
    }

    return { state, changed: false };
  },

  handleEvent(state, playerId, eventType, payload, now) {
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return { state, changed: false, error: "Spectators cannot act." };

    const current = state.deck[state.roundIdx];

    if (eventType === "select_option") {
      if (state.phase !== "GUESS") return { state, changed: false };
      if (current.answerMode !== "multiple_choice") {
        return { state, changed: false, error: "Expert round requires typing the country name." };
      }
      if (state.submissions[playerId]) return { state, changed: false };

      const parsed = z.object({ optionIndex: z.number().int().min(0).max(3) }).safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Invalid option." };

      const correct = parsed.data.optionIndex === current.correctOptionIndex;
      const updated = applySubmission(state, playerId, correct, parsed.data.optionIndex, null, now);
      if (allActiveSubmitted(updated)) {
        return { state: resolveFlagReveal(updated), changed: true };
      }
      return { state: updated, changed: true };
    }

    if (eventType === "submit_typed") {
      if (state.phase !== "GUESS") return { state, changed: false };
      if (current.answerMode !== "typed") {
        return { state, changed: false, error: "Select an option for this flag." };
      }
      if (state.submissions[playerId]) return { state, changed: false };

      const parsed = z.object({ text: z.string().trim().min(1).max(60) }).safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Enter a country name." };

      const correct = isCountryGuessCorrect(parsed.data.text, current.country);
      const updated = applySubmission(state, playerId, correct, null, parsed.data.text, now);
      if (allActiveSubmitted(updated)) {
        return { state: resolveFlagReveal(updated), changed: true };
      }
      return { state: updated, changed: true };
    }

    if (eventType === "skip_flag") {
      if (state.phase !== "GUESS") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can skip." };
      return { state: resolveFlagReveal(state), changed: true };
    }

    if (eventType === "next_flag" || eventType === "next_round") {
      if (state.phase !== "REVEAL") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can advance." };

      if (state.roundIdx + 1 >= state.deck.length) {
        return {
          state,
          changed: true,
          finished: buildFlagSummary(state),
        };
      }
      return { state: resetFlagRound(state, state.roundIdx + 1, now), changed: true };
    }

    return { state, changed: false };
  },

  onPlayerDisconnect(state, playerId) {
    const players = state.players.map((p) =>
      p.id === playerId ? { ...p, connected: false } : p
    );
    const updated = { ...state, players };
    if (updated.phase === "GUESS" && allActiveSubmitted(updated)) {
      return { state: resolveFlagReveal(updated), changed: true };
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
    const current = state.deck[state.roundIdx];
    const isIntro = state.phase === "INTRO";
    const isReveal = state.phase === "REVEAL";
    const mySub = state.submissions[playerId] ?? null;

    return {
      phase: state.phase,
      flagNumber: state.roundIdx + 1,
      totalFlags: state.deck.length,
      phaseDeadline: state.phaseDeadline,
      phaseTotalSec: state.phaseTotalSec,

      roundTier: current.roundTier,
      answerMode: current.answerMode,
      // Country code/name/continent are NEVER sent before REVEAL
      flagSvg: isIntro ? null : current.country.flagSvg,
      options: isIntro ? null : current.options,

      submittedPlayerIds: Object.keys(state.submissions),
      mySubmission: mySub
        ? {
            correct: mySub.correct,
            chosenOptionIndex: mySub.chosenOptionIndex,
            points: mySub.points,
            multiplier: mySub.multiplier,
            streakAfter: mySub.streakAfter,
          }
        : null,

      scores: state.scores,
      streaks: state.streaks,
      bestStreaks: state.bestStreaks,
      reveal: isReveal ? state.lastReveal : null,
    };
  },
};
