import { Link } from "react-router-dom";
import { PUBLIC_GAME_CATALOG, SITE_CONFIG } from "@ctp/shared";

export function Footer() {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--bg)] mt-auto">
      <div className="ctp-container py-5 space-y-3 text-sm text-[var(--muted)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span>{SITE_CONFIG.footerCredit}</span>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/" className="hover:text-[var(--text)] underline-offset-4 hover:underline">
              Home
            </Link>
            <Link to="/about" className="hover:text-[var(--text)] underline-offset-4 hover:underline">
              About
            </Link>
            <Link to="/privacy" className="hover:text-[var(--text)] underline-offset-4 hover:underline">
              Privacy
            </Link>
            <Link to="/terms" className="hover:text-[var(--text)] underline-offset-4 hover:underline">
              Terms
            </Link>
          </div>
        </div>
        <nav
          aria-label="Public game guides"
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-3 border-t border-[var(--border)] text-xs"
        >
          {PUBLIC_GAME_CATALOG.map((g) => (
            <Link
              key={g.id}
              to={`/games/${g.id}`}
              className="hover:text-[var(--text)] underline-offset-4 hover:underline"
            >
              {g.name}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
