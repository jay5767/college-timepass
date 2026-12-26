import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  CheckCheck,
  MessageSquare,
  Mic,
  Server,
  Shield,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { useSocket } from "../context/SocketContext";
import { useSound } from "../context/SoundContext";

export interface NotificationItem {
  id: string;
  category: "friends" | "messages" | "groups" | "servers" | "voice" | "system";
  type: string;
  title: string;
  body: string;
  link: string;
  actorDisplayName: string | null;
  actorAvatarKey: string | null;
  isRead: boolean;
  createdAt: string;
}

export function categoryIcon(category: NotificationItem["category"]) {
  if (category === "friends") return UserPlus;
  if (category === "messages") return MessageSquare;
  if (category === "groups") return Shield;
  if (category === "servers") return Server;
  if (category === "voice") return Mic;
  return Sparkles;
}

export function NotificationBell() {
  const { user, apiFetch } = useAuth();
  const { subscribeNotifications } = useSocket();
  const { playSound } = useSound();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recent, setRecent] = useState<NotificationItem[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadRecent = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch("/api/notifications?limit=8");
      const data = await res.json();
      if (data.ok) {
        if (Array.isArray(data.notifications)) setRecent(data.notifications);
        if (typeof data.unreadCount === "number") setUnreadCount(data.unreadCount);
      }
    } catch {
      // ignore
    }
  }, [user, apiFetch]);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      setRecent([]);
      return;
    }
    void loadRecent();
    return subscribeNotifications({
      onNew: ({ notification, unreadCount: cnt }) => {
        const n = notification as NotificationItem;
        setUnreadCount(cnt);
        setRecent((prev) => {
          if (prev.some((x) => x.id === n.id)) return prev;
          playSound("notify");
          return [n, ...prev].slice(0, 8);
        });
      },
      onUnread: ({ unreadCount: cnt }) => {
        setUnreadCount(cnt);
      },
    });
  }, [user, loadRecent, subscribeNotifications, playSound]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  if (!user) return null;

  const handleMarkAllRead = async () => {
    try {
      await apiFetch("/api/notifications/read-all", { method: "POST" });
      setUnreadCount(0);
      setRecent((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  };

  const handleClickItem = async (n: NotificationItem) => {
    setOpen(false);
    if (!n.isRead) {
      void apiFetch(`/api/notifications/${encodeURIComponent(n.id)}/read`, { method: "POST" }).catch(() => {});
      setRecent((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    navigate(n.link || "/notifications");
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadRecent();
        }}
        aria-label="Notifications"
        className="relative inline-flex items-center justify-center w-10 h-10 rounded-full border border-[var(--border)] dark:border-violet-400/35 bg-[var(--surface)] dark:bg-[#130e24] text-[var(--text)] hover:border-purple-400/65 transition"
      >
        <Bell className="w-4 h-4 text-purple-400" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-purple-600 text-white text-[10px] font-mono font-bold flex items-center justify-center shadow-[0_0_12px_rgba(168,85,247,0.7)]">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-purple-400/40 bg-[var(--surface)]/98 dark:bg-[#0d0819]/98 backdrop-blur-xl shadow-[0_14px_45px_rgba(0,0,0,0.22)] dark:shadow-[0_14px_45px_rgba(0,0,0,0.75)] overflow-hidden z-50">
          <div className="px-4 py-3 border-b border-[var(--border)] dark:border-purple-500/25 flex items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-[var(--text)]">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}
            </span>
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="text-[11px] font-bold text-purple-600 dark:text-purple-300 hover:text-purple-800 dark:hover:text-white inline-flex items-center gap-1"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark all read
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border)] dark:divide-white/5">
            {recent.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-[var(--muted)]">
                You&apos;re all caught up — no notifications yet.
              </div>
            ) : (
              recent.map((n) => {
                const Icon = categoryIcon(n.category);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => void handleClickItem(n)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition hover:bg-purple-500/10 ${
                      !n.isRead ? "bg-purple-500/[0.08]" : ""
                    }`}
                  >
                    <div className="shrink-0 mt-0.5">
                      {n.actorAvatarKey ? (
                        <PixelAvatarBadge avatarKey={n.actorAvatarKey} size={32} />
                      ) : (
                        <div className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-400/35 flex items-center justify-center">
                          <Icon className="w-4 h-4 text-purple-600 dark:text-purple-300" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--text)] truncate">{n.title}</span>
                        {!n.isRead && <span className="w-2 h-2 rounded-full bg-purple-500 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-[var(--muted)] line-clamp-2 mt-0.5">{n.body}</p>
                      <span className="text-[10px] font-mono text-[var(--muted)]/80 mt-1 block">
                        {new Date(n.createdAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate("/notifications");
            }}
            className="w-full py-2.5 text-center text-xs font-bold text-purple-700 dark:text-purple-200 hover:text-purple-900 dark:hover:text-white bg-purple-500/10 hover:bg-purple-500/20 border-t border-[var(--border)] dark:border-purple-500/25 transition"
          >
            View all notifications
          </button>
        </div>
      )}
    </div>
  );
}
