import { motion } from "framer-motion";
import { useState } from "react";
import { Award, Crown, Medal, Sparkles, Trophy, X } from "lucide-react";
import type { GameResultSummary, RoomPlayer } from "@ctp/shared";
import { useAuth } from "../auth/AuthContext";
import { PlayerAvatar } from "./PlayerAvatar";

interface ResultsPodiumProps {
  result: GameResultSummary;
  selfId?: string;
  players?: RoomPlayer[];
}

const RANK_THEMES = {
  1: {
    card: "border-2 border-amber-500 bg-gradient-to-b from-amber-500/15 via-amber-500/5 to-[var(--bg)] shadow-lg shadow-amber-500/10",
    badge: "bg-amber-500 text-black",
    pedestal: "sm:-mt-3 sm:pb-6",
    iconColor: "text-amber-500",
  },
  2: {
    card: "border border-sky-500/45 bg-gradient-to-b from-sky-500/10 to-[var(--surface)]",
    badge: "bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/35",
    pedestal: "sm:mt-3",
    iconColor: "text-sky-500",
  },
  3: {
    card: "border border-orange-500/40 bg-gradient-to-b from-orange-500/10 to-[var(--surface)]",
    badge: "bg-orange-500/20 text-orange-600 dark:text-orange-400 border border-orange-500/35",
    pedestal: "sm:mt-5",
    iconColor: "text-orange-500",
  },
} as const;

const AWARD_ACCENTS = [
  "border-amber-500/35 bg-gradient-to-br from-amber-500/10 to-[var(--bg)] text-amber-500",
  "border-sky-500/35 bg-gradient-to-br from-sky-500/10 to-[var(--bg)] text-sky-500",
  "border-violet-500/35 bg-gradient-to-br from-violet-500/10 to-[var(--bg)] text-violet-500",
];

export function ResultsPodium({ result, selfId, players = [] }: ResultsPodiumProps) {
  const { user, openLoginModal } = useAuth();
  const [hintDismissed, setHintDismissed] = useState(false);
  const topThree = result.rankings.slice(0, 3);
  const rest = result.rankings.slice(3);
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const winners = result.rankings.filter((r) => r.isWinner);
  const primaryWinners = winners.length > 0 ? winners : result.rankings.slice(0, 1);

  // Arrange 3+ players in Olympic order on sm+: #2 left, #1 center, #3 right
  const podiumEntries =
    topThree.length === 3
      ? [
          { entry: topThree[1], slotOrder: "order-2 sm:order-1" },
          { entry: topThree[0], slotOrder: "order-1 sm:order-2" },
          { entry: topThree[2], slotOrder: "order-3 sm:order-3" },
        ]
      : topThree.map((entry, idx) => ({
          entry,
          slotOrder: `order-${idx + 1}`,
        }));

  return (
    <div className="space-y-6">
      {/* Champion Spotlight Banner */}
      {primaryWinners.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="relative overflow-hidden rounded-2xl border border-amber-500/40 bg-gradient-to-r from-amber-500/15 via-sky-500/10 to-emerald-500/15 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4"
        >
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-500 text-black flex items-center justify-center shrink-0 shadow-md shadow-amber-500/25">
              <Crown className="w-8 h-8" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular uppercase tracking-widest font-bold text-amber-600 dark:text-amber-400">
                <Sparkles className="w-3.5 h-3.5" />
                {primaryWinners.length > 1 ? "Co-Champions" : "Match Winner"}
              </span>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight mt-0.5">
                {primaryWinners.map((w) => w.nickname).join(" & ")}
              </h2>
              {result.summaryNote && (
                <p className="text-xs sm:text-sm text-[var(--muted)] mt-0.5">{result.summaryNote}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex -space-x-2">
              {primaryWinners.map((w) => {
                const meta = playerMap.get(w.playerId);
                return (
                  <PlayerAvatar
                    key={w.playerId}
                    avatarId={meta?.avatarId}
                    initials={meta?.initials ?? w.nickname.slice(0, 2)}
                    size="lg"
                    className="ring-2 ring-amber-500"
                  />
                );
              })}
            </div>
            <div className="text-right font-mono-tabular pl-2">
              <div className="text-2xl font-black">{primaryWinners[0].score} pts</div>
              {primaryWinners[0].stats && (
                <div className="text-[11px] text-[var(--muted)]">{primaryWinners[0].stats}</div>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* Top 3 Elevated Podium */}
      <div
        className={`grid grid-cols-1 gap-4 items-end pt-2 ${
          topThree.length === 1
            ? "max-w-sm mx-auto"
            : topThree.length === 2
              ? "sm:grid-cols-2"
              : "sm:grid-cols-3"
        }`}
      >
        {podiumEntries.map(({ entry, slotOrder }, animIdx) => {
          const rankKey = entry.rank <= 3 ? (entry.rank as 1 | 2 | 3) : 3;
          const theme = RANK_THEMES[rankKey];
          const isSelf = entry.playerId === selfId;
          const meta = playerMap.get(entry.playerId);

          return (
            <motion.div
              key={entry.playerId}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: animIdx * 0.06 }}
              className={`${slotOrder} ${
                topThree.length === 3 ? theme.pedestal : ""
              } rounded-2xl p-5 flex flex-col items-center text-center gap-2.5 transition-transform hover:-translate-y-0.5 ${theme.card} ${
                isSelf ? "ring-2 ring-sky-500/60" : ""
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono-tabular uppercase tracking-wider font-bold inline-flex items-center gap-1 ${theme.badge}`}
                >
                  {entry.rank === 1 ? (
                    <Trophy className="w-3.5 h-3.5" />
                  ) : (
                    <Medal className="w-3.5 h-3.5" />
                  )}
                  Rank #{entry.rank}
                </span>
                {isSelf && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-tabular font-bold border border-sky-500/40 bg-sky-500/15 text-sky-600 dark:text-sky-400">
                    YOU
                  </span>
                )}
              </div>

              <PlayerAvatar
                avatarId={meta?.avatarId}
                initials={meta?.initials ?? entry.nickname.slice(0, 2)}
                size="lg"
              />

              <div className="text-lg font-extrabold truncate max-w-full">{entry.nickname}</div>

              <div className="px-4 py-1 rounded-xl bg-[var(--bg)]/80 border border-[var(--border)] font-mono-tabular text-2xl font-black">
                {entry.score}{" "}
                <span className="text-xs font-semibold text-[var(--muted)] uppercase">pts</span>
              </div>

              {entry.stats && (
                <div className="text-xs font-mono-tabular text-[var(--muted)]">{entry.stats}</div>
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Remaining Ranks */}
      {rest.length > 0 && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
          <h4 className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)] font-semibold px-1">
            Full Standings
          </h4>
          {rest.map((entry) => {
            const meta = playerMap.get(entry.playerId);
            const isSelf = entry.playerId === selfId;
            return (
              <div
                key={entry.playerId}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                  isSelf
                    ? "border-sky-500/60 bg-sky-500/[0.06]"
                    : "border-[var(--border)] bg-[var(--bg)]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-tabular text-xs font-bold text-[var(--muted)] w-6">
                    #{entry.rank}
                  </span>
                  <PlayerAvatar
                    avatarId={meta?.avatarId}
                    initials={meta?.initials ?? entry.nickname.slice(0, 2)}
                    size="xs"
                  />
                  <span className="text-sm font-semibold truncate">{entry.nickname}</span>
                  {isSelf && (
                    <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 font-bold">
                      YOU
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono-tabular">
                  {entry.stats && (
                    <span className="text-xs text-[var(--muted)] hidden sm:inline">
                      {entry.stats}
                    </span>
                  )}
                  <span className="text-sm font-bold">{entry.score} pts</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Celebratory Awards Grid */}
      {result.awards.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-mono-tabular font-bold uppercase tracking-wider text-[var(--muted)] inline-flex items-center gap-1.5">
            <Award className="w-4 h-4 text-amber-500" /> Awards
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {result.awards.map((award, idx) => {
              const accent = AWARD_ACCENTS[idx % AWARD_ACCENTS.length];
              const recipient = playerMap.get(award.playerId);
              return (
                <motion.div
                  key={`${award.title}-${award.playerId}`}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.2, delay: 0.12 + idx * 0.05 }}
                  className={`rounded-2xl border p-4 flex items-center gap-3.5 ${accent}`}
                >
                  {recipient ? (
                    <PlayerAvatar
                      avatarId={recipient.avatarId}
                      initials={recipient.initials}
                      size="md"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl border border-current/25 flex items-center justify-center shrink-0">
                      <Award className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0 text-[var(--text)]">
                    <div className="text-[11px] font-mono-tabular uppercase tracking-wider font-bold text-[var(--muted)]">
                      {award.title}
                    </div>
                    <div className="text-base font-extrabold truncate">{award.playerName}</div>
                    <div className="text-xs text-[var(--muted)] mt-0.5">{award.detail}</div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}

      {!user && !hintDismissed && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span>Sign in to save your records and profile.</span>
            <button type="button" onClick={openLoginModal} className="font-bold text-indigo-400 underline">
              Sign in
            </button>
          </div>
          <button
            type="button"
            onClick={() => setHintDismissed(true)}
            aria-label="Dismiss sign in hint"
            className="text-[var(--muted)] hover:text-[var(--text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
