import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LogOut, RotateCw, Shield, Zap } from "lucide-react";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useTheme } from "../../context/ThemeContext";
import { interpolateView, renderFootballCanvas } from "./renderer";
import type { FootballView, PowerUpKind, TimedSnapshot } from "./types";
import { useFootballInput, type FootballInputPayload } from "./useFootballInput";

const POWER_UP_LABELS: Record<PowerUpKind, string> = {
  powerful_strike: "Power Strike",
  speed_boost: "Speed Boost",
  magnet_foot: "Magnet Foot",
  freeze_blast: "Freeze Blast",
  wall_breaker: "Wall Breaker",
};

function formatClock(sec: number | null): string {
  if (sec === null) return "--:--";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function FootballPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom } = useSocket();
  const { theme } = useTheme();
  const view = room.gameView as FootballView | null;
  const selfId = room.selfId;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevSnapRef = useRef<TimedSnapshot | null>(null);
  const currSnapRef = useRef<TimedSnapshot | null>(null);

  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);

  // Detect touch device & portrait orientation
  useEffect(() => {
    const check = () => {
      const coarse =
        window.matchMedia?.("(pointer: coarse)").matches ||
        "ontouchstart" in window ||
        navigator.maxTouchPoints > 0;
      setIsTouchDevice(coarse);
      setIsPortraitMobile(coarse && window.innerHeight > window.innerWidth);
    };
    check();
    window.addEventListener("resize", check);
    window.addEventListener("orientationchange", check);
    return () => {
      window.removeEventListener("resize", check);
      window.removeEventListener("orientationchange", check);
    };
  }, []);

  // Attempt Screen Orientation API landscape lock on mobile
  useEffect(() => {
    if (!isTouchDevice) return;
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orientation && typeof orientation.lock === "function") {
      orientation.lock("landscape").catch(() => {
        // Fallback overlay handles devices/browsers that disallow orientation lock
      });
    }
  }, [isTouchDevice]);

  // Record incoming server snapshots for smooth 60fps interpolation
  useEffect(() => {
    if (!view) return;
    const now = performance.now();
    if (currSnapRef.current) {
      prevSnapRef.current = currSnapRef.current;
    }
    currSnapRef.current = { receivedAt: now, view };
  }, [view]);

  const handleSendInput = useCallback(
    (payload: FootballInputPayload) => {
      void sendAction("input", payload);
    },
    [sendAction]
  );

  const canControl = Boolean(view && view.phase === "PLAY" && !isPortraitMobile);
  const {
    kickCharge,
    joystickUI,
    beginKickCharge,
    releaseKickCharge,
    triggerPowerUp,
    onJoystickTouchStart,
    onJoystickTouchMove,
    onJoystickTouchEnd,
  } = useFootballInput({
    enabled: canControl,
    onSendInput: handleSendInput,
  });

  const kickChargeRef = useRef(0);
  kickChargeRef.current = kickCharge;

  // 60fps Canvas render loop
  useEffect(() => {
    let rafId = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      const curr = currSnapRef.current;
      if (canvas && container && curr) {
        const rect = container.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.max(200, Math.floor(rect.width * dpr));
        const targetH = Math.max(150, Math.floor(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const interp = interpolateView(prevSnapRef.current, curr, performance.now());
          renderFootballCanvas(
            ctx,
            canvas.width,
            canvas.height,
            interp,
            selfId,
            kickChargeRef.current,
            theme
          );
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [selfId, theme]);

  const selfPlayer = useMemo(
    () => view?.players.find((p) => p.id === selfId) ?? null,
    [selfId, view?.players]
  );

  if (!view) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg)] text-[var(--text)]">
        Loading Football arena...
      </div>
    );
  }

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)] select-none">
      {/* Top Scoreboard & Timer */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs sm:px-5 sm:text-sm">
        <div className="flex items-center gap-3 overflow-x-auto">
          {view.mode === "2v2" ? (
            <div className="flex items-center gap-2 font-semibold">
              <span className="rounded-md border border-[var(--border)] px-2.5 py-1">
                Team A: <span className="text-[#2563eb]">{view.teamScores.A}</span>
              </span>
              <span className="text-[var(--text-muted)]">vs</span>
              <span className="rounded-md border border-[var(--border)] px-2.5 py-1">
                Team B: <span className="text-[#2563eb]">{view.teamScores.B}</span>
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {view.players.map((p) => (
                <span
                  key={p.id}
                  className={`rounded-md border px-2 py-1 font-medium ${
                    p.id === selfId ? "border-[#2563eb] text-[#2563eb]" : "border-[var(--border)]"
                  } ${p.eliminated ? "opacity-40 line-through" : ""}`}
                >
                  {p.nickname}
                  {p.isBot ? " [BOT]" : ""}:{" "}
                  {view.ffaScoringRule === "lives" ? `${p.lives}♥` : `${p.score}`}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="rounded-md border border-[var(--border)] px-2.5 py-1 font-mono font-semibold">
            {view.goalTarget !== null
              ? `First to ${view.goalTarget}`
              : formatClock(view.timeLeftSec)}
          </div>

          {view.mode === "2v2" && view.teamAssignment === "manual" && (
            <button
              type="button"
              onClick={() => void sendAction("switch_team")}
              className="flex min-h-[36px] items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1 text-xs font-medium hover:border-[#2563eb]"
            >
              <Shield className="h-3.5 w-3.5" />
              Switch Team
            </button>
          )}

          <button
            type="button"
            onClick={() => void leaveRoom()}
            className="flex min-h-[36px] items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1 text-xs font-medium hover:border-[#2563eb]"
            aria-label="Leave Room"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </header>

      {/* Arena Canvas Container */}
      <div ref={containerRef} className="relative flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          onMouseDown={() => !isTouchDevice && beginKickCharge()}
          onMouseUp={() => !isTouchDevice && releaseKickCharge()}
          className="block h-full w-full cursor-crosshair touch-none"
        />

        {/* Desktop controls hint + held power-up badge */}
        {!isTouchDevice && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)]/90 px-3 py-1.5 text-xs text-[var(--text-muted)]">
            <span>Move: WASD / Arrows</span>
            <span>•</span>
            <span>Kick: Space / Click (hold for power)</span>
            <span>•</span>
            <span>
              Power (Shift / Q):{" "}
              <strong className="text-[var(--text)]">
                {selfPlayer?.heldPowerUp ? POWER_UP_LABELS[selfPlayer.heldPowerUp] : "None"}
              </strong>
            </span>
          </div>
        )}

        {/* Goal Pause Banner */}
        {view.phase === "GOAL_PAUSE" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-xl border border-[#2563eb] bg-[var(--surface)]/95 px-6 py-4 text-center shadow-lg">
              <div className="text-2xl font-bold tracking-tight text-[#2563eb]">GOAL!</div>
              <div className="mt-1 text-sm font-medium">
                {view.lastScorerName ? `Scored by ${view.lastScorerName}` : "Resetting kickoff..."}
              </div>
            </div>
          </div>
        )}

        {/* Mobile Multi-Touch Controls */}
        {isTouchDevice && !isPortraitMobile && (
          <>
            {/* Left-side touch joystick zone */}
            <div
              onTouchStart={onJoystickTouchStart}
              onTouchMove={onJoystickTouchMove}
              onTouchEnd={onJoystickTouchEnd}
              onTouchCancel={onJoystickTouchEnd}
              className="absolute inset-y-0 left-0 w-1/2 touch-none"
            >
              {joystickUI.active ? (
                <>
                  <div
                    className="pointer-events-none fixed h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--text-muted)]/60 bg-[var(--surface)]/30"
                    style={{ left: joystickUI.baseX, top: joystickUI.baseY }}
                  />
                  <div
                    className="pointer-events-none fixed h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#2563eb]/90 shadow"
                    style={{ left: joystickUI.knobX, top: joystickUI.knobY }}
                  />
                </>
              ) : (
                <div className="pointer-events-none absolute bottom-5 left-5 flex h-20 w-20 items-center justify-center rounded-full border-2 border-dashed border-[var(--text-muted)]/40 text-[10px] font-medium text-[var(--text-muted)]">
                  MOVE
                </div>
              )}
            </div>

            {/* Right-side Power & Kick buttons (each >= 44px) */}
            <div className="absolute bottom-5 right-5 flex flex-col items-center gap-3">
              <button
                type="button"
                onTouchStart={(e) => {
                  e.preventDefault();
                  triggerPowerUp();
                }}
                disabled={!selfPlayer?.heldPowerUp}
                className="flex h-12 min-h-[48px] w-24 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/90 px-3 text-xs font-semibold disabled:opacity-40 active:scale-95"
              >
                <Zap className="h-4 w-4 text-[#2563eb]" />
                <span>{selfPlayer?.heldPowerUp ? "USE" : "POWER"}</span>
              </button>

              <button
                type="button"
                onTouchStart={(e) => {
                  e.preventDefault();
                  beginKickCharge();
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  releaseKickCharge();
                }}
                onTouchCancel={() => releaseKickCharge()}
                className="flex h-20 min-h-[48px] w-20 items-center justify-center rounded-full border-2 border-[#2563eb] bg-[#2563eb] text-sm font-bold text-white shadow-md active:scale-95"
              >
                {kickCharge > 0 ? `${Math.round(kickCharge * 100)}%` : "KICK"}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Portrait Mobile Orientation Overlay */}
      {isPortraitMobile && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[var(--bg)] px-6 text-center">
          <RotateCw className="h-12 w-12 animate-spin text-[#2563eb]" style={{ animationDuration: "3s" }} />
          <h2 className="text-xl font-bold">Rotate Your Device</h2>
          <p className="max-w-xs text-sm text-[var(--text-muted)]">
            Football is played in landscape mode. Turn your phone sideways to resume automatically.
          </p>
        </div>
      )}
    </div>
  );
}
