import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteTrack,
} from "livekit-client";
import {
  Crown,
  HeadphoneOff,
  Headphones,
  Link as LinkIcon,
  Lock,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Trash2,
  Users,
  Volume2,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { GROUP_ICON_OPTIONS, GroupIconBadge } from "../components/GroupIconBadge";
import { HelixLoader } from "../components/HelixLoader";
import { useToast } from "../components/Toast";
import { useSocket } from "../context/SocketContext";
import { copyToClipboard } from "../utils/clipboard";

type VoiceVisibility = "public" | "private";

interface VoiceParticipantSummary {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  joinedAt: string;
}

interface VoiceChannelSummary {
  id: string;
  name: string;
  description: string;
  iconKey: string;
  visibility: VoiceVisibility;
  maxParticipants: number;
  ownerId: string;
  ownerDisplayName: string;
  ownerAvatarKey: string;
  inviteCode?: string;
  isOwner: boolean;
  isMember: boolean;
  activeCount: number;
  activeParticipants: VoiceParticipantSummary[];
  createdAt: string;
}

interface LiveParticipantView {
  identity: string;
  displayName: string;
  playerId: string;
  avatarKey: string;
  isLocal: boolean;
  isMicEnabled: boolean;
  isSpeaking: boolean;
  connectionQuality: string;
}

function parseParticipantMeta(raw?: string): { playerId: string; avatarKey: string } {
  if (!raw) return { playerId: "", avatarKey: "pixel-1" };
  try {
    const parsed = JSON.parse(raw) as { playerId?: unknown; avatarKey?: unknown };
    return {
      playerId: typeof parsed.playerId === "string" ? parsed.playerId : "",
      avatarKey: typeof parsed.avatarKey === "string" ? parsed.avatarKey : "pixel-1",
    };
  } catch {
    return { playerId: "", avatarKey: "pixel-1" };
  }
}

function buildParticipantView(p: Participant, isLocal: boolean): LiveParticipantView {
  const meta = parseParticipantMeta(p.metadata);
  return {
    identity: p.identity,
    displayName: p.name || "Player",
    playerId: meta.playerId,
    avatarKey: meta.avatarKey,
    isLocal,
    isMicEnabled: p.isMicrophoneEnabled,
    isSpeaking: p.isSpeaking,
    connectionQuality: String(p.connectionQuality || "good"),
  };
}

export function VoiceChannelsPage() {
  const { user, apiFetch, openLoginModal } = useAuth();
  const { showToast } = useToast();
  const { subscribeVoiceUpdated, emitVoiceJoin, emitVoiceLeave } = useSocket();
  const [searchParams, setSearchParams] = useSearchParams();

  const [channels, setChannels] = useState<VoiceChannelSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | "public" | "private">("all");

  // Create Channel modal
  const [createOpen, setCreateOpen] = useState(false);
  const [cName, setCName] = useState("");
  const [cDesc, setCDesc] = useState("");
  const [cVisibility, setCVisibility] = useState<VoiceVisibility>("public");
  const [cMax, setCMax] = useState(8);
  const [cIcon, setCIcon] = useState("shield");
  const [creating, setCreating] = useState(false);
  const [cError, setCError] = useState<string | null>(null);

  // Active Voice Room (LiveKit)
  const roomRef = useRef<Room | null>(null);
  const audioHostRef = useRef<HTMLDivElement | null>(null);
  const deafenedRef = useRef(false);

  const [activeChannel, setActiveChannel] = useState<VoiceChannelSummary | null>(null);
  const [connState, setConnState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [liveParticipants, setLiveParticipants] = useState<LiveParticipantView[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadChannels = useCallback(async () => {
    try {
      const res = await apiFetch("/api/voice/channels");
      const data = await res.json();
      if (data.ok && Array.isArray(data.channels)) {
        setChannels(data.channels);
      }
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels, user?.id]);

  useEffect(() => {
    return subscribeVoiceUpdated(() => {
      void loadChannels();
    });
  }, [subscribeVoiceUpdated, loadChannels]);

  const syncParticipantsFromRoom = useCallback((room: Room | null) => {
    if (!room) {
      setLiveParticipants([]);
      return;
    }
    const list: LiveParticipantView[] = [buildParticipantView(room.localParticipant, true)];
    for (const remote of room.remoteParticipants.values()) {
      list.push(buildParticipantView(remote, false));
    }
    setLiveParticipants(list);
  }, []);

  const cleanupRoom = useCallback(
    async (notifyServer = true) => {
      const currentRoom = roomRef.current;
      const currentChannel = activeChannel;
      roomRef.current = null;

      if (currentRoom) {
        try {
          currentRoom.removeAllListeners();
          await currentRoom.disconnect();
        } catch {
          // ignore
        }
      }
      if (audioHostRef.current) {
        audioHostRef.current.innerHTML = "";
      }
      setConnState(ConnectionState.Disconnected);
      setLiveParticipants([]);
      setMuted(false);
      setDeafened(false);
      deafenedRef.current = false;
      setActiveChannel(null);

      if (notifyServer && currentChannel) {
        emitVoiceLeave(currentChannel.id);
        try {
          await apiFetch(`/api/voice/channels/${encodeURIComponent(currentChannel.id)}/leave`, {
            method: "POST",
          });
        } catch {
          // ignore
        }
        void loadChannels();
      }
    },
    [activeChannel, apiFetch, emitVoiceLeave, loadChannels]
  );

  useEffect(() => {
    return () => {
      const r = roomRef.current;
      if (r) {
        r.removeAllListeners();
        void r.disconnect();
      }
    };
  }, []);

  const joinChannel = useCallback(
    async (channel: VoiceChannelSummary, inviteCode?: string) => {
      if (!user) {
        openLoginModal();
        showToast("Sign in to join a Voice Channel.", "info");
        return;
      }
      if (activeChannel?.id === channel.id && connState === ConnectionState.Connected) {
        return;
      }

      setMicError(null);
      setJoiningId(channel.id);

      try {
        if (roomRef.current) {
          await cleanupRoom(true);
        }

        // Request microphone permission up front so permission errors are surfaced clearly
        if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            for (const track of stream.getTracks()) track.stop();
          } catch (permErr) {
            const msg =
              permErr instanceof Error && permErr.name === "NotAllowedError"
                ? "Microphone permission was denied. Please allow mic access in your browser settings."
                : "Could not access microphone. Please check your audio input device.";
            setMicError(msg);
            showToast(msg, "error");
            setJoiningId(null);
            return;
          }
        }

        const res = await apiFetch(`/api/voice/channels/${encodeURIComponent(channel.id)}/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(inviteCode ? { inviteCode } : {}),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          const errMsg = data.error ?? "Unable to join voice channel.";
          setMicError(errMsg);
          showToast(errMsg, "error");
          setJoiningId(null);
          return;
        }

        const room = new Room({
          adaptiveStream: false,
          dynacast: false,
          audioCaptureDefaults: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        roomRef.current = room;
        setActiveChannel(data.channel ?? channel);
        setConnState(ConnectionState.Connecting);

        const refresh = () => syncParticipantsFromRoom(room);

        room.on(RoomEvent.ConnectionStateChanged, (state) => {
          setConnState(state);
          refresh();
        });
        room.on(RoomEvent.ParticipantConnected, refresh);
        room.on(RoomEvent.ParticipantDisconnected, refresh);
        room.on(RoomEvent.ActiveSpeakersChanged, refresh);
        room.on(RoomEvent.TrackMuted, refresh);
        room.on(RoomEvent.TrackUnmuted, refresh);
        room.on(RoomEvent.LocalTrackPublished, refresh);
        room.on(RoomEvent.LocalTrackUnpublished, refresh);

        room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
          if (track.kind !== Track.Kind.Audio || !audioHostRef.current) return;
          const el = track.attach() as HTMLAudioElement;
          el.autoplay = true;
          el.muted = deafenedRef.current;
          el.dataset.trackSid = track.sid ?? "";
          audioHostRef.current.appendChild(el);
        });

        room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
          if (track.kind !== Track.Kind.Audio) return;
          const detached = track.detach();
          for (const el of detached) el.remove();
        });

        room.on(RoomEvent.Disconnected, () => {
          setConnState(ConnectionState.Disconnected);
          emitVoiceLeave(channel.id);
          void apiFetch(`/api/voice/channels/${encodeURIComponent(channel.id)}/leave`, {
            method: "POST",
          }).catch(() => {});
          void loadChannels();
        });

        await room.connect(data.url as string, data.token as string);
        await room.localParticipant.setMicrophoneEnabled(true);
        setMuted(false);
        setDeafened(false);
        deafenedRef.current = false;
        setConnState(room.state);
        refresh();
        emitVoiceJoin(channel.id);
        void loadChannels();
        showToast(`Joined ${channel.name}`, "success");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to connect to voice server.";
        setMicError(msg);
        showToast(msg, "error");
        await cleanupRoom(false);
      } finally {
        setJoiningId(null);
      }
    },
    [
      user,
      activeChannel?.id,
      connState,
      openLoginModal,
      showToast,
      cleanupRoom,
      apiFetch,
      syncParticipantsFromRoom,
      emitVoiceJoin,
      emitVoiceLeave,
      loadChannels,
    ]
  );

  // Support joining private/public voice channels via ?invite=CODE
  useEffect(() => {
    const invite = searchParams.get("invite")?.trim();
    if (!invite || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/voice/channels/join-by-invite", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inviteCode: invite }),
        });
        const data = await res.json();
        if (!cancelled && res.ok && data.ok && data.channel) {
          setSearchParams({}, { replace: true });
          await loadChannels();
          showToast(`Unlocked access to ${data.channel.name}`, "success");
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, user, apiFetch, setSearchParams, loadChannels, showToast]);

  const toggleMute = async () => {
    const room = roomRef.current;
    if (!room) return;
    const nextMuted = !muted;
    try {
      await room.localParticipant.setMicrophoneEnabled(!nextMuted);
      setMuted(nextMuted);
      syncParticipantsFromRoom(room);
    } catch {
      showToast("Failed to toggle microphone.", "error");
    }
  };

  const toggleDeafen = async () => {
    const nextDeafened = !deafened;
    deafenedRef.current = nextDeafened;
    setDeafened(nextDeafened);

    if (audioHostRef.current) {
      const audios = audioHostRef.current.querySelectorAll("audio");
      audios.forEach((a) => {
        a.muted = nextDeafened;
      });
    }

    // If deafening while unmuted, also mute mic for clean UX
    if (nextDeafened && !muted && roomRef.current) {
      try {
        await roomRef.current.localParticipant.setMicrophoneEnabled(false);
        setMuted(true);
        syncParticipantsFromRoom(roomRef.current);
      } catch {
        // ignore
      }
    }
  };

  const handleCreateChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      openLoginModal();
      return;
    }
    setCError(null);
    setCreating(true);
    try {
      const res = await apiFetch("/api/voice/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cName.trim(),
          description: cDesc.trim(),
          visibility: cVisibility,
          maxParticipants: cMax,
          iconKey: cIcon,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setCError(data.error ?? "Failed to create voice channel.");
        return;
      }
      setCreateOpen(false);
      setCName("");
      setCDesc("");
      setCVisibility("public");
      setCMax(8);
      setCIcon("shield");
      showToast("Voice channel created!", "success");
      await loadChannels();
    } catch {
      setCError("Network error while creating voice channel.");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteChannel = async (id: string) => {
    try {
      const res = await apiFetch(`/api/voice/channels/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        if (activeChannel?.id === id) {
          await cleanupRoom(false);
        }
        setConfirmDeleteId(null);
        showToast("Voice channel deleted.", "info");
        await loadChannels();
      }
    } catch {
      showToast("Failed to delete channel.", "error");
    }
  };

  const filteredChannels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return channels.filter((c) => {
      if (visibilityFilter !== "all" && c.visibility !== visibilityFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.ownerDisplayName.toLowerCase().includes(q)
      );
    });
  }, [channels, query, visibilityFilter]);

  const statusLabel =
    connState === ConnectionState.Connected
      ? "Connected"
      : connState === ConnectionState.Reconnecting
        ? "Reconnecting…"
        : connState === ConnectionState.Connecting
          ? "Connecting…"
          : "Disconnected";

  return (
    <div className="ctp-container py-6 sm:py-8 space-y-6">
      {/* Hidden container for LiveKit remote audio elements */}
      <div ref={audioHostRef} className="hidden" aria-hidden="true" />

      {/* Top Banner */}
      <section className="friends-banner rounded-3xl border border-[rgba(168,85,247,0.28)] p-6 sm:p-8 relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[rgba(192,132,252,0.3)] bg-[rgba(139,92,246,0.16)] text-[11px] font-mono tracking-widest uppercase text-[#e9d5ff]">
              <Radio className="w-3.5 h-3.5 text-[#c084fc]" />
              Live WebRTC Audio
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              <span className="fx-microchip !p-0 !border-0 !text-3xl sm:!text-4xl">Voice Channels</span>
            </h1>
            <p className="text-sm sm:text-base text-white/75">
              Join conversations and connect with other players.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  openLoginModal();
                  return;
                }
                setCreateOpen(true);
              }}
              className="btn fx-26 !rounded-xl !px-5 !py-3 !text-xs font-bold inline-flex items-center gap-2"
              style={
                {
                  "--bink": "#a855f7",
                  "--bsurf": "#120c20",
                  color: "#f5f3ff",
                  borderColor: "rgba(192,132,252,0.65)",
                } as React.CSSProperties
              }
            >
              <span className="btn-label inline-flex items-center gap-2">
                <Plus className="w-4 h-4" />
                Create Channel
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Mic / Connection Error Banner */}
      {micError && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 flex items-center justify-between gap-3 text-sm text-red-200">
          <span>{micError}</span>
          <button
            type="button"
            onClick={() => setMicError(null)}
            className="p-1 rounded-lg hover:bg-white/10"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Connected Voice Stage */}
      {activeChannel && (
        <section className="rounded-3xl border border-[rgba(168,85,247,0.45)] bg-[linear-gradient(145deg,rgba(24,14,44,0.92),rgba(10,8,18,0.96))] p-5 sm:p-6 shadow-[0_0_40px_rgba(139,92,246,0.18)] space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-white/10 pb-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <GroupIconBadge iconKey={activeChannel.iconKey} size="lg" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-extrabold text-white truncate">{activeChannel.name}</h2>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono uppercase tracking-wider border ${
                      connState === ConnectionState.Connected
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                        : connState === ConnectionState.Reconnecting
                          ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                          : "bg-purple-500/15 text-purple-200 border-purple-500/35"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        connState === ConnectionState.Connected
                          ? "bg-emerald-400 animate-pulse"
                          : connState === ConnectionState.Reconnecting
                            ? "bg-amber-400 animate-ping"
                            : "bg-purple-400"
                      }`}
                    />
                    {statusLabel}
                  </span>
                </div>
                <p className="text-xs text-white/65 truncate mt-0.5">
                  {activeChannel.description || "Isolated WebRTC voice room"} · {liveParticipants.length}/
                  {activeChannel.maxParticipants} in voice
                </p>
              </div>
            </div>

            {/* Voice Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={toggleMute}
                className={`px-4 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition ${
                  muted
                    ? "bg-red-500/20 border-red-400/50 text-red-200 hover:bg-red-500/30"
                    : "bg-white/10 border-white/15 text-white hover:bg-white/15"
                }`}
              >
                {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-emerald-400" />}
                {muted ? "Unmute" : "Mute"}
              </button>

              <button
                type="button"
                onClick={toggleDeafen}
                className={`px-4 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition ${
                  deafened
                    ? "bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30"
                    : "bg-white/10 border-white/15 text-white hover:bg-white/15"
                }`}
              >
                {deafened ? (
                  <HeadphoneOff className="w-4 h-4" />
                ) : (
                  <Headphones className="w-4 h-4 text-purple-300" />
                )}
                {deafened ? "Undeafen" : "Deafen"}
              </button>

              {activeChannel.inviteCode && (
                <button
                  type="button"
                  onClick={async () => {
                    const url = `${window.location.origin}/voice?invite=${encodeURIComponent(
                      activeChannel.inviteCode!
                    )}`;
                    await copyToClipboard(url);
                    showToast("Voice invite link copied!", "success");
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-purple-400/35 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25 text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <LinkIcon className="w-3.5 h-3.5" />
                  Invite
                </button>
              )}

              <button
                type="button"
                onClick={() => void cleanupRoom(true)}
                className="px-4 py-2.5 rounded-xl border border-red-500/50 bg-red-600/80 hover:bg-red-600 text-white text-xs font-bold inline-flex items-center gap-2 transition"
              >
                <PhoneOff className="w-4 h-4" />
                Leave
              </button>
            </div>
          </div>

          {/* Connected Participants Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {liveParticipants.map((p) => (
              <div
                key={p.identity}
                className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition-all ${
                  p.isSpeaking
                    ? "border-emerald-400/75 bg-emerald-500/10 shadow-[0_0_24px_rgba(16,185,129,0.22)]"
                    : "border-white/10 bg-white/[0.04]"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <PixelAvatarBadge avatarKey={p.avatarKey} size={42} />
                    {p.isSpeaking && (
                      <span
                        className="absolute -inset-1 rounded-xl border-2 border-emerald-400/80 animate-pulse pointer-events-none"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm text-white truncate">{p.displayName}</span>
                      {p.isLocal && (
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-purple-500/25 text-purple-200">
                          You
                        </span>
                      )}
                      {p.identity === activeChannel.ownerId && (
                        <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-label="Channel Host" />
                      )}
                    </div>
                    <div className="text-[11px] text-white/55 flex items-center gap-1.5 mt-0.5">
                      <span>{p.isSpeaking ? "Speaking" : p.isMicEnabled ? "Listening" : "Muted"}</span>
                      {p.playerId && <span className="font-mono opacity-75">#{p.playerId}</span>}
                    </div>
                  </div>
                </div>

                {/* Live Active-Speaker Equalizer (active ONLY when LiveKit reports speaking) */}
                <div className="flex items-center gap-2 shrink-0">
                  {p.isSpeaking ? (
                    <div className="flex items-end gap-0.5 h-4 px-1" aria-label="Speaking">
                      <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.55s_infinite]" style={{ height: "65%" }} />
                      <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.45s_infinite_0.1s]" style={{ height: "100%" }} />
                      <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.6s_infinite_0.2s]" style={{ height: "75%" }} />
                    </div>
                  ) : null}
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center border ${
                      p.isMicEnabled
                        ? "border-white/10 bg-white/5 text-emerald-400"
                        : "border-red-500/35 bg-red-500/15 text-red-300"
                    }`}
                    title={p.isMicEnabled ? "Microphone on" : "Microphone muted"}
                  >
                    {p.isMicEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search voice channels..."
            className="ctp-input pl-10 w-full"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(["all", "public", "private"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVisibilityFilter(v)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition ${
                visibilityFilter === v
                  ? "bg-purple-600/30 border-purple-400/60 text-white"
                  : "bg-[var(--surface)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              {v}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void loadChannels()}
            className="p-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)] transition"
            title="Refresh channels"
            aria-label="Refresh channels"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Channels Grid */}
      {loading ? (
        <div className="ctp-card p-12 flex flex-col items-center gap-3 text-sm text-[var(--muted)]">
          <HelixLoader />
          <span>Loading voice channels…</span>
        </div>
      ) : filteredChannels.length === 0 ? (
        <div className="ctp-card p-10 text-center space-y-3 border border-[rgba(168,85,247,0.25)]">
          <Volume2 className="w-10 h-10 text-purple-400 mx-auto opacity-80" />
          <h3 className="text-lg font-bold text-[var(--text)]">No voice channels found</h3>
          <p className="text-sm text-[var(--muted)] max-w-md mx-auto">
            Create a public squad lounge or a private invite-only voice room to start talking live.
          </p>
          <button
            type="button"
            onClick={() => {
              if (!user) {
                openLoginModal();
                return;
              }
              setCreateOpen(true);
            }}
            className="btn fx-50 !rounded-xl !px-5 !py-2.5 !text-xs font-bold"
          >
            <span className="btn-label">Create Voice Channel</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredChannels.map((ch) => {
            const isConnectedHere = activeChannel?.id === ch.id && connState !== ConnectionState.Disconnected;
            const isFull = !isConnectedHere && ch.activeCount >= ch.maxParticipants;
            return (
              <article
                key={ch.id}
                className={`ctp-card p-5 flex flex-col justify-between gap-4 border transition-all ${
                  isConnectedHere
                    ? "border-purple-400/70 shadow-[0_0_28px_rgba(168,85,247,0.22)]"
                    : "border-[var(--border)] hover:border-purple-500/45"
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <GroupIconBadge iconKey={ch.iconKey} size="md" />
                      <div className="min-w-0">
                        <h3 className="font-extrabold text-base text-[var(--text)] truncate">{ch.name}</h3>
                        <p className="text-xs text-[var(--muted)] truncate">Host: {ch.ownerDisplayName}</p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono uppercase border shrink-0 ${
                        ch.visibility === "private"
                          ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                          : "bg-purple-500/10 text-purple-300 border-purple-500/30"
                      }`}
                    >
                      {ch.visibility === "private" && <Lock className="w-3 h-3" />}
                      {ch.visibility}
                    </span>
                  </div>

                  {ch.description && (
                    <p className="text-xs text-[var(--muted)] line-clamp-2">{ch.description}</p>
                  )}

                  {/* Active participant avatars & count */}
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
                      <Users className="w-3.5 h-3.5 text-purple-400" />
                      <span className="font-mono font-semibold text-[var(--text)]">
                        {ch.activeCount} / {ch.maxParticipants}
                      </span>
                      <span>active</span>
                    </div>

                    {ch.activeParticipants.length > 0 && (
                      <div className="flex -space-x-2">
                        {ch.activeParticipants.slice(0, 4).map((p) => (
                          <div key={p.userId} title={p.displayName} className="ring-2 ring-[var(--surface)] rounded-lg">
                            <PixelAvatarBadge avatarKey={p.avatarKey} size={24} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Actions */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                  {isConnectedHere ? (
                    <button
                      type="button"
                      onClick={() => void cleanupRoom(true)}
                      className="flex-1 px-4 py-2 rounded-xl border border-red-500/45 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-xs font-bold inline-flex items-center justify-center gap-2 transition"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                      Disconnect
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isFull || joiningId === ch.id}
                      onClick={() => void joinChannel(ch)}
                      className="btn fx-26 flex-1 !py-2 !px-4 !rounded-xl !text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                      style={
                        {
                          "--bink": "#8b5cf6",
                          "--bsurf": "#130d24",
                          color: "#f5f3ff",
                          borderColor: "rgba(168,85,247,0.5)",
                        } as React.CSSProperties
                      }
                    >
                      <span className="btn-label inline-flex items-center gap-2">
                        <Mic className="w-3.5 h-3.5" />
                        {joiningId === ch.id ? "Connecting…" : isFull ? "Full" : "Join Voice"}
                      </span>
                    </button>
                  )}

                  {ch.inviteCode && (
                    <button
                      type="button"
                      onClick={async () => {
                        const url = `${window.location.origin}/voice?invite=${encodeURIComponent(
                          ch.inviteCode!
                        )}`;
                        await copyToClipboard(url);
                        showToast("Invite link copied!", "success");
                      }}
                      className="p-2 rounded-xl border border-[var(--border)] hover:border-purple-400/50 text-[var(--muted)] hover:text-[var(--text)] transition"
                      title="Copy invite link"
                      aria-label="Copy invite link"
                    >
                      <LinkIcon className="w-4 h-4" />
                    </button>
                  )}

                  {ch.isOwner &&
                    (confirmDeleteId === ch.id ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteChannel(ch.id)}
                        className="px-2.5 py-2 rounded-xl bg-red-600 text-white text-[11px] font-bold"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ch.id)}
                        className="p-2 rounded-xl border border-[var(--border)] hover:border-red-500/50 text-[var(--muted)] hover:text-red-400 transition"
                        title="Delete channel"
                        aria-label="Delete channel"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ))}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create Voice Channel Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="ctp-card w-full max-w-lg p-6 space-y-4 border border-purple-500/40 shadow-[0_0_50px_rgba(139,92,246,0.25)]">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-black text-[var(--text)]">Create Voice Channel</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-[var(--muted)]"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateChannel} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--muted)] mb-1">
                  Channel Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={48}
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="e.g. Squad Comms"
                  className="ctp-input w-full"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--muted)] mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  maxLength={220}
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                  placeholder="Chill lobby, ranked callouts, or party chat..."
                  className="ctp-input w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--muted)] mb-1">
                    Visibility
                  </label>
                  <select
                    value={cVisibility}
                    onChange={(e) => setCVisibility(e.target.value as VoiceVisibility)}
                    className="ctp-input w-full"
                  >
                    <option value="public">Public</option>
                    <option value="private">Private (Invite Only)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--muted)] mb-1">
                    Max Participants
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={50}
                    value={cMax}
                    onChange={(e) => setCMax(Math.min(50, Math.max(2, Number(e.target.value) || 8)))}
                    className="ctp-input w-full"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--muted)] mb-1.5">
                  Channel Icon
                </label>
                <div className="flex flex-wrap gap-2">
                  {GROUP_ICON_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setCIcon(opt.key)}
                      className={`p-1.5 rounded-xl border transition ${
                        cIcon === opt.key
                          ? "border-purple-400 bg-purple-500/20"
                          : "border-[var(--border)] opacity-70 hover:opacity-100"
                      }`}
                      title={opt.label}
                    >
                      <GroupIconBadge iconKey={opt.key} size="sm" />
                    </button>
                  ))}
                </div>
              </div>

              {cError && <p className="text-xs text-red-400 font-medium">{cError}</p>}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--muted)] hover:text-[var(--text)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="btn fx-26 !py-2.5 !px-5 !rounded-xl !text-xs font-bold"
                  style={
                    {
                      "--bink": "#8b5cf6",
                      "--bsurf": "#130d24",
                      color: "#f5f3ff",
                      borderColor: "rgba(168,85,247,0.5)",
                    } as React.CSSProperties
                  }
                >
                  <span className="btn-label">{creating ? "Creating…" : "Create Channel"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
