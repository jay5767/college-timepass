import { useEffect, useRef, useState, type MouseEvent } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  HelpCircle,
  Lightbulb,
  Lock,
  LogOut,
  Search,
  SkipForward,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { CountdownRing } from "../../components/CountdownRing";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";

interface NormalizedBox {
  normX: number;
  normY: number;
  normRadius: number;
}

interface FoundDiffItem {
  id: string;
  label: string;
  kind: string;
  description: string;
  normX: number;
  normY: number;
  normRadius: number;
  foundById: string;
  foundByName: string;
  firstClaimed: boolean;
  foundAt: number;
  hitboxes: NormalizedBox[];
}

interface RevealDiffItem {
  id: string;
  label: string;
  kind: string;
  description: string;
  normX: number;
  normY: number;
  normRadius: number;
  foundById: string | null;
  foundByName: string | null;
  hitboxes: NormalizedBox[];
}

interface SpotHint {
  id: string;
  normX: number;
  normY: number;
  normRadius: number;
}

interface SpotFeedItem {
  id: string;
  playerId: string;
  playerName: string;
  message: string;
  kind: "found" | "miss" | "hint" | "claimed";
  timestamp: number;
}

interface SpotScoreboardRow {
  playerId: string;
  nickname: string;
  score: number;
  foundCount: number;
  firstFinds: number;
  wrongClicks: number;
  connected: boolean;
}

interface SpotView {
  mode: "coop" | "race";
  difficulty: "easy" | "medium" | "hard";
  pictureStyle?: "curated" | "photos" | "illustrated";
  phase: "PLAY" | "ROUND_REVEAL";
  roundNumber: number;
  totalRounds: number;
  phaseStartedAt: number;
  phaseEndsAt: number;
  hostId: string;
  sceneName: string;
  attribution?: string | null;
  imageUrlA?: string | null;
  imageUrlB?: string | null;
  width: number;
  height: number;
  svgA: string;
  svgB: string;
  totalDifferences: number;
  foundDifferences: FoundDiffItem[];
  allDifferences?: RevealDiffItem[];
  hints: SpotHint[];
  hintsRemaining: number;
  penaltySeconds: number;
  lockoutUntil: number;
  feed: SpotFeedItem[];
  scoreboard: SpotScoreboardRow[];
}

interface RippleMark {
  id: number;
  normX: number;
  normY: number;
}

const MUTATION_LABEL: Record<string, string> = {
  remove: "Removed",
  add: "Added",
  move: "Moved",
  resize: "Resized",
  recolor: "Recolored",
  flip: "Flipped",
  replace: "Swapped",
  curated_edit: "Object Change",
  photo_recolor: "Color Shift",
  photo_flip: "Mirrored",
  photo_erase: "Retouched",
  photo_zoom: "Zoomed",
  photo_bw: "Desaturated",
  photo_bright: "Exposure",
};

export function SpotPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom, getServerNow } = useSocket();
  const { playSound } = useSound();
  const game = (room.gameView as SpotView | null | undefined) ?? null;

  const [howToOpen, setHowToOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [ripples, setRipples] = useState<RippleMark[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockRemainingMs, setLockRemainingMs] = useState(0);

  const prevFoundCount = useRef(0);
  const prevWrongCount = useRef(0);

  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const isSpectator = Boolean(self?.spectator);

  const meta =
    room.availableGames.find((g) => g.id === "spot-the-difference") ??
    PLANNED_GAME_CATALOG.find((g) => g.id === "spot-the-difference")!;

  useEffect(() => {
    setErrorMsg(null);
    prevFoundCount.current = 0;
    prevWrongCount.current = 0;
  }, [game?.roundNumber, game?.phase]);

  useEffect(() => {
    if (!game) return;
    if (game.foundDifferences.length > prevFoundCount.current) {
      playSound("success");
    }
    prevFoundCount.current = game.foundDifferences.length;

    const myRow = game.scoreboard.find((r) => r.playerId === room.selfId);
    const wrongs = myRow?.wrongClicks ?? 0;
    if (wrongs > prevWrongCount.current) {
      playSound("error");
    }
    prevWrongCount.current = wrongs;
  }, [game, room.selfId, playSound]);

  useEffect(() => {
    if (!game?.lockoutUntil || game.mode !== "race") {
      setLockRemainingMs(0);
      return;
    }
    const update = () => {
      const rem = Math.max(0, game.lockoutUntil - getServerNow());
      setLockRemainingMs(rem);
    };
    update();
    const id = setInterval(update, 100);
    return () => clearInterval(id);
  }, [game?.lockoutUntil, game?.mode, getServerNow]);

  if (!game) return null;

  const isLocked = game.mode === "race" && lockRemainingMs > 0;
  const totalSec = Math.max(
    1,
    Math.round((game.phaseEndsAt - game.phaseStartedAt) / 1000)
  );
  const aspectRatio = (game.width || 4) / (game.height || 3);
  const avatarById = new Map(room.players.map((p) => [p.id, p.avatarId]));

  async function handleCanvasClick(event: MouseEvent<HTMLDivElement>) {
    if (game?.phase !== "PLAY" || isSpectator) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const normX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));

    const rippleId = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-6), { id: rippleId, normX, normY }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== rippleId));
    }, 650);

    playSound("tap");
    setErrorMsg(null);
    const res = await sendAction("click_spot", { x: normX, y: normY });
    if (!res.ok && res.error) {
      setErrorMsg(res.error);
    }
  }

  async function handleHint() {
    if (game?.phase !== "PLAY" || isSpectator || game.hintsRemaining <= 0) return;
    playSound("notify");
    setErrorMsg(null);
    const res = await sendAction("use_hint");
    if (!res.ok && res.error) {
      setErrorMsg(res.error);
    }
  }

  function renderSceneCard(
    title: string,
    badge: string,
    imageUrl: string | null | undefined,
    svgMarkup: string,
    testId: string
  ) {
    return (
      <div className="ctp-card-solid p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">{title}</span>
            <span className="text-[11px] font-mono-tabular uppercase tracking-wider px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]">
              {badge}
            </span>
          </div>
          <span className="text-xs text-[var(--muted)] font-mono-tabular">
            {zoomed ? "1.8× zoom" : "1× view"}
          </span>
        </div>

        <div
          className={`rounded-xl border border-[var(--border)] bg-[var(--surface)] ${
            zoomed ? "overflow-auto max-h-[380px] sm:max-h-[460px]" : "overflow-hidden"
          }`}
        >
          <div
            data-testid={testId}
            onClick={handleCanvasClick}
            style={{
              width: zoomed ? "180%" : "100%",
              aspectRatio: `${game?.width || 4} / ${game?.height || 3}`,
            }}
            className={`relative select-none ${
              game?.phase === "PLAY" && !isSpectator && !isLocked
                ? "cursor-crosshair"
                : "cursor-default"
            }`}
          >
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={`${game?.sceneName} — ${title}`}
                draggable={false}
                className="w-full h-full block object-contain pointer-events-none"
              />
            ) : (
              <div
                aria-label={`${game?.sceneName} — ${title}`}
                className="w-full h-full pointer-events-none [&>svg]:w-full [&>svg]:h-full [&>svg]:block"
                dangerouslySetInnerHTML={{ __html: svgMarkup }}
              />
            )}

            {/* Click Ripples */}
            {ripples.map((r) => (
              <motion.span
                key={r.id}
                initial={{ scale: 0.2, opacity: 0.9 }}
                animate={{ scale: 1.8, opacity: 0 }}
                transition={{ duration: 0.55, ease: "easeOut" }}
                style={{
                  left: `${r.normX * 100}%`,
                  top: `${r.normY * 100}%`,
                }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full border-2 border-[var(--text)] pointer-events-none"
              />
            ))}

            {/* Hint Region Pulses */}
            {game?.phase === "PLAY" &&
              game.hints.map((hint) => (
                <motion.span
                  key={hint.id}
                  animate={{ scale: [0.95, 1.07, 0.95], opacity: [0.55, 0.95, 0.55] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
                  style={{
                    left: `${hint.normX * 100}%`,
                    top: `${hint.normY * 100}%`,
                    width: `${hint.normRadius * 200}%`,
                    height: `${hint.normRadius * 200 * aspectRatio}%`,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-amber-500 bg-amber-500/10 pointer-events-none"
                />
              ))}

            {/* Found difference rings (during PLAY) */}
            {game?.phase === "PLAY" &&
              game.foundDifferences.flatMap((diff) =>
                diff.hitboxes.map((box, idx) => {
                  const boxWidthPct = Math.max(10, box.normRadius * 200);
                  return (
                    <motion.div
                      key={`${diff.id}-${idx}`}
                      initial={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.2 }}
                      style={{
                        left: `${box.normX * 100}%`,
                        top: `${box.normY * 100}%`,
                        width: `${boxWidthPct}%`,
                        height: `${boxWidthPct * aspectRatio}%`,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-emerald-500 bg-emerald-500/10 pointer-events-none flex items-start justify-end"
                    >
                      {idx === 0 && (
                        <span className="-mt-2 -mr-2 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </motion.div>
                  );
                })
              )}

            {/* Reveal all differences (found + missed) during ROUND_REVEAL */}
            {game?.phase === "ROUND_REVEAL" &&
              game.allDifferences?.flatMap((diff, dIdx) => {
                const foundByViewer = game.foundDifferences.some(
                  (f) => f.id === diff.id
                );
                const foundByAnyone = Boolean(diff.foundById);
                const isOk =
                  game.mode === "coop" ? foundByAnyone : foundByViewer;

                return diff.hitboxes.map((box, idx) => {
                  const boxWidthPct = Math.max(10, box.normRadius * 200);
                  return (
                    <motion.div
                      key={`rev-${diff.id}-${idx}`}
                      initial={{ scale: 0.88, opacity: 1 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.15 }}
                      style={{
                        left: `${box.normX * 100}%`,
                        top: `${box.normY * 100}%`,
                        width: `${boxWidthPct}%`,
                        height: `${boxWidthPct * aspectRatio}%`,
                      }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none flex items-start justify-end ${
                        isOk
                          ? "border-[3px] border-emerald-500 bg-emerald-500/15"
                          : "border-[3px] border-dashed border-rose-600 bg-rose-500/10"
                      }`}
                    >
                      {idx === 0 && (
                        <span
                          className={`-mt-2 -mr-2 px-1.5 h-5 rounded-full text-[10px] font-bold font-mono-tabular text-white flex items-center justify-center shadow-sm ${
                            isOk ? "bg-emerald-600" : "bg-rose-600"
                          }`}
                        >
                          {dIdx + 1}
                        </span>
                      )}
                    </motion.div>
                  );
                });
              })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ctp-container py-6 space-y-5">
      {/* Phase Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400 font-semibold">
              <Search className="w-3 h-3" /> Spot the Difference
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--text)]">
              Scene {game.roundNumber} / {game.totalRounds}
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)]">
              {game.mode === "coop" ? "Co-op" : "Race"} · {game.difficulty}
            </span>
            <span
              data-testid="spot-progress-counter"
              className="px-2.5 py-0.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold"
            >
              {game.foundDifferences.length} / {game.totalDifferences} found
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {game.phase === "PLAY"
              ? `${game.sceneName} — Find ${game.totalDifferences} Changes`
              : `${game.sceneName} — Scene Reveal`}
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          {game.phase === "PLAY" && (
            <CountdownRing
              deadline={game.phaseEndsAt}
              totalSeconds={totalSec}
              size={56}
            />
          )}
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="ctp-btn-secondary min-h-[40px] px-3 py-2 text-xs gap-1.5"
            title={zoomed ? "Reset zoom" : "Zoom in for mobile or small items"}
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            <span>{zoomed ? "1×" : "Zoom"}</span>
          </button>
          <button
            type="button"
            onClick={() => setHowToOpen(true)}
            className="ctp-btn-secondary min-h-[40px] px-3 py-2 text-xs gap-1.5"
          >
            <HelpCircle className="w-4 h-4" />
            <span className="hidden sm:inline">How to play</span>
          </button>
          <button
            type="button"
            onClick={() => leaveRoom()}
            className="ctp-btn-secondary min-h-[40px] px-3 py-2 text-xs gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </div>

      {/* Action / Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {game.phase === "PLAY" && !isSpectator && (
            <button
              type="button"
              onClick={handleHint}
              disabled={game.hintsRemaining <= 0}
              className="ctp-btn-secondary min-h-[40px] px-3.5 py-2 text-xs gap-1.5 disabled:opacity-45"
            >
              <Lightbulb className="w-4 h-4 text-amber-500" />
              <span>
                Hint ({game.hintsRemaining} left ·{" "}
                {game.mode === "coop" ? "-10s" : "-25 pts"})
              </span>
            </button>
          )}

          {isLocked && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs font-semibold text-rose-600 dark:text-rose-400">
              <Lock className="w-3.5 h-3.5" />
              Tap lockout: {(lockRemainingMs / 1000).toFixed(1)}s
            </span>
          )}

          {game.mode === "coop" && game.penaltySeconds > 0 && game.phase === "PLAY" && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-mono-tabular text-[var(--muted)]">
              Time penalties: -{game.penaltySeconds}s
            </span>
          )}

          {isSpectator && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--muted)]">
              Spectator mode — join next game automatically
            </span>
          )}

          {errorMsg && (
            <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              {errorMsg}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {game.phase === "PLAY" && isHost && (
            <button
              type="button"
              onClick={() => sendAction("skip_round")}
              className="ctp-btn-secondary min-h-[40px] px-3.5 py-2 text-xs gap-1.5"
            >
              <SkipForward className="w-4 h-4" />
              <span>End Scene Now</span>
            </button>
          )}

          {game.phase === "ROUND_REVEAL" && isHost && (
            <button
              type="button"
              onClick={() => sendAction("next_round")}
              className="ctp-btn-primary min-h-[44px] px-5 py-2.5 text-sm gap-2"
            >
              <span>
                {game.roundNumber >= game.totalRounds
                  ? "Show Final Results"
                  : "Next Scene"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {game.phase === "ROUND_REVEAL" && !isHost && (
            <span className="text-xs text-[var(--muted)] font-medium">
              Waiting for host to continue…
            </span>
          )}
        </div>
      </div>

      {/* Side-by-Side (Stacked on <1024px) Scenes */}
      <div className="space-y-2">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {renderSceneCard("Original", "Scene A", game.imageUrlA, game.svgA, "spot-scene-a")}
          {renderSceneCard("Changed", "Scene B", game.imageUrlB, game.svgB, "spot-scene-b")}
        </div>
        {game.attribution && (
          <p className="text-[11px] text-[var(--muted)] text-center">
            Photo source: {game.attribution}
          </p>
        )}
      </div>

      {/* Reveal Breakdown + Standings + Live Discovery Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 ctp-card p-4 space-y-3">
          {game.phase === "ROUND_REVEAL" && game.allDifferences ? (
            <>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  All {game.allDifferences.length} Differences
                </h2>
                <span className="text-xs text-[var(--muted)]">
                  Solid ✓ = Found • Dashed = Missed
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {game.allDifferences.map((d, idx) => (
                  <div
                    key={d.id}
                    className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                      d.foundById
                        ? "border-emerald-500/40 bg-emerald-500/5"
                        : "border-dashed border-rose-500/40 bg-rose-500/5"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        #{idx + 1} · {d.description}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {MUTATION_LABEL[d.kind] ?? d.kind}
                        {d.foundByName ? ` · Found by ${d.foundByName}` : " · Missed"}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2 className="text-sm font-semibold">Live Discovery Feed</h2>
              {game.feed.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">
                  Tap on any difference in either picture — hits glow green and score points!
                </p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {game.feed.map((item) => (
                    <div
                      key={item.id}
                      className="text-xs flex items-center justify-between gap-2 py-1 border-b border-[var(--border)] last:border-b-0"
                    >
                      <span>
                        <span className="font-semibold">{item.playerName}</span>{" "}
                        <span className="text-[var(--muted)]">{item.message}</span>
                      </span>
                      <span
                        className={`text-[10px] font-mono-tabular uppercase px-1.5 py-0.5 rounded border ${
                          item.kind === "miss"
                            ? "border-rose-500/30 text-rose-600 dark:text-rose-400"
                            : item.kind === "hint"
                            ? "border-amber-500/30 text-amber-600 dark:text-amber-400"
                            : "border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {item.kind === "claimed" ? "1st" : item.kind}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Standings */}
        <div className="ctp-card p-4 space-y-3">
          <h2 className="text-sm font-semibold">Standings</h2>
          <div className="space-y-2">
            {game.scoreboard.map((row) => (
              <div
                key={row.playerId}
                className="flex items-center justify-between gap-2 text-xs py-1"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <PlayerAvatar
                    initials={row.nickname.slice(0, 2).toUpperCase()}
                    avatarId={avatarById.get(row.playerId)}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="font-medium truncate">
                      {row.nickname}
                      {row.playerId === room.selfId ? " (you)" : ""}
                    </div>
                    <div className="text-[11px] text-[var(--muted)] font-mono-tabular">
                      {row.foundCount}/{game.totalDifferences} found
                    </div>
                  </div>
                </div>
                <span className="font-mono-tabular font-bold text-sm">
                  {row.score}
                </span>
              </div>
            ))}
          </div>
        </div>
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
