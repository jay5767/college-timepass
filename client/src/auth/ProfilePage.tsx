import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Trash2, LogOut, ShieldAlert } from "lucide-react";
import { useAuth } from "./AuthContext";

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

const PIXEL_COLORS = [
  "#ef4444", "#f97316", "#f59e0b", "#22c55e",
  "#14b8a6", "#06b6d4", "#3b82f6", "#6366f1",
  "#8b5cf6", "#ec4899", "#f43f5e", "#84cc16",
  "#0ea5e9", "#a855f7", "#eab308", "#10b981",
];

export function PixelAvatarBadge({ avatarKey, size = 32 }: { avatarKey: string; size?: number }) {
  if (avatarKey.startsWith("data:image/")) {
    return (
      <img
        src={avatarKey}
        alt="Avatar"
        style={{ width: size, height: size }}
        className="rounded-lg border border-[var(--border)] object-cover"
      />
    );
  }
  const idx = Math.max(0, Number(avatarKey.replace("pixel-", "")) - 1) % PIXEL_COLORS.length;
  const color = PIXEL_COLORS[idx] ?? "#6366f1";
  return (
    <span
      style={{ width: size, height: size, backgroundColor: color }}
      className="inline-flex items-center justify-center rounded-lg border border-black/30 font-mono text-xs font-extrabold text-white shadow-inner"
    >
      P{idx + 1}
    </span>
  );
}

export function ProfilePage() {
  const { user, loading, refreshAuth, logout, apiFetch, openLoginModal } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<ProfileData | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [avatarKey, setAvatarKey] = useState("pixel-1");
  const [statusMsg, setStatusMsg] = useState("");

  const loadProfile = async () => {
    const res = await apiFetch("/api/profile");
    if (res.ok) {
      const json = (await res.json()) as ProfileData & { user: { displayName: string; avatarKey: string } };
      setData({ records: json.records, matches: json.matches, progress: json.progress, builtinAvatars: json.builtinAvatars });
      setDisplayName(json.user.displayName);
      setAvatarKey(json.user.avatarKey);
    }
  };

  useEffect(() => {
    if (user) void loadProfile();
  }, [user]);

  if (loading) {
    return <div className="ctp-container py-12 text-sm text-[var(--muted)]">Loading profile...</div>;
  }

  if (!user) {
    return (
      <div className="ctp-container py-12 max-w-lg">
        <div className="ctp-card p-6 text-center space-y-3">
          <h1 className="text-xl font-extrabold">Profile</h1>
          <p className="text-sm text-[var(--muted)]">Sign in to save your display name, avatar, records, and match history.</p>
          <button type="button" onClick={openLoginModal} className="ctp-btn-primary">
            Sign in
          </button>
        </div>
      </div>
    );
  }

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMsg("");
    const res = await apiFetch("/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ displayName, avatarKey }),
    });
    if (res.ok) {
      setStatusMsg("Profile saved.");
      await refreshAuth();
    } else {
      setStatusMsg("Invalid name (2–16 letters, numbers, spaces) or avatar.");
    }
  };

  const handleAvatarUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || file.size > 1_000_000) {
      setStatusMsg("Image must be JPG/PNG under 1 MB.");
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
    };
    img.src = url;
  };

  const handleUnlink = async (method: "email" | "google" | "github") => {
    const res = await apiFetch("/api/profile/unlink", { method: "POST", body: JSON.stringify({ method }) });
    if (res.ok) await refreshAuth();
    else setStatusMsg("Keep at least one sign-in method.");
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
    if (!window.confirm("Delete your account and all saved records permanently?")) return;
    await apiFetch("/api/profile", { method: "DELETE" });
    await refreshAuth();
    navigate("/");
  };

  const linkedCount = [user.linkedMethods.email, user.linkedMethods.google, user.linkedMethods.github].filter(Boolean).length;

  return (
    <div className="ctp-container py-8 max-w-4xl space-y-6">
      <div className="ctp-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <PixelAvatarBadge avatarKey={avatarKey} size={52} />
            <div>
              <h1 className="text-xl font-extrabold">{user.displayName}</h1>
              {data && (
                <p className="text-xs text-[var(--muted)]">
                  Level {data.progress.level} ({data.progress.currentXp}/{data.progress.nextLevelXp} matches to next)
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void logout()} className="ctp-btn-secondary text-xs">
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
            <button type="button" onClick={() => void handleSignOutEverywhere()} className="ctp-btn-secondary text-xs">
              Sign out everywhere
            </button>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4 border-t border-[var(--border)] pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Display Name (2–16 chars)
              <input
                type="text"
                minLength={2}
                maxLength={16}
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
              />
            </label>
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Upload Avatar (JPG/PNG, max 1 MB)
              <input type="file" accept="image/png,image/jpeg" onChange={handleAvatarUpload} className="mt-1 block w-full text-xs" />
            </label>
          </div>

          <div>
            <p className="text-xs font-semibold text-[var(--muted)] mb-2">Or pick a built-in pixel avatar:</p>
            <div className="flex flex-wrap gap-2">
              {(data?.builtinAvatars ?? []).map((av) => (
                <button
                  key={av}
                  type="button"
                  onClick={() => setAvatarKey(av)}
                  className={`rounded-xl p-1 border-2 ${avatarKey === av ? "border-indigo-500" : "border-transparent"}`}
                >
                  <PixelAvatarBadge avatarKey={av} size={32} />
                </button>
              ))}
            </div>
          </div>

          {statusMsg && <p className="text-xs font-semibold text-indigo-400">{statusMsg}</p>}
          <button type="submit" className="ctp-btn-primary text-xs">
            Save Profile
          </button>
        </form>
      </div>

      {/* Linked Sign-in Methods */}
      <div className="ctp-card p-6 space-y-3">
        <h2 className="text-base font-bold">Linked Sign-in Methods</h2>
        <div className="flex flex-wrap gap-2">
          {(["email", "google", "github"] as const).map((m) =>
            user.linkedMethods[m] ? (
              <div key={m} className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold capitalize">
                <span>{m}</span>
                {linkedCount > 1 && (
                  <button type="button" onClick={() => void handleUnlink(m)} className="text-red-400 hover:underline">
                    Unlink
                  </button>
                )}
              </div>
            ) : null
          )}
        </div>
      </div>

      {/* Saved Records */}
      <div className="ctp-card p-6 space-y-3">
        <h2 className="text-base font-bold">Saved Records</h2>
        {!data?.records.length ? (
          <p className="text-xs text-[var(--muted)]">No records saved yet. Play a match while signed in!</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            {data.records.map((r) => (
              <div key={`${r.gameType}-${r.recordType}`} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                <div className="font-bold uppercase text-indigo-400">{r.gameType}</div>
                <div className="mt-1 text-sm font-extrabold">{r.recordType}: {r.value}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Match History */}
      <div className="ctp-card p-6 space-y-3">
        <h2 className="text-base font-bold">Match History</h2>
        {!data?.matches.length ? (
          <p className="text-xs text-[var(--muted)]">No saved matches yet.</p>
        ) : (
          <div className="space-y-2">
            {data.matches.map((m) => (
              <div key={m.id} className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs">
                <div>
                  <span className="font-bold uppercase">{m.gameType}</span> ·{" "}
                  <span className="text-[var(--muted)]">{new Date(m.endedAt).toLocaleString()}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteMatch(m.id)}
                  aria-label="Delete match entry"
                  className="text-red-400 hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Delete Account */}
      <div className="ctp-card p-6 border-red-500/30 space-y-2">
        <h2 className="text-base font-bold text-red-400 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4" /> Danger Zone
        </h2>
        <p className="text-xs text-[var(--muted)]">
          Deleting your account permanently removes your profile, sessions, records, and match links.
        </p>
        <button type="button" onClick={() => void handleDeleteAccount()} className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500">
          Delete account
        </button>
      </div>
    </div>
  );
}
