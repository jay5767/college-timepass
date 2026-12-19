import { useEffect, useState } from "react";
import { motion } from "framer-motion";

interface AnimatedDiceProps {
  value: number;
  rolling: boolean;
  rollerName?: string;
}

const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** 3D tactile tumbling die that cycles pips while rolling before landing cleanly on value. */
export function AnimatedDice({ value, rolling, rollerName }: AnimatedDiceProps) {
  const [displayFace, setDisplayFace] = useState(value);

  useEffect(() => {
    if (!rolling) {
      setDisplayFace(value);
      return;
    }
    const id = window.setInterval(() => {
      setDisplayFace((prev) => ((prev % 6) + 1));
    }, 68);
    return () => window.clearInterval(id);
  }, [rolling, value]);

  const pips = PIP_LAYOUTS[displayFace] ?? PIP_LAYOUTS[1]!;
  const isBonusSix = !rolling && value === 6;

  return (
    <div
      data-testid="business-animated-dice"
      className="flex flex-col items-center justify-center gap-1.5 select-none pointer-events-none"
    >
      <motion.div
        key={rolling ? "rolling" : `settled-${value}`}
        animate={
          rolling
            ? {
                rotate: [0, -18, 22, -14, 10, 0],
                scale: [0.95, 1.2, 1.08, 1.18, 1.05],
                y: [0, -10, 2, -6, 0],
              }
            : {
                rotate: [10, -4, 0],
                scale: [1.14, 0.96, 1],
                y: [-4, 0],
              }
        }
        transition={{
          duration: rolling ? 0.42 : 0.28,
          repeat: rolling ? Infinity : 0,
          ease: "easeOut",
        }}
        className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-white via-slate-50 to-slate-200 p-2.5 shadow-[0_8px_18px_rgba(0,0,0,0.28)] border-2 grid grid-cols-3 grid-rows-3 place-items-center ${
          isBonusSix
            ? "border-amber-400 ring-4 ring-amber-400/35"
            : "border-slate-300"
        }`}
      >
        {Array.from({ length: 9 }).map((_, idx) => {
          const active = pips.includes(idx);
          return (
            <span
              key={idx}
              className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full transition-opacity duration-75 ${
                active
                  ? isBonusSix
                    ? "bg-amber-600 shadow-inner opacity-100"
                    : displayFace === 1
                    ? "bg-rose-600 shadow-inner opacity-100"
                    : "bg-slate-800 shadow-inner opacity-100"
                  : "opacity-0"
              }`}
            />
          );
        })}
      </motion.div>

      <div
        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono-tabular shadow-sm ${
          isBonusSix
            ? "bg-amber-400 text-slate-950"
            : "bg-white/90 text-slate-900"
        }`}
      >
        {rolling
          ? `${rollerName ?? "Rolling"}…`
          : isBonusSix
          ? `Rolled 6 · Bonus Roll!`
          : `${rollerName ?? "Player"} rolled ${value}`}
      </div>
    </div>
  );
}
