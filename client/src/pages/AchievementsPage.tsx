import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Compass,
  Crown,
  Flame,
  Gamepad2,
  Gem,
  Gift,
  Handshake,
  LayoutGrid,
  Lock,
  Shield,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";

type AchievementCategory = "all" | "general" | "multiplayer" | "social" | "game_specific" | "special";

interface AchievementItem {
  id: string;
  title: string;
  description: string;
  category: Exclude<AchievementCategory, "all">;
  featured: boolean;
  accent: "gold" | "blue" | "ember" | "purple";
  target: number;
  progress: number;
  xp: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

interface AchievementsResponse {
  ok: boolean;
  level: number;
  currentXp: number;
  nextLevelXp: number;
  unlockedCount: number;
  totalCount: number;
  achievements: AchievementItem[];
  recentlyUnlocked: AchievementItem[];
}

const CATEGORY_TABS: Array<{
  id: AchievementCategory;
  label: string;
  Icon: typeof LayoutGrid;
}> = [
  { id: "all", label: "All", Icon: LayoutGrid },
  { id: "general", label: "General", Icon: Gamepad2 },
  { id: "multiplayer", label: "Multiplayer", Icon: Users },
  { id: "social", label: "Social", Icon: Handshake },
  { id: "game_specific", label: "Game-Specific", Icon: Star },
  { id: "special", label: "Special", Icon: Gift },
];

function AchievementEmblem({
  item,
  size = "md",
}: {
  item: AchievementItem;
  size?: "sm" | "md" | "lg";
}) {
  const dim = size === "lg" ? "w-14 h-14" : size === "sm" ? "w-10 h-10" : "w-12 h-12";
  const iconDim = size === "lg" ? "w-7 h-7" : size === "sm" ? "w-5 h-5" : "w-6 h-6";

  const palette = !item.unlocked && !item.featured
    ? {
        ring: "border-slate-500/35 bg-slate-800/70 text-slate-400",
        glow: "",
      }
    : item.accent === "gold"
      ? {
          ring: "border-amber-400/70 bg-gradient-to-br from-amber-500/30 via-yellow-500/15 to-amber-900/40 text-amber-300",
          glow: "shadow-[0_0_24px_rgba(245,158,11,0.35)]",
        }
      : item.accent === "blue"
        ? {
            ring: "border-sky-400/70 bg-gradient-to-br from-sky-500/30 via-cyan-500/15 to-indigo-900/40 text-sky-300",
            glow: "shadow-[0_0_24px_rgba(56,189,248,0.35)]",
          }
        : item.accent === "ember"
          ? {
              ring: "border-orange-400/75 bg-gradient-to-br from-orange-500/35 via-red-500/20 to-amber-950/50 text-orange-300",
              glow: "shadow-[0_0_26px_rgba(249,115,22,0.4)]",
            }
          : {
              ring: "border-violet-400/70 bg-gradient-to-br from-violet-500/30 via-fuchsia-500/15 to-purple-950/45 text-violet-300",
              glow: "shadow-[0_0_24px_rgba(168,85,247,0.35)]",
            };

  const Icon =
    item.id === "first-victory"
      ? Trophy
      : item.id === "social-butterfly"
        ? Users
        : item.id === "game-master"
          ? Crown
          : item.id === "rookie-gamer"
            ? Shield
            : item.id === "team-player"
              ? Handshake
              : item.id === "champion"
                ? Swords
                : item.id === "daily-player"
                  ? CalendarDays
                  : item.id === "arena-explorer"
                    ? Compass
                    : item.id === "unstoppable"
                      ? Flame
                      : !item.unlocked
                        ? Lock
                        : Star;

  return (
    <div
      className={`${dim} rounded-2xl border flex items-center justify-center shrink-0 ${palette.ring} ${palette.glow}`}
    >
      <Icon className={iconDim} />
    </div>
  );
}

export function AchievementsPage() {
  const { user, apiFetch, openLoginModal } = useAuth();
  const [category, setCategory] = useState<AchievementCategory>("all");
  const [showAllGrid, setShowAllGrid] = useState(false);
  const [data, setData] = useState<AchievementsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAchievements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/achievements");
      const json = (await res.json()) as AchievementsResponse & { error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error ?? "Unable to load achievements.");
      } else {
        setData(json);
      }
    } catch {
      setError("Network error while loading achievements.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadAchievements();
  }, [loadAchievements, user?.id]);

  const featured = useMemo(
    () => (data?.achievements ?? []).filter((a) => a.featured),
    [data]
  );

  const filteredCollection = useMemo(() => {
    const nonFeatured = (data?.achievements ?? []).filter((a) =>
      showAllGrid ? true : !a.featured
    );
    if (category === "all") return nonFeatured;
    return nonFeatured.filter((a) => a.category === category);
  }, [data, category, showAllGrid]);

  const recentlyUnlocked = data?.recentlyUnlocked ?? [];
  const xpPct = data
    ? Math.min(100, Math.round((data.currentXp / Math.max(1, data.nextLevelXp)) * 100))
    : 0;
  const xpRemaining = data ? Math.max(0, data.nextLevelXp - data.currentXp) : 500;

  return (
    <div className="ctp-container py-6 sm:py-8 max-w-6xl space-y-6">
      {/* Top Achievements Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-violet-500/35 bg-[#0c0818] p-5 sm:p-7 shadow-[0_0_44px_rgba(139,92,246,0.18)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 60% 100% at 72% 30%, rgba(139,92,246,0.34), transparent 68%), radial-gradient(ellipse 50% 90% at 15% 75%, rgba(168,85,247,0.22), transparent 65%)",
          }}
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border border-violet-400/50 bg-violet-500/20 flex items-center justify-center shadow-[0_0_24px_rgba(139,92,246,0.4)] shrink-0">
              <Trophy className="w-6 h-6 sm:w-7 sm:h-7 text-violet-300" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
                Achievements
              </h1>
              <p className="text-xs sm:text-sm text-violet-200/75 mt-0.5">
                Track your progress, unlock rewards and prove your skills.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => void loadAchievements()}
              className="btn fx-93 !min-h-[40px] !rounded-full !px-4 !border-violet-400/50 bg-[#150d2a]/90 !text-violet-100 shadow-[0_0_20px_rgba(139,92,246,0.25)]"
            >
              <span className="btn-label inline-flex items-center gap-2 font-mono-tabular text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5 text-violet-300" />
                <span>
                  {data ? `${data.unlockedCount} / ${data.totalCount} Unlocked` : "0 / 0 Unlocked"}
                </span>
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Player Level & XP Progression Card */}
      <div className="rounded-3xl border border-violet-200 dark:border-violet-500/30 bg-white dark:bg-[#0e0a1b]/95 p-4 sm:p-5 shadow-sm dark:shadow-[0_0_32px_rgba(139,92,246,0.12)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 shrink-0">
            {user ? (
              <PixelAvatarBadge avatarKey={user.avatarKey} size={52} />
            ) : (
              <div className="w-[52px] h-[52px] rounded-full border border-violet-400/40 bg-violet-500/15 flex items-center justify-center">
                <Trophy className="w-6 h-6 text-violet-400" />
              </div>
            )}
            <div>
              <div className="font-extrabold text-base sm:text-lg">
                {user ? user.displayName : "Guest Challenger"}
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-600 dark:text-violet-300">
                <Crown className="w-3.5 h-3.5 text-amber-500" />
                <span>Level {data?.level ?? 1}</span>
              </div>
            </div>
          </div>

          <div className="flex-1 max-w-xl space-y-1.5">
            <div className="flex items-center justify-between text-xs font-mono-tabular">
              <span className="font-bold">
                {(data?.currentXp ?? 0).toLocaleString()} / {(data?.nextLevelXp ?? 500).toLocaleString()} XP
              </span>
              <span className="text-[var(--muted)]">
                {xpRemaining.toLocaleString()} XP to next level →
              </span>
            </div>
            <div className="h-3 rounded-full bg-slate-200 dark:bg-[#1a1330] overflow-hidden border border-violet-500/20">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-purple-400 transition-all duration-500"
                style={{ width: `${xpPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <div className="flex items-center gap-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2">
                <Gift className="w-5 h-5 text-amber-500 shrink-0" />
                <div className="leading-tight">
                  <div className="text-xs font-extrabold text-amber-600 dark:text-amber-300">
                    Level {(data?.level ?? 1) + 1} Reward
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">Exclusive Badge</div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={openLoginModal}
                className="btn fx-50 !min-h-[40px] !rounded-full !px-5 !border-violet-500/70 !text-violet-700 dark:!text-violet-200"
              >
                <span className="btn-label">Sign In to Save XP</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="ctp-card p-10 text-center text-sm text-[var(--muted)] animate-pulse">
          Loading achievements...
        </div>
      ) : error ? (
        <div className="ctp-card p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-rose-500">{error}</p>
          <button
            type="button"
            onClick={() => void loadAchievements()}
            className="btn fx-13 !rounded-xl !px-4"
          >
            <span className="btn-label">Retry</span>
          </button>
        </div>
      ) : (
        <>
          {/* Featured Achievements (3 Cards) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
                <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                <span>Featured Achievements</span>
              </h2>
              <button
                type="button"
                onClick={() => setShowAllGrid((v) => !v)}
                className="btn fx-93 !min-h-[32px] !px-3 !py-1 !rounded-full !text-xs !normal-case !tracking-normal !border-[var(--border)]"
              >
                <span className="btn-label">{showAllGrid ? "Show Collection" : "View All →"}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {featured.map((item) => {
                const pct = Math.min(100, Math.round((item.progress / Math.max(1, item.target)) * 100));
                const cardBorder =
                  item.accent === "gold"
                    ? "border-amber-500/45 bg-gradient-to-br from-amber-500/10 via-white dark:via-[#120d22] to-white dark:to-[#0d0919]"
                    : item.accent === "blue"
                      ? "border-sky-500/45 bg-gradient-to-br from-sky-500/10 via-white dark:via-[#101228] to-white dark:to-[#0d0919]"
                      : "border-orange-500/45 bg-gradient-to-br from-orange-500/12 via-white dark:via-[#1b0d1b] to-white dark:to-[#0d0919]";

                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-transform hover:-translate-y-0.5 ${cardBorder}`}
                  >
                    <div className="flex items-start gap-3.5">
                      <AchievementEmblem item={item} size="lg" />
                      <div className="min-w-0">
                        <h3 className="font-extrabold text-base truncate">{item.title}</h3>
                        <p className="text-xs text-[var(--muted)] mt-0.5">{item.description}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      {item.unlocked ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            Unlocked
                            {item.unlockedAt
                              ? ` · ${new Date(item.unlockedAt).toLocaleDateString()}`
                              : ""}
                          </span>
                        </span>
                      ) : (
                        <div className="flex-1 space-y-1">
                          <div className="text-[11px] font-mono-tabular font-bold text-[var(--muted)]">
                            {item.progress} / {item.target}
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 dark:bg-[#1a1330] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-[11px] font-extrabold font-mono-tabular text-violet-700 dark:text-violet-200 shrink-0">
                        <Gem className="w-3 h-3 text-violet-400" />+{item.xp} XP
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Category Filter Pills (with btn fx-13 effects) */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {CATEGORY_TABS.map(({ id, label, Icon }) => {
                const active = category === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCategory(id)}
                    className={`btn fx-13 !min-h-[38px] !px-4 !py-1.5 !rounded-full !text-xs !normal-case !tracking-normal font-bold ${
                      active
                        ? "!border-violet-400/80 bg-gradient-to-r from-violet-600 to-fuchsia-600 !text-white shadow-[0_0_18px_rgba(139,92,246,0.35)]"
                        : "!border-[var(--border)] bg-white dark:bg-[#0e0a1b] !text-[var(--muted)] hover:!text-[var(--text)] hover:!border-violet-400/60"
                    }`}
                  >
                    <span className="btn-label inline-flex items-center gap-1.5">
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 6-Column Achievement Collection Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
              {filteredCollection.map((item) => {
                const pct = Math.min(100, Math.round((item.progress / Math.max(1, item.target)) * 100));
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-4 flex flex-col items-center text-center justify-between gap-3 transition-transform hover:-translate-y-0.5 ${
                      item.unlocked
                        ? "border-emerald-500/55 bg-white dark:bg-[#100d21] shadow-[0_0_22px_rgba(16,185,129,0.16)]"
                        : "border-[var(--border)] bg-white dark:bg-[#0d0919]/90"
                    }`}
                  >
                    <AchievementEmblem item={item} size="md" />

                    <div className="space-y-1">
                      <h3 className="font-bold text-sm leading-tight">{item.title}</h3>
                      <p className="text-[11px] text-[var(--muted)] leading-snug">
                        {item.description}
                      </p>
                    </div>

                    <div className="w-full space-y-2">
                      <div className="text-[10px] font-mono-tabular text-[var(--muted)]">
                        {item.progress} / {item.target}
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1a1330] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            item.unlocked
                              ? "bg-emerald-500"
                              : "bg-gradient-to-r from-violet-500 to-fuchsia-500"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-1">
                        {item.unlocked ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" /> Unlocked
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono text-[var(--muted)]">Locked</span>
                        )}
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-500/15 border border-violet-400/25 px-2 py-0.5 text-[10px] font-bold font-mono-tabular text-violet-700 dark:text-violet-200">
                          +{item.xp} XP
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Recently Unlocked Section */}
          <section className="rounded-2xl border border-[var(--border)] bg-white dark:bg-[#0e0a1b]/95 p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                <Zap className="w-4 h-4 text-violet-400" />
                <span>Recently Unlocked</span>
              </h2>
              <button
                type="button"
                onClick={() => {
                  setCategory("all");
                  setShowAllGrid(true);
                }}
                className="btn fx-93 !min-h-[30px] !px-3 !py-1 !rounded-full !text-xs !normal-case !tracking-normal !border-[var(--border)]"
              >
                <span className="btn-label">View All →</span>
              </button>
            </div>

            {recentlyUnlocked.length === 0 ? (
              <p className="text-xs text-[var(--muted)] py-2">
                Play matches and connect with friends to unlock your first achievements!
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {recentlyUnlocked.slice(0, 3).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 flex items-center gap-3"
                  >
                    <AchievementEmblem item={item} size="sm" />
                    <div className="min-w-0">
                      <div className="font-bold text-xs sm:text-sm truncate">{item.title}</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {item.unlockedAt
                          ? new Date(item.unlockedAt).toLocaleDateString()
                          : "Unlocked"}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
