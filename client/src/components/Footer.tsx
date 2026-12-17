import { Link } from "react-router-dom";
import { SITE_CONFIG } from "@ctp/shared";

export function Footer() {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--bg)] mt-auto">
      <div className="ctp-container py-5 flex flex-wrap items-center justify-between gap-4 text-sm text-[var(--muted)]">
        <span>{SITE_CONFIG.footerCredit}</span>
        <div className="flex items-center gap-5">
          <Link to="/" className="hover:text-[var(--text)] underline-offset-4 hover:underline">
            Home
          </Link>
          <Link to="/about" className="hover:text-[var(--text)] underline-offset-4 hover:underline">
            About
          </Link>
        </div>
      </div>
    </footer>
  );
}
