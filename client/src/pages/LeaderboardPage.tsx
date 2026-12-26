import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  Gamepad2,
  Medal,
  Minus,
  Search,
  Sparkles,
  Target,
  Trophy,
  UserCheck,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { GAME_HELP_ENTRIES } from "../data/gameHelp";

type LeaderboardPeriod = "daily" | "weekly" | "monthly" | "all";

interface LeaderboardEntry {
  rank: number;
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  winRate: number;
  totalScore: number;
  bestScore: number;
  lastPlayedAt: string;
}

interface MyLeaderboardSummary {
  rank: number | null;
  gamesPlayed: number;
  wins: number;
  losses: number;
  winRate: number;
  totalScore: number;
  bestScore: number;
  gamesRankedIn: number;
  rankDelta: number | null;
}

interface LeaderboardResponse {
  ok: boolean;
  entries: LeaderboardEntry[];
  totalPlayers: number;
  page: number;
  totalPages: number;
  availableGames: Array<{ gameType: string; matchCount: number }>;
  myRank: MyLeaderboardSummary | null;
}

const PERIOD_OPTIONS: Array<{ id: LeaderboardPeriod; label: string }> = [
  { id: "all", label: "All-time" },
  { id: "monthly", label: "Monthly" },
  { id: "weekly", label: "Weekly" },
  { id: "daily", label: "Daily" },
];

export function LeaderboardPage() {
  const { user, apiFetch, openLoginModal } = useAuth();
  const navigate = useNavigate();

  const [gameType, setGameType] = useState<string>("all");
  const [period, setPeriod] = useState<LeaderboardPeriod>("all");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLeaderboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        game: gameType,
        period,
        page: String(page),
        limit: "20",
      });
      if (searchQuery.trim()) qs.set("search", searchQuery.trim());
      const res = await apiFetch(`/api/leaderboard?${qs.toString()}`);
      const json = (await res.json()) as LeaderboardResponse & { error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error ?? "Unable to load leaderboard.");
      } else {
        setData(json);
      }
    } catch {
      setError("Network error while loading leaderboard.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, gameType, period, page, searchQuery]);

  useEffect(() => {
    void fetchLeaderboard();
  }, [fetchLeaderboard]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const handleFindMe = () => {
    if (!user) {
      openLoginModal();
      return;
    }
    setSearchInput(user.displayName);
    setSearchQuery(user.displayName);
    setPage(1);
  };

  const matchCountMap = new Map(
    (data?.availableGames ?? []).map((g) => [g.gameType, g.matchCount])
  );
  const entries = data?.entries ?? [];
  const topThree =
    page === 1 && !searchQuery ? entries.filter((e) => e.rank <= 3) : [];
  const myRank = data?.myRank ?? null;

  const selectedGameName =
    gameType === "all"
      ? "Global Rankings (All Games)"
      : GAME_HELP_ENTRIES.find((g) => g.id === gameType)?.aliases[0] ?? gameType;

  return (
    <div className="ctp-container py-8 sm:py-10 max-w-6xl space-y-6">
      {/* Hero Header with Fire / Ember Typography */}
      <div className="relative overflow-hidden rounded-3xl border border-amber-500/35 bg-[#0c0816] p-6 sm:p-8 shadow-[0_0_48px_rgba(245,158,11,0.16)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 75% 90% at 85% 20%, rgba(249,115,22,0.24), transparent 65%), radial-gradient(ellipse 65% 80% at 15% 85%, rgba(139,92,246,0.22), transparent 65%)",
          }}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-[11px] font-mono uppercase tracking-[0.2em] text-amber-300 font-bold">
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              <span>Verified Server Rankings</span>
            </div>
            <h1 className="fx-ember text-3xl sm:text-5xl font-extrabold tracking-tight uppercase">
              RAGNAROK LEADERBOARD
            </h1>
            <p className="text-xs sm:text-sm text-amber-100/75 max-w-2xl">
              Live rankings calculated strictly from verified multiplayer and solo match outcomes across every RAGNAROK arena.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleFindMe}
              className="btn fx-50 !min-h-[42px] !rounded-full !px-5 !border-amber-400/70 !text-amber-200 hover:!text-slate-950"
            >
              <span className="btn-label inline-flex items-center gap-1.5">
                <Target className="w-4 h-4" />
                <span>{user ? "Find My Rank" : "Sign In for Rank"}</span>
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Personal "My Rank" Section */}
      {user && myRank && (
        <div className="beam">
          <div className="beam-inner bg-white dark:bg-[#0e0a1b]/95 p-5 sm:p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <PixelAvatarBadge avatarKey={user.avatarKey} size={52} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400 font-bold">
                      My Rank · {selectedGameName}
                    </span>
                    {myRank.rankDelta !== null && myRank.rankDelta !== 0 && (
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          myRank.rankDelta > 0
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/35"
                            : "bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/35"
                        }`}
                      >
                        {myRank.rankDelta > 0 ? (
                          <ArrowUpRight className="w-3 h-3" />
                        ) : (
                          <ArrowDownRight className="w-3 h-3" />
                        )}
                        {myRank.rankDelta > 0 ? `+${myRank.rankDelta}` : myRank.rankDelta} last match
                      </span>
                    )}
                    {myRank.rankDelta === 0 && myRank.rank !== null && (
                      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold bg-slate-500/10 text-[var(--muted)] border border-[var(--border)]">
                        <Minus className="w-3 h-3" /> Steady
                      </span>
                    )}
                  </div>
                  <div className="text-lg font-extrabold truncate mt-0.5">
                    {user.displayName}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-center">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Rank</div>
                  <div className="text-base font-extrabold font-mono-tabular text-amber-600 dark:text-amber-400">
                    {myRank.rank ? `#${myRank.rank}` : "Unranked"}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-center">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Wins</div>
                  <div className="text-base font-extrabold font-mono-tabular">{myRank.wins}</div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-center">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Played</div>
                  <div className="text-base font-extrabold font-mono-tabular">{myRank.gamesPlayed}</div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-center">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Win Rate</div>
                  <div className="text-base font-extrabold font-mono-tabular">{myRank.winRate}%</div>
                </div>
                <div className="col-span-2 sm:col-span-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-center">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Ranked Games</div>
                  <div className="text-base font-extrabold font-mono-tabular">{myRank.gamesRankedIn}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Controls: Time Filter + Game Filter + Search */}
      <div className="rounded-3xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-4 sm:p-5 space-y-4 shadow-sm dark:shadow-none">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Time Filters */}
          <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] p-1">
            {PERIOD_OPTIONS.map((p) => {
              const active = period === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setPeriod(p.id);
                    setPage(1);
                  }}
                  className={`btn fx-93 !min-h-[34px] !px-3.5 !py-1.5 !rounded-full !text-xs !normal-case !tracking-normal font-bold ${
                    active
                      ? "!border-amber-500/80 bg-gradient-to-r from-amber-500 to-orange-600 !text-white shadow-sm"
                      : "!border-transparent bg-transparent !text-[var(--muted)] hover:!text-[var(--text)]"
                  }`}
                >
                  <span className="btn-label">{p.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search */}
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 md:w-64">
              <Search className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value.trim() && searchQuery) {
                    setSearchQuery("");
                    setPage(1);
                  }
                }}
                placeholder="Search player or ID..."
                aria-label="Search player by username or Player ID"
                className="ctp-input w-full pl-10 pr-3 text-sm !rounded-full"
              />
            </div>
            <button type="submit" className="btn fx-26 !min-h-[40px] !px-4 !rounded-full !text-xs">
              <span className="btn-label">Go</span>
            </button>
          </form>
        </div>

        {/* Game Switcher Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setGameType("all");
              setPage(1);
            }}
            className={`btn fx-13 !min-h-[38px] !px-3.5 !py-2 !rounded-xl !text-xs !normal-case !tracking-normal font-bold ${
              gameType === "all"
                ? "!border-amber-500 bg-amber-500/15 !text-amber-700 dark:!text-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.2)]"
                : "!border-[var(--border)] bg-[var(--bg)] !text-[var(--muted)] hover:!text-[var(--text)] hover:!border-amber-400/60"
            }`}
          >
            <span className="btn-label inline-flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-amber-500" />
              <span>Global (All)</span>
            </span>
          </button>
          {GAME_HELP_ENTRIES.map((g) => {
            const active = gameType === g.id;
            const cnt = matchCountMap.get(g.id) ?? 0;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setGameType(g.id);
                  setPage(1);
                }}
                className={`btn fx-13 !min-h-[38px] !px-3.5 !py-2 !rounded-xl !text-xs !normal-case !tracking-normal font-bold ${
                  active
                    ? "!border-violet-500 bg-violet-500/15 !text-violet-700 dark:!text-violet-300 shadow-[0_0_16px_rgba(139,92,246,0.22)]"
                    : "!border-[var(--border)] bg-[var(--bg)] !text-[var(--muted)] hover:!text-[var(--text)] hover:!border-violet-400/60"
                }`}
              >
                <span className="btn-label inline-flex items-center gap-1.5 capitalize">
                  <Gamepad2 className="w-3.5 h-3.5" />
                  <span>{g.aliases[0] ?? g.id}</span>
                  {cnt > 0 && (
                    <span className="font-mono-tabular text-[10px] opacity-75">({cnt})</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top 3 Podium */}
      {!loading && !error && topThree.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {topThree.map((entry) => {
            const tier =
              entry.rank === 1
                ? {
                    border: "border-amber-400/70 shadow-[0_0_28px_rgba(245,158,11,0.22)]",
                    badge: "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950",
                    Icon: Crown,
                  }
                : entry.rank === 2
                  ? {
                      border: "border-slate-300/60 dark:border-slate-400/45",
                      badge: "bg-slate-200 text-slate-900",
                      Icon: Medal,
                    }
                  : {
                      border: "border-amber-700/50",
                      badge: "bg-amber-700 text-amber-50",
                      Icon: Award,
                    };
            const TierIcon = tier.Icon;
            return (
              <button
                key={entry.userId}
                type="button"
                onClick={() => navigate(`/profile/${entry.userId}`)}
                className={`text-left rounded-3xl border bg-white dark:bg-[#0e0a1b]/95 p-5 transition-transform hover:-translate-y-0.5 ${tier.border}`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${tier.badge}`}>
                    <TierIcon className="w-3.5 h-3.5" /> #{entry.rank}
                  </span>
                  {entry.gamesPlayed < 3 && (
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full border border-[var(--border)] text-[var(--muted)]">
                      Provisional
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 min-w-0">
                  <PixelAvatarBadge avatarKey={entry.avatarKey} size={48} />
                  <div className="min-w-0">
                    <div className="font-extrabold text-base truncate">{entry.displayName}</div>
                    <div className="text-[11px] font-mono text-[var(--muted)]">
                      ID: {entry.playerId || "—"}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-[var(--border)] text-center">
                  <div>
                    <div className="text-[10px] text-[var(--muted)] uppercase">Wins</div>
                    <div className="font-extrabold font-mono-tabular text-sm">{entry.wins}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--muted)] uppercase">Played</div>
                    <div className="font-extrabold font-mono-tabular text-sm">{entry.gamesPlayed}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--muted)] uppercase">Win %</div>
                    <div className="font-extrabold font-mono-tabular text-sm text-emerald-600 dark:text-emerald-400">
                      {entry.winRate}%
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Rankings Table / List */}
      <div className="rounded-3xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 overflow-hidden shadow-sm dark:shadow-none">
        <div className="px-5 py-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <h2 className="text-base font-extrabold">{selectedGameName}</h2>
          </div>
          <span className="text-xs font-mono-tabular text-[var(--muted)]">
            {data?.totalPlayers ?? 0} ranked player{data?.totalPlayers === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[var(--muted)] animate-pulse">
            Loading verified rankings...
          </div>
        ) : error ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-rose-500">{error}</p>
            <button type="button" onClick={() => void fetchLeaderboard()} className="btn fx-13 !rounded-xl !px-4">
              <span className="btn-label">Retry</span>
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Trophy className="w-10 h-10 mx-auto text-[var(--muted)] opacity-60" />
            <h3 className="text-base font-bold">No verified matches yet</h3>
            <p className="text-xs sm:text-sm text-[var(--muted)] max-w-md mx-auto">
              {searchQuery
                ? `No ranked players matched "${searchQuery}".`
                : "Play signed-in matches in this game & time window to appear on the official RAGNAROK leaderboard."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {entries.map((entry) => {
              const isSelf = user?.id === entry.userId;
              return (
                <button
                  key={entry.userId}
                  type="button"
                  onClick={() => navigate(`/profile/${entry.userId}`)}
                  className={`w-full text-left px-4 sm:px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition-colors hover:bg-violet-500/[0.06] ${
                    isSelf ? "bg-amber-500/10" : ""
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className={`w-9 h-9 rounded-xl font-mono-tabular text-xs font-extrabold flex items-center justify-center shrink-0 border ${
                        entry.rank === 1
                          ? "bg-amber-400/20 border-amber-400 text-amber-600 dark:text-amber-300"
                          : entry.rank === 2
                            ? "bg-slate-400/15 border-slate-400 text-slate-600 dark:text-slate-200"
                            : entry.rank === 3
                              ? "bg-orange-500/15 border-orange-500 text-orange-600 dark:text-orange-300"
                              : "bg-[var(--bg)] border-[var(--border)] text-[var(--muted)]"
                      }`}
                    >
                      #{entry.rank}
                    </span>

                    <PixelAvatarBadge avatarKey={entry.avatarKey} size={40} />

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-sm truncate">{entry.displayName}</span>
                        {isSelf && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            <UserCheck className="w-3 h-3" /> You
                          </span>
                        )}
                        {entry.gamesPlayed < 3 && (
                          <span className="hidden sm:inline-block rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] font-mono text-[var(--muted)]">
                            Provisional
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--muted)]">
                        ID: {entry.playerId || "—"} · Best {entry.bestScore}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4 sm:gap-6 text-right shrink-0 w-full sm:w-auto pt-1 sm:pt-0">
                    <div>
                      <div className="text-[10px] uppercase text-[var(--muted)]">Wins</div>
                      <div className="text-sm font-extrabold font-mono-tabular">{entry.wins}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-[var(--muted)]">Played</div>
                      <div className="text-sm font-bold font-mono-tabular">{entry.gamesPlayed}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-[var(--muted)]">Win Rate</div>
                      <div className="text-sm font-extrabold font-mono-tabular text-emerald-600 dark:text-emerald-400">
                        {entry.winRate}%
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {data && data.totalPages > 1 && (
          <div className="px-5 py-3.5 border-t border-[var(--border)] flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn fx-13 !min-h-[36px] !px-3 !rounded-xl !text-xs disabled:opacity-40"
            >
              <span className="btn-label inline-flex items-center gap-1">
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </span>
            </button>
            <span className="text-xs font-mono-tabular text-[var(--muted)]">
              Page {data.page} of {data.totalPages}
            </span>
            <button
              type="button"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
              className="btn fx-13 !min-h-[36px] !px-3 !rounded-xl !text-xs disabled:opacity-40"
            >
              <span className="btn-label inline-flex items-center gap-1">
                Next <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
