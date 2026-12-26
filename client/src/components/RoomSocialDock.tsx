import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ConnectionState } from "livekit-client";
import {
  Check,
  Copy,
  HeadphoneOff,
  Headphones,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Send,
  Settings,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { useVoice } from "../context/VoiceContext";
import { copyToClipboard } from "../utils/clipboard";
import { useToast } from "./Toast";

type SocialPanel = "invite" | "friends" | "voice" | null;

interface FriendItem {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  online: boolean;
  friendsSince: string;
}

interface FriendRequestItem {
  id: string;
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  online: boolean;
  createdAt: string;
}

interface RoomSocialDockProps {
  roomCode: string;
  gameId: string;
  gameName: string;
  compact?: boolean;
}

export function RoomSocialDock({
  roomCode,
  gameId,
  gameName,
  compact = false,
}: RoomSocialDockProps) {
  const { user, apiFetch, openLoginModal } = useAuth();
  const { showToast } = useToast();
  const {
    activeChannel,
    connState,
    connectionQuality,
    muted,
    deafened,
    joiningId,
    liveParticipants,
    localVolumes,
    localMutedIds,
    setParticipantVolume,
    toggleLocalMute,
    joinChannel,
    leaveChannel,
    toggleMute,
    toggleDeafen,
    setSettingsOpen,
  } = useVoice();

  const roomVoiceId = `room:${roomCode.toUpperCase()}`;
  const isInRoomVoice = activeChannel?.id === roomVoiceId && connState !== ConnectionState.Disconnected;

  const [panel, setPanel] = useState<SocialPanel>(null);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const loadSocial = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiFetch("/api/friends");
      if (res.ok) {
        const data = (await res.json()) as {
          friends?: FriendItem[];
          incoming?: FriendRequestItem[];
        };
        setFriends(data.friends ?? []);
        setIncoming(data.incoming ?? []);
      }
    } catch {
      // ignore transient network errors inside game
    } finally {
      setLoading(false);
    }
  }, [apiFetch, user]);

  useEffect(() => {
    if (panel === "invite" || panel === "friends") {
      void loadSocial();
    }
  }, [panel, loadSocial]);

  const sortedFriends = useMemo(
    () =>
      [...friends].sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.displayName.localeCompare(b.displayName);
      }),
    [friends]
  );

  const onlineFriends = useMemo(() => sortedFriends.filter((f) => f.online), [sortedFriends]);

  const handleInviteFriend = async (friend: FriendItem) => {
    setBusyId(friend.userId);
    try {
      const res = await apiFetch("/api/friends/invite", {
        method: "POST",
        body: JSON.stringify({
          targetUserId: friend.userId,
          roomCode,
          gameId,
          gameName,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        delivered?: boolean;
        error?: string;
      };
      if (!res.ok) {
        showToast(data.error || "Could not send invite.", "error");
        return;
      }
      setInvitedIds((prev) => ({ ...prev, [friend.userId]: true }));
      showToast(
        data.delivered
          ? `Invite sent to ${friend.displayName}!`
          : `${friend.displayName} is offline — share room code ${roomCode}.`,
        data.delivered ? "success" : "info"
      );
    } catch {
      showToast("Network error while inviting friend.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptRequest = async (reqId: string) => {
    setBusyId(reqId);
    try {
      const res = await apiFetch(`/api/friends/requests/${reqId}/accept`, { method: "POST" });
      if (res.ok) {
        showToast("Friend request accepted!", "success");
        await loadSocial();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeclineRequest = async (reqId: string) => {
    setBusyId(reqId);
    try {
      const res = await apiFetch(`/api/friends/requests/${reqId}/decline`, { method: "POST" });
      if (res.ok) {
        await loadSocial();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyInviteLink = async () => {
    const ok = await copyToClipboard(`${window.location.origin}/r/${roomCode}`);
    if (ok) {
      setCopiedLink(true);
      showToast("Room invite link copied!", "success");
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const btnSize = compact
    ? "!min-h-[34px] !px-2.5 !py-1 !text-xs"
    : "!min-h-[42px] !px-3.5 !py-2 !text-xs sm:!text-sm";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setPanel("invite")}
          className={`btn fx-50 ${btnSize} !rounded-xl !border-violet-500/45 bg-violet-500/10 hover:!border-violet-400 !normal-case !tracking-normal font-medium`}
        >
          <span className="btn-label">
            <UserPlus className="w-4 h-4 text-violet-400" />
            <span>Invite Friends</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPanel("friends")}
          className={`btn fx-50 ${btnSize} !rounded-xl !border-[var(--border)] hover:!border-[var(--bink)] !normal-case !tracking-normal font-medium`}
        >
          <span className="btn-label">
            <Users className="w-4 h-4" />
            <span>Friends</span>
            {incoming.length > 0 && (
              <span className="ml-0.5 rounded-full bg-violet-600 text-white px-1.5 py-0.2 text-[10px] font-bold">
                {incoming.length}
              </span>
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPanel("voice")}
          className={`btn fx-50 ${btnSize} !rounded-xl ${
            isInRoomVoice
              ? "!border-emerald-400/60 bg-emerald-500/15"
              : "!border-[var(--border)] hover:!border-violet-400/60"
          } !normal-case !tracking-normal font-medium`}
        >
          <span className="btn-label">
            {isInRoomVoice ? (
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
            ) : (
              <Mic className="w-4 h-4 text-violet-400" />
            )}
            <span>Voice Chat</span>
            {isInRoomVoice ? (
              <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                {liveParticipants.length} Live
              </span>
            ) : (
              <span className="rounded-full bg-violet-500/20 border border-violet-400/35 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-violet-300">
                Live
              </span>
            )}
          </span>
        </button>
      </div>

      {/* Non-blocking In-Game Modal / Drawer */}
      {panel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPanel(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-violet-500/35 bg-[var(--surface)] shadow-[0_0_40px_rgba(139,92,246,0.22)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border)]">
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase tracking-wider text-violet-400 font-bold">
                  Room {roomCode} · {gameName}
                </div>
                <h2 className="text-base sm:text-lg font-extrabold truncate">
                  {panel === "invite"
                    ? "Invite Online Friends"
                    : panel === "friends"
                      ? "Friends Menu"
                      : "Voice Chat"}
                </h2>
              </div>

              <button
                type="button"
                aria-label="Close panel"
                onClick={() => setPanel(null)}
                className="rounded-xl border border-[var(--border)] p-2 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-4">
              {panel === "voice" ? (
                <div className="space-y-4 py-1">
                  <div className="relative rounded-2xl border border-purple-300 dark:border-purple-500/35 bg-purple-50/90 dark:bg-[linear-gradient(150deg,rgba(28,15,52,0.75),rgba(10,7,20,0.9))] p-5 text-center space-y-3 overflow-hidden shadow-[0_0_35px_rgba(139,92,246,0.14)]">
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-purple-400 to-transparent opacity-80" />
                    <div className="mx-auto w-14 h-14 rounded-2xl bg-purple-500/15 dark:bg-purple-500/20 border border-purple-400/45 flex items-center justify-center text-purple-700 dark:text-purple-200 shadow-[0_0_24px_rgba(168,85,247,0.25)]">
                      {isInRoomVoice ? (
                        <Radio className="w-7 h-7 text-emerald-500 dark:text-emerald-400 animate-pulse" />
                      ) : (
                        <Headphones className="w-7 h-7" />
                      )}
                    </div>

                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-500/15 dark:bg-purple-500/20 border border-purple-400/40 px-3 py-0.5 text-[10px] font-mono uppercase tracking-widest text-purple-700 dark:text-purple-200">
                        {isInRoomVoice
                          ? `${connState === ConnectionState.Connected ? "Connected" : "Connecting"} · ${connectionQuality}`
                          : "LiveKit WebRTC · Squad Audio"}
                      </span>
                      <h3 className="text-lg font-black text-[var(--text)]">
                        <span className="fx-microchip !p-0 !border-0 !text-lg">
                          Room {roomCode} Voice Chat
                        </span>
                      </h3>
                      <p className="text-xs text-[var(--muted)] max-w-md mx-auto">
                        Talk live with your squad while playing {gameName}. Voice stays connected across rounds and pages.
                      </p>
                    </div>

                    {!user ? (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPanel(null);
                            openLoginModal();
                          }}
                          className="btn fx-26 !rounded-xl !px-5 !py-2.5 !text-xs font-bold"
                          style={
                            {
                              "--bink": "#9333ea",
                              "--bsurf": "#140b24",
                              color: "#ffffff",
                              borderColor: "rgba(192,132,252,0.65)",
                            } as React.CSSProperties
                          }
                        >
                          <span className="btn-label">Sign in to Join Voice</span>
                        </button>
                      </div>
                    ) : !isInRoomVoice ? (
                      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                        <button
                          type="button"
                          disabled={joiningId === roomVoiceId}
                          onClick={() =>
                            void joinChannel({
                              id: roomVoiceId,
                              name: `Room ${roomCode} Voice`,
                              description: `Squad voice for ${gameName}`,
                              maxParticipants: 24,
                            })
                          }
                          className="btn fx-26 !rounded-xl !px-5 !py-2.5 !text-xs font-bold shadow-[0_0_24px_rgba(168,85,247,0.35)]"
                          style={
                            {
                              "--bink": "#9333ea",
                              "--bsurf": "#140b24",
                              color: "#ffffff",
                              borderColor: "rgba(192,132,252,0.7)",
                            } as React.CSSProperties
                          }
                        >
                          <span className="btn-label inline-flex items-center gap-2">
                            <Mic className="w-4 h-4" />
                            {joiningId === roomVoiceId ? "Connecting…" : "Join Squad Voice"}
                          </span>
                        </button>

                        <Link
                          to="/voice"
                          onClick={() => setPanel(null)}
                          className="btn fx-50 !rounded-xl !px-4 !py-2.5 !text-xs font-bold"
                          style={
                            {
                              "--bink": "#a855f7",
                              "--bsurf": "#160d28",
                              color: "#e9d5ff",
                              borderColor: "rgba(168,85,247,0.35)",
                            } as React.CSSProperties
                          }
                        >
                          <span className="btn-label">Open Voice Hub</span>
                        </Link>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void toggleMute()}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                            muted
                              ? "border-red-400/50 bg-red-500/20 text-red-200"
                              : "border-white/15 bg-white/10 text-white hover:bg-white/15"
                          }`}
                        >
                          {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-emerald-400" />}
                          {muted ? "Unmute" : "Mute"}
                        </button>

                        <button
                          type="button"
                          onClick={() => void toggleDeafen()}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                            deafened
                              ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                              : "border-white/15 bg-white/10 text-white hover:bg-white/15"
                          }`}
                        >
                          {deafened ? <HeadphoneOff className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
                          {deafened ? "Undeafen" : "Deafen"}
                        </button>

                        <button
                          type="button"
                          onClick={() => setSettingsOpen(true)}
                          className="px-3 py-2 rounded-xl border border-white/15 bg-white/10 text-white/85 hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                        >
                          <Settings className="w-3.5 h-3.5" />
                          Audio
                        </button>

                        <button
                          type="button"
                          onClick={() => void leaveChannel()}
                          className="px-3.5 py-2 rounded-xl border border-red-500/50 bg-red-600/80 hover:bg-red-600 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                        >
                          <PhoneOff className="w-3.5 h-3.5" />
                          Leave
                        </button>
                      </div>
                    )}
                  </div>

                  {isInRoomVoice ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-purple-300/80 px-1">
                        <span>Connected Squad ({liveParticipants.length})</span>
                        <span>Client-local volume</span>
                      </div>
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                        {liveParticipants.map((p) => {
                          const isLocalMuted = Boolean(localMutedIds[p.identity]);
                          const vol = localVolumes[p.identity] ?? 100;
                          return (
                            <div
                              key={p.identity}
                              className={`rounded-xl border p-3 space-y-2 transition-all ${
                                p.isSpeaking
                                  ? "border-emerald-400/70 bg-emerald-500/10 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                                  : "border-[var(--border)] bg-[var(--bg)]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <PixelAvatarBadge avatarKey={p.avatarKey} size={32} />
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold truncate flex items-center gap-1.5">
                                      {p.displayName}
                                      {p.isLocal && (
                                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-purple-500/25 text-purple-300">
                                          You
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-[var(--muted)]">
                                      {p.isSpeaking ? "Speaking" : p.isMicEnabled ? "Mic On" : "Muted"}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2">
                                  {p.isSpeaking && (
                                    <div className="flex items-end gap-0.5 h-3.5" aria-label="Speaking">
                                      <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.55s_infinite]" style={{ height: "65%" }} />
                                      <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.45s_infinite_0.1s]" style={{ height: "100%" }} />
                                      <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.6s_infinite_0.2s]" style={{ height: "75%" }} />
                                    </div>
                                  )}
                                  {!p.isLocal && (
                                    <button
                                      type="button"
                                      onClick={() => toggleLocalMute(p.identity)}
                                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border inline-flex items-center gap-1 ${
                                        isLocalMuted
                                          ? "border-red-400/50 bg-red-500/20 text-red-200"
                                          : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                                      }`}
                                    >
                                      {isLocalMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                                      {isLocalMuted ? "Unmute" : "Local Mute"}
                                    </button>
                                  )}
                                </div>
                              </div>

                              {!p.isLocal && (
                                <div className="flex items-center gap-2">
                                  <Volume2 className="w-3 h-3 text-purple-400 shrink-0" />
                                  <input
                                    type="range"
                                    min={0}
                                    max={200}
                                    value={vol}
                                    onChange={(e) => setParticipantVolume(p.identity, Number(e.target.value))}
                                    className="flex-1 accent-purple-500 h-1.5"
                                    aria-label={`Volume for ${p.displayName}`}
                                  />
                                  <span className="text-[10px] font-mono text-[var(--muted)] w-8 text-right">{vol}%</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
                      <div className="rounded-xl border border-purple-500/25 bg-[var(--bg)] p-3 space-y-1 hover:border-purple-400/55 transition">
                        <Mic className="w-4 h-4 text-purple-400" />
                        <div className="text-xs font-bold">Push-to-Talk</div>
                        <p className="text-[11px] text-[var(--muted)]">Low-latency mic &amp; open-mic modes.</p>
                      </div>
                      <div className="rounded-xl border border-purple-500/25 bg-[var(--bg)] p-3 space-y-1 hover:border-purple-400/55 transition">
                        <Volume2 className="w-4 h-4 text-purple-400" />
                        <div className="text-xs font-bold">Per-Player Volume</div>
                        <p className="text-[11px] text-[var(--muted)]">Mute or adjust any teammate.</p>
                      </div>
                      <div className="rounded-xl border border-purple-500/25 bg-[var(--bg)] p-3 space-y-1 hover:border-purple-400/55 transition">
                        <Users className="w-4 h-4 text-purple-400" />
                        <div className="text-xs font-bold">Squad Channels</div>
                        <p className="text-[11px] text-[var(--muted)]">Auto-syncs with your game room.</p>
                      </div>
                    </div>
                  )}
                </div>
              ) : !user ? (
                <div className="text-center space-y-3 py-4">
                  <Users className="w-8 h-8 mx-auto text-violet-400" />
                  <div className="text-sm font-bold">Sign in to use Friends &amp; Invites</div>
                  <p className="text-xs text-[var(--muted)] max-w-xs mx-auto">
                    Sign in to invite online friends directly into this room, or copy the room link below.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPanel(null);
                        openLoginModal();
                      }}
                      className="btn fx-26 !rounded-xl !px-4 !text-xs"
                    >
                      <span className="btn-label">Sign in</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink()}
                      className="btn fx-50 !rounded-xl !px-4 !text-xs !border-[var(--border)]"
                    >
                      <span className="btn-label">
                        {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedLink ? "Copied Link" : "Copy Room Link"}</span>
                      </span>
                    </button>
                  </div>
                </div>
              ) : panel === "invite" ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5">
                    <div className="text-xs text-[var(--muted)]">
                      <span className="font-bold text-emerald-400">{onlineFriends.length} online</span> ·{" "}
                      <span>{friends.length} total friends</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink()}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-300 hover:text-violet-200"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? "Link Copied" : "Copy Invite Link"}</span>
                    </button>
                  </div>

                  {loading ? (
                    <div className="py-8 text-center text-xs text-[var(--muted)] animate-pulse">
                      Loading your friends...
                    </div>
                  ) : sortedFriends.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center space-y-2.5">
                      <p className="text-xs text-[var(--muted)]">
                        You haven&apos;t added any friends yet. Add friends by their Player ID or username to invite them directly!
                      </p>
                      <Link
                        to="/friends"
                        onClick={() => setPanel(null)}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-300 hover:underline"
                      >
                        <UserPlus className="w-3.5 h-3.5" /> Open Friends Page
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {sortedFriends.map((f) => {
                        const invited = Boolean(invitedIds[f.userId]);
                        return (
                          <div
                            key={f.userId}
                            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="relative shrink-0">
                                <PixelAvatarBadge avatarKey={f.avatarKey} size={38} />
                                <span
                                  className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[var(--bg)] ${
                                    f.online ? "bg-emerald-500" : "bg-slate-500"
                                  }`}
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-sm font-bold truncate">{f.displayName}</span>
                                  {f.playerId && (
                                    <span className="shrink-0 rounded bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] text-violet-300">
                                      ID: {f.playerId}
                                    </span>
                                  )}
                                </div>
                                <div className={`text-[11px] ${f.online ? "text-emerald-400 font-semibold" : "text-[var(--muted)]"}`}>
                                  {f.online ? "Online now" : "Offline"}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={busyId === f.userId || invited}
                              onClick={() => void handleInviteFriend(f)}
                              className={`btn ${invited ? "fx-50 !border-emerald-500/40 !text-emerald-400" : "fx-26"} !min-h-[34px] !px-3 !py-1 !rounded-xl !text-xs shrink-0`}
                            >
                              <span className="btn-label">
                                {invited ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                                <span>{invited ? "Invited" : "Invite"}</span>
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                /* Friends Menu Panel */
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs text-[var(--muted)]">
                      Your Player ID:{" "}
                      <span className="font-mono font-bold text-violet-300">{user.playerId}</span>
                    </div>
                    <Link
                      to="/friends"
                      onClick={() => setPanel(null)}
                      className="text-xs font-bold text-violet-300 hover:underline"
                    >
                      Manage &amp; Add Friends →
                    </Link>
                  </div>

                  {incoming.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-violet-300">
                        Pending Requests ({incoming.length})
                      </div>
                      {incoming.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PixelAvatarBadge avatarKey={r.avatarKey} size={34} />
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{r.displayName}</div>
                              {r.playerId && (
                                <div className="font-mono text-[10px] text-[var(--muted)]">ID: {r.playerId}</div>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => void handleAcceptRequest(r.id)}
                              className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 text-[11px] font-bold"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => void handleDeclineRequest(r.id)}
                              className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] font-semibold hover:text-rose-400"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {loading ? (
                    <div className="py-6 text-center text-xs text-[var(--muted)] animate-pulse">
                      Loading friends...
                    </div>
                  ) : sortedFriends.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-xs text-[var(--muted)]">
                      No friends yet. Open the Friends page to search by Player ID or username!
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                        Friends ({sortedFriends.length})
                      </div>
                      {sortedFriends.map((f) => (
                        <div
                          key={f.userId}
                          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative shrink-0">
                              <PixelAvatarBadge avatarKey={f.avatarKey} size={36} />
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[var(--bg)] ${
                                  f.online ? "bg-emerald-500" : "bg-slate-500"
                                }`}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-sm font-bold truncate">{f.displayName}</span>
                                {f.playerId && (
                                  <span className="font-mono text-[10px] text-violet-300">ID: {f.playerId}</span>
                                )}
                              </div>
                              <div className={`text-[11px] ${f.online ? "text-emerald-400 font-semibold" : "text-[var(--muted)]"}`}>
                                {f.online ? "Online" : "Offline"}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={busyId === f.userId || Boolean(invitedIds[f.userId])}
                            onClick={() => void handleInviteFriend(f)}
                            className="btn fx-50 !min-h-[32px] !px-2.5 !py-1 !rounded-lg !border-[var(--border)] !text-[11px] !normal-case !tracking-normal shrink-0"
                          >
                            <span className="btn-label">
                              {invitedIds[f.userId] ? "Invited" : "Invite"}
                            </span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
