import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Copy,
  History,
  LogOut,
  MonitorOff,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  User,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import { PixelAvatarBadge } from "./PixelAvatarBadge";
import { AvatarPicker } from "../components/AvatarPicker";

interface ProfileData {
  records: Array<{ gameType: string; recordType: string; value: number; achievedAt: string }>;
  matches: Array<{
    id: string;
    gameType: string;
    endedAt: string;
    players: Array<{ userId: string | null; guestName: string; score: number; placement: number; result: string }>;
  }>;
  progress: { level: number; currentXp: number; nextLevelXp: number };
  builtinAvatars: string[];
}

type ProfileTab = "profile" | "stats" | "security";

export function ProfilePage() {
  const { user, loading, refreshAuth, logout, apiFetch, openLoginModal } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<ProfileTab>("profile");
  const [data, setData] = useState<ProfileData | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [avatarKey, setAvatarKey] = useState("pixel-1");
  const [saving, setSaving] = useState(false);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [copiedPlayerId, setCopiedPlayerId] = useState(false);

  const handleCopyPlayerId = async () => {
    if (!user?.playerId) return;
    try {
      await navigator.clipboard.writeText(user.playerId);
      setCopiedPlayerId(true);
      setTimeout(() => setCopiedPlayerId(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const loadProfile = async () => {
    const res = await apiFetch("/api/profile");
    if (res.ok) {
      const json = (await res.json()) as ProfileData & { user: { displayName: string; avatarKey: string } };
      setData({
        records: json.records,
        matches: json.matches,
        progress: json.progress,
        builtinAvatars: json.builtinAvatars,
      });
      setDisplayName(json.user.displayName);
      setAvatarKey(json.user.avatarKey);
    }
  };

  useEffect(() => {
    if (user) void loadProfile();
  }, [user]);

  if (loading) {
    return (
      <div className="ctp-container py-16 max-w-4xl">
        <div className="ctp-card p-8 text-center text-sm text-[var(--muted)] animate-pulse">
          Loading your profile...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="ctp-container py-14 max-w-md">
        <div className="ctp-card p-8 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400">
            <User className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-extrabold tracking-tight">Sign in to view Profile</h1>
            <p className="text-sm text-[var(--muted)]">
              Save your display name, custom avatar, personal bests, and match history across sessions.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
            <button type="button" onClick={openLoginModal} className="ctp-btn-primary">
              Sign in
            </button>
            <Link to="/" className="ctp-btn-secondary">
              Back to Games
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setSaving(true);
    try {
      const res = await apiFetch("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ displayName, avatarKey }),
      });
      if (res.ok) {
        setDisplayName(displayName.trim());
        setStatusMsg({ type: "ok", text: "Profile updated." });
        await refreshAuth();
      } else {
        setStatusMsg({ type: "err", text: "Invalid name (2–16 letters, numbers, spaces) or avatar." });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || file.size > 1_000_000) {
      setStatusMsg({ type: "err", text: "Image must be JPG/PNG under 1 MB." });
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0, 128, 128);
      URL.revokeObjectURL(url);
      setAvatarKey(c.toDataURL("image/png"));
      setStatusMsg({ type: "ok", text: "Avatar ready — click Save Changes to apply." });
    };
    img.src = url;
  };

  const handleUnlink = async (method: "email" | "google" | "github") => {
    setStatusMsg(null);
    const res = await apiFetch("/api/profile/unlink", { method: "POST", body: JSON.stringify({ method }) });
    if (res.ok) {
      await refreshAuth();
      setStatusMsg({ type: "ok", text: `Unlinked ${method}.` });
    } else {
      setStatusMsg({ type: "err", text: "Keep at least one sign-in method linked." });
    }
  };

  const handleDeleteMatch = async (matchId: string) => {
    const res = await apiFetch(`/api/profile/match/${matchId}`, { method: "DELETE" });
    if (res.ok) await loadProfile();
  };

  const handleSignOutEverywhere = async () => {
    await apiFetch("/api/auth/logout-all", { method: "POST" });
    await refreshAuth();
    navigate("/");
  };

  const handleDeleteAccount = async () => {
    await apiFetch("/api/profile", { method: "DELETE" });
    await refreshAuth();
    navigate("/");
  };

  const handleEnterAdminMode = async (e: FormEvent) => {
    e.preventDefault();
    if (adminBusy || !adminPassword) return;
    const pwd = adminPassword;
    setAdminPassword("");
    setAdminBusy(true);
    setAdminError("");
    try {
      const res = await apiFetch("/api/admin/login", {
        method: "POST",
        body: JSON.stringify({ password: pwd }),
      });
      const resData = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        adminPath?: string;
        error?: string;
      };
      if (!res.ok || !resData.ok || !resData.adminPath) {
        setAdminError(resData.error || "Incorrect password.");
      } else {
        navigate(resData.adminPath);
      }
    } catch {
      setAdminError("Incorrect password.");
    } finally {
      setAdminBusy(false);
    }
  };

  const linkedCount = [user.linkedMethods.email, user.linkedMethods.google, user.linkedMethods.github].filter(Boolean).length;
  const xpPct = data
    ? Math.min(100, Math.round((data.progress.currentXp / Math.max(1, data.progress.nextLevelXp)) * 100))
    : 0;

  const tabs: Array<{ id: ProfileTab; label: string; icon: typeof User }> = [
    { id: "profile", label: "Edit Profile", icon: User },
    { id: "stats", label: "Records & History", icon: Trophy },
    { id: "security", label: "Account & Security", icon: Shield },
  ];

  return (
    <div className="ctp-container py-6 sm:py-10 max-w-4xl space-y-6">
      {/* Top breadcrumb */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Ragnarok
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("security")}
            className="ctp-btn-secondary min-h-[36px] px-3 text-xs"
          >
            <Shield className="w-3.5 h-3.5 text-violet-400" /> Admin Mode
          </button>
          <button type="button" onClick={() => void logout()} className="ctp-btn-secondary min-h-[36px] px-3 text-xs">
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </div>

      {/* Hero Profile Card */}
      <div className="ctp-card p-6 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="relative">
              <PixelAvatarBadge avatarKey={avatarKey} size={68} />
              {data && (
                <span className="absolute -bottom-1.5 -right-1.5 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-extrabold text-white shadow ring-2 ring-[var(--surface)]">
                  Lv.{data.progress.level}
                </span>
              )}
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">{user.displayName}</h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 px-2.5 py-0.5 text-[11px] font-bold text-indigo-400">
                  <Sparkles className="h-3 w-3" /> Player
                </span>
                {user.playerId && (
                  <button
                    type="button"
                    onClick={() => void handleCopyPlayerId()}
                    title="Copy your unique Player ID"
                    className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/15 border border-violet-400/35 px-2.5 py-0.5 font-mono text-[11px] font-bold text-violet-200 hover:bg-violet-500/25 transition-colors"
                  >
                    <span>ID: {user.playerId}</span>
                    {copiedPlayerId ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3 opacity-80" />
                    )}
                  </button>
                )}
              </div>

              {data && (
                <div className="space-y-1 max-w-xs">
                  <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span>Level {data.progress.level} Progress</span>
                    <span className="font-semibold text-[var(--text)]">
                      {data.progress.currentXp}/{data.progress.nextLevelXp} matches
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--bg)] border border-[var(--border)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-500 transition-all duration-500"
                      style={{ width: `${xpPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quick Stats */}
          <div className="grid grid-cols-2 gap-2.5 sm:w-auto">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-center">
              <div className="text-lg font-extrabold">{data?.records.length ?? 0}</div>
              <div className="text-[11px] text-[var(--muted)] font-medium">Records</div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-center">
              <div className="text-lg font-extrabold">{data?.matches.length ?? 0}</div>
              <div className="text-[11px] text-[var(--muted)] font-medium">Matches</div>
            </div>
          </div>
        </div>
      </div>

      {/* Modern Segmented Menu Tabs */}
      <div
        role="tablist"
        aria-label="Profile sections"
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.id);
                setStatusMsg(null);
                setConfirmDelete(false);
              }}
              className={`flex-1 min-w-[130px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all ${
                active
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            statusMsg.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              : "border-red-500/30 bg-red-500/10 text-red-400"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* TAB 1: Edit Profile */}
      {activeTab === "profile" && (
        <form onSubmit={(e) => void handleSaveProfile(e)} className="ctp-card p-6 space-y-6">
          <div className="space-y-1">
            <h2 className="text-base font-bold">Identity &amp; Avatar</h2>
            <p className="text-xs text-[var(--muted)]">
              Customize how other players see you in rooms and leaderboards.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block space-y-1.5 text-xs font-semibold text-[var(--muted)]">
              <span>Display Name (2–16 characters)</span>
              <input
                type="text"
                minLength={2}
                maxLength={16}
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <div className="space-y-1.5 text-xs font-semibold text-[var(--muted)]">
              <span>Custom Avatar (JPG/PNG, max 1 MB)</span>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text)] hover:border-indigo-500 transition-colors">
                <Upload className="h-4 w-4 text-indigo-400" />
                <span>Upload image</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleAvatarUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <PixelAvatarBadge avatarKey={avatarKey} size={32} />
                <span className="text-xs font-semibold text-[var(--muted)]">
                  Built-in pixel avatars are hidden until you choose to change yours.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAvatarPicker((v) => !v)}
                className="ctp-btn-secondary min-h-[36px] px-3 text-xs font-bold"
              >
                {showAvatarPicker ? "Hide Avatars" : "Change Avatar"}
              </button>
            </div>
            {showAvatarPicker && (
              <div className="pt-2 border-t border-[var(--border)]">
                <AvatarPicker
                  value={avatarKey}
                  onChange={(nextId) => {
                    setAvatarKey(nextId);
                    setShowAvatarPicker(false);
                    setStatusMsg({ type: "ok", text: "Avatar selected — click Save Changes to apply." });
                  }}
                  initialsPreview={(displayName.trim().slice(0, 2) || "ME").toUpperCase()}
                  compact
                />
              </div>
            )}
          </div>

          {(displayName.trim() !== user.displayName || avatarKey !== user.avatarKey || saving) && (
            <div className="flex items-center justify-end border-t border-[var(--border)] pt-4">
              <button type="submit" disabled={saving} className="ctp-btn-primary text-xs px-5">
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          )}
        </form>
      )}

      {/* TAB 2: Records & Match History */}
      {activeTab === "stats" && (
        <div className="space-y-6">
          <div className="ctp-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-400" />
              <h2 className="text-base font-bold">Saved Records</h2>
            </div>
            {!data?.records.length ? (
              <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-6 text-center text-xs text-[var(--muted)]">
                No records saved yet. Play a match while signed in to set your first record!
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {data.records.map((r) => (
                  <div
                    key={`${r.gameType}-${r.recordType}`}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-1"
                  >
                    <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                      {r.gameType}
                    </div>
                    <div className="text-lg font-extrabold">{r.value}</div>
                    <div className="text-[11px] text-[var(--muted)] capitalize">{r.recordType}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="ctp-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-indigo-400" />
              <h2 className="text-base font-bold">Match History</h2>
            </div>
            {!data?.matches.length ? (
              <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-6 text-center text-xs text-[var(--muted)]">
                No saved matches yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.matches.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold uppercase text-[var(--text)]">{m.gameType}</span>
                        <span className="text-[var(--muted)]">·</span>
                        <span className="text-[var(--muted)]">{new Date(m.endedAt).toLocaleString()}</span>
                      </div>
                      {m.players.length > 0 && (
                        <div className="flex flex-wrap gap-2 text-[11px] text-[var(--muted)]">
                          {m.players.map((p, idx) => (
                            <span key={idx}>
                              {p.guestName}: <strong className="text-[var(--text)]">{p.score}</strong> ({p.result})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMatch(m.id)}
                      aria-label="Delete match entry"
                      className="rounded-lg p-2 text-[var(--muted)] hover:bg-red-500/10 hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Account & Security */}
      {activeTab === "security" && (
        <div className="space-y-6">
          <div className="ctp-card p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold">Linked Sign-in Methods</h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                Manage how you access your Ragnarok account. At least one method must remain linked.
              </p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {(["email", "google", "github"] as const).map((m) => {
                const connected = user.linkedMethods[m];
                return (
                  <div
                    key={m}
                    className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-xs"
                  >
                    <div>
                      <div className="font-bold capitalize">{m}</div>
                      <div className={`text-[11px] ${connected ? "text-emerald-400" : "text-[var(--muted)]"}`}>
                        {connected ? "Connected" : "Not linked"}
                      </div>
                    </div>
                    {connected && linkedCount > 1 && (
                      <button
                        type="button"
                        onClick={() => void handleUnlink(m)}
                        className="rounded-lg border border-red-500/30 px-2.5 py-1 text-[11px] font-semibold text-red-400 hover:bg-red-500/10 transition-colors"
                      >
                        Unlink
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="ctp-card p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold">Sessions</h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                Sign out of this browser or revoke all active sessions across your devices.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button type="button" onClick={() => void logout()} className="ctp-btn-secondary text-xs">
                <LogOut className="h-3.5 w-3.5" /> Sign out this device
              </button>
              <button type="button" onClick={() => void handleSignOutEverywhere()} className="ctp-btn-secondary text-xs">
                <MonitorOff className="h-3.5 w-3.5" /> Sign out everywhere
              </button>
            </div>
          </div>

          <div className="ctp-card p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <Shield className="h-4 w-4 text-violet-400" /> Admin Mode
              </h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                Enter your admin password to open the live moderation and audit dashboard.
              </p>
            </div>
            <form onSubmit={handleEnterAdminMode} className="flex flex-col sm:flex-row gap-2.5 max-w-md">
              <input
                type="password"
                value={adminPassword}
                onChange={(e) => {
                  setAdminError("");
                  setAdminPassword(e.target.value);
                }}
                placeholder="Admin password"
                autoComplete="current-password"
                aria-label="Admin password"
                className="ctp-input flex-1 text-sm"
              />
              <button
                type="submit"
                disabled={adminBusy || !adminPassword}
                className="ctp-btn-primary text-xs px-4 shrink-0"
              >
                {adminBusy ? "Checking..." : "Enter Admin Mode"}
              </button>
            </form>
            {adminError && (
              <p className="text-xs font-medium text-red-400" role="alert">
                {adminError}
              </p>
            )}
          </div>

          <div className="ctp-card p-6 border-red-500/30 space-y-3">
            <h2 className="text-base font-bold text-red-400 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" /> Danger Zone
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Deleting your account permanently removes your profile, sessions, records, and match links.
            </p>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-bold text-red-400 hover:bg-red-500/20 transition-colors"
              >
                Delete account
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleDeleteAccount()}
                  className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500 transition-colors"
                >
                  Confirm permanent deletion
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="ctp-btn-secondary text-xs"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
