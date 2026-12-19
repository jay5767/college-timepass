import { motion } from "framer-motion";
import { TwemojiText } from "./TwemojiText";

export function ImposterCardArt() {
  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-indigo-500/25 bg-gradient-to-br from-indigo-500/15 via-violet-500/10 to-rose-500/15 flex items-center justify-center">
      <svg viewBox="0 0 240 110" className="w-full h-full" aria-hidden="true">
        {/* Sweeping spotlight beam */}
        <motion.polygon
          points="120,8 55,105 185,105"
          fill="rgba(99, 102, 241, 0.14)"
          animate={{ opacity: [0.35, 0.75, 0.35] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        />
        {/* Three suspects silhouettes */}
        <g transform="translate(46, 36)">
          <circle cx="18" cy="14" r="10" fill="#6366f1" opacity="0.7" />
          <path d="M4,46 C4,32 32,32 32,46" fill="#6366f1" opacity="0.55" />
        </g>
        <g transform="translate(158, 36)">
          <circle cx="18" cy="14" r="10" fill="#8b5cf6" opacity="0.7" />
          <path d="M4,46 C4,32 32,32 32,46" fill="#8b5cf6" opacity="0.55" />
        </g>
        {/* Center masked imposter */}
        <g transform="translate(100, 26)">
          <motion.g
            animate={{ y: [0, -3, 0] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
          >
            <circle cx="20" cy="16" r="13" fill="#f43f5e" />
            <rect x="9" y="11" width="22" height="8" rx="4" fill="#111111" />
            <circle cx="15" cy="15" r="2" fill="#ffffff" />
            <circle cx="25" cy="15" r="2" fill="#ffffff" />
            <path d="M4,54 C4,36 36,36 36,54" fill="#f43f5e" opacity="0.9" />
          </motion.g>
        </g>
        {/* Magnifying glass */}
        <motion.g
          animate={{ x: [-12, 14, -12], y: [2, -4, 2] }}
          transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
        >
          <circle
            cx="132"
            cy="52"
            r="15"
            fill="rgba(255,255,255,0.12)"
            stroke="#fbbf24"
            strokeWidth="3"
          />
          <line x1="143" y1="63" x2="155" y2="75" stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" />
        </motion.g>
      </svg>
    </div>
  );
}

export function WordChainCardArt() {
  const letters = [
    { ch: "W", color: "#10b981", delay: 0 },
    { ch: "O", color: "#06b6d4", delay: 0.2 },
    { ch: "R", color: "#f59e0b", delay: 0.4 },
    { ch: "D", color: "#ec4899", delay: 0.6 },
  ];

  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-emerald-500/25 bg-gradient-to-br from-emerald-500/15 via-cyan-500/10 to-amber-500/15 flex items-center justify-center px-3">
      <div className="flex items-center gap-1.5">
        {letters.map((item, idx) => (
          <div key={item.ch} className="flex items-center gap-1.5">
            <motion.div
              animate={{ y: [0, -5, 0] }}
              transition={{
                duration: 2,
                delay: item.delay,
                repeat: Infinity,
                ease: "easeInOut",
              }}
              style={{ borderColor: item.color }}
              className="w-11 h-12 rounded-xl border-2 bg-[var(--bg)] flex items-center justify-center font-mono-tabular text-xl font-bold"
            >
              <span style={{ color: item.color }}>{item.ch}</span>
            </motion.div>
            {idx < letters.length - 1 && (
              <motion.span
                animate={{ opacity: [0.35, 1, 0.35] }}
                transition={{ duration: 1.4, delay: item.delay, repeat: Infinity }}
                className="font-mono-tabular text-xs font-bold text-[var(--muted)]"
              >
                →
              </motion.span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ImposterRoleArt({ isImposter }: { isImposter: boolean }) {
  if (isImposter) {
    return (
      <motion.svg
        viewBox="0 0 96 72"
        className="w-24 h-16"
        animate={{ scale: [1, 1.05, 1] }}
        transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
        aria-hidden="true"
      >
        <circle cx="48" cy="36" r="30" fill="rgba(244, 63, 94, 0.16)" stroke="#f43f5e" strokeWidth="2" />
        <path
          d="M24,33 C24,25 72,25 72,33 C72,44 60,47 52,41 L48,38 L44,41 C36,47 24,44 24,33 Z"
          fill="#f43f5e"
        />
        <circle cx="37" cy="34" r="3.5" fill="#ffffff" />
        <circle cx="59" cy="34" r="3.5" fill="#ffffff" />
      </motion.svg>
    );
  }

  return (
    <motion.svg
      viewBox="0 0 96 72"
      className="w-24 h-16"
      animate={{ y: [0, -3, 0] }}
      transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
      aria-hidden="true"
    >
      <circle cx="48" cy="36" r="30" fill="rgba(16, 185, 129, 0.16)" stroke="#10b981" strokeWidth="2" />
      <circle cx="38" cy="36" r="9" fill="none" stroke="#10b981" strokeWidth="3.5" />
      <path d="M47,36 L68,36 M60,36 L60,43 M66,36 L66,41" stroke="#10b981" strokeWidth="3.5" strokeLinecap="round" />
    </motion.svg>
  );
}

export function WordChainReactorArt({ letter }: { letter: string }) {
  return (
    <div className="relative w-32 h-32 flex items-center justify-center shrink-0">
      <motion.svg
        viewBox="0 0 120 120"
        className="absolute inset-0 w-full h-full"
        animate={{ rotate: 360 }}
        transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
        aria-hidden="true"
      >
        <circle
          cx="60"
          cy="60"
          r="54"
          fill="none"
          stroke="#10b981"
          strokeWidth="2.5"
          strokeDasharray="10 8"
          opacity="0.7"
        />
      </motion.svg>
      <motion.svg
        viewBox="0 0 120 120"
        className="absolute inset-0 w-full h-full"
        animate={{ rotate: -360 }}
        transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
        aria-hidden="true"
      >
        <circle
          cx="60"
          cy="60"
          r="43"
          fill="none"
          stroke="#f59e0b"
          strokeWidth="2"
          strokeDasharray="6 10"
          opacity="0.8"
        />
      </motion.svg>
      <div className="relative z-10 w-20 h-20 rounded-2xl border-2 border-emerald-500 bg-[var(--bg)] flex flex-col items-center justify-center">
        <span className="text-[10px] uppercase tracking-widest text-emerald-500 font-bold">
          Start
        </span>
        <span
          data-testid="wordchain-start-letter"
          className="font-mono-tabular text-4xl font-bold leading-none mt-0.5"
        >
          {letter}
        </span>
      </div>
    </div>
  );
}

export function StopwatchCardArt() {
  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-sky-500/25 bg-gradient-to-br from-sky-500/15 via-cyan-500/10 to-amber-500/15 flex items-center justify-center">
      <svg viewBox="0 0 240 110" className="w-full h-full" aria-hidden="true">
        {/* Top crown plunger */}
        <rect x="112" y="10" width="16" height="8" rx="3" fill="#0ea5e9" />
        <line x1="120" y1="18" x2="120" y2="25" stroke="#0ea5e9" strokeWidth="4" />
        {/* Pulsing chrono rings strictly centered at (120, 60) */}
        <circle cx="120" cy="60" r="35" fill="rgba(14, 165, 233, 0.1)" stroke="#0ea5e9" strokeWidth="2.5">
          <animate attributeName="r" values="34;36.5;34" dur="2.2s" repeatCount="indefinite" />
        </circle>
        <circle
          cx="120"
          cy="60"
          r="27"
          fill="none"
          stroke="#f59e0b"
          strokeWidth="1.5"
          strokeDasharray="5 5"
          opacity="0.7"
        />
        {/* Sweeping hand pivoted cleanly around SVG viewBox center (120, 60) */}
        <g>
          <animateTransform
            attributeName="transform"
            type="rotate"
            from="0 120 60"
            to="360 120 60"
            dur="4s"
            repeatCount="indefinite"
          />
          <line x1="120" y1="60" x2="120" y2="33" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
          <circle cx="120" cy="33" r="3.5" fill="#f59e0b" />
        </g>
        <circle cx="120" cy="60" r="4.5" fill="#0ea5e9" />
        {/* Floating masked badge */}
        <g transform="translate(166, 44)">
          <rect x="0" y="0" width="54" height="26" rx="8" fill="#0284c7" opacity="0.9" />
          <text
            x="27"
            y="17"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="11"
            fontWeight="700"
            fontFamily="monospace"
          >
            ••.••
          </text>
        </g>
      </svg>
    </div>
  );
}

export function TriviaCardArt() {
  const tiles = [
    { label: "A", color: "#8b5cf6", y: -2 },
    { label: "B", color: "#0ea5e9", y: 2 },
    { label: "C", color: "#f59e0b", y: -2 },
    { label: "D", color: "#f43f5e", y: 2 },
  ];
  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-violet-500/25 bg-gradient-to-br from-violet-500/15 via-fuchsia-500/10 to-amber-500/15 flex items-center justify-center px-4">
      <div className="grid grid-cols-2 gap-2 w-40">
        {tiles.map((t, idx) => (
          <motion.div
            key={t.label}
            animate={{ y: [0, t.y, 0] }}
            transition={{ duration: 2.2, delay: idx * 0.25, repeat: Infinity, ease: "easeInOut" }}
            style={{ borderColor: t.color }}
            className="h-10 rounded-lg border-2 bg-[var(--bg)]/90 flex items-center gap-2 px-2.5 shadow-sm"
          >
            <span
              style={{ backgroundColor: t.color }}
              className="w-5 h-5 rounded text-[11px] font-mono-tabular font-black text-white flex items-center justify-center shrink-0"
            >
              {t.label}
            </span>
            <span className="h-1.5 w-full rounded-full bg-[var(--border)]" />
          </motion.div>
        ))}
      </div>
    </div>
  );
}

export function GuessLogoCardArt() {
  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-amber-500/25 bg-gradient-to-br from-amber-500/15 via-orange-500/10 to-rose-500/15 flex items-center justify-center px-4">
      <div className="flex items-center gap-3">
        <motion.div
          animate={{ filter: ["blur(4px)", "blur(0px)", "blur(4px)"] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
          className="w-16 h-16 rounded-2xl border-2 border-amber-500/45 bg-white flex items-center justify-center shadow-sm"
        >
          <svg viewBox="0 0 24 24" className="w-10 h-10" aria-hidden="true">
            <path
              d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z"
              fill="#f59e0b"
            />
          </svg>
        </motion.div>
        <div className="space-y-1.5 w-24">
          <div className="h-2.5 w-20 rounded-full bg-amber-500/50" />
          <div className="h-2 w-14 rounded-full bg-[var(--border)]" />
          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-amber-500/35 bg-[var(--bg)] text-[10px] font-mono-tabular font-bold text-amber-600 dark:text-amber-400">
            ? BRAND
          </div>
        </div>
      </div>
    </div>
  );
}

export function EmojiDecoderCardArt() {
  const tiles = [
    { ch: "🦁", delay: 0 },
    { ch: "👑", delay: 0.25 },
  ];
  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-fuchsia-500/25 bg-gradient-to-br from-fuchsia-500/15 via-pink-500/10 to-amber-500/15 flex items-center justify-center px-4">
      <div className="flex items-center gap-2.5">
        {tiles.map((t) => (
          <motion.div
            key={t.ch}
            animate={{ y: [0, -5, 0], rotate: [0, 4, -4, 0] }}
            transition={{ duration: 2.6, delay: t.delay, repeat: Infinity, ease: "easeInOut" }}
            className="w-14 h-14 rounded-2xl border-2 border-fuchsia-500/40 bg-[var(--bg)] flex items-center justify-center shadow-sm"
          >
            <TwemojiText text={t.ch} imgClassName="w-8 h-8" />
          </motion.div>
        ))}
        <span className="font-mono-tabular text-xs font-bold text-[var(--muted)]">→</span>
        <div className="px-2.5 py-1.5 rounded-xl border border-fuchsia-500/35 bg-[var(--bg)] font-mono-tabular text-[11px] font-bold text-fuchsia-600 dark:text-fuchsia-400">
          _ _ _ _
        </div>
      </div>
    </div>
  );
}

export function FlagFrenzyCardArt() {
  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-teal-500/25 bg-gradient-to-br from-teal-500/15 via-cyan-500/10 to-emerald-500/15 flex items-center justify-center px-4">
      <div className="flex items-center gap-3">
        <motion.div
          animate={{ rotate: [-2, 2, -2], y: [0, -3, 0] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          className="w-20 h-14 rounded-xl border-2 border-teal-500/45 overflow-hidden shadow-sm flex flex-col"
        >
          <span className="flex-1 bg-amber-500" />
          <span className="flex-1 bg-white flex items-center justify-center">
            <span className="w-2.5 h-2.5 rounded-full border border-indigo-700" />
          </span>
          <span className="flex-1 bg-emerald-600" />
        </motion.div>
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-amber-500/40 bg-[var(--bg)] text-[11px] font-mono-tabular font-bold text-amber-600 dark:text-amber-400">
            ×3 STREAK
          </div>
          <div className="h-2 w-16 rounded-full bg-teal-500/40" />
        </div>
      </div>
    </div>
  );
}

export function SpotDifferenceCardArt() {
  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-rose-500/25 bg-gradient-to-br from-rose-500/15 via-amber-500/10 to-sky-500/15 flex items-center justify-center px-4">
      <div className="flex items-center gap-2.5">
        <div className="w-16 h-16 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2 grid grid-cols-2 gap-1.5 shadow-sm">
          <div className="rounded bg-sky-500/25 flex items-center justify-center">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          </div>
          <div className="rounded bg-emerald-500/25 flex items-center justify-center">
            <span className="w-2.5 h-2.5 rotate-45 bg-emerald-500" />
          </div>
          <div className="rounded bg-slate-500/20" />
          <div className="rounded bg-rose-500/20 flex items-center justify-center">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
          </div>
        </div>
        <div className="relative w-16 h-16 rounded-xl border border-rose-500/40 bg-[var(--bg)] p-2 grid grid-cols-2 gap-1.5 shadow-sm">
          <div className="rounded bg-sky-500/25 flex items-center justify-center">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          </div>
          <div className="rounded bg-emerald-500/25 flex items-center justify-center">
            <span className="w-2.5 h-2.5 rotate-45 bg-violet-500" />
          </div>
          <div className="rounded bg-slate-500/20" />
          <div className="rounded border border-dashed border-rose-500/50" />
          <motion.span
            animate={{ scale: [0.9, 1.12, 0.9], opacity: [0.65, 1, 0.65] }}
            transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full border-2 border-rose-500 bg-rose-500/15 flex items-center justify-center text-[10px] font-bold text-rose-600 dark:text-rose-400"
          >
            ✓
          </motion.span>
        </div>
      </div>
    </div>
  );
}

export function HigherLowerCardArt() {
  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-orange-500/25 bg-gradient-to-br from-orange-500/15 via-amber-500/10 to-rose-500/15 flex items-center justify-center px-4">
      <div className="flex items-center gap-3">
        <div className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-center shadow-sm">
          <div className="text-[10px] text-[var(--muted)] uppercase font-mono-tabular">Stat A</div>
          <div className="text-sm font-bold font-mono-tabular">8,849m</div>
        </div>
        <div className="flex flex-col gap-1">
          <motion.div
            animate={{ y: [0, -3, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            className="px-2.5 py-0.5 rounded-md border border-emerald-500/45 bg-emerald-500/15 text-[10px] font-bold text-emerald-600 dark:text-emerald-400"
          >
            ▲ HIGHER
          </motion.div>
          <motion.div
            animate={{ y: [0, 3, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
            className="px-2.5 py-0.5 rounded-md border border-rose-500/45 bg-rose-500/15 text-[10px] font-bold text-rose-600 dark:text-rose-400"
          >
            ▼ LOWER
          </motion.div>
        </div>
        <div className="px-3 py-2 rounded-xl border border-orange-500/40 bg-[var(--bg)] text-center shadow-sm">
          <div className="text-[10px] text-[var(--muted)] uppercase font-mono-tabular">Stat B</div>
          <div className="text-sm font-bold font-mono-tabular text-orange-600 dark:text-orange-400">???</div>
        </div>
      </div>
    </div>
  );
}

export function BusinessCitiesCardArt() {
  const miniTiles = [
    { label: "$450", color: "#ef4444" },
    { label: "$350", color: "#8b5cf6" },
    { label: "$250", color: "#14b8a6" },
    { label: "$100", color: "#22c55e" },
  ];
  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-sky-500/25 bg-gradient-to-br from-slate-900/90 via-slate-800/90 to-sky-900/70 flex items-center justify-center px-4">
      <div className="grid grid-cols-4 gap-1.5 w-full max-w-[230px]">
        {miniTiles.map((t, i) => (
          <motion.div
            key={t.label}
            animate={{ y: [0, i % 2 === 0 ? -3 : 3, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.2, ease: "easeInOut" }}
            className="rounded-lg border border-white/15 bg-white text-slate-900 overflow-hidden shadow-sm"
          >
            <div
              style={{ backgroundColor: t.color }}
              className="text-[9px] font-mono-tabular font-bold text-white text-center py-0.5"
            >
              {t.label}
            </div>
            <div className="p-1.5 flex items-center justify-center gap-0.5">
              <span className="w-1.5 h-1.5 rounded-sm bg-emerald-500" />
              <span className="w-1.5 h-1.5 rounded-sm bg-emerald-500" />
            </div>
          </motion.div>
        ))}
      </div>
      <div className="ml-3 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-bold font-mono-tabular shadow">
        ROLL
      </div>
    </div>
  );
}

export function DotsBoxesCardArt() {
  return (
    <div className="relative w-full h-32 rounded-xl overflow-hidden border border-cyan-500/25 bg-gradient-to-br from-slate-900/90 via-cyan-950/70 to-blue-950/80 flex items-center justify-center px-4">
      <svg viewBox="0 0 130 96" className="w-32 h-24 select-none" aria-hidden="true">
        {/* Captured glowing boxes */}
        <rect x="20" y="14" width="38" height="32" rx="3" fill="#2563EB" fillOpacity="0.28" />
        <text x="39" y="34" textAnchor="middle" fill="#60A5FA" fontSize="11" fontWeight="bold">
          P1
        </text>
        <rect x="58" y="46" width="38" height="32" rx="3" fill="#EF4444" fillOpacity="0.28" />
        <text x="77" y="66" textAnchor="middle" fill="#F87171" fontSize="11" fontWeight="bold">
          P2
        </text>

        {/* Colored lines */}
        <line x1="20" y1="14" x2="58" y2="14" stroke="#2563EB" strokeWidth="4" strokeLinecap="round" />
        <line x1="20" y1="14" x2="20" y2="46" stroke="#2563EB" strokeWidth="4" strokeLinecap="round" />
        <line x1="58" y1="14" x2="58" y2="46" stroke="#10B981" strokeWidth="4" strokeLinecap="round" />
        <line x1="20" y1="46" x2="58" y2="46" stroke="#2563EB" strokeWidth="4" strokeLinecap="round" />

        <line x1="58" y1="46" x2="96" y2="46" stroke="#EAB308" strokeWidth="4" strokeLinecap="round" />
        <line x1="96" y1="46" x2="96" y2="78" stroke="#EF4444" strokeWidth="4" strokeLinecap="round" />
        <line x1="58" y1="46" x2="58" y2="78" stroke="#EF4444" strokeWidth="4" strokeLinecap="round" />
        <line x1="58" y1="78" x2="96" y2="78" stroke="#EF4444" strokeWidth="4" strokeLinecap="round" />

        {/* Unclaimed dashed line */}
        <line x1="58" y1="14" x2="96" y2="14" stroke="#94A3B8" strokeOpacity="0.45" strokeWidth="2.5" strokeDasharray="4 4" />
        <line x1="96" y1="14" x2="96" y2="46" stroke="#06B6D4" strokeWidth="4" strokeLinecap="round" />

        {/* Corner dots */}
        {[20, 58, 96].map((cx) =>
          [14, 46, 78].map((cy) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4" fill="#F8FAFC" />
          ))
        )}
      </svg>
      <div className="ml-2 flex flex-col gap-1">
        <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-bold">
          2–8P
        </span>
        <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold">
          Chain +1
        </span>
      </div>
    </div>
  );
}
