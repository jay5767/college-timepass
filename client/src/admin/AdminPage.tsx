import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { apiUrl } from "../utils/api";

type AdminTab = "joins" | "rooms" | "users" | "matches" | "logins" | "feedback" | "audit" | "exports";

interface DashboardStats {
  totalUsers: number;
  newUsersToday: number;
  activeRooms: number;
  joins24h: number;
  feedbackWaiting: number;
  loginFailures24h: number;
}

export function AdminPage() {
  const { apiFetch } = useAuth();
  const navigate = useNavigate();

  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [tab, setTab] = useState<AdminTab>("joins");
  const [stats, setStats] = useState<DashboardStats | null>(null);

  const [joins, setJoins] = useState<Array<{ id: string; guestName: string; userId: string | null; roomCode: string; gameType: string; ipMasked: string; joinedAt: string }>>([]);
  const [rooms, setRooms] = useState<Array<{ code: string; gameType: string; hostName: string; playerCount: number; status: string; createdAt: string }>>([]);
  const [users, setUsers] = useState<Array<{ id: string; displayName: string; hasEmail: boolean; linkedMethods: string[]; isDisabled: boolean; createdAt: string; lastSeenAt: string; matchesPlayed: number }>>([]);
  const [userQuery, setUserQuery] = useState("");
  const [revealedEmails, setRevealedEmails] = useState<Record<string, string>>({});
  const [matches, setMatches] = useState<Array<{ id: string; gameType: string; endedAt: string; players: Array<{ guestName: string; score: number }> }>>([]);
  const [logs, setLogs] = useState<Array<{ id: string; method: string; result: string; emailHash: string; ipMasked: string; reason: string; createdAt: string }>>([]);
  const [logMethod, setLogMethod] = useState("");
  const [logResult, setLogResult] = useState("");
  const [feedback, setFeedback] = useState<Array<{ id: string; displayName: string; category: string; message: string; hasContactEmail: boolean; status: string; createdAt: string }>>([]);
  const [fbStatus, setFbStatus] = useState("");
  const [fbCategory, setFbCategory] = useState("");
  const [revealedFbEmails, setRevealedFbEmails] = useState<Record<string, string>>({});
  const [audit, setAudit] = useState<Array<{ id: string; action: string; target: string; adminIpMasked: string; createdAt: string }>>([]);

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  const loadAll = async () => {
    const chk = await apiFetch("/api/admin/check");
    if (!chk.ok) {
      setAuthorized(false);
      return;
    }
    setAuthorized(true);
    const [d, j, r, u, m, l, f, a] = await Promise.all([
      apiFetch("/api/admin/dashboard").then((x) => x.json()),
      apiFetch("/api/admin/joins").then((x) => x.json()),
      apiFetch("/api/admin/rooms").then((x) => x.json()),
      apiFetch(`/api/admin/users?q=${encodeURIComponent(userQuery)}`).then((x) => x.json()),
      apiFetch("/api/admin/matches").then((x) => x.json()),
      apiFetch(`/api/admin/login-logs?method=${encodeURIComponent(logMethod)}&result=${encodeURIComponent(logResult)}`).then((x) => x.json()),
      apiFetch(`/api/admin/feedback?status=${encodeURIComponent(fbStatus)}&category=${encodeURIComponent(fbCategory)}`).then((x) => x.json()),
      apiFetch("/api/admin/audit").then((x) => x.json()),
    ]);
    setStats(d);
    setJoins(j.joins ?? []);
    setRooms(r.rooms ?? []);
    setUsers(u.users ?? []);
    setMatches(m.matches ?? []);
    setLogs(l.logs ?? []);
    setFeedback(f.feedback ?? []);
    setAudit(a.audit ?? []);
  };

  useEffect(() => {
    void loadAll();
  }, [userQuery, logMethod, logResult, fbStatus, fbCategory]);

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

  return (
    <div className="ctp-container py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Ragnarok Admin Console</h1>
          <p className="text-xs text-[var(--muted)]">Authenticated admin session (8h strict cookie)</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void loadAll()} className="ctp-btn-secondary text-xs">
            Refresh
          </button>
          <button type="button" onClick={() => void handleAdminLogout()} className="ctp-btn-secondary text-xs text-red-400">
            Admin Sign Out
          </button>
        </div>
      </div>

      {/* Dashboard Summary Cards */}
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["Total Users", stats.totalUsers],
            ["New Today", stats.newUsersToday],
            ["Active Rooms", stats.activeRooms],
            ["Joins (24h)", stats.joins24h],
            ["Feedback Waiting", stats.feedbackWaiting],
            ["Login Failures (24h)", stats.loginFailures24h],
          ].map(([label, val]) => (
            <div key={String(label)} className="ctp-card p-3">
              <div className="text-[11px] font-semibold text-[var(--muted)]">{label}</div>
              <div className="mt-1 text-xl font-extrabold">{val}</div>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-3">
        {(
          [
            ["joins", "Live Joins"],
            ["rooms", "Active Rooms"],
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
            className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
              tab === k ? "bg-indigo-600 text-white" : "border border-[var(--border)] bg-[var(--surface)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Section Content */}
      <div className="ctp-card p-4 overflow-x-auto text-xs">
        {tab === "joins" && (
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
              {joins.map((j) => (
                <tr key={j.id} className="border-b border-[var(--border)]/50">
                  <td className="py-2 pr-3 font-semibold">{j.guestName}</td>
                  <td className="py-2 pr-3">{j.userId ? "Signed-in" : "Guest"}</td>
                  <td className="py-2 pr-3">{j.gameType}</td>
                  <td className="py-2 pr-3 font-mono">{j.roomCode}</td>
                  <td className="py-2 pr-3 font-mono">{j.ipMasked}</td>
                  <td className="py-2">{new Date(j.joinedAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === "rooms" && (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Game</th>
                <th className="py-2 pr-3">Host</th>
                <th className="py-2 pr-3">Players</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Created</th>
              </tr>
            </thead>
            <tbody>
              {rooms.map((r) => (
                <tr key={r.code} className="border-b border-[var(--border)]/50">
                  <td className="py-2 pr-3 font-mono font-bold">{r.code}</td>
                  <td className="py-2 pr-3">{r.gameType}</td>
                  <td className="py-2 pr-3">{r.hostName}</td>
                  <td className="py-2 pr-3">{r.playerCount}</td>
                  <td className="py-2 pr-3">{r.status}</td>
                  <td className="py-2">{new Date(r.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
                    <td className="py-2 flex gap-2">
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

        {tab === "matches" && (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                <th className="py-2 pr-3">Game</th>
                <th className="py-2 pr-3">Players</th>
                <th className="py-2">Ended</th>
              </tr>
            </thead>
            <tbody>
              {matches.map((m) => (
                <tr key={m.id} className="border-b border-[var(--border)]/50">
                  <td className="py-2 pr-3 font-bold uppercase">{m.gameType}</td>
                  <td className="py-2 pr-3">{m.players.map((p) => `${p.guestName} (${p.score})`).join(", ")}</td>
                  <td className="py-2">{new Date(m.endedAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === "logins" && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <select value={logMethod} onChange={(e) => setLogMethod(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1">
                <option value="">All methods</option>
                <option value="email">email</option>
                <option value="google">google</option>
                <option value="github">github</option>
                <option value="admin">admin</option>
                <option value="logout">logout</option>
              </select>
              <select value={logResult} onChange={(e) => setLogResult(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1">
                <option value="">All results</option>
                <option value="success">success</option>
                <option value="failed">failed</option>
                <option value="blocked">blocked</option>
                <option value="requested">requested</option>
              </select>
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
                {logs.map((l) => (
                  <tr key={l.id} className="border-b border-[var(--border)]/50">
                    <td className="py-2 pr-3">{new Date(l.createdAt).toLocaleString()}</td>
                    <td className="py-2 pr-3">{l.method}</td>
                    <td className="py-2 pr-3">{l.result}</td>
                    <td className="py-2 pr-3 font-mono">{l.emailHash ? l.emailHash.slice(0, 12) + "…" : "—"}</td>
                    <td className="py-2 pr-3 font-mono">{l.ipMasked}</td>
                    <td className="py-2">{l.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "feedback" && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <select value={fbStatus} onChange={(e) => setFbStatus(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1">
                <option value="">All statuses</option>
                <option value="new">new</option>
                <option value="read">read</option>
                <option value="resolved">resolved</option>
              </select>
              <select value={fbCategory} onChange={(e) => setFbCategory(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1">
                <option value="">All categories</option>
                <option value="Bug">Bug</option>
                <option value="Idea">Idea</option>
                <option value="Game request">Game request</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="space-y-2">
              {feedback.map((f) => (
                <div key={f.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold">
                      [{f.category}] {f.displayName} · <span className="uppercase text-indigo-400">{f.status}</span>
                    </div>
                    <span className="text-[var(--muted)]">{new Date(f.createdAt).toLocaleString()}</span>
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
              ))}
            </div>
          </div>
        )}

        {tab === "audit" && (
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
              {audit.map((a) => (
                <tr key={a.id} className="border-b border-[var(--border)]/50">
                  <td className="py-2 pr-3">{new Date(a.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-3 font-semibold">{a.action}</td>
                  <td className="py-2 pr-3 font-mono">{a.target}</td>
                  <td className="py-2 font-mono">{a.adminIpMasked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === "exports" && (
          <div className="space-y-3">
            <p className="text-[var(--muted)]">Exports exclude emails by default. Exporting with emails writes an audit entry.</p>
            <div className="flex flex-wrap gap-2">
              {(["users", "matches", "joins", "feedback", "login-logs"] as const).map((t) => (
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
