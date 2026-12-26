import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { apiUrl } from "../utils/api";
import { GAME_HELP_ENTRIES } from "../data/gameHelp";

type AdminTab =
  | "joins"
  | "downloads"
  | "rooms"
  | "leaderboard"
  | "servers_voice"
  | "guests"
  | "users"
  | "matches"
  | "logins"
  | "feedback"
  | "audit"
  | "exports";

interface AppDownloadRow {
  id: string;
  userId: string | null;
  displayName: string;
  platform: "windows" | "android" | "pwa";
  deviceInfo: string;
  ipMasked: string;
  createdAt: string;
}

function formatAdminTime(iso: string): { dateStr: string; relStr: string } {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return { dateStr: iso, relStr: "" };
  const d = new Date(ts);
  const dateStr = d.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const relStr =
    diffSec < 60
      ? `${diffSec}s ago`
      : diffSec < 3600
        ? `${Math.floor(diffSec / 60)}m ago`
        : diffSec < 86400
          ? `${Math.floor(diffSec / 3600)}h ago`
          : `${Math.floor(diffSec / 86400)}d ago`;
  return { dateStr, relStr };
}

interface GuestRow {
  id: string;
  guestName: string;
  ipMasked: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  bestScore: number;
  lastGame: string;
  isBanned: boolean;
  banReason: string;
  firstSeenAt: string;
  lastSeenAt: string;
  onlineRoomCode: string | null;
}

interface DashboardStats {
  totalUsers: number;
  newUsersToday: number;
  activeRooms: number;
  joins24h: number;
  feedbackWaiting: number;
  loginFailures24h: number;
  downloads24h: number;
  storageMode?: "postgres" | "memory";
}

export function AdminPage() {
  const { apiFetch } = useAuth();
  const navigate = useNavigate();

  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [tab, setTab] = useState<AdminTab>("joins");
  const [stats, setStats] = useState<DashboardStats | null>(null);

  const [joins, setJoins] = useState<Array<{ id: string; guestName: string; userId: string | null; roomCode: string; gameType: string; ipMasked: string; joinedAt: string }>>([]);
  const [rooms, setRooms] = useState<Array<{ code: string; gameType: string; hostName: string; playerCount: number; status: string; createdAt: string; players?: Array<{ id: string; nickname: string; isHost: boolean; connected: boolean }> }>>([]);
  const [guests, setGuests] = useState<GuestRow[]>([]);
  const [guestQuery, setGuestQuery] = useState("");
  const [users, setUsers] = useState<Array<{ id: string; displayName: string; hasEmail: boolean; linkedMethods: string[]; isDisabled: boolean; createdAt: string; lastSeenAt: string; matchesPlayed: number }>>([]);
  const [userQuery, setUserQuery] = useState("");
  const [revealedEmails, setRevealedEmails] = useState<Record<string, string>>({});
  const [matches, setMatches] = useState<Array<{ id: string; gameType: string; endedAt: string; players: Array<{ id: string; guestName: string; score: number; result: string }> }>>([]);
  const [logs, setLogs] = useState<Array<{ id: string; method: string; result: string; emailHash: string; ipMasked: string; reason: string; createdAt: string }>>([]);
  const [logMethod, setLogMethod] = useState("");
  const [logResult, setLogResult] = useState("");
  const [feedback, setFeedback] = useState<Array<{ id: string; displayName: string; category: string; message: string; hasContactEmail: boolean; status: string; createdAt: string }>>([]);
  const [fbStatus, setFbStatus] = useState("");
  const [fbCategory, setFbCategory] = useState("");
  const [revealedFbEmails, setRevealedFbEmails] = useState<Record<string, string>>({});
  const [audit, setAudit] = useState<Array<{ id: string; action: string; target: string; adminIpMasked: string; createdAt: string }>>([]);
  const [downloads, setDownloads] = useState<AppDownloadRow[]>([]);
  const [dlPlatform, setDlPlatform] = useState<"" | "windows" | "android" | "pwa">("");
  const [dlAccount, setDlAccount] = useState<"" | "signed" | "guest">("");
  const [dlRange, setDlRange] = useState<"" | "24h" | "7d" | "30d">("");
  const [dlQuery, setDlQuery] = useState("");
  const [joinQuery, setJoinQuery] = useState("");
  const [joinAccount, setJoinAccount] = useState<"" | "signed" | "guest">("");
  const [joinGame, setJoinGame] = useState("");
  const [matchQuery, setMatchQuery] = useState("");
  const [matchGame, setMatchGame] = useState("");
  const [logQuery, setLogQuery] = useState("");
  const [logDate, setLogDate] = useState("");
  const [fbQuery, setFbQuery] = useState("");
  const [auditAction, setAuditAction] = useState("");
  const [auditRange, setAuditRange] = useState<"" | "24h" | "7d" | "30d">("");
  const [auditQuery, setAuditQuery] = useState("");
  const [lbGame, setLbGame] = useState("all");
  const [lbPeriod, setLbPeriod] = useState<"all" | "monthly" | "weekly" | "daily">("all");
  const [lbEntries, setLbEntries] = useState<Array<{ rank: number; userId: string; displayName: string; playerId: string; wins: number; gamesPlayed: number; winRate: number; totalScore: number }>>([]);
  const [adminServers, setAdminServers] = useState<Array<{ id: string; name: string; gameId: string; visibility: string; ownerName: string; memberCount: number; maxPlayers: number }>>([]);
  const [adminVoice, setAdminVoice] = useState<Array<{ id: string; name: string; visibility: string; maxParticipants: number }>>([]);

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  const filtersRef = useRef({ guestQuery, userQuery, logMethod, logResult, fbStatus, fbCategory });
  filtersRef.current = { guestQuery, userQuery, logMethod, logResult, fbStatus, fbCategory };

  const loadAll = useCallback(async () => {
    const chk = await apiFetch("/api/admin/check");
    if (!chk.ok) {
      setAuthorized(false);
      return;
    }
    setAuthorized(true);
    const f = filtersRef.current;
    const [d, j, r, g, u, m, l, fb, a, dl, lb, sv, vc] = await Promise.all([
      apiFetch("/api/admin/dashboard").then((x) => x.json()),
      apiFetch("/api/admin/joins").then((x) => x.json()),
      apiFetch("/api/admin/rooms").then((x) => x.json()),
      apiFetch(`/api/admin/guests?q=${encodeURIComponent(f.guestQuery)}`).then((x) => x.json()),
      apiFetch(`/api/admin/users?q=${encodeURIComponent(f.userQuery)}`).then((x) => x.json()),
      apiFetch("/api/admin/matches").then((x) => x.json()),
      apiFetch(`/api/admin/login-logs?method=${encodeURIComponent(f.logMethod)}&result=${encodeURIComponent(f.logResult)}`).then((x) => x.json()),
      apiFetch(`/api/admin/feedback?status=${encodeURIComponent(f.fbStatus)}&category=${encodeURIComponent(f.fbCategory)}`).then((x) => x.json()),
      apiFetch("/api/admin/audit").then((x) => x.json()),
      apiFetch("/api/admin/downloads").then((x) => x.json()),
      apiFetch(`/api/admin/leaderboard?game=${encodeURIComponent(lbGame)}&period=${encodeURIComponent(lbPeriod)}`).then((x) => x.json()),
      apiFetch("/api/admin/servers").then((x) => x.json()),
      apiFetch("/api/admin/voice").then((x) => x.json()),
    ]);
    setStats(d);
    setJoins(j.joins ?? []);
    setRooms(r.rooms ?? []);
    setGuests(g.guests ?? []);
    setUsers(u.users ?? []);
    setMatches(m.matches ?? []);
    setLogs(l.logs ?? []);
    setFeedback(fb.feedback ?? []);
    setAudit(a.audit ?? []);
    setDownloads(dl.downloads ?? []);
    setLbEntries(lb.entries ?? []);
    setAdminServers(sv.servers ?? []);
    setAdminVoice(vc.channels ?? []);
  }, [apiFetch, lbGame, lbPeriod]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, guestQuery, userQuery, logMethod, logResult, fbStatus, fbCategory]);

  useEffect(() => {
    if (!authorized) return;
    const es = new EventSource(apiUrl("/api/admin/stream"), { withCredentials: true });
    es.onopen = () => setLiveConnected(true);
    es.onmessage = () => {
      void loadAll();
    };
    es.onerror = () => setLiveConnected(false);
    return () => {
      setLiveConnected(false);
      es.close();
    };
  }, [authorized, loadAll]);

  if (authorized === null) {
    return <div className="ctp-container py-12 text-sm text-[var(--muted)]">Loading...</div>;
  }

  if (!authorized) {
    return (
      <div className="ctp-container py-16 text-center">
        <h1 className="text-2xl font-bold">404 — Not Found</h1>
      </div>
    );
  }

  const handleAdminLogout = async () => {
    await apiFetch("/api/admin/logout", { method: "POST" });
    navigate("/");
  };

  const revealUserEmail = async (id: string) => {
    const res = await apiFetch(`/api/admin/users/${id}/reveal-email`, { method: "POST" });
    if (res.ok) {
      const data = (await res.json()) as { email: string | null };
      setRevealedEmails((prev) => ({ ...prev, [id]: data.email ?? "(none)" }));
      void loadAll();
    }
  };

  const toggleDisableUser = async (id: string) => {
    await apiFetch(`/api/admin/users/${id}/disable`, { method: "POST" });
    void loadAll();
  };

  const deleteUser = async (id: string) => {
    if (!window.confirm("Delete this user account?")) return;
    await apiFetch(`/api/admin/users/${id}`, { method: "DELETE" });
    void loadAll();
  };

  const renameUser = async (id: string, currentName: string) => {
    const next = window.prompt("New display name:", currentName);
    if (!next || !next.trim() || next.trim() === currentName) return;
    await apiFetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ displayName: next.trim() }),
    });
    void loadAll();
  };

  const resetUserStats = async (id: string, name: string) => {
    if (!window.confirm(`Reset ALL match & leaderboard stats for ${name}?`)) return;
    await apiFetch(`/api/admin/users/${id}/stats`, { method: "DELETE" });
    void loadAll();
  };

  const modifyRoom = async (
    code: string,
    patch: { gameId?: string; hostPlayerId?: string; statusAction?: "back_to_lobby" }
  ) => {
    await apiFetch(`/api/admin/rooms/${code}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    void loadAll();
  };

  const editMatchPlayer = async (
    matchId: string,
    playerId: string,
    currentScore: number,
    currentResult: string
  ) => {
    const scoreStr = window.prompt("New score:", String(currentScore));
    if (scoreStr === null) return;
    const score = Number(scoreStr);
    if (!Number.isFinite(score)) return;
    const resultInput = window.prompt("Result (win / loss / tie):", currentResult) ?? currentResult;
    const result = ["win", "loss", "tie"].includes(resultInput.trim().toLowerCase())
      ? resultInput.trim().toLowerCase()
      : currentResult;
    await apiFetch(`/api/admin/matches/${matchId}/players/${playerId}`, {
      method: "PATCH",
      body: JSON.stringify({ score: Math.round(score), result }),
    });
    void loadAll();
  };

  const deleteMatch = async (matchId: string) => {
    if (!window.confirm("Delete this match from history & leaderboards?")) return;
    await apiFetch(`/api/admin/matches/${matchId}`, { method: "DELETE" });
    void loadAll();
  };

  const deleteServer = async (id: string, name: string) => {
    if (!window.confirm(`Delete server "${name}"?`)) return;
    await apiFetch(`/api/admin/servers/${id}`, { method: "DELETE" });
    void loadAll();
  };

  const deleteVoiceChannel = async (id: string, name: string) => {
    if (!window.confirm(`Delete voice channel "${name}"?`)) return;
    await apiFetch(`/api/admin/voice/${id}`, { method: "DELETE" });
    void loadAll();
  };

  const updateFbStatus = async (id: string, status: "read" | "resolved") => {
    await apiFetch(`/api/admin/feedback/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    void loadAll();
  };

  const revealFbEmail = async (id: string) => {
    const res = await apiFetch(`/api/admin/feedback/${id}/reveal-email`, { method: "POST" });
    if (res.ok) {
      const data = (await res.json()) as { contactEmail: string | null };
      setRevealedFbEmails((prev) => ({ ...prev, [id]: data.contactEmail ?? "(none)" }));
      void loadAll();
    }
  };

  const deleteFb = async (id: string) => {
    await apiFetch(`/api/admin/feedback/${id}`, { method: "DELETE" });
    void loadAll();
  };

  const toggleBanGuest = async (g: GuestRow) => {
    await apiFetch(`/api/admin/guests/${g.id}/ban`, {
      method: "POST",
      body: JSON.stringify({ banned: !g.isBanned }),
    });
    void loadAll();
  };

  const kickGuest = async (id: string) => {
    await apiFetch(`/api/admin/guests/${id}/kick`, { method: "POST" });
    void loadAll();
  };

  const deleteGuest = async (id: string) => {
    if (!window.confirm("Delete this guest's record?")) return;
    await apiFetch(`/api/admin/guests/${id}`, { method: "DELETE" });
    void loadAll();
  };

  const abandonRoom = async (code: string) => {
    if (!window.confirm(`Abandon and close room ${code}? All players will be removed.`)) return;
    await apiFetch(`/api/admin/rooms/${code}/abandon`, { method: "POST" });
    void loadAll();
  };

  const kickRoomPlayer = async (code: string, playerId: string) => {
    await apiFetch(`/api/admin/rooms/${code}/kick/${playerId}`, { method: "POST" });
    void loadAll();
  };

  return (
    <div className="ctp-container py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="fx-microchip inline-block !text-[10px] !py-1 !px-2 rounded-md">
              ADMIN CONSOLE
            </span>
            <h1
              data-text="RAGNAROK ADMIN"
              className="fx-glitch !text-xl sm:!text-2xl font-extrabold"
            >
              RAGNAROK ADMIN
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                liveConnected
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-400"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${liveConnected ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`} />
              {liveConnected ? "LIVE" : "RECONNECTING"}
            </span>
            {stats?.storageMode && (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-mono font-bold border ${
                  stats.storageMode === "postgres"
                    ? "border-indigo-500/35 bg-indigo-500/10 text-indigo-400"
                    : "border-rose-500/35 bg-rose-500/10 text-rose-400"
                }`}
              >
                {stats.storageMode === "postgres" ? "POSTGRES PERMANENT" : "IN-MEMORY (TEMP)"}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--muted)]">
            Real-time admin stream (8h strict cookie) · Permanent log retention
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleAdminLogout()}
            className="btn fx-50 !min-h-[38px] !px-3.5 !py-1.5 !rounded-xl !text-xs !normal-case !tracking-normal font-bold [--bink:#ef4444] [--bsurf:#ffffff]"
          >
            <span className="btn-label">Admin Sign Out</span>
          </button>
        </div>
      </div>

      {/* Dashboard Summary Cards */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {[
            ["Total Users", stats.totalUsers],
            ["New Today", stats.newUsersToday],
            ["Active Rooms", stats.activeRooms],
            ["Joins (24h)", stats.joins24h],
            ["Downloads (24h)", stats.downloads24h ?? 0],
            ["Feedback Waiting", stats.feedbackWaiting],
            ["Login Failures (24h)", stats.loginFailures24h],
          ].map(([label, val]) => (
            <div key={String(label)} className="beam">
              <div className="beam-inner bg-[var(--surface)] p-3 h-full">
                <div className="text-[11px] font-semibold text-[var(--muted)]">{label}</div>
                <div className="mt-1 text-xl font-extrabold font-mono-tabular">{val}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-3">
        {(
          [
            ["joins", "Live Joins"],
            ["downloads", "App Downloads"],
            ["rooms", "Active Rooms"],
            ["leaderboard", "Leaderboards"],
            ["servers_voice", "Servers & Voice"],
            ["guests", "Guests"],
            ["users", "Users"],
            ["matches", "Match History"],
            ["logins", "Login Logs"],
            ["feedback", "Feedback Inbox"],
            ["audit", "Audit Log"],
            ["exports", "Exports"],
          ] as Array<[AdminTab, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`btn fx-50 !min-h-[36px] !px-3 !py-1.5 !rounded-xl !text-xs !normal-case !tracking-normal font-bold ${
              tab === k
                ? "!bg-indigo-600 !text-white !border-indigo-500"
                : "!border-[var(--border)] bg-[var(--surface)]"
            }`}
          >
            <span className="btn-label">{label}</span>
          </button>
        ))}
      </div>

      {/* Section Content */}
      <div className="ctp-card p-4 overflow-x-auto text-xs">
        {tab === "joins" && (() => {
          const q = joinQuery.trim().toLowerCase();
          const joinGames = Array.from(new Set(joins.map((j) => j.gameType))).sort();
          const filtered = joins.filter((j) => {
            if (joinAccount === "signed" && !j.userId) return false;
            if (joinAccount === "guest" && j.userId) return false;
            if (joinGame && j.gameType !== joinGame) return false;
            if (!q) return true;
            return (
              j.guestName.toLowerCase().includes(q) ||
              j.roomCode.toLowerCase().includes(q) ||
              j.ipMasked.toLowerCase().includes(q)
            );
          });
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <select
                    value={joinAccount}
                    onChange={(e) => setJoinAccount(e.target.value as "" | "signed" | "guest")}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                    aria-label="Filter joins by account type"
                  >
                    <option value="">All Accounts</option>
                    <option value="signed">Signed-in</option>
                    <option value="guest">Guest</option>
                  </select>
                  <select
                    value={joinGame}
                    onChange={(e) => setJoinGame(e.target.value)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                    aria-label="Filter joins by game"
                  >
                    <option value="">All Games</option>
                    {joinGames.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                  <input
                    type="search"
                    value={joinQuery}
                    onChange={(e) => setJoinQuery(e.target.value)}
                    placeholder="Search name, room, or IP..."
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 min-w-[190px]"
                  />
                </div>
                <span className="font-mono text-[var(--muted)]">{filtered.length} / {joins.length} joins</span>
              </div>
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Account</th>
                    <th className="py-2 pr-3">Game</th>
                    <th className="py-2 pr-3">Room</th>
                    <th className="py-2 pr-3">Masked IP</th>
                    <th className="py-2">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((j) => {
                    const t = formatAdminTime(j.joinedAt);
                    return (
                      <tr key={j.id} className="border-b border-[var(--border)]/50">
                        <td className="py-2 pr-3 font-semibold">{j.guestName}</td>
                        <td className="py-2 pr-3">{j.userId ? "Signed-in" : "Guest"}</td>
                        <td className="py-2 pr-3">{j.gameType}</td>
                        <td className="py-2 pr-3 font-mono">{j.roomCode}</td>
                        <td className="py-2 pr-3 font-mono">{j.ipMasked}</td>
                        <td className="py-2 whitespace-nowrap">
                          <span>{t.dateStr}</span>
                          {t.relStr && <span className="ml-1.5 text-[10px] text-[var(--muted)]">({t.relStr})</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}

        {tab === "downloads" && (() => {
          const q = dlQuery.trim().toLowerCase();
          const nowMs = Date.now();
          const rangeMs =
            dlRange === "24h"
              ? 86400_000
              : dlRange === "7d"
                ? 7 * 86400_000
                : dlRange === "30d"
                  ? 30 * 86400_000
                  : 0;
          const filtered = downloads.filter((d) => {
            if (dlPlatform && d.platform !== dlPlatform) return false;
            if (dlAccount === "signed" && !d.userId) return false;
            if (dlAccount === "guest" && d.userId) return false;
            if (rangeMs > 0 && nowMs - Date.parse(d.createdAt) > rangeMs) return false;
            if (!q) return true;
            return (
              d.displayName.toLowerCase().includes(q) ||
              d.deviceInfo.toLowerCase().includes(q) ||
              d.ipMasked.toLowerCase().includes(q)
            );
          });
          const winCount = downloads.filter((d) => d.platform === "windows").length;
          const andCount = downloads.filter((d) => d.platform === "android").length;
          const pwaCount = downloads.filter((d) => d.platform === "pwa").length;
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 font-semibold">
                    Total: {downloads.length}
                  </span>
                  <span className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-semibold text-sky-400">
                    Windows: {winCount}
                  </span>
                  <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-400">
                    Android: {andCount}
                  </span>
                  <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-400">
                    PWA: {pwaCount}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={dlPlatform}
                    onChange={(e) => setDlPlatform(e.target.value as "" | "windows" | "android" | "pwa")}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                    aria-label="Filter by platform"
                  >
                    <option value="">All Platforms</option>
                    <option value="windows">Windows (.exe)</option>
                    <option value="android">Android (.apk)</option>
                    <option value="pwa">Web App (PWA)</option>
                  </select>
                  <select
                    value={dlAccount}
                    onChange={(e) => setDlAccount(e.target.value as "" | "signed" | "guest")}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                    aria-label="Filter by account"
                  >
                    <option value="">All Accounts</option>
                    <option value="signed">Signed-in</option>
                    <option value="guest">Guest</option>
                  </select>
                  <select
                    value={dlRange}
                    onChange={(e) => setDlRange(e.target.value as "" | "24h" | "7d" | "30d")}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                    aria-label="Filter by time range"
                  >
                    <option value="">All Time</option>
                    <option value="24h">Last 24 Hours</option>
                    <option value="7d">Last 7 Days</option>
                    <option value="30d">Last 30 Days</option>
                  </select>
                  <input
                    type="search"
                    value={dlQuery}
                    onChange={(e) => setDlQuery(e.target.value)}
                    placeholder="Search name, device, or IP..."
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 min-w-[190px]"
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                      <th className="py-2 pr-3">Time</th>
                      <th className="py-2 pr-3">Platform</th>
                      <th className="py-2 pr-3">Who</th>
                      <th className="py-2 pr-3">Account</th>
                      <th className="py-2 pr-3">Device</th>
                      <th className="py-2">Masked IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-[var(--muted)]">
                          No app downloads recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((d) => {
                        const t = formatAdminTime(d.createdAt);
                        return (
                          <tr key={d.id} className="border-b border-[var(--border)]/50">
                            <td className="py-2 pr-3 whitespace-nowrap">
                              <span>{t.dateStr}</span>
                              {t.relStr && (
                                <span className="ml-1.5 text-[10px] text-[var(--muted)]">({t.relStr})</span>
                              )}
                            </td>
                            <td className="py-2 pr-3">
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  d.platform === "windows"
                                    ? "bg-sky-500/15 text-sky-400"
                                    : d.platform === "android"
                                      ? "bg-emerald-500/15 text-emerald-400"
                                      : "bg-amber-500/15 text-amber-400"
                                }`}
                              >
                                {d.platform}
                              </span>
                            </td>
                            <td className="py-2 pr-3 font-semibold">{d.displayName}</td>
                            <td className="py-2 pr-3">{d.userId ? "Signed-in" : "Guest"}</td>
                            <td className="py-2 pr-3 text-[var(--muted)]">{d.deviceInfo || "—"}</td>
                            <td className="py-2 font-mono">{d.ipMasked}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {tab === "rooms" && (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Game</th>
                <th className="py-2 pr-3">Host</th>
                <th className="py-2 pr-3">Players</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Updated</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rooms.map((r) => (
                <tr key={r.code} className="border-b border-[var(--border)]/50">
                  <td className="py-2 pr-3 font-mono font-bold">{r.code}</td>
                  <td className="py-2 pr-3">
                    <select
                      value={r.gameType}
                      onChange={(e) => void modifyRoom(r.code, { gameId: e.target.value })}
                      aria-label={`Change game for room ${r.code}`}
                      className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[11px]"
                    >
                      {GAME_HELP_ENTRIES.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.aliases[0] ?? g.id}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 pr-3">{r.hostName}</td>
                  <td className="py-2 pr-3">
                    <div className="flex flex-wrap gap-1.5">
                      {(r.players ?? []).map((p) => (
                        <span
                          key={p.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px]"
                        >
                          <span>{p.nickname}{p.isHost ? " ★" : ""}</span>
                          {!p.isHost && (
                            <button
                              type="button"
                              onClick={() => void modifyRoom(r.code, { hostPlayerId: p.id })}
                              title="Transfer host to this player"
                              className="text-amber-400 hover:text-amber-300 font-bold"
                            >
                              ★
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void kickRoomPlayer(r.code, p.id)}
                            title="Kick player"
                            className="text-red-400 hover:text-red-300 font-bold"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      {(!r.players || r.players.length === 0) && <span>{r.playerCount}</span>}
                    </div>
                  </td>
                  <td className="py-2 pr-3">{r.status}</td>
                  <td className="py-2 pr-3">{new Date(r.createdAt).toLocaleString()}</td>
                  <td className="py-2">
                    <div className="flex flex-wrap gap-1.5">
                      {r.status !== "LOBBY" && (
                        <button
                          type="button"
                          onClick={() => void modifyRoom(r.code, { statusAction: "back_to_lobby" })}
                          className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-bold text-indigo-400 hover:bg-indigo-500/20"
                        >
                          To Lobby
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void abandonRoom(r.code)}
                        className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] font-bold text-red-400 hover:bg-red-500/20"
                      >
                        Abandon
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {rooms.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[var(--muted)]">
                    No active rooms right now.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}

        {tab === "leaderboard" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <select
                  value={lbGame}
                  onChange={(e) => setLbGame(e.target.value)}
                  aria-label="Filter leaderboard by game"
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                >
                  <option value="all">Global (All Games)</option>
                  {GAME_HELP_ENTRIES.map((g) => (
                    <option key={g.id} value={g.id}>{g.aliases[0] ?? g.id}</option>
                  ))}
                </select>
                <select
                  value={lbPeriod}
                  onChange={(e) => setLbPeriod(e.target.value as "all" | "monthly" | "weekly" | "daily")}
                  aria-label="Filter leaderboard by period"
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                >
                  <option value="all">All-time</option>
                  <option value="monthly">Monthly</option>
                  <option value="weekly">Weekly</option>
                  <option value="daily">Daily</option>
                </select>
              </div>
              <span className="text-[var(--muted)] font-mono">{lbEntries.length} ranked players</span>
            </div>
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Player</th>
                  <th className="py-2 pr-3">Wins</th>
                  <th className="py-2 pr-3">Played</th>
                  <th className="py-2 pr-3">Win Rate</th>
                  <th className="py-2 pr-3">Total Score</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {lbEntries.map((e) => (
                  <tr key={e.userId} className="border-b border-[var(--border)]/50">
                    <td className="py-2 pr-3 font-mono font-bold">#{e.rank}</td>
                    <td className="py-2 pr-3 font-semibold">{e.displayName} <span className="text-[var(--muted)] font-mono">({e.playerId})</span></td>
                    <td className="py-2 pr-3">{e.wins}</td>
                    <td className="py-2 pr-3">{e.gamesPlayed}</td>
                    <td className="py-2 pr-3">{e.winRate}%</td>
                    <td className="py-2 pr-3 font-mono">{e.totalScore}</td>
                    <td className="py-2 flex gap-2">
                      <button type="button" onClick={() => void renameUser(e.userId, e.displayName)} className="underline text-indigo-400">
                        Rename
                      </button>
                      <button type="button" onClick={() => void resetUserStats(e.userId, e.displayName)} className="underline text-red-400">
                        Reset Stats
                      </button>
                    </td>
                  </tr>
                ))}
                {lbEntries.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-[var(--muted)]">No ranked entries in this filter.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === "servers_voice" && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h3 className="text-sm font-bold">Persistent Game Servers ({adminServers.length})</h3>
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Game</th>
                    <th className="py-2 pr-3">Owner</th>
                    <th className="py-2 pr-3">Visibility</th>
                    <th className="py-2 pr-3">Members</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {adminServers.map((s) => (
                    <tr key={s.id} className="border-b border-[var(--border)]/50">
                      <td className="py-2 pr-3 font-semibold">{s.name}</td>
                      <td className="py-2 pr-3 uppercase">{s.gameId}</td>
                      <td className="py-2 pr-3">{s.ownerName}</td>
                      <td className="py-2 pr-3">{s.visibility}</td>
                      <td className="py-2 pr-3">{s.memberCount}/{s.maxPlayers}</td>
                      <td className="py-2">
                        <button type="button" onClick={() => void deleteServer(s.id, s.name)} className="underline text-red-400">
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                  {adminServers.length === 0 && (
                    <tr><td colSpan={6} className="py-4 text-center text-[var(--muted)]">No game servers.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-bold">Voice Channels ({adminVoice.length})</h3>
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Visibility</th>
                    <th className="py-2 pr-3">Max</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {adminVoice.map((v) => (
                    <tr key={v.id} className="border-b border-[var(--border)]/50">
                      <td className="py-2 pr-3 font-semibold">{v.name}</td>
                      <td className="py-2 pr-3">{v.visibility}</td>
                      <td className="py-2 pr-3">{v.maxParticipants}</td>
                      <td className="py-2">
                        <button type="button" onClick={() => void deleteVoiceChannel(v.id, v.name)} className="underline text-red-400">
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                  {adminVoice.length === 0 && (
                    <tr><td colSpan={4} className="py-4 text-center text-[var(--muted)]">No voice channels.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "guests" && (
          <div className="space-y-3">
            <input
              type="search"
              value={guestQuery}
              onChange={(e) => setGuestQuery(e.target.value)}
              placeholder="Search guest name or masked IP..."
              className="w-full max-w-xs rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs"
            />
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                  <th className="py-2 pr-3">Guest</th>
                  <th className="py-2 pr-3">Masked IP</th>
                  <th className="py-2 pr-3">Matches (W/L)</th>
                  <th className="py-2 pr-3">Best Score</th>
                  <th className="py-2 pr-3">Last Game</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {guests.map((g) => (
                  <tr key={g.id} className="border-b border-[var(--border)]/50">
                    <td className="py-2 pr-3 font-semibold">
                      {g.guestName}
                      {g.onlineRoomCode && (
                        <span className="ml-2 rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400">
                          IN {g.onlineRoomCode}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-mono">{g.ipMasked}</td>
                    <td className="py-2 pr-3">
                      {g.matchesPlayed} ({g.wins}W / {g.losses}L)
                    </td>
                    <td className="py-2 pr-3 font-bold">{g.bestScore}</td>
                    <td className="py-2 pr-3 uppercase">{g.lastGame || "—"}</td>
                    <td className="py-2 pr-3">
                      {g.isBanned ? (
                        <span className="rounded-md bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-400">
                          BANNED
                        </span>
                      ) : (
                        <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                          ACTIVE
                        </span>
                      )}
                    </td>
                    <td className="py-2 flex flex-wrap gap-2">
                      {g.onlineRoomCode && (
                        <button
                          type="button"
                          onClick={() => void kickGuest(g.id)}
                          className="underline text-amber-400"
                        >
                          Abandon / Kick
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void toggleBanGuest(g)}
                        className={`underline ${g.isBanned ? "text-emerald-400" : "text-red-400"}`}
                      >
                        {g.isBanned ? "Unban" : "Ban"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteGuest(g.id)}
                        className="underline text-[var(--muted)] hover:text-red-400"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
                {guests.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-[var(--muted)]">
                      No guest records yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === "users" && (
          <div className="space-y-3">
            <input
              type="search"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              placeholder="Search display name..."
              className="w-full max-w-xs rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs"
            />
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Methods</th>
                  <th className="py-2 pr-3">Matches</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-[var(--border)]/50">
                    <td className="py-2 pr-3 font-semibold">
                      {u.displayName} {u.isDisabled && <span className="text-red-400">(Disabled)</span>}
                    </td>
                    <td className="py-2 pr-3">{u.linkedMethods.join(", ")}</td>
                    <td className="py-2 pr-3">{u.matchesPlayed}</td>
                    <td className="py-2 pr-3">
                      {revealedEmails[u.id] ? (
                        <span className="font-mono">{revealedEmails[u.id]}</span>
                      ) : u.hasEmail ? (
                        <button type="button" onClick={() => void revealUserEmail(u.id)} className="text-indigo-400 underline">
                          Reveal email
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => void renameUser(u.id, u.displayName)} className="underline text-indigo-400">
                        Rename
                      </button>
                      <button type="button" onClick={() => void resetUserStats(u.id, u.displayName)} className="underline text-orange-400">
                        Reset Stats
                      </button>
                      <button type="button" onClick={() => void toggleDisableUser(u.id)} className="underline text-amber-400">
                        {u.isDisabled ? "Enable" : "Disable"}
                      </button>
                      <button type="button" onClick={() => void deleteUser(u.id)} className="underline text-red-400">
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "matches" && (() => {
          const q = matchQuery.trim().toLowerCase();
          const matchGames = Array.from(new Set(matches.map((m) => m.gameType))).sort();
          const filtered = matches.filter((m) => {
            if (matchGame && m.gameType !== matchGame) return false;
            if (!q) return true;
            return m.players.some((p) => p.guestName.toLowerCase().includes(q));
          });
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <select
                    value={matchGame}
                    onChange={(e) => setMatchGame(e.target.value)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                    aria-label="Filter matches by game"
                  >
                    <option value="">All Games</option>
                    {matchGames.map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                  <input
                    type="search"
                    value={matchQuery}
                    onChange={(e) => setMatchQuery(e.target.value)}
                    placeholder="Search player name..."
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 min-w-[180px]"
                  />
                </div>
                <span className="font-mono text-[var(--muted)]">{filtered.length} / {matches.length} matches</span>
              </div>
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                    <th className="py-2 pr-3">Game</th>
                    <th className="py-2 pr-3">Players (Click to Edit Score)</th>
                    <th className="py-2 pr-3">Ended</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((m) => {
                    const t = formatAdminTime(m.endedAt);
                    return (
                      <tr key={m.id} className="border-b border-[var(--border)]/50">
                        <td className="py-2 pr-3 font-bold uppercase">{m.gameType}</td>
                        <td className="py-2 pr-3">
                          <div className="flex flex-wrap gap-1.5">
                            {m.players.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => void editMatchPlayer(m.id, p.id, p.score, p.result)}
                                title="Click to edit score or result"
                                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] hover:border-indigo-400 transition-colors"
                              >
                                {p.guestName}: <strong>{p.score}</strong> ({p.result})
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span>{t.dateStr}</span>
                          {t.relStr && <span className="ml-1.5 text-[10px] text-[var(--muted)]">({t.relStr})</span>}
                        </td>
                        <td className="py-2">
                          <button
                            type="button"
                            onClick={() => void deleteMatch(m.id)}
                            className="underline text-red-400"
                          >
                            Delete Match
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}

        {tab === "logins" && (() => {
          const q = logQuery.trim().toLowerCase();
          const filtered = logs.filter((l) => {
            if (logDate && !l.createdAt.startsWith(logDate)) return false;
            if (!q) return true;
            return (
              l.ipMasked.toLowerCase().includes(q) ||
              l.reason.toLowerCase().includes(q) ||
              l.emailHash.toLowerCase().includes(q)
            );
          });
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <select value={logMethod} onChange={(e) => setLogMethod(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5">
                    <option value="">All methods</option>
                    <option value="email">email</option>
                    <option value="google">google</option>
                    <option value="github">github</option>
                    <option value="admin">admin</option>
                    <option value="logout">logout</option>
                  </select>
                  <select value={logResult} onChange={(e) => setLogResult(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5">
                    <option value="">All results</option>
                    <option value="success">success</option>
                    <option value="failed">failed</option>
                    <option value="blocked">blocked</option>
                    <option value="requested">requested</option>
                  </select>
                  <input
                    type="date"
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    aria-label="Filter logins by date"
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5"
                  />
                  <input
                    type="search"
                    value={logQuery}
                    onChange={(e) => setLogQuery(e.target.value)}
                    placeholder="Search IP, hash, or reason..."
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 min-w-[180px]"
                  />
                </div>
                <span className="font-mono text-[var(--muted)]">{filtered.length} logs</span>
              </div>
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 pr-3">Result</th>
                    <th className="py-2 pr-3">Email Hash</th>
                    <th className="py-2 pr-3">Masked IP</th>
                    <th className="py-2">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((l) => {
                    const t = formatAdminTime(l.createdAt);
                    return (
                      <tr key={l.id} className="border-b border-[var(--border)]/50">
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <span>{t.dateStr}</span>
                          {t.relStr && <span className="ml-1.5 text-[10px] text-[var(--muted)]">({t.relStr})</span>}
                        </td>
                        <td className="py-2 pr-3">{l.method}</td>
                        <td className="py-2 pr-3">{l.result}</td>
                        <td className="py-2 pr-3 font-mono">{l.emailHash ? l.emailHash.slice(0, 12) + "…" : "—"}</td>
                        <td className="py-2 pr-3 font-mono">{l.ipMasked}</td>
                        <td className="py-2">{l.reason || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}

        {tab === "feedback" && (() => {
          const q = fbQuery.trim().toLowerCase();
          const filtered = feedback.filter((f) => {
            if (!q) return true;
            return (
              f.displayName.toLowerCase().includes(q) ||
              f.message.toLowerCase().includes(q)
            );
          });
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <select value={fbStatus} onChange={(e) => setFbStatus(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5">
                    <option value="">All statuses</option>
                    <option value="new">new</option>
                    <option value="read">read</option>
                    <option value="resolved">resolved</option>
                  </select>
                  <select value={fbCategory} onChange={(e) => setFbCategory(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5">
                    <option value="">All categories</option>
                    <option value="Bug">Bug</option>
                    <option value="Idea">Idea</option>
                    <option value="Game request">Game request</option>
                    <option value="Other">Other</option>
                  </select>
                  <input
                    type="search"
                    value={fbQuery}
                    onChange={(e) => setFbQuery(e.target.value)}
                    placeholder="Search sender or message..."
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 min-w-[180px]"
                  />
                </div>
                <span className="font-mono text-[var(--muted)]">{filtered.length} items</span>
              </div>
              <div className="space-y-2">
                {filtered.map((f) => {
                  const t = formatAdminTime(f.createdAt);
                  return (
                    <div key={f.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold">
                          [{f.category}] {f.displayName} · <span className="uppercase text-indigo-400">{f.status}</span>
                        </div>
                        <span className="text-[var(--muted)]">
                          {t.dateStr} {t.relStr ? `(${t.relStr})` : ""}
                        </span>
                      </div>
                      <p className="text-sm whitespace-pre-wrap">{f.message}</p>
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {f.hasContactEmail &&
                          (revealedFbEmails[f.id] ? (
                            <span className="font-mono text-emerald-400">{revealedFbEmails[f.id]}</span>
                          ) : (
                            <button type="button" onClick={() => void revealFbEmail(f.id)} className="underline text-indigo-400">
                              Reveal contact email
                            </button>
                          ))}
                        <button type="button" onClick={() => void updateFbStatus(f.id, "read")} className="underline">
                          Mark read
                        </button>
                        <button type="button" onClick={() => void updateFbStatus(f.id, "resolved")} className="underline text-emerald-400">
                          Mark resolved
                        </button>
                        <button type="button" onClick={() => void deleteFb(f.id)} className="underline text-red-400">
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {tab === "audit" && (() => {
          const q = auditQuery.trim().toLowerCase();
          const nowMs = Date.now();
          const rangeMs =
            auditRange === "24h"
              ? 86400_000
              : auditRange === "7d"
                ? 7 * 86400_000
                : auditRange === "30d"
                  ? 30 * 86400_000
                  : 0;
          const actions = Array.from(new Set(audit.map((a) => a.action))).sort();
          const filtered = audit.filter((a) => {
            if (auditAction && a.action !== auditAction) return false;
            if (rangeMs > 0 && nowMs - Date.parse(a.createdAt) > rangeMs) return false;
            if (!q) return true;
            return (
              a.action.toLowerCase().includes(q) ||
              a.target.toLowerCase().includes(q) ||
              a.adminIpMasked.toLowerCase().includes(q)
            );
          });
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
                <span>Permanent audit mode — all saved admin audits are kept until manually cleared.</span>
                <span className="font-mono">{filtered.length} / {audit.length} entries</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={auditAction}
                  onChange={(e) => setAuditAction(e.target.value)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                  aria-label="Filter audits by action"
                >
                  <option value="">All Actions</option>
                  {actions.map((act) => (
                    <option key={act} value={act}>{act}</option>
                  ))}
                </select>
                <select
                  value={auditRange}
                  onChange={(e) => setAuditRange(e.target.value as "" | "24h" | "7d" | "30d")}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
                  aria-label="Filter audits by time range"
                >
                  <option value="">All Time</option>
                  <option value="24h">Last 24 Hours</option>
                  <option value="7d">Last 7 Days</option>
                  <option value="30d">Last 30 Days</option>
                </select>
                <input
                  type="search"
                  value={auditQuery}
                  onChange={(e) => setAuditQuery(e.target.value)}
                  placeholder="Search action, target, or IP..."
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 min-w-[200px]"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                      <th className="py-2 pr-3">Time</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Target</th>
                      <th className="py-2">Admin IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-[var(--muted)]">
                          No matching admin audit entries.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((a) => {
                        const t = formatAdminTime(a.createdAt);
                        return (
                          <tr key={a.id} className="border-b border-[var(--border)]/50">
                            <td className="py-2 pr-3 whitespace-nowrap">
                              <span>{t.dateStr}</span>
                              {t.relStr && (
                                <span className="ml-1.5 text-[10px] text-[var(--muted)]">({t.relStr})</span>
                              )}
                            </td>
                            <td className="py-2 pr-3 font-semibold">{a.action}</td>
                            <td className="py-2 pr-3 font-mono">{a.target}</td>
                            <td className="py-2 font-mono">{a.adminIpMasked}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {tab === "exports" && (
          <div className="space-y-3">
            <p className="text-[var(--muted)]">Exports exclude emails by default. Exporting with emails writes an audit entry.</p>
            <div className="flex flex-wrap gap-2">
              {(["users", "guests", "matches", "joins", "downloads", "feedback", "login-logs"] as const).map((t) => (
                <a
                  key={t}
                  href={apiUrl(`/api/admin/export/${t}`)}
                  className="ctp-btn-secondary text-xs capitalize"
                >
                  Export {t} (CSV)
                </a>
              ))}
              <a href={apiUrl("/api/admin/export/users?includeEmails=true")} className="ctp-btn-secondary text-xs text-amber-400">
                Export users WITH emails (Audited)
              </a>
              <a href={apiUrl("/api/admin/export/feedback?includeEmails=true")} className="ctp-btn-secondary text-xs text-amber-400">
                Export feedback WITH emails (Audited)
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
