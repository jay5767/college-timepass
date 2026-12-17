import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  Check,
  Flag,
  Flame,
  Globe2,
  HelpCircle,
  LogOut,
  SkipForward,
  Sparkles,
  X,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { CountdownRing } from "../../components/CountdownRing";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";

type RoundTier = "easy" | "medium" | "hard" | "expert";

interface FlagRevealData {
  code: string;
  name: string;
  aliases: string[];
  continent: string;
  roundTier: RoundTier;
  lookalikeGroup: string | null;
  flagSvg: string;
  correctOptionIndex: number | null;
  pointsGained: Record<string, number>;
  multipliers: Record<string, number>;
  streaksAfter: Record<string, number>;
  chosenOptionByPlayer: Record<string, number | null>;
}

interface FlagView {
  phase: "INTRO" | "GUESS" | "REVEAL";
  flagNumber: number;
  totalFlags: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;
  roundTier: RoundTier;
  answerMode: "multiple_choice" | "typed";
  flagSvg: string | null;
  options: [string, string, string, string] | null;
  submittedPlayerIds: string[];
  mySubmission: {
    correct: boolean;
    chosenOptionIndex: number | null;
    points: number;
    multiplier: number;
    streakAfter: number;
  } | null;
  scores: Record<string, number>;
  streaks: Record<string, number>;
  bestStreaks: Record<string, number>;
  reveal: FlagRevealData | null;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

const TIER_META: Record<RoundTier, { label: string; style: string }> = {
  easy: {
    label: "Easy",
    style: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/35",
  },
  medium: {
    label: "Medium",
    style: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35",
  },
  hard: {
    label: "Hard · Lookalikes",
    style: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35",
  },
  expert: {
    label: "Expert · Typed",
    style: "bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/35",
  },
};

const OPTION_BADGE_THEMES = [
  "bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/35",
  "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/35",
  "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35",
  "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/35",
];

function getStreakBadgeMult(streak: number): string {
  if (streak >= 10) return "×3";
  if (streak >= 5) return "×2";
  if (streak >= 3) return "×1.5";
  return "×1";
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

export function FlagPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom } = useSocket();
  const { playSound } = useSound();
  const game = (room.gameView as FlagView | null | undefined) ?? null;

  const [howToOpen, setHowToOpen] = useState(false);
  const [typedGuess, setTypedGuess] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const isSpectator = Boolean(self?.spectator);
  const meta =
    room.availableGames.find((g) => g.id === "flag-frenzy") ??
    PLANNED_GAME_CATALOG.find((g) => g.id === "flag-frenzy")!;

  useEffect(() => {
    setTypedGuess("");
    setErrorMsg(null);
  }, [game?.flagNumber, game?.phase]);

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
      if (!res.ok) setErrorMsg(res.error ?? "Could not lock answer.");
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
    } else {
      setTypedGuess("");
    }
  };

  // Keyboard shortcuts 1-4 in multiple choice mode (skipped while typing in chat)
  useEffect(() => {
    if (!game || game.phase !== "GUESS" || game.answerMode !== "multiple_choice" || isSpectator) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;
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

  const tierMeta = TIER_META[game.roundTier];
  const myStreak = game.streaks[room.selfId] ?? 0;
  const activeSvg = game.reveal?.flagSvg ?? game.flagSvg;
  const flagDataUri = activeSvg
    ? `data:image/svg+xml;utf8,${encodeURIComponent(activeSvg)}`
    : null;

  return (
    <div className="ctp-container py-6 space-y-6">
      {/* PhaseHeader */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-teal-500/35 bg-teal-500/10 text-teal-600 dark:text-teal-400 font-semibold">
              <Flag className="w-3 h-3" /> Flag Frenzy
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--text)]">
              Flag {game.flagNumber} / {game.totalFlags}
            </span>
            <span className={`px-2.5 py-0.5 rounded-full border font-semibold ${tierMeta.style}`}>
              {tierMeta.label}
            </span>
            {myStreak > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold">
                <Flame className="w-3 h-3" /> Streak {myStreak} ({getStreakBadgeMult(myStreak + 1)} next)
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {game.phase === "INTRO" && "Next Flag Incoming..."}
            {game.phase === "GUESS" &&
              (game.answerMode === "typed"
                ? "Type This Country's Name!"
                : "Which Country Does This Flag Belong To?")}
            {game.phase === "REVEAL" && (game.reveal?.name ?? "Country Reveal")}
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
        {/* Flag Stage Column */}
        <div className="lg:col-span-8 space-y-5">
          {game.phase === "INTRO" && (
            <div className="rounded-2xl border border-teal-500/35 bg-gradient-to-br from-teal-500/15 via-cyan-500/10 to-emerald-500/10 p-10 text-center space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--bg)] border border-[var(--border)] text-xs font-mono-tabular uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5 text-teal-500" />
                {tierMeta.label} · {game.phaseTotalSec ? `${game.totalFlags} Flags` : "Get Ready"}
              </div>
              <div className="text-3xl sm:text-4xl font-bold tracking-tight">
                Flag {game.flagNumber} of {game.totalFlags}
              </div>
              <p className="text-sm text-[var(--muted)]">
                First tap locks in! Keep your streak alive for up to 3× points.
              </p>
            </div>
          )}

          {game.phase !== "INTRO" && flagDataUri && (
            <div className="space-y-5">
              {/* 4:3 Flag Display Stage */}
              <div className="rounded-2xl border border-teal-500/30 bg-gradient-to-br from-teal-500/12 via-[var(--surface)] to-sky-500/10 p-6 sm:p-8 flex flex-col items-center gap-5">
                <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular">
                  <span className="text-teal-600 dark:text-teal-400 font-semibold uppercase tracking-wider">
                    {game.phase === "REVEAL"
                      ? `${game.reveal?.continent ?? ""} · ${tierMeta.label}`
                      : game.answerMode === "typed"
                        ? "EXPERT TYPED MODE"
                        : "FIRST TAP LOCKS ANSWER (KEYS 1–4)"}
                  </span>
                  {game.phase === "GUESS" && isHost && (
                    <button
                      type="button"
                      data-testid="flag-skip-btn"
                      onClick={() => void sendAction("skip_flag")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)] transition-colors"
                    >
                      <SkipForward className="w-3.5 h-3.5" /> Skip Flag
                    </button>
                  )}
                </div>

                <motion.div
                  key={`${game.flagNumber}`}
                  initial={{ scale: 0.94, opacity: 0.7 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  data-testid="flag-display-frame"
                  className="aspect-[4/3] w-full max-w-[340px] sm:max-w-[380px] rounded-2xl border-2 border-[var(--border)] bg-white overflow-hidden shadow-md"
                >
                  <img
                    src={flagDataUri}
                    alt={game.reveal ? `Flag of ${game.reveal.name}` : "Mystery national flag"}
                    draggable={false}
                    className="w-full h-full object-cover"
                  />
                </motion.div>

                {game.phase === "REVEAL" && game.reveal && (
                  <div className="text-center space-y-2">
                    <h2 data-testid="flag-reveal-name" className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center justify-center gap-2">
                      <Check className="w-6 h-6 text-emerald-500" />
                      <span>{game.reveal.name}</span>
                    </h2>
                    <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-teal-500/35 bg-teal-500/10 text-teal-600 dark:text-teal-400 font-semibold">
                        <Globe2 className="w-3 h-3" /> {game.reveal.continent}
                      </span>
                      {game.reveal.lookalikeGroup && (
                        <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] font-mono-tabular">
                          Lookalike set: {game.reveal.lookalikeGroup}
                        </span>
                      )}
                      {game.reveal.aliases.length > 0 && (
                        <span className="text-[var(--muted)]">
                          Also accepted: {game.reveal.aliases.slice(0, 3).join(", ")}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Multiple Choice Grid */}
              {game.answerMode === "multiple_choice" && game.options && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {game.options.map((countryName, idx) => {
                    const isReveal = game.phase === "REVEAL" && game.reveal;
                    const isCorrect = isReveal && game.reveal!.correctOptionIndex === idx;
                    const isMyPick =
                      game.mySubmission?.chosenOptionIndex === idx ||
                      (isReveal && game.reveal!.chosenOptionByPlayer[room.selfId] === idx);

                    let cardClass =
                      "border-[var(--border)] bg-[var(--surface)] hover:border-teal-500/50";
                    if (isReveal) {
                      if (isCorrect) {
                        cardClass = "border-2 border-emerald-500 bg-emerald-500/12";
                      } else if (isMyPick) {
                        cardClass = "border-2 border-rose-500 bg-rose-500/12";
                      } else {
                        cardClass = "border-[var(--border)] bg-[var(--surface)] opacity-55";
                      }
                    } else if (isMyPick) {
                      cardClass = "border-2 border-teal-500 bg-teal-500/12";
                    }

                    return (
                      <button
                        key={`${idx}-${countryName}`}
                        type="button"
                        data-testid={`flag-option-${idx}`}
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
                          <span className="font-semibold text-base truncate">{countryName}</span>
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

              {/* Expert Typed Mode Input */}
              {game.answerMode === "typed" && game.phase === "GUESS" && !isSpectator && !game.mySubmission && (
                <form onSubmit={handleTypedSubmit} className="ctp-card space-y-3">
                  <label htmlFor="flag-typed-input" className="block text-xs font-mono-tabular text-[var(--muted)]">
                    Type the country name (e.g. USA, UK, Ivory Coast)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      id="flag-typed-input"
                      type="text"
                      value={typedGuess}
                      onChange={(e) => setTypedGuess(e.target.value)}
                      placeholder="Country name..."
                      autoComplete="off"
                      autoFocus
                      className="ctp-input flex-1 text-base font-medium"
                    />
                    <button
                      type="submit"
                      disabled={!typedGuess.trim()}
                      className="ctp-btn-primary sm:w-36 shrink-0 disabled:opacity-45"
                    >
                      Lock In
                    </button>
                  </div>
                </form>
              )}

              {/* Feedback & Host Advance */}
              <div className="ctp-card-solid p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-medium">
                  {errorMsg ? (
                    <span className="text-rose-500">{errorMsg}</span>
                  ) : game.phase === "GUESS" ? (
                    isSpectator ? (
                      <span className="text-[var(--muted)]">Spectating this round.</span>
                    ) : game.mySubmission ? (
                      <span className="text-teal-600 dark:text-teal-400 font-semibold">
                        Answer locked! Waiting for everyone else...
                      </span>
                    ) : (
                      <span className="text-[var(--muted)]">
                        {game.answerMode === "multiple_choice"
                          ? "First tap locks your answer immediately."
                          : "Type your answer and press Enter to lock."}
                      </span>
                    )
                  ) : game.reveal ? (
                    (game.reveal.pointsGained[room.selfId] ?? 0) > 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        +{game.reveal.pointsGained[room.selfId]} pts (×{game.reveal.multipliers[room.selfId]} streak!)
                      </span>
                    ) : (
                      <span className="text-rose-500">
                        0 pts — streak reset.
                      </span>
                    )
                  ) : null}
                </div>

                {game.phase === "REVEAL" && isHost && (
                  <button
                    type="button"
                    data-testid="flag-next-btn"
                    onClick={() => void sendAction("next_flag")}
                    className="ctp-btn-primary px-6"
                  >
                    <span>
                      {game.flagNumber >= game.totalFlags ? "Finish Match" : "Next Flag"}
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
          )}
        </div>

        {/* Standings Sidebar with Live Streak Next to Every Name */}
        <aside className="lg:col-span-4 ctp-card space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="text-xs font-mono-tabular uppercase tracking-wider font-semibold text-teal-600 dark:text-teal-400">
              Standings & Streaks
            </h2>
            <span className="text-xs font-mono-tabular text-[var(--muted)]">
              {game.phase === "GUESS"
                ? `${game.submittedPlayerIds.length}/${sortedStandings.length} locked`
                : `${sortedStandings.length} players`}
            </span>
          </div>

          <div className="space-y-2">
            {sortedStandings.map((p, idx) => {
              const score = game.scores[p.id] ?? 0;
              const streak = game.streaks[p.id] ?? 0;
              const locked = game.submittedPlayerIds.includes(p.id);
              const gained = game.reveal?.pointsGained[p.id] ?? 0;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border ${
                    p.id === room.selfId
                      ? "border-teal-500/45 bg-teal-500/8"
                      : "border-[var(--border)] bg-[var(--bg)]"
                  }`}
                >
                  <div className={`flex items-center gap-2.5 min-w-0 ${!p.connected ? "opacity-50" : ""}`}>
                    <span className="font-mono-tabular text-xs font-bold text-[var(--muted)] w-5">
                      #{idx + 1}
                    </span>
                    <PlayerAvatar initials={p.initials} avatarId={p.avatarId} size="xs" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold truncate">{p.nickname}</span>
                        <span
                          data-testid={`flag-streak-${p.id}`}
                          className={`inline-flex items-center gap-0.5 text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-full font-bold ${
                            streak >= 3
                              ? "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                              : streak > 0
                                ? "bg-teal-500/15 text-teal-600 dark:text-teal-400"
                                : "bg-[var(--surface)] text-[var(--muted)]"
                          }`}
                        >
                          🔥{streak}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono-tabular text-[var(--muted)]">
                        {game.phase === "REVEAL" && gained > 0
                          ? `+${gained} pts`
                          : locked
                            ? "✓ Locked"
                            : "Inspecting..."}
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

      <HowToPlayModal
        open={howToOpen}
        onClose={() => setHowToOpen(false)}
        gameName={meta.name}
        info={meta.howToPlay}
      />
    </div>
  );
}
