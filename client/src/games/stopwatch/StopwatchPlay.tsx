import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { HelixLoader } from "../../components/HelixLoader";
import { Scrubber } from "../../components/Scrubber";
import { SpringSwitch } from "../../components/SpringSwitch";
import {
  Activity,
  Award,
  Check,
  Clock,
  Crosshair,
  Eye,
  EyeOff,
  Flame,
  Gauge,
  Hand,
  HelpCircle,
  Lock,
  LogOut,
  MousePointerClick,
  Play,
  Radio,
  RotateCcw,
  Send,
  Shield,
  Skull,
  Sparkles,
  Square,
  Timer,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { PlayerChip } from "../../components/PlayerChip";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";
import { VERDICT_BADGE_STYLES, getClosenessVerdict } from "./closeness";
import { PrecisionArcBreakdown } from "./PrecisionArcBreakdown";

type StopwatchMode =
  | "target"
  | "guess_the_time"
  | "free_form"
  | "exact_time"
  | "ladder"
  | "bullseye"
  | "dont_go_over"
  | "knockout"
  | "relay";

interface AttemptRecord {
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

interface FreeFormSegment {
  id: string;
  playerId: string;
  nickname: string;
  action: "start" | "stop" | "reset";
  durationSec: number;
  totalSec: number;
  timestamp: number;
}

interface DontGoOverTurn {
  playerId: string;
  nickname: string;
  addedSec: number;
  cumulativeSec: number;
  busted: boolean;
  exactHit: boolean;
}

interface StopwatchView {
  mode: StopwatchMode;
  modeLabel: string;
  playStyle: "simultaneous" | "turn_by_turn";
  isTurnBased: boolean;
  tolerance: "dead_on" | "tight" | "normal" | "forgiving";
  phase: "ATTEMPT" | "GUESS_INPUT" | "REVEAL" | "FREE_FORM";
  round: number;
  totalRounds: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;
  targetSec: number | null;
  activePlayerId: string | null;
  runningIds: string[];
  submittedIds: string[];
  isMyClockRunning: boolean;
  myAttempt: AttemptRecord | null;
  rungs: Record<string, number>;
  exactPot: number;
  exactGoalPoints: number;
  aliveIds: string[];
  runnerId: string | null;
  runnerElapsedSec: number | null;
  myGuess: number | null;
  guessedIds: string[];
  dontGoOverLimitSec: number;
  dontGoOverTurnCount: number;
  dontGoOverActiveStartedAt: number | null;
  dontGoOverTotalSec: number | null;
  dontGoOverTurns: DontGoOverTurn[];
  dontGoOverOutcomeText: string | null;
  freeFormRunning: boolean;
  freeFormStartedAt: number | null;
  freeFormAccumulatedMs: number | null;
  freeFormStartedByName: string | null;
  freeFormHidden: boolean;
  freeFormSegments: FreeFormSegment[];
  relayTeams: Record<string, "A" | "B">;
  relayTargetSec: number;
  relayCoop: boolean;
  scores: Record<string, number>;
  reveal: {
    title: string;
    subtitle: string;
    attempts: AttemptRecord[];
    winnerIds: string[];
    bestShotId: string | null;
  } | null;
}

const LADDER_RUNGS = [0.5, 1.0, 2.0];

const TOLERANCE_LABEL: Record<StopwatchView["tolerance"], string> = {
  dead_on: "±0.00s Dead-on",
  tight: "±0.05s Tight",
  normal: "±0.10s Normal",
  forgiving: "±0.25s Forgiving",
};

const SEGMENT_COLORS = [
  "bg-sky-500",
  "bg-cyan-500",
  "bg-amber-500",
  "bg-emerald-500",
  "bg-violet-500",
  "bg-rose-500",
];

const DIAL_TICKS = Array.from({ length: 60 }, (_, i) => i);
const EQ_BARS = Array.from({ length: 14 }, (_, i) => i);

function formatDelta(deltaSec: number): string {
  if (Math.abs(deltaSec) < 0.005) return "0.00s dead on!";
  if (deltaSec > 0) return `+${deltaSec.toFixed(2)}s late`;
  return `-${Math.abs(deltaSec).toFixed(2)}s early`;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

function useDgoTurnSec(
  active: boolean,
  clientRunning: boolean,
  clientStartPerfRef: React.MutableRefObject<number | null>,
  dontGoOverActiveStartedAt: number | null,
  getServerNow: () => number
): number {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    if (!active) {
      setSec(0);
      return;
    }
    let rafId = 0;
    const tick = () => {
      if (clientRunning && clientStartPerfRef.current !== null) {
        setSec(Math.max(0, (performance.now() - clientStartPerfRef.current) / 1000));
        rafId = window.requestAnimationFrame(tick);
      } else if (dontGoOverActiveStartedAt !== null) {
        setSec(Math.max(0, (getServerNow() - dontGoOverActiveStartedAt) / 1000));
        rafId = window.requestAnimationFrame(tick);
      } else {
        setSec(0);
      }
    };
    tick();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [active, clientRunning, clientStartPerfRef, dontGoOverActiveStartedAt, getServerNow]);
  return sec;
}

function DgoLiveDigits({
  active,
  clientRunning,
  clientStartPerfRef,
  dontGoOverActiveStartedAt,
  getServerNow,
  prefix = "",
  suffix = "s",
}: {
  active: boolean;
  clientRunning: boolean;
  clientStartPerfRef: React.MutableRefObject<number | null>;
  dontGoOverActiveStartedAt: number | null;
  getServerNow: () => number;
  prefix?: string;
  suffix?: string;
}) {
  const sec = useDgoTurnSec(
    active,
    clientRunning,
    clientStartPerfRef,
    dontGoOverActiveStartedAt,
    getServerNow
  );
  return (
    <>
      {prefix}
      {sec.toFixed(2)}
      {suffix}
    </>
  );
}

function DgoMinClearBadge({
  active,
  clientRunning,
  clientStartPerfRef,
  dontGoOverActiveStartedAt,
  getServerNow,
}: {
  active: boolean;
  clientRunning: boolean;
  clientStartPerfRef: React.MutableRefObject<number | null>;
  dontGoOverActiveStartedAt: number | null;
  getServerNow: () => number;
}) {
  const sec = useDgoTurnSec(
    active,
    clientRunning,
    clientStartPerfRef,
    dontGoOverActiveStartedAt,
    getServerNow
  );
  return (
    <span
      className={`text-[11px] font-mono-tabular font-bold px-2.5 py-0.5 rounded-full ${
        sec >= 0.2
          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
          : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
      }`}
    >
      {sec >= 0.2 ? "Min 0.20s cleared ✓" : "Hold past 0.20s…"}
    </span>
  );
}

function FreeFormLiveDigits({
  active,
  hidden,
  running,
  startedAt,
  accumulatedMs,
  getServerNow,
}: {
  active: boolean;
  hidden: boolean;
  running: boolean;
  startedAt: number | null;
  accumulatedMs: number | null;
  getServerNow: () => number;
}) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    if (!active || hidden || accumulatedMs === null) {
      setSec(0);
      return;
    }
    let rafId = 0;
    const tick = () => {
      const liveDelta =
        running && startedAt !== null ? Math.max(0, getServerNow() - startedAt) : 0;
      setSec((accumulatedMs + liveDelta) / 1000);
      if (running) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    tick();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [active, hidden, running, startedAt, accumulatedMs, getServerNow]);

  return <>{hidden ? "••.••" : `${sec.toFixed(2)}s`}</>;
}

export default function StopwatchPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom, getServerNow } = useSocket();
  const { playSound } = useSound();
  const view = room.gameView as StopwatchView | undefined;
  const gameMeta = PLANNED_GAME_CATALOG.find((g) => g.id === "stopwatch");

  const [howToOpen, setHowToOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Interactive cockpit preferences (client-side ergonomics without breaking timing rules)
  const [triggerStyle, setTriggerStyle] = useState<"tap" | "hold">("tap");
  const [rhythmPulse, setRhythmPulse] = useState(false);

  // High-precision client stopwatch measurement via performance.now()
  const [clientRunning, setClientRunning] = useState(false);
  const [localStopped, setLocalStopped] = useState(false);
  const clientStartPerfRef = useRef<number | null>(null);

  // Guess the Time input
  const [guessInput, setGuessInput] = useState("");

  // Don't Go Over last added turn seconds
  const [myLastDgoSec, setMyLastDgoSec] = useState<number | null>(null);

  // Solo Personal Best stored in localStorage
  const isSolo = room.players.length === 1;
  const pbStorageKey = view ? `ctp_stopwatch_pb_${view.mode}` : "ctp_stopwatch_pb_target";
  const [personalBest, setPersonalBest] = useState<{ bestErrorSec: number; label: string } | null>(() => {
    try {
      const raw = localStorage.getItem(pbStorageKey);
      return raw ? (JSON.parse(raw) as { bestErrorSec: number; label: string }) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(pbStorageKey);
      setPersonalBest(raw ? (JSON.parse(raw) as { bestErrorSec: number; label: string }) : null);
    } catch {
      setPersonalBest(null);
    }
  }, [pbStorageKey]);

  // Reset local timer state on phase/round/turn transitions
  useEffect(() => {
    clientStartPerfRef.current = null;
    setClientRunning(false);
    setLocalStopped(false);
    setGuessInput("");
    setErrorMsg(null);
  }, [view?.round, view?.phase, view?.activePlayerId]);

  useEffect(() => {
    if (!view || view.phase === "REVEAL") {
      setMyLastDgoSec(null);
    }
  }, [view?.round, view?.phase]);

  // Record Solo Personal Best on round reveal
  useEffect(() => {
    if (!view || !isSolo || view.phase !== "REVEAL" || !view.reveal) return;
    if (!["target", "exact_time", "ladder", "bullseye"].includes(view.mode)) return;
    const myRec = view.reveal.attempts.find((a) => a.playerId === room.selfId && !a.timedOut);
    if (!myRec) return;

    const candidateError = myRec.absErrorSec;
    setPersonalBest((prev) => {
      if (!prev || candidateError < prev.bestErrorSec) {
        const next = {
          bestErrorSec: candidateError,
          label: `${myRec.elapsedSec.toFixed(2)}s vs ${myRec.targetSec.toFixed(2)}s`,
        };
        try {
          localStorage.setItem(pbStorageKey, JSON.stringify(next));
        } catch {
          // ignore storage failure
        }
        return next;
      }
      return prev;
    });
  }, [isSolo, pbStorageKey, room.selfId, view]);

  // Derived flags
  const isHost = room.players.some((p) => p.id === room.selfId && p.isHost);
  const isEliminated = view ? !view.aliveIds.includes(room.selfId) && view.mode === "knockout" : false;
  const isMyTurn = view
    ? view.isTurnBased
      ? view.activePlayerId === room.selfId
      : !isEliminated
    : false;
  const alreadySubmitted = (view ? view.submittedIds.includes(room.selfId) : false) || localStopped;
  const isClockActive = !localStopped && (clientRunning || (view?.isMyClockRunning ?? false));
  const canAttempt = Boolean(
    view &&
      view.phase === "ATTEMPT" &&
      !isEliminated &&
      isMyTurn &&
      !alreadySubmitted
  );

  const handleStartClock = useCallback(async () => {
    if (!canAttempt || isClockActive || submitting) return;
    setErrorMsg(null);
    const startPerf = performance.now();
    clientStartPerfRef.current = startPerf;
    setLocalStopped(false);
    setClientRunning(true);
    playSound("tick");
    const res = await sendAction("start_clock");
    if (!res.ok) {
      clientStartPerfRef.current = null;
      setClientRunning(false);
      setErrorMsg(res.error ?? "Could not start stopwatch.");
    }
  }, [canAttempt, isClockActive, playSound, sendAction, submitting]);

  const handleStopClock = useCallback(async () => {
    if (!isClockActive || submitting) return;
    const startPerf = clientStartPerfRef.current;
    const elapsedMs =
      startPerf !== null ? Math.max(10, Math.round(performance.now() - startPerf)) : 200;
    clientStartPerfRef.current = null;
    setClientRunning(false);
    setLocalStopped(true);
    setSubmitting(true);
    setErrorMsg(null);
    playSound("tap");
    const res = await sendAction("stop_clock", { elapsedMs });
    setSubmitting(false);
    if (!res.ok) {
      setLocalStopped(false);
      setErrorMsg(res.error ?? "Could not stop stopwatch.");
    } else if (view?.mode === "dont_go_over") {
      setMyLastDgoSec(Math.round(elapsedMs / 10) / 100);
    }
  }, [isClockActive, playSound, sendAction, submitting, view?.mode]);

  const handleFreeFormToggle = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    playSound("tick");
    const res = await sendAction("free_toggle");
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? "Action failed.");
    }
  }, [playSound, sendAction, submitting]);

  // Keyboard Space/Enter shortcut (strictly disabled inside text inputs/chat)
  useEffect(() => {
    if (!view || howToOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || isEditableTarget(e.target)) return;
      if (e.code !== "Space" && e.key !== "Enter") return;
      const activeEl = document.activeElement;
      if (
        e.key === "Enter" &&
        activeEl instanceof HTMLButtonElement &&
        activeEl.dataset.chronoBtn !== "true"
      ) {
        return;
      }
      if (view.phase === "ATTEMPT" && canAttempt) {
        e.preventDefault();
        if (isClockActive) {
          void handleStopClock();
        } else {
          void handleStartClock();
        }
      } else if (view.phase === "FREE_FORM") {
        e.preventDefault();
        void handleFreeFormToggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    canAttempt,
    handleFreeFormToggle,
    handleStartClock,
    handleStopClock,
    howToOpen,
    isClockActive,
    view,
  ]);

  const handleGuessSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const val = Number(guessInput);
    if (!Number.isFinite(val) || val < 0 || val > 120) {
      setErrorMsg("Enter a valid guess in seconds (e.g. 4.35).");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const res = await sendAction("submit_guess", { guessSec: val });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? "Guess rejected.");
    } else {
      playSound("tap");
    }
  };

  const nudgeGuess = (delta: number) => {
    const curr = Number(guessInput);
    const base = Number.isFinite(curr) ? curr : 3.0;
    const next = Math.max(0.1, Math.min(60, Math.round((base + delta) * 100) / 100));
    setGuessInput(next.toFixed(2));
  };

  const relaySummary = useMemo(() => {
    if (!view || view.mode !== "relay" || !view.reveal) return null;
    const sumA = view.reveal.attempts
      .filter((a) => a.teamId === "A")
      .reduce((acc, a) => acc + a.elapsedSec, 0);
    const sumB = view.reveal.attempts
      .filter((a) => a.teamId === "B")
      .reduce((acc, a) => acc + a.elapsedSec, 0);
    return {
      sumA: Math.round(sumA * 100) / 100,
      sumB: Math.round(sumB * 100) / 100,
      errA: Math.round(Math.abs(sumA - view.relayTargetSec) * 100) / 100,
      errB: Math.round(Math.abs(sumB - view.relayTargetSec) * 100) / 100,
    };
  }, [view]);

  if (!view) {
    return (
      <div className="ctp-container py-6">
        <div className="ctp-card text-center py-14 flex flex-col items-center gap-3">
          <HelixLoader />
          <p className="text-[var(--muted)] font-medium">Calibrating Stopwatch Arena…</p>
        </div>
      </div>
    );
  }

  const activePlayer = room.players.find((p) => p.id === view.activePlayerId);
  const runnerPlayer = room.players.find((p) => p.id === view.runnerId);
  const sortedPlayers = [...room.players].sort(
    (a, b) => (view.scores[b.id] ?? 0) - (view.scores[a.id] ?? 0)
  );
  const isFinalRound = view.round >= view.totalRounds;

  const targetDisplayText =
    view.mode === "guess_the_time"
      ? view.runnerId === room.selfId
        ? "Your Pace (1–60s)"
        : `Watch ${runnerPlayer?.nickname ?? "Runner"}`
      : view.mode === "dont_go_over"
        ? `Ceiling: ${view.dontGoOverLimitSec.toFixed(2)}s`
        : view.mode === "relay"
          ? `Team Goal: ${view.relayTargetSec.toFixed(2)}s`
          : view.targetSec !== null
            ? `${view.targetSec.toFixed(2)}s`
            : "—";

  const revealAttempts = view.reveal?.attempts ?? [];
  const revealTarget = revealAttempts[0]?.targetSec ?? view.targetSec ?? 5;

  // Relay team counts for live split hint
  const myTeam = view.relayTeams[room.selfId] ?? "A";
  const myTeamSize = Math.max(
    1,
    room.players.filter((p) => (view.relayTeams[p.id] ?? "A") === myTeam).length
  );

  return (
    <div className="ctp-container py-6 space-y-5">
      {/* Sleek Chrono Telemetry Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider">
            <span className="px-2.5 py-1 rounded-full bg-gradient-to-r from-sky-500/20 to-cyan-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/35 font-bold inline-flex items-center gap-1.5">
              <Timer className="w-3.5 h-3.5" /> {view.modeLabel}
            </span>

            {view.mode !== "free_form" && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]">
                <span>
                  Round {view.round}/{view.totalRounds}
                </span>
                {view.totalRounds <= 10 && (
                  <span className="inline-flex items-center gap-1 ml-1">
                    {Array.from({ length: view.totalRounds }).map((_, i) => (
                      <span
                        key={i}
                        className={`w-1.5 h-1.5 rounded-full ${
                          i + 1 < view.round
                            ? "bg-emerald-500"
                            : i + 1 === view.round
                              ? "bg-sky-500 ring-2 ring-sky-500/30"
                              : "bg-[var(--border)]"
                        }`}
                      />
                    ))}
                  </span>
                )}
              </div>
            )}

            {view.mode === "exact_time" && (
              <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/35 font-bold inline-flex items-center gap-1">
                <Flame className="w-3.5 h-3.5" /> Pot: {view.exactPot} pt{view.exactPot === 1 ? "" : "s"} • Goal{" "}
                {view.exactGoalPoints}
              </span>
            )}

            {["exact_time", "ladder"].includes(view.mode) && (
              <span className="px-2.5 py-1 rounded-full border border-[var(--border)] text-[var(--muted)]">
                {TOLERANCE_LABEL[view.tolerance]}
              </span>
            )}

            {isSolo && personalBest && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/35 font-bold inline-flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5" /> PB: ±{personalBest.bestErrorSec.toFixed(2)}s
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {view.phase === "FREE_FORM"
              ? "Shared Stopwatch Studio"
              : view.phase === "REVEAL"
                ? view.reveal?.title ?? "Round Reveal"
                : view.phase === "GUESS_INPUT"
                  ? view.runnerId === room.selfId
                    ? "Your Run Is Sealed — Guesses Incoming!"
                    : `Guess ${runnerPlayer?.nickname ?? "Runner"}'s Hidden Time`
                  : view.isTurnBased
                    ? isMyTurn
                      ? "Your Turn — Arm & Stop on Feel"
                      : `${activePlayer?.nickname ?? "Player"}'s Turn on the Dial`
                    : "Tap START, Count Internally, Hit STOP"}
          </h1>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setHowToOpen(true)}
            aria-label="How to Play"
            className="ctp-btn-secondary min-h-[44px] min-w-[44px] p-0"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={leaveRoom}
            className="ctp-btn-secondary min-h-[44px] px-3.5 text-sm inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" /> Leave
          </button>
        </div>
      </header>

      {/* Main Responsive Cockpit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 space-y-5">
          {/* ================= ATTEMPT PHASE ================= */}
          {view.phase === "ATTEMPT" && (
            <div className="relative overflow-hidden rounded-2xl border border-sky-500/30 bg-[var(--surface)] p-5 sm:p-7 space-y-6">
              {/* Atmospheric ambient glow */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[420px] h-[220px] rounded-full blur-3xl transition-colors duration-500 ${
                  isClockActive
                    ? "bg-amber-500/20"
                    : alreadySubmitted
                      ? "bg-emerald-500/15"
                      : "bg-sky-500/15"
                }`}
              />

              {/* Top Telemetry HUD Strip */}
              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center rounded-xl border border-[var(--border)] bg-[var(--bg)]/90 px-4 py-3.5">
                <div className="sm:col-span-6 flex items-center gap-3.5">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border ${
                      isClockActive
                        ? "bg-amber-500/15 border-amber-500/40 text-amber-500"
                        : "bg-sky-500/15 border-sky-500/35 text-sky-500"
                    }`}
                  >
                    {view.mode === "bullseye" ? (
                      <Crosshair className="w-6 h-6" />
                    ) : view.mode === "dont_go_over" ? (
                      <Gauge className="w-6 h-6" />
                    ) : view.mode === "knockout" ? (
                      <Skull className="w-6 h-6" />
                    ) : view.mode === "relay" ? (
                      <Users className="w-6 h-6" />
                    ) : (
                      <TargetIconFallback />
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
                      {view.mode === "dont_go_over"
                        ? "Hidden Shared Cap (Min +0.20s/turn)"
                        : view.mode === "ladder"
                          ? `Climbing Rung ${(view.rungs[room.selfId] ?? 0) + 1} of 3`
                          : view.mode === "guess_the_time"
                            ? "Stealth Runner Mode"
                            : "Round Target"}
                    </p>
                    <p
                      data-testid="stopwatch-target"
                      className="font-mono-tabular text-2xl sm:text-3xl font-black tracking-tight text-sky-600 dark:text-sky-400 leading-tight"
                    >
                      {targetDisplayText}
                    </p>
                  </div>
                </div>

                {/* Tactile Input & Rhythm Toggles */}
                <div className="sm:col-span-6 flex flex-wrap sm:justify-end items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTriggerStyle((m) => (m === "tap" ? "hold" : "tap"))}
                    title="Switch between clicking Start/Stop or pressing & holding the dial"
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      triggerStyle === "hold"
                        ? "border-cyan-500 bg-cyan-500/15 text-cyan-600 dark:text-cyan-400"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {triggerStyle === "hold" ? (
                      <Hand className="w-3.5 h-3.5" />
                    ) : (
                      <MousePointerClick className="w-3.5 h-3.5" />
                    )}
                    {triggerStyle === "hold" ? "Hold & Release" : "Tap Start / Stop"}
                  </button>

                  <div
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl border border-[var(--border)] bg-[var(--surface)]"
                    title="Toggle a subtle 1 Hz visual heartbeat on the outer bezel"
                  >
                    <Activity className="w-3.5 h-3.5 text-amber-500" />
                    <span className="text-xs font-medium text-[var(--muted)]">1Hz Beat</span>
                    <SpringSwitch
                      checked={rhythmPulse}
                      onChange={setRhythmPulse}
                      ariaLabel="Toggle 1 Hz visual heartbeat"
                    />
                  </div>
                </div>
              </div>

              {/* Mode-Specific Live Telemetry Module */}
              {view.mode === "ladder" && (
                <div className="relative z-10 grid grid-cols-3 gap-2.5">
                  {LADDER_RUNGS.map((rungSec, idx) => {
                    const myRung = view.rungs[room.selfId] ?? 0;
                    const cleared = idx < myRung;
                    const current = idx === myRung;
                    const playersHere = room.players.filter((p) => (view.rungs[p.id] ?? 0) === idx);
                    return (
                      <div
                        key={rungSec}
                        className={`rounded-xl border p-3 transition-all ${
                          cleared
                            ? "border-emerald-500/60 bg-emerald-500/10"
                            : current
                              ? "border-sky-500 bg-sky-500/10 ring-2 ring-sky-500/25"
                              : "border-[var(--border)] bg-[var(--bg)]/60 opacity-70"
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-mono-tabular font-bold">
                          <span className="uppercase text-[var(--muted)]">Rung {idx + 1}</span>
                          <span className={cleared ? "text-emerald-500" : current ? "text-sky-500" : ""}>
                            {cleared ? "✓ " : ""}
                            {rungSec.toFixed(1)}s
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1 min-h-[24px]">
                          {playersHere.map((p) => (
                            <PlayerAvatar
                              key={p.id}
                              avatarId={p.avatarId}
                              initials={p.initials}
                              size="xs"
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {view.mode === "bullseye" && view.targetSec !== null && (
                <div className="relative z-10 rounded-xl border border-[var(--border)] bg-[var(--bg)]/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="relative w-10 h-10 flex items-center justify-center">
                      <span className="absolute inset-0 rounded-full border-2 border-sky-500/50" />
                      <span className="absolute inset-2 rounded-full border-2 border-amber-500/70" />
                      <span className="w-3 h-3 rounded-full bg-emerald-500" />
                    </div>
                    <div className="text-xs">
                      <p className="font-bold">Concentric Scoring Zones</p>
                      <p className="text-[var(--muted)]">Tighter hit = higher points</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs font-mono-tabular font-semibold">
                    <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      Dead-on ±0.01s (+3)
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                      Inner ±{Math.max(0.03, Math.round(view.targetSec * 0.03 * 100) / 100).toFixed(2)}s (+2)
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-400">
                      Outer ±{Math.max(0.08, Math.round(view.targetSec * 0.08 * 100) / 100).toFixed(2)}s (+1)
                    </span>
                  </div>
                </div>
              )}

              {view.mode === "dont_go_over" && (
                <div className="relative z-10 rounded-xl border border-amber-500/35 bg-amber-500/[0.07] px-4 py-3 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Shield className="w-5 h-5 text-amber-500 shrink-0" />
                      <div className="text-xs">
                        <p className="font-bold font-mono-tabular">
                          Total: {(view.dontGoOverTotalSec ?? 0).toFixed(2)}s / {view.dontGoOverLimitSec.toFixed(2)}s
                          {" · "}
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {Math.max(0, view.dontGoOverLimitSec - (view.dontGoOverTotalSec ?? 0)).toFixed(2)}s left under limit
                          </span>
                        </p>
                        <p className="text-[var(--muted)]">
                          Hit within ±0.01s of {view.dontGoOverLimitSec.toFixed(2)}s to sweep +3 pts! Going over busts.
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-mono-tabular font-bold">
                      {view.dontGoOverTurnCount} added
                    </span>
                  </div>
                  {view.dontGoOverTurns.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-amber-500/20">
                      {view.dontGoOverTurns.map((t, i) => (
                        <span
                          key={i}
                          className="rounded-md border border-amber-500/30 bg-[var(--surface)] px-2 py-0.5 text-[11px] font-mono-tabular"
                        >
                          {t.nickname}: <strong>+{t.addedSec.toFixed(2)}s</strong>{" "}
                          <span className="text-[var(--muted)]">(={t.cumulativeSec.toFixed(2)}s)</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {view.mode === "relay" && (
                <div className="relative z-10 rounded-xl border border-cyan-500/35 bg-cyan-500/[0.07] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-cyan-600 dark:text-cyan-400 inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4" /> Team {myTeam} Relay ({myTeamSize} players)
                  </span>
                  <span className="font-mono-tabular text-[var(--muted)]">
                    Equal split guide:{" "}
                    <strong className="text-[var(--text)]">
                      ~{(view.relayTargetSec / myTeamSize).toFixed(2)}s each
                    </strong>{" "}
                    to reach {view.relayTargetSec.toFixed(2)}s combined
                  </span>
                </div>
              )}

              {/* CENTERPIECE: Kinetic Chronograph Dial + Recessed Masked Readout */}
              <div className="relative z-10 flex flex-col items-center justify-center py-2 gap-5">
                {/* Split-Flap Recessed Display Chassis */}
                <div className="w-full max-w-xs rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3 shadow-inner flex flex-col items-center gap-2">
                  <div className="w-full flex items-center justify-between px-1 text-[10px] font-mono-tabular uppercase tracking-widest">
                    <span className="inline-flex items-center gap-1.5 text-[var(--muted)]">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isClockActive
                            ? "bg-rose-500 animate-ping"
                            : alreadySubmitted
                              ? "bg-emerald-500"
                              : "bg-sky-500"
                        }`}
                      />
                      {view.mode === "dont_go_over"
                        ? isClockActive || view.dontGoOverActiveStartedAt !== null
                          ? "TURN TIME ADDED"
                          : "TURN TIMER READY"
                        : isClockActive
                          ? "RUNNING BLIND"
                          : alreadySubmitted
                            ? "TIME LOCKED"
                            : "CHRONO READY"}
                    </span>
                    <span className="text-[var(--muted)]">0.01s RES</span>
                  </div>

                  <div
                    data-testid="stopwatch-digits"
                    className={`font-mono-tabular text-5xl sm:text-6xl font-black py-1 select-none ${
                      view.mode === "dont_go_over" ? "tracking-wider" : "tracking-[0.18em]"
                    } ${
                      isClockActive || (view.mode === "dont_go_over" && view.dontGoOverActiveStartedAt !== null)
                        ? "text-amber-500"
                        : alreadySubmitted
                          ? "text-emerald-500"
                          : "text-[var(--text)]"
                    }`}
                  >
                    {view.mode === "dont_go_over" ? (
                      <DgoLiveDigits
                        active={view.mode === "dont_go_over" && view.phase === "ATTEMPT"}
                        clientRunning={clientRunning}
                        clientStartPerfRef={clientStartPerfRef}
                        dontGoOverActiveStartedAt={view.dontGoOverActiveStartedAt}
                        getServerNow={getServerNow}
                      />
                    ) : (
                      "••.••"
                    )}
                  </div>

                  {view.mode === "dont_go_over" && isClockActive && (
                    <DgoMinClearBadge
                      active={view.mode === "dont_go_over" && view.phase === "ATTEMPT"}
                      clientRunning={clientRunning}
                      clientStartPerfRef={clientStartPerfRef}
                      dontGoOverActiveStartedAt={view.dontGoOverActiveStartedAt}
                      getServerNow={getServerNow}
                    />
                  )}

                  {/* Decorative kinetic waveform while ticking blindly */}
                  <div className="flex items-end justify-center gap-1 h-4 w-full px-4" aria-hidden="true">
                    {EQ_BARS.map((bar) => (
                      <motion.span
                        key={bar}
                        className={`w-1.5 rounded-full ${
                          isClockActive
                            ? "bg-amber-500"
                            : alreadySubmitted
                              ? "bg-emerald-500/60"
                              : "bg-sky-500/30"
                        }`}
                        animate={
                          isClockActive
                            ? { height: ["25%", `${45 + ((bar * 19) % 55)}%`, "30%"] }
                            : { height: alreadySubmitted ? "45%" : "25%" }
                        }
                        transition={
                          isClockActive
                            ? { duration: 0.45 + (bar % 4) * 0.12, repeat: Infinity, ease: "easeInOut" }
                            : { duration: 0.2 }
                        }
                      />
                    ))}
                  </div>
                </div>

                {/* Circular Precision Chronograph Dial */}
                {!isEliminated && (
                  <div className="relative w-[272px] h-[272px] sm:w-[300px] sm:h-[300px] flex items-center justify-center">
                    {/* 60-tick Precision SVG Bezel + Sweep Arc */}
                    <svg
                      viewBox="0 0 300 300"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      aria-hidden="true"
                    >
                      <circle
                        cx="150"
                        cy="150"
                        r="140"
                        fill="none"
                        stroke="currentColor"
                        className="text-[var(--border)]"
                        strokeWidth="1.5"
                      />

                      {DIAL_TICKS.map((tick) => {
                        const angle = (tick * 6 * Math.PI) / 180;
                        const isMajor = tick % 5 === 0;
                        const r1 = isMajor ? 128 : 133;
                        const r2 = 140;
                        const x1 = 150 + Math.sin(angle) * r1;
                        const y1 = 150 - Math.cos(angle) * r1;
                        const x2 = 150 + Math.sin(angle) * r2;
                        const y2 = 150 - Math.cos(angle) * r2;
                        return (
                          <line
                            key={tick}
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke={
                              isClockActive
                                ? isMajor
                                  ? "#f59e0b"
                                  : "rgba(245, 158, 11, 0.45)"
                                : alreadySubmitted
                                  ? "#10b981"
                                  : isMajor
                                    ? "#0ea5e9"
                                    : "rgba(14, 165, 233, 0.35)"
                            }
                            strokeWidth={isMajor ? 2.5 : 1.2}
                            strokeLinecap="round"
                          />
                        );
                      })}

                      {/* Sweeping orbital calibration arc pivoted strictly at (150, 150) */}
                      {isClockActive && (
                        <g>
                          <animateTransform
                            attributeName="transform"
                            type="rotate"
                            from="0 150 150"
                            to="360 150 150"
                            dur="1.5s"
                            repeatCount="indefinite"
                          />
                          <circle
                            cx="150"
                            cy="150"
                            r="120"
                            fill="none"
                            stroke="#f43f5e"
                            strokeWidth="4"
                            strokeDasharray="85 675"
                            strokeLinecap="round"
                            transform="rotate(-90 150 150)"
                          />
                          <circle cx="150" cy="30" r="4.5" fill="#f43f5e" />
                        </g>
                      )}

                      {/* Optional 1Hz visual heartbeat dot on bezel */}
                      {rhythmPulse && isClockActive && (
                        <circle cx="150" cy="18" r="5" fill="#f59e0b">
                          <animate attributeName="opacity" values="1;0.15;0.15" dur="1s" repeatCount="indefinite" />
                        </circle>
                      )}
                    </svg>

                    {/* Expanding Sonar Shockwaves while running */}
                    {isClockActive && (
                      <>
                        <motion.span
                          className="absolute w-48 h-48 rounded-full border-2 border-amber-500/50 pointer-events-none"
                          animate={{ scale: [1, 1.42], opacity: [0.65, 0] }}
                          transition={{ duration: 1.2, repeat: Infinity, ease: "easeOut" }}
                        />
                        <motion.span
                          className="absolute w-48 h-48 rounded-full border border-rose-500/40 pointer-events-none"
                          animate={{ scale: [1, 1.42], opacity: [0.5, 0] }}
                          transition={{ duration: 1.2, delay: 0.6, repeat: Infinity, ease: "easeOut" }}
                        />
                      </>
                    )}

                    {/* Core Center Button / Spectator Spotlight / Locked Seal */}
                    {alreadySubmitted ? (
                      <motion.div
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="relative z-10 w-48 h-48 sm:w-52 sm:h-52 rounded-full border-2 border-emerald-500 bg-emerald-500/15 flex flex-col items-center justify-center gap-2 text-emerald-600 dark:text-emerald-400 shadow-lg shadow-emerald-500/15"
                      >
                        <Lock className="w-10 h-10" />
                        <span className="font-extrabold text-xl">Submitted</span>
                        <span className="text-xs font-mono-tabular opacity-85">
                          Sealed until all finish
                        </span>
                      </motion.div>
                    ) : view.isTurnBased && !isMyTurn ? (
                      <div className="relative z-10 w-48 h-48 sm:w-52 sm:h-52 rounded-full border-2 border-dashed border-[var(--border)] bg-[var(--bg)] flex flex-col items-center justify-center gap-2.5 text-center px-4">
                        {activePlayer && (
                          <PlayerAvatar
                            avatarId={activePlayer.avatarId}
                            initials={activePlayer.initials}
                            size="lg"
                          />
                        )}
                        {view.runningIds.length > 0 ? (
                          <motion.span
                            animate={{ opacity: [1, 0.45, 1] }}
                            transition={{ duration: 0.85, repeat: Infinity }}
                            className="inline-flex items-center gap-1.5 text-amber-500 font-bold text-sm font-mono-tabular"
                          >
                            <Radio className="w-4 h-4" />{" "}
                            {view.mode === "dont_go_over" ? (
                              <DgoLiveDigits
                                active={view.mode === "dont_go_over" && view.phase === "ATTEMPT"}
                                clientRunning={clientRunning}
                                clientStartPerfRef={clientStartPerfRef}
                                dontGoOverActiveStartedAt={view.dontGoOverActiveStartedAt}
                                getServerNow={getServerNow}
                                prefix="+"
                                suffix="s adding…"
                              />
                            ) : (
                              "Running blindly…"
                            )}
                          </motion.span>
                        ) : (
                          <span className="text-xs font-semibold text-[var(--muted)]">
                            {activePlayer?.nickname ?? "Player"}&apos;s Turn
                          </span>
                        )}
                      </div>
                    ) : (
                      <motion.button
                        type="button"
                        data-chrono-btn="true"
                        data-testid="stopwatch-chrono-btn"
                        disabled={submitting || (!canAttempt && !isClockActive)}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          if (triggerStyle === "hold") {
                            if (!isClockActive) void handleStartClock();
                          } else {
                            if (isClockActive) {
                              void handleStopClock();
                            } else {
                              void handleStartClock();
                            }
                          }
                        }}
                        onPointerUp={(e) => {
                          if (triggerStyle === "hold" && isClockActive) {
                            e.preventDefault();
                            void handleStopClock();
                          }
                        }}
                        onPointerCancel={() => {
                          if (triggerStyle === "hold" && isClockActive) {
                            void handleStopClock();
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.code === "Space") {
                            e.preventDefault();
                            e.stopPropagation();
                            if (isClockActive) {
                              void handleStopClock();
                            } else {
                              void handleStartClock();
                            }
                          }
                        }}
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.94 }}
                        className={`relative z-10 w-48 h-48 sm:w-52 sm:h-52 rounded-full font-black text-2xl sm:text-3xl tracking-wider select-none touch-manipulation flex flex-col items-center justify-center gap-1.5 border-4 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-500 transition-colors ${
                          isClockActive
                            ? "bg-gradient-to-br from-rose-500 via-red-500 to-amber-500 text-white border-rose-200/80 shadow-xl shadow-rose-500/35"
                            : "bg-gradient-to-br from-sky-500 via-cyan-500 to-blue-600 text-white border-sky-200/80 shadow-xl shadow-sky-500/30"
                        }`}
                      >
                        {isClockActive ? (
                          <>
                            <Square className="w-10 h-10 fill-current drop-shadow" />
                            <span className="drop-shadow">STOP</span>
                            <span className="text-[10px] font-mono-tabular font-semibold uppercase tracking-widest opacity-85">
                              {triggerStyle === "hold" ? "Release to lock" : "Tap or Space"}
                            </span>
                          </>
                        ) : (
                          <>
                            <Play className="w-10 h-10 fill-current ml-1 drop-shadow" />
                            <span className="drop-shadow">START</span>
                            <span className="text-[10px] font-mono-tabular font-semibold uppercase tracking-widest opacity-85">
                              {triggerStyle === "hold" ? "Press & hold" : "Tap or Space"}
                            </span>
                          </>
                        )}
                      </motion.button>
                    )}
                  </div>
                )}

                {isEliminated && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-6 py-5 text-center space-y-1">
                    <Skull className="w-8 h-8 mx-auto text-rose-500" />
                    <p className="font-bold text-rose-600 dark:text-rose-400">Knocked Out</p>
                    <p className="text-xs text-[var(--muted)]">
                      You&apos;re spectating the remaining contenders until the round resolves.
                    </p>
                  </div>
                )}

                {errorMsg && (
                  <p className="text-sm font-semibold text-rose-500" role="alert">
                    {errorMsg}
                  </p>
                )}
              </div>

              {/* Bottom Telemetry Footer */}
              <div className="relative z-10 border-t border-[var(--border)] pt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular text-[var(--muted)]">
                <span>
                  Finished:{" "}
                  <strong className="text-[var(--text)]">
                    {view.submittedIds.length} / {view.aliveIds.length}
                  </strong>
                </span>
                {view.runningIds.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-500 font-bold">
                    <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                    {view.runningIds.length} stopwatch{view.runningIds.length === 1 ? "" : "es"} active
                  </span>
                ) : (
                  <span>Space or Enter toggles timer</span>
                )}
              </div>
            </div>
          )}

          {/* ================= GUESS THE TIME INPUT ================= */}
          {view.phase === "GUESS_INPUT" && (
            <div className="rounded-2xl border border-cyan-500/30 bg-[var(--surface)] p-6 sm:p-8 space-y-6 text-center">
              <div className="mx-auto w-20 h-20 rounded-2xl border-2 border-cyan-500/50 bg-cyan-500/10 flex items-center justify-center text-cyan-500">
                <Crosshair className="w-10 h-10" />
              </div>

              {view.runnerId === room.selfId ? (
                <div className="space-y-2 max-w-md mx-auto">
                  <h2 className="text-2xl font-bold">Time Locked in Stealth Vault</h2>
                  <p className="text-sm text-[var(--muted)]">
                    Even you can&apos;t see your seconds until everyone submits. If nobody lands within 10%, you win +1 point!
                  </p>
                </div>
              ) : view.myGuess !== null ? (
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 font-bold text-lg font-mono-tabular">
                    <Check className="w-5 h-5" /> Guess Locked: {view.myGuess.toFixed(2)}s
                  </div>
                  <p className="text-sm text-[var(--muted)]">Waiting for remaining guessers…</p>
                </div>
              ) : (
                <form onSubmit={handleGuessSubmit} className="max-w-md mx-auto space-y-4">
                  <p className="text-sm text-[var(--muted)]">
                    How many seconds did{" "}
                    <strong className="text-[var(--text)]">{runnerPlayer?.nickname ?? "the runner"}</strong>{" "}
                    clock before stopping?
                  </p>

                  {/* Interactive Nudge Chips */}
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {[-1.0, -0.25, 0.25, 1.0].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => nudgeGuess(delta)}
                        className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-cyan-500 text-xs font-mono-tabular font-semibold cursor-pointer"
                      >
                        {delta > 0 ? `+${delta.toFixed(2)}s` : `${delta.toFixed(2)}s`}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="120"
                      value={guessInput}
                      onChange={(e) => setGuessInput(e.target.value)}
                      placeholder="0.00"
                      className="ctp-input flex-1 font-mono-tabular text-center text-2xl font-bold"
                      autoFocus
                    />
                    <button
                      type="submit"
                      disabled={submitting || !guessInput}
                      className="ctp-btn-primary px-6 inline-flex items-center gap-1.5"
                    >
                      <Send className="w-4 h-4" /> Lock Guess
                    </button>
                  </div>
                  <div className="flex items-center justify-center gap-2 text-xs text-[var(--muted)] pt-1">
                    <span>Drag to scrub guess:</span>
                    <Scrubber
                      value={Math.min(120, Math.max(0, Number(guessInput) || 0))}
                      min={0}
                      max={120}
                      step={0.05}
                      unit="s"
                      pixelsPerStep={4}
                      className="font-mono-tabular font-bold px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)]"
                      onChange={(next) => setGuessInput(next.toFixed(2))}
                    />
                  </div>
                  {errorMsg && <p className="text-sm text-rose-500">{errorMsg}</p>}
                </form>
              )}

              <p className="text-xs font-mono-tabular text-[var(--muted)]">
                Guesses locked: {view.guessedIds.length} / {Math.max(0, room.players.length - 1)}
              </p>
            </div>
          )}

          {/* ================= FREE-FORM STUDIO ================= */}
          {view.phase === "FREE_FORM" && (
            <div className="rounded-2xl border border-sky-500/30 bg-[var(--surface)] p-6 sm:p-8 space-y-6">
              <div className="flex flex-col items-center text-center gap-5">
                <div className="inline-flex items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
                  <span>Shared Cumulative Studio Clock</span>
                  {view.freeFormRunning && (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-500 font-bold inline-flex items-center gap-1">
                      <Radio className="w-3 h-3 animate-pulse" /> {view.freeFormStartedByName}
                    </span>
                  )}
                </div>

                <div
                  data-testid="freeform-clock"
                  className={`font-mono-tabular text-5xl sm:text-7xl font-black tracking-wider px-10 py-6 rounded-2xl border-2 bg-[var(--bg)] shadow-inner ${
                    view.freeFormRunning ? "border-amber-500 text-amber-500" : "border-[var(--border)]"
                  }`}
                >
                  <FreeFormLiveDigits
                    active={view.phase === "FREE_FORM"}
                    hidden={view.freeFormHidden}
                    running={view.freeFormRunning}
                    startedAt={view.freeFormStartedAt}
                    accumulatedMs={view.freeFormAccumulatedMs}
                    getServerNow={getServerNow}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    data-chrono-btn="true"
                    onClick={() => void handleFreeFormToggle()}
                    disabled={submitting}
                    className={`ctp-btn-primary px-8 py-3.5 text-lg inline-flex items-center gap-2 border-0 ${
                      view.freeFormRunning
                        ? "!bg-gradient-to-r from-rose-500 to-amber-500 !text-white"
                        : "!bg-gradient-to-r from-sky-500 to-cyan-500 !text-white"
                    }`}
                  >
                    {view.freeFormRunning ? (
                      <>
                        <Square className="w-5 h-5 fill-current" /> Stop
                      </>
                    ) : (
                      <>
                        <Play className="w-5 h-5 fill-current" /> Start
                      </>
                    )}
                  </motion.button>

                  <button
                    type="button"
                    onClick={() => void sendAction("free_toggle_hide")}
                    className="ctp-btn-secondary px-4 py-3 inline-flex items-center gap-2 text-sm"
                  >
                    {view.freeFormHidden ? (
                      <>
                        <Eye className="w-4 h-4" /> Show Digits
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-4 h-4" /> Hide Digits
                      </>
                    )}
                  </button>

                  {isHost && (
                    <>
                      <button
                        type="button"
                        onClick={() => void sendAction("free_reset")}
                        className="ctp-btn-secondary px-4 py-3 inline-flex items-center gap-2 text-sm"
                      >
                        <RotateCcw className="w-4 h-4" /> Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendAction("free_end")}
                        className="ctp-btn-secondary px-4 py-3 inline-flex items-center gap-2 text-sm"
                      >
                        <Trophy className="w-4 h-4" /> Finish
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="border-t border-[var(--border)] pt-4 space-y-2.5">
                <h3 className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
                  Recent Lap Segments
                </h3>
                {view.freeFormHidden ? (
                  <p className="text-sm text-[var(--muted)] italic">
                    Segment log masked while Hide mode is active.
                  </p>
                ) : view.freeFormSegments.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">Hit Start and Stop to capture cumulative segments.</p>
                ) : (
                  <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {view.freeFormSegments.map((seg) => (
                      <li
                        key={seg.id}
                        className="flex items-center justify-between text-sm rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 font-mono-tabular"
                      >
                        <span>
                          <strong>{seg.nickname}</strong>{" "}
                          <span className="text-sky-500 font-semibold">
                            {seg.action === "stop" ? `+${seg.durationSec.toFixed(2)}s` : seg.action}
                          </span>
                        </span>
                        <span className="font-bold">Total: {seg.totalSec.toFixed(2)}s</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* ================= REVEAL PHASE ================= */}
          {view.phase === "REVEAL" && view.reveal && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="rounded-2xl border border-sky-500/35 bg-[var(--surface)] p-5 sm:p-7 space-y-6"
            >
              {/* Spotlight Result Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 flex items-center justify-center shrink-0">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-bold">{view.reveal.title}</h2>
                    <p className="text-sm text-[var(--muted)] mt-0.5">{view.reveal.subtitle}</p>
                  </div>
                </div>

                {isHost && (
                  <button
                    type="button"
                    data-testid="stopwatch-next-btn"
                    onClick={() => void sendAction("next_round")}
                    className="ctp-btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
                  >
                    <Zap className="w-4 h-4" />
                    {isFinalRound ? "Show Final Results" : "Next Round"}
                  </button>
                )}
              </div>

              {/* Personal Closeness Feedback Strip for this round */}
              {(() => {
                const myRec = revealAttempts.find((a) => a.playerId === room.selfId);
                if (!myRec) return null;
                const myVerdict = getClosenessVerdict(myRec.absErrorSec, myRec.deltaSec, myRec.timedOut);
                return (
                  <div className="rounded-xl border border-sky-500/35 bg-[var(--bg)] p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono-tabular font-extrabold ${
                            VERDICT_BADGE_STYLES[myVerdict.tone]
                          }`}
                        >
                          {myVerdict.badge}
                        </span>
                        <span className="font-bold text-sm">{myVerdict.title}</span>
                      </div>
                      <p className="text-xs text-[var(--muted)]">{myVerdict.message}</p>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <div className="text-sm font-black">
                        {myRec.timedOut ? "Timed Out" : `${myRec.elapsedSec.toFixed(2)}s`}
                      </div>
                      <div className="text-xs text-[var(--muted)]">
                        {myRec.timedOut ? "—" : formatDelta(myRec.deltaSec)}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Open Chronometer Arc Radar + Borderless Split Rows */}
              {["target", "exact_time", "knockout", "guess_the_time"].includes(view.mode) &&
                revealAttempts.length > 0 && (
                  <PrecisionArcBreakdown
                    attempts={revealAttempts}
                    players={room.players}
                    selfId={room.selfId}
                    winnerIds={view.reveal.winnerIds}
                    targetSec={revealTarget}
                  />
                )}

              {/* Bullseye Concentric Target Scatter Reveal */}
              {view.mode === "bullseye" && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 flex flex-col sm:flex-row items-center gap-6">
                  <svg viewBox="0 0 180 180" className="w-40 h-40 shrink-0" aria-label="Bullseye target scatter">
                    <circle cx="90" cy="90" r="80" fill="rgba(14,165,233,0.1)" stroke="#0ea5e9" strokeWidth="1.5" />
                    <circle cx="90" cy="90" r="50" fill="rgba(245,158,11,0.14)" stroke="#f59e0b" strokeWidth="1.5" />
                    <circle cx="90" cy="90" r="20" fill="rgba(16,185,129,0.24)" stroke="#10b981" strokeWidth="2" />
                    {revealAttempts.map((a, i) => {
                      const norm = Math.min(1, a.absErrorSec / Math.max(0.2, revealTarget * 0.16));
                      const angle = (i * 137.5 * Math.PI) / 180;
                      const rad = norm * 74;
                      const cx = 90 + Math.cos(angle) * rad;
                      const cy = 90 + Math.sin(angle) * rad;
                      const isBest = view.reveal?.bestShotId === a.playerId;
                      return (
                        <circle
                          key={a.playerId}
                          cx={cx}
                          cy={cy}
                          r={isBest ? 6 : 4.5}
                          fill={isBest ? "#10b981" : "#f59e0b"}
                          stroke="#fff"
                          strokeWidth="1.5"
                        />
                      );
                    })}
                  </svg>
                  <div className="space-y-2 flex-1">
                    <p className="font-bold inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                      <Award className="w-4 h-4" />
                      Best Shot:{" "}
                      {revealAttempts.find((a) => a.playerId === view.reveal?.bestShotId)?.nickname ?? "—"}
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      Center Dead-on = +3 pts • Inner Ring = +2 pts • Outer Ring = +1 pt
                    </p>
                    <div className="space-y-1.5 pt-1">
                      {revealAttempts.map((a) => (
                        <div key={a.playerId} className="flex items-center justify-between text-xs font-mono-tabular">
                          <span>
                            {a.nickname} ({a.hitLabel})
                          </span>
                          <span className="font-bold">
                            {a.elapsedSec.toFixed(2)}s • +{a.pointsAwarded}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Don't Go Over Stacked Timeline Replay */}
              {view.mode === "dont_go_over" && view.dontGoOverTurns.length > 0 && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono-tabular">
                    <span>
                      Total Reached:{" "}
                      <strong>{(view.dontGoOverTotalSec ?? 0).toFixed(2)}s</strong>
                    </span>
                    <span className="text-rose-500 font-bold">
                      Limit Line: {view.dontGoOverLimitSec.toFixed(2)}s
                    </span>
                  </div>
                  <div className="relative h-9 rounded-lg bg-[var(--surface)] border border-[var(--border)] overflow-hidden flex">
                    {(() => {
                      const scaleMax = Math.max(
                        view.dontGoOverLimitSec * 1.15,
                        view.dontGoOverTotalSec ?? view.dontGoOverLimitSec
                      );
                      return (
                        <>
                          {view.dontGoOverTurns.map((turn, idx) => {
                            const widthPct = Math.max(2, (turn.addedSec / scaleMax) * 100);
                            const colorCls = turn.busted
                              ? "bg-rose-500"
                              : turn.exactHit
                                ? "bg-emerald-500"
                                : SEGMENT_COLORS[idx % SEGMENT_COLORS.length];
                            return (
                              <div
                                key={`${turn.playerId}-${idx}`}
                                style={{ width: `${widthPct}%` }}
                                title={`${turn.nickname}: +${turn.addedSec.toFixed(2)}s (Total: ${turn.cumulativeSec.toFixed(2)}s)`}
                                className={`${colorCls} h-full border-r border-black/20 flex items-center justify-center text-[10px] font-bold text-white truncate px-1`}
                              >
                                +{turn.addedSec.toFixed(2)}
                              </div>
                            );
                          })}
                          <div
                            style={{ left: `${(view.dontGoOverLimitSec / scaleMax) * 100}%` }}
                            className="absolute top-0 bottom-0 w-0.5 bg-rose-600 dark:bg-rose-400 z-10"
                          />
                        </>
                      );
                    })()}
                  </div>
                  {view.dontGoOverOutcomeText && (
                    <p className="text-sm font-semibold">{view.dontGoOverOutcomeText}</p>
                  )}
                </div>
              )}

              {/* Relay Team Sum Comparison */}
              {view.mode === "relay" && relaySummary && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-sky-500/35 bg-sky-500/10 p-4">
                    <p className="text-xs font-mono-tabular uppercase text-sky-600 dark:text-sky-400 font-bold">
                      Team A Combined
                    </p>
                    <p className="font-mono-tabular text-2xl font-black mt-1">
                      {relaySummary.sumA.toFixed(2)}s
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      Off by {relaySummary.errA.toFixed(2)}s from {view.relayTargetSec.toFixed(2)}s
                    </p>
                  </div>
                  {!view.relayCoop && (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4">
                      <p className="text-xs font-mono-tabular uppercase text-amber-600 dark:text-amber-400 font-bold">
                        Team B Combined
                      </p>
                      <p className="font-mono-tabular text-2xl font-black mt-1">
                        {relaySummary.sumB.toFixed(2)}s
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        Off by {relaySummary.errB.toFixed(2)}s from {view.relayTargetSec.toFixed(2)}s
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Compact Leaderboard List for Ladder / Relay / DontGoOver */}
              {!["target", "exact_time", "knockout", "guess_the_time", "bullseye"].includes(view.mode) && (
                <div className="space-y-2">
                  {revealAttempts.map((a, idx) => {
                    const isWinner = view.reveal!.winnerIds.includes(a.playerId);
                    return (
                      <div
                        key={`${a.playerId}-${idx}`}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 ${
                          isWinner
                            ? "border-emerald-500 bg-emerald-500/10"
                            : "border-[var(--border)] bg-[var(--bg)]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono-tabular text-xs font-bold text-[var(--muted)]">
                            #{idx + 1}
                          </span>
                          <span className="font-semibold">{a.nickname}</span>
                          {a.teamId && (
                            <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)]">
                              Team {a.teamId}
                            </span>
                          )}
                          {a.hitLabel && (
                            <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400 font-semibold">
                              {a.hitLabel}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 font-mono-tabular text-sm">
                          <span className="font-bold">
                            {a.timedOut ? "Timed out" : `${a.elapsedSec.toFixed(2)}s`}
                          </span>
                          <span className="text-xs text-[var(--muted)]">
                            {a.timedOut ? "—" : formatDelta(a.deltaSec)}
                          </span>
                          {a.pointsAwarded > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-xs font-bold">
                              +{a.pointsAwarded}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}
        </section>

        {/* Right Live Standings Card */}
        <aside className="lg:col-span-4 ctp-card space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-500" /> Standings
            </h2>
            <span className="text-xs font-mono-tabular text-[var(--muted)]">
              {view.aliveIds.length} active
            </span>
          </div>

          <AnimatePresence>
            <div className="space-y-2">
              {sortedPlayers.map((p) => {
                const elim = view.mode === "knockout" && !view.aliveIds.includes(p.id);
                const isDone = view.submittedIds.includes(p.id);
                const isTicking = view.runningIds.includes(p.id);
                let badge: string | undefined;
                if (view.mode === "ladder") {
                  badge = `Rung ${Math.min(3, (view.rungs[p.id] ?? 0) + 1)}/3`;
                } else if (view.mode === "relay") {
                  badge = `Team ${view.relayTeams[p.id] ?? "A"}`;
                } else if (isTicking) {
                  badge = "Running…";
                } else if (isDone) {
                  badge = "Done ✓";
                }

                return (
                  <PlayerChip
                    key={p.id}
                    player={p}
                    isSelf={p.id === room.selfId}
                    eliminated={elim}
                    score={view.scores[p.id] ?? 0}
                    extraBadge={badge}
                  />
                );
              })}
            </div>
          </AnimatePresence>
        </aside>
      </div>

      {gameMeta && (
        <HowToPlayModal
          open={howToOpen}
          onClose={() => setHowToOpen(false)}
          gameName={gameMeta.name}
          info={gameMeta.howToPlay}
        />
      )}
    </div>
  );
}

function TargetIconFallback() {
  return <Timer className="w-6 h-6" />;
}
