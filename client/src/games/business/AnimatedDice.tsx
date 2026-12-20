import { useEffect, useRef, useState } from "react";

interface AnimatedDiceProps {
  value: number;
  dice?: [number, number];
  isDoubles?: boolean;
  twoDice?: boolean;
  rolling: boolean;
  rollKey?: number;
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
  highlight,
  compact,
  fallClass,
  animateShadow,
}: {
  face: number;
  highlight: boolean;
  compact?: boolean;
  fallClass: string;
  animateShadow: boolean;
}) {
  const pips = PIP_LAYOUTS[face] ?? PIP_LAYOUTS[1]!;

  return (
    <div className="relative flex flex-col items-center">
      {/* Ground shadow that scales & darkens cleanly on GPU as the die falls and hits the board */}
      <span
        aria-hidden="true"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(0,0,0,0.48) 0%, rgba(0,0,0,0) 72%)",
        }}
        className={`pointer-events-none absolute -bottom-1.5 rounded-full ${
          compact ? "w-9 h-2.5" : "w-12 h-3"
        } ${animateShadow ? "ctp-dice-shadow" : "opacity-35"}`}
      />

      <div
        style={{
          transformStyle: "preserve-3d",
          boxShadow: highlight
            ? "0 8px 18px rgba(245,158,11,0.45), inset 0 -3px 0 rgba(180,83,9,0.22), inset 0 2px 2px rgba(255,255,255,0.9)"
            : "0 8px 16px rgba(0,0,0,0.34), inset 0 -3px 0 rgba(100,116,139,0.28), inset 0 2px 2px rgba(255,255,255,0.95)",
        }}
        className={`${fallClass} relative ${
          compact
            ? "w-10 h-10 sm:w-12 sm:h-12 p-1.5 rounded-xl"
            : "w-14 h-14 sm:w-16 sm:h-16 p-2.5 rounded-2xl"
        } bg-gradient-to-br from-white via-slate-50 to-slate-200 border-2 grid grid-cols-3 grid-rows-3 place-items-center ${
          highlight
            ? "border-amber-400 ring-4 ring-amber-400/45"
            : "border-slate-300"
        }`}
      >
        {/* Subtle 3D glossy inner bevel */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[2px] rounded-[9px] border border-white/75"
        />
        {Array.from({ length: 9 }).map((_, idx) => {
          const active = pips.includes(idx);
          return (
            <span
              key={idx}
              style={
                active
                  ? { boxShadow: "inset 0 1.5px 2px rgba(0,0,0,0.45), 0 0.5px 0 rgba(255,255,255,0.8)" }
                  : undefined
              }
              className={`relative z-10 ${
                compact ? "w-1.5 h-1.5 sm:w-2 sm:h-2" : "w-2.5 h-2.5 sm:w-3 sm:h-3"
              } rounded-full ${
                active
                  ? highlight
                    ? "bg-amber-600"
                    : face === 1
                    ? "bg-rose-600"
                    : "bg-slate-800"
                  : "opacity-0"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

/** GPU-composited 60fps gravity-drop & double-bounce dice renderer (1 or 2 dice). */
export function AnimatedDice({
  value,
  dice,
  isDoubles,
  twoDice,
  rolling,
  rollKey = 0,
  rollerName,
  compact,
}: AnimatedDiceProps) {
  const targetA = dice ? dice[0] : value;
  const targetB = dice ? dice[1] : 1;

  const [faceA, setFaceA] = useState(() =>
    rolling && rollKey > 0 ? ((targetA + 2) % 6) + 1 : targetA
  );
  const [faceB, setFaceB] = useState(() =>
    rolling && rollKey > 0 ? ((targetB + 4) % 6) + 1 : targetB
  );
  const activeAnimRollKeyRef = useRef<number>(0);
  const startedScrambleKeyRef = useRef<number>(0);

  // Only trigger fall animation ONCE per distinct server rollKey while rolling is true
  if (rolling && rollKey > 0 && activeAnimRollKeyRef.current !== rollKey) {
    activeAnimRollKeyRef.current = rollKey;
  }
  const shouldAnimateFall = rollKey > 0 && activeAnimRollKeyRef.current === rollKey;
  const isFirstFrameOfNewRoll =
    rolling && rollKey > 0 && startedScrambleKeyRef.current !== rollKey;

  useEffect(() => {
    if (!rolling || rollKey <= 0) {
      startedScrambleKeyRef.current = rollKey;
      setFaceA(targetA);
      setFaceB(targetB);
      return;
    }

    startedScrambleKeyRef.current = rollKey;
    const nextFace = (exclude: number) => ((exclude + Math.floor(Math.random() * 4) + 1) % 6) + 1;
    setFaceA(nextFace(targetA));
    setFaceB(nextFace(targetB));

    const t1 = window.setTimeout(() => {
      setFaceA(nextFace(targetA));
      setFaceB(nextFace(targetB));
    }, 90);
    const t2 = window.setTimeout(() => {
      setFaceA(nextFace(targetA));
      setFaceB(nextFace(targetB));
    }, 185);
    const t3 = window.setTimeout(() => {
      setFaceA(targetA);
      setFaceB(targetB);
    }, 285);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [rolling, rollKey, targetA, targetB]);

  const shownFaceA = isFirstFrameOfNewRoll ? ((targetA + 2) % 6) + 1 : faceA;
  const shownFaceB = isFirstFrameOfNewRoll ? ((targetB + 4) % 6) + 1 : faceB;
  const highlight = !rolling && (twoDice ? Boolean(isDoubles) : value === 6);

  return (
    <div
      data-testid="business-animated-dice"
      style={{ perspective: "680px" }}
      className="flex flex-col items-center justify-center gap-2 select-none pointer-events-none"
    >
      {highlight && (
        <div
          data-testid="bonus-roll-badge"
          className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-slate-950 text-[10px] sm:text-xs font-black uppercase tracking-wider shadow-md border border-white/80 animate-bounce"
        >
          ★ Bonus Roll Earned!
        </div>
      )}
      <div
        key={rollKey}
        style={{ transformStyle: "preserve-3d" }}
        className="flex items-center gap-3 pt-2"
      >
        <SingleDieCube
          face={shownFaceA}
          highlight={highlight}
          compact={compact}
          fallClass={shouldAnimateFall ? "ctp-dice-fall-a" : ""}
          animateShadow={shouldAnimateFall}
        />
        {(twoDice || dice) && (
          <SingleDieCube
            face={shownFaceB}
            highlight={highlight}
            compact={compact}
            fallClass={shouldAnimateFall ? "ctp-dice-fall-b" : ""}
            animateShadow={shouldAnimateFall}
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
