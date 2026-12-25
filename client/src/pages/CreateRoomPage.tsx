import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Lock, Users } from "lucide-react";
import {
  DEFAULT_AVATAR_ID,
  FEATURE_FLAGS,
  PLANNED_GAME_CATALOG,
  getInitials,
  sanitizeAvatarId,
  type GameMeta,
} from "@ctp/shared";
import { LAST_AVATAR_KEY, LAST_NICKNAME_KEY, useSocket } from "../context/SocketContext";
import { useAuth } from "../auth/AuthContext";
import { AvatarPicker } from "../components/AvatarPicker";
import { HoverWords } from "../components/HowToPlayModal";
import { PlayerAvatar } from "../components/PlayerAvatar";
import {
  LOCKED_GAME_IDS,
  isSecretGamesUnlocked,
  unlockSecretGames,
} from "../utils/secretGames";

const DEFAULT_ENABLED_GAMES = PLANNED_GAME_CATALOG.filter((g) =>
  FEATURE_FLAGS.enabledGameIds.includes(g.id)
);

export function CreateRoomPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { createRoom } = useSocket();
  const { user } = useAuth();

  const [games, setGames] = useState<GameMeta[]>(DEFAULT_ENABLED_GAMES);
  const initialGame = searchParams.get("game") || DEFAULT_ENABLED_GAMES[0]?.id || "imposter";
  const [selectedGameId, setSelectedGameId] = useState(initialGame);
  const [nickname, setNickname] = useState(
    () => localStorage.getItem(LAST_NICKNAME_KEY)?.trim() || user?.displayName || ""
  );
  const [avatarId, setAvatarId] = useState(() =>
    sanitizeAvatarId(localStorage.getItem(LAST_AVATAR_KEY) ?? user?.avatarKey ?? DEFAULT_AVATAR_ID)
  );
  const [showIdentityMenu, setShowIdentityMenu] = useState(false);

  useEffect(() => {
    if (!nickname.trim() && user?.displayName) {
      setNickname(user.displayName);
    }
    if (!localStorage.getItem(LAST_AVATAR_KEY) && user?.avatarKey) {
      setAvatarId(sanitizeAvatarId(user.avatarKey));
    }
  }, [user]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secretUnlocked, setSecretUnlocked] = useState(() => isSecretGamesUnlocked());
  const [pwInput, setPwInput] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/games")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: GameMeta[] | null) => {
        if (active && Array.isArray(data) && data.length > 0) {
          setGames(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const selectedGame = games.find((g) => g.id === selectedGameId) ?? games[0];
  const isLockedGame = Boolean(selectedGame && LOCKED_GAME_IDS.has(selectedGame.id) && !secretUnlocked);

  const handleUnlock = (e: FormEvent) => {
    e.preventDefault();
    if (unlockSecretGames(pwInput)) {
      setSecretUnlocked(true);
      setPwInput("");
      setPwError(null);
    } else {
      setPwError("Incorrect password");
    }
  };

  if (isLockedGame) {
    return (
      <div className="ctp-container py-12">
        <div className="max-w-sm mx-auto ctp-card p-6 space-y-4">
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Lock className="w-5 h-5" /> Password Required
          </h1>
          <p className="text-xs text-[var(--muted)]">
            Enter the password to access {selectedGame.name}.
          </p>
          <form onSubmit={handleUnlock} className="space-y-3">
            <input
              type="password"
              value={pwInput}
              onChange={(e) => {
                setPwError(null);
                setPwInput(e.target.value);
              }}
              placeholder="Password"
              autoFocus
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            />
            {pwError && <p className="text-xs text-rose-500">{pwError}</p>}
            <button type="submit" className="ctp-btn-primary w-full py-2 text-sm font-semibold">
              Unlock
            </button>
            <button
              type="button"
              onClick={() => navigate("/")}
              className="ctp-btn-secondary w-full py-2 text-sm"
            >
              Back to Home
            </button>
          </form>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    const res = await createRoom(nickname, selectedGame.id, avatarId);
    setCreating(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    navigate(`/r/${res.code}`, { replace: true });
  };

  return (
    <div className="ctp-container py-12">
      <div className="max-w-lg mx-auto space-y-6">
        <button
          type="button"
          onClick={() => navigate("/")}
          className="ctp-btn-secondary min-h-[44px] px-4"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>

        <div className="ctp-card p-6 space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">Create Room</h1>
            <p className="text-sm text-[var(--muted)]">
              Enter your nickname to open a lobby as host.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <div className="fx-microchip text-sm font-semibold">{selectedGame.name}</div>
                <div className="text-xs text-[var(--muted)]">{selectedGame.description}</div>
              </div>
              <span className="text-xs font-mono-tabular text-[var(--muted)] inline-flex items-center gap-1 shrink-0 ml-3">
                <Users className="w-3.5 h-3.5" />
                {selectedGame.minPlayers}-{selectedGame.maxPlayers}
              </span>
            </div>
            {selectedGame.howToPlay && (
              <div className="border-t border-[var(--border)] pt-2.5 space-y-1.5 text-xs">
                <div className="fx-microchip text-xs font-semibold">About &amp; Rules</div>
                <p className="text-[var(--muted)] leading-relaxed">
                  <HoverWords text={selectedGame.howToPlay.summary} />
                </p>
                {selectedGame.howToPlay.steps.length > 0 && (
                  <ol className="list-decimal list-inside space-y-0.5 text-[var(--muted)]">
                    {selectedGame.howToPlay.steps.map((step, idx) => (
                      <li key={idx}>
                        <HoverWords text={step} />
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Compact Saved Identity Bar */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <PlayerAvatar
                  avatarId={avatarId}
                  initials={getInitials(nickname || "Host")}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-[11px] text-[var(--muted)]">Playing as</div>
                  <div className="text-sm font-semibold truncate">{nickname.trim() || "No name set"}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIdentityMenu((v) => !v)}
                className="ctp-btn-secondary min-h-[34px] px-3 text-xs font-semibold shrink-0"
              >
                {showIdentityMenu ? "Hide Menu" : "Change Avatar / Name"}
              </button>
            </div>

            {!nickname.trim() && !showIdentityMenu && (
              <div className="space-y-1.5">
                <label htmlFor="create-nickname-quick" className="block text-xs font-medium text-[var(--muted)]">
                  Enter Nickname (or set default in About / Sign in)
                </label>
                <input
                  id="create-nickname-quick"
                  type="text"
                  value={nickname}
                  onChange={(e) => {
                    setNickname(e.target.value);
                    setError(null);
                  }}
                  placeholder="2-16 characters"
                  maxLength={16}
                  required
                  className="ctp-input w-full"
                />
              </div>
            )}

            {showIdentityMenu && (
              <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-sm font-medium">Choose Avatar</label>
                    <div className="inline-flex items-center gap-2 text-xs text-[var(--muted)]">
                      <PlayerAvatar
                        avatarId={avatarId}
                        initials={getInitials(nickname || "Host")}
                        size="xs"
                      />
                      <span>{nickname.trim() || "Preview"}</span>
                    </div>
                  </div>
                  <AvatarPicker
                    value={avatarId}
                    onChange={setAvatarId}
                    initialsPreview={getInitials(nickname || "Host")}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="create-nickname" className="block text-sm font-medium">
                    Nickname
                  </label>
                  <input
                    id="create-nickname"
                    type="text"
                    value={nickname}
                    onChange={(e) => {
                      setNickname(e.target.value);
                      setError(null);
                    }}
                    placeholder="2-16 characters"
                    maxLength={16}
                    required
                    className="ctp-input w-full"
                  />
                </div>
              </div>
            )}

            {games.length > 1 && (
              <div className="space-y-2">
                <label htmlFor="create-game" className="block text-sm font-medium">
                  Game
                </label>
                <select
                  id="create-game"
                  value={selectedGame.id}
                  onChange={(e) => setSelectedGameId(e.target.value)}
                  className="ctp-input w-full"
                >
                  {games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.minPlayers}-{g.maxPlayers} players)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {error && (
              <p className="text-sm font-medium underline underline-offset-4" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={creating || nickname.trim().length < 2}
              className="btn fx-26 w-full !rounded-xl"
            >
              <span className="btn-label">
                <span>{creating ? "Creating room..." : "Create Room"}</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
