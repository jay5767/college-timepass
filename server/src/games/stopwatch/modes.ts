import type {
  AwardEntry,
  GameRankingEntry,
  GameResultSummary,
} from "@ctp/shared";
import type {
  StopwatchAttemptRecord,
  StopwatchMode,
  StopwatchSettings,
  StopwatchState,
  StopwatchTolerance,
} from "./types.js";

export const LADDER_RUNGS = [0.5, 1.0, 2.0] as const;

export const TOLERANCE_VALUES: Record<StopwatchTolerance, number> = {
  dead_on: 0.009, // +/- 0.00s at 0.01s resolution
  tight: 0.05,
  normal: 0.1,
  forgiving: 0.25,
};

export const MODE_LABELS: Record<StopwatchMode, string> = {
  target: "Target",
  guess_the_time: "Guess the Time",
  free_form: "Free-form",
  exact_time: "Exact Time",
  ladder: "Ladder",
  bullseye: "Bullseye",
  dont_go_over: "Don't Go Over",
  knockout: "Knockout",
  relay: "Relay",
};

/** Rounds milliseconds cleanly to 0.01s resolution. */
export function toCentisec(ms: number): number {
  return Math.round(ms / 10) / 100;
}

/** Clamps and validates a client-reported elapsed time against the server clock window (+800ms tolerance for network RTT). */
export function clampElapsedMs(
  claimedMs: number,
  serverWindowMs: number
): { ok: true; ms: number } | { ok: false; error: string } {
  if (!Number.isFinite(claimedMs) || claimedMs < 0) {
    return { ok: false, error: "Invalid elapsed time." };
  }
  const safeWindow = Math.max(0, serverWindowMs);
  if (claimedMs > safeWindow + 800) {
    return { ok: true, ms: safeWindow };
  }
  return { ok: true, ms: claimedMs };
}

export function pickRandomTarget(minSec: number, maxSec: number): number {
  const lo = Math.min(minSec, maxSec);
  const hi = Math.max(minSec, maxSec);
  const raw = lo + Math.random() * (hi - lo);
  return Math.round(raw * 10) / 10;
}

export function pickExactTarget(settings: StopwatchSettings): number {
  if (settings.exactPreset === "surprise") {
    return Math.floor(Math.random() * 10) + 1;
  }
  if (settings.exactPreset === "custom") {
    return Math.round(Math.max(0.1, Math.min(60, settings.customTargetSec)) * 10) / 10;
  }
  return Number(settings.exactPreset);
}

export function isWithinTolerance(absErrSec: number, tolerance: StopwatchTolerance): boolean {
  const limit = TOLERANCE_VALUES[tolerance];
  return absErrSec <= limit + 1e-6;
}

export function scoreBullseyeAttempt(
  absErrSec: number,
  targetSec: number
): { points: number; label: string } {
  if (absErrSec <= 0.01 + 1e-6) {
    return { points: 3, label: "Dead On (+3)" };
  }
  const inner = Math.max(0.03, targetSec * 0.03);
  if (absErrSec <= inner + 1e-6) {
    return { points: 2, label: "Inner Ring (+2)" };
  }
  const outer = Math.max(0.08, targetSec * 0.08);
  if (absErrSec <= outer + 1e-6) {
    return { points: 1, label: "Outer Ring (+1)" };
  }
  return { points: 0, label: "Missed (0)" };
}

export function isTurnBasedMode(settings: StopwatchSettings): boolean {
  if (
    settings.mode === "exact_time" ||
    settings.mode === "dont_go_over" ||
    settings.mode === "guess_the_time" ||
    settings.mode === "relay"
  ) {
    return true;
  }
  if (settings.mode === "ladder" || settings.mode === "free_form") {
    return false;
  }
  return settings.playStyle === "turn_by_turn";
}

export function buildStopwatchSummary(state: StopwatchState, note?: string): GameResultSummary {
  const sorted = [...state.players].sort((a, b) => {
    const scoreDiff = (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    const avgA =
      (state.attemptCount[a.id] ?? 0) > 0
        ? (state.totalAbsErrorSec[a.id] ?? 0) / state.attemptCount[a.id]
        : Number.MAX_SAFE_INTEGER;
    const avgB =
      (state.attemptCount[b.id] ?? 0) > 0
        ? (state.totalAbsErrorSec[b.id] ?? 0) / state.attemptCount[b.id]
        : Number.MAX_SAFE_INTEGER;
    return avgA - avgB;
  });

  const topScore = state.scores[sorted[0]?.id ?? ""] ?? 0;
  let currentRank = 1;

  const rankings: GameRankingEntry[] = sorted.map((p, idx) => {
    const sc = state.scores[p.id] ?? 0;
    if (idx > 0 && sc < (state.scores[sorted[idx - 1].id] ?? 0)) {
      currentRank = idx + 1;
    }
    const cnt = state.attemptCount[p.id] ?? 0;
    const avgErr = cnt > 0 ? ((state.totalAbsErrorSec[p.id] ?? 0) / cnt).toFixed(2) : "—";
    return {
      playerId: p.id,
      nickname: p.nickname,
      score: sc,
      rank: currentRank,
      isWinner:
        state.settings.mode === "knockout"
          ? state.aliveIds.includes(p.id) || idx === 0
          : sc === topScore && (topScore > 0 || sorted.length === 1),
      stats: cnt > 0 ? `${cnt} tries · ±${avgErr}s avg err` : "0 attempts",
    };
  });

  const awards: AwardEntry[] = [];

  // Human Atomic Clock: best avg error
  let bestAvg: { pid: string; avg: number } | null = null;
  for (const p of state.players) {
    const cnt = state.attemptCount[p.id] ?? 0;
    if (cnt === 0) continue;
    const avg = (state.totalAbsErrorSec[p.id] ?? 0) / cnt;
    if (!bestAvg || avg < bestAvg.avg) {
      bestAvg = { pid: p.id, avg };
    }
  }
  if (bestAvg) {
    const pl = state.players.find((p) => p.id === bestAvg!.pid);
    if (pl) {
      awards.push({
        title: "Human Atomic Clock",
        playerId: pl.id,
        playerName: pl.nickname,
        detail: `±${bestAvg.avg.toFixed(2)}s average error`,
      });
    }
  }

  // Ice Cold Nerve: closest single shot
  if (state.closestAttempt) {
    awards.push({
      title: "Ice Cold Nerve",
      playerId: state.closestAttempt.playerId,
      playerName: state.closestAttempt.nickname,
      detail: `±${state.closestAttempt.absErrorSec.toFixed(2)}s on ${state.closestAttempt.targetSec.toFixed(2)}s target`,
    });
  }

  // Dead-On Legend: most dead-on / winning hits
  let mostDead: { pid: string; count: number } | null = null;
  for (const p of state.players) {
    const count = state.deadOnCount[p.id] ?? 0;
    if (count > 0 && (!mostDead || count > mostDead.count)) {
      mostDead = { pid: p.id, count };
    }
  }
  if (mostDead) {
    const pl = state.players.find((p) => p.id === mostDead!.pid);
    if (pl) {
      awards.push({
        title: "Dead-On Legend",
        playerId: pl.id,
        playerName: pl.nickname,
        detail: `${mostDead.count} dead-on / clutch hit${mostDead.count > 1 ? "s" : ""}`,
      });
    }
  }

  const fullHistory = [...(state.roundHistory ?? [])];
  if (state.lastReveal) {
    const lastEntry = fullHistory[fullHistory.length - 1];
    const alreadyIncluded =
      lastEntry?.round === state.round && lastEntry?.title === state.lastReveal.title;
    if (!alreadyIncluded) {
      fullHistory.push({
        round: state.round,
        title: state.lastReveal.title,
        subtitle: state.lastReveal.subtitle,
        attempts: state.lastReveal.attempts,
      });
    }
  }

  return {
    gameId: "stopwatch",
    rankings,
    awards,
    summaryNote:
      note ?? `Completed ${MODE_LABELS[state.settings.mode]} (${state.round} round${state.round > 1 ? "s" : ""}).`,
    details: {
      mode: state.settings.mode,
      modeLabel: MODE_LABELS[state.settings.mode],
      rounds: fullHistory,
    },
  };
}

export function trackAttemptStats(
  state: StopwatchState,
  rec: StopwatchAttemptRecord
): Pick<StopwatchState, "totalAbsErrorSec" | "attemptCount" | "deadOnCount" | "closestAttempt"> {
  if (rec.timedOut) {
    return {
      totalAbsErrorSec: state.totalAbsErrorSec,
      attemptCount: state.attemptCount,
      deadOnCount: state.deadOnCount,
      closestAttempt: state.closestAttempt,
    };
  }
  const totalAbsErrorSec = {
    ...state.totalAbsErrorSec,
    [rec.playerId]: (state.totalAbsErrorSec[rec.playerId] ?? 0) + rec.absErrorSec,
  };
  const attemptCount = {
    ...state.attemptCount,
    [rec.playerId]: (state.attemptCount[rec.playerId] ?? 0) + 1,
  };
  const deadOnCount = {
    ...state.deadOnCount,
    [rec.playerId]:
      (state.deadOnCount[rec.playerId] ?? 0) + (rec.absErrorSec <= 0.01 ? 1 : 0),
  };
  const closestAttempt =
    !state.closestAttempt || rec.absErrorSec < state.closestAttempt.absErrorSec
      ? {
          playerId: rec.playerId,
          nickname: rec.nickname,
          absErrorSec: rec.absErrorSec,
          targetSec: rec.targetSec,
        }
      : state.closestAttempt;

  return { totalAbsErrorSec, attemptCount, deadOnCount, closestAttempt };
}
