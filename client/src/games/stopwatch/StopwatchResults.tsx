import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Award, Crosshair, Crown, Filter, Gauge, Medal, Sparkles, Timer, Trophy } from "lucide-react";
import type { GameResultsProps } from "../../registry/GameRegistry";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import {
  VERDICT_BADGE_STYLES,
  formatStopwatchDelta,
  getClosenessVerdict,
} from "./closeness";
import { PrecisionArcBreakdown } from "./PrecisionArcBreakdown";

interface AttemptRecord {
  playerId: string;
  nickname: string;
  elapsedSec: number;
  targetSec: number;
  deltaSec: number;
  absErrorSec: number;
  pointsAwarded: number;
  hitLabel?: string;
  teamId?: "A" | "B";
  timedOut?: boolean;
}

interface RoundLogEntry {
  round: number;
  title: string;
  subtitle: string;
  attempts: AttemptRecord[];
}

interface StopwatchResultDetails {
  mode: string;
  modeLabel: string;
  rounds: RoundLogEntry[];
}

export default function StopwatchResults({ room, result }: GameResultsProps) {
  const details = result.details as StopwatchResultDetails | undefined;
  const roundLogs = details?.rounds ?? [];

  const [selectedRound, setSelectedRound] = useState<number | "all">("all");
  const [onlyMine, setOnlyMine] = useState(false);

  const playerMap = useMemo(
    () => new Map(room.players.map((p) => [p.id, p])),
    [room.players]
  );

  const winners = result.rankings.filter((r) => r.isWinner);
  const primaryWinners = winners.length > 0 ? winners : result.rankings.slice(0, 1);

  // Aggregate personal telemetry across all rounds for room.selfId
  const myTelemetry = useMemo(() => {
    const mine = roundLogs
      .flatMap((r) => r.attempts.map((a) => ({ ...a, round: r.round })))
      .filter((a) => a.playerId === room.selfId && !a.timedOut);
    if (mine.length === 0) return null;
    const avgAbs = mine.reduce((acc, a) => acc + a.absErrorSec, 0) / mine.length;
    const avgSigned = mine.reduce((acc, a) => acc + a.deltaSec, 0) / mine.length;
    const best = [...mine].sort((a, b) => a.absErrorSec - b.absErrorSec)[0];
    const verdict = getClosenessVerdict(best.absErrorSec, best.deltaSec);
    return {
      count: mine.length,
      avgAbs,
      avgSigned,
      best,
      verdict,
      tendency:
        Math.abs(avgSigned) < 0.03
          ? "Balanced dead-center tendency"
          : avgSigned < 0
            ? `Tendency: ${Math.abs(avgSigned).toFixed(2)}s early on average`
            : `Tendency: +${avgSigned.toFixed(2)}s late on average`,
    };
  }, [room.selfId, roundLogs]);

  const visibleRounds = useMemo(() => {
    const base =
      selectedRound === "all"
        ? roundLogs
        : roundLogs.filter((r) => r.round === selectedRound);
    if (!onlyMine) return base;
    return base
      .map((r) => ({
        ...r,
        attempts: r.attempts.filter((a) => a.playerId === room.selfId),
      }))
      .filter((r) => r.attempts.length > 0);
  }, [onlyMine, room.selfId, roundLogs, selectedRound]);

  return (
    <div className="space-y-6">
      {/* Top Split Hero: Match Champion + Your Precision Verdict */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Champion Card */}
        {primaryWinners.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className={`${
              myTelemetry ? "lg:col-span-6" : "lg:col-span-12"
            } relative overflow-hidden rounded-2xl border border-amber-500/40 bg-gradient-to-br from-amber-500/15 via-sky-500/10 to-[var(--surface)] p-5 sm:p-6 flex flex-col justify-between gap-4`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-amber-500 text-black flex items-center justify-center shrink-0 shadow-md shadow-amber-500/20">
                  <Crown className="w-7 h-7" />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular uppercase tracking-widest font-bold text-amber-600 dark:text-amber-400">
                    <Sparkles className="w-3.5 h-3.5" />
                    {primaryWinners.length > 1 ? "Co-Champions" : "Chrono Champion"}
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black tracking-tight">
                    {primaryWinners.map((w) => w.nickname).join(" & ")}
                  </h2>
                </div>
              </div>

              <div className="flex -space-x-2 shrink-0">
                {primaryWinners.map((w) => {
                  const meta = playerMap.get(w.playerId);
                  return (
                    <PlayerAvatar
                      key={w.playerId}
                      avatarId={meta?.avatarId}
                      initials={meta?.initials ?? w.nickname.slice(0, 2)}
                      size="md"
                      className="ring-2 ring-amber-500"
                    />
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)] text-xs font-mono-tabular">
              <span className="text-[var(--muted)]">{result.summaryNote}</span>
              <span className="px-2.5 py-1 rounded-lg bg-[var(--bg)] border border-[var(--border)] font-bold">
                {primaryWinners[0].score} pts • {primaryWinners[0].stats}
              </span>
            </div>
          </motion.div>
        )}

        {/* Your Precision Verdict Card */}
        {myTelemetry && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.06 }}
            data-testid="stopwatch-personal-verdict"
            className="lg:col-span-6 rounded-2xl border border-sky-500/40 bg-gradient-to-br from-sky-500/12 via-cyan-500/5 to-[var(--surface)] p-5 sm:p-6 flex flex-col justify-between gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular uppercase tracking-widest font-bold text-sky-600 dark:text-sky-400">
                  <Crosshair className="w-3.5 h-3.5" /> Your Precision Report
                </span>
                <h3 className="text-xl sm:text-2xl font-black tracking-tight">
                  {myTelemetry.verdict.title}
                </h3>
                <p className="text-sm text-[var(--muted)]">{myTelemetry.verdict.message}</p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-mono-tabular font-extrabold shrink-0 ${
                  VERDICT_BADGE_STYLES[myTelemetry.verdict.tone]
                }`}
              >
                {myTelemetry.verdict.badge}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border)] font-mono-tabular">
              <div className="rounded-xl bg-[var(--bg)]/80 border border-[var(--border)] px-3 py-2">
                <p className="text-[10px] uppercase text-[var(--muted)]">Best Shot</p>
                <p className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                  {formatStopwatchDelta(myTelemetry.best.deltaSec)}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--bg)]/80 border border-[var(--border)] px-3 py-2">
                <p className="text-[10px] uppercase text-[var(--muted)]">Avg Offset</p>
                <p className="text-sm font-black">±{myTelemetry.avgAbs.toFixed(2)}s</p>
              </div>
              <div className="rounded-xl bg-[var(--bg)]/80 border border-[var(--border)] px-3 py-2">
                <p className="text-[10px] uppercase text-[var(--muted)]">Tendency</p>
                <p className="text-xs font-bold truncate" title={myTelemetry.tendency}>
                  {myTelemetry.avgSigned < -0.02
                    ? "Runs Early"
                    : myTelemetry.avgSigned > 0.02
                      ? "Runs Late"
                      : "Dead Center"}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {/* Round-by-Round Precision & Early/Late Log */}
      {roundLogs.length > 0 && (
        <section
          data-testid="stopwatch-results-rounds"
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
            <div>
              <h3 className="text-base font-bold inline-flex items-center gap-2">
                <Gauge className="w-4 h-4 text-sky-500" />
                Timing Breakdown — How Close Was Everyone?
              </h3>
              <p className="text-xs text-[var(--muted)]">
                Target vs. actual stop times with early/late offset and closeness rating per round.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {roundLogs.length > 1 && (
                <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--bg)] p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedRound("all")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono-tabular font-semibold cursor-pointer ${
                      selectedRound === "all"
                        ? "bg-sky-500 text-white"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    All ({roundLogs.length})
                  </button>
                  {roundLogs.map((r) => (
                    <button
                      key={r.round}
                      type="button"
                      onClick={() => setSelectedRound(r.round)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono-tabular font-semibold cursor-pointer ${
                        selectedRound === r.round
                          ? "bg-sky-500 text-white"
                          : "text-[var(--muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      R{r.round}
                    </button>
                  ))}
                </div>
              )}

              {room.players.length > 1 && (
                <button
                  type="button"
                  onClick={() => setOnlyMine((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    onlyMine
                      ? "border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-400"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]"
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  {onlyMine ? "My Shots Only" : "All Players"}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-6 divide-y divide-[var(--border)]">
            {visibleRounds.map((r) => {
              const target = r.attempts[0]?.targetSec ?? 0;

              return (
                <div key={`${r.round}-${r.title}`} className="pt-4 first:pt-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400 font-mono-tabular text-xs font-bold">
                        Round {r.round}
                      </span>
                      <span className="font-bold text-sm">{r.title}</span>
                    </div>
                    <span className="text-xs font-mono-tabular text-[var(--muted)]">
                      Target: <strong className="text-[var(--text)]">{target.toFixed(2)}s</strong>
                    </span>
                  </div>

                  <PrecisionArcBreakdown
                    attempts={r.attempts}
                    players={room.players}
                    selfId={room.selfId}
                    targetSec={target}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Ranked Leaderboard + Awards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
          <h3 className="text-xs font-mono-tabular font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
            <Timer className="w-4 h-4 text-amber-400" /> <span className="fx-ember">Final Rankings</span>
          </h3>
          <div className="space-y-2">
            {result.rankings.map((entry) => {
              const meta = playerMap.get(entry.playerId);
              const isSelf = entry.playerId === room.selfId;
              return (
                <div
                  key={entry.playerId}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                    entry.rank === 1
                      ? "border-amber-500/60 bg-amber-500/[0.08]"
                      : isSelf
                        ? "border-sky-500/50 bg-sky-500/[0.06]"
                        : "border-[var(--border)] bg-[var(--bg)]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono-tabular text-xs font-bold inline-flex items-center gap-1 w-14 shrink-0">
                      {entry.rank === 1 ? (
                        <Trophy className="w-3.5 h-3.5 text-amber-500" />
                      ) : (
                        <Medal className="w-3.5 h-3.5 text-[var(--muted)]" />
                      )}
                      #{entry.rank}
                    </span>
                    <PlayerAvatar
                      avatarId={meta?.avatarId}
                      initials={meta?.initials ?? entry.nickname.slice(0, 2)}
                      size="xs"
                    />
                    <span className="font-bold text-sm truncate">{entry.nickname}</span>
                  </div>

                  <div className="flex items-center gap-3 font-mono-tabular text-xs shrink-0">
                    {entry.stats && <span className="text-[var(--muted)] hidden sm:inline">{entry.stats}</span>}
                    <span className="px-2.5 py-0.5 rounded-lg bg-[var(--bg)] border border-[var(--border)] font-black text-sm">
                      {entry.score} pts
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
          <h3 className="text-xs font-mono-tabular font-bold uppercase tracking-wider text-[var(--muted)] inline-flex items-center gap-1.5">
            <Award className="w-4 h-4 text-amber-500" /> Precision Awards
          </h3>
          {result.awards.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Play timed rounds to unlock awards.</p>
          ) : (
            <div className="space-y-2">
              {result.awards.map((award) => {
                const recipient = playerMap.get(award.playerId);
                return (
                  <div
                    key={`${award.title}-${award.playerId}`}
                    className="flex items-center gap-3.5 rounded-xl border border-amber-500/30 bg-[var(--bg)] p-3.5"
                  >
                    {recipient ? (
                      <PlayerAvatar
                        avatarId={recipient.avatarId}
                        initials={recipient.initials}
                        size="sm"
                      />
                    ) : (
                      <Award className="w-5 h-5 text-amber-500" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono-tabular uppercase tracking-wider font-bold text-amber-600 dark:text-amber-400">
                        {award.title}
                      </div>
                      <div className="text-sm font-extrabold truncate">{award.playerName}</div>
                      <div className="text-xs text-[var(--muted)]">{award.detail}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
