import { useEffect, useState } from "react";
import { motion } from "framer-motion";

interface AnimatedDiceProps {
  value: number;
  dice?: [number, number];
  isDoubles?: boolean;
  twoDice?: boolean;
  rolling: boolean;
  rollerName?: string;
  compact?: boolean;
}

const PIP_LAYOUTS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function SingleDieCube({
  face,
  rolling,
  highlight,
  compact,
  reverseSpin,
}: {
  face: number;
  rolling: boolean;
  highlight: boolean;
  compact?: boolean;
  reverseSpin?: boolean;
}) {
  const pips = PIP_LAYOUTS[face] ?? PIP_LAYOUTS[1]!;

  return (
    <motion.div
      animate={
        rolling
          ? {
              rotate: reverseSpin ? [0, -180, -360] : [0, 180, 360],
              rotateX: [0, 28, -24, 18, 0],
              rotateY: [0, -24, 28, -16, 0],
              scale: [0.95, 1.12, 1.0, 1.1, 0.98],
              y: [0, -14, 2, -9, 0],
            }
          : {
              rotate: 0,
              rotateX: 0,
              rotateY: 0,
              scale: [1.14, 0.96, 1],
              y: [-4, 0],
            }
      }
      transition={
        rolling
          ? {
              duration: 0.72,
              repeat: Infinity,
              ease: "easeInOut",
            }
          : {
              duration: 0.34,
              ease: "easeOut",
            }
      }
      style={{ perspective: 600 }}
      className={`${
        compact
          ? "w-10 h-10 sm:w-12 sm:h-12 p-1.5 rounded-xl"
          : "w-14 h-14 sm:w-16 sm:h-16 p-2.5 rounded-2xl"
      } bg-gradient-to-br from-white via-slate-50 to-slate-200 shadow-[0_10px_22px_rgba(0,0,0,0.32)] border-2 grid grid-cols-3 grid-rows-3 place-items-center ${
        highlight
          ? "border-amber-400 ring-4 ring-amber-400/35"
          : "border-slate-300"
      }`}
    >
      {Array.from({ length: 9 }).map((_, idx) => {
        const active = pips.includes(idx);
        return (
          <span
            key={idx}
            className={`${
              compact ? "w-1.5 h-1.5 sm:w-2 sm:h-2" : "w-2.5 h-2.5 sm:w-3 sm:h-3"
            } rounded-full transition-opacity duration-75 ${
              active
                ? highlight
                  ? "bg-amber-600 shadow-inner opacity-100"
                  : face === 1
                  ? "bg-rose-600 shadow-inner opacity-100"
                  : "bg-slate-800 shadow-inner opacity-100"
                : "opacity-0"
            }`}
          />
        );
      })}
    </motion.div>
  );
}

/** 3D tactile tumbling 1-die or 2-dice renderer that spins smoothly before settling on the true roll. */
export function AnimatedDice({
  value,
  dice,
  isDoubles,
  twoDice,
  rolling,
  rollerName,
  compact,
}: AnimatedDiceProps) {
  const targetA = dice ? dice[0] : value;
  const targetB = dice ? dice[1] : 1;

  const [faceA, setFaceA] = useState(targetA);
  const [faceB, setFaceB] = useState(targetB);

  useEffect(() => {
    if (!rolling) {
      setFaceA(targetA);
      setFaceB(targetB);
      return;
    }
    const id = window.setInterval(() => {
      setFaceA((prev) => ((prev + Math.floor(Math.random() * 5) + 1) % 6) + 1);
      setFaceB((prev) => ((prev + Math.floor(Math.random() * 5) + 1) % 6) + 1);
    }, 115);
    return () => window.clearInterval(id);
  }, [rolling, targetA, targetB]);

  const highlight = !rolling && (twoDice ? Boolean(isDoubles) : value === 6);

  return (
    <div
      data-testid="business-animated-dice"
      className="flex flex-col items-center justify-center gap-1.5 select-none pointer-events-none"
    >
      <div className="flex items-center gap-2.5">
        <SingleDieCube face={faceA} rolling={rolling} highlight={highlight} compact={compact} />
        {(twoDice || dice) && (
          <SingleDieCube
            face={faceB}
            rolling={rolling}
            highlight={highlight}
            compact={compact}
            reverseSpin
          />
        )}
      </div>

      <div
        className={`px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold font-mono-tabular shadow-sm ${
          highlight
            ? "bg-amber-400 text-slate-950"
            : "bg-white/95 text-slate-900"
        }`}
      >
        {rolling
          ? `${rollerName ?? "Rolling"}…`
          : twoDice && dice
          ? isDoubles
            ? `${rollerName ?? "Player"}: ${dice[0]}+${dice[1]}=${value} (Doubles!)`
            : `${rollerName ?? "Player"}: ${dice[0]}+${dice[1]}=${value}`
          : highlight
          ? `Rolled 6 · Bonus Roll!`
          : `${rollerName ?? "Player"} rolled ${value}`}
      </div>
    </div>
  );
}
