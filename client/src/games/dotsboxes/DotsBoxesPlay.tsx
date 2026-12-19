import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { HelpCircle, LogOut, Sparkles, Timer, Wifi, WifiOff } from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";

interface DotsPlayerPublic {
  playerId: string;
  nickname: string;
  initials: string;
  avatarId?: string;
  seatIndex: number;
  colorHex: string;
  colorName: string;
  score: number;
  currentChain: number;
  longestChain: number;
  connected: boolean;
  isTurn: boolean;
}

interface DotsLastMovePublic {
  orientation: "h" | "v";
  r: number;
  c: number;
  playerId: string;
  capturedBoxes: Array<{ r: number; c: number }>;
  at: number;
}

interface DotsView {
  phase: "PLAYING" | "GAME_OVER";
  rows: number;
  cols: number;
  boardSize: string;
  turnTimerSec: number;
  turnDeadlineAt: number | null;
  activePlayerId: string;
  totalBoxes: number;
  capturedTotal: number;
  totalMoves: number;
  lastMove: DotsLastMovePublic | null;
  hEdges: Array<Array<string | null>>;
  vEdges: Array<Array<string | null>>;
  boxes: Array<Array<string | null>>;
  players: DotsPlayerPublic[];
  winnerIds: string[];
  isTie: boolean;
}

const DOT_SPACING = 56;
const PAD = 26;

export function DotsBoxesPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom, getServerNow } = useSocket();
  const { playSound } = useSound();
  const game = (room.gameView as DotsView | null | undefined) ?? null;

  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [howToOpen, setHowToOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!game || !game.turnDeadlineAt) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const rem = Math.max(0, Math.ceil((game.turnDeadlineAt! - getServerNow()) / 1000));
      setSecondsLeft(rem);
    };
    update();
    const id = window.setInterval(update, 200);
    return () => window.clearInterval(id);
  }, [game?.turnDeadlineAt, getServerNow]);

  useEffect(() => {
    if (!game?.lastMove) return;
    if (game.lastMove.capturedBoxes.length > 0) {
      playSound("success");
    } else {
      playSound("tap");
    }
  }, [game?.lastMove?.at, playSound]);

  if (!game) return null;

  const self = room.players.find((p) => p.id === room.selfId);
  const isSpectator = Boolean(self?.spectator);
  const activePlayer =
    game.players.find((p) => p.playerId === game.activePlayerId) ?? game.players[0]!;
  const myPlayer = game.players.find((p) => p.playerId === room.selfId) ?? null;
  const isMyTurn = Boolean(myPlayer && !isSpectator && game.activePlayerId === room.selfId && game.phase === "PLAYING");

  const playersById: Record<string, DotsPlayerPublic> = {};
  for (const p of game.players) {
    playersById[p.playerId] = p;
  }

  const meta =
    room.availableGames.find((g) => g.id === "dots-and-boxes") ??
    PLANNED_GAME_CATALOG.find((g) => g.id === "dots-and-boxes")!;

  const svgWidth = PAD * 2 + game.cols * DOT_SPACING;
  const svgHeight = PAD * 2 + game.rows * DOT_SPACING;

  async function drawLine(orientation: "h" | "v", r: number, c: number) {
    if (!isMyTurn) return;
    setErrorMsg(null);
    const res = await sendAction("DRAW_LINE", { orientation, r, c });
    if (!res.ok && res.error) {
      setErrorMsg(res.error);
      playSound("error");
    }
  }

  function renderPlayerCard(p: DotsPlayerPublic, compactMobile = false) {
    return (
      <div
        key={p.playerId}
        data-testid={`dots-player-${p.playerId}`}
        style={{
          borderColor: p.isTurn ? p.colorHex : undefined,
          boxShadow: p.isTurn ? `0 0 14px ${p.colorHex}45` : undefined,
        }}
        className={`rounded-xl border px-3 py-2 bg-[var(--surface)] transition ${
          p.isTurn ? "border-2" : "border-[var(--border)]"
        } ${!p.connected ? "opacity-60" : ""} ${
          compactMobile ? "min-w-[144px] shrink-0 snap-start" : ""
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-3 h-3 rounded-full shrink-0 border border-white/50 shadow-sm"
              style={{ backgroundColor: p.colorHex }}
              title={p.colorName}
            />
            <PlayerAvatar
              initials={p.initials}
              avatarId={p.avatarId}
              size="sm"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate flex items-center gap-1">
                <span className="truncate">{p.nickname}</span>
                {p.playerId === room.selfId && (
                  <span className="text-[10px] text-[var(--muted)]">(You)</span>
                )}
              </div>
              <div className="flex items-center gap-1 text-[10px] text-[var(--muted)]">
                {p.connected ? (
                  <>
                    <Wifi className="w-2.5 h-2.5 text-emerald-500" />
                    <span>{p.isTurn ? "Playing" : "Online"}</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-2.5 h-2.5 text-rose-500" />
                    <span>Disconnected</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div
              data-testid={`dots-score-${p.playerId}`}
              className="text-base font-extrabold font-mono-tabular leading-none"
            >
              {p.score}
            </div>
            <div className="text-[9px] text-[var(--muted)] uppercase font-semibold">boxes</div>
          </div>
        </div>

        {p.isTurn && (
          <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px] font-bold">
            <span
              className="px-2 py-0.5 rounded-full text-white"
              style={{ backgroundColor: p.colorHex }}
            >
              {p.playerId === room.selfId ? "Your Turn" : "Turn"}
            </span>
            {p.currentChain > 0 && (
              <span className="inline-flex items-center gap-0.5 text-amber-500 font-extrabold">
                <Sparkles className="w-3 h-3" /> Chain ×{p.currentChain}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="ctp-container py-4 space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="w-4 h-4 rounded-full border border-white/60 shadow-sm shrink-0"
            style={{ backgroundColor: activePlayer.colorHex }}
          />
          <div>
            <div
              data-testid="dots-turn-banner"
              className="text-sm sm:text-base font-bold flex items-center gap-2 flex-wrap"
            >
              {game.phase === "GAME_OVER" ? (
                <span>
                  {game.isTie
                    ? "Match Ended in a Tie!"
                    : `${game.winnerIds.map((id) => playersById[id]?.nickname).join(" & ")} Won!`}
                </span>
              ) : isSpectator ? (
                <span>Spectating · {activePlayer.nickname}&apos;s Turn</span>
              ) : isMyTurn ? (
                <span className="text-emerald-600 dark:text-emerald-400">
                  {activePlayer.currentChain > 0
                    ? "Box Captured! Your Extra Turn!"
                    : "Your Turn — Draw a Line"}
                </span>
              ) : (
                <span>Waiting for {activePlayer.nickname}&apos;s move…</span>
              )}
            </div>
            <div className="text-xs text-[var(--muted)] font-mono-tabular">
              Grid {game.boardSize} • {game.capturedTotal}/{game.totalBoxes} boxes captured •{" "}
              {game.players.length} players
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {secondsLeft !== null && game.phase === "PLAYING" && (
            <div
              data-testid="dots-timer"
              className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] font-mono-tabular text-xs font-bold flex items-center gap-1.5"
            >
              <Timer className="w-3.5 h-3.5 text-amber-500" />
              <span>{secondsLeft}s</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setHowToOpen(true)}
            className="ctp-btn-secondary min-h-[38px] px-3 py-1.5 text-xs"
          >
            <HelpCircle className="w-4 h-4" />
            <span className="hidden sm:inline">How to Play</span>
          </button>
          <button
            type="button"
            onClick={() => leaveRoom()}
            className="ctp-btn-secondary min-h-[38px] px-3 py-1.5 text-xs"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </div>

      {/* Mobile Horizontal Scrollable 2-8P Scoreboard */}
      <div
        data-testid="dots-mobile-scoreboard"
        className="flex lg:hidden gap-2.5 overflow-x-auto pb-1.5 snap-x"
      >
        {game.players.map((p) => renderPlayerCard(p, true))}
      </div>

      {/* Main Layout: Responsive SVG Board + Desktop 2-8P Side Scoreboard */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,620px)_1fr] gap-5 items-start">
        <div className="ctp-card-solid p-3 sm:p-5 flex flex-col items-center justify-center">
          <svg
            data-testid="dots-board-svg"
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full max-w-[560px] h-auto select-none touch-manipulation"
          >
            {/* 1. Captured & Open Box Regions */}
            {Array.from({ length: game.rows }).map((_, r) =>
              Array.from({ length: game.cols }).map((__, c) => {
                const ownerId = game.boxes[r]![c];
                const owner = ownerId ? playersById[ownerId] : null;
                const x = PAD + c * DOT_SPACING;
                const y = PAD + r * DOT_SPACING;
                const isJustCaptured = Boolean(
                  game.lastMove?.capturedBoxes.some((b) => b.r === r && b.c === c)
                );

                return (
                  <g key={`box-${r}-${c}`} data-testid={`dots-box-${r}-${c}`}>
                    {owner && (
                      <motion.rect
                        initial={isJustCaptured ? { scale: 0.65, opacity: 0 } : false}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.24, ease: "easeOut" }}
                        x={x + 4}
                        y={y + 4}
                        width={DOT_SPACING - 8}
                        height={DOT_SPACING - 8}
                        rx={8}
                        fill={owner.colorHex}
                        fillOpacity={0.22}
                        stroke={owner.colorHex}
                        strokeOpacity={0.5}
                        strokeWidth={1.5}
                        style={{
                          transformOrigin: `${x + DOT_SPACING / 2}px ${y + DOT_SPACING / 2}px`,
                        }}
                      />
                    )}
                    {owner && (
                      <text
                        x={x + DOT_SPACING / 2}
                        y={y + DOT_SPACING / 2 + 4.5}
                        textAnchor="middle"
                        fill={owner.colorHex}
                        fontSize={game.cols >= 8 ? "12" : "14"}
                        fontWeight="800"
                        className="pointer-events-none font-mono-tabular"
                      >
                        {owner.initials}
                      </text>
                    )}
                  </g>
                );
              })
            )}

            {/* 2. Horizontal Edges */}
            {Array.from({ length: game.rows + 1 }).map((_, r) =>
              Array.from({ length: game.cols }).map((__, c) => {
                const drawerId = game.hEdges[r]![c];
                const drawer = drawerId ? playersById[drawerId] : null;
                const x1 = PAD + c * DOT_SPACING;
                const x2 = x1 + DOT_SPACING;
                const y = PAD + r * DOT_SPACING;
                const key = `h-${r}-${c}`;
                const isLast =
                  game.lastMove?.orientation === "h" &&
                  game.lastMove.r === r &&
                  game.lastMove.c === c;
                const isHover = hoveredEdge === key && !drawer && isMyTurn;

                return (
                  <g key={key}>
                    {isLast && drawer && (
                      <line
                        x1={x1}
                        y1={y}
                        x2={x2}
                        y2={y}
                        stroke={drawer.colorHex}
                        strokeWidth={13}
                        strokeOpacity={0.28}
                        strokeLinecap="round"
                      />
                    )}
                    <line
                      x1={x1}
                      y1={y}
                      x2={x2}
                      y2={y}
                      stroke={
                        drawer
                          ? drawer.colorHex
                          : isHover && myPlayer
                          ? myPlayer.colorHex
                          : "var(--border)"
                      }
                      strokeOpacity={drawer ? 1 : isHover ? 0.72 : 0.7}
                      strokeWidth={drawer ? 6.5 : isHover ? 5.5 : 2.5}
                      strokeDasharray={drawer || isHover ? undefined : "4 5"}
                      strokeLinecap="round"
                      className="transition-all duration-150"
                    />
                    {/* Wide interactive hitbox for touch & click */}
                    <line
                      data-testid={`dots-edge-h-${r}-${c}`}
                      data-drawn={drawer ? "true" : "false"}
                      x1={x1 + 6}
                      y1={y}
                      x2={x2 - 6}
                      y2={y}
                      stroke="transparent"
                      strokeWidth={22}
                      onMouseEnter={() => {
                        if (!drawer && isMyTurn) setHoveredEdge(key);
                      }}
                      onMouseLeave={() => {
                        if (hoveredEdge === key) setHoveredEdge(null);
                      }}
                      onClick={() => {
                        if (!drawer && isMyTurn) void drawLine("h", r, c);
                      }}
                      style={{ cursor: !drawer && isMyTurn ? "pointer" : "default" }}
                    />
                  </g>
                );
              })
            )}

            {/* 3. Vertical Edges */}
            {Array.from({ length: game.rows }).map((_, r) =>
              Array.from({ length: game.cols + 1 }).map((__, c) => {
                const drawerId = game.vEdges[r]![c];
                const drawer = drawerId ? playersById[drawerId] : null;
                const x = PAD + c * DOT_SPACING;
                const y1 = PAD + r * DOT_SPACING;
                const y2 = y1 + DOT_SPACING;
                const key = `v-${r}-${c}`;
                const isLast =
                  game.lastMove?.orientation === "v" &&
                  game.lastMove.r === r &&
                  game.lastMove.c === c;
                const isHover = hoveredEdge === key && !drawer && isMyTurn;

                return (
                  <g key={key}>
                    {isLast && drawer && (
                      <line
                        x1={x}
                        y1={y1}
                        x2={x}
                        y2={y2}
                        stroke={drawer.colorHex}
                        strokeWidth={13}
                        strokeOpacity={0.28}
                        strokeLinecap="round"
                      />
                    )}
                    <line
                      x1={x}
                      y1={y1}
                      x2={x}
                      y2={y2}
                      stroke={
                        drawer
                          ? drawer.colorHex
                          : isHover && myPlayer
                          ? myPlayer.colorHex
                          : "var(--border)"
                      }
                      strokeOpacity={drawer ? 1 : isHover ? 0.72 : 0.7}
                      strokeWidth={drawer ? 6.5 : isHover ? 5.5 : 2.5}
                      strokeDasharray={drawer || isHover ? undefined : "4 5"}
                      strokeLinecap="round"
                      className="transition-all duration-150"
                    />
                    {/* Wide interactive hitbox for touch & click */}
                    <line
                      data-testid={`dots-edge-v-${r}-${c}`}
                      data-drawn={drawer ? "true" : "false"}
                      x1={x}
                      y1={y1 + 6}
                      x2={x}
                      y2={y2 - 6}
                      stroke="transparent"
                      strokeWidth={22}
                      onMouseEnter={() => {
                        if (!drawer && isMyTurn) setHoveredEdge(key);
                      }}
                      onMouseLeave={() => {
                        if (hoveredEdge === key) setHoveredEdge(null);
                      }}
                      onClick={() => {
                        if (!drawer && isMyTurn) void drawLine("v", r, c);
                      }}
                      style={{ cursor: !drawer && isMyTurn ? "pointer" : "default" }}
                    />
                  </g>
                );
              })
            )}

            {/* 4. Grid Dots */}
            {Array.from({ length: game.rows + 1 }).map((_, r) =>
              Array.from({ length: game.cols + 1 }).map((__, c) => (
                <circle
                  key={`dot-${r}-${c}`}
                  cx={PAD + c * DOT_SPACING}
                  cy={PAD + r * DOT_SPACING}
                  r={game.cols >= 8 ? 4.8 : 5.6}
                  fill="var(--text)"
                  className="pointer-events-none"
                />
              ))
            )}
          </svg>

          {errorMsg && (
            <div className="mt-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-500 font-medium">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Desktop Compact Multi-Player Scoreboard (supports up to 8 players cleanly) */}
        <aside className="hidden lg:block space-y-3" data-testid="dots-desktop-scoreboard">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
            Scoreboard ({game.players.length} Players)
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
            {game.players.map((p) => renderPlayerCard(p, false))}
          </div>
        </aside>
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
