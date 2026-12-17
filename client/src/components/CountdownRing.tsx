import { useEffect, useState } from "react";
import { useSocket } from "../context/SocketContext";

interface CountdownRingProps {
  deadline: number | null;
  totalSeconds: number;
  size?: number;
  label?: string;
}

export function CountdownRing({
  deadline,
  totalSeconds,
  size = 68,
  label,
}: CountdownRingProps) {
  const { getServerNow } = useSocket();
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    deadline ? Math.max(0, deadline - getServerNow()) : 0
  );

  useEffect(() => {
    if (!deadline) {
      setRemainingMs(0);
      return;
    }
    const update = () => {
      setRemainingMs(Math.max(0, deadline - getServerNow()));
    };
    update();
    const id = window.setInterval(update, 100);
    return () => window.clearInterval(id);
  }, [deadline, getServerNow]);

  if (!deadline || totalSeconds <= 0) return null;

  const totalMs = totalSeconds * 1000;
  const fraction = Math.max(0, Math.min(1, remainingMs / totalMs));
  const secondsDisplay = Math.ceil(remainingMs / 1000);

  const strokeWidth = 4;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - fraction);

  return (
    <div
      className="inline-flex flex-col items-center gap-1"
      role="timer"
      aria-label={`${secondsDisplay} seconds remaining`}
    >
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--border)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--text)"
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute font-mono-tabular text-lg font-bold tracking-tight">
          {secondsDisplay}
        </span>
      </div>
      {label && <span className="text-[11px] text-[var(--muted)]">{label}</span>}
    </div>
  );
}
