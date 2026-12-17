export type VerdictTone = "emerald" | "sky" | "cyan" | "amber" | "orange" | "rose";

export interface ClosenessVerdict {
  badge: string;
  title: string;
  message: string;
  tone: VerdictTone;
}

export function formatStopwatchDelta(deltaSec: number): string {
  if (Math.abs(deltaSec) < 0.005) return "0.00s dead on!";
  if (deltaSec > 0) return `+${deltaSec.toFixed(2)}s late`;
  return `-${Math.abs(deltaSec).toFixed(2)}s early`;
}

export function getClosenessVerdict(
  absErrorSec: number,
  deltaSec: number,
  timedOut?: boolean
): ClosenessVerdict {
  if (timedOut || !Number.isFinite(absErrorSec)) {
    return {
      badge: "TIMED OUT",
      title: "Time's Up!",
      message: "Clock expired before you locked in a stop.",
      tone: "rose",
    };
  }
  const dir = deltaSec < 0 ? "early" : "late";
  if (absErrorSec <= 0.01) {
    return {
      badge: "PERFECT",
      title: "Dead-On Perfect!",
      message: "Laser precision — unreal internal clock!",
      tone: "emerald",
    };
  }
  if (absErrorSec <= 0.05) {
    return {
      badge: "INSANELY CLOSE",
      title: "Razor Sharp!",
      message: `Practically surgical — just ${absErrorSec.toFixed(2)}s ${dir}!`,
      tone: "emerald",
    };
  }
  if (absErrorSec <= 0.15) {
    return {
      badge: "SO CLOSE",
      title: "So Close!",
      message: `Right at the wire — just a blink ${dir}!`,
      tone: "sky",
    };
  }
  if (absErrorSec <= 0.4) {
    return {
      badge: "CLOSE",
      title: "Solid Timing",
      message:
        deltaSec < 0
          ? "Clean rhythm — pulled slightly ahead of the mark."
          : "Clean rhythm — held just a fraction past.",
      tone: "cyan",
    };
  }
  if (absErrorSec <= 1.0) {
    return {
      badge: "GOOD EFFORT",
      title: "Almost There",
      message:
        deltaSec < 0
          ? "Good instinct, stopped a touch too early."
          : "Good instinct, drifted a touch too late.",
      tone: "amber",
    };
  }
  if (absErrorSec <= 2.25) {
    return {
      badge: "OFF PACE",
      title: "Drifted Off",
      message:
        deltaSec < 0
          ? "Jumped the gun early — let the seconds breathe!"
          : "Held on past the target — cut it sooner next try!",
      tone: "orange",
    };
  }
  return {
    badge: "WAY OFF",
    title: "Way Off Track!",
    message:
      deltaSec < 0
        ? "Way too early — breathe steady and count full beats!"
        : "Lost count and ran way late past the mark!",
    tone: "rose",
  };
}

export const VERDICT_BADGE_STYLES: Record<VerdictTone, string> = {
  emerald: "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40",
  sky: "bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/40",
  cyan: "bg-cyan-500/20 text-cyan-600 dark:text-cyan-400 border border-cyan-500/40",
  amber: "bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/40",
  orange: "bg-orange-500/20 text-orange-600 dark:text-orange-400 border border-orange-500/40",
  rose: "bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/40",
};
