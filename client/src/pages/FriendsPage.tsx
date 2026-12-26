import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Bell,
  Check,
  Clock,
  Copy,
  Link as LinkIcon,
  MessageSquare,
  Search,
  Shield,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { GroupsSection } from "../components/GroupsSection";
import { copyToClipboard } from "../utils/clipboard";

type CommunityTab = "friends" | "groups";
type FriendsTab = "all" | "add" | "requests";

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

interface SearchResultItem {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  online: boolean;
  relationStatus: "none" | "friends" | "outgoing_pending" | "incoming_pending";
  requestId: string | null;
}

function setDirectionEdge(e: React.PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--edge-x", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--edge-y", `${e.clientY - r.top}px`);
}

export function FriendsPage() {
  const { user, loading: authLoading, apiFetch, openLoginModal } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialCommunity: CommunityTab = searchParams.get("tab") === "groups" ? "groups" : "friends";
  const addParam = searchParams.get("add") || "";

  const [communityTab, setCommunityTab] = useState<CommunityTab>(initialCommunity);
  const [tab, setTab] = useState<FriendsTab>(addParam ? "add" : "all");
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [friendSearch, setFriendSearch] = useState("");
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [usernameQuery, setUsernameQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<SearchResultItem[] | null>(null);
  const [selfMatch, setSelfMatch] = useState(false);
  const [copiedMyId, setCopiedMyId] = useState(false);
  const [copiedFriendLink, setCopiedFriendLink] = useState(false);

  const handleCopyMyId = async () => {
    if (!user?.playerId) return;
    if (await copyToClipboard(user.playerId)) {
      setCopiedMyId(true);
      setTimeout(() => setCopiedMyId(false), 1800);
    }
  };

  const handleCopyFriendLink = async () => {
    if (!user?.playerId) return;
    const url = `${window.location.origin}/friends?add=${encodeURIComponent(user.playerId)}`;
    if (await copyToClipboard(url)) {
      setCopiedFriendLink(true);
      setTimeout(() => setCopiedFriendLink(false), 1800);
    }
  };

  useEffect(() => {
    if (searchParams.get("tab") === "groups") {
      setCommunityTab("groups");
    }
  }, [searchParams]);

  const loadFriends = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/friends");
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Unable to load friends.");
        return;
      }
      const data = (await res.json()) as {
        friends?: FriendItem[];
        incoming?: FriendRequestItem[];
        outgoing?: FriendRequestItem[];
      };
      setFriends(data.friends ?? []);
      setIncoming(data.incoming ?? []);
      setOutgoing(data.outgoing ?? []);
    } catch {
      setError("Network error while loading friends.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, user]);

  useEffect(() => {
    if (user) {
      void loadFriends();
    }
  }, [user, loadFriends]);

  const onlineCount = useMemo(() => friends.filter((f) => f.online).length, [friends]);

  const filteredFriends = useMemo(() => {
    const q = friendSearch.trim().toLowerCase().replace(/^#/, "");
    if (!q) return friends;
    return friends.filter(
      (f) => f.displayName.toLowerCase().includes(q) || (f.playerId || "").toLowerCase().includes(q)
    );
  }, [friends, friendSearch]);

  const runUserSearch = useCallback(
    async (rawQuery: string) => {
      setSearchError(null);
      setSelfMatch(false);
      setActionMsg(null);
      const q = rawQuery.trim();
      if (q.length < 2) {
        setSearchError("Enter a Player ID (e.g. 54829103) or exact username.");
        return;
      }
      setSearching(true);
      try {
        const res = await apiFetch(`/api/friends/search?q=${encodeURIComponent(q)}`);
        const data = (await res.json().catch(() => ({}))) as {
          results?: SearchResultItem[];
          selfMatch?: boolean;
          error?: string;
        };
        if (!res.ok) {
          setSearchError(data.error || "Search failed.");
          setSearchResults(null);
          return;
        }
        setSelfMatch(Boolean(data.selfMatch));
        setSearchResults(data.results ?? []);
      } catch {
        setSearchError("Network error while searching.");
      } finally {
        setSearching(false);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    if (user && addParam) {
      setCommunityTab("friends");
      setTab("add");
      setUsernameQuery(addParam);
      void runUserSearch(addParam);
    }
  }, [user, addParam, runUserSearch]);

  const handleSearchUser = async (e: FormEvent) => {
    e.preventDefault();
    await runUserSearch(usernameQuery);
  };

  const handleSendRequest = async (targetUserId: string) => {
    setBusyId(targetUserId);
    setActionMsg(null);
    try {
      const res = await apiFetch("/api/friends/request", {
        method: "POST",
        body: JSON.stringify({ targetUserId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        request?: { id: string };
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setActionMsg({ type: "err", text: data.error || "Could not send friend request." });
        return;
      }
      setSearchResults((prev) =>
        prev
          ? prev.map((r) =>
              r.userId === targetUserId
                ? { ...r, relationStatus: "outgoing_pending", requestId: data.request?.id ?? null }
                : r
            )
          : prev
      );
      setActionMsg({ type: "ok", text: "Friend request sent!" });
      await loadFriends();
    } catch {
      setActionMsg({ type: "err", text: "Network error while sending request." });
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (requestId: string) => {
    setBusyId(requestId);
    setActionMsg(null);
    try {
      const res = await apiFetch(`/api/friends/requests/${requestId}/accept`, { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionMsg({ type: "err", text: data.error || "Could not accept request." });
        return;
      }
      setIncoming((prev) => prev.filter((r) => r.id !== requestId));
      setActionMsg({ type: "ok", text: "Friend request accepted!" });
      await loadFriends();
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (requestId: string) => {
    setBusyId(requestId);
    setActionMsg(null);
    try {
      const res = await apiFetch(`/api/friends/requests/${requestId}/decline`, { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionMsg({ type: "err", text: data.error || "Could not decline request." });
        return;
      }
      setIncoming((prev) => prev.filter((r) => r.id !== requestId));
      setActionMsg({ type: "ok", text: "Friend request declined." });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (requestId: string) => {
    setBusyId(requestId);
    setActionMsg(null);
    try {
      const res = await apiFetch(`/api/friends/requests/${requestId}/cancel`, { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionMsg({ type: "err", text: data.error || "Could not cancel request." });
        return;
      }
      setOutgoing((prev) => prev.filter((r) => r.id !== requestId));
      setActionMsg({ type: "ok", text: "Outgoing request cancelled." });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveFriend = async (friendUserId: string) => {
    setBusyId(friendUserId);
    setActionMsg(null);
    try {
      const res = await apiFetch(`/api/friends/${friendUserId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionMsg({ type: "err", text: data.error || "Could not remove friend." });
        return;
      }
      setFriends((prev) => prev.filter((f) => f.userId !== friendUserId));
      setConfirmRemoveId(null);
      setActionMsg({ type: "ok", text: "Friend removed." });
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading) {
    return (
      <div className="ctp-container py-14 max-w-4xl">
        <div className="ctp-card p-8 text-center text-sm text-[var(--muted)] animate-pulse">
          Loading Friends...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="ctp-container py-14 max-w-lg">
        <div className="beam">
          <div className="beam-inner bg-[var(--surface)] p-8 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/15 border border-violet-500/35 text-violet-400">
              <Users className="h-7 w-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-extrabold tracking-tight">Friends</h1>
              <p className="text-sm text-[var(--muted)]">
                Sign in to add friends by username, manage requests, and see who is online.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={openLoginModal}
                className="btn fx-26 !rounded-xl !px-6"
              >
                <span className="btn-label">Sign in to Continue</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const totalRequests = incoming.length + outgoing.length;

  return (
    <div className="ctp-container py-6 sm:py-8 max-w-6xl space-y-6">
      {/* Hero Banner Header */}
      <div className="relative overflow-hidden rounded-3xl border border-violet-500/30 bg-[#0c0818] p-6 sm:p-8 shadow-[0_0_40px_rgba(139,92,246,0.16)]">
        <img
          src="/friends-torii-banner.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-75"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0a0714] via-[#0d081c]/88 to-[#130a26]/35"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 sm:gap-5">
            <div className="hidden xs:flex sm:flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-violet-400/45 bg-gradient-to-br from-violet-500/35 via-fuchsia-600/20 to-indigo-700/35 shadow-[0_0_28px_rgba(139,92,246,0.45)]">
              <Users className="w-8 h-8 text-violet-200 drop-shadow-[0_0_10px_rgba(167,139,250,0.85)]" />
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-[0.26em] text-violet-300/80 font-semibold">
                SOCIAL · CONNECT · PLAY
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight bg-gradient-to-r from-white via-violet-100 to-violet-400 bg-clip-text text-transparent">
                {communityTab === "groups" ? "Groups & Communities" : "Friends"}
              </h1>
              <p className="text-xs sm:text-sm text-violet-100/75 max-w-xl">
                Connect with players, join groups and be part of the RAGNAROK community.
              </p>
              {user.playerId && (
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyMyId()}
                    className="inline-flex items-center gap-2 rounded-full border border-violet-400/40 bg-violet-950/60 px-3 py-1 font-mono text-[11px] font-bold text-violet-200 hover:border-violet-300/70 hover:bg-violet-900/60 transition-colors"
                  >
                    <span>Your Player ID: {user.playerId}</span>
                    {copiedMyId ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <Check className="w-3.5 h-3.5" /> Copied
                      </span>
                    ) : (
                      <Copy className="w-3.5 h-3.5 opacity-80" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyFriendLink()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-950/60 px-3 py-1 text-[11px] font-bold text-violet-200 hover:border-violet-300/70 hover:bg-violet-900/60 transition-colors"
                  >
                    {copiedFriendLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Friend Link Copied</span>
                      </>
                    ) : (
                      <>
                        <LinkIcon className="w-3.5 h-3.5 opacity-80" />
                        <span>Copy Friend Invite Link</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            {/* Main Community Switcher: Friends | Groups */}
            <div
              role="tablist"
              aria-label="Community mode"
              className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-[#0d0819]/90 p-1"
            >
              {(
                [
                  { id: "friends", label: "Friends", Icon: Users },
                  { id: "groups", label: "Groups", Icon: Shield },
                ] as Array<{ id: CommunityTab; label: string; Icon: typeof Users }>
              ).map((m) => {
                const active = communityTab === m.id;
                const Icon = m.Icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setCommunityTab(m.id);
                      setSearchParams(m.id === "groups" ? { tab: "groups" } : {});
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-gradient-to-r from-violet-600/65 to-fuchsia-600/45 text-white shadow-[0_0_16px_rgba(139,92,246,0.45)]"
                        : "text-violet-200/75 hover:text-white"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {communityTab === "groups" ? (
        <GroupsSection />
      ) : (
        <>
          {/* Friends Sub-Tabs + Search Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-violet-200 dark:border-violet-500/20 pb-4">
        <div
          role="tablist"
          aria-label="Friends sections"
          className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-violet-200 dark:border-violet-500/25 bg-white/95 dark:bg-[#0e0a1a]/90 p-1.5 shadow-sm dark:shadow-none"
        >
          {(
            [
              { id: "all", label: "All Friends", count: friends.length, Icon: Users },
              { id: "add", label: "Add Friend", Icon: UserPlus },
              { id: "requests", label: "Requests", count: totalRequests, Icon: Bell },
            ] as Array<{ id: FriendsTab; label: string; count?: number; Icon: typeof Users }>
          ).map((t) => {
            const active = tab === t.id;
            const TabIcon = t.Icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-colors ${
                  active
                    ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-[0_0_16px_rgba(139,92,246,0.35)]"
                    : "text-slate-600 dark:text-violet-200/75 hover:text-slate-900 dark:hover:text-white hover:bg-violet-50 dark:hover:bg-white/5"
                }`}
              >
                <TabIcon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {typeof t.count === "number" && (
                  <span
                    className={`font-mono-tabular text-[11px] px-1.5 py-0.5 rounded-full border ${
                      active
                        ? "bg-white/20 border-white/25 text-white"
                        : "bg-violet-100 border-violet-200 text-violet-700 dark:bg-[#1a1230] dark:border-violet-400/30 dark:text-violet-200"
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {tab === "all" && (
          <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-end">
            <div className="inline-flex items-center gap-2 text-xs font-mono-tabular shrink-0">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-bold text-emerald-700 dark:text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {onlineCount} Online
              </span>
            </div>
            <label className="relative flex items-center w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 dark:text-violet-300/70 absolute left-3.5 pointer-events-none" />
              <input
                type="search"
                value={friendSearch}
                onChange={(e) => setFriendSearch(e.target.value)}
                placeholder="Search friends..."
                aria-label="Search friends by name or Player ID"
                className="w-full rounded-full border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1a]/90 pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-violet-300/50 focus:outline-none focus:border-violet-500 dark:focus:border-violet-400/70 focus:shadow-[0_0_16px_rgba(139,92,246,0.22)] transition"
              />
            </label>
          </div>
        )}
      </div>

      {actionMsg && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 ${
            actionMsg.type === "ok"
              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          <span>{actionMsg.text}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            aria-label="Dismiss message"
            className="opacity-75 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-400">
          {error}
        </div>
      )}

      {/* TAB 1: All Friends */}
      {tab === "all" && (
        <div className="space-y-4">
          {loading ? (
            <div className="rounded-3xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0c0818] p-10 text-center text-sm text-slate-600 dark:text-violet-200/70 animate-pulse">
              Loading your friends list...
            </div>
          ) : filteredFriends.length === 0 ? (
            <div className="relative overflow-hidden rounded-3xl border border-violet-200 dark:border-violet-500/30 bg-gradient-to-b from-violet-50 via-white to-violet-100/80 dark:from-[#0d091a] dark:via-[#0a0715] dark:to-[#150c2b] px-6 py-12 text-center shadow-[0_0_40px_rgba(139,92,246,0.14)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-32 opacity-75"
                style={{
                  background:
                    "radial-gradient(ellipse 80% 90% at 50% 100%, rgba(139,92,246,0.28), transparent 70%)",
                }}
              />
              <div className="relative z-10 flex flex-col items-center space-y-4">
                <div className="relative w-44 h-36 sm:w-52 sm:h-40 rounded-2xl overflow-hidden bg-[#0b0716]">
                  <img
                    src="/friends-empty-chibi.jpg"
                    alt="No friends yet illustration"
                    className="w-full h-full object-cover mix-blend-lighten"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        "radial-gradient(circle at 50% 50%, transparent 45%, #0b0716 95%)",
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                    {friends.length === 0 ? "No friends yet" : "No matching friends"}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-violet-200/70 max-w-md mx-auto">
                    {friends.length === 0
                      ? "Find your friends on RAGNAROK and start your gaming journey together!"
                      : "Try a different username or Player ID filter."}
                  </p>
                </div>
                {friends.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setTab("add")}
                    className="btn fx-50 !min-h-[42px] !rounded-full !px-6 !border-violet-500/65 bg-violet-600 dark:bg-[#150d2a]/90 !text-white shadow-[0_0_24px_rgba(139,92,246,0.3)] hover:!border-violet-400"
                  >
                    <span className="btn-label">
                      <Search className="w-4 h-4 text-violet-100 dark:text-violet-300" />
                      <span>Find Friends</span>
                    </span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredFriends.map((f) => (
                <div key={f.userId} className="beam">
                  <div className="beam-inner bg-white dark:bg-[#0f0b1d] p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <PixelAvatarBadge avatarKey={f.avatarKey} size={44} />
                        <span
                          title={f.online ? "Online" : "Offline"}
                          className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-[var(--surface)] ${
                            f.online ? "bg-emerald-500" : "bg-slate-500"
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-sm truncate">{f.displayName}</span>
                          {f.playerId && (
                            <span className="shrink-0 rounded-md bg-violet-500/15 border border-violet-400/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 dark:text-violet-300">
                              ID: {f.playerId}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] flex items-center gap-2 text-[var(--muted)]">
                          <span className={f.online ? "text-emerald-600 dark:text-emerald-400 font-semibold" : ""}>
                            {f.online ? "Online" : "Offline"}
                          </span>
                          <span>·</span>
                          <span className="truncate">
                            Since {new Date(f.friendsSince).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      <Link
                        to={`/messages?user=${encodeURIComponent(f.userId)}`}
                        aria-label={`Message ${f.displayName}`}
                        className="btn fx-26 !min-h-[36px] !px-3 !py-1.5 !rounded-xl !text-xs !normal-case !tracking-normal font-semibold"
                        style={
                          {
                            "--bink": "#8b5cf6",
                            "--bsurf": "#130d24",
                            color: "#f5f3ff",
                            borderColor: "rgba(168,85,247,0.5)",
                          } as React.CSSProperties
                        }
                      >
                        <span className="btn-label inline-flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Message</span>
                        </span>
                      </Link>
                      {confirmRemoveId === f.userId ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === f.userId}
                            onClick={() => void handleRemoveFriend(f.userId)}
                            className="rounded-lg bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1.5 text-xs font-bold transition"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(null)}
                            className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--bg)] transition"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(f.userId)}
                          aria-label={`Remove ${f.displayName}`}
                          className="btn fx-50 !min-h-[36px] !px-3 !py-1.5 !rounded-xl !border-[var(--border)] hover:!border-rose-500/60 !text-xs !normal-case !tracking-normal font-semibold text-[var(--muted)] hover:!text-rose-400"
                        >
                          <span className="btn-label">
                            <UserMinus className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Add Friend */}
      {tab === "add" && (
        <div className="rounded-3xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-5 sm:p-6 space-y-5 shadow-sm dark:shadow-[0_0_32px_rgba(139,92,246,0.12)]">
          <div>
            <h2 className="text-lg font-bold">Find a Player by ID or Username</h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Enter their unique 8-digit Player ID (e.g. 54829103) or exact RAGNAROK username to send a friend request.
            </p>
          </div>

          <form onSubmit={handleSearchUser} className="flex flex-col sm:flex-row gap-2.5 max-w-xl">
            <input
              type="text"
              value={usernameQuery}
              onChange={(e) => {
                setSearchError(null);
                setUsernameQuery(e.target.value);
              }}
              placeholder="Player ID (e.g. 54829103) or exact username"
              aria-label="Player ID or exact username"
              className="ctp-input flex-1 text-sm"
            />
            <button
              type="submit"
              disabled={searching}
              className="btn fx-26 !rounded-xl !px-5 shrink-0"
            >
              <span className="btn-label">
                <Search className="w-4 h-4" />
                <span>{searching ? "Searching..." : "Search"}</span>
              </span>
            </button>
          </form>

          {searchError && (
            <p className="text-xs font-semibold text-rose-400" role="alert">
              {searchError}
            </p>
          )}

          {selfMatch && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 text-xs text-[var(--muted)]">
              That username belongs to your own account.
            </div>
          )}

          {searchResults !== null && !selfMatch && searchResults.length === 0 && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 text-xs text-[var(--muted)]">
              No registered player found matching "{usernameQuery.trim()}".
            </div>
          )}

          {searchResults && searchResults.length > 0 && (
            <div className="space-y-3">
              {searchResults.map((r) => (
                <div key={r.userId} className="beam">
                  <div className="beam-inner bg-[var(--bg)] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PixelAvatarBadge avatarKey={r.avatarKey} size={44} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-sm truncate">{r.displayName}</span>
                          {r.playerId && (
                            <span className="shrink-0 rounded-md bg-violet-500/15 border border-violet-400/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 dark:text-violet-300">
                              ID: {r.playerId}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--muted)] flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              r.online ? "bg-emerald-500" : "bg-slate-500"
                            }`}
                          />
                          <span>{r.online ? "Online" : "Offline"}</span>
                        </div>
                      </div>
                    </div>

                    <div>
                      {r.relationStatus === "friends" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          <UserCheck className="w-3.5 h-3.5" /> Already Friends
                        </span>
                      ) : r.relationStatus === "outgoing_pending" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">
                          <Clock className="w-3.5 h-3.5" /> Request Pending
                        </span>
                      ) : r.relationStatus === "incoming_pending" ? (
                        <button
                          type="button"
                          onClick={() => setTab("requests")}
                          className="btn fx-50 !min-h-[38px] !px-3.5 !py-1.5 !rounded-xl !text-xs !normal-case !tracking-normal font-bold"
                        >
                          <span className="btn-label">View Incoming Request</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === r.userId}
                          onClick={() => void handleSendRequest(r.userId)}
                          className="btn fx-26 !min-h-[38px] !px-4 !py-1.5 !rounded-xl !text-xs"
                        >
                          <span className="btn-label">
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{busyId === r.userId ? "Sending..." : "Send Request"}</span>
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Requests */}
      {tab === "requests" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Incoming */}
          <div className="rounded-3xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-5 space-y-4 shadow-sm dark:shadow-[0_0_28px_rgba(139,92,246,0.1)]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Incoming Requests</h2>
              <span className="font-mono-tabular text-xs text-[var(--muted)]">{incoming.length}</span>
            </div>

            {incoming.length === 0 ? (
              <p className="text-xs text-[var(--muted)] py-4 text-center">
                No incoming friend requests right now.
              </p>
            ) : (
              <div className="space-y-2.5">
                {incoming.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PixelAvatarBadge avatarKey={r.avatarKey} size={40} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-sm truncate">{r.displayName}</span>
                          {r.playerId && (
                            <span className="shrink-0 rounded-md bg-violet-500/15 border border-violet-400/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 dark:text-violet-300">
                              ID: {r.playerId}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--muted)]">
                          Sent {new Date(r.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleAccept(r.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-bold transition"
                      >
                        <Check className="w-3.5 h-3.5" /> Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleDecline(r.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] hover:border-rose-500/50 hover:text-rose-400 px-3 py-1.5 text-xs font-semibold transition"
                      >
                        <X className="w-3.5 h-3.5" /> Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Outgoing */}
          <div className="rounded-3xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-5 space-y-4 shadow-sm dark:shadow-[0_0_28px_rgba(139,92,246,0.1)]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Outgoing Requests</h2>
              <span className="font-mono-tabular text-xs text-[var(--muted)]">{outgoing.length}</span>
            </div>

            {outgoing.length === 0 ? (
              <p className="text-xs text-[var(--muted)] py-4 text-center">
                No outgoing pending requests.
              </p>
            ) : (
              <div className="space-y-2.5">
                {outgoing.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PixelAvatarBadge avatarKey={r.avatarKey} size={40} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-sm truncate">{r.displayName}</span>
                          {r.playerId && (
                            <span className="shrink-0 rounded-md bg-violet-500/15 border border-violet-400/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 dark:text-violet-300">
                              ID: {r.playerId}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                          Pending
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void handleCancel(r.id)}
                      className="btn fx-50 !min-h-[34px] !px-3 !py-1 !rounded-xl !border-[var(--border)] hover:!border-rose-500/50 !text-xs !normal-case !tracking-normal font-semibold"
                    >
                      <span className="btn-label">Cancel</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
