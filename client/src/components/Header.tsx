import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Gamepad2, RotateCcw, Download } from "lucide-react";
import { SITE_CONFIG } from "@ctp/shared";
import { useTheme } from "../context/ThemeContext";
import { getLastActiveRoomCode, useSocket } from "../context/SocketContext";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/ProfilePage";
import { isStandaloneApp } from "../utils/haptics";
import { SoundToggle } from "./SoundToggle";

export function Header() {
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
    <header className="border-b border-[var(--border)] bg-[var(--bg)]">
      <div className="ctp-container h-16 flex items-center justify-between gap-2">
        <Link
          to="/"
          className="flex items-center gap-2.5 font-bold text-sm sm:text-base tracking-tight min-w-0 min-h-[44px]"
        >
          <span className="w-9 h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center overflow-hidden shrink-0">
            {!logoFailed ? (
              <img
                src="/logo.jpg"
                alt={`${SITE_CONFIG.name} logo`}
                onError={() => setLogoFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <Gamepad2 className="w-4 h-4" />
            )}
          </span>
          <span className="truncate">{SITE_CONFIG.name}</span>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {rejoinCode && !isAlreadyInRoomRoute && (
            <Link
              to={`/r/${rejoinCode}`}
              data-testid="header-rejoin-btn"
              className="min-h-[40px] px-3 rounded-xl text-xs sm:text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Rejoin {rejoinCode}</span>
            </Link>
          )}
          {!isStandaloneApp() && (
            <Link
              to="/about#get-app"
              className="min-h-[40px] px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold border border-sky-500/40 bg-sky-500/10 text-sky-500 hover:bg-sky-500/20 inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Get App</span>
            </Link>
          )}
          <Link
            to="/about"
            className={`min-h-[44px] px-3 rounded-xl text-sm font-medium border inline-flex items-center transition-colors ${
              location.pathname === "/about"
                ? "border-[var(--text)] bg-[var(--surface)]"
                : "border-transparent hover:border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
            }`}
          >
            About
          </Link>
          <SoundToggle />
          <label
            className="switch sw-7"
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
              className="ctp-btn-secondary min-h-[44px] px-2.5 inline-flex items-center gap-2 text-xs font-bold"
            >
              <PixelAvatarBadge avatarKey={user.avatarKey} size={24} />
              <span className="hidden sm:inline max-w-[96px] truncate">{user.displayName}</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={openLoginModal}
              className="ctp-btn-primary min-h-[44px] px-3 text-xs sm:text-sm font-bold"
            >
              Sign in
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
