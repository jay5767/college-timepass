import { useEffect, useRef, useState } from "react";
import {
  CircleDot,
  Crosshair,
  HelpCircle,
  LogOut,
  Palette,
  Scissors,
  SkipForward,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useTheme } from "../../context/ThemeContext";
import { useSound } from "../../context/SoundContext";
import { CountdownRing } from "../../components/CountdownRing";
import { HowToPlayModal } from "../../components/HowToPlayModal";
import {
  computeTargetZoom,
  renderAgarCanvas,
  type AgarRenderState,
  type InterpolatedVisualState,
} from "./renderer";

type AgarSkin = "solid" | "ring" | "target" | "stripes" | "spiral" | "grid";

interface AgarLeaderboardItem {
  playerId: string;
  nickname: string;
  mass: number;
  peakMass: number;
  kills: number;
  alive: boolean;
  isBot: boolean;
  color: string;
  rank: number;
}

interface AgarView extends AgarRenderState {
  mode: "timed" | "survival";
  maxCells: number;
  hostId: string;
  startedAt: number;
  endsAt: number;
  selfAlive: boolean;
  selfEliminated: boolean;
  selfRespawnAt: number | null;
  selfPeakMass: number;
  selfKills: number;
  selfCellCount: number;
  selfSkin: AgarSkin;
  selfColor: string;
  spectatingName: string | null;
  leaderboard: AgarLeaderboardItem[];
  recentEvents: Array<{ id: string; text: string; at: number }>;
}

const SKIN_OPTIONS: Array<{ id: AgarSkin; label: string }> = [
  { id: "solid", label: "Glow" },
  { id: "ring", label: "Ring" },
  { id: "target", label: "Core" },
  { id: "stripes", label: "Stripes" },
  { id: "spiral", label: "Spiral" },
  { id: "grid", label: "Grid" },
];

const COLOR_SWATCHES = [
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#f43f5e",
  "#f97316",
  "#eab308",
  "#10b981",
];

export function AgarPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom, getServerNow } = useSocket();
  const { theme } = useTheme();
  const { playSound } = useSound();

  const game = (room.gameView as AgarView | null | undefined) ?? null;

  const [howToOpen, setHowToOpen] = useState(false);
  const [skinOpen, setSkinOpen] = useState(false);
  const [respawnLeftSec, setRespawnLeftSec] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<AgarView | null>(null);
  const themeRef = useRef(theme);
  const interpRef = useRef<InterpolatedVisualState>({
    camX: 0,
    camY: 0,
    zoom: 1,
    cells: new Map(),
  });
  const pointerNormRef = useRef<{ nx: number; ny: number }>({ nx: 0, ny: 0 });
  const lastSteerSentRef = useRef<number>(0);
  const prevKillsRef = useRef<number>(0);
  const prevAliveRef = useRef<boolean>(true);

  gameRef.current = game;
  themeRef.current = theme;

  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const isSpectator = Boolean(self?.spectator);

  const meta =
    room.availableGames.find((g) => g.id === "agar-arena") ??
    PLANNED_GAME_CATALOG.find((g) => g.id === "agar-arena")!;

  // Sound cues on kills or getting absorbed
  useEffect(() => {
    if (!game) return;
    if (game.selfKills > prevKillsRef.current) {
      playSound("success");
    }
    prevKillsRef.current = game.selfKills;

    if (prevAliveRef.current && !game.selfAlive) {
      playSound("error");
    }
    prevAliveRef.current = game.selfAlive;
  }, [game, playSound]);

  // Respawn countdown timer
  useEffect(() => {
    if (!game?.selfRespawnAt || game.selfAlive) {
      setRespawnLeftSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, (game.selfRespawnAt! - getServerNow()) / 1000);
      setRespawnLeftSec(rem);
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [game?.selfRespawnAt, game?.selfAlive, getServerNow]);

  // 60 FPS requestAnimationFrame render loop + DPR resizing + throttled mouse steering
  useEffect(() => {
    let rafId = 0;

    const frame = () => {
      const canvas = canvasRef.current;
      const latest = gameRef.current;
      if (canvas && latest) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = Math.max(300, Math.floor(rect.width * dpr));
        const targetH = Math.max(240, Math.floor(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          renderAgarCanvas(
            ctx,
            rect.width,
            rect.height,
            latest,
            interpRef.current,
            themeRef.current === "dark"
          );
          ctx.restore();
        }

        // Send world target coordinates continuously while alive (~15 Hz)
        const nowPerf = performance.now();
        if (latest.selfAlive && !isSpectator && nowPerf - lastSteerSentRef.current >= 68) {
          lastSteerSentRef.current = nowPerf;
          const zoom = interpRef.current.zoom || computeTargetZoom(latest.selfMass || 24, rect.width);
          const worldX = interpRef.current.camX + (pointerNormRef.current.nx * (rect.width / 2)) / zoom;
          const worldY = interpRef.current.camY + (pointerNormRef.current.ny * (rect.height / 2)) / zoom;
          void sendAction("set_target", { x: worldX, y: worldY });
        }
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [isSpectator, sendAction]);

  // Keyboard controls: Space = Split, W = Eject mass
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat && gameRef.current?.selfAlive && !isSpectator) {
          playSound("tap");
          void sendAction("split");
        }
      } else if (e.key === "w" || e.key === "W") {
        e.preventDefault();
        if (gameRef.current?.selfAlive && !isSpectator) {
          playSound("tap");
          void sendAction("eject");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSpectator, playSound, sendAction]);

  if (!game) return null;

  const totalSec = Math.max(1, Math.round((game.endsAt - game.startedAt) / 1000));

  function updatePointerFromClient(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((clientY - rect.top) / rect.height - 0.5) * 2;
    pointerNormRef.current = {
      nx: Math.max(-1.2, Math.min(1.2, nx)),
      ny: Math.max(-1.2, Math.min(1.2, ny)),
    };
  }

  return (
    <div className="ctp-container py-4 space-y-3">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 font-semibold">
              <CircleDot className="w-3 h-3" /> Agar Arena
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--text)]">
              {game.mode === "survival" ? "Last Cell Standing" : "Timed Blitz"}
            </span>
            <span
              data-testid="agar-mass-badge"
              className="px-2.5 py-0.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold"
            >
              Mass {game.selfMass} · Cells {game.selfCellCount}/{game.maxCells}
            </span>
          </div>
          <p className="text-xs text-[var(--muted)]">
            Move mouse / drag to steer · <kbd className="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] font-mono-tabular">Space</kbd> Split · <kbd className="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] font-mono-tabular">W</kbd> Eject mass
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CountdownRing deadline={game.endsAt} totalSeconds={totalSec} size={50} />
          {!isSpectator && (
            <button
              type="button"
              onClick={() => setSkinOpen((s) => !s)}
              className="ctp-btn-secondary min-h-[38px] px-3 py-1.5 text-xs gap-1.5"
            >
              <Palette className="w-4 h-4" />
              <span>Skin</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setHowToOpen(true)}
            className="ctp-btn-secondary min-h-[38px] px-3 py-1.5 text-xs gap-1.5"
          >
            <HelpCircle className="w-4 h-4" />
            <span className="hidden sm:inline">How to play</span>
          </button>
          {isHost && (
            <button
              type="button"
              onClick={() => sendAction("end_match")}
              className="ctp-btn-secondary min-h-[38px] px-3 py-1.5 text-xs gap-1.5"
            >
              <SkipForward className="w-4 h-4" />
              <span>End Match</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => leaveRoom()}
            className="ctp-btn-secondary min-h-[38px] px-3 py-1.5 text-xs gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </div>

      {/* Optional Skin & Color Selector Popover */}
      {skinOpen && !isSpectator && (
        <div className="ctp-card-solid p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold mr-1">Pattern:</span>
            {SKIN_OPTIONS.map((sk) => (
              <button
                key={sk.id}
                type="button"
                onClick={() => sendAction("set_skin", { skin: sk.id })}
                className={`px-2.5 py-1 rounded-lg border text-xs font-medium ${
                  game.selfSkin === sk.id
                    ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                {sk.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold mr-1">Color:</span>
            {COLOR_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Color ${hex}`}
                onClick={() => sendAction("set_skin", { color: hex })}
                style={{ backgroundColor: hex }}
                className={`w-6 h-6 rounded-full border-2 ${
                  game.selfColor === hex ? "border-[var(--text)] scale-110" : "border-transparent"
                }`}
              />
            ))}
          </div>
        </div>
      )}

      {/* Main Arena Canvas + Overlays */}
      <div className="relative w-full h-[64vh] min-h-[420px] max-h-[680px] rounded-2xl border border-[var(--border)] overflow-hidden bg-[var(--surface)] select-none">
        <canvas
          ref={canvasRef}
          data-testid="agar-canvas"
          onPointerMove={(e) => updatePointerFromClient(e.clientX, e.clientY)}
          onPointerDown={(e) => updatePointerFromClient(e.clientX, e.clientY)}
          className="w-full h-full block touch-none cursor-crosshair"
        />

        {/* Top-Left Live Stats HUD */}
        <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-2 max-w-[210px]">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur px-3 py-2 text-xs space-y-1">
            <div className="flex items-center justify-between gap-4 font-mono-tabular">
              <span className="text-[var(--muted)]">Peak Mass</span>
              <span className="font-bold">{game.selfPeakMass}</span>
            </div>
            <div className="flex items-center justify-between gap-4 font-mono-tabular">
              <span className="text-[var(--muted)]">Absorbs</span>
              <span className="font-bold">{game.selfKills}</span>
            </div>
          </div>

          {game.recentEvents.length > 0 && (
            <div className="hidden sm:flex flex-col gap-1">
              {game.recentEvents.slice(0, 3).map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)]/80 backdrop-blur px-2.5 py-1 text-[11px] text-[var(--muted)] truncate"
                >
                  {ev.text}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top-Right Live Leaderboard HUD */}
        <div
          data-testid="agar-leaderboard"
          className="pointer-events-none absolute top-3 right-3 w-44 sm:w-52 rounded-xl border border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur p-2.5 space-y-1.5"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--muted)] font-semibold">
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            <span>Leaderboard</span>
          </div>
          <div className="space-y-1">
            {game.leaderboard.slice(0, 6).map((row) => (
              <div
                key={row.playerId}
                className={`flex items-center justify-between gap-2 text-xs px-1.5 py-0.5 rounded ${
                  row.playerId === room.selfId ? "bg-cyan-500/15 font-bold" : ""
                } ${!row.alive ? "opacity-50 line-through" : ""}`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <span className="font-mono-tabular text-[10px] text-[var(--muted)] w-4">
                    #{row.rank}
                  </span>
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: row.color }}
                  />
                  <span className="truncate">{row.nickname}</span>
                </span>
                <span className="font-mono-tabular text-[11px] shrink-0">{row.mass}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Center Respawn / Spectator Overlay */}
        {!game.selfAlive && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-center px-4">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur px-5 py-3.5 text-center space-y-1 shadow-sm">
              <div className="text-sm font-bold flex items-center justify-center gap-1.5">
                <Crosshair className="w-4 h-4 text-rose-500" />
                {isSpectator || game.selfEliminated ? (
                  <span>Spectating {game.spectatingName ?? "Arena"}</span>
                ) : (
                  <span>Absorbed! Respawning in {respawnLeftSec.toFixed(1)}s</span>
                )}
              </div>
              <p className="text-xs text-[var(--muted)]">
                Peak mass: {game.selfPeakMass} · Absorbs: {game.selfKills}
              </p>
            </div>
          </div>
        )}

        {/* Bottom-Right Mobile/Click Action Buttons */}
        {game.selfAlive && !isSpectator && (
          <div className="absolute bottom-3 right-3 flex items-center gap-2">
            <button
              type="button"
              data-testid="agar-eject-btn"
              onClick={() => {
                playSound("tap");
                void sendAction("eject");
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur text-xs font-semibold flex items-center gap-1.5 hover:border-[var(--text)] active:scale-95 transition"
            >
              <Zap className="w-4 h-4 text-amber-500" />
              <span>Eject (W)</span>
            </button>
            <button
              type="button"
              data-testid="agar-split-btn"
              onClick={() => {
                playSound("tap");
                void sendAction("split");
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--text)] text-[var(--bg)] text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition"
            >
              <Scissors className="w-4 h-4" />
              <span>Split (Space)</span>
            </button>
          </div>
        )}
      </div>

      {/* Footer note */}
      <div className="flex items-center justify-between text-xs text-[var(--muted)]">
        <span className="inline-flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
          Tip: Eject mass (<kbd className="px-1 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] font-mono-tabular">W</kbd>) into green viruses 5 times to fire a spike toward bigger rivals!
        </span>
      </div>

      <HowToPlayModal
        open={howToOpen}
        onClose={() => setHowToOpen(false)}
        gameName={meta.name}
        info={meta.howToPlay}
      />
    </div>
  );
}
