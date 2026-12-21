import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpDown,
  Building2,
  Dices,
  EyeOff,
  Flag,
  Gamepad2,
  Grid3x3,
  Link2,
  Plus,
  RotateCcw,
  ScanSearch,
  Search,
  Smile,
  Timer,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  FEATURE_FLAGS,
  PLANNED_GAME_CATALOG,
  SITE_CONFIG,
  extractRoomCode,
  type GameMeta,
} from "@ctp/shared";
import { apiUrl } from "../utils/api";
import {
  clearSavedRoomSession,
  getLastActiveRoomCode,
  useSocket,
} from "../context/SocketContext";

const DEFAULT_ENABLED_GAMES = PLANNED_GAME_CATALOG.filter((g) =>
  FEATURE_FLAGS.enabledGameIds.includes(g.id)
);

type HomeFilterTab = "all" | "social" | "board" | "quiz" | "solo";

const FILTER_TABS: Array<{ id: HomeFilterTab; label: string }> = [
  { id: "all", label: "All Games" },
  { id: "board", label: "Board & Strategy" },
  { id: "social", label: "Social & Words" },
  { id: "quiz", label: "Quiz & Visual" },
  { id: "solo", label: "Solo Friendly" },
];

function matchesFilter(game: GameMeta, tab: HomeFilterTab): boolean {
  if (tab === "all") return true;
  if (tab === "solo") return game.soloAllowed;
  if (tab === "board") {
    return game.id === "business-cities" || game.id === "dots-and-boxes" || game.id === "stopwatch";
  }
  if (tab === "social") {
    return game.id === "imposter" || game.id === "word-chain" || game.id === "emoji-decoder";
  }
  return (
    game.id === "trivia-blitz" ||
    game.id === "guess-the-logo" ||
    game.id === "flag-frenzy" ||
    game.id === "spot-the-difference" ||
    game.id === "higher-or-lower"
  );
}

const GAME_CARD_META: Record<string, { icon: LucideIcon; tag: string }> = {
  imposter: { icon: EyeOff, tag: "Social" },
  "word-chain": { icon: Link2, tag: "Words" },
  stopwatch: { icon: Timer, tag: "Timing" },
  "trivia-blitz": { icon: Zap, tag: "Quiz" },
  "guess-the-logo": { icon: ScanSearch, tag: "Logos" },
  "emoji-decoder": { icon: Smile, tag: "Emoji" },
  "flag-frenzy": { icon: Flag, tag: "Flags" },
  "spot-the-difference": { icon: Search, tag: "Spot" },
  "higher-or-lower": { icon: ArrowUpDown, tag: "Stats" },
  "business-cities": { icon: Building2, tag: "Board" },
  "dots-and-boxes": { icon: Grid3x3, tag: "Grid" },
};

interface PublicRoomSummary {
  code: string;
  gameId: string;
  gameName: string;
  playerCount: number;
  maxPlayers: number;
}

export function HomePage() {
  const navigate = useNavigate();
  const { room } = useSocket();

  const [games, setGames] = useState<GameMeta[]>(DEFAULT_ENABLED_GAMES);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [joinInput, setJoinInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [checkingJoin, setCheckingJoin] = useState(false);
  const [activeTab, setActiveTab] = useState<HomeFilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [verifiedRejoinCode, setVerifiedRejoinCode] = useState<string | null>(
    () => room?.code ?? getLastActiveRoomCode()
  );

  useEffect(() => {
    const candidate = room?.code ?? getLastActiveRoomCode();
    if (!candidate) {
      setVerifiedRejoinCode(null);
      return;
    }
    if (room?.code === candidate) {
      setVerifiedRejoinCode(candidate);
      return;
    }
    let active = true;
    fetch(apiUrl(`/api/rooms/${candidate}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { exists?: boolean } | null) => {
        if (!active) return;
        if (data?.exists) {
          setVerifiedRejoinCode(candidate);
        } else {
          clearSavedRoomSession(candidate);
          setVerifiedRejoinCode(null);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [room?.code]);

  useEffect(() => {
    let active = true;
    fetch(apiUrl("/api/games"))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: GameMeta[] | null) => {
        if (active && Array.isArray(data) && data.length > 0) {
          setGames(data);
        }
      })
      .catch(() => {});
    fetch(apiUrl("/api/rooms/public"))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PublicRoomSummary[] | null) => {
        if (active && Array.isArray(data)) {
          setPublicRooms(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games.filter((g) => {
      if (!matchesFilter(g, activeTab)) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q)
      );
    });
  }, [games, activeTab, searchQuery]);

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    const extracted = extractRoomCode(joinInput);
    if (!extracted) {
      setJoinError("Enter a valid 5-character room code or paste an invite link.");
      return;
    }

    setCheckingJoin(true);
    try {
      const res = await fetch(apiUrl(`/api/rooms/${extracted}`));
      if (res.ok) {
        const info = (await res.json()) as {
          exists?: boolean;
          isFull?: boolean;
        };
        if (!info.exists) {
          setJoinError("Room not found");
          return;
        }
        if (info.isFull) {
          setJoinError("Room is full");
          return;
        }
      }
      navigate(`/r/${extracted}`);
    } catch {
      navigate(`/r/${extracted}`);
    } finally {
      setCheckingJoin(false);
    }
  };

  const handleCodeChange = (raw: string) => {
    setJoinError(null);
    const extracted = extractRoomCode(raw);
    if (extracted && raw.includes("/r/")) {
      setJoinInput(extracted);
      return;
    }
    setJoinInput(raw.toUpperCase());
  };

  const handleSurpriseMe = () => {
    if (games.length === 0) return;
    const pick = games[Math.floor(Math.random() * games.length)]!;
    navigate(`/create?game=${encodeURIComponent(pick.id)}`);
  };

  return (
    <div className="ctp-container py-8 space-y-8">
      {verifiedRejoinCode && (
        <div
          data-testid="home-rejoin-banner"
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="text-sm text-[var(--text-primary)]">
            Active session in room{" "}
            <strong className="font-mono-tabular font-semibold">{verifiedRejoinCode}</strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="home-rejoin-btn"
              onClick={() => navigate(`/r/${verifiedRejoinCode}`)}
              className="ctp-btn-secondary px-4 text-sm"
            >
              <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
              <span>Rejoin {verifiedRejoinCode}</span>
            </button>
            {!room && (
              <button
                type="button"
                onClick={() => {
                  clearSavedRoomSession(verifiedRejoinCode);
                  setVerifiedRejoinCode(null);
                }}
                className="ctp-btn-secondary px-4 text-sm text-[var(--text-secondary)]"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {/* Clean Minimal Hero Section */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Hero Copy & Secondary Actions */}
          <div className="lg:col-span-6 space-y-4">
            <h1 className="text-[28px] sm:text-[40px] font-semibold tracking-tight leading-tight text-[var(--text-primary)]">
              {SITE_CONFIG.name}
            </h1>
            <p className="text-base text-[var(--text-secondary)] max-w-lg leading-relaxed">
              {SITE_CONFIG.tagline} Pick a game, share a 5-character room code, and play live with friends across phones and PCs.
            </p>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)] pt-1">
              <span>1. Pick Game</span>
              <span aria-hidden="true">·</span>
              <span>2. Share Code</span>
              <span aria-hidden="true">·</span>
              <span>3. Play Live</span>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate("/create")}
                className="ctp-btn-secondary px-4"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>Host New Room</span>
              </button>
              <button
                type="button"
                onClick={handleSurpriseMe}
                className="ctp-btn-secondary px-4"
              >
                <Dices className="w-4 h-4" strokeWidth={1.75} />
                <span>Surprise Me</span>
              </button>
            </div>
          </div>

          {/* Right Dominant Join With Code Card */}
          <div className="lg:col-span-6">
            <form
              onSubmit={handleJoinSubmit}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-6 space-y-4 shadow-sm"
              aria-label="Join room by code"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="home-join-code"
                  className="text-base font-semibold text-[var(--text-primary)]"
                >
                  Join with code
                </label>
                <span className="text-xs text-[var(--text-secondary)]">
                  5-character room code
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  id="home-join-code"
                  type="text"
                  value={joinInput}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  placeholder="Enter code or paste link"
                  autoComplete="off"
                  spellCheck={false}
                  className="ctp-input h-12 sm:h-14 min-w-0 w-full sm:flex-1 font-mono-tabular text-lg tracking-widest font-semibold"
                />
                <button
                  type="submit"
                  disabled={checkingJoin}
                  className="ctp-btn-primary h-12 sm:h-14 w-full sm:w-auto px-6 shrink-0 whitespace-nowrap text-base"
                >
                  <span>{checkingJoin ? "Checking..." : "Join Room"}</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              {joinError && (
                <p
                  className="text-sm font-semibold text-red-600 dark:text-red-400"
                  role="alert"
                >
                  {joinError}
                </p>
              )}

              {publicRooms.length > 0 && (
                <div className="pt-3 border-t border-[var(--border)] space-y-2">
                  <div className="text-xs font-semibold text-[var(--text-secondary)]">
                    Open Public Rooms ({publicRooms.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {publicRooms.map((r) => (
                      <button
                        key={r.code}
                        type="button"
                        onClick={() => navigate(`/r/${r.code}`)}
                        className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)] text-xs font-semibold flex items-center gap-2 transition-colors"
                      >
                        <span className="font-mono-tabular">{r.code}</span>
                        <span>{r.gameName}</span>
                        <span className="text-[var(--text-secondary)] font-mono-tabular">
                          {r.playerCount}/{r.maxPlayers}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      </section>

      {/* Filters, Search & Game Card Grid */}
      <section className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div className="flex items-baseline gap-2">
            <h2 className="text-[28px] font-semibold tracking-tight text-[var(--text-primary)]">
              Games
            </h2>
            <span className="text-sm text-[var(--text-secondary)] font-mono-tabular">
              {filteredGames.length} / {games.length}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
            <div className="relative w-full sm:w-56">
              <Search
                className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search games…"
                aria-label="Search games"
                className="ctp-input min-h-[44px] h-11 pl-10 pr-4 w-full text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Game categories">
              {FILTER_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold border transition-colors ${
                      active
                        ? "bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]"
                        : "bg-[var(--bg)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {filteredGames.length === 0 ? (
          <div className="ctp-card text-center py-12 space-y-4">
            <p className="text-sm text-[var(--text-secondary)]">
              No games match "{searchQuery}" in this category.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveTab("all");
                setSearchQuery("");
              }}
              className="ctp-btn-secondary"
            >
              Show All Games
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredGames.map((game) => {
              const cardMeta = GAME_CARD_META[game.id] ?? {
                icon: Gamepad2,
                tag: "Arcade",
              };
              const IconComponent = cardMeta.icon;

              return (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => navigate(`/create?game=${encodeURIComponent(game.id)}`)}
                  className="group h-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-6 text-left shadow-xs flex flex-col justify-between gap-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--border-hover)]"
                >
                  <div className="space-y-4">
                    {/* Icon + Single Neutral Tag */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="w-10 h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center shrink-0">
                        <IconComponent
                          className="w-5 h-5 text-[var(--text-primary)]"
                          strokeWidth={1.75}
                        />
                      </span>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full border border-[var(--border)] text-[var(--text-secondary)]">
                        {cardMeta.tag}
                      </span>
                    </div>

                    {/* Fixed-alignment Title + 2-line Clamped Description */}
                    <div className="space-y-2">
                      <h3 className="text-[20px] font-semibold tracking-tight leading-snug text-[var(--text-primary)] line-clamp-2 min-h-[28px]">
                        {game.name}
                      </h3>
                      <p className="text-sm text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                        {game.description}
                      </p>
                    </div>
                  </div>

                  {/* Pinned Footer */}
                  <div className="mt-auto pt-4 border-t border-[var(--border)] flex items-center justify-between text-sm">
                    <span className="inline-flex items-center gap-2 text-[var(--text-secondary)] font-mono-tabular">
                      <Users className="w-4 h-4" strokeWidth={1.75} />
                      {game.minPlayers}-{game.maxPlayers} players
                    </span>
                    <span className="inline-flex items-center gap-1 text-[var(--accent)] font-semibold transition-transform duration-150 group-hover:translate-x-0.5">
                      Create Room
                      <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
