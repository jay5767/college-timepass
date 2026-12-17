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
  LOGO_CATEGORIES,
  buildBrandPattern,
  extractFirstLetter,
  isBrandGuessCorrect,
  selectLogoDeck,
} from "./brands.js";
import type {
  LogoGameState,
  LogoHintKind,
  LogoPlayerSubmission,
  LogoRoundOutcome,
  LogoSettings,
} from "./types.js";

const INTRO_DURATION_MS = 1500;
const MAX_TYPED_ATTEMPTS = 3;

const HINT_COSTS: Record<LogoHintKind, number> = {
  category: 15,
  pattern: 15,
  first_letter: 25,
  clear_step: 25,
};

export const logoSettingsSchema = z.object({
  categories: z.array(z.string()),
  rounds: z.coerce.number().int().min(5).max(20),
  answerStyle: z.enum(["multiple_choice", "typed", "mixed"]),
  obscuringStyle: z.enum(["none", "blur", "pixelate", "zoom_out", "partial_reveal", "mixed"]),
  timePerLogo: z.coerce.number().int().min(10).max(35),
  difficulty: z.enum(["easy", "medium", "hard", "mixed_ramp"]),
  allowHints: z.boolean(),
});

const DEFAULT_LOGO_SETTINGS: LogoSettings = {
  categories: [...LOGO_CATEGORIES],
  rounds: 15,
  answerStyle: "multiple_choice",
  obscuringStyle: "mixed",
  timePerLogo: 20,
  difficulty: "mixed_ramp",
  allowHints: true,
};

export const LOGO_META: GameMeta = {
  id: "guess-the-logo",
  name: "Guess the Logo",
  description: "Identify obscured global and Indian brand logos before they clear up.",
  minPlayers: 1,
  maxPlayers: 12,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Each round reveals an obscured famous brand logo that clears over time. Answer early while heavily obscured for maximum speed bonus!",
    steps: [
      "Logos appear blurred, pixelated, zoomed in, or masked through a shrinking spotlight and gradually sharpen across the timer.",
      "In Multiple Choice mode, tap one of the 4 same-category brand options (or press 1–4). In Typed mode, type the brand name with up to 3 attempts (typos on longer names and common aliases count).",
      "Need help? Buy optional hints: Category (-15), Word Pattern (-15), First Letter (-25), or Clear 1 Step (-25). Correct score = max(20, 100 - hints) + up to +50 obscurity speed bonus.",
    ],
  },
  defaultSettings: { ...DEFAULT_LOGO_SETTINGS },
  settingsSchema: [
    {
      key: "categories",
      label: "Categories",
      type: "multiselect",
      options: LOGO_CATEGORIES.map((c) => ({
        value: c,
        label: c,
        group: c === "India" ? "India" : "Global",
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
      key: "answerStyle",
      label: "Answer Style",
      type: "select",
      options: [
        { value: "multiple_choice", label: "Multiple Choice" },
        { value: "typed", label: "Typed (3 attempts)" },
        { value: "mixed", label: "Mixed by Difficulty" },
      ],
    },
    {
      key: "obscuringStyle",
      label: "Obscuring Style",
      type: "select",
      options: [
        { value: "mixed", label: "Mixed (All 4 Effects)" },
        { value: "none", label: "Static (No Effects)" },
        { value: "blur", label: "Gaussian Blur" },
        { value: "pixelate", label: "Pixelate Blocks" },
        { value: "zoom_out", label: "Macro Zoom-Out" },
        { value: "partial_reveal", label: "Spotlight Reveal" },
      ],
    },
    {
      key: "timePerLogo",
      label: "Time per Logo",
      type: "number",
      min: 10,
      max: 35,
      step: 5,
      unit: "s",
    },
    {
      key: "difficulty",
      label: "Difficulty",
      type: "select",
      options: [
        { value: "mixed_ramp", label: "Mixed Ramp (Easy → Hard)" },
        { value: "easy", label: "Easy" },
        { value: "medium", label: "Medium" },
        { value: "hard", label: "Hard" },
      ],
    },
    {
      key: "allowHints",
      label: "Allow Hints",
      type: "boolean",
      description: "Players can spend points for Category, Pattern, First Letter, or Clear Step.",
    },
  ],
};

function computeRoundScore(
  state: LogoGameState,
  playerId: string,
  now: number
): { elapsedMs: number; clarity: number; points: number } {
  const totalMs = Math.max(1000, state.settings.timePerLogo * 1000);
  const elapsedMs = Math.max(0, Math.min(totalMs, now - state.phaseStartedAt));
  const timeClarity = elapsedMs / totalMs;
  const clearSteps = state.clearStepsByPlayer[playerId] ?? 0;
  const effectiveClarity = Math.min(1, timeClarity + clearSteps * 0.25);

  const usedHints = state.hintsUsedByPlayer[playerId] ?? [];
  const hintCost = usedHints.reduce((sum, kind) => sum + HINT_COSTS[kind], 0);
  const baseAfterHints = Math.max(20, 100 - hintCost);
  const speedBonus = Math.round(50 * Math.max(0, 1 - effectiveClarity));

  return {
    elapsedMs,
    clarity: Number(effectiveClarity.toFixed(3)),
    points: baseAfterHints + speedBonus,
  };
}

function allActiveFinished(state: LogoGameState): boolean {
  const active = state.players.filter((p) => p.connected);
  if (active.length === 0) return false;
  return active.every((p) => Boolean(state.submissions[p.id]));
}

function resetRoundState(state: LogoGameState, roundIdx: number, now: number): LogoGameState {
  return {
    ...state,
    roundIdx,
    phase: "INTRO",
    phaseStartedAt: now,
    phaseDeadline: now + INTRO_DURATION_MS,
    phaseTotalSec: INTRO_DURATION_MS / 1000,
    submissions: {},
    attemptsUsedByPlayer: {},
    hintsUsedByPlayer: {},
    clearStepsByPlayer: {},
    wrongFeedbackByPlayer: {},
    lastReveal: null,
  };
}

function resolveRoundReveal(state: LogoGameState, _now: number): LogoGameState {
  const current = state.deck[state.roundIdx];
  const pointsGained: Record<string, number> = {};
  const clarityByPlayer: Record<string, number> = {};
  const elapsedMsByPlayer: Record<string, number> = {};
  const chosenOptionByPlayer: Record<string, number | null> = {};

  for (const p of state.players) {
    const sub = state.submissions[p.id];
    pointsGained[p.id] = sub?.points ?? 0;
    clarityByPlayer[p.id] = sub?.clarity ?? 1;
    elapsedMsByPlayer[p.id] = sub?.elapsedMs ?? state.settings.timePerLogo * 1000;
    chosenOptionByPlayer[p.id] = sub?.chosenOptionIndex ?? null;
  }

  const correctPlayerIds = Object.values(state.submissions)
    .filter((s) => s.correct)
    .sort((a, b) => a.solvedAtMs - b.solvedAtMs)
    .map((s) => s.playerId);

  const reveal: LogoRoundOutcome = {
    brandId: current.brand.id,
    brandName: current.brand.name,
    aliases: current.brand.aliases,
    category: current.brand.category,
    difficulty: current.brand.difficulty,
    svgPath: current.brand.svgPath,
    brandColor: current.brand.brandColor,
    correctOptionIndex: current.correctOptionIndex,
    correctPlayerIds,
    pointsGained,
    clarityByPlayer,
    elapsedMsByPlayer,
    chosenOptionByPlayer,
  };

  return {
    ...state,
    phase: "REVEAL",
    phaseDeadline: null,
    phaseTotalSec: 0,
    lastReveal: reveal,
  };
}

function buildLogoSummary(state: LogoGameState): GameResultSummary {
  const sorted = [...state.players].sort((a, b) => {
    const scoreDiff = (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const correctDiff = (state.correctCount[b.id] ?? 0) - (state.correctCount[a.id] ?? 0);
    if (correctDiff !== 0) return correctDiff;
    return (state.responseMsSum[a.id] ?? 0) - (state.responseMsSum[b.id] ?? 0);
  });

  const topScore = state.scores[sorted[0]?.id ?? ""] ?? 0;
  const rankings: GameRankingEntry[] = sorted.map((p, idx) => {
    const score = state.scores[p.id] ?? 0;
    const correct = state.correctCount[p.id] ?? 0;
    const avgClarity = correct > 0 ? Math.round(((state.claritySum[p.id] ?? 0) / correct) * 100) : null;
    const isWinner = topScore > 0 ? score === topScore : idx === 0;
    return {
      playerId: p.id,
      nickname: p.nickname,
      rank: idx + 1,
      score,
      isWinner,
      stats:
        avgClarity !== null
          ? `${correct}/${state.deck.length} brands · ${avgClarity}% avg clarity`
          : `${correct}/${state.deck.length} brands`,
    };
  });

  const awards: AwardEntry[] = [];
  const hawkCandidates = state.players
    .filter((p) => (state.correctCount[p.id] ?? 0) > 0)
    .sort((a, b) => {
      const ca = state.correctCount[a.id] ?? 0;
      const cb = state.correctCount[b.id] ?? 0;
      const avgA = (state.claritySum[a.id] ?? 1) / ca;
      const avgB = (state.claritySum[b.id] ?? 1) / cb;
      if (Math.abs(avgA - avgB) > 0.01) return avgA - avgB;
      return cb - ca;
    });

  if (hawkCandidates.length > 0) {
    const p = hawkCandidates[0];
    const c = state.correctCount[p.id];
    const avgPct = Math.round(((state.claritySum[p.id] ?? 0) / c) * 100);
    awards.push({
      title: "Hawk Eye",
      playerId: p.id,
      playerName: p.nickname,
      detail: `Spotted ${c} brand${c === 1 ? "" : "s"} at an average clarity of just ${avgPct}%.`,
    });
  }

  return {
    gameId: "guess-the-logo",
    rankings,
    awards,
    summaryNote: `Completed ${state.deck.length}-round Guess the Logo.`,
  };
}

export const logoServerModule: ServerGameModule<LogoGameState, LogoSettings> = {
  meta: LOGO_META,
  settingsSchema: logoSettingsSchema,
  defaultSettings: DEFAULT_LOGO_SETTINGS,

  initGame(players, rawSettings, now) {
    const parsed = logoSettingsSchema.safeParse(rawSettings);
    const settings = parsed.success ? parsed.data : { ...DEFAULT_LOGO_SETTINGS };
    const deck = selectLogoDeck(settings);

    const scores: Record<string, number> = {};
    const correctCount: Record<string, number> = {};
    const claritySum: Record<string, number> = {};
    const responseMsSum: Record<string, number> = {};
    for (const p of players) {
      scores[p.id] = 0;
      correctCount[p.id] = 0;
      claritySum[p.id] = 0;
      responseMsSum[p.id] = 0;
    }

    const initial: LogoGameState = {
      players,
      settings,
      deck,
      roundIdx: 0,
      phase: "INTRO",
      phaseStartedAt: now,
      phaseDeadline: now + INTRO_DURATION_MS,
      phaseTotalSec: INTRO_DURATION_MS / 1000,
      submissions: {},
      attemptsUsedByPlayer: {},
      hintsUsedByPlayer: {},
      clearStepsByPlayer: {},
      wrongFeedbackByPlayer: {},
      scores,
      correctCount,
      claritySum,
      responseMsSum,
      lastReveal: null,
    };
    return initial;
  },

  onTick(state, now) {
    if (state.phase === "INTRO" && state.phaseDeadline !== null && now >= state.phaseDeadline) {
      return {
        state: {
          ...state,
          phase: "GUESS",
          phaseStartedAt: now,
          phaseDeadline: now + state.settings.timePerLogo * 1000,
          phaseTotalSec: state.settings.timePerLogo,
        },
        changed: true,
      };
    }

    if (state.phase === "GUESS" && state.phaseDeadline !== null && now >= state.phaseDeadline) {
      return {
        state: resolveRoundReveal(state, now),
        changed: true,
      };
    }

    return { state, changed: false };
  },

  handleEvent(state, playerId, eventType, payload, now) {
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return { state, changed: false, error: "Spectators cannot act." };

    const current = state.deck[state.roundIdx];

    if (eventType === "use_hint") {
      if (state.phase !== "GUESS") return { state, changed: false };
      if (!state.settings.allowHints) {
        return { state, changed: false, error: "Hints are disabled for this match." };
      }
      if (state.submissions[playerId]) return { state, changed: false };

      const parsed = z
        .object({ kind: z.enum(["category", "pattern", "first_letter", "clear_step"]) })
        .safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Invalid hint." };

      if (parsed.data.kind === "clear_step" && current.obscuring === "none") {
        return { state, changed: false, error: "Logo is already completely clear." };
      }

      const prevHints = state.hintsUsedByPlayer[playerId] ?? [];
      if (prevHints.includes(parsed.data.kind)) {
        return { state, changed: false, error: "Hint already unlocked this round." };
      }

      const nextClearSteps =
        parsed.data.kind === "clear_step"
          ? (state.clearStepsByPlayer[playerId] ?? 0) + 1
          : (state.clearStepsByPlayer[playerId] ?? 0);

      return {
        state: {
          ...state,
          hintsUsedByPlayer: {
            ...state.hintsUsedByPlayer,
            [playerId]: [...prevHints, parsed.data.kind],
          },
          clearStepsByPlayer: {
            ...state.clearStepsByPlayer,
            [playerId]: nextClearSteps,
          },
        },
        changed: true,
      };
    }

    if (eventType === "select_option") {
      if (state.phase !== "GUESS") return { state, changed: false };
      if (current.mode !== "multiple_choice") {
        return { state, changed: false, error: "This round requires a typed answer." };
      }
      if (state.submissions[playerId]) return { state, changed: false };

      const parsed = z.object({ optionIndex: z.number().int().min(0).max(3) }).safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Invalid option." };

      const isCorrect = parsed.data.optionIndex === current.correctOptionIndex;
      const stats = computeRoundScore(state, playerId, now);
      const points = isCorrect ? stats.points : 0;

      const sub: LogoPlayerSubmission = {
        playerId,
        correct: isCorrect,
        solvedAtMs: now,
        elapsedMs: stats.elapsedMs,
        clarity: stats.clarity,
        points,
        attemptsUsed: 1,
        chosenOptionIndex: parsed.data.optionIndex,
      };

      const nextState: LogoGameState = {
        ...state,
        submissions: { ...state.submissions, [playerId]: sub },
        attemptsUsedByPlayer: { ...state.attemptsUsedByPlayer, [playerId]: 1 },
        scores: {
          ...state.scores,
          [playerId]: (state.scores[playerId] ?? 0) + points,
        },
        correctCount: {
          ...state.correctCount,
          [playerId]: (state.correctCount[playerId] ?? 0) + (isCorrect ? 1 : 0),
        },
        claritySum: {
          ...state.claritySum,
          [playerId]: (state.claritySum[playerId] ?? 0) + (isCorrect ? stats.clarity : 0),
        },
        responseMsSum: {
          ...state.responseMsSum,
          [playerId]: (state.responseMsSum[playerId] ?? 0) + (isCorrect ? stats.elapsedMs : 0),
        },
      };

      if (allActiveFinished(nextState)) {
        return { state: resolveRoundReveal(nextState, now), changed: true };
      }
      return { state: nextState, changed: true };
    }

    if (eventType === "submit_typed") {
      if (state.phase !== "GUESS") return { state, changed: false };
      if (current.mode !== "typed") {
        return { state, changed: false, error: "This round is multiple choice." };
      }
      if (state.submissions[playerId]) return { state, changed: false };

      const parsed = z.object({ text: z.string().trim().min(1).max(60) }).safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Type a brand name." };

      const nextAttempt = (state.attemptsUsedByPlayer[playerId] ?? 0) + 1;
      const isCorrect = isBrandGuessCorrect(parsed.data.text, current.brand);

      if (isCorrect) {
        const stats = computeRoundScore(state, playerId, now);
        const sub: LogoPlayerSubmission = {
          playerId,
          correct: true,
          solvedAtMs: now,
          elapsedMs: stats.elapsedMs,
          clarity: stats.clarity,
          points: stats.points,
          attemptsUsed: nextAttempt,
          chosenOptionIndex: null,
        };
        const nextWrong = { ...state.wrongFeedbackByPlayer };
        delete nextWrong[playerId];

        const nextState: LogoGameState = {
          ...state,
          submissions: { ...state.submissions, [playerId]: sub },
          attemptsUsedByPlayer: { ...state.attemptsUsedByPlayer, [playerId]: nextAttempt },
          wrongFeedbackByPlayer: nextWrong,
          scores: {
            ...state.scores,
            [playerId]: (state.scores[playerId] ?? 0) + stats.points,
          },
          correctCount: {
            ...state.correctCount,
            [playerId]: (state.correctCount[playerId] ?? 0) + 1,
          },
          claritySum: {
            ...state.claritySum,
            [playerId]: (state.claritySum[playerId] ?? 0) + stats.clarity,
          },
          responseMsSum: {
            ...state.responseMsSum,
            [playerId]: (state.responseMsSum[playerId] ?? 0) + stats.elapsedMs,
          },
        };

        if (allActiveFinished(nextState)) {
          return { state: resolveRoundReveal(nextState, now), changed: true };
        }
        return { state: nextState, changed: true };
      }

      if (nextAttempt >= MAX_TYPED_ATTEMPTS) {
        const totalMs = state.settings.timePerLogo * 1000;
        const sub: LogoPlayerSubmission = {
          playerId,
          correct: false,
          solvedAtMs: now,
          elapsedMs: Math.min(totalMs, Math.max(0, now - state.phaseStartedAt)),
          clarity: 1,
          points: 0,
          attemptsUsed: nextAttempt,
          chosenOptionIndex: null,
        };
        const nextState: LogoGameState = {
          ...state,
          submissions: { ...state.submissions, [playerId]: sub },
          attemptsUsedByPlayer: { ...state.attemptsUsedByPlayer, [playerId]: nextAttempt },
          wrongFeedbackByPlayer: {
            ...state.wrongFeedbackByPlayer,
            [playerId]: { message: "Out of attempts (3/3 used).", at: now },
          },
        };
        if (allActiveFinished(nextState)) {
          return { state: resolveRoundReveal(nextState, now), changed: true };
        }
        return { state: nextState, changed: true };
      }

      const remaining = MAX_TYPED_ATTEMPTS - nextAttempt;
      return {
        state: {
          ...state,
          attemptsUsedByPlayer: { ...state.attemptsUsedByPlayer, [playerId]: nextAttempt },
          wrongFeedbackByPlayer: {
            ...state.wrongFeedbackByPlayer,
            [playerId]: {
              message: `Not quite — ${remaining} ${remaining === 1 ? "attempt" : "attempts"} left.`,
              at: now,
            },
          },
        },
        changed: true,
      };
    }

    if (eventType === "pass_logo") {
      if (state.phase !== "GUESS") return { state, changed: false };
      if (state.submissions[playerId]) return { state, changed: false };

      const sub: LogoPlayerSubmission = {
        playerId,
        correct: false,
        solvedAtMs: now,
        elapsedMs: state.settings.timePerLogo * 1000,
        clarity: 1,
        points: 0,
        attemptsUsed: state.attemptsUsedByPlayer[playerId] ?? 0,
        chosenOptionIndex: null,
      };
      const nextState: LogoGameState = {
        ...state,
        submissions: { ...state.submissions, [playerId]: sub },
      };
      if (allActiveFinished(nextState)) {
        return { state: resolveRoundReveal(nextState, now), changed: true };
      }
      return { state: nextState, changed: true };
    }

    if (eventType === "skip_logo") {
      if (state.phase !== "GUESS") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can skip the logo." };
      return {
        state: resolveRoundReveal(state, now),
        changed: true,
      };
    }

    if (eventType === "next_logo" || eventType === "next_round") {
      if (state.phase !== "REVEAL") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can advance." };

      if (state.roundIdx + 1 >= state.deck.length) {
        return {
          state,
          changed: true,
          finished: buildLogoSummary(state),
        };
      }

      return {
        state: resetRoundState(state, state.roundIdx + 1, now),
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
    if (updated.phase === "GUESS" && allActiveFinished(updated)) {
      return { state: resolveRoundReveal(updated, now), changed: true };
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
    const isReveal = state.phase === "REVEAL";
    const isIntro = state.phase === "INTRO";
    const usedHints = state.hintsUsedByPlayer[playerId] ?? [];
    const mySubmission = state.submissions[playerId] ?? null;

    return {
      phase: state.phase,
      roundNumber: state.roundIdx + 1,
      totalRounds: state.deck.length,
      phaseStartedAt: state.phaseStartedAt,
      phaseDeadline: state.phaseDeadline,
      phaseTotalSec: state.phaseTotalSec,
      allowHints: state.settings.allowHints,

      difficulty: current.brand.difficulty,
      answerMode: current.mode,
      obscuring: current.obscuring,
      focalPoint: current.focalPoint,

      // Secret brand identity is NEVER emitted before REVEAL.
      // Clients only receive raw path geometry + hex during GUESS.
      svgPath: isIntro ? null : current.brand.svgPath,
      brandColor: isIntro ? null : current.brand.brandColor,
      options: isIntro ? null : current.options,

      finishedPlayerIds: Object.keys(state.submissions),
      mySubmission: mySubmission
        ? {
            correct: mySubmission.correct,
            points: mySubmission.points,
            clarity: mySubmission.clarity,
            chosenOptionIndex: mySubmission.chosenOptionIndex,
          }
        : null,
      myAttemptsUsed: state.attemptsUsedByPlayer[playerId] ?? 0,
      maxTypedAttempts: MAX_TYPED_ATTEMPTS,
      myWrongFeedback: state.wrongFeedbackByPlayer[playerId] ?? null,

      myUsedHints: usedHints,
      myClearSteps: state.clearStepsByPlayer[playerId] ?? 0,
      myHints: {
        category: usedHints.includes("category") ? current.brand.category : null,
        pattern: usedHints.includes("pattern") ? buildBrandPattern(current.brand.name) : null,
        firstLetter: usedHints.includes("first_letter")
          ? extractFirstLetter(current.brand.name)
          : null,
      },

      scores: state.scores,
      correctCount: state.correctCount,
      reveal: isReveal ? state.lastReveal : null,
    };
  },
};
