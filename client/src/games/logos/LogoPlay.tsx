import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  Check,
  Eye,
  FastForward,
  HelpCircle,
  KeyRound,
  LogOut,
  Search,
  SkipForward,
  Sparkles,
  Tag,
  Type,
  Wand2,
  X,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { CountdownRing } from "../../components/CountdownRing";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";
import { ObscuredLogoCanvas, type ConcreteObscuringStyle } from "./ObscuredLogoCanvas";

type LogoHintKind = "category" | "pattern" | "first_letter" | "clear_step";

interface LogoRevealData {
  brandId: string;
  brandName: string;
  aliases: string[];
  category: string;
  difficulty: 1 | 2 | 3;
  svgPath: string;
  brandColor: string;
  correctOptionIndex: number | null;
  correctPlayerIds: string[];
  pointsGained: Record<string, number>;
  clarityByPlayer: Record<string, number>;
  elapsedMsByPlayer: Record<string, number>;
  chosenOptionByPlayer: Record<string, number | null>;
}

interface LogoView {
  phase: "INTRO" | "GUESS" | "REVEAL";
  roundNumber: number;
  totalRounds: number;
  phaseStartedAt: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;
  allowHints: boolean;
  difficulty: 1 | 2 | 3;
  answerMode: "multiple_choice" | "typed";
  obscuring: ConcreteObscuringStyle;
  focalPoint: { x: number; y: number };
  svgPath: string | null;
  brandColor: string | null;
  options: [string, string, string, string] | null;
  finishedPlayerIds: string[];
  mySubmission: {
    correct: boolean;
    points: number;
    clarity: number;
    chosenOptionIndex: number | null;
  } | null;
  myAttemptsUsed: number;
  maxTypedAttempts: number;
  myWrongFeedback: { message: string; at: number } | null;
  myUsedHints: LogoHintKind[];
  myClearSteps: number;
  myHints: {
    category: string | null;
    pattern: string | null;
    firstLetter: string | null;
  };
  scores: Record<string, number>;
  correctCount: Record<string, number>;
  reveal: LogoRevealData | null;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

const OBSCURING_LABELS: Record<ConcreteObscuringStyle, string> = {
  none: "Static Logo",
  blur: "Gaussian Blur",
  pixelate: "Pixel Mosaic",
  zoom_out: "Macro Zoom-Out",
  partial_reveal: "Spotlight Iris",
};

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

const OPTION_BADGE_THEMES = [
  "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35",
  "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/35",
  "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35",
  "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35",
];

function isEditableOtherThan(target: EventTarget | null, allowId?: string): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (allowId && target.id === allowId) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

export function LogoPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom, getServerNow } = useSocket();
  const { playSound } = useSound();
  const game = (room.gameView as LogoView | null | undefined) ?? null;
  const [howToOpen, setHowToOpen] = useState(false);
  const [typedGuess, setTypedGuess] = useState("");
  const [liveProgress, setLiveProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const isSpectator = Boolean(self?.spectator);
  const meta =
    room.availableGames.find((g) => g.id === "guess-the-logo") ??
    PLANNED_GAME_CATALOG.find((g) => g.id === "guess-the-logo")!;

  // Smooth 60fps progress tracker from server phaseStartedAt -> phaseDeadline
  useEffect(() => {
    if (!game || game.phase !== "GUESS" || !game.phaseDeadline) {
      setLiveProgress(game?.phase === "REVEAL" ? 1 : 0);
      return;
    }

    let rafId = 0;
    const totalMs = Math.max(1000, game.phaseTotalSec * 1000);
    const update = () => {
      const serverNow = getServerNow();
      const elapsed = Math.max(0, serverNow - game.phaseStartedAt);
      const ratio = Math.min(1, elapsed / totalMs);
      setLiveProgress(ratio);
      if (ratio < 1) {
        rafId = window.requestAnimationFrame(update);
      }
    };
    rafId = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(rafId);
  }, [game?.phase, game?.phaseStartedAt, game?.phaseDeadline, game?.phaseTotalSec, getServerNow]);

  // Reset typed box & clear errors on new round
  useEffect(() => {
    setTypedGuess("");
    setErrorMsg(null);
  }, [game?.roundNumber, game?.phase]);

  // Shake feedback on wrong typed attempt or sound cue on reveal
  useEffect(() => {
    if (game?.myWrongFeedback?.at) {
      setShakeKey((k) => k + 1);
      playSound("tick");
    }
  }, [game?.myWrongFeedback?.at, playSound]);

  useEffect(() => {
    if (game?.phase === "REVEAL" && game.mySubmission) {
      playSound(game.mySubmission.correct ? "success" : "tick");
    }
  }, [game?.phase, game?.mySubmission, playSound]);

  const handleOptionPick = useCallback(
    async (optionIndex: number) => {
      if (!game || game.phase !== "GUESS" || isSpectator || game.mySubmission) return;
      setErrorMsg(null);
      const res = await sendAction("select_option", { optionIndex });
      if (!res.ok) setErrorMsg(res.error ?? "Could not lock option.");
    },
    [game, isSpectator, sendAction]
  );

  const handleTypedSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!game || game.phase !== "GUESS" || isSpectator || game.mySubmission) return;
    const cleaned = typedGuess.trim();
    if (!cleaned) return;
    setErrorMsg(null);
    const res = await sendAction("submit_typed", { text: cleaned });
    if (!res.ok) {
      setErrorMsg(res.error ?? "Submission failed.");
      setShakeKey((k) => k + 1);
    } else {
      setTypedGuess("");
    }
  };

  const handleHint = async (kind: LogoHintKind) => {
    if (!game || game.phase !== "GUESS" || isSpectator || game.mySubmission) return;
    const res = await sendAction("use_hint", { kind });
    if (!res.ok) {
      setErrorMsg(res.error ?? "Hint unavailable.");
    } else {
      playSound("tap");
    }
  };

  // Keyboard shortcuts 1-4 in Multiple Choice mode
  useEffect(() => {
    if (!game || game.phase !== "GUESS" || game.answerMode !== "multiple_choice" || isSpectator) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableOtherThan(e.target)) return;
      if (game.mySubmission) return;
      const idx = ["1", "2", "3", "4"].indexOf(e.key);
      if (idx !== -1) {
        e.preventDefault();
        void handleOptionPick(idx);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [game, isSpectator, handleOptionPick]);

  const sortedStandings = useMemo(() => {
    if (!game) return [];
    return [...room.players]
      .filter((p) => !p.spectator)
      .sort((a, b) => (game.scores[b.id] ?? 0) - (game.scores[a.id] ?? 0));
  }, [room.players, game]);

  if (!game) return null;

  const effectiveClarity = Math.min(1, liveProgress + game.myClearSteps * 0.25);
  const clarityPct = Math.round(effectiveClarity * 100);
  const potentialSpeedBonus = Math.round(50 * Math.max(0, 1 - effectiveClarity));
  const diffMeta = DIFFICULTY_META[game.difficulty];
  const isSolvedByMe = Boolean(game.mySubmission?.correct);
  const showSharp = game.phase === "REVEAL" || isSolvedByMe;

  return (
    <div className="ctp-container py-6 space-y-6">
      {/* PhaseHeader */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold">
              <Search className="w-3 h-3" /> Guess the Logo
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--text)]">
              Logo {game.roundNumber} / {game.totalRounds}
            </span>
            <span className={`px-2.5 py-0.5 rounded-full border font-semibold ${diffMeta.style}`}>
              {diffMeta.label}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)]">
              <Eye className="w-3 h-3" /> {OBSCURING_LABELS[game.obscuring]}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {game.phase === "INTRO" && "Get Ready for the Next Logo..."}
            {game.phase === "GUESS" &&
              (game.answerMode === "typed"
                ? "Type the Brand Name (Up to 3 Attempts)"
                : "Spot the Brand & Pick Quickly (Keys 1–4)")}
            {game.phase === "REVEAL" && `It's ${game.reveal?.brandName ?? "Brand Reveal"}!`}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          {game.phaseDeadline && (
            <CountdownRing deadline={game.phaseDeadline} totalSeconds={game.phaseTotalSec} size={56} />
          )}
          <button
            type="button"
            onClick={() => setHowToOpen(true)}
            className="ctp-btn-secondary min-h-[42px] px-3"
            aria-label="How to Play"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => leaveRoom()}
            className="ctp-btn-secondary min-h-[42px] px-3 text-xs"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Game Stage */}
        <div className="lg:col-span-8 space-y-5">
          {game.phase === "INTRO" && (
            <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-amber-500/15 via-orange-500/10 to-rose-500/10 p-10 text-center space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--bg)] border border-[var(--border)] text-xs font-mono-tabular uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                {OBSCURING_LABELS[game.obscuring]} ·{" "}
                {game.answerMode === "typed" ? "Typed Answer" : "Multiple Choice"}
              </div>
              <div className="text-3xl sm:text-4xl font-bold tracking-tight">
                Logo {game.roundNumber} of {game.totalRounds}
              </div>
              <p className="text-sm text-[var(--muted)]">
                Answer early for up to +50 obscurity bonus points!
              </p>
            </div>
          )}

          {game.phase !== "INTRO" && (game.svgPath || game.reveal?.svgPath) && (
            <div className="space-y-5">
              {/* Showcase Stage */}
              <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-[var(--surface)] to-rose-500/10 p-6 sm:p-8 flex flex-col items-center gap-5">
                <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular">
                  <span className="text-amber-600 dark:text-amber-400 font-semibold uppercase tracking-wider">
                    {game.phase === "REVEAL"
                      ? `BRAND REVEAL · ${game.reveal?.category}`
                      : game.obscuring === "none"
                        ? `STATIC LOGO · SPEED BONUS +${potentialSpeedBonus}`
                        : `CLARITY ${clarityPct}% · SPEED BONUS +${potentialSpeedBonus}`}
                  </span>
                  {game.phase === "GUESS" && isHost && (
                    <button
                      type="button"
                      data-testid="logo-skip-btn"
                      onClick={() => void sendAction("skip_logo")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)] transition-colors"
                    >
                      <SkipForward className="w-3.5 h-3.5" /> Skip Logo
                    </button>
                  )}
                </div>

                {/* Logo Display Canvas */}
                <ObscuredLogoCanvas
                  svgPath={game.reveal?.svgPath ?? game.svgPath ?? ""}
                  brandColor={game.reveal?.brandColor ?? game.brandColor ?? "#111111"}
                  obscuring={game.obscuring}
                  clarity={effectiveClarity}
                  focalPoint={game.focalPoint}
                  revealed={showSharp}
                  label={game.reveal?.brandName ?? "Mystery Brand Logo"}
                />

                {/* Clarity or Speed Progress Bar during GUESS */}
                {game.phase === "GUESS" && (
                  <div className="w-full max-w-sm space-y-1.5">
                    <div className="h-2 rounded-full bg-[var(--border)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500 transition-[width] duration-75"
                        style={{
                          width: `${
                            game.obscuring === "none"
                              ? Math.max(0, Math.round((1 - liveProgress) * 100))
                              : clarityPct
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Revealed Brand Headline & Badges */}
                {game.phase === "REVEAL" && game.reveal && (
                  <div className="text-center space-y-2">
                    <h2 data-testid="logo-reveal-brand" className="text-2xl sm:text-3xl font-bold tracking-tight">
                      {game.reveal.brandName}
                    </h2>
                    <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-full border border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold">
                        {game.reveal.category}
                      </span>
                      {game.reveal.aliases.length > 0 && (
                        <span className="text-[var(--muted)]">
                          Also accepted: {game.reveal.aliases.slice(0, 3).join(", ")}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Personal Hint Chips */}
                {(game.myHints.category || game.myHints.pattern || game.myHints.firstLetter) && (
                  <div data-testid="logo-hint-chips" className="flex flex-wrap items-center justify-center gap-2">
                    {game.myHints.category && (
                      <span
                        data-testid="logo-hint-category-chip"
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-sky-500/35 bg-sky-500/10 text-sky-600 dark:text-sky-400 text-xs font-semibold"
                      >
                        <Tag className="w-3.5 h-3.5" /> Category: {game.myHints.category}
                      </span>
                    )}
                    {game.myHints.pattern && (
                      <span
                        data-testid="logo-hint-pattern-chip"
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-violet-500/35 bg-violet-500/10 text-violet-600 dark:text-violet-400 text-xs font-mono-tabular font-bold tracking-wider"
                      >
                        <Type className="w-3.5 h-3.5" /> {game.myHints.pattern}
                      </span>
                    )}
                    {game.myHints.firstLetter && (
                      <span
                        data-testid="logo-hint-letter-chip"
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-mono-tabular font-bold"
                      >
                        <KeyRound className="w-3.5 h-3.5" /> Starts with &ldquo;{game.myHints.firstLetter}&rdquo;
                      </span>
                    )}
                  </div>
                )}

                {/* Hint Buttons Row */}
                {game.phase === "GUESS" && game.allowHints && !isSpectator && !game.mySubmission && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      data-testid="logo-hint-category"
                      disabled={game.myUsedHints.includes("category")}
                      onClick={() => void handleHint("category")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold hover:border-amber-500/50 disabled:opacity-40 transition-colors"
                    >
                      <Tag className="w-3.5 h-3.5 text-sky-500" />
                      <span>Category (-15)</span>
                    </button>
                    <button
                      type="button"
                      data-testid="logo-hint-pattern"
                      disabled={game.myUsedHints.includes("pattern")}
                      onClick={() => void handleHint("pattern")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold hover:border-amber-500/50 disabled:opacity-40 transition-colors"
                    >
                      <Type className="w-3.5 h-3.5 text-violet-500" />
                      <span>Pattern (-15)</span>
                    </button>
                    <button
                      type="button"
                      data-testid="logo-hint-letter"
                      disabled={game.myUsedHints.includes("first_letter")}
                      onClick={() => void handleHint("first_letter")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold hover:border-amber-500/50 disabled:opacity-40 transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
                      <span>First Letter (-25)</span>
                    </button>
                    {game.obscuring !== "none" && (
                      <button
                        type="button"
                        data-testid="logo-hint-clear"
                        disabled={game.myUsedHints.includes("clear_step")}
                        onClick={() => void handleHint("clear_step")}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold hover:border-amber-500/50 disabled:opacity-40 transition-colors"
                      >
                        <Wand2 className="w-3.5 h-3.5 text-amber-500" />
                        <span>Clear Step (-25)</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* MULTIPLE CHOICE OPTIONS */}
              {game.answerMode === "multiple_choice" && game.options && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {game.options.map((optText, idx) => {
                    const isReveal = game.phase === "REVEAL" && game.reveal;
                    const isCorrect = isReveal && game.reveal!.correctOptionIndex === idx;
                    const isMyPick =
                      game.mySubmission?.chosenOptionIndex === idx ||
                      (isReveal && game.reveal!.chosenOptionByPlayer[room.selfId] === idx);

                    let cardClass =
                      "border-[var(--border)] bg-[var(--surface)] hover:border-amber-500/50";
                    if (isReveal) {
                      if (isCorrect) {
                        cardClass = "border-2 border-emerald-500 bg-emerald-500/12";
                      } else if (isMyPick) {
                        cardClass = "border-2 border-rose-500 bg-rose-500/12";
                      } else {
                        cardClass = "border-[var(--border)] bg-[var(--surface)] opacity-55";
                      }
                    } else if (isMyPick) {
                      cardClass = game.mySubmission?.correct
                        ? "border-2 border-emerald-500 bg-emerald-500/12"
                        : "border-2 border-rose-500 bg-rose-500/12";
                    }

                    return (
                      <button
                        key={`${idx}-${optText}`}
                        type="button"
                        data-testid={`logo-option-${idx}`}
                        disabled={
                          game.phase !== "GUESS" || isSpectator || Boolean(game.mySubmission)
                        }
                        onClick={() => void handleOptionPick(idx)}
                        className={`rounded-2xl border p-4 text-left transition-all flex items-center justify-between gap-3 ${cardClass}`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-xl border font-mono-tabular text-sm font-bold flex items-center justify-center shrink-0 ${
                              isReveal && isCorrect
                                ? "bg-emerald-500 text-white border-emerald-500"
                                : isReveal && isMyPick && !isCorrect
                                  ? "bg-rose-500 text-white border-rose-500"
                                  : OPTION_BADGE_THEMES[idx]
                            }`}
                          >
                            {OPTION_LETTERS[idx]}
                          </span>
                          <span className="font-semibold text-base truncate">{optText}</span>
                        </div>
                        {isReveal && isCorrect && (
                          <Check className="w-5 h-5 text-emerald-500 shrink-0" />
                        )}
                        {isReveal && isMyPick && !isCorrect && (
                          <X className="w-5 h-5 text-rose-500 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* TYPED INPUT MODE */}
              {game.answerMode === "typed" && game.phase === "GUESS" && !isSpectator && !game.mySubmission && (
                <motion.form
                  key={shakeKey}
                  animate={shakeKey > 0 ? { x: [0, -8, 8, -5, 5, 0] } : undefined}
                  transition={{ duration: 0.3 }}
                  onSubmit={handleTypedSubmit}
                  className="ctp-card space-y-3"
                >
                  <div className="flex items-center justify-between text-xs font-mono-tabular text-[var(--muted)]">
                    <span>Type the brand name (minor typos tolerated on 6+ letters)</span>
                    <span>
                      Attempts: {game.myAttemptsUsed} / {game.maxTypedAttempts}
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      id="logo-typed-input"
                      type="text"
                      value={typedGuess}
                      onChange={(e) => setTypedGuess(e.target.value)}
                      placeholder="e.g. Nike, Starbucks, Zomato..."
                      autoComplete="off"
                      autoFocus
                      className="ctp-input flex-1 text-base font-medium"
                    />
                    <button
                      type="submit"
                      disabled={!typedGuess.trim()}
                      className="ctp-btn-primary sm:w-36 shrink-0 disabled:opacity-45"
                    >
                      Submit
                    </button>
                  </div>
                  {game.myWrongFeedback && (
                    <p className="text-sm font-medium text-rose-500" role="alert">
                      {game.myWrongFeedback.message}
                    </p>
                  )}
                </motion.form>
              )}

              {/* Action / Feedback Banner + Next Logo */}
              <div className="ctp-card-solid p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-medium">
                  {errorMsg ? (
                    <span className="text-rose-500">{errorMsg}</span>
                  ) : game.phase === "GUESS" ? (
                    isSpectator ? (
                      <span className="text-[var(--muted)]">Spectating this round.</span>
                    ) : game.mySubmission ? (
                      game.mySubmission.correct ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          Spot on! +{game.mySubmission.points} pts at{" "}
                          {Math.round(game.mySubmission.clarity * 100)}% clarity.
                        </span>
                      ) : (
                        <span className="text-[var(--muted)]">
                          Locked out for this logo — waiting for reveal.
                        </span>
                      )
                    ) : (
                      <span className="text-[var(--muted)]">
                        {game.answerMode === "multiple_choice"
                          ? "Tap a brand name (or press 1–4) to lock immediately."
                          : "Type your guess or pass this logo."}
                      </span>
                    )
                  ) : game.reveal ? (
                    <span>
                      {game.reveal.pointsGained[room.selfId] > 0 ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          +{game.reveal.pointsGained[room.selfId]} pts earned!
                        </span>
                      ) : (
                        <span className="text-[var(--muted)]">
                          0 pts this round — get the next one!
                        </span>
                      )}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  {game.phase === "GUESS" && !isSpectator && !game.mySubmission && (
                    <button
                      type="button"
                      onClick={() => void sendAction("pass_logo")}
                      className="ctp-btn-secondary px-4 min-h-[42px] text-xs"
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      <span>Pass</span>
                    </button>
                  )}
                  {game.phase === "REVEAL" && isHost && (
                    <button
                      type="button"
                      data-testid="logo-next-btn"
                      onClick={() => void sendAction("next_logo")}
                      className="ctp-btn-primary px-6"
                    >
                      <span>
                        {game.roundNumber >= game.totalRounds ? "Finish Match" : "Next Logo"}
                      </span>
                    </button>
                  )}
                  {game.phase === "REVEAL" && !isHost && (
                    <span className="text-xs font-mono-tabular text-[var(--muted)]">
                      Waiting for host...
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Standings Sidebar */}
        <aside className="lg:col-span-4 ctp-card space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="text-xs font-mono-tabular uppercase tracking-wider font-semibold text-amber-600 dark:text-amber-400">
              Standings
            </h2>
            <span className="text-xs font-mono-tabular text-[var(--muted)]">
              {game.phase === "GUESS"
                ? `${game.finishedPlayerIds.length}/${sortedStandings.length} done`
                : `${sortedStandings.length} players`}
            </span>
          </div>

          <div className="space-y-2">
            {sortedStandings.map((p, idx) => {
              const score = game.scores[p.id] ?? 0;
              const finished = game.finishedPlayerIds.includes(p.id);
              const gained = game.reveal?.pointsGained[p.id] ?? 0;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border ${
                    p.id === room.selfId
                      ? "border-amber-500/45 bg-amber-500/8"
                      : "border-[var(--border)] bg-[var(--bg)]"
                  }`}
                >
                  <div className={`flex items-center gap-2.5 min-w-0 ${!p.connected ? "opacity-50" : ""}`}>
                    <span className="font-mono-tabular text-xs font-bold text-[var(--muted)] w-5">
                      #{idx + 1}
                    </span>
                    <PlayerAvatar
                      initials={p.initials}
                      avatarId={p.avatarId}
                      size="xs"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{p.nickname}</div>
                      <div className="text-[11px] font-mono-tabular text-[var(--muted)]">
                        {game.phase === "REVEAL" && gained > 0
                          ? `+${gained} pts`
                          : finished
                            ? "Submitted"
                            : "Scanning..."}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-tabular text-sm font-bold">{score}</span>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Trademark attribution footer */}
      <p className="text-xs text-center text-[var(--muted)] pt-2">
        Logos are trademarks of their respective owners and are used here only for a guessing game.
      </p>

      <HowToPlayModal
        open={howToOpen}
        onClose={() => setHowToOpen(false)}
        gameName={meta.name}
        info={meta.howToPlay}
      />
    </div>
  );
}
