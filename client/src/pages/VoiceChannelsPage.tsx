import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ConnectionState } from "livekit-client";
import {
  Check,
  Compass,
  Crown,
  Edit3,
  Globe,
  Hash,
  HeadphoneOff,
  Headphones,
  Link as LinkIcon,
  Lock,
  Menu,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  Radio,
  Search,
  Send,
  Settings,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { GROUP_ICON_OPTIONS, GroupIconBadge } from "../components/GroupIconBadge";
import { HelixLoader } from "../components/HelixLoader";
import { useToast } from "../components/Toast";
import { useSocket } from "../context/SocketContext";
import { useVoice } from "../context/VoiceContext";
import { copyToClipboard } from "../utils/clipboard";

interface VoiceParticipantSummary {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  joinedAt: string;
}

interface StandaloneVoiceChannel {
  id: string;
  name: string;
  description: string;
  iconKey: string;
  visibility: "public" | "private";
  maxParticipants: number;
  ownerId: string;
  ownerDisplayName: string;
  inviteCode?: string;
  isOwner: boolean;
  activeCount: number;
  activeParticipants: VoiceParticipantSummary[];
}

interface JoinedServer {
  id: string;
  name: string;
  description: string;
  gameName: string;
  iconKey: string;
  memberCount: number;
  onlineCount: number;
  isOwner: boolean;
  inviteCode?: string;
}

interface ServerChannelItem {
  id: string;
  serverId: string;
  name: string;
  description: string;
  type: "voice" | "text";
  category: string;
  position: number;
  maxParticipants: number;
  activeCount: number;
  activeParticipants: VoiceParticipantSummary[];
}

interface ChannelTextMessage {
  id: string;
  channelId: string;
  serverId: string;
  senderId: string;
  senderDisplayName: string;
  senderAvatarKey: string;
  senderRole: "owner" | "member";
  content: string;
  createdAt: string;
}

export function VoiceChannelsPage() {
  const { user, apiFetch, openLoginModal } = useAuth();
  const { showToast } = useToast();
  const {
    subscribeVoiceUpdated,
    subscribeServersUpdated,
    subscribeServerChannelChat,
  } = useSocket();
  const {
    activeChannel,
    connState,
    connectionQuality,
    muted,
    deafened,
    joiningId,
    error: voiceError,
    clearError,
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

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Left Panel: Joined Servers + "lounges" (Public Voice Lounges)
  const [servers, setServers] = useState<JoinedServer[]>([]);
  const [selectedServerId, setSelectedServerId] = useState<string>("lounges");
  const [mobilePanel, setMobilePanel] = useState<"main" | "servers" | "channels">("main");

  // Standalone Voice Lounges
  const [standaloneChannels, setStandaloneChannels] = useState<StandaloneVoiceChannel[]>([]);
  const [loungeQuery, setLoungeQuery] = useState("");

  // Selected Server Channels
  const [serverChannels, setServerChannels] = useState<ServerChannelItem[]>([]);
  const [serverIsOwner, setServerIsOwner] = useState(false);
  const [loadingChannels, setLoadingChannels] = useState(true);

  // Active Main View inside a Server: either a Text Channel OR Voice Room view
  const [selectedTextChannel, setSelectedTextChannel] = useState<ServerChannelItem | null>(null);
  const [messages, setMessages] = useState<ChannelTextMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Create Standalone Lounge Modal
  const [createLoungeOpen, setCreateLoungeOpen] = useState(false);
  const [lName, setLName] = useState("");
  const [lDesc, setLDesc] = useState("");
  const [lVis, setLVis] = useState<"public" | "private">("public");
  const [lMax, setLMax] = useState(8);
  const [lMaxBump, setLMaxBump] = useState(false);
  const [lIcon, setLIcon] = useState("shield");

  // Create Server Channel Modal
  const [createChOpen, setCreateChOpen] = useState(false);
  const [chName, setChName] = useState("");
  const [chDesc, setChDesc] = useState("");
  const [chType, setChType] = useState<"voice" | "text">("voice");
  const [chMax, setChMax] = useState(16);
  const [chMaxBump, setChMaxBump] = useState(false);

  const stepLoungeMax = (delta: number) => {
    setLMax((v) => Math.min(50, Math.max(2, v + delta)));
    setLMaxBump(true);
    window.setTimeout(() => setLMaxBump(false), 320);
  };

  const stepChannelMax = (delta: number) => {
    setChMax((v) => Math.min(50, Math.max(2, v + delta)));
    setChMaxBump(true);
    window.setTimeout(() => setChMaxBump(false), 320);
  };

  // Rename / Delete channel state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const selectedServer = useMemo(
    () => servers.find((s) => s.id === selectedServerId) ?? null,
    [servers, selectedServerId]
  );

  const loadServersAndLounges = useCallback(async () => {
    try {
      const [srvRes, loungeRes] = await Promise.all([
        apiFetch("/api/servers"),
        apiFetch("/api/voice/channels"),
      ]);
      const [srvData, loungeData] = await Promise.all([srvRes.json(), loungeRes.json()]);
      if (srvData.ok && Array.isArray(srvData.myServers)) {
        setServers(srvData.myServers);
      }
      if (loungeData.ok && Array.isArray(loungeData.channels)) {
        setStandaloneChannels(loungeData.channels);
      }
    } catch {
      // ignore
    } finally {
      setLoadingChannels(false);
    }
  }, [apiFetch]);

  const loadServerChannels = useCallback(
    async (serverId: string) => {
      if (!serverId || serverId === "lounges" || !user) {
        setServerChannels([]);
        setServerIsOwner(false);
        return;
      }
      try {
        const res = await apiFetch(`/api/voice/servers/${encodeURIComponent(serverId)}/channels`);
        const data = await res.json();
        if (data.ok && Array.isArray(data.channels)) {
          setServerChannels(data.channels);
          setServerIsOwner(Boolean(data.isOwner));
        }
      } catch {
        // ignore
      }
    },
    [apiFetch, user]
  );

  useEffect(() => {
    void loadServersAndLounges();
  }, [loadServersAndLounges, user?.id]);

  useEffect(() => {
    if (selectedServerId !== "lounges") {
      void loadServerChannels(selectedServerId);
    }
  }, [selectedServerId, loadServerChannels]);

  useEffect(() => {
    const unsubVoice = subscribeVoiceUpdated(() => {
      void loadServersAndLounges();
      if (selectedServerId !== "lounges") {
        void loadServerChannels(selectedServerId);
      }
    });
    const unsubSrv = subscribeServersUpdated(() => {
      void loadServersAndLounges();
    });
    return () => {
      unsubVoice();
      unsubSrv();
    };
  }, [subscribeVoiceUpdated, subscribeServersUpdated, loadServersAndLounges, loadServerChannels, selectedServerId]);

  // Auto-select server if user just arrived and has servers, or if ?server= is passed
  useEffect(() => {
    const srvParam = searchParams.get("server");
    if (srvParam && servers.some((s) => s.id === srvParam)) {
      setSelectedServerId(srvParam);
    }
  }, [searchParams, servers]);

  // Handle ?invite=CODE for private voice lounges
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
          await loadServersAndLounges();
          showToast(`Unlocked access to ${data.channel.name}`, "success");
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, user, apiFetch, setSearchParams, loadServersAndLounges, showToast]);

  // Text channel messages loading & real-time socket subscription
  useEffect(() => {
    if (!selectedTextChannel) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMessages(true);
    (async () => {
      try {
        const res = await apiFetch(
          `/api/voice/server-channels/${encodeURIComponent(selectedTextChannel.id)}/messages`
        );
        const data = await res.json();
        if (!cancelled && data.ok && Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    })();

    const unsub = subscribeServerChannelChat(selectedTextChannel.serverId, (raw) => {
      const msg = raw as ChannelTextMessage;
      if (msg.channelId !== selectedTextChannel.id) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [selectedTextChannel, apiFetch, subscribeServerChannelChat]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleSendTextMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTextChannel || !chatInput.trim() || sendingMsg) return;
    setSendingMsg(true);
    try {
      const res = await apiFetch(
        `/api/voice/server-channels/${encodeURIComponent(selectedTextChannel.id)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: chatInput.trim() }),
        }
      );
      const data = await res.json();
      if (res.ok && data.ok && data.message) {
        setMessages((prev) => (prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]));
        setChatInput("");
      } else {
        showToast(data.error ?? "Failed to send message.", "error");
      }
    } catch {
      showToast("Network error while sending message.", "error");
    } finally {
      setSendingMsg(false);
    }
  };

  const handleCreateLounge = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      openLoginModal();
      return;
    }
    try {
      const res = await apiFetch("/api/voice/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: lName.trim(),
          description: lDesc.trim(),
          visibility: lVis,
          maxParticipants: lMax,
          iconKey: lIcon,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error ?? "Failed to create voice channel.", "error");
        return;
      }
      setCreateLoungeOpen(false);
      setLName("");
      setLDesc("");
      showToast("Voice channel created!", "success");
      await loadServersAndLounges();
    } catch {
      showToast("Network error.", "error");
    }
  };

  const handleCreateServerChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedServer) return;
    try {
      const res = await apiFetch(`/api/voice/servers/${encodeURIComponent(selectedServer.id)}/channels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: chName.trim(),
          description: chDesc.trim(),
          type: chType,
          maxParticipants: chMax,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error ?? "Failed to create channel.", "error");
        return;
      }
      setCreateChOpen(false);
      setChName("");
      setChDesc("");
      showToast(`${chType === "voice" ? "Voice" : "Text"} channel created!`, "success");
      await loadServerChannels(selectedServer.id);
    } catch {
      showToast("Network error.", "error");
    }
  };

  const handleRenameChannel = async (channelId: string) => {
    if (!renameValue.trim()) return;
    try {
      const res = await apiFetch(`/api/voice/server-channels/${encodeURIComponent(channelId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: renameValue.trim() }),
      });
      if (res.ok) {
        setRenamingId(null);
        setRenameValue("");
        if (selectedServer) await loadServerChannels(selectedServer.id);
        showToast("Channel renamed.", "success");
      }
    } catch {
      showToast("Failed to rename channel.", "error");
    }
  };

  const handleDeleteServerChannel = async (channelId: string) => {
    try {
      const res = await apiFetch(`/api/voice/server-channels/${encodeURIComponent(channelId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConfirmDeleteId(null);
        if (selectedTextChannel?.id === channelId) setSelectedTextChannel(null);
        if (activeChannel?.id === channelId) await leaveChannel();
        if (selectedServer) await loadServerChannels(selectedServer.id);
        showToast("Channel deleted.", "info");
      }
    } catch {
      showToast("Failed to delete channel.", "error");
    }
  };

  const handleDeleteStandalone = async (channelId: string) => {
    try {
      const res = await apiFetch(`/api/voice/channels/${encodeURIComponent(channelId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConfirmDeleteId(null);
        if (activeChannel?.id === channelId) await leaveChannel();
        await loadServersAndLounges();
        showToast("Voice channel deleted.", "info");
      }
    } catch {
      showToast("Failed to delete channel.", "error");
    }
  };

  const voiceServerChannels = useMemo(
    () => serverChannels.filter((c) => c.type === "voice"),
    [serverChannels]
  );
  const textServerChannels = useMemo(
    () => serverChannels.filter((c) => c.type === "text"),
    [serverChannels]
  );

  const filteredLounges = useMemo(() => {
    const q = loungeQuery.trim().toLowerCase();
    if (!q) return standaloneChannels;
    return standaloneChannels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.ownerDisplayName.toLowerCase().includes(q)
    );
  }, [standaloneChannels, loungeQuery]);

  const statusText =
    connState === ConnectionState.Connected
      ? `Connected · ${connectionQuality}`
      : connState === ConnectionState.Reconnecting
        ? "Reconnecting…"
        : connState === ConnectionState.Connecting
          ? "Connecting…"
          : "Disconnected";

  return (
    <div className="h-[calc(100vh-4rem)] min-h-[580px] flex flex-col bg-[var(--bg)] dark:bg-[var(--bg)] dark:bg-[#080510] text-[var(--text)] dark:text-[var(--text)] dark:text-white overflow-hidden">
      {/* Mobile Drawer Bar */}
      <div className="lg:hidden flex items-center justify-between gap-2 px-3 py-2 border-b border-purple-500/25 bg-[var(--surface)] dark:bg-[#0e081b]">
        <button
          type="button"
          onClick={() => setMobilePanel((p) => (p === "servers" ? "main" : "servers"))}
          className="px-3 py-1.5 rounded-xl border border-purple-500/35 bg-purple-500/15 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <Menu className="w-4 h-4 text-purple-700 dark:text-purple-300" />
          Servers
        </button>
        <div className="text-xs font-extrabold truncate text-purple-700 dark:text-purple-200">
          {selectedServer ? selectedServer.name : "Voice Lounges"}
        </div>
        <button
          type="button"
          onClick={() => setMobilePanel((p) => (p === "channels" ? "main" : "channels"))}
          className="px-3 py-1.5 rounded-xl border border-purple-500/35 bg-purple-500/15 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <Hash className="w-4 h-4 text-purple-700 dark:text-purple-300" />
          Channels
        </button>
      </div>

      {/* Three-Panel Communication Layout */}
      <div className="flex-1 flex min-h-0 relative">
        {/* LEFT PANEL — SERVER NAVIGATION RAIL */}
        <aside
          className={`${
            mobilePanel === "servers" ? "flex absolute inset-y-0 left-0 z-40" : "hidden"
          } lg:flex flex-col items-center w-[72px] shrink-0 py-3 gap-2.5 bg-[var(--surface)] dark:bg-[#0b0716] border-r border-purple-500/20 overflow-y-auto`}
          aria-label="Server navigation"
        >
          {/* Public Voice Lounges */}
          <button
            type="button"
            onClick={() => {
              setSelectedServerId("lounges");
              setSelectedTextChannel(null);
              setMobilePanel("main");
            }}
            className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-all border ${
              selectedServerId === "lounges"
                ? "bg-purple-600/35 border-purple-400 shadow-[0_0_20px_rgba(168,85,247,0.45)] text-white"
                : "bg-[var(--bg)] dark:bg-white/[0.04] border-[var(--border)] dark:border-white/10 text-purple-700 dark:text-purple-300 hover:border-purple-400/50 hover:rounded-xl"
            }`}
            title="Public Voice Lounges"
            aria-label="Public Voice Lounges"
          >
            <Radio className="w-5 h-5" />
            {selectedServerId === "lounges" && (
              <span className="absolute -left-2.5 w-1 h-7 rounded-r-full bg-purple-400" />
            )}
          </button>

          <div className="w-8 h-px bg-purple-500/25 my-0.5" />

          {/* Joined Servers */}
          {servers.map((srv) => {
            const isSelected = selectedServerId === srv.id;
            const hasActiveVoice = activeChannel?.serverId === srv.id;
            return (
              <button
                key={srv.id}
                type="button"
                onClick={() => {
                  setSelectedServerId(srv.id);
                  setSelectedTextChannel(null);
                  setMobilePanel("channels");
                }}
                className={`relative w-12 h-12 rounded-2xl flex items-center justify-center transition-all border ${
                  isSelected
                    ? "border-purple-400 bg-purple-500/25 shadow-[0_0_22px_rgba(168,85,247,0.45)]"
                    : "border-[var(--border)] dark:border-white/10 bg-[var(--bg)] dark:bg-white/[0.04] hover:border-purple-400/50"
                }`}
                title={`${srv.name} (${srv.onlineCount} online)`}
                aria-label={srv.name}
              >
                <GroupIconBadge iconKey={srv.iconKey} size="sm" />
                {isSelected && (
                  <span className="absolute -left-2.5 w-1 h-7 rounded-r-full bg-purple-400" />
                )}
                {hasActiveVoice && (
                  <span
                    className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#0b0716] animate-pulse"
                    title="Connected to voice in this server"
                  />
                )}
              </button>
            );
          })}

          <div className="mt-auto flex flex-col items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate("/servers")}
              className="w-11 h-11 rounded-2xl border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/25 text-purple-700 dark:text-purple-300 flex items-center justify-center transition"
              title="Discover Servers"
              aria-label="Discover Servers"
            >
              <Compass className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigate("/servers?create=1")}
              className="w-11 h-11 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-300 flex items-center justify-center transition"
              title="Create Server"
              aria-label="Create Server"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        </aside>

        {/* MIDDLE PANEL — SERVER CHANNELS + BOTTOM USER CONTROL PANEL */}
        <aside
          className={`${
            mobilePanel === "channels" ? "flex absolute inset-y-0 left-0 right-0 sm:right-auto sm:w-72 z-30" : "hidden"
          } lg:flex flex-col w-72 shrink-0 bg-[var(--surface)] dark:bg-[#0e091b] border-r border-purple-500/20 min-h-0`}
        >
          {/* Server / Hub Header */}
          <div className="px-4 py-3.5 border-b border-purple-500/20 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-black tracking-tight text-[var(--text)] dark:text-white truncate">
                {selectedServer ? selectedServer.name : "Voice Lounges"}
              </h2>
              <p className="text-[11px] text-[var(--muted)] dark:text-[var(--text)] dark:text-white/55 truncate">
                {selectedServer
                  ? `${selectedServer.memberCount} members · ${selectedServer.gameName}`
                  : "Public & private voice rooms"}
              </p>
            </div>
            {selectedServer && serverIsOwner && (
              <button
                type="button"
                onClick={() => setCreateChOpen(true)}
                className="p-1.5 rounded-lg border border-purple-400/35 bg-purple-500/15 hover:bg-purple-500/30 text-purple-700 dark:text-purple-200 transition"
                title="Create Channel"
                aria-label="Create Channel"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}
            {!selectedServer && (
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    openLoginModal();
                    return;
                  }
                  setCreateLoungeOpen(true);
                }}
                className="p-1.5 rounded-lg border border-purple-400/35 bg-purple-500/15 hover:bg-purple-500/30 text-purple-700 dark:text-purple-200 transition"
                title="Create Voice Lounge"
                aria-label="Create Voice Lounge"
              >
                <Plus className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Channel Lists */}
          <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
            {selectedServer ? (
              <>
                {/* VOICE CHANNELS */}
                <div className="space-y-1">
                  <div className="px-2 flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-purple-700 dark:text-purple-300/75">
                    <span>Voice Channels</span>
                    <span>{voiceServerChannels.length}</span>
                  </div>
                  {voiceServerChannels.map((ch) => {
                    const isHere = activeChannel?.id === ch.id;
                    return (
                      <div key={ch.id} className="space-y-1">
                        <div
                          className={`group flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl transition ${
                            isHere
                              ? "bg-purple-600/30 border border-purple-400/45 text-white"
                              : "hover:bg-[var(--bg)] dark:bg-white/[0.05] text-[var(--muted)] dark:text-white/75 hover:text-[var(--text)] dark:text-white border border-transparent"
                          }`}
                        >
                          {renamingId === ch.id ? (
                            <div className="flex items-center gap-1 flex-1">
                              <input
                                type="text"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                className="ctp-input !py-1 !px-2 text-xs flex-1"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => void handleRenameChannel(ch.id)}
                                className="p-1 text-emerald-400"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingId(null)}
                                className="p-1 text-[var(--muted)] dark:text-white/50"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedTextChannel(null);
                                  setMobilePanel("main");
                                  void joinChannel({
                                    id: ch.id,
                                    name: ch.name,
                                    description: ch.description,
                                    serverId: selectedServer.id,
                                    serverName: selectedServer.name,
                                    iconKey: selectedServer.iconKey,
                                    maxParticipants: ch.maxParticipants,
                                    inviteCode: selectedServer.inviteCode,
                                  });
                                }}
                                className="flex items-center gap-2 flex-1 min-w-0 text-left"
                              >
                                <Volume2
                                  className={`w-4 h-4 shrink-0 ${
                                    isHere ? "text-emerald-400" : "text-purple-400/80"
                                  }`}
                                />
                                <span className="text-xs font-bold truncate">{ch.name}</span>
                              </button>
                              <div className="flex items-center gap-1 shrink-0">
                                <span className="text-[10px] font-mono text-[var(--muted)] dark:text-[var(--text)] dark:text-white/50">
                                  {ch.activeCount}/{ch.maxParticipants}
                                </span>
                                {serverIsOwner && (
                                  <div className="hidden group-hover:flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingId(ch.id);
                                        setRenameValue(ch.name);
                                      }}
                                      className="p-1 text-[var(--muted)] dark:text-white/55 hover:text-white"
                                      title="Rename channel"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                    {confirmDeleteId === ch.id ? (
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteServerChannel(ch.id)}
                                        className="px-1.5 py-0.5 rounded bg-red-600 text-[9px] font-bold text-white"
                                      >
                                        Del
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(ch.id)}
                                        className="p-1 text-[var(--muted)] dark:text-white/55 hover:text-red-400"
                                        title="Delete channel"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </>
                          )}
                        </div>

                        {/* Connected Participants Nested Under Voice Channel */}
                        {ch.activeParticipants.length > 0 && (
                          <div className="pl-7 pr-2 space-y-1">
                            {ch.activeParticipants.map((p) => (
                              <div
                                key={p.userId}
                                className="flex items-center gap-2 py-0.5 text-[11px] text-[var(--muted)] dark:text-[var(--text)] dark:text-white/75"
                              >
                                <PixelAvatarBadge avatarKey={p.avatarKey} size={18} />
                                <span className="truncate">{p.displayName}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* TEXT CHANNELS */}
                <div className="space-y-1">
                  <div className="px-2 flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-purple-700 dark:text-purple-300/75">
                    <span>Text Channels</span>
                    <span>{textServerChannels.length}</span>
                  </div>
                  {textServerChannels.map((ch) => {
                    const isOpen = selectedTextChannel?.id === ch.id;
                    return (
                      <div
                        key={ch.id}
                        className={`group flex items-center justify-between gap-1 px-2.5 py-2 rounded-xl transition ${
                          isOpen
                            ? "bg-purple-600/30 border border-purple-400/45 text-white"
                            : "hover:bg-[var(--bg)] dark:bg-white/[0.05] text-[var(--muted)] dark:text-white/75 hover:text-[var(--text)] dark:text-white border border-transparent"
                        }`}
                      >
                        {renamingId === ch.id ? (
                          <div className="flex items-center gap-1 flex-1">
                            <input
                              type="text"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              className="ctp-input !py-1 !px-2 text-xs flex-1"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => void handleRenameChannel(ch.id)}
                              className="p-1 text-emerald-400"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingId(null)}
                              className="p-1 text-[var(--muted)] dark:text-white/50"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTextChannel(ch);
                                setMobilePanel("main");
                              }}
                              className="flex items-center gap-2 flex-1 min-w-0 text-left"
                            >
                              <Hash className="w-4 h-4 text-purple-400/80 shrink-0" />
                              <span className="text-xs font-bold truncate">{ch.name}</span>
                            </button>
                            {serverIsOwner && (
                              <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingId(ch.id);
                                    setRenameValue(ch.name);
                                  }}
                                  className="p-1 text-[var(--muted)] dark:text-white/55 hover:text-white"
                                  title="Rename channel"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                {confirmDeleteId === ch.id ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteServerChannel(ch.id)}
                                    className="px-1.5 py-0.5 rounded bg-red-600 text-[9px] font-bold text-white"
                                  >
                                    Del
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(ch.id)}
                                    className="p-1 text-[var(--muted)] dark:text-white/55 hover:text-red-400"
                                    title="Delete channel"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              /* Standalone Voice Lounges Sidebar List */
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--muted)] dark:text-white/40 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={loungeQuery}
                    onChange={(e) => setLoungeQuery(e.target.value)}
                    placeholder="Search lounges..."
                    className="ctp-input !pl-8 !py-1.5 text-xs w-full"
                  />
                </div>
                <div className="px-2 text-[10px] font-mono uppercase tracking-widest text-purple-700 dark:text-purple-300/75">
                  Voice Lounges ({filteredLounges.length})
                </div>
                {filteredLounges.map((ch) => {
                  const isHere = activeChannel?.id === ch.id;
                  return (
                    <div key={ch.id} className="space-y-1">
                      <div
                        className={`group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl transition ${
                          isHere
                            ? "bg-purple-600/30 border border-purple-400/45 text-white"
                            : "hover:bg-[var(--bg)] dark:bg-white/[0.05] text-[var(--muted)] dark:text-white/75 hover:text-[var(--text)] dark:text-white border border-transparent"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setMobilePanel("main");
                            void joinChannel({
                              id: ch.id,
                              name: ch.name,
                              description: ch.description,
                              iconKey: ch.iconKey,
                              maxParticipants: ch.maxParticipants,
                              ownerId: ch.ownerId,
                              inviteCode: ch.inviteCode,
                            });
                          }}
                          className="flex items-center gap-2 flex-1 min-w-0 text-left"
                        >
                          <Volume2
                            className={`w-4 h-4 shrink-0 ${isHere ? "text-emerald-400" : "text-purple-400"}`}
                          />
                          <span className="text-xs font-bold truncate">{ch.name}</span>
                          {ch.visibility === "private" && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                        </button>
                        <span className="text-[10px] font-mono text-[var(--muted)] dark:text-[var(--text)] dark:text-white/50 shrink-0">
                          {ch.activeCount}/{ch.maxParticipants}
                        </span>
                      </div>

                      {ch.activeParticipants.length > 0 && (
                        <div className="pl-7 pr-2 space-y-1">
                          {ch.activeParticipants.map((p) => (
                            <div
                              key={p.userId}
                              className="flex items-center gap-2 py-0.5 text-[11px] text-[var(--muted)] dark:text-[var(--text)] dark:text-white/75"
                            >
                              <PixelAvatarBadge avatarKey={p.avatarKey} size={18} />
                              <span className="truncate">{p.displayName}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* PERSISTENT BOTTOM-LEFT USER CONTROL PANEL */}
          <div className="p-3 border-t border-purple-500/25 bg-[var(--bg)] dark:bg-[#090612] flex items-center justify-between gap-2">
            {user ? (
              <>
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative shrink-0">
                    <PixelAvatarBadge avatarKey={user.avatarKey} size={34} />
                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#090612]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[var(--text)] dark:text-white truncate">{user.displayName}</div>
                    <div className="text-[10px] font-mono text-[var(--muted)] dark:text-[var(--text)] dark:text-white/55 truncate">
                      {activeChannel ? statusText : `#${user.playerId}`}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={!activeChannel}
                    onClick={() => void toggleMute()}
                    className={`p-1.5 rounded-lg transition disabled:opacity-40 ${
                      muted ? "bg-red-500/20 text-red-300" : "hover:bg-white/10 text-[var(--text)] dark:text-white/80"
                    }`}
                    title={muted ? "Unmute" : "Mute"}
                  >
                    {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    disabled={!activeChannel}
                    onClick={() => void toggleDeafen()}
                    className={`p-1.5 rounded-lg transition disabled:opacity-40 ${
                      deafened ? "bg-amber-500/20 text-amber-300" : "hover:bg-white/10 text-[var(--text)] dark:text-white/80"
                    }`}
                    title={deafened ? "Undeafen" : "Deafen"}
                  >
                    {deafened ? <HeadphoneOff className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-[var(--text)] dark:text-white/80 transition"
                    title="Voice & Audio Settings"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                  {activeChannel && (
                    <button
                      type="button"
                      onClick={() => void leaveChannel()}
                      className="p-1.5 rounded-lg bg-red-600/75 hover:bg-red-600 text-white transition"
                      title="Disconnect"
                    >
                      <PhoneOff className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={openLoginModal}
                className="w-full py-2 rounded-xl bg-purple-600/30 border border-purple-400/50 text-xs font-bold text-white hover:bg-purple-600/45 transition"
              >
                Sign In to Connect Voice
              </button>
            )}
          </div>
        </aside>

        {/* MAIN PANEL — ACTIVE VOICE ROOM OR TEXT CHANNEL */}
        <main className="flex-1 flex flex-col min-w-0 bg-[radial-gradient(circle_at_top,rgba(139,92,246,0.12),transparent_55%),#080510]">
          {voiceError && (
            <div className="m-4 mb-0 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-200">
              <span>{voiceError}</span>
              <button type="button" onClick={clearError} className="p-1 hover:bg-white/10 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {selectedTextChannel ? (
            /* TEXT CHANNEL CHAT VIEW */
            <>
              <div className="px-5 py-3.5 border-b border-purple-500/20 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Hash className="w-5 h-5 text-purple-400 shrink-0" />
                  <div className="min-w-0">
                    <h1 className="text-base font-black text-[var(--text)] dark:text-white truncate">{selectedTextChannel.name}</h1>
                    <p className="text-xs text-[var(--muted)] dark:text-[var(--text)] dark:text-white/55 truncate">
                      {selectedTextChannel.description || "Server text channel"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
                {loadingMessages ? (
                  <div className="flex justify-center py-10">
                    <HelixLoader />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="text-center py-16 text-sm text-[var(--muted)] dark:text-[var(--text)] dark:text-white/50">
                    No messages in #{selectedTextChannel.name} yet. Start the conversation!
                  </div>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className="flex items-start gap-3">
                      <PixelAvatarBadge avatarKey={m.senderAvatarKey} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-[var(--text)] dark:text-white">{m.senderDisplayName}</span>
                          {m.senderRole === "owner" && (
                            <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                              Host
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-[var(--muted)] dark:text-[var(--text)] dark:text-white/40">
                            {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                        <p className="text-sm text-[var(--text)] dark:text-[var(--text)] dark:text-white/85 break-words mt-0.5">{m.content}</p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>

              <form onSubmit={handleSendTextMessage} className="p-4 border-t border-purple-500/20 flex gap-2.5">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={`Message #${selectedTextChannel.name}`}
                  maxLength={1000}
                  className="ctp-input flex-1 text-sm"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || sendingMsg}
                  className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Send className="w-4 h-4" />
                  Send
                </button>
              </form>
            </>
          ) : activeChannel ? (
            /* ACTIVE VOICE ROOM STAGE */
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-purple-500/20 pb-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <Volume2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    <h1 className="text-xl sm:text-2xl font-black text-[var(--text)] dark:text-white truncate">
                      {activeChannel.name}
                    </h1>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-emerald-500/35 bg-emerald-500/15 text-emerald-300">
                      {statusText}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--muted)] dark:text-[var(--text)] dark:text-white/60">
                    {activeChannel.serverName ? `${activeChannel.serverName} · ` : ""}
                    {activeChannel.description || "Isolated LiveKit WebRTC voice channel"} ·{" "}
                    {liveParticipants.length}/{activeChannel.maxParticipants} connected
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleMute()}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                      muted
                        ? "border-red-400/50 bg-red-500/20 text-red-200"
                        : "border-[var(--border)] dark:border-white/15 bg-white/5 text-white hover:bg-white/10"
                    }`}
                  >
                    {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-emerald-400" />}
                    {muted ? "Unmute" : "Mute"}
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleDeafen()}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                      deafened
                        ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                        : "border-[var(--border)] dark:border-white/15 bg-white/5 text-white hover:bg-white/10"
                    }`}
                  >
                    {deafened ? <HeadphoneOff className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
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
                        showToast("Invite link copied!", "success");
                      }}
                      className="px-3.5 py-2 rounded-xl border border-purple-400/40 bg-purple-500/15 hover:bg-purple-500/25 text-purple-700 dark:text-purple-200 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <LinkIcon className="w-3.5 h-3.5" />
                      Invite
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void leaveChannel()}
                    className="px-3.5 py-2 rounded-xl border border-red-500/50 bg-red-600/80 hover:bg-red-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <PhoneOff className="w-4 h-4" />
                    Leave
                  </button>
                </div>
              </div>

              {/* Participant Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {liveParticipants.map((p) => {
                  const isLocalMuted = Boolean(localMutedIds[p.identity]);
                  const vol = localVolumes[p.identity] ?? 100;
                  return (
                    <div
                      key={p.identity}
                      className={`rounded-2xl border p-4 space-y-3 transition-all ${
                        p.isSpeaking
                          ? "border-emerald-400/75 bg-emerald-500/10 shadow-[0_0_26px_rgba(16,185,129,0.22)]"
                          : "border-purple-500/20 bg-[var(--bg)] dark:bg-white/[0.03]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <PixelAvatarBadge avatarKey={p.avatarKey} size={46} />
                            {p.isSpeaking && (
                              <span className="absolute -inset-1 rounded-xl border-2 border-emerald-400/80 animate-pulse pointer-events-none" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-extrabold text-sm text-[var(--text)] dark:text-white truncate">{p.displayName}</span>
                              {p.isLocal && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-500/25 text-purple-700 dark:text-purple-200">
                                  You
                                </span>
                              )}
                              {p.identity === activeChannel.ownerId && (
                                <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--muted)] dark:text-[var(--text)] dark:text-white/55 mt-0.5">
                              {p.isSpeaking ? "Speaking" : p.isMicEnabled ? "Mic On" : "Muted"}
                              {p.playerId ? ` · #${p.playerId}` : ""}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {p.isSpeaking && (
                            <div className="flex items-end gap-0.5 h-4 px-1" aria-label="Speaking">
                              <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.55s_infinite]" style={{ height: "65%" }} />
                              <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.45s_infinite_0.1s]" style={{ height: "100%" }} />
                              <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.6s_infinite_0.2s]" style={{ height: "75%" }} />
                            </div>
                          )}
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center border ${
                              p.isMicEnabled
                                ? "border-[var(--border)] dark:border-white/10 bg-white/5 text-emerald-400"
                                : "border-red-500/35 bg-red-500/15 text-red-300"
                            }`}
                          >
                            {p.isMicEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                          </div>
                        </div>
                      </div>

                      {!p.isLocal && (
                        <div className="pt-2 border-t border-[var(--border)] dark:border-white/10 flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => toggleLocalMute(p.identity)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border inline-flex items-center gap-1 shrink-0 ${
                              isLocalMuted
                                ? "border-red-400/50 bg-red-500/20 text-red-200"
                                : "border-[var(--border)] dark:border-white/15 bg-white/5 text-white/70 hover:text-white"
                            }`}
                            title="Local Mute (affects only your audio)"
                          >
                            {isLocalMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                            {isLocalMuted ? "Unmute" : "Local Mute"}
                          </button>
                          <input
                            type="range"
                            min={0}
                            max={200}
                            value={vol}
                            onChange={(e) => setParticipantVolume(p.identity, Number(e.target.value))}
                            className="flex-1 accent-purple-500 h-1.5"
                            aria-label={`Volume for ${p.displayName}`}
                          />
                          <span className="text-[10px] font-mono text-[var(--muted)] dark:text-[var(--text)] dark:text-white/65 w-8 text-right">{vol}%</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* WELCOME / DISCOVERY MAIN PANEL WHEN NOT IN ACTIVE VOICE OR TEXT CHANNEL */
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="friends-banner rounded-3xl border border-purple-500/30 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <h1 className="text-2xl sm:text-3xl font-black text-[var(--text)] dark:text-white">
                    <span className="fx-microchip !p-0 !border-0 !text-2xl sm:!text-3xl">Voice Channels</span>
                  </h1>
                  <p className="text-sm text-[var(--muted)] dark:text-[var(--text)] dark:text-white/75">
                    Select a server on the left or join any public Voice Lounge below. Your voice stays connected while you play any RAGNAROK game.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      openLoginModal();
                      return;
                    }
                    setCreateLoungeOpen(true);
                  }}
                  className="btn fx-26 !rounded-xl !px-5 !py-3 !text-xs font-bold shrink-0"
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

              {loadingChannels ? (
                <div className="flex justify-center py-12">
                  <HelixLoader />
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredLounges.map((ch) => {
                    const isFull = ch.activeCount >= ch.maxParticipants;
                    return (
                      <article
                        key={ch.id}
                        className="ctp-card p-5 flex flex-col justify-between gap-4 border border-[var(--border)] hover:border-purple-400/50 transition"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-3 min-w-0">
                              <GroupIconBadge iconKey={ch.iconKey} size="md" />
                              <div className="min-w-0">
                                <h3 className="font-extrabold text-sm text-[var(--text)] truncate">{ch.name}</h3>
                                <p className="text-xs text-[var(--muted)] truncate">Host: {ch.ownerDisplayName}</p>
                              </div>
                            </div>
                            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full border border-purple-500/30 bg-purple-500/10 text-purple-700 dark:text-purple-300">
                              {ch.visibility}
                            </span>
                          </div>
                          {ch.description && (
                            <p className="text-xs text-[var(--muted)] line-clamp-2">{ch.description}</p>
                          )}
                          <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                            <span className="inline-flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-purple-400" />
                              {ch.activeCount} / {ch.maxParticipants} active
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)]">
                          <button
                            type="button"
                            disabled={isFull || joiningId === ch.id}
                            onClick={() =>
                              void joinChannel({
                                id: ch.id,
                                name: ch.name,
                                description: ch.description,
                                iconKey: ch.iconKey,
                                maxParticipants: ch.maxParticipants,
                                ownerId: ch.ownerId,
                                inviteCode: ch.inviteCode,
                              })
                            }
                            className="btn fx-26 flex-1 !py-2 !px-4 !rounded-xl !text-xs font-bold"
                            style={
                              {
                                "--bink": "#8b5cf6",
                                "--bsurf": "#130d24",
                                color: "#f5f3ff",
                                borderColor: "rgba(168,85,247,0.5)",
                              } as React.CSSProperties
                            }
                          >
                            <span className="btn-label inline-flex items-center justify-center gap-1.5">
                              <Mic className="w-3.5 h-3.5" />
                              {joiningId === ch.id ? "Connecting…" : isFull ? "Full" : "Join Voice"}
                            </span>
                          </button>
                          {ch.isOwner && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteStandalone(ch.id)}
                              className="p-2 rounded-xl border border-[var(--border)] hover:border-red-500/50 text-[var(--muted)] hover:text-red-400"
                              title="Delete channel"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Create Standalone Voice Lounge Modal */}
      {createLoungeOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative w-full max-w-md rounded-3xl border border-purple-500/45 bg-[linear-gradient(155deg,rgba(24,14,44,0.96),rgba(9,6,18,0.98))] p-6 space-y-5 shadow-[0_0_60px_rgba(139,92,246,0.28)] overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-purple-400 to-transparent opacity-80" />
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-purple-700 dark:text-purple-300/80 block mb-0.5">
                  RAGNAROK · VOICE LOUNGE
                </span>
                <h2 className="text-xl font-black text-[var(--text)] dark:text-white">
                  <span className="fx-microchip !p-0 !border-0 !text-xl">Create Voice Lounge</span>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCreateLoungeOpen(false)}
                className="p-2 rounded-xl border border-[var(--border)] dark:border-white/10 bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateLounge} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-purple-700 dark:text-purple-200/75 mb-1.5">
                  Channel Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={48}
                  value={lName}
                  onChange={(e) => setLName(e.target.value)}
                  placeholder="e.g. Midnight Raid"
                  className="ctp-input w-full !bg-black/40 !border-purple-500/30 focus:!border-purple-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-purple-700 dark:text-purple-200/75 mb-1.5">
                  Description
                </label>
                <textarea
                  rows={2}
                  maxLength={220}
                  value={lDesc}
                  onChange={(e) => setLDesc(e.target.value)}
                  placeholder="Squad comms, chill lobby, or party chat..."
                  className="ctp-input w-full !bg-black/40 !border-purple-500/30 focus:!border-purple-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-purple-700 dark:text-purple-200/75 mb-1.5">
                    Visibility
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: "public", label: "Public", Icon: Globe },
                        { id: "private", label: "Private", Icon: Lock },
                      ] as const
                    ).map(({ id, label, Icon }) => {
                      const active = lVis === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setLVis(id)}
                          className={`py-2 px-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                            active
                              ? "border-purple-400 bg-purple-600/30 text-white shadow-[0_0_18px_rgba(168,85,247,0.3)]"
                              : "border-[var(--border)] dark:border-white/10 bg-black/30 text-[var(--muted)] dark:text-white/60 hover:text-white hover:border-purple-500/40"
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-purple-700 dark:text-purple-200/75 mb-1.5">
                    Max Players
                  </label>
                  <div className="flex items-center justify-between rounded-xl border border-purple-500/30 bg-black/40 px-2 py-1">
                    <button
                      type="button"
                      onClick={() => stepLoungeMax(-1)}
                      className="step-btn w-7 h-7 rounded-lg bg-white/5 hover:bg-purple-500/25 text-white font-bold transition"
                      aria-label="Decrease max players"
                    >
                      −
                    </button>
                    <span className={`step-val font-mono text-sm font-black text-[var(--text)] dark:text-white ${lMaxBump ? "bump text-purple-700 dark:text-purple-300" : ""}`}>
                      {lMax}
                    </span>
                    <button
                      type="button"
                      onClick={() => stepLoungeMax(1)}
                      className="step-btn w-7 h-7 rounded-lg bg-white/5 hover:bg-purple-500/25 text-white font-bold transition"
                      aria-label="Increase max players"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-purple-700 dark:text-purple-200/75 mb-1.5">
                  Channel Emblem
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {GROUP_ICON_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setLIcon(opt.key)}
                      className={`p-2 rounded-xl border flex items-center justify-center transition-all ${
                        lIcon === opt.key
                          ? "border-purple-400 bg-purple-500/25 scale-[1.04] shadow-[0_0_18px_rgba(168,85,247,0.35)]"
                          : "border-[var(--border)] dark:border-white/10 bg-black/30 opacity-70 hover:opacity-100 hover:border-purple-500/40"
                      }`}
                      title={opt.label}
                    >
                      <GroupIconBadge iconKey={opt.key} size="sm" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-[var(--border)] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setCreateLoungeOpen(false)}
                  className="btn fx-50 !py-2.5 !px-4 !rounded-xl !text-xs font-bold"
                  style={
                    {
                      "--bink": "#a855f7",
                      "--bsurf": "#160d28",
                      color: "#e9d5ff",
                      borderColor: "rgba(168,85,247,0.35)",
                    } as React.CSSProperties
                  }
                >
                  <span className="btn-label">Cancel</span>
                </button>
                <button
                  type="submit"
                  className="btn fx-26 !py-2.5 !px-5 !rounded-xl !text-xs font-bold shadow-[0_0_24px_rgba(168,85,247,0.35)]"
                  style={
                    {
                      "--bink": "#9333ea",
                      "--bsurf": "#140b24",
                      color: "#ffffff",
                      borderColor: "rgba(192,132,252,0.7)",
                    } as React.CSSProperties
                  }
                >
                  <span className="btn-label">Create Lounge</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Server Channel Modal */}
      {createChOpen && selectedServer && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative w-full max-w-md rounded-3xl border border-purple-500/45 bg-[linear-gradient(155deg,rgba(24,14,44,0.96),rgba(9,6,18,0.98))] p-6 space-y-5 shadow-[0_0_60px_rgba(139,92,246,0.28)] overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-purple-400 to-transparent opacity-80" />
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-purple-700 dark:text-purple-300/80 block mb-0.5">
                  {selectedServer.name}
                </span>
                <h2 className="text-xl font-black text-[var(--text)] dark:text-white">
                  <span className="fx-microchip !p-0 !border-0 !text-xl">Create Server Channel</span>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCreateChOpen(false)}
                className="p-2 rounded-xl border border-[var(--border)] dark:border-white/10 bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateServerChannel} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-purple-700 dark:text-purple-200/75 mb-1.5">
                  Channel Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "voice", label: "Voice Channel", Icon: Volume2 },
                      { id: "text", label: "Text Channel", Icon: Hash },
                    ] as const
                  ).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setChType(id)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition-all ${
                        chType === id
                          ? "border-purple-400 bg-purple-600/30 text-white shadow-[0_0_18px_rgba(168,85,247,0.3)]"
                          : "border-[var(--border)] dark:border-white/10 bg-black/30 text-[var(--muted)] dark:text-white/60 hover:text-white"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-purple-700 dark:text-purple-200/75 mb-1.5">
                  Channel Name *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={chName}
                  onChange={(e) => setChName(e.target.value)}
                  placeholder="e.g. Ranked Comms"
                  className="ctp-input w-full !bg-black/40 !border-purple-500/30 focus:!border-purple-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-purple-700 dark:text-purple-200/75 mb-1.5">
                  Description
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={chDesc}
                  onChange={(e) => setChDesc(e.target.value)}
                  placeholder="Optional channel topic..."
                  className="ctp-input w-full !bg-black/40 !border-purple-500/30 focus:!border-purple-400"
                />
              </div>

              {chType === "voice" && (
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-purple-700 dark:text-purple-200/75 mb-1.5">
                    Max Participants
                  </label>
                  <div className="flex items-center justify-between rounded-xl border border-purple-500/30 bg-black/40 px-3 py-1.5">
                    <button
                      type="button"
                      onClick={() => stepChannelMax(-1)}
                      className="step-btn w-8 h-8 rounded-lg bg-white/5 hover:bg-purple-500/25 text-white font-bold transition"
                      aria-label="Decrease max participants"
                    >
                      −
                    </button>
                    <span className={`step-val font-mono text-sm font-black text-[var(--text)] dark:text-white ${chMaxBump ? "bump text-purple-700 dark:text-purple-300" : ""}`}>
                      {chMax}
                    </span>
                    <button
                      type="button"
                      onClick={() => stepChannelMax(1)}
                      className="step-btn w-8 h-8 rounded-lg bg-white/5 hover:bg-purple-500/25 text-white font-bold transition"
                      aria-label="Increase max participants"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2 border-t border-[var(--border)] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setCreateChOpen(false)}
                  className="btn fx-50 !py-2.5 !px-4 !rounded-xl !text-xs font-bold"
                  style={
                    {
                      "--bink": "#a855f7",
                      "--bsurf": "#160d28",
                      color: "#e9d5ff",
                      borderColor: "rgba(168,85,247,0.35)",
                    } as React.CSSProperties
                  }
                >
                  <span className="btn-label">Cancel</span>
                </button>
                <button
                  type="submit"
                  className="btn fx-26 !py-2.5 !px-5 !rounded-xl !text-xs font-bold shadow-[0_0_24px_rgba(168,85,247,0.35)]"
                  style={
                    {
                      "--bink": "#9333ea",
                      "--bsurf": "#140b24",
                      color: "#ffffff",
                      borderColor: "rgba(192,132,252,0.7)",
                    } as React.CSSProperties
                  }
                >
                  <span className="btn-label">Create Channel</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
