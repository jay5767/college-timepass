import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  Brain,
  Check,
  FastForward,
  Flame,
  Globe2,
  HelpCircle,
  Lightbulb,
  Lock,
  LogOut,
  SkipForward,
  Sparkles,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { CountdownRing } from "../../components/CountdownRing";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";
import { PictureQuizVisual, type TriviaVisualSpec } from "./PictureQuizVisual";

interface TriviaRevealData {
  correctIndex: number;
  explanation: string;
  distribution: [number, number, number, number];
  pointsGained: Record<string, number>;
  chosenByPlayer: Record<string, number | null>;
  responseMsByPlayer: Record<string, number | null>;
  rankDelta: Record<string, number>;
  doubledPlayers: string[];
}

interface TriviaView {
  phase: "INTRO" | "QUESTION" | "REVEAL";
  questionNumber: number;
  totalQuestions: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;
  lifelineEnabled: boolean;
  allowHints: boolean;
  allowDoubleOrNothing: boolean;
  allowSkip: boolean;
  category: string;
  difficulty: 1 | 2 | 3;
  region: "world" | "india";
  question: string | null;
  options: [string, string, string, string] | null;
  visual: TriviaVisualSpec | null;
  lockedIds: string[];
  myPendingOption: number | null;
  myLockedChoice: { optionIndex: number | null } | null;
  myUsed5050: boolean;
  myEliminatedOptions: number[];
  myHintsLeft: number;
  myHintText: string | null;
  myUsedDouble: boolean;
  myDoubleActive: boolean;
  scores: Record<string, number>;
  streaks: Record<string, number>;
  correctCount: Record<string, number>;
  reveal: TriviaRevealData | null;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

const OPTION_BADGE_THEMES = [
  "bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/35",
  "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35",
  "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35",
  "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35",
];

const DIFFICULTY_META: Record<1 | 2 | 3, { label: string; style: string }> = {
  1: {
    label: "Easy",
    style: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/35",
  },
  2: {
    label: "Medium",
    style: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35",
  },
  3: {
    label: "Hard",
    style: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35",
  },
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

export default function TriviaPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom } = useSocket();
  const { playSound } = useSound();
  const view = room.gameView as TriviaView | undefined;
  const gameMeta = PLANNED_GAME_CATALOG.find((g) => g.id === "trivia-blitz");

  const [howToOpen, setHowToOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
  }, [view?.questionNumber, view?.phase]);

  const isHost = room.players.some((p) => p.id === room.selfId && p.isHost);
  const isLocked = view ? view.myLockedChoice !== null : false;
  const myLockedIdx = view?.myLockedChoice?.optionIndex ?? null;
  const didPass = Boolean(view?.myLockedChoice && view.myLockedChoice.optionIndex === null);
  const isFinalQuestion = view ? view.questionNumber >= view.totalQuestions : false;
  const myStreak = view?.streaks[room.selfId] ?? 0;

  const handleOptionTap = useCallback(
    async (idx: number) => {
      if (!view || view.phase !== "QUESTION" || isLocked || submitting) return;
      if (view.myEliminatedOptions.includes(idx)) return;
      setErrorMsg(null);

      if (view.myPendingOption === idx) {
        setSubmitting(true);
        playSound("success");
        const res = await sendAction("lock_answer", { optionIndex: idx });
        setSubmitting(false);
        if (!res.ok) setErrorMsg(res.error ?? "Could not lock answer.");
        return;
      }

      playSound("tap");
      const res = await sendAction("select_answer", { optionIndex: idx });
      if (!res.ok) setErrorMsg(res.error ?? "Could not select option.");
    },
    [isLocked, playSound, sendAction, submitting, view]
  );

  const handleLockClick = useCallback(async () => {
    if (!view || view.phase !== "QUESTION" || isLocked || submitting) return;
    if (view.myPendingOption === null) return;
    setSubmitting(true);
    setErrorMsg(null);
    playSound("success");
    const res = await sendAction("lock_answer", { optionIndex: view.myPendingOption });
    setSubmitting(false);
    if (!res.ok) setErrorMsg(res.error ?? "Could not lock answer.");
  }, [isLocked, playSound, sendAction, submitting, view]);

  const handlePowerUp = useCallback(
    async (action: "use_5050" | "use_hint" | "use_double" | "pass_question" | "skip_question") => {
      if (submitting) return;
      setSubmitting(true);
      setErrorMsg(null);
      playSound("tick");
      const res = await sendAction(action);
      setSubmitting(false);
      if (!res.ok) setErrorMsg(res.error ?? "Action unavailable.");
    },
    [playSound, sendAction, submitting]
  );

  // Keyboard shortcuts: 1-4 select, Enter locks selected answer (disabled while typing in chat!)
  useEffect(() => {
    if (!view || howToOpen || view.phase !== "QUESTION" || isLocked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || isEditableElement(e.target)) return;
      if (["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        void handleOptionTap(idx);
      } else if (e.key === "Enter" && view.myPendingOption !== null) {
        e.preventDefault();
        void handleLockClick();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleLockClick, handleOptionTap, howToOpen, isLocked, view]);

  const sortedPlayers = useMemo(() => {
    if (!view) return room.players;
    return [...room.players].sort((a, b) => (view.scores[b.id] ?? 0) - (view.scores[a.id] ?? 0));
  }, [room.players, view]);

  if (!view) {
    return (
      <div className="ctp-container py-6">
        <div className="ctp-card text-center py-14 space-y-3">
          <Zap className="w-8 h-8 mx-auto text-violet-500 animate-pulse" />
          <p className="text-[var(--muted)] font-medium">Loading Trivia Blitz deck…</p>
        </div>
      </div>
    );
  }

  const diffMeta = DIFFICULTY_META[view.difficulty];
  const totalVotesInReveal = view.reveal
    ? Math.max(1, view.reveal.distribution.reduce((a, b) => a + b, 0))
    : 1;

  return (
    <div className="ctp-container py-6 space-y-6">
      {/* Top Quiz Show Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider">
            <span className="px-2.5 py-1 rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-400 border border-violet-500/35 font-bold inline-flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" /> Trivia Blitz
            </span>
            <span className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--surface)] font-bold">
              Q {view.questionNumber} / {view.totalQuestions}
            </span>
            <span className={`px-2.5 py-1 rounded-full border font-bold ${diffMeta.style}`}>
              {diffMeta.label}
            </span>
            <span className="px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] inline-flex items-center gap-1">
              <Globe2 className="w-3 h-3" /> {view.category}
            </span>
            {myStreak >= 2 && (
              <span className="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/40 font-extrabold inline-flex items-center gap-1">
                <Flame className="w-3.5 h-3.5" /> {myStreak}× Streak (+{Math.min(60, (myStreak - 1) * 20)})
              </span>
            )}
          </div>

          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {view.phase === "INTRO"
              ? "Get Ready!"
              : view.phase === "REVEAL"
                ? "Answer Reveal"
                : didPass
                  ? "Passed — Waiting for Players…"
                  : isLocked
                    ? "Answer Locked — Waiting for Players…"
                    : view.myDoubleActive
                      ? "⚡ Double or Nothing Active! Lock Carefully"
                      : "Pick an Option (1–4) & Lock It In"}
          </h1>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {view.phaseDeadline && (
            <CountdownRing
              deadline={view.phaseDeadline}
              totalSeconds={view.phaseTotalSec}
              size={64}
            />
          )}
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Quiz Stage */}
        <section className="lg:col-span-8 space-y-5">
          {/* ================= INTRO PHASE (2s) ================= */}
          {view.phase === "INTRO" && (
            <motion.div
              key={`intro-${view.questionNumber}`}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.25 }}
              className="relative overflow-hidden rounded-2xl border border-violet-500/35 bg-gradient-to-br from-violet-500/15 via-amber-500/10 to-[var(--surface)] p-10 sm:p-14 text-center space-y-4"
            >
              <div className="mx-auto w-16 h-16 rounded-2xl bg-violet-500 text-white flex items-center justify-center shadow-lg shadow-violet-500/30">
                <Brain className="w-9 h-9" />
              </div>
              <p className="text-xs font-mono-tabular uppercase tracking-[0.2em] text-violet-600 dark:text-violet-400 font-bold">
                Question {view.questionNumber} of {view.totalQuestions}
              </p>
              <h2
                data-testid="trivia-intro-category"
                className="text-3xl sm:text-4xl font-black tracking-tight"
              >
                {view.category}
              </h2>
              <div className="flex items-center justify-center gap-2">
                <span className={`px-3 py-1 rounded-full border text-xs font-bold ${diffMeta.style}`}>
                  {diffMeta.label} Difficulty
                </span>
                <span className="px-3 py-1 rounded-full border border-[var(--border)] bg-[var(--bg)] text-xs font-mono-tabular uppercase text-[var(--muted)]">
                  {view.region}
                </span>
              </div>
            </motion.div>
          )}

          {/* ================= QUESTION & REVEAL PHASES ================= */}
          {(view.phase === "QUESTION" || view.phase === "REVEAL") && view.question && view.options && (
            <div className="space-y-5">
              {/* Question Banner (+ Picture Quiz visual + Power-ups + Hint strip) */}
              <motion.div
                key={`q-${view.questionNumber}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`rounded-2xl border p-5 sm:p-7 space-y-4 transition-colors ${
                  view.myDoubleActive && view.phase === "QUESTION"
                    ? "border-2 border-amber-500 bg-gradient-to-br from-amber-500/15 via-violet-500/[0.06] to-[var(--surface)] shadow-lg shadow-amber-500/10"
                    : "border-violet-500/30 bg-gradient-to-br from-violet-500/[0.07] to-[var(--surface)]"
                }`}
              >
                {/* Top Power-Ups & Host Skip Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular uppercase tracking-wider text-violet-600 dark:text-violet-400 font-bold inline-flex items-center gap-2">
                    <span>
                      {view.category} •{" "}
                      {view.myDoubleActive ? "⚡ 2× STAKES (+300 / -100)" : "+Up to 150 pts"}
                    </span>
                  </span>

                  {view.phase === "QUESTION" && (
                    <div className="flex flex-wrap items-center gap-2">
                      {view.allowHints && (
                        <button
                          type="button"
                          data-testid="trivia-hint-btn"
                          disabled={
                            isLocked ||
                            Boolean(view.myHintText) ||
                            view.myHintsLeft <= 0 ||
                            submitting
                          }
                          onClick={() => void handlePowerUp("use_hint")}
                          className="px-3 py-1.5 rounded-full text-xs font-mono-tabular font-bold border border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500 hover:text-white disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Lightbulb className="w-3.5 h-3.5" />
                          {view.myHintText ? "Hint Shown" : `Hint (${view.myHintsLeft}) -30`}
                        </button>
                      )}

                      {view.lifelineEnabled && (
                        <button
                          type="button"
                          data-testid="trivia-5050-btn"
                          disabled={isLocked || view.myUsed5050 || submitting}
                          onClick={() => void handlePowerUp("use_5050")}
                          className="px-3 py-1.5 rounded-full text-xs font-mono-tabular font-bold border border-violet-500/40 bg-violet-500/10 text-violet-600 dark:text-violet-400 hover:bg-violet-500 hover:text-white disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          {view.myUsed5050 ? "50:50 Used" : "50:50"}
                        </button>
                      )}

                      {view.allowDoubleOrNothing && (
                        <button
                          type="button"
                          data-testid="trivia-double-btn"
                          disabled={isLocked || view.myUsedDouble || submitting}
                          onClick={() => void handlePowerUp("use_double")}
                          className={`px-3 py-1.5 rounded-full text-xs font-mono-tabular font-bold border inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed ${
                            view.myDoubleActive
                              ? "border-amber-500 bg-amber-500 text-black shadow"
                              : view.myUsedDouble
                                ? "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] opacity-45"
                                : "border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500 hover:text-black"
                          }`}
                        >
                          <Zap className="w-3.5 h-3.5" />
                          {view.myDoubleActive
                            ? "2× ACTIVE!"
                            : view.myUsedDouble
                              ? "2× Used"
                              : "Double or Nothing"}
                        </button>
                      )}

                      {isHost && view.allowSkip && (
                        <button
                          type="button"
                          data-testid="trivia-host-skip-btn"
                          disabled={submitting}
                          onClick={() => void handlePowerUp("skip_question")}
                          title="Skip this question immediately for everyone"
                          className="px-3 py-1.5 rounded-full text-xs font-mono-tabular font-semibold border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--text)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FastForward className="w-3.5 h-3.5" /> Skip Q
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Picture Quiz Visual Card (if present) */}
                {view.visual && <PictureQuizVisual visual={view.visual} />}

                <h2
                  data-testid="trivia-question-text"
                  className="text-xl sm:text-2xl font-bold leading-snug"
                >
                  {view.question}
                </h2>

                {/* Private Hint Strip during QUESTION */}
                {view.phase === "QUESTION" && view.myHintText && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    data-testid="trivia-hint-text"
                    className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-sm flex items-start gap-2.5"
                  >
                    <Lightbulb className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
                    <span>{view.myHintText}</span>
                  </motion.div>
                )}

                {/* Reveal Explanation Strip */}
                {view.phase === "REVEAL" && view.reveal && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.08] px-4 py-3 text-sm flex items-start gap-2.5"
                  >
                    <Sparkles className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <p data-testid="trivia-explanation" className="text-[var(--text)]">
                      {view.reveal.explanation}
                    </p>
                  </motion.div>
                )}
              </motion.div>

              {/* 2x2 Options Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {view.options.map((optionText, idx) => {
                  const eliminated = view.myEliminatedOptions.includes(idx);
                  const isSelected = view.myPendingOption === idx;
                  const isMyLockedChoice = myLockedIdx === idx;
                  const reveal = view.reveal;
                  const isCorrect = reveal ? reveal.correctIndex === idx : false;
                  const myFinalPick = reveal ? (reveal.chosenByPlayer[room.selfId] ?? null) : null;
                  const isMyWrongPick = Boolean(reveal && myFinalPick === idx && !isCorrect);

                  let tileClass =
                    "border-[var(--border)] bg-[var(--bg)] hover:border-violet-500 hover:bg-violet-500/[0.04]";
                  if (reveal) {
                    if (isCorrect) {
                      tileClass =
                        "border-2 border-emerald-500 bg-emerald-500/15 ring-2 ring-emerald-500/25";
                    } else if (isMyWrongPick) {
                      tileClass = "border-2 border-rose-500 bg-rose-500/15";
                    } else {
                      tileClass = "border-[var(--border)] bg-[var(--surface)] opacity-65";
                    }
                  } else if (eliminated) {
                    tileClass =
                      "border-dashed border-[var(--border)] bg-[var(--surface)] opacity-35 line-through cursor-not-allowed";
                  } else if (isMyLockedChoice) {
                    tileClass =
                      "border-2 border-violet-500 bg-violet-500/15 ring-2 ring-violet-500/30";
                  } else if (isSelected) {
                    tileClass = "border-2 border-amber-500 bg-amber-500/10";
                  }

                  const voteCount = reveal ? reveal.distribution[idx] : 0;
                  const votePct = reveal ? Math.round((voteCount / totalVotesInReveal) * 100) : 0;

                  return (
                    <motion.button
                      key={idx}
                      type="button"
                      data-testid={`trivia-option-${idx}`}
                      disabled={view.phase !== "QUESTION" || isLocked || eliminated || submitting}
                      onClick={() => void handleOptionTap(idx)}
                      whileTap={
                        view.phase === "QUESTION" && !isLocked && !eliminated
                          ? { scale: 0.98 }
                          : undefined
                      }
                      className={`relative overflow-hidden rounded-2xl border p-4 text-left flex flex-col justify-between gap-3 min-h-[84px] transition-all cursor-pointer disabled:cursor-default ${tileClass}`}
                    >
                      <div className="flex items-start justify-between gap-3 w-full">
                        <div className="flex items-start gap-3">
                          <span
                            className={`w-8 h-8 rounded-xl border flex items-center justify-center font-mono-tabular font-black text-sm shrink-0 ${
                              reveal && isCorrect
                                ? "bg-emerald-500 text-white border-emerald-500"
                                : reveal && isMyWrongPick
                                  ? "bg-rose-500 text-white border-rose-500"
                                  : OPTION_BADGE_THEMES[idx]
                            }`}
                          >
                            {OPTION_LETTERS[idx]}
                          </span>
                          <span className="font-semibold text-sm sm:text-base leading-snug pt-0.5">
                            {optionText}
                          </span>
                        </div>

                        {reveal && isCorrect && (
                          <Check className="w-5 h-5 text-emerald-500 shrink-0 mt-1" />
                        )}
                        {reveal && isMyWrongPick && (
                          <X className="w-5 h-5 text-rose-500 shrink-0 mt-1" />
                        )}
                        {!reveal && isMyLockedChoice && (
                          <Lock className="w-4 h-4 text-violet-500 shrink-0 mt-1" />
                        )}
                      </div>

                      {reveal && (
                        <div className="w-full space-y-1 pt-1">
                          <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[var(--muted)]">
                            <span>
                              {voteCount} player{voteCount === 1 ? "" : "s"}
                            </span>
                            <span>{votePct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[var(--surface)] overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${votePct}%` }}
                              transition={{ duration: 0.35 }}
                              className={`h-full rounded-full ${
                                isCorrect
                                  ? "bg-emerald-500"
                                  : isMyWrongPick
                                    ? "bg-rose-500"
                                    : "bg-violet-500/60"
                              }`}
                            />
                          </div>
                        </div>
                      )}
                    </motion.button>
                  );
                })}
              </div>

              {/* Lock Answer / Pass Bar (QUESTION) or Next Question Bar (REVEAL) */}
              {view.phase === "QUESTION" && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                  <div className="text-xs text-[var(--muted)]">
                    {didPass ? (
                      <span className="font-semibold">You passed on this question (0 pts).</span>
                    ) : isLocked ? (
                      <span className="text-violet-600 dark:text-violet-400 font-bold inline-flex items-center gap-1.5">
                        <Check className="w-4 h-4" /> Locked option{" "}
                        {OPTION_LETTERS[myLockedIdx ?? 0]}! Waiting for others…
                      </span>
                    ) : view.myPendingOption !== null ? (
                      <span>
                        Selected <strong>{OPTION_LETTERS[view.myPendingOption]}</strong> — tap again or hit Lock Answer!
                      </span>
                    ) : (
                      <span>Tap an option (or press 1–4) to choose.</span>
                    )}
                  </div>

                  {!isLocked && (
                    <div className="flex items-center gap-2">
                      {view.allowSkip && (
                        <button
                          type="button"
                          data-testid="trivia-pass-btn"
                          disabled={submitting}
                          onClick={() => void handlePowerUp("pass_question")}
                          className="ctp-btn-secondary px-4 text-xs inline-flex items-center gap-1.5"
                        >
                          <SkipForward className="w-3.5 h-3.5" /> Pass
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="trivia-lock-btn"
                        disabled={view.myPendingOption === null || submitting}
                        onClick={() => void handleLockClick()}
                        className="ctp-btn-primary !bg-violet-600 !text-white !border-violet-500 px-5 disabled:opacity-40"
                      >
                        <Lock className="w-4 h-4" /> Lock Answer
                      </button>
                    </div>
                  )}
                </div>
              )}

              {view.phase === "REVEAL" && view.reveal && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
                  <div className="text-sm font-semibold">
                    {(() => {
                      const gained = view.reveal!.pointsGained[room.selfId] ?? 0;
                      const doubled = view.reveal!.doubledPlayers.includes(room.selfId);
                      if (gained > 0) {
                        return (
                          <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
                            <Flame className="w-4 h-4" /> +{gained} points earned
                            {doubled ? " (⚡ 2× DOUBLE HIT!)" : "!"}
                          </span>
                        );
                      }
                      if (gained < 0) {
                        return (
                          <span className="text-rose-500 font-bold">
                            ⚡ Double or Nothing missed: {gained} pts!
                          </span>
                        );
                      }
                      return (
                        <span className="text-[var(--muted)]">
                          No points this question — keep the focus!
                        </span>
                      );
                    })()}
                  </div>

                  {isHost ? (
                    <button
                      type="button"
                      data-testid="trivia-next-btn"
                      onClick={() => void sendAction("next_question")}
                      className="ctp-btn-primary px-5 inline-flex items-center gap-2"
                    >
                      <Zap className="w-4 h-4" />
                      {isFinalQuestion ? "Show Final Results" : "Next Question"}
                    </button>
                  ) : (
                    <span className="text-xs text-[var(--muted)] font-mono-tabular">
                      Waiting for host to advance…
                    </span>
                  )}
                </div>
              )}

              {errorMsg && (
                <p className="text-sm font-medium text-rose-500" role="alert">
                  {errorMsg}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Right Live Quiz Leaderboard */}
        <aside className="lg:col-span-4 ctp-card space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" /> <span className="fx-ember">Standings</span>
            </h2>
            <span className="text-xs font-mono-tabular text-[var(--muted)]">
              {view.phase === "QUESTION"
                ? `${view.lockedIds.length}/${room.players.length} locked`
                : `${room.players.length} players`}
            </span>
          </div>

          <AnimatePresence>
            <div className="divide-y divide-[var(--border)]">
              {sortedPlayers.map((p, rankIdx) => {
                const locked = view.lockedIds.includes(p.id);
                const gained = view.reveal ? (view.reveal.pointsGained[p.id] ?? 0) : 0;
                const delta = view.reveal ? (view.reveal.rankDelta[p.id] ?? 0) : 0;
                const streak = view.streaks[p.id] ?? 0;
                const isSelf = p.id === room.selfId;

                return (
                  <motion.div
                    layout
                    key={p.id}
                    className={`py-2.5 px-2 flex items-center justify-between gap-2 rounded-lg ${
                      isSelf ? "bg-violet-500/[0.06]" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono-tabular text-xs font-bold text-[var(--muted)] w-5">
                        #{rankIdx + 1}
                      </span>
                      <PlayerAvatar avatarId={p.avatarId} initials={p.initials} size="xs" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold truncate">{p.nickname}</span>
                          {streak >= 2 && (
                            <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold">
                              🔥{streak}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-[var(--muted)]">
                          {view.phase === "QUESTION"
                            ? locked
                              ? "✓ Answered"
                              : "Thinking…"
                            : gained > 0
                              ? `+${gained} pts`
                              : gained < 0
                                ? `${gained} pts`
                                : `${view.correctCount[p.id] ?? 0} correct`}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
                      {view.phase === "REVEAL" && delta !== 0 && (
                        <span
                          className={`text-[11px] font-bold inline-flex items-center ${
                            delta > 0 ? "text-emerald-500" : "text-rose-500"
                          }`}
                        >
                          {delta > 0 ? (
                            <>
                              <ArrowUp className="w-3 h-3" />
                              {delta}
                            </>
                          ) : (
                            <>
                              <ArrowDown className="w-3 h-3" />
                              {Math.abs(delta)}
                            </>
                          )}
                        </span>
                      )}
                      {view.phase === "QUESTION" && locked && (
                        <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <span className="text-sm font-black">{view.scores[p.id] ?? 0}</span>
                    </div>
                  </motion.div>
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
