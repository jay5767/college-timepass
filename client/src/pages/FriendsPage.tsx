import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Check,
  Clock,
  Copy,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";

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

  const [tab, setTab] = useState<FriendsTab>("all");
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

  const handleCopyMyId = async () => {
    if (!user?.playerId) return;
    try {
      await navigator.clipboard.writeText(user.playerId);
      setCopiedMyId(true);
      setTimeout(() => setCopiedMyId(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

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

  const handleSearchUser = async (e: FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    setSelfMatch(false);
    setActionMsg(null);
    const q = usernameQuery.trim();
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
    <div className="ctp-container py-6 sm:py-10 max-w-5xl space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/80 p-5 sm:p-6 shadow-[0_0_32px_rgba(139,92,246,0.08)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="fx-microchip inline-block !text-[10px] !py-1 !px-2 rounded-md">
              SOCIAL
            </span>
            <h1 data-text="Friends" className="fx-glitch !text-2xl sm:!text-3xl font-extrabold">
              Friends
            </h1>
            <p className="text-sm text-[var(--muted)]">
              Connect and play with your friends using unique Player IDs.
            </p>
            {user.playerId && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => void handleCopyMyId()}
                  className="inline-flex items-center gap-2 rounded-lg border border-violet-500/35 bg-violet-500/10 px-3 py-1 font-mono text-xs font-bold text-violet-200 hover:bg-violet-500/20 transition-colors"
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
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setTab("add")}
            className="btn fx-26 !rounded-xl !px-5 self-start sm:self-auto"
          >
            <span className="btn-label">
              <UserPlus className="w-4 h-4" />
              <span>Add Friend</span>
            </span>
          </button>
        </div>

        {/* Three Tabs */}
        <div
          role="tablist"
          aria-label="Friends sections"
          className="flex flex-wrap items-center gap-2 mt-5 pt-4 border-t border-[var(--border)]"
        >
          {(
            [
              { id: "all", label: "All Friends", count: friends.length },
              { id: "add", label: "Add Friend" },
              { id: "requests", label: "Requests", count: totalRequests },
            ] as Array<{ id: FriendsTab; label: string; count?: number }>
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                onPointerEnter={setDirectionEdge}
                onPointerLeave={setDirectionEdge}
                className={`btn fx-50 direction-btn !min-h-[40px] !px-4 !py-2 !rounded-xl !text-xs sm:!text-sm !normal-case !tracking-normal font-bold ${
                  active
                    ? "!border-violet-500/60 bg-violet-500/15 !text-violet-700 dark:!text-violet-300 shadow-[0_0_18px_rgba(139,92,246,0.2)]"
                    : "!border-[var(--border)] bg-[var(--bg)]"
                }`}
              >
                <i aria-hidden="true" />
                <span className="btn-label">
                  <span>{t.label}</span>
                  {typeof t.count === "number" && (
                    <span className="font-mono-tabular text-[11px] px-1.5 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--border)]">
                      {t.count}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 text-xs font-mono-tabular">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-bold text-emerald-700 dark:text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {onlineCount} Online
              </span>
              <span className="text-[var(--muted)]">{friends.length} Total</span>
            </div>

            <label className="relative flex items-center w-full sm:w-72">
              <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={friendSearch}
                onChange={(e) => setFriendSearch(e.target.value)}
                placeholder="Search by name or Player ID..."
                aria-label="Search friends by name or Player ID"
                className="ctp-input w-full pl-9 text-sm"
              />
            </label>
          </div>

          {loading ? (
            <div className="ctp-card p-8 text-center text-sm text-[var(--muted)] animate-pulse">
              Loading your friends list...
            </div>
          ) : filteredFriends.length === 0 ? (
            <div className="ctp-card p-10 text-center space-y-3">
              <Users className="w-8 h-8 mx-auto text-violet-400 opacity-80" />
              <div className="text-base font-bold">
                {friends.length === 0 ? "No friends added yet" : "No matching friends"}
              </div>
              <p className="text-xs text-[var(--muted)] max-w-sm mx-auto">
                {friends.length === 0
                  ? "Search for players by their exact RAGNAROK username to send a friend request."
                  : "Try a different username filter."}
              </p>
              {friends.length === 0 && (
                <button
                  type="button"
                  onClick={() => setTab("add")}
                  className="btn fx-26 !rounded-xl !px-4"
                >
                  <span className="btn-label">Find Friends</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredFriends.map((f) => (
                <div key={f.userId} className="beam">
                  <div className="beam-inner bg-[var(--surface)] p-4 flex items-center justify-between gap-3">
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
                            <span className="shrink-0 rounded-md bg-violet-500/15 border border-violet-400/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-300">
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

                    <div className="shrink-0">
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
        <div className="ctp-card p-5 sm:p-6 space-y-5">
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
                            <span className="shrink-0 rounded-md bg-violet-500/15 border border-violet-400/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-300">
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
          <div className="ctp-card p-5 space-y-4">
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
                            <span className="shrink-0 rounded-md bg-violet-500/15 border border-violet-400/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-300">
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
          <div className="ctp-card p-5 space-y-4">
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
                            <span className="shrink-0 rounded-md bg-violet-500/15 border border-violet-400/25 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-300">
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
    </div>
  );
}
