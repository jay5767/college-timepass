import { useEffect, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  HelpCircle,
  Lightbulb,
  ListChecks,
  MessageCircleQuestion,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import type { HowToPlayInfo } from "@ctp/shared";
import { getGameHelp } from "../data/gameHelp";

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
  gameName: string;
  gameId?: string;
  info: HowToPlayInfo;
}

type HelpTab = "overview" | "howto" | "rules" | "multiplayer" | "tips" | "faqs";

const HELP_TABS: Array<{ id: HelpTab; label: string; Icon: typeof BookOpen }> = [
  { id: "overview", label: "Overview", Icon: BookOpen },
  { id: "howto", label: "How to Play", Icon: ListChecks },
  { id: "rules", label: "Rules & Scoring", Icon: ShieldCheck },
  { id: "multiplayer", label: "Multiplayer", Icon: Users },
  { id: "tips", label: "Tips", Icon: Lightbulb },
  { id: "faqs", label: "FAQs", Icon: MessageCircleQuestion },
];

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

export function HowToPlayModal({
  open,
  onClose,
  gameName,
  gameId,
  info,
}: HowToPlayModalProps) {
  const [activeTab, setActiveTab] = useState<HelpTab>("overview");
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const help = getGameHelp(gameName, gameId);

  useEffect(() => {
    if (!open) return;
    setActiveTab("overview");
    setOpenFaqIdx(0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="howto-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--border)] bg-[var(--surface)]/60">
          <div className="space-y-1.5 min-w-0">
            <span className="fx-microchip inline-block !text-[11px] !py-1 !px-2.5 rounded-md">
              GAME HELP GUIDE
            </span>
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-violet-500 shrink-0" aria-hidden="true" />
              <h2 id="howto-title" className="text-lg sm:text-xl font-bold tracking-tight truncate">
                {gameName}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Help"
            className="btn fx-50 !min-h-[44px] !min-w-[44px] !p-0 !rounded-xl !border-[var(--border)] hover:!border-[var(--bink)] shrink-0"
          >
            <span className="btn-label">
              <X className="w-4 h-4" />
            </span>
          </button>
        </div>

        {/* Section Navigation Tabs (when full Help entry exists) */}
        {help && (
          <div
            role="tablist"
            aria-label="Help sections"
            className="flex items-center gap-1.5 px-5 py-2.5 border-b border-[var(--border)] overflow-x-auto bg-[var(--bg)] shrink-0"
          >
            {HELP_TABS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-mono-tabular font-semibold whitespace-nowrap border transition-colors ${
                    active
                      ? "bg-[var(--text)] text-[var(--bg)] border-[var(--text)]"
                      : "bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)] hover:border-[var(--border-hover)]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 text-sm">
          {!help ? (
            <>
              <p className="text-[var(--muted)] leading-relaxed">
                <HoverWords text={info.summary} />
              </p>
              <ol className="space-y-3">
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
            </>
          ) : (
            <>
              {activeTab === "overview" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-1.5">
                    <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-violet-600 dark:text-violet-400 font-bold">
                      What It Is
                    </div>
                    <p className="leading-relaxed">
                      <HoverWords text={help.overview.what} />
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-1.5">
                    <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-emerald-700 dark:text-emerald-400 font-bold">
                      Main Objective
                    </div>
                    <p className="leading-relaxed">
                      <HoverWords text={help.overview.objective} />
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-1.5">
                    <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-sky-700 dark:text-sky-400 font-bold">
                      How It Works
                    </div>
                    <p className="leading-relaxed text-[var(--muted)]">
                      <HoverWords text={help.overview.howItWorks} />
                    </p>
                  </div>
                </div>
              )}

              {activeTab === "howto" && (
                <ol className="space-y-3">
                  {help.howToPlay.map((step, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
                    >
                      <span className="font-mono-tabular text-xs font-bold w-6 h-6 rounded-full border border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0 mt-0.5">
                        {i + 1}
                      </span>
                      <span className="leading-relaxed">
                        <HoverWords text={step} />
                      </span>
                    </li>
                  ))}
                </ol>
              )}

              {activeTab === "rules" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
                    <h3 className="text-xs font-mono-tabular uppercase tracking-wider font-bold text-violet-600 dark:text-violet-400">
                      Core Rules
                    </h3>
                    <ul className="space-y-2 list-disc pl-5">
                      {help.rulesAndScoring.rules.map((r, i) => (
                        <li key={i} className="leading-relaxed">
                          <HoverWords text={r} />
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
                    <h3 className="text-xs font-mono-tabular uppercase tracking-wider font-bold text-amber-700 dark:text-amber-400">
                      Scoring System
                    </h3>
                    <ul className="space-y-2 list-disc pl-5">
                      {help.rulesAndScoring.scoring.map((s, i) => (
                        <li key={i} className="leading-relaxed">
                          <HoverWords text={s} />
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-1.5">
                    <h3 className="text-xs font-mono-tabular uppercase tracking-wider font-bold text-emerald-700 dark:text-emerald-400">
                      Winning Condition
                    </h3>
                    <p className="leading-relaxed">
                      <HoverWords text={help.rulesAndScoring.winning} />
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
                    <h3 className="text-xs font-mono-tabular uppercase tracking-wider font-bold text-sky-700 dark:text-sky-400">
                      Special Mechanics & Penalties
                    </h3>
                    <ul className="space-y-2 list-disc pl-5 text-[var(--muted)]">
                      {help.rulesAndScoring.mechanics.map((m, i) => (
                        <li key={i} className="leading-relaxed">
                          <HoverWords text={m} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {activeTab === "multiplayer" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-1.5">
                    <div className="text-[11px] font-mono-tabular uppercase tracking-wider font-bold text-violet-600 dark:text-violet-400">
                      Player Modes
                    </div>
                    <p className="leading-relaxed">
                      <HoverWords text={help.multiplayer.modes} />
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-1.5">
                    <div className="text-[11px] font-mono-tabular uppercase tracking-wider font-bold text-emerald-700 dark:text-emerald-400">
                      Invite & Join
                    </div>
                    <p className="leading-relaxed">
                      <HoverWords text={help.multiplayer.inviteJoin} />
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-1.5">
                    <div className="text-[11px] font-mono-tabular uppercase tracking-wider font-bold text-sky-700 dark:text-sky-400">
                      Room Settings
                    </div>
                    <p className="leading-relaxed">
                      <HoverWords text={help.multiplayer.roomFlow} />
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-1.5">
                    <div className="text-[11px] font-mono-tabular uppercase tracking-wider font-bold text-amber-700 dark:text-amber-400">
                      Gameplay Flow
                    </div>
                    <p className="leading-relaxed">
                      <HoverWords text={help.multiplayer.syncType} />
                    </p>
                  </div>
                </div>
              )}

              {activeTab === "tips" && (
                <ul className="space-y-2.5">
                  {help.tips.map((tip, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
                    >
                      <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="leading-relaxed">
                        <HoverWords text={tip} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {activeTab === "faqs" && (
                <div className="space-y-2.5">
                  {help.faqs.map((faq, i) => {
                    const isOpen = openFaqIdx === i;
                    return (
                      <div
                        key={i}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFaqIdx(isOpen ? null : i)}
                          aria-expanded={isOpen}
                          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left font-semibold hover:bg-[var(--bg)]/50 transition-colors"
                        >
                          <span>{faq.q}</span>
                          <ChevronDown
                            className={`w-4 h-4 shrink-0 text-[var(--muted)] transition-transform duration-200 ${
                              isOpen ? "rotate-180" : ""
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                        {isOpen && (
                          <div className="px-4 pb-3.5 pt-1 text-[var(--muted)] leading-relaxed border-t border-[var(--border)]/60">
                            <HoverWords text={faq.a} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border)] bg-[var(--surface)]/60 flex items-center justify-between gap-3">
          <span className="text-xs font-mono-tabular text-[var(--muted)]">
            Match stays live in the background
          </span>
          <button
            type="button"
            onClick={onClose}
            className="btn fx-26 !min-h-[42px] !px-5 !py-2 !rounded-xl"
          >
            <span className="btn-label">Back to Game</span>
          </button>
        </div>
      </div>
    </div>
  );
}
