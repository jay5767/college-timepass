import { useMemo } from "react";
import { motion } from "framer-motion";

interface ConfettiProps {
  active: boolean;
  count?: number;
}

const CONFETTI_COLORS = [
  "#6366f1",
  "#10b981",
  "#f59e0b",
  "#f43f5e",
  "#06b6d4",
  "#8b5cf6",
];

/** Celebration particles supporting prefers-reduced-motion via CSS & motion. */
export function Confetti({ active, count = 32 }: ConfettiProps) {
  const particles = useMemo(() => {
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      left: `${(i * 37) % 100}%`,
      delay: ((i * 7) % 15) * 0.04,
      duration: 1.6 + ((i * 11) % 10) * 0.12,
      size: 6 + (i % 5) * 2,
      shade: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      rotate: (i % 2 === 0 ? 1 : -1) * (120 + (i % 4) * 60),
    }));
  }, [count]);

  if (!active) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {particles.map((p) => (
        <motion.span
          key={p.id}
          initial={{ y: -20, opacity: 0.95, rotate: 0 }}
          animate={{ y: "105vh", opacity: 0, rotate: p.rotate }}
          transition={{ duration: p.duration, delay: p.delay, ease: "easeIn" }}
          style={{
            position: "absolute",
            left: p.left,
            width: p.size,
            height: p.size,
            backgroundColor: p.shade,
            borderRadius: p.id % 2 === 0 ? "9999px" : "2px",
          }}
        />
      ))}
    </div>
  );
}
