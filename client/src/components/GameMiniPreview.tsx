import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useTheme } from "../context/ThemeContext";

export function GameMiniPreview({ gameId }: { gameId: string }) {
  const { reducedMotion, performanceMode } = useTheme();
  const stopAnimations = reducedMotion || performanceMode;
  const [tick, setTick] = useState(2);

  useEffect(() => {
    if (stopAnimations) {
      setTick(2);
      return;
    }
    const id = window.setInterval(() => setTick((t) => t + 1), 650);
    return () => window.clearInterval(id);
  }, [gameId, stopAnimations]);

  return (
    <div className="relative w-full h-32 rounded-xl border border-indigo-500/50 bg-[#0b101b] text-white overflow-hidden p-2.5 flex flex-col justify-between select-none shadow-inner">
      <div className="flex items-center justify-between text-[9px] font-extrabold uppercase tracking-wider text-indigo-300">
        <span className="inline-flex items-center gap-1">
          <span className={`h-1.5 w-1.5 rounded-full bg-emerald-400 ${stopAnimations ? "" : "animate-pulse"}`} />
          Gameplay Preview
        </span>
        <span className="text-white/50">{stopAnimations ? "Static Preview" : "Live Demo"}</span>
      </div>

      <div className="flex-1 flex items-center justify-center">
        {gameId === "imposter" && <ImposterMini tick={tick} stopAnimations={stopAnimations} />}
        {gameId === "word-chain" && <WordChainMini tick={tick} stopAnimations={stopAnimations} />}
        {gameId === "stopwatch" && <StopwatchMini stopAnimations={stopAnimations} />}
        {gameId === "trivia-blitz" && <TriviaMini tick={tick} />}
        {gameId === "guess-the-logo" && <LogoMini tick={tick} stopAnimations={stopAnimations} />}
        {gameId === "emoji-decoder" && <EmojiMini tick={tick} />}
        {gameId === "flag-frenzy" && <FlagMini tick={tick} />}
        {gameId === "spot-the-difference" && <SpotMini tick={tick} stopAnimations={stopAnimations} />}
        {gameId === "higher-or-lower" && <HigherLowerMini tick={tick} />}
        {gameId === "business-cities" && <BusinessMini tick={tick} />}
        {gameId === "dots-and-boxes" && <DotsMini tick={tick} />}
        {gameId === "football" && <FootballMini stopAnimations={stopAnimations} />}
        {gameId === "carrom" && <CarromMini stopAnimations={stopAnimations} />}
        {gameId === "tennis" && <TennisMini stopAnimations={stopAnimations} />}
      </div>
    </div>
  );
}

function ImposterMini({ tick, stopAnimations }: { tick: number; stopAnimations: boolean }) {
  const step = tick % 4;
  const roles = ["PIZZA", "PIZZA", "IMPOSTER", "PIZZA"];
  return (
    <div className="w-full grid grid-cols-4 gap-1.5 text-center">
      {roles.map((r, i) => {
        const isImp = r === "IMPOSTER";
        const highlighted = step >= 2 && isImp;
        return (
          <motion.div
            key={i}
            animate={stopAnimations ? undefined : { scale: highlighted ? 1.06 : 1 }}
            className={`rounded-lg border px-1 py-2 text-[9px] font-bold ${
              highlighted
                ? "border-rose-400 bg-rose-500/25 text-rose-200"
                : "border-white/15 bg-white/5 text-white/80"
            }`}
          >
            <div className="text-[8px] text-white/50">P{i + 1}</div>
            <div className="mt-0.5 truncate">{step === 0 ? "???" : r}</div>
          </motion.div>
        );
      })}
    </div>
  );
}

function WordChainMini({ tick, stopAnimations }: { tick: number; stopAnimations: boolean }) {
  const words = ["APPLE", "EAGLE", "EARTH", "HERO"];
  const visible = (tick % 4) + 1;
  return (
    <div className="flex flex-wrap items-center justify-center gap-1">
      {words.slice(0, visible).map((w, i) => (
        <motion.span
          key={w}
          initial={stopAnimations ? false : { scale: 0.7, opacity: 0 }}
          animate={stopAnimations ? undefined : { scale: 1, opacity: 1 }}
          className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-1 text-[10px] font-extrabold tracking-wide"
        >
          <span className="text-emerald-300">{w[0]}</span>
          {w.slice(1, -1)}
          <span className="text-amber-300">{w[w.length - 1]}</span>
          {i < visible - 1 && <span className="ml-1 text-white/40">→</span>}
        </motion.span>
      ))}
    </div>
  );
}

function StopwatchMini({ stopAnimations }: { stopAnimations: boolean }) {
  const [ms, setMs] = useState(4980);
  useEffect(() => {
    if (stopAnimations) {
      setMs(4980);
      return;
    }
    const id = window.setInterval(() => {
      setMs((m) => (m >= 5400 ? 0 : m + 90));
    }, 50);
    return () => window.clearInterval(id);
  }, [stopAnimations]);
  const stopped = stopAnimations || ms >= 4950;
  const display = (stopped ? 4.98 : ms / 1000).toFixed(2);
  return (
    <div className="flex items-center gap-3">
      <div className="text-center">
        <div className="text-[9px] text-sky-300 font-bold">TARGET: 5.00s</div>
        <div className="font-mono text-2xl font-black tracking-tight">{display}s</div>
      </div>
      <div
        className={`rounded-lg px-2.5 py-1 text-[10px] font-extrabold ${
          stopped ? "bg-emerald-500 text-white" : "bg-rose-500 text-white animate-pulse"
        }`}
      >
        {stopped ? "HIT! +0.02s" : "STOP"}
      </div>
    </div>
  );
}

function TriviaMini({ tick }: { tick: number }) {
  const answered = tick % 3 >= 1;
  const opts = ["Seoul", "Tokyo", "Kyoto", "Osaka"];
  return (
    <div className="w-full space-y-1.5">
      <div className="text-[10px] font-bold text-center text-violet-200">Capital of Japan?</div>
      <div className="grid grid-cols-2 gap-1">
        {opts.map((o) => {
          const win = answered && o === "Tokyo";
          return (
            <div
              key={o}
              className={`rounded-md border px-2 py-0.5 text-[9px] font-bold text-center ${
                win ? "border-emerald-400 bg-emerald-500/30 text-emerald-200" : "border-white/15 bg-white/5 text-white/75"
              }`}
            >
              {o} {win ? "✓" : ""}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LogoMini({ tick, stopAnimations }: { tick: number; stopAnimations: boolean }) {
  const revealed = tick % 3 >= 1;
  return (
    <div className="flex items-center gap-3">
      <motion.div
        animate={stopAnimations ? undefined : { filter: revealed ? "blur(0px)" : "blur(4px)" }}
        className="h-12 w-12 rounded-xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center font-black text-lg text-amber-300"
      >
        ✓
      </motion.div>
      <div className="space-y-1">
        <div className="text-[9px] text-white/60">Guess the brand</div>
        <div className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1 font-mono text-xs font-extrabold text-emerald-300">
          {revealed ? "NIKE ✓" : "NI_ _"}
        </div>
      </div>
    </div>
  );
}

function EmojiMini({ tick }: { tick: number }) {
  const solved = tick % 3 >= 1;
  return (
    <div className="text-center space-y-1.5">
      <div className="text-xl tracking-widest">🎬 🦁 👑</div>
      <div
        className={`inline-block rounded-md px-2.5 py-0.5 text-[10px] font-extrabold border ${
          solved
            ? "border-emerald-400 bg-emerald-500/25 text-emerald-200"
            : "border-fuchsia-400/40 bg-fuchsia-500/15 text-fuchsia-200"
        }`}
      >
        {solved ? "THE LION KING ✓" : "Decode the movie..."}
      </div>
    </div>
  );
}

function FlagMini({ tick }: { tick: number }) {
  const picked = tick % 3 >= 1;
  return (
    <div className="flex items-center gap-3">
      <div className="h-11 w-16 rounded-md overflow-hidden border border-white/20 flex flex-col">
        <div className="flex-1 bg-orange-500" />
        <div className="flex-1 bg-white flex items-center justify-center text-[8px] text-blue-800 font-bold">☸</div>
        <div className="flex-1 bg-emerald-600" />
      </div>
      <div className="grid grid-cols-2 gap-1 text-[9px] font-bold">
        <span className={`px-2 py-1 rounded border ${picked ? "border-emerald-400 bg-emerald-500/30 text-emerald-200" : "border-white/15 bg-white/5"}`}>
          India {picked ? "✓" : ""}
        </span>
        <span className="px-2 py-1 rounded border border-white/15 bg-white/5 text-white/60">Italy</span>
        <span className="px-2 py-1 rounded border border-white/15 bg-white/5 text-white/60">Ireland</span>
        <span className="px-2 py-1 rounded border border-white/15 bg-white/5 text-white/60">Niger</span>
      </div>
    </div>
  );
}

function SpotMini({ tick, stopAnimations }: { tick: number; stopAnimations: boolean }) {
  const found = tick % 3 >= 1;
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-14 w-20 rounded-lg border border-white/20 bg-sky-900/40 flex items-center justify-center gap-2">
        <span className="text-base">🌲</span>
        <span className="text-base">🏠</span>
      </div>
      <div className="relative h-14 w-20 rounded-lg border border-white/20 bg-sky-900/40 flex items-center justify-center gap-2">
        <span className="text-base">🌲</span>
        <span className="text-base">🏡</span>
        {found && (
          <motion.span
            initial={stopAnimations ? false : { scale: 0.5 }}
            animate={stopAnimations ? undefined : { scale: 1.15 }}
            className="absolute right-2.5 top-2.5 h-6 w-6 rounded-full border-2 border-emerald-400"
          />
        )}
      </div>
    </div>
  );
}

function HigherLowerMini({ tick }: { tick: number }) {
  const revealed = tick % 3 >= 1;
  return (
    <div className="flex items-center gap-2 text-center">
      <div className="rounded-lg border border-white/20 bg-white/5 px-2.5 py-1.5">
        <div className="text-[9px] text-white/70">Everest</div>
        <div className="text-xs font-extrabold text-amber-300">8,849m</div>
      </div>
      <span className="text-[10px] font-black text-white/50">VS</span>
      <div className="rounded-lg border border-orange-400/50 bg-orange-500/15 px-2.5 py-1.5">
        <div className="text-[9px] text-white/70">K2 Peak</div>
        <div className="text-xs font-extrabold text-emerald-300">
          {revealed ? "8,611m ✓" : "▼ LOWER?"}
        </div>
      </div>
    </div>
  );
}

function BusinessMini({ tick }: { tick: number }) {
  const step = tick % 4;
  return (
    <div className="w-full max-w-[230px] h-[84px] rounded-lg border-2 border-sky-500/50 bg-[#0d1b2a] grid grid-cols-5 grid-rows-3 gap-0.5 p-1 text-[7px] font-extrabold">
      {/* Top row */}
      <div className="rounded bg-emerald-500/25 border border-emerald-400/40 flex items-center justify-center text-emerald-300">START</div>
      <div className="relative rounded bg-white/5 border border-white/15 flex flex-col justify-between p-0.5 text-center">
        <span>DELHI</span>
        <span className="h-1 w-full rounded-full bg-rose-500" />
        {step === 0 && <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-1 ring-black" />}
      </div>
      <div className="rounded bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300">LUCKY</div>
      <div className="relative rounded bg-white/5 border border-white/15 flex flex-col justify-between p-0.5 text-center">
        <span>MUMBAI</span>
        <span className="h-1 w-full rounded-full bg-sky-400" />
        {step === 1 && <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-1 ring-black" />}
      </div>
      <div className="rounded bg-rose-500/25 border border-rose-400/40 flex items-center justify-center text-rose-300">JAIL</div>

      {/* Middle row */}
      <div className="rounded bg-white/5 border border-white/15 flex items-center justify-center">GOA</div>
      <div className="col-span-3 rounded bg-sky-950/80 border border-sky-400/30 flex flex-col items-center justify-center px-1 text-center">
        <div className="text-[8px] font-black text-amber-300 tracking-wide">INDIAN BANKROLL</div>
        <div className="text-[7px] text-emerald-300">
          {step === 0 ? "Bought DELHI • ₹400" : step === 1 ? "MUMBAI Rent • -₹120" : step === 2 ? "LUCKY: Collect ₹200!" : "Roll Dice • ₹1,500"}
        </div>
      </div>
      <div className="relative rounded bg-white/5 border border-white/15 flex flex-col justify-between p-0.5 text-center">
        <span>JAIPUR</span>
        <span className="h-1 w-full rounded-full bg-emerald-400" />
        {step === 2 && <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-1 ring-black" />}
      </div>

      {/* Bottom row */}
      <div className="rounded bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center text-indigo-300">CLUB</div>
      <div className="rounded bg-white/5 border border-white/15 flex items-center justify-center">PUNE</div>
      <div className="rounded bg-white/5 border border-white/15 flex items-center justify-center">KOCHI</div>
      <div className="relative rounded bg-white/5 border border-white/15 flex flex-col justify-between p-0.5 text-center">
        <span>SURAT</span>
        <span className="h-1 w-full rounded-full bg-amber-400" />
        {step === 3 && <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-1 ring-black" />}
      </div>
      <div className="rounded bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300">REST</div>
    </div>
  );
}

function DotsMini({ tick }: { tick: number }) {
  const step = tick % 4;
  return (
    <svg viewBox="0 0 100 64" className="h-16 w-28">
      <rect x="30" y="12" width="40" height="40" fill={step >= 3 ? "rgba(6,182,212,0.35)" : "transparent"} />
      <line x1="30" y1="12" x2="70" y2="12" stroke="#22d3ee" strokeWidth="3" />
      {step >= 1 && <line x1="70" y1="12" x2="70" y2="52" stroke="#22d3ee" strokeWidth="3" />}
      {step >= 2 && <line x1="70" y1="52" x2="30" y2="52" stroke="#f43f5e" strokeWidth="3" />}
      {step >= 3 && <line x1="30" y1="52" x2="30" y2="12" stroke="#22d3ee" strokeWidth="3" />}
      {step >= 3 && (
        <text x="50" y="36" textAnchor="middle" fill="#67e8f9" fontSize="12" fontWeight="bold">
          P1
        </text>
      )}
      <circle cx="30" cy="12" r="3.5" fill="#fff" />
      <circle cx="70" cy="12" r="3.5" fill="#fff" />
      <circle cx="30" cy="52" r="3.5" fill="#fff" />
      <circle cx="70" cy="52" r="3.5" fill="#fff" />
    </svg>
  );
}

function FootballMini({ stopAnimations }: { stopAnimations: boolean }) {
  return (
    <div className="relative w-44 h-16 rounded-lg border border-emerald-400/50 bg-emerald-900/50 overflow-hidden">
      <div className="absolute inset-y-0 left-1/2 w-px bg-white/30" />
      <div className="absolute left-0 top-4 bottom-4 w-1.5 border border-white/60" />
      <div className="absolute right-0 top-4 bottom-4 w-1.5 border border-sky-400" />
      <motion.div
        animate={stopAnimations ? { x: 48 } : { x: [28, 70, 28] }}
        transition={stopAnimations ? undefined : { repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
        className="absolute top-6 h-4 w-4 rounded-full bg-sky-500 border border-white"
      />
      <motion.div
        animate={stopAnimations ? { x: 96, y: 24 } : { x: [48, 152, 48], y: [26, 20, 26] }}
        transition={stopAnimations ? undefined : { repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
        className="absolute h-3 w-3 rounded-full bg-white shadow"
      />
    </div>
  );
}

function CarromMini({ stopAnimations }: { stopAnimations: boolean }) {
  return (
    <div className="relative h-16 w-16 rounded-lg border-4 border-[#5c3419] bg-[#c98f4e]">
      <span className="absolute top-0.5 left-0.5 h-2 w-2 rounded-full bg-black" />
      <span className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full bg-black" />
      <span className="absolute bottom-0.5 left-0.5 h-2 w-2 rounded-full bg-black" />
      <span className="absolute bottom-0.5 right-0.5 h-2 w-2 rounded-full bg-black" />
      <motion.span
        animate={stopAnimations ? { x: 24, y: 22 } : { x: [24, 42, 24], y: [22, 4, 22] }}
        transition={stopAnimations ? undefined : { repeat: Infinity, duration: 1.5, ease: "easeOut" }}
        className="absolute h-2.5 w-2.5 rounded-full bg-[#f4efe0] border border-black/40"
      />
      <motion.span
        animate={stopAnimations ? { y: 46 } : { y: [46, 24, 46] }}
        transition={stopAnimations ? undefined : { repeat: Infinity, duration: 1.5, ease: "easeOut" }}
        className="absolute left-6 h-3 w-3 rounded-full bg-[#f0d47a] border border-black/60"
      />
    </div>
  );
}

function TennisMini({ stopAnimations }: { stopAnimations: boolean }) {
  return (
    <div className="relative w-44 h-16 rounded-lg border border-white/40 bg-[#1f6fb8]/80 overflow-hidden">
      <div className="absolute inset-y-0 left-1/2 w-0.5 bg-white/80" />
      <motion.div
        animate={stopAnimations ? { x: 82, y: 28 } : { x: [14, 152, 14], y: [18, 42, 18] }}
        transition={stopAnimations ? undefined : { repeat: Infinity, duration: 1.4, ease: "easeInOut" }}
        className="absolute h-3 w-3 rounded-full bg-[#ccff00] shadow"
      />
    </div>
  );
}
