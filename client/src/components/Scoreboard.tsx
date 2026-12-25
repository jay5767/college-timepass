import { motion } from "framer-motion";
import { Trophy } from "lucide-react";
import type { SessionScoreEntry } from "@ctp/shared";

interface ScoreboardProps {
  entries: SessionScoreEntry[];
  selfId?: string;
  title?: string;
  showWins?: boolean;
}

export function Scoreboard({
  entries,
  selfId,
  title = "Scoreboard",
  showWins = true,
}: ScoreboardProps) {
  const sorted = [...entries].sort(
    (a, b) => b.totalPoints - a.totalPoints || b.wins - a.wins
  );

  return (
    <div className="ctp-card space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-400" />
          <span className="fx-ember">{title}</span>
        </h3>
        <span className="text-xs text-[var(--muted)] font-mono-tabular">
          {sorted.length} {sorted.length === 1 ? "player" : "players"}
        </span>
      </div>

      {sorted.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No scores yet.</p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((entry, idx) => {
            const isSelf = entry.playerId === selfId;
            return (
              <motion.li
                key={entry.playerId}
                layout
                transition={{ duration: 0.18, ease: "easeOut" }}
                className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border ${
                  isSelf
                    ? "border-[var(--text)] bg-[var(--bg)] font-semibold"
                    : "border-[var(--border)] bg-[var(--bg)]"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tabular text-xs w-5 text-[var(--muted)]">
                    #{idx + 1}
                  </span>
                  <span className="text-sm truncate">{entry.nickname}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono-tabular text-sm">
                  {showWins && entry.wins > 0 && (
                    <span className="text-xs text-[var(--muted)]">
                      {entry.wins}W
                    </span>
                  )}
                  <span className="font-bold">{entry.totalPoints}</span>
                </div>
              </motion.li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
