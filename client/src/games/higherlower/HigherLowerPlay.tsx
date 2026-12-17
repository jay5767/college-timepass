import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Check,
  Flame,
  HelpCircle,
  Lock,
  LogOut,
  SkipForward,
  Skull,
  Trophy,
  X,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { CountdownRing } from "../../components/CountdownRing";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";

const SOLO_BEST_KEY = "ctp-hl-solo-best";

interface PublicHLItem {
  id: string;
  name: string;
  value: number | null;
  unit: string;
  year: string;
  source: string;
  description?: string;
  imageUrl?: string | null;
}

function ItemPhoto({
  imageUrl,
  name,
}: {
  imageUrl?: string | null;
  name: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  if (!imageUrl || failed) {
    return (
      <div className="w-full h-40 sm:h-48 rounded-xl border border-[var(--border)] bg-gradient-to-br from-orange-500/10 via-[var(--surface)] to-sky-500/10 flex flex-col items-center justify-center gap-2 text-[var(--muted)]">
        <ArrowUpDown className="w-7 h-7 opacity-45" />
        <span className="text-xs font-medium px-3 text-center truncate max-w-full">
          {name}
        </span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-44 sm:h-52 rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
      <img
        src={imageUrl}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-35 pointer-events-none"
      />
      <img
        src={imageUrl}
        alt={name}
        onError={() => setFailed(true)}
        className="relative z-10 w-full h-full object-contain block"
      />
    </div>
  );
}

interface HLOutcome {
  choice: "higher" | "lower" | null;
  correct: boolean;
  pointsGained: number;
  streakAfter: number;
  eliminated: boolean;
}

interface HLScoreboardRow {
  playerId: string;
  nickname: string;
  score: number;
  streak: number;
  longestStreak: number;
  correctCount: number;
  eliminated: boolean;
  connected: boolean;
}

interface HLView {
  mode: "survival" | "score_attack" | "solo_endless";
  difficulty: "normal" | "hard";
  phase: "GUESS" | "REVEAL";
  stepNumber: number;
  totalQuestions: number | null;
  phaseStartedAt: number;
  phaseEndsAt: number;
  hostId: string;
  setId: string;
  setName: string;
  itemA: PublicHLItem & { value: number };
  itemB: PublicHLItem;
  myChoice: "higher" | "lower" | null;
  myLocked: boolean;
  lockedPlayerIds: string[];
  reveal: {
    actualValueB: number;
    correctChoice: "higher" | "lower";
    playerOutcomes: Record<string, HLOutcome>;
  } | null;
  willEndGame: boolean;
  scoreboard: HLScoreboardRow[];
}

function formatStat(val: number): string {
  if (Math.abs(val) >= 100 && Number.isInteger(val)) {
    return val.toLocaleString("en-US");
  }
  if (Number.isInteger(val)) return String(val);
  return val.toLocaleString("en-US", { maximumFractionDigits: 3 });
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function HigherLowerPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom } = useSocket();
  const { playSound } = useSound();
  const game = (room.gameView as HLView | null | undefined) ?? null;

  const [howToOpen, setHowToOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [displayedValB, setDisplayedValB] = useState<number>(0);
  const [soloBest, setSoloBest] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(SOLO_BEST_KEY) ?? "0") || 0;
    } catch {
      return 0;
    }
  });

  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const isSpectator = Boolean(self?.spectator);

  const meta =
    room.availableGames.find((g) => g.id === "higher-or-lower") ??
    PLANNED_GAME_CATALOG.find((g) => g.id === "higher-or-lower")!;

  const myRow = game?.scoreboard.find((r) => r.playerId === room.selfId);
  const isEliminated = Boolean(myRow?.eliminated);

  const handleGuess = useCallback(
    async (choice: "higher" | "lower", lock?: boolean) => {
      if (!game || game.phase !== "GUESS" || isSpectator || isEliminated || game.myLocked) {
        return;
      }
      playSound("tap");
      setErrorMsg(null);
      const res = await sendAction("submit_guess", { choice, lock });
      if (!res.ok && res.error) setErrorMsg(res.error);
    },
    [game, isSpectator, isEliminated, playSound, sendAction]
  );

  // Reset error & count-up animation when entering REVEAL
  useEffect(() => {
    setErrorMsg(null);
  }, [game?.stepNumber, game?.phase]);

  useEffect(() => {
    if (game?.phase !== "REVEAL" || !game.reveal) return;
    const target = game.reveal.actualValueB;
    const myOut = game.reveal.playerOutcomes[room.selfId];
    if (myOut) {
      playSound(myOut.correct ? "success" : "error");
    }

    // Track Solo Endless localStorage personal best
    if (game.mode === "solo_endless" && myRow) {
      const bestNow = Math.max(soloBest, myRow.longestStreak);
      if (bestNow > soloBest) {
        setSoloBest(bestNow);
        try {
          localStorage.setItem(SOLO_BEST_KEY, String(bestNow));
        } catch {
          // ignore storage quota errors
        }
      }
    }

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setDisplayedValB(target);
      return;
    }

    const startVal = game.itemA.value;
    const duration = 520;
    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = startVal + (target - startVal) * eased;
      setDisplayedValB(
        Number.isInteger(target) ? Math.round(cur) : Number(cur.toFixed(2))
      );
      if (t < 1) raf = requestAnimationFrame(tick);
      else setDisplayedValB(target);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [game?.phase, game?.reveal, game?.itemA?.value, game?.mode, myRow, soloBest, room.selfId, playSound]);

  // Keyboard shortcuts: Up/W = Higher, Down/S = Lower
  useEffect(() => {
    if (!game || game.phase !== "GUESS") return;
    const onKey = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;
      if (e.key === "ArrowUp" || e.key.toLowerCase() === "w") {
        e.preventDefault();
        void handleGuess("higher");
      } else if (e.key === "ArrowDown" || e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleGuess("lower");
      } else if (e.key === "Enter" && game.myChoice && !game.myLocked) {
        e.preventDefault();
        void handleGuess(game.myChoice, true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game, handleGuess]);

  if (!game) return null;

  const totalSec = Math.max(
    1,
    Math.round((game.phaseEndsAt - game.phaseStartedAt) / 1000)
  );
  const avatarById = new Map(room.players.map((p) => [p.id, p.avatarId]));
  const myOutcome = game.reveal?.playerOutcomes[room.selfId];

  const modeBadge =
    game.mode === "score_attack"
      ? "Score Attack"
      : game.mode === "solo_endless"
      ? "Solo Endless"
      : "Survival";

  return (
    <div className="ctp-container py-6 space-y-6">
      {/* PhaseHeader */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-orange-500/35 bg-orange-500/10 text-orange-600 dark:text-orange-400 font-semibold">
              <ArrowUpDown className="w-3 h-3" /> Higher or Lower
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--text)]">
              {game.totalQuestions
                ? `Pair ${game.stepNumber} / ${game.totalQuestions}`
                : `Pair #${game.stepNumber}`}
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)]">
              {modeBadge}
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400 font-semibold">
              {game.setName}
            </span>
            {myRow && myRow.streak > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold">
                <Flame className="w-3 h-3" /> Streak {myRow.streak}
              </span>
            )}
            {game.mode === "solo_endless" && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--text)]">
                <Trophy className="w-3 h-3 text-amber-500" /> Best: {soloBest}
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {game.phase === "GUESS"
              ? `Is ${game.itemB.name} higher or lower?`
              : `${game.itemB.name}: ${formatStat(game.reveal?.actualValueB ?? 0)} ${game.itemB.unit}`}
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          {game.phase === "GUESS" && (
            <CountdownRing deadline={game.phaseEndsAt} totalSeconds={totalSec} size={56} />
          )}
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

      {/* Eliminated / Spectator / Error Notice */}
      {isEliminated && (
        <div className="ctp-card px-4 py-3 border-rose-500/40 bg-rose-500/5 flex items-center gap-2 text-sm text-rose-600 dark:text-rose-400 font-medium">
          <Skull className="w-4 h-4 shrink-0" />
          <span>You were eliminated — watching remaining survivors finish!</span>
        </div>
      )}
      {isSpectator && (
        <div className="ctp-card px-4 py-3 text-xs text-[var(--muted)]">
          Spectator mode — you will join automatically next game.
        </div>
      )}
      {errorMsg && (
        <div className="text-sm text-rose-600 dark:text-rose-400 font-medium">
          {errorMsg}
        </div>
      )}

      {/* Split Comparison Stage */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 relative items-stretch">
        {/* ITEM A — Known Baseline */}
        <div
          data-testid="hl-card-a"
          className="ctp-card-solid p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-block text-[11px] font-mono-tabular uppercase tracking-wider px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]">
                Known Value
              </span>
            </div>
            <ItemPhoto imageUrl={game.itemA.imageUrl} name={game.itemA.name} />
            <div className="space-y-1">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                {game.itemA.name}
              </h2>
              {game.itemA.description && (
                <p className="text-sm text-[var(--muted)]">{game.itemA.description}</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-center space-y-1">
            <div
              data-testid="hl-value-a"
              className="text-3xl sm:text-4xl font-bold font-mono-tabular tracking-tight"
            >
              {formatStat(game.itemA.value)}
            </div>
            <div className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
              {game.itemA.unit}
            </div>
          </div>

          <div className="text-[11px] text-[var(--muted)] flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
            <span>Year: {game.itemA.year}</span>
            <span className="truncate">{game.itemA.source}</span>
          </div>
        </div>

        {/* ITEM B — Challenger */}
        <div
          data-testid="hl-card-b"
          className={`ctp-card-solid p-5 sm:p-6 flex flex-col justify-between gap-4 transition-colors ${
            game.phase === "REVEAL" && myOutcome
              ? myOutcome.correct
                ? "border-emerald-500 border-2"
                : "border-rose-500 border-2"
              : "border-orange-500/40"
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-block text-[11px] font-mono-tabular uppercase tracking-wider px-2.5 py-0.5 rounded-full border border-orange-500/35 bg-orange-500/10 text-orange-600 dark:text-orange-400 font-semibold">
                {game.phase === "GUESS" ? "Your Guess" : "Revealed"}
              </span>
              {game.phase === "REVEAL" && myOutcome && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                    myOutcome.correct
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {myOutcome.correct ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> +{myOutcome.pointsGained} pts
                    </>
                  ) : (
                    <>
                      <X className="w-3.5 h-3.5" /> Wrong
                    </>
                  )}
                </span>
              )}
            </div>
            <ItemPhoto imageUrl={game.itemB.imageUrl} name={game.itemB.name} />
            <div className="space-y-1">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                {game.itemB.name}
              </h2>
              {game.itemB.description && (
                <p className="text-sm text-[var(--muted)]">{game.itemB.description}</p>
              )}
            </div>
          </div>

          {game.phase === "GUESS" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="hl-btn-higher"
                  disabled={isSpectator || isEliminated || game.myLocked}
                  onClick={() => handleGuess("higher")}
                  className={`min-h-[60px] rounded-xl border-2 font-semibold text-base flex items-center justify-center gap-2 transition-colors ${
                    game.myChoice === "higher"
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "border-[var(--border)] bg-[var(--surface)] hover:border-emerald-500/60"
                  } disabled:opacity-50`}
                >
                  <ArrowUp className="w-5 h-5" />
                  <span>Higher</span>
                </button>
                <button
                  type="button"
                  data-testid="hl-btn-lower"
                  disabled={isSpectator || isEliminated || game.myLocked}
                  onClick={() => handleGuess("lower")}
                  className={`min-h-[60px] rounded-xl border-2 font-semibold text-base flex items-center justify-center gap-2 transition-colors ${
                    game.myChoice === "lower"
                      ? "border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                      : "border-[var(--border)] bg-[var(--surface)] hover:border-rose-500/60"
                  } disabled:opacity-50`}
                >
                  <ArrowDown className="w-5 h-5" />
                  <span>Lower</span>
                </button>
              </div>

              {!isSpectator && !isEliminated && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--muted)]">
                    {game.myLocked ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--text)]">
                        <Lock className="w-3.5 h-3.5" /> Locked in ({game.myChoice})
                      </span>
                    ) : game.myChoice ? (
                      "Tap again or Lock In to confirm"
                    ) : (
                      "Pick Higher ▲ or Lower ▼ (↑ / ↓ keys)"
                    )}
                  </span>
                  {game.myChoice && !game.myLocked && (
                    <button
                      type="button"
                      data-testid="hl-btn-lock"
                      onClick={() => handleGuess(game.myChoice!, true)}
                      className="ctp-btn-primary min-h-[38px] px-4 py-1.5 text-xs"
                    >
                      Lock In
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <motion.div
              initial={{ scale: 0.96, opacity: 0.7 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.2 }}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-center space-y-1"
            >
              <div
                data-testid="hl-value-b"
                className="text-3xl sm:text-4xl font-bold font-mono-tabular tracking-tight"
              >
                {formatStat(displayedValB)}
              </div>
              <div className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
                {game.itemB.unit} · {game.reveal?.correctChoice === "higher" ? "▲ Higher" : "▼ Lower"}
              </div>
            </motion.div>
          )}

          <div className="text-[11px] text-[var(--muted)] flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
            <span>Year: {game.itemB.year}</span>
            <span className="truncate">{game.itemB.source}</span>
          </div>
        </div>
      </div>

      {/* Host Controls Bar */}
      <div className="flex items-center justify-end gap-3">
        {game.phase === "GUESS" && isHost && (
          <button
            type="button"
            data-testid="hl-skip-btn"
            onClick={() => sendAction("skip_guess")}
            className="ctp-btn-secondary min-h-[40px] px-4 py-2 text-xs gap-1.5"
          >
            <SkipForward className="w-4 h-4" />
            <span>Reveal Now</span>
          </button>
        )}
        {game.phase === "REVEAL" && isHost && (
          <button
            type="button"
            data-testid="hl-next-btn"
            onClick={() => sendAction("next_step")}
            className="ctp-btn-primary min-h-[44px] px-5 py-2.5 text-sm gap-2"
          >
            <span>{game.willEndGame ? "Show Final Results" : "Next Comparison"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
        {game.phase === "REVEAL" && !isHost && (
          <span className="text-xs text-[var(--muted)] font-medium">
            Waiting for host to advance…
          </span>
        )}
      </div>

      {/* Standings & Streaks */}
      <div className="ctp-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Live Standings</h2>
          <span className="text-xs text-[var(--muted)] font-mono-tabular">
            {game.scoreboard.filter((r) => !r.eliminated).length}/{game.scoreboard.length} active
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {game.scoreboard.map((row) => {
            const locked = game.lockedPlayerIds.includes(row.playerId);
            const outcome = game.reveal?.playerOutcomes[row.playerId];
            return (
              <div
                key={row.playerId}
                className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                  row.eliminated
                    ? "opacity-55 border-dashed border-[var(--border)] bg-[var(--surface)]"
                    : "border-[var(--border)] bg-[var(--bg)]"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <PlayerAvatar
                    initials={row.nickname.slice(0, 2).toUpperCase()}
                    avatarId={avatarById.get(row.playerId)}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div
                      className={`font-semibold truncate ${
                        row.eliminated ? "line-through text-[var(--muted)]" : ""
                      }`}
                    >
                      {row.nickname}
                      {row.playerId === room.selfId ? " (you)" : ""}
                    </div>
                    <div className="text-[11px] font-mono-tabular text-[var(--muted)] flex items-center gap-2">
                      <span>🔥 {row.streak} (best {row.longestStreak})</span>
                      {game.phase === "GUESS" && !row.eliminated && locked && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          ✓ Locked
                        </span>
                      )}
                      {game.phase === "REVEAL" && outcome && (
                        <span
                          className={
                            outcome.correct
                              ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                              : "text-rose-600 dark:text-rose-400 font-semibold"
                          }
                        >
                          {outcome.correct ? "✓" : "✗"}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="font-mono-tabular font-bold text-sm">
                  {row.score}
                </span>
              </div>
            );
          })}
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
