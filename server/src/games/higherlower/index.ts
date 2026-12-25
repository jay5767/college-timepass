import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
  RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import { loadHLManifest, pickInitialPair, pickNextPair } from "./datasets.js";
import type {
  GuessChoice,
  HLGameState,
  HLRevealInfo,
  HLSettings,
} from "./types.js";

const REVEAL_SAFETY_MS = 180_000;
const manifest = loadHLManifest();

export const hlSettingsSchema = z.object({
  mode: z.enum(["survival", "score_attack", "solo_endless"]),
  sets: z.array(z.string()).min(1),
  timerSec: z.coerce.number().int().min(5).max(30),
  questionCount: z.coerce.number().int().min(5).max(25),
  difficulty: z.enum(["normal", "hard"]),
});

const DEFAULT_HL_SETTINGS: HLSettings = {
  mode: "survival",
  sets: ["country_population", "movie_boxoffice", "india_ipl", "mountain_height"],
  timerSec: 20,
  questionCount: 15,
  difficulty: "normal",
};

export const HIGHER_LOWER_META: GameMeta = {
  id: "higher-or-lower",
  name: "Higher or Lower",
  description: "Compare real-world stats, build streaks, and survive elimination.",
  minPlayers: 1,
  maxPlayers: 12,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "You see Item A with its factual value and Item B with its value hidden. Guess whether B is Higher or Lower!",
    steps: [
      "Survival (default): Everyone plays the same sequence simultaneously. One wrong guess or timeout eliminates you — last survivor wins!",
      "Score Attack: Fixed number of comparisons with no elimination. Streaks multiply points (×1 for 1–2, ×1.5 for 3–4, ×2 for 5+) plus speed bonus.",
      "Solo Endless: Single-player endless streak run tracking your local personal best. Tap Higher/Lower once to pick, or tap again / Lock In to submit immediately!",
    ],
  },
  defaultSettings: { ...DEFAULT_HL_SETTINGS },
  settingsSchema: [
    {
      key: "mode",
      label: "Mode",
      type: "select",
      options: [
        { value: "survival", label: "Survival (Elimination)" },
        { value: "score_attack", label: "Score Attack (Points)" },
        { value: "solo_endless", label: "Solo Endless" },
      ],
    },
    {
      key: "sets",
      label: "Data Sets",
      type: "multiselect",
      minSelected: 1,
      searchable: true,
      options: manifest.map((s) => ({
        value: s.id,
        label: `${s.name} (${s.count})`,
      })),
    },
    {
      key: "difficulty",
      label: "Pairing Difficulty",
      type: "select",
      options: [
        { value: "normal", label: "Normal (≥3% gap)" },
        { value: "hard", label: "Hard (Includes tight matchups)" },
      ],
    },
    {
      key: "timerSec",
      label: "Timer Per Guess",
      type: "number",
      min: 5,
      max: 30,
      step: 1,
      unit: "s",
    },
    {
      key: "questionCount",
      label: "Rounds (Score Attack)",
      type: "number",
      min: 5,
      max: 25,
      step: 5,
    },
  ],
};

function getStreakMult(streak: number): number {
  if (streak >= 5) return 2;
  if (streak >= 3) return 1.5;
  return 1;
}

function buildResults(state: HLGameState): GameResultSummary {
  const entries = state.playerOrder
    .map((id) => state.players[id]!)
    .filter(Boolean);

  const sorted = [...entries].sort((a, b) => {
    if (state.effectiveMode === "score_attack") {
      if (b.score !== a.score) return b.score - a.score;
      if (b.longestStreak !== a.longestStreak) return b.longestStreak - a.longestStreak;
      return a.totalResponseMs - b.totalResponseMs;
    }

    // Survival / Solo Endless ranking: alive first, then later elimination step, then longest streak
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    const stepA = a.eliminatedAtStep ?? Number.MAX_SAFE_INTEGER;
    const stepB = b.eliminatedAtStep ?? Number.MAX_SAFE_INTEGER;
    if (stepB !== stepA) return stepB - stepA;
    if (b.longestStreak !== a.longestStreak) return b.longestStreak - a.longestStreak;
    if (b.score !== a.score) return b.score - a.score;
    return a.totalResponseMs - b.totalResponseMs;
  });

  const rankings: GameRankingEntry[] = [];
  let rank = 1;
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i]!;
    if (i > 0) {
      const prev = sorted[i - 1]!;
      const sameScore =
        state.effectiveMode === "score_attack"
          ? prev.score === p.score && prev.longestStreak === p.longestStreak
          : prev.eliminated === p.eliminated &&
            prev.eliminatedAtStep === p.eliminatedAtStep &&
            prev.longestStreak === p.longestStreak;
      if (!sameScore) rank = i + 1;
    }
    rankings.push({
      playerId: p.playerId,
      nickname: p.nickname,
      score: p.score,
      rank,
      isWinner: rank === 1 && (p.correctCount > 0 || sorted.length === 1),
      stats: `Best streak ${p.longestStreak} • ${p.correctCount} right`,
    });
  }

  const awards: AwardEntry[] = [];
  const streakMaster = [...entries].sort(
    (a, b) => b.longestStreak - a.longestStreak || b.score - a.score
  )[0];
  if (streakMaster && streakMaster.longestStreak > 0) {
    awards.push({
      title: "Streak Master",
      playerId: streakMaster.playerId,
      playerName: streakMaster.nickname,
      detail: `${streakMaster.longestStreak} in a row`,
    });
  }

  const sharpest = [...entries]
    .filter((p) => p.correctCount > 0)
    .sort(
      (a, b) =>
        b.correctCount - a.correctCount ||
        a.totalResponseMs / Math.max(1, a.correctCount) -
          b.totalResponseMs / Math.max(1, b.correctCount)
    )[0];
  if (sharpest) {
    awards.push({
      title: "Stat Oracle",
      playerId: sharpest.playerId,
      playerName: sharpest.nickname,
      detail: `${sharpest.correctCount} correct • avg ${(
        sharpest.totalResponseMs /
        Math.max(1, sharpest.correctCount) /
        1000
      ).toFixed(1)}s`,
    });
  }

  const modeLabel =
    state.effectiveMode === "score_attack"
      ? "Score Attack"
      : state.effectiveMode === "solo_endless"
      ? "Solo Endless"
      : "Survival";

  return {
    gameId: HIGHER_LOWER_META.id,
    rankings,
    awards,
    summaryNote: `${modeLabel} • ${state.stepNumber} comparison${
      state.stepNumber === 1 ? "" : "s"
    }`,
  };
}

function resolveGuessPhase(state: HLGameState, now: number): HLGameState {
  const correctChoice: GuessChoice =
    state.itemB.value > state.itemA.value ? "higher" : "lower";

  const outcomes: HLRevealInfo["playerOutcomes"] = {};
  const totalWindowMs = Math.max(1000, state.settings.timerSec * 1000);

  for (const id of state.playerOrder) {
    const p = state.players[id]!;
    if (p.eliminated) continue;

    const rec = state.guesses[id];
    const choice = rec ? rec.choice : null;
    const isCorrect = choice === correctChoice;

    let pointsGained = 0;
    if (isCorrect) {
      p.streak += 1;
      p.longestStreak = Math.max(p.longestStreak, p.streak);
      p.correctCount += 1;
      const elapsedMs = rec ? Math.max(0, rec.submittedAt - state.phaseStartedAt) : totalWindowMs;
      p.totalResponseMs += Math.min(totalWindowMs, elapsedMs);
      const speedRatio = Math.max(0, 1 - elapsedMs / totalWindowMs);
      const speedBonus = Math.round(25 * speedRatio);

      if (state.effectiveMode === "score_attack") {
        const mult = getStreakMult(p.streak);
        pointsGained = Math.round(100 * mult) + speedBonus;
      } else {
        pointsGained = 100 + speedBonus;
      }
      p.score += pointsGained;
    } else {
      p.streak = 0;
      if (state.effectiveMode !== "score_attack") {
        p.eliminated = true;
        p.eliminatedAtStep = state.stepNumber;
      }
    }

    outcomes[id] = {
      choice,
      correct: isCorrect,
      pointsGained,
      streakAfter: p.streak,
      eliminated: p.eliminated,
    };
  }

  state.reveal = {
    actualValueB: state.itemB.value,
    correctChoice,
    playerOutcomes: outcomes,
  };
  state.phase = "REVEAL";
  state.phaseStartedAt = now;
  state.phaseEndsAt = now + REVEAL_SAFETY_MS;

  const activePlayers = state.playerOrder
    .map((id) => state.players[id]!)
    .filter((p) => !p.eliminated);

  if (state.effectiveMode === "score_attack") {
    state.willEndGame = state.stepNumber >= state.settings.questionCount;
  } else if (state.playerOrder.length === 1) {
    // Solo practice/endless continues until wrong
    state.willEndGame = activePlayers.length === 0;
  } else {
    // Multiplayer survival ends once <= 1 survivor remains
    state.willEndGame = activePlayers.length <= 1;
  }

  return state;
}

const GuessSchema = z.object({
  choice: z.enum(["higher", "lower"]),
  lock: z.boolean().optional(),
});

export const higherLowerServerModule: ServerGameModule<HLGameState, HLSettings> = {
  meta: HIGHER_LOWER_META,
  settingsSchema: hlSettingsSchema,
  defaultSettings: DEFAULT_HL_SETTINGS,

  initGame(players: RoomPlayer[], settings: HLSettings, now: number): HLGameState {
    const host = players.find((p) => p.isHost) ?? players[0]!;
    const playerStates: HLGameState["players"] = {};
    const playerOrder: string[] = [];

    for (const p of players) {
      if (p.spectator) continue;
      playerOrder.push(p.id);
      playerStates[p.id] = {
        playerId: p.id,
        nickname: p.nickname,
        score: 0,
        streak: 0,
        longestStreak: 0,
        correctCount: 0,
        eliminated: false,
        eliminatedAtStep: null,
        totalResponseMs: 0,
        connected: p.connected,
      };
    }

    const effectiveMode =
      settings.mode === "solo_endless" && playerOrder.length > 1
        ? "survival"
        : settings.mode;

    const initial = pickInitialPair({
      setIds: settings.sets,
      difficulty: settings.difficulty,
      seed: (now ^ (playerOrder.length * 65537)) >>> 0,
    });

    return {
      settings,
      hostId: host.id,
      effectiveMode,
      phase: "GUESS",
      stepNumber: 1,
      phaseStartedAt: now,
      phaseEndsAt: now + settings.timerSec * 1000,
      activeSetId: initial.setId,
      activeSetName: initial.setName,
      usedItemIds: [initial.itemA.id, initial.itemB.id],
      itemA: initial.itemA,
      itemB: initial.itemB,
      guesses: {},
      reveal: null,
      willEndGame: false,
      players: playerStates,
      playerOrder,
      seed: initial.seed,
    };
  },

  handleEvent(
    state: HLGameState,
    playerId: string,
    eventType: string,
    payload: unknown,
    now: number
  ) {
    if (eventType === "next_step") {
      if (playerId !== state.hostId) {
        return { state, changed: false, error: "Only the host can continue." };
      }
      if (state.phase !== "REVEAL") {
        return { state, changed: false, error: "Reveal has not started yet." };
      }
      if (state.willEndGame) {
        return { state, changed: true, finished: buildResults(state) };
      }

      const next = pickNextPair({
        activeSetId: state.activeSetId,
        allowedSetIds: state.settings.sets,
        currentB: state.itemB,
        usedItemIds: state.usedItemIds,
        difficulty: state.settings.difficulty,
        seed: state.seed,
      });

      state.activeSetId = next.setId;
      state.activeSetName = next.setName;
      state.itemA = next.itemA;
      state.itemB = next.itemB;
      state.seed = next.seed;
      state.usedItemIds = next.resetUsed
        ? [next.itemA.id, next.itemB.id]
        : [...state.usedItemIds, next.itemB.id];

      state.stepNumber += 1;
      state.phase = "GUESS";
      state.phaseStartedAt = now;
      state.phaseEndsAt = now + state.settings.timerSec * 1000;
      state.guesses = {};
      state.reveal = null;
      state.willEndGame = false;
      return { state, changed: true };
    }

    if (eventType === "skip_guess") {
      if (playerId !== state.hostId) {
        return { state, changed: false, error: "Only the host can reveal early." };
      }
      if (state.phase !== "GUESS") {
        return { state, changed: false };
      }
      return { state: resolveGuessPhase(state, now), changed: true };
    }

    if (state.phase !== "GUESS") {
      return { state, changed: false, error: "Not accepting guesses right now." };
    }

    const player = state.players[playerId];
    if (!player) {
      return { state, changed: false, error: "Spectators cannot play." };
    }
    if (player.eliminated) {
      return { state, changed: false, error: "You were eliminated and are spectating." };
    }

    if (eventType === "submit_guess") {
      const parsed = GuessSchema.safeParse(payload);
      if (!parsed.success) {
        return { state, changed: false, error: "Invalid guess payload." };
      }

      const existing = state.guesses[playerId];
      if (existing?.locked) {
        return { state, changed: false, error: "Choice already locked." };
      }

      // Second tap on same choice OR explicit lock locks answer
      const shouldLock =
        Boolean(parsed.data.lock) ||
        (existing !== undefined && existing.choice === parsed.data.choice);

      state.guesses[playerId] = {
        choice: parsed.data.choice,
        locked: shouldLock,
        submittedAt: now,
      };

      const activeConnected = state.playerOrder
        .map((id) => state.players[id]!)
        .filter((p) => !p.eliminated && p.connected);

      const allLocked =
        activeConnected.length > 0 &&
        activeConnected.every((p) => Boolean(state.guesses[p.playerId]?.locked));

      if (allLocked) {
        return { state: resolveGuessPhase(state, now), changed: true };
      }

      return { state, changed: true };
    }

    return { state, changed: false, error: "Unknown event." };
  },

  onTick(state: HLGameState, now: number) {
    if (state.phase === "GUESS" && now >= state.phaseEndsAt) {
      return { state: resolveGuessPhase(state, now), changed: true };
    }
    return { state, changed: false };
  },

  onPlayerDisconnect(state: HLGameState, playerId: string, now: number) {
    const p = state.players[playerId];
    if (!p) return { state, changed: false };
    p.connected = false;
    if (state.phase === "GUESS") {
      const activeConnected = state.playerOrder
        .map((id) => state.players[id]!)
        .filter((x) => !x.eliminated && x.connected);
      if (
        activeConnected.length > 0 &&
        activeConnected.every((x) => Boolean(state.guesses[x.playerId]?.locked))
      ) {
        return { state: resolveGuessPhase(state, now), changed: true };
      }
    }
    return { state, changed: true };
  },

  onPlayerReconnect(state: HLGameState, playerId: string) {
    const p = state.players[playerId];
    if (p) {
      p.connected = true;
      return { state, changed: true };
    }
    return { state, changed: false };
  },

  viewFor(state: HLGameState, playerId: string) {
    const myGuess = state.guesses[playerId];
    const lockedIds = Object.entries(state.guesses)
      .filter(([, g]) => g.locked)
      .map(([id]) => id);

    // NEVER leak itemB.value during GUESS!
    const publicItemB = {
      id: state.itemB.id,
      name: state.itemB.name,
      unit: state.itemB.unit,
      year: state.itemB.year,
      source: state.itemB.source,
      description: state.itemB.description,
      imageUrl: state.itemB.imageUrl ?? null,
      value: state.phase === "REVEAL" ? state.itemB.value : null,
    };

    return {
      mode: state.effectiveMode,
      difficulty: state.settings.difficulty,
      phase: state.phase,
      stepNumber: state.stepNumber,
      totalQuestions:
        state.effectiveMode === "score_attack" ? state.settings.questionCount : null,
      phaseStartedAt: state.phaseStartedAt,
      phaseEndsAt: state.phaseEndsAt,
      hostId: state.hostId,
      setId: state.activeSetId,
      setName: state.activeSetName,
      itemA: state.itemA,
      itemB: publicItemB,
      myChoice: myGuess?.choice ?? null,
      myLocked: myGuess?.locked ?? false,
      lockedPlayerIds: lockedIds,
      reveal: state.reveal,
      willEndGame: state.willEndGame,
      scoreboard: state.playerOrder
        .map((id) => state.players[id]!)
        .filter(Boolean)
        .map((p) => ({
          playerId: p.playerId,
          nickname: p.nickname,
          score: p.score,
          streak: p.streak,
          longestStreak: p.longestStreak,
          correctCount: p.correctCount,
          eliminated: p.eliminated,
          connected: p.connected,
        }))
        .sort((a, b) => {
          if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
          return b.score - a.score || b.streak - a.streak;
        }),
    };
  },
};
