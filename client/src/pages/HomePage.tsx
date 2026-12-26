import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const GameMiniPreview = lazy(() =>
  import("../components/GameMiniPreview").then((m) => ({ default: m.GameMiniPreview }))
);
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
  Lock,
  Plus,
  RotateCcw,
  ScanSearch,
  Search,
  Share2,
  Smile,
  Sparkles,
  Timer,
  Unlock,
  Users,
  Zap,
} from "lucide-react";
import {
  FEATURE_FLAGS,
  PLANNED_GAME_CATALOG,
  SITE_CONFIG,
  extractRoomCode,
  type GameMeta,
} from "@ctp/shared";
import {
  BusinessCitiesCardArt,
  DotsBoxesCardArt,
  EmojiDecoderCardArt,
  FlagFrenzyCardArt,
  GuessLogoCardArt,
  HigherLowerCardArt,
  ImposterCardArt,
  SpotDifferenceCardArt,
  StopwatchCardArt,
  TriviaCardArt,
  WordChainCardArt,
} from "../components/GameArtwork";
import {
  LOCKED_GAME_IDS,
  isSecretGamesUnlocked,
  lockSecretGames,
  unlockSecretGames,
} from "../utils/secretGames";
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

const CARD_STYLES: Record<string, { borderHover: string; badge: string; tag: string }> = {
  imposter: {
    borderHover: "hover:border-indigo-500 hover:shadow-[0_10px_28px_rgba(99,102,241,0.12)]",
    badge: "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-400",
    tag: "Social",
  },
  "word-chain": {
    borderHover: "hover:border-emerald-500 hover:shadow-[0_10px_28px_rgba(16,185,129,0.12)]",
    badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-400",
    tag: "Words",
  },
  stopwatch: {
    borderHover: "hover:border-sky-500 hover:shadow-[0_10px_28px_rgba(14,165,233,0.12)]",
    badge: "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-400",
    tag: "Precision",
  },
  "trivia-blitz": {
    borderHover: "hover:border-violet-500 hover:shadow-[0_10px_28px_rgba(139,92,246,0.12)]",
    badge: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-400",
    tag: "Quiz",
  },
  "guess-the-logo": {
    borderHover: "hover:border-amber-500 hover:shadow-[0_10px_28px_rgba(245,158,11,0.12)]",
    badge: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-400",
    tag: "Visual",
  },
  "emoji-decoder": {
    borderHover: "hover:border-fuchsia-500 hover:shadow-[0_10px_28px_rgba(217,70,239,0.12)]",
    badge: "border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-400",
    tag: "Puzzle",
  },
  "flag-frenzy": {
    borderHover: "hover:border-teal-500 hover:shadow-[0_10px_28px_rgba(20,184,166,0.12)]",
    badge: "border-teal-500/30 bg-teal-500/10 text-teal-800 dark:text-teal-400",
    tag: "World",
  },
  "spot-the-difference": {
    borderHover: "hover:border-rose-500 hover:shadow-[0_10px_28px_rgba(244,63,94,0.12)]",
    badge: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400",
    tag: "Observation",
  },
  "higher-or-lower": {
    borderHover: "hover:border-orange-500 hover:shadow-[0_10px_28px_rgba(249,115,22,0.12)]",
    badge: "border-orange-500/30 bg-orange-500/10 text-orange-800 dark:text-orange-400",
    tag: "Stats",
  },
  "business-cities": {
    borderHover: "hover:border-blue-500 hover:shadow-[0_10px_28px_rgba(59,130,246,0.14)]",
    badge: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400",
    tag: "Board",
  },
  "dots-and-boxes": {
    borderHover: "hover:border-cyan-500 hover:shadow-[0_10px_28px_rgba(6,182,212,0.14)]",
    badge: "border-cyan-500/30 bg-cyan-500/10 text-cyan-800 dark:text-cyan-400",
    tag: "Strategy",
  },
  football: {
    borderHover: "hover:border-blue-600 hover:shadow-[0_10px_28px_rgba(37,99,235,0.14)]",
    badge: "border-blue-600/30 bg-blue-600/10 text-blue-700 dark:text-blue-400",
    tag: "Arena",
  },
  carrom: {
    borderHover: "hover:border-amber-600 hover:shadow-[0_10px_28px_rgba(217,119,6,0.14)]",
    badge: "border-amber-600/30 bg-amber-600/10 text-amber-800 dark:text-amber-400",
    tag: "Board",
  },
  tennis: {
    borderHover: "hover:border-sky-500 hover:shadow-[0_10px_28px_rgba(14,165,233,0.14)]",
    badge: "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-400",
    tag: "3D Sport",
  },
};

interface PublicRoomSummary {
  code: string;
  gameId: string;
  gameName: string;
  playerCount: number;
  maxPlayers: number;
}

function BorderBeam({ children }: { children: ReactNode }) {
  // Pure CSS: a spinning conic gradient sits behind an inset
  // inner panel, so only the sliver at the edge shows as a beam on hover.
  return (
    <div className="beam">
      <div className="beam-inner">{children}</div>
    </div>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { room } = useSocket();

  useEffect(() => {
    if (location.hash === "#discover-games") {
      const el = document.getElementById("discover-games");
      if (el) {
        window.requestAnimationFrame(() => {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
    }
  }, [location.hash]);

  const [games, setGames] = useState<GameMeta[]>(DEFAULT_ENABLED_GAMES);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [joinInput, setJoinInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<HomeFilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [hiddenUnlocked, setHiddenUnlocked] = useState(() => isSecretGamesUnlocked());
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [verifiedRejoinCode, setVerifiedRejoinCode] = useState<string | null>(
    () => room?.code ?? getLastActiveRoomCode()
  );
  const [previewGameId, setPreviewGameId] = useState<string | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const heldCardRef = useRef(false);

  const clearHoldPreview = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setPreviewGameId(null);
  };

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

  const visibleGames = useMemo(
    () => (hiddenUnlocked ? games : games.filter((g) => !LOCKED_GAME_IDS.has(g.id))),
    [games, hiddenUnlocked]
  );

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleGames.filter((g) => {
      if (!matchesFilter(g, activeTab)) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q)
      );
    });
  }, [visibleGames, activeTab, searchQuery]);

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    const extracted = extractRoomCode(joinInput);
    if (!extracted) {
      setJoinError("Enter a valid 5-character room code or paste an invite link.");
      return;
    }
    navigate(`/r/${extracted}`);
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
    if (visibleGames.length === 0) return;
    const pick = visibleGames[Math.floor(Math.random() * visibleGames.length)]!;
    navigate(`/create?game=${encodeURIComponent(pick.id)}`);
  };

  const handleUnlockSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (unlockSecretGames(unlockPassword)) {
      setHiddenUnlocked(true);
      setUnlockOpen(false);
      setUnlockPassword("");
      setUnlockError(null);
    } else {
      setUnlockError("Incorrect password");
    }
  };

  return (
    <div className="ctp-container py-6 sm:py-10 space-y-10">
      {verifiedRejoinCode && (
        <div
          data-testid="home-rejoin-banner"
          className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-sm">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span>
              You have an active session in room{" "}
              <strong className="font-mono-tabular">{verifiedRejoinCode}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="home-rejoin-btn"
              onClick={() => navigate(`/r/${verifiedRejoinCode}`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Rejoin Game</span>
            </button>
            {!room && (
              <button
                type="button"
                onClick={() => {
                  clearSavedRoomSession(verifiedRejoinCode);
                  setVerifiedRejoinCode(null);
                }}
                className="px-3 py-2 rounded-xl border border-[var(--border)] text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] transition"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {/* Engaging Interactive Arcade Hero */}
      <section
        id="hero-section"
        className="scroll-mt-20 relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[#070b1a] px-5 py-8 sm:px-10 sm:py-12 lg:min-h-[calc(100vh-8rem)] flex flex-col justify-center"
      >
        <img
          src="/hero-ragnarok.webp"
          srcSet="/hero-ragnarok-mobile.webp 640w, /hero-ragnarok.webp 1024w"
          sizes="(max-width: 640px) 100vw, 1100px"
          width={1024}
          height={576}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="async"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center"
        />
        {/* Subtle dark navy gradient overlay (25–40%) for text readability while preserving portal, purple clouds & emerald accents */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070b1a]/40 via-[#070b1a]/25 to-[#070b1a]/30"
        />

        <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
          {/* Left Hero Story & Quick Actions */}
          <div className="lg:col-span-7 space-y-5">
            <a
              href="https://t.me/GaminggClips"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-indigo-400/40 bg-[#070b1a]/75 text-white text-xs font-semibold hover:border-indigo-300 hover:text-indigo-200 transition-colors backdrop-blur-sm"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Developed by Ashutosh Pandey</span>
            </a>

            <div className="space-y-3">
              <h1
                data-text={SITE_CONFIG.name}
                style={{ ["--ink" as string]: "#ffffff" }}
                className="fx-grunge inline-block text-[40px] sm:text-[54px] lg:text-[62px] font-extrabold leading-[1.04]"
              >
                {SITE_CONFIG.name}
              </h1>
              <p
                style={{ ["--ink" as string]: "#f1f5f9" }}
                className="fx-spotlight text-sm sm:text-base font-semibold max-w-xl leading-relaxed"
              >
                {SITE_CONFIG.tagline} Jump straight into Monopoly-style Business, social deduction, word chains, trivia & arcade battles with friends across phones and PCs.
              </p>
            </div>

            {/* Quick 3-step guide strip */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-white">
              <div className="rounded-xl border border-white/15 bg-[#070b1a]/70 backdrop-blur-sm px-3 py-1.5 flex items-center gap-1.5">
                <Gamepad2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span className="font-medium whitespace-nowrap">1. Pick Game</span>
              </div>
              <div className="rounded-xl border border-white/15 bg-[#070b1a]/70 backdrop-blur-sm px-3 py-1.5 flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="font-medium whitespace-nowrap">2. Share Code</span>
              </div>
              <div className="rounded-xl border border-white/15 bg-[#070b1a]/70 backdrop-blur-sm px-3 py-1.5 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="font-medium whitespace-nowrap">3. Play Live</span>
              </div>
            </div>

            {/* Primary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigate("/create")}
                className="btn fx-26 !px-5 !rounded-xl shadow-lg shadow-indigo-950/50"
              >
                <span className="btn-label">
                  <Plus className="w-4 h-4" />
                  <span>Host New Room</span>
                </span>
              </button>
              <button
                type="button"
                onClick={handleSurpriseMe}
                className="ctp-btn-secondary px-4 bg-[#070b1a]/75 text-white border-white/25 hover:bg-[#070b1a]/90 backdrop-blur-sm"
              >
                <Dices className="w-4 h-4 text-indigo-400" />
                <span>Surprise Me</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  document.getElementById("discover-games")?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  })
                }
                className="ctp-btn-secondary px-4 bg-violet-600/25 text-violet-100 border-violet-400/35 hover:bg-violet-600/40 backdrop-blur-sm"
              >
                <span>Discover Games ↓</span>
              </button>
            </div>
          </div>

          {/* Right Join Room Card */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleJoinSubmit}
              className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md p-5 space-y-3.5 shadow-xl"
              aria-label="Join room by code"
            >
              <div className="flex items-center justify-between">
                <label htmlFor="home-join-code" className="text-sm font-bold">
                  Join with code
                </label>
                <span className="text-[11px] font-mono-tabular text-[var(--muted)]">
                  5-CHAR ROOM CODE
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="home-join-code"
                  type="text"
                  value={joinInput}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  placeholder="Code or link"
                  autoComplete="off"
                  spellCheck={false}
                  className="ctp-input min-w-0 w-full sm:flex-1 font-mono-tabular text-base tracking-widest font-bold"
                />
                <button type="submit" className="btn fx-26 w-full sm:w-auto !px-4 !rounded-xl shrink-0">
                  <span className="btn-label">
                    <span>Join Room</span>
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </button>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Tip: paste a full invite URL and we’ll extract the room code automatically.
              </p>
              {joinError && (
                <p className="text-sm font-medium text-rose-500" role="alert">
                  {joinError}
                </p>
              )}

              {publicRooms.length > 0 && (
                <div className="pt-2 border-t border-[var(--border)] space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Open Public Rooms ({publicRooms.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {publicRooms.map((r) => (
                      <button
                        key={r.code}
                        type="button"
                        onClick={() => navigate(`/r/${r.code}`)}
                        className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--text)] text-xs font-medium flex items-center gap-1.5 transition"
                      >
                        <span className="font-mono-tabular font-bold">{r.code}</span>
                        <span>{r.gameName}</span>
                        <span className="text-[var(--muted)] font-mono-tabular">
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

      {/* Second Section — Discover Games */}
      <section id="discover-games" className="scroll-mt-20 space-y-6 pt-2">
        <div className="space-y-4 border-b border-[var(--border)] pb-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-bold tracking-tight whitespace-nowrap">Choose a Game</h2>
              <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-semibold text-[var(--muted)] font-mono-tabular whitespace-nowrap">
                {filteredGames.length} / {games.length}
              </span>
            </div>

            <label
              className={`ctp-expanding-search self-start sm:self-auto ${
                searchQuery ? "has-value" : ""
              }`}
            >
              <Search className="w-4 h-4 text-[var(--muted)] shrink-0 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search games…"
                aria-label="Search games"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {FILTER_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-full text-xs font-semibold border transition-all whitespace-nowrap ${
                    active
                      ? "bg-[var(--text)] text-[var(--bg)] border-[var(--text)] shadow-sm"
                      : "bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)] hover:border-[var(--muted)]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                if (hiddenUnlocked) {
                  lockSecretGames();
                  setHiddenUnlocked(false);
                } else {
                  setUnlockError(null);
                  setUnlockPassword("");
                  setUnlockOpen(true);
                }
              }}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap ${
                hiddenUnlocked
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--muted)]"
              }`}
              title={hiddenUnlocked ? "Lock hidden games" : "Unlock hidden games"}
            >
              {hiddenUnlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{hiddenUnlocked ? "Unlocked" : "Secret"}</span>
            </button>
          </div>
        </div>

        {unlockOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <form
              onSubmit={handleUnlockSubmit}
              className="w-full max-w-xs rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Lock className="w-4 h-4" /> Enter Password
                </h3>
                <button
                  type="button"
                  onClick={() => setUnlockOpen(false)}
                  className="text-xs text-[var(--muted)] hover:text-[var(--text)]"
                >
                  Close
                </button>
              </div>
              <input
                type="password"
                value={unlockPassword}
                onChange={(e) => {
                  setUnlockError(null);
                  setUnlockPassword(e.target.value);
                }}
                placeholder="Password"
                autoFocus
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm focus:border-[var(--text)] focus:outline-none"
              />
              {unlockError && <p className="text-xs text-rose-500">{unlockError}</p>}
              <button type="submit" className="ctp-btn-primary w-full py-2 text-sm font-semibold">
                Unlock Games
              </button>
            </form>
          </div>
        )}

        {filteredGames.length === 0 ? (
          <div className="ctp-card text-center py-10 space-y-3">
            <p className="text-sm text-[var(--muted)]">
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
              const style = CARD_STYLES[game.id] ?? {
                borderHover: "hover:border-[var(--text)]",
                badge: "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]",
                tag: "Arcade",
              };
              return (
                <BorderBeam key={game.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setPreviewGameId(game.id)}
                    onMouseLeave={() => setPreviewGameId((cur) => (cur === game.id ? null : cur))}
                    onTouchStart={() => {
                      heldCardRef.current = false;
                      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
                      holdTimerRef.current = window.setTimeout(() => {
                        heldCardRef.current = true;
                        setPreviewGameId(game.id);
                      }, 240);
                    }}
                    onTouchEnd={clearHoldPreview}
                    onTouchCancel={clearHoldPreview}
                    onTouchMove={clearHoldPreview}
                    onClick={() => {
                      if (heldCardRef.current) {
                        heldCardRef.current = false;
                        return;
                      }
                      navigate(`/create?game=${encodeURIComponent(game.id)}`);
                    }}
                    className={`group ctp-game-card ctp-card-solid w-full h-full rounded-[12.5px] p-5 text-left flex flex-col justify-between gap-5 ${style.borderHover}`}
                  >
                  <div className="space-y-4">
                    {previewGameId === game.id ? (
                      <Suspense fallback={<div className="w-full h-32 rounded-xl border border-[var(--border)] bg-[var(--surface)]" />}>
                        <GameMiniPreview gameId={game.id} />
                      </Suspense>
                    ) : game.id === "imposter" ? (
                      <ImposterCardArt />
                    ) : game.id === "word-chain" ? (
                      <WordChainCardArt />
                    ) : game.id === "stopwatch" ? (
                      <StopwatchCardArt />
                    ) : game.id === "trivia-blitz" ? (
                      <TriviaCardArt />
                    ) : game.id === "guess-the-logo" ? (
                      <GuessLogoCardArt />
                    ) : game.id === "emoji-decoder" ? (
                      <EmojiDecoderCardArt />
                    ) : game.id === "flag-frenzy" ? (
                      <FlagFrenzyCardArt />
                    ) : game.id === "spot-the-difference" ? (
                      <SpotDifferenceCardArt />
                    ) : game.id === "higher-or-lower" ? (
                      <HigherLowerCardArt />
                    ) : game.id === "business-cities" ? (
                      <BusinessCitiesCardArt />
                    ) : game.id === "dots-and-boxes" ? (
                      <DotsBoxesCardArt />
                    ) : game.id === "football" ? (
                      <div className="w-full h-32 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center p-3">
                        <svg viewBox="0 0 220 100" className="w-full h-full" aria-hidden="true">
                          <rect x="10" y="10" width="200" height="80" rx="6" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
                          <line x1="110" y1="10" x2="110" y2="90" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
                          <circle cx="110" cy="50" r="16" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
                          <rect x="2" y="32" width="8" height="36" fill="none" stroke="#2563eb" strokeWidth="2" />
                          <rect x="210" y="32" width="8" height="36" fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="2" />
                          <circle cx="72" cy="48" r="9" fill="#2563eb" />
                          <circle cx="148" cy="52" r="9" fill="currentColor" fillOpacity="0.35" />
                          <circle cx="110" cy="50" r="6" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />
                        </svg>
                      </div>
                    ) : game.id === "carrom" ? (
                      <div className="w-full h-32 rounded-xl border border-[var(--border)] bg-[#0f3d24] flex items-center justify-center p-3">
                        <svg viewBox="0 0 120 120" className="h-24 w-24" aria-hidden="true">
                          <rect x="8" y="8" width="104" height="104" rx="10" fill="#c98f4e" stroke="#4a2a14" strokeWidth="8" />
                          <circle cx="20" cy="20" r="6" fill="#111" stroke="#1f7a46" strokeWidth="2" />
                          <circle cx="100" cy="20" r="6" fill="#111" stroke="#1f7a46" strokeWidth="2" />
                          <circle cx="20" cy="100" r="6" fill="#111" stroke="#1f7a46" strokeWidth="2" />
                          <circle cx="100" cy="100" r="6" fill="#111" stroke="#1f7a46" strokeWidth="2" />
                          <circle cx="60" cy="60" r="14" fill="none" stroke="#3a1e0a" strokeOpacity="0.4" strokeWidth="1.5" />
                          <circle cx="60" cy="60" r="4" fill="#d92b3a" />
                          <circle cx="51" cy="56" r="4" fill="#f4efe0" />
                          <circle cx="69" cy="56" r="4" fill="#202428" />
                          <circle cx="60" cy="92" r="5" fill="#f0d47a" stroke="#5a3a12" strokeWidth="1.5" />
                        </svg>
                      </div>
                    ) : game.id === "tennis" ? (
                      <div className="w-full h-32 rounded-xl border border-[var(--border)] bg-[#14181f] flex items-center justify-center p-3">
                        <svg viewBox="0 0 220 100" className="w-full h-full" aria-hidden="true">
                          <polygon points="55,15 165,15 200,88 20,88" fill="#2277c2" stroke="#ffffff" strokeWidth="2" />
                          <line x1="36" y1="52" x2="184" y2="52" stroke="#e2e8f0" strokeWidth="3" />
                          <line x1="110" y1="15" x2="110" y2="88" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="1.5" />
                          <circle cx="132" cy="40" r="5.5" fill="#ccff00" />
                        </svg>
                      </div>
                    ) : (
                      <div className="w-full h-32 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center">
                        <Gamepad2 className="w-8 h-8 text-[var(--muted)]" />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xl font-semibold tracking-tight flex items-center gap-2">
                          {game.id === "imposter" ? (
                            <EyeOff className="w-4 h-4 text-indigo-500" />
                          ) : game.id === "word-chain" ? (
                            <Link2 className="w-4 h-4 text-emerald-500" />
                          ) : game.id === "stopwatch" ? (
                            <Timer className="w-4 h-4 text-sky-500" />
                          ) : game.id === "trivia-blitz" ? (
                            <Zap className="w-4 h-4 text-violet-500" />
                          ) : game.id === "guess-the-logo" ? (
                            <ScanSearch className="w-4 h-4 text-amber-500" />
                          ) : game.id === "emoji-decoder" ? (
                            <Smile className="w-4 h-4 text-fuchsia-500" />
                          ) : game.id === "flag-frenzy" ? (
                            <Flag className="w-4 h-4 text-teal-500" />
                          ) : game.id === "spot-the-difference" ? (
                            <Search className="w-4 h-4 text-rose-500" />
                          ) : game.id === "higher-or-lower" ? (
                            <ArrowUpDown className="w-4 h-4 text-orange-500" />
                          ) : game.id === "business-cities" ? (
                            <Building2 className="w-4 h-4 text-blue-500" />
                          ) : game.id === "dots-and-boxes" ? (
                            <Grid3x3 className="w-4 h-4 text-cyan-500" />
                          ) : (
                            <Gamepad2 className="w-4 h-4" />
                          )}
                          <span>{game.name}</span>
                        </h3>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {game.soloAllowed && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]">
                              Solo OK
                            </span>
                          )}
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${style.badge}`}>
                            {style.tag}
                          </span>
                        </div>
                      </div>
                      <p className="text-sm text-[var(--muted)] leading-relaxed">
                        {game.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-[var(--border)] text-sm text-[var(--muted)]">
                    <span className="inline-flex items-center gap-2 font-mono-tabular">
                      <Users className="w-4 h-4" />
                      {game.minPlayers}-{game.maxPlayers} players
                    </span>
                    <span className="inline-flex items-center gap-1 text-[var(--text)] font-semibold transition-transform duration-200 group-hover:translate-x-1">
                      Create Room <ArrowRight className="w-4 h-4" />
                    </span>
                  </div>
                </button>
                </BorderBeam>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
