import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Moon, Sun, Gamepad2 } from "lucide-react";
import { SITE_CONFIG } from "@ctp/shared";
import { useTheme } from "../context/ThemeContext";
import { SoundToggle } from "./SoundToggle";

export function Header() {
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [logoFailed, setLogoFailed] = useState(false);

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
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            title={`Theme: ${theme === "light" ? "Light" : "Dark"}`}
            className="ctp-btn-secondary min-h-[44px] min-w-[44px] p-0"
          >
            {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </nav>
      </div>
    </header>
  );
}
