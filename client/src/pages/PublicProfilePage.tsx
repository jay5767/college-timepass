import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Award, Flame, Gamepad2, History, Trophy } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { GAME_HELP_ENTRIES } from "../data/gameHelp";

interface PublicProfileResponse {
  ok: boolean;
  user: {
    id: string;
    playerId: string;
    displayName: string;
    avatarKey: string;
    createdAt: string;
    lastSeenAt: string;
  };
  totals: {
    gamesPlayed: number;
    wins: number;
    losses: number;
    winRate: number;
    totalScore: number;
    globalRank: number | null;
  };
  gameStats: Array<{
    gameType: string;
    gamesPlayed: number;
    wins: number;
    losses: number;
    winRate: number;
    totalScore: number;
    bestScore: number;
  }>;
  recentMatches: Array<{
    id: string;
    gameType: string;
    endedAt: string;
    score: number;
    placement: number;
    result: string;
    playerCount: number;
  }>;
}

export function PublicProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const { apiFetch } = useAuth();
  const [profile, setProfile] = useState<PublicProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch(`/api/players/${encodeURIComponent(userId)}/profile`)
      .then(async (r) => {
        const json = (await r.json()) as PublicProfileResponse & { error?: string };
        if (!active) return;
        if (!r.ok || !json.ok) setError(json.error ?? "Player not found.");
        else setProfile(json);
      })
      .catch(() => {
        if (active) setError("Unable to load player profile.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiFetch, userId]);

  if (loading) {
    return (
      <div className="ctp-container py-12 max-w-4xl">
        <div className="ctp-card p-8 text-center text-sm text-[var(--muted)] animate-pulse">
          Loading player profile...
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="ctp-container py-12 max-w-lg text-center space-y-4">
        <div className="ctp-card p-8 space-y-3">
          <h1 className="text-xl font-bold">{error || "Player not found"}</h1>
          <Link to="/leaderboard" className="btn fx-50 !rounded-xl !px-5 inline-flex">
            <span className="btn-label">Back to Leaderboard</span>
          </Link>
        </div>
      </div>
    );
  }

  const { user, totals, gameStats, recentMatches } = profile;
  const achievements = [
    totals.wins >= 1 && { label: "First Victory", desc: "Won an official match" },
    totals.wins >= 5 && { label: "Arena Contender", desc: "5+ verified wins" },
    totals.gamesPlayed >= 10 && { label: "Veteran Player", desc: "10+ matches completed" },
    gameStats.length >= 3 && { label: "Multi-Game Explorer", desc: "Ranked in 3+ games" },
  ].filter(Boolean) as Array<{ label: string; desc: string }>;

  return (
    <div className="ctp-container py-8 max-w-5xl space-y-6">
      <Link
        to="/leaderboard"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--muted)] hover:text-[var(--text)] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Leaderboard
      </Link>

      {/* Player Header */}
      <div className="beam">
        <div className="beam-inner bg-white dark:bg-[#0e0a1b]/95 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <PixelAvatarBadge avatarKey={user.avatarKey} size={64} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="fx-ember text-2xl sm:text-3xl font-extrabold truncate">
                  {user.displayName}
                </h1>
                {totals.globalRank && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/40 px-2.5 py-0.5 text-xs font-extrabold text-amber-600 dark:text-amber-300">
                    <Flame className="w-3.5 h-3.5" /> Global #{totals.globalRank}
                  </span>
                )}
              </div>
              <div className="text-xs font-mono text-[var(--muted)] mt-1">
                Player ID: {user.playerId || "—"} · Joined {new Date(user.createdAt).toLocaleDateString()}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-center">
              <div className="text-[10px] uppercase text-[var(--muted)]">Wins</div>
              <div className="text-base font-extrabold font-mono-tabular">{totals.wins}</div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-center">
              <div className="text-[10px] uppercase text-[var(--muted)]">Played</div>
              <div className="text-base font-extrabold font-mono-tabular">{totals.gamesPlayed}</div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-center">
              <div className="text-[10px] uppercase text-[var(--muted)]">Win Rate</div>
              <div className="text-base font-extrabold font-mono-tabular text-emerald-600 dark:text-emerald-400">
                {totals.winRate}%
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Achievements */}
      {achievements.length > 0 && (
        <div className="ctp-card space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-500" /> Achievements
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
            {achievements.map((a) => (
              <div
                key={a.label}
                className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5"
              >
                <div className="text-xs font-extrabold text-amber-600 dark:text-amber-300">{a.label}</div>
                <div className="text-[11px] text-[var(--muted)]">{a.desc}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Per-Game Breakdown + Recent Matches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="ctp-card space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-violet-500" /> Game Statistics
          </h2>
          {gameStats.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">No ranked games played yet.</p>
          ) : (
            <div className="space-y-2">
              {gameStats.map((g) => {
                const name = GAME_HELP_ENTRIES.find((c) => c.id === g.gameType)?.aliases[0] ?? g.gameType;
                return (
                  <div
                    key={g.gameType}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-bold">{name}</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {g.wins}W · {g.losses}L · Best {g.bestScore}
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                        {g.winRate}%
                      </div>
                      <div className="text-[10px] text-[var(--muted)]">{g.gamesPlayed} played</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="ctp-card space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <History className="w-4 h-4 text-amber-500" /> Recent Matches
          </h2>
          {recentMatches.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">No recent match history.</p>
          ) : (
            <div className="space-y-2">
              {recentMatches.map((m) => {
                const name = GAME_HELP_ENTRIES.find((c) => c.id === m.gameType)?.aliases[0] ?? m.gameType;
                return (
                  <div
                    key={m.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-bold">{name}</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        Rank #{m.placement} of {m.playerCount} · {new Date(m.endedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs font-bold">{m.score} pts</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          m.result === "win"
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                            : "bg-slate-500/15 text-[var(--muted)]"
                        }`}
                      >
                        {m.result === "win" && <Trophy className="w-3 h-3" />}
                        {m.result}
                      </span>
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
