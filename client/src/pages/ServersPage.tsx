import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PUBLIC_GAME_CATALOG } from "@ctp/shared";
import {
  Check,
  Crown,
  Edit3,
  Gamepad2,
  Globe,
  KeyRound,
  Link as LinkIcon,
  Lock,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  Search,
  Send,
  Server as ServerIcon,
  Trash2,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { GROUP_ICON_OPTIONS, GroupIconBadge } from "../components/GroupIconBadge";
import { HelixLoader } from "../components/HelixLoader";
import { useToast } from "../components/Toast";
import { useSocket } from "../context/SocketContext";
import { copyToClipboard } from "../utils/clipboard";

type ServersTab = "discover" | "my";
type ServerVisibility = "public" | "private" | "friends_only";

const REGIONS = ["Global", "Asia", "Europe", "North America", "South America"] as const;

interface ServerSummary {
  id: string;
  name: string;
  description: string;
  gameId: string;
  gameName: string;
  iconKey: string;
  visibility: ServerVisibility;
  maxPlayers: number;
  memberCount: number;
  onlineCount: number;
  region: string;
  hasPassword: boolean;
  activeRoomCode: string | null;
  ownerId: string;
  ownerDisplayName: string;
  isMember: boolean;
  isOwner: boolean;
  inviteCode?: string;
  createdAt: string;
}

interface ServerMemberItem {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  role: "owner" | "member";
  online: boolean;
  joinedAt: string;
}

interface ServerChatMessage {
  id: string;
  serverId: string;
  senderId: string;
  senderDisplayName: string;
  senderAvatarKey: string;
  senderRole: "owner" | "member";
  content: string;
  createdAt: string;
}

export function ServersPage() {
  const { user, apiFetch, openLoginModal } = useAuth();
  const { showToast } = useToast();
  const { subscribeServersUpdated, subscribeServerChat, createRoom } = useSocket();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [tab, setTab] = useState<ServersTab>("discover");
  const [discoverServers, setDiscoverServers] = useState<ServerSummary[]>([]);
  const [myServers, setMyServers] = useState<ServerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Filters
  const [query, setQuery] = useState("");
  const [gameFilter, setGameFilter] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  const [openSlotsOnly, setOpenSlotsOnly] = useState(false);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [cName, setCName] = useState("");
  const [cDesc, setCDesc] = useState("");
  const [cGameId, setCGameId] = useState(PUBLIC_GAME_CATALOG[0]?.id ?? "imposter");
  const [cIconKey, setCIconKey] = useState("shield");
  const [cVisibility, setCVisibility] = useState<ServerVisibility>("public");
  const [cMaxPlayers, setCMaxPlayers] = useState(16);
  const [cRegion, setCRegion] = useState<string>("Global");
  const [cPassword, setCPassword] = useState("");
  const [cError, setCError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Password join modal
  const [pwdTarget, setPwdTarget] = useState<ServerSummary | null>(null);
  const [joinPwd, setJoinPwd] = useState("");

  // Server Detail / Manage modal
  const [activeServer, setActiveServer] = useState<ServerSummary | null>(null);
  const [activeMembers, setActiveMembers] = useState<ServerMemberItem[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [eName, setEName] = useState("");
  const [eDesc, setEDesc] = useState("");
  const [eGameId, setEGameId] = useState("");
  const [eIconKey, setEIconKey] = useState("shield");
  const [eVisibility, setEVisibility] = useState<ServerVisibility>("public");
  const [eMaxPlayers, setEMaxPlayers] = useState(16);
  const [eRegion, setERegion] = useState("Global");
  const [ePassword, setEPassword] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [chatMessages, setChatMessages] = useState<ServerChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);

  const loadServers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (gameFilter) params.set("game", gameFilter);
      if (regionFilter) params.set("region", regionFilter);
      if (openSlotsOnly) params.set("openSlots", "1");
      const qs = params.toString() ? `?${params.toString()}` : "";
      const res = await apiFetch(`/api/servers${qs}`);
      if (res.ok) {
        const data = (await res.json()) as {
          discoverServers?: ServerSummary[];
          myServers?: ServerSummary[];
        };
        setDiscoverServers(data.discoverServers ?? []);
        setMyServers(data.myServers ?? []);
      }
    } catch {
      showToast("Network error while loading servers.", "error");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, gameFilter, openSlotsOnly, query, regionFilter, showToast]);

  useEffect(() => {
    void loadServers();
  }, [loadServers]);

  useEffect(() => {
    return subscribeServersUpdated(() => {
      void loadServers();
      if (activeServer) {
        void openServerDetail(activeServer.id);
      }
    });
  }, [activeServer, loadServers, subscribeServersUpdated]);

  useEffect(() => {
    if (!activeServer) {
      setChatMessages([]);
      setChatInput("");
      return;
    }
    let cancelled = false;
    void (async () => {
      const res = await apiFetch(`/api/servers/${activeServer.id}/messages`);
      if (!cancelled && res.ok) {
        const data = (await res.json()) as { messages?: ServerChatMessage[] };
        setChatMessages(data.messages ?? []);
      }
    })();
    const unsub = subscribeServerChat(activeServer.id, (raw) => {
      const msg = raw as ServerChatMessage;
      if (!msg || msg.serverId !== activeServer.id) return;
      setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeServer?.id, apiFetch, subscribeServerChat]);

  const handleSendServerChat = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeServer || sendingChat) return;
    const content = chatInput.trim();
    if (!content) return;
    setSendingChat(true);
    try {
      const res = await apiFetch(`/api/servers/${activeServer.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ content }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: ServerChatMessage;
        error?: string;
      };
      if (!res.ok || !data.message) {
        showToast(data.error || "Could not send message.", "error");
        return;
      }
      setChatInput("");
      setChatMessages((prev) => (prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!]));
    } finally {
      setSendingChat(false);
    }
  };

  const openServerDetail = useCallback(
    async (srvId: string, inviteCode?: string) => {
      if (!user) {
        openLoginModal();
        return;
      }
      setDetailLoading(true);
      setEditMode(false);
      setConfirmDelete(false);
      try {
        const qs = inviteCode ? `?invite=${encodeURIComponent(inviteCode)}` : "";
        const res = await apiFetch(`/api/servers/${srvId}${qs}`);
        const data = (await res.json().catch(() => ({}))) as {
          server?: ServerSummary;
          members?: ServerMemberItem[];
          error?: string;
        };
        if (!res.ok || !data.server) {
          showToast(data.error || "Unable to open server.", "error");
          return;
        }
        setActiveServer(data.server);
        setActiveMembers(data.members ?? []);
        setEName(data.server.name);
        setEDesc(data.server.description);
        setEGameId(data.server.gameId);
        setEIconKey(data.server.iconKey);
        setEVisibility(data.server.visibility);
        setEMaxPlayers(data.server.maxPlayers);
        setERegion(data.server.region);
        setEPassword("");
      } finally {
        setDetailLoading(false);
      }
    },
    [apiFetch, openLoginModal, showToast, user]
  );

  // Support invite link ?join=<id>&invite=<code>
  useEffect(() => {
    const joinId = searchParams.get("join");
    const inv = searchParams.get("invite") || "";
    if (user && joinId) {
      void (async () => {
        const res = await apiFetch(`/api/servers/${joinId}/join`, {
          method: "POST",
          body: JSON.stringify({ inviteCode: inv }),
        });
        if (res.ok) {
          showToast("Joined server via invite link!", "success");
          await loadServers();
        }
        await openServerDetail(joinId, inv);
      })();
    }
  }, [apiFetch, loadServers, openServerDetail, searchParams, showToast, user]);

  const handleCreateServer = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      openLoginModal();
      return;
    }
    setCError(null);
    if (cName.trim().length < 2) {
      setCError("Server name must be at least 2 characters.");
      return;
    }
    setCreating(true);
    try {
      const res = await apiFetch("/api/servers", {
        method: "POST",
        body: JSON.stringify({
          name: cName.trim(),
          description: cDesc.trim(),
          gameId: cGameId,
          iconKey: cIconKey,
          visibility: cVisibility,
          maxPlayers: Number(cMaxPlayers),
          region: cRegion,
          password: cVisibility === "private" ? cPassword.trim() : "",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        server?: ServerSummary;
        error?: string;
      };
      if (!res.ok || !data.server) {
        setCError(data.error || "Could not create server.");
        return;
      }
      showToast("Server created!", "success");
      setCreateOpen(false);
      setCName("");
      setCDesc("");
      setCPassword("");
      setTab("my");
      await loadServers();
    } catch {
      setCError("Network error while creating server.");
    } finally {
      setCreating(false);
    }
  };

  const handleJoinServer = async (srv: ServerSummary, password?: string) => {
    if (!user) {
      openLoginModal();
      return;
    }
    if (srv.visibility === "private" && srv.hasPassword && password === undefined) {
      setPwdTarget(srv);
      setJoinPwd("");
      return;
    }
    setBusyId(srv.id);
    try {
      const res = await apiFetch(`/api/servers/${srv.id}/join`, {
        method: "POST",
        body: JSON.stringify(password !== undefined ? { password } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Could not join server.", "error");
        return;
      }
      setPwdTarget(null);
      showToast(`Joined ${srv.name}!`, "success");
      await loadServers();
      await openServerDetail(srv.id);
    } finally {
      setBusyId(null);
    }
  };

  const handleLeaveServer = async (srvId: string) => {
    setBusyId(srvId);
    try {
      const res = await apiFetch(`/api/servers/${srvId}/leave`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Unable to leave server.", "error");
        return;
      }
      showToast("Left server.", "info");
      setActiveServer(null);
      await loadServers();
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeServer) return;
    setBusyId("edit");
    try {
      const res = await apiFetch(`/api/servers/${activeServer.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: eName.trim(),
          description: eDesc.trim(),
          gameId: eGameId,
          iconKey: eIconKey,
          visibility: eVisibility,
          maxPlayers: Number(eMaxPlayers),
          region: eRegion,
          ...(ePassword.trim() ? { password: ePassword.trim() } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Failed to update server.", "error");
        return;
      }
      showToast("Server updated!", "success");
      setEditMode(false);
      await loadServers();
      await openServerDetail(activeServer.id);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveMember = async (targetUserId: string) => {
    if (!activeServer) return;
    setBusyId(targetUserId);
    try {
      const res = await apiFetch(`/api/servers/${activeServer.id}/members/${targetUserId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showToast("Member removed.", "info");
        await loadServers();
        await openServerDetail(activeServer.id);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteServer = async () => {
    if (!activeServer) return;
    setBusyId("delete");
    try {
      const res = await apiFetch(`/api/servers/${activeServer.id}`, { method: "DELETE" });
      if (res.ok) {
        showToast("Server closed & deleted.", "info");
        setActiveServer(null);
        await loadServers();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyInviteLink = async (srv: ServerSummary) => {
    const url = srv.inviteCode
      ? `${window.location.origin}/servers?join=${srv.id}&invite=${encodeURIComponent(srv.inviteCode)}`
      : `${window.location.origin}/servers?join=${srv.id}`;
    if (await copyToClipboard(url)) {
      setCopiedLink(true);
      showToast("Server invite link copied!", "success");
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const handlePlayServerGame = async (srv: ServerSummary) => {
    if (!user) {
      openLoginModal();
      return;
    }
    if (srv.activeRoomCode) {
      navigate(`/r/${srv.activeRoomCode}`);
      return;
    }
    setBusyId(`play:${srv.id}`);
    try {
      const res = await createRoom(user.displayName, srv.gameId, user.avatarKey);
      if (!res.ok) {
        showToast(res.error || "Could not launch game room.", "error");
        return;
      }
      await apiFetch(`/api/servers/${srv.id}/active-room`, {
        method: "POST",
        body: JSON.stringify({ roomCode: res.code }),
      }).catch(() => {});
      navigate(`/r/${res.code}`);
    } finally {
      setBusyId(null);
    }
  };

  const renderServerCard = (s: ServerSummary) => {
    const full = s.memberCount >= s.maxPlayers;
    const pct = Math.min(100, Math.round((s.memberCount / Math.max(1, s.maxPlayers)) * 100));

    return (
      <div key={s.id} className="beam">
        <div className="beam-inner bg-[#0f0b1d] p-5 flex flex-col justify-between gap-4 h-full">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <GroupIconBadge iconKey={s.iconKey} size="md" />
                <div className="min-w-0">
                  <h3 className="font-extrabold text-base text-white truncate">{s.name}</h3>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-200">
                      <Gamepad2 className="w-2.5 h-2.5" /> {s.gameName}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/25 bg-[#150e28] px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                      {s.region}
                    </span>
                  </div>
                </div>
              </div>

              <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-violet-400/30 bg-black/35 px-2 py-0.5 text-[10px] font-bold uppercase text-violet-200">
                {s.visibility === "private" ? (
                  <>
                    <Lock className="w-2.5 h-2.5" /> Private
                  </>
                ) : s.visibility === "friends_only" ? (
                  <>
                    <Users className="w-2.5 h-2.5" /> Friends
                  </>
                ) : (
                  <>
                    <Globe className="w-2.5 h-2.5" /> Public
                  </>
                )}
              </span>
            </div>

            <p className="text-xs text-violet-200/75 line-clamp-2 min-h-[2rem]">
              {s.description || "Persistent RAGNAROK multiplayer community server."}
            </p>
          </div>

          <div className="space-y-3 pt-2 border-t border-violet-500/15">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                <span className="text-violet-300/80 truncate">
                  Host: <strong className="text-white">{s.ownerDisplayName}</strong>
                </span>
                <span className={full ? "text-rose-400 font-bold" : "text-emerald-400 font-bold"}>
                  {s.memberCount}/{s.maxPlayers} players
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-violet-950/70 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    full ? "bg-rose-500" : "bg-gradient-to-r from-violet-500 to-fuchsia-500"
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              {s.isMember ? (
                <>
                  {s.activeRoomCode || s.isOwner ? (
                    <button
                      type="button"
                      disabled={busyId === `play:${s.id}`}
                      onClick={() => void handlePlayServerGame(s)}
                      className="btn fx-26 flex-1 !min-h-[38px] !rounded-full !text-xs"
                    >
                      <span className="btn-label">
                        <Play className="w-3.5 h-3.5" />
                        <span>
                          {busyId === `play:${s.id}`
                            ? "Starting..."
                            : s.activeRoomCode
                              ? `Join ${s.gameName} (${s.activeRoomCode})`
                              : `Start ${s.gameName}`}
                        </span>
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void openServerDetail(s.id)}
                      className="btn fx-50 flex-1 !min-h-[38px] !rounded-full !border-amber-400/40 !text-amber-200 !text-xs"
                    >
                      <span className="btn-label">Waiting for Host</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void openServerDetail(s.id)}
                    className="btn fx-50 !min-h-[38px] !px-3.5 !rounded-full !border-violet-400/50 !text-xs"
                  >
                    <span className="btn-label">
                      {s.isOwner ? "Manage" : "Open"}
                    </span>
                  </button>
                </>
              ) : full ? (
                <span className="inline-flex flex-1 justify-center rounded-full border border-rose-500/35 bg-rose-500/10 py-2 text-xs font-bold text-rose-300">
                  Server Full
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busyId === s.id}
                  onClick={() => void handleJoinServer(s)}
                  className="btn fx-26 flex-1 !min-h-[38px] !rounded-full !text-xs"
                >
                  <span className="btn-label">
                    {busyId === s.id ? "Joining..." : "Join Server"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="ctp-container py-6 sm:py-8 max-w-6xl space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-violet-500/30 bg-[#0c0818] p-6 sm:p-8 shadow-[0_0_40px_rgba(139,92,246,0.16)]">
        <img
          src="/friends-torii-banner.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-70"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0a0714] via-[#0d081c]/88 to-[#130a26]/35"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 sm:gap-5">
            <div className="hidden xs:flex sm:flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-violet-400/45 bg-gradient-to-br from-violet-500/35 via-fuchsia-600/20 to-indigo-700/35 shadow-[0_0_28px_rgba(139,92,246,0.45)]">
              <ServerIcon className="w-8 h-8 text-violet-200 drop-shadow-[0_0_10px_rgba(167,139,250,0.85)]" />
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-[0.26em] text-violet-300/80 font-semibold">
                MULTIPLAYER LOBBIES
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight bg-gradient-to-r from-white via-violet-100 to-violet-400 bg-clip-text text-transparent">
                Find Your Server
              </h1>
              <p className="text-xs sm:text-sm text-violet-100/75 max-w-xl">
                Discover communities, join players and play together.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!user) {
                openLoginModal();
                return;
              }
              setCreateOpen(true);
            }}
            className="btn fx-26 !min-h-[44px] !rounded-full !px-6 self-start sm:self-auto shrink-0 shadow-[0_0_24px_rgba(139,92,246,0.4)]"
          >
            <span className="btn-label">
              <Plus className="w-4 h-4" />
              <span>Create Server</span>
            </span>
          </button>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-violet-500/20 pb-4">
        <div
          role="tablist"
          aria-label="Servers view"
          className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/25 bg-[#0e0a1a]/90 p-1.5 self-start"
        >
          {(
            [
              { id: "discover", label: "Discover Servers", count: discoverServers.length },
              { id: "my", label: "My Servers", count: myServers.length },
            ] as Array<{ id: ServersTab; label: string; count: number }>
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`btn fx-50 !min-h-[38px] !px-4 !py-1.5 !rounded-full !text-xs sm:!text-sm !normal-case !tracking-normal font-bold ${
                  active
                    ? "!border-violet-400/75 bg-gradient-to-r from-violet-600/40 via-fuchsia-600/20 to-indigo-600/35 !text-white shadow-[0_0_20px_rgba(139,92,246,0.42)]"
                    : "!border-transparent bg-transparent !text-violet-200/75 hover:!text-white"
                }`}
              >
                <span className="btn-label">
                  <span>{t.label}</span>
                  <span className="font-mono-tabular text-[11px] px-1.5 py-0.5 rounded-full bg-[#1a1230] border border-violet-400/30 text-violet-200">
                    {t.count}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {tab === "discover" && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex items-center flex-1 sm:flex-initial sm:w-56">
              <Search className="w-4 h-4 text-violet-300/70 absolute left-3.5 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search servers..."
                aria-label="Search servers"
                className="w-full rounded-full border border-violet-500/25 bg-[#0e0a1a]/90 pl-10 pr-4 py-2 text-xs text-white placeholder:text-violet-300/50 focus:outline-none focus:border-violet-400/70"
              />
            </label>

            <select
              value={gameFilter}
              onChange={(e) => setGameFilter(e.target.value)}
              aria-label="Filter by game"
              className="rounded-full border border-violet-500/25 bg-[#0e0a1a]/90 px-3.5 py-2 text-xs text-violet-100 focus:outline-none focus:border-violet-400/70"
            >
              <option value="">All Games</option>
              {PUBLIC_GAME_CATALOG.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              aria-label="Filter by region"
              className="rounded-full border border-violet-500/25 bg-[#0e0a1a]/90 px-3.5 py-2 text-xs text-violet-100 focus:outline-none focus:border-violet-400/70"
            >
              <option value="">All Regions</option>
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOpenSlotsOnly((v) => !v)}
              className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                openSlotsOnly
                  ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-300"
                  : "border-violet-500/25 bg-[#0e0a1a]/90 text-violet-200/80 hover:border-violet-400/50"
              }`}
            >
              Open Slots
            </button>
          </div>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="rounded-3xl border border-violet-500/25 bg-[#0c0818] p-10 text-center text-sm text-violet-200/70 animate-pulse">
          Loading RAGNAROK servers...
        </div>
      ) : tab === "discover" ? (
        discoverServers.length === 0 ? (
          <div className="rounded-3xl border border-violet-500/25 bg-gradient-to-b from-[#0d091a] to-[#130c28] p-10 text-center space-y-3">
            <ServerIcon className="w-9 h-9 mx-auto text-violet-400 opacity-85" />
            <div className="text-lg font-extrabold text-white">No servers found</div>
            <p className="text-xs text-violet-200/70 max-w-md mx-auto">
              No public servers match your current filters — create your own server to get started!
            </p>
            <button
              type="button"
              onClick={() => (user ? setCreateOpen(true) : openLoginModal())}
              className="btn fx-26 !rounded-full !px-5 !text-xs"
            >
              <span className="btn-label">Create Server</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {discoverServers.map(renderServerCard)}
          </div>
        )
      ) : !user ? (
        <div className="rounded-3xl border border-violet-500/25 bg-[#0e0a1b] p-10 text-center space-y-3">
          <ServerIcon className="w-9 h-9 mx-auto text-violet-400" />
          <div className="text-base font-bold text-white">Sign in to view My Servers</div>
          <button type="button" onClick={openLoginModal} className="btn fx-26 !rounded-full !px-5 !text-xs">
            <span className="btn-label">Sign in</span>
          </button>
        </div>
      ) : myServers.length === 0 ? (
        <div className="rounded-3xl border border-violet-500/25 bg-gradient-to-b from-[#0d091a] to-[#130c28] p-10 text-center space-y-3">
          <ServerIcon className="w-9 h-9 mx-auto text-violet-400 opacity-85" />
          <div className="text-lg font-extrabold text-white">You haven&apos;t joined or created any servers yet</div>
          <p className="text-xs text-violet-200/70 max-w-md mx-auto">
            Create your own persistent multiplayer lobby or browse Discover Servers.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {myServers.map(renderServerCard)}
        </div>
      )}

      {/* Create Server Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl border border-violet-500/40 bg-[#0e0a1b] p-6 shadow-[0_0_48px_rgba(139,92,246,0.28)] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-violet-400 font-bold">
                  HOST COMMUNITY LOBBY
                </div>
                <h2 className="text-xl font-extrabold text-white">Create Server</h2>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-violet-500/25 p-2 text-violet-200/75 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateServer} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-violet-200">
                    Server Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={48}
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="e.g. Midnight Trivia Asia"
                    className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-violet-200">Game</label>
                  <select
                    value={cGameId}
                    onChange={(e) => setCGameId(e.target.value)}
                    className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30"
                  >
                    {PUBLIC_GAME_CATALOG.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-violet-200">Description</label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                  placeholder="Describe your server rules or vibe..."
                  className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-violet-200">Region</label>
                  <select
                    value={cRegion}
                    onChange={(e) => setCRegion(e.target.value)}
                    className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30"
                  >
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-violet-200">Max Players (2–100)</label>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={cMaxPlayers}
                    onChange={(e) => setCMaxPlayers(Number(e.target.value))}
                    className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-violet-200">Server Icon</label>
                <div className="grid grid-cols-4 gap-2">
                  {GROUP_ICON_OPTIONS.map((opt) => {
                    const Icon = opt.Icon;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setCIconKey(opt.key)}
                        className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-semibold ${
                          cIconKey === opt.key
                            ? "border-violet-400 bg-violet-500/20 text-white"
                            : "border-violet-500/20 bg-[#090612] text-violet-200/70"
                        }`}
                      >
                        <Icon className="w-4 h-4 text-violet-300" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-violet-200">Visibility</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "public", label: "Public", Icon: Globe },
                      { id: "friends_only", label: "Friends-Only", Icon: Users },
                      { id: "private", label: "Private", Icon: Lock },
                    ] as const
                  ).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCVisibility(id)}
                      className={`rounded-xl border p-2.5 text-xs font-bold flex items-center justify-center gap-1.5 ${
                        cVisibility === id
                          ? "border-violet-400 bg-violet-500/20 text-white"
                          : "border-violet-500/20 bg-[#090612] text-violet-200/70"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {cVisibility === "private" && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-violet-200">
                    Optional Password <span className="text-violet-300/60 font-normal">(for Private server)</span>
                  </label>
                  <input
                    type="password"
                    maxLength={64}
                    value={cPassword}
                    onChange={(e) => setCPassword(e.target.value)}
                    placeholder="Leave empty for invite-link-only"
                    className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30"
                  />
                </div>
              )}

              {cError && (
                <p className="text-xs font-semibold text-rose-400" role="alert">
                  {cError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-violet-500/20">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="btn fx-50 !min-h-[40px] !rounded-full !px-5 !text-xs"
                >
                  <span className="btn-label">Cancel</span>
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="btn fx-26 !min-h-[40px] !rounded-full !px-6 !text-xs"
                >
                  <span className="btn-label">{creating ? "Creating..." : "Create Server"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Password Modal for Private Server */}
      {pwdTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPwdTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-violet-500/40 bg-[#0e0a1b] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-white font-extrabold">
              <KeyRound className="w-5 h-5 text-violet-400" />
              <h2>Enter Server Password</h2>
            </div>
            <p className="text-xs text-violet-200/75">
              <strong>{pwdTarget.name}</strong> requires a password to join.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleJoinServer(pwdTarget, joinPwd);
              }}
              className="space-y-3"
            >
              <input
                type="password"
                required
                autoFocus
                value={joinPwd}
                onChange={(e) => setJoinPwd(e.target.value)}
                placeholder="Server password..."
                className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPwdTarget(null)}
                  className="btn fx-50 !min-h-[36px] !rounded-full !px-4 !text-xs"
                >
                  <span className="btn-label">Cancel</span>
                </button>
                <button type="submit" className="btn fx-26 !min-h-[36px] !rounded-full !px-5 !text-xs">
                  <span className="btn-label">Join</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Server Detail / Management Modal */}
      {activeServer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveServer(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-violet-500/40 bg-[#0e0a1b] p-6 shadow-[0_0_48px_rgba(139,92,246,0.28)] space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <GroupIconBadge iconKey={activeServer.iconKey} size="lg" />
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold text-white truncate">{activeServer.name}</h2>
                  <p className="text-xs text-violet-200/75">
                    {activeServer.gameName} · {activeServer.region} · {activeServer.memberCount}/{activeServer.maxPlayers} players
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close server details"
                onClick={() => setActiveServer(null)}
                className="rounded-xl border border-violet-500/25 p-2 text-violet-200/75 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editMode ? (
              <>
                <p className="text-xs sm:text-sm text-violet-100/80">
                  {activeServer.description || "Persistent RAGNAROK multiplayer server."}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  {activeServer.activeRoomCode || activeServer.isOwner ? (
                    <button
                      type="button"
                      disabled={busyId === `play:${activeServer.id}`}
                      onClick={() => void handlePlayServerGame(activeServer)}
                      className="btn fx-26 !min-h-[36px] !rounded-full !px-4 !text-xs"
                    >
                      <span className="btn-label">
                        <Play className="w-3.5 h-3.5" />
                        <span>
                          {busyId === `play:${activeServer.id}`
                            ? "Starting..."
                            : activeServer.activeRoomCode
                              ? `Join ${activeServer.gameName} (${activeServer.activeRoomCode})`
                              : `Start ${activeServer.gameName} Match`}
                        </span>
                      </span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-2.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-3.5 py-1.5 text-xs text-amber-200">
                      <HelixLoader className="w-7 h-3.5" />
                      <span>Waiting for host ({activeServer.ownerDisplayName}) to start {activeServer.gameName}...</span>
                    </div>
                  )}

                  {activeServer.inviteCode && (
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink(activeServer)}
                      className="btn fx-50 !min-h-[36px] !rounded-full !px-4 !border-violet-400/50 !text-xs"
                    >
                      <span className="btn-label">
                        {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <LinkIcon className="w-3.5 h-3.5" />}
                        <span>{copiedLink ? "Invite Link Copied" : "Copy Invite Link"}</span>
                      </span>
                    </button>
                  )}

                  {activeServer.isOwner ? (
                    <button
                      type="button"
                      onClick={() => setEditMode(true)}
                      className="btn fx-26 !min-h-[36px] !rounded-full !px-4 !text-xs"
                    >
                      <span className="btn-label">
                        <Edit3 className="w-3.5 h-3.5" /> Edit Server
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === activeServer.id}
                      onClick={() => void handleLeaveServer(activeServer.id)}
                      className="btn fx-50 !min-h-[36px] !rounded-full !px-4 !border-rose-500/40 !text-rose-300 !text-xs"
                    >
                      <span className="btn-label">
                        <LogOut className="w-3.5 h-3.5" /> Leave Server
                      </span>
                    </button>
                  )}
                </div>

                {/* Dedicated Server Chat */}
                <div className="space-y-2.5 pt-3 border-t border-violet-500/20">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-300">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Server Chat</span>
                    </div>
                    <span className="text-[10px] font-mono text-violet-300/65">
                      Closes after 15m idle
                    </span>
                  </div>

                  <div className="h-44 overflow-y-auto rounded-2xl border border-violet-500/20 bg-[#090612] p-3 space-y-2">
                    {chatMessages.length === 0 ? (
                      <p className="text-xs text-violet-200/60 text-center py-8">
                        No messages yet — chat with the server while waiting for the host!
                      </p>
                    ) : (
                      chatMessages.map((m) => (
                        <div key={m.id} className="flex items-start gap-2.5 text-xs">
                          <PixelAvatarBadge avatarKey={m.senderAvatarKey} size={26} animated={false} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-violet-200">{m.senderDisplayName}</span>
                              {m.senderRole === "owner" && (
                                <Crown className="w-3 h-3 text-amber-400 shrink-0" />
                              )}
                              <span className="font-mono text-[10px] text-violet-300/55">
                                {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              </span>
                            </div>
                            <p className="text-violet-100/90 break-words">{m.content}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleSendServerChat} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={1000}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Message server..."
                      className="flex-1 rounded-full border border-violet-500/30 bg-[#090612] px-3.5 py-2 text-xs text-white placeholder:text-violet-300/45 focus:outline-none focus:border-violet-400/70"
                    />
                    <button
                      type="submit"
                      disabled={sendingChat || !chatInput.trim()}
                      className="btn fx-26 !min-h-[34px] !rounded-full !px-4 !text-xs shrink-0"
                    >
                      <span className="btn-label">
                        <Send className="w-3 h-3" /> Send
                      </span>
                    </button>
                  </form>
                </div>

                {/* Members */}
                <div className="space-y-2.5 pt-2 border-t border-violet-500/20">
                  <div className="text-xs font-bold uppercase tracking-wider text-violet-300">
                    Members ({activeMembers.length})
                  </div>
                  {detailLoading ? (
                    <div className="text-xs text-violet-200/70 animate-pulse">Loading members...</div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto">
                      {activeMembers.map((m) => (
                        <div
                          key={m.userId}
                          className="rounded-xl border border-violet-500/20 bg-[#090612] p-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PixelAvatarBadge avatarKey={m.avatarKey} size={34} animated={false} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="text-xs font-bold text-white truncate">{m.displayName}</span>
                                {m.role === "owner" && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                              </div>
                              <div className="text-[10px] font-mono text-violet-300/75">
                                ID: {m.playerId} · {m.online ? "Online" : "Offline"}
                              </div>
                            </div>
                          </div>
                          {activeServer.isOwner && m.role !== "owner" && (
                            <button
                              type="button"
                              disabled={busyId === m.userId}
                              onClick={() => void handleRemoveMember(m.userId)}
                              title={`Remove ${m.displayName}`}
                              className="rounded-lg border border-violet-500/20 p-1.5 text-violet-300/70 hover:text-rose-400"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {activeServer.isOwner && (
                  <div className="pt-3 border-t border-rose-500/25 flex items-center justify-between gap-3">
                    <span className="text-xs text-rose-300/80">Close or delete this server permanently</span>
                    {confirmDelete ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === "delete"}
                          onClick={() => void handleDeleteServer()}
                          className="rounded-full bg-rose-600 hover:bg-rose-500 px-4 py-1.5 text-xs font-bold text-white"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="rounded-full border border-violet-500/30 px-3 py-1.5 text-xs text-violet-200"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 px-4 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/15"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete Server
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-violet-200">Server Name</label>
                    <input
                      type="text"
                      required
                      maxLength={48}
                      value={eName}
                      onChange={(e) => setEName(e.target.value)}
                      className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-violet-200">Game</label>
                    <select
                      value={eGameId}
                      onChange={(e) => setEGameId(e.target.value)}
                      className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30"
                    >
                      {PUBLIC_GAME_CATALOG.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-violet-200">Description</label>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={eDesc}
                    onChange={(e) => setEDesc(e.target.value)}
                    className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30 resize-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={eRegion}
                    onChange={(e) => setERegion(e.target.value)}
                    className="ctp-input text-xs !bg-[#090612] !border-violet-500/30"
                  >
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={eMaxPlayers}
                    onChange={(e) => setEMaxPlayers(Number(e.target.value))}
                    className="ctp-input text-xs !bg-[#090612] !border-violet-500/30"
                  />
                  <select
                    value={eVisibility}
                    onChange={(e) => setEVisibility(e.target.value as ServerVisibility)}
                    className="ctp-input text-xs !bg-[#090612] !border-violet-500/30"
                  >
                    <option value="public">Public</option>
                    <option value="friends_only">Friends-Only</option>
                    <option value="private">Private</option>
                  </select>
                </div>

                {eVisibility === "private" && (
                  <input
                    type="password"
                    maxLength={64}
                    value={ePassword}
                    onChange={(e) => setEPassword(e.target.value)}
                    placeholder="New password (leave blank to keep current)"
                    className="ctp-input w-full text-xs !bg-[#090612] !border-violet-500/30"
                  />
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditMode(false)}
                    className="btn fx-50 !min-h-[36px] !rounded-full !px-4 !text-xs"
                  >
                    <span className="btn-label">Cancel</span>
                  </button>
                  <button
                    type="submit"
                    disabled={busyId === "edit"}
                    className="btn fx-26 !min-h-[36px] !rounded-full !px-5 !text-xs"
                  >
                    <span className="btn-label">{busyId === "edit" ? "Saving..." : "Save Changes"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
