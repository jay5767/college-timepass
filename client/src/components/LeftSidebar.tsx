import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Compass,
  Home,
  Info,
  MessageSquare,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Server,
  Settings,
  Trophy,
  User,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useSocket } from "../context/SocketContext";
import { useToast } from "./Toast";

interface LeftSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

type NavItemId =
  | "home"
  | "discover"
  | "community"
  | "messages"
  | "servers"
  | "voice"
  | "leaderboard"
  | "achievements"
  | "profile"
  | "about"
  | "settings";

const SIDEBAR_STORAGE_KEY = "ctp-sidebar-collapsed-v2";

export function scrollToHomeSection(sectionId: "hero-section" | "discover-games") {
  const el = document.getElementById(sectionId);
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (sectionId === "hero-section") {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

export function LeftSidebar({ mobileOpen, onCloseMobile }: LeftSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { user, apiFetch } = useAuth();
  const { subscribeDmEvents } = useSocket();
  const [dmUnread, setDmUnread] = useState(0);

  useEffect(() => {
    if (!user) {
      setDmUnread(0);
      return;
    }
    let cancelled = false;
    apiFetch("/api/dm/unread-count")
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d.ok && typeof d.unreadCount === "number") {
          setDmUnread(d.unreadCount);
        }
      })
      .catch(() => {});

    const unsub = subscribeDmEvents({
      onUnread: (d) => setDmUnread(d.unreadCount),
      onMessage: () => {
        apiFetch("/api/dm/unread-count")
          .then((r) => r.json())
          .then((d) => {
            if (!cancelled && d.ok && typeof d.unreadCount === "number") {
              setDmUnread(d.unreadCount);
            }
          })
          .catch(() => {});
      },
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [user, apiFetch, subscribeDmEvents]);

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const [homeActiveSection, setHomeActiveSection] = useState<"hero" | "discover">("hero");

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen, onCloseMobile]);

  useEffect(() => {
    if (location.pathname !== "/") return;
    const updateActiveFromScroll = () => {
      const discoverEl = document.getElementById("discover-games");
      if (!discoverEl) {
        setHomeActiveSection("hero");
        return;
      }
      const rect = discoverEl.getBoundingClientRect();
      setHomeActiveSection(rect.top <= 180 ? "discover" : "hero");
    };
    updateActiveFromScroll();
    window.addEventListener("scroll", updateActiveFromScroll, { passive: true });
    return () => window.removeEventListener("scroll", updateActiveFromScroll);
  }, [location.pathname]);

  const activeId: NavItemId | null =
    location.pathname === "/"
      ? homeActiveSection === "discover"
        ? "discover"
        : "home"
      : location.pathname.startsWith("/friends") || location.pathname.startsWith("/groups")
        ? "community"
        : location.pathname.startsWith("/messages")
          ? "messages"
          : location.pathname.startsWith("/servers")
          ? "servers"
          : location.pathname.startsWith("/voice")
            ? "voice"
            : location.pathname.startsWith("/leaderboard")
              ? "leaderboard"
              : location.pathname.startsWith("/achievements")
                ? "achievements"
                : location.pathname.startsWith("/profile")
                  ? "profile"
                  : location.pathname.startsWith("/settings")
                    ? "settings"
                    : location.pathname.startsWith("/about")
                      ? "about"
                      : null;

  const handleNavClick = (id: NavItemId) => {
    onCloseMobile();
    if (id === "home") {
      if (location.pathname === "/") {
        setHomeActiveSection("hero");
        scrollToHomeSection("hero-section");
      } else {
        navigate("/");
        window.setTimeout(() => scrollToHomeSection("hero-section"), 60);
      }
      return;
    }
    if (id === "discover") {
      if (location.pathname === "/") {
        setHomeActiveSection("discover");
        scrollToHomeSection("discover-games");
      } else {
        navigate("/#discover-games");
      }
      return;
    }
    if (id === "profile") {
      navigate("/profile");
      return;
    }
    if (id === "about") {
      navigate("/about");
      return;
    }
    if (id === "community") {
      navigate("/friends");
      return;
    }
    if (id === "messages") {
      navigate("/messages");
      return;
    }
    if (id === "servers") {
      navigate("/servers");
      return;
    }
    if (id === "voice") {
      navigate("/voice");
      return;
    }
    if (id === "leaderboard") {
      navigate("/leaderboard");
      return;
    }
    if (id === "achievements") {
      navigate("/achievements");
      return;
    }
    if (id === "settings") {
      navigate("/settings");
    }
  };

  const items: Array<{ id: NavItemId; label: string; Icon: typeof Home; badge?: string }> = [
    { id: "home", label: "Home", Icon: Home },
    { id: "discover", label: "Discover Games", Icon: Compass },
    { id: "community", label: "Friends & Community", Icon: Users },
    {
      id: "messages",
      label: "Messages",
      Icon: MessageSquare,
      badge: dmUnread > 0 ? (dmUnread > 99 ? "99+" : String(dmUnread)) : undefined,
    },
    { id: "servers", label: "Servers", Icon: Server },
    { id: "voice", label: "Voice Channels", Icon: Mic },
    { id: "leaderboard", label: "Leaderboard", Icon: Trophy },
    { id: "achievements", label: "Achievements", Icon: Trophy },
    { id: "profile", label: "Profile", Icon: User },
    { id: "about", label: "About", Icon: Info },
    { id: "settings", label: "Settings", Icon: Settings },
  ];

  const renderNavList = (isCollapsed: boolean) => (
    <nav className="flex-1 px-2.5 py-3 space-y-1.5 overflow-y-auto" aria-label="Sidebar navigation">
      {items.map(({ id, label, Icon, badge }) => {
        const isActive = activeId === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => handleNavClick(id)}
            onPointerEnter={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.setProperty("--edge-x", `${e.clientX - r.left}px`);
              e.currentTarget.style.setProperty("--edge-y", `${e.clientY - r.top}px`);
            }}
            onPointerLeave={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.setProperty("--edge-x", `${e.clientX - r.left}px`);
              e.currentTarget.style.setProperty("--edge-y", `${e.clientY - r.top}px`);
            }}
            title={isCollapsed ? label : undefined}
            aria-label={label}
            aria-current={isActive ? "page" : undefined}
            className={`group relative direction-btn w-full flex items-center ${
              isCollapsed ? "justify-center px-0" : "justify-between px-3.5"
            } min-h-[42px] rounded-full text-xs font-semibold border transition-all ${
              isActive
                ? "border-violet-400/75 bg-gradient-to-r from-violet-600/35 via-fuchsia-600/20 to-indigo-600/35 text-violet-800 dark:text-white shadow-[0_0_22px_rgba(139,92,246,0.42)]"
                : "border-transparent text-[var(--muted)] hover:text-[var(--text)] hover:bg-violet-500/10 hover:border-violet-500/30"
            }`}
          >
            <i aria-hidden="true" />
            <span className="relative z-10 flex items-center gap-3 min-w-0">
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? "text-violet-600 dark:text-violet-200 drop-shadow-[0_0_8px_rgba(167,139,250,0.8)]" : ""
                }`}
                aria-hidden="true"
              />
              {!isCollapsed && <span className="truncate">{label}</span>}
            </span>
            {!isCollapsed && badge && (
              <span className="relative z-10 text-[10px] font-mono-tabular px-2 py-0.5 rounded-full border border-violet-500/30 bg-[var(--bg)] dark:bg-[#120d24] text-[var(--muted)] shrink-0">
                {badge}
              </span>
            )}
            {isCollapsed && (
              <span
                role="tooltip"
                className="pointer-events-none absolute left-full ml-2.5 z-50 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-semibold text-[var(--text)] shadow-lg opacity-0 translate-x-1 transition-all duration-150 group-hover:opacity-100 group-hover:translate-x-0"
              >
                {label}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop Sticky Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 sticky top-16 h-[calc(100vh-4rem)] relative overflow-hidden border-r border-[var(--border)] dark:border-violet-500/20 bg-[var(--bg)]/95 dark:bg-gradient-to-b dark:from-[#0a0814] dark:via-[#0d0a1a] dark:to-[#130c28] backdrop-blur-sm transition-[width] duration-200 z-30 ${
          collapsed ? "w-16" : "w-56"
        }`}
      >
        <div
          aria-hidden="true"
          className="hidden dark:block pointer-events-none absolute inset-x-0 bottom-0 h-44 opacity-75"
          style={{
            background:
              "radial-gradient(ellipse 90% 70% at 50% 105%, rgba(139,92,246,0.34), rgba(88,28,135,0.12) 55%, transparent 80%)",
          }}
        />
        <div
          className={`relative z-10 flex items-center ${
            collapsed ? "justify-center" : "justify-between px-3.5"
          } h-12 border-b border-[var(--border)]/70 dark:border-violet-500/15 shrink-0`}
        >
          {!collapsed && (
            <span className="text-[11px] font-mono-tabular uppercase tracking-widest text-[var(--muted)] font-bold">
              Navigation
            </span>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-transparent text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] hover:border-[var(--border)] transition"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {renderNavList(collapsed)}
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation drawer"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-[var(--bg)] dark:bg-gradient-to-b dark:from-[#0a0814] dark:via-[#0d0a1a] dark:to-[#130c28] border-r border-[var(--border)] dark:border-violet-500/25 flex flex-col shadow-2xl">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--border)] dark:border-violet-500/20">
              <span className="font-mono-tabular text-xs font-bold uppercase tracking-widest text-violet-500">
                RAGNAROK MENU
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderNavList(false)}
          </aside>
        </div>
      )}
    </>
  );
}
