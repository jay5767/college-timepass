import { useState } from "react";
import { motion } from "framer-motion";
import type { RoomPlayer } from "@ctp/shared";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import {
  VERDICT_BADGE_STYLES,
  formatStopwatchDelta,
  getClosenessVerdict,
} from "./closeness";

export interface PrecisionAttempt {
  playerId: string;
  nickname: string;
  elapsedSec: number;
  targetSec: number;
  deltaSec: number;
  absErrorSec: number;
  pointsAwarded: number;
  hitLabel?: string;
  teamId?: "A" | "B";
  timedOut?: boolean;
}

interface PrecisionArcBreakdownProps {
  attempts: PrecisionAttempt[];
  players: RoomPlayer[];
  selfId: string;
  winnerIds?: string[];
  targetSec: number;
}

const NEEDLE_COLORS = [
  "#10b981", // emerald
  "#0ea5e9", // sky
  "#f59e0b", // amber
  "#ec4899", // pink
  "#8b5cf6", // violet
  "#06b6d4", // cyan
];

function polarPoint(cx: number, cy: number, r: number, angleDegFromTop: number) {
  const rad = ((angleDegFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarPoint(cx, cy, r, startDeg);
  const end = polarPoint(cx, cy, r, endDeg);
  const largeArcFlag = endDeg - startDeg <= 180 ? "0" : "1";
  return `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
}

export function PrecisionArcBreakdown({
  attempts,
  players,
  selfId,
  winnerIds = [],
  targetSec,
}: PrecisionArcBreakdownProps) {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const playerMap = new Map(players.map((p) => [p.id, p]));

  const validAttempts = attempts.filter((a) => !a.timedOut);
  const maxAbs = Math.max(
    0.5,
    ...validAttempts.map((a) => Math.abs(a.deltaSec) * 1.15)
  );

  const focusedAttempt =
    attempts.find((a) => a.playerId === focusedId) ??
    attempts.find((a) => a.playerId === selfId) ??
    attempts[0] ??
    null;

  const cx = 220;
  const cy = 195;

  return (
    <div className="space-y-4">
      {/* Open Radial Protractor Arc Radar (non-boxy SVG telemetry) */}
      <div className="relative flex flex-col items-center">
        <svg
          viewBox="0 0 440 230"
          className="w-full max-w-[460px] h-auto overflow-visible"
          aria-label={`Timing spread around ${targetSec.toFixed(2)}s target`}
        >
          {/* Faint concentric guide arcs */}
          {[80, 118, 156].map((r) => (
            <path
              key={r}
              d={describeArc(cx, cy, r, -85, 85)}
              fill="none"
              stroke="currentColor"
              className="text-[var(--border)]"
              strokeWidth="1"
              strokeDasharray="4 5"
            />
          ))}

          {/* Colored Early / Sweet-Spot / Late perimeter gauge */}
          <path
            d={describeArc(cx, cy, 166, -85, -10)}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.45"
          />
          <path
            d={describeArc(cx, cy, 166, -10, 10)}
            fill="none"
            stroke="#10b981"
            strokeWidth="6"
            strokeLinecap="round"
            opacity="0.9"
          />
          <path
            d={describeArc(cx, cy, 166, 10, 85)}
            fill="none"
            stroke="#f43f5e"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.45"
          />

          {/* Protractor radial ticks */}
          {[-75, -60, -45, -30, -15, 0, 15, 30, 45, 60, 75].map((deg) => {
            const p1 = polarPoint(cx, cy, deg === 0 ? 156 : 162, deg);
            const p2 = polarPoint(cx, cy, 174, deg);
            return (
              <line
                key={deg}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={deg === 0 ? "#0ea5e9" : "currentColor"}
                className={deg === 0 ? "" : "text-[var(--muted)]"}
                strokeWidth={deg === 0 ? 2.5 : 1}
                opacity={deg === 0 ? 1 : 0.45}
              />
            );
          })}

          {/* Rim labels */}
          <text
            x="38"
            y="214"
            textAnchor="start"
            fill="currentColor"
            className="text-[var(--muted)] font-mono-tabular"
            fontSize="10"
            fontWeight="600"
          >
            EARLY -{maxAbs.toFixed(2)}s
          </text>
          <text
            x={cx}
            y="16"
            textAnchor="middle"
            fill="#0ea5e9"
            className="font-mono-tabular"
            fontSize="11"
            fontWeight="800"
          >
            TARGET {targetSec.toFixed(2)}s
          </text>
          <text
            x="402"
            y="214"
            textAnchor="end"
            fill="currentColor"
            className="text-[var(--muted)] font-mono-tabular"
            fontSize="10"
            fontWeight="600"
          >
            LATE +{maxAbs.toFixed(2)}s
          </text>

          {/* Animated beams for each player attempt */}
          {validAttempts.map((a, idx) => {
            const clamped = Math.max(-maxAbs, Math.min(maxAbs, a.deltaSec));
            const angle = (clamped / maxAbs) * 80;
            const ringRadius = 152 - (idx % 3) * 18;
            const tip = polarPoint(cx, cy, ringRadius, angle);
            const isFocused = focusedId === a.playerId;
            const dimmed = focusedId !== null && !isFocused;
            const isWin = winnerIds.includes(a.playerId) || a.pointsAwarded > 0;
            const strokeColor = isWin
              ? "#10b981"
              : NEEDLE_COLORS[(idx + 1) % NEEDLE_COLORS.length];

            return (
              <g
                key={`${a.playerId}-${idx}`}
                className="cursor-pointer"
                opacity={dimmed ? 0.28 : 1}
                onMouseEnter={() => setFocusedId(a.playerId)}
                onMouseLeave={() => setFocusedId(null)}
                onClick={() =>
                  setFocusedId((prev) => (prev === a.playerId ? null : a.playerId))
                }
              >
                <motion.line
                  x1={cx}
                  y1={cy}
                  x2={tip.x}
                  y2={tip.y}
                  stroke={strokeColor}
                  strokeWidth={isFocused ? 3.5 : 2.25}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.4, delay: idx * 0.05 }}
                />
                <motion.circle
                  cx={tip.x}
                  cy={tip.y}
                  r={isFocused ? 11 : 9}
                  fill={strokeColor}
                  stroke="#ffffff"
                  strokeWidth="2"
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.25, delay: 0.25 + idx * 0.05 }}
                />
                <text
                  x={tip.x}
                  y={tip.y + 3.5}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="9"
                  fontWeight="800"
                  className="font-mono-tabular pointer-events-none"
                >
                  {idx + 1}
                </text>
              </g>
            );
          })}

          {/* Hub center anchor */}
          <circle cx={cx} cy={cy} r="7" fill="#0ea5e9" stroke="#ffffff" strokeWidth="2" />
        </svg>

        {/* Live spotlight pill anchored directly under the arc hub */}
        {focusedAttempt && (
          <div className="-mt-2 inline-flex flex-wrap items-center justify-center gap-2 text-xs font-mono-tabular px-3.5 py-1 rounded-full bg-[var(--bg)]/90 border border-[var(--border)]">
            <span className="font-bold text-[var(--text)]">{focusedAttempt.nickname}</span>
            <span className="text-sky-600 dark:text-sky-400 font-bold">
              {focusedAttempt.timedOut ? "Timed out" : `${focusedAttempt.elapsedSec.toFixed(2)}s`}
            </span>
            {!focusedAttempt.timedOut && (
              <span className="text-[var(--muted)]">
                ({formatStopwatchDelta(focusedAttempt.deltaSec)})
              </span>
            )}
          </div>
        )}
      </div>

      {/* Open Borderless Editorial Split List (NO rectangular card boxes!) */}
      <div className="divide-y divide-[var(--border)] pt-1">
        {attempts.map((a, idx) => {
          const meta = playerMap.get(a.playerId);
          const isSelf = a.playerId === selfId;
          const isWinner = winnerIds.includes(a.playerId) || a.pointsAwarded > 0;
          const verdict = getClosenessVerdict(a.absErrorSec, a.deltaSec, a.timedOut);
          const isFocused = focusedId === a.playerId;

          return (
            <div
              key={`${a.playerId}-${idx}`}
              onMouseEnter={() => setFocusedId(a.playerId)}
              onMouseLeave={() => setFocusedId(null)}
              className={`py-3 px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors rounded-lg ${
                isFocused
                  ? "bg-sky-500/[0.07]"
                  : isWinner
                    ? "bg-emerald-500/[0.04]"
                    : ""
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <span
                  className={`mt-1 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-mono-tabular font-black shrink-0 ${
                    isWinner
                      ? "bg-emerald-500 text-white"
                      : "bg-[var(--bg)] text-[var(--muted)]"
                  }`}
                >
                  {idx + 1}
                </span>

                {meta && (
                  <PlayerAvatar
                    avatarId={meta.avatarId}
                    initials={meta.initials}
                    size="sm"
                    className="shrink-0 mt-0.5"
                  />
                )}

                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm">{a.nickname}</span>
                    {isSelf && (
                      <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400 font-bold">
                        YOU
                      </span>
                    )}
                    {a.teamId && (
                      <span className="text-[10px] font-mono-tabular text-[var(--muted)]">
                        Team {a.teamId}
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-mono-tabular px-2 py-0.5 rounded-full font-extrabold ${
                        VERDICT_BADGE_STYLES[verdict.tone]
                      }`}
                    >
                      {verdict.badge}
                    </span>
                    {a.hitLabel && (
                      <span className="text-[10px] font-mono-tabular text-emerald-600 dark:text-emerald-400 font-bold">
                        • {a.hitLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--muted)]">{verdict.message}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 pl-9 sm:pl-0 shrink-0 font-mono-tabular">
                <div className="text-right">
                  <div className="text-base font-black leading-tight">
                    {a.timedOut ? "Timed out" : `${a.elapsedSec.toFixed(2)}s`}
                  </div>
                  <div
                    className={`text-xs font-semibold ${
                      a.timedOut
                        ? "text-rose-500"
                        : a.absErrorSec <= 0.15
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-[var(--muted)]"
                    }`}
                  >
                    {a.timedOut ? "—" : formatStopwatchDelta(a.deltaSec)}
                  </div>
                </div>
                {a.pointsAwarded > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500 text-white text-xs font-black">
                    +{a.pointsAwarded}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
