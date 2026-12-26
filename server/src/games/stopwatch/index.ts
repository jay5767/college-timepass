import { z } from "zod";
import type { GameMeta } from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import {
  LADDER_RUNGS,
  MODE_LABELS,
  buildStopwatchSummary,
  clampElapsedMs,
  isTurnBasedMode,
  isWithinTolerance,
  pickExactTarget,
  pickRandomTarget,
  scoreBullseyeAttempt,
  toCentisec,
  trackAttemptStats,
} from "./modes.js";
import type {
  DontGoOverTurn,
  StopwatchAttemptRecord,
  StopwatchMode,
  StopwatchSettings,
  StopwatchState,
} from "./types.js";

export const stopwatchSettingsSchema = z.object({
  mode: z.enum([
    "target",
    "guess_the_time",
    "free_form",
    "exact_time",
    "ladder",
    "bullseye",
    "dont_go_over",
    "knockout",
    "relay",
  ]),
  playStyle: z.enum(["simultaneous", "turn_by_turn"]),
  rounds: z.coerce.number().int().min(1).max(10),
  targetMinSec: z.coerce.number().min(1).max(10),
  targetMaxSec: z.coerce.number().min(2).max(15),
  exactPreset: z.enum(["1", "3", "5", "10", "surprise", "custom"]),
  customTargetSec: z.coerce.number().min(0.5).max(60),
  tolerance: z.enum(["dead_on", "tight", "normal", "forgiving"]),
  exactGoalPoints: z.coerce.number().int().min(3).max(25),
  dontGoOverMinSec: z.coerce.number().int().min(5).max(20),
  dontGoOverMaxSec: z.coerce.number().int().min(8).max(40),
  relayTargetSec: z.coerce.number().int().min(5).max(60),
  relayCoop: z.boolean(),
});

const STOPWATCH_META: GameMeta = {
  id: "stopwatch",
  name: "Stopwatch Challenge",
  description: "Stop a hidden clock right on the target time.",
  minPlayers: 1,
  maxPlayers: 12,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "A test of pure time perception. Start the hidden stopwatch, count in your head, and hit STOP right when you think you hit the mark.",
    steps: [
      "Pick a mode in the lobby (Target, Guess the Time, Free-form, Exact Time, Ladder, Bullseye, Don't Go Over, Knockout, or Relay).",
      "Press START (or Space / Enter) to begin the hidden ••.•• clock, then press STOP at the exact moment.",
      "Results stay secret until everyone finishes, then reveal together down to 0.01s.",
    ],
  },
  defaultSettings: {
    mode: "target",
    playStyle: "simultaneous",
    rounds: 3,
    targetMinSec: 2,
    targetMaxSec: 10,
    exactPreset: "5",
    customTargetSec: 5,
    tolerance: "normal",
    exactGoalPoints: 10,
    dontGoOverMinSec: 8,
    dontGoOverMaxSec: 25,
    relayTargetSec: 15,
    relayCoop: false,
  },
  settingsSchema: [
    {
      key: "mode",
      label: "Mode",
      type: "select",
      options: [
        { value: "target", label: "Target", description: "Stop the hidden clock as close as possible to the round's target seconds." },
        { value: "guess_the_time", label: "Guess the Time", description: "Watch the hidden run and type your closest estimate of the elapsed time." },
        { value: "free_form", label: "Free-form", description: "Casual timing rounds where players compete for precision and consistency." },
        { value: "exact_time", label: "Exact Time", description: "Aim for razor-sharp accuracy within a tight millisecond tolerance window." },
        { value: "ladder", label: "Ladder", description: "Targets climb higher each round; hit within the margin to advance." },
        { value: "bullseye", label: "Bullseye", description: "Score tiered points based on how close your stop is to the bullseye center." },
        { value: "dont_go_over", label: "Don't Go Over", description: "Get as close to the target as possible without exceeding it — going over busts!" },
        { value: "knockout", label: "Knockout", description: "The player furthest from the target each round is knocked out until one remains." },
        { value: "relay", label: "Relay", description: "Teammates chain consecutive stops to hit a combined total target time." },
      ],
    },
    {
      key: "playStyle",
      label: "Play Style",
      type: "select",
      options: [
        { value: "simultaneous", label: "Simultaneous", description: "All players start and stop their own hidden timer at the same time." },
        { value: "turn_by_turn", label: "Turn-by-Turn", description: "Players take turns one at a time while everyone watches." },
      ],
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
      key: "targetMinSec",
      label: "Min Target",
      type: "number",
      min: 1,
      max: 10,
      step: 1,
      unit: "s",
    },
    {
      key: "targetMaxSec",
      label: "Max Target",
      type: "number",
      min: 2,
      max: 15,
      step: 1,
      unit: "s",
    },
    {
      key: "exactPreset",
      label: "Exact Time Target",
      type: "select",
      options: [
        { value: "1", label: "1s" },
        { value: "3", label: "3s" },
        { value: "5", label: "5s" },
        { value: "10", label: "10s" },
        { value: "surprise", label: "Surprise" },
        { value: "custom", label: "Custom" },
      ],
    },
    {
      key: "customTargetSec",
      label: "Custom Exact Target",
      type: "number",
      min: 1,
      max: 60,
      step: 1,
      unit: "s",
    },
    {
      key: "tolerance",
      label: "Hit Tolerance",
      type: "select",
      options: [
        { value: "dead_on", label: "Dead-on (±0.00s)" },
        { value: "tight", label: "Tight (±0.05s)" },
        { value: "normal", label: "Normal (±0.10s)" },
        { value: "forgiving", label: "Forgiving (±0.25s)" },
      ],
    },
    {
      key: "exactGoalPoints",
      label: "Exact Time Goal",
      type: "number",
      min: 3,
      max: 25,
      step: 1,
      unit: "pts",
    },
    {
      key: "dontGoOverMinSec",
      label: "Don't Go Over Min",
      type: "number",
      min: 5,
      max: 20,
      step: 1,
      unit: "s",
    },
    {
      key: "dontGoOverMaxSec",
      label: "Don't Go Over Max",
      type: "number",
      min: 8,
      max: 40,
      step: 1,
      unit: "s",
    },
    {
      key: "relayTargetSec",
      label: "Relay Team Target",
      type: "number",
      min: 5,
      max: 60,
      step: 1,
      unit: "s",
    },
    {
      key: "relayCoop",
      label: "Relay Co-op (Single Team)",
      type: "boolean",
    },
  ],
};

function computeAttemptWindowSec(mode: StopwatchMode, targetSec: number): number {
  if (mode === "guess_the_time") return 60;
  if (mode === "dont_go_over") return 30;
  return Math.max(20, Math.ceil(targetSec + 10));
}

function getParticipantsForAttempt(state: StopwatchState): string[] {
  if (state.settings.mode === "knockout") return state.aliveIds;
  if (state.settings.mode === "guess_the_time" && state.runnerId) {
    return [state.runnerId];
  }
  return state.players.map((p) => p.id);
}

function buildRoundState(state: StopwatchState, now: number): StopwatchState {
  const { settings } = state;
  const mode = settings.mode;

  if (mode === "free_form") {
    return {
      ...state,
      phase: "FREE_FORM",
      phaseStartedAt: now,
      phaseDeadline: null,
      phaseTotalSec: 0,
    };
  }

  let targetSec = state.targetSec;
  const roundTargetsByPlayer: Record<string, number> = {};
  let dontGoOverLimitSec = state.dontGoOverLimitSec;
  let runnerId = state.runnerId;

  if (mode === "target" || mode === "bullseye" || mode === "knockout") {
    targetSec = pickRandomTarget(settings.targetMinSec, settings.targetMaxSec);
  } else if (mode === "exact_time") {
    targetSec = pickExactTarget(settings);
  } else if (mode === "ladder") {
    for (const p of state.players) {
      const idx = Math.min(LADDER_RUNGS.length - 1, state.rungs[p.id] ?? 0);
      roundTargetsByPlayer[p.id] = LADDER_RUNGS[idx];
    }
    targetSec = LADDER_RUNGS[0];
  } else if (mode === "dont_go_over") {
    dontGoOverLimitSec = Math.round(
      pickRandomTarget(settings.dontGoOverMinSec, settings.dontGoOverMaxSec)
    );
    targetSec = dontGoOverLimitSec;
  } else if (mode === "guess_the_time") {
    const idx = state.runnerIdx % state.players.length;
    runnerId = state.players[idx]?.id ?? state.players[0]?.id ?? null;
    targetSec = 60;
  } else if (mode === "relay") {
    targetSec = settings.relayTargetSec;
  }

  const participants =
    mode === "knockout"
      ? state.aliveIds
      : mode === "guess_the_time" && runnerId
      ? [runnerId]
      : mode === "relay"
      ? state.relayOrder
      : state.players.map((p) => p.id);

  return {
    ...state,
    phase: "ATTEMPT",
    phaseStartedAt: now,
    phaseTotalSec: 0,
    phaseDeadline: null,
    targetSec,
    roundTargetsByPlayer,
    turnOrder: participants,
    currentTurnIdx: mode === "exact_time" ? state.currentTurnIdx % Math.max(1, participants.length) : 0,
    startedAtByPlayer: {},
    submittedByPlayer: {},
    runnerId,
    runnerElapsedSec: null,
    guessesByPlayer: {},
    dontGoOverLimitSec,
    dontGoOverTotalSec: 0,
    dontGoOverTurns: [],
    dontGoOverOutcomeText: null,
    lastReveal: null,
  };
}

function resolveSimultaneousOrTurnEnd(state: StopwatchState, now: number): {
  state: StopwatchState;
  finished?: ReturnType<typeof buildStopwatchSummary>;
} {
  const mode = state.settings.mode;
  const participants = getParticipantsForAttempt(state);
  const attempts: StopwatchAttemptRecord[] = participants.map((pid) => {
    const existing = state.submittedByPlayer[pid];
    if (existing) return existing;
    const p = state.players.find((pl) => pl.id === pid);
    const tSec = mode === "ladder" ? (state.roundTargetsByPlayer[pid] ?? 0.5) : state.targetSec;
    return {
      playerId: pid,
      nickname: p?.nickname ?? "Player",
      elapsedSec: 0,
      targetSec: tSec,
      deltaSec: -tSec,
      absErrorSec: Number.POSITIVE_INFINITY,
      pointsAwarded: 0,
      hitLabel: "Timed Out",
      teamId: mode === "relay" ? state.relayTeams[pid] : undefined,
      timedOut: true,
    };
  });

  const nextScores = { ...state.scores };
  let winnerIds: string[] = [];
  let bestShotId: string | null = null;
  let title = "Round Reveal";
  let subtitle = "";

  if (mode === "target") {
    const valid = attempts.filter((a) => !a.timedOut);
    if (valid.length > 0) {
      const minErr = Math.min(...valid.map((a) => a.absErrorSec));
      winnerIds = valid.filter((a) => Math.abs(a.absErrorSec - minErr) <= 0.005).map((a) => a.playerId);
      bestShotId = winnerIds[0] ?? null;
      for (const wid of winnerIds) {
        nextScores[wid] = (nextScores[wid] ?? 0) + 1;
      }
      for (const a of attempts) {
        if (winnerIds.includes(a.playerId)) {
          a.pointsAwarded = 1;
          a.hitLabel = a.absErrorSec <= 0.01 ? "Dead On!" : "Closest (+1)";
        }
      }
      const winnerNames = attempts
        .filter((a) => winnerIds.includes(a.playerId))
        .map((a) => a.nickname)
        .join(", ");
      title = `${winnerNames} won the round!`;
      subtitle = `Target was ${state.targetSec.toFixed(2)}s`;
    } else {
      title = "No valid stops";
      subtitle = `Target was ${state.targetSec.toFixed(2)}s`;
    }
  } else if (mode === "bullseye") {
    const valid = attempts.filter((a) => !a.timedOut);
    for (const a of attempts) {
      if (a.timedOut) continue;
      const scored = scoreBullseyeAttempt(a.absErrorSec, state.targetSec);
      a.pointsAwarded = scored.points;
      a.hitLabel = scored.label;
      nextScores[a.playerId] = (nextScores[a.playerId] ?? 0) + scored.points;
    }
    if (valid.length > 0) {
      const minErr = Math.min(...valid.map((a) => a.absErrorSec));
      const best = valid.find((a) => Math.abs(a.absErrorSec - minErr) <= 0.005);
      bestShotId = best?.playerId ?? null;
      winnerIds = valid.filter((a) => a.pointsAwarded > 0).map((a) => a.playerId);
      title = best ? `Best Shot: ${best.nickname} (±${best.absErrorSec.toFixed(2)}s)` : "Round Complete";
    } else {
      title = "Round Complete";
    }
    subtitle = `Bullseye Target: ${state.targetSec.toFixed(2)}s`;
  } else if (mode === "ladder") {
    const nextRungs = { ...state.rungs };
    const winners: StopwatchAttemptRecord[] = [];
    for (const a of attempts) {
      if (a.timedOut) continue;
      const hit = isWithinTolerance(a.absErrorSec, state.settings.tolerance);
      if (hit) {
        const cur = nextRungs[a.playerId] ?? 0;
        nextRungs[a.playerId] = cur + 1;
        nextScores[a.playerId] = (nextScores[a.playerId] ?? 0) + 1;
        a.pointsAwarded = 1;
        a.hitLabel = a.absErrorSec <= 0.01 ? "Dead on!" : "Close enough!";
        if (nextRungs[a.playerId] >= LADDER_RUNGS.length) {
          winners.push(a);
        }
      } else {
        a.hitLabel = "Missed";
      }
    }

    const updatedState: StopwatchState = {
      ...state,
      rungs: nextRungs,
      scores: nextScores,
      phase: "REVEAL",
      phaseDeadline: null,
      phaseTotalSec: 0,
      lastReveal: {
        title:
          winners.length > 0
            ? `${winners.map((w) => w.nickname).join(", ")} cleared the Ladder!`
            : "Ladder Check",
        subtitle: "Hit all 3 rungs (0.5s → 1.0s → 2.0s) to win.",
        attempts,
        winnerIds: winners.map((w) => w.playerId),
        bestShotId:
          winners.sort((x, y) => x.absErrorSec - y.absErrorSec)[0]?.playerId ?? null,
      },
    };

    if (winners.length > 0) {
      // Bonus +5 to the most accurate clearer
      const topClearer = [...winners].sort((x, y) => x.absErrorSec - y.absErrorSec)[0];
      updatedState.scores[topClearer.playerId] =
        (updatedState.scores[topClearer.playerId] ?? 0) + 5;
      return {
        state: updatedState,
        finished: buildStopwatchSummary(
          updatedState,
          `${topClearer.nickname} conquered all 3 Ladder rungs!`
        ),
      };
    }

    return { state: updatedState };
  } else if (mode === "knockout") {
    if (state.players.length === 1) {
      const solo = attempts[0];
      const survived = !solo.timedOut && solo.absErrorSec <= 1.0;
      if (survived) {
        nextScores[solo.playerId] = (nextScores[solo.playerId] ?? 0) + 1;
        solo.pointsAwarded = 1;
        solo.hitLabel = "Survived!";
      } else {
        solo.hitLabel = "Knocked Out!";
      }
      const nextState: StopwatchState = {
        ...state,
        scores: nextScores,
        phase: "REVEAL",
        phaseDeadline: null,
        phaseTotalSec: 0,
        lastReveal: {
          title: survived ? "Survived the Target!" : "Knocked Out!",
          subtitle: `Target: ${state.targetSec.toFixed(2)}s`,
          attempts,
          winnerIds: survived ? [solo.playerId] : [],
          bestShotId: survived ? solo.playerId : null,
        },
      };
      if (!survived || state.round >= state.totalRounds) {
        return { state: nextState, finished: buildStopwatchSummary(nextState) };
      }
      return { state: nextState };
    }

    const maxErr = Math.max(...attempts.map((a) => a.absErrorSec));
    const furthest = attempts.filter((a) =>
      maxErr === Number.POSITIVE_INFINITY
        ? a.absErrorSec === Number.POSITIVE_INFINITY
        : Math.abs(a.absErrorSec - maxErr) <= 0.005
    );

    // Spec: if ties would remove everyone, rerun without elimination
    const toEliminate = furthest.length >= attempts.length ? [] : furthest.map((a) => a.playerId);
    const elimSet = new Set(toEliminate);
    const nextAlive = state.aliveIds.filter((id) => !elimSet.has(id));
    const nextElimOrder = [...state.eliminationOrder, ...toEliminate];

    for (const a of attempts) {
      if (elimSet.has(a.playerId)) {
        a.hitLabel = "Eliminated";
      } else {
        a.pointsAwarded = 1;
        nextScores[a.playerId] = (nextScores[a.playerId] ?? 0) + 1;
        a.hitLabel = toEliminate.length === 0 ? "Tie — Rerun" : "Safe (+1)";
      }
    }

    const elimNames = attempts
      .filter((a) => elimSet.has(a.playerId))
      .map((a) => a.nickname)
      .join(", ");

    const nextState: StopwatchState = {
      ...state,
      aliveIds: nextAlive,
      eliminationOrder: nextElimOrder,
      scores: nextScores,
      phase: "REVEAL",
      phaseDeadline: null,
      phaseTotalSec: 0,
      lastReveal: {
        title:
          toEliminate.length === 0
            ? "Tie for furthest — nobody eliminated!"
            : `${elimNames} eliminated!`,
        subtitle: `Target: ${state.targetSec.toFixed(2)}s · ${nextAlive.length} player${nextAlive.length === 1 ? "" : "s"} left`,
        attempts,
        winnerIds: nextAlive,
        bestShotId:
          attempts
            .filter((a) => !a.timedOut)
            .sort((x, y) => x.absErrorSec - y.absErrorSec)[0]?.playerId ?? null,
      },
    };

    if (nextAlive.length <= 1) {
      const winner = state.players.find((p) => p.id === nextAlive[0]);
      if (winner) {
        nextState.scores[winner.id] = (nextState.scores[winner.id] ?? 0) + 5;
      }
      return {
        state: nextState,
        finished: buildStopwatchSummary(
          nextState,
          winner ? `${winner.nickname} survived Knockout!` : "Knockout complete!"
        ),
      };
    }

    return { state: nextState };
  } else if (mode === "relay") {
    const teamA = attempts.filter((a) => a.teamId === "A");
    const teamB = attempts.filter((a) => a.teamId === "B");
    const sumA = toCentisec(teamA.reduce((acc, a) => acc + a.elapsedSec * 1000, 0));
    const sumB = toCentisec(teamB.reduce((acc, a) => acc + a.elapsedSec * 1000, 0));
    const target = state.settings.relayTargetSec;
    const errA = Math.abs(sumA - target);
    const errB = teamB.length > 0 ? Math.abs(sumB - target) : Number.POSITIVE_INFINITY;

    if (teamB.length === 0) {
      // Co-op mode: score accuracy against agreed team target
      const pctErr = errA / Math.max(1, target);
      const pts = pctErr <= 0.05 ? 5 : pctErr <= 0.15 ? 3 : 1;
      for (const a of teamA) {
        a.pointsAwarded = pts;
        nextScores[a.playerId] = (nextScores[a.playerId] ?? 0) + pts;
        a.hitLabel = `+${pts} Co-op`;
      }
      winnerIds = teamA.map((a) => a.playerId);
      title = `Co-op Total: ${sumA.toFixed(2)}s vs ${target.toFixed(2)}s target`;
      subtitle = `Off by ±${errA.toFixed(2)}s · Earned +${pts} pts each`;
    } else {
      const aWins = errA <= errB;
      const winningTeam = aWins ? teamA : teamB;
      winnerIds = winningTeam.map((a) => a.playerId);
      for (const a of winningTeam) {
        a.pointsAwarded = 3;
        nextScores[a.playerId] = (nextScores[a.playerId] ?? 0) + 3;
        a.hitLabel = "Winning Team (+3)";
      }
      title = aWins
        ? `Team A wins! (${sumA.toFixed(2)}s vs Team B ${sumB.toFixed(2)}s)`
        : `Team B wins! (${sumB.toFixed(2)}s vs Team A ${sumA.toFixed(2)}s)`;
      subtitle = `Agreed Relay Target: ${target.toFixed(2)}s`;
    }
  }

  return {
    state: {
      ...state,
      scores: nextScores,
      phase: "REVEAL",
      phaseDeadline: null,
      phaseTotalSec: 0,
      lastReveal: {
        title,
        subtitle,
        attempts,
        winnerIds,
        bestShotId,
      },
    },
  };
}

function resolveGuessTheTime(state: StopwatchState, now: number): StopwatchState {
  const realSec = state.runnerElapsedSec ?? 0;
  const runner = state.players.find((p) => p.id === state.runnerId);
  const guessers =
    state.players.length === 1
      ? state.players
      : state.players.filter((p) => p.id !== state.runnerId);

  const nextScores = { ...state.scores };
  const attempts: StopwatchAttemptRecord[] = guessers.map((p) => {
    const guessed = state.guessesByPlayer[p.id];
    if (guessed === undefined) {
      return {
        playerId: p.id,
        nickname: p.nickname,
        elapsedSec: 0,
        targetSec: realSec,
        deltaSec: -realSec,
        absErrorSec: Number.POSITIVE_INFINITY,
        pointsAwarded: 0,
        hitLabel: "No guess",
        timedOut: true,
      };
    }
    const delta = toCentisec((guessed - realSec) * 1000);
    return {
      playerId: p.id,
      nickname: p.nickname,
      elapsedSec: guessed,
      targetSec: realSec,
      deltaSec: delta,
      absErrorSec: Math.abs(delta),
      pointsAwarded: 0,
      hitLabel: "Guess",
    };
  });

  const valid = attempts.filter((a) => !a.timedOut);
  let winnerIds: string[] = [];
  let nobodyWithin10Pct = true;

  if (valid.length > 0) {
    const minErr = Math.min(...valid.map((a) => a.absErrorSec));
    winnerIds = valid.filter((a) => Math.abs(a.absErrorSec - minErr) <= 0.005).map((a) => a.playerId);
    for (const wid of winnerIds) {
      nextScores[wid] = (nextScores[wid] ?? 0) + 1;
    }
    for (const a of attempts) {
      if (winnerIds.includes(a.playerId)) {
        a.pointsAwarded = 1;
        a.hitLabel = "Closest Guess (+1)";
      }
      if (realSec > 0 && a.absErrorSec <= realSec * 0.1 + 0.01) {
        nobodyWithin10Pct = false;
      }
    }
  }

  if (state.players.length > 1 && nobodyWithin10Pct && runner) {
    nextScores[runner.id] = (nextScores[runner.id] ?? 0) + 1;
    winnerIds.push(runner.id);
  }

  return {
    ...state,
    scores: nextScores,
    phase: "REVEAL",
    phaseStartedAt: now,
    phaseDeadline: null,
    phaseTotalSec: 0,
    lastReveal: {
      title: `${runner?.nickname ?? "Runner"}'s clock stopped at ${realSec.toFixed(2)}s`,
      subtitle:
        state.players.length > 1 && nobodyWithin10Pct
          ? `Nobody landed within 10%! ${runner?.nickname ?? "Runner"} also scores +1.`
          : `Closest guess wins +1 point.`,
      attempts,
      winnerIds,
      bestShotId: winnerIds[0] ?? null,
    },
  };
}

export const stopwatchServerModule: ServerGameModule<StopwatchState, StopwatchSettings> = {
  meta: STOPWATCH_META,
  settingsSchema: stopwatchSettingsSchema,
  defaultSettings: STOPWATCH_META.defaultSettings as unknown as StopwatchSettings,

  initGame(players, rawSettings, now) {
    const settings: StopwatchSettings = {
      ...this.defaultSettings,
      ...rawSettings,
      rounds: Number(rawSettings.rounds ?? this.defaultSettings.rounds),
      targetMinSec: Number(rawSettings.targetMinSec ?? this.defaultSettings.targetMinSec),
      targetMaxSec: Number(rawSettings.targetMaxSec ?? this.defaultSettings.targetMaxSec),
      customTargetSec: Number(rawSettings.customTargetSec ?? this.defaultSettings.customTargetSec),
      exactGoalPoints: Number(rawSettings.exactGoalPoints ?? this.defaultSettings.exactGoalPoints),
      dontGoOverMinSec: Number(rawSettings.dontGoOverMinSec ?? this.defaultSettings.dontGoOverMinSec),
      dontGoOverMaxSec: Number(rawSettings.dontGoOverMaxSec ?? this.defaultSettings.dontGoOverMaxSec),
      relayTargetSec: Number(rawSettings.relayTargetSec ?? this.defaultSettings.relayTargetSec),
    };

    const relayTeams: Record<string, "A" | "B"> = {};
    const teamAList: string[] = [];
    const teamBList: string[] = [];

    if (settings.relayCoop || players.length < 4) {
      for (const p of players) {
        relayTeams[p.id] = "A";
        teamAList.push(p.id);
      }
    } else {
      players.forEach((p, idx) => {
        const team = idx % 2 === 0 ? "A" : "B";
        relayTeams[p.id] = team;
        if (team === "A") teamAList.push(p.id);
        else teamBList.push(p.id);
      });
    }

    const zeroMap = Object.fromEntries(players.map((p) => [p.id, 0]));
    const baseState: StopwatchState = {
      settings,
      players,
      phase: "ATTEMPT",
      round: 1,
      totalRounds: settings.rounds,
      phaseStartedAt: now,
      phaseDeadline: null,
      phaseTotalSec: 0,
      targetSec: 5,
      roundTargetsByPlayer: {},
      rungs: { ...zeroMap },
      exactPot: 1,
      aliveIds: players.map((p) => p.id),
      eliminationOrder: [],
      turnOrder: players.map((p) => p.id),
      currentTurnIdx: 0,
      startedAtByPlayer: {},
      submittedByPlayer: {},
      runnerIdx: 0,
      runnerId: players[0]?.id ?? null,
      runnerElapsedSec: null,
      guessesByPlayer: {},
      dontGoOverLimitSec: 15,
      dontGoOverTotalSec: 0,
      dontGoOverTurns: [],
      dontGoOverOutcomeText: null,
      freeFormRunning: false,
      freeFormStartedAt: null,
      freeFormAccumulatedMs: 0,
      freeFormStartedByName: null,
      freeFormHidden: false,
      freeFormSegments: [],
      relayTeams,
      relayOrder: [...teamAList, ...teamBList],
      scores: { ...zeroMap },
      lastReveal: null,
      roundHistory: [],
      totalAbsErrorSec: { ...zeroMap },
      attemptCount: { ...zeroMap },
      deadOnCount: { ...zeroMap },
      closestAttempt: null,
    };

    return buildRoundState(baseState, now);
  },

  handleEvent(state, playerId, eventType, payload, now) {
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return { state, changed: false, error: "Spectators cannot act." };

    if (state.settings.mode === "free_form" && state.phase === "FREE_FORM") {
      if (eventType === "free_toggle") {
        if (!state.freeFormRunning) {
          return {
            state: {
              ...state,
              freeFormRunning: true,
              freeFormStartedAt: now,
              freeFormStartedByName: player.nickname,
            },
            changed: true,
          };
        }
        const segMs = Math.max(0, now - (state.freeFormStartedAt ?? now));
        const nextAcc = state.freeFormAccumulatedMs + segMs;
        const seg = {
          id: `${now}-${state.freeFormSegments.length + 1}`,
          playerId,
          nickname: player.nickname,
          action: "stop" as const,
          durationSec: toCentisec(segMs),
          totalSec: toCentisec(nextAcc),
          timestamp: now,
        };
        return {
          state: {
            ...state,
            freeFormRunning: false,
            freeFormStartedAt: null,
            freeFormAccumulatedMs: nextAcc,
            freeFormStartedByName: null,
            freeFormSegments: [seg, ...state.freeFormSegments].slice(0, 30),
          },
          changed: true,
        };
      }

      if (eventType === "free_reset") {
        if (!player.isHost) return { state, changed: false, error: "Only host can reset." };
        return {
          state: {
            ...state,
            freeFormRunning: false,
            freeFormStartedAt: null,
            freeFormAccumulatedMs: 0,
            freeFormStartedByName: null,
            freeFormSegments: [],
          },
          changed: true,
        };
      }

      if (eventType === "free_toggle_hide") {
        return {
          state: { ...state, freeFormHidden: !state.freeFormHidden },
          changed: true,
        };
      }

      if (eventType === "free_end") {
        if (!player.isHost) return { state, changed: false, error: "Only host can finish." };
        return {
          state,
          changed: true,
          finished: buildStopwatchSummary(state, "Free-form Stopwatch session complete."),
        };
      }

      return { state, changed: false };
    }

    if (eventType === "start_clock") {
      if (state.phase !== "ATTEMPT") return { state, changed: false };
      const turnBased = isTurnBasedMode(state.settings);
      if (turnBased && state.turnOrder[state.currentTurnIdx] !== playerId) {
        return { state, changed: false, error: "Wait for your turn." };
      }
      if (state.settings.mode === "knockout" && !state.aliveIds.includes(playerId)) {
        return { state, changed: false, error: "Eliminated players are spectating." };
      }
      if (state.submittedByPlayer[playerId] || state.startedAtByPlayer[playerId]) {
        return { state, changed: false };
      }
      return {
        state: {
          ...state,
          startedAtByPlayer: { ...state.startedAtByPlayer, [playerId]: now },
        },
        changed: true,
      };
    }

    if (eventType === "stop_clock") {
      if (state.phase !== "ATTEMPT") return { state, changed: false };
      const turnBased = isTurnBasedMode(state.settings);
      if (turnBased && state.turnOrder[state.currentTurnIdx] !== playerId) {
        return { state, changed: false, error: "Not your turn." };
      }
      if (state.submittedByPlayer[playerId]) return { state, changed: false };

      const startedAt = state.startedAtByPlayer[playerId] ?? state.phaseStartedAt;
      const serverWindowMs = Math.max(0, now - startedAt);
      const claimedMs = Number((payload as { elapsedMs?: number })?.elapsedMs ?? serverWindowMs);
      const clamped = clampElapsedMs(claimedMs, serverWindowMs);
      if (!clamped.ok) {
        return { state, changed: false, error: clamped.error };
      }

      const finalMs =
        state.settings.mode === "guess_the_time"
          ? Math.min(60_000, clamped.ms)
          : clamped.ms;

      if (state.settings.mode === "dont_go_over" && finalMs < 200) {
        return {
          state,
          changed: false,
          error: "Hold at least 0.20s before stopping!",
        };
      }

      const elapsedSec = toCentisec(finalMs);

      if (state.settings.mode === "guess_the_time") {
        return {
          state: {
            ...state,
            phase: "GUESS_INPUT",
            runnerElapsedSec: elapsedSec,
            guessesByPlayer: {},
            phaseStartedAt: now,
            phaseTotalSec: 20,
            phaseDeadline: now + 20_000,
          },
          changed: true,
        };
      }

      if (state.settings.mode === "dont_go_over") {
        const nextTotal = toCentisec((state.dontGoOverTotalSec * 1000) + finalMs);
        const busted = nextTotal > state.dontGoOverLimitSec + 1e-6;
        const exactHit = !busted && Math.abs(state.dontGoOverLimitSec - nextTotal) <= 0.01 + 1e-6;

        const turnLog: DontGoOverTurn = {
          playerId,
          nickname: player.nickname,
          addedSec: elapsedSec,
          cumulativeSec: nextTotal,
          busted,
          exactHit,
        };
        const nextTurns = [...state.dontGoOverTurns, turnLog];

        if (busted || exactHit) {
          const nextScores = { ...state.scores };
          const winnerIds: string[] = [];
          if (exactHit) {
            nextScores[playerId] = (nextScores[playerId] ?? 0) + 3;
            winnerIds.push(playerId);
          } else {
            for (const p of state.players) {
              if (p.id !== playerId) {
                nextScores[p.id] = (nextScores[p.id] ?? 0) + 1;
                winnerIds.push(p.id);
              }
            }
          }

          const attempts: StopwatchAttemptRecord[] = nextTurns.map((t) => ({
            playerId: t.playerId,
            nickname: t.nickname,
            elapsedSec: t.addedSec,
            targetSec: state.dontGoOverLimitSec,
            deltaSec: toCentisec((t.cumulativeSec - state.dontGoOverLimitSec) * 1000),
            absErrorSec: Math.abs(t.cumulativeSec - state.dontGoOverLimitSec),
            pointsAwarded: winnerIds.includes(t.playerId) ? (exactHit ? 3 : 1) : 0,
            hitLabel: t.busted ? "BUST!" : t.exactHit ? "EXACT HIT (+3)" : `Total ${t.cumulativeSec.toFixed(2)}s`,
          }));

          return {
            state: {
              ...state,
              dontGoOverTotalSec: nextTotal,
              dontGoOverTurns: nextTurns,
              dontGoOverOutcomeText: exactHit
                ? `${player.nickname} nailed ${state.dontGoOverLimitSec.toFixed(2)}s exactly!`
                : `${player.nickname} busted at ${nextTotal.toFixed(2)}s (limit ${state.dontGoOverLimitSec.toFixed(2)}s)!`,
              scores: nextScores,
              phase: "REVEAL",
              phaseDeadline: null,
              phaseTotalSec: 0,
              lastReveal: {
                title: exactHit
                  ? `Exact Hit! ${player.nickname} +3`
                  : `${player.nickname} Busted!`,
                subtitle: `Cumulative total reached ${nextTotal.toFixed(2)}s vs ${state.dontGoOverLimitSec.toFixed(2)}s limit`,
                attempts,
                winnerIds,
                bestShotId: exactHit ? playerId : null,
              },
            },
            changed: true,
          };
        }

        const nextIdx = (state.currentTurnIdx + 1) % state.turnOrder.length;
        const nextStarted = { ...state.startedAtByPlayer };
        delete nextStarted[playerId];
        return {
          state: {
            ...state,
            dontGoOverTotalSec: nextTotal,
            dontGoOverTurns: nextTurns,
            currentTurnIdx: nextIdx,
            startedAtByPlayer: nextStarted,
            phaseStartedAt: now,
            phaseTotalSec: 30,
            phaseDeadline: now + 30_000,
          },
          changed: true,
        };
      }

      if (state.settings.mode === "exact_time") {
        const deltaSec = toCentisec((elapsedSec - state.targetSec) * 1000);
        const absErrorSec = Math.abs(deltaSec);
        const hit = isWithinTolerance(absErrorSec, state.settings.tolerance);
        const nextScores = { ...state.scores };
        let nextPot = state.exactPot;
        let pts = 0;

        if (hit) {
          pts = state.exactPot;
          nextScores[playerId] = (nextScores[playerId] ?? 0) + pts;
          nextPot = 1;
        } else {
          nextPot = state.exactPot + 1;
        }

        const rec: StopwatchAttemptRecord = {
          playerId,
          nickname: player.nickname,
          elapsedSec,
          targetSec: state.targetSec,
          deltaSec,
          absErrorSec,
          pointsAwarded: pts,
          hitLabel: hit ? `HIT! +${pts} pot` : `Missed (+1 to pot → ${nextPot})`,
        };
        const stats = trackAttemptStats(state, rec);
        const nextState: StopwatchState = {
          ...state,
          ...stats,
          scores: nextScores,
          exactPot: nextPot,
          currentTurnIdx: (state.currentTurnIdx + 1) % state.turnOrder.length,
          phase: "REVEAL",
          phaseDeadline: null,
          phaseTotalSec: 0,
          lastReveal: {
            title: hit
              ? `${player.nickname} hit ${state.targetSec.toFixed(2)}s and won ${pts} pts!`
              : `${player.nickname} missed (${elapsedSec.toFixed(2)}s) — Pot is now ${nextPot}`,
            subtitle: `Goal: ${state.settings.exactGoalPoints} points`,
            attempts: [rec],
            winnerIds: hit ? [playerId] : [],
            bestShotId: hit ? playerId : null,
          },
        };

        if ((nextScores[playerId] ?? 0) >= state.settings.exactGoalPoints) {
          return {
            state: nextState,
            changed: true,
            finished: buildStopwatchSummary(
              nextState,
              `${player.nickname} reached ${state.settings.exactGoalPoints} points!`
            ),
          };
        }

        return { state: nextState, changed: true };
      }

      // Target / Bullseye / Ladder / Knockout / Relay
      const targetForPlayer =
        state.settings.mode === "ladder"
          ? (state.roundTargetsByPlayer[playerId] ?? 0.5)
          : state.targetSec;
      const deltaSec = toCentisec((elapsedSec - targetForPlayer) * 1000);
      const absErrorSec = Math.abs(deltaSec);

      const rec: StopwatchAttemptRecord = {
        playerId,
        nickname: player.nickname,
        elapsedSec,
        targetSec: targetForPlayer,
        deltaSec,
        absErrorSec,
        pointsAwarded: 0,
        teamId: state.settings.mode === "relay" ? state.relayTeams[playerId] : undefined,
      };

      const stats = trackAttemptStats(state, rec);
      const nextSubmitted = { ...state.submittedByPlayer, [playerId]: rec };
      const updated: StopwatchState = {
        ...state,
        ...stats,
        submittedByPlayer: nextSubmitted,
      };

      const participants = getParticipantsForAttempt(updated);
      if (turnBased) {
        if (updated.currentTurnIdx + 1 < participants.length) {
          return {
            state: {
              ...updated,
              currentTurnIdx: updated.currentTurnIdx + 1,
              phaseStartedAt: now,
              phaseTotalSec: 0,
              phaseDeadline: null,
            },
            changed: true,
          };
        }
        const resolved = resolveSimultaneousOrTurnEnd(updated, now);
        return { state: resolved.state, changed: true, finished: resolved.finished };
      }

      // Simultaneous: check if all connected participants submitted
      const connectedParticipants = participants.filter((pid) =>
        updated.players.find((p) => p.id === pid)?.connected
      );
      if (connectedParticipants.every((pid) => Boolean(nextSubmitted[pid]))) {
        const resolved = resolveSimultaneousOrTurnEnd(updated, now);
        return { state: resolved.state, changed: true, finished: resolved.finished };
      }

      return { state: updated, changed: true };
    }

    if (eventType === "submit_guess") {
      if (state.phase !== "GUESS_INPUT") return { state, changed: false };
      if (state.players.length > 1 && playerId === state.runnerId) {
        return { state, changed: false, error: "Runner waits while others guess." };
      }
      const guessVal = Number((payload as { guessSec?: number })?.guessSec);
      if (!Number.isFinite(guessVal) || guessVal < 0 || guessVal > 60) {
        return { state, changed: false, error: "Enter a time between 0 and 60 seconds." };
      }
      const nextGuesses = {
        ...state.guessesByPlayer,
        [playerId]: Math.round(guessVal * 100) / 100,
      };
      const updated = { ...state, guessesByPlayer: nextGuesses };
      const guessers =
        state.players.length === 1
          ? state.players.map((p) => p.id)
          : state.players
              .filter((p) => p.id !== state.runnerId && p.connected)
              .map((p) => p.id);

      if (guessers.every((id) => nextGuesses[id] !== undefined)) {
        return { state: resolveGuessTheTime(updated, now), changed: true };
      }
      return { state: updated, changed: true };
    }

    if (eventType === "next_round") {
      if (state.phase !== "REVEAL") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can continue." };

      const finiteModes: StopwatchMode[] = [
        "target",
        "guess_the_time",
        "bullseye",
        "dont_go_over",
        "relay",
      ];
      if (
        (finiteModes.includes(state.settings.mode) ||
          (state.settings.mode === "knockout" && state.players.length === 1)) &&
        state.round >= state.totalRounds
      ) {
        return { state, changed: true, finished: buildStopwatchSummary(state) };
      }

      if (state.settings.mode === "exact_time" && state.players.length === 1 && state.round >= state.totalRounds) {
        return { state, changed: true, finished: buildStopwatchSummary(state) };
      }

      const nextRound =
        state.settings.mode === "knockout" &&
        state.lastReveal?.title.includes("nobody eliminated")
          ? state.round
          : state.round + 1;

      const nextRoundHistory = state.lastReveal
        ? [
            ...state.roundHistory,
            {
              round: state.round,
              title: state.lastReveal.title,
              subtitle: state.lastReveal.subtitle,
              attempts: state.lastReveal.attempts,
            },
          ]
        : state.roundHistory;

      const nextState: StopwatchState = {
        ...state,
        roundHistory: nextRoundHistory,
        round: nextRound,
        runnerIdx: state.runnerIdx + 1,
      };
      return { state: buildRoundState(nextState, now), changed: true };
    }

    return { state, changed: false, error: "Unsupported action." };
  },

  onTick(state, now) {
    if (!state.phaseDeadline || now < state.phaseDeadline) {
      return { state, changed: false };
    }

    if (state.phase === "GUESS_INPUT") {
      return { state: resolveGuessTheTime(state, now), changed: true };
    }

    if (state.phase === "ATTEMPT") {
      if (state.settings.mode === "guess_the_time") {
        const started = state.startedAtByPlayer[state.runnerId ?? ""] ?? state.phaseStartedAt;
        const sec = toCentisec(Math.min(60_000, now - started));
        return {
          state: {
            ...state,
            phase: "GUESS_INPUT",
            runnerElapsedSec: state.startedAtByPlayer[state.runnerId ?? ""] ? sec : 0,
            guessesByPlayer: {},
            phaseStartedAt: now,
            phaseTotalSec: 20,
            phaseDeadline: now + 20_000,
          },
          changed: true,
        };
      }

      if (isTurnBasedMode(state.settings)) {
        const curPid = state.turnOrder[state.currentTurnIdx];
        const curPlayer = state.players.find((p) => p.id === curPid);
        const rec: StopwatchAttemptRecord = {
          playerId: curPid,
          nickname: curPlayer?.nickname ?? "Player",
          elapsedSec: 0,
          targetSec: state.targetSec,
          deltaSec: -state.targetSec,
          absErrorSec: Number.POSITIVE_INFINITY,
          pointsAwarded: 0,
          hitLabel: "Timed Out",
          timedOut: true,
        };
        const updated: StopwatchState = {
          ...state,
          submittedByPlayer: { ...state.submittedByPlayer, [curPid]: rec },
        };
        if (state.settings.mode === "exact_time" || state.settings.mode === "dont_go_over") {
          return {
            state: {
              ...updated,
              currentTurnIdx: (state.currentTurnIdx + 1) % state.turnOrder.length,
              phase: "REVEAL",
              phaseDeadline: null,
              phaseTotalSec: 0,
              lastReveal: {
                title: `${curPlayer?.nickname ?? "Player"} timed out!`,
                subtitle: "Turn passed.",
                attempts: [rec],
                winnerIds: [],
                bestShotId: null,
              },
            },
            changed: true,
          };
        }
        if (updated.currentTurnIdx + 1 < state.turnOrder.length) {
          return {
            state: {
              ...updated,
              currentTurnIdx: updated.currentTurnIdx + 1,
              phaseStartedAt: now,
              phaseTotalSec: 0,
              phaseDeadline: null,
            },
            changed: true,
          };
        }
        const resolved = resolveSimultaneousOrTurnEnd(updated, now);
        return { state: resolved.state, changed: true, finished: resolved.finished };
      }

      const resolved = resolveSimultaneousOrTurnEnd(state, now);
      return { state: resolved.state, changed: true, finished: resolved.finished };
    }

    return { state, changed: false };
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

  viewFor(state, playerId) {
    const isReveal = state.phase === "REVEAL";
    const myTargetSec =
      state.settings.mode === "ladder"
        ? (state.roundTargetsByPlayer[playerId] ?? 0.5)
        : state.targetSec;

    const mySubmitted = state.submittedByPlayer[playerId] ?? null;
    const isRunning =
      Boolean(state.startedAtByPlayer[playerId]) && !mySubmitted;

    return {
      mode: state.settings.mode,
      modeLabel: MODE_LABELS[state.settings.mode],
      playStyle: state.settings.playStyle,
      isTurnBased: isTurnBasedMode(state.settings),
      tolerance: state.settings.tolerance,
      phase: state.phase,
      round: state.round,
      totalRounds: state.totalRounds,
      phaseDeadline: state.phaseDeadline,
      phaseTotalSec: state.phaseTotalSec,

      targetSec: state.settings.mode === "guess_the_time" ? null : myTargetSec,
      activePlayerId: isTurnBasedMode(state.settings)
        ? state.turnOrder[state.currentTurnIdx] ?? null
        : null,
      runningIds: Object.keys(state.startedAtByPlayer).filter(
        (id) => !state.submittedByPlayer[id]
      ),
      submittedIds: Object.keys(state.submittedByPlayer),
      isMyClockRunning: isRunning,
      myAttempt: mySubmitted,

      // Mode specifics (strict privacy: NEVER expose hidden runner time or dontGoOver running total before REVEAL)
      rungs: state.rungs,
      exactPot: state.exactPot,
      exactGoalPoints: state.settings.exactGoalPoints,
      aliveIds: state.aliveIds,
      runnerId: state.runnerId,
      runnerElapsedSec: isReveal ? state.runnerElapsedSec : null,
      myGuess: state.guessesByPlayer[playerId] ?? null,
      guessedIds: Object.keys(state.guessesByPlayer),

      dontGoOverLimitSec: state.dontGoOverLimitSec,
      dontGoOverTurnCount: state.dontGoOverTurns.length,
      dontGoOverActiveStartedAt:
        state.settings.mode === "dont_go_over" && state.phase === "ATTEMPT"
          ? (() => {
              const activeId = state.turnOrder[state.currentTurnIdx];
              return activeId && !state.submittedByPlayer[activeId]
                ? (state.startedAtByPlayer[activeId] ?? null)
                : null;
            })()
          : null,
      dontGoOverTotalSec:
        state.settings.mode === "dont_go_over" ? state.dontGoOverTotalSec : null,
      dontGoOverTurns:
        state.settings.mode === "dont_go_over" ? state.dontGoOverTurns : [],
      dontGoOverOutcomeText: isReveal ? state.dontGoOverOutcomeText : null,

      freeFormRunning: state.freeFormRunning,
      freeFormStartedAt: state.freeFormHidden ? null : state.freeFormStartedAt,
      freeFormAccumulatedMs: state.freeFormHidden ? null : state.freeFormAccumulatedMs,
      freeFormStartedByName: state.freeFormStartedByName,
      freeFormHidden: state.freeFormHidden,
      freeFormSegments: state.freeFormHidden ? [] : state.freeFormSegments,

      relayTeams: state.relayTeams,
      relayTargetSec: state.settings.relayTargetSec,
      relayCoop: state.settings.relayCoop,

      scores: state.scores,
      reveal: isReveal ? state.lastReveal : null,
    };
  },
};
