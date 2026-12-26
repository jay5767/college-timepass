import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bell,
  Calendar,
  Check,
  Database,
  ExternalLink,
  Gamepad2,
  Globe,
  Info,
  KeyRound,
  Lock,
  Mic,
  Monitor,
  Moon,
  Palette,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Trophy,
  User,
  Users,
  Volume2,
  Zap,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { AvatarPicker } from "../components/AvatarPicker";
import { SpringSwitch } from "../components/SpringSwitch";
import { useSound } from "../context/SoundContext";
import { useTheme, type ThemePreference } from "../context/ThemeContext";
import { useVoice } from "../context/VoiceContext";
import { useToast } from "../components/Toast";

type SettingsSection =
  | "account"
  | "privacy"
  | "notifications"
  | "appearance"
  | "audio"
  | "gaming"
  | "language"
  | "storage"
  | "about";

const SECTIONS: Array<{ id: SettingsSection; label: string; Icon: typeof User }> = [
  { id: "account", label: "Account", Icon: User },
  { id: "privacy", label: "Privacy & Security", Icon: Shield },
  { id: "notifications", label: "Notifications", Icon: Bell },
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "audio", label: "Audio & Voice", Icon: Volume2 },
  { id: "gaming", label: "Gaming", Icon: Gamepad2 },
  { id: "language", label: "Language", Icon: Globe },
  { id: "storage", label: "Data & Storage", Icon: Database },
  { id: "about", label: "About RAGNAROK", Icon: Info },
];

export function SettingsPage() {
  const { user, apiFetch, refreshAuth, openLoginModal, logout } = useAuth();
  const {
    themePreference,
    setTheme,
    reducedMotion,
    setReducedMotion,
    performanceMode,
    setPerformanceMode,
  } = useTheme();
  const { soundOn, toggleSound, hapticsOn, toggleHaptics, sfxVolume, setSfxVolume, playSound } =
    useSound();
  const {
    inputDevices,
    outputDevices,
    selectedInputId,
    selectedOutputId,
    refreshDevices,
    switchInputDevice,
    switchOutputDevice,
    micTestActive,
    micTestLevel,
    startMicTest,
    stopMicTest,
    playSpeakerTest,
    shortcuts,
    updateShortcuts,
    setSettingsOpen: setVoiceModalOpen,
  } = useVoice();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [section, setSection] = useState<SettingsSection>("account");
  const [username, setUsername] = useState(user?.displayName ?? "");
  const [avatarKey, setAvatarKey] = useState(user?.avatarKey ?? "pixel-1");
  const [savingAccount, setSavingAccount] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);

  // Notification preferences (synced to /api/notifications/preferences when signed in)
  const [notifPrefs, setNotifPrefs] = useState({
    directMessages: true,
    friendRequests: true,
    groups: true,
    servers: true,
    voiceInvites: true,
    systemAnnouncements: true,
    achievementUnlocks: true,
  });
  const [language, setLanguage] = useState(() => localStorage.getItem("ragnarok-lang") ?? "en");

  // Gaming local preferences
  const [autoOpenInvites, setAutoOpenInvites] = useState(
    () => localStorage.getItem("ragnarok-auto-invites") !== "0"
  );

  useEffect(() => {
    if (user) {
      setUsername(user.displayName);
      setAvatarKey(user.avatarKey);
      apiFetch("/api/notifications/preferences")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.ok && data.preferences) {
            setNotifPrefs((prev) => ({
              ...prev,
              ...data.preferences,
            }));
          }
        })
        .catch(() => {});
    }
  }, [user, apiFetch]);

  useEffect(() => {
    if (section === "audio") {
      void refreshDevices();
    }
  }, [section, refreshDevices]);

  const handleSaveAccount = async (nextAvatar?: string) => {
    if (!user) {
      openLoginModal();
      return;
    }
    const cleanName = username.trim();
    if (!cleanName) {
      showToast("Username cannot be empty.", "error");
      return;
    }
    setSavingAccount(true);
    try {
      const res = await apiFetch("/api/profile", {
        method: "PUT",
        body: JSON.stringify({
          displayName: cleanName,
          avatarKey: nextAvatar ?? avatarKey,
        }),
      });
      if (res.ok) {
        await refreshAuth();
        playSound("success");
        showToast("Account settings saved.", "success");
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(err.error ?? "Failed to update account.", "error");
      }
    } finally {
      setSavingAccount(false);
    }
  };

  const updateNotifPref = async (
    key: keyof typeof notifPrefs,
    value: boolean
  ) => {
    setNotifPrefs((prev) => ({ ...prev, [key]: value }));
    if (key === "achievementUnlocks") {
      localStorage.setItem("ragnarok-notif-achievements", value ? "1" : "0");
    }
    if (!user) return;
    if (key !== "achievementUnlocks") {
      await apiFetch("/api/notifications/preferences", {
        method: "PUT",
        body: JSON.stringify({ [key]: value }),
      }).catch(() => {});
    }
    playSound("tap");
  };

  const handleClearCache = () => {
    if (!window.confirm("Clear cached local preferences & room session tokens?")) return;
    const preserveTheme = localStorage.getItem("ctp-theme");
    localStorage.clear();
    if (preserveTheme) localStorage.setItem("ctp-theme", preserveTheme);
    showToast("Cached local data cleared.", "success");
  };

  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, { month: "short", year: "numeric" })
    : "Guest";

  const themeChoices: Array<{ id: ThemePreference; label: string; Icon: typeof Moon }> = [
    { id: "dark", label: "Dark", Icon: Moon },
    { id: "light", label: "Light", Icon: Sun },
    { id: "auto", label: "Auto", Icon: Monitor },
  ];

  const storageKb = Math.max(
    1,
    Math.round(
      Object.entries(localStorage).reduce((sum, [k, v]) => sum + k.length + v.length, 0) / 1024
    )
  );

  return (
    <div className="ctp-container py-6 sm:py-8 max-w-6xl space-y-6">
      {/* Top Settings Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-violet-500/35 bg-[#0c0818] p-5 sm:p-7 shadow-[0_0_44px_rgba(139,92,246,0.18)]">
        <img
          src="/friends-banner.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0a0714] via-[#0d081c]/85 to-[#130a26]/45"
        />
        <div className="relative z-10 flex items-center gap-4">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border border-violet-400/50 bg-violet-500/20 flex items-center justify-center shadow-[0_0_26px_rgba(139,92,246,0.45)] shrink-0">
            <Settings className="w-7 h-7 text-violet-300" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              Settings
            </h1>
            <p className="text-xs sm:text-sm text-violet-200/75 mt-0.5">
              Customize your RAGNAROK experience.
            </p>
          </div>
        </div>
      </div>

      {/* Main Layout: Secondary Vertical Nav (Left) + Content Panel (Right) */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {/* Left Secondary Navigation */}
        <aside
          aria-label="Settings sections"
          className="w-full lg:w-64 shrink-0 rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0d0919]/95 p-2 space-y-1 shadow-sm dark:shadow-none"
        >
          {SECTIONS.map(({ id, label, Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`btn fx-13 !w-full !min-h-[42px] !px-3.5 !py-2 !rounded-xl !justify-start !text-xs sm:!text-sm !normal-case !tracking-normal font-semibold ${
                  active
                    ? "!border-violet-400/70 bg-gradient-to-r from-violet-600 to-purple-600 !text-white shadow-[0_0_20px_rgba(139,92,246,0.35)]"
                    : "!border-transparent bg-transparent !text-slate-600 dark:!text-violet-200/75 hover:!text-slate-900 dark:hover:!text-white hover:bg-violet-50 dark:hover:bg-white/5"
                }`}
              >
                <span className="btn-label inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </span>
              </button>
            );
          })}
        </aside>

        {/* Right Content Area */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {section === "account" && (
            <>
              {/* Wide Account Settings Card */}
              <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-5 sm:p-6 space-y-5 shadow-sm dark:shadow-none">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl border border-violet-500/35 bg-violet-500/15 flex items-center justify-center shrink-0">
                    <User className="w-4 h-4 text-violet-500 dark:text-violet-300" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold">Account Settings</h2>
                    <p className="text-xs text-[var(--muted)]">Manage your account information.</p>
                  </div>
                </div>

                {!user ? (
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="text-xs sm:text-sm text-[var(--muted)]">
                      Sign in with your RAGNAROK account to customize your avatar, username, and synced preferences.
                    </div>
                    <button
                      type="button"
                      onClick={openLoginModal}
                      className="btn fx-50 !rounded-xl !px-5 shrink-0"
                    >
                      <span className="btn-label">Sign In</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                    {/* Avatar + Change Avatar */}
                    <div className="md:col-span-3 flex flex-col items-center gap-3">
                      <div className="p-1 rounded-full border-2 border-violet-500/70 shadow-[0_0_24px_rgba(139,92,246,0.35)]">
                        <PixelAvatarBadge avatarKey={avatarKey} size={76} />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAvatarModal(true)}
                        className="btn fx-13 !min-h-[36px] !px-4 !rounded-xl !text-xs !normal-case !tracking-normal"
                      >
                        <span className="btn-label">Change Avatar</span>
                      </button>
                    </div>

                    {/* Username + Email */}
                    <div className="md:col-span-6 space-y-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-[var(--muted)]">Username</span>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            maxLength={32}
                            className="ctp-input flex-1 text-sm"
                          />
                          <button
                            type="button"
                            disabled={savingAccount || username.trim() === user.displayName}
                            onClick={() => void handleSaveAccount()}
                            className="btn fx-26 !min-h-[40px] !px-4 !rounded-xl !text-xs shrink-0 disabled:opacity-45"
                          >
                            <span className="btn-label">{savingAccount ? "..." : "Save"}</span>
                          </button>
                        </div>
                      </label>

                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-[var(--muted)]">Sign-In & Player ID</span>
                        <input
                          type="text"
                          readOnly
                          value={`${user.linkedMethods.email ? "Email OTP Verified" : user.linkedMethods.google ? "Google OAuth" : "GitHub OAuth"} · ID ${user.playerId}`}
                          className="ctp-input w-full text-sm opacity-80 cursor-default"
                        />
                      </label>
                    </div>

                    {/* Account Status + Member Since */}
                    <div className="md:col-span-3 space-y-3 md:border-l md:border-[var(--border)] md:pl-5">
                      <div>
                        <div className="text-xs text-[var(--muted)]">Account Status</div>
                        <div className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-500 mt-0.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                          <span>Verified</span>
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[var(--muted)]">Member Since</div>
                        <div className="inline-flex items-center gap-1.5 text-sm font-bold mt-0.5">
                          <Calendar className="w-3.5 h-3.5 text-violet-400" />
                          <span>{memberSince}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 2x2 Grid: Preferences, Privacy & Security, Notifications, Advanced */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Preferences & Experience */}
                <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-5 space-y-4 shadow-sm dark:shadow-none">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl border border-violet-500/35 bg-violet-500/15 flex items-center justify-center shrink-0">
                      <Palette className="w-4 h-4 text-violet-500 dark:text-violet-300" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold">Preferences & Experience</h3>
                      <p className="text-xs text-[var(--muted)]">Personalize your RAGNAROK experience.</p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--muted)]">Theme</span>
                      <div className="flex flex-wrap gap-1.5">
                        {themeChoices.map(({ id, label, Icon }) => {
                          const active = themePreference === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setTheme(id)}
                              className={`btn fx-13 !min-h-[34px] !px-3 !py-1 !rounded-lg !text-xs !normal-case !tracking-normal font-bold ${
                                active
                                  ? "!border-violet-400 bg-violet-600 !text-white"
                                  : "!border-[var(--border)] bg-[var(--bg)] !text-[var(--muted)]"
                              }`}
                            >
                              <span className="btn-label inline-flex items-center gap-1.5">
                                <Icon className="w-3.5 h-3.5" />
                                <span>{label}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-[var(--muted)]">Language</span>
                      <select
                        value={language}
                        onChange={(e) => {
                          setLanguage(e.target.value);
                          localStorage.setItem("ragnarok-lang", e.target.value);
                        }}
                        aria-label="Language"
                        className="ctp-input !py-1.5 !min-h-[36px] text-xs flex-1 max-w-[210px]"
                      >
                        <option value="en">English</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Privacy & Security */}
                <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-5 space-y-4 shadow-sm dark:shadow-none">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl border border-violet-500/35 bg-violet-500/15 flex items-center justify-center shrink-0">
                      <Shield className="w-4 h-4 text-violet-500 dark:text-violet-300" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold">Privacy & Security</h3>
                      <p className="text-xs text-[var(--muted)]">Keep your account safe and secure.</p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Lock className="w-4 h-4 text-violet-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold">Email OTP / OAuth Protection</div>
                          <div className="text-[11px] text-[var(--muted)] truncate">
                            Passwordless sign-in verification active
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowSecurityModal(true)}
                        className="btn fx-13 !min-h-[34px] !px-3.5 !rounded-lg !text-xs shrink-0"
                      >
                        <span className="btn-label">Manage</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <KeyRound className="w-4 h-4 text-violet-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold">Sessions & Account Security</div>
                          <div className="text-[11px] text-[var(--muted)] truncate">
                            Review active sessions or sign out everywhere
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate("/profile")}
                        className="btn fx-13 !min-h-[34px] !px-3.5 !rounded-lg !text-xs shrink-0"
                      >
                        <span className="btn-label">Open</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Notifications */}
                <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-5 space-y-4 shadow-sm dark:shadow-none">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl border border-violet-500/35 bg-violet-500/15 flex items-center justify-center shrink-0">
                      <Bell className="w-4 h-4 text-violet-500 dark:text-violet-300" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold">Notifications</h3>
                      <p className="text-xs text-[var(--muted)]">Choose what notifications you want to receive.</p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold">
                        <Gamepad2 className="w-4 h-4 text-violet-400" /> Game Invites
                      </span>
                      <SpringSwitch
                        checked={notifPrefs.servers}
                        ariaLabel="Game Invites"
                        onChange={(v) => void updateNotifPref("servers", v)}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold">
                        <Users className="w-4 h-4 text-violet-400" /> Friend Requests
                      </span>
                      <SpringSwitch
                        checked={notifPrefs.friendRequests}
                        ariaLabel="Friend Requests"
                        onChange={(v) => void updateNotifPref("friendRequests", v)}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold">
                        <Trophy className="w-4 h-4 text-violet-400" /> Achievement Unlocks
                      </span>
                      <SpringSwitch
                        checked={notifPrefs.achievementUnlocks}
                        ariaLabel="Achievement Unlocks"
                        onChange={(v) => void updateNotifPref("achievementUnlocks", v)}
                      />
                    </div>
                  </div>
                </div>

                {/* Advanced Settings */}
                <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-5 space-y-4 shadow-sm dark:shadow-none">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl border border-violet-500/35 bg-violet-500/15 flex items-center justify-center shrink-0">
                      <Zap className="w-4 h-4 text-violet-500 dark:text-violet-300" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold">Advanced Settings</h3>
                      <p className="text-xs text-[var(--muted)]">Fine-tune your RAGNAROK experience.</p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold">Performance Mode</div>
                        <div className="text-[11px] text-[var(--muted)]">
                          Disable heavy blur & beam animations for smoother gameplay
                        </div>
                      </div>
                      <SpringSwitch
                        checked={performanceMode}
                        ariaLabel="Performance Mode"
                        onChange={setPerformanceMode}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold">Reduced Motion</div>
                        <div className="text-[11px] text-[var(--muted)]">
                          Minimize animations across the site for accessibility
                        </div>
                      </div>
                      <SpringSwitch
                        checked={reducedMotion}
                        ariaLabel="Reduced Motion"
                        onChange={setReducedMotion}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {section === "privacy" && (
            <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-6 space-y-4">
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Shield className="w-4 h-4 text-violet-400" /> Privacy & Security
              </h2>
              <p className="text-xs text-[var(--muted)]">
                RAGNAROK protects your account with passwordless Email OTP verification, OAuth linking, and CSRF-protected sessions.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate("/profile")}
                  className="btn fx-50 !rounded-xl !px-4 !text-xs"
                >
                  <span className="btn-label">Manage Sessions in Profile</span>
                </button>
                {user && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch("/api/auth/logout-all", { method: "POST" });
                      await logout();
                      showToast("Signed out of all devices.", "info");
                    }}
                    className="btn fx-13 !rounded-xl !px-4 !text-xs !border-rose-500/40 !text-rose-500"
                  >
                    <span className="btn-label">Sign Out All Devices</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {section === "notifications" && (
            <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-6 space-y-4">
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Bell className="w-4 h-4 text-violet-400" /> Notification Preferences
              </h2>
              <div className="space-y-3 max-w-lg">
                {(
                  [
                    ["directMessages", "Direct Messages"],
                    ["friendRequests", "Friend Requests"],
                    ["groups", "Group Invitations & Updates"],
                    ["servers", "Game & Server Invites"],
                    ["voiceInvites", "Voice Channel Invites"],
                    ["systemAnnouncements", "System Announcements"],
                    ["achievementUnlocks", "Achievement Unlocks"],
                  ] as Array<[keyof typeof notifPrefs, string]>
                ).map(([k, label]) => (
                  <div key={k} className="flex items-center justify-between gap-3 py-1 border-b border-[var(--border)]/50">
                    <span className="text-xs sm:text-sm font-semibold">{label}</span>
                    <SpringSwitch
                      checked={notifPrefs[k]}
                      ariaLabel={label}
                      onChange={(v) => void updateNotifPref(k, v)}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === "appearance" && (
            <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-6 space-y-5">
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Palette className="w-4 h-4 text-violet-400" /> Appearance & Motion
              </h2>
              <div className="space-y-4 max-w-lg">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-semibold">Theme Mode</span>
                  <div className="flex gap-2">
                    {themeChoices.map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setTheme(id)}
                        className={`btn fx-13 !min-h-[38px] !px-4 !rounded-xl !text-xs ${
                          themePreference === id
                            ? "!border-violet-400 bg-violet-600 !text-white"
                            : "!border-[var(--border)] bg-[var(--bg)]"
                        }`}
                      >
                        <span className="btn-label inline-flex items-center gap-1.5">
                          <Icon className="w-3.5 h-3.5" /> {label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">Performance Mode</span>
                  <SpringSwitch checked={performanceMode} ariaLabel="Performance Mode" onChange={setPerformanceMode} />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">Reduced Motion</span>
                  <SpringSwitch checked={reducedMotion} ariaLabel="Reduced Motion" onChange={setReducedMotion} />
                </div>
              </div>
            </div>
          )}

          {section === "audio" && (
            <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-6 space-y-5">
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-violet-400" /> Audio & Voice
              </h2>
              <div className="space-y-4 max-w-lg">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Sound Effects</span>
                  <SpringSwitch checked={soundOn} ariaLabel="Sound Effects" onChange={toggleSound} />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>Sound Effects Volume</span>
                    <span className="font-mono-tabular">{Math.round(sfxVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(sfxVolume * 100)}
                    onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
                    className="w-full accent-violet-500"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Haptic Feedback</span>
                  <SpringSwitch checked={hapticsOn} ariaLabel="Haptics" onChange={toggleHaptics} />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">Voice Input Mode</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => updateShortcuts({ pttEnabled: false })}
                      className={`btn fx-13 !min-h-[34px] !px-3 !rounded-lg !text-xs ${
                        !shortcuts.pttEnabled ? "!border-violet-400 bg-violet-600 !text-white" : "!border-[var(--border)]"
                      }`}
                    >
                      <span className="btn-label">Open Mic</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateShortcuts({ pttEnabled: true })}
                      className={`btn fx-13 !min-h-[34px] !px-3 !rounded-lg !text-xs ${
                        shortcuts.pttEnabled ? "!border-violet-400 bg-violet-600 !text-white" : "!border-[var(--border)]"
                      }`}
                    >
                      <span className="btn-label">PTT ({shortcuts.pushToTalk})</span>
                    </button>
                  </div>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[var(--muted)]">Microphone</span>
                  <select
                    value={selectedInputId}
                    onChange={(e) => void switchInputDevice(e.target.value)}
                    className="ctp-input w-full text-xs"
                  >
                    <option value="">Default Microphone</option>
                    {inputDevices.map((m) => (
                      <option key={m.deviceId} value={m.deviceId}>{m.label || "Microphone"}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[var(--muted)]">Speaker / Output</span>
                  <select
                    value={selectedOutputId}
                    onChange={(e) => void switchOutputDevice(e.target.value)}
                    className="ctp-input w-full text-xs"
                  >
                    <option value="">Default Output</option>
                    {outputDevices.map((s) => (
                      <option key={s.deviceId} value={s.deviceId}>{s.label || "Speaker"}</option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => (micTestActive ? stopMicTest() : void startMicTest())}
                    className="btn fx-50 !rounded-xl !px-4 !text-xs"
                  >
                    <span className="btn-label inline-flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5" />
                      <span>{micTestActive ? "Stop Mic Test" : "Test Microphone"}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={playSpeakerTest}
                    className="btn fx-13 !rounded-xl !px-4 !text-xs"
                  >
                    <span className="btn-label">Test Speaker</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoiceModalOpen(true)}
                    className="btn fx-13 !rounded-xl !px-4 !text-xs"
                  >
                    <span className="btn-label">Shortcut Keys</span>
                  </button>
                  {micTestActive && (
                    <div className="flex-1 min-w-[120px] h-2.5 rounded-full bg-slate-200 dark:bg-[#1a1330] overflow-hidden">
                      <div className="h-full bg-emerald-500 transition-all" style={{ width: `${micTestLevel}%` }} />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {section === "gaming" && (
            <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-6 space-y-4">
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Gamepad2 className="w-4 h-4 text-violet-400" /> Gaming Preferences
              </h2>
              <div className="flex items-center justify-between max-w-lg">
                <div>
                  <div className="text-sm font-semibold">Show Live Room Invite Banners</div>
                  <div className="text-xs text-[var(--muted)]">Display pop-up banners when friends invite you to a match</div>
                </div>
                <SpringSwitch
                  checked={autoOpenInvites}
                  ariaLabel="Room Invites"
                  onChange={(v) => {
                    setAutoOpenInvites(v);
                    localStorage.setItem("ragnarok-auto-invites", v ? "1" : "0");
                  }}
                />
              </div>
            </div>
          )}

          {section === "language" && (
            <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-6 space-y-4">
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Globe className="w-4 h-4 text-violet-400" /> Language
              </h2>
              <select
                value={language}
                onChange={(e) => {
                  setLanguage(e.target.value);
                  localStorage.setItem("ragnarok-lang", e.target.value);
                }}
                className="ctp-input w-full max-w-xs text-sm"
              >
                <option value="en">English (Default)</option>
              </select>
            </div>
          )}

          {section === "storage" && (
            <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-6 space-y-4">
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Database className="w-4 h-4 text-violet-400" /> Data & Storage
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Local browser preference cache usage: <strong>~{storageKb} KB</strong>. Your account data, friends, leaderboards, and matches are stored securely on RAGNAROK servers.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleClearCache}
                  className="btn fx-13 !rounded-xl !px-4 !text-xs !border-rose-500/40 !text-rose-500"
                >
                  <span className="btn-label inline-flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5" /> Clear Cached Preferences
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/profile")}
                  className="btn fx-50 !rounded-xl !px-4 !text-xs"
                >
                  <span className="btn-label">Account Deletion & Data in Profile</span>
                </button>
              </div>
            </div>
          )}

          {section === "about" && (
            <div className="rounded-2xl border border-violet-200 dark:border-violet-500/25 bg-white dark:bg-[#0e0a1b]/95 p-6 space-y-4">
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-400" /> About RAGNAROK
              </h2>
              <div className="text-xs sm:text-sm text-[var(--muted)] space-y-1.5">
                <p><strong>Platform:</strong> RAGNAROK — Realm of Rivals (v2.0)</p>
                <p><strong>Created by:</strong> Ashutosh Pandey</p>
                <p>Free browser-based multiplayer party, board, and trivia arena with live voice channels.</p>
              </div>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <Link to="/about" className="btn fx-13 !rounded-xl !px-4 !text-xs inline-flex">
                  <span className="btn-label inline-flex items-center gap-1.5">
                    About <ExternalLink className="w-3 h-3" />
                  </span>
                </Link>
                <Link to="/privacy" className="btn fx-13 !rounded-xl !px-4 !text-xs inline-flex">
                  <span className="btn-label">Privacy Policy</span>
                </Link>
                <Link to="/terms" className="btn fx-13 !rounded-xl !px-4 !text-xs inline-flex">
                  <span className="btn-label">Terms of Service</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Avatar Picker Modal */}
      {showAvatarModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setShowAvatarModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-violet-500/40 bg-white dark:bg-[#0e0a1b] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold">Choose Avatar</h3>
            <AvatarPicker
              value={avatarKey}
              onChange={(next) => {
                setAvatarKey(next);
                setShowAvatarModal(false);
                void handleSaveAccount(next);
              }}
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowAvatarModal(false)}
                className="btn fx-13 !rounded-xl !px-4 !text-xs"
              >
                <span className="btn-label">Close</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Security Info Modal */}
      {showSecurityModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setShowSecurityModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-violet-500/40 bg-white dark:bg-[#0e0a1b] p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-500" /> Account Security
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Your account uses passwordless Email OTP codes and OAuth tokens stored in HTTP-only cookies. No static passwords are stored.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowSecurityModal(false);
                  navigate("/profile");
                }}
                className="btn fx-50 !rounded-xl !px-4 !text-xs"
              >
                <span className="btn-label">Open Profile Security</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSecurityModal(false)}
                className="btn fx-13 !rounded-xl !px-4 !text-xs"
              >
                <span className="btn-label">Close</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
