import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Gamepad2, RotateCcw, Download, Menu } from "lucide-react";
import { SITE_CONFIG } from "@ctp/shared";
import { useTheme } from "../context/ThemeContext";
import { getLastActiveRoomCode, useSocket } from "../context/SocketContext";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { isStandaloneApp } from "../utils/haptics";
import { NotificationBell } from "./NotificationBell";
import { SoundToggle } from "./SoundToggle";

export function Header({ onOpenSidebar }: { onOpenSidebar?: () => void }) {
  const { theme, toggleTheme } = useTheme();
  const { room } = useSocket();
  const { user, openLoginModal } = useAuth();
  const location = useLocation();
  const [logoFailed, setLogoFailed] = useState(false);

  const rejoinCode = room?.code ?? getLastActiveRoomCode();
  const isAlreadyInRoomRoute = rejoinCode
    ? location.pathname.toUpperCase() === `/R/${rejoinCode}`
    : false;

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] dark:border-violet-500/20 bg-[var(--bg)]/95 dark:bg-[#090712]/95 backdrop-blur-md dark:shadow-[0_4px_24px_rgba(139,92,246,0.08)]">
      <div className="ctp-container !px-3 sm:!px-6 h-16 flex items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {onOpenSidebar && (
            <button
              type="button"
              onClick={onOpenSidebar}
              aria-label="Open navigation menu"
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--border-hover)] transition shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          <Link
            to="/"
            className="flex items-center gap-1.5 sm:gap-2.5 font-bold text-xs sm:text-base tracking-tight shrink-0 min-h-[44px]"
          >
          <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl border border-[var(--border)] dark:border-violet-500/35 bg-[var(--surface)] dark:bg-[#120d22] flex items-center justify-center overflow-hidden shrink-0 dark:shadow-[0_0_12px_rgba(139,92,246,0.22)]">
            {!logoFailed ? (
              <img
                src="/logo-96.webp"
                alt=""
                aria-hidden="true"
                width={36}
                height={36}
                decoding="async"
                onError={() => setLogoFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Gamepad2 className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
          <span
            className="fx-decoder shrink-0 text-[11px] sm:text-base !px-0.5 sm:!px-1"
            role="img"
            aria-label={SITE_CONFIG.name}
          />
          </Link>
        </div>

        <nav className="flex items-center gap-1 sm:gap-2 min-w-0" aria-label="Primary navigation">
          {rejoinCode && !isAlreadyInRoomRoute && (
            <Link
              to={`/r/${rejoinCode}`}
              data-testid="header-rejoin-btn"
              className="btn fx-50 !min-h-[40px] sm:!min-h-[44px] !px-2 sm:!px-3 !py-1.5 !rounded-xl !text-[11px] sm:!text-sm !normal-case !tracking-normal font-bold [--bink:#047857] dark:[--bink:#34d399] [--bsurf:#ffffff] dark:[--bsurf:#0a0a0a]"
            >
              <span className="btn-label">
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Rejoin {rejoinCode}</span>
                <span className="sm:hidden">{rejoinCode}</span>
              </span>
            </Link>
          )}
          {!isStandaloneApp() && (
            <Link
              to="/about#get-app"
              aria-label="Get App"
              className="btn fx-50 !min-h-[40px] sm:!min-h-[44px] !px-2 sm:!px-3.5 !py-1.5 !rounded-full !text-xs sm:!text-sm !normal-case !tracking-normal font-semibold dark:!border-violet-400/35 dark:bg-violet-950/35 [--bink:#0369a1] dark:[--bink:#a78bfa] [--bsurf:#ffffff] dark:[--bsurf:#090712]"
            >
              <span className="btn-label">
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Get App</span>
              </span>
            </Link>
          )}
          <Link
            to="/about"
            className={`btn fx-50 !min-h-[40px] sm:!min-h-[44px] !px-2 sm:!px-3 !py-2 !rounded-xl !text-xs sm:!text-sm !normal-case !tracking-normal font-medium ${
              location.pathname === "/about"
                ? "!border-[var(--bink)] bg-[var(--surface)]"
                : "!border-transparent !text-[var(--muted)] hover:!border-[var(--bink)]"
            }`}
          >
            <span className="btn-label">About</span>
          </Link>
          <SoundToggle />
          <NotificationBell />
          <label
            className="switch sw-7 scale-90 sm:scale-100 origin-center"
            title={`Theme: ${theme === "light" ? "Light" : "Dark"}`}
          >
            <input
              type="checkbox"
              checked={theme === "dark"}
              onChange={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            />
            <span className="track">
              <span className="thumb" />
            </span>
          </label>
          {user ? (
            <Link
              to="/profile"
              className="btn fx-50 !min-h-[40px] sm:!min-h-[44px] !px-2 sm:!px-3 !py-1.5 !rounded-full !border-[var(--border)] dark:!border-violet-400/35 dark:bg-[#130e24] hover:!border-[var(--bink)] !text-xs !normal-case !tracking-normal font-bold"
            >
              <span className="btn-label">
                <PixelAvatarBadge avatarKey={user.avatarKey} size={24} />
                <span className="hidden sm:inline max-w-[96px] truncate">{user.displayName}</span>
              </span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={openLoginModal}
              className="btn fx-50 !min-h-[40px] sm:!min-h-[44px] !px-2.5 sm:!px-3.5 !py-2 !rounded-xl !text-xs sm:!text-sm !normal-case !tracking-normal font-bold"
            >
              <span className="btn-label">Sign in</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
