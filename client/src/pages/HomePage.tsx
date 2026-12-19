import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpDown,
  Building2,
  EyeOff,
  Flag,
  Gamepad2,
  Grid3x3,
  Link2,
  ScanSearch,
  Search,
  Smile,
  Sparkles,
  Timer,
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
import { apiUrl } from "../utils/api";

const DEFAULT_ENABLED_GAMES = PLANNED_GAME_CATALOG.filter((g) =>
  FEATURE_FLAGS.enabledGameIds.includes(g.id)
);

const CARD_STYLES: Record<string, { borderHover: string; badge: string }> = {
  imposter: {
    borderHover: "hover:border-indigo-500",
    badge: "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  },
  "word-chain": {
    borderHover: "hover:border-emerald-500",
    badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  stopwatch: {
    borderHover: "hover:border-sky-500",
    badge: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  "trivia-blitz": {
    borderHover: "hover:border-violet-500",
    badge: "border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
  "guess-the-logo": {
    borderHover: "hover:border-amber-500",
    badge: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  "emoji-decoder": {
    borderHover: "hover:border-fuchsia-500",
    badge: "border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400",
  },
  "flag-frenzy": {
    borderHover: "hover:border-teal-500",
    badge: "border-teal-500/30 bg-teal-500/10 text-teal-600 dark:text-teal-400",
  },
  "spot-the-difference": {
    borderHover: "hover:border-rose-500",
    badge: "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
  "higher-or-lower": {
    borderHover: "hover:border-orange-500",
    badge: "border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400",
  },
  "business-cities": {
    borderHover: "hover:border-blue-500",
    badge: "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  },
  "dots-and-boxes": {
    borderHover: "hover:border-cyan-500",
    badge: "border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  },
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

  const [games, setGames] = useState<GameMeta[]>(DEFAULT_ENABLED_GAMES);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [joinInput, setJoinInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);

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

  return (
    <div className="ctp-container py-12 space-y-12">
      {/* Hero with site title and large Join with code input */}
      <section className="space-y-8">
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--muted)]">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Zero sign-up · Instant room codes · Mobile & desktop</span>
          </div>
          <h1 className="text-[40px] sm:text-[48px] font-bold tracking-tight leading-[1.1]">
            {SITE_CONFIG.name}
          </h1>
          <p className="text-base text-[var(--muted)]">
            {SITE_CONFIG.tagline} Create a room, share a 5-character code or link, and play together on any device.
          </p>
        </div>

        <form
          onSubmit={handleJoinSubmit}
          className="ctp-card max-w-xl space-y-3"
          aria-label="Join room by code"
        >
          <label htmlFor="home-join-code" className="block text-sm font-semibold">
            Join with code
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="home-join-code"
              type="text"
              value={joinInput}
              onChange={(e) => handleCodeChange(e.target.value)}
              placeholder="Code or invite link"
              autoComplete="off"
              spellCheck={false}
              className="ctp-input flex-1 font-mono-tabular text-lg tracking-widest font-semibold"
            />
            <button type="submit" className="ctp-btn-primary sm:w-40 shrink-0">
              <span>Join Room</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          {joinError && (
            <p className="text-sm font-medium text-rose-500" role="alert">
              {joinError}
            </p>
          )}
        </form>

        {publicRooms.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Open Public Rooms
            </div>
            <div className="flex flex-wrap gap-2">
              {publicRooms.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => navigate(`/r/${r.code}`)}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--text)] text-xs font-medium flex items-center gap-2 transition"
                >
                  <span className="font-mono-tabular font-bold">{r.code}</span>
                  <span>{r.gameName}</span>
                  <span className="text-[var(--muted)] font-mono-tabular">
                    ({r.playerCount}/{r.maxPlayers})
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Game Grid */}
      <section className="space-y-5">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <h2 className="text-2xl font-semibold tracking-tight">Games</h2>
          <span className="text-sm text-[var(--muted)] font-mono-tabular">
            {games.length} {games.length === 1 ? "game" : "games"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {games.map((game) => {
            const style = CARD_STYLES[game.id] ?? {
              borderHover: "hover:border-[var(--text)]",
              badge: "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]",
            };
            return (
              <button
                key={game.id}
                type="button"
                onClick={() => navigate(`/create?game=${encodeURIComponent(game.id)}`)}
                className={`ctp-card-solid p-5 text-left flex flex-col justify-between gap-5 transition-colors ${style.borderHover}`}
              >
                <div className="space-y-4">
                  {game.id === "imposter" ? (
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
                          {game.id === "imposter"
                            ? "Social"
                            : game.id === "stopwatch"
                              ? "Precision"
                              : game.id === "trivia-blitz"
                                ? "Quiz"
                                : game.id === "guess-the-logo"
                                  ? "Visual"
                                  : game.id === "emoji-decoder"
                                    ? "Puzzle"
                                    : game.id === "flag-frenzy"
                                      ? "World"
                                      : game.id === "spot-the-difference"
                                        ? "Observation"
                                        : game.id === "higher-or-lower"
                                          ? "Stats"
                                          : "Arcade"}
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
                  <span className="inline-flex items-center gap-1 text-[var(--text)] font-medium">
                    Create Room <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
