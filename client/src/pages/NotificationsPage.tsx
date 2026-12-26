import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  Check,
  CheckCheck,
  Lock,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { HelixLoader } from "../components/HelixLoader";
import { categoryIcon, type NotificationItem } from "../components/NotificationBell";
import { useToast } from "../components/Toast";
import { useSocket } from "../context/SocketContext";

type FilterCat = "all" | "friends" | "messages" | "groups" | "servers" | "voice" | "system";

interface NotificationPreferences {
  directMessages: boolean;
  friendRequests: boolean;
  groups: boolean;
  servers: boolean;
  voiceInvites: boolean;
  systemAnnouncements: boolean;
}

const FILTER_TABS: Array<{ id: FilterCat; label: string }> = [
  { id: "all", label: "All" },
  { id: "friends", label: "Friends" },
  { id: "messages", label: "Messages" },
  { id: "groups", label: "Groups" },
  { id: "servers", label: "Servers" },
  { id: "voice", label: "Voice" },
  { id: "system", label: "System" },
];

export function NotificationsPage() {
  const { user, apiFetch, openLoginModal } = useAuth();
  const { showToast } = useToast();
  const { subscribeNotifications } = useSocket();
  const navigate = useNavigate();

  const [category, setCategory] = useState<FilterCat>("all");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);

  const loadNotifications = useCallback(
    async (cat: FilterCat) => {
      if (!user) {
        setNotifications([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await apiFetch(`/api/notifications?category=${encodeURIComponent(cat)}&limit=25`);
        const data = await res.json();
        if (data.ok) {
          setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
          setHasMore(Boolean(data.hasMore));
          if (typeof data.unreadCount === "number") setUnreadCount(data.unreadCount);
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    },
    [user, apiFetch]
  );

  const loadPreferences = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch("/api/notifications/preferences");
      const data = await res.json();
      if (data.ok && data.preferences) {
        setPrefs(data.preferences);
      }
    } catch {
      // ignore
    }
  }, [user, apiFetch]);

  useEffect(() => {
    void loadNotifications(category);
  }, [category, loadNotifications]);

  useEffect(() => {
    void loadPreferences();
  }, [loadPreferences]);

  useEffect(() => {
    if (!user) return;
    return subscribeNotifications({
      onNew: ({ notification, unreadCount: cnt }) => {
        const n = notification as NotificationItem;
        setUnreadCount(cnt);
        if (category === "all" || n.category === category) {
          setNotifications((prev) => (prev.some((x) => x.id === n.id) ? prev : [n, ...prev]));
        }
      },
      onUnread: ({ unreadCount: cnt }) => setUnreadCount(cnt),
    });
  }, [user, category, subscribeNotifications]);

  const handleLoadMore = async () => {
    const last = notifications[notifications.length - 1];
    if (!last || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await apiFetch(
        `/api/notifications?category=${encodeURIComponent(category)}&limit=25&before=${encodeURIComponent(
          last.createdAt
        )}`
      );
      const data = await res.json();
      if (data.ok && Array.isArray(data.notifications)) {
        setNotifications((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...data.notifications.filter((x: NotificationItem) => !seen.has(x.id))];
        });
        setHasMore(Boolean(data.hasMore));
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      const res = await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: "POST" });
      const data = await res.json();
      if (res.ok && data.ok) {
        setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
        if (typeof data.unreadCount === "number") setUnreadCount(data.unreadCount);
      }
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const res = await apiFetch("/api/notifications/read-all", { method: "POST" });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadCount(0);
        showToast("All notifications marked as read.", "success");
      }
    } catch {
      showToast("Failed to mark all as read.", "error");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await apiFetch(`/api/notifications/${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok && data.ok) {
        setNotifications((prev) => prev.filter((n) => n.id !== id));
        if (typeof data.unreadCount === "number") setUnreadCount(data.unreadCount);
      }
    } catch {
      showToast("Failed to delete notification.", "error");
    }
  };

  const handleClearRead = async () => {
    try {
      const res = await apiFetch("/api/notifications/clear-read", { method: "DELETE" });
      if (res.ok) {
        setNotifications((prev) => prev.filter((n) => !n.isRead));
        showToast("Cleared read notifications.", "info");
      }
    } catch {
      showToast("Failed to clear read notifications.", "error");
    }
  };

  const togglePref = async (key: keyof NotificationPreferences) => {
    if (!prefs) return;
    const nextVal = !prefs[key];
    setPrefs({ ...prefs, [key]: nextVal });
    try {
      const res = await apiFetch("/api/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: nextVal }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.preferences) {
        setPrefs(data.preferences);
      }
    } catch {
      showToast("Failed to update preference.", "error");
    }
  };

  if (!user) {
    return (
      <div className="ctp-container py-12">
        <div className="friends-banner rounded-3xl border border-purple-500/35 p-8 text-center space-y-4 max-w-xl mx-auto">
          <Bell className="w-12 h-12 text-purple-400 mx-auto" />
          <h1 className="text-2xl font-black text-[var(--text)] dark:text-white">
            <span className="fx-microchip !p-0 !border-0 !text-2xl">Notifications Center</span>
          </h1>
          <p className="text-sm text-[var(--muted)] dark:text-[var(--text)] dark:text-white/75">
            Sign in to view friend requests, direct messages, group invites, server updates, and voice invites.
          </p>
          <button
            type="button"
            onClick={openLoginModal}
            className="btn fx-26 !rounded-xl !px-6 !py-3 !text-xs font-bold"
            style={
              {
                "--bink": "#8b5cf6",
                "--bsurf": "#130d24",
                color: "#ffffff",
                borderColor: "rgba(168,85,247,0.6)",
              } as React.CSSProperties
            }
          >
            <span className="btn-label">Sign In to Continue</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="ctp-container py-6 sm:py-8 space-y-6">
      {/* Header Banner */}
      <section className="friends-banner rounded-3xl border border-purple-500/30 p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-[11px] font-mono uppercase tracking-widest text-purple-700 dark:text-purple-300/80">
            Activity Inbox · {unreadCount} unread
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[var(--text)] dark:text-white">
            <span className="fx-microchip !p-0 !border-0 !text-2xl sm:!text-3xl">Notifications</span>
          </h1>
          <p className="text-sm text-[var(--muted)] dark:text-[var(--text)] dark:text-white/75">
            Stay synced across friends, private messages, groups, servers, and voice channels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            disabled={unreadCount === 0}
            className="btn fx-50 !py-2.5 !px-4 !rounded-xl !text-xs font-bold disabled:opacity-45"
            style={
              {
                "--bink": "#a855f7",
                "--bsurf": "#140c24",
                color: "#e9d5ff",
                borderColor: "rgba(168,85,247,0.45)",
              } as React.CSSProperties
            }
          >
            <span className="btn-label inline-flex items-center gap-1.5">
              <CheckCheck className="w-4 h-4" />
              Mark all read
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleClearRead()}
            className="btn fx-50 !py-2.5 !px-4 !rounded-xl !text-xs font-bold"
            style={
              {
                "--bink": "#a855f7",
                "--bsurf": "#140c24",
                color: "#e9d5ff",
                borderColor: "rgba(168,85,247,0.35)",
              } as React.CSSProperties
            }
          >
            <span className="btn-label inline-flex items-center gap-1.5">
              <Trash2 className="w-4 h-4" />
              Clear read
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPrefsOpen((v) => !v)}
            className="btn fx-26 !py-2.5 !px-4 !rounded-xl !text-xs font-bold"
            style={
              {
                "--bink": "#8b5cf6",
                "--bsurf": "#130d24",
                color: "#ffffff",
                borderColor: "rgba(168,85,247,0.6)",
              } as React.CSSProperties
            }
          >
            <span className="btn-label inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-4 h-4" />
              Preferences
            </span>
          </button>
        </div>
      </section>

      {/* Preferences Panel */}
      {prefsOpen && prefs && (
        <section className="ctp-card p-5 border border-purple-500/35 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-[var(--text)]">Notification Preferences</h2>
            <button type="button" onClick={() => setPrefsOpen(false)} className="p-1 text-[var(--muted)]">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(
              [
                { key: "directMessages", label: "Direct Messages" },
                { key: "friendRequests", label: "Friend Requests & Accepts" },
                { key: "groups", label: "Group Invites & Updates" },
                { key: "servers", label: "Server Joins & Matches" },
                { key: "voiceInvites", label: "Voice Channel Invitations" },
                { key: "systemAnnouncements", label: "System Announcements" },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 cursor-pointer"
              >
                <span className="text-xs font-bold text-[var(--text)]">{item.label}</span>
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  onChange={() => void togglePref(item.key)}
                  className="accent-purple-500 w-4 h-4"
                />
              </label>
            ))}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
            <Lock className="w-3.5 h-3.5 text-purple-400" />
            <span>Essential account and security notifications always remain enabled.</span>
          </div>
        </section>
      )}

      {/* Category Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setCategory(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              category === t.id
                ? "border-purple-400/75 bg-purple-600/30 text-white shadow-[0_0_18px_rgba(139,92,246,0.28)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Notifications Feed */}
      {loading ? (
        <div className="ctp-card p-12 flex flex-col items-center gap-3 text-sm text-[var(--muted)]">
          <HelixLoader />
          <span>Loading notifications…</span>
        </div>
      ) : notifications.length === 0 ? (
        <div className="ctp-card p-12 text-center space-y-3 border border-purple-500/25">
          <Bell className="w-10 h-10 text-purple-400/75 mx-auto" />
          <h3 className="text-lg font-bold text-[var(--text)]">No notifications in this category</h3>
          <p className="text-xs text-[var(--muted)]">
            New friend requests, messages, group invites, and server activity will appear here in real time.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => {
            const Icon = categoryIcon(n.category);
            return (
              <div
                key={n.id}
                className={`ctp-card p-4 flex items-center justify-between gap-4 border transition-all ${
                  !n.isRead
                    ? "border-purple-400/60 bg-purple-500/[0.08] shadow-[0_0_24px_rgba(139,92,246,0.16)]"
                    : "border-[var(--border)] hover:border-purple-500/35"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!n.isRead) void handleMarkRead(n.id);
                    navigate(n.link || "/");
                  }}
                  className="flex items-start gap-3.5 min-w-0 flex-1 text-left"
                >
                  <div className="relative shrink-0 mt-0.5">
                    {n.actorAvatarKey ? (
                      <PixelAvatarBadge avatarKey={n.actorAvatarKey} size={40} />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-400/35 flex items-center justify-center">
                        <Icon className="w-5 h-5 text-purple-700 dark:text-purple-300" />
                      </div>
                    )}
                    <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-lg bg-[#120b24] border border-purple-500/40 flex items-center justify-center">
                      <Icon className="w-3 h-3 text-purple-700 dark:text-purple-300" />
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-sm text-[var(--text)]">{n.title}</span>
                      {!n.isRead && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/25 border border-purple-400/45 text-[10px] font-mono uppercase text-purple-700 dark:text-purple-200">
                          New
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--muted)] mt-0.5">{n.body}</p>
                    <span className="text-[10px] font-mono text-[var(--muted)]/80 mt-1 block">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n.id)}
                      className="p-2 rounded-xl border border-[var(--border)] hover:border-purple-400/50 text-[var(--muted)] hover:text-purple-700 dark:text-purple-300 transition"
                      title="Mark as read"
                      aria-label="Mark as read"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDelete(n.id)}
                    className="p-2 rounded-xl border border-[var(--border)] hover:border-red-500/50 text-[var(--muted)] hover:text-red-400 transition"
                    title="Delete notification"
                    aria-label="Delete notification"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
                className="btn fx-50 !py-2.5 !px-5 !rounded-xl !text-xs font-bold"
              >
                <span className="btn-label">
                  {loadingMore ? "Loading…" : "Load older notifications"}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
