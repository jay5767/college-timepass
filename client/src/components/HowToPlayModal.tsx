import { useEffect } from "react";
import { HelpCircle, X } from "lucide-react";
import type { HowToPlayInfo } from "@ctp/shared";

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
  gameName: string;
  info: HowToPlayInfo;
}

export function HoverWords({ text }: { text: string }) {
  const tokens = text.split(/(\s+)/);
  return (
    <>
      {tokens.map((token, i) =>
        /^\s+$/.test(token) ? (
          token
        ) : (
          <span key={i} className="word">
            {token}
          </span>
        )
      )}
    </>
  );
}

export function HowToPlayModal({ open, onClose, gameName, info }: HowToPlayModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="howto-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 shrink-0" />
            <h3 id="howto-title" className="text-xl font-semibold tracking-tight">
              How to Play: {gameName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close How to Play"
            className="ctp-btn-secondary min-h-[44px] min-w-[44px] p-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[var(--muted)]">
          <HoverWords text={info.summary} />
        </p>

        <ol className="space-y-3 text-sm">
          {info.steps.map((step, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="font-mono-tabular text-xs font-semibold w-6 h-6 rounded-full border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center shrink-0 mt-0.5">
                {i + 1}
              </span>
              <span className="leading-relaxed">
                <HoverWords text={step} />
              </span>
            </li>
          ))}
        </ol>

        <div className="pt-2 flex justify-end">
          <button type="button" onClick={onClose} className="ctp-btn-primary">
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
