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
          <span className="fx-eclipse truncate">{SITE_CONFIG.name}</span>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {rejoinCode && !isAlreadyInRoomRoute && (
            <Link
              to={`/r/${rejoinCode}`}
              data-testid="header-rejoin-btn"
              style={{ ["--bink" as string]: "#10b981", ["--bsurf" as string]: "#ffffff" }}
              className="btn fx-50 !min-h-[40px] !px-3 !py-1.5 !rounded-xl !text-xs sm:!text-sm !normal-case !tracking-normal font-bold"
            >
              <span className="btn-label">
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Rejoin {rejoinCode}</span>
              </span>
            </Link>
          )}
          {!isStandaloneApp() && (
            <Link
              to="/about#get-app"
              style={{ ["--bink" as string]: "#0ea5e9", ["--bsurf" as string]: "#ffffff" }}
              className="btn fx-50 !min-h-[40px] !px-2.5 sm:!px-3 !py-1.5 !rounded-xl !text-xs sm:!text-sm !normal-case !tracking-normal font-semibold"
            >
              <span className="btn-label">
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Get App</span>
              </span>
            </Link>
          )}
          <Link
            to="/about"
            className={`btn fx-50 !min-h-[44px] !px-3 !py-2 !rounded-xl !text-sm !normal-case !tracking-normal font-medium ${
              location.pathname === "/about"
                ? "!border-[var(--bink)] bg-[var(--surface)]"
                : "!border-transparent !text-[var(--muted)] hover:!border-[var(--bink)]"
            }`}
          >
            <span className="btn-label">About</span>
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
              className="btn fx-50 !min-h-[44px] !px-2.5 !py-1.5 !rounded-xl !border-[var(--border)] hover:!border-[var(--bink)] !text-xs !normal-case !tracking-normal font-bold"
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
              className="btn fx-50 !min-h-[44px] !px-3.5 !py-2 !rounded-xl !text-xs sm:!text-sm !normal-case !tracking-normal font-bold"
            >
              <span className="btn-label">Sign in</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
