import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Eye } from "lucide-react";
import {
  DEFAULT_AVATAR_ID,
  getInitials,
  isValidRoomCode,
  normalizeRoomCode,
  sanitizeAvatarId,
} from "@ctp/shared";
import {
  LAST_AVATAR_KEY,
  LAST_NICKNAME_KEY,
  getSavedSessionToken,
  useSocket,
} from "../context/SocketContext";
import { useAuth } from "../auth/AuthContext";
import { AvatarPicker } from "../components/AvatarPicker";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { RoomWorkspace } from "./RoomWorkspace";
import { apiUrl } from "../utils/api";

interface RoomCheckResult {
  exists: boolean;
  code?: string;
  status?: "LOBBY" | "PLAYING" | "RESULTS";
  playerCount?: number;
  maxPlayers?: number;
  isFull?: boolean;
  gameName?: string;
}

export function JoinRoomPage() {
  const { code: routeCode } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { room, connected, joinRoom, reconnectRoom } = useSocket();
  const { user } = useAuth();

  const normalizedRouteCode = routeCode ? normalizeRoomCode(routeCode) : "";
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
  const [checking, setChecking] = useState(true);
  const [roomInfo, setRoomInfo] = useState<RoomCheckResult | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checkedCodeRef = useRef<string | null>(null);

  // Fetch room availability once per routeCode
  useEffect(() => {
    if (!normalizedRouteCode) {
      setChecking(false);
      return;
    }

    if (room && room.code === normalizedRouteCode) {
      setChecking(false);
      return;
    }

    if (!isValidRoomCode(normalizedRouteCode)) {
      setRoomInfo({ exists: false });
      setChecking(false);
      return;
    }

    if (checkedCodeRef.current === normalizedRouteCode && roomInfo !== null) {
      return;
    }

    let cancelled = false;
    checkedCodeRef.current = normalizedRouteCode;
    setChecking(true);

    fetch(apiUrl(`/api/rooms/${encodeURIComponent(normalizedRouteCode)}`))
      .then((r) => r.json())
      .then((data: RoomCheckResult) => {
        if (!cancelled) {
          setRoomInfo(data);
          setChecking(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRoomInfo({ exists: false });
          setChecking(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [normalizedRouteCode, room, roomInfo]);

  const [reconnecting, setReconnecting] = useState(() =>
    Boolean(
      normalizedRouteCode &&
        getSavedSessionToken(normalizedRouteCode) &&
        (!room || room.code !== normalizedRouteCode)
    )
  );

  // Attempt session token reconnect once socket connects (if token exists)
  useEffect(() => {
    if (!normalizedRouteCode || !connected) return;
    if (room && room.code === normalizedRouteCode) {
      setReconnecting(false);
      return;
    }
    const token = getSavedSessionToken(normalizedRouteCode);
    if (!token) {
      setReconnecting(false);
      return;
    }
    let active = true;
    setReconnecting(true);
    void reconnectRoom(normalizedRouteCode).finally(() => {
      if (active) setReconnecting(false);
    });
    return () => {
      active = false;
    };
  }, [normalizedRouteCode, connected, room, reconnectRoom]);

  if (room && (!normalizedRouteCode || room.code === normalizedRouteCode)) {
    return <RoomWorkspace room={room} />;
  }

  if (checking || reconnecting) {
    return (
      <div className="ctp-container py-16">
        <div className="max-w-md mx-auto ctp-card text-center py-10">
          <p className="text-sm font-mono-tabular text-[var(--muted)]">
            {reconnecting
              ? `Rejoining room ${normalizedRouteCode}...`
              : `Checking room ${normalizedRouteCode}...`}
          </p>
        </div>
      </div>
    );
  }

  if (!normalizedRouteCode || !roomInfo?.exists) {
    return (
      <div className="ctp-container py-16">
        <div className="max-w-md mx-auto ctp-card p-6 space-y-5 text-center">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Room not found</h1>
            <p className="text-sm text-[var(--muted)]">
              The code{" "}
              <span className="font-mono-tabular font-semibold text-[var(--text)]">
                {normalizedRouteCode || "—"}
              </span>{" "}
              does not match any active room or has expired.
            </p>
          </div>
          <button type="button" onClick={() => navigate("/")} className="ctp-btn-primary w-full">
            <ArrowLeft className="w-4 h-4" />
            <span>Go Home</span>
          </button>
        </div>
      </div>
    );
  }

  if (roomInfo.isFull) {
    const hasSavedToken = Boolean(getSavedSessionToken(normalizedRouteCode));
    return (
      <div className="ctp-container py-16">
        <div className="max-w-md mx-auto ctp-card p-6 space-y-5 text-center">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Room is full</h1>
            <p className="text-sm text-[var(--muted)]">
              Room{" "}
              <span className="font-mono-tabular font-semibold text-[var(--text)]">
                {normalizedRouteCode}
              </span>{" "}
              already has {roomInfo.playerCount}/{roomInfo.maxPlayers} players.
            </p>
          </div>
          {hasSavedToken && (
            <button
              type="button"
              onClick={() => void reconnectRoom(normalizedRouteCode)}
              className="ctp-btn-primary w-full"
            >
              <span>Rejoin Room</span>
            </button>
          )}
          <button type="button" onClick={() => navigate("/")} className="ctp-btn-secondary w-full">
            <ArrowLeft className="w-4 h-4" />
            <span>Go Home</span>
          </button>
        </div>
      </div>
    );
  }

  const isGameInProgress = roomInfo.status === "PLAYING";

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setJoining(true);
    const res = await joinRoom(normalizedRouteCode, nickname, avatarId);
    setJoining(false);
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
          <span>Go Home</span>
        </button>

        <div className="ctp-card p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Join Room</h1>
              <p className="text-sm text-[var(--muted)] mt-0.5">
                {roomInfo.gameName ?? "Party Game"} · {roomInfo.playerCount}/{roomInfo.maxPlayers} players
              </p>
            </div>
            <div className="font-mono-tabular text-xl font-bold tracking-widest px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)]">
              {normalizedRouteCode}
            </div>
          </div>

          {isGameInProgress && (
            <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-4 flex items-start gap-3 text-sm">
              <Eye className="w-4 h-4 mt-0.5 shrink-0" />
              <p className="text-[var(--muted)]">
                A round is already in progress. Join as a spectator now and you will play in the next game.
              </p>
            </div>
          )}

          <form onSubmit={handleJoin} className="space-y-4">
            {/* Compact Saved Identity Bar */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <PlayerAvatar
                  avatarId={avatarId}
                  initials={getInitials(nickname || "Player")}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-[11px] text-[var(--muted)]">Joining as</div>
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
                <label htmlFor="join-nickname-quick" className="block text-xs font-medium text-[var(--muted)]">
                  Enter Nickname (or set default in About / Sign in)
                </label>
                <input
                  id="join-nickname-quick"
                  type="text"
                  value={nickname}
                  onChange={(e) => {
                    setNickname(e.target.value);
                    setError(null);
                  }}
                  maxLength={16}
                  placeholder="2-16 characters"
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
                        initials={getInitials(nickname || "Player")}
                        size="xs"
                      />
                      <span>{nickname.trim() || "Preview"}</span>
                    </div>
                  </div>
                  <AvatarPicker
                    value={avatarId}
                    onChange={setAvatarId}
                    initialsPreview={getInitials(nickname || "Player")}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="join-nickname" className="block text-sm font-medium">
                    Nickname
                  </label>
                  <input
                    id="join-nickname"
                    type="text"
                    value={nickname}
                    onChange={(e) => {
                      setNickname(e.target.value);
                      setError(null);
                    }}
                    maxLength={16}
                    placeholder="2-16 characters"
                    required
                    className="ctp-input w-full"
                  />
                </div>
              </div>
            )}

            {error && (
              <p className="text-sm font-medium underline underline-offset-4" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={joining || nickname.trim().length < 2}
              className="btn fx-26 w-full !rounded-xl"
            >
              <span className="btn-label">
                <span>
                  {joining
                    ? "Joining..."
                    : isGameInProgress
                    ? "Join as Spectator"
                    : "Join Room"}
                </span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
